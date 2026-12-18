import type {
  AnalysisDimensionLevel,
  AnswerQualityClass,
  IdeaOriginLabel,
  PracticeAdaptiveQuestion,
  PracticeAnalysisDimension,
  PracticeAnswerAnalysis,
  PracticeConciseFeedback,
  PracticeDirectionId,
  PracticeStrategyDecision,
  PracticeSupportStep,
  PracticeThinkingBranch,
  SavedIdeaRevision,
  SavedPracticeIdea,
  SupportLevel,
} from '../types.ts';

export const SUPPORT_LEVEL_META: Record<
  SupportLevel,
  { level: SupportLevel; shortLabel: string; title: string; description: string }
> = {
  1: {
    level: 1,
    shortLabel: 'Mức 1',
    title: 'Câu hỏi mở',
    description: 'Khơi gợi tư duy tự do để em tự hình thành ý tưởng trước.',
  },
  2: {
    level: 2,
    shortLabel: 'Mức 2',
    title: 'Câu hỏi định hướng cụ thể',
    description: 'Thu hẹp trọng tâm vào một khía cạnh hoặc cơ chế cụ thể để dễ trả lời hơn.',
  },
  3: {
    level: 3,
    shortLabel: 'Mức 3',
    title: 'Gợi ý các hướng lựa chọn',
    description: 'Đưa ra 2–3 hướng tiếp cận ngắn để em chọn góc phù hợp với quan điểm riêng.',
  },
  4: {
    level: 4,
    shortLabel: 'Mức 4',
    title: 'Ví dụ minh họa ngắn',
    description: 'Cung cấp một khung ví dụ ngắn khi em thực sự bế tắc (không viết thay bài).',
  },
};

export const IDEA_ORIGIN_META: Record<
  IdeaOriginLabel,
  { label: string; shortLabel: string; description: string }
> = {
  student_independent: {
    label: 'Người học tự hình thành',
    shortLabel: 'Tự hình thành',
    description: 'Ý tưởng do em tự viết độc lập mà không cần gợi ý trực tiếp từ AI.',
  },
  after_guiding_question: {
    label: 'Hình thành sau câu hỏi gợi mở',
    shortLabel: 'Sau câu hỏi gợi mở',
    description: 'Ý tưởng em tự diễn đạt sau khi tham khảo câu hỏi gợi mở hoặc hướng dẫn.',
  },
  ai_suggested_confirmed: {
    label: 'AI gợi ý trực tiếp, người học xác nhận',
    shortLabel: 'AI gợi ý · Em xác nhận',
    description: 'Em đã xem gợi ý diễn đạt từ AI và chủ động xác nhận sử dụng.',
  },
};

export const MAX_CLARIFICATION_TURNS = 2;

export type PracticeErrorKind =
  | 'offline'
  | 'quota_exceeded'
  | 'schema_invalid'
  | 'auth_required'
  | 'server_error';

export interface ClassifiedPracticeError {
  kind: PracticeErrorKind;
  title: string;
  message: string;
  canRetry: boolean;
  suggestOfflineSave: boolean;
}

// =============================================================================
// LAYER 1: STRICT JSON SCHEMA VALIDATORS (RUN BEFORE UI DISPLAY)
// =============================================================================

export interface ValidationResult<T> {
  valid: boolean;
  data?: T;
  errors: string[];
}

const VALID_DIM_LEVELS = new Set<AnalysisDimensionLevel>(['tot', 'kha', 'can_bo_sung']);
const VALID_QUALITY_CLASSES = new Set<AnswerQualityClass>([
  'correct_strong',
  'deep_insightful',
  'different_valid_stance',
  'vague_general',
  'incorrect_off_focus',
]);

