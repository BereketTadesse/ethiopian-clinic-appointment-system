'use client';

import React from 'react';
import { ClipboardList, RefreshCw, Search } from 'lucide-react';
import { ClinicTime, EmptyState, Loading, Notice, Segmented, StatusBadge } from '@/components/ui';

const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'expected', label: 'Expected' },
  { id: 'checked_in', label: 'Arrived' },
  { id: 'in_consultation', label: 'In consultation' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' }
];

export default function QueueTab({
  checkingInId,
  doctors,
  fetchLiveQueue,
  filteredQueue,
  handleCheckInPatient,
  loadingQueue,
  queue,
  queueError,
  searchQuery,
  selectedDoctorFilter,
  setCancelError,
  setSearchQuery,
  setSelectedDoctorFilter,
  setShowCancelModal,
  setShowPatientDetailModal,
  setStatusFilter,
  statusFilter
}) {
  return (
    <section className="panel">
      <div className="toolbar">
        <div className="input-icon search">
          <Search size={16} aria-hidden="true" />
          <input type="search" className="form-control" aria-label="Search the queue" placeholder="Search patient, card or doctor" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
        </div>
        <select className="form-control" aria-label="Doctor" value={selectedDoctorFilter} onChange={(e) => setSelectedDoctorFilter(e.target.value)}>
          <option value="all">All doctors</option>
          {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <Segmented label="Status" options={STATUS_FILTERS} value={statusFilter} onChange={setStatusFilter} />
        <button type="button" onClick={() => fetchLiveQueue()} disabled={loadingQueue} className="icon-btn end" aria-label="Refresh queue" title="Refresh">
          <RefreshCw size={16} className={loadingQueue ? 'spin-icon' : ''} />
        </button>
      </div>

      {loadingQueue && queue.length === 0 ? (
        <Loading>Loading today&apos;s appointments…</Loading>
      ) : queueError ? (
        <div className="panel-body">
          <Notice tone="bad" action={<button type="button" onClick={() => fetchLiveQueue()} className="btn btn-secondary btn-sm">Try again</button>}>{queueError}</Notice>
        </div>
      ) : filteredQueue.length === 0 ? (
        queue.length === 0
          ? <EmptyState icon={ClipboardList} title="Nobody is booked today">New bookings and walk-ins appear here.</EmptyState>
          : <EmptyState icon={Search} title="No matching patients">Try another name, doctor or status.</EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="table stack-sm">
            <thead><tr><th>Queue</th><th>Time</th><th>Patient</th><th>Doctor</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {filteredQueue.map((item) => (
                <tr key={item.id}>
                  <td data-label="Queue" className="cell-main num">{item.queueNumber ?? '—'}</td>
                  <td><ClinicTime value={item.slotTime} /></td>
                  <td>
                    <div className="cell-main">{item.patientName}</div>
                    <div className="cell-sub num">{[item.cardNumber, item.forPerson !== 'Self' && item.forPerson].filter(Boolean).join(', ')}</div>
                    {item.reasonForVisit && <div className="cell-sub" style={{ maxWidth: '260px' }}>{item.reasonForVisit}</div>}
                  </td>
                  <td><div style={{ whiteSpace: 'nowrap' }}>{item.doctorName}</div><div className="cell-sub">{item.specialty}</div></td>
                  <td>
                    <StatusBadge status={item.status} />
                    {item.status === 'checked_in' && <div className="cell-sub num" style={{ marginTop: '4px' }}>{item.checkedInAt}</div>}
                    {item.status === 'cancelled' && item.cancelReason && <div className="cell-sub" style={{ marginTop: '4px', maxWidth: '200px' }}>{item.cancelReason}</div>}
                  </td>
                  <td>
                    <div className="row-actions">
                      {item.status === 'expected' && <button type="button" disabled={checkingInId === item.id} onClick={() => handleCheckInPatient(item.id)} className="btn btn-primary btn-sm">Check in</button>}
                      <button type="button" onClick={() => setShowPatientDetailModal(item)} className="btn btn-secondary btn-sm">View</button>
                      {['expected', 'checked_in'].includes(item.status) && (
                        <button type="button" onClick={() => { setCancelError(''); setShowCancelModal(item); }} className="btn btn-quiet danger btn-sm">Cancel</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
