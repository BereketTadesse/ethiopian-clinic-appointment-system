'use client';

import React, { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import Sidebar from './Sidebar';
import TopHeader from './TopHeader';

export default function AppShell({ children }) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Close sidebar automatically on navigation
  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  // Determine if the current page is a public marketing or authentication page
  const isPublicPage =
    pathname === '/' ||
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/forgot-password' ||
    pathname?.startsWith('/reset-password') ||
    pathname?.startsWith('/verify-email-update');

  // The landing page and the account pages bring their own full-page layout
  if (isPublicPage) return children;

  return (
    <div className="shell" suppressHydrationWarning>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="shell-main" suppressHydrationWarning>
        <TopHeader onToggleSidebar={() => setSidebarOpen(!sidebarOpen)} />
        <main style={{ flex: 1 }} suppressHydrationWarning>{children}</main>
      </div>
    </div>
  );
}
