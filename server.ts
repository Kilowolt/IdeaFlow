import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import {
  analyzeStudentStepAndCriticalCheck,
  evaluateIndependentDraft,
  generateGuidedQuestionMap,
  generateSocraticScaffold,
  generateThesisQuestions,
  probeArgumentNode,
  rateStudentAssumptionAnswer,
  suggestEssayTopics,
  suggestWritingIdeas,
} from './src/server/geminiService.ts';
import {
  TRIAL_LIMITS,
  type ArgumentEdge,
  type ArgumentNode,
  type BlockedTargetRecord,
  type NodeType,
  type SocraticInteraction,
  type StanceGroup,
} from './src/types.ts';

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

// --- Server-Side IP & Device Anti-Loophole Registry ---
interface ServerUserTelemetry {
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
  lastSeenAt: string;
  firstSeenAt: string;
  flaggedReason?: string;
}

interface SecurityTelemetryStore {
  sessions: Record<string, ServerUserTelemetry>;
  blockedIps: Record<string, BlockedTargetRecord>;
  blockedDevices: Record<string, BlockedTargetRecord>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const TELEMETRY_PATH = path.resolve(DATA_DIR, 'security-telemetry.json');

function readTelemetryStore(): SecurityTelemetryStore {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(TELEMETRY_PATH)) {
    const empty: SecurityTelemetryStore = { sessions: {}, blockedIps: {}, blockedDevices: {} };
    fs.writeFileSync(TELEMETRY_PATH, JSON.stringify(empty, null, 2), 'utf-8');
    return empty;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(TELEMETRY_PATH, 'utf-8')) as Partial<SecurityTelemetryStore>;
    return {
      sessions: raw.sessions && typeof raw.sessions === 'object' ? raw.sessions : {},
      blockedIps: raw.blockedIps && typeof raw.blockedIps === 'object' ? raw.blockedIps : {},
      blockedDevices:
        raw.blockedDevices && typeof raw.blockedDevices === 'object' ? raw.blockedDevices : {},
    };
  } catch {
    return { sessions: {}, blockedIps: {}, blockedDevices: {} };
  }
}

function writeTelemetryStore(data: SecurityTelemetryStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = path.resolve(DATA_DIR, `security-telemetry.${Date.now()}.tmp.json`);
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, TELEMETRY_PATH);
}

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

function summarizeUserAgent(ua: string): string {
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

function countAccountsSharingTarget(
  sessions: Record<string, ServerUserTelemetry>,
  ip: string,
  deviceId: string
): { accountsOnIp: number; accountsOnDevice: number; matchingUids: string[] } {
  const ipUids = new Set<string>();
  const deviceUids = new Set<string>();
  for (const [uid, s] of Object.entries(sessions)) {
    if (s.lastIp === ip || s.ipsSeen.includes(ip)) {
      ipUids.add(uid);
    }
    if (deviceId && (s.deviceId === deviceId || s.deviceIdsSeen.includes(deviceId))) {
      deviceUids.add(uid);
    }
  }
  const combined = new Set([...ipUids, ...deviceUids]);
  return {
    accountsOnIp: Math.max(1, ipUids.size),
    accountsOnDevice: Math.max(1, deviceUids.size),
    matchingUids: Array.from(combined),
  };
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  idToken: string;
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
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_WEB_API_KEY)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );

  if (!response.ok) {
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
    }>;
  };
  const user = data.users?.[0];
  if (!user?.localId) {
    const err = new Error('Không tìm thấy thông tin người dùng Firebase.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 401;
    throw err;
  }

  if (requireEmailVerified && !user.emailVerified) {
    const err = new Error(
      'Tài khoản cần xác minh email trước khi sử dụng chức năng gợi mở AI.'
    ) as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }

  return {
    uid: user.localId,
    email: user.email || '',
    displayName: user.displayName || '',
    emailVerified: Boolean(user.emailVerified),
    idToken,
  };
}

