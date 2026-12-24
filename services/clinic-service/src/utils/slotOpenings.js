import Slot from '../models/slot.model.js';
import Doctor from '../models/doctor.model.js';
import Holiday from '../models/holiday.model.js';
import { clinicDate } from './clinicTime.js';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** Would this slot be offered now: clinic open, doctor working that day, and inside their hours? */
const isWithinSchedule = async ({ doctorId, date, startTime, endTime }) => {
  if (await Holiday.exists({ date, isClosed: true })) return false;

  const doctor = await Doctor.findById(String(doctorId)).lean();
  if (!doctor || !doctor.isActive || !doctor.isAcceptingPatients) return false;
  if (doctor.leaves?.some((l) => l.status === 'approved' && date >= l.startDate && date <= l.endDate)) return false;

  const dayName = DAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
  if (!doctor.availableDays.some((d) => d.toLowerCase() === dayName)) return false;
  if (startTime < doctor.startTime || endTime > doctor.endTime) return false;
  const { breakStart, breakEnd } = doctor;
  return !(breakStart && breakEnd && startTime < breakEnd && endTime > breakStart);
};

/**
 * Call after a slot was made available again (cancelled booking, unblocked). If the clinic is closed
 * or the doctor no longer works at that time, the slot is removed so nobody can book it. It is
 * generated again if the holiday or leave is removed. Past slots are kept as history.
 * Checked after freeing, so a holiday or leave added at the same moment is never missed.
 */
export const removeIfClosed = async (slot) => {
  if (slot.date < clinicDate() || (await isWithinSchedule(slot))) return;
  await Slot.deleteOne({ _id: slot._id, status: 'available' });
};
