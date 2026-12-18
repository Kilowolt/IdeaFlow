import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import {
  SecurityEngine,
  sanitizeSecurityMetadata,
} from './securityEngine.ts';
import {
  createSecurityRouter,
  type RequestAccessStatus,
  type VerifiedRequestUser,
} from './securityRoutes.ts';
import { DIRTY_DOZEN_TESTS } from '../../firestore.rules.test.ts';
import type { SecurityDashboardSummary } from '../types.ts';

interface MockUserRecord extends VerifiedRequestUser {
  access: RequestAccessStatus;
}

interface HttpJsonResponse<T = Record<string, unknown>> {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: T;
}

async function startTestServer(
  engine: SecurityEngine,
  usersByToken: Record<string, MockUserRecord>
): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const app = express();
  app.use(express.json());

  const router = createSecurityRouter({
    securityEngine: engine,
    verifyFirebaseRequest: async (req) => {
      const authHeader = String(req.headers.authorization || '');
      if (!authHeader.startsWith('Bearer ')) {
        const err = new Error('Missing Bearer token') as Error & { statusCode?: number };
        err.statusCode = 401;
        throw err;
      }
      const token = authHeader.slice(7).trim();
      const matched = usersByToken[token];
      if (!matched) {
        const err = new Error('Invalid Firebase ID token') as Error & { statusCode?: number };
        err.statusCode = 401;
        throw err;
      }
      return matched;
    },
    fetchCallerAccessStatus: async (user) => {
      const matched = Object.values(usersByToken).find((u) => u.uid === user.uid);
      if (!matched) {
        return { isAdmin: false, isTeacher: false, approvalStatus: 'pending' };
      }
      return matched.access;
    },
    getClientIp: (req) => {
      const forwarded = String(req.headers['x-forwarded-for'] || '').trim();
      if (forwarded) return forwarded.split(',')[0].trim();
      return req.socket.remoteAddress || '127.0.0.1';
    },
  });

  app.use('/api', router);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind ephemeral port for security test server');
  }
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

