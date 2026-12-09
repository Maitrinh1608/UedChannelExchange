import React from 'react';
import { StudentHeader } from './headers/StudentHeader';
import { StudentFooter } from './footers/StudentFooter';

export function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-shell flex min-h-screen flex-col bg-[#f4ece0] text-[#182433]">
      <StudentHeader />
      <main className="main-content mx-auto w-full max-w-[1120px] flex-1 px-4 py-5">{children}</main>
      <StudentFooter />
    </div>
  );
}
