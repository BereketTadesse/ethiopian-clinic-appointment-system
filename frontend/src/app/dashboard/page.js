'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { HOME_BY_ROLE } from '@/lib/useRequireRole';
import { useClinic } from '@/context/ClinicContext';
import API, { clinicApi, appointmentApi } from '@/lib/api';
import { clinicDateFromToday, clinicNowHHMM, formatClinicDate, formatClinicRange, toEthiopianTime } from '@/lib/time';
import { Calendar, CreditCard, Plus } from 'lucide-react';
import { Avatar, Notice, StatusBadge } from '@/components/ui';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import BookingFlowModal from './_components/BookingFlowModal';

export default function DashboardPage() {
  const { user } = useAuth();
  const { clinicName } = useClinic();
  const router = useRouter();

  // Staff: navigate to their dedicated dashboard
  useEffect(() => {
    if (user && user.role !== 'patient' && HOME_BY_ROLE[user.role]) router.push(HOME_BY_ROLE[user.role]);
  }, [user, router]);

  const [activeTab, setActiveTab] = useState('upcoming');
  const [selectedSpecialty, setSelectedSpecialty] = useState('all');
  const [bookingSuccess, setBookingSuccess] = useState('');
  const [bookingError, setBookingError] = useState('');
  const [aptToCancel, setAptToCancel] = useState(null);

  // Family Members from Backend
  const [familyMembers, setFamilyMembers] = useState([]);
  const [loadingMembers, setLoadingMembers] = useState(false);

  // ── UNIFIED GUIDED 4-STEP MODAL FLOW ──────────────────────────
  // Step 1: 'patient' -> Step 2: 'doctor' -> Step 3: 'slot' -> Step 4: 'payment_confirm' -> 'complete' | 'card_viewer'
  const [showFlowModal, setShowFlowModal] = useState(false);
  const [flowStep, setFlowStep] = useState('patient');

  // Step 1: Patient Selection & Card Info
  const [flowRecipientType, setFlowRecipientType] = useState('self'); // 'self' | 'family' | 'other'
  const [selectedFamilyId, setSelectedFamilyId] = useState('');
  const [activePatient, setActivePatient] = useState(null);

  // New Person / Dependent Registration State (for 'other')
  const [newPerson, setNewPerson] = useState({
    fullName: '',
    dateOfBirth: '',
    gender: 'female',
    relationship: 'daughter',
    phoneNumber: '',
    nationalId: ''
  });

  // Step 2 & 3: Doctor, Date & Time Slot
  const [selectedDoctor, setSelectedDoctor] = useState(null);
  const [slotSpecialtyFilter, setSlotSpecialtyFilter] = useState('all');
  const [availableSlots, setAvailableSlots] = useState([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState(null);

  // Step 4: Reason & confirmation. There is no online payment: the fee is paid at reception.
  const CONSULTATION_FEE_NOTE = 'Consultation fee: 100 ETB — pay at the clinic reception on arrival.';
  const [reasonForVisit, setReasonForVisit] = useState('');
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [latestBookedApt, setLatestBookedApt] = useState(null);

  // Dynamic 7-day date options
  const generateUpcomingDates = () => {
    const dates = [];
    for (let i = 0; i < 7; i++) {
      // Calendar date in Addis Ababa (not UTC), formatted without timezone shifting
      const iso = clinicDateFromToday(i);
      const d = new Date(`${iso}T12:00:00Z`);
      const fmt = (opts) => d.toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
      let label;
      if (i === 0) label = `Today, ${fmt({ month: 'short', day: 'numeric' })}`;
      else if (i === 1) label = `Tomorrow, ${fmt({ month: 'short', day: 'numeric' })}`;
      else label = fmt({ weekday: 'short', month: 'short', day: 'numeric' });
      dates.push({ iso, label });
    }
    return dates;
  };

  const [dateOptions] = useState(generateUpcomingDates());
  const [selectedDateObj, setSelectedDateObj] = useState(dateOptions[1] || dateOptions[0]);
  const [selectedDate, setSelectedDate] = useState(dateOptions[1]?.label || 'Tomorrow');

  // Helper to validate MongoDB ObjectId
  const isValidMongoId = (id) => /^[0-9a-fA-F]{24}$/.test(String(id || ''));

  const [doctors, setDoctors] = useState([]);
  const [loadingDoctors, setLoadingDoctors] = useState(true);
  const [cardSlotsMap, setCardSlotsMap] = useState({});
  const [loadingCardSlots, setLoadingCardSlots] = useState(false);

  // Real clinic cards on this account (one per person) from appointment-service.
  // familyMemberId null = the account holder.
  const [familyCards, setFamilyCards] = useState([]);
  const CARD_PENDING = 'Card number assigned at first booking';
  const cardFor = (memberId) => {
    const accountId = user?._id || user?.id;
    const isSelf = !memberId || memberId === 'self' || memberId === accountId;
    return familyCards.find(c => (isSelf ? !c.familyMemberId : String(c.familyMemberId) === String(memberId))) || null;
  };
  const cardNumberFor = (memberId) => cardFor(memberId)?.cardNumber || CARD_PENDING;
  const fetchFamilyCards = async () => {
    try {
      const res = await appointmentApi.get('/cards/family');
      setFamilyCards(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch (err) {
      console.log('Notice: Could not load clinic cards', err?.message);
    }
  };

  // Helper to format slot time safely whether it is a MongoDB object or string
  const getSlotDisplayString = (slot) => {
    if (!slot) return 'No slot selected';
    if (typeof slot === 'string') return slot;
    if (slot.startTime) return formatClinicRange(slot.startTime, slot.endTime);
    if (slot.time) return slot.time;
    return 'Confirmed Time Slot';
  };

  // Real Appointments & Patient Card from Backend
  const [patientCard, setPatientCard] = useState(null);
  const [loadingCard, setLoadingCard] = useState(true);
  const [appointments, setAppointments] = useState([]);
  const [pastAppointments, setPastAppointments] = useState([]);
  const [loadingAppointments, setLoadingAppointments] = useState(true);

  // Fetch real registered family members
  const fetchFamilyMembers = async () => {
    try {
      setLoadingMembers(true);
      const { data } = await API.get('/users/getAllFamilyMembers');
      const list = data.members || data.familyMembers || [];
      setFamilyMembers(list);
      if (list.length > 0 && !selectedFamilyId) {
        setSelectedFamilyId(list[0]._id);
      }
    } catch (err) {
      console.log('Notice: Could not load family members', err?.message);
    } finally {
      setLoadingMembers(false);
    }
  };

  // Fetch Patient Card from appointment-service
  const fetchMyCard = async () => {
    try {
      setLoadingCard(true);
      const res = await appointmentApi.get('/cards/me');
      if (res.data?.success && res.data?.data) {
        setPatientCard(res.data.data);
      } else {
        setPatientCard(null);
      }
    } catch (err) {
      console.log('Notice: No established patient card yet', err?.message);
      setPatientCard(null);
    } finally {
      setLoadingCard(false);
    }
  };

  // Fetch Appointments from appointment-service
  const fetchAppointments = async () => {
    try {
      setLoadingAppointments(true);
      const [upcomingRes, historyRes] = await Promise.allSettled([
        appointmentApi.get('/appointments/my-appointments'),
        appointmentApi.get('/appointments/history')
      ]);

      if (upcomingRes.status === 'fulfilled' && upcomingRes.value.data?.success) {
        const list = upcomingRes.value.data.data || [];
        setAppointments(list);
      }
      if (historyRes.status === 'fulfilled' && historyRes.value.data?.success) {
        const all = historyRes.value.data.data || [];
        const past = all.filter(a => a.status === 'completed' || a.status === 'cancelled');
        setPastAppointments(past);
      }
    } catch (err) {
      console.log('Notice: Could not load appointments', err?.message);
    } finally {
      setLoadingAppointments(false);
    }
  };

  // Fetch Real Doctors from clinic-service
  const fetchDoctors = async () => {
    try {
      setLoadingDoctors(true);
      const res = await clinicApi.get('/getAllDoctors');
      if (res.data?.success && Array.isArray(res.data.data)) {
        const validDocs = res.data.data.filter((doc) => isValidMongoId(doc._id || doc.id));
        if (validDocs.length > 0) {
          const mapped = validDocs.map((doc, idx) => {
            const account = doc.accountDetails && typeof doc.accountDetails === 'object' ? doc.accountDetails : {};
            const rawName = account.fullName || doc.name || `Staff Physician ${idx + 1}`;
            const formattedName = rawName.startsWith('Dr.') ? rawName : `Dr. ${rawName}`;
            const expYears = doc.yearsOfExperience ?? doc.experience;
            const docId = doc._id || doc.id;
            return {
              id: docId,
              _id: docId,
              name: formattedName,
              specialty: doc.specialization || 'General Practice',
              experience: expYears ? `${expYears} yrs experience` : '',
              location: doc.room ? `Room ${doc.room}` : '',
              availableDays: Array.isArray(doc.availableDays) ? doc.availableDays : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
              availableToday: doc.isActive ?? true,
              startTime: doc.startTime || '08:00',
              endTime: doc.endTime || '17:00',
              slots: []
            };
          });
          setDoctors(mapped);
          if (!selectedDoctor && mapped.length > 0) {
            setSelectedDoctor(mapped[0]);
          }
        } else {
          setDoctors([]);
        }
      }
    } catch (err) {
      console.warn('Could not load doctors roster:', err?.message);
      setDoctors([]);
    } finally {
      setLoadingDoctors(false);
    }
  };

  // Fetch slots for currently selected doctor and date
  const fetchDoctorSlots = async (docId, dateIso) => {
    if (!docId || !dateIso || !isValidMongoId(docId)) {
      setAvailableSlots([]);
      setSelectedSlot(null);
      return;
    }
    try {
      setLoadingSlots(true);
      const res = await clinicApi.get(`/${docId}/slots`, {
        params: { date: dateIso }
      });
      if (res.data?.success && Array.isArray(res.data.data)) {
        setAvailableSlots(res.data.data);
        // Keep the time the patient picked if it belongs to this doctor and date; never pick one for them
        setSelectedSlot((picked) => res.data.data.find((s) => s._id === picked?._id) || null);
      } else {
        setAvailableSlots([]);
        setSelectedSlot(null);
      }
    } catch (err) {
      console.warn('Could not load slots from clinic-service:', err?.message);
      setAvailableSlots([]);
      setSelectedSlot(null);
    } finally {
      setLoadingSlots(false);
    }
  };

  // Initial Data Load
  useEffect(() => {
    fetchFamilyMembers();
    fetchMyCard();
    fetchFamilyCards();
    fetchAppointments();
    fetchDoctors();
  }, []);

  // Live batch load available slots for all doctors for the current date
  useEffect(() => {
    if (!doctors.length || !selectedDateObj?.iso) return;
    let isMounted = true;
    const loadAllSlots = async () => {
      setLoadingCardSlots(true);
      try {
        const validDoctors = doctors.filter(
          (doc) => isValidMongoId(doc._id || doc.id)
        );
        if (validDoctors.length === 0) {
          if (isMounted) {
            setCardSlotsMap({});
            setLoadingCardSlots(false);
          }
          return;
        }

        const results = await Promise.allSettled(
          validDoctors.map((doc) =>
            clinicApi
              .get(`/${doc._id || doc.id}/slots`, { params: { date: selectedDateObj.iso } })
              .then((res) => ({ docId: doc._id || doc.id, slots: res.data?.data || [] }))
          )
        );
        if (isMounted) {
          const map = {};
          results.forEach((r) => {
            if (r.status === 'fulfilled' && r.value) {
              map[r.value.docId] = r.value.slots;
            }
          });
          setCardSlotsMap(map);
        }
      } catch (err) {
        console.warn('Could not batch load card slots:', err?.message);
      } finally {
        if (isMounted) setLoadingCardSlots(false);
      }
    };
    loadAllSlots();
    return () => {
      isMounted = false;
    };
  }, [doctors, selectedDateObj]);

  // Fetch slots when selected doctor or date changes
  useEffect(() => {
    const docId = selectedDoctor?._id || selectedDoctor?.id;
    if (docId && selectedDateObj?.iso && isValidMongoId(docId)) {
      fetchDoctorSlots(docId, selectedDateObj.iso);
    }
  }, [selectedDoctor, selectedDateObj]);

  const handleCancelAppointment = async (id) => {
    try {
      await appointmentApi.patch(`/appointments/${id}/cancel`, {
        cancelReason: 'Cancelled by patient via dashboard'
      });
    } catch (err) {
      throw new Error(err.response?.data?.message || 'The appointment could not be cancelled.'); // shown in the dialog
    }
    setBookingSuccess('Appointment cancelled.');
    fetchAppointments();
    setTimeout(() => setBookingSuccess(''), 5000);
  };

  // ── UNIFIED FLOW LAUNCHERS ─────────────────────────────────────

  // Primary launcher for both "Book an Appointment" and "Take a Clinic Card"
  const startUnifiedFlow = () => {
    setBookingError('');
    setFlowRecipientType('self');
    const defaultPatient = {
      patientName: user?.name || 'Account Holder',
      relationship: 'Account Holder',
      forPerson: 'Self (Primary Account Holder)',
      memberId: 'self',
      cardNumber: patientCard?.cardNumber || CARD_PENDING,
      dateOfBirth: user?.birthDate || null,
      gender: user?.gender || 'Not specified',
      nationalId: user?.nationalId || null
    };
    setActivePatient(defaultPatient);
    if (doctors.length > 0) {
      setSelectedDoctor(doctors[0]);
    }
    setFlowStep('patient');
    setShowFlowModal(true);
  };

  // Sidebar "Book Appointment" (event when already here, ?book=1 when arriving from another page)
  useEffect(() => {
    if (loadingDoctors) return;
    const open = () => startUnifiedFlow();
    const params = new URLSearchParams(window.location.search);
    const member = familyMembers.find((m) => m._id === params.get('bookMemberId')); // from the family page
    if (params.get('book') === '1' || member) {
      window.history.replaceState(null, '', '/dashboard');
      if (member) startFlowForPerson(member);
      else open();
    }
    window.addEventListener('app:open-booking', open);
    return () => window.removeEventListener('app:open-booking', open);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingDoctors, doctors, patientCard, familyMembers]);

  // Launching flow for a specific person (e.g. from family members card)
  const startFlowForPerson = (member) => {
    setBookingError('');
    const patientObj = {
      patientName: member.fullName,
      relationship: member.relationship || 'Dependent',
      forPerson: `${member.fullName} (${member.relationship})`,
      memberId: member._id,
      cardNumber: cardNumberFor(member._id),
      dateOfBirth: member.dateOfBirth,
      gender: member.gender,
      nationalId: member.nationalId
    };
    setActivePatient(patientObj);
    setFlowRecipientType('family');
    setSelectedFamilyId(member._id);
    if (doctors.length > 0) {
      setSelectedDoctor(doctors[0]);
    }
    // Start at doctor selection since patient is locked in
    setFlowStep('doctor');
    setShowFlowModal(true);
  };

  // View Digital Clinic Card Viewer
  const openCardViewer = async (item) => {
    // Whose card? Appointments carry familyMemberId (null = account holder).
    const personId = item?.familyMemberId || item?.memberId || 'self';
    const isSelfCard = !personId || personId === 'self';
    const cardData = (isSelfCard ? patientCard : cardFor(personId)) || {};
    setActivePatient({
      patientName: item?.patientName || item?.fullName || user?.name || 'Patient',
      relationship: item?.relationship || (isSelfCard ? 'Account Holder' : item?.forPerson) || 'Account Holder',
      cardNumber: item?.cardNumber || cardData.cardNumber || CARD_PENDING,
      memberId: personId,
      dateOfBirth: item?.dateOfBirth || user?.birthDate || null,
      gender: item?.gender || user?.gender || 'Not specified',
      nationalId: item?.nationalId || user?.nationalId || null,
      doctorName: item?.doctorName,
      clinic: item?.clinic || clinicName || '',
      bloodType: 'Loading…',
      allergies: 'Loading…'
    });
    setFlowStep('card_viewer');
    setShowFlowModal(true);

    // Medical details always come live from this person's own profile
    let medical = { bloodType: 'Could not be loaded', allergies: 'Could not be loaded' };
    try {
      const res = await appointmentApi.get('/cards/me', { params: isSelfCard ? {} : { familyMemberId: personId } });
      const card = res.data?.data;
      if (card?.medicalStatus === 'loaded') {
        medical = {
          bloodType: card.bloodType || 'Not specified',
          allergies: card.allergies?.length > 0 ? card.allergies.join(', ') : 'None recorded'
        };
      }
    } catch (err) {
      console.log('Notice: Could not load medical details', err?.message);
    }
    setActivePatient((prev) => (prev?.memberId === personId ? { ...prev, ...medical } : prev));
  };

  // When user clicks a doctor or slot directly on the page
  const handlePageDoctorOrSlotClick = (doctor, slot = null) => {
    setBookingError('');
    const defaultPatient = {
      patientName: user?.name || 'Account Holder',
      relationship: 'Account Holder',
      forPerson: 'Self (Primary Account Holder)',
      memberId: 'self',
      cardNumber: patientCard?.cardNumber || CARD_PENDING,
      dateOfBirth: user?.birthDate || null,
      gender: user?.gender || 'Not specified',
      nationalId: user?.nationalId || null
    };
    setActivePatient(defaultPatient);
    setSelectedDoctor(doctor);
    if (slot) {
      setSelectedSlot(slot);
      setFlowStep('payment_confirm');
    } else {
      setFlowStep('slot');
    }
    setShowFlowModal(true);
  };

  // ── STEP 1: PROCEED FROM PATIENT STEP -> DOCTOR (STEP 2) ──────
  const handleProceedFromPatientStep = async (e) => {
    if (e) e.preventDefault();
    setBookingError('');

    try {
      let patientData = null;

      // Option 1: Myself
      if (flowRecipientType === 'self') {
        patientData = {
          patientName: user?.name || 'Account Holder',
          relationship: 'Account Holder',
          forPerson: 'Self (Primary Account Holder)',
          memberId: 'self',
          cardNumber: patientCard?.cardNumber || CARD_PENDING,
          dateOfBirth: user?.birthDate || null,
          gender: user?.gender || 'Not specified',
          nationalId: user?.nationalId || null
        };
      }

      // Option 2: Family Member
      else if (flowRecipientType === 'family') {
        const found = familyMembers.find(m => m._id === selectedFamilyId) || familyMembers[0];
        if (!found) {
          setBookingError('Please select a registered family member or choose "Other / New" to add one.');
          return;
        }
        patientData = {
          patientName: found.fullName,
          relationship: found.relationship,
          forPerson: `${found.fullName} (${found.relationship})`,
          memberId: found._id,
          cardNumber: cardNumberFor(found._id),
          dateOfBirth: found.dateOfBirth,
          gender: found.gender,
          nationalId: found.nationalId
        };
      }

      // Option 3: Other / Register New Dependent
      else if (flowRecipientType === 'other') {
        if (!newPerson.fullName.trim() || !newPerson.dateOfBirth) {
          setBookingError('Please enter full name and date of birth to register this person.');
          return;
        }

        // The person must be saved as a real family member first, so they get their own card.
        let generatedId;
        try {
          const createRes = await API.post('/users/createFamilyMember', {
            ...newPerson, phoneNumber: newPerson.phoneNumber.trim() || null, nationalId: newPerson.nationalId.trim() || null
          });
          generatedId = createRes.data?.member?._id;
          await fetchFamilyMembers();
        } catch (err) {
          setBookingError(err.response?.data?.message || 'Could not save this person as a family member. Please check the details and try again.');
          return;
        }
        if (!generatedId) {
          setBookingError('Could not save this person as a family member. Please try again.');
          return;
        }

        patientData = {
          patientName: newPerson.fullName,
          relationship: newPerson.relationship,
          forPerson: `${newPerson.fullName} (${newPerson.relationship})`,
          memberId: generatedId,
          cardNumber: CARD_PENDING, // brand-new person: card is created by their first booking
          dateOfBirth: newPerson.dateOfBirth,
          gender: newPerson.gender,
          nationalId: newPerson.nationalId
        };

        // Reset new person form
        setNewPerson({
          fullName: '',
          dateOfBirth: '',
          gender: 'female',
          relationship: 'daughter',
          phoneNumber: '',
          nationalId: ''
        });
      }

      setActivePatient(patientData);
      if (!selectedDoctor) setSelectedDoctor(doctors[0]);
      setFlowStep('doctor');
    } catch (err) {
      setBookingError(err.message || 'Failed to process patient card');
    }
  };

  // ── STEP 2: DOCTOR SELECTED -> PROCEED TO SLOT (STEP 3) ───────
  const handleSelectDoctorAndProceed = (doctor) => {
    setSelectedDoctor(doctor);
    setFlowStep('slot');
  };

  // ── STEP 3: SLOT SELECTED -> PROCEED TO PAYMENT (STEP 4) ──────
  const handleSelectSlotAndProceed = (slot) => {
    setSelectedSlot(slot);
    setFlowStep('payment_confirm');
  };

  // ── STEP 4: CARD PAYMENT (100 ETB) & COMPLETE CARD TAKING ─────
  const handleCompleteCardTakingAndBooking = async (e) => {
    if (e) e.preventDefault();
    setIsProcessingPayment(true);
    setBookingError('');

    try {
      if (!selectedDoctor || !selectedSlot) {
        setBookingError('Please select a doctor and consultation time slot.');
        setIsProcessingPayment(false);
        return;
      }

      const doctorId = selectedDoctor._id || selectedDoctor.id;
      // selectedSlot can be an object from availableSlots with _id, or fallback string/id
      const slotId = typeof selectedSlot === 'object' ? (selectedSlot._id || selectedSlot.id) : selectedSlot;
      const targetDate = selectedDateObj?.iso || clinicDateFromToday(0);
      // Booking for a registered family member: send their real id so the backend gives them
      // their own patient card and history. (Only real 24-char ids; never the account holder.)
      const memberId = activePatient?.memberId;
      const accountId = user?._id || user?.id;
      const familyMemberId = memberId && memberId !== 'self' && memberId !== accountId && /^[a-f0-9]{24}$/i.test(String(memberId))
        ? memberId
        : undefined;

      const bookingPayload = {
        doctorId,
        slotId,
        date: targetDate,
        patientId: accountId,
        familyMemberId,
        patientName: activePatient?.patientName || user?.name || 'Account Holder',
        forPerson: activePatient?.forPerson || 'Self (Primary Account Holder)',
        reasonForVisit: reasonForVisit.trim() || 'General Clinical Consultation'
      };

      const res = await appointmentApi.post('/appointments', bookingPayload);
      const savedApt = res.data?.data;
      if (!savedApt?._id) {
        throw new Error('The clinic did not confirm this booking. Please check "My appointments" before trying again.');
      }

      const slotTimeDisplay = savedApt.startTime && savedApt.endTime
        ? formatClinicRange(savedApt.startTime, savedApt.endTime)
        : getSlotDisplayString(selectedSlot);

      const updatedPatient = {
        ...activePatient,
        cardNumber: savedApt.cardNumber
      };

      const newApt = {
        id: savedApt._id,
        _id: savedApt._id,
        familyMemberId: savedApt.familyMemberId || null,
        doctorName: selectedDoctor.name,
        specialty: selectedDoctor.specialty,
        clinic: selectedDoctor.location || clinicName,
        date: selectedDateObj?.label || savedApt.date,
        time: slotTimeDisplay,
        forPerson: savedApt.forPerson || activePatient?.forPerson,
        patientName: savedApt.patientName || activePatient?.patientName,
        cardNumber: savedApt.cardNumber,
        queueNumber: savedApt.queueNumber,
        status: savedApt.status,
        room: selectedDoctor.location || '',
        reason: savedApt.reasonForVisit || reasonForVisit.trim()
      };

      setActivePatient(updatedPatient);
      setLatestBookedApt(newApt);
      setFlowStep('complete');

      setBookingSuccess(`Appointment confirmed for ${newApt.date} at ${slotTimeDisplay}${newApt.queueNumber ? ` (Queue #${newApt.queueNumber})` : ''}. ${CONSULTATION_FEE_NOTE}`);

      // Refresh live appointments & patient card
      await Promise.allSettled([fetchAppointments(), fetchMyCard(), fetchFamilyCards()]);
      setTimeout(() => setBookingSuccess(''), 7000);
    } catch (err) {
      console.error('Booking failed:', err);
      const errMsg = err.response?.data?.message || err.message || 'Failed to complete appointment booking.';
      setBookingError(errMsg);
    } finally {
      setIsProcessingPayment(false);
    }
  };

  // Available specialties derived from real loaded doctors
  const availableSpecialties = [
    'all',
    ...Array.from(new Set(doctors.map(d => d.specialty).filter(Boolean)))
  ];

  // Filtered doctors for in-modal selection
  const filteredModalDoctors = slotSpecialtyFilter === 'all'
    ? doctors
    : doctors.filter(d => (d.specialty || '').toLowerCase().includes(slotSpecialtyFilter.toLowerCase()));

  // Filtered doctors for on-page directory
  const filteredPageDoctors = selectedSpecialty === 'all'
    ? doctors
    : doctors.filter(d => (d.specialty || '').toLowerCase().includes(selectedSpecialty.toLowerCase()));

  return (
    <div className="page">
      <div className="container">
        
        {/* Greeting + the one primary action */}
        <div className="pd-head">
          <div style={{ minWidth: 0 }}>
            <h1 className="pd-title">Selam, {(user?.name || '').split(' ')[0] || 'there'}</h1>
            <p className="pd-sub">
              {loadingAppointments
                ? 'Loading your appointments…'
                : appointments.length === 0
                  ? 'You have no upcoming appointments.'
                  : `You have ${appointments.length} upcoming appointment${appointments.length > 1 ? 's' : ''}.`}
              {patientCard?.cardNumber && (
                <>
                  {' '}Card{' '}
                  <button type="button" className="pd-link" onClick={() => openCardViewer({ patientName: user?.name, forPerson: 'Self', cardNumber: patientCard.cardNumber })}>
                    {patientCard.cardNumber}
                  </button>
                </>
              )}
            </p>
          </div>
          <button onClick={startUnifiedFlow} className="btn btn-primary">
            <Plus size={18} /> Book appointment
          </button>
        </div>

        {bookingSuccess && <Notice tone="ok" style={{ marginBottom: '20px' }}>{bookingSuccess}</Notice>}

        {/* My appointments */}
        <section style={{ marginBottom: '36px' }}>
          <div className="pd-section-head">
            <h2 className="pd-h2">My appointments</h2>
            <div className="pd-tabs" role="tablist">
              <button role="tab" aria-selected={activeTab === 'upcoming'} className={activeTab === 'upcoming' ? 'on' : ''} onClick={() => setActiveTab('upcoming')}>
                Upcoming{appointments.length > 0 ? ` (${appointments.length})` : ''}
              </button>
              <button role="tab" aria-selected={activeTab === 'past'} className={activeTab === 'past' ? 'on' : ''} onClick={() => setActiveTab('past')}>
                Past
              </button>
            </div>
          </div>

          {activeTab === 'upcoming' ? (
            loadingAppointments ? (
              <div className="glass-panel pd-empty"><span className="spinner" style={{ marginRight: '8px' }} /> Loading…</div>
            ) : appointments.length === 0 ? (
              <div className="glass-panel pd-empty">
                <Calendar size={32} style={{ color: '#cbd5e1', marginBottom: '8px' }} />
                <p style={{ margin: '0 0 14px' }}>No upcoming appointments. Pick a doctor and time below, or:</p>
                <button onClick={startUnifiedFlow} className="btn btn-primary btn-sm"><Plus size={15} /> Book appointment</button>
              </div>
            ) : (
              <div className="pd-grid">
                {appointments.map((apt) => {
                  const aptId = apt._id || apt.id;
                  const doc = doctors.find(d => String(d._id) === String(apt.doctorId));
                  const doctorName = apt.doctorName || doc?.name || 'Doctor';
                  const specialty = apt.specialty || doc?.specialty || '';
                  const canCancel = ['scheduled', 'confirmed'].includes(apt.status) && !apt.startedAt;
                  return (
                    <article key={aptId} className="glass-panel pd-apt">
                      <div className="pd-queue" title="Your place in the doctor's queue for that day">
                        <span>Queue</span>
                        <strong>{apt.queueNumber ? `#${apt.queueNumber}` : '—'}</strong>
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="pd-when">
                          <Calendar size={14} /> {formatClinicDate(apt.date)} · {apt.startTime ? formatClinicRange(apt.startTime, apt.endTime) : ''}
                        </div>
                        <h3 className="pd-name">{doctorName}</h3>
                        {specialty && <div className="pd-muted">{specialty}</div>}
                        <div className="pd-meta">
                          <span>For: <strong>{apt.forPerson || 'You'}</strong></span>
                          {apt.cardNumber && (
                            <button type="button" className="pd-link" onClick={() => openCardViewer(apt)}>
                              <CreditCard size={13} /> {apt.cardNumber}
                            </button>
                          )}
                        </div>
                        <div className="pd-foot">
                          <span className="pd-note">Pay 100 ETB at reception on arrival</span>
                          {canCancel && (
                            <button type="button" className="pd-danger" onClick={() => setAptToCancel({ id: aptId, doctorName, date: formatClinicDate(apt.date) })}>Cancel</button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )
          ) : pastAppointments.length === 0 ? (
            <div className="glass-panel pd-empty">No past appointments yet.</div>
          ) : (
            <div className="pd-grid">
              {pastAppointments.map((apt) => {
                const aptId = apt._id || apt.id;
                const doc = doctors.find(d => String(d._id) === String(apt.doctorId));
                const isCompleted = apt.status === 'completed';
                return (
                  <article key={aptId} className="glass-panel" style={{ padding: '16px 18px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'baseline' }}>
                      <h3 className="pd-name" style={{ margin: 0 }}>{apt.doctorName || doc?.name || 'Doctor'}</h3>
                      <StatusBadge status={isCompleted ? 'completed' : 'cancelled'} />
                    </div>
                    <div className="pd-muted" style={{ marginTop: '4px' }}>
                      {formatClinicDate(apt.date)} · {apt.startTime ? formatClinicRange(apt.startTime, apt.endTime) : ''}
                      {apt.forPerson ? ` · ${apt.forPerson}` : ''}
                    </div>
                    {apt.cancelReason && <div className="pd-box red"><strong>Reason:</strong> {apt.cancelReason}</div>}
                    {apt.doctorNotes && <div className="pd-box"><strong>Doctor&apos;s notes:</strong> {apt.doctorNotes}</div>}
                    {apt.prescription && <div className="pd-box green"><strong>Prescription:</strong><div className="pre-line">{apt.prescription}</div></div>}
                    {apt.followUpDate && <div className="pd-box"><strong>Follow-up recommended:</strong> {formatClinicDate(apt.followUpDate)}</div>}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Book by doctor: pick a time straight from the list */}
        <section id="doctor-directory">
          <div className="pd-section-head">
            <h2 className="pd-h2">Book with a doctor</h2>
            <div className="pd-tabs" role="tablist" aria-label="Date">
              {dateOptions.slice(0, 3).map((dObj) => (
                <button
                  key={dObj.iso}
                  role="tab"
                  aria-selected={selectedDateObj?.iso === dObj.iso}
                  className={selectedDateObj?.iso === dObj.iso ? 'on' : ''}
                  onClick={() => { setSelectedDateObj(dObj); setSelectedDate(dObj.label); }}
                >
                  {dObj.label.split(',')[0]}
                </button>
              ))}
            </div>
          </div>

          {availableSpecialties.length > 2 && (
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '14px' }}>
              {availableSpecialties.map((filter) => (
                <button
                  key={filter}
                  onClick={() => setSelectedSpecialty(filter)}
                  className={`pd-chip ${selectedSpecialty === filter ? 'on' : ''}`}
                >
                  {filter === 'all' ? 'All' : filter}
                </button>
              ))}
            </div>
          )}

          {loadingDoctors ? (
            <div className="glass-panel pd-empty"><span className="spinner" style={{ marginRight: '8px' }} /> Loading doctors…</div>
          ) : filteredPageDoctors.length === 0 ? (
            <div className="glass-panel pd-empty">
              {selectedSpecialty !== 'all'
                ? <>No doctors in {selectedSpecialty}. <button type="button" className="pd-link" onClick={() => setSelectedSpecialty('all')}>Show all</button></>
                : 'No doctors are available right now. Please contact reception.'}
            </div>
          ) : (
            <div className="pd-grid">
              {filteredPageDoctors.map((doc) => {
                const docId = doc._id || doc.id;
                const isToday = selectedDateObj?.iso === dateOptions[0]?.iso;
                const now = clinicNowHHMM();
                const openSlots = (cardSlotsMap[docId] || [])
                  .filter(s => (s.status || 'available') === 'available')
                  .filter(s => !isToday || s.startTime > now);
                return (
                  <article key={docId} className="glass-panel" style={{ padding: '18px' }}>
                    <div style={{ display: 'flex', gap: '12px', alignItems: 'center', marginBottom: '12px' }}>
                      <Avatar name={doc.name} />
                      <div style={{ minWidth: 0 }}>
                        <h3 className="pd-name" style={{ margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{doc.name}</h3>
                        <div className="pd-muted">{[doc.specialty, doc.experience].filter(Boolean).join(' · ')}</div>
                      </div>
                    </div>

                    {loadingCardSlots ? (
                      <div className="pd-muted"><span className="spinner" style={{ marginRight: '6px' }} /> Checking times…</div>
                    ) : openSlots.length > 0 ? (
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        {openSlots.slice(0, 6).map((slotObj) => (
                          <button
                            key={slotObj._id}
                            onClick={() => handlePageDoctorOrSlotClick(doc, slotObj)}
                            className="pd-slot"
                            title={formatClinicRange(slotObj.startTime, slotObj.endTime)}
                          >
                            {toEthiopianTime(slotObj.startTime)}
                          </button>
                        ))}
                        {openSlots.length > 6 && (
                          <button onClick={() => handlePageDoctorOrSlotClick(doc)} className="pd-slot more">+{openSlots.length - 6}</button>
                        )}
                      </div>
                    ) : (
                      <div className="pd-muted">
                        No free times {selectedDateObj?.label?.split(',')[0]?.toLowerCase() === 'today' ? 'today' : 'on this day'}.{' '}
                        <button type="button" className="pd-link" onClick={() => handlePageDoctorOrSlotClick(doc)}>Other days →</button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <style jsx>{`
          .pd-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; margin-bottom: 28px; }
          .pd-title { font-size: 1.5rem; font-weight: 600; margin: 0; letter-spacing: -0.012em; }
          .pd-sub { color: var(--muted); font-size: 0.9rem; margin: 4px 0 0; }
          .pd-section-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
          .pd-h2 { font-size: 1.125rem; font-weight: 600; margin: 0; }
          .pd-tabs { display: inline-flex; background: var(--fill); border-radius: var(--r); padding: 3px; }
          .pd-tabs button { border: 0; background: transparent; min-height: 32px; padding: 0 12px; border-radius: var(--r-sm); font-size: 0.8125rem; font-weight: 500; color: var(--ink-2); }
          .pd-tabs button.on { background: var(--surface); color: var(--ink); box-shadow: var(--shadow-sm); }
          .pd-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 16px; }
          .pd-empty { padding: 36px 20px; text-align: center; color: var(--muted); font-size: 0.9rem; display: flex; flex-direction: column; align-items: center; }
          .pd-apt { display: flex; align-items: stretch; overflow: hidden; }
          .pd-apt > div:last-child { padding: 16px 18px; }
          .pd-queue { flex-shrink: 0; width: 84px; background: var(--brand-soft); color: var(--brand-strong); display: flex; flex-direction: column; align-items: center; justify-content: center; }
          .pd-queue span { font-size: 0.8125rem; }
          .pd-queue strong { font-size: 1.75rem; font-weight: 600; line-height: 1.15; font-variant-numeric: tabular-nums; }
          .pd-when { display: flex; align-items: center; gap: 6px; font-size: 0.875rem; font-weight: 500; color: var(--ink); }
          .pd-name { font-size: 1rem; font-weight: 600; margin: 4px 0 0; }
          .pd-muted { font-size: 0.8125rem; color: var(--muted); }
          .pd-meta { display: flex; gap: 6px 14px; flex-wrap: wrap; align-items: center; font-size: 0.8125rem; color: var(--ink-2); margin-top: 8px; }
          .pd-meta strong { font-weight: 500; }
          .pd-foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--line); }
          .pd-note { font-size: 0.8125rem; color: var(--muted); }
          .pd-link { background: none; border: 0; padding: 0; color: var(--brand); font-weight: 500; font-size: inherit; display: inline-flex; align-items: center; gap: 4px; }
          .pd-link:hover { text-decoration: underline; text-underline-offset: 3px; }
          .pd-danger { background: none; border: 0; color: var(--bad); font-weight: 500; font-size: 0.8125rem; padding: 6px 8px; border-radius: var(--r-sm); }
          .pd-danger:hover { background: var(--bad-soft); }
          .pd-box { background: var(--subtle); border-radius: var(--r); padding: 10px 12px; font-size: 0.8125rem; margin-top: 10px; color: var(--ink-2); }
          .pd-box strong { font-weight: 600; }
          .pd-box.red { background: var(--bad-soft); color: var(--bad); }
          .pd-chip { border: 1px solid var(--line-strong); background: var(--surface); border-radius: var(--r); min-height: 34px; padding: 0 12px; font-size: 0.8125rem; font-weight: 500; color: var(--ink-2); }
          .pd-chip:hover { background: var(--fill); }
          .pd-chip.on { background: var(--brand); border-color: var(--brand); color: var(--on-brand); }
          .pd-slot { border: 1px solid var(--brand-line); background: var(--surface); color: var(--brand-strong); border-radius: var(--r); min-height: 36px; padding: 0 12px; font-size: 0.8125rem; font-weight: 500; font-variant-numeric: tabular-nums; }
          .pd-slot:hover { background: var(--brand); color: var(--on-brand); border-color: var(--brand); }
          .pd-slot.more { border-color: transparent; }
          @media (max-width: 480px) { .pd-head .btn { width: 100%; } .pd-grid { grid-template-columns: 1fr; } }
        `}</style>

      </div>
      {aptToCancel && (
        <ConfirmDialog title="Cancel this appointment?" confirmLabel="Cancel appointment" cancelLabel="Keep it" onConfirm={() => handleCancelAppointment(aptToCancel.id)} onClose={() => setAptToCancel(null)}>
          {aptToCancel.doctorName}, {aptToCancel.date}. Another patient will be able to book this time.
        </ConfirmDialog>
      )}
      {showFlowModal && (
        <BookingFlowModal
          CARD_PENDING={CARD_PENDING}
          CONSULTATION_FEE_NOTE={CONSULTATION_FEE_NOTE}
          activePatient={activePatient}
          availableSlots={availableSlots}
          availableSpecialties={availableSpecialties}
          bookingError={bookingError}
          cardNumberFor={cardNumberFor}
          cardSlotsMap={cardSlotsMap}
          dateOptions={dateOptions}
          doctors={doctors}
          familyMembers={familyMembers}
          filteredModalDoctors={filteredModalDoctors}
          flowRecipientType={flowRecipientType}
          flowStep={flowStep}
          getSlotDisplayString={getSlotDisplayString}
          handleCompleteCardTakingAndBooking={handleCompleteCardTakingAndBooking}
          handleProceedFromPatientStep={handleProceedFromPatientStep}
          handleSelectDoctorAndProceed={handleSelectDoctorAndProceed}
          handleSelectSlotAndProceed={handleSelectSlotAndProceed}
          isProcessingPayment={isProcessingPayment}
          latestBookedApt={latestBookedApt}
          loadingSlots={loadingSlots}
          newPerson={newPerson}
          patientCard={patientCard}
          reasonForVisit={reasonForVisit}
          selectedDate={selectedDate}
          selectedDateObj={selectedDateObj}
          selectedDoctor={selectedDoctor}
          selectedFamilyId={selectedFamilyId}
          selectedSlot={selectedSlot}
          setBookingError={setBookingError}
          setFlowRecipientType={setFlowRecipientType}
          setFlowStep={setFlowStep}
          setNewPerson={setNewPerson}
          setReasonForVisit={setReasonForVisit}
          setSelectedDate={setSelectedDate}
          setSelectedDateObj={setSelectedDateObj}
          setSelectedDoctor={setSelectedDoctor}
          setSelectedFamilyId={setSelectedFamilyId}
          setSelectedSlot={setSelectedSlot}
          setShowFlowModal={setShowFlowModal}
          setSlotSpecialtyFilter={setSlotSpecialtyFilter}
          slotSpecialtyFilter={slotSpecialtyFilter}
          user={user}
        />
      )}

    </div>
  );
}
