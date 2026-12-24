import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
    name: { 
        type: String, 
        required: true },
    // Patients: the parts `name` is built from (see utils/patientIdentity.js). Empty on older accounts.
    firstName: String,
    fatherName: String,
    grandfatherName: String,
    email: { 
        type: String, 
        required: true, 
        unique: true },
    password: { 
        type: String, 
        required: true },
    phoneNumber: {
        type: String,
        required: true
    },
    gender: {
        type: String,
        enum: ['male', 'female', 'other'],
        required: true
    },
    birthDate: {
        type: Date,
        required: false
    },  
    profilePicture: {
        type: String
    },
    role: {
        type: String,
        enum: ['patient', 'doctor', 'admin', 'receptionist', 'technician'],
        default: 'patient'
    },
    address:{
        type: String,
        required: true
    },
    // The parts `address` is built from
    region: String,
    zone: String,       // zone or sub-city
    woreda: String,
    kebele: String,
    houseNumber: String,
    nationalId: String, // Fayda ID, digits only
    // When the patient agreed to their health data being stored, and who recorded it
    healthDataConsent: {
        acceptedAt: Date,
        recordedBy: { type: String, enum: ['patient', 'staff'] }
    },
    pendingEmail: {
        type: String,
    },
    emailUpdateToken: {
        type: String,
    },
    emailUpdateExpire: {
        type: Date,
    },
    
    isActive: { 
        type: Boolean, 
        default: true },
    // Set when a patient deleted their account: the login is gone, the medical record is kept
    // (see utils/closePatientAccount.js). Such an account can never be reactivated.
    deletedAt: { type: Date, default: null },
    deletedPhoneNumber: String,
    isVerified: { 
        type: Boolean, 
        default: false
},
    verificationToken: { 
        type: String 
    },
    resetPasswordToken: String,
    resetPasswordExpires: Date,
    refreshToken: {
        type: String,
        default: null
    },
    // Page guides this person has seen (the paths are listed in frontend/src/lib/guides.js)
    seenGuides: { type: [String], default: undefined }
}, { timestamps: true });

// Credentials and one-time tokens must never leave the service. Stripping them here covers every
// response that serialises a user, including ones added later. (Code can still read them on the document.)
export const PRIVATE_USER_FIELDS = [
    'password', 'refreshToken', 'verificationToken',
    'resetPasswordToken', 'resetPasswordExpires',
    'emailUpdateToken', 'emailUpdateExpire'
];
userSchema.set('toJSON', {
    transform: (doc, ret) => {
        for (const field of PRIVATE_USER_FIELDS) delete ret[field];
        return ret;
    }
});

const User = mongoose.model("User", userSchema);

export default User;