function validateDimension(
  raw: unknown,
  fieldName: string,
  errors: string[]
): PracticeAnalysisDimension | null {
  if (!raw || typeof raw !== 'object') {
    errors.push(`Thiếu tiêu chí "${fieldName}" trong phản hồi AI.`);
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const level = obj.level;
  const comment = typeof obj.comment === 'string' ? obj.comment.trim() : '';
  if (!VALID_DIM_LEVELS.has(level as AnalysisDimensionLevel)) {
    errors.push(`Mức đánh giá không hợp lệ ở "${fieldName}".`);
    return null;
  }
  if (comment.length < 3) {
    errors.push(`Nhận xét của tiêu chí "${fieldName}" bị trống.`);
    return null;
  }
  return {
    level: level as AnalysisDimensionLevel,
    comment: comment.slice(0, 280),
  };
}

export function validateStage4AnalysisSchema(
  raw: unknown
): ValidationResult<PracticeAnswerAnalysis> {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object') {
    return { valid: false, errors: ['Phản hồi phân tích không đúng định dạng JSON đối tượng.'] };
  }

  const obj = raw as Record<string, unknown>;
  const relevance = validateDimension(obj.relevance, 'relevance', errors);
  const clarity = validateDimension(obj.clarity, 'clarity', errors);
  const depth = validateDimension(obj.depth, 'depth', errors);
  const logic = validateDimension(obj.logic, 'logic', errors);
  const completeness = validateDimension(obj.completeness, 'completeness', errors);

  if (obj.unsupportedGaps !== undefined && !Array.isArray(obj.unsupportedGaps)) {
    errors.push('Trường "unsupportedGaps" phải là mảng.');
  }
  if (obj.missingFoundations !== undefined && !Array.isArray(obj.missingFoundations)) {
    errors.push('Trường "missingFoundations" phải là mảng.');
  }

  if (errors.length > 0 || !relevance || !clarity || !depth || !logic || !completeness) {
    return { valid: false, errors };
  }

  const unsupportedGaps = Array.isArray(obj.unsupportedGaps)
    ? obj.unsupportedGaps
        .map((g) => String(g || '').trim().slice(0, 220))
        .filter(Boolean)
        .slice(0, 4)
    : [];

  const missingFoundations = Array.isArray(obj.missingFoundations)
    ? obj.missingFoundations
        .map((m) => String(m || '').trim().slice(0, 220))
        .filter(Boolean)
        .slice(0, 4)
    : [];

  const masteredAspects = Array.isArray(obj.masteredAspects)
    ? obj.masteredAspects
        .map((m) => String(m || '').trim().slice(0, 180))
        .filter(Boolean)
        .slice(0, 4)
    : [];

  const rawQuality = obj.qualityClass;
  const qualityClass: AnswerQualityClass | undefined = VALID_QUALITY_CLASSES.has(
    rawQuality as AnswerQualityClass
  )
    ? (rawQuality as AnswerQualityClass)
    : undefined;

  const strengths = typeof obj.strengths === 'string' ? obj.strengths.trim().slice(0, 360) : '';
  const rawImprovement =
    typeof obj.oneFocusImprovement === 'string'
      ? obj.oneFocusImprovement.trim().slice(0, 320)
      : '';
  const oneFocusImprovement = rawImprovement.length > 0 ? rawImprovement : null;

  return {
    valid: true,
    errors: [],
    data: {
      relevance,
      clarity,
      depth,
      logic,
      completeness,
      unsupportedGaps,
      missingFoundations,
      qualityClass,
      strengths,
      oneFocusImprovement,
      ideaReadyToSave:
        typeof obj.ideaReadyToSave === 'boolean' ? obj.ideaReadyToSave : undefined,
      masteredAspects,
      analyzedAt:
        typeof obj.analyzedAt === 'string' && obj.analyzedAt.trim().length > 0
          ? obj.analyzedAt
          : new Date().toISOString(),
    },
  };
}

