'use client';

import React from 'react';
import { CalendarOff, Search } from 'lucide-react';
import { EmptyState, Segmented, StatusBadge } from '@/components/ui';
import { calculateDays, formatDay } from './helpers';

export default function LeavesTab({ doctorNames, filteredLeaves, leaveFilter, leaveSearch, leaves, openReview, setLeaveFilter, setLeaveSearch }) {
  const count = (status) => leaves.filter((l) => l.status === status).length;
  const review = (l, status, notes) => openReview({ doctorId: l.doctorId, leaveId: l.leaveId, status, doctorDetails: l }, notes);

  return (
    <section className="panel">
      <div className="toolbar">
        <Segmented
          label="Filter by status" value={leaveFilter} onChange={setLeaveFilter}
          options={[
            { id: 'pending', label: `Pending (${count('pending')})` },
            { id: 'approved', label: `Approved (${count('approved')})` },
            { id: 'rejected', label: `Rejected (${count('rejected')})` },
            { id: 'all', label: 'All' }
          ]}
        />
        <div className="input-icon search end">
          <Search size={15} aria-hidden="true" />
          <input type="search" className="form-control" placeholder="Search doctor, license or reason" aria-label="Search leave requests" value={leaveSearch} onChange={(e) => setLeaveSearch(e.target.value)} />
        </div>
      </div>

      {filteredLeaves.length === 0 ? (
        <EmptyState icon={CalendarOff} title={leaveSearch ? 'No matching requests' : leaveFilter === 'pending' ? 'No requests waiting' : 'No leave requests here'}>
          {leaveSearch ? 'Try a different name or status.' : 'Doctors send leave requests from their own profile page.'}
        </EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="table stack-sm">
            <thead><tr><th>Doctor</th><th>Dates</th><th>Reason</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {filteredLeaves.map((l) => {
                const days = calculateDays(l.startDate, l.endDate);
                return (
                  <tr key={l.leaveId}>
                    <td style={{ minWidth: '180px' }}>
                      <div className="cell-main">{doctorNames[String(l.doctorId)] || l.licenseNumber || 'Doctor'}</div>
                      <div className="cell-sub">{l.specialization}</div>
                    </td>
                    <td className="num" style={{ whiteSpace: 'nowrap' }}>
                      <div>{formatDay(l.startDate)}{l.endDate !== l.startDate && ` – ${formatDay(l.endDate)}`}</div>
                      <div className="cell-sub">{days} day{days === 1 ? '' : 's'}</div>
                    </td>
                    <td style={{ minWidth: '200px' }}>
                      <div>{l.reason}</div>
                      {l.adminNotes && <div className="cell-sub">Note: {l.adminNotes}</div>}
                    </td>
                    <td><StatusBadge status={l.status} /></td>
                    <td>
                      <div className="row-actions">
                        {l.status === 'pending' && (
                          <>
                            <button type="button" className="btn btn-quiet btn-sm danger" onClick={() => review(l, 'rejected')}>Reject</button>
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => review(l, 'approved')}>Approve</button>
                          </>
                        )}
                        {l.status === 'approved' && (
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => review(l, 'terminated', 'Doctor returned to duty early.')}>End early</button>
                        )}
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
