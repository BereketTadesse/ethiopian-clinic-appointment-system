'use client';

import React from 'react';
import { Printer } from 'lucide-react';
import PatientCard from '@/components/PatientCard';

export default function CardViewer({ CARD_PENDING, activePatient: p, setFlowStep }) {
  return (
    <div>
      <PatientCard
        number={p.cardNumber === CARD_PENDING ? '' : p.cardNumber}
        rows={[
          ['Name', p.patientName],
          ['Relationship', <span key="r" style={{ textTransform: 'capitalize' }}>{p.relationship}</span>],
          ['Date of birth', p.dateOfBirth && new Date(p.dateOfBirth).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })],
          ['Blood type', p.bloodType],
          ['Allergies', p.allergies]
        ]}
      />
      <div className="form-actions no-print" style={{ marginTop: '20px' }}>
        <button type="button" onClick={() => window.print()} className="btn btn-secondary"><Printer size={15} /> Print</button>
        <button type="button" onClick={() => setFlowStep('doctor')} className="btn btn-primary">Book appointment</button>
      </div>
    </div>
  );
}
