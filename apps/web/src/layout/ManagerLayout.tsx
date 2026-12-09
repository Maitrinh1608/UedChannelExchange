import React from 'react';
import { ManagementShell, type SidebarNavGroup, type SidebarNavItem } from './ManagementShell';

interface ManagerLayoutProps {
  portalTitle?: string;
  navItems?: SidebarNavItem[];
  navGroups?: SidebarNavGroup[];
  children: React.ReactNode;
}

export function ManagerLayout({
  portalTitle = 'Khu vực Quản lý',
  navItems,
  navGroups,
  children,
}: ManagerLayoutProps) {
  return (
    <ManagementShell
      requiredRole="manager"
      portalTitle={portalTitle}
      navItems={navItems}
      navGroups={navGroups}
    >
      {children}
    </ManagementShell>
  );
}
