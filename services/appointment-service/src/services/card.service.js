import PatientCard, { CARD_FIELDS } from '../models/patientCard.model.js';
import axios from 'axios';
import Counter from '../models/counter.model.js';
import { clinicYear } from '../utils/time.js';
import { userClient } from './userClient.service.js';

const USER_SERVICE_URL = (process.env.USER_SERVICE_URL || 'https://clinic-user-service.onrender.com').replace(/\/+$/, '').replace(/\/api\/users$/, '');


const pad5 = (n) => String(n).padStart(5, '0');

/**
 * Issue the next card number for the current (Addis Ababa) year: CLN-YYYY-NNNNN.
 * Race-safe: the number comes from an atomic $inc on a counter document, so two
 * first-time patients booking at the same moment always get different numbers.
 */
const generateCardNumber = async (now = new Date()) => {
  const year = clinicYear(now);
  const counterId = `card:${year}`;

  // Make sure the counter is never behind cards that already exist (cards issued
  // before this counter existed, or restored data). $max only ever raises it.
  const latest = await PatientCard.findOne({ cardNumber: new RegExp(`^CLN-${year}-\\d+$`) })
    .sort({ cardNumber: -1 })
    .select('cardNumber')
    .lean();
  const highestIssued = latest ? Number(latest.cardNumber.split('-')[2]) : 0;

  try {
    await Counter.updateOne({ _id: counterId }, { $max: { seq: highestIssued } }, { upsert: true });
  } catch (err) {
    // Two requests upserting the brand-new counter at once: one wins, the other just retries.
    if (err.code !== 11000) throw err;
    await Counter.updateOne({ _id: counterId }, { $max: { seq: highestIssued } });
  }

  const counter = await Counter.findOneAndUpdate(
    { _id: counterId },
    { $inc: { seq: 1 } },
    { returnDocument: 'after' }
  );
  return `CLN-${year}-${pad5(counter.seq)}`;
};

/**
 * Find the card of one PERSON — the account holder (familyMemberId null) or one of their
 * family members — or create it on that person's first booking.
 * Race-safe: the unique (patientId, familyMemberId) index lets only one card be created
 * if the same person books twice at the same moment; the other request reuses it.
 */
const findOrCreateCard = async (patientId, familyMemberId = null) => {
  const person = { patientId, familyMemberId: familyMemberId || null };
  const existing = await PatientCard.findOne({ ...person, isActive: true });
  if (existing) return existing;

  try {
    return await PatientCard.create({ ...person, cardNumber: await generateCardNumber() });
  } catch (err) {
    if (err.code === 11000 && err.keyPattern?.patientId) {
      return PatientCard.findOne(person);
    }
    throw err;
  }
};

// ── Reading the master medical data from user-service ─────────────────────────

const userHeaders = (incomingToken) => ({
  ...(incomingToken ? { Authorization: `Bearer ${incomingToken}` } : {}),
  ...(process.env.INTERNAL_SERVICE_SECRET ? { 'x-internal-service-secret': process.env.INTERNAL_SERVICE_SECRET } : {})
});

const medicationText = (m) => (typeof m === 'string' ? m : [m.name, m.dosage].filter(Boolean).join(' '));

/** A user-service medical profile as the card's flat fields. Every field is present, so "nothing recorded" is explicit. */
const profileToCardFields = (profile) => ({
  bloodType: profile?.bloodType || null,
  allergies: profile?.allergies || [],
  chronicConditions: profile?.chronicConditions || [],
  currentMedications: (profile?.medications || []).map(medicationText),
  pastSurgeries: profile?.pastSurgeries || [],
  pregnancyStatus: profile?.pregnancyStatus || null,
  emergencyContactName: profile?.emergencyContact?.name || null,
  emergencyContactPhone: profile?.emergencyContact?.phoneNumber || null,
  emergencyContactRelationship: profile?.emergencyContact?.relationship || null
});

/**
 * Who the card belongs to + their medical profile, from user-service.
 * Family member cards use THAT member's own profile, never the account holder's.
 * @returns null if the person no longer exists; throws if user-service cannot be reached
 */
const fetchPerson = async (card, incomingToken) => {
  if (card.familyMemberId) {
    const member = await userClient.getFamilyMember(String(card.familyMemberId));
    if (!member) return null;
    return {
      identity: { fullName: member.fullName, relationship: member.relationship, phoneNumber: member.phoneNumber },
      profile: member.profile
    };
  }

  const res = await axios.get(`${USER_SERVICE_URL}/api/users/profile/${card.patientId}`, {
    headers: userHeaders(incomingToken),
    timeout: 5000
  });
  // GET /profile/:id for a patient returns the PatientProfile in `data`, with the account in `data.user`
  const profile = res.data?.data;
  if (!profile?.user) throw new Error('unexpected answer from user-service');
  const account = profile.user;
  return {
    identity: { fullName: account.name, relationship: 'self', phoneNumber: account.phoneNumber, email: account.email },
    profile
  };
};

