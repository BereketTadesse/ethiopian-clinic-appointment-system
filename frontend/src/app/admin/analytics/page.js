'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRequireRole } from '@/lib/useRequireRole';
import { EMPTY_STATS, loadStats } from '@/lib/analytics';
import { Printer } from 'lucide-react';
import { Loading, Notice, PageHeader, Segmented } from '@/components/ui';

export default function AdminAnalyticsPage() {
  // Admin-only page: redirects to /login (or the user's own home) otherwise
  const { allowed } = useRequireRole('admin');

  // Timeframe Filter: 'month' | 'week' | 'today'
  const [timeframe, setTimeframe] = useState('month');

  const [stats, setStats] = useState(null);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (!allowed) return undefined;
    let stale = false; // ignore a slow answer for a timeframe that is no longer selected
    setStats(null);
    setLoadError('');
    loadStats(timeframe)
      .then((result) => { if (!stale) setStats(result); })
      .catch((err) => {
        if (!stale) setLoadError(err.response?.data?.message || 'Could not load analytics. Check that all three services are running.');
      });
    return () => { stale = true; };
  }, [allowed, timeframe]);

  const current = stats || EMPTY_STATS;
  const show = (value) => (stats ? value : '–');
  const percent = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
  const { gender, age, totalUsers: total } = current;
  const genders = [
    ['Male', gender.male, 'var(--chart-1)'],
    ['Female', gender.female, 'var(--chart-2)'],
    ['Not specified', gender.other, 'var(--line-strong)']
  ].filter(([, count], i) => i < 2 || count > 0);
  const ages = [
    ['Children, 0 to 14', age.children],
    ['Adults, 15 to 49', age.adults],
    ['Seniors, 50 and over', age.seniors],
    ['Birth date not given', age.unknown]
  ];

  if (!allowed) return <Loading full />;

  return (
    <div className="page">
      <div className="container stack">
        <div>
          <PageHeader title="Analytics" description="Patient registrations, visits and how full each doctor's schedule is.">
            <Segmented
              label="Period" value={timeframe} onChange={setTimeframe}
              options={[{ id: 'today', label: 'Today' }, { id: 'week', label: 'Last 7 days' }, { id: 'month', label: 'Last 30 days' }]}
            />
            <button type="button" onClick={() => window.print()} className="btn btn-secondary"><Printer size={16} /> Print</button>
          </PageHeader>
          {loadError && <Notice tone="bad">{loadError}</Notice>}
        </div>

        <div className="stats num">
          <div className="stat"><span className="stat-label">Completed visits</span><span className="stat-value">{show(current.patientsTreated)}</span><span className="stat-note">marked complete by a doctor</span></div>
          <div className="stat"><span className="stat-label">New patients</span><span className="stat-value">{show(total)}</span><span className="stat-note">accounts and family members</span></div>
          <div className="stat"><span className="stat-label">Active doctors</span><span className="stat-value">{show(current.activeDoctors)}</span><span className="stat-note">of {show(current.totalDoctors)} on staff</span></div>
        </div>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2 className="panel-title">Doctors</h2>
              <p className="panel-sub">Slots booked is the share of offered slots that patients took, up to today.</p>
            </div>
            <Link href="/admin/dashboard?tab=doctors" className="btn btn-secondary btn-sm no-print">Manage doctors</Link>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Doctor</th><th>Specialty</th><th className="right">Completed visits</th><th style={{ width: '38%' }}>Slots booked</th></tr></thead>
              <tbody>
                {current.doctors.length === 0 && (
                  <tr><td colSpan={4} className="cell-sub">{stats ? 'No doctors registered yet.' : loadError ? 'Not available.' : 'Loading…'}</td></tr>
                )}
                {current.doctors.map((doc) => {
                  const rate = percent(doc.booked, doc.offered);
                  return (
                    <tr key={doc.id}>
                      <td className="cell-main">{doc.name}</td>
                      <td>{doc.specialty}</td>
                      <td className="right num">{doc.completed}</td>
                      <td>
                        {doc.offered > 0 ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: '200px' }} title={`${doc.booked} of ${doc.offered} slots booked`}>
                            <div className="meter" style={{ flex: 1 }}><i style={{ width: `${rate}%` }} /></div>
                            <span className="num" style={{ whiteSpace: 'nowrap' }}>{rate}% <span className="cell-sub">({doc.booked} of {doc.offered})</span></span>
                          </div>
                        ) : <span className="cell-sub">No slots offered</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <div className="two-col">
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title">New patients by gender</h2></div>
            <div className="panel-body">
              <div className="split" aria-hidden="true">
                {total > 0 && genders.map(([label, count, color]) => count > 0 && (
                  <i key={label} title={`${label}: ${count} (${percent(count, total)}%)`} style={{ width: `${(count / total) * 100}%`, background: color }} />
                ))}
              </div>
              <div className="legend num">
                {genders.map(([label, count, color]) => (
                  <span key={label} style={{ '--c': color }}>{label} <strong>{show(count)}</strong>{stats && total > 0 && ` (${percent(count, total)}%)`}</span>
                ))}
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-head"><h2 className="panel-title">New patients by age</h2></div>
            <div className="panel-body" style={{ paddingTop: '10px', paddingBottom: '10px' }}>
              {ages.map(([label, count]) => (
                <div key={label} className="meter-row" title={`${label}: ${count} of ${total}`}>
                  <span>{label}</span>
                  <div className="meter"><i style={{ width: `${percent(count, total)}%` }} /></div>
                  <span className="val num">{show(count)} <span className="cell-sub">{stats && total > 0 && `(${percent(count, total)}%)`}</span></span>
                </div>
              ))}
            </div>
          </section>
        </div>

        <Notice>Revenue reports are not available yet. They need payment tracking for card and consultation fees.</Notice>
      </div>
    </div>
  );
}
