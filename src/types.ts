export type NodeType = 'proposition' | 'thesis' | 'claim' | 'evidence' | 'counterargument' | 'rebuttal';

export type EdgeRelation = 'supports' | 'evidences' | 'challenges' | 'rebuts';

export type ProjectStatus =
  | 'in_progress'
  | 'needs_counterargument'
  | 'ready_for_review'
  | 'completed';

export type UserRole = 'student' | 'teacher' | 'admin';

export type AdminPermission = 'teacher' | 'student';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export type StanceGroup = 'agree' | 'disagree' | 'neutral';

export interface StanceGroupMeta {
  id: StanceGroup;
  label: string;
  shortLabel: string;
  description: string;
  aiRuleHint: string;
}

export const STANCE_GROUPS: Record<StanceGroup, StanceGroupMeta> = {
  agree: {
    id: 'agree',
    label: 'Đồng tình',
    shortLabel: 'Đồng tình',
    description: 'Ủng hộ và bảo vệ quan điểm của đề bài.',
    aiRuleHint:
      'Học sinh chọn lập trường ĐỒNG TÌNH (ủng hộ, tán thành mệnh đề/đề xuất của Luận đề).',
  },
  disagree: {
    id: 'disagree',
    label: 'Phản đối',
    shortLabel: 'Phản đối',
    description: 'Không đồng tình và chỉ ra điểm bất hợp lí.',
    aiRuleHint:
      'Học sinh chọn lập trường PHẢN ĐỐI (không tán thành, phản bác mệnh đề/đề xuất của Luận đề).',
  },
  neutral: {
    id: 'neutral',
    label: 'Trung lập',
    shortLabel: 'Trung lập',
    description: 'Phân tích cân bằng hai mặt và điều kiện áp dụng.',
    aiRuleHint:
      'Học sinh chọn lập trường TRUNG LẬP (phân tích cân bằng hai chiều, có điều kiện biên, không nghiêng hẳn về đồng tình hay phản đối tuyệt đối).',
  },
};

export interface StanceCheckResult {
  declaredStance: StanceGroup;
  detectedStance: StanceGroup | 'unclear';
  isAligned: boolean;
  warningSeverity: 'none' | 'drift' | 'wrong_group';
  warningTitle: string;
  warningMessage: string;
  suggestedAction: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  adminPermission?: AdminPermission;
  approvalStatus: ApprovalStatus;
  cohortGroup: 'treatment' | 'control';
  rejectionReason?: string;
  approvedBy?: string;
  dailyParagraphDate?: string;
  dailyParagraphCount?: number;
  createdAt?: string;
  updatedAt?: string;
  approvedAt?: string;
}

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

export type SecurityEventCategory =
  | 'auth_success'
  | 'auth_failure'
  | 'velocity_alert'
  | 'cross_account_alert'
  | 'step_up_challenge'
  | 'rate_limit'
  | 'unauthorized_access'
  | 'admin_action';

export interface SecurityThresholdsConfig {
  windowSeconds: number;
  maxUniqueAccountsPerDeviceWindow: number;
  maxUniqueAccountsPerIpWindow: number;
  maxAuthAttemptsPerDeviceWindow: number;
  maxAuthAttemptsPerAccountWindow: number;
  maxFailedAttemptsPerActorWindow: number;
  maxGlobalUniqueAccountsPerMinute: number;
  rateLimitMaxRequestsPerMinute: number;
  stepUpRiskThreshold: number;
}

export interface SecurityRiskSignal {
  code: string;
  label: string;
  weight: number;
  detail: string;
}

export interface SecurityChallengeState {
  challengeId: string;
  status: 'pending' | 'verified' | 'expired';
  reason: string;
  method: 'google_reauth_or_code';
  verificationCode?: string;
  issuedAt: string;
  expiresAt: string;
  verifiedAt?: string;
  remainingAttempts: number;
}

