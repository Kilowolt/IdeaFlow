import crypto from 'crypto';
import type {
  EvidenceExplorerResult,
  EvidenceRawSource,
  EvidenceRecencyFilter,
  EvidenceSourceFilter,
  StanceGroup,
} from '../types.ts';
import {
  buildRawFallbackEvidenceCards,
  synthesizeRetrievedEvidenceWithGemini,
  type GeminiEvidenceSynthesisOutput,
} from './geminiService.ts';
import {
  EvidenceSearchError,
  tavilySearchProvider,
  type EvidenceSearchProvider,
} from './tavilyService.ts';

export interface ExploreEvidenceParams {
  userId: string;
  topic: string;
  stanceGroup?: StanceGroup;
  recencyFilter: EvidenceRecencyFilter;
  sourceFilter?: EvidenceSourceFilter;
  maxResults?: number;
}

export interface ExploreEvidenceDeps {
  searchProvider?: EvidenceSearchProvider;
  synthesizeWithGemini?: (params: {
    topic: string;
    stanceGroup?: StanceGroup;
    sourceFilter?: EvidenceSourceFilter;
    sources: EvidenceRawSource[];
  }) => Promise<GeminiEvidenceSynthesisOutput>;
}

/**
 * Provider-agnostic Evidence Explorer orchestrator:
 * 1. Enforces per-user search rate limits and queries the configured web search provider (Tavily),
 *    prioritizing major VN & international news outlets with optional niche opinion filtering.
 * 2. Passes ONLY retrieved, URL-sanitized sources to Gemini for student-friendly Vietnamese
 *    summarization, perspective categorization, niche opinion qualification (unique vs similar),
 *    argument guidance, and limitations analysis.
 * 3. Preserves original source URLs/dates verbatim and degrades gracefully if Gemini is busy.
 */
export async function exploreEvidenceForTopic(
  params: ExploreEvidenceParams,
  deps?: ExploreEvidenceDeps
): Promise<EvidenceExplorerResult> {
  const provider = deps?.searchProvider ?? tavilySearchProvider;
  const synthesizeFn = deps?.synthesizeWithGemini ?? synthesizeRetrievedEvidenceWithGemini;
  const sourceFilter: EvidenceSourceFilter =
    params.sourceFilter ?? 'major_plus_filtered_niche';

  provider.checkRateLimit(params.userId);
  const searchOutput = await provider.search({
    topic: params.topic,
    stanceGroup: params.stanceGroup,
    recencyFilter: params.recencyFilter,
    sourceFilter,
    maxResults: params.maxResults ?? 14,
  });

  let processedByGemini = false;
  let geminiWarning: string | undefined;
  let overviewNote =
    'Các nguồn tham khảo dưới đây được truy xuất trực tiếp từ Tavily Search API (ưu tiên các cơ quan báo chí lớn). Em hãy mở liên kết gốc để tự kiểm chứng thông tin và chọn lọc cho lập luận của mình.';
  let reflectionQuestions: string[] = [
    'Nguồn nào đến từ cơ quan báo chí lớn hoặc tổ chức uy tín và khớp sát nhất với trọng tâm đề bài của em?',
    'Các nguồn trái chiều hoặc góc nhìn độc lập đặt ra điều kiện, giới hạn nào mà lập luận của em cần cân nhắc?',
  ];
  let cards = buildRawFallbackEvidenceCards(searchOutput.sources);

  if (searchOutput.sources.length > 0) {
    try {
      const synthesized = await synthesizeFn({
        topic: params.topic,
        stanceGroup: params.stanceGroup,
        sourceFilter,
        sources: searchOutput.sources,
      });
      overviewNote = synthesized.overviewNote;
      reflectionQuestions = synthesized.reflectionQuestions;
      cards = synthesized.cards.length > 0 ? synthesized.cards : cards;
      processedByGemini = synthesized.cards.length > 0;
    } catch (geminiErr) {
      console.warn(
        'Evidence Explorer Gemini secondary layer degraded gracefully to raw retrieved sources:',
        geminiErr instanceof Error ? geminiErr.message : geminiErr
      );
      geminiWarning =
        'Lớp phân tích và giải thích tiếng Việt bằng Gemini tạm thời bận — hệ thống đang hiển thị trực tiếp các nguồn tham khảo gốc từ Tavily để em tự đối chiếu.';
    }
  } else {
    overviewNote =
      'Tavily chưa tìm thấy nguồn báo chí khớp trực tiếp với bộ lọc này. Em hãy thử đổi bộ lọc nguồn hoặc rút gọn từ khóa cụ thể hơn.';
  }

  return {
    id: `evr-${crypto.randomUUID().slice(0, 10)}`,
    topic: params.topic,
    stanceGroup: params.stanceGroup,
    recencyFilter: params.recencyFilter,
    sourceFilter,
    provider: searchOutput.provider,
    generatedQueries: searchOutput.generatedQueries,
    overviewNote,
    reflectionQuestions,
    cards,
    sources: searchOutput.sources,
    processedByGemini,
    geminiWarning,
    retrievedAt: new Date().toISOString(),
  };
}

export { EvidenceSearchError };
