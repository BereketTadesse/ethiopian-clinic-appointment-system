import mongoose from 'mongoose';
import Slot from '../models/slot.model.js';
import { removeIfClosed } from '../utils/slotOpenings.js';

export const getDoctorAvailableSlots = async (req, res) => {
  try {
    const doctorId = req.params.id || req.query.doctorId; // Extracted directly from path /:id or query (?doctorId=...)
    const { date } = req.query;     // Extracted from the query string (?date=...)

    // 1. Check that doctorId is provided
    if (!doctorId) {
      return res.status(400).json({
        success: false,
        message: 'Validation Error: Doctor ID is required (either in path or ?doctorId=...).'
      });
    }

    // Guard against non-ObjectId inputs (e.g. dummy frontend IDs like 'doc-1')
    if (!mongoose.Types.ObjectId.isValid(doctorId)) {
      return res.status(200).json({
        success: true,
        count: 0,
        data: []
      });
    }

    // 2. Check that the date parameter is provided
    if (!date) {
      return res.status(400).json({
        success: false,
        message: 'Validation Error: Please provide a valid target date query parameter (?date=YYYY-MM-DD).'
      });
    }

    // 3. Query the database to find matching records
    // CRITICAL: Filter only for status: 'available' as specified by the requirements document!
    const availableSlots = await Slot.find({
      doctorId,
      date,
      status: 'available'
    }).sort({ startTime: 1 }); // Sorted chronologically (e.g., 08:00, 08:40)

    // 4. Return the clean list to the patient frontend
    return res.status(200).json({
      success: true,
      count: availableSlots.length,
      data: availableSlots
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve available doctor time slots.',
      error: error.message
    });
  }
};


// Every status change below is ONE conditional update, so the check and the write cannot be
// separated by another request: of two simultaneous attempts, exactly one matches.

// Appointment ids come from the request body: accept plain strings only, never query operators.
const asId = (value) => (typeof value === 'string' && value ? value : null);

const slotIdFrom = (req) => req.params.id || req.body?.slotId || req.body?.id;

/** Reserve an open slot. Repeating the call for the same appointment succeeds (safe to retry). */
const lockSlot = (slotId, appointmentId) =>
  Slot.findOneAndUpdate(
    { _id: slotId, $or: [{ status: 'available' }, { status: 'booked', appointmentId }] },
    { $set: { status: 'booked', appointmentId } },
    { returnDocument: 'after' }
  );

/**
 * Free a booked slot. When the caller says which appointment it is releasing, the slot is only
 * freed if that appointment holds it, so a late or repeated release cannot free someone else's booking.
 * ('PENDING_SAVE' was written by an older version of appointment-service.)
 */
const freeSlot = async (slotId, appointmentId) => {
  const slot = await Slot.findOneAndUpdate(
    { _id: slotId, status: 'booked', ...(appointmentId ? { appointmentId: { $in: [appointmentId, 'PENDING_SAVE'] } } : {}) },
    { $set: { status: 'available', appointmentId: null } },
    { returnDocument: 'after' }
  );
  if (slot) await removeIfClosed(slot);
  return slot;
};

const notFound = (res) => res.status(404).json({ success: false, message: 'Time slot record not found.' });

export const updateSlotStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const appointmentId = asId(req.body.appointmentId);

    if (!['available', 'booked'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid slot status value.' });
    }
    if (status === 'booked' && !appointmentId) {
      return res.status(400).json({ success: false, message: 'appointmentId is required to book a slot.' });
    }

    let slot = status === 'booked' ? await lockSlot(id, appointmentId) : await freeSlot(id, appointmentId);
    if (!slot) {
      const current = await Slot.findById(id);
      if (!current) return notFound(res);
      const alreadyFree = status === 'available' && current.status === 'available';
      if (!alreadyFree) {
        return res.status(409).json({
          success: false,
          message: status === 'booked'
            ? `Conflict: Slot is not available (${current.status}).`
            : `Conflict: Slot cannot be released (${current.status}${current.status === 'booked' ? ' by another appointment' : ''}).`
        });
      }
      slot = current;
    }

    return res.status(200).json({
      success: true,
      message: `Slot status updated successfully to ${status}.`,
      data: slot
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to modify slot status.', error: error.message });
  }
};

export const blockSlots = async (req, res) => {
  try {
    const { doctorId, date, startTime, endTime } = req.body;
    // Usually the slot has already been generated: block it if it is open.
    let slot = await Slot.findOneAndUpdate(
      { doctorId: String(doctorId), date: String(date), startTime: String(startTime), status: 'available' },
      { $set: { status: 'blocked' } },
      { returnDocument: 'after' }
    );
    if (!slot) slot = await Slot.create({ doctorId, date, startTime, endTime, status: 'blocked' });
    return res.status(200).json({
      success: true,
      message: 'Slot blocked successfully',
      data: slot
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: 'Conflict: This slot is already booked or blocked.' });
    }
    return res.status(500).json({ success: false, message: 'Failed to block slot.', error: error.message });
  }
};

