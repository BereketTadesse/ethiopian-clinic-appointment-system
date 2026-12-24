'use client';

import React from 'react';
import { Modal, Notice } from '@/components/ui';

export default function CancelModal({ cancelError, cancelReason, cancelSubmitting, closeCancelModal, handleCancelAppointment, setCancelReason, showCancelModal }) {
  return (
    <Modal
      title="Cancel this appointment?" onClose={closeCancelModal}
      footer={(
        <>
          <button type="button" onClick={closeCancelModal} disabled={cancelSubmitting} className="btn btn-secondary">Keep it</button>
          <button type="button" onClick={handleCancelAppointment} disabled={cancelSubmitting} className="btn btn-danger">{cancelSubmitting ? 'Cancelling…' : 'Cancel appointment'}</button>
        </>
      )}
    >
      <p style={{ margin: '0 0 16px', color: 'var(--ink-2)' }}>{showCancelModal.patientName} with {showCancelModal.doctorName}, {showCancelModal.slotTime}.</p>
      {cancelError && <Notice tone="bad" style={{ marginBottom: '16px' }}>{cancelError}</Notice>}
      <label className="form-group">
        <span className="form-label">Reason</span>
        <textarea rows={2} className="form-control" placeholder="For example: patient called to reschedule" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
      </label>
    </Modal>
  );
}
