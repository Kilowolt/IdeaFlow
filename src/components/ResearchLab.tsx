import React, { useMemo, useState } from 'react';
import { Download, Plus, Search } from 'lucide-react';
import type { ResearchSummary } from '../types.ts';

interface ResearchLabProps {
  research: ResearchSummary;
  onLogTrial: (payload: {
    participantCode: string;
    cohort: 'treatment' | 'control';
    topicCategory: string;
    preScore: number;
    postScore: number;
    thesisScore: number;
    evidenceScore: number;
    counterargumentScore: number;
    rebuttalScore: number;
    socraticProbesAnswered: number;
    mapNodesCreated: number;
    independentRevisions: number;
    studentAuthoredPercent: number;
  }) => Promise<void>;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function round1(val: number): number {
  return Number(val.toFixed(1));
}

export const ResearchLab: React.FC<ResearchLabProps> = ({ research, onLogTrial }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [showLogForm, setShowLogForm] = useState(false);

  const [participantCode, setParticipantCode] = useState('HS-09');
  const [topicCategory, setTopicCategory] = useState('Chính sách Đô thị');
  const [preScore, setPreScore] = useState(64);
  const [postScore, setPostScore] = useState(85);
  const [counterargumentScore, setCounterargumentScore] = useState(3.6);
  const [socraticProbesAnswered, setSocraticProbesAnswered] = useState(5);
  const [independentRevisions, setIndependentRevisions] = useState(4);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const filteredTrials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return research.trials;
    return research.trials.filter(
      (t) =>
        t.participantCode.toLowerCase().includes(q) ||
        t.topicCategory.toLowerCase().includes(q)
    );
  }, [research.trials, searchQuery]);

  const overallStats = useMemo(() => {
    const trials = research.trials;
    const n = trials.length;
    if (n === 0) {
      return {
        n: 0,
        meanPre: 0,
        meanPost: 0,
        meanGain: 0,
        meanCounterargumentScore: 0,
        meanAuthorshipPercent: 0,
        meanIndependentRevisions: 0,
        meanMapNodes: 0,
        meanSocraticProbes: 0,
      };
    }
    const meanPre = trials.reduce((s, r) => s + r.preScore, 0) / n;
    const meanPost = trials.reduce((s, r) => s + r.postScore, 0) / n;
    return {
      n,
      meanPre: round1(meanPre),
      meanPost: round1(meanPost),
      meanGain: round1(meanPost - meanPre),
      meanCounterargumentScore: round1(
        trials.reduce((s, r) => s + r.counterargumentScore, 0) / n
      ),
      meanAuthorshipPercent: round1(
        trials.reduce((s, r) => s + r.studentAuthoredPercent, 0) / n
      ),
      meanIndependentRevisions: round1(
        trials.reduce((s, r) => s + r.independentRevisions, 0) / n
      ),
      meanMapNodes: round1(trials.reduce((s, r) => s + r.mapNodesCreated, 0) / n),
      meanSocraticProbes: round1(
        trials.reduce((s, r) => s + r.socraticProbesAnswered, 0) / n
      ),
    };
  }, [research.trials]);

  const dimensionAverages = useMemo(() => {
    const trials = research.trials;
    const len = trials.length || 1;
    return {
      thesis: trials.reduce((s, r) => s + r.thesisScore, 0) / len,
      evidence: trials.reduce((s, r) => s + r.evidenceScore, 0) / len,
      counter: trials.reduce((s, r) => s + r.counterargumentScore, 0) / len,
      rebuttal: trials.reduce((s, r) => s + r.rebuttalScore, 0) / len,
    };
  }, [research.trials]);

  const handleSubmitTrial = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    const clamp4 = (val: number) => Math.max(1, Math.min(4, Number(val.toFixed(1))));
    try {
      await onLogTrial({
        participantCode,
        cohort: 'treatment',
        topicCategory,
        preScore,
        postScore,
        thesisScore: clamp4(postScore / 23),
        evidenceScore: clamp4(postScore / 24),
        counterargumentScore: clamp4(counterargumentScore),
        rebuttalScore: clamp4(counterargumentScore - 0.1),
        socraticProbesAnswered,
        mapNodesCreated: 5,
        independentRevisions,
        studentAuthoredPercent: 100,
      });
      setShowLogForm(false);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Không thể lưu mẫu nghiên cứu.');
    } finally {
      setSubmitting(false);
    }
  };

  const scoreToY = (score: number) => {
    const clamped = Math.max(50, Math.min(100, score));
    return 220 - ((clamped - 50) / 50) * 180;
  };

  const handleExportCsv = () => {
    const headers = [
      'Ma_Hoc_Sinh',
      'Linh_Vuc_Chu_De',
      'Diem_Dau_Vao',
      'Diem_Dau_Ra',
      'Muc_Tang_Diem',
      'Diem_Luan_Diem',
      'Diem_Dan_Chung',
      'Diem_Phan_Bien',
      'Diem_Bac_Bo',
      'So_Cau_Hoi_Socrates_Da_Tra_Loi',
      'So_Nut_Ban_Do_Da_Tao',
      'So_Lan_Tu_Sua_Bai',
      'Ty_Le_Hoc_Sinh_Tu_Viet_Phan_Tram',
      'Thoi_Gian_Ghi_Nhan',
    ];

    const rows = research.trials.map((t) =>
      [
        escapeCsvCell(t.participantCode),
        escapeCsvCell(t.topicCategory),
        escapeCsvCell(t.preScore),
        escapeCsvCell(t.postScore),
        escapeCsvCell(t.postScore - t.preScore),
        escapeCsvCell(t.thesisScore),
        escapeCsvCell(t.evidenceScore),
        escapeCsvCell(t.counterargumentScore),
        escapeCsvCell(t.rebuttalScore),
        escapeCsvCell(t.socraticProbesAnswered),
        escapeCsvCell(t.mapNodesCreated),
        escapeCsvCell(t.independentRevisions),
        escapeCsvCell(t.studentAuthoredPercent),
        escapeCsvCell(t.recordedAt),
      ].join(',')
    );

    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ideaflow-du-lieu-nghien-cuu.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-6">
      {/* Tiêu đề */}
      <div className="mb-6 flex flex-col gap-4 border-b border-[#B7D4DB] pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B646B]">
            <span className="font-semibold text-[#1C5D73]">Nghiên cứu Khoa học Sư phạm</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono font-semibold text-[#2E6B4B] tabular-nums">
              Tổng mẫu N = {overallStats.n} học sinh
            </span>
            <span aria-hidden="true">·</span>
            <span>Đo lường Tiền kiểm / Hậu kiểm (Pre-Post)</span>
          </div>
          <h1 className="mt-1 font-display text-2xl font-semibold text-[#12262B]">
            Nghiên cứu Khoa học &amp; Đo lường Tiến bộ
          </h1>
          <p className="mt-1 text-xs text-[#435D64]">
            Theo dõi mức tăng điểm, chiều sâu phản biện và tỷ lệ tự viết của học sinh qua Rubric.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setShowLogForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#82B896] bg-[#EAF5EE] px-4 py-2 text-xs font-semibold text-[#2E6B4B] shadow-xs transition-colors hover:bg-[#DCEEE2] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Ghi nhận mẫu đo lường
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#2E7D96] to-[#4A9369] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-all hover:brightness-105 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Xuất dữ liệu CSV
          </button>
        </div>
      </div>

      {/* Biểu mẫu nhập quan sát mới */}
      {showLogForm && (
        <form
          onSubmit={handleSubmitTrial}
          className="mb-6 rounded-xl border border-[#A5CBD6] bg-white p-5 text-[#172B30] shadow-[0_8px_24px_rgba(46,125,150,0.08)]"
        >
          <div className="mb-3 text-sm font-semibold text-[#1C5D73]">
            Nhập Kết quả Đo lường Năng lực Mới
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <div>
              <label className="block text-xs font-medium text-[#3C5860]">Mã HS</label>
              <input
                type="text"
                value={participantCode}
                onChange={(e) => setParticipantCode(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#B7D4DB] bg-[#F9FCFC] px-2.5 py-1.5 font-mono text-xs text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3C5860]">Lĩnh vực đề tài</label>
              <input
                type="text"
                value={topicCategory}
                onChange={(e) => setTopicCategory(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#B7D4DB] bg-[#F9FCFC] px-2.5 py-1.5 text-xs text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3C5860]">Điểm đầu vào</label>
              <input
                type="number"
                min={0}
                max={100}
                value={preScore}
                onChange={(e) => setPreScore(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-[#B7D4DB] bg-[#F9FCFC] px-2.5 py-1.5 font-mono text-xs text-[#172B30] tabular-nums focus:border-[#2E7D96] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3C5860]">Điểm đầu ra</label>
              <input
                type="number"
                min={0}
                max={100}
                value={postScore}
                onChange={(e) => setPostScore(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-[#B7D4DB] bg-[#F9FCFC] px-2.5 py-1.5 font-mono text-xs text-[#172B30] tabular-nums focus:border-[#2E7D96] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3C5860]">Phản biện (1-4)</label>
              <input
                type="number"
                min={1}
                max={4}
                step={0.1}
                value={counterargumentScore}
                onChange={(e) => setCounterargumentScore(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-[#B7D4DB] bg-[#F9FCFC] px-2.5 py-1.5 font-mono text-xs text-[#172B30] tabular-nums focus:border-[#2E7D96] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3C5860]">Câu hỏi / Lần sửa</label>
              <div className="mt-1 flex gap-1">
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={socraticProbesAnswered}
                  onChange={(e) => setSocraticProbesAnswered(Number(e.target.value))}
                  className="w-1/2 rounded-lg border border-[#B7D4DB] bg-[#F9FCFC] px-2 py-1.5 font-mono text-xs text-[#172B30] tabular-nums focus:border-[#2E7D96] focus:outline-none"
                  title="Số câu hỏi Socrates đã trả lời"
                />
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={independentRevisions}
                  onChange={(e) => setIndependentRevisions(Number(e.target.value))}
                  className="w-1/2 rounded-lg border border-[#B7D4DB] bg-[#F9FCFC] px-2 py-1.5 font-mono text-xs text-[#172B30] tabular-nums focus:border-[#2E7D96] focus:outline-none"
                  title="Số lần tự sửa bài"
                />
              </div>
            </div>
          </div>
          {submitError && (
            <div className="mt-3 rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs text-rose-800">
              {submitError}
            </div>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowLogForm(false)}
              className="rounded-lg border border-[#B7D4DB] bg-white px-3 py-1.5 text-xs font-medium text-[#3C5860] hover:bg-[#F3F9FA]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-gradient-to-r from-[#2E7D96] to-[#4A9369] px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:brightness-105"
            >
              {submitting ? 'Đang lưu...' : 'Lưu mẫu nghiên cứu'}
            </button>
          </div>
        </form>
      )}

      {/* Hàng 4 chỉ số trọng tâm thống nhất cho toàn bộ học sinh */}
      <div className="mb-8 grid grid-cols-1 divide-y divide-[#D2E6EA] overflow-hidden rounded-xl border border-[#9CC7D4] bg-white text-[#172B30] shadow-[0_8px_28px_rgba(46,125,150,0.08)] sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
        <div className="bg-[#F5FAFB] p-5">
          <div className="text-xs font-medium text-[#4B646B]">Mức tăng điểm trung bình</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-[#1C5D73] tabular-nums">
            +{overallStats.meanGain} điểm
          </div>
          <div className="mt-1 font-mono text-xs text-[#59747B] tabular-nums">
            {overallStats.meanPre} → {overallStats.meanPost} (N = {overallStats.n})
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-[#4B646B]">Điểm Hậu kiểm Trung bình</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-[#2B434A] tabular-nums">
            {overallStats.meanPost}/100
          </div>
          <div className="mt-1 font-mono text-xs text-[#59747B] tabular-nums">
            Đầu vào: {overallStats.meanPre}/100
          </div>
        </div>

        <div className="bg-[#F5FAFB] p-5">
          <div className="text-xs font-medium text-[#4B646B]">Chiều sâu Phản biện (1–4)</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-[#2E7D96] tabular-nums">
            {overallStats.meanCounterargumentScore}/4
          </div>
          <div className="mt-1 text-xs text-[#59747B] tabular-nums">
            {overallStats.meanMapNodes} nút bản đồ · {overallStats.meanSocraticProbes} câu hỏi
          </div>
        </div>

        <div className="bg-[#F4FAF6] p-5">
          <div className="text-xs font-medium text-[#4B646B]">Tỷ lệ Tự viết</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-[#2E6B4B] tabular-nums">
            {overallStats.meanAuthorshipPercent}%
          </div>
          <div className="mt-1 text-xs text-[#59747B] tabular-nums">
            {overallStats.meanIndependentRevisions} lần tự sửa/đề tài
          </div>
        </div>
      </div>

      {/* Biểu đồ khoa học */}
      <div className="mb-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Biểu đồ tăng trưởng Pre-Post */}
        <div className="rounded-xl border border-[#B7D4DB] bg-white p-5 text-[#172B30] shadow-xs lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[#12262B]">
                Tiến bộ Đầu vào → Đầu ra
              </h2>
              <p className="text-xs text-[#4B646B]">
                Điểm từng học sinh và đường trung bình (thang 100)
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-[#1C5D73]">
                <span className="inline-block h-0.5 w-4 bg-[#2E7D96]" />
                Trung bình chung
              </span>
            </div>
          </div>

          <svg
            viewBox="0 0 460 255"
            className="mt-4 w-full"
            role="img"
            aria-label="Biểu đồ tiến bộ điểm đầu vào và đầu ra"
          >
            {[50, 60, 70, 80, 90, 100].map((tick) => {
              const y = scoreToY(tick);
              return (
                <g key={tick}>
                  <line x1={52} y1={y} x2={420} y2={y} stroke="#E1ECEE" strokeWidth={1} />
                  <text
                    x={42}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-[#59747B] font-mono text-[10px]"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            <text
              x={125}
              y={244}
              textAnchor="middle"
              className="fill-[#3C5860] text-[11px] font-medium"
            >
              Bài Tiền kiểm (Pre)
            </text>
            <text
              x={355}
              y={244}
              textAnchor="middle"
              className="fill-[#3C5860] text-[11px] font-medium"
            >
              Bài Hậu kiểm (Post)
            </text>

            {research.trials.map((t) => (
              <line
                key={t.id}
                x1={125}
                y1={scoreToY(t.preScore)}
                x2={355}
                y2={scoreToY(t.postScore)}
                stroke="#5DA4BA"
                strokeWidth={1.35}
                opacity={0.45}
              />
            ))}

            {/* Đường trung bình toàn bộ học sinh */}
            {overallStats.n > 0 && (
              <>
                <line
                  x1={125}
                  y1={scoreToY(overallStats.meanPre)}
                  x2={355}
                  y2={scoreToY(overallStats.meanPost)}
                  stroke="#2E7D96"
                  strokeWidth={3.5}
                />
                <circle
                  cx={125}
                  cy={scoreToY(overallStats.meanPre)}
                  r={9}
                  fill="#5DA4BA"
                  opacity={0.25}
                />
                <circle cx={125} cy={scoreToY(overallStats.meanPre)} r={5.5} fill="#2E7D96" />
                <circle
                  cx={355}
                  cy={scoreToY(overallStats.meanPost)}
                  r={10}
                  fill="#6BA87D"
                  opacity={0.28}
                />
                <circle cx={355} cy={scoreToY(overallStats.meanPost)} r={6} fill="#4A9369" />
                <text
                  x={369}
                  y={scoreToY(overallStats.meanPost) + 4}
                  className="fill-[#2E6B4B] font-mono text-[12px] font-bold"
                >
                  {overallStats.meanPost}
                </text>
              </>
            )}
          </svg>
        </div>

        {/* 4 tiêu chí năng lực lập luận */}
        <div className="relative overflow-hidden rounded-xl border border-[#A3CEB2] bg-white p-6 text-[#172B30] shadow-[0_8px_28px_rgba(74,147,105,0.08)] lg:col-span-6">
          <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-[#68A880] to-[#4B97B0]" />
          <h2 className="font-display text-lg font-semibold text-[#12262B]">
            Điểm Trung bình 4 Tiêu chí Năng lực Lập luận (Thang 1–4)
          </h2>
          <p className="text-xs text-[#4B646B]">
            Tổng hợp điểm đánh giá Rubric trên 4 tiêu chí cốt lõi của toàn bộ bài học sinh
          </p>

          <div className="mt-5 space-y-4">
            {[
              {
                label: 'Tính rõ ràng của Luận điểm chính',
                score: dimensionAverages.thesis,
              },
              {
                label: 'Tích hợp Dẫn chứng thực tiễn',
                score: dimensionAverages.evidence,
              },
              {
                label: 'Đối thoại & Chiều sâu Phản biện',
                score: dimensionAverages.counter,
              },
              {
                label: 'Lập luận Nhân quả & Bác bỏ',
                score: dimensionAverages.rebuttal,
              },
            ].map((dim) => (
              <div key={dim.label}>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#172B30]">{dim.label}</span>
                  <span className="font-mono font-semibold text-[#1C5D73] tabular-nums">
                    {dim.score.toFixed(2)} / 4.00
                  </span>
                </div>
                <div className="mt-1.5">
                  <div className="h-2.5 w-full overflow-hidden rounded-sm bg-[#E5F0F1]">
                    <div
                      className="h-full bg-gradient-to-r from-[#3E8FA8] to-[#569F74]"
                      style={{ width: `${Math.min(100, (dim.score / 4) * 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 border-t border-[#DCEBED] pt-4 text-xs leading-relaxed text-[#3C5860]">
            <span className="font-semibold text-[#2E6B4B]">Tổng quan quá trình viết:</span> Trung bình mỗi học sinh xây dựng{' '}
            <span className="font-mono font-bold text-[#1C5D73] tabular-nums">
              {overallStats.meanMapNodes}
            </span>{' '}
            nút lập luận, tự sửa bài{' '}
            <span className="font-mono font-bold text-[#1C5D73] tabular-nums">
              {overallStats.meanIndependentRevisions}
            </span>{' '}
            lần và đạt tỷ lệ tự chủ ngôn từ{' '}
            <span className="font-mono font-bold text-[#2E6B4B] tabular-nums">
              {overallStats.meanAuthorshipPercent}%
            </span>
            .
          </div>
        </div>
      </div>

      {/* Bảng dữ liệu chi tiết từng học sinh */}
      <div className="overflow-hidden rounded-xl border border-[#A5CBD6] bg-white text-[#172B30] shadow-[0_8px_24px_rgba(46,125,150,0.08)]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DCEBED] px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#12262B]">
              Bảng Dữ liệu Mẫu Nghiên cứu ({filteredTrials.length})
            </h2>
            <p className="text-xs text-[#4B646B]">
              Tổng hợp dữ liệu đo lường cùng các bài chấm Rubric trực tiếp từ mục Phản hồi Giáo viên
            </p>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[#4B7E8E]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã HS hoặc lĩnh vực..."
              className="rounded-lg border border-[#A5CBD6] bg-white py-1.5 pr-3 pl-8 text-xs text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#DCEBED] bg-[#F3F9FA] text-[#1C5D73]">
                <th className="px-5 py-3 font-semibold">Mã HS</th>
                <th className="px-4 py-3 font-semibold">Lĩnh vực đề tài</th>
                <th className="px-4 py-3 text-right font-semibold">Đầu vào</th>
                <th className="px-4 py-3 text-right font-semibold">Đầu ra</th>
                <th className="px-4 py-3 text-right font-semibold">Tăng</th>
                <th className="px-4 py-3 text-right font-semibold">Nút bản đồ</th>
                <th className="px-4 py-3 text-right font-semibold">Câu hỏi</th>
                <th className="px-4 py-3 text-right font-semibold">Tự sửa</th>
                <th className="px-5 py-3 text-right font-semibold">Tự viết</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9F2F2]">
              {filteredTrials.map((row) => {
                const gain = row.postScore - row.preScore;
                return (
                  <tr key={row.id} className="transition-colors hover:bg-[#F5FAFA]">
                    <td className="px-5 py-3 font-mono font-semibold text-[#12262B] tabular-nums">
                      {row.participantCode}
                    </td>
                    <td className="px-4 py-3 text-[#2C444B]">{row.topicCategory}</td>
                    <td className="px-4 py-3 text-right font-mono text-[#59747B] tabular-nums">
                      {row.preScore}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-[#12262B] tabular-nums">
                      {row.postScore}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-[#2E6B4B] tabular-nums">
                      +{gain}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#3C5860] tabular-nums">
                      {row.mapNodesCreated}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#3C5860] tabular-nums">
                      {row.socraticProbesAnswered}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#3C5860] tabular-nums">
                      {row.independentRevisions}
                    </td>
                    <td className="px-5 py-3 text-right font-mono font-semibold text-[#2E6B4B] tabular-nums">
                      {row.studentAuthoredPercent}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
