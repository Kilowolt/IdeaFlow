import assert from 'node:assert/strict';
import {
  MAX_CLARIFICATION_TURNS,
  applySkipQuestionTransition,
  attachPendingAiSuggestion,
  classifyPracticeError,
  composeConciseFeedback,
  confirmAiSuggestionOnIdea,
  createSavedIdeaRecord,
  editSavedIdeaManually,
  evaluateAnswerReadiness,
  getInitialSupportLevelForNewTask,
  inferInitialIdeaOrigin,
  rejectAiSuggestionOnIdea,
  selectAdaptiveStrategy,
  validateIdeaPhrasingSchema,
  validateStage4AnalysisSchema,
  validateSupportStepSchema,
} from './practiceOrchestrator.ts';
import type {
  PracticeAdaptiveQuestion,
  PracticeThinkingBranch,
} from '../types.ts';

let passed = 0;

function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

// ---------------------------------------------------------------------------
// 1. Câu trả lời đúng & vững (correct_strong)
// ---------------------------------------------------------------------------
test('1. Correct strong answer: ready to save, no forced flaw, resets support to Level 1', () => {
  const raw = {
    relevance: { level: 'tot', comment: 'Bám sát đúng trọng tâm nghị luận về kỷ luật cá nhân.' },
    clarity: { level: 'tot', comment: 'Diễn đạt rõ ràng, mạch lạc, có câu chủ đề.' },
    depth: { level: 'tot', comment: 'Chỉ ra cơ chế hình thành thói quen bền vững.' },
    logic: { level: 'tot', comment: 'Lập luận nhân quả chặt chẽ.' },
    completeness: { level: 'tot', comment: 'Đủ ý chính cho nhánh Bản chất.' },
    unsupportedGaps: [],
    missingFoundations: [],
    qualityClass: 'correct_strong',
    strengths: 'Nêu rõ bản chất kỷ luật là tự chủ có mục đích thay vì gò bó máy móc.',
    oneFocusImprovement: '',
    ideaReadyToSave: true,
    masteredAspects: ['Bản chất của kỷ luật tự giác'],
  };

  const validated = validateStage4AnalysisSchema(raw);
  assert.equal(validated.valid, true);
  assert.ok(validated.data);

  const strategy = selectAdaptiveStrategy({
    analysis: validated.data,
    currentSupportLevel: 2,
    clarificationTurns: 1,
    remainingSlots: 1,
    hasSelfExpressionTask: true,
    hasNextQuestionReady: true,
  });

  assert.equal(strategy.recommendedAction, 'save_or_switch_branch');
  assert.equal(strategy.nextSupportLevel, 1);
  assert.equal(strategy.resetSupportOnNextTask, true);
  assert.equal(strategy.stuckEscapeTriggered, false);

  const concise = composeConciseFeedback(validated.data, strategy, 'Câu hỏi kế tiếp');
  assert.ok(concise.highlightStrength);
  assert.equal(concise.keyImprovement, null, 'Should NOT force a flaw on a strong answer');
  assert.equal(concise.ideaReadyToSave, true);
});

