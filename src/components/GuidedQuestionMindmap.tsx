import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  FileSearch,
  Flag,
  GitBranch,
  Link2,
  Loader2,
  MessageSquareText,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import {
  GUIDED_SECTIONS,
  GUIDED_STAGE_BLUEPRINTS,
  STANCE_GROUPS,
  type ArgumentNode,
  type EssayProject,
  type GuidedAnswerReview,
  type GuidedAssignableNodeType,
  type GuidedQuestionMap,
  type GuidedSectionId,
  type GuidedStage,
  type KnowledgeCard,
  type KnowledgeRecommendContext,
  type KnowledgeRecommendation,
  type NodeType,
  type StanceGroup,
  type TopicEvidenceSuggestion,
} from '../types.ts';
import { KnowledgeCardModal } from './KnowledgeCardModal.tsx';
import {
  buildYouthOpportunityGuidedMap,
  getCuratedEvidenceForTopic,
  isYouthOpportunityTopic,
} from '../data/curatedTopicPresets.ts';

const IDLE_DIFFICULTY_MS = 30_000;

const SECTION_ORDER: GuidedSectionId[] = [
  'hieu_van_de',
  'ban_luan_van_de',
  'mo_rong_van_de',
];

export const GUIDED_ROLE_OPTIONS: Array<{
  type: GuidedAssignableNodeType;
  label: string;
  shortLabel: string;
  badgeClass: string;
}> = [
  {
    type: 'thesis',
    label: 'Luận điểm chính',
    shortLabel: 'Luận điểm',
    badgeClass: 'border-[#2E7D96] bg-[#E8F4F7] text-[#144B5E]',
  },
  {
    type: 'claim',
    label: 'Luận cứ',
    shortLabel: 'Luận cứ',
    badgeClass: 'border-[#8FC4A3] bg-[#EFF8F2] text-[#1F5E3B]',
  },
  {
    type: 'evidence',
    label: 'Dẫn chứng',
    shortLabel: 'Dẫn chứng',
    badgeClass: 'border-[#B8D4B8] bg-[#F2F8F2] text-[#285A3C]',
  },
  {
    type: 'counterargument',
    label: 'Phản biện',
    shortLabel: 'Phản biện',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-800',
  },
  {
    type: 'rebuttal',
    label: 'Bác bỏ / Điều kiện',
    shortLabel: 'Bác bỏ',
    badgeClass: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  },
];

const EVIDENCE_CATEGORY_LABELS: Record<TopicEvidenceSuggestion['category'], string> = {
  thuc_te: 'Thực tế',
  so_lieu: 'Số liệu / Khảo sát',
  nhan_vat: 'Nhân vật / Tấm gương',
  nghien_cuu: 'Nghiên cứu / Khái niệm',
};

export function getGuidedRoleLabel(type: GuidedAssignableNodeType): string {
  return GUIDED_ROLE_OPTIONS.find((r) => r.type === type)?.shortLabel ?? 'Luận cứ';
}

const FREE_NODE_TYPE_LABELS: Record<NodeType, string> = {
  proposition: 'Luận đề',
  thesis: 'Luận điểm',
  claim: 'Luận cứ',
  evidence: 'Dẫn chứng',
  counterargument: 'Phản biện',
  rebuttal: 'Bác bỏ',
};

export function getDefaultNodeTypeForStage(stage: GuidedStage): GuidedAssignableNodeType {
  if (stage.selectedNodeType) return stage.selectedNodeType;
  const bp = GUIDED_STAGE_BLUEPRINTS.find((b) => b.focusId === stage.focusId);
  const raw = bp?.nodeType;
  if (
    raw === 'thesis' ||
    raw === 'claim' ||
    raw === 'evidence' ||
    raw === 'counterargument' ||
    raw === 'rebuttal'
  ) {
    return raw;
  }
  return 'claim';
}

export function getDefaultNodeTypeForSub(
  stage: GuidedStage,
  selected?: GuidedAssignableNodeType
): GuidedAssignableNodeType {
  if (selected) return selected;
  if (stage.focusId === 'thuc_trang') return 'evidence';
  if (stage.focusId === 'quan_diem_trai_chieu') return 'counterargument';
  if (stage.focusId === 'mo_rong_lien_he') return 'rebuttal';
  return 'claim';
}

export function makeGuidedSourceKey(stageId: string, subId?: string): string {
  return subId ? `guided:${stageId}:sub:${subId}` : `guided:${stageId}:big`;
}

export interface GuidedExportNodeItem {
  sourceGuidedKey?: string;
  type: NodeType;
  title: string;
  reasoning: string;
}

interface GuidedQuestionMindmapProps {
  project: EssayProject;
  isCompleted: boolean;
  isTrialMode?: boolean;
  trialAiExhausted?: boolean;
  existingFreeNodes?: ArgumentNode[];
  approvedKnowledgeCards?: KnowledgeCard[];
  onRecommendKnowledgeCard?: (
    context: KnowledgeRecommendContext
  ) => Promise<KnowledgeRecommendation | null>;
  idleSuggestionEnabled?: boolean;
  onToggleIdleSuggestion?: (enabled: boolean) => void;
  onSaveGuidedMap: (projectId: string, guidedMap: GuidedQuestionMap) => Promise<void>;
  onGenerateAiGuidedMap?: (
    projectId: string,
    completedAnswers: Array<{ stageLabel: string; bigQuestion: string; bigAnswer: string }>
  ) => Promise<GuidedQuestionMap>;
  onExportOutlineToNodes?: (
    items: GuidedExportNodeItem[],
    options?: { switchToFreeform?: boolean; targetParentId?: string | null }
  ) => Promise<void>;
  onSwitchToFreeMap?: () => void;
  onSuggestTopicEvidence?: (params: {
    topicTitle: string;
    topicPrompt: string;
    stanceGroup?: StanceGroup;
    focusStageLabel?: string;
  }) => Promise<TopicEvidenceSuggestion[]>;
  onReviewGuidedAnswer?: (params: {
    topicTitle: string;
    topicPrompt: string;
    stanceGroup?: StanceGroup;
    stageLabel: string;
    question: string;
    studentAnswer: string;
    currentNodeType?: GuidedAssignableNodeType;
    subAnswersSummary?: string;
  }) => Promise<GuidedAnswerReview>;
  onRenewLuanDe?: () => Promise<void>;
  renewingLuanDe?: boolean;
  canRenewLuanDe?: boolean;
  onReturnToDraft: () => void;
}

function extractCoreTopicPhrase(project: EssayProject): string {
  const raw = (project.topicTitle || project.topicPrompt || 'vấn đề nghị luận')
    .trim()
    .replace(/[?.!]+$/, '');
  return raw.length > 76 ? `${raw.slice(0, 74).trim()}...` : raw;
}

