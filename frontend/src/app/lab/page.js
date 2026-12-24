'use client';

import { useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { useRequireRole } from '@/lib/useRequireRole';
import { LAB_PREVIEW, byUrgency, sampleTypes, startRequest, testNames, useLabRequests } from '@/lib/lab';
import { clinicNowHHMM, clinicToday, formatClinicTime } from '@/lib/time';
import { ClinicTime, EmptyState, Loading, Notice, PageHeader, StatusBadge } from '@/components/ui';
import { PreviewNotice, patientLine } from '@/components/lab/LabParts';
import RequestModal from './_components/RequestModal';

const EMPTY = {
  waiting: ['No one is waiting', 'New requests from doctors appear here.'],
  in_progress: ['No tests in progress', 'Start a waiting request to work on it.'],
  done: ['No results sent today', 'Results you send to doctors are listed here.']
};

export default function LaboratoryPage() {
  // Results live in one browser tab until the backend stores them, so doctors can open this page to try both sides
  const { allowed, user } = useRequireRole(LAB_PREVIEW ? ['technician', 'doctor'] : 'technician');
  const all = useLabRequests();
  const [tab, setTab] = useState('waiting');
  const [openId, setOpenId] = useState(null);
  const [sentTo, setSentTo] = useState('');

  if (!allowed) return <Loading full />;

  const isToday = (time) => clinicToday(new Date(time)) === clinicToday();
  const inTab = (id) => all.filter((r) => r.status === id && (id !== 'done' || isToday(r.sentAt)));
  const list = tab === 'done' ? inTab(tab).sort((a, b) => b.sentAt - a.sentAt) : inTab(tab).sort(byUrgency);
  const open = all.find((r) => r.id === openId);

  const handleStart = (request) => {
    startRequest(request.id, user.name);
    setSentTo('');
    setTab('in_progress');
    setOpenId(request.id);
  };

  return (
    <div className="page">
      <div className="container stack">
        <PageHeader title="Laboratory" description="Tests ordered by the doctors. Urgent requests come first." />
        {LAB_PREVIEW && <PreviewNotice />}
        {sentTo && <Notice tone="ok">{sentTo}</Notice>}

        <div className="stats num" role="group" aria-label="Filter by status">
          {[['waiting', 'Waiting'], ['in_progress', 'In progress'], ['done', 'Sent today']].map(([id, label]) => (
            <button key={id} type="button" className="stat" aria-pressed={tab === id} onClick={() => setTab(id)}>
              <span className="stat-label">{label}</span>
              <span className="stat-value">{inTab(id).length}</span>
            </button>
          ))}
        </div>

        <section className="panel">
          {list.length === 0 ? <EmptyState icon={FlaskConical} title={EMPTY[tab][0]}>{EMPTY[tab][1]}</EmptyState> : (
            <div className="table-wrap">
              <table className="table stack-sm">
                <thead><tr><th>{tab === 'done' ? 'Sent' : 'Ordered'}</th><th>Patient</th><th>Tests</th><th>Sample</th><th>Doctor</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {list.map((r) => (
                    <tr key={r.id}>
                      <td><ClinicTime value={formatClinicTime(clinicNowHHMM(new Date(tab === 'done' ? r.sentAt : r.requestedAt)))} /></td>
                      <td>
                        <div className="cell-main">{r.patientName} {r.urgent && tab !== 'done' && <StatusBadge status="urgent" />}</div>
                        <div className="cell-sub num">{patientLine(r)}</div>
                      </td>
                      <td>{testNames(r)}</td>
                      <td data-label="Sample">{sampleTypes(r) || '—'}</td>
                      <td data-label="Ordered by">{r.doctorName}</td>
                      <td>
                        <div className="row-actions">
                          {tab === 'waiting' && <button type="button" className="btn btn-primary btn-sm" onClick={() => handleStart(r)}>Start</button>}
                          {tab === 'in_progress' && <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpenId(r.id)}>Enter result</button>}
                          {tab === 'done' && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpenId(r.id)}>View</button>}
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
        <RequestModal
          key={open.id}
          request={open}
          onClose={() => setOpenId(null)}
          onSent={() => { setOpenId(null); setSentTo(`Results for ${open.patientName} were sent to ${open.doctorName}.`); }}
        />
      )}
    </div>
  );
}
