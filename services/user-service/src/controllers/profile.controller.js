import axios from 'axios';
import { v2 as cloudinary } from 'cloudinary';
import User from '../models/user-service.model.js';
import PatientProfile from '../models/PatientProfile.js';
import { pick } from '../utils/pick.js';
import { identityUpdates } from '../utils/patientIdentity.js';

const CLINIC_SERVICE_URL = process.env.CLINIC_SERVICE_URL || 'http://localhost:3002';

// The only fields a request may write. Ownership fields such as `user` are deliberately absent.
const PATIENT_PROFILE_FIELDS = ['bloodType', 'allergies', 'emergencyContact', 'medicalHistory', 'medications', 'chronicConditions', 'pastSurgeries', 'pregnancyStatus'];
// Account details shown with a patient profile. The profile form needs all of them: a missing
// value would be shown as its default and then saved over the real one.
const ACCOUNT_FIELDS = 'name email phoneNumber role profilePicture gender address birthDate createdAt '
  + 'firstName fatherName grandfatherName region zone woreda kebele houseNumber nationalId healthDataConsent deletedAt';
const DOCTOR_CLINICAL_FIELDS = ['bio', 'yearsOfExperience', 'availableDays', 'startTime', 'endTime', 'breakStart', 'breakEnd'];

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

