import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Gauge,
  GraduationCap,
  Laptop,
  RefreshCw,
  Search,
  Shield,
  ShieldPlus,
  Unlock,
  UserCheck,
  UserX,
  Wifi,
} from 'lucide-react';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  approveStudentAccount,
  createAdminAccountViaSecondaryApp,
  grantAdminRole,
  grantTeacherRole,
  rejectStudentAccount,
  revokeAdminRole,
  revokeTeacherRole,
  setAdminPermission,
} from '../services/firestoreService.ts';
import {
  type AdminPermission,
  type AiQuotaConfig,
  type AiUsageDashboardSummary,
  type ApprovalStatus,
  type BlockedTargetRecord,
  type RiskLevel,
  type SecurityDashboardSummary,
  type SecurityEventCategory,
  type SecurityTelemetryRecord,
  type SecurityThresholdsConfig,
  type UserProfile,
} from '../types.ts';
import { RoleTitleBadge } from './RoleTitleBadge.tsx';
import { lazyWithRetry } from '../utils/lazyWithRetry.ts';

const AdminSecurityDashboard = lazyWithRetry(() =>
  import('./AdminSecurityDashboard.tsx').then((m) => ({ default: m.AdminSecurityDashboard }))
);
const AdminAiUsagePanel = lazyWithRetry(() =>
  import('./AdminAiUsagePanel.tsx').then((m) => ({ default: m.AdminAiUsagePanel }))
);

interface AdminApprovalConsoleProps {
  currentAdminUid: string;
  currentAdminName?: string;
  currentAdminEmail: string;
  users: UserProfile[];
  telemetryByUid: Record<string, SecurityTelemetryRecord>;
  blockedIps: BlockedTargetRecord[];
  blockedDevices: BlockedTargetRecord[];
  onBlockTarget: (type: 'ip' | 'device', target: string, reason: string) => Promise<void>;
  onUnblockTarget: (type: 'ip' | 'device', target: string) => Promise<void>;
  onRefreshTelemetry: () => Promise<void>;
  onLoadSecurityDashboard: (filters: {
    window: SecurityDashboardSummary['window'];
    category: SecurityEventCategory | 'all';
    risk: RiskLevel | 'all';
    search: string;
  }) => Promise<{
    dashboard: SecurityDashboardSummary;
    records: SecurityTelemetryRecord[];
  }>;
  onUpdateSecurityThresholds: (
    patch: Partial<SecurityThresholdsConfig>
  ) => Promise<SecurityThresholdsConfig>;
  onClearUserChallenge: (uid: string) => Promise<void>;
  onLoadAiUsage?: () => Promise<AiUsageDashboardSummary>;
  onUpdateAiConfig?: (patch: Partial<AiQuotaConfig>) => Promise<AiUsageDashboardSummary>;
  onResetAiCircuit?: () => Promise<AiUsageDashboardSummary>;
  onBeforeChangeSelfAdminPermission?: (permission: AdminPermission) => Promise<void>;
}

const STATUS_LABELS: Record<ApprovalStatus, string> = {
  pending: 'Chờ phê duyệt',
  approved: 'Đã phê duyệt',
  rejected: 'Đã từ chối',
};

