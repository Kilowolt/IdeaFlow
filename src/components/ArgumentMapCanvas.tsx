import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Edit3,
  FileSearch,
  FileText,
  GitBranch,
  HelpCircle,
  LayoutGrid,
  Link2,
  Loader2,
  Maximize2,
  MessageSquareText,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  TRIAL_LIMITS,
  type ArgumentEdge,
  type ArgumentNode,
  type AssumptionRating,
  type EdgeRelation,
  type EssayProject,
  type GuidedAnswerReview,
  type GuidedAssignableNodeType,
  type GuidedQuestionMap,
  type KnowledgeCard,
  type KnowledgeRecommendContext,
  type KnowledgeRecommendation,
  type NodeType,
  type StanceGroup,
  type StepMentorAnalysis,
  type SuggestedTopicItem,
  type ThesisAssumptionCheck,
  type TopicEvidenceSuggestion,
} from '../types.ts';
import { pickNextLuanDe } from '../data/suggestedPropositions.ts';
import { getCuratedEvidenceForTopic } from '../data/curatedTopicPresets.ts';
import {
  GUIDED_ROLE_OPTIONS,
  GuidedQuestionMindmap,
  buildStarterGuidedMap,
  getDefaultNodeTypeForStage,
  getDefaultNodeTypeForSub,
  getGuidedRoleLabel,
  makeGuidedSourceKey,
  type GuidedExportNodeItem,
} from './GuidedQuestionMindmap.tsx';
import { ZoomedBoxModal } from './ZoomedBoxModal.tsx';

interface NodeProbeOutput {
  diagnosticSummary: string;
  probeQuestion: string;
  pedagogicalGoal: string;
  suggestedFollowUpNodeType: 'claim' | 'evidence' | 'counterargument' | 'rebuttal';
}

interface ArgumentMapCanvasProps {
  project: EssayProject;
  initialSelectedNodeId?: string | null;
  isTrialMode?: boolean;
  trialAiCallsUsed?: number;
  stepAnalysis?: StepMentorAnalysis | null;
  stepMentorLoading?: boolean;
  onRunStepMentor?: (projectId: string, recentAction: string) => Promise<void>;
  onSaveMap: (
    projectId: string,
    nodes: ArgumentNode[],
    edges: ArgumentEdge[],
    options?: { skipAutoMentor?: boolean }
  ) => Promise<void>;
  onProbeNode: (projectId: string, nodeId: string) => Promise<NodeProbeOutput>;
  onGenerateThesisQuestions?: (
    projectId: string,
    node: ArgumentNode
  ) => Promise<ThesisAssumptionCheck[]>;
  onRateAssumption?: (
    projectId: string,
    node: ArgumentNode,
    check: ThesisAssumptionCheck,
    studentAnswer: string
  ) => Promise<AssumptionRating>;
  onSuggestTopics?: (
    interestOrArea: string,
    existingTopics: string[]
  ) => Promise<SuggestedTopicItem[]>;
  onSaveGuidedMap?: (projectId: string, guidedMap: GuidedQuestionMap) => Promise<void>;
  onGenerateAiGuidedMap?: (
    projectId: string,
    completedAnswers: Array<{ stageLabel: string; bigQuestion: string; bigAnswer: string }>
  ) => Promise<GuidedQuestionMap>;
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
  approvedKnowledgeCards?: KnowledgeCard[];
  onRecommendKnowledgeCard?: (
    context: KnowledgeRecommendContext
  ) => Promise<KnowledgeRecommendation | null>;
  idleSuggestionEnabled?: boolean;
  onToggleIdleSuggestion?: (enabled: boolean) => void;
  onRenewLuanDe?: (
    projectId: string,
    topic: SuggestedTopicItem,
    options?: {
      nextNodes?: ArgumentNode[];
      nextGuidedMap?: GuidedQuestionMap;
    }
  ) => Promise<void>;
  onReturnToDraft: () => void;
}

const NODE_META: Record<
  NodeType,
  { label: string; badgeText: string; borderGlow: string; cardBg: string; icon: React.ComponentType<{ className?: string }> }
> = {
  proposition: {
    label: 'Luận đề',
    badgeText: 'text-[#144B5E]',
    borderGlow: 'border-[#2E7D96] shadow-[0_8px_22px_rgba(28,93,115,0.18)]',
    cardBg: 'bg-[#E8F4F7]',
    icon: Target,
  },
  thesis: {
    label: 'Luận điểm chính',
    badgeText: 'text-[#1C5D73]',
    borderGlow: 'border-[#5DA4BA] shadow-[0_6px_18px_rgba(46,125,150,0.14)]',
    cardBg: 'bg-[#F3FAFB]',
    icon: Compass,
  },
  claim: {
    label: 'Luận cứ',
    badgeText: 'text-[#2E7D96]',
    borderGlow: 'border-[#89BDCC] shadow-[0_4px_14px_rgba(46,125,150,0.1)]',
    cardBg: 'bg-white',
    icon: GitBranch,
  },
  evidence: {
    label: 'Dẫn chứng',
    badgeText: 'text-[#2E6B4B]',
    borderGlow: 'border-[#82B896] shadow-[0_6px_18px_rgba(74,147,105,0.14)]',
    cardBg: 'bg-[#F4FAF6]',
    icon: FileText,
  },
  counterargument: {
    label: 'Phản biện',
    badgeText: 'text-[#9A6324]',
    borderGlow: 'border-[#D9B67D] shadow-[0_4px_14px_rgba(154,99,36,0.1)]',
    cardBg: 'bg-[#FCF9F2]',
    icon: AlertTriangle,
  },
  rebuttal: {
    label: 'Bác bỏ',
    badgeText: 'text-[#357350]',
    borderGlow: 'border-[#6BA87D] shadow-[0_6px_18px_rgba(74,147,105,0.15)]',
    cardBg: 'bg-[#EFF8F2]',
    icon: ShieldCheck,
  },
};

const RELATION_LABELS: Record<EdgeRelation, string> = {
  supports: 'củng cố',
  evidences: 'chứng minh',
  challenges: 'thách thức',
  rebuts: 'phản bác',
};

const NODE_WIDTH = 236;
const NODE_HEIGHT = 128;

