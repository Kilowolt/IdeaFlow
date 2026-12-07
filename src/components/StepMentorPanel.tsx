import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  CheckCircle2,
  Compass,
  GitBranch,
  HelpCircle,
  Maximize2,
  Plus,
  RefreshCw,
  Scale,
  SearchCheck,
  Sparkles,
} from 'lucide-react';
import {
  STANCE_GROUPS,
  TRIAL_LIMITS,
  type EssayProject,
  type NodeType,
  type StanceGroup,
  type StepMentorAnalysis,
  type StepMentorContradiction,
  type StepMentorDoubt,
  type StepMentorSourceCheck,
} from '../types.ts';
import { ZoomedBoxModal } from './ZoomedBoxModal.tsx';

interface StepMentorPanelProps {
  project: EssayProject;
  draftText: string;
  analysis: StepMentorAnalysis | null;
  loading: boolean;
  error: string | null;
  autoFollow: boolean;
  isTrialMode?: boolean;
  trialAiCallsUsed?: number;
  onToggleAutoFollow: (enabled: boolean) => void;
  onRunAnalysis: (recentAction: string) => Promise<void>;
  onAddDefenseNode?: (nodeType: NodeType, title: string, reasoning: string) => Promise<void>;
  onSwitchStanceGroup?: (nextStance: StanceGroup) => Promise<void>;
  onOpenArgumentMap: () => void;
}

type MentorZoomTarget =
  | { kind: 'contradiction'; item: StepMentorContradiction }
  | { kind: 'doubt'; item: StepMentorDoubt }
  | { kind: 'source'; item: StepMentorSourceCheck }
  | null;

const STEPS = [
  { num: 1, short: 'Luận điểm' },
  { num: 2, short: 'Dẫn chứng' },
  { num: 3, short: 'Phản biện' },
  { num: 4, short: 'Hoàn chỉnh' },
] as const;