async function httpJson<T = Record<string, unknown>>(
  url: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {}
): Promise<HttpJsonResponse<T>> {
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/126.0.0.0',
      ...(options.headers || {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  const parsed = text ? (JSON.parse(text) as T) : ({} as T);
  const headers: http.IncomingHttpHeaders = {};
  res.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  return { status: res.status, headers, body: parsed };
}

function makeMockUsers(): Record<string, MockUserRecord> {
  const users: Record<string, MockUserRecord> = {
    'admin-token': {
      uid: 'admin-uid-1',
      email: 'tiktakgroup.168168@gmail.com',
      displayName: 'Quản trị viên IdeaFlow',
      emailVerified: true,
      idToken: 'admin-token',
      authTimeSeconds: Math.floor(Date.now() / 1000) - 30,
      access: { isAdmin: true, isTeacher: true, approvalStatus: 'approved' },
    },
    'student-normal': {
      uid: 'student-uid-normal',
      email: 'hocsinh.chuan@school.edu.vn',
      displayName: 'Nguyễn Minh Anh',
      emailVerified: true,
      idToken: 'student-normal',
      authTimeSeconds: Math.floor(Date.now() / 1000) - 60,
      access: { isAdmin: false, isTeacher: false, approvalStatus: 'approved' },
    },
  };

  for (let i = 1; i <= 10; i++) {
    users[`student-tok-${i}`] = {
      uid: `student-uid-${i}`,
      email: `student${i}@school.edu.vn`,
      displayName: `Học sinh ${i}`,
      emailVerified: true,
      idToken: `student-tok-${i}`,
      authTimeSeconds: Math.floor(Date.now() / 1000) - 120,
      access: { isAdmin: false, isTeacher: false, approvalStatus: 'approved' },
    };
  }
  return users;
}

async function testNormalAuthentication(): Promise<void> {
  const engine = new SecurityEngine({ persistToDisk: false });
  const users = makeMockUsers();
  const srv = await startTestServer(engine, users);
  try {
    const res = await httpJson<{
      blocked: boolean;
      rateLimited: boolean;
      riskScore: number;
      riskLevel: string;
      requiresAdditionalVerification: boolean;
      challenge: unknown;
      telemetry: { uid: string; riskScore: number; isFlagged: boolean };
    }>(`${srv.baseUrl}/api/security/register-session`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer student-normal',
        'x-forwarded-for': '192.0.2.15',
      },
      body: {
        deviceId: 'dev-clean-laptop-01',
        displayName: 'Nguyễn Minh Anh',
      },
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.blocked, false);
    assert.equal(res.body.rateLimited, false);
    assert.equal(res.body.riskLevel, 'low');
    assert.ok(res.body.riskScore < 30, `Expected low riskScore, got ${res.body.riskScore}`);
    assert.equal(res.body.requiresAdditionalVerification, false);
    assert.equal(res.body.challenge, null);
    assert.equal(res.body.telemetry.uid, 'student-uid-normal');

    const summary = engine.getAdminDashboardSummary({ window: '15m' });
    assert.equal(summary.stats.successCount, 1);
    assert.equal(summary.stats.failureCount, 0);
    assert.equal(summary.events[0]?.category, 'auth_success');
  } finally {
    await srv.close();
  }
}

async function testRapidCrossAccountAndNoIpPermanentLock(): Promise<void> {
  const engine = new SecurityEngine({ persistToDisk: false });
  const users = makeMockUsers();
  const srv = await startTestServer(engine, users);
  try {
    // Part A: 6 distinct students on 6 DIFFERENT devices sharing a school Wi-Fi IP
    // Must NEVER trigger step-up or permanently lock accounts solely because of shared IP!
    for (let i = 1; i <= 6; i++) {
      const res = await httpJson<{
        blocked: boolean;
        riskScore: number;
        riskLevel: string;
        requiresAdditionalVerification: boolean;
      }>(`${srv.baseUrl}/api/security/register-session`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer student-tok-${i}`,
          'x-forwarded-for': '203.0.113.50',
        },
        body: {
          deviceId: `dev-school-chromebook-${i}`,
        },
      });
      assert.equal(res.status, 200);
      assert.equal(res.body.blocked, false, 'Shared school IP must never lock an account');
      assert.equal(
        res.body.requiresAdditionalVerification,
        false,
        'Shared school IP alone must stay below step-up threshold'
      );
      assert.ok(res.body.riskScore <= 22, `Soft IP weight should be <= 22, got ${res.body.riskScore}`);
    }

    // Part B: 5 distinct accounts authenticating rapidly on the SAME device + same IP
    // Must trigger cross-account detection, high risk score, and step-up challenge!
    interface RegisterSessionTestResponse {
      blocked: boolean;
      riskScore: number;
      riskLevel: string;
      requiresAdditionalVerification: boolean;
      riskSignals: Array<{ code: string }>;
      challenge: { challengeId: string; verificationCode?: string } | null;
    }

    let finalChallenge: { challengeId: string; verificationCode?: string } | null = null;
    let lastBody: RegisterSessionTestResponse | null = null;

    for (let i = 1; i <= 5; i++) {
      const res = await httpJson<RegisterSessionTestResponse>(
        `${srv.baseUrl}/api/security/register-session`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer student-tok-${i}`,
            'x-forwarded-for': '198.51.100.77',
          },
          body: {
            deviceId: 'dev-shared-suspicious-99',
          },
        }
      );
      assert.equal(res.status, 200);
      lastBody = res.body;
      if (res.body?.challenge) {
        finalChallenge = res.body.challenge;
      }
    }

    assert.ok(lastBody, 'Expected final response');
    assert.equal(lastBody.blocked, false, 'Suspicious velocity triggers step-up, not permanent lock');
    assert.ok(
      lastBody.riskScore >= 60,
      `Expected riskScore >= 60 for rapid multi-account device burst, got ${lastBody.riskScore}`
    );
    assert.ok(
      lastBody.riskLevel === 'high' || lastBody.riskLevel === 'critical',
      `Expected high/critical riskLevel, got ${lastBody.riskLevel}`
    );
    assert.equal(lastBody.requiresAdditionalVerification, true);
    assert.ok(
      lastBody.riskSignals.some((s) => s.code === 'DEVICE_CROSS_ACCOUNT_BURST'),
      'Expected DEVICE_CROSS_ACCOUNT_BURST signal'
    );
    assert.ok(finalChallenge?.challengeId && finalChallenge?.verificationCode);

    // Protected AI operation must be gated with STEP_UP_REQUIRED until challenge is verified
    await assert.rejects(
      () =>
        engine.enforceAiAccessAndTrack({
          uid: 'student-uid-5',
          email: 'student5@school.edu.vn',
          displayName: 'Học sinh 5',
          ip: '198.51.100.77',
          deviceId: 'dev-shared-suspicious-99',
          userAgent: 'Chrome',
          isAdmin: false,
          isTeacher: false,
          approvalStatus: 'approved',
        }),
      (err: Error & { statusCode?: number; code?: string }) =>
        err.statusCode === 403 && err.code === 'STEP_UP_REQUIRED'
    );

    // Wrong verification code must return HTTP 400 and decrement attempts
    const badVerify = await httpJson<{ verified: boolean; challenge: { remainingAttempts: number } }>(
      `${srv.baseUrl}/api/security/verify-challenge`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer student-tok-5',
          'x-forwarded-for': '198.51.100.77',
        },
        body: {
          deviceId: 'dev-shared-suspicious-99',
          challengeId: finalChallenge.challengeId,
          verificationCode: '000000',
        },
      }
    );
    assert.equal(badVerify.status, 400);
    assert.equal(badVerify.body.verified, false);
    assert.equal(badVerify.body.challenge.remainingAttempts, 4);

    // Correct bound verification code must unlock the session
    const goodVerify = await httpJson<{ verified: boolean }>(
      `${srv.baseUrl}/api/security/verify-challenge`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer student-tok-5',
          'x-forwarded-for': '198.51.100.77',
        },
        body: {
          deviceId: 'dev-shared-suspicious-99',
          challengeId: finalChallenge.challengeId,
          verificationCode: finalChallenge.verificationCode,
        },
      }
    );
    assert.equal(goodVerify.status, 200);
    assert.equal(goodVerify.body.verified, true);

    // AI access succeeds immediately after step-up verification
    const aiQuota = await engine.enforceAiAccessAndTrack({
      uid: 'student-uid-5',
      email: 'student5@school.edu.vn',
      displayName: 'Học sinh 5',
      ip: '198.51.100.77',
      deviceId: 'dev-shared-suspicious-99',
      userAgent: 'Chrome',
      isAdmin: false,
      isTeacher: false,
      approvalStatus: 'approved',
    });
    assert.equal(aiQuota.aiCallsUsed, 1);

    // Part C: Admin flags an IP -> triggers step-up verification, NOT permanent account lock
    const flagIpRes = await httpJson<{ ok: boolean }>(`${srv.baseUrl}/api/admin/block-target`, {
      method: 'POST',
      headers: { Authorization: 'Bearer admin-token' },
      body: {
        type: 'ip',
        target: '198.51.100.200',
        reason: 'Kiểm tra lưu lượng bất thường từ IP này',
      },
    });
    assert.equal(flagIpRes.status, 200);

    const flaggedIpLogin = await httpJson<{
      blocked: boolean;
      requiresAdditionalVerification: boolean;
      challenge: { challengeId: string } | null;
    }>(`${srv.baseUrl}/api/security/register-session`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer student-normal',
        'x-forwarded-for': '198.51.100.200',
      },
      body: { deviceId: 'dev-fresh-normal' },
    });
    assert.equal(flaggedIpLogin.status, 200);
    assert.equal(flaggedIpLogin.body.blocked, false, 'Flagged IP must not permanently block account');
    assert.equal(flaggedIpLogin.body.requiresAdditionalVerification, true);
    assert.ok(flaggedIpLogin.body.challenge?.challengeId);
  } finally {
    await srv.close();
  }
}