/**
 * The card with the person's live details from user-service.
 * `medicalStatus` is 'loaded', or 'unavailable' when they could not be read. In that case there are
 * no medical fields at all: the reader must say so, and never show it as "no allergies recorded".
 */
const withPersonDetails = async (card, incomingToken) => {
  try {
    const person = await fetchPerson(card, incomingToken);
    if (person) {
      return { ...card, ...person.identity, ...profileToCardFields(person.profile), medicalStatus: 'loaded' };
    }
  } catch (apiError) {
    console.error(`⚠️ Could not load medical details for card ${card.cardNumber}: ${apiError.message}`);
  }
  return { ...card, medicalStatus: 'unavailable' };
};

const findCard = (filter) => PatientCard.findOne({ ...filter, isActive: true }).select(CARD_FIELDS).lean();

/** The card of the account holder (familyMemberId null) or of one of their family members. */
const findCardByPatientId = async (patientId, incomingToken, familyMemberId = null) => {
  const card = await findCard({ patientId, familyMemberId: familyMemberId || null });
  return card && withPersonDetails(card, incomingToken);
};

/** All cards under one account (the holder's and each family member's), without medical details. */
const findCardsForAccount = async (patientId) =>
  PatientCard.find({ patientId, isActive: true }).select(CARD_FIELDS).sort({ familyMemberId: 1, createdAt: 1 }).lean();

const findCardByCardNumber = async (cardNumber, incomingToken) => {
  const card = await findCard({ cardNumber });
  return card && withPersonDetails(card, incomingToken);
};

const CONTACT_FIELDS = { emergencyContactName: 'name', emergencyContactPhone: 'phoneNumber', emergencyContactRelationship: 'relationship' };

/** Card-shaped changes as a user-service profile update. `current` is the person's saved profile. */
const toProfileUpdate = (changes, current) => {
  const update = {};
  for (const key of ['bloodType', 'allergies', 'chronicConditions']) {
    if (changes[key] !== undefined) update[key] = changes[key];
  }
  if (changes.currentMedications !== undefined) {
    if (!Array.isArray(changes.currentMedications) || changes.currentMedications.some((m) => typeof m !== 'string')) {
      throw { status: 400, message: 'currentMedications must be a list of texts.' };
    }
    // The card shows "name dosage" as one text: keep the separate parts of medicines that did not change
    const saved = new Map((current?.medications || []).map((m) => [medicationText(m), { name: m.name, ...(m.dosage && { dosage: m.dosage }) }]));
    update.medications = changes.currentMedications.map((text) => saved.get(text) || { name: text });
  }
  if (Object.keys(CONTACT_FIELDS).some((key) => changes[key] !== undefined)) {
    // user-service replaces the whole contact, so keep the parts that were not sent
    const contact = Object.entries(CONTACT_FIELDS).map(([key, field]) =>
      [field, changes[key] !== undefined ? changes[key] : current?.emergencyContact?.[field]]);
    update.emergencyContact = Object.fromEntries(contact.filter(([, value]) => value));
  }
  return update;
};

/**
 * Update the medical background of ONE person, in their profile in user-service (the only copy):
 *  - account holder -> PUT /api/users/update-profile
 *  - family member  -> PATCH (or POST if none yet) /api/users/family-member-profile/:id
 * Both use the patient's own token, so user-service enforces that they own the profile.
 */
const updateCardBackground = async (patientId, updateData, incomingToken, familyMemberId = null) => {
  const card = await findCard({ patientId, familyMemberId: familyMemberId || null });
  if (!card) return null;

  const headers = { Authorization: `Bearer ${incomingToken}` };
  try {
    const person = await fetchPerson(card, incomingToken);
    const update = toProfileUpdate(updateData || {}, person?.profile);
    if (Object.keys(update).length > 0) {
      if (familyMemberId) {
        const url = `${USER_SERVICE_URL}/api/users/family-member-profile/${familyMemberId}`;
        try {
          await axios.patch(url, update, { headers, timeout: 5000 });
        } catch (err) {
          if (err.response?.status !== 404) throw err;
          await axios.post(url, update, { headers, timeout: 5000 }); // first medical profile for this member
        }
      } else {
        await axios.put(`${USER_SERVICE_URL}/api/users/update-profile`, update, { headers, timeout: 5000 });
      }
    }
  } catch (error) {
    const status = error.status || error.response?.status;
    console.error(`❌ Failed to save medical details in User Service: ${error.response?.data?.message || error.message}`);
    // A rejected value is the caller's to fix; anything else means nothing was saved
    if (status >= 400 && status < 500) throw { status, message: error.response?.data?.message || error.message };
    throw { status: 503, message: 'The medical details could not be saved right now. Please try again in a moment.' };
  }

  return withPersonDetails(card, incomingToken);
};

export {
  generateCardNumber,
  findOrCreateCard,
  updateCardBackground,
  findCardByPatientId,
  findCardsForAccount,
  findCardByCardNumber
};
