'use client';

import React from 'react';
import { Details, Modal, Notice } from '@/components/ui';
import { formatDay } from './helpers';

const COPY = {
  approved: ['Approve leave', 'Open slots on these dates will be removed. Patients who already booked keep their appointments, so reception has to reschedule them.', 'Approve leave', 'btn-primary'],
  rejected: ['Reject leave request', 'The doctor stays bookable on these dates.', 'Reject request', 'btn-danger'],
  terminated: ['End leave early', 'The leave ends now, and slots for the remaining days are created again.', 'End leave', 'btn-primary']
};

export default function ReviewLeaveModal({ adminNotes, doctorName, error, handleReviewLeaveSubmit, reviewModal, setAdminNotes, setReviewModal, submittingReview }) {
  const [title, effect, action, tone] = COPY[reviewModal.status];
  const l = reviewModal.doctorDetails;
  const close = () => setReviewModal(null);
  return (
    <Modal title={title} onClose={close}>
      <form onSubmit={handleReviewLeaveSubmit}>
        <Details
          rows={[
            ['Doctor', doctorName || l.licenseNumber],
            ['Specialty', l.specialization],
            ['Dates', `${formatDay(l.startDate)} – ${formatDay(l.endDate)}`],
            ['Reason', l.reason]
          ]}
        />
        <Notice style={{ margin: '18px 0' }}>{effect}</Notice>
        <label className="form-group">
          <span className="form-label">Note to the doctor (optional)</span>
          <textarea rows={2} className="form-control" value={adminNotes} onChange={(e) => setAdminNotes(e.target.value)} />
        </label>
        {error && <Notice tone="bad" style={{ marginBottom: '16px' }}>{error}</Notice>}
        <div className="form-actions">
          <button type="button" onClick={close} disabled={submittingReview} className="btn btn-secondary">Go back</button>
          <button type="submit" disabled={submittingReview} className={`btn ${tone}`}>{submittingReview ? 'Saving…' : action}</button>
        </div>
      </form>
    </Modal>
  );
}
