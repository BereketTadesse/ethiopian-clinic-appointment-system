'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '../context/AuthContext';
import {
  Building2, Calendar, CalendarDays, CalendarOff, ClipboardList, Clock, FileText, FlaskConical, LogOut, Plus,
  RefreshCw, Stethoscope, TestTube, TrendingUp, User, UserCheck, Users, X
} from 'lucide-react';
import BrandMark from './BrandMark';
import { Avatar } from './ui';
import { LAB_PREVIEW, useLabRequests } from '../lib/lab';

const ROLE_LABEL = { admin: 'Administrator', receptionist: 'Reception', doctor: 'Doctor', technician: 'Laboratory', patient: 'Patient' };

// The sidebar is the only navigation between sections: each item opens one section of a page.
const NAV = {
  admin: [
    ['Appointments', [
      ['Booked appointments', '/admin/dashboard', Calendar],
      ['Open slots', '/admin/dashboard?tab=open_slots', Clock],
      ['Completed visits', '/admin/dashboard?tab=treated', FileText],
      ['Analytics', '/admin/analytics', TrendingUp]
    ]],
    ['Staff', [
      ['Doctors', '/admin/dashboard?tab=doctors', Stethoscope],
      ['Receptionists', '/admin/dashboard?tab=receptionists', Users],
      ...(LAB_PREVIEW ? [['Lab technicians', '/admin/dashboard?tab=technicians', TestTube]] : []),
      ['Leave requests', '/admin/clinic?tab=leaves', CalendarOff]
    ]],
    ['Clinic', [
      ['Clinic profile', '/admin/clinic', Building2],
      ['Holidays', '/admin/clinic?tab=holidays', CalendarDays],
      ['Slot maintenance', '/admin/clinic?tab=maintenance', RefreshCw]
    ]]
  ],
  receptionist: [
    ['Front desk', [
      ["Today's queue", '/reception/dashboard', ClipboardList],
      ['Doctor availability', '/reception/dashboard?tab=slots', Calendar],
      ['Patients', '/reception/dashboard?tab=patients', Users]
    ]],
    ['Account', [['My account', '/profile', User]]]
  ],
  doctor: [
    ['Clinic', [
      ['My patients', '/doctor/dashboard', Stethoscope],
      ...(LAB_PREVIEW ? [['Lab results', '/doctor/lab-results', FlaskConical]] : []),
      ['Schedule and leave', '/doctor/profile', UserCheck]
    ]],
    ['Account', [['My account', '/profile', User]]],
    // Results live in one browser tab until the backend stores them, so the doctor can open the technician's page
    ...(LAB_PREVIEW ? [['Preview', [['Laboratory page', '/lab', TestTube]]]] : [])
  ],
  technician: [
    ['Laboratory', [['Requests', '/lab', TestTube]]],
    ['Account', [['My account', '/profile', User]]]
  ],
  patient: [
    ['My care', [
      ['Appointments', '/dashboard', Calendar],
      ['Family members', '/family-members', Users],
      ['Medical profile', '/profile', User]
    ]]
  ]
};

