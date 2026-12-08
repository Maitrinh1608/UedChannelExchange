import React from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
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
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/');
  }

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

            <NavLink
              to={user ? '/post' : '/login?redirect=/post'}
              className={({ isActive }) => `nav-link primary-cta${isActive ? ' active' : ''}`}
            >
              <PlusCircle size={16} />
              <span>Đăng tin</span>
            </NavLink>

            {user ? (
              <>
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
                <NavLink
                  to="/profile"
                  className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                >
                  {user.avatarUrl ? (
                    <img src={user.avatarUrl} alt={user.fullName} className="nav-avatar" />
                  ) : (
                    <UserIcon size={16} />
                  )}
                  <span>Hồ sơ</span>
                </NavLink>
                {user.role === 'manager' && (
                  <NavLink
                    to="/manager"
                    className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                  >
                    <ShieldCheck size={16} />
                    <span>Quản lý</span>
                  </NavLink>
                )}
                {user.role === 'admin' && (
                  <NavLink
                    to="/admin"
                    className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                  >
                    <Settings size={16} />
                    <span>Quản trị</span>
                  </NavLink>
                )}
                <button
                  type="button"
                  className="nav-link"
                  onClick={handleLogout}
                  title={`Đăng xuất (${user.fullName})`}
                >
                  <LogOut size={16} />
                  <span>Đăng xuất</span>
                </button>
              </>
            ) : (
              <>
                <NavLink
                  to="/login"
                  className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                >
                  <LogIn size={16} />
                  <span>Đăng nhập</span>
                </NavLink>
                <NavLink
                  to="/register"
                  className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                >
                  <UserPlus size={16} />
                  <span>Đăng ký</span>
                </NavLink>
              </>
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
                <li>
                  <Link to={user ? '/post' : '/login?redirect=/post'}>Đăng tin mới</Link>
                </li>
                <li>
                  <Link to={user ? '/messages' : '/login?redirect=/messages'}>Tin nhắn</Link>
                </li>
                <li>
                  <Link to={user ? '/profile' : '/login?redirect=/profile'}>Hồ sơ cá nhân</Link>
                </li>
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