export function buildStarterGuidedMap(project: EssayProject): GuidedQuestionMap {
  if (isYouthOpportunityTopic(`${project.topicTitle || ''} ${project.topicPrompt || ''}`)) {
    return buildYouthOpportunityGuidedMap();
  }
  const topic = extractCoreTopicPhrase(project);
  const stanceText = project.stanceGroup
    ? STANCE_GROUPS[project.stanceGroup].shortLabel
    : 'quan điểm của em';

  const stages: GuidedStage[] = [
    // =========================================================================
    // PHẦN 1: HIỂU VẤN ĐỀ (2 câu hỏi lớn)
    // =========================================================================
    {
      id: 'gs-hieu_khai_niem',
      stepIndex: 1,
      sectionId: 'hieu_van_de',
      sectionLabel: GUIDED_SECTIONS.hieu_van_de.shortLabel,
      focusId: 'hieu_khai_niem',
      stageLabel: 'Hiểu khái niệm',
      bigQuestion: `Trong luận đề "${topic}", khái niệm cốt lõi cần được định nghĩa chính xác như thế nào để làm nền tảng lập luận?`,
      writingDirection: 'Định nghĩa ngắn gọn, chính xác khái niệm trung tâm và tách rạch ròi với khái niệm dễ nhầm.',
      subQuestions: [
        {
          id: 'gsq-1-1',
          question: `Từ khóa trọng tâm trong "${topic}" chỉ bản chất hoặc tiêu chí cụ thể nào?`,
          writingHint: 'Giải thích trực diện bằng 1–2 câu rõ tiêu chí, tránh lặp lại nguyên văn đề',
          answer: '',
        },
        {
          id: 'gsq-1-2',
          question: `Khái niệm trong "${topic}" khác với khái niệm nào gần nghĩa nhưng dễ bị đánh đồng?`,
          writingHint: 'Chỉ rõ điểm khác biệt để không bị lệch hướng ngay từ mở bài',
          answer: '',
        },
        {
          id: 'gsq-1-3',
          question: `Một tình huống cụ thể nào minh họa đúng bản chất của "${topic}" trong thực tế?`,
          writingHint: 'Nêu 1 biểu hiện ngắn, dễ kiểm chứng trong học đường hoặc xã hội',
          answer: '',
        },
      ],
      bigAnswer: '',
      completed: false,
    },
    {
      id: 'gs-hieu_van_de_dat_ra',
      stepIndex: 2,
      sectionId: 'hieu_van_de',
      sectionLabel: GUIDED_SECTIONS.hieu_van_de.shortLabel,
      focusId: 'hieu_van_de_dat_ra',
      stageLabel: 'Hiểu vấn đề đặt ra',
      bigQuestion: `Luận đề "${topic}" đặt ra mâu thuẫn cốt lõi gì trong bối cảnh hiện nay và lập trường của em là gì?`,
      writingDirection: 'Xác định đúng trọng tâm tranh luận, phạm vi đối tượng và câu luận điểm định hướng toàn bài.',
      subQuestions: [
        {
          id: 'gsq-2-1',
          question: `Điểm căng thẳng hay yêu cầu cấp thiết nào khiến "${topic}" cần được bàn luận hôm nay?`,
          writingHint: 'Chỉ rõ mâu thuẫn giữa thực tế hiện tại và điều mong muốn',
          answer: '',
        },
        {
          id: 'gsq-2-2',
          question: `Phạm vi và nhóm đối tượng trực tiếp chịu tác động của "${topic}" là ai?`,
          writingHint: 'Khoanh vùng rõ (học sinh, người trẻ, nhà trường, gia đình...)',
          answer: '',
        },
        {
          id: 'gsq-2-3',
          question: `Theo hướng ${stanceText}, luận điểm trung tâm em muốn bảo vệ về "${topic}" là gì?`,
          writingHint: 'Viết 1 câu khẳng định rõ lập trường và phạm vi hợp lí',
          answer: '',
        },
      ],
      bigAnswer: '',
      completed: false,
    },

    // =========================================================================
    // PHẦN 2: BÀN LUẬN VẤN ĐỀ (4 câu hỏi lớn)
    // =========================================================================
    {
      id: 'gs-thuc_trang',
      stepIndex: 3,
      sectionId: 'ban_luan_van_de',
      sectionLabel: GUIDED_SECTIONS.ban_luan_van_de.shortLabel,
      focusId: 'thuc_trang',
      stageLabel: 'Thực trạng',
      bigQuestion: `Thực trạng của "${topic}" đang diễn ra cụ thể như thế nào trong đời sống và học đường hiện nay?`,
      writingDirection: 'Cung cấp bức tranh thực tế và dẫn chứng mở đầu phần bàn luận.',
      subQuestions: [
        {
          id: 'gsq-3-1',
          question: `Em thấy "${topic}" biểu hiện rõ nhất qua những hành vi hay tình huống nào hằng ngày?`,
          writingHint: 'Kể 1–2 biểu hiện quen thuộc xung quanh em',
          answer: '',
        },
        {
          id: 'gsq-3-2',
          question: `Mức độ phổ biến của "${topic}" hiện nay ở giới trẻ hoặc cộng đồng ra sao?`,
          writingHint: 'Nêu phạm vi diễn ra (lớp học, mạng xã hội...)',
          answer: '',
        },
        {
          id: 'gsq-3-3',
          question: `Có dẫn chứng, sự kiện hoặc con số thực tế nào minh họa cho thực trạng "${topic}"?`,
          writingHint: 'Ghi tên sự kiện, nơi chốn hoặc ví dụ thật',
          answer: '',
        },
      ],
      bigAnswer: '',
      completed: false,
    },
    {
      id: 'gs-nguyen_nhan',
      stepIndex: 4,
      sectionId: 'ban_luan_van_de',
      sectionLabel: GUIDED_SECTIONS.ban_luan_van_de.shortLabel,
      focusId: 'nguyen_nhan',
      stageLabel: 'Nguyên nhân',
      bigQuestion: `Những nguyên nhân chủ quan và khách quan nào dẫn đến vấn đề "${topic}"?`,
      writingDirection: 'Giúp em đào sâu lí lẽ gốc rễ của vấn đề trong thân bài.',
      subQuestions: [
        {
          id: 'gsq-4-1',
          question: `Từ phía mỗi cá nhân, thói quen hay nhận thức nào tạo nên "${topic}"?`,
          writingHint: 'Nêu nguyên nhân chủ quan (tâm lí, kỹ năng...)',
          answer: '',
        },
        {
          id: 'gsq-4-2',
          question: `Từ môi trường bên ngoài (gia đình, nhà trường, mạng xã hội...), yếu tố nào thúc đẩy "${topic}"?`,
          writingHint: 'Nêu nguyên nhân khách quan cụ thể',
          answer: '',
        },
        {
          id: 'gsq-4-3',
          question: `Trong các nguyên nhân trên, nguyên nhân nào là gốc rễ nhất cần giải quyết trước?`,
          writingHint: 'Chọn 1 nguyên nhân cốt lõi và giải thích nhanh',
          answer: '',
        },
      ],
      bigAnswer: '',
      completed: false,
    },
    {
      id: 'gs-hau_qua',
      stepIndex: 5,
      sectionId: 'ban_luan_van_de',
      sectionLabel: GUIDED_SECTIONS.ban_luan_van_de.shortLabel,
      focusId: 'hau_qua',
      stageLabel: 'Hậu quả',
      bigQuestion: `Vấn đề "${topic}" gây ra những hậu quả hoặc tác động cụ thể nào đối với cá nhân và xã hội?`,
      writingDirection: 'Làm rõ mức độ ảnh hưởng để thuyết phục người đọc.',
      subQuestions: [
        {
          id: 'gsq-5-1',
          question: `Về trước mắt, "${topic}" ảnh hưởng ra sao đến học tập, cảm xúc hoặc cuộc sống cá nhân?`,
          writingHint: 'Nêu tác động trực tiếp lên từng người',
          answer: '',
        },
        {
          id: 'gsq-5-2',
          question: `Nếu kéo dài, "${topic}" dẫn tới hệ quả lâu dài gì cho cộng đồng hoặc tương lai?`,
          writingHint: 'Chỉ ra chuỗi nhân quả về dài hạn',
          answer: '',
        },
        {
          id: 'gsq-5-3',
          question: `Hậu quả nào của "${topic}" khiến em thấy đáng lo ngại (hoặc đáng chú ý) nhất?`,
          writingHint: 'Nhấn mạnh 1 hệ quả rõ nét nhất',
          answer: '',
        },
      ],
      bigAnswer: '',
      completed: false,
    },
    {
      id: 'gs-giai_phap',
      stepIndex: 6,
      sectionId: 'ban_luan_van_de',
      sectionLabel: GUIDED_SECTIONS.ban_luan_van_de.shortLabel,
      focusId: 'giai_phap',
      stageLabel: 'Giải pháp',
      bigQuestion: `Cần những giải pháp thiết thực nào để giải quyết hoặc cải thiện vấn đề "${topic}"?`,
      writingDirection: 'Đề xuất hướng giải quyết khả thi, gắn sát nguyên nhân đã nêu.',
      subQuestions: [
        {
          id: 'gsq-6-1',
          question: `Mỗi cá nhân cần thay đổi nhận thức và làm gì cụ thể trước "${topic}"?`,
          writingHint: 'Nêu hành động thực tế, tránh khẩu hiệu chung',
          answer: '',
        },
        {
          id: 'gsq-6-2',
          question: `Gia đình và nhà trường có thể hỗ trợ hay định hướng ra sao về "${topic}"?`,
          writingHint: 'Nêu 1–2 cách làm cụ thể trong giáo dục',
          answer: '',
        },
        {
          id: 'gsq-6-3',
          question: `Xã hội hoặc cơ quan quản lí cần quy định, công cụ hay môi trường nào để xử lí "${topic}"?`,
          writingHint: 'Gắn giải pháp vĩ mô với nguyên nhân khách quan',
          answer: '',
        },
      ],
      bigAnswer: '',
      completed: false,
    },

    // =========================================================================
    // PHẦN 3: MỞ RỘNG VẤN ĐỀ (2 câu hỏi lớn)
    // =========================================================================
    {
      id: 'gs-quan_diem_trai_chieu',
      stepIndex: 7,
      sectionId: 'mo_rong_van_de',
      sectionLabel: GUIDED_SECTIONS.mo_rong_van_de.shortLabel,
      focusId: 'quan_diem_trai_chieu',
      stageLabel: 'Quan điểm trái chiều',
      bigQuestion: `Trước luận đề "${topic}", có quan điểm trái chiều nào đáng lắng nghe và em phản hồi ra sao?`,
      writingDirection: 'Giúp bài viết sắc bén, khách quan nhờ góc nhìn phản biện.',
      subQuestions: [
        {
          id: 'gsq-7-1',
          question: `Người có ý kiến ngược lại về "${topic}" thường đưa ra lí lẽ hợp lí nhất nào?`,
          writingHint: 'Trình bày công tâm góc nhìn đối lập',
          answer: '',
        },
        {
          id: 'gsq-7-2',
          question: `Quan điểm trái chiều đó đúng ở điểm nào nhưng lại thiếu sót hoặc cực đoan ở đâu?`,
          writingHint: 'Chỉ rõ điểm hợp lí và điểm giới hạn',
          answer: '',
        },
        {
          id: 'gsq-7-3',
          question: `Em cần bổ sung điều kiện hay góc nhìn nào để lập trường của mình về "${topic}" vững hơn?`,
          writingHint: 'Làm chặt luận điểm bằng điều kiện rõ ràng',
          answer: '',
        },
      ],
      bigAnswer: '',
      completed: false,
    },
    {
      id: 'gs-mo_rong_lien_he',
      stepIndex: 8,
      sectionId: 'mo_rong_van_de',
      sectionLabel: GUIDED_SECTIONS.mo_rong_van_de.shortLabel,
      focusId: 'mo_rong_lien_he',
      stageLabel: 'Mở rộng & Liên hệ bản thân',
      bigQuestion: `Từ "${topic}", vấn đề có thể mở rộng sang phạm vi rộng hơn nào và bản thân em rút ra hành động cụ thể gì?`,
      writingDirection: 'Hoàn thiện phần mở rộng tầm nhìn và liên hệ bản thân giàu sức gợi.',
      subQuestions: [
        {
          id: 'gsq-8-1',
          question: `Mở rộng phạm vi: "${topic}" còn liên quan tới bối cảnh, đối tượng hay giá trị sống rộng lớn nào khác?`,
          writingHint: 'Đặt vấn đề vào bối cảnh rộng hơn hoặc giới hạn áp dụng',
          answer: '',
        },
        {
          id: 'gsq-8-2',
          question: `Liên hệ bản thân: Em từng gặp tình huống nào gắn với "${topic}" và nhận ra bài học gì?`,
          writingHint: 'Chia sẻ trải nghiệm thật của chính em',
          answer: '',
        },
        {
          id: 'gsq-8-3',
          question: `Ngay từ tuần này, em sẽ thay đổi 1 thói quen hoặc hành động cụ thể nào liên quan tới "${topic}"?`,
          writingHint: 'Chọn 1 việc làm nhỏ, đo được và làm được ngay',
          answer: '',
        },
      ],
      bigAnswer: '',
      completed: false,
    },
  ];

  return {
    schemaVersion: 2,
    activeStageIndex: 0,
    generatedByAi: false,
    updatedAt: new Date().toISOString(),
    stages,
  };
}

function hasAnyStudentAnswer(map?: GuidedQuestionMap): boolean {
  if (!map || !Array.isArray(map.stages)) return false;
  return map.stages.some(
    (st) =>
      st.bigAnswer.trim().length > 0 ||
      st.subQuestions.some((sq) => sq.answer.trim().length > 0)
  );
}

function resolveInitialGuidedMap(project: EssayProject): GuidedQuestionMap {
  const saved = project.guidedMap;
  if (!saved || !Array.isArray(saved.stages) || saved.stages.length === 0) {
    return buildStarterGuidedMap(project);
  }
  const isV2 = saved.schemaVersion === 2 || (saved.stages.length === 8 && Boolean(saved.stages[0]?.sectionId));
  if (isV2) {
    // Ensure sectionId/sectionLabel/focusId are populated cleanly
    const normalizedStages = saved.stages.map((st, idx) => {
      const bp = GUIDED_STAGE_BLUEPRINTS[idx];
      return {
        ...st,
        stepIndex: idx + 1,
        sectionId: st.sectionId ?? bp?.sectionId,
        sectionLabel: st.sectionLabel ?? bp?.sectionLabel,
        focusId: st.focusId ?? bp?.focusId,
      };
    });
    return {
      ...saved,
      schemaVersion: 2,
      stages: normalizedStages,
    };
  }
  // Upgrade legacy empty 4-stage starter maps seamlessly to the new 3-section, 8-question layout
  if (!hasAnyStudentAnswer(saved)) {
    return buildStarterGuidedMap(project);
  }
  return saved;
}

function getStageSectionId(stage: GuidedStage, idx: number): GuidedSectionId {
  if (stage.sectionId) return stage.sectionId;
  return GUIDED_STAGE_BLUEPRINTS[idx]?.sectionId ?? 'ban_luan_van_de';
}

