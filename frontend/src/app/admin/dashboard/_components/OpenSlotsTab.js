'use client';

import React from 'react';
import { Clock, RefreshCw } from 'lucide-react';
import { Avatar, EmptyState, Loading, Notice } from '@/components/ui';

export default function OpenSlotsTab({ fetchOpenSlots, filterDate, loadingOpenSlots, openSlots, openSlotsError, setFilterDate }) {
  // One row per doctor: the question here is "who is free, and when?"
  const byDoctor = new Map();
  openSlots.forEach((slot) => {
    if (!byDoctor.has(slot.doctorId)) byDoctor.set(slot.doctorId, { ...slot, slots: [] });
    byDoctor.get(slot.doctorId).slots.push(slot);
  });

  return (
    <section className="panel">
      <div className="toolbar">
        <input
          type="date" className="form-control" aria-label="Date" value={filterDate}
          onChange={(e) => e.target.value && setFilterDate(e.target.value)}
        />
        <span className="cell-sub">{!loadingOpenSlots && `${openSlots.length} free ${openSlots.length === 1 ? 'slot' : 'slots'}, 40 minutes each`}</span>
        <button type="button" onClick={() => fetchOpenSlots()} disabled={loadingOpenSlots} className="icon-btn end" aria-label="Refresh slots" title="Refresh">
          <RefreshCw size={16} className={loadingOpenSlots ? 'spin-icon' : ''} />
        </button>
      </div>

      {openSlotsError && <div className="panel-body" style={{ paddingBottom: 0 }}><Notice tone="bad">{openSlotsError}</Notice></div>}

      {loadingOpenSlots ? (
        <Loading>Loading free slots…</Loading>
      ) : openSlots.length === 0 ? (
        <EmptyState icon={Clock} title="No free slots on this day">
          Every slot is booked, the doctors are off, or it is a clinic holiday.
        </EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="table stack-sm">
            <thead><tr><th>Doctor</th><th>Free</th><th>Times</th></tr></thead>
            <tbody>
              {[...byDoctor.values()].map((doc) => (
                <tr key={doc.doctorId}>
                  <td style={{ minWidth: '220px' }}>
                    <div className="person">
                      <Avatar name={doc.doctorName} />
                      <div><div className="cell-main">{doc.doctorName}</div><div className="cell-sub">{doc.specialty}</div></div>
                    </div>
                  </td>
                  <td data-label="Free slots" className="num">{doc.slots.length}</td>
                  <td><div className="slot-list">{doc.slots.map((s) => <span key={s.id} className="slot-btn">{s.time}</span>)}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
