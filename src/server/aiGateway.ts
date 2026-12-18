import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type {
  AiAdminWarning,
  AiEndpointUsageSummary,
  AiQuotaConfig,
  AiQuotaErrorRecord,
  AiQuotaScope,
  AiUsageDashboardSummary,
  AiUserUsageSummary,
} from '../types.ts';
import { maskEmailHint } from './securityEngine.ts';

export const DEFAULT_AI_QUOTA_CONFIG: AiQuotaConfig = {
  userHourlyLimit: Math.max(5, Number(process.env.AI_USER_HOURLY_LIMIT) || 25),
  userDailyLimit: Math.max(10, Number(process.env.AI_USER_DAILY_LIMIT) || 80),
  staffMultiplier: Math.max(1, Math.min(10, Number(process.env.AI_STAFF_QUOTA_MULTIPLIER) || 3)),
  appDailyQuotaBudget: Math.max(50, Number(process.env.AI_APP_DAILY_QUOTA_BUDGET) || 1200),
  warningThresholdPercent: Math.max(
    50,
    Math.min(95, Number(process.env.AI_QUOTA_WARNING_PERCENT) || 75)
  ),
  defaultCacheTtlSeconds: Math.max(60, Number(process.env.AI_CACHE_TTL_SECONDS) || 900),
  publicCacheTtlSeconds: Math.max(300, Number(process.env.AI_PUBLIC_CACHE_TTL_SECONDS) || 3600),
  idempotencyTtlSeconds: Math.max(30, Number(process.env.AI_IDEMPOTENCY_TTL_SECONDS) || 300),
};

export function validateAiQuotaConfigPatch(
  patch: Partial<AiQuotaConfig>,
  current: AiQuotaConfig
): AiQuotaConfig {
  const clamp = (val: unknown, min: number, max: number, fallback: number): number => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  };

  const userHourlyLimit = clamp(patch.userHourlyLimit, 3, 500, current.userHourlyLimit);
  const rawDaily = clamp(patch.userDailyLimit, 5, 2000, current.userDailyLimit);
  return {
    userHourlyLimit,
    userDailyLimit: Math.max(userHourlyLimit, rawDaily),
    staffMultiplier: clamp(patch.staffMultiplier, 1, 10, current.staffMultiplier),
    appDailyQuotaBudget: clamp(patch.appDailyQuotaBudget, 20, 100000, current.appDailyQuotaBudget),
    warningThresholdPercent: clamp(
      patch.warningThresholdPercent,
      50,
      95,
      current.warningThresholdPercent
    ),
    defaultCacheTtlSeconds: clamp(
      patch.defaultCacheTtlSeconds,
      60,
      86400,
      current.defaultCacheTtlSeconds
    ),
    publicCacheTtlSeconds: clamp(
      patch.publicCacheTtlSeconds,
      120,
      86400,
      current.publicCacheTtlSeconds
    ),
    idempotencyTtlSeconds: clamp(
      patch.idempotencyTtlSeconds,
      30,
      3600,
      current.idempotencyTtlSeconds
    ),
  };
}

export class AiGatewayError extends Error {
  public readonly statusCode: number;
  public readonly quotaScope?: AiQuotaScope;
  public readonly retryAfterSeconds?: number;
  public readonly canRetry: boolean;
  public readonly upstreamReason?: string;

  constructor(params: {
    message: string;
    statusCode: number;
    quotaScope?: AiQuotaScope;
    retryAfterSeconds?: number;
    canRetry?: boolean;
    upstreamReason?: string;
  }) {
    super(params.message);
    this.name = 'AiGatewayError';
    this.statusCode = params.statusCode;
    this.quotaScope = params.quotaScope;
    this.retryAfterSeconds = params.retryAfterSeconds;
    this.canRetry = params.canRetry ?? params.statusCode !== 429;
    this.upstreamReason = params.upstreamReason;
  }
}

export interface ParsedGeminiError {
  statusCode: number;
  isQuotaError: boolean;
  quotaScope?: AiQuotaScope;
  retryAfterSeconds?: number;
  canRetry: boolean;
  friendlyMessage: string;
  upstreamReason: string;
}

/**
 * Inspects errors thrown by @google/genai (HTTP 429 RESOURCE_EXHAUSTED, RetryInfo,
 * daily RPD vs per-minute RPM/TPM limits, 503 overload, 403/400 key errors) and maps
 * them to structured retry guidance + friendly Vietnamese student messaging.
 */
