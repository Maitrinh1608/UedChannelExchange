import { Link } from 'react-router-dom';
import { Home, LogOut, Menu, ShieldCheck } from 'lucide-react';

interface ManagerHeaderProps {
  portalTitle: string;
  userName: string;
  onOpenDrawer: () => void;
  onLogout: () => void;
}

export function ManagerHeader({
  portalTitle,
  userName,
  onOpenDrawer,
  onLogout,
}: ManagerHeaderProps) {
  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[#e7dbc9] bg-white/95 px-4 py-2.5 backdrop-blur">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#d5c4ab] bg-[#fdfaf5] px-2.5 py-1.5 text-sm font-semibold text-[#123a6d] hover:bg-[#f4ece0] lg:hidden"
          onClick={onOpenDrawer}
          aria-label="Mở menu quản lý"
        >
          <Menu size={18} />
          <span>Menu</span>
        </button>

        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fef3c7] px-2.5 py-1 text-xs font-bold text-[#92400e]">
          <ShieldCheck size={14} />
          <span>Manager</span>
        </span>
        <strong className="hidden text-sm text-[#123a6d] sm:inline">{portalTitle}</strong>
      </div>

      <div className="flex items-center gap-2">
        <span className="hidden text-xs font-medium text-[#5c6b7d] md:inline">
          Xin chào, <strong className="text-[#182433]">{userName}</strong>
        </span>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#d5c4ab] bg-[#fdfaf5] px-2.5 py-1.5 text-xs font-semibold text-[#123a6d] no-underline hover:bg-[#f4ece0] hover:no-underline"
        >
          <Home size={14} />
          <span className="hidden sm:inline">Về trang chủ</span>
        </Link>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#fecaca] bg-[#fee2e2]/70 px-2.5 py-1.5 text-xs font-semibold text-[#b91c1c] hover:bg-[#fee2e2]"
        >
          <LogOut size={14} />
          <span className="hidden sm:inline">Đăng xuất</span>
        </button>
      </div>
    </header>
  );
}
