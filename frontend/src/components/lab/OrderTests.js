'use client';

import { useState } from 'react';
import { LAB_TESTS, orderTests, testNames, useLabRequests } from '@/lib/lab';
import { Notice, StatusBadge } from '@/components/ui';
import { LabResult, PreviewNotice } from './LabParts';

/** The laboratory tab of an open visit: tests already ordered, and the form to order more. */
export default function OrderTests({ visit, allergies, doctorName }) {
  const requests = useLabRequests().filter((r) => r.visitId === visit.id);
  const [testIds, setTestIds] = useState([]);
  const [otherTest, setOtherTest] = useState('');
  const [note, setNote] = useState('');
  const [urgent, setUrgent] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    orderTests({
      testIds, otherTest: otherTest.trim(), note: note.trim(), urgent, allergies: allergies || [],
      visitId: visit.id, visitDate: visit.date, cardNumber: visit.cardNumber, patientName: visit.patientName, doctorName
    });
    setTestIds([]); setOtherTest(''); setNote(''); setUrgent(false);
  };

  return (
    <div className="stack">
      <PreviewNotice />
      {requests.map((r) => (
        <article key={r.id}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', marginBottom: '10px' }}>
            <div className="cell-main">{testNames(r)}</div>
            <div><StatusBadge status={`lab_${r.status}`} /></div>
          </div>
          {r.status === 'done' && <LabResult request={r} />}
        </article>
      ))}
      {visit.status !== 'in_consultation' ? (
        requests.length === 0 && <Notice>{visit.status === 'completed' ? 'This visit is completed. No tests were ordered.' : 'Start the visit to order tests.'}</Notice>
      ) : (
        <form onSubmit={handleSubmit}>
          <fieldset className="form-group">
            <legend className="form-label" style={{ marginBottom: '8px' }}>Tests</legend>
            <div className="slot-list">
              {LAB_TESTS.map((t) => (
                <button key={t.id} type="button" className="chip" aria-pressed={testIds.includes(t.id)}
                  onClick={() => setTestIds(testIds.includes(t.id) ? testIds.filter((x) => x !== t.id) : [...testIds, t.id])}>{t.name}</button>
              ))}
            </div>
          </fieldset>
          <label className="form-group">
            <span className="form-label">Another test (optional)</span>
            <input className="form-control" value={otherTest} onChange={(e) => setOtherTest(e.target.value)} />
          </label>
          <label className="form-group">
            <span className="form-label">Note for the laboratory (optional)</span>
            <textarea rows={2} className="form-control" placeholder="For example: fever for 3 days" value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <label className="check"><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} /> Urgent</label>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={testIds.length === 0 && !otherTest.trim()}>Send to laboratory</button>
          </div>
        </form>
      )}
    </div>
  );
}
