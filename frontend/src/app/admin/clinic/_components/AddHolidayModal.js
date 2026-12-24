'use client';

import React from 'react';
import { Modal, Notice } from '@/components/ui';
import { clinicToday } from '@/lib/time';

export default function AddHolidayModal({
  error, handleCreateHoliday, newHolidayDate, newHolidayDesc, newHolidayIsClosed, newHolidayName,
  setNewHolidayDate, setNewHolidayDesc, setNewHolidayIsClosed, setNewHolidayName, setShowAddHolidayModal, submittingHoliday
}) {
  const close = () => setShowAddHolidayModal(false);
  return (
    <Modal title="Add a holiday or closure" onClose={close}>
      <form onSubmit={handleCreateHoliday}>
        <label className="form-group">
          <span className="form-label">Name</span>
          <input type="text" required className="form-control" placeholder="Staff training day" value={newHolidayName} onChange={(e) => setNewHolidayName(e.target.value)} />
        </label>
        <label className="form-group">
          <span className="form-label">Date</span>
          <input type="date" required min={clinicToday()} className="form-control" value={newHolidayDate} onChange={(e) => setNewHolidayDate(e.target.value)} />
        </label>
        <label className="form-group">
          <span className="form-label">Details (optional)</span>
          <textarea rows={2} className="form-control" value={newHolidayDesc} onChange={(e) => setNewHolidayDesc(e.target.value)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={newHolidayIsClosed} onChange={(e) => setNewHolidayIsClosed(e.target.checked)} />
          <span>Clinic is closed on this date</span>
        </label>
        <p className="form-hint" style={{ margin: '12px 0 18px' }}>Open slots on this date are removed. Patients who already booked keep their appointments.</p>
        {error && <Notice tone="bad" style={{ marginBottom: '16px' }}>{error}</Notice>}
        <div className="form-actions">
          <button type="button" onClick={close} disabled={submittingHoliday} className="btn btn-secondary">Cancel</button>
          <button type="submit" disabled={submittingHoliday} className="btn btn-primary">{submittingHoliday ? 'Adding…' : 'Add date'}</button>
        </div>
      </form>
    </Modal>
  );
}
