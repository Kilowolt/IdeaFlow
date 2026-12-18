import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Filter,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Unlock,
} from 'lucide-react';
import type {
  RiskLevel,
  SecurityDashboardSummary,
  SecurityEventCategory,
  SecurityTelemetryRecord,
  SecurityThresholdsConfig,
} from '../types.ts';

interface AdminSecurityDashboardProps {
  onLoadDashboard: (filters: {
    window: SecurityDashboardSummary['window'];
    category: SecurityEventCategory | 'all';
    risk: RiskLevel | 'all';
    search: string;
  }) => Promise<{
    dashboard: SecurityDashboardSummary;
    records: SecurityTelemetryRecord[];
  }>;
  onUpdateThresholds: (
    patch: Partial<SecurityThresholdsConfig>
  ) => Promise<SecurityThresholdsConfig>;
  onClearUserChallenge: (uid: string) => Promise<void>;
}

const WINDOW_OPTIONS: Array<{ value: SecurityDashboardSummary['window']; label: string }> = [
  { value: '15m', label: '15 phút qua' },
  { value: '1h', label: '1 giờ qua' },
  { value: '24h', label: '24 giờ qua' },
  { value: '7d', label: '7 ngày qua' },
  { value: '30d', label: '30 ngày qua' },
  { value: 'all', label: 'Toàn bộ' },
];

const CATEGORY_OPTIONS: Array<{ value: SecurityEventCategory | 'all'; label: string }> = [
  { value: 'all', label: 'Tất cả danh mục' },
  { value: 'auth_success', label: 'Xác thực thành công' },
  { value: 'auth_failure', label: 'Xác thực thất bại' },
  { value: 'cross_account_alert', label: 'Cảnh báo đa tài khoản' },
  { value: 'velocity_alert', label: 'Cảnh báo tốc độ đăng nhập' },
  { value: 'step_up_challenge', label: 'Xác minh bổ sung' },
  { value: 'rate_limit', label: 'Giới hạn tần suất (429)' },
  { value: 'unauthorized_access', label: 'Truy cập trái phép Admin' },
  { value: 'admin_action', label: 'Hành động Quản trị' },
];

const RISK_OPTIONS: Array<{ value: RiskLevel | 'all'; label: string }> = [
  { value: 'all', label: 'Mọi mức rủi ro' },
  { value: 'critical', label: 'Nghiêm trọng (80–100)' },
  { value: 'high', label: 'Cao (60–79)' },
  { value: 'medium', label: 'Trung bình (30–59)' },
  { value: 'low', label: 'Thấp (0–29)' },
];

const RISK_META: Record<RiskLevel, { label: string; textClass: string; borderClass: string; bgClass: string }> = {
  low: {
    label: 'Thấp',
    textClass: 'text-[#2E6B4B]',
    borderClass: 'border-[#8FC4A3]',
    bgClass: 'bg-[#EFF8F2]',
  },
  medium: {
    label: 'Trung bình',
    textClass: 'text-[#9A6324]',
    borderClass: 'border-[#D9B67D]',
    bgClass: 'bg-[#FCF9F2]',
  },
  high: {
    label: 'Cao',
    textClass: 'text-rose-700',
    borderClass: 'border-rose-300',
    bgClass: 'bg-rose-50',
  },
  critical: {
    label: 'Nghiêm trọng',
    textClass: 'text-rose-900',
    borderClass: 'border-rose-500',
    bgClass: 'bg-rose-100',
  },
};

