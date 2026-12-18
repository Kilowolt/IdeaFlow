/**
 * Firebase Cloud Functions (Gen 2) Security Monitor for IdeaFlow
 *
 * Production deployment notes:
 * - Requires a Blaze (pay-as-you-go) user-owned Firebase project (`firebase deploy --only functions`).
 * - Uses Firestore `runTransaction` + `FieldValue.increment(1)` for distributed, concurrency-safe
 *   rate-limiting and login velocity counters across all Cloud Function instances.
 * - Writes exclusively to server-only collections locked down in `firestore.rules`:
 *   `/securityCounters`, `/securityRiskProfiles`, `/securityEvents`, and `/securityTelemetry`.
 * - Never stores passwords, OAuth access tokens, refresh tokens, or Firebase ID tokens.
 */
import crypto from 'crypto';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';
import { onRequest } from 'firebase-functions/v2/https';

const PROJECT_ID = process.env.GCLOUD_PROJECT || 'future-robot-wv0ns';
const DATABASE_ID =
  process.env.FIRESTORE_DATABASE_ID ||
  'ai-studio-ideaflow-68a6cab3-3532-4f61-9cd8-db4b857781d6';
const BOOTSTRAPPED_ADMIN_EMAIL = 'tiktakgroup.168168@gmail.com';

const adminApp = getApps().length > 0 ? getApp() : initializeApp({ projectId: PROJECT_ID });
const db =
  DATABASE_ID && DATABASE_ID !== '(default)'
    ? getFirestore(adminApp, DATABASE_ID)
    : getFirestore(adminApp);
const adminAuth = getAuth(adminApp);

export interface CloudSecurityThresholds {
  windowSeconds: number;
  maxUniqueAccountsPerDeviceWindow: number;
  maxUniqueAccountsPerIpWindow: number;
  maxAuthAttemptsPerDeviceWindow: number;
  maxFailedAttemptsPerActorWindow: number;
  rateLimitMaxRequestsPerMinute: number;
  stepUpRiskThreshold: number;
}

const DEFAULT_THRESHOLDS: CloudSecurityThresholds = {
  windowSeconds: Number(process.env.SECURITY_WINDOW_SECONDS) || 300,
  maxUniqueAccountsPerDeviceWindow: Number(process.env.SECURITY_MAX_ACCOUNTS_PER_DEVICE) || 3,
  maxUniqueAccountsPerIpWindow: Number(process.env.SECURITY_MAX_ACCOUNTS_PER_IP) || 5,
  maxAuthAttemptsPerDeviceWindow: Number(process.env.SECURITY_MAX_ATTEMPTS_PER_DEVICE) || 12,
  maxFailedAttemptsPerActorWindow: Number(process.env.SECURITY_MAX_FAILED_ATTEMPTS) || 5,
  rateLimitMaxRequestsPerMinute: Number(process.env.SECURITY_RATE_LIMIT_PER_MIN) || 30,
  stepUpRiskThreshold: Number(process.env.SECURITY_STEP_UP_THRESHOLD) || 60,
};

function hashShort(input: string): string {
  return crypto.createHash('sha256').update(input.trim().toLowerCase()).digest('hex').slice(0, 20);
}

function maskEmail(email?: string): string {
  const clean = (email || '').trim().toLowerCase();
  const [local, domain] = clean.split('@');
  if (!local || !domain) return 'unknown';
  return `${local.slice(0, 2)}***@${domain}`;
}

function classifyRisk(score: number): 'low' | 'medium' | 'high' | 'critical' {
  if (score >= 80) return 'critical';
  if (score >= 60) return 'high';
  if (score >= 30) return 'medium';
  return 'low';
}

