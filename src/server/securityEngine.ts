import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type {
  BlockedTargetRecord,
  RiskLevel,
  SecurityChallengeState,
  SecurityDashboardSummary,
  SecurityEventCategory,
  SecurityEventRecord,
  SecurityRiskSignal,
  SecurityTelemetryRecord,
  SecurityThresholdsConfig,
} from '../types.ts';

export interface ServerUserTelemetry {
  uid: string;
  email: string;
  displayName: string;
  lastIp: string;
  ipsSeen: string[];
  deviceId: string;
  deviceIdsSeen: string[];
  deviceLabel: string;
  userAgent: string;
  aiCallsUsed: number;
  riskScore: number;
  riskLevel: RiskLevel;
  riskSignals: SecurityRiskSignal[];
  recentAuthCount: number;
  failedAuthCount: number;
  lastVerifiedChallengeAt?: string;
  lastSeenAt: string;
  firstSeenAt: string;
  flaggedReason?: string;
}

interface StoredChallengeRecord {
  challengeId: string;
  uid: string;
  deviceId: string;
  codeHash: string;
  plainCodeForOwnerSession: string;
  status: 'pending' | 'verified' | 'expired';
  reason: string;
  issuedAt: string;
  expiresAt: string;
  verifiedAt?: string;
  remainingAttempts: number;
}

interface SlidingWindowEntry {
  ts: number;
  uid?: string;
  accountHash: string;
  ip: string;
  deviceId: string;
  success: boolean;
}

interface RateLimitBucket {
  timestamps: number[];
}

export interface PersistedSecurityStore {
  version: number;
  thresholds: SecurityThresholdsConfig;
  sessions: Record<string, ServerUserTelemetry>;
  blockedIps: Record<string, BlockedTargetRecord>;
  blockedDevices: Record<string, BlockedTargetRecord>;
  challenges: Record<string, StoredChallengeRecord>;
  windowEntries: SlidingWindowEntry[];
  rateLimits: Record<string, RateLimitBucket>;
  events: SecurityEventRecord[];
  atomicCounters: {
    totalAuthSuccess: number;
    totalAuthFailure: number;
    totalRateLimitHits: number;
    totalChallengesIssued: number;
    totalUnauthorizedAdminAttempts: number;
  };
}

export const DEFAULT_SECURITY_THRESHOLDS: SecurityThresholdsConfig = {
  windowSeconds: Math.max(60, Number(process.env.SECURITY_WINDOW_SECONDS) || 300),
  maxUniqueAccountsPerDeviceWindow: Math.max(
    2,
    Number(process.env.SECURITY_MAX_ACCOUNTS_PER_DEVICE) || 3
  ),
  maxUniqueAccountsPerIpWindow: Math.max(
    3,
    Number(process.env.SECURITY_MAX_ACCOUNTS_PER_IP) || 5
  ),
  maxAuthAttemptsPerDeviceWindow: Math.max(
    4,
    Number(process.env.SECURITY_MAX_ATTEMPTS_PER_DEVICE) || 12
  ),
  maxAuthAttemptsPerAccountWindow: Math.max(
    3,
    Number(process.env.SECURITY_MAX_ATTEMPTS_PER_ACCOUNT) || 8
  ),
  maxFailedAttemptsPerActorWindow: Math.max(
    3,
    Number(process.env.SECURITY_MAX_FAILED_ATTEMPTS) || 5
  ),
  maxGlobalUniqueAccountsPerMinute: Math.max(
    5,
    Number(process.env.SECURITY_MAX_GLOBAL_ACCOUNTS_MIN) || 15
  ),
  rateLimitMaxRequestsPerMinute: Math.max(
    10,
    Number(process.env.SECURITY_RATE_LIMIT_PER_MIN) || 30
  ),
  stepUpRiskThreshold: Math.min(
    95,
    Math.max(40, Number(process.env.SECURITY_STEP_UP_THRESHOLD) || 60)
  ),
};

const SENSITIVE_KEY_PATTERN =
  /pass(word)?|id[-_]?token|access[-_]?token|refresh[-_]?token|oauth|authorization|cookie|secret|credential|api[-_]?key|private[-_]?key/i;

/**
 * Strips any credential or secret keys recursively so passwords, OAuth access tokens,
 * and Firebase ID tokens can NEVER be written to security logs or telemetry.
 */
export function sanitizeSecurityMetadata<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeSecurityMetadata(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        continue;
      }
      if (typeof val === 'string' && /^(Bearer\s+|eyJ[a-zA-Z0-9_-]+\.eyJ)/i.test(val.trim())) {
        continue;
      }
      out[key] = sanitizeSecurityMetadata(val);
    }
    return out as T;
  }
  return value;
}

