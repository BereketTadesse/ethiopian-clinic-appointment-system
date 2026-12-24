'use client';

import React from 'react';
import { Plus, Stethoscope } from 'lucide-react';
import { Avatar, EmptyState, Loading } from '@/components/ui';

export default function DoctorsTab({
  doctorsList,
  handleTabChange,
  handleToggleDoctorStatus,
  loadingDoctors,
  setFilterDoctor,
  setShowAddDoctorModal,
  treatedPatients
}) {
  if (loadingDoctors && doctorsList.length === 0) return <section className="panel"><Loading>Loading doctors…</Loading></section>;
  if (doctorsList.length === 0) {
    return (
      <section className="panel">
        <EmptyState
          icon={Stethoscope} title="No doctors yet"
          action={<button type="button" onClick={() => setShowAddDoctorModal(true)} className="btn btn-primary btn-sm"><Plus size={15} /> Add doctor</button>}
        >
          Add your first doctor. Bookable slots are created from their schedule.
        </EmptyState>
      </section>
    );
  }
  return (
    <section className="panel table-wrap">
      <table className="table stack-sm">
        <thead><tr><th>Doctor</th><th>Schedule</th><th>License</th><th>Phone</th><th className="right">Completed visits</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>
          {doctorsList.map((doc) => (
            <tr key={doc.id} className={doc.active ? '' : 'is-off'}>
              <td style={{ minWidth: '220px' }}>
                <div className="person">
                  <Avatar name={doc.name} off={!doc.active} />
                  <div><div className="cell-main">{doc.name}</div><div className="cell-sub">{doc.specialty}</div></div>
                </div>
              </td>
              <td className="num"><div>{doc.workingDays}</div><div className="cell-sub">{doc.shift}{doc.room ? `, ${doc.room}` : ''}</div></td>
              <td data-label="License" className="num">{doc.licenseNumber}</td>
              <td className="num" style={{ whiteSpace: 'nowrap' }}>{doc.phone}</td>
              <td data-label="Completed visits" className="right num">{treatedPatients.filter((t) => String(t.doctorId) === String(doc.id)).length}</td>
              <td><span className={`badge ${doc.active ? 'ok' : ''}`}>{doc.active ? 'Active' : 'Inactive'}</span></td>
              <td>
                <div className="row-actions">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setFilterDoctor(doc.id); handleTabChange('taken_slots'); }}>Appointments</button>
                  <button type="button" className={`btn btn-quiet btn-sm ${doc.active ? 'danger' : ''}`} onClick={() => handleToggleDoctorStatus(doc.id)}>{doc.active ? 'Deactivate' : 'Activate'}</button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
