'use client';

import React from 'react';
import { Users } from 'lucide-react';
import { EmptyState, Segmented } from '@/components/ui';

const RELATIONSHIPS = ['daughter', 'son', 'wife', 'husband', 'mother', 'father', 'sister', 'brother', 'grandmother', 'grandfather', 'other'];

function Choice({ name, note, card, checked, onChange }) {
  return (
    <label className="choice">
      <input type="radio" name="patient" checked={checked} onChange={onChange} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span className="cell-main">{name}</span>
        <span className="cell-sub" style={{ display: 'block', textTransform: 'capitalize' }}>{note}</span>
      </span>
      <span className="cell-sub num">{card}</span>
    </label>
  );
}

export default function PatientStep({
  cardNumberFor, familyMembers, flowRecipientType, handleProceedFromPatientStep, newPerson, patientCard, selectedFamilyId,
  setBookingError, setFlowRecipientType, setNewPerson, setSelectedFamilyId, setShowFlowModal, user
}) {
  const set = (key) => (e) => setNewPerson({ ...newPerson, [key]: e.target.value });
  const choose = (type) => { setFlowRecipientType(type); setBookingError(''); };
  const family = familyMembers.filter((m) => !m.isSelf);
  const familyId = family.some((m) => m._id === selectedFamilyId) ? selectedFamilyId : family[0]?._id;

  return (
    <form onSubmit={handleProceedFromPatientStep}>
      <div style={{ marginBottom: '16px' }}>
        <Segmented
          label="Patient" value={flowRecipientType}
          onChange={(type) => { choose(type); if (type === 'family' && familyId) setSelectedFamilyId(familyId); }}
          options={[{ id: 'self', label: 'Me' }, { id: 'family', label: 'Family member' }, { id: 'other', label: 'Someone new' }]}
        />
      </div>

      {flowRecipientType === 'self' && (
        <Choice name={user?.name || 'You'} note="Account holder" card={patientCard?.cardNumber || cardNumberFor('self')} checked onChange={() => {}} />
      )}

      {flowRecipientType === 'family' && (family.length === 0 ? (
        <EmptyState icon={Users} title="No family members yet" action={<button type="button" onClick={() => choose('other')} className="btn btn-secondary btn-sm">Add someone</button>}>
          Add a person once, then book for them any time.
        </EmptyState>
      ) : family.map((m) => (
        <Choice key={m._id} name={m.fullName} note={m.relationship} card={cardNumberFor(m._id)} checked={familyId === m._id} onChange={() => setSelectedFamilyId(m._id)} />
      )))}

      {flowRecipientType === 'other' && (
        <>
          <p className="form-hint" style={{ marginBottom: '14px' }}>This person is saved to your family members.</p>
          <label className="form-group">
            <span className="form-label">Full name</span>
            <input type="text" required minLength={2} className="form-control" value={newPerson.fullName} onChange={set('fullName')} />
          </label>
          <div className="form-row">
            <label className="form-group">
              <span className="form-label">Date of birth</span>
              <input type="date" required className="form-control" value={newPerson.dateOfBirth} onChange={set('dateOfBirth')} />
            </label>
            <label className="form-group">
              <span className="form-label">Gender</span>
              <select className="form-control" value={newPerson.gender} onChange={set('gender')}><option value="female">Female</option><option value="male">Male</option></select>
            </label>
            <label className="form-group">
              <span className="form-label">Relationship to you</span>
              <select className="form-control" value={newPerson.relationship} onChange={set('relationship')}>
                {RELATIONSHIPS.map((r) => <option key={r} value={r}>{r[0].toUpperCase() + r.slice(1)}</option>)}
              </select>
            </label>
          </div>
          <div className="form-row">
            <label className="form-group">
              <span className="form-label">Phone (optional)</span>
              <input type="tel" className="form-control" placeholder="0911234567" value={newPerson.phoneNumber} onChange={set('phoneNumber')} />
            </label>
            <label className="form-group">
              <span className="form-label">Fayda ID (optional)</span>
              <input type="text" className="form-control" value={newPerson.nationalId} onChange={set('nationalId')} />
            </label>
          </div>
        </>
      )}

      <div className="form-actions" style={{ marginTop: '20px' }}>
        <button type="button" onClick={() => setShowFlowModal(false)} className="btn btn-secondary">Cancel</button>
        <button type="submit" disabled={flowRecipientType === 'family' && family.length === 0} className="btn btn-primary">Continue (ቀጣይ)</button>
      </div>
    </form>
  );
}
