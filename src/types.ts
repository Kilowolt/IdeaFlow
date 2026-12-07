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
    label: 'Nhóm Đồng tình',
    shortLabel: 'Đồng tình',
    description: 'Ủng hộ, tán thành và bảo vệ quan điểm chính của Luận đề.',
    aiRuleHint:
      'Học sinh chọn lập trường ĐỒNG TÌNH (ủng hộ, tán thành mệnh đề/đề xuất của Luận đề).',
  },
  disagree: {
    id: 'disagree',
    label: 'Nhóm Phản đối',
    shortLabel: 'Phản đối',
    description: 'Không đồng tình, phản bác và chỉ ra bất cập của Luận đề.',
    aiRuleHint:
      'Học sinh chọn lập trường PHẢN ĐỐI (không tán thành, phản bác mệnh đề/đề xuất của Luận đề).',
  },
  neutral: {
    id: 'neutral',
    label: 'Nhóm Trung lập',
    shortLabel: 'Trung lập',
    description: 'Phân tích cân bằng đa chiều, nêu rõ điều kiện áp dụng hai phía.',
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

export interface SecurityTelemetryRecord {
  uid: string;
  lastIp: string;
  ipsSeen?: string[];
  deviceId: string;
  deviceIdsSeen?: string[];
  deviceLabel: string;
  accountsOnIp: number;
  accountsOnDevice: number;
  aiCallsUsed?: number;
  isFlagged: boolean;
  flagReason?: string;
  blocked?: boolean;
  updatedAt?: string;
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
}

export interface ArgumentEdge {
  id: string;
  fromId: string;
  toId: string;
  relation: EdgeRelation;
}

export interface GuidedSubQuestion {
  id: string;
  question: string;
  writingHint: string;
  answer: string;
}

export interface GuidedStage {
  id: string;
  stepIndex: number;
  stageLabel: string;
  bigQuestion: string;
  writingDirection: string;
  subQuestions: GuidedSubQuestion[];
  bigAnswer: string;
  completed: boolean;
}

export interface GuidedQuestionMap {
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


