'use client';

import React from 'react';
import { CalendarDays } from 'lucide-react';
import { EmptyState } from '@/components/ui';
import { clinicToday } from '@/lib/time';
import { formatDay } from './helpers';

export default function HolidaysTab({ holidays, onDelete }) {
  const today = clinicToday();
  // Next date first; past dates go to the end
  const sorted = [...holidays].sort((a, b) => (a.date < today) - (b.date < today) || a.date.localeCompare(b.date));

  if (holidays.length === 0) {
    return (
      <section className="panel">
        <EmptyState icon={CalendarDays} title="No holidays or closures yet">Add the public holidays, then any extra days the clinic is closed.</EmptyState>
      </section>
    );
  }
  return (
    <section className="panel table-wrap">
      <table className="table stack-sm">
        <thead><tr><th>Date</th><th>Name</th><th>Booking</th><th><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>
          {sorted.map((h) => (
            <tr key={h._id} className={h.date < today ? 'is-off' : ''}>
              <td className="num" style={{ whiteSpace: 'nowrap' }}><div className="cell-main">{formatDay(h.date)}</div></td>
              <td style={{ minWidth: '200px' }}>
                <div className="cell-main">{h.name}</div>
                {h.description && <div className="cell-sub">{h.description}</div>}
              </td>
              <td>{h.date < today ? <span className="badge">Past</span> : <span className={`badge ${h.isClosed ? 'bad' : 'ok'}`}>{h.isClosed ? 'Closed' : 'Open'}</span>}</td>
              <td><div className="row-actions"><button type="button" className="btn btn-quiet btn-sm danger" onClick={() => onDelete(h)}>Remove</button></div></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