export const cancelBlockedSlot = async (req, res) => {
  try {
    const id = slotIdFrom(req);
    if (!id) {
      return res.status(400).json({ success: false, message: 'Time slot ID is required.' });
    }
    const slot = await Slot.findOneAndUpdate(
      { _id: String(id), status: 'blocked' },
      { $set: { status: 'available' } },
      { returnDocument: 'after' }
    );
    if (!slot) {
      if (!(await Slot.exists({ _id: String(id) }))) return notFound(res);
      return res.status(409).json({ success: false, message: 'Slot is not blocked.' });
    }
    await removeIfClosed(slot);
    return res.status(200).json({
      success: true,
      message: 'Slot cancelled successfully',
      data: slot
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to cancel slot.', error: error.message });
  }
};

export const bookslots = async (req, res) => {
  try {
    const slotId = String(req.body.slotId);
    const appointmentId = asId(req.body.appointmentId);
    if (!appointmentId) {
      return res.status(400).json({ success: false, message: 'appointmentId is required to book a slot.' });
    }
    const slot = await lockSlot(slotId, appointmentId);
    if (!slot) {
      if (!(await Slot.exists({ _id: slotId }))) return notFound(res);
      return res.status(400).json({ success: false, message: 'Slot is not available.' });
    }
    return res.status(200).json({
      success: true,
      message: 'Slot booked successfully',
      data: slot
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to book slot.', error: error.message });
  }
};

export const releaseSlot = async (req, res) => {
  try {
    const id = slotIdFrom(req);
    if (!id) {
      return res.status(400).json({ success: false, message: 'Time slot ID is required.' });
    }
    const slot = await freeSlot(String(id), asId(req.body?.appointmentId));
    if (!slot) {
      if (!(await Slot.exists({ _id: String(id) }))) return notFound(res);
      return res.status(400).json({ success: false, message: 'Slot is not booked by this appointment.' });
    }
    return res.status(200).json({
      success: true,
      message: 'Slot released successfully',
      data: slot
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to release slot.', error: error.message });
  }
};

/**
 * @desc    Admin analytics: how much of each doctor's offered time was booked in a date range
 * @route   GET /api/clinics/admin/slot-stats?from=YYYY-MM-DD&to=YYYY-MM-DD (inclusive)
 * @access  Private (Admin Only)
 */
export const getSlotStats = async (req, res) => {
  const { from, to } = req.query;
  const isDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (!isDate(from) || !isDate(to)) {
    return res.status(400).json({ success: false, message: 'from and to (YYYY-MM-DD) are required.' });
  }
  const rows = await Slot.aggregate([
    { $match: { date: { $gte: from, $lte: to }, status: { $in: ['available', 'expired', 'booked'] } } },
    { $group: { _id: '$doctorId', offered: { $sum: 1 }, booked: { $sum: { $cond: [{ $eq: ['$status', 'booked'] }, 1, 0] } } } }
  ]);
  return res.status(200).json({
    success: true,
    data: rows.map((r) => ({ doctorId: String(r._id), offered: r.offered, booked: r.booked }))
  });
};

export const triggerExpiredSlotCleanup = async (req, res) => {
  try {
    const { cleanExpiredSlots } = await import('../cron/slotCron.js');
    const cleanedCount = await cleanExpiredSlots();
    return res.status(200).json({
      success: true,
      message: `Expired slot cleanup completed. Marked ${cleanedCount} unbooked slot(s) from past dates as 'expired'.`,
      cleanedCount
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to execute expired slot cleanup',
      error: error.message
    });
  }
};