export function parseGeminiUpstreamError(error: unknown): ParsedGeminiError {
  const errObj = (error && typeof error === 'object' ? error : {}) as Record<string, unknown>;
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : typeof errObj.message === 'string'
          ? errObj.message
          : JSON.stringify(error ?? '');
  const lower = rawMessage.toLowerCase();

  const statusCandidates = [
    errObj.status,
    errObj.statusCode,
    errObj.code,
    (errObj.error as Record<string, unknown> | undefined)?.code,
  ];
  let detectedStatus = 500;
  for (const cand of statusCandidates) {
    const n = Number(cand);
    if (Number.isFinite(n) && n >= 400 && n < 600) {
      detectedStatus = n;
      break;
    }
  }
  if (detectedStatus === 500 && /\b429\b|resource_exhausted|quota/i.test(rawMessage)) {
    detectedStatus = 429;
  } else if (detectedStatus === 500 && /\b503\b|unavailable|overloaded/i.test(rawMessage)) {
    detectedStatus = 503;
  } else if (detectedStatus === 500 && /\b403\b|permission_denied/i.test(rawMessage)) {
    detectedStatus = 403;
  } else if (detectedStatus === 500 && /\b400\b|api_key_invalid/i.test(rawMessage)) {
    detectedStatus = 400;
  }

  // Extract retryDelay from Google RetryInfo ("retryDelay":"42s", "Please retry in 38.4s", headers)
  let retryAfterSeconds: number | undefined;
  const retryHeader =
    (errObj.headers as Record<string, unknown> | undefined)?.['retry-after'] ??
    (errObj.response as { headers?: Record<string, unknown> } | undefined)?.headers?.['retry-after'];
  if (retryHeader !== undefined) {
    const parsed = Number(retryHeader);
    if (Number.isFinite(parsed) && parsed > 0) {
      retryAfterSeconds = Math.ceil(parsed);
    }
  }

  if (retryAfterSeconds === undefined) {
    const delayMatch =
      rawMessage.match(/\\?"retryDelay\\?"\s*:\s*\\?"(\d+(?:\.\d+)?)s\\?"/i) ||
      rawMessage.match(/retry\s+in\s+(\d+(?:\.\d+)?)\s*s/i) ||
      rawMessage.match(/retry[-_]?after[:\s]+(\d+)/i);
    if (delayMatch) {
      const parsed = Number(delayMatch[1]);
      if (Number.isFinite(parsed) && parsed > 0) {
        retryAfterSeconds = Math.ceil(parsed);
      }
    }
  }

  if (retryAfterSeconds !== undefined) {
    retryAfterSeconds = Math.max(5, Math.min(3600, retryAfterSeconds));
  }

  const isQuotaError =
    detectedStatus === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota exceeded') ||
    lower.includes('exceeded your current quota') ||
    lower.includes('rate limit');

  if (isQuotaError) {
    const isDailyExhausted =
      /per\s*day|requestsperday|rpd|daily\s+limit|limit:\s*0|free_tier_requests.*day/i.test(
        rawMessage
      );

    if (isDailyExhausted) {
      return {
        statusCode: 429,
        isQuotaError: true,
        quotaScope: 'upstream_daily',
        retryAfterSeconds: retryAfterSeconds ?? 3600,
        canRetry: false,
        friendlyMessage:
          'Hệ thống AI đã tạm hết hạn mức sử dụng trong ngày. Em vẫn có thể tiếp tục soạn bài, vẽ bản đồ lập luận và xem Thẻ kiến thức chuẩn; AI sẽ mở lại vào chu kỳ mới.',
        upstreamReason: rawMessage.slice(0, 260),
      };
    }

    const waitSec = retryAfterSeconds ?? 30;
    return {
      statusCode: 429,
      isQuotaError: true,
      quotaScope: 'upstream_minute',
      retryAfterSeconds: waitSec,
      canRetry: true,
      friendlyMessage: `Hệ thống AI đang có nhiều lượt yêu cầu cùng lúc. Em vui lòng chờ khoảng ${waitSec} giây rồi thử lại (dữ liệu bài làm của em vẫn được giữ nguyên).`,
      upstreamReason: rawMessage.slice(0, 260),
    };
  }

  if (detectedStatus === 503) {
    return {
      statusCode: 503,
      isQuotaError: false,
      retryAfterSeconds: retryAfterSeconds ?? 15,
      canRetry: true,
      friendlyMessage:
        'Dịch vụ AI tạm thời quá tải trong giây lát. Em vui lòng thử lại sau khoảng 15 giây.',
      upstreamReason: rawMessage.slice(0, 260),
    };
  }

  if (detectedStatus === 400 && /api_key|api key/i.test(rawMessage)) {
    return {
      statusCode: 400,
      isQuotaError: false,
      canRetry: false,
      friendlyMessage:
        'Chưa cấu hình hoặc khóa Gemini API không hợp lệ. Vui lòng kiểm tra trong mục Settings > Secrets.',
      upstreamReason: rawMessage.slice(0, 200),
    };
  }

  if (detectedStatus === 403) {
    return {
      statusCode: 403,
      isQuotaError: false,
      canRetry: false,
      friendlyMessage:
        'Khóa Gemini API hiện không có quyền truy cập mô hình này. Quản trị viên vui lòng kiểm tra cài đặt API key.',
      upstreamReason: rawMessage.slice(0, 200),
    };
  }

  return {
    statusCode: detectedStatus >= 400 && detectedStatus < 600 ? detectedStatus : 500,
    isQuotaError: false,
    canRetry: true,
    friendlyMessage:
      'Hiện chưa thể kết nối dịch vụ AI lúc này. Dữ liệu bài làm của em vẫn an toàn, hãy thử lại sau ít phút.',
    upstreamReason: rawMessage.slice(0, 260),
  };
}

/**
 * Deterministic canonical JSON serializer so semantically identical request inputs
 * produce identical cache keys regardless of property insertion order.
 */
export function canonicalStableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStableJson(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStableJson(obj[k])}`).join(',')}}`;
}

function getUtcDateKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function getNextUtcMidnightMs(nowMs: number): number {
  const d = new Date(nowMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 5);
}

function deepClone<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

interface StoredUserUsage {
  uid: string;
  email: string;
  displayName: string;
  isStaff: boolean;
  totalRequests: number;
  upstreamCalls: number;
  cachedHits: number;
  deduplicatedHits: number;
  failedCalls: number;
  hourlyTimestamps: number[];
  dailyDateKey: string;
  dailyUpstreamCount: number;
  lastRequestAt: string;
}

interface StoredEndpointStats {
  endpoint: string;
  totalRequests: number;
  upstreamCalls: number;
  cachedHits: number;
  deduplicatedHits: number;
  failedCalls: number;
  quotaErrors: number;
}

interface PersistedAiGatewayState {
  version: number;
  config: AiQuotaConfig;
  counters: {
    totalRequests: number;
    upstreamGeminiCalls: number;
    successfulRequests: number;
    failedRequests: number;
    cachedResponses: number;
    deduplicatedRequests: number;
    quotaErrors429: number;
    dailyDateKey: string;
    upstreamCallsToday: number;
  };
  upstreamCooldownUntilMs: number;
  dailyCircuitOpenUntilMs: number;
  users: Record<string, StoredUserUsage>;
  endpoints: Record<string, StoredEndpointStats>;
  recentQuotaErrors: AiQuotaErrorRecord[];
}

