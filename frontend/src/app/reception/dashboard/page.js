'use client';

import React, { useState, useEffect, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { clinicApi, appointmentApi } from '@/lib/api';
import API from '@/lib/api';
import { useRequireRole } from '@/lib/useRequireRole';
import { clinicToday, formatClinicRange, formatClinicTime, clinicNowHHMM } from '@/lib/time';
import { visitStatus } from '@/lib/visitStatus';
import { useAutoRefresh } from '@/lib/useAutoRefresh';
import { Plus, RefreshCw } from 'lucide-react';
import { Loading, Notice, PageHeader } from '@/components/ui';
import { emptyName, fullName } from '@/components/IdentityFields';
import QueueTab from './_components/QueueTab';
import SlotsTab from './_components/SlotsTab';
import PatientsTab from './_components/PatientsTab';
import WalkinModal from './_components/WalkinModal';
import PatientDetailModal from './_components/PatientDetailModal';
import CancelModal from './_components/CancelModal';

function ReceptionDashboardContent() {
  const { user, mounted } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams?.get('tab');

  // Active Main Tab: 'queue' | 'slots' | 'patients'
  const [activeTab, setActiveTab] = useState(
    tabParam && ['queue', 'slots', 'patients'].includes(tabParam) ? tabParam : 'queue'
  );

  // 1. Sync from Next.js searchParams
  useEffect(() => {
    if (tabParam && ['queue', 'slots', 'patients'].includes(tabParam)) {
      setActiveTab(tabParam);
    } else if (!tabParam) {
      setActiveTab('queue');
    }
  }, [tabParam]);

  // 2. Direct mount, popstate and custom tab-change event sync
  useEffect(() => {
    const syncFromUrl = () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const t = params.get('tab');
        if (t && ['queue', 'slots', 'patients'].includes(t)) {
          setActiveTab(t);
        } else if (!t) {
          setActiveTab('queue');
        }
      } catch (err) {}
    };

    const handleTabEvent = (e) => {
      const t = e.detail?.tab;
      if (t && ['queue', 'slots', 'patients'].includes(t)) {
        setActiveTab(t);
      } else if (!t) {
        setActiveTab('queue');
      }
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
    router.replace(`/reception/dashboard?tab=${tabKey}`, { scroll: false });
    window.dispatchEvent(
      new CustomEvent('app:tab-change', {
        detail: { path: '/reception/dashboard', tab: tabKey }
      })
    );
  };

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'expected' | 'checked_in' | 'in_consultation' | 'completed' | 'cancelled'
  const [selectedDoctorFilter, setSelectedDoctorFilter] = useState('all');
  const [notification, setNotification] = useState('');

  // Modals
  const [showPatientDetailModal, setShowPatientDetailModal] = useState(null);
  const [showWalkinModal, setShowWalkinModal] = useState(false);
  const [selectedSlotForBooking, setSelectedSlotForBooking] = useState(null);
  const [showCancelModal, setShowCancelModal] = useState(null);
  const [cancelReason, setCancelReason] = useState('');

  // Walk-in booking: find (or register) the patient first, then book a real appointment
  const emptyNewPatient = { ...emptyName, healthDataConsent: false, phoneNumber: '', gender: 'female', email: '', address: '' };
  const [walkinStep, setWalkinStep] = useState('find'); // 'find' | 'register'
  const [patientSearch, setPatientSearch] = useState('');
  const [patientResults, setPatientResults] = useState([]);
  const [patientSearchDone, setPatientSearchDone] = useState(false);
  const [searchingPatients, setSearchingPatients] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [newPatient, setNewPatient] = useState(emptyNewPatient);
  const [existingMatch, setExistingMatch] = useState(null);
  const [walkinReason, setWalkinReason] = useState('');
  const [walkinError, setWalkinError] = useState('');
  const [walkinSubmitting, setWalkinSubmitting] = useState(false);

  // Patient registry lookup tab
  const [registrySearch, setRegistrySearch] = useState('');
  const [registryResults, setRegistryResults] = useState([]);
  const [registrySearched, setRegistrySearched] = useState(false);
  const [registryLoading, setRegistryLoading] = useState(false);
  const [registryError, setRegistryError] = useState('');

  // Clinic Status State (null = unknown / could not be loaded)
  const [clinicStatus, setClinicStatus] = useState(null);
  const [loadingStatus, setLoadingStatus] = useState(false);

  // Doctors State
  const [doctors, setDoctors] = useState([]);
  const [loadingDoctors, setLoadingDoctors] = useState(false);
  const [rosterError, setRosterError] = useState('');
  const [selectedDoctorForSlots, setSelectedDoctorForSlots] = useState(null);

  // Today's queue (real appointments only)
  const [queue, setQueue] = useState([]);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [queueError, setQueueError] = useState('');

  const latestQueueRequest = useRef(0); // a slow, older answer must not replace a newer one
  const [checkingInId, setCheckingInId] = useState(null);

  // Today's open slots (real slots only)
  const [availableSlots, setAvailableSlots] = useState([]);
  const [slotsError, setSlotsError] = useState('');

  // Error banner (separate from the success notification)
  const [errorNotification, setErrorNotification] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [cancelSubmitting, setCancelSubmitting] = useState(false);

  // Auth Guard: Only Receptionist and Admin roles
  const { allowed } = useRequireRole(['receptionist', 'admin']);

  const errorMessage = (err, fallback) => err?.response?.data?.message || fallback;

  const showNotice = (text) => {
    setErrorNotification('');
    setNotification(text);
    setTimeout(() => setNotification(''), 5000);
  };

  const showError = (text) => {
    setNotification('');
    setErrorNotification(text);
    setTimeout(() => setErrorNotification(''), 7000);
  };

  // Fetch Clinic Status (no invented "open" status on failure)
  const fetchClinicOverview = async () => {
    setLoadingStatus(true);
    try {
      const res = await clinicApi.get('/status');
      if (res.data?.success) {
        setClinicStatus({ isOpen: Boolean(res.data.isOpen), message: res.data.message || '' });
      } else {
        setClinicStatus(null);
      }
    } catch (e) {
      setClinicStatus(null);
    } finally {
      setLoadingStatus(false);
    }
  };

  // Live Queue Fetcher: today's appointments (Addis Ababa date)
  // (a background refresh keeps the list on screen if it fails)
  const fetchLiveQueue = async (currentDoctors = doctors, { background = false } = {}) => {
    const requestId = ++latestQueueRequest.current;
    if (!background) {
      setLoadingQueue(true);
      setQueueError('');
    }
    try {
      const res = await appointmentApi.get('/appointments', { params: { date: clinicToday() } });
      if (requestId !== latestQueueRequest.current) return;
      const list = Array.isArray(res.data?.data) ? res.data.data : [];
      const docList = currentDoctors && currentDoctors.length > 0 ? currentDoctors : doctors;
      const mapped = list.map(apt => {
        const matchedDoc = docList.find(d => d.id === apt.doctorId);
        return {
          id: apt._id,
          patientId: apt.patientId,
          slotId: apt.slotId,
          startTime: apt.startTime || '',
          slotTime: apt.startTime ? formatClinicRange(apt.startTime, apt.endTime) : '—',
          date: apt.date,
          patientName: apt.patientName || 'Name not recorded',
          forPerson: apt.forPerson || '',
          cardNumber: apt.cardNumber || '',
          doctorId: apt.doctorId,
          doctorName: matchedDoc?.name || `Doctor …${String(apt.doctorId || '').slice(-4)}`,
          specialty: matchedDoc?.specialty || '',
          reasonForVisit: apt.reasonForVisit || '',
          status: visitStatus(apt),
          checkedInAt: apt.checkedInAt ? formatClinicTime(clinicNowHHMM(new Date(apt.checkedInAt))) : '',
          queueNumber: apt.queueNumber ?? null,
          cancelReason: apt.cancelReason || ''
        };
      });
      mapped.sort((a, b) => (a.startTime < b.startTime ? -1 : a.startTime > b.startTime ? 1 : 0));
      setQueue(mapped);
      setQueueError('');
    } catch (err) {
      if (!background) setQueueError(errorMessage(err, 'Could not load today\'s appointments. Please refresh.'));
    } finally {
      if (!background) setLoadingQueue(false);
    }
  };
  useAutoRefresh(() => fetchLiveQueue(doctors, { background: true }), allowed);

  // Today's available slots for the given (active) doctors
  const fetchSlots = async (docList = doctors) => {
    setSlotsError('');
    const today = clinicToday();
    const activeDocs = docList.filter(d => d.active);
    const results = await Promise.allSettled(
      activeDocs.map(doc => clinicApi.get(`/${doc.id}/slots`, { params: { date: today } }))
    );
    const liveSlots = [];
    let failures = 0;
    results.forEach((result, idx) => {
      if (result.status !== 'fulfilled') {
        failures += 1;
        return;
      }
      const slots = Array.isArray(result.value?.data?.data) ? result.value.data.data : [];
      const doc = activeDocs[idx];
      slots.filter(s => s.status === 'available').forEach(s => {
        liveSlots.push({
          id: s._id,
          time: formatClinicRange(s.startTime, s.endTime),
          startTime: s.startTime,
          endTime: s.endTime,
          doctorId: doc.id,
          doctorName: doc.name,
          specialty: doc.specialty
        });
      });
    });
    liveSlots.sort((a, b) => (a.startTime < b.startTime ? -1 : a.startTime > b.startTime ? 1 : 0));
    setAvailableSlots(liveSlots);
    if (failures > 0) {
      setSlotsError(`Could not load slots for ${failures} doctor(s). The list below may be incomplete.`);
    }
  };

  const fetchDoctorRoster = async () => {
    setLoadingDoctors(true);
    setRosterError('');
    try {
      const res = await clinicApi.get('/getAllDoctors?all=true');
      const list = Array.isArray(res.data?.data) ? res.data.data : [];
      const mapped = list.map((doc) => {
        const account = doc.accountDetails && typeof doc.accountDetails === 'object' ? doc.accountDetails : {};
        const rawName = account.fullName || account.name || doc.name || 'Unnamed doctor';
        return {
          id: doc._id || doc.id,
          name: rawName.startsWith('Dr.') ? rawName : `Dr. ${rawName}`,
          specialty: doc.specialization || '',
          phone: account.phoneNumber || '',
          shift: doc.startTime ? formatClinicRange(doc.startTime, doc.endTime) : '',
          active: doc.isActive !== false
        };
      });
      setDoctors(mapped);
      if (mapped.length > 0 && !selectedDoctorForSlots) {
        setSelectedDoctorForSlots(mapped[0].id);
      }
      fetchLiveQueue(mapped);
      await fetchSlots(mapped);
    } catch (e) {
      setRosterError(errorMessage(e, 'Could not load the doctor roster. Please refresh.'));
      setDoctors([]);
      setAvailableSlots([]);
      fetchLiveQueue([]);
    } finally {
      setLoadingDoctors(false);
    }
  };

  useEffect(() => {
    if (allowed) {
      fetchClinicOverview();
      fetchDoctorRoster();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed]);

  // Mark patient as arrived: saved on the server, so the doctor sees it too
  const handleCheckInPatient = async (aptId) => {
    setCheckingInId(aptId);
    try {
      await appointmentApi.patch(`/appointments/${aptId}/check-in`);
      showNotice('Patient marked as arrived.');
    } catch (err) {
      showError(errorMessage(err, 'Could not check the patient in. Try again.'));
    }
    await fetchLiveQueue(doctors, { background: true });
    setCheckingInId(null);
  };

  // Submit Cancellation: only show "cancelled" after the backend confirms it
  const handleCancelAppointment = async () => {
    if (!showCancelModal) return;
    setCancelSubmitting(true);
    setCancelError('');
    try {
      await appointmentApi.patch(`/appointments/${showCancelModal.id}/cancel`, {
        cancelReason: cancelReason.trim() || 'Front desk cancelled on patient request'
      });
      const name = showCancelModal.patientName;
      setShowCancelModal(null);
      setCancelReason('');
      showNotice(`Appointment for ${name} cancelled and the slot released.`);
      fetchLiveQueue();
      fetchSlots();
    } catch (err) {
      setCancelError(errorMessage(err, 'Could not cancel the appointment. Nothing was changed.'));
    } finally {
      setCancelSubmitting(false);
    }
  };

  const closeCancelModal = () => {
    setShowCancelModal(null);
    setCancelReason('');
    setCancelError('');
  };

  // ── Walk-in flow ────────────────────────────────────────────────
  const openWalkinModal = (slot) => {
    setSelectedSlotForBooking(slot);
    setWalkinStep('find');
    setPatientSearch('');
    setPatientResults([]);
    setPatientSearchDone(false);
    setSelectedPatient(null);
    setNewPatient(emptyNewPatient);
    setExistingMatch(null);
    setWalkinReason('');
    setWalkinError('');
    setShowWalkinModal(true);
  };

  const closeWalkinModal = () => {
    setShowWalkinModal(false);
    setSelectedSlotForBooking(null);
  };

  const handlePatientSearch = async (e) => {
    if (e) e.preventDefault();
    const term = patientSearch.trim();
    setWalkinError('');
    if (term.length < 2) {
      setWalkinError('Type at least 2 characters (name, phone or email) to search.');
      return;
    }
    setSearchingPatients(true);
    try {
      const res = await API.get('/users/staff/patients', { params: { search: term } });
      setPatientResults(Array.isArray(res.data?.data) ? res.data.data : []);
      setPatientSearchDone(true);
    } catch (err) {
      setWalkinError(errorMessage(err, 'Patient search failed. Please try again.'));
    } finally {
      setSearchingPatients(false);
    }
  };

  const handleRegisterPatient = async (e) => {
    e.preventDefault();
    setWalkinError('');
    setExistingMatch(null);
    const payload = {
      name: fullName(newPatient),
      firstName: newPatient.firstName.trim(),
      fatherName: newPatient.fatherName.trim(),
      grandfatherName: newPatient.grandfatherName.trim(),
      healthDataConsent: newPatient.healthDataConsent,
      phoneNumber: newPatient.phoneNumber.trim(),
      gender: newPatient.gender,
      ...(newPatient.email.trim() ? { email: newPatient.email.trim() } : {}),
      ...(newPatient.address.trim() ? { address: newPatient.address.trim() } : {})
    };
    setWalkinSubmitting(true);
    try {
      const res = await API.post('/users/staff/patients', payload);
      setSelectedPatient(res.data?.data || null);
      setWalkinStep('find');
    } catch (err) {
      if (err.response?.status === 409 && err.response?.data?.data) {
        setExistingMatch(err.response.data.data);
      }
      setWalkinError(errorMessage(err, 'Could not register the patient. Please check the details.'));
    } finally {
      setWalkinSubmitting(false);
    }
  };

  // Book the walk-in: real appointment only. Nothing is added locally on failure.
  const handleWalkinBookingSubmit = async (e) => {
    e.preventDefault();
    if (!selectedSlotForBooking || !selectedPatient) return;
    setWalkinError('');
    setWalkinSubmitting(true);
    try {
      const res = await appointmentApi.post('/appointments', {
        patientId: selectedPatient._id,
        doctorId: selectedSlotForBooking.doctorId,
        slotId: selectedSlotForBooking.id,
        date: clinicToday(),
        reasonForVisit: walkinReason.trim() || 'Walk-in consultation'
      });
      const created = res.data?.data || {};
      closeWalkinModal();
      showNotice(
        `${selectedPatient.name} booked with ${selectedSlotForBooking.doctorName} at ${formatClinicTime(created.startTime || selectedSlotForBooking.startTime)}` +
        (created.queueNumber ? ` (Queue #${created.queueNumber})` : '') +
        (created.cardNumber ? ` — card ${created.cardNumber}` : '') + '.'
      );
      fetchLiveQueue();
      fetchSlots();
    } catch (err) {
      setWalkinError(errorMessage(err, 'Booking failed. Nothing was saved.'));
      if (err.response?.status === 409) {
        fetchSlots(); // the slot was probably just taken: refresh the list
      }
    } finally {
      setWalkinSubmitting(false);
    }
  };

  // Registry lookup (real patient records)
  const handleRegistrySearch = async (e) => {
    e.preventDefault();
    const term = registrySearch.trim();
    setRegistryError('');
    if (term.length < 2) {
      setRegistryError('Type at least 2 characters (name, phone or email) to search.');
      return;
    }
    setRegistryLoading(true);
    try {
      const res = await API.get('/users/staff/patients', { params: { search: term } });
      setRegistryResults(Array.isArray(res.data?.data) ? res.data.data : []);
      setRegistrySearched(true);
    } catch (err) {
      setRegistryError(errorMessage(err, 'Patient search failed. Please try again.'));
    } finally {
      setRegistryLoading(false);
    }
  };

  // Filter queue
  const filteredQueue = queue.filter(item => {
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery = !q ||
      item.patientName.toLowerCase().includes(q) ||
      item.cardNumber.toLowerCase().includes(q) ||
      item.doctorName.toLowerCase().includes(q) ||
      item.forPerson.toLowerCase().includes(q);

    const matchesStatus = statusFilter === 'all' || item.status === statusFilter;
    const matchesDoctor = selectedDoctorFilter === 'all' || item.doctorId === selectedDoctorFilter;

    return matchesQuery && matchesStatus && matchesDoctor;
  });

  if (!mounted || !allowed) {
    return <Loading full />;
  }

  const count = (status) => queue.filter((q) => q.status === status).length;
  const HEADERS = {
    queue: ["Today's queue", 'Check patients in as they arrive.'],
    slots: ['Doctor availability', 'Choose a free time to book a walk-in or a phone call.'],
    patients: ['Patients', 'Find a registered patient by name, phone number or email.']
  };
  const [pageTitle, pageDescription] = HEADERS[activeTab] || HEADERS.queue;

  return (
    <div className="page">
      <div className="container stack">
        <div>
          <PageHeader title={pageTitle} description={pageDescription}>
            {activeTab === 'slots' && (
              <button type="button" onClick={fetchDoctorRoster} disabled={loadingDoctors} className="btn btn-secondary">
                <RefreshCw size={15} className={loadingDoctors ? 'spin-icon' : ''} /> Refresh
              </button>
            )}
            <button
              type="button" className="btn btn-primary"
              onClick={() => (availableSlots.length > 0 ? openWalkinModal(availableSlots[0]) : handleTabChange('slots'))}
            >
              <Plus size={16} /> Book walk-in
            </button>
          </PageHeader>
          {notification && <Notice tone="ok">{notification}</Notice>}
          {errorNotification && <Notice tone="bad">{errorNotification}</Notice>}
          {clinicStatus && !clinicStatus.isOpen && <Notice tone="warn" style={{ marginTop: '10px' }}>{clinicStatus.message || 'The clinic is closed right now.'}</Notice>}
        </div>

        {activeTab === 'queue' && (
          <div className="stats num">
            <div className="stat"><span className="stat-label">Expected</span><span className="stat-value">{count('expected')}</span><span className="stat-note">not arrived yet</span></div>
            <div className="stat"><span className="stat-label">Arrived</span><span className="stat-value">{count('checked_in')}</span><span className="stat-note">in the waiting area</span></div>
            <div className="stat"><span className="stat-label">In consultation</span><span className="stat-value">{count('in_consultation')}</span><span className="stat-note">with a doctor</span></div>
            <div className="stat"><span className="stat-label">Completed</span><span className="stat-value">{count('completed')}</span><span className="stat-note">seen by a doctor</span></div>
            <button type="button" className="stat" onClick={() => handleTabChange('slots')}><span className="stat-label">Free slots</span><span className="stat-value">{availableSlots.length}</span><span className="stat-note">left today</span></button>
          </div>
        )}

        {activeTab === 'queue' && (
          <QueueTab
            doctors={doctors}
            fetchLiveQueue={fetchLiveQueue}
            filteredQueue={filteredQueue}
            checkingInId={checkingInId}
            handleCheckInPatient={handleCheckInPatient}
            loadingQueue={loadingQueue}
            queue={queue}
            queueError={queueError}
            searchQuery={searchQuery}
            selectedDoctorFilter={selectedDoctorFilter}
            setCancelError={setCancelError}
            setSearchQuery={setSearchQuery}
            setSelectedDoctorFilter={setSelectedDoctorFilter}
            setShowCancelModal={setShowCancelModal}
            setShowPatientDetailModal={setShowPatientDetailModal}
            setStatusFilter={setStatusFilter}
            statusFilter={statusFilter}
          />
        )}
        {activeTab === 'slots' && (
          <SlotsTab
            availableSlots={availableSlots}
            doctors={doctors}
            loadingDoctors={loadingDoctors}
            openWalkinModal={openWalkinModal}
            rosterError={rosterError}
            slotsError={slotsError}
          />
        )}
        {activeTab === 'patients' && (
          <PatientsTab
            queue={queue}
            handleRegistrySearch={handleRegistrySearch}
            loadingQueue={loadingQueue}
            queueError={queueError}
            registryError={registryError}
            registryLoading={registryLoading}
            registryResults={registryResults}
            registrySearch={registrySearch}
            registrySearched={registrySearched}
            setRegistrySearch={setRegistrySearch}
            setShowPatientDetailModal={setShowPatientDetailModal}
          />
        )}

      </div>
      {showWalkinModal && selectedSlotForBooking && (
        <WalkinModal
          closeWalkinModal={closeWalkinModal}
          existingMatch={existingMatch}
          handlePatientSearch={handlePatientSearch}
          handleRegisterPatient={handleRegisterPatient}
          handleWalkinBookingSubmit={handleWalkinBookingSubmit}
          newPatient={newPatient}
          patientResults={patientResults}
          patientSearch={patientSearch}
          patientSearchDone={patientSearchDone}
          searchingPatients={searchingPatients}
          selectedPatient={selectedPatient}
          selectedSlotForBooking={selectedSlotForBooking}
          setExistingMatch={setExistingMatch}
          setNewPatient={setNewPatient}
          setPatientSearch={setPatientSearch}
          setSelectedPatient={setSelectedPatient}
          setWalkinError={setWalkinError}
          setWalkinReason={setWalkinReason}
          setWalkinStep={setWalkinStep}
          walkinError={walkinError}
          walkinReason={walkinReason}
          walkinStep={walkinStep}
          walkinSubmitting={walkinSubmitting}
        />
      )}
      {showPatientDetailModal && (
        <PatientDetailModal
          setShowPatientDetailModal={setShowPatientDetailModal}
          showPatientDetailModal={showPatientDetailModal}
        />
      )}
      {showCancelModal && (
        <CancelModal
          cancelError={cancelError}
          cancelReason={cancelReason}
          cancelSubmitting={cancelSubmitting}
          closeCancelModal={closeCancelModal}
          handleCancelAppointment={handleCancelAppointment}
          setCancelReason={setCancelReason}
          showCancelModal={showCancelModal}
        />
      )}

    </div>
  );
}

export default function ReceptionDashboardPage() {
  return (
    <Suspense fallback={<Loading full />}>
      <ReceptionDashboardContent />
    </Suspense>
  );
}

