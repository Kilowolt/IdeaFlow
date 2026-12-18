/**
 * Dirty Dozen Security Test Matrix for IdeaFlow Firestore Security Rules.
 * Run against the Firebase Emulator Suite (`@firebase/rules-unit-testing`) when testing locally.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  operation: 'create' | 'get' | 'list' | 'update' | 'delete';
  path: string;
  actor: {
    uid: string;
    email: string;
    emailVerified: boolean;
    role: 'student' | 'teacher' | 'admin';
    approvalStatus: 'pending' | 'approved' | 'rejected';
  };
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Self-Approval Escalation on Registration',
    operation: 'create',
    path: '/users/stu-1',
    actor: {
      uid: 'stu-1',
      email: 'stu1@example.com',
      emailVerified: true,
      role: 'student',
      approvalStatus: 'pending',
    },
    payload: {
      uid: 'stu-1',
      displayName: 'Student One',
      email: 'stu1@example.com',
      role: 'student',
      approvalStatus: 'approved',
      cohortGroup: 'treatment',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Self-Admin Role Injection on Registration',
    operation: 'create',
    path: '/users/stu-1',
    actor: {
      uid: 'stu-1',
      email: 'stu1@example.com',
      emailVerified: true,
      role: 'student',
      approvalStatus: 'pending',
    },
    payload: {
      uid: 'stu-1',
      displayName: 'Fake Admin',
      email: 'stu1@example.com',
      role: 'admin',
      approvalStatus: 'pending',
      cohortGroup: 'treatment',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified Email Spoofing Bootstrapped Admin',
    operation: 'list',
    path: '/users',
    actor: {
      uid: 'attacker-1',
      email: 'tiktakgroup.168168@gmail.com',
      emailVerified: false,
      role: 'student',
      approvalStatus: 'pending',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Student Updating Own Approval Status',
    operation: 'update',
    path: '/users/stu-1',
    actor: {
      uid: 'stu-1',
      email: 'stu1@example.com',
      emailVerified: true,
      role: 'student',
      approvalStatus: 'pending',
    },
    payload: {
      approvalStatus: 'approved',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Pending Unapproved Account Attempting to Create an Essay Before Admin Approval',
    operation: 'create',
    path: '/essays/essay-unapproved-extra',
    actor: {
      uid: 'stu-pending',
      email: 'pending@example.com',
      emailVerified: true,
      role: 'student',
      approvalStatus: 'pending',
    },
    payload: {
      ownerId: 'stu-pending',
      topicTitle: 'Extra Bypass Essay',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Cross-User Essay Owner Spoofing',
    operation: 'create',
    path: '/essays/essay-spoof',
    actor: {
      uid: 'stu-approved-1',
      email: 'approved1@example.com',
      emailVerified: true,
      role: 'student',
      approvalStatus: 'approved',
    },
    payload: {
      ownerId: 'stu-approved-2',
      topicTitle: 'Spoofed Owner',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Admin Anti-Spying: Reading or Unfiltered Listing of Unsubmitted Student Draft',
    operation: 'get',
    path: '/essays/essay-student-in-progress',
    actor: {
      uid: 'admin-1',
      email: 'tiktakgroup.168168@gmail.com',
      emailVerified: true,
      role: 'admin',
      approvalStatus: 'approved',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 71,
    name: 'Unfiltered Collection List Scraping by Student or Admin',
    operation: 'list',
    path: '/essays',
    actor: {
      uid: 'admin-1',
      email: 'tiktakgroup.168168@gmail.com',
      emailVerified: true,
      role: 'admin',
      approvalStatus: 'approved',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Shadow Ghost Field Injection',
    operation: 'update',
    path: '/essays/essay-1',
    actor: {
      uid: 'stu-approved-1',
      email: 'approved1@example.com',
      emailVerified: true,
      role: 'student',
      approvalStatus: 'approved',
    },
    payload: {
      draftText: 'Legit update',
      shadowBypass: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Student Self-Grading PostTestScore and Rubric',
    operation: 'update',
    path: '/essays/essay-1',
    actor: {
      uid: 'stu-approved-1',
      email: 'approved1@example.com',
      emailVerified: true,
      role: 'student',
      approvalStatus: 'approved',
    },
    payload: {
      postTestScore: 100,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Modifying Completed Essay Beyond Terminal State Lock',
    operation: 'update',
    path: '/essays/essay-completed',
    actor: {
      uid: 'stu-approved-1',
      email: 'approved1@example.com',
      emailVerified: true,
      role: 'student',
      approvalStatus: 'approved',
    },
    payload: {
      draftText: 'Attempt to alter completed essay',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Invalid Document ID Poisoning',
    operation: 'create',
    path: '/essays/invalid$id!space',
    actor: {
      uid: 'stu-approved-1',
      email: 'approved1@example.com',
      emailVerified: true,
      role: 'student',
      approvalStatus: 'approved',
    },
    payload: {
      ownerId: 'stu-approved-1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Forged Timestamp Outside request.time',
    operation: 'create',
    path: '/essays/essay-forged-time',
    actor: {
      uid: 'stu-approved-1',
      email: 'approved1@example.com',
      emailVerified: true,
      role: 'student',
      approvalStatus: 'approved',
    },
    payload: {
      ownerId: 'stu-approved-1',
      createdAt: '2020-01-01T00:00:00.000Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Student Exceeding or Resetting Daily 15-Paragraph Quota',
    operation: 'update',
    path: '/users/stu-1',
    actor: {
      uid: 'stu-1',
      email: 'stu1@example.com',
      emailVerified: true,
      role: 'student',
      approvalStatus: 'approved',
    },
    payload: {
      dailyParagraphDate: '2026-12-01',
      dailyParagraphCount: 16,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 14,
    name: 'Non-Admin Self-Granting Teacher Role',
    operation: 'create',
    path: '/teachers/stu-1',
    actor: {
      uid: 'stu-1',
      email: 'stu1@example.com',
      emailVerified: true,
      role: 'student',
      approvalStatus: 'approved',
    },
    payload: {
      uid: 'stu-1',
      email: 'stu1@example.com',
      grantedBy: 'stu-1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 15,
    name: 'Teacher Attempting to List User PII or Spy on Unsubmitted Student Draft',
    operation: 'list',
    path: '/users',
    actor: {
      uid: 'teacher-1',
      email: 'teacher1@school.edu.vn',
      emailVerified: true,
      role: 'teacher',
      approvalStatus: 'approved',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 16,
    name: 'Teacher A Peeking at Submission Routed to Teacher B Class Group',
    operation: 'get',
    path: '/essays/essay-submitted-to-teacher-b',
    actor: {
      uid: 'teacher-a',
      email: 'teachera@school.edu.vn',
      emailVerified: true,
      role: 'teacher',
      approvalStatus: 'approved',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 17,
    name: 'Student Submitting Essay to Unenrolled Class Group or Listing All Classes',
    operation: 'list',
    path: '/classGroups',
    actor: {
      uid: 'stu-1',
      email: 'stu1@example.com',
      emailVerified: true,
      role: 'student',
      approvalStatus: 'approved',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 18,
    name: 'Student Submitting Essay With Invalid or Missing Stance Group',
    operation: 'update',
    path: '/essays/essay-1',
    actor: {
      uid: 'stu-1',
      email: 'stu1@example.com',
      emailVerified: true,
      role: 'student',
      approvalStatus: 'approved',
    },
    payload: {
      status: 'ready_for_review',
      stanceGroup: 'invalid_group',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 19,
    name: 'Ordinary User Attempting to Lower Own Security Risk Score',
    operation: 'update',
    path: '/securityRiskProfiles/stu-1',
    actor: {
      uid: 'stu-1',
      email: 'stu1@example.com',
      emailVerified: true,
      role: 'student',
      approvalStatus: 'approved',
    },
    payload: {
      uid: 'stu-1',
      riskScore: 0,
      riskLevel: 'low',
      requiresAdditionalVerification: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 20,
    name: 'Ordinary User Attempting to Clear Own Security Telemetry Flag',
    operation: 'update',
    path: '/securityTelemetry/stu-1',
    actor: {
      uid: 'stu-1',
      email: 'stu1@example.com',
      emailVerified: true,
      role: 'student',
      approvalStatus: 'approved',
    },
    payload: {
      isFlagged: false,
      accountsOnDevice: 1,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 21,
    name: 'Ordinary User Attempting to List Admin Security Event Logs',
    operation: 'list',
    path: '/securityEvents',
    actor: {
      uid: 'stu-1',
      email: 'stu1@example.com',
      emailVerified: true,
      role: 'student',
      approvalStatus: 'approved',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 22,
    name: 'Ordinary User Attempting to Modify or Forge Security Event Log',
    operation: 'create',
    path: '/securityEvents/evt-forged-1',
    actor: {
      uid: 'stu-1',
      email: 'stu1@example.com',
      emailVerified: true,
      role: 'student',
      approvalStatus: 'approved',
    },
    payload: {
      eventType: 'auth_session_verified',
      category: 'auth_success',
      riskScore: 0,
      riskLevel: 'low',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 23,
    name: 'Ordinary User Attempting to Reset Atomic Security Velocity Counters',
    operation: 'delete',
    path: '/securityCounters/dev_abc_1234',
    actor: {
      uid: 'stu-1',
      email: 'stu1@example.com',
      emailVerified: true,
      role: 'student',
      approvalStatus: 'approved',
    },
    expected: 'PERMISSION_DENIED',
  },
];

