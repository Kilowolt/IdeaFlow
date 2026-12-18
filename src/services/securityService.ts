import type {
  AiQuotaConfig,
  AiUsageDashboardSummary,
  BlockedTargetRecord,
  RiskLevel,
  SecurityChallengeState,
  SecurityDashboardSummary,
  SecurityEventCategory,
  SecurityRiskSignal,
  SecurityTelemetryRecord,
  SecurityThresholdsConfig,
} from '../types.ts';

const DEVICE_TOKEN_KEY = 'ideaflow_device_token_v1';

async function sha256Hex(input: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash).toString(16);
}

export async function getOrCreateClientDeviceId(): Promise<string> {
  if (typeof window === 'undefined') return 'dev-server';

  let persistentSeed = '';
  try {
    persistentSeed = window.localStorage.getItem(DEVICE_TOKEN_KEY) || '';
    if (!persistentSeed) {
      persistentSeed =
        typeof window.crypto?.randomUUID === 'function'
          ? window.crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      window.localStorage.setItem(DEVICE_TOKEN_KEY, persistentSeed);
    }
  } catch {
    persistentSeed = 'nostorage';
  }

  const hwSignature = [
    navigator.language || '',
    navigator.platform || '',
    String(navigator.hardwareConcurrency || ''),
    `${window.screen?.width || 0}x${window.screen?.height || 0}`,
    Intl.DateTimeFormat().resolvedOptions().timeZone || '',
    persistentSeed,
  ].join('|');

  const hex = await sha256Hex(hwSignature);
  return `dev-${hex.slice(0, 24)}`;
}

export interface SessionRegistrationResult {
  blocked: boolean;
  rateLimited?: boolean;
  retryAfterSeconds?: number;
  error?: string;
  riskScore?: number;
  riskLevel?: RiskLevel;
  riskSignals?: SecurityRiskSignal[];
  requiresAdditionalVerification?: boolean;
  challenge?: SecurityChallengeState | null;
  telemetry?: SecurityTelemetryRecord & { trialAiLimit?: number };
}

export async function registerSessionTelemetry(
  idToken: string,
  displayName?: string
): Promise<SessionRegistrationResult> {
  const deviceId = await getOrCreateClientDeviceId();
  const res = await fetch('/api/security/register-session', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      'x-device-id': deviceId,
    },
    body: JSON.stringify({ deviceId, displayName }),
  });

  const data = (await res.json()) as SessionRegistrationResult;
  if (!res.ok && !data.blocked && !data.rateLimited) {
    throw new Error(data.error || 'Không thể đăng ký phiên bảo mật.');
  }
  return data;
}

/**
 * Reports failed sign-in telemetry to the backend security monitor.
 * NEVER sends passwords, OAuth access tokens, or credentials.
 */
export async function reportAuthFailure(params: {
  email?: string;
  errorCode: string;
  provider: 'google' | 'password';
}): Promise<{ rateLimited?: boolean; retryAfterSeconds?: number; error?: string }> {
  try {
    const deviceId = await getOrCreateClientDeviceId();
    const res = await fetch('/api/security/report-auth-failure', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-device-id': deviceId,
      },
      body: JSON.stringify({
        email: params.email ? params.email.trim().slice(0, 160) : undefined,
        errorCode: params.errorCode.slice(0, 64),
        provider: params.provider,
        deviceId,
      }),
    });
    return (await res.json()) as {
      rateLimited?: boolean;
      retryAfterSeconds?: number;
      error?: string;
    };
  } catch {
    return {};
  }
}

