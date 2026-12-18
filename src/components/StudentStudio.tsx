import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GitBranch,
  GraduationCap,
  HelpCircle,
  History,
  Lightbulb,
  Lock,
  Maximize2,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Scale,
  Send,
  Sparkles,
  Target,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import {
  DAILY_WRITING_LIMITS,
  STANCE_GROUPS,
  TRIAL_LIMITS,
  type ArgumentNode,
  type ClassEnrollment,
  type DraftRevision,
  type EducatorComment,
  type EssayProject,
  type KnowledgeCard,
  type KnowledgeRecommendContext,
  type KnowledgeRecommendation,
  type NodeType,
  type SocraticQuestionItem,
  type StanceCheckResult,
  type StanceGroup,
  type StepMentorAnalysis,
  type SuggestedTopicItem,
  type WritingIdeaSpark,
  type WritingIdeaSuggestionResult,
} from '../types.ts';
import { auth } from '../firebase.ts';
import { countParagraphs } from '../services/firestoreService.ts';
import { postAiJson } from '../services/aiClient.ts';
import { KnowledgeCardModal } from './KnowledgeCardModal.tsx';
import { StepMentorPanel } from './StepMentorPanel.tsx';
import { StudentClassGroupBar } from './StudentClassGroupBar.tsx';
import { RoleTitleBadge } from './RoleTitleBadge.tsx';
import { ZoomedBoxModal } from './ZoomedBoxModal.tsx';
import { BUILTIN_LUAN_DE_SUGGESTIONS } from '../data/suggestedPropositions.ts';

const IDLE_WRITING_DIFFICULTY_MS = 30_000;

interface DraftEvaluation {
  suggestedRubric: {
    thesisClarity: number;
    causalReasoning: number;
    evidenceIntegration: number;
    counterargumentDepth: number;
  };
  educatorBrief: string;
  revisionQuestions: string[];
  stanceCheck?: StanceCheckResult;
}

interface StudentStudioProps {
  projects: EssayProject[];
  activeProject: EssayProject;
  isTrialMode?: boolean;
  trialAiCallsUsed?: number;
  onAiCallsUpdated?: (used: number) => void;
  onSelectProject: (projectId: string) => void;
  onUpdateDraft: (
    projectId: string,
    draftText: string,
    options?: { skipAutoMentor?: boolean }
  ) => Promise<void>;
  onSaveCheckpoint: (projectId: string, draftText: string, note: string) => Promise<void>;
  onAskSocratic: (projectId: string, studentQuestionOrGoal: string) => Promise<void>;
  onRespondSocratic: (
    projectId: string,
    interactionId: string,
    questionId: string,
    studentResponse: string
  ) => Promise<void>;
  onConvertReflectionToNode: (
    projectId: string,
    interactionId: string,
    questionId: string,
    nodeType: NodeType,
    title: string,
    reasoning: string
  ) => Promise<void>;
  onResolveComment: (projectId: string, commentId: string, status: 'open' | 'resolved') => Promise<void>;
  onOpenArgumentMap: (nodeId?: string) => void;
  onRequestChangeTopic?: () => void;
  stepAnalysis: StepMentorAnalysis | null;
  stepMentorLoading: boolean;
  stepMentorError: string | null;
  autoFollowSteps: boolean;
  onToggleAutoFollowSteps: (enabled: boolean) => void;
  onRunStepMentor: (projectId: string, recentAction: string) => Promise<void>;
  onAddNodeFromAssistant?: (
    projectId: string,
    nodeType: NodeType,
    title: string,
    reasoning: string
  ) => Promise<void>;
  onSuggestWritingIdeas?: (
    projectId: string,
    draftText: string,
    stuckNote?: string
  ) => Promise<WritingIdeaSuggestionResult>;
  onSuggestTopics?: (
    interestOrArea: string,
    existingTopics: string[]
  ) => Promise<SuggestedTopicItem[]>;
  onApplySuggestedTopic?: (projectId: string, topic: SuggestedTopicItem) => Promise<void>;
  onSubmitForTeacherReview?: (
    projectId: string,
    draftText: string,
    payload: { enrollment: ClassEnrollment; submissionNote: string }
  ) => Promise<void>;
  onWithdrawSubmission?: (projectId: string) => Promise<void>;
  onChangeStanceGroup?: (projectId: string, stanceGroup: StanceGroup) => Promise<void>;
  joinedClasses?: ClassEnrollment[];
  onJoinClassGroup?: (joinCode: string) => Promise<ClassEnrollment>;
  onLeaveClassGroup?: (enrollmentId: string) => Promise<void>;
  dailyParagraphsUsedToday?: number;
  isDailyQuotaEnforced?: boolean;
  approvedKnowledgeCards?: KnowledgeCard[];
  onRecommendKnowledgeCard?: (
    context: KnowledgeRecommendContext
  ) => Promise<KnowledgeRecommendation | null>;
  idleSuggestionEnabled?: boolean;
  onToggleIdleSuggestion?: (enabled: boolean) => void;
}

const NODE_TYPE_LABELS: Record<NodeType, string> = {
  proposition: 'Luận đề',
  thesis: 'Luận điểm chính',
  claim: 'Luận cứ',
  evidence: 'Dẫn chứng',
  counterargument: 'Phản biện',
  rebuttal: 'Bác bỏ',
};

type StudioZoomTarget =
  | { kind: 'draft' }
  | { kind: 'node'; node: ArgumentNode }
  | { kind: 'revision'; revision: DraftRevision }
  | {
      kind: 'socraticQuestion';
      interactionId: string;
      focusArea: string;
      question: SocraticQuestionItem;
    }
  | {
      kind: 'mapHint';
      focusArea: string;
      diagnosticSummary: string;
      suggestedMapAction: string;
    }
  | { kind: 'comment'; comment: EducatorComment }
  | { kind: 'selfCheck'; evaluation: DraftEvaluation }
  | { kind: 'ideaSpark'; spark: WritingIdeaSpark }
  | null;

