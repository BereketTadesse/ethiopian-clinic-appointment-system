import mongoose from 'mongoose';
import Appointment, { ACTIVE_STATUSES } from '../models/appointment.model.js';
import { findOrCreateCard } from './card.service.js';
import { clinicClient } from './clinicClient.service.js';
import { userClient } from './userClient.service.js';
import { withQueueNumber, withQueueNumbers } from './queue.service.js';
import { clinicDate, clinicTime, isValidDateString } from '../utils/time.js';

const isDuplicateSlotError = (err) => err?.code === 11000 && err.keyPattern?.slotId;
const isDuplicatePersonDayError = (err) => err?.code === 11000 && err.keyPattern?.patientId;

const alreadyBookedError = (person) => ({
  status: 409,
  message: person.familyMemberId
    ? `Conflict: ${person.patientName} already has an appointment with this doctor on this date.`
    : 'Conflict: You already hold an active appointment reservation with this doctor on this calendar date.'
});

/**
 * Resolve who the visit is for.
 *  - No familyMemberId: the account holder.
 *  - familyMemberId: must be an active family member that belongs to THIS account
 *    (verified with user-service). Name and relationship come from user-service,
 *    not from the client, so the label always matches the real record.
 */
const resolvePerson = async (patientId, bookingData) => {
  const { familyMemberId } = bookingData;
  const self = {
    familyMemberId: null,
    patientName: bookingData.patientName || '',
    forPerson: 'Self'
  };
  if (familyMemberId === undefined || familyMemberId === null || familyMemberId === '' || familyMemberId === 'self') {
    return self;
  }
  if (!mongoose.Types.ObjectId.isValid(familyMemberId)) {
    throw { status: 400, message: 'Invalid familyMemberId.' };
  }

  const member = await userClient.getFamilyMember(String(familyMemberId)); // throws 503 if unreachable
  if (!member || String(member.accountId) !== String(patientId)) {
    // Same answer for "doesn't exist" and "belongs to someone else": don't leak other accounts' members
    throw { status: 404, message: 'Family member not found on this account.' };
  }
  if (member.isActive === false) {
    throw { status: 400, message: 'This family member has been removed from the account.' };
  }
  if (member.isSelf) {
    // The account holder's own "self" family record: same person, same card.
    return { ...self, patientName: member.fullName || self.patientName };
  }
  return {
    familyMemberId: new mongoose.Types.ObjectId(String(familyMemberId)),
    patientName: member.fullName,
    forPerson: `${member.fullName} (${member.relationship})`
  };
};

/** Another upcoming visit of the same person, with any doctor, at an overlapping time. */
const findOverlappingVisit = ({ patientId, familyMemberId, date, startTime, endTime, exceptId = null }) =>
  Appointment.findOne({
    patientId,
    familyMemberId,
    date,
    status: 'scheduled', // a visit that already finished no longer occupies the person
    startTime: { $lt: endTime },
    endTime: { $gt: startTime },
    _id: { $ne: exceptId }
  }).lean();

const overlapError = (person, visit) => ({
  status: 409,
  message: `Conflict: ${person.familyMemberId ? `${person.patientName} already has` : 'You already have'} another appointment `
    + `at that time (${visit.startTime}-${visit.endTime}). Please choose a different time.`
});

/**
 * Core Orchestrator: the complete clinic booking sequence.
 *
 *  1. Validate the date (real date, not in the past — Addis Ababa time).
 *  1b. Resolve the person: account holder, or a verified family member of this account.
 *  2. One active appointment per PERSON per doctor per day.
 *  3. Ask clinic-service whether the slot is still available.
 *  3b. The person must not have another visit, with any doctor, at an overlapping time.
 *  4. Find or create that person's own permanent card (race-safe counter).
 *  5. Lock the slot in clinic-service, tagged with this appointment's pre-generated id.
 *     A second booking racing for the same slot gets a 409 from clinic-service here.
 *  6. Save the appointment. On failure, release the slot (unless another active
 *     appointment already owns it).
 *  7. Return the appointment with its time-ordered queue number.
 */
