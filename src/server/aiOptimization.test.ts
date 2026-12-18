import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import {
  AiGateway,
  AiGatewayError,
  parseGeminiUpstreamError,
  type AiExecutionContext,
} from './aiGateway.ts';
import { SecurityEngine } from './securityEngine.ts';
import {
  createSecurityRouter,
  type RequestAccessStatus,
  type VerifiedRequestUser,
} from './securityRoutes.ts';
import type { AiUsageDashboardSummary } from '../types.ts';

interface MockUserRecord extends VerifiedRequestUser {
  access: RequestAccessStatus;
}

function makeBaseCtx(overrides: Partial<AiExecutionContext> = {}): AiExecutionContext {
  return {
    endpoint: '/api/ai/scaffold',
    uid: 'student-a',
    email: 'student.a@school.edu.vn',
    displayName: 'Học sinh A',
    isAdmin: false,
    isTeacher: false,
    modelKey: 'gemini-4-hydrogen:low',
    cacheScope: 'user',
    cachePayload: { essayTitle: 'Áp lực đồng trang lứa', draft: 'Đoạn văn mẫu của học sinh A.' },
    ...overrides,
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 1. One button click generates strictly 1 Gemini call; identical repeat hits cache;
 *    TTL expiration cleanly refreshes with a fresh Gemini call.
 */
async function testSingleClickAndCacheExpiration(): Promise<void> {
  const gateway = new AiGateway({
    persistToDisk: false,
    initialConfig: {
      defaultCacheTtlSeconds: 60,
      publicCacheTtlSeconds: 120,
    },
  });

  let upstreamCalls = 0;
  const baseTime = 1_750_000_000_000;

  const first = await gateway.execute(
    makeBaseCtx({ nowMs: baseTime }),
    async () => {
      upstreamCalls += 1;
      return { question: 'Em có thể đưa dẫn chứng cụ thể nào cho luận điểm này?' };
    }
  );
  assert.equal(upstreamCalls, 1, 'One click must invoke Gemini exactly once');
  assert.equal(first.fromCache, false);
  assert.equal(first.deduplicated, false);

  // Repeat identical request (with differently ordered keys in payload!) -> Cache HIT, 0 Gemini calls
  const second = await gateway.execute(
    makeBaseCtx({
      nowMs: baseTime + 5_000,
      cachePayload: { draft: 'Đoạn văn mẫu của học sinh A.', essayTitle: 'Áp lực đồng trang lứa' },
    }),
    async () => {
      upstreamCalls += 1;
      return { question: 'Should NOT run' };
    }
  );
  assert.equal(upstreamCalls, 1, 'Canonical cache hit must invoke 0 additional Gemini calls');
  assert.equal(second.fromCache, true);
  assert.deepEqual(second.data, first.data);

  // After TTL expires -> Fresh Gemini call executes once
  const third = await gateway.execute(
    makeBaseCtx({ nowMs: baseTime + 65_000 }),
    async () => {
      upstreamCalls += 1;
      return { question: 'Câu hỏi mới sau khi cache hết hạn' };
    }
  );
  assert.equal(upstreamCalls, 2, 'Expired cache entry must trigger 1 fresh Gemini call');
  assert.equal(third.fromCache, false);
  assert.equal(third.data.question, 'Câu hỏi mới sau khi cache hết hạn');
}

/**
 * 2. Concurrent duplicate submissions (double-click storm) coalesce to strictly 1 Gemini call,
 *    and retries with the same X-Idempotency-Key never generate duplicate Gemini calls even if bypassCache=true.
 */
async function testDuplicateSubmissionsAndIdempotency(): Promise<void> {
  const gateway = new AiGateway({ persistToDisk: false });
  let upstreamCalls = 0;
  const baseTime = 1_750_100_000_000;

  // Fire 5 simultaneous identical requests (simulating rapid multi-clicking)
  const concurrentClicks = Array.from({ length: 5 }, () =>
    gateway.execute(
      makeBaseCtx({
        endpoint: '/api/ai/evaluate-draft',
        idempotencyKey: 'idem-click-001',
        nowMs: baseTime,
      }),
      async () => {
        upstreamCalls += 1;
        await delay(40);
        return { score: 8, feedback: 'Lập luận rõ ràng, cần bổ sung phản biện.' };
      }
    )
  );

  const results = await Promise.all(concurrentClicks);
  assert.equal(upstreamCalls, 1, '5 simultaneous duplicate clicks must trigger strictly 1 Gemini call');
  const dedupCount = results.filter((r) => r.deduplicated).length;
  assert.equal(dedupCount, 4, '4 of 5 duplicate requests should be marked deduplicated');
  for (const r of results) {
    assert.equal(r.data.score, 8);
  }

  // Client network retry with the SAME idempotency key (even with bypassCache: true) -> 0 extra Gemini calls
  const retryResult = await gateway.execute(
    makeBaseCtx({
      endpoint: '/api/ai/evaluate-draft',
      idempotencyKey: 'idem-click-001',
      bypassCache: true,
      nowMs: baseTime + 2_000,
    }),
    async () => {
      upstreamCalls += 1;
      return { score: 1, feedback: 'Must never execute on idempotent retry' };
    }
  );
  assert.equal(upstreamCalls, 1, 'Retry with identical idempotency key must NOT call Gemini again');
  assert.equal(retryResult.deduplicated, true);
  assert.equal(retryResult.data.score, 8);

  const summary = gateway.getDashboardSummary(baseTime + 3_000);
  assert.equal(summary.totalRequests, 6);
  assert.equal(summary.upstreamGeminiCalls, 1);
  assert.equal(summary.deduplicatedRequests, 5);
}

/**
 * 3. Privacy isolation: 'user' cache entries NEVER leak between users,
 *    while stateless 'public_prompt' entries safely reuse across users.
 */
async function testCachePrivacyIsolation(): Promise<void> {
  const gateway = new AiGateway({ persistToDisk: false });
  let privateCalls = 0;
  let publicCalls = 0;
  const nowMs = 1_750_200_000_000;

  // Private draft evaluation for Student A
  const resA = await gateway.execute(
    makeBaseCtx({
      uid: 'student-a',
      email: 'a@school.edu.vn',
      cacheScope: 'user',
      cachePayload: { draft: 'Bản nháp giống hệt nhau' },
      nowMs,
    }),
    async () => {
      privateCalls += 1;
      return { owner: 'A', note: 'Nhận xét riêng cho A' };
    }
  );

  // Student B sends identical payload to a private 'user' endpoint -> MUST NOT see A's cached object
  const resB = await gateway.execute(
    makeBaseCtx({
      uid: 'student-b',
      email: 'b@school.edu.vn',
      cacheScope: 'user',
      cachePayload: { draft: 'Bản nháp giống hệt nhau' },
      nowMs: nowMs + 1_000,
    }),
    async () => {
      privateCalls += 1;
      return { owner: 'B', note: 'Nhận xét riêng cho B' };
    }
  );

  assert.equal(privateCalls, 2, 'Private user-scoped cache must NEVER be shared across different users');
  assert.equal(resA.data.owner, 'A');
  assert.equal(resB.data.owner, 'B');
  assert.equal(resB.fromCache, false);

  // Stateless public educational prompt -> safely shared between Student A and Student B
  const pubA = await gateway.execute(
    makeBaseCtx({
      endpoint: '/api/ai/guided-mindmap',
      uid: 'student-a',
      email: 'a@school.edu.vn',
      cacheScope: 'public_prompt',
      cachePayload: { topic: 'Trí tuệ nhân tạo trong học đường', gradeLevel: 'THPT' },
      nowMs: nowMs + 2_000,
    }),
    async () => {
      publicCalls += 1;
      return { sections: ['Hiểu vấn đề', 'Bàn luận vấn đề', 'Mở rộng vấn đề'] };
    }
  );

  const pubB = await gateway.execute(
    makeBaseCtx({
      endpoint: '/api/ai/guided-mindmap',
      uid: 'student-b',
      email: 'b@school.edu.vn',
      cacheScope: 'public_prompt',
      cachePayload: { gradeLevel: 'THPT', topic: 'Trí tuệ nhân tạo trong học đường' },
      nowMs: nowMs + 3_000,
    }),
    async () => {
      publicCalls += 1;
      return { sections: ['Should not run'] };
    }
  );

  assert.equal(publicCalls, 1, 'Stateless public prompt should reuse cached response across users');
  assert.equal(pubA.fromCache, false);
  assert.equal(pubB.fromCache, true);
  assert.deepEqual(pubB.data, pubA.data);
}

/**
 * 4. Backend per-user hourly & daily quota enforcement (independent of Google quota)
 *    + automatic slot refund when upstream fails.
 */
async function testPerUserHourlyAndDailyQuotas(): Promise<void> {
  const gateway = new AiGateway({
    persistToDisk: false,
    initialConfig: {
      userHourlyLimit: 3,
      userDailyLimit: 5,
      appDailyQuotaBudget: 50,
    },
  });

  const t0 = 1_750_300_000_000;
  let calls = 0;

  // Student A uses 3 distinct calls in hour 1 -> succeeds
  for (let i = 1; i <= 3; i++) {
    await gateway.execute(
      makeBaseCtx({
        uid: 'student-a',
        cachePayload: { step: i },
        nowMs: t0 + i * 1_000,
      }),
      async () => {
        calls += 1;
        return { ok: i };
      }
    );
  }
  assert.equal(calls, 3);

  // 4th distinct call in same hour -> HTTP 429 user_hourly, does NOT hit Gemini
  await assert.rejects(
    () =>
      gateway.execute(
        makeBaseCtx({
          uid: 'student-a',
          cachePayload: { step: 4 },
          nowMs: t0 + 10_000,
        }),
        async () => {
          calls += 1;
          return { ok: 4 };
        }
      ),
    (err: unknown) =>
      err instanceof AiGatewayError &&
      err.statusCode === 429 &&
      err.quotaScope === 'user_hourly' &&
      err.canRetry === false
  );
  assert.equal(calls, 3, 'Blocked user_hourly request must never reach Gemini');

  // Student B is completely unaffected by Student A's hourly limit
  const studentBRes = await gateway.execute(
    makeBaseCtx({
      uid: 'student-b',
      email: 'b@school.edu.vn',
      cachePayload: { step: 1 },
      nowMs: t0 + 12_000,
    }),
    async () => {
      calls += 1;
      return { ok: 'B' };
    }
  );
  assert.equal(studentBRes.data.ok, 'B');
  assert.equal(calls, 4);

  // Advance 61 minutes (still same UTC day): Student A gets 2 more calls to reach daily limit = 5
  const tHour2 = t0 + 61 * 60_000;
  for (let i = 4; i <= 5; i++) {
    await gateway.execute(
      makeBaseCtx({
        uid: 'student-a',
        cachePayload: { step: i },
        nowMs: tHour2 + i * 1_000,
      }),
      async () => {
        calls += 1;
        return { ok: i };
      }
    );
  }
  assert.equal(calls, 6);

  // 6th call today -> HTTP 429 user_daily
  await assert.rejects(
    () =>
      gateway.execute(
        makeBaseCtx({
          uid: 'student-a',
          cachePayload: { step: 6 },
          nowMs: tHour2 + 20_000,
        }),
        async () => {
          calls += 1;
          return { ok: 6 };
        }
      ),
    (err: unknown) =>
      err instanceof AiGatewayError &&
      err.statusCode === 429 &&
      err.quotaScope === 'user_daily' &&
      err.canRetry === false
  );
  assert.equal(calls, 6, 'Blocked user_daily request must never reach Gemini');

  // Verify upstream 503 failure refunds Student B's quota slot
  await assert.rejects(
    () =>
      gateway.execute(
        makeBaseCtx({
          uid: 'student-b',
          email: 'b@school.edu.vn',
          cachePayload: { step: 'transient-fail' },
          nowMs: tHour2 + 25_000,
        }),
        async () => {
          const e = new Error('503 Service Unavailable') as Error & { status?: number };
          e.status = 503;
          throw e;
        }
      ),
    (err: unknown) => err instanceof AiGatewayError && err.statusCode === 503
  );

  const summary = gateway.getDashboardSummary(tHour2 + 30_000);
  const bRow = summary.requestsByUser.find((u) => u.uid === 'student-b');
  assert.ok(bRow, 'Expected Student B usage row');
  assert.equal(bRow.dailyUsed, 1, 'Failed upstream call must refund Student B daily quota slot');
}

/**
 * 5. HTTP 429 RESOURCE_EXHAUSTED handling:
 *    - Respects Google Retry-After / retryDelay cooldown
 *    - Trips daily circuit breaker on RPD exhaustion so app stops retrying Gemini
 *    - Exposes friendly messages & Admin warnings + manual circuit reset
 */
async function test429ResourceExhaustedCooldownAndCircuitBreaker(): Promise<void> {
  // Unit-check parser directly
  const parsedMinute = parseGeminiUpstreamError({
    status: 429,
    message: '429 RESOURCE_EXHAUSTED: Rate limit exceeded. {"retryDelay":"18s"}',
  });
  assert.equal(parsedMinute.statusCode, 429);
  assert.equal(parsedMinute.quotaScope, 'upstream_minute');
  assert.equal(parsedMinute.retryAfterSeconds, 18);
  assert.equal(parsedMinute.canRetry, true);
  assert.equal(parsedMinute.friendlyMessage.includes('RESOURCE_EXHAUSTED'), false);

  const parsedDaily = parseGeminiUpstreamError({
    status: 429,
    message:
      '429 RESOURCE_EXHAUSTED: Quota exceeded for quota metric GenerateRequestsPerDayPerProjectPerModel',
  });
  assert.equal(parsedDaily.statusCode, 429);
  assert.equal(parsedDaily.quotaScope, 'upstream_daily');
  assert.equal(parsedDaily.canRetry, false);
  assert.equal(parsedDaily.friendlyMessage.includes('GenerateRequestsPerDay'), false);

  // Live gateway behavior
  const gateway = new AiGateway({ persistToDisk: false });
  const t0 = 1_750_400_000_000;
  let geminiAttempts = 0;

  // 1) Simulate per-minute 429 with retryDelay: 20s
  await assert.rejects(
    () =>
      gateway.execute(
        makeBaseCtx({ cachePayload: { case: 'rpm-1' }, nowMs: t0 }),
        async () => {
          geminiAttempts += 1;
          const err = new Error('RESOURCE_EXHAUSTED: Please retry in 20s') as Error & {
            status?: number;
          };
          err.status = 429;
          throw err;
        }
      ),
    (err: unknown) =>
      err instanceof AiGatewayError &&
      err.statusCode === 429 &&
      err.quotaScope === 'upstream_minute' &&
      err.retryAfterSeconds === 20
  );
  assert.equal(geminiAttempts, 1);

  // 2) Call 5s later (during 20s cooldown) -> immediately blocked by gateway, 0 Gemini calls!
  await assert.rejects(
    () =>
      gateway.execute(
        makeBaseCtx({ uid: 'student-b', cachePayload: { case: 'rpm-2' }, nowMs: t0 + 5_000 }),
        async () => {
          geminiAttempts += 1;
          return { shouldNotRun: true };
        }
      ),
    (err: unknown) =>
      err instanceof AiGatewayError &&
      err.statusCode === 429 &&
      err.quotaScope === 'upstream_minute' &&
      (err.retryAfterSeconds ?? 0) >= 14
  );
  assert.equal(geminiAttempts, 1, 'Requests during Retry-After cooldown must NOT hit Gemini');

  // 3) After cooldown ends (+25s), simulate Google DAILY quota exhaustion
  await assert.rejects(
    () =>
      gateway.execute(
        makeBaseCtx({ cachePayload: { case: 'rpd-1' }, nowMs: t0 + 25_000 }),
        async () => {
          geminiAttempts += 1;
          const err = new Error(
            '429 RESOURCE_EXHAUSTED: Quota exceeded for RequestsPerDay limit'
          ) as Error & { status?: number };
          err.status = 429;
          throw err;
        }
      ),
    (err: unknown) =>
      err instanceof AiGatewayError &&
      err.statusCode === 429 &&
      err.quotaScope === 'upstream_daily' &&
      err.canRetry === false
  );
  assert.equal(geminiAttempts, 2);

  // 4) Subsequent call 10 minutes later -> daily circuit breaker stops retry with 0 Gemini calls!
  await assert.rejects(
    () =>
      gateway.execute(
        makeBaseCtx({ uid: 'student-c', cachePayload: { case: 'rpd-2' }, nowMs: t0 + 600_000 }),
        async () => {
          geminiAttempts += 1;
          return { shouldNotRun: true };
        }
      ),
    (err: unknown) =>
      err instanceof AiGatewayError &&
      err.statusCode === 429 &&
      err.quotaScope === 'upstream_daily' &&
      err.canRetry === false
  );
  assert.equal(geminiAttempts, 2, 'Daily circuit breaker must prevent repeated calls to Gemini');

  // 5) Admin dashboard shows critical warning & recent 429 errors
  const dashBefore = gateway.getDashboardSummary(t0 + 601_000);
  assert.equal(dashBefore.dailyQuotaExhausted, true);
  assert.ok(
    dashBefore.adminWarnings.some((w) => w.code === 'UPSTREAM_DAILY_EXHAUSTED'),
    'Admin warning UPSTREAM_DAILY_EXHAUSTED must be active'
  );
  assert.ok(dashBefore.recentQuotaErrors.length >= 4);

  // 6) Admin manually resets circuit (e.g., after upgrading API key) -> calls resume cleanly
  await gateway.resetUpstreamCircuit();
  const dashAfter = gateway.getDashboardSummary(t0 + 602_000);
  assert.equal(dashAfter.dailyQuotaExhausted, false);

  const resumed = await gateway.execute(
    makeBaseCtx({ cachePayload: { case: 'after-reset' }, nowMs: t0 + 603_000 }),
    async () => {
      geminiAttempts += 1;
      return { ok: true };
    }
  );
  assert.equal(resumed.data.ok, true);
  assert.equal(geminiAttempts, 3);
}

/**
 * 6. Concurrent multi-user load + Admin Dashboard HTTP routes & access control (401/403 vs 200).
 */
async function testConcurrentUsersAndAdminDashboardRoutes(): Promise<void> {
  const aiGateway = new AiGateway({
    persistToDisk: false,
    initialConfig: {
      userHourlyLimit: 10,
      userDailyLimit: 20,
      appDailyQuotaBudget: 20,
      warningThresholdPercent: 50,
    },
  });
  const securityEngine = new SecurityEngine({ persistToDisk: false });

  // Simulate 6 concurrent users submitting a mix of shared public prompts and private requests
  let upstreamCalls = 0;
  const nowMs = 1_750_500_000_000;

  // Round 1: 12 concurrent requests across 6 users:
  // - 6 users each trigger 1 unique private request (6 upstream calls)
  // - All 6 users also click the same public guided-mindmap topic (first user invokes Gemini, others coalesce/cache)
  const privateJobs = Array.from({ length: 6 }, (_, idx) =>
    aiGateway.execute(
      makeBaseCtx({
        endpoint: '/api/ai/scaffold',
        uid: `student-${idx + 1}`,
        email: `student${idx + 1}@school.edu.vn`,
        displayName: `Học sinh ${idx + 1}`,
        cacheScope: 'user',
        cachePayload: { draft: `Bài riêng của HS ${idx + 1}` },
        nowMs,
      }),
      async () => {
        upstreamCalls += 1;
        await delay(15);
        return { hint: `Gợi ý cho HS ${idx + 1}` };
      }
    )
  );
  await Promise.all(privateJobs);
  assert.equal(upstreamCalls, 6, '6 distinct users with private drafts should make 6 Gemini calls');

  // Public prompt first call by student-1, then 5 other users hit it concurrently -> only 1 upstream call
  await aiGateway.execute(
    makeBaseCtx({
      endpoint: '/api/ai/guided-mindmap',
      uid: 'student-1',
      email: 'student1@school.edu.vn',
      displayName: 'Học sinh 1',
      cacheScope: 'public_prompt',
      cachePayload: { topic: 'Tự học trong kỷ nguyên số' },
      nowMs: nowMs + 100,
    }),
    async () => {
      upstreamCalls += 1;
      return { map: 'shared-mindmap' };
    }
  );
  const sharedFollowups = Array.from({ length: 5 }, (_, idx) =>
    aiGateway.execute(
      makeBaseCtx({
        endpoint: '/api/ai/guided-mindmap',
        uid: `student-${idx + 2}`,
        email: `student${idx + 2}@school.edu.vn`,
        displayName: `Học sinh ${idx + 2}`,
        cacheScope: 'public_prompt',
        cachePayload: { topic: 'Tự học trong kỷ nguyên số' },
        nowMs: nowMs + 200,
      }),
      async () => {
        upstreamCalls += 1;
        return { map: 'should-not-run' };
      }
    )
  );
  const sharedRes = await Promise.all(sharedFollowups);
  assert.equal(upstreamCalls, 7, 'Shared public prompt across 6 users must use only 1 Gemini call');
  assert.equal(sharedRes.every((r) => r.fromCache), true);

  // Mount Admin routes on an ephemeral HTTP server and verify RBAC + metrics
  const usersByToken: Record<string, MockUserRecord> = {
    'admin-token': {
      uid: 'admin-1',
      email: 'tiktakgroup.168168@gmail.com',
      displayName: 'Admin IdeaFlow',
      emailVerified: true,
      idToken: 'admin-token',
      access: { isAdmin: true, isTeacher: true, approvalStatus: 'approved' },
    },
    'student-token': {
      uid: 'student-1',
      email: 'student1@school.edu.vn',
      displayName: 'Học sinh 1',
      emailVerified: true,
      idToken: 'student-token',
      access: { isAdmin: false, isTeacher: false, approvalStatus: 'approved' },
    },
  };

  const app = express();
  app.use(express.json());
  app.use(
    '/api',
    createSecurityRouter({
      securityEngine,
      aiGateway,
      verifyFirebaseRequest: async (req) => {
        const auth = String(req.headers.authorization || '');
        const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
        const user = usersByToken[token];
        if (!user) {
          const err = new Error('Unauthorized') as Error & { statusCode?: number };
          err.statusCode = 401;
          throw err;
        }
        return user;
      },
      fetchCallerAccessStatus: async (user) => {
        const match = Object.values(usersByToken).find((u) => u.uid === user.uid);
        return match?.access ?? { isAdmin: false, isTeacher: false, approvalStatus: 'pending' };
      },
      getClientIp: () => '127.0.0.1',
    })
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // Non-admin student receives 403 on all AI admin endpoints
    const studentUsage = await fetch(`${baseUrl}/api/admin/ai-usage`, {
      headers: { Authorization: 'Bearer student-token' },
    });
    assert.equal(studentUsage.status, 403);

    const studentConfig = await fetch(`${baseUrl}/api/admin/ai-config`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer student-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ userDailyLimit: 500 }),
    });
    assert.equal(studentConfig.status, 403);

    const studentReset = await fetch(`${baseUrl}/api/admin/ai-reset-circuit`, {
      method: 'POST',
      headers: { Authorization: 'Bearer student-token' },
    });
    assert.equal(studentReset.status, 403);

    // Verified admin receives full accurate metrics
    const adminUsageRes = await fetch(`${baseUrl}/api/admin/ai-usage`, {
      headers: { Authorization: 'Bearer admin-token' },
    });
    assert.equal(adminUsageRes.status, 200);
    const adminUsageJson = (await adminUsageRes.json()) as { aiUsage: AiUsageDashboardSummary };
    const usage = adminUsageJson.aiUsage;

    assert.equal(usage.totalRequests, 12);
    assert.equal(usage.upstreamGeminiCalls, 7);
    assert.equal(usage.successfulRequests, 12);
    assert.equal(usage.failedRequests, 0);
    assert.equal(usage.cachedResponses, 5);
    assert.equal(usage.requestsByUser.length, 6);
    assert.equal(usage.appDailyQuotaBudget, 20);
    // Remaining quota is strictly <= appDailyQuotaBudget
    assert.ok(usage.estimatedRemainingAppQuota <= 20);

    // Admin updates configurable per-user & app quota limits
    const patchRes = await fetch(`${baseUrl}/api/admin/ai-config`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        userHourlyLimit: 15,
        userDailyLimit: 45,
        appDailyQuotaBudget: 500,
      }),
    });
    assert.equal(patchRes.status, 200);
    const patchJson = (await patchRes.json()) as {
      ok: boolean;
      config: { userHourlyLimit: number; userDailyLimit: number; appDailyQuotaBudget: number };
    };
    assert.equal(patchJson.ok, true);
    assert.equal(patchJson.config.userHourlyLimit, 15);
    assert.equal(patchJson.config.userDailyLimit, 45);
    assert.equal(patchJson.config.appDailyQuotaBudget, 500);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

async function runAll(): Promise<void> {
  const suites: Array<[string, () => Promise<void>]> = [
    ['1. Single click -> 1 Gemini call + canonical cache HIT & TTL expiry', testSingleClickAndCacheExpiration],
    ['2. Duplicate concurrent submissions & server-side idempotency protection', testDuplicateSubmissionsAndIdempotency],
    ['3. Strict cache privacy isolation (user vs public_prompt)', testCachePrivacyIsolation],
    ['4. Configurable backend per-user hourly/daily quotas & error refund', testPerUserHourlyAndDailyQuotas],
    ['5. HTTP 429 RESOURCE_EXHAUSTED cooldown, daily circuit breaker & admin reset', test429ResourceExhaustedCooldownAndCircuitBreaker],
    ['6. Concurrent multi-user load & Admin AI Dashboard RBAC/telemetry', testConcurrentUsersAndAdminDashboardRoutes],
  ];

  for (const [label, fn] of suites) {
    await fn();
    console.log(`PASS: ${label}`);
  }
  console.log(`\nAll ${suites.length} AI optimization & quota protection test suites passed.`);
}

runAll().catch((error) => {
  console.error('AI optimization test failed:', error);
  process.exit(1);
});
