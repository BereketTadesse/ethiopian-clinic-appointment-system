'use client';

import React from 'react';
import { Details, Modal, StatusBadge } from '@/components/ui';

export default function PatientDetailModal({ setShowPatientDetailModal, showPatientDetailModal: apt }) {
  const close = () => setShowPatientDetailModal(null);
  return (
    <Modal title={apt.patientName} description={`Card ${apt.cardNumber}`} onClose={close} footer={<button type="button" onClick={close} className="btn btn-secondary">Close</button>}>
      <Details rows={[
        ['Status', <StatusBadge key="s" status={apt.status} />],
        ['Queue number', apt.queueNumber],
        ['Visit for', apt.forPerson === 'Self' ? 'Account holder' : apt.forPerson],
        ['Doctor', [apt.doctorName, apt.specialty].filter(Boolean).join(', ')],
        ['Date', apt.date],
        ['Time', apt.slotTime],
        ['Reason for visit', apt.chiefComplaint],
        ['Reason cancelled', apt.cancelReason]
      ]} />
    </Modal>
  );
}
