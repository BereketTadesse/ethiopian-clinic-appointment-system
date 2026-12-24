'use client';

import React from 'react';
import { Printer } from 'lucide-react';
import { Details } from '@/components/ui';
import PatientCard from '@/components/PatientCard';

export default function CompleteStep({ latestBookedApt: a, setShowFlowModal }) {
  return (
    <div>
      <div className="queue-ticket">
        <div><span>Queue number</span><strong className="num">{a.queueNumber || 'Not given yet'}</strong></div>
        <Details rows={[['Doctor', a.doctorName], ['Date', a.date], ['Time', a.time], ['Fee', '100 ETB, paid at reception when you arrive']]} />
      </div>
      <PatientCard number={a.cardNumber} rows={[['Name', a.patientName]]} />
      <div className="form-actions no-print" style={{ marginTop: '20px' }}>
        <button type="button" onClick={() => window.print()} className="btn btn-secondary"><Printer size={15} /> Print</button>
        <button type="button" onClick={() => setShowFlowModal(false)} className="btn btn-primary">Done</button>
      </div>
    </div>
  );
}
