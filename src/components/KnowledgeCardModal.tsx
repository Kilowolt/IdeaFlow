import React, { useEffect } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpenCheck,
  CheckCircle2,
  Lightbulb,
  Lock,
  Sparkles,
  X,
} from 'lucide-react';
import { KNOWLEDGE_BRANCH_META } from '../data/knowledgeCards.ts';
import type { KnowledgeCard, KnowledgeRecommendation } from '../types.ts';

interface KnowledgeCardModalProps {
  card: KnowledgeCard | null;
  recommendation?: KnowledgeRecommendation | null;
  returnLabel?: string;
  onClose: () => void;
}

export const KnowledgeCardModal: React.FC<KnowledgeCardModalProps> = ({
  card,
  recommendation = null,
  returnLabel = 'Quay lại câu hỏi',
  onClose,
}) => {
  useEffect(() => {
    if (!card) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [card, onClose]);

  if (!card) return null;

  const branchMeta = KNOWLEDGE_BRANCH_META[card.branch];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="knowledge-card-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#12262B]/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-[#A5CBD6] bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Đầu thẻ: Mã kĩ năng, nhánh và trạng thái phê duyệt */}
        <div className="flex items-start justify-between gap-3 border-b border-[#DCEBED] bg-[#F5FAFA] px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
              <span className="inline-flex items-center rounded-md bg-[#144B5E] px-2 py-0.5 font-mono text-xs font-bold text-white tabular-nums">
                {card.skillCode}
              </span>
              <span
                className={`inline-flex items-center rounded-md border px-2 py-0.5 ${branchMeta.accentBg} ${branchMeta.accentBorder} ${branchMeta.accentText}`}
              >
                {branchMeta.shortLabel}
              </span>
              {card.status === 'approved' ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#E6F4EC] px-2 py-0.5 text-[#1F5E3B]">
                  <CheckCircle2 className="h-3 w-3 shrink-0" />
                  Đã phê duyệt
                </span>
              ) : (
                <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-[#9A6324]">
                  Bản nháp
                </span>
              )}
            </div>
            <h2
              id="knowledge-card-modal-title"
              className="mt-1.5 font-display text-base font-bold leading-snug text-[#12262B] sm:text-lg"
            >
              {card.title}
            </h2>
            <p className="mt-0.5 text-xs text-[#4B646B]">{card.summary}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng thẻ kiến thức"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#C4DCE2] bg-white text-[#4B646B] hover:bg-[#EAF4F6] hover:text-[#12262B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Nội dung chuẩn cuộn gọn trên điện thoại */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {recommendation && recommendation.cardId === card.id && (
            <div className="rounded-xl border border-[#8FC4A3] bg-[#F2FAF5] px-3.5 py-3 text-xs text-[#1F5E3B]">
              <div className="flex items-center gap-1.5 font-semibold">
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {recommendation.triggerType === 'idle_30s'
                    ? 'Gợi ý thẻ kiến thức'
                    : 'Thẻ phù hợp cho câu hỏi này'}
                </span>
              </div>
              <p className="mt-1 leading-relaxed text-[#244734]">
                {recommendation.reason}
              </p>
            </div>
          )}

          <section className="rounded-xl border border-[#B7D4DB] bg-[#F8FCFD] p-4">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#144B5E]">
              <BookOpenCheck className="h-4 w-4 shrink-0 text-[#2E7D96]" />
              <span>Kiến thức cốt lõi</span>
            </div>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#172B30]">
              {card.coreRule}
            </p>
          </section>

          {card.example.trim() && (
            <section className="rounded-xl border border-[#CFE5D7] bg-[#F4FAF6] p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1F5E3B]">
                <Lightbulb className="h-4 w-4 shrink-0 text-[#2E6B4B]" />
                <span>Ví dụ minh họa</span>
              </div>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#213B2D]">
                {card.example}
              </p>
            </section>
          )}

          {card.commonMistake.trim() && (
            <section className="rounded-xl border border-[#E5CFA6] bg-[#FCF9F2] p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#8A561E]">
                <AlertCircle className="h-4 w-4 shrink-0 text-[#9A6324]" />
                <span>Lỗi cần tránh</span>
              </div>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#5C3D18]">
                {card.commonMistake}
              </p>
            </section>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DCEBED] bg-[#FAFDFD] px-3.5 py-2 text-[11px] text-[#59747B]">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 shrink-0 text-[#2E7D96]" />
              Nội dung chuẩn do giáo viên duyệt.
            </span>
            {card.approvedByName && (
              <span className="font-medium text-[#1C5D73]">
                Duyệt bởi: {card.approvedByName}
              </span>
            )}
          </div>
        </div>

        {/* Chân modal: Quay lại đúng câu hỏi đang làm không mất dữ liệu */}
        <div className="flex flex-col-reverse gap-2 border-t border-[#DCEBED] bg-[#F7FBFC] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span className="text-[11px] text-[#59747B]">
            Bài đang viết của em vẫn được giữ nguyên.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#2E7D96] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#23657B] sm:w-auto sm:text-xs"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" />
            <span>{returnLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