export const createNewAppointment = async (bookingData, patientId, incomingToken) => {
  const { doctorId, slotId, date } = bookingData;

  // Step 1: Date sanity (Bug 4: "today" is Addis Ababa's today, not UTC's)
  if (!isValidDateString(date)) {
    throw { status: 400, message: 'Invalid date. Use the format YYYY-MM-DD.' };
  }
  const today = clinicDate();
  if (date < today) {
    throw { status: 400, message: 'You cannot book an appointment for a past date.' };
  }

  // Step 1b: Who is the visit for? The account holder, or a verified family member of this account.
  const person = await resolvePerson(patientId, bookingData);

  // Step 2: One active booking per PERSON per doctor per day. Different family members
  // (e.g. a parent and two children) can see the same doctor on the same day.
  const duplicateBooking = await Appointment.findOne({
    patientId,
    familyMemberId: person.familyMemberId,
    doctorId,
    date,
    status: { $in: ['scheduled', 'completed'] }
  });
  if (duplicateBooking) throw alreadyBookedError(person); // the unique index catches simultaneous requests in step 6

  // Step 3: Query Clinic Service live to guarantee the slot is unassigned (throws 503 if unreachable)
  const verifiedSlot = await clinicClient.checkSlotAvailable(slotId, doctorId, date);
  if (!verifiedSlot) {
    throw { status: 409, message: 'Conflict: The selected 40-minute slot is no longer available or has been claimed.' };
  }
  if (date === today && verifiedSlot.startTime <= clinicTime()) {
    throw { status: 400, message: 'This time slot has already started or passed. Please choose a later slot.' };
  }

  // Step 3b: Nobody can be with two doctors at once
  const visitTime = { patientId, familyMemberId: person.familyMemberId, date, startTime: verifiedSlot.startTime, endTime: verifiedSlot.endTime };
  const overlapping = await findOverlappingVisit(visitTime);
  if (overlapping) throw overlapError(person, overlapping);

  // Step 4: Permanent Patient Identity Card (ካርድ) of THIS person, created on their first booking
  const card = await findOrCreateCard(patientId, person.familyMemberId);

  // Step 5: Lock the slot with this appointment's real id (pre-generated, so no placeholder
  // and no second "finalise" call is needed)
  const appointmentId = new mongoose.Types.ObjectId();
  const lock = await clinicClient.lockSlot(slotId, appointmentId.toString(), incomingToken);
  if (!lock.ok) {
    if (lock.status === 409) {
      throw { status: 409, message: 'This slot was just taken by another patient. Please choose another time.' };
    }
    // Timeout or server error: the lock may still have gone through, so undo it (only if it is ours).
    // Otherwise the slot would stay booked with no appointment.
    await clinicClient.releaseSlot(slotId, incomingToken, appointmentId);
    throw { status: 503, message: 'Booking is temporarily unavailable (could not reserve the slot). Please try again shortly.' };
  }

  // Step 6: Save the appointment
  let simultaneousVisit;
  try {
    const saved = await Appointment.create({
      _id: appointmentId,
      cardNumber: card.cardNumber,
      patientId,
      familyMemberId: person.familyMemberId,
      patientName: person.patientName,
      forPerson: person.forPerson,
      doctorId,
      slotId,
      date,
      startTime: verifiedSlot.startTime,
      endTime: verifiedSlot.endTime,
      reasonForVisit: bookingData.reasonForVisit || '',
      status: 'scheduled'
    });

    // Check again now that it is saved: of two simultaneous bookings, at least one sees the other.
    // (Both may, and then neither is kept; the person simply tries again.)
    simultaneousVisit = await findOverlappingVisit({ ...visitTime, exceptId: appointmentId });

    // Step 7: queue number = position in the doctor's day by appointment time
    if (!simultaneousVisit) return await withQueueNumber(saved);
  } catch (dbError) {
    if (isDuplicateSlotError(dbError)) {
      // Another ACTIVE appointment in our database already owns this slot. Do not release it:
      // that would mark a genuinely booked slot as free in clinic-service.
      throw { status: 409, message: 'This slot was just taken by another patient. Please choose another time.' };
    }
    if (isDuplicatePersonDayError(dbError)) {
      // The same person booked another time with this doctor at the same moment: give this slot back.
      await clinicClient.releaseSlot(slotId, incomingToken, appointmentId);
      throw alreadyBookedError(person);
    }
    console.error(`❌ Booking save failed, releasing slot ${slotId}: ${dbError.message}`);
    // It may have been saved before the failure: never keep an appointment without its slot
    await Appointment.deleteOne({ _id: appointmentId }).catch((err) => console.error(`❌ Could not undo booking ${appointmentId}: ${err.message}`));
    await clinicClient.releaseSlot(slotId, incomingToken, appointmentId);
    throw { status: 500, message: 'Internal Error: Booking could not be saved. Please try again.' };
  }

  // Undo this booking: the appointment first, then its slot
  await Appointment.deleteOne({ _id: appointmentId });
  await clinicClient.releaseSlot(slotId, incomingToken, appointmentId);
  throw overlapError(person, simultaneousVisit);
};

