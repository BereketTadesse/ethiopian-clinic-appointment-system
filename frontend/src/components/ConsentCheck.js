/** Required agreement before health data is stored. Have a lawyer approve the wording for each clinic. */
export default function ConsentCheck({ checked, onChange, staff }) {
  return (
    <label className="check" style={{ alignItems: 'flex-start', marginBottom: '18px' }}>
      <input type="checkbox" required checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ flexShrink: 0, marginTop: '2px' }} />
      <span>
        {staff
          ? 'The patient agrees that the clinic may store their personal and health information and use it for their care.'
          : 'I agree that the clinic may store my personal and health information and use it for my care.'}
      </span>
    </label>
  );
}