export function validateSupportStepSchema(
  raw: unknown,
  expectedLevel?: SupportLevel
): ValidationResult<PracticeSupportStep> {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object') {
    return { valid: false, errors: ['Phản hồi hỗ trợ không đúng định dạng JSON.'] };
  }
  const obj = raw as Record<string, unknown>;
  const rawLevel = Number(obj.level ?? expectedLevel);
  if (![1, 2, 3, 4].includes(rawLevel)) {
    errors.push('Mức hỗ trợ phải nằm trong khoảng 1–4.');
  }
  const content = typeof obj.content === 'string' ? obj.content.trim() : '';
  if (content.length < 5) {
    errors.push('Nội dung hỗ trợ bị trống hoặc quá ngắn.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const level = rawLevel as SupportLevel;
  const choices = Array.isArray(obj.choices)
    ? obj.choices
        .map((c) => String(c || '').trim().slice(0, 220))
        .filter(Boolean)
        .slice(0, 4)
    : undefined;

  const exampleSnippet =
    typeof obj.exampleSnippet === 'string' && obj.exampleSnippet.trim().length > 0
      ? obj.exampleSnippet.trim().slice(0, 360)
      : undefined;

  return {
    valid: true,
    errors: [],
    data: {
      level,
      label: SUPPORT_LEVEL_META[level].title,
      content: content.slice(0, 500),
      choices: choices && choices.length > 0 ? choices : undefined,
      exampleSnippet,
      requestedAt:
        typeof obj.requestedAt === 'string' && obj.requestedAt.trim()
          ? obj.requestedAt
          : new Date().toISOString(),
    },
  };
}

export interface ValidatedIdeaPhrasing {
  suggestedText: string;
  rationale: string;
}

export function validateIdeaPhrasingSchema(
  raw: unknown
): ValidationResult<ValidatedIdeaPhrasing> {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, errors: ['Gợi ý diễn đạt không đúng định dạng JSON.'] };
  }
  const obj = raw as Record<string, unknown>;
  const suggestedText =
    typeof obj.suggestedText === 'string' ? obj.suggestedText.trim().slice(0, 2000) : '';
  const rationale =
    typeof obj.rationale === 'string' ? obj.rationale.trim().slice(0, 420) : '';
  if (suggestedText.length < 8) {
    return { valid: false, errors: ['Gợi ý diễn đạt quá ngắn hoặc bị thiếu nội dung.'] };
  }
  return {
    valid: true,
    errors: [],
    data: {
      suggestedText,
      rationale:
        rationale ||
        'Giữ nguyên quan điểm của em nhưng làm rõ mạch liên kết lập luận hơn.',
    },
  };
}

// =============================================================================
// LAYER 2: LEARNING STATE STRATEGY ORCHESTRATOR (PURE & DETERMINISTIC)
// =============================================================================

export function getInitialSupportLevelForNewTask(): SupportLevel {
  return 1;
}

export function escalateSupportLevel(current: SupportLevel): SupportLevel {
  if (current >= 4) return 4;
  return (current + 1) as SupportLevel;
}

export function evaluateAnswerReadiness(analysis: PracticeAnswerAnalysis): {
  isStrongOrReady: boolean;
  isStruggling: boolean;
  needsImprovement: boolean;
} {
  const dims = [
    analysis.relevance.level,
    analysis.clarity.level,
    analysis.depth.level,
    analysis.logic.level,
    analysis.completeness.level,
  ];
  const totCount = dims.filter((d) => d === 'tot').length;
  const weakCount = dims.filter((d) => d === 'can_bo_sung').length;

  if (
    analysis.qualityClass === 'deep_insightful' ||
    analysis.qualityClass === 'different_valid_stance' ||
    analysis.qualityClass === 'correct_strong'
  ) {
    const isStrongOrReady = weakCount === 0 || (weakCount <= 1 && totCount >= 3);
    return {
      isStrongOrReady,
      isStruggling: false,
      needsImprovement: weakCount > 0 || analysis.unsupportedGaps.length > 0,
    };
  }

  if (
    analysis.qualityClass === 'incorrect_off_focus' ||
    analysis.qualityClass === 'vague_general'
  ) {
    return {
      isStrongOrReady: false,
      isStruggling: true,
      needsImprovement: true,
    };
  }

  // Fallback purely from 5-dimension rubric when qualityClass is omitted
  const isStrongOrReady =
    analysis.ideaReadyToSave === true ||
    (weakCount === 0 && totCount >= 3) ||
    (analysis.relevance.level !== 'can_bo_sung' &&
      analysis.logic.level !== 'can_bo_sung' &&
      weakCount === 0);

  const isStruggling =
    analysis.relevance.level === 'can_bo_sung' || weakCount >= 2;

  return {
    isStrongOrReady,
    isStruggling,
    needsImprovement: weakCount > 0 || analysis.unsupportedGaps.length > 0,
  };
}

