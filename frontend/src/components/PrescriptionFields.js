'use client';

import { Plus, X } from 'lucide-react';

export const EMPTY_MEDICINE = { name: '', dose: '', often: '', days: '', instructions: '' };
const FREQUENCIES = ['Once a day', 'Twice a day', '3 times a day', '4 times a day', 'At bedtime', 'When needed'];

const isUsed = (m) => Object.values(m).some((v) => v.trim());

/** One line per medicine: the form in which a prescription is stored, listed and printed. */
export const prescriptionText = (medicines) => medicines.filter(isUsed).map((m) => [
  `${m.name.trim()} ${m.dose.trim()}`.trim(),
  m.often.trim(),
  m.days.trim() && `${m.days.trim()} ${m.days.trim() === '1' ? 'day' : 'days'}`,
  m.instructions.trim()
].filter(Boolean).join(', ')).join('\n');

export default function PrescriptionFields({ value, onChange }) {
  const set = (index, key) => (e) => onChange(value.map((m, i) => (i === index ? { ...m, [key]: e.target.value } : m)));
  return (
    <fieldset className="form-group">
      <legend className="form-label" style={{ marginBottom: '8px' }}>Prescription (optional)</legend>
      <datalist id="medicine-frequency">{FREQUENCIES.map((f) => <option key={f} value={f} />)}</datalist>
      {value.map((m, i) => (
        <div key={i} className="rx-row">
          <label className="wide"><span className="form-label">Medicine</span><input className="form-control" required={isUsed(m)} value={m.name} onChange={set(i, 'name')} /></label>
          <label><span className="form-label">Dose</span><input className="form-control" placeholder="500 mg" value={m.dose} onChange={set(i, 'dose')} /></label>
          <label><span className="form-label">How often</span><input className="form-control" list="medicine-frequency" placeholder="3 times a day" value={m.often} onChange={set(i, 'often')} /></label>
          <label><span className="form-label">Days</span><input className="form-control" type="number" min="1" max="365" value={m.days} onChange={set(i, 'days')} /></label>
          <label className="wide"><span className="form-label">Instructions</span><input className="form-control" placeholder="After food" value={m.instructions} onChange={set(i, 'instructions')} /></label>
          {value.length > 1 && (
            <button type="button" className="icon-btn" aria-label={`Remove ${m.name || `medicine ${i + 1}`}`} onClick={() => onChange(value.filter((_, x) => x !== i))}><X size={17} /></button>
          )}
        </div>
      ))}
      <div><button type="button" className="btn btn-secondary btn-sm" onClick={() => onChange([...value, EMPTY_MEDICINE])}><Plus size={15} /> Add medicine</button></div>
    </fieldset>
  );
}
