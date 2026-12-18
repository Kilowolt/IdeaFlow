import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  BookOpen,
  Calendar,
  Check,
  Clock,
  ExternalLink,
  FileSearch,
  GitBranch,
  Globe,
  History,
  Lightbulb,
  Loader2,
  RefreshCw,
  Scale,
  Search,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import {
  STANCE_GROUPS,
  type EssayProject,
  type EvidenceCategory,
  type EvidenceExplorerCard,
  type EvidenceExplorerResult,
  type EvidenceOpinionAlignment,
  type EvidencePerspective,
  type EvidenceRecencyFilter,
  type EvidenceSourceFilter,
  type EvidenceSourceTier,
  type NodeType,
  type StanceGroup,
} from '../types.ts';

interface EvidenceExplorerProps {
  userId: string;
  activeProject?: EssayProject | null;
  isTrialMode?: boolean;
  trialAiExhausted?: boolean;
  onExploreEvidence: (params: {
    topic: string;
    stanceGroup?: StanceGroup;
    recencyFilter: EvidenceRecencyFilter;
    sourceFilter: EvidenceSourceFilter;
    forceRefresh?: boolean;
  }) => Promise<EvidenceExplorerResult>;
  onAddEvidenceToMap?: (node: {
    type: NodeType;
    title: string;
    reasoning: string;
    warrantNote?: string;
  }) => Promise<void>;
  onSwitchToMap?: () => void;
}

type ExplorerViewTab = 'all' | 'supporting' | 'opposing' | 'stats_examples' | 'sources';

const MAX_HISTORY_ITEMS = 15;

const PERSPECTIVE_META: Record<
  EvidencePerspective,
  { label: string; badgeClass: string; borderClass: string }
> = {
  supporting: {
    label: 'Ủng hộ',
    badgeClass: 'border-[#8FC4A3] bg-[#EFF8F2] text-[#1F5E3B]',
    borderClass: 'border-[#BBDAC6]',
  },
  opposing: {
    label: 'Trái chiều / Phản biện',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-900',
    borderClass: 'border-amber-200',
  },
  neutral_context: {
    label: 'Bối cảnh / Trung lập',
    badgeClass: 'border-[#A5CBD6] bg-[#EDF6F8] text-[#144B5E]',
    borderClass: 'border-[#C8DFE5]',
  },
};

const CATEGORY_LABELS: Record<EvidenceCategory, string> = {
  statistics: 'Số liệu / Thống kê',
  research_finding: 'Nghiên cứu',
  real_world_case: 'Trường hợp thực tế',
  example: 'Ví dụ đời sống',
  expert_view: 'Góc nhìn chuyên gia',
};

const SOURCE_TIER_LABELS: Record<EvidenceSourceTier, string> = {
  major_news: 'Báo chí lớn',
  academic_edu: 'Học thuật / Giáo dục',
  government_official: 'Cơ quan / Tổ chức quốc tế',
  reputable_news_org: 'Tổ chức nghiên cứu uy tín',
  general_web: 'Nguồn độc lập',
};

const SOURCE_FILTER_LABELS: Record<EvidenceSourceFilter, string> = {
  major_plus_filtered_niche: 'Báo lớn + nguồn nhỏ (góc nhìn độc đáo / tương đồng)',
  major_only: 'Chỉ báo chí lớn (Dân Trí, Tuổi Trẻ, CNN, NYT...)',
  major_plus_unique: 'Báo lớn + nguồn nhỏ có góc nhìn độc đáo',
  major_plus_similar: 'Báo lớn + nguồn nhỏ có quan điểm tương đồng',
};

const OPINION_ALIGNMENT_META: Record<
  Exclude<EvidenceOpinionAlignment, 'major_outlet'>,
  { label: string; badgeClass: string }
> = {
  unique_opinion: {
    label: 'Nguồn nhỏ · Góc nhìn độc đáo',
    badgeClass: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  },
  similar_opinion: {
    label: 'Nguồn nhỏ · Quan điểm tương đồng',
    badgeClass: 'border-[#B7D4DB] bg-[#EDF6F8] text-[#144B5E]',
  },
};

const SAMPLE_TOPICS = [
  'Cần trao cơ hội cho người trẻ trong thời đại hội nhập',
  'Học sinh sử dụng trí tuệ nhân tạo trong học tập',
  'Ảnh hưởng của video ngắn đối với thói quen đọc sâu của giới trẻ',
];

function isSafeHttpUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function validateExplorerResult(raw: unknown): EvidenceExplorerResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<EvidenceExplorerResult>;
  if (typeof obj.topic !== 'string' || !Array.isArray(obj.cards) || !Array.isArray(obj.sources)) {
    return null;
  }

  const safeSources = obj.sources.filter(
    (s) => s && typeof s.id === 'string' && typeof s.title === 'string' && isSafeHttpUrl(s.url)
  );
  const safeCards = obj.cards.filter(
    (c) =>
      c &&
      typeof c.id === 'string' &&
      typeof c.title === 'string' &&
      typeof c.summary === 'string' &&
      isSafeHttpUrl(c.originalUrl)
  );

  return {
    id: typeof obj.id === 'string' ? obj.id : `evr-${Date.now()}`,
    topic: obj.topic,
    stanceGroup: obj.stanceGroup,
    recencyFilter:
      obj.recencyFilter === 'month' || obj.recencyFilter === 'year' ? obj.recencyFilter : 'all',
    generatedQueries: Array.isArray(obj.generatedQueries) ? obj.generatedQueries : [],
    overviewNote: typeof obj.overviewNote === 'string' ? obj.overviewNote : '',
    reflectionQuestions: Array.isArray(obj.reflectionQuestions)
      ? obj.reflectionQuestions.filter((q): q is string => typeof q === 'string')
      : [],
    cards: safeCards,
    sources: safeSources,
    processedByGemini: Boolean(obj.processedByGemini),
    geminiWarning: typeof obj.geminiWarning === 'string' ? obj.geminiWarning : undefined,
    retrievedAt: typeof obj.retrievedAt === 'string' ? obj.retrievedAt : new Date().toISOString(),
  };
}

function getHistoryStorageKey(userId: string): string {
  return `ideaflow_evidence_history_v1_${userId || 'guest'}`;
}

