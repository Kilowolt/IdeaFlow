import type { BlockedTargetRecord, SecurityTelemetryRecord } from '../types.ts';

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
  error?: string;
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
  if (!res.ok && !data.blocked) {
    throw new Error(data.error || 'Không thể đăng ký phiên bảo mật.');
  }
  return data;
}

export async function fetchAdminSecurityTelemetry(idToken: string): Promise<{
  records: SecurityTelemetryRecord[];
  blockedIps: BlockedTargetRecord[];
  blockedDevices: BlockedTargetRecord[];
}> {
  const res = await fetch('/api/admin/security-telemetry', {
    headers: {
      Authorization: `Bearer ${idToken}`,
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
  const res = await fetch('/api/admin/block-target', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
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
  const res = await fetch('/api/admin/unblock-target', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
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