// ---------------------------------------------------------------------------
// 2. Câu trả lời sai / lệch trọng tâm (incorrect_off_focus)
// ---------------------------------------------------------------------------
test('2. Wrong / off-focus answer: escalates support 1 -> 2 and surfaces missing foundations', () => {
  const raw = {
    relevance: { level: 'can_bo_sung', comment: 'Đang bàn sang việc dùng mạng xã hội thay vì áp lực đồng trang lứa.' },
    clarity: { level: 'kha', comment: 'Câu văn dễ hiểu nhưng chưa đúng đối tượng nghị luận.' },
    depth: { level: 'can_bo_sung', comment: 'Chưa chạm tới cơ chế tâm lí của vấn đề.' },
    logic: { level: 'can_bo_sung', comment: 'Thiếu liên kết giữa ví dụ và yêu cầu đề bài.' },
    completeness: { level: 'can_bo_sung', comment: 'Chưa trả lời trực tiếp câu hỏi nhánh.' },
    unsupportedGaps: ['Chưa liên hệ trực tiếp tới áp lực so sánh từ bạn bè đồng trang lứa'],
    missingFoundations: ['Cách xác định đối tượng nghị luận trung tâm của đề bài'],
    qualityClass: 'incorrect_off_focus',
    strengths: 'Có ví dụ thực tế gần gũi với học sinh.',
    oneFocusImprovement: 'Hãy quay lại tập trung vào áp lực đồng trang lứa thay vì nói chung về mạng xã hội.',
    ideaReadyToSave: false,
    masteredAspects: [],
  };

  const validated = validateStage4AnalysisSchema(raw);
  assert.equal(validated.valid, true);
  assert.ok(validated.data);
  assert.equal(validated.data.missingFoundations?.length, 1);

  const strategy = selectAdaptiveStrategy({
    analysis: validated.data,
    currentSupportLevel: 1,
    clarificationTurns: 0,
    remainingSlots: 2,
    hasSelfExpressionTask: true,
    hasNextQuestionReady: true,
  });

  assert.equal(strategy.recommendedAction, 'clarify_with_escalation');
  assert.equal(strategy.nextSupportLevel, 2);
  assert.equal(strategy.clarificationTurnsAfter, 1);
  assert.equal(strategy.stuckEscapeTriggered, false);

  const concise = composeConciseFeedback(validated.data, strategy);
  assert.equal(concise.ideaReadyToSave, false);
  assert.ok(concise.keyImprovement?.includes('áp lực đồng trang lứa'));
  assert.ok(concise.nextTaskPrompt?.includes('Mức 2'));
});

// ---------------------------------------------------------------------------
// 3. Câu trả lời chung chung (vague_general) + Max-2 Clarification Escape Hatch
// ---------------------------------------------------------------------------
test('3. Vague answer escalates progressively and NEVER loops more than 2 clarification turns', () => {
  const validated = validateStage4AnalysisSchema({
    relevance: { level: 'kha', comment: 'Đúng hướng chung nhưng quá khái quát.' },
    clarity: { level: 'can_bo_sung', comment: 'Diễn đạt chung chung, chưa nêu lí do cụ thể.' },
    depth: { level: 'can_bo_sung', comment: 'Mới nêu kết luận "rất quan trọng" mà chưa giải thích vì sao.' },
    logic: { level: 'can_bo_sung', comment: 'Thiếu mắt xích nhân quả.' },
    completeness: { level: 'can_bo_sung', comment: 'Cần bổ sung cơ chế tác động.' },
    unsupportedGaps: ['Vì sao việc đọc sách giúp mở rộng tư duy?'],
    missingFoundations: ['Kỹ thuật đặt câu hỏi Vì sao để đào sâu lí lẽ'],
    qualityClass: 'vague_general',
    strengths: 'Xác định đúng hướng tích cực của vấn đề.',
    oneFocusImprovement: 'Chỉ ra một cơ chế cụ thể giải thích vì sao điều đó xảy ra.',
    ideaReadyToSave: false,
    masteredAspects: [],
  });

  assert.equal(validated.valid, true);
  assert.ok(validated.data);

  // Turn 1 (clarificationTurns = 0 -> 1, level 1 -> 2)
  const turn1 = selectAdaptiveStrategy({
    analysis: validated.data,
    currentSupportLevel: 1,
    clarificationTurns: 0,
    remainingSlots: 2,
    hasSelfExpressionTask: true,
    hasNextQuestionReady: true,
  });
  assert.equal(turn1.recommendedAction, 'clarify_with_escalation');
  assert.equal(turn1.nextSupportLevel, 2);
  assert.equal(turn1.clarificationTurnsAfter, 1);
  assert.equal(turn1.stuckEscapeTriggered, false);

  // Turn 2 (clarificationTurns = 1 -> 2, level 2 -> 3)
  const turn2 = selectAdaptiveStrategy({
    analysis: validated.data,
    currentSupportLevel: 2,
    clarificationTurns: 1,
    remainingSlots: 2,
    hasSelfExpressionTask: true,
    hasNextQuestionReady: true,
  });
  assert.equal(turn2.recommendedAction, 'clarify_with_escalation');
  assert.equal(turn2.nextSupportLevel, 3);
  assert.equal(turn2.clarificationTurnsAfter, 2);
  assert.equal(turn2.stuckEscapeTriggered, false);

  // Turn 3 (clarificationTurns === MAX_CLARIFICATION_TURNS = 2 -> MUST trigger escape hatch!)
  const turn3 = selectAdaptiveStrategy({
    analysis: validated.data,
    currentSupportLevel: 3,
    clarificationTurns: MAX_CLARIFICATION_TURNS,
    remainingSlots: 2,
    hasSelfExpressionTask: true,
    hasNextQuestionReady: true,
  });
  assert.equal(turn3.recommendedAction, 'offer_knowledge_or_pivot');
  assert.equal(turn3.stuckEscapeTriggered, true);
  assert.equal(turn3.nextSupportLevel, 4);
  assert.equal(turn3.resetSupportOnNextTask, true);

  const concise = composeConciseFeedback(validated.data, turn3);
  assert.ok(concise.nextTaskPrompt?.includes('thẻ kiến thức nền tảng'));
});

