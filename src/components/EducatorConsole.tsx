import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Copy,
  GitBranch,
  LayoutGrid,
  Maximize2,
  MessageSquarePlus,
  Plus,
  Scale,
  Search,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  UserMinus,
  Users,
} from 'lucide-react';
import {
  STANCE_GROUPS,
  type ArgumentNode,
  type ClassEnrollment,
  type ClassGroup,
  type EdgeRelation,
  type EssayProject,
  type NodeType,
  type ProjectStatus,
  type RubricEvaluation,
  type StanceCheckResult,
  type StanceGroup,
} from '../types.ts';
import { auth } from '../firebase.ts';
import { getOrCreateClientDeviceId } from '../services/securityService.ts';
import { RoleTitleBadge } from './RoleTitleBadge.tsx';
import { ZoomedBoxModal } from './ZoomedBoxModal.tsx';

interface EducatorConsoleProps {
  projects: EssayProject[];
  classGroups?: ClassGroup[];
  enrollments?: ClassEnrollment[];
  currentUserUid?: string;
  isAdmin?: boolean;
  currentEducatorName?: string;
  onCreateClassGroup?: (payload: {
    name: string;
    description?: string;
    customCode?: string;
  }) => Promise<ClassGroup>;
  onDeleteClassGroup?: (classId: string) => Promise<void>;
  onRemoveClassMember?: (enrollmentId: string) => Promise<void>;
  onAddComment: (
    projectId: string,
    payload: {
      authorName: string;
      targetType: 'general' | 'node' | 'paragraph';
      targetId?: string;
      comment: string;
    }
  ) => Promise<void>;
  onResolveComment: (projectId: string, commentId: string, status: 'open' | 'resolved') => Promise<void>;
  onSubmitRubric: (projectId: string, rubric: Omit<RubricEvaluation, 'evaluatedAt'>) => Promise<void>;
}

const STATUS_LABELS: Record<ProjectStatus, string> = {
  in_progress: 'Đang viết',
  needs_counterargument: 'Thiếu phản biện',
  ready_for_review: 'Chờ giáo viên chấm',
  completed: 'Đã chấm hoàn tất',
};

const NODE_TYPE_VI: Record<NodeType, string> = {
  proposition: 'Luận đề',
  thesis: 'Luận điểm chính',
  claim: 'Luận cứ',
  evidence: 'Dẫn chứng',
  counterargument: 'Phản biện',
  rebuttal: 'Bác bỏ',
};

const NODE_STYLE_MAP: Record<NodeType, { border: string; bg: string; label: string }> = {
  proposition: {
    border: 'border-[#2E7D96]',
    bg: 'bg-[#E6F4F8]',
    label: 'text-[#155064]',
  },
  thesis: {
    border: 'border-[#3E8BA4]',
    bg: 'bg-[#EEF8FA]',
    label: 'text-[#1C5D73]',
  },
  claim: {
    border: 'border-[#8CBEC9]',
    bg: 'bg-[#F6FBFB]',
    label: 'text-[#24667B]',
  },
  evidence: {
    border: 'border-[#7EB894]',
    bg: 'bg-[#EFF8F2]',
    label: 'text-[#2E6B4B]',
  },
  counterargument: {
    border: 'border-[#D9B174]',
    bg: 'bg-[#FCF8F0]',
    label: 'text-[#9A6324]',
  },
  rebuttal: {
    border: 'border-[#5CA37A]',
    bg: 'bg-[#E9F6EE]',
    label: 'text-[#235D3E]',
  },
};

const EDGE_RELATION_VI: Record<EdgeRelation, { label: string; color: string }> = {
  supports: { label: 'củng cố', color: '#2E7D96' },
  evidences: { label: 'chứng minh', color: '#3B8258' },
  challenges: { label: 'thách thức', color: '#B47427' },
  rebuts: { label: 'phản bác', color: '#2E6B4B' },
};

const RUBRIC_CRITERIA: Array<{
  key: 'thesisClarity' | 'causalReasoning' | 'evidenceIntegration' | 'counterargumentDepth';
  label: string;
  descriptor: string;
}> = [
  {
    key: 'thesisClarity',
    label: 'Tính rõ ràng & sắc bén của Luận điểm chính',
    descriptor: 'Xác lập quan điểm xã hội có điều kiện rõ ràng thay vì nhận định chung chung.',
  },
  {
    key: 'causalReasoning',
    label: 'Lập luận nhân quả & Cầu nối logic',
    descriptor: 'Giải thích mạch lạc vì sao dẫn chứng thực tiễn chứng minh được cho luận cứ.',
  },
  {
    key: 'evidenceIntegration',
    label: 'Tích hợp Dẫn chứng thực tiễn',
    descriptor: 'Sử dụng số liệu, sự kiện xã hội hoặc trường hợp nghiên cứu có thể kiểm chứng.',
  },
  {
    key: 'counterargumentDepth',
    label: 'Chiều sâu Phản biện & Bác bỏ',
    descriptor: 'Đối thoại công tâm với góc nhìn trái chiều và đưa ra giải pháp tổng hợp hợp lý.',
  },
];

const NODE_CARD_WIDTH = 220;
const NODE_CARD_HEIGHT = 96;

