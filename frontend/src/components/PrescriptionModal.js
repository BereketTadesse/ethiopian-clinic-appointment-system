'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer } from 'lucide-react';
import { useClinic } from '@/context/ClinicContext';
import { clinicApi } from '@/lib/api';
import { LogoTile } from './Logo';
import { Modal, Notice } from './ui';

const longDate = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

/** The A5 page. Anything unknown is left as a line to fill in by hand. */
function Sheet({ rx, doctor }) {
  const { clinic, clinicName } = useClinic();
  const { fullAddress, subCity, city } = clinic.location || {};
  const field = (label, value) => <div><dt>{label}</dt><dd>{value || <span className="blank" />}</dd></div>;
  return (
    <div className="rx-sheet">
      <header>
        <LogoTile />
        <div>
          <strong>{clinicName}</strong>
          <span>{[fullAddress, subCity, city].filter(Boolean).join(', ')}</span>
          <span>{[clinic.phoneNumber, clinic.email].filter(Boolean).join(' · ')}</span>
        </div>
      </header>
      {rx.sample && <p className="rx-sample">Sample, not a valid prescription</p>}
      <dl>
        {field('Patient', rx.patientName)}
        {field('Card', rx.cardNumber)}
        {field('Age', rx.age)}
        {field('Sex', rx.gender)}
        {field('Date', longDate(rx.date))}
      </dl>
      <h3>Prescription (Rx)</h3>
      <ol>{rx.prescription.split('\n').filter(Boolean).map((line, i) => <li key={i}>{line}</li>)}</ol>
      <footer>
        <div><strong>{doctor.name ? `Dr. ${doctor.name.replace(/^Dr\.?\s*/i, '')}` : <span className="blank" />}</strong><span>License no. {doctor.license || <span className="blank" />}</span></div>
        <div><span className="blank" /><span>Signature</span></div>
        <div className="stamp">Clinic stamp</div>
      </footer>
    </div>
  );
}

/** rx: { patientName, cardNumber, age, gender, date, prescription, doctorId, doctorName, sample } */
export default function PrescriptionModal({ rx, onClose }) {
  const [doctor, setDoctor] = useState(null); // null while loading

  useEffect(() => {
    let current = true;
    clinicApi.get(`/getAllDoctors/${rx.doctorId}`)
      .then(({ data }) => ({ name: data.data?.accountDetails?.fullName || rx.doctorName, license: data.data?.licenseNumber }))
      .catch(() => ({ name: rx.doctorName, failed: true }))
      .then((found) => { if (current) setDoctor(found); });
    return () => { current = false; };
  }, [rx.doctorId, rx.doctorName]);

  const sheet = <Sheet rx={rx} doctor={doctor || {}} />;
  return (
    <Modal
      wide
      title="Prescription"
      description="Printed on A5 paper. Sign and stamp it before giving it to the patient."
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
          <button type="button" className="btn btn-primary" disabled={!doctor} onClick={() => window.print()}><Printer size={16} /> Print</button>
        </>
      )}
    >
      {doctor?.failed && <Notice tone="warn" style={{ marginBottom: '14px' }}>Your license number could not be loaded. Write it on the printed page.</Notice>}
      <div className="rx-paper">{sheet}</div>
      {/* The copy that is printed: outside the app, so nothing else reaches the paper */}
      {createPortal(<div className="print-only">{sheet}</div>, document.body)}
    </Modal>
  );
}
