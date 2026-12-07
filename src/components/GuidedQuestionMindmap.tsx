import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Compass,
  Flag,
  GitBranch,
  Lock,
  Sparkles,
  Target,
  Unlock,
} from 'lucide-react';
import {
  STANCE_GROUPS,
  type EssayProject,
  type GuidedQuestionMap,
  type GuidedStage,
  type NodeType,
} from '../types.ts';

interface GuidedQuestionMindmapProps {
  project: EssayProject;
  isCompleted: boolean;
  isTrialMode?: boolean;
  trialAiExhausted?: boolean;
  onSaveGuidedMap: (projectId: string, guidedMap: GuidedQuestionMap) => Promise<void>;
  onGenerateAiGuidedMap?: (
    projectId: string,
    completedAnswers: Array<{ stageLabel: string; bigQuestion: string; bigAnswer: string }>
  ) => Promise<GuidedQuestionMap>;
  onExportOutlineToNodes?: (
    items: Array<{ type: NodeType; title: string; reasoning: string }>
  ) => Promise<void>;
  onReturnToDraft: () => void;
}

export function buildStarterGuidedMap(project: EssayProject): GuidedQuestionMap {
  const shortTopic =
    project.topicTitle.length > 72
      ? `${project.topicTitle.slice(0, 70)}...`
      : project.topicTitle;
  const stanceText = project.stanceGroup
    ? STANCE_GROUPS[project.stanceGroup].shortLabel
    : 'lập trường em chọn';

  const stages: GuidedStage[] = [
    {
      id: 'gs-1',
      stepIndex: 1,
      stageLabel: 'Giải thích & Lập trường',
      bigQuestion: `Bản chất cốt lõi của vấn đề "${shortTopic}" là gì và em bảo vệ lập trường nào?`,
      writingDirection: 'Trả lời xong chặng này, em sẽ có ngay Mở bài & Luận điểm chính.',
      subQuestions: [
        {
          id: 'gsq-1-1',
          question: `Vấn đề "${shortTopic}" thực chất đang nói về hiện tượng hay mâu thuẫn gì hôm nay?`,
          writingHint: 'Giải thích ngắn gọn bằng từ ngữ của em',
          answer: '',
        },
        {
          id: 'gsq-1-2',
          question: 'Ai hoặc lĩnh vực nào trong xã hội chịu tác động rõ rệt nhất?',
          writingHint: 'Nêu cụ thể 1–2 nhóm đối tượng',
          answer: '',
        },
        {
          id: 'gsq-1-3',
          question: `Theo hướng ${stanceText}, câu khẳng định chính em muốn bảo vệ xuyên suốt bài là gì?`,
          writingHint: 'Viết 1 câu lập trường rõ ràng, có điều kiện',
          answer: '',
        },
      ],
      bigAnswer: '',
      completed: false,
    },
    {
      id: 'gs-2',
      stepIndex: 2,
      stageLabel: 'Luận cứ & Dẫn chứng',
      bigQuestion: `Vì sao lập trường của em về "${shortTopic}" có cơ sở thuyết phục trong thực tế?`,
      writingDirection: 'Chặng này giúp em viết Thân bài 1 (Lý lẽ + Dẫn chứng chứng minh).',
      subQuestions: [
        {
          id: 'gsq-2-1',
          question: 'Lý do quan trọng nhất (nguyên nhân → kết quả) khiến lập trường của em đúng là gì?',
          writingHint: 'Nêu mối quan hệ nhân quả rõ ràng',
          answer: '',
        },
        {
          id: 'gsq-2-2',
          question: 'Có sự kiện, số liệu hoặc ví dụ thực tiễn nào cụ thể chứng minh cho lý do đó?',
          writingHint: 'Ghi rõ tên sự kiện, nơi chốn hoặc tổ chức',
          answer: '',
        },
        {
          id: 'gsq-2-3',
          question: 'Dẫn chứng đó làm sáng tỏ điều gì mà lý lẽ suông chưa nói hết được?',
          writingHint: 'Nối dẫn chứng quay lại bảo vệ luận điểm',
          answer: '',
        },
      ],
      bigAnswer: '',
      completed: false,
    },
    {
      id: 'gs-3',
      stepIndex: 3,
      stageLabel: 'Phản biện & Bác bỏ',
      bigQuestion: 'Ý kiến trái chiều mạnh nhất sẽ chất vấn điều gì và em phản hồi ra sao?',
      writingDirection: 'Chặng này giúp em viết đoạn Phản biện & Bác bỏ để bài viết sắc bén.',
      subQuestions: [
        {
          id: 'gsq-3-1',
          question: 'Nếu đứng ở phía ngược lại, lập luận hợp lý nhất họ có thể đưa ra là gì?',
          writingHint: 'Nhìn công tâm vào góc nhìn trái chiều',
          answer: '',
        },
        {
          id: 'gsq-3-2',
          question: 'Góc nhìn trái chiều đó còn bỏ sót yếu tố hoặc ngoại lệ quan trọng nào?',
          writingHint: 'Chỉ ra giới hạn của ý kiến đối lập',
          answer: '',
        },
        {
          id: 'gsq-3-3',
          question: 'Em đề xuất điều kiện hay cách dung hòa nào để lập trường của mình đứng vững?',
          writingHint: 'Làm chặt luận điểm bằng điều kiện cụ thể',
          answer: '',
        },
      ],
      bigAnswer: '',
      completed: false,
    },
    {
      id: 'gs-4',
      stepIndex: 4,
      stageLabel: 'Kết luận & Thông điệp',
      bigQuestion: `Từ toàn bộ lập luận trên, em đúc kết thông điệp và hành động nào cho "${shortTopic}"?`,
      writingDirection: 'Chặng cuối giúp em hoàn thiện Kết bài mạch lạc và giàu sức gợi.',
      subQuestions: [
        {
          id: 'gsq-4-1',
          question: 'Tóm gọn trong 1 ý chính, điều quan trọng nhất em muốn người đọc nhớ là gì?',
          writingHint: 'Khẳng định lại luận điểm ở tầm sâu hơn',
          answer: '',
        },
        {
          id: 'gsq-4-2',
          question: 'Mỗi cá nhân (đặc biệt là người trẻ) có thể hành động cụ thể gì ngay từ hôm nay?',
          writingHint: 'Nêu 1 việc làm thiết thực, tránh khẩu hiệu chung',
          answer: '',
        },
        {
          id: 'gsq-4-3',
          question: 'Nếu xã hội đi theo hướng em đề xuất, thay đổi tích cực nào sẽ diễn ra?',
          writingHint: 'Mở ra góc nhìn tích cực cho tương lai',
          answer: '',
        },
      ],
      bigAnswer: '',
      completed: false,
    },
  ];

  return {
    activeStageIndex: 0,
    generatedByAi: false,
    updatedAt: new Date().toISOString(),
    stages,
  };
}

