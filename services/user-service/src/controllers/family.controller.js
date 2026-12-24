import mongoose from 'mongoose';
import FamilyMember from '../models/family_members.model.js';
import FamilyMemberProfile from '../models/family_member_profile.model.js';
import { pick } from '../utils/pick.js';

// The only fields a request may write on a medical profile
const MEDICAL_FIELDS = ['bloodType', 'allergies', 'emergencyContact', 'medicalHistory', 'medications', 'chronicConditions', 'pastSurgeries', 'pregnancyStatus'];

const createFamilyMember = async (req, res) => {
  try {
    const { fullName, dateOfBirth, gender, relationship, phoneNumber, nationalId } = req.body;

    const member = new FamilyMember({
      accountId: req.user._id,
      fullName,
      dateOfBirth,
      gender,
      relationship,
      phoneNumber,
      nationalId,
      isSelf: false
    });

    await member.save();
    res.status(201).json({ member });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const updateFamilyMember = async (req, res) => {
  try {
    const memberId = req.params.id || req.params.memberId;

    // ✅ Only pick fields that were actually sent in the request
    const allowedFields = ['fullName', 'dateOfBirth', 'gender', 'relationship', 'phoneNumber', 'nationalId'];
    const updates = {};
    allowedFields.forEach(field => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });

    const member = await FamilyMember.findOneAndUpdate(
      { _id: memberId, accountId: req.user._id },
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!member) {
      return res.status(404).json({ message: 'Family member not found' });
    }

    res.status(200).json({ member });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const getAllFamilyMembers = async (req, res) => {
  try {
    const members = await FamilyMember.find({ accountId: req.user._id, isActive: { $ne: false } });

    res.status(200).json({ count: members.length, members });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const getOneFamilyMember = async (req, res) => {
  try {
    const memberId = req.params.id || req.params.memberId;
    const member = await FamilyMember.findOne({
      _id: memberId,
      accountId: req.user._id   // ensures it belongs to this user
    });

    if (!member) {
      return res.status(404).json({ message: 'Family member not found' });
    }

    res.status(200).json({ member });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const deleteFamilyMember = async (req, res) => {
  try {
    const memberId = req.params.id || req.params.memberId;

    const member = await FamilyMember.findOneAndUpdate({
      _id: memberId,
      accountId: req.user._id
    }, { $set: { isActive: false } }, { new: true });

    if (!member) {
      return res.status(404).json({ message: 'Family member not found' });
    }

    res.status(200).json({ message: 'Family member deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const createFamilyMemberProfile = async (req, res) => {
  try {
    const familyMemberId = req.params.familyMemberId;

    // 1. Verify family member exists and belongs to the user
    const member = await FamilyMember.findOne({ _id: familyMemberId, accountId: req.user._id });
    if (!member) {
      return res.status(404).json({ success: false, message: 'Family member not found or access denied.' });
    }

    // 2. Check if profile already exists
    const existingProfile = await FamilyMemberProfile.findOne({ familyMemberId });
    if (existingProfile) {
      return res.status(400).json({ success: false, message: 'Medical profile already exists for this family member.' });
    }

    // 3. Create the profile
    const profile = new FamilyMemberProfile({
      ...pick(req.body, MEDICAL_FIELDS),
      familyMemberId // the member whose ownership was checked above, never taken from the request body
    });

    await profile.save();
    return res.status(201).json({ success: true, data: profile });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const getFamilyMemberProfile = async (req, res) => {
  try {
    const familyMemberId = req.params.familyMemberId;

    // 1. Verify family member exists and belongs to the user
    const member = await FamilyMember.findOne({ _id: familyMemberId, accountId: req.user._id });
    if (!member) {
      return res.status(404).json({ success: false, message: 'Family member not found or access denied.' });
    }

    // 2. Fetch the profile
    const profile = await FamilyMemberProfile.findOne({ familyMemberId });
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Medical profile not found.' });
    }

    return res.status(200).json({ success: true, data: profile });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const updateFamilyMemberProfile = async (req, res) => {
  try {
    const familyMemberId = req.params.familyMemberId;

    // 1. Verify family member exists and belongs to the user
    const member = await FamilyMember.findOne({ _id: familyMemberId, accountId: req.user._id });
    if (!member) {
      return res.status(404).json({ success: false, message: 'Family member not found or access denied.' });
    }

    // 2. Update the profile
    const profile = await FamilyMemberProfile.findOneAndUpdate(
      { familyMemberId },
      { $set: pick(req.body, MEDICAL_FIELDS) },
      { new: true, runValidators: true }
    );

    if (!profile) {
      return res.status(404).json({ success: false, message: 'Medical profile not found.' });
    }

    return res.status(200).json({ success: true, data: profile });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * @desc    Internal: one family member with its medical profile. Used by appointment-service
 *          to verify that a booking's family member belongs to the booking account, and to
 *          show that person's own blood type / allergies on their patient card.
 * @route   GET /api/users/internal/family-members/:id
 * @access  Internal services only (x-internal-service-secret)
 */
const getFamilyMemberInternal = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ success: false, message: 'Family member not found.' });
    }
    const member = await FamilyMember.findById(id).lean();
    if (!member) {
      return res.status(404).json({ success: false, message: 'Family member not found.' });
    }
    const profile = await FamilyMemberProfile.findOne({ familyMemberId: id }).lean();

    return res.status(200).json({
      success: true,
      data: {
        _id: member._id,
        accountId: member.accountId,
        isSelf: member.isSelf,
        fullName: member.fullName,
        relationship: member.relationship,
        gender: member.gender,
        dateOfBirth: member.dateOfBirth,
        phoneNumber: member.phoneNumber,
        isActive: member.isActive !== false,
        profile: profile
          ? {
              bloodType: profile.bloodType || null,
              allergies: profile.allergies || [],
              chronicConditions: profile.chronicConditions || [],
              medications: profile.medications || [],
              pastSurgeries: profile.pastSurgeries || [],
              pregnancyStatus: profile.pregnancyStatus || null,
              emergencyContact: profile.emergencyContact || {}
            }
          : null
      }
    });
  } catch (error) {
    console.error(`❌ Internal family member lookup error: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};

export {
  createFamilyMember,
  updateFamilyMember,
  getAllFamilyMembers,
  getOneFamilyMember,
  deleteFamilyMember,
  createFamilyMemberProfile,
  getFamilyMemberProfile,
  updateFamilyMemberProfile,
  getFamilyMemberInternal
};
