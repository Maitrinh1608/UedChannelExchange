import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Home, LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export interface SidebarNavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
}

export interface SidebarNavGroup {
  title?: string;
  items: SidebarNavItem[];
}

interface ManagementShellProps {
  requiredRole: 'admin' | 'manager';
  portalTitle: string;
  navItems?: SidebarNavItem[];
  navGroups?: SidebarNavGroup[];
  children: React.ReactNode;
}

export function ManagementShell({
  requiredRole,
  portalTitle,
  navItems,
  navGroups,
  children,
}: ManagementShellProps) {
  const { user, loading, logout, openAuthModal } = useAuth();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);

  async function handleLogout() {
    navigate('/', { replace: true });
    await logout();
  }

  if (loading) {
    return (
      <div className="main-content" style={{ paddingTop: '2.5rem' }}>
        <div className="empty-state">Đang kiểm tra phiên đăng nhập...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="main-content" style={{ paddingTop: '2.5rem' }}>
        <div className="card narrow-container" style={{ textAlign: 'center' }}>
          <h1 className="page-heading">{portalTitle}</h1>
          <div className="alert alert-warning">
            Vui lòng đăng nhập bằng tài khoản {requiredRole === 'admin' ? 'Admin' : 'Manager'} để
            truy cập khu vực này.
          </div>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={(e) => openAuthModal({ tab: 'login', triggerEl: e.currentTarget })}
            >
              Đăng nhập
            </button>
            <Link to="/" className="btn btn-secondary">
              Về trang chủ
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (user.role !== requiredRole) {
    const homePortal =
      user.role === 'admin'
        ? { to: '/admin/overview', label: 'Đi tới trang Quản trị (Admin)' }
        : user.role === 'manager'
          ? { to: '/manager/listings', label: 'Đi tới trang Quản lý (Manager)' }
          : null;

    return (
      <div className="main-content" style={{ paddingTop: '2.5rem' }}>
        <div className="card narrow-container" style={{ textAlign: 'center' }}>
          <h1 className="page-heading">Không có quyền truy cập</h1>
          <div className="alert alert-error">
            Tài khoản hiện tại (<strong>{user.fullName}</strong>) không thuộc vai trò{' '}
            {requiredRole === 'admin' ? 'Admin' : 'Manager'}.
          </div>
          <div className="row" style={{ justifyContent: 'center' }}>
            {homePortal && (
              <Link to={homePortal.to} className="btn btn-primary">
                {homePortal.label}
              </Link>
            )}
            <Link to="/" className="btn btn-secondary">
              Về trang chủ
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mgmt-shell">
      <div
        className={`mgmt-backdrop${drawerOpen ? ' open' : ''}`}
        onClick={() => setDrawerOpen(false)}
        aria-hidden="true"
      />

      <aside
        className={`mgmt-sidebar${drawerOpen ? ' open' : ''}`}
        aria-label={`Menu ${portalTitle}`}
      >
        <div className="mgmt-sidebar-header">
          <Link to="/" className="brand" style={{ fontSize: '0.96rem' }}>
            <img src="/ued-logo.jpg" alt="Logo UED" className="brand-logo" />
            <span>{portalTitle}</span>
          </Link>
          <button
            type="button"
            className="btn btn-secondary btn-sm mgmt-close-mobile"
            onClick={() => setDrawerOpen(false)}
            aria-label="Đóng menu"
          >
            <X size={16} />
          </button>
        </div>

        <div className="mgmt-sidebar-user">
          <div style={{ fontWeight: 700, color: '#ffffff' }}>{user.fullName}</div>
          <div style={{ opacity: 0.8 }}>
            Vai trò: {requiredRole === 'admin' ? 'Admin' : 'Manager'}
          </div>
        </div>

        <nav className="mgmt-sidebar-nav">
          {(navGroups || [{ items: navItems || [] }]).map((group, idx) => (
            <div key={group.title || idx} className="mgmt-nav-group">
              {group.title && <div className="mgmt-nav-group-title">{group.title}</div>}
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setDrawerOpen(false)}
                  className={({ isActive }) => `mgmt-nav-link${isActive ? ' active' : ''}`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="mgmt-sidebar-footer">
          <Link to="/" className="mgmt-nav-link" onClick={() => setDrawerOpen(false)}>
            <Home size={16} />
            <span>Về trang chủ</span>
          </Link>
          <button type="button" className="mgmt-nav-link" onClick={handleLogout}>
            <LogOut size={16} />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      <div className="mgmt-main">
        <div className="mgmt-mobile-bar">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setDrawerOpen(true)}
            aria-label="Mở menu quản trị"
          >
            <Menu size={17} />
            <span>Menu</span>
          </button>
          <strong>{portalTitle}</strong>
        </div>

        <main className="mgmt-content">{children}</main>
      </div>
    </div>
  );
}