export const GuidedQuestionMindmap: React.FC<GuidedQuestionMindmapProps> = ({
  project,
  isCompleted,
  trialAiExhausted = false,
  onSaveGuidedMap,
  onGenerateAiGuidedMap,
  onExportOutlineToNodes,
  onReturnToDraft,
}) => {
  const initialMap = useMemo(
    () =>
      project.guidedMap && project.guidedMap.stages.length > 0
        ? project.guidedMap
        : buildStarterGuidedMap(project),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project.id]
  );

  const [guidedMap, setGuidedMap] = useState<GuidedQuestionMap>(initialMap);
  const [selectedTarget, setSelectedTarget] = useState<'big' | string>(() => {
    const firstStage = initialMap.stages[initialMap.activeStageIndex] || initialMap.stages[0];
    const firstOpenSub = firstStage?.subQuestions.find((sq) => !sq.answer.trim());
    return firstOpenSub ? firstOpenSub.id : 'big';
  });
  const [saving, setSaving] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const next =
      project.guidedMap && project.guidedMap.stages.length > 0
        ? project.guidedMap
        : buildStarterGuidedMap(project);
    setGuidedMap(next);
    const activeSt = next.stages[next.activeStageIndex] || next.stages[0];
    const firstOpen = activeSt?.subQuestions.find((sq) => !sq.answer.trim());
    setSelectedTarget(firstOpen ? firstOpen.id : 'big');
    setError(null);
    setStatusNotice(null);
  }, [project.id]);

  // Sync incoming Firestore updates without stomping active editing
  useEffect(() => {
    if (project.guidedMap && project.guidedMap.stages.length > 0) {
      setGuidedMap((prev) =>
        project.guidedMap && project.guidedMap.updatedAt > prev.updatedAt
          ? project.guidedMap
          : prev
      );
    }
  }, [project.guidedMap]);

  const activeIndex = Math.max(
    0,
    Math.min(guidedMap.stages.length - 1, guidedMap.activeStageIndex)
  );
  const activeStage = guidedMap.stages[activeIndex] || guidedMap.stages[0];
  const answeredSubCount = activeStage.subQuestions.filter((sq) => sq.answer.trim().length > 0).length;
  const allSubsAnswered =
    activeStage.subQuestions.length > 0 && answeredSubCount === activeStage.subQuestions.length;
  const allStagesCompleted = guidedMap.stages.every((st) => st.completed);

  // Highest unlocked stage index: stage 0 is always unlocked; stage N unlocks when stage N-1 is completed
  const maxUnlockedIndex = useMemo(() => {
    let unlocked = 0;
    for (let i = 0; i < guidedMap.stages.length - 1; i += 1) {
      if (guidedMap.stages[i].completed) {
        unlocked = i + 1;
      } else {
        break;
      }
    }
    return unlocked;
  }, [guidedMap.stages]);

  const selectedSubQuestion = useMemo(() => {
    if (selectedTarget === 'big') return null;
    return activeStage.subQuestions.find((sq) => sq.id === selectedTarget) || null;
  }, [activeStage.subQuestions, selectedTarget]);

  const persistGuidedMap = async (nextMap: GuidedQuestionMap, notice?: string) => {
    const stamped: GuidedQuestionMap = {
      ...nextMap,
      updatedAt: new Date().toISOString(),
    };
    setGuidedMap(stamped);
    if (isCompleted) return;
    setSaving(true);
    setError(null);
    try {
      await onSaveGuidedMap(project.id, stamped);
      if (notice) setStatusNotice(notice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa thể lưu Sơ đồ Câu hỏi lúc này.');
    } finally {
      setSaving(false);
    }
  };

  const handleSelectStage = (idx: number) => {
    if (idx > maxUnlockedIndex) return;
    const targetStage = guidedMap.stages[idx];
    if (!targetStage) return;
    const nextMap: GuidedQuestionMap = {
      ...guidedMap,
      activeStageIndex: idx,
    };
    setGuidedMap(nextMap);
    const firstOpen = targetStage.subQuestions.find((sq) => !sq.answer.trim());
    setSelectedTarget(firstOpen ? firstOpen.id : 'big');
    setStatusNotice(null);
  };

  const handleSubAnswerChange = (subId: string, value: string) => {
    setGuidedMap((prev) => ({
      ...prev,
      stages: prev.stages.map((st, idx) =>
        idx !== activeIndex
          ? st
          : {
              ...st,
              subQuestions: st.subQuestions.map((sq) =>
                sq.id === subId ? { ...sq, answer: value } : sq
              ),
            }
      ),
    }));
  };

  const handleBigAnswerChange = (value: string) => {
    setGuidedMap((prev) => ({
      ...prev,
      stages: prev.stages.map((st, idx) =>
        idx !== activeIndex ? st : { ...st, bigAnswer: value }
      ),
    }));
  };

  const handleSaveSubAnswerAndNext = async () => {
    if (!selectedSubQuestion) return;
    const nextUnanswered = activeStage.subQuestions.find(
      (sq) => sq.id !== selectedSubQuestion.id && !sq.answer.trim()
    );
    const willUnlockBig =
      selectedSubQuestion.answer.trim().length > 0 && !nextUnanswered;

    await persistGuidedMap(
      guidedMap,
      willUnlockBig
        ? 'Đã hoàn thành tất cả câu hỏi nhỏ — mở khóa trả lời Câu hỏi Lớn!'
        : 'Đã lưu câu trả lời.'
    );

    if (nextUnanswered) {
      setSelectedTarget(nextUnanswered.id);
    } else if (willUnlockBig) {
      setSelectedTarget('big');
    }
  };

  const handleCompleteBigQuestionAndAdvance = async () => {
    if (!allSubsAnswered) {
      setError('Em cần trả lời hết các câu hỏi nhỏ trước khi chốt Câu hỏi Lớn.');
      return;
    }
    if (!activeStage.bigAnswer.trim()) {
      setError('Hãy nhập câu trả lời tổng hợp cho Câu hỏi Lớn trước khi đi tiếp.');
      return;
    }

    const isLastStage = activeIndex >= guidedMap.stages.length - 1;
    const nextStageIndex = isLastStage ? activeIndex : activeIndex + 1;

    const nextStages = guidedMap.stages.map((st, idx) =>
      idx === activeIndex ? { ...st, completed: true } : st
    );

    const nextMap: GuidedQuestionMap = {
      ...guidedMap,
      activeStageIndex: nextStageIndex,
      stages: nextStages,
    };

    await persistGuidedMap(
      nextMap,
      isLastStage
        ? 'Chúc mừng em đã hoàn thành toàn bộ sơ đồ dẫn dắt tới Kết luận!'
        : `Đã xong Chặng ${activeIndex + 1} — chuyển sang Câu hỏi Lớn Chặng ${nextStageIndex + 1}!`
    );

    if (!isLastStage) {
      const nextStage = nextStages[nextStageIndex];
      const firstOpen = nextStage?.subQuestions.find((sq) => !sq.answer.trim());
      setSelectedTarget(firstOpen ? firstOpen.id : 'big');
    }
  };

  const handleGenerateWithAi = async () => {
    if (!onGenerateAiGuidedMap || isCompleted || aiLoading || trialAiExhausted) return;
    setAiLoading(true);
    setError(null);
    setStatusNotice(null);
    try {
      const completedAnswers = guidedMap.stages
        .filter((st) => st.completed && st.bigAnswer.trim())
        .map((st) => ({
          stageLabel: st.stageLabel,
          bigQuestion: st.bigQuestion,
          bigAnswer: st.bigAnswer,
        }));

      const generated = await onGenerateAiGuidedMap(project.id, completedAnswers);
      if (!generated.stages || generated.stages.length === 0) {
        throw new Error('AI chưa tạo được danh sách câu hỏi hợp lệ. Em thử lại nhé.');
      }

      // Giữ nguyên các chặng đã hoàn thành, chỉ cập nhật các chặng chưa xong theo câu hỏi AI mới
      const mergedStages: GuidedStage[] = generated.stages.map((aiStage, idx) => {
        const existing = guidedMap.stages[idx];
        if (existing && existing.completed && existing.bigAnswer.trim()) {
          return existing;
        }
        return aiStage;
      });

      const firstIncompleteIdx = mergedStages.findIndex((st) => !st.completed);
      const nextActiveIdx = firstIncompleteIdx === -1 ? 0 : firstIncompleteIdx;

      const mergedMap: GuidedQuestionMap = {
        activeStageIndex: nextActiveIdx,
        generatedByAi: true,
        updatedAt: new Date().toISOString(),
        stages: mergedStages,
      };

      await persistGuidedMap(
        mergedMap,
        'AI đã tạo bộ Câu hỏi Lớn & Câu hỏi nhỏ bám sát đúng Luận đề của em.'
      );
      const targetStage = mergedStages[nextActiveIdx];
      const firstOpen = targetStage?.subQuestions.find((sq) => !sq.answer.trim());
      setSelectedTarget(firstOpen ? firstOpen.id : 'big');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Chưa thể tạo câu hỏi dẫn dắt bằng AI lúc này.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleExportToFreeMap = async () => {
    if (!onExportOutlineToNodes || exporting || isCompleted) return;
    const completedStages = guidedMap.stages.filter((st) => st.bigAnswer.trim().length > 0);
    if (completedStages.length === 0) return;
    setExporting(true);
    setError(null);
    try {
      const nodeTypes: NodeType[] = ['thesis', 'claim', 'counterargument', 'rebuttal'];
      const items = completedStages.map((st, idx) => ({
        type: nodeTypes[idx] || 'claim',
        title: `${st.stageLabel}: ${st.bigQuestion.slice(0, 80)}`,
        reasoning: st.bigAnswer.trim(),
      }));
      await onExportOutlineToNodes(items);
      setStatusNotice('Đã chuyển các câu trả lời lớn thành nút trong Bản đồ Lập luận Tự do.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa thể chuyển sang Bản đồ Tự do.');
    } finally {
      setExporting(false);
    }
  };

  const nextStagePreview =
    activeIndex < guidedMap.stages.length - 1 ? guidedMap.stages[activeIndex + 1] : null;

  return (
    <div className="space-y-4">
      {/* Thanh lộ trình 4 Chặng dẫn tới Kết luận + nút AI tạo câu hỏi */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#B7D4DB] bg-white px-4 py-3 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {guidedMap.stages.map((stage, idx) => {
            const isCurrent = idx === activeIndex;
            const isUnlocked = idx <= maxUnlockedIndex;
            return (
              <React.Fragment key={stage.id}>
                <button
                  type="button"
                  disabled={!isUnlocked}
                  onClick={() => handleSelectStage(idx)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    isCurrent
                      ? 'border-[#2E7D96] bg-[#2E7D96] text-white shadow-xs'
                      : stage.completed
                        ? 'border-[#8FC4A3] bg-[#EFF8F2] text-[#2E6B4B] hover:bg-[#E1F1E6]'
                        : isUnlocked
                          ? 'border-[#B7D4DB] bg-[#F7FBFA] text-[#1C5D73] hover:bg-[#EAF4F6]'
                          : 'cursor-not-allowed border-[#E2ECEE] bg-[#F8FAFA] text-[#8DA5AC]'
                  }`}
                >
                  {stage.completed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  ) : !isUnlocked ? (
                    <Lock className="h-3 w-3 shrink-0" />
                  ) : (
                    <span className="font-mono text-[11px]">{idx + 1}.</span>
                  )}
                  <span>{stage.stageLabel}</span>
                </button>
                {idx < guidedMap.stages.length - 1 && (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#9AB8C0]" />
                )}
              </React.Fragment>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {saving && <span className="text-xs text-[#2E7D96]">Đang lưu...</span>}
          {!isCompleted && onGenerateAiGuidedMap && (
            <button
              type="button"
              onClick={() => void handleGenerateWithAi()}
              disabled={aiLoading || trialAiExhausted}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#8FC4A3] bg-[#EFF8F2] px-3 py-1.5 text-xs font-semibold text-[#2E6B4B] transition-colors hover:bg-[#E1F1E6] disabled:opacity-50 whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {aiLoading
                ? 'AI đang tạo câu hỏi...'
                : guidedMap.generatedByAi
                  ? 'AI làm mới câu hỏi'
                  : 'AI tạo câu hỏi theo Luận đề'}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {statusNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-[#8FC4A3] bg-[#EFF8F2] px-4 py-2.5 text-xs font-medium text-[#2E6B4B]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusNotice}</span>
        </div>
      )}

      {/* Bố cục 2 vùng: Trái = Mindmap Câu hỏi có mũi tên nối (7 cột) | Phải = Khung trả lời tập trung (5 cột) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* VÙNG TRÁI: Sơ đồ Mindmap trực quan (Luận đề -> Câu hỏi Lớn -> 3 Câu hỏi nhỏ -> Chặng tiếp theo) */}
        <section className="rounded-xl border border-[#A5CBD6] bg-[#F7FBFA] p-5 shadow-xs lg:col-span-7">
          {/* 1. Nút gốc: Luận đề */}
          <div className="flex flex-col items-center">
            <div className="w-full max-w-lg rounded-xl border border-[#2E7D96] bg-[#E8F4F7] px-4 py-2.5 text-center shadow-xs">
              <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#1C5D73]">
                <Target className="h-3.5 w-3.5" />
                <span>Luận đề bài viết</span>
              </div>
              <p className="mt-0.5 text-xs font-semibold text-[#12262B] sm:text-sm">
                {project.topicTitle}
              </p>
            </div>

            {/* Mũi tên nối Luận đề -> Câu hỏi Lớn */}
            <svg
              viewBox="0 0 120 34"
              className="h-8 w-24 shrink-0"
              aria-hidden="true"
            >
              <defs>
                <marker
                  id="guided-arrow-main"
                  markerWidth="8"
                  markerHeight="8"
                  refX="6"
                  refY="4"
                  orient="auto"
                >
                  <path d="M0,1 L7,4 L0,7 Z" fill="#2E7D96" />
                </marker>
              </defs>
              <line
                x1="60"
                y1="2"
                x2="60"
                y2="28"
                stroke="#2E7D96"
                strokeWidth="2"
                markerEnd="url(#guided-arrow-main)"
              />
            </svg>

            {/* 2. Nút trung tâm: Câu hỏi Lớn (Big Question) */}
            <button
              type="button"
              onClick={() => setSelectedTarget('big')}
              className={`w-full max-w-xl rounded-xl border-2 px-5 py-4 text-left transition-all ${
                selectedTarget === 'big'
                  ? 'border-[#2E7D96] bg-white shadow-[0_8px_24px_rgba(46,125,150,0.16)] ring-2 ring-[#2E7D96]/20'
                  : activeStage.completed
                    ? 'border-[#4A9369] bg-[#F2FAF5] hover:bg-white'
                    : allSubsAnswered
                      ? 'border-[#3B8258] bg-white shadow-xs hover:border-[#2E7D96]'
                      : 'border-[#8FC1CF] bg-white hover:border-[#2E7D96]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold">
                <span className="inline-flex items-center gap-1.5 text-[#1C5D73]">
                  <Compass className="h-3.5 w-3.5" />
                  Chặng {activeIndex + 1}/{guidedMap.stages.length} · Câu hỏi Lớn
                </span>
                {activeStage.completed ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#E5F4EB] px-2 py-0.5 text-[#1F5E3B]">
                    <CheckCircle2 className="h-3 w-3" />
                    Đã hoàn thành
                  </span>
                ) : allSubsAnswered ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#E5F4EB] px-2 py-0.5 text-[#1F5E3B]">
                    <Unlock className="h-3 w-3" />
                    Đã mở khóa trả lời
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[#9A6324]">
                    <Lock className="h-3 w-3" />
                    Xong {answeredSubCount}/{activeStage.subQuestions.length} câu nhỏ
                  </span>
                )}
              </div>

              <h3 className="mt-1.5 font-display text-sm font-semibold leading-snug text-[#12262B] sm:text-base">
                {activeStage.bigQuestion}
              </h3>

              {activeStage.bigAnswer.trim() ? (
                <p className="mt-2 line-clamp-2 rounded-lg border border-[#CFE5D7] bg-[#F4FAF6] px-3 py-1.5 text-xs text-[#243B41]">
                  <span className="font-semibold text-[#2E6B4B]">Câu trả lời lớn: </span>
                  {activeStage.bigAnswer}
                </p>
              ) : (
                <p className="mt-1.5 text-xs text-[#4B646B]">{activeStage.writingDirection}</p>
              )}
            </button>

            {/* 3. Các dây / mũi tên cong tỏa từ Câu hỏi Lớn xuống 3 Câu hỏi nhỏ */}
            <svg
              viewBox="0 0 600 68"
              preserveAspectRatio="none"
              className="hidden h-16 w-full sm:block"
              aria-hidden="true"
            >
              <defs>
                <marker
                  id="sub-arrow-idle"
                  markerWidth="7"
                  markerHeight="7"
                  refX="6"
                  refY="3.5"
                  orient="auto"
                >
                  <path d="M0,1 L6.5,3.5 L0,6 Z" fill="#7FB2C2" />
                </marker>
                <marker
                  id="sub-arrow-active"
                  markerWidth="7"
                  markerHeight="7"
                  refX="6"
                  refY="3.5"
                  orient="auto"
                >
                  <path d="M0,1 L6.5,3.5 L0,6 Z" fill="#2E7D96" />
                </marker>
                <marker
                  id="sub-arrow-done"
                  markerWidth="7"
                  markerHeight="7"
                  refX="6"
                  refY="3.5"
                  orient="auto"
                >
                  <path d="M0,1 L6.5,3.5 L0,6 Z" fill="#2E6B4B" />
                </marker>
              </defs>

              {activeStage.subQuestions.map((sq, idx) => {
                const targetXs =
                  activeStage.subQuestions.length === 1
                    ? [300]
                    : activeStage.subQuestions.length === 2
                      ? [160, 440]
                      : [100, 300, 500];
                const tx = targetXs[idx] ?? 300;
                const done = sq.answer.trim().length > 0;
                const selected = selectedTarget === sq.id;
                const stroke = done ? '#2E6B4B' : selected ? '#2E7D96' : '#7FB2C2';
                const marker = done
                  ? 'url(#sub-arrow-done)'
                  : selected
                    ? 'url(#sub-arrow-active)'
                    : 'url(#sub-arrow-idle)';
                return (
                  <path
                    key={sq.id}
                    d={`M 300 2 C 300 34, ${tx} 26, ${tx} 61`}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={selected || done ? 2.4 : 1.8}
                    strokeDasharray={done || selected ? undefined : '5 4'}
                    markerEnd={marker}
                  />
                );
              })}
            </svg>

            {/* 4. Ba nút Câu hỏi nhỏ (Sub-Questions) */}
            <div className="mt-3 grid w-full grid-cols-1 gap-3 sm:mt-0 sm:grid-cols-3">
              {activeStage.subQuestions.map((sq, idx) => {
                const answered = sq.answer.trim().length > 0;
                const selected = selectedTarget === sq.id;
                return (
                  <button
                    key={sq.id}
                    type="button"
                    onClick={() => setSelectedTarget(sq.id)}
                    className={`flex flex-col rounded-xl border p-3.5 text-left transition-all ${
                      selected
                        ? 'border-[#2E7D96] bg-white shadow-[0_6px_18px_rgba(46,125,150,0.16)] ring-2 ring-[#2E7D96]/20'
                        : answered
                          ? 'border-[#8FC4A3] bg-[#F3FAF5] hover:bg-white'
                          : 'border-[#C4DCE2] bg-white hover:border-[#2E7D96]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[11px] font-semibold">
                      <span className={answered ? 'text-[#2E6B4B]' : 'text-[#1C5D73]'}>
                        Câu nhỏ {idx + 1}
                      </span>
                      {answered ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#2E6B4B]" />
                      ) : (
                        <span className="text-[10px] font-medium text-[#7E989F]">Nhấn trả lời</span>
                      )}
                    </div>

                    <p className="mt-1.5 text-xs font-medium leading-snug text-[#12262B]">
                      {sq.question}
                    </p>

                    {answered ? (
                      <p className="mt-2 line-clamp-2 rounded-md border border-[#D4E9DC] bg-white px-2 py-1 text-[11px] text-[#2C444B]">
                        {sq.answer}
                      </p>
                    ) : (
                      <p className="mt-2 text-[11px] text-[#59747B]">{sq.writingHint}</p>
                    )}
                  </button>
                );
              })}
            </div>

            {/* 5. Mũi tên dẫn tiếp sang Câu hỏi Lớn kế tiếp / Kết luận */}
            <svg
              viewBox="0 0 120 34"
              className="h-8 w-24 shrink-0"
              aria-hidden="true"
            >
              <line
                x1="60"
                y1="2"
                x2="60"
                y2="28"
                stroke={activeStage.completed ? '#2E6B4B' : '#9AB8C0'}
                strokeWidth="2"
                strokeDasharray={activeStage.completed ? undefined : '4 4'}
                markerEnd={
                  activeStage.completed ? 'url(#sub-arrow-done)' : 'url(#sub-arrow-idle)'
                }
              />
            </svg>

            {nextStagePreview ? (
              <button
                type="button"
                disabled={!activeStage.completed}
                onClick={() => handleSelectStage(activeIndex + 1)}
                className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                  activeStage.completed
                    ? 'border-[#4A9369] bg-[#EFF8F2] text-[#2E6B4B] hover:bg-[#DFEFE4]'
                    : 'cursor-not-allowed border-dashed border-[#B7D4DB] bg-white/70 text-[#6E8991]'
                }`}
              >
                {activeStage.completed ? (
                  <ArrowRight className="h-3.5 w-3.5" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                <span>
                  Tiếp theo (Chặng {activeIndex + 2}): {nextStagePreview.stageLabel}
                </span>
              </button>
            ) : (
              <div
                className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold ${
                  allStagesCompleted
                    ? 'border-[#4A9369] bg-[#EFF8F2] text-[#2E6B4B]'
                    : 'border-dashed border-[#B7D4DB] bg-white/70 text-[#6E8991]'
                }`}
              >
                <Flag className="h-3.5 w-3.5" />
                <span>
                  {allStagesCompleted
                    ? 'Đã đi hết sơ đồ tới Kết luận!'
                    : 'Đích đến: Hoàn chỉnh Kết luận'}
                </span>
              </div>
            )}
          </div>
        </section>

        {/* VÙNG PHẢI: Khung trả lời tập trung cho Câu hỏi đang chọn (5 cột) */}
        <aside className="flex flex-col gap-4 lg:col-span-5">
          {selectedSubQuestion ? (
            <div className="rounded-xl border border-[#A5CBD6] bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#1C5D73]">
                <span>
                  Câu hỏi nhỏ{' '}
                  {activeStage.subQuestions.findIndex((q) => q.id === selectedSubQuestion.id) + 1}/
                  {activeStage.subQuestions.length}
                </span>
                <span className="font-mono text-[11px] text-[#2E6B4B] tabular-nums">
                  {answeredSubCount}/{activeStage.subQuestions.length} đã trả lời
                </span>
              </div>

              <h3 className="mt-2 font-display text-base font-semibold leading-snug text-[#12262B]">
                {selectedSubQuestion.question}
              </h3>

              {selectedSubQuestion.writingHint && (
                <p className="mt-1.5 text-xs text-[#4B646B]">
                  Gợi ý: {selectedSubQuestion.writingHint}
                </p>
              )}

              <textarea
                rows={5}
                value={selectedSubQuestion.answer}
                readOnly={isCompleted}
                maxLength={600}
                onChange={(e) => handleSubAnswerChange(selectedSubQuestion.id, e.target.value)}
                placeholder="Viết câu trả lời ngắn gọn theo ý của em..."
                className="mt-3 w-full rounded-lg border border-[#B7D4DB] bg-[#FAFDFD] px-3.5 py-2.5 text-sm leading-relaxed text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:bg-white focus:outline-none"
              />

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedTarget('big')}
                  className="text-xs font-medium text-[#4B646B] hover:text-[#1C5D73]"
                >
                  Xem Câu hỏi Lớn
                </button>
                {!isCompleted && (
                  <button
                    type="button"
                    disabled={saving || !selectedSubQuestion.answer.trim()}
                    onClick={() => void handleSaveSubAnswerAndNext()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E7D96] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#23657B] disabled:opacity-50"
                  >
                    <span>
                      {saving
                        ? 'Đang lưu...'
                        : activeStage.subQuestions.some(
                              (q) => q.id !== selectedSubQuestion.id && !q.answer.trim()
                            )
                          ? 'Lưu & Sang câu nhỏ tiếp'
                          : 'Lưu & Mở Câu hỏi Lớn'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-[#A5CBD6] bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                <span className="text-[#1C5D73]">
                  Câu hỏi Lớn · Chặng {activeIndex + 1} ({activeStage.stageLabel})
                </span>
                {allSubsAnswered ? (
                  <span className="inline-flex items-center gap-1 text-[#2E6B4B]">
                    <Unlock className="h-3.5 w-3.5" />
                    Đã mở khóa
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[#9A6324]">
                    <Lock className="h-3.5 w-3.5" />
                    Còn {activeStage.subQuestions.length - answeredSubCount} câu nhỏ
                  </span>
                )}
              </div>

              <h3 className="mt-2 font-display text-base font-semibold leading-snug text-[#12262B]">
                {activeStage.bigQuestion}
              </h3>

              <p className="mt-1 text-xs text-[#4B646B]">{activeStage.writingDirection}</p>

              {!allSubsAnswered ? (
                <div className="mt-4 space-y-2 rounded-xl border border-[#E5CFA6] bg-[#FCF9F2] p-3.5">
                  <p className="text-xs font-semibold text-[#8A561E]">
                    Trả lời hết {activeStage.subQuestions.length} câu hỏi nhỏ trước để gom đủ ý:
                  </p>
                  <div className="space-y-1.5">
                    {activeStage.subQuestions.map((sq, idx) => {
                      const done = sq.answer.trim().length > 0;
                      return (
                        <button
                          key={sq.id}
                          type="button"
                          onClick={() => setSelectedTarget(sq.id)}
                          className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#E6D7BA] bg-white px-3 py-2 text-left text-xs hover:border-[#2E7D96]"
                        >
                          <span className={done ? 'text-[#2E6B4B] line-through' : 'text-[#172B30]'}>
                            {idx + 1}. {sq.question}
                          </span>
                          {done ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#2E6B4B]" />
                          ) : (
                            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#2E7D96]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <>
                  {/* Tóm tắt 3 ý nhỏ vừa trả lời để học sinh dễ ghép thành câu trả lời lớn */}
                  <div className="mt-3 space-y-1.5 rounded-lg border border-[#DCEBED] bg-[#F7FBFA] p-3 text-xs">
                    <div className="font-semibold text-[#1C5D73]">
                      Các ý nhỏ em vừa trả lời:
                    </div>
                    {activeStage.subQuestions.map((sq, idx) => (
                      <div key={sq.id} className="text-[#2C444B]">
                        <span className="font-semibold text-[#2E6B4B]">{idx + 1}.</span>{' '}
                        {sq.answer}
                      </div>
                    ))}
                  </div>

                  <textarea
                    rows={5}
                    value={activeStage.bigAnswer}
                    readOnly={isCompleted}
                    maxLength={1200}
                    onChange={(e) => handleBigAnswerChange(e.target.value)}
                    placeholder="Tổng hợp 3 câu trả lời nhỏ trên thành câu trả lời hoàn chỉnh cho Câu hỏi Lớn này..."
                    className="mt-3 w-full rounded-lg border border-[#8FC4A3] bg-white px-3.5 py-2.5 text-sm leading-relaxed text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
                  />

                  {!isCompleted && (
                    <div className="mt-3 flex justify-end">
                      <button
                        type="button"
                        disabled={saving || !activeStage.bigAnswer.trim()}
                        onClick={() => void handleCompleteBigQuestionAndAdvance()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#4A9369] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#3A7B56] disabled:opacity-50"
                      >
                        <span>
                          {saving
                            ? 'Đang lưu...'
                            : activeIndex < guidedMap.stages.length - 1
                              ? `Xong & Sang Chặng ${activeIndex + 2}`
                              : 'Hoàn thành Kết luận'}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Bảng tổng hợp dàn ý khi đã có câu trả lời lớn -> giúp học sinh biết viết gì tiếp */}
          {guidedMap.stages.some((st) => st.bigAnswer.trim().length > 0) && (
            <div className="rounded-xl border border-[#8FC4A3] bg-[#F4FAF6] p-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-sm font-semibold text-[#1F5E3B]">
                  Dàn ý em đã xây dựng ({guidedMap.stages.filter((s) => s.completed).length}/
                  {guidedMap.stages.length} chặng)
                </h4>
              </div>
              <div className="mt-2.5 space-y-2 text-xs">
                {guidedMap.stages
                  .filter((st) => st.bigAnswer.trim().length > 0)
                  .map((st) => (
                    <div
                      key={st.id}
                      className="rounded-lg border border-[#D4E9DC] bg-white px-3 py-2"
                    >
                      <div className="font-semibold text-[#1C5D73]">
                        {st.stepIndex}. {st.stageLabel}
                      </div>
                      <p className="mt-0.5 text-[#2C444B]">{st.bigAnswer}</p>
                    </div>
                  ))}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {onExportOutlineToNodes && !isCompleted && (
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => void handleExportToFreeMap()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#8FC4A3] bg-white px-3 py-1.5 text-xs font-semibold text-[#2E6B4B] hover:bg-[#EAF5EE] disabled:opacity-50"
                  >
                    <GitBranch className="h-3.5 w-3.5" />
                    {exporting ? 'Đang chuyển...' : 'Đưa sang Bản đồ Tự do'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onReturnToDraft}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E7D96] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#23657B]"
                >
                  <span>Về Góc Viết bài</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
