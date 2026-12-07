import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Compass, Lightbulb, PenLine, Scale, Sparkles, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { STANCE_GROUPS, TRIAL_LIMITS, type StanceGroup, type SuggestedTopicItem } from '../types.ts';

interface PresetTopic {
  title: string;
  category: string;
  prompt: string;
}

const PRESET_TOPICS: PresetTopic[] = [
  {
    title: 'Minh bạch thuật toán tuyển dụng nhân sự',
    category: 'Lao động & AI',
    prompt:
      'Pháp luật có nên cấm doanh nghiệp sử dụng thuật toán sàng lọc hồ sơ tự động trong tuyển dụng nếu ứng viên không được quyền kiểm tra tiêu chí đánh giá?',
  },
  {
    title: 'Thu phí giờ cao điểm tài trợ giao thông công cộng',
    category: 'Chính sách Đô thị',
    prompt:
      'Chính quyền đô thị có nên thu phí phương tiện cá nhân vào giờ cao điểm để tài trợ miễn phí vé xe buýt và tàu điện cho người thu nhập thấp?',
  },
  {
    title: 'Xác minh độ tuổi trên mạng xã hội',
    category: 'Công dân Số',
    prompt:
      'Quy định bắt buộc xác minh độ tuổi trên mạng xã hội có thực sự bảo vệ sức khỏe tinh thần vị thành niên, hay lại xâm phạm quyền riêng tư trực tuyến?',
  },
  {
    title: 'Bữa ăn học đường miễn phí từ nông sản địa phương',
    category: 'Chính sách Giáo dục',
    prompt:
      'Ngân sách giáo dục quốc gia có nên bảo đảm bữa ăn học đường miễn phí cho toàn bộ học sinh phổ thông bằng nguồn cung từ hợp tác xã địa phương?',
  },
];

const INTEREST_CHIPS = [
  { label: 'Ngẫu nhiên', value: '' },
  { label: 'AI & Công nghệ', value: 'AI, công nghệ và ảnh hưởng tới học sinh, nghề nghiệp tương lai' },
  { label: 'Giáo dục & Học đường', value: 'Giáo dục, thi cử, áp lực đồng trang lứa và kỹ năng học đường' },
  { label: 'Mạng xã hội', value: 'Mạng xã hội, tin giả, văn hóa thần tượng và quyền riêng tư số' },
  { label: 'Môi trường & Đô thị', value: 'Biến đổi khí hậu, rác thải nhựa, lối sống xanh và giao thông đô thị' },
  { label: 'Đời sống Giới trẻ', value: 'Lối sống giới trẻ, quản lý thời gian, tình nguyện và trách nhiệm cộng đồng' },
];

interface NewPromptModalProps {
  isOpen: boolean;
  mode?: 'create' | 'edit';
  defaultStudentName?: string;
  initialTopic?: {
    topicTitle: string;
    topicPrompt: string;
    topicCategory: string;
    stanceGroup?: StanceGroup;
  } | null;
  isTrialMode?: boolean;
  trialAiCallsUsed?: number;
  existingTopics?: string[];
  autoOpenSuggester?: boolean;
  onSuggestTopics?: (interestOrArea: string, existingTopics: string[]) => Promise<SuggestedTopicItem[]>;
  onClose: () => void;
  onCreate: (payload: {
    studentName: string;
    topicTitle: string;
    topicPrompt: string;
    topicCategory: string;
    stanceGroup: StanceGroup;
    initialThesis: string;
  }) => Promise<void>;
}

