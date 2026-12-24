/**
 * READ-ONLY check. Cards used to keep their own copy of medical details; now only the profile in
 * user-service is used. This lists cards whose old copy has something the profile does not, so staff
 * can ask the patient. It cannot tell "the patient removed it" from "it never reached the profile",
 * so it copies nothing. Prints card numbers and field names only, never the medical values.
 *
 * Run from services/appointment-service, with both MONGO_URI values set (e.g. in the root .env):
 *   node scripts/checkOldCardData.js
 */
import '../src/config/loadEnv.js';
import mongoose from 'mongoose';

const { USER_SERVICE_MONGO_URI, APPOINTMENT_SERVICE_MONGO_URI } = process.env;
if (!USER_SERVICE_MONGO_URI || !APPOINTMENT_SERVICE_MONGO_URI) {
  console.error('❌ USER_SERVICE_MONGO_URI and APPOINTMENT_SERVICE_MONGO_URI are both required.');
  process.exit(1);
}

const same = (text) => String(text).toLowerCase().replace(/\s+/g, '');
const list = (value) => (Array.isArray(value) ? value : value ? [value] : []);

/** What the profile has for each field of the old card copy. */
const profileValues = (p) => ({
  bloodType: list(p?.bloodType),
  allergies: list(p?.allergies),
  chronicConditions: list(p?.chronicConditions),
  currentMedications: list(p?.medications).map((m) => [m.name, m.dosage].filter(Boolean).join(' ')),
  emergencyContactName: list(p?.emergencyContact?.name),
  emergencyContactPhone: list(p?.emergencyContact?.phoneNumber),
  emergencyContactRelationship: list(p?.emergencyContact?.relationship)
});

const [users, appointments] = await Promise.all(
  [USER_SERVICE_MONGO_URI, APPOINTMENT_SERVICE_MONGO_URI].map((uri) => mongoose.createConnection(uri).asPromise())
);
let checked = 0;
let found = 0;
try {
  for await (const card of appointments.collection('patientcards').find({})) {
    checked += 1;
    const profile = card.familyMemberId
      ? await users.collection('familymemberprofiles').findOne({ familyMemberId: card.familyMemberId })
      : await users.collection('patientprofiles').findOne({ user: card.patientId });
    const fields = Object.entries(profileValues(profile))
      .filter(([field, saved]) => list(card[field]).some((old) => !saved.map(same).includes(same(old))))
      .map(([field]) => field);
    if (fields.length > 0) {
      found += 1;
      console.log(`${card.cardNumber}: ${fields.join(', ')}`);
    }
  }
  console.log(`\nChecked ${checked} card(s). ${found} to confirm with the patient.`);
} finally {
  await Promise.all([users.close(), appointments.close()]);
}
