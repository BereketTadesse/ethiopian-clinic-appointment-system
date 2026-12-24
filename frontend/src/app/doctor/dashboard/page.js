'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useRequireRole } from '@/lib/useRequireRole';
import { useClinic } from '@/context/ClinicContext';
import { appointmentApi } from '@/lib/api';
import { Printer, RefreshCw, Users } from 'lucide-react';
import { ClinicTime, Details, EmptyState, Loading, Modal, Notice, PageHeader, Segmented, StatusBadge } from '@/components/ui';
import { PREGNANCY } from '@/components/MedicalFields';
import OrderTests from '@/components/lab/OrderTests';
import FinishVisitForm from '@/components/FinishVisitForm';
import PrescriptionModal from '@/components/PrescriptionModal';
import { LAB_PREVIEW, closeVisitRequests, useLabRequests } from '@/lib/lab';
import { clinicDateFromToday, clinicNowHHMM, clinicToday, formatClinicRange } from '@/lib/time';
import { visitStatus } from '@/lib/visitStatus';
import { useAutoRefresh } from '@/lib/useAutoRefresh';

// Map one appointment from GET /appointments/my-queue to the card shown in the queue.
// Only real API fields: nothing is invented (no default age, phone, ID or blood type).
const mapQueueItem = (item) => ({
  id: item._id,
  _id: item._id,
  doctorId: item.doctorId,
  patientName: item.patientName || 'Patient',
  relationship: item.forPerson || 'Self',
  cardNumber: item.cardNumber,
  queueNumber: item.queueNumber,
  slot: formatClinicRange(item.startTime, item.endTime),
  date: item.date,
  status: visitStatus(item),
  chiefComplaint: item.reasonForVisit || ''
});

const longDay = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });

