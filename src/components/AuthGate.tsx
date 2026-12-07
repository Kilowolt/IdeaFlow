import React, { useState } from 'react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { ArrowRight, KeyRound, Mail, Shield, ShieldCheck, UserPlus } from 'lucide-react';
import { auth } from '../firebase.ts';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  clearPendingRegistrationName,
  ensureUserProfile,
  setPendingRegistrationName,
} from '../services/firestoreService.ts';

interface AuthGateProps {
  onAuthenticated: () => void;
}

function mapAuthErrorToVietnamese(code: string): string {
  switch (code) {
    case 'auth/email-already-in-use':
      return 'Email này đã được đăng ký. Vui lòng chuyển sang tab Đăng nhập.';
    case 'auth/invalid-email':
      return 'Địa chỉ email không đúng định dạng.';
    case 'auth/weak-password':
      return 'Mật khẩu quá yếu. Vui lòng sử dụng tối thiểu 6 ký tự.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Email hoặc mật khẩu chưa chính xác.';
    case 'auth/operation-not-allowed':
      return 'Phương thức đăng nhập Email/Mật khẩu chưa được bật trong Firebase Console (Authentication → Sign-in method).';
    case 'auth/too-many-requests':
      return 'Bạn đã thử quá nhiều lần. Vui lòng đợi ít phút rồi thử lại.';
    case 'auth/popup-closed-by-user':
      return 'Cửa sổ đăng nhập Google đã đóng trước khi hoàn tất.';
    default:
      return 'Không thể xác thực tài khoản. Vui lòng kiểm tra kết nối và thử lại.';
  }
}

