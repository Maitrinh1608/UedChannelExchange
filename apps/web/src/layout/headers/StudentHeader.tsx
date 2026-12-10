import { useEffect, useRef, useState } from 'react';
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
import { useAuth } from '../../context/AuthContext';
import { APP_DISPLAY_NAME } from '../../lib/constants';

export function StudentHeader() {
  const { user, loading, unreadMessagesCount, logout, openAuthModal } = useAuth();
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
    <header className="topbar sticky top-0 z-40 bg-[#123a6d] text-white shadow-sm">
      <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <Link
          to="/"
          className="inline-flex items-center gap-2.5 font-bold tracking-tight text-white no-underline hover:no-underline"
        >
          <img
            src="/ued-logo.jpg"
            alt="Logo UED"
            className="h-9 w-9 rounded-full border-2 border-[#facc15] bg-white object-cover"
          />
          <span className="text-[1.06rem]">{APP_DISPLAY_NAME}</span>
        </Link>

        <nav className="flex flex-wrap items-center gap-1.5" aria-label="Điều hướng chính">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `nav-link inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-white/90 transition hover:bg-white/15 hover:text-white hover:no-underline ${
                isActive ? 'active bg-white/20 text-white' : ''
              }`
            }
          >
            <Home size={16} />
            <span>Trang chủ</span>
          </NavLink>

          {loading ? null : !user ? (
            <>
              <button
                type="button"
                className="nav-link primary-cta inline-flex items-center gap-1.5 rounded-lg bg-[#fdfaf5] px-3 py-1.5 text-sm font-semibold text-[#123a6d] transition hover:bg-[#f4ece0]"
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
                className="nav-link inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-white/90 transition hover:bg-white/15 hover:text-white"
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
                className={({ isActive }) =>
                  `nav-link primary-cta inline-flex items-center gap-1.5 rounded-lg bg-[#fdfaf5] px-3 py-1.5 text-sm font-semibold text-[#123a6d] transition hover:bg-[#f4ece0] hover:no-underline ${
                    isActive ? 'active ring-2 ring-[#facc15]' : ''
                  }`
                }
              >
                <PlusCircle size={16} />
                <span>Đăng tin</span>
              </NavLink>
              <NavLink
                to="/my-listings"
                className={({ isActive }) =>
                  `nav-link inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-white/90 transition hover:bg-white/15 hover:text-white hover:no-underline ${
                    isActive ? 'active bg-white/20 text-white' : ''
                  }`
                }
              >
                <Package size={16} />
                <span>Tin của tôi</span>
              </NavLink>
              <NavLink
                to="/messages"
                className={({ isActive }) =>
                  `nav-link inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-white/90 transition hover:bg-white/15 hover:text-white hover:no-underline ${
                    isActive ? 'active bg-white/20 text-white' : ''
                  }`
                }
              >
                <MessageSquare size={16} />
                <span>Tin nhắn</span>
                {unreadMessagesCount > 0 && (
                  <span
                    className="ml-0.5 inline-flex min-w-[1.2rem] items-center justify-center rounded-full bg-[#facc15] px-1.5 py-0.5 text-[11px] font-bold leading-none text-[#123a6d]"
                    aria-label={`${unreadMessagesCount} tin nhắn chưa đọc`}
                  >
                    {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                  </span>
                )}
              </NavLink>
              <NavLink
                to="/my-reports"
                className={({ isActive }) =>
                  `nav-link inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-white/90 transition hover:bg-white/15 hover:text-white hover:no-underline ${
                    isActive ? 'active bg-white/20 text-white' : ''
                  }`
                }
              >
                <Flag size={16} />
                <span>Báo cáo</span>
              </NavLink>

              <div className="account-menu-wrap relative" ref={menuRef}>
                <button
                  type="button"
                  className="nav-link account-trigger inline-flex items-center gap-2 rounded-full bg-white/12 px-2.5 py-1 text-sm font-medium text-white transition hover:bg-white/20"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((prev) => !prev)}
                >
                  {user.avatarUrl && !avatarFailed ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.fullName}
                      className="nav-avatar h-7 w-7 rounded-full border border-white/40 object-cover"
                      onError={() => setAvatarFailed(true)}
                    />
                  ) : (
                    <span
                      className="nav-avatar-fallback inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#facc15] text-xs font-bold text-[#0c2340]"
                      aria-hidden="true"
                    >
                      {initialChar}
                    </span>
                  )}
                  <span className="account-name max-w-[110px] truncate sm:max-w-[160px]">
                    {user.fullName}
                  </span>
                  <ChevronDown size={15} />
                </button>

                {menuOpen && (
                  <div
                    className="account-dropdown absolute right-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-xl border border-[#e7dbc9] bg-white py-1 text-[#182433] shadow-lg"
                    role="menu"
                  >
                    <div className="account-dropdown-header border-b border-[#f4ece0] px-3.5 py-2.5 text-sm font-bold text-[#123a6d]">
                      {user.fullName}
                    </div>
                    <Link
                      to="/profile"
                      role="menuitem"
                      className="account-dropdown-item flex items-center gap-2 px-3.5 py-2 text-sm text-[#182433] no-underline hover:bg-[#f4ece0] hover:no-underline"
                      onClick={() => setMenuOpen(false)}
                    >
                      <UserIcon size={15} />
                      <span>Hồ sơ cá nhân</span>
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      className="account-dropdown-item danger flex w-full items-center gap-2 px-3.5 py-2 text-left text-sm text-[#b91c1c] hover:bg-[#fee2e2]"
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
            <div className="account-menu-wrap relative" ref={menuRef}>
              <button
                type="button"
                className="nav-link account-trigger inline-flex items-center gap-2 rounded-full bg-white/12 px-2.5 py-1 text-sm font-medium text-white transition hover:bg-white/20"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((prev) => !prev)}
              >
                {user.avatarUrl && !avatarFailed ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.fullName}
                    className="nav-avatar h-7 w-7 rounded-full border border-white/40 object-cover"
                    onError={() => setAvatarFailed(true)}
                  />
                ) : (
                  <span
                    className="nav-avatar-fallback inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#facc15] text-xs font-bold text-[#0c2340]"
                    aria-hidden="true"
                  >
                    {initialChar}
                  </span>
                )}
                <span className="account-name max-w-[110px] truncate sm:max-w-[160px]">
                  {user.fullName}
                </span>
                <ChevronDown size={15} />
              </button>

              {menuOpen && (
                <div
                  className="account-dropdown absolute right-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-xl border border-[#e7dbc9] bg-white py-1 text-[#182433] shadow-lg"
                  role="menu"
                >
                  <div className="account-dropdown-header border-b border-[#f4ece0] px-3.5 py-2.5 text-sm font-bold text-[#123a6d]">
                    <div>{user.fullName}</div>
                    <div className="mt-0.5 text-xs font-medium text-[#5c6b7d]">
                      Vai trò: {user.role === 'admin' ? 'Admin' : 'Manager'}
                    </div>
                  </div>
                  {user.role === 'manager' ? (
                    <Link
                      to="/manager/listings"
                      role="menuitem"
                      className="account-dropdown-item flex items-center gap-2 px-3.5 py-2 text-sm text-[#182433] no-underline hover:bg-[#f4ece0] hover:no-underline"
                      onClick={() => setMenuOpen(false)}
                    >
                      <ShieldCheck size={15} />
                      <span>Khu vực Quản lý</span>
                    </Link>
                  ) : (
                    <Link
                      to="/admin/overview"
                      role="menuitem"
                      className="account-dropdown-item flex items-center gap-2 px-3.5 py-2 text-sm text-[#182433] no-underline hover:bg-[#f4ece0] hover:no-underline"
                      onClick={() => setMenuOpen(false)}
                    >
                      <Settings size={15} />
                      <span>Khu vực Quản trị</span>
                    </Link>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className="account-dropdown-item danger flex w-full items-center gap-2 px-3.5 py-2 text-left text-sm text-[#b91c1c] hover:bg-[#fee2e2]"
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
  );
}
