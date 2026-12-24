'use client';

import React from 'react';
import { CalendarOff } from 'lucide-react';
import { Avatar, ClinicTime, EmptyState, Loading } from '@/components/ui';
import { clinicNowHHMM, clinicToday, formatClinicTime } from '@/lib/time';

export default function SlotStep({
  availableSlots, dateOptions, handleSelectSlotAndProceed, loadingSlots, selectedDateObj, selectedDoctor, selectedSlot, setFlowStep, setSelectedDate, setSelectedDateObj, setSelectedSlot
}) {
  // Times that already passed today cannot be booked
  const open = selectedDateObj?.iso === clinicToday() ? availableSlots.filter((s) => s.startTime > clinicNowHHMM()) : availableSlots;
  const chosen = open.find((s) => s._id === selectedSlot?._id);

  return (
    <div>
      <div className="person" style={{ marginBottom: '20px' }}>
        <Avatar name={selectedDoctor?.name} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="cell-main">{selectedDoctor?.name}</div>
          <div className="cell-sub">{selectedDoctor?.specialty}</div>
        </div>
        <button type="button" className="link" onClick={() => setFlowStep('doctor')}>Change doctor</button>
      </div>

      <div className="form-group" role="group" aria-label="Date">
        <span className="form-label">Date</span>
        <div className="slot-list">
          {dateOptions.map((d) => (
            <button key={d.iso} type="button" className="chip" aria-pressed={selectedDateObj?.iso === d.iso} onClick={() => { setSelectedDateObj(d); setSelectedDate(d.label); }}>{d.label}</button>
          ))}
        </div>
      </div>

      <div className="form-group" role="group" aria-label="Time">
        <span className="form-label">Time</span>
        {loadingSlots ? <Loading>Loading times…</Loading> : open.length === 0 ? (
          <EmptyState icon={CalendarOff} title="No open times on this date">Try another date, or choose a different doctor.</EmptyState>
        ) : (
          <div className="slot-list">
            {open.map((s) => (
              <button key={s._id} type="button" className="chip two-line" aria-pressed={chosen?._id === s._id} onClick={() => setSelectedSlot(s)}><ClinicTime value={formatClinicTime(s.startTime)} /></button>
            ))}
          </div>
        )}
      </div>

      <div className="form-actions" style={{ justifyContent: 'space-between', marginTop: '20px' }}>
        <button type="button" onClick={() => setFlowStep('doctor')} className="btn btn-secondary">Back</button>
        <button type="button" disabled={!chosen || loadingSlots} onClick={() => handleSelectSlotAndProceed(chosen)} className="btn btn-primary">Continue (ቀጣይ)</button>
      </div>
    </div>
  );
}