export function maskEmailHint(email?: string): string {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return 'unknown';
  const parts = clean.split('@');
  if (parts.length !== 2) return `${clean.slice(0, 2)}***`;
  const [local, domain] = parts;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`.slice(0, 80);
}

export function hashIdentifier(input: string): string {
  return crypto
    .createHash('sha256')
    .update(input.trim().toLowerCase())
    .digest('hex')
    .slice(0, 20);
}

export function classifyRiskLevel(score: number): RiskLevel {
  if (score >= 80) return 'critical';
  if (score >= 60) return 'high';
  if (score >= 30) return 'medium';
  return 'low';
}

export function summarizeUserAgent(ua: string): string {
  const lower = ua.toLowerCase();
  let browser = 'Trình duyệt khác';
  if (lower.includes('edg/')) browser = 'Edge';
  else if (lower.includes('opr/') || lower.includes('opera')) browser = 'Opera';
  else if (lower.includes('chrome/') && !lower.includes('edg/')) browser = 'Chrome';
  else if (lower.includes('firefox/')) browser = 'Firefox';
  else if (lower.includes('safari/') && !lower.includes('chrome/')) browser = 'Safari';

  let os = 'Thiết bị không rõ';
  if (lower.includes('iphone') || lower.includes('ipad')) os = 'iOS';
  else if (lower.includes('android')) os = 'Android';
  else if (lower.includes('windows')) os = 'Windows';
  else if (lower.includes('mac os') || lower.includes('macintosh')) os = 'macOS';
  else if (lower.includes('linux')) os = 'Linux';

  const formFactor =
    lower.includes('mobile') || lower.includes('iphone') || lower.includes('android')
      ? 'Di động'
      : 'Máy tính';

  return `${browser} · ${os} (${formFactor})`.slice(0, 120);
}

export function validateThresholdsPatch(
  patch: Partial<SecurityThresholdsConfig>,
  current: SecurityThresholdsConfig
): SecurityThresholdsConfig {
  const clampInt = (val: unknown, min: number, max: number, fallback: number): number => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  };
  return {
    windowSeconds: clampInt(patch.windowSeconds, 60, 3600, current.windowSeconds),
    maxUniqueAccountsPerDeviceWindow: clampInt(
      patch.maxUniqueAccountsPerDeviceWindow,
      2,
      50,
      current.maxUniqueAccountsPerDeviceWindow
    ),
    maxUniqueAccountsPerIpWindow: clampInt(
      patch.maxUniqueAccountsPerIpWindow,
      3,
      200,
      current.maxUniqueAccountsPerIpWindow
    ),
    maxAuthAttemptsPerDeviceWindow: clampInt(
      patch.maxAuthAttemptsPerDeviceWindow,
      4,
      200,
      current.maxAuthAttemptsPerDeviceWindow
    ),
    maxAuthAttemptsPerAccountWindow: clampInt(
      patch.maxAuthAttemptsPerAccountWindow,
      3,
      100,
      current.maxAuthAttemptsPerAccountWindow
    ),
    maxFailedAttemptsPerActorWindow: clampInt(
      patch.maxFailedAttemptsPerActorWindow,
      3,
      50,
      current.maxFailedAttemptsPerActorWindow
    ),
    maxGlobalUniqueAccountsPerMinute: clampInt(
      patch.maxGlobalUniqueAccountsPerMinute,
      5,
      500,
      current.maxGlobalUniqueAccountsPerMinute
    ),
    rateLimitMaxRequestsPerMinute: clampInt(
      patch.rateLimitMaxRequestsPerMinute,
      5,
      600,
      current.rateLimitMaxRequestsPerMinute
    ),
    stepUpRiskThreshold: clampInt(patch.stepUpRiskThreshold, 35, 95, current.stepUpRiskThreshold),
  };
}

function createEmptyStore(thresholds: SecurityThresholdsConfig): PersistedSecurityStore {
  return {
    version: 2,
    thresholds: { ...thresholds },
    sessions: {},
    blockedIps: {},
    blockedDevices: {},
    challenges: {},
    windowEntries: [],
    rateLimits: {},
    events: [],
    atomicCounters: {
      totalAuthSuccess: 0,
      totalAuthFailure: 0,
      totalRateLimitHits: 0,
      totalChallengesIssued: 0,
      totalUnauthorizedAdminAttempts: 0,
    },
  };
}

export interface AuthEvaluationInput {
  uid: string;
  email: string;
  displayName: string;
  ip: string;
  deviceId: string;
  userAgent: string;
  authTimeSeconds?: number;
  nowMs?: number;
}

export interface AuthEvaluationResult {
  blocked: boolean;
  rateLimited: boolean;
  retryAfterSeconds?: number;
  error?: string;
  riskScore: number;
  riskLevel: RiskLevel;
  riskSignals: SecurityRiskSignal[];
  requiresAdditionalVerification: boolean;
  challenge: SecurityChallengeState | null;
  telemetry: SecurityTelemetryRecord;
  event: SecurityEventRecord;
}

export interface AuthFailureInput {
  email?: string;
  errorCode?: string;
  provider?: string;
  ip: string;
  deviceId: string;
  userAgent: string;
  nowMs?: number;
}

export interface AuthFailureResult {
  rateLimited: boolean;
  retryAfterSeconds?: number;
  riskScore: number;
  riskLevel: RiskLevel;
  riskSignals: SecurityRiskSignal[];
  event: SecurityEventRecord;
}

export interface VerifyChallengeInput {
  uid: string;
  deviceId: string;
  ip: string;
  userAgent: string;
  challengeId?: string;
  verificationCode?: string;
  authTimeSeconds?: number;
  nowMs?: number;
}

export interface VerifyChallengeResult {
  verified: boolean;
  message: string;
  challenge: SecurityChallengeState | null;
}

export class SecurityEngine {
  private storePath: string;
  private readonly legacyPath: string | null;
  private persistToDisk: boolean;
  private state: PersistedSecurityStore;
  private txChain: Promise<unknown> = Promise.resolve();
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private flushDirty = false;
  private diskWriteChain: Promise<void> = Promise.resolve();

  constructor(options: {
    storePath?: string;
    legacyTelemetryPath?: string | null;
    persistToDisk?: boolean;
    initialThresholds?: Partial<SecurityThresholdsConfig>;
  } = {}) {
    const dataDir = path.resolve(process.cwd(), 'data');
    this.storePath = options.storePath ?? path.resolve(dataDir, 'security-engine.json');
    this.legacyPath =
      options.legacyTelemetryPath !== undefined
        ? options.legacyTelemetryPath
        : path.resolve(dataDir, 'security-telemetry.json');
    this.persistToDisk = options.persistToDisk ?? true;

    const mergedThresholds = validateThresholdsPatch(
      options.initialThresholds || {},
      DEFAULT_SECURITY_THRESHOLDS
    );
    this.state = this.loadInitialState(mergedThresholds);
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
        const fallbackDir = path.join(os.tmpdir(), 'ideaflow-security');
        if (!fs.existsSync(fallbackDir)) {
          fs.mkdirSync(fallbackDir, { recursive: true });
        }
        this.storePath = path.join(fallbackDir, 'security-engine.json');
        return true;
      } catch {
        this.persistToDisk = false;
        return false;
      }
    }
  }

  private loadInitialState(defaultThresholds: SecurityThresholdsConfig): PersistedSecurityStore {
    const empty = createEmptyStore(defaultThresholds);
    if (!this.persistToDisk) {
      return empty;
    }

    this.ensureWritableDir();

    if (fs.existsSync(this.storePath)) {
      try {
        const parsed = JSON.parse(
          fs.readFileSync(this.storePath, 'utf-8')
        ) as Partial<PersistedSecurityStore>;
        return {
          ...empty,
          ...parsed,
          thresholds: validateThresholdsPatch(parsed.thresholds || {}, defaultThresholds),
          sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
          blockedIps:
            parsed.blockedIps && typeof parsed.blockedIps === 'object' ? parsed.blockedIps : {},
          blockedDevices:
            parsed.blockedDevices && typeof parsed.blockedDevices === 'object'
              ? parsed.blockedDevices
              : {},
          challenges:
            parsed.challenges && typeof parsed.challenges === 'object' ? parsed.challenges : {},
          windowEntries: Array.isArray(parsed.windowEntries) ? parsed.windowEntries : [],
          rateLimits:
            parsed.rateLimits && typeof parsed.rateLimits === 'object' ? parsed.rateLimits : {},
          events: Array.isArray(parsed.events) ? parsed.events : [],
          atomicCounters: {
            ...empty.atomicCounters,
            ...(parsed.atomicCounters || {}),
          },
        };
      } catch {
        return empty;
      }
    }

    // Migrate existing legacy security-telemetry.json transparently so no prior admin records are lost
    if (this.legacyPath && fs.existsSync(this.legacyPath)) {
      try {
        const legacy = JSON.parse(fs.readFileSync(this.legacyPath, 'utf-8')) as {
          sessions?: Record<string, Partial<ServerUserTelemetry>>;
          blockedIps?: Record<string, BlockedTargetRecord>;
          blockedDevices?: Record<string, BlockedTargetRecord>;
        };
        if (legacy.sessions) {
          for (const [uid, s] of Object.entries(legacy.sessions)) {
            empty.sessions[uid] = {
              uid: s.uid || uid,
              email: s.email || '',
              displayName: s.displayName || 'Người dùng IdeaFlow',
              lastIp: s.lastIp || 'unknown',
              ipsSeen: Array.isArray(s.ipsSeen) ? s.ipsSeen : [],
              deviceId: s.deviceId || 'unknown',
              deviceIdsSeen: Array.isArray(s.deviceIdsSeen) ? s.deviceIdsSeen : [],
              deviceLabel: s.deviceLabel || 'Thiết bị không rõ',
              userAgent: s.userAgent || '',
              aiCallsUsed: Number(s.aiCallsUsed) || 0,
              riskScore: 0,
              riskLevel: 'low',
              riskSignals: [],
              recentAuthCount: 0,
              failedAuthCount: 0,
              firstSeenAt: s.firstSeenAt || new Date().toISOString(),
              lastSeenAt: s.lastSeenAt || new Date().toISOString(),
              flaggedReason: s.flaggedReason,
            };
          }
        }
        if (legacy.blockedIps) empty.blockedIps = legacy.blockedIps;
        if (legacy.blockedDevices) empty.blockedDevices = legacy.blockedDevices;
        this.flushToDiskSync(empty);
      } catch {
        // Fallback to clean store
      }
    }
    return empty;
  }

  private flushToDiskSync(state: PersistedSecurityStore): void {
    if (!this.ensureWritableDir()) return;
    try {
      const dir = path.dirname(this.storePath);
      const tmpPath = path.resolve(dir, `.security-engine.${crypto.randomUUID()}.tmp.json`);
      fs.writeFileSync(tmpPath, JSON.stringify(state), 'utf-8');
      fs.renameSync(tmpPath, this.storePath);
      this.flushDirty = false;
    } catch (err) {
      console.warn('SecurityEngine disk persistence fallback (keeping in-memory state):', err);
    }
  }

  /**
   * Coalesces rapid consecutive state mutations into a single non-blocking
   * asynchronous atomic write so high-concurrency auth/AI traffic never blocks
   * the Node.js event loop.
   */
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
          const tmpPath = path.resolve(dir, `.security-engine.${crypto.randomUUID()}.tmp.json`);
          await fs.promises.writeFile(tmpPath, serialized, 'utf-8');
          await fs.promises.rename(tmpPath, targetPath);
        })
        .catch((err) => {
          console.warn('SecurityEngine async flush fallback (keeping in-memory state):', err);
        });
    }, 200);
    if (typeof this.flushTimer.unref === 'function') {
      this.flushTimer.unref();
    }
  }

  /**
   * Flushes any pending in-memory security state synchronously during graceful server shutdown.
   */
  public flushNowSync(): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.flushDirty) {
      this.flushToDiskSync(this.state);
    }
  }

  /**
   * Serialized atomic transaction queue ensuring all counter increments,
   * rate-limit checks, and store updates are strictly concurrency-safe.
   */
  public runAtomicTransaction<T>(fn: (state: PersistedSecurityStore) => T | Promise<T>): Promise<T> {
    const run = this.txChain.then(async () => {
      const result = await fn(this.state);
      this.scheduleDiskFlush();
      return result;
    });
    // Keep queue alive even if one transaction throws
    this.txChain = run.catch(() => undefined);
    return run;
  }

  private pruneWindows(state: PersistedSecurityStore, nowMs: number): void {
    const retentionMs = Math.max(state.thresholds.windowSeconds * 1000 * 6, 30 * 60 * 1000);
    const cutoff = nowMs - retentionMs;
    if (state.windowEntries.length > 5000 || (state.windowEntries[0] && state.windowEntries[0].ts < cutoff)) {
      state.windowEntries = state.windowEntries.filter((e) => e.ts >= cutoff).slice(-5000);
    }

    const rateCutoff = nowMs - 60_000;
    for (const [key, bucket] of Object.entries(state.rateLimits)) {
      bucket.timestamps = bucket.timestamps.filter((t) => t >= rateCutoff);
      if (bucket.timestamps.length === 0) {
        delete state.rateLimits[key];
      }
    }

    for (const challenge of Object.values(state.challenges)) {
      if (challenge.status === 'pending' && new Date(challenge.expiresAt).getTime() <= nowMs) {
        challenge.status = 'expired';
      }
    }
  }

  private checkAndIncrementRateLimit(
    state: PersistedSecurityStore,
    bucketKeys: string[],
    nowMs: number,
    maxPerMinuteOverride?: number
  ): { allowed: boolean; retryAfterSeconds: number; currentCount: number } {
    const limit = maxPerMinuteOverride ?? state.thresholds.rateLimitMaxRequestsPerMinute;
    const cutoff = nowMs - 60_000;
    let maxSeen = 0;
    let oldestBlockingTs = nowMs;

    for (const key of bucketKeys) {
      const bucket = state.rateLimits[key] || { timestamps: [] };
      bucket.timestamps = bucket.timestamps.filter((t) => t >= cutoff);
      if (bucket.timestamps.length >= limit) {
        oldestBlockingTs = Math.min(oldestBlockingTs, bucket.timestamps[0] || nowMs);
        state.rateLimits[key] = bucket;
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil((oldestBlockingTs + 60_000 - nowMs) / 1000)),
          currentCount: bucket.timestamps.length,
        };
      }
      maxSeen = Math.max(maxSeen, bucket.timestamps.length);
    }

    for (const key of bucketKeys) {
      const bucket = state.rateLimits[key] || { timestamps: [] };
      bucket.timestamps.push(nowMs);
      state.rateLimits[key] = bucket;
      maxSeen = Math.max(maxSeen, bucket.timestamps.length);
    }

    return { allowed: true, retryAfterSeconds: 0, currentCount: maxSeen };
  }

  private appendEvent(state: PersistedSecurityStore, event: SecurityEventRecord): SecurityEventRecord {
    const safeEvent = sanitizeSecurityMetadata(event);
    state.events.push(safeEvent);
    if (state.events.length > 2000) {
      state.events = state.events.slice(-2000);
    }
    return safeEvent;
  }

  private countAccountsSharingTarget(
    sessions: Record<string, ServerUserTelemetry>,
    ip: string,
    deviceId: string
  ): { accountsOnIp: number; accountsOnDevice: number } {
    const ipUids = new Set<string>();
    const deviceUids = new Set<string>();
    for (const [uid, s] of Object.entries(sessions)) {
      if (ip && ip !== 'unknown' && (s.lastIp === ip || s.ipsSeen.includes(ip))) {
        ipUids.add(uid);
      }
      if (deviceId && deviceId !== 'unknown' && (s.deviceId === deviceId || s.deviceIdsSeen.includes(deviceId))) {
        deviceUids.add(uid);
      }
    }
    return {
      accountsOnIp: Math.max(1, ipUids.size),
      accountsOnDevice: Math.max(1, deviceUids.size),
    };
  }

  private computeRiskAssessment(
    state: PersistedSecurityStore,
    params: {
      uid?: string;
      accountHash: string;
      ip: string;
      deviceId: string;
      userAgent: string;
      nowMs: number;
      existingSession?: ServerUserTelemetry;
      isFailureEvent: boolean;
    }
  ): {
    riskScore: number;
    riskLevel: RiskLevel;
    signals: SecurityRiskSignal[];
    uniqueAccountsOnDeviceWindow: number;
    uniqueAccountsOnIpWindow: number;
    globalUniqueAccounts1m: number;
    deviceAttemptsWindow: number;
    accountAttemptsWindow: number;
    failedAttemptsWindow: number;
    failureRatio: number;
  } {
    const { thresholds } = state;
    const windowCutoff = params.nowMs - thresholds.windowSeconds * 1000;
    const oneMinCutoff = params.nowMs - 60_000;

    const recent = state.windowEntries.filter((e) => e.ts >= windowCutoff);
    const lastMinute = recent.filter((e) => e.ts >= oneMinCutoff);

    const deviceEntries = recent.filter((e) => e.deviceId === params.deviceId);
    const ipEntries =
      params.ip && params.ip !== 'unknown' ? recent.filter((e) => e.ip === params.ip) : [];
    const accountEntries = recent.filter((e) => e.accountHash === params.accountHash);

    const uniqueAccountsOnDeviceWindow = new Set(deviceEntries.map((e) => e.accountHash)).size;
    const uniqueAccountsOnIpWindow = new Set(ipEntries.map((e) => e.accountHash)).size;
    const globalUniqueAccounts1m = new Set(lastMinute.map((e) => e.accountHash)).size;
    const deviceAttemptsWindow = deviceEntries.length;
    const accountAttemptsWindow = accountEntries.length;

    const actorFailures = recent.filter(
      (e) =>
        !e.success &&
        (e.deviceId === params.deviceId || e.accountHash === params.accountHash)
    ).length;
    const actorTotal = recent.filter(
      (e) => e.deviceId === params.deviceId || e.accountHash === params.accountHash
    ).length;
    const failureRatio = actorTotal > 0 ? Number((actorFailures / actorTotal).toFixed(2)) : 0;

    const signals: SecurityRiskSignal[] = [];

    // Signal 1: Cross-account burst on the same device (strongest non-IP signal)
    if (uniqueAccountsOnDeviceWindow >= thresholds.maxUniqueAccountsPerDeviceWindow) {
      const overflow = uniqueAccountsOnDeviceWindow - thresholds.maxUniqueAccountsPerDeviceWindow;
      const weight = Math.min(48, 35 + overflow * 6);
      signals.push({
        code: 'DEVICE_CROSS_ACCOUNT_BURST',
        label: 'Nhiều tài khoản trên cùng thiết bị trong thời gian ngắn',
        weight,
        detail: `${uniqueAccountsOnDeviceWindow} tài khoản khác nhau xác thực trên cùng thiết bị trong ${thresholds.windowSeconds}s (ngưỡng ${thresholds.maxUniqueAccountsPerDeviceWindow}).`,
      });
    } else if (uniqueAccountsOnDeviceWindow === thresholds.maxUniqueAccountsPerDeviceWindow - 1 && uniqueAccountsOnDeviceWindow >= 2) {
      signals.push({
        code: 'DEVICE_MULTI_ACCOUNT_WATCH',
        label: 'Thiết bị dùng chung nhiều tài khoản',
        weight: 16,
        detail: `${uniqueAccountsOnDeviceWindow} tài khoản hoạt động trên cùng thiết bị trong ${thresholds.windowSeconds}s.`,
      });
    }

    // Signal 2: Cross-account burst on IP (intentionally softer weight so shared school Wi-Fi/NAT alone never locks accounts)
    if (uniqueAccountsOnIpWindow >= thresholds.maxUniqueAccountsPerIpWindow) {
      const overflow = uniqueAccountsOnIpWindow - thresholds.maxUniqueAccountsPerIpWindow;
      const weight = Math.min(22, 14 + overflow * 3);
      signals.push({
        code: 'IP_CROSS_ACCOUNT_BURST',
        label: 'Mật độ tài khoản cao trên cùng IP (có thể mạng dùng chung)',
        weight,
        detail: `${uniqueAccountsOnIpWindow} tài khoản từ IP ${params.ip} trong ${thresholds.windowSeconds}s (trọng số mềm để tránh khóa nhầm mạng trường học).`,
      });
    }

    // Signal 3: Global cross-account authentication spike
    if (globalUniqueAccounts1m >= thresholds.maxGlobalUniqueAccountsPerMinute) {
      signals.push({
        code: 'GLOBAL_CROSS_ACCOUNT_SPIKE',
        label: 'Đột biến số tài khoản xác thực toàn hệ thống',
        weight: 18,
        detail: `${globalUniqueAccounts1m} tài khoản duy nhất xác thực trong 60s qua (ngưỡng ${thresholds.maxGlobalUniqueAccountsPerMinute}).`,
      });
    }

    // Signal 4: Login velocity burst (device or account)
    if (
      deviceAttemptsWindow >= thresholds.maxAuthAttemptsPerDeviceWindow ||
      accountAttemptsWindow >= thresholds.maxAuthAttemptsPerAccountWindow
    ) {
      const weight =
        deviceAttemptsWindow >= thresholds.maxAuthAttemptsPerDeviceWindow * 1.5 ? 30 : 22;
      signals.push({
        code: 'HIGH_LOGIN_VELOCITY',
        label: 'Tần suất xác thực bất thường',
        weight,
        detail: `Thiết bị: ${deviceAttemptsWindow}/${thresholds.maxAuthAttemptsPerDeviceWindow} lượt; Tài khoản: ${accountAttemptsWindow}/${thresholds.maxAuthAttemptsPerAccountWindow} lượt trong ${thresholds.windowSeconds}s.`,
      });
    }

    // Signal 5: Repeated failed authentication & high failure ratio
    if (actorFailures >= thresholds.maxFailedAttemptsPerActorWindow) {
      const weight = Math.min(42, 28 + (actorFailures - thresholds.maxFailedAttemptsPerActorWindow) * 5);
      signals.push({
        code: 'REPEATED_AUTH_FAILURES',
        label: 'Đăng nhập thất bại lặp lại nhiều lần',
        weight,
        detail: `${actorFailures} lần thất bại (tỉ lệ lỗi ${Math.round(failureRatio * 100)}%) trong ${thresholds.windowSeconds}s.`,
      });
    } else if (actorFailures >= 3 && failureRatio >= 0.5) {
      signals.push({
        code: 'ELEVATED_FAILURE_RATIO',
        label: 'Tỉ lệ xác thực thất bại tăng cao',
        weight: 18,
        detail: `${actorFailures}/${actorTotal} lượt thất bại (${Math.round(failureRatio * 100)}%).`,
      });
    }

    // Signal 6: Device / session anomaly for an existing known account
    if (params.existingSession) {
      const isNewDevice =
        params.deviceId &&
        params.existingSession.deviceIdsSeen.length > 0 &&
        !params.existingSession.deviceIdsSeen.includes(params.deviceId);
      const prevUaLabel = params.existingSession.deviceLabel;
      const nextUaLabel = summarizeUserAgent(params.userAgent);
      if (isNewDevice) {
        signals.push({
          code: 'NEW_DEVICE_SIGNAL',
          label: 'Đăng nhập từ thiết bị mới chưa từng ghi nhận',
          weight: 14,
          detail: `Tài khoản chuyển từ ${prevUaLabel} sang thiết bị mới (${nextUaLabel}).`,
        });
      }

      const distinctIpsInWindow = new Set(accountEntries.map((e) => e.ip).filter((v) => v && v !== 'unknown'));
      if (distinctIpsInWindow.size >= 3) {
        signals.push({
          code: 'RAPID_IP_HOPPING',
          label: 'Thay đổi nhiều địa chỉ IP liên tiếp trong thời gian ngắn',
          weight: 16,
          detail: `Tài khoản xuất hiện trên ${distinctIpsInWindow.size} địa chỉ IP khác nhau trong ${thresholds.windowSeconds}s.`,
        });
      }
    }

    // Ensure failure event itself contributes baseline visibility if repeated
    if (params.isFailureEvent && actorFailures >= 2 && signals.length === 0) {
      signals.push({
        code: 'CONSECUTIVE_AUTH_FAILURE',
        label: 'Xác thực thất bại liên tiếp',
        weight: 12,
        detail: `Ghi nhận ${actorFailures} lượt đăng nhập không thành công gần đây.`,
      });
    }

    const totalScore = Math.min(
      100,
      signals.reduce((sum, sig) => sum + sig.weight, 0)
    );
    return {
      riskScore: totalScore,
      riskLevel: classifyRiskLevel(totalScore),
      signals,
      uniqueAccountsOnDeviceWindow,
      uniqueAccountsOnIpWindow,
      globalUniqueAccounts1m,
      deviceAttemptsWindow,
      accountAttemptsWindow,
      failedAttemptsWindow: actorFailures,
      failureRatio,
    };
  }

  private toPublicChallenge(record: StoredChallengeRecord | undefined): SecurityChallengeState | null {
    if (!record || record.status !== 'pending') return null;
    return {
      challengeId: record.challengeId,
      status: record.status,
      reason: record.reason,
      method: 'google_reauth_or_code',
      verificationCode: record.plainCodeForOwnerSession,
      issuedAt: record.issuedAt,
      expiresAt: record.expiresAt,
      verifiedAt: record.verifiedAt,
      remainingAttempts: record.remainingAttempts,
    };
  }

  /**
   * Authoritative server-side handler for authenticated session registration / login monitoring.
   */
  public recordAuthenticatedSession(input: AuthEvaluationInput): Promise<AuthEvaluationResult> {
    return this.runAtomicTransaction((state) => {
      const nowMs = input.nowMs ?? Date.now();
      const nowIso = new Date(nowMs).toISOString();
      this.pruneWindows(state, nowMs);

      const ip = (input.ip || 'unknown').slice(0, 64);
      const deviceId = (input.deviceId || 'unknown').slice(0, 128);
      const ua = (input.userAgent || '').slice(0, 240);
      const deviceLabel = summarizeUserAgent(ua);
      const accountHash = hashIdentifier(input.uid);

      // Atomic sliding-window rate limiting on device + account (NOT solely IP)
      const rateCheck = this.checkAndIncrementRateLimit(
        state,
        [`auth:dev:${deviceId}`, `auth:uid:${input.uid}`],
        nowMs
      );

      if (!rateCheck.allowed) {
        state.atomicCounters.totalRateLimitHits += 1;
        const rateEvent = this.appendEvent(state, {
          id: `sec-${crypto.randomUUID().slice(0, 12)}`,
          timestamp: nowIso,
          eventType: 'auth_rate_limit_exceeded',
          category: 'rate_limit',
          riskScore: 72,
          riskLevel: 'high',
          uid: input.uid,
          accountHint: maskEmailHint(input.email),
          ip,
          deviceId,
          deviceLabel,
          signals: [
            {
              code: 'RATE_LIMIT_EXCEEDED',
              label: 'Vượt giới hạn tần suất xác thực mỗi phút',
              weight: 72,
              detail: `${rateCheck.currentCount} yêu cầu/phút (giới hạn ${state.thresholds.rateLimitMaxRequestsPerMinute}/phút).`,
            },
          ],
          outcome: 'throttled',
          actionTaken: `Tạm giới hạn ${rateCheck.retryAfterSeconds}s (không khóa vĩnh viễn tài khoản).`,
          attemptsInWindow: rateCheck.currentCount,
        });

        const existing = state.sessions[input.uid];
        const counts = this.countAccountsSharingTarget(state.sessions, ip, deviceId);
        return {
          blocked: false,
          rateLimited: true,
          retryAfterSeconds: rateCheck.retryAfterSeconds,
          error: `Tần suất xác thực quá nhanh. Vui lòng thử lại sau ${rateCheck.retryAfterSeconds} giây.`,
          riskScore: 72,
          riskLevel: 'high',
          riskSignals: rateEvent.signals,
          requiresAdditionalVerification: false,
          challenge: null,
          telemetry: {
            uid: input.uid,
            lastIp: ip,
            deviceId,
            deviceLabel,
            accountsOnIp: counts.accountsOnIp,
            accountsOnDevice: counts.accountsOnDevice,
            aiCallsUsed: existing?.aiCallsUsed || 0,
            riskScore: 72,
            riskLevel: 'high',
            riskSignals: rateEvent.signals,
            isFlagged: true,
            flagReason: rateEvent.actionTaken,
            blocked: false,
            updatedAt: nowIso,
          },
          event: rateEvent,
        };
      }

      // Atomic sliding-window & counter update
      state.atomicCounters.totalAuthSuccess += 1;
      state.windowEntries.push({
        ts: nowMs,
        uid: input.uid,
        accountHash,
        ip,
        deviceId,
        success: true,
      });

      const existing = state.sessions[input.uid];
      const assessment = this.computeRiskAssessment(state, {
        uid: input.uid,
        accountHash,
        ip,
        deviceId,
        userAgent: ua,
        nowMs,
        existingSession: existing,
        isFailureEvent: false,
      });

      const ipsSeen = Array.from(new Set([...(existing?.ipsSeen || []), ip])).slice(-20);
      const deviceIdsSeen = Array.from(
        new Set([...(existing?.deviceIdsSeen || []), deviceId])
      ).slice(-10);

      const blockedIp = state.blockedIps[ip];
      const blockedDev = state.blockedDevices[deviceId];

      // Determine whether fresh step-up verification already occurred recently (within 15m)
      const recentlyVerifiedStepUp = Boolean(
        existing?.lastVerifiedChallengeAt &&
          nowMs - new Date(existing.lastVerifiedChallengeAt).getTime() < 15 * 60 * 1000
      );

      // Also check whether Firebase Google OAuth auth_time is fresh (< 90s) after an existing challenge
      let activeChallenge = state.challenges[input.uid];
      if (activeChallenge && activeChallenge.status === 'pending') {
        const challengeIssuedSec = Math.floor(new Date(activeChallenge.issuedAt).getTime() / 1000);
        if (input.authTimeSeconds && input.authTimeSeconds > challengeIssuedSec) {
          activeChallenge.status = 'verified';
          activeChallenge.verifiedAt = nowIso;
        }
      }

      let requiresAdditionalVerification = false;
      if (
        assessment.riskScore >= state.thresholds.stepUpRiskThreshold &&
        !recentlyVerifiedStepUp
      ) {
        requiresAdditionalVerification = true;
        if (!activeChallenge || activeChallenge.status !== 'pending' || activeChallenge.deviceId !== deviceId) {
          const code = String(crypto.randomInt(100000, 999999));
          const challengeId = `chl-${crypto.randomUUID().slice(0, 12)}`;
          activeChallenge = {
            challengeId,
            uid: input.uid,
            deviceId,
            codeHash: hashIdentifier(`${challengeId}:${code}`),
            plainCodeForOwnerSession: code,
            status: 'pending',
            reason:
              assessment.signals[0]?.detail ||
              'Phát hiện hoạt động xác thực bất thường; cần xác minh bổ sung để bảo vệ tài khoản.',
            issuedAt: nowIso,
            expiresAt: new Date(nowMs + 10 * 60 * 1000).toISOString(),
            remainingAttempts: 5,
          };
          state.challenges[input.uid] = activeChallenge;
          state.atomicCounters.totalChallengesIssued += 1;
        }
      } else if (activeChallenge && activeChallenge.status === 'pending') {
        requiresAdditionalVerification = true;
      }

      const isFlagged =
        assessment.riskScore >= 30 ||
        assessment.uniqueAccountsOnDeviceWindow >= 2 ||
        Boolean(blockedDev);

      const flagReason =
        assessment.signals.length > 0
          ? assessment.signals.map((s) => s.label).join(' · ').slice(0, 300)
          : existing?.flaggedReason;

      state.sessions[input.uid] = {
        uid: input.uid,
        email: input.email || existing?.email || '',
        displayName:
          (input.displayName || '').trim().slice(0, 80) ||
          existing?.displayName ||
          'Học sinh IdeaFlow',
        lastIp: ip,
        ipsSeen,
        deviceId,
        deviceIdsSeen,
        deviceLabel,
        userAgent: ua,
        aiCallsUsed: existing?.aiCallsUsed || 0,
        riskScore: assessment.riskScore,
        riskLevel: assessment.riskLevel,
        riskSignals: assessment.signals,
        recentAuthCount: assessment.accountAttemptsWindow,
        failedAuthCount: assessment.failedAttemptsWindow,
        lastVerifiedChallengeAt: existing?.lastVerifiedChallengeAt,
        firstSeenAt: existing?.firstSeenAt || nowIso,
        lastSeenAt: nowIso,
        flaggedReason: isFlagged ? flagReason : undefined,
      };

      const counts = this.countAccountsSharingTarget(state.sessions, ip, deviceId);

      // Classify event category cleanly
      let category: SecurityEventCategory = 'auth_success';
      let eventType = 'auth_session_verified';
      if (requiresAdditionalVerification) {
        category = 'step_up_challenge';
        eventType = 'step_up_verification_required';
      } else if (
        assessment.signals.some(
          (s) =>
            s.code === 'DEVICE_CROSS_ACCOUNT_BURST' ||
            s.code === 'IP_CROSS_ACCOUNT_BURST' ||
            s.code === 'GLOBAL_CROSS_ACCOUNT_SPIKE'
        )
      ) {
        category = 'cross_account_alert';
        eventType = 'cross_account_activity_detected';
      } else if (assessment.signals.some((s) => s.code === 'HIGH_LOGIN_VELOCITY')) {
        category = 'velocity_alert';
        eventType = 'high_login_velocity_detected';
      }

      // IMPORTANT: Never permanently lock an account based solely on IP!
      // If an admin manually flagged an IP, we downgrade to step-up verification / temporary review unless the specific device itself is blocked.
      const isTemporarilyBlockedByDevice = Boolean(blockedDev);
      if (blockedIp && !isTemporarilyBlockedByDevice && !requiresAdditionalVerification) {
        requiresAdditionalVerification = true;
        if (!activeChallenge || activeChallenge.status !== 'pending') {
          const code = String(crypto.randomInt(100000, 999999));
          const challengeId = `chl-${crypto.randomUUID().slice(0, 12)}`;
          activeChallenge = {
            challengeId,
            uid: input.uid,
            deviceId,
            codeHash: hashIdentifier(`${challengeId}:${code}`),
            plainCodeForOwnerSession: code,
            status: 'pending',
            reason: `IP (${ip}) đang nằm trong danh sách giám sát tạm thời (${blockedIp.reason}). Xác minh bổ sung để tiếp tục mà không khóa tài khoản.`,
            issuedAt: nowIso,
            expiresAt: new Date(nowMs + 10 * 60 * 1000).toISOString(),
            remainingAttempts: 5,
          };
          state.challenges[input.uid] = activeChallenge;
          state.atomicCounters.totalChallengesIssued += 1;
        }
      }

      const event = this.appendEvent(state, {
        id: `sec-${crypto.randomUUID().slice(0, 12)}`,
        timestamp: nowIso,
        eventType,
        category,
        riskScore: assessment.riskScore,
        riskLevel: assessment.riskLevel,
        uid: input.uid,
        accountHint: maskEmailHint(input.email),
        ip,
        deviceId,
        deviceLabel,
        signals: assessment.signals,
        outcome: isTemporarilyBlockedByDevice
          ? 'denied'
          : requiresAdditionalVerification
            ? 'challenged'
            : 'allowed',
        actionTaken: isTemporarilyBlockedByDevice
          ? `Thiết bị bị Quản trị viên tạm chặn: ${blockedDev.reason}`
          : requiresAdditionalVerification
            ? 'Yêu cầu xác minh bổ sung (Step-Up Verification)'
            : 'Cho phép phiên đăng nhập bình thường',
        uniqueAccountsInWindow: Math.max(
          assessment.uniqueAccountsOnDeviceWindow,
          assessment.uniqueAccountsOnIpWindow
        ),
        attemptsInWindow: assessment.deviceAttemptsWindow,
        failureRatio: assessment.failureRatio,
      });

      const publicChallenge = requiresAdditionalVerification
        ? this.toPublicChallenge(activeChallenge)
        : null;

      const telemetry: SecurityTelemetryRecord = {
        uid: input.uid,
        email: input.email,
        displayName: state.sessions[input.uid].displayName,
        lastIp: ip,
        ipsSeen,
        deviceId,
        deviceIdsSeen,
        deviceLabel,
        accountsOnIp: counts.accountsOnIp,
        accountsOnDevice: counts.accountsOnDevice,
        aiCallsUsed: state.sessions[input.uid].aiCallsUsed,
        riskScore: assessment.riskScore,
        riskLevel: assessment.riskLevel,
        riskSignals: assessment.signals,
        requiresAdditionalVerification,
        challenge: publicChallenge,
        recentAuthCount: assessment.accountAttemptsWindow,
        failedAuthCount: assessment.failedAttemptsWindow,
        isFlagged,
        flagReason: state.sessions[input.uid].flaggedReason,
        blocked: isTemporarilyBlockedByDevice,
        updatedAt: nowIso,
      };

      return {
        blocked: isTemporarilyBlockedByDevice,
        rateLimited: false,
        error: isTemporarilyBlockedByDevice
          ? `Thiết bị này đang bị Quản trị viên tạm chặn: ${blockedDev.reason}`
          : undefined,
        riskScore: assessment.riskScore,
        riskLevel: assessment.riskLevel,
        riskSignals: assessment.signals,
        requiresAdditionalVerification,
        challenge: publicChallenge,
        telemetry,
        event,
      };
    });
  }

  /**
   * Records failed authentication attempts (e.g., wrong password, invalid credential,
   * popup cancelled/failed) without ever storing passwords or OAuth tokens.
   */
  public recordFailedAuthAttempt(input: AuthFailureInput): Promise<AuthFailureResult> {
    return this.runAtomicTransaction((state) => {
      const nowMs = input.nowMs ?? Date.now();
      const nowIso = new Date(nowMs).toISOString();
      this.pruneWindows(state, nowMs);

      const ip = (input.ip || 'unknown').slice(0, 64);
      const deviceId = (input.deviceId || 'unknown').slice(0, 128);
      const ua = (input.userAgent || '').slice(0, 240);
      const deviceLabel = summarizeUserAgent(ua);
      const accountHint = maskEmailHint(input.email);
      const accountHash = hashIdentifier(input.email || `anon:${deviceId}`);
      const errorCode = (input.errorCode || 'auth/unknown').replace(/[^a-zA-Z0-9_\-/]/g, '').slice(0, 64);

      const rateCheck = this.checkAndIncrementRateLimit(
        state,
        [`fail:dev:${deviceId}`, `fail:acct:${accountHash}`],
        nowMs,
        Math.max(5, Math.min(state.thresholds.rateLimitMaxRequestsPerMinute, 15))
      );

      state.atomicCounters.totalAuthFailure += 1;
      state.windowEntries.push({
        ts: nowMs,
        accountHash,
        ip,
        deviceId,
        success: false,
      });

      const assessment = this.computeRiskAssessment(state, {
        accountHash,
        ip,
        deviceId,
        userAgent: ua,
        nowMs,
        isFailureEvent: true,
      });

      const finalScore = rateCheck.allowed
        ? Math.max(assessment.riskScore, 20)
        : Math.max(assessment.riskScore, 80);
      const finalLevel = classifyRiskLevel(finalScore);

      if (!rateCheck.allowed) {
        state.atomicCounters.totalRateLimitHits += 1;
      }

      const category: SecurityEventCategory = !rateCheck.allowed
        ? 'rate_limit'
        : assessment.signals.some((s) => s.code === 'DEVICE_CROSS_ACCOUNT_BURST')
          ? 'cross_account_alert'
          : assessment.signals.some((s) => s.code === 'HIGH_LOGIN_VELOCITY')
            ? 'velocity_alert'
            : 'auth_failure';

      const event = this.appendEvent(state, {
        id: `sec-${crypto.randomUUID().slice(0, 12)}`,
        timestamp: nowIso,
        eventType: !rateCheck.allowed ? 'auth_failure_rate_limited' : `auth_failed:${errorCode}`,
        category,
        riskScore: finalScore,
        riskLevel: finalLevel,
        accountHint,
        ip,
        deviceId,
        deviceLabel,
        signals: assessment.signals,
        outcome: !rateCheck.allowed ? 'throttled' : 'denied',
        actionTaken: !rateCheck.allowed
          ? `Tạm làm chậm yêu cầu đăng nhập ${rateCheck.retryAfterSeconds}s do thất bại liên tiếp.`
          : 'Ghi nhận đăng nhập thất bại và cập nhật bộ đếm rủi ro.',
        uniqueAccountsInWindow: Math.max(
          assessment.uniqueAccountsOnDeviceWindow,
          assessment.uniqueAccountsOnIpWindow
        ),
        attemptsInWindow: assessment.deviceAttemptsWindow,
        failureRatio: assessment.failureRatio,
      });

      return {
        rateLimited: !rateCheck.allowed,
        retryAfterSeconds: rateCheck.allowed ? undefined : rateCheck.retryAfterSeconds,
        riskScore: finalScore,
        riskLevel: finalLevel,
        riskSignals: assessment.signals,
        event,
      };
    });
  }

  /**
   * Verifies a pending step-up challenge via either fresh Google OAuth re-auth (auth_time)
   * or the single-use verification code bound to uid + deviceId.
   */
  public verifyStepUpChallenge(input: VerifyChallengeInput): Promise<VerifyChallengeResult> {
    return this.runAtomicTransaction((state) => {
      const nowMs = input.nowMs ?? Date.now();
      const nowIso = new Date(nowMs).toISOString();
      this.pruneWindows(state, nowMs);

      const challenge = state.challenges[input.uid];
      const ip = (input.ip || 'unknown').slice(0, 64);
      const deviceId = (input.deviceId || 'unknown').slice(0, 128);
      const deviceLabel = summarizeUserAgent(input.userAgent || '');

      if (!challenge || challenge.status !== 'pending') {
        return {
          verified: true,
          message: 'Không có yêu cầu xác minh bổ sung nào đang chờ xử lý.',
          challenge: null,
        };
      }

      if (input.challengeId && input.challengeId !== challenge.challengeId) {
        return {
          verified: false,
          message: 'Mã phiên xác minh không khớp. Vui lòng làm mới trang.',
          challenge: this.toPublicChallenge(challenge),
        };
      }

      if (challenge.remainingAttempts <= 0) {
        challenge.status = 'expired';
        return {
          verified: false,
          message: 'Bạn đã nhập sai quá số lần cho phép. Hãy đăng nhập lại bằng Google để cấp phiên xác minh mới.',
          challenge: null,
        };
      }

      const issuedSec = Math.floor(new Date(challenge.issuedAt).getTime() / 1000);
      const freshReauthValid = Boolean(
        input.authTimeSeconds &&
          input.authTimeSeconds >= issuedSec - 5 &&
          Math.floor(nowMs / 1000) - input.authTimeSeconds <= 180
      );

      const cleanCode = (input.verificationCode || '').trim();
      const codeValid =
        cleanCode.length >= 6 &&
        hashIdentifier(`${challenge.challengeId}:${cleanCode}`) === challenge.codeHash &&
        challenge.deviceId === deviceId;

      if (freshReauthValid || codeValid) {
        challenge.status = 'verified';
        challenge.verifiedAt = nowIso;
        if (state.sessions[input.uid]) {
          state.sessions[input.uid].lastVerifiedChallengeAt = nowIso;
          state.sessions[input.uid].riskScore = Math.min(state.sessions[input.uid].riskScore, 25);
          state.sessions[input.uid].riskLevel = classifyRiskLevel(state.sessions[input.uid].riskScore);
        }

        this.appendEvent(state, {
          id: `sec-${crypto.randomUUID().slice(0, 12)}`,
          timestamp: nowIso,
          eventType: freshReauthValid ? 'step_up_verified_google_reauth' : 'step_up_verified_code',
          category: 'step_up_challenge',
          riskScore: 15,
          riskLevel: 'low',
          uid: input.uid,
          accountHint: maskEmailHint(state.sessions[input.uid]?.email),
          ip,
          deviceId,
          deviceLabel,
          signals: [],
          outcome: 'allowed',
          actionTaken: freshReauthValid
            ? 'Người học đã xác thực lại bằng Google OAuth thành công.'
            : 'Người học đã hoàn tất mã xác minh bảo mật bổ sung.',
        });

        return {
          verified: true,
          message: 'Xác minh bảo mật bổ sung thành công. Phiên học tập đã được mở khóa.',
          challenge: null,
        };
      }

      challenge.remainingAttempts -= 1;
      this.appendEvent(state, {
        id: `sec-${crypto.randomUUID().slice(0, 12)}`,
        timestamp: nowIso,
        eventType: 'step_up_verification_failed',
        category: 'step_up_challenge',
        riskScore: 70,
        riskLevel: 'high',
        uid: input.uid,
        accountHint: maskEmailHint(state.sessions[input.uid]?.email),
        ip,
        deviceId,
        deviceLabel,
        signals: [
          {
            code: 'STEP_UP_FAILED',
            label: 'Xác minh bổ sung thất bại',
            weight: 30,
            detail: `Còn lại ${challenge.remainingAttempts} lần thử.`,
          },
        ],
        outcome: 'denied',
        actionTaken: 'Từ chối xác minh bổ sung sai mã.',
      });

      return {
        verified: false,
        message: `Mã xác minh chưa chính xác (còn ${challenge.remainingAttempts} lần thử). Bạn cũng có thể bấm Xác thực lại với Google.`,
        challenge: this.toPublicChallenge(challenge),
      };
    });
  }

  public recordUnauthorizedAdminAttempt(params: {
    uid?: string;
    email?: string;
    ip: string;
    deviceId: string;
    userAgent: string;
    endpoint: string;
    reason: string;
    nowMs?: number;
  }): Promise<SecurityEventRecord> {
    return this.runAtomicTransaction((state) => {
      const nowIso = new Date(params.nowMs ?? Date.now()).toISOString();
      state.atomicCounters.totalUnauthorizedAdminAttempts += 1;
      return this.appendEvent(state, {
        id: `sec-${crypto.randomUUID().slice(0, 12)}`,
        timestamp: nowIso,
        eventType: `unauthorized_admin:${params.endpoint.slice(0, 60)}`,
        category: 'unauthorized_access',
        riskScore: 78,
        riskLevel: 'high',
        uid: params.uid,
        accountHint: maskEmailHint(params.email),
        ip: (params.ip || 'unknown').slice(0, 64),
        deviceId: (params.deviceId || 'unknown').slice(0, 128),
        deviceLabel: summarizeUserAgent(params.userAgent || ''),
        signals: [
          {
            code: 'UNAUTHORIZED_ADMIN_ACCESS',
            label: 'Truy cập trái phép vào API Quản trị',
            weight: 78,
            detail: `${params.endpoint}: ${params.reason}`,
          },
        ],
        outcome: 'denied',
        actionTaken: 'Chặn yêu cầu ở máy chủ (HTTP 401/403) và ghi nhật ký bảo mật.',
      });
    });
  }

  public recordAdminAction(params: {
    adminUid: string;
    adminEmail: string;
    ip: string;
    deviceId: string;
    userAgent: string;
    actionType: string;
    detail: string;
    nowMs?: number;
  }): Promise<SecurityEventRecord> {
    return this.runAtomicTransaction((state) => {
      const nowIso = new Date(params.nowMs ?? Date.now()).toISOString();
      return this.appendEvent(state, {
        id: `sec-${crypto.randomUUID().slice(0, 12)}`,
        timestamp: nowIso,
        eventType: params.actionType.slice(0, 64),
        category: 'admin_action',
        riskScore: 10,
        riskLevel: 'low',
        uid: params.adminUid,
        accountHint: maskEmailHint(params.adminEmail),
        ip: (params.ip || 'unknown').slice(0, 64),
        deviceId: (params.deviceId || 'unknown').slice(0, 128),
        deviceLabel: summarizeUserAgent(params.userAgent || ''),
        signals: [],
        outcome: 'recorded',
        actionTaken: params.detail.slice(0, 260),
      });
    });
  }

  public enforceAiAccessAndTrack(params: {
    uid: string;
    email: string;
    displayName: string;
    ip: string;
    deviceId: string;
    userAgent: string;
    isAdmin: boolean;
    isTeacher: boolean;
    approvalStatus: 'pending' | 'approved' | 'rejected';
    nowMs?: number;
  }): Promise<{ aiCallsUsed: number; trialAiRemaining: number | null }> {
    return this.runAtomicTransaction((state) => {
      const nowMs = params.nowMs ?? Date.now();
      const nowIso = new Date(nowMs).toISOString();
      this.pruneWindows(state, nowMs);

      const ip = (params.ip || 'unknown').slice(0, 64);
      const deviceId = (params.deviceId || 'unknown').slice(0, 128);
      const ua = (params.userAgent || '').slice(0, 240);

      // Shared atomic rate-limit for AI calls
      const rateCheck = this.checkAndIncrementRateLimit(
        state,
        [`ai:uid:${params.uid}`, `ai:dev:${deviceId}`],
        nowMs,
        Math.max(20, state.thresholds.rateLimitMaxRequestsPerMinute)
      );
      if (!rateCheck.allowed) {
        state.atomicCounters.totalRateLimitHits += 1;
        const err = new Error(
          `Bạn gửi yêu cầu quá nhanh. Vui lòng thử lại sau ${rateCheck.retryAfterSeconds} giây.`
        ) as Error & { statusCode?: number };
        err.statusCode = 429;
        throw err;
      }

      if (deviceId && state.blockedDevices[deviceId]) {
        const err = new Error(
          'Thiết bị này đang bị Quản trị viên tạm chặn. Vui lòng liên hệ giáo viên hướng dẫn.'
        ) as Error & { statusCode?: number };
        err.statusCode = 403;
        throw err;
      }

      // Enforce pending Step-Up Verification before allowing protected AI operations
      const pendingChallenge = state.challenges[params.uid];
      if (!params.isAdmin && pendingChallenge && pendingChallenge.status === 'pending') {
        const err = new Error(
          'Phiên đăng nhập đang cần xác minh bảo mật bổ sung trước khi sử dụng công cụ AI.'
        ) as Error & { statusCode?: number; code?: string };
        err.statusCode = 403;
        err.code = 'STEP_UP_REQUIRED';
        throw err;
      }

      const hasStaffAccess = params.isAdmin || params.isTeacher;
      if (!hasStaffAccess && params.approvalStatus === 'rejected') {
        const err = new Error(
          'Tài khoản này chưa được phê duyệt hoặc đã bị thu hồi quyền truy cập.'
        ) as Error & { statusCode?: number };
        err.statusCode = 403;
        throw err;
      }
      if (!hasStaffAccess && params.approvalStatus !== 'approved') {
        const err = new Error(
          'Tài khoản đang chờ Quản trị viên phê duyệt trước khi sử dụng công cụ IdeaFlow.'
        ) as Error & { statusCode?: number };
        err.statusCode = 403;
        throw err;
      }

      const existing = state.sessions[params.uid];
      const nextCalls = (existing?.aiCallsUsed || 0) + 1;
      const ipsSeen = Array.from(new Set([...(existing?.ipsSeen || []), ip])).slice(-20);
      const deviceIdsSeen = Array.from(
        new Set([...(existing?.deviceIdsSeen || []), deviceId])
      ).slice(-10);

      state.sessions[params.uid] = {
        uid: params.uid,
        email: params.email || existing?.email || '',
        displayName: params.displayName || existing?.displayName || 'Người dùng IdeaFlow',
        lastIp: ip,
        ipsSeen,
        deviceId,
        deviceIdsSeen,
        deviceLabel: existing?.deviceLabel || summarizeUserAgent(ua),
        userAgent: ua,
        aiCallsUsed: nextCalls,
        riskScore: existing?.riskScore || 0,
        riskLevel: existing?.riskLevel || 'low',
        riskSignals: existing?.riskSignals || [],
        recentAuthCount: existing?.recentAuthCount || 0,
        failedAuthCount: existing?.failedAuthCount || 0,
        lastVerifiedChallengeAt: existing?.lastVerifiedChallengeAt,
        firstSeenAt: existing?.firstSeenAt || nowIso,
        lastSeenAt: nowIso,
        flaggedReason: existing?.flaggedReason,
      };

      return { aiCallsUsed: nextCalls, trialAiRemaining: null };
    });
  }

  public updateThresholds(
    patch: Partial<SecurityThresholdsConfig>,
    adminContext: { uid: string; email: string; ip: string; deviceId: string; userAgent: string }
  ): Promise<SecurityThresholdsConfig> {
    return this.runAtomicTransaction((state) => {
      state.thresholds = validateThresholdsPatch(patch, state.thresholds);
      this.appendEvent(state, {
        id: `sec-${crypto.randomUUID().slice(0, 12)}`,
        timestamp: new Date().toISOString(),
        eventType: 'security_thresholds_updated',
        category: 'admin_action',
        riskScore: 5,
        riskLevel: 'low',
        uid: adminContext.uid,
        accountHint: maskEmailHint(adminContext.email),
        ip: adminContext.ip,
        deviceId: adminContext.deviceId,
        deviceLabel: summarizeUserAgent(adminContext.userAgent),
        signals: [],
        outcome: 'recorded',
        actionTaken: `Cập nhật ngưỡng bảo mật: window=${state.thresholds.windowSeconds}s, maxDevAccts=${state.thresholds.maxUniqueAccountsPerDeviceWindow}, stepUp=${state.thresholds.stepUpRiskThreshold}.`,
      });
      return { ...state.thresholds };
    });
  }

  public clearUserChallenge(
    targetUid: string,
    adminContext: { uid: string; email: string; ip: string; deviceId: string; userAgent: string }
  ): Promise<boolean> {
    return this.runAtomicTransaction((state) => {
      const challenge = state.challenges[targetUid];
      const nowIso = new Date().toISOString();
      if (challenge) {
        challenge.status = 'verified';
        challenge.verifiedAt = nowIso;
      }
      if (state.sessions[targetUid]) {
        state.sessions[targetUid].lastVerifiedChallengeAt = nowIso;
        state.sessions[targetUid].riskScore = Math.min(state.sessions[targetUid].riskScore, 20);
        state.sessions[targetUid].riskLevel = 'low';
      }
      this.appendEvent(state, {
        id: `sec-${crypto.randomUUID().slice(0, 12)}`,
        timestamp: nowIso,
        eventType: 'admin_cleared_step_up_challenge',
        category: 'admin_action',
        riskScore: 5,
        riskLevel: 'low',
        uid: adminContext.uid,
        accountHint: maskEmailHint(adminContext.email),
        ip: adminContext.ip,
        deviceId: adminContext.deviceId,
        deviceLabel: summarizeUserAgent(adminContext.userAgent),
        signals: [],
        outcome: 'recorded',
        actionTaken: `Quản trị viên đã mở khóa xác minh bổ sung cho tài khoản ${targetUid.slice(0, 16)}.`,
      });
      return true;
    });
  }

  public blockTarget(
    type: 'ip' | 'device',
    target: string,
    reason: string,
    adminContext: { uid: string; email: string; ip: string; deviceId: string; userAgent: string }
  ): Promise<{ blockedIps: BlockedTargetRecord[]; blockedDevices: BlockedTargetRecord[] }> {
    return this.runAtomicTransaction((state) => {
      const record: BlockedTargetRecord = {
        target,
        type,
        reason: (reason || 'Quản trị viên đặt cảnh báo/tạm chặn mục tiêu.').trim().slice(0, 240),
        blockedBy: adminContext.email || adminContext.uid,
        blockedAt: new Date().toISOString(),
      };
      if (type === 'ip') {
        state.blockedIps[target] = record;
      } else {
        state.blockedDevices[target] = record;
      }
      this.appendEvent(state, {
        id: `sec-${crypto.randomUUID().slice(0, 12)}`,
        timestamp: new Date().toISOString(),
        eventType: type === 'ip' ? 'admin_flagged_ip_temp' : 'admin_blocked_device_temp',
        category: 'admin_action',
        riskScore: 15,
        riskLevel: 'low',
        uid: adminContext.uid,
        accountHint: maskEmailHint(adminContext.email),
        ip: adminContext.ip,
        deviceId: adminContext.deviceId,
        deviceLabel: summarizeUserAgent(adminContext.userAgent),
        signals: [],
        outcome: 'recorded',
        actionTaken:
          type === 'ip'
            ? `Đặt giám sát / yêu cầu xác minh bổ sung với IP ${target}: ${record.reason}`
            : `Tạm chặn thiết bị ${target}: ${record.reason}`,
      });
      return {
        blockedIps: Object.values(state.blockedIps),
        blockedDevices: Object.values(state.blockedDevices),
      };
    });
  }

  public unblockTarget(
    type: 'ip' | 'device',
    target: string,
    adminContext: { uid: string; email: string; ip: string; deviceId: string; userAgent: string }
  ): Promise<{ blockedIps: BlockedTargetRecord[]; blockedDevices: BlockedTargetRecord[] }> {
    return this.runAtomicTransaction((state) => {
      if (type === 'ip') {
        delete state.blockedIps[target];
      } else {
        delete state.blockedDevices[target];
      }
      this.appendEvent(state, {
        id: `sec-${crypto.randomUUID().slice(0, 12)}`,
        timestamp: new Date().toISOString(),
        eventType: type === 'ip' ? 'admin_unblocked_ip' : 'admin_unblocked_device',
        category: 'admin_action',
        riskScore: 5,
        riskLevel: 'low',
        uid: adminContext.uid,
        accountHint: maskEmailHint(adminContext.email),
        ip: adminContext.ip,
        deviceId: adminContext.deviceId,
        deviceLabel: summarizeUserAgent(adminContext.userAgent),
        signals: [],
        outcome: 'recorded',
        actionTaken: `Gỡ bỏ hạn chế ${type === 'ip' ? 'IP' : 'thiết bị'} ${target}.`,
      });
      return {
        blockedIps: Object.values(state.blockedIps),
        blockedDevices: Object.values(state.blockedDevices),
      };
    });
  }

  public getAdminTelemetrySnapshot(): {
    records: SecurityTelemetryRecord[];
    blockedIps: BlockedTargetRecord[];
    blockedDevices: BlockedTargetRecord[];
  } {
    const state = this.state;
    const sessionList = Object.values(state.sessions);

    // O(N) precomputation of accounts sharing each IP / device instead of O(N^2) scanning
    const ipAccounts = new Map<string, Set<string>>();
    const deviceAccounts = new Map<string, Set<string>>();
    for (const s of sessionList) {
      const ips = s.ipsSeen.length > 0 ? s.ipsSeen : [s.lastIp];
      for (const ip of ips) {
        if (!ip || ip === 'unknown') continue;
        let set = ipAccounts.get(ip);
        if (!set) {
          set = new Set<string>();
          ipAccounts.set(ip, set);
        }
        set.add(s.uid);
      }
      if (s.lastIp && s.lastIp !== 'unknown') {
        let set = ipAccounts.get(s.lastIp);
        if (!set) {
          set = new Set<string>();
          ipAccounts.set(s.lastIp, set);
        }
        set.add(s.uid);
      }

      const devs = s.deviceIdsSeen.length > 0 ? s.deviceIdsSeen : [s.deviceId];
      for (const dev of devs) {
        if (!dev || dev === 'unknown') continue;
        let set = deviceAccounts.get(dev);
        if (!set) {
          set = new Set<string>();
          deviceAccounts.set(dev, set);
        }
        set.add(s.uid);
      }
      if (s.deviceId && s.deviceId !== 'unknown') {
        let set = deviceAccounts.get(s.deviceId);
        if (!set) {
          set = new Set<string>();
          deviceAccounts.set(s.deviceId, set);
        }
        set.add(s.uid);
      }
    }

    const records: SecurityTelemetryRecord[] = sessionList.map((s) => {
      const accountsOnIp = Math.max(1, ipAccounts.get(s.lastIp)?.size || 1);
      const accountsOnDevice = Math.max(1, deviceAccounts.get(s.deviceId)?.size || 1);
      const challenge = this.toPublicChallenge(state.challenges[s.uid]);
      return {
        uid: s.uid,
        email: s.email,
        displayName: s.displayName,
        lastIp: s.lastIp,
        ipsSeen: s.ipsSeen,
        deviceId: s.deviceId,
        deviceIdsSeen: s.deviceIdsSeen,
        deviceLabel: s.deviceLabel,
        accountsOnIp,
        accountsOnDevice,
        aiCallsUsed: s.aiCallsUsed,
        riskScore: s.riskScore,
        riskLevel: s.riskLevel,
        riskSignals: s.riskSignals,
        requiresAdditionalVerification: Boolean(challenge),
        challenge,
        recentAuthCount: s.recentAuthCount,
        failedAuthCount: s.failedAuthCount,
        isFlagged: s.riskScore >= 30 || accountsOnIp >= 2 || accountsOnDevice >= 2,
        flagReason: s.flaggedReason,
        blocked: Boolean(state.blockedDevices[s.deviceId]),
        updatedAt: s.lastSeenAt,
      };
    });

    return {
      records,
      blockedIps: Object.values(state.blockedIps),
      blockedDevices: Object.values(state.blockedDevices),
    };
  }

  public getAdminDashboardSummary(options: {
    window?: SecurityDashboardSummary['window'];
    category?: SecurityEventCategory | 'all';
    risk?: RiskLevel | 'all';
    search?: string;
    nowMs?: number;
  } = {}): SecurityDashboardSummary {
    const nowMs = options.nowMs ?? Date.now();
    const window = options.window || '24h';
    const categoryFilter = options.category || 'all';
    const riskFilter = options.risk || 'all';
    const search = (options.search || '').trim().toLowerCase();

    const windowMsMap: Record<SecurityDashboardSummary['window'], number> = {
      '15m': 15 * 60 * 1000,
      '1h': 60 * 60 * 1000,
      '24h': 24 * 60 * 60 * 1000,
      '7d': 7 * 24 * 60 * 60 * 1000,
      '30d': 30 * 24 * 60 * 60 * 1000,
      all: Number.MAX_SAFE_INTEGER,
    };
    const cutoff = window === 'all' ? 0 : nowMs - windowMsMap[window];

    const timeEvents = this.state.events.filter(
      (ev) => new Date(ev.timestamp).getTime() >= cutoff
    );

    const authSuccessCount = timeEvents.filter(
      (ev) =>
        ev.category === 'auth_success' ||
        ev.eventType === 'cross_account_activity_detected' ||
        ev.eventType === 'high_login_velocity_detected' ||
        ev.eventType === 'step_up_verification_required'
    ).length;
    const authFailureCount = timeEvents.filter(
      (ev) =>
        ev.category === 'auth_failure' ||
        ev.eventType === 'auth_failure_rate_limited' ||
        ev.eventType === 'step_up_verification_failed'
    ).length;
    const totalAuthEvents = authSuccessCount + authFailureCount;
    const failureRatio =
      totalAuthEvents > 0 ? Number((authFailureCount / totalAuthEvents).toFixed(3)) : 0;

    const uniqueAccounts = new Set(
      timeEvents
        .map((ev) => ev.uid || ev.accountHint)
        .filter((v): v is string => Boolean(v && v !== 'unknown'))
    );
    const uniqueDevices = new Set(
      timeEvents.map((ev) => ev.deviceId).filter((v) => v && v !== 'unknown')
    );
    const uniqueIps = new Set(
      timeEvents.map((ev) => ev.ip).filter((v) => v && v !== 'unknown')
    );

    const riskDistribution: Record<RiskLevel, number> = {
      low: 0,
      medium: 0,
      high: 0,
      critical: 0,
    };
    for (const ev of timeEvents) {
      riskDistribution[ev.riskLevel] = (riskDistribution[ev.riskLevel] || 0) + 1;
    }

    const suspiciousEvents = timeEvents.filter(
      (ev) =>
        ev.riskLevel === 'high' ||
        ev.riskLevel === 'critical' ||
        ev.category === 'cross_account_alert' ||
        ev.category === 'velocity_alert' ||
        ev.category === 'rate_limit' ||
        ev.category === 'unauthorized_access' ||
        ev.category === 'step_up_challenge'
    );

    const activeChallengesCount = Object.values(this.state.challenges).filter(
      (c) => c.status === 'pending' && new Date(c.expiresAt).getTime() > nowMs
    ).length;

    const rateLimitHits = timeEvents.filter((ev) => ev.category === 'rate_limit').length;
    const unauthorizedAttempts = timeEvents.filter(
      (ev) => ev.category === 'unauthorized_access'
    ).length;

    // Aggregate top velocity actors (devices + IPs) within the time window
    const deviceAgg = new Map<
      string,
      {
        label: string;
        attempts: number;
        accounts: Set<string>;
        failures: number;
        maxRiskScore: number;
      }
    >();
    for (const ev of timeEvents) {
      if (!ev.deviceId || ev.deviceId === 'unknown') continue;
      const prev = deviceAgg.get(ev.deviceId) || {
        label: `${ev.deviceLabel} (${ev.deviceId.slice(0, 12)})`,
        attempts: 0,
        accounts: new Set<string>(),
        failures: 0,
        maxRiskScore: 0,
      };
      prev.attempts += 1;
      if (ev.uid || ev.accountHint) prev.accounts.add(ev.uid || ev.accountHint || '');
      if (ev.category === 'auth_failure' || ev.outcome === 'denied') prev.failures += 1;
      prev.maxRiskScore = Math.max(prev.maxRiskScore, ev.riskScore);
      deviceAgg.set(ev.deviceId, prev);
    }

    const topVelocityActors = Array.from(deviceAgg.entries())
      .map(([deviceId, agg]) => ({
        actorKey: deviceId,
        actorType: 'device' as const,
        label: agg.label,
        attemptsInWindow: agg.attempts,
        uniqueAccountsInWindow: agg.accounts.size,
        failedAttemptsInWindow: agg.failures,
        maxRiskScore: agg.maxRiskScore,
        riskLevel: classifyRiskLevel(agg.maxRiskScore),
      }))
      .sort((a, b) => b.maxRiskScore - a.maxRiskScore || b.attemptsInWindow - a.attemptsInWindow)
      .slice(0, 10);

    const filteredEvents = timeEvents
      .filter((ev) => {
        if (categoryFilter !== 'all' && ev.category !== categoryFilter) return false;
        if (riskFilter !== 'all' && ev.riskLevel !== riskFilter) return false;
        if (search) {
          const hay = [
            ev.eventType,
            ev.category,
            ev.accountHint || '',
            ev.uid || '',
            ev.ip,
            ev.deviceId,
            ev.deviceLabel,
            ev.actionTaken,
            ...ev.signals.map((s) => `${s.code} ${s.label} ${s.detail}`),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 200);

    const alerts = [...suspiciousEvents]
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 30);

    return {
      generatedAt: new Date(nowMs).toISOString(),
      window,
      categoryFilter,
      riskFilter,
      stats: {
        totalAuthEvents,
        successCount: authSuccessCount,
        failureCount: authFailureCount,
        failureRatio,
        uniqueAccountsActive: uniqueAccounts.size,
        uniqueDevicesActive: uniqueDevices.size,
        uniqueIpsActive: uniqueIps.size,
        suspiciousEventCount: suspiciousEvents.length,
        activeChallengesCount,
        rateLimitHits,
        unauthorizedAttempts,
      },
      riskDistribution,
      topVelocityActors,
      alerts,
      events: filteredEvents,
      thresholds: { ...this.state.thresholds },
    };
  }

  public getAtomicCountersSnapshot(): PersistedSecurityStore['atomicCounters'] {
    return { ...this.state.atomicCounters };
  }
}
