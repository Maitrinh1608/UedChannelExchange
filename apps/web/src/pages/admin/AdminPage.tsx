import {
  BarChart3,
  FolderTree,
  MapPin,
  SlidersHorizontal,
  Tags,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AdminLayout } from '../../layout/AdminLayout';
import type { SidebarNavItem } from '../../layout/ManagementShell';
import { ListingConfigSection } from '../../components/ListingConfigSection';
import { AdminOverviewSection } from './AdminOverviewSection';
import { AdminManagersSection } from './AdminManagersSection';

export type AdminSection =
  | 'overview'
  | 'listing-types'
  | 'categories'
  | 'item-conditions'
  | 'pickup-areas'
  | 'managers';

const ADMIN_NAV_ITEMS: SidebarNavItem[] = [
  { to: '/admin/overview', label: 'Tổng quan', icon: <BarChart3 size={17} /> },
  { to: '/admin/listing-types', label: 'Loại bài đăng', icon: <Tags size={17} /> },
  { to: '/admin/categories', label: 'Danh mục đồ dùng', icon: <FolderTree size={17} /> },
  { to: '/admin/item-conditions', label: 'Tình trạng món đồ', icon: <SlidersHorizontal size={17} /> },
  { to: '/admin/pickup-areas', label: 'Khu vực giao nhận', icon: <MapPin size={17} /> },
  { to: '/admin/managers', label: 'Tài khoản Manager', icon: <Users size={17} /> },
];

const SECTION_HEADINGS: Record<AdminSection, string> = {
  overview: 'Tổng quan hệ thống',
  'listing-types': 'Loại bài đăng',
  categories: 'Danh mục đồ dùng',
  'item-conditions': 'Tình trạng món đồ',
  'pickup-areas': 'Khu vực giao nhận',
  managers: 'Tài khoản Manager',
};

export function AdminPage({ section }: { section: AdminSection }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  return (
    <AdminLayout portalTitle="Quản trị hệ thống" navItems={ADMIN_NAV_ITEMS}>
      <h1 className="page-heading">{SECTION_HEADINGS[section]}</h1>
      <p className="page-sub">
        Cấu hình dữ liệu hệ thống Trạm trao đổi UED và quản lý tài khoản Manager.
      </p>

      {!isAdmin ? null : section === 'overview' ? (
        <AdminOverviewSection />
      ) : section === 'managers' ? (
        <AdminManagersSection />
      ) : (
        <ListingConfigSection section={section} />
      )}
    </AdminLayout>
  );
}
