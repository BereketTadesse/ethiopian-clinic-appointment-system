'use client';

import { useEffect, useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { useRequireRole } from '@/lib/useRequireRole';
import { LAB_PREVIEW, closeRequest, closeVisitRequests, markRead, testNames, useLabRequests } from '@/lib/lab';
import { appointmentApi } from '@/lib/api';
import { clinicNowHHMM, clinicToday, formatClinicTime } from '@/lib/time';
import { ClinicTime, Details, EmptyState, Loading, Modal, Notice, PageHeader, Segmented, StatusBadge } from '@/components/ui';
import { LabResult, PreviewNotice, patientLine } from '@/components/lab/LabParts';
import FinishVisitForm from '@/components/FinishVisitForm';
import PrescriptionModal from '@/components/PrescriptionModal';

/** Never shown as "none" unless they were really read: 'loading' | 'error' | list */
function Allergies({ request }) {
  const [found, setFound] = useState(request.sample ? request.allergies : 'loading');
  useEffect(() => {
    if (request.sample) return undefined;
    let current = true;
    appointmentApi.get(`/cards/${encodeURIComponent(request.cardNumber)}`)
      .then(({ data }) => (data.data?.medicalStatus === 'loaded' ? data.data.allergies || [] : 'error'))
      .catch(() => 'error')
      .then((result) => { if (current) setFound(result); });
    return () => { current = false; };
  }, [request.sample, request.cardNumber]);
  if (found === 'loading') return <Notice>Loading allergies…</Notice>;
  if (found === 'error') return <Notice tone="bad"><strong>Allergies could not be loaded.</strong> Confirm them with the patient before prescribing.</Notice>;
  return found.length > 0
    ? <Notice tone="bad"><strong>Allergies: {found.join(', ')}</strong></Notice>
    : <Notice>No allergies recorded. Confirm with the patient.</Notice>;
}

export default function LabResultsPage() {
  const { allowed, user } = useRequireRole(LAB_PREVIEW ? 'doctor' : []);
  const all = useLabRequests();
  const [filter, setFilter] = useState('results');
  const [openId, setOpenId] = useState(null);
  const [printing, setPrinting] = useState(null);

  if (!allowed) return <Loading full />;

  const results = all.filter((r) => r.status === 'done').sort((a, b) => b.sentAt - a.sentAt);
  const pending = all.filter((r) => r.status !== 'done').sort((a, b) => a.requestedAt - b.requestedAt);
  const list = filter === 'results' ? results : pending;
  const open = all.find((r) => r.id === openId);

  const print = (r, prescription) => setPrinting({
    ...r, prescription, date: r.visitDate || clinicToday(), doctorId: user._id || user.id, doctorName: user.name
  });

  const handleSaved = (saved, wantsPrint) => {
    if (open.visitId) closeVisitRequests(open.visitId, saved.prescription || '');
    else closeRequest(open.id, saved.prescription || '');
    if (wantsPrint) print(open, saved.prescription);
  };

  return (
    <div className="page">
      <div className="container stack">
        <PageHeader title="Lab results" description="Read the result, tell the patient and write the prescription." />
        <PreviewNotice />
        <section className="panel">
          <div className="toolbar">
            <Segmented label="Show" value={filter} onChange={setFilter} options={[
              { id: 'results', label: `Results (${results.length})` },
              { id: 'pending', label: `Still at the laboratory (${pending.length})` }
            ]} />
          </div>
          {list.length === 0 ? (
            <EmptyState icon={FlaskConical} title={filter === 'results' ? 'No results yet' : 'Nothing at the laboratory'}>Order tests from an open visit in My patients.</EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="table stack-sm">
                <thead><tr><th>{filter === 'results' ? 'Received' : 'Ordered'}</th><th>Patient</th><th>Tests</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {list.map((r) => (
                    <tr key={r.id}>
                      <td><ClinicTime value={formatClinicTime(clinicNowHHMM(new Date(r.sentAt || r.requestedAt)))} /></td>
                      <td><div className="cell-main">{r.patientName}</div><div className="cell-sub num">{patientLine(r)}</div></td>
                      <td>{testNames(r)}</td>
                      <td><StatusBadge status={r.status !== 'done' ? `lab_${r.status}` : r.prescription !== null ? 'completed' : r.readAt ? 'lab_read' : 'lab_new'} /></td>
                      <td>
                        <div className="row-actions">
                          {r.status === 'done' && <button type="button" className={`btn btn-sm ${r.readAt ? 'btn-secondary' : 'btn-primary'}`} onClick={() => { markRead(r.id); setOpenId(r.id); }}>Open</button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {open && (
        <Modal key={open.id} wide title={open.patientName} description={patientLine(open)} onClose={() => setOpenId(null)}
          footer={<button type="button" className="btn btn-secondary" onClick={() => setOpenId(null)}>Close</button>}>
          <Allergies request={open} />
          <div style={{ margin: '18px 0' }}>
            <Details rows={[['Your note', open.note], ['Tested by', open.technicianName]]} />
          </div>
          <LabResult request={open} />
          <h3 className="form-section" style={{ marginTop: '24px' }}>Diagnosis and prescription</h3>
          {open.prescription === null ? <FinishVisitForm appointmentId={open.visitId} onSaved={handleSaved} /> : (
            <Notice tone="ok" action={open.prescription && <button type="button" className="btn btn-secondary btn-sm" onClick={() => print(open, open.prescription)}>Print prescription</button>}>
              {open.sample ? 'Sample visit completed. Nothing was stored.' : 'This visit is completed and saved.'}
              {open.prescription && <div className="pre-line" style={{ marginTop: '6px', color: 'var(--ink)' }}>{open.prescription}</div>}
            </Notice>
          )}
        </Modal>
      )}
      {printing && <PrescriptionModal rx={printing} onClose={() => setPrinting(null)} />}
    </div>
  );
}
