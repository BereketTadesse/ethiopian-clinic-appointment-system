import axios from 'axios';
import bcrypt from 'bcryptjs';
import { IGNORE_CASE } from '../utils/findByEmail.js';
import User from '../models/user-service.model.js';
import FamilyMember from '../models/family_members.model.js';
import { applyUserActiveState } from '../utils/accountStatus.js';

const CLINIC_SERVICE_URL = process.env.CLINIC_SERVICE_URL || 'http://localhost:3002';

const getUsers = async (req, res) => {
  try {
    // 1. Extract and sanitize Pagination Parameters (Provide fallback defaults)
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 20;
    const skip = (page - 1) * limit;

    // 2. Build the Dynamic Filtering Object
    const filterQuery = { deletedAt: null }; // patients who deleted their account are not listed

    // Filter by Role (e.g., ?role=doctor or ?role=patient)
    if (req.query.role) {
      filterQuery.role = req.query.role;
    }

    // Filter by City (Using a case-insensitive regex match for flexible search typing)
    if (req.query.city) {
      filterQuery.city = { $regex: req.query.city, $options: 'i' };
    }

    // Filter by Email Verification Flag (?isVerified=true)
    if (req.query.isVerified) {
      filterQuery.isVerified = req.query.isVerified === 'true';
    }

    // Filter by System Activity Flag (?isActive=true)
    if (req.query.isActive) {
      filterQuery.isActive = req.query.isActive === 'true';
    }

    // 3. Concurrently execute the database queries to drastically optimize performance
    const [users, totalCount] = await Promise.all([
      User.find(filterQuery)
        .select('-password') // 🔒 Always strip out private parameters
        .sort({ createdAt: -1 }) // Sort by newest records first
        .skip(skip)
        .limit(limit),
      User.countDocuments(filterQuery) // Gets total matching criteria count for frontend calculations
    ]);

    // 4. Build structural response payload containing metadata context indicators
    return res.status(200).json({
      success: true,
      count: users.length,
      totalCount, // 🎯 CRITICAL Requirement: Absolute historical tally matches criteria
      pagination: {
        currentPage: page,
        totalPages: Math.ceil(totalCount / limit),
        limit
      },
      data: users
    });

  } catch (error) {
    console.error(`❌ Paginated Listing Directory Error: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};

const adminUpdateUserStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { isActive } = req.body;

    // Role changes are intentionally NOT supported here: there is a single admin, doctors are
    // created via POST /admin/doctor and receptionists via POST /admin/receptionist.
    if (String(req.user._id) === String(id) && isActive === false) {
      return res.status(400).json({ success: false, message: 'You cannot deactivate your own admin account.' });
    }

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'Target user record not found.' });
    }
    if (user.deletedAt) {
      return res.status(400).json({ success: false, message: 'This patient deleted their account. It cannot be activated again.' });
    }

    await applyUserActiveState(user, isActive);

    const updatedUser = await User.findById(id).select('-password -refreshToken');
    return res.status(200).json({
      success: true,
      message: `User account ${isActive ? 'activated' : 'deactivated'} successfully.`,
      data: updatedUser
    });
  }
  catch (error) {
    console.error(`❌ Admin Status Modification Error: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
}

// Receptionists and laboratory technicians are plain login accounts, managed by the same three handlers.
// (Doctors also need a clinic profile: see createDoctor.) `label` is used in messages.

/**
 * @desc    Admin creates a staff login account with direct credentials
 * @route   POST /api/users/admin/receptionist, POST /api/users/admin/technician
 * @access  Private (Admin Only)
 */
const createStaffAccount = (role, label) => async (req, res) => {
  try {
    const { name, email, phoneNumber, password, gender, address } = req.body;

    if (!name || !email || !phoneNumber || !password) {
      return res.status(400).json({
        success: false,
        message: 'Name, email, phone number, and password are required.'
      });
    }

    // Check if user already exists with this email or phone
    const existing = await User.findOne({
      $or: [{ email: email.toLowerCase().trim() }, { phoneNumber: phoneNumber.trim() }]
    }).collation(IGNORE_CASE);

    if (existing) {
      return res.status(400).json({
        success: false,
        message: existing.email.toLowerCase() === email.toLowerCase().trim()
          ? 'An account with this email address already exists.'
          : 'An account with this phone number already exists.'
      });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const account = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      phoneNumber: phoneNumber.trim(),
      password: hashedPassword,
      gender: gender || 'female',
      address: address ? address.trim() : 'Addis Ababa, Ethiopia',
      role,
      isVerified: true, // Direct onboarding by admin: pre-verified
      isActive: true
    });

    const safeAccount = await User.findById(account._id).select('-password');

    return res.status(201).json({
      success: true,
      message: `${label} account created. They can sign in immediately.`,
      data: safeAccount
    });
  } catch (error) {
    console.error(`❌ Create ${label} Error: ${error.message}`);
    return res.status(500).json({ success: false, message: error.message || 'Internal Server Error' });
  }
};

/**
 * @desc    Admin lists all accounts with one staff role
 * @route   GET /api/users/admin/receptionists, GET /api/users/admin/technicians
 * @access  Private (Admin Only)
 */
const listStaffAccounts = (role, label) => async (req, res) => {
  try {
    const accounts = await User.find({ role })
      .select('-password')
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: accounts.length,
      data: accounts
    });
  } catch (error) {
    console.error(`❌ List ${label} Accounts Error: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};

/**
 * @desc    Admin suspends or reactivates a staff account
 * @route   PATCH /api/users/admin/receptionists/:id/toggle, PATCH /api/users/admin/technicians/:id/toggle
 * @access  Private (Admin Only)
 */
const toggleStaffAccount = (role, label) => async (req, res) => {
  try {
    const { id } = req.params;
    const account = await User.findOne({ _id: id, role });

    if (!account) {
      return res.status(404).json({ success: false, message: `${label} account not found.` });
    }

    await applyUserActiveState(account, !account.isActive);

    return res.status(200).json({
      success: true,
      message: `${label} has been ${account.isActive ? 'activated' : 'suspended'}.`,
      data: {
        _id: account._id,
        name: account.name,
        email: account.email,
        isActive: account.isActive
      }
    });
  } catch (error) {
    console.error(`❌ Toggle ${label} Status Error: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};

const createReceptionist = createStaffAccount('receptionist', 'Receptionist');
const getReceptionists = listStaffAccounts('receptionist', 'Receptionist');
const toggleReceptionistStatus = toggleStaffAccount('receptionist', 'Receptionist');
const createTechnician = createStaffAccount('technician', 'Laboratory technician');
const getTechnicians = listStaffAccounts('technician', 'Laboratory technician');
const toggleTechnicianStatus = toggleStaffAccount('technician', 'Laboratory technician');

/**
 * @desc    Admin creates a doctor: login account here + clinical profile in clinic-service.
 *          This is the ONLY way a doctor account can be created (public signup is patient-only).
 *          If the clinic-service step fails, the new user account is deleted again.
 * @route   POST /api/users/admin/doctor
 * @access  Private (Admin Only)
 */
const createDoctor = async (req, res) => {
  const {
    name, email, phoneNumber, password, gender, address,
    specialization, licenseNumber, yearsOfExperience, bio,
    availableDays, startTime, endTime, breakStart, breakEnd
  } = req.body;

  const normalizedEmail = email.toLowerCase().trim();
  const normalizedPhone = phoneNumber.trim();

  const existing = await User.findOne({ $or: [{ email: normalizedEmail }, { phoneNumber: normalizedPhone }] }).collation(IGNORE_CASE);
  if (existing) {
    return res.status(400).json({
      success: false,
      message: existing.email.toLowerCase() === normalizedEmail
        ? 'An account with this email address already exists.'
        : 'An account with this phone number already exists.'
    });
  }

  let doctorUser;
  try {
    const hashedPassword = await bcrypt.hash(password, await bcrypt.genSalt(10));
    doctorUser = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      phoneNumber: normalizedPhone,
      password: hashedPassword,
      gender: gender || 'other',
      address: address ? address.trim() : 'Addis Ababa, Ethiopia',
      role: 'doctor',
      isVerified: true, // Created directly by the admin: pre-verified
      isActive: true
    });
  } catch (error) {
    console.error(`❌ Create Doctor (user account) Error: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to create doctor account.' });
  }

  // Step 2: create the clinical profile in clinic-service, forwarding the admin's own token.
  try {
    const clinicResponse = await axios.post(
      `${CLINIC_SERVICE_URL}/api/clinics/createDoctorProfile`,
      {
        userId: doctorUser._id.toString(),
        specialization, licenseNumber, yearsOfExperience, bio,
        availableDays, startTime, endTime, breakStart, breakEnd
      },
      { headers: { Authorization: req.headers.authorization } }
    );

    const safeDoctor = await User.findById(doctorUser._id).select('-password');
    return res.status(201).json({
      success: true,
      message: 'Doctor account and clinical profile created. They can log in immediately.',
      data: { user: safeDoctor, doctorProfile: clinicResponse.data?.data }
    });
  } catch (error) {
    // Roll back so we never leave a doctor login without a clinic profile.
    await User.findByIdAndDelete(doctorUser._id).catch((rollbackErr) =>
      console.error(`❌ Rollback failed for doctor user ${doctorUser._id}: ${rollbackErr.message}`)
    );
    const status = error.response?.status;
    const clinicMessage = error.response?.data?.message;
    console.error(`❌ Create Doctor (clinic profile) Error: ${clinicMessage || error.message}`);
    return res.status(status && status < 500 ? status : 502).json({
      success: false,
      message: clinicMessage || 'Could not create the doctor clinic profile. Clinic service may be unavailable.'
    });
  }
};

const CLINIC_UTC_OFFSET = '+03:00'; // Addis Ababa, no daylight saving

/**
 * @desc    Admin analytics: patients and family members registered in a date range,
 *          by gender and age group
 * @route   GET /api/users/admin/stats?from=YYYY-MM-DD&to=YYYY-MM-DD (Addis Ababa dates, inclusive)
 * @access  Private (Admin Only)
 */
const getPatientStats = async (req, res) => {
  const { from, to } = req.query;
  const createdAt = {
    $gte: new Date(`${from}T00:00:00.000${CLINIC_UTC_OFFSET}`),
    $lte: new Date(`${to}T23:59:59.999${CLINIC_UTC_OFFSET}`)
  };

  const [accounts, members] = await Promise.all([
    User.find({ role: 'patient', createdAt }).select('gender birthDate').lean(),
    // The account holder's own "self" record is the same person as the account
    FamilyMember.find({ isSelf: { $ne: true }, isActive: { $ne: false }, createdAt }).select('gender dateOfBirth').lean()
  ]);

  const people = [
    ...accounts.map((a) => ({ gender: a.gender, born: a.birthDate })),
    ...members.map((m) => ({ gender: m.gender, born: m.dateOfBirth }))
  ];

  const gender = { male: 0, female: 0, other: 0 };
  const age = { children: 0, adults: 0, seniors: 0, unknown: 0 };
  const now = new Date();
  for (const { gender: g, born } of people) {
    gender[g in gender ? g : 'other'] += 1;
    if (!born) {
      age.unknown += 1;
      continue;
    }
    const hadBirthday = now.getMonth() > born.getMonth() || (now.getMonth() === born.getMonth() && now.getDate() >= born.getDate());
    const years = now.getFullYear() - born.getFullYear() - (hadBirthday ? 0 : 1);
    age[years < 15 ? 'children' : years < 50 ? 'adults' : 'seniors'] += 1;
  }

  return res.status(200).json({
    success: true,
    data: { from, to, total: people.length, accounts: accounts.length, familyMembers: members.length, gender, age }
  });
};

export {
  getPatientStats,
  getUsers,
  adminUpdateUserStatus,
  createReceptionist,
  getReceptionists,
  toggleReceptionistStatus,
  createTechnician,
  getTechnicians,
  toggleTechnicianStatus,
  createDoctor
};
