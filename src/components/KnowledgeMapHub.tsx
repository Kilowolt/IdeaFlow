import React, { useMemo, useState } from 'react';
import {
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Database,
  Edit3,
  Eye,
  GitBranch,
  Layers,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  KNOWLEDGE_BRANCH_META,
  KNOWLEDGE_BRANCH_ORDER,
  STARTER_KNOWLEDGE_CARDS,
  isValidSkillCodeFormat,
  normalizeSkillCode,
} from '../data/knowledgeCards.ts';
import type { KnowledgeBranch, KnowledgeCard, KnowledgeCardStatus } from '../types.ts';
import { KnowledgeCardModal } from './KnowledgeCardModal.tsx';

interface KnowledgeMapHubProps {
  cards: KnowledgeCard[];
  hasFirestoreCards: boolean;
  canManage: boolean;
  onSaveCard: (payload: {
    id?: string;
    skillCode: string;
    branch: KnowledgeBranch;
    title: string;
    summary: string;
    coreRule: string;
    example: string;
    commonMistake: string;
    status: KnowledgeCardStatus;
  }) => Promise<void>;
  onToggleApproval: (cardId: string, nextStatus: KnowledgeCardStatus) => Promise<void>;
  onDeleteCard: (cardId: string) => Promise<void>;
  onSeedStarterCards: () => Promise<number>;
  onGoToPractice?: (target: 'map' | 'studio') => void;
}

interface EditorFormState {
  id?: string;
  skillCode: string;
  branch: KnowledgeBranch;
  title: string;
  summary: string;
  coreRule: string;
  example: string;
  commonMistake: string;
  status: KnowledgeCardStatus;
}

const EMPTY_FORM: EditorFormState = {
  skillCode: 'KN-07',
  branch: 'khai_niem',
  title: '',
  summary: '',
  coreRule: '',
  example: '',
  commonMistake: '',
  status: 'approved',
};