/**
 * Upcoming (scheduled) appointments for a patient, with live queue numbers
 */
export const getAppointmentsByPatientId = async (patientId) => {
  const appointments = await Appointment.find({ patientId, status: 'scheduled' }).sort({ date: 1, startTime: 1 });
  return withQueueNumbers(appointments);
};

/**
 * Complete appointment history for a patient (all statuses, newest first)
 */
export const getAppointmentHistoryByPatientId = async (patientId) => {
  const appointments = await Appointment.find({ patientId }).sort({ date: -1, startTime: -1 });
  return withQueueNumbers(appointments);
};

/** Throws the reason an appointment cannot be cancelled, if there is one. */
const assertCancellable = (appointment) => {
  if (!appointment) {
    throw { status: 404, message: 'Appointment not found.' };
  }
  if (appointment.status === 'completed') {
    throw { status: 400, message: 'Cannot cancel a completed appointment.' };
  }
  if (appointment.status === 'cancelled') {
    throw { status: 400, message: 'Appointment is already cancelled.' };
  }
  if (appointment.startedAt) {
    throw { status: 400, message: 'The doctor has already started this visit, so it cannot be cancelled.' };
  }
};

/**
 * Cancel one appointment, then free its slot. The order matters: the slot must not be offered to
 * others while this appointment still counts as active. The conditions are part of the update, so a
 * visit started or completed at the same moment is never overwritten.
 * If freeing the slot fails, clinic-service's slot repair job frees it later.
 * @returns the cancelled appointment, or null if it was no longer cancellable
 */
const cancelAndRelease = async (filter, { cancelReason, cancelledBy }, incomingToken) => {
  const cancelled = await Appointment.findOneAndUpdate(
    { ...filter, status: 'scheduled' },
    { $set: { status: 'cancelled', cancelReason, cancelledBy, cancelledAt: new Date() } },
    { returnDocument: 'after' }
  );
  if (cancelled) await clinicClient.releaseSlot(cancelled.slotId, incomingToken, cancelled._id);
  return cancelled;
};

/** Cancel an appointment that has not started, or throw why it cannot be cancelled. */
const cancelNotStarted = async (filter, details, incomingToken) => {
  const cancelled = await cancelAndRelease({ ...filter, startedAt: null }, details, incomingToken);
  if (cancelled) return cancelled;
  assertCancellable(await Appointment.findOne(filter));
  throw { status: 409, message: 'The appointment was changed at the same moment. Please try again.' };
};

/**
 * Cancel a scheduled appointment by patient
 */
export const cancelAppointmentByPatient = async (appointmentId, patientId, cancelReason, incomingToken) => {
  if (!mongoose.Types.ObjectId.isValid(appointmentId)) {
    throw { status: 404, message: 'Appointment not found.' };
  }
  return cancelNotStarted(
    { _id: appointmentId, patientId },
    { cancelReason: cancelReason || 'Cancelled by patient', cancelledBy: 'patient' },
    incomingToken
  );
};

// ── Doctor Endpoints ──────────────────────────────────────────

/**
 * GET /appointments/my-queue, or /my-queue?day=tomorrow to prepare the next day
 * That day's (Addis Ababa) waiting and completed visits, ordered by appointment time.
 * Queue numbers count completed visits too, so a patient's number doesn't change
 * when the patients before them are seen.
 */