export interface StrategyInput {
  analysis: PracticeAnswerAnalysis;
  currentSupportLevel: SupportLevel;
  clarificationTurns: number;
  remainingSlots: number;
  hasSelfExpressionTask: boolean;
  hasNextQuestionReady: boolean;
}

export function selectAdaptiveStrategy(input: StrategyInput): PracticeStrategyDecision {
  const {
    analysis,
    currentSupportLevel,
    clarificationTurns,
    remainingSlots,
    hasSelfExpressionTask,
    hasNextQuestionReady,
  } = input;

  const readiness = evaluateAnswerReadiness(analysis);

  // Case 1: Student's idea is already strong, deep, or a valid divergent personal stance
  if (readiness.isStrongOrReady) {
    if (remainingSlots <= 0 && hasSelfExpressionTask) {
      return {
        recommendedAction: 'save_or_switch_branch',
        nextSupportLevel: getInitialSupportLevelForNewTask(),
        clarificationTurnsAfter: 0,
        stuckEscapeTriggered: false,
        resetSupportOnNextTask: true,
        rationale:
          'Ý tưởng đã đủ vững và bám sát trọng tâm — đề nghị người học lưu ý tưởng hoặc chuyển nhánh.',
      };
    }

    return {
      recommendedAction: hasNextQuestionReady
        ? 'save_or_switch_branch'
        : 'complete_branch',
      nextSupportLevel: getInitialSupportLevelForNewTask(),
      clarificationTurnsAfter: 0,
      stuckEscapeTriggered: false,
      resetSupportOnNextTask: true,
      rationale:
        'Người học đã giải quyết tốt ý hiện tại — có thể lưu ý tưởng ngay và trở về mức hỗ trợ thấp (Mức 1) ở nhiệm vụ tiếp theo.',
    };
  }

  // Case 2: Student is struggling (vague, off-focus, or missing core logic)
  if (readiness.isStruggling) {
    // Hard invariant: NEVER repeat more than 2 clarification turns for the same idea!
    if (clarificationTurns >= MAX_CLARIFICATION_TURNS) {
      return {
        recommendedAction: 'offer_knowledge_or_pivot',
        nextSupportLevel: 4,
        clarificationTurnsAfter: clarificationTurns,
        stuckEscapeTriggered: true,
        resetSupportOnNextTask: true,
        rationale:
          'Đã qua tối đa 2 lượt làm rõ cho cùng một ý — dừng hỏi lặp, đề nghị xem thẻ kiến thức nền tảng hoặc chuyển hướng/nhánh khác.',
      };
    }

    const nextLevel = escalateSupportLevel(currentSupportLevel);
    return {
      recommendedAction: 'clarify_with_escalation',
      nextSupportLevel: nextLevel,
      clarificationTurnsAfter: clarificationTurns + 1,
      stuckEscapeTriggered: false,
      resetSupportOnNextTask: false,
      rationale: `Người học cần thêm điểm tựa cho ý này — nâng lên ${SUPPORT_LEVEL_META[nextLevel].shortLabel} (${SUPPORT_LEVEL_META[nextLevel].title}).`,
    };
  }

  // Case 3: Solid/fair progress ("Khá") — advance cleanly without trapping student
  if (remainingSlots > 0 && hasNextQuestionReady) {
    return {
      recommendedAction: 'advance_next_question',
      nextSupportLevel: getInitialSupportLevelForNewTask(),
      clarificationTurnsAfter: 0,
      stuckEscapeTriggered: false,
      resetSupportOnNextTask: true,
      rationale:
        'Câu trả lời đạt yêu cầu cơ bản — chuyển sang nhiệm vụ tiếp theo và đặt lại mức hỗ trợ về thấp (Mức 1).',
    };
  }

  return {
    recommendedAction: 'save_or_switch_branch',
    nextSupportLevel: getInitialSupportLevelForNewTask(),
    clarificationTurnsAfter: 0,
    stuckEscapeTriggered: false,
    resetSupportOnNextTask: true,
    rationale: 'Đã hoàn thành câu hỏi trọng tâm trong nhánh — có thể lưu ý tưởng hoặc chuyển nhánh.',
  };
}