export interface SecurityEventRecord {
  id: string;
  timestamp: string;
  eventType: string;
  category: SecurityEventCategory;
  riskScore: number;
  riskLevel: RiskLevel;
  uid?: string;
  accountHint?: string;
  ip: string;
  deviceId: string;
  deviceLabel: string;
  signals: SecurityRiskSignal[];
  outcome: 'allowed' | 'challenged' | 'throttled' | 'denied' | 'recorded';
  actionTaken: string;
  uniqueAccountsInWindow?: number;
  attemptsInWindow?: number;
  failureRatio?: number;
}

export interface SecurityTelemetryRecord {
  uid: string;
  email?: string;
  displayName?: string;
  lastIp: string;
  ipsSeen?: string[];
  deviceId: string;
  deviceIdsSeen?: string[];
  deviceLabel: string;
  accountsOnIp: number;
  accountsOnDevice: number;
  aiCallsUsed?: number;
  riskScore?: number;
  riskLevel?: RiskLevel;
  riskSignals?: SecurityRiskSignal[];
  requiresAdditionalVerification?: boolean;
  challenge?: SecurityChallengeState | null;
  recentAuthCount?: number;
  failedAuthCount?: number;
  isFlagged: boolean;
  flagReason?: string;
  blocked?: boolean;
  updatedAt?: string;
}

export interface SecurityDashboardSummary {
  generatedAt: string;
  window: '15m' | '1h' | '24h' | '7d' | '30d' | 'all';
  categoryFilter: SecurityEventCategory | 'all';
  riskFilter: RiskLevel | 'all';
  stats: {
    totalAuthEvents: number;
    successCount: number;
    failureCount: number;
    failureRatio: number;
    uniqueAccountsActive: number;
    uniqueDevicesActive: number;
    uniqueIpsActive: number;
    suspiciousEventCount: number;
    activeChallengesCount: number;
    rateLimitHits: number;
    unauthorizedAttempts: number;
  };
  riskDistribution: Record<RiskLevel, number>;
  topVelocityActors: Array<{
    actorKey: string;
    actorType: 'device' | 'ip' | 'account';
    label: string;
    attemptsInWindow: number;
    uniqueAccountsInWindow: number;
    failedAttemptsInWindow: number;
    maxRiskScore: number;
    riskLevel: RiskLevel;
  }>;
  alerts: SecurityEventRecord[];
  events: SecurityEventRecord[];
  thresholds: SecurityThresholdsConfig;
}

export interface BlockedTargetRecord {
  target: string;
  type: 'ip' | 'device';
  reason: string;
  blockedBy: string;
  blockedAt: string;
}

export const TRIAL_LIMITS = {
  maxEssays: 1,
  maxNodes: 3,
  maxEdges: 3,
  maxDraftChars: 2500,
  maxRevisions: 2,
  maxSocraticSessions: 2,
  maxAiCalls: 3,
} as const;

export const DAILY_WRITING_LIMITS = {
  softParagraphLimit: 10,
  hardParagraphLimit: 15,
} as const;

export type AssumptionVerdict = 'accurate' | 'partially_accurate' | 'needs_revision';

export interface AssumptionRating {
  score: number;
  verdict: AssumptionVerdict;
  verdictLabel: string;
  feedback: string;
  strengths: string;
  assumptionFlaw: string;
  refinementHint: string;
  ratedAt: string;
}

export interface ThesisAssumptionCheck {
  id: string;
  question: string;
  targetAssumption: string;
  pedagogicalGoal: string;
  studentAnswer?: string;
  rating?: AssumptionRating;
  createdAt: string;
}

export interface ArgumentNode {
  id: string;
  type: NodeType;
  title: string;
  reasoning: string;
  warrantNote?: string;
  x: number;
  y: number;
  linkedParagraphIndex?: number | null;
  aiProbedCount: number;
  assumptionChecks?: ThesisAssumptionCheck[];
  sourceGuidedKey?: string;
}

export interface ArgumentEdge {
  id: string;
  fromId: string;
  toId: string;
  relation: EdgeRelation;
}