export async function verifySecurityChallenge(
  idToken: string,
  params: { challengeId?: string; verificationCode?: string }
): Promise<{
  verified: boolean;
  message: string;
  challenge: SecurityChallengeState | null;
}> {
  const deviceId = await getOrCreateClientDeviceId();
  const res = await fetch('/api/security/verify-challenge', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      'x-device-id': deviceId,
    },
    body: JSON.stringify({
      challengeId: params.challengeId,
      verificationCode: params.verificationCode,
      deviceId,
    }),
  });
  const data = (await res.json()) as {
    verified?: boolean;
    message?: string;
    challenge?: SecurityChallengeState | null;
    error?: string;
  };
  if (!res.ok && typeof data.verified !== 'boolean') {
    throw new Error(data.error || 'Không thể xác minh thử thách bảo mật.');
  }
  return {
    verified: Boolean(data.verified),
    message: data.message || data.error || 'Chưa xác minh thành công.',
    challenge: data.challenge ?? null,
  };
}

export async function fetchAdminSecurityDashboard(
  idToken: string,
  filters: {
    window?: SecurityDashboardSummary['window'];
    category?: SecurityEventCategory | 'all';
    risk?: RiskLevel | 'all';
    search?: string;
  } = {}
): Promise<{
  dashboard: SecurityDashboardSummary;
  aiUsage?: AiUsageDashboardSummary;
  records: SecurityTelemetryRecord[];
  blockedIps: BlockedTargetRecord[];
  blockedDevices: BlockedTargetRecord[];
}> {
  const query = new URLSearchParams();
  if (filters.window) query.set('window', filters.window);
  if (filters.category) query.set('category', filters.category);
  if (filters.risk) query.set('risk', filters.risk);
  if (filters.search) query.set('search', filters.search);

  const deviceId = await getOrCreateClientDeviceId();
  const res = await fetch(`/api/admin/security-dashboard?${query.toString()}`, {
    headers: {
      Authorization: `Bearer ${idToken}`,
      'x-device-id': deviceId,
    },
  });
  const data = (await res.json()) as {
    dashboard?: SecurityDashboardSummary;
    aiUsage?: AiUsageDashboardSummary;
    records?: SecurityTelemetryRecord[];
    blockedIps?: BlockedTargetRecord[];
    blockedDevices?: BlockedTargetRecord[];
    error?: string;
  };
  if (!res.ok || !data.dashboard) {
    throw new Error(data.error || 'Không thể tải bảng điều khiển giám sát bảo mật.');
  }
  return {
    dashboard: data.dashboard,
    aiUsage: data.aiUsage,
    records: data.records || [],
    blockedIps: data.blockedIps || [],
    blockedDevices: data.blockedDevices || [],
  };
}

export async function fetchAdminAiUsage(idToken: string): Promise<AiUsageDashboardSummary> {
  const deviceId = await getOrCreateClientDeviceId();
  const res = await fetch('/api/admin/ai-usage', {
    headers: {
      Authorization: `Bearer ${idToken}`,
      'x-device-id': deviceId,
    },
  });
  const data = (await res.json()) as {
    aiUsage?: AiUsageDashboardSummary;
    error?: string;
  };
  if (!res.ok || !data.aiUsage) {
    throw new Error(data.error || 'Không thể tải thống kê sử dụng Gemini API.');
  }
  return data.aiUsage;
}

export async function updateAdminAiConfig(
  idToken: string,
  patch: Partial<AiQuotaConfig>
): Promise<{ config: AiQuotaConfig; aiUsage: AiUsageDashboardSummary }> {
  const deviceId = await getOrCreateClientDeviceId();
  const res = await fetch('/api/admin/ai-config', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      'x-device-id': deviceId,
    },
    body: JSON.stringify(patch),
  });
  const data = (await res.json()) as {
    config?: AiQuotaConfig;
    aiUsage?: AiUsageDashboardSummary;
    error?: string;
  };
  if (!res.ok || !data.config || !data.aiUsage) {
    throw new Error(data.error || 'Không thể cập nhật cấu hình hạn mức AI.');
  }
  return { config: data.config, aiUsage: data.aiUsage };
}

