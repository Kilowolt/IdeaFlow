import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  BookOpen,
  BookOpenCheck,
  Compass,
  FileSearch,
  FlaskConical,
  GitBranch,
  Lightbulb,
  LogOut,
  Menu,
  MessageSquareText,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate.tsx';
import { FloatingNeonBackdrop } from './components/FloatingNeonBackdrop.tsx';
import { RoleTitleBadge } from './components/RoleTitleBadge.tsx';
import { StudentClassGroupBar } from './components/StudentClassGroupBar.tsx';
import { lazyWithRetry } from './utils/lazyWithRetry.ts';

const AdminApprovalConsole = lazyWithRetry(() =>
  import('./components/AdminApprovalConsole.tsx').then((m) => ({ default: m.AdminApprovalConsole }))
);
const ArgumentMapCanvas = lazyWithRetry(() =>
  import('./components/ArgumentMapCanvas.tsx').then((m) => ({ default: m.ArgumentMapCanvas }))
);
const EducatorConsole = lazyWithRetry(() =>
  import('./components/EducatorConsole.tsx').then((m) => ({ default: m.EducatorConsole }))
);
const EvidenceExplorer = lazyWithRetry(() =>
  import('./components/EvidenceExplorer.tsx').then((m) => ({ default: m.EvidenceExplorer }))
);
const IdeaFlowPractice = lazyWithRetry(() =>
  import('./components/IdeaFlowPractice.tsx').then((m) => ({ default: m.IdeaFlowPractice }))
);
const KnowledgeMapHub = lazyWithRetry(() =>
  import('./components/KnowledgeMapHub.tsx').then((m) => ({ default: m.KnowledgeMapHub }))
);
const NewPromptModal = lazyWithRetry(() =>
  import('./components/NewPromptModal.tsx').then((m) => ({ default: m.NewPromptModal }))
);
const PendingApprovalGate = lazyWithRetry(() =>
  import('./components/PendingApprovalGate.tsx').then((m) => ({ default: m.PendingApprovalGate }))
);
const ResearchLab = lazyWithRetry(() =>
  import('./components/ResearchLab.tsx').then((m) => ({ default: m.ResearchLab }))
);
const StepUpVerificationModal = lazyWithRetry(() =>
  import('./components/StepUpVerificationModal.tsx').then((m) => ({
    default: m.StepUpVerificationModal,
  }))
);
const StudentStudio = lazyWithRetry(() =>
  import('./components/StudentStudio.tsx').then((m) => ({ default: m.StudentStudio }))
);

function LazyViewFallback({ label = 'Đang tải không gian làm việc...' }: { label?: string }) {
  return (
    <div className="mx-auto max-w-[1400px] px-6 py-16 text-center text-sm text-[#4B646B]">
      {label}
    </div>
  );
}
import {
  STARTER_KNOWLEDGE_CARDS,
  pickFallbackApprovedCard,
} from './data/knowledgeCards.ts';
import { auth } from './firebase.ts';
import { SEED_RESEARCH_TRIALS } from './server/seedData.ts';
import {
  computeResearchSummaryFromTrials,
  createClassGroup,
  createEssayInFirestore,
  deleteClassGroup,
  deleteKnowledgeCardInFirestore,
  ensureUserProfile,
  getEffectiveDailyParagraphs,
  isBootstrappedAdmin,
  joinClassGroupByCode,
  leaveClassGroup,
  saveEssayDraftWithDailyLimit,
  saveKnowledgeCardInFirestore,
  seedBaselineResearchTrialsIfEmpty,
  seedStarterKnowledgeCardsToFirestore,
  subscribeAdminGrant,
  subscribeAllSecurityTelemetry,
  subscribeAllUsers,
  subscribeKnowledgeCards,
  subscribeResearchTrials,
  subscribeStudentEnrollments,
  subscribeStudentEssays,
  subscribeSubmittedEssays,
  subscribeTeacherClassGroups,
  subscribeTeacherEnrollments,
  subscribeTeacherGrant,
  subscribeTeacherSubmittedEssays,
  subscribeUserProfile,
  submitEssayForTeacherReview,
  toggleKnowledgeCardStatusInFirestore,
  updateEssayFields,
  upsertResearchTrialInFirestore,
  withdrawEssaySubmission,
} from './services/firestoreService.ts';
import {
  blockSecurityTarget,
  clearUserSecurityChallenge,
  fetchAdminAiUsage,
  fetchAdminSecurityDashboard,
  fetchAdminSecurityTelemetry,
  registerSessionTelemetry,
  resetAdminAiCircuit,
  unblockSecurityTarget,
  updateAdminAiConfig,
  updateAdminSecurityThresholds,
} from './services/securityService.ts';
import { postAiJson } from './services/aiClient.ts';
import {
  STANCE_GROUPS,
  TRIAL_LIMITS,
  type AiQuotaConfig,
  type ArgumentEdge,
  type ArgumentNode,
  type AssumptionRating,
  type BlockedTargetRecord,
  type ClassEnrollment,
  type ClassGroup,
  type DraftRevision,
  type EducatorComment,
  type EssayProject,
  type EvidenceExplorerResult,
  type EvidenceRecencyFilter,
  type EvidenceSourceFilter,
  type GuidedAnswerReview,
  type GuidedAssignableNodeType,
  type GuidedQuestionMap,
  type IdeaFlowPracticeSession,
  type KnowledgeBranch,
  type KnowledgeCard,
  type KnowledgeCardStatus,
  type KnowledgeRecommendContext,
  type KnowledgeRecommendation,
  type NodeType,
  type PracticeAdaptiveQuestion,
  type PracticeAnswerAnalysis,
  type PracticeConciseFeedback,
  type PracticeDiagnosticQuestion,
  type PracticeDirectionId,
  type PracticeProblemAnalysis,
  type PracticeQuestionFormat,
  type PracticeQuestionType,
  type PracticeStrategyDecision,
  type PracticeSupportStep,
  type PracticeThinkingBranch,
  type ResearchSummary,
  type RiskLevel,
  type RubricEvaluation,
  type SecurityChallengeState,
  type SecurityDashboardSummary,
  type SecurityEventCategory,
  type SecurityRiskSignal,
  type SecurityTelemetryRecord,
  type SecurityThresholdsConfig,
  type SocraticInteraction,
  type StanceGroup,
  type StepMentorAnalysis,
  type SuggestedTopicItem,
  type SupportLevel,
  type ThesisAssumptionCheck,
  type TopicEvidenceSuggestion,
  type UserProfile,
  type WritingIdeaSuggestionResult,
} from './types.ts';