function loadResearchHistory(userId: string): EvidenceExplorerResult[] {
  try {
    const raw = window.localStorage.getItem(getHistoryStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => validateExplorerResult(item))
      .filter((item): item is EvidenceExplorerResult => item !== null)
      .slice(0, MAX_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

function saveResearchHistory(userId: string, items: EvidenceExplorerResult[]): void {
  try {
    window.localStorage.setItem(
      getHistoryStorageKey(userId),
      JSON.stringify(items.slice(0, MAX_HISTORY_ITEMS))
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function formatVietnameseDate(isoOrYmd: string | null): string {
  if (!isoOrYmd) return 'Chưa rõ ngày đăng';
  const ymdMatch = isoOrYmd.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymdMatch) {
    return `${ymdMatch[3]}/${ymdMatch[2]}/${ymdMatch[1]}`;
  }
  const d = new Date(isoOrYmd);
  if (Number.isNaN(d.getTime())) return 'Chưa rõ ngày đăng';
  return d.toLocaleDateString('vi-VN');
}

export const EvidenceExplorer: React.FC<EvidenceExplorerProps> = ({
  userId,
  activeProject,
  trialAiExhausted = false,
  onExploreEvidence,
  onAddEvidenceToMap,
  onSwitchToMap,
}) => {
  const [topicInput, setTopicInput] = useState<string>(activeProject?.topicTitle || '');
  const [stanceFilter, setStanceFilter] = useState<StanceGroup | ''>(
    activeProject?.stanceGroup || ''
  );
  const [recencyFilter, setRecencyFilter] = useState<EvidenceRecencyFilter>('all');
  const [sourceFilter, setSourceFilter] = useState<EvidenceSourceFilter>(
    'major_plus_filtered_niche'
  );
  const [activeViewTab, setActiveViewTab] = useState<ExplorerViewTab>('all');

  const [history, setHistory] = useState<EvidenceExplorerResult[]>(() =>
    loadResearchHistory(userId)
  );
  const [currentResult, setCurrentResult] = useState<EvidenceExplorerResult | null>(
    () => loadResearchHistory(userId)[0] ?? null
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addedCardIds, setAddedCardIds] = useState<Record<string, boolean>>({});
  const [addingCardId, setAddingCardId] = useState<string | null>(null);
  const [mapNotice, setMapNotice] = useState<string | null>(null);

  useEffect(() => {
    const loaded = loadResearchHistory(userId);
    setHistory(loaded);
    setCurrentResult((prev) => prev ?? loaded[0] ?? null);
  }, [userId]);

  const supportingCards = useMemo(
    () => (currentResult?.cards || []).filter((c) => c.perspective === 'supporting'),
    [currentResult]
  );

  const opposingCards = useMemo(
    () => (currentResult?.cards || []).filter((c) => c.perspective === 'opposing'),
    [currentResult]
  );

  const statsAndExampleCards = useMemo(
    () =>
      (currentResult?.cards || []).filter(
        (c) =>
          c.category === 'statistics' ||
          c.category === 'real_world_case' ||
          c.category === 'example' ||
          Boolean(c.extractedHighlight)
      ),
    [currentResult]
  );

  const runSearch = async (options?: { topicOverride?: string; forceRefresh?: boolean }) => {
    const queryTopic = (options?.topicOverride ?? topicInput).trim();
    if (queryTopic.length < 4) {
      setError('Em hãy nhập chủ đề nghiên cứu rõ ràng hơn (ít nhất 4 ký tự).');
      return;
    }
    if (loading || trialAiExhausted) return;

    setLoading(true);
    setError(null);
    setMapNotice(null);

    try {
      const raw = await onExploreEvidence({
        topic: queryTopic,
        stanceGroup: stanceFilter || undefined,
        recencyFilter,
        sourceFilter,
        forceRefresh: options?.forceRefresh,
      });

      const validated = validateExplorerResult(raw);
      if (!validated) {
        throw new Error('Dữ liệu bằng chứng trả về chưa hợp lệ. Em vui lòng thử lại.');
      }

      setCurrentResult(validated);
      setActiveViewTab('all');
      setHistory((prev) => {
        const next = [
          validated,
          ...prev.filter(
            (item) =>
              !(
                item.topic.toLowerCase() === validated.topic.toLowerCase() &&
                item.recencyFilter === validated.recencyFilter &&
                (item.sourceFilter ?? 'major_plus_filtered_niche') ===
                  (validated.sourceFilter ?? sourceFilter)
              )
          ),
        ].slice(0, MAX_HISTORY_ITEMS);
        saveResearchHistory(userId, next);
        return next;
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tìm kiếm bằng chứng lúc này. Em vui lòng thử lại sau.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch();
  };

  const handleSelectHistoryItem = (item: EvidenceExplorerResult) => {
    setCurrentResult(item);
    setTopicInput(item.topic);
    setStanceFilter(item.stanceGroup || '');
    setRecencyFilter(item.recencyFilter);
    setSourceFilter(item.sourceFilter || 'major_plus_filtered_niche');
    setActiveViewTab('all');
    setError(null);
  };

  const handleDeleteHistoryItem = (id: string) => {
    setHistory((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveResearchHistory(userId, next);
      if (currentResult?.id === id) {
        setCurrentResult(next[0] ?? null);
      }
      return next;
    });
  };

  const handleClearHistory = () => {
    setHistory([]);
    saveResearchHistory(userId, []);
  };

  const handleExportCardToMap = async (card: EvidenceExplorerCard) => {
    if (!onAddEvidenceToMap || !activeProject || activeProject.status === 'completed') return;
    setAddingCardId(card.id);
    setMapNotice(null);
    try {
      const nodeType: NodeType = card.perspective === 'opposing' ? 'counterargument' : 'evidence';
      const dateStr = card.publicationDate ? ` (${formatVietnameseDate(card.publicationDate)})` : '';
      await onAddEvidenceToMap({
        type: nodeType,
        title: card.title.slice(0, 140),
        reasoning: `${card.summary}\nNguồn: ${card.publisher}${dateStr} — ${card.originalUrl}`.slice(
          0,
          600
        ),
        warrantNote: card.argumentConnection.slice(0, 400),
      });
      setAddedCardIds((prev) => ({ ...prev, [card.id]: true }));
      setMapNotice(
        `Đã đưa "${card.title}" vào Bản đồ lập luận (${nodeType === 'counterargument' ? 'Phản biện' : 'Dẫn chứng'}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa thể thêm bằng chứng vào Bản đồ.');
    } finally {
      setAddingCardId(null);
    }
  };

  const renderEvidenceCard = (card: EvidenceExplorerCard) => {
    const pMeta = PERSPECTIVE_META[card.perspective];
    const isAdded = Boolean(addedCardIds[card.id]);
    const isAdding = addingCardId === card.id;
    const canExportToMap =
      Boolean(onAddEvidenceToMap) &&
      Boolean(activeProject) &&
      activeProject?.status !== 'completed';

    return (
      <article
        key={card.id}
        className={`flex flex-col justify-between rounded-xl border bg-white p-4 shadow-xs transition-shadow hover:shadow-sm ${pMeta.borderClass}`}
      >
        <div className="space-y-2.5">
          {/* Badges */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${pMeta.badgeClass}`}
              >
                {card.perspective === 'supporting' ? (
                  <ThumbsUp className="h-3 w-3" />
                ) : card.perspective === 'opposing' ? (
                  <ThumbsDown className="h-3 w-3" />
                ) : (
                  <Scale className="h-3 w-3" />
                )}
                {pMeta.label}
              </span>
              <span className="rounded-md bg-[#F1F7F9] px-2 py-0.5 text-[11px] font-medium text-[#35525A]">
                {CATEGORY_LABELS[card.category] || 'Nghiên cứu'}
              </span>
              {card.outletScope === 'major_news' && (
                <span className="rounded-md border border-[#A5CBD6] bg-[#EDF6F8] px-2 py-0.5 text-[10px] font-semibold text-[#144B5E]">
                  Báo chí lớn
                </span>
              )}
              {card.outletScope === 'independent_outlet' &&
                card.opinionAlignment &&
                card.opinionAlignment !== 'major_outlet' && (
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${OPINION_ALIGNMENT_META[card.opinionAlignment].badgeClass}`}
                  >
                    {OPINION_ALIGNMENT_META[card.opinionAlignment].label}
                  </span>
                )}
            </div>
            <span className="font-mono text-[10px] font-semibold text-[#5B767E]">
              {card.sourceId}
            </span>
          </div>

          {/* Title & Vietnamese summary */}
          <div>
            <h3 className="font-display text-sm font-semibold leading-snug text-[#12262B] sm:text-[15px]">
              {card.title}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#2C444B]">{card.summary}</p>
          </div>

          {/* Why this independent outlet passed the unique/similar opinion filter */}
          {card.outletScope === 'independent_outlet' && card.opinionAlignmentNote && (
            <div className="rounded-lg border border-indigo-100 bg-indigo-50/70 px-3 py-1.5 text-[11px] text-indigo-950">
              <span className="font-semibold">Lý do chọn nguồn độc lập: </span>
              {card.opinionAlignmentNote}
            </div>
          )}

          {/* Extracted stat/case highlight if present */}
          {card.extractedHighlight && (
            <div className="rounded-lg border border-[#CFE5D7] bg-[#F4FAF6] px-3 py-2 text-xs text-[#1F5E3B]">
              <span className="font-semibold">Số liệu / Chi tiết nổi bật: </span>
              {card.extractedHighlight}
            </div>
          )}

          {/* Structured reasoning guidance (AI-assisted interpretation) */}
          <div className="space-y-1.5 rounded-lg border border-[#E2EFF2] bg-[#FAFDFD] p-2.5 text-[11px] leading-relaxed">
            {currentResult?.processedByGemini && (
              <div className="text-[10px] font-semibold uppercase tracking-wide text-[#5B767E]">
                Phân tích & gợi ý hỗ trợ bởi Gemini (từ trích đoạn nguồn)
              </div>
            )}
            <p className="text-[#233E45]">
              <span className="font-semibold text-[#144B5E]">Liên quan đề tài: </span>
              {card.relevanceToTopic}
            </p>
            <p className="text-[#233E45]">
              <span className="font-semibold text-[#1F5E3B]">Cách gắn vào lập luận: </span>
              {card.argumentConnection}
            </p>
            <p className="text-[#4B3A1E]">
              <span className="font-semibold text-amber-800">Giới hạn & độ tin cậy: </span>
              {card.limitationsAndCounterarguments}
            </p>
          </div>
        </div>

        {/* Retrieved source metadata footer */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E6F0F2] pt-2.5 text-[11px]">
          <div className="flex flex-wrap items-center gap-2 text-[#4B646B]">
            <span className="inline-flex items-center gap-1 font-semibold text-[#1C5D73]">
              <Globe className="h-3.5 w-3.5 shrink-0" />
              {card.publisher}
            </span>
            {card.sourceTier && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[10px] font-medium text-[#4B646B]">
                  {SOURCE_TIER_LABELS[card.sourceTier]}
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3 w-3 shrink-0" />
              {formatVietnameseDate(card.publicationDate)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isSafeHttpUrl(card.originalUrl) && (
              <a
                href={card.originalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-[#B7D4DB] bg-white px-2.5 py-1 font-semibold text-[#144B5E] transition-colors hover:bg-[#EAF4F7]"
              >
                <span>Nguồn gốc</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {canExportToMap && (
              <button
                type="button"
                disabled={isAdding}
                onClick={() => void handleExportCardToMap(card)}
                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-semibold transition-colors disabled:opacity-50 ${
                  isAdded
                    ? 'border-[#8FC4A3] bg-[#E5F4EB] text-[#1F5E3B]'
                    : 'border-[#8FC4A3] bg-[#EFF8F2] text-[#1F5E3B] hover:bg-[#E1F1E6]'
                }`}
              >
                {isAdding ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : isAdded ? (
                  <Check className="h-3 w-3" />
                ) : (
                  <GitBranch className="h-3 w-3" />
                )}
                {isAdded ? 'Đã đưa vào Bản đồ' : '+ Vào Bản đồ'}
              </button>
            )}
          </div>
        </div>
      </article>
    );
  };

  const visibleCards = useMemo(() => {
    if (!currentResult) return [];
    if (activeViewTab === 'supporting') return supportingCards;
    if (activeViewTab === 'opposing') return opposingCards;
    if (activeViewTab === 'stats_examples') return statsAndExampleCards;
    return currentResult.cards;
  }, [activeViewTab, currentResult, opposingCards, statsAndExampleCards, supportingCards]);

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">
      {/* Header & Search Card */}
      <section className="rounded-2xl border border-[#B7D4DB] bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1C5D73]">
              <FileSearch className="h-4 w-4 text-[#2E7D96]" />
              <span>Evidence Explorer · Tavily Search + Gemini</span>
            </div>
            <h1 className="mt-1 font-display text-2xl font-semibold text-[#12262B]">
              Khám Phá Bằng Chứng Đa Chiều
            </h1>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-[#4B646B] sm:text-sm">
              Tìm nguồn tham khảo thật kèm liên kết gốc cho chủ đề nghị luận, đối chiếu cả chiều ủng hộ lẫn phản biện để em tự chọn lọc và xây dựng lập luận của riêng mình.
            </p>
          </div>

          {activeProject?.topicTitle && (
            <button
              type="button"
              onClick={() => {
                setTopicInput(activeProject.topicTitle);
                if (activeProject.stanceGroup) setStanceFilter(activeProject.stanceGroup);
              }}
              className="inline-flex items-center gap-1.5 self-start rounded-lg border border-[#89BDCC] bg-[#EDF6F8] px-3 py-1.5 text-xs font-semibold text-[#144B5E] transition-colors hover:bg-[#DFEFF3] whitespace-nowrap"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Dùng đề bài đang viết
            </button>
          )}
        </div>

        {/* Search Form */}
        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="flex flex-col gap-2.5 md:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B8890]" />
              <input
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                maxLength={240}
                placeholder="Nhập chủ đề hoặc vấn đề cần tìm bằng chứng (VD: Học sinh dùng AI trong học tập)..."
                aria-label="Chủ đề nghiên cứu bằng chứng"
                className="w-full rounded-xl border border-[#A5CBD6] bg-[#FAFDFD] py-2.5 pl-10 pr-4 text-sm text-[#12262B] placeholder:text-[#7E989F] focus:border-[#2E7D96] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Bộ lọc nguồn báo chí"
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value as EvidenceSourceFilter)}
                className="max-w-full rounded-xl border border-[#89BDCC] bg-[#EDF6F8] px-3 py-2.5 text-xs font-semibold text-[#144B5E] focus:border-[#2E7D96] focus:outline-none"
              >
                {(Object.keys(SOURCE_FILTER_LABELS) as EvidenceSourceFilter[]).map((key) => (
                  <option key={key} value={key}>
                    {SOURCE_FILTER_LABELS[key]}
                  </option>
                ))}
              </select>

              <select
                aria-label="Lọc thời gian công bố"
                value={recencyFilter}
                onChange={(e) => setRecencyFilter(e.target.value as EvidenceRecencyFilter)}
                className="rounded-xl border border-[#B7D4DB] bg-[#FAFDFD] px-3 py-2.5 text-xs font-semibold text-[#233E45] focus:border-[#2E7D96] focus:outline-none"
              >
                <option value="all">Mọi thời điểm</option>
                <option value="year">Trong 1 năm qua</option>
                <option value="month">Trong 1 tháng qua</option>
              </select>

              <select
                aria-label="Lập trường đang cân nhắc"
                value={stanceFilter}
                onChange={(e) => setStanceFilter(e.target.value as StanceGroup | '')}
                className="rounded-xl border border-[#B7D4DB] bg-[#FAFDFD] px-3 py-2.5 text-xs font-semibold text-[#233E45] focus:border-[#2E7D96] focus:outline-none"
              >
                <option value="">Tìm cân bằng hai chiều</option>
                <option value="agree">{STANCE_GROUPS.agree.label}</option>
                <option value="disagree">{STANCE_GROUPS.disagree.label}</option>
                <option value="neutral">{STANCE_GROUPS.neutral.label}</option>
              </select>

              <button
                type="submit"
                disabled={loading || trialAiExhausted || topicInput.trim().length < 4}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2E7D96] to-[#4A9369] px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition-opacity hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                {loading ? 'Đang tìm kiếm...' : 'Tìm bằng chứng'}
              </button>
            </div>
          </div>

          {/* Quick sample prompts */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#59747B]">
            <span>Gợi ý nhanh:</span>
            {SAMPLE_TOPICS.map((sample) => (
              <button
                key={sample}
                type="button"
                disabled={loading}
                onClick={() => {
                  setTopicInput(sample);
                  void runSearch({ topicOverride: sample });
                }}
                className="rounded-lg border border-[#D4E6EA] bg-[#F7FBFA] px-2.5 py-1 text-left font-medium text-[#233E45] transition-colors hover:border-[#2E7D96] hover:bg-[#EAF4F7] disabled:opacity-50"
              >
                {sample}
              </button>
            ))}
          </div>
        </form>

        {error && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {mapNotice && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#8FC4A3] bg-[#EFF8F2] px-3.5 py-2.5 text-xs font-medium text-[#1F5E3B]">
            <span>{mapNotice}</span>
            {onSwitchToMap && (
              <button
                type="button"
                onClick={onSwitchToMap}
                className="inline-flex items-center gap-1 font-semibold text-[#144B5E] hover:underline"
              >
                Mở Bản đồ lập luận →
              </button>
            )}
          </div>
        )}
      </section>

      {/* Main Content Grid: Results (9 cols) + Research History (3 cols) */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-9">
          {loading ? (
            <div className="rounded-2xl border border-[#B7D4DB] bg-white p-8 text-center shadow-xs">
              <Loader2 className="mx-auto h-7 w-7 animate-spin text-[#2E7D96]" />
              <h2 className="mt-3 font-display text-base font-semibold text-[#12262B]">
                Đang truy xuất nguồn bằng chứng từ Tavily...
              </h2>
              <p className="mt-1 text-xs text-[#4B646B]">
                Hệ thống đang tìm nguồn ủng hộ, góc nhìn trái chiều, số liệu thực tế và phân tích giới hạn bằng tiếng Việt.
              </p>
            </div>
          ) : !currentResult ? (
            <div className="rounded-2xl border border-dashed border-[#A5CBD6] bg-[#F7FBFA] p-10 text-center">
              <FileSearch className="mx-auto h-8 w-8 text-[#5DA4BA]" />
              <h2 className="mt-3 font-display text-lg font-semibold text-[#12262B]">
                Bắt đầu khám phá bằng chứng cho đề bài của em
              </h2>
              <p className="mx-auto mt-1.5 max-w-xl text-xs leading-relaxed text-[#4B646B]">
                Nhập một vấn đề xã hội ở ô phía trên để nhận danh sách bằng chứng ủng hộ, phản biện, số liệu và nguồn tham khảo gốc có thể kiểm chứng trực tiếp.
              </p>
            </div>
          ) : (
            <>
              {/* Overview & Critical Reflection Card */}
              <div className="rounded-2xl border border-[#A5CBD6] bg-white p-5 shadow-xs space-y-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#1C5D73]">
                      <span>Kết quả nghiên cứu</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[#4B646B]">
                        {currentResult.sources.length} nguồn gốc · {currentResult.cards.length} thẻ bằng chứng
                      </span>
                    </div>
                    <h2 className="mt-0.5 font-display text-lg font-semibold text-[#12262B]">
                      {currentResult.topic}
                    </h2>
                  </div>

                  <button
                    type="button"
                    disabled={loading || trialAiExhausted}
                    onClick={() =>
                      void runSearch({ topicOverride: currentResult.topic, forceRefresh: true })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[#B7D4DB] bg-[#F7FBFA] px-2.5 py-1.5 text-xs font-semibold text-[#1C5D73] hover:bg-[#EAF4F7] disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Tìm lại nguồn mới
                  </button>
                </div>

                {currentResult.geminiWarning && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{currentResult.geminiWarning}</span>
                  </div>
                )}

                {currentResult.overviewNote && (
                  <p className="text-xs leading-relaxed text-[#233E45] sm:text-sm">
                    {currentResult.overviewNote}
                  </p>
                )}

                {/* Critical thinking reflection prompts */}
                {currentResult.reflectionQuestions.length > 0 && (
                  <div className="rounded-xl border border-[#CFE5D7] bg-[#F4FAF6] p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1F5E3B]">
                      <Lightbulb className="h-4 w-4" />
                      <span>Câu hỏi giúp em tự đánh giá bằng chứng & lập luận</span>
                    </div>
                    <ul className="mt-2 space-y-1.5 text-xs text-[#243B41]">
                      {currentResult.reflectionQuestions.map((q, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="font-mono text-[11px] font-bold text-[#2E6B4B]">
                            {idx + 1}.
                          </span>
                          <span>{q}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Generated Research Queries Transparency */}
                {currentResult.generatedQueries.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-[#59747B]">
                    <span className="font-semibold text-[#35525A]">Truy vấn tìm kiếm:</span>
                    {currentResult.generatedQueries.map((q, idx) => (
                      <span
                        key={idx}
                        className="rounded-md border border-[#DCEBED] bg-[#F7FBFA] px-2 py-0.5 text-[#2C444B]"
                      >
                        <strong className="text-[#144B5E]">{q.label}:</strong> {q.query}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Filter Tabs */}
              <div
                role="tablist"
                aria-label="Phân loại bằng chứng"
                className="flex flex-wrap items-center gap-2 rounded-xl border border-[#B7D4DB] bg-white p-2 shadow-xs"
              >
                {(
                  [
                    {
                      id: 'all' as const,
                      label: `Tất cả (${currentResult.cards.length})`,
                      icon: Sparkles,
                    },
                    {
                      id: 'supporting' as const,
                      label: `Ủng hộ (${supportingCards.length})`,
                      icon: ThumbsUp,
                    },
                    {
                      id: 'opposing' as const,
                      label: `Trái chiều (${opposingCards.length})`,
                      icon: ThumbsDown,
                    },
                    {
                      id: 'stats_examples' as const,
                      label: `Số liệu & Thực tế (${statsAndExampleCards.length})`,
                      icon: BarChart3,
                    },
                    {
                      id: 'sources' as const,
                      label: `Nguồn gốc (${currentResult.sources.length})`,
                      icon: Globe,
                    },
                  ]
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeViewTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveViewTab(tab.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#2E7D96] text-white shadow-xs'
                          : 'text-[#35525A] hover:bg-[#EDF6F8]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* View Body */}
              {activeViewTab === 'sources' ? (
                <div className="space-y-2.5">
                  {currentResult.sources.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#B7D4DB] bg-white p-6 text-center text-xs text-[#4B646B]">
                      Chưa có nguồn tham khảo gốc nào cho truy vấn này.
                    </div>
                  ) : (
                    currentResult.sources.map((src) => (
                      <div
                        key={src.id}
                        className="rounded-xl border border-[#C8DFE5] bg-white p-4 shadow-xs"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#4B646B]">
                              <span className="rounded bg-[#E8F4F7] px-1.5 py-0.5 font-mono font-bold text-[#144B5E]">
                                {src.id}
                              </span>
                              <span className="font-semibold text-[#1C5D73]">{src.domain}</span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="h-3 w-3" />
                                {formatVietnameseDate(src.publicationDate)}
                              </span>
                            </div>
                            <h3 className="mt-1 font-display text-sm font-semibold text-[#12262B]">
                              {src.title}
                            </h3>
                            <p className="mt-1.5 text-xs leading-relaxed text-[#35525A]">
                              {src.snippet}
                            </p>
                          </div>

                          {isSafeHttpUrl(src.url) && (
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#89BDCC] bg-[#EDF6F8] px-3 py-1.5 text-xs font-semibold text-[#144B5E] hover:bg-[#DFEFF3]"
                            >
                              <span>Mở bài gốc</span>
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : activeViewTab === 'all' ? (
                <div className="space-y-5">
                  {/* Supporting Section */}
                  {supportingCards.length > 0 && (
                    <section className="space-y-2.5">
                      <div className="flex items-center gap-2">
                        <ThumbsUp className="h-4 w-4 text-[#1F5E3B]" />
                        <h3 className="font-display text-base font-semibold text-[#1F5E3B]">
                          Bằng chứng ủng hộ ({supportingCards.length})
                        </h3>
                      </div>
                      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                        {supportingCards.map(renderEvidenceCard)}
                      </div>
                    </section>
                  )}

                  {/* Opposing Section */}
                  {opposingCards.length > 0 && (
                    <section className="space-y-2.5">
                      <div className="flex items-center gap-2">
                        <ThumbsDown className="h-4 w-4 text-amber-700" />
                        <h3 className="font-display text-base font-semibold text-amber-900">
                          Bằng chứng trái chiều & Phản biện ({opposingCards.length})
                        </h3>
                      </div>
                      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                        {opposingCards.map(renderEvidenceCard)}
                      </div>
                    </section>
                  )}

                  {/* Neutral / Context Cards */}
                  {currentResult.cards.some((c) => c.perspective === 'neutral_context') && (
                    <section className="space-y-2.5">
                      <div className="flex items-center gap-2">
                        <BarChart3 className="h-4 w-4 text-[#144B5E]" />
                        <h3 className="font-display text-base font-semibold text-[#144B5E]">
                          Bối cảnh, Số liệu & Ví dụ thực tế
                        </h3>
                      </div>
                      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                        {currentResult.cards
                          .filter((c) => c.perspective === 'neutral_context')
                          .map(renderEvidenceCard)}
                      </div>
                    </section>
                  )}

                  {currentResult.cards.length === 0 && (
                    <div className="rounded-xl border border-dashed border-[#B7D4DB] bg-white p-6 text-center text-xs text-[#4B646B]">
                      Chưa tìm thấy thẻ bằng chứng phù hợp. Em hãy thử đổi từ khóa tìm kiếm ngắn gọn hơn.
                    </div>
                  )}
                </div>
              ) : visibleCards.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#B7D4DB] bg-white p-6 text-center text-xs text-[#4B646B]">
                  Chưa có bằng chứng thuộc nhóm này trong lượt tìm kiếm hiện tại. Em hãy xem tab{' '}
                  <strong>Tất cả</strong> hoặc <strong>Nguồn gốc</strong>.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                  {visibleCards.map(renderEvidenceCard)}
                </div>
              )}
            </>
          )}
        </div>

        {/* Right Sidebar: Research History */}
        <aside className="lg:col-span-3">
          <div className="rounded-2xl border border-[#B7D4DB] bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2 border-b border-[#E6F0F2] pb-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#144B5E]">
                <History className="h-4 w-4 text-[#2E7D96]" />
                <span>Lịch sử nghiên cứu ({history.length})</span>
              </div>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearHistory}
                  className="text-[11px] font-medium text-[#6B8890] hover:text-rose-700"
                >
                  Xóa hết
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <p className="mt-3 text-xs leading-relaxed text-[#59747B]">
                Các chủ đề em đã tìm kiếm sẽ lưu tại đây để xem lại bất cứ lúc nào mà không tốn thêm lượt tìm kiếm.
              </p>
            ) : (
              <div className="mt-3 space-y-2 max-h-[560px] overflow-y-auto pr-0.5">
                {history.map((item) => {
                  const isActive = currentResult?.id === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`group rounded-xl border p-2.5 transition-colors ${
                        isActive
                          ? 'border-[#2E7D96] bg-[#EDF6F8]'
                          : 'border-[#DCEBED] bg-[#FAFDFD] hover:border-[#89BDCC]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSelectHistoryItem(item)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="line-clamp-2 text-xs font-semibold text-[#12262B]">
                            {item.topic}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-[#59747B]">
                            <span className="inline-flex items-center gap-0.5">
                              <Clock className="h-3 w-3" />
                              {formatVietnameseDate(item.retrievedAt)}
                            </span>
                            <span>·</span>
                            <span>{item.cards.length} bằng chứng</span>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteHistoryItem(item.id)}
                          aria-label={`Xóa lịch sử ${item.topic}`}
                          className="rounded p-1 text-[#7E989F] opacity-70 hover:bg-rose-50 hover:text-rose-700 hover:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
