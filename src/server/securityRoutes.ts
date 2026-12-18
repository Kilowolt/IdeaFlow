import crypto from 'crypto';
import express, { type Request, type Response, type Router } from 'express';
import {
  TRIAL_LIMITS,
  type AiQuotaConfig,
  type RiskLevel,
  type SecurityDashboardSummary,
  type SecurityEventCategory,
  type SecurityThresholdsConfig,
} from '../types.ts';
import type { AiGateway } from './aiGateway.ts';
import type { SecurityEngine } from './securityEngine.ts';

export interface VerifiedRequestUser {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  authTimeSeconds?: number;
  idToken: string;
}

export interface RequestAccessStatus {
  isAdmin: boolean;
  isTeacher: boolean;
  approvalStatus: 'pending' | 'approved' | 'rejected';
}

export interface SecurityRouterDeps {
  securityEngine: SecurityEngine;
  aiGateway?: AiGateway;
  verifyFirebaseRequest: (
    req: Request,
    options?: { requireEmailVerified?: boolean }
  ) => Promise<VerifiedRequestUser>;
  fetchCallerAccessStatus: (user: VerifiedRequestUser) => Promise<RequestAccessStatus>;
  getClientIp: (req: Request) => string;
}

const VALID_WINDOWS = new Set<SecurityDashboardSummary['window']>([
  '15m',
  '1h',
  '24h',
  '7d',
  '30d',
  'all',
]);

const VALID_CATEGORIES = new Set<SecurityEventCategory | 'all'>([
  'all',
  'auth_success',
  'auth_failure',
  'velocity_alert',
  'cross_account_alert',
  'step_up_challenge',
  'rate_limit',
  'unauthorized_access',
  'admin_action',
]);

const VALID_RISKS = new Set<RiskLevel | 'all'>(['all', 'low', 'medium', 'high', 'critical']);

function sanitizeDeviceId(raw: unknown, ip: string, ua: string): string {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '')
    .slice(0, 128);
  if (clean) return clean;
  return `srv-${crypto.createHash('sha256').update(`${ip}:${ua}`).digest('hex').slice(0, 16)}`;
}

