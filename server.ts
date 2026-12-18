import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import zlib from 'zlib';
import {
  analyzePracticeAnswerAndNext,
  analyzePracticeStage1,
  analyzeStudentStepAndCriticalCheck,
  evaluateIndependentDraft,
  generateGuidedQuestionMap,
  generatePracticeAdaptiveQuestion,
  generatePracticeHint,
  generatePracticeStage2Branches,
  generatePracticeSupportStep,
  generateSocraticScaffold,
  generateThesisQuestions,
  probeArgumentNode,
  rateStudentAssumptionAnswer,
  recommendApprovedKnowledgeCard,
  reviewGuidedStudentAnswer,
  suggestEssayTopics,
  suggestPracticeIdeaPhrasing,
  suggestTopicEvidence,
  suggestWritingIdeas,
} from './src/server/geminiService.ts';
import {
  type ArgumentEdge,
  type ArgumentNode,
  type GuidedAssignableNodeType,
  type KnowledgeBranch,
  type NodeType,
  type PracticeDirectionId,
  type PracticeProblemAnalysis,
  type PracticeQuestionFormat,
  type PracticeQuestionType,
  type SocraticInteraction,
  type StanceGroup,
  type SupportLevel,
} from './src/types.ts';
import { SecurityEngine } from './src/server/securityEngine.ts';
import { createSecurityRouter } from './src/server/securityRoutes.ts';
import { createEvidenceRouter } from './src/server/evidenceRoutes.ts';
import { AiGateway, AiGatewayError, type AiCacheScope } from './src/server/aiGateway.ts';

function parseStanceGroup(value: unknown): StanceGroup | undefined {
  if (value === 'agree' || value === 'disagree' || value === 'neutral') {
    return value;
  }
  return undefined;
}

const PORT = Number(process.env.PORT) || 3000;
const BOOTSTRAPPED_ADMIN_EMAIL = 'tiktakgroup.168168@gmail.com';

interface FirebaseAppletConfig {
  apiKey?: string;
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      return JSON.parse(fs.readFileSync(configPath, 'utf-8')) as FirebaseAppletConfig;
    }
  } catch (err) {
    console.warn('Could not read firebase-applet-config.json:', err);
  }
  return {};
}

const FIREBASE_CONFIG = loadFirebaseConfig();
const FIREBASE_WEB_API_KEY = FIREBASE_CONFIG.apiKey || process.env.VITE_FIREBASE_API_KEY || '';
const FIREBASE_PROJECT_ID = FIREBASE_CONFIG.projectId || '';
const FIRESTORE_DATABASE_ID = FIREBASE_CONFIG.firestoreDatabaseId || '(default)';

// --- Shared Concurrency-Safe Security Engine & AI Quota/Cache/Dedup Gateway ---
const securityEngine = new SecurityEngine();
const aiGateway = new AiGateway();

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  let raw = '';
  if (typeof xff === 'string' && xff.trim()) {
    raw = xff.split(',')[0].trim();
  } else if (Array.isArray(xff) && xff.length > 0) {
    raw = String(xff[0]).split(',')[0].trim();
  } else if (typeof req.headers['x-real-ip'] === 'string') {
    raw = req.headers['x-real-ip'].trim();
  } else {
    raw = req.ip || req.socket.remoteAddress || 'unknown';
  }
  if (raw.startsWith('::ffff:')) {
    raw = raw.slice(7);
  }
  if (raw === '::1') {
    raw = '127.0.0.1';
  }
  return raw.slice(0, 64) || 'unknown';
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  authTimeSeconds?: number;
  idToken: string;
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = Buffer.from(padded, 'base64').toString('utf-8');
    const parsed = JSON.parse(json) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

interface CachedTokenEntry {
  user: Omit<VerifiedFirebaseUser, 'idToken'>;
  expiresAt: number;
}

interface CachedAccessEntry {
  access: CallerAccessStatus;
  expiresAt: number;
}

const TOKEN_CACHE_TTL_MS = 30_000;
const ACCESS_CACHE_TTL_MS = 20_000;
const MAX_CACHE_ENTRIES = 500;
const verifiedTokenCache = new Map<string, CachedTokenEntry>();
const callerAccessCache = new Map<string, CachedAccessEntry>();

