import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookmarkCheck,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDot,
  CloudOff,
  Compass,
  Edit3,
  GripVertical,
  HelpCircle,
  History,
  Layers,
  Lightbulb,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  SkipForward,
  Sparkles,
  Target,
  Wand2,
  X,
} from 'lucide-react';
import { KnowledgeCardModal } from './KnowledgeCardModal.tsx';
import {
  buildYouthOpportunityPracticePreset,
  isYouthOpportunityTopic,
  YOUTH_OPPORTUNITY_TOPIC_TITLE,
} from '../data/curatedTopicPresets.ts';
import {
  IDEA_ORIGIN_META,
  MAX_CLARIFICATION_TURNS,
  SUPPORT_LEVEL_META,
  applySkipQuestionTransition,
  attachPendingAiSuggestion,
  classifyPracticeError,
  confirmAiSuggestionOnIdea,
  createSavedIdeaRecord,
  editSavedIdeaManually,
  escalateSupportLevel,
  getInitialSupportLevelForNewTask,
  inferInitialIdeaOrigin,
  rejectAiSuggestionOnIdea,
  validateIdeaPhrasingSchema,
  validateStage4AnalysisSchema,
  validateSupportStepSchema,
  type ClassifiedPracticeError,
  type ValidatedIdeaPhrasing,
} from '../engine/practiceOrchestrator.ts';
import type {
  AnalysisDimensionLevel,
  EssayProject,
  IdeaFlowPracticeSession,
  KnowledgeCard,
  KnowledgeRecommendContext,
  KnowledgeRecommendation,
  NodeType,
  PracticeAdaptiveQuestion,
  PracticeAnswerAnalysis,
  PracticeConciseFeedback,
  PracticeDiagnosticQuestion,
  PracticeDirectionId,
  PracticeProblemAnalysis,
  PracticeQuestionFormat,
  PracticeQuestionType,
  PracticeStrategyDecision,
  PracticeSupportStep,
  PracticeThinkingBranch,
  SavedPracticeIdea,
  StanceGroup,
  SupportLevel,
} from '../types.ts';

export const PRACTICE_DIRECTION_META: Record<
  PracticeDirectionId,
  { label: string; shortDesc: string }
> = {
  ban_chat: { label: 'Bản chất', shortDesc: 'Làm rõ cốt lõi khái niệm và hiện tượng' },
  bieu_hien: { label: 'Biểu hiện', shortDesc: 'Nhận diện dấu hiệu cụ thể trong đời sống' },
  nguyen_nhan: { label: 'Nguyên nhân', shortDesc: 'Truy tìm gốc rễ và cơ chế phát sinh' },
  tac_dong: { label: 'Tác động', shortDesc: 'Phân tích hệ quả với cá nhân và cộng đồng' },
  gia_tri: { label: 'Giá trị và ý nghĩa', shortDesc: 'Đánh giá tầm quan trọng và lợi ích' },
  dieu_kien: { label: 'Điều kiện', shortDesc: 'Xác định tiền đề để điều đó xảy ra' },
  mau_thuan: { label: 'Mâu thuẫn', shortDesc: 'Soi xét xung đột giữa các giá trị/lợi ích' },
  gioi_han: { label: 'Giới hạn', shortDesc: 'Chỉ ra ranh giới áp dụng hoặc mặt trái' },
  goc_nhin_khac: { label: 'Góc nhìn khác', shortDesc: 'Đối thoại với quan điểm trái chiều' },
  giai_phap: { label: 'Giải pháp', shortDesc: 'Đề xuất hướng hành động khả thi' },
};

const QUESTION_TYPE_LABELS: Record<PracticeQuestionType, string> = {
  idea_formation: 'Hình thành ý tưởng',
  clarification: 'Làm rõ khái niệm/ý',
  deepen_reasoning: 'Đào sâu lí lẽ',
  causal_mechanism: 'Cơ chế & nhân quả',
  counterargument: 'Phản biện',
  condition_limit: 'Điều kiện & giới hạn',
};

const QUESTION_FORMAT_LABELS: Record<PracticeQuestionFormat, string> = {
  short_answer: 'Tự diễn đạt (Trả lời ngắn)',
  single_choice: 'Chọn một phương án',
  multi_choice: 'Chọn nhiều phương án',
  matching: 'Nối cặp tương ứng',
  drag_order: 'Kéo thả sắp xếp trình tự',
  error_spotting: 'Phát hiện lỗi lập luận',
};

const QUIZ_FOCUS_LABELS: Record<PracticeDiagnosticQuestion['focusType'], string> = {
  problem_identification: 'Nhận diện trọng tâm',
  scope_boundary: 'Xác định phạm vi',
  concept_relation: 'Quan hệ khái niệm',
  stance_distinction: 'Phân biệt vấn đề & lập trường',
};

const LEVEL_META: Record<
  AnalysisDimensionLevel,
  { label: string; textClass: string; bgClass: string; borderClass: string }
> = {
  tot: {
    label: 'Tốt',
    textClass: 'text-[#1F5E3B]',
    bgClass: 'bg-[#E9F6EE]',
    borderClass: 'border-[#B4DCC4]',
  },
  kha: {
    label: 'Khá',
    textClass: 'text-[#1C5D73]',
    bgClass: 'bg-[#EAF4F7]',
    borderClass: 'border-[#B7D4DB]',
  },
  can_bo_sung: {
    label: 'Cần bổ sung',
    textClass: 'text-[#9A6324]',
    bgClass: 'bg-[#FEF6E8]',
    borderClass: 'border-[#E9CFA1]',
  },
};

const ALL_DIRECTIONS = Object.keys(PRACTICE_DIRECTION_META) as PracticeDirectionId[];

function getBackupKey(projectId: string): string {
  return `ideaflow_practice_backup_${projectId}`;
}

function readLocalBackup(projectId: string): IdeaFlowPracticeSession | null {
  try {
    const raw = window.localStorage.getItem(getBackupKey(projectId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as IdeaFlowPracticeSession;
    if (parsed && typeof parsed.updatedAt === 'string' && Array.isArray(parsed.branches)) {
      return parsed;
    }
  } catch {
    // Ignore corrupt localStorage entries
  }
  return null;
}

function writeLocalBackup(projectId: string, session: IdeaFlowPracticeSession): void {
  try {
    window.localStorage.setItem(getBackupKey(projectId), JSON.stringify(session));
  } catch {
    // Ignore storage quota issues
  }
}

interface IdeaFlowPracticeProps {
  project: EssayProject;
  readOnly?: boolean;
  approvedKnowledgeCards: KnowledgeCard[];
  idleSuggestionEnabled: boolean;
  onToggleIdleSuggestion: (enabled: boolean) => void;
  onSavePracticeSession: (
    projectId: string,
    session: IdeaFlowPracticeSession
  ) => Promise<void>;
  onRunStage1: (params: {
    topicPrompt: string;
    stanceGroup?: StanceGroup;
  }) => Promise<{
    problemAnalysis: PracticeProblemAnalysis;
    diagnosticQuiz: PracticeDiagnosticQuestion[];
    suggestedBranches?: PracticeThinkingBranch[];
  }>;
  onRunStage2: (params: {
    topicPrompt: string;
    problemAnalysis: PracticeProblemAnalysis;
    studentRestatement: string;
    stanceGroup?: StanceGroup;
    regenerate?: boolean;
  }) => Promise<PracticeThinkingBranch[]>;
  onRunStage3Question: (params: {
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
  }) => Promise<PracticeAdaptiveQuestion>;
  onRunStage4Analyze: (params: {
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
  }) => Promise<{
    analysis: PracticeAnswerAnalysis;
    strategyDecision?: PracticeStrategyDecision;
    conciseFeedback?: PracticeConciseFeedback;
    branchMastered: boolean;
    nextQuestion: PracticeAdaptiveQuestion | null;
  }>;
  onRequestSupportStep: (params: {
    topicPrompt: string;
    branchTitle: string;
    currentQuestion: string;
    currentDraft?: string;
    targetLevel: SupportLevel;
    previousSupports?: Array<{ level: number; content: string }>;
  }) => Promise<PracticeSupportStep>;
  onSuggestIdeaPhrasing: (params: {
    topicPrompt: string;
    branchTitle: string;
    studentIdeaText: string;
  }) => Promise<ValidatedIdeaPhrasing>;
  onRecommendKnowledgeCard: (
    ctx: KnowledgeRecommendContext
  ) => Promise<KnowledgeRecommendation | null>;
  onExportIdeaToMap: (
    projectId: string,
    nodeType: NodeType,
    title: string,
    reasoning: string
  ) => Promise<void>;
  onSwitchToStudio: () => void;
  onSwitchToMap: () => void;
}

function buildInitialSession(project: EssayProject): IdeaFlowPracticeSession {
  const local = readLocalBackup(project.id);
  const remote = project.practiceSession;
  if (local && (!remote || local.updatedAt > remote.updatedAt)) {
    return {
      ...local,
      savedIdeas: Array.isArray(local.savedIdeas) ? local.savedIdeas : [],
    };
  }
  if (remote) {
    return {
      ...remote,
      savedIdeas: Array.isArray(remote.savedIdeas) ? remote.savedIdeas : [],
    };
  }
  return {
    topicPromptInput: project.topicPrompt || '',
    currentPhase: 1,
    diagnosticQuiz: [],
    studentRestatement: '',
    stage1Completed: false,
    branches: [],
    activeBranchId: null,
    savedIdeas: [],
    updatedAt: new Date().toISOString(),
  };
}

function summarizeQuestionAnswer(q: PracticeAdaptiveQuestion): string {
  if (q.format === 'short_answer') {
    return (q.studentResponseText || '').trim();
  }
  if (q.format === 'single_choice' || q.format === 'multi_choice') {
    const ids = q.selectedOptionIds || [];
    const labels = ids
      .map((id) => {
        const opt = (q.options || []).find((o) => o.id === id);
        return opt ? `${opt.id}. ${opt.text}` : id;
      })
      .join(' | ');
    return labels || '(Chưa chọn phương án)';
  }
  if (q.format === 'matching') {
    const pairs = q.matchingPairs || [];
    const matched = q.matchedPairs || {};
    return pairs
      .map((p) => {
        const rightId = matched[p.id];
        const rightPair = pairs.find((r) => r.id === rightId);
        return `[${p.left}] -> [${rightPair ? rightPair.right : '(Chưa nối)'}]`;
      })
      .join(' ; ');
  }
  if (q.format === 'drag_order') {
    const ids = q.orderedIds || (q.orderItems || []).map((it) => it.id);
    return ids
      .map((id, idx) => {
        const item = (q.orderItems || []).find((it) => it.id === id);
        return `${idx + 1}. ${item ? item.text : id}`;
      })
      .join(' -> ');
  }
  if (q.format === 'error_spotting') {
    const seg = (q.errorSegments || []).find((s) => s.id === q.selectedErrorId);
    const note = (q.studentResponseText || '').trim();
    return `Đoạn chọn lỗi: "${seg ? seg.text : '(Chưa chọn)'}"${note ? ` — Giải thích thêm: ${note}` : ''}`;
  }
  return '';
}

function buildExpectedReference(q: PracticeAdaptiveQuestion): string | undefined {
  if (q.format === 'single_choice' || q.format === 'multi_choice') {
    const ids = q.correctOptionIds || [];
    if (ids.length === 0) return undefined;
    return `Phương án tham chiếu kỹ năng lập luận: ${ids.join(', ')}`;
  }
  if (q.format === 'matching' && q.matchingPairs?.length) {
    return `Các cặp chuẩn: ${q.matchingPairs.map((p) => `${p.left} = ${p.right}`).join(' ; ')}`;
  }
  if (q.format === 'drag_order' && q.expectedOrderIds?.length && q.orderItems?.length) {
    const seq = q.expectedOrderIds
      .map((id) => q.orderItems?.find((it) => it.id === id)?.text || id)
      .join(' -> ');
    return `Thứ tự logic tham chiếu: ${seq}`;
  }
  if (q.format === 'error_spotting' && q.errorSegments?.length) {
    const flawed = q.errorSegments.find((s) => s.isFlawed);
    if (!flawed) return undefined;
    return `Đoạn có lỗi logic: "${flawed.text}". ${q.errorExplanation || ''}`;
  }
  return undefined;
}

function getDeterministicShuffledRight<T extends { id: string }>(items: T[]): T[] {
  if (items.length <= 1) return items;
  return [...items].sort((a, b) => {
    const hashA = a.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 17, 0) % 97;
    const hashB = b.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 17, 0) % 97;
    return hashB - hashA;
  });
}