// =============================================================================
// LAYER 3: CONCISE FEEDBACK COMPOSER & STAGE 6 IDEA ATTRIBUTION ENGINE
// =============================================================================

export function composeConciseFeedback(
  analysis: PracticeAnswerAnalysis,
  strategy: PracticeStrategyDecision,
  nextQuestionPrompt?: string | null
): PracticeConciseFeedback {
  const readiness = evaluateAnswerReadiness(analysis);

  // 1. One standout strength if genuinely present
  const highlightStrength =
    analysis.strengths && analysis.strengths.trim().length > 0
      ? analysis.strengths.trim()
      : null;

  // 2. At most ONE key improvement — NEVER forced when the answer is already strong/deep
  let keyImprovement: string | null = null;
  if (readiness.needsImprovement && analysis.oneFocusImprovement) {
    keyImprovement = analysis.oneFocusImprovement;
  } else if (!readiness.isStrongOrReady && analysis.unsupportedGaps.length > 0) {
    keyImprovement = `Cần làm rõ cơ sở cho điểm: ${analysis.unsupportedGaps[0]}`;
  }

  // 3. One next question or task ONLY if truly necessary
  let nextTaskPrompt: string | null = null;
  if (strategy.stuckEscapeTriggered) {
    nextTaskPrompt =
      'Em nên xem thẻ kiến thức nền tảng phù hợp hoặc chuyển sang câu hỏi/nhánh khác thay vì dừng quá lâu ở cùng một ý.';
  } else if (strategy.recommendedAction === 'clarify_with_escalation') {
    nextTaskPrompt = `Em có thể chỉnh sửa lại ý vừa viết với gợi ý ${SUPPORT_LEVEL_META[strategy.nextSupportLevel].shortLabel} (${SUPPORT_LEVEL_META[strategy.nextSupportLevel].title}).`;
  } else if (
    strategy.recommendedAction === 'advance_next_question' &&
    nextQuestionPrompt
  ) {
    nextTaskPrompt = nextQuestionPrompt;
  }

  const ideaReadyToSave =
    readiness.isStrongOrReady ||
    strategy.recommendedAction === 'save_or_switch_branch' ||
    strategy.recommendedAction === 'complete_branch';

  return {
    highlightStrength,
    keyImprovement,
    nextTaskPrompt,
    ideaReadyToSave,
  };
}

export function applySkipQuestionTransition(
  branch: PracticeThinkingBranch,
  questionId: string,
  replacementNextQuestion?: PracticeAdaptiveQuestion | null
): {
  updatedBranch: PracticeThinkingBranch;
  resetSupportLevel: SupportLevel;
} {
  const updatedQuestions = branch.questions.map((q) =>
    q.id === questionId
      ? {
          ...q,
          skipped: true,
          clarificationTurns: 0,
        }
      : q
  );

  if (replacementNextQuestion) {
    updatedQuestions.push({
      ...replacementNextQuestion,
      supportLevel: getInitialSupportLevelForNewTask(),
      clarificationTurns: 0,
    });
  }

  const hasOpenQuestion = updatedQuestions.some((q) => !q.analysis && !q.skipped);
  const answeredCount = updatedQuestions.filter((q) => Boolean(q.analysis)).length;

  const nextStatus: PracticeThinkingBranch['status'] = hasOpenQuestion
    ? 'in_progress'
    : answeredCount > 0
      ? 'completed'
      : 'in_progress';

  return {
    updatedBranch: {
      ...branch,
      status: nextStatus,
      questions: updatedQuestions,
    },
    resetSupportLevel: getInitialSupportLevelForNewTask(),
  };
}

// --- Stage 6: Idea Origin Attribution & Immutable Version History ---

export function inferInitialIdeaOrigin(
  question?: PracticeAdaptiveQuestion | null
): IdeaOriginLabel {
  if (!question) return 'student_independent';
  const usedSupportLevel = question.supportLevel ?? 1;
  const usedSupportHistory = (question.supportHistory || []).some((s) => s.level >= 2);
  const usedHint = Boolean(question.studentHintRequested?.trim());
  if (usedSupportLevel >= 2 || usedSupportHistory || usedHint) {
    return 'after_guiding_question';
  }
  return 'student_independent';
}

