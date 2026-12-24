'use client';

import { useState } from 'react';
import { appointmentApi } from '@/lib/api';
import { clinicDateFromToday } from '@/lib/time';
import { Notice } from '@/components/ui';
import PrescriptionFields, { EMPTY_MEDICINE, prescriptionText } from './PrescriptionFields';

/**
 * Diagnosis, notes and prescription. Saving completes the visit.
 * appointmentId null = a sample patient: nothing is sent.
 * onSaved(saved appointment, wantsPrint) runs only once the server has stored it.
 */
export default function FinishVisitForm({ appointmentId, onSaved }) {
  const [diagnosis, setDiagnosis] = useState('');
  const [notes, setNotes] = useState('');
  const [medicines, setMedicines] = useState([EMPTY_MEDICINE]);
  const [followUpDate, setFollowUpDate] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const prescription = prescriptionText(medicines);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const wantsPrint = e.nativeEvent.submitter?.value === 'print';
    if (!diagnosis.trim()) { setError('Enter a diagnosis.'); return; }
    setError('');
    setSaving(true);
    try {
      let saved = { prescription };
      if (appointmentId) {
        const res = await appointmentApi.patch(`/appointments/${appointmentId}/complete`, {
          doctorNotes: `${diagnosis.trim()}. ${notes.trim()}`.trim(),
          prescription,
          followUpDate: followUpDate || null
        });
        saved = { ...saved, ...res.data?.data };
      }
      onSaved(saved, wantsPrint);
    } catch (err) {
      setError(err.response?.data?.message || 'The visit could not be saved. Nothing was recorded. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <label className="form-group">
        <span className="form-label">Diagnosis</span>
        <input type="text" required className="form-control" placeholder="For example: acute bacterial pharyngitis" value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} />
      </label>
      <label className="form-group">
        <span className="form-label">Findings and observations (optional)</span>
        <textarea rows={3} className="form-control" placeholder="Examination, vitals, temperature" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <PrescriptionFields value={medicines} onChange={setMedicines} />
      <label className="form-group" style={{ maxWidth: '260px' }}>
        <span className="form-label">Follow-up date (optional)</span>
        <input type="date" className="form-control" min={clinicDateFromToday(1)} value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} />
        <span className="form-hint">A recommendation only. It does not book an appointment.</span>
      </label>
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="form-actions" style={{ flexWrap: 'wrap' }}>
        <button type="submit" className="btn btn-secondary" disabled={saving}>{saving ? 'Saving…' : 'Save and complete visit'}</button>
        <button type="submit" value="print" className="btn btn-primary" disabled={saving || !prescription}>Save and print prescription</button>
      </div>
    </form>
  );
}