export const AuthGate: React.FC<AuthGateProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Vui lòng nhập đầy đủ email và mật khẩu.');
      return;
    }

    if (mode === 'register') {
      if (!displayName.trim()) {
        setError('Vui lòng nhập họ và tên học sinh.');
        return;
      }
      if (password.length < 6) {
        setError('Mật khẩu cần tối thiểu 6 ký tự.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Mật khẩu xác nhận không khớp.');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'register') {
        setPendingRegistrationName(trimmedEmail, displayName.trim());
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 80) });
        await ensureUserProfile(cred.user, displayName.trim());
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Email verification sending failure shouldn't crash account creation
        }
        onAuthenticated();
      } else {
        const cred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
        await ensureUserProfile(cred.user);
        onAuthenticated();
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      setError(
        (code ? mapAuthErrorToVietnamese(code) : '') ||
          (err instanceof Error ? err.message : 'Lỗi đăng nhập.')
      );
    } finally {
      clearPendingRegistrationName(trimmedEmail);
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      await ensureUserProfile(cred.user);
      onAuthenticated();
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      setError(mapAuthErrorToVietnamese(code));
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    setError(null);
    setNotice(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Hãy nhập email vào ô phía trên trước khi đặt lại mật khẩu.');
      return;
    }
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      setNotice('Đã gửi email hướng dẫn đặt lại mật khẩu tới địa chỉ của bạn.');
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      setError(mapAuthErrorToVietnamese(code));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-72px)] max-w-[1160px] items-center px-6 py-10">
      <div className="grid w-full grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
        {/* Khối giới thiệu bên trái */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#A5CBD6] bg-white/90 p-8 shadow-[0_12px_36px_rgba(46,125,150,0.08)] lg:col-span-6">
          <div>
            <div className="text-xs font-semibold text-[#2E6B4B]">
              Nền tảng Luyện Tư Duy Phản Biện & Nghị Luận Xã Hội
            </div>
            <h1 className="mt-2 font-display text-3xl font-bold leading-tight text-[#12262B] sm:text-4xl">
              Rèn luyện lập luận độc lập cùng IdeaFlow
            </h1>
            <p className="mt-4 text-[15px] leading-relaxed text-[#435D64]">
              Mỗi học sinh có một không gian học tập cá nhân hóa trên Cloud Firestore: tự xây dựng bản đồ lập luận, đối thoại với câu hỏi gợi mở Socrates và lưu cột mốc tự sửa bài.
            </p>

            <div className="mt-6 space-y-3 border-t border-[#DCEBED] pt-6 text-sm text-[#243B41]">
              <div className="flex items-start gap-3">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#2E7D96]" />
                <span>
                  <strong>Phê duyệt Học sinh bởi Quản trị viên:</strong> Mọi tài khoản mới đăng nhập sẽ ở trạng thái <strong>Chờ phê duyệt</strong>. Quản trị viên kiểm tra và xác nhận tài khoản nào là học sinh thật thì tài khoản đó mới được mở khóa không gian học tập.
                </span>
              </div>
              <div className="flex items-start gap-3">
                <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-[#4A9369]" />
                <span>
                  Hệ thống tự động ghi nhận địa chỉ IP và thiết bị để Quản trị viên dễ dàng đối chiếu khi phê duyệt học sinh và chặn tài khoản giả mạo.
                </span>
              </div>
            </div>

            <div className="mt-5 rounded-xl border border-[#8FC1CF] bg-[#EDF6F8] p-4 text-xs leading-relaxed text-[#1C4554]">
              <div className="flex items-center gap-1.5 font-semibold text-[#1C5D73]">
                <Shield className="h-3.5 w-3.5" />
                <span>Tài khoản Quản trị viên (Admin) phê duyệt học sinh</span>
              </div>
              <p className="mt-1.5">
                Tài khoản Quản trị viên chính là{' '}
                <strong className="font-mono text-[#12262B]">{BOOTSTRAPPED_ADMIN_EMAIL}</strong>.
                Hãy đăng nhập bằng Google với email này để vào thẳng mục{' '}
                <strong>Quản Trị Tài Khoản</strong>, phê duyệt học sinh hoặc cấp quyền Quản trị cho giáo viên khác.
              </p>
            </div>
          </div>

          <div className="mt-8 border-t border-[#DCEBED] pt-4 text-xs text-[#59747B]">
            Giáo dục · Công nghệ Bản đồ Tư duy · Nghiên cứu Thực nghiệm Sư phạm
          </div>
        </div>

        {/* Khối đăng nhập / đăng ký bên phải */}
        <div className="overflow-hidden rounded-2xl border border-[#9CC7D4] bg-white shadow-[0_12px_36px_rgba(46,125,150,0.1)] lg:col-span-6">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#2E7D96] via-[#5DA4BA] to-[#4A9369]" />
          <div className="p-8">
            <div className="mb-5">
              <div className="text-xs font-semibold text-[#2E6B4B]">Đăng nhập nhanh (Khuyên dùng)</div>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#2E7D96] to-[#4A9369] px-4 py-3 text-sm font-semibold text-white shadow-xs transition-all hover:brightness-105 disabled:opacity-60"
              >
                <span>Đăng nhập bằng Google (Quản trị viên & Học sinh)</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <p className="mt-2 text-[11px] leading-relaxed text-[#59747B]">
                Dùng tài khoản <span className="font-mono font-semibold text-[#1C5D73]">{BOOTSTRAPPED_ADMIN_EMAIL}</span> để vào quyền Quản trị viên, hoặc dùng tài khoản Google của học sinh để gửi yêu cầu phê duyệt.
              </p>
            </div>

            <div className="my-5 flex items-center gap-3 text-xs text-[#7E989F]">
              <div className="h-px flex-1 bg-[#DCEBED]" />
              <span>hoặc đăng nhập bằng Email / Mật khẩu</span>
              <div className="h-px flex-1 bg-[#DCEBED]" />
            </div>

            <div className="mb-5 flex items-center gap-1 rounded-lg border border-[#B7D4DB] bg-[#E3F0F2] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setNotice(null);
                }}
                className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-[#2E7D96] text-white shadow-xs'
                    : 'text-[#3C5860] hover:text-[#172B30]'
                }`}
              >
                Đăng nhập Email
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                  setNotice(null);
                }}
                className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-[#4A9369] text-white shadow-xs'
                    : 'text-[#3C5860] hover:text-[#172B30]'
                }`}
              >
                Đăng ký Học sinh Mới
              </button>
            </div>

            <form onSubmit={handleEmailAuth} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-semibold text-[#1C5D73]">
                    Họ và tên Học sinh
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="VD: Nguyễn Minh Anh"
                    className="mt-1.5 w-full rounded-lg border border-[#A5CBD6] bg-[#F9FCFC] px-3.5 py-2.5 text-sm text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-semibold text-[#1C5D73]">
                  Địa chỉ Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="hocsinh@truonghoc.edu.vn"
                  className="mt-1.5 w-full rounded-lg border border-[#A5CBD6] bg-[#F9FCFC] px-3.5 py-2.5 text-sm text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-password" className="block text-xs font-semibold text-[#1C5D73]">
                    Mật khẩu
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={handleResetPassword}
                      className="text-xs font-medium text-[#2E7D96] hover:underline"
                    >
                      Quên mật khẩu?
                    </button>
                  )}
                </div>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  className="mt-1.5 w-full rounded-lg border border-[#A5CBD6] bg-[#F9FCFC] px-3.5 py-2.5 text-sm text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
                />
              </div>

              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-confirm" className="block text-xs font-semibold text-[#1C5D73]">
                    Xác nhận Mật khẩu
                  </label>
                  <input
                    id="auth-confirm"
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Nhập lại mật khẩu"
                    className="mt-1.5 w-full rounded-lg border border-[#A5CBD6] bg-[#F9FCFC] px-3.5 py-2.5 text-sm text-[#172B30] placeholder:text-[#86A0A7] focus:border-[#2E7D96] focus:outline-none"
                  />
                </div>
              )}

              {error && (
                <div className="rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs leading-relaxed text-rose-800">
                  {error}
                </div>
              )}

              {notice && (
                <div className="rounded-lg border border-[#8FC4A3] bg-[#EFF8F2] px-3.5 py-2.5 text-xs leading-relaxed text-[#2E6B4B]">
                  {notice}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#9CC7D4] bg-[#F7FBFA] px-4 py-2.5 text-sm font-semibold text-[#1C5D73] transition-colors hover:bg-[#EAF4F6] disabled:opacity-60"
              >
                {mode === 'register' ? (
                  <>
                    <UserPlus className="h-4 w-4" />
                    {loading ? 'Đang đăng ký...' : 'Đăng ký Tài khoản Học sinh'}
                  </>
                ) : (
                  <>
                    <Mail className="h-4 w-4" />
                    {loading ? 'Đang đăng nhập...' : 'Đăng nhập bằng Email'}
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
