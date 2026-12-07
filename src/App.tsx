import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  BookOpen,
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
import { AdminApprovalConsole } from './components/AdminApprovalConsole.tsx';
import { ArgumentMapCanvas } from './components/ArgumentMapCanvas.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { EducatorConsole } from './components/EducatorConsole.tsx';
import { FloatingNeonBackdrop } from './components/FloatingNeonBackdrop.tsx';
import { NewPromptModal } from './components/NewPromptModal.tsx';
import { PendingApprovalGate } from './components/PendingApprovalGate.tsx';
import { ResearchLab } from './components/ResearchLab.tsx';
import { RoleTitleBadge } from './components/RoleTitleBadge.tsx';
import { StudentClassGroupBar } from './components/StudentClassGroupBar.tsx';
import { StudentStudio } from './components/StudentStudio.tsx';
import { auth } from './firebase.ts';
import { SEED_RESEARCH_TRIALS } from './server/seedData.ts';
import {
  computeResearchSummaryFromTrials,
  createClassGroup,
  createEssayInFirestore,
  deleteClassGroup,
  ensureUserProfile,
  getEffectiveDailyParagraphs,
  isBootstrappedAdmin,
  joinClassGroupByCode,
  leaveClassGroup,
  saveEssayDraftWithDailyLimit,
  seedBaselineResearchTrialsIfEmpty,
  subscribeAdminGrant,
  subscribeAllSecurityTelemetry,
  subscribeAllUsers,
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
  syncSecurityTelemetryToFirestore,
  updateEssayFields,
  upsertResearchTrialInFirestore,
  withdrawEssaySubmission,
} from './services/firestoreService.ts';
import {
  blockSecurityTarget,
  fetchAdminSecurityTelemetry,
  getOrCreateClientDeviceId,
  registerSessionTelemetry,
  unblockSecurityTarget,
} from './services/securityService.ts';
import {
  STANCE_GROUPS,
  TRIAL_LIMITS,
  type ArgumentEdge,
  type ArgumentNode,
  type AssumptionRating,
  type BlockedTargetRecord,
  type ClassEnrollment,
  type ClassGroup,
  type DraftRevision,
  type EducatorComment,
  type EssayProject,
  type GuidedQuestionMap,
  type NodeType,
  type ResearchSummary,
  type RubricEvaluation,
  type SecurityTelemetryRecord,
  type SocraticInteraction,
  type StanceGroup,
  type StepMentorAnalysis,
  type SuggestedTopicItem,
  type ThesisAssumptionCheck,
  type UserProfile,
  type WritingIdeaSuggestionResult,
} from './types.ts';

