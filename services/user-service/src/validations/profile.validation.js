import { z } from 'zod';
import mongoose from 'mongoose';
import { addressFields, faydaId, healthDataConsent, medicalFields, nameFields } from './patientFields.js';

// Helper to validate MongoDB ObjectIDs in URL params
const objectIdSchema = z.string().refine((val) => mongoose.Types.ObjectId.isValid(val), {
  message: 'Invalid ID format',
});

const timeHHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be in HH:MM 24-hour format');
const weekDay = z.enum(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);

// PUT /update-profile (email is not accepted here: see POST /request-email-update)
export const updateProfileSchema = z.object({
  body: z.object({
    name: z.string().min(2, 'Name must be at least 2 characters').max(100).optional(),
    phoneNumber: z.string().min(9, 'Phone number is too short').max(20).optional(),
    gender: z.enum(['male', 'female', 'other']).optional(),
    address: z.string().min(2, 'Address is too short').optional(),
    birthDate: z.coerce.date().optional(),
    bloodType: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).optional(),
    allergies: z.array(z.string()).optional(),
    emergencyContact: z.object({
      name: z.string().min(2, 'Name is required').optional(),
      phoneNumber: z.string().min(9, 'Phone number is required').optional(),
      relationship: z.string().min(2, 'Relationship is required').optional(),
    }).optional(),
    medicalHistory: z.array(
      z.object({
        date: z.coerce.date(),
        description: z.string().min(2, 'Description is required'),
      })
    ).optional(),
    ...medicalFields,
    ...nameFields,
    ...addressFields,
    nationalId: faydaId,
    healthDataConsent,
    // Doctors only: forwarded to clinic-service
    bio: z.string().max(1000).optional(),
    yearsOfExperience: z.coerce.number().min(0).max(70).optional(),
    availableDays: z.array(weekDay).min(1).optional(),
    startTime: timeHHMM.optional(),
    endTime: timeHHMM.optional(),
    breakStart: timeHHMM.nullable().optional(),
    breakEnd: timeHHMM.nullable().optional(),
  }),
});

// POST /patient-profile
export const patientProfileSchema = z.object({
  body: z.object({
    bloodType: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).optional(),
    allergies: z.array(z.string()).optional(),
    emergencyContact: z.object({
      name: z.string().min(2, 'Name is required').optional(),
      phoneNumber: z.string().min(9, 'Phone number is required').optional(),
      relationship: z.string().min(2, 'Relationship is required').optional(),
    }).optional(),
    medicalHistory: z.array(
      z.object({
        date: z.coerce.date(),
        description: z.string().min(2, 'Description is required'),
      })
    ).optional(),
    ...medicalFields,
  }),
});

// GET /profile/:id
export const getProfileByIdSchema = z.object({
  params: z.object({
    id: objectIdSchema,
  }),
});

// POST /request-email-update
export const emailUpdateSchema = z.object({
  body: z.object({
    newEmail: z.string().trim().toLowerCase().email('Invalid email format'),
    currentpassword: z.string().min(1, 'Current password is required'),
  }),
});

// PATCH /admin/update-user-status/:id
export const adminUpdateStatusSchema = z.object({
  params: z.object({
    id: objectIdSchema,
  }),
  body: z.object({
    isActive: z.boolean({ error: 'isActive (true or false) is required' }),
  }),
});

// GET /getUsers (Admin filtering/pagination)
export const getUsersSchema = z.object({
  query: z.object({
    page: z.coerce.number().min(1).default(1),
    limit: z.coerce.number().min(1).max(100).default(10),
    role: z.enum(['patient', 'doctor', 'admin', 'receptionist', 'technician']).optional(),
    search: z.string().optional(),
  }),
});

// POST /me/guides: 'all', or a page path such as /admin/dashboard?tab=doctors
export const guideSchema = z.object({
  body: z.object({ guide: z.string().max(80).regex(/^(all|\/[a-z/-]+(\?tab=[a-z_]+)?)$/, 'Unknown guide') }),
});

// GET /admin/stats?from=&to=
const dateYMD = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Dates must be YYYY-MM-DD')
  .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid date');
export const patientStatsSchema = z.object({
  query: z.object({ from: dateYMD, to: dateYMD }),
});

// POST /admin/receptionist and /admin/technician
export const createStaffAccountSchema = z.object({
  body: z.object({
    name: z.string().min(2, 'Name must be at least 2 characters').max(100),
    email: z.string().email('Invalid email address'),
    phoneNumber: z.string().min(9, 'Phone number must be at least 9 characters'),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    gender: z.enum(['male', 'female', 'other']).optional(),
    address: z.string().optional(),
  }),
});


// POST /admin/doctor — admin creates a doctor login account + clinic profile in one step
export const createDoctorSchema = z.object({
  body: z.object({
    // Login account (user-service)
    name: z.string().min(2, 'Name must be at least 2 characters').max(100),
    email: z.string().email('Invalid email address'),
    phoneNumber: z.string().min(9, 'Phone number must be at least 9 characters'),
    password: z.string()
      .min(8, 'Password must be at least 8 characters long')
      .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
      .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
      .regex(/[0-9]/, 'Password must contain at least one number'),
    gender: z.enum(['male', 'female', 'other']).optional(),
    address: z.string().optional(),
    // Clinical profile (clinic-service)
    specialization: z.string().min(2, 'Specialization is required'),
    licenseNumber: z.string().min(3, 'License number is required'),
    yearsOfExperience: z.coerce.number().min(0).max(70).optional(),
    bio: z.string().max(1000).optional(),
    availableDays: z.array(weekDay).min(1, 'At least one working day is required'),
    startTime: timeHHMM,
    endTime: timeHHMM,
    breakStart: timeHHMM.optional(),
    breakEnd: timeHHMM.optional(),
  })
    .refine((d) => d.startTime < d.endTime, { message: 'endTime must be after startTime', path: ['endTime'] })
    .refine((d) => !!d.breakStart === !!d.breakEnd, { message: 'breakStart and breakEnd must be provided together', path: ['breakEnd'] })
    .refine((d) => !d.breakStart || (d.breakStart < d.breakEnd && d.breakStart >= d.startTime && d.breakEnd <= d.endTime), {
      message: 'Break must be inside the shift and breakEnd must be after breakStart', path: ['breakStart'],
    }),
});

// GET /staff/patients?search= — front desk patient lookup
export const searchPatientsSchema = z.object({
  query: z.object({
    search: z.string().trim().min(2, 'Type at least 2 characters to search').max(100),
  }),
});

// POST /staff/patients — front desk registers a walk-in patient (email optional)
export const registerWalkInPatientSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
    phoneNumber: z.string().trim().min(9, 'Phone number is required').max(20),
    gender: z.enum(['male', 'female', 'other']),
    email: z.string().trim().email('Invalid email address').optional().or(z.literal('')),
    address: z.string().trim().max(200).optional(),
    birthDate: z.coerce.date().optional(),
    ...nameFields,
    healthDataConsent,
  }),
});
