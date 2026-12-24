'use client';

import React, { useState, useEffect } from 'react';
import { clinicToday, formatClinicRange } from '@/lib/time';
import { useRequireRole } from '@/lib/useRequireRole';
import { clinicApi } from '@/lib/api';
import { CalendarOff, Pencil, Plus } from 'lucide-react';
import { ClinicTime, Details, EmptyState, Loading, Modal, Notice, PageHeader, Segmented, StatusBadge } from '@/components/ui';
import ConfirmDialog from '@/components/ui/ConfirmDialog';

const ALL_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** '2027-01-07' -> 'Thu, Jan 7, 2027' (calendar date, no time-zone shift) */
const formatDay = (iso) => new Date(`${String(iso).slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

/** Working hours and leave. The doctor's own details are edited under My account (/profile). */
export default function DoctorSchedulePage() {
  const { allowed, user } = useRequireRole('doctor');

  const [activeTab, setActiveTab] = useState('hours'); // 'hours' | 'leaves'

  // Loading & Notification States
  const [loading, setLoading] = useState(true);
  const [savingHours, setSavingHours] = useState(false);
  const [submittingLeave, setSubmittingLeave] = useState(false);
  const [leaveToCancel, setLeaveToCancel] = useState(null);
  const [leaveError, setLeaveError] = useState(''); // shown inside the leave dialog
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  // Working hours, live from clinic-service (null until loaded)
  const [schedule, setSchedule] = useState(null);
  const [notSetUp, setNotSetUp] = useState(false); // the administrator has not added the doctor record yet

  // Edit hours form
  const [isEditing, setIsEditing] = useState(false);
  const [editFormData, setEditFormData] = useState(null);

  // Doctor Leaves State (Live from Clinic Service)
  const [leaves, setLeaves] = useState([]);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [leaveFilter, setLeaveFilter] = useState('all'); // 'all' | 'pending' | 'approved' | 'rejected'
  const [newLeaveForm, setNewLeaveForm] = useState({
    startDate: '',
    endDate: '',
    reasonPreset: 'Annual leave',
    customReason: ''
  });

  const [todaySlots, setTodaySlots] = useState([]);

  // ─────────────────────────────────────────────────────────────
  // 1. DATA FETCHING (SYNC WITH LIVE CLINIC SERVICE)
  // ─────────────────────────────────────────────────────────────
  const fetchAllDoctorData = async () => {
    if (!user) return;
    setLoading(true);
    setErrorMessage('');

    const userId = user.id || user._id;

    try {
      // 1. Working hours
      try {
        const docRes = await clinicApi.get(`/getAllDoctors/${userId}`);
        setSchedule(docRes.data?.data || null);
        setNotSetUp(false);
      } catch (profileErr) {
        if (profileErr.response?.status === 404) setNotSetUp(true);
        else setErrorMessage('Your working hours could not be loaded. Refresh the page to try again.');
      }

      // 2. Fetch Doctor Leaves (Role Protected: doctor role only)
      try {
        const leaveRes = await clinicApi.get('/me/leaves');
        if (leaveRes.data?.success) {
          setLeaves(leaveRes.data.data || []);
        }
      } catch (leaveErr) {
        if (leaveErr.response?.status !== 404) setErrorMessage('Your leave requests could not be loaded. Refresh the page to try again.');
      }

      // 3. Fetch Today's Slots
      try {
        const todayStr = clinicToday(); // Addis Ababa date, not UTC
        const slotsRes = await clinicApi.get(`/${userId}/slots?date=${todayStr}`);
        if (slotsRes.data?.success) {
          setTodaySlots(slotsRes.data.data || []); // open slots only
        }
      } catch (slotsErr) {
        // slots might be unallocated for today, ignore
      }

    } catch (err) {
      console.error('Error loading doctor data:', err);
      setErrorMessage('Some details could not be loaded. Refresh the page to try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (allowed) fetchAllDoctorData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed]);

  // ─────────────────────────────────────────────────────────────
  // 2. SAVE WORKING HOURS (PATCH /me)
  // ─────────────────────────────────────────────────────────────
  const openEditHours = () => {
    setErrorMessage('');
    setEditFormData({
      availableDays: schedule.availableDays || [],
      startTime: schedule.startTime || '',
      endTime: schedule.endTime || '',
      breakStart: schedule.breakStart || '',
      breakEnd: schedule.breakEnd || ''
    });
    setIsEditing(true);
  };

  const closeEditHours = () => {
    setErrorMessage('');
    setIsEditing(false);
  };

  const handleSaveHours = async (e) => {
    e.preventDefault();
    const { availableDays, startTime, endTime, breakStart, breakEnd } = editFormData;
    if (availableDays.length === 0) return setErrorMessage('Choose at least one working day.');
    if (startTime >= endTime) return setErrorMessage('The end time must be after the start time.');
    if (Boolean(breakStart) !== Boolean(breakEnd)) return setErrorMessage('Fill in both break times, or leave both empty.');
    if (breakStart && breakStart >= breakEnd) return setErrorMessage('The break must end after it starts.');

    setSavingHours(true);
    setErrorMessage('');
    setSuccessMessage('');
    try {
      await clinicApi.patch('/me', { ...editFormData, breakStart: breakStart || null, breakEnd: breakEnd || null });
      setIsEditing(false);
      setSuccessMessage('Working hours saved.');
      setTimeout(() => setSuccessMessage(''), 6000);
      await fetchAllDoctorData(); // the open slots were rebuilt for the new hours
    } catch (err) {
      setErrorMessage(err.response?.data?.message || 'Your working hours could not be saved. Try again.');
    } finally {
      setSavingHours(false);
    }
  };

  const toggleDaySelection = (day) => {
    setEditFormData((prev) => ({
      ...prev, // kept in week order
      availableDays: ALL_DAYS.filter((d) => (d === day) !== prev.availableDays.includes(d))
    }));
  };

  // ─────────────────────────────────────────────────────────────
  // 3. HANDLE DOCTOR LEAVE REQUEST (POST /me/leaves)
  // ─────────────────────────────────────────────────────────────
  const handleRequestLeave = async (e) => {
    e.preventDefault();
    const { startDate, endDate, reasonPreset, customReason } = newLeaveForm;

    if (!startDate || !endDate) {
      setLeaveError('Please select both a start date and an end date.');
      return;
    }

    if (startDate > endDate) {
      setLeaveError('The last day cannot be before the first day.');
      return;
    }

    const fullReason = customReason.trim()
      ? `${reasonPreset} — ${customReason.trim()}`
      : reasonPreset;

    setSubmittingLeave(true);
    setLeaveError('');

    try {
      const res = await clinicApi.post('/me/leaves', {
        startDate,
        endDate,
        reason: fullReason
      });

      if (res.data?.success) {
        setSuccessMessage('Leave request sent. You will see the decision here.');
        setShowLeaveModal(false);
        setNewLeaveForm({
          startDate: '',
          endDate: '',
          reasonPreset: 'Annual leave',
          customReason: ''
        });

        // Refresh leaves list
        const leavesRes = await clinicApi.get('/me/leaves');
        if (leavesRes.data?.success) {
          setLeaves(leavesRes.data.data || []);
        }
        setTimeout(() => setSuccessMessage(''), 7000);
      }
    } catch (err) {
      console.error('Error requesting leave:', err);
      setLeaveError(
        err.response?.data?.message || 'The request could not be sent. Check the dates and try again.'
      );
    } finally {
      setSubmittingLeave(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // 4. CANCEL PENDING/APPROVED LEAVE
  // ─────────────────────────────────────────────────────────────
  const handleCancelLeave = async (leaveId) => {
    try {
      await clinicApi.delete(`/doctors/${user.id || user._id}/leaves/${leaveId}`);
    } catch (err) {
      throw new Error(err.response?.data?.message || 'The request could not be cancelled.'); // shown in the dialog
    }
    setLeaves(prev => prev.filter(l => l._id !== leaveId));
    setSuccessMessage('Leave request cancelled.');
    setTimeout(() => setSuccessMessage(''), 5000);
  };

  // Filter leaves based on selected sub-filter
  const filteredLeaves = leaves.filter(l => {
    if (leaveFilter === 'all') return true;
    return l.status === leaveFilter;
  });

  const pendingLeavesCount = leaves.filter(l => l.status === 'pending').length;
  const approvedLeavesCount = leaves.filter(l => l.status === 'approved').length;

  if (!allowed || loading) return <Loading full />;

  const setEdit = (key) => (e) => setEditFormData({ ...editFormData, [key]: e.target.value });
  const setLeave = (key) => (e) => setNewLeaveForm({ ...newLeaveForm, [key]: e.target.value });

  return (
    <div className="page">
      <div className="container stack" style={{ maxWidth: '1040px' }}>
        <PageHeader title="Schedule and leave" description="Your working hours decide which slots patients can book.">
          {activeTab === 'hours' && schedule && <button type="button" onClick={openEditHours} className="btn btn-primary"><Pencil size={15} /> Edit hours</button>}
          {activeTab === 'leaves' && !notSetUp && <button type="button" onClick={() => { setLeaveError(''); setShowLeaveModal(true); }} className="btn btn-primary"><Plus size={15} /> Request leave</button>}
        </PageHeader>

        {successMessage && <Notice tone="ok">{successMessage}</Notice>}
        {errorMessage && !isEditing && <Notice tone="bad">{errorMessage}</Notice>}
        {notSetUp && <Notice tone="warn">Your doctor record has not been set up yet. Ask the clinic administrator to add it so patients can book with you.</Notice>}

        <div>
          <Segmented
            label="Section" value={activeTab} onChange={setActiveTab}
            options={[
              { id: 'hours', label: 'Working hours' },
              { id: 'leaves', label: `Leave${pendingLeavesCount ? ` (${pendingLeavesCount} pending)` : ''}` }
            ]}
          />
        </div>

        {activeTab === 'hours' && schedule && (
          <div className="two-col" style={{ alignItems: 'start' }}>
            <section className="panel">
              <div className="panel-head"><h2 className="panel-title">Working hours</h2></div>
              <div className="panel-body">
                <Details
                  rows={[
                    ['Days', (schedule.availableDays || []).join(', ') || 'None'],
                    ['Hours', <ClinicTime key="h" value={formatClinicRange(schedule.startTime, schedule.endTime)} />],
                    ['Break', schedule.breakStart && schedule.breakEnd ? <ClinicTime key="b" value={formatClinicRange(schedule.breakStart, schedule.breakEnd)} /> : 'None'],
                    ['New bookings', <span key="n" className={`badge ${schedule.isAcceptingPatients === false ? 'warn' : 'ok'}`}>{schedule.isAcceptingPatients === false ? 'Paused' : 'Accepting'}</span>]
                  ]}
                />
              </div>
            </section>
            <section className="panel">
              <div className="panel-head"><div><h2 className="panel-title">Still open today</h2><p className="panel-sub">Slots patients can still book</p></div><span className="badge plain">{todaySlots.length}</span></div>
              <div className="panel-body slot-list">
                {todaySlots.length ? todaySlots.map((s) => <span key={s._id} className="slot-btn"><ClinicTime value={formatClinicRange(s.startTime, s.endTime)} /></span>) : <span className="cell-sub">No open slots today.</span>}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'leaves' && (
          <section className="panel">
            <div className="toolbar">
              <Segmented
                label="Filter by status" value={leaveFilter} onChange={setLeaveFilter}
                options={[
                  { id: 'all', label: `All (${leaves.length})` },
                  { id: 'pending', label: `Pending (${pendingLeavesCount})` },
                  { id: 'approved', label: `Approved (${approvedLeavesCount})` },
                  { id: 'rejected', label: 'Rejected' }
                ]}
              />
            </div>
            {filteredLeaves.length === 0 ? (
              <EmptyState icon={CalendarOff} title="No leave requests here">Use “Request leave” to ask for time off.</EmptyState>
            ) : (
              <div className="table-wrap">
                <table className="table stack-sm">
                  <thead><tr><th>Dates</th><th>Reason</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {filteredLeaves.map((l) => (
                      <tr key={l._id}>
                        <td className="num cell-main" style={{ whiteSpace: 'nowrap' }}>{formatDay(l.startDate)}{l.endDate !== l.startDate && <> –<br />{formatDay(l.endDate)}</>}</td>
                        <td style={{ minWidth: '180px' }}>{l.reason}{l.adminNotes && <div className="cell-sub">Administrator: {l.adminNotes}</div>}</td>
                        <td><StatusBadge status={l.status} /></td>
                        <td><div className="row-actions">{l.status === 'pending' && <button type="button" className="btn btn-quiet btn-sm danger" onClick={() => setLeaveToCancel(l)}>Cancel request</button>}</div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>

      {isEditing && (
        <Modal title="Edit working hours" onClose={closeEditHours} wide>
          <form onSubmit={handleSaveHours}>
            <fieldset className="form-group">
              <legend className="form-label" style={{ marginBottom: '6px' }}>Working days (የሥራ ቀናት)</legend>
              <div className="slot-list">
                {ALL_DAYS.map((day) => <button key={day} type="button" className="chip" aria-pressed={editFormData.availableDays.includes(day)} onClick={() => toggleDaySelection(day)}>{day}</button>)}
              </div>
            </fieldset>
            <div className="form-row">
              <label className="form-group"><span className="form-label">Start</span><input type="time" required className="form-control" value={editFormData.startTime} onChange={setEdit('startTime')} /></label>
              <label className="form-group"><span className="form-label">End</span><input type="time" required className="form-control" value={editFormData.endTime} onChange={setEdit('endTime')} /></label>
            </div>
            <div className="form-row">
              <label className="form-group"><span className="form-label">Break starts</span><input type="time" className="form-control" value={editFormData.breakStart} onChange={setEdit('breakStart')} /></label>
              <label className="form-group"><span className="form-label">Break ends</span><input type="time" className="form-control" value={editFormData.breakEnd} onChange={setEdit('breakEnd')} /></label>
            </div>
            {errorMessage && <Notice tone="bad" style={{ marginBottom: '16px' }}>{errorMessage}</Notice>}
            <div className="form-actions">
              <button type="button" onClick={closeEditHours} disabled={savingHours} className="btn btn-secondary">Cancel</button>
              <button type="submit" disabled={savingHours} className="btn btn-primary">{savingHours ? 'Saving…' : 'Save changes'}</button>
            </div>
          </form>
        </Modal>
      )}

      {showLeaveModal && (
        <Modal title="Request leave (የዕረፍት ጥያቄ)" onClose={() => setShowLeaveModal(false)}>
          <form onSubmit={handleRequestLeave}>
            <div className="form-row">
              <label className="form-group"><span className="form-label">First day</span><input type="date" required min={clinicToday()} className="form-control" value={newLeaveForm.startDate} onChange={setLeave('startDate')} /></label>
              <label className="form-group"><span className="form-label">Last day</span><input type="date" required min={newLeaveForm.startDate || clinicToday()} className="form-control" value={newLeaveForm.endDate} onChange={setLeave('endDate')} /></label>
            </div>
            <label className="form-group">
              <span className="form-label">Type</span>
              <select className="form-control" value={newLeaveForm.reasonPreset} onChange={setLeave('reasonPreset')}>
                <option value="Annual leave">Annual leave (የዓመት ዕረፍት)</option>
                <option value="Sick leave">Sick leave (የህመም ፈቃድ)</option>
                <option value="Conference or training">Conference or training</option>
                <option value="Maternity or paternity leave">Maternity or paternity leave</option>
                <option value="Family or personal matter">Family or personal matter</option>
                <option value="Other">Other</option>
              </select>
            </label>
            <label className="form-group">
              <span className="form-label">Details (optional)</span>
              <textarea rows={2} className="form-control" value={newLeaveForm.customReason} onChange={setLeave('customReason')} />
            </label>
            <p className="form-hint" style={{ marginBottom: '16px' }}>If approved, your open slots on these dates are removed.</p>
            {leaveError && <Notice tone="bad" style={{ marginBottom: '16px' }}>{leaveError}</Notice>}
            <div className="form-actions">
              <button type="button" onClick={() => setShowLeaveModal(false)} disabled={submittingLeave} className="btn btn-secondary">Cancel</button>
              <button type="submit" disabled={submittingLeave} className="btn btn-primary">{submittingLeave ? 'Sending…' : 'Send request'}</button>
            </div>
          </form>
        </Modal>
      )}

      {leaveToCancel && (
        <ConfirmDialog title="Cancel this leave request?" confirmLabel="Cancel request" onConfirm={() => handleCancelLeave(leaveToCancel._id)} onClose={() => setLeaveToCancel(null)}>
          {formatDay(leaveToCancel.startDate)} to {formatDay(leaveToCancel.endDate)}. The administrator will no longer see it.
        </ConfirmDialog>
      )}
    </div>
  );
}
