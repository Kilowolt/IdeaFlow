import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  Gauge,
  RefreshCw,
  RotateCcw,
  Sliders,
  Users,
  XCircle,
  Zap,
} from 'lucide-react';
import type { AiQuotaConfig, AiQuotaScope, AiUsageDashboardSummary } from '../types.ts';

interface AdminAiUsagePanelProps {
  onLoadAiUsage: () => Promise<AiUsageDashboardSummary>;
  onUpdateAiConfig: (patch: Partial<AiQuotaConfig>) => Promise<AiUsageDashboardSummary>;
  onResetAiCircuit: () => Promise<AiUsageDashboardSummary>;
}

const QUOTA_SCOPE_LABELS: Record<AiQuotaScope, string> = {
  user_hourly: 'Hạn mức giờ người dùng',
  user_daily: 'Hạn mức ngày người dùng',
  app_daily_budget: 'Ngân sách ngày ứng dụng',
  upstream_minute: 'Google RPM/TPM (Retry-After)',
  upstream_daily: 'Google RPD (Cạn hạn mức ngày)',
};

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      day: '2-digit',
      month: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const AdminAiUsagePanel: React.FC<AdminAiUsagePanelProps> = ({
  onLoadAiUsage,
  onUpdateAiConfig,
  onResetAiCircuit,
}) => {
  const [summary, setSummary] = useState<AiUsageDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showConfig, setShowConfig] = useState(false);
  const [draftConfig, setDraftConfig] = useState<AiQuotaConfig | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [resettingCircuit, setResettingCircuit] = useState(false);

  const loadUsage = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await onLoadAiUsage();
      setSummary(data);
      setDraftConfig((prev) => prev || data.config);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể tải thống kê Gemini API từ máy chủ.'
      );
    } finally {
      setLoading(false);
    }
  }, [onLoadAiUsage]);

  useEffect(() => {
    void loadUsage();
  }, [loadUsage]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftConfig || savingConfig) return;
    setSavingConfig(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await onUpdateAiConfig(draftConfig);
      setSummary(updated);
      setDraftConfig(updated.config);
      setNotice('Đã cập nhật cấu hình hạn mức AI (giờ/ngày người dùng & ngân sách ứng dụng).');
      setShowConfig(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật hạn mức AI.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleResetCircuit = async () => {
    if (resettingCircuit) return;
    setResettingCircuit(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await onResetAiCircuit();
      setSummary(updated);
      setNotice('Đã đặt lại trạng thái cầu dao/giãn nhịp Gemini API.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể mở lại kết nối AI.');
    } finally {
      setResettingCircuit(false);
    }
  };

  const quotaBarColor =
    !summary
      ? 'bg-[#2E7D96]'
      : summary.appQuotaUsagePercent >= 95
        ? 'bg-rose-600'
        : summary.appQuotaUsagePercent >= summary.config.warningThresholdPercent
          ? 'bg-amber-500'
          : 'bg-[#2E7D96]';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#12262B]">
            Giám sát Gemini API, Bộ nhớ đệm &amp; Hạn mức Người dùng
          </h2>
          <p className="mt-0.5 text-xs text-[#435D64]">
            Theo dõi tổng yêu cầu Gemini, tỷ lệ tiết kiệm từ cache/chống trùng lặp, hạn mức riêng từng tài khoản và lỗi 429 gần đây.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {summary && (summary.dailyQuotaExhausted || summary.upstreamCooldownUntil) && (
            <button
              type="button"
              onClick={() => void handleResetCircuit()}
              disabled={resettingCircuit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
            >
              <RotateCcw className={`h-3.5 w-3.5 ${resettingCircuit ? 'animate-spin' : ''}`} />
              Mở lại kết nối AI
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (summary) setDraftConfig(summary.config);
              setShowConfig((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#9CC7D4] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C5D73] hover:bg-[#EAF4F6]"
          >
            <Sliders className="h-3.5 w-3.5" />
            {showConfig ? 'Đóng cấu hình hạn mức' : 'Cấu hình hạn mức AI'}
          </button>

          <button
            type="button"
            onClick={() => void loadUsage()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E7D96] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#23657B] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-[#8FC4A3] bg-[#EFF8F2] px-4 py-3 text-xs text-[#2E6B4B]">
          {notice}
        </div>
      )}

      {/* Admin Warnings */}
      {summary && summary.adminWarnings.length > 0 && (
        <div className="space-y-2.5">
          {summary.adminWarnings.map((warn) => {
            const isCritical = warn.severity === 'critical';
            return (
              <div
                key={warn.id}
                className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-xs ${
                  isCritical
                    ? 'border-rose-400 bg-rose-50 text-rose-900'
                    : 'border-amber-300 bg-amber-50 text-amber-900'
                }`}
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{warn.title}</div>
                  <p className="mt-0.5 leading-relaxed opacity-90">{warn.message}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Configurable Quota Form */}
      {showConfig && draftConfig && (
        <form
          onSubmit={handleSaveConfig}
          className="rounded-xl border border-[#8FC1CF] bg-[#F4FAFB] p-5 shadow-xs"
        >
          <div className="border-b border-[#D2E6EA] pb-3">
            <h3 className="font-display text-sm font-semibold text-[#1C5D73]">
              Cấu hình Hạn mức AI trên Máy chủ (Tách biệt khỏi hạn mức Google API)
            </h3>
            <p className="mt-0.5 text-xs text-[#4B646B]">
              Giới hạn theo giờ/ngày cho từng học sinh giúp một người dùng không thể làm cạn hạn mức của cả lớp.
            </p>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block text-xs">
              <span className="font-semibold text-[#1C5D73]">Giới hạn / giờ (học sinh)</span>
              <input
                type="number"
                min={3}
                max={500}
                value={draftConfig.userHourlyLimit}
                onChange={(e) =>
                  setDraftConfig({ ...draftConfig, userHourlyLimit: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border border-[#B8D7E0] bg-white px-3 py-1.5 text-xs text-[#12262B]"
              />
            </label>

            <label className="block text-xs">
              <span className="font-semibold text-[#1C5D73]">Giới hạn / ngày (học sinh)</span>
              <input
                type="number"
                min={5}
                max={2000}
                value={draftConfig.userDailyLimit}
                onChange={(e) =>
                  setDraftConfig({ ...draftConfig, userDailyLimit: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border border-[#B8D7E0] bg-white px-3 py-1.5 text-xs text-[#12262B]"
              />
            </label>

            <label className="block text-xs">
              <span className="font-semibold text-[#1C5D73]">Ngân sách ứng dụng / ngày</span>
              <input
                type="number"
                min={20}
                max={100000}
                value={draftConfig.appDailyQuotaBudget}
                onChange={(e) =>
                  setDraftConfig({ ...draftConfig, appDailyQuotaBudget: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border border-[#B8D7E0] bg-white px-3 py-1.5 text-xs text-[#12262B]"
              />
            </label>

            <label className="block text-xs">
              <span className="font-semibold text-[#1C5D73]">Ngưỡng cảnh báo (%)</span>
              <input
                type="number"
                min={50}
                max={95}
                value={draftConfig.warningThresholdPercent}
                onChange={(e) =>
                  setDraftConfig({
                    ...draftConfig,
                    warningThresholdPercent: Number(e.target.value),
                  })
                }
                className="mt-1 w-full rounded-lg border border-[#B8D7E0] bg-white px-3 py-1.5 text-xs text-[#12262B]"
              />
            </label>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowConfig(false)}
              className="rounded-lg border border-[#B8D7E0] bg-white px-3 py-1.5 text-xs font-semibold text-[#3C5860] hover:bg-[#EFF7F9]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingConfig}
              className="rounded-lg bg-[#2E7D96] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#23657B] disabled:opacity-60"
            >
              {savingConfig ? 'Đang lưu...' : 'Lưu hạn mức'}
            </button>
          </div>
        </form>
      )}

      {!summary ? (
        <div className="rounded-xl border border-[#B8D7E0] bg-white px-6 py-12 text-center text-sm text-[#4B646B]">
          {loading ? 'Đang tải số liệu Gemini API...' : 'Chưa có dữ liệu giám sát AI.'}
        </div>
      ) : (
        <>
          {/* KPI Grid */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-[#B8D7E0] bg-white p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#4B646B]">
                <span>Tổng yêu cầu AI</span>
                <Activity className="h-4 w-4 text-[#2E7D96]" />
              </div>
              <div className="mt-2 font-mono text-2xl font-bold text-[#12262B]">
                {summary.totalRequests}
              </div>
              <div className="mt-1 text-[11px] text-[#4B646B]">
                Gọi thật tới Gemini: <strong className="text-[#1C5D73]">{summary.upstreamGeminiCalls}</strong>
              </div>
            </div>

            <div className="rounded-xl border border-[#8FC4A3] bg-[#F5FBF7] p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#2E6B4B]">
                <span>Thành công / Thất bại</span>
                <CheckCircle2 className="h-4 w-4 text-[#2E6B4B]" />
              </div>
              <div className="mt-2 flex items-baseline gap-2 font-mono text-2xl font-bold text-[#1F5E3B]">
                <span>{summary.successfulRequests}</span>
                <span className="text-sm font-semibold text-rose-700">/ {summary.failedRequests}</span>
              </div>
              <div className="mt-1 text-[11px] text-[#3A6B4F]">
                Lỗi hạn mức (429): <strong>{summary.quotaErrors429}</strong>
              </div>
            </div>

            <div className="rounded-xl border border-[#B8D7E0] bg-[#F4FAFB] p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#1C5D73]">
                <span>Phản hồi từ Cache</span>
                <Database className="h-4 w-4 text-[#2E7D96]" />
              </div>
              <div className="mt-2 font-mono text-2xl font-bold text-[#1C5D73]">
                {summary.cachedResponses}
              </div>
              <div className="mt-1 text-[11px] text-[#4B646B]">
                Chống trùng lặp: <strong>{summary.deduplicatedRequests}</strong> ({summary.cacheSavingsPercent}% tiết kiệm)
              </div>
            </div>

            <div className="rounded-xl border border-[#B8D7E0] bg-white p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#4B646B]">
                <span>Hạn mức ngày còn lại</span>
                <Gauge className="h-4 w-4 text-[#2E7D96]" />
              </div>
              <div className="mt-2 font-mono text-2xl font-bold text-[#12262B]">
                {summary.estimatedRemainingAppQuota}
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E3F0F2]">
                <div
                  className={`h-full transition-all ${quotaBarColor}`}
                  style={{ width: `${Math.min(100, summary.appQuotaUsagePercent)}%` }}
                />
              </div>
              <div className="mt-1 text-[11px] text-[#4B646B]">
                Hôm nay: {summary.upstreamCallsToday}/{summary.appDailyQuotaBudget} ({summary.appQuotaUsagePercent}%)
              </div>
            </div>

            <div className="rounded-xl border border-[#B8D7E0] bg-white p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#4B646B]">
                <span>Trạng thái kết nối AI</span>
                <Zap className="h-4 w-4 text-[#2E7D96]" />
              </div>
              <div className="mt-2 text-sm font-bold text-[#12262B]">
                {summary.dailyQuotaExhausted ? (
                  <span className="text-rose-700">Ngắt ngày (429)</span>
                ) : summary.upstreamCooldownUntil ? (
                  <span className="text-amber-700">Đang giãn nhịp</span>
                ) : (
                  <span className="text-[#2E6B4B]">Hoạt động ổn định</span>
                )}
              </div>
              <div className="mt-1 text-[11px] text-[#4B646B]">
                Học sinh: {summary.config.userHourlyLimit}/giờ · {summary.config.userDailyLimit}/ngày
              </div>
            </div>
          </div>

          {/* Requests Per User Table */}
          <div className="rounded-xl border border-[#B8D7E0] bg-white">
            <div className="flex items-center justify-between border-b border-[#DCECEF] px-4 py-3">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#2E7D96]" />
                <h3 className="text-sm font-semibold text-[#12262B]">
                  Lượt yêu cầu theo người dùng ({summary.requestsByUser.length})
                </h3>
              </div>
              <span className="text-[11px] text-[#4B646B]">
                Cập nhật: {formatTime(summary.generatedAt)}
              </span>
            </div>

            {summary.requestsByUser.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[#4B646B]">
                Chưa ghi nhận lượt gọi AI nào từ người dùng.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F4FAFB] text-[11px] font-semibold text-[#3C5860]">
                    <tr>
                      <th className="px-4 py-2.5">Người dùng</th>
                      <th className="px-3 py-2.5 text-right">Tổng YC</th>
                      <th className="px-3 py-2.5 text-right">Gọi Gemini</th>
                      <th className="px-3 py-2.5 text-right">Cache / Dedup</th>
                      <th className="px-3 py-2.5 text-right">Lỗi</th>
                      <th className="px-3 py-2.5 text-right">Giờ hiện tại</th>
                      <th className="px-3 py-2.5 text-right">Ngày hiện tại</th>
                      <th className="px-4 py-2.5 text-right">Lần cuối</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6F1F3]">
                    {summary.requestsByUser.map((u) => (
                      <tr key={u.uid} className="hover:bg-[#F9FCFD]">
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-[#12262B]">{u.displayName}</div>
                          <div className="text-[11px] text-[#4B646B]">
                            {u.email || u.uid.slice(0, 12)}
                            {u.isStaff ? ' · GV/Admin' : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold text-[#12262B]">
                          {u.totalRequests}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-[#1C5D73]">
                          {u.upstreamCalls}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-[#2E6B4B]">
                          {u.cachedHits} / {u.deduplicatedHits}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-rose-700">
                          {u.failedCalls}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">
                          <span
                            className={
                              u.hourlyUsed >= u.hourlyLimit ? 'font-bold text-rose-700' : 'text-[#12262B]'
                            }
                          >
                            {u.hourlyUsed}/{u.hourlyLimit}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">
                          <span
                            className={
                              u.dailyUsed >= u.dailyLimit ? 'font-bold text-rose-700' : 'text-[#12262B]'
                            }
                          >
                            {u.dailyUsed}/{u.dailyLimit}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right text-[11px] text-[#4B646B]">
                          {formatTime(u.lastRequestAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Endpoint Breakdown + Recent Quota Errors */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-[#B8D7E0] bg-white">
              <div className="border-b border-[#DCECEF] px-4 py-3">
                <h3 className="text-sm font-semibold text-[#12262B]">
                  Phân bổ theo tính năng AI ({summary.requestsByEndpoint.length})
                </h3>
              </div>
              {summary.requestsByEndpoint.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-[#4B646B]">
                  Chưa có yêu cầu nào được ghi nhận.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F4FAFB] text-[11px] font-semibold text-[#3C5860]">
                      <tr>
                        <th className="px-4 py-2">Endpoint</th>
                        <th className="px-2 py-2 text-right">Tổng</th>
                        <th className="px-2 py-2 text-right">Gemini</th>
                        <th className="px-2 py-2 text-right">Cache</th>
                        <th className="px-3 py-2 text-right">429</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6F1F3]">
                      {summary.requestsByEndpoint.map((ep) => (
                        <tr key={ep.endpoint}>
                          <td className="px-4 py-2 font-mono text-[11px] text-[#1C5D73]">
                            {ep.endpoint.replace('/api/ai/', '')}
                          </td>
                          <td className="px-2 py-2 text-right font-mono">{ep.totalRequests}</td>
                          <td className="px-2 py-2 text-right font-mono font-semibold text-[#12262B]">
                            {ep.upstreamCalls}
                          </td>
                          <td className="px-2 py-2 text-right font-mono text-[#2E6B4B]">
                            {ep.cachedHits + ep.deduplicatedHits}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-rose-700">
                            {ep.quotaErrors}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[#B8D7E0] bg-white">
              <div className="flex items-center gap-2 border-b border-[#DCECEF] px-4 py-3">
                <XCircle className="h-4 w-4 text-rose-600" />
                <h3 className="text-sm font-semibold text-[#12262B]">
                  Lỗi hạn mức (HTTP 429) gần đây ({summary.recentQuotaErrors.length})
                </h3>
              </div>
              {summary.recentQuotaErrors.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-[#2E6B4B]">
                  Chưa ghi nhận lỗi hạn mức 429 nào.
                </div>
              ) : (
                <div className="max-h-72 divide-y divide-[#E6F1F3] overflow-y-auto">
                  {summary.recentQuotaErrors.map((item) => (
                    <div key={item.id} className="px-4 py-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-rose-800">
                          {QUOTA_SCOPE_LABELS[item.quotaScope] || item.quotaScope}
                        </span>
                        <span className="font-mono text-[11px] text-[#4B646B]">
                          {formatTime(item.timestamp)}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#4B646B]">
                        <span className="font-mono text-[#1C5D73]">
                          {item.endpoint.replace('/api/ai/', '')}
                        </span>
                        {item.accountHint ? ` · ${item.accountHint}` : ''}
                        {item.retryAfterSeconds ? ` · Chờ ${item.retryAfterSeconds}s` : ''}
                      </div>
                      <p className="mt-1 text-[11px] text-[#2F4A52]">{item.friendlyMessage}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