function renderStanceBadge(stance?: StanceGroup, compact = false) {
  if (!stance) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">
        Chưa chọn quan điểm
      </span>
    );
  }
  const meta = STANCE_GROUPS[stance];
  const Icon = stance === 'agree' ? ThumbsUp : stance === 'disagree' ? ThumbsDown : Scale;
  const colorClass =
    stance === 'agree'
      ? 'border-[#8FC4A3] bg-[#E8F6EE] text-[#1F5E3B]'
      : stance === 'disagree'
        ? 'border-rose-300 bg-rose-50 text-rose-800'
        : 'border-[#8FC1CF] bg-[#E6F3F7] text-[#1C5D73]';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${colorClass}`}
    >
      <Icon className="h-3 w-3 shrink-0" />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
}

export const EducatorConsole: React.FC<EducatorConsoleProps> = ({
  projects,
  classGroups = [],
  enrollments = [],
  currentUserUid = '',
  isAdmin = false,
  currentEducatorName = 'Giáo viên IdeaFlow',
  onCreateClassGroup,
  onDeleteClassGroup,
  onRemoveClassMember,
  onAddComment,
  onResolveComment,
  onSubmitRubric,
}) => {
  const [filterStatus, setFilterStatus] = useState<'all' | 'ready_for_review' | 'completed'>('all');
  const [filterClassId, setFilterClassId] = useState<string>('all');
  const [filterStance, setFilterStance] = useState<'all' | StanceGroup>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(projects[0]?.id || '');
  const [mapViewMode, setMapViewMode] = useState<'mindmap' | 'cards'>('mindmap');

  // Quản lý Nhóm Lớp Nộp Bài (Chỉ nhận bài của học sinh — không chat)
  const [classPanelOpen, setClassPanelOpen] = useState(classGroups.length === 0);
  const [createClassOpen, setCreateClassOpen] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newClassDesc, setNewClassDesc] = useState('');
  const [newClassCode, setNewClassCode] = useState('');
  const [creatingClass, setCreatingClass] = useState(false);
  const [classError, setClassError] = useState<string | null>(null);
  const [classNotice, setClassNotice] = useState<string | null>(null);
  const [copiedClassId, setCopiedClassId] = useState<string | null>(null);
  const [expandedRosterClassId, setExpandedRosterClassId] = useState<string | null>(null);
  const [confirmDeleteClassId, setConfirmDeleteClassId] = useState<string | null>(null);
  const [deletingClassId, setDeletingClassId] = useState<string | null>(null);
  const [removingEnrollmentId, setRemovingEnrollmentId] = useState<string | null>(null);

  const [commentTarget, setCommentTarget] = useState<'general' | 'paragraph' | 'node'>('general');
  const [commentTargetId, setCommentTargetId] = useState<string>('0');
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const [preReviewLoading, setPreReviewLoading] = useState(false);
  const [preReviewBrief, setPreReviewBrief] = useState<string | null>(null);
  const [preReviewStanceCheck, setPreReviewStanceCheck] = useState<StanceCheckResult | null>(null);
  const [preReviewError, setPreReviewError] = useState<string | null>(null);
  const [zoomedNode, setZoomedNode] = useState<ArgumentNode | null>(null);

  const enrollmentsByClass = useMemo(() => {
    const map: Record<string, ClassEnrollment[]> = {};
    for (const item of enrollments) {
      if (!map[item.classId]) map[item.classId] = [];
      map[item.classId].push(item);
    }
    return map;
  }, [enrollments]);

  const submissionCountByClass = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of projects) {
      if (p.classGroupId) {
        map[p.classGroupId] = (map[p.classGroupId] || 0) + 1;
      }
    }
    return map;
  }, [projects]);

  const handleCreateClassSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateClassGroup) return;
    if (!newClassName.trim()) {
      setClassError('Vui lòng nhập tên Nhóm Lớp học.');
      return;
    }
    setCreatingClass(true);
    setClassError(null);
    setClassNotice(null);
    try {
      const created = await onCreateClassGroup({
        name: newClassName.trim(),
        description: newClassDesc.trim() || undefined,
        customCode: newClassCode.trim() || undefined,
      });
      setNewClassName('');
      setNewClassDesc('');
      setNewClassCode('');
      setCreateClassOpen(false);
      setClassNotice(
        `Đã tạo Nhóm Lớp "${created.name}" với mã tham gia ${created.joinCode}. Hãy gửi mã này cho học sinh của lớp để các em nộp bài.`
      );
    } catch (err) {
      setClassError(err instanceof Error ? err.message : 'Không thể tạo Nhóm Lớp lúc này.');
    } finally {
      setCreatingClass(false);
    }
  };

  const handleCopyJoinCode = (code: string) => {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      void navigator.clipboard.writeText(code).catch(() => {});
    }
    setCopiedClassId(code);
    setTimeout(() => {
      setCopiedClassId((curr) => (curr === code ? null : curr));
    }, 2000);
  };

  const handleDeleteClass = async (classId: string) => {
    if (!onDeleteClassGroup) return;
    setDeletingClassId(classId);
    setClassError(null);
    setClassNotice(null);
    try {
      await onDeleteClassGroup(classId);
      setConfirmDeleteClassId(null);
      if (filterClassId === classId) {
        setFilterClassId('all');
      }
      setClassNotice(`Đã xóa Nhóm Lớp ${classId}.`);
    } catch (err) {
      setClassError(err instanceof Error ? err.message : 'Không thể xóa Nhóm Lớp lúc này.');
    } finally {
      setDeletingClassId(null);
    }
  };

  const handleRemoveMember = async (enrollment: ClassEnrollment) => {
    if (!onRemoveClassMember) return;
    setRemovingEnrollmentId(enrollment.id);
    setClassError(null);
    try {
      await onRemoveClassMember(enrollment.id);
    } catch (err) {
      setClassError(err instanceof Error ? err.message : 'Không thể xóa học sinh khỏi lớp.');
    } finally {
      setRemovingEnrollmentId(null);
    }
  };

  const awaitingCount = useMemo(
    () => projects.filter((p) => p.status === 'ready_for_review').length,
    [projects]
  );
  const completedCount = useMemo(
    () => projects.filter((p) => p.status === 'completed').length,
    [projects]
  );

  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      const matchesStatus = filterStatus === 'all' || p.status === filterStatus;
      const matchesClass = filterClassId === 'all' || p.classGroupId === filterClassId;
      const matchesStance = filterStance === 'all' || p.stanceGroup === filterStance;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        p.studentName.toLowerCase().includes(q) ||
        p.topicTitle.toLowerCase().includes(q) ||
        p.topicCategory.toLowerCase().includes(q) ||
        (p.classGroupName || '').toLowerCase().includes(q) ||
        (p.classGroupId || '').toLowerCase().includes(q);
      return matchesStatus && matchesClass && matchesStance && matchesSearch;
    });
  }, [projects, filterStatus, filterClassId, filterStance, searchQuery]);

  const selectedProject = useMemo(
    () =>
      filteredProjects.find((p) => p.id === selectedId) ||
      filteredProjects[0] ||
      projects.find((p) => p.id === selectedId) ||
      projects[0] ||
      null,
    [projects, selectedId, filteredProjects]
  );

  const [rubricScores, setRubricScores] = useState({
    thesisClarity: selectedProject?.rubric?.thesisClarity ?? 3,
    causalReasoning: selectedProject?.rubric?.causalReasoning ?? 3,
    evidenceIntegration: selectedProject?.rubric?.evidenceIntegration ?? 3,
    counterargumentDepth: selectedProject?.rubric?.counterargumentDepth ?? 3,
  });
  const [summaryNote, setSummaryNote] = useState(selectedProject?.rubric?.summaryNote ?? '');
  const [savingRubric, setSavingRubric] = useState(false);
  const [rubricSavedNotice, setRubricSavedNotice] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedProject) return;
    setRubricScores({
      thesisClarity: selectedProject.rubric?.thesisClarity ?? 3,
      causalReasoning: selectedProject.rubric?.causalReasoning ?? 3,
      evidenceIntegration: selectedProject.rubric?.evidenceIntegration ?? 3,
      counterargumentDepth: selectedProject.rubric?.counterargumentDepth ?? 3,
    });
    setSummaryNote(selectedProject.rubric?.summaryNote ?? '');
  }, [selectedProject?.id]);

  // Tính toán toạ độ chuẩn hoá cho Bản đồ Lập luận read-only
  const mindmapLayout = useMemo(() => {
    const nodes = selectedProject?.nodes ?? [];
    if (nodes.length === 0) {
      return { width: 760, height: 320, positionedNodes: [] as Array<ArgumentNode & { vx: number; vy: number }> };
    }
    const minX = Math.min(...nodes.map((n) => n.x));
    const minY = Math.min(...nodes.map((n) => n.y));
    const padX = 28;
    const padY = 28;
    const offsetX = minX < padX ? padX - minX : 0;
    const offsetY = minY < padY ? padY - minY : 0;

    const positionedNodes = nodes.map((n) => ({
      ...n,
      vx: Math.round(n.x + offsetX),
      vy: Math.round(n.y + offsetY),
    }));

    const maxX = Math.max(...positionedNodes.map((n) => n.vx + NODE_CARD_WIDTH));
    const maxY = Math.max(...positionedNodes.map((n) => n.vy + NODE_CARD_HEIGHT));

    return {
      width: Math.max(760, maxX + padX),
      height: Math.max(360, maxY + padY),
      positionedNodes,
    };
  }, [selectedProject?.nodes]);

  const positionedNodeMap = useMemo(() => {
    const map = new Map<string, ArgumentNode & { vx: number; vy: number }>();
    for (const n of mindmapLayout.positionedNodes) {
      map.set(n.id, n);
    }
    return map;
  }, [mindmapLayout.positionedNodes]);

  const handleSelectStudent = (proj: EssayProject) => {
    setSelectedId(proj.id);
    setRubricScores({
      thesisClarity: proj.rubric?.thesisClarity ?? 3,
      causalReasoning: proj.rubric?.causalReasoning ?? 3,
      evidenceIntegration: proj.rubric?.evidenceIntegration ?? 3,
      counterargumentDepth: proj.rubric?.counterargumentDepth ?? 3,
    });
    setSummaryNote(proj.rubric?.summaryNote ?? '');
    setPreReviewBrief(null);
    setPreReviewStanceCheck(null);
    setPreReviewError(null);
    setActionError(null);
    setRubricSavedNotice(false);
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject || !commentText.trim()) return;
    setPostingComment(true);
    setActionError(null);
    try {
      await onAddComment(selectedProject.id, {
        authorName: currentEducatorName,
        targetType: commentTarget,
        targetId: commentTarget === 'general' ? undefined : commentTargetId,
        comment: commentText.trim(),
      });
      setCommentText('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể gửi nhận xét lúc này.');
    } finally {
      setPostingComment(false);
    }
  };

  const handleGeneratePreReview = async () => {
    if (!selectedProject) return;
    setPreReviewLoading(true);
    setPreReviewError(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      const deviceId = await getOrCreateClientDeviceId();
      const res = await fetch('/api/ai/evaluate-draft', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-device-id': deviceId,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          topicPrompt: selectedProject.topicPrompt,
          nodes: selectedProject.nodes,
          draftText: selectedProject.draftText,
          revisionCount: selectedProject.independentRevisionCount,
          socraticCount: selectedProject.socraticHistory.length,
          stanceGroup: selectedProject.stanceGroup,
        }),
      });
      const data = (await res.json()) as {
        evaluation?: {
          suggestedRubric: typeof rubricScores;
          educatorBrief: string;
          stanceCheck?: StanceCheckResult;
        };
        error?: string;
      };
      if (!res.ok || !data.evaluation) {
        throw new Error(data.error || 'Không thể tạo tóm tắt đánh giá sơ bộ.');
      }
      setPreReviewBrief(data.evaluation.educatorBrief);
      setPreReviewStanceCheck(data.evaluation.stanceCheck ?? null);
      setRubricScores(data.evaluation.suggestedRubric);
    } catch (err) {
      setPreReviewError(err instanceof Error ? err.message : 'Không thể tạo tóm tắt sơ bộ.');
    } finally {
      setPreReviewLoading(false);
    }
  };

  const handleSaveRubric = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject) return;
    setSavingRubric(true);
    setRubricSavedNotice(false);
    setActionError(null);
    try {
      await onSubmitRubric(selectedProject.id, {
        ...rubricScores,
        evaluatorName: currentEducatorName,
        summaryNote:
          summaryNote.trim() || 'Đã đánh giá theo bộ tiêu chí nghị luận xã hội IdeaFlow.',
      });
      setRubricSavedNotice(true);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể lưu điểm Rubric lúc này.');
    } finally {
      setSavingRubric(false);
    }
  };

  const paragraphs = useMemo(
    () =>
      (selectedProject?.draftText || '')
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean),
    [selectedProject?.draftText]
  );

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-6">
      {/* Tiêu đề & Bộ lọc */}
      <div className="mb-6 flex flex-col gap-4 border-b border-[#B7D4DB] pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-[#4B646B]">
            <span className="font-semibold text-[#12262B]">{currentEducatorName}</span>
            <RoleTitleBadge role={isAdmin ? 'admin' : 'teacher'} />
          </div>
          <h1 className="font-display text-2xl font-semibold text-[#12262B]">
            Phản hồi &amp; Chấm bài Học sinh
          </h1>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-[#435D64]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#2E6B4B]" />
            <span>
              {isAdmin
                ? 'Chỉ hiển thị bài viết và Bản đồ học sinh đã nộp. Bài nháp luôn riêng tư.'
                : 'Chỉ hiển thị bài học sinh đã nộp vào Nhóm Lớp của thầy/cô.'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {classGroups.length > 0 && (
            <select
              aria-label="Lọc theo Nhóm Lớp"
              value={filterClassId}
              onChange={(e) => setFilterClassId(e.target.value)}
              className="rounded-lg border border-[#A5CBD6] bg-white px-3 py-1.5 text-xs font-medium text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
            >
              <option value="all">Tất cả Nhóm Lớp ({projects.length})</option>
              {classGroups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name} ({submissionCountByClass[group.id] || 0})
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Lọc theo Nhóm Quan Điểm"
            value={filterStance}
            onChange={(e) => setFilterStance(e.target.value as 'all' | StanceGroup)}
            className="rounded-lg border border-[#A5CBD6] bg-white px-3 py-1.5 text-xs font-medium text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
          >
            <option value="all">Tất cả quan điểm</option>
            <option value="agree">Nhóm Đồng tình</option>
            <option value="disagree">Nhóm Phản đối</option>
            <option value="neutral">Nhóm Trung lập</option>
          </select>

          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#4B7E8E]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm học sinh, lớp hoặc đề tài..."
              className="rounded-lg border border-[#A5CBD6] bg-white py-1.5 pr-3 pl-9 text-sm text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-[#B7D4DB] bg-[#E3F0F2] p-1">
            {(
              [
                { id: 'all', label: `Tất cả bài nộp (${projects.length})` },
                { id: 'ready_for_review', label: `Chờ chấm (${awaitingCount})` },
                { id: 'completed', label: `Đã chấm (${completedCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterStatus(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  filterStatus === tab.id
                    ? 'bg-[#2E7D96] text-white font-semibold shadow-xs'
                    : 'text-[#3C5860] hover:text-[#172B30]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Khu vực Quản lý Nhóm Lớp Nộp Bài */}
      {onCreateClassGroup && (
        <section className="mb-5 rounded-xl border border-[#B7D4DB] bg-white px-4 py-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EDF6F8] text-[#1C5D73]">
                <Users className="h-3.5 w-3.5" />
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                <h2 className="font-display font-semibold text-[#12262B]">
                  Nhóm Lớp ({classGroups.length} lớp · {enrollments.length} HS)
                </h2>
                <span className="text-[#4B646B]">
                  Tạo mã lớp để học sinh nộp bài riêng cho thầy/cô
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setClassPanelOpen(true);
                  setCreateClassOpen((v) => !v);
                  setClassError(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E7D96] px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#23657B] whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                {createClassOpen ? 'Đóng' : 'Tạo lớp mới'}
              </button>
              <button
                type="button"
                onClick={() => setClassPanelOpen((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#B7D4DB] bg-[#F7FBFA] px-2.5 py-1.5 text-xs font-medium text-[#3C5860] hover:bg-[#EAF4F6] hover:text-[#1C5D73] whitespace-nowrap"
                aria-label={classPanelOpen ? 'Thu gọn danh sách Nhóm Lớp' : 'Mở danh sách Nhóm Lớp'}
              >
                <span>{classPanelOpen ? 'Thu gọn' : 'Quản lý lớp'}</span>
                {classPanelOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {classPanelOpen && (
            <div className="mt-3.5 space-y-3.5 border-t border-[#DCEBED] pt-3.5">
                {classError && (
                  <div className="rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800">
                    {classError}
                  </div>
                )}
                {classNotice && (
                  <div className="rounded-lg border border-[#8FC4A3] bg-[#EFF8F2] px-3.5 py-2 text-xs font-medium text-[#2E6B4B]">
                    {classNotice}
                  </div>
                )}

                {createClassOpen && (
                  <form
                    onSubmit={(e) => void handleCreateClassSubmit(e)}
                    className="rounded-xl border border-[#A5CBD6] bg-[#F7FBFA] p-4 space-y-3"
                  >
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                      <div>
                        <label
                          htmlFor="new-class-name"
                          className="block text-xs font-semibold text-[#172B30]"
                        >
                          Tên Nhóm Lớp *
                        </label>
                        <input
                          id="new-class-name"
                          type="text"
                          required
                          maxLength={100}
                          value={newClassName}
                          onChange={(e) => setNewClassName(e.target.value)}
                          placeholder="VD: Ngữ văn 11A1 — Học kỳ II"
                          className="mt-1 w-full rounded-lg border border-[#A5CBD6] bg-white px-3 py-2 text-xs text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="new-class-desc"
                          className="block text-xs font-semibold text-[#172B30]"
                        >
                          Mô tả ngắn (tuỳ chọn)
                        </label>
                        <input
                          id="new-class-desc"
                          type="text"
                          maxLength={240}
                          value={newClassDesc}
                          onChange={(e) => setNewClassDesc(e.target.value)}
                          placeholder="VD: Nộp bài nghị luận xã hội hàng tuần"
                          className="mt-1 w-full rounded-lg border border-[#A5CBD6] bg-white px-3 py-2 text-xs text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="new-class-code"
                          className="block text-xs font-semibold text-[#172B30]"
                        >
                          Mã tham gia (để trống sẽ tự tạo)
                        </label>
                        <input
                          id="new-class-code"
                          type="text"
                          maxLength={32}
                          value={newClassCode}
                          onChange={(e) => setNewClassCode(e.target.value.toUpperCase())}
                          placeholder="VD: VAN11A1 (hoặc tự tạo CLS-...)"
                          className="mt-1 w-full rounded-lg border border-[#A5CBD6] bg-white px-3 py-2 font-mono text-xs text-[#172B30] placeholder:font-sans placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setCreateClassOpen(false)}
                        className="rounded-lg border border-[#B7D4DB] bg-white px-3 py-1.5 text-xs font-medium text-[#3C5860] hover:bg-[#EAF4F6]"
                      >
                        Huỷ
                      </button>
                      <button
                        type="submit"
                        disabled={creatingClass || !newClassName.trim()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E7D96] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#23657B] disabled:opacity-50"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {creatingClass ? 'Đang tạo...' : 'Xác nhận Tạo Nhóm Lớp'}
                      </button>
                    </div>
                  </form>
                )}

                {classGroups.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[#B7D4DB] bg-[#F7FBFA] px-4 py-5 text-center text-xs text-[#4B646B]">
                    Thầy/cô chưa có Nhóm Lớp nào. Hãy nhấn <strong>&ldquo;Tạo Nhóm Lớp Mới&rdquo;</strong> để sinh mã lớp và gửi cho học sinh tham gia nộp bài.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {classGroups.map((group) => {
                      const members = enrollmentsByClass[group.id] || [];
                      const subCount = submissionCountByClass[group.id] || 0;
                      const isExpanded = expandedRosterClassId === group.id;
                      const isFiltered = filterClassId === group.id;
                      const canManage = isAdmin || group.teacherId === currentUserUid;
                      return (
                        <div
                          key={group.id}
                          className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                            isFiltered
                              ? 'border-[#2E7D96] bg-[#EDF6F8]'
                              : 'border-[#CFE1E5] bg-[#FAFDFD]'
                          }`}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="truncate text-sm font-semibold text-[#12262B]">
                                  {group.name}
                                </div>
                                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#4B646B]">
                                  <span className="font-medium text-[#1C5D73]">{group.teacherName}</span>
                                  <RoleTitleBadge
                                    role={group.teacherId === currentUserUid && isAdmin ? 'admin' : 'teacher'}
                                  />
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleCopyJoinCode(group.joinCode)}
                                title="Sao chép Mã Nhóm Lớp để gửi cho học sinh"
                                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#8FC1CF] bg-white px-2 py-1 font-mono text-[11px] font-bold text-[#1C5D73] hover:bg-[#E7F3F6]"
                              >
                                {copiedClassId === group.joinCode ? (
                                  <>
                                    <Check className="h-3 w-3 text-[#2E6B4B]" />
                                    <span className="text-[#2E6B4B]">Đã chép</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    <span>{group.joinCode}</span>
                                  </>
                                )}
                              </button>
                            </div>

                            {group.description && (
                              <p className="mt-1.5 text-xs leading-relaxed text-[#435D64]">
                                {group.description}
                              </p>
                            )}

                            <div className="mt-2.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#4B646B] tabular-nums">
                              <span>{members.length} học sinh</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-[#2E6B4B]">{subCount} bài đã nộp</span>
                            </div>
                          </div>

                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#DCEBED] pt-2.5">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setFilterClassId((curr) => (curr === group.id ? 'all' : group.id))
                                }
                                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                                  isFiltered
                                    ? 'bg-[#2E7D96] text-white'
                                    : 'border border-[#A5CBD6] bg-white text-[#1C5D73] hover:bg-[#EAF4F6]'
                                }`}
                              >
                                {isFiltered ? 'Đang lọc lớp này' : 'Lọc bài nộp'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedRosterClassId((curr) =>
                                    curr === group.id ? null : group.id
                                  )
                                }
                                className="rounded-md border border-[#CFE1E5] bg-white px-2 py-1 text-[11px] font-medium text-[#3C5860] hover:bg-[#EAF4F6]"
                              >
                                {isExpanded ? 'Ẩn HS' : `Học sinh (${members.length})`}
                              </button>
                            </div>

                            {canManage && onDeleteClassGroup && (
                              confirmDeleteClassId === group.id ? (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={deletingClassId === group.id}
                                    onClick={() => void handleDeleteClass(group.id)}
                                    className="rounded bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                                  >
                                    {deletingClassId === group.id ? 'Đang xóa...' : 'Xác nhận xóa'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteClassId(null)}
                                    className="rounded border border-[#B7D4DB] bg-white px-2 py-1 text-[11px] text-[#3C5860]"
                                  >
                                    Huỷ
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteClassId(group.id)}
                                  title="Xóa Nhóm Lớp này"
                                  className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  Xóa
                                </button>
                              )
                            )}
                          </div>

                          {isExpanded && (
                            <div className="mt-2.5 border-t border-[#DCEBED] pt-2.5">
                              {members.length === 0 ? (
                                <p className="text-[11px] text-[#59747B]">
                                  Chưa có học sinh nào nhập mã <strong>{group.joinCode}</strong>.
                                </p>
                              ) : (
                                <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                                  {members.map((m) => (
                                    <div
                                      key={m.id}
                                      className="flex items-center justify-between gap-2 rounded border border-[#E2EFF1] bg-white px-2.5 py-1.5 text-[11px]"
                                    >
                                      <span className="truncate font-medium text-[#172B30]">
                                        {m.studentName}
                                      </span>
                                      {canManage && onRemoveClassMember && (
                                        <button
                                          type="button"
                                          disabled={removingEnrollmentId === m.id}
                                          onClick={() => void handleRemoveMember(m)}
                                          title="Xóa học sinh khỏi Nhóm Lớp"
                                          className="inline-flex shrink-0 items-center gap-1 text-rose-700 hover:underline disabled:opacity-50"
                                        >
                                          <UserMinus className="h-3 w-3" />
                                          <span>Xóa</span>
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                </div>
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
        </section>
      )}

      {projects.length === 0 ? (
        <div className="mx-auto max-w-xl rounded-xl border border-[#B7D4DB] bg-white p-8 text-center shadow-xs">
          <ShieldCheck className="mx-auto h-7 w-7 text-[#2E7D96]" />
          <h2 className="mt-2.5 font-display text-lg font-semibold text-[#12262B]">
            Chưa có bài nộp nào
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#435D64]">
            Tạo <strong>Nhóm Lớp</strong> ở phía trên và gửi <strong>Mã lớp</strong> cho học sinh. Khi học sinh nộp bài, bài viết và Bản đồ sẽ hiển thị ngay tại đây.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Danh sách bài đã nộp bên trái (4 cột) */}
          <aside className="lg:col-span-4">
            <div className="divide-y divide-[#DCEBED] overflow-hidden rounded-xl border border-[#A5CBD6] bg-white shadow-[0_8px_24px_rgba(46,125,150,0.08)]">
              {filteredProjects.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#4B646B]">
                  Không có bài nộp nào khớp với bộ lọc hiện tại.
                </div>
              ) : (
                filteredProjects.map((proj) => {
                  const active = selectedProject?.id === proj.id;
                  const words = proj.draftText.trim().split(/\s+/).filter(Boolean).length;
                  return (
                    <button
                      key={proj.id}
                      type="button"
                      onClick={() => handleSelectStudent(proj)}
                      className={`w-full border-l-3 px-4 py-4 text-left transition-colors ${
                        active
                          ? 'border-l-[#2E7D96] bg-[#EDF6F8]'
                          : 'border-l-transparent hover:bg-[#F5FAFA]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs text-[#59747B]">
                        <span className="font-semibold text-[#12262B]">{proj.studentName}</span>
                        <span
                          className={
                            proj.status === 'completed'
                              ? 'font-semibold text-[#2E6B4B]'
                              : 'font-semibold text-[#9A6324]'
                          }
                        >
                          {STATUS_LABELS[proj.status]}
                        </span>
                      </div>
                      <div className="mt-1 text-sm font-medium text-[#243B41]">{proj.topicTitle}</div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {renderStanceBadge(proj.stanceGroup, false)}
                      </div>
                      {(proj.classGroupName || proj.classGroupId) && (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#1C5D73]">
                          <Users className="h-3 w-3 shrink-0" />
                          <span>{proj.classGroupName || proj.classGroupId}</span>
                          {proj.targetTeacherName && isAdmin && (
                            <span className="inline-flex items-center gap-1 text-[#59747B]">
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-[#172B30]">{proj.targetTeacherName}</span>
                              <RoleTitleBadge
                                role={proj.targetTeacherId === currentUserUid ? 'admin' : 'teacher'}
                              />
                            </span>
                          )}
                        </div>
                      )}
                      {proj.submittedAt && (
                        <div className="mt-1 flex items-center gap-1 text-[11px] text-[#59747B]">
                          <Clock className="h-3 w-3" />
                          <span>Nộp lúc {new Date(proj.submittedAt).toLocaleString('vi-VN')}</span>
                        </div>
                      )}
                      <div className="mt-1.5 flex items-center gap-2 font-mono text-xs text-[#59747B] tabular-nums">
                        <span>{words} từ</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#1C5D73]">{proj.nodes.length} nút</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#357350]">{proj.edges.length} liên kết</span>
                        {proj.postTestScore !== undefined && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[#2E6B4B]">
                              {proj.postTestScore}/100
                            </span>
                          </>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Khu vực phân tích sản phẩm, Mindmap & chấm Rubric (8 cột) */}
          {selectedProject && (
            <section className="space-y-6 lg:col-span-8">
              <div className="relative overflow-hidden rounded-xl border border-[#A5CBD6] bg-white p-6 shadow-[0_8px_28px_rgba(46,125,150,0.08)]">
                <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-[#4B97B0] via-[#68A880] to-[#4B97B0]" />
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DCEBED] pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#59747B]">
                      <span className="font-semibold text-[#12262B]">
                        {selectedProject.studentName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[#1C5D73]">{selectedProject.studentId}</span>
                      <span aria-hidden="true">·</span>
                      {renderStanceBadge(selectedProject.stanceGroup, false)}
                      {(selectedProject.classGroupName || selectedProject.classGroupId) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex flex-wrap items-center gap-1.5 font-semibold text-[#1C5D73]">
                            <span>
                              Lớp: {selectedProject.classGroupName || selectedProject.classGroupId}
                            </span>
                            {selectedProject.targetTeacherName && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#12262B]">
                                  {selectedProject.targetTeacherName}
                                </span>
                                <RoleTitleBadge
                                  role={
                                    selectedProject.targetTeacherId === currentUserUid && isAdmin
                                      ? 'admin'
                                      : 'teacher'
                                  }
                                />
                              </>
                            )}
                          </span>
                        </>
                      )}
                      {selectedProject.submittedAt && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[#3C5860] tabular-nums">
                            Nộp lúc: {new Date(selectedProject.submittedAt).toLocaleString('vi-VN')}
                          </span>
                        </>
                      )}
                    </div>
                    <h2 className="mt-1 font-display text-xl font-semibold text-[#12262B]">
                      {selectedProject.topicTitle}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#435D64]">
                      {selectedProject.topicPrompt}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleGeneratePreReview}
                    disabled={preReviewLoading || !selectedProject.draftText.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#82B896] bg-[#EAF5EE] px-3.5 py-2 text-xs font-semibold text-[#2E6B4B] shadow-xs transition-colors hover:bg-[#DCEEE2] disabled:opacity-50 whitespace-nowrap"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    {preReviewLoading ? 'Đang tóm tắt...' : 'Tóm tắt sơ bộ bằng AI'}
                  </button>
                </div>

                {selectedProject.submissionNote && (
                  <div className="mt-4 rounded-lg border border-[#CFE5D7] bg-[#F4FAF6] px-4 py-3 text-sm text-[#243B41]">
                    <div className="text-xs font-semibold text-[#2E6B4B]">
                      Lời nhắn của học sinh khi nộp bài
                    </div>
                    <p className="mt-1">{selectedProject.submissionNote}</p>
                  </div>
                )}

                {preReviewError && (
                  <div className="mt-4 rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                    {preReviewError}
                  </div>
                )}

                {preReviewStanceCheck && (
                  <div
                    className={`mt-4 rounded-lg border px-4 py-3 text-xs leading-relaxed ${
                      preReviewStanceCheck.isAligned
                        ? 'border-[#8FC4A3] bg-[#EFF8F2] text-[#1F5E3B]'
                        : preReviewStanceCheck.warningSeverity === 'wrong_group'
                          ? 'border-rose-300 bg-rose-50 text-rose-900'
                          : 'border-[#DFB87A] bg-[#FCF7EC] text-[#7A4C18]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      {!preReviewStanceCheck.isAligned && (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>
                        {preReviewStanceCheck.isAligned
                          ? 'Kiểm tra Nhóm Quan Điểm bởi AI: Bài viết nhất quán với nhóm học sinh đã chọn'
                          : preReviewStanceCheck.warningTitle ||
                            'Cảnh báo từ AI: Bài viết có dấu hiệu lệch khỏi Nhóm Quan Điểm đã chọn'}
                      </span>
                    </div>
                    {preReviewStanceCheck.warningMessage && (
                      <p className="mt-1">{preReviewStanceCheck.warningMessage}</p>
                    )}
                  </div>
                )}

                {preReviewBrief && (
                  <div className="mt-4 rounded-lg border border-[#9CC7D4] bg-[#EDF6F8] px-4 py-3 text-sm leading-relaxed text-[#172B30]">
                    <div className="mb-1 text-xs font-semibold text-[#1C5D73]">
                      Tóm tắt Sư phạm Hỗ trợ Giáo viên
                    </div>
                    {preReviewBrief}
                  </div>
                )}

                {/* Sản phẩm Bản đồ Lập luận (Mindmap trực quan + Danh sách nút) */}
                <div className="mt-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-xs font-semibold text-[#1C5D73]">
                      Bản đồ Lập luận (Mindmap) Học sinh đã nộp ({selectedProject.nodes.length} nút · {selectedProject.edges.length} liên kết · Nhấn nút để xem chi tiết)
                    </h3>
                    <div className="flex items-center gap-1 rounded-lg border border-[#B7D4DB] bg-[#E3F0F2] p-0.5">
                      <button
                        type="button"
                        onClick={() => setMapViewMode('mindmap')}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          mapViewMode === 'mindmap'
                            ? 'bg-[#2E7D96] text-white font-semibold'
                            : 'text-[#3C5860] hover:text-[#172B30]'
                        }`}
                      >
                        <GitBranch className="h-3 w-3" />
                        Sơ đồ Mindmap
                      </button>
                      <button
                        type="button"
                        onClick={() => setMapViewMode('cards')}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          mapViewMode === 'cards'
                            ? 'bg-[#2E7D96] text-white font-semibold'
                            : 'text-[#3C5860] hover:text-[#172B30]'
                        }`}
                      >
                        <LayoutGrid className="h-3 w-3" />
                        Danh sách nút
                      </button>
                    </div>
                  </div>

                  {selectedProject.nodes.length === 0 ? (
                    <p className="mt-2 text-sm text-[#59747B]">
                      Học sinh chưa tạo nút nào trên Bản đồ Lập luận.
                    </p>
                  ) : mapViewMode === 'mindmap' ? (
                    <div className="mt-3 overflow-auto rounded-xl border border-[#B7D4DB] bg-[#F5FAFA]">
                      <div
                        className="relative"
                        style={{
                          width: `${mindmapLayout.width}px`,
                          height: `${mindmapLayout.height}px`,
                          backgroundImage:
                            'radial-gradient(circle, rgba(46,125,150,0.16) 1px, transparent 1px)',
                          backgroundSize: '20px 20px',
                        }}
                      >
                        <svg
                          className="pointer-events-none absolute inset-0"
                          width={mindmapLayout.width}
                          height={mindmapLayout.height}
                        >
                          <defs>
                            {(['supports', 'evidences', 'challenges', 'rebuts'] as EdgeRelation[]).map(
                              (rel) => (
                                <marker
                                  key={rel}
                                  id={`teacher-arrow-${rel}`}
                                  markerWidth="9"
                                  markerHeight="9"
                                  refX="8"
                                  refY="4.5"
                                  orient="auto"
                                >
                                  <path
                                    d="M0,1 L8,4.5 L0,8 Z"
                                    fill={EDGE_RELATION_VI[rel].color}
                                  />
                                </marker>
                              )
                            )}
                          </defs>
                          {selectedProject.edges.map((edge) => {
                            const from = positionedNodeMap.get(edge.fromId);
                            const to = positionedNodeMap.get(edge.toId);
                            if (!from || !to) return null;
                            const x1 = from.vx + NODE_CARD_WIDTH / 2;
                            const y1 = from.vy + NODE_CARD_HEIGHT / 2;
                            const x2 = to.vx + NODE_CARD_WIDTH / 2;
                            const y2 = to.vy + NODE_CARD_HEIGHT / 2;
                            const mx = (x1 + x2) / 2;
                            const my = (y1 + y2) / 2;
                            const meta = EDGE_RELATION_VI[edge.relation] || EDGE_RELATION_VI.supports;
                            return (
                              <g key={edge.id}>
                                <line
                                  x1={x1}
                                  y1={y1}
                                  x2={x2}
                                  y2={y2}
                                  stroke={meta.color}
                                  strokeWidth={2}
                                  strokeDasharray={edge.relation === 'challenges' ? '5 4' : undefined}
                                  markerEnd={`url(#teacher-arrow-${edge.relation})`}
                                  opacity={0.78}
                                />
                                <rect
                                  x={mx - 34}
                                  y={my - 10}
                                  width={68}
                                  height={20}
                                  rx={4}
                                  fill="#FFFFFF"
                                  stroke={meta.color}
                                  strokeWidth={1}
                                />
                                <text
                                  x={mx}
                                  y={my + 4}
                                  textAnchor="middle"
                                  fontSize="10"
                                  fontWeight="600"
                                  fill={meta.color}
                                >
                                  {meta.label}
                                </text>
                              </g>
                            );
                          })}
                        </svg>

                        {mindmapLayout.positionedNodes.map((node) => {
                          const style = NODE_STYLE_MAP[node.type] || NODE_STYLE_MAP.claim;
                          const checksCount = node.assumptionChecks?.length || 0;
                          return (
                            <button
                              key={node.id}
                              type="button"
                              onClick={() => setZoomedNode(node)}
                              style={{
                                left: `${node.vx}px`,
                                top: `${node.vy}px`,
                                width: `${NODE_CARD_WIDTH}px`,
                                minHeight: `${NODE_CARD_HEIGHT}px`,
                              }}
                              className={`absolute rounded-xl border-2 ${style.border} ${style.bg} p-2.5 text-left shadow-xs transition-transform hover:z-10 hover:scale-[1.02]`}
                            >
                              <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
                                <span className={style.label}>{NODE_TYPE_VI[node.type]}</span>
                                <span className="inline-flex items-center gap-1 font-mono text-[#59747B]">
                                  {checksCount > 0 && <span>{checksCount} kiểm chứng</span>}
                                  <Maximize2 className="h-2.5 w-2.5 text-[#4B7E8E]" />
                                </span>
                              </div>
                              <div className="mt-1 line-clamp-1 text-xs font-semibold text-[#12262B]">
                                {node.title}
                              </div>
                              <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[#435D64]">
                                {node.reasoning}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {selectedProject.nodes.map((node) => {
                        const isLeafAccent =
                          node.type === 'counterargument' ||
                          node.type === 'rebuttal' ||
                          node.type === 'evidence';
                        return (
                          <button
                            key={node.id}
                            type="button"
                            onClick={() => setZoomedNode(node)}
                            className={`rounded-lg border p-3 text-left transition-colors ${
                              isLeafAccent
                                ? 'border-[#A3CEB2] bg-[#F3FAF5] hover:bg-[#E7F4EC]'
                                : 'border-[#B7D4DB] bg-[#F4FAFB] hover:bg-[#E7F3F6]'
                            }`}
                          >
                            <div className="flex items-center justify-between text-[11px] font-semibold">
                              <span className={isLeafAccent ? 'text-[#2E6B4B]' : 'text-[#1C5D73]'}>
                                {NODE_TYPE_VI[node.type]}
                              </span>
                              <span className="inline-flex items-center gap-1.5 font-mono text-[#59747B] tabular-nums">
                                <span>Đã hỏi {node.aiProbedCount}×</span>
                                <Maximize2 className="h-3 w-3 text-[#4B7E8E]" />
                              </span>
                            </div>
                            <div className="mt-1 text-sm font-semibold text-[#12262B]">{node.title}</div>
                            <p className="mt-0.5 line-clamp-2 text-xs text-[#435D64]">{node.reasoning}</p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Sản phẩm Bài viết */}
                <div className="mt-6 border-t border-[#DCEBED] pt-5">
                  <h3 className="text-xs font-semibold text-[#2E6B4B]">
                    Sản phẩm Bài viết Nghị luận của Học sinh ({paragraphs.length} đoạn)
                  </h3>
                  {paragraphs.length === 0 ? (
                    <p className="mt-2 text-sm text-[#59747B]">Học sinh chưa viết đoạn văn nào.</p>
                  ) : (
                    <div className="mt-3 space-y-3 text-[15px] leading-[1.75] text-[#172B30]">
                      {paragraphs.map((para, i) => (
                        <div key={i} className="flex gap-3">
                          <span className="mt-1 font-mono text-xs font-semibold text-[#2E7D96] tabular-nums">
                            Đ{i + 1}
                          </span>
                          <p>{para}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Khung gửi nhận xét thời gian thực */}
              <div className="rounded-xl border border-[#A3CEB2] bg-white p-6 shadow-[0_8px_24px_rgba(74,147,105,0.08)]">
                <h3 className="font-display text-lg font-semibold text-[#12262B]">
                  Phản hồi Trực tiếp cho Học sinh
                </h3>
                <form onSubmit={handlePostComment} className="mt-3 space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      aria-label="Phạm vi nhận xét"
                      value={commentTarget}
                      onChange={(e) => {
                        const nextTarget = e.target.value as 'general' | 'paragraph' | 'node';
                        setCommentTarget(nextTarget);
                        if (nextTarget === 'node') {
                          setCommentTargetId(selectedProject.nodes[0]?.id || '');
                        } else if (nextTarget === 'paragraph') {
                          setCommentTargetId('0');
                        }
                      }}
                      className="rounded-lg border border-[#A5CBD6] bg-[#F9FCFC] px-3 py-1.5 text-xs font-medium text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
                    >
                      <option value="general">Nhận xét chung toàn bài</option>
                      <option value="paragraph">Gắn vào đoạn văn cụ thể</option>
                      <option value="node">Gắn vào nút bản đồ</option>
                    </select>

                    {commentTarget === 'paragraph' && paragraphs.length > 0 && (
                      <select
                        aria-label="Chọn đoạn văn"
                        value={commentTargetId}
                        onChange={(e) => setCommentTargetId(e.target.value)}
                        className="rounded-lg border border-[#A5CBD6] bg-[#F9FCFC] px-3 py-1.5 text-xs text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
                      >
                        {paragraphs.map((_, idx) => (
                          <option key={idx} value={String(idx)}>
                            Đoạn {idx + 1}
                          </option>
                        ))}
                      </select>
                    )}

                    {commentTarget === 'node' && selectedProject.nodes.length > 0 && (
                      <select
                        aria-label="Chọn nút bản đồ"
                        value={commentTargetId}
                        onChange={(e) => setCommentTargetId(e.target.value)}
                        className="rounded-lg border border-[#A5CBD6] bg-[#F9FCFC] px-3 py-1.5 text-xs text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
                      >
                        {selectedProject.nodes.map((n) => (
                          <option key={n.id} value={n.id}>
                            {NODE_TYPE_VI[n.type]}: {n.title}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <textarea
                    rows={2}
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Nhập góp ý phân tích hoặc câu hỏi mở giúp học sinh tự nâng cấp lập luận..."
                    className="w-full rounded-lg border border-[#A5CBD6] bg-[#F9FCFC] px-3 py-2 text-sm text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
                  />

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={postingComment || !commentText.trim()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#2E7D96] to-[#4A9369] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-all hover:brightness-105 disabled:opacity-50"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" />
                      {postingComment ? 'Đang gửi...' : 'Gửi nhận xét cho học sinh'}
                    </button>
                  </div>
                </form>

                {selectedProject.educatorComments.length > 0 && (
                  <div className="mt-5 divide-y divide-[#E4F0F0] border-t border-[#DCEBED] pt-2">
                    {selectedProject.educatorComments.map((c) => (
                      <div key={c.id} className="flex items-start justify-between gap-4 py-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#59747B]">
                            <span className="font-semibold text-[#12262B]">{c.authorName}</span>
                            <RoleTitleBadge
                              role={
                                isAdmin && c.authorName === currentEducatorName ? 'admin' : 'teacher'
                              }
                            />
                            <span aria-hidden="true">·</span>
                            <span className="text-[#1C5D73]">
                              {c.targetType === 'paragraph' && c.targetId
                                ? `Đoạn ${Number(c.targetId) + 1}`
                                : c.targetType === 'node'
                                  ? 'Nút bản đồ'
                                  : 'Nhận xét chung'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                c.status === 'resolved'
                                  ? 'font-medium text-[#2E6B4B]'
                                  : 'font-medium text-[#9A6324]'
                              }
                            >
                              {c.status === 'resolved' ? 'Đã xử lý' : 'Đang mở'}
                            </span>
                          </div>
                          <p className="mt-1 text-sm text-[#2C444B]">{c.comment}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActionError(null);
                            void onResolveComment(
                              selectedProject.id,
                              c.id,
                              c.status === 'resolved' ? 'open' : 'resolved'
                            ).catch((err) => {
                              setActionError(
                                err instanceof Error
                                  ? err.message
                                  : 'Không thể cập nhật trạng thái nhận xét.'
                              );
                            });
                          }}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#82B896] bg-[#EAF5EE] px-2.5 py-1 text-xs font-medium text-[#2E6B4B] hover:bg-[#DCEEE2]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {c.status === 'resolved' ? 'Mở lại' : 'Hoàn tất'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Phiếu chấm Rubric 4 tiêu chí */}
              <form
                onSubmit={handleSaveRubric}
                className="rounded-xl border border-[#A5CBD6] bg-white p-6 shadow-[0_8px_28px_rgba(46,125,150,0.08)]"
              >
                <div className="flex items-center justify-between border-b border-[#DCEBED] pb-3">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-[#12262B]">
                      Đánh giá theo Thang Rubric Nghị luận Xã hội
                    </h3>
                    <p className="text-xs text-[#4B646B]">
                      Khi lưu đánh giá, kết quả sẽ gửi ngay về Góc Học Sinh và đồng bộ sang Phòng Nghiên cứu Khoa học.
                    </p>
                  </div>
                  <div className="font-mono text-lg font-bold text-[#2E6B4B] tabular-nums">
                    {Math.round(
                      ((rubricScores.thesisClarity +
                        rubricScores.causalReasoning +
                        rubricScores.evidenceIntegration +
                        rubricScores.counterargumentDepth) /
                        16) *
                        100
                    )}
                    /100
                  </div>
                </div>

                <div className="mt-4 space-y-4">
                  {RUBRIC_CRITERIA.map((item) => (
                    <div
                      key={item.key}
                      className="flex flex-col gap-2 border-b border-[#E4F0F0] pb-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="max-w-md">
                        <div className="text-sm font-semibold text-[#12262B]">{item.label}</div>
                        <div className="text-xs text-[#4B646B]">{item.descriptor}</div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1 rounded-lg border border-[#B7D4DB] bg-[#E3F0F2] p-1">
                        {[1, 2, 3, 4].map((level) => {
                          const active = rubricScores[item.key] === level;
                          return (
                            <button
                              key={level}
                              type="button"
                              onClick={() =>
                                setRubricScores((prev) => ({ ...prev, [item.key]: level }))
                              }
                              className={`rounded-md px-3 py-1.5 font-mono text-xs font-semibold tabular-nums transition-colors ${
                                active
                                  ? 'bg-gradient-to-r from-[#2E7D96] to-[#4A9369] text-white shadow-xs'
                                  : 'text-[#3C5860] hover:bg-white hover:text-[#172B30]'
                              }`}
                            >
                              {level}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-4">
                  <label htmlFor="rubric-summary" className="block text-xs font-semibold text-[#1C5D73]">
                    Nhận xét Tổng kết Đánh giá
                  </label>
                  <textarea
                    id="rubric-summary"
                    rows={2}
                    value={summaryNote}
                    onChange={(e) => setSummaryNote(e.target.value)}
                    placeholder="Phân tích điểm mạnh, điểm cần cải thiện về lập luận và gợi ý hướng rèn luyện tiếp theo cho học sinh..."
                    className="mt-1.5 w-full rounded-lg border border-[#A5CBD6] bg-[#F9FCFC] px-3 py-2 text-sm text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
                  />
                </div>

                {actionError && (
                  <div className="mt-3 rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs text-rose-800">
                    {actionError}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  {rubricSavedNotice ? (
                    <span className="text-xs font-semibold text-[#2E6B4B]">
                      Đã lưu điểm Rubric, trả kết quả cho học sinh và đồng bộ Nghiên cứu Khoa học.
                    </span>
                  ) : (
                    <span className="text-xs text-[#59747B]">
                      Thang điểm: 1 Mới hình thành · 2 Đang phát triển · 3 Đạt yêu cầu · 4 Xuất sắc
                    </span>
                  )}
                  <button
                    type="submit"
                    disabled={savingRubric}
                    className="rounded-lg bg-gradient-to-r from-[#2E7D96] to-[#4A9369] px-5 py-2 text-xs font-semibold text-white shadow-xs transition-all hover:brightness-105 disabled:opacity-60"
                  >
                    {savingRubric ? 'Đang lưu...' : 'Chốt điểm Rubric & Gửi học sinh'}
                  </button>
                </div>
              </form>
            </section>
          )}
        </div>
      )}

      <ZoomedBoxModal
        isOpen={Boolean(zoomedNode)}
        onClose={() => setZoomedNode(null)}
        kicker={
          zoomedNode
            ? `${selectedProject?.studentName || ''} · ${NODE_TYPE_VI[zoomedNode.type]} · Đã hỏi ${zoomedNode.aiProbedCount} lần`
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
      >
        {zoomedNode && (
          <div className="space-y-5">
            <div>
              <div className="text-xs font-semibold text-[#4B7E8E]">Nội dung lập luận của học sinh</div>
              <p className="mt-2 text-lg leading-[1.75] text-[#172B30]">{zoomedNode.reasoning}</p>
            </div>
            {zoomedNode.warrantNote && (
              <div className="rounded-xl border border-[#A3CEB2] bg-[#F4FAF6] p-5">
                <div className="text-xs font-semibold text-[#2E6B4B]">Cầu nối Logic / Giả định</div>
                <p className="mt-2 text-base leading-relaxed text-[#243B41]">{zoomedNode.warrantNote}</p>
              </div>
            )}
            {zoomedNode.assumptionChecks && zoomedNode.assumptionChecks.length > 0 && (
              <div className="space-y-3 rounded-xl border border-[#B7D4DB] bg-[#F5FAFA] p-5">
                <div className="text-xs font-semibold text-[#1C5D73]">
                  Kiểm chứng Giả định trên Bản đồ ({zoomedNode.assumptionChecks.length})
                </div>
                {zoomedNode.assumptionChecks.map((check) => (
                  <div
                    key={check.id}
                    className="rounded-lg border border-[#DCEBED] bg-white p-3.5 text-sm space-y-1.5"
                  >
                    <div className="font-semibold text-[#12262B]">{check.question}</div>
                    {check.studentAnswer ? (
                      <p className="text-[#243B41]">
                        <span className="font-semibold text-[#1C5D73]">Trả lời của học sinh: </span>
                        {check.studentAnswer}
                      </p>
                    ) : (
                      <p className="text-xs italic text-[#59747B]">Học sinh chưa trả lời câu hỏi này.</p>
                    )}
                    {check.rating && (
                      <div className="rounded-md border border-[#CFE5D7] bg-[#F4FAF6] px-3 py-2 text-xs text-[#243B41]">
                        <span className="font-semibold text-[#2E6B4B]">
                          Đánh giá giả định ({check.rating.score}/100 · {check.rating.verdictLabel}):{' '}
                        </span>
                        {check.rating.feedback}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </ZoomedBoxModal>
    </div>
  );
};