export type GuidedSectionId = 'hieu_van_de' | 'ban_luan_van_de' | 'mo_rong_van_de';

export type GuidedMajorFocusId =
  | 'hieu_khai_niem'
  | 'hieu_van_de_dat_ra'
  | 'thuc_trang'
  | 'nguyen_nhan'
  | 'hau_qua'
  | 'giai_phap'
  | 'quan_diem_trai_chieu'
  | 'mo_rong_lien_he';

export interface GuidedSectionMeta {
  id: GuidedSectionId;
  order: number;
  label: string;
  shortLabel: string;
  description: string;
}

export const GUIDED_SECTIONS: Record<GuidedSectionId, GuidedSectionMeta> = {
  hieu_van_de: {
    id: 'hieu_van_de',
    order: 1,
    label: 'Phần 1: Hiểu vấn đề',
    shortLabel: 'Hiểu vấn đề',
    description: 'Làm rõ khái niệm và vấn đề trọng tâm của luận đề.',
  },
  ban_luan_van_de: {
    id: 'ban_luan_van_de',
    order: 2,
    label: 'Phần 2: Bàn luận vấn đề',
    shortLabel: 'Bàn luận vấn đề',
    description: 'Phân tích thực trạng, nguyên nhân, hậu quả và giải pháp.',
  },
  mo_rong_van_de: {
    id: 'mo_rong_van_de',
    order: 3,
    label: 'Phần 3: Mở rộng vấn đề',
    shortLabel: 'Mở rộng vấn đề',
    description: 'Xét quan điểm trái chiều, mở rộng phạm vi và liên hệ bản thân.',
  },
};

export interface GuidedStageBlueprint {
  focusId: GuidedMajorFocusId;
  sectionId: GuidedSectionId;
  sectionLabel: string;
  stageLabel: string;
  nodeType: NodeType;
}

export const GUIDED_STAGE_BLUEPRINTS: GuidedStageBlueprint[] = [
  {
    focusId: 'hieu_khai_niem',
    sectionId: 'hieu_van_de',
    sectionLabel: 'Hiểu vấn đề',
    stageLabel: 'Hiểu khái niệm',
    nodeType: 'thesis',
  },
  {
    focusId: 'hieu_van_de_dat_ra',
    sectionId: 'hieu_van_de',
    sectionLabel: 'Hiểu vấn đề',
    stageLabel: 'Hiểu vấn đề đặt ra',
    nodeType: 'thesis',
  },
  {
    focusId: 'thuc_trang',
    sectionId: 'ban_luan_van_de',
    sectionLabel: 'Bàn luận vấn đề',
    stageLabel: 'Thực trạng',
    nodeType: 'evidence',
  },
  {
    focusId: 'nguyen_nhan',
    sectionId: 'ban_luan_van_de',
    sectionLabel: 'Bàn luận vấn đề',
    stageLabel: 'Nguyên nhân',
    nodeType: 'claim',
  },
  {
    focusId: 'hau_qua',
    sectionId: 'ban_luan_van_de',
    sectionLabel: 'Bàn luận vấn đề',
    stageLabel: 'Hậu quả',
    nodeType: 'claim',
  },
  {
    focusId: 'giai_phap',
    sectionId: 'ban_luan_van_de',
    sectionLabel: 'Bàn luận vấn đề',
    stageLabel: 'Giải pháp',
    nodeType: 'claim',
  },
  {
    focusId: 'quan_diem_trai_chieu',
    sectionId: 'mo_rong_van_de',
    sectionLabel: 'Mở rộng vấn đề',
    stageLabel: 'Quan điểm trái chiều',
    nodeType: 'counterargument',
  },
  {
    focusId: 'mo_rong_lien_he',
    sectionId: 'mo_rong_van_de',
    sectionLabel: 'Mở rộng vấn đề',
    stageLabel: 'Mở rộng & Liên hệ bản thân',
    nodeType: 'rebuttal',
  },
];