function makeRevisionId(): string {
  return `ir-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createSavedIdeaRecord(params: {
  id?: string;
  branchId: string;
  branchDirection: PracticeDirectionId;
  branchTitle: string;
  questionId?: string;
  questionPrompt?: string;
  text: string;
  origin: IdeaOriginLabel;
  actionNote?: string;
  nowIso?: string;
}): SavedPracticeIdea {
  const now = params.nowIso || new Date().toISOString();
  const cleanText = params.text.trim().slice(0, 2500);
  // Invariant: freshly saved student text cannot default to ai_suggested_confirmed unless explicitly confirmed
  const safeOrigin: IdeaOriginLabel =
    params.origin === 'ai_suggested_confirmed'
      ? 'after_guiding_question'
      : params.origin;

  const initialRevision: SavedIdeaRevision = {
    id: makeRevisionId(),
    text: cleanText,
    origin: safeOrigin,
    actionNote: params.actionNote || 'Lưu nguyên văn câu trả lời của học sinh',
    timestamp: now,
  };

  return {
    id: params.id || `idea-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    branchId: params.branchId,
    branchDirection: params.branchDirection,
    branchTitle: params.branchTitle,
    questionId: params.questionId,
    questionPrompt: params.questionPrompt,
    originalText: cleanText,
    currentText: cleanText,
    origin: safeOrigin,
    pendingAiSuggestion: null,
    aiSuggestionRationale: null,
    aiSuggestionStatus: 'none',
    history: [initialRevision],
    createdAt: now,
    updatedAt: now,
  };
}

export function editSavedIdeaManually(
  idea: SavedPracticeIdea,
  nextText: string,
  nowIso?: string
): SavedPracticeIdea {
  const clean = nextText.trim().slice(0, 2500);
  if (!clean || clean === idea.currentText) return idea;
  const now = nowIso || new Date().toISOString();

  // Preserve origin if previously AI-confirmed, otherwise remain student-authored/guided
  const nextOrigin: IdeaOriginLabel = idea.origin;
  const entry: SavedIdeaRevision = {
    id: makeRevisionId(),
    text: clean,
    origin: nextOrigin,
    actionNote: 'Người học tự chỉnh sửa nội dung ý tưởng',
    timestamp: now,
  };

  return {
    ...idea,
    currentText: clean,
    origin: nextOrigin,
    history: [...idea.history, entry].slice(-12),
    updatedAt: now,
  };
}

/**
 * Attaches an AI phrasing suggestion for preview ONLY.
 * CRITICAL INVARIANT: Never modifies `currentText` or `origin` automatically!
 */
export function attachPendingAiSuggestion(
  idea: SavedPracticeIdea,
  suggestion: ValidatedIdeaPhrasing,
  nowIso?: string
): SavedPracticeIdea {
  const now = nowIso || new Date().toISOString();
  return {
    ...idea,
    pendingAiSuggestion: suggestion.suggestedText.slice(0, 2500),
    aiSuggestionRationale: suggestion.rationale.slice(0, 420),
    aiSuggestionStatus: 'pending',
    updatedAt: now,
  };
}

/**
 * Explicit student confirmation of AI suggestion:
 * Updates `currentText`, switches origin to `ai_suggested_confirmed`, and records version history.
 */
export function confirmAiSuggestionOnIdea(
  idea: SavedPracticeIdea,
  nowIso?: string
): SavedPracticeIdea {
  if (!idea.pendingAiSuggestion || !idea.pendingAiSuggestion.trim()) {
    return idea;
  }
  const now = nowIso || new Date().toISOString();
  const acceptedText = idea.pendingAiSuggestion.trim().slice(0, 2500);
  const entry: SavedIdeaRevision = {
    id: makeRevisionId(),
    text: acceptedText,
    origin: 'ai_suggested_confirmed',
    actionNote: 'Người học xác nhận gợi ý diễn đạt của AI',
    timestamp: now,
  };

  return {
    ...idea,
    currentText: acceptedText,
    origin: 'ai_suggested_confirmed',
    pendingAiSuggestion: null,
    aiSuggestionStatus: 'accepted',
    history: [...idea.history, entry].slice(-12),
    updatedAt: now,
  };
}