interface CacheEntry {
  value: unknown;
  expiresAt: number;
  createdAt: number;
  scope: 'public_prompt' | 'user';
  ownerUid?: string;
}

interface IdempotencyEntry {
  value: unknown;
  expiresAt: number;
  ownerUid: string;
}

export type AiCacheScope = 'public_prompt' | 'user';

export interface AiExecutionContext {
  endpoint: string;
  uid: string;
  email: string;
  displayName: string;
  isAdmin: boolean;
  isTeacher: boolean;
  modelKey: string;
  /**
   * 'public_prompt' ONLY for stateless educational inputs containing ZERO user draft/private data.
   * 'user' strictly isolates cache entries by uid so one user never sees another user's private output.
   */
  cacheScope: AiCacheScope;
  cachePayload: unknown;
  cacheTtlSeconds?: number;
  bypassCache?: boolean;
  idempotencyKey?: string;
  nowMs?: number;
}

export interface AiExecutionOutcome<T> {
  data: T;
  fromCache: boolean;
  deduplicated: boolean;
  quotaMeta: {
    userHourlyUsed: number;
    userHourlyLimit: number;
    userDailyUsed: number;
    userDailyLimit: number;
  };
}

const MAX_RESPONSE_CACHE_ENTRIES = 400;
const MAX_IDEMPOTENCY_ENTRIES = 800;

function createInitialState(config: AiQuotaConfig, nowMs: number): PersistedAiGatewayState {
  return {
    version: 1,
    config: { ...config },
    counters: {
      totalRequests: 0,
      upstreamGeminiCalls: 0,
      successfulRequests: 0,
      failedRequests: 0,
      cachedResponses: 0,
      deduplicatedRequests: 0,
      quotaErrors429: 0,
      dailyDateKey: getUtcDateKey(nowMs),
      upstreamCallsToday: 0,
    },
    upstreamCooldownUntilMs: 0,
    dailyCircuitOpenUntilMs: 0,
    users: {},
    endpoints: {},
    recentQuotaErrors: [],
  };
}

export class AiGateway {
  private storePath: string;
  private persistToDisk: boolean;
  private state: PersistedAiGatewayState;
  private responseCache = new Map<string, CacheEntry>();
  private idempotencyStore = new Map<string, IdempotencyEntry>();
  private inFlight = new Map<string, Promise<unknown>>();
  private txChain: Promise<unknown> = Promise.resolve();
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private flushDirty = false;
  private diskWriteChain: Promise<void> = Promise.resolve();

  constructor(options: {
    storePath?: string;
    persistToDisk?: boolean;
    initialConfig?: Partial<AiQuotaConfig>;
  } = {}) {
    const dataDir = path.resolve(process.cwd(), 'data');
    this.storePath = options.storePath ?? path.resolve(dataDir, 'ai-gateway.json');
    this.persistToDisk = options.persistToDisk ?? true;
    const mergedConfig = validateAiQuotaConfigPatch(
      options.initialConfig || {},
      DEFAULT_AI_QUOTA_CONFIG
    );
    this.state = this.loadInitialState(mergedConfig);
  }