export const KnowledgeMapHub: React.FC<KnowledgeMapHubProps> = ({
  cards,
  hasFirestoreCards,
  canManage,
  onSaveCard,
  onToggleApproval,
  onDeleteCard,
  onSeedStarterCards,
  onGoToPractice,
}) => {
  const [expandedBranches, setExpandedBranches] = useState<Record<KnowledgeBranch, boolean>>({
    khai_niem: true,
    dang_bai: true,
    cau_truc: true,
    yeu_cau: false,
    thao_tac: false,
    bo_tro: false,
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'approved' | 'draft'>('all');
  const [viewingCard, setViewingCard] = useState<KnowledgeCard | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState<EditorFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [busyCardId, setBusyCardId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const visibleCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cards.filter((c) => {
      if (!canManage && c.status !== 'approved') return false;
      if (canManage && statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.skillCode.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.summary.toLowerCase().includes(q) ||
        c.coreRule.toLowerCase().includes(q) ||
        KNOWLEDGE_BRANCH_META[c.branch].label.toLowerCase().includes(q)
      );
    });
  }, [cards, canManage, searchQuery, statusFilter]);

  const cardsByBranch = useMemo(() => {
    const grouped: Record<KnowledgeBranch, KnowledgeCard[]> = {
      khai_niem: [],
      dang_bai: [],
      cau_truc: [],
      yeu_cau: [],
      thao_tac: [],
      bo_tro: [],
    };
    visibleCards.forEach((c) => {
      grouped[c.branch].push(c);
    });
    return grouped;
  }, [visibleCards]);

  const approvedCount = useMemo(
    () => cards.filter((c) => c.status === 'approved').length,
    [cards]
  );
  const draftCount = useMemo(() => cards.filter((c) => c.status === 'draft').length, [cards]);

  const allExpanded = KNOWLEDGE_BRANCH_ORDER.every((b) => expandedBranches[b]);

  const toggleAllBranches = (open: boolean) => {
    setExpandedBranches({
      khai_niem: open,
      dang_bai: open,
      cau_truc: open,
      yeu_cau: open,
      thao_tac: open,
      bo_tro: open,
    });
  };

  const toggleBranch = (branch: KnowledgeBranch) => {
    setExpandedBranches((prev) => ({ ...prev, [branch]: !prev[branch] }));
  };

  const suggestNextSkillCode = () => {
    const usedNums = cards
      .map((c) => {
        const m = c.skillCode.match(/^KN-(\d+)$/);
        return m ? Number(m[1]) : 0;
      })
      .filter((n) => n > 0);
    const nextNum = (usedNums.length > 0 ? Math.max(...usedNums) : 6) + 1;
    return `KN-${String(nextNum).padStart(2, '0')}`;
  };

  const openCreateModal = (defaultBranch: KnowledgeBranch = 'khai_niem') => {
    setError(null);
    setForm({
      ...EMPTY_FORM,
      branch: defaultBranch,
      skillCode: suggestNextSkillCode(),
    });
    setEditorOpen(true);
  };

  const openEditModal = (card: KnowledgeCard) => {
    setError(null);
    setForm({
      id: card.id,
      skillCode: card.skillCode,
      branch: card.branch,
      title: card.title,
      summary: card.summary,
      coreRule: card.coreRule,
      example: card.example,
      commonMistake: card.commonMistake,
      status: card.status,
    });
    setEditorOpen(true);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const normalizedCode = normalizeSkillCode(form.skillCode);
    if (!isValidSkillCodeFormat(normalizedCode)) {
      setError('Mã kĩ năng không hợp lệ. Vui lòng nhập theo dạng KN-01 đến KN-999.');
      return;
    }
    setSaving(true);
    try {
      await onSaveCard({
        ...form,
        skillCode: normalizedCode,
      });
      setExpandedBranches((prev) => ({ ...prev, [form.branch]: true }));
      setEditorOpen(false);
      setNotice(
        form.id
          ? `Đã cập nhật thẻ ${normalizedCode} và lưu lên Cloud Firestore.`
          : `Đã tạo thẻ kiến thức ${normalizedCode} và lưu lên Cloud Firestore.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu thẻ kiến thức.');
    } finally {
      setSaving(false);
    }
  };

  const handleSeedStarters = async () => {
    setSeeding(true);
    setError(null);
    setNotice(null);
    try {
      const count = await onSeedStarterCards();
      toggleAllBranches(true);
      setNotice(
        count > 0
          ? `Đã lưu ${count} thẻ kiến thức chuẩn (KN-01..KN-06) vào Cloud Firestore để quản trị trực tiếp.`
          : 'Bộ 6 thẻ kiến thức chuẩn đã có sẵn trong Cloud Firestore.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể nạp bộ thẻ chuẩn.');
    } finally {
      setSeeding(false);
    }
  };

  const handleToggleStatus = async (card: KnowledgeCard) => {
    if (card.isStarterLocal) {
      setError('Hãy bấm "Nạp bộ thẻ chuẩn lên Firestore" hoặc bấm Sửa để lưu thẻ này vào cơ sở dữ liệu trước khi đổi trạng thái.');
      return;
    }
    setBusyCardId(card.id);
    setError(null);
    setNotice(null);
    const nextStatus: KnowledgeCardStatus = card.status === 'approved' ? 'draft' : 'approved';
    try {
      await onToggleApproval(card.id, nextStatus);
      setNotice(
        nextStatus === 'approved'
          ? `Đã phê duyệt thẻ ${card.skillCode} — AI có thể đề xuất thẻ này cho học sinh.`
          : `Đã chuyển thẻ ${card.skillCode} về bản nháp (ẩn khỏi học sinh và AI).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái phê duyệt.');
    } finally {
      setBusyCardId(null);
    }
  };

  const handleConfirmDelete = async (card: KnowledgeCard) => {
    if (card.isStarterLocal) {
      setConfirmDeleteId(null);
      return;
    }
    setBusyCardId(card.id);
    setError(null);
    setNotice(null);
    try {
      await onDeleteCard(card.id);
      setConfirmDeleteId(null);
      setNotice(`Đã xóa thẻ ${card.skillCode}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa thẻ kiến thức.');
    } finally {
      setBusyCardId(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1360px] space-y-5 px-3 py-4 sm:px-6 sm:py-6">
      {/* Tiêu đề & hành động quản trị */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#A5CBD6] bg-white p-4 shadow-xs sm:p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#1C5D73]">
            <BookOpenCheck className="h-4 w-4 shrink-0" />
            <span>Kho Tri Thức</span>
            <span className="font-mono text-[11px] text-[#2E6B4B] tabular-nums">
              · {approvedCount} thẻ chuẩn
            </span>
            {canManage && draftCount > 0 && (
              <span className="font-mono text-[11px] text-[#9A6324] tabular-nums">
                · {draftCount} nháp
              </span>
            )}
          </div>
          <h1 className="mt-1 font-display text-lg font-bold text-[#12262B] sm:text-xl">
            Kho Kiến Thức Chuẩn
          </h1>
          <p className="mt-1 text-xs text-[#4B646B]">
            Chọn nhánh để xem thẻ kĩ năng (KN-01…). AI chỉ gợi ý từ thẻ đã duyệt.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => toggleAllBranches(!allExpanded)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#B7D4DB] bg-white px-3 py-2 text-xs font-semibold text-[#1C5D73] hover:bg-[#EAF4F6] whitespace-nowrap"
          >
            <Layers className="h-3.5 w-3.5 shrink-0" />
            {allExpanded ? 'Thu gọn tất cả' : 'Mở rộng tất cả'}
          </button>

          {canManage && !hasFirestoreCards && (
            <button
              type="button"
              disabled={seeding}
              onClick={() => void handleSeedStarters()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#8FC4A3] bg-[#EFF8F2] px-3 py-2 text-xs font-semibold text-[#1F5E3B] hover:bg-[#DFEFE4] disabled:opacity-50 whitespace-nowrap"
            >
              <Database className="h-3.5 w-3.5 shrink-0" />
              {seeding ? 'Đang nạp...' : `Nạp ${STARTER_KNOWLEDGE_CARDS.length} thẻ chuẩn lên Firestore`}
            </button>
          )}

          {canManage && (
            <button
              type="button"
              onClick={() => openCreateModal('khai_niem')}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#2E7D96] px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#23657B] whitespace-nowrap"
            >
              <Plus className="h-4 w-4 shrink-0" />
              Thêm thẻ kiến thức
            </button>
          )}
        </div>
      </div>

      {/* Bộ lọc tìm kiếm + thông báo */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#C4DCE2] bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B868E]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (e.target.value.trim()) {
                toggleAllBranches(true);
              }
            }}
            placeholder="Tìm mã (VD: KN-05) hoặc từ khóa..."
            className="min-h-[42px] w-full rounded-lg border border-[#C4DCE2] bg-[#FAFDFD] pl-9 pr-3 text-sm text-[#172B30] placeholder:text-[#7E989F] focus:border-[#2E7D96] focus:bg-white focus:outline-none sm:text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <div className="inline-flex rounded-lg border border-[#C4DCE2] bg-[#F5FAFA] p-0.5 text-xs">
              {(['all', 'approved', 'draft'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                    statusFilter === tab
                      ? 'bg-[#2E7D96] text-white'
                      : 'text-[#4B646B] hover:text-[#12262B]'
                  }`}
                >
                  {tab === 'all' ? 'Tất cả' : tab === 'approved' ? 'Đã duyệt' : 'Bản nháp'}
                </button>
              ))}
            </div>
          )}

          {onGoToPractice && (
            <button
              type="button"
              onClick={() => onGoToPractice('map')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#8FC4A3] bg-[#F2FAF5] px-3 py-1.5 text-xs font-semibold text-[#1F5E3B] hover:bg-[#E2F2E8] whitespace-nowrap"
            >
              <GitBranch className="h-3.5 w-3.5 shrink-0" />
              Thực hành Sơ đồ
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-[#8FC4A3] bg-[#EFF8F2] px-4 py-2.5 text-xs font-medium text-[#1F5E3B]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Nút gốc Sơ đồ KnowledgeMap -> 6 nhánh mở rộng tương tác */}
      <div className="rounded-2xl border border-[#A5CBD6] bg-[#F7FBFA] p-4 sm:p-5">
        <div className="mx-auto flex max-w-xl flex-col items-center text-center">
          <div className="w-full rounded-xl border-2 border-[#2E7D96] bg-[#E8F4F7] px-4 py-3 shadow-xs">
            <div className="font-display text-sm font-bold text-[#12262B] sm:text-base">
              Sơ đồ 6 Nhánh Kiến Thức
            </div>
            <div className="mt-0.5 text-xs text-[#1C5D73]">
              Nhấn vào nhánh để xem thẻ
            </div>
          </div>
          <div className="h-5 w-0.5 bg-[#7FB7C8]" aria-hidden="true" />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {KNOWLEDGE_BRANCH_ORDER.map((branchId) => {
            const meta = KNOWLEDGE_BRANCH_META[branchId];
            const branchCards = cardsByBranch[branchId];
            const isOpen = expandedBranches[branchId];

            return (
              <section
                key={branchId}
                className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-[#B7D4DB] bg-white shadow-xs"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleBranch(branchId)}
                  className={`flex min-h-[56px] w-full items-start justify-between gap-2 px-4 py-3 text-left transition-colors ${meta.accentBg} hover:brightness-[0.98]`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-white/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#144B5E]">
                        {meta.skillPrefix}+
                      </span>
                      <span className={`font-display text-sm font-bold ${meta.accentText}`}>
                        {meta.label}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-snug text-[#435D64]">{meta.description}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
                    <span className="font-mono text-xs font-semibold text-[#1C5D73] tabular-nums">
                      {branchCards.length}
                    </span>
                    {isOpen ? (
                      <ChevronDown className="h-4 w-4 text-[#1C5D73]" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-[#1C5D73]" />
                    )}
                  </div>
                </button>

                {isOpen && (
                  <div className="flex flex-1 flex-col gap-2.5 p-3">
                    {branchCards.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-[#C4DCE2] bg-[#FAFDFD] px-3 py-4 text-center text-xs text-[#6B868E]">
                        Chưa có thẻ nào phù hợp trong nhánh này.
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => openCreateModal(branchId)}
                            className="mt-2 inline-flex items-center gap-1 font-semibold text-[#2E7D96] hover:underline"
                          >
                            <Plus className="h-3.5 w-3.5" /> Thêm thẻ cho nhánh này
                          </button>
                        )}
                      </div>
                    ) : (
                      branchCards.map((card) => {
                        const isBusy = busyCardId === card.id;
                        return (
                          <article
                            key={card.id}
                            className="rounded-xl border border-[#D4E6EA] bg-[#FCFEFE] p-3 transition-colors hover:border-[#7FB7C8]"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="rounded bg-[#144B5E] px-1.5 py-0.5 font-mono text-[11px] font-bold text-white tabular-nums">
                                  {card.skillCode}
                                </span>
                                {card.status === 'approved' ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1F5E3B]">
                                    <ShieldCheck className="h-3.5 w-3.5" />
                                    Đã duyệt
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-semibold text-[#9A6324]">
                                    Bản nháp
                                  </span>
                                )}
                                {card.isStarterLocal && canManage && (
                                  <span className="text-[10px] text-[#6B868E]">(Mẫu mặc định)</span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => setViewingCard(card)}
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#B7D4DB] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1C5D73] hover:bg-[#EAF4F6]"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                Xem thẻ
                              </button>
                            </div>

                            <h3 className="mt-2 font-display text-sm font-semibold leading-snug text-[#12262B]">
                              {card.title}
                            </h3>
                            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#4B646B]">
                              {card.summary}
                            </p>

                            {canManage && (
                              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#E6F0F2] pt-2">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => openEditModal(card)}
                                  className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#C4DCE2] bg-white px-2 py-1 text-[11px] font-medium text-[#3C5860] hover:bg-[#EAF4F6] disabled:opacity-50"
                                >
                                  <Edit3 className="h-3 w-3" />
                                  Sửa
                                </button>
                                {!card.isStarterLocal && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleToggleStatus(card)}
                                    className={`inline-flex min-h-[34px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold disabled:opacity-50 ${
                                      card.status === 'approved'
                                        ? 'border border-amber-200 bg-amber-50 text-[#8A561E] hover:bg-amber-100'
                                        : 'border border-[#8FC4A3] bg-[#EFF8F2] text-[#1F5E3B] hover:bg-[#DFEFE4]'
                                    }`}
                                  >
                                    {card.status === 'approved' ? 'Chuyển nháp' : 'Phê duyệt'}
                                  </button>
                                )}
                                {!card.isStarterLocal &&
                                  (confirmDeleteId === card.id ? (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => void handleConfirmDelete(card)}
                                        className="rounded-md bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                                      >
                                        Xác nhận xóa
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(null)}
                                        className="rounded-md border border-[#C4DCE2] px-2 py-1 text-[11px] text-[#4B646B]"
                                      >
                                        Hủy
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => setConfirmDeleteId(card.id)}
                                      className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-rose-200 bg-white px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                      Xóa
                                    </button>
                                  ))}
                              </div>
                            )}
                          </article>
                        );
                      })
                    )}

                    {canManage && branchCards.length > 0 && (
                      <button
                        type="button"
                        onClick={() => openCreateModal(branchId)}
                        className="mt-auto inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-dashed border-[#A5CBD6] bg-[#FAFDFD] px-3 py-1.5 text-xs font-medium text-[#1C5D73] hover:bg-[#EAF4F6]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Thêm thẻ vào nhánh này
                      </button>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-[#DCEBED] bg-white px-3.5 py-2.5 text-xs text-[#4B646B]">
          <Lock className="h-4 w-4 shrink-0 text-[#2E7D96]" />
          <span>
            Bảo vệ tri thức chuẩn: Mọi thẻ kiến thức chỉ do Giáo viên/Quản trị viên biên soạn và phê duyệt. Hệ thống AI chỉ được phép đọc danh sách thẻ đã duyệt để gợi ý theo mã kĩ năng.
          </span>
        </div>
      </div>

      {/* Modal xem chi tiết thẻ chuẩn */}
      <KnowledgeCardModal
        card={viewingCard}
        returnLabel="Đóng thẻ kiến thức"
        onClose={() => setViewingCard(null)}
      />

      {/* Modal quản trị nội dung (Tạo / Sửa thẻ chuẩn) cho Giáo viên & Quản trị viên */}
      {canManage && editorOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#12262B]/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => setEditorOpen(false)}
        >
          <form
            onSubmit={(e) => void handleSaveForm(e)}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-[#A5CBD6] bg-white shadow-2xl sm:rounded-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#DCEBED] bg-[#F5FAFA] px-5 py-3.5">
              <h2 className="font-display text-base font-bold text-[#12262B]">
                {form.id ? 'Chỉnh sửa Thẻ Kiến Thức Chuẩn' : 'Tạo Thẻ Kiến Thức Chuẩn Mới'}
              </h2>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                aria-label="Đóng biểu mẫu"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#4B646B] hover:bg-[#E6F2F4]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-3.5 overflow-y-auto px-5 py-4 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="font-semibold text-[#144B5E]">Mã kĩ năng (bắt buộc)</span>
                  <input
                    type="text"
                    required
                    value={form.skillCode}
                    onChange={(e) => setForm((f) => ({ ...f, skillCode: e.target.value }))}
                    placeholder="VD: KN-07"
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-[#B7D4DB] px-3 py-2 font-mono text-sm text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="font-semibold text-[#144B5E]">Nhánh KnowledgeMap</span>
                  <select
                    value={form.branch}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, branch: e.target.value as KnowledgeBranch }))
                    }
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-[#B7D4DB] bg-white px-3 py-2 text-sm text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
                  >
                    {KNOWLEDGE_BRANCH_ORDER.map((b) => (
                      <option key={b} value={b}>
                        {KNOWLEDGE_BRANCH_META[b].label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block">
                <span className="font-semibold text-[#144B5E]">Tiêu đề thẻ kiến thức</span>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="VD: Cách viết cầu nối từ dẫn chứng về luận điểm"
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-[#B7D4DB] px-3 py-2 text-sm text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-[#144B5E]">Tóm tắt ngắn (hiển thị trên sơ đồ)</span>
                <input
                  type="text"
                  required
                  maxLength={300}
                  value={form.summary}
                  onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))}
                  placeholder="1 câu ngắn gọn nêu giá trị của kĩ năng này..."
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-[#B7D4DB] px-3 py-2 text-sm text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-[#144B5E]">Kiến thức chuẩn cốt lõi</span>
                <textarea
                  required
                  rows={4}
                  maxLength={1500}
                  value={form.coreRule}
                  onChange={(e) => setForm((f) => ({ ...f, coreRule: e.target.value }))}
                  placeholder="Quy tắc chuẩn mà giáo viên muốn học sinh nắm vững..."
                  className="mt-1 w-full rounded-lg border border-[#B7D4DB] px-3 py-2 text-sm leading-relaxed text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-[#1F5E3B]">Ví dụ minh họa</span>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={form.example}
                  onChange={(e) => setForm((f) => ({ ...f, example: e.target.value }))}
                  placeholder="Ví dụ cụ thể giúp học sinh dễ hình dung..."
                  className="mt-1 w-full rounded-lg border border-[#CFE5D7] px-3 py-2 text-sm leading-relaxed text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-[#8A561E]">Lỗi thường gặp cần tránh</span>
                <textarea
                  rows={2}
                  maxLength={800}
                  value={form.commonMistake}
                  onChange={(e) => setForm((f) => ({ ...f, commonMistake: e.target.value }))}
                  placeholder="Những lỗi học sinh hay mắc phải ở kĩ năng này..."
                  className="mt-1 w-full rounded-lg border border-[#E5CFA6] px-3 py-2 text-sm leading-relaxed text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-[#144B5E]">Trạng thái phê duyệt</span>
                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, status: e.target.value as KnowledgeCardStatus }))
                  }
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-[#B7D4DB] bg-white px-3 py-2 text-sm text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
                >
                  <option value="approved">Đã phê duyệt (hiển thị cho học sinh & AI được gợi ý)</option>
                  <option value="draft">Bản nháp (chỉ giáo viên/admin thấy, AI không gợi ý)</option>
                </select>
              </label>
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-[#DCEBED] bg-[#F7FBFC] px-5 py-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="min-h-[42px] rounded-lg border border-[#B7D4DB] bg-white px-4 py-2 text-xs font-semibold text-[#4B646B] hover:bg-[#EAF4F6]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[42px] rounded-lg bg-[#2E7D96] px-4 py-2 text-xs font-semibold text-white hover:bg-[#23657B] disabled:opacity-50"
              >
                {saving ? 'Đang lưu lên Firestore...' : 'Lưu thẻ kiến thức'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