async function testRepeatedFailedAuthAndCredentialSanitization(): Promise<void> {
  // Unit-check credential sanitizer directly
  const dirty = {
    password: 'SuperSecretPassword123!',
    accessToken: 'ya29.oauth-access-token',
    idToken: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxMjMifQ.sig',
    authorization: 'Bearer eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxMjMifQ.sig',
    nested: {
      oauthToken: 'secret-oauth',
      safeField: 'allowed-value',
      bearerLeak: 'Bearer abcdef123456',
    },
  };
  const cleaned = sanitizeSecurityMetadata(dirty) as Record<string, unknown>;
  assert.equal('password' in cleaned, false);
  assert.equal('accessToken' in cleaned, false);
  assert.equal('idToken' in cleaned, false);
  assert.equal('authorization' in cleaned, false);
  assert.deepEqual(cleaned.nested, { safeField: 'allowed-value' });

  const engine = new SecurityEngine({
    persistToDisk: false,
    initialThresholds: {
      maxFailedAttemptsPerActorWindow: 4,
      rateLimitMaxRequestsPerMinute: 6,
    },
  });
  const users = makeMockUsers();
  const srv = await startTestServer(engine, users);
  try {
    let throttledCount = 0;
    let retryAfterHeader = '';
    for (let i = 0; i < 8; i++) {
      const res = await httpJson<{ rateLimited: boolean; riskLevel: string }>(
        `${srv.baseUrl}/api/security/report-auth-failure`,
        {
          method: 'POST',
          headers: { 'x-forwarded-for': '192.0.2.88' },
          body: {
            email: 'target.student@school.edu.vn',
            errorCode: 'auth/invalid-credential',
            provider: 'password',
            deviceId: 'dev-brute-force-01',
            // Intentionally inject forbidden credential fields to prove server ignores & strips them
            password: 'LeakAttemptPassword!@#',
            accessToken: 'ya29.should-never-be-logged',
          },
        }
      );
      if (res.status === 429) {
        throttledCount += 1;
        retryAfterHeader = String(res.headers['retry-after'] || '');
        assert.equal(res.body.rateLimited, true);
      } else {
        assert.equal(res.status, 200);
      }
    }

    assert.ok(throttledCount >= 2, `Expected HTTP 429 rate-limit hits, got ${throttledCount}`);
    assert.ok(Number(retryAfterHeader) >= 1, `Expected positive Retry-After header, got ${retryAfterHeader}`);

    const summary = engine.getAdminDashboardSummary({ window: '15m' });
    assert.equal(summary.stats.failureCount, 8);
    assert.ok(summary.stats.failureRatio >= 0.99);
    assert.ok(summary.stats.rateLimitHits >= 2);
    assert.ok(
      summary.events.some((ev) => ev.signals.some((s) => s.code === 'REPEATED_AUTH_FAILURES')),
      'Expected REPEATED_AUTH_FAILURES signal in logs'
    );

    const serializedLogs = JSON.stringify(summary.events);
    assert.equal(serializedLogs.includes('LeakAttemptPassword'), false, 'Password must NEVER be logged');
    assert.equal(serializedLogs.includes('ya29.should-never-be-logged'), false, 'OAuth token must NEVER be logged');
    assert.equal(serializedLogs.includes('target.student@school.edu.vn'), false, 'Raw email should be masked in event log');
  } finally {
    await srv.close();
  }
}

