'use client';

import React, { useState, useEffect, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useClinic } from '@/context/ClinicContext';
import { clinicApi } from '@/lib/api';
import { CalendarPlus, Download, Pencil, RefreshCw } from 'lucide-react';
import { Loading, Notice, PageHeader } from '@/components/ui';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import LeavesTab from './_components/LeavesTab';
import HolidaysTab from './_components/HolidaysTab';
import ProfileTab from './_components/ProfileTab';
import ProfileEditForm from './_components/ProfileEditForm';
import MaintenanceTab from './_components/MaintenanceTab';
import ReviewLeaveModal from './_components/ReviewLeaveModal';
import AddHolidayModal from './_components/AddHolidayModal';

// Missing details stay empty: showing a made-up phone number or address would mislead patients.
const toProfile = (p) => ({
  _id: p._id || '',
  name: p.name || '',
  description: p.description || '',
  phoneNumber: p.phoneNumber || '',
  email: p.email || '',
  website: p.website || '',
  location: {
    city: p.location?.city || '',
    subCity: p.location?.subCity || '',
    woreda: p.location?.woreda || '',
    fullAddress: p.location?.fullAddress || '',
    coordinates: {
      latitude: p.location?.coordinates?.latitude ?? '',
      longitude: p.location?.coordinates?.longitude ?? ''
    }
  },
  workingHours: {
    // The backend also keeps separate weekend flags; the form edits one list of days.
    openDays: [...new Set([
      ...(p.workingHours?.openDays || []),
      ...(p.workingHours?.isOpenSaturday ? ['Saturday'] : []),
      ...(p.workingHours?.isOpenSunday ? ['Sunday'] : [])
    ])],
    openTime: p.workingHours?.openTime || '',
    closeTime: p.workingHours?.closeTime || ''
  },
  services: p.services || [],
  media: { logo: p.media?.logo || '', coverImage: p.media?.coverImage || '' },
  updatedAt: p.updatedAt || null
});

const TABS = {
  profile: ['Clinic profile', 'The name, contact details and opening hours patients see.'],
  leaves: ['Doctor leave', 'Approving a request removes the doctor\u2019s open slots for those dates.'],
  holidays: ['Holidays and closures', 'No appointments can be booked on dates marked as closed.'],
  maintenance: ['Slot maintenance', 'How bookable slots are created, and a manual clean-up.']
};

