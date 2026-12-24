'use client';

import React from 'react';
import { Search, UserPlus } from 'lucide-react';
import { Avatar, Modal, Notice } from '@/components/ui';
import ConsentCheck from '@/components/ConsentCheck';
import { NameFields } from '@/components/IdentityFields';

export default function WalkinModal({
  closeWalkinModal, existingMatch, handlePatientSearch, handleRegisterPatient, handleWalkinBookingSubmit, newPatient, patientResults, patientSearch, patientSearchDone,
  searchingPatients, selectedPatient, selectedSlotForBooking, setExistingMatch, setNewPatient, setPatientSearch, setSelectedPatient, setWalkinError, setWalkinReason,
  setWalkinStep, walkinError, walkinReason, walkinStep, walkinSubmitting
}) {
  const set = (key) => (e) => setNewPatient({ ...newPatient, [key]: e.target.value });
  const contact = (p) => [p.phoneNumber, p.email].filter(Boolean).join(' · ');
  const step = selectedPatient ? 'book' : walkinStep === 'register' ? 'register' : 'find';

  return (
    <Modal
      title={{ find: 'Book a walk-in patient', register: 'Register a new patient', book: 'Confirm walk-in booking' }[step]}
      description={`${selectedSlotForBooking.doctorName}, today at ${selectedSlotForBooking.time}`}
      onClose={closeWalkinModal}
    >
      {walkinError && <Notice tone="bad" style={{ marginBottom: '16px' }}>{walkinError}</Notice>}

      {step === 'book' && (
        <form onSubmit={handleWalkinBookingSubmit}>
          <div className="choice" style={{ marginBottom: '16px' }}>
            <Avatar name={selectedPatient.name} />
            <div style={{ flex: 1, minWidth: 0 }}><div className="cell-main">{selectedPatient.name}</div><div className="cell-sub">{contact(selectedPatient)}</div></div>
            <button type="button" onClick={() => { setSelectedPatient(null); setWalkinError(''); }} className="link">Change</button>
          </div>
          <label className="form-group">
            <span className="form-label">Reason for visit</span>
            <textarea rows={2} required className="form-control" value={walkinReason} onChange={(e) => setWalkinReason(e.target.value)} />
          </label>
          <p className="form-hint" style={{ marginBottom: '16px' }}>Collect the consultation fee at the desk. Payments are not recorded in this system.</p>
          <div className="form-actions">
            <button type="button" onClick={closeWalkinModal} className="btn btn-secondary">Cancel</button>
            <button type="submit" disabled={walkinSubmitting} className="btn btn-primary">{walkinSubmitting ? 'Booking…' : 'Book appointment'}</button>
          </div>
        </form>
      )}

      {step === 'register' && (
        <form onSubmit={handleRegisterPatient}>
          {existingMatch && (
            <Notice
              tone="warn" style={{ marginBottom: '16px' }}
              action={<button type="button" className="link" onClick={() => { setSelectedPatient(existingMatch); setExistingMatch(null); setWalkinError(''); setWalkinStep('find'); }}>Use this patient</button>}
            >
              Already registered: {existingMatch.name}, {existingMatch.phoneNumber}
            </Notice>
          )}
          <NameFields value={newPatient} onChange={(changes) => setNewPatient({ ...newPatient, ...changes })} />
          <div className="form-row">
            <label className="form-group">
              <span className="form-label">Phone</span>
              <input type="tel" required minLength={9} className="form-control" placeholder="0911234567" value={newPatient.phoneNumber} onChange={set('phoneNumber')} />
            </label>
            <label className="form-group">
              <span className="form-label">Gender</span>
              <select className="form-control" value={newPatient.gender} onChange={set('gender')}>
                <option value="female">Female</option><option value="male">Male</option><option value="other">Other</option>
              </select>
            </label>
          </div>
          <label className="form-group">
            <span className="form-label">Email (optional)</span>
            <input type="email" className="form-control" value={newPatient.email} onChange={set('email')} />
          </label>
          <label className="form-group">
            <span className="form-label">Address (optional)</span>
            <input type="text" className="form-control" placeholder="Bole, Addis Ababa" value={newPatient.address} onChange={set('address')} />
          </label>
          <ConsentCheck staff checked={newPatient.healthDataConsent} onChange={(healthDataConsent) => setNewPatient({ ...newPatient, healthDataConsent })} />
          <div className="form-actions">
            <button type="button" onClick={() => { setWalkinStep('find'); setWalkinError(''); setExistingMatch(null); }} className="btn btn-secondary">Back to search</button>
            <button type="submit" disabled={walkinSubmitting} className="btn btn-primary">{walkinSubmitting ? 'Registering…' : 'Register patient'}</button>
          </div>
        </form>
      )}

      {step === 'find' && (
        <>
          <form onSubmit={handlePatientSearch} style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
            <div className="input-icon" style={{ flex: 1 }}>
              <Search size={15} aria-hidden="true" />
              <input type="search" autoFocus className="form-control" placeholder="Name, phone or email" aria-label="Find a registered patient" value={patientSearch} onChange={(e) => setPatientSearch(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary" disabled={searchingPatients}>{searchingPatients ? 'Searching…' : 'Search'}</button>
          </form>
          {patientSearchDone && patientResults.length === 0 && <p className="cell-sub" style={{ margin: '0 0 16px' }}>No registered patient matches “{patientSearch.trim()}”.</p>}
          {patientSearchDone && patientResults.map((p) => (
            <button key={p._id} type="button" className="choice" onClick={() => { setSelectedPatient(p); setWalkinError(''); }}>
              <Avatar name={p.name} />
              <span style={{ minWidth: 0 }}><span className="cell-main">{p.name}</span><span className="cell-sub" style={{ display: 'block' }}>{contact(p)}</span></span>
            </button>
          ))}
          <div className="form-actions" style={{ marginTop: '16px' }}>
            <button type="button" onClick={closeWalkinModal} className="btn btn-secondary">Cancel</button>
            <button type="button" onClick={() => { setWalkinStep('register'); setWalkinError(''); }} className="btn btn-secondary"><UserPlus size={15} /> Register new patient</button>
          </div>
        </>
      )}
    </Modal>
  );
}