  private ensureWritableDir(): boolean {
    if (!this.persistToDisk) return false;
    try {
      const dir = path.dirname(this.storePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.accessSync(dir, fs.constants.W_OK);
      return true;
    } catch {
      try {
        const fallbackDir = path.join(os.tmpdir(), 'ideaflow-ai-gateway');
        if (!fs.existsSync(fallbackDir)) {
          fs.mkdirSync(fallbackDir, { recursive: true });
        }
        this.storePath = path.join(fallbackDir, 'ai-gateway.json');
        return true;
      } catch {
        this.persistToDisk = false;
        return false;
      }
    }
  }

  private loadInitialState(defaultConfig: AiQuotaConfig): PersistedAiGatewayState {
    const nowMs = Date.now();
    const empty = createInitialState(defaultConfig, nowMs);
    if (!this.persistToDisk) return empty;
    this.ensureWritableDir();
    if (!fs.existsSync(this.storePath)) return empty;
    try {
      const parsed = JSON.parse(
        fs.readFileSync(this.storePath, 'utf-8')
      ) as Partial<PersistedAiGatewayState>;
      return {
        ...empty,
        ...parsed,
        config: validateAiQuotaConfigPatch(parsed.config || {}, defaultConfig),
        counters: {
          ...empty.counters,
          ...(parsed.counters || {}),
        },
        users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
        endpoints: parsed.endpoints && typeof parsed.endpoints === 'object' ? parsed.endpoints : {},
        recentQuotaErrors: Array.isArray(parsed.recentQuotaErrors)
          ? parsed.recentQuotaErrors.slice(-50)
          : [],
      };
    } catch {
      return empty;
    }
  }

  private scheduleDiskFlush(): void {
    if (!this.persistToDisk) return;
    this.flushDirty = true;
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      if (!this.flushDirty || !this.ensureWritableDir()) return;
      this.flushDirty = false;
      const serialized = JSON.stringify(this.state);
      const targetPath = this.storePath;
      const dir = path.dirname(targetPath);
      this.diskWriteChain = this.diskWriteChain
        .then(async () => {
          const tmpPath = path.resolve(dir, `.ai-gateway.${crypto.randomUUID()}.tmp.json`);
          await fs.promises.writeFile(tmpPath, serialized, 'utf-8');
          await fs.promises.rename(tmpPath, targetPath);
        })
        .catch((err) => {
          console.warn('AiGateway async flush fallback:', err);
        });
    }, 250);
    if (typeof this.flushTimer.unref === 'function') {
      this.flushTimer.unref();
    }
  }

  public flushNowSync(): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (!this.flushDirty || !this.ensureWritableDir()) return;
    try {
      const dir = path.dirname(this.storePath);
      const tmpPath = path.resolve(dir, `.ai-gateway.${crypto.randomUUID()}.tmp.json`);
      fs.writeFileSync(tmpPath, JSON.stringify(this.state), 'utf-8');
      fs.renameSync(tmpPath, this.storePath);
      this.flushDirty = false;
    } catch {
      // Non-fatal on shutdown
    }
  }

  private runAtomic<T>(fn: (state: PersistedAiGatewayState) => T): Promise<T> {
    const run = this.txChain.then(() => {
      const result = fn(this.state);
      this.scheduleDiskFlush();
      return result;
    });
    this.txChain = run.catch(() => undefined);
    return run;
  }

  private ensureEndpoint(state: PersistedAiGatewayState, endpoint: string): StoredEndpointStats {
    let ep = state.endpoints[endpoint];
    if (!ep) {
      ep = {
        endpoint,
        totalRequests: 0,
        upstreamCalls: 0,
        cachedHits: 0,
        deduplicatedHits: 0,
        failedCalls: 0,
        quotaErrors: 0,
      };
      state.endpoints[endpoint] = ep;
    }
    return ep;
  }

  private ensureUser(
    state: PersistedAiGatewayState,
    ctx: { uid: string; email: string; displayName: string; isAdmin: boolean; isTeacher: boolean },
    nowMs: number
  ): StoredUserUsage {
    const today = getUtcDateKey(nowMs);
    const hourCutoff = nowMs - 3_600_000;
    let u = state.users[ctx.uid];
    if (!u) {
      u = {
        uid: ctx.uid,
        email: ctx.email,
        displayName: ctx.displayName || 'Người dùng IdeaFlow',
        isStaff: ctx.isAdmin || ctx.isTeacher,
        totalRequests: 0,
        upstreamCalls: 0,
        cachedHits: 0,
        deduplicatedHits: 0,
        failedCalls: 0,
        hourlyTimestamps: [],
        dailyDateKey: today,
        dailyUpstreamCount: 0,
        lastRequestAt: new Date(nowMs).toISOString(),
      };
      state.users[ctx.uid] = u;
    } else {
      if (ctx.email) u.email = ctx.email;
      if (ctx.displayName) u.displayName = ctx.displayName;
      u.isStaff = ctx.isAdmin || ctx.isTeacher;
      u.hourlyTimestamps = u.hourlyTimestamps.filter((ts) => ts >= hourCutoff);
      if (u.dailyDateKey !== today) {
        u.dailyDateKey = today;
        u.dailyUpstreamCount = 0;
      }
      u.lastRequestAt = new Date(nowMs).toISOString();
    }
    return u;
  }

  private getEffectiveUserLimits(state: PersistedAiGatewayState, isStaff: boolean): {
    hourlyLimit: number;
    dailyLimit: number;
  } {
    const mult = isStaff ? state.config.staffMultiplier : 1;
    return {
      hourlyLimit: state.config.userHourlyLimit * mult,
      dailyLimit: state.config.userDailyLimit * mult,
    };
  }

  private rollDailyCounterIfNeeded(state: PersistedAiGatewayState, nowMs: number): void {
    const today = getUtcDateKey(nowMs);
    if (state.counters.dailyDateKey !== today) {
      state.counters.dailyDateKey = today;
      state.counters.upstreamCallsToday = 0;
    }
    if (state.dailyCircuitOpenUntilMs > 0 && nowMs >= state.dailyCircuitOpenUntilMs) {
      state.dailyCircuitOpenUntilMs = 0;
    }
    if (state.upstreamCooldownUntilMs > 0 && nowMs >= state.upstreamCooldownUntilMs) {
      state.upstreamCooldownUntilMs = 0;
    }
  }

  private recordQuotaErrorInternal(
    state: PersistedAiGatewayState,
    params: {
      uid?: string;
      email?: string;
      endpoint: string;
      quotaScope: AiQuotaScope;
      httpStatus: number;
      retryAfterSeconds?: number;
      friendlyMessage: string;
      upstreamReason?: string;
      nowMs: number;
    }
  ): void {
    state.counters.quotaErrors429 += 1;
    const ep = this.ensureEndpoint(state, params.endpoint);
    ep.quotaErrors += 1;
    state.recentQuotaErrors.push({
      id: `qerr-${crypto.randomUUID().slice(0, 10)}`,
      timestamp: new Date(params.nowMs).toISOString(),
      uid: params.uid,
      accountHint: maskEmailHint(params.email),
      endpoint: params.endpoint,
      quotaScope: params.quotaScope,
      httpStatus: params.httpStatus,
      retryAfterSeconds: params.retryAfterSeconds,
      friendlyMessage: params.friendlyMessage,
      upstreamReason: params.upstreamReason ? params.upstreamReason.slice(0, 220) : undefined,
    });
    if (state.recentQuotaErrors.length > 50) {
      state.recentQuotaErrors = state.recentQuotaErrors.slice(-50);
    }
  }

  private computeCacheKey(ctx: AiExecutionContext): string {
    const scopePrefix = ctx.cacheScope === 'public_prompt' ? 'pub' : `usr:${ctx.uid}`;
    const raw = `${scopePrefix}|${ctx.endpoint}|${ctx.modelKey}|${canonicalStableJson(ctx.cachePayload)}`;
    return crypto.createHash('sha256').update(raw).digest('hex');
  }

  private sanitizeIdempotencyKey(raw?: string): string | null {
    if (!raw || typeof raw !== 'string') return null;
    const clean = raw.trim().replace(/[^a-zA-Z0-9_\-:.]/g, '').slice(0, 128);
    return clean.length >= 6 ? clean : null;
  }

  private pruneResponseCache(nowMs: number): void {
    for (const [k, entry] of this.responseCache.entries()) {
      if (entry.expiresAt <= nowMs) this.responseCache.delete(k);
    }
    while (this.responseCache.size >= MAX_RESPONSE_CACHE_ENTRIES) {
      const oldest = this.responseCache.keys().next().value;
      if (oldest === undefined) break;
      this.responseCache.delete(oldest);
    }
  }

  private pruneIdempotencyStore(nowMs: number): void {
    for (const [k, entry] of this.idempotencyStore.entries()) {
      if (entry.expiresAt <= nowMs) this.idempotencyStore.delete(k);
    }
    while (this.idempotencyStore.size >= MAX_IDEMPOTENCY_ENTRIES) {
      const oldest = this.idempotencyStore.keys().next().value;
      if (oldest === undefined) break;
      this.idempotencyStore.delete(oldest);
    }
  }

  /**
   * Executes a Gemini AI operation through the full protection pipeline:
   * 1) Idempotency lookup (scoped per user + endpoint)
   * 2) Response cache lookup (privacy-isolated for user scope, shared only for public prompts)
   * 3) In-flight coalescing (concurrent identical requests share 1 upstream Gemini call)
   * 4) Atomic quota & circuit-breaker gate (user hourly/daily + app daily budget + upstream 429 cooldown/daily breaker)
   * 5) Single upstream Gemini invocation + structured 429 error classification + cache/idempotency storage
   */
  public async execute<T>(
    ctx: AiExecutionContext,
    executor: () => Promise<T>
  ): Promise<AiExecutionOutcome<T>> {
    const nowMs = ctx.nowMs ?? Date.now();
    const cleanIdem = this.sanitizeIdempotencyKey(ctx.idempotencyKey);
    const idemStoreKey = cleanIdem ? `${ctx.uid}|${ctx.endpoint}|${cleanIdem}` : null;
    const cacheKey = this.computeCacheKey(ctx);
    const inFlightKey = idemStoreKey ? `idem:${idemStoreKey}` : `cache:${ctx.uid}:${cacheKey}`;

    // 1. Server-side Idempotency hit (retries NEVER trigger a second Gemini call)
    if (idemStoreKey) {
      const stored = this.idempotencyStore.get(idemStoreKey);
      if (stored && stored.expiresAt > nowMs && stored.ownerUid === ctx.uid) {
        const quotaMeta = await this.runAtomic((state) => {
          this.rollDailyCounterIfNeeded(state, nowMs);
          state.counters.totalRequests += 1;
          state.counters.successfulRequests += 1;
          state.counters.deduplicatedRequests += 1;
          const ep = this.ensureEndpoint(state, ctx.endpoint);
          ep.totalRequests += 1;
          ep.deduplicatedHits += 1;
          const u = this.ensureUser(state, ctx, nowMs);
          u.totalRequests += 1;
          u.deduplicatedHits += 1;
          const limits = this.getEffectiveUserLimits(state, u.isStaff);
          return {
            userHourlyUsed: u.hourlyTimestamps.length,
            userHourlyLimit: limits.hourlyLimit,
            userDailyUsed: u.dailyUpstreamCount,
            userDailyLimit: limits.dailyLimit,
          };
        });
        return {
          data: deepClone(stored.value as T),
          fromCache: false,
          deduplicated: true,
          quotaMeta,
        };
      }
    }

    // 2. Response Cache hit (strict privacy isolation: 'user' entries verified against ownerUid)
    if (!ctx.bypassCache) {
      const cached = this.responseCache.get(cacheKey);
      const privacyValid =
        cached &&
        cached.expiresAt > nowMs &&
        (cached.scope === 'public_prompt' || cached.ownerUid === ctx.uid);
      if (privacyValid && cached) {
        const quotaMeta = await this.runAtomic((state) => {
          this.rollDailyCounterIfNeeded(state, nowMs);
          state.counters.totalRequests += 1;
          state.counters.successfulRequests += 1;
          state.counters.cachedResponses += 1;
          const ep = this.ensureEndpoint(state, ctx.endpoint);
          ep.totalRequests += 1;
          ep.cachedHits += 1;
          const u = this.ensureUser(state, ctx, nowMs);
          u.totalRequests += 1;
          u.cachedHits += 1;
          const limits = this.getEffectiveUserLimits(state, u.isStaff);
          return {
            userHourlyUsed: u.hourlyTimestamps.length,
            userHourlyLimit: limits.hourlyLimit,
            userDailyUsed: u.dailyUpstreamCount,
            userDailyLimit: limits.dailyLimit,
          };
        });
        if (idemStoreKey) {
          this.pruneIdempotencyStore(nowMs);
          this.idempotencyStore.set(idemStoreKey, {
            value: deepClone(cached.value),
            expiresAt: nowMs + this.state.config.idempotencyTtlSeconds * 1000,
            ownerUid: ctx.uid,
          });
        }
        return {
          data: deepClone(cached.value as T),
          fromCache: true,
          deduplicated: false,
          quotaMeta,
        };
      }
    }

    // 3. In-flight request coalescing (prevents concurrent double-clicks from duplicating Gemini calls)
    const existingFlight = this.inFlight.get(inFlightKey);
    if (existingFlight) {
      const sharedResult = (await existingFlight) as T;
      const quotaMeta = await this.runAtomic((state) => {
        this.rollDailyCounterIfNeeded(state, nowMs);
        state.counters.totalRequests += 1;
        state.counters.successfulRequests += 1;
        state.counters.deduplicatedRequests += 1;
        const ep = this.ensureEndpoint(state, ctx.endpoint);
        ep.totalRequests += 1;
        ep.deduplicatedHits += 1;
        const u = this.ensureUser(state, ctx, nowMs);
        u.totalRequests += 1;
        u.deduplicatedHits += 1;
        const limits = this.getEffectiveUserLimits(state, u.isStaff);
        return {
          userHourlyUsed: u.hourlyTimestamps.length,
          userHourlyLimit: limits.hourlyLimit,
          userDailyUsed: u.dailyUpstreamCount,
          userDailyLimit: limits.dailyLimit,
        };
      });
      return {
        data: deepClone(sharedResult),
        fromCache: false,
        deduplicated: true,
        quotaMeta,
      };
    }

    // 4. Register in-flight promise BEFORE awaiting async quota reservation so parallel callers coalesce immediately
    let resolveFlight!: (val: T) => void;
    let rejectFlight!: (err: unknown) => void;
    const flightPromise = new Promise<T>((resolve, reject) => {
      resolveFlight = resolve;
      rejectFlight = reject;
    });
    // Prevent unhandled rejection warnings when no secondary listener attaches
    flightPromise.catch(() => undefined);
    this.inFlight.set(inFlightKey, flightPromise);

    try {
      // 5. Atomic Backend Quota & Circuit-Breaker Check
      const reservedQuota = await this.runAtomic((state) => {
        this.rollDailyCounterIfNeeded(state, nowMs);
        state.counters.totalRequests += 1;
        const ep = this.ensureEndpoint(state, ctx.endpoint);
        ep.totalRequests += 1;
        const u = this.ensureUser(state, ctx, nowMs);
        u.totalRequests += 1;

        const limits = this.getEffectiveUserLimits(state, u.isStaff);

        // 5a. Upstream daily quota circuit breaker (do NOT keep hammering Google when daily quota is exhausted!)
        if (state.dailyCircuitOpenUntilMs > nowMs) {
          const retrySec = Math.max(60, Math.ceil((state.dailyCircuitOpenUntilMs - nowMs) / 1000));
          const msg =
            'Hệ thống AI đã chạm hạn mức ngày của máy chủ. Em vẫn có thể soạn thảo, vẽ bản đồ và mở Thẻ kiến thức chuẩn bình thường; AI sẽ mở lại vào chu kỳ mới.';
          state.counters.failedRequests += 1;
          ep.failedCalls += 1;
          u.failedCalls += 1;
          this.recordQuotaErrorInternal(state, {
            uid: ctx.uid,
            email: ctx.email,
            endpoint: ctx.endpoint,
            quotaScope: 'upstream_daily',
            httpStatus: 429,
            retryAfterSeconds: retrySec,
            friendlyMessage: msg,
            upstreamReason: 'Circuit breaker active: upstream daily quota exhausted',
            nowMs,
          });
          throw new AiGatewayError({
            message: msg,
            statusCode: 429,
            quotaScope: 'upstream_daily',
            retryAfterSeconds: retrySec,
            canRetry: false,
          });
        }

        // 5b. Upstream per-minute Retry-After cooldown (respect Google's retry instructions!)
        if (state.upstreamCooldownUntilMs > nowMs) {
          const retrySec = Math.max(1, Math.ceil((state.upstreamCooldownUntilMs - nowMs) / 1000));
          const msg = `Hệ thống AI đang tạm giãn nhịp theo hướng dẫn của máy chủ. Em vui lòng chờ ${retrySec} giây rồi thử lại.`;
          state.counters.failedRequests += 1;
          ep.failedCalls += 1;
          u.failedCalls += 1;
          this.recordQuotaErrorInternal(state, {
            uid: ctx.uid,
            email: ctx.email,
            endpoint: ctx.endpoint,
            quotaScope: 'upstream_minute',
            httpStatus: 429,
            retryAfterSeconds: retrySec,
            friendlyMessage: msg,
            upstreamReason: 'Respecting upstream Retry-After cooldown window',
            nowMs,
          });
          throw new AiGatewayError({
            message: msg,
            statusCode: 429,
            quotaScope: 'upstream_minute',
            retryAfterSeconds: retrySec,
            canRetry: true,
          });
        }

        // 5c. Per-user hourly quota (separate from Google's API quota)
        if (u.hourlyTimestamps.length >= limits.hourlyLimit) {
          const oldest = u.hourlyTimestamps[0] || nowMs;
          const retrySec = Math.max(30, Math.ceil((oldest + 3_600_000 - nowMs) / 1000));
          const retryMins = Math.max(1, Math.ceil(retrySec / 60));
          const msg = `Em đã dùng hết hạn mức ${limits.hourlyLimit} lượt AI trong giờ này. Em vẫn có thể viết bài và dùng bản đồ bình thường, hoặc thử lại sau khoảng ${retryMins} phút.`;
          state.counters.failedRequests += 1;
          ep.failedCalls += 1;
          u.failedCalls += 1;
          this.recordQuotaErrorInternal(state, {
            uid: ctx.uid,
            email: ctx.email,
            endpoint: ctx.endpoint,
            quotaScope: 'user_hourly',
            httpStatus: 429,
            retryAfterSeconds: retrySec,
            friendlyMessage: msg,
            nowMs,
          });
          throw new AiGatewayError({
            message: msg,
            statusCode: 429,
            quotaScope: 'user_hourly',
            retryAfterSeconds: retrySec,
            canRetry: false,
          });
        }

        // 5d. Per-user daily quota (separate from Google's API quota)
        if (u.dailyUpstreamCount >= limits.dailyLimit) {
          const retrySec = Math.max(60, Math.ceil((getNextUtcMidnightMs(nowMs) - nowMs) / 1000));
          const msg = `Em đã dùng hết hạn mức ${limits.dailyLimit} lượt AI hôm nay. Em hãy tự hoàn thiện lập luận và quay lại vào ngày mai nhé.`;
          state.counters.failedRequests += 1;
          ep.failedCalls += 1;
          u.failedCalls += 1;
          this.recordQuotaErrorInternal(state, {
            uid: ctx.uid,
            email: ctx.email,
            endpoint: ctx.endpoint,
            quotaScope: 'user_daily',
            httpStatus: 429,
            retryAfterSeconds: retrySec,
            friendlyMessage: msg,
            nowMs,
          });
          throw new AiGatewayError({
            message: msg,
            statusCode: 429,
            quotaScope: 'user_daily',
            retryAfterSeconds: retrySec,
            canRetry: false,
          });
        }

        // 5e. Application-wide daily budget protection
        if (state.counters.upstreamCallsToday >= state.config.appDailyQuotaBudget) {
          const retrySec = Math.max(60, Math.ceil((getNextUtcMidnightMs(nowMs) - nowMs) / 1000));
          const msg =
            'Hệ thống đã đạt hạn mức gọi AI dự phòng trong ngày của lớp học. Em vẫn có thể tiếp tục viết bài và xem Thẻ kiến thức chuẩn.';
          state.counters.failedRequests += 1;
          ep.failedCalls += 1;
          u.failedCalls += 1;
          this.recordQuotaErrorInternal(state, {
            uid: ctx.uid,
            email: ctx.email,
            endpoint: ctx.endpoint,
            quotaScope: 'app_daily_budget',
            httpStatus: 429,
            retryAfterSeconds: retrySec,
            friendlyMessage: msg,
            nowMs,
          });
          throw new AiGatewayError({
            message: msg,
            statusCode: 429,
            quotaScope: 'app_daily_budget',
            retryAfterSeconds: retrySec,
            canRetry: false,
          });
        }

        // Reserve slot atomically BEFORE invoking Gemini (concurrency-safe!)
        state.counters.upstreamGeminiCalls += 1;
        state.counters.upstreamCallsToday += 1;
        ep.upstreamCalls += 1;
        u.upstreamCalls += 1;
        u.hourlyTimestamps.push(nowMs);
        u.dailyUpstreamCount += 1;

        return {
          userHourlyUsed: u.hourlyTimestamps.length,
          userHourlyLimit: limits.hourlyLimit,
          userDailyUsed: u.dailyUpstreamCount,
          userDailyLimit: limits.dailyLimit,
        };
      });

      // 6. Execute the single upstream Gemini API call
      const result = await executor();

      // 7. Store in cache + idempotency store & mark success
      const finishMs = ctx.nowMs ?? Date.now();
      const ttlSeconds =
        ctx.cacheTtlSeconds ??
        (ctx.cacheScope === 'public_prompt'
          ? this.state.config.publicCacheTtlSeconds
          : this.state.config.defaultCacheTtlSeconds);

      this.pruneResponseCache(finishMs);
      this.responseCache.set(cacheKey, {
        value: deepClone(result),
        expiresAt: finishMs + ttlSeconds * 1000,
        createdAt: finishMs,
        scope: ctx.cacheScope,
        ownerUid: ctx.cacheScope === 'user' ? ctx.uid : undefined,
      });

      if (idemStoreKey) {
        this.pruneIdempotencyStore(finishMs);
        this.idempotencyStore.set(idemStoreKey, {
          value: deepClone(result),
          expiresAt: finishMs + this.state.config.idempotencyTtlSeconds * 1000,
          ownerUid: ctx.uid,
        });
      }

      await this.runAtomic((state) => {
        state.counters.successfulRequests += 1;
      });

      resolveFlight(result);
      return {
        data: deepClone(result),
        fromCache: false,
        deduplicated: false,
        quotaMeta: reservedQuota,
      };
    } catch (error) {
      // If it was already an AiGatewayError from step 5, rethrow cleanly
      if (error instanceof AiGatewayError) {
        rejectFlight(error);
        throw error;
      }

      const failMs = ctx.nowMs ?? Date.now();
      const parsed = parseGeminiUpstreamError(error);

      await this.runAtomic((state) => {
        state.counters.failedRequests += 1;
        const ep = this.ensureEndpoint(state, ctx.endpoint);
        ep.failedCalls += 1;
        const u = state.users[ctx.uid];
        if (u) {
          u.failedCalls += 1;
          // Refund per-user quota slot when failure was an upstream/server error (not user abuse)
          if (u.hourlyTimestamps.length > 0) {
            u.hourlyTimestamps.pop();
          }
          if (u.dailyUpstreamCount > 0) {
            u.dailyUpstreamCount -= 1;
          }
        }

        if (parsed.isQuotaError && parsed.quotaScope) {
          if (parsed.quotaScope === 'upstream_daily') {
            // Stop hammering Google until next UTC midnight reset (or Admin manual reset)
            state.dailyCircuitOpenUntilMs = Math.max(
              state.dailyCircuitOpenUntilMs,
              getNextUtcMidnightMs(failMs)
            );
          } else if (parsed.quotaScope === 'upstream_minute') {
            const delayMs = (parsed.retryAfterSeconds ?? 30) * 1000;
            state.upstreamCooldownUntilMs = Math.max(
              state.upstreamCooldownUntilMs,
              failMs + delayMs
            );
          }
          this.recordQuotaErrorInternal(state, {
            uid: ctx.uid,
            email: ctx.email,
            endpoint: ctx.endpoint,
            quotaScope: parsed.quotaScope,
            httpStatus: parsed.statusCode,
            retryAfterSeconds: parsed.retryAfterSeconds,
            friendlyMessage: parsed.friendlyMessage,
            upstreamReason: parsed.upstreamReason,
            nowMs: failMs,
          });
        }
      });

      const wrapped = new AiGatewayError({
        message: parsed.friendlyMessage,
        statusCode: parsed.statusCode,
        quotaScope: parsed.quotaScope,
        retryAfterSeconds: parsed.retryAfterSeconds,
        canRetry: parsed.canRetry,
        upstreamReason: parsed.upstreamReason,
      });
      rejectFlight(wrapped);
      throw wrapped;
    } finally {
      this.inFlight.delete(inFlightKey);
    }
  }

  public updateConfig(patch: Partial<AiQuotaConfig>): Promise<AiQuotaConfig> {
    return this.runAtomic((state) => {
      state.config = validateAiQuotaConfigPatch(patch, state.config);
      return { ...state.config };
    });
  }

  public resetUpstreamCircuit(): Promise<{ cleared: boolean }> {
    return this.runAtomic((state) => {
      state.upstreamCooldownUntilMs = 0;
      state.dailyCircuitOpenUntilMs = 0;
      return { cleared: true };
    });
  }

  public getDashboardSummary(nowMs = Date.now()): AiUsageDashboardSummary {
    const state = this.state;
    this.rollDailyCounterIfNeeded(state, nowMs);
    const hourCutoff = nowMs - 3_600_000;
    const today = getUtcDateKey(nowMs);

    const budget = state.config.appDailyQuotaBudget;
    const usedToday = state.counters.upstreamCallsToday;
    const remaining = Math.max(0, budget - usedToday);
    const usagePercent = budget > 0 ? Math.min(100, Math.round((usedToday / budget) * 100)) : 0;

    const totalSaved = state.counters.cachedResponses + state.counters.deduplicatedRequests;
    const cacheSavingsPercent =
      state.counters.totalRequests > 0
        ? Math.round((totalSaved / state.counters.totalRequests) * 100)
        : 0;

    const dailyQuotaExhausted = state.dailyCircuitOpenUntilMs > nowMs;
    const upstreamCooldownActive = state.upstreamCooldownUntilMs > nowMs;

    const adminWarnings: AiAdminWarning[] = [];
    const nowIso = new Date(nowMs).toISOString();

    if (dailyQuotaExhausted) {
      adminWarnings.push({
        id: 'warn-upstream-daily',
        severity: 'critical',
        code: 'UPSTREAM_DAILY_EXHAUSTED',
        title: 'Hạn mức ngày Gemini API đã cạn — Đã kích hoạt cầu dao ngắt gọi lặp',
        message:
          'Máy chủ đã tạm ngừng gửi thêm yêu cầu mới tới Gemini API để tránh lặp lỗi 429. Nếu bạn vừa nâng cấp API key trả phí, hãy bấm "Mở lại kết nối AI".',
        triggeredAt: nowIso,
      });
    } else if (upstreamCooldownActive) {
      const waitSec = Math.max(1, Math.ceil((state.upstreamCooldownUntilMs - nowMs) / 1000));
      adminWarnings.push({
        id: 'warn-upstream-cooldown',
        severity: 'warning',
        code: 'UPSTREAM_COOLDOWN',
        title: 'Đang tạm giãn nhịp theo Retry-After của Google',
        message: `Hệ thống đang chờ thêm ${waitSec} giây trước khi gửi yêu cầu tiếp theo lên Gemini API.`,
        triggeredAt: nowIso,
      });
    }

    if (usagePercent >= state.config.warningThresholdPercent) {
      adminWarnings.push({
        id: 'warn-app-budget',
        severity: usagePercent >= 95 ? 'critical' : 'warning',
        code: 'APP_QUOTA_APPROACHING',
        title: `Đã dùng ${usagePercent}% ngân sách gọi AI trong ngày (${usedToday}/${budget})`,
        message:
          usagePercent >= 100
            ? 'Đã chạm giới hạn ngân sách ngày của ứng dụng. Hãy cân nhắc tối ưu hoặc điều chỉnh hạn mức phù hợp gói Gemini API.'
            : 'Mức tiêu thụ đang tiến gần hạn mức dự phòng trong ngày. Bộ nhớ đệm và chống trùng lặp đang hoạt động để tiết kiệm lượt gọi.',
        triggeredAt: nowIso,
      });
    }

    const recent15m429 = state.recentQuotaErrors.filter(
      (e) => nowMs - new Date(e.timestamp).getTime() <= 15 * 60_000
    ).length;
    if (recent15m429 >= 3) {
      adminWarnings.push({
        id: 'warn-429-burst',
        severity: 'warning',
        code: 'RECENT_429_BURST',
        title: `Ghi nhận ${recent15m429} lỗi hạn mức (429) trong 15 phút qua`,
        message: 'Kiểm tra bảng người dùng sử dụng nhiều nhất và nhật ký lỗi 429 bên dưới.',
        triggeredAt: nowIso,
      });
    }

    const requestsByUser: AiUserUsageSummary[] = Object.values(state.users)
      .map((u) => {
        const limits = this.getEffectiveUserLimits(state, u.isStaff);
        const hourlyUsed = u.hourlyTimestamps.filter((ts) => ts >= hourCutoff).length;
        const dailyUsed = u.dailyDateKey === today ? u.dailyUpstreamCount : 0;
        return {
          uid: u.uid,
          email: u.email,
          displayName: u.displayName,
          isStaff: u.isStaff,
          totalRequests: u.totalRequests,
          upstreamCalls: u.upstreamCalls,
          cachedHits: u.cachedHits,
          deduplicatedHits: u.deduplicatedHits,
          failedCalls: u.failedCalls,
          hourlyUsed,
          hourlyLimit: limits.hourlyLimit,
          dailyUsed,
          dailyLimit: limits.dailyLimit,
          lastRequestAt: u.lastRequestAt,
        };
      })
      .sort((a, b) => b.upstreamCalls - a.upstreamCalls || b.totalRequests - a.totalRequests)
      .slice(0, 100);

    const requestsByEndpoint: AiEndpointUsageSummary[] = Object.values(state.endpoints)
      .map((ep) => ({ ...ep }))
      .sort((a, b) => b.totalRequests - a.totalRequests);

    return {
      generatedAt: nowIso,
      config: { ...state.config },
      totalRequests: state.counters.totalRequests,
      upstreamGeminiCalls: state.counters.upstreamGeminiCalls,
      upstreamCallsToday: usedToday,
      successfulRequests: state.counters.successfulRequests,
      failedRequests: state.counters.failedRequests,
      cachedResponses: state.counters.cachedResponses,
      deduplicatedRequests: state.counters.deduplicatedRequests,
      quotaErrors429: state.counters.quotaErrors429,
      cacheSavingsPercent,
      appDailyQuotaBudget: budget,
      estimatedRemainingAppQuota: remaining,
      appQuotaUsagePercent: usagePercent,
      dailyQuotaExhausted,
      upstreamCooldownUntil:
        state.upstreamCooldownUntilMs > nowMs
          ? new Date(state.upstreamCooldownUntilMs).toISOString()
          : null,
      dailyCircuitOpenUntil:
        state.dailyCircuitOpenUntilMs > nowMs
          ? new Date(state.dailyCircuitOpenUntilMs).toISOString()
          : null,
      adminWarnings,
      requestsByUser,
      requestsByEndpoint,
      recentQuotaErrors: [...state.recentQuotaErrors].reverse(),
    };
  }
}