async function testConcurrentAuthRequestsAtomicity(): Promise<void> {
  // Part A: 30 concurrent auth requests -> exact atomic count = 30 (zero lost updates)
  const engineHighLimit = new SecurityEngine({
    persistToDisk: false,
    initialThresholds: {
      rateLimitMaxRequestsPerMinute: 100,
    },
  });
  const users = makeMockUsers();
  const srvHigh = await startTestServer(engineHighLimit, users);
  try {
    const requests = Array.from({ length: 30 }, (_, idx) => {
      const userIdx = (idx % 10) + 1;
      return httpJson(`${srvHigh.baseUrl}/api/security/register-session`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer student-tok-${userIdx}`,
          'x-forwarded-for': `198.51.100.${10 + userIdx}`,
        },
        body: { deviceId: `dev-concurrent-${userIdx}` },
      });
    });

    const responses = await Promise.all(requests);
    assert.equal(responses.every((r) => r.status === 200), true);
    const counters = engineHighLimit.getAtomicCountersSnapshot();
    assert.equal(
      counters.totalAuthSuccess,
      30,
      `Expected exactly 30 atomic increments under concurrency, got ${counters.totalAuthSuccess}`
    );
  } finally {
    await srvHigh.close();
  }

  // Part B: 20 concurrent requests on the SAME account/device with rate limit = 10 -> exact 10 allowed + 10 HTTP 429
  const engineStrictLimit = new SecurityEngine({
    persistToDisk: false,
    initialThresholds: {
      rateLimitMaxRequestsPerMinute: 10,
    },
  });
  const srvStrict = await startTestServer(engineStrictLimit, users);
  try {
    const burst = Array.from({ length: 20 }, () =>
      httpJson(`${srvStrict.baseUrl}/api/security/register-session`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer student-normal',
          'x-forwarded-for': '192.0.2.44',
        },
        body: { deviceId: 'dev-race-limit' },
      })
    );
    const results = await Promise.all(burst);
    const ok200 = results.filter((r) => r.status === 200).length;
    const throttled429 = results.filter((r) => r.status === 429).length;
    assert.equal(ok200, 10, `Expected exact 10 allowed requests, got ${ok200}`);
    assert.equal(throttled429, 10, `Expected exact 10 rate-limited requests, got ${throttled429}`);
    const counters = engineStrictLimit.getAtomicCountersSnapshot();
    assert.equal(counters.totalAuthSuccess, 10);
    assert.equal(counters.totalRateLimitHits, 10);
  } finally {
    await srvStrict.close();
  }
}

async function testUnauthorizedAdminEndpointsAndDashboardFiltering(): Promise<void> {
  const engine = new SecurityEngine({ persistToDisk: false });
  const users = makeMockUsers();
  const srv = await startTestServer(engine, users);
  try {
    // 1. Unauthenticated caller must receive HTTP 401
    const unauthDashboard = await httpJson(`${srv.baseUrl}/api/admin/security-dashboard`);
    assert.equal(unauthDashboard.status, 401);

    const unauthConfig = await httpJson(`${srv.baseUrl}/api/admin/security-config`, {
      method: 'PATCH',
      body: { stepUpRiskThreshold: 95 },
    });
    assert.equal(unauthConfig.status, 401);

    // 2. Authenticated ordinary student (non-admin) must receive HTTP 403 on ALL admin endpoints
    const studentHeaders = { Authorization: 'Bearer student-normal' };

    const s1 = await httpJson(`${srv.baseUrl}/api/admin/security-dashboard`, {
      headers: studentHeaders,
    });
    assert.equal(s1.status, 403);

    const s2 = await httpJson(`${srv.baseUrl}/api/admin/security-telemetry`, {
      headers: studentHeaders,
    });
    assert.equal(s2.status, 403);

    const s3 = await httpJson(`${srv.baseUrl}/api/admin/security-config`, {
      method: 'PATCH',
      headers: studentHeaders,
      body: { stepUpRiskThreshold: 95 },
    });
    assert.equal(s3.status, 403);

    const s4 = await httpJson(`${srv.baseUrl}/api/admin/block-target`, {
      method: 'POST',
      headers: studentHeaders,
      body: { type: 'device', target: 'dev-victim', reason: 'Spoofed' },
    });
    assert.equal(s4.status, 403);

    const s5 = await httpJson(`${srv.baseUrl}/api/admin/security-clear-challenge`, {
      method: 'POST',
      headers: studentHeaders,
      body: { uid: 'student-uid-normal' },
    });
    assert.equal(s5.status, 403);

    // 3. Verified admin CAN view dashboard, filter unauthorized attempts, and update thresholds
    const adminRes = await httpJson<{ dashboard: SecurityDashboardSummary }>(
      `${srv.baseUrl}/api/admin/security-dashboard?window=15m&category=unauthorized_access&risk=high`,
      {
        headers: { Authorization: 'Bearer admin-token' },
      }
    );
    assert.equal(adminRes.status, 200);
    assert.equal(adminRes.body.dashboard.stats.unauthorizedAttempts, 7);
    assert.equal(adminRes.body.dashboard.events.length, 7);
    assert.equal(
      adminRes.body.dashboard.events.every(
        (ev) => ev.category === 'unauthorized_access' && ev.riskLevel === 'high'
      ),
      true
    );

    // Update thresholds as admin
    const patchRes = await httpJson<{ ok: boolean; thresholds: { stepUpRiskThreshold: number } }>(
      `${srv.baseUrl}/api/admin/security-config`,
      {
        method: 'PATCH',
        headers: { Authorization: 'Bearer admin-token' },
        body: { stepUpRiskThreshold: 55 },
      }
    );
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.ok, true);
    assert.equal(patchRes.body.thresholds.stepUpRiskThreshold, 55);
  } finally {
    await srv.close();
  }
}

async function testOrdinaryUserCannotModifySecurityLogsOrOwnRiskScore(): Promise<void> {
  // 1. Server API ignores client-supplied riskScore/isFlagged/blocked tampering attempts
  const engine = new SecurityEngine({ persistToDisk: false });
  const users = makeMockUsers();
  const srv = await startTestServer(engine, users);
  try {
    // Trigger elevated risk on dev-tamper first
    for (let i = 1; i <= 5; i++) {
      await httpJson(`${srv.baseUrl}/api/security/register-session`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer student-tok-${i}`,
          'x-forwarded-for': '198.51.100.91',
        },
        body: {
          deviceId: 'dev-tamper-check',
          // Malicious client fields trying to forge low risk & clear flags
          riskScore: 0,
          riskLevel: 'low',
          isFlagged: false,
          requiresAdditionalVerification: false,
        },
      });
    }

    const adminView = engine.getAdminTelemetrySnapshot();
    const record5 = adminView.records.find((r) => r.uid === 'student-uid-5');
    assert.ok(record5, 'Expected server telemetry for student-uid-5');
    assert.ok(
      (record5.riskScore || 0) >= 60,
      `Server must compute authoritative riskScore >= 60 regardless of client payload, got ${record5.riskScore}`
    );
    assert.equal(record5.requiresAdditionalVerification, true);
  } finally {
    await srv.close();
  }

  // 2. Verify hardened Firestore Security Rules enforce default-deny & block all client writes to security collections
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rulesText = fs.readFileSync(rulesPath, 'utf-8');

  // Default deny catch-all
  assert.match(
    rulesText,
    /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/,
    'firestore.rules must enforce default-deny catch-all'
  );

  // /securityTelemetry/{userId}: no client create or update
  const telemetryBlock = rulesText.match(/match \/securityTelemetry\/\{userId\}\s*\{[\s\S]*?\n\s*\}/);
  assert.ok(telemetryBlock, 'Expected /securityTelemetry/{userId} rule block');
  assert.match(telemetryBlock[0], /allow create: if false;/);
  assert.match(telemetryBlock[0], /allow update: if false;/);

  // /securityEvents/{eventId}: admin read-only, zero client writes
  const eventsBlock = rulesText.match(/match \/securityEvents\/\{eventId\}\s*\{[\s\S]*?\n\s*\}/);
  assert.ok(eventsBlock, 'Expected /securityEvents/{eventId} rule block');
  assert.match(eventsBlock[0], /allow get: if isAdmin\(\)(\s*&&\s*isValidId\(eventId\))?;/);
  assert.match(eventsBlock[0], /allow list: if isAdmin\(\);/);
  assert.match(eventsBlock[0], /allow create: if false;/);
  assert.match(eventsBlock[0], /allow update: if false;/);
  assert.match(eventsBlock[0], /allow delete: if false;/);

  // /securityRiskProfiles/{userId}: owner/admin read, zero client writes (prevents self-risk-score tampering)
  const riskBlock = rulesText.match(/match \/securityRiskProfiles\/\{userId\}\s*\{[\s\S]*?\n\s*\}/);
  assert.ok(riskBlock, 'Expected /securityRiskProfiles/{userId} rule block');
  assert.match(riskBlock[0], /allow list: if isAdmin\(\);/);
  assert.match(riskBlock[0], /allow create: if false;/);
  assert.match(riskBlock[0], /allow update: if false;/);
  assert.match(riskBlock[0], /allow delete: if false;/);

  // /securityCounters/{counterId}: completely inaccessible to clients
  const countersBlock = rulesText.match(/match \/securityCounters\/\{counterId\}\s*\{[\s\S]*?\n\s*\}/);
  assert.ok(countersBlock, 'Expected /securityCounters/{counterId} rule block');
  assert.match(countersBlock[0], /allow read, write: if false;/);

  // 3. Verify Dirty Dozen Firestore rules test suite covers ordinary user tampering attempts (#19-#23)
  const securityRuleTests = DIRTY_DOZEN_TESTS.filter((t) =>
    t.path.startsWith('/security')
  );
  assert.ok(
    securityRuleTests.length >= 5,
    `Expected at least 5 security collection rule tests, found ${securityRuleTests.length}`
  );
  assert.equal(
    securityRuleTests.every((t) => t.expected === 'PERMISSION_DENIED'),
    true,
    'Every ordinary user security log/risk-score tampering test must expect PERMISSION_DENIED'
  );
}

async function runAllTests(): Promise<void> {
  const suites: Array<[string, () => Promise<void>]> = [
    ['1. Normal authentication flow', testNormalAuthentication],
    ['2. Rapid multi-account detection, step-up challenge & no IP permanent lockout', testRapidCrossAccountAndNoIpPermanentLock],
    ['3. Repeated failed authentication, HTTP 429 rate limiting & credential sanitization', testRepeatedFailedAuthAndCredentialSanitization],
    ['4. Concurrent authentication requests & atomic counter accuracy', testConcurrentAuthRequestsAtomicity],
    ['5. Unauthorized admin endpoint access (401/403) & dashboard filtering', testUnauthorizedAdminEndpointsAndDashboardFiltering],
    ['6. Prevention of ordinary user tampering with security logs & own risk scores', testOrdinaryUserCannotModifySecurityLogsOrOwnRiskScore],
  ];

  for (const [label, fn] of suites) {
    await fn();
    console.log(`PASS: ${label}`);
  }
  console.log(`\nAll ${suites.length} security architecture test suites passed.`);
}

runAllTests().catch((error) => {
  console.error('Security architecture test failed:', error);
  process.exit(1);
});
