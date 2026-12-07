import { deleteApp, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  sendEmailVerification,
  signOut as signOutSecondary,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { OperationType, db, handleFirestoreError } from '../firebase.ts';
import type {
  AdminPermission,
  ArgumentEdge,
  ArgumentNode,
  ClassEnrollment,
  ClassGroup,
  DraftRevision,
  EducatorComment,
  EssayProject,
  GuidedQuestionMap,
  ProjectStatus,
  ResearchSummary,
  ResearchTrialRecord,
  RubricEvaluation,
  SecurityTelemetryRecord,
  SocraticInteraction,
  StanceGroup,
  UserProfile,
} from '../types.ts';
import { DAILY_WRITING_LIMITS, TRIAL_LIMITS } from '../types.ts';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'tiktakgroup.168168@gmail.com';

export function countParagraphs(text: string): number {
  return text
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter(Boolean).length;
}

export function getTodayDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getEffectiveDailyParagraphs(
  profile: Pick<UserProfile, 'dailyParagraphDate' | 'dailyParagraphCount'> | null | undefined,
  todayKey = getTodayDateKey()
): number {
  if (!profile) return 0;
  if (profile.dailyParagraphDate !== todayKey) return 0;
  return Math.max(
    0,
    Math.min(DAILY_WRITING_LIMITS.hardParagraphLimit, Number(profile.dailyParagraphCount) || 0)
  );
}

function toIsoString(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function stripUndefined<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (input && typeof input === 'object' && !(input instanceof Timestamp)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return input;
}

function clampString(val: string | undefined, max: number, fallback = ''): string {
  const s = (val ?? fallback).trim();
  return s.slice(0, max);
}

const inFlightProfileEnsures = new Map<string, Promise<UserProfile>>();
const pendingRegistrationNames = new Map<string, string>();

export function setPendingRegistrationName(email: string, displayName: string): void {
  const key = email.trim().toLowerCase();
  const cleanName = displayName.trim().slice(0, 80);
  if (key && cleanName) {
    pendingRegistrationNames.set(key, cleanName);
  }
}

export function clearPendingRegistrationName(email: string): void {
  const key = email.trim().toLowerCase();
  if (key) {
    pendingRegistrationNames.delete(key);
  }
}

export function isBootstrappedAdmin(user: User | null): boolean {
  return Boolean(
    user &&
      user.emailVerified &&
      user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  );
}

export function ensureUserProfile(
  user: User,
  displayNameOverride?: string
): Promise<UserProfile> {
  const existingTask = inFlightProfileEnsures.get(user.uid);
  if (existingTask) {
    return existingTask;
  }

  const task = (async (): Promise<UserProfile> => {
    const path = `users/${user.uid}`;
    const ref = doc(db, 'users', user.uid);
    try {
      const snap = await getDoc(ref);
      const adminBootstrap = isBootstrappedAdmin(user);

      if (snap.exists()) {
        const data = snap.data() as Record<string, unknown>;
        if (adminBootstrap && (data.role !== 'admin' || data.approvalStatus !== 'approved')) {
          await updateDoc(ref, {
            role: 'admin',
            approvalStatus: 'approved',
            approvedBy: user.uid,
            approvedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        return mapUserProfile(user.uid, data, adminBootstrap);
      }

      const email = clampString(user.email || `${user.uid}@student.ideaflow`, 160);
      const pendingName = pendingRegistrationNames.get(email.toLowerCase());
      const displayName = clampString(
        displayNameOverride || pendingName || user.displayName || email.split('@')[0],
        80,
        'Học sinh IdeaFlow'
      );

      const basePayload: Record<string, unknown> = {
        uid: user.uid,
        displayName,
        email,
        role: adminBootstrap ? 'admin' : 'student',
        approvalStatus: adminBootstrap ? 'approved' : 'pending',
        cohortGroup: 'treatment',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (adminBootstrap) {
        basePayload.approvedBy = user.uid;
        basePayload.approvedAt = serverTimestamp();
      }

      await setDoc(ref, basePayload);
      return {
        uid: user.uid,
        displayName,
        email,
        role: adminBootstrap ? 'admin' : 'student',
        approvalStatus: adminBootstrap ? 'approved' : 'pending',
        cohortGroup: 'treatment',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  })().finally(() => {
    inFlightProfileEnsures.delete(user.uid);
  });

  inFlightProfileEnsures.set(user.uid, task);
  return task;
}

function mapUserProfile(
  uid: string,
  data: Record<string, unknown>,
  forceAdmin = false
): UserProfile {
  return {
    uid,
    displayName: String(data.displayName || 'Người dùng IdeaFlow'),
    email: String(data.email || ''),
    role:
      forceAdmin || data.role === 'admin'
        ? 'admin'
        : data.role === 'teacher'
          ? 'teacher'
          : 'student',
    adminPermission:
      data.adminPermission === 'student'
        ? 'student'
        : data.adminPermission === 'teacher'
          ? 'teacher'
          : undefined,
    approvalStatus:
      forceAdmin || data.approvalStatus === 'approved'
        ? 'approved'
        : data.approvalStatus === 'rejected'
          ? 'rejected'
          : 'pending',
    cohortGroup: data.cohortGroup === 'control' ? 'control' : 'treatment',
    rejectionReason: typeof data.rejectionReason === 'string' ? data.rejectionReason : undefined,
    approvedBy: typeof data.approvedBy === 'string' ? data.approvedBy : undefined,
    dailyParagraphDate:
      typeof data.dailyParagraphDate === 'string' ? data.dailyParagraphDate : undefined,
    dailyParagraphCount:
      typeof data.dailyParagraphCount === 'number' ? data.dailyParagraphCount : undefined,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
    approvedAt: data.approvedAt ? toIsoString(data.approvedAt) : undefined,
  };
}

export function subscribeUserProfile(
  uid: string,
  forceAdmin: boolean,
  onData: (profile: UserProfile | null) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapUserProfile(snap.id, snap.data() as Record<string, unknown>, forceAdmin));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeAdminGrant(
  uid: string,
  onData: (isGrantedAdmin: boolean) => void
): () => void {
  return onSnapshot(
    doc(db, 'admins', uid),
    (snap) => {
      onData(snap.exists());
    },
    () => {
      onData(false);
    }
  );
}

export function subscribeTeacherGrant(
  uid: string,
  onData: (isGrantedTeacher: boolean) => void
): () => void {
  return onSnapshot(
    doc(db, 'teachers', uid),
    (snap) => {
      onData(snap.exists());
    },
    () => {
      onData(false);
    }
  );
}

export function subscribeAllUsers(
  onData: (users: UserProfile[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'users';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => mapUserProfile(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function approveStudentAccount(
  adminUid: string,
  studentUid: string,
  cohortGroup?: 'treatment' | 'control'
): Promise<void> {
  const path = `users/${studentUid}`;
  try {
    const payload: Record<string, unknown> = {
      approvalStatus: 'approved',
      approvedBy: adminUid.slice(0, 128),
      approvedAt: serverTimestamp(),
      rejectionReason: deleteField(),
      updatedAt: serverTimestamp(),
    };
    if (cohortGroup) {
      payload.cohortGroup = cohortGroup;
    }
    await updateDoc(doc(db, 'users', studentUid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function rejectStudentAccount(
  adminUid: string,
  studentUid: string,
  reason: string,
  alsoRevokeAdmin = false,
  alsoRevokeTeacher = false
): Promise<void> {
  const path = `users/${studentUid}`;
  try {
    const reasonText = clampString(
      reason,
      300,
      'Tài khoản chưa được phê duyệt hoặc đã bị thu hồi quyền truy cập. Vui lòng liên hệ quản trị viên.'
    );
    if (alsoRevokeAdmin || alsoRevokeTeacher) {
      const batch = writeBatch(db);
      if (alsoRevokeAdmin) {
        batch.delete(doc(db, 'admins', studentUid));
      }
      if (alsoRevokeTeacher) {
        batch.delete(doc(db, 'teachers', studentUid));
      }
      batch.update(doc(db, 'users', studentUid), {
        role: 'student',
        adminPermission: deleteField(),
        approvalStatus: 'rejected',
        rejectionReason: reasonText,
        approvedBy: adminUid.slice(0, 128),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return;
    }
    await updateDoc(doc(db, 'users', studentUid), {
      role: 'student',
      adminPermission: deleteField(),
      approvalStatus: 'rejected',
      rejectionReason: reasonText,
      approvedBy: adminUid.slice(0, 128),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resetStudentToPending(studentUid: string): Promise<void> {
  const path = `users/${studentUid}`;
  try {
    await updateDoc(doc(db, 'users', studentUid), {
      role: 'student',
      approvalStatus: 'pending',
      rejectionReason: deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateStudentCohort(
  studentUid: string,
  cohortGroup: 'treatment' | 'control'
): Promise<void> {
  const path = `users/${studentUid}`;
  try {
    await updateDoc(doc(db, 'users', studentUid), {
      cohortGroup,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setAdminPermission(
  adminUid: string,
  targetUser: UserProfile,
  permission: AdminPermission
): Promise<void> {
  const path = `users/${targetUser.uid}`;
  try {
    const batch = writeBatch(db);
    if (permission === 'teacher') {
      batch.set(doc(db, 'teachers', targetUser.uid), {
        uid: targetUser.uid,
        email: clampString(targetUser.email, 160),
        grantedBy: adminUid.slice(0, 128),
        createdAt: serverTimestamp(),
      });
    } else {
      batch.delete(doc(db, 'teachers', targetUser.uid));
    }
    batch.update(doc(db, 'users', targetUser.uid), {
      adminPermission: permission,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function grantAdminRole(
  adminUid: string,
  targetUser: UserProfile,
  adminPermission: AdminPermission = 'teacher'
): Promise<void> {
  const path = `admins/${targetUser.uid}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'admins', targetUser.uid), {
      uid: targetUser.uid,
      email: clampString(targetUser.email, 160),
      grantedBy: adminUid.slice(0, 128),
      createdAt: serverTimestamp(),
    });
    if (adminPermission === 'teacher') {
      batch.set(doc(db, 'teachers', targetUser.uid), {
        uid: targetUser.uid,
        email: clampString(targetUser.email, 160),
        grantedBy: adminUid.slice(0, 128),
        createdAt: serverTimestamp(),
      });
    } else {
      batch.delete(doc(db, 'teachers', targetUser.uid));
    }
    batch.update(doc(db, 'users', targetUser.uid), {
      role: 'admin',
      adminPermission,
      approvalStatus: 'approved',
      approvedBy: adminUid.slice(0, 128),
      approvedAt: serverTimestamp(),
      rejectionReason: deleteField(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function revokeAdminRole(targetUid: string): Promise<void> {
  const path = `admins/${targetUid}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'admins', targetUid));
    batch.delete(doc(db, 'teachers', targetUid));
    batch.update(doc(db, 'users', targetUid), {
      role: 'student',
      adminPermission: deleteField(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function grantTeacherRole(
  adminUid: string,
  targetUser: UserProfile
): Promise<void> {
  const path = `teachers/${targetUser.uid}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'teachers', targetUser.uid), {
      uid: targetUser.uid,
      email: clampString(targetUser.email, 160),
      grantedBy: adminUid.slice(0, 128),
      createdAt: serverTimestamp(),
    });
    batch.delete(doc(db, 'admins', targetUser.uid));
    batch.update(doc(db, 'users', targetUser.uid), {
      role: 'teacher',
      adminPermission: deleteField(),
      approvalStatus: 'approved',
      approvedBy: adminUid.slice(0, 128),
      approvedAt: serverTimestamp(),
      rejectionReason: deleteField(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function revokeTeacherRole(targetUid: string): Promise<void> {
  const path = `teachers/${targetUid}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'teachers', targetUid));
    batch.update(doc(db, 'users', targetUid), {
      role: 'student',
      adminPermission: deleteField(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createAdminAccountViaSecondaryApp(
  currentAdminUid: string,
  payload: {
    displayName: string;
    email: string;
    password: string;
    role?: 'admin' | 'teacher';
    adminPermission?: AdminPermission;
  }
): Promise<UserProfile> {
  const targetRole = payload.role === 'teacher' ? 'teacher' : 'admin';
  const targetAdminPermission: AdminPermission | undefined =
    targetRole === 'admin'
      ? payload.adminPermission === 'student'
        ? 'student'
        : 'teacher'
      : undefined;
  const secondaryApp = initializeApp(
    firebaseConfig,
    `ideaflow-staff-creator-${Date.now()}`
  );
  const secondaryAuth = getAuth(secondaryApp);
  const trimmedName = clampString(
    payload.displayName,
    80,
    targetRole === 'teacher' ? 'Giáo viên IdeaFlow' : 'Quản trị viên IdeaFlow'
  );
  const trimmedEmail = clampString(payload.email, 160);

  try {
    const cred = await createUserWithEmailAndPassword(
      secondaryAuth,
      trimmedEmail,
      payload.password
    );
    await updateProfile(cred.user, { displayName: trimmedName });
    try {
      await sendEmailVerification(cred.user);
    } catch {
      // Verification mail delivery shouldn't abort staff record creation
    }

    const newUid = cred.user.uid;
    await signOutSecondary(secondaryAuth);

    const batch = writeBatch(db);
    const grantCollection = targetRole === 'teacher' ? 'teachers' : 'admins';
    batch.set(doc(db, grantCollection, newUid), {
      uid: newUid,
      email: trimmedEmail,
      grantedBy: currentAdminUid.slice(0, 128),
      createdAt: serverTimestamp(),
    });
    if (targetRole === 'admin' && targetAdminPermission === 'teacher') {
      batch.set(doc(db, 'teachers', newUid), {
        uid: newUid,
        email: trimmedEmail,
        grantedBy: currentAdminUid.slice(0, 128),
        createdAt: serverTimestamp(),
      });
    }
    const userDocPayload: Record<string, unknown> = {
      uid: newUid,
      displayName: trimmedName,
      email: trimmedEmail,
      role: targetRole,
      approvalStatus: 'approved',
      cohortGroup: 'treatment',
      approvedBy: currentAdminUid.slice(0, 128),
      approvedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (targetAdminPermission) {
      userDocPayload.adminPermission = targetAdminPermission;
    }
    batch.set(doc(db, 'users', newUid), userDocPayload);
    await batch.commit();

    return {
      uid: newUid,
      displayName: trimmedName,
      email: trimmedEmail,
      role: targetRole,
      adminPermission: targetAdminPermission,
      approvalStatus: 'approved',
      cohortGroup: 'treatment',
      approvedBy: currentAdminUid,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      approvedAt: new Date().toISOString(),
    };
  } finally {
    await deleteApp(secondaryApp).catch(() => {});
  }
}

export async function syncSecurityTelemetryToFirestore(
  uid: string,
  telemetry: SecurityTelemetryRecord
): Promise<void> {
  const path = `securityTelemetry/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      uid,
      lastIp: clampString(telemetry.lastIp, 64, 'unknown'),
      deviceId: clampString(telemetry.deviceId, 128, 'unknown'),
      deviceLabel: clampString(telemetry.deviceLabel, 120, 'Thiết bị web'),
      accountsOnIp: Math.max(1, Math.min(1000, Number(telemetry.accountsOnIp) || 1)),
      accountsOnDevice: Math.max(1, Math.min(1000, Number(telemetry.accountsOnDevice) || 1)),
      isFlagged: Boolean(telemetry.isFlagged),
      updatedAt: serverTimestamp(),
    };
    if (telemetry.flagReason) {
      payload.flagReason = clampString(telemetry.flagReason, 300);
    }
    await setDoc(doc(db, 'securityTelemetry', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeAllSecurityTelemetry(
  onData: (records: SecurityTelemetryRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'securityTelemetry';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const records: SecurityTelemetryRecord[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          uid: String(data.uid || d.id),
          lastIp: String(data.lastIp || 'unknown'),
          deviceId: String(data.deviceId || 'unknown'),
          deviceLabel: String(data.deviceLabel || 'Thiết bị web'),
          accountsOnIp: Number(data.accountsOnIp) || 1,
          accountsOnDevice: Number(data.accountsOnDevice) || 1,
          isFlagged: Boolean(data.isFlagged),
          flagReason: typeof data.flagReason === 'string' ? data.flagReason : undefined,
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      onData(records);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

function mapEssayDoc(id: string, data: Record<string, unknown>): EssayProject {
  return {
    id,
    ownerId: String(data.ownerId || ''),
    studentName: String(data.studentName || 'Học sinh IdeaFlow'),
    studentId: String(data.studentId || 'HS-001'),
    cohortGroup: data.cohortGroup === 'control' ? 'control' : 'treatment',
    stanceGroup:
      data.stanceGroup === 'agree' ||
      data.stanceGroup === 'disagree' ||
      data.stanceGroup === 'neutral'
        ? data.stanceGroup
        : undefined,
    topicTitle: String(data.topicTitle || ''),
    topicPrompt: String(data.topicPrompt || ''),
    topicCategory: String(data.topicCategory || 'Chính sách Xã hội'),
    status: (data.status as ProjectStatus) || 'in_progress',
    nodes: Array.isArray(data.nodes) ? (data.nodes as ArgumentNode[]) : [],
    edges: Array.isArray(data.edges) ? (data.edges as ArgumentEdge[]) : [],
    guidedMap:
      data.guidedMap && typeof data.guidedMap === 'object'
        ? (data.guidedMap as GuidedQuestionMap)
        : undefined,
    draftText: String(data.draftText || ''),
    revisions: Array.isArray(data.revisions) ? (data.revisions as DraftRevision[]) : [],
    socraticHistory: Array.isArray(data.socraticHistory)
      ? (data.socraticHistory as SocraticInteraction[])
      : [],
    educatorComments: Array.isArray(data.educatorComments)
      ? (data.educatorComments as EducatorComment[])
      : [],
    rubric: data.rubric ? (data.rubric as RubricEvaluation) : undefined,
    preTestScore: typeof data.preTestScore === 'number' ? data.preTestScore : 64,
    postTestScore: typeof data.postTestScore === 'number' ? data.postTestScore : undefined,
    independentRevisionCount:
      typeof data.independentRevisionCount === 'number' ? data.independentRevisionCount : 0,
    submittedAt: data.submittedAt ? toIsoString(data.submittedAt) : undefined,
    submissionNote: typeof data.submissionNote === 'string' ? data.submissionNote : undefined,
    classGroupId: typeof data.classGroupId === 'string' ? data.classGroupId : undefined,
    classGroupName: typeof data.classGroupName === 'string' ? data.classGroupName : undefined,
    targetTeacherId: typeof data.targetTeacherId === 'string' ? data.targetTeacherId : undefined,
    targetTeacherName: typeof data.targetTeacherName === 'string' ? data.targetTeacherName : undefined,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export function subscribeStudentEssays(
  ownerId: string,
  onData: (essays: EssayProject[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'essays';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const essays = snapshot.docs
        .map((d) => mapEssayDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(essays);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

/**
 * Privacy-Preserving Admin Subscription:
 * Admins can ONLY list essays that students explicitly submitted
 * (`status in ['ready_for_review', 'completed']`). Unsubmitted drafts remain
 * strictly private to the student and are rejected by Firestore Security Rules.
 */
export function subscribeSubmittedEssays(
  onData: (essays: EssayProject[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'essays';
  const q = query(collection(db, path), where('status', 'in', ['ready_for_review', 'completed']));
  return onSnapshot(
    q,
    (snapshot) => {
      const essays = snapshot.docs
        .map((d) => mapEssayDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => {
          const timeA = a.submittedAt || a.updatedAt;
          const timeB = b.submittedAt || b.updatedAt;
          return timeB.localeCompare(timeA);
        });
      onData(essays);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

/**
 * Class-Isolated Teacher Subscription:
 * Teachers ONLY receive essays explicitly submitted to their own Class Groups
 * (`targetTeacherId == teacherUid`). Unsubmitted drafts never carry `targetTeacherId`
 * (enforced by Firestore Security Rules) and other teachers' submissions are completely isolated.
 */
export function subscribeTeacherSubmittedEssays(
  teacherUid: string,
  onData: (essays: EssayProject[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'essays';
  const q = query(collection(db, path), where('targetTeacherId', '==', teacherUid));
  return onSnapshot(
    q,
    (snapshot) => {
      const essays = snapshot.docs
        .map((d) => mapEssayDoc(d.id, d.data() as Record<string, unknown>))
        .filter((e) => e.status === 'ready_for_review' || e.status === 'completed')
        .sort((a, b) => {
          const timeA = a.submittedAt || a.updatedAt;
          const timeB = b.submittedAt || b.updatedAt;
          return timeB.localeCompare(timeA);
        });
      onData(essays);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function submitEssayForTeacherReview(
  essayId: string,
  payload: {
    stanceGroup: StanceGroup;
    classGroupId: string;
    classGroupName: string;
    targetTeacherId: string;
    targetTeacherName: string;
    submissionNote?: string;
  }
): Promise<void> {
  const path = `essays/${essayId}`;
  if (
    payload.stanceGroup !== 'agree' &&
    payload.stanceGroup !== 'disagree' &&
    payload.stanceGroup !== 'neutral'
  ) {
    throw new Error('Em cần chọn đúng 1 Nhóm Quan Điểm (Đồng tình, Phản đối hoặc Trung lập) trước khi nộp bài.');
  }
  const classGroupId = normalizeClassCode(payload.classGroupId);
  if (classGroupId.length < 4) {
    throw new Error('Mã Nhóm Lớp không hợp lệ. Vui lòng chọn một Nhóm Lớp đã tham gia.');
  }
  const trimmedNote = payload.submissionNote ? payload.submissionNote.trim().slice(0, 500) : '';
  const patch: Record<string, unknown> = {
    status: 'ready_for_review',
    stanceGroup: payload.stanceGroup,
    submittedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    classGroupId,
    classGroupName: clampString(payload.classGroupName, 100, classGroupId),
    targetTeacherId: clampString(payload.targetTeacherId, 128),
    targetTeacherName: clampString(payload.targetTeacherName, 80, 'Giáo viên IdeaFlow'),
    submissionNote: trimmedNote ? trimmedNote : deleteField(),
  };

  try {
    await updateDoc(doc(db, 'essays', essayId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function withdrawEssaySubmission(essayId: string): Promise<void> {
  const path = `essays/${essayId}`;
  try {
    await updateDoc(doc(db, 'essays', essayId), {
      status: 'in_progress',
      submittedAt: deleteField(),
      submissionNote: deleteField(),
      classGroupId: deleteField(),
      classGroupName: deleteField(),
      targetTeacherId: deleteField(),
      targetTeacherName: deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function normalizeClassCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 32);
}

export function generateClassJoinCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (let i = 0; i < bytes.length; i += 1) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `CLS-${suffix}`;
}

function mapClassGroupDoc(id: string, data: Record<string, unknown>): ClassGroup {
  return {
    id,
    name: String(data.name || id),
    description: typeof data.description === 'string' ? data.description : undefined,
    joinCode: String(data.joinCode || id),
    teacherId: String(data.teacherId || ''),
    teacherName: String(data.teacherName || 'Giáo viên IdeaFlow'),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapClassEnrollmentDoc(id: string, data: Record<string, unknown>): ClassEnrollment {
  return {
    id,
    classId: String(data.classId || ''),
    className: String(data.className || ''),
    teacherId: String(data.teacherId || ''),
    teacherName: String(data.teacherName || 'Giáo viên IdeaFlow'),
    studentUid: String(data.studentUid || ''),
    studentName: String(data.studentName || 'Học sinh IdeaFlow'),
    joinedAt: toIsoString(data.joinedAt),
  };
}

export async function createClassGroup(
  teacherUid: string,
  teacherName: string,
  payload: { name: string; description?: string; customCode?: string }
): Promise<ClassGroup> {
  const cleanName = clampString(payload.name, 100);
  if (!cleanName) {
    throw new Error('Vui lòng nhập tên Nhóm Lớp học.');
  }
  const cleanDesc = clampString(payload.description, 240);
  const cleanTeacherName = clampString(teacherName, 80, 'Giáo viên IdeaFlow');

  let joinCode = '';
  if (payload.customCode && payload.customCode.trim()) {
    joinCode = normalizeClassCode(payload.customCode);
    if (joinCode.length < 4 || joinCode.length > 32) {
      throw new Error('Mã tham gia lớp phải dài từ 4 đến 32 ký tự (chữ in hoa, số hoặc dấu gạch ngang).');
    }
    const existing = await getDoc(doc(db, 'classGroups', joinCode));
    if (existing.exists()) {
      throw new Error(`Mã lớp "${joinCode}" đã được sử dụng. Vui lòng chọn mã khác hoặc để hệ thống tự tạo.`);
    }
  } else {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = generateClassJoinCode();
      const existing = await getDoc(doc(db, 'classGroups', candidate));
      if (!existing.exists()) {
        joinCode = candidate;
        break;
      }
    }
    if (!joinCode) {
      throw new Error('Không thể sinh mã lớp duy nhất lúc này. Vui lòng thử lại.');
    }
  }

  const path = `classGroups/${joinCode}`;
  const docData: Record<string, unknown> = {
    id: joinCode,
    joinCode,
    name: cleanName,
    teacherId: teacherUid,
    teacherName: cleanTeacherName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanDesc) {
    docData.description = cleanDesc;
  }

  try {
    await setDoc(doc(db, 'classGroups', joinCode), docData);
    const nowIso = new Date().toISOString();
    return {
      id: joinCode,
      joinCode,
      name: cleanName,
      description: cleanDesc || undefined,
      teacherId: teacherUid,
      teacherName: cleanTeacherName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteClassGroup(classId: string): Promise<void> {
  const safeId = normalizeClassCode(classId);
  const path = `classGroups/${safeId}`;
  try {
    await deleteDoc(doc(db, 'classGroups', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeTeacherClassGroups(
  teacherUid: string,
  isAdmin: boolean,
  onData: (groups: ClassGroup[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'classGroups';
  const q = isAdmin
    ? collection(db, path)
    : query(collection(db, path), where('teacherId', '==', teacherUid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => mapClassGroupDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeTeacherEnrollments(
  teacherUid: string,
  isAdmin: boolean,
  onData: (enrollments: ClassEnrollment[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'classEnrollments';
  const q = isAdmin
    ? collection(db, path)
    : query(collection(db, path), where('teacherId', '==', teacherUid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => mapClassEnrollmentDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => (b.joinedAt || '').localeCompare(a.joinedAt || ''));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeStudentEnrollments(
  studentUid: string,
  onData: (enrollments: ClassEnrollment[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'classEnrollments';
  const q = query(collection(db, path), where('studentUid', '==', studentUid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => mapClassEnrollmentDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => (b.joinedAt || '').localeCompare(a.joinedAt || ''));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function joinClassGroupByCode(
  studentUid: string,
  studentName: string,
  rawCode: string
): Promise<ClassEnrollment> {
  const code = normalizeClassCode(rawCode);
  if (code.length < 4) {
    throw new Error('Mã Nhóm Lớp không hợp lệ. Vui lòng nhập đúng mã do Giáo viên cung cấp (VD: CLS-8X4K2M).');
  }

  const classSnap = await getDoc(doc(db, 'classGroups', code));
  if (!classSnap.exists()) {
    throw new Error(`Không tìm thấy Nhóm Lớp với mã "${code}". Em hãy kiểm tra lại mã lớp do Giáo viên cung cấp.`);
  }

  const classData = mapClassGroupDoc(classSnap.id, classSnap.data() as Record<string, unknown>);
  const enrollmentId = `${classData.id}_${studentUid}`;
  const enrollmentRef = doc(db, 'classEnrollments', enrollmentId);

  const myEnrollmentsSnap = await getDocs(
    query(collection(db, 'classEnrollments'), where('studentUid', '==', studentUid))
  );
  const existingEnrollment = myEnrollmentsSnap.docs.find((d) => d.id === enrollmentId);
  if (existingEnrollment) {
    return mapClassEnrollmentDoc(
      existingEnrollment.id,
      existingEnrollment.data() as Record<string, unknown>
    );
  }

  const cleanStudentName = clampString(studentName, 80, 'Học sinh IdeaFlow');
  const docData = {
    classId: classData.id,
    className: classData.name,
    teacherId: classData.teacherId,
    teacherName: classData.teacherName,
    studentUid,
    studentName: cleanStudentName,
    joinedAt: serverTimestamp(),
  };

  try {
    await setDoc(enrollmentRef, docData);
    return {
      id: enrollmentId,
      ...docData,
      joinedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `classEnrollments/${enrollmentId}`);
  }
}

export async function leaveClassGroup(enrollmentId: string): Promise<void> {
  const path = `classEnrollments/${enrollmentId}`;
  try {
    await deleteDoc(doc(db, 'classEnrollments', enrollmentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createEssayInFirestore(
  ownerId: string,
  payload: {
    studentName: string;
    topicTitle: string;
    topicPrompt: string;
    topicCategory: string;
    cohortGroup?: 'treatment' | 'control';
    stanceGroup: StanceGroup;
    initialThesis: string;
    starterDraft?: string;
    starterNodes?: ArgumentNode[];
    starterEdges?: ArgumentEdge[];
    isPendingTrial?: boolean;
  }
): Promise<EssayProject> {
  const isTrial = Boolean(payload.isPendingTrial);
  const essayId = isTrial
    ? `trial-${ownerId}`
    : `essay-${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const path = `essays/${essayId}`;

  const thesisNode: ArgumentNode = {
    id: `n-${crypto.randomUUID().slice(0, 6)}`,
    type: 'thesis',
    title: clampString(payload.topicTitle, 160, 'Luận điểm chính'),
    reasoning:
      clampString(payload.initialThesis, 600) ||
      'Hãy trình bày luận điểm trung tâm bằng chính ngôn ngữ của em sau khi cân nhắc các bằng chứng xã hội.',
    x: 340,
    y: 50,
    linkedParagraphIndex: 0,
    aiProbedCount: 0,
  };

  const maxNodes = isTrial ? TRIAL_LIMITS.maxNodes : 40;
  const maxEdges = isTrial ? TRIAL_LIMITS.maxEdges : 80;
  const maxDraft = isTrial ? TRIAL_LIMITS.maxDraftChars : 40000;

  const nodes = stripUndefined((payload.starterNodes ?? [thesisNode]).slice(0, maxNodes));
  const edges = stripUndefined((payload.starterEdges ?? []).slice(0, maxEdges));
  const studentId = `HS-${ownerId.slice(0, 6).toUpperCase()}`;
  const validStance: StanceGroup =
    payload.stanceGroup === 'disagree' || payload.stanceGroup === 'neutral'
      ? payload.stanceGroup
      : 'agree';

  const docData = {
    ownerId,
    studentName: clampString(payload.studentName, 80, 'Học sinh IdeaFlow'),
    studentId,
    cohortGroup: (payload.cohortGroup === 'control' ? 'control' : 'treatment') as 'treatment' | 'control',
    stanceGroup: validStance,
    topicTitle: clampString(payload.topicTitle, 160, 'Chủ đề nghị luận'),
    topicPrompt: clampString(payload.topicPrompt, 800, 'Câu hỏi nghị luận'),
    topicCategory: clampString(payload.topicCategory, 80, 'Chính sách Xã hội'),
    status: 'in_progress' as ProjectStatus,
    nodes,
    edges,
    draftText: (payload.starterDraft || '').slice(0, maxDraft),
    revisions: [] as DraftRevision[],
    socraticHistory: [] as SocraticInteraction[],
    educatorComments: [] as EducatorComment[],
    preTestScore: 64,
    independentRevisionCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'essays', essayId), docData);
    return {
      ...docData,
      id: essayId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateEssayFields(
  essayId: string,
  patch: Partial<{
    topicTitle: string;
    topicPrompt: string;
    topicCategory: string;
    cohortGroup: 'treatment' | 'control';
    stanceGroup: StanceGroup;
    status: ProjectStatus;
    nodes: ArgumentNode[];
    edges: ArgumentEdge[];
    guidedMap: GuidedQuestionMap;
    draftText: string;
    revisions: DraftRevision[];
    socraticHistory: SocraticInteraction[];
    educatorComments: EducatorComment[];
    rubric: RubricEvaluation;
    postTestScore: number;
    independentRevisionCount: number;
  }>,
  options: { isPendingTrial?: boolean } = {}
): Promise<void> {
  const path = `essays/${essayId}`;
  const isTrial = Boolean(options.isPendingTrial);
  const cleanPatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (patch.topicTitle !== undefined) cleanPatch.topicTitle = clampString(patch.topicTitle, 160);
  if (patch.topicPrompt !== undefined) cleanPatch.topicPrompt = clampString(patch.topicPrompt, 800);
  if (patch.topicCategory !== undefined) cleanPatch.topicCategory = clampString(patch.topicCategory, 80);
  if (patch.cohortGroup !== undefined) cleanPatch.cohortGroup = patch.cohortGroup;
  if (patch.stanceGroup !== undefined) cleanPatch.stanceGroup = patch.stanceGroup;
  if (patch.status !== undefined) cleanPatch.status = patch.status;
  if (patch.nodes !== undefined) {
    cleanPatch.nodes = stripUndefined(
      patch.nodes.slice(0, isTrial ? TRIAL_LIMITS.maxNodes : 40)
    );
  }
  if (patch.edges !== undefined) {
    cleanPatch.edges = stripUndefined(
      patch.edges.slice(0, isTrial ? TRIAL_LIMITS.maxEdges : 80)
    );
  }
  if (patch.guidedMap !== undefined) {
    const rawStages = Array.isArray(patch.guidedMap.stages)
      ? patch.guidedMap.stages.slice(0, 6)
      : [];
    if (rawStages.length > 0) {
      cleanPatch.guidedMap = {
        activeStageIndex: Math.max(
          0,
          Math.min(rawStages.length - 1, Math.round(Number(patch.guidedMap.activeStageIndex) || 0))
        ),
        generatedByAi: Boolean(patch.guidedMap.generatedByAi),
        updatedAt: clampString(
          patch.guidedMap.updatedAt || new Date().toISOString(),
          64,
          new Date().toISOString()
        ),
        stages: rawStages.map((st, idx) => ({
          id: clampString(st.id, 64, `gs-${idx + 1}`),
          stepIndex: idx + 1,
          stageLabel: clampString(st.stageLabel, 80, `Chặng ${idx + 1}`),
          bigQuestion: clampString(st.bigQuestion, 260, 'Câu hỏi lớn'),
          writingDirection: clampString(st.writingDirection, 220, ''),
          subQuestions: (Array.isArray(st.subQuestions) ? st.subQuestions.slice(0, 4) : []).map(
            (sq, sIdx) => ({
              id: clampString(sq.id, 64, `gsq-${idx + 1}-${sIdx + 1}`),
              question: clampString(sq.question, 220, 'Câu hỏi nhỏ'),
              writingHint: clampString(sq.writingHint, 140, ''),
              answer: clampString(sq.answer, 600, ''),
            })
          ),
          bigAnswer: clampString(st.bigAnswer, 1200, ''),
          completed: Boolean(st.completed),
        })),
      };
    }
  }
  if (patch.draftText !== undefined) {
    cleanPatch.draftText = patch.draftText.slice(0, isTrial ? TRIAL_LIMITS.maxDraftChars : 40000);
  }
  if (patch.revisions !== undefined) {
    cleanPatch.revisions = stripUndefined(
      patch.revisions.slice(isTrial ? -TRIAL_LIMITS.maxRevisions : -50)
    );
  }
  if (patch.socraticHistory !== undefined) {
    cleanPatch.socraticHistory = stripUndefined(
      patch.socraticHistory.slice(0, isTrial ? TRIAL_LIMITS.maxSocraticSessions : 50)
    );
  }
  if (patch.educatorComments !== undefined) {
    cleanPatch.educatorComments = isTrial
      ? []
      : stripUndefined(patch.educatorComments.slice(0, 50));
  }
  if (patch.rubric !== undefined) cleanPatch.rubric = stripUndefined(patch.rubric);
  if (patch.postTestScore !== undefined) {
    cleanPatch.postTestScore = Math.max(0, Math.min(100, Math.round(patch.postTestScore)));
  }
  if (patch.independentRevisionCount !== undefined) {
    const maxRevCount = isTrial ? TRIAL_LIMITS.maxRevisions : 500;
    cleanPatch.independentRevisionCount = Math.max(
      0,
      Math.min(maxRevCount, Math.round(patch.independentRevisionCount))
    );
  }

  try {
    await updateDoc(doc(db, 'essays', essayId), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveEssayDraftWithDailyLimit(params: {
  uid: string;
  essayId: string;
  previousDraftText: string;
  nextDraftText: string;
  extraEssayPatch?: {
    revisions?: DraftRevision[];
    independentRevisionCount?: number;
  };
  isPendingTrial: boolean;
  enforceDailyLimit: boolean;
}): Promise<{ dailyParagraphDate: string; dailyParagraphCount: number }> {
  const todayKey = getTodayDateKey();
  const safeDraft = params.isPendingTrial
    ? params.nextDraftText.slice(0, TRIAL_LIMITS.maxDraftChars)
    : params.nextDraftText.slice(0, 40000);

  const prevParagraphs = countParagraphs(params.previousDraftText);
  const nextParagraphs = countParagraphs(safeDraft);
  const addedParagraphs = Math.max(0, nextParagraphs - prevParagraphs);

  const userRef = doc(db, 'users', params.uid);
  const essayRef = doc(db, 'essays', params.essayId);

  let currentDailyCount = 0;
  try {
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      const userData = userSnap.data() as Record<string, unknown>;
      if (userData.dailyParagraphDate === todayKey) {
        currentDailyCount = Math.max(0, Number(userData.dailyParagraphCount) || 0);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${params.uid}`);
  }

  const nextDailyCount = currentDailyCount + addedParagraphs;
  if (params.enforceDailyLimit && addedParagraphs > 0 && nextDailyCount > DAILY_WRITING_LIMITS.hardParagraphLimit) {
    throw new Error(
      `Em đã đạt giới hạn tối đa ${DAILY_WRITING_LIMITS.hardParagraphLimit} đoạn viết mới trong ngày hôm nay (mục tiêu ${DAILY_WRITING_LIMITS.softParagraphLimit}–${DAILY_WRITING_LIMITS.hardParagraphLimit} đoạn/ngày). Em vẫn có thể chỉnh sửa các đoạn hiện có hoặc quay lại vào ngày mai.`
    );
  }

  const essayPatch: Record<string, unknown> = {
    draftText: safeDraft,
    updatedAt: serverTimestamp(),
  };

  if (params.extraEssayPatch?.revisions !== undefined) {
    essayPatch.revisions = stripUndefined(
      params.extraEssayPatch.revisions.slice(
        params.isPendingTrial ? -TRIAL_LIMITS.maxRevisions : -50
      )
    );
  }
  if (params.extraEssayPatch?.independentRevisionCount !== undefined) {
    const maxRevCount = params.isPendingTrial ? TRIAL_LIMITS.maxRevisions : 500;
    essayPatch.independentRevisionCount = Math.max(
      0,
      Math.min(maxRevCount, Math.round(params.extraEssayPatch.independentRevisionCount))
    );
  }

  try {
    const batch = writeBatch(db);
    batch.update(essayRef, essayPatch);
    if (params.enforceDailyLimit && addedParagraphs > 0) {
      batch.update(userRef, {
        dailyParagraphDate: todayKey,
        dailyParagraphCount: Math.min(DAILY_WRITING_LIMITS.hardParagraphLimit, nextDailyCount),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return {
      dailyParagraphDate: todayKey,
      dailyParagraphCount: Math.min(DAILY_WRITING_LIMITS.hardParagraphLimit, nextDailyCount),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `essays/${params.essayId}`);
  }
}

export async function deleteEssayInFirestore(essayId: string): Promise<void> {
  const path = `essays/${essayId}`;
  try {
    await deleteDoc(doc(db, 'essays', essayId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function mean(nums: number[]): number {
  if (nums.length === 0) return 0;
  return Number((nums.reduce((acc, v) => acc + v, 0) / nums.length).toFixed(1));
}

export function computeResearchSummaryFromTrials(trials: ResearchTrialRecord[]): ResearchSummary {
  const treatment = trials.filter((t) => t.cohort === 'treatment');
  const control = trials.filter((t) => t.cohort === 'control');

  return {
    trials,
    treatmentStats: {
      n: treatment.length,
      meanPre: mean(treatment.map((t) => t.preScore)),
      meanPost: mean(treatment.map((t) => t.postScore)),
      meanGain: mean(treatment.map((t) => t.postScore - t.preScore)),
      meanIndependentRevisions: mean(treatment.map((t) => t.independentRevisions)),
      meanCounterargumentScore: mean(treatment.map((t) => t.counterargumentScore)),
      meanAuthorshipPercent: mean(treatment.map((t) => t.studentAuthoredPercent)),
    },
    controlStats: {
      n: control.length,
      meanPre: mean(control.map((t) => t.preScore)),
      meanPost: mean(control.map((t) => t.postScore)),
      meanGain: mean(control.map((t) => t.postScore - t.preScore)),
      meanIndependentRevisions: mean(control.map((t) => t.independentRevisions)),
      meanCounterargumentScore: mean(control.map((t) => t.counterargumentScore)),
      meanAuthorshipPercent: mean(control.map((t) => t.studentAuthoredPercent)),
    },
  };
}

export function subscribeResearchTrials(
  onData: (summary: ResearchSummary) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'researchTrials';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const trials: ResearchTrialRecord[] = snapshot.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            participantCode: String(data.participantCode || d.id),
            cohort: (data.cohort === 'control' ? 'control' : 'treatment') as 'treatment' | 'control',
            topicCategory: String(data.topicCategory || 'Chính sách Xã hội'),
            preScore: Number(data.preScore) || 0,
            postScore: Number(data.postScore) || 0,
            thesisScore: Number(data.thesisScore) || 3,
            evidenceScore: Number(data.evidenceScore) || 3,
            counterargumentScore: Number(data.counterargumentScore) || 3,
            rebuttalScore: Number(data.rebuttalScore) || 3,
            socraticProbesAnswered: Number(data.socraticProbesAnswered) || 0,
            mapNodesCreated: Number(data.mapNodesCreated) || 0,
            independentRevisions: Number(data.independentRevisions) || 0,
            studentAuthoredPercent: Number(data.studentAuthoredPercent) || 100,
            recordedAt: toIsoString(data.recordedAt),
          };
        })
        .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
      onData(computeResearchSummaryFromTrials(trials));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function upsertResearchTrialInFirestore(
  trialId: string,
  payload: Omit<ResearchTrialRecord, 'id' | 'recordedAt'>
): Promise<void> {
  const safeId = trialId.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 128);
  const path = `researchTrials/${safeId}`;
  try {
    const existingSnap = await getDoc(doc(db, 'researchTrials', safeId));
    const clean = {
      participantCode: clampString(payload.participantCode, 24, 'HS-01'),
      cohort: payload.cohort === 'control' ? 'control' : 'treatment',
      topicCategory: clampString(payload.topicCategory, 80, 'Chính sách Xã hội'),
      preScore: Math.max(0, Math.min(100, Number(payload.preScore) || 0)),
      postScore: Math.max(0, Math.min(100, Number(payload.postScore) || 0)),
      thesisScore: Math.max(1, Math.min(4, Number(payload.thesisScore) || 3)),
      evidenceScore: Math.max(1, Math.min(4, Number(payload.evidenceScore) || 3)),
      counterargumentScore: Math.max(1, Math.min(4, Number(payload.counterargumentScore) || 3)),
      rebuttalScore: Math.max(1, Math.min(4, Number(payload.rebuttalScore) || 3)),
      socraticProbesAnswered: Math.max(0, Math.min(100, Number(payload.socraticProbesAnswered) || 0)),
      mapNodesCreated: Math.max(0, Math.min(100, Number(payload.mapNodesCreated) || 0)),
      independentRevisions: Math.max(0, Math.min(500, Number(payload.independentRevisions) || 0)),
      studentAuthoredPercent: Math.max(0, Math.min(100, Number(payload.studentAuthoredPercent) ?? 100)),
    };

    if (existingSnap.exists()) {
      await updateDoc(doc(db, 'researchTrials', safeId), clean);
    } else {
      await setDoc(doc(db, 'researchTrials', safeId), {
        ...clean,
        recordedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function seedBaselineResearchTrialsIfEmpty(
  seedTrials: ResearchTrialRecord[]
): Promise<void> {
  const path = 'researchTrials';
  try {
    const existing = await getDocs(collection(db, path));
    if (!existing.empty) return;
    const batch = writeBatch(db);
    for (const t of seedTrials.slice(0, 20)) {
      const safeId = t.id.replace(/[^a-zA-Z0-9_\-]/g, '-');
      batch.set(doc(db, path, safeId), {
        participantCode: t.participantCode.slice(0, 24),
        cohort: t.cohort,
        topicCategory: t.topicCategory.slice(0, 80),
        preScore: t.preScore,
        postScore: t.postScore,
        thesisScore: t.thesisScore,
        evidenceScore: t.evidenceScore,
        counterargumentScore: t.counterargumentScore,
        rebuttalScore: t.rebuttalScore,
        socraticProbesAnswered: t.socraticProbesAnswered,
        mapNodesCreated: t.mapNodesCreated,
        independentRevisions: t.independentRevisions,
        studentAuthoredPercent: t.studentAuthoredPercent,
        recordedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