// ---------------------------------------------------------------------------
// 4. Câu trả lời có chiều sâu (deep_insightful)
// ---------------------------------------------------------------------------
test('4. Deep insightful answer: celebrates strength, does not force flaws, resets support', () => {
  const validated = validateStage4AnalysisSchema({
    relevance: { level: 'tot', comment: 'Đi thẳng vào cốt lõi mâu thuẫn giữa tiện lợi công nghệ và năng lực tự tư duy.' },
    clarity: { level: 'tot', comment: 'Thuật ngữ chính xác, cấu trúc mạch lạc.' },
    depth: { level: 'tot', comment: 'Phân tích rõ ranh giới điều kiện khi công cụ hỗ trợ trở thành lệ thuộc.' },
    logic: { level: 'tot', comment: 'Chuyển ý logic từ cơ chế nhận thức sang hệ quả dài hạn.' },
    completeness: { level: 'tot', comment: 'Bao quát cả nguyên nhân lẫn điều kiện giới hạn.' },
    unsupportedGaps: [],
    missingFoundations: [],
    qualityClass: 'deep_insightful',
    strengths: 'Phân biệt sắc bén giữa "sử dụng AI để mở rộng góc nhìn" và "ủy thác quá trình tư duy".',
    oneFocusImprovement: null,
    ideaReadyToSave: true,
    masteredAspects: ['Cơ chế lệ thuộc nhận thức', 'Ranh giới điều kiện sử dụng công nghệ'],
  });

  assert.equal(validated.valid, true);
  assert.ok(validated.data);

  const strategy = selectAdaptiveStrategy({
    analysis: validated.data,
    currentSupportLevel: 3,
    clarificationTurns: 0,
    remainingSlots: 0,
    hasSelfExpressionTask: true,
    hasNextQuestionReady: false,
  });

  assert.equal(strategy.recommendedAction, 'save_or_switch_branch');
  assert.equal(strategy.nextSupportLevel, getInitialSupportLevelForNewTask());
  assert.equal(strategy.resetSupportOnNextTask, true);

  const concise = composeConciseFeedback(validated.data, strategy);
  assert.ok(concise.highlightStrength?.includes('Phân biệt sắc bén'));
  assert.equal(concise.keyImprovement, null);
  assert.equal(concise.ideaReadyToSave, true);
});