/**
 * Explicit student rejection of AI suggestion:
 * Keeps student's own `currentText` and original authorship intact, logs rejection in history.
 */
export function rejectAiSuggestionOnIdea(
  idea: SavedPracticeIdea,
  nowIso?: string
): SavedPracticeIdea {
  if (!idea.pendingAiSuggestion) return idea;
  const now = nowIso || new Date().toISOString();
  const entry: SavedIdeaRevision = {
    id: makeRevisionId(),
    text: idea.currentText,
    origin: idea.origin,
    actionNote: 'Người học từ chối gợi ý diễn đạt của AI, giữ bản tự viết',
    timestamp: now,
  };

  return {
    ...idea,
    pendingAiSuggestion: null,
    aiSuggestionStatus: 'rejected',
    history: [...idea.history, entry].slice(-12),
    updatedAt: now,
  };
}

// =============================================================================
// ERROR, QUOTA, AND OFFLINE CLASSIFIER
// =============================================================================

export function classifyPracticeError(
  error: unknown,
  statusCode?: number,
  isBrowserOnline = true
): ClassifiedPracticeError {
  const rawMessage =
    error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const lower = rawMessage.toLowerCase();

  if (
    !isBrowserOnline ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('offline') ||
    lower.includes('network')
  ) {
    return {
      kind: 'offline',
      title: 'Mất kết nối mạng',
      message:
        'Kết nối tạm gián đoạn. Tiến trình và ý tưởng của em đã được sao lưu cục bộ trên thiết bị và sẽ tự đồng bộ khi có mạng trở lại.',
      canRetry: true,
      suggestOfflineSave: true,
    };
  }

  if (
    statusCode === 429 ||
    lower.includes('quota') ||
    lower.includes('hạn mức') ||
    lower.includes('resource_exhausted') ||
    lower.includes('lượt ai')
  ) {
    const errMeta = error as {
      quotaScope?: string;
      retryAfterSeconds?: number;
      canRetry?: boolean;
    };
    const isShortWait =
      errMeta?.quotaScope === 'upstream_minute' &&
      typeof errMeta.retryAfterSeconds === 'number' &&
      errMeta.retryAfterSeconds > 0 &&
      errMeta.retryAfterSeconds <= 120;
    return {
      kind: 'quota_exceeded',
      title: isShortWait
        ? `Hệ thống AI tạm giãn nhịp (${errMeta.retryAfterSeconds}s)`
        : 'Đã chạm hạn mức sử dụng AI',
      message:
        rawMessage ||
        'Hệ thống đã hết hạn mức gọi AI hiện tại. Em vẫn có thể tự lưu ý tưởng, chỉnh sửa, chuyển nhánh hoặc mở Thẻ kiến thức chuẩn ngoại tuyến.',
      canRetry: Boolean(errMeta?.canRetry && isShortWait),
      suggestOfflineSave: true,
    };
  }

  if (statusCode === 401 || statusCode === 403) {
    return {
      kind: 'auth_required',
      title: 'Cần kiểm tra phiên đăng nhập hoặc quyền truy cập',
      message:
        rawMessage ||
        'Phiên đăng nhập đã hết hạn hoặc tài khoản chưa đủ điều kiện gọi AI. Vui lòng đăng nhập lại (dữ liệu đã lưu không bị mất).',
      canRetry: true,
      suggestOfflineSave: true,
    };
  }

  if (lower.includes('schema') || lower.includes('json')) {
    return {
      kind: 'schema_invalid',
      title: 'Phản hồi AI chưa đúng cấu trúc chuẩn',
      message:
        'Bộ kiểm tra cấu trúc JSON đã chặn phản hồi không hợp lệ để tránh hiển thị sai lệch. Em hãy bấm Thử lại.',
      canRetry: true,
      suggestOfflineSave: false,
    };
  }

  return {
    kind: 'server_error',
    title: 'Tạm thời chưa thể kết nối dịch vụ phân tích',
    message:
      rawMessage ||
      'Máy chủ đang bận. Dữ liệu em vừa nhập vẫn được giữ nguyên; em có thể thử lại hoặc lưu ý tưởng trực tiếp.',
    canRetry: true,
    suggestOfflineSave: true,
  };
}