interface CallerAccessStatus {
  isAdmin: boolean;
  isTeacher: boolean;
  approvalStatus: 'pending' | 'approved' | 'rejected';
}

async function fetchCallerAccessStatus(user: VerifiedFirebaseUser): Promise<CallerAccessStatus> {
  if (
    user.emailVerified &&
    user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  ) {
    return { isAdmin: true, isTeacher: false, approvalStatus: 'approved' };
  }

  if (!FIREBASE_PROJECT_ID) {
    return { isAdmin: false, isTeacher: false, approvalStatus: 'pending' };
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
    return {
      isAdmin,
      isTeacher,
      approvalStatus: isAdmin || isTeacher ? 'approved' : approvalStatus,
    };
  } catch {
    return { isAdmin: false, isTeacher: false, approvalStatus: 'pending' };
  }
}

function enforceAiQuotaAndTrack(
  req: Request,
  user: VerifiedFirebaseUser,
  access: CallerAccessStatus
): { aiCallsUsed: number; trialAiRemaining: number | null } {
  const ip = getClientIp(req);
  const rawDeviceId = String(req.headers['x-device-id'] || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '')
    .slice(0, 128);
  const store = readTelemetryStore();

  if (store.blockedIps[ip]) {
    const err = new Error(
      `Địa chỉ IP (${ip}) đang bị Quản trị viên tạm chặn do nghi ngờ tạo nhiều tài khoản dùng thử.`
    ) as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }

  if (rawDeviceId && store.blockedDevices[rawDeviceId]) {
    const err = new Error(
      'Thiết bị này đang bị Quản trị viên tạm chặn. Vui lòng liên hệ giáo viên hướng dẫn.'
    ) as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }

  const hasStaffAccess = access.isAdmin || access.isTeacher;

  if (!hasStaffAccess && access.approvalStatus === 'rejected') {
    const err = new Error(
      'Tài khoản này chưa được phê duyệt hoặc đã bị thu hồi quyền truy cập.'
    ) as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }

  if (!hasStaffAccess && access.approvalStatus !== 'approved') {
    const err = new Error(
      'Tài khoản đang chờ Quản trị viên phê duyệt trước khi sử dụng công cụ IdeaFlow.'
    ) as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }

  const now = new Date().toISOString();
  const ua = String(req.headers['user-agent'] || '');
  const existing = store.sessions[user.uid];
  const deviceId = rawDeviceId || existing?.deviceId || `srv-${crypto.createHash('sha256').update(`${ip}:${ua}`).digest('hex').slice(0, 16)}`;

  const currentCalls = existing?.aiCallsUsed || 0;

  const nextCalls = currentCalls + 1;
  const ipsSeen = Array.from(new Set([...(existing?.ipsSeen || []), ip])).slice(-20);
  const deviceIdsSeen = Array.from(new Set([...(existing?.deviceIdsSeen || []), deviceId])).slice(-10);

  store.sessions[user.uid] = {
    uid: user.uid,
    email: user.email || existing?.email || '',
    displayName: user.displayName || existing?.displayName || 'Người dùng IdeaFlow',
    lastIp: ip,
    ipsSeen,
    deviceId,
    deviceIdsSeen,
    deviceLabel: existing?.deviceLabel || summarizeUserAgent(ua),
    userAgent: ua.slice(0, 240),
    aiCallsUsed: nextCalls,
    firstSeenAt: existing?.firstSeenAt || now,
    lastSeenAt: now,
    flaggedReason: existing?.flaggedReason,
  };
  writeTelemetryStore(store);

  return {
    aiCallsUsed: nextCalls,
    trialAiRemaining:
      !access.isAdmin && access.approvalStatus === 'pending'
        ? Math.max(0, TRIAL_LIMITS.maxAiCalls - nextCalls)
        : null,
  };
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
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'ideaflow' });
  });

  // Ghi nhận IP & thiết bị chống lách giới hạn dùng thử
  app.post('/api/security/register-session', async (req: Request, res: Response) => {
    try {
      const user = await verifyFirebaseRequest(req, { requireEmailVerified: false });
      const ip = getClientIp(req);
      const ua = String(req.headers['user-agent'] || '');
      const body = (req.body ?? {}) as Partial<{ deviceId: string; displayName: string }>;

      const clientDeviceId = (body.deviceId || '').trim().replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
      const deviceId =
        clientDeviceId ||
        `srv-${crypto.createHash('sha256').update(`${ip}:${ua}`).digest('hex').slice(0, 16)}`;

      const store = readTelemetryStore();
      const blockedIp = store.blockedIps[ip];
      const blockedDev = store.blockedDevices[deviceId];

      const now = new Date().toISOString();
      const existing = store.sessions[user.uid];
      const ipsSeen = Array.from(new Set([...(existing?.ipsSeen || []), ip])).slice(-20);
      const deviceIdsSeen = Array.from(
        new Set([...(existing?.deviceIdsSeen || []), deviceId])
      ).slice(-10);

      const deviceLabel = summarizeUserAgent(ua);
      store.sessions[user.uid] = {
        uid: user.uid,
        email: user.email || existing?.email || '',
        displayName:
          (body.displayName || '').trim().slice(0, 80) ||
          user.displayName ||
          existing?.displayName ||
          'Học sinh IdeaFlow',
        lastIp: ip,
        ipsSeen,
        deviceId,
        deviceIdsSeen,
        deviceLabel,
        userAgent: ua.slice(0, 240),
        aiCallsUsed: existing?.aiCallsUsed || 0,
        firstSeenAt: existing?.firstSeenAt || now,
        lastSeenAt: now,
      };

      const { accountsOnIp, accountsOnDevice } = countAccountsSharingTarget(
        store.sessions,
        ip,
        deviceId
      );

      let isFlagged = false;
      let flagReason: string | undefined;
      if (accountsOnDevice >= 2 && accountsOnIp >= 2) {
        isFlagged = true;
        flagReason = `Phát hiện ${accountsOnDevice} tài khoản đăng nhập từ cùng thiết bị và ${accountsOnIp} tài khoản cùng IP (${ip}).`;
      } else if (accountsOnDevice >= 2) {
        isFlagged = true;
        flagReason = `Phát hiện ${accountsOnDevice} tài khoản dùng chung cùng một thiết bị.`;
      } else if (accountsOnIp >= 2) {
        isFlagged = true;
        flagReason = `Phát hiện ${accountsOnIp} tài khoản đăng nhập từ cùng địa chỉ IP (${ip}).`;
      }

      store.sessions[user.uid].flaggedReason = flagReason;
      writeTelemetryStore(store);

      if (blockedIp || blockedDev) {
        res.status(403).json({
          blocked: true,
          error: blockedIp
            ? `Địa chỉ IP (${ip}) đã bị Quản trị viên tạm chặn: ${blockedIp.reason}`
            : `Thiết bị này đã bị Quản trị viên tạm chặn: ${blockedDev.reason}`,
          telemetry: {
            uid: user.uid,
            lastIp: ip,
            deviceId,
            deviceLabel,
            accountsOnIp,
            accountsOnDevice,
            aiCallsUsed: store.sessions[user.uid].aiCallsUsed,
            isFlagged: true,
            flagReason: blockedIp?.reason || blockedDev?.reason,
            blocked: true,
          },
        });
        return;
      }

      res.json({
        blocked: false,
        telemetry: {
          uid: user.uid,
          lastIp: ip,
          deviceId,
          deviceLabel,
          accountsOnIp,
          accountsOnDevice,
          aiCallsUsed: store.sessions[user.uid].aiCallsUsed,
          trialAiLimit: TRIAL_LIMITS.maxAiCalls,
          isFlagged,
          flagReason,
          blocked: false,
        },
      });
    } catch (error) {
      const err = error as Error & { statusCode?: number };
      res.status(err.statusCode || 500).json({
        error: err.message || 'Không thể ghi nhận phiên bảo mật.',
      });
    }
  });

  // Quản trị viên xem danh sách IP, thiết bị & cảnh báo trùng tài khoản
  app.get('/api/admin/security-telemetry', async (req: Request, res: Response) => {
    try {
      const user = await verifyFirebaseRequest(req, { requireEmailVerified: true });
      const access = await fetchCallerAccessStatus(user);
      if (!access.isAdmin) {
        res.status(403).json({ error: 'Chỉ Quản trị viên mới được xem nhật ký IP và thiết bị.' });
        return;
      }

      const store = readTelemetryStore();
      const records = Object.values(store.sessions).map((s) => {
        const counts = countAccountsSharingTarget(store.sessions, s.lastIp, s.deviceId);
        return {
          uid: s.uid,
          lastIp: s.lastIp,
          ipsSeen: s.ipsSeen,
          deviceId: s.deviceId,
          deviceIdsSeen: s.deviceIdsSeen,
          deviceLabel: s.deviceLabel,
          accountsOnIp: counts.accountsOnIp,
          accountsOnDevice: counts.accountsOnDevice,
          aiCallsUsed: s.aiCallsUsed,
          isFlagged: counts.accountsOnIp >= 2 || counts.accountsOnDevice >= 2,
          flagReason: s.flaggedReason,
          blocked: Boolean(store.blockedIps[s.lastIp] || store.blockedDevices[s.deviceId]),
          updatedAt: s.lastSeenAt,
        };
      });

      res.json({
        records,
        blockedIps: Object.values(store.blockedIps),
        blockedDevices: Object.values(store.blockedDevices),
      });
    } catch (error) {
      const err = error as Error & { statusCode?: number };
      res.status(err.statusCode || 500).json({
        error: err.message || 'Không thể tải dữ liệu giám sát IP/thiết bị.',
      });
    }
  });

  // Quản trị viên chặn hoặc bỏ chặn IP / thiết bị
  app.post('/api/admin/block-target', async (req: Request, res: Response) => {
    try {
      const user = await verifyFirebaseRequest(req, { requireEmailVerified: true });
      const access = await fetchCallerAccessStatus(user);
      if (!access.isAdmin) {
        res.status(403).json({ error: 'Chỉ Quản trị viên mới có quyền chặn IP hoặc thiết bị.' });
        return;
      }

      const body = (req.body ?? {}) as Partial<{ type: 'ip' | 'device'; target: string; reason: string }>;
      const target = (body.target || '').trim().slice(0, 128);
      if (!target || (body.type !== 'ip' && body.type !== 'device')) {
        res.status(400).json({ error: 'Thông tin IP hoặc thiết bị cần chặn không hợp lệ.' });
        return;
      }

      const store = readTelemetryStore();
      const record: BlockedTargetRecord = {
        target,
        type: body.type,
        reason: (body.reason || 'Nghi ngờ tạo nhiều tài khoản để lách giới hạn dùng thử.')
          .trim()
          .slice(0, 240),
        blockedBy: user.email || user.uid,
        blockedAt: new Date().toISOString(),
      };

      if (body.type === 'ip') {
        store.blockedIps[target] = record;
      } else {
        store.blockedDevices[target] = record;
      }
      writeTelemetryStore(store);

      res.json({
        ok: true,
        blockedIps: Object.values(store.blockedIps),
        blockedDevices: Object.values(store.blockedDevices),
      });
    } catch (error) {
      const err = error as Error & { statusCode?: number };
      res.status(err.statusCode || 500).json({
        error: err.message || 'Không thể thực hiện chặn mục tiêu.',
      });
    }
  });

  app.post('/api/admin/unblock-target', async (req: Request, res: Response) => {
    try {
      const user = await verifyFirebaseRequest(req, { requireEmailVerified: true });
      const access = await fetchCallerAccessStatus(user);
      if (!access.isAdmin) {
        res.status(403).json({ error: 'Chỉ Quản trị viên mới có quyền bỏ chặn.' });
        return;
      }

      const body = (req.body ?? {}) as Partial<{ type: 'ip' | 'device'; target: string }>;
      const target = (body.target || '').trim().slice(0, 128);
      if (!target || (body.type !== 'ip' && body.type !== 'device')) {
        res.status(400).json({ error: 'Thông tin mục tiêu cần bỏ chặn không hợp lệ.' });
        return;
      }

      const store = readTelemetryStore();
      if (body.type === 'ip') {
        delete store.blockedIps[target];
      } else {
        delete store.blockedDevices[target];
      }
      writeTelemetryStore(store);

      res.json({
        ok: true,
        blockedIps: Object.values(store.blockedIps),
        blockedDevices: Object.values(store.blockedDevices),
      });
    } catch (error) {
      const err = error as Error & { statusCode?: number };
      res.status(err.statusCode || 500).json({
        error: err.message || 'Không thể bỏ chặn mục tiêu.',
      });
    }
  });

  // Giàn giáo gợi mở Socrates (không viết hộ bài văn)
  app.post('/api/ai/scaffold', async (req: Request, res: Response) => {
    try {
      const user = await verifyFirebaseRequest(req, { requireEmailVerified: true });
      const access = await fetchCallerAccessStatus(user);
      const quota = enforceAiQuotaAndTrack(req, user, access);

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

      const scaffold = await generateSocraticScaffold({
        topicPrompt,
        stanceGroup: parseStanceGroup(body.stanceGroup),
        nodes: Array.isArray(body.nodes) ? body.nodes : [],
        edges: Array.isArray(body.edges) ? body.edges : [],
        draftText: typeof body.draftText === 'string' ? body.draftText : '',
        studentQuestionOrGoal: body.studentQuestionOrGoal,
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

      res.json({ interaction, ...quota });
    } catch (error) {
      const err = error as Error & { statusCode?: number };
      res.status(err.statusCode || 500).json({
        error: err.message || 'Hiện không thể tạo câu hỏi gợi mở Socrates.',
      });
    }
  });

  // Chất vấn một nút cụ thể trên Bản đồ Lập luận
  app.post('/api/ai/probe-node', async (req: Request, res: Response) => {
    try {
      const user = await verifyFirebaseRequest(req, { requireEmailVerified: true });
      const access = await fetchCallerAccessStatus(user);
      const quota = enforceAiQuotaAndTrack(req, user, access);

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

      const probe = await probeArgumentNode({
        topicPrompt,
        targetNode,
        allNodes: Array.isArray(body.nodes) ? body.nodes : [targetNode],
        edges: Array.isArray(body.edges) ? body.edges : [],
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

      res.json({ probe, interaction, ...quota });
    } catch (error) {
      const err = error as Error & { statusCode?: number };
      res.status(err.statusCode || 500).json({
        error: err.message || 'Hiện không thể đặt câu hỏi chất vấn cho nút này.',
      });
    }
  });

  // Đánh giá sơ bộ bản thảo cho học sinh tự kiểm tra hoặc giáo viên xem trước
  app.post('/api/ai/evaluate-draft', async (req: Request, res: Response) => {
    try {
      const user = await verifyFirebaseRequest(req, { requireEmailVerified: true });
      const access = await fetchCallerAccessStatus(user);
      const quota = enforceAiQuotaAndTrack(req, user, access);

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

      const evaluation = await evaluateIndependentDraft({
        topicPrompt,
        stanceGroup: parseStanceGroup(body.stanceGroup),
        nodes: Array.isArray(body.nodes) ? body.nodes : [],
        draftText,
        revisionCount: Number(body.revisionCount) || 0,
        socraticCount: Number(body.socraticCount) || 0,
      });

      res.json({ evaluation, ...quota });
    } catch (error) {
      const err = error as Error & { statusCode?: number };
      res.status(err.statusCode || 500).json({
        error: err.message || 'Hiện không thể đánh giá bản nháp.',
      });
    }
  });

  // Trợ lý theo dõi từng bước: phát hiện tự mâu thuẫn, đặt nghi vấn luận điểm và chất vấn nguồn
  app.post('/api/ai/step-mentor', async (req: Request, res: Response) => {
    try {
      const user = await verifyFirebaseRequest(req, { requireEmailVerified: true });
      const access = await fetchCallerAccessStatus(user);
      const quota = enforceAiQuotaAndTrack(req, user, access);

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

      const analysis = await analyzeStudentStepAndCriticalCheck({
        topicTitle: typeof body.topicTitle === 'string' ? body.topicTitle : undefined,
        topicPrompt,
        stanceGroup: parseStanceGroup(body.stanceGroup),
        nodes: Array.isArray(body.nodes) ? body.nodes : [],
        edges: Array.isArray(body.edges) ? body.edges : [],
        draftText: typeof body.draftText === 'string' ? body.draftText : '',
        revisionCount: Number(body.revisionCount) || 0,
        recentAction: typeof body.recentAction === 'string' ? body.recentAction : undefined,
      });

      res.json({ analysis, ...quota });
    } catch (error) {
      const err = error as Error & { statusCode?: number };
      res.status(err.statusCode || 500).json({
        error: err.message || 'Trợ lý theo bước hiện chưa thể phân tích bài làm.',
      });
    }
  });

  // Gợi ý chủ đề nghị luận khi học sinh chưa biết viết gì
  app.post('/api/ai/suggest-topics', async (req: Request, res: Response) => {
    try {
      const user = await verifyFirebaseRequest(req, { requireEmailVerified: true });
      const access = await fetchCallerAccessStatus(user);
      const quota = enforceAiQuotaAndTrack(req, user, access);

      const body = (req.body ?? {}) as Partial<{
        interestOrArea: string;
        existingTopics: string[];
      }>;

      const topics = await suggestEssayTopics({
        interestOrArea: typeof body.interestOrArea === 'string' ? body.interestOrArea.slice(0, 200) : '',
        existingTopics: Array.isArray(body.existingTopics)
          ? body.existingTopics.map((t) => String(t).slice(0, 160)).slice(0, 12)
          : [],
      });

      res.json({ topics, ...quota });
    } catch (error) {
      const err = error as Error & { statusCode?: number };
      res.status(err.statusCode || 500).json({
        error: err.message || 'Hiện không thể gợi ý chủ đề nghị luận mới.',
      });
    }
  });

  // Gợi ý hướng triển khai ý tưởng trong lúc học sinh đang viết (không viết hộ bài)
  app.post('/api/ai/suggest-ideas', async (req: Request, res: Response) => {
    try {
      const user = await verifyFirebaseRequest(req, { requireEmailVerified: true });
      const access = await fetchCallerAccessStatus(user);
      const quota = enforceAiQuotaAndTrack(req, user, access);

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

      const suggestion = await suggestWritingIdeas({
        topicTitle: typeof body.topicTitle === 'string' ? body.topicTitle.slice(0, 160) : undefined,
        topicPrompt: topicPrompt.slice(0, 800),
        stanceGroup: parseStanceGroup(body.stanceGroup),
        nodes: Array.isArray(body.nodes) ? body.nodes : [],
        draftText: typeof body.draftText === 'string' ? body.draftText.slice(0, 12000) : '',
        stuckNote: typeof body.stuckNote === 'string' ? body.stuckNote.slice(0, 300) : undefined,
      });

      res.json({ suggestion, ...quota });
    } catch (error) {
      const err = error as Error & { statusCode?: number };
      res.status(err.statusCode || 500).json({
        error: err.message || 'Hiện không thể gợi mở ý tưởng viết bài.',
      });
    }
  });

  // Tạo Sơ đồ Câu hỏi Dẫn dắt (Big Question -> Sub-questions -> Next Big Question -> Kết luận)
  app.post('/api/ai/guided-mindmap', async (req: Request, res: Response) => {
    try {
      const user = await verifyFirebaseRequest(req, { requireEmailVerified: true });
      const access = await fetchCallerAccessStatus(user);
      const quota = enforceAiQuotaAndTrack(req, user, access);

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
        ? body.completedAnswers.slice(0, 4).map((item) => ({
            stageLabel: String(item.stageLabel || '').slice(0, 80),
            bigQuestion: String(item.bigQuestion || '').slice(0, 260),
            bigAnswer: String(item.bigAnswer || '').slice(0, 600),
          }))
        : [];

      const guidedMap = await generateGuidedQuestionMap({
        topicTitle: topicTitle.slice(0, 160),
        topicPrompt: (topicPrompt || topicTitle).slice(0, 800),
        stanceGroup: parseStanceGroup(body.stanceGroup),
        completedAnswers,
      });

      res.json({ guidedMap, ...quota });
    } catch (error) {
      const err = error as Error & { statusCode?: number };
      res.status(err.statusCode || 500).json({
        error: err.message || 'Hiện không thể tạo Sơ đồ Câu hỏi Dẫn dắt bằng AI.',
      });
    }
  });

  // Đặt câu hỏi kiểm chứng giả định khi học sinh bắt đầu viết Luận điểm trong Mindmap
  app.post('/api/ai/thesis-questions', async (req: Request, res: Response) => {
    try {
      const user = await verifyFirebaseRequest(req, { requireEmailVerified: true });
      const access = await fetchCallerAccessStatus(user);
      const quota = enforceAiQuotaAndTrack(req, user, access);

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

      const checks = await generateThesisQuestions({
        topicPrompt: topicPrompt.slice(0, 800),
        nodeType: safeNodeType,
        nodeTitle: nodeTitle.slice(0, 200),
        nodeReasoning: nodeReasoning.slice(0, 1200),
        warrantNote: typeof body.warrantNote === 'string' ? body.warrantNote.slice(0, 600) : undefined,
        existingQuestions: Array.isArray(body.existingQuestions)
          ? body.existingQuestions.map((q) => String(q).slice(0, 240)).slice(0, 6)
          : [],
      });

      res.json({ checks, ...quota });
    } catch (error) {
      const err = error as Error & { statusCode?: number };
      res.status(err.statusCode || 500).json({
        error: err.message || 'Hiện không thể tạo câu hỏi kiểm chứng giả định cho Luận điểm.',
      });
    }
  });

  // Chấm độ chính xác của giả định dựa trên câu trả lời của học sinh bên dưới câu hỏi
  app.post('/api/ai/rate-assumption', async (req: Request, res: Response) => {
    try {
      const user = await verifyFirebaseRequest(req, { requireEmailVerified: true });
      const access = await fetchCallerAccessStatus(user);
      const quota = enforceAiQuotaAndTrack(req, user, access);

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

      const rating = await rateStudentAssumptionAnswer({
        topicPrompt: topicPrompt.slice(0, 800),
        nodeTitle: (body.nodeTitle || '').trim().slice(0, 200),
        nodeReasoning: (body.nodeReasoning || '').trim().slice(0, 1200),
        targetAssumption: (body.targetAssumption || '').trim().slice(0, 400),
        question: question.slice(0, 400),
        studentAnswer: studentAnswer.slice(0, 1500),
      });

      res.json({ rating, ...quota });
    } catch (error) {
      const err = error as Error & { statusCode?: number };
      res.status(err.statusCode || 500).json({
        error: err.message || 'Hiện không thể chấm độ chính xác của giả định.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.resolve(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`IdeaFlow server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start IdeaFlow server:', err);
  process.exit(1);
});