export type GuidedAssignableNodeType =
  | 'thesis'
  | 'claim'
  | 'evidence'
  | 'counterargument'
  | 'rebuttal';

export interface GuidedAnswerReview {
  alignmentLevel: 'tot' | 'kha' | 'can_bo_sung';
  summaryFeedback: string;
  strengths: string;
  gapsToImprove: string;
  suggestedNodeType: GuidedAssignableNodeType;
  roleReason: string;
  revisedSuggestion: string;
  reviewedAt: string;
}

export interface TopicEvidenceSuggestion {
  id: string;
  title: string;
  category: 'thuc_te' | 'so_lieu' | 'nhan_vat' | 'nghien_cuu';
  summary: string;
  sourceHint: string;
  howToUse: string;
  suggestedAngle?: string;
}

export interface GuidedSubQuestion {
  id: string;
  question: string;
  writingHint: string;
  answer: string;
  selectedNodeType?: GuidedAssignableNodeType;
  linkedFreeNodeId?: string;
  aiReview?: GuidedAnswerReview;
}

export interface GuidedStage {
  id: string;
  stepIndex: number;
  sectionId?: GuidedSectionId;
  sectionLabel?: string;
  focusId?: GuidedMajorFocusId;
  stageLabel: string;
  bigQuestion: string;
  writingDirection: string;
  subQuestions: GuidedSubQuestion[];
  bigAnswer: string;
  completed: boolean;
  selectedNodeType?: GuidedAssignableNodeType;
  linkedFreeNodeId?: string;
  aiReview?: GuidedAnswerReview;
}

export interface GuidedQuestionMap {
  schemaVersion?: number;
  activeStageIndex: number;
  generatedByAi: boolean;
  updatedAt: string;
  stages: GuidedStage[];
}

export interface SocraticQuestionItem {
  id: string;
  question: string;
  pedagogicalGoal: string;
  studentResponse?: string;
  convertedToNodeId?: string;
}

export interface SocraticInteraction {
  id: string;
  timestamp: string;
  focusArea: string;
  targetNodeId?: string;
  diagnosticSummary: string;
  suggestedMapAction: string;
  questions: SocraticQuestionItem[];
}

export interface DraftRevision {
  id: string;
  timestamp: string;
  wordCount: number;
  text: string;
  note: string;
}

export interface EducatorComment {
  id: string;
  timestamp: string;
  authorName: string;
  targetType: 'general' | 'node' | 'paragraph';
  targetId?: string;
  comment: string;
  status: 'open' | 'resolved';
}

export interface RubricEvaluation {
  thesisClarity: number;
  causalReasoning: number;
  evidenceIntegration: number;
  counterargumentDepth: number;
  evaluatedAt: string;
  evaluatorName: string;
  summaryNote: string;
}

