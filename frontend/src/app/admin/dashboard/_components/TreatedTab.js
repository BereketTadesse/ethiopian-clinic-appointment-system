'use client';

import React from 'react';
import { FileText } from 'lucide-react';
import { EmptyState, Loading, Notice } from '@/components/ui';

export default function TreatedTab({ fetchTreated, loadingTreated, treatedError, treatedPatients }) {
  return (
    <section className="panel">
      {treatedError ? (
        <div className="panel-body">
          <Notice tone="bad" action={<button type="button" onClick={fetchTreated} className="btn btn-secondary btn-sm">Try again</button>}>{treatedError}</Notice>
        </div>
      ) : loadingTreated ? (
        <Loading>Loading completed visits…</Loading>
      ) : treatedPatients.length === 0 ? (
        <EmptyState icon={FileText} title="No completed visits yet">A visit appears here once the doctor saves the diagnosis.</EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="table stack-sm">
            <thead><tr><th>Date</th><th>Patient</th><th>Doctor</th><th>Doctor&apos;s notes</th><th>Prescription</th><th>Follow-up</th></tr></thead>
            <tbody>
              {treatedPatients.map((t) => (
                <tr key={t.id}>
                  <td className="num"><div className="cell-main" style={{ whiteSpace: 'nowrap' }}>{t.date}</div><div className="cell-sub">{t.slotTime}</div></td>
                  <td>
                    <div className="cell-main">{t.patientName}</div>
                    <div className="cell-sub num">{t.cardNumber}{t.forPerson && t.forPerson !== 'Self' ? `, ${t.forPerson}` : ''}</div>
                  </td>
                  <td><div>{t.doctorName}</div><div className="cell-sub">{t.specialty}</div></td>
                  <td style={{ minWidth: '200px', maxWidth: '320px' }}>{t.doctorNotes || <span className="cell-sub">None recorded</span>}</td>
                  <td className="pre-line" style={{ minWidth: '160px', maxWidth: '260px' }}>{t.prescription || <span className="cell-sub">None</span>}</td>
                  <td className="num">{t.followUpDate || <span className="cell-sub">None</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