export const AdminApprovalConsole: React.FC<AdminApprovalConsoleProps> = ({
  currentAdminUid,
  currentAdminName,
  currentAdminEmail,
  users,
  telemetryByUid,
  blockedIps,
  blockedDevices,
  onBlockTarget,
  onUnblockTarget,
  onRefreshTelemetry,
  onLoadSecurityDashboard,
  onUpdateSecurityThresholds,
  onClearUserChallenge,
  onLoadAiUsage,
  onUpdateAiConfig,
  onResetAiCircuit,
  onBeforeChangeSelfAdminPermission,
}) => {
  const [adminSection, setAdminSection] = useState<'accounts' | 'security' | 'ai_quota'>('accounts');
  const [filter, setFilter] = useState<
    'all' | ApprovalStatus | 'teachers' | 'admins' | 'flagged'
  >('all');
  const filterTouchedRef = useRef(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [busySecurityTarget, setBusySecurityTarget] = useState<string | null>(null);
  const [rejectingUid, setRejectingUid] = useState<string | null>(null);
  const [rejectionNote, setRejectionNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Form tạo tài khoản Giáo viên / Quản trị viên mới
  const [showCreateStaff, setShowCreateStaff] = useState(false);
  const [newStaffRole, setNewStaffRole] = useState<'teacher' | 'admin'>('teacher');
  const [newAdminPermission, setNewAdminPermission] = useState<AdminPermission>('teacher');
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffPassword, setNewStaffPassword] = useState('');
  const [creatingStaff, setCreatingStaff] = useState(false);
  const [refreshingTelemetry, setRefreshingTelemetry] = useState(false);

  const blockedIpSet = useMemo(() => new Set(blockedIps.map((b) => b.target)), [blockedIps]);
  const blockedDeviceSet = useMemo(
    () => new Set(blockedDevices.map((b) => b.target)),
    [blockedDevices]
  );

  const counts = useMemo(() => {
    return {
      all: users.length,
      pending: users.filter((u) => u.role === 'student' && u.approvalStatus === 'pending').length,
      approved: users.filter((u) => u.role === 'student' && u.approvalStatus === 'approved').length,
      teachers: users.filter((u) => u.role === 'teacher').length,
      admins: users.filter((u) => u.role === 'admin').length,
      rejected: users.filter((u) => u.approvalStatus === 'rejected').length,
      flagged: users.filter((u) => telemetryByUid[u.uid]?.isFlagged).length,
    };
  }, [users, telemetryByUid]);

  useEffect(() => {
    if (!filterTouchedRef.current && users.length > 0) {
      setFilter(counts.pending > 0 ? 'pending' : 'all');
    }
  }, [counts.pending, users.length]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      const tel = telemetryByUid[u.uid];
      const matchesFilter =
        filter === 'all'
          ? true
          : filter === 'admins'
            ? u.role === 'admin'
            : filter === 'teachers'
              ? u.role === 'teacher'
              : filter === 'flagged'
                ? Boolean(tel?.isFlagged)
                : filter === 'approved'
                  ? u.role === 'student' && u.approvalStatus === 'approved'
                  : filter === 'pending'
                    ? u.role === 'student' && u.approvalStatus === 'pending'
                    : u.approvalStatus === filter;
      const matchesSearch =
        !q ||
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (tel?.lastIp || '').toLowerCase().includes(q) ||
        (tel?.deviceId || '').toLowerCase().includes(q);
      return matchesFilter && matchesSearch;
    });
  }, [users, telemetryByUid, filter, searchQuery]);

  const handleApproveStudent = async (user: UserProfile) => {
    setBusyUid(user.uid);
    setError(null);
    setNotice(null);
    try {
      await approveStudentAccount(currentAdminUid, user.uid, user.cohortGroup);
      setRejectingUid(null);
      setNotice(
        `Đã phê duyệt "${user.displayName}" (${user.email}) là Học sinh và mở khóa không gian học tập.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể phê duyệt tài khoản học sinh.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleGrantTeacher = async (user: UserProfile) => {
    if (user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) return;
    setBusyUid(user.uid);
    setError(null);
    setNotice(null);
    try {
      await grantTeacherRole(currentAdminUid, user);
      setRejectingUid(null);
      setNotice(
        `Đã cấp quyền Giáo viên cho "${user.displayName}" (${user.email}) — mở khóa Phản Hồi Giáo Viên và Nghiên Cứu Khoa Học.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cấp quyền Giáo viên.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleRevokeTeacherToStudent = async (user: UserProfile) => {
    setBusyUid(user.uid);
    setError(null);
    setNotice(null);
    try {
      await revokeTeacherRole(user.uid);
      setNotice(`Đã chuyển "${user.displayName}" từ Giáo viên về vai trò Học sinh.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể thu hồi quyền Giáo viên.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleReject = async (user: UserProfile) => {
    setBusyUid(user.uid);
    setError(null);
    setNotice(null);
    try {
      await rejectStudentAccount(
        currentAdminUid,
        user.uid,
        rejectionNote.trim() || 'Tài khoản chưa được phê duyệt bởi quản trị viên.',
        user.role === 'admin',
        user.role === 'teacher'
      );
      setRejectingUid(null);
      setRejectionNote('');
      setNotice(`Đã từ chối / thu hồi quyền truy cập của "${user.displayName}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể từ chối tài khoản.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleSetAdminPermission = async (user: UserProfile, permission: AdminPermission) => {
    setBusyUid(user.uid);
    setError(null);
    setNotice(null);
    try {
      if (user.uid === currentAdminUid && onBeforeChangeSelfAdminPermission) {
        await onBeforeChangeSelfAdminPermission(permission);
      }
      await setAdminPermission(currentAdminUid, user, permission);
      setNotice(
        permission === 'teacher'
          ? `Đã chuyển Admin "${user.displayName}" sang Quyền Giáo viên — mở mục Phản Hồi Học Sinh.`
          : `Đã chuyển Admin "${user.displayName}" sang Quyền Học sinh — ẩn mục Phản Hồi Học Sinh.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể cập nhật quyền phụ cho Quản trị viên.'
      );
    } finally {
      setBusyUid(null);
    }
  };

  const handleToggleAdmin = async (user: UserProfile) => {
    if (user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) return;
    setBusyUid(user.uid);
    setError(null);
    setNotice(null);
    try {
      if (user.role === 'admin') {
        await revokeAdminRole(user.uid);
        setNotice(`Đã hạ quyền "${user.displayName}" xuống Học sinh.`);
      } else {
        const initialPermission: AdminPermission =
          user.role === 'teacher' ? 'teacher' : 'student';
        await grantAdminRole(currentAdminUid, user, initialPermission);
        setNotice(
          initialPermission === 'teacher'
            ? `Đã cấp quyền Quản trị viên (kèm Quyền Giáo viên — có mục Phản Hồi Học Sinh) cho "${user.displayName}".`
            : `Đã cấp quyền Quản trị viên (kèm Quyền Học sinh — ẩn mục Phản Hồi Học Sinh) cho "${user.displayName}".`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể thay đổi quyền quản trị.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleCreateStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const trimmedName = newStaffName.trim();
    const trimmedEmail = newStaffEmail.trim();
    if (!trimmedName || !trimmedEmail || newStaffPassword.length < 6) {
      setError('Vui lòng nhập đầy đủ tên, email hợp lệ và mật khẩu tối thiểu 6 ký tự.');
      return;
    }

    setCreatingStaff(true);
    try {
      const created = await createAdminAccountViaSecondaryApp(currentAdminUid, {
        displayName: trimmedName,
        email: trimmedEmail,
        password: newStaffPassword,
        role: newStaffRole,
        adminPermission: newStaffRole === 'admin' ? newAdminPermission : undefined,
      });
      const roleLabel =
        newStaffRole === 'teacher'
          ? 'Giáo viên'
          : newAdminPermission === 'teacher'
            ? 'Quản trị viên (Quyền Giáo viên)'
            : 'Quản trị viên (Quyền Học sinh)';
      setNotice(
        `Đã tạo tài khoản ${roleLabel} "${created.displayName}" (${created.email}). Hệ thống đã gửi email xác minh — người dùng cần nhấp liên kết trong hộp thư trước khi đăng nhập.`
      );
      setNewStaffName('');
      setNewStaffEmail('');
      setNewStaffPassword('');
      setShowCreateStaff(false);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/email-already-in-use') {
        setError(
          'Email này đã tồn tại trong Firebase Auth. Bạn có thể cấp quyền Giáo viên hoặc Quản trị trực tiếp cho tài khoản đó trong danh sách bên dưới.'
        );
      } else {
        setError(err instanceof Error ? err.message : 'Không thể tạo tài khoản mới.');
      }
    } finally {
      setCreatingStaff(false);
    }
  };

  const handleSecurityBlockToggle = async (
    type: 'ip' | 'device',
    target: string,
    isCurrentlyBlocked: boolean,
    ownerName: string
  ) => {
    setBusySecurityTarget(`${type}:${target}`);
    setError(null);
    setNotice(null);
    try {
      if (isCurrentlyBlocked) {
        await onUnblockTarget(type, target);
        setNotice(`Đã bỏ chặn ${type === 'ip' ? 'IP' : 'thiết bị'} (${target}).`);
      } else {
        await onBlockTarget(
          type,
          target,
          `Admin chặn từ hồ sơ "${ownerName}" do nghi ngờ tạo nhiều tài khoản lách giới hạn.`
        );
        setNotice(`Đã chặn ${type === 'ip' ? 'IP' : 'thiết bị'} (${target}).`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái chặn.');
    } finally {
      setBusySecurityTarget(null);
    }
  };

  const handleRefreshTelemetryClick = async () => {
    setRefreshingTelemetry(true);
    setError(null);
    try {
      await onRefreshTelemetry();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể làm mới nhật ký IP.');
    } finally {
      setRefreshingTelemetry(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-6">
      <div className="mb-6 flex flex-col gap-4 border-b border-[#B7D4DB] pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B646B]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#12262B]">
              <span>{currentAdminName || currentAdminEmail || BOOTSTRAPPED_ADMIN_EMAIL}</span>
              <RoleTitleBadge role="admin" />
            </span>
            {currentAdminName && currentAdminEmail && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[#1C5D73]">{currentAdminEmail}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="font-mono font-semibold text-[#9A6324] tabular-nums">
              {counts.pending} chờ duyệt
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono font-semibold text-[#2E6B4B] tabular-nums">
              {counts.approved} học sinh
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono font-semibold text-[#1C5D73] tabular-nums">
              {counts.teachers} giáo viên
            </span>
            {counts.flagged > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-semibold text-rose-700 tabular-nums">
                  {counts.flagged} cảnh báo trùng IP/Thiết bị
                </span>
              </>
            )}
          </div>
          <h1 className="mt-1 font-display text-2xl font-semibold text-[#12262B]">
            Quản lý Tài khoản &amp; Phân quyền
          </h1>
          <p className="mt-1 text-xs text-[#435D64]">
            Phê duyệt Học sinh, cấp quyền Giáo viên hoặc Quản trị viên và kiểm tra cảnh báo trùng thiết bị.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreateStaff((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E7D96] px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#23657B] whitespace-nowrap"
          >
            <ShieldPlus className="h-3.5 w-3.5" />
            {showCreateStaff ? 'Đóng biểu mẫu' : 'Tạo GV / Admin'}
          </button>

          <button
            type="button"
            onClick={() => void handleRefreshTelemetryClick()}
            disabled={refreshingTelemetry}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#9CC7D4] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C5D73] hover:bg-[#EAF4F6] disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshingTelemetry ? 'animate-spin' : ''}`} />
            Làm mới IP
          </button>
        </div>
      </div>

      {/* Chuyển đổi giữa Quản lý Tài khoản và Bảng điều khiển Giám sát Bảo mật */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Khu vực Quản trị"
          className="inline-flex items-center gap-1 rounded-xl border border-[#B7D4DB] bg-[#E3F0F2] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={adminSection === 'accounts'}
            onClick={() => setAdminSection('accounts')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              adminSection === 'accounts'
                ? 'bg-[#2E7D96] text-white shadow-xs'
                : 'text-[#3C5860] hover:text-[#12262B]'
            }`}
          >
            <UserCheck className="h-3.5 w-3.5" />
            Tài khoản &amp; Phân quyền ({counts.all})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={adminSection === 'security'}
            onClick={() => setAdminSection('security')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              adminSection === 'security'
                ? 'bg-[#2E7D96] text-white shadow-xs'
                : 'text-[#3C5860] hover:text-[#12262B]'
            }`}
          >
            <Shield className="h-3.5 w-3.5" />
            Giám sát Bảo mật &amp; Rủi ro
            {counts.flagged > 0 && (
              <span className="ml-0.5 font-mono text-[11px] font-bold">({counts.flagged})</span>
            )}
          </button>
          {onLoadAiUsage && onUpdateAiConfig && onResetAiCircuit && (
            <button
              type="button"
              role="tab"
              aria-selected={adminSection === 'ai_quota'}
              onClick={() => setAdminSection('ai_quota')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                adminSection === 'ai_quota'
                  ? 'bg-[#2E7D96] text-white shadow-xs'
                  : 'text-[#3C5860] hover:text-[#12262B]'
              }`}
            >
              <Gauge className="h-3.5 w-3.5" />
              Giám sát Gemini API &amp; Hạn mức
            </button>
          )}
        </div>
      </div>

      {adminSection === 'security' ? (
        <Suspense
          fallback={
            <div className="rounded-xl border border-[#B8D7E0] bg-white px-6 py-12 text-center text-sm text-[#4B646B]">
              Đang tải bảng giám sát bảo mật &amp; rủi ro...
            </div>
          }
        >
          <AdminSecurityDashboard
            onLoadDashboard={onLoadSecurityDashboard}
            onUpdateThresholds={onUpdateSecurityThresholds}
            onClearUserChallenge={onClearUserChallenge}
          />
        </Suspense>
      ) : adminSection === 'ai_quota' && onLoadAiUsage && onUpdateAiConfig && onResetAiCircuit ? (
        <Suspense
          fallback={
            <div className="rounded-xl border border-[#B8D7E0] bg-white px-6 py-12 text-center text-sm text-[#4B646B]">
              Đang tải bảng giám sát Gemini API &amp; hạn mức...
            </div>
          }
        >
          <AdminAiUsagePanel
            onLoadAiUsage={onLoadAiUsage}
            onUpdateAiConfig={onUpdateAiConfig}
            onResetAiCircuit={onResetAiCircuit}
          />
        </Suspense>
      ) : (
      <>
      {/* Form tạo tài khoản Giáo viên / Quản trị viên mới */}
      {showCreateStaff && (
        <form
          onSubmit={handleCreateStaffSubmit}
          className="mb-6 rounded-xl border border-[#8FC1CF] bg-[#F4FAFB] p-5 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2E6EA] pb-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[#1C5D73]">
                Tạo Tài Khoản Giáo Viên hoặc Quản Trị Viên Mới
              </h2>
              <p className="text-xs text-[#4B646B]">
                Hoặc mời giáo viên đăng nhập bằng Google rồi bấm nút <strong>Duyệt là Giáo viên</strong> / <strong>Cấp quyền Giáo viên</strong> ngay trong danh sách bên dưới.
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="new-staff-role" className="block text-xs font-semibold text-[#1C5D73]">
                Phân cấp quyền
              </label>
              <select
                id="new-staff-role"
                value={newStaffRole}
                onChange={(e) => setNewStaffRole(e.target.value as 'teacher' | 'admin')}
                className="mt-1 w-full rounded-lg border border-[#A5CBD6] bg-white px-3 py-2 text-sm font-medium text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
              >
                <option value="teacher">Giáo viên (Phản hồi &amp; Nghiên cứu)</option>
                <option value="admin">Quản trị viên</option>
              </select>
            </div>
            {newStaffRole === 'admin' && (
              <div>
                <label
                  htmlFor="new-admin-permission"
                  className="block text-xs font-semibold text-[#1C5D73]"
                >
                  Quyền kèm theo của Admin
                </label>
                <select
                  id="new-admin-permission"
                  value={newAdminPermission}
                  onChange={(e) => setNewAdminPermission(e.target.value as AdminPermission)}
                  className="mt-1 w-full rounded-lg border border-[#A5CBD6] bg-white px-3 py-2 text-sm font-medium text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
                >
                  <option value="teacher">Quyền Giáo viên (Có Phản hồi Học sinh)</option>
                  <option value="student">Quyền Học sinh (Ẩn Phản hồi Học sinh)</option>
                </select>
              </div>
            )}
            <div>
              <label htmlFor="new-staff-name" className="block text-xs font-semibold text-[#1C5D73]">
                Họ tên
              </label>
              <input
                id="new-staff-name"
                type="text"
                required
                value={newStaffName}
                onChange={(e) => setNewStaffName(e.target.value)}
                placeholder="VD: Cô Trần Minh Anh"
                className="mt-1 w-full rounded-lg border border-[#A5CBD6] bg-white px-3 py-2 text-sm text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="new-staff-email" className="block text-xs font-semibold text-[#1C5D73]">
                Email
              </label>
              <input
                id="new-staff-email"
                type="email"
                required
                value={newStaffEmail}
                onChange={(e) => setNewStaffEmail(e.target.value)}
                placeholder="giaovien@truonghoc.edu.vn"
                className="mt-1 w-full rounded-lg border border-[#A5CBD6] bg-white px-3 py-2 text-sm text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="new-staff-password" className="block text-xs font-semibold text-[#1C5D73]">
                Mật khẩu khởi tạo (≥ 6 ký tự)
              </label>
              <input
                id="new-staff-password"
                type="password"
                required
                minLength={6}
                value={newStaffPassword}
                onChange={(e) => setNewStaffPassword(e.target.value)}
                placeholder="••••••••"
                className="mt-1 w-full rounded-lg border border-[#A5CBD6] bg-white px-3 py-2 text-sm text-[#172B30] focus:border-[#2E7D96] focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateStaff(false)}
              className="rounded-lg border border-[#B7D4DB] bg-white px-4 py-2 text-xs font-medium text-[#3C5860]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={creatingStaff}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#4A9369] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3A7B56] disabled:opacity-60"
            >
              {newStaffRole === 'teacher' ? (
                <GraduationCap className="h-3.5 w-3.5" />
              ) : (
                <ShieldPlus className="h-3.5 w-3.5" />
              )}
              {creatingStaff
                ? 'Đang tạo tài khoản...'
                : newStaffRole === 'teacher'
                  ? 'Tạo Tài Khoản Giáo Viên'
                  : 'Tạo Tài Khoản Quản Trị'}
            </button>
          </div>
        </form>
      )}

      {/* Thanh tìm kiếm & lọc */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#4B7E8E]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm tên, email, IP hoặc mã thiết bị..."
            className="w-72 rounded-lg border border-[#A5CBD6] bg-white py-1.5 pr-3 pl-9 text-sm text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#B7D4DB] bg-[#E3F0F2] p-1">
          {(['pending', 'approved', 'teachers', 'admins', 'rejected', 'flagged', 'all'] as const).map(
            (key) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  filterTouchedRef.current = true;
                  setFilter(key);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  filter === key
                    ? key === 'flagged'
                      ? 'bg-rose-700 font-semibold text-white shadow-xs'
                      : 'bg-[#2E7D96] font-semibold text-white shadow-xs'
                    : 'text-[#3C5860] hover:text-[#172B30]'
                }`}
              >
                {key === 'all'
                  ? `Tất cả (${counts.all})`
                  : key === 'teachers'
                    ? `Giáo viên (${counts.teachers})`
                    : key === 'admins'
                      ? `Quản trị (${counts.admins})`
                      : key === 'flagged'
                        ? `Cảnh báo (${counts.flagged})`
                        : key === 'approved'
                          ? `Học sinh (${counts.approved})`
                          : `${STATUS_LABELS[key]} (${counts[key]})`}
              </button>
            )
          )}
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {notice && (
        <div className="mb-4 rounded-xl border border-[#8FC4A3] bg-[#EFF8F2] px-4 py-3 text-sm text-[#2E6B4B]">
          {notice}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-[#A5CBD6] bg-white shadow-[0_8px_28px_rgba(46,125,150,0.08)]">
        {filteredUsers.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-[#4B646B]">
            Không có tài khoản nào trong mục này.
          </div>
        ) : (
          <div className="divide-y divide-[#DCEBED]">
            {filteredUsers.map((u) => {
              const isBootstrapAdmin =
                u.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
              const isBusy = busyUid === u.uid;
              const tel = telemetryByUid[u.uid];
              const isIpBlocked = Boolean(tel?.lastIp && blockedIpSet.has(tel.lastIp));
              const isDeviceBlocked = Boolean(tel?.deviceId && blockedDeviceSet.has(tel.deviceId));

              return (
                <div
                  key={u.uid}
                  className="flex flex-col gap-4 px-6 py-4 transition-colors hover:bg-[#F7FBFA] lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#59747B]">
                      <span className="text-sm font-semibold text-[#12262B]">{u.displayName}</span>
                      {u.role === 'admin' && <RoleTitleBadge role="admin" />}
                      {u.role === 'teacher' && <RoleTitleBadge role="teacher" />}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[#1C5D73]">{u.email}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          u.role === 'admin'
                            ? 'font-semibold text-[#1C5D73]'
                            : u.role === 'teacher'
                              ? 'font-semibold text-[#2E6B4B]'
                              : 'text-[#4B646B]'
                        }
                      >
                        {u.role === 'admin'
                          ? (u.adminPermission ?? 'teacher') === 'teacher'
                            ? 'Quản trị viên · Quyền Giáo viên (Có Phản hồi Học sinh)'
                            : 'Quản trị viên · Quyền Học sinh (Ẩn Phản hồi Học sinh)'
                          : u.role === 'teacher'
                            ? 'Giáo viên (Phản hồi & Nghiên cứu)'
                            : 'Học sinh'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          u.approvalStatus === 'approved'
                            ? 'font-semibold text-[#2E6B4B]'
                            : u.approvalStatus === 'rejected'
                              ? 'font-semibold text-rose-700'
                              : 'font-semibold text-[#9A6324]'
                        }
                      >
                        {STATUS_LABELS[u.approvalStatus]}
                      </span>
                    </div>

                    {/* Thông tin theo dõi IP & Thiết bị */}
                    {tel ? (
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[#435D64]">
                        <span className="inline-flex items-center gap-1 font-mono text-[#1C5D73]">
                          <Wifi className="h-3.5 w-3.5" />
                          IP: {tel.lastIp}
                          {tel.accountsOnIp >= 2 && (
                            <span className="font-semibold text-rose-700">
                              ({tel.accountsOnIp} tài khoản cùng IP)
                            </span>
                          )}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Laptop className="h-3.5 w-3.5 text-[#4A9369]" />
                          {tel.deviceLabel}{' '}
                          <span className="font-mono text-[11px] text-[#59747B]">
                            ({tel.deviceId.slice(0, 12)})
                          </span>
                          {tel.accountsOnDevice >= 2 && (
                            <span className="font-semibold text-rose-700">
                              ({tel.accountsOnDevice} tài khoản cùng thiết bị)
                            </span>
                          )}
                        </span>
                        {typeof tel.aiCallsUsed === 'number' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[#2E6B4B] tabular-nums">
                              AI: {tel.aiCallsUsed} lượt
                            </span>
                          </>
                        )}
                        {typeof tel.riskScore === 'number' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-mono font-semibold tabular-nums ${
                                tel.riskScore >= 60
                                  ? 'text-rose-700'
                                  : tel.riskScore >= 30
                                    ? 'text-[#9A6324]'
                                    : 'text-[#2E6B4B]'
                              }`}
                            >
                              Rủi ro: {tel.riskScore}/100
                              {tel.requiresAdditionalVerification ? ' (Chờ xác minh Step-Up)' : ''}
                            </span>
                          </>
                        )}
                      </div>
                    ) : (
                      <div className="mt-1.5 text-xs text-[#7E989F]">
                        Chưa ghi nhận phiên đăng nhập trực tiếp trên thiết bị (đang chờ người dùng mở lại trang).
                      </div>
                    )}

                    {tel?.isFlagged && (
                      <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1 text-xs font-medium text-rose-800">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          {tel.flagReason ||
                            'Cảnh báo trùng IP hoặc thiết bị — kiểm tra trước khi phê duyệt.'}
                        </span>
                      </div>
                    )}

                    {u.rejectionReason && u.approvalStatus === 'rejected' && (
                      <p className="mt-1 text-xs text-rose-700">Lý do: {u.rejectionReason}</p>
                    )}

                    {rejectingUid === u.uid && (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={rejectionNote}
                          onChange={(e) => setRejectionNote(e.target.value)}
                          placeholder="Ghi chú lý do từ chối (tùy chọn)..."
                          className="w-full max-w-md rounded-lg border border-[#D9B67D] bg-[#FCF9F2] px-3 py-1.5 text-xs text-[#172B30] focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleReject(u)}
                          className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                        >
                          Xác nhận từ chối
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectingUid(null);
                            setRejectionNote('');
                          }}
                          className="rounded-lg border border-[#B7D4DB] px-3 py-1.5 text-xs text-[#4B646B]"
                        >
                          Hủy
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {u.role === 'admin' && (
                      <div
                        role="group"
                        aria-label={`Quyền kèm theo của Quản trị viên ${u.displayName}`}
                        className="inline-flex items-center rounded-lg border border-[#B7D4DB] bg-[#EEF6F8] p-0.5"
                      >
                        <button
                          type="button"
                          disabled={isBusy || (u.adminPermission ?? 'teacher') === 'teacher'}
                          onClick={() => void handleSetAdminPermission(u, 'teacher')}
                          title="Mở mục Phản Hồi Học Sinh cho Quản trị viên này"
                          className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap disabled:cursor-default ${
                            (u.adminPermission ?? 'teacher') === 'teacher'
                              ? 'bg-[#2E7D96] text-white shadow-xs'
                              : 'text-[#3C5860] hover:text-[#12262B]'
                          }`}
                        >
                          Quyền Giáo viên
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || u.adminPermission === 'student'}
                          onClick={() => void handleSetAdminPermission(u, 'student')}
                          title="Ẩn mục Phản Hồi Học Sinh đối với Quản trị viên này"
                          className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap disabled:cursor-default ${
                            u.adminPermission === 'student'
                              ? 'bg-[#2E7D96] text-white shadow-xs'
                              : 'text-[#3C5860] hover:text-[#12262B]'
                          }`}
                        >
                          Quyền Học sinh
                        </button>
                      </div>
                    )}

                    {u.role === 'student' && u.approvalStatus !== 'approved' && !isBootstrapAdmin && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleApproveStudent(u)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#4A9369] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3A7B56] disabled:opacity-50 whitespace-nowrap"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        Duyệt là Học sinh
                      </button>
                    )}

                    {!isBootstrapAdmin && u.role !== 'teacher' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleGrantTeacher(u)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#82B896] bg-[#EAF5EE] px-3 py-1.5 text-xs font-semibold text-[#2E6B4B] hover:bg-[#DCEEE2] disabled:opacity-50 whitespace-nowrap"
                      >
                        <GraduationCap className="h-3.5 w-3.5" />
                        {u.approvalStatus !== 'approved'
                          ? 'Duyệt là Giáo viên'
                          : u.role === 'admin'
                            ? 'Chuyển về Giáo viên'
                            : 'Cấp quyền Giáo viên'}
                      </button>
                    )}

                    {!isBootstrapAdmin && u.role === 'teacher' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRevokeTeacherToStudent(u)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#A5CBD6] bg-white px-3 py-1.5 text-xs font-medium text-[#1C5D73] hover:bg-[#EAF4F6] disabled:opacity-50 whitespace-nowrap"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Chuyển về Học sinh
                      </button>
                    )}

                    {!isBootstrapAdmin && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleAdmin(u)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#9CC7D4] bg-[#EDF6F8] px-3 py-1.5 text-xs font-medium text-[#1C5D73] hover:bg-[#DFEFF3] disabled:opacity-50 whitespace-nowrap"
                      >
                        {u.role === 'admin' ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Hạ xuống Học sinh
                          </>
                        ) : (
                          <>
                            <Shield className="h-3.5 w-3.5" />
                            Cấp quyền Quản trị
                          </>
                        )}
                      </button>
                    )}

                    {u.approvalStatus === 'approved' && !isBootstrapAdmin && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setRejectingUid(u.uid);
                          setRejectionNote('');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#D9B67D] bg-[#FCF9F2] px-3 py-1.5 text-xs font-medium text-[#8B581E] hover:bg-[#F3E9D4] disabled:opacity-50 whitespace-nowrap"
                      >
                        <UserX className="h-3.5 w-3.5" />
                        Thu hồi quyền
                      </button>
                    )}

                    {u.approvalStatus === 'pending' && rejectingUid !== u.uid && !isBootstrapAdmin && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setRejectingUid(u.uid);
                          setRejectionNote('');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50 whitespace-nowrap"
                      >
                        <UserX className="h-3.5 w-3.5" />
                        Từ chối
                      </button>
                    )}

                    {!isBootstrapAdmin && tel?.lastIp && tel.lastIp !== 'unknown' && (
                      <button
                        type="button"
                        disabled={busySecurityTarget === `ip:${tel.lastIp}`}
                        onClick={() =>
                          void handleSecurityBlockToggle('ip', tel.lastIp, isIpBlocked, u.displayName)
                        }
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap disabled:opacity-50 ${
                          isIpBlocked
                            ? 'border-[#8FC4A3] bg-[#EFF8F2] text-[#2E6B4B] hover:bg-[#DCEEE2]'
                            : 'border-rose-300 bg-white text-rose-700 hover:bg-rose-50'
                        }`}
                      >
                        {isIpBlocked ? <Unlock className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
                        {isIpBlocked ? 'Bỏ chặn IP' : 'Chặn IP'}
                      </button>
                    )}

                    {!isBootstrapAdmin && tel?.deviceId && tel.deviceId !== 'unknown' && (
                      <button
                        type="button"
                        disabled={busySecurityTarget === `device:${tel.deviceId}`}
                        onClick={() =>
                          void handleSecurityBlockToggle(
                            'device',
                            tel.deviceId,
                            isDeviceBlocked,
                            u.displayName
                          )
                        }
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap disabled:opacity-50 ${
                          isDeviceBlocked
                            ? 'border-[#8FC4A3] bg-[#EFF8F2] text-[#2E6B4B] hover:bg-[#DCEEE2]'
                            : 'border-rose-300 bg-white text-rose-700 hover:bg-rose-50'
                        }`}
                      >
                        {isDeviceBlocked ? (
                          <Unlock className="h-3.5 w-3.5" />
                        ) : (
                          <Ban className="h-3.5 w-3.5" />
                        )}
                        {isDeviceBlocked ? 'Bỏ chặn Thiết bị' : 'Chặn Thiết bị'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Danh sách IP & Thiết bị đang bị chặn */}
      {(blockedIps.length > 0 || blockedDevices.length > 0) && (
        <div className="mt-6 rounded-xl border border-rose-200 bg-white p-5 shadow-xs">
          <h2 className="font-display text-base font-semibold text-rose-800">
            Danh sách IP &amp; Thiết bị đang bị chặn ({blockedIps.length + blockedDevices.length})
          </h2>
          <div className="mt-3 divide-y divide-rose-100">
            {[...blockedIps, ...blockedDevices].map((item) => (
              <div
                key={`${item.type}:${item.target}`}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
              >
                <div>
                  <span className="font-semibold text-rose-800">
                    {item.type === 'ip' ? 'IP bị chặn' : 'Thiết bị bị chặn'}:{' '}
                  </span>
                  <span className="font-mono text-[#12262B]">{item.target}</span>
                  <span className="ml-2 text-[#59747B]">— {item.reason}</span>
                </div>
                <button
                  type="button"
                  disabled={busySecurityTarget === `${item.type}:${item.target}`}
                  onClick={() =>
                    void handleSecurityBlockToggle(item.type, item.target, true, item.target)
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#8FC4A3] bg-[#EFF8F2] px-3 py-1 text-xs font-semibold text-[#2E6B4B] hover:bg-[#DCEEE2] disabled:opacity-50"
                >
                  <Unlock className="h-3.5 w-3.5" />
                  Bỏ chặn
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
};
