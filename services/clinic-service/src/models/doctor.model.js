import mongoose from 'mongoose';
import { clinicDate, clinicTime } from '../utils/clinicTime.js';

const doctorSchema = new mongoose.Schema(
  {
    _id: {
      type: String, // Stores the unique User ID string from User Service as the primary key
      required: [true, 'User ID link from User Service is required']
    },
    specialization: {
      type: String,
      required: [true, 'Medical specialization department is required'], // e.g., 'General Practitioner', 'Pediatrics', 'Dental'
      trim: true
    },
    licenseNumber: {
      type: String,
      required: [true, 'Medical practice license number is required'],
      unique: true,
      trim: true
    },
    yearsOfExperience: {
      type: Number,
      default: 0
    },
    bio: {
      type: String,
      default: ''
    },
    
    // 🕒 Shift Availability (Assigned by Admin, used by your Slot Algorithm)
    availableDays: {
      type: [String], // e.g., ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
      required: [true, 'Doctor weekly working days are required']
    },
    startTime: {
      type: String, // Stored as 'HH:MM' (24hr), e.g., '08:30'
      required: [true, 'Shift start time is required']
    },
    endTime: {
      type: String, // Stored as 'HH:MM' (24hr), e.g., '17:30'
      required: [true, 'Shift end time is required']
    },
    breakStart: {
      type: String, // Lunch break start, e.g., '12:30'
      default: null
    },
    breakEnd: {
      type: String, // Lunch break end, e.g., '13:30'
      default: null
    },

    // 🚦 System Toggles
    isAcceptingPatients: {
      type: Boolean,
      default: true
    },
    isActive: {
      type: Boolean,
      default: true // Set to false for a soft-delete to keep historical cards intact
    },

    // 🏖️ Doctor Leaves & Absence Periods (Requested by Doctor, Approved/Rejected by Admin)
    leaves: [
      {
        startDate: {
          type: String, // 'YYYY-MM-DD'
          required: [true, 'Leave start date is required']
        },
        endDate: {
          type: String, // 'YYYY-MM-DD'
          required: [true, 'Leave end date is required']
        },
        reason: {
          type: String,
          default: 'Scheduled Leave / Absence'
        },
        status: {
          type: String,
          enum: ['pending', 'approved', 'rejected', 'cancelled', 'terminated'],
          default: 'pending' // When doctor submits, it starts as 'pending' for admin review
        },
        adminNotes: {
          type: String,
          default: ''
        },
        reviewedBy: {
          type: String,
          default: null
        },
        reviewedAt: {
          type: Date,
          default: null
        },
        terminatedAt: {
          type: Date,
          default: null
        },
        terminatedBy: {
          type: String,
          default: null
        },
        terminationReason: {
          type: String,
          default: ''
        },
        createdAt: {
          type: Date,
          default: Date.now
        }
      }
    ]
  },
  { 
    timestamps: true 
  }
);

// ============================================================
// 🪝 MONGOOSE CASCADE HOOKS
// ============================================================

/**
 * PRE-SAVE HOOK — Detect deactivation before the write hits the DB.
 *
 * `this.isModified()` is only available in pre-hooks, so we snapshot
 * the deactivation intent here and carry it as a temporary instance
 * flag (_wasDeactivated) for the post-save hook to consume.
 */
doctorSchema.pre('save', function () {
  // Flag is true only when isActive is being explicitly changed TO false
  this._wasDeactivated = this.isModified('isActive') && this.isActive === false;
});

/**
 * POST-SAVE HOOK — Remove the doctor's upcoming slots once the deactivation is persisted.
 *
 * We use mongoose.model('Slot') instead of a top-level import to avoid a
 * circular dependency (both models live in the same service and are fully
 * registered before any hook fires at runtime).
 *
 * Slots are deleted rather than marked, so they can be generated again if the doctor is
 * reactivated (the unique doctor/date/time index would otherwise reject the new ones).
 * Future booked slots go too: callers cancel those appointments before deactivating.
 * Past slots are kept as history.
 */
doctorSchema.post('save', async function (doc) {
  if (!doc._wasDeactivated) return; // Nothing to do if isActive wasn't changed to false

  try {
    const Slot = mongoose.model('Slot');
    const today = clinicDate();

    const result = await Slot.deleteMany({
      doctorId: doc._id,
      $or: [
        { status: { $in: ['available', 'reserved'] }, date: { $gte: today } },
        { status: 'booked', date: { $gt: today } },
        { status: 'booked', date: today, startTime: { $gt: clinicTime() } }
      ]
    });

    console.log(
      `🔄 Cascade: ${result.deletedCount} upcoming slot(s) removed for deactivated doctor ${doc._id}`
    );
  } catch (err) {
    // Log but do NOT throw — the Doctor save already succeeded.
    console.error(
      `⚠️ Slot cascade failed for doctor ${doc._id}: ${err.message}`
    );
  }
});

const Doctor = mongoose.model('Doctor', doctorSchema);
export default Doctor;