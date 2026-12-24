'use client';

import React, { useState, useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useClinic } from '../context/ClinicContext';
import { clinicApi } from '../lib/api';
import { Menu } from 'lucide-react';
import PageGuide from './PageGuide';
import { formatClinicTime } from '@/lib/time';

// path -> [section, default title, { tab: title }]
const PAGES = [
  ['/admin/dashboard', 'Appointments', 'Booked appointments', { open_slots: 'Open slots', treated: 'Completed visits', doctors: 'Doctors', receptionists: 'Receptionists', technicians: 'Lab technicians' }],
  ['/admin/clinic', 'Clinic', 'Clinic profile', { leaves: 'Leave requests', holidays: 'Holidays', maintenance: 'Slot maintenance' }],
  ['/admin/analytics', 'Appointments', 'Analytics'],
  ['/reception/dashboard', 'Front desk', "Today's queue", { slots: 'Doctor availability', patients: 'Patients' }],
  ['/doctor/dashboard', 'Clinic', 'My patients'],
  ['/doctor/lab-results', 'Clinic', 'Lab results'],
  ['/lab', 'Laboratory', 'Requests'],
  ['/doctor/profile', 'Clinic', 'Schedule and leave'],
  ['/family-members', 'My care', 'Family members'],
  ['/profile', 'Account', 'Profile'],
  ['/dashboard', 'My care', 'Appointments']
];
const STAFF_TABS = ['doctors', 'receptionists', 'technicians', 'leaves'];

export default function TopHeader({ onToggleSidebar }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [currentTab, setCurrentTab] = useState(searchParams?.get('tab') || '');
  const { clinic } = useClinic();
  const [runtimeStatus, setRuntimeStatus] = useState(null);

  useEffect(() => {
    setCurrentTab(searchParams?.get('tab') || '');
  }, [searchParams, pathname]);

  useEffect(() => {
    const handleTabEvent = (e) => {
      setCurrentTab(e.detail?.tab || '');
    };
    window.addEventListener('app:tab-change', handleTabEvent);
    return () => window.removeEventListener('app:tab-change', handleTabEvent);
  }, []);

  useEffect(() => {
    let isMounted = true;
    const fetchStatus = async () => {
      try {
        const res = await clinicApi.get('/status');
        if (isMounted && res.data?.success) {
          setRuntimeStatus(res.data);
        }
      } catch (err) {
        // Silently fallback to clinic working hours from context
      }
    };
    fetchStatus();
    return () => { isMounted = false; };
  }, []);

  const page = PAGES.find(([path]) => pathname.startsWith(path));
  const section = STAFF_TABS.includes(currentTab) ? 'Staff' : page?.[1];
  const title = page ? page[3]?.[currentTab] || page[2] : '';

  const [isMounted, setIsMounted] = useState(false);
  const [todayStr, setTodayStr] = useState('');

  useEffect(() => {
    setIsMounted(true);
    try {
      setTodayStr(
        new Date().toLocaleDateString('en-US', {
          timeZone: 'Africa/Addis_Ababa',
          weekday: 'short',
          month: 'short',
          day: 'numeric'
        })
      );
    } catch {
      // ignore
    }
  }, []);

  // Unknown until the clinic service answers: never claim "open" on a failed request.
  const isOpen = runtimeStatus?.isOpen;
  const { openTime, closeTime } = clinic?.workingHours || {};

  return (
    <header className="topbar">
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
        <button type="button" onClick={onToggleSidebar} className="icon-btn only-mobile" aria-label="Open menu"><Menu size={20} /></button>
        <div className="crumbs">
          {section && <span className="parent">{section}</span>}
          {section && <span className="parent" aria-hidden="true">/</span>}
          <strong>{title}</strong>
        </div>
      </div>

      <div className="topbar-meta">
        {isMounted && todayStr && <span className="date">{todayStr}</span>}
        {runtimeStatus && (
          <span>
            <span className={`dot ${isOpen ? 'ok' : 'bad'}`} />
            {isOpen ? 'Clinic open' : 'Clinic closed'}
            {isOpen && openTime && <span className="hours" style={{ color: 'var(--muted)' }}> until {formatClinicTime(closeTime)}</span>}
          </span>
        )}
        <PageGuide />
      </div>
    </header>
  );
}
