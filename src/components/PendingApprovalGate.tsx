import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { sendEmailVerification } from 'firebase/auth';
import { Ban, Clock, LogOut, MailCheck, RefreshCw, ShieldAlert } from 'lucide-react';
import type { UserProfile } from '../types.ts';

interface PendingApprovalGateProps {
  firebaseUser: User;
  profile: UserProfile | null;
  securityBlockMessage?: string | null;
  onRefreshStatus: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const PendingApprovalGate: React.FC<PendingApprovalGateProps> = ({
  firebaseUser,
  profile,
  securityBlockMessage,
  onRefreshStatus,
  onSignOut,
}) => {
  const [sendingVerification, setSendingVerification] = useState(false);
  const [checking, setChecking] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const isSecurityBlocked = Boolean(securityBlockMessage);
  const isRejected = profile?.approvalStatus === 'rejected';
  const needsEmailVerification = !firebaseUser.emailVerified;

  const handleResendVerification = async () => {
    setSendingVerification(true);
    setFeedback(null);
    try {
      await sendEmailVerification(firebaseUser);
      setFeedback(`Đã gửi lại email xác minh tới ${firebaseUser.email}. Hãy kiểm tra cả hộp thư rác (Spam).`);
    } catch (err) {
      setFeedback(
        err instanceof Error
          ? err.message
          : 'Không thể gửi lại email xác minh lúc này. Vui lòng thử lại sau ít phút.'
      );
    } finally {
      setSendingVerification(false);
    }
  };

  const handleCheckAgain = async () => {
    setChecking(true);
    setFeedback(null);
    try {
      await onRefreshStatus();
      if (!firebaseUser.emailVerified && !isSecurityBlocked && !isRejected) {
        setFeedback('Email vẫn chưa được xác minh. Vui lòng nhấp vào liên kết trong hộp thư của bạn.');
      } else if (!isSecurityBlocked && !isRejected && profile?.approvalStatus !== 'approved') {
        setFeedback(
          'Tài khoản hiện vẫn đang chờ Quản trị viên phê duyệt là Học sinh. Ngay khi Quản trị viên bấm phê duyệt, màn hình này sẽ tự động mở khóa.'
        );
      }
    } catch (err) {
      setFeedback(
        err instanceof Error
          ? err.message
          : 'Không thể kiểm tra trạng thái tài khoản lúc này. Vui lòng thử lại.'
      );
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-80px)] max-w-2xl items-center px-6 py-12">
      <div className="w-full overflow-hidden rounded-2xl border border-[#9CC7D4] bg-white text-[#172B30] shadow-[0_14px_40px_rgba(46,125,150,0.12)]">
        <div
          className={`h-2 w-full bg-gradient-to-r ${
            isSecurityBlocked || isRejected
              ? 'from-[#B78338] to-rose-600'
              : 'from-[#2E7D96] via-[#5DA4BA] to-[#4A9369]'
          }`}
        />

        <div className="p-8">
          <div className="flex items-start gap-4">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border ${
                isSecurityBlocked || isRejected
                  ? 'border-rose-300 bg-rose-50 text-rose-700'
                  : 'border-[#8FC1CF] bg-[#EDF6F8] text-[#1C5D73]'
              }`}
            >
              {isSecurityBlocked ? (
                <Ban className="h-6 w-6" />
              ) : isRejected ? (
                <ShieldAlert className="h-6 w-6" />
              ) : needsEmailVerification ? (
                <MailCheck className="h-6 w-6" />
              ) : (
                <Clock className="h-6 w-6" />
              )}
            </div>

            <div>
              <div className="text-xs font-semibold text-[#2E6B4B]">
                {profile?.displayName || firebaseUser.displayName || 'Tài khoản IdeaFlow'} ·{' '}
                {firebaseUser.email}
              </div>
              <h1 className="mt-1 font-display text-xl font-bold text-[#12262B]">
                {isSecurityBlocked
                  ? 'Thiết bị đang tạm hạn chế'
                  : isRejected
                    ? 'Tài khoản chưa được duyệt'
                    : needsEmailVerification
                      ? 'Hãy xác minh Email'
                      : 'Đang chờ duyệt tài khoản'}
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-[#435D64]">
                {isSecurityBlocked
                  ? securityBlockMessage
                  : isRejected
                    ? profile?.rejectionReason || 'Liên hệ giáo viên để được hỗ trợ mở lại tài khoản.'
                    : needsEmailVerification
                      ? 'Mở hộp thư và nhấn vào liên kết xác minh để tiếp tục.'
                      : 'Tài khoản đã đăng ký. Màn hình sẽ tự mở ngay khi giáo viên xác nhận.'}
              </p>
            </div>
          </div>

          {!isSecurityBlocked && !isRejected && (
            <div className="mt-5 space-y-2.5 rounded-xl border border-[#DCEBED] bg-[#F7FBFA] p-4">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-[#172B30]">1. Xác minh Email</span>
                <span
                  className={`font-semibold ${
                    needsEmailVerification ? 'text-[#9A6324]' : 'text-[#2E6B4B]'
                  }`}
                >
                  {needsEmailVerification ? 'Chưa xong' : 'Đã xong'}
                </span>
              </div>

              <div className="flex items-center justify-between border-t border-[#DCEBED] pt-2.5 text-sm">
                <span className="font-medium text-[#172B30]">2. Duyệt tài khoản</span>
                <span className="font-semibold text-[#9A6324]">
                  {profile?.approvalStatus === 'approved' ? 'Đã duyệt' : 'Đang chờ'}
                </span>
              </div>
            </div>
          )}

          {!isSecurityBlocked && !isRejected && needsEmailVerification && (
            <div className="mt-4 rounded-xl border border-[#D9B67D] bg-[#FCF9F2] px-4 py-3 text-xs text-[#6E471B]">
              Đã gửi liên kết tới <strong>{firebaseUser.email}</strong>. Xác minh xong, nhấn &ldquo;Kiểm tra lại&rdquo;.
            </div>
          )}

          {feedback && (
            <div className="mt-4 rounded-lg border border-[#8FC4A3] bg-[#EFF8F2] px-4 py-2.5 text-xs text-[#2E6B4B]">
              {feedback}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#DCEBED] pt-5">
            <div className="flex flex-wrap items-center gap-2.5">
              {!isSecurityBlocked && !isRejected && needsEmailVerification && (
                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={sendingVerification}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#8FC4A3] bg-[#EAF5EE] px-3.5 py-2 text-xs font-semibold text-[#2E6B4B] hover:bg-[#DCEEE2] disabled:opacity-60 whitespace-nowrap"
                >
                  <MailCheck className="h-3.5 w-3.5" />
                  {sendingVerification ? 'Đang gửi...' : 'Gửi lại email xác minh'}
                </button>
              )}

              {!isSecurityBlocked && !isRejected && (
                <button
                  type="button"
                  onClick={handleCheckAgain}
                  disabled={checking}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E7D96] px-4 py-2 text-xs font-semibold text-white hover:bg-[#23657B] disabled:opacity-60 whitespace-nowrap"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
                  {checking ? 'Đang kiểm tra...' : 'Kiểm tra lại trạng thái'}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#B7D4DB] bg-white px-3.5 py-2 text-xs font-medium text-[#3C5860] hover:bg-[#F3F9FA] whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" />
              Đăng xuất
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
