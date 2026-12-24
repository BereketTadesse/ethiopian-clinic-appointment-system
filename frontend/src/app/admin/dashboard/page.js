'use client';

import React, { useState, useEffect, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useRequireRole } from '@/lib/useRequireRole';
import { clinicToday, formatClinicDate, formatClinicRange } from '@/lib/time';
import { Plus, Printer } from 'lucide-react';
import { Loading, Notice, PageHeader } from '@/components/ui';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import API, { clinicApi, appointmentApi } from '@/lib/api';
import TakenSlotsTab from './_components/TakenSlotsTab';
import OpenSlotsTab from './_components/OpenSlotsTab';
import DoctorsTab from './_components/DoctorsTab';
import TreatedTab from './_components/TreatedTab';
import StaffAccounts, { STAFF_ACCOUNTS } from './_components/StaffAccounts';
import AddDoctorModal from './_components/AddDoctorModal';
import PatientDetailModal from './_components/PatientDetailModal';

function AdminDashboardContent() {
  // Admin-only page: redirects to /login (or the user's own home) otherwise
  const { allowed } = useRequireRole('admin');
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams?.get('tab');

  // Sections are chosen from the sidebar (?tab=...). There is no in-page tab bar.
  const DASHBOARD_TABS = ['taken_slots', 'open_slots', 'doctors', 'treated', ...Object.keys(STAFF_ACCOUNTS)];
  const LEAVES_PAGE = '/admin/clinic?tab=leaves';
  const resolveTab = (t) => {
    if (!t || t === 'slots') return 'taken_slots';
    return DASHBOARD_TABS.includes(t) ? t : 'taken_slots';
  };

  // Active section: 'taken_slots' | 'open_slots' | 'doctors' | 'treated' | 'receptionists' | 'technicians'
  const [activeTab, setActiveTab] = useState(() => resolveTab(tabParam));

  useEffect(() => {
    // Doctor leave review lives on the Clinic page; forward old links there.
    if (tabParam === 'leaves' || tabParam === 'doctor_leaves') {
      router.replace(LEAVES_PAGE);
      return;
    }
    setActiveTab(resolveTab(tabParam));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabParam]);

  useEffect(() => {
    const syncFromUrl = () => {
      try {
        setActiveTab(resolveTab(new URLSearchParams(window.location.search).get('tab')));
      } catch (err) {}
    };

    const handleTabEvent = (e) => {
      if (e.detail?.path && e.detail.path !== '/admin/dashboard') return;
      setActiveTab(resolveTab(e.detail?.tab));
    };

    syncFromUrl();
    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener('app:tab-change', handleTabEvent);
    return () => {
      window.removeEventListener('popstate', syncFromUrl);
      window.removeEventListener('app:tab-change', handleTabEvent);
    };
  }, []);

  const handleTabChange = (tabKey) => {
    setActiveTab(tabKey);
    router.replace(`/admin/dashboard?tab=${tabKey}`, { scroll: false });
    window.dispatchEvent(
      new CustomEvent('app:tab-change', {
        detail: { path: '/admin/dashboard', tab: tabKey }
      })
    );
  };

  // Search & Filter State for Taken Slots
  const [searchPatient, setSearchPatient] = useState('');
  const [filterDoctor, setFilterDoctor] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all'); // 'all' | 'scheduled' | 'completed' | 'cancelled'
  const [filterDate, setFilterDate] = useState(() => clinicToday()); // 'YYYY-MM-DD' (Addis Ababa)

  // Modal States
  const [showAddDoctorModal, setShowAddDoctorModal] = useState(false);
  const [showPatientDetailModal, setShowPatientDetailModal] = useState(null);
  const [notification, setNotification] = useState(null); // { tone, text }
  const [cancelTarget, setCancelTarget] = useState(null); // appointment awaiting a cancel reason
  const [deactivateTarget, setDeactivateTarget] = useState(null); // doctor awaiting confirmation

  // ── DOCTOR LEAVES (summary only; review happens on /admin/clinic?tab=leaves) ──
  const [adminLeaves, setAdminLeaves] = useState([]);

  const [addingStaff, setAddingStaff] = useState(false); // the add form of the receptionist or technician list

  const fetchAdminLeaves = async () => {
    try {
      const res = await clinicApi.get('/admin/doctor-leaves');
      if (res.data?.success) {
        setAdminLeaves(res.data.data || []);
      }
    } catch (err) {
      notifyError(`Could not load doctor leave requests: ${err.response?.data?.message || err.message}`);
    }
  };

  // ── LIVE DOCTOR ROSTER API CALL ─────────────────────────────────
  const [loadingDoctors, setLoadingDoctors] = useState(false);

  const fetchDoctors = async () => {
    setLoadingDoctors(true);
    try {
      const res = await clinicApi.get('/getAllDoctors?all=true');
      if (res.data?.success && Array.isArray(res.data.data)) {
        const mapped = res.data.data.map((doc, idx) => {
          const account = doc.accountDetails && typeof doc.accountDetails === 'object' ? doc.accountDetails : {};
          const rawName = account.fullName || doc.name || `Staff Physician ${idx + 1}`;
          const formattedName = rawName.startsWith('Dr.') ? rawName : `Dr. ${rawName}`;
          const workingDaysStr = Array.isArray(doc.availableDays) && doc.availableDays.length > 0
            ? doc.availableDays.map(d => (typeof d === 'string' ? d.slice(0, 3) : d)).join(', ')
            : 'Mon, Tue, Wed, Thu, Fri';
          const shiftStr = doc.startTime ? formatClinicRange(doc.startTime, doc.endTime) : '—';

          return {
            id: doc._id || doc.id || doc.userId,
            _id: doc._id,
            name: formattedName,
            specialty: doc.specialization || 'General Practice',
            licenseNumber: doc.licenseNumber || 'Not recorded',
            email: account.email || doc.email || 'N/A',
            phone: account.phoneNumber || doc.phone || 'Not provided',
            room: doc.room || null,
            shift: shiftStr,
            workingDays: workingDaysStr,
            active: doc.isActive !== undefined ? doc.isActive : true,
            yearsOfExperience: doc.yearsOfExperience || 0,
            bio: doc.bio || ''
          };
        });
        setDoctorsList(mapped);
      }
    } catch (err) {
      notifyError(`Could not load the doctor roster: ${err.response?.data?.message || err.message}`);
    } finally {
      setLoadingDoctors(false);
    }
  };

  useEffect(() => {
    if (!allowed) return;
    fetchAdminLeaves();
    fetchDoctors();
    fetchTreated();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed]);

  // ── DOCTOR ROSTER DATA (INITIALIZED FROM API) ───────────────────
  const [doctorsList, setDoctorsList] = useState([]);

  // ── CREATE DOCTOR (POST /users/admin/doctor: login account + clinic profile) ──
  const WEEK_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const emptyDoctorForm = {
    name: '',
    email: '',
    phoneNumber: '',
    password: '',
    gender: 'other',
    address: '',
    specialization: '',
    licenseNumber: '',
    yearsOfExperience: '',
    bio: '',
    availableDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    startTime: '08:30',
    endTime: '17:00',
    breakStart: '12:30',
    breakEnd: '13:30'
  };
  const [newDoctorForm, setNewDoctorForm] = useState(emptyDoctorForm);
  const [submittingDoctor, setSubmittingDoctor] = useState(false);
  const [doctorFormError, setDoctorFormError] = useState('');

  const noticeTimer = useRef(null);
  const notify = (text, ms = 5000, tone = 'ok') => {
    clearTimeout(noticeTimer.current);
    setNotification({ tone, text });
    noticeTimer.current = setTimeout(() => setNotification(null), ms);
  };
  const notifyError = (text) => notify(text, 9000, 'bad');

  /** Turn a backend error response into readable text (validation errors list every problem). */
  const apiErrorText = (err, fallback) => {
    const data = err?.response?.data;
    const details = Array.isArray(data?.errors) ? data.errors.map((e) => e.message).filter(Boolean) : [];
    const unique = [...new Set([data?.message, ...details].filter(Boolean))];
    return unique.length ? unique.join(' • ') : (err?.message || fallback);
  };

  // ── APPOINTMENTS (live from appointment-service) ──────────────
  const [dayAppointments, setDayAppointments] = useState([]);
  const [loadingAppointments, setLoadingAppointments] = useState(false);
  const [appointmentsError, setAppointmentsError] = useState('');

  const [treatedAppointments, setTreatedAppointments] = useState([]);
  const [loadingTreated, setLoadingTreated] = useState(false);
  const [treatedError, setTreatedError] = useState('');

  const [openSlotsRaw, setOpenSlotsRaw] = useState([]);
  const [loadingOpenSlots, setLoadingOpenSlots] = useState(false);
  const [openSlotsError, setOpenSlotsError] = useState('');

  const fetchDayAppointments = async (date = filterDate) => {
    setLoadingAppointments(true);
    setAppointmentsError('');
    try {
      const res = await appointmentApi.get('/appointments', { params: { date } });
      setDayAppointments(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch (err) {
      setDayAppointments([]);
      setAppointmentsError(apiErrorText(err, 'Could not load appointments.'));
    } finally {
      setLoadingAppointments(false);
    }
  };

  const fetchTreated = async () => {
    setLoadingTreated(true);
    setTreatedError('');
    try {
      const res = await appointmentApi.get('/appointments', { params: { status: 'completed' } });
      setTreatedAppointments(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch (err) {
      setTreatedAppointments([]);
      setTreatedError(apiErrorText(err, 'Could not load completed visits.'));
    } finally {
      setLoadingTreated(false);
    }
  };

  // Free slots per active doctor for the selected date (slots are generated by the backend)
  const fetchOpenSlots = async (date = filterDate, doctors = doctorsList) => {
    const activeDoctors = doctors.filter((d) => d.active);
    if (activeDoctors.length === 0) {
      setOpenSlotsRaw([]);
      return;
    }
    setLoadingOpenSlots(true);
    setOpenSlotsError('');
    const results = await Promise.allSettled(
      activeDoctors.map((doc) => clinicApi.get(`/${doc.id}/slots`, { params: { date } }))
    );
    const slots = [];
    let failures = 0;
    results.forEach((r, i) => {
      if (r.status === 'fulfilled' && Array.isArray(r.value.data?.data)) {
        r.value.data.data.forEach((slot) => slots.push({ ...slot, doctorId: slot.doctorId || activeDoctors[i].id }));
      } else {
        failures += 1;
      }
    });
    slots.sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
    setOpenSlotsRaw(slots);
    if (failures > 0) {
      setOpenSlotsError(`Could not load slots for ${failures} of ${activeDoctors.length} doctor(s).`);
    }
    setLoadingOpenSlots(false);
  };

  useEffect(() => {
    if (allowed) fetchDayAppointments(filterDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, filterDate]);

  useEffect(() => {
    if (allowed) fetchOpenSlots(filterDate, doctorsList);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, filterDate, doctorsList]);

  // Map backend records into the shape the cards below render
  const doctorById = (id) => doctorsList.find((d) => String(d.id) === String(id));
  const toRow = (apt) => {
    const doc = doctorById(apt.doctorId);
    return {
      id: apt._id,
      slotTime: apt.startTime ? formatClinicRange(apt.startTime, apt.endTime) : '—',
      date: apt.date,
      patientName: apt.patientName || 'Patient',
      forPerson: apt.forPerson || 'Self',
      cardNumber: apt.cardNumber || '—',
      doctorId: apt.doctorId,
      doctorName: doc?.name || 'Doctor',
      specialty: doc?.specialty || '',
      chiefComplaint: apt.reasonForVisit || 'Not provided',
      status: apt.status,
      startedAt: apt.startedAt,
      queueNumber: apt.queueNumber,
      doctorNotes: apt.doctorNotes,
      prescription: apt.prescription,
      followUpDate: apt.followUpDate,
      cancelReason: apt.cancelReason
    };
  };
  const takenSlots = dayAppointments.map(toRow);
  const treatedPatients = treatedAppointments.map(toRow);
  const openSlots = openSlotsRaw.map((slot) => {
    const doc = doctorById(slot.doctorId);
    return {
      id: slot._id,
      doctorId: slot.doctorId,
      doctorName: doc?.name || 'Doctor',
      specialty: doc?.specialty || '',
      time: formatClinicRange(slot.startTime, slot.endTime),
      date: slot.date,
      duration: '40 mins'
    };
  });

  // Filtered Taken Slots
  const filteredTakenSlots = takenSlots.filter((slot) => {
    const q = searchPatient.trim().toLowerCase();
    const matchesDoctor = filterDoctor === 'all' || String(slot.doctorId) === String(filterDoctor);
    const matchesStatus = filterStatus === 'all' || slot.status === filterStatus;
    const matchesSearch =
      q === '' ||
      slot.patientName.toLowerCase().includes(q) ||
      slot.cardNumber.toLowerCase().includes(q) ||
      slot.forPerson.toLowerCase().includes(q);
    return matchesDoctor && matchesStatus && matchesSearch;
  });

  // Cancel an appointment (admin: reason required). The slot becomes bookable again.
  const handleCancelSlot = (slotId) => setCancelTarget(takenSlots.find((s) => s.id === slotId) || null);

  const confirmCancelSlot = async (reason) => {
    try {
      await appointmentApi.patch(`/appointments/${cancelTarget.id}/cancel`, { cancelReason: reason });
    } catch (err) {
      throw new Error(apiErrorText(err, 'Could not cancel the appointment.'));
    }
    notify(`${cancelTarget.patientName}'s appointment is cancelled. The ${cancelTarget.slotTime} slot can be booked again.`);
    fetchDayAppointments();
    fetchOpenSlots();
  };

  // Create a doctor: login account + clinic profile in one request (rolled back by the backend on failure)
  const handleAddDoctorSubmit = async (e) => {
    e.preventDefault();
    setDoctorFormError('');
    const f = newDoctorForm;
    if (f.availableDays.length === 0) {
      setDoctorFormError('Select at least one working day.');
      return;
    }
    if (Boolean(f.breakStart) !== Boolean(f.breakEnd)) {
      setDoctorFormError('Provide both break start and break end, or leave both empty.');
      return;
    }

    const body = {
      name: f.name.trim(),
      email: f.email.trim(),
      phoneNumber: f.phoneNumber.trim(),
      password: f.password,
      gender: f.gender,
      specialization: f.specialization.trim(),
      licenseNumber: f.licenseNumber.trim(),
      availableDays: f.availableDays,
      startTime: f.startTime,
      endTime: f.endTime
    };
    if (f.address.trim()) body.address = f.address.trim();
    if (f.bio.trim()) body.bio = f.bio.trim();
    if (f.yearsOfExperience !== '') body.yearsOfExperience = Number(f.yearsOfExperience);
    if (f.breakStart && f.breakEnd) {
      body.breakStart = f.breakStart;
      body.breakEnd = f.breakEnd;
    }

    setSubmittingDoctor(true);
    try {
      await API.post('/users/admin/doctor', body);
      setShowAddDoctorModal(false);
      setNewDoctorForm(emptyDoctorForm);
      notify(`Dr. ${body.name} created. They can log in with ${body.email} and the password you set.`, 7000);
      fetchDoctors();
    } catch (err) {
      setDoctorFormError(apiErrorText(err, 'Could not create the doctor.'));
    } finally {
      setSubmittingDoctor(false);
    }
  };

  // Toggle Doctor Active Status (Persisted to Database). Deactivating also cancels the doctor's
  // upcoming appointments; if that fails the backend rolls everything back and we show why.
  const setDoctorActive = async (doctor, isActive) => {
    let res;
    try {
      res = await clinicApi.patch(`/admin/toggleDoctorStatus/${doctor.id}`, { isActive });
    } catch (err) {
      throw new Error(apiErrorText(err, 'Could not change the doctor status.'));
    }
    notify(res.data?.message || `${doctor.name} is now ${isActive ? 'active' : 'inactive'}.`, 6000);
    fetchDoctors();
    fetchDayAppointments();
  };

  const handleToggleDoctorStatus = (doctorId) => {
    const doctor = doctorsList.find((d) => d.id === doctorId);
    if (!doctor) return;
    if (doctor.active) setDeactivateTarget(doctor);
    else setDoctorActive(doctor, true).catch((err) => notifyError(err.message));
  };

  if (!allowed) return <Loading full />;

  const pendingLeaves = adminLeaves.filter((l) => l.status === 'pending').length;
  const activeBookings = takenSlots.filter((s) => s.status !== 'cancelled').length;
  const activeDoctors = doctorsList.filter((d) => d.active).length;

  const addDoctorButton = (
    <button type="button" onClick={() => setShowAddDoctorModal(true)} className="btn btn-primary"><Plus size={16} /> Add doctor</button>
  );
  const HEADERS = {
    taken_slots: ['Booked appointments', 'Every booking for the chosen day, across all doctors.', null],
    open_slots: ['Open slots', 'Free times created from each doctor’s schedule. Reception books them for walk-ins and phone calls.', null],
    doctors: ['Doctors', `${doctorsList.length} on staff, ${activeDoctors} active.`, addDoctorButton],
    treated: ['Completed visits', 'Finished consultations with the doctor’s notes and prescriptions.',
      <button key="print" type="button" onClick={() => window.print()} className="btn btn-secondary"><Printer size={16} /> Print</button>]
  };
  const staff = STAFF_ACCOUNTS[activeTab];
  const [pageTitle, pageDescription, pageAction] = staff
    ? [staff.title, staff.description, <button key="add" type="button" onClick={() => setAddingStaff(true)} className="btn btn-primary"><Plus size={16} /> Add {staff.one}</button>]
    : HEADERS[activeTab];

  return (
    <div className="page" suppressHydrationWarning>
      <div className="container stack" suppressHydrationWarning>
        <div>
          <PageHeader title={pageTitle} description={pageDescription}>{pageAction}</PageHeader>
          {notification && <Notice tone={notification.tone}>{notification.text}</Notice>}
        </div>

        {activeTab === 'taken_slots' && (
          <div className="stats num">
            <div className="stat"><span className="stat-label">Booked</span><span className="stat-value">{activeBookings}</span><span className="stat-note">{formatClinicDate(filterDate).replace(/^To/, 'to')}</span></div>
            <button type="button" className="stat" onClick={() => handleTabChange('open_slots')}><span className="stat-label">Open slots</span><span className="stat-value">{openSlots.length}</span><span className="stat-note">still free that day</span></button>
            <button type="button" className="stat" onClick={() => handleTabChange('doctors')}><span className="stat-label">Active doctors</span><span className="stat-value">{activeDoctors}</span><span className="stat-note">of {doctorsList.length} on staff</span></button>
            <button type="button" className="stat" onClick={() => handleTabChange('treated')}><span className="stat-label">Completed visits</span><span className="stat-value">{treatedPatients.length}</span><span className="stat-note">all time</span></button>
            <Link href={LEAVES_PAGE} className="stat"><span className="stat-label">Leave requests</span><span className="stat-value">{pendingLeaves}</span><span className={`stat-note ${pendingLeaves ? 'warn' : ''}`}>{pendingLeaves ? 'waiting for your review' : 'none waiting'}</span></Link>
          </div>
        )}

        {activeTab === 'taken_slots' && (
          <TakenSlotsTab
            appointmentsError={appointmentsError}
            doctorsList={doctorsList}
            fetchDayAppointments={fetchDayAppointments}
            filterDate={filterDate}
            filterDoctor={filterDoctor}
            filterStatus={filterStatus}
            filteredTakenSlots={filteredTakenSlots}
            handleCancelSlot={handleCancelSlot}
            loadingAppointments={loadingAppointments}
            searchPatient={searchPatient}
            setFilterDate={setFilterDate}
            setFilterDoctor={setFilterDoctor}
            setFilterStatus={setFilterStatus}
            setSearchPatient={setSearchPatient}
            setShowPatientDetailModal={setShowPatientDetailModal}
            takenSlots={takenSlots}
          />
        )}
        {activeTab === 'open_slots' && (
          <OpenSlotsTab
            fetchOpenSlots={fetchOpenSlots}
            filterDate={filterDate}
            loadingOpenSlots={loadingOpenSlots}
            openSlots={openSlots}
            openSlotsError={openSlotsError}
            setFilterDate={setFilterDate}
          />
        )}
        {activeTab === 'doctors' && (
          <DoctorsTab
            doctorsList={doctorsList}
            handleTabChange={handleTabChange}
            handleToggleDoctorStatus={handleToggleDoctorStatus}
            loadingDoctors={loadingDoctors}
            setFilterDoctor={setFilterDoctor}
            setShowAddDoctorModal={setShowAddDoctorModal}
            treatedPatients={treatedPatients}
          />
      )}
        {activeTab === 'treated' && (
          <TreatedTab
            fetchTreated={fetchTreated}
            loadingTreated={loadingTreated}
            treatedError={treatedError}
            treatedPatients={treatedPatients}
          />
        )}
        {STAFF_ACCOUNTS[activeTab] && (
          <StaffAccounts key={activeTab} kind={activeTab} adding={addingStaff} setAdding={setAddingStaff} notify={notify} notifyError={notifyError} />
        )}
      </div>
      {/* MODAL 1: ADD NEW DOCTOR (ሐኪም መመዝገቢያ)                          */}
      {showAddDoctorModal && (
        <AddDoctorModal
          WEEK_DAYS={WEEK_DAYS}
          doctorFormError={doctorFormError}
          handleAddDoctorSubmit={handleAddDoctorSubmit}
          newDoctorForm={newDoctorForm}
          setDoctorFormError={setDoctorFormError}
          setNewDoctorForm={setNewDoctorForm}
          setShowAddDoctorModal={setShowAddDoctorModal}
          submittingDoctor={submittingDoctor}
        />
      )}
      {/* MODAL 3: PATIENT FULL DETAILS MODAL                           */}
      {cancelTarget && (
        <ConfirmDialog
          title="Cancel this appointment?" confirmLabel="Cancel appointment" cancelLabel="Keep it"
          reasonLabel="Reason (the patient can see this)" reasonPlaceholder="For example: the doctor is unavailable"
          onConfirm={confirmCancelSlot} onClose={() => setCancelTarget(null)}
        >
          {cancelTarget.patientName} with {cancelTarget.doctorName}, {formatClinicDate(cancelTarget.date)}, {cancelTarget.slotTime}.
        </ConfirmDialog>
      )}

      {deactivateTarget && (
        <ConfirmDialog
          title={`Deactivate ${deactivateTarget.name}?`} confirmLabel="Deactivate doctor"
          onConfirm={() => setDoctorActive(deactivateTarget, false)} onClose={() => setDeactivateTarget(null)}
        >
          All of their upcoming appointments will be cancelled and patients can no longer book them.
        </ConfirmDialog>
      )}

      {showPatientDetailModal && (
        <PatientDetailModal
          setShowPatientDetailModal={setShowPatientDetailModal}
          showPatientDetailModal={showPatientDetailModal}
        />
      )}
    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <Suspense fallback={<Loading full />}>
      <AdminDashboardContent />
    </Suspense>
  );
}


