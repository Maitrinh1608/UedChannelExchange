import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, X } from 'lucide-react';
import { api, type User } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { CardVerifier } from './CardVerifier';
import type { CardMatchResult } from '../lib/cardOcr';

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
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  // Login form state (preserved across tab switches / failed submits)
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Register form state (preserved across failed submits)
  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [username, setUsername] = useState('');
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

  useEffect(() => {
    if (!authModalOpen) return;
    window.requestAnimationFrame(() => closeBtnRef.current?.focus());

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!authModalOpen) return null;

  function handleClose() {
    const isAuthPath = location.pathname === '/login' || location.pathname === '/register';
    closeAuthModal(!isAuthPath);
    if (isAuthPath) {
      navigate('/', { replace: true });
    }
  }

  function finishAuthenticatedFlow(loggedInUser: User) {
    const pendingCallback = consumeStudentSuccessCallback();
    const targetRedirect = authRedirectTo;
    closeAuthModal(false);

    if (loggedInUser.role === 'admin') {
      navigate('/admin/listing-types', { replace: true });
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
    if (username.trim() && !/^[a-zA-Z0-9._-]{3,30}$/.test(username.trim())) {
      return 'Tên đăng nhập gồm 3-30 ký tự chữ, số, dấu chấm, gạch dưới hoặc gạch ngang.';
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
        username: username.trim() || undefined,
        className: finalClassName || undefined,
        majorName: finalMajorName || undefined,
        phone: phone.trim() || undefined,
        hasZalo,
        email: email.trim() || undefined,
        password: regPassword,
        confirmPassword,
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
            {authModalTab === 'login' ? 'Đăng nhập UedChannelExchange' : 'Đăng ký sinh viên UED'}
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleClose}
            aria-label="Đóng hộp thoại"
          >
            <X size={17} />
          </button>
        </div>

        <div className="tabs" role="tablist" aria-label="Chọn đăng nhập hoặc đăng ký">
          <button
            type="button"
            role="tab"
            aria-selected={authModalTab === 'login'}
            className={`tab-btn${authModalTab === 'login' ? ' active' : ''}`}
            onClick={() => setAuthModalTab('login')}
          >
            Đăng nhập
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={authModalTab === 'register'}
            className={`tab-btn${authModalTab === 'register' ? ' active' : ''}`}
            onClick={() => setAuthModalTab('register')}
          >
            Đăng ký
          </button>
        </div>

        {authModalTab === 'login' ? (
          <form onSubmit={handleLoginSubmit}>
            {loginError && (
              <div className="alert alert-error" role="alert">
                {loginError}
              </div>
            )}

            <div className="form-group">
              <label className="form-label" htmlFor="modal-login-id">
                Mã sinh viên / Tên đăng nhập / Mã Manager
              </label>
              <input
                id="modal-login-id"
                type="text"
                className="input"
                placeholder="Nhập mã sinh viên hoặc tên đăng nhập"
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

            <button
              type="submit"
              className="btn btn-primary"
              disabled={loginSubmitting}
              style={{ width: '100%' }}
            >
              {loginSubmitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
            </button>
          </form>
        ) : (
          <div>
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
                id="modal-reg-fullname"
                type="text"
                className="input"
                placeholder="Ví dụ: Nguyễn Minh Anh"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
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
                type="text"
                className="input"
                placeholder="Nhập đúng mã sinh viên (giữ nguyên số 0 ở đầu)"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                disabled={regSubmitting}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="modal-reg-username">
                Tên đăng nhập (tùy chọn)
              </label>
              <input
                id="modal-reg-username"
                type="text"
                className="input"
                placeholder="Ví dụ: minhanh.ued"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={regSubmitting}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="modal-reg-class">
                  Lớp
                </label>
                <input
                  id="modal-reg-class"
                  type="text"
                  className="input"
                  placeholder="24CNTT"
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  disabled={regSubmitting}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="modal-reg-major">
                  Ngành / Khoa
                </label>
                <input
                  id="modal-reg-major"
                  type="text"
                  className="input"
                  placeholder="Công nghệ thông tin"
                  value={majorName}
                  onChange={(e) => setMajorName(e.target.value)}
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
                  type="tel"
                  className="input"
                  placeholder="0905xxxxxx"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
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
                  type="email"
                  className="input"
                  placeholder="ten@ued.udn.vn"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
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
                  type={showRegPw ? 'text' : 'password'}
                  className="input"
                  placeholder="Ít nhất 8 ký tự"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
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
                  type={showConfirmPw ? 'text' : 'password'}
                  className="input"
                  placeholder="Nhập lại mật khẩu"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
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

            <CardVerifier
              studentId={studentId}
              onVerified={handleCardVerified}
              disabled={regSubmitting}
            />
          </div>
        )}
      </div>
    </div>
  );
}
