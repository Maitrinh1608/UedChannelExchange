import {
  ClipboardCheck,
  Flag,
  FolderTree,
  MapPin,
  SlidersHorizontal,
  Tags,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ManagerLayout } from '../../layout/ManagerLayout';
import type { SidebarNavGroup } from '../../layout/ManagementShell';
import { ListingConfigSection } from '../../components/ListingConfigSection';
import { ManagerListingsSection } from './ManagerListingsSection';
import { ManagerStudentsSection } from './ManagerStudentsSection';
import { ManagerReportsSection } from './ManagerReportsSection';

export type ManagerSection =
  | 'listings'
  | 'students'
  | 'reports'
  | 'listing-types'
  | 'categories'
  | 'item-conditions'
  | 'pickup-areas';

const MANAGER_NAV_GROUPS: SidebarNavGroup[] = [
  {
    title: 'Vận hành',
    items: [
      { to: '/manager/listings', label: 'Duyệt bài đăng', icon: <ClipboardCheck size={17} /> },
      { to: '/manager/students', label: 'Sinh viên', icon: <Users size={17} /> },
      { to: '/manager/reports', label: 'Báo cáo & minh chứng', icon: <Flag size={17} /> },
    ],
  },
  {
    title: 'Cấu hình bài đăng',
    items: [
      { to: '/manager/listing-types', label: 'Loại bài đăng', icon: <Tags size={17} /> },
      { to: '/manager/categories', label: 'Danh mục đồ dùng', icon: <FolderTree size={17} /> },
      { to: '/manager/item-conditions', label: 'Tình trạng món đồ', icon: <SlidersHorizontal size={17} /> },
      { to: '/manager/pickup-areas', label: 'Khu vực giao nhận', icon: <MapPin size={17} /> },
    ],
  },
];

const SECTION_HEADINGS: Record<ManagerSection, string> = {
  listings: 'Duyệt bài đăng',
  students: 'Quản lý Sinh viên',
  reports: 'Báo cáo & minh chứng',
  'listing-types': 'Loại bài đăng',
  categories: 'Danh mục đồ dùng',
  'item-conditions': 'Tình trạng món đồ',
  'pickup-areas': 'Khu vực giao nhận',
};

export function ManagerPage({ section }: { section: ManagerSection }) {
  const { user } = useAuth();
  const isManager = user?.role === 'manager';

  return (
    <ManagerLayout portalTitle="Khu vực Quản lý" navGroups={MANAGER_NAV_GROUPS}>
      <h1 className="page-heading">{SECTION_HEADINGS[section]}</h1>
      <p className="page-sub">
        Duyệt bài đăng sinh viên trước khi công khai, quản lý tài khoản sinh viên và xử lý báo cáo.
      </p>

      {!isManager ? null : section === 'listings' ? (
        <ManagerListingsSection />
      ) : section === 'students' ? (
        <ManagerStudentsSection />
      ) : section === 'reports' ? (
        <ManagerReportsSection />
      ) : (
        <ListingConfigSection section={section} />
      )}
    </ManagerLayout>
  );
}