type WorkspaceTab = 'studio' | 'map' | 'educator' | 'research' | 'admin';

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
  const [autoFollowSteps, setAutoFollowSteps] = useState(true);
  const autoFollowTouchedRef = useRef(false);
  const lastMentorSignatureRef = useRef<Record<string, string>>({});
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
                'Địa chỉ IP hoặc thiết bị này đã bị Quản trị viên tạm chặn.'
            );
          }
          if (sessionRes.telemetry) {
            setSessionTelemetry(sessionRes.telemetry);
            setTrialAiCallsUsed(sessionRes.telemetry.aiCallsUsed || 0);
            void syncSecurityTelemetryToFirestore(user.uid, sessionRes.telemetry).catch(() => {
              // Ignore transient telemetry sync errors
            });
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

  // Admin có quyền Giáo viên được mở mục Phản Hồi Học Sinh; Admin có quyền Học sinh thì ẩn mục này
  const adminHasTeacherPermission = useMemo(() => {
    if (!isAdmin) return false;
    if (profile?.adminPermission === 'student') return false;
    if (profile?.adminPermission === 'teacher') return true;
    return hasTeacherGrant || !profile?.adminPermission;
  }, [isAdmin, profile?.adminPermission, hasTeacherGrant]);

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
      if (activeTab !== 'educator' && activeTab !== 'research') {
        setActiveTab('educator');
      }
      return;
    }
    if (activeTab === 'educator' || activeTab === 'research' || activeTab === 'admin') {
      setActiveTab('studio');
    }
  }, [isAdmin, adminHasTeacherPermission, isTeacher, activeTab]);

  useEffect(() => {
    if (!autoFollowTouchedRef.current) {
      setAutoFollowSteps(!isPendingTrial);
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
      if (sessionRes.blocked) {
        setSecurityBlockedError(
          sessionRes.error || 'Địa chỉ IP hoặc thiết bị này đang bị tạm chặn.'
        );
      } else {
        setSecurityBlockedError(null);
      }
      if (sessionRes.telemetry) {
        setSessionTelemetry(sessionRes.telemetry);
        setTrialAiCallsUsed(sessionRes.telemetry.aiCallsUsed || 0);
        void syncSecurityTelemetryToFirestore(auth.currentUser.uid, sessionRes.telemetry).catch(
          () => {}
        );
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

      if (options?.isAuto && lastMentorSignatureRef.current[projectId] === signature) {
        return;
      }

      setStepMentorLoadingByProject((prev) => ({ ...prev, [projectId]: true }));
      setStepMentorErrorByProject((prev) => ({ ...prev, [projectId]: null }));
      try {
        const token = await auth.currentUser.getIdToken();
        const deviceId = await getOrCreateClientDeviceId();
        const res = await fetch('/api/ai/step-mentor', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            'x-device-id': deviceId,
          },
          body: JSON.stringify({
            topicTitle: project.topicTitle,
            topicPrompt: project.topicPrompt,
            nodes: nextNodes,
            edges: nextEdges,
            draftText: nextDraft,
            revisionCount: nextRevisions,
            recentAction,
            stanceGroup: nextStance,
          }),
        });

        const data = (await res.json()) as {
          analysis?: StepMentorAnalysis;
          aiCallsUsed?: number;
          error?: string;
        };

        if (!res.ok || !data.analysis) {
          throw new Error(data.error || 'Trợ lý theo bước chưa thể phân tích bài viết.');
        }

        if (typeof data.aiCallsUsed === 'number') {
          setTrialAiCallsUsed(data.aiCallsUsed);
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

  const handleUpdateDraft = async (projectId: string, draftText: string) => {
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
    if (autoFollowSteps && countWords(safeDraft) >= 15) {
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
    edges: ArgumentEdge[]
  ) => {
    await updateEssayFields(projectId, { nodes, edges }, { isPendingTrial });
    if (autoFollowSteps && nodes.length >= 2) {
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

    const token = await auth.currentUser.getIdToken();
    const deviceId = await getOrCreateClientDeviceId();

    const res = await fetch('/api/ai/scaffold', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'x-device-id': deviceId,
      },
      body: JSON.stringify({
        topicPrompt: project.topicPrompt,
        nodes: project.nodes,
        edges: project.edges,
        draftText: project.draftText,
        studentQuestionOrGoal,
        stanceGroup: project.stanceGroup,
      }),
    });

    const data = (await res.json()) as {
      interaction?: SocraticInteraction;
      aiCallsUsed?: number;
      error?: string;
    };
    if (!res.ok || !data.interaction) {
      throw new Error(data.error || 'Không thể tạo câu hỏi gợi mở Socrates.');
    }
    if (typeof data.aiCallsUsed === 'number') {
      setTrialAiCallsUsed(data.aiCallsUsed);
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
    const token = await auth.currentUser.getIdToken();
    const deviceId = await getOrCreateClientDeviceId();

    const res = await fetch('/api/ai/probe-node', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'x-device-id': deviceId,
      },
      body: JSON.stringify({
        topicPrompt: project.topicPrompt,
        targetNode,
        nodes: project.nodes,
        edges: project.edges,
      }),
    });

    const data = (await res.json()) as {
      probe?: {
        diagnosticSummary: string;
        probeQuestion: string;
        pedagogicalGoal: string;
        suggestedFollowUpNodeType: 'claim' | 'evidence' | 'counterargument' | 'rebuttal';
      };
      interaction?: SocraticInteraction;
      aiCallsUsed?: number;
      error?: string;
    };
    if (!res.ok || !data.probe || !data.interaction) {
      throw new Error(data.error || 'Không thể chất vấn nút lập luận.');
    }
    if (typeof data.aiCallsUsed === 'number') {
      setTrialAiCallsUsed(data.aiCallsUsed);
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
      const token = await auth.currentUser.getIdToken();
      const deviceId = await getOrCreateClientDeviceId();
      const res = await fetch('/api/ai/suggest-topics', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'x-device-id': deviceId,
        },
        body: JSON.stringify({ interestOrArea, existingTopics }),
      });
      const data = (await res.json()) as {
        topics?: SuggestedTopicItem[];
        aiCallsUsed?: number;
        error?: string;
      };
      if (!res.ok || !Array.isArray(data.topics)) {
        throw new Error(data.error || 'Hiện không thể gợi ý chủ đề nghị luận mới.');
      }
      if (typeof data.aiCallsUsed === 'number') {
        setTrialAiCallsUsed(data.aiCallsUsed);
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
      const token = await auth.currentUser.getIdToken();
      const deviceId = await getOrCreateClientDeviceId();
      const res = await fetch('/api/ai/suggest-ideas', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'x-device-id': deviceId,
        },
        body: JSON.stringify({
          topicTitle: project.topicTitle,
          topicPrompt: project.topicPrompt,
          nodes: project.nodes,
          draftText,
          stuckNote,
          stanceGroup: project.stanceGroup,
        }),
      });
      const data = (await res.json()) as {
        suggestion?: WritingIdeaSuggestionResult;
        aiCallsUsed?: number;
        error?: string;
      };
      if (!res.ok || !data.suggestion) {
        throw new Error(data.error || 'Hiện không thể gợi ý ý tưởng viết tiếp.');
      }
      if (typeof data.aiCallsUsed === 'number') {
        setTrialAiCallsUsed(data.aiCallsUsed);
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
      const token = await auth.currentUser.getIdToken();
      const deviceId = await getOrCreateClientDeviceId();
      const res = await fetch('/api/ai/thesis-questions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'x-device-id': deviceId,
        },
        body: JSON.stringify({
          topicPrompt: project.topicPrompt,
          nodeType: node.type,
          nodeTitle: node.title,
          nodeReasoning: node.reasoning,
          warrantNote: node.warrantNote,
          existingQuestions: (node.assumptionChecks || []).map((c) => c.question),
        }),
      });
      const data = (await res.json()) as {
        checks?: ThesisAssumptionCheck[];
        aiCallsUsed?: number;
        error?: string;
      };
      if (!res.ok || !Array.isArray(data.checks)) {
        throw new Error(data.error || 'Hiện không thể đặt câu hỏi kiểm chứng cho Luận điểm.');
      }
      if (typeof data.aiCallsUsed === 'number') {
        setTrialAiCallsUsed(data.aiCallsUsed);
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
      const token = await auth.currentUser.getIdToken();
      const deviceId = await getOrCreateClientDeviceId();
      const res = await fetch('/api/ai/rate-assumption', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'x-device-id': deviceId,
        },
        body: JSON.stringify({
          topicPrompt: project.topicPrompt,
          nodeTitle: node.title,
          nodeReasoning: node.reasoning,
          targetAssumption: check.targetAssumption,
          question: check.question,
          studentAnswer,
        }),
      });
      const data = (await res.json()) as {
        rating?: AssumptionRating;
        aiCallsUsed?: number;
        error?: string;
      };
      if (!res.ok || !data.rating) {
        throw new Error(data.error || 'Hiện không thể chấm độ chính xác của giả định.');
      }
      if (typeof data.aiCallsUsed === 'number') {
        setTrialAiCallsUsed(data.aiCallsUsed);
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
      const token = await auth.currentUser.getIdToken();
      const deviceId = await getOrCreateClientDeviceId();
      const res = await fetch('/api/ai/guided-mindmap', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'x-device-id': deviceId,
        },
        body: JSON.stringify({
          topicTitle: project.topicTitle,
          topicPrompt: project.topicPrompt,
          stanceGroup: project.stanceGroup ?? null,
          completedAnswers,
        }),
      });
      const data = (await res.json()) as {
        guidedMap?: GuidedQuestionMap;
        aiCallsUsed?: number;
        error?: string;
      };
      if (!res.ok || !data.guidedMap) {
        throw new Error(data.error || 'Hiện chưa thể tạo sơ đồ câu hỏi dẫn dắt bằng AI.');
      }
      if (typeof data.aiCallsUsed === 'number') {
        setTrialAiCallsUsed(data.aiCallsUsed);
      }
      return data.guidedMap;
    },
    [projects]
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
        { id: 'research', label: 'Nghiên Cứu Khoa Học', icon: FlaskConical },
      ]
    : [
        { id: 'studio', label: 'Góc Học Sinh', icon: BookOpen },
        { id: 'map', label: 'Bản Đồ Lập Luận', icon: GitBranch },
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
        ) : !canAccessWorkspace ? (
          <PendingApprovalGate
            firebaseUser={firebaseUser}
            profile={profile}
            securityBlockMessage={securityBlockedError}
            onRefreshStatus={handleRefreshApprovalStatus}
            onSignOut={handleSignOut}
          />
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
                <div className="flex flex-col gap-2 rounded-xl border border-[#D9B67D] bg-[#FCF9F2] px-5 py-3.5 text-xs text-[#6E471B] shadow-xs lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex items-start gap-2.5">
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#9A6324]" />
                    <div>
                      <span className="font-semibold">
                        Chế độ Học thử Giới hạn (Chưa cần chờ duyệt):
                      </span>{' '}
                      Em có thể trải nghiệm ngay lập tức. Khi Quản trị viên xác nhận tài khoản là học sinh thật, toàn bộ giới hạn tài nguyên sẽ được mở khóa.
                      {sessionTelemetry?.isFlagged && (
                        <span className="mt-1 flex items-center gap-1 font-medium text-rose-700">
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                          Hệ thống ghi nhận nhiều tài khoản dùng thử từ cùng IP/thiết bị; lượt AI có thể bị siết chặt để tránh lách giới hạn.
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-semibold text-[#8B581E] tabular-nums shrink-0">
                    <span>
                      Đề tài: {projects.length}/{TRIAL_LIMITS.maxEssays}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Nút: {activeProject?.nodes.length ?? 0}/{TRIAL_LIMITS.maxNodes}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Cột mốc: {activeProject?.revisions.length ?? 0}/{TRIAL_LIMITS.maxRevisions}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Socrates: {activeProject?.socraticHistory.length ?? 0}/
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

            {(activeTab === 'studio' || activeTab === 'map') && !activeProject && (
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
                      Xin chào, {profile?.displayName || firebaseUser.displayName || 'Học sinh IdeaFlow'}
                    </span>
                    {isAdmin && <RoleTitleBadge role="admin" />}
                    {isTeacher && <RoleTitleBadge role="teacher" />}
                  </div>
                  <h1 className="mt-2 font-display text-2xl font-bold text-[#12262B]">
                    {isPendingTrial
                      ? 'Bắt đầu trải nghiệm học thử IdeaFlow ngay'
                      : 'Không gian viết bài của em đã sẵn sàng'}
                  </h1>
                  <p className="mt-2 text-sm leading-relaxed text-[#435D64]">
                    {isPendingTrial
                      ? `Em được trải nghiệm ngay ${TRIAL_LIMITS.maxEssays} đề tài nghị luận, tối đa ${TRIAL_LIMITS.maxNodes} nút bản đồ và ${TRIAL_LIMITS.maxAiCalls} lượt hỏi AI gợi mở trong khi chờ Quản trị viên xác nhận học sinh thật.`
                      : 'Tài khoản của em đã được phê duyệt. Em có thể nhập Mã Nhóm Lớp ở phía trên để tham gia lớp của Giáo viên, và tạo chủ đề nghị luận xã hội đầu tiên để bắt đầu viết bài.'}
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
                      Khởi tạo Đề tài Nghị luận Đầu tiên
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
                      Chưa biết viết gì? Gợi ý chủ đề bằng AI
                    </button>
                  </div>
                </div>
              </div>
            )}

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
              />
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
                onReturnToDraft={() => setActiveTab('studio')}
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
              />
            )}
          </>
        )}
      </main>
      </div>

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
    </div>
  );
}
