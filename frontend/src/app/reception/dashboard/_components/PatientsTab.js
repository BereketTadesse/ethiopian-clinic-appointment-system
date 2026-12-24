'use client';

import React from 'react';
import { Search, Users } from 'lucide-react';
import { Avatar, ClinicTime, EmptyState, Loading, Notice } from '@/components/ui';

export default function PatientsTab({
  queue,
  handleRegistrySearch,
  loadingQueue,
  queueError,
  registryError,
  registryLoading,
  registryResults,
  registrySearch,
  registrySearched,
  setRegistrySearch,
  setShowPatientDetailModal
}) {
  return (
    <div className="stack">
      <section className="panel">
        <form onSubmit={handleRegistrySearch} className="toolbar" style={registrySearched || registryError ? undefined : { borderBottom: 0 }}>
          <div className="input-icon search">
            <Search size={16} aria-hidden="true" />
            <input type="search" className="form-control" aria-label="Search registered patients" placeholder="Name, phone number or email" value={registrySearch} onChange={(e) => setRegistrySearch(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-primary btn-sm" style={{ minHeight: '36px' }} disabled={registryLoading}>{registryLoading ? 'Searching…' : 'Search'}</button>
        </form>
        {registryError && <div className="panel-body"><Notice tone="bad">{registryError}</Notice></div>}
        {registrySearched && (registryResults.length === 0 ? (
          <EmptyState icon={Search} title="No registered patient found">Check the spelling, or register them when you book a walk-in.</EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table stack-sm">
              <thead><tr><th>Patient</th><th>Phone</th><th>Gender</th></tr></thead>
              <tbody>
                {registryResults.map((p) => (
                  <tr key={p._id}>
                    <td><div className="person"><Avatar name={p.name} /><div><div className="cell-main">{p.name}</div><div className="cell-sub">{p.email}</div></div></div></td>
                    <td className="num">{p.phoneNumber}</td>
                    <td style={{ textTransform: 'capitalize' }}>{p.gender || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </section>

      <section className="panel">
        <div className="panel-head"><h2 className="panel-title">Booked today</h2></div>
        {queue.length === 0 ? (
          loadingQueue ? <Loading>Loading today&apos;s appointments…</Loading>
            : queueError ? <div className="panel-body"><Notice tone="bad">{queueError}</Notice></div>
              : <EmptyState icon={Users} title="Nobody is booked today" />
        ) : (
          <div className="table-wrap">
            <table className="table stack-sm">
              <thead><tr><th>Patient</th><th>Doctor</th><th>Time</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {queue.map((p) => (
                  <tr key={p.id}>
                    <td><div className="cell-main">{p.patientName}</div><div className="cell-sub num">{[p.cardNumber, p.forPerson !== 'Self' && p.forPerson].filter(Boolean).join(', ')}</div></td>
                    <td>{p.doctorName}</td>
                    <td><ClinicTime value={p.slotTime} /></td>
                    <td><div className="row-actions"><button type="button" onClick={() => setShowPatientDetailModal(p)} className="btn btn-secondary btn-sm">View</button></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