// ---------------------------------------------------------------------------
// 5. Câu trả lời có quan điểm khác biệt nhưng hợp lí (different_valid_stance)
// ---------------------------------------------------------------------------
test('5. Different valid personal stance: respected as valid and ready to save, never marked wrong', () => {
  const validated = validateStage4AnalysisSchema({
    relevance: { level: 'tot', comment: 'Bám sát đề bài về thất bại và thành công.' },
    clarity: { level: 'tot', comment: 'Lập trường cá nhân rõ ràng, dứt khoát.' },
    depth: { level: 'tot', comment: 'Đặt lại giả định phổ biến rằng mọi thất bại đều tự động tạo ra bài học.' },
    logic: { level: 'tot', comment: 'Chứng minh được vai trò của sự phản tư sau thất bại.' },
    completeness: { level: 'kha', comment: 'Đủ sức thuyết phục cho một góc nhìn phản biện độc lập.' },
    unsupportedGaps: [],
    missingFoundations: [],
    qualityClass: 'different_valid_stance',
    strengths: 'Quan điểm phản biện sắc sảo: thất bại chỉ có giá trị khi đi kèm phân tích sai lầm.',
    oneFocusImprovement: null,
    ideaReadyToSave: true,
    masteredAspects: ['Phản biện điều kiện của thất bại'],
  });

  assert.equal(validated.valid, true);
  assert.ok(validated.data);

  const readiness = evaluateAnswerReadiness(validated.data);
  assert.equal(readiness.isStrongOrReady, true);
  assert.equal(readiness.isStruggling, false);

  const strategy = selectAdaptiveStrategy({
    analysis: validated.data,
    currentSupportLevel: 1,
    clarificationTurns: 0,
    remainingSlots: 1,
    hasSelfExpressionTask: true,
    hasNextQuestionReady: true,
  });

  assert.equal(strategy.recommendedAction, 'save_or_switch_branch');
  assert.equal(strategy.stuckEscapeTriggered, false);

  const concise = composeConciseFeedback(validated.data, strategy);
  assert.equal(concise.keyImprovement, null);
  assert.equal(concise.ideaReadyToSave, true);
});

// ---------------------------------------------------------------------------
// 6. Người học bỏ qua câu hỏi (applySkipQuestionTransition)
// ---------------------------------------------------------------------------
test('6. Skipping a question preserves previous answers and resets support level to 1', () => {
  const answeredQ: PracticeAdaptiveQuestion = {
    id: 'q1',
    questionType: 'idea_formation',
    format: 'short_answer',
    prompt: 'Bản chất của vấn đề là gì?',
    hint: 'Gợi ý mở',
    studentResponseText: 'Ý tưởng đã trả lời trước đó.',
    supportLevel: 2,
    clarificationTurns: 0,
    analysis: {
      relevance: { level: 'tot', comment: 'Tốt' },
      clarity: { level: 'tot', comment: 'Tốt' },
      depth: { level: 'tot', comment: 'Tốt' },
      logic: { level: 'tot', comment: 'Tốt' },
      completeness: { level: 'tot', comment: 'Tốt' },
      unsupportedGaps: [],
      missingFoundations: [],
      strengths: 'Tốt',
      oneFocusImprovement: null,
      masteredAspects: [],
      analyzedAt: '2026-01-01T00:00:00.000Z',
    },
  };

  const stuckQ: PracticeAdaptiveQuestion = {
    id: 'q2',
    questionType: 'counterargument',
    format: 'short_answer',
    prompt: 'Giới hạn của quan điểm này ở đâu?',
    hint: 'Thử xét ngoại lệ',
    supportLevel: 3,
    clarificationTurns: 2,
  };

  const replacementQ: PracticeAdaptiveQuestion = {
    id: 'q3',
    questionType: 'condition_limit',
    format: 'short_answer',
    prompt: 'Trong điều kiện nào ý kiến này phát huy tác dụng mạnh nhất?',
    hint: 'Xét hoàn cảnh thực tế',
  };

  const branch: PracticeThinkingBranch = {
    id: 'b1',
    direction: 'ban_chat',
    title: 'Bản chất vấn đề nằm ở đâu?',
    guidingHint: 'Khám phá lõi khái niệm',
    whyRelevant: 'Giúp định nghĩa rõ phạm vi tranh luận',
    status: 'in_progress',
    targetQuestionCount: 3,
    questions: [answeredQ, stuckQ],
  };

  const { updatedBranch, resetSupportLevel } = applySkipQuestionTransition(
    branch,
    'q2',
    replacementQ
  );

  assert.equal(resetSupportLevel, 1);
  assert.equal(updatedBranch.questions.length, 3);
  assert.equal(updatedBranch.questions[0].studentResponseText, 'Ý tưởng đã trả lời trước đó.');
  assert.equal(updatedBranch.questions[1].skipped, true);
  assert.equal(updatedBranch.questions[1].clarificationTurns, 0);
  assert.equal(updatedBranch.questions[2].id, 'q3');
  assert.equal(updatedBranch.questions[2].supportLevel, 1);
  assert.equal(updatedBranch.status, 'in_progress');
});