export function createSecurityRouter(deps: SecurityRouterDeps): Router {
  const router = express.Router();
  const { securityEngine, aiGateway, verifyFirebaseRequest, fetchCallerAccessStatus, getClientIp } = deps;

  async function requireVerifiedAdmin(
    req: Request,
    res: Response,
    endpointLabel: string
  ): Promise<VerifiedRequestUser | null> {
    const ip = getClientIp(req);
    const ua = String(req.headers['user-agent'] || '');
    const deviceId = sanitizeDeviceId(req.headers['x-device-id'], ip, ua);

    try {
      const user = await verifyFirebaseRequest(req, { requireEmailVerified: true });
      const access = await fetchCallerAccessStatus(user);
      if (!access.isAdmin) {
        await securityEngine.recordUnauthorizedAdminAttempt({
          uid: user.uid,
          email: user.email,
          ip,
          deviceId,
          userAgent: ua,
          endpoint: endpointLabel,
          reason: 'Người dùng đã đăng nhập nhưng không có quyền Quản trị viên.',
        });
        res.status(403).json({
          error: 'Chỉ Quản trị viên mới được phép truy cập tài nguyên bảo mật này.',
        });
        return null;
      }
      return user;
    } catch (error) {
      const err = error as Error & { statusCode?: number };
      const status = err.statusCode === 403 ? 403 : 401;
      await securityEngine.recordUnauthorizedAdminAttempt({
        ip,
        deviceId,
        userAgent: ua,
        endpoint: endpointLabel,
        reason: err.message || 'Thiếu hoặc sai mã xác thực Firebase.',
      });
      res.status(status).json({
        error: err.message || 'Yêu cầu xác thực Quản trị viên hợp lệ.',
      });
      return null;
    }
  }

  // 1. Register / evaluate authenticated session (velocity + cross-account + risk scoring + step-up)
  router.post('/security/register-session', async (req: Request, res: Response) => {
    try {
      const user = await verifyFirebaseRequest(req, { requireEmailVerified: false });
      const ip = getClientIp(req);
      const ua = String(req.headers['user-agent'] || '');
      const body = (req.body ?? {}) as Partial<{ deviceId: string; displayName: string }>;
      const deviceId = sanitizeDeviceId(body.deviceId || req.headers['x-device-id'], ip, ua);

      const evaluation = await securityEngine.recordAuthenticatedSession({
        uid: user.uid,
        email: user.email,
        displayName: (body.displayName || '').trim().slice(0, 80) || user.displayName,
        ip,
        deviceId,
        userAgent: ua,
        authTimeSeconds: user.authTimeSeconds,
      });

      if (evaluation.rateLimited) {
        if (evaluation.retryAfterSeconds) {
          res.setHeader('Retry-After', String(evaluation.retryAfterSeconds));
        }
        res.status(429).json({
          blocked: false,
          rateLimited: true,
          retryAfterSeconds: evaluation.retryAfterSeconds,
          error: evaluation.error,
          riskScore: evaluation.riskScore,
          riskLevel: evaluation.riskLevel,
          riskSignals: evaluation.riskSignals,
          telemetry: {
            ...evaluation.telemetry,
            trialAiLimit: TRIAL_LIMITS.maxAiCalls,
          },
        });
        return;
      }

      if (evaluation.blocked) {
        res.status(403).json({
          blocked: true,
          rateLimited: false,
          error: evaluation.error,
          riskScore: evaluation.riskScore,
          riskLevel: evaluation.riskLevel,
          riskSignals: evaluation.riskSignals,
          requiresAdditionalVerification: false,
          challenge: null,
          telemetry: {
            ...evaluation.telemetry,
            trialAiLimit: TRIAL_LIMITS.maxAiCalls,
          },
        });
        return;
      }

      res.json({
        blocked: false,
        rateLimited: false,
        riskScore: evaluation.riskScore,
        riskLevel: evaluation.riskLevel,
        riskSignals: evaluation.riskSignals,
        requiresAdditionalVerification: evaluation.requiresAdditionalVerification,
        challenge: evaluation.challenge,
        telemetry: {
          ...evaluation.telemetry,
          trialAiLimit: TRIAL_LIMITS.maxAiCalls,
        },
      });
    } catch (error) {
      const err = error as Error & { statusCode?: number };
      res.status(err.statusCode || 500).json({
        error: err.message || 'Không thể ghi nhận phiên bảo mật.',
      });
    }
  });

  // 2. Report failed authentication attempts (rate-limited; NEVER accepts passwords or tokens)
  router.post('/security/report-auth-failure', async (req: Request, res: Response) => {
    try {
      const ip = getClientIp(req);
      const ua = String(req.headers['user-agent'] || '');
      const body = (req.body ?? {}) as Partial<{
        email: string;
        errorCode: string;
        provider: string;
        deviceId: string;
      }>;
      const deviceId = sanitizeDeviceId(body.deviceId || req.headers['x-device-id'], ip, ua);

      const result = await securityEngine.recordFailedAuthAttempt({
        email: typeof body.email === 'string' ? body.email.slice(0, 160) : undefined,
        errorCode: typeof body.errorCode === 'string' ? body.errorCode.slice(0, 64) : 'auth/failed',
        provider: typeof body.provider === 'string' ? body.provider.slice(0, 32) : 'firebase',
        ip,
        deviceId,
        userAgent: ua,
      });

      if (result.rateLimited) {
        if (result.retryAfterSeconds) {
          res.setHeader('Retry-After', String(result.retryAfterSeconds));
        }
        res.status(429).json({
          ok: false,
          rateLimited: true,
          retryAfterSeconds: result.retryAfterSeconds,
          riskLevel: result.riskLevel,
          error: `Quá nhiều lần đăng nhập thất bại. Vui lòng thử lại sau ${result.retryAfterSeconds} giây.`,
        });
        return;
      }

      res.json({
        ok: true,
        rateLimited: false,
        riskLevel: result.riskLevel,
      });
    } catch (error) {
      const err = error as Error & { statusCode?: number };
      res.status(err.statusCode || 500).json({
        error: err.message || 'Không thể ghi nhận sự kiện đăng nhập thất bại.',
      });
    }
  });

  // 3. Verify pending step-up security challenge (via fresh Google OAuth re-auth OR bound code)
  router.post('/security/verify-challenge', async (req: Request, res: Response) => {
    try {
      const user = await verifyFirebaseRequest(req, { requireEmailVerified: false });
      const ip = getClientIp(req);
      const ua = String(req.headers['user-agent'] || '');
      const body = (req.body ?? {}) as Partial<{
        challengeId: string;
        verificationCode: string;
        deviceId: string;
      }>;
      const deviceId = sanitizeDeviceId(body.deviceId || req.headers['x-device-id'], ip, ua);

      const result = await securityEngine.verifyStepUpChallenge({
        uid: user.uid,
        deviceId,
        ip,
        userAgent: ua,
        challengeId: typeof body.challengeId === 'string' ? body.challengeId.slice(0, 64) : undefined,
        verificationCode:
          typeof body.verificationCode === 'string' ? body.verificationCode.slice(0, 16) : undefined,
        authTimeSeconds: user.authTimeSeconds,
      });

      if (!result.verified) {
        res.status(400).json(result);
        return;
      }
      res.json(result);
    } catch (error) {
      const err = error as Error & { statusCode?: number };
      res.status(err.statusCode || 500).json({
        error: err.message || 'Không thể xác minh thử thách bảo mật.',
      });
    }
  });

  // 4. Admin Security Dashboard (aggregated stats, suspicious alerts, filtered event logs, thresholds)
  router.get('/admin/security-dashboard', async (req: Request, res: Response) => {
    const admin = await requireVerifiedAdmin(req, res, 'GET /api/admin/security-dashboard');
    if (!admin) return;

    const rawWindow = String(req.query.window || '24h') as SecurityDashboardSummary['window'];
    const rawCategory = String(req.query.category || 'all') as SecurityEventCategory | 'all';
    const rawRisk = String(req.query.risk || 'all') as RiskLevel | 'all';
    const search = String(req.query.search || '').slice(0, 120);

    const dashboard = securityEngine.getAdminDashboardSummary({
      window: VALID_WINDOWS.has(rawWindow) ? rawWindow : '24h',
      category: VALID_CATEGORIES.has(rawCategory) ? rawCategory : 'all',
      risk: VALID_RISKS.has(rawRisk) ? rawRisk : 'all',
      search,
    });
    const telemetrySnapshot = securityEngine.getAdminTelemetrySnapshot();

    res.json({
      dashboard,
      aiUsage: aiGateway ? aiGateway.getDashboardSummary() : undefined,
      ...telemetrySnapshot,
    });
  });

  // 4b. Dedicated Admin Gemini API Usage & Quota Dashboard endpoint
  router.get('/admin/ai-usage', async (req: Request, res: Response) => {
    const admin = await requireVerifiedAdmin(req, res, 'GET /api/admin/ai-usage');
    if (!admin) return;
    if (!aiGateway) {
      res.status(503).json({ error: 'Bộ giám sát AI chưa được khởi tạo.' });
      return;
    }
    res.json({ aiUsage: aiGateway.getDashboardSummary() });
  });

  // 4c. Admin update configurable per-user & app AI quota limits
  router.patch('/admin/ai-config', async (req: Request, res: Response) => {
    const admin = await requireVerifiedAdmin(req, res, 'PATCH /api/admin/ai-config');
    if (!admin) return;
    if (!aiGateway) {
      res.status(503).json({ error: 'Bộ giám sát AI chưa được khởi tạo.' });
      return;
    }

    const patch = (req.body ?? {}) as Partial<AiQuotaConfig>;
    const config = await aiGateway.updateConfig(patch);
    res.json({ ok: true, config, aiUsage: aiGateway.getDashboardSummary() });
  });

  // 4d. Admin manually reset upstream Gemini cooldown / daily circuit breaker (e.g., after upgrading API key)
  router.post('/admin/ai-reset-circuit', async (req: Request, res: Response) => {
    const admin = await requireVerifiedAdmin(req, res, 'POST /api/admin/ai-reset-circuit');
    if (!admin) return;
    if (!aiGateway) {
      res.status(503).json({ error: 'Bộ giám sát AI chưa được khởi tạo.' });
      return;
    }

    const result = await aiGateway.resetUpstreamCircuit();
    res.json({ ok: true, ...result, aiUsage: aiGateway.getDashboardSummary() });
  });

  // 5. Legacy-compatible Admin Security Telemetry endpoint (preserved for existing console)
  router.get('/admin/security-telemetry', async (req: Request, res: Response) => {
    const admin = await requireVerifiedAdmin(req, res, 'GET /api/admin/security-telemetry');
    if (!admin) return;
    res.json(securityEngine.getAdminTelemetrySnapshot());
  });

  // 6. Admin update configurable velocity & risk thresholds
  router.patch('/admin/security-config', async (req: Request, res: Response) => {
    const admin = await requireVerifiedAdmin(req, res, 'PATCH /api/admin/security-config');
    if (!admin) return;

    const ip = getClientIp(req);
    const ua = String(req.headers['user-agent'] || '');
    const deviceId = sanitizeDeviceId(req.headers['x-device-id'], ip, ua);
    const patch = (req.body ?? {}) as Partial<SecurityThresholdsConfig>;

    const thresholds = await securityEngine.updateThresholds(patch, {
      uid: admin.uid,
      email: admin.email,
      ip,
      deviceId,
      userAgent: ua,
    });

    res.json({ ok: true, thresholds });
  });

  // 7. Admin clear a pending step-up challenge for a verified student
  router.post('/admin/security-clear-challenge', async (req: Request, res: Response) => {
    const admin = await requireVerifiedAdmin(req, res, 'POST /api/admin/security-clear-challenge');
    if (!admin) return;

    const body = (req.body ?? {}) as Partial<{ uid: string }>;
    const targetUid = String(body.uid || '').trim().slice(0, 128);
    if (!targetUid) {
      res.status(400).json({ error: 'Thiếu UID tài khoản cần mở khóa xác minh.' });
      return;
    }

    const ip = getClientIp(req);
    const ua = String(req.headers['user-agent'] || '');
    const deviceId = sanitizeDeviceId(req.headers['x-device-id'], ip, ua);

    await securityEngine.clearUserChallenge(targetUid, {
      uid: admin.uid,
      email: admin.email,
      ip,
      deviceId,
      userAgent: ua,
    });

    res.json({ ok: true });
  });

  // 8. Admin temporarily flag IP (triggers step-up, never permanent lock) or block device
  router.post('/admin/block-target', async (req: Request, res: Response) => {
    const admin = await requireVerifiedAdmin(req, res, 'POST /api/admin/block-target');
    if (!admin) return;

    const body = (req.body ?? {}) as Partial<{ type: 'ip' | 'device'; target: string; reason: string }>;
    const target = (body.target || '').trim().slice(0, 128);
    if (!target || (body.type !== 'ip' && body.type !== 'device')) {
      res.status(400).json({ error: 'Thông tin IP hoặc thiết bị không hợp lệ.' });
      return;
    }

    const ip = getClientIp(req);
    const ua = String(req.headers['user-agent'] || '');
    const deviceId = sanitizeDeviceId(req.headers['x-device-id'], ip, ua);

    const updated = await securityEngine.blockTarget(
      body.type,
      target,
      body.reason || 'Quản trị viên đặt kiểm tra bảo mật bổ sung.',
      {
        uid: admin.uid,
        email: admin.email,
        ip,
        deviceId,
        userAgent: ua,
      }
    );

    res.json({ ok: true, ...updated });
  });

  // 9. Admin unblock IP or device
  router.post('/admin/unblock-target', async (req: Request, res: Response) => {
    const admin = await requireVerifiedAdmin(req, res, 'POST /api/admin/unblock-target');
    if (!admin) return;

    const body = (req.body ?? {}) as Partial<{ type: 'ip' | 'device'; target: string }>;
    const target = (body.target || '').trim().slice(0, 128);
    if (!target || (body.type !== 'ip' && body.type !== 'device')) {
      res.status(400).json({ error: 'Thông tin mục tiêu cần bỏ chặn không hợp lệ.' });
      return;
    }

    const ip = getClientIp(req);
    const ua = String(req.headers['user-agent'] || '');
    const deviceId = sanitizeDeviceId(req.headers['x-device-id'], ip, ua);

    const updated = await securityEngine.unblockTarget(body.type, target, {
      uid: admin.uid,
      email: admin.email,
      ip,
      deviceId,
      userAgent: ua,
    });

    res.json({ ok: true, ...updated });
  });

  return router;
}