export const getDoctorDayQueue = async (doctorId, day = 'today') => {
  const date = clinicDate(new Date(Date.now() + (day === 'tomorrow' ? 24 * 60 * 60 * 1000 : 0)));
  const visits = await Appointment.find({ doctorId, date, status: { $in: ACTIVE_STATUSES } })
    .select('cardNumber patientId patientName forPerson queueNumber startTime endTime date status checkedInAt startedAt doctorId reasonForVisit');
  const numbered = await withQueueNumbers(visits);
  return numbered.sort((a, b) => a.queueNumber - b.queueNumber);
};

/**
 * Record a step of today's visit once. Repeating it keeps the first time.
 * The conditions are part of the update, so a visit cancelled at the same moment is never changed.
 */
const markToday = async (appointmentId, field, owner = {}) => {
  const notFound = { status: 404, message: 'Appointment not found.' };
  if (!mongoose.Types.ObjectId.isValid(appointmentId)) throw notFound;

  const updated = await Appointment.findOneAndUpdate(
    { _id: appointmentId, ...owner, date: clinicDate(), status: 'scheduled', [field]: null },
    { $set: { [field]: new Date() } },
    { returnDocument: 'after' }
  );
  if (updated) return withQueueNumber(updated);

  const appointment = await Appointment.findOne({ _id: appointmentId, ...owner });
  if (!appointment) throw notFound;
  if (appointment.status !== 'scheduled') {
    throw { status: 400, message: `This appointment is already ${appointment.status}.` };
  }
  if (appointment.date !== clinicDate()) {
    throw { status: 400, message: 'This appointment is not for today.' };
  }
  return withQueueNumber(appointment); // already marked
};

/** PATCH /appointments/:id/check-in — reception marks the patient as arrived */
export const checkInAppointment = (appointmentId) => markToday(appointmentId, 'checkedInAt');

/** PATCH /appointments/:id/start — the doctor calls the patient in (check-in is not required first) */
export const startAppointment = (appointmentId, doctorId) => markToday(appointmentId, 'startedAt', { doctorId });

/**
 * PATCH /appointments/:id/complete
 * Doctor marks the visit as done and fills clinical notes
 */
export const completeAppointment = async (appointmentId, doctorId, { doctorNotes, prescription, followUpDate }) => {
  if (!mongoose.Types.ObjectId.isValid(appointmentId)) {
    throw { status: 404, message: 'Appointment not found or does not belong to this doctor.' };
  }
  const appointment = await Appointment.findOne({ _id: appointmentId, doctorId });

  if (!appointment) {
    throw { status: 404, message: 'Appointment not found or does not belong to this doctor.' };
  }
  if (appointment.status !== 'scheduled') {
    throw { status: 400, message: `Cannot complete an appointment with status '${appointment.status}'.` };
  }
  if (appointment.date > clinicDate()) {
    throw { status: 400, message: 'This visit is on a later day. It cannot be completed yet.' };
  }

  if (followUpDate && (!isValidDateString(followUpDate) || followUpDate <= clinicDate())) {
    throw { status: 400, message: 'The follow-up date must be a real date after today.' };
  }

  const updates = { status: 'completed' };
  if (doctorNotes !== undefined) updates.doctorNotes = doctorNotes;
  if (prescription !== undefined) updates.prescription = prescription;
  if (followUpDate !== undefined) updates.followUpDate = followUpDate || null;

  // Conditional, so a visit cancelled at the same moment is not turned back into an active one
  const completed = await Appointment.findOneAndUpdate(
    { _id: appointmentId, doctorId, status: 'scheduled' },
    { $set: updates },
    { returnDocument: 'after' }
  );
  if (!completed) {
    throw { status: 409, message: 'This appointment was just cancelled or completed. Please refresh.' };
  }
  return withQueueNumber(completed);
};

/**
 * GET /appointments/:id
 * Doctor views full details of one appointment including patient's card history
 */
export const getAppointmentById = async (appointmentId, doctorId) => {
  if (!mongoose.Types.ObjectId.isValid(appointmentId)) {
    throw { status: 404, message: 'Appointment not found or does not belong to this doctor.' };
  }
  const appointment = await Appointment.findOne({ _id: appointmentId, doctorId });

  if (!appointment) {
    throw { status: 404, message: 'Appointment not found or does not belong to this doctor.' };
  }

  const cardHistory = await Appointment.find({ cardNumber: appointment.cardNumber })
    .sort({ date: -1, startTime: -1 });

  return { appointment: await withQueueNumber(appointment), cardHistory };
};

