import express, { type Request, type Response, type Router } from 'express';
import type {
  EvidenceRecencyFilter,
  EvidenceSourceFilter,
  StanceGroup,
} from '../types.ts';
import { AiGatewayError } from './aiGateway.ts';
import { EvidenceSearchError, exploreEvidenceForTopic } from './evidenceService.ts';

const VALID_SOURCE_FILTERS = new Set<EvidenceSourceFilter>([
  'major_plus_filtered_niche',
  'major_only',
  'major_plus_unique',
  'major_plus_similar',
]);

export interface EvidenceRouteDeps {
  parseStanceGroup: (raw: unknown) => StanceGroup | undefined;
  runProtectedAiEndpoint: <T extends Record<string, unknown>>(
    req: Request,
    res: Response,
    options: {
      endpoint: string;
      modelKey: string;
      cacheScope: 'user' | 'public_prompt';
      cacheTtlSeconds?: number;
      cachePayload: unknown;
      bypassCache?: boolean;
      fallbackErrorMessage: string;
    },
    executor: (user: { uid: string }) => Promise<T>
  ) => Promise<void>;
}

/**
 * Express router mounted at `/api/evidence`, exposing `POST /api/evidence/explore`
 * with existing Firebase Auth, quota tracking, caching, and deduplication intact.
 */
export function createEvidenceRouter(deps: EvidenceRouteDeps): Router {
  const router = express.Router();

  router.post('/explore', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Partial<{
      topic: string;
      stanceGroup: StanceGroup;
      recencyFilter: EvidenceRecencyFilter;
      sourceFilter: EvidenceSourceFilter;
      forceRefresh: boolean;
    }>;

    const topic = String(body.topic || '').trim().replace(/\s+/g, ' ').slice(0, 260);
    if (topic.length < 4) {
      res.status(400).json({
        error: 'Em hãy nhập chủ đề nghiên cứu rõ ràng hơn (ít nhất 4 ký tự) để tìm kiếm bằng chứng.',
      });
      return;
    }

    const stanceGroup = deps.parseStanceGroup(body.stanceGroup);
    const recencyFilter: EvidenceRecencyFilter =
      body.recencyFilter === 'month' || body.recencyFilter === 'year'
        ? body.recencyFilter
        : 'all';
    const sourceFilter: EvidenceSourceFilter = VALID_SOURCE_FILTERS.has(
      body.sourceFilter as EvidenceSourceFilter
    )
      ? (body.sourceFilter as EvidenceSourceFilter)
      : 'major_plus_filtered_niche';

    await deps.runProtectedAiEndpoint(
      req,
      res,
      {
        endpoint: '/api/evidence/explore',
        modelKey: 'tavily-search+gemini-4-hydrogen:low',
        cacheScope: 'public_prompt',
        cacheTtlSeconds: 1800,
        bypassCache: Boolean(body.forceRefresh),
        cachePayload: {
          topic: topic.toLowerCase(),
          stanceGroup: stanceGroup ?? null,
          recencyFilter,
          sourceFilter,
        },
        fallbackErrorMessage: 'Hiện không thể tìm kiếm và tổng hợp bằng chứng lúc này.',
      },
      async (user) => {
        try {
          const result = await exploreEvidenceForTopic({
            userId: user.uid,
            topic,
            stanceGroup,
            recencyFilter,
            sourceFilter,
            maxResults: 14,
          });
          return { result };
        } catch (err) {
          // Wrap search provider errors as AiGatewayError so Tavily errors never trip Gemini's circuit breaker
          if (err instanceof EvidenceSearchError) {
            throw new AiGatewayError({
              message: err.message,
              statusCode: err.statusCode,
              retryAfterSeconds: err.retryAfterSeconds,
              canRetry: err.canRetry,
            });
          }
          throw err;
        }
      }
    );
  });

  return router;
}