// ---------------------------------------------------------------------------
// 7. Giai đoạn 6 — Lưu ý tưởng, gắn nhãn nguồn gốc & lịch sử thay đổi
// ---------------------------------------------------------------------------
test('7. Stage 6 authorship attribution, non-overwrite invariant, and immutable version history', () => {
  // 7a. Origin inference
  const independentQ: PracticeAdaptiveQuestion = {
    id: 'q-ind',
    questionType: 'idea_formation',
    format: 'short_answer',
    prompt: 'Nêu quan điểm của em',
    hint: 'Gợi ý mở',
    supportLevel: 1,
    supportHistory: [],
  };
  assert.equal(inferInitialIdeaOrigin(independentQ), 'student_independent');

  const guidedQ: PracticeAdaptiveQuestion = {
    id: 'q-guided',
    questionType: 'deepen_reasoning',
    format: 'short_answer',
    prompt: 'Vì sao cơ chế này xảy ra?',
    hint: 'Xét cơ chế nhân quả',
    supportLevel: 2,
    supportHistory: [
      {
        level: 2,
        label: 'Câu hỏi định hướng cụ thể',
        content: 'Thử xét tác động lên động lực học tập.',
        requestedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
  };
  assert.equal(inferInitialIdeaOrigin(guidedQ), 'after_guiding_question');

  // 7b. Create verbatim record (and ensure fresh save cannot silently be labeled ai_suggested_confirmed)
  const idea = createSavedIdeaRecord({
    branchId: 'b1',
    branchDirection: 'nguyen_nhan',
    branchTitle: 'Vì sao hiện tượng này ngày càng phổ biến?',
    questionId: 'q-ind',
    questionPrompt: independentQ.prompt,
    text: 'Học sinh dễ so sánh mình với hình ảnh đã qua chọn lọc trên mạng.',
    origin: 'student_independent',
    nowIso: '2026-01-01T00:00:00.000Z',
  });

  assert.equal(idea.origin, 'student_independent');
  assert.equal(idea.currentText, idea.originalText);
  assert.equal(idea.history.length, 1);

  // Guard against mis-labeling fresh save as AI confirmed
  const guardedIdea = createSavedIdeaRecord({
    branchId: 'b1',
    branchDirection: 'nguyen_nhan',
    branchTitle: 'Nguyên nhân',
    text: 'Câu do học sinh tự lưu',
    origin: 'ai_suggested_confirmed',
  });
  assert.notEqual(guardedIdea.origin, 'ai_suggested_confirmed');

  // 7c. Manual edit preserves student origin and appends history
  const edited = editSavedIdeaManually(
    idea,
    'Học sinh dễ tự ti khi liên tục so sánh bản thân với hình ảnh hoàn hảo đã qua chọn lọc trên mạng.',
    '2026-01-01T00:05:00.000Z'
  );
  assert.equal(edited.origin, 'student_independent');
  assert.equal(edited.history.length, 2);
  assert.notEqual(edited.currentText, edited.originalText);

  // 7d. Attach AI suggestion -> MUST NOT overwrite currentText or origin!
  const withPending = attachPendingAiSuggestion(
    edited,
    {
      suggestedText:
        'Việc tiếp xúc thường xuyên với những hình ảnh thành công đã qua chọn lọc trên không gian mạng dễ khiến người trẻ rơi vào vòng xoáy so sánh và tự ti.',
      rationale: 'Giữ nguyên ý em viết nhưng tăng độ chặt chẽ học thuật.',
    },
    '2026-01-01T00:06:00.000Z'
  );
  assert.equal(withPending.currentText, edited.currentText, 'AI preview MUST NOT overwrite student text');
  assert.equal(withPending.origin, 'student_independent', 'AI preview MUST NOT overwrite authorship');
  assert.equal(withPending.aiSuggestionStatus, 'pending');

  // 7e. Reject AI suggestion -> preserves student text & origin, logs rejection
  const rejected = rejectAiSuggestionOnIdea(withPending, '2026-01-01T00:07:00.000Z');
  assert.equal(rejected.currentText, edited.currentText);
  assert.equal(rejected.origin, 'student_independent');
  assert.equal(rejected.pendingAiSuggestion, null);
  assert.equal(rejected.aiSuggestionStatus, 'rejected');
  assert.equal(rejected.history.length, 3);

  // 7f. Confirm AI suggestion -> explicitly updates text, switches origin to ai_suggested_confirmed, logs history
  const confirmed = confirmAiSuggestionOnIdea(withPending, '2026-01-01T00:08:00.000Z');
  assert.equal(
    confirmed.currentText,
    'Việc tiếp xúc thường xuyên với những hình ảnh thành công đã qua chọn lọc trên không gian mạng dễ khiến người trẻ rơi vào vòng xoáy so sánh và tự ti.'
  );
  assert.equal(confirmed.origin, 'ai_suggested_confirmed');
  assert.equal(confirmed.pendingAiSuggestion, null);
  assert.equal(confirmed.aiSuggestionStatus, 'accepted');
  assert.equal(confirmed.history.length, 3);
  assert.equal(confirmed.history[2].origin, 'ai_suggested_confirmed');
});

// ---------------------------------------------------------------------------
// 8. Strict Schema Validators & Error/Quota/Offline Classification
// ---------------------------------------------------------------------------
test('8. Strict JSON schema validators reject malformed AI payloads & error classifier handles offline/quota', () => {
  // Malformed Stage 4 JSON
  assert.equal(validateStage4AnalysisSchema(null).valid, false);
  assert.equal(
    validateStage4AnalysisSchema({
      relevance: { level: 'INVALID_LEVEL', comment: 'abc' },
    }).valid,
    false
  );

  // Malformed Support Step JSON
  assert.equal(validateSupportStepSchema({ level: 9, content: 'abc' }).valid, false);
  const validSupport = validateSupportStepSchema({
    level: 3,
    content: 'Em có thể chọn một trong các hướng sau để đào sâu:',
    choices: ['Góc độ tâm lí cá nhân', 'Góc độ môi trường gia đình'],
  });
  assert.equal(validSupport.valid, true);
  assert.equal(validSupport.data?.level, 3);
  assert.equal(validSupport.data?.choices?.length, 2);

  // Malformed Phrasing JSON
  assert.equal(validateIdeaPhrasingSchema({ suggestedText: 'ngắn' }).valid, false);
  assert.equal(
    validateIdeaPhrasingSchema({
      suggestedText: 'Kỷ luật tự giác là nền tảng biến mục tiêu dài hạn thành hành động bền bỉ.',
      rationale: 'Diễn đạt cô đọng hơn.',
    }).valid,
    true
  );

  // Error classifier: offline, quota (429), auth (401), schema, generic server
  const offlineErr = classifyPracticeError(new Error('Failed to fetch'), undefined, false);
  assert.equal(offlineErr.kind, 'offline');
  assert.equal(offlineErr.suggestOfflineSave, true);

  const quotaErr = classifyPracticeError(new Error('Hết hạn mức AI hôm nay'), 429, true);
  assert.equal(quotaErr.kind, 'quota_exceeded');
  assert.equal(quotaErr.canRetry, false);
  assert.equal(quotaErr.suggestOfflineSave, true);

  const authErr = classifyPracticeError(new Error('Unauthorized'), 401, true);
  assert.equal(authErr.kind, 'auth_required');

  const schemaErr = classifyPracticeError(new Error('Invalid JSON schema'), 500, true);
  assert.equal(schemaErr.kind, 'schema_invalid');
});

console.log(`\nALL ${passed} SCENARIO TESTS PASSED.`);