const uploadProfile = async (req, res) => {
  try {
    const userId = req.user.id;
    const userRole = req.user.role;
    let profilePictureURL

    if (req.file) {
      // Convert the memory buffer of the image into a format Cloudinary understands
      const base64File = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;

      const uploadResponse = await cloudinary.uploader.upload(base64File, {
        folder: 'ethio_clinic_avatars', // Saves avatars to a dedicated folder
        resource_type: 'image'
      });

      profilePictureURL = uploadResponse.secure_url;
    }

    const extraDetails = req.body || {};

    // Update core User details if provided in onboarding
    const coreUpdates = {};
    if (profilePictureURL) coreUpdates.profilePicture = profilePictureURL;
    if (extraDetails.address) coreUpdates.address = extraDetails.address;
    if (extraDetails.gender) coreUpdates.gender = extraDetails.gender;
    if (extraDetails.birthDate) coreUpdates.birthDate = extraDetails.birthDate;

    if (Object.keys(coreUpdates).length > 0) {
      await User.findByIdAndUpdate(userId, { $set: coreUpdates }, { new: true });
    }

    let detailedProfile;

    if (userRole === 'patient') {
      // fields expected here from user input: address, birthDate, gender, emergencyContact
      detailedProfile = await PatientProfile.findOneAndUpdate(
        { user: userId },
        { $set: pick(extraDetails, PATIENT_PROFILE_FIELDS) },
        { new: true, upsert: true, runValidators: true } // upsert creates the document if this is their first time onboarding!
      ).populate('user', ACCOUNT_FIELDS);

    } else if (['doctor', 'admin', 'receptionist', 'technician'].includes(userRole)) {
      // For staff, core onboarding details are saved on User model.
      detailedProfile = await User.findById(userId).select('-password');
    } else {
      return res.status(400).json({ success: false, message: 'Invalid role assignment for onboarding.' });
    }

    // 3. PHASE 3: Send back the unified payload response
    return res.status(200).json({
      success: true,
      message: 'Onboarding profile data and picture saved successfully!',
      data: detailedProfile
    });

  } catch (error) {
    console.error(`❌ Unified Onboarding Error: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};

const updateProfile = async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;

    // 1. Fetch the user from MongoDB Atlas to safely determine their role flag
    const fullUser = await User.findById(userId);
    if (!fullUser) {
      return res.status(404).json({ success: false, message: 'User account not found.' });
    }
    const userRole = fullUser.role;

    // =========================================================
    // PHASE 1: SPLIT & UPDATE COMMON USER ROW (REGISTRATION DATA)
    // =========================================================
    const coreUpdateFields = identityUpdates(req.body, fullUser); // name and address, with their parts
    // Email is not editable here: it needs POST /request-email-update, which verifies the new address.
    if (req.body.phoneNumber) coreUpdateFields.phoneNumber = req.body.phoneNumber;
    if (req.body.gender) coreUpdateFields.gender = req.body.gender;
    if (req.body.birthDate) coreUpdateFields.birthDate = req.body.birthDate;
    if (req.body.nationalId !== undefined) coreUpdateFields.nationalId = req.body.nationalId;
    // Keep the date of the first agreement
    if (req.body.healthDataConsent && !fullUser.healthDataConsent?.acceptedAt) {
      coreUpdateFields.healthDataConsent = { acceptedAt: new Date(), recordedBy: 'patient' };
    }

    // Handle profile picture binary file upload via Cloudinary stream pipeline
    if (req.file) {
      const base64File = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;
      const uploadResponse = await cloudinary.uploader.upload(base64File, {
        folder: 'ethio_clinic_avatars',
        resource_type: 'image'
      });
      coreUpdateFields.profilePicture = uploadResponse.secure_url;
    }

    // Save changes to the core identity registry table if any changes were requested
    if (Object.keys(coreUpdateFields).length > 0) {
      await User.findByIdAndUpdate(userId, { $set: coreUpdateFields }, { new: true });
    }

    // =========================================================
    // PHASE 2: SPLIT & UPDATE CUSTOM PROFILE ROW (CLINICAL DATA)
    // =========================================================
    let detailedProfile;

    // Route remaining specialized data fields into correct collection rows based on role
    if (userRole === 'patient') {
      detailedProfile = await PatientProfile.findOneAndUpdate(
        { user: userId },
        { $set: pick(req.body, PATIENT_PROFILE_FIELDS) },
        { new: true, upsert: true, runValidators: true } // upsert: true builds the row if it doesn't exist yet!
      ).populate('user', ACCOUNT_FIELDS);

    } else if (userRole === 'doctor') {
      // Forward clinical details to Clinic Service if the doctor updated any clinical attributes
      const clinicalDetails = pick(req.body, DOCTOR_CLINICAL_FIELDS);
      const incomingToken = req.headers.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.split(' ')[1]
        : (req.cookies?.token || null);

      if (incomingToken && Object.keys(clinicalDetails).length > 0) {
        try {
          await axios.patch(
            `${CLINIC_SERVICE_URL}/api/clinics/me`,
            clinicalDetails,
            {
              headers: {
                Authorization: `Bearer ${incomingToken}`
              }
            }
          );
        } catch (clinicErr) {
          console.error(`⚠️ Failed to forward doctor clinical updates to clinic-service: ${clinicErr.message}`);
        }
      }

      detailedProfile = await User.findById(userId).select('-password');
    } else if (['admin', 'receptionist', 'technician'].includes(userRole)) {
      detailedProfile = await User.findById(userId).select('-password');
    } else {
      return res.status(400).json({ success: false, message: 'Invalid role structural setup for profiles.' });
    }

    // =========================================================
    // PHASE 3: UNIFIED CLIENT PAYLOAD DELIVERY
    // =========================================================
    return res.status(200).json({
      success: true,
      message: 'Core registration parameters and clinical profile attributes updated concurrently!',
      data: detailedProfile
    });

  } catch (error) {
    console.error(`❌ Complete Synchronized Update Error: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};

const createPatientProfile = async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;

    // 1. Fetch user to verify they are a patient
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User account not found.' });
    }
    
    if (user.role !== 'patient') {
      return res.status(403).json({ success: false, message: 'Only patients can create a patient profile.' });
    }

    // 2. Check if a profile already exists to prevent duplicates
    const existingProfile = await PatientProfile.findOne({ user: userId });
    if (existingProfile) {
      return res.status(400).json({ success: false, message: 'Patient profile already exists. Use the update endpoint to modify it.' });
    }

    // 3. Create the new profile with the provided medical data
    const newProfile = new PatientProfile({
      ...pick(req.body, PATIENT_PROFILE_FIELDS),
      user: userId // always the logged-in patient, never taken from the request
    });

    await newProfile.save();

    // 4. Populate and return the newly created profile
    const populatedProfile = await PatientProfile.findById(newProfile._id)
      .populate('user', ACCOUNT_FIELDS);

    return res.status(201).json({
      success: true,
      message: 'Patient profile created successfully!',
      data: populatedProfile
    });

  } catch (error) {
    console.error(`❌ Create Patient Profile Error: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};

const getProfileById = async (req, res) => {
  try {
    const targetUserId = req.params.id;

    // 🔒 Access control: a user may read their own profile; clinical staff may read any
    // (doctors need patient history, admin/reception manage records). Everyone else is denied.
    const requesterId = String(req.user._id || req.user.id);
    const isSelf = requesterId === String(targetUserId);
    const isClinicalStaff = ['admin', 'receptionist', 'doctor'].includes(req.user.role);
    if (!isSelf && !isClinicalStaff) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: you can only view your own profile.'
      });
    }

    // 1. Find the core user row first to find out what their role is
    // 🔒 select('-password') guarantees the hashed password never leaks into the network response
    const coreUser = await User.findById(targetUserId).select('-password');

    if (!coreUser) {
      return res.status(404).json({
        success: false,
        message: 'No user account found matching that ID.'
      });
    }

    const userRole = coreUser.role;
    let combinedProfileData;

    // 🔒 Authorization check: If target is a patient, only the patient themself, clinical staff, or internal service may view their medical profile
    if (userRole === 'patient') {
      const requesterId = req.user?._id?.toString() || req.user?.id?.toString();
      const requesterRole = req.user?.role;
      const isSelf = requesterId && requesterId === targetUserId.toString();
      const isStaff = ['admin', 'doctor', 'receptionist'].includes(requesterRole);
      const isInternal = Boolean(
        process.env.INTERNAL_SERVICE_SECRET &&
        req.headers['x-internal-service-secret'] === process.env.INTERNAL_SERVICE_SECRET
      );

      if (!isSelf && !isStaff && !isInternal) {
        return res.status(403).json({
          success: false,
          message: 'Access Denied: You do not have permission to view this medical profile.'
        });
      }
    }

    // 2. Fetch specialized data from the matching collection based on their role flag
    if (userRole === 'patient') {
      combinedProfileData = await PatientProfile.findOne({ user: targetUserId })
        .populate('user', ACCOUNT_FIELDS);

      // Safe Fallback: If they haven't filled out profile forms yet, return an empty layout object wrapper
      if (!combinedProfileData) {
        combinedProfileData = {
          user: coreUser,
          address: "",
          birthDate: null,
          gender: "",
          emergencyContact: {}
        };
      }

    } else if (userRole === 'doctor') {
      let clinicDetails = null;
      try {
        const clinicServiceResponse = await axios.get(
          `${CLINIC_SERVICE_URL}/api/clinics/getAllDoctors/${targetUserId}`
        );
        if (clinicServiceResponse.data && clinicServiceResponse.data.success) {
          clinicDetails = clinicServiceResponse.data.data;
        }
      } catch (err) {
        console.error(`⚠️ Failed to fetch doctor clinical details: ${err.message}`);
      }

      combinedProfileData = {
        user: coreUser,
        specialization: clinicDetails?.specialization || "",
        licenseNumber: clinicDetails?.licenseNumber || "",
        yearsOfExperience: clinicDetails?.yearsOfExperience || clinicDetails?.experience || 0,
        bio: clinicDetails?.bio || "",
        availableDays: clinicDetails?.availableDays || [],
        startTime: clinicDetails?.startTime || "",
        endTime: clinicDetails?.endTime || "",
        breakStart: clinicDetails?.breakStart || null,
        breakEnd: clinicDetails?.breakEnd || null,
        isAcceptingPatients: clinicDetails?.isAcceptingPatients ?? true,
        isActive: clinicDetails?.isActive ?? true
      };
    } else {
      // Fallback for Admin accounts who only have the common User details
      return res.status(200).json({ success: true, data: { user: coreUser } });
    }

    // 3. Return the fully populated profile record back to the frontend
    return res.status(200).json({
      success: true,
      data: combinedProfileData
    });

  } catch (error) {
    // Catch invalid MongoDB ObjectIDs cast errors safely
    if (error.name === 'CastError') {
      return res.status(400).json({ success: false, message: 'Invalid User ID format sent to server.' });
    }
    console.error(`❌ Fetch Profile By ID Error: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};

const getPublicDoctorAccountById = async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .select('name email phoneNumber gender address profilePicture role isActive');

    if (!user || user.isActive === false || user.role !== 'doctor') {
      return res.status(404).json({
        success: false,
        message: 'Public doctor account details not found.'
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        user: {
          name: user.name,
          email: user.email,
          phoneNumber: user.phoneNumber,
          gender: user.gender,
          address: user.address,
          profilePicture: user.profilePicture
        }
      }
    });
  } catch (error) {
    if (error.name === 'CastError') {
      return res.status(400).json({ success: false, message: 'Invalid User ID format sent to server.' });
    }

    console.error(`Public Doctor Account Fetch Error: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};

export {
  uploadProfile,
  updateProfile,
  createPatientProfile,
  getProfileById,
  getPublicDoctorAccountById
};
