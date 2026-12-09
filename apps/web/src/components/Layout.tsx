import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  Flag,
  Home,
  LogIn,
  LogOut,
  MessageSquare,
  Package,
  PlusCircle,
  Settings,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, loading, logout, openAuthModal } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setAvatarFailed(false);
  }, [user?.avatarUrl]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  async function handleLogout() {
    setMenuOpen(false);
    navigate('/', { replace: true });
    await logout();
  }

  const initialChar = (user?.fullName || 'U').trim().charAt(0).toUpperCase();

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand">
            <img src="/ued-logo.jpg" alt="Logo UED" className="brand-logo" />
            <span>UedChannelExchange</span>
          </Link>

          <nav className="nav-links" aria-label="Điều hướng chính">
            <NavLink to="/" end className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              <Home size={16} />
              <span>Trang chủ</span>
            </NavLink>

            {loading ? null : !user ? (
              <>
                <button
                  type="button"
                  className="nav-link primary-cta"
                  onClick={(e) =>
                    openAuthModal({
                      tab: 'login',
                      redirectTo: '/post',
                      triggerEl: e.currentTarget,
                    })
                  }
                >
                  <PlusCircle size={16} />
                  <span>Đăng tin</span>
                </button>
                <button
                  type="button"
                  className="nav-link"
                  onClick={(e) =>
                    openAuthModal({
                      tab: 'login',
                      triggerEl: e.currentTarget,
                    })
                  }
                >
                  <LogIn size={16} />
                  <span>Đăng nhập / Đăng ký</span>
                </button>
              </>
            ) : user.role === 'student' ? (
              <>
                <NavLink
                  to="/post"
                  className={({ isActive }) => `nav-link primary-cta${isActive ? ' active' : ''}`}
                >
                  <PlusCircle size={16} />
                  <span>Đăng tin</span>
                </NavLink>
                <NavLink
                  to="/my-listings"
                  className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                >
                  <Package size={16} />
                  <span>Tin của tôi</span>
                </NavLink>
                <NavLink
                  to="/messages"
                  className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                >
                  <MessageSquare size={16} />
                  <span>Tin nhắn</span>
                </NavLink>
                <NavLink
                  to="/my-reports"
                  className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                >
                  <Flag size={16} />
                  <span>Báo cáo</span>
                </NavLink>
                <div className="account-menu-wrap" ref={menuRef}>
                  <button
                    type="button"
                    className="nav-link account-trigger"
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    onClick={() => setMenuOpen((prev) => !prev)}
                  >
                    {user.avatarUrl && !avatarFailed ? (
                      <img
                        src={user.avatarUrl}
                        alt={user.fullName}
                        className="nav-avatar"
                        onError={() => setAvatarFailed(true)}
                      />
                    ) : (
                      <span className="nav-avatar-fallback" aria-hidden="true">
                        {initialChar}
                      </span>
                    )}
                    <span className="account-name">{user.fullName}</span>
                    <ChevronDown size={15} />
                  </button>

                  {menuOpen && (
                    <div className="account-dropdown" role="menu">
                      <div className="account-dropdown-header">{user.fullName}</div>
                      <Link
                        to="/profile"
                        role="menuitem"
                        className="account-dropdown-item"
                        onClick={() => setMenuOpen(false)}
                      >
                        <UserIcon size={15} />
                        <span>Hồ sơ cá nhân</span>
                      </Link>
                      <button
                        type="button"
                        role="menuitem"
                        className="account-dropdown-item danger"
                        onClick={handleLogout}
                      >
                        <LogOut size={15} />
                        <span>Đăng xuất</span>
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="account-menu-wrap" ref={menuRef}>
                <button
                  type="button"
                  className="nav-link account-trigger"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((prev) => !prev)}
                >
                  {user.avatarUrl && !avatarFailed ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.fullName}
                      className="nav-avatar"
                      onError={() => setAvatarFailed(true)}
                    />
                  ) : (
                    <span className="nav-avatar-fallback" aria-hidden="true">
                      {initialChar}
                    </span>
                  )}
                  <span className="account-name">{user.fullName}</span>
                  <ChevronDown size={15} />
                </button>

                {menuOpen && (
                  <div className="account-dropdown" role="menu">
                    <div className="account-dropdown-header">
                      <div>{user.fullName}</div>
                      <div style={{ fontSize: '0.78rem', fontWeight: 500, color: '#5c6b7d', marginTop: 2 }}>
                        Vai trò: {user.role === 'admin' ? 'Admin' : 'Manager'}
                      </div>
                    </div>
                    {user.role === 'manager' ? (
                      <Link
                        to="/manager/listings"
                        role="menuitem"
                        className="account-dropdown-item"
                        onClick={() => setMenuOpen(false)}
                      >
                        <ShieldCheck size={15} />
                        <span>Khu vực Quản lý</span>
                      </Link>
                    ) : (
                      <Link
                        to="/admin/overview"
                        role="menuitem"
                        className="account-dropdown-item"
                        onClick={() => setMenuOpen(false)}
                      >
                        <Settings size={15} />
                        <span>Khu vực Quản trị</span>
                      </Link>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      className="account-dropdown-item danger"
                      onClick={handleLogout}
                    >
                      <LogOut size={15} />
                      <span>Đăng xuất</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </nav>
        </div>
      </header>

      <main className="main-content">{children}</main>

      <footer className="footer">
        <div className="footer-inner">
          <div className="footer-grid">
            <div>
              <div className="row" style={{ marginBottom: '0.55rem' }}>
                <img src="/ued-logo.jpg" alt="Logo UED" className="brand-logo" />
                <strong style={{ color: '#ffffff', fontSize: '1rem' }}>UedChannelExchange</strong>
              </div>
              <p style={{ margin: 0, lineHeight: 1.55 }}>
                Kênh thanh lý, tặng 0đ và tìm đồ dùng sinh hoạt dành riêng cho sinh viên Trường Đại
                học Sư phạm – Đại học Đà Nẵng.
              </p>
            </div>

            <div>
              <h3 className="footer-col-title">Điều hướng nhanh</h3>
              <ul className="footer-links">
                <li>
                  <Link to="/">Trang chủ</Link>
                </li>
                {!user ? (
                  <>
                    <li>
                      <button
                        type="button"
                        className="nav-link"
                        style={{ padding: 0, fontSize: 'inherit' }}
                        onClick={(e) =>
                          openAuthModal({ tab: 'login', redirectTo: '/post', triggerEl: e.currentTarget })
                        }
                      >
                        Đăng tin mới
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        className="nav-link"
                        style={{ padding: 0, fontSize: 'inherit' }}
                        onClick={(e) => openAuthModal({ tab: 'login', triggerEl: e.currentTarget })}
                      >
                        Đăng nhập / Đăng ký
                      </button>
                    </li>
                  </>
                ) : user.role === 'student' ? (
                  <>
                    <li>
                      <Link to="/post">Đăng tin mới</Link>
                    </li>
                    <li>
                      <Link to="/messages">Tin nhắn</Link>
                    </li>
                    <li>
                      <Link to="/profile">Hồ sơ cá nhân</Link>
                    </li>
                  </>
                ) : user.role === 'manager' ? (
                  <li>
                    <Link to="/manager/listings">Khu vực Quản lý</Link>
                  </li>
                ) : (
                  <li>
                    <Link to="/admin/overview">Khu vực Quản trị</Link>
                  </li>
                )}
              </ul>
            </div>

            <div>
              <h3 className="footer-col-title">Giao nhận & An toàn</h3>
              <ul className="footer-links">
                <li>Chỉ giao nhận trực tiếp quanh khu vực trường, KTX UED và Hòa Khánh.</li>
                <li>Kiểm tra kỹ món đồ trước khi nhận, trao đổi điểm hẹn cụ thể qua chat.</li>
                <li>Dùng nút Báo vấn đề kèm ảnh/video minh chứng nếu phát sinh sự cố.</li>
              </ul>
            </div>
          </div>

          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} UedChannelExchange</span>
            <span>
              Phát triển bởi{' '}
              <a
                href="https://github.com/Kad1711"
                target="_blank"
                rel="noreferrer"
                className="footer-copyright-link"
              >
                Kad1711
              </a>
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