export interface ClassGroup {
  id: string;
  name: string;
  description?: string;
  joinCode: string;
  teacherId: string;
  teacherName: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ClassEnrollment {
  id: string;
  classId: string;
  className: string;
  teacherId: string;
  teacherName: string;
  studentUid: string;
  studentName: string;
  joinedAt?: string;
}

export interface EssayProject {
  id: string;
  ownerId?: string;
  studentName: string;
  studentId: string;
  cohortGroup: 'treatment' | 'control';
  stanceGroup?: StanceGroup;
  topicTitle: string;
  topicPrompt: string;
  topicCategory: string;
  status: ProjectStatus;
  nodes: ArgumentNode[];
  edges: ArgumentEdge[];
  guidedMap?: GuidedQuestionMap;
  practiceSession?: IdeaFlowPracticeSession;
  draftText: string;
  revisions: DraftRevision[];
  socraticHistory: SocraticInteraction[];
  educatorComments: EducatorComment[];
  rubric?: RubricEvaluation;
  preTestScore: number;
  postTestScore?: number;
  independentRevisionCount: number;
  submittedAt?: string;
  submissionNote?: string;
  classGroupId?: string;
  classGroupName?: string;
  targetTeacherId?: string;
  targetTeacherName?: string;
  createdAt?: string;
  updatedAt: string;
}

export interface ResearchTrialRecord {
  id: string;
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
  recordedAt: string;
}

export interface ResearchSummary {
  trials: ResearchTrialRecord[];
  treatmentStats: {
    n: number;
    meanPre: number;
    meanPost: number;
    meanGain: number;
    meanIndependentRevisions: number;
    meanCounterargumentScore: number;
    meanAuthorshipPercent: number;
  };
  controlStats: {
    n: number;
    meanPre: number;
    meanPost: number;
    meanGain: number;
    meanIndependentRevisions: number;
    meanCounterargumentScore: number;
    meanAuthorshipPercent: number;
  };
}

export interface StepMentorContradiction {
  id: string;
  severity: 'warning' | 'critical';
  pointA: string;
  pointB: string;
  explanation: string;
  resolutionQuestion: string;
}

export interface StepMentorDoubt {
  id: string;
  targetClaim: string;
  doubtAngle: string;
  question: string;
}

export interface StepMentorSourceCheck {
  id: string;
  sourceOrEvidence: string;
  credibilityRisk: string;
  question: string;
}

export interface StepMentorAnalysis {
  analyzedAt: string;
  recentAction: string;
  currentStep: {
    stepNumber: 1 | 2 | 3 | 4;
    stepLabel: string;
    progressPercent: number;
    stepAssessment: string;
    nextStepHint: string;
  };
  consistencyStatus: 'consistent' | 'tension' | 'contradiction';
  overallBrief: string;
  stanceCheck?: StanceCheckResult;
  contradictions: StepMentorContradiction[];
  pointDoubts: StepMentorDoubt[];
  sourceChecks: StepMentorSourceCheck[];
}

export interface SuggestedTopicItem {
  id: string;
  title: string;
  category: string;
  prompt: string;
  whyInteresting: string;
  starterAngles: string[];
}

export interface WritingIdeaSpark {
  id: string;
  angleType: 'claim' | 'evidence' | 'counterargument' | 'rebuttal';
  angleLabel: string;
  ideaTitle: string;
  guidingQuestion: string;
  thinkingDirection: string;
  suggestedSourceHint: string;
}

export interface WritingIdeaSuggestionResult {
  encouragement: string;
  ideas: WritingIdeaSpark[];
}

export type KnowledgeBranch =
  | 'khai_niem'
  | 'dang_bai'
  | 'cau_truc'
  | 'yeu_cau'
  | 'thao_tac'
  | 'bo_tro';

export type KnowledgeCardStatus = 'approved' | 'draft';

export interface KnowledgeCard {
  id: string;
  skillCode: string; // e.g., KN-01 .. KN-99
  branch: KnowledgeBranch;
  title: string;
  summary: string;
  coreRule: string;
  example: string;
  commonMistake: string;
  status: KnowledgeCardStatus;
  approvedBy?: string;
  approvedByName?: string;
  approvedAt?: string;
  createdBy: string;
  createdByName?: string;
  createdAt?: string;
  updatedAt: string;
  isStarterLocal?: boolean;
}

export interface KnowledgeRecommendation {
  cardId: string;
  skillCode: string;
  detectedDifficulty: string;
  reason: string;
  triggerType: 'idle_30s' | 'manual';
  source: 'ai' | 'fallback';
  recommendedAt: string;
}

export interface KnowledgeRecommendContext {
  topicTitle: string;
  topicPrompt: string;
  workspaceContext: 'guided_mindmap' | 'draft_editor';
  stageLabel?: string;
  currentQuestion?: string;
  currentText: string;
  triggerType: 'idle_30s' | 'manual';
}

// --- 4-Stage Adaptive IdeaFlow Practice Engine ---

export type PracticeDirectionId =
  | 'ban_chat'
  | 'bieu_hien'
  | 'nguyen_nhan'
  | 'tac_dong'
  | 'gia_tri'
  | 'dieu_kien'
  | 'mau_thuan'
  | 'gioi_han'
  | 'goc_nhin_khac'
  | 'giai_phap';

export type PracticeQuestionType =
  | 'idea_formation'
  | 'clarification'
  | 'deepen_reasoning'
  | 'causal_mechanism'
  | 'counterargument'
  | 'condition_limit';

export type PracticeQuestionFormat =
  | 'short_answer'
  | 'single_choice'
  | 'multi_choice'
  | 'matching'
  | 'drag_order'
  | 'error_spotting';

export type AnalysisDimensionLevel = 'tot' | 'kha' | 'can_bo_sung';

export interface PracticeCentralConcept {
  term: string;
  meaning: string;
}

export interface PracticeProblemAnalysis {
  argumentTarget: string;
  centralConcepts: PracticeCentralConcept[];
  conceptRelations: string;
  scopeAndRequirements: string;
  offFocusTraps: string[];
  problemVsStanceNote: string;
}

export interface PracticeQuizOption {
  id: string;
  text: string;
}

export interface PracticeDiagnosticQuestion {
  id: string;
  prompt: string;
  focusType: 'problem_identification' | 'scope_boundary' | 'concept_relation' | 'stance_distinction';
  options: PracticeQuizOption[];
  correctOptionId: string;
  evaluationCriteria: string;
  explanation: string;
  allowsOpenStance?: boolean;
  selectedOptionId?: string;
  submitted?: boolean;
}

export type SupportLevel = 1 | 2 | 3 | 4;

export type IdeaOriginLabel =
  | 'student_independent'
  | 'after_guiding_question'
  | 'ai_suggested_confirmed';

export type PracticeOrchestratorAction =
  | 'save_or_switch_branch'
  | 'clarify_with_escalation'
  | 'offer_knowledge_or_pivot'
  | 'advance_next_question'
  | 'complete_branch';

export type AnswerQualityClass =
  | 'correct_strong'
  | 'deep_insightful'
  | 'different_valid_stance'
  | 'vague_general'
  | 'incorrect_off_focus';

export interface PracticeAnalysisDimension {
  level: AnalysisDimensionLevel;
  comment: string;
}

export interface PracticeConciseFeedback {
  highlightStrength: string | null;
  keyImprovement: string | null;
  nextTaskPrompt: string | null;
  ideaReadyToSave: boolean;
}

export interface PracticeStrategyDecision {
  recommendedAction: PracticeOrchestratorAction;
  nextSupportLevel: SupportLevel;
  clarificationTurnsAfter: number;
  stuckEscapeTriggered: boolean;
  resetSupportOnNextTask: boolean;
  rationale: string;
}

export interface PracticeAnswerAnalysis {
  relevance: PracticeAnalysisDimension;
  clarity: PracticeAnalysisDimension;
  depth: PracticeAnalysisDimension;
  logic: PracticeAnalysisDimension;
  completeness: PracticeAnalysisDimension;
  unsupportedGaps: string[];
  missingFoundations: string[];
  qualityClass?: AnswerQualityClass;
  strengths: string;
  oneFocusImprovement: string | null;
  ideaReadyToSave?: boolean;
  conciseFeedback?: PracticeConciseFeedback;
  strategyDecision?: PracticeStrategyDecision;
  masteredAspects: string[];
  analyzedAt: string;
}

export interface PracticeSupportStep {
  level: SupportLevel;
  label: string;
  content: string;
  choices?: string[];
  exampleSnippet?: string;
  requestedAt: string;
}

export interface PracticeMatchingPair {
  id: string;
  left: string;
  right: string;
}

export interface PracticeOrderItem {
  id: string;
  text: string;
}

export interface PracticeErrorSegment {
  id: string;
  text: string;
  isFlawed?: boolean;
}

export interface PracticeAdaptiveQuestion {
  id: string;
  questionType: PracticeQuestionType;
  format: PracticeQuestionFormat;
  prompt: string;
  hint: string;
  options?: PracticeQuizOption[];
  correctOptionIds?: string[];
  matchingPairs?: PracticeMatchingPair[];
  orderItems?: PracticeOrderItem[];
  expectedOrderIds?: string[];
  errorSegments?: PracticeErrorSegment[];
  errorExplanation?: string;
  studentResponseText?: string;
  selectedOptionIds?: string[];
  matchedPairs?: Record<string, string>;
  orderedIds?: string[];
  selectedErrorId?: string;
  studentHintRequested?: string;
  supportLevel?: SupportLevel;
  supportHistory?: PracticeSupportStep[];
  clarificationTurns?: number;
  skipped?: boolean;
  analysis?: PracticeAnswerAnalysis;
  answeredAt?: string;
}

export interface SavedIdeaRevision {
  id: string;
  text: string;
  origin: IdeaOriginLabel;
  actionNote: string;
  timestamp: string;
}

export interface SavedPracticeIdea {
  id: string;
  branchId: string;
  branchDirection: PracticeDirectionId;
  branchTitle: string;
  questionId?: string;
  questionPrompt?: string;
  originalText: string;
  currentText: string;
  origin: IdeaOriginLabel;
  pendingAiSuggestion?: string | null;
  aiSuggestionRationale?: string | null;
  aiSuggestionStatus?: 'none' | 'pending' | 'accepted' | 'rejected';
  history: SavedIdeaRevision[];
  createdAt: string;
  updatedAt: string;
}

export type PracticeBranchStatus = 'pending' | 'in_progress' | 'completed' | 'skipped';

export interface PracticeThinkingBranch {
  id: string;
  direction: PracticeDirectionId;
  branchLabel?: string;
  title: string;
  guidingHint: string;
  whyRelevant: string;
  isCustom?: boolean;
  status: PracticeBranchStatus;
  targetQuestionCount: number;
  questions: PracticeAdaptiveQuestion[];
  studentSummaryNote?: string;
}

export interface IdeaFlowPracticeSession {
  topicPromptInput: string;
  currentPhase: 1 | 2 | 3;
  problemAnalysis?: PracticeProblemAnalysis;
  diagnosticQuiz: PracticeDiagnosticQuestion[];
  studentRestatement: string;
  stage1Completed: boolean;
  branches: PracticeThinkingBranch[];
  activeBranchId?: string | null;
  savedIdeas?: SavedPracticeIdea[];
  updatedAt: string;
}

// --- Gemini API Optimization, Quotas & Admin Usage Telemetry ---

export type AiQuotaScope =
  | 'user_hourly'
  | 'user_daily'
  | 'app_daily_budget'
  | 'upstream_minute'
  | 'upstream_daily';

export interface AiQuotaConfig {
  userHourlyLimit: number;
  userDailyLimit: number;
  staffMultiplier: number;
  appDailyQuotaBudget: number;
  warningThresholdPercent: number;
  defaultCacheTtlSeconds: number;
  publicCacheTtlSeconds: number;
  idempotencyTtlSeconds: number;
}

export interface AiQuotaErrorRecord {
  id: string;
  timestamp: string;
  uid?: string;
  accountHint: string;
  endpoint: string;
  quotaScope: AiQuotaScope;
  httpStatus: number;
  retryAfterSeconds?: number;
  friendlyMessage: string;
  upstreamReason?: string;
}

export interface AiUserUsageSummary {
  uid: string;
  email: string;
  displayName: string;
  isStaff: boolean;
  totalRequests: number;
  upstreamCalls: number;
  cachedHits: number;
  deduplicatedHits: number;
  failedCalls: number;
  hourlyUsed: number;
  hourlyLimit: number;
  dailyUsed: number;
  dailyLimit: number;
  lastRequestAt: string;
}

export interface AiEndpointUsageSummary {
  endpoint: string;
  totalRequests: number;
  upstreamCalls: number;
  cachedHits: number;
  deduplicatedHits: number;
  failedCalls: number;
  quotaErrors: number;
}

export interface AiAdminWarning {
  id: string;
  severity: 'warning' | 'critical';
  code: 'APP_QUOTA_APPROACHING' | 'UPSTREAM_COOLDOWN' | 'UPSTREAM_DAILY_EXHAUSTED' | 'RECENT_429_BURST';
  title: string;
  message: string;
  triggeredAt: string;
}

export interface AiUsageDashboardSummary {
  generatedAt: string;
  config: AiQuotaConfig;
  totalRequests: number;
  upstreamGeminiCalls: number;
  upstreamCallsToday: number;
  successfulRequests: number;
  failedRequests: number;
  cachedResponses: number;
  deduplicatedRequests: number;
  quotaErrors429: number;
  cacheSavingsPercent: number;
  appDailyQuotaBudget: number;
  estimatedRemainingAppQuota: number;
  appQuotaUsagePercent: number;
  dailyQuotaExhausted: boolean;
  upstreamCooldownUntil: string | null;
  dailyCircuitOpenUntil: string | null;
  adminWarnings: AiAdminWarning[];
  requestsByUser: AiUserUsageSummary[];
  requestsByEndpoint: AiEndpointUsageSummary[];
  recentQuotaErrors: AiQuotaErrorRecord[];
}

// =============================================================================
// TAVILY-POWERED EVIDENCE EXPLORER TYPES
// =============================================================================

export type EvidencePerspective = 'supporting' | 'opposing' | 'neutral_context';

export type EvidenceCategory =
  | 'statistics'
  | 'research_finding'
  | 'real_world_case'
  | 'example'
  | 'expert_view';

export type EvidenceRecencyFilter = 'all' | 'year' | 'month';

export type EvidenceQueryAngle = 'supporting' | 'opposing' | 'stats_cases';

export type EvidenceSourceTier =
  | 'major_news'
  | 'academic_edu'
  | 'government_official'
  | 'reputable_news_org'
  | 'general_web';

export type EvidenceSourceFilter =
  | 'major_plus_filtered_niche'
  | 'major_only'
  | 'major_plus_unique'
  | 'major_plus_similar';

export type EvidenceOutletScope = 'major_news' | 'authoritative_org' | 'independent_outlet';

export type EvidenceOpinionAlignment =
  | 'major_outlet'
  | 'unique_opinion'
  | 'similar_opinion';

export interface EvidenceResearchQuery {
  query: string;
  angle: EvidenceQueryAngle;
  label: string;
}

export interface EvidenceRawSource {
  id: string;
  title: string;
  url: string;
  domain: string;
  snippet: string;
  publicationDate: string | null;
  lastUpdated: string | null;
  queryAngle: EvidenceQueryAngle;
  score?: number | null;
  sourceTier?: EvidenceSourceTier;
  outletScope?: EvidenceOutletScope;
}

export interface EvidenceExplorerCard {
  id: string;
  sourceId: string;
  title: string;
  summary: string;
  perspective: EvidencePerspective;
  category: EvidenceCategory;
  originalUrl: string;
  publisher: string;
  publicationDate: string | null;
  sourceTier?: EvidenceSourceTier;
  outletScope?: EvidenceOutletScope;
  opinionAlignment?: EvidenceOpinionAlignment;
  opinionAlignmentNote?: string;
  relevanceToTopic: string;
  argumentConnection: string;
  limitationsAndCounterarguments: string;
  extractedHighlight?: string;
}

export interface EvidenceExplorerResult {
  id: string;
  topic: string;
  stanceGroup?: StanceGroup;
  recencyFilter: EvidenceRecencyFilter;
  sourceFilter?: EvidenceSourceFilter;
  provider?: string;
  generatedQueries: EvidenceResearchQuery[];
  overviewNote: string;
  reflectionQuestions: string[];
  cards: EvidenceExplorerCard[];
  sources: EvidenceRawSource[];
  processedByGemini: boolean;
  geminiWarning?: string;
  retrievedAt: string;
}
