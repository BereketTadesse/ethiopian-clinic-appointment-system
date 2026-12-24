'use client';

import React from 'react';
import { Details, Notice } from '@/components/ui';

export default function MaintenanceTab({ cleaningSlots, cleanupResult, handleTriggerExpiredCleanup }) {
  return (
    <div className="two-col" style={{ alignItems: 'start' }}>
      <section className="panel">
        <div className="panel-head"><h2 className="panel-title">Automatic slots</h2></div>
        <div className="panel-body">
          <Details
            rows={[
              ['Runs', 'Every night at midnight, Addis Ababa time'],
              ['Slot length', '40 minutes'],
              ['Based on', 'Each doctor’s working days, hours and break'],
              ['Skips', 'Closed dates, approved leave and inactive doctors']
            ]}
          />
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><h2 className="panel-title">Expire past slots</h2></div>
        <div className="panel-body">
          <p style={{ margin: '0 0 16px', color: 'var(--ink-2)' }}>
            Open slots on past dates are marked as expired every night. Run it now if old slots still show. Booked appointments are not changed.
          </p>
          {cleanupResult && <Notice tone={cleanupResult.success ? 'ok' : 'bad'} style={{ marginBottom: '16px' }}>{cleanupResult.message}</Notice>}
          <button type="button" onClick={handleTriggerExpiredCleanup} disabled={cleaningSlots} className="btn btn-secondary">{cleaningSlots ? 'Running…' : 'Run now'}</button>
        </div>
      </section>
    </div>
  );
}