export const GuidedQuestionMindmap: React.FC<GuidedQuestionMindmapProps> = ({
  project,
  isCompleted,
  trialAiExhausted = false,
  existingFreeNodes = [],
  approvedKnowledgeCards = [],
  onRecommendKnowledgeCard,
  idleSuggestionEnabled = true,
  onToggleIdleSuggestion,
  onSaveGuidedMap,
  onGenerateAiGuidedMap,
  onExportOutlineToNodes,
  onSwitchToFreeMap,
  onSuggestTopicEvidence,
  onReviewGuidedAnswer,
  onRenewLuanDe,
  renewingLuanDe = false,
  canRenewLuanDe = true,
  onReturnToDraft,
}) => {
  const initialMap = useMemo(
    () => resolveInitialGuidedMap(project),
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
  const [syncingKey, setSyncingKey] = useState<string | null>(null);
  const [selectedParentByKey, setSelectedParentByKey] = useState<Record<string, string>>({});
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [statusHasFreeMapCta, setStatusHasFreeMapCta] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // AI nhận xét & điều chỉnh câu trả lời của HS
  const [reviewLoadingKey, setReviewLoadingKey] = useState<string | null>(null);
  const [dismissedReviewKeys, setDismissedReviewKeys] = useState<Record<string, boolean>>({});
  const [previousAnswerSnapshot, setPreviousAnswerSnapshot] = useState<{
    key: string;
    text: string;
  } | null>(null);

  // Gợi ý bằng chứng cho từng đề cụ thể (ưu tiên dữ liệu biên soạn sẵn, 0 lượt gọi AI)
  const curatedEvidences = useMemo(
    () => getCuratedEvidenceForTopic(project.topicTitle, project.topicPrompt),
    [project.topicTitle, project.topicPrompt]
  );
  const [aiEvidences, setAiEvidences] = useState<TopicEvidenceSuggestion[]>([]);
  const [evidenceLoading, setEvidenceLoading] = useState(false);
  const [evidenceOpen, setEvidenceOpen] = useState(false);

  const freeNodeBySourceKey = useMemo(() => {
    const map = new Map<string, ArgumentNode>();
    for (const node of existingFreeNodes) {
      if (node.sourceGuidedKey) {
        map.set(node.sourceGuidedKey, node);
      }
    }
    return map;
  }, [existingFreeNodes]);

  const combinedEvidences = useMemo(() => {
    const seen = new Set<string>();
    const list: TopicEvidenceSuggestion[] = [];
    for (const item of [...curatedEvidences, ...aiEvidences]) {
      const k = item.title.trim().toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        list.push(item);
      }
    }
    return list;
  }, [curatedEvidences, aiEvidences]);

  // Phát hiện khó khăn sau 30 giây dừng viết & gợi ý thẻ kiến thức đã phê duyệt
  const [knowledgeRec, setKnowledgeRec] = useState<KnowledgeRecommendation | null>(null);
  const [knowledgeRecLoading, setKnowledgeRecLoading] = useState(false);
  const [openedKnowledgeCard, setOpenedKnowledgeCard] = useState<KnowledgeCard | null>(null);
  const [activityTick, setActivityTick] = useState(0);
  const activeAnswerRef = useRef<HTMLTextAreaElement | null>(null);
  const savedCursorRef = useRef<{ start: number; end: number } | null>(null);
  const autoGeneratedKeyRef = useRef<string | null>(null);
  const latestContextRef = useRef<{
    stageLabel: string;
    currentQuestion: string;
    currentText: string;
  }>({ stageLabel: '', currentQuestion: '', currentText: '' });
  const idlePausedTriggeredRef = useRef(false);

  // Sync when switching essay OR when Luận đề is renewed
  useEffect(() => {
    const next = resolveInitialGuidedMap(project);
    setGuidedMap(next);
    const activeSt = next.stages[next.activeStageIndex] || next.stages[0];
    const firstOpen = activeSt?.subQuestions.find((sq) => !sq.answer.trim());
    setSelectedTarget(firstOpen ? firstOpen.id : 'big');
    setError(null);
    setStatusNotice(null);
    setStatusHasFreeMapCta(false);
    setSelectedParentByKey({});
    setAiEvidences([]);
    setDismissedReviewKeys({});
    setPreviousAnswerSnapshot(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, project.topicTitle]);

  // Sync incoming Firestore updates without stomping active editing
  useEffect(() => {
    if (project.guidedMap && project.guidedMap.stages.length > 0) {
      setGuidedMap((prev) =>
        project.guidedMap && project.guidedMap.updatedAt > prev.updatedAt
          ? resolveInitialGuidedMap(project)
          : prev
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.guidedMap]);

  const activeIndex = Math.max(
    0,
    Math.min(guidedMap.stages.length - 1, guidedMap.activeStageIndex)
  );
  const activeStage = guidedMap.stages[activeIndex] || guidedMap.stages[0];
  const activeSectionId = getStageSectionId(activeStage, activeIndex);
  const activeSectionMeta = GUIDED_SECTIONS[activeSectionId];
  const answeredSubCount = activeStage.subQuestions.filter((sq) => sq.answer.trim().length > 0).length;
  const allSubsAnswered =
    activeStage.subQuestions.length > 0 && answeredSubCount === activeStage.subQuestions.length;
  const allStagesCompleted = guidedMap.stages.every((st) => st.completed);

  const isV2ThreeSection = useMemo(
    () => guidedMap.stages.length === 8 && guidedMap.stages.every((st) => Boolean(st.sectionId)),
    [guidedMap.stages]
  );

  const sectionGroups = useMemo(() => {
    return SECTION_ORDER.map((sectionId) => {
      const meta = GUIDED_SECTIONS[sectionId];
      const items = guidedMap.stages
        .map((stage, idx) => ({ stage, idx }))
        .filter(({ stage, idx }) => getStageSectionId(stage, idx) === sectionId);
      const doneCount = items.filter(({ stage }) => stage.completed).length;
      return {
        meta,
        items,
        doneCount,
      };
    }).filter((g) => g.items.length > 0);
  }, [guidedMap.stages]);

  const selectedSubQuestion = useMemo(() => {
    if (selectedTarget === 'big') return null;
    return activeStage.subQuestions.find((sq) => sq.id === selectedTarget) || null;
  }, [activeStage.subQuestions, selectedTarget]);

  const approvedCardsOnly = useMemo(
    () => approvedKnowledgeCards.filter((c) => c.status === 'approved'),
    [approvedKnowledgeCards]
  );

  const recommendedCard = useMemo(() => {
    if (!knowledgeRec) return null;
    return approvedCardsOnly.find((c) => c.id === knowledgeRec.cardId) || null;
  }, [knowledgeRec, approvedCardsOnly]);

  latestContextRef.current = {
    stageLabel: `${activeSectionMeta.shortLabel} · ${activeStage.stageLabel}`,
    currentQuestion: selectedSubQuestion ? selectedSubQuestion.question : activeStage.bigQuestion,
    currentText: selectedSubQuestion ? selectedSubQuestion.answer : activeStage.bigAnswer,
  };

  const requestKnowledgeSuggestion = useCallback(
    async (triggerType: 'idle_30s' | 'manual') => {
      if (!onRecommendKnowledgeCard || approvedCardsOnly.length === 0) return;
      setKnowledgeRecLoading(true);
      try {
        const rec = await onRecommendKnowledgeCard({
          topicTitle: project.topicTitle,
          topicPrompt: project.topicPrompt,
          workspaceContext: 'guided_mindmap',
          stageLabel: latestContextRef.current.stageLabel,
          currentQuestion: latestContextRef.current.currentQuestion,
          currentText: latestContextRef.current.currentText,
          triggerType,
        });
        if (rec) {
          setKnowledgeRec(rec);
        }
      } catch {
        // Non-blocking: recommendation helper never interrupts student typing
      } finally {
        setKnowledgeRecLoading(false);
      }
    },
    [onRecommendKnowledgeCard, approvedCardsOnly.length, project.topicTitle, project.topicPrompt]
  );

  // Tự động kích hoạt gợi ý thẻ kiến thức đã phê duyệt ngay khi học sinh dừng viết 30 giây
  useEffect(() => {
    if (!idleSuggestionEnabled) {
      setKnowledgeRec((prev) => (prev?.triggerType === 'idle_30s' ? null : prev));
      return;
    }
    if (
      isCompleted ||
      openedKnowledgeCard !== null ||
      !onRecommendKnowledgeCard ||
      approvedCardsOnly.length === 0
    ) {
      return;
    }

    idlePausedTriggeredRef.current = false;
    const timer = window.setTimeout(() => {
      if (idlePausedTriggeredRef.current) return;
      idlePausedTriggeredRef.current = true;
      void requestKnowledgeSuggestion('idle_30s');
    }, IDLE_DIFFICULTY_MS);

    return () => window.clearTimeout(timer);
  }, [
    idleSuggestionEnabled,
    isCompleted,
    openedKnowledgeCard,
    onRecommendKnowledgeCard,
    approvedCardsOnly.length,
    activeStage.id,
    selectedTarget,
    activityTick,
    requestKnowledgeSuggestion,
  ]);

  const handleOpenKnowledgeCard = (card: KnowledgeCard) => {
    const el = activeAnswerRef.current;
    if (el) {
      savedCursorRef.current = {
        start: el.selectionStart ?? el.value.length,
        end: el.selectionEnd ?? el.value.length,
      };
    }
    setOpenedKnowledgeCard(card);
  };

  const handleCloseKnowledgeCard = () => {
    setOpenedKnowledgeCard(null);
    window.requestAnimationFrame(() => {
      const el = activeAnswerRef.current;
      if (el) {
        el.focus();
        if (savedCursorRef.current) {
          el.setSelectionRange(savedCursorRef.current.start, savedCursorRef.current.end);
        }
      }
    });
  };

  const persistGuidedMap = useCallback(
    async (nextMap: GuidedQuestionMap, notice?: string) => {
      const stamped: GuidedQuestionMap = {
        ...nextMap,
        schemaVersion: nextMap.schemaVersion ?? 2,
        updatedAt: new Date().toISOString(),
      };
      setGuidedMap(stamped);
      if (isCompleted) return;
      setSaving(true);
      setError(null);
      try {
        await onSaveGuidedMap(project.id, stamped);
        if (notice) {
          setStatusHasFreeMapCta(false);
          setStatusNotice(notice);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Chưa thể lưu Sơ đồ dẫn dắt lúc này.');
      } finally {
        setSaving(false);
      }
    },
    [isCompleted, onSaveGuidedMap, project.id]
  );

  const handleGenerateWithAi = useCallback(
    async (silentIfFailed = false) => {
      if (!onGenerateAiGuidedMap || isCompleted || aiLoading || trialAiExhausted) return;
      setAiLoading(true);
      setError(null);
      if (!silentIfFailed) setStatusNotice(null);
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

        // Giữ nguyên các câu lớn đã hoàn thành (khớp theo focusId), cập nhật phần còn lại theo câu hỏi AI bám sát Luận đề
        const existingByFocus = new Map<string, GuidedStage>();
        for (const st of guidedMap.stages) {
          if (st.focusId && st.completed && st.bigAnswer.trim()) {
            existingByFocus.set(st.focusId, st);
          }
        }

        const mergedStages: GuidedStage[] = generated.stages.map((aiStage, idx) => {
          const bp = GUIDED_STAGE_BLUEPRINTS[idx];
          const focusKey = aiStage.focusId ?? bp?.focusId;
          const preserved = focusKey ? existingByFocus.get(focusKey) : undefined;
          if (preserved) {
            return {
              ...preserved,
              stepIndex: idx + 1,
              sectionId: bp?.sectionId ?? preserved.sectionId,
              sectionLabel: bp?.sectionLabel ?? preserved.sectionLabel,
              focusId: focusKey,
            };
          }
          return {
            ...aiStage,
            stepIndex: idx + 1,
            sectionId: aiStage.sectionId ?? bp?.sectionId,
            sectionLabel: aiStage.sectionLabel ?? bp?.sectionLabel,
            focusId: focusKey,
            stageLabel: aiStage.stageLabel || bp?.stageLabel || `Câu lớn ${idx + 1}`,
          };
        });

        const firstIncompleteIdx = mergedStages.findIndex((st) => !st.completed);
        const nextActiveIdx = firstIncompleteIdx === -1 ? 0 : firstIncompleteIdx;

        const mergedMap: GuidedQuestionMap = {
          schemaVersion: 2,
          activeStageIndex: nextActiveIdx,
          generatedByAi: true,
          updatedAt: new Date().toISOString(),
          stages: mergedStages,
        };

        await persistGuidedMap(
          mergedMap,
          'Đã tạo câu hỏi bám sát Luận đề theo 3 phần.'
        );
        const targetStage = mergedStages[nextActiveIdx];
        const firstOpen = targetStage?.subQuestions.find((sq) => !sq.answer.trim());
        setSelectedTarget(firstOpen ? firstOpen.id : 'big');
      } catch (err) {
        if (!silentIfFailed) {
          setError(
            err instanceof Error ? err.message : 'Chưa thể tạo câu hỏi dẫn dắt bằng AI lúc này.'
          );
        }
      } finally {
        setAiLoading(false);
      }
    },
    [
      aiLoading,
      guidedMap.stages,
      isCompleted,
      onGenerateAiGuidedMap,
      persistGuidedMap,
      project.id,
      trialAiExhausted,
    ]
  );

  // Bộ câu hỏi khởi tạo bám sát Luận đề đã được tạo cục bộ theo 3 phần (0 lượt gọi AI khi mở bài).
  // Học sinh chủ động bấm "Tạo câu hỏi AI" nếu muốn AI cá nhân hóa sâu hơn theo câu trả lời của mình.

  const handleSelectStage = (idx: number) => {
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
    setStatusHasFreeMapCta(false);
    setError(null);
  };

  const handleSubAnswerChange = (subId: string, value: string) => {
    setActivityTick((t) => t + 1);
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
    setActivityTick((t) => t + 1);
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
    const willOpenBig =
      selectedSubQuestion.answer.trim().length > 0 && !nextUnanswered;

    await persistGuidedMap(
      guidedMap,
      willOpenBig ? 'Đã đủ ý nhỏ — em có thể chốt Câu hỏi Lớn!' : 'Đã lưu câu trả lời.'
    );

    if (nextUnanswered) {
      setSelectedTarget(nextUnanswered.id);
    } else if (willOpenBig) {
      setSelectedTarget('big');
    }
  };

  const handleCompleteBigQuestionAndAdvance = async () => {
    if (!activeStage.bigAnswer.trim()) {
      setError('Hãy viết câu trả lời cho Câu hỏi Lớn trước khi lưu.');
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

    const nextStageObj = nextStages[nextStageIndex];
    await persistGuidedMap(
      nextMap,
      isLastStage
        ? 'Hoàn thành toàn bộ 3 phần sơ đồ dẫn dắt!'
        : `Đã lưu "${activeStage.stageLabel}" — chuyển sang "${nextStageObj.stageLabel}".`
    );

    if (!isLastStage && nextStageObj) {
      const firstOpen = nextStageObj.subQuestions.find((sq) => !sq.answer.trim());
      setSelectedTarget(firstOpen ? firstOpen.id : 'big');
    }
  };

  const handleRoleChangeForSub = (
    stageIdx: number,
    subId: string,
    role: GuidedAssignableNodeType
  ) => {
    const nextMap: GuidedQuestionMap = {
      ...guidedMap,
      stages: guidedMap.stages.map((st, idx) =>
        idx !== stageIdx
          ? st
          : {
              ...st,
              subQuestions: st.subQuestions.map((sq) =>
                sq.id === subId ? { ...sq, selectedNodeType: role } : sq
              ),
            }
      ),
    };
    setGuidedMap(nextMap);
    void persistGuidedMap(nextMap);
  };

  const handleRoleChangeForStage = (stageIdx: number, role: GuidedAssignableNodeType) => {
    const nextMap: GuidedQuestionMap = {
      ...guidedMap,
      stages: guidedMap.stages.map((st, idx) =>
        idx !== stageIdx ? st : { ...st, selectedNodeType: role }
      ),
    };
    setGuidedMap(nextMap);
    void persistGuidedMap(nextMap);
  };

  const handleSyncSingleSubToFreeMap = async (
    stage: GuidedStage,
    subId: string,
    options?: { switchToFreeform?: boolean }
  ) => {
    if (!onExportOutlineToNodes || isCompleted) return;
    const sq = stage.subQuestions.find((item) => item.id === subId);
    if (!sq || !sq.answer.trim()) {
      setError('Hãy viết câu trả lời trước khi chuyển sang Bản đồ tự do.');
      return;
    }
    const sourceKey = makeGuidedSourceKey(stage.id, sq.id);
    const role = getDefaultNodeTypeForSub(stage, sq.selectedNodeType);
    const targetParentId = selectedParentByKey[sourceKey] || null;
    const alreadyLinked = freeNodeBySourceKey.has(sourceKey);
    setSyncingKey(sourceKey);
    setError(null);
    try {
      await onSaveGuidedMap(project.id, {
        ...guidedMap,
        schemaVersion: guidedMap.schemaVersion ?? 2,
        updatedAt: new Date().toISOString(),
      });
      await onExportOutlineToNodes(
        [
          {
            sourceGuidedKey: sourceKey,
            type: role,
            title: `${stage.stageLabel}: ${sq.question.slice(0, 72)}`,
            reasoning: sq.answer.trim(),
          },
        ],
        { switchToFreeform: Boolean(options?.switchToFreeform), targetParentId }
      );
      setStatusHasFreeMapCta(!options?.switchToFreeform);
      setStatusNotice(
        alreadyLinked
          ? `Đã cập nhật câu nhỏ trên Bản đồ tự do (${getGuidedRoleLabel(role)}).`
          : `Đã chuyển câu nhỏ sang Bản đồ tự do với vai trò ${getGuidedRoleLabel(role)}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa thể chuyển ý sang Bản đồ tự do.');
    } finally {
      setSyncingKey(null);
    }
  };

  const handleSyncSingleStageToFreeMap = async (
    stage: GuidedStage,
    options?: { switchToFreeform?: boolean }
  ) => {
    if (!onExportOutlineToNodes || isCompleted) return;
    if (!stage.bigAnswer.trim()) {
      setError('Hãy viết câu trả lời cho Câu hỏi Lớn trước khi chuyển sang Bản đồ tự do.');
      return;
    }
    const sourceKey = makeGuidedSourceKey(stage.id);
    const role = getDefaultNodeTypeForStage(stage);
    const targetParentId = selectedParentByKey[sourceKey] || null;
    const alreadyLinked = freeNodeBySourceKey.has(sourceKey);
    setSyncingKey(sourceKey);
    setError(null);
    try {
      await onSaveGuidedMap(project.id, {
        ...guidedMap,
        schemaVersion: guidedMap.schemaVersion ?? 2,
        updatedAt: new Date().toISOString(),
      });
      const prefix = stage.sectionLabel ? `${stage.sectionLabel} · ${stage.stageLabel}` : stage.stageLabel;
      await onExportOutlineToNodes(
        [
          {
            sourceGuidedKey: sourceKey,
            type: role,
            title: `${prefix}: ${stage.bigQuestion.slice(0, 72)}`,
            reasoning: stage.bigAnswer.trim(),
          },
        ],
        { switchToFreeform: Boolean(options?.switchToFreeform), targetParentId }
      );
      setStatusHasFreeMapCta(!options?.switchToFreeform);
      setStatusNotice(
        alreadyLinked
          ? `Đã cập nhật "${stage.stageLabel}" trên Bản đồ tự do (${getGuidedRoleLabel(role)}).`
          : `Đã chuyển "${stage.stageLabel}" sang Bản đồ tự do (${getGuidedRoleLabel(role)}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa thể chuyển ý sang Bản đồ tự do.');
    } finally {
      setSyncingKey(null);
    }
  };

  const totalTransferableCount = useMemo(() => {
    let count = 0;
    for (const st of guidedMap.stages) {
      if (st.bigAnswer.trim().length > 0) count += 1;
      for (const sq of st.subQuestions) {
        if (sq.answer.trim().length > 0) count += 1;
      }
    }
    return count;
  }, [guidedMap.stages]);

  const handleExportToFreeMap = async () => {
    if (!onExportOutlineToNodes || exporting || isCompleted) return;
    const items: GuidedExportNodeItem[] = [];
    for (const st of guidedMap.stages) {
      if (st.bigAnswer.trim().length > 0) {
        const role = getDefaultNodeTypeForStage(st);
        const prefix = st.sectionLabel ? `${st.sectionLabel} · ${st.stageLabel}` : st.stageLabel;
        items.push({
          sourceGuidedKey: makeGuidedSourceKey(st.id),
          type: role,
          title: `${prefix}: ${st.bigQuestion.slice(0, 72)}`,
          reasoning: st.bigAnswer.trim(),
        });
      }
      for (const sq of st.subQuestions) {
        if (sq.answer.trim().length > 0) {
          const subKey = makeGuidedSourceKey(st.id, sq.id);
          items.push({
            sourceGuidedKey: subKey,
            type: getDefaultNodeTypeForSub(st, sq.selectedNodeType),
            title: `${st.stageLabel}: ${sq.question.slice(0, 72)}`,
            reasoning: sq.answer.trim(),
          });
        }
      }
    }
    if (items.length === 0) return;
    setExporting(true);
    setError(null);
    try {
      await onSaveGuidedMap(project.id, {
        ...guidedMap,
        schemaVersion: guidedMap.schemaVersion ?? 2,
        updatedAt: new Date().toISOString(),
      });
      await onExportOutlineToNodes(items, { switchToFreeform: true });
      setStatusHasFreeMapCta(false);
      setStatusNotice(`Đã chuyển ${items.length} câu trả lời sang Bản đồ tự do.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa thể chuyển sang Bản đồ tự do.');
    } finally {
      setExporting(false);
    }
  };

  const handleRequestAiReview = async (target: 'big' | string) => {
    if (!onReviewGuidedAnswer || isCompleted || trialAiExhausted || reviewLoadingKey) return;
    const isBig = target === 'big';
    const sq = isBig ? null : activeStage.subQuestions.find((q) => q.id === target) || null;
    const studentAnswer = (isBig ? activeStage.bigAnswer : sq?.answer || '').trim();
    if (studentAnswer.length < 8) {
      setError('Em hãy viết ít nhất 1 câu hoàn chỉnh để AI nhận xét chính xác nhé.');
      return;
    }

    const key = isBig ? makeGuidedSourceKey(activeStage.id) : makeGuidedSourceKey(activeStage.id, sq!.id);
    const question = isBig ? activeStage.bigQuestion : sq!.question;
    const currentNodeType = isBig
      ? getDefaultNodeTypeForStage(activeStage)
      : getDefaultNodeTypeForSub(activeStage, sq?.selectedNodeType);
    const subAnswersSummary = isBig
      ? activeStage.subQuestions
          .filter((item) => item.answer.trim())
          .map((item) => `- ${item.question}: ${item.answer.trim()}`)
          .join('\n')
      : undefined;

    setReviewLoadingKey(key);
    setError(null);
    try {
      const review = await onReviewGuidedAnswer({
        topicTitle: project.topicTitle,
        topicPrompt: project.topicPrompt,
        stanceGroup: project.stanceGroup,
        stageLabel: `${activeSectionMeta.shortLabel} · ${activeStage.stageLabel}`,
        question,
        studentAnswer,
        currentNodeType,
        subAnswersSummary,
      });

      const nextMap: GuidedQuestionMap = {
        ...guidedMap,
        stages: guidedMap.stages.map((st, idx) => {
          if (idx !== activeIndex) return st;
          if (isBig) {
            return { ...st, aiReview: review };
          }
          return {
            ...st,
            subQuestions: st.subQuestions.map((item) =>
              item.id === sq!.id ? { ...item, aiReview: review } : item
            ),
          };
        }),
      };

      setDismissedReviewKeys((prev) => ({ ...prev, [key]: false }));
      await persistGuidedMap(nextMap, 'AI đã nhận xét và gợi ý điều chỉnh câu trả lời.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa thể nhận xét câu trả lời lúc này.');
    } finally {
      setReviewLoadingKey(null);
    }
  };

  const handleApplyRevisedSuggestion = (target: 'big' | string, revisedText: string) => {
    const clean = revisedText.trim();
    if (!clean) return;
    if (target === 'big') {
      const key = makeGuidedSourceKey(activeStage.id);
      setPreviousAnswerSnapshot({ key, text: activeStage.bigAnswer });
      const nextMap: GuidedQuestionMap = {
        ...guidedMap,
        stages: guidedMap.stages.map((st, idx) =>
          idx !== activeIndex ? st : { ...st, bigAnswer: clean }
        ),
      };
      void persistGuidedMap(nextMap, 'Đã áp dụng câu điều chỉnh (em có thể chỉnh sửa thêm hoặc hoàn tác).');
    } else {
      const sq = activeStage.subQuestions.find((q) => q.id === target);
      if (!sq) return;
      const key = makeGuidedSourceKey(activeStage.id, sq.id);
      setPreviousAnswerSnapshot({ key, text: sq.answer });
      const nextMap: GuidedQuestionMap = {
        ...guidedMap,
        stages: guidedMap.stages.map((st, idx) =>
          idx !== activeIndex
            ? st
            : {
                ...st,
                subQuestions: st.subQuestions.map((item) =>
                  item.id === target ? { ...item, answer: clean } : item
                ),
              }
        ),
      };
      void persistGuidedMap(nextMap, 'Đã áp dụng câu điều chỉnh (em có thể chỉnh sửa thêm hoặc hoàn tác).');
    }
  };

  const handleUndoRevisedSuggestion = (target: 'big' | string) => {
    if (!previousAnswerSnapshot) return;
    if (target === 'big') {
      handleBigAnswerChange(previousAnswerSnapshot.text);
    } else {
      handleSubAnswerChange(target, previousAnswerSnapshot.text);
    }
    setPreviousAnswerSnapshot(null);
    setStatusNotice('Đã khôi phục câu trả lời ban đầu của em.');
  };

  const handleFetchAiEvidence = async () => {
    if (!onSuggestTopicEvidence || evidenceLoading || trialAiExhausted) return;
    setEvidenceLoading(true);
    setError(null);
    try {
      const list = await onSuggestTopicEvidence({
        topicTitle: project.topicTitle,
        topicPrompt: project.topicPrompt,
        stanceGroup: project.stanceGroup,
        focusStageLabel: activeStage.stageLabel,
      });
      setAiEvidences(list);
      setEvidenceOpen(true);
      if (list.length > 0) {
        setStatusNotice(`Đã tạo ${list.length} gợi ý bằng chứng bám sát đề bài.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa thể tạo gợi ý bằng chứng lúc này.');
    } finally {
      setEvidenceLoading(false);
    }
  };

  const handleInsertEvidenceIntoAnswer = (ev: TopicEvidenceSuggestion) => {
    const snippet = `Bằng chứng: ${ev.title} — ${ev.summary}`;
    if (selectedSubQuestion) {
      const current = selectedSubQuestion.answer.trim();
      const nextVal = current ? `${current}\n${snippet}` : snippet;
      handleSubAnswerChange(selectedSubQuestion.id, nextVal.slice(0, 600));
    } else {
      const current = activeStage.bigAnswer.trim();
      const nextVal = current ? `${current}\n${snippet}` : snippet;
      handleBigAnswerChange(nextVal.slice(0, 1200));
    }
    setStatusNotice('Đã chèn gợi ý bằng chứng vào ô trả lời — em hãy diễn đạt lại theo ý mình nhé.');
  };

  const handleAddEvidenceToFreeMap = async (ev: TopicEvidenceSuggestion) => {
    if (!onExportOutlineToNodes || isCompleted) return;
    const sourceKey = `evidence:${ev.id}`;
    setSyncingKey(sourceKey);
    setError(null);
    try {
      await onExportOutlineToNodes(
        [
          {
            sourceGuidedKey: sourceKey,
            type: 'evidence',
            title: ev.title,
            reasoning: `${ev.summary}\n[Nguồn kiểm chứng: ${ev.sourceHint}]\n[Cách dùng: ${ev.howToUse}]`,
          },
        ],
        { switchToFreeform: false }
      );
      setStatusNotice('Đã thêm bằng chứng làm nút Dẫn chứng trên Sơ đồ tự do.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa thể thêm bằng chứng vào Sơ đồ tự do.');
    } finally {
      setSyncingKey(null);
    }
  };

  const nextStagePreview =
    activeIndex < guidedMap.stages.length - 1 ? guidedMap.stages[activeIndex + 1] : null;
  const nextStageSection = nextStagePreview
    ? GUIDED_SECTIONS[getStageSectionId(nextStagePreview, activeIndex + 1)]
    : null;

  return (
    <div className="space-y-4">
      {/* Thanh 3 phần dẫn dắt (1. Hiểu vấn đề · 2. Bàn luận vấn đề · 3. Mở rộng vấn đề) + nút tạo câu hỏi AI */}
      <div className="rounded-xl border border-[#B7D4DB] bg-white p-3.5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-[#4B646B]">
            <span className="font-semibold text-[#12262B]">
              Lộ trình 3 phần ({guidedMap.stages.filter((s) => s.completed).length}/
              {guidedMap.stages.length} câu lớn)
            </span>
            {aiLoading && (
              <span className="inline-flex items-center gap-1 text-[#1C5D73]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Đang tạo câu hỏi theo Luận đề...
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {saving && <span className="text-xs text-[#2E7D96]">Đang lưu...</span>}
            {!isCompleted &&
              onRecommendKnowledgeCard &&
              approvedCardsOnly.length > 0 &&
              onToggleIdleSuggestion && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={idleSuggestionEnabled}
                  onClick={() => onToggleIdleSuggestion(!idleSuggestionEnabled)}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    idleSuggestionEnabled
                      ? 'border-[#8FC4A3] bg-[#EFF8F2] text-[#1F5E3B] hover:bg-[#E1F1E6]'
                      : 'border-[#CBD9DD] bg-[#F7FAFA] text-[#59747B] hover:bg-[#EDF3F5]'
                  }`}
                  title={
                    idleSuggestionEnabled
                      ? 'Tự gợi ý thẻ kiến thức sau 30s dừng viết'
                      : 'Bật gợi ý thẻ kiến thức sau 30s dừng viết'
                  }
                >
                  <span
                    className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                      idleSuggestionEnabled ? 'bg-[#2E7D52]' : 'bg-[#B4C6CB]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3 w-3 transform rounded-full bg-white shadow-xs transition-transform ${
                        idleSuggestionEnabled ? 'translate-x-3.5' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                  <span>Gợi ý 30s: {idleSuggestionEnabled ? 'Bật' : 'Tắt'}</span>
                </button>
              )}
            {!isCompleted && onGenerateAiGuidedMap && (
              <button
                type="button"
                onClick={() => void handleGenerateWithAi(false)}
                disabled={aiLoading || trialAiExhausted}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#8FC4A3] bg-[#EFF8F2] px-3 py-1.5 text-xs font-semibold text-[#2E6B4B] transition-colors hover:bg-[#E1F1E6] disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {aiLoading
                  ? 'Đang tạo...'
                  : guidedMap.generatedByAi
                    ? 'Làm mới câu hỏi'
                    : 'Tạo câu hỏi AI'}
              </button>
            )}
          </div>
        </div>

        {/* 3 khối Phần lớn + các Câu hỏi lớn bên trong từng phần */}
        {isV2ThreeSection ? (
          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-3">
            {sectionGroups.map(({ meta, items, doneCount }) => {
              const isSectionActive = meta.id === activeSectionId;
              const isSectionDone = doneCount === items.length && items.length > 0;
              return (
                <div
                  key={meta.id}
                  className={`rounded-xl border p-2.5 transition-colors ${
                    isSectionActive
                      ? 'border-[#2E7D96] bg-[#F3FAFC]'
                      : isSectionDone
                        ? 'border-[#8FC4A3] bg-[#F4FAF6]'
                        : 'border-[#DCEBED] bg-[#FAFCFD]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 px-1">
                    <span
                      className={`text-xs font-bold ${
                        isSectionActive
                          ? 'text-[#144B5E]'
                          : isSectionDone
                            ? 'text-[#1F5E3B]'
                            : 'text-[#35525A]'
                      }`}
                    >
                      {meta.order}. {meta.shortLabel}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-[#5B767E] tabular-nums">
                      {doneCount}/{items.length}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {items.map(({ stage, idx }) => {
                      const isCurrent = idx === activeIndex;
                      return (
                        <button
                          key={stage.id}
                          type="button"
                          onClick={() => handleSelectStage(idx)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                            isCurrent
                              ? 'border-[#2E7D96] bg-[#2E7D96] text-white shadow-xs'
                              : stage.completed
                                ? 'border-[#8FC4A3] bg-[#EFF8F2] text-[#1F5E3B] hover:bg-[#E1F1E6]'
                                : 'border-[#C8DFE5] bg-white text-[#233E45] hover:border-[#2E7D96]'
                          }`}
                        >
                          {stage.completed ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <span className="font-mono text-[11px] opacity-75">{idx + 1}.</span>
                          )}
                          <span>{stage.stageLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {guidedMap.stages.map((stage, idx) => {
              const isCurrent = idx === activeIndex;
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => handleSelectStage(idx)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    isCurrent
                      ? 'border-[#2E7D96] bg-[#2E7D96] text-white shadow-xs'
                      : stage.completed
                        ? 'border-[#8FC4A3] bg-[#EFF8F2] text-[#2E6B4B] hover:bg-[#E1F1E6]'
                        : 'border-[#B7D4DB] bg-[#F7FBFA] text-[#1C5D73] hover:bg-[#EAF4F6]'
                  }`}
                >
                  {stage.completed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <span className="font-mono text-[11px]">{idx + 1}.</span>
                  )}
                  <span>{stage.stageLabel}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {statusNotice && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#8FC4A3] bg-[#EFF8F2] px-4 py-2.5 text-xs font-medium text-[#2E6B4B]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{statusNotice}</span>
          </div>
          {statusHasFreeMapCta && onSwitchToFreeMap && (
            <button
              type="button"
              onClick={onSwitchToFreeMap}
              className="inline-flex items-center gap-1 rounded-lg bg-[#1F5E3B] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#174B2F]"
            >
              <span>Xem trên Bản đồ tự do</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          )}
        </div>
      )}

      {/* Bố cục 2 vùng: Trái = Mindmap Câu hỏi (7 cột) | Phải = Khung trả lời tập trung (5 cột) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* VÙNG TRÁI: Sơ đồ Mindmap trực quan */}
        <section className="rounded-xl border border-[#A5CBD6] bg-[#F7FBFA] p-5 shadow-xs lg:col-span-7">
          <div className="flex flex-col items-center">
            {/* 1. Nút gốc: Luận đề */}
            <div className="w-full max-w-xl rounded-xl border border-[#2E7D96] bg-[#E8F4F7] px-4 py-2.5 text-center shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#1C5D73]">
                  <Target className="h-3.5 w-3.5" />
                  <span>Luận đề bài viết</span>
                </div>
                {onRenewLuanDe && !isCompleted && (
                  <button
                    type="button"
                    disabled={renewingLuanDe || !canRenewLuanDe}
                    onClick={() => void onRenewLuanDe()}
                    title={
                      !canRenewLuanDe
                        ? 'Thu hồi bài nộp trước khi đổi Luận đề'
                        : 'Đổi Luận đề mới và tạo lại câu hỏi dẫn dắt'
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-[#89BDCC] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#1C5D73] transition-colors hover:bg-[#F1F9FB] disabled:opacity-50 whitespace-nowrap"
                  >
                    <RefreshCw className={`h-3 w-3 ${renewingLuanDe ? 'animate-spin' : ''}`} />
                    {renewingLuanDe ? 'Đang đổi...' : 'Đổi luận đề'}
                  </button>
                )}
              </div>
              <p className="mt-1 text-xs font-semibold text-[#12262B] sm:text-sm">
                {project.topicTitle}
              </p>
              {project.topicPrompt &&
                project.topicPrompt.trim() !== project.topicTitle.trim() && (
                  <p className="mt-1 line-clamp-2 text-[11px] text-[#3E5C64]">
                    {project.topicPrompt}
                  </p>
                )}
            </div>

            {/* Mũi tên nối Luận đề -> Câu hỏi Lớn */}
            <svg viewBox="0 0 120 34" className="h-8 w-24 shrink-0" aria-hidden="true">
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

            {/* 2. Nút trung tâm: Câu hỏi Lớn */}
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
                  {activeSectionMeta.label} · {activeStage.stageLabel}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {freeNodeBySourceKey.has(makeGuidedSourceKey(activeStage.id)) && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[#E0F3E8] px-2 py-0.5 text-[10px] font-semibold text-[#1B5836]">
                      <GitBranch className="h-3 w-3" />
                      Đã chuyển tự do
                    </span>
                  )}
                  {activeStage.completed ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[#E5F4EB] px-2 py-0.5 text-[#1F5E3B]">
                      <CheckCircle2 className="h-3 w-3" />
                      Đã xong
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[#EEF6F8] px-2 py-0.5 text-[#1C5D73]">
                      {answeredSubCount}/{activeStage.subQuestions.length} câu nhỏ
                    </span>
                  )}
                </div>
              </div>

              <h3 className="mt-1.5 font-display text-sm font-semibold leading-snug text-[#12262B] sm:text-base">
                {activeStage.bigQuestion}
              </h3>

              {activeStage.bigAnswer.trim() ? (
                <p className="mt-2 line-clamp-2 rounded-lg border border-[#CFE5D7] bg-[#F4FAF6] px-3 py-1.5 text-xs text-[#243B41]">
                  <span className="font-semibold text-[#2E6B4B]">Câu trả lời: </span>
                  {activeStage.bigAnswer}
                </p>
              ) : (
                <p className="mt-1.5 text-xs text-[#4B646B]">{activeStage.writingDirection}</p>
              )}
            </button>

            {/* 3. Các dây nối tỏa từ Câu hỏi Lớn xuống Câu hỏi nhỏ */}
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

            {/* 4. Các nút Câu hỏi nhỏ */}
            <div
              className={`mt-3 grid w-full grid-cols-1 gap-3 sm:mt-0 ${
                activeStage.subQuestions.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
              }`}
            >
              {activeStage.subQuestions.map((sq, idx) => {
                const answered = sq.answer.trim().length > 0;
                const selected = selectedTarget === sq.id;
                const isTransferred = freeNodeBySourceKey.has(makeGuidedSourceKey(activeStage.id, sq.id));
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
                      <div className="flex items-center gap-1">
                        {isTransferred && (
                          <span
                            title="Đã chuyển sang Bản đồ tự do"
                            className="inline-flex items-center gap-0.5 rounded bg-[#E0F3E8] px-1.5 py-0.5 text-[10px] font-semibold text-[#1B5836]"
                          >
                            <GitBranch className="h-2.5 w-2.5" />
                            Tự do
                          </span>
                        )}
                        {answered ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#2E6B4B]" />
                        ) : (
                          <span className="text-[10px] font-medium text-[#7E989F]">Trả lời</span>
                        )}
                      </div>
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

            {/* 5. Mũi tên dẫn tiếp sang Câu hỏi Lớn kế tiếp */}
            <svg viewBox="0 0 120 34" className="h-8 w-24 shrink-0" aria-hidden="true">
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
                onClick={() => handleSelectStage(activeIndex + 1)}
                className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                  activeStage.completed
                    ? 'border-[#4A9369] bg-[#EFF8F2] text-[#2E6B4B] hover:bg-[#DFEFE4]'
                    : 'border-[#B7D4DB] bg-white text-[#1C5D73] hover:bg-[#EAF4F7]'
                }`}
              >
                <ArrowRight className="h-3.5 w-3.5" />
                <span>
                  Tiếp theo:{' '}
                  {nextStageSection && nextStageSection.id !== activeSectionId
                    ? `${nextStageSection.shortLabel} · `
                    : ''}
                  {nextStagePreview.stageLabel}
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
                    ? 'Đã hoàn thành cả 3 phần dẫn dắt!'
                    : 'Bước cuối: Mở rộng & Liên hệ bản thân'}
                </span>
              </div>
            )}
          </div>
        </section>

        {/* VÙNG PHẢI: Khung trả lời tập trung (5 cột) */}
        <aside className="flex flex-col gap-4 lg:col-span-5">
          {selectedSubQuestion ? (
            <div className="rounded-xl border border-[#A5CBD6] bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#1C5D73]">
                <span>
                  {activeStage.stageLabel} · Câu nhỏ{' '}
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
                ref={activeAnswerRef}
                rows={5}
                value={selectedSubQuestion.answer}
                readOnly={isCompleted}
                maxLength={600}
                onFocus={() => setActivityTick((t) => t + 1)}
                onChange={(e) => handleSubAnswerChange(selectedSubQuestion.id, e.target.value)}
                placeholder="Viết câu trả lời ngắn gọn theo ý của em..."
                className="mt-3 w-full rounded-lg border border-[#B7D4DB] bg-[#FAFDFD] px-3.5 py-2.5 text-sm leading-relaxed text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:bg-white focus:outline-none"
              />

              {/* Chọn vai trò & Liên kết trực tiếp sang Sơ đồ tự do */}
              {(() => {
                const subKey = makeGuidedSourceKey(activeStage.id, selectedSubQuestion.id);
                const subRole = getDefaultNodeTypeForSub(activeStage, selectedSubQuestion.selectedNodeType);
                const linkedNode = freeNodeBySourceKey.get(subKey);
                const subReview = selectedSubQuestion.aiReview;
                const isReviewDismissed = dismissedReviewKeys[subKey];
                const isSyncingThis = syncingKey === subKey;
                const isReviewingThis = reviewLoadingKey === subKey;
                const canUndo = previousAnswerSnapshot?.key === subKey;

                return (
                  <>
                    {!isCompleted && (
                      <div className="mt-3 rounded-xl border border-[#B7DBC6] bg-[#F4FAF6] p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <GitBranch className="h-3.5 w-3.5 text-[#1F5E3B]" />
                            <span className="text-xs font-semibold text-[#174B2F]">
                              Chuyển sang Bản đồ tự do
                            </span>
                            {linkedNode && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-[#DEF2E6] px-1.5 py-0.5 text-[10px] font-semibold text-[#1F5E3B]">
                                <Check className="h-3 w-3" />
                                Đã chuyển ({getGuidedRoleLabel(linkedNode.type as GuidedAssignableNodeType)})
                              </span>
                            )}
                          </div>
                          {onReviewGuidedAnswer && (
                            <button
                              type="button"
                              disabled={
                                Boolean(reviewLoadingKey) ||
                                trialAiExhausted ||
                                selectedSubQuestion.answer.trim().length < 8
                              }
                              onClick={() => void handleRequestAiReview(selectedSubQuestion.id)}
                              className="inline-flex items-center gap-1 rounded-md border border-[#A5CBD6] bg-white px-2 py-1 text-[11px] font-semibold text-[#1C5D73] hover:bg-[#EAF4F7] disabled:opacity-50"
                            >
                              {isReviewingThis ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <MessageSquareText className="h-3 w-3" />
                              )}
                              {isReviewingThis ? 'Đang nhận xét...' : 'AI nhận xét'}
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <label className="flex flex-col gap-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-[#35525A]">
                              Vai trò trên Bản đồ tự do
                            </span>
                            <select
                              aria-label="Chọn vai trò cho câu trả lời trên Bản đồ tự do"
                              value={subRole}
                              onChange={(e) =>
                                handleRoleChangeForSub(
                                  activeIndex,
                                  selectedSubQuestion.id,
                                  e.target.value as GuidedAssignableNodeType
                                )
                              }
                              className="w-full rounded-md border border-[#B7D4DB] bg-white px-2 py-1.5 text-[11px] font-semibold text-[#144B5E] focus:border-[#2E7D96] focus:outline-none"
                            >
                              {GUIDED_ROLE_OPTIONS.map((opt) => (
                                <option key={opt.type} value={opt.type}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </label>

                          {existingFreeNodes.length > 0 && (
                            <label className="flex flex-col gap-1">
                              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#35525A]">
                                Nối vào nút (tuỳ chọn)
                              </span>
                              <select
                                aria-label="Chọn nút cha trên Bản đồ tự do"
                                value={selectedParentByKey[subKey] || ''}
                                onChange={(e) =>
                                  setSelectedParentByKey((prev) => ({
                                    ...prev,
                                    [subKey]: e.target.value,
                                  }))
                                }
                                className="w-full rounded-md border border-[#B7D4DB] bg-white px-2 py-1.5 text-[11px] font-medium text-[#233E45] focus:border-[#2E7D96] focus:outline-none"
                              >
                                <option value="">Tự động chọn nút cha phù hợp</option>
                                {existingFreeNodes
                                  .filter((node) => node.id !== linkedNode?.id)
                                  .map((node) => (
                                    <option key={node.id} value={node.id}>
                                      [{FREE_NODE_TYPE_LABELS[node.type]}]{' '}
                                      {node.title.length > 42
                                        ? `${node.title.slice(0, 40)}...`
                                        : node.title}
                                    </option>
                                  ))}
                              </select>
                            </label>
                          )}
                        </div>

                        {onExportOutlineToNodes && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              disabled={isSyncingThis || !selectedSubQuestion.answer.trim()}
                              onClick={() =>
                                void handleSyncSingleSubToFreeMap(
                                  activeStage,
                                  selectedSubQuestion.id,
                                  { switchToFreeform: false }
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E7D52] px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs transition-colors hover:bg-[#236340] disabled:opacity-50"
                            >
                              {isSyncingThis ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Send className="h-3.5 w-3.5" />
                              )}
                              {linkedNode ? 'Cập nhật trên Bản đồ tự do' : 'Chuyển sang Bản đồ tự do'}
                            </button>
                            <button
                              type="button"
                              disabled={isSyncingThis || !selectedSubQuestion.answer.trim()}
                              onClick={() =>
                                void handleSyncSingleSubToFreeMap(
                                  activeStage,
                                  selectedSubQuestion.id,
                                  { switchToFreeform: true }
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-[#8FC4A3] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#1F5E3B] transition-colors hover:bg-[#E7F4EC] disabled:opacity-50"
                            >
                              <span>{linkedNode ? 'Cập nhật & Mở Bản đồ' : 'Chuyển & Mở Bản đồ'}</span>
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {canUndo && !isCompleted && (
                      <div className="mt-2 flex items-center justify-between rounded-lg border border-[#DCEBED] bg-[#F7FBFA] px-2.5 py-1.5 text-[11px] text-[#35525A]">
                        <span>Đã áp dụng gợi ý điều chỉnh.</span>
                        <button
                          type="button"
                          onClick={() => handleUndoRevisedSuggestion(selectedSubQuestion.id)}
                          className="inline-flex items-center gap-1 font-semibold text-[#1C5D73] hover:underline"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Hoàn tác
                        </button>
                      </div>
                    )}

                    {subReview && !isReviewDismissed && (
                      <div className="mt-2.5 rounded-xl border border-[#A5CBD6] bg-[#F4FAFC] p-3 text-xs space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Sparkles className="h-3.5 w-3.5 text-[#1C5D73]" />
                            <span className="font-semibold text-[#12262B]">AI nhận xét</span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                subReview.alignmentLevel === 'tot'
                                  ? 'bg-[#E5F4EB] text-[#1F5E3B]'
                                  : subReview.alignmentLevel === 'kha'
                                    ? 'bg-[#E8F4F7] text-[#144B5E]'
                                    : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {subReview.alignmentLevel === 'tot'
                                ? 'Bám sát'
                                : subReview.alignmentLevel === 'kha'
                                  ? 'Khá ổn'
                                  : 'Cần bổ sung'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setDismissedReviewKeys((prev) => ({ ...prev, [subKey]: true }))
                            }
                            aria-label="Đóng nhận xét AI"
                            className="rounded p-0.5 text-[#59747B] hover:bg-[#E1EEF2]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <p className="text-[#233E45]">{subReview.summaryFeedback}</p>
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 text-[11px]">
                          <div className="rounded-lg bg-white/90 px-2.5 py-1.5 border border-[#D4E9DC]">
                            <span className="font-semibold text-[#1F5E3B]">Điểm mạnh: </span>
                            <span className="text-[#2C444B]">{subReview.strengths}</span>
                          </div>
                          <div className="rounded-lg bg-white/90 px-2.5 py-1.5 border border-amber-200">
                            <span className="font-semibold text-amber-800">Cần chỉnh: </span>
                            <span className="text-[#2C444B]">{subReview.gapsToImprove}</span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DCEBED] bg-white px-2.5 py-1.5 text-[11px]">
                          <span className="text-[#2C444B]">
                            Vai trò phù hợp:{' '}
                            <strong className="text-[#144B5E]">
                              {getGuidedRoleLabel(subReview.suggestedNodeType)}
                            </strong>
                            {subReview.roleReason ? ` — ${subReview.roleReason}` : ''}
                          </span>
                          {!isCompleted && subReview.suggestedNodeType !== subRole && (
                            <button
                              type="button"
                              onClick={() =>
                                handleRoleChangeForSub(
                                  activeIndex,
                                  selectedSubQuestion.id,
                                  subReview.suggestedNodeType
                                )
                              }
                              className="rounded-md bg-[#E8F4F7] px-2 py-0.5 font-semibold text-[#144B5E] hover:bg-[#D5EAF0]"
                            >
                              Chọn làm {getGuidedRoleLabel(subReview.suggestedNodeType)}
                            </button>
                          )}
                        </div>

                        {subReview.revisedSuggestion && (
                          <div className="rounded-lg border border-[#B7D4DB] bg-white p-2.5 text-[11px] space-y-1.5">
                            <div className="font-semibold text-[#1C5D73]">
                              Gợi ý điều chỉnh diễn đạt:
                            </div>
                            <p className="leading-relaxed text-[#172B30]">
                              {subReview.revisedSuggestion}
                            </p>
                            {!isCompleted && (
                              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleApplyRevisedSuggestion(
                                      selectedSubQuestion.id,
                                      subReview.revisedSuggestion
                                    )
                                  }
                                  className="rounded-md bg-[#2E7D96] px-2.5 py-1 font-semibold text-white hover:bg-[#23657B]"
                                >
                                  Áp dụng điều chỉnh
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDismissedReviewKeys((prev) => ({ ...prev, [subKey]: true }))
                                  }
                                  className="rounded-md border border-[#CBD9DD] px-2.5 py-1 font-medium text-[#4B646B] hover:bg-[#F3F8FA]"
                                >
                                  Giữ câu của em
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                );
              })()}

              {recommendedCard && knowledgeRec && (
                <div className="mt-3 rounded-xl border border-[#8FC4A3] bg-[#F2FAF5] p-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[#1F5E3B]">
                        <Sparkles className="h-3.5 w-3.5 shrink-0" />
                        <span className="rounded bg-[#144B5E] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white tabular-nums">
                          {recommendedCard.skillCode}
                        </span>
                        <span>
                          {knowledgeRec.triggerType === 'idle_30s'
                            ? 'Gợi ý sau 30s dừng viết'
                            : 'Thẻ kiến thức gợi ý'}
                        </span>
                      </div>
                      <p className="mt-1 font-semibold text-[#12262B]">{recommendedCard.title}</p>
                      <p className="mt-0.5 leading-relaxed text-[#335443]">{knowledgeRec.reason}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setKnowledgeRec(null)}
                      aria-label="Đóng gợi ý thẻ kiến thức"
                      className="rounded p-1 text-[#59747B] hover:bg-[#DFEFE4]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenKnowledgeCard(recommendedCard)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1F5E3B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#174B2F]"
                    >
                      <BookOpenCheck className="h-3.5 w-3.5 shrink-0" />
                      Mở thẻ kiến thức
                    </button>
                  </div>
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedTarget('big')}
                    className="text-xs font-medium text-[#4B646B] hover:text-[#1C5D73]"
                  >
                    Sang Câu hỏi Lớn
                  </button>
                  {!isCompleted && onRecommendKnowledgeCard && approvedCardsOnly.length > 0 && (
                    <button
                      type="button"
                      disabled={knowledgeRecLoading}
                      onClick={() => void requestKnowledgeSuggestion('manual')}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#8FC4A3] bg-[#F4FAF6] px-2.5 py-1 text-[11px] font-semibold text-[#1F5E3B] hover:bg-[#E4F3E9] disabled:opacity-50"
                    >
                      <BookOpenCheck className="h-3.5 w-3.5 shrink-0" />
                      {knowledgeRecLoading ? 'Đang tìm...' : 'Xem thẻ kiến thức'}
                    </button>
                  )}
                </div>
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
                          ? 'Lưu & Câu tiếp'
                          : 'Lưu & Mở Câu lớn'}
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
                  {activeSectionMeta.label} · {activeStage.stageLabel}
                </span>
                <span className="font-mono text-[11px] text-[#2E6B4B] tabular-nums">
                  {answeredSubCount}/{activeStage.subQuestions.length} ý nhỏ
                </span>
              </div>

              <h3 className="mt-2 font-display text-base font-semibold leading-snug text-[#12262B]">
                {activeStage.bigQuestion}
              </h3>

              <p className="mt-1 text-xs text-[#4B646B]">{activeStage.writingDirection}</p>

              {/* Tóm tắt các câu nhỏ (chạm để trả lời hoặc chỉnh sửa) */}
              <div className="mt-3 space-y-1.5 rounded-lg border border-[#DCEBED] bg-[#F7FBFA] p-3 text-xs">
                <div className="font-semibold text-[#1C5D73]">
                  Các ý gợi mở (nhấn để bổ sung):
                </div>
                {activeStage.subQuestions.map((sq, idx) => {
                  const done = sq.answer.trim().length > 0;
                  return (
                    <button
                      key={sq.id}
                      type="button"
                      onClick={() => setSelectedTarget(sq.id)}
                      className="flex w-full items-start justify-between gap-2 rounded-md border border-transparent bg-white/80 px-2.5 py-1.5 text-left hover:border-[#A5CBD6]"
                    >
                      <span className="min-w-0 flex-1 text-[#2C444B]">
                        <span className="font-semibold text-[#2E6B4B]">{idx + 1}.</span>{' '}
                        {done ? sq.answer : sq.question}
                      </span>
                      {done ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2E6B4B]" />
                      ) : (
                        <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2E7D96]" />
                      )}
                    </button>
                  );
                })}
              </div>

              <textarea
                ref={activeAnswerRef}
                rows={5}
                value={activeStage.bigAnswer}
                readOnly={isCompleted}
                maxLength={1200}
                onFocus={() => setActivityTick((t) => t + 1)}
                onChange={(e) => handleBigAnswerChange(e.target.value)}
                placeholder="Gom các ý nhỏ trên thành câu trả lời hoàn chỉnh cho phần này..."
                className="mt-3 w-full rounded-lg border border-[#8FC4A3] bg-white px-3.5 py-2.5 text-sm leading-relaxed text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
              />

              {/* Chọn vai trò, AI nhận xét & Liên kết sang Sơ đồ tự do cho Câu hỏi Lớn */}
              {(() => {
                const bigKey = makeGuidedSourceKey(activeStage.id);
                const stageRole = getDefaultNodeTypeForStage(activeStage);
                const linkedNode = freeNodeBySourceKey.get(bigKey);
                const bigReview = activeStage.aiReview;
                const isReviewDismissed = dismissedReviewKeys[bigKey];
                const isSyncingThis = syncingKey === bigKey;
                const isReviewingThis = reviewLoadingKey === bigKey;
                const canUndo = previousAnswerSnapshot?.key === bigKey;

                return (
                  <>
                    {!isCompleted && (
                      <div className="mt-3 rounded-xl border border-[#B7DBC6] bg-[#F4FAF6] p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <GitBranch className="h-3.5 w-3.5 text-[#1F5E3B]" />
                            <span className="text-xs font-semibold text-[#174B2F]">
                              Chuyển sang Bản đồ tự do
                            </span>
                            {linkedNode && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-[#DEF2E6] px-1.5 py-0.5 text-[10px] font-semibold text-[#1F5E3B]">
                                <Check className="h-3 w-3" />
                                Đã chuyển ({getGuidedRoleLabel(linkedNode.type as GuidedAssignableNodeType)})
                              </span>
                            )}
                          </div>
                          {onReviewGuidedAnswer && (
                            <button
                              type="button"
                              disabled={
                                Boolean(reviewLoadingKey) ||
                                trialAiExhausted ||
                                activeStage.bigAnswer.trim().length < 8
                              }
                              onClick={() => void handleRequestAiReview('big')}
                              className="inline-flex items-center gap-1 rounded-md border border-[#A5CBD6] bg-white px-2 py-1 text-[11px] font-semibold text-[#1C5D73] hover:bg-[#EAF4F7] disabled:opacity-50"
                            >
                              {isReviewingThis ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <MessageSquareText className="h-3 w-3" />
                              )}
                              {isReviewingThis ? 'Đang nhận xét...' : 'AI nhận xét'}
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <label className="flex flex-col gap-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-[#35525A]">
                              Vai trò trên Bản đồ tự do
                            </span>
                            <select
                              aria-label="Chọn vai trò cho Câu hỏi Lớn trên Bản đồ tự do"
                              value={stageRole}
                              onChange={(e) =>
                                handleRoleChangeForStage(
                                  activeIndex,
                                  e.target.value as GuidedAssignableNodeType
                                )
                              }
                              className="w-full rounded-md border border-[#B7D4DB] bg-white px-2 py-1.5 text-[11px] font-semibold text-[#144B5E] focus:border-[#2E7D96] focus:outline-none"
                            >
                              {GUIDED_ROLE_OPTIONS.map((opt) => (
                                <option key={opt.type} value={opt.type}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </label>

                          {existingFreeNodes.length > 0 && (
                            <label className="flex flex-col gap-1">
                              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#35525A]">
                                Nối vào nút (tuỳ chọn)
                              </span>
                              <select
                                aria-label="Chọn nút cha trên Bản đồ tự do cho Câu hỏi Lớn"
                                value={selectedParentByKey[bigKey] || ''}
                                onChange={(e) =>
                                  setSelectedParentByKey((prev) => ({
                                    ...prev,
                                    [bigKey]: e.target.value,
                                  }))
                                }
                                className="w-full rounded-md border border-[#B7D4DB] bg-white px-2 py-1.5 text-[11px] font-medium text-[#233E45] focus:border-[#2E7D96] focus:outline-none"
                              >
                                <option value="">Tự động chọn nút cha phù hợp</option>
                                {existingFreeNodes
                                  .filter((node) => node.id !== linkedNode?.id)
                                  .map((node) => (
                                    <option key={node.id} value={node.id}>
                                      [{FREE_NODE_TYPE_LABELS[node.type]}]{' '}
                                      {node.title.length > 42
                                        ? `${node.title.slice(0, 40)}...`
                                        : node.title}
                                    </option>
                                  ))}
                              </select>
                            </label>
                          )}
                        </div>

                        {onExportOutlineToNodes && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              disabled={isSyncingThis || !activeStage.bigAnswer.trim()}
                              onClick={() =>
                                void handleSyncSingleStageToFreeMap(activeStage, {
                                  switchToFreeform: false,
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E7D52] px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs transition-colors hover:bg-[#236340] disabled:opacity-50"
                            >
                              {isSyncingThis ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Send className="h-3.5 w-3.5" />
                              )}
                              {linkedNode ? 'Cập nhật trên Bản đồ tự do' : 'Chuyển sang Bản đồ tự do'}
                            </button>
                            <button
                              type="button"
                              disabled={isSyncingThis || !activeStage.bigAnswer.trim()}
                              onClick={() =>
                                void handleSyncSingleStageToFreeMap(activeStage, {
                                  switchToFreeform: true,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-[#8FC4A3] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#1F5E3B] transition-colors hover:bg-[#E7F4EC] disabled:opacity-50"
                            >
                              <span>{linkedNode ? 'Cập nhật & Mở Bản đồ' : 'Chuyển & Mở Bản đồ'}</span>
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {canUndo && !isCompleted && (
                      <div className="mt-2 flex items-center justify-between rounded-lg border border-[#DCEBED] bg-[#F7FBFA] px-2.5 py-1.5 text-[11px] text-[#35525A]">
                        <span>Đã áp dụng gợi ý điều chỉnh.</span>
                        <button
                          type="button"
                          onClick={() => handleUndoRevisedSuggestion('big')}
                          className="inline-flex items-center gap-1 font-semibold text-[#1C5D73] hover:underline"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Hoàn tác
                        </button>
                      </div>
                    )}

                    {bigReview && !isReviewDismissed && (
                      <div className="mt-2.5 rounded-xl border border-[#A5CBD6] bg-[#F4FAFC] p-3 text-xs space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Sparkles className="h-3.5 w-3.5 text-[#1C5D73]" />
                            <span className="font-semibold text-[#12262B]">AI nhận xét</span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                bigReview.alignmentLevel === 'tot'
                                  ? 'bg-[#E5F4EB] text-[#1F5E3B]'
                                  : bigReview.alignmentLevel === 'kha'
                                    ? 'bg-[#E8F4F7] text-[#144B5E]'
                                    : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {bigReview.alignmentLevel === 'tot'
                                ? 'Bám sát'
                                : bigReview.alignmentLevel === 'kha'
                                  ? 'Khá ổn'
                                  : 'Cần bổ sung'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setDismissedReviewKeys((prev) => ({ ...prev, [bigKey]: true }))
                            }
                            aria-label="Đóng nhận xét AI"
                            className="rounded p-0.5 text-[#59747B] hover:bg-[#E1EEF2]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <p className="text-[#233E45]">{bigReview.summaryFeedback}</p>
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 text-[11px]">
                          <div className="rounded-lg bg-white/90 px-2.5 py-1.5 border border-[#D4E9DC]">
                            <span className="font-semibold text-[#1F5E3B]">Điểm mạnh: </span>
                            <span className="text-[#2C444B]">{bigReview.strengths}</span>
                          </div>
                          <div className="rounded-lg bg-white/90 px-2.5 py-1.5 border border-amber-200">
                            <span className="font-semibold text-amber-800">Cần chỉnh: </span>
                            <span className="text-[#2C444B]">{bigReview.gapsToImprove}</span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DCEBED] bg-white px-2.5 py-1.5 text-[11px]">
                          <span className="text-[#2C444B]">
                            Vai trò phù hợp:{' '}
                            <strong className="text-[#144B5E]">
                              {getGuidedRoleLabel(bigReview.suggestedNodeType)}
                            </strong>
                            {bigReview.roleReason ? ` — ${bigReview.roleReason}` : ''}
                          </span>
                          {!isCompleted && bigReview.suggestedNodeType !== stageRole && (
                            <button
                              type="button"
                              onClick={() =>
                                handleRoleChangeForStage(activeIndex, bigReview.suggestedNodeType)
                              }
                              className="rounded-md bg-[#E8F4F7] px-2 py-0.5 font-semibold text-[#144B5E] hover:bg-[#D5EAF0]"
                            >
                              Chọn làm {getGuidedRoleLabel(bigReview.suggestedNodeType)}
                            </button>
                          )}
                        </div>

                        {bigReview.revisedSuggestion && (
                          <div className="rounded-lg border border-[#B7D4DB] bg-white p-2.5 text-[11px] space-y-1.5">
                            <div className="font-semibold text-[#1C5D73]">
                              Gợi ý điều chỉnh diễn đạt:
                            </div>
                            <p className="leading-relaxed text-[#172B30]">
                              {bigReview.revisedSuggestion}
                            </p>
                            {!isCompleted && (
                              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleApplyRevisedSuggestion('big', bigReview.revisedSuggestion)
                                  }
                                  className="rounded-md bg-[#2E7D96] px-2.5 py-1 font-semibold text-white hover:bg-[#23657B]"
                                >
                                  Áp dụng điều chỉnh
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDismissedReviewKeys((prev) => ({ ...prev, [bigKey]: true }))
                                  }
                                  className="rounded-md border border-[#CBD9DD] px-2.5 py-1 font-medium text-[#4B646B] hover:bg-[#F3F8FA]"
                                >
                                  Giữ câu của em
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                );
              })()}

              {recommendedCard && knowledgeRec && (
                <div className="mt-3 rounded-xl border border-[#8FC4A3] bg-[#F2FAF5] p-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[#1F5E3B]">
                        <Sparkles className="h-3.5 w-3.5 shrink-0" />
                        <span className="rounded bg-[#144B5E] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white tabular-nums">
                          {recommendedCard.skillCode}
                        </span>
                        <span>
                          {knowledgeRec.triggerType === 'idle_30s'
                            ? 'Gợi ý sau 30s dừng viết'
                            : 'Thẻ kiến thức gợi ý'}
                        </span>
                      </div>
                      <p className="mt-1 font-semibold text-[#12262B]">{recommendedCard.title}</p>
                      <p className="mt-0.5 leading-relaxed text-[#335443]">{knowledgeRec.reason}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setKnowledgeRec(null)}
                      aria-label="Đóng gợi ý thẻ kiến thức"
                      className="rounded p-1 text-[#59747B] hover:bg-[#DFEFE4]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-2.5">
                    <button
                      type="button"
                      onClick={() => handleOpenKnowledgeCard(recommendedCard)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1F5E3B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#174B2F]"
                    >
                      <BookOpenCheck className="h-3.5 w-3.5 shrink-0" />
                      Mở thẻ kiến thức
                    </button>
                  </div>
                </div>
              )}

              {!isCompleted && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  {onRecommendKnowledgeCard && approvedCardsOnly.length > 0 ? (
                    <button
                      type="button"
                      disabled={knowledgeRecLoading}
                      onClick={() => void requestKnowledgeSuggestion('manual')}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#8FC4A3] bg-[#F4FAF6] px-2.5 py-1.5 text-[11px] font-semibold text-[#1F5E3B] hover:bg-[#E4F3E9] disabled:opacity-50"
                    >
                      <BookOpenCheck className="h-3.5 w-3.5 shrink-0" />
                      {knowledgeRecLoading ? 'Đang tìm...' : 'Xem thẻ kiến thức'}
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    disabled={saving || !activeStage.bigAnswer.trim()}
                    onClick={() => void handleCompleteBigQuestionAndAdvance()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#4A9369] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#3A7B56] disabled:opacity-50"
                  >
                    <span>
                      {saving
                        ? 'Đang lưu...'
                        : nextStagePreview
                          ? `Xong & Sang ${nextStagePreview.stageLabel}`
                          : 'Hoàn thành sơ đồ'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Gợi ý bằng chứng cho từng đề cụ thể */}
          <div className="rounded-xl border border-[#B7D4DB] bg-white p-3.5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setEvidenceOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-left text-xs font-semibold text-[#144B5E] hover:text-[#2E7D96]"
              >
                <FileSearch className="h-4 w-4 text-[#2E7D96]" />
                <span>
                  Gợi ý bằng chứng cho đề này ({combinedEvidences.length})
                </span>
                {evidenceOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              {!isCompleted && onSuggestTopicEvidence && (
                <button
                  type="button"
                  disabled={evidenceLoading || trialAiExhausted}
                  onClick={() => void handleFetchAiEvidence()}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#8FC4A3] bg-[#EFF8F2] px-2.5 py-1 text-[11px] font-semibold text-[#1F5E3B] hover:bg-[#E1F1E6] disabled:opacity-50"
                >
                  {evidenceLoading ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Sparkles className="h-3 w-3" />
                  )}
                  {evidenceLoading
                    ? 'Đang tìm...'
                    : combinedEvidences.length > 0
                      ? 'Thêm bằng chứng AI'
                      : 'Gợi ý bằng chứng AI'}
                </button>
              )}
            </div>

            {evidenceOpen && (
              <div className="mt-3 space-y-2 text-xs">
                {combinedEvidences.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[#C8DFE5] bg-[#FAFDFD] px-3 py-2 text-[11px] text-[#4B646B]">
                    Chưa có kho bằng chứng sẵn cho đề tự nhập này. Nhấn{' '}
                    <strong>Gợi ý bằng chứng AI</strong> để nhận 4 bằng chứng bám sát đề.
                  </p>
                ) : (
                  combinedEvidences.map((ev) => {
                    const evKey = `evidence:${ev.id}`;
                    const alreadyInMap = freeNodeBySourceKey.has(evKey);
                    return (
                      <div
                        key={ev.id}
                        className="rounded-lg border border-[#DCEBED] bg-[#FAFDFD] p-2.5 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-semibold text-[#12262B]">{ev.title}</span>
                          <span className="rounded bg-[#E8F4F7] px-1.5 py-0.5 text-[10px] font-semibold text-[#144B5E]">
                            {EVIDENCE_CATEGORY_LABELS[ev.category] || 'Thực tế'}
                          </span>
                        </div>
                        <p className="text-[11px] leading-relaxed text-[#2C444B]">{ev.summary}</p>
                        <p className="text-[10px] text-[#59747B]">
                          <span className="font-semibold">Kiểm chứng:</span> {ev.sourceHint}
                        </p>
                        <p className="text-[10px] text-[#1F5E3B]">
                          <span className="font-semibold">Cách dùng:</span> {ev.howToUse}
                        </p>
                        {!isCompleted && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() => handleInsertEvidenceIntoAnswer(ev)}
                              className="inline-flex items-center gap-1 rounded-md border border-[#B7D4DB] bg-white px-2 py-1 text-[10px] font-semibold text-[#1C5D73] hover:bg-[#EAF4F7]"
                            >
                              <Plus className="h-3 w-3" />
                              Chèn vào câu trả lời
                            </button>
                            {onExportOutlineToNodes && (
                              <button
                                type="button"
                                disabled={syncingKey === evKey}
                                onClick={() => void handleAddEvidenceToFreeMap(ev)}
                                className="inline-flex items-center gap-1 rounded-md border border-[#8FC4A3] bg-[#EFF8F2] px-2 py-1 text-[10px] font-semibold text-[#1F5E3B] hover:bg-[#E1F1E6] disabled:opacity-50"
                              >
                                {alreadyInMap ? (
                                  <Check className="h-3 w-3" />
                                ) : (
                                  <GitBranch className="h-3 w-3" />
                                )}
                                {alreadyInMap ? 'Đã có trên sơ đồ' : '+ Nút Dẫn chứng'}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Bảng tổng hợp các câu đã trả lời (cả Câu hỏi Lớn & Câu hỏi nhỏ) — chuyển trực tiếp sang Bản đồ tự do */}
          {totalTransferableCount > 0 && (
            <div className="rounded-xl border border-[#8FC4A3] bg-[#F4FAF6] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-display text-sm font-semibold text-[#1F5E3B]">
                  Ý đã trả lời ({totalTransferableCount})
                </h4>
                <span className="text-[11px] text-[#35525A]">
                  Chuyển nhanh từng câu nhỏ/lớn hoặc tất cả sang Bản đồ tự do
                </span>
              </div>
              <div className="mt-2.5 space-y-2.5 text-xs">
                {sectionGroups.map(({ meta, items }) => {
                  const answeredStages = items.filter(
                    ({ stage }) =>
                      stage.bigAnswer.trim().length > 0 ||
                      stage.subQuestions.some((sq) => sq.answer.trim().length > 0)
                  );
                  if (answeredStages.length === 0) return null;
                  return (
                    <div key={meta.id} className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-[#1F5E3B]">
                        {meta.label}
                      </div>
                      {answeredStages.map(({ stage, idx }) => {
                        const role = getDefaultNodeTypeForStage(stage);
                        const bigKey = makeGuidedSourceKey(stage.id);
                        const bigLinked = freeNodeBySourceKey.has(bigKey);
                        const answeredSubs = stage.subQuestions.filter(
                          (sq) => sq.answer.trim().length > 0
                        );
                        return (
                          <div
                            key={stage.id}
                            className="rounded-lg border border-[#D4E9DC] bg-white px-3 py-2 space-y-2"
                          >
                            {stage.bigAnswer.trim().length > 0 && (
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <span className="font-semibold text-[#1C5D73]">
                                    {stage.stepIndex}. {stage.stageLabel} (Câu lớn)
                                  </span>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {bigLinked && (
                                      <span className="rounded bg-[#E5F4EB] px-1.5 py-0.5 text-[10px] font-semibold text-[#1F5E3B]">
                                        Đã chuyển
                                      </span>
                                    )}
                                    {!isCompleted ? (
                                      <>
                                        <select
                                          aria-label={`Vai trò cho ${stage.stageLabel}`}
                                          value={role}
                                          onChange={(e) =>
                                            handleRoleChangeForStage(
                                              idx,
                                              e.target.value as GuidedAssignableNodeType
                                            )
                                          }
                                          className="rounded border border-[#C8DFE5] bg-[#F7FBFA] px-1.5 py-0.5 text-[10px] font-semibold text-[#144B5E]"
                                        >
                                          {GUIDED_ROLE_OPTIONS.map((opt) => (
                                            <option key={opt.type} value={opt.type}>
                                              {opt.shortLabel}
                                            </option>
                                          ))}
                                        </select>
                                        {onExportOutlineToNodes && (
                                          <button
                                            type="button"
                                            disabled={syncingKey === bigKey}
                                            onClick={() =>
                                              void handleSyncSingleStageToFreeMap(stage, {
                                                switchToFreeform: false,
                                              })
                                            }
                                            className="inline-flex items-center gap-1 rounded border border-[#8FC4A3] bg-[#EFF8F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#1F5E3B] hover:bg-[#DFEFE4] disabled:opacity-50"
                                          >
                                            <Send className="h-2.5 w-2.5" />
                                            {bigLinked ? 'Cập nhật' : 'Chuyển'}
                                          </button>
                                        )}
                                      </>
                                    ) : (
                                      <span className="rounded bg-[#E8F4F7] px-1.5 py-0.5 text-[10px] font-semibold text-[#144B5E]">
                                        {getGuidedRoleLabel(role)}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <p className="text-[#2C444B]">{stage.bigAnswer}</p>
                              </div>
                            )}

                            {answeredSubs.length > 0 && (
                              <div
                                className={`space-y-1.5 ${
                                  stage.bigAnswer.trim().length > 0
                                    ? 'border-t border-[#E6F1EA] pt-2'
                                    : ''
                                }`}
                              >
                                {answeredSubs.map((sq, sqIdx) => {
                                  const subKey = makeGuidedSourceKey(stage.id, sq.id);
                                  const subRole = getDefaultNodeTypeForSub(
                                    stage,
                                    sq.selectedNodeType
                                  );
                                  const subLinked = freeNodeBySourceKey.has(subKey);
                                  return (
                                    <div
                                      key={sq.id}
                                      className="rounded-md bg-[#F9FCFB] px-2.5 py-1.5 space-y-1"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                                        <span className="text-[11px] font-semibold text-[#2E6B4B]">
                                          {stage.stageLabel} · Câu nhỏ {sqIdx + 1}
                                        </span>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          {subLinked && (
                                            <span className="rounded bg-[#E5F4EB] px-1.5 py-0.5 text-[10px] font-semibold text-[#1F5E3B]">
                                              Đã chuyển
                                            </span>
                                          )}
                                          {!isCompleted ? (
                                            <>
                                              <select
                                                aria-label={`Vai trò cho câu nhỏ ${sqIdx + 1}`}
                                                value={subRole}
                                                onChange={(e) =>
                                                  handleRoleChangeForSub(
                                                    idx,
                                                    sq.id,
                                                    e.target.value as GuidedAssignableNodeType
                                                  )
                                                }
                                                className="rounded border border-[#C8DFE5] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#144B5E]"
                                              >
                                                {GUIDED_ROLE_OPTIONS.map((opt) => (
                                                  <option key={opt.type} value={opt.type}>
                                                    {opt.shortLabel}
                                                  </option>
                                                ))}
                                              </select>
                                              {onExportOutlineToNodes && (
                                                <button
                                                  type="button"
                                                  disabled={syncingKey === subKey}
                                                  onClick={() =>
                                                    void handleSyncSingleSubToFreeMap(
                                                      stage,
                                                      sq.id,
                                                      { switchToFreeform: false }
                                                    )
                                                  }
                                                  className="inline-flex items-center gap-1 rounded border border-[#8FC4A3] bg-[#EFF8F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#1F5E3B] hover:bg-[#DFEFE4] disabled:opacity-50"
                                                >
                                                  <Send className="h-2.5 w-2.5" />
                                                  {subLinked ? 'Cập nhật' : 'Chuyển'}
                                                </button>
                                              )}
                                            </>
                                          ) : (
                                            <span className="rounded bg-[#E8F4F7] px-1.5 py-0.5 text-[10px] font-semibold text-[#144B5E]">
                                              {getGuidedRoleLabel(subRole)}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                      <p className="text-[11px] text-[#2C444B]">{sq.answer}</p>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {onExportOutlineToNodes && !isCompleted && (
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => void handleExportToFreeMap()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E7D52] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#236340] disabled:opacity-50"
                  >
                    <GitBranch className="h-3.5 w-3.5" />
                    {exporting
                      ? 'Đang chuyển...'
                      : `Chuyển tất cả sang Bản đồ tự do (${totalTransferableCount})`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onReturnToDraft}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E7D96] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#23657B]"
                >
                  <span>Về bài viết</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Modal Thẻ kiến thức chuẩn phủ lên trên (không mất nội dung đang viết) */}
      <KnowledgeCardModal
        card={openedKnowledgeCard}
        recommendation={knowledgeRec}
        returnLabel="Quay lại câu hỏi"
        onClose={handleCloseKnowledgeCard}
      />
    </div>
  );
};