function DimensionLevelBadge({ level }: { level: AnalysisDimensionLevel }) {
  const meta = LEVEL_META[level] || LEVEL_META.kha;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold ${meta.bgClass} ${meta.borderClass} ${meta.textClass}`}
    >
      {level === 'tot' ? (
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
      ) : level === 'kha' ? (
        <CircleDot className="h-3.5 w-3.5 shrink-0" />
      ) : (
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
      )}
      {meta.label}
    </span>
  );
}

export const IdeaFlowPractice: React.FC<IdeaFlowPracticeProps> = ({
  project,
  readOnly = false,
  approvedKnowledgeCards,
  idleSuggestionEnabled,
  onToggleIdleSuggestion,
  onSavePracticeSession,
  onRunStage1,
  onRunStage2,
  onRunStage3Question,
  onRunStage4Analyze,
  onRequestSupportStep,
  onSuggestIdeaPhrasing,
  onRecommendKnowledgeCard,
  onExportIdeaToMap,
  onSwitchToStudio,
  onSwitchToMap,
}) => {
  const [session, setSession] = useState<IdeaFlowPracticeSession>(() =>
    buildInitialSession(project)
  );
  const [saving, setSaving] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingCloudSync, setPendingCloudSync] = useState(false);
  const [classifiedError, setClassifiedError] = useState<ClassifiedPracticeError | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Stage 1 & 2 loading
  const [loadingStage1, setLoadingStage1] = useState(false);
  const [loadingStage2, setLoadingStage2] = useState(false);
  const [showStructureDetails, setShowStructureDetails] = useState(false);

  // Stage 2 custom branch creation
  const [showAddBranch, setShowAddBranch] = useState(false);
  const [customBranchDir, setCustomBranchDir] = useState<PracticeDirectionId>('goc_nhin_khac');
  const [customBranchTitle, setCustomBranchTitle] = useState('');

  // Stage 3, 4 & 5 states
  const [loadingQuestion, setLoadingQuestion] = useState(false);
  const [analyzingAnswer, setAnalyzingAnswer] = useState(false);
  const [loadingSupport, setLoadingSupport] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});
  const [showDetailedRubric, setShowDetailedRubric] = useState(false);
  const [holdAnalysisBeforeNext, setHoldAnalysisBeforeNext] = useState(false);

  // Local interactive input states for the active/editing question
  const [shortAnswerDraft, setShortAnswerDraft] = useState('');
  const [selectedChoices, setSelectedChoices] = useState<string[]>([]);
  const [activeMatchLeftId, setActiveMatchLeftId] = useState<string | null>(null);
  const [matchedPairsDraft, setMatchedPairsDraft] = useState<Record<string, string>>({});
  const [orderedIdsDraft, setOrderedIdsDraft] = useState<string[]>([]);
  const [draggedItemId, setDraggedItemId] = useState<string | null>(null);
  const [selectedErrorIdDraft, setSelectedErrorIdDraft] = useState<string>('');

  // Stage 6 Saved Ideas Vault UI states
  const [showSavedVault, setShowSavedVault] = useState(false);
  const [editingIdeaId, setEditingIdeaId] = useState<string | null>(null);
  const [editingIdeaDraft, setEditingIdeaDraft] = useState('');
  const [loadingPhrasingIdeaId, setLoadingPhrasingIdeaId] = useState<string | null>(null);
  const [expandedIdeaHistoryIds, setExpandedIdeaHistoryIds] = useState<Record<string, boolean>>({});
  const [exportingId, setExportingId] = useState<string | null>(null);

  // Zero-data-loss Knowledge Card modal + 30s idle suggestion
  const [activeKnowledgeCard, setActiveKnowledgeCard] = useState<KnowledgeCard | null>(null);
  const [activeRecommendation, setActiveRecommendation] =
    useState<KnowledgeRecommendation | null>(null);
  const [idleBannerRec, setIdleBannerRec] = useState<KnowledgeRecommendation | null>(null);
  const [loadingKnowledgeRec, setLoadingKnowledgeRec] = useState(false);

  const sessionRef = useRef(session);
  sessionRef.current = session;

  const persistSession = useCallback(
    async (next: IdeaFlowPracticeSession) => {
      const stamped: IdeaFlowPracticeSession = {
        ...next,
        savedIdeas: Array.isArray(next.savedIdeas) ? next.savedIdeas : [],
        updatedAt: new Date().toISOString(),
      };
      setSession(stamped);
      writeLocalBackup(project.id, stamped);
      if (readOnly) return;

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setPendingCloudSync(true);
        return;
      }

      setSaving(true);
      try {
        await onSavePracticeSession(project.id, stamped);
        setPendingCloudSync(false);
      } catch (err) {
        setPendingCloudSync(true);
        setClassifiedError(
          classifyPracticeError(
            err,
            undefined,
            typeof navigator !== 'undefined' ? navigator.onLine : true
          )
        );
      } finally {
        setSaving(false);
      }
    },
    [onSavePracticeSession, project.id, readOnly]
  );

  // Track connectivity and auto-sync local backup when returning online
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      if (pendingCloudSync && !readOnly) {
        void persistSession(sessionRef.current);
      }
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [pendingCloudSync, persistSession, readOnly]);

  const lastProjectIdRef = useRef(project.id);
  useEffect(() => {
    if (project.id !== lastProjectIdRef.current) {
      lastProjectIdRef.current = project.id;
      setSession(buildInitialSession(project));
      setEditingQuestionId(null);
      setIdleBannerRec(null);
      setClassifiedError(null);
      setNoticeMsg(null);
      setPendingCloudSync(false);
    } else if (project.practiceSession && !saving && !pendingCloudSync) {
      setSession((prev) =>
        project.practiceSession && project.practiceSession.updatedAt > prev.updatedAt
          ? {
              ...project.practiceSession,
              savedIdeas: Array.isArray(project.practiceSession.savedIdeas)
                ? project.practiceSession.savedIdeas
                : [],
            }
          : prev
      );
    }
  }, [project, saving, pendingCloudSync]);

  const activeBranch = useMemo(
    () => session.branches.find((b) => b.id === session.activeBranchId) || null,
    [session.branches, session.activeBranchId]
  );

  // Identify the ONE active question currently focused in Stage 3
  const currentActiveQuestion = useMemo<PracticeAdaptiveQuestion | null>(() => {
    if (!activeBranch) return null;
    if (editingQuestionId) {
      const target = activeBranch.questions.find((q) => q.id === editingQuestionId);
      if (target) return target;
    }
    const unanswered = activeBranch.questions.find((q) => !q.analysis && !q.skipped);
    if (unanswered) return unanswered;
    return activeBranch.questions.length > 0
      ? activeBranch.questions[activeBranch.questions.length - 1]
      : null;
  }, [activeBranch, editingQuestionId]);

  const syncedQuestionKeyRef = useRef<string>('');
  useEffect(() => {
    const key = `${currentActiveQuestion?.id || ''}:${editingQuestionId || ''}`;
    if (key === syncedQuestionKeyRef.current) return;
    syncedQuestionKeyRef.current = key;

    if (!currentActiveQuestion) {
      setShortAnswerDraft('');
      setSelectedChoices([]);
      setMatchedPairsDraft({});
      setOrderedIdsDraft([]);
      setSelectedErrorIdDraft('');
      setActiveMatchLeftId(null);
      return;
    }

    setShortAnswerDraft(currentActiveQuestion.studentResponseText || '');
    setSelectedChoices(currentActiveQuestion.selectedOptionIds || []);
    setMatchedPairsDraft(currentActiveQuestion.matchedPairs || {});
    setOrderedIdsDraft(
      currentActiveQuestion.orderedIds && currentActiveQuestion.orderedIds.length > 0
        ? currentActiveQuestion.orderedIds
        : (currentActiveQuestion.orderItems || []).map((it) => it.id)
    );
    setSelectedErrorIdDraft(currentActiveQuestion.selectedErrorId || '');
    setActiveMatchLeftId(null);
    setIdleBannerRec(null);
  }, [currentActiveQuestion, editingQuestionId]);

  // 30-second idle approved KnowledgeCard suggestion while writing
  const idleTimerRef = useRef<number | null>(null);
  const triggerKnowledgeHelp = useCallback(
    async (triggerType: 'idle_30s' | 'manual', fallbackTopicHint?: string) => {
      if (approvedKnowledgeCards.length === 0) return;
      if (!isOnline && triggerType === 'manual') {
        // Offline resilience: immediately open a cached approved KnowledgeCard locally
        setActiveRecommendation(null);
        setActiveKnowledgeCard(approvedKnowledgeCards[0]);
        return;
      }
      if (!activeBranch || !currentActiveQuestion) {
        if (triggerType === 'manual') {
          setActiveRecommendation(null);
          setActiveKnowledgeCard(approvedKnowledgeCards[0]);
        }
        return;
      }
      setLoadingKnowledgeRec(true);
      try {
        const rec = await onRecommendKnowledgeCard({
          topicTitle: project.topicTitle,
          topicPrompt: session.topicPromptInput || project.topicPrompt,
          workspaceContext: 'guided_mindmap',
          stageLabel: `Luyện tư duy · ${PRACTICE_DIRECTION_META[activeBranch.direction].label}`,
          currentQuestion: fallbackTopicHint || currentActiveQuestion.prompt,
          currentText: shortAnswerDraft,
          triggerType,
        });
        if (rec) {
          if (triggerType === 'idle_30s') {
            setIdleBannerRec(rec);
          } else {
            const card =
              approvedKnowledgeCards.find((c) => c.id === rec.cardId) ||
              approvedKnowledgeCards[0];
            setActiveRecommendation(rec);
            setActiveKnowledgeCard(card);
          }
        }
      } catch {
        if (triggerType === 'manual') {
          setActiveRecommendation(null);
          setActiveKnowledgeCard(approvedKnowledgeCards[0]);
        }
      } finally {
        setLoadingKnowledgeRec(false);
      }
    },
    [
      activeBranch,
      approvedKnowledgeCards,
      currentActiveQuestion,
      isOnline,
      onRecommendKnowledgeCard,
      project.topicPrompt,
      project.topicTitle,
      session.topicPromptInput,
      shortAnswerDraft,
    ]
  );

  useEffect(() => {
    if (idleTimerRef.current) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    const isActivelyWriting =
      !readOnly &&
      isOnline &&
      idleSuggestionEnabled &&
      session.currentPhase === 3 &&
      Boolean(currentActiveQuestion) &&
      (currentActiveQuestion?.format === 'short_answer' ||
        currentActiveQuestion?.format === 'error_spotting') &&
      (!currentActiveQuestion?.analysis || editingQuestionId === currentActiveQuestion.id) &&
      !activeKnowledgeCard;

    if (!isActivelyWriting) return;

    idleTimerRef.current = window.setTimeout(() => {
      void triggerKnowledgeHelp('idle_30s');
    }, 30000);

    return () => {
      if (idleTimerRef.current) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };
  }, [
    activeKnowledgeCard,
    currentActiveQuestion,
    editingQuestionId,
    idleSuggestionEnabled,
    isOnline,
    readOnly,
    session.currentPhase,
    shortAnswerDraft,
    triggerKnowledgeHelp,
  ]);

  const handleApiError = (err: unknown) => {
    const statusCode = (err as { statusCode?: number })?.statusCode;
    setClassifiedError(classifyPracticeError(err, statusCode, isOnline));
  };

  // --- STAGE 1 HANDLERS ---
  const handleAnalyzeStage1 = async () => {
    if (loadingStage1) return;
    const prompt = session.topicPromptInput.trim();
    if (prompt.length < 10) {
      setClassifiedError({
        kind: 'schema_invalid',
        title: 'Đề bài còn quá ngắn',
        message: 'Em hãy nhập đề bài nghị luận xã hội đầy đủ hơn (tối thiểu 10 ký tự).',
        canRetry: false,
        suggestOfflineSave: false,
      });
      return;
    }
    setClassifiedError(null);
    setNoticeMsg(null);

    // Zero-API-call curated preset for the featured topic
    if (isYouthOpportunityTopic(prompt)) {
      const preset = buildYouthOpportunityPracticePreset();
      const customBranches = session.branches.filter((b) => b.isCustom);
      const nextBranches = [...preset.suggestedBranches, ...customBranches];
      await persistSession({
        ...session,
        topicPromptInput: prompt,
        currentPhase: 1,
        problemAnalysis: preset.problemAnalysis,
        diagnosticQuiz: preset.diagnosticQuiz,
        branches: nextBranches,
        activeBranchId: null,
        stage1Completed: false,
      });
      setNoticeMsg(
        `Đã nạp bộ đề chuẩn (${preset.diagnosticQuiz.length} câu trắc nghiệm & ${preset.suggestedBranches.length} nhánh gồm 10 câu hỏi gợi mở, không tốn lượt AI).`
      );
      return;
    }

    setLoadingStage1(true);
    try {
      const result = await onRunStage1({
        topicPrompt: prompt,
        stanceGroup: project.stanceGroup,
      });
      const customBranches = session.branches.filter((b) => b.isCustom);
      const nextBranches =
        Array.isArray(result.suggestedBranches) && result.suggestedBranches.length > 0
          ? [...result.suggestedBranches, ...customBranches]
          : session.branches;
      await persistSession({
        ...session,
        topicPromptInput: prompt,
        currentPhase: 1,
        problemAnalysis: result.problemAnalysis,
        diagnosticQuiz: result.diagnosticQuiz,
        branches: nextBranches,
        stage1Completed: false,
      });
      setNoticeMsg(
        `Đã phân tích đề bài, tạo ${result.diagnosticQuiz.length} câu trắc nghiệm định hướng và chuẩn bị sẵn ${nextBranches.length} nhánh tư duy.`
      );
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingStage1(false);
    }
  };

  const handleLoadYouthOpportunityPreset = async () => {
    if (readOnly || loadingStage1) return;
    setClassifiedError(null);
    const preset = buildYouthOpportunityPracticePreset();
    const customBranches = session.branches.filter((b) => b.isCustom);
    await persistSession({
      ...session,
      topicPromptInput: preset.topicTitle,
      currentPhase: 1,
      problemAnalysis: preset.problemAnalysis,
      diagnosticQuiz: preset.diagnosticQuiz,
      branches: [...preset.suggestedBranches, ...customBranches],
      activeBranchId: null,
      stage1Completed: false,
    });
    setNoticeMsg(
      'Đã mở bộ đề mẫu "Cần trao cơ hội cho người trẻ trong thời đại hội nhập ngày nay" (0 lượt gọi AI).'
    );
  };

  const handleSelectQuizOption = (questionId: string, optionId: string) => {
    if (readOnly) return;
    setSession((prev) => ({
      ...prev,
      diagnosticQuiz: prev.diagnosticQuiz.map((q) =>
        q.id === questionId ? { ...q, selectedOptionId: optionId } : q
      ),
    }));
  };

  const handleCheckQuizQuestion = async (questionId: string) => {
    const nextQuiz = session.diagnosticQuiz.map((q) =>
      q.id === questionId && q.selectedOptionId ? { ...q, submitted: true } : q
    );
    await persistSession({ ...session, diagnosticQuiz: nextQuiz });
  };

  const handleCheckAllQuiz = async () => {
    const nextQuiz = session.diagnosticQuiz.map((q) =>
      q.selectedOptionId ? { ...q, submitted: true } : q
    );
    await persistSession({ ...session, diagnosticQuiz: nextQuiz });
  };

  const handleProceedToStage2 = async (regenerate = false) => {
    if (loadingStage2) return;
    if (!session.problemAnalysis) {
      setClassifiedError({
        kind: 'schema_invalid',
        title: 'Chưa hoàn thành Giai đoạn 1',
        message: 'Hãy nhấn "Phân tích đề bài" ở Giai đoạn 1 trước.',
        canRetry: false,
        suggestOfflineSave: false,
      });
      return;
    }
    if (!regenerate && session.branches.length > 0) {
      await persistSession({
        ...session,
        stage1Completed: true,
        currentPhase: 2,
      });
      return;
    }
    setClassifiedError(null);
    setNoticeMsg(null);
    setLoadingStage2(true);
    try {
      const generatedBranches = await onRunStage2({
        topicPrompt: session.topicPromptInput.trim() || project.topicPrompt,
        problemAnalysis: session.problemAnalysis,
        studentRestatement: session.studentRestatement.trim(),
        stanceGroup: project.stanceGroup,
        regenerate,
      });
      const customBranches = regenerate ? session.branches.filter((b) => b.isCustom) : [];
      await persistSession({
        ...session,
        stage1Completed: true,
        currentPhase: 2,
        branches: [...generatedBranches, ...customBranches],
        activeBranchId: null,
      });
      setNoticeMsg(
        `Đã tạo ${generatedBranches.length} nhánh tư duy khám phá phù hợp với bản chất đề bài.`
      );
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingStage2(false);
    }
  };

  // --- STAGE 2 HANDLERS ---
  const handleAddCustomBranch = async () => {
    const title = customBranchTitle.trim();
    if (title.length < 5) {
      setClassifiedError({
        kind: 'schema_invalid',
        title: 'Tên nhánh quá ngắn',
        message: 'Hãy viết câu hỏi hoặc hướng khám phá cho nhánh riêng (tối thiểu 5 ký tự).',
        canRetry: false,
        suggestOfflineSave: false,
      });
      return;
    }
    const newBranch: PracticeThinkingBranch = {
      id: `br-custom-${crypto.randomUUID().slice(0, 6)}`,
      direction: customBranchDir,
      title: title.slice(0, 220),
      guidingHint: 'Nhánh tư duy do em tự đề xuất theo góc nhìn riêng.',
      whyRelevant: 'Mở rộng trực tiếp theo mạch lập luận em muốn khai thác.',
      isCustom: true,
      status: 'pending',
      targetQuestionCount: 2,
      questions: [],
    };
    setCustomBranchTitle('');
    setShowAddBranch(false);
    setClassifiedError(null);
    await persistSession({
      ...session,
      branches: [...session.branches, newBranch],
    });
    setNoticeMsg('Đã thêm nhánh tư duy của riêng em.');
  };

  const handleToggleSkipBranch = async (branchId: string) => {
    if (readOnly) return;
    const nextBranches = session.branches.map((b) => {
      if (b.id !== branchId) return b;
      const nextStatus: PracticeThinkingBranch['status'] =
        b.status === 'skipped'
          ? b.questions.some((q) => Boolean(q.analysis))
            ? 'in_progress'
            : 'pending'
          : 'skipped';
      return { ...b, status: nextStatus };
    });
    await persistSession({ ...session, branches: nextBranches });
  };

  const collectBranchMasteredAspects = (branch: PracticeThinkingBranch): string[] => {
    const list: string[] = [];
    for (const q of branch.questions) {
      if (q.analysis?.masteredAspects) {
        list.push(...q.analysis.masteredAspects);
      }
    }
    return Array.from(new Set(list)).slice(0, 12);
  };

  const handleEnterBranch = async (branchId: string) => {
    if (loadingQuestion) return;
    const branch = session.branches.find((b) => b.id === branchId);
    if (!branch) return;
    setClassifiedError(null);
    setNoticeMsg(null);
    setEditingQuestionId(null);
    setHoldAnalysisBeforeNext(false);

    const restoredStatus: PracticeThinkingBranch['status'] =
      branch.status === 'skipped' || branch.status === 'pending'
        ? branch.questions.some((q) => Boolean(q.analysis)) &&
          branch.questions.length >= branch.targetQuestionCount
          ? 'completed'
          : 'in_progress'
        : branch.status;

    if (branch.questions.length > 0) {
      await persistSession({
        ...session,
        currentPhase: 3,
        activeBranchId: branchId,
        branches: session.branches.map((b) =>
          b.id === branchId ? { ...b, status: restoredStatus } : b
        ),
      });
      return;
    }

    setLoadingQuestion(true);
    try {
      const firstQuestion = await onRunStage3Question({
        topicPrompt: session.topicPromptInput.trim() || project.topicPrompt,
        problemAnalysis: session.problemAnalysis,
        studentRestatement: session.studentRestatement.trim(),
        branch: {
          direction: branch.direction,
          title: branch.title,
          guidingHint: branch.guidingHint,
          targetQuestionCount: branch.targetQuestionCount,
          answeredSummaries: [],
        },
        masteredAspects: [],
        mustIncludeSelfExpression: false,
      });

      const initializedQuestion: PracticeAdaptiveQuestion = {
        ...firstQuestion,
        supportLevel: getInitialSupportLevelForNewTask(),
        supportHistory: [],
        clarificationTurns: 0,
      };

      await persistSession({
        ...session,
        currentPhase: 3,
        activeBranchId: branchId,
        branches: session.branches.map((b) =>
          b.id === branchId
            ? { ...b, status: 'in_progress', questions: [initializedQuestion] }
            : b
        ),
      });
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingQuestion(false);
    }
  };

  // --- STAGE 3, 4 & 5 HANDLERS ---
  const handleAskOneMoreQuestion = async () => {
    if (!activeBranch || readOnly) return;
    setClassifiedError(null);
    setLoadingQuestion(true);
    try {
      const answered = activeBranch.questions.filter((q) => Boolean(q.analysis));
      const hasSelfExpression = answered.some((q) => q.format === 'short_answer');
      const nextQ = await onRunStage3Question({
        topicPrompt: session.topicPromptInput.trim() || project.topicPrompt,
        problemAnalysis: session.problemAnalysis,
        studentRestatement: session.studentRestatement.trim(),
        branch: {
          direction: activeBranch.direction,
          title: activeBranch.title,
          guidingHint: activeBranch.guidingHint,
          targetQuestionCount: Math.max(activeBranch.targetQuestionCount, answered.length + 1),
          answeredSummaries: answered.map((q) => ({
            prompt: q.prompt,
            format: q.format,
            studentAnswer: summarizeQuestionAnswer(q),
          })),
        },
        masteredAspects: collectBranchMasteredAspects(activeBranch),
        mustIncludeSelfExpression: !hasSelfExpression,
      });

      setEditingQuestionId(null);
      setHoldAnalysisBeforeNext(false);
      await persistSession({
        ...session,
        branches: session.branches.map((b) =>
          b.id === activeBranch.id
            ? {
                ...b,
                status: 'in_progress',
                targetQuestionCount: Math.max(b.targetQuestionCount, b.questions.length + 1),
                questions: [
                  ...b.questions,
                  {
                    ...nextQ,
                    supportLevel: getInitialSupportLevelForNewTask(),
                    supportHistory: [],
                    clarificationTurns: 0,
                  },
                ],
              }
            : b
        ),
      });
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingQuestion(false);
    }
  };

  // Stage 5: Progressive Adaptive Support (Mức 1 -> Mức 4)
  const handleRequestProgressiveSupport = async (explicitTarget?: SupportLevel) => {
    if (!activeBranch || !currentActiveQuestion) return;
    const currentLvl: SupportLevel = currentActiveQuestion.supportLevel ?? 1;
    const nextLvl: SupportLevel = explicitTarget ?? escalateSupportLevel(currentLvl);

    setClassifiedError(null);
    setLoadingSupport(true);
    try {
      const rawStep = await onRequestSupportStep({
        topicPrompt: session.topicPromptInput.trim() || project.topicPrompt,
        branchTitle: activeBranch.title,
        currentQuestion: currentActiveQuestion.prompt,
        currentDraft: shortAnswerDraft,
        targetLevel: nextLvl,
        previousSupports: (currentActiveQuestion.supportHistory || []).map((s) => ({
          level: s.level,
          content: s.content,
        })),
      });

      // Strict client-side schema check before display
      const validated = validateSupportStepSchema(rawStep, nextLvl);
      if (!validated.valid || !validated.data) {
        throw new Error(`Schema hỗ trợ AI không hợp lệ: ${validated.errors.join('; ')}`);
      }
      const step = validated.data;

      const nextBranches = session.branches.map((b) =>
        b.id === activeBranch.id
          ? {
              ...b,
              questions: b.questions.map((q) =>
                q.id === currentActiveQuestion.id
                  ? {
                      ...q,
                      supportLevel: nextLvl,
                      studentHintRequested: step.content,
                      supportHistory: [...(q.supportHistory || []), step].slice(-6),
                    }
                  : q
              ),
            }
          : b
      );
      await persistSession({ ...session, branches: nextBranches });
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingSupport(false);
    }
  };

  // Skip current question cleanly (resets support to Mức 1)
  const handleSkipCurrentQuestion = async () => {
    if (!activeBranch || !currentActiveQuestion || readOnly) return;
    setClassifiedError(null);
    setLoadingQuestion(true);
    try {
      const answered = activeBranch.questions.filter((q) => Boolean(q.analysis));
      const hasSelfExpression = answered.some((q) => q.format === 'short_answer');
      const remaining = Math.max(0, activeBranch.targetQuestionCount - answered.length);
      let replacement: PracticeAdaptiveQuestion | null = null;

      if (remaining > 0 && isOnline) {
        try {
          replacement = await onRunStage3Question({
            topicPrompt: session.topicPromptInput.trim() || project.topicPrompt,
            problemAnalysis: session.problemAnalysis,
            studentRestatement: session.studentRestatement.trim(),
            branch: {
              direction: activeBranch.direction,
              title: activeBranch.title,
              guidingHint: activeBranch.guidingHint,
              targetQuestionCount: activeBranch.targetQuestionCount,
              answeredSummaries: answered.map((q) => ({
                prompt: q.prompt,
                format: q.format,
                studentAnswer: summarizeQuestionAnswer(q),
              })),
            },
            masteredAspects: [
              ...collectBranchMasteredAspects(activeBranch),
              `Đã bỏ qua câu: ${currentActiveQuestion.prompt.slice(0, 80)}`,
            ],
            mustIncludeSelfExpression: !hasSelfExpression && remaining === 1,
          });
        } catch {
          replacement = null;
        }
      }

      const { updatedBranch } = applySkipQuestionTransition(
        activeBranch,
        currentActiveQuestion.id,
        replacement
      );

      setEditingQuestionId(null);
      setHoldAnalysisBeforeNext(false);
      await persistSession({
        ...session,
        branches: session.branches.map((b) =>
          b.id === activeBranch.id ? updatedBranch : b
        ),
      });
      setNoticeMsg(
        replacement
          ? 'Đã bỏ qua câu hỏi trước và chuyển sang một nhiệm vụ mới ở Mức hỗ trợ 1.'
          : 'Đã bỏ qua câu hỏi này. Em có thể chọn nhánh khác bất cứ lúc nào.'
      );
    } finally {
      setLoadingQuestion(false);
    }
  };

  const handleSubmitCurrentAnswer = async () => {
    if (!activeBranch || !currentActiveQuestion || readOnly) return;

    const q = currentActiveQuestion;
    const updatedQ: PracticeAdaptiveQuestion = { ...q };

    if (q.format === 'short_answer') {
      if (shortAnswerDraft.trim().length < 5) {
        setClassifiedError({
          kind: 'schema_invalid',
          title: 'Câu trả lời còn quá ngắn',
          message: 'Em hãy diễn đạt rõ ràng hơn một chút (tối thiểu 5 ký tự).',
          canRetry: false,
          suggestOfflineSave: false,
        });
        return;
      }
      updatedQ.studentResponseText = shortAnswerDraft.trim();
    } else if (q.format === 'single_choice') {
      if (selectedChoices.length !== 1) {
        setClassifiedError({
          kind: 'schema_invalid',
          title: 'Chưa chọn phương án',
          message: 'Em hãy chọn một phương án trước khi gửi phân tích.',
          canRetry: false,
          suggestOfflineSave: false,
        });
        return;
      }
      updatedQ.selectedOptionIds = selectedChoices;
    } else if (q.format === 'multi_choice') {
      if (selectedChoices.length === 0) {
        setClassifiedError({
          kind: 'schema_invalid',
          title: 'Chưa chọn phương án',
          message: 'Em hãy chọn ít nhất một phương án trước khi gửi phân tích.',
          canRetry: false,
          suggestOfflineSave: false,
        });
        return;
      }
      updatedQ.selectedOptionIds = selectedChoices;
    } else if (q.format === 'matching') {
      const totalPairs = q.matchingPairs?.length || 0;
      if (Object.keys(matchedPairsDraft).length < totalPairs) {
        setClassifiedError({
          kind: 'schema_invalid',
          title: 'Chưa nối đủ các cặp',
          message: 'Em hãy nối đủ tất cả các cặp trước khi gửi phân tích.',
          canRetry: false,
          suggestOfflineSave: false,
        });
        return;
      }
      updatedQ.matchedPairs = { ...matchedPairsDraft };
    } else if (q.format === 'drag_order') {
      updatedQ.orderedIds = [...orderedIdsDraft];
    } else if (q.format === 'error_spotting') {
      if (!selectedErrorIdDraft) {
        setClassifiedError({
          kind: 'schema_invalid',
          title: 'Chưa chọn đoạn lỗi',
          message: 'Em hãy chọn đoạn nhận định chứa lỗi lập luận trước khi gửi.',
          canRetry: false,
          suggestOfflineSave: false,
        });
        return;
      }
      updatedQ.selectedErrorId = selectedErrorIdDraft;
      updatedQ.studentResponseText = shortAnswerDraft.trim();
    }

    const answerSummary = summarizeQuestionAnswer(updatedQ);
    const isReEditing = editingQuestionId === q.id && Boolean(q.analysis);
    const otherAnswered = activeBranch.questions.filter(
      (item) => item.id !== q.id && Boolean(item.analysis)
    );
    const answeredCountAfter = otherAnswered.length + 1;
    const hasUnansweredLater = activeBranch.questions.some(
      (item) => item.id !== q.id && !item.analysis && !item.skipped
    );
    const remainingSlots =
      isReEditing || hasUnansweredLater
        ? 0
        : Math.max(0, activeBranch.targetQuestionCount - answeredCountAfter);
    const hasSelfExpressionTask =
      q.format === 'short_answer' ||
      otherAnswered.some((item) => item.format === 'short_answer');

    const currentSupportLevel: SupportLevel = q.supportLevel ?? 1;
    const clarificationTurns = q.clarificationTurns ?? 0;

    setClassifiedError(null);
    setNoticeMsg(null);
    setAnalyzingAnswer(true);

    try {
      const res = await onRunStage4Analyze({
        topicPrompt: session.topicPromptInput.trim() || project.topicPrompt,
        problemAnalysis: session.problemAnalysis,
        studentRestatement: session.studentRestatement.trim(),
        branch: {
          direction: activeBranch.direction,
          title: activeBranch.title,
          targetQuestionCount: activeBranch.targetQuestionCount,
          answeredSummaries: otherAnswered.map((item) => ({
            prompt: item.prompt,
            format: item.format,
            studentAnswer: summarizeQuestionAnswer(item),
          })),
        },
        question: {
          questionType: q.questionType,
          format: q.format,
          prompt: q.prompt,
          expectedReference: buildExpectedReference(q),
        },
        studentAnswerSummary: answerSummary,
        masteredAspects: collectBranchMasteredAspects(activeBranch),
        remainingSlots,
        hasSelfExpressionTask,
        currentSupportLevel,
        clarificationTurns,
      });

      // Client-side schema verification BEFORE rendering
      const schemaCheck = validateStage4AnalysisSchema(res.analysis);
      if (!schemaCheck.valid) {
        throw new Error(`Schema phân tích không hợp lệ: ${schemaCheck.errors.join('; ')}`);
      }

      const strategy = res.strategyDecision || res.analysis.strategyDecision;
      const nextClarificationTurns =
        strategy?.clarificationTurnsAfter ?? clarificationTurns;
      const nextSupportForSameQuestion =
        strategy && !strategy.resetSupportOnNextTask
          ? strategy.nextSupportLevel
          : currentSupportLevel;

      const finalizedQ: PracticeAdaptiveQuestion = {
        ...updatedQ,
        analysis: res.analysis,
        supportLevel: nextSupportForSameQuestion,
        clarificationTurns: nextClarificationTurns,
        answeredAt: new Date().toISOString(),
      };

      const nextQuestions = activeBranch.questions.map((item) =>
        item.id === q.id ? finalizedQ : item
      );

      // Append next adaptive question (starting cleanly back at Mức 1!) only if branch continues
      const shouldAppendNext =
        !isReEditing &&
        !hasUnansweredLater &&
        !res.branchMastered &&
        strategy?.recommendedAction !== 'offer_knowledge_or_pivot' &&
        Boolean(res.nextQuestion);

      if (shouldAppendNext && res.nextQuestion) {
        nextQuestions.push({
          ...res.nextQuestion,
          supportLevel: getInitialSupportLevelForNewTask(),
          supportHistory: [],
          clarificationTurns: 0,
        });
      }

      const nextStatus: PracticeThinkingBranch['status'] =
        res.branchMastered && !hasUnansweredLater ? 'completed' : 'in_progress';

      setEditingQuestionId(null);
      setShowDetailedRubric(false);
      setHoldAnalysisBeforeNext(true);
      await persistSession({
        ...session,
        branches: session.branches.map((b) =>
          b.id === activeBranch.id
            ? { ...b, status: nextStatus, questions: nextQuestions }
            : b
        ),
      });
    } catch (err) {
      handleApiError(err);
    } finally {
      setAnalyzingAnswer(false);
    }
  };

  // --- STAGE 6: IDEA SAVING, ORIGIN ATTRIBUTION & VERSION HISTORY ---
  const savedIdeas = useMemo(() => session.savedIdeas || [], [session.savedIdeas]);

  const handleSaveVerbatimIdea = async (question: PracticeAdaptiveQuestion, overrideText?: string) => {
    if (!activeBranch || readOnly) return;
    const textToSave = (overrideText ?? summarizeQuestionAnswer(question)).trim();
    if (textToSave.length < 3) {
      setClassifiedError({
        kind: 'schema_invalid',
        title: 'Chưa có nội dung để lưu',
        message: 'Em hãy viết ý trả lời trước khi lưu vào Kho ý tưởng.',
        canRetry: false,
        suggestOfflineSave: false,
      });
      return;
    }

    const existing = savedIdeas.find((it) => it.questionId === question.id);
    const inferredOrigin = inferInitialIdeaOrigin(question);

    let nextIdeas: SavedPracticeIdea[];
    if (existing) {
      const updated = editSavedIdeaManually(existing, textToSave);
      nextIdeas = savedIdeas.map((it) => (it.id === existing.id ? updated : it));
      setNoticeMsg('Đã cập nhật ý tưởng và lưu phiên bản mới vào lịch sử thay đổi.');
    } else {
      const record = createSavedIdeaRecord({
        branchId: activeBranch.id,
        branchDirection: activeBranch.direction,
        branchTitle: activeBranch.title,
        questionId: question.id,
        questionPrompt: question.prompt,
        text: textToSave,
        origin: inferredOrigin,
      });
      nextIdeas = [record, ...savedIdeas];
      setNoticeMsg(
        `Đã lưu nguyên văn ý tưởng (${IDEA_ORIGIN_META[record.origin].label}).`
      );
    }

    setShowSavedVault(true);
    await persistSession({ ...session, savedIdeas: nextIdeas });
  };

  const handleCommitManualIdeaEdit = async (ideaId: string) => {
    const target = savedIdeas.find((it) => it.id === ideaId);
    if (!target || readOnly) return;
    const updated = editSavedIdeaManually(target, editingIdeaDraft);
    setEditingIdeaId(null);
    setEditingIdeaDraft('');
    await persistSession({
      ...session,
      savedIdeas: savedIdeas.map((it) => (it.id === ideaId ? updated : it)),
    });
    setNoticeMsg('Đã lưu chỉnh sửa của em vào lịch sử ý tưởng.');
  };

  const handleRequestIdeaPhrasingSuggestion = async (idea: SavedPracticeIdea) => {
    if (readOnly) return;
    setClassifiedError(null);
    setLoadingPhrasingIdeaId(idea.id);
    try {
      const rawSuggestion = await onSuggestIdeaPhrasing({
        topicPrompt: session.topicPromptInput.trim() || project.topicPrompt,
        branchTitle: idea.branchTitle,
        studentIdeaText: idea.currentText,
      });
      const validated = validateIdeaPhrasingSchema(rawSuggestion);
      if (!validated.valid || !validated.data) {
        throw new Error(`Schema gợi ý diễn đạt không hợp lệ: ${validated.errors.join('; ')}`);
      }
      // INVARIANT: Attach as pending preview ONLY — never auto-overwrite student text
      const updated = attachPendingAiSuggestion(idea, validated.data);
      await persistSession({
        ...session,
        savedIdeas: savedIdeas.map((it) => (it.id === idea.id ? updated : it)),
      });
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingPhrasingIdeaId(null);
    }
  };

  const handleConfirmIdeaAiSuggestion = async (ideaId: string) => {
    const target = savedIdeas.find((it) => it.id === ideaId);
    if (!target || readOnly) return;
    const updated = confirmAiSuggestionOnIdea(target);
    await persistSession({
      ...session,
      savedIdeas: savedIdeas.map((it) => (it.id === ideaId ? updated : it)),
    });
    setNoticeMsg(
      'Em đã xác nhận gợi ý diễn đạt (được gắn nhãn "AI gợi ý trực tiếp, người học xác nhận").'
    );
  };

  const handleRejectIdeaAiSuggestion = async (ideaId: string) => {
    const target = savedIdeas.find((it) => it.id === ideaId);
    if (!target || readOnly) return;
    const updated = rejectAiSuggestionOnIdea(target);
    await persistSession({
      ...session,
      savedIdeas: savedIdeas.map((it) => (it.id === ideaId ? updated : it)),
    });
    setNoticeMsg('Đã từ chối gợi ý AI và giữ nguyên bản tự viết của em.');
  };

  const handleExportSavedIdeaToMap = async (idea: SavedPracticeIdea) => {
    if (readOnly) return;
    setExportingId(idea.id);
    setClassifiedError(null);
    try {
      const nodeType: NodeType =
        idea.branchDirection === 'goc_nhin_khac' || idea.branchDirection === 'mau_thuan'
          ? 'counterargument'
          : idea.branchDirection === 'gioi_han' || idea.branchDirection === 'dieu_kien'
            ? 'rebuttal'
            : 'claim';
      await onExportIdeaToMap(
        project.id,
        nodeType,
        `${PRACTICE_DIRECTION_META[idea.branchDirection].label}: ${idea.branchTitle}`.slice(0, 140),
        `[${IDEA_ORIGIN_META[idea.origin].shortLabel}] ${idea.currentText}`.slice(0, 780)
      );
      setNoticeMsg('Đã chuyển ý tưởng đã lưu sang Bản đồ lập luận.');
    } catch (err) {
      handleApiError(err);
    } finally {
      setExportingId(null);
    }
  };

  const handleExportBranchToArgumentMap = async (branch: PracticeThinkingBranch) => {
    if (readOnly) return;
    const answered = branch.questions.filter((q) => Boolean(q.analysis));
    if (answered.length === 0) {
      setClassifiedError({
        kind: 'schema_invalid',
        title: 'Chưa có ý trả lời trong nhánh',
        message: 'Nhánh này chưa có ý trả lời nào để chuyển sang Bản đồ lập luận.',
        canRetry: false,
        suggestOfflineSave: false,
      });
      return;
    }
    setExportingId(branch.id);
    setClassifiedError(null);
    try {
      const nodeType: NodeType =
        branch.direction === 'goc_nhin_khac' || branch.direction === 'mau_thuan'
          ? 'counterargument'
          : branch.direction === 'gioi_han' || branch.direction === 'dieu_kien'
            ? 'rebuttal'
            : 'claim';
      const compiledReasoning = answered
        .map((q, idx) => `(${idx + 1}) ${summarizeQuestionAnswer(q)}`)
        .join('\n')
        .slice(0, 780);

      await onExportIdeaToMap(
        project.id,
        nodeType,
        `${PRACTICE_DIRECTION_META[branch.direction].label}: ${branch.title}`.slice(0, 140),
        compiledReasoning
      );
      setNoticeMsg(
        `Đã chuyển ý tưởng từ nhánh "${PRACTICE_DIRECTION_META[branch.direction].label}" sang Bản đồ lập luận.`
      );
    } catch (err) {
      handleApiError(err);
    } finally {
      setExportingId(null);
    }
  };

  // Drag-and-drop & accessible arrow ordering helpers
  const moveOrderItem = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= orderedIdsDraft.length) return;
    const next = [...orderedIdsDraft];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    setOrderedIdsDraft(next);
  };

  const handleDropOrderItem = (targetId: string) => {
    if (!draggedItemId || draggedItemId === targetId) return;
    const fromIdx = orderedIdsDraft.indexOf(draggedItemId);
    const toIdx = orderedIdsDraft.indexOf(targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const next = [...orderedIdsDraft];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setOrderedIdsDraft(next);
    setDraggedItemId(null);
  };

  // Progress counts
  const quizSubmittedCount = session.diagnosticQuiz.filter((q) => q.submitted).length;
  const completedBranchesCount = session.branches.filter((b) => b.status === 'completed').length;
  const activeBranchesCount = session.branches.filter((b) => b.status !== 'skipped').length;

  const latestAnalyzedQuestion = useMemo(() => {
    if (!activeBranch) return null;
    for (let i = activeBranch.questions.length - 1; i >= 0; i--) {
      if (activeBranch.questions[i].analysis) return activeBranch.questions[i];
    }
    return null;
  }, [activeBranch]);

  const isViewingPendingNextQuestion =
    Boolean(currentActiveQuestion) &&
    !currentActiveQuestion?.analysis &&
    !currentActiveQuestion?.skipped &&
    editingQuestionId === null;

  const matchingRightShuffled = useMemo(() => {
    if (!currentActiveQuestion?.matchingPairs) return [];
    return getDeterministicShuffledRight(currentActiveQuestion.matchingPairs);
  }, [currentActiveQuestion?.matchingPairs]);

  const idleCardToOpen = useMemo(() => {
    if (!idleBannerRec) return null;
    return approvedKnowledgeCards.find((c) => c.id === idleBannerRec.cardId) || null;
  }, [approvedKnowledgeCards, idleBannerRec]);

  const currentSupportLevel: SupportLevel = currentActiveQuestion?.supportLevel ?? 1;
  const currentClarificationTurns = currentActiveQuestion?.clarificationTurns ?? 0;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 pb-12">
      {/* Compact Workspace Header & Progressive Stepper */}
      <section className="rounded-2xl border border-[#B7D4DB] bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="font-display text-xl font-bold text-[#12262B] sm:text-2xl">
              Luyện tư duy theo 6 bước
            </h1>
            <p className="mt-1 text-sm text-[#4A6870]">
              Hiểu đề → Mở nhánh → Luyện trả lời &amp; lưu ý tưởng.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleIdleSuggestion(!idleSuggestionEnabled)}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition ${
                idleSuggestionEnabled
                  ? 'border-[#B4DCC4] bg-[#E9F6EE] text-[#1F5E3B]'
                  : 'border-[#DCEBED] bg-[#F5FAFA] text-[#4A6870]'
              }`}
              title="Bật hoặc tắt tự động gợi ý thẻ kiến thức chuẩn khi dừng viết 30 giây"
            >
              <BookOpenCheck className="h-3.5 w-3.5 shrink-0" />
              Gợi ý 30s: {idleSuggestionEnabled ? 'Bật' : 'Tắt'}
            </button>
            <button
              type="button"
              onClick={() => setShowSavedVault((v) => !v)}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition ${
                showSavedVault
                  ? 'border-[#1F5E3B] bg-[#E9F6EE] text-[#1F5E3B]'
                  : 'border-[#B7D4DB] bg-white text-[#1C5D73] hover:bg-[#EEF5F4]'
              }`}
            >
              <BookmarkCheck className="h-3.5 w-3.5 shrink-0" />
              Kho ý tưởng ({savedIdeas.length})
            </button>
            <button
              type="button"
              onClick={onSwitchToMap}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#B7D4DB] bg-white px-3 text-xs font-semibold text-[#1C5D73] hover:bg-[#EEF5F4]"
            >
              <Layers className="h-3.5 w-3.5 shrink-0" />
              Bản đồ
            </button>
            <button
              type="button"
              onClick={onSwitchToStudio}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#1C5D73] px-3 text-xs font-semibold text-white hover:bg-[#144B5E]"
            >
              <Edit3 className="h-3.5 w-3.5 shrink-0" />
              Viết bài
            </button>
          </div>
        </div>

        {/* Phase Navigation Stepper */}
        <div className="mt-4 grid grid-cols-1 gap-2 border-t border-[#E4EFF1] pt-4 sm:grid-cols-3">
          {[
            {
              phase: 1 as const,
              title: '1. Hiểu đề',
              subtitle: 'Tách ý & trắc nghiệm',
              meta: session.problemAnalysis
                ? `${quizSubmittedCount}/${session.diagnosticQuiz.length} câu`
                : 'Chưa phân tích',
              unlocked: true,
            },
            {
              phase: 2 as const,
              title: '2. Chọn nhánh',
              subtitle: '3–5 hướng khám phá',
              meta:
                session.branches.length > 0
                  ? `${completedBranchesCount}/${activeBranchesCount} nhánh`
                  : 'Chờ bước 1',
              unlocked: Boolean(session.problemAnalysis),
            },
            {
              phase: 3 as const,
              title: '3. Luyện & Lưu ý',
              subtitle: 'Trả lời · Gợi ý · Lưu ý tưởng',
              meta: activeBranch
                ? PRACTICE_DIRECTION_META[activeBranch.direction].label
                : 'Chọn 1 nhánh',
              unlocked: session.branches.length > 0,
            },
          ].map((step) => {
            const isActive = session.currentPhase === step.phase;
            return (
              <button
                key={step.phase}
                type="button"
                disabled={!step.unlocked}
                onClick={() => {
                  if (!step.unlocked) return;
                  if (step.phase === 3 && !activeBranch && session.branches.length > 0) {
                    const firstActive =
                      session.branches.find((b) => b.status !== 'skipped') || session.branches[0];
                    void handleEnterBranch(firstActive.id);
                    return;
                  }
                  void persistSession({ ...session, currentPhase: step.phase });
                }}
                className={`flex min-h-[56px] flex-col items-start rounded-xl border px-3.5 py-2.5 text-left transition ${
                  isActive
                    ? 'border-[#1C5D73] bg-[#EAF4F7]'
                    : step.unlocked
                      ? 'border-[#DCEBED] bg-white hover:border-[#A5CBD6] hover:bg-[#F7FBFB]'
                      : 'cursor-not-allowed border-[#EBF2F3] bg-[#F8FAFA] opacity-60'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    className={`text-xs font-bold ${
                      isActive ? 'text-[#144B5E]' : 'text-[#2E7D96]'
                    }`}
                  >
                    {step.title}
                  </span>
                  <span className="font-mono text-[11px] text-[#5B767E] tabular-nums">
                    {step.meta}
                  </span>
                </div>
                <span className="mt-0.5 text-xs font-medium text-[#12262B]">
                  {step.subtitle}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Offline / Pending Sync Resilience Banner */}
      {(!isOnline || pendingCloudSync) && (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-xl border border-[#E9CFA1] bg-[#FEF9EE] px-4 py-3 text-xs text-[#7A4C17] sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2">
            <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-[#9A6324]" />
            <div>
              <p className="font-bold">
                {!isOnline
                  ? 'Đang ngoại tuyến — Bài đang lưu tạm trên máy.'
                  : 'Có thay đổi chưa đồng bộ.'}
              </p>
            </div>
          </div>
          {isOnline && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void persistSession(session)}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg bg-[#9A6324] px-3 text-xs font-semibold text-white hover:bg-[#7A4C17]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${saving ? 'animate-spin' : ''}`} />
              Đồng bộ ngay
            </button>
          )}
        </div>
      )}

      {/* Structured Error / Quota / Offline Alert with Recovery Actions */}
      {classifiedError && (
        <div
          role="alert"
          className="flex flex-col gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 sm:flex-row sm:items-start sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
            <div>
              <p className="font-bold">{classifiedError.title}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-rose-800">
                {classifiedError.message}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {classifiedError.suggestOfflineSave &&
              currentActiveQuestion &&
              shortAnswerDraft.trim().length >= 3 && (
                <button
                  type="button"
                  onClick={() => {
                    void handleSaveVerbatimIdea(currentActiveQuestion, shortAnswerDraft);
                    setClassifiedError(null);
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#1F5E3B] px-3 text-xs font-semibold text-white hover:bg-[#174A2E]"
                >
                  <Save className="h-3.5 w-3.5" />
                  Lưu nguyên văn cục bộ
                </button>
              )}
            <button
              type="button"
              onClick={() => setClassifiedError(null)}
              className="inline-flex min-h-[36px] items-center rounded-lg border border-rose-200 bg-white px-2.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
            >
              Đóng
            </button>
          </div>
        </div>
      )}

      {noticeMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#B4DCC4] bg-[#E9F6EE] px-4 py-3 text-sm text-[#1F5E3B]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="flex-1">{noticeMsg}</span>
        </div>
      )}

      {/* ================================================================= */}
      {/* STAGE 6: SAVED IDEAS VAULT (ACCESSIBLE ANYTIME WITH ATTRIBUTION)  */}
      {/* ================================================================= */}
      {showSavedVault && (
        <section className="rounded-2xl border border-[#B4DCC4] bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4EFF1] pb-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#12262B]">
                Kho ý tưởng ({savedIdeas.length})
              </h2>
              <p className="text-xs text-[#5B767E]">
                Lưu nguyên văn, tự sửa hoặc xem gợi ý diễn đạt.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSavedVault(false)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#DCEBED] bg-white px-2.5 text-xs font-semibold text-[#4A6870] hover:bg-[#F5FAFA]"
            >
              <X className="h-3.5 w-3.5" />
              Thu gọn
            </button>
          </div>

          {savedIdeas.length === 0 ? (
            <p className="mt-4 text-sm text-[#5B767E]">
              Chưa có ý tưởng nào. Trả lời câu hỏi ở bước 3 rồi bấm{' '}
              <strong className="text-[#144B5E]">Lưu nguyên văn</strong>.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              {savedIdeas.map((idea) => {
                const originMeta = IDEA_ORIGIN_META[idea.origin];
                const isEditingThis = editingIdeaId === idea.id;
                const isHistoryOpen = Boolean(expandedIdeaHistoryIds[idea.id]);

                return (
                  <div
                    key={idea.id}
                    className="rounded-xl border border-[#DCEBED] bg-[#FBFDFE] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B767E]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[#1C5D73]">
                          {PRACTICE_DIRECTION_META[idea.branchDirection]?.label ||
                            idea.branchDirection}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            idea.origin === 'student_independent'
                              ? 'text-[#1F5E3B]'
                              : idea.origin === 'after_guiding_question'
                                ? 'text-[#1C5D73]'
                                : 'text-[#9A6324]'
                          }`}
                        >
                          Nguồn gốc: {originMeta.label}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {idea.history.length} phiên bản
                        </span>
                      </div>
                    </div>

                    {idea.questionPrompt && (
                      <p className="mt-1.5 text-xs font-medium text-[#4A6870]">
                        Từ câu hỏi: {idea.questionPrompt}
                      </p>
                    )}

                    {/* Idea Body or Manual Edit Form */}
                    {isEditingThis ? (
                      <div className="mt-2.5 space-y-2">
                        <textarea
                          rows={3}
                          value={editingIdeaDraft}
                          onChange={(e) => setEditingIdeaDraft(e.target.value)}
                          className="w-full rounded-xl border border-[#1C5D73] bg-white px-3 py-2 text-sm text-[#12262B] focus:outline-none"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingIdeaId(null);
                              setEditingIdeaDraft('');
                            }}
                            className="min-h-[38px] rounded-lg border border-[#DCEBED] bg-white px-3 text-xs font-semibold text-[#4A6870]"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCommitManualIdeaEdit(idea.id)}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#1C5D73] px-3.5 text-xs font-semibold text-white hover:bg-[#144B5E]"
                          >
                            <Save className="h-3.5 w-3.5" />
                            Lưu chỉnh sửa
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[#12262B]">
                        {idea.currentText}
                      </p>
                    )}

                    {/* Pending AI Phrasing Suggestion Preview (Requires explicit Accept or Reject) */}
                    {idea.pendingAiSuggestion && (
                      <div className="mt-3 rounded-xl border border-[#E9CFA1] bg-[#FEF9EE] p-3.5">
                        <p className="text-xs font-bold text-[#9A6324]">
                          Gợi ý diễn đạt AI — chọn dùng hoặc giữ bản của em
                        </p>
                        <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-[#12262B]">
                          {idea.pendingAiSuggestion}
                        </p>
                        {idea.aiSuggestionRationale && (
                          <p className="mt-1 text-xs text-[#7A4C17]">
                            Lí do: {idea.aiSuggestionRationale}
                          </p>
                        )}
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleConfirmIdeaAiSuggestion(idea.id)}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1F5E3B] px-3.5 text-xs font-semibold text-white hover:bg-[#174A2E]"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Dùng gợi ý này
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRejectIdeaAiSuggestion(idea.id)}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E9CFA1] bg-white px-3.5 text-xs font-semibold text-[#7A4C17] hover:bg-[#FDF0D5]"
                          >
                            <X className="h-3.5 w-3.5" />
                            Giữ bản của em
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Idea Action Bar */}
                    {!isEditingThis && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E8F1F3] pt-3">
                        <div className="flex flex-wrap items-center gap-2">
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingIdeaId(idea.id);
                                setEditingIdeaDraft(idea.currentText);
                              }}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#B7D4DB] bg-white px-3 text-xs font-semibold text-[#1C5D73] hover:bg-[#EAF4F7]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Tự chỉnh sửa
                            </button>
                          )}
                          {!readOnly && !idea.pendingAiSuggestion && (
                            <button
                              type="button"
                              disabled={loadingPhrasingIdeaId === idea.id || !isOnline}
                              onClick={() => void handleRequestIdeaPhrasingSuggestion(idea)}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#E9CFA1] bg-[#FEF9EE] px-3 text-xs font-semibold text-[#9A6324] hover:bg-[#FDF0D5] disabled:opacity-50"
                            >
                              {loadingPhrasingIdeaId === idea.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Wand2 className="h-3.5 w-3.5" />
                              )}
                              Xem gợi ý diễn đạt AI
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedIdeaHistoryIds((prev) => ({
                                ...prev,
                                [idea.id]: !prev[idea.id],
                              }))
                            }
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#DCEBED] bg-white px-2.5 text-xs font-medium text-[#4A6870] hover:bg-[#F5FAFA]"
                          >
                            <History className="h-3.5 w-3.5" />
                            Lịch sử ({idea.history.length})
                          </button>
                        </div>

                        {!readOnly && (
                          <button
                            type="button"
                            disabled={exportingId === idea.id}
                            onClick={() => void handleExportSavedIdeaToMap(idea)}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#B4DCC4] bg-[#E9F6EE] px-3 text-xs font-semibold text-[#1F5E3B] hover:bg-[#D9F0E3] disabled:opacity-50"
                          >
                            {exportingId === idea.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Layers className="h-3.5 w-3.5" />
                            )}
                            Đưa vào Bản đồ
                          </button>
                        )}
                      </div>
                    )}

                    {/* Immutable Version History Timeline */}
                    {isHistoryOpen && (
                      <div className="mt-3 space-y-2 border-t border-[#E8F1F3] pt-3">
                        <p className="text-[11px] font-bold text-[#4A6870]">
                          Lịch sử thay đổi ý tưởng
                        </p>
                        {idea.history.map((rev, idx) => (
                          <div
                            key={rev.id}
                            className="rounded-lg border border-[#E4EFF1] bg-white px-3 py-2 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5B767E]">
                              <span className="font-semibold text-[#144B5E]">
                                v{idx + 1} · {rev.actionNote}
                              </span>
                              <span>{IDEA_ORIGIN_META[rev.origin].shortLabel}</span>
                            </div>
                            <p className="mt-1 text-[#233E45]">{rev.text}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ================================================================= */}
      {/* STAGE 1: PROBLEM IDENTIFICATION & DIAGNOSTIC QUIZ                 */}
      {/* ================================================================= */}
      {session.currentPhase === 1 && (
        <div className="flex flex-col gap-5">
          <section className="rounded-2xl border border-[#B7D4DB] bg-white p-4 shadow-sm sm:p-5">
            <label
              htmlFor="practice-topic-input"
              className="block text-sm font-bold text-[#12262B]"
            >
              Nhập đề bài nghị luận
            </label>
            <p className="mt-0.5 text-xs text-[#5B767E]">
              Hệ thống sẽ tách ý chính và tạo câu trắc nghiệm ngắn.
            </p>
            <textarea
              id="practice-topic-input"
              rows={3}
              disabled={readOnly || loadingStage1}
              value={session.topicPromptInput}
              onChange={(e) =>
                setSession((prev) => ({ ...prev, topicPromptInput: e.target.value }))
              }
              placeholder="VD: Mạng xã hội có đang khiến người trẻ chạy theo giá trị bề nổi..."
              className="mt-3 w-full rounded-xl border border-[#B7D4DB] bg-[#FBFDFE] px-3.5 py-2.5 text-sm text-[#12262B] placeholder:text-[#7E9BA3] focus:border-[#1C5D73] focus:bg-white focus:outline-none"
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-[#5B767E]">
                  {saving ? 'Đang lưu...' : 'Tự động lưu'}
                </span>
                {!readOnly && (
                  <button
                    type="button"
                    disabled={loadingStage1}
                    onClick={() => void handleLoadYouthOpportunityPreset()}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#B7D4DB] bg-[#F5FAFA] px-2.5 py-1 text-xs font-medium text-[#1C5D73] transition hover:bg-[#EAF4F7] disabled:opacity-50"
                  >
                    <BookOpenCheck className="h-3.5 w-3.5 shrink-0" />
                    Bộ đề chuẩn: {YOUTH_OPPORTUNITY_TOPIC_TITLE}
                  </button>
                )}
              </div>
              <button
                type="button"
                disabled={readOnly || loadingStage1 || (!isOnline && !isYouthOpportunityTopic(session.topicPromptInput))}
                onClick={() => void handleAnalyzeStage1()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1C5D73] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#144B5E] disabled:opacity-60"
              >
                {loadingStage1 ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Đang phân tích...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    {session.problemAnalysis ? 'Phân tích lại' : 'Phân tích đề'}
                  </>
                )}
              </button>
            </div>
          </section>

          {session.problemAnalysis && (
            <>
              {/* Clean 3-Question Multiple-Choice Check (Front & Center) */}
              <section className="rounded-2xl border border-[#B7D4DB] bg-white p-4 shadow-sm sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4EFF1] pb-3">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#12262B] sm:text-lg">
                      1. Kiểm tra hiểu đề ({session.diagnosticQuiz.length} câu)
                    </h2>
                    <p className="mt-0.5 text-xs text-[#5B767E]">
                      Chọn phương án đúng nhất với trọng tâm và phạm vi đề bài.
                    </p>
                  </div>
                  {session.diagnosticQuiz.some((q) => q.selectedOptionId && !q.submitted) && (
                    <button
                      type="button"
                      onClick={() => void handleCheckAllQuiz()}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1C5D73] px-3.5 text-xs font-semibold text-white hover:bg-[#144B5E]"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Kiểm tra tất cả
                    </button>
                  )}
                </div>

                <div className="mt-5 divide-y divide-[#E8F1F3]">
                  {session.diagnosticQuiz.map((q, qIdx) => {
                    const isCorrect =
                      q.submitted && q.selectedOptionId === q.correctOptionId;
                    return (
                      <div key={q.id} className="py-4 first:pt-0 last:pb-0">
                        <p className="text-[15px] font-bold leading-snug text-[#12262B]">
                          Câu {qIdx + 1}. {q.prompt}
                        </p>

                        <div className="mt-2.5 space-y-1.5 pl-1">
                          {q.options.map((opt) => {
                            const selected = q.selectedOptionId === opt.id;
                            const isOptCorrect = q.submitted && opt.id === q.correctOptionId;
                            const isOptWrongChoice =
                              q.submitted && selected && opt.id !== q.correctOptionId;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={readOnly}
                                onClick={() => handleSelectQuizOption(q.id, opt.id)}
                                className={`flex min-h-[42px] w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left text-sm transition ${
                                  isOptCorrect
                                    ? 'border-[#4A9369] bg-[#E9F6EE] text-[#18462C]'
                                    : isOptWrongChoice
                                      ? 'border-amber-400 bg-amber-50 text-amber-950'
                                      : selected
                                        ? 'border-[#1C5D73] bg-[#EAF4F7] text-[#12262B]'
                                        : 'border-transparent bg-transparent text-[#233E45] hover:border-[#DCEBED] hover:bg-[#F7FBFB]'
                                }`}
                              >
                                <span
                                  className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-bold ${
                                    isOptCorrect
                                      ? 'border-[#1F5E3B] bg-[#1F5E3B] text-white'
                                      : selected
                                        ? 'border-[#1C5D73] bg-[#1C5D73] text-white'
                                        : 'border-[#B7D4DB] bg-white text-[#4A6870]'
                                  }`}
                                >
                                  {opt.id}
                                </span>
                                <span className="flex-1 leading-relaxed">
                                  <span className="font-semibold">{opt.id}.</span> {opt.text}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center gap-2 pl-1">
                          {!q.submitted ? (
                            <button
                              type="button"
                              disabled={!q.selectedOptionId || readOnly}
                              onClick={() => void handleCheckQuizQuestion(q.id)}
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#1C5D73] bg-white px-3 text-xs font-semibold text-[#1C5D73] hover:bg-[#EAF4F7] disabled:opacity-40"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Kiểm tra câu {qIdx + 1}
                            </button>
                          ) : (
                            <div
                              className={`w-full rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
                                isCorrect
                                  ? 'border-[#B4DCC4] bg-[#EFF8F2] text-[#18462C]'
                                  : 'border-[#E9CFA1] bg-[#FEF9EE] text-[#573A12]'
                              }`}
                            >
                              <p className="font-bold">
                                {isCorrect
                                  ? `Chính xác (Phương án ${q.correctOptionId})`
                                  : `Phương án phù hợp nhất là ${q.correctOptionId}`}
                              </p>
                              <p className="mt-1">{q.explanation}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Collapsible 5-Aspect Reference Analysis (Reduces text overload) */}
                <div className="mt-5 border-t border-[#E4EFF1] pt-3">
                  <button
                    type="button"
                    onClick={() => setShowStructureDetails((v) => !v)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 text-xs font-semibold text-[#1C5D73] hover:text-[#144B5E]"
                  >
                    <Target className="h-3.5 w-3.5" />
                    {showStructureDetails
                      ? 'Thu gọn phân tích nhanh đề bài'
                      : 'Xem phân tích nhanh đề bài (đối tượng, khái niệm, lỗi dễ lệch)'}
                    {showStructureDetails ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>

                  {showStructureDetails && (
                    <div className="mt-3 space-y-3">
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div className="rounded-xl border border-[#DCEBED] bg-[#F7FBFB] p-3">
                          <h3 className="text-xs font-bold text-[#1C5D73]">
                            Đối tượng nghị luận
                          </h3>
                          <p className="mt-1 text-xs leading-relaxed text-[#12262B]">
                            {session.problemAnalysis.argumentTarget}
                          </p>
                        </div>

                        <div className="rounded-xl border border-[#DCEBED] bg-[#F7FBFB] p-3">
                          <h3 className="text-xs font-bold text-[#1C5D73]">
                            Khái niệm trung tâm
                          </h3>
                          <ul className="mt-1 space-y-1 text-xs text-[#12262B]">
                            {session.problemAnalysis.centralConcepts.map((c, idx) => (
                              <li key={`${c.term}-${idx}`}>
                                <span className="font-semibold text-[#144B5E]">{c.term}:</span>{' '}
                                {c.meaning}
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="rounded-xl border border-[#DCEBED] bg-[#F7FBFB] p-3">
                          <h3 className="text-xs font-bold text-[#1C5D73]">
                            Phạm vi &amp; yêu cầu
                          </h3>
                          <p className="mt-1 text-xs leading-relaxed text-[#12262B]">
                            {session.problemAnalysis.scopeAndRequirements}
                          </p>
                        </div>

                        <div className="rounded-xl border border-[#E9CFA1] bg-[#FEF9EE] p-3">
                          <h3 className="text-xs font-bold text-[#9A6324]">
                            Cách hiểu dễ lệch trọng tâm
                          </h3>
                          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-[#573A12]">
                            {session.problemAnalysis.offFocusTraps.map((trap, idx) => (
                              <li key={idx}>{trap}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              <section className="rounded-2xl border border-[#B7D4DB] bg-white p-4 shadow-sm sm:p-5">
                <label
                  htmlFor="student-restatement-input"
                  className="block text-sm font-bold text-[#12262B]"
                >
                  Tóm tắt đề theo cách hiểu của em
                </label>
                <p className="mt-0.5 text-xs text-[#5B767E]">
                  Ghi ngắn gọn đề đang hỏi gì (tùy chọn nêu lập trường ban đầu).
                </p>
                <textarea
                  id="student-restatement-input"
                  rows={3}
                  disabled={readOnly}
                  value={session.studentRestatement}
                  onChange={(e) =>
                    setSession((prev) => ({ ...prev, studentRestatement: e.target.value }))
                  }
                  onBlur={() => void persistSession(session)}
                  placeholder="Theo em, đề bài này hỏi về..."
                  className="mt-3 w-full rounded-xl border border-[#B7D4DB] bg-[#FBFDFE] px-3.5 py-2.5 text-sm text-[#12262B] placeholder:text-[#7E9BA3] focus:border-[#1C5D73] focus:bg-white focus:outline-none"
                />

                <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                  {session.branches.length > 0 && (
                    <button
                      type="button"
                      disabled={loadingStage2 || readOnly || !isOnline}
                      onClick={() => void handleProceedToStage2(true)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#B7D4DB] bg-white px-4 text-sm font-semibold text-[#1C5D73] hover:bg-[#EEF5F4] disabled:opacity-50"
                    >
                      <RotateCcw className="h-4 w-4" />
                      Tạo lại nhánh
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={loadingStage2}
                    onClick={() => void handleProceedToStage2(false)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1F5E3B] px-5 text-sm font-semibold text-white transition hover:bg-[#174A2E] disabled:opacity-60"
                  >
                    {loadingStage2 ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Đang tạo nhánh...
                      </>
                    ) : (
                      <>
                        Sang Bước 2: Chọn nhánh
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </div>
              </section>
            </>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* STAGE 2: 3–5 EXPLORATORY THINKING BRANCHES                        */}
      {/* ================================================================= */}
      {session.currentPhase === 2 && (
        <div className="flex flex-col gap-5">
          <section className="rounded-2xl border border-[#B7D4DB] bg-white p-4 shadow-sm sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-[#12262B] sm:text-xl">
                  2. Chọn một nhánh để phát triển ý
                </h2>
                <p className="mt-0.5 text-xs text-[#5B767E]">
                  Chọn bất kỳ nhánh nào em muốn triển khai, hoặc tự thêm nhánh riêng ({activeBranchesCount} nhánh).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => setShowAddBranch((v) => !v)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#1C5D73] bg-[#EAF4F7] px-3.5 text-xs font-semibold text-[#144B5E] hover:bg-[#DCEEF3] disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  Thêm nhánh riêng
                </button>
                <button
                  type="button"
                  disabled={loadingStage2 || readOnly || !isOnline}
                  onClick={() => void handleProceedToStage2(true)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#B7D4DB] bg-white px-3.5 text-xs font-semibold text-[#4A6870] hover:bg-[#F5FAFA] disabled:opacity-50"
                >
                  {loadingStage2 ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="h-3.5 w-3.5" />
                  )}
                  Gợi ý lại
                </button>
              </div>
            </div>

            {showAddBranch && (
              <div className="mt-4 rounded-xl border border-[#A5CBD6] bg-[#F5FAFA] p-4">
                <h3 className="text-xs font-bold text-[#144B5E]">
                  Tạo nhánh tư duy của riêng em
                </h3>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="custom-branch-dir"
                      className="block text-xs font-semibold text-[#233E45]"
                    >
                      Nhánh / Hướng tư duy
                    </label>
                    <select
                      id="custom-branch-dir"
                      value={customBranchDir}
                      onChange={(e) =>
                        setCustomBranchDir(e.target.value as PracticeDirectionId)
                      }
                      className="mt-1 min-h-[42px] w-full rounded-lg border border-[#B7D4DB] bg-white px-3 text-sm text-[#12262B] focus:border-[#1C5D73] focus:outline-none"
                    >
                      {ALL_DIRECTIONS.map((dir) => (
                        <option key={dir} value={dir}>
                          {PRACTICE_DIRECTION_META[dir].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="custom-branch-title"
                      className="block text-xs font-semibold text-[#233E45]"
                    >
                      Câu hỏi gợi mở của em
                    </label>
                    <input
                      id="custom-branch-title"
                      type="text"
                      value={customBranchTitle}
                      onChange={(e) => setCustomBranchTitle(e.target.value)}
                      placeholder="Ví dụ: Điều kiện nào để việc này không tạo ra áp lực ngược cho người trẻ?"
                      className="mt-1 min-h-[42px] w-full rounded-lg border border-[#B7D4DB] bg-white px-3 text-sm text-[#12262B] placeholder:text-[#7E9BA3] focus:border-[#1C5D73] focus:outline-none"
                    />
                  </div>
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddBranch(false)}
                    className="min-h-[40px] rounded-lg border border-[#DCEBED] bg-white px-3 text-xs font-semibold text-[#4A6870]"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAddCustomBranch()}
                    className="min-h-[40px] rounded-lg bg-[#1C5D73] px-4 text-xs font-semibold text-white hover:bg-[#144B5E]"
                  >
                    Lưu nhánh mới
                  </button>
                </div>
              </div>
            )}

            {/* Clean 2-Column Table: Nhánh | Câu hỏi gợi mở (matches reference layout) */}
            <div className="mt-5 overflow-hidden rounded-xl border border-[#DCEBED]">
              <div className="hidden grid-cols-[minmax(180px,26%)_1fr_auto] gap-4 border-b border-[#DCEBED] bg-[#F7FBFB] px-4 py-3 text-xs font-bold text-[#12262B] md:grid">
                <span>Nhánh</span>
                <span>Câu hỏi gợi mở</span>
                <span className="text-right">Thực hiện</span>
              </div>

              <div className="divide-y divide-[#E4EFF1]">
                {session.branches.map((branch) => {
                  const dirMeta = PRACTICE_DIRECTION_META[branch.direction];
                  const displayLabel = branch.branchLabel || dirMeta.label;
                  const answeredCount = branch.questions.filter((q) => Boolean(q.analysis)).length;
                  const totalCount = Math.max(branch.targetQuestionCount, branch.questions.length);
                  const branchSavedCount = savedIdeas.filter((it) => it.branchId === branch.id).length;
                  const isSkipped = branch.status === 'skipped';
                  const isCompleted = branch.status === 'completed';

                  return (
                    <div
                      key={branch.id}
                      className={`grid grid-cols-1 items-start gap-3 px-4 py-4 transition md:grid-cols-[minmax(180px,26%)_1fr_auto] md:items-center md:gap-4 ${
                        isSkipped
                          ? 'bg-[#F9FBFB] opacity-65'
                          : isCompleted
                            ? 'bg-[#F4FBF6]'
                            : 'bg-white hover:bg-[#F9FCFD]'
                      }`}
                    >
                      {/* Column 1: Nhánh */}
                      <div>
                        <p className="text-sm font-bold leading-snug text-[#12262B]">
                          {displayLabel}
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-[#5B767E] tabular-nums">
                          {isSkipped
                            ? 'Đã bỏ qua'
                            : isCompleted
                              ? `Hoàn tất · ${answeredCount} câu`
                              : `${answeredCount}/${totalCount} câu`}
                          {branchSavedCount > 0 ? ` · ${branchSavedCount} ý đã lưu` : ''}
                        </p>
                      </div>

                      {/* Column 2: Câu hỏi gợi mở */}
                      <div className="text-sm leading-relaxed text-[#233E45]">
                        {branch.title}
                      </div>

                      {/* Actions */}
                      <div className="flex flex-wrap items-center gap-2 md:justify-end">
                        <button
                          type="button"
                          disabled={loadingQuestion}
                          onClick={() => void handleEnterBranch(branch.id)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1C5D73] px-3.5 text-xs font-semibold text-white hover:bg-[#144B5E] disabled:opacity-50"
                        >
                          {loadingQuestion && session.activeBranchId === branch.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <ArrowRight className="h-3.5 w-3.5" />
                          )}
                          {answeredCount > 0
                            ? 'Tiếp tục'
                            : isSkipped
                              ? 'Mở lại'
                              : 'Khám phá'}
                        </button>

                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => void handleToggleSkipBranch(branch.id)}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#DCEBED] bg-white px-2.5 text-xs font-medium text-[#5B767E] hover:bg-[#F5FAFA]"
                            title={isSkipped ? 'Khôi phục nhánh' : 'Bỏ qua nhánh này'}
                          >
                            <SkipForward className="h-3.5 w-3.5" />
                            {isSkipped ? 'Khôi phục' : 'Bỏ qua'}
                          </button>
                        )}

                        {answeredCount > 0 && !readOnly && (
                          <button
                            type="button"
                            disabled={exportingId === branch.id}
                            onClick={() => void handleExportBranchToArgumentMap(branch)}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#B4DCC4] bg-white px-2.5 text-xs font-semibold text-[#1F5E3B] hover:bg-[#E9F6EE] disabled:opacity-50"
                          >
                            {exportingId === branch.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Layers className="h-3.5 w-3.5" />
                            )}
                            Bản đồ
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* STAGE 3, 4, 5 & 6: ADAPTIVE QUESTION + CONCISE FEEDBACK + SUPPORT */}
      {/* ================================================================= */}
      {session.currentPhase === 3 && activeBranch && (
        <div className="flex flex-col gap-5">
          {/* Active Branch Bar + Quick Switcher */}
          <section className="rounded-2xl border border-[#B7D4DB] bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  void persistSession({
                    ...session,
                    currentPhase: 2,
                  })
                }
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#DCEBED] bg-[#F7FBFB] px-3 text-xs font-semibold text-[#1C5D73] hover:bg-[#EAF4F7]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Danh sách nhánh
              </button>

              <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#5B767E]">
                <span className="font-semibold text-[#144B5E]">
                  {PRACTICE_DIRECTION_META[activeBranch.direction].label}
                </span>
                <span>·</span>
                <span className="font-mono tabular-nums">
                  {activeBranch.questions.filter((q) => Boolean(q.analysis)).length}/
                  {activeBranch.targetQuestionCount} câu chính
                </span>
                <span>·</span>
                <span>
                  Hỗ trợ hiện tại:{' '}
                  <strong className="text-[#1C5D73]">
                    {SUPPORT_LEVEL_META[currentSupportLevel].shortLabel} (
                    {SUPPORT_LEVEL_META[currentSupportLevel].title})
                  </strong>
                </span>
              </div>
            </div>

            <h2 className="font-display mt-3 text-lg font-bold text-[#12262B]">
              {activeBranch.title}
            </h2>
            <p className="mt-1 text-xs text-[#4A6870]">{activeBranch.guidingHint}</p>

            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#E8F1F3] pt-3">
              <span className="mr-1 text-[11px] font-semibold text-[#5B767E]">Chuyển nhánh:</span>
              {session.branches.map((b) => {
                const isCurrent = b.id === activeBranch.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    disabled={loadingQuestion || analyzingAnswer}
                    onClick={() => {
                      if (!isCurrent) void handleEnterBranch(b.id);
                    }}
                    className={`min-h-[34px] rounded-lg border px-2.5 text-xs font-medium transition ${
                      isCurrent
                        ? 'border-[#1C5D73] bg-[#1C5D73] text-white'
                        : b.status === 'completed'
                          ? 'border-[#B4DCC4] bg-[#E9F6EE] text-[#1F5E3B] hover:bg-[#D9F0E3]'
                          : b.status === 'skipped'
                            ? 'border-[#E4EFF1] bg-[#F8FAFA] text-[#7E9BA3] line-through'
                            : 'border-[#DCEBED] bg-white text-[#233E45] hover:border-[#A5CBD6]'
                    }`}
                  >
                    {PRACTICE_DIRECTION_META[b.direction].label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 30s Idle Approved KnowledgeCard Banner */}
          {idleBannerRec && idleCardToOpen && (
            <div className="flex flex-col gap-3 rounded-xl border border-[#A5CBD6] bg-[#EAF4F7] p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <BookOpenCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#1C5D73]" />
                <div className="text-xs leading-relaxed text-[#144B5E]">
                  <p className="font-bold">
                    Gợi ý thẻ kiến thức ({idleCardToOpen.skillCode}: {idleCardToOpen.title})
                  </p>
                  <p className="mt-0.5 text-[#233E45]">{idleBannerRec.reason}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveRecommendation(idleBannerRec);
                    setActiveKnowledgeCard(idleCardToOpen);
                  }}
                  className="min-h-[38px] rounded-lg bg-[#1C5D73] px-3 text-xs font-semibold text-white hover:bg-[#144B5E]"
                >
                  Mở thẻ
                </button>
                <button
                  type="button"
                  onClick={() => setIdleBannerRec(null)}
                  className="min-h-[38px] rounded-lg border border-[#B7D4DB] bg-white px-2.5 text-xs font-medium text-[#4A6870]"
                >
                  Ẩn
                </button>
              </div>
            </div>
          )}

          {loadingQuestion && (
            <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-[#B7D4DB] bg-white p-8 text-sm text-[#1C5D73]">
              <Loader2 className="h-5 w-5 animate-spin" />
              Đang tạo câu hỏi...
            </div>
          )}

          {/* =============================================================== */}
          {/* STAGE 4 CONCISE FEEDBACK + STRATEGY + SAVE IDEA CTA             */}
          {/* =============================================================== */}
          {!loadingQuestion &&
            latestAnalyzedQuestion?.analysis &&
            (holdAnalysisBeforeNext ||
              (activeBranch.status === 'completed' &&
                !editingQuestionId &&
                !isViewingPendingNextQuestion)) && (
              <section className="rounded-2xl border border-[#B4DCC4] bg-white p-4 shadow-sm sm:p-5">
                {(() => {
                  const a = latestAnalyzedQuestion.analysis!;
                  const concise = a.conciseFeedback;
                  const strategy = a.strategyDecision;
                  const highlightStrength = concise?.highlightStrength ?? (a.strengths || null);
                  const keyImprovement =
                    concise !== undefined ? concise.keyImprovement : a.oneFocusImprovement;
                  const nextTaskPrompt = concise?.nextTaskPrompt ?? null;
                  const ideaReadyToSave = Boolean(
                    concise?.ideaReadyToSave ?? a.ideaReadyToSave
                  );
                  const isAlreadySaved = savedIdeas.some(
                    (it) => it.questionId === latestAnalyzedQuestion.id
                  );

                  return (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4EFF1] pb-3">
                        <div>
                          <p className="text-xs font-bold text-[#1F5E3B]">
                            Phản hồi nhanh
                          </p>
                          <h3 className="font-display mt-0.5 text-base font-bold text-[#12262B]">
                            {latestAnalyzedQuestion.prompt}
                          </h3>
                        </div>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => {
                              setHoldAnalysisBeforeNext(false);
                              setEditingQuestionId(latestAnalyzedQuestion.id);
                            }}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#B7D4DB] bg-white px-3 text-xs font-semibold text-[#1C5D73] hover:bg-[#EEF5F4]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Sửa ý
                          </button>
                        )}
                      </div>

                      <div className="mt-3 rounded-xl border border-[#E4EFF1] bg-[#F7FBFB] px-3.5 py-2.5 text-xs text-[#233E45]">
                        <span className="font-semibold text-[#144B5E]">Câu trả lời:</span>{' '}
                        {summarizeQuestionAnswer(latestAnalyzedQuestion)}
                      </div>

                      {/* Concise Feedback Display (Max 1 Strength, Max 1 Improvement ONLY if needed, Max 1 Next Prompt ONLY if needed) */}
                      <div className="mt-4 space-y-2.5">
                        {highlightStrength && (
                          <div className="rounded-xl border border-[#B4DCC4] bg-[#EFF8F2] p-3.5">
                            <p className="text-xs font-bold text-[#1F5E3B]">Điểm tốt</p>
                            <p className="mt-1 text-sm leading-relaxed text-[#18462C]">
                              {highlightStrength}
                            </p>
                          </div>
                        )}

                        {keyImprovement && (
                          <div className="rounded-xl border border-[#E9CFA1] bg-[#FEF9EE] p-3.5">
                            <p className="text-xs font-bold text-[#9A6324]">
                              Điểm nên bổ sung
                            </p>
                            <p className="mt-1 text-sm leading-relaxed text-[#573A12]">
                              {keyImprovement}
                            </p>
                          </div>
                        )}

                        {!keyImprovement && ideaReadyToSave && (
                          <div className="rounded-xl border border-[#B4DCC4] bg-[#F4FBF6] p-3.5">
                            <p className="text-sm font-semibold text-[#1F5E3B]">
                              Ý tưởng đã vững! Em có thể lưu vào Kho ý tưởng hoặc chuyển nhánh.
                            </p>
                          </div>
                        )}

                        {nextTaskPrompt && (
                          <div className="rounded-xl border border-[#B7D4DB] bg-[#EAF4F7] p-3.5">
                            <p className="text-xs font-bold text-[#144B5E]">
                              Gợi ý bước tiếp theo
                            </p>
                            <p className="mt-1 text-sm leading-relaxed text-[#12262B]">
                              {nextTaskPrompt}
                            </p>
                          </div>
                        )}

                        {/* Missing Foundational Knowledge + Direct Approved Card Trigger */}
                        {a.missingFoundations && a.missingFoundations.length > 0 && (
                          <div className="flex flex-col gap-2 rounded-xl border border-[#DCEBED] bg-[#F7FBFB] p-3.5 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <p className="text-xs font-bold text-[#144B5E]">
                                Kiến thức nên xem thêm
                              </p>
                              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-[#3D5B63]">
                                {a.missingFoundations.map((f, idx) => (
                                  <li key={idx}>{f}</li>
                                ))}
                              </ul>
                            </div>
                            {approvedKnowledgeCards.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  void triggerKnowledgeHelp('manual', a.missingFoundations[0])
                                }
                                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-[#1C5D73] bg-white px-3 text-xs font-semibold text-[#1C5D73] hover:bg-[#EAF4F7]"
                              >
                                <BookOpenCheck className="h-3.5 w-3.5" />
                                Xem thẻ kiến thức
                              </button>
                            )}
                          </div>
                        )}

                        {/* Stage 5 Escape Hatch when clarification loop hits MAX_CLARIFICATION_TURNS (2) */}
                        {strategy?.stuckEscapeTriggered && (
                          <div className="rounded-xl border border-[#E9CFA1] bg-[#FEF6E8] p-3.5">
                            <p className="text-xs font-bold text-[#9A6324]">
                              Đã làm rõ {MAX_CLARIFICATION_TURNS} lượt — Chuyển hướng để không bị bí
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-[#573A12]">
                              Em có thể mở thẻ kiến thức hoặc chuyển sang nhánh khác.
                            </p>
                            <div className="mt-2.5 flex flex-wrap gap-2">
                              {approvedKnowledgeCards.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => void triggerKnowledgeHelp('manual')}
                                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1C5D73] px-3.5 text-xs font-semibold text-white hover:bg-[#144B5E]"
                                >
                                  <BookOpenCheck className="h-3.5 w-3.5" />
                                  Xem thẻ kiến thức
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  void persistSession({ ...session, currentPhase: 2 })
                                }
                                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#9A6324] bg-white px-3.5 text-xs font-semibold text-[#7A4C17] hover:bg-[#FDF0D5]"
                              >
                                <Compass className="h-3.5 w-3.5" />
                                Đổi nhánh
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Expandable Full 6-Dimension Analysis */}
                      <div className="mt-4 border-t border-[#E8F1F3] pt-3">
                        <button
                          type="button"
                          onClick={() => setShowDetailedRubric((v) => !v)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1C5D73] hover:text-[#144B5E]"
                        >
                          {showDetailedRubric ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                          {showDetailedRubric
                            ? 'Ẩn chi tiết 6 tiêu chí'
                            : 'Xem chi tiết 6 tiêu chí'}
                        </button>

                        {showDetailedRubric && (
                          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {(
                              [
                                ['1. Bám sát vấn đề', a.relevance],
                                ['2. Độ rõ ràng', a.clarity],
                                ['3. Chiều sâu', a.depth],
                                ['4. Tính logic', a.logic],
                                ['5. Mức độ đầy đủ', a.completeness],
                              ] as const
                            ).map(([label, dim]) => (
                              <div
                                key={label}
                                className="rounded-xl border border-[#DCEBED] bg-[#FBFDFE] p-3"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-bold text-[#12262B]">
                                    {label}
                                  </span>
                                  <DimensionLevelBadge level={dim.level} />
                                </div>
                                <p className="mt-1.5 text-xs leading-relaxed text-[#3D5B63]">
                                  {dim.comment}
                                </p>
                              </div>
                            ))}

                            <div className="rounded-xl border border-[#E9CFA1] bg-[#FEF9EE] p-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-[#7A4C17]">
                                  6. Nội dung thiếu cơ sở
                                </span>
                                <span className="font-mono text-[11px] font-semibold text-[#9A6324] tabular-nums">
                                  {a.unsupportedGaps.length} điểm
                                </span>
                              </div>
                              {a.unsupportedGaps.length === 0 ? (
                                <p className="mt-1.5 text-xs text-[#1F5E3B]">
                                  Chưa phát hiện khẳng định thiếu cơ sở rõ rệt.
                                </p>
                              ) : (
                                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-[#573A12]">
                                  {a.unsupportedGaps.map((gap, i) => (
                                    <li key={i}>{gap}</li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Stage 4 -> Stage 6 / Next Turn Actions */}
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E4EFF1] pt-4">
                        <div className="flex flex-wrap items-center gap-2">
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() => void handleSaveVerbatimIdea(latestAnalyzedQuestion)}
                              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#1F5E3B] bg-[#E9F6EE] px-4 text-xs font-semibold text-[#1F5E3B] hover:bg-[#D9F0E3]"
                            >
                              <BookmarkCheck className="h-4 w-4" />
                              {isAlreadySaved ? 'Cập nhật ý đã lưu' : 'Lưu nguyên văn'}
                            </button>
                          )}
                          {strategy?.recommendedAction === 'clarify_with_escalation' &&
                            !readOnly && (
                              <button
                                type="button"
                                onClick={() => {
                                  setHoldAnalysisBeforeNext(false);
                                  setEditingQuestionId(latestAnalyzedQuestion.id);
                                }}
                                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#E9CFA1] bg-[#FEF9EE] px-3.5 text-xs font-semibold text-[#9A6324] hover:bg-[#FDF0D5]"
                              >
                                <Lightbulb className="h-4 w-4" />
                                Sửa lại ({SUPPORT_LEVEL_META[strategy.nextSupportLevel].shortLabel})
                              </button>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {isViewingPendingNextQuestion ? (
                            <button
                              type="button"
                              onClick={() => setHoldAnalysisBeforeNext(false)}
                              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1C5D73] px-5 text-sm font-semibold text-white hover:bg-[#144B5E]"
                            >
                              Câu tiếp theo
                              <ArrowRight className="h-4 w-4" />
                            </button>
                          ) : (
                            <>
                              {!readOnly && (
                                <button
                                  type="button"
                                  disabled={loadingQuestion || !isOnline}
                                  onClick={() => void handleAskOneMoreQuestion()}
                                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#B7D4DB] bg-white px-3.5 text-xs font-semibold text-[#1C5D73] hover:bg-[#EEF5F4] disabled:opacity-50"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  Hỏi thêm 1 câu
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  void persistSession({
                                    ...session,
                                    currentPhase: 2,
                                  })
                                }
                                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1F5E3B] px-5 text-sm font-semibold text-white hover:bg-[#174A2E]"
                              >
                                Đổi nhánh
                                <ArrowRight className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </>
                  );
                })()}
              </section>
            )}

          {/* =============================================================== */}
          {/* STAGE 3 & 5: SINGLE FOCUSED QUESTION + 4-LEVEL SUPPORT LADDER   */}
          {/* =============================================================== */}
          {!loadingQuestion &&
            currentActiveQuestion &&
            !currentActiveQuestion.skipped &&
            (!holdAnalysisBeforeNext || editingQuestionId === currentActiveQuestion.id) &&
            (!currentActiveQuestion.analysis || editingQuestionId === currentActiveQuestion.id) && (
              <section className="rounded-2xl border border-[#1C5D73] bg-white p-4 shadow-sm sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B767E]">
                  <span>
                    <strong className="text-[#144B5E]">
                      {QUESTION_TYPE_LABELS[currentActiveQuestion.questionType]}
                    </strong>{' '}
                    · {QUESTION_FORMAT_LABELS[currentActiveQuestion.format]}
                    {currentClarificationTurns > 0
                      ? ` · Làm rõ lần ${currentClarificationTurns}/${MAX_CLARIFICATION_TURNS}`
                      : ''}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {!readOnly && (
                      <button
                        type="button"
                        disabled={loadingSupport || !isOnline}
                        onClick={() => void handleRequestProgressiveSupport()}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#E9CFA1] bg-[#FEF9EE] px-2.5 text-xs font-semibold text-[#9A6324] hover:bg-[#FDF0D5] disabled:opacity-50"
                      >
                        {loadingSupport ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <HelpCircle className="h-3.5 w-3.5" />
                        )}
                        {currentSupportLevel < 4
                          ? `Gợi ý thêm (${SUPPORT_LEVEL_META[escalateSupportLevel(currentSupportLevel)].shortLabel})`
                          : 'Xem ví dụ Mức 4'}
                      </button>
                    )}
                    {approvedKnowledgeCards.length > 0 && (
                      <button
                        type="button"
                        disabled={loadingKnowledgeRec}
                        onClick={() => void triggerKnowledgeHelp('manual')}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#B7D4DB] bg-[#F5FAFA] px-2.5 text-xs font-semibold text-[#1C5D73] hover:bg-[#EAF4F7]"
                      >
                        {loadingKnowledgeRec ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <BookOpenCheck className="h-3.5 w-3.5" />
                        )}
                        Thẻ kiến thức
                      </button>
                    )}
                  </div>
                </div>

                {/* Stage 5 Visual 4-Level Adaptive Support Ladder */}
                <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl bg-[#F4F9FA] p-1.5 sm:grid-cols-4">
                  {([1, 2, 3, 4] as const).map((lvl) => {
                    const meta = SUPPORT_LEVEL_META[lvl];
                    const isCurrent = currentSupportLevel === lvl;
                    const isUnlocked = lvl <= currentSupportLevel;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        disabled={loadingSupport || readOnly || !isOnline}
                        onClick={() => void handleRequestProgressiveSupport(lvl)}
                        className={`flex flex-col items-start rounded-lg px-2.5 py-1.5 text-left transition ${
                          isCurrent
                            ? 'bg-white text-[#144B5E] shadow-xs ring-1 ring-[#1C5D73]/30'
                            : isUnlocked
                              ? 'text-[#1F5E3B] hover:bg-white/70'
                              : 'text-[#6A848C] hover:bg-white/70'
                        }`}
                      >
                        <span className="font-mono text-[11px] font-bold">
                          {meta.shortLabel}
                        </span>
                        <span className="truncate text-[11px] font-medium">{meta.title}</span>
                      </button>
                    );
                  })}
                </div>

                <h3 className="font-display mt-3 text-lg font-bold leading-snug text-[#12262B]">
                  {currentActiveQuestion.prompt}
                </h3>

                {/* Displayed Progressive Support Steps (Mức 1 -> Mức 4) */}
                {currentActiveQuestion.supportHistory &&
                  currentActiveQuestion.supportHistory.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {currentActiveQuestion.supportHistory.slice(-2).map((step, idx) => (
                        <div
                          key={`${step.level}-${idx}`}
                          className="rounded-xl border border-[#E9CFA1] bg-[#FEF9EE] p-3.5 text-xs leading-relaxed text-[#573A12]"
                        >
                          <p className="flex items-center gap-1.5 font-bold text-[#9A6324]">
                            <Lightbulb className="h-3.5 w-3.5 shrink-0" />
                            {SUPPORT_LEVEL_META[step.level].shortLabel} ·{' '}
                            {SUPPORT_LEVEL_META[step.level].title}
                          </p>
                          <p className="mt-1 text-sm text-[#422B0D]">{step.content}</p>

                          {/* Mức 3: Guided Choice Directions */}
                          {step.choices && step.choices.length > 0 && (
                            <div className="mt-2 space-y-1.5">
                              <p className="text-[11px] font-semibold text-[#7A4C17]">
                                Chạm 1 hướng để ghi chú nhanh:
                              </p>
                              <div className="flex flex-wrap gap-1.5">
                                {step.choices.map((ch, cIdx) => (
                                  <button
                                    key={cIdx}
                                    type="button"
                                    disabled={
                                      currentActiveQuestion.format !== 'short_answer' || readOnly
                                    }
                                    onClick={() => {
                                      if (currentActiveQuestion.format !== 'short_answer') return;
                                      setShortAnswerDraft((prev) =>
                                        prev.trim()
                                          ? `${prev.trim()}\n- Hướng em chọn: ${ch} — `
                                          : `Theo hướng "${ch}", em nhận thấy `
                                      );
                                    }}
                                    className="rounded-lg border border-[#E9CFA1] bg-white px-2.5 py-1.5 text-left text-xs font-medium text-[#573A12] hover:bg-[#FDF0D5] disabled:cursor-default"
                                  >
                                    {ch}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Mức 4: Short Illustrative Example */}
                          {step.exampleSnippet && (
                            <div className="mt-2 rounded-lg border border-[#E9CFA1]/80 bg-white/90 px-3 py-2 text-xs text-[#422B0D]">
                              <span className="font-bold text-[#9A6324]">
                                Ví dụ ngắn:
                              </span>{' '}
                              {step.exampleSnippet}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                {/* FORMAT 1: SHORT ANSWER */}
                {currentActiveQuestion.format === 'short_answer' && (
                  <div className="mt-4">
                    <textarea
                      rows={4}
                      disabled={readOnly || analyzingAnswer}
                      value={shortAnswerDraft}
                      onChange={(e) => setShortAnswerDraft(e.target.value)}
                      placeholder="Viết suy nghĩ, lí lẽ hoặc ví dụ của em..."
                      className="w-full rounded-xl border border-[#B7D4DB] bg-[#FBFDFE] px-3.5 py-3 text-sm leading-relaxed text-[#12262B] placeholder:text-[#7E9BA3] focus:border-[#1C5D73] focus:bg-white focus:outline-none"
                    />
                  </div>
                )}

                {/* FORMAT 2 & 3: SINGLE / MULTI CHOICE */}
                {(currentActiveQuestion.format === 'single_choice' ||
                  currentActiveQuestion.format === 'multi_choice') && (
                  <div className="mt-4 space-y-2">
                    <p className="text-xs text-[#5B767E]">
                      {currentActiveQuestion.format === 'single_choice'
                        ? 'Chọn 1 phương án phù hợp nhất:'
                        : 'Chọn tất cả các phương án phù hợp:'}
                    </p>
                    {(currentActiveQuestion.options || []).map((opt) => {
                      const isSelected = selectedChoices.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={readOnly || analyzingAnswer}
                          onClick={() => {
                            if (currentActiveQuestion.format === 'single_choice') {
                              setSelectedChoices([opt.id]);
                            } else {
                              setSelectedChoices((prev) =>
                                prev.includes(opt.id)
                                  ? prev.filter((id) => id !== opt.id)
                                  : [...prev, opt.id]
                              );
                            }
                          }}
                          className={`flex min-h-[46px] w-full items-start gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
                            isSelected
                              ? 'border-[#1C5D73] bg-[#EAF4F7] text-[#12262B]'
                              : 'border-[#DCEBED] bg-[#FBFDFE] text-[#233E45] hover:border-[#A5CBD6]'
                          }`}
                        >
                          <span
                            className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center border text-xs font-bold ${
                              currentActiveQuestion.format === 'single_choice'
                                ? 'rounded-full'
                                : 'rounded-md'
                            } ${
                              isSelected
                                ? 'border-[#1C5D73] bg-[#1C5D73] text-white'
                                : 'border-[#A5CBD6] bg-white text-[#4A6870]'
                            }`}
                          >
                            {isSelected ? <Check className="h-3.5 w-3.5" /> : opt.id}
                          </span>
                          <span className="flex-1 leading-snug">{opt.text}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* FORMAT 4: MATCHING */}
                {currentActiveQuestion.format === 'matching' &&
                  currentActiveQuestion.matchingPairs && (
                    <div className="mt-4">
                      <p className="text-xs text-[#5B767E]">
                        Chạm một mục ở cột trái rồi chạm mục tương ứng ở cột phải để nối cặp.
                      </p>
                      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div className="space-y-2">
                          <p className="text-[11px] font-bold text-[#1C5D73]">Cột A (Vế đầu)</p>
                          {currentActiveQuestion.matchingPairs.map((pair, idx) => {
                            const isActiveLeft = activeMatchLeftId === pair.id;
                            const pairedRightId = matchedPairsDraft[pair.id];
                            const pairedRightObj = currentActiveQuestion.matchingPairs?.find(
                              (p) => p.id === pairedRightId
                            );
                            return (
                              <button
                                key={pair.id}
                                type="button"
                                disabled={readOnly || analyzingAnswer}
                                onClick={() =>
                                  setActiveMatchLeftId((cur) =>
                                    cur === pair.id ? null : pair.id
                                  )
                                }
                                className={`flex min-h-[48px] w-full flex-col items-start rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
                                  isActiveLeft
                                    ? 'border-[#1C5D73] bg-[#EAF4F7] ring-2 ring-[#1C5D73]/25'
                                    : pairedRightObj
                                      ? 'border-[#B4DCC4] bg-[#EFF8F2]'
                                      : 'border-[#DCEBED] bg-white hover:border-[#A5CBD6]'
                                }`}
                              >
                                <span className="font-medium text-[#12262B]">
                                  <span className="mr-1.5 font-mono text-xs font-bold text-[#1C5D73]">
                                    {idx + 1}.
                                  </span>
                                  {pair.left}
                                </span>
                                {pairedRightObj && (
                                  <span className="mt-1 flex items-center gap-1 text-xs text-[#1F5E3B]">
                                    <Link2 className="h-3 w-3 shrink-0" />
                                    Đã nối với: {pairedRightObj.right}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>

                        <div className="space-y-2">
                          <p className="text-[11px] font-bold text-[#1C5D73]">
                            Cột B (Vế tương ứng)
                          </p>
                          {matchingRightShuffled.map((pair) => {
                            const usedByLeftId = Object.entries(matchedPairsDraft).find(
                              ([, rId]) => rId === pair.id
                            )?.[0];
                            const leftIdx = usedByLeftId
                              ? (currentActiveQuestion.matchingPairs?.findIndex(
                                  (p) => p.id === usedByLeftId
                                ) ?? -1)
                              : -1;
                            return (
                              <button
                                key={pair.id}
                                type="button"
                                disabled={readOnly || analyzingAnswer || !activeMatchLeftId}
                                onClick={() => {
                                  if (!activeMatchLeftId) return;
                                  setMatchedPairsDraft((prev) => {
                                    const cleaned: Record<string, string> = {};
                                    for (const [k, v] of Object.entries(prev)) {
                                      if (v !== pair.id) cleaned[k] = v;
                                    }
                                    cleaned[activeMatchLeftId] = pair.id;
                                    return cleaned;
                                  });
                                  setActiveMatchLeftId(null);
                                }}
                                className={`flex min-h-[48px] w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
                                  activeMatchLeftId
                                    ? 'border-[#1C5D73]/60 bg-[#F7FBFB] hover:bg-[#EAF4F7]'
                                    : usedByLeftId
                                      ? 'border-[#B4DCC4] bg-[#EFF8F2]'
                                      : 'border-[#DCEBED] bg-white opacity-90'
                                }`}
                              >
                                <span className="text-[#12262B]">{pair.right}</span>
                                {leftIdx >= 0 && (
                                  <span className="shrink-0 rounded-md bg-[#1F5E3B] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                                    Cặp {leftIdx + 1}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      {Object.keys(matchedPairsDraft).length > 0 && (
                        <button
                          type="button"
                          onClick={() => setMatchedPairsDraft({})}
                          className="mt-2 text-xs font-medium text-[#5B767E] underline hover:text-[#12262B]"
                        >
                          Đặt lại tất cả các cặp nối
                        </button>
                      )}
                    </div>
                  )}

                {/* FORMAT 5: DRAG ORDER */}
                {currentActiveQuestion.format === 'drag_order' &&
                  currentActiveQuestion.orderItems && (
                    <div className="mt-4">
                      <p className="text-xs text-[#5B767E]">
                        Kéo thả hoặc bấm mũi tên lên/xuống để sắp xếp trình tự lập luận hợp lí nhất:
                      </p>
                      <div className="mt-3 space-y-2">
                        {orderedIdsDraft.map((itemId, idx) => {
                          const item = currentActiveQuestion.orderItems?.find(
                            (it) => it.id === itemId
                          );
                          if (!item) return null;
                          return (
                            <div
                              key={item.id}
                              draggable={!readOnly && !analyzingAnswer}
                              onDragStart={() => setDraggedItemId(item.id)}
                              onDragOver={(e) => e.preventDefault()}
                              onDrop={() => handleDropOrderItem(item.id)}
                              className={`flex min-h-[50px] items-center gap-2.5 rounded-xl border bg-white px-3 py-2.5 transition ${
                                draggedItemId === item.id
                                  ? 'border-[#1C5D73] bg-[#EAF4F7] opacity-75'
                                  : 'border-[#C8DFE5] hover:border-[#1C5D73]'
                              }`}
                            >
                              <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-[#7E9BA3]" />
                              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#EAF4F7] font-mono text-xs font-bold text-[#144B5E] tabular-nums">
                                {idx + 1}
                              </span>
                              <span className="flex-1 text-sm text-[#12262B]">{item.text}</span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  aria-label="Di chuyển lên"
                                  disabled={idx === 0 || readOnly || analyzingAnswer}
                                  onClick={() => moveOrderItem(idx, -1)}
                                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DCEBED] bg-[#F7FBFB] text-[#1C5D73] hover:bg-[#EAF4F7] disabled:opacity-35"
                                >
                                  <ArrowUp className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  aria-label="Di chuyển xuống"
                                  disabled={
                                    idx === orderedIdsDraft.length - 1 ||
                                    readOnly ||
                                    analyzingAnswer
                                  }
                                  onClick={() => moveOrderItem(idx, 1)}
                                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DCEBED] bg-[#F7FBFB] text-[#1C5D73] hover:bg-[#EAF4F7] disabled:opacity-35"
                                >
                                  <ArrowDown className="h-4 w-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                {/* FORMAT 6: ERROR SPOTTING */}
                {currentActiveQuestion.format === 'error_spotting' &&
                  currentActiveQuestion.errorSegments && (
                    <div className="mt-4 space-y-2.5">
                      <p className="text-xs text-[#5B767E]">
                        Chạm vào nhận định có lỗi lập luận / thiếu cơ sở / lệch trọng tâm:
                      </p>
                      <div className="space-y-2">
                        {currentActiveQuestion.errorSegments.map((seg, idx) => {
                          const isChosen = selectedErrorIdDraft === seg.id;
                          return (
                            <button
                              key={seg.id}
                              type="button"
                              disabled={readOnly || analyzingAnswer}
                              onClick={() => setSelectedErrorIdDraft(seg.id)}
                              className={`flex min-h-[46px] w-full items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
                                isChosen
                                  ? 'border-[#9A6324] bg-[#FEF6E8] text-[#573A12]'
                                  : 'border-[#DCEBED] bg-[#FBFDFE] text-[#233E45] hover:border-[#A5CBD6]'
                              }`}
                            >
                              <span
                                className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-xs font-bold ${
                                  isChosen
                                    ? 'bg-[#9A6324] text-white'
                                    : 'bg-[#EAF4F7] text-[#144B5E]'
                                }`}
                              >
                                {idx + 1}
                              </span>
                              <span className="flex-1 leading-snug">{seg.text}</span>
                            </button>
                          );
                        })}
                      </div>
                      <textarea
                        rows={2}
                        disabled={readOnly || analyzingAnswer}
                        value={shortAnswerDraft}
                        onChange={(e) => setShortAnswerDraft(e.target.value)}
                        placeholder="Giải thích ngắn vì sao nhận định em chọn bị lỗi (không bắt buộc)..."
                        className="w-full rounded-xl border border-[#B7D4DB] bg-[#FBFDFE] px-3.5 py-2 text-sm text-[#12262B] placeholder:text-[#7E9BA3] focus:border-[#1C5D73] focus:bg-white focus:outline-none"
                      />
                    </div>
                  )}

                {/* Bottom Action Row: Skip Question, Save Verbatim Offline/Directly, Submit & Analyze */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E8F1F3] pt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {!readOnly && editingQuestionId !== currentActiveQuestion.id && (
                      <button
                        type="button"
                        disabled={analyzingAnswer || loadingQuestion}
                        onClick={() => void handleSkipCurrentQuestion()}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DCEBED] bg-white px-3 text-xs font-semibold text-[#5B767E] hover:bg-[#F5FAFA]"
                      >
                        <SkipForward className="h-3.5 w-3.5" />
                        Bỏ qua câu này
                      </button>
                    )}
                    {!readOnly &&
                      currentActiveQuestion.format === 'short_answer' &&
                      shortAnswerDraft.trim().length >= 5 && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleSaveVerbatimIdea(currentActiveQuestion, shortAnswerDraft)
                          }
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#B4DCC4] bg-[#EFF8F2] px-3 text-xs font-semibold text-[#1F5E3B] hover:bg-[#DFEFE4]"
                        >
                          <Save className="h-3.5 w-3.5" />
                          Lưu nguyên văn ngay
                        </button>
                      )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {editingQuestionId === currentActiveQuestion.id && (
                      <button
                        type="button"
                        onClick={() => setEditingQuestionId(null)}
                        className="min-h-[42px] rounded-xl border border-[#DCEBED] bg-white px-4 text-xs font-semibold text-[#4A6870]"
                      >
                        Hủy sửa
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={readOnly || analyzingAnswer || !isOnline}
                      onClick={() => void handleSubmitCurrentAnswer()}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1C5D73] px-5 text-sm font-semibold text-white transition hover:bg-[#144B5E] disabled:opacity-60"
                    >
                      {analyzingAnswer ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Đang phân tích...
                        </>
                      ) : (
                        <>
                          <Send className="h-4 w-4" />
                          {editingQuestionId === currentActiveQuestion.id
                            ? 'Lưu & Phân tích lại'
                            : 'Gửi câu trả lời'}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </section>
            )}

          {/* PREVIOUS ANSWERED TURNS IN THIS BRANCH */}
          {activeBranch.questions.some((q) => Boolean(q.analysis) || q.skipped) && (
            <section className="rounded-2xl border border-[#DCEBED] bg-white p-4 shadow-sm">
              <h3 className="text-xs font-bold text-[#4A6870]">
                Câu đã làm ({activeBranch.questions.filter((q) => Boolean(q.analysis) || q.skipped).length})
              </h3>
              <div className="mt-3 space-y-2.5">
                {activeBranch.questions
                  .filter((q) => Boolean(q.analysis) || q.skipped)
                  .map((q, idx) => {
                    const isOpen = Boolean(expandedHistoryIds[q.id]);
                    const isSaved = savedIdeas.some((it) => it.questionId === q.id);
                    return (
                      <div
                        key={q.id}
                        className="rounded-xl border border-[#E4EFF1] bg-[#F9FCFC]"
                      >
                        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedHistoryIds((prev) => ({
                                ...prev,
                                [q.id]: !prev[q.id],
                              }))
                            }
                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                          >
                            <span className="font-mono text-xs font-bold text-[#1C5D73] tabular-nums">
                              #{idx + 1}
                            </span>
                            <span className="truncate text-sm font-medium text-[#12262B]">
                              {q.prompt}
                            </span>
                            {q.skipped && (
                              <span className="shrink-0 text-xs text-[#7E9BA3]">· Đã bỏ qua</span>
                            )}
                            {isSaved && (
                              <span className="shrink-0 text-xs font-semibold text-[#1F5E3B]">
                                · Đã lưu
                              </span>
                            )}
                            {isOpen ? (
                              <ChevronUp className="h-4 w-4 shrink-0 text-[#5B767E]" />
                            ) : (
                              <ChevronDown className="h-4 w-4 shrink-0 text-[#5B767E]" />
                            )}
                          </button>

                          {!readOnly && editingQuestionId !== q.id && !q.skipped && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleSaveVerbatimIdea(q)}
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#B4DCC4] bg-[#E9F6EE] px-2.5 text-xs font-semibold text-[#1F5E3B] hover:bg-[#D9F0E3]"
                              >
                                <BookmarkCheck className="h-3 w-3" />
                                {isSaved ? 'Cập nhật ý' : 'Lưu ý'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setHoldAnalysisBeforeNext(false);
                                  setEditingQuestionId(q.id);
                                }}
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#B7D4DB] bg-white px-2.5 text-xs font-semibold text-[#1C5D73] hover:bg-[#EAF4F7]"
                              >
                                <Edit3 className="h-3 w-3" />
                                Sửa ý
                              </button>
                            </div>
                          )}
                        </div>

                        {isOpen && q.analysis && (
                          <div className="space-y-2 border-t border-[#E4EFF1] px-3.5 py-3 text-xs text-[#233E45]">
                            <p>
                              <span className="font-semibold text-[#144B5E]">Trả lời:</span>{' '}
                              {summarizeQuestionAnswer(q)}
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <span>Bám sát:</span>
                              <DimensionLevelBadge level={q.analysis.relevance.level} />
                              <span>Rõ ràng:</span>
                              <DimensionLevelBadge level={q.analysis.clarity.level} />
                              <span>Chiều sâu:</span>
                              <DimensionLevelBadge level={q.analysis.depth.level} />
                              <span>Logic:</span>
                              <DimensionLevelBadge level={q.analysis.logic.level} />
                              <span>Đầy đủ:</span>
                              <DimensionLevelBadge level={q.analysis.completeness.level} />
                            </div>
                            {q.analysis.strengths && (
                              <p>
                                <span className="font-semibold text-[#1F5E3B]">Ưu điểm:</span>{' '}
                                {q.analysis.strengths}
                              </p>
                            )}
                            {q.analysis.oneFocusImprovement && (
                              <p>
                                <span className="font-semibold text-[#144B5E]">
                                  Cần bổ sung:
                                </span>{' '}
                                {q.analysis.oneFocusImprovement}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Zero-Data-Loss Approved Knowledge Card Modal */}
      <KnowledgeCardModal
        card={activeKnowledgeCard}
        recommendation={activeRecommendation}
        returnLabel="Quay lại câu hỏi"
        onClose={() => {
          setActiveKnowledgeCard(null);
          setActiveRecommendation(null);
        }}
      />
    </div>
  );
};
