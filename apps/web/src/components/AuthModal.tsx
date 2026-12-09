import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, KeyRound, Mail, ShieldCheck, X } from 'lucide-react';
import { api, type User } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { CardVerifier } from './CardVerifier';
import type { CardMatchResult } from '../lib/cardOcr';

type ModalView = 'login' | 'register' | 'forgot-verify' | 'forgot-confirm';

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
  const [emailVerificationEnabled, setEmailVerificationEnabled] = useState(false);
  const [emailDailyQuotaReached, setEmailDailyQuotaReached] = useState(false);
  const [emailDomain, setEmailDomain] = useState('ued.udn.vn');

  // Login form state
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginSuccess, setLoginSuccess] = useState<string | null>(null);

  // Register form state (preserved across failed submits / OCR updates)
  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [className, setClassName] = useState('');
  const [majorName, setMajorName] = useState('');
  const [phone, setPhone] = useState('');
  const [hasZalo, setHasZalo] = useState(false);
  const [email, setEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showRegPw, setShowRegPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [regSubmitting, setRegSubmitting] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [verifiedBanner, setVerifiedBanner] = useState<string | null>(null);

  // Dual verification state for registration
  const [verificationMethod, setVerificationMethod] = useState<'card' | 'email'>('card');
  const [emailOtpCode, setEmailOtpCode] = useState('');
  const [sendingEmailOtp, setSendingEmailOtp] = useState(false);
  const [emailJobId, setEmailJobId] = useState<string | null>(null);
  const [emailJobStatus, setEmailJobStatus] = useState<string | null>(null);
  const [emailJobMessage, setEmailJobMessage] = useState<string | null>(null);
  const [emailCooldownSec, setEmailCooldownSec] = useState(0);

  // Forgot password state
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetNewPw, setResetNewPw] = useState('');
  const [resetConfirmPw, setResetConfirmPw] = useState('');
  const [showResetNewPw, setShowResetNewPw] = useState(false);
  const [showResetConfirmPw, setShowResetConfirmPw] = useState(false);
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const loginInputRef = useRef<HTMLInputElement>(null);
  const regNameInputRef = useRef<HTMLInputElement>(null);
  const resetIdInputRef = useRef<HTMLInputElement>(null);
  const resetNewPwInputRef = useRef<HTMLInputElement>(null);

  const handleClose = useCallback(() => {
    const isAuthPath = location.pathname === '/login' || location.pathname === '/register';
    closeAuthModal(!isAuthPath);
    if (isAuthPath) {
      navigate('/', { replace: true });
    }
  }, [location.pathname, closeAuthModal, navigate]);

  // Đồng bộ view khi prop tab từ context thay đổi (chỉ khi mở modal hoặc bấm tab)
  useEffect(() => {
    if (authModalOpen) {
      setView(authModalTab);
      setLoginSuccess(null);
      setResetError(null);
    }
  }, [authModalOpen, authModalTab]);

  // Lắng nghe phím Esc độc lập, không đụng focus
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

  // Chỉ đặt focus vào ô nhập phù hợp khi mở modal hoặc chuyển view/tab, KHÔNG chạy lại khi đang gõ
  useEffect(() => {
    if (!authModalOpen) return;
    const id = window.requestAnimationFrame(() => {
      if (view === 'login') loginInputRef.current?.focus();
      else if (view === 'register') regNameInputRef.current?.focus();
      else if (view === 'forgot-verify') resetIdInputRef.current?.focus();
      else if (view === 'forgot-confirm') resetNewPwInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [authModalOpen, view]);

  // Tải cấu hình hỗ trợ và trạng thái xác nhận email trường khi mở modal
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

  // Đếm ngược 60s giữa 2 lần gửi mã email trường
  useEffect(() => {
    if (emailCooldownSec <= 0) return;
    const t = window.setTimeout(() => setEmailCooldownSec((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [emailCooldownSec]);

  // Theo dõi trạng thái job gửi email từ hàng chờ nền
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

  function validateRegisterBeforeSubmit(): string | null {
    if (fullName.trim().length < 2) {
      return 'Vui lòng nhập họ tên đầy đủ (ít nhất 2 ký tự).';
    }
    if (!/^[0-9A-Za-z]{6,20}$/.test(studentId.trim())) {
      return 'Mã sinh viên cần gồm 6-20 ký tự chữ hoặc số, không có khoảng trắng.';
    }
    if (regPassword.length < 8) {
      return 'Mật khẩu cần ít nhất 8 ký tự.';
    }
    if (regPassword !== confirmPassword) {
      return 'Xác nhận mật khẩu chưa khớp.';
    }
    return null;
  }

  async function handleCardVerified(match: CardMatchResult) {
    setRegError(null);
    const formErr = validateRegisterBeforeSubmit();
    if (formErr) {
      setRegError(formErr);
      return;
    }

    const finalClassName = className.trim() || match.extractedClassName || '';
    const finalMajorName = majorName.trim() || match.extractedMajorName || '';
    if (!className.trim() && match.extractedClassName) {
      setClassName(match.extractedClassName);
    }
    if (!majorName.trim() && match.extractedMajorName) {
      setMajorName(match.extractedMajorName);
    }

    setVerifiedBanner(match.message);
    setRegSubmitting(true);
    try {
      const res = await api.register({
        fullName: fullName.trim(),
        studentId: studentId.trim(),
        className: finalClassName || undefined,
        majorName: finalMajorName || undefined,
        phone: phone.trim() || undefined,
        hasZalo,
        email: email.trim() || undefined,
        password: regPassword,
        confirmPassword,
        verificationMethod: 'card',
        cardVerified: true,
      });
      setUser(res.user);
      setVerifiedBanner('Đã đối chiếu thông tin thẻ – Đang hoàn tất...');
      window.setTimeout(() => {
        finishAuthenticatedFlow(res.user);
      }, 650);
    } catch (err) {
      setRegError(err instanceof Error ? err.message : 'Đăng ký tài khoản thất bại.');
      setVerifiedBanner(null);
    } finally {
      setRegSubmitting(false);
    }
  }

  async function handleSendRegisterEmailCode() {
    setRegError(null);
    setVerifiedBanner(null);
    const trimmedId = studentId.trim();
    if (!/^[0-9A-Za-z]{6,20}$/.test(trimmedId)) {
      setRegError('Vui lòng nhập mã sinh viên hợp lệ (6-20 ký tự chữ hoặc số, giữ số 0 đầu) trước khi gửi mã.');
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
          : 'Không thể gửi mã qua email lúc này. Bạn hãy chọn Đối chiếu thẻ sinh viên.';
      if (msg.includes('Đã hết lượt gửi mã hôm nay')) {
        setEmailDailyQuotaReached(true);
      }
      setRegError(msg);
    } finally {
      setSendingEmailOtp(false);
    }
  }

  async function handleEmailRegisterSubmit() {
    setRegError(null);
    const formErr = validateRegisterBeforeSubmit();
    if (formErr) {
      setRegError(formErr);
      return;
    }
    if (!/^\d{6}$/.test(emailOtpCode.trim())) {
      setRegError('Vui lòng nhập đủ mã xác nhận gồm 6 chữ số từ hộp thư trường.');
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
        email: email.trim() || undefined,
        password: regPassword,
        confirmPassword,
        verificationMethod: 'email',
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

  async function handleVerifyResetCode(e: React.FormEvent) {
    e.preventDefault();
    setResetError(null);
    setResetSubmitting(true);
    try {
      const res = await api.verifyResetCode({
        identifier: resetIdentifier.trim(),
        code: resetCode.trim(),
      });
      setResetToken(res.resetToken);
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
    setResetSubmitting(true);
    try {
      const res = await api.confirmResetPassword({
        resetToken,
        newPassword: resetNewPw,
        confirmPassword: resetConfirmPw,
      });
      setResetCode('');
      setResetToken('');
      setResetNewPw('');
      setResetConfirmPw('');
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
          <form id="ued-login-form" onSubmit={handleLoginSubmit} autoComplete="on">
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
                  setResetIdentifier(loginIdentifier);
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
          <form id="ued-register-form" autoComplete="off" onSubmit={(e) => e.preventDefault()}>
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
                onChange={(e) => setFullName(e.target.value)}
                autoComplete="name"
                disabled={regSubmitting}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="modal-reg-student-id">
                Mã sinh viên *
              </label>
              <input
                id="modal-reg-student-id"
                name="reg_student_id"
                type="text"
                className="input"
                placeholder="Nhập đúng mã sinh viên (giữ nguyên số 0 ở đầu)"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                autoComplete="off"
                disabled={regSubmitting}
                required
              />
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

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="modal-reg-phone">
                  Số điện thoại
                </label>
                <input
                  id="modal-reg-phone"
                  name="reg_phone"
                  type="tel"
                  className="input"
                  placeholder="0905xxxxxx"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  autoComplete="tel"
                  disabled={regSubmitting}
                />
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
                <label className="form-label" htmlFor="modal-reg-email">
                  Email
                </label>
                <input
                  id="modal-reg-email"
                  name="reg_email"
                  type="email"
                  className="input"
                  placeholder="ten@ued.udn.vn"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  disabled={regSubmitting}
                />
              </div>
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
                  onChange={(e) => setRegPassword(e.target.value)}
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
                  onChange={(e) => setConfirmPassword(e.target.value)}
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
            </div>

            <div className="card-cream" style={{ marginTop: '0.5rem' }}>
              <div style={{ fontWeight: 700, color: '#123a6d', marginBottom: '0.45rem' }}>
                Bước 2: Chọn 1 trong 2 cách xác nhận sinh viên UED
              </div>
              <div className="row" style={{ marginBottom: '0.75rem', gap: '0.5rem' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${verificationMethod === 'email' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => {
                    setVerificationMethod('email');
                    setRegError(null);
                  }}
                >
                  <Mail size={15} /> Nhận mã qua email trường
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${verificationMethod === 'card' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => {
                    setVerificationMethod('card');
                    setRegError(null);
                  }}
                >
                  <ShieldCheck size={15} /> Đối chiếu thẻ sinh viên
                </button>
              </div>

              {verificationMethod === 'email' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" htmlFor="modal-reg-derived-email">
                      Email trường được suy ra (chỉ đọc)
                    </label>
                    <input
                      id="modal-reg-derived-email"
                      type="text"
                      className="input"
                      readOnly
                      value={`${studentId.trim() || '<ma-sinh-vien>'}@${emailDomain}`}
                    />
                    <div className="form-hint">
                      Hệ thống chỉ gửi mã tới đúng địa chỉ <strong>@ued.udn.vn</strong> khớp với
                      mã sinh viên bạn đã nhập.
                    </div>
                  </div>

                  {!emailVerificationEnabled ? (
                    <div className="alert alert-warning" style={{ marginBottom: 0 }}>
                      <div>
                        Luồng gửi mã qua email trường hiện đang tạm tắt trên hệ thống (chưa cấu
                        hình dịch vụ gửi mail / tên miền xác minh). Vui lòng dùng{' '}
                        <strong>Đối chiếu thẻ sinh viên</strong> để hoàn tất đăng ký.
                      </div>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ marginTop: '0.5rem' }}
                        onClick={() => {
                          setVerificationMethod('card');
                          setRegError(null);
                        }}
                      >
                        Chuyển sang Đối chiếu thẻ sinh viên
                      </button>
                    </div>
                  ) : emailDailyQuotaReached ? (
                    <div className="alert alert-warning" style={{ marginBottom: 0 }}>
                      <div>
                        Đã hết lượt gửi mã hôm nay. Bạn có thể đăng ký ngay bằng cách đối chiếu
                        thẻ sinh viên.
                      </div>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ marginTop: '0.5rem' }}
                        onClick={() => {
                          setVerificationMethod('card');
                          setRegError(null);
                        }}
                      >
                        Chuyển sang Đối chiếu thẻ sinh viên
                      </button>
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
                          className={`alert ${
                            emailJobStatus === 'failed'
                              ? 'alert-error'
                              : emailJobStatus === 'accepted'
                                ? 'alert-success'
                                : 'alert-info'
                          }`}
                          style={{ marginBottom: 0 }}
                        >
                          <div>
                            <strong>Trạng thái gửi email:</strong> {emailJobMessage}
                          </div>
                          {emailJobStatus === 'failed' && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{ marginTop: '0.45rem' }}
                              onClick={() => {
                                setVerificationMethod('card');
                                setRegError(null);
                              }}
                            >
                              Chuyển sang Đối chiếu thẻ sinh viên
                            </button>
                          )}
                        </div>
                      )}

                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label" htmlFor="modal-reg-email-otp">
                          Mã xác nhận 6 chữ số từ hộp thư trường *
                        </label>
                        <input
                          id="modal-reg-email-otp"
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          className="input"
                          placeholder="Nhập đủ 6 chữ số (giữ số 0 đầu)"
                          value={emailOtpCode}
                          onChange={(e) => setEmailOtpCode(e.target.value)}
                          disabled={regSubmitting}
                        />
                      </div>

                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={regSubmitting}
                        onClick={handleEmailRegisterSubmit}
                      >
                        {regSubmitting
                          ? 'Đang xác nhận và tạo tài khoản...'
                          : 'Xác nhận mã & Hoàn tất đăng ký'}
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <CardVerifier
                  studentId={studentId}
                  onVerified={handleCardVerified}
                  disabled={regSubmitting}
                />
              )}
            </div>
          </form>
        ) : view === 'forgot-verify' ? (
          <form onSubmit={handleVerifyResetCode}>
            <div className="alert alert-info">
              <strong>Hướng dẫn lấy mã đặt lại mật khẩu (6 chữ số):</strong>
              <div style={{ marginTop: 4 }}>
                Hệ thống V1 chưa gửi OTP tự động qua email. Vui lòng liên hệ{' '}
                {supportContact ? (
                  <>
                    hỗ trợ qua Zalo / SĐT: <strong>{supportContact}</strong>
                  </>
                ) : (
                  'Quản lý (Manager) hoặc Quản trị viên để xác minh và nhận mã đặt lại gồm 6 chữ số (hiệu lực 10 phút)'
                )}
                .
              </div>
            </div>

            {resetError && (
              <div className="alert alert-error" role="alert">
                {resetError}
              </div>
            )}

            <div className="form-group">
              <label className="form-label" htmlFor="modal-reset-id">
                Mã sinh viên / Mã tài khoản *
              </label>
              <input
                ref={resetIdInputRef}
                id="modal-reset-id"
                type="text"
                className="input"
                placeholder="Nhập mã sinh viên hoặc mã tài khoản"
                value={resetIdentifier}
                onChange={(e) => setResetIdentifier(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="modal-reset-code">
                Mã đặt lại 6 chữ số *
              </label>
              <input
                id="modal-reset-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                className="input"
                placeholder="Nhập đủ 6 chữ số (kể cả số 0 ở đầu)"
                value={resetCode}
                onChange={(e) => setResetCode(e.target.value)}
                required
              />
            </div>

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
          <form onSubmit={handleConfirmResetPassword}>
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
                  type={showResetNewPw ? 'text' : 'password'}
                  className="input"
                  value={resetNewPw}
                  onChange={(e) => setResetNewPw(e.target.value)}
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
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="modal-reset-confirm">
                Xác nhận mật khẩu mới *
              </label>
              <div className="password-field">
                <input
                  id="modal-reset-confirm"
                  type={showResetConfirmPw ? 'text' : 'password'}
                  className="input"
                  value={resetConfirmPw}
                  onChange={(e) => setResetConfirmPw(e.target.value)}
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
