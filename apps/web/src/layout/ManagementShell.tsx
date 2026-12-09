import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Home, LogOut, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AdminHeader } from './headers/AdminHeader';
import { ManagerHeader } from './headers/ManagerHeader';
import { AdminFooter } from './footers/AdminFooter';
import { ManagerFooter } from './footers/ManagerFooter';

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
      <div className="mx-auto max-w-[1120px] px-4 pt-10">
        <div className="empty-state">Đang kiểm tra phiên đăng nhập...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-[1120px] px-4 pt-10">
        <div className="card narrow-container text-center">
          <h1 className="page-heading">{portalTitle}</h1>
          <div className="alert alert-warning">
            Vui lòng đăng nhập bằng tài khoản {requiredRole === 'admin' ? 'Admin' : 'Manager'} để
            truy cập khu vực này.
          </div>
          <div className="row justify-center">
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
      <div className="mx-auto max-w-[1120px] px-4 pt-10">
        <div className="card narrow-container text-center">
          <h1 className="page-heading">Không có quyền truy cập</h1>
          <div className="alert alert-error">
            Tài khoản hiện tại (<strong>{user.fullName}</strong>) không thuộc vai trò{' '}
            {requiredRole === 'admin' ? 'Admin' : 'Manager'}.
          </div>
          <div className="row justify-center">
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
    <div className="mgmt-shell flex min-h-screen bg-[#f4ece0]">
      <div
        className={`mgmt-backdrop fixed inset-0 z-40 bg-[#0c2340]/50 transition-opacity lg:hidden ${
          drawerOpen ? 'open pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onClick={() => setDrawerOpen(false)}
        aria-hidden="true"
      />

      <aside
        className={`mgmt-sidebar fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col bg-[#0c2340] text-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          drawerOpen ? 'open translate-x-0' : '-translate-x-full'
        }`}
        aria-label={`Menu ${portalTitle}`}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 text-[0.96rem] font-bold text-white no-underline hover:no-underline"
          >
            <img
              src="/ued-logo.jpg"
              alt="Logo UED"
              className="h-8 w-8 rounded-full border-2 border-[#facc15] bg-white object-cover"
            />
            <span>{portalTitle}</span>
          </Link>
          <button
            type="button"
            className="rounded-lg border border-white/20 bg-white/10 p-1.5 text-white hover:bg-white/20 lg:hidden"
            onClick={() => setDrawerOpen(false)}
            aria-label="Đóng menu"
          >
            <X size={16} />
          </button>
        </div>

        <div className="border-b border-white/10 px-4 py-3 text-xs">
          <div className="font-bold text-white">{user.fullName}</div>
          <div className="mt-0.5 text-white/75">
            Vai trò: {requiredRole === 'admin' ? 'Admin' : 'Manager'}
          </div>
        </div>

        <nav className="mgmt-sidebar-nav flex-1 space-y-3 overflow-y-auto px-2.5 py-3">
          {(navGroups || [{ items: navItems || [] }]).map((group, idx) => (
            <div key={group.title || idx} className="space-y-1">
              {group.title && (
                <div className="px-3 pt-1 text-[11px] font-bold uppercase tracking-wider text-white/55">
                  {group.title}
                </div>
              )}
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setDrawerOpen(false)}
                  className={({ isActive }) =>
                    `mgmt-nav-link flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium no-underline transition hover:no-underline ${
                      isActive
                        ? 'active bg-[#2563eb] text-white shadow-sm'
                        : 'text-white/80 hover:bg-white/10 hover:text-white'
                    }`
                  }
                >
                  {item.icon}
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="space-y-1 border-t border-white/10 px-2.5 py-3">
          <Link
            to="/"
            className="mgmt-nav-link flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-white/80 no-underline transition hover:bg-white/10 hover:text-white hover:no-underline"
            onClick={() => setDrawerOpen(false)}
          >
            <Home size={16} />
            <span>Về trang chủ</span>
          </Link>
          <button
            type="button"
            className="mgmt-nav-link flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-white/80 transition hover:bg-white/10 hover:text-white"
            onClick={handleLogout}
          >
            <LogOut size={16} />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {requiredRole === 'admin' ? (
          <AdminHeader
            portalTitle={portalTitle}
            userName={user.fullName}
            onOpenDrawer={() => setDrawerOpen(true)}
            onLogout={handleLogout}
          />
        ) : (
          <ManagerHeader
            portalTitle={portalTitle}
            userName={user.fullName}
            onOpenDrawer={() => setDrawerOpen(true)}
            onLogout={handleLogout}
          />
        )}

        <main className="mx-auto w-full max-w-[1040px] flex-1 px-4 py-6 sm:px-6">{children}</main>

        {requiredRole === 'admin' ? <AdminFooter /> : <ManagerFooter />}
      </div>
    </div>
  );
}
