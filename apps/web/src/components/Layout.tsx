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
  ShieldCheck,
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
            <span className="brand-mark">UED</span>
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
                {user.role === 'manager' && (
                  <NavLink
                    to="/manager"
                    className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                  >
                    <ShieldCheck size={16} />
                    <span>Quản lý</span>
                  </NavLink>
                )}
                <button type="button" className="nav-link" onClick={handleLogout} title={`Đăng xuất (${user.fullName})`}>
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
          <div>
            <strong>UedChannelExchange</strong> – Kênh thanh lý, tặng và tìm đồ dùng sinh hoạt dành
            cho sinh viên Trường Đại học Sư phạm – Đại học Đà Nẵng.
          </div>
          <div>Chỉ giao nhận trực tiếp quanh khu vực trường/KTX • Không thu phí trung gian.</div>
        </div>
      </footer>
    </div>
  );
}