function pruneMapIfFull<K, V extends { expiresAt: number }>(map: Map<K, V>, nowMs: number): void {
  if (map.size < MAX_CACHE_ENTRIES) return;
  for (const [k, v] of map.entries()) {
    if (v.expiresAt <= nowMs) map.delete(k);
  }
  while (map.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

async function verifyFirebaseRequest(
  req: Request,
  options: { requireEmailVerified?: boolean } = {}
): Promise<VerifiedFirebaseUser> {
  const requireEmailVerified = options.requireEmailVerified ?? true;
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    const err = new Error('Vui lòng đăng nhập để sử dụng hệ thống IdeaFlow.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 401;
    throw err;
  }

  if (!FIREBASE_WEB_API_KEY) {
    const err = new Error('Chưa cấu hình khóa xác thực Firebase trên máy chủ.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 500;
    throw err;
  }

  const idToken = match[1].trim();
  const jwtPayload = decodeJwtPayload(idToken);
  if (FIREBASE_PROJECT_ID && jwtPayload) {
    const expectedIss = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
    if (jwtPayload.aud !== FIREBASE_PROJECT_ID || jwtPayload.iss !== expectedIss) {
      const err = new Error('Mã xác thực không thuộc dự án Firebase hợp lệ.') as Error & {
        statusCode?: number;
      };
      err.statusCode = 401;
      throw err;
    }
  }

  // Always verify live on security/admin routes; use short-TTL token cache on high-frequency AI routes
  const isSecurityOrAdminPath =
    req.originalUrl.startsWith('/api/security/') || req.originalUrl.startsWith('/api/admin/');
  const nowMs = Date.now();
  const tokenHash = crypto.createHash('sha256').update(idToken).digest('hex');

  if (!isSecurityOrAdminPath) {
    const cached = verifiedTokenCache.get(tokenHash);
    if (cached && cached.expiresAt > nowMs) {
      if (requireEmailVerified && !cached.user.emailVerified) {
        const err = new Error(
          'Tài khoản cần xác minh email trước khi sử dụng chức năng gợi mở AI.'
        ) as Error & { statusCode?: number };
        err.statusCode = 403;
        throw err;
      }
      return { ...cached.user, idToken };
    }
  }

  // Server-side verification via Google Identity Toolkit verifies signature, expiry, and revocation
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_WEB_API_KEY)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );

  if (!response.ok) {
    verifiedTokenCache.delete(tokenHash);
    const err = new Error('Phiên đăng nhập không hợp lệ hoặc đã hết hạn.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 401;
    throw err;
  }

  const data = (await response.json()) as {
    users?: Array<{
      localId?: string;
      email?: string;
      displayName?: string;
      emailVerified?: boolean;
      disabled?: boolean;
    }>;
  };
  const user = data.users?.[0];
  if (!user?.localId || user.disabled) {
    verifiedTokenCache.delete(tokenHash);
    const err = new Error('Không tìm thấy hoặc tài khoản Firebase đang bị vô hiệu hóa.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 401;
    throw err;
  }

  const authTimeSeconds =
    typeof jwtPayload?.auth_time === 'number' && Number.isFinite(jwtPayload.auth_time)
      ? jwtPayload.auth_time
      : undefined;

  const verifiedCore: Omit<VerifiedFirebaseUser, 'idToken'> = {
    uid: user.localId,
    email: user.email || '',
    displayName: user.displayName || '',
    emailVerified: Boolean(user.emailVerified),
    authTimeSeconds,
  };

  // Clamp cache expiration to JWT exp so expired tokens are never served from cache
  const jwtExpMs =
    typeof jwtPayload?.exp === 'number' && Number.isFinite(jwtPayload.exp)
      ? jwtPayload.exp * 1000 - 5_000
      : nowMs + TOKEN_CACHE_TTL_MS;
  const cacheExpiresAt = Math.min(nowMs + TOKEN_CACHE_TTL_MS, jwtExpMs);
  if (cacheExpiresAt > nowMs) {
    pruneMapIfFull(verifiedTokenCache, nowMs);
    verifiedTokenCache.set(tokenHash, { user: verifiedCore, expiresAt: cacheExpiresAt });
  }

  if (requireEmailVerified && !verifiedCore.emailVerified) {
    const err = new Error(
      'Tài khoản cần xác minh email trước khi sử dụng chức năng gợi mở AI.'
    ) as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }

  return {
    ...verifiedCore,
    idToken,
  };
}

interface CallerAccessStatus {
  isAdmin: boolean;
  isTeacher: boolean;
  approvalStatus: 'pending' | 'approved' | 'rejected';
}

async function fetchCallerAccessStatus(
  user: VerifiedFirebaseUser,
  options: { bypassCache?: boolean } = {}
): Promise<CallerAccessStatus> {
  if (
    user.emailVerified &&
    user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  ) {
    return { isAdmin: true, isTeacher: false, approvalStatus: 'approved' };
  }

  if (!FIREBASE_PROJECT_ID) {
    return { isAdmin: false, isTeacher: false, approvalStatus: 'pending' };
  }

  const nowMs = Date.now();
  const cacheKey = `${user.uid}:${user.emailVerified ? '1' : '0'}`;
  if (!options.bypassCache) {
    const cached = callerAccessCache.get(cacheKey);
    if (cached && cached.expiresAt > nowMs) {
      return cached.access;
    }
  }

  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/${encodeURIComponent(FIRESTORE_DATABASE_ID)}/documents`;

  try {
    const [userRes, adminRes, teacherRes] = await Promise.all([
      fetch(`${baseUrl}/users/${encodeURIComponent(user.uid)}`, {
        headers: { Authorization: `Bearer ${user.idToken}` },
      }),
      fetch(`${baseUrl}/admins/${encodeURIComponent(user.uid)}`, {
        headers: { Authorization: `Bearer ${user.idToken}` },
      }),
      fetch(`${baseUrl}/teachers/${encodeURIComponent(user.uid)}`, {
        headers: { Authorization: `Bearer ${user.idToken}` },
      }),
    ]);

    const hasAdminDoc = adminRes.ok;
    const hasTeacherDoc = teacherRes.ok;
    let approvalStatus: 'pending' | 'approved' | 'rejected' = 'pending';

    if (userRes.ok) {
      const docJson = (await userRes.json()) as {
        fields?: {
          approvalStatus?: { stringValue?: string };
        };
      };
      const rawStatus = docJson.fields?.approvalStatus?.stringValue;
      if (rawStatus === 'approved' || rawStatus === 'rejected') {
        approvalStatus = rawStatus;
      }
    }

    const isAdmin = Boolean(user.emailVerified && hasAdminDoc);
    const isTeacher = Boolean(user.emailVerified && !isAdmin && hasTeacherDoc);
    const result: CallerAccessStatus = {
      isAdmin,
      isTeacher,
      approvalStatus: isAdmin || isTeacher ? 'approved' : approvalStatus,
    };

    pruneMapIfFull(callerAccessCache, nowMs);
    callerAccessCache.set(cacheKey, { access: result, expiresAt: nowMs + ACCESS_CACHE_TTL_MS });
    return result;
  } catch {
    return { isAdmin: false, isTeacher: false, approvalStatus: 'pending' };
  }
}

async function enforceAiQuotaAndTrack(
  req: Request,
  user: VerifiedFirebaseUser,
  access: CallerAccessStatus
): Promise<{ aiCallsUsed: number; trialAiRemaining: number | null }> {
  const ip = getClientIp(req);
  const ua = String(req.headers['user-agent'] || '');
  const rawDeviceId = String(req.headers['x-device-id'] || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '')
    .slice(0, 128);
  const deviceId =
    rawDeviceId ||
    `srv-${crypto.createHash('sha256').update(`${ip}:${ua}`).digest('hex').slice(0, 16)}`;

  return securityEngine.enforceAiAccessAndTrack({
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    ip,
    deviceId,
    userAgent: ua,
    isAdmin: access.isAdmin,
    isTeacher: access.isTeacher,
    approvalStatus: access.approvalStatus,
  });
}

const NODE_TYPE_VI: Record<string, string> = {
  proposition: 'Luận đề',
  thesis: 'Luận điểm chính',
  claim: 'Luận cứ',
  evidence: 'Dẫn chứng',
  counterargument: 'Phản biện',
  rebuttal: 'Bác bỏ',
};

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  // Iframe-compatible baseline HTTP security headers + lightweight JSON gzip compression
  app.use((req: Request, res: Response, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (req.path.startsWith('/api/') && acceptEncoding.includes('gzip')) {
      const originalJson = res.json.bind(res);
      res.json = ((body: unknown) => {
        const serialized = JSON.stringify(body);
        if (serialized && Buffer.byteLength(serialized) >= 1024 && !res.headersSent) {
          const compressed = zlib.gzipSync(serialized);
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Vary', 'Accept-Encoding');
          res.setHeader('Content-Length', String(compressed.length));
          return res.send(compressed);
        }
        return originalJson(body);
      }) as typeof res.json;
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'ideaflow' });
  });

  // Mount server-side security monitoring, risk scoring, step-up challenge & admin dashboard APIs
  // Admin endpoints always bypass role cache so privilege changes apply immediately
  app.use(
    '/api',
    createSecurityRouter({
      securityEngine,
      aiGateway,
      verifyFirebaseRequest,
      fetchCallerAccessStatus: (user) => fetchCallerAccessStatus(user, { bypassCache: true }),
      getClientIp,
    })
  );

  function sendAiErrorResponse(res: Response, error: unknown, fallbackMessage: string): void {
    if (error instanceof AiGatewayError) {
      if (error.retryAfterSeconds && error.retryAfterSeconds > 0) {
        res.setHeader('Retry-After', String(error.retryAfterSeconds));
      }
      res.status(error.statusCode).json({
        error: error.message,
        quotaScope: error.quotaScope,
        retryAfterSeconds: error.retryAfterSeconds,
        canRetry: error.canRetry,
      });
      return;
    }
    const err = error as Error & { statusCode?: number; retryAfterSeconds?: number };
    const status = typeof err.statusCode === 'number' && err.statusCode >= 400 ? err.statusCode : 500;
    if (err.retryAfterSeconds && err.retryAfterSeconds > 0) {
      res.setHeader('Retry-After', String(err.retryAfterSeconds));
    }
    res.status(status).json({
      error: status >= 500 ? fallbackMessage : err.message || fallbackMessage,
      canRetry: status !== 429 && status !== 403 && status !== 401,
    });
  }

  async function runProtectedAiEndpoint<T extends Record<string, unknown>>(
    req: Request,
    res: Response,
    options: {
      endpoint: string;
      modelKey?: string;
      cacheScope: AiCacheScope;
      cachePayload: unknown;
      cacheTtlSeconds?: number;
      bypassCache?: boolean;
      fallbackErrorMessage: string;
    },
    executor: (user: VerifiedFirebaseUser) => Promise<T>
  ): Promise<void> {
    try {
      const user = await verifyFirebaseRequest(req, { requireEmailVerified: true });
      const access = await fetchCallerAccessStatus(user);
      const quota = await enforceAiQuotaAndTrack(req, user, access);
      const rawIdemKey = req.headers['x-idempotency-key'];
      const idempotencyKey =
        typeof rawIdemKey === 'string'
          ? rawIdemKey
          : Array.isArray(rawIdemKey)
            ? rawIdemKey[0]
            : undefined;

      const outcome = await aiGateway.execute(
        {
          endpoint: options.endpoint,
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          isAdmin: access.isAdmin,
          isTeacher: access.isTeacher,
          modelKey: options.modelKey || 'gemini-4-hydrogen',
          cacheScope: options.cacheScope,
          cachePayload: options.cachePayload,
          cacheTtlSeconds: options.cacheTtlSeconds,
          bypassCache: options.bypassCache,
          idempotencyKey,
        },
        () => executor(user)
      );

      res.setHeader(
        'X-AI-Cache',
        outcome.fromCache ? 'HIT' : outcome.deduplicated ? 'DEDUP' : 'MISS'
      );
      res.json({
        ...outcome.data,
        ...quota,
        aiMeta: {
          fromCache: outcome.fromCache,
          deduplicated: outcome.deduplicated,
          ...outcome.quotaMeta,
        },
      });
    } catch (error) {
      sendAiErrorResponse(res, error, options.fallbackErrorMessage);
    }
  }

  // Giàn giáo gợi mở Socrates (không viết hộ bài văn)
  app.post('/api/ai/scaffold', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Partial<{
      topicPrompt: string;
      stanceGroup: StanceGroup;
      nodes: ArgumentNode[];
      edges: ArgumentEdge[];
      draftText: string;
      studentQuestionOrGoal: string;
    }>;

    const topicPrompt = (body.topicPrompt || '').trim();
    if (!topicPrompt) {
      res.status(400).json({ error: 'Thiếu câu hỏi nghị luận để tạo gợi mở Socrates.' });
      return;
    }

    const stanceGroup = parseStanceGroup(body.stanceGroup);
    const nodes = Array.isArray(body.nodes) ? body.nodes : [];
    const edges = Array.isArray(body.edges) ? body.edges : [];
    const draftText = typeof body.draftText === 'string' ? body.draftText : '';
    const studentQuestionOrGoal =
      typeof body.studentQuestionOrGoal === 'string' ? body.studentQuestionOrGoal.trim() : undefined;

    await runProtectedAiEndpoint(
      req,
      res,
      {
        endpoint: '/api/ai/scaffold',
        modelKey: 'gemini-4-hydrogen:medium',
        cacheScope: 'user',
        cacheTtlSeconds: 600,
        cachePayload: {
          topicPrompt,
          stanceGroup,
          nodes: nodes.map((n) => ({ id: n.id, type: n.type, title: n.title, reasoning: n.reasoning, warrantNote: n.warrantNote })),
          edges: edges.map((e) => ({ fromId: e.fromId, toId: e.toId, relation: e.relation })),
          draftText,
          studentQuestionOrGoal,
        },
        fallbackErrorMessage: 'Hiện không thể tạo câu hỏi gợi mở Socrates.',
      },
      async () => {
        const scaffold = await generateSocraticScaffold({
          topicPrompt,
          stanceGroup,
          nodes,
          edges,
          draftText,
          studentQuestionOrGoal,
        });

        const interaction: SocraticInteraction = {
          id: `soc-${crypto.randomUUID().slice(0, 8)}`,
          timestamp: new Date().toISOString(),
          focusArea: scaffold.focusArea,
          diagnosticSummary: scaffold.diagnosticSummary,
          suggestedMapAction: scaffold.suggestedMapAction,
          questions: scaffold.questions.map((q) => ({
            id: `sq-${crypto.randomUUID().slice(0, 6)}`,
            question: q.question,
            pedagogicalGoal: q.pedagogicalGoal,
          })),
        };
        return { interaction };
      }
    );
  });

  // Chất vấn một nút cụ thể trên Bản đồ Lập luận
  app.post('/api/ai/probe-node', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Partial<{
      topicPrompt: string;
      targetNode: ArgumentNode;
      nodes: ArgumentNode[];
      edges: ArgumentEdge[];
    }>;

    const topicPrompt = (body.topicPrompt || '').trim();
    const targetNode = body.targetNode;
    if (!topicPrompt || !targetNode) {
      res.status(400).json({ error: 'Thiếu thông tin nút lập luận hoặc đề bài.' });
      return;
    }

    const allNodes = Array.isArray(body.nodes) ? body.nodes : [targetNode];
    const edges = Array.isArray(body.edges) ? body.edges : [];

    await runProtectedAiEndpoint(
      req,
      res,
      {
        endpoint: '/api/ai/probe-node',
        modelKey: 'gemini-4-hydrogen:low',
        cacheScope: 'user',
        cacheTtlSeconds: 900,
        cachePayload: {
          topicPrompt,
          targetNode: {
            id: targetNode.id,
            type: targetNode.type,
            title: targetNode.title,
            reasoning: targetNode.reasoning,
            warrantNote: targetNode.warrantNote,
          },
          edges: edges.map((e) => ({ fromId: e.fromId, toId: e.toId, relation: e.relation })),
        },
        fallbackErrorMessage: 'Hiện không thể đặt câu hỏi chất vấn cho nút này.',
      },
      async () => {
        const probe = await probeArgumentNode({
          topicPrompt,
          targetNode,
          allNodes,
          edges,
        });

        const interaction: SocraticInteraction = {
          id: `soc-${crypto.randomUUID().slice(0, 8)}`,
          timestamp: new Date().toISOString(),
          focusArea: `Chất vấn nút: ${targetNode.title}`,
          targetNodeId: targetNode.id,
          diagnosticSummary: probe.diagnosticSummary,
          suggestedMapAction: `Gợi ý thêm một nút ${NODE_TYPE_VI[probe.suggestedFollowUpNodeType] || probe.suggestedFollowUpNodeType} nối với "${targetNode.title}".`,
          questions: [
            {
              id: `sq-${crypto.randomUUID().slice(0, 6)}`,
              question: probe.probeQuestion,
              pedagogicalGoal: probe.pedagogicalGoal,
            },
          ],
        };
        return { probe, interaction };
      }
    );
  });

  // Đánh giá sơ bộ bản thảo cho học sinh tự kiểm tra hoặc giáo viên xem trước
  app.post('/api/ai/evaluate-draft', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Partial<{
      topicPrompt: string;
      stanceGroup: StanceGroup;
      nodes: ArgumentNode[];
      draftText: string;
      revisionCount: number;
      socraticCount: number;
    }>;

    const draftText = typeof body.draftText === 'string' ? body.draftText : '';
    const topicPrompt = (body.topicPrompt || '').trim();

    if (!topicPrompt) {
      res.status(400).json({ error: 'Thiếu câu hỏi nghị luận để đánh giá bản thảo.' });
      return;
    }

    if (!draftText.trim()) {
      res.status(400).json({
        error:
          'Bài viết còn trống. Em hãy viết ít nhất một đoạn văn trước khi kiểm tra theo tiêu chí.',
      });
      return;
    }

    const stanceGroup = parseStanceGroup(body.stanceGroup);
    const nodes = Array.isArray(body.nodes) ? body.nodes : [];
    const revisionCount = Number(body.revisionCount) || 0;
    const socraticCount = Number(body.socraticCount) || 0;

    await runProtectedAiEndpoint(
      req,
      res,
      {
        endpoint: '/api/ai/evaluate-draft',
        modelKey: 'gemini-4-hydrogen:medium',
        cacheScope: 'user',
        cacheTtlSeconds: 900,
        cachePayload: {
          topicPrompt,
          stanceGroup,
          nodes: nodes.map((n) => ({ type: n.type, title: n.title, reasoning: n.reasoning })),
          draftText: draftText.trim(),
        },
        fallbackErrorMessage: 'Hiện không thể đánh giá bản nháp.',
      },
      async () => {
        const evaluation = await evaluateIndependentDraft({
          topicPrompt,
          stanceGroup,
          nodes,
          draftText,
          revisionCount,
          socraticCount,
        });
        return { evaluation };
      }
    );
  });

  // Trợ lý theo dõi từng bước: phát hiện tự mâu thuẫn, đặt nghi vấn luận điểm và chất vấn nguồn
  app.post('/api/ai/step-mentor', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Partial<{
      topicTitle: string;
      topicPrompt: string;
      stanceGroup: StanceGroup;
      nodes: ArgumentNode[];
      edges: ArgumentEdge[];
      draftText: string;
      revisionCount: number;
      recentAction: string;
    }>;

    const topicPrompt = (body.topicPrompt || '').trim();
    if (!topicPrompt) {
      res.status(400).json({ error: 'Thiếu đề bài nghị luận để trợ lý phân tích.' });
      return;
    }

    const topicTitle = typeof body.topicTitle === 'string' ? body.topicTitle : undefined;
    const stanceGroup = parseStanceGroup(body.stanceGroup);
    const nodes = Array.isArray(body.nodes) ? body.nodes : [];
    const edges = Array.isArray(body.edges) ? body.edges : [];
    const draftText = typeof body.draftText === 'string' ? body.draftText : '';
    const revisionCount = Number(body.revisionCount) || 0;
    const recentAction = typeof body.recentAction === 'string' ? body.recentAction : undefined;

    await runProtectedAiEndpoint(
      req,
      res,
      {
        endpoint: '/api/ai/step-mentor',
        modelKey: 'gemini-4-hydrogen:medium',
        cacheScope: 'user',
        cacheTtlSeconds: 600,
        cachePayload: {
          topicPrompt,
          stanceGroup,
          nodes: nodes.map((n) => ({ id: n.id, type: n.type, title: n.title, reasoning: n.reasoning })),
          edges: edges.map((e) => ({ fromId: e.fromId, toId: e.toId, relation: e.relation })),
          draftText: draftText.trim(),
        },
        fallbackErrorMessage: 'Trợ lý theo bước hiện chưa thể phân tích bài làm.',
      },
      async () => {
        const analysis = await analyzeStudentStepAndCriticalCheck({
          topicTitle,
          topicPrompt,
          stanceGroup,
          nodes,
          edges,
          draftText,
          revisionCount,
          recentAction,
        });
        return { analysis };
      }
    );
  });

  // Gợi ý chủ đề nghị luận khi học sinh chưa biết viết gì
  app.post('/api/ai/suggest-topics', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Partial<{
      interestOrArea: string;
      existingTopics: string[];
    }>;

    const interestOrArea =
      typeof body.interestOrArea === 'string' ? body.interestOrArea.trim().slice(0, 200) : '';
    const existingTopics = Array.isArray(body.existingTopics)
      ? body.existingTopics.map((t) => String(t).slice(0, 160)).slice(0, 12)
      : [];

    await runProtectedAiEndpoint(
      req,
      res,
      {
        endpoint: '/api/ai/suggest-topics',
        modelKey: 'gemini-4-hydrogen:low',
        cacheScope: 'public_prompt',
        cacheTtlSeconds: 1800,
        cachePayload: { interestOrArea: interestOrArea.toLowerCase(), existingTopics },
        fallbackErrorMessage: 'Hiện không thể gợi ý chủ đề nghị luận mới.',
      },
      async () => {
        const topics = await suggestEssayTopics({ interestOrArea, existingTopics });
        return { topics };
      }
    );
  });

  // Gợi ý hướng triển khai ý tưởng trong lúc học sinh đang viết (không viết hộ bài)
  app.post('/api/ai/suggest-ideas', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Partial<{
      topicTitle: string;
      topicPrompt: string;
      stanceGroup: StanceGroup;
      nodes: ArgumentNode[];
      draftText: string;
      stuckNote: string;
    }>;

    const topicPrompt = (body.topicPrompt || '').trim();
    if (!topicPrompt) {
      res.status(400).json({ error: 'Thiếu đề bài nghị luận để gợi ý ý tưởng.' });
      return;
    }

    const topicTitle = typeof body.topicTitle === 'string' ? body.topicTitle.slice(0, 160) : undefined;
    const stanceGroup = parseStanceGroup(body.stanceGroup);
    const nodes = Array.isArray(body.nodes) ? body.nodes : [];
    const draftText = typeof body.draftText === 'string' ? body.draftText.slice(0, 12000) : '';
    const stuckNote = typeof body.stuckNote === 'string' ? body.stuckNote.trim().slice(0, 300) : undefined;

    await runProtectedAiEndpoint(
      req,
      res,
      {
        endpoint: '/api/ai/suggest-ideas',
        modelKey: 'gemini-4-hydrogen:low',
        cacheScope: 'user',
        cacheTtlSeconds: 600,
        cachePayload: {
          topicPrompt: topicPrompt.slice(0, 800),
          stanceGroup,
          nodes: nodes.map((n) => ({ type: n.type, title: n.title, reasoning: n.reasoning })),
          draftText: draftText.trim(),
          stuckNote,
        },
        fallbackErrorMessage: 'Hiện không thể gợi mở ý tưởng viết bài.',
      },
      async () => {
        const suggestion = await suggestWritingIdeas({
          topicTitle,
          topicPrompt: topicPrompt.slice(0, 800),
          stanceGroup,
          nodes,
          draftText,
          stuckNote,
        });
        return { suggestion };
      }
    );
  });

  // Tạo Sơ đồ Câu hỏi Dẫn dắt (Big Question -> Sub-questions -> Next Big Question -> Kết luận)
  app.post('/api/ai/guided-mindmap', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Partial<{
      topicTitle: string;
      topicPrompt: string;
      stanceGroup: StanceGroup;
      completedAnswers: Array<{ stageLabel: string; bigQuestion: string; bigAnswer: string }>;
    }>;

    const topicTitle = (body.topicTitle || '').trim();
    const topicPrompt = (body.topicPrompt || '').trim();
    if (!topicTitle && !topicPrompt) {
      res.status(400).json({ error: 'Thiếu Luận đề để tạo Sơ đồ Câu hỏi Dẫn dắt.' });
      return;
    }

    const completedAnswers = Array.isArray(body.completedAnswers)
      ? body.completedAnswers
          .filter((item) => item && String(item.bigAnswer || '').trim().length > 0)
          .slice(0, 8)
          .map((item) => ({
            stageLabel: String(item.stageLabel || '').slice(0, 80),
            bigQuestion: String(item.bigQuestion || '').slice(0, 260),
            bigAnswer: String(item.bigAnswer || '').slice(0, 600),
          }))
      : [];
    const stanceGroup = parseStanceGroup(body.stanceGroup);

    // Public cache ONLY when there are no student answers; private per-user cache whenever answers exist
    const cacheScope: AiCacheScope = completedAnswers.length === 0 ? 'public_prompt' : 'user';

    await runProtectedAiEndpoint(
      req,
      res,
      {
        endpoint: '/api/ai/guided-mindmap',
        modelKey: 'gemini-4-hydrogen:medium',
        cacheScope,
        cacheTtlSeconds: cacheScope === 'public_prompt' ? 3600 : 900,
        cachePayload: {
          topicTitle: topicTitle.slice(0, 160),
          topicPrompt: (topicPrompt || topicTitle).slice(0, 800),
          stanceGroup,
          completedAnswers,
        },
        fallbackErrorMessage: 'Hiện không thể tạo Sơ đồ Câu hỏi Dẫn dắt bằng AI.',
      },
      async () => {
        const guidedMap = await generateGuidedQuestionMap({
          topicTitle: topicTitle.slice(0, 160),
          topicPrompt: (topicPrompt || topicTitle).slice(0, 800),
          stanceGroup,
          completedAnswers,
        });
        return { guidedMap };
      }
    );
  });

  // Đặt câu hỏi kiểm chứng giả định khi học sinh bắt đầu viết Luận điểm trong Mindmap
  app.post('/api/ai/thesis-questions', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Partial<{
      topicPrompt: string;
      nodeType: NodeType;
      nodeTitle: string;
      nodeReasoning: string;
      warrantNote: string;
      existingQuestions: string[];
    }>;

    const topicPrompt = (body.topicPrompt || '').trim();
    const nodeTitle = (body.nodeTitle || '').trim();
    const nodeReasoning = (body.nodeReasoning || '').trim();
    if (!topicPrompt || (!nodeTitle && !nodeReasoning)) {
      res.status(400).json({ error: 'Hãy nhập nội dung Luận điểm trước khi yêu cầu đặt câu hỏi kiểm chứng.' });
      return;
    }

    const validTypes: NodeType[] = [
      'proposition',
      'thesis',
      'claim',
      'evidence',
      'counterargument',
      'rebuttal',
    ];
    const safeNodeType: NodeType = validTypes.includes(body.nodeType as NodeType)
      ? (body.nodeType as NodeType)
      : 'thesis';
    const warrantNote = typeof body.warrantNote === 'string' ? body.warrantNote.slice(0, 600) : undefined;
    const existingQuestions = Array.isArray(body.existingQuestions)
      ? body.existingQuestions.map((q) => String(q).slice(0, 240)).slice(0, 6)
      : [];

    await runProtectedAiEndpoint(
      req,
      res,
      {
        endpoint: '/api/ai/thesis-questions',
        modelKey: 'gemini-4-hydrogen:low',
        cacheScope: 'user',
        cacheTtlSeconds: 900,
        cachePayload: {
          topicPrompt: topicPrompt.slice(0, 800),
          nodeType: safeNodeType,
          nodeTitle: nodeTitle.slice(0, 200),
          nodeReasoning: nodeReasoning.slice(0, 1200),
          warrantNote,
          existingQuestions,
        },
        fallbackErrorMessage: 'Hiện không thể tạo câu hỏi kiểm chứng giả định cho Luận điểm.',
      },
      async () => {
        const checks = await generateThesisQuestions({
          topicPrompt: topicPrompt.slice(0, 800),
          nodeType: safeNodeType,
          nodeTitle: nodeTitle.slice(0, 200),
          nodeReasoning: nodeReasoning.slice(0, 1200),
          warrantNote,
          existingQuestions,
        });
        return { checks };
      }
    );
  });

  // Chấm độ chính xác của giả định dựa trên câu trả lời của học sinh bên dưới câu hỏi
  app.post('/api/ai/rate-assumption', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Partial<{
      topicPrompt: string;
      nodeTitle: string;
      nodeReasoning: string;
      targetAssumption: string;
      question: string;
      studentAnswer: string;
    }>;

    const topicPrompt = (body.topicPrompt || '').trim();
    const question = (body.question || '').trim();
    const studentAnswer = (body.studentAnswer || '').trim();

    if (!topicPrompt || !question) {
      res.status(400).json({ error: 'Thiếu ngữ cảnh đề bài hoặc câu hỏi kiểm chứng.' });
      return;
    }

    if (studentAnswer.length < 5) {
      res.status(400).json({
        error: 'Em hãy viết câu trả lời rõ ràng hơn một chút để hệ thống đánh giá độ chính xác của giả định.',
      });
      return;
    }

    const payload = {
      topicPrompt: topicPrompt.slice(0, 800),
      nodeTitle: (body.nodeTitle || '').trim().slice(0, 200),
      nodeReasoning: (body.nodeReasoning || '').trim().slice(0, 1200),
      targetAssumption: (body.targetAssumption || '').trim().slice(0, 400),
      question: question.slice(0, 400),
      studentAnswer: studentAnswer.slice(0, 1500),
    };

    await runProtectedAiEndpoint(
      req,
      res,
      {
        endpoint: '/api/ai/rate-assumption',
        modelKey: 'gemini-4-hydrogen:low',
        cacheScope: 'user',
        cacheTtlSeconds: 900,
        cachePayload: payload,
        fallbackErrorMessage: 'Hiện không thể chấm độ chính xác của giả định.',
      },
      async () => {
        const rating = await rateStudentAssumptionAnswer(payload);
        return { rating };
      }
    );
  });

  // Đề xuất thẻ kiến thức đã được phê duyệt khi phát hiện người học gặp khó khăn (chỉ đọc, không sửa kiến thức chuẩn)
  app.post('/api/ai/recommend-knowledge', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Partial<{
      topicTitle: string;
      topicPrompt: string;
      workspaceContext: 'guided_mindmap' | 'draft_editor';
      stageLabel: string;
      currentQuestion: string;
      currentText: string;
      triggerType: 'idle_30s' | 'manual';
      approvedCards: Array<{
        id?: string;
        skillCode?: string;
        branch?: KnowledgeBranch;
        title?: string;
        summary?: string;
        status?: string;
      }>;
    }>;

    const validBranches = new Set<KnowledgeBranch>([
      'khai_niem',
      'dang_bai',
      'cau_truc',
      'yeu_cau',
      'thao_tac',
      'bo_tro',
    ]);

    const approvedCards = (Array.isArray(body.approvedCards) ? body.approvedCards : [])
      .filter((c) => c && typeof c.id === 'string' && c.id.trim().length > 0 && (!c.status || c.status === 'approved'))
      .slice(0, 40)
      .map((c) => ({
        id: String(c.id).trim().slice(0, 128),
        skillCode: String(c.skillCode || 'KN-01').trim().slice(0, 12),
        branch: (validBranches.has(c.branch as KnowledgeBranch)
          ? c.branch
          : 'khai_niem') as KnowledgeBranch,
        title: String(c.title || '').trim().slice(0, 140),
        summary: String(c.summary || '').trim().slice(0, 300),
      }));

    if (approvedCards.length === 0) {
      res.status(400).json({
        error: 'Chưa có thẻ kiến thức đã phê duyệt nào để AI đề xuất.',
      });
      return;
    }

    const currentText = typeof body.currentText === 'string' ? body.currentText.slice(0, 4000) : '';
    const cacheScope: AiCacheScope = currentText.trim().length === 0 ? 'public_prompt' : 'user';
    const payload = {
      topicTitle: String(body.topicTitle || 'Nghị luận xã hội').slice(0, 160),
      topicPrompt: String(body.topicPrompt || '').slice(0, 800),
      workspaceContext: (body.workspaceContext === 'draft_editor'
        ? 'draft_editor'
        : 'guided_mindmap') as 'guided_mindmap' | 'draft_editor',
      stageLabel: typeof body.stageLabel === 'string' ? body.stageLabel.slice(0, 100) : undefined,
      currentQuestion:
        typeof body.currentQuestion === 'string' ? body.currentQuestion.slice(0, 320) : undefined,
      currentText,
      triggerType: (body.triggerType === 'idle_30s' ? 'idle_30s' : 'manual') as 'idle_30s' | 'manual',
      approvedCards,
    };

    await runProtectedAiEndpoint(
      req,
      res,
      {
        endpoint: '/api/ai/recommend-knowledge',
        modelKey: 'gemini-4-hydrogen:low',
        cacheScope,
        cacheTtlSeconds: cacheScope === 'public_prompt' ? 1800 : 600,
        cachePayload: {
          topicPrompt: payload.topicPrompt,
          workspaceContext: payload.workspaceContext,
          stageLabel: payload.stageLabel,
          currentQuestion: payload.currentQuestion,
          currentText: currentText.trim(),
          cardIds: approvedCards.map((c) => c.id),
        },
        fallbackErrorMessage: 'Hiện không thể đề xuất thẻ kiến thức phù hợp.',
      },
      async () => {
        const recommendation = await recommendApprovedKnowledgeCard(payload);
        return { recommendation };
      }
    );
  });

  // Gợi ý bằng chứng cụ thể, xác thực cho từng đề bài (cache công khai 1 giờ để tiết kiệm lượt AI)
  app.post('/api/ai/suggest-evidence', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Partial<{
      topicTitle: string;
      topicPrompt: string;
      stanceGroup: StanceGroup;
      focusStageLabel: string;
    }>;

    const topicTitle = String(body.topicTitle || '').trim().slice(0, 200);
    const topicPrompt = String(body.topicPrompt || '').trim().slice(0, 1000);
    if (!topicTitle && !topicPrompt) {
      res.status(400).json({ error: 'Thiếu đề bài để gợi ý bằng chứng cụ thể.' });
      return;
    }

    const stanceGroup = parseStanceGroup(body.stanceGroup);
    const focusStageLabel =
      typeof body.focusStageLabel === 'string'
        ? body.focusStageLabel.trim().slice(0, 120)
        : undefined;

    await runProtectedAiEndpoint(
      req,
      res,
      {
        endpoint: '/api/ai/suggest-evidence',
        modelKey: 'gemini-4-hydrogen:low',
        cacheScope: 'public_prompt',
        cacheTtlSeconds: 3600,
        cachePayload: {
          topicTitle: topicTitle.toLowerCase(),
          topicPrompt: topicPrompt.toLowerCase(),
          stanceGroup,
          focusStageLabel: focusStageLabel?.toLowerCase(),
        },
        fallbackErrorMessage: 'Hiện không thể gợi ý bằng chứng cho đề bài này.',
      },
      async () => {
        const evidences = await suggestTopicEvidence({
          topicTitle: topicTitle || topicPrompt.slice(0, 120),
          topicPrompt: topicPrompt || topicTitle,
          stanceGroup,
          focusStageLabel,
        });
        return { evidences };
      }
    );
  });

  // AI nhận xét & đề xuất điều chỉnh câu trả lời của học sinh trong Sơ đồ dẫn dắt / Sơ đồ tự do
  app.post('/api/ai/review-guided-answer', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Partial<{
      topicTitle: string;
      topicPrompt: string;
      stanceGroup: StanceGroup;
      stageLabel: string;
      question: string;
      studentAnswer: string;
      currentNodeType: GuidedAssignableNodeType;
      subAnswersSummary: string;
    }>;

    const studentAnswer = String(body.studentAnswer || '').trim();
    const question = String(body.question || '').trim();
    if (studentAnswer.length < 5) {
      res.status(400).json({
        error: 'Em hãy viết câu trả lời đầy đủ hơn (ít nhất 5 ký tự) để AI nhận xét và gợi ý điều chỉnh.',
      });
      return;
    }

    const topicTitle = String(body.topicTitle || '').trim().slice(0, 200);
    const topicPrompt = String(body.topicPrompt || '').trim().slice(0, 1000);
    const stanceGroup = parseStanceGroup(body.stanceGroup);
    const stageLabel = String(body.stageLabel || 'Câu trả lời lập luận').trim().slice(0, 120);
    const validRoles = new Set<GuidedAssignableNodeType>([
      'thesis',
      'claim',
      'evidence',
      'counterargument',
      'rebuttal',
    ]);
    const currentNodeType = validRoles.has(body.currentNodeType as GuidedAssignableNodeType)
      ? (body.currentNodeType as GuidedAssignableNodeType)
      : undefined;
    const subAnswersSummary =
      typeof body.subAnswersSummary === 'string'
        ? body.subAnswersSummary.trim().slice(0, 1000)
        : undefined;

    await runProtectedAiEndpoint(
      req,
      res,
      {
        endpoint: '/api/ai/review-guided-answer',
        modelKey: 'gemini-4-hydrogen:low',
        cacheScope: 'user',
        cacheTtlSeconds: 900,
        cachePayload: {
          topicPrompt: (topicPrompt || topicTitle).toLowerCase(),
          stanceGroup,
          stageLabel,
          question: question.slice(0, 360),
          studentAnswer: studentAnswer.slice(0, 1200),
          currentNodeType,
        },
        fallbackErrorMessage: 'Hiện không thể nhận xét câu trả lời lúc này.',
      },
      async () => {
        const review = await reviewGuidedStudentAnswer({
          topicTitle: topicTitle || 'Nghị luận xã hội',
          topicPrompt: topicPrompt || topicTitle,
          stanceGroup,
          stageLabel,
          question: question.slice(0, 360) || stageLabel,
          studentAnswer: studentAnswer.slice(0, 1200),
          currentNodeType,
          subAnswersSummary,
        });
        return { review };
      }
    );
  });

  // =========================================================================
  // TAVILY-POWERED EVIDENCE EXPLORER (Primary: Tavily Search API · Secondary: Gemini)
  // =========================================================================
  app.use(
    '/api/evidence',
    createEvidenceRouter({
      parseStanceGroup,
      runProtectedAiEndpoint,
    })
  );

  // =========================================================================
  // 4-STAGE ADAPTIVE IDEAFLOW PRACTICE ENDPOINTS
  // =========================================================================

  // Giai đoạn 1: Phân tích đề bài, tạo 2–4 câu trắc nghiệm định hướng & khởi tạo sẵn nhánh Giai đoạn 2
  app.post('/api/ai/practice/stage1', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Partial<{
      topicPrompt: string;
      stanceGroup: StanceGroup;
    }>;
    const topicPrompt = String(body.topicPrompt || '').trim();
    if (topicPrompt.length < 10) {
      res.status(400).json({
        error: 'Em hãy nhập đề bài nghị luận xã hội đầy đủ (tối thiểu 10 ký tự) trước khi phân tích.',
      });
      return;
    }

    const stanceGroup = parseStanceGroup(body.stanceGroup);
    const normalizedPrompt = topicPrompt.slice(0, 1000);

    await runProtectedAiEndpoint(
      req,
      res,
      {
        endpoint: '/api/ai/practice/stage1',
        modelKey: 'gemini-4-hydrogen:medium:v2-bundled-branches',
        cacheScope: 'public_prompt',
        cacheTtlSeconds: 3600,
        cachePayload: {
          topicPrompt: normalizedPrompt.toLowerCase(),
          stanceGroup,
        },
        fallbackErrorMessage: 'Hiện không thể phân tích đề bài cho Giai đoạn 1.',
      },
      async () => {
        return analyzePracticeStage1({
          topicPrompt: normalizedPrompt,
          stanceGroup,
        });
      }
    );
  });

  // Giai đoạn 2: Tạo 3–5 nhánh tư duy khám phá phù hợp với đề bài (chỉ gọi khi học sinh diễn đạt lại riêng hoặc bấm làm mới)
  app.post('/api/ai/practice/stage2', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Partial<{
      topicPrompt: string;
      problemAnalysis: PracticeProblemAnalysis;
      studentRestatement: string;
      stanceGroup: StanceGroup;
      regenerate?: boolean;
    }>;
    const topicPrompt = String(body.topicPrompt || '').trim();
    if (topicPrompt.length < 10 || !body.problemAnalysis) {
      res.status(400).json({
        error: 'Cần hoàn thành nhận diện vấn đề ở Giai đoạn 1 trước khi tạo các nhánh tư duy.',
      });
      return;
    }

    const studentRestatement = String(body.studentRestatement || '').trim().slice(0, 1500);
    const stanceGroup = parseStanceGroup(body.stanceGroup);
    const problemAnalysis = body.problemAnalysis;
    const cacheScope: AiCacheScope = studentRestatement.length === 0 ? 'public_prompt' : 'user';

    await runProtectedAiEndpoint(
      req,
      res,
      {
        endpoint: '/api/ai/practice/stage2',
        modelKey: 'gemini-4-hydrogen:low',
        cacheScope,
        cacheTtlSeconds: cacheScope === 'public_prompt' ? 3600 : 900,
        bypassCache: Boolean(body.regenerate),
        cachePayload: {
          topicPrompt: topicPrompt.slice(0, 1000),
          argumentTarget: problemAnalysis.argumentTarget,
          studentRestatement,
          stanceGroup,
        },
        fallbackErrorMessage: 'Hiện không thể tạo các nhánh tư duy cho Giai đoạn 2.',
      },
      async () => {
        const branches = await generatePracticeStage2Branches({
          topicPrompt: topicPrompt.slice(0, 1000),
          problemAnalysis,
          studentRestatement,
          stanceGroup,
        });
        return { branches };
      }
    );
  });

  // Giai đoạn 3: Tạo 1 câu hỏi thích ứng trọng tâm trong nhánh đang chọn
  app.post('/api/ai/practice/stage3-question', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Partial<{
      topicPrompt: string;
      problemAnalysis: PracticeProblemAnalysis;
      studentRestatement: string;
      branch: {
        direction: PracticeDirectionId;
        title: string;
        guidingHint?: string;
        targetQuestionCount: number;
        answeredSummaries: Array<{ prompt: string; format: string; studentAnswer: string }>;
      };
      masteredAspects: string[];
      mustIncludeSelfExpression: boolean;
    }>;

    const topicPrompt = String(body.topicPrompt || '').trim();
    if (!topicPrompt || !body.branch?.title) {
      res.status(400).json({ error: 'Thiếu ngữ cảnh đề bài hoặc nhánh tư duy.' });
      return;
    }

    const sanitizedPayload = {
      topicPrompt: topicPrompt.slice(0, 1000),
      problemAnalysis: body.problemAnalysis,
      studentRestatement: String(body.studentRestatement || '').trim().slice(0, 1500),
      branch: {
        direction: body.branch.direction || 'ban_chat',
        title: String(body.branch.title).slice(0, 260),
        guidingHint: body.branch.guidingHint ? String(body.branch.guidingHint).slice(0, 260) : undefined,
        targetQuestionCount: Math.max(2, Math.min(3, Number(body.branch.targetQuestionCount) || 3)),
        answeredSummaries: Array.isArray(body.branch.answeredSummaries)
          ? body.branch.answeredSummaries.slice(0, 6).map((a) => ({
              prompt: String(a?.prompt || '').slice(0, 320),
              format: String(a?.format || 'short_answer').slice(0, 32),
              studentAnswer: String(a?.studentAnswer || '').slice(0, 800),
            }))
          : [],
      },
      masteredAspects: Array.isArray(body.masteredAspects)
        ? body.masteredAspects.map((m) => String(m).slice(0, 180)).slice(0, 12)
        : [],
      mustIncludeSelfExpression: Boolean(body.mustIncludeSelfExpression),
    };

    await runProtectedAiEndpoint(
      req,
      res,
      {
        endpoint: '/api/ai/practice/stage3-question',
        modelKey: 'gemini-4-hydrogen:medium',
        cacheScope: 'user',
        cacheTtlSeconds: 600,
        cachePayload: sanitizedPayload,
        fallbackErrorMessage: 'Hiện không thể tạo câu hỏi thích ứng cho nhánh này.',
      },
      async () => {
        const question = await generatePracticeAdaptiveQuestion(sanitizedPayload);
        return { question };
      }
    );
  });

  // Giai đoạn 4: Phân tích câu trả lời theo 6 tiêu chí & điều phối câu hỏi tiếp theo
  app.post('/api/ai/practice/stage4-analyze', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Partial<{
      topicPrompt: string;
      problemAnalysis: PracticeProblemAnalysis;
      studentRestatement: string;
      branch: {
        direction: PracticeDirectionId;
        title: string;
        targetQuestionCount: number;
        answeredSummaries: Array<{ prompt: string; format: string; studentAnswer: string }>;
      };
      question: {
        questionType: PracticeQuestionType;
        format: PracticeQuestionFormat;
        prompt: string;
        expectedReference?: string;
      };
      studentAnswerSummary: string;
      masteredAspects: string[];
      remainingSlots: number;
      hasSelfExpressionTask: boolean;
      currentSupportLevel?: SupportLevel;
      clarificationTurns?: number;
    }>;

    const topicPrompt = String(body.topicPrompt || '').trim();
    const studentAnswerSummary = String(body.studentAnswerSummary || '').trim();
    if (!topicPrompt || !body.branch?.title || !body.question?.prompt) {
      res.status(400).json({ error: 'Thiếu dữ liệu câu hỏi hoặc nhánh để phân tích.' });
      return;
    }
    if (studentAnswerSummary.length < 2) {
      res.status(400).json({ error: 'Em hãy hoàn thành câu trả lời trước khi gửi phân tích.' });
      return;
    }

    const rawSupport = Number(body.currentSupportLevel);
    const currentSupportLevel: SupportLevel = [1, 2, 3, 4].includes(rawSupport)
      ? (rawSupport as SupportLevel)
      : 1;

    const sanitizedPayload = {
      topicPrompt: topicPrompt.slice(0, 1000),
      problemAnalysis: body.problemAnalysis,
      studentRestatement: String(body.studentRestatement || '').trim().slice(0, 1500),
      branch: {
        direction: body.branch.direction || 'ban_chat',
        title: String(body.branch.title).slice(0, 260),
        targetQuestionCount: Math.max(2, Math.min(3, Number(body.branch.targetQuestionCount) || 3)),
        answeredSummaries: Array.isArray(body.branch.answeredSummaries)
          ? body.branch.answeredSummaries.slice(0, 6).map((a) => ({
              prompt: String(a?.prompt || '').slice(0, 320),
              format: String(a?.format || 'short_answer').slice(0, 32),
              studentAnswer: String(a?.studentAnswer || '').slice(0, 800),
            }))
          : [],
      },
      question: {
        questionType: body.question.questionType || 'idea_formation',
        format: body.question.format || 'short_answer',
        prompt: String(body.question.prompt).slice(0, 600),
        expectedReference: body.question.expectedReference
          ? String(body.question.expectedReference).slice(0, 500)
          : undefined,
      },
      studentAnswerSummary: studentAnswerSummary.slice(0, 2200),
      masteredAspects: Array.isArray(body.masteredAspects)
        ? body.masteredAspects.map((m) => String(m).slice(0, 180)).slice(0, 12)
        : [],
      remainingSlots: Math.max(0, Math.min(3, Math.round(Number(body.remainingSlots) || 0))),
      hasSelfExpressionTask: Boolean(body.hasSelfExpressionTask),
      currentSupportLevel,
      clarificationTurns: Math.max(0, Math.min(5, Math.round(Number(body.clarificationTurns) || 0))),
    };

    await runProtectedAiEndpoint(
      req,
      res,
      {
        endpoint: '/api/ai/practice/stage4-analyze',
        modelKey: 'gemini-4-hydrogen:medium',
        cacheScope: 'user',
        cacheTtlSeconds: 600,
        cachePayload: sanitizedPayload,
        fallbackErrorMessage: 'Hiện không thể phân tích câu trả lời lúc này.',
      },
      async () => analyzePracticeAnswerAndNext(sanitizedPayload)
    );
  });

  // Giai đoạn 5: Mức độ hỗ trợ thích ứng (Mức 1 -> Mức 4)
  app.post('/api/ai/practice/support-step', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Partial<{
      topicPrompt: string;
      branchTitle: string;
      currentQuestion: string;
      currentDraft: string;
      targetLevel: SupportLevel;
      previousSupports: Array<{ level?: number; content?: string }>;
    }>;

    const topicPrompt = String(body.topicPrompt || '').trim();
    const currentQuestion = String(body.currentQuestion || '').trim();
    if (!topicPrompt || !currentQuestion) {
      res.status(400).json({ error: 'Thiếu ngữ cảnh câu hỏi để tạo mức hỗ trợ.' });
      return;
    }

    const rawLevel = Number(body.targetLevel);
    const targetLevel: SupportLevel = [1, 2, 3, 4].includes(rawLevel)
      ? (rawLevel as SupportLevel)
      : 2;

    const sanitizedPayload = {
      topicPrompt: topicPrompt.slice(0, 1000),
      branchTitle: String(body.branchTitle || '').slice(0, 260),
      currentQuestion: currentQuestion.slice(0, 600),
      currentDraft: String(body.currentDraft || '').slice(0, 1500),
      targetLevel,
      previousSupports: Array.isArray(body.previousSupports)
        ? body.previousSupports.slice(0, 4).map((s) => ({
            level: Number(s?.level) || 1,
            content: String(s?.content || '').slice(0, 300),
          }))
        : [],
    };

    await runProtectedAiEndpoint(
      req,
      res,
      {
        endpoint: '/api/ai/practice/support-step',
        modelKey: 'gemini-4-hydrogen:low',
        cacheScope: 'user',
        cacheTtlSeconds: 900,
        cachePayload: sanitizedPayload,
        fallbackErrorMessage: 'Hiện không thể tạo nội dung hỗ trợ lúc này.',
      },
      async () => {
        const supportStep = await generatePracticeSupportStep(sanitizedPayload);
        return { supportStep };
      }
    );
  });

  // Giai đoạn 6: Gợi ý diễn đạt của AI cho ý tưởng (chỉ chạy khi người học chủ động bấm xem, không tự ghi đè)
  app.post('/api/ai/practice/suggest-phrasing', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Partial<{
      topicPrompt: string;
      branchTitle: string;
      studentIdeaText: string;
    }>;

    const topicPrompt = String(body.topicPrompt || '').trim();
    const studentIdeaText = String(body.studentIdeaText || '').trim();
    if (!topicPrompt || studentIdeaText.length < 5) {
      res.status(400).json({
        error: 'Ý tưởng cần có ít nhất 5 ký tự để AI đề xuất cách diễn đạt rõ ràng hơn.',
      });
      return;
    }

    const sanitizedPayload = {
      topicPrompt: topicPrompt.slice(0, 1000),
      branchTitle: String(body.branchTitle || '').slice(0, 260),
      studentIdeaText: studentIdeaText.slice(0, 2200),
    };

    await runProtectedAiEndpoint(
      req,
      res,
      {
        endpoint: '/api/ai/practice/suggest-phrasing',
        modelKey: 'gemini-4-hydrogen:low',
        cacheScope: 'user',
        cacheTtlSeconds: 900,
        cachePayload: sanitizedPayload,
        fallbackErrorMessage: 'Hiện không thể tạo gợi ý diễn đạt lúc này.',
      },
      async () => {
        const suggestion = await suggestPracticeIdeaPhrasing(sanitizedPayload);
        return { suggestion };
      }
    );
  });

  // Gợi ý Socrates khi học sinh gặp khó khăn trong nhánh tư duy
  app.post('/api/ai/practice/hint', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Partial<{
      topicPrompt: string;
      branchTitle: string;
      currentQuestion: string;
      currentDraft: string;
    }>;

    const topicPrompt = String(body.topicPrompt || '').trim();
    const currentQuestion = String(body.currentQuestion || '').trim();
    if (!topicPrompt || !currentQuestion) {
      res.status(400).json({ error: 'Thiếu ngữ cảnh câu hỏi để tạo gợi ý.' });
      return;
    }

    const sanitizedPayload = {
      topicPrompt: topicPrompt.slice(0, 1000),
      branchTitle: String(body.branchTitle || '').slice(0, 260),
      currentQuestion: currentQuestion.slice(0, 600),
      currentDraft: String(body.currentDraft || '').slice(0, 1500),
    };

    await runProtectedAiEndpoint(
      req,
      res,
      {
        endpoint: '/api/ai/practice/hint',
        modelKey: 'gemini-4-hydrogen:low',
        cacheScope: 'user',
        cacheTtlSeconds: 900,
        cachePayload: sanitizedPayload,
        fallbackErrorMessage: 'Hiện không thể tạo gợi ý lúc này.',
      },
      async () => generatePracticeHint(sanitizedPayload)
    );
  });

  const distPath = path.resolve(process.cwd(), 'dist');
  const distIndexPath = path.resolve(distPath, 'index.html');
  const shouldUseViteDevServer =
    process.env.NODE_ENV === 'development' || !fs.existsSync(distIndexPath);

  if (shouldUseViteDevServer) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(
      express.static(distPath, {
        etag: true,
        lastModified: true,
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=3600');
          }
        },
      })
    );
    app.use((req: Request, res: Response, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(distIndexPath);
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`IdeaFlow server running on http://0.0.0.0:${PORT}`);
  });

  const handleGracefulShutdown = () => {
    securityEngine.flushNowSync();
    aiGateway.flushNowSync();
    server.close(() => process.exit(0));
  };
  process.once('SIGTERM', handleGracefulShutdown);
  process.once('SIGINT', handleGracefulShutdown);
}

startServer().catch((err) => {
  console.error('Failed to start IdeaFlow server:', err);
  process.exit(1);
});