const CATEGORY_LABELS: Record<SecurityEventCategory, string> = {
  auth_success: 'Đăng nhập OK',
  auth_failure: 'Đăng nhập lỗi',
  velocity_alert: 'Tốc độ cao',
  cross_account_alert: 'Đa tài khoản',
  step_up_challenge: 'Xác minh bổ sung',
  rate_limit: 'Giới hạn tần suất',
  unauthorized_access: 'Truy cập trái phép',
  admin_action: 'Hành động Admin',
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

export const AdminSecurityDashboard: React.FC<AdminSecurityDashboardProps> = ({
  onLoadDashboard,
  onUpdateThresholds,
  onClearUserChallenge,
}) => {
  const [windowFilter, setWindowFilter] = useState<SecurityDashboardSummary['window']>('24h');
  const [categoryFilter, setCategoryFilter] = useState<SecurityEventCategory | 'all'>('all');
  const [riskFilter, setRiskFilter] = useState<RiskLevel | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [dashboard, setDashboard] = useState<SecurityDashboardSummary | null>(null);
  const [records, setRecords] = useState<SecurityTelemetryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const [showConfig, setShowConfig] = useState(false);
  const [draftThresholds, setDraftThresholds] = useState<SecurityThresholdsConfig | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await onLoadDashboard({
        window: windowFilter,
        category: categoryFilter,
        risk: riskFilter,
        search: searchQuery,
      });
      setDashboard(res.dashboard);
      setRecords(res.records);
      setDraftThresholds((prev) => prev || res.dashboard.thresholds);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải dữ liệu giám sát bảo mật từ máy chủ.'
      );
    } finally {
      setLoading(false);
    }
  }, [onLoadDashboard, windowFilter, categoryFilter, riskFilter, searchQuery]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveThresholds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftThresholds) return;
    setSavingConfig(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await onUpdateThresholds(draftThresholds);
      setDraftThresholds(updated);
      setNotice('Đã cập nhật ngưỡng giám sát tốc độ đăng nhập và đánh giá rủi ro trên máy chủ.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu cấu hình ngưỡng bảo mật.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleClearChallenge = async (uid: string, label: string) => {
    setBusyUid(uid);
    setError(null);
    setNotice(null);
    try {
      await onClearUserChallenge(uid);
      setNotice(`Đã mở khóa yêu cầu xác minh bổ sung cho tài khoản "${label}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể mở khóa xác minh bổ sung.');
    } finally {
      setBusyUid(null);
    }
  };

  const challengedAccounts = records.filter((r) => r.requiresAdditionalVerification);

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#12262B]">
            Trung tâm Giám sát Xác thực &amp; Rủi ro Đa tài khoản
          </h2>
          <p className="mt-0.5 text-xs text-[#435D64]">
            Theo dõi tốc độ đăng nhập nguyên tử trên máy chủ, đánh giá rủi ro đa tín hiệu và nhật ký sự kiện bảo mật (chỉ dành cho Quản trị viên).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (dashboard) setDraftThresholds(dashboard.thresholds);
              setShowConfig((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#9CC7D4] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C5D73] hover:bg-[#EAF4F6]"
          >
            <Sliders className="h-3.5 w-3.5" />
            {showConfig ? 'Đóng cấu hình ngưỡng' : 'Ngưỡng phát hiện'}
          </button>

          <button
            type="button"
            onClick={() => void loadData()}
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

      {/* Configurable Thresholds Editor */}
      {showConfig && draftThresholds && (
        <form
          onSubmit={handleSaveThresholds}
          className="rounded-xl border border-[#8FC1CF] bg-[#F4FAFB] p-5 shadow-xs"
        >
          <div className="border-b border-[#D2E6EA] pb-3">
            <h3 className="font-display text-sm font-semibold text-[#1C5D73]">
              Cấu hình Ngưỡng Phát hiện Tốc độ &amp; Rủi ro (Lưu trên máy chủ)
            </h3>
            <p className="mt-0.5 text-xs text-[#4B646B]">
              Hệ thống không khóa vĩnh viễn tài khoản chỉ dựa trên IP; khi vượt ngưỡng rủi ro sẽ kích hoạt xác minh bổ sung hoặc giới hạn tần suất tạm thời.
            </p>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block text-xs">
              <span className="font-semibold text-[#1C5D73]">Cửa sổ trượt (giây)</span>
              <input
                type="number"
                min={60}
                max={3600}
                value={draftThresholds.windowSeconds}
                onChange={(e) =>
                  setDraftThresholds({ ...draftThresholds, windowSeconds: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border border-[#A5CBD6] bg-white px-3 py-1.5 font-mono text-sm text-[#12262B]"
              />
            </label>
            <label className="block text-xs">
              <span className="font-semibold text-[#1C5D73]">Tài khoản tối đa / Thiết bị</span>
              <input
                type="number"
                min={2}
                max={50}
                value={draftThresholds.maxUniqueAccountsPerDeviceWindow}
                onChange={(e) =>
                  setDraftThresholds({
                    ...draftThresholds,
                    maxUniqueAccountsPerDeviceWindow: Number(e.target.value),
                  })
                }
                className="mt-1 w-full rounded-lg border border-[#A5CBD6] bg-white px-3 py-1.5 font-mono text-sm text-[#12262B]"
              />
            </label>
            <label className="block text-xs">
              <span className="font-semibold text-[#1C5D73]">Tài khoản tối đa / IP</span>
              <input
                type="number"
                min={3}
                max={200}
                value={draftThresholds.maxUniqueAccountsPerIpWindow}
                onChange={(e) =>
                  setDraftThresholds({
                    ...draftThresholds,
                    maxUniqueAccountsPerIpWindow: Number(e.target.value),
                  })
                }
                className="mt-1 w-full rounded-lg border border-[#A5CBD6] bg-white px-3 py-1.5 font-mono text-sm text-[#12262B]"
              />
            </label>
            <label className="block text-xs">
              <span className="font-semibold text-[#1C5D73]">Lượt đăng nhập / Thiết bị</span>
              <input
                type="number"
                min={4}
                max={200}
                value={draftThresholds.maxAuthAttemptsPerDeviceWindow}
                onChange={(e) =>
                  setDraftThresholds({
                    ...draftThresholds,
                    maxAuthAttemptsPerDeviceWindow: Number(e.target.value),
                  })
                }
                className="mt-1 w-full rounded-lg border border-[#A5CBD6] bg-white px-3 py-1.5 font-mono text-sm text-[#12262B]"
              />
            </label>
            <label className="block text-xs">
              <span className="font-semibold text-[#1C5D73]">Thất bại tối đa / Cửa sổ</span>
              <input
                type="number"
                min={3}
                max={50}
                value={draftThresholds.maxFailedAttemptsPerActorWindow}
                onChange={(e) =>
                  setDraftThresholds({
                    ...draftThresholds,
                    maxFailedAttemptsPerActorWindow: Number(e.target.value),
                  })
                }
                className="mt-1 w-full rounded-lg border border-[#A5CBD6] bg-white px-3 py-1.5 font-mono text-sm text-[#12262B]"
              />
            </label>
            <label className="block text-xs">
              <span className="font-semibold text-[#1C5D73]">Giới hạn tần suất / Phút</span>
              <input
                type="number"
                min={5}
                max={600}
                value={draftThresholds.rateLimitMaxRequestsPerMinute}
                onChange={(e) =>
                  setDraftThresholds({
                    ...draftThresholds,
                    rateLimitMaxRequestsPerMinute: Number(e.target.value),
                  })
                }
                className="mt-1 w-full rounded-lg border border-[#A5CBD6] bg-white px-3 py-1.5 font-mono text-sm text-[#12262B]"
              />
            </label>
            <label className="block text-xs">
              <span className="font-semibold text-[#1C5D73]">Ngưỡng điểm Step-Up (35–95)</span>
              <input
                type="number"
                min={35}
                max={95}
                value={draftThresholds.stepUpRiskThreshold}
                onChange={(e) =>
                  setDraftThresholds({
                    ...draftThresholds,
                    stepUpRiskThreshold: Number(e.target.value),
                  })
                }
                className="mt-1 w-full rounded-lg border border-[#A5CBD6] bg-white px-3 py-1.5 font-mono text-sm text-[#12262B]"
              />
            </label>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={savingConfig}
                className="w-full rounded-lg bg-[#4A9369] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3A7B56] disabled:opacity-60"
              >
                {savingConfig ? 'Đang lưu...' : 'Lưu ngưỡng bảo mật'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* KPI Metrics Strip */}
      {dashboard && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
            <div className="rounded-xl border border-[#B7D4DB] bg-white p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#4B646B]">
                <Activity className="h-3.5 w-3.5 text-[#2E7D96]" />
                Lượt xác thực
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold text-[#12262B] tabular-nums">
                {dashboard.stats.totalAuthEvents}
              </div>
              <div className="mt-1 text-[11px] text-[#59747B] tabular-nums">
                {dashboard.stats.successCount} OK · {dashboard.stats.failureCount} lỗi
              </div>
            </div>

            <div className="rounded-xl border border-[#B7D4DB] bg-white p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#4B646B]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#4A9369]" />
                Tỉ lệ thất bại
              </div>
              <div
                className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                  dashboard.stats.failureRatio >= 0.4 ? 'text-rose-700' : 'text-[#2E6B4B]'
                }`}
              >
                {Math.round(dashboard.stats.failureRatio * 100)}%
              </div>
              <div className="mt-1 text-[11px] text-[#59747B]">
                {dashboard.stats.uniqueAccountsActive} tài khoản · {dashboard.stats.uniqueDevicesActive} thiết bị
              </div>
            </div>

            <div className="rounded-xl border border-[#B7D4DB] bg-white p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#4B646B]">
                <AlertTriangle className="h-3.5 w-3.5 text-[#9A6324]" />
                Cảnh báo nghi ngờ
              </div>
              <div
                className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                  dashboard.stats.suspiciousEventCount > 0 ? 'text-rose-700' : 'text-[#12262B]'
                }`}
              >
                {dashboard.stats.suspiciousEventCount}
              </div>
              <div className="mt-1 text-[11px] text-[#59747B] tabular-nums">
                Nghiêm trọng: {dashboard.riskDistribution.critical} · Cao: {dashboard.riskDistribution.high}
              </div>
            </div>

            <div className="rounded-xl border border-[#B7D4DB] bg-white p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#4B646B]">
                <Lock className="h-3.5 w-3.5 text-[#9A6324]" />
                Chờ xác minh Step-Up
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold text-[#9A6324] tabular-nums">
                {dashboard.stats.activeChallengesCount}
              </div>
              <div className="mt-1 text-[11px] text-[#59747B]">
                Không khóa vĩnh viễn theo IP
              </div>
            </div>

            <div className="rounded-xl border border-[#B7D4DB] bg-white p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#4B646B]">
                <Clock className="h-3.5 w-3.5 text-[#2E7D96]" />
                Chạm Rate Limit
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold text-[#12262B] tabular-nums">
                {dashboard.stats.rateLimitHits}
              </div>
              <div className="mt-1 text-[11px] text-[#59747B]">
                Bộ đếm nguyên tử máy chủ
              </div>
            </div>

            <div className="rounded-xl border border-[#B7D4DB] bg-white p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#4B646B]">
                <ShieldAlert className="h-3.5 w-3.5 text-rose-700" />
                Chặn trái phép Admin
              </div>
              <div
                className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                  dashboard.stats.unauthorizedAttempts > 0 ? 'text-rose-700' : 'text-[#2E6B4B]'
                }`}
              >
                {dashboard.stats.unauthorizedAttempts}
              </div>
              <div className="mt-1 text-[11px] text-[#59747B]">
                Xác thực vai trò ở backend
              </div>
            </div>
          </div>

          {/* Pending Step-Up Verification Accounts */}
          {challengedAccounts.length > 0 && (
            <div className="rounded-xl border border-[#D9B67D] bg-[#FCF9F2] p-5">
              <h3 className="font-display text-sm font-semibold text-[#8B581E]">
                Tài khoản đang yêu cầu xác minh bổ sung ({challengedAccounts.length})
              </h3>
              <div className="mt-3 divide-y divide-[#EBDCB9]">
                {challengedAccounts.map((rec) => (
                  <div
                    key={rec.uid}
                    className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-[#12262B]">
                        {rec.displayName || rec.uid}
                      </span>{' '}
                      {rec.email && (
                        <span className="font-mono text-[#1C5D73]">({rec.email})</span>
                      )}
                      <span className="mx-1.5 text-[#7E989F]">·</span>
                      <span className="font-mono font-semibold text-rose-700">
                        Điểm rủi ro: {rec.riskScore ?? 0}/100
                      </span>
                      <div className="mt-0.5 text-[11px] text-[#6E471B]">
                        {rec.challenge?.reason || rec.flagReason}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyUid === rec.uid}
                      onClick={() =>
                        void handleClearChallenge(rec.uid, rec.displayName || rec.email || rec.uid)
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-[#8FC4A3] bg-white px-3 py-1.5 text-xs font-semibold text-[#2E6B4B] hover:bg-[#EFF8F2] disabled:opacity-50"
                    >
                      <Unlock className="h-3.5 w-3.5" />
                      Mở khóa xác minh
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Two-Column: Active Security Alerts + High-Velocity Devices */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="rounded-xl border border-[#A5CBD6] bg-white p-5 lg:col-span-7">
              <div className="flex items-center justify-between border-b border-[#DCEBED] pb-3">
                <h3 className="font-display text-sm font-semibold text-[#12262B]">
                  Cảnh báo Bảo mật &amp; Hoạt động Đáng ngờ ({dashboard.alerts.length})
                </h3>
                <span className="text-[11px] text-[#59747B]">
                  Phân loại rủi ro thời gian thực
                </span>
              </div>

              {dashboard.alerts.length === 0 ? (
                <div className="flex items-center gap-2 py-8 text-xs text-[#2E6B4B]">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Không phát hiện cảnh báo bảo mật đáng ngờ trong khung thời gian đã chọn.</span>
                </div>
              ) : (
                <div className="mt-3 max-h-80 divide-y divide-[#EEF5F6] overflow-y-auto pr-1">
                  {dashboard.alerts.slice(0, 12).map((alert) => {
                    const meta = RISK_META[alert.riskLevel];
                    return (
                      <div key={alert.id} className="py-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${meta.borderClass} ${meta.bgClass} ${meta.textClass}`}
                            >
                              {meta.label} · {alert.riskScore}
                            </span>
                            <span className="font-semibold text-[#12262B]">
                              {CATEGORY_LABELS[alert.category]}
                            </span>
                            <span className="font-mono text-[11px] text-[#1C5D73]">
                              {alert.accountHint || alert.uid || 'ẩn danh'}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-[#59747B] tabular-nums">
                            {formatTime(alert.timestamp)}
                          </span>
                        </div>
                        <p className="mt-1 text-[#435D64]">{alert.actionTaken}</p>
                        {alert.signals.length > 0 && (
                          <div className="mt-1 text-[11px] text-[#59747B]">
                            {alert.signals.map((s) => s.detail).join(' · ')}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[#A5CBD6] bg-white p-5 lg:col-span-5">
              <div className="flex items-center justify-between border-b border-[#DCEBED] pb-3">
                <h3 className="font-display text-sm font-semibold text-[#12262B]">
                  Thiết bị có Tần suất Xác thực Cao
                </h3>
                <span className="text-[11px] text-[#59747B]">Đa tín hiệu (không chỉ IP)</span>
              </div>

              {dashboard.topVelocityActors.length === 0 ? (
                <div className="py-8 text-xs text-[#59747B]">
                  Chưa có dữ liệu thiết bị trong khung thời gian này.
                </div>
              ) : (
                <div className="mt-3 max-h-80 divide-y divide-[#EEF5F6] overflow-y-auto">
                  {dashboard.topVelocityActors.map((actor) => {
                    const meta = RISK_META[actor.riskLevel];
                    return (
                      <div
                        key={actor.actorKey}
                        className="flex items-center justify-between gap-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-[#12262B]">{actor.label}</div>
                          <div className="mt-0.5 text-[11px] text-[#59747B] tabular-nums">
                            {actor.attemptsInWindow} lượt · {actor.uniqueAccountsInWindow} tài khoản ·{' '}
                            {actor.failedAttemptsInWindow} lỗi
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${meta.borderClass} ${meta.bgClass} ${meta.textClass}`}
                        >
                          {meta.label} ({actor.maxRiskScore})
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Filterable Security Event Log Table */}
          <div className="overflow-hidden rounded-xl border border-[#A5CBD6] bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCEBED] bg-[#F7FBFA] px-5 py-4">
              <div className="flex items-center gap-2">
                <Filter className="h-4 w-4 text-[#2E7D96]" />
                <h3 className="font-display text-sm font-semibold text-[#12262B]">
                  Nhật ký Sự kiện Bảo mật ({dashboard.events.length})
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[#4B7E8E]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm sự kiện, IP, thiết bị..."
                    className="w-48 rounded-lg border border-[#A5CBD6] bg-white py-1.5 pr-2.5 pl-8 text-xs text-[#12262B] focus:border-[#2E7D96] focus:outline-none"
                  />
                </div>

                <select
                  aria-label="Lọc theo thời gian"
                  value={windowFilter}
                  onChange={(e) =>
                    setWindowFilter(e.target.value as SecurityDashboardSummary['window'])
                  }
                  className="rounded-lg border border-[#A5CBD6] bg-white px-2.5 py-1.5 text-xs font-medium text-[#12262B]"
                >
                  {WINDOW_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Lọc theo danh mục sự kiện"
                  value={categoryFilter}
                  onChange={(e) =>
                    setCategoryFilter(e.target.value as SecurityEventCategory | 'all')
                  }
                  className="rounded-lg border border-[#A5CBD6] bg-white px-2.5 py-1.5 text-xs font-medium text-[#12262B]"
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Lọc theo mức rủi ro"
                  value={riskFilter}
                  onChange={(e) => setRiskFilter(e.target.value as RiskLevel | 'all')}
                  className="rounded-lg border border-[#A5CBD6] bg-white px-2.5 py-1.5 text-xs font-medium text-[#12262B]"
                >
                  {RISK_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {dashboard.events.length === 0 ? (
              <div className="px-6 py-10 text-center text-xs text-[#59747B]">
                Không có sự kiện bảo mật nào khớp bộ lọc hiện tại.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#DCEBED] text-left text-xs">
                  <thead className="bg-[#F9FCFC] text-[11px] font-semibold text-[#4B646B]">
                    <tr>
                      <th className="px-4 py-2.5">Thời gian</th>
                      <th className="px-4 py-2.5">Danh mục &amp; Sự kiện</th>
                      <th className="px-4 py-2.5">Rủi ro</th>
                      <th className="px-4 py-2.5">Tài khoản / Thiết bị / IP</th>
                      <th className="px-4 py-2.5">Xử lý của máy chủ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF5F6]">
                    {dashboard.events.map((ev) => {
                      const meta = RISK_META[ev.riskLevel];
                      return (
                        <tr key={ev.id} className="hover:bg-[#F7FBFA]">
                          <td className="px-4 py-3 font-mono text-[11px] whitespace-nowrap text-[#59747B] tabular-nums">
                            {formatTime(ev.timestamp)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#12262B]">
                              {CATEGORY_LABELS[ev.category]}
                            </div>
                            <div className="font-mono text-[11px] text-[#59747B]">
                              {ev.eventType}
                            </div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`inline-block rounded border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${meta.borderClass} ${meta.bgClass} ${meta.textClass}`}
                            >
                              {meta.label} · {ev.riskScore}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-mono text-[11px] text-[#1C5D73]">
                              {ev.accountHint || ev.uid || '—'}
                            </div>
                            <div className="text-[11px] text-[#59747B]">
                              {ev.deviceLabel} · IP {ev.ip}
                            </div>
                          </td>
                          <td className="max-w-xs px-4 py-3 text-[#243B41]">
                            <div>{ev.actionTaken}</div>
                            {ev.signals.length > 0 && (
                              <div className="mt-0.5 text-[11px] text-[#59747B]">
                                {ev.signals.map((s) => s.label).join(' · ')}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
