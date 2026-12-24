'use client';

import React from 'react';
import { Modal, Notice } from '@/components/ui';
import PatientStep from './PatientStep';
import DoctorStep from './DoctorStep';
import SlotStep from './SlotStep';
import ConfirmStep from './ConfirmStep';
import CompleteStep from './CompleteStep';
import CardViewer from './CardViewer';

const STEPS = [
  ['patient', 'Patient', 'Who is the visit for?'],
  ['doctor', 'Doctor', 'Choose a doctor'],
  ['slot', 'Time', 'Choose a date and time'],
  ['payment_confirm', 'Confirm', 'Check and confirm']
];
const OTHER_TITLES = { complete: 'Appointment booked', card_viewer: 'Patient card' };

/** The booking dialog. Every step receives the whole booking state from the dashboard page. */
export default function BookingFlowModal(props) {
  const { flowStep, bookingError, latestBookedApt, activePatient, setShowFlowModal } = props;
  const current = STEPS.findIndex(([id]) => id === flowStep);

  return (
    <Modal wide title={current >= 0 ? STEPS[current][2] : OTHER_TITLES[flowStep]} onClose={() => setShowFlowModal(false)}>
      {current >= 0 && (
        <ol className="progress" aria-label="Booking steps">
          {STEPS.map(([id, label], i) => (
            <li key={id} className={i <= current ? 'done' : ''} aria-current={i === current ? 'step' : undefined}>{label}</li>
          ))}
        </ol>
      )}
      {bookingError && <Notice tone="bad" style={{ marginBottom: '16px' }}>{bookingError}</Notice>}

      {flowStep === 'patient' && <PatientStep {...props} />}
      {flowStep === 'doctor' && <DoctorStep {...props} />}
      {flowStep === 'slot' && <SlotStep {...props} />}
      {flowStep === 'payment_confirm' && <ConfirmStep {...props} />}
      {flowStep === 'complete' && latestBookedApt && <CompleteStep {...props} />}
      {flowStep === 'card_viewer' && activePatient && <CardViewer {...props} />}
    </Modal>
  );
}
