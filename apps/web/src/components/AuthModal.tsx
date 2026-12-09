import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, KeyRound, Mail, X } from 'lucide-react';
import { api, type User } from '../lib/api';
import { useAuth } from '../context/AuthContext';

type ModalView = 'login' | 'register' | 'forgot-verify' | 'forgot-confirm';
type ForgotMode = 'student' | 'manager';

const STUDENT_ID_RE = /^[0-9]{6,20}$/;
const PHONE_RE = /^[0-9+\s.-]{8,16}$/;
const OTP_RE = /^\d{6}$/;

export function AuthModal() {
  const {
    authModalOpen,
    authModalTab,
    authRedirectTo,
    setAuthModalTab,
    closeAuthModal,
    setUser,
    consumeStudentSuccessCallback,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [view, setView] = useState<ModalView>(authModalTab);
  const [supportContact, setSupportContact] = useState('');
  const [emailVerificationEnabled, setEmailVerificationEnabled] = useState(true);
  const [emailDailyQuotaReached, setEmailDailyQuotaReached] = useState(false);
  const [emailDomain, setEmailDomain] = useState('ued.udn.vn');

  // Login form state
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginSuccess, setLoginSuccess] = useState<string | null>(null);

  // Register form state (email trường UED)
  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [className, setClassName] = useState('');
  const [majorName, setMajorName] = useState('');
  const [phone, setPhone] = useState('');
  const [hasZalo, setHasZalo] = useState(false);
  const [regPassword, setRegPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showRegPw, setShowRegPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [regSubmitting, setRegSubmitting] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [regFieldErrors, setRegFieldErrors] = useState<Record<string, string>>({});
  const [verifiedBanner, setVerifiedBanner] = useState<string | null>(null);

  // Register email OTP queue state
  const [emailOtpCode, setEmailOtpCode] = useState('');
  const [sendingEmailOtp, setSendingEmailOtp] = useState(false);
  const [emailJobId, setEmailJobId] = useState<string | null>(null);
  const [emailJobStatus, setEmailJobStatus] = useState<string | null>(null);
  const [emailJobMessage, setEmailJobMessage] = useState<string | null>(null);
  const [emailCooldownSec, setEmailCooldownSec] = useState(0);

  // Forgot password state (student via email, manager via Admin code)
  const [forgotMode, setForgotMode] = useState<ForgotMode>('student');
  const [forgotStudentId, setForgotStudentId] = useState('');
  const [forgotOtpCode, setForgotOtpCode] = useState('');
  const [sendingForgotOtp, setSendingForgotOtp] = useState(false);
  const [forgotJobId, setForgotJobId] = useState<string | null>(null);
  const [forgotJobStatus, setForgotJobStatus] = useState<string | null>(null);
  const [forgotJobMessage, setForgotJobMessage] = useState<string | null>(null);
  const [forgotCooldownSec, setForgotCooldownSec] = useState(0);

  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetTokenMode, setResetTokenMode] = useState<ForgotMode>('student');
  const [resetNewPw, setResetNewPw] = useState('');
  const [resetConfirmPw, setResetConfirmPw] = useState('');
  const [showResetNewPw, setShowResetNewPw] = useState(false);
  const [showResetConfirmPw, setShowResetConfirmPw] = useState(false);
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetFieldErrors, setResetFieldErrors] = useState<Record<string, string>>({});

  const loginInputRef = useRef<HTMLInputElement>(null);
  const regNameInputRef = useRef<HTMLInputElement>(null);
  const forgotStudentIdInputRef = useRef<HTMLInputElement>(null);
  const resetIdInputRef = useRef<HTMLInputElement>(null);
  const resetNewPwInputRef = useRef<HTMLInputElement>(null);

  const handleClose = useCallback(() => {
    const isAuthPath = location.pathname === '/login' || location.pathname === '/register';
    closeAuthModal(!isAuthPath);
    if (isAuthPath) {
      navigate('/', { replace: true });
    }
  }, [location.pathname, closeAuthModal, navigate]);

  // Đồng bộ tab chỉ khi mở modal hoặc đổi tab
  useEffect(() => {
    if (authModalOpen) {
      setView(authModalTab);
      setLoginSuccess(null);
      setResetError(null);
      setResetFieldErrors({});
    }
  }, [authModalOpen, authModalTab]);

  // Đóng modal bằng phím Esc
  useEffect(() => {
    if (!authModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalOpen, handleClose]);

  // Chỉ đặt focus khi mở modal hoặc chuyển màn hình, không chạy lại khi người dùng đang gõ
  useEffect(() => {
    if (!authModalOpen) return;
    const id = window.requestAnimationFrame(() => {
      if (view === 'login') loginInputRef.current?.focus();
      else if (view === 'register') regNameInputRef.current?.focus();
      else if (view === 'forgot-verify') {
        if (forgotMode === 'student') forgotStudentIdInputRef.current?.focus();
        else resetIdInputRef.current?.focus();
      } else if (view === 'forgot-confirm') resetNewPwInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [authModalOpen, view, forgotMode]);

  // Tải cấu hình hệ thống (tên miền email, quota, hỗ trợ Manager)
  useEffect(() => {
    if (authModalOpen && (view === 'forgot-verify' || view === 'register')) {
      api
        .getConfig()
        .then((res) => {
          setSupportContact(res.supportContact || '');
          setEmailVerificationEnabled(Boolean(res.emailVerificationEnabled));
          setEmailDailyQuotaReached(Boolean(res.emailDailyQuotaReached));
          if (res.emailDomain) setEmailDomain(res.emailDomain);
        })
        .catch(() => undefined);
    }
  }, [authModalOpen, view]);

  // Đếm ngược 60s cho đăng ký và quên mật khẩu
  useEffect(() => {
    if (emailCooldownSec <= 0) return;
    const t = window.setTimeout(() => setEmailCooldownSec((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [emailCooldownSec]);

  useEffect(() => {
    if (forgotCooldownSec <= 0) return;
    const t = window.setTimeout(() => setForgotCooldownSec((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [forgotCooldownSec]);

  // Poll trạng thái gửi email đăng ký
  useEffect(() => {
    if (
      !authModalOpen ||
      !emailJobId ||
      (emailJobStatus !== 'queued' &&
        emailJobStatus !== 'outbox' &&
        emailJobStatus !== 'processing' &&
        emailJobStatus !== 'retrying')
    ) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.getRegisterEmailStatus(emailJobId);
        if (!cancelled) {
          setEmailJobStatus(res.status);
          setEmailJobMessage(res.statusMessage);
        }
      } catch {
        // Bỏ qua lỗi poll tạm thời
      }
    }, 1500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [authModalOpen, emailJobId, emailJobStatus]);

  // Poll trạng thái gửi email quên mật khẩu
  useEffect(() => {
    if (
      !authModalOpen ||
      !forgotJobId ||
      (forgotJobStatus !== 'queued' &&
        forgotJobStatus !== 'outbox' &&
        forgotJobStatus !== 'processing' &&
        forgotJobStatus !== 'retrying')
    ) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.getEmailStatus(forgotJobId);
        if (!cancelled) {
          setForgotJobStatus(res.status);
          setForgotJobMessage(res.statusMessage);
        }
      } catch {
        // Bỏ qua lỗi poll tạm thời
      }
    }, 1500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [authModalOpen, forgotJobId, forgotJobStatus]);

  if (!authModalOpen) return null;

  function finishAuthenticatedFlow(loggedInUser: User) {
    const pendingCallback = consumeStudentSuccessCallback();
    const targetRedirect = authRedirectTo;
    closeAuthModal(false);

    if (loggedInUser.role === 'admin') {
      navigate('/admin/overview', { replace: true });
      return;
    }
    if (loggedInUser.role === 'manager') {
      navigate('/manager/listings', { replace: true });
      return;
    }

    if (pendingCallback) {
      pendingCallback(loggedInUser);
      return;
    }
    if (targetRedirect && targetRedirect.startsWith('/')) {
      navigate(targetRedirect, { replace: true });
      return;
    }
    if (location.pathname === '/login' || location.pathname === '/register') {
      navigate('/', { replace: true });
    }
  }

  function handleRegStudentIdChange(nextVal: string) {
    setStudentId(nextVal);
    // Khi đổi mã sinh viên sau khi đã yêu cầu OTP, xóa trạng thái mã/job/cooldown cũ để tránh nhầm dữ liệu
    if (emailOtpCode || emailJobId || emailJobMessage || emailCooldownSec > 0) {
      setEmailOtpCode('');
      setEmailJobId(null);
      setEmailJobStatus(null);
      setEmailJobMessage(null);
      setEmailCooldownSec(0);
    }
    setRegFieldErrors((prev) => {
      if (!prev.studentId && !prev.emailCode) return prev;
      const copy = { ...prev };
      delete copy.studentId;
      delete copy.emailCode;
      return copy;
    });
  }

  function handleForgotStudentIdChange(nextVal: string) {
    setForgotStudentId(nextVal);
    if (forgotOtpCode || forgotJobId || forgotJobMessage || forgotCooldownSec > 0) {
      setForgotOtpCode('');
      setForgotJobId(null);
      setForgotJobStatus(null);
      setForgotJobMessage(null);
      setForgotCooldownSec(0);
    }
    setResetFieldErrors((prev) => {
      if (!prev.studentId && !prev.code) return prev;
      const copy = { ...prev };
      delete copy.studentId;
      delete copy.code;
      return copy;
    });
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(null);
    setLoginSuccess(null);
    setLoginSubmitting(true);
    try {
      const res = await api.login({ studentId: loginIdentifier.trim(), password: loginPassword });
      setUser(res.user);
      setLoginPassword('');
      finishAuthenticatedFlow(res.user);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
    } finally {
      setLoginSubmitting(false);
    }
  }

  function validateRegisterFields(): Record<string, string> {
    const errors: Record<string, string> = {};
    const cleanName = fullName.trim();
    const cleanSid = studentId.trim();
    const cleanPhone = phone.trim();
    const cleanOtp = emailOtpCode.trim();

    if (cleanName.length < 2 || cleanName.length > 80) {
      errors.fullName = 'Họ tên cần từ 2 đến 80 ký tự.';
    }
    if (!STUDENT_ID_RE.test(cleanSid)) {
      errors.studentId = 'Mã sinh viên gồm 6-20 chữ số (giữ nguyên số 0 ở đầu).';
    }
    if (cleanPhone && !PHONE_RE.test(cleanPhone)) {
      errors.phone = 'Số điện thoại không hợp lệ (8-16 ký tự).';
    }
    if (regPassword.length < 8 || regPassword.length > 128) {
      errors.password = 'Mật khẩu cần từ 8 đến 128 ký tự.';
    }
    if (regPassword !== confirmPassword) {
      errors.confirmPassword = 'Mật khẩu xác nhận không khớp.';
    }
    if (!OTP_RE.test(cleanOtp)) {
      errors.emailCode = 'Vui lòng nhập đủ mã xác nhận gồm 6 chữ số từ hộp thư trường.';
    }
    return errors;
  }

  async function handleSendRegisterEmailCode() {
    setRegError(null);
    setVerifiedBanner(null);
    const trimmedId = studentId.trim();
    if (!STUDENT_ID_RE.test(trimmedId)) {
      const msg = 'Mã sinh viên gồm 6-20 chữ số (giữ nguyên số 0 ở đầu).';
      setRegFieldErrors((prev) => ({ ...prev, studentId: msg }));
      setRegError(msg);
      return;
    }

    setSendingEmailOtp(true);
    try {
      const res = await api.sendRegisterEmailCode({ studentId: trimmedId });
      setEmailJobId(res.jobId);
      setEmailJobStatus(res.status);
      setEmailJobMessage(res.statusMessage);
      setEmailCooldownSec(60);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể gửi mã qua email trường lúc này. Vui lòng thử lại sau.';
      if (msg.includes('Đã hết lượt gửi mã hôm nay')) {
        setEmailDailyQuotaReached(true);
      }
      setRegError(msg);
    } finally {
      setSendingEmailOtp(false);
    }
  }

  async function handleEmailRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setRegError(null);
    const errors = validateRegisterFields();
    setRegFieldErrors(errors);
    const firstErr = Object.values(errors)[0];
    if (firstErr) {
      setRegError(firstErr);
      return;
    }

    setRegSubmitting(true);
    try {
      const res = await api.register({
        fullName: fullName.trim(),
        studentId: studentId.trim(),
        className: className.trim() || undefined,
        majorName: majorName.trim() || undefined,
        phone: phone.trim() || undefined,
        hasZalo,
        password: regPassword,
        confirmPassword,
        emailCode: emailOtpCode.trim(),
      });
      setUser(res.user);
      setVerifiedBanner('Đã xác nhận email trường – Đang hoàn tất...');
      window.setTimeout(() => {
        finishAuthenticatedFlow(res.user);
      }, 650);
    } catch (err) {
      setRegError(err instanceof Error ? err.message : 'Xác nhận email và đăng ký thất bại.');
      setVerifiedBanner(null);
    } finally {
      setRegSubmitting(false);
    }
  }

  async function handleSendForgotEmailCode() {
    setResetError(null);
    const trimmedId = forgotStudentId.trim();
    if (!STUDENT_ID_RE.test(trimmedId)) {
      const msg = 'Mã sinh viên gồm 6-20 chữ số (giữ nguyên số 0 ở đầu).';
      setResetFieldErrors({ studentId: msg });
      setResetError(msg);
      return;
    }
    setResetFieldErrors({});
    setSendingForgotOtp(true);
    try {
      const res = await api.sendForgotPasswordEmailCode({ studentId: trimmedId });
      setForgotJobId(res.jobId);
      setForgotJobStatus(res.status);
      setForgotJobMessage(res.statusMessage);
      setForgotCooldownSec(60);
    } catch (err) {
      setResetError(
        err instanceof Error
          ? err.message
          : 'Không thể gửi mã đặt lại mật khẩu lúc này. Vui lòng thử lại sau.'
      );
    } finally {
      setSendingForgotOtp(false);
    }
  }

  async function handleVerifyForgotOtp(e: React.FormEvent) {
    e.preventDefault();
    setResetError(null);

    if (forgotMode === 'student') {
      const trimmedId = forgotStudentId.trim();
      const trimmedCode = forgotOtpCode.trim();
      const errs: Record<string, string> = {};
      if (!STUDENT_ID_RE.test(trimmedId)) {
        errs.studentId = 'Mã sinh viên gồm 6-20 chữ số (giữ nguyên số 0 ở đầu).';
      }
      if (!OTP_RE.test(trimmedCode)) {
        errs.code = 'Vui lòng nhập đủ mã xác nhận gồm 6 chữ số.';
      }
      setResetFieldErrors(errs);
      const firstErr = Object.values(errs)[0];
      if (firstErr) {
        setResetError(firstErr);
        return;
      }

      setResetSubmitting(true);
      try {
        const res = await api.verifyForgotPasswordOtp({ studentId: trimmedId, code: trimmedCode });
        setResetToken(res.resetToken);
        setResetTokenMode('student');
        setView('forgot-confirm');
      } catch (err) {
        setResetError(err instanceof Error ? err.message : 'Xác thực mã email thất bại.');
      } finally {
        setResetSubmitting(false);
      }
      return;
    }

    setResetSubmitting(true);
    try {
      const res = await api.verifyResetCode({
        identifier: resetIdentifier.trim(),
        code: resetCode.trim(),
      });
      setResetToken(res.resetToken);
      setResetTokenMode('manager');
      setView('forgot-confirm');
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Xác thực mã đặt lại thất bại.');
    } finally {
      setResetSubmitting(false);
    }
  }

  async function handleConfirmResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setResetError(null);
    const errs: Record<string, string> = {};
    if (resetNewPw.length < 8 || resetNewPw.length > 128) {
      errs.newPassword = 'Mật khẩu mới cần từ 8 đến 128 ký tự.';
    }
    if (resetNewPw !== resetConfirmPw) {
      errs.confirmPassword = 'Xác nhận mật khẩu mới không khớp.';
    }
    setResetFieldErrors(errs);
    const firstErr = Object.values(errs)[0];
    if (firstErr) {
      setResetError(firstErr);
      return;
    }

    setResetSubmitting(true);
    try {
      const res =
        resetTokenMode === 'student'
          ? await api.confirmForgotPassword({
            resetToken,
            newPassword: resetNewPw,
            confirmPassword: resetConfirmPw,
          })
          : await api.confirmResetPassword({
            resetToken,
            newPassword: resetNewPw,
            confirmPassword: resetConfirmPw,
          });
      setForgotOtpCode('');
      setForgotJobId(null);
      setForgotJobStatus(null);
      setForgotJobMessage(null);
      setResetCode('');
      setResetToken('');
      setResetNewPw('');
      setResetConfirmPw('');
      setLoginPassword('');
      if (resetTokenMode === 'student' && forgotStudentId.trim()) {
        setLoginIdentifier(forgotStudentId.trim());
      }
      setLoginSuccess(res.message);
      setLoginError(null);
      setAuthModalTab('login');
      setView('login');
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Không thể đặt lại mật khẩu.');
    } finally {
      setResetSubmitting(false);
    }
  }

  const isForgotView = view === 'forgot-verify' || view === 'forgot-confirm';

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="modal-card auth-modal-card">
        <div className="row-between" style={{ marginBottom: '0.75rem' }}>
          <h2 id="auth-modal-title" style={{ margin: 0, fontSize: '1.2rem', color: '#123a6d' }}>
            {view === 'login'
              ? 'Đăng nhập UedChannelExchange'
              : view === 'register'
                ? 'Đăng ký sinh viên UED'
                : 'Đặt lại mật khẩu'}
          </h2>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleClose}
            aria-label="Đóng hộp thoại"
          >
            <X size={17} />
          </button>
        </div>

        {!isForgotView && (
          <div className="tabs" role="tablist" aria-label="Chọn đăng nhập hoặc đăng ký">
            <button
              type="button"
              role="tab"
              aria-selected={view === 'login'}
              className={`tab-btn${view === 'login' ? ' active' : ''}`}
              onClick={() => {
                setAuthModalTab('login');
                setView('login');
              }}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'register'}
              className={`tab-btn${view === 'register' ? ' active' : ''}`}
              onClick={() => {
                setAuthModalTab('register');
                setView('register');
              }}
            >
              Đăng ký
            </button>
          </div>
        )}

        {view === 'login' ? (
          <form key="login" id="ued-login-form" onSubmit={handleLoginSubmit} autoComplete="on">
            {loginError && (
              <div className="alert alert-error" role="alert">
                {loginError}
              </div>
            )}
            {loginSuccess && (
              <div className="alert alert-success" role="status">
                {loginSuccess}
              </div>
            )}

            <div className="form-group">
              <label className="form-label" htmlFor="modal-login-id">
                Mã sinh viên / Mã tài khoản
              </label>
              <input
                ref={loginInputRef}
                id="modal-login-id"
                name="username"
                type="text"
                className="input"
                placeholder="Nhập mã sinh viên hoặc mã tài khoản"
                value={loginIdentifier}
                onChange={(e) => setLoginIdentifier(e.target.value)}
                autoComplete="username"
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="modal-login-pw">
                Mật khẩu
              </label>
              <div className="password-field">
                <input
                  id="modal-login-pw"
                  name="password"
                  type={showLoginPw ? 'text' : 'password'}
                  className="input"
                  placeholder="Nhập mật khẩu"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowLoginPw((p) => !p)}
                  aria-label={showLoginPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  {showLoginPw ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div className="row-between" style={{ marginBottom: '0.85rem' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setResetError(null);
                  setResetFieldErrors({});
                  setLoginPassword('');
                  setForgotMode('student');
                  const cleanLogin = loginIdentifier.trim();
                  if (STUDENT_ID_RE.test(cleanLogin)) {
                    setForgotStudentId(cleanLogin);
                  } else {
                    setResetIdentifier(cleanLogin);
                  }
                  setView('forgot-verify');
                }}
              >
                <KeyRound size={14} /> Quên mật khẩu?
              </button>
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={loginSubmitting}
              style={{ width: '100%' }}
            >
              {loginSubmitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
            </button>
          </form>
        ) : view === 'register' ? (
          <form key="register" id="ued-register-form" autoComplete="off" onSubmit={handleEmailRegisterSubmit}>
            {regError && (
              <div className="alert alert-error" role="alert">
                {regError}
              </div>
            )}
            {verifiedBanner && <div className="alert alert-success">{verifiedBanner}</div>}

            <div className="form-group">
              <label className="form-label" htmlFor="modal-reg-fullname">
                Họ và tên *
              </label>
              <input
                ref={regNameInputRef}
                id="modal-reg-fullname"
                name="reg_full_name"
                type="text"
                className="input"
                placeholder="Ví dụ: Nguyễn Minh Anh"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  setRegFieldErrors((p) => ({ ...p, fullName: '' }));
                }}
                autoComplete="name"
                disabled={regSubmitting}
                required
              />
              {regFieldErrors.fullName && (
                <div className="form-hint" style={{ color: '#b42318' }}>
                  {regFieldErrors.fullName}
                </div>
              )}
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="modal-reg-student-id">
                Mã sinh viên *
              </label>
              <input
                id="modal-reg-student-id"
                name="reg_student_id"
                type="text"
                inputMode="numeric"
                className="input"
                placeholder="Nhập đúng mã sinh viên (6-20 chữ số, giữ số 0 đầu)"
                value={studentId}
                onChange={(e) => handleRegStudentIdChange(e.target.value)}
                autoComplete="off"
                disabled={regSubmitting}
                required
              />
              {regFieldErrors.studentId && (
                <div className="form-hint" style={{ color: '#b42318' }}>
                  {regFieldErrors.studentId}
                </div>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="modal-reg-class">
                  Lớp
                </label>
                <input
                  id="modal-reg-class"
                  name="reg_class"
                  type="text"
                  className="input"
                  placeholder="24CNTT"
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  autoComplete="off"
                  disabled={regSubmitting}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="modal-reg-major">
                  Ngành / Khoa
                </label>
                <input
                  id="modal-reg-major"
                  name="reg_major"
                  type="text"
                  className="input"
                  placeholder="Công nghệ thông tin"
                  value={majorName}
                  onChange={(e) => setMajorName(e.target.value)}
                  autoComplete="off"
                  disabled={regSubmitting}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="modal-reg-phone">
                Số điện thoại (tùy chọn)
              </label>
              <input
                id="modal-reg-phone"
                name="reg_phone"
                type="tel"
                className="input"
                placeholder="0905xxxxxx"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setRegFieldErrors((p) => ({ ...p, phone: '' }));
                }}
                autoComplete="tel"
                disabled={regSubmitting}
              />
              {regFieldErrors.phone && (
                <div className="form-hint" style={{ color: '#b42318' }}>
                  {regFieldErrors.phone}
                </div>
              )}
              <label className="checkbox-row" style={{ marginTop: '0.25rem' }}>
                <input
                  type="checkbox"
                  checked={hasZalo}
                  onChange={(e) => setHasZalo(e.target.checked)}
                  disabled={regSubmitting}
                />
                <span>Số này có Zalo</span>
              </label>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="modal-reg-pw">
                Mật khẩu *
              </label>
              <div className="password-field">
                <input
                  id="modal-reg-pw"
                  name="reg_new_password"
                  type={showRegPw ? 'text' : 'password'}
                  className="input"
                  placeholder="Ít nhất 8 ký tự"
                  value={regPassword}
                  onChange={(e) => {
                    setRegPassword(e.target.value);
                    setRegFieldErrors((p) => ({ ...p, password: '' }));
                  }}
                  autoComplete="new-password"
                  disabled={regSubmitting}
                  required
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowRegPw((p) => !p)}
                  aria-label={showRegPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  {showRegPw ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {regFieldErrors.password && (
                <div className="form-hint" style={{ color: '#b42318' }}>
                  {regFieldErrors.password}
                </div>
              )}
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="modal-reg-confirm">
                Xác nhận mật khẩu *
              </label>
              <div className="password-field">
                <input
                  id="modal-reg-confirm"
                  name="reg_confirm_password"
                  type={showConfirmPw ? 'text' : 'password'}
                  className="input"
                  placeholder="Nhập lại mật khẩu"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setRegFieldErrors((p) => ({ ...p, confirmPassword: '' }));
                  }}
                  autoComplete="new-password"
                  disabled={regSubmitting}
                  required
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowConfirmPw((p) => !p)}
                  aria-label={showConfirmPw ? 'Ẩn mật khẩu xác nhận' : 'Hiện mật khẩu xác nhận'}
                >
                  {showConfirmPw ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {regFieldErrors.confirmPassword && (
                <div className="form-hint" style={{ color: '#b42318' }}>
                  {regFieldErrors.confirmPassword}
                </div>
              )}
            </div>

            <div className="card-cream" style={{ marginTop: '0.5rem' }}>
              <div style={{ fontWeight: 700, color: '#123a6d', marginBottom: '0.55rem' }}>
                Bước 2: Xác nhận qua email trường UED
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" htmlFor="modal-reg-derived-email">
                    Email trường được suy ra (chỉ đọc)
                  </label>
                  <input
                    id="modal-reg-derived-email"
                    name="reg_school_email"
                    type="text"
                    className="input"
                    readOnly
                    value={`${studentId.trim() || '<ma-sinh-vien>'}@${emailDomain}`}
                  />
                  <div className="form-hint">
                    Mã xác nhận 6 chữ số chỉ được gửi tới đúng hộp thư{' '}
                    <strong>@{emailDomain}</strong> tương ứng với mã sinh viên bạn đã nhập.
                  </div>
                </div>

                {!emailVerificationEnabled ? (
                  <div className="alert alert-warning" style={{ marginBottom: 0 }}>
                    Chức năng gửi mã xác nhận qua email trường hiện đang tạm bảo trì trên hệ
                    thống. Vui lòng thử lại sau.
                  </div>
                ) : emailDailyQuotaReached ? (
                  <div className="alert alert-warning" style={{ marginBottom: 0 }}>
                    Đã hết lượt gửi mã hôm nay. Vui lòng quay lại vào ngày mai.
                  </div>
                ) : (
                  <>
                    <div className="row" style={{ gap: '0.5rem', alignItems: 'center' }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={sendingEmailOtp || emailCooldownSec > 0 || regSubmitting}
                        onClick={handleSendRegisterEmailCode}
                      >
                        <Mail size={15} />{' '}
                        {sendingEmailOtp
                          ? 'Đang gửi yêu cầu...'
                          : emailCooldownSec > 0
                            ? `Gửi lại mã (${emailCooldownSec}s)`
                            : 'Gửi mã'}
                      </button>
                      <span className="form-hint">Hiệu lực 10 phút • Tối đa 3 lượt/giờ</span>
                    </div>

                    {emailJobMessage && (
                      <div
                        className={`alert ${emailJobStatus === 'failed'
                          ? 'alert-error'
                          : emailJobStatus === 'accepted'
                            ? 'alert-success'
                            : 'alert-info'
                          }`}
                        style={{ marginBottom: 0 }}
                      >
                        <strong>Trạng thái gửi email:</strong> {emailJobMessage}
                      </div>
                    )}

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" htmlFor="modal-reg-email-otp">
                        Mã xác nhận 6 chữ số từ hộp thư trường *
                      </label>
                      <input
                        id="modal-reg-email-otp"
                        name="reg_email_otp"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        className="input"
                        placeholder="Nhập đủ 6 chữ số (giữ số 0 đầu)"
                        value={emailOtpCode}
                        onChange={(e) => {
                          setEmailOtpCode(e.target.value);
                          setRegFieldErrors((p) => ({ ...p, emailCode: '' }));
                        }}
                        disabled={regSubmitting}
                      />
                      {regFieldErrors.emailCode && (
                        <div className="form-hint" style={{ color: '#b42318' }}>
                          {regFieldErrors.emailCode}
                        </div>
                      )}
                    </div>

                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={regSubmitting}
                    >
                      {regSubmitting
                        ? 'Đang xác nhận và tạo tài khoản...'
                        : 'Xác nhận mã & Hoàn tất đăng ký'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </form>
        ) : view === 'forgot-verify' ? (
          <form key="forgot-verify" id="ued-forgot-verify-form" autoComplete="off" onSubmit={handleVerifyForgotOtp}>
            {resetError && (
              <div className="alert alert-error" role="alert">
                {resetError}
              </div>
            )}

            {forgotMode === 'student' ? (
              <>
                <div className="alert alert-info">
                  Nhập mã sinh viên để nhận mã 6 chữ số qua hộp thư trường{' '}
                  <strong>@{emailDomain}</strong>. Mật khẩu hiện tại vẫn giữ nguyên cho đến khi bạn
                  hoàn tất đặt mật khẩu mới.
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="modal-forgot-student-id">
                    Mã sinh viên *
                  </label>
                  <input
                    ref={forgotStudentIdInputRef}
                    id="modal-forgot-student-id"
                    type="text"
                    inputMode="numeric"
                    className="input"
                    placeholder="Nhập mã sinh viên (6-20 chữ số, giữ số 0 đầu)"
                    value={forgotStudentId}
                    onChange={(e) => handleForgotStudentIdChange(e.target.value)}
                    required
                  />
                  {resetFieldErrors.studentId && (
                    <div className="form-hint" style={{ color: '#b42318' }}>
                      {resetFieldErrors.studentId}
                    </div>
                  )}
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="modal-forgot-derived-email">
                    Email trường nhận mã (chỉ đọc)
                  </label>
                  <input
                    id="modal-forgot-derived-email"
                    type="text"
                    className="input"
                    readOnly
                    value={`${forgotStudentId.trim() || '<ma-sinh-vien>'}@${emailDomain}`}
                  />
                </div>

                <div className="row" style={{ gap: '0.5rem', marginBottom: '0.75rem', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={sendingForgotOtp || forgotCooldownSec > 0 || resetSubmitting}
                    onClick={handleSendForgotEmailCode}
                  >
                    <Mail size={15} />{' '}
                    {sendingForgotOtp
                      ? 'Đang gửi yêu cầu...'
                      : forgotCooldownSec > 0
                        ? `Gửi lại mã (${forgotCooldownSec}s)`
                        : 'Gửi mã qua email trường'}
                  </button>
                  <span className="form-hint">Hiệu lực 10 phút • Tối đa 3 lượt/giờ</span>
                </div>

                {forgotJobMessage && (
                  <div
                    className={`alert ${forgotJobStatus === 'failed'
                      ? 'alert-error'
                      : forgotJobStatus === 'accepted'
                        ? 'alert-success'
                        : 'alert-info'
                      }`}
                  >
                    <strong>Trạng thái gửi email:</strong> {forgotJobMessage}
                  </div>
                )}

                <div className="form-group">
                  <label className="form-label" htmlFor="modal-forgot-otp">
                    Mã xác nhận 6 chữ số *
                  </label>
                  <input
                    id="modal-forgot-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    className="input"
                    placeholder="Nhập đủ 6 chữ số (giữ số 0 đầu)"
                    value={forgotOtpCode}
                    onChange={(e) => {
                      setForgotOtpCode(e.target.value);
                      setResetFieldErrors((p) => ({ ...p, code: '' }));
                    }}
                    required
                  />
                  {resetFieldErrors.code && (
                    <div className="form-hint" style={{ color: '#b42318' }}>
                      {resetFieldErrors.code}
                    </div>
                  )}
                </div>

                <div style={{ marginBottom: '0.85rem' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setResetError(null);
                      setResetFieldErrors({});
                      setForgotMode('manager');
                    }}
                  >
                    Khôi phục tài khoản Manager
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="alert alert-info">
                  <strong>Khôi phục tài khoản Manager</strong>
                  <div style={{ marginTop: 4 }}>
                    Nhận mã 6 số từ Quản trị viên
                    {supportContact ? (
                      <>
                        {' '}
                        (Zalo / SĐT: <strong>{supportContact}</strong>)
                      </>
                    ) : null}{' '}
                    để đặt lại mật khẩu (hiệu lực 10 phút).
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="modal-reset-id">
                    Mã tài khoản Manager *
                  </label>
                  <input
                    ref={resetIdInputRef}
                    id="modal-reset-id"
                    name="mgr_reset_identifier"
                    type="text"
                    className="input"
                    placeholder="Ví dụ: mgr-..."
                    value={resetIdentifier}
                    onChange={(e) => setResetIdentifier(e.target.value)}
                    autoComplete="off"
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="modal-reset-code">
                    Mã đặt lại 6 chữ số *
                  </label>
                  <input
                    id="modal-reset-code"
                    name="mgr_reset_code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    className="input"
                    placeholder="Nhập mã 6 chữ số"
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    autoComplete="one-time-code"
                    required
                  />
                </div>

                <div style={{ marginBottom: '0.85rem' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setResetError(null);
                      setResetFieldErrors({});
                      setForgotMode('student');
                    }}
                  >
                    <ArrowLeft size={14} /> Quay lại khôi phục Sinh viên
                  </button>
                </div>
              </>
            )}

            <div className="row-between">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setView('login')}
              >
                <ArrowLeft size={14} /> Quay lại Đăng nhập
              </button>
              <button type="submit" className="btn btn-primary" disabled={resetSubmitting}>
                {resetSubmitting ? 'Đang kiểm tra...' : 'Xác nhận mã'}
              </button>
            </div>
          </form>
        ) : (
          <form key="forgot-confirm" id="ued-forgot-confirm-form" autoComplete="off" onSubmit={handleConfirmResetPassword}>
            <div className="alert alert-success">
              Mã hợp lệ! Vui lòng đặt mật khẩu mới cho tài khoản của bạn.
            </div>

            {resetError && (
              <div className="alert alert-error" role="alert">
                {resetError}
              </div>
            )}

            <div className="form-group">
              <label className="form-label" htmlFor="modal-reset-pw">
                Mật khẩu mới (ít nhất 8 ký tự) *
              </label>
              <div className="password-field">
                <input
                  ref={resetNewPwInputRef}
                  id="modal-reset-pw"
                  name="forgot_new_password"
                  type={showResetNewPw ? 'text' : 'password'}
                  className="input"
                  value={resetNewPw}
                  onChange={(e) => {
                    setResetNewPw(e.target.value);
                    setResetFieldErrors((p) => ({ ...p, newPassword: '' }));
                  }}
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowResetNewPw((p) => !p)}
                  aria-label={showResetNewPw ? 'Ẩn mật khẩu mới' : 'Hiện mật khẩu mới'}
                >
                  {showResetNewPw ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {resetFieldErrors.newPassword && (
                <div className="form-hint" style={{ color: '#b42318' }}>
                  {resetFieldErrors.newPassword}
                </div>
              )}
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="modal-reset-confirm">
                Xác nhận mật khẩu mới *
              </label>
              <div className="password-field">
                <input
                  id="modal-reset-confirm"
                  name="forgot_confirm_password"
                  type={showResetConfirmPw ? 'text' : 'password'}
                  className="input"
                  value={resetConfirmPw}
                  onChange={(e) => {
                    setResetConfirmPw(e.target.value);
                    setResetFieldErrors((p) => ({ ...p, confirmPassword: '' }));
                  }}
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowResetConfirmPw((p) => !p)}
                  aria-label={showResetConfirmPw ? 'Ẩn mật khẩu xác nhận' : 'Hiện mật khẩu xác nhận'}
                >
                  {showResetConfirmPw ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {resetFieldErrors.confirmPassword && (
                <div className="form-hint" style={{ color: '#b42318' }}>
                  {resetFieldErrors.confirmPassword}
                </div>
              )}
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={resetSubmitting}
              style={{ width: '100%' }}
            >
              {resetSubmitting ? 'Đang lưu mật khẩu...' : 'Lưu mật khẩu mới'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
