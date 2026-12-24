// models/PatientCard.model.js

import mongoose from 'mongoose';

const patientCardSchema = new mongoose.Schema(
  {
    // ── Identity ──────────────────────────────────────────────
    cardNumber: {
      type: String,
      required: [true, 'Card number is required'],
      unique: true,       // Format: CLN-2026-00001
      index: true
    },

    // The booking ACCOUNT (User _id in user-service). Shared by everyone in the family.
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'Patient ID is required']
    },

    // The PERSON this card belongs to: null = the account holder, otherwise the
    // FamilyMember _id from user-service. Every person gets their own card, so a
    // child's history, blood type and allergies are never mixed with the parent's.
    familyMemberId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null
    },

    // Medical details (allergies, blood type, medicines, emergency contact…) are NOT stored here.
    // user-service holds the only copy, read live by services/card.service.js. Cards created before
    // this change may still contain old copies in the database: never show them, they can be outdated.
    // (scripts/checkOldCardData.js lists the ones worth checking.)

    // ── Status ────────────────────────────────────────────────
    isActive: {
      type: Boolean,
      default: true
      // soft delete: set false instead of removing
    }
  },
  {
    timestamps: true      // adds createdAt and updatedAt automatically
  }
);

// One card per PERSON: (account, family member). familyMemberId null = account holder.
// Replaces the old unique index on patientId alone (see config/migrations.js).
patientCardSchema.index({ patientId: 1, familyMemberId: 1 }, { unique: true, name: 'patient_person_unique' });

// The fields a card may return. Always select these, so old medical copies are never read.
export const CARD_FIELDS = 'cardNumber patientId familyMemberId isActive createdAt updatedAt';

const PatientCard = mongoose.model('PatientCard', patientCardSchema);
export default PatientCard;