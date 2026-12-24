import { z } from 'zod';

// Rules shared by sign-up, the profile, walk-in registration and family members.
const shortText = (max = 60) => z.string().trim().max(max).optional();
const namePart = (label) => z.string().trim().min(2, `${label} must be at least 2 characters`).max(50).optional();

export const nameFields = {
  firstName: namePart('Name'),
  fatherName: namePart("Father's name"),
  grandfatherName: shortText(50), // may be blank: not everyone uses one
};

export const addressFields = {
  region: shortText(),
  zone: shortText(), // zone or sub-city
  woreda: shortText(),
  kebele: shortText(),
  houseNumber: shortText(30),
};

// Fayda number: 12 digits, or the 16-digit number printed on the card. Spaces and dashes are ignored; blank clears it.
export const faydaId = z.string()
  .transform((value) => value.replace(/[\s-]/g, ''))
  .refine((value) => value === '' || /^(\d{12}|\d{16})$/.test(value), 'Fayda ID must be 12 or 16 digits')
  .optional();

export const healthDataConsent = z.literal(true, { error: 'Consent must be accepted' }).optional();

const textList = z.array(z.string().trim().min(1).max(200)).max(50).optional();
export const medicalFields = {
  chronicConditions: textList,
  pastSurgeries: textList,
  pregnancyStatus: z.enum(['not_pregnant', 'pregnant', 'breastfeeding']).nullable().optional(),
  medications: z.array(
    z.object({
      name: z.string().trim().min(2, 'Medication name is required').max(200),
      dosage: z.string().trim().max(200).optional(),
    })
  ).max(50).optional(),
};