type WorkspaceTab =
  | 'studio'
  | 'practice'
  | 'map'
  | 'evidence'
  | 'knowledge'
  | 'educator'
  | 'research'
  | 'admin';

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authResolved, setAuthResolved] = useState(false);
  const [authRefreshTick, setAuthRefreshTick] = useState(0);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileResolved, setProfileResolved] = useState(false);
  const [hasAdminGrant, setHasAdminGrant] = useState(false);
  const [hasTeacherGrant, setHasTeacherGrant] = useState(false);

  const [sessionTelemetry, setSessionTelemetry] = useState<SecurityTelemetryRecord | null>(null);
  const [securityBlockedError, setSecurityBlockedError] = useState<string | null>(null);
  const [activeSecurityChallenge, setActiveSecurityChallenge] =
    useState<SecurityChallengeState | null>(null);
  const [sessionRiskInfo, setSessionRiskInfo] = useState<{
    score: number;
    level: RiskLevel;
    signals: SecurityRiskSignal[];
  }>({ score: 0, level: 'low', signals: [] });
  const [trialAiCallsUsed, setTrialAiCallsUsed] = useState(0);

  const [adminTelemetryRecords, setAdminTelemetryRecords] = useState<SecurityTelemetryRecord[]>([]);
  const [firestoreTelemetryRecords, setFirestoreTelemetryRecords] = useState<SecurityTelemetryRecord[]>([]);
  const [blockedIps, setBlockedIps] = useState<BlockedTargetRecord[]>([]);
  const [blockedDevices, setBlockedDevices] = useState<BlockedTargetRecord[]>([]);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('studio');
  const [projects, setProjects] = useState<EssayProject[]>([]);
  const [submittedEssays, setSubmittedEssays] = useState<EssayProject[]>([]);
  const [classGroups, setClassGroups] = useState<ClassGroup[]>([]);
  const [teacherEnrollments, setTeacherEnrollments] = useState<ClassEnrollment[]>([]);
  const [studentEnrollments, setStudentEnrollments] = useState<ClassEnrollment[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [firestoreKnowledgeCards, setFirestoreKnowledgeCards] = useState<KnowledgeCard[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [selectedMapNodeId, setSelectedMapNodeId] = useState<string | null>(null);
  const [research, setResearch] = useState<ResearchSummary>(() =>
    computeResearchSummaryFromTrials([])
  );
  const [dataLoading, setDataLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newPromptOpen, setNewPromptOpen] = useState(false);
  const [promptModalMode, setPromptModalMode] = useState<'create' | 'edit'>('create');
  const [autoOpenTopicSuggester, setAutoOpenTopicSuggester] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [stepMentorByProject, setStepMentorByProject] = useState<
    Record<string, StepMentorAnalysis>
  >({});
  const [stepMentorLoadingByProject, setStepMentorLoadingByProject] = useState<
    Record<string, boolean>
  >({});
  const [stepMentorErrorByProject, setStepMentorErrorByProject] = useState<
    Record<string, string | null>
  >({});
  // Mặc định tắt tự động gọi AI sau mỗi lần lưu để tránh tốn hạn mức ẩn (học sinh có thể chủ động bật hoặc bấm Phân tích)
  const [autoFollowSteps, setAutoFollowSteps] = useState(false);
  const [idleSuggestionEnabled, setIdleSuggestionEnabled] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('ideaflow_idle_30s_suggestion');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const handleToggleIdleSuggestion = useCallback((enabled: boolean) => {
    setIdleSuggestionEnabled(enabled);
    try {
      window.localStorage.setItem('ideaflow_idle_30s_suggestion', String(enabled));
    } catch {
      // Ignore storage write errors in restricted browsing contexts
    }
  }, []);
  const autoFollowTouchedRef = useRef(false);
  const lastMentorSignatureRef = useRef<Record<string, string>>({});
  const lastAutoMentorAtRef = useRef<Record<string, number>>({});
  const adminAutoLandedUidRef = useRef<string | null>(null);

  // Lắng nghe trạng thái đăng nhập Firebase Auth và ghi nhận IP/Thiết bị chống lách luật
  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    let unsubAdminGrant: (() => void) | null = null;
    let unsubTeacherGrant: (() => void) | null = null;
    let cancelled = false;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      if (unsubAdminGrant) {
        unsubAdminGrant();
        unsubAdminGrant = null;
      }
      if (unsubTeacherGrant) {
        unsubTeacherGrant();
        unsubTeacherGrant = null;
      }

      setFirebaseUser(user);
      setAuthResolved(true);
      setError(null);
      setSecurityBlockedError(null);
      setActiveSecurityChallenge(null);
      setSessionRiskInfo({ score: 0, level: 'low', signals: [] });
      setSessionTelemetry(null);
      setTrialAiCallsUsed(0);

      if (!user) {
        setProfile(null);
        setProfileResolved(true);
        setHasAdminGrant(false);
        setHasTeacherGrant(false);
        setProjects([]);
        setSubmittedEssays([]);
        setClassGroups([]);
        setTeacherEnrollments([]);
        setStudentEnrollments([]);
        setAllUsers([]);
        setFirestoreKnowledgeCards([]);
        setAdminTelemetryRecords([]);
        setFirestoreTelemetryRecords([]);
        setBlockedIps([]);
        setBlockedDevices([]);
        setResearch(computeResearchSummaryFromTrials([]));
        setActiveTab('studio');
        return;
      }

      setProfileResolved(false);
      const bootstrap = isBootstrappedAdmin(user);

      try {
        await ensureUserProfile(user);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Không thể khởi tạo hồ sơ người dùng trên Firestore.'
        );
      }

      try {
        const token = await user.getIdToken();
        const sessionRes = await registerSessionTelemetry(token, user.displayName || undefined);
        if (!cancelled) {
          if (sessionRes.blocked) {
            setSecurityBlockedError(
              sessionRes.error ||
                'Thiết bị này đang bị Quản trị viên tạm chặn.'
            );
          } else if (sessionRes.rateLimited) {
            setSecurityBlockedError(
              sessionRes.error ||
                'Tần suất xác thực vượt giới hạn tạm thời. Vui lòng thử lại sau ít giây.'
            );
          } else {
            setSecurityBlockedError(null);
          }
          setSessionRiskInfo({
            score: sessionRes.riskScore ?? sessionRes.telemetry?.riskScore ?? 0,
            level: sessionRes.riskLevel ?? sessionRes.telemetry?.riskLevel ?? 'low',
            signals: sessionRes.riskSignals ?? sessionRes.telemetry?.riskSignals ?? [],
          });
          if (sessionRes.requiresAdditionalVerification && sessionRes.challenge) {
            setActiveSecurityChallenge(sessionRes.challenge);
          } else {
            setActiveSecurityChallenge(null);
          }
          if (sessionRes.telemetry) {
            setSessionTelemetry(sessionRes.telemetry);
            setTrialAiCallsUsed(sessionRes.telemetry.aiCallsUsed || 0);
          }
        }
      } catch {
        // Security telemetry endpoint unavailable shouldn't crash auth boot
      }

      unsubProfile = subscribeUserProfile(
        user.uid,
        bootstrap,
        (nextProfile) => {
          setProfile(nextProfile);
          setProfileResolved(true);
        },
        (err) => {
          setError(err.message);
          setProfileResolved(true);
        }
      );

      unsubAdminGrant = subscribeAdminGrant(user.uid, (granted) => {
        setHasAdminGrant(granted);
      });

      unsubTeacherGrant = subscribeTeacherGrant(user.uid, (granted) => {
        setHasTeacherGrant(granted);
      });
    });

    return () => {
      cancelled = true;
      unsubAuth();
      if (unsubProfile) unsubProfile();
      if (unsubAdminGrant) unsubAdminGrant();
      if (unsubTeacherGrant) unsubTeacherGrant();
    };
  }, []);

  const isEmailVerified = Boolean(firebaseUser?.emailVerified);
  // authRefreshTick forces recalculation after user.reload() mutates emailVerified in place
  const isAdmin = useMemo(() => {
    void authRefreshTick;
    if (!firebaseUser || !firebaseUser.emailVerified) return false;
    return isBootstrappedAdmin(firebaseUser) || hasAdminGrant;
  }, [firebaseUser, hasAdminGrant, authRefreshTick]);

  const isTeacher = useMemo(() => {
    void authRefreshTick;
    if (!firebaseUser || !firebaseUser.emailVerified || isAdmin) return false;
    return hasTeacherGrant;
  }, [firebaseUser, isAdmin, hasTeacherGrant, authRefreshTick]);

  // Admin có quyền Giáo viên được mở mục Phản Hồi Học Sinh; Admin có quyền Học sinh thì ẩn mục này.
  // Chờ profileResolved để không bao giờ chạy truy vấn list (essays/classGroups/classEnrollments) trước khi biết adminPermission.
  const adminHasTeacherPermission = useMemo(() => {
    if (!isAdmin || !profileResolved) return false;
    if (profile?.adminPermission === 'student') return false;
    return true;
  }, [isAdmin, profileResolved, profile?.adminPermission]);

  const canAccessEducatorFeedback = isTeacher || adminHasTeacherPermission;
  const isEducatorOrAdmin = isAdmin || isTeacher;

  const isApprovedStudent = useMemo(() => {
    void authRefreshTick;
    if (!firebaseUser || !firebaseUser.emailVerified) return false;
    return profile?.approvalStatus === 'approved' && !isAdmin && !isTeacher;
  }, [firebaseUser, profile?.approvalStatus, isAdmin, isTeacher, authRefreshTick]);

  // Chế độ phê duyệt nghiêm ngặt: tài khoản mới phải chờ Quản trị viên xác nhận là Học sinh hoặc Giáo viên
  const isPendingTrial = false;

  const canAccessWorkspace = Boolean(
    !securityBlockedError && (isAdmin || isTeacher || isApprovedStudent)
  );

  // Tự động đưa Quản trị viên vào Quản Trị Tài Khoản, và Giáo viên vào Phản Hồi Giáo Viên ngay khi đăng nhập
  useEffect(() => {
    if (!firebaseUser) {
      adminAutoLandedUidRef.current = null;
      return;
    }
    const landingKey = `${firebaseUser.uid}:${isAdmin ? 'admin' : isTeacher ? 'teacher' : 'student'}`;
    if ((isAdmin || isTeacher) && adminAutoLandedUidRef.current !== landingKey) {
      adminAutoLandedUidRef.current = landingKey;
      setActiveTab(isAdmin ? 'admin' : 'educator');
    }
  }, [isAdmin, isTeacher, firebaseUser]);

  // Bảo vệ tab theo cấp độ ưu tiên quyền (Admin [Quyền GV / HS] > Giáo viên > Học sinh)
  useEffect(() => {
    if (isAdmin) {
      if (!adminHasTeacherPermission && activeTab === 'educator') {
        setActiveTab('admin');
      }
      return;
    }
    if (isTeacher) {
      if (
        activeTab !== 'educator' &&
        activeTab !== 'research' &&
        activeTab !== 'knowledge' &&
        activeTab !== 'evidence'
      ) {
        setActiveTab('educator');
      }
      return;
    }
    if (activeTab === 'educator' || activeTab === 'research' || activeTab === 'admin') {
      setActiveTab('studio');
    }
  }, [isAdmin, adminHasTeacherPermission, isTeacher, activeTab]);

  useEffect(() => {
    if (isPendingTrial) {
      setAutoFollowSteps(false);
    }
  }, [isPendingTrial]);

  const refreshAdminTelemetry = useCallback(async () => {
    if (!auth.currentUser) return;
    const token = await auth.currentUser.getIdToken();
    const res = await fetchAdminSecurityTelemetry(token);
    setAdminTelemetryRecords(res.records);
    setBlockedIps(res.blockedIps);
    setBlockedDevices(res.blockedDevices);
  }, []);

  const handleLoadSecurityDashboard = useCallback(
    async (filters: {
      window: SecurityDashboardSummary['window'];
      category: SecurityEventCategory | 'all';
      risk: RiskLevel | 'all';
      search: string;
    }) => {
      if (!auth.currentUser) {
        throw new Error('Vui lòng đăng nhập Quản trị viên.');
      }
      const token = await auth.currentUser.getIdToken();
      const res = await fetchAdminSecurityDashboard(token, filters);
      setAdminTelemetryRecords(res.records);
      setBlockedIps(res.blockedIps);
      setBlockedDevices(res.blockedDevices);
      return { dashboard: res.dashboard, records: res.records };
    },
    []
  );

  const handleUpdateSecurityThresholds = useCallback(
    async (patch: Partial<SecurityThresholdsConfig>) => {
      if (!auth.currentUser) {
        throw new Error('Vui lòng đăng nhập Quản trị viên.');
      }
      const token = await auth.currentUser.getIdToken();
      return updateAdminSecurityThresholds(token, patch);
    },
    []
  );

  const handleClearUserChallenge = useCallback(
    async (uid: string) => {
      if (!auth.currentUser) {
        throw new Error('Vui lòng đăng nhập Quản trị viên.');
      }
      const token = await auth.currentUser.getIdToken();
      await clearUserSecurityChallenge(token, uid);
      await refreshAdminTelemetry();
    },
    [refreshAdminTelemetry]
  );

  const handleLoadAiUsage = useCallback(async () => {
    if (!auth.currentUser) {
      throw new Error('Vui lòng đăng nhập Quản trị viên.');
    }
    const token = await auth.currentUser.getIdToken();
    return fetchAdminAiUsage(token);
  }, []);

  const handleUpdateAiConfig = useCallback(async (patch: Partial<AiQuotaConfig>) => {
    if (!auth.currentUser) {
      throw new Error('Vui lòng đăng nhập Quản trị viên.');
    }
    const token = await auth.currentUser.getIdToken();
    const res = await updateAdminAiConfig(token, patch);
    return res.aiUsage;
  }, []);

  const handleResetAiCircuit = useCallback(async () => {
    if (!auth.currentUser) {
      throw new Error('Vui lòng đăng nhập Quản trị viên.');
    }
    const token = await auth.currentUser.getIdToken();
    return resetAdminAiCircuit(token);
  }, []);

  // Lắng nghe dữ liệu Cloud Firestore với cơ chế bảo vệ quyền riêng tư & phân tách theo Nhóm Lớp:
  // - Mỗi tài khoản chỉ đọc bài nháp của chính mình trong Góc Học Sinh & Bản Đồ.
  // - Giáo viên chỉ nhận bài được học sinh chủ động nộp vào Nhóm Lớp của chính mình (targetTeacherId == uid).
  // - Admin có thể xem toàn bộ bài đã nộp (và vẫn không thể xem bài nháp chưa nộp).
  useEffect(() => {
    if (!firebaseUser || !canAccessWorkspace) {
      setProjects([]);
      setSubmittedEssays([]);
      setClassGroups([]);
      setTeacherEnrollments([]);
      setStudentEnrollments([]);
      setAllUsers([]);
      setAdminTelemetryRecords([]);
      setFirestoreTelemetryRecords([]);
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    setError(null);
    const unsubscribers: Array<() => void> = [];

    unsubscribers.push(
      subscribeStudentEssays(
        firebaseUser.uid,
        (essays) => {
          setProjects(essays);
          setActiveProjectId((prev) =>
            prev && essays.some((p) => p.id === prev) ? prev : essays[0]?.id || ''
          );
          setDataLoading(false);
        },
        (err) => {
          setError(err.message);
          setDataLoading(false);
        }
      )
    );

    unsubscribers.push(
      subscribeStudentEnrollments(
        firebaseUser.uid,
        (enrollments) => {
          setStudentEnrollments(enrollments);
        },
        (err) => {
          setError(err.message);
        }
      )
    );

    unsubscribers.push(
      subscribeKnowledgeCards(
        isEducatorOrAdmin,
        (cards) => {
          setFirestoreKnowledgeCards(cards);
        },
        () => {
          // Non-blocking: starter approved cards remain available if Firestore rules are updating
        }
      )
    );

    if (canAccessEducatorFeedback) {
      unsubscribers.push(
        adminHasTeacherPermission
          ? subscribeSubmittedEssays(
              (essays) => {
                setSubmittedEssays(essays);
              },
              (err) => {
                setError(err.message);
              }
            )
          : subscribeTeacherSubmittedEssays(
              firebaseUser.uid,
              (essays) => {
                setSubmittedEssays(essays);
              },
              (err) => {
                setError(err.message);
              }
            )
      );

      unsubscribers.push(
        subscribeTeacherClassGroups(
          firebaseUser.uid,
          adminHasTeacherPermission,
          (groups) => {
            setClassGroups(groups);
          },
          (err) => {
            setError(err.message);
          }
        )
      );

      unsubscribers.push(
        subscribeTeacherEnrollments(
          firebaseUser.uid,
          adminHasTeacherPermission,
          (enrollments) => {
            setTeacherEnrollments(enrollments);
          },
          (err) => {
            setError(err.message);
          }
        )
      );
    } else {
      setSubmittedEssays([]);
      setClassGroups([]);
      setTeacherEnrollments([]);
    }

    if (isEducatorOrAdmin) {
      void seedBaselineResearchTrialsIfEmpty(SEED_RESEARCH_TRIALS).catch(() => {
        // Ignore if already seeded or transient write failure
      });

      unsubscribers.push(
        subscribeResearchTrials(
          (summary) => {
            setResearch(summary);
          },
          (err) => setError(err.message)
        )
      );
    }

    if (isAdmin) {
      unsubscribers.push(
        subscribeAllUsers(
          (users) => {
            setAllUsers(users);
          },
          (err) => setError(err.message)
        )
      );

      unsubscribers.push(
        subscribeAllSecurityTelemetry(
          (records) => {
            setFirestoreTelemetryRecords(records);
          },
          () => {
            // Non-blocking: server endpoint still supplies telemetry
          }
        )
      );

      void refreshAdminTelemetry().catch(() => {
        // Ignore transient telemetry fetch failures
      });
    } else {
      setAllUsers([]);
      setAdminTelemetryRecords([]);
      setFirestoreTelemetryRecords([]);
    }

    return () => {
      unsubscribers.forEach((unsub) => unsub());
    };
  }, [
    firebaseUser,
    canAccessWorkspace,
    isAdmin,
    adminHasTeacherPermission,
    canAccessEducatorFeedback,
    isEducatorOrAdmin,
    refreshAdminTelemetry,
  ]);

  const telemetryByUid = useMemo(() => {
    const map: Record<string, SecurityTelemetryRecord> = {};
    for (const r of firestoreTelemetryRecords) {
      map[r.uid] = r;
    }
    for (const r of adminTelemetryRecords) {
      map[r.uid] = {
        ...map[r.uid],
        ...r,
      };
    }
    return map;
  }, [firestoreTelemetryRecords, adminTelemetryRecords]);

  const handleBlockTarget = useCallback(
    async (type: 'ip' | 'device', target: string, reason: string) => {
      if (!auth.currentUser) return;
      const token = await auth.currentUser.getIdToken();
      const res = await blockSecurityTarget(token, type, target, reason);
      setBlockedIps(res.blockedIps);
      setBlockedDevices(res.blockedDevices);
      await refreshAdminTelemetry();
    },
    [refreshAdminTelemetry]
  );

  const handleUnblockTarget = useCallback(
    async (type: 'ip' | 'device', target: string) => {
      if (!auth.currentUser) return;
      const token = await auth.currentUser.getIdToken();
      const res = await unblockSecurityTarget(token, type, target);
      setBlockedIps(res.blockedIps);
      setBlockedDevices(res.blockedDevices);
      await refreshAdminTelemetry();
    },
    [refreshAdminTelemetry]
  );

  const handleRefreshApprovalStatus = useCallback(async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    const token = await auth.currentUser.getIdToken(true);
    await ensureUserProfile(auth.currentUser);
    try {
      const sessionRes = await registerSessionTelemetry(
        token,
        auth.currentUser.displayName || undefined
      );
      if (sessionRes.blocked || sessionRes.rateLimited) {
        setSecurityBlockedError(
          sessionRes.error || 'Thiết bị này đang bị tạm hạn chế truy cập.'
        );
      } else {
        setSecurityBlockedError(null);
      }
      if (sessionRes.requiresAdditionalVerification && sessionRes.challenge) {
        setActiveSecurityChallenge(sessionRes.challenge);
      } else {
        setActiveSecurityChallenge(null);
      }
      if (sessionRes.telemetry) {
        setSessionTelemetry(sessionRes.telemetry);
        setTrialAiCallsUsed(sessionRes.telemetry.aiCallsUsed || 0);
      }
    } catch {
      // Ignore transient session registration error
    }
    setAuthRefreshTick((t) => t + 1);
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOut(auth);
  }, []);

  const activeProject = projects.find((p) => p.id === activeProjectId) || projects[0] || null;

  const handleCreateProject = async (payload: {
    studentName: string;
    topicTitle: string;
    topicPrompt: string;
    topicCategory: string;
    stanceGroup: StanceGroup;
    initialThesis: string;
  }) => {
    if (!firebaseUser) {
      throw new Error('Vui lòng đăng nhập để tạo bài viết.');
    }
    if (isPendingTrial && projects.length >= TRIAL_LIMITS.maxEssays) {
      throw new Error(
        `Chế độ dùng thử chỉ cho phép tối đa ${TRIAL_LIMITS.maxEssays} đề tài. Hãy chờ Quản trị viên xác nhận học sinh thật để mở khóa thêm.`
      );
    }
    const created = await createEssayInFirestore(firebaseUser.uid, {
      ...payload,
      studentName:
        payload.studentName || profile?.displayName || firebaseUser.displayName || 'Học sinh IdeaFlow',
      cohortGroup: profile?.cohortGroup || 'treatment',
      stanceGroup: payload.stanceGroup,
      isPendingTrial,
    });
    setActiveProjectId(created.id);
    setActiveTab('studio');
  };

  const handleUpdateProjectTopic = async (payload: {
    studentName: string;
    topicTitle: string;
    topicPrompt: string;
    topicCategory: string;
    stanceGroup: StanceGroup;
    initialThesis: string;
  }) => {
    if (!firebaseUser || !activeProject) {
      throw new Error('Không tìm thấy bài viết đang mở để đổi chủ đề.');
    }
    const patch: Partial<EssayProject> = {
      topicTitle: payload.topicTitle,
      topicPrompt: payload.topicPrompt,
      topicCategory: payload.topicCategory,
    };
    if (activeProject.status !== 'ready_for_review' && activeProject.status !== 'completed') {
      patch.stanceGroup = payload.stanceGroup;
    }
    await updateEssayFields(activeProject.id, patch, { isPendingTrial });
  };

  const handleApplySuggestedTopic = useCallback(
    async (projectId: string, topic: SuggestedTopicItem) => {
      if (!firebaseUser) {
        throw new Error('Vui lòng đăng nhập để cập nhật Luận đề cho bài viết.');
      }
      await updateEssayFields(
        projectId,
        {
          topicTitle: topic.title.trim().slice(0, 160),
          topicPrompt: topic.prompt.trim().slice(0, 800),
          topicCategory: (topic.category || 'Đời sống Xã hội').trim().slice(0, 80),
        },
        { isPendingTrial }
      );
    },
    [firebaseUser, isPendingTrial]
  );

  const handleRenewLuanDeInMap = useCallback(
    async (
      projectId: string,
      topic: SuggestedTopicItem,
      options?: {
        nextNodes?: ArgumentNode[];
        nextGuidedMap?: GuidedQuestionMap;
      }
    ) => {
      if (!firebaseUser) {
        throw new Error('Vui lòng đăng nhập để làm mới Luận đề.');
      }
      const project = projects.find((p) => p.id === projectId);
      if (!project) {
        throw new Error('Không tìm thấy bài viết để làm mới Luận đề.');
      }
      if (project.status === 'completed') {
        throw new Error('Bài viết đã hoàn tất đánh giá và không thể làm mới Luận đề.');
      }
      if (project.status === 'ready_for_review') {
        throw new Error(
          'Bài viết đang ở trạng thái đã nộp cho Giáo viên. Hãy thu hồi bài nộp nếu em muốn làm mới Luận đề.'
        );
      }
      const patch: Partial<EssayProject> = {
        topicTitle: topic.title.trim().slice(0, 160),
        topicPrompt: topic.prompt.trim().slice(0, 800),
        topicCategory: (topic.category || project.topicCategory || 'Đời sống Xã hội')
          .trim()
          .slice(0, 80),
      };
      if (options?.nextNodes) {
        patch.nodes = options.nextNodes;
      }
      if (options?.nextGuidedMap) {
        patch.guidedMap = options.nextGuidedMap;
      }
      await updateEssayFields(projectId, patch, { isPendingTrial });
    },
    [firebaseUser, projects, isPendingTrial]
  );

  const runStepMentorAnalysis = useCallback(
    async (
      projectId: string,
      recentAction: string,
      overrides?: {
        nodes?: ArgumentNode[];
        edges?: ArgumentEdge[];
        draftText?: string;
        revisionCount?: number;
        stanceGroup?: StanceGroup;
      },
      options?: { isAuto?: boolean }
    ) => {
      const project = projects.find((p) => p.id === projectId);
      if (!project || !auth.currentUser) return;
      if (isPendingTrial && trialAiCallsUsed >= TRIAL_LIMITS.maxAiCalls) {
        if (options?.isAuto) return;
        throw new Error(
          `Chế độ dùng thử chỉ hỗ trợ tối đa ${TRIAL_LIMITS.maxAiCalls} lượt AI.`
        );
      }

      const nextNodes = overrides?.nodes ?? project.nodes;
      const nextEdges = overrides?.edges ?? project.edges;
      const nextDraft = overrides?.draftText ?? project.draftText;
      const nextRevisions = overrides?.revisionCount ?? project.independentRevisionCount;
      const nextStance = overrides?.stanceGroup ?? project.stanceGroup;

      const signature = JSON.stringify({
        t: project.topicPrompt,
        s: nextStance || '',
        n: nextNodes.map((n) => `${n.id}:${n.type}:${n.title}:${n.reasoning}:${n.warrantNote ?? ''}`),
        e: nextEdges.map((e) => `${e.fromId}->${e.toId}:${e.relation}`),
        d: nextDraft,
      });

      if (options?.isAuto) {
        if (lastMentorSignatureRef.current[projectId] === signature) {
          return;
        }
        const lastAutoMs = lastAutoMentorAtRef.current[projectId] || 0;
        if (Date.now() - lastAutoMs < 60_000) {
          return;
        }
        lastAutoMentorAtRef.current[projectId] = Date.now();
      }

      setStepMentorLoadingByProject((prev) => ({ ...prev, [projectId]: true }));
      setStepMentorErrorByProject((prev) => ({ ...prev, [projectId]: null }));
      try {
        const data = await postAiJson<{
          analysis?: StepMentorAnalysis;
          aiCallsUsed?: number;
        }>(
          '/api/ai/step-mentor',
          {
            topicTitle: project.topicTitle,
            topicPrompt: project.topicPrompt,
            nodes: nextNodes,
            edges: nextEdges,
            draftText: nextDraft,
            revisionCount: nextRevisions,
            recentAction,
            stanceGroup: nextStance,
          },
          {
            getAuthToken: async () => (await auth.currentUser?.getIdToken()) ?? null,
            fallbackErrorMessage: 'Trợ lý theo bước chưa thể phân tích bài viết.',
            onQuotaUpdate: ({ aiCallsUsed }) => {
              if (typeof aiCallsUsed === 'number') setTrialAiCallsUsed(aiCallsUsed);
            },
          }
        );

        if (!data.analysis) {
          throw new Error('Trợ lý theo bước chưa thể phân tích bài viết.');
        }

        lastMentorSignatureRef.current[projectId] = signature;
        setStepMentorByProject((prev) => ({ ...prev, [projectId]: data.analysis! }));
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Trợ lý theo bước hiện chưa thể phân tích bài làm.';
        setStepMentorErrorByProject((prev) => ({ ...prev, [projectId]: msg }));
        if (!options?.isAuto) {
          throw err;
        }
      } finally {
        setStepMentorLoadingByProject((prev) => ({ ...prev, [projectId]: false }));
      }
    },
    [projects, isPendingTrial, trialAiCallsUsed]
  );

  const handleChangeStanceGroup = useCallback(
    async (projectId: string, stanceGroup: StanceGroup) => {
      const project = projects.find((p) => p.id === projectId);
      if (!project) return;
      if (project.status === 'completed') {
        throw new Error('Bài viết đã hoàn tất đánh giá và không thể đổi Nhóm Quan Điểm.');
      }
      if (project.status === 'ready_for_review') {
        throw new Error(
          'Bài viết đang ở trạng thái đã nộp cho Giáo viên. Hãy thu hồi bài nộp về riêng tư nếu em muốn đổi Nhóm Quan Điểm.'
        );
      }
      await updateEssayFields(projectId, { stanceGroup }, { isPendingTrial });
      if (autoFollowSteps && (project.draftText.trim().length > 0 || project.nodes.length > 0)) {
        void runStepMentorAnalysis(
          projectId,
          `Học sinh vừa đổi sang ${STANCE_GROUPS[stanceGroup].label}`,
          { stanceGroup },
          { isAuto: true }
        ).catch(() => {});
      }
    },
    [projects, isPendingTrial, autoFollowSteps, runStepMentorAnalysis]
  );

  const handleAddNodeFromAssistant = async (
    projectId: string,
    nodeType: NodeType,
    title: string,
    reasoning: string
  ) => {
    const project = projects.find((p) => p.id === projectId);
    if (!project) return;
    if (project.status === 'completed') {
      throw new Error('Bài viết đã hoàn tất đánh giá và đang ở chế độ chỉ đọc.');
    }
    if (isPendingTrial && project.nodes.length >= TRIAL_LIMITS.maxNodes) {
      throw new Error(
        `Chế độ dùng thử chỉ hỗ trợ tối đa ${TRIAL_LIMITS.maxNodes} nút lập luận trên bản đồ.`
      );
    }

    const newNodeId = `n-${crypto.randomUUID().slice(0, 8)}`;
    const propositionId = project.nodes.find((n) => n.type === 'proposition')?.id;
    const thesisId = project.nodes.find((n) => n.type === 'thesis')?.id;
    const targetParentId =
      nodeType === 'proposition'
        ? undefined
        : nodeType === 'thesis'
          ? propositionId
          : thesisId || propositionId;
    const newNode: ArgumentNode = {
      id: newNodeId,
      type: nodeType,
      title: title.trim().slice(0, 140) || 'Ý bổ sung từ Trợ lý',
      reasoning: reasoning.trim().slice(0, 800),
      x:
        nodeType === 'proposition' || nodeType === 'thesis'
          ? 320
          : nodeType === 'counterargument' || nodeType === 'rebuttal'
            ? 560
            : 120,
      y:
        nodeType === 'proposition'
          ? 18
          : nodeType === 'thesis'
            ? 148
            : 230 + (project.nodes.length % 3) * 110,
      linkedParagraphIndex: null,
      aiProbedCount: 0,
    };

    const nextNodes = [...project.nodes, newNode];
    const canAddEdge = !(isPendingTrial && project.edges.length >= TRIAL_LIMITS.maxEdges);
    const nextEdges: ArgumentEdge[] =
      targetParentId && canAddEdge
        ? [
            ...project.edges,
            {
              id: `e-${crypto.randomUUID().slice(0, 8)}`,
              fromId: newNodeId,
              toId: targetParentId,
              relation:
                nodeType === 'counterargument'
                  ? 'challenges'
                  : nodeType === 'rebuttal'
                    ? 'rebuts'
                    : nodeType === 'evidence'
                      ? 'evidences'
                      : 'supports',
            },
          ]
        : project.edges;

    await updateEssayFields(
      projectId,
      { nodes: nextNodes, edges: nextEdges },
      { isPendingTrial }
    );
  };

  const handleUpdateDraft = async (
    projectId: string,
    draftText: string,
    options?: { skipAutoMentor?: boolean }
  ) => {
    if (!firebaseUser) return;
    const project = projects.find((p) => p.id === projectId);
    const safeDraft = isPendingTrial
      ? draftText.slice(0, TRIAL_LIMITS.maxDraftChars)
      : draftText;
    await saveEssayDraftWithDailyLimit({
      uid: firebaseUser.uid,
      essayId: projectId,
      previousDraftText: project?.draftText ?? '',
      nextDraftText: safeDraft,
      isPendingTrial,
      enforceDailyLimit: !isAdmin,
    });
    if (!options?.skipAutoMentor && autoFollowSteps && countWords(safeDraft) >= 15) {
      void runStepMentorAnalysis(
        projectId,
        'Học sinh vừa lưu bản nháp bài viết',
        { draftText: safeDraft },
        { isAuto: true }
      ).catch(() => {});
    }
  };

  const handleSaveCheckpoint = async (projectId: string, draftText: string, note: string) => {
    const project = projects.find((p) => p.id === projectId);
    if (!project || !firebaseUser) return;
    if (isPendingTrial && project.revisions.length >= TRIAL_LIMITS.maxRevisions) {
      throw new Error(
        `Chế độ dùng thử chỉ lưu được tối đa ${TRIAL_LIMITS.maxRevisions} cột mốc sửa bài.`
      );
    }
    const safeDraft = isPendingTrial
      ? draftText.slice(0, TRIAL_LIMITS.maxDraftChars)
      : draftText;
    const revision: DraftRevision = {
      id: `rev-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: new Date().toISOString(),
      wordCount: countWords(safeDraft),
      text: safeDraft,
      note: (note || 'Học sinh tự chỉnh sửa bài viết').trim().slice(0, 180),
    };
    const nextRevisionCount = project.independentRevisionCount + 1;
    await saveEssayDraftWithDailyLimit({
      uid: firebaseUser.uid,
      essayId: projectId,
      previousDraftText: project.draftText,
      nextDraftText: safeDraft,
      extraEssayPatch: {
        revisions: [...project.revisions, revision],
        independentRevisionCount: nextRevisionCount,
      },
      isPendingTrial,
      enforceDailyLimit: !isAdmin,
    });
    if (autoFollowSteps) {
      void runStepMentorAnalysis(
        projectId,
        `Lưu cột mốc sửa bài: ${revision.note}`,
        { draftText: safeDraft, revisionCount: nextRevisionCount },
        { isAuto: true }
      ).catch(() => {});
    }
  };

  const handleSaveMap = async (
    projectId: string,
    nodes: ArgumentNode[],
    edges: ArgumentEdge[],
    options?: { skipAutoMentor?: boolean }
  ) => {
    await updateEssayFields(projectId, { nodes, edges }, { isPendingTrial });
    if (!options?.skipAutoMentor && autoFollowSteps && nodes.length >= 2) {
      void runStepMentorAnalysis(
        projectId,
        'Học sinh vừa cập nhật Bản đồ Lập luận',
        { nodes, edges },
        { isAuto: true }
      ).catch(() => {});
    }
  };

  const handleAskSocratic = async (projectId: string, studentQuestionOrGoal: string) => {
    const project = projects.find((p) => p.id === projectId);
    if (!project || !auth.currentUser) return;
    if (isPendingTrial && project.socraticHistory.length >= TRIAL_LIMITS.maxSocraticSessions) {
      throw new Error(
        `Chế độ dùng thử chỉ cho phép tối đa ${TRIAL_LIMITS.maxSocraticSessions} phiên gợi mở Socrates.`
      );
    }

    const data = await postAiJson<{
      interaction?: SocraticInteraction;
      aiCallsUsed?: number;
    }>(
      '/api/ai/scaffold',
      {
        topicPrompt: project.topicPrompt,
        nodes: project.nodes,
        edges: project.edges,
        draftText: project.draftText,
        studentQuestionOrGoal,
        stanceGroup: project.stanceGroup,
      },
      {
        getAuthToken: async () => (await auth.currentUser?.getIdToken()) ?? null,
        fallbackErrorMessage: 'Không thể tạo câu hỏi gợi mở Socrates.',
        onQuotaUpdate: ({ aiCallsUsed }) => {
          if (typeof aiCallsUsed === 'number') setTrialAiCallsUsed(aiCallsUsed);
        },
      }
    );

    if (!data.interaction) {
      throw new Error('Không thể tạo câu hỏi gợi mở Socrates.');
    }

    await updateEssayFields(
      projectId,
      {
        socraticHistory: [data.interaction, ...project.socraticHistory],
      },
      { isPendingTrial }
    );
  };

  const handleProbeNode = async (projectId: string, nodeId: string) => {
    const project = projects.find((p) => p.id === projectId);
    const targetNode = project?.nodes.find((n) => n.id === nodeId);
    if (!project || !targetNode || !auth.currentUser) {
      throw new Error('Không tìm thấy nút lập luận để chất vấn.');
    }

    const data = await postAiJson<{
      probe?: {
        diagnosticSummary: string;
        probeQuestion: string;
        pedagogicalGoal: string;
        suggestedFollowUpNodeType: 'claim' | 'evidence' | 'counterargument' | 'rebuttal';
      };
      interaction?: SocraticInteraction;
      aiCallsUsed?: number;
    }>(
      '/api/ai/probe-node',
      {
        topicPrompt: project.topicPrompt,
        targetNode,
        nodes: project.nodes,
        edges: project.edges,
      },
      {
        getAuthToken: async () => (await auth.currentUser?.getIdToken()) ?? null,
        fallbackErrorMessage: 'Không thể chất vấn nút lập luận.',
        onQuotaUpdate: ({ aiCallsUsed }) => {
          if (typeof aiCallsUsed === 'number') setTrialAiCallsUsed(aiCallsUsed);
        },
      }
    );

    if (!data.probe || !data.interaction) {
      throw new Error('Không thể chất vấn nút lập luận.');
    }

    const updatedNodes = project.nodes.map((n) =>
      n.id === nodeId ? { ...n, aiProbedCount: n.aiProbedCount + 1 } : n
    );

    const nextHistory =
      isPendingTrial && project.socraticHistory.length >= TRIAL_LIMITS.maxSocraticSessions
        ? project.socraticHistory
        : [data.interaction, ...project.socraticHistory];

    await updateEssayFields(
      projectId,
      {
        nodes: updatedNodes,
        socraticHistory: nextHistory,
      },
      { isPendingTrial }
    );

    return data.probe;
  };

  const handleSuggestTopics = useCallback(
    async (interestOrArea: string, existingTopics: string[]): Promise<SuggestedTopicItem[]> => {
      if (!auth.currentUser) {
        throw new Error('Vui lòng đăng nhập để sử dụng gợi ý chủ đề bằng AI.');
      }
      const data = await postAiJson<{
        topics?: SuggestedTopicItem[];
        aiCallsUsed?: number;
      }>(
        '/api/ai/suggest-topics',
        { interestOrArea, existingTopics },
        {
          getAuthToken: async () => (await auth.currentUser?.getIdToken()) ?? null,
          fallbackErrorMessage: 'Hiện không thể gợi ý chủ đề nghị luận mới.',
          onQuotaUpdate: ({ aiCallsUsed }) => {
            if (typeof aiCallsUsed === 'number') setTrialAiCallsUsed(aiCallsUsed);
          },
        }
      );
      if (!Array.isArray(data.topics)) {
        throw new Error('Hiện không thể gợi ý chủ đề nghị luận mới.');
      }
      return data.topics;
    },
    []
  );

  const handleSuggestWritingIdeas = useCallback(
    async (
      projectId: string,
      draftText: string,
      stuckNote?: string
    ): Promise<WritingIdeaSuggestionResult> => {
      const project = projects.find((p) => p.id === projectId);
      if (!project || !auth.currentUser) {
        throw new Error('Không tìm thấy bài viết đang mở để gợi ý ý tưởng.');
      }
      const data = await postAiJson<{
        suggestion?: WritingIdeaSuggestionResult;
        aiCallsUsed?: number;
      }>(
        '/api/ai/suggest-ideas',
        {
          topicTitle: project.topicTitle,
          topicPrompt: project.topicPrompt,
          nodes: project.nodes,
          draftText,
          stuckNote,
          stanceGroup: project.stanceGroup,
        },
        {
          getAuthToken: async () => (await auth.currentUser?.getIdToken()) ?? null,
          fallbackErrorMessage: 'Hiện không thể gợi ý ý tưởng viết tiếp.',
          onQuotaUpdate: ({ aiCallsUsed }) => {
            if (typeof aiCallsUsed === 'number') setTrialAiCallsUsed(aiCallsUsed);
          },
        }
      );
      if (!data.suggestion) {
        throw new Error('Hiện không thể gợi ý ý tưởng viết tiếp.');
      }
      return data.suggestion;
    },
    [projects]
  );

  const handleGenerateThesisQuestions = useCallback(
    async (projectId: string, node: ArgumentNode): Promise<ThesisAssumptionCheck[]> => {
      const project = projects.find((p) => p.id === projectId);
      if (!project || !auth.currentUser) {
        throw new Error('Không tìm thấy bài viết hoặc nút Luận điểm để đặt câu hỏi.');
      }
      const data = await postAiJson<{
        checks?: ThesisAssumptionCheck[];
        aiCallsUsed?: number;
      }>(
        '/api/ai/thesis-questions',
        {
          topicPrompt: project.topicPrompt,
          nodeType: node.type,
          nodeTitle: node.title,
          nodeReasoning: node.reasoning,
          warrantNote: node.warrantNote,
          existingQuestions: (node.assumptionChecks || []).map((c) => c.question),
        },
        {
          getAuthToken: async () => (await auth.currentUser?.getIdToken()) ?? null,
          fallbackErrorMessage: 'Hiện không thể đặt câu hỏi kiểm chứng cho Luận điểm.',
          onQuotaUpdate: ({ aiCallsUsed }) => {
            if (typeof aiCallsUsed === 'number') setTrialAiCallsUsed(aiCallsUsed);
          },
        }
      );
      if (!Array.isArray(data.checks)) {
        throw new Error('Hiện không thể đặt câu hỏi kiểm chứng cho Luận điểm.');
      }
      return data.checks;
    },
    [projects]
  );

  const handleRateAssumption = useCallback(
    async (
      projectId: string,
      node: ArgumentNode,
      check: ThesisAssumptionCheck,
      studentAnswer: string
    ): Promise<AssumptionRating> => {
      const project = projects.find((p) => p.id === projectId);
      if (!project || !auth.currentUser) {
        throw new Error('Không tìm thấy bài viết để chấm độ chính xác giả định.');
      }
      const data = await postAiJson<{
        rating?: AssumptionRating;
        aiCallsUsed?: number;
      }>(
        '/api/ai/rate-assumption',
        {
          topicPrompt: project.topicPrompt,
          nodeTitle: node.title,
          nodeReasoning: node.reasoning,
          targetAssumption: check.targetAssumption,
          question: check.question,
          studentAnswer,
        },
        {
          getAuthToken: async () => (await auth.currentUser?.getIdToken()) ?? null,
          fallbackErrorMessage: 'Hiện không thể chấm độ chính xác của giả định.',
          onQuotaUpdate: ({ aiCallsUsed }) => {
            if (typeof aiCallsUsed === 'number') setTrialAiCallsUsed(aiCallsUsed);
          },
        }
      );
      if (!data.rating) {
        throw new Error('Hiện không thể chấm độ chính xác của giả định.');
      }
      return data.rating;
    },
    [projects]
  );

  const handleSaveGuidedMap = useCallback(
    async (projectId: string, guidedMap: GuidedQuestionMap) => {
      await updateEssayFields(projectId, { guidedMap }, { isPendingTrial });
    },
    [isPendingTrial]
  );

  const handleGenerateAiGuidedMap = useCallback(
    async (
      projectId: string,
      completedAnswers: Array<{ stageLabel: string; bigQuestion: string; bigAnswer: string }>
    ): Promise<GuidedQuestionMap> => {
      const project = projects.find((p) => p.id === projectId);
      if (!project || !auth.currentUser) {
        throw new Error('Không tìm thấy bài viết để tạo sơ đồ câu hỏi dẫn dắt.');
      }
      const data = await postAiJson<{
        guidedMap?: GuidedQuestionMap;
        aiCallsUsed?: number;
      }>(
        '/api/ai/guided-mindmap',
        {
          topicTitle: project.topicTitle,
          topicPrompt: project.topicPrompt,
          stanceGroup: project.stanceGroup ?? null,
          completedAnswers,
        },
        {
          getAuthToken: async () => (await auth.currentUser?.getIdToken()) ?? null,
          fallbackErrorMessage: 'Hiện chưa thể tạo sơ đồ câu hỏi dẫn dắt bằng AI.',
          onQuotaUpdate: ({ aiCallsUsed }) => {
            if (typeof aiCallsUsed === 'number') setTrialAiCallsUsed(aiCallsUsed);
          },
        }
      );
      if (!data.guidedMap) {
        throw new Error('Hiện chưa thể tạo sơ đồ câu hỏi dẫn dắt bằng AI.');
      }
      return data.guidedMap;
    },
    [projects]
  );

  const handleSuggestTopicEvidence = useCallback(
    async (params: {
      topicTitle: string;
      topicPrompt: string;
      stanceGroup?: StanceGroup;
      focusStageLabel?: string;
    }): Promise<TopicEvidenceSuggestion[]> => {
      if (!auth.currentUser) {
        throw new Error('Em cần đăng nhập để sử dụng tính năng gợi ý bằng chứng AI.');
      }
      const data = await postAiJson<{
        evidences?: TopicEvidenceSuggestion[];
        aiCallsUsed?: number;
      }>(
        '/api/ai/suggest-evidence',
        {
          topicTitle: params.topicTitle,
          topicPrompt: params.topicPrompt,
          stanceGroup: params.stanceGroup ?? null,
          focusStageLabel: params.focusStageLabel ?? '',
        },
        {
          getAuthToken: async () => (await auth.currentUser?.getIdToken()) ?? null,
          fallbackErrorMessage: 'Hiện chưa thể tạo gợi ý bằng chứng cho đề này.',
          onQuotaUpdate: ({ aiCallsUsed }) => {
            if (typeof aiCallsUsed === 'number') setTrialAiCallsUsed(aiCallsUsed);
          },
        }
      );
      return Array.isArray(data.evidences) ? data.evidences : [];
    },
    []
  );

  const handleReviewGuidedAnswer = useCallback(
    async (params: {
      topicTitle: string;
      topicPrompt: string;
      stanceGroup?: StanceGroup;
      stageLabel: string;
      question: string;
      studentAnswer: string;
      currentNodeType?: GuidedAssignableNodeType;
      subAnswersSummary?: string;
    }): Promise<GuidedAnswerReview> => {
      if (!auth.currentUser) {
        throw new Error('Em cần đăng nhập để AI nhận xét câu trả lời.');
      }
      const data = await postAiJson<{
        review?: GuidedAnswerReview;
        aiCallsUsed?: number;
      }>(
        '/api/ai/review-guided-answer',
        {
          topicTitle: params.topicTitle,
          topicPrompt: params.topicPrompt,
          stanceGroup: params.stanceGroup ?? null,
          stageLabel: params.stageLabel,
          question: params.question,
          studentAnswer: params.studentAnswer,
          currentNodeType: params.currentNodeType ?? null,
          subAnswersSummary: params.subAnswersSummary ?? '',
        },
        {
          getAuthToken: async () => (await auth.currentUser?.getIdToken()) ?? null,
          fallbackErrorMessage: 'Hiện chưa thể nhận xét câu trả lời lúc này.',
          onQuotaUpdate: ({ aiCallsUsed }) => {
            if (typeof aiCallsUsed === 'number') setTrialAiCallsUsed(aiCallsUsed);
          },
        }
      );
      if (!data.review) {
        throw new Error('Hiện chưa thể nhận xét câu trả lời lúc này.');
      }
      return data.review;
    },
    []
  );

  // Kho Tri Thức: Nếu Firestore chưa có thẻ nào thì hiển thị bộ 6 thẻ chuẩn đã phê duyệt mặc định
  const effectiveKnowledgeCards = useMemo<KnowledgeCard[]>(
    () => (firestoreKnowledgeCards.length > 0 ? firestoreKnowledgeCards : STARTER_KNOWLEDGE_CARDS),
    [firestoreKnowledgeCards]
  );

  // Chỉ các thẻ ĐÃ PHÊ DUYỆT mới được hiển thị cho học sinh và gửi sang AI (chỉ đọc)
  const approvedKnowledgeCards = useMemo<KnowledgeCard[]>(
    () => effectiveKnowledgeCards.filter((c) => c.status === 'approved'),
    [effectiveKnowledgeCards]
  );

  const handleSaveKnowledgeCard = useCallback(
    async (payload: {
      id?: string;
      skillCode: string;
      branch: KnowledgeBranch;
      title: string;
      summary: string;
      coreRule: string;
      example: string;
      commonMistake: string;
      status: KnowledgeCardStatus;
    }) => {
      if (!firebaseUser || !isEducatorOrAdmin) {
        throw new Error('Chỉ Giáo viên hoặc Quản trị viên mới được chỉnh sửa thẻ kiến thức chuẩn.');
      }
      await saveKnowledgeCardInFirestore(
        firebaseUser.uid,
        profile?.displayName || firebaseUser.displayName || 'Giáo viên IdeaFlow',
        payload
      );
    },
    [firebaseUser, isEducatorOrAdmin, profile?.displayName]
  );

  const handleToggleKnowledgeApproval = useCallback(
    async (cardId: string, nextStatus: KnowledgeCardStatus) => {
      if (!firebaseUser || !isEducatorOrAdmin) {
        throw new Error('Chỉ Giáo viên hoặc Quản trị viên mới được phê duyệt thẻ kiến thức.');
      }
      await toggleKnowledgeCardStatusInFirestore(
        firebaseUser.uid,
        profile?.displayName || firebaseUser.displayName || 'Giáo viên IdeaFlow',
        cardId,
        nextStatus
      );
    },
    [firebaseUser, isEducatorOrAdmin, profile?.displayName]
  );

  const handleDeleteKnowledgeCard = useCallback(
    async (cardId: string) => {
      if (!firebaseUser || !isEducatorOrAdmin) {
        throw new Error('Chỉ Giáo viên hoặc Quản trị viên mới được xóa thẻ kiến thức.');
      }
      await deleteKnowledgeCardInFirestore(cardId);
    },
    [firebaseUser, isEducatorOrAdmin]
  );

  const handleSeedStarterKnowledgeCards = useCallback(async () => {
    if (!firebaseUser || !isEducatorOrAdmin) {
      throw new Error('Chỉ Giáo viên hoặc Quản trị viên mới được nạp bộ thẻ kiến thức chuẩn.');
    }
    return seedStarterKnowledgeCardsToFirestore(
      firebaseUser.uid,
      profile?.displayName || firebaseUser.displayName || 'Giáo viên IdeaFlow',
      STARTER_KNOWLEDGE_CARDS
    );
  }, [firebaseUser, isEducatorOrAdmin, profile?.displayName]);

  // AI chỉ đọc danh sách thẻ đã phê duyệt để gợi ý mã kĩ năng phù hợp, không bao giờ tự sửa kiến thức chuẩn
  const handleRecommendKnowledgeCard = useCallback(
    async (context: KnowledgeRecommendContext): Promise<KnowledgeRecommendation | null> => {
      if (approvedKnowledgeCards.length === 0) return null;

      const buildFallback = (): KnowledgeRecommendation | null => {
        const picked = pickFallbackApprovedCard(approvedKnowledgeCards, {
          stageLabel: context.stageLabel,
          currentQuestion: context.currentQuestion,
          currentText: context.currentText,
          workspaceContext: context.workspaceContext,
        });
        if (!picked) return null;
        return {
          cardId: picked.card.id,
          skillCode: picked.card.skillCode,
          detectedDifficulty: picked.detectedDifficulty,
          reason: picked.reason,
          triggerType: context.triggerType,
          source: 'fallback',
          recommendedAt: new Date().toISOString(),
        };
      };

      // Khi bộ đếm nghỉ 30 giây kích hoạt, chọn thẻ kiến thức chuẩn hoàn toàn cục bộ (0 lượt gọi Gemini API).
      // Chỉ gọi API /api/ai/recommend-knowledge khi học sinh chủ động bấm nút yêu cầu AI gợi ý.
      if (!auth.currentUser || context.triggerType === 'idle_30s') {
        return buildFallback();
      }

      try {
        const data = await postAiJson<{
          recommendation?: KnowledgeRecommendation;
          aiCallsUsed?: number;
        }>(
          '/api/ai/recommend-knowledge',
          {
            topicTitle: context.topicTitle,
            topicPrompt: context.topicPrompt,
            workspaceContext: context.workspaceContext,
            stageLabel: context.stageLabel,
            currentQuestion: context.currentQuestion,
            currentText: context.currentText,
            triggerType: context.triggerType,
            approvedCards: approvedKnowledgeCards.map((c) => ({
              id: c.id,
              skillCode: c.skillCode,
              branch: c.branch,
              title: c.title,
              summary: c.summary,
              status: 'approved',
            })),
          },
          {
            getAuthToken: async () => (await auth.currentUser?.getIdToken()) ?? null,
            fallbackErrorMessage: 'Hiện không thể đề xuất thẻ kiến thức phù hợp.',
            onQuotaUpdate: ({ aiCallsUsed }) => {
              if (typeof aiCallsUsed === 'number') setTrialAiCallsUsed(aiCallsUsed);
            },
          }
        );
        if (
          data.recommendation &&
          approvedKnowledgeCards.some((c) => c.id === data.recommendation?.cardId)
        ) {
          return data.recommendation;
        }
        return buildFallback();
      } catch {
        return buildFallback();
      }
    },
    [approvedKnowledgeCards]
  );

  // --- 4-Stage IdeaFlow Practice Engine Handlers ---
  const handleSavePracticeSession = useCallback(
    async (projectId: string, practiceSession: IdeaFlowPracticeSession) => {
      await updateEssayFields(projectId, { practiceSession }, { isPendingTrial });
    },
    [isPendingTrial]
  );

  const callPracticeApi = useCallback(
    async <TResponse,>(
      endpoint: string,
      payload: unknown,
      fallbackError: string,
      options?: { bypassClientDedup?: boolean }
    ): Promise<TResponse> => {
      if (!auth.currentUser) {
        throw new Error('Vui lòng đăng nhập để sử dụng công cụ Luyện Tư Duy.');
      }
      if (isPendingTrial && trialAiCallsUsed >= TRIAL_LIMITS.maxAiCalls) {
        throw new Error(
          `Chế độ dùng thử chỉ hỗ trợ tối đa ${TRIAL_LIMITS.maxAiCalls} lượt AI.`
        );
      }
      return postAiJson<TResponse>(endpoint, payload, {
        getAuthToken: async () => (await auth.currentUser?.getIdToken()) ?? null,
        fallbackErrorMessage: fallbackError,
        bypassClientDedup: options?.bypassClientDedup,
        onQuotaUpdate: ({ aiCallsUsed }) => {
          if (typeof aiCallsUsed === 'number') setTrialAiCallsUsed(aiCallsUsed);
        },
      });
    },
    [isPendingTrial, trialAiCallsUsed]
  );

  const handlePracticeStage1 = useCallback(
    async (params: { topicPrompt: string; stanceGroup?: StanceGroup }) => {
      const data = await callPracticeApi<{
        problemAnalysis: PracticeProblemAnalysis;
        diagnosticQuiz: PracticeDiagnosticQuestion[];
        suggestedBranches?: PracticeThinkingBranch[];
      }>(
        '/api/ai/practice/stage1',
        params,
        'Hiện không thể phân tích đề bài cho Giai đoạn 1.'
      );
      return {
        problemAnalysis: data.problemAnalysis,
        diagnosticQuiz: data.diagnosticQuiz,
        suggestedBranches: data.suggestedBranches,
      };
    },
    [callPracticeApi]
  );

  const handlePracticeStage2 = useCallback(
    async (params: {
      topicPrompt: string;
      problemAnalysis: PracticeProblemAnalysis;
      studentRestatement: string;
      stanceGroup?: StanceGroup;
      regenerate?: boolean;
    }) => {
      const data = await callPracticeApi<{ branches: PracticeThinkingBranch[] }>(
        '/api/ai/practice/stage2',
        params,
        'Hiện không thể tạo các nhánh tư duy cho Giai đoạn 2.',
        { bypassClientDedup: Boolean(params.regenerate) }
      );
      return data.branches;
    },
    [callPracticeApi]
  );

  const handlePracticeStage3Question = useCallback(
    async (params: {
      topicPrompt: string;
      problemAnalysis?: PracticeProblemAnalysis;
      studentRestatement?: string;
      branch: {
        direction: PracticeDirectionId;
        title: string;
        guidingHint?: string;
        targetQuestionCount: number;
        answeredSummaries: Array<{ prompt: string; format: string; studentAnswer: string }>;
      };
      masteredAspects: string[];
      mustIncludeSelfExpression: boolean;
    }) => {
      const data = await callPracticeApi<{ question: PracticeAdaptiveQuestion }>(
        '/api/ai/practice/stage3-question',
        params,
        'Hiện không thể tạo câu hỏi thích ứng cho nhánh này.'
      );
      return data.question;
    },
    [callPracticeApi]
  );

  const handlePracticeStage4Analyze = useCallback(
    async (params: {
      topicPrompt: string;
      problemAnalysis?: PracticeProblemAnalysis;
      studentRestatement?: string;
      branch: {
        direction: PracticeDirectionId;
        title: string;
        targetQuestionCount: number;
        answeredSummaries: Array<{ prompt: string; format: string; studentAnswer: string }>;
      };
      question: {
        questionType: PracticeQuestionType;
        format: PracticeQuestionFormat;
        prompt: string;
        expectedReference?: string;
      };
      studentAnswerSummary: string;
      masteredAspects: string[];
      remainingSlots: number;
      hasSelfExpressionTask: boolean;
      currentSupportLevel: SupportLevel;
      clarificationTurns: number;
    }) => {
      const data = await callPracticeApi<{
        analysis: PracticeAnswerAnalysis;
        strategyDecision?: PracticeStrategyDecision;
        conciseFeedback?: PracticeConciseFeedback;
        branchMastered: boolean;
        nextQuestion: PracticeAdaptiveQuestion | null;
      }>(
        '/api/ai/practice/stage4-analyze',
        params,
        'Hiện không thể phân tích câu trả lời lúc này.'
      );
      return {
        analysis: data.analysis,
        strategyDecision: data.strategyDecision,
        conciseFeedback: data.conciseFeedback,
        branchMastered: data.branchMastered,
        nextQuestion: data.nextQuestion,
      };
    },
    [callPracticeApi]
  );

  const handlePracticeSupportStep = useCallback(
    async (params: {
      topicPrompt: string;
      branchTitle: string;
      currentQuestion: string;
      currentDraft?: string;
      targetLevel: SupportLevel;
      previousSupports?: Array<{ level: number; content: string }>;
    }) => {
      const data = await callPracticeApi<{ supportStep: PracticeSupportStep }>(
        '/api/ai/practice/support-step',
        params,
        'Hiện không thể tạo nội dung hỗ trợ thích ứng lúc này.'
      );
      return data.supportStep;
    },
    [callPracticeApi]
  );

  const handlePracticeSuggestPhrasing = useCallback(
    async (params: {
      topicPrompt: string;
      branchTitle: string;
      studentIdeaText: string;
    }) => {
      const data = await callPracticeApi<{
        suggestion: { suggestedText: string; rationale: string };
      }>(
        '/api/ai/practice/suggest-phrasing',
        params,
        'Hiện không thể tạo gợi ý diễn đạt lúc này.'
      );
      return data.suggestion;
    },
    [callPracticeApi]
  );

  // --- Tavily-Powered Evidence Explorer Handler ---
  const handleExploreEvidence = useCallback(
    async (params: {
      topic: string;
      stanceGroup?: StanceGroup;
      recencyFilter: EvidenceRecencyFilter;
      sourceFilter: EvidenceSourceFilter;
      forceRefresh?: boolean;
    }): Promise<EvidenceExplorerResult> => {
      if (!auth.currentUser) {
        throw new Error('Vui lòng đăng nhập để sử dụng công cụ Khám Phá Bằng Chứng.');
      }
      if (isPendingTrial && trialAiCallsUsed >= TRIAL_LIMITS.maxAiCalls) {
        throw new Error(
          `Chế độ dùng thử chỉ hỗ trợ tối đa ${TRIAL_LIMITS.maxAiCalls} lượt nghiên cứu AI.`
        );
      }
      const data = await postAiJson<{ result: EvidenceExplorerResult }>(
        '/api/evidence/explore',
        {
          topic: params.topic,
          stanceGroup: params.stanceGroup,
          recencyFilter: params.recencyFilter,
          sourceFilter: params.sourceFilter,
          forceRefresh: Boolean(params.forceRefresh),
        },
        {
          getAuthToken: async () => (await auth.currentUser?.getIdToken()) ?? null,
          fallbackErrorMessage: 'Hiện không thể tìm kiếm và tổng hợp bằng chứng lúc này.',
          bypassClientDedup: Boolean(params.forceRefresh),
          onQuotaUpdate: ({ aiCallsUsed }) => {
            if (typeof aiCallsUsed === 'number') setTrialAiCallsUsed(aiCallsUsed);
          },
        }
      );
      return data.result;
    },
    [isPendingTrial, trialAiCallsUsed]
  );

  const handleRespondSocratic = async (
    projectId: string,
    interactionId: string,
    questionId: string,
    studentResponse: string
  ) => {
    const project = projects.find((p) => p.id === projectId);
    if (!project) return;
    const trimmed = studentResponse.trim();
    if (!trimmed) return;

    const updatedHistory = project.socraticHistory.map((item) => {
      if (item.id !== interactionId) return item;
      return {
        ...item,
        questions: item.questions.map((q) =>
          q.id === questionId ? { ...q, studentResponse: trimmed } : q
        ),
      };
    });

    await updateEssayFields(
      projectId,
      { socraticHistory: updatedHistory },
      { isPendingTrial }
    );
  };

  const handleConvertReflectionToNode = async (
    projectId: string,
    interactionId: string,
    questionId: string,
    nodeType: NodeType,
    title: string,
    reasoning: string
  ) => {
    const targetProject = projects.find((p) => p.id === projectId);
    if (!targetProject) return;
    if (isPendingTrial && targetProject.nodes.length >= TRIAL_LIMITS.maxNodes) {
      throw new Error(
        `Chế độ dùng thử chỉ hỗ trợ tối đa ${TRIAL_LIMITS.maxNodes} nút lập luận trên bản đồ.`
      );
    }

    const newNodeId = `n-${crypto.randomUUID().slice(0, 8)}`;
    const propositionId = targetProject.nodes.find((n) => n.type === 'proposition')?.id;
    const thesisId = targetProject.nodes.find((n) => n.type === 'thesis')?.id;
    const targetParentId =
      nodeType === 'proposition'
        ? undefined
        : nodeType === 'thesis'
          ? propositionId
          : thesisId || propositionId;
    const newNode: ArgumentNode = {
      id: newNodeId,
      type: nodeType,
      title,
      reasoning,
      x:
        nodeType === 'proposition' || nodeType === 'thesis'
          ? 320
          : nodeType === 'counterargument' || nodeType === 'rebuttal'
            ? 560
            : 120,
      y:
        nodeType === 'proposition'
          ? 18
          : nodeType === 'thesis'
            ? 148
            : 230 + (targetProject.nodes.length % 3) * 110,
      linkedParagraphIndex: null,
      aiProbedCount: 0,
    };

    const nextNodes = [...targetProject.nodes, newNode];
    const canAddEdge = !(isPendingTrial && targetProject.edges.length >= TRIAL_LIMITS.maxEdges);
    const nextEdges: ArgumentEdge[] =
      targetParentId && canAddEdge
        ? [
            ...targetProject.edges,
            {
              id: `e-${crypto.randomUUID().slice(0, 8)}`,
              fromId: newNodeId,
              toId: targetParentId,
              relation:
                nodeType === 'counterargument'
                  ? 'challenges'
                  : nodeType === 'rebuttal'
                    ? 'rebuts'
                    : nodeType === 'evidence'
                      ? 'evidences'
                      : 'supports',
            },
          ]
        : targetProject.edges;

    const nextHistory = targetProject.socraticHistory.map((item) => {
      if (item.id !== interactionId) return item;
      return {
        ...item,
        questions: item.questions.map((q) =>
          q.id === questionId
            ? { ...q, studentResponse: reasoning, convertedToNodeId: newNodeId }
            : q
        ),
      };
    });

    await updateEssayFields(
      projectId,
      {
        nodes: nextNodes,
        edges: nextEdges,
        socraticHistory: nextHistory,
      },
      { isPendingTrial }
    );
  };

  const handleCreateClassGroup = async (payload: {
    name: string;
    description?: string;
    customCode?: string;
  }): Promise<ClassGroup> => {
    if (!firebaseUser || !canAccessEducatorFeedback) {
      throw new Error('Chỉ Giáo viên hoặc Quản trị viên có quyền Giáo viên mới có thể tạo Nhóm Lớp.');
    }
    return createClassGroup(
      firebaseUser.uid,
      profile?.displayName || firebaseUser.displayName || 'Giáo viên IdeaFlow',
      payload
    );
  };

  const handleDeleteClassGroup = async (classId: string) => {
    if (!firebaseUser || !canAccessEducatorFeedback) return;
    await deleteClassGroup(classId);
  };

  const handleRemoveClassMember = async (enrollmentId: string) => {
    if (!firebaseUser) return;
    await leaveClassGroup(enrollmentId);
  };

  const handleJoinClassGroup = async (joinCode: string): Promise<ClassEnrollment> => {
    if (!firebaseUser) {
      throw new Error('Vui lòng đăng nhập để tham gia Nhóm Lớp.');
    }
    return joinClassGroupByCode(
      firebaseUser.uid,
      profile?.displayName || firebaseUser.displayName || 'Học sinh IdeaFlow',
      joinCode
    );
  };

  const handleLeaveClassGroup = async (enrollmentId: string) => {
    if (!firebaseUser) return;
    await leaveClassGroup(enrollmentId);
  };

  const handleSubmitForTeacherReview = async (
    projectId: string,
    draftText: string,
    payload: { enrollment: ClassEnrollment; submissionNote: string }
  ) => {
    if (!firebaseUser) return;
    const project = projects.find((p) => p.id === projectId);
    if (!project) return;
    if (project.status === 'completed') {
      throw new Error('Bài viết này đã được giáo viên hoàn tất đánh giá.');
    }
    if (!payload.enrollment || !payload.enrollment.classId || !payload.enrollment.teacherId) {
      throw new Error('Em cần tham gia và chọn một Nhóm Lớp cụ thể trước khi nộp bài cho Giáo viên.');
    }
    if (
      project.stanceGroup !== 'agree' &&
      project.stanceGroup !== 'disagree' &&
      project.stanceGroup !== 'neutral'
    ) {
      throw new Error(
        'Em cần chọn một Nhóm Quan Điểm (Đồng tình, Phản đối hoặc Trung lập) cho Luận đề này trước khi nộp bài cho Giáo viên.'
      );
    }
    const safeDraft = isPendingTrial
      ? draftText.slice(0, TRIAL_LIMITS.maxDraftChars)
      : draftText;
    if (!safeDraft.trim() && project.nodes.length === 0) {
      throw new Error('Vui lòng viết bài hoặc dựng Bản đồ Lập luận trước khi nộp cho Giáo viên.');
    }
    if (safeDraft !== project.draftText) {
      await saveEssayDraftWithDailyLimit({
        uid: firebaseUser.uid,
        essayId: projectId,
        previousDraftText: project.draftText,
        nextDraftText: safeDraft,
        isPendingTrial,
        enforceDailyLimit: !isAdmin,
      });
    }
    await submitEssayForTeacherReview(projectId, {
      classGroupId: payload.enrollment.classId,
      classGroupName: payload.enrollment.className,
      targetTeacherId: payload.enrollment.teacherId,
      targetTeacherName: payload.enrollment.teacherName,
      submissionNote: payload.submissionNote,
      stanceGroup: project.stanceGroup,
    });
  };

  const handleWithdrawSubmission = async (projectId: string) => {
    const project = projects.find((p) => p.id === projectId);
    if (!project) return;
    if (project.status === 'completed') {
      throw new Error('Bài viết đã được giáo viên chốt điểm, không thể thu hồi.');
    }
    await withdrawEssaySubmission(projectId);
  };

  const handleAddComment = async (
    projectId: string,
    payload: {
      authorName: string;
      targetType: 'general' | 'node' | 'paragraph';
      targetId?: string;
      comment: string;
    }
  ) => {
    const project =
      projects.find((p) => p.id === projectId) ||
      submittedEssays.find((p) => p.id === projectId);
    if (!project) return;

    const newComment: EducatorComment = {
      id: `com-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: new Date().toISOString(),
      authorName: (payload.authorName || profile?.displayName || 'Giáo viên IdeaFlow')
        .trim()
        .slice(0, 80),
      targetType: payload.targetType,
      targetId: payload.targetId,
      comment: payload.comment.trim(),
      status: 'open',
    };

    await updateEssayFields(projectId, {
      educatorComments: [newComment, ...project.educatorComments],
    });
  };

  const handleResolveComment = async (
    projectId: string,
    commentId: string,
    status: 'open' | 'resolved'
  ) => {
    const project =
      projects.find((p) => p.id === projectId) ||
      submittedEssays.find((p) => p.id === projectId);
    if (!project) return;

    const updatedComments = project.educatorComments.map((c) =>
      c.id === commentId ? { ...c, status } : c
    );

    await updateEssayFields(projectId, { educatorComments: updatedComments });
  };

  const handleSubmitRubric = async (
    projectId: string,
    rubricInput: Omit<RubricEvaluation, 'evaluatedAt'>
  ) => {
    const project =
      projects.find((p) => p.id === projectId) ||
      submittedEssays.find((p) => p.id === projectId);
    if (!project) return;

    const rubric: RubricEvaluation = {
      ...rubricInput,
      evaluatedAt: new Date().toISOString(),
    };
    const total =
      rubric.thesisClarity +
      rubric.causalReasoning +
      rubric.evidenceIntegration +
      rubric.counterargumentDepth;
    const computedPostScore = Math.round((total / 16) * 100);

    await updateEssayFields(projectId, {
      rubric,
      postTestScore: computedPostScore,
      status: 'completed',
    });

    const probesAnswered = project.socraticHistory.reduce(
      (sum, item) => sum + item.questions.filter((q) => Boolean(q.studentResponse)).length,
      0
    );

    await upsertResearchTrialInFirestore(`live-${project.id}`, {
      participantCode: project.studentId,
      cohort: project.cohortGroup,
      topicCategory: project.topicCategory,
      preScore: project.preTestScore,
      postScore: computedPostScore,
      thesisScore: rubric.thesisClarity,
      evidenceScore: rubric.evidenceIntegration,
      counterargumentScore: rubric.counterargumentDepth,
      rebuttalScore: rubric.causalReasoning,
      socraticProbesAnswered: probesAnswered,
      mapNodesCreated: project.nodes.length,
      independentRevisions: project.independentRevisionCount,
      studentAuthoredPercent: 100,
    });
  };

  const handleLogTrial = async (payload: {
    participantCode: string;
    cohort: 'treatment' | 'control';
    topicCategory: string;
    preScore: number;
    postScore: number;
    thesisScore: number;
    evidenceScore: number;
    counterargumentScore: number;
    rebuttalScore: number;
    socraticProbesAnswered: number;
    mapNodesCreated: number;
    independentRevisions: number;
    studentAuthoredPercent: number;
  }) => {
    const id = `tr-${crypto.randomUUID().slice(0, 6)}`;
    await upsertResearchTrialInFirestore(id, payload);
  };

  const pendingUserCount = allUsers.filter(
    (u) => u.role === 'student' && u.approvalStatus === 'pending'
  ).length;
  const awaitingTeacherReviewCount = submittedEssays.filter(
    (e) => e.status === 'ready_for_review'
  ).length;
  const trialEssayQuotaReached = isPendingTrial && projects.length >= TRIAL_LIMITS.maxEssays;

  const navItems: Array<{
    id: WorkspaceTab;
    label: string;
    badgeCount?: number;
    icon: typeof BookOpen;
  }> = isTeacher
    ? [
        {
          id: 'educator',
          label: 'Phản Hồi Học Sinh',
          badgeCount: awaitingTeacherReviewCount,
          icon: MessageSquareText,
        },
        { id: 'evidence', label: 'Khám Phá Bằng Chứng', icon: FileSearch },
        { id: 'knowledge', label: 'Kho Tri Thức', icon: BookOpenCheck },
        { id: 'research', label: 'Nghiên Cứu Khoa Học', icon: FlaskConical },
      ]
    : [
        { id: 'studio', label: 'Góc Học Sinh', icon: BookOpen },
        { id: 'practice', label: 'Luyện Tư Duy', icon: Compass },
        { id: 'map', label: 'Bản Đồ Lập Luận', icon: GitBranch },
        { id: 'evidence', label: 'Khám Phá Bằng Chứng', icon: FileSearch },
        { id: 'knowledge', label: 'Kho Tri Thức', icon: BookOpenCheck },
        ...(isAdmin
          ? [
              ...(adminHasTeacherPermission
                ? [
                    {
                      id: 'educator' as const,
                      label: 'Phản Hồi Học Sinh',
                      badgeCount: awaitingTeacherReviewCount,
                      icon: MessageSquareText,
                    },
                  ]
                : []),
              { id: 'research' as const, label: 'Nghiên Cứu Khoa Học', icon: FlaskConical },
              {
                id: 'admin' as const,
                label: 'Quản Trị Tài Khoản',
                badgeCount: pendingUserCount,
                icon: ShieldCheck,
              },
            ]
          : []),
      ];

  const isBooting = !authResolved || (Boolean(firebaseUser) && !profileResolved);
  const showSidebar = Boolean(!isBooting && firebaseUser && canAccessWorkspace);
  const displayUserName =
    profile?.displayName || firebaseUser?.displayName || firebaseUser?.email || 'Người dùng';

  const handleSelectNavTab = (tab: WorkspaceTab) => {
    setActiveTab(tab);
    setMobileSidebarOpen(false);
  };

  return (
    <div className="relative min-h-screen bg-[#EEF5F4] text-[#172B30]">
      <FloatingNeonBackdrop />

      {/* Thanh trên cùng: Trái (nút thanh bên) — Giữa (Logo IdeaFlow) — Phải (hành động chính) */}
      <header className="sticky top-0 z-40 h-14 border-b border-[#B7D4DB] bg-[#F6FAFA]/95 shadow-[0_4px_18px_rgba(46,125,150,0.07)] backdrop-blur-md">
        <div className="grid h-full w-full grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 sm:px-6">
          {/* Vùng trái: Điều khiển thanh bên */}
          <div className="flex items-center justify-start gap-2">
            {showSidebar && (
              <>
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen((v) => !v)}
                  aria-label={mobileSidebarOpen ? 'Đóng thanh điều hướng' : 'Mở thanh điều hướng'}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#C4DCE2] bg-white text-[#1C5D73] hover:bg-[#EAF4F6] lg:hidden"
                >
                  {mobileSidebarOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed((v) => !v)}
                  aria-label={sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
                  title={sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
                  className="hidden h-9 w-9 items-center justify-center rounded-lg border border-[#C4DCE2] bg-white text-[#1C5D73] transition-colors hover:bg-[#EAF4F6] lg:inline-flex"
                >
                  {sidebarCollapsed ? (
                    <PanelLeftOpen className="h-4 w-4" />
                  ) : (
                    <PanelLeftClose className="h-4 w-4" />
                  )}
                </button>
              </>
            )}
          </div>

          {/* Vùng giữa: Logo IdeaFlow nằm chính giữa */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => handleSelectNavTab(isTeacher ? 'educator' : 'studio')}
              className="inline-flex items-center gap-2.5 rounded-lg px-2 py-1 transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
              aria-label="IdeaFlow"
            >
              <svg
                viewBox="0 0 32 32"
                className="h-7 w-7 shrink-0"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient
                    id="ideaflowLogoGrad"
                    x1="2"
                    y1="2"
                    x2="30"
                    y2="30"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0%" stopColor="#216D85" />
                    <stop offset="100%" stopColor="#3B8258" />
                  </linearGradient>
                </defs>
                <rect x="2" y="2" width="28" height="28" rx="8" fill="url(#ideaflowLogoGrad)" />
                <path
                  d="M9.5 21.5C9.5 16.5 13 15.5 16 15.5C19 15.5 22.5 14.5 22.5 10.5"
                  stroke="white"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                />
                <path
                  d="M16 15.5C16 19 18.5 21.5 22.5 21.5"
                  stroke="white"
                  strokeOpacity="0.82"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
                <circle cx="9.5" cy="21.5" r="2.4" fill="white" />
                <circle cx="22.5" cy="10.5" r="2.4" fill="white" />
                <circle cx="22.5" cy="21.5" r="2.1" fill="#D5F2E1" />
              </svg>
              <span className="bg-gradient-to-r from-[#216D85] to-[#3B8258] bg-clip-text font-display text-xl font-bold tracking-tight text-transparent">
                IdeaFlow
              </span>
            </button>
          </div>

          {/* Vùng phải: Hành động chính & Đăng xuất */}
          <div className="flex items-center justify-end gap-2">
            {firebaseUser && canAccessWorkspace && !isTeacher && (
              <button
                type="button"
                disabled={trialEssayQuotaReached}
                title={
                  trialEssayQuotaReached
                    ? 'Chế độ dùng thử chỉ cho phép 1 đề tài. Chờ Admin xác nhận để tạo thêm.'
                    : undefined
                }
                onClick={() => {
                  setPromptModalMode('create');
                  setAutoOpenTopicSuggester(false);
                  setNewPromptOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#2E7D96] to-[#4A9369] px-3.5 py-2 text-xs font-semibold text-white shadow-[0_4px_12px_rgba(46,125,150,0.22)] transition-transform hover:scale-[1.01] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {trialEssayQuotaReached ? 'Đã tạo 1/1 đề tài thử' : 'Chủ Đề Mới'}
                </span>
              </button>
            )}
            {firebaseUser && (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                title={`Đăng xuất (${displayUserName})`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#B7D4DB] bg-white px-3 py-2 text-xs font-medium text-[#3C5860] hover:bg-[#EAF4F6] whitespace-nowrap shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Đăng xuất</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <div className={showSidebar ? 'relative z-10 flex min-h-[calc(100vh-3.5rem)]' : 'relative z-10'}>
        {/* Thanh bên cố định trên máy tính */}
        {showSidebar && (
          <aside
            aria-label="Thanh điều hướng các mục"
            className={`sticky top-14 hidden h-[calc(100vh-3.5rem)] shrink-0 flex-col justify-between border-r border-[#C4DCE2] bg-[#F7FBFC]/95 backdrop-blur-sm transition-[width] duration-200 lg:flex ${
              sidebarCollapsed ? 'w-[72px]' : 'w-64'
            }`}
          >
            <div className="flex flex-col gap-1 overflow-y-auto p-3">
              {!sidebarCollapsed && (
                <div className="px-2.5 pb-1.5 pt-1 text-xs font-medium text-[#5A757D]">
                  Các mục làm việc
                </div>
              )}
              <nav aria-label="Điều hướng chính" className="flex flex-col gap-1">
                {navItems.map((item) => {
                  const active = activeTab === item.id;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectNavTab(item.id)}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={`group flex items-center rounded-lg px-2.5 py-2.5 text-sm transition-colors ${
                        sidebarCollapsed ? 'justify-center' : 'justify-between gap-2.5'
                      } ${
                        active
                          ? 'bg-[#E2F1F5] font-semibold text-[#144B5E]'
                          : 'font-medium text-[#3C5860] hover:bg-[#ECF6F8] hover:text-[#12262B]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active
                              ? 'text-[#216D85]'
                              : 'text-[#5C7A82] group-hover:text-[#216D85]'
                          }`}
                        />
                        {!sidebarCollapsed && (
                          <span className="truncate whitespace-nowrap">{item.label}</span>
                        )}
                      </span>
                      {!sidebarCollapsed && Boolean(item.badgeCount && item.badgeCount > 0) && (
                        <span className="font-mono text-xs font-semibold text-[#1C5D73] tabular-nums shrink-0">
                          {item.badgeCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Thông tin tài khoản ở chân thanh bên */}
            <div className="border-t border-[#D3E5EA] p-3">
              {sidebarCollapsed ? (
                <div
                  title={`${displayUserName}${isAdmin ? ' (Admin)' : isTeacher ? ' (Giáo viên)' : ''}`}
                  className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg bg-[#E4F2F6] text-xs font-bold text-[#144B5E]"
                >
                  {displayUserName.trim().slice(0, 1).toUpperCase()}
                </div>
              ) : (
                <div className="rounded-lg bg-white/90 px-3 py-2.5 border border-[#D4E6EA]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="max-w-[140px] truncate text-xs font-semibold text-[#12262B]">
                      {displayUserName}
                    </span>
                    {isAdmin && <RoleTitleBadge role="admin" />}
                    {!isAdmin && isTeacher && <RoleTitleBadge role="teacher" />}
                  </div>
                  {isAdmin && (
                    <div className="mt-1 text-[11px] font-medium text-[#2E6B4B]">
                      {adminHasTeacherPermission ? 'Quyền Giáo viên' : 'Quyền Học sinh'}
                    </div>
                  )}
                  {firebaseUser?.email && (
                    <div className="mt-0.5 truncate text-[11px] text-[#5B757D]">
                      {firebaseUser.email}
                    </div>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Thanh bên dạng ngăn kéo trên màn hình nhỏ */}
        {showSidebar && mobileSidebarOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <button
              type="button"
              aria-label="Đóng thanh điều hướng"
              onClick={() => setMobileSidebarOpen(false)}
              className="fixed inset-0 bg-[#12262B]/35 backdrop-blur-[1px]"
            />
            <aside
              aria-label="Thanh điều hướng di động"
              className="relative z-10 flex h-full w-72 max-w-[82vw] flex-col justify-between border-r border-[#B7D4DB] bg-[#F7FBFC] shadow-xl"
            >
              <div>
                <div className="flex h-14 items-center justify-between border-b border-[#D3E5EA] px-4">
                  <span className="font-display text-base font-bold text-[#144B5E]">
                    Các mục làm việc
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileSidebarOpen(false)}
                    aria-label="Đóng"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#4B646B] hover:bg-[#E7F3F5]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <nav aria-label="Điều hướng chính di động" className="flex flex-col gap-1 p-3">
                  {navItems.map((item) => {
                    const active = activeTab === item.id;
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectNavTab(item.id)}
                        className={`flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                          active
                            ? 'bg-[#E2F1F5] font-semibold text-[#144B5E]'
                            : 'font-medium text-[#3C5860] hover:bg-[#ECF6F8] hover:text-[#12262B]'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              active ? 'text-[#216D85]' : 'text-[#5C7A82]'
                            }`}
                          />
                          <span className="truncate whitespace-nowrap">{item.label}</span>
                        </span>
                        {Boolean(item.badgeCount && item.badgeCount > 0) && (
                          <span className="font-mono text-xs font-semibold text-[#1C5D73] tabular-nums shrink-0">
                            {item.badgeCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>
              </div>

              <div className="border-t border-[#D3E5EA] p-3">
                <div className="rounded-lg border border-[#D4E6EA] bg-white px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="max-w-[160px] truncate text-xs font-semibold text-[#12262B]">
                      {displayUserName}
                    </span>
                    {isAdmin && <RoleTitleBadge role="admin" />}
                    {!isAdmin && isTeacher && <RoleTitleBadge role="teacher" />}
                  </div>
                  {isAdmin && (
                    <div className="mt-1 text-[11px] font-medium text-[#2E6B4B]">
                      {adminHasTeacherPermission ? 'Quyền Giáo viên' : 'Quyền Học sinh'}
                    </div>
                  )}
                  {firebaseUser?.email && (
                    <div className="mt-0.5 truncate text-[11px] text-[#5B757D]">
                      {firebaseUser.email}
                    </div>
                  )}
                </div>
              </div>
            </aside>
          </div>
        )}

        <main className="min-w-0 flex-1">
        {isBooting ? (
          <div className="mx-auto max-w-[1400px] px-6 py-20 text-center text-sm text-[#4B646B]">
            Đang kiểm tra phiên đăng nhập IdeaFlow...
          </div>
        ) : !firebaseUser ? (
          <AuthGate
            onAuthenticated={() => {
              setAuthRefreshTick((t) => t + 1);
            }}
          />
        ) : activeSecurityChallenge && !isAdmin ? (
          <Suspense fallback={<LazyViewFallback label="Đang mở xác minh bảo mật bổ sung..." />}>
            <StepUpVerificationModal
              firebaseUser={firebaseUser}
              challenge={activeSecurityChallenge}
              riskScore={sessionRiskInfo.score}
              riskLevel={sessionRiskInfo.level}
              riskSignals={sessionRiskInfo.signals}
              onVerified={() => {
                setActiveSecurityChallenge(null);
                setSessionRiskInfo((prev) => ({ ...prev, score: 15, level: 'low', signals: [] }));
                void handleRefreshApprovalStatus();
              }}
              onSignOut={handleSignOut}
            />
          </Suspense>
        ) : !canAccessWorkspace ? (
          <Suspense fallback={<LazyViewFallback label="Đang tải trạng thái tài khoản..." />}>
            <PendingApprovalGate
              firebaseUser={firebaseUser}
              profile={profile}
              securityBlockMessage={securityBlockedError}
              onRefreshStatus={handleRefreshApprovalStatus}
              onSignOut={handleSignOut}
            />
          </Suspense>
        ) : dataLoading ? (
          <div className="mx-auto max-w-[1400px] px-6 py-16 text-center text-sm text-[#4B646B]">
            Đang tải dữ liệu học tập từ Cloud Firestore...
          </div>
        ) : error ? (
          <div className="mx-auto max-w-xl px-6 py-16 text-center">
            <p className="text-sm font-medium text-rose-700">{error}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-lg bg-[#2E7D96] px-4 py-2 text-xs font-medium text-white hover:bg-[#23657B]"
            >
              Tải lại trang
            </button>
          </div>
        ) : (
          <>
            {isPendingTrial && (
              <div className="mx-auto max-w-[1400px] px-6 pt-5">
                <div className="flex flex-col gap-2 rounded-xl border border-[#D9B67D] bg-[#FCF9F2] px-4 py-2.5 text-xs text-[#6E471B] shadow-xs lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 shrink-0 text-[#9A6324]" />
                    <span>
                      <span className="font-semibold">Chế độ Học thử</span> · Mở khóa toàn bộ sau khi được duyệt.
                    </span>
                    {sessionTelemetry?.isFlagged && (
                      <span className="inline-flex items-center gap-1 font-medium text-rose-700">
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                        Giới hạn lượt AI đang được siết chặt.
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-semibold text-[#8B581E] tabular-nums shrink-0">
                    <span>
                      Đề: {projects.length}/{TRIAL_LIMITS.maxEssays}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Nút: {activeProject?.nodes.length ?? 0}/{TRIAL_LIMITS.maxNodes}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Lưu: {activeProject?.revisions.length ?? 0}/{TRIAL_LIMITS.maxRevisions}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Hỏi đáp: {activeProject?.socraticHistory.length ?? 0}/
                      {TRIAL_LIMITS.maxSocraticSessions}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      AI: {trialAiCallsUsed}/{TRIAL_LIMITS.maxAiCalls}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {(activeTab === 'studio' || activeTab === 'practice' || activeTab === 'map') && !activeProject && (
              <div className="mx-auto max-w-4xl space-y-6 px-6 py-10">
                <StudentClassGroupBar
                  joinedClasses={studentEnrollments}
                  onJoinClassGroup={handleJoinClassGroup}
                  onLeaveClassGroup={handleLeaveClassGroup}
                  defaultExpanded
                />

                <div className="overflow-hidden rounded-2xl border border-[#9CC7D4] bg-white p-8 text-center shadow-[0_12px_36px_rgba(46,125,150,0.08)]">
                  <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-semibold text-[#2E6B4B]">
                    <span>
                      Xin chào, {profile?.displayName || firebaseUser.displayName || 'Học sinh'}
                    </span>
                    {isAdmin && <RoleTitleBadge role="admin" />}
                    {isTeacher && <RoleTitleBadge role="teacher" />}
                  </div>
                  <h1 className="mt-2 font-display text-2xl font-bold text-[#12262B]">
                    Bắt đầu bài nghị luận đầu tiên
                  </h1>
                  <p className="mt-1.5 text-sm text-[#435D64]">
                    {isPendingTrial
                      ? `Học thử: ${TRIAL_LIMITS.maxEssays} đề tài · ${TRIAL_LIMITS.maxNodes} nút sơ đồ · ${TRIAL_LIMITS.maxAiCalls} lượt AI.`
                      : 'Nhập mã lớp (nếu có) và chọn một chủ đề để bắt đầu viết.'}
                  </p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setPromptModalMode('create');
                        setAutoOpenTopicSuggester(false);
                        setNewPromptOpen(true);
                      }}
                      className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#2E7D96] to-[#4A9369] px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:brightness-105"
                    >
                      <Plus className="h-4 w-4" />
                      Tạo chủ đề mới
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPromptModalMode('create');
                        setAutoOpenTopicSuggester(true);
                        setNewPromptOpen(true);
                      }}
                      className="inline-flex items-center gap-2 rounded-lg border border-[#8FC4A3] bg-[#EFF8F2] px-4 py-2.5 text-sm font-semibold text-[#2E6B4B] shadow-xs hover:bg-[#DFEFE4]"
                    >
                      <Lightbulb className="h-4 w-4" />
                      Gợi ý chủ đề AI
                    </button>
                  </div>
                </div>
              </div>
            )}

            <Suspense fallback={<LazyViewFallback />}>
              {activeTab === 'studio' && activeProject && (
                <StudentStudio
                  projects={projects}
                  activeProject={activeProject}
                  isTrialMode={isPendingTrial}
                  trialAiCallsUsed={trialAiCallsUsed}
                  onAiCallsUpdated={setTrialAiCallsUsed}
                  onSelectProject={setActiveProjectId}
                  onUpdateDraft={handleUpdateDraft}
                  onSaveCheckpoint={handleSaveCheckpoint}
                  onAskSocratic={handleAskSocratic}
                  onRespondSocratic={handleRespondSocratic}
                  onConvertReflectionToNode={handleConvertReflectionToNode}
                  onResolveComment={handleResolveComment}
                  onOpenArgumentMap={(nodeId) => {
                    setSelectedMapNodeId(nodeId ?? null);
                    setActiveTab('map');
                  }}
                  onRequestChangeTopic={() => {
                    setPromptModalMode('edit');
                    setAutoOpenTopicSuggester(false);
                    setNewPromptOpen(true);
                  }}
                  stepAnalysis={stepMentorByProject[activeProject.id] ?? null}
                  stepMentorLoading={Boolean(stepMentorLoadingByProject[activeProject.id])}
                  stepMentorError={stepMentorErrorByProject[activeProject.id] ?? null}
                  autoFollowSteps={autoFollowSteps}
                  onToggleAutoFollowSteps={(enabled) => {
                    autoFollowTouchedRef.current = true;
                    setAutoFollowSteps(enabled);
                  }}
                  onRunStepMentor={(projectId, recentAction) =>
                    runStepMentorAnalysis(projectId, recentAction)
                  }
                  onAddNodeFromAssistant={handleAddNodeFromAssistant}
                  onSuggestWritingIdeas={handleSuggestWritingIdeas}
                  onSuggestTopics={handleSuggestTopics}
                  onApplySuggestedTopic={handleApplySuggestedTopic}
                  onSubmitForTeacherReview={handleSubmitForTeacherReview}
                  onWithdrawSubmission={handleWithdrawSubmission}
                  onChangeStanceGroup={handleChangeStanceGroup}
                  joinedClasses={studentEnrollments}
                  onJoinClassGroup={handleJoinClassGroup}
                  onLeaveClassGroup={handleLeaveClassGroup}
                  dailyParagraphsUsedToday={getEffectiveDailyParagraphs(profile)}
                  isDailyQuotaEnforced={!isAdmin}
                  approvedKnowledgeCards={approvedKnowledgeCards}
                  onRecommendKnowledgeCard={handleRecommendKnowledgeCard}
                  idleSuggestionEnabled={idleSuggestionEnabled}
                  onToggleIdleSuggestion={handleToggleIdleSuggestion}
                />
              )}

              {activeTab === 'practice' && activeProject && (
                <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6">
                  <IdeaFlowPractice
                    project={activeProject}
                    readOnly={activeProject.status === 'completed'}
                    approvedKnowledgeCards={approvedKnowledgeCards}
                    idleSuggestionEnabled={idleSuggestionEnabled}
                    onToggleIdleSuggestion={handleToggleIdleSuggestion}
                    onSavePracticeSession={handleSavePracticeSession}
                    onRunStage1={handlePracticeStage1}
                    onRunStage2={handlePracticeStage2}
                    onRunStage3Question={handlePracticeStage3Question}
                    onRunStage4Analyze={handlePracticeStage4Analyze}
                    onRequestSupportStep={handlePracticeSupportStep}
                    onSuggestIdeaPhrasing={handlePracticeSuggestPhrasing}
                    onRecommendKnowledgeCard={handleRecommendKnowledgeCard}
                    onExportIdeaToMap={handleAddNodeFromAssistant}
                    onSwitchToStudio={() => setActiveTab('studio')}
                    onSwitchToMap={() => setActiveTab('map')}
                  />
                </div>
              )}

              {activeTab === 'map' && activeProject && (
                <ArgumentMapCanvas
                  project={activeProject}
                  initialSelectedNodeId={selectedMapNodeId}
                  isTrialMode={isPendingTrial}
                  trialAiCallsUsed={trialAiCallsUsed}
                  stepAnalysis={stepMentorByProject[activeProject.id] ?? null}
                  stepMentorLoading={Boolean(stepMentorLoadingByProject[activeProject.id])}
                  onRunStepMentor={(projectId, recentAction) =>
                    runStepMentorAnalysis(projectId, recentAction)
                  }
                  onSaveMap={handleSaveMap}
                  onProbeNode={handleProbeNode}
                  onGenerateThesisQuestions={handleGenerateThesisQuestions}
                  onRateAssumption={handleRateAssumption}
                  onSuggestTopics={handleSuggestTopics}
                  onSaveGuidedMap={handleSaveGuidedMap}
                  onGenerateAiGuidedMap={handleGenerateAiGuidedMap}
                  onSuggestTopicEvidence={handleSuggestTopicEvidence}
                  onReviewGuidedAnswer={handleReviewGuidedAnswer}
                  approvedKnowledgeCards={approvedKnowledgeCards}
                  onRecommendKnowledgeCard={handleRecommendKnowledgeCard}
                  idleSuggestionEnabled={idleSuggestionEnabled}
                  onToggleIdleSuggestion={handleToggleIdleSuggestion}
                  onRenewLuanDe={handleRenewLuanDeInMap}
                  onReturnToDraft={() => setActiveTab('studio')}
                />
              )}

              {activeTab === 'evidence' && (
                <EvidenceExplorer
                  userId={firebaseUser.uid}
                  activeProject={!isTeacher ? activeProject : null}
                  isTrialMode={isPendingTrial}
                  trialAiExhausted={
                    isPendingTrial && trialAiCallsUsed >= TRIAL_LIMITS.maxAiCalls
                  }
                  onExploreEvidence={handleExploreEvidence}
                  onAddEvidenceToMap={
                    !isTeacher && activeProject && activeProject.status !== 'completed'
                      ? async (node) => {
                          const mergedReasoning = node.warrantNote
                            ? `${node.reasoning}\n\n[Ghi chú lập luận]: ${node.warrantNote}`
                            : node.reasoning;
                          await handleAddNodeFromAssistant(
                            activeProject.id,
                            node.type,
                            node.title,
                            mergedReasoning
                          );
                        }
                      : undefined
                  }
                  onSwitchToMap={
                    !isTeacher && activeProject ? () => setActiveTab('map') : undefined
                  }
                />
              )}

              {activeTab === 'knowledge' && (
                <KnowledgeMapHub
                  cards={isEducatorOrAdmin ? effectiveKnowledgeCards : approvedKnowledgeCards}
                  hasFirestoreCards={firestoreKnowledgeCards.length > 0}
                  canManage={isEducatorOrAdmin}
                  onSaveCard={handleSaveKnowledgeCard}
                  onToggleApproval={handleToggleKnowledgeApproval}
                  onDeleteCard={handleDeleteKnowledgeCard}
                  onSeedStarterCards={handleSeedStarterKnowledgeCards}
                  onGoToPractice={
                    !isTeacher
                      ? (target) => setActiveTab(target)
                      : undefined
                  }
                />
              )}

              {activeTab === 'educator' && canAccessEducatorFeedback && (
                <EducatorConsole
                  projects={submittedEssays}
                  classGroups={classGroups}
                  enrollments={teacherEnrollments}
                  currentUserUid={firebaseUser.uid}
                  isAdmin={adminHasTeacherPermission}
                  currentEducatorName={
                    profile?.displayName || firebaseUser.displayName || 'Giáo viên IdeaFlow'
                  }
                  onCreateClassGroup={handleCreateClassGroup}
                  onDeleteClassGroup={handleDeleteClassGroup}
                  onRemoveClassMember={handleRemoveClassMember}
                  onAddComment={handleAddComment}
                  onResolveComment={handleResolveComment}
                  onSubmitRubric={handleSubmitRubric}
                />
              )}

              {activeTab === 'research' && isEducatorOrAdmin && (
                <ResearchLab research={research} onLogTrial={handleLogTrial} />
              )}

              {activeTab === 'admin' && isAdmin && isEmailVerified && (
                <AdminApprovalConsole
                  currentAdminUid={firebaseUser.uid}
                  currentAdminName={profile?.displayName || firebaseUser.displayName || ''}
                  currentAdminEmail={firebaseUser.email || ''}
                  users={allUsers}
                  telemetryByUid={telemetryByUid}
                  blockedIps={blockedIps}
                  blockedDevices={blockedDevices}
                  onBlockTarget={handleBlockTarget}
                  onUnblockTarget={handleUnblockTarget}
                  onRefreshTelemetry={refreshAdminTelemetry}
                  onLoadSecurityDashboard={handleLoadSecurityDashboard}
                  onUpdateSecurityThresholds={handleUpdateSecurityThresholds}
                  onClearUserChallenge={handleClearUserChallenge}
                  onLoadAiUsage={handleLoadAiUsage}
                  onUpdateAiConfig={handleUpdateAiConfig}
                  onResetAiCircuit={handleResetAiCircuit}
                  onBeforeChangeSelfAdminPermission={async (permission) => {
                    if (permission === 'student') {
                      setProfile((prev) => (prev ? { ...prev, adminPermission: 'student' } : prev));
                      await new Promise((resolve) => window.setTimeout(resolve, 60));
                    }
                  }}
                />
              )}
            </Suspense>
          </>
        )}
      </main>
      </div>

      {newPromptOpen && (
        <Suspense fallback={null}>
          <NewPromptModal
            isOpen={newPromptOpen}
            mode={promptModalMode}
            defaultStudentName={profile?.displayName || firebaseUser?.displayName || ''}
            initialTopic={
              promptModalMode === 'edit' && activeProject
                ? {
                    topicTitle: activeProject.topicTitle,
                    topicPrompt: activeProject.topicPrompt,
                    topicCategory: activeProject.topicCategory,
                    stanceGroup: activeProject.stanceGroup,
                  }
                : null
            }
            isTrialMode={isPendingTrial}
            trialAiCallsUsed={trialAiCallsUsed}
            existingTopics={projects.map((p) => p.topicTitle)}
            autoOpenSuggester={autoOpenTopicSuggester}
            onSuggestTopics={handleSuggestTopics}
            onClose={() => {
              setNewPromptOpen(false);
              setAutoOpenTopicSuggester(false);
            }}
            onCreate={promptModalMode === 'edit' ? handleUpdateProjectTopic : handleCreateProject}
          />
        </Suspense>
      )}
    </div>
  );
}