export default function DoctorDashboardPage() {
  const { allowed, user } = useRequireRole('doctor');
  const { clinic, clinicName } = useClinic();
  const doctorId = user?._id || user?.id;

  // Active Filter / Tab
  const [filterStatus, setFilterStatus] = useState('all'); // 'all' | 'expected' | 'checked_in' | 'in_consultation' | 'completed'
  const [selectedSlotFilter, setSelectedSlotFilter] = useState('all');

  // Active Patient for Clinical Chart Modal
  const [activePatientModal, setActivePatientModal] = useState(null);
  const [chartActiveTab, setChartActiveTab] = useState('history'); // 'history' | 'conditions' | 'lab' | 'new_diagnosis'
  const [saveSuccessMsg, setSaveSuccessMsg] = useState('');

  const [printing, setPrinting] = useState(null); // the prescription shown for printing
  const labRequests = useLabRequests();

  // Today's and tomorrow's queue (real data only)
  const [queues, setQueues] = useState({ today: [], tomorrow: [] });
  const [chosen, setChosen] = useState(null); // { day, on }: the doctor's own choice, forgotten at midnight
  const [loadingQueue, setLoadingQueue] = useState(true);
  const [queueError, setQueueError] = useState('');

  const [startingId, setStartingId] = useState(null);
  const [startError, setStartError] = useState('');
  const latestRequest = useRef(0); // a slow, older answer must not replace a newer one

  // Both days from appointment-service. A background refresh keeps the list on screen if it fails.
  const fetchDoctorQueue = async ({ background = false } = {}) => {
    const requestId = ++latestRequest.current;
    if (!background) {
      setLoadingQueue(true);
      setQueueError('');
    }
    try {
      const [today, tomorrow] = await Promise.all(['today', 'tomorrow'].map((d) => appointmentApi.get('/appointments/my-queue', { params: { day: d } })));
      if (requestId !== latestRequest.current) return;
      setQueues({ today: today.data.data.map(mapQueueItem), tomorrow: tomorrow.data.data.map(mapQueueItem) });
      setQueueError('');
    } catch (err) {
      if (!background) setQueueError(err.response?.data?.message || 'Your patients could not be loaded. Please try again.');
    } finally {
      if (!background) setLoadingQueue(false);
    }
  };
  useAutoRefresh(() => fetchDoctorQueue({ background: true }), allowed);

  useEffect(() => {
    if (allowed) {
      fetchDoctorQueue();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed]);

  // In the evening the page opens on tomorrow: the clinic has closed and nobody is still waiting or being seen
  const evening = allowed && clinicNowHHMM() >= (clinic.workingHours?.closeTime || '18:00')
    && !queues.today.some((p) => ['checked_in', 'in_consultation'].includes(p.status));
  const day = allowed && chosen?.on === clinicToday() ? chosen.day : evening ? 'tomorrow' : 'today';
  const isTomorrow = day === 'tomorrow';
  const registeredPatients = queues[day];
  const chooseDay = (next) => {
    setChosen({ day: next, on: clinicToday() });
    setFilterStatus('all');
    setSelectedSlotFilter('all');
  };

  // Slot filter chips come from the real slots of that day's booked patients
  const doctorSlots = useMemo(
    () => [...new Set(registeredPatients.map((p) => p.slot))].sort(),
    [registeredPatients]
  );

  // Saved on the server, so reception sees it too
  const handleStartVisit = async (patient) => {
    setStartError('');
    setStartingId(patient.id);
    try {
      await appointmentApi.patch(`/appointments/${patient.id}/start`);
    } catch (err) {
      setStartError(err.response?.data?.message || 'The visit could not be started. Try again.');
    }
    await fetchDoctorQueue({ background: true });
    setStartingId(null);
  };

  // Map the patient's past visits (card history) to the chart's history entries
  const mapHistoryEntry = (h) => ({
    id: h._id,
    date: h.date,
    status: h.status,
    doctorName: String(h.doctorId) === String(doctorId) ? (user?.name || 'You') : 'Another clinic doctor',
    clinic: clinicName,
    diagnosis: h.reasonForVisit || 'Consultation visit',
    notes: h.doctorNotes || '',
    doctorId: h.doctorId,
    prescription: h.prescription || '',
    followUpDate: h.followUpDate || ''
  });

  // Open Full Patient Chart Modal: loads the medical card and the visit history
  const openPatientChart = async (patient, tab = 'history') => {
    setActivePatientModal({
      ...patient,
      card: { status: 'loading', data: null },
      diagnosisHistory: null
    });
    setChartActiveTab(tab);
    setSaveSuccessMsg('');

    const updateIfSamePatient = (patch) =>
      setActivePatientModal((prev) => (prev && prev.id === patient.id ? { ...prev, ...patch } : prev));

    const loadCard = async () => {
      if (!patient.cardNumber) {
        updateIfSamePatient({ card: { status: 'error', data: null } });
        return;
      }
      try {
        const res = await appointmentApi.get(`/cards/${encodeURIComponent(patient.cardNumber)}`);
        // 'unavailable': the card exists but the medical details could not be read. Never show that as "no allergies".
        const card = res.data?.data;
        updateIfSamePatient({ card: card?.medicalStatus === 'loaded' ? { status: 'loaded', data: card } : { status: 'error', data: null } });
      } catch (e) {
        updateIfSamePatient({ card: { status: 'error', data: null } });
      }
    };

    const loadHistory = async () => {
      try {
        const res = await appointmentApi.get(`/appointments/${patient.id}`);
        const history = Array.isArray(res.data?.data?.cardHistory) ? res.data.data.cardHistory : [];
        updateIfSamePatient({ diagnosisHistory: history.map(mapHistoryEntry), historyError: '' });
      } catch (e) {
        updateIfSamePatient({ diagnosisHistory: [], historyError: 'Could not load the visit history.' });
      }
    };

    await Promise.all([loadCard(), loadHistory()]);
  };

  const printPrescription = (entry) => setPrinting({
    patientName: chart.patientName, cardNumber: chart.cardNumber, date: entry.date,
    prescription: entry.prescription, doctorId: entry.doctorId, doctorName: entry.doctorName
  });

  // FinishVisitForm calls this only once the backend has saved the visit
  const handleVisitSaved = (saved, wantsPrint) => {
    const { id, date, chiefComplaint } = chart;
    const entry = mapHistoryEntry({ ...saved, _id: id, doctorId, date: saved.date || date, status: 'completed', reasonForVisit: saved.reasonForVisit ?? chiefComplaint });
    setActivePatientModal((prev) => (prev && prev.id === id
      ? { ...prev, status: 'completed', diagnosisHistory: [entry, ...(prev.diagnosisHistory || []).filter((h) => h.id !== id)] }
      : prev));
    closeVisitRequests(id, entry.prescription);
    setSaveSuccessMsg('Diagnosis saved and visit marked as completed.');
    setTimeout(() => setSaveSuccessMsg(''), 5000);
    setChartActiveTab('history');
    if (wantsPrint) printPrescription(entry);
    fetchDoctorQueue({ background: true });
  };

  // Filter patients by status & slot
  const filteredPatients = registeredPatients.filter(patient => {
    const matchesStatus = isTomorrow || filterStatus === 'all' || patient.status === filterStatus;
    const matchesSlot = !doctorSlots.includes(selectedSlotFilter) || patient.slot === selectedSlotFilter;
    return matchesStatus && matchesSlot;
  });

  /** The visit's laboratory tests: null (none), 'lab_waiting' or 'lab_ready' */
  const labStatus = (visitId) => {
    const ordered = labRequests.filter((r) => r.visitId === visitId);
    if (ordered.length === 0) return null;
    return ordered.every((r) => r.status === 'done') ? 'lab_ready' : 'lab_waiting';
  };

  const countOf = (status) => registeredPatients.filter((p) => p.status === status).length;

  // Not logged in / not a doctor: useRequireRole redirects; render nothing meanwhile
  if (!allowed) return <Loading full />;

  // Card data shown in the chart (null until loaded)
  const chart = activePatientModal;
  const chartIsLater = chart?.date > clinicToday();
  const chartCard = chart?.card?.status === 'loaded' ? chart.card.data : null;
  const chartCardStatus = chart?.card?.status;
  const listOr = (items) => (items?.length > 0 ? items.join(', ') : 'None recorded');

  return (
    <div className="page">
      <div className="container stack">
        <div>
          <PageHeader
            title={isTomorrow ? "Tomorrow's patients" : "Today's patients"}
            description={isTomorrow
              ? `${longDay(clinicDateFromToday(1))}. Open a patient to prepare. You can start the visit on the day.`
              : 'Open a patient to see their history and record the diagnosis.'}
          >
            <Segmented label="Day" value={day} onChange={chooseDay} options={[
              { id: 'today', label: `Today (${queues.today.length})` },
              { id: 'tomorrow', label: `Tomorrow (${queues.tomorrow.length})` }
            ]} />
            <button type="button" onClick={() => fetchDoctorQueue()} disabled={loadingQueue} className="btn btn-secondary">
              <RefreshCw size={15} className={loadingQueue ? 'spin-icon' : ''} /> Refresh
            </button>
          </PageHeader>
          {saveSuccessMsg && <Notice tone="ok">{saveSuccessMsg}</Notice>}
          {startError && <Notice tone="bad">{startError}</Notice>}
        </div>

        {/* Each figure also filters the queue below. Tomorrow nobody has arrived yet, so there is nothing to count. */}
        {!isTomorrow && <div className="stats num" role="group" aria-label="Filter by status">
          {[
            ['all', 'All today', registeredPatients.length],
            ['expected', 'Expected', countOf('expected')],
            ['checked_in', 'Arrived', countOf('checked_in')],
            ['in_consultation', 'In consultation', countOf('in_consultation')],
            ['completed', 'Completed', countOf('completed')]
          ].map(([id, label, count]) => (
            <button key={id} type="button" className="stat" aria-pressed={filterStatus === id} onClick={() => setFilterStatus(id)}>
              <span className="stat-label">{label}</span>
              <span className="stat-value">{count}</span>
            </button>
          ))}
        </div>}

        <section className="panel">
          {doctorSlots.length > 1 && (
            <div className="toolbar">
              <select className="form-control" aria-label="Time slot" value={selectedSlotFilter} onChange={(e) => setSelectedSlotFilter(e.target.value)}>
                <option value="all">All times</option>
                {doctorSlots.map((slot) => <option key={slot} value={slot}>{slot}</option>)}
              </select>
            </div>
          )}

          {queueError ? (
            <div className="panel-body">
              <Notice tone="bad" action={<button type="button" onClick={() => fetchDoctorQueue()} className="btn btn-secondary btn-sm">Try again</button>}>{queueError}</Notice>
            </div>
          ) : loadingQueue && registeredPatients.length === 0 ? (
            <Loading>Loading your patients…</Loading>
          ) : filteredPatients.length === 0 ? (
            registeredPatients.length === 0
              ? <EmptyState icon={Users} title={`No patients booked ${day}`}>New bookings for your slots appear here.</EmptyState>
              : <EmptyState icon={Users} title="No patients match">Choose another status or time.</EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="table stack-sm">
                <thead><tr><th>Queue</th><th>Time</th><th>Patient</th><th>Reason for visit</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {filteredPatients.map((patient) => (
                    <tr key={patient.id}>
                      <td data-label="Queue" className="cell-main num" style={{ fontSize: '1.0625rem' }}>{patient.queueNumber ?? '—'}</td>
                      <td><ClinicTime value={patient.slot} /></td>
                      <td>
                        <div className="cell-main">{patient.patientName}</div>
                        <div className="cell-sub num">{[patient.cardNumber, patient.relationship !== 'Self' && patient.relationship].filter(Boolean).join(', ')}</div>
                      </td>
                      <td style={{ maxWidth: '300px' }}>{patient.chiefComplaint || '—'}</td>
                      <td>
                        <StatusBadge status={isTomorrow ? 'scheduled' : patient.status} />
                        {patient.status === 'in_consultation' && labStatus(patient.id) && <div style={{ marginTop: '4px' }}><StatusBadge status={labStatus(patient.id)} /></div>}
                      </td>
                      <td>
                        <div className="row-actions">
                          <button type="button" onClick={() => openPatientChart(patient)} className="btn btn-secondary btn-sm">Open file</button>
                          {!isTomorrow && ['expected', 'checked_in'].includes(patient.status) && (
                            <button type="button" disabled={startingId === patient.id} onClick={() => handleStartVisit(patient)} className="btn btn-primary btn-sm">Start visit</button>
                          )}
                          {patient.status === 'in_consultation' && (
                            <button type="button" onClick={() => openPatientChart(patient, 'new_diagnosis')} className="btn btn-primary btn-sm">Finish visit</button>
                          )}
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

      {chart && (
        <Modal
          wide
          title={chart.patientName}
          description={`Card ${chart.cardNumber || 'not issued'}, queue number ${chart.queueNumber ?? 'not set'}, ${chart.slot}`}
          onClose={() => setActivePatientModal(null)}
          footer={(
            <>
              <button type="button" onClick={() => window.print()} className="btn btn-secondary" style={{ marginRight: 'auto' }}><Printer size={16} /> Print record</button>
              <button type="button" onClick={() => setActivePatientModal(null)} className="btn btn-secondary">Close</button>
            </>
          )}
        >
          {/* Allergies come first, and are never presented as "none" unless the card was actually loaded */}
          {chartCardStatus === 'loading' && <Notice>Loading the medical card…</Notice>}
          {chartCardStatus === 'error' && <Notice tone="bad"><strong>The medical card could not be loaded.</strong> Confirm allergies with the patient before prescribing.</Notice>}
          {chartCardStatus === 'loaded' && (chartCard?.allergies?.length > 0
            ? <Notice tone="bad"><strong>Allergies: {chartCard.allergies.join(', ')}</strong></Notice>
            : <Notice>No allergies recorded on this card. Confirm with the patient.</Notice>
          )}
          {['pregnant', 'breastfeeding'].includes(chartCard?.pregnancyStatus) && (
            <Notice tone="warn" style={{ marginTop: '8px' }}><strong>{PREGNANCY[chartCard.pregnancyStatus]}</strong>, as last reported by the patient.</Notice>
          )}

          <div style={{ margin: '18px 0 20px' }}>
            <Details rows={[
              ['Reason for visit', chart.chiefComplaint || 'Not given'],
              ['Visit for', chart.relationship === 'Self' ? 'Account holder' : chart.relationship],
              ['Name on card', chartCard?.fullName],
              ['Blood group', chartCard?.bloodType || (chartCardStatus === 'loading' ? '…' : 'Not recorded')]
            ]} />
          </div>

          <div className="seg no-print" role="tablist" style={{ marginBottom: '18px' }}>
            {[
              ['history', `Visit history${chart.diagnosisHistory ? ` (${chart.diagnosisHistory.length})` : ''}`],
              ['conditions', 'Conditions and medication'],
              // A visit on a later day can be prepared, not carried out
              ...(LAB_PREVIEW && !chartIsLater ? [['lab', 'Laboratory']] : []),
              ...(chartIsLater ? [] : [['new_diagnosis', 'Diagnosis and prescription']])
            ].map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={chartActiveTab === id} onClick={() => setChartActiveTab(id)}>{label}</button>
            ))}
          </div>

          {chartActiveTab === 'history' && (
            <div>
              {chart.diagnosisHistory === null && <Loading>Loading visit history…</Loading>}
              {chart.historyError && <Notice tone="bad">{chart.historyError}</Notice>}
              {chart.diagnosisHistory?.length === 0 && !chart.historyError && <EmptyState title="First visit on this card" />}
              {(chart.diagnosisHistory || []).map((entry, index) => (
                <article key={entry.id || index} style={{ borderTop: '1px solid var(--line)', padding: '14px 0', fontSize: '0.875rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                    <div>
                      <div className="cell-main">{entry.diagnosis}</div>
                      <div className="cell-sub">{entry.date}, {entry.doctorName}</div>
                    </div>
                    {entry.status && <div><StatusBadge status={entry.status} /></div>}
                  </div>
                  {entry.notes && <p style={{ margin: '8px 0 0' }}>{entry.notes}</p>}
                  {entry.prescription && (
                    <div style={{ margin: '6px 0 0', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '12px' }}>
                      <div><span className="cell-sub">Prescribed:</span><div className="pre-line">{entry.prescription}</div></div>
                      <button type="button" className="btn btn-secondary btn-sm no-print" onClick={() => printPrescription(entry)}><Printer size={14} /> Print prescription</button>
                    </div>
                  )}
                  {entry.followUpDate && <p style={{ margin: '6px 0 0' }}><span className="cell-sub">Follow-up:</span> {entry.followUpDate}</p>}
                </article>
              ))}
            </div>
          )}

          {chartActiveTab === 'conditions' && (
            <>
              {chartCardStatus === 'loading' && <Loading>Loading the medical card…</Loading>}
              {chartCardStatus === 'error' && <p style={{ margin: 0 }}>Not available. Ask the patient about conditions, medication and allergies.</p>}
              {chartCardStatus === 'loaded' && (
                <Details rows={[
                  ['Chronic conditions', listOr(chartCard?.chronicConditions)],
                  ['Current medication', listOr(chartCard?.currentMedications)],
                  ['Past operations', listOr(chartCard?.pastSurgeries)],
                  ['Pregnancy', PREGNANCY[chartCard?.pregnancyStatus]],
                  ['Emergency contact', [
                    chartCard?.emergencyContactName,
                    chartCard?.emergencyContactRelationship,
                    chartCard?.emergencyContactPhone
                  ].filter(Boolean).join(', ') || 'Not recorded']
                ]} />
              )}
            </>
          )}

          {chartActiveTab === 'lab' && <OrderTests visit={chart} allergies={chartCard?.allergies} doctorName={user.name} />}

          {/* Stays mounted behind the other tabs, so checking the history never loses what was typed */}
          <div hidden={chartActiveTab !== 'new_diagnosis'}>
            {chart.status === 'completed' ? <Notice tone="ok">This visit is completed and saved.</Notice> : (
              <>
                {labStatus(chart.id) === 'lab_waiting' && <Notice tone="warn" style={{ marginBottom: '16px' }}>The laboratory has not sent all results for this visit yet.</Notice>}
                <FinishVisitForm key={chart.id} appointmentId={chart.id} onSaved={handleVisitSaved} />
              </>
            )}
          </div>
        </Modal>
      )}
      {printing && <PrescriptionModal rx={printing} onClose={() => setPrinting(null)} />}
    </div>
  );
}