function extractBearer(authHeader: string | undefined): string | null {
  const match = (authHeader || '').match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

async function verifyAdminCaller(authHeader: string | undefined): Promise<{
  uid: string;
  email: string;
} | null> {
  const token = extractBearer(authHeader);
  if (!token) return null;
  const decoded = await adminAuth.verifyIdToken(token, true);
  if (!decoded.email_verified) return null;
  if (decoded.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    return { uid: decoded.uid, email: decoded.email };
  }
  const adminDoc = await db.collection('admins').doc(decoded.uid).get();
  if (!adminDoc.exists) return null;
  return { uid: decoded.uid, email: decoded.email || '' };
}

/**
 * Atomic, concurrency-safe authentication security check via Firestore Transactions.
 * Tracks per-device, per-IP, and per-account sliding-window buckets and writes
 * server-only risk profiles and security event logs.
 */
export const evaluateAuthSession = onRequest({ cors: false }, async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const token = extractBearer(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: 'Missing Firebase ID token' });
      return;
    }

    const decoded = await adminAuth.verifyIdToken(token, true);
    const uid = decoded.uid;
    const email = decoded.email || '';
    const ip = String(req.headers['x-forwarded-for'] || req.ip || 'unknown')
      .split(',')[0]
      .trim()
      .slice(0, 64);
    const deviceId = String(req.body?.deviceId || req.headers['x-device-id'] || '')
      .trim()
      .replace(/[^a-zA-Z0-9_\-]/g, '')
      .slice(0, 128) || `srv-${hashShort(ip)}`;

    const nowMs = Date.now();
    const minuteSlot = Math.floor(nowMs / 60_000);
    const windowSlot = Math.floor(nowMs / (DEFAULT_THRESHOLDS.windowSeconds * 1000));

    const devBucketRef = db
      .collection('securityCounters')
      .doc(`dev_${hashShort(deviceId)}_${windowSlot}`);
    const ipBucketRef = db
      .collection('securityCounters')
      .doc(`ip_${hashShort(ip)}_${windowSlot}`);
    const rateBucketRef = db
      .collection('securityCounters')
      .doc(`rl_${hashShort(deviceId)}_${minuteSlot}`);
    const riskProfileRef = db.collection('securityRiskProfiles').doc(uid);

    const txResult = await db.runTransaction(async (tx) => {
      const [devSnap, ipSnap, rateSnap, profileSnap] = await Promise.all([
        tx.get(devBucketRef),
        tx.get(ipBucketRef),
        tx.get(rateBucketRef),
        tx.get(riskProfileRef),
      ]);

      const currentRate = Number(rateSnap.data()?.count || 0) + 1;
      tx.set(
        rateBucketRef,
        {
          count: FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp(),
          expiresAt: Timestamp.fromMillis(nowMs + 120_000),
        },
        { merge: true }
      );

      if (currentRate > DEFAULT_THRESHOLDS.rateLimitMaxRequestsPerMinute) {
        return {
          rateLimited: true,
          riskScore: 72,
          riskLevel: 'high' as const,
          requiresAdditionalVerification: false,
          uniqueAccountsOnDevice: 0,
          uniqueAccountsOnIp: 0,
          deviceAttempts: currentRate,
          signals: ['RATE_LIMIT_EXCEEDED'],
        };
      }

      const accountHash = hashShort(uid);
      const devAccounts = new Set<string>(Array.isArray(devSnap.data()?.accounts) ? devSnap.data()?.accounts : []);
      devAccounts.add(accountHash);
      const devAttempts = Number(devSnap.data()?.attempts || 0) + 1;

      const ipAccounts = new Set<string>(Array.isArray(ipSnap.data()?.accounts) ? ipSnap.data()?.accounts : []);
      ipAccounts.add(accountHash);

      tx.set(
        devBucketRef,
        {
          attempts: FieldValue.increment(1),
          accounts: Array.from(devAccounts).slice(0, 50),
          updatedAt: FieldValue.serverTimestamp(),
          expiresAt: Timestamp.fromMillis(nowMs + DEFAULT_THRESHOLDS.windowSeconds * 2000),
        },
        { merge: true }
      );

      tx.set(
        ipBucketRef,
        {
          attempts: FieldValue.increment(1),
          accounts: Array.from(ipAccounts).slice(0, 100),
          updatedAt: FieldValue.serverTimestamp(),
          expiresAt: Timestamp.fromMillis(nowMs + DEFAULT_THRESHOLDS.windowSeconds * 2000),
        },
        { merge: true }
      );

      let riskScore = 0;
      const signals: string[] = [];

      if (devAccounts.size >= DEFAULT_THRESHOLDS.maxUniqueAccountsPerDeviceWindow) {
        riskScore += Math.min(48, 35 + (devAccounts.size - DEFAULT_THRESHOLDS.maxUniqueAccountsPerDeviceWindow) * 6);
        signals.push('DEVICE_CROSS_ACCOUNT_BURST');
      }
      // IP alone is weighted softly so shared campus/school networks never trigger permanent locks
      if (ipAccounts.size >= DEFAULT_THRESHOLDS.maxUniqueAccountsPerIpWindow) {
        riskScore += Math.min(22, 14 + (ipAccounts.size - DEFAULT_THRESHOLDS.maxUniqueAccountsPerIpWindow) * 3);
        signals.push('IP_CROSS_ACCOUNT_BURST');
      }
      if (devAttempts >= DEFAULT_THRESHOLDS.maxAuthAttemptsPerDeviceWindow) {
        riskScore += 24;
        signals.push('HIGH_LOGIN_VELOCITY');
      }

      const knownDevices: string[] = Array.isArray(profileSnap.data()?.knownDevices)
        ? profileSnap.data()?.knownDevices
        : [];
      if (knownDevices.length > 0 && !knownDevices.includes(deviceId)) {
        riskScore += 14;
        signals.push('NEW_DEVICE_SIGNAL');
      }

      riskScore = Math.min(100, riskScore);
      const riskLevel = classifyRisk(riskScore);
      const requiresAdditionalVerification = riskScore >= DEFAULT_THRESHOLDS.stepUpRiskThreshold;

      tx.set(
        riskProfileRef,
        {
          uid,
          riskScore,
          riskLevel,
          signals,
          requiresAdditionalVerification,
          knownDevices: Array.from(new Set([...knownDevices, deviceId])).slice(-10),
          lastIp: ip,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      return {
        rateLimited: false,
        riskScore,
        riskLevel,
        requiresAdditionalVerification,
        uniqueAccountsOnDevice: devAccounts.size,
        uniqueAccountsOnIp: ipAccounts.size,
        deviceAttempts: devAttempts,
        signals,
      };
    });

    // Write sanitized immutable security audit log (NEVER stores passwords or tokens)
    await db.collection('securityEvents').add({
      timestamp: FieldValue.serverTimestamp(),
      eventType: txResult.rateLimited
        ? 'auth_rate_limit_exceeded'
        : txResult.requiresAdditionalVerification
          ? 'step_up_verification_required'
          : 'auth_session_verified',
      category: txResult.rateLimited
        ? 'rate_limit'
        : txResult.requiresAdditionalVerification
          ? 'step_up_challenge'
          : txResult.signals.includes('DEVICE_CROSS_ACCOUNT_BURST')
            ? 'cross_account_alert'
            : 'auth_success',
      riskScore: txResult.riskScore,
      riskLevel: txResult.riskLevel,
      uid,
      accountHint: maskEmail(email),
      ip,
      deviceId,
      signals: txResult.signals,
      outcome: txResult.rateLimited
        ? 'throttled'
        : txResult.requiresAdditionalVerification
          ? 'challenged'
          : 'allowed',
    });

    if (txResult.rateLimited) {
      res.status(429).json({
        rateLimited: true,
        error: 'Authentication rate limit exceeded. Please wait before retrying.',
      });
      return;
    }

    res.json({
      ok: true,
      riskScore: txResult.riskScore,
      riskLevel: txResult.riskLevel,
      requiresAdditionalVerification: txResult.requiresAdditionalVerification,
      signals: txResult.signals,
    });
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Unauthorized request',
    });
  }
});

/**
 * Admin-only endpoint to read aggregated security logs from Cloud Firestore.
 */
export const getAdminSecurityEvents = onRequest({ cors: false }, async (req, res) => {
  try {
    const admin = await verifyAdminCaller(req.headers.authorization);
    if (!admin) {
      await db.collection('securityEvents').add({
        timestamp: FieldValue.serverTimestamp(),
        eventType: 'unauthorized_admin_cloud_function',
        category: 'unauthorized_access',
        riskScore: 78,
        riskLevel: 'high',
        ip: String(req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim(),
        outcome: 'denied',
      });
      res.status(403).json({ error: 'Administrator privileges required.' });
      return;
    }

    const snap = await db
      .collection('securityEvents')
      .orderBy('timestamp', 'desc')
      .limit(100)
      .get();

    const events = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    res.json({ events });
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Unauthorized',
    });
  }
});