export const StudentStudio: React.FC<StudentStudioProps> = ({
  projects,
  activeProject,
  isTrialMode = false,
  trialAiCallsUsed = 0,
  onAiCallsUpdated,
  onSelectProject,
  onUpdateDraft,
  onSaveCheckpoint,
  onAskSocratic,
  onRespondSocratic,
  onConvertReflectionToNode,
  onResolveComment,
  onOpenArgumentMap,
  onRequestChangeTopic,
  stepAnalysis,
  stepMentorLoading,
  stepMentorError,
  autoFollowSteps,
  onToggleAutoFollowSteps,
  onRunStepMentor,
  onAddNodeFromAssistant,
  onSuggestWritingIdeas,
  onSuggestTopics,
  onApplySuggestedTopic,
  onSubmitForTeacherReview,
  onWithdrawSubmission,
  onChangeStanceGroup,
  joinedClasses = [],
  onJoinClassGroup,
  onLeaveClassGroup,
  dailyParagraphsUsedToday = 0,
  isDailyQuotaEnforced = true,
  approvedKnowledgeCards = [],
  onRecommendKnowledgeCard,
  idleSuggestionEnabled = true,
  onToggleIdleSuggestion,
}) => {
  const [draftText, setDraftText] = useState(activeProject.draftText);
  const [editorTab, setEditorTab] = useState<'draft' | 'outline' | 'revisions'>('draft');
  const [assistantTab, setAssistantTab] = useState<'mentor' | 'socrates'>('mentor');
  const [checkpointNote, setCheckpointNote] = useState('');
  const [socraticInput, setSocraticInput] = useState('');
  const [loadingSocratic, setLoadingSocratic] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [savingCheckpoint, setSavingCheckpoint] = useState(false);
  const [socraticError, setSocraticError] = useState<string | null>(null);
  const [selfCheckLoading, setSelfCheckLoading] = useState(false);
  const [selfCheckResult, setSelfCheckResult] = useState<DraftEvaluation | null>(null);
  const [selfCheckError, setSelfCheckError] = useState<string | null>(null);

  const [reflectionDrafts, setReflectionDrafts] = useState<Record<string, string>>({});
  const [convertingQuestionId, setConvertingQuestionId] = useState<string | null>(null);
  const [convertType, setConvertType] = useState<NodeType>('counterargument');
  const [convertTitle, setConvertTitle] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [dailyLimitNotice, setDailyLimitNotice] = useState<string | null>(null);
  const [zoomTarget, setZoomTarget] = useState<StudioZoomTarget>(null);

  // Gợi ý ý tưởng trực tiếp trong lúc học sinh đang viết bài
  const [ideaPanelOpen, setIdeaPanelOpen] = useState(false);
  const [ideaStuckNote, setIdeaStuckNote] = useState('');
  const [ideaLoading, setIdeaLoading] = useState(false);
  const [ideaError, setIdeaError] = useState<string | null>(null);
  const [ideaResult, setIdeaResult] = useState<WritingIdeaSuggestionResult | null>(null);
  const [addingIdeaId, setAddingIdeaId] = useState<string | null>(null);
  const [addedIdeaIds, setAddedIdeaIds] = useState<Record<string, boolean>>({});

  // Hộp gợi ý Luận đề mới đặt ngay bên cạnh đoạn viết: thu gọn mặc định cho thoáng màn hình, bấm mở khi cần
  const [luanDeBoxOpen, setLuanDeBoxOpen] = useState(false);
  const [luanDeLoading, setLuanDeLoading] = useState(false);
  const [luanDeError, setLuanDeError] = useState<string | null>(null);
  const [luanDeSuggestions, setLuanDeSuggestions] = useState<SuggestedTopicItem[]>([]);
  const [luanDeIndex, setLuanDeIndex] = useState(0);
  const [luanDeFromAi, setLuanDeFromAi] = useState(false);
  const [seenLuanDeTitles, setSeenLuanDeTitles] = useState<string[]>([]);
  const [applyingLuanDeId, setApplyingLuanDeId] = useState<string | null>(null);
  const [appliedLuanDeNotice, setAppliedLuanDeNotice] = useState<string | null>(null);
  const [addedLuanDeMapIds, setAddedLuanDeMapIds] = useState<Record<string, boolean>>({});

  // Nộp bài viết & Bản đồ Lập luận tới Giáo viên theo Nhóm Lớp (chỉ nộp bài, không chat)
  const [submitDrawerOpen, setSubmitDrawerOpen] = useState(false);
  const [submissionNote, setSubmissionNote] = useState(activeProject.submissionNote || '');
  const [submittingToTeacher, setSubmittingToTeacher] = useState(false);
  const [withdrawingSubmission, setWithdrawingSubmission] = useState(false);
  const [submissionNotice, setSubmissionNotice] = useState<string | null>(null);
  const [selectedClassId, setSelectedClassId] = useState<string>(
    activeProject.classGroupId || joinedClasses[0]?.classId || ''
  );
  const [changingStance, setChangingStance] = useState(false);

  // Phát hiện dừng viết 30 giây -> AI đề xuất thẻ kiến thức đã phê duyệt, đóng thẻ quay lại đúng vị trí con trỏ
  const [knowledgeRec, setKnowledgeRec] = useState<KnowledgeRecommendation | null>(null);
  const [knowledgeRecLoading, setKnowledgeRecLoading] = useState(false);
  const [openedKnowledgeCard, setOpenedKnowledgeCard] = useState<KnowledgeCard | null>(null);
  const [draftActivityTick, setDraftActivityTick] = useState(0);
  const draftTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const savedDraftCursorRef = useRef<{ start: number; end: number } | null>(null);
  const latestDraftRef = useRef(draftText);
  latestDraftRef.current = draftText;
  const idleDraftTriggeredRef = useRef(false);

  const isCompleted = activeProject.status === 'completed';
  const isSubmittedForTeacher = activeProject.status === 'ready_for_review';
  const isStanceLocked = isCompleted || isSubmittedForTeacher;

  const approvedCardsOnly = useMemo(
    () => approvedKnowledgeCards.filter((c) => c.status === 'approved'),
    [approvedKnowledgeCards]
  );

  const recommendedKnowledgeCard = useMemo(() => {
    if (!knowledgeRec) return null;
    return approvedCardsOnly.find((c) => c.id === knowledgeRec.cardId) || null;
  }, [knowledgeRec, approvedCardsOnly]);

  const requestDraftKnowledgeCard = useCallback(
    async (triggerType: 'idle_30s' | 'manual') => {
      if (!onRecommendKnowledgeCard || approvedCardsOnly.length === 0) return;
      setKnowledgeRecLoading(true);
      try {
        const rec = await onRecommendKnowledgeCard({
          topicTitle: activeProject.topicTitle,
          topicPrompt: activeProject.topicPrompt,
          workspaceContext: 'draft_editor',
          stageLabel: stepAnalysis?.currentStep.stepLabel || 'Soạn thảo bài nghị luận',
          currentQuestion: activeProject.topicPrompt,
          currentText: latestDraftRef.current,
          triggerType,
        });
        if (rec) {
          setKnowledgeRec(rec);
        }
      } catch {
        // Non-blocking: never interrupt drafting
      } finally {
        setKnowledgeRecLoading(false);
      }
    },
    [
      onRecommendKnowledgeCard,
      approvedCardsOnly.length,
      activeProject.topicTitle,
      activeProject.topicPrompt,
      stepAnalysis?.currentStep.stepLabel,
    ]
  );

  useEffect(() => {
    if (!idleSuggestionEnabled) {
      setKnowledgeRec((prev) => (prev?.triggerType === 'idle_30s' ? null : prev));
      return;
    }
    if (
      isCompleted ||
      editorTab !== 'draft' ||
      openedKnowledgeCard !== null ||
      !onRecommendKnowledgeCard ||
      approvedCardsOnly.length === 0
    ) {
      return;
    }
    idleDraftTriggeredRef.current = false;
    const timer = window.setTimeout(() => {
      if (idleDraftTriggeredRef.current) return;
      idleDraftTriggeredRef.current = true;
      void requestDraftKnowledgeCard('idle_30s');
    }, IDLE_WRITING_DIFFICULTY_MS);

    return () => window.clearTimeout(timer);
  }, [
    idleSuggestionEnabled,
    isCompleted,
    editorTab,
    openedKnowledgeCard,
    onRecommendKnowledgeCard,
    approvedCardsOnly.length,
    activeProject.id,
    draftActivityTick,
    requestDraftKnowledgeCard,
  ]);

  const handleOpenDraftKnowledgeCard = (card: KnowledgeCard) => {
    const el = draftTextareaRef.current;
    if (el) {
      savedDraftCursorRef.current = {
        start: el.selectionStart ?? el.value.length,
        end: el.selectionEnd ?? el.value.length,
      };
    }
    setOpenedKnowledgeCard(card);
  };

  const handleCloseDraftKnowledgeCard = () => {
    setOpenedKnowledgeCard(null);
    window.requestAnimationFrame(() => {
      const el = draftTextareaRef.current;
      if (el) {
        el.focus();
        if (savedDraftCursorRef.current) {
          el.setSelectionRange(
            savedDraftCursorRef.current.start,
            savedDraftCursorRef.current.end
          );
        }
      }
    });
  };

  const activeStanceWarning = useMemo<StanceCheckResult | null>(() => {
    const candidates = [selfCheckResult?.stanceCheck, stepAnalysis?.stanceCheck];
    for (const check of candidates) {
      if (!check) continue;
      if (!check.isAligned && check.warningSeverity !== 'none') {
        if (!activeProject.stanceGroup || check.declaredStance === activeProject.stanceGroup) {
          return check;
        }
      }
    }
    return null;
  }, [selfCheckResult?.stanceCheck, stepAnalysis?.stanceCheck, activeProject.stanceGroup]);

  const handleSelectStance = async (nextStance: StanceGroup) => {
    if (!onChangeStanceGroup || isStanceLocked || changingStance) return;
    if (activeProject.stanceGroup === nextStance) return;
    setChangingStance(true);
    setActionError(null);
    try {
      await onChangeStanceGroup(activeProject.id, nextStance);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Chưa thể cập nhật Nhóm Quan Điểm lúc này.'
      );
    } finally {
      setChangingStance(false);
    }
  };
  const trialAiExhausted = isTrialMode && trialAiCallsUsed >= TRIAL_LIMITS.maxAiCalls;
  const trialRevisionsExhausted = isTrialMode && activeProject.revisions.length >= TRIAL_LIMITS.maxRevisions;
  const trialSocraticExhausted =
    isTrialMode &&
    (activeProject.socraticHistory.length >= TRIAL_LIMITS.maxSocraticSessions || trialAiExhausted);
  const trialNodesExhausted = isTrialMode && activeProject.nodes.length >= TRIAL_LIMITS.maxNodes;

  useEffect(() => {
    setDraftText(activeProject.draftText);
    setSelfCheckResult(null);
    setSelfCheckError(null);
    setSocraticError(null);
    setActionError(null);
    setDailyLimitNotice(null);
    setZoomTarget(null);
    setIdeaResult(null);
    setIdeaError(null);
    setIdeaStuckNote('');
    setIdeaPanelOpen(false);
    setAddedIdeaIds({});
    setLuanDeError(null);
    setAppliedLuanDeNotice(null);
    setAddedLuanDeMapIds({});
    setSubmitDrawerOpen(false);
    setSubmissionNote(activeProject.submissionNote || '');
    setSubmissionNotice(null);
    // Only reset modal/result state when switching to a different project
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProject.id]);

  useEffect(() => {
    setDraftText(activeProject.draftText);
  }, [activeProject.draftText]);

  useEffect(() => {
    if (joinedClasses.length === 0) {
      setSelectedClassId('');
      return;
    }
    setSelectedClassId((prev) =>
      prev && joinedClasses.some((c) => c.classId === prev)
        ? prev
        : activeProject.classGroupId &&
            joinedClasses.some((c) => c.classId === activeProject.classGroupId)
          ? activeProject.classGroupId
          : joinedClasses[0].classId
    );
  }, [joinedClasses, activeProject.classGroupId]);

  const wordCount = useMemo(
    () => draftText.trim().split(/\s+/).filter(Boolean).length,
    [draftText]
  );

  const savedParagraphCount = useMemo(
    () => countParagraphs(activeProject.draftText),
    [activeProject.draftText]
  );
  const currentParagraphCount = useMemo(() => countParagraphs(draftText), [draftText]);
  const unsavedAddedParagraphs = Math.max(0, currentParagraphCount - savedParagraphCount);
  const liveDailyParagraphs = Math.min(
    DAILY_WRITING_LIMITS.hardParagraphLimit,
    dailyParagraphsUsedToday + unsavedAddedParagraphs
  );
  const maxParagraphsAllowedInDraft = isDailyQuotaEnforced
    ? savedParagraphCount +
      Math.max(0, DAILY_WRITING_LIMITS.hardParagraphLimit - dailyParagraphsUsedToday)
    : Number.POSITIVE_INFINITY;
  const dailySoftReached =
    isDailyQuotaEnforced && liveDailyParagraphs >= DAILY_WRITING_LIMITS.softParagraphLimit;
  const dailyHardReached =
    isDailyQuotaEnforced && liveDailyParagraphs >= DAILY_WRITING_LIMITS.hardParagraphLimit;

  const handleDraftTextChange = (rawVal: string) => {
    setDraftActivityTick((t) => t + 1);
    const clampedVal = isTrialMode ? rawVal.slice(0, TRIAL_LIMITS.maxDraftChars) : rawVal;
    if (isDailyQuotaEnforced && countParagraphs(clampedVal) > maxParagraphsAllowedInDraft) {
      setDailyLimitNotice(
        `Đã đạt giới hạn tối đa ${DAILY_WRITING_LIMITS.hardParagraphLimit} đoạn viết mới hôm nay (mục tiêu ${DAILY_WRITING_LIMITS.softParagraphLimit}–${DAILY_WRITING_LIMITS.hardParagraphLimit} đoạn/ngày). Em vẫn có thể chỉnh sửa nội dung trong các đoạn hiện có hoặc quay lại vào ngày mai.`
      );
      return;
    }
    setDailyLimitNotice(null);
    setDraftText(clampedVal);
  };

  const hasUnsavedChanges = draftText !== activeProject.draftText;

  const nodeStructureCounts = useMemo(() => {
    const counts: Record<NodeType, number> = {
      proposition: 0,
      thesis: 0,
      claim: 0,
      evidence: 0,
      counterargument: 0,
      rebuttal: 0,
    };
    activeProject.nodes.forEach((n) => {
      counts[n.type] += 1;
    });
    return counts;
  }, [activeProject.nodes]);

  const handleSaveDraft = async (): Promise<boolean> => {
    setSavingDraft(true);
    setActionError(null);
    try {
      await onUpdateDraft(activeProject.id, draftText);
      return true;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể lưu bản nháp lúc này.');
      return false;
    } finally {
      setSavingDraft(false);
    }
  };

  const handleCheckpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (trialRevisionsExhausted || isCompleted) return;
    setSavingCheckpoint(true);
    setActionError(null);
    try {
      await onSaveCheckpoint(
        activeProject.id,
        draftText,
        checkpointNote.trim() || `Tự chỉnh sửa độc lập (${wordCount} từ)`
      );
      setCheckpointNote('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể lưu cột mốc sửa bài.');
    } finally {
      setSavingCheckpoint(false);
    }
  };

  const handleRequestSocratic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loadingSocratic) return;
    if (trialSocraticExhausted) {
      setSocraticError(
        `Chế độ dùng thử chỉ hỗ trợ tối đa ${TRIAL_LIMITS.maxSocraticSessions} phiên Socrates và ${TRIAL_LIMITS.maxAiCalls} lượt AI.`
      );
      return;
    }
    setLoadingSocratic(true);
    setSocraticError(null);
    try {
      if (hasUnsavedChanges) {
        // Lưu bản nháp trước mà không kích hoạt thêm lượt gọi AI ngầm của step-mentor
        await onUpdateDraft(activeProject.id, draftText, { skipAutoMentor: true });
      }
      await onAskSocratic(activeProject.id, socraticInput.trim());
      setSocraticInput('');
    } catch (err) {
      setSocraticError(
        err instanceof Error ? err.message : 'Không thể tạo câu hỏi gợi mở Socrates.'
      );
    } finally {
      setLoadingSocratic(false);
    }
  };

  const handleRunSelfCheck = async () => {
    if (selfCheckLoading) return;
    if (trialAiExhausted) {
      setSelfCheckError(
        `Đã hết ${TRIAL_LIMITS.maxAiCalls}/${TRIAL_LIMITS.maxAiCalls} lượt trợ lý AI dùng thử. Vui lòng chờ Admin xác nhận tài khoản học sinh để tiếp tục.`
      );
      return;
    }
    setSelfCheckLoading(true);
    setSelfCheckError(null);
    try {
      if (hasUnsavedChanges && activeProject.status !== 'completed') {
        await onUpdateDraft(activeProject.id, draftText, { skipAutoMentor: true });
      }
      const data = await postAiJson<{
        evaluation?: DraftEvaluation;
        aiCallsUsed?: number;
      }>(
        '/api/ai/evaluate-draft',
        {
          topicPrompt: activeProject.topicPrompt,
          nodes: activeProject.nodes,
          draftText,
          revisionCount: activeProject.independentRevisionCount,
          socraticCount: activeProject.socraticHistory.length,
          stanceGroup: activeProject.stanceGroup,
        },
        {
          getAuthToken: async () => (await auth.currentUser?.getIdToken()) ?? null,
          fallbackErrorMessage: 'Tự kiểm tra bản nháp thất bại.',
          onQuotaUpdate: ({ aiCallsUsed }) => {
            if (typeof aiCallsUsed === 'number' && onAiCallsUpdated) {
              onAiCallsUpdated(aiCallsUsed);
            }
          },
        }
      );
      if (!data.evaluation) {
        throw new Error('Tự kiểm tra bản nháp thất bại.');
      }
      setSelfCheckResult(data.evaluation);
    } catch (err) {
      setSelfCheckError(err instanceof Error ? err.message : 'Không thể thực hiện tự kiểm tra.');
    } finally {
      setSelfCheckLoading(false);
    }
  };

  const handleSuggestWritingIdeas = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!onSuggestWritingIdeas || ideaLoading) return;
    if (trialAiExhausted) {
      setIdeaError(
        `Đã hết ${TRIAL_LIMITS.maxAiCalls}/${TRIAL_LIMITS.maxAiCalls} lượt trợ lý AI dùng thử. Vui lòng chờ Admin xác nhận tài khoản học sinh để tiếp tục.`
      );
      return;
    }
    setIdeaPanelOpen(true);
    setIdeaLoading(true);
    setIdeaError(null);
    try {
      const result = await onSuggestWritingIdeas(
        activeProject.id,
        draftText,
        ideaStuckNote.trim() || undefined
      );
      setIdeaResult(result);
    } catch (err) {
      setIdeaError(
        err instanceof Error ? err.message : 'Hiện chưa thể gợi mở ý tưởng viết tiếp.'
      );
    } finally {
      setIdeaLoading(false);
    }
  };

  const handlePushIdeaToMap = async (spark: WritingIdeaSpark) => {
    if (!onAddNodeFromAssistant || isCompleted || trialNodesExhausted) return;
    setAddingIdeaId(spark.id);
    setIdeaError(null);
    try {
      await onAddNodeFromAssistant(
        activeProject.id,
        spark.angleType,
        spark.ideaTitle,
        `${spark.thinkingDirection} (Câu hỏi dẫn đường: ${spark.guidingQuestion})`
      );
      setAddedIdeaIds((prev) => ({ ...prev, [spark.id]: true }));
    } catch (err) {
      setIdeaError(
        err instanceof Error ? err.message : 'Không thể đưa ý tưởng lên Bản đồ Lập luận.'
      );
    } finally {
      setAddingIdeaId(null);
    }
  };

  const availableLuanDeList = useMemo(() => {
    const source = luanDeSuggestions.length > 0 ? luanDeSuggestions : BUILTIN_LUAN_DE_SUGGESTIONS;
    const activeLower = activeProject.topicTitle.trim().toLowerCase();
    const filtered = source.filter((item) => item.title.trim().toLowerCase() !== activeLower);
    return filtered.length > 0 ? filtered : source;
  }, [luanDeSuggestions, activeProject.topicTitle]);

  const currentLuanDe =
    availableLuanDeList.length > 0
      ? availableLuanDeList[((luanDeIndex % availableLuanDeList.length) + availableLuanDeList.length) % availableLuanDeList.length]
      : null;

  const currentLuanDePos =
    availableLuanDeList.length > 0
      ? (((luanDeIndex % availableLuanDeList.length) + availableLuanDeList.length) % availableLuanDeList.length) + 1
      : 0;

  const handleCycleLuanDe = () => {
    setLuanDeError(null);
    setAppliedLuanDeNotice(null);
    setLuanDeIndex((prev) => prev + 1);
  };

  const handleRequestNewLuanDe = async () => {
    if (!onSuggestTopics) return;
    if (trialAiExhausted) {
      setLuanDeError(
        `Đã dùng hết ${TRIAL_LIMITS.maxAiCalls}/${TRIAL_LIMITS.maxAiCalls} lượt AI dùng thử. Em vẫn có thể bấm "Đổi Luận đề khác" để xem các Luận đề gợi ý có sẵn.`
      );
      return;
    }
    setLuanDeBoxOpen(true);
    setLuanDeLoading(true);
    setLuanDeError(null);
    setAppliedLuanDeNotice(null);
    try {
      const avoidTitles = [
        activeProject.topicTitle,
        ...projects.map((p) => p.topicTitle),
        ...luanDeSuggestions.map((s) => s.title),
        ...seenLuanDeTitles,
      ];
      const results = await onSuggestTopics('', avoidTitles);
      if (results.length > 0) {
        setLuanDeSuggestions(results);
        setLuanDeFromAi(true);
        setLuanDeIndex(0);
        setSeenLuanDeTitles((prev) => [
          ...prev.slice(-12),
          ...results.map((r) => r.title),
        ]);
      }
    } catch (err) {
      setLuanDeError(
        err instanceof Error ? err.message : 'Hiện chưa thể gợi ý Luận đề mới bằng AI.'
      );
    } finally {
      setLuanDeLoading(false);
    }
  };

  const handleApplyLuanDeAsTopic = async (topic: SuggestedTopicItem) => {
    if (!onApplySuggestedTopic || isCompleted) return;
    setApplyingLuanDeId(topic.id);
    setLuanDeError(null);
    setAppliedLuanDeNotice(null);
    try {
      await onApplySuggestedTopic(activeProject.id, topic);
      setAppliedLuanDeNotice(`Đã đổi đề tài bài viết sang Luận đề: "${topic.title}".`);
      setLuanDeIndex((prev) => prev + 1);
    } catch (err) {
      setLuanDeError(
        err instanceof Error ? err.message : 'Không thể cập nhật Luận đề cho bài viết.'
      );
    } finally {
      setApplyingLuanDeId(null);
    }
  };

  const handleAddLuanDeToMap = async (topic: SuggestedTopicItem) => {
    if (!onAddNodeFromAssistant || isCompleted || trialNodesExhausted) return;
    setApplyingLuanDeId(`map-${topic.id}`);
    setLuanDeError(null);
    try {
      await onAddNodeFromAssistant(
        activeProject.id,
        'proposition',
        topic.title,
        topic.prompt
      );
      setAddedLuanDeMapIds((prev) => ({ ...prev, [topic.id]: true }));
      setAppliedLuanDeNotice(`Đã thêm Luận đề "${topic.title}" lên Bản đồ Lập luận.`);
    } catch (err) {
      setLuanDeError(
        err instanceof Error ? err.message : 'Không thể thêm Luận đề lên Bản đồ.'
      );
    } finally {
      setApplyingLuanDeId(null);
    }
  };

  const selectedClassEnrollment = useMemo(
    () => joinedClasses.find((c) => c.classId === selectedClassId) || joinedClasses[0] || null,
    [joinedClasses, selectedClassId]
  );

  const handleSubmitToTeacher = async () => {
    if (!onSubmitForTeacherReview || isCompleted) return;
    if (!activeProject.stanceGroup) {
      setActionError(
        'Em cần chọn 1 Nhóm Quan Điểm (Đồng tình, Phản đối hoặc Trung lập) cho Luận đề này trước khi nộp bài cho Giáo viên.'
      );
      return;
    }
    if (!selectedClassEnrollment) {
      setActionError(
        'Em cần nhập Mã Nhóm Lớp để tham gia lớp của Giáo viên trước khi nộp bài.'
      );
      return;
    }
    if (!draftText.trim() && activeProject.nodes.length === 0) {
      setActionError('Em cần viết nội dung hoặc dựng Bản đồ Lập luận trước khi nộp bài cho Giáo viên.');
      return;
    }
    setSubmittingToTeacher(true);
    setActionError(null);
    setSubmissionNotice(null);
    try {
      await onSubmitForTeacherReview(activeProject.id, draftText, {
        enrollment: selectedClassEnrollment,
        submissionNote,
      });
      setSubmitDrawerOpen(false);
      setSubmissionNotice(
        `Đã nộp sản phẩm bài viết và Bản đồ Lập luận vào Nhóm Lớp "${selectedClassEnrollment.className}" — chỉ gửi riêng tới Giáo viên ${selectedClassEnrollment.teacherName}.`
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Chưa thể nộp bài cho Giáo viên lúc này.'
      );
    } finally {
      setSubmittingToTeacher(false);
    }
  };

  const handleWithdrawFromTeacher = async () => {
    if (!onWithdrawSubmission || isCompleted) return;
    setWithdrawingSubmission(true);
    setActionError(null);
    setSubmissionNotice(null);
    try {
      await onWithdrawSubmission(activeProject.id);
      setSubmissionNotice(
        'Đã thu hồi bài nộp về chế độ riêng tư. Giáo viên/Quản trị viên không còn xem được bài này cho đến khi em nộp lại.'
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Chưa thể thu hồi bài nộp lúc này.'
      );
    } finally {
      setWithdrawingSubmission(false);
    }
  };

  const openComments = activeProject.educatorComments.filter((c) => c.status === 'open');

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-6">
      {/* Thanh thông tin bài viết */}
      <div className="mb-4 flex flex-col gap-3 border-b border-[#B7D4DB] pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B646B]">
            <span className="font-semibold text-[#1C5D73]">{activeProject.studentName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-[#357350]">{activeProject.topicCategory}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[#2B434A] tabular-nums">{wordCount} từ</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[#2B434A] tabular-nums">{activeProject.nodes.length} nút</span>
          </div>
          <h1 className="mt-1 font-display text-xl font-semibold tracking-tight text-[#12262B] sm:text-2xl">
            {activeProject.topicTitle}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-[#435D64] sm:text-sm">
            {activeProject.topicPrompt}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {!isCompleted && onRequestChangeTopic && (
            <button
              type="button"
              onClick={onRequestChangeTopic}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#9CC7D4] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C5D73] transition-colors hover:bg-[#EAF4F6] whitespace-nowrap"
              title="Đổi sang chủ đề nghị luận khác"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Đổi chủ đề
            </button>
          )}
          <select
            id="project-switcher"
            aria-label="Bài viết đang mở"
            value={activeProject.id}
            onChange={(e) => onSelectProject(e.target.value)}
            className="max-w-[260px] rounded-lg border border-[#9CC7D4] bg-white px-3 py-1.5 text-xs font-medium text-[#172B30] focus:border-[#2E7D96] focus:outline-none sm:text-sm"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.topicTitle}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Thanh Nhóm Lớp gọn 1 dòng (mở rộng khi chưa có lớp hoặc bấm Xem lớp) */}
      {onJoinClassGroup && (
        <div className="mb-3">
          <StudentClassGroupBar
            joinedClasses={joinedClasses}
            selectedClassId={selectedClassEnrollment?.classId}
            onSelectClass={setSelectedClassId}
            onJoinClassGroup={onJoinClassGroup}
            onLeaveClassGroup={onLeaveClassGroup}
            defaultExpanded={joinedClasses.length === 0}
          />
        </div>
      )}

      {/* Thanh chọn Nhóm Quan Điểm gọn 1 dòng cho Luận đề hiện tại */}
      <div className="mb-5 overflow-hidden rounded-xl border border-[#B7D4DB] bg-white shadow-xs">
        <div className="flex flex-col gap-2.5 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
            <span className="font-bold text-[#12262B]">Quan điểm:</span>
            {activeProject.stanceGroup ? (
              <span
                className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                  activeProject.stanceGroup === 'agree'
                    ? 'bg-[#E5F4EB] text-[#1F5E3B]'
                    : activeProject.stanceGroup === 'disagree'
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-[#E3F1F5] text-[#1C5D73]'
                }`}
              >
                {STANCE_GROUPS[activeProject.stanceGroup].shortLabel}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                Chưa chọn
              </span>
            )}
            <span className="text-[#4B646B]">
              {isStanceLocked ? (
                <span className="inline-flex items-center gap-1">
                  <Lock className="h-3 w-3" />
                  {isCompleted ? 'Đã chốt khi chấm' : 'Đang khóa khi nộp'}
                </span>
              ) : (
                'Thống nhất khi nộp bài'
              )}
            </span>
          </div>

          <div className="grid shrink-0 grid-cols-3 gap-1.5">
            {(['agree', 'disagree', 'neutral'] as StanceGroup[]).map((key) => {
              const meta = STANCE_GROUPS[key];
              const active = activeProject.stanceGroup === key;
              const Icon = key === 'agree' ? ThumbsUp : key === 'disagree' ? ThumbsDown : Scale;
              const activeClass =
                key === 'agree'
                  ? 'border-[#3B8258] bg-[#E5F4EB] text-[#1F5E3B] ring-1 ring-[#3B8258]'
                  : key === 'disagree'
                    ? 'border-rose-600 bg-rose-50 text-rose-800 ring-1 ring-rose-600'
                    : 'border-[#2E7D96] bg-[#E3F1F5] text-[#1C5D73] ring-1 ring-[#2E7D96]';
              return (
                <button
                  key={key}
                  type="button"
                  disabled={isStanceLocked || changingStance || !onChangeStanceGroup}
                  onClick={() => void handleSelectStance(key)}
                  title={meta.description}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-all whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-65 ${
                    active
                      ? activeClass
                      : 'border-[#C4DCE2] bg-[#FAFDFD] text-[#3C5860] hover:border-[#7FB2C2] hover:bg-[#F1F8FA]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{meta.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Cảnh báo nổi bật từ AI nếu bài viết/bản đồ lệch so với Nhóm Quan Điểm đã chọn */}
        {activeStanceWarning && (
          <div
            className={`flex flex-col gap-3 border-t px-5 py-3.5 sm:flex-row sm:items-start sm:justify-between ${
              activeStanceWarning.warningSeverity === 'wrong_group'
                ? 'border-rose-300 bg-rose-50 text-rose-900'
                : 'border-[#DFB87A] bg-[#FCF7EC] text-[#7A4C18]'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="text-xs leading-relaxed">
                <div className="font-bold">
                  {activeStanceWarning.warningTitle ||
                    'Cảnh báo từ AI: Bài viết có dấu hiệu lệch khỏi Nhóm Quan Điểm đã chọn'}
                </div>
                <p className="mt-0.5">{activeStanceWarning.warningMessage}</p>
                {activeStanceWarning.suggestedAction && (
                  <p className="mt-1 font-medium">
                    Gợi ý xử lý: {activeStanceWarning.suggestedAction}
                  </p>
                )}
              </div>
            </div>
            {!isStanceLocked &&
              onChangeStanceGroup &&
              activeStanceWarning.detectedStance !== 'unclear' &&
              activeStanceWarning.detectedStance !== activeProject.stanceGroup && (
                <button
                  type="button"
                  disabled={changingStance}
                  onClick={() =>
                    void handleSelectStance(activeStanceWarning.detectedStance as StanceGroup)
                  }
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors disabled:opacity-50 whitespace-nowrap ${
                    activeStanceWarning.warningSeverity === 'wrong_group'
                      ? 'bg-rose-700 hover:bg-rose-800'
                      : 'bg-[#9A6324] hover:bg-[#7D4F1B]'
                  }`}
                >
                  Đổi sang {STANCE_GROUPS[activeStanceWarning.detectedStance as StanceGroup].label}
                </button>
              )}
          </div>
        )}
      </div>

      {activeProject.status === 'completed' && (
        <div className="mb-5 rounded-xl border border-[#8FC4A3] bg-[#EFF8F2] px-4 py-2.5 text-xs text-[#2E6B4B]">
          Bài đã được giáo viên chấm điểm. Em có thể xem lại hoặc tạo chủ đề mới.
        </div>
      )}

      {/* Bố cục hai vùng */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Vùng trái: Không gian tự viết bài nghị luận (7 cột) */}
        <section className="flex flex-col lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 rounded-lg border border-[#B7D4DB] bg-[#E3F0F2] p-1">
              <button
                type="button"
                onClick={() => setEditorTab('draft')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  editorTab === 'draft'
                    ? 'bg-[#2E7D96] text-white font-semibold shadow-xs'
                    : 'text-[#3C5860] hover:text-[#172B30]'
                }`}
              >
                Bài viết
              </button>
              <button
                type="button"
                onClick={() => setEditorTab('outline')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  editorTab === 'outline'
                    ? 'bg-[#2E7D96] text-white font-semibold shadow-xs'
                    : 'text-[#3C5860] hover:text-[#172B30]'
                }`}
              >
                Sơ đồ ({activeProject.nodes.length})
              </button>
              <button
                type="button"
                onClick={() => setEditorTab('revisions')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  editorTab === 'revisions'
                    ? 'bg-[#2E7D96] text-white font-semibold shadow-xs'
                    : 'text-[#3C5860] hover:text-[#172B30]'
                }`}
              >
                Lịch sử ({activeProject.revisions.length})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onSuggestWritingIdeas && (
                <button
                  type="button"
                  onClick={() => {
                    setEditorTab('draft');
                    if (!ideaPanelOpen && !ideaResult && !trialAiExhausted) {
                      void handleSuggestWritingIdeas();
                    } else {
                      setIdeaPanelOpen((v) => !v);
                    }
                  }}
                  disabled={ideaLoading}
                  title="Bí ý khi đang viết? Nhận hướng gợi mở ý tưởng mới (không viết hộ văn bản)"
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50 ${
                    ideaPanelOpen
                      ? 'border-[#4A9369] bg-[#E5F2EA] text-[#2E6B4B]'
                      : 'border-[#8FC4A3] bg-white text-[#2E6B4B] hover:bg-[#EFF8F2]'
                  }`}
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  {ideaLoading ? 'Đang gợi ý...' : 'Gợi ý ý tưởng'}
                </button>
              )}
              <button
                type="button"
                onClick={handleRunSelfCheck}
                disabled={selfCheckLoading || !draftText.trim() || trialAiExhausted}
                title={
                  trialAiExhausted
                    ? `Đã dùng hết ${TRIAL_LIMITS.maxAiCalls}/${TRIAL_LIMITS.maxAiCalls} lượt AI dùng thử`
                    : 'Chấm điểm & phân tích bài làm riêng tư bằng AI'
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#7FB2C2] bg-white px-3 py-1.5 text-xs font-medium text-[#1C5D73] hover:bg-[#EAF4F6] disabled:opacity-50 whitespace-nowrap"
              >
                <BookOpen className="h-3.5 w-3.5" />
                {selfCheckLoading
                  ? 'Đang chấm AI...'
                  : trialAiExhausted
                    ? 'Hết lượt AI dùng thử'
                    : 'Chấm bởi AI'}
              </button>
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={savingDraft || !hasUnsavedChanges || activeProject.status === 'completed'}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#82B896] bg-[#EAF5EE] px-3 py-1.5 text-xs font-semibold text-[#2E6B4B] hover:bg-[#DCEEE2] disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="h-3.5 w-3.5" />
                {savingDraft ? 'Đang lưu...' : hasUnsavedChanges ? 'Lưu nháp' : 'Đã lưu'}
              </button>
            </div>
          </div>

          {editorTab === 'draft' && (
            <div className="flex flex-col overflow-hidden rounded-xl border border-[#A5CBD6] bg-white shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCEBED] bg-[#F7FBFA] px-4 py-2.5 text-xs text-[#4B646B]">
                <span>Tự viết</span>
                <div className="flex flex-wrap items-center gap-3">
                  {isDailyQuotaEnforced && (
                    <span
                      title={`Khuyến nghị ${DAILY_WRITING_LIMITS.softParagraphLimit}–${DAILY_WRITING_LIMITS.hardParagraphLimit} đoạn mới/ngày`}
                      className={`font-mono text-[11px] font-semibold tabular-nums ${
                        dailyHardReached
                          ? 'text-rose-700'
                          : dailySoftReached
                            ? 'text-[#9A6324]'
                            : 'text-[#1C5D73]'
                      }`}
                    >
                      Hôm nay: {liveDailyParagraphs}/{DAILY_WRITING_LIMITS.hardParagraphLimit} đoạn
                    </span>
                  )}
                  {isTrialMode && (
                    <span className="font-mono text-[11px] font-medium text-[#9A6324] tabular-nums">
                      {draftText.length}/{TRIAL_LIMITS.maxDraftChars} ký tự
                    </span>
                  )}
                  <span className="font-mono font-semibold text-[#357350] tabular-nums">
                    {wordCount} từ
                  </span>
                  {!isCompleted && onRecommendKnowledgeCard && approvedCardsOnly.length > 0 && (
                    <>
                      {onToggleIdleSuggestion && (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={idleSuggestionEnabled}
                          onClick={() => onToggleIdleSuggestion(!idleSuggestionEnabled)}
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            idleSuggestionEnabled
                              ? 'border-[#8FC4A3] bg-[#EFF8F2] text-[#1F5E3B] hover:bg-[#DFEFE4]'
                              : 'border-[#CBD9DD] bg-[#F7FAFA] text-[#59747B] hover:bg-[#EDF3F5]'
                          }`}
                          title={
                            idleSuggestionEnabled
                              ? 'Đang bật tự động gợi ý thẻ kiến thức sau 30 giây dừng viết (nhấn để tắt)'
                              : 'Đang tắt tự động gợi ý sau 30 giây dừng viết (nhấn để bật)'
                          }
                        >
                          <span
                            className={`relative inline-flex h-3.5 w-6 shrink-0 items-center rounded-full transition-colors ${
                              idleSuggestionEnabled ? 'bg-[#2E7D52]' : 'bg-[#B4C6CB]'
                            }`}
                          >
                            <span
                              className={`inline-block h-2.5 w-2.5 transform rounded-full bg-white shadow-xs transition-transform ${
                                idleSuggestionEnabled ? 'translate-x-3' : 'translate-x-0.5'
                              }`}
                            />
                          </span>
                          <span>Gợi ý 30s: {idleSuggestionEnabled ? 'Bật' : 'Tắt'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={knowledgeRecLoading}
                        onClick={() => void requestDraftKnowledgeCard('manual')}
                        className="inline-flex items-center gap-1 rounded-md border border-[#8FC4A3] bg-[#EFF8F2] px-2 py-1 text-[11px] font-semibold text-[#1F5E3B] hover:bg-[#DFEFE4] disabled:opacity-50 whitespace-nowrap"
                        title="Gợi ý thẻ kiến thức chuẩn đã phê duyệt ngay lúc này"
                      >
                        <BookOpenCheck className="h-3 w-3" />
                        {knowledgeRecLoading ? 'Đang tìm thẻ...' : 'Thẻ kiến thức'}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setZoomTarget({ kind: 'draft' })}
                    className="inline-flex items-center gap-1 rounded-md border border-[#B7D4DB] bg-white px-2 py-1 text-[11px] font-semibold text-[#1C5D73] hover:bg-[#EAF4F6] whitespace-nowrap"
                    title="Phóng to khung soạn thảo"
                  >
                    <Maximize2 className="h-3 w-3" />
                    Phóng to
                  </button>
                </div>
              </div>

              {(dailyLimitNotice || (isDailyQuotaEnforced && dailySoftReached)) && (
                <div
                  className={`border-b px-4 py-2 text-xs leading-relaxed ${
                    dailyLimitNotice || dailyHardReached
                      ? 'border-rose-200 bg-rose-50 text-rose-800'
                      : 'border-[#E5CFA6] bg-[#FCF9F2] text-[#8B581E]'
                  }`}
                >
                  {dailyLimitNotice
                    ? dailyLimitNotice
                    : dailyHardReached
                      ? `Đã đạt ${DAILY_WRITING_LIMITS.hardParagraphLimit}/${DAILY_WRITING_LIMITS.hardParagraphLimit} đoạn mới hôm nay. Em vẫn có thể sửa lại đoạn đã viết.`
                      : `Đã viết ${liveDailyParagraphs}/${DAILY_WRITING_LIMITS.hardParagraphLimit} đoạn hôm nay — hãy trau chuốt lập luận.`}
                </div>
              )}

              {/* Banner gợi ý thẻ kiến thức chuẩn ngay khi dừng viết 30 giây */}
              {recommendedKnowledgeCard && knowledgeRec && (
                <div className="flex flex-col gap-2.5 border-b border-[#CFE5D7] bg-[#F2FAF5] px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[#1F5E3B]">
                      <Sparkles className="h-3.5 w-3.5 shrink-0" />
                      <span className="rounded bg-[#144B5E] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white tabular-nums">
                        {recommendedKnowledgeCard.skillCode}
                      </span>
                      <span>
                        {knowledgeRec.triggerType === 'idle_30s'
                          ? 'Gợi ý ngay sau 30 giây dừng viết:'
                          : 'Thẻ kiến thức chuẩn phù hợp:'}
                      </span>
                      <span className="text-[#12262B]">{recommendedKnowledgeCard.title}</span>
                    </div>
                    <p className="mt-0.5 text-[#335443]">{knowledgeRec.reason}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenDraftKnowledgeCard(recommendedKnowledgeCard)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1F5E3B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#174B2F] whitespace-nowrap"
                    >
                      <BookOpenCheck className="h-3.5 w-3.5 shrink-0" />
                      Mở thẻ kiến thức
                    </button>
                    <button
                      type="button"
                      onClick={() => setKnowledgeRec(null)}
                      aria-label="Đóng gợi ý thẻ kiến thức"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#59747B] hover:bg-[#DFEFE4]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <textarea
                ref={draftTextareaRef}
                aria-label="Trình soạn thảo bài nghị luận xã hội"
                value={draftText}
                readOnly={isCompleted}
                maxLength={isTrialMode ? TRIAL_LIMITS.maxDraftChars : undefined}
                onFocus={() => setDraftActivityTick((t) => t + 1)}
                onChange={(e) => handleDraftTextChange(e.target.value)}
                rows={13}
                placeholder="Viết bài nghị luận của em tại đây. Dùng Bản đồ lập luận và Trợ lý bên phải khi cần kiểm chứng ý..."
                className="w-full resize-y bg-white px-5 py-4 text-[15px] leading-[1.75] text-[#172B30] placeholder:text-[#86A0A7] focus:outline-none read-only:bg-[#F9FCFC]"
              />

              {/* Thanh lưu cột mốc sửa bài */}
              <form
                onSubmit={handleCheckpoint}
                className="flex flex-col gap-2 border-t border-[#DCEBED] bg-[#F4FAF8] px-5 py-3 sm:flex-row sm:items-center"
              >
                <input
                  type="text"
                  value={checkpointNote}
                  disabled={trialRevisionsExhausted}
                  onChange={(e) => setCheckpointNote(e.target.value)}
                  placeholder={
                    trialRevisionsExhausted
                      ? `Đã đạt tối đa ${TRIAL_LIMITS.maxRevisions} cột mốc sửa bài dùng thử (chờ Admin xác nhận để lưu thêm)`
                      : 'Ghi chú lần sửa (VD: Đã bổ sung đoạn phản biện về xe buýt trung chuyển)'
                  }
                  className="flex-1 rounded-lg border border-[#A5CBD6] bg-white px-3 py-1.5 text-xs text-[#172B30] placeholder:text-[#7E989F] focus:border-[#2E7D96] focus:outline-none disabled:bg-[#F3F8F9]"
                />
                <button
                  type="submit"
                  disabled={
                    savingCheckpoint ||
                    !draftText.trim() ||
                    activeProject.status === 'completed' ||
                    trialRevisionsExhausted
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2E7D96] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#23657B] disabled:opacity-50 whitespace-nowrap"
                >
                  <History className="h-3.5 w-3.5" />
                  {savingCheckpoint
                    ? 'Đang ghi nhận...'
                    : trialRevisionsExhausted
                      ? `Đã đạt ${TRIAL_LIMITS.maxRevisions}/${TRIAL_LIMITS.maxRevisions} cột mốc`
                      : 'Lưu cột mốc sửa bài'}
                </button>
              </form>

              {/* Hộp gợi ý ý tưởng khi đang viết bài (không viết hộ văn bản) */}
              {ideaPanelOpen && onSuggestWritingIdeas && (
                <div className="border-t border-[#CFE5D7] bg-[#F4FAF6] px-5 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Lightbulb className="h-4 w-4 text-[#2E6B4B]" />
                      <h3 className="text-xs font-semibold text-[#2E6B4B]">
                        Gợi ý Ý tưởng khi đang viết (Chỉ gợi hướng tư duy, không viết hộ)
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIdeaPanelOpen(false)}
                      className="rounded p-1 text-[#59747B] hover:bg-[#E1F0E5] hover:text-[#2E6B4B]"
                      aria-label="Đóng hộp gợi ý ý tưởng"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <form
                    onSubmit={(e) => void handleSuggestWritingIdeas(e)}
                    className="mt-2.5 flex flex-col gap-2 sm:flex-row"
                  >
                    <input
                      type="text"
                      value={ideaStuckNote}
                      onChange={(e) => setIdeaStuckNote(e.target.value)}
                      placeholder="Em đang bí ý ở đoạn nào? (VD: chưa biết triển khai phản biện hay tìm ví dụ thực tế...)"
                      className="flex-1 rounded-lg border border-[#A3CEB2] bg-white px-3 py-1.5 text-xs text-[#172B30] placeholder:text-[#7E989F] focus:border-[#2E6B4B] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={ideaLoading || trialAiExhausted}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2E6B4B] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#24573C] disabled:opacity-50 whitespace-nowrap"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {ideaLoading
                        ? 'Đang gợi mở...'
                        : trialAiExhausted
                          ? 'Hết lượt AI thử'
                          : ideaResult
                            ? 'Gợi ý thêm hướng mới'
                            : 'Gợi ý ý tưởng tiếp theo'}
                    </button>
                  </form>

                  {ideaError && <p className="mt-2 text-xs text-rose-700">{ideaError}</p>}

                  {ideaResult && (
                    <div className="mt-3 space-y-2.5">
                      <p className="text-xs leading-relaxed text-[#2C444B]">
                        {ideaResult.encouragement}
                      </p>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {ideaResult.ideas.map((spark) => {
                          const alreadyAdded = Boolean(addedIdeaIds[spark.id]);
                          const toneBorder =
                            spark.angleType === 'counterargument'
                              ? 'border-[#D9B67D] bg-[#FCF9F2]'
                              : spark.angleType === 'evidence' || spark.angleType === 'rebuttal'
                                ? 'border-[#9CCAB0] bg-white'
                                : 'border-[#A5CBD6] bg-white';
                          return (
                            <div
                              key={spark.id}
                              className={`flex flex-col justify-between rounded-lg border p-3 shadow-2xs ${toneBorder}`}
                            >
                              <div>
                                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                                  <span className="text-[#1C5D73]">
                                    {spark.angleLabel} · {NODE_TYPE_LABELS[spark.angleType]}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setZoomTarget({ kind: 'ideaSpark', spark })}
                                    className="inline-flex items-center gap-0.5 text-[#4B7E8E] hover:text-[#1C5D73]"
                                    title="Phóng to ý tưởng gợi mở"
                                  >
                                    <Maximize2 className="h-3 w-3" />
                                  </button>
                                </div>
                                <div className="mt-1 text-xs font-semibold text-[#12262B]">
                                  {spark.ideaTitle}
                                </div>
                                <p className="mt-1 text-xs leading-relaxed text-[#3C5860]">
                                  {spark.thinkingDirection}
                                </p>
                                <p className="mt-1.5 rounded bg-[#F3F9FA] px-2 py-1 text-[11px] font-medium text-[#1C5D73]">
                                  Câu hỏi gợi mở: {spark.guidingQuestion}
                                </p>
                                {spark.suggestedSourceHint && (
                                  <p className="mt-1 text-[11px] text-[#59747B]">
                                    Gợi ý nguồn/dẫn chứng: {spark.suggestedSourceHint}
                                  </p>
                                )}
                              </div>

                              {onAddNodeFromAssistant && !isCompleted && (
                                <div className="mt-2.5 flex justify-end border-t border-[#E4F0F0] pt-2">
                                  <button
                                    type="button"
                                    disabled={
                                      alreadyAdded ||
                                      addingIdeaId === spark.id ||
                                      trialNodesExhausted
                                    }
                                    onClick={() => void handlePushIdeaToMap(spark)}
                                    className="inline-flex items-center gap-1 rounded-md border border-[#82B896] bg-[#EFF8F2] px-2 py-1 text-[11px] font-semibold text-[#2E6B4B] hover:bg-[#DFEFE4] disabled:opacity-50"
                                  >
                                    <Plus className="h-3 w-3" />
                                    {alreadyAdded
                                      ? 'Đã đưa lên Bản đồ'
                                      : addingIdeaId === spark.id
                                        ? 'Đang thêm...'
                                        : trialNodesExhausted
                                          ? `Đạt ${TRIAL_LIMITS.maxNodes} nút thử`
                                          : 'Đưa lên Bản đồ'}
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {editorTab === 'outline' && (
            <div className="rounded-xl border border-[#A5CBD6] bg-white p-5 shadow-[0_8px_24px_rgba(46,125,150,0.08)]">
              <div className="mb-4 flex items-center justify-between border-b border-[#DCEBED] pb-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-[#1C5D73]">
                    Độ phủ Cấu trúc Bản đồ Lập luận
                  </h2>
                  <p className="text-xs text-[#4B646B]">
                    Luận đề {nodeStructureCounts.proposition} · Luận điểm {nodeStructureCounts.thesis} · Luận cứ{' '}
                    {nodeStructureCounts.claim} · Dẫn chứng {nodeStructureCounts.evidence} · Phản biện{' '}
                    {nodeStructureCounts.counterargument} · Bác bỏ {nodeStructureCounts.rebuttal}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenArgumentMap()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#4A9369] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#3A7B56] whitespace-nowrap"
                >
                  <GitBranch className="h-3.5 w-3.5" />
                  Mở Bản Đồ Trực Quan
                </button>
              </div>

              {activeProject.nodes.length === 0 ? (
                <div className="py-10 text-center text-sm text-[#4B646B]">
                  Chưa có nút lập luận nào. Hãy mở Bản đồ trực quan để phác thảo luận điểm và luận cứ.
                </div>
              ) : (
                <div className="divide-y divide-[#E4F0F0]">
                  {activeProject.nodes.map((node: ArgumentNode) => (
                    <div
                      key={node.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setZoomTarget({ kind: 'node', node })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setZoomTarget({ kind: 'node', node });
                        }
                      }}
                      className="flex cursor-pointer items-start justify-between gap-4 rounded-lg px-2 py-3.5 transition-colors hover:bg-[#F3FAFA] focus-visible:outline-2 focus-visible:outline-[#2E7D96]"
                    >
                      <div>
                        <div className="flex items-center gap-2 text-xs text-[#59747B]">
                          <span className="font-semibold text-[#357350]">{NODE_TYPE_LABELS[node.type]}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {node.linkedParagraphIndex !== null && node.linkedParagraphIndex !== undefined
                              ? `Gắn với Đoạn ${node.linkedParagraphIndex + 1}`
                              : 'Chưa gắn vào đoạn văn'}
                          </span>
                        </div>
                        <div className="mt-1 text-sm font-semibold text-[#172B30]">{node.title}</div>
                        <p className="mt-0.5 text-sm leading-relaxed text-[#435D64]">{node.reasoning}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#4B7E8E] whitespace-nowrap">
                          <Maximize2 className="h-3.5 w-3.5" />
                          Phóng to
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenArgumentMap(node.id);
                          }}
                          className="shrink-0 text-xs font-semibold text-[#2E7D96] hover:underline whitespace-nowrap"
                        >
                          Mở bản đồ
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {editorTab === 'revisions' && (
            <div className="rounded-xl border border-[#A5CBD6] bg-white p-5 shadow-[0_8px_24px_rgba(46,125,150,0.08)]">
              <h2 className="font-display text-lg font-semibold text-[#1C5D73]">
                Lịch sử sửa bài
              </h2>
              <p className="mt-0.5 text-xs text-[#4B646B]">
                Nhấn vào 1 mốc để xem lại bản nháp.
              </p>

              {activeProject.revisions.length === 0 ? (
                <div className="py-10 text-center text-sm text-[#4B646B]">
                  Chưa có mốc nào. Nhấn &ldquo;Lưu mốc&rdquo; bên dưới khung viết.
                </div>
              ) : (
                <div className="mt-4 divide-y divide-[#E4F0F0]">
                  {[...activeProject.revisions].reverse().map((rev) => (
                    <button
                      key={rev.id}
                      type="button"
                      onClick={() => setZoomTarget({ kind: 'revision', revision: rev })}
                      className="block w-full rounded-lg px-2 py-3.5 text-left transition-colors hover:bg-[#F3FAFA]"
                    >
                      <div className="flex items-center justify-between text-xs text-[#59747B]">
                        <span className="font-semibold text-[#357350]">{rev.note}</span>
                        <span className="inline-flex items-center gap-2 font-mono tabular-nums">
                          <span>
                            {rev.wordCount} từ · {new Date(rev.timestamp).toLocaleDateString('vi-VN')}
                          </span>
                          <Maximize2 className="h-3.5 w-3.5 text-[#4B7E8E]" />
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-sm text-[#2C444B]">{rev.text}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {actionError && (
            <div className="mt-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {actionError}
            </div>
          )}

          {submissionNotice && (
            <div className="mt-4 rounded-xl border border-[#8FC4A3] bg-[#EFF8F2] px-4 py-3 text-sm text-[#2E6B4B]">
              {submissionNotice}
            </div>
          )}

          {/* Thanh Đánh giá & Nộp bài gọn gàng */}
          {!isCompleted && (
            <div className="mt-4 rounded-xl border border-[#B7D4DB] bg-white px-4 py-3.5 shadow-xs">
              {isSubmittedForTeacher ? (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <GraduationCap className="h-4 w-4 shrink-0 text-[#2E6B4B]" />
                      <span className="font-semibold text-[#12262B]">Đã nộp cho Giáo viên</span>
                      {activeProject.stanceGroup && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                            activeProject.stanceGroup === 'agree'
                              ? 'bg-[#E5F4EB] text-[#1F5E3B]'
                              : activeProject.stanceGroup === 'disagree'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-[#E3F1F5] text-[#1C5D73]'
                          }`}
                        >
                          {STANCE_GROUPS[activeProject.stanceGroup].shortLabel}
                        </span>
                      )}
                      {activeProject.classGroupName && (
                        <span className="font-medium text-[#1C5D73]">
                          · {activeProject.classGroupName}
                        </span>
                      )}
                      {activeProject.targetTeacherName && (
                        <span className="inline-flex items-center gap-1 text-[#435D64]">
                          · <strong className="text-[#12262B]">{activeProject.targetTeacherName}</strong>
                          <RoleTitleBadge role="teacher" />
                        </span>
                      )}
                    </div>
                    {activeProject.submissionNote && (
                      <p className="mt-1 truncate text-xs text-[#4B646B]">
                        Lời nhắn: {activeProject.submissionNote}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRunSelfCheck}
                      disabled={selfCheckLoading || !draftText.trim() || trialAiExhausted}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#9CC7D4] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C5D73] hover:bg-[#EAF4F6] disabled:opacity-50 whitespace-nowrap"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {selfCheckLoading ? 'Đang chấm...' : 'Chấm AI'}
                    </button>
                    {onWithdrawSubmission && (
                      <button
                        type="button"
                        onClick={handleWithdrawFromTeacher}
                        disabled={withdrawingSubmission}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4B68A] bg-[#FCF9F2] px-3 py-1.5 text-xs font-semibold text-[#8A561E] hover:bg-[#F7EFE0] disabled:opacity-50 whitespace-nowrap"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {withdrawingSubmission ? 'Đang thu hồi...' : 'Thu hồi'}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2 text-xs">
                      <Lock className="h-3.5 w-3.5 shrink-0 text-[#2E7D96]" />
                      <span className="font-semibold text-[#12262B]">Nộp bài?</span>
                      <span className="text-[#4B646B]">
                        Bài nháp luôn riêng tư cho tới khi nộp.
                      </span>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleRunSelfCheck}
                        disabled={selfCheckLoading || !draftText.trim() || trialAiExhausted}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#9CC7D4] bg-[#F5FAFA] px-3 py-1.5 text-xs font-semibold text-[#1C5D73] transition-colors hover:bg-[#EAF4F6] disabled:opacity-50 whitespace-nowrap"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {selfCheckLoading ? 'Đang chấm...' : 'Chấm AI'}
                      </button>
                      {onSubmitForTeacherReview && (
                        <button
                          type="button"
                          onClick={() => {
                            setActionError(null);
                            setSubmitDrawerOpen((open) => !open);
                          }}
                          disabled={!draftText.trim() && activeProject.nodes.length === 0}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap ${
                            submitDrawerOpen
                              ? 'bg-[#2E6B4B] text-white'
                              : 'bg-[#4A9369] text-white hover:bg-[#3B7D56]'
                          }`}
                        >
                          <GraduationCap className="h-3.5 w-3.5" />
                          Nộp bài
                        </button>
                      )}
                    </div>
                  </div>

                    {submitDrawerOpen && onSubmitForTeacherReview && (
                      <div className="rounded-xl border border-[#8FC4A3] bg-[#F4FAF6] p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#12262B]">
                            Xác nhận nộp bài
                          </span>
                          <span className="font-mono text-[11px] text-[#2E6B4B] tabular-nums">
                            {wordCount} từ · {activeProject.nodes.length} nút · {activeProject.edges.length} liên kết
                          </span>
                        </div>

                        {activeProject.stanceGroup ? (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#B7D4DB] bg-white px-3.5 py-2 text-xs">
                            <span className="text-[#435D64]">
                              Quan điểm nộp bài:
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                activeProject.stanceGroup === 'agree'
                                  ? 'bg-[#E5F4EB] text-[#1F5E3B]'
                                  : activeProject.stanceGroup === 'disagree'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-[#E3F1F5] text-[#1C5D73]'
                              }`}
                            >
                              {STANCE_GROUPS[activeProject.stanceGroup].label}
                            </span>
                          </div>
                        ) : (
                          <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                            Chọn 1 <strong>Quan điểm</strong> ở thanh phía trên trước khi nộp.
                          </div>
                        )}

                        {activeStanceWarning && (
                          <div className="rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs leading-relaxed text-rose-900">
                            <div className="flex items-center gap-1.5 font-bold">
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                              <span>AI cảnh báo bài có thể lệch quan điểm</span>
                            </div>
                            <p className="mt-1">{activeStanceWarning.warningMessage}</p>
                          </div>
                        )}

                        {joinedClasses.length === 0 ? (
                          <div className="rounded-lg border border-[#E5CFA6] bg-[#FCF9F2] px-3.5 py-2.5 text-xs text-[#8B581E]">
                            Nhập <strong>Mã lớp</strong> của thầy/cô ở thanh <strong>Nhóm Lớp</strong> phía trên để nộp bài.
                          </div>
                        ) : (
                          <>
                            <div>
                              <label
                                htmlFor="student-target-class"
                                className="block text-xs font-medium text-[#243B41]"
                              >
                                Chọn lớp nhận bài
                              </label>
                              <select
                                id="student-target-class"
                                value={selectedClassEnrollment?.classId || ''}
                                onChange={(e) => setSelectedClassId(e.target.value)}
                                className="mt-1.5 w-full rounded-lg border border-[#A3CEB2] bg-white px-3 py-2 text-xs font-medium text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
                              >
                                {joinedClasses.map((c) => (
                                  <option key={c.id} value={c.classId}>
                                    {c.className} — GV: {c.teacherName} ({c.classId})
                                  </option>
                                ))}
                              </select>
                              {selectedClassEnrollment && (
                                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#2E6B4B]">
                                  <span>Chỉ gửi tới</span>
                                  <strong className="text-[#12262B]">
                                    {selectedClassEnrollment.teacherName}
                                  </strong>
                                  <RoleTitleBadge role="teacher" />
                                  <span>({selectedClassEnrollment.className}).</span>
                                </div>
                              )}
                            </div>

                            <div>
                              <label
                                htmlFor="student-submission-note"
                                className="block text-xs font-medium text-[#243B41]"
                              >
                                Lời nhắn (tùy chọn)
                              </label>
                              <textarea
                                id="student-submission-note"
                                rows={2}
                                maxLength={500}
                                value={submissionNote}
                                onChange={(e) => setSubmissionNote(e.target.value)}
                                placeholder="VD: Em cần góp ý thêm ở đoạn 3..."
                                className="mt-1.5 w-full rounded-lg border border-[#A3CEB2] bg-white px-3 py-2 text-xs text-[#172B30] placeholder:text-[#7D989F] focus:border-[#2E7D96] focus:outline-none"
                              />
                            </div>
                          </>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-[#435D64]">
                            Có thể thu hồi trước khi giáo viên chấm.
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setSubmitDrawerOpen(false)}
                              className="rounded-lg border border-[#B7D4DB] bg-white px-3 py-1.5 text-xs font-medium text-[#3C5860] hover:bg-[#EAF4F6]"
                            >
                              Huỷ
                            </button>
                            <button
                              type="button"
                              onClick={handleSubmitToTeacher}
                              disabled={
                                submittingToTeacher ||
                                !selectedClassEnrollment ||
                                !activeProject.stanceGroup
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#2E7D96] to-[#4A9369] px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:brightness-105 disabled:opacity-50"
                            >
                              <Send className="h-3.5 w-3.5" />
                              {submittingToTeacher ? 'Đang nộp...' : 'Xác nhận nộp'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
            </div>
          )}

          {/* Kết quả tự kiểm tra Rubric bởi AI */}
          {selfCheckError && (
            <div className="mt-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {selfCheckError}
            </div>
          )}

          {selfCheckResult && (
            <div
              role="button"
              tabIndex={0}
              onClick={() => setZoomTarget({ kind: 'selfCheck', evaluation: selfCheckResult })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setZoomTarget({ kind: 'selfCheck', evaluation: selfCheckResult });
                }
              }}
              className="mt-4 cursor-pointer rounded-xl border border-[#8FC4A3] bg-[#F4FAF6] p-5 shadow-[0_6px_20px_rgba(74,147,105,0.08)] transition-colors hover:bg-[#ECF6F0] focus-visible:outline-2 focus-visible:outline-[#4A9369]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CFE5D7] pb-3">
                <h3 className="text-sm font-semibold text-[#2E6B4B]">
                  Chấm điểm AI (Riêng tư)
                </h3>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs font-medium text-[#1C5D73] tabular-nums">
                    Luận điểm {selfCheckResult.suggestedRubric.thesisClarity}/4 · Nhân quả{' '}
                    {selfCheckResult.suggestedRubric.causalReasoning}/4 · Dẫn chứng{' '}
                    {selfCheckResult.suggestedRubric.evidenceIntegration}/4 · Phản biện{' '}
                    {selfCheckResult.suggestedRubric.counterargumentDepth}/4
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#2E6B4B]">
                    <Maximize2 className="h-3.5 w-3.5" />
                    Phóng to
                  </span>
                </div>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#243B41]">{selfCheckResult.educatorBrief}</p>
              {selfCheckResult.stanceCheck && (
                <div
                  className={`mt-3 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
                    selfCheckResult.stanceCheck.isAligned
                      ? 'border-[#9CCAB0] bg-white text-[#23573A]'
                      : selfCheckResult.stanceCheck.warningSeverity === 'wrong_group'
                        ? 'border-rose-300 bg-rose-50 text-rose-900'
                        : 'border-[#DFB87A] bg-[#FCF7EC] text-[#7A4C18]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">
                      {selfCheckResult.stanceCheck.isAligned
                        ? 'Kiểm tra Nhóm Quan Điểm: Nhất quán với nhóm đã chọn'
                        : selfCheckResult.stanceCheck.warningTitle ||
                          'Cảnh báo lệch Nhóm Quan Điểm'}
                    </span>
                    {!selfCheckResult.stanceCheck.isAligned &&
                      !isStanceLocked &&
                      onChangeStanceGroup &&
                      selfCheckResult.stanceCheck.detectedStance !== 'unclear' &&
                      selfCheckResult.stanceCheck.detectedStance !== activeProject.stanceGroup && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleSelectStance(
                              selfCheckResult.stanceCheck!.detectedStance as StanceGroup
                            );
                          }}
                          className="rounded-md bg-rose-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-800"
                        >
                          Đổi sang{' '}
                          {
                            STANCE_GROUPS[
                              selfCheckResult.stanceCheck.detectedStance as StanceGroup
                            ].label
                          }
                        </button>
                      )}
                  </div>
                  {selfCheckResult.stanceCheck.warningMessage && (
                    <p className="mt-1">{selfCheckResult.stanceCheck.warningMessage}</p>
                  )}
                </div>
              )}
              <div className="mt-3 space-y-2">
                <div className="text-xs font-semibold text-[#1C5D73]">Câu hỏi định hướng lần sửa tiếp theo</div>
                {selfCheckResult.revisionQuestions.map((q, i) => (
                  <div key={i} className="rounded-lg border border-[#B7D4DB] bg-white px-3.5 py-2.5 text-sm text-[#172B30]">
                    {q}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Kết quả Chấm Rubric chính thức từ Giáo viên */}
          {activeProject.rubric && (
            <div className="mt-6 overflow-hidden rounded-xl border border-[#82B896] bg-white shadow-[0_8px_24px_rgba(74,147,105,0.1)]">
              <div className="h-1.5 w-full bg-gradient-to-r from-[#2E7D96] to-[#4A9369]" />
              <div className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCEBED] pb-3">
                  <div className="flex items-center gap-2">
                    <Award className="h-5 w-5 text-[#2E6B4B]" />
                    <div>
                      <h3 className="text-sm font-semibold text-[#12262B]">
                        Điểm giáo viên chấm
                      </h3>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#59747B]">
                        <span className="font-semibold text-[#172B30]">
                          {activeProject.rubric.evaluatorName}
                        </span>
                        <RoleTitleBadge role="teacher" />
                        {activeProject.rubric.evaluatedAt
                          ? `· ${new Date(activeProject.rubric.evaluatedAt).toLocaleString('vi-VN')}`
                          : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-xl font-bold text-[#2E6B4B]">
                      {activeProject.postTestScore ??
                        Math.round(
                          ((activeProject.rubric.thesisClarity +
                            activeProject.rubric.causalReasoning +
                            activeProject.rubric.evidenceIntegration +
                            activeProject.rubric.counterargumentDepth) /
                            16) *
                            100
                        )}
                      /100
                    </div>
                    <div className="text-[11px] text-[#59747B]">
                      Tổng Rubric:{' '}
                      {activeProject.rubric.thesisClarity +
                        activeProject.rubric.causalReasoning +
                        activeProject.rubric.evidenceIntegration +
                        activeProject.rubric.counterargumentDepth}
                      /16
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {[
                    { label: 'Luận điểm chính', score: activeProject.rubric.thesisClarity },
                    { label: 'Lập luận nhân quả', score: activeProject.rubric.causalReasoning },
                    { label: 'Dẫn chứng thực tiễn', score: activeProject.rubric.evidenceIntegration },
                    { label: 'Phản biện & Bác bỏ', score: activeProject.rubric.counterargumentDepth },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-lg border border-[#DCEBED] bg-[#F7FBFA] px-3 py-2.5 text-center"
                    >
                      <div className="text-[11px] font-medium text-[#4B646B]">{item.label}</div>
                      <div className="mt-1 font-mono text-base font-bold text-[#1C5D73] tabular-nums">
                        {item.score}/4
                      </div>
                    </div>
                  ))}
                </div>

                {activeProject.rubric.summaryNote && (
                  <div className="mt-4 rounded-lg border border-[#CFE5D7] bg-[#F4FAF6] px-4 py-3">
                    <div className="text-xs font-semibold text-[#2E6B4B]">
                      Nhận xét tổng kết của Giáo viên
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-[#172B30]">
                      {activeProject.rubric.summaryNote}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Phản hồi thời gian thực từ Giáo viên */}
          {activeProject.educatorComments.length > 0 && (
            <div className="mt-6 rounded-xl border border-[#A5CBD6] bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between border-b border-[#DCEBED] pb-3">
                <h3 className="text-sm font-semibold text-[#1C5D73]">
                  Nhận xét từ Giáo viên ({openComments.length} chưa xử lý)
                </h3>
                {activeProject.rubric && (
                  <span className="font-mono text-xs font-semibold text-[#357350] tabular-nums">
                    Điểm Rubric gần nhất:{' '}
                    {activeProject.rubric.thesisClarity +
                      activeProject.rubric.causalReasoning +
                      activeProject.rubric.evidenceIntegration +
                      activeProject.rubric.counterargumentDepth}
                    /16
                  </span>
                )}
              </div>
              <div className="mt-3 divide-y divide-[#E4F0F0]">
                {activeProject.educatorComments.map((c) => (
                  <div
                    key={c.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setZoomTarget({ kind: 'comment', comment: c })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setZoomTarget({ kind: 'comment', comment: c });
                      }
                    }}
                    className="flex cursor-pointer items-start justify-between gap-4 rounded-lg px-2 py-3 transition-colors hover:bg-[#F3FAFA] focus-visible:outline-2 focus-visible:outline-[#2E7D96]"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#59747B]">
                        <span className="font-semibold text-[#172B30]">{c.authorName}</span>
                        <RoleTitleBadge role="teacher" />
                        <span aria-hidden="true">·</span>
                        <span>
                          {c.targetType === 'paragraph' && c.targetId
                            ? `Đoạn ${Number(c.targetId) + 1}`
                            : c.targetType === 'node'
                              ? 'Nút bản đồ'
                              : 'Nhận xét chung'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={c.status === 'resolved' ? 'font-medium text-[#2E6B4B]' : 'font-medium text-amber-700'}>
                          {c.status === 'resolved' ? 'Đã xử lý' : 'Cần chỉnh sửa'}
                        </span>
                      </div>
                      <p className="mt-1 text-sm leading-relaxed text-[#2C444B]">{c.comment}</p>
                    </div>
                    <button
                      type="button"
                      disabled={isCompleted}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActionError(null);
                        void onResolveComment(
                          activeProject.id,
                          c.id,
                          c.status === 'resolved' ? 'open' : 'resolved'
                        ).catch((err) => {
                          setActionError(
                            err instanceof Error ? err.message : 'Không thể cập nhật trạng thái nhận xét.'
                          );
                        });
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#9CC7D4] px-2.5 py-1 text-xs font-medium text-[#1C5D73] hover:bg-[#EAF4F6] disabled:opacity-45 whitespace-nowrap"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {c.status === 'resolved' ? 'Mở lại' : 'Đánh dấu đã sửa'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Vùng phải: Gợi ý Luận đề (thu gọn) + Trợ lý Theo bước & Socrates (5 cột) */}
        <aside className="flex flex-col gap-4 lg:col-span-5">
          {currentLuanDe && (
            <div className="rounded-xl border border-[#A3CEB2] bg-white px-4 py-3 text-[#172B30] shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EFF8F2] text-[#2E6B4B]">
                    <Target className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate font-display text-sm font-semibold text-[#12262B]">
                      Luận đề gợi ý
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLuanDeBoxOpen((v) => !v)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#A3CEB2] bg-[#F4FAF6] px-2.5 py-1 text-xs font-semibold text-[#2E6B4B] hover:bg-[#E4F3EA] whitespace-nowrap"
                  aria-label={luanDeBoxOpen ? 'Thu gọn hộp Luận đề mới' : 'Mở hộp Luận đề mới'}
                >
                  <span>{luanDeBoxOpen ? 'Thu gọn' : 'Xem gợi ý'}</span>
                  {luanDeBoxOpen ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

                {luanDeBoxOpen && (
                  <div className="mt-3 space-y-3 border-t border-[#E2F0E7] pt-3">
                    {luanDeError && <p className="text-xs text-rose-700">{luanDeError}</p>}
                    {appliedLuanDeNotice && (
                      <p className="rounded-lg border border-[#A3CEB2] bg-[#EFF8F2] px-3 py-2 text-xs font-medium text-[#2E6B4B]">
                        {appliedLuanDeNotice}
                      </p>
                    )}

                    <div className="rounded-lg border border-[#B7D4DB] bg-[#F8FCFC] p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-semibold">
                        <span className="text-[#1C5D73]">
                          {luanDeFromAi ? 'AI vừa đề xuất' : 'Gợi ý sẵn'} · {currentLuanDePos}/
                          {availableLuanDeList.length}
                        </span>
                        <span className="text-[#2E6B4B]">{currentLuanDe.category}</span>
                      </div>

                      <h3 className="mt-1.5 text-sm font-semibold leading-snug text-[#12262B]">
                        {currentLuanDe.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#2C444B]">
                        {currentLuanDe.prompt}
                      </p>

                      {currentLuanDe.starterAngles.length > 0 && (
                        <p className="mt-2 rounded-md border border-[#DCEBED] bg-white px-2.5 py-2 text-[11px] leading-relaxed text-[#435D64]">
                          <span className="font-semibold text-[#1C5D73]">Câu hỏi mở đầu để viết: </span>
                          {currentLuanDe.starterAngles[0]}
                        </p>
                      )}

                      {!isCompleted && (
                        <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-[#DCEBED] pt-2.5">
                          {onAddNodeFromAssistant && (
                            <button
                              type="button"
                              disabled={
                                Boolean(addedLuanDeMapIds[currentLuanDe.id]) ||
                                applyingLuanDeId === `map-${currentLuanDe.id}` ||
                                trialNodesExhausted
                              }
                              onClick={() => void handleAddLuanDeToMap(currentLuanDe)}
                              className="inline-flex items-center gap-1 rounded-md border border-[#8FC4A3] bg-[#EFF8F2] px-2.5 py-1.5 text-[11px] font-semibold text-[#2E6B4B] hover:bg-[#DFEFE4] disabled:opacity-50"
                            >
                              <Plus className="h-3 w-3" />
                              {addedLuanDeMapIds[currentLuanDe.id]
                                ? 'Đã lên Bản đồ'
                                : applyingLuanDeId === `map-${currentLuanDe.id}`
                                  ? 'Đang thêm...'
                                  : 'Thêm vào Bản đồ'}
                            </button>
                          )}
                          {onApplySuggestedTopic && (
                            <button
                              type="button"
                              disabled={applyingLuanDeId === currentLuanDe.id}
                              onClick={() => void handleApplyLuanDeAsTopic(currentLuanDe)}
                              className="inline-flex items-center gap-1 rounded-md bg-[#2E7D96] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#23657B] disabled:opacity-50"
                            >
                              <ArrowRight className="h-3 w-3" />
                              {applyingLuanDeId === currentLuanDe.id
                                ? 'Đang áp dụng...'
                                : 'Dùng làm Luận đề bài viết'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={handleCycleLuanDe}
                        disabled={luanDeLoading}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#A5CBD6] bg-white px-3 py-1.5 text-xs font-medium text-[#1C5D73] hover:bg-[#EDF6F8] disabled:opacity-50 whitespace-nowrap"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Đổi Luận đề khác
                      </button>
                      {onSuggestTopics && (
                        <button
                          type="button"
                          onClick={() => void handleRequestNewLuanDe()}
                          disabled={luanDeLoading || trialAiExhausted}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#2E7D96] to-[#4A9369] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-all hover:brightness-105 disabled:opacity-50 whitespace-nowrap"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          {luanDeLoading
                            ? 'AI đang chọn Luận đề...'
                            : trialAiExhausted
                              ? 'Hết lượt AI thử'
                              : 'AI cho Luận đề mới'}
                        </button>
                      )}
                    </div>
                  </div>
                )}
            </div>
          )}

          <div className="rounded-xl border border-[#A5CBD6] bg-[#F7FBFA] p-4 text-[#172B30] shadow-xs">
            <div className="border-b border-[#D2E6EA] pb-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-[#1C5D73]">
                  {assistantTab === 'mentor' ? 'Trợ lý Lập luận' : 'Hỏi đáp Socrates'}
                </h2>
                <HelpCircle className="h-4 w-4 shrink-0 text-[#2E6B4B]" />
              </div>

              <div className="mt-3 grid grid-cols-2 gap-1 rounded-lg border border-[#B7D4DB] bg-[#E3F0F2] p-1">
                <button
                  type="button"
                  onClick={() => setAssistantTab('mentor')}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    assistantTab === 'mentor'
                      ? 'bg-[#2E7D96] font-semibold text-white shadow-xs'
                      : 'text-[#3C5860] hover:text-[#172B30]'
                  }`}
                >
                  Theo bước
                  {stepAnalysis && stepAnalysis.contradictions.length > 0
                    ? ` (${stepAnalysis.contradictions.length})`
                    : ''}
                </button>
                <button
                  type="button"
                  onClick={() => setAssistantTab('socrates')}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    assistantTab === 'socrates'
                      ? 'bg-[#2E7D96] font-semibold text-white shadow-xs'
                      : 'text-[#3C5860] hover:text-[#172B30]'
                  }`}
                >
                  Socrates ({activeProject.socraticHistory.length})
                </button>
              </div>
            </div>

            {assistantTab === 'mentor' ? (
              <div className="mt-4">
                <StepMentorPanel
                  project={activeProject}
                  draftText={draftText}
                  analysis={stepAnalysis}
                  loading={stepMentorLoading}
                  error={stepMentorError}
                  autoFollow={autoFollowSteps}
                  isTrialMode={isTrialMode}
                  trialAiCallsUsed={trialAiCallsUsed}
                  onToggleAutoFollow={onToggleAutoFollowSteps}
                  onRunAnalysis={(recentAction) => onRunStepMentor(activeProject.id, recentAction)}
                  onAddDefenseNode={
                    onAddNodeFromAssistant
                      ? (nodeType, title, reasoning) =>
                          onAddNodeFromAssistant(activeProject.id, nodeType, title, reasoning)
                      : undefined
                  }
                  onSwitchStanceGroup={
                    onChangeStanceGroup && !isStanceLocked
                      ? (nextStance) => handleSelectStance(nextStance)
                      : undefined
                  }
                  onOpenArgumentMap={() => onOpenArgumentMap()}
                />
              </div>
            ) : (
              <>
                <form onSubmit={handleRequestSocratic} className="mt-4 space-y-2.5">
              <label htmlFor="socratic-goal" className="block text-xs font-semibold text-[#2E6B4B]">
                Muốn kiểm tra ý nào?
              </label>
              <textarea
                id="socratic-goal"
                rows={2}
                value={socraticInput}
                onChange={(e) => setSocraticInput(e.target.value)}
                placeholder="VD: Kiểm tra luận cứ, phản biện hoặc dẫn chứng..."
                className="w-full rounded-lg border border-[#A5CBD6] bg-white px-3 py-2 text-sm text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
              />
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onOpenArgumentMap()}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#2E7D96] hover:text-[#357350] whitespace-nowrap"
                >
                  Mở Bản đồ
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="submit"
                  disabled={loadingSocratic || trialSocraticExhausted}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#2E7D96] to-[#4A9369] px-4 py-2 text-xs font-semibold text-white shadow-[0_4px_14px_rgba(46,125,150,0.25)] transition-transform hover:scale-[1.02] disabled:opacity-60 whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" />
                  {loadingSocratic
                    ? 'Đang tạo câu hỏi...'
                    : trialSocraticExhausted
                      ? 'Hết lượt thử'
                      : 'Nhận câu hỏi'}
                </button>
              </div>
              {trialSocraticExhausted && (
                <p className="text-xs text-[#9A6324]">
                  Hết {TRIAL_LIMITS.maxSocraticSessions} lượt hỏi đáp học thử. Mở khóa khi tài khoản được duyệt.
                </p>
              )}
              {socraticError && <p className="text-xs text-rose-700">{socraticError}</p>}
            </form>

            {/* Lịch sử gợi mở Socrates */}
            <div className="mt-6 space-y-5">
              {activeProject.socraticHistory.length === 0 ? (
                <div className="animate-float-gentle rounded-lg border border-dashed border-[#8FC1CF] bg-[#EAF4F6] px-4 py-5 text-center text-xs text-[#3C5860]">
                  Nhấn &ldquo;Nhận câu hỏi&rdquo; để kiểm tra lập luận.
                </div>
              ) : (
                activeProject.socraticHistory.map((interaction) => (
                  <div
                    key={interaction.id}
                    className="border-t border-[#D2E6EA] pt-4 first:border-t-0 first:pt-0"
                  >
                    <div className="flex items-center justify-between text-xs text-[#59747B]">
                      <span className="font-semibold text-[#1C5D73]">{interaction.focusArea}</span>
                      <span className="font-mono tabular-nums">
                        {new Date(interaction.timestamp).toLocaleTimeString('vi-VN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#435D64]">
                      {interaction.diagnosticSummary}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setZoomTarget({
                          kind: 'mapHint',
                          focusArea: interaction.focusArea,
                          diagnosticSummary: interaction.diagnosticSummary,
                          suggestedMapAction: interaction.suggestedMapAction,
                        })
                      }
                      className="animate-float-gentle hover-pause-float mt-2 block w-full rounded-lg border border-[#9CCAB0] bg-[#E5F2EA] px-3 py-2 text-left text-xs text-[#1D3B2B] shadow-xs transition-colors hover:bg-[#D9EBDF]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#2E6B4B]">Gợi ý bản đồ:</span>
                        <Maximize2 className="h-3 w-3 shrink-0 text-[#2E6B4B]" />
                      </div>
                      <span className="mt-0.5 block">{interaction.suggestedMapAction}</span>
                    </button>

                    <div className="mt-3 space-y-3">
                      {interaction.questions.map((q) => {
                        const draftVal = reflectionDrafts[q.id] ?? q.studentResponse ?? '';
                        const isConverting = convertingQuestionId === q.id;
                        return (
                          <div
                            key={q.id}
                            onClick={() =>
                              setZoomTarget({
                                kind: 'socraticQuestion',
                                interactionId: interaction.id,
                                focusArea: interaction.focusArea,
                                question: q,
                              })
                            }
                            className="cursor-pointer rounded-lg border border-[#B7D4DB] bg-white p-3.5 transition-colors hover:border-[#2E7D96] hover:bg-[#F7FBFC]"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-2">
                                <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-[#2E7D96]" />
                                <div>
                                  <p className="text-sm font-medium leading-snug text-[#172B30]">
                                    {q.question}
                                  </p>
                                  <div className="mt-1 text-xs text-[#59747B]">
                                    Mục tiêu tư duy: {q.pedagogicalGoal}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setZoomTarget({
                                    kind: 'socraticQuestion',
                                    interactionId: interaction.id,
                                    focusArea: interaction.focusArea,
                                    question: q,
                                  });
                                }}
                                aria-label="Phóng to hộp câu hỏi Socrates"
                                title="Phóng to để đọc và viết câu trả lời dễ hơn"
                                className="shrink-0 rounded p-1 text-[#4B7E8E] hover:bg-[#E3F0F2] hover:text-[#1C5D73]"
                              >
                                <Maximize2 className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            {q.studentResponse && !isConverting ? (
                              <div className="mt-2.5 rounded-md border border-[#A3CEB2] bg-[#EFF8F2] px-3 py-2 text-xs text-[#172B30]">
                                <div className="flex items-center justify-between text-[11px] font-semibold text-[#2E6B4B]">
                                  <span>Phần tự suy ngẫm của em</span>
                                  {q.convertedToNodeId ? (
                                    <span>Đã thêm vào Bản đồ</span>
                                  ) : trialNodesExhausted ? (
                                    <span className="text-[#9A6324]">
                                      Đã đạt {TRIAL_LIMITS.maxNodes}/{TRIAL_LIMITS.maxNodes} nút dùng thử
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setConvertingQuestionId(q.id);
                                        setConvertTitle(q.studentResponse?.slice(0, 48) || 'Ý tưởng mới');
                                      }}
                                      className="inline-flex items-center gap-1 text-[#2E7D96] hover:underline"
                                    >
                                      <Plus className="h-3 w-3" />
                                      Chuyển thành nút bản đồ
                                    </button>
                                  )}
                                </div>
                                <p className="mt-1 leading-relaxed">{q.studentResponse}</p>
                              </div>
                            ) : (
                              <div className="mt-2.5 space-y-2" onClick={(e) => e.stopPropagation()}>
                                <textarea
                                  rows={2}
                                  value={draftVal}
                                  onChange={(e) =>
                                    setReflectionDrafts((prev) => ({
                                      ...prev,
                                      [q.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Tự suy nghĩ và viết câu trả lời của riêng em tại đây..."
                                  className="w-full rounded-md border border-[#B7D4DB] bg-[#F9FCFC] px-2.5 py-1.5 text-xs text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
                                />
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    disabled={!draftVal.trim() || isCompleted}
                                    onClick={() => {
                                      setSocraticError(null);
                                      void onRespondSocratic(
                                        activeProject.id,
                                        interaction.id,
                                        q.id,
                                        draftVal.trim()
                                      ).catch((err) => {
                                        setSocraticError(
                                          err instanceof Error
                                            ? err.message
                                            : 'Không thể lưu câu trả lời suy ngẫm.'
                                        );
                                      });
                                    }}
                                    className="rounded-md bg-[#2E7D96] px-3 py-1 text-xs font-semibold text-white hover:bg-[#23657B] disabled:opacity-40"
                                  >
                                    Lưu câu trả lời
                                  </button>
                                </div>
                              </div>
                            )}

                            {isConverting && q.studentResponse && (
                              <div
                                className="mt-2.5 space-y-2 rounded-md border border-[#9CC7D4] bg-[#EDF6F8] p-2.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="text-xs font-semibold text-[#1C5D73]">
                                  Đưa ý tưởng lên Bản đồ Lập luận
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  <select
                                    value={convertType}
                                    onChange={(e) => setConvertType(e.target.value as NodeType)}
                                    className="rounded border border-[#B7D4DB] bg-white px-2 py-1 text-xs text-[#172B30]"
                                  >
                                    <option value="proposition">Luận đề</option>
                                    <option value="thesis">Luận điểm chính</option>
                                    <option value="claim">Luận cứ</option>
                                    <option value="evidence">Dẫn chứng</option>
                                    <option value="counterargument">Phản biện</option>
                                    <option value="rebuttal">Bác bỏ</option>
                                  </select>
                                  <input
                                    type="text"
                                    value={convertTitle}
                                    onChange={(e) => setConvertTitle(e.target.value)}
                                    placeholder="Tiêu đề ngắn gọn"
                                    className="rounded border border-[#B7D4DB] bg-white px-2 py-1 text-xs text-[#172B30]"
                                  />
                                </div>
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setConvertingQuestionId(null)}
                                    className="px-2 py-1 text-xs text-[#4B646B]"
                                  >
                                    Hủy
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isCompleted}
                                    onClick={() => {
                                      setSocraticError(null);
                                      void onConvertReflectionToNode(
                                        activeProject.id,
                                        interaction.id,
                                        q.id,
                                        convertType,
                                        convertTitle.trim() || 'Ý tưởng của học sinh',
                                        q.studentResponse || ''
                                      )
                                        .then(() => {
                                          setConvertingQuestionId(null);
                                        })
                                        .catch((err) => {
                                          setSocraticError(
                                            err instanceof Error
                                              ? err.message
                                              : 'Không thể chuyển ý tưởng thành nút bản đồ.'
                                          );
                                        });
                                    }}
                                    className="rounded bg-[#4A9369] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#3A7B56] disabled:opacity-45"
                                  >
                                    Thêm nút
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
              </>
            )}
          </div>
        </aside>
      </div>

      {/* Hộp phóng to dễ đọc & tương tác cho học sinh */}
      <ZoomedBoxModal
        isOpen={Boolean(zoomTarget)}
        onClose={() => setZoomTarget(null)}
        accentTone={
          zoomTarget?.kind === 'mapHint' ||
          zoomTarget?.kind === 'selfCheck' ||
          zoomTarget?.kind === 'ideaSpark'
            ? 'leaf'
            : zoomTarget?.kind === 'node' && zoomTarget.node.type === 'counterargument'
              ? 'amber'
              : 'sea'
        }
        kicker={
          zoomTarget?.kind === 'draft'
            ? `Bài viết của ${activeProject.studentName} · ${wordCount} từ`
            : zoomTarget?.kind === 'node'
              ? `${NODE_TYPE_LABELS[zoomTarget.node.type]} · Đã chất vấn ${zoomTarget.node.aiProbedCount} lần`
              : zoomTarget?.kind === 'revision'
                ? `Cột mốc sửa bài · ${zoomTarget.revision.wordCount} từ · ${new Date(zoomTarget.revision.timestamp).toLocaleDateString('vi-VN')}`
                : zoomTarget?.kind === 'socraticQuestion'
                  ? `Câu hỏi gợi mở Socrates · ${zoomTarget.focusArea}`
                  : zoomTarget?.kind === 'mapHint'
                    ? `Gợi ý bản đồ tư duy · ${zoomTarget.focusArea}`
                    : zoomTarget?.kind === 'comment'
                      ? `Nhận xét từ ${zoomTarget.comment.authorName} · Giáo viên`
                      : zoomTarget?.kind === 'selfCheck'
                        ? 'Chẩn đoán Bài Viết Độc Lập (Không viết hộ văn bản)'
                        : zoomTarget?.kind === 'ideaSpark'
                          ? `Ý tưởng gợi mở khi đang viết · ${zoomTarget.spark.angleLabel}`
                          : ''
        }
        title={
          zoomTarget?.kind === 'draft'
            ? activeProject.topicTitle
            : zoomTarget?.kind === 'node'
              ? zoomTarget.node.title
              : zoomTarget?.kind === 'revision'
                ? zoomTarget.revision.note
                : zoomTarget?.kind === 'socraticQuestion'
                  ? zoomTarget.question.question
                  : zoomTarget?.kind === 'mapHint'
                    ? 'Đề xuất bổ sung cho Bản đồ Lập luận'
                    : zoomTarget?.kind === 'comment'
                      ? zoomTarget.comment.targetType === 'paragraph' && zoomTarget.comment.targetId
                        ? `Góp ý cho Đoạn ${Number(zoomTarget.comment.targetId) + 1}`
                        : zoomTarget.comment.targetType === 'node'
                          ? 'Góp ý cho Nút bản đồ'
                          : 'Nhận xét chung toàn bài'
                      : zoomTarget?.kind === 'selfCheck'
                        ? 'Kết quả Tự kiểm tra theo Rubric'
                        : zoomTarget?.kind === 'ideaSpark'
                          ? zoomTarget.spark.ideaTitle
                          : ''
        }
        footer={
          zoomTarget?.kind === 'draft' ? (
            <>
              <span className="text-sm text-[#4B646B]">
                100% văn bản do học sinh tự viết
              </span>
              <button
                type="button"
                onClick={async () => {
                  const ok = await handleSaveDraft();
                  if (ok) setZoomTarget(null);
                }}
                disabled={savingDraft || !hasUnsavedChanges || isCompleted}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#4A9369] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3A7B56] disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {savingDraft ? 'Đang lưu...' : hasUnsavedChanges ? 'Lưu nháp & Đóng' : 'Đã lưu'}
              </button>
            </>
          ) : zoomTarget?.kind === 'node' ? (
            <>
              <span className="text-sm text-[#4B646B]">
                {zoomTarget.node.linkedParagraphIndex !== null &&
                zoomTarget.node.linkedParagraphIndex !== undefined
                  ? `Đang liên kết với Đoạn ${zoomTarget.node.linkedParagraphIndex + 1}`
                  : 'Chưa gắn vào đoạn văn cụ thể'}
              </span>
              <button
                type="button"
                onClick={() => {
                  const id = zoomTarget.node.id;
                  setZoomTarget(null);
                  onOpenArgumentMap(id);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#2E7D96] px-4 py-2 text-sm font-semibold text-white hover:bg-[#23657B]"
              >
                <GitBranch className="h-4 w-4" />
                Mở hộp này trên Bản đồ
              </button>
            </>
          ) : zoomTarget?.kind === 'mapHint' ? (
            <>
              <span className="text-sm text-[#4B646B]">Chủ động thêm nút mới vào bản đồ tư duy</span>
              <button
                type="button"
                onClick={() => {
                  setZoomTarget(null);
                  onOpenArgumentMap();
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#4A9369] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3A7B56]"
              >
                <GitBranch className="h-4 w-4" />
                Mở Bản đồ Lập luận
              </button>
            </>
          ) : undefined
        }
      >
        {zoomTarget?.kind === 'draft' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm leading-relaxed text-[#4B646B]">{activeProject.topicPrompt}</p>
              <div className="flex flex-wrap items-center gap-3">
                {onSuggestWritingIdeas && (
                  <button
                    type="button"
                    disabled={ideaLoading || trialAiExhausted}
                    onClick={() => void handleSuggestWritingIdeas()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#8FC4A3] bg-[#EFF8F2] px-3 py-1.5 text-xs font-semibold text-[#2E6B4B] hover:bg-[#DFEFE4] disabled:opacity-50"
                  >
                    <Lightbulb className="h-3.5 w-3.5" />
                    {ideaLoading ? 'Đang gợi mở...' : 'Gợi ý ý tưởng tiếp theo'}
                  </button>
                )}
                {isDailyQuotaEnforced && (
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums ${
                      dailyHardReached
                        ? 'text-rose-700'
                        : dailySoftReached
                          ? 'text-[#9A6324]'
                          : 'text-[#1C5D73]'
                    }`}
                  >
                    Hôm nay: {liveDailyParagraphs}/{DAILY_WRITING_LIMITS.hardParagraphLimit} đoạn
                  </span>
                )}
                {isTrialMode && (
                  <span className="font-mono text-xs font-medium text-[#9A6324] tabular-nums">
                    {draftText.length}/{TRIAL_LIMITS.maxDraftChars} ký tự
                  </span>
                )}
              </div>
            </div>
            {dailyLimitNotice && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
                {dailyLimitNotice}
              </div>
            )}
            {ideaError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-800">
                {ideaError}
              </div>
            )}
            {ideaResult && ideaResult.ideas.length > 0 && (
              <div className="rounded-xl border border-[#A3CEB2] bg-[#F4FAF6] p-4">
                <div className="text-xs font-semibold text-[#2E6B4B]">
                  Gợi mở ý tưởng trong lúc viết: {ideaResult.encouragement}
                </div>
                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {ideaResult.ideas.map((spark) => (
                    <div
                      key={spark.id}
                      className="rounded-lg border border-[#CFE5D7] bg-white p-2.5 text-xs"
                    >
                      <div className="font-semibold text-[#12262B]">
                        {spark.angleLabel}: {spark.ideaTitle}
                      </div>
                      <p className="mt-1 leading-relaxed text-[#3C5860]">{spark.thinkingDirection}</p>
                      <p className="mt-1 font-medium text-[#1C5D73]">? {spark.guidingQuestion}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <textarea
              aria-label="Trình soạn thảo phóng to"
              value={draftText}
              readOnly={isCompleted}
              maxLength={isTrialMode ? TRIAL_LIMITS.maxDraftChars : undefined}
              onChange={(e) => handleDraftTextChange(e.target.value)}
              rows={14}
              className="w-full resize-y rounded-xl border border-[#A5CBD6] bg-[#F9FCFC] p-5 text-[17px] leading-[1.85] text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
            />
          </div>
        )}

        {zoomTarget?.kind === 'node' && (
          <div className="space-y-5">
            <div>
              <div className="text-xs font-semibold text-[#4B7E8E]">Nội dung lập luận</div>
              <p className="mt-2 text-lg leading-[1.75] text-[#172B30] sm:text-[19px]">
                {zoomTarget.node.reasoning}
              </p>
            </div>
            {zoomTarget.node.warrantNote && (
              <div className="rounded-xl border border-[#A3CEB2] bg-[#F4FAF6] p-5">
                <div className="text-xs font-semibold text-[#2E6B4B]">Cầu nối Logic / Giả định</div>
                <p className="mt-2 text-base leading-relaxed text-[#243B41]">
                  {zoomTarget.node.warrantNote}
                </p>
              </div>
            )}
          </div>
        )}

        {zoomTarget?.kind === 'revision' && (
          <div className="whitespace-pre-wrap text-[17px] leading-[1.85] text-[#172B30]">
            {zoomTarget.revision.text}
          </div>
        )}

        {zoomTarget?.kind === 'mapHint' && (
          <div className="space-y-5">
            <div>
              <div className="text-xs font-semibold text-[#4B7E8E]">Nhận định chẩn đoán</div>
              <p className="mt-2 text-base leading-relaxed text-[#243B41]">
                {zoomTarget.diagnosticSummary}
              </p>
            </div>
            <div className="rounded-xl border border-[#9CCAB0] bg-[#E5F2EA] p-5">
              <div className="text-xs font-semibold text-[#2E6B4B]">Gợi ý thao tác trên Bản đồ</div>
              <p className="mt-2 text-lg font-medium leading-relaxed text-[#12262B]">
                {zoomTarget.suggestedMapAction}
              </p>
            </div>
          </div>
        )}

        {zoomTarget?.kind === 'socraticQuestion' && (() => {
          const liveInteraction = activeProject.socraticHistory.find(
            (i) => i.id === zoomTarget.interactionId
          );
          const liveQ =
            liveInteraction?.questions.find((item) => item.id === zoomTarget.question.id) ||
            zoomTarget.question;
          const draftVal = reflectionDrafts[liveQ.id] ?? liveQ.studentResponse ?? '';
          return (
            <div className="space-y-5">
              <div className="rounded-xl border border-[#B7D4DB] bg-[#F5FAFA] p-4">
                <div className="text-xs font-semibold text-[#1C5D73]">Mục tiêu tư duy</div>
                <p className="mt-1 text-base text-[#243B41]">{liveQ.pedagogicalGoal}</p>
              </div>

              {liveQ.studentResponse && (
                <div className="rounded-xl border border-[#A3CEB2] bg-[#EFF8F2] p-5">
                  <div className="text-xs font-semibold text-[#2E6B4B]">Phần tự suy ngẫm đã lưu</div>
                  <p className="mt-2 text-base leading-relaxed text-[#172B30]">
                    {liveQ.studentResponse}
                  </p>
                </div>
              )}

              <div className="space-y-3">
                <label htmlFor="zoom-socratic-reply" className="block text-sm font-semibold text-[#1C5D73]">
                  {liveQ.studentResponse ? 'Cập nhật câu trả lời suy ngẫm của em' : 'Viết câu trả lời suy ngẫm của em'}
                </label>
                <textarea
                  id="zoom-socratic-reply"
                  rows={5}
                  value={draftVal}
                  onChange={(e) =>
                    setReflectionDrafts((prev) => ({
                      ...prev,
                      [liveQ.id]: e.target.value,
                    }))
                  }
                  placeholder="Tự suy nghĩ và diễn đạt câu trả lời rõ ràng bằng chính ngôn từ của em..."
                  className="w-full rounded-xl border border-[#9CC7D4] bg-[#F9FCFC] p-4 text-base leading-relaxed text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={!draftVal.trim() || isCompleted}
                    onClick={() => {
                      setSocraticError(null);
                      void onRespondSocratic(
                        activeProject.id,
                        zoomTarget.interactionId,
                        liveQ.id,
                        draftVal.trim()
                      ).catch((err) => {
                        setSocraticError(
                          err instanceof Error ? err.message : 'Không thể lưu câu trả lời suy ngẫm.'
                        );
                      });
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#2E7D96] px-4 py-2 text-sm font-semibold text-white hover:bg-[#23657B] disabled:opacity-40"
                  >
                    <Save className="h-4 w-4" />
                    Lưu câu trả lời
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {zoomTarget?.kind === 'comment' && (
          <div className="space-y-4">
            <div className="text-sm font-semibold text-[#2E6B4B]">
              Trạng thái: {zoomTarget.comment.status === 'resolved' ? 'Đã xử lý' : 'Cần chỉnh sửa'}
            </div>
            <p className="text-lg leading-[1.8] text-[#172B30]">{zoomTarget.comment.comment}</p>
          </div>
        )}

        {zoomTarget?.kind === 'selfCheck' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-[#B7D4DB] bg-[#F5FAFA] p-3.5 text-center">
                <div className="text-xs text-[#4B646B]">Luận điểm</div>
                <div className="mt-1 font-mono text-xl font-bold text-[#1C5D73] tabular-nums">
                  {zoomTarget.evaluation.suggestedRubric.thesisClarity}/4
                </div>
              </div>
              <div className="rounded-xl border border-[#B7D4DB] bg-[#F5FAFA] p-3.5 text-center">
                <div className="text-xs text-[#4B646B]">Nhân quả</div>
                <div className="mt-1 font-mono text-xl font-bold text-[#1C5D73] tabular-nums">
                  {zoomTarget.evaluation.suggestedRubric.causalReasoning}/4
                </div>
              </div>
              <div className="rounded-xl border border-[#A3CEB2] bg-[#F4FAF6] p-3.5 text-center">
                <div className="text-xs text-[#4B646B]">Dẫn chứng</div>
                <div className="mt-1 font-mono text-xl font-bold text-[#2E6B4B] tabular-nums">
                  {zoomTarget.evaluation.suggestedRubric.evidenceIntegration}/4
                </div>
              </div>
              <div className="rounded-xl border border-[#A3CEB2] bg-[#F4FAF6] p-3.5 text-center">
                <div className="text-xs text-[#4B646B]">Phản biện</div>
                <div className="mt-1 font-mono text-xl font-bold text-[#2E6B4B] tabular-nums">
                  {zoomTarget.evaluation.suggestedRubric.counterargumentDepth}/4
                </div>
              </div>
            </div>

            <p className="text-base leading-relaxed text-[#243B41]">
              {zoomTarget.evaluation.educatorBrief}
            </p>

            <div className="space-y-2.5">
              <div className="text-sm font-semibold text-[#1C5D73]">
                Câu hỏi định hướng lần sửa tiếp theo
              </div>
              {zoomTarget.evaluation.revisionQuestions.map((q, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-[#B7D4DB] bg-[#F9FCFC] p-4 text-base leading-relaxed text-[#172B30]"
                >
                  {q}
                </div>
              ))}
            </div>
          </div>
        )}

        {zoomTarget?.kind === 'ideaSpark' && (
          <div className="space-y-5">
            <div>
              <div className="text-xs font-semibold text-[#2E6B4B]">Hướng phát triển tư duy</div>
              <p className="mt-2 text-lg leading-[1.75] text-[#172B30]">
                {zoomTarget.spark.thinkingDirection}
              </p>
            </div>
            <div className="rounded-xl border border-[#B7D4DB] bg-[#F5FAFA] p-5">
              <div className="text-xs font-semibold text-[#1C5D73]">Câu hỏi dẫn đường để em tự viết</div>
              <p className="mt-2 text-base font-medium leading-relaxed text-[#12262B]">
                {zoomTarget.spark.guidingQuestion}
              </p>
            </div>
            {zoomTarget.spark.suggestedSourceHint && (
              <div className="rounded-xl border border-[#A3CEB2] bg-[#F4FAF6] p-5">
                <div className="text-xs font-semibold text-[#2E6B4B]">Gợi ý nguồn / dẫn chứng có thể kiểm chứng</div>
                <p className="mt-2 text-base leading-relaxed text-[#243B41]">
                  {zoomTarget.spark.suggestedSourceHint}
                </p>
              </div>
            )}
          </div>
        )}
      </ZoomedBoxModal>

      {/* Modal Thẻ kiến thức chuẩn phủ trên khung soạn thảo: đóng xong quay lại đúng con trỏ không mất bản nháp */}
      <KnowledgeCardModal
        card={openedKnowledgeCard}
        recommendation={knowledgeRec}
        returnLabel="Đóng & quay lại bài viết đang gõ"
        onClose={handleCloseDraftKnowledgeCard}
      />
    </div>
  );
};
