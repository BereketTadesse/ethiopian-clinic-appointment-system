'use client';

import React from 'react';
import { Modal, Notice } from '@/components/ui';

export default function AddDoctorModal({
  WEEK_DAYS,
  doctorFormError,
  handleAddDoctorSubmit,
  newDoctorForm,
  setDoctorFormError,
  setNewDoctorForm,
  setShowAddDoctorModal,
  submittingDoctor
}) {
  const close = () => { setShowAddDoctorModal(false); setDoctorFormError(''); };
  return (
    <Modal wide title="Add a doctor" description="Creates their sign-in account and clinic schedule together." onClose={close}>
        <form onSubmit={handleAddDoctorSubmit}>
          {doctorFormError && (
            <Notice tone="bad" style={{ marginBottom: '16px' }}>{doctorFormError}</Notice>
          )}

          <h3 className="form-section">Sign-in account</h3>
          <div className="form-group">
            <label className="form-label">Full name</label>
            <input type="text" required minLength={2} className="form-control" placeholder="e.g. Meron Teshome"
              value={newDoctorForm.name} onChange={(e) => setNewDoctorForm({ ...newDoctorForm, name: e.target.value })} />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Email (login)</label>
              <input type="email" required className="form-control" placeholder="doctor@clinic.et"
                value={newDoctorForm.email} onChange={(e) => setNewDoctorForm({ ...newDoctorForm, email: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Phone number</label>
              <input type="tel" required minLength={9} className="form-control" placeholder="0911 000 000"
                value={newDoctorForm.phoneNumber} onChange={(e) => setNewDoctorForm({ ...newDoctorForm, phoneNumber: e.target.value })} />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Initial password</label>
              <input type="text" required minLength={8} className="form-control" placeholder="8+ characters, Aa1"
                pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9]).{8,}"
                title="At least 8 characters with an uppercase letter, a lowercase letter and a number"
                value={newDoctorForm.password} onChange={(e) => setNewDoctorForm({ ...newDoctorForm, password: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Gender</label>
              <select className="form-control" value={newDoctorForm.gender} onChange={(e) => setNewDoctorForm({ ...newDoctorForm, gender: e.target.value })}>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="other">Other / not specified</option>
              </select>
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Address (optional)</label>
            <input type="text" className="form-control" placeholder="Bole, Addis Ababa"
              value={newDoctorForm.address} onChange={(e) => setNewDoctorForm({ ...newDoctorForm, address: e.target.value })} />
          </div>

          <h3 className="form-section">Clinical profile and schedule</h3>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Specialization</label>
              <input type="text" required minLength={2} className="form-control" placeholder="e.g. Pediatrics"
                value={newDoctorForm.specialization} onChange={(e) => setNewDoctorForm({ ...newDoctorForm, specialization: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">MOH license number</label>
              <input type="text" required minLength={3} className="form-control" placeholder="ETH-MED-2026-001"
                value={newDoctorForm.licenseNumber} onChange={(e) => setNewDoctorForm({ ...newDoctorForm, licenseNumber: e.target.value })} />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Years of experience</label>
              <input type="number" min={0} max={70} className="form-control"
                value={newDoctorForm.yearsOfExperience} onChange={(e) => setNewDoctorForm({ ...newDoctorForm, yearsOfExperience: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Short bio (optional)</label>
              <input type="text" maxLength={1000} className="form-control"
                value={newDoctorForm.bio} onChange={(e) => setNewDoctorForm({ ...newDoctorForm, bio: e.target.value })} />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Working days</label>
            <div className="slot-list">
              {WEEK_DAYS.map((day) => {
                const on = newDoctorForm.availableDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setNewDoctorForm({
                      ...newDoctorForm,
                      availableDays: on
                        ? newDoctorForm.availableDays.filter((d) => d !== day)
                        : WEEK_DAYS.filter((d) => d === day || newDoctorForm.availableDays.includes(d))
                    })}
                    className={`btn btn-sm ${on ? 'btn-primary' : 'btn-secondary'}`}
                    aria-pressed={on}
                  >
                    {day.slice(0, 3)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Shift start</label>
              <input type="time" required className="form-control" value={newDoctorForm.startTime}
                onChange={(e) => setNewDoctorForm({ ...newDoctorForm, startTime: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Shift end</label>
              <input type="time" required className="form-control" value={newDoctorForm.endTime}
                onChange={(e) => setNewDoctorForm({ ...newDoctorForm, endTime: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Break start</label>
              <input type="time" className="form-control" value={newDoctorForm.breakStart}
                onChange={(e) => setNewDoctorForm({ ...newDoctorForm, breakStart: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Break end</label>
              <input type="time" className="form-control" value={newDoctorForm.breakEnd}
                onChange={(e) => setNewDoctorForm({ ...newDoctorForm, breakEnd: e.target.value })} />
            </div>
          </div>
          <p className="form-hint">
            40-minute slots are generated automatically from this schedule. Leave both break fields empty for no break.
          </p>

          <div className="form-actions" style={{ marginTop: "20px" }}>
            <button
              type="button"
              onClick={close}
              className="btn btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingDoctor}
              className="btn btn-primary"
            >
              {submittingDoctor ? 'Adding…' : 'Add doctor'}
            </button>
          </div>
        </form>
    </Modal>
  );
}
