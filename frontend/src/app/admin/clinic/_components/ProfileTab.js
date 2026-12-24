'use client';

import { LogoMark } from '@/components/Logo';
import React from 'react';
import { ClinicTime, Details } from '@/components/ui';
import { formatClinicRange } from '@/lib/time';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export default function ProfileTab({ clinicProfile: c, runtimeStatus }) {
  const { latitude, longitude } = c.location.coordinates;
  const hours = formatClinicRange(c.workingHours.openTime, c.workingHours.closeTime);
  const missing = <span style={{ color: 'var(--muted)', fontWeight: 400 }}>Not set</span>;
  return (
    <>
      <section className="panel" style={{ overflow: 'hidden' }}>
        {c.media.coverImage && <img src={c.media.coverImage} alt="" style={{ width: '100%', height: '180px', objectFit: 'cover', display: 'block' }} />}
        <div className="panel-body" style={{ display: 'flex', gap: '18px', alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <span className={`brand-mark ${c.media.logo ? 'has-logo' : ''}`} style={{ width: '56px', height: '56px' }}>
            {c.media.logo ? <img src={c.media.logo} alt="" /> : <LogoMark size={42} />}
          </span>
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 600, margin: 0 }}>{c.name || 'Clinic name not set'}</h2>
            <p style={{ margin: '4px 0 0', color: 'var(--ink-2)', maxWidth: '70ch' }}>{c.description || 'No description yet.'}</p>
          </div>
          {runtimeStatus && (
            <span className={`badge ${runtimeStatus.isOpen ? 'ok' : 'bad'}`}>
              {runtimeStatus.isOpen ? 'Open now' : runtimeStatus.isHoliday ? `Closed: ${runtimeStatus.holidayName || 'holiday'}` : 'Closed now'}
            </span>
          )}
        </div>
      </section>

      <div className="two-col" style={{ alignItems: 'start' }}>
        <section className="panel">
          <div className="panel-head"><h2 className="panel-title">Contact and address</h2></div>
          <div className="panel-body">
            <Details
              rows={[
                ['Phone', c.phoneNumber || missing],
                ['Email', c.email || missing],
                ['Website', c.website ? <a className="link" href={c.website} target="_blank" rel="noreferrer">{c.website.replace(/^https?:\/\//, '')}</a> : missing],
                ['Address', c.location.fullAddress || missing],
                ['Sub-city', c.location.subCity],
                ['Woreda', c.location.woreda],
                ['City', c.location.city],
                ['Map', latitude !== '' && longitude !== '' && <a className="link" href={`https://www.google.com/maps?q=${latitude},${longitude}`} target="_blank" rel="noreferrer">Open in Google Maps</a>]
              ].map(([k, v]) => [k, v === false ? '' : v])}
            />
          </div>
        </section>

        <section className="panel table-wrap">
          <div className="panel-head"><h2 className="panel-title">Opening hours</h2></div>
          <table className="table">
            <tbody>
              {DAYS.map((day) => {
                const open = c.workingHours.openDays.includes(day);
                return (
                  <tr key={day} className={open ? '' : 'is-off'}>
                    <td><span className="cell-main">{day}</span></td>
                    <td>{open ? <ClinicTime value={hours} /> : <span className="cell-sub">Closed</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      </div>

      <section className="panel">
        <div className="panel-head"><h2 className="panel-title">Services</h2></div>
        <div className="panel-body slot-list">
          {c.services.length ? c.services.map((s) => <span key={s} className="slot-btn">{s}</span>) : <span className="cell-sub">No services listed.</span>}
        </div>
      </section>
    </>
  );
}