export const ArgumentMapCanvas: React.FC<ArgumentMapCanvasProps> = ({
  project,
  initialSelectedNodeId,
  isTrialMode = false,
  trialAiCallsUsed = 0,
  stepAnalysis = null,
  stepMentorLoading = false,
  onRunStepMentor,
  onSaveMap,
  onProbeNode,
  onGenerateThesisQuestions,
  onRateAssumption,
  onSuggestTopics,
  onSaveGuidedMap,
  onGenerateAiGuidedMap,
  onSuggestTopicEvidence,
  onReviewGuidedAnswer,
  approvedKnowledgeCards = [],
  onRecommendKnowledgeCard,
  idleSuggestionEnabled = true,
  onToggleIdleSuggestion,
  onRenewLuanDe,
  onReturnToDraft,
}) => {
  const trialNodesExhausted = isTrialMode && project.nodes.length >= TRIAL_LIMITS.maxNodes;
  const trialEdgesExhausted = isTrialMode && project.edges.length >= TRIAL_LIMITS.maxEdges;
  const trialAiExhausted = isTrialMode && trialAiCallsUsed >= TRIAL_LIMITS.maxAiCalls;
  const [mapSection, setMapSection] = useState<'guided' | 'freeform'>(
    initialSelectedNodeId ? 'freeform' : 'guided'
  );
  const [nodes, setNodes] = useState<ArgumentNode[]>(project.nodes);
  const [edges, setEdges] = useState<ArgumentEdge[]>(project.edges);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    initialSelectedNodeId || project.nodes[0]?.id || null
  );
  const [connectMode, setConnectMode] = useState(false);
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [connectRelation, setConnectRelation] = useState<EdgeRelation>('supports');
  const [saving, setSaving] = useState(false);
  const [addingProposition, setAddingProposition] = useState(false);
  const [replacingPropositionId, setReplacingPropositionId] = useState<string | null>(null);
  const [renewingLuanDe, setRenewingLuanDe] = useState(false);
  const [renewNotice, setRenewNotice] = useState<string | null>(null);
  const propositionCycleRef = useRef(0);
  const seenTopicsRef = useRef<string[]>([]);

  const [probeLoading, setProbeLoading] = useState(false);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [latestProbe, setLatestProbe] = useState<NodeProbeOutput | null>(null);
  const [warrantResponse, setWarrantResponse] = useState('');
  const [zoomedNodeId, setZoomedNodeId] = useState<string | null>(null);
  const [isEditingZoomed, setIsEditingZoomed] = useState(false);

  // Liên kết Sơ đồ dẫn dắt <-> Sơ đồ tự do, Gợi ý bằng chứng & AI nhận xét nút lập luận
  const [freeDrawer, setFreeDrawer] = useState<'none' | 'guided_import' | 'evidence'>('none');
  const [guidedImportRoles, setGuidedImportRoles] = useState<
    Record<string, GuidedAssignableNodeType>
  >({});
  const [freeAiEvidences, setFreeAiEvidences] = useState<TopicEvidenceSuggestion[]>([]);
  const [freeEvidenceLoading, setFreeEvidenceLoading] = useState(false);
  const [freeActionNotice, setFreeActionNotice] = useState<string | null>(null);
  const [nodeReviewLoading, setNodeReviewLoading] = useState(false);
  const [nodeReviewError, setNodeReviewError] = useState<string | null>(null);
  const [nodeReviewsById, setNodeReviewsById] = useState<Record<string, GuidedAnswerReview>>({});
  const [nodeUndoSnapshot, setNodeUndoSnapshot] = useState<{
    nodeId: string;
    reasoning: string;
  } | null>(null);

  const curatedTopicEvidences = useMemo(
    () => getCuratedEvidenceForTopic(project.topicTitle, project.topicPrompt),
    [project.topicTitle, project.topicPrompt]
  );

  const freeCombinedEvidences = useMemo(() => {
    const seen = new Set<string>();
    const list: TopicEvidenceSuggestion[] = [];
    for (const item of [...curatedTopicEvidences, ...freeAiEvidences]) {
      const k = item.title.trim().toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        list.push(item);
      }
    }
    return list;
  }, [curatedTopicEvidences, freeAiEvidences]);

  const guidedAnswerEntries = useMemo(() => {
    const stages = project.guidedMap?.stages || [];
    const entries: Array<{
      sourceKey: string;
      kind: 'big' | 'sub';
      stageLabel: string;
      question: string;
      answer: string;
      defaultRole: GuidedAssignableNodeType;
    }> = [];
    for (const st of stages) {
      if (st.bigAnswer?.trim()) {
        entries.push({
          sourceKey: makeGuidedSourceKey(st.id),
          kind: 'big',
          stageLabel: st.sectionLabel ? `${st.sectionLabel} · ${st.stageLabel}` : st.stageLabel,
          question: st.bigQuestion,
          answer: st.bigAnswer.trim(),
          defaultRole: getDefaultNodeTypeForStage(st),
        });
      }
      for (const sq of st.subQuestions || []) {
        if (sq.answer?.trim()) {
          entries.push({
            sourceKey: makeGuidedSourceKey(st.id, sq.id),
            kind: 'sub',
            stageLabel: `${st.stageLabel} (ý nhỏ)`,
            question: sq.question,
            answer: sq.answer.trim(),
            defaultRole: getDefaultNodeTypeForSub(st, sq.selectedNodeType),
          });
        }
      }
    }
    return entries;
  }, [project.guidedMap]);

  const freeNodesBySourceKey = useMemo(() => {
    const map = new Map<string, ArgumentNode>();
    for (const n of nodes) {
      if (n.sourceGuidedKey) map.set(n.sourceGuidedKey, n);
    }
    return map;
  }, [nodes]);

  // Kiểm chứng giả định cho Luận điểm trong Mindmap: mặc định tắt tự động gọi AI khi gõ (chỉ chạy khi bật thủ công hoặc bấm nút)
  const [autoAskThesis, setAutoAskThesis] = useState(false);
  const autoAskTouchedRef = useRef(false);
  const [thesisQuestionsLoading, setThesisQuestionsLoading] = useState(false);
  const [thesisQuestionsError, setThesisQuestionsError] = useState<string | null>(null);
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [ratingLoadingId, setRatingLoadingId] = useState<string | null>(null);
  const [ratingError, setRatingError] = useState<string | null>(null);
  const lastAutoAskedSigRef = useRef<Record<string, string>>({});
  const nodesRef = useRef<ArgumentNode[]>(nodes);
  const edgesRef = useRef<ArgumentEdge[]>(edges);
  nodesRef.current = nodes;
  edgesRef.current = edges;

  useEffect(() => {
    if (isTrialMode) {
      setAutoAskThesis(false);
    }
  }, [isTrialMode]);

  const dragRef = useRef<{
    nodeId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  } | null>(null);

  const isCompleted = project.status === 'completed';

  useEffect(() => {
    setNodes(project.nodes);
    setEdges(project.edges);
    setSelectedNodeId((prev) =>
      initialSelectedNodeId && project.nodes.some((n) => n.id === initialSelectedNodeId)
        ? initialSelectedNodeId
        : prev && project.nodes.some((n) => n.id === prev)
          ? prev
          : project.nodes[0]?.id || null
    );
    setLatestProbe(null);
    setProbeError(null);
  }, [project.id, project.nodes, project.edges, initialSelectedNodeId]);

  useEffect(() => {
    if (initialSelectedNodeId) {
      setMapSection('freeform');
    }
  }, [initialSelectedNodeId]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) || null,
    [nodes, selectedNodeId]
  );

  const zoomedNode = useMemo(
    () => nodes.find((n) => n.id === zoomedNodeId) || null,
    [nodes, zoomedNodeId]
  );

  const zoomedNodeIndex = useMemo(
    () => (zoomedNode ? nodes.findIndex((n) => n.id === zoomedNode.id) : -1),
    [nodes, zoomedNode]
  );

  const zoomedNodeConnections = useMemo(() => {
    if (!zoomedNode) return [];
    return edges
      .filter((e) => e.fromId === zoomedNode.id || e.toId === zoomedNode.id)
      .map((e) => {
        const isOutgoing = e.fromId === zoomedNode.id;
        const otherId = isOutgoing ? e.toId : e.fromId;
        const otherNode = nodes.find((n) => n.id === otherId);
        return otherNode
          ? {
              edgeId: e.id,
              direction: isOutgoing ? 'gửi tới' : 'nhận từ',
              relation: RELATION_LABELS[e.relation],
              otherNode,
            }
          : null;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [zoomedNode, edges, nodes]);

  useEffect(() => {
    setWarrantResponse(selectedNode?.warrantNote || '');
    setLatestProbe(null);
    setProbeError(null);
    setThesisQuestionsError(null);
    setRatingError(null);
    setIsEditingZoomed(false);
    // Ghi nhận chữ ký văn bản ban đầu khi chọn nút để chỉ tự động hỏi khi học sinh thực sự bắt đầu gõ/sửa Luận điểm
    if (selectedNode && !(selectedNode.id in lastAutoAskedSigRef.current)) {
      lastAutoAskedSigRef.current[selectedNode.id] = `${selectedNode.title.trim()}|${selectedNode.reasoning.trim()}`;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNodeId]);

  const persistMap = useCallback(
    async (
      nextNodes: ArgumentNode[],
      nextEdges: ArgumentEdge[],
      options?: { skipAutoMentor?: boolean }
    ): Promise<boolean> => {
      setSaving(true);
      setProbeError(null);
      try {
        await onSaveMap(project.id, nextNodes, nextEdges, options);
        return true;
      } catch (err) {
        setProbeError(err instanceof Error ? err.message : 'Không thể lưu thay đổi bản đồ.');
        return false;
      } finally {
        setSaving(false);
      }
    },
    [onSaveMap, project.id]
  );

  const handleGenerateQuestionsForNode = useCallback(
    async (targetNode: ArgumentNode, options?: { isAuto?: boolean }) => {
      if (!onGenerateThesisQuestions || thesisQuestionsLoading) return;
      if (trialAiExhausted) {
        if (!options?.isAuto) {
          setThesisQuestionsError(
            `Đã dùng hết ${TRIAL_LIMITS.maxAiCalls}/${TRIAL_LIMITS.maxAiCalls} lượt AI trong chế độ dùng thử.`
          );
        }
        return;
      }
      const sig = `${targetNode.title.trim()}|${targetNode.reasoning.trim()}`;
      setThesisQuestionsLoading(true);
      setThesisQuestionsError(null);
      try {
        const newChecks = await onGenerateThesisQuestions(project.id, targetNode);
        if (newChecks.length > 0) {
          lastAutoAskedSigRef.current[targetNode.id] = sig;
          const currentNodes = nodesRef.current;
          const nextNodes = currentNodes.map((n) => {
            if (n.id !== targetNode.id) return n;
            const merged = [...newChecks, ...(n.assumptionChecks || [])].slice(0, 6);
            return { ...n, assumptionChecks: merged };
          });
          setNodes(nextNodes);
          if (!isCompleted) {
            await persistMap(nextNodes, edgesRef.current, { skipAutoMentor: true });
          }
        }
      } catch (err) {
        if (!options?.isAuto) {
          setThesisQuestionsError(
            err instanceof Error
              ? err.message
              : 'Hiện chưa thể đặt câu hỏi kiểm chứng cho Luận điểm này.'
          );
        }
      } finally {
        setThesisQuestionsLoading(false);
      }
    },
    [
      onGenerateThesisQuestions,
      thesisQuestionsLoading,
      trialAiExhausted,
      project.id,
      isCompleted,
      persistMap,
    ]
  );

  // Tự động đặt câu hỏi kiểm chứng khi học sinh bắt đầu viết/sửa Luận đề, Luận điểm hoặc Luận cứ
  useEffect(() => {
    if (
      !autoAskThesis ||
      !onGenerateThesisQuestions ||
      isCompleted ||
      trialAiExhausted ||
      !selectedNode ||
      (selectedNode.type !== 'proposition' &&
        selectedNode.type !== 'thesis' &&
        selectedNode.type !== 'claim')
    ) {
      return;
    }

    const titleTrim = selectedNode.title.trim();
    const reasoningTrim = selectedNode.reasoning.trim();
    const isPlaceholder =
      reasoningTrim === 'Hãy diễn đạt ngắn gọn bước lập luận này bằng chính lời của em.' ||
      reasoningTrim === 'Nêu rõ vấn đề trung tâm hoặc mệnh đề lớn mà toàn bộ bài nghị luận sẽ bàn luận.' ||
      titleTrim.endsWith('mới');
    const combinedLen = titleTrim.length + reasoningTrim.length;
    const sig = `${titleTrim}|${reasoningTrim}`;

    if (isPlaceholder || combinedLen < 24 || lastAutoAskedSigRef.current[selectedNode.id] === sig) {
      return;
    }

    const timer = window.setTimeout(() => {
      const latestNode = nodesRef.current.find((n) => n.id === selectedNode.id);
      if (!latestNode) return;
      const latestSig = `${latestNode.title.trim()}|${latestNode.reasoning.trim()}`;
      if (lastAutoAskedSigRef.current[latestNode.id] === latestSig) return;
      lastAutoAskedSigRef.current[latestNode.id] = latestSig;
      void handleGenerateQuestionsForNode(latestNode, { isAuto: true });
    }, 1800);

    return () => window.clearTimeout(timer);
  }, [
    autoAskThesis,
    onGenerateThesisQuestions,
    isCompleted,
    trialAiExhausted,
    selectedNode?.id,
    selectedNode?.type,
    selectedNode?.title,
    selectedNode?.reasoning,
    handleGenerateQuestionsForNode,
  ]);

  const handleRateCheckAnswer = async (node: ArgumentNode, check: ThesisAssumptionCheck) => {
    if (!onRateAssumption || ratingLoadingId) return;
    const answerText = (answerDrafts[check.id] ?? check.studentAnswer ?? '').trim();
    if (answerText.length < 5) {
      setRatingError('Em hãy viết câu trả lời đầy đủ hơn (ít nhất 5 ký tự) trước khi chấm độ chính xác.');
      return;
    }
    if (trialAiExhausted) {
      setRatingError(
        `Đã hết ${TRIAL_LIMITS.maxAiCalls}/${TRIAL_LIMITS.maxAiCalls} lượt trợ lý AI trong chế độ dùng thử.`
      );
      return;
    }

    setRatingLoadingId(check.id);
    setRatingError(null);
    try {
      const rating = await onRateAssumption(project.id, node, check, answerText);
      const nextNodes = nodesRef.current.map((n) => {
        if (n.id !== node.id) return n;
        const nextChecks = (n.assumptionChecks || []).map((c) =>
          c.id === check.id ? { ...c, studentAnswer: answerText, rating } : c
        );
        return { ...n, assumptionChecks: nextChecks };
      });
      setNodes(nextNodes);
      if (!isCompleted) {
        await persistMap(nextNodes, edgesRef.current, { skipAutoMentor: true });
      }
    } catch (err) {
      setRatingError(
        err instanceof Error ? err.message : 'Hiện chưa thể chấm độ chính xác cho câu trả lời.'
      );
    } finally {
      setRatingLoadingId(null);
    }
  };

  const handlePointerDownNode = (e: React.PointerEvent, node: ArgumentNode) => {
    if (connectMode) {
      e.stopPropagation();
      if (isCompleted) return;
      if (!connectSourceId) {
        setConnectSourceId(node.id);
      } else if (connectSourceId === node.id) {
        setConnectSourceId(null);
      } else {
        const exists = edges.some(
          (edge) => edge.fromId === connectSourceId && edge.toId === node.id
        );
        if (!exists && !(isTrialMode && edges.length >= TRIAL_LIMITS.maxEdges)) {
          const newEdge: ArgumentEdge = {
            id: `e-${crypto.randomUUID().slice(0, 8)}`,
            fromId: connectSourceId,
            toId: node.id,
            relation: connectRelation,
          };
          const nextEdges = [...edges, newEdge];
          setEdges(nextEdges);
          void persistMap(nodes, nextEdges);
        } else if (!exists && isTrialMode && edges.length >= TRIAL_LIMITS.maxEdges) {
          setProbeError(
            `Chế độ dùng thử chỉ hỗ trợ tối đa ${TRIAL_LIMITS.maxEdges} liên kết. Chờ Admin xác nhận để mở khóa thêm.`
          );
        }
        setConnectSourceId(null);
        setConnectMode(false);
      }
      return;
    }

    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      nodeId: node.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: node.x,
      origY: node.y,
      lastX: node.x,
      lastY: node.y,
      moved: false,
    };
    setSelectedNodeId(node.id);
  };

  const handlePointerMoveNode = (e: React.PointerEvent) => {
    if (!dragRef.current || isCompleted) return;
    const dx = e.clientX - dragRef.current.startClientX;
    const dy = e.clientY - dragRef.current.startClientY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      dragRef.current.moved = true;
    }
    const nextX = Math.max(16, Math.min(680, dragRef.current.origX + dx));
    const nextY = Math.max(16, Math.min(460, dragRef.current.origY + dy));
    dragRef.current.lastX = nextX;
    dragRef.current.lastY = nextY;
    const targetId = dragRef.current.nodeId;
    setNodes((prev) => prev.map((n) => (n.id === targetId ? { ...n, x: nextX, y: nextY } : n)));
  };

  const handlePointerUpNode = () => {
    if (!dragRef.current) return;
    const { nodeId, moved, lastX, lastY } = dragRef.current;
    dragRef.current = null;
    if (moved && !isCompleted) {
      const finalNodes = nodes.map((n) => (n.id === nodeId ? { ...n, x: lastX, y: lastY } : n));
      setNodes(finalNodes);
      // Kéo thả tọa độ nút chỉ lưu vị trí, tuyệt đối không gọi AI ngầm
      void persistMap(finalNodes, edges, { skipAutoMentor: true });
    } else {
      setZoomedNodeId(nodeId);
    }
  };

  // Lấy nhanh Luận đề mới từ kho đề tài tuyển chọn (0 lượt gọi Gemini API khi bấm Đổi/Thêm Luận đề)
  const resolveFreshProposition = async (
    avoidTitles: string[]
  ): Promise<SuggestedTopicItem> => {
    const offset = propositionCycleRef.current;
    propositionCycleRef.current += 1;
    return pickNextLuanDe(avoidTitles, offset);
  };

  const handleAddPropositionNode = async () => {
    if (isCompleted || addingProposition) return;
    if (isTrialMode && nodesRef.current.length >= TRIAL_LIMITS.maxNodes) {
      setProbeError(
        `Chế độ dùng thử giới hạn tối đa ${TRIAL_LIMITS.maxNodes} nút lập luận. Hãy chờ Quản trị viên xác nhận học sinh thật để mở rộng bản đồ.`
      );
      return;
    }
    setAddingProposition(true);
    setProbeError(null);
    try {
      const avoidTitles = [
        project.topicTitle,
        ...nodesRef.current.filter((n) => n.type === 'proposition').map((n) => n.title),
      ];
      const suggested = await resolveFreshProposition(avoidTitles);
      const currentNodes = nodesRef.current;
      const currentEdges = edgesRef.current;
      if (isTrialMode && currentNodes.length >= TRIAL_LIMITS.maxNodes) {
        return;
      }
      const propositionCount = currentNodes.filter((n) => n.type === 'proposition').length;
      const newNode: ArgumentNode = {
        id: `n-${crypto.randomUUID().slice(0, 8)}`,
        type: 'proposition',
        title: suggested.title.trim().slice(0, 160),
        reasoning: suggested.prompt.trim().slice(0, 800),
        x: Math.min(640, 320 + propositionCount * 40),
        y: 18,
        linkedParagraphIndex: null,
        aiProbedCount: 0,
      };
      const nextNodes = [...currentNodes, newNode];
      let nextEdges = currentEdges;
      const firstThesis =
        propositionCount === 0 ? currentNodes.find((n) => n.type === 'thesis') : undefined;
      if (firstThesis && !(isTrialMode && currentEdges.length >= TRIAL_LIMITS.maxEdges)) {
        nextEdges = [
          ...currentEdges,
          {
            id: `e-${crypto.randomUUID().slice(0, 8)}`,
            fromId: firstThesis.id,
            toId: newNode.id,
            relation: 'supports',
          },
        ];
      }
      setNodes(nextNodes);
      setEdges(nextEdges);
      setSelectedNodeId(newNode.id);
      await persistMap(nextNodes, nextEdges, { skipAutoMentor: true });
    } finally {
      setAddingProposition(false);
    }
  };

  const canRenewProjectLuanDe = !isCompleted && project.status !== 'ready_for_review';

  const handleRenewProjectLuanDe = async () => {
    if (!onRenewLuanDe || !canRenewProjectLuanDe || renewingLuanDe) return;
    setRenewingLuanDe(true);
    setProbeError(null);
    setRenewNotice(null);
    try {
      const avoidTitles = [
        project.topicTitle,
        ...seenTopicsRef.current,
        ...nodesRef.current.filter((n) => n.type === 'proposition').map((n) => n.title),
      ];
      const suggested = await resolveFreshProposition(avoidTitles);
      seenTopicsRef.current = [...seenTopicsRef.current.slice(-10), project.topicTitle, suggested.title];

      const cleanTitle = suggested.title.trim().slice(0, 160);
      const cleanPrompt = suggested.prompt.trim().slice(0, 800);
      const cleanCategory = (suggested.category || project.topicCategory || 'Đời sống Xã hội')
        .trim()
        .slice(0, 80);

      // Đồng bộ nút Luận đề chính trong Bản đồ Tự do (nếu có)
      const currentNodes = nodesRef.current;
      const primaryProp =
        currentNodes.find(
          (n) =>
            n.type === 'proposition' &&
            n.title.trim().toLowerCase() === project.topicTitle.trim().toLowerCase()
        ) || currentNodes.find((n) => n.type === 'proposition');

      const nextNodes = primaryProp
        ? currentNodes.map((n) =>
            n.id === primaryProp.id
              ? { ...n, title: cleanTitle, reasoning: cleanPrompt }
              : n
          )
        : currentNodes;

      // Tạo bộ câu hỏi dẫn dắt mới khớp với Luận đề vừa làm mới
      const freshGuidedMap = buildStarterGuidedMap({
        ...project,
        topicTitle: cleanTitle,
        topicPrompt: cleanPrompt,
        topicCategory: cleanCategory,
      });

      if (primaryProp) {
        setNodes(nextNodes);
      }

      await onRenewLuanDe(project.id, suggested, {
        nextNodes: primaryProp ? nextNodes : undefined,
        nextGuidedMap: freshGuidedMap,
      });
      setRenewNotice('Đã làm mới Luận đề và đồng bộ câu hỏi dẫn dắt trong bản đồ.');
    } catch (err) {
      setProbeError(err instanceof Error ? err.message : 'Chưa thể làm mới Luận đề lúc này.');
    } finally {
      setRenewingLuanDe(false);
    }
  };

  const handleReplacePropositionNode = async (targetNode: ArgumentNode) => {
    if (isCompleted || replacingPropositionId) return;
    setReplacingPropositionId(targetNode.id);
    setProbeError(null);
    setRenewNotice(null);
    try {
      const avoidTitles = [
        project.topicTitle,
        targetNode.title,
        ...seenTopicsRef.current,
        ...nodesRef.current.filter((n) => n.type === 'proposition').map((n) => n.title),
      ];
      const suggested = await resolveFreshProposition(avoidTitles);
      seenTopicsRef.current = [...seenTopicsRef.current.slice(-10), targetNode.title, suggested.title];
      const cleanTitle = suggested.title.trim().slice(0, 160);
      const cleanPrompt = suggested.prompt.trim().slice(0, 800);
      const cleanCategory = (suggested.category || project.topicCategory || 'Đời sống Xã hội')
        .trim()
        .slice(0, 80);

      const nextNodes = nodesRef.current.map((n) =>
        n.id === targetNode.id
          ? {
              ...n,
              title: cleanTitle,
              reasoning: cleanPrompt,
            }
          : n
      );
      setNodes(nextNodes);

      const propNodes = nodesRef.current.filter((n) => n.type === 'proposition');
      const isPrimaryProposition =
        propNodes.length === 1 ||
        targetNode.title.trim().toLowerCase() === project.topicTitle.trim().toLowerCase();

      if (isPrimaryProposition && onRenewLuanDe && canRenewProjectLuanDe) {
        const freshGuidedMap = buildStarterGuidedMap({
          ...project,
          topicTitle: cleanTitle,
          topicPrompt: cleanPrompt,
          topicCategory: cleanCategory,
        });
        await onRenewLuanDe(project.id, suggested, {
          nextNodes,
          nextGuidedMap: freshGuidedMap,
        });
        setRenewNotice('Đã làm mới Luận đề và đồng bộ Bản đồ lập luận.');
      } else {
        await persistMap(nextNodes, edgesRef.current, { skipAutoMentor: true });
      }
    } catch (err) {
      setProbeError(err instanceof Error ? err.message : 'Chưa thể đổi Luận đề cho nút này.');
    } finally {
      setReplacingPropositionId(null);
    }
  };

  const handleAddNode = (type: NodeType, linkToId?: string) => {
    if (type === 'proposition') {
      void handleAddPropositionNode();
      return;
    }
    if (isCompleted) return;
    if (isTrialMode && nodes.length >= TRIAL_LIMITS.maxNodes) {
      setProbeError(
        `Chế độ dùng thử giới hạn tối đa ${TRIAL_LIMITS.maxNodes} nút lập luận. Hãy chờ Quản trị viên xác nhận học sinh thật để mở rộng bản đồ.`
      );
      return;
    }
    const count = nodes.length;
    const propositionCount = nodes.filter((n) => n.type === 'proposition').length;
    const col = count % 3;
    const row = Math.floor(count / 3);
    const defaultPosByType: Record<NodeType, { x: number; y: number }> = {
      proposition: { x: Math.min(640, 320 + propositionCount * 40), y: 18 },
      thesis: { x: 330, y: propositionCount > 0 ? 148 : 36 },
      claim: { x: 70 + col * 240, y: propositionCount > 0 ? 285 : 205 },
      evidence: { x: 70 + col * 240, y: propositionCount > 0 ? 415 : 370 },
      counterargument: { x: 540, y: propositionCount > 0 ? 285 : 205 },
      rebuttal: { x: 540, y: propositionCount > 0 ? 415 : 370 },
    };

    const basePos = defaultPosByType[type];
    const newNode: ArgumentNode = {
      id: `n-${crypto.randomUUID().slice(0, 8)}`,
      type,
      title: `${NODE_META[type].label} mới`,
      reasoning: 'Hãy diễn đạt ngắn gọn bước lập luận này bằng chính lời của em.',
      x: Math.min(660, basePos.x + (row > 0 ? 28 * row : 0)),
      y: Math.min(440, basePos.y + (row > 1 ? 28 : 0)),
      linkedParagraphIndex: null,
      aiProbedCount: 0,
    };

    const nextNodes = [...nodes, newNode];
    let nextEdges = edges;

    const targetId =
      linkToId ||
      (type === 'thesis'
        ? nodes.find((n) => n.type === 'proposition')?.id
        : nodes.find((n) => n.type === 'thesis')?.id ||
          nodes.find((n) => n.type === 'proposition')?.id);
    if (targetId && !(isTrialMode && edges.length >= TRIAL_LIMITS.maxEdges)) {
      const relation: EdgeRelation =
        type === 'evidence'
          ? 'evidences'
          : type === 'counterargument'
            ? 'challenges'
            : type === 'rebuttal'
              ? 'rebuts'
              : 'supports';
      nextEdges = [
        ...edges,
        {
          id: `e-${crypto.randomUUID().slice(0, 8)}`,
          fromId: newNode.id,
          toId: targetId,
          relation,
        },
      ];
    }

    setNodes(nextNodes);
    setEdges(nextEdges);
    setSelectedNodeId(newNode.id);
    void persistMap(nextNodes, nextEdges);
  };

  const handleDeleteNode = (nodeId: string) => {
    const nextNodes = nodes.filter((n) => n.id !== nodeId);
    const nextEdges = edges.filter((e) => e.fromId !== nodeId && e.toId !== nodeId);
    setNodes(nextNodes);
    setEdges(nextEdges);
    setSelectedNodeId(nextNodes[0]?.id || null);
    void persistMap(nextNodes, nextEdges);
  };

  const handleDeleteEdge = (edgeId: string) => {
    const nextEdges = edges.filter((e) => e.id !== edgeId);
    setEdges(nextEdges);
    void persistMap(nodes, nextEdges);
  };

  const handleAutoArrange = () => {
    const propositions = nodes.filter((n) => n.type === 'proposition');
    const thesis = nodes.filter((n) => n.type === 'thesis');
    const middle = nodes.filter((n) => n.type === 'claim' || n.type === 'counterargument');
    const bottom = nodes.filter((n) => n.type === 'evidence' || n.type === 'rebuttal');

    const hasProp = propositions.length > 0;
    const positioned = new Map<string, { x: number; y: number }>();

    propositions.forEach((n, i) => {
      const spacing = propositions.length > 1 ? 520 / (propositions.length - 1) : 0;
      positioned.set(n.id, { x: propositions.length === 1 ? 320 : 64 + i * spacing, y: 18 });
    });
    thesis.forEach((n, i) => {
      const spacing = thesis.length > 1 ? 520 / (thesis.length - 1) : 0;
      positioned.set(n.id, {
        x: thesis.length === 1 ? 320 : 64 + i * spacing,
        y: hasProp ? 160 : 36,
      });
    });
    middle.forEach((n, i) => {
      const spacing = middle.length > 1 ? 560 / (middle.length - 1) : 0;
      positioned.set(n.id, {
        x: middle.length === 1 ? 320 : 48 + i * spacing,
        y: hasProp ? 302 : 205,
      });
    });
    bottom.forEach((n, i) => {
      const spacing = bottom.length > 1 ? 560 / (bottom.length - 1) : 0;
      positioned.set(n.id, {
        x: bottom.length === 1 ? 320 : 48 + i * spacing,
        y: hasProp ? 430 : 375,
      });
    });

    const nextNodes = nodes.map((n) => {
      const pos = positioned.get(n.id);
      return pos ? { ...n, x: pos.x, y: pos.y } : n;
    });
    setNodes(nextNodes);
    void persistMap(nextNodes, edges);
  };

  const handleUpdateSelectedNode = (patch: Partial<ArgumentNode>) => {
    if (!selectedNode) return;
    const nextNodes = nodes.map((n) => (n.id === selectedNode.id ? { ...n, ...patch } : n));
    setNodes(nextNodes);
  };

  const handleSaveSelectedDetails = async (): Promise<boolean> => {
    return persistMap(nodes, edges);
  };

  const handleTriggerProbe = async () => {
    if (!selectedNode) return;
    setProbeLoading(true);
    setProbeError(null);
    try {
      if (!isCompleted) {
        const saved = await persistMap(nodes, edges);
        if (!saved) return;
      }
      const result = await onProbeNode(project.id, selectedNode.id);
      setLatestProbe(result);
    } catch (err) {
      setProbeError(err instanceof Error ? err.message : 'Không thể chất vấn nút lập luận.');
    } finally {
      setProbeLoading(false);
    }
  };

  const handleExportGuidedOutlineToNodes = useCallback(
    async (
      items: GuidedExportNodeItem[],
      options?: { switchToFreeform?: boolean; targetParentId?: string | null }
    ) => {
      if (items.length === 0) return;
      const baseNodes = [...nodesRef.current];
      const baseEdges = [...edgesRef.current];
      const maxAllowedNodes = isTrialMode ? TRIAL_LIMITS.maxNodes : 60;
      const maxAllowedEdges = isTrialMode ? TRIAL_LIMITS.maxEdges : 80;

      const rootId =
        baseNodes.find((n) => n.type === 'proposition')?.id || baseNodes[0]?.id || null;
      const touchedIds: string[] = [];

      const pickParentForType = (type: NodeType): string | null => {
        if (options?.targetParentId && baseNodes.some((n) => n.id === options.targetParentId)) {
          return options.targetParentId;
        }
        if (type === 'thesis') return rootId;
        if (type === 'claim') {
          return (
            [...baseNodes].reverse().find((n) => n.type === 'thesis')?.id || rootId
          );
        }
        if (type === 'evidence') {
          return (
            [...baseNodes].reverse().find((n) => n.type === 'claim')?.id ||
            [...baseNodes].reverse().find((n) => n.type === 'thesis')?.id ||
            rootId
          );
        }
        if (type === 'counterargument') {
          return (
            [...baseNodes].reverse().find((n) => n.type === 'thesis')?.id || rootId
          );
        }
        if (type === 'rebuttal') {
          return (
            [...baseNodes].reverse().find((n) => n.type === 'counterargument')?.id ||
            [...baseNodes].reverse().find((n) => n.type === 'thesis')?.id ||
            rootId
          );
        }
        return rootId;
      };

      const relationForType = (type: NodeType): EdgeRelation => {
        if (type === 'counterargument') return 'challenges';
        if (type === 'rebuttal') return 'rebuts';
        if (type === 'evidence') return 'evidences';
        return 'supports';
      };

      items.forEach((item, idx) => {
        const existingIdx = item.sourceGuidedKey
          ? baseNodes.findIndex((n) => n.sourceGuidedKey === item.sourceGuidedKey)
          : -1;

        if (existingIdx >= 0) {
          const prev = baseNodes[existingIdx];
          baseNodes[existingIdx] = {
            ...prev,
            type: item.type,
            title: item.title.slice(0, 140),
            reasoning: item.reasoning.slice(0, 600),
          };
          touchedIds.push(prev.id);
          if (
            options?.targetParentId &&
            options.targetParentId !== prev.id &&
            baseNodes.some((n) => n.id === options.targetParentId)
          ) {
            const targetParent = options.targetParentId;
            const alreadyLinkedToTarget = baseEdges.some(
              (e) =>
                (e.fromId === prev.id && e.toId === targetParent) ||
                (e.fromId === targetParent && e.toId === prev.id)
            );
            if (!alreadyLinkedToTarget) {
              // Remove previous auto-generated outgoing edges from this guided node before re-attaching
              for (let ei = baseEdges.length - 1; ei >= 0; ei -= 1) {
                if (baseEdges[ei].fromId === prev.id) {
                  baseEdges.splice(ei, 1);
                }
              }
              if (baseEdges.length < maxAllowedEdges) {
                baseEdges.push({
                  id: `gedge-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
                  fromId: prev.id,
                  toId: targetParent,
                  relation: relationForType(item.type),
                });
              }
            }
          }
          return;
        }

        if (baseNodes.length >= maxAllowedNodes) return;
        const parentId = pickParentForType(item.type);
        const id = `guided-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
        const countByType = baseNodes.filter((n) => n.type === item.type).length;
        const laneX =
          item.type === 'thesis'
            ? 90 + countByType * 270
            : item.type === 'claim'
              ? 70 + (countByType % 3) * 265
              : item.type === 'evidence'
                ? 90 + (countByType % 3) * 265
                : item.type === 'counterargument'
                  ? 560 + (countByType % 2) * 260
                  : 560 + (countByType % 2) * 260;
        const laneY =
          item.type === 'thesis'
            ? 210
            : item.type === 'claim'
              ? 380 + Math.floor(countByType / 3) * 165
              : item.type === 'evidence'
                ? 550 + Math.floor(countByType / 3) * 165
                : item.type === 'counterargument'
                  ? 230 + Math.floor(countByType / 2) * 170
                  : 420 + Math.floor(countByType / 2) * 170;

        baseNodes.push({
          id,
          type: item.type,
          title: item.title.slice(0, 140),
          reasoning: item.reasoning.slice(0, 600),
          x: laneX,
          y: laneY,
          aiProbedCount: 0,
          sourceGuidedKey: item.sourceGuidedKey,
        });
        touchedIds.push(id);

        if (parentId && parentId !== id && baseEdges.length < maxAllowedEdges) {
          const alreadyConnected = baseEdges.some(
            (e) =>
              (e.fromId === parentId && e.toId === id) ||
              (e.fromId === id && e.toId === parentId)
          );
          if (!alreadyConnected) {
            baseEdges.push({
              id: `gedge-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
              fromId: id,
              toId: parentId,
              relation: relationForType(item.type),
            });
          }
        }
      });

      setNodes(baseNodes);
      setEdges(baseEdges);
      if (touchedIds[0]) {
        setSelectedNodeId(touchedIds[0]);
      }
      if (!isCompleted) {
        await persistMap(baseNodes, baseEdges, { skipAutoMentor: true });
      }
      if (options?.switchToFreeform !== false) {
        setMapSection('freeform');
      }
    },
    [isCompleted, isTrialMode, persistMap]
  );

  const handleFetchFreeEvidences = async () => {
    if (!onSuggestTopicEvidence || freeEvidenceLoading || trialAiExhausted) return;
    setFreeEvidenceLoading(true);
    setFreeActionNotice(null);
    try {
      const list = await onSuggestTopicEvidence({
        topicTitle: project.topicTitle,
        topicPrompt: project.topicPrompt,
        stanceGroup: project.stanceGroup,
        focusStageLabel: selectedNode ? NODE_META[selectedNode.type].label : undefined,
      });
      setFreeAiEvidences(list);
      if (list.length > 0) {
        setFreeActionNotice(`Đã gợi ý ${list.length} bằng chứng bám sát đề bài.`);
      }
    } catch (err) {
      setProbeError(err instanceof Error ? err.message : 'Chưa thể gợi ý bằng chứng lúc này.');
    } finally {
      setFreeEvidenceLoading(false);
    }
  };

  const handleReviewSelectedNode = async () => {
    if (!onReviewGuidedAnswer || !selectedNode || nodeReviewLoading || trialAiExhausted) return;
    if (selectedNode.reasoning.trim().length < 8) {
      setNodeReviewError('Hãy viết ít nhất 1 câu ở phần Nội dung lập luận để AI nhận xét.');
      return;
    }
    setNodeReviewLoading(true);
    setNodeReviewError(null);
    try {
      const currentRole = (
        selectedNode.type === 'proposition' ? 'thesis' : selectedNode.type
      ) as GuidedAssignableNodeType;
      const review = await onReviewGuidedAnswer({
        topicTitle: project.topicTitle,
        topicPrompt: project.topicPrompt,
        stanceGroup: project.stanceGroup,
        stageLabel: `Bản đồ tự do · ${NODE_META[selectedNode.type].label}`,
        question: selectedNode.title || NODE_META[selectedNode.type].label,
        studentAnswer: selectedNode.reasoning.trim(),
        currentNodeType: currentRole,
      });
      setNodeReviewsById((prev) => ({ ...prev, [selectedNode.id]: review }));
    } catch (err) {
      setNodeReviewError(err instanceof Error ? err.message : 'Chưa thể nhận xét nút lập luận lúc này.');
    } finally {
      setNodeReviewLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-6">
      <div className="mb-5 flex flex-col gap-3 border-b border-[#B7D4DB] pb-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B646B]">
              <span className="font-semibold text-[#1C5D73]">{project.studentName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[#357350]">Bản đồ Lập luận</span>
              {mapSection === 'freeform' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {nodes.length}
                    {isTrialMode ? `/${TRIAL_LIMITS.maxNodes}` : ''} nút / {edges.length}
                    {isTrialMode ? `/${TRIAL_LIMITS.maxEdges}` : ''} liên kết
                  </span>
                </>
              )}
              {saving && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#2E7D96]">Đang lưu...</span>
                </>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl font-semibold text-[#12262B]">
                {project.topicTitle}
              </h1>
              {onRenewLuanDe && !isCompleted && (
                <button
                  type="button"
                  disabled={renewingLuanDe || !canRenewProjectLuanDe}
                  onClick={() => void handleRenewProjectLuanDe()}
                  title={
                    !canRenewProjectLuanDe
                      ? 'Bài đang nộp cho Giáo viên — thu hồi bài nộp nếu em muốn làm mới Luận đề'
                      : 'Đổi sang một Luận đề mới ngay trong Bản đồ lập luận'
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#89BDCC] bg-[#EDF6F8] px-2.5 py-1 text-xs font-semibold text-[#1C5D73] transition-colors hover:bg-[#DFEFF3] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${renewingLuanDe ? 'animate-spin' : ''}`} />
                  {renewingLuanDe ? 'Đang đổi...' : 'Đổi luận đề'}
                </button>
              )}
            </div>
            {renewNotice && (
              <p className="mt-1 text-xs font-medium text-[#2E6B4B]">{renewNotice}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Bộ chuyển 2 khu vực: Sơ đồ Câu hỏi Dẫn dắt vs Bản đồ Tự do */}
            <div
              role="tablist"
              aria-label="Chế độ Bản đồ lập luận"
              className="inline-flex items-center rounded-lg border border-[#B7D4DB] bg-[#F2F8FA] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mapSection === 'guided'}
                onClick={() => setMapSection('guided')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  mapSection === 'guided'
                    ? 'bg-[#2E7D96] text-white shadow-xs'
                    : 'text-[#3C5860] hover:text-[#12262B]'
                }`}
              >
                <HelpCircle className="h-3.5 w-3.5" />
                Sơ đồ dẫn dắt
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mapSection === 'freeform'}
                onClick={() => setMapSection('freeform')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  mapSection === 'freeform'
                    ? 'bg-[#2E7D96] text-white shadow-xs'
                    : 'text-[#3C5860] hover:text-[#12262B]'
                }`}
              >
                <GitBranch className="h-3.5 w-3.5" />
                Bản đồ tự do
              </button>
            </div>

            <button
              type="button"
              onClick={onReturnToDraft}
              className="rounded-lg bg-gradient-to-r from-[#2E7D96] to-[#4A9369] px-3.5 py-2 text-xs font-semibold text-white shadow-xs whitespace-nowrap"
            >
              Về bài viết
            </button>
          </div>
        </div>

        {mapSection === 'freeform' && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={addingProposition || (isTrialMode && nodes.length >= TRIAL_LIMITS.maxNodes)}
              onClick={() => void handleAddPropositionNode()}
              title={
                trialNodesExhausted
                  ? 'Đã đạt giới hạn 3 nút bản đồ ở chế độ dùng thử'
                  : 'Hệ thống tự gợi ý một Luận đề mới và thêm ngay vào Bản đồ'
              }
              className="inline-flex items-center gap-1 rounded-lg border border-[#2E7D96] bg-[#2E7D96] px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#23657B] disabled:opacity-45 whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {addingProposition ? 'Đang chọn Luận đề...' : '+ Luận đề mới'}
            </button>
            <button
              type="button"
              disabled={isTrialMode && nodes.length >= TRIAL_LIMITS.maxNodes}
              onClick={() => handleAddNode('thesis')}
              title={
                trialNodesExhausted
                  ? 'Đã đạt giới hạn 3 nút bản đồ ở chế độ dùng thử'
                  : 'Thêm một nút Luận điểm chính để kiểm chứng giả định'
              }
              className="inline-flex items-center gap-1 rounded-lg border border-[#5DA4BA] bg-[#E6F4F8] px-3 py-1.5 text-xs font-semibold text-[#1C5D73] hover:bg-[#D5ECF2] disabled:opacity-45 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Luận điểm
            </button>
            <button
              type="button"
              disabled={isTrialMode && nodes.length >= TRIAL_LIMITS.maxNodes}
              onClick={() => handleAddNode('claim')}
              title={trialNodesExhausted ? 'Đã đạt giới hạn 3 nút bản đồ ở chế độ dùng thử' : undefined}
              className="inline-flex items-center gap-1 rounded-lg border border-[#89BDCC] bg-[#EDF6F8] px-3 py-1.5 text-xs font-medium text-[#1C5D73] hover:bg-[#DFEFF3] disabled:opacity-45 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Luận cứ
            </button>
            <button
              type="button"
              disabled={isTrialMode && nodes.length >= TRIAL_LIMITS.maxNodes}
              onClick={() => handleAddNode('evidence')}
              title={trialNodesExhausted ? 'Đã đạt giới hạn 3 nút bản đồ ở chế độ dùng thử' : undefined}
              className="inline-flex items-center gap-1 rounded-lg border border-[#8FC4A3] bg-[#EAF5EE] px-3 py-1.5 text-xs font-medium text-[#2E6B4B] hover:bg-[#DCEEE2] disabled:opacity-45 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Dẫn chứng
            </button>
            <button
              type="button"
              disabled={isTrialMode && nodes.length >= TRIAL_LIMITS.maxNodes}
              onClick={() => handleAddNode('counterargument')}
              title={trialNodesExhausted ? 'Đã đạt giới hạn 3 nút bản đồ ở chế độ dùng thử' : undefined}
              className="inline-flex items-center gap-1 rounded-lg border border-[#D9B67D] bg-[#FAF4E8] px-3 py-1.5 text-xs font-medium text-[#8B581E] hover:bg-[#F3E9D4] disabled:opacity-45 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Phản biện
            </button>
            <button
              type="button"
              disabled={isTrialMode && nodes.length >= TRIAL_LIMITS.maxNodes}
              onClick={() => handleAddNode('rebuttal')}
              title={trialNodesExhausted ? 'Đã đạt giới hạn 3 nút bản đồ ở chế độ dùng thử' : undefined}
              className="inline-flex items-center gap-1 rounded-lg border border-[#7DB893] bg-[#E5F2EA] px-3 py-1.5 text-xs font-medium text-[#2A6445] hover:bg-[#D5E9DC] disabled:opacity-45 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Bác bỏ
            </button>
            <button
              type="button"
              onClick={handleAutoArrange}
              className="inline-flex items-center gap-1 rounded-lg border border-[#B7D4DB] bg-white px-3 py-1.5 text-xs font-medium text-[#3C5860] hover:bg-[#F3F9FA] whitespace-nowrap"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Sắp xếp
            </button>
            {!isCompleted && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setFreeDrawer((prev) =>
                      prev === 'guided_import' ? 'none' : 'guided_import'
                    )
                  }
                  className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    freeDrawer === 'guided_import'
                      ? 'border-[#2E7D96] bg-[#2E7D96] text-white'
                      : 'border-[#89BDCC] bg-[#F3FAFC] text-[#144B5E] hover:bg-[#E5F3F7]'
                  }`}
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Ý từ Sơ đồ dẫn dắt ({guidedAnswerEntries.length})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFreeDrawer((prev) => (prev === 'evidence' ? 'none' : 'evidence'))
                  }
                  className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    freeDrawer === 'evidence'
                      ? 'border-[#2E6B4B] bg-[#2E6B4B] text-white'
                      : 'border-[#8FC4A3] bg-[#F4FAF6] text-[#1F5E3B] hover:bg-[#E4F3E9]'
                  }`}
                >
                  <FileSearch className="h-3.5 w-3.5" />
                  Gợi ý bằng chứng ({freeCombinedEvidences.length})
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {mapSection === 'guided' && onSaveGuidedMap ? (
        <GuidedQuestionMindmap
          project={project}
          isCompleted={isCompleted}
          isTrialMode={isTrialMode}
          trialAiExhausted={trialAiExhausted}
          existingFreeNodes={nodes}
          approvedKnowledgeCards={approvedKnowledgeCards}
          onRecommendKnowledgeCard={onRecommendKnowledgeCard}
          idleSuggestionEnabled={idleSuggestionEnabled}
          onToggleIdleSuggestion={onToggleIdleSuggestion}
          onSaveGuidedMap={onSaveGuidedMap}
          onGenerateAiGuidedMap={onGenerateAiGuidedMap}
          onExportOutlineToNodes={handleExportGuidedOutlineToNodes}
          onSwitchToFreeMap={() => setMapSection('freeform')}
          onSuggestTopicEvidence={onSuggestTopicEvidence}
          onReviewGuidedAnswer={onReviewGuidedAnswer}
          onRenewLuanDe={onRenewLuanDe ? handleRenewProjectLuanDe : undefined}
          renewingLuanDe={renewingLuanDe}
          canRenewLuanDe={canRenewProjectLuanDe}
          onReturnToDraft={onReturnToDraft}
        />
      ) : (
        <>
          {freeActionNotice && (
            <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-[#8FC4A3] bg-[#EFF8F2] px-3.5 py-2 text-xs font-medium text-[#1F5E3B]">
              <span>{freeActionNotice}</span>
              <button
                type="button"
                onClick={() => setFreeActionNotice(null)}
                className="rounded p-0.5 hover:bg-[#DFEFE4]"
                aria-label="Đóng thông báo"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Ngăn kéo lấy câu trả lời từ Sơ đồ dẫn dắt sang Sơ đồ tự do (chọn Luận điểm / Luận cứ / ...) */}
          {freeDrawer === 'guided_import' && !isCompleted && (
            <div className="mb-4 rounded-xl border border-[#89BDCC] bg-[#F7FBFA] p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#144B5E]">
                    Đưa câu trả lời từ Sơ đồ dẫn dắt vào Sơ đồ tự do
                  </h3>
                  <p className="text-xs text-[#4B646B]">
                    Chọn vai trò (Luận điểm / Luận cứ / Dẫn chứng / Phản biện / Bác bỏ) cho từng ý em đã trả lời.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {guidedAnswerEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const payload: GuidedExportNodeItem[] = guidedAnswerEntries.map((entry) => ({
                          sourceGuidedKey: entry.sourceKey,
                          type: guidedImportRoles[entry.sourceKey] ?? entry.defaultRole,
                          title: `${entry.stageLabel}: ${entry.question.slice(0, 72)}`,
                          reasoning: entry.answer,
                        }));
                        void handleExportGuidedOutlineToNodes(payload, { switchToFreeform: false }).then(
                          () => setFreeActionNotice(`Đã đồng bộ ${payload.length} ý từ Sơ đồ dẫn dắt.`)
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#2E7D96] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#23657B]"
                    >
                      <GitBranch className="h-3.5 w-3.5" />
                      Đồng bộ tất cả
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setFreeDrawer('none')}
                    className="rounded-lg border border-[#C8DFE5] bg-white p-1.5 text-[#4B646B] hover:bg-[#EEF6F8]"
                    aria-label="Đóng bảng Sơ đồ dẫn dắt"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {guidedAnswerEntries.length === 0 ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-[#B7D4DB] bg-white px-3.5 py-3 text-xs text-[#4B646B]">
                  <span>Chưa có câu trả lời nào trong Sơ đồ dẫn dắt.</span>
                  <button
                    type="button"
                    onClick={() => setMapSection('guided')}
                    className="font-semibold text-[#1C5D73] hover:underline"
                  >
                    Sang Sơ đồ dẫn dắt để trả lời →
                  </button>
                </div>
              ) : (
                <div className="mt-3 grid max-h-72 grid-cols-1 gap-2.5 overflow-y-auto md:grid-cols-2">
                  {guidedAnswerEntries.map((entry) => {
                    const chosenRole = guidedImportRoles[entry.sourceKey] ?? entry.defaultRole;
                    const linkedNode = freeNodesBySourceKey.get(entry.sourceKey);
                    return (
                      <div
                        key={entry.sourceKey}
                        className="flex flex-col justify-between gap-2 rounded-lg border border-[#D1E5EA] bg-white p-3 text-xs"
                      >
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="font-semibold text-[#1C5D73]">{entry.stageLabel}</span>
                            {linkedNode && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-[#E5F4EB] px-1.5 py-0.5 text-[10px] font-semibold text-[#1F5E3B]">
                                <Check className="h-3 w-3" />
                                Đã nối ({getGuidedRoleLabel(linkedNode.type as GuidedAssignableNodeType)})
                              </span>
                            )}
                          </div>
                          <p className="mt-1 line-clamp-2 text-[11px] text-[#2C444B]">
                            {entry.answer}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF5F7] pt-2">
                          <select
                            aria-label={`Vai trò cho ${entry.stageLabel}`}
                            value={chosenRole}
                            onChange={(e) =>
                              setGuidedImportRoles((prev) => ({
                                ...prev,
                                [entry.sourceKey]: e.target.value as GuidedAssignableNodeType,
                              }))
                            }
                            className="rounded-md border border-[#B7D4DB] bg-[#FAFDFD] px-2 py-1 text-[11px] font-semibold text-[#144B5E]"
                          >
                            {GUIDED_ROLE_OPTIONS.map((opt) => (
                              <option key={opt.type} value={opt.type}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={
                              !linkedNode && isTrialMode && nodes.length >= TRIAL_LIMITS.maxNodes
                            }
                            onClick={() =>
                              void handleExportGuidedOutlineToNodes(
                                [
                                  {
                                    sourceGuidedKey: entry.sourceKey,
                                    type: chosenRole,
                                    title: `${entry.stageLabel}: ${entry.question.slice(0, 72)}`,
                                    reasoning: entry.answer,
                                  },
                                ],
                                { switchToFreeform: false }
                              ).then(() =>
                                setFreeActionNotice(
                                  `Đã ${linkedNode ? 'cập nhật' : 'đưa'} "${entry.stageLabel}" vào sơ đồ (${getGuidedRoleLabel(chosenRole)}).`
                                )
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-[#8FC4A3] bg-[#EFF8F2] px-2.5 py-1 text-[11px] font-semibold text-[#1F5E3B] hover:bg-[#E1F1E6] disabled:opacity-45"
                          >
                            <Plus className="h-3 w-3" />
                            {linkedNode ? 'Cập nhật nút' : 'Đưa vào sơ đồ'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Ngăn kéo Gợi ý bằng chứng cho đề cụ thể */}
          {freeDrawer === 'evidence' && !isCompleted && (
            <div className="mb-4 rounded-xl border border-[#8FC4A3] bg-[#F4FAF6] p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#1F5E3B]">
                    Gợi ý bằng chứng bám sát đề: {project.topicTitle}
                  </h3>
                  <p className="text-xs text-[#3D5B4B]">
                    Nhấn &ldquo;+ Nút Dẫn chứng&rdquo; để gắn trực tiếp vào luận cứ / luận điểm đang chọn.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {onSuggestTopicEvidence && (
                    <button
                      type="button"
                      disabled={freeEvidenceLoading || trialAiExhausted}
                      onClick={() => void handleFetchFreeEvidences()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E6B4B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#23543A] disabled:opacity-50"
                    >
                      {freeEvidenceLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {freeEvidenceLoading ? 'Đang tìm...' : 'Gợi ý bằng chứng AI'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setFreeDrawer('none')}
                    className="rounded-lg border border-[#BBDAC6] bg-white p-1.5 text-[#3D5B4B] hover:bg-[#E8F4EC]"
                    aria-label="Đóng gợi ý bằng chứng"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {freeCombinedEvidences.length === 0 ? (
                <div className="mt-3 rounded-lg border border-dashed border-[#BBDAC6] bg-white px-3.5 py-3 text-xs text-[#3D5B4B]">
                  Chưa có kho bằng chứng sẵn cho đề này. Nhấn <strong>Gợi ý bằng chứng AI</strong> để lấy 4 gợi ý sát đề.
                </div>
              ) : (
                <div className="mt-3 grid max-h-72 grid-cols-1 gap-2.5 overflow-y-auto md:grid-cols-2">
                  {freeCombinedEvidences.map((ev) => {
                    const evKey = `evidence:${ev.id}`;
                    const linked = freeNodesBySourceKey.has(evKey);
                    const targetParent =
                      selectedNode &&
                      (selectedNode.type === 'claim' ||
                        selectedNode.type === 'thesis' ||
                        selectedNode.type === 'counterargument')
                        ? selectedNode.id
                        : null;
                    return (
                      <div
                        key={ev.id}
                        className="flex flex-col justify-between gap-2 rounded-lg border border-[#CFE5D7] bg-white p-3 text-xs"
                      >
                        <div className="space-y-1">
                          <div className="font-semibold text-[#12262B]">{ev.title}</div>
                          <p className="text-[11px] leading-relaxed text-[#2C444B]">{ev.summary}</p>
                          <p className="text-[10px] text-[#59747B]">
                            <span className="font-semibold">Kiểm chứng:</span> {ev.sourceHint}
                          </p>
                          <p className="text-[10px] text-[#1F5E3B]">
                            <span className="font-semibold">Cách dùng:</span> {ev.howToUse}
                          </p>
                        </div>
                        <div className="flex items-center justify-end border-t border-[#EDF5F0] pt-2">
                          <button
                            type="button"
                            disabled={
                              !linked && isTrialMode && nodes.length >= TRIAL_LIMITS.maxNodes
                            }
                            onClick={() =>
                              void handleExportGuidedOutlineToNodes(
                                [
                                  {
                                    sourceGuidedKey: evKey,
                                    type: 'evidence',
                                    title: ev.title,
                                    reasoning: `${ev.summary}\n[Kiểm chứng: ${ev.sourceHint}]`,
                                  },
                                ],
                                { switchToFreeform: false, targetParentId: targetParent }
                              ).then(() =>
                                setFreeActionNotice(
                                  linked
                                    ? 'Đã cập nhật nút Dẫn chứng trên sơ đồ.'
                                    : 'Đã thêm nút Dẫn chứng và nối vào sơ đồ.'
                                )
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-[#8FC4A3] bg-[#EFF8F2] px-2.5 py-1 text-[11px] font-semibold text-[#1F5E3B] hover:bg-[#E1F1E6] disabled:opacity-45"
                          >
                            {linked ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                            {linked ? 'Đã có trên sơ đồ' : '+ Nút Dẫn chứng'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Không gian 2 vùng */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Khung Bản đồ Trực quan (8 cột) */}
        <div className="flex flex-col lg:col-span-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#B7D4DB] bg-white px-4 py-2.5 text-xs">
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={trialEdgesExhausted && !connectMode}
                onClick={() => {
                  setConnectMode((v) => !v);
                  setConnectSourceId(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors whitespace-nowrap disabled:opacity-45 ${
                  connectMode
                    ? 'bg-[#4A9369] font-semibold text-white shadow-xs'
                    : 'border border-[#9CC7D4] bg-[#EDF6F8] text-[#1C5D73] hover:bg-[#DFEFF3]'
                }`}
              >
                <Link2 className="h-3.5 w-3.5" />
                {connectMode
                  ? connectSourceId
                    ? 'Chọn nút đích'
                    : 'Chọn nút nguồn'
                  : 'Nối các nút'}
              </button>

              {connectMode && (
                <select
                  aria-label="Loại liên kết lập luận"
                  value={connectRelation}
                  onChange={(e) => setConnectRelation(e.target.value as EdgeRelation)}
                  className="rounded-md border border-[#9CC7D4] bg-white px-2.5 py-1 text-xs font-medium text-[#172B30]"
                >
                  <option value="supports">củng cố</option>
                  <option value="evidences">chứng minh</option>
                  <option value="challenges">thách thức</option>
                  <option value="rebuts">phản bác</option>
                </select>
              )}
            </div>

            <div className="text-[#4B646B]">
              Nhấn vào hộp để phóng to dễ đọc · Kéo thả để sắp xếp cấu trúc tư duy
            </div>
          </div>

          <div
            className="relative h-[560px] w-full overflow-auto rounded-xl border border-[#A5CBD6] bg-[#F5FAFA] shadow-[0_8px_28px_rgba(46,125,150,0.08)]"
            style={{
              backgroundImage: 'radial-gradient(rgba(62, 143, 168, 0.24) 1px, transparent 1px)',
              backgroundSize: '22px 22px',
            }}
          >
            <div className="relative h-[556px] min-w-[920px]">
              {/* Đường nối SVG có hướng */}
              <svg
                className="pointer-events-none absolute inset-0 h-full w-full"
                aria-hidden="true"
              >
                <defs>
                  <marker
                    id="arrow-support"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#3E8FA8" />
                  </marker>
                  <marker
                    id="arrow-rebut"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#4A9369" />
                  </marker>
                  <marker
                    id="arrow-challenge"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#B78338" />
                  </marker>
                </defs>

                {edges.map((edge) => {
                  const from = nodes.find((n) => n.id === edge.fromId);
                  const to = nodes.find((n) => n.id === edge.toId);
                  if (!from || !to) return null;

                  const x1 = from.x + NODE_WIDTH / 2;
                  const y1 = from.y + NODE_HEIGHT / 2;
                  const x2 = to.x + NODE_WIDTH / 2;
                  const y2 = to.y + NODE_HEIGHT / 2;
                  const midY = (y1 + y2) / 2;
                  const pathD = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
                  const isChallenge = edge.relation === 'challenges';
                  const isGreen = edge.relation === 'evidences' || edge.relation === 'rebuts';

                  return (
                    <g key={edge.id}>
                      <path
                        d={pathD}
                        fill="none"
                        stroke={isChallenge ? '#B78338' : isGreen ? '#4A9369' : '#3E8FA8'}
                        strokeWidth={2}
                        strokeDasharray={isChallenge ? '5 4' : undefined}
                        markerEnd={
                          isChallenge
                            ? 'url(#arrow-challenge)'
                            : isGreen
                              ? 'url(#arrow-rebut)'
                              : 'url(#arrow-support)'
                        }
                      />
                    </g>
                  );
                })}
              </svg>

              {/* Nhãn mối quan hệ */}
              {edges.map((edge) => {
                const from = nodes.find((n) => n.id === edge.fromId);
                const to = nodes.find((n) => n.id === edge.toId);
                if (!from || !to) return null;
                const mx = (from.x + to.x + NODE_WIDTH) / 2;
                const my = (from.y + to.y + NODE_HEIGHT) / 2;
                const isGreen = edge.relation === 'evidences' || edge.relation === 'rebuts';
                return (
                  <div
                    key={`lbl-${edge.id}`}
                    style={{ transform: `translate(${mx - 42}px, ${my - 11}px)` }}
                    className={`absolute z-10 flex items-center gap-1 rounded border bg-white/95 px-2 py-0.5 text-[11px] font-medium shadow-xs ${
                      isGreen
                        ? 'border-[#8FC4A3] text-[#2E6B4B]'
                        : 'border-[#89BDCC] text-[#1C5D73]'
                    }`}
                  >
                    <span>{RELATION_LABELS[edge.relation]}</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteEdge(edge.id)}
                      className="ml-0.5 text-[#7E989F] hover:text-rose-600"
                      title="Xóa liên kết"
                      aria-label={`Xóa liên kết ${RELATION_LABELS[edge.relation]}`}
                    >
                      ×
                    </button>
                  </div>
                );
              })}

              {/* Các nút lập luận kéo thả (nội dung bên trong nổi nhịp nhàng lên xuống) */}
              {nodes.map((node, index) => {
                const meta = NODE_META[node.type];
                const Icon = meta.icon;
                const isSelected = node.id === selectedNodeId;
                const isConnectSource = node.id === connectSourceId;

                return (
                  <div
                    key={node.id}
                    onPointerDown={(e) => handlePointerDownNode(e, node)}
                    onPointerMove={handlePointerMoveNode}
                    onPointerUp={handlePointerUpNode}
                    style={{
                      width: NODE_WIDTH,
                      minHeight: NODE_HEIGHT,
                      transform: `translate(${node.x}px, ${node.y}px)`,
                    }}
                    className="group absolute top-0 left-0 z-20 cursor-pointer select-none active:cursor-grabbing"
                  >
                    <div
                      style={{ animationDelay: `${(index % 5) * 0.45}s` }}
                      className={`animate-float-gentle hover-pause-float h-full w-full rounded-xl border ${meta.cardBg} p-3.5 text-[#172B30] transition-all duration-150 group-hover:-translate-y-0.5 ${
                        isConnectSource
                          ? 'border-[#4A9369] ring-2 ring-[#4A9369]/35'
                          : isSelected
                            ? 'border-[#2E7D96] shadow-[0_8px_24px_rgba(46,125,150,0.22)] ring-2 ring-[#2E7D96]/25'
                            : meta.borderGlow
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                        <span className={`inline-flex items-center gap-1 ${meta.badgeText}`}>
                          <Icon className="h-3.5 w-3.5" />
                          {meta.label}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {(() => {
                            const latestRated = (node.assumptionChecks || []).find((c) => c.rating);
                            if (!latestRated?.rating) return null;
                            const { score, verdict } = latestRated.rating;
                            const colorCls =
                              verdict === 'accurate'
                                ? 'text-[#2E6B4B]'
                                : verdict === 'partially_accurate'
                                  ? 'text-[#9A6324]'
                                  : 'text-rose-700';
                            return (
                              <span
                                title={`Độ chính xác giả định gần nhất: ${score}/5`}
                                className={`font-mono text-[10px] font-semibold tabular-nums ${colorCls}`}
                              >
                                {score}/5
                              </span>
                            );
                          })()}
                          <span className="font-mono text-[10px] font-normal text-[#59747B] tabular-nums">
                            {node.aiProbedCount}×
                          </span>
                          {node.type === 'proposition' && !isCompleted && (
                            <button
                              type="button"
                              disabled={replacingPropositionId === node.id}
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleReplacePropositionNode(node);
                              }}
                              title="Làm mới Luận đề cho nút này"
                              aria-label={`Làm mới Luận đề ${node.title}`}
                              className="rounded p-1 text-[#1C5D73] transition-colors hover:bg-[#D5ECF2] disabled:opacity-45"
                            >
                              <RefreshCw
                                className={`h-3.5 w-3.5 ${
                                  replacingPropositionId === node.id ? 'animate-spin' : ''
                                }`}
                              />
                            </button>
                          )}
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedNodeId(node.id);
                              setZoomedNodeId(node.id);
                            }}
                            title="Phóng to hộp cho dễ đọc"
                            aria-label={`Phóng to ${node.title}`}
                            className="rounded p-1 text-[#4B7E8E] transition-colors hover:bg-[#DCEBED] hover:text-[#1C5D73]"
                          >
                            <Maximize2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-1.5 line-clamp-1 text-sm font-semibold text-[#12262B]">
                        {node.title}
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#435D64]">
                        {node.reasoning}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Vùng phải: Kiểm tra Nút & Chất vấn Socrates (4 cột) */}
        <aside className="lg:col-span-4">
          <div className="rounded-xl border border-[#A5CBD6] bg-white p-5 text-[#172B30] shadow-[0_8px_28px_rgba(46,125,150,0.08)]">
            {!selectedNode ? (
              <div className="py-10 text-center text-sm text-[#4B646B]">
                Chọn 1 nút trên sơ đồ để sửa hoặc hỏi AI.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#DCEBED] pb-3">
                  <div>
                    <div className="text-xs font-semibold text-[#1C5D73]">
                      {NODE_META[selectedNode.type].label}
                    </div>
                  </div>
                  {nodes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeleteNode(selectedNode.id)}
                      className="rounded-lg p-1.5 text-[#59747B] hover:bg-rose-50 hover:text-rose-700"
                      aria-label="Xóa nút đang chọn"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {selectedNode.type === 'proposition' && !isCompleted && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[#9CC7D4] bg-[#EDF6F8] px-3 py-2">
                    <span className="text-[11px] text-[#1C5D73]">
                      Đổi sang luận đề khác?
                    </span>
                    <button
                      type="button"
                      disabled={replacingPropositionId === selectedNode.id}
                      onClick={() => void handleReplacePropositionNode(selectedNode)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#2E7D96] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#23657B] disabled:opacity-50 whitespace-nowrap"
                    >
                      <RefreshCw className="h-3 w-3" />
                      {replacingPropositionId === selectedNode.id ? 'Đang đổi...' : 'Đổi luận đề'}
                    </button>
                  </div>
                )}

                {selectedNode.type !== 'proposition' && !isCompleted && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[#DCEBED] bg-[#F7FBFA] px-3 py-1.5">
                    <label
                      htmlFor="node-role-select"
                      className="text-[11px] font-semibold text-[#35525A]"
                    >
                      Vai trò nút
                    </label>
                    <select
                      id="node-role-select"
                      value={selectedNode.type}
                      onChange={(e) =>
                        handleUpdateSelectedNode({
                          type: e.target.value as GuidedAssignableNodeType,
                        })
                      }
                      className="rounded-md border border-[#B7D4DB] bg-white px-2 py-1 text-[11px] font-semibold text-[#144B5E] focus:border-[#2E7D96] focus:outline-none"
                    >
                      {GUIDED_ROLE_OPTIONS.map((opt) => (
                        <option key={opt.type} value={opt.type}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label htmlFor="node-title" className="block text-xs font-medium text-[#3C5860]">
                    Tiêu đề
                  </label>
                  <input
                    id="node-title"
                    type="text"
                    value={selectedNode.title}
                    onChange={(e) => handleUpdateSelectedNode({ title: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#B7D4DB] bg-[#F9FCFC] px-3 py-1.5 text-sm font-medium text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="node-reasoning" className="block text-xs font-medium text-[#3C5860]">
                    Nội dung lập luận
                  </label>
                  <textarea
                    id="node-reasoning"
                    rows={3}
                    value={selectedNode.reasoning}
                    onChange={(e) => handleUpdateSelectedNode({ reasoning: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#B7D4DB] bg-[#F9FCFC] px-3 py-2 text-xs leading-relaxed text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="node-warrant" className="block text-xs font-medium text-[#3C5860]">
                    Lí do liên kết (tùy chọn)
                  </label>
                  <textarea
                    id="node-warrant"
                    rows={2}
                    value={warrantResponse}
                    onChange={(e) => {
                      setWarrantResponse(e.target.value);
                      handleUpdateSelectedNode({ warrantNote: e.target.value });
                    }}
                    placeholder="Vì sao ý này chứng minh cho luận điểm?"
                    className="mt-1 w-full rounded-lg border border-[#B7D4DB] bg-[#F9FCFC] px-3 py-2 text-xs leading-relaxed text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleSaveSelectedDetails}
                    className="rounded-lg border border-[#9CC7D4] px-3 py-2 text-xs font-medium text-[#1C5D73] hover:bg-[#EAF4F6] whitespace-nowrap"
                  >
                    Lưu
                  </button>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {onReviewGuidedAnswer && selectedNode.type !== 'proposition' && !isCompleted && (
                      <button
                        type="button"
                        disabled={
                          nodeReviewLoading ||
                          trialAiExhausted ||
                          selectedNode.reasoning.trim().length < 8
                        }
                        onClick={() => void handleReviewSelectedNode()}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#7FB2C2] bg-[#EDF6F8] px-2.5 py-2 text-xs font-semibold text-[#1C5D73] hover:bg-[#DFEFF3] disabled:opacity-50 whitespace-nowrap"
                      >
                        {nodeReviewLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <MessageSquareText className="h-3.5 w-3.5" />
                        )}
                        {nodeReviewLoading ? 'Đang nhận xét...' : 'AI nhận xét'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleTriggerProbe}
                      disabled={probeLoading || trialAiExhausted}
                      title={
                        trialAiExhausted
                          ? 'Đã hết lượt AI dùng thử'
                          : undefined
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#4A9369] px-3 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#3A7B56] disabled:opacity-60 whitespace-nowrap"
                    >
                      <HelpCircle className="h-3.5 w-3.5" />
                      {probeLoading
                        ? 'Đang hỏi AI...'
                        : trialAiExhausted
                          ? 'Hết lượt AI'
                          : 'Hỏi AI kiểm tra'}
                    </button>
                  </div>
                </div>

                {nodeReviewError && <p className="text-xs text-rose-700">{nodeReviewError}</p>}

                {nodeUndoSnapshot && nodeUndoSnapshot.nodeId === selectedNode.id && !isCompleted && (
                  <div className="flex items-center justify-between rounded-lg border border-[#DCEBED] bg-[#F7FBFA] px-2.5 py-1.5 text-[11px] text-[#35525A]">
                    <span>Đã áp dụng gợi ý điều chỉnh.</span>
                    <button
                      type="button"
                      onClick={() => {
                        handleUpdateSelectedNode({ reasoning: nodeUndoSnapshot.reasoning });
                        setNodeUndoSnapshot(null);
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-[#1C5D73] hover:underline"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Hoàn tác
                    </button>
                  </div>
                )}

                {nodeReviewsById[selectedNode.id] && (() => {
                  const rv = nodeReviewsById[selectedNode.id];
                  return (
                    <div className="rounded-xl border border-[#A5CBD6] bg-[#F4FAFC] p-3 text-xs space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-semibold text-[#144B5E]">
                          <Sparkles className="h-3.5 w-3.5" />
                          AI nhận xét nút này
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setNodeReviewsById((prev) => {
                              const next = { ...prev };
                              delete next[selectedNode.id];
                              return next;
                            })
                          }
                          aria-label="Đóng nhận xét"
                          className="rounded p-0.5 text-[#59747B] hover:bg-[#E1EEF2]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="text-[#233E45]">{rv.summaryFeedback}</p>
                      <p className="text-[11px] text-[#1F5E3B]">
                        <strong>Điểm mạnh:</strong> {rv.strengths}
                      </p>
                      <p className="text-[11px] text-amber-800">
                        <strong>Cần chỉnh:</strong> {rv.gapsToImprove}
                      </p>
                      {rv.suggestedNodeType !== selectedNode.type &&
                        selectedNode.type !== 'proposition' &&
                        !isCompleted && (
                          <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-[#DCEBED] bg-white px-2 py-1.5 text-[11px]">
                            <span>
                              Gợi ý vai trò:{' '}
                              <strong>{getGuidedRoleLabel(rv.suggestedNodeType)}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateSelectedNode({ type: rv.suggestedNodeType })
                              }
                              className="rounded bg-[#E8F4F7] px-2 py-0.5 font-semibold text-[#144B5E] hover:bg-[#D5EAF0]"
                            >
                              Đổi vai trò
                            </button>
                          </div>
                        )}
                      {rv.revisedSuggestion && (
                        <div className="rounded-lg border border-[#B7D4DB] bg-white p-2 text-[11px] space-y-1.5">
                          <div className="font-semibold text-[#1C5D73]">Gợi ý điều chỉnh:</div>
                          <p className="leading-relaxed text-[#172B30]">{rv.revisedSuggestion}</p>
                          {!isCompleted && (
                            <button
                              type="button"
                              onClick={() => {
                                setNodeUndoSnapshot({
                                  nodeId: selectedNode.id,
                                  reasoning: selectedNode.reasoning,
                                });
                                handleUpdateSelectedNode({ reasoning: rv.revisedSuggestion });
                              }}
                              className="rounded-md bg-[#2E7D96] px-2.5 py-1 font-semibold text-white hover:bg-[#23657B]"
                            >
                              Áp dụng điều chỉnh
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {probeError && <p className="text-xs text-rose-700">{probeError}</p>}

                {latestProbe && (
                  <div className="animate-float-gentle mt-3 space-y-2.5 rounded-lg border border-[#8FC4A3] bg-[#EFF8F2] p-3.5 shadow-xs">
                    <div className="text-xs font-semibold text-[#2E6B4B]">
                      Câu hỏi Socrates · {latestProbe.pedagogicalGoal}
                    </div>
                    <p className="text-xs leading-relaxed text-[#435D64]">
                      {latestProbe.diagnosticSummary}
                    </p>
                    <p className="text-sm font-medium leading-snug text-[#172B30]">
                      {latestProbe.probeQuestion}
                    </p>
                    <div className="pt-1">
                      <button
                        type="button"
                        disabled={isTrialMode && nodes.length >= TRIAL_LIMITS.maxNodes}
                        onClick={() =>
                          handleAddNode(latestProbe.suggestedFollowUpNodeType, selectedNode.id)
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-[#82B896] bg-white px-2.5 py-1 text-xs font-semibold text-[#2E6B4B] hover:bg-[#E1F0E5] disabled:opacity-45"
                      >
                        <Plus className="h-3 w-3" />
                        {isTrialMode && nodes.length >= TRIAL_LIMITS.maxNodes
                          ? `Đã đạt tối đa ${TRIAL_LIMITS.maxNodes} nút dùng thử`
                          : `Thêm nút ${NODE_META[latestProbe.suggestedFollowUpNodeType].label} liên kết`}
                      </button>
                    </div>
                  </div>
                )}

                {/* Hộp câu hỏi kiểm chứng giả định & chấm độ chính xác cho Luận điểm */}
                {onGenerateThesisQuestions && (
                  <div className="mt-4 space-y-3 border-t border-[#DCEBED] pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1C5D73]">
                          <Award className="h-3.5 w-3.5 text-[#2E6B4B]" />
                          Kiểm tra giả định
                        </div>
                      </div>
                      {(selectedNode.type === 'proposition' ||
                        selectedNode.type === 'thesis' ||
                        selectedNode.type === 'claim') && (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[#3C5860]">
                          <input
                            type="checkbox"
                            checked={autoAskThesis}
                            onChange={(e) => {
                              autoAskTouchedRef.current = true;
                              setAutoAskThesis(e.target.checked);
                            }}
                            className="h-3.5 w-3.5 rounded border-[#9CC7D4] accent-[#2E7D96]"
                          />
                          Tự hỏi khi gõ
                        </label>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={thesisQuestionsLoading || trialAiExhausted}
                      onClick={() => void handleGenerateQuestionsForNode(selectedNode)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#7FB2C2] bg-[#EDF6F8] px-3 py-2 text-xs font-semibold text-[#1C5D73] transition-colors hover:bg-[#DFEFF3] disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {thesisQuestionsLoading
                        ? 'Đang tạo câu hỏi...'
                        : trialAiExhausted
                          ? 'Hết lượt AI'
                          : (selectedNode.assumptionChecks?.length || 0) > 0
                            ? 'Thêm câu hỏi kiểm tra'
                            : 'Tạo câu hỏi kiểm tra'}
                    </button>

                    {thesisQuestionsError && (
                      <p className="text-xs text-rose-700">{thesisQuestionsError}</p>
                    )}
                    {ratingError && <p className="text-xs text-rose-700">{ratingError}</p>}

                    {(selectedNode.assumptionChecks || []).length > 0 && (
                      <div className="space-y-3">
                        {(selectedNode.assumptionChecks || []).map((check) => {
                          const draftAns = answerDrafts[check.id] ?? check.studentAnswer ?? '';
                          const isRating = ratingLoadingId === check.id;
                          return (
                            <div
                              key={check.id}
                              className="space-y-2.5 rounded-lg border border-[#B7D4DB] bg-[#F8FCFC] p-3"
                            >
                              <div className="text-[11px] font-semibold text-[#2E6B4B]">
                                Giả định đang kiểm tra · {check.pedagogicalGoal}
                              </div>
                              <p className="text-xs leading-relaxed text-[#435D64]">
                                {check.targetAssumption}
                              </p>
                              <p className="text-xs font-semibold leading-snug text-[#12262B]">
                                Câu hỏi: {check.question}
                              </p>

                              {/* Ô trả lời ngay bên dưới câu hỏi */}
                              <div className="space-y-1.5">
                                <label
                                  htmlFor={`ans-${check.id}`}
                                  className="block text-[11px] font-medium text-[#3C5860]"
                                >
                                  Câu trả lời của em:
                                </label>
                                <textarea
                                  id={`ans-${check.id}`}
                                  rows={2}
                                  readOnly={isCompleted}
                                  value={draftAns}
                                  onChange={(e) =>
                                    setAnswerDrafts((prev) => ({
                                      ...prev,
                                      [check.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Viết câu trả lời bảo vệ hoặc điều chỉnh giả định của em ngay tại đây..."
                                  className="w-full rounded-lg border border-[#A5CBD6] bg-white px-2.5 py-2 text-xs leading-relaxed text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none read-only:bg-[#F3F8F9]"
                                />
                                {onRateAssumption && !isCompleted && (
                                  <div className="flex justify-end">
                                    <button
                                      type="button"
                                      disabled={
                                        isRating || trialAiExhausted || draftAns.trim().length < 5
                                      }
                                      onClick={() => void handleRateCheckAnswer(selectedNode, check)}
                                      className="inline-flex items-center gap-1.5 rounded-md bg-[#2E7D96] px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs hover:bg-[#23657B] disabled:opacity-50"
                                    >
                                      <Award className="h-3 w-3" />
                                      {isRating
                                        ? 'Đang chấm giả định...'
                                        : check.rating
                                          ? 'Chấm lại độ chính xác'
                                          : 'Chấm độ chính xác'}
                                    </button>
                                  </div>
                                )}
                              </div>

                              {/* Kết quả chấm độ chính xác của giả định */}
                              {check.rating && (
                                <div
                                  className={`space-y-1.5 rounded-lg border p-2.5 text-xs ${
                                    check.rating.verdict === 'accurate'
                                      ? 'border-[#8FC4A3] bg-[#EFF8F2] text-[#1D3B2B]'
                                      : check.rating.verdict === 'partially_accurate'
                                        ? 'border-[#D9B67D] bg-[#FCF9F2] text-[#6E471B]'
                                        : 'border-rose-300 bg-rose-50 text-rose-900'
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                                    <span className="inline-flex items-center gap-1">
                                      {check.rating.verdict === 'accurate' ? (
                                        <CheckCircle2 className="h-3.5 w-3.5 text-[#2E6B4B]" />
                                      ) : check.rating.verdict === 'partially_accurate' ? (
                                        <AlertTriangle className="h-3.5 w-3.5 text-[#9A6324]" />
                                      ) : (
                                        <XCircle className="h-3.5 w-3.5 text-rose-700" />
                                      )}
                                      {check.rating.verdictLabel}
                                    </span>
                                    <span className="font-mono text-xs font-bold tabular-nums">
                                      {check.rating.score}/5 điểm
                                    </span>
                                  </div>
                                  <p className="leading-relaxed">{check.rating.feedback}</p>
                                  {check.rating.strengths && (
                                    <p className="text-[11px] leading-relaxed">
                                      <span className="font-semibold">Điểm hợp lý: </span>
                                      {check.rating.strengths}
                                    </p>
                                  )}
                                  {check.rating.assumptionFlaw && (
                                    <p className="text-[11px] leading-relaxed">
                                      <span className="font-semibold">Điểm cần lưu ý: </span>
                                      {check.rating.assumptionFlaw}
                                    </p>
                                  )}
                                  {check.rating.refinementHint && (
                                    <p className="text-[11px] leading-relaxed">
                                      <span className="font-semibold">Gợi ý điều chỉnh: </span>
                                      {check.rating.refinementHint}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {onRunStepMentor && (
            <div className="mt-4 rounded-xl border border-[#A5CBD6] bg-[#F7FBFA] p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#1C5D73]">
                  Trợ lý Theo bước · Kiểm tra mâu thuẫn & nguồn
                </div>
                <button
                  type="button"
                  disabled={stepMentorLoading || trialAiExhausted}
                  onClick={async () => {
                    if (!isCompleted) {
                      const ok = await persistMap(nodes, edges);
                      if (!ok) return;
                    }
                    await onRunStepMentor(project.id, 'Rà soát Bản đồ Lập luận');
                  }}
                  className="rounded-lg border border-[#7FB2C2] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1C5D73] hover:bg-[#EAF4F6] disabled:opacity-50"
                >
                  {stepMentorLoading ? 'Đang soi...' : 'Soi bản đồ ngay'}
                </button>
              </div>
              {stepAnalysis ? (
                <div className="mt-2.5 space-y-2 text-xs">
                  <div className="font-medium text-[#2E6B4B]">
                    Bước {stepAnalysis.currentStep.stepNumber}/4: {stepAnalysis.currentStep.stepLabel}
                  </div>
                  {stepAnalysis.contradictions[0] && (
                    <div className="rounded-lg border border-[#D9B67D] bg-[#FCF9F2] p-2.5 text-[#6E471B]">
                      <span className="font-semibold">Mâu thuẫn cần lưu ý: </span>
                      {stepAnalysis.contradictions[0].resolutionQuestion}
                    </div>
                  )}
                  {stepAnalysis.sourceChecks[0] && (
                    <div className="rounded-lg border border-[#8FC4A3] bg-[#EFF8F2] p-2.5 text-[#1D3B2B]">
                      <span className="font-semibold">Chất vấn nguồn: </span>
                      {stepAnalysis.sourceChecks[0].question}
                    </div>
                  )}
                  {stepAnalysis.pointDoubts[0] && (
                    <div className="rounded-lg border border-[#B7D4DB] bg-white p-2.5 text-[#172B30]">
                      <span className="font-semibold">Nghi vấn luận điểm: </span>
                      {stepAnalysis.pointDoubts[0].question}
                    </div>
                  )}
                </div>
              ) : (
                <p className="mt-2 text-xs leading-relaxed text-[#4B646B]">
                  Nhấn &ldquo;Soi bản đồ ngay&rdquo; để trợ lý đối chiếu xem các nút lập luận có tự mâu thuẫn nhau hay thiếu nguồn kiểm chứng không.
                </p>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* Hộp phóng to dễ đọc & chỉnh sửa cho học sinh */}
      <ZoomedBoxModal
        isOpen={Boolean(zoomedNode)}
        onClose={() => {
          setZoomedNodeId(null);
          setIsEditingZoomed(false);
        }}
        kicker={
          zoomedNode
            ? `${NODE_META[zoomedNode.type].label} · Đã chất vấn ${zoomedNode.aiProbedCount} lần`
            : ''
        }
        title={zoomedNode?.title || ''}
        accentTone={
          zoomedNode?.type === 'counterargument'
            ? 'amber'
            : zoomedNode?.type === 'evidence' || zoomedNode?.type === 'rebuttal'
              ? 'leaf'
              : 'sea'
        }
        headerActions={
          zoomedNode && (
            <button
              type="button"
              onClick={() => setIsEditingZoomed((v) => !v)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#9CC7D4] bg-white px-3.5 py-2 text-sm font-medium text-[#1C5D73] transition-colors hover:bg-[#EAF4F6] whitespace-nowrap"
            >
              <Edit3 className="h-4 w-4" />
              {isEditingZoomed ? 'Xem chế độ đọc' : 'Chỉnh sửa'}
            </button>
          )
        }
        footer={
          zoomedNode && (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={nodes.length <= 1}
                  onClick={() => {
                    const prevIdx = (zoomedNodeIndex - 1 + nodes.length) % nodes.length;
                    const target = nodes[prevIdx];
                    if (target) {
                      setSelectedNodeId(target.id);
                      setZoomedNodeId(target.id);
                    }
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#B7D4DB] bg-white px-3 py-2 text-sm font-medium text-[#3C5860] hover:bg-[#EAF4F6] disabled:opacity-40 whitespace-nowrap"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Hộp trước
                </button>
                <button
                  type="button"
                  disabled={nodes.length <= 1}
                  onClick={() => {
                    const nextIdx = (zoomedNodeIndex + 1) % nodes.length;
                    const target = nodes[nextIdx];
                    if (target) {
                      setSelectedNodeId(target.id);
                      setZoomedNodeId(target.id);
                    }
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#B7D4DB] bg-white px-3 py-2 text-sm font-medium text-[#3C5860] hover:bg-[#EAF4F6] disabled:opacity-40 whitespace-nowrap"
                >
                  Hộp tiếp theo
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <div className="flex items-center gap-2.5">
                {isEditingZoomed && !isCompleted && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await handleSaveSelectedDetails();
                      if (ok) setIsEditingZoomed(false);
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#2E7D96] px-4 py-2 text-sm font-semibold text-white hover:bg-[#23657B] whitespace-nowrap"
                  >
                    <Save className="h-4 w-4" />
                    Lưu chỉnh sửa
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleTriggerProbe}
                  disabled={probeLoading || trialAiExhausted}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#4A9369] px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-[#3A7B56] disabled:opacity-60 whitespace-nowrap"
                >
                  <HelpCircle className="h-4 w-4" />
                  {probeLoading
                    ? 'Đang chất vấn...'
                    : trialAiExhausted
                      ? 'Hết lượt AI dùng thử'
                      : 'Chất vấn nút bằng AI'}
                </button>
              </div>
            </>
          )
        }
      >
        {zoomedNode && (
          <div className="space-y-6">
            {isEditingZoomed ? (
              <div className="space-y-4">
                <div>
                  <label htmlFor="zoom-node-title" className="block text-sm font-semibold text-[#1C5D73]">
                    Tiêu đề Hộp Lập luận
                  </label>
                  <input
                    id="zoom-node-title"
                    type="text"
                    value={zoomedNode.title}
                    onChange={(e) => handleUpdateSelectedNode({ title: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-[#9CC7D4] bg-[#F9FCFC] px-4 py-3 text-lg font-semibold text-[#12262B] focus:border-[#2E7D96] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="zoom-node-reasoning" className="block text-sm font-semibold text-[#1C5D73]">
                    Nội dung Lập luận của Học sinh
                  </label>
                  <textarea
                    id="zoom-node-reasoning"
                    rows={4}
                    value={zoomedNode.reasoning}
                    onChange={(e) => handleUpdateSelectedNode({ reasoning: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-[#9CC7D4] bg-[#F9FCFC] px-4 py-3 text-base leading-relaxed text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="zoom-node-warrant" className="block text-sm font-semibold text-[#2E6B4B]">
                    Cầu nối Logic / Giả định nền tảng
                  </label>
                  <textarea
                    id="zoom-node-warrant"
                    rows={3}
                    value={warrantResponse}
                    onChange={(e) => {
                      setWarrantResponse(e.target.value);
                      handleUpdateSelectedNode({ warrantNote: e.target.value });
                    }}
                    placeholder="Vì sao dẫn chứng hoặc luận cứ này thực sự chứng minh cho luận điểm chính?"
                    className="mt-1.5 w-full rounded-xl border border-[#A3CEB2] bg-[#F9FCFC] px-4 py-3 text-base leading-relaxed text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#4A9369] focus:outline-none"
                  />
                </div>
              </div>
            ) : (
              <>
                <div>
                  <div className="text-xs font-semibold text-[#4B7E8E]">
                    Nội dung lập luận
                  </div>
                  <p className="mt-2 text-lg leading-[1.75] text-[#172B30] sm:text-[19px]">
                    {zoomedNode.reasoning}
                  </p>
                </div>

                <div className="rounded-xl border border-[#B7D4DB] bg-[#F5FAFA] p-5">
                  <div className="text-xs font-semibold text-[#2E6B4B]">
                    Cầu nối Logic / Giả định nền tảng
                  </div>
                  <p className="mt-2 text-base leading-relaxed text-[#243B41]">
                    {warrantResponse.trim()
                      ? warrantResponse
                      : 'Chưa có ghi chú cầu nối logic. Nhấn "Chỉnh sửa" để giải thích vì sao ý này củng cố cho luận điểm chính.'}
                  </p>
                </div>
              </>
            )}

            {zoomedNodeConnections.length > 0 && (
              <div>
                <div className="text-xs font-semibold text-[#4B646B]">
                  Liên kết trực tiếp trên bản đồ ({zoomedNodeConnections.length})
                </div>
                <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {zoomedNodeConnections.map((conn) => (
                    <button
                      key={conn.edgeId}
                      type="button"
                      onClick={() => {
                        setSelectedNodeId(conn.otherNode.id);
                        setZoomedNodeId(conn.otherNode.id);
                      }}
                      className="flex flex-col items-start rounded-xl border border-[#B7D4DB] bg-white p-3.5 text-left transition-colors hover:border-[#2E7D96] hover:bg-[#F3FAFB]"
                    >
                      <span className="text-xs font-semibold text-[#2E7D96]">
                        {conn.direction} · {conn.relation} ({NODE_META[conn.otherNode.type].label})
                      </span>
                      <span className="mt-1 text-base font-semibold text-[#12262B]">
                        {conn.otherNode.title}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {probeError && <p className="text-sm font-medium text-rose-700">{probeError}</p>}

            {latestProbe && (
              <div className="space-y-3 rounded-xl border border-[#8FC4A3] bg-[#EFF8F2] p-5">
                <div className="text-sm font-semibold text-[#2E6B4B]">
                  Câu hỏi Socrates · {latestProbe.pedagogicalGoal}
                </div>
                <p className="text-sm leading-relaxed text-[#435D64]">
                  {latestProbe.diagnosticSummary}
                </p>
                <p className="text-lg font-semibold leading-snug text-[#12262B]">
                  {latestProbe.probeQuestion}
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    disabled={isTrialMode && nodes.length >= TRIAL_LIMITS.maxNodes}
                    onClick={() => {
                      handleAddNode(latestProbe.suggestedFollowUpNodeType, zoomedNode.id);
                      setZoomedNodeId(null);
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#82B896] bg-white px-4 py-2 text-sm font-semibold text-[#2E6B4B] hover:bg-[#E1F0E5] disabled:opacity-45"
                  >
                    <Plus className="h-4 w-4" />
                    {isTrialMode && nodes.length >= TRIAL_LIMITS.maxNodes
                      ? `Đã đạt tối đa ${TRIAL_LIMITS.maxNodes} nút dùng thử`
                      : `Thêm nút ${NODE_META[latestProbe.suggestedFollowUpNodeType].label} liên kết`}
                    </button>
                  </div>
                </div>
              )}

            {/* Phiên bản phóng to của Kiểm chứng Giả định Luận điểm & Ô trả lời chấm điểm */}
            {onGenerateThesisQuestions && (
              <div className="space-y-4 rounded-xl border border-[#A5CBD6] bg-[#F7FBFA] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-[#1C5D73]">
                      <Award className="h-4 w-4 text-[#2E6B4B]" />
                      Câu hỏi Kiểm chứng Luận điểm & Chấm độ chính xác Giả định
                    </div>
                    <p className="mt-0.5 text-xs text-[#4B646B]">
                      Trả lời ngay bên dưới từng câu hỏi để biết giả định trong luận điểm của em chính xác đến đâu.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={thesisQuestionsLoading || trialAiExhausted}
                    onClick={() => void handleGenerateQuestionsForNode(zoomedNode)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#7FB2C2] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C5D73] hover:bg-[#EAF4F6] disabled:opacity-50 whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {thesisQuestionsLoading
                      ? 'Đang tạo câu hỏi...'
                      : 'Đặt câu hỏi kiểm chứng Luận điểm'}
                  </button>
                </div>

                {thesisQuestionsError && (
                  <p className="text-xs font-medium text-rose-700">{thesisQuestionsError}</p>
                )}
                {ratingError && <p className="text-xs font-medium text-rose-700">{ratingError}</p>}

                {(zoomedNode.assumptionChecks || []).length === 0 ? (
                  <p className="text-sm text-[#4B646B]">
                    Chưa có câu hỏi kiểm chứng nào cho nút này. Hãy nhấn &ldquo;Đặt câu hỏi kiểm chứng Luận điểm&rdquo; hoặc bắt đầu viết/chỉnh sửa nội dung Luận điểm để hệ thống đặt câu hỏi.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {(zoomedNode.assumptionChecks || []).map((check) => {
                      const draftAns = answerDrafts[check.id] ?? check.studentAnswer ?? '';
                      const isRating = ratingLoadingId === check.id;
                      return (
                        <div
                          key={check.id}
                          className="space-y-3 rounded-xl border border-[#B7D4DB] bg-white p-4"
                        >
                          <div className="text-xs font-semibold text-[#2E6B4B]">
                            Giả định đang kiểm tra · {check.pedagogicalGoal}
                          </div>
                          <p className="text-sm leading-relaxed text-[#435D64]">
                            {check.targetAssumption}
                          </p>
                          <p className="text-base font-semibold leading-snug text-[#12262B]">
                            {check.question}
                          </p>
                          <div className="space-y-2">
                            <label
                              htmlFor={`zoom-ans-${check.id}`}
                              className="block text-xs font-semibold text-[#3C5860]"
                            >
                              Câu trả lời của em:
                            </label>
                            <textarea
                              id={`zoom-ans-${check.id}`}
                              rows={3}
                              readOnly={isCompleted}
                              value={draftAns}
                              onChange={(e) =>
                                setAnswerDrafts((prev) => ({
                                  ...prev,
                                  [check.id]: e.target.value,
                                }))
                              }
                              placeholder="Viết câu trả lời bảo vệ hoặc điều chỉnh giả định của em..."
                              className="w-full rounded-xl border border-[#9CC7D4] bg-[#F9FCFC] p-3 text-sm leading-relaxed text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
                            />
                            {onRateAssumption && !isCompleted && (
                              <div className="flex justify-end">
                                <button
                                  type="button"
                                  disabled={
                                    isRating || trialAiExhausted || draftAns.trim().length < 5
                                  }
                                  onClick={() => void handleRateCheckAnswer(zoomedNode, check)}
                                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#2E7D96] px-4 py-2 text-xs font-semibold text-white hover:bg-[#23657B] disabled:opacity-50"
                                >
                                  <Award className="h-3.5 w-3.5" />
                                  {isRating
                                    ? 'Đang chấm độ chính xác...'
                                    : check.rating
                                      ? 'Chấm lại độ chính xác'
                                      : 'Chấm độ chính xác của giả định'}
                                </button>
                              </div>
                            )}
                          </div>

                          {check.rating && (
                            <div
                              className={`space-y-2 rounded-xl border p-3.5 text-sm ${
                                check.rating.verdict === 'accurate'
                                  ? 'border-[#8FC4A3] bg-[#EFF8F2] text-[#1D3B2B]'
                                  : check.rating.verdict === 'partially_accurate'
                                    ? 'border-[#D9B67D] bg-[#FCF9F2] text-[#6E471B]'
                                    : 'border-rose-300 bg-rose-50 text-rose-900'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                                <span className="inline-flex items-center gap-1.5">
                                  {check.rating.verdict === 'accurate' ? (
                                    <CheckCircle2 className="h-4 w-4 text-[#2E6B4B]" />
                                  ) : check.rating.verdict === 'partially_accurate' ? (
                                    <AlertTriangle className="h-4 w-4 text-[#9A6324]" />
                                  ) : (
                                    <XCircle className="h-4 w-4 text-rose-700" />
                                  )}
                                  {check.rating.verdictLabel}
                                </span>
                                <span className="font-mono text-sm font-bold tabular-nums">
                                  {check.rating.score}/5 điểm
                                </span>
                              </div>
                              <p className="leading-relaxed">{check.rating.feedback}</p>
                              {check.rating.strengths && (
                                <p className="text-xs leading-relaxed">
                                  <span className="font-semibold">Điểm hợp lý: </span>
                                  {check.rating.strengths}
                                </p>
                              )}
                              {check.rating.assumptionFlaw && (
                                <p className="text-xs leading-relaxed">
                                  <span className="font-semibold">Lỗ hổng giả định / Ngoại lệ: </span>
                                  {check.rating.assumptionFlaw}
                                </p>
                              )}
                              {check.rating.refinementHint && (
                                <p className="text-xs leading-relaxed">
                                  <span className="font-semibold">Gợi ý điều chỉnh Luận điểm: </span>
                                  {check.rating.refinementHint}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </ZoomedBoxModal>
        </>
      )}
    </div>
  );
};
