'use client';

const REGIONS = [
  'Addis Ababa', 'Afar', 'Amhara', 'Benishangul-Gumuz', 'Central Ethiopia', 'Dire Dawa', 'Gambela', 'Harari',
  'Oromia', 'Sidama', 'Somali', 'South Ethiopia', 'South West Ethiopia', 'Tigray'
];

const NAME_PARTS = ['firstName', 'fatherName', 'grandfatherName'];
export const ADDRESS_PARTS = ['region', 'zone', 'woreda', 'kebele', 'houseNumber'];
export const emptyName = { firstName: '', fatherName: '', grandfatherName: '' };

const pickText = (source, keys) => Object.fromEntries(keys.map((key) => [key, source?.[key] || '']));
export const addressParts = (user) => pickText(user, ADDRESS_PARTS);

/** The saved name parts, or a first guess from the full name for accounts created before they existed. */
export const nameParts = (user) => {
  if (user?.firstName) return pickText(user, NAME_PARTS);
  const [firstName = '', fatherName = '', ...rest] = (user?.name || '').trim().split(/\s+/);
  return { firstName, fatherName, grandfatherName: rest.join(' ') };
};

export const fullName = (p) => NAME_PARTS.map((key) => p[key].trim()).filter(Boolean).join(' ');

function Field({ label, value, onChange, ...input }) {
  return (
    <label className="form-group">
      <span className="form-label">{label}</span>
      <input type="text" className="form-control" value={value} onChange={(e) => onChange(e.target.value)} {...input} />
    </label>
  );
}

/** Given name, father's name and grandfather's name. `onChange` receives only the changed part. */
export function NameFields({ value, onChange }) {
  return (
    <div className="form-row thirds">
      <Field label="Name (ስም)" required minLength={2} maxLength={50} autoComplete="given-name" value={value.firstName} onChange={(v) => onChange({ firstName: v })} />
      <Field label="Father's name (የአባት ስም)" required minLength={2} maxLength={50} autoComplete="off" value={value.fatherName} onChange={(v) => onChange({ fatherName: v })} />
      <Field label="Grandfather's name (የአያት ስም)" maxLength={50} autoComplete="off" value={value.grandfatherName} onChange={(v) => onChange({ grandfatherName: v })} />
    </div>
  );
}

/** `short` asks only for the region and sub-city, for sign-up. */
export function AddressFields({ value, onChange, required, short }) {
  return (
    <>
      <div className="form-row">
        <label className="form-group">
          <span className="form-label">Region or city (ክልል)</span>
          <select className="form-control" required={required} value={value.region} onChange={(e) => onChange({ region: e.target.value })}>
            <option value="">Choose…</option>
            {REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
        <Field label="Sub-city or zone (ክፍለ ከተማ / ዞን)" required={required} maxLength={60} placeholder="Bole" value={value.zone} onChange={(v) => onChange({ zone: v })} />
      </div>
      {!short && (
        <div className="form-row thirds">
          <Field label="Woreda (ወረዳ)" maxLength={60} placeholder="03" value={value.woreda} onChange={(v) => onChange({ woreda: v })} />
          <Field label="Kebele (ቀበሌ)" maxLength={60} value={value.kebele} onChange={(v) => onChange({ kebele: v })} />
          <Field label="House number (የቤት ቁጥር)" maxLength={30} value={value.houseNumber} onChange={(v) => onChange({ houseNumber: v })} />
        </div>
      )}
    </>
  );
}
