'use client';

import { useClinic } from '@/context/ClinicContext';
import { LogoTile } from './Logo';

/** The patient's clinic card, on screen and in print. rows: [[label, value]]; empty values are left out. */
export default function PatientCard({ number, rows }) {
  const { clinicName } = useClinic();
  return (
    <div className="patient-card">
      <div className="top">
        <div>
          <div className="clinic">{clinicName}</div>
          <div className="kind">Patient card · የታካሚ ካርድ</div>
        </div>
        <LogoTile />
      </div>
      <div className="number">{number || 'Number given at first booking'}</div>
      <dl>
        {rows.filter(([, v]) => v).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
    </div>
  );
}
