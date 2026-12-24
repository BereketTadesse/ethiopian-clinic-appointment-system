'use client';

import React from 'react';
import { Details } from '@/components/ui';

export default function ConfirmStep({
  activePatient, getSlotDisplayString, handleCompleteCardTakingAndBooking, isProcessingPayment, reasonForVisit, selectedDate, selectedDoctor, selectedSlot, setFlowRecipientType, setFlowStep, setReasonForVisit
}) {
  const change = (label, onClick) => <button type="button" className="link" style={{ marginLeft: '10px' }} disabled={isProcessingPayment} onClick={onClick}>{label}</button>;
  return (
    <form onSubmit={handleCompleteCardTakingAndBooking}>
      <Details
        rows={[
          ['Patient', <React.Fragment key="p">{activePatient?.patientName}{change('Change patient', () => { if (activePatient?.memberId === 'self') setFlowRecipientType('self'); setFlowStep('patient'); })}</React.Fragment>],
          ['Doctor', `${selectedDoctor?.name}, ${selectedDoctor?.specialty}`],
          ['Date', selectedDate],
          ['Time', <React.Fragment key="t"><span className="num">{getSlotDisplayString(selectedSlot)}</span>{change('Change time', () => setFlowStep('slot'))}</React.Fragment>],
          ['Fee', '100 ETB, paid at reception when you arrive']
        ]}
      />
      <label className="form-group" style={{ marginTop: '20px' }}>
        <span className="form-label">Reason for visit (optional)</span>
        <input type="text" className="form-control" placeholder="Cough and fever since Monday" value={reasonForVisit} onChange={(e) => setReasonForVisit(e.target.value)} />
      </label>
      <div className="form-actions" style={{ justifyContent: 'space-between', marginTop: '20px' }}>
        <button type="button" disabled={isProcessingPayment} onClick={() => setFlowStep('slot')} className="btn btn-secondary">Back</button>
        <button type="submit" disabled={isProcessingPayment || !selectedSlot} className="btn btn-primary">{isProcessingPayment ? 'Booking…' : 'Book appointment (አረጋግጥ)'}</button>
      </div>
    </form>
  );
}
