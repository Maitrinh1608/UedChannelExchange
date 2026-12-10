import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { api, type User } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { LoginForm } from './LoginForm';
import { StudentRegistrationForm } from './StudentRegistrationForm';
import { StudentPasswordResetForm } from './StudentPasswordResetForm';
import { ManagerPasswordResetForm } from './ManagerPasswordResetForm';
import { STUDENT_ID_RE } from './authShared';

type ModalView = 'login' | 'register' | 'student-reset' | 'manager-reset';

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

  const [loginPrefillId, setLoginPrefillId] = useState('');
  const [loginSuccessMsg, setLoginSuccessMsg] = useState<string | null>(null);
  const [resetPrefillStudentId, setResetPrefillStudentId] = useState('');
  const [resetPrefillManagerId, setResetPrefillManagerId] = useState('');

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
      setLoginSuccessMsg(null);
    }
  }, [authModalOpen, authModalTab]);

  // Đóng modal bằng phím Esc
  useEffect(() => {
    if (!authModalOpen) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalOpen, handleClose]);

  // Tải cấu hình hệ thống (tên miền email, quota, hỗ trợ Manager)
  useEffect(() => {
    if (authModalOpen && view !== 'login') {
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

  if (!authModalOpen) return null;

  function finishAuthenticatedFlow(loggedInUser: User) {
    setUser(loggedInUser);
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

  const isForgotView = view === 'student-reset' || view === 'manager-reset';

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
              ? 'Đăng nhập Trạm trao đổi UED'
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
          <LoginForm
            active={authModalOpen && view === 'login'}
            initialIdentifier={loginPrefillId}
            successMessage={loginSuccessMsg}
            onSuccess={finishAuthenticatedFlow}
            onForgotPassword={(currentIdentifier) => {
              if (STUDENT_ID_RE.test(currentIdentifier)) {
                setResetPrefillStudentId(currentIdentifier);
              } else {
                setResetPrefillManagerId(currentIdentifier);
              }
              setLoginSuccessMsg(null);
              setView('student-reset');
            }}
          />
        ) : view === 'register' ? (
          <StudentRegistrationForm
            active={authModalOpen && view === 'register'}
            emailDomain={emailDomain}
            emailVerificationEnabled={emailVerificationEnabled}
            emailDailyQuotaReached={emailDailyQuotaReached}
            onQuotaReached={() => setEmailDailyQuotaReached(true)}
            onSuccess={finishAuthenticatedFlow}
          />
        ) : view === 'student-reset' ? (
          <StudentPasswordResetForm
            active={authModalOpen && view === 'student-reset'}
            initialStudentId={resetPrefillStudentId}
            emailDomain={emailDomain}
            onSwitchToManager={() => setView('manager-reset')}
            onBackToLogin={() => setView('login')}
            onResetCompleted={(completedStudentId, message) => {
              if (completedStudentId) setLoginPrefillId(completedStudentId);
              setLoginSuccessMsg(message);
              setAuthModalTab('login');
              setView('login');
            }}
          />
        ) : (
          <ManagerPasswordResetForm
            active={authModalOpen && view === 'manager-reset'}
            initialIdentifier={resetPrefillManagerId}
            supportContact={supportContact}
            onSwitchToStudent={() => setView('student-reset')}
            onBackToLogin={() => setView('login')}
            onResetCompleted={(message) => {
              setLoginSuccessMsg(message);
              setAuthModalTab('login');
              setView('login');
            }}
          />
        )}
      </div>
    </div>
  );
}
