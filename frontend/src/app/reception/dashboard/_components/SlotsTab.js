'use client';

import React from 'react';
import { Stethoscope } from 'lucide-react';
import { Avatar, ClinicTime, EmptyState, Loading, Notice } from '@/components/ui';

export default function SlotsTab({ availableSlots, doctors, loadingDoctors, openWalkinModal, rosterError, slotsError }) {
  return (
    <section className="panel">
      {(rosterError || slotsError) && <div className="panel-body"><Notice tone="bad">{rosterError || slotsError}</Notice></div>}
      {loadingDoctors && doctors.length === 0 && <Loading>Loading doctors and today&apos;s slots…</Loading>}
      {!loadingDoctors && !rosterError && doctors.length === 0 && (
        <EmptyState icon={Stethoscope} title="No doctors registered yet">Ask your administrator to add doctors.</EmptyState>
      )}
      {doctors.length > 0 && (
        <div className="table-wrap">
          <table className="table stack-sm">
            <thead><tr><th>Doctor</th><th>Shift</th><th>Free today (select a time to book)</th></tr></thead>
            <tbody>
              {doctors.map((doc) => {
                const slots = availableSlots.filter((s) => s.doctorId === doc.id);
                return (
                  <tr key={doc.id} className={doc.active ? '' : 'is-off'}>
                    <td style={{ minWidth: '220px' }}>
                      <div className="person">
                        <Avatar name={doc.name} off={!doc.active} />
                        <div><div className="cell-main">{doc.name}</div><div className="cell-sub">{doc.specialty}</div></div>
                      </div>
                    </td>
                    <td className="num" style={{ minWidth: '150px' }}><ClinicTime value={doc.shift || '—'} /><div className="cell-sub">{doc.phone}</div></td>
                    <td>
                      {slots.length > 0 ? (
                        <div className="slot-list">
                          {slots.map((slot) => <button key={slot.id} type="button" className="slot-btn" onClick={() => openWalkinModal(slot)}>{slot.time}</button>)}
                        </div>
                      ) : (
                        <span className="cell-sub">{doc.active ? 'No free slots left today' : 'Not taking appointments'}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
