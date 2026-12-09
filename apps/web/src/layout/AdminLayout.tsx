import React from 'react';
import { ManagementShell, type SidebarNavGroup, type SidebarNavItem } from './ManagementShell';

interface AdminLayoutProps {
  portalTitle?: string;
  navItems?: SidebarNavItem[];
  navGroups?: SidebarNavGroup[];
  children: React.ReactNode;
}

export function AdminLayout({
  portalTitle = 'Quản trị hệ thống',
  navItems,
  navGroups,
  children,
}: AdminLayoutProps) {
  return (
    <ManagementShell
      requiredRole="admin"
      portalTitle={portalTitle}
      navItems={navItems}
      navGroups={navGroups}
    >
      {children}
    </ManagementShell>
  );
}