export const StepMentorPanel: React.FC<StepMentorPanelProps> = ({
  project,
  draftText,
  analysis,
  loading,
  error,
  autoFollow,
  isTrialMode = false,
  trialAiCallsUsed = 0,
  onToggleAutoFollow,
  onRunAnalysis,
  onAddDefenseNode,
  onSwitchStanceGroup,
  onOpenArgumentMap,
}) => {
  const [activeSection, setActiveSection] = useState<'all' | 'contradictions' | 'doubts' | 'sources'>('all');
  const [zoomTarget, setZoomTarget] = useState<MentorZoomTarget>(null);
  const [defenseText, setDefenseText] = useState('');
  const [defenseNodeType, setDefenseNodeType] = useState<NodeType>('evidence');
  const [defenseTitle, setDefenseTitle] = useState('');
  const [addingNode, setAddingNode] = useState(false);
  const [switchingStance, setSwitchingStance] = useState(false);
  const [nodeActionError, setNodeActionError] = useState<string | null>(null);
  const [nodeAddedNotice, setNodeAddedNotice] = useState<string | null>(null);

  const isCompleted = project.status === 'completed';
  const isSubmitted = project.status === 'ready_for_review';
  const trialAiExhausted = isTrialMode && trialAiCallsUsed >= TRIAL_LIMITS.maxAiCalls;
  const trialNodesExhausted = isTrialMode && project.nodes.length >= TRIAL_LIMITS.maxNodes;

  // Theo dõi bước trực tiếp theo dữ liệu thật của học sinh (không tốn lượt AI)
  const localLiveTracker = useMemo(() => {
    const hasThesis = project.nodes.some((n) => n.type === 'thesis' || n.type === 'proposition');
    const hasClaimOrEvidence = project.nodes.some(
      (n) => n.type === 'claim' || n.type === 'evidence'
    );
    const hasCounterOrRebuttal = project.nodes.some(
      (n) => n.type === 'counterargument' || n.type === 'rebuttal'
    );
    const wordCount = draftText.trim().split(/\s+/).filter(Boolean).length;

    let step: 1 | 2 | 3 | 4 = 1;
    if (hasThesis && hasClaimOrEvidence && hasCounterOrRebuttal && wordCount >= 40) {
      step = 4;
    } else if (hasThesis && (hasCounterOrRebuttal || wordCount >= 40)) {
      step = 3;
    } else if (hasThesis && (hasClaimOrEvidence || wordCount >= 15)) {
      step = 2;
    }

    const vagueSourceMatches = draftText.match(
      /(nhiều người|một số nghiên cứu|theo thống kê|các chuyên gia|người ta nói|trên mạng|ai cũng biết)/gi
    );
    const evidenceNodesWithoutCitation = project.nodes.filter(
      (n) =>
        n.type === 'evidence' &&
        !/(\d{4}|%|báo cáo|khảo sát|nghiên cứu|tổ chức|bộ |viện |đại học|http)/i.test(
          `${n.title} ${n.reasoning} ${n.warrantNote ?? ''}`
        )
    );
    const unaddressedCounter =
      project.nodes.some((n) => n.type === 'counterargument') &&
      !project.nodes.some((n) => n.type === 'rebuttal');

    const localSignals: string[] = [];
    if (!project.stanceGroup) {
      localSignals.push('Chưa chọn quan điểm (Đồng tình / Phản đối / Trung lập) ở phía trên.');
    }
    if (unaddressedCounter) {
      localSignals.push('Đã có Phản biện nhưng chưa có nút Bác bỏ.');
    }
    if (evidenceNodesWithoutCitation.length > 0) {
      localSignals.push(
        `${evidenceNodesWithoutCitation.length} nút Dẫn chứng chưa ghi rõ nguồn hoặc năm.`
      );
    }
    if (vagueSourceMatches && vagueSourceMatches.length > 0) {
      localSignals.push(`Cụm từ "${vagueSourceMatches[0]}" còn chung chung, nên nêu nguồn rõ hơn.`);
    }
    if (!hasCounterOrRebuttal && wordCount >= 25) {
      localSignals.push('Chưa có góc nhìn phản biện cho luận điểm chính.');
    }

    return {
      step,
      wordCount,
      localSignals,
    };
  }, [project.nodes, project.stanceGroup, draftText]);

  const effectiveStep = analysis?.currentStep.stepNumber ?? localLiveTracker.step;
  const effectiveProgress =
    analysis?.currentStep.progressPercent ?? localLiveTracker.step * 25;

  const openZoom = (target: MentorZoomTarget) => {
    setZoomTarget(target);
    setDefenseText('');
    setNodeActionError(null);
    setNodeAddedNotice(null);
    if (target?.kind === 'contradiction') {
      setDefenseNodeType('rebuttal');
      setDefenseTitle('Làm rõ để tránh mâu thuẫn');
    } else if (target?.kind === 'doubt') {
      setDefenseNodeType('counterargument');
      setDefenseTitle(target.item.doubtAngle.slice(0, 48));
    } else if (target?.kind === 'source') {
      setDefenseNodeType('evidence');
      setDefenseTitle('Bổ sung nguồn kiểm chứng');
    }
  };

  const handleSaveDefenseAsNode = async () => {
    if (!onAddDefenseNode || !defenseText.trim() || isCompleted || trialNodesExhausted) return;
    setAddingNode(true);
    setNodeActionError(null);
    setNodeAddedNotice(null);
    try {
      await onAddDefenseNode(
        defenseNodeType,
        defenseTitle.trim() || 'Ý bổ sung từ Trợ lý phản biện',
        defenseText.trim()
      );
      setNodeAddedNotice('Đã thêm ý tưởng giải trình của em vào Bản đồ Lập luận.');
      setDefenseText('');
    } catch (err) {
      setNodeActionError(
        err instanceof Error ? err.message : 'Không thể thêm nút mới vào bản đồ.'
      );
    } finally {
      setAddingNode(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Thanh theo dõi 4 bước làm bài */}
      <div className="rounded-xl border border-[#B7D4DB] bg-white p-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1C5D73]">
            <Compass className="h-3.5 w-3.5 text-[#2E7D96]" />
            <span>
              Bước {effectiveStep}/4:{' '}
              <span className="text-[#2E6B4B]">
                {analysis?.currentStep.stepLabel ?? STEPS[effectiveStep - 1].short}
              </span>
            </span>
          </div>
          <span className="font-mono text-xs font-semibold text-[#2E7D96] tabular-nums">
            {effectiveProgress}%
          </span>
        </div>

        <div className="mt-2.5 grid grid-cols-4 gap-1">
          {STEPS.map((s) => {
            const done = effectiveStep > s.num;
            const current = effectiveStep === s.num;
            return (
              <div
                key={s.num}
                className={`rounded-md border px-1.5 py-1 text-center transition-colors ${
                  current
                    ? 'border-[#2E7D96] bg-[#EDF6F8] text-[#12262B]'
                    : done
                      ? 'border-[#8FC4A3] bg-[#EFF8F2] text-[#2E6B4B]'
                      : 'border-[#DCEBED] bg-[#F9FCFC] text-[#6E8991]'
                }`}
              >
                <div className="truncate text-[11px] font-medium">
                  {s.num}. {s.short}
                </div>
              </div>
            );
          })}
        </div>

        {/* Chế độ tự động theo dõi từng bước */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E4F0F0] pt-2.5">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#3C5860]">
            <input
              type="checkbox"
              checked={autoFollow}
              onChange={(e) => onToggleAutoFollow(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[#9CC7D4] accent-[#2E7D96]"
            />
            <span>
              Tự động soi khi lưu{isTrialMode ? ' (1 lượt AI)' : ''}
            </span>
          </label>

          <button
            type="button"
            disabled={loading || trialAiExhausted}
            onClick={() => {
              void onRunAnalysis('Kiểm tra mâu thuẫn, đặt nghi vấn và chất vấn nguồn');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E7D96] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#23657B] disabled:opacity-55 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading
              ? 'Đang soi bài...'
              : trialAiExhausted
                ? 'Hết lượt AI'
                : 'Soi lập luận'}
          </button>
        </div>

        {localLiveTracker.localSignals.length > 0 && (
          <div className="mt-2.5 space-y-1 rounded-lg border border-[#E5CFA6] bg-[#FCF9F2] px-3 py-2 text-xs text-[#6E471B]">
            <div className="flex items-center gap-1.5 font-semibold text-[#9A6324]">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              Gợi ý nhanh:
            </div>
            <ul className="list-disc space-y-0.5 pl-4 leading-snug">
              {localLiveTracker.localSignals.map((sig, idx) => (
                <li key={idx}>{sig}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
          {error}
        </div>
      )}

      {!analysis ? (
        <div className="rounded-xl border border-dashed border-[#A5CBD6] bg-[#F2F9FA] px-4 py-4 text-center text-xs leading-relaxed text-[#435D64]">
          Nhấn <span className="font-semibold text-[#1C5D73]">Soi lập luận</span> để AI kiểm tra mâu thuẫn, nguồn dẫn chứng và độ khớp quan điểm.
        </div>
      ) : (
        <div className="space-y-3.5">
          {/* Nhận định bước hiện tại & Độ nhất quán */}
          <div className="rounded-xl border border-[#A5CBD6] bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${
                  analysis.consistencyStatus === 'contradiction'
                    ? 'border-rose-300 bg-rose-50 text-rose-800'
                    : analysis.consistencyStatus === 'tension'
                      ? 'border-[#D9B67D] bg-[#FCF9F2] text-[#9A6324]'
                      : 'border-[#8FC4A3] bg-[#EFF8F2] text-[#2E6B4B]'
                }`}
              >
                {analysis.consistencyStatus === 'contradiction' ? (
                  <AlertTriangle className="h-3.5 w-3.5" />
                ) : analysis.consistencyStatus === 'tension' ? (
                  <Scale className="h-3.5 w-3.5" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                {analysis.consistencyStatus === 'contradiction'
                  ? 'Phát hiện tự mâu thuẫn'
                  : analysis.consistencyStatus === 'tension'
                    ? 'Có điểm dễ tự mâu thuẫn'
                    : 'Lập trường đang nhất quán'}
              </span>
              <span className="font-mono text-[11px] text-[#59747B] tabular-nums">
                {new Date(analysis.analyzedAt).toLocaleTimeString('vi-VN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>

            <p className="mt-2.5 text-xs leading-relaxed text-[#243B41]">
              {analysis.currentStep.stepAssessment}
            </p>
            <div className="mt-2 rounded-lg border border-[#CFE5D7] bg-[#F4FAF6] px-3 py-2 text-xs text-[#2E6B4B]">
              <span className="font-semibold">Bước tiếp theo gợi ý: </span>
              {analysis.currentStep.nextStepHint}
            </div>
          </div>

          {/* Kiểm tra Khớp Nhóm Quan Điểm (Đồng tình / Phản đối / Trung lập) */}
          {analysis.stanceCheck && (
            <div
              className={`rounded-xl border p-4 shadow-xs ${
                !analysis.stanceCheck.isAligned
                  ? analysis.stanceCheck.warningSeverity === 'wrong_group'
                    ? 'border-rose-300 bg-rose-50 text-rose-950'
                    : 'border-[#D9B67D] bg-[#FCF9F2] text-[#6E471B]'
                  : 'border-[#8FC4A3] bg-[#EFF8F2] text-[#1F4E35]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  {!analysis.stanceCheck.isAligned ? (
                    <AlertTriangle
                      className={`h-4 w-4 shrink-0 ${
                        analysis.stanceCheck.warningSeverity === 'wrong_group'
                          ? 'text-rose-700'
                          : 'text-[#9A6324]'
                      }`}
                    />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2E6B4B]" />
                  )}
                  <span>{analysis.stanceCheck.warningTitle}</span>
                </div>
                <span className="text-[11px] font-semibold opacity-90">
                  Đang chọn: {STANCE_GROUPS[analysis.stanceCheck.declaredStance].shortLabel}
                  {analysis.stanceCheck.detectedStance !== 'unclear'
                    ? ` · AI nhận diện: ${STANCE_GROUPS[analysis.stanceCheck.detectedStance].shortLabel}`
                    : ''}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed">
                {analysis.stanceCheck.warningMessage}
              </p>
              <p className="mt-1 text-[11px] font-medium opacity-90">
                Gợi ý: {analysis.stanceCheck.suggestedAction}
              </p>
              {!analysis.stanceCheck.isAligned &&
                analysis.stanceCheck.detectedStance !== 'unclear' &&
                analysis.stanceCheck.detectedStance !== analysis.stanceCheck.declaredStance &&
                onSwitchStanceGroup &&
                !isCompleted &&
                !isSubmitted && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={switchingStance}
                      onClick={() => {
                        const targetStance = analysis.stanceCheck?.detectedStance;
                        if (
                          targetStance === 'agree' ||
                          targetStance === 'disagree' ||
                          targetStance === 'neutral'
                        ) {
                          setSwitchingStance(true);
                          void onSwitchStanceGroup(targetStance).finally(() => {
                            setSwitchingStance(false);
                          });
                        }
                      }}
                      className="rounded-lg bg-[#2E7D96] px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#23657B] disabled:opacity-50"
                    >
                      {switchingStance
                        ? 'Đang đổi nhóm...'
                        : `Đổi sang ${STANCE_GROUPS[analysis.stanceCheck.detectedStance].label}`}
                    </button>
                  </div>
                )}
            </div>
          )}

          {/* Bộ lọc nhóm phân tích */}
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#B7D4DB] bg-[#E3F0F2] p-1">
            {[
              { id: 'all' as const, label: 'Tất cả' },
              {
                id: 'contradictions' as const,
                label: `Mâu thuẫn (${analysis.contradictions.length})`,
              },
              {
                id: 'doubts' as const,
                label: `Nghi vấn (${analysis.pointDoubts.length})`,
              },
              {
                id: 'sources' as const,
                label: `Nguồn tin (${analysis.sourceChecks.length})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSection(tab.id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                  activeSection === tab.id
                    ? 'bg-[#2E7D96] font-semibold text-white shadow-xs'
                    : 'text-[#3C5860] hover:text-[#172B30]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* 1. Kiểm tra tự mâu thuẫn */}
          {(activeSection === 'all' || activeSection === 'contradictions') && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1C5D73]">
                <Scale className="h-3.5 w-3.5" />
                <span>Rà soát Mâu thuẫn Nội tại</span>
              </div>
              {analysis.contradictions.length === 0 ? (
                <div className="rounded-lg border border-[#A3CEB2] bg-[#EFF8F2] px-3.5 py-2.5 text-xs text-[#2E6B4B]">
                  Chưa phát hiện ý nào tự mâu thuẫn với luận điểm chính của em ở bước này.
                </div>
              ) : (
                analysis.contradictions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openZoom({ kind: 'contradiction', item })}
                    className={`block w-full rounded-lg border p-3.5 text-left transition-colors ${
                      item.severity === 'critical'
                        ? 'border-rose-300 bg-rose-50/70 hover:bg-rose-50'
                        : 'border-[#D9B67D] bg-[#FCF9F2] hover:bg-[#F8F1E2]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                      <span
                        className={
                          item.severity === 'critical' ? 'text-rose-800' : 'text-[#9A6324]'
                        }
                      >
                        {item.severity === 'critical'
                          ? 'Xung đột trực tiếp trong lập luận'
                          : 'Điểm dễ gây mâu thuẫn'}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#4B7E8E]">
                        <Maximize2 className="h-3 w-3" />
                        Phóng to
                      </span>
                    </div>
                    <div className="mt-1.5 space-y-1 text-xs text-[#172B30]">
                      <div>
                        <span className="font-semibold text-[#1C5D73]">Ý 1: </span>
                        {item.pointA}
                      </div>
                      <div>
                        <span className="font-semibold text-[#9A6324]">Ý 2: </span>
                        {item.pointB}
                      </div>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#435D64]">
                      {item.explanation}
                    </p>
                    <p className="mt-2 rounded-md border border-[#DCEBED] bg-white px-2.5 py-1.5 text-xs font-medium text-[#12262B]">
                      {item.resolutionQuestion}
                    </p>
                  </button>
                ))
              )}
            </div>
          )}

          {/* 2. Đặt nghi vấn vào luận điểm */}
          {(activeSection === 'all' || activeSection === 'doubts') && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1C5D73]">
                <HelpCircle className="h-3.5 w-3.5" />
                <span>Câu hỏi Hoài nghi Luận điểm của Em</span>
              </div>
              {analysis.pointDoubts.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openZoom({ kind: 'doubt', item })}
                  className="block w-full rounded-lg border border-[#9CC7D4] bg-white p-3.5 text-left transition-colors hover:border-[#2E7D96] hover:bg-[#F5FAFA]"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-[#9A6324]">{item.doubtAngle}</span>
                    <span className="inline-flex items-center gap-1 font-medium text-[#4B7E8E]">
                      <Maximize2 className="h-3 w-3" />
                      Phóng to
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-[#4B646B]">
                    Nhắm vào: <span className="font-medium text-[#172B30]">{item.targetClaim}</span>
                  </div>
                  <p className="mt-1.5 text-sm font-medium leading-snug text-[#12262B]">
                    {item.question}
                  </p>
                </button>
              ))}
            </div>
          )}

          {/* 3. Chất vấn nguồn tin & dẫn chứng */}
          {(activeSection === 'all' || activeSection === 'sources') && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#2E6B4B]">
                <SearchCheck className="h-3.5 w-3.5" />
                <span>Chất vấn Nguồn & Độ tin cậy Dẫn chứng</span>
              </div>
              {analysis.sourceChecks.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openZoom({ kind: 'source', item })}
                  className="block w-full rounded-lg border border-[#8FC4A3] bg-[#F4FAF6] p-3.5 text-left transition-colors hover:bg-[#EAF5EE]"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 font-semibold text-[#2E6B4B]">
                      <BookMarked className="h-3 w-3" />
                      {item.credibilityRisk}
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-[#4B7E8E]">
                      <Maximize2 className="h-3 w-3" />
                      Phóng to
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-[#3C5860]">
                    Chứng cứ: <span className="font-medium text-[#12262B]">{item.sourceOrEvidence}</span>
                  </div>
                  <p className="mt-1.5 text-sm font-medium leading-snug text-[#12262B]">
                    {item.question}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Hộp phóng to chi tiết & trả lời bảo vệ quan điểm */}
      <ZoomedBoxModal
        isOpen={Boolean(zoomTarget)}
        onClose={() => setZoomTarget(null)}
        accentTone={
          zoomTarget?.kind === 'source'
            ? 'leaf'
            : zoomTarget?.kind === 'contradiction'
              ? 'amber'
              : 'sea'
        }
        kicker={
          zoomTarget?.kind === 'contradiction'
            ? 'Trợ lý Kiểm tra Mâu thuẫn Nội tại'
            : zoomTarget?.kind === 'doubt'
              ? `Đặt nghi vấn luận điểm · ${zoomTarget.item.doubtAngle}`
              : zoomTarget?.kind === 'source'
                ? `Chất vấn nguồn dẫn chứng · ${zoomTarget.item.credibilityRisk}`
                : ''
        }
        title={
          zoomTarget?.kind === 'contradiction'
            ? zoomTarget.item.resolutionQuestion
            : zoomTarget?.kind === 'doubt'
              ? zoomTarget.item.question
              : zoomTarget?.kind === 'source'
                ? zoomTarget.item.question
                : ''
        }
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setZoomTarget(null);
                onOpenArgumentMap();
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2E7D96] hover:underline"
            >
              <GitBranch className="h-3.5 w-3.5" />
              Mở Bản đồ Lập luận
            </button>
            {onAddDefenseNode && (
              <button
                type="button"
                disabled={
                  addingNode || !defenseText.trim() || isCompleted || trialNodesExhausted
                }
                onClick={() => void handleSaveDefenseAsNode()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#4A9369] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3A7B56] disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" />
                {addingNode
                  ? 'Đang thêm vào bản đồ...'
                  : trialNodesExhausted
                    ? `Đã đạt ${TRIAL_LIMITS.maxNodes}/${TRIAL_LIMITS.maxNodes} nút dùng thử`
                    : 'Lưu câu trả lời thành nút Bản đồ'}
              </button>
            )}
          </div>
        }
      >
        {zoomTarget?.kind === 'contradiction' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#B7D4DB] bg-[#F5FAFA] p-4">
                <div className="text-xs font-semibold text-[#1C5D73]">Ý thứ nhất của em</div>
                <p className="mt-1.5 text-sm leading-relaxed text-[#172B30]">
                  {zoomTarget.item.pointA}
                </p>
              </div>
              <div className="rounded-xl border border-[#D9B67D] bg-[#FCF9F2] p-4">
                <div className="text-xs font-semibold text-[#9A6324]">Ý đang xung đột</div>
                <p className="mt-1.5 text-sm leading-relaxed text-[#172B30]">
                  {zoomTarget.item.pointB}
                </p>
              </div>
            </div>
            <p className="text-sm leading-relaxed text-[#243B41]">{zoomTarget.item.explanation}</p>
          </div>
        )}

        {zoomTarget?.kind === 'doubt' && (
          <div className="rounded-xl border border-[#B7D4DB] bg-[#F5FAFA] p-4">
            <div className="text-xs font-semibold text-[#1C5D73]">Luận điểm đang bị đặt nghi vấn</div>
            <p className="mt-1.5 text-base leading-relaxed text-[#172B30]">
              {zoomTarget.item.targetClaim}
            </p>
          </div>
        )}

        {zoomTarget?.kind === 'source' && (
          <div className="rounded-xl border border-[#A3CEB2] bg-[#EFF8F2] p-4">
            <div className="text-xs font-semibold text-[#2E6B4B]">Nguồn hoặc dẫn chứng cần kiểm chứng</div>
            <p className="mt-1.5 text-base leading-relaxed text-[#172B30]">
              {zoomTarget.item.sourceOrEvidence}
            </p>
          </div>
        )}

        {onAddDefenseNode && (
          <div className="mt-5 space-y-3 border-t border-[#DCEBED] pt-4">
            <div className="text-xs font-semibold text-[#1C5D73]">
              Tự giải trình hoặc bổ sung nguồn kiểm chứng (đưa thẳng lên Bản đồ Lập luận)
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <select
                value={defenseNodeType}
                onChange={(e) => setDefenseNodeType(e.target.value as NodeType)}
                className="rounded-lg border border-[#A5CBD6] bg-white px-3 py-2 text-xs text-[#172B30]"
              >
                <option value="proposition">Luận đề</option>
                <option value="thesis">Luận điểm chính</option>
                <option value="evidence">Dẫn chứng & Nguồn</option>
                <option value="rebuttal">Bác bỏ / Làm rõ</option>
                <option value="counterargument">Phản biện</option>
                <option value="claim">Luận cứ</option>
              </select>
              <input
                type="text"
                value={defenseTitle}
                onChange={(e) => setDefenseTitle(e.target.value)}
                placeholder="Tiêu đề ngắn gọn cho nút mới"
                className="rounded-lg border border-[#A5CBD6] bg-white px-3 py-2 text-xs text-[#172B30] sm:col-span-2"
              />
            </div>
            <textarea
              rows={3}
              value={defenseText}
              onChange={(e) => setDefenseText(e.target.value)}
              placeholder="Viết câu trả lời bảo vệ quan điểm, điều chỉnh phạm vi luận điểm hoặc trích dẫn nguồn rõ ràng..."
              className="w-full rounded-xl border border-[#9CC7D4] bg-[#F9FCFC] p-3.5 text-sm leading-relaxed text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
            />
            {nodeActionError && <p className="text-xs text-rose-700">{nodeActionError}</p>}
            {nodeAddedNotice && <p className="text-xs font-medium text-[#2E6B4B]">{nodeAddedNotice}</p>}
          </div>
        )}
      </ZoomedBoxModal>
    </div>
  );
};
