'use client';

import ChipInput from './ui/ChipInput';

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
export const PREGNANCY = { not_pregnant: 'Not pregnant', pregnant: 'Pregnant', breastfeeding: 'Breastfeeding' };
const list = (value) => (Array.isArray(value) ? value : []);

/** A saved medical profile (account holder or family member) as form values. */
export const toMedicalForm = (profile, relationship) => ({
  bloodType: profile?.bloodType || '',
  allergies: list(profile?.allergies),
  chronicConditions: list(profile?.chronicConditions),
  medications: list(profile?.medications).map((m) => [m.name, m.dosage].filter(Boolean).join(' ')),
  pastSurgeries: list(profile?.pastSurgeries),
  pregnancyStatus: profile?.pregnancyStatus || '',
  emergencyContact: {
    name: profile?.emergencyContact?.name || '',
    phoneNumber: profile?.emergencyContact?.phoneNumber || '',
    relationship: profile?.emergencyContact?.relationship || relationship
  }
});

/** Form values as the API expects them. It rejects empty strings, so only send what is filled in. */
export const toMedicalPayload = (form, gender) => {
  const { name, phoneNumber, relationship } = form.emergencyContact;
  return {
    ...(form.bloodType && { bloodType: form.bloodType }),
    allergies: form.allergies,
    chronicConditions: form.chronicConditions,
    medications: form.medications.map((entry) => ({ name: entry })),
    pastSurgeries: form.pastSurgeries,
    pregnancyStatus: gender === 'male' ? null : form.pregnancyStatus || null,
    ...((name || phoneNumber) && { emergencyContact: { ...(name && { name }), ...(phoneNumber && { phoneNumber }), relationship } })
  };
};

export default function MedicalFields({ value, onChange, gender }) {
  const set = (key) => (next) => onChange({ ...value, [key]: next });
  const contact = value.emergencyContact;
  const setContact = (key) => (e) => onChange({ ...value, emergencyContact: { ...contact, [key]: e.target.value } });

  return (
    <>
      <h3 className="form-section">Health information</h3>
      <div className="form-row">
        <label className="form-group">
          <span className="form-label">Blood type</span>
          <select className="form-control" value={value.bloodType} onChange={(e) => set('bloodType')(e.target.value)}>
            <option value="" disabled={Boolean(value.bloodType)}>Not known</option>
            {BLOOD_TYPES.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </label>
        {gender !== 'male' && (
          <label className="form-group">
            <span className="form-label">Pregnancy</span>
            <select className="form-control" value={value.pregnancyStatus} onChange={(e) => set('pregnancyStatus')(e.target.value)}>
              <option value="">Not stated</option>
              {Object.entries(PREGNANCY).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
        )}
      </div>
      <ChipInput label="Allergies" placeholder="Penicillin" items={value.allergies} onChange={set('allergies')} />
      <ChipInput label="Long-term conditions" placeholder="Diabetes, asthma or high blood pressure" items={value.chronicConditions} onChange={set('chronicConditions')} />
      <ChipInput label="Medicines taken now" placeholder="Metformin 500 mg, twice a day" minLength={2} items={value.medications} onChange={set('medications')} />
      <ChipInput label="Past operations" placeholder="Appendix removed, 2015" items={value.pastSurgeries} onChange={set('pastSurgeries')} />

      <h3 className="form-section">Emergency contact</h3>
      <div className="form-row">
        <label className="form-group">
          <span className="form-label">Name</span>
          <input type="text" minLength={2} className="form-control" value={contact.name} onChange={setContact('name')} />
        </label>
        <label className="form-group">
          <span className="form-label">Phone</span>
          <input type="tel" minLength={9} className="form-control" placeholder="0911234567" value={contact.phoneNumber} onChange={setContact('phoneNumber')} />
        </label>
        <label className="form-group">
          <span className="form-label">Relationship</span>
          <select className="form-control" value={contact.relationship} onChange={setContact('relationship')}>
            {!['spouse', 'parent', 'sibling', 'child', 'friend'].includes(contact.relationship) && <option value={contact.relationship}>{contact.relationship}</option>}
            <option value="spouse">Spouse</option>
            <option value="parent">Parent</option>
            <option value="sibling">Sibling</option>
            <option value="child">Child</option>
            <option value="friend">Friend or relative</option>
          </select>
        </label>
      </div>
    </>
  );
}