// ── Admin Endpoints ───────────────────────────────────────────

/**
 * GET /appointments
 * All appointments, optionally filtered by date, doctorId, or status. Within a day,
 * ordered by appointment time.
 */
export const getAllAppointments = async ({ date, doctorId, status }) => {
  const filter = {};
  if (date) filter.date = date;
  if (doctorId) filter.doctorId = doctorId;
  if (status) filter.status = status;

  const appointments = await Appointment.find(filter).sort({ date: -1, startTime: 1 });
  return withQueueNumbers(appointments);
};

/**
 * PATCH /appointments/:id/cancel (staff version)
 * Staff cancel any appointment regardless of ownership; the slot is released.
 */
export const adminCancelAppointment = async (appointmentId, cancelReason, incomingToken) => {
  if (!mongoose.Types.ObjectId.isValid(appointmentId)) {
    throw { status: 404, message: 'Appointment not found.' };
  }
  if (!cancelReason) {
    assertCancellable(await Appointment.findById(appointmentId));
    throw { status: 400, message: 'Cancel reason is required for admin cancellation.' };
  }
  return cancelNotStarted({ _id: appointmentId }, { cancelReason, cancelledBy: 'staff' }, incomingToken);
};

/**
 * GET /appointments/stats
 * Visits per doctor in an inclusive date range, for the admin analytics page.
 */
export const getVisitStats = async ({ from, to }) => {
  if (!isValidDateString(from) || !isValidDateString(to)) {
    throw { status: 400, message: 'from and to are required (YYYY-MM-DD).' };
  }
  const count = (status) => ({ $sum: { $cond: [{ $eq: ['$status', status] }, 1, 0] } });
  const rows = await Appointment.aggregate([
    { $match: { date: { $gte: from, $lte: to } } },
    { $group: { _id: '$doctorId', completed: count('completed'), scheduled: count('scheduled'), cancelled: count('cancelled') } }
  ]);
  return rows.map(({ _id, ...counts }) => ({ doctorId: _id, ...counts }));
};

// ── Internal (service-to-service) ─────────────────────────────

/**
 * Cancel every upcoming scheduled appointment of a doctor who is being deactivated
 * (Bug 7). "Upcoming" = today (Addis Ababa) or later. Past and completed visits are
 * left untouched. Slots are not released: the doctor is unavailable.
 * @returns number of appointments cancelled
 */
export const cancelUpcomingForDoctor = async (doctorId, reason) => {
  const result = await Appointment.updateMany(
    { doctorId, status: 'scheduled', date: { $gte: clinicDate() } },
    {
      $set: {
        status: 'cancelled',
        cancelReason: reason || 'The doctor is no longer available. Please book with another doctor.',
        cancelledAt: new Date(),
        cancelledBy: 'system'
      }
    }
  );
  return result.modifiedCount;
};

/**
 * Cancel every upcoming appointment of an account (their own and their family's) and free the slots.
 * Called by user-service before a patient's account is deleted. Past and completed visits are kept.
 */
export const cancelUpcomingForPatient = async (patientId) => {
  const upcoming = await Appointment.find({ patientId, status: 'scheduled', date: { $gte: clinicDate() } }).select('_id').lean();
  let cancelledCount = 0;
  for (const { _id } of upcoming) {
    const cancelled = await cancelAndRelease({ _id }, { cancelReason: 'The patient deleted their account.', cancelledBy: 'system' }, null);
    if (cancelled) cancelledCount += 1;
  }
  return cancelledCount;
};

/** Which active appointment holds which slot, from a date onward. Used by clinic-service's slot repair job. */
export const getActiveSlotHolders = async (from) => {
  if (!isValidDateString(from)) {
    throw { status: 400, message: 'from is required (YYYY-MM-DD).' };
  }
  const active = await Appointment.find({ date: { $gte: from }, status: { $in: ACTIVE_STATUSES } }).select('slotId').lean();
  return active.map(({ _id, slotId }) => ({ slotId, appointmentId: String(_id) }));
};
