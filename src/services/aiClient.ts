import type { AiQuotaScope } from '../types.ts';
import { getOrCreateClientDeviceId } from './securityService.ts';

export interface AiClientMeta {
  fromCache: boolean;
  deduplicated: boolean;
  userHourlyUsed: number;
  userHourlyLimit: number;
  userDailyUsed: number;
  userDailyLimit: number;
}

export class AiClientError extends Error {
  public readonly statusCode: number;
  public readonly quotaScope?: AiQuotaScope;
  public readonly retryAfterSeconds?: number;
  public readonly canRetry: boolean;

  constructor(params: {
    message: string;
    statusCode: number;
    quotaScope?: AiQuotaScope;
    retryAfterSeconds?: number;
    canRetry?: boolean;
  }) {
    super(params.message);
    this.name = 'AiClientError';
    this.statusCode = params.statusCode;
    this.quotaScope = params.quotaScope;
    this.retryAfterSeconds = params.retryAfterSeconds;
    this.canRetry = params.canRetry ?? params.statusCode !== 429;
  }
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

function fastHash(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

interface PendingAiCall {
  promise: Promise<unknown>;
  startedAt: number;
}

// Synchronous client-side in-flight coalescing prevents rapid double-clicks before React re-renders
const inFlightRequests = new Map<string, PendingAiCall>();

// Remember deterministic idempotency keys briefly so retries of the same input reuse them
const recentIdempotencyKeys = new Map<string, { key: string; expiresAt: number }>();

function getOrCreateIdempotencyKey(dedupKey: string, explicitKey?: string): string {
  if (explicitKey && explicitKey.trim().length >= 6) {
    return explicitKey.trim().slice(0, 128);
  }
  const now = Date.now();
  const existing = recentIdempotencyKeys.get(dedupKey);
  if (existing && existing.expiresAt > now) {
    return existing.key;
  }
  const suffix =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  const nextKey = `idem_${fastHash(dedupKey)}_${suffix}`;
  if (recentIdempotencyKeys.size > 150) {
    for (const [k, v] of recentIdempotencyKeys.entries()) {
      if (v.expiresAt <= now) recentIdempotencyKeys.delete(k);
    }
  }
  recentIdempotencyKeys.set(dedupKey, { key: nextKey, expiresAt: now + 90_000 });
  return nextKey;
}

export async function postAiJson<T>(
  endpoint: string,
  payload: unknown,
  options: {
    getAuthToken: () => Promise<string | null>;
    fallbackErrorMessage: string;
    idempotencyKey?: string;
    onQuotaUpdate?: (data: { aiCallsUsed?: number; trialAiRemaining?: number | null }) => void;
    bypassClientDedup?: boolean;
  }
): Promise<T> {
  const dedupKey = `${endpoint}|${fastHash(stableStringify(payload))}`;

  // Coalesce concurrent identical submissions immediately (0 duplicate HTTP calls)
  if (!options.bypassClientDedup) {
    const existing = inFlightRequests.get(dedupKey);
    if (existing) {
      return existing.promise as Promise<T>;
    }
  }

  const idemKey = getOrCreateIdempotencyKey(
    dedupKey,
    options.idempotencyKey ||
      (options.bypassClientDedup
        ? `regen_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
        : undefined)
  );

  const requestPromise = (async (): Promise<T> => {
    const [token, deviceId] = await Promise.all([
      options.getAuthToken(),
      getOrCreateClientDeviceId(),
    ]);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Device-Id': deviceId,
      'X-Idempotency-Key': idemKey,
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;

    if (!response.ok) {
      const retryHeader = Number(response.headers.get('Retry-After'));
      const retryAfterSeconds =
        typeof data.retryAfterSeconds === 'number' && Number.isFinite(data.retryAfterSeconds)
          ? data.retryAfterSeconds
          : Number.isFinite(retryHeader) && retryHeader > 0
            ? retryHeader
            : undefined;
      const quotaScope =
        typeof data.quotaScope === 'string' ? (data.quotaScope as AiQuotaScope) : undefined;
      const canRetry =
        typeof data.canRetry === 'boolean' ? data.canRetry : response.status !== 429;
      const message =
        typeof data.error === 'string' && data.error.trim().length > 0
          ? data.error
          : options.fallbackErrorMessage;

      // Clear idempotency key on transient failure ONLY if it was a 400 validation error
      if (response.status === 400) {
        recentIdempotencyKeys.delete(dedupKey);
      }

      throw new AiClientError({
        message,
        statusCode: response.status,
        quotaScope,
        retryAfterSeconds,
        canRetry,
      });
    }

    if (options.onQuotaUpdate) {
      options.onQuotaUpdate({
        aiCallsUsed: typeof data.aiCallsUsed === 'number' ? data.aiCallsUsed : undefined,
        trialAiRemaining:
          typeof data.trialAiRemaining === 'number' || data.trialAiRemaining === null
            ? (data.trialAiRemaining as number | null)
            : undefined,
      });
    }

    return data as T;
  })();

  if (!options.bypassClientDedup) {
    inFlightRequests.set(dedupKey, { promise: requestPromise, startedAt: Date.now() });
  }

  try {
    return await requestPromise;
  } finally {
    if (!options.bypassClientDedup) {
      const current = inFlightRequests.get(dedupKey);
      if (current && current.promise === requestPromise) {
        inFlightRequests.delete(dedupKey);
      }
    }
  }
}
