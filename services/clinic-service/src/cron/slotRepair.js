import cron from 'node-cron';
import axios from 'axios';
import Slot from '../models/slot.model.js';
import { removeIfClosed } from '../utils/slotOpenings.js';
import { clinicDate, clinicTime } from '../utils/clinicTime.js';

const APPOINTMENT_SERVICE_URL = (process.env.APPOINTMENT_SERVICE_URL || 'http://localhost:3003').replace(/\/+$/, '');

// A booking locks its slot a moment before its appointment is saved. Slots changed this recently
// may belong to a booking still in progress, so they are left for the next run.
const SETTLE_MS = 10 * 60 * 1000;

/** Map of slotId -> id of the active appointment holding it. Throws unless the answer is complete. */
const fetchSlotHolders = async (from) => {
  const { data } = await axios.get(`${APPOINTMENT_SERVICE_URL}/api/appointments/internal/active-slots`, {
    params: { from },
    headers: { 'x-internal-service-secret': process.env.INTERNAL_SERVICE_SECRET || '' },
    timeout: 30000 // the service may need time to wake up
  });
  // Never treat an unexpected answer as "no appointments": that would free every booked slot
  if (data?.success !== true || !Array.isArray(data.data)) throw new Error('unexpected answer from appointment-service');
  return new Map(data.data.map((h) => [h.slotId, h.appointmentId]));
};

/**
 * Make upcoming slots agree with appointment-service, which decides who is booked:
 *  - booked, but no active appointment holds it  -> open it again
 *  - open, or tagged with the wrong appointment  -> book it for the appointment that holds it
 * Fixes slots left behind when a service stopped or a call failed in the middle of a booking or
 * cancellation. Each write only applies if the slot is unchanged since it was read.
 */
export const repairSlots = async () => {
  const today = clinicDate();
  // Slots are read before appointments, so a booking finishing in between is seen as held
  const slots = await Slot.find({
    status: { $in: ['available', 'booked'] },
    updatedAt: { $lt: new Date(Date.now() - SETTLE_MS) },
    $or: [{ date: { $gt: today } }, { date: today, startTime: { $gt: clinicTime() } }]
  }).select('doctorId date startTime endTime status appointmentId updatedAt').lean();
  const holders = await fetchSlotHolders(today);

  const result = { freed: 0, booked: 0 };
  for (const slot of slots) {
    const holder = holders.get(String(slot._id));
    const isCorrect = holder ? slot.status === 'booked' && slot.appointmentId === holder : slot.status === 'available';
    if (isCorrect) continue;

    const { modifiedCount } = await Slot.updateOne(
      { _id: slot._id, status: slot.status, updatedAt: slot.updatedAt },
      { $set: holder ? { status: 'booked', appointmentId: holder } : { status: 'available', appointmentId: null } }
    );
    if (modifiedCount && !holder) await removeIfClosed(slot);
    result[holder ? 'booked' : 'freed'] += modifiedCount;
  }
  if (result.freed || result.booked) {
    console.log(`🔧 [Slot Repair] Freed ${result.freed} slot(s) and re-booked ${result.booked} to match appointments.`);
  }
  return result;
};

const runRepair = () => repairSlots().catch((err) => console.error(`❌ [Slot Repair] Skipped: ${err.message}`));

/** Run now (catches up after downtime), then every hour. */
export const initSlotRepairScheduler = () => {
  cron.schedule('30 * * * *', runRepair, { timezone: 'Africa/Addis_Ababa' });
  runRepair();
};
