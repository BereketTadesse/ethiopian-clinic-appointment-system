'use client';

import React from 'react';
import { Avatar } from '@/components/ui';

export default function DoctorStep({
  activePatient, availableSpecialties, cardSlotsMap, filteredModalDoctors, handleSelectDoctorAndProceed, selectedDateObj, setFlowStep, setSlotSpecialtyFilter, slotSpecialtyFilter
}) {
  return (
    <div>
      <p className="form-hint" style={{ marginBottom: '14px' }}>Booking for {activePatient?.patientName}</p>
      {availableSpecialties.length > 2 && (
        <div className="slot-list" style={{ marginBottom: '16px' }} role="group" aria-label="Specialty">
          {availableSpecialties.map((s) => (
            <button key={s} type="button" className="chip" aria-pressed={slotSpecialtyFilter === s} onClick={() => setSlotSpecialtyFilter(s)}>{s === 'all' ? 'All' : s}</button>
          ))}
        </div>
      )}
      {filteredModalDoctors.length === 0 && <p className="cell-sub">No doctors are available right now. Please contact reception.</p>}
      {filteredModalDoctors.map((doc) => {
        const open = cardSlotsMap[doc._id]?.length;
        return (
          <button key={doc._id} type="button" className="choice" onClick={() => handleSelectDoctorAndProceed(doc)}>
            <Avatar name={doc.name} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="cell-main">{doc.name}</span>
              <span className="cell-sub" style={{ display: 'block' }}>{[doc.specialty, doc.experience, doc.location].filter(Boolean).join(' · ')}</span>
            </span>
            {open !== undefined && <span className="cell-sub num">{open ? `${open} open` : 'Full'}, {selectedDateObj?.label.split(',')[0]}</span>}
          </button>
        );
      })}
      <div className="form-actions" style={{ justifyContent: 'flex-start', marginTop: '20px' }}>
        <button type="button" onClick={() => setFlowStep('patient')} className="btn btn-secondary">Back</button>
      </div>
    </div>
  );
}