export default function Sidebar({ isOpen, onClose }) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [activeTabQuery, setActiveTabQuery] = useState(searchParams?.get('tab') || '');
  const { user, logout } = useAuth();
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    setActiveTabQuery(searchParams?.get('tab') || '');
  }, [searchParams, pathname]);

  useEffect(() => {
    const syncFromUrl = () => {
      try {
        const p = new URLSearchParams(window.location.search).get('tab');
        setActiveTabQuery(p || '');
      } catch (err) {}
    };
    const handleTabEvent = (e) => {
      setActiveTabQuery(e.detail?.tab || '');
    };
    syncFromUrl();
    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener('app:tab-change', handleTabEvent);
    return () => {
      window.removeEventListener('popstate', syncFromUrl);
      window.removeEventListener('app:tab-change', handleTabEvent);
    };
  }, []);

  const handleNavClick = (e, item) => {
    onClose();
    const [itemPath, itemQuery] = item.href.split('?');
    const targetTab = itemQuery ? new URLSearchParams(itemQuery).get('tab') || '' : '';

    if (pathname === itemPath) {
      e.preventDefault();
      router.push(item.href);
      setActiveTabQuery(targetTab);
      window.dispatchEvent(
        new CustomEvent('app:tab-change', {
          detail: { path: itemPath, tab: targetTab }
        })
      );
    } else {
      setActiveTabQuery(targetTab);
    }
  };

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  const role = user?.role || 'patient';
  const isAdmin = role === 'admin';
  const isDoctor = role === 'doctor';
  const isReceptionist = role === 'receptionist';
  const isTechnician = role === 'technician';
  const isPatient = !isAdmin && !isDoctor && !isReceptionist && !isTechnician;
  const newResults = useLabRequests().filter((r) => r.status === 'done' && !r.readAt).length;

  // Brand link destinations based on role
  const brandLink = isAdmin
    ? '/admin/dashboard'
    : isReceptionist
    ? '/reception/dashboard'
    : isDoctor
    ? '/doctor/dashboard'
    : isTechnician
    ? '/lab'
    : '/dashboard';

  const navSections = NAV[isAdmin ? 'admin' : isReceptionist ? 'receptionist' : isDoctor ? 'doctor' : isTechnician ? 'technician' : 'patient'];

  const isCurrent = (href) => {
    const [itemPath, itemQuery] = href.split('?');
    if (itemQuery) {
      return pathname === itemPath && activeTabQuery === new URLSearchParams(itemQuery).get('tab');
    }
    if (activeTabQuery) return false;
    return pathname === href || (!href.endsWith('/dashboard') && pathname.startsWith(href));
  };

  return (
    <>
      {isOpen && <button type="button" onClick={onClose} className="sidebar-backdrop" aria-label="Close menu" />}

      <aside className={`sidebar ${isOpen ? 'open' : ''}`} suppressHydrationWarning>
        <div className="sidebar-top">
          <BrandMark href={brandLink} onClick={onClose} />
          <button type="button" onClick={onClose} className="icon-btn only-mobile" aria-label="Close menu"><X size={18} /></button>
        </div>

        <nav className="sidebar-nav" aria-label="Main">
          {isMounted && isPatient && pathname !== '/dashboard' && (
            <Link href="/dashboard?book=1" className="btn btn-primary btn-block" onClick={onClose}>
              <Plus size={16} /> Book appointment
            </Link>
          )}
          {isMounted && navSections.map(([title, items]) => (
            <div key={title}>
              <p className="nav-title">{title}</p>
              {items.map(([name, href, Icon]) => (
                <Link
                  key={href}
                  href={href}
                  className="nav-item"
                  aria-current={isCurrent(href) ? 'page' : undefined}
                  onClick={(e) => handleNavClick(e, { href })}
                >
                  <Icon size={17} strokeWidth={1.8} aria-hidden="true" /> {name}
                  {href === '/doctor/lab-results' && newResults > 0 && <span className="nav-count">{newResults}<span className="sr-only"> new</span></span>}
                </Link>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot" suppressHydrationWarning>
          {isMounted && user && (
            <>
              <Link href="/profile" onClick={onClose} className="sidebar-user">
                <Avatar name={user.name} src={user.profilePicture} />
                <span style={{ minWidth: 0 }}>
                  <span className="name" style={{ display: 'block' }}>{user.name || 'My account'}</span>
                  <span className="role">{ROLE_LABEL[role] || 'Patient'}</span>
                </span>
              </Link>
              <button type="button" onClick={handleLogout} className="icon-btn" aria-label="Sign out" title="Sign out"><LogOut size={17} /></button>
            </>
          )}
          {isMounted && !user && <Link href="/login" className="btn btn-secondary btn-block">Sign in</Link>}
        </div>
      </aside>
    </>
  );
}