export async function resetAdminAiCircuit(idToken: string): Promise<AiUsageDashboardSummary> {
  const deviceId = await getOrCreateClientDeviceId();
  const res = await fetch('/api/admin/ai-reset-circuit', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      'x-device-id': deviceId,
    },
  });
  const data = (await res.json()) as {
    aiUsage?: AiUsageDashboardSummary;
    error?: string;
  };
  if (!res.ok || !data.aiUsage) {
    throw new Error(data.error || 'Không thể mở lại kết nối Gemini API.');
  }
  return data.aiUsage;
}

export async function updateAdminSecurityThresholds(
  idToken: string,
  patch: Partial<SecurityThresholdsConfig>
): Promise<SecurityThresholdsConfig> {
  const deviceId = await getOrCreateClientDeviceId();
  const res = await fetch('/api/admin/security-config', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      'x-device-id': deviceId,
    },
    body: JSON.stringify(patch),
  });
  const data = (await res.json()) as {
    thresholds?: SecurityThresholdsConfig;
    error?: string;
  };
  if (!res.ok || !data.thresholds) {
    throw new Error(data.error || 'Không thể cập nhật ngưỡng cảnh báo bảo mật.');
  }
  return data.thresholds;
}

export async function clearUserSecurityChallenge(
  idToken: string,
  uid: string
): Promise<void> {
  const deviceId = await getOrCreateClientDeviceId();
  const res = await fetch('/api/admin/security-clear-challenge', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      'x-device-id': deviceId,
    },
    body: JSON.stringify({ uid }),
  });
  const data = (await res.json()) as { ok?: boolean; error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Không thể mở khóa yêu cầu xác minh bổ sung.');
  }
}

export async function fetchAdminSecurityTelemetry(idToken: string): Promise<{
  records: SecurityTelemetryRecord[];
  blockedIps: BlockedTargetRecord[];
  blockedDevices: BlockedTargetRecord[];
}> {
  const deviceId = await getOrCreateClientDeviceId();
  const res = await fetch('/api/admin/security-telemetry', {
    headers: {
      Authorization: `Bearer ${idToken}`,
      'x-device-id': deviceId,
    },
  });
  const data = (await res.json()) as {
    records?: SecurityTelemetryRecord[];
    blockedIps?: BlockedTargetRecord[];
    blockedDevices?: BlockedTargetRecord[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Không thể tải dữ liệu giám sát IP.');
  }
  return {
    records: data.records || [],
    blockedIps: data.blockedIps || [],
    blockedDevices: data.blockedDevices || [],
  };
}

export async function blockSecurityTarget(
  idToken: string,
  type: 'ip' | 'device',
  target: string,
  reason: string
): Promise<{ blockedIps: BlockedTargetRecord[]; blockedDevices: BlockedTargetRecord[] }> {
  const deviceId = await getOrCreateClientDeviceId();
  const res = await fetch('/api/admin/block-target', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      'x-device-id': deviceId,
    },
    body: JSON.stringify({ type, target, reason }),
  });
  const data = (await res.json()) as {
    blockedIps?: BlockedTargetRecord[];
    blockedDevices?: BlockedTargetRecord[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Không thể chặn mục tiêu.');
  }
  return {
    blockedIps: data.blockedIps || [],
    blockedDevices: data.blockedDevices || [],
  };
}

export async function unblockSecurityTarget(
  idToken: string,
  type: 'ip' | 'device',
  target: string
): Promise<{ blockedIps: BlockedTargetRecord[]; blockedDevices: BlockedTargetRecord[] }> {
  const deviceId = await getOrCreateClientDeviceId();
  const res = await fetch('/api/admin/unblock-target', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      'x-device-id': deviceId,
    },
    body: JSON.stringify({ type, target }),
  });
  const data = (await res.json()) as {
    blockedIps?: BlockedTargetRecord[];
    blockedDevices?: BlockedTargetRecord[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Không thể bỏ chặn mục tiêu.');
  }
  return {
    blockedIps: data.blockedIps || [],
    blockedDevices: data.blockedDevices || [],
  };
}