function AdminClinicManagementContent() {
  const { user, mounted } = useAuth();
  const { refreshClinic } = useClinic();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams?.get('tab');

  // Navigation tab: 'profile' | 'leaves' | 'holidays' | 'maintenance'
  const [activeTab, setActiveTab] = useState(
    tabParam && ['profile', 'leaves', 'holidays', 'maintenance'].includes(tabParam)
      ? tabParam
      : 'profile'
  );

  // Sync state if URL query changes
  useEffect(() => {
    if (tabParam && ['profile', 'leaves', 'holidays', 'maintenance'].includes(tabParam)) {
      setActiveTab(tabParam);
    } else if (!tabParam) {
      setActiveTab('profile');
    }
  }, [tabParam]);

  useEffect(() => {
    const syncFromUrl = () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const t = params.get('tab');
        if (t && ['profile', 'leaves', 'holidays', 'maintenance'].includes(t)) {
          setActiveTab(t);
        } else if (!t) {
          setActiveTab('profile');
        }
      } catch (err) {}
    };

    const handleTabEvent = (e) => {
      const t = e.detail?.tab;
      if (t && ['profile', 'leaves', 'holidays', 'maintenance'].includes(t)) {
        setActiveTab(t);
      } else if (!t) {
        setActiveTab('profile');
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
    router.replace(`/admin/clinic?tab=${tabKey}`, { scroll: false });
    window.dispatchEvent(
      new CustomEvent('app:tab-change', {
        detail: { path: '/admin/clinic', tab: tabKey }
      })
    );
  };

  // Loading states
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notification, setNotification] = useState('');
  const [errorNotice, setErrorNotice] = useState('');
  const [dialogError, setDialogError] = useState(''); // shown inside the open dialog or form
  const [holidayAction, setHolidayAction] = useState(null); // { type: 'delete', id, name } | { type: 'import' }

  // 1. Doctor Leaves State
  const [leaves, setLeaves] = useState([]);
  const [leaveFilter, setLeaveFilter] = useState('pending'); // 'all' | 'pending' | 'approved' | 'rejected'
  const [leaveSearch, setLeaveSearch] = useState('');
  const [reviewModal, setReviewModal] = useState(null); // { doctorId, leaveId, status, doctorDetails, leaveDetails }
  const [adminNotes, setAdminNotes] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // 2. Holidays & Closures State
  const [holidays, setHolidays] = useState([]);
  const [showAddHolidayModal, setShowAddHolidayModal] = useState(false);
  const [newHolidayName, setNewHolidayName] = useState('');
  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newHolidayIsClosed, setNewHolidayIsClosed] = useState(true);
  const [newHolidayDesc, setNewHolidayDesc] = useState('');
  const [submittingHoliday, setSubmittingHoliday] = useState(false);

  // 3. Clinic Profile & Working Hours State
  const [clinicProfile, setClinicProfile] = useState(() => toProfile({}));
  const [savingProfile, setSavingProfile] = useState(false);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editClinicForm, setEditClinicForm] = useState(null);
  const [newServiceInput, setNewServiceInput] = useState('');
  const [doctorNames, setDoctorNames] = useState({}); // doctorId -> full name (leave requests only carry the id)

  // Local Device File Upload States for Clinic Media Assets
  const [logoFile, setLogoFile] = useState(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState('');
  const [coverFile, setCoverFile] = useState(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState('');
  const [showManualUrl, setShowManualUrl] = useState(false);

  const logoInputRef = useRef(null);
  const coverInputRef = useRef(null);

  // 4. Runtime Status & Maintenance
  const [runtimeStatus, setRuntimeStatus] = useState(null);
  const [cleaningSlots, setCleaningSlots] = useState(false);
  const [cleanupResult, setCleanupResult] = useState(null);

  // Initial Data Fetch
  const loadAllData = async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorNotice('');

    try {
      // Parallel fetch of clinic profile, status, holidays, leaves, and doctors roster
      const [statusRes, profileRes, holidaysRes, leavesRes, doctorsRes] = await Promise.allSettled([
        clinicApi.get('/status'),
        clinicApi.get('/'),
        clinicApi.get('/holidays'),
        clinicApi.get('/admin/doctor-leaves'),
        clinicApi.get('/getAllDoctors?all=true')
      ]);

      if (statusRes.status === 'fulfilled' && statusRes.value.data?.success) {
        setRuntimeStatus(statusRes.value.data);
      }
      if (profileRes.status === 'fulfilled' && profileRes.value.data?.data) {
        const loadedProfile = toProfile(profileRes.value.data.data);
        setClinicProfile(loadedProfile);
        setEditClinicForm(JSON.parse(JSON.stringify(loadedProfile)));
      }
      if (holidaysRes.status === 'fulfilled' && holidaysRes.value.data?.success) {
        setHolidays(holidaysRes.value.data.data || []);
      }
      if (leavesRes.status === 'fulfilled' && leavesRes.value.data?.success) {
        setLeaves(leavesRes.value.data.data || []);
      }
      if (doctorsRes.status === 'fulfilled' && doctorsRes.value.data?.success) {
        setDoctorNames(Object.fromEntries((doctorsRes.value.data.data || []).map((d) => [String(d._id), d.accountDetails?.fullName || ''])));
      }
      const failed = [profileRes, holidaysRes, leavesRes].some((r) => r.status === 'rejected');
      if (failed) setErrorNotice('Some clinic records could not be loaded. Check the connection and refresh.');
    } catch (err) {
      console.error('Error loading clinic admin data:', err);
      setErrorNotice('Clinic records could not be loaded. Check the connection and refresh.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (mounted) {
      loadAllData();
    }
  }, [mounted]);

  // Auth Guard: Admin only
  useEffect(() => {
    if (mounted && user && user.role !== 'admin') {
      if (user.role === 'receptionist') {
        router.push('/reception/dashboard');
      } else {
        router.push('/dashboard');
      }
    }
  }, [mounted, user, router]);


  // ── 1. LEAVE APPROVAL / REJECTION HANDLER ────────────────────────
  const handleReviewLeaveSubmit = async (e) => {
    e.preventDefault();
    if (!reviewModal) return;
    const { doctorId, leaveId, status } = reviewModal;
    setSubmittingReview(true);
    setDialogError('');

    try {
      const res = await clinicApi.patch(`/admin/doctor-leaves/${doctorId}/${leaveId}`, {
        status,
        adminNotes: adminNotes.trim() || (status === 'approved' ? 'Approved by administration' : status === 'terminated' ? 'Terminated early by administration' : 'Rejected by administration')
      });

      if (res.data?.success) {
        const removed = res.data.data?.unbookedSlotsRemoved || 0;
        const notice = res.data.data?.bookedAppointmentsNotice || '';
        const regCount = res.data.data?.regeneratedDatesCount || 0;
        const msg = status === 'approved'
          ? `Leave approved. ${removed} open slot${removed === 1 ? '' : 's'} removed. ${notice}`
          : status === 'terminated'
          ? `Leave ended early. Slots were created again for ${regCount} day${regCount === 1 ? '' : 's'}.`
          : 'Leave request rejected.';
        setNotification(msg);
        setReviewModal(null);
        setAdminNotes('');
        loadAllData(true);
        setTimeout(() => setNotification(''), 7000);
      }
    } catch (err) {
      setDialogError(err.response?.data?.message || 'The decision could not be saved.');
    } finally {
      setSubmittingReview(false);
    }
  };

  // ── 2. HOLIDAY MANAGEMENT HANDLERS ──────────────────────────────
  const handleCreateHoliday = async (e) => {
    e.preventDefault();
    setDialogError('');
    setSubmittingHoliday(true);
    try {
      const res = await clinicApi.post('/holidays', {
        name: newHolidayName.trim(),
        date: newHolidayDate,
        isClosed: newHolidayIsClosed,
        description: newHolidayDesc.trim()
      });
      if (res.data?.success) {
        const booked = res.data.cleanupSummary?.existingBookedAppointmentsNotice || '';
        setNotification(`${newHolidayName.trim()} added for ${newHolidayDate}.${booked.includes('Warning') ? ` ${booked.replace(/^\W*Warning:\s*/, '')}` : ''}`);
        setShowAddHolidayModal(false);
        setNewHolidayName('');
        setNewHolidayDate('');
        setNewHolidayDesc('');
        loadAllData(true);
        setTimeout(() => setNotification(''), 5000);
      }
    } catch (err) {
      setDialogError(err.response?.data?.message || 'The date could not be added.');
    } finally {
      setSubmittingHoliday(false);
    }
  };

  // Both run from a confirmation dialog, which shows the thrown message
  const handleDeleteHoliday = async ({ id, name }) => {
    try {
      await clinicApi.delete(`/holidays/${id}`);
    } catch (err) {
      throw new Error(err.response?.data?.message || 'The date could not be removed.');
    }
    setNotification(`${name} removed.`);
    loadAllData(true);
    setTimeout(() => setNotification(''), 5000);
  };

  const handleImportHolidays = async () => {
    let added = 0;
    try {
      const res = await clinicApi.post('/holidays/seed-ethiopian');
      added = res.data?.seededCount ?? 0;
    } catch (err) {
      throw new Error(err.response?.data?.message || 'The holidays could not be added.');
    }
    setNotification(added ? `${added} public holiday${added === 1 ? '' : 's'} added.` : 'All of these holidays were already on the calendar.');
    loadAllData(true);
    setTimeout(() => setNotification(''), 6000);
  };

  // ── 3. CLINIC PROFILE EDIT & UPDATE HANDLERS ─────────────────────
  const handleStartEditing = () => {
    setEditClinicForm(JSON.parse(JSON.stringify(clinicProfile)));
    if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    setLogoFile(null);
    setLogoPreviewUrl('');
    setCoverFile(null);
    setCoverPreviewUrl('');
    setShowManualUrl(false);
    setDialogError('');
    setIsEditingProfile(true);
  };

  const handleCancelEditing = () => {
    setEditClinicForm(JSON.parse(JSON.stringify(clinicProfile)));
    if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    setLogoFile(null);
    setLogoPreviewUrl('');
    setCoverFile(null);
    setCoverPreviewUrl('');
    setShowManualUrl(false);
    setDialogError('');
    setIsEditingProfile(false);
  };

  // Local File Upload Handlers (Logo & Cover Banner)
  const handleLogoFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setDialogError('Choose an image file (PNG, JPG or WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setDialogError('The logo image must be smaller than 5 MB.');
      return;
    }
    if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    setLogoFile(file);
    setLogoPreviewUrl(URL.createObjectURL(file));
  };

  const handleRemoveSelectedLogo = () => {
    if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    setLogoFile(null);
    setLogoPreviewUrl('');
    if (logoInputRef.current) logoInputRef.current.value = '';
  };

  const handleCoverFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setDialogError('Choose an image file (PNG, JPG or WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setDialogError('The cover image must be smaller than 5 MB.');
      return;
    }
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    setCoverFile(file);
    setCoverPreviewUrl(URL.createObjectURL(file));
  };

  const handleRemoveSelectedCover = () => {
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    setCoverFile(null);
    setCoverPreviewUrl('');
    if (coverInputRef.current) coverInputRef.current.value = '';
  };

  const handleAddService = (e) => {
    if (e) e.preventDefault();
    const trimmed = newServiceInput.trim();
    if (!trimmed || !editClinicForm) return;
    if (!editClinicForm.services?.includes(trimmed)) {
      setEditClinicForm({
        ...editClinicForm,
        services: [...(editClinicForm.services || []), trimmed]
      });
    }
    setNewServiceInput('');
  };

  const handleRemoveService = (serviceToRemove) => {
    if (!editClinicForm) return;
    setEditClinicForm({
      ...editClinicForm,
      services: (editClinicForm.services || []).filter((s) => s !== serviceToRemove)
    });
  };

  const handleToggleDay = (day) => {
    if (!editClinicForm) return;
    const current = editClinicForm.workingHours?.openDays || [];
    const exists = current.includes(day);
    const updated = exists ? current.filter((d) => d !== day) : [...current, day];
    setEditClinicForm({
      ...editClinicForm,
      workingHours: {
        ...editClinicForm.workingHours,
        openDays: updated
      }
    });
  };

  const handleSaveClinicProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    setDialogError('');
    const target = editClinicForm || clinicProfile;
    try {
      const formData = new FormData();
      formData.append('name', target.name || '');
      if (target.description !== undefined) formData.append('description', target.description);
      formData.append('phoneNumber', target.phoneNumber || '');
      if (target.email !== undefined) formData.append('email', target.email);
      if (target.website !== undefined) formData.append('website', target.website);
      if (target.location?.city) formData.append('city', target.location.city);
      if (target.location?.subCity !== undefined) formData.append('subCity', target.location.subCity);
      if (target.location?.woreda !== undefined) formData.append('woreda', target.location.woreda);
      if (target.location?.fullAddress !== undefined) formData.append('fullAddress', target.location.fullAddress);
      
      if (target.location?.coordinates?.latitude !== undefined && target.location?.coordinates?.latitude !== '') {
        formData.append('latitude', target.location.coordinates.latitude);
      }
      if (target.location?.coordinates?.longitude !== undefined && target.location?.coordinates?.longitude !== '') {
        formData.append('longitude', target.location.coordinates.longitude);
      }

      if (target.workingHours?.openTime) formData.append('openTime', target.workingHours.openTime);
      if (target.workingHours?.closeTime) formData.append('closeTime', target.workingHours.closeTime);
      formData.append('isOpenSaturday', String(target.workingHours.openDays.includes('Saturday')));
      formData.append('isOpenSunday', String(target.workingHours.openDays.includes('Sunday')));

      if (target.workingHours?.openDays && target.workingHours.openDays.length > 0) {
        formData.append('openDays', JSON.stringify(target.workingHours.openDays));
      }
      if (target.services && target.services.length > 0) {
        formData.append('services', JSON.stringify(target.services));
      }

      // Binary file uploads from local device (Swagger PUT /api/clinics/updateClinicProfile)
      if (logoFile) {
        formData.append('logo', logoFile);
      } else if (target.media?.logo !== undefined) { // blank removes the uploaded logo
        formData.append('logo', target.media.logo);
      }

      if (coverFile) {
        formData.append('coverImage', coverFile);
      } else if (target.media?.coverImage !== undefined) {
        formData.append('coverImage', target.media.coverImage);
      }

      const res = await clinicApi.put('/updateClinicProfile', formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });

      if (res.data?.success) {
        setNotification('Clinic profile saved.');
        if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
        if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
        setLogoFile(null);
        setLogoPreviewUrl('');
        setCoverFile(null);
        setCoverPreviewUrl('');
        setShowManualUrl(false);
        setIsEditingProfile(false);
        await loadAllData(true);
        if (refreshClinic) await refreshClinic();
        setTimeout(() => setNotification(''), 5000);
      }
    } catch (err) {
      console.error('Failed to update clinic profile:', err);
      setDialogError(err.response?.data?.message || err.message || 'The clinic profile could not be saved.');
    } finally {
      setSavingProfile(false);
    }
  };

  // ── 4. EXPIRED SLOTS CLEANUP ────────────────────────────────────
  const handleTriggerExpiredCleanup = async () => {
    setCleaningSlots(true);
    setCleanupResult(null);
    try {
      const res = await clinicApi.post('/slots/cleanup-expired');
      if (res.data?.success) {
        const count = res.data.cleanedCount ?? 0;
        setCleanupResult({ success: true, message: count ? `${count} past slot${count === 1 ? '' : 's'} marked as expired.` : 'Nothing to clean up. There are no open slots left on past dates.' });
      }
    } catch (err) {
      setCleanupResult({
        success: false,
        message: err.response?.data?.message || 'The clean-up could not be run.'
      });
    } finally {
      setCleaningSlots(false);
    }
  };

  if (!mounted) return null;

  const pendingLeavesCount = leaves.filter((l) => l.status === 'pending').length;
  const filteredLeaves = leaves.filter((l) => {
    const matchesFilter = leaveFilter === 'all' || l.status === leaveFilter;
    const matchesSearch =
      !leaveSearch ||
      doctorNames[String(l.doctorId)]?.toLowerCase().includes(leaveSearch.toLowerCase()) ||
      l.specialization?.toLowerCase().includes(leaveSearch.toLowerCase()) ||
      l.licenseNumber?.toLowerCase().includes(leaveSearch.toLowerCase()) ||
      l.reason?.toLowerCase().includes(leaveSearch.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const [title, description] = TABS[activeTab];
  const editing = activeTab === 'profile' && isEditingProfile;

  return (
    <div className="page" suppressHydrationWarning>
      <div className="container stack">
        <PageHeader title={editing ? 'Edit clinic profile' : title} description={description}>
          {activeTab === 'profile' && !editing && !loading && (
            <button type="button" onClick={handleStartEditing} className="btn btn-primary"><Pencil size={15} /> Edit profile</button>
          )}
          {activeTab === 'holidays' && (
            <>
              <button type="button" onClick={() => setHolidayAction({ type: 'import' })} className="btn btn-secondary"><Download size={15} /> Add public holidays</button>
              <button type="button" onClick={() => { setDialogError(''); setShowAddHolidayModal(true); }} className="btn btn-primary"><CalendarPlus size={15} /> Add closure</button>
            </>
          )}
          {activeTab === 'leaves' && (
            <button type="button" onClick={() => loadAllData(true)} disabled={refreshing} className="btn btn-secondary">
              <RefreshCw size={15} className={refreshing ? 'spin-icon' : ''} /> Refresh
            </button>
          )}
        </PageHeader>

        {notification && <Notice tone="ok">{notification}</Notice>}
        {errorNotice && <Notice tone="bad">{errorNotice}</Notice>}
        {pendingLeavesCount > 0 && activeTab !== 'leaves' && !editing && (
          <Notice tone="warn" action={<button type="button" className="link" onClick={() => handleTabChange('leaves')}>Review</button>}>
            {pendingLeavesCount} leave request{pendingLeavesCount === 1 ? ' is' : 's are'} waiting for a decision.
          </Notice>
        )}

        {loading ? (
          <section className="panel"><Loading>Loading clinic records…</Loading></section>
        ) : (
          <>
            {activeTab === 'leaves' && (
              <LeavesTab
                doctorNames={doctorNames}
                filteredLeaves={filteredLeaves}
                leaveFilter={leaveFilter}
                leaveSearch={leaveSearch}
                leaves={leaves}
                openReview={(modal, notes = '') => { setDialogError(''); setAdminNotes(notes); setReviewModal(modal); }}
                setLeaveFilter={setLeaveFilter}
                setLeaveSearch={setLeaveSearch}
              />
            )}
            {activeTab === 'holidays' && <HolidaysTab holidays={holidays} onDelete={(h) => setHolidayAction({ type: 'delete', id: h._id, name: h.name })} />}
            {activeTab === 'maintenance' && (
              <MaintenanceTab cleaningSlots={cleaningSlots} cleanupResult={cleanupResult} handleTriggerExpiredCleanup={handleTriggerExpiredCleanup} />
            )}
            {activeTab === 'profile' && !editing && <ProfileTab clinicProfile={clinicProfile} runtimeStatus={runtimeStatus} />}
            {editing && (
              <ProfileEditForm
                coverFile={coverFile}
                coverInputRef={coverInputRef}
                coverPreviewUrl={coverPreviewUrl}
                editClinicForm={editClinicForm}
                error={dialogError}
                handleAddService={handleAddService}
                handleCancelEditing={handleCancelEditing}
                handleCoverFileChange={handleCoverFileChange}
                handleLogoFileChange={handleLogoFileChange}
                handleRemoveSelectedCover={handleRemoveSelectedCover}
                handleRemoveSelectedLogo={handleRemoveSelectedLogo}
                handleRemoveService={handleRemoveService}
                handleSaveClinicProfile={handleSaveClinicProfile}
                handleToggleDay={handleToggleDay}
                logoFile={logoFile}
                logoInputRef={logoInputRef}
                logoPreviewUrl={logoPreviewUrl}
                newServiceInput={newServiceInput}
                savingProfile={savingProfile}
                setEditClinicForm={setEditClinicForm}
                setNewServiceInput={setNewServiceInput}
                setShowManualUrl={setShowManualUrl}
                showManualUrl={showManualUrl}
              />
            )}
          </>
        )}
      </div>

      {reviewModal && (
        <ReviewLeaveModal
          adminNotes={adminNotes}
          doctorName={doctorNames[String(reviewModal.doctorId)]}
          error={dialogError}
          handleReviewLeaveSubmit={handleReviewLeaveSubmit}
          reviewModal={reviewModal}
          setAdminNotes={setAdminNotes}
          setReviewModal={setReviewModal}
          submittingReview={submittingReview}
        />
      )}

      {showAddHolidayModal && (
        <AddHolidayModal
          error={dialogError}
          handleCreateHoliday={handleCreateHoliday}
          newHolidayDate={newHolidayDate}
          newHolidayDesc={newHolidayDesc}
          newHolidayIsClosed={newHolidayIsClosed}
          newHolidayName={newHolidayName}
          setNewHolidayDate={setNewHolidayDate}
          setNewHolidayDesc={setNewHolidayDesc}
          setNewHolidayIsClosed={setNewHolidayIsClosed}
          setNewHolidayName={setNewHolidayName}
          setShowAddHolidayModal={setShowAddHolidayModal}
          submittingHoliday={submittingHoliday}
        />
      )}

      {holidayAction?.type === 'delete' && (
        <ConfirmDialog title={`Remove ${holidayAction.name}?`} confirmLabel="Remove date" onConfirm={() => handleDeleteHoliday(holidayAction)} onClose={() => setHolidayAction(null)}>
          The clinic opens for booking again on this date.
        </ConfirmDialog>
      )}
      {holidayAction?.type === 'import' && (
        <ConfirmDialog title="Add public holidays?" confirmLabel="Add holidays" danger={false} onConfirm={handleImportHolidays} onClose={() => setHolidayAction(null)}>
          This closes the clinic on fixed-date holidays such as Genna, Timket, Adwa, Enkutatash and Meskel, for this year and next.
          Open slots on those dates are removed; booked appointments stay. Holidays that move each year, such as Fasika and Eid, have to be added by hand.
        </ConfirmDialog>
      )}
    </div>
  );
}

export default function AdminClinicManagementPage() {
  return (
    <Suspense fallback={<Loading full />}>
      <AdminClinicManagementContent />
    </Suspense>
  );
}
