'use client';

import React from 'react';
import { Calendar, RefreshCw, Search } from 'lucide-react';
import { ClinicTime, EmptyState, Loading, Notice, StatusBadge } from '@/components/ui';

export default function TakenSlotsTab({
  appointmentsError,
  doctorsList,
  fetchDayAppointments,
  filterDate,
  filterDoctor,
  filterStatus,
  filteredTakenSlots,
  handleCancelSlot,
  loadingAppointments,
  searchPatient,
  setFilterDate,
  setFilterDoctor,
  setFilterStatus,
  setSearchPatient,
  setShowPatientDetailModal,
  takenSlots
}) {
  const filtered = Boolean(searchPatient || filterDoctor !== 'all' || filterStatus !== 'all');
  const clearFilters = () => {
    setSearchPatient('');
    setFilterDoctor('all');
    setFilterStatus('all');
  };

  return (
    <section className="panel">
      <div className="toolbar">
        <div className="input-icon search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search" className="form-control" aria-label="Search appointments" placeholder="Search patient or card number"
            value={searchPatient} onChange={(e) => setSearchPatient(e.target.value)}
          />
        </div>
        <input
          type="date" className="form-control" aria-label="Date" value={filterDate}
          onChange={(e) => e.target.value && setFilterDate(e.target.value)}
        />
        <select className="form-control" aria-label="Doctor" value={filterDoctor} onChange={(e) => setFilterDoctor(e.target.value)}>
          <option value="all">All doctors</option>
          {doctorsList.map((doc) => <option key={doc.id} value={doc.id}>{doc.name}</option>)}
        </select>
        <select className="form-control" aria-label="Status" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
          <option value="all">All statuses</option>
          <option value="scheduled">Scheduled</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
        {filtered && <button type="button" onClick={clearFilters} className="btn btn-quiet btn-sm">Clear filters</button>}
        <button type="button" onClick={() => fetchDayAppointments()} disabled={loadingAppointments} className="icon-btn end" aria-label="Refresh appointments" title="Refresh">
          <RefreshCw size={16} className={loadingAppointments ? 'spin-icon' : ''} />
        </button>
      </div>

      {appointmentsError ? (
        <div className="panel-body">
          <Notice tone="bad" action={<button type="button" onClick={() => fetchDayAppointments()} className="btn btn-secondary btn-sm">Try again</button>}>
            {appointmentsError}
          </Notice>
        </div>
      ) : loadingAppointments ? (
        <Loading>Loading appointments…</Loading>
      ) : filteredTakenSlots.length === 0 ? (
        takenSlots.length === 0 ? (
          <EmptyState icon={Calendar} title="No appointments on this day">Choose another date to see its bookings.</EmptyState>
        ) : (
          <EmptyState icon={Search} title="No matching appointments" action={<button type="button" onClick={clearFilters} className="btn btn-secondary btn-sm">Clear filters</button>}>
            {takenSlots.length} booked on this day, but none match your filters.
          </EmptyState>
        )
      ) : (
        <div className="table-wrap">
          <table className="table stack-sm">
            <thead>
              <tr><th>Queue</th><th>Time</th><th>Patient</th><th>Doctor</th><th>Reason for visit</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody>
              {filteredTakenSlots.map((slot) => {
                const open = slot.status !== 'completed' && slot.status !== 'cancelled' && !slot.startedAt; // can still be cancelled
                return (
                  <tr key={slot.id}>
                    <td data-label="Queue" className="cell-main num">{slot.queueNumber ?? '—'}</td>
                    <td><ClinicTime value={slot.slotTime} /></td>
                    <td>
                      <div className="cell-main">{slot.patientName}</div>
                      <div className="cell-sub num">{slot.cardNumber}{slot.forPerson !== 'Self' && `, ${slot.forPerson}`}</div>
                    </td>
                    <td>
                      <div style={{ whiteSpace: 'nowrap' }}>{slot.doctorName}</div>
                      <div className="cell-sub">{slot.specialty}</div>
                    </td>
                    <td style={{ maxWidth: '260px' }}>{slot.chiefComplaint}</td>
                    <td>
                      <StatusBadge status={slot.status} />
                      {slot.status === 'cancelled' && slot.cancelReason && <div className="cell-sub" style={{ marginTop: '4px', maxWidth: '200px' }}>{slot.cancelReason}</div>}
                    </td>
                    <td>
                      <div className="row-actions">
                        <button type="button" onClick={() => setShowPatientDetailModal(slot)} className="btn btn-secondary btn-sm">View</button>
                        {open && <button type="button" onClick={() => handleCancelSlot(slot.id)} className="btn btn-quiet danger btn-sm">Cancel</button>}
                      </div>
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