export const NewPromptModal: React.FC<NewPromptModalProps> = ({
  isOpen,
  mode = 'create',
  defaultStudentName = '',
  initialTopic = null,
  isTrialMode = false,
  trialAiCallsUsed = 0,
  existingTopics = [],
  autoOpenSuggester = false,
  onSuggestTopics,
  onClose,
  onCreate,
}) => {
  const [studentName, setStudentName] = useState(defaultStudentName);
  const [topicTitle, setTopicTitle] = useState(PRESET_TOPICS[0].title);
  const [topicCategory, setTopicCategory] = useState(PRESET_TOPICS[0].category);
  const [topicPrompt, setTopicPrompt] = useState(PRESET_TOPICS[0].prompt);
  const [initialThesis, setInitialThesis] = useState('');
  const [stanceGroup, setStanceGroup] = useState<StanceGroup>('agree');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Trạng thái gợi ý chủ đề bằng AI khi học sinh chưa biết viết gì
  const [showSuggester, setShowSuggester] = useState(false);
  const [selectedChip, setSelectedChip] = useState<string>('Ngẫu nhiên');
  const [customInterest, setCustomInterest] = useState('');
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [suggestError, setSuggestError] = useState<string | null>(null);
  const [suggestedTopics, setSuggestedTopics] = useState<SuggestedTopicItem[]>([]);
  const [activeSuggestedId, setActiveSuggestedId] = useState<string | null>(null);

  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const trialAiExhausted = isTrialMode && trialAiCallsUsed >= TRIAL_LIMITS.maxAiCalls;

  useEffect(() => {
    if (!isOpen) return;
    setStudentName(defaultStudentName);
    if (mode === 'edit' && initialTopic) {
      setTopicTitle(initialTopic.topicTitle);
      setTopicCategory(initialTopic.topicCategory);
      setTopicPrompt(initialTopic.topicPrompt);
      setStanceGroup(initialTopic.stanceGroup || 'agree');
      setInitialThesis('');
    } else {
      setTopicTitle(PRESET_TOPICS[0].title);
      setTopicCategory(PRESET_TOPICS[0].category);
      setTopicPrompt(PRESET_TOPICS[0].prompt);
      setStanceGroup('agree');
      setInitialThesis('');
    }
    setShowSuggester(Boolean(autoOpenSuggester));
    setSuggestError(null);
    setActiveSuggestedId(null);
    setError(null);
  }, [isOpen, mode, defaultStudentName, initialTopic, autoOpenSuggester]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  const isPresetActive = PRESET_TOPICS.some((preset) => preset.title === topicTitle);
  const activeSuggestedTopic =
    suggestedTopics.find((item) => item.id === activeSuggestedId) || null;

  const handleSelectPreset = (preset: PresetTopic) => {
    setTopicTitle(preset.title);
    setTopicCategory(preset.category);
    setTopicPrompt(preset.prompt);
    setActiveSuggestedId(null);
    setError(null);
  };

  const handleSelectSuggestedTopic = (item: SuggestedTopicItem) => {
    setTopicTitle(item.title);
    setTopicCategory(item.category);
    setTopicPrompt(item.prompt);
    setActiveSuggestedId(item.id);
    setError(null);
  };

  const handleClearPresetToCustom = () => {
    setTopicTitle('');
    setTopicCategory('');
    setTopicPrompt('');
    setActiveSuggestedId(null);
    setError(null);
    requestAnimationFrame(() => {
      titleInputRef.current?.focus();
    });
  };

  const handleGenerateTopicIdeas = async () => {
    if (!onSuggestTopics) return;
    if (trialAiExhausted) {
      setSuggestError(
        `Đã dùng hết ${TRIAL_LIMITS.maxAiCalls}/${TRIAL_LIMITS.maxAiCalls} lượt AI dùng thử. Em vẫn có thể chọn 4 chủ đề mẫu miễn phí hoặc tự nhập đề tài bên dưới.`
      );
      return;
    }
    setSuggestLoading(true);
    setSuggestError(null);
    try {
      const chipMeta = INTEREST_CHIPS.find((c) => c.label === selectedChip);
      const interestText = customInterest.trim() || chipMeta?.value || '';
      const avoidTitles = [
        ...existingTopics,
        ...PRESET_TOPICS.map((p) => p.title),
        ...suggestedTopics.map((s) => s.title),
      ];
      const results = await onSuggestTopics(interestText, avoidTitles);
      setSuggestedTopics(results);
      if (results.length > 0) {
        handleSelectSuggestedTopic(results[0]);
      }
    } catch (err) {
      setSuggestError(
        err instanceof Error ? err.message : 'Hiện chưa thể gợi ý chủ đề mới bằng AI.'
      );
    } finally {
      setSuggestLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topicTitle.trim() || !topicPrompt.trim()) {
      setError('Vui lòng nhập đầy đủ tiêu đề chủ đề và câu hỏi nghị luận.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onCreate({
        studentName: studentName.trim() || 'Hoàng Minh Khang',
        topicTitle: topicTitle.trim(),
        topicPrompt: topicPrompt.trim(),
        topicCategory: topicCategory.trim() || 'Chính sách Xã hội',
        stanceGroup,
        initialThesis: initialThesis.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu đề tài bài viết.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#12262B]/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-prompt-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#9CC7D4] bg-white text-[#172B30] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1.5 w-full shrink-0 bg-gradient-to-r from-[#4B97B0] via-[#68A880] to-[#4B97B0]" />
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#DCEBED] px-6 py-4">
          <div>
            <h2 id="new-prompt-title" className="font-display text-xl font-semibold text-[#12262B]">
              {mode === 'edit'
                ? 'Đổi Đề tài Nghị luận Xã hội'
                : 'Khởi tạo Đề tài Nghị luận Xã hội Mới'}
            </h2>
            <p className="mt-0.5 text-sm text-[#4B646B]">
              Chọn đề tài gợi ý, nhờ AI đề xuất chủ đề mới khi chưa biết viết gì, hoặc tự nhập câu hỏi riêng.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#B7D4DB] bg-white px-3 py-1.5 text-xs font-semibold text-[#3C5860] transition-colors hover:bg-[#EAF4F6] hover:text-[#1C5D73] disabled:opacity-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Quay lại
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-lg p-2 text-[#59747B] transition-colors hover:bg-[#EAF4F6] hover:text-[#1C5D73] focus-visible:outline-2 focus-visible:outline-[#2E7D96] disabled:opacity-50"
              aria-label="Đóng hộp thoại"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {/* Gợi ý chủ đề bằng AI khi học sinh chưa biết viết về đề tài nào */}
            {onSuggestTopics && (
              <div className="rounded-xl border border-[#8FC4A3] bg-[#F4FAF6] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Lightbulb className="h-4 w-4 text-[#2E6B4B]" />
                    <span className="text-xs font-semibold text-[#2E6B4B]">
                      Chưa biết viết gì? Nhờ AI gợi ý chủ đề phù hợp
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSuggester((v) => !v)}
                    className="rounded-md border border-[#82B896] bg-white px-2.5 py-1 text-xs font-semibold text-[#2E6B4B] transition-colors hover:bg-[#E1F0E5]"
                  >
                    {showSuggester ? 'Thu gọn' : 'Mở gợi ý chủ đề AI'}
                  </button>
                </div>

                {showSuggester && (
                  <div className="mt-3 space-y-3 border-t border-[#CFE5D7] pt-3">
                    <div className="flex flex-wrap gap-1.5">
                      {INTEREST_CHIPS.map((chip) => {
                        const active = selectedChip === chip.label && !customInterest.trim();
                        return (
                          <button
                            key={chip.label}
                            type="button"
                            onClick={() => {
                              setSelectedChip(chip.label);
                              setCustomInterest('');
                            }}
                            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                              active
                                ? 'border-[#2E6B4B] bg-[#2E6B4B] text-white'
                                : 'border-[#A3CEB2] bg-white text-[#2E6B4B] hover:bg-[#E5F2EA]'
                            }`}
                          >
                            {chip.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={customInterest}
                        onChange={(e) => setCustomInterest(e.target.value)}
                        placeholder="Hoặc gõ chủ đề/mối quan tâm em thích (VD: áp lực điểm số, thể thao điện tử, AI làm bài tập...)"
                        className="flex-1 rounded-lg border border-[#A3CEB2] bg-white px-3 py-1.5 text-xs text-[#172B30] placeholder:text-[#7E989F] focus:border-[#2E6B4B] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={suggestLoading || trialAiExhausted}
                        onClick={() => void handleGenerateTopicIdeas()}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2E6B4B] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#24573C] disabled:opacity-50 whitespace-nowrap"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {suggestLoading
                          ? 'Đang tìm chủ đề...'
                          : trialAiExhausted
                            ? 'Hết lượt AI thử'
                            : 'Gợi ý 3 chủ đề mới'}
                      </button>
                    </div>

                    {suggestError && <p className="text-xs text-rose-700">{suggestError}</p>}

                    {suggestedTopics.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[11px] font-medium text-[#357350]">
                          Nhấn vào một chủ đề bên dưới để điền tự động vào biểu mẫu:
                        </div>
                        <div className="space-y-2">
                          {suggestedTopics.map((item) => {
                            const selected = activeSuggestedId === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => handleSelectSuggestedTopic(item)}
                                className={`block w-full rounded-lg border p-3 text-left transition-colors ${
                                  selected
                                    ? 'border-[#2E6B4B] bg-white ring-2 ring-[#4A9369]/25'
                                    : 'border-[#B9DBC5] bg-white/85 hover:border-[#4A9369] hover:bg-white'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-sm font-semibold text-[#12262B]">
                                    {item.title}
                                  </span>
                                  <span className="text-[11px] font-semibold text-[#2E6B4B]">
                                    {item.category}
                                  </span>
                                </div>
                                <p className="mt-1 text-xs leading-relaxed text-[#2C444B]">
                                  {item.prompt}
                                </p>
                                {item.whyInteresting && (
                                  <p className="mt-1 text-[11px] text-[#59747B]">
                                    Vì sao dễ viết: {item.whyInteresting}
                                  </p>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {activeSuggestedTopic && activeSuggestedTopic.starterAngles.length > 0 && (
                      <div className="rounded-lg border border-[#B7D4DB] bg-white p-3">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1C5D73]">
                          <Compass className="h-3.5 w-3.5" />
                          3 hướng khởi đầu gợi mở cho đề tài vừa chọn
                        </div>
                        <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-[#3C5860]">
                          {activeSuggestedTopic.starterAngles.map((angle, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <span className="font-mono text-[11px] font-semibold text-[#2E6B4B]">
                                {idx + 1}.
                              </span>
                              <span>{angle}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#1C5D73]">
                  Chủ đề Nghị luận Gợi ý (Miễn phí)
                </div>
                <button
                  type="button"
                  onClick={handleClearPresetToCustom}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    !isPresetActive && !activeSuggestedId
                      ? 'border-[#2E7D96] bg-[#EDF6F8] text-[#1C5D73]'
                      : 'border-[#B7D4DB] bg-white text-[#3C5860] hover:bg-[#F3F9FA] hover:text-[#12262B]'
                  }`}
                >
                  <PenLine className="h-3 w-3" />
                  {isPresetActive || activeSuggestedId
                    ? 'Tự nhập chủ đề riêng (Xóa gợi ý)'
                    : 'Đang tự nhập chủ đề riêng'}
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {PRESET_TOPICS.map((preset) => {
                  const active = topicTitle === preset.title;
                  return (
                    <button
                      key={preset.title}
                      type="button"
                      onClick={() => handleSelectPreset(preset)}
                      className={`rounded-lg border px-3 py-2.5 text-left transition-colors ${
                        active
                          ? 'border-[#2E7D96] bg-[#EDF6F8] text-[#12262B]'
                          : 'border-[#C6DDE3] bg-white text-[#2C444B] hover:border-[#8FC4A3] hover:bg-[#F5FAFA]'
                      }`}
                    >
                      <div className="text-sm font-semibold leading-snug">{preset.title}</div>
                      <div className={`mt-0.5 text-xs ${active ? 'font-medium text-[#2E6B4B]' : 'text-[#59747B]'}`}>
                        {preset.category}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="student-name-input" className="block text-xs font-semibold text-[#3C5860]">
                  Họ tên Học sinh
                </label>
                <input
                  id="student-name-input"
                  type="text"
                  value={studentName}
                  readOnly={mode === 'edit'}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="VD: Hoàng Minh Khang"
                  className="mt-1.5 w-full rounded-lg border border-[#A5CBD6] bg-[#F9FCFC] px-3 py-2 text-sm text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none read-only:opacity-75"
                />
              </div>
              <div>
                <label htmlFor="topic-category-input" className="block text-xs font-semibold text-[#3C5860]">
                  Lĩnh vực Xã hội
                </label>
                <input
                  id="topic-category-input"
                  type="text"
                  value={topicCategory}
                  onChange={(e) => setTopicCategory(e.target.value)}
                  placeholder="VD: Giáo dục, Môi trường, Công dân Số..."
                  className="mt-1.5 w-full rounded-lg border border-[#A5CBD6] bg-[#F9FCFC] px-3 py-2 text-sm text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="topic-title-input" className="block text-xs font-semibold text-[#3C5860]">
                Tên Chủ đề
              </label>
              <input
                ref={titleInputRef}
                id="topic-title-input"
                type="text"
                value={topicTitle}
                onChange={(e) => setTopicTitle(e.target.value)}
                placeholder="Nhập tên đề tài nghị luận xã hội của em..."
                className="mt-1.5 w-full rounded-lg border border-[#A5CBD6] bg-[#F9FCFC] px-3 py-2 text-sm text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="topic-prompt-input" className="block text-xs font-semibold text-[#3C5860]">
                Câu hỏi Nghị luận Trung tâm
              </label>
              <textarea
                id="topic-prompt-input"
                rows={2}
                value={topicPrompt}
                onChange={(e) => setTopicPrompt(e.target.value)}
                placeholder="Đặt câu hỏi trọng tâm mà bài viết của em cần giải quyết..."
                className="mt-1.5 w-full rounded-lg border border-[#A5CBD6] bg-[#F9FCFC] px-3 py-2 text-sm text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
              />
            </div>

            {/* Chọn 1 trong 3 Nhóm Quan Điểm cho Luận đề này */}
            <div className="rounded-xl border border-[#A5CBD6] bg-[#F5FAFA] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#12262B]">
                  Chọn Nhóm Quan Điểm cho Luận đề này (Bắt buộc)
                </span>
                <span className="text-[11px] font-medium text-[#2E6B4B]">
                  Đổi linh hoạt khi viết · Thống nhất 1 nhóm khi nộp bài
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-[#4B646B]">
                Tài khoản không bị chia cố định theo nhóm. Em chọn lập trường riêng cho từng Luận đề để Giáo viên hiểu rõ hướng viết của em và AI cảnh báo kịp thời nếu bài viết bị lệch nhóm.
              </p>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {(['agree', 'disagree', 'neutral'] as StanceGroup[]).map((id) => {
                  const meta = STANCE_GROUPS[id];
                  const active = stanceGroup === id;
                  const activeClasses =
                    id === 'agree'
                      ? 'border-[#3B8258] bg-[#EAF5EE] text-[#1D4B32] shadow-xs'
                      : id === 'disagree'
                        ? 'border-rose-400 bg-rose-50 text-rose-900 shadow-xs'
                        : 'border-[#2E7D96] bg-[#E8F4F8] text-[#154A5C] shadow-xs';
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setStanceGroup(id)}
                      className={`flex flex-col items-start rounded-xl border-2 p-3 text-left transition-all ${
                        active
                          ? activeClasses
                          : 'border-[#CFE1E5] bg-white text-[#2C444B] hover:border-[#8FC1CF] hover:bg-[#F9FCFC]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-bold">
                        {id === 'agree' ? (
                          <ThumbsUp className="h-3.5 w-3.5 text-[#2E6B4B]" />
                        ) : id === 'disagree' ? (
                          <ThumbsDown className="h-3.5 w-3.5 text-rose-700" />
                        ) : (
                          <Scale className="h-3.5 w-3.5 text-[#1C5D73]" />
                        )}
                        <span>{meta.label}</span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug opacity-85">{meta.description}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {mode === 'create' && (
              <div>
                <label htmlFor="initial-thesis-input" className="block text-xs font-semibold text-[#3C5860]">
                  Ý tưởng Luận điểm Ban đầu (Không bắt buộc)
                </label>
                <textarea
                  id="initial-thesis-input"
                  rows={2}
                  value={initialThesis}
                  onChange={(e) => setInitialThesis(e.target.value)}
                  placeholder="Viết ngắn gọn quan điểm ban đầu bằng chính lời của em để khởi tạo Bản đồ lập luận..."
                  className="mt-1.5 w-full rounded-lg border border-[#A5CBD6] bg-[#F9FCFC] px-3 py-2 text-sm text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
                />
              </div>
            )}

            {error && <p className="text-sm text-rose-700">{error}</p>}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#DCEBED] bg-[#F8FCFC] px-6 py-4">
            <div className="text-xs text-[#4B646B]">
              Lập trường đang chọn:{' '}
              <span className="font-semibold text-[#12262B]">
                {STANCE_GROUPS[stanceGroup].label}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="rounded-lg border border-[#B7D4DB] bg-white px-4 py-2 text-sm font-medium text-[#3C5860] hover:bg-[#F3F9FA] disabled:opacity-50"
              >
                Hủy / Quay lại
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-gradient-to-r from-[#2E7D96] to-[#4A9369] px-5 py-2 text-sm font-semibold text-white shadow-xs transition-all hover:brightness-105 disabled:opacity-60"
              >
                {submitting
                  ? mode === 'edit'
                    ? 'Đang cập nhật...'
                    : 'Đang khởi tạo...'
                  : mode === 'edit'
                    ? 'Lưu chủ đề mới'
                    : 'Tạo không gian viết'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};


