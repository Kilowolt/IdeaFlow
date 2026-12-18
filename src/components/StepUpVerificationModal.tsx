import React, { useState } from 'react';
import { GoogleAuthProvider, reauthenticateWithPopup, type User } from 'firebase/auth';
import { CheckCircle2, KeyRound, LogOut, ShieldAlert } from 'lucide-react';
import { verifySecurityChallenge } from '../services/securityService.ts';
import type { RiskLevel, SecurityChallengeState, SecurityRiskSignal } from '../types.ts';

interface StepUpVerificationModalProps {
  firebaseUser: User;
  challenge: SecurityChallengeState;
  riskScore: number;
  riskLevel: RiskLevel;
  riskSignals: SecurityRiskSignal[];
  onVerified: () => void;
  onSignOut: () => Promise<void>;
}

const RISK_LABELS: Record<RiskLevel, string> = {
  low: 'Thấp',
  medium: 'Trung bình',
  high: 'Cao',
  critical: 'Nghiêm trọng',
};

export const StepUpVerificationModal: React.FC<StepUpVerificationModalProps> = ({
  firebaseUser,
  challenge,
  riskScore,
  riskLevel,
  riskSignals,
  onVerified,
  onSignOut,
}) => {
  const [codeInput, setCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(challenge.remainingAttempts);

  const isGoogleAccount = firebaseUser.providerData.some(
    (p) => p.providerId === 'google.com'
  );

  const handleGoogleReauth = async () => {
    setBusy(true);
    setError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await reauthenticateWithPopup(firebaseUser, provider);
      const freshToken = await firebaseUser.getIdToken(true);
      const res = await verifySecurityChallenge(freshToken, {
        challengeId: challenge.challengeId,
      });
      if (res.verified) {
        onVerified();
      } else {
        setError(res.message);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể xác thực lại qua Google. Bạn có thể dùng mã xác nhận phiên bên dưới.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim()) {
      setError('Vui lòng nhập mã xác minh 6 chữ số.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await verifySecurityChallenge(token, {
        challengeId: challenge.challengeId,
        verificationCode: codeInput.trim(),
      });
      if (res.verified) {
        onVerified();
      } else {
        setRemaining(res.challenge?.remainingAttempts ?? Math.max(0, remaining - 1));
        setError(res.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xác minh thất bại.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-80px)] max-w-xl items-center px-6 py-10">
      <div className="w-full overflow-hidden rounded-2xl border border-[#D9B67D] bg-white shadow-[0_14px_40px_rgba(18,38,43,0.12)]">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#9A6324] via-[#2E7D96] to-[#4A9369]" />
        <div className="p-7">
          <div className="flex items-start gap-3">
            <div className="rounded-xl border border-[#E5C999] bg-[#FCF7EC] p-2.5 text-[#9A6324]">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[#9A6324]">
                Xác minh nhanh · Rủi ro {RISK_LABELS[riskLevel]} ({riskScore}/100)
              </div>
              <h1 className="mt-0.5 font-display text-xl font-bold text-[#12262B]">
                Xác nhận phiên học của bạn
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-[#435D64]">
                Tài khoản không bị khóa. Chỉ cần xác nhận nhanh để tiếp tục.
              </p>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-[#DCEBED] bg-[#F7FBFA] px-4 py-3 text-xs text-[#243B41]">
            <div className="font-semibold text-[#1C5D73]">Lý do cần xác minh:</div>
            <p className="mt-0.5 text-[#435D64]">{challenge.reason}</p>
            {riskSignals.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5 border-t border-[#DCEBED] pt-1.5 text-[11px] text-[#4B646B]">
                {riskSignals.map((sig, i) => (
                  <span key={sig.code}>
                    {i > 0 && <span aria-hidden="true">· </span>}
                    {sig.label}
                  </span>
                ))}
              </div>
            )}
          </div>

          {isGoogleAccount && (
            <div className="mt-5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogleReauth()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#2E7D96] to-[#4A9369] px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:brightness-105 disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                {busy ? 'Đang xác thực...' : 'Xác thực lại với Google'}
              </button>
            </div>
          )}

          <form onSubmit={handleCodeSubmit} className="mt-5 border-t border-[#DCEBED] pt-5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="stepup-code" className="font-semibold text-[#1C5D73]">
                Hoặc nhập mã 6 số
              </label>
              <span className="font-mono text-[11px] text-[#59747B] tabular-nums">
                Còn {remaining} lần thử
              </span>
            </div>

            {challenge.verificationCode && (
              <div className="mt-2 flex items-center justify-between rounded-lg border border-[#B7D4DB] bg-[#EDF6F8] px-3.5 py-2 text-xs">
                <span className="text-[#435D64]">Mã xác nhận cho thiết bị này:</span>
                <span className="font-mono text-base font-bold tracking-[0.2em] text-[#12262B] tabular-nums">
                  {challenge.verificationCode}
                </span>
              </div>
            )}

            <div className="mt-3 flex gap-2">
              <input
                id="stepup-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="Nhập 6 chữ số..."
                className="flex-1 rounded-lg border border-[#A5CBD6] bg-[#F9FCFC] px-3.5 py-2 font-mono text-sm tracking-widest text-[#12262B] focus:border-[#2E7D96] focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E7D96] px-4 py-2 text-xs font-semibold text-white hover:bg-[#23657B] disabled:opacity-60 whitespace-nowrap"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Xác minh
              </button>
            </div>
          </form>

          {error && (
            <div className="mt-4 rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              {error}
            </div>
          )}

          <div className="mt-5 flex items-center justify-between border-t border-[#DCEBED] pt-4 text-xs text-[#59747B]">
            <span className="font-mono">{firebaseUser.email}</span>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-1 font-semibold text-[#1C5D73] hover:underline"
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
