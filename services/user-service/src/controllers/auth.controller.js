import axios from 'axios';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../models/user-service.model.js';
import { identityUpdates } from '../utils/patientIdentity.js';
import redisClient from '../config/redis.js';
import sendVerificationEmail from '../utils/send-email.js';
import { verificationEmail, passwordResetEmail, emailChangeEmail } from '../utils/emailTemplates.js';
import { getClinicBrand } from '../utils/clinicBrand.js';
import { getClientUrl } from '../utils/clientUrl.js';
import { findByEmail } from '../utils/findByEmail.js';
import { closePatientAccount } from '../utils/closePatientAccount.js';
import { getCookieOptions } from '../utils/cookieConfig.js';
import { getJwtAccessSecret, getJwtRefreshSecret, signAccessToken, startSession } from '../utils/tokens.js';

const CLINIC_SERVICE_URL = process.env.CLINIC_SERVICE_URL || 'http://localhost:3002';
const APPOINTMENT_SERVICE_URL = (process.env.APPOINTMENT_SERVICE_URL || 'http://localhost:3003').replace(/\/+$/, '');

const createUser = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const { name, email, phoneNumber, address, password, gender, healthDataConsent } = req.body;
    // Never trust a client-supplied role on public signup — always create a patient.
    const role = 'patient';

    if (!name || !email || !phoneNumber || !address || !password || !gender) {
      await session.abortTransaction();
      session.endSession();
      return res.status(400).json({ message: 'All fields are required' });
    }

    // Check if user already exists
    const existingUser = await findByEmail(email, session);
    if (existingUser) {
      await session.abortTransaction();
      session.endSession();
      return res.status(400).json({ message: 'User with this email already exists' });
    }
    // Hash the password before saving
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const verificationToken = crypto.randomBytes(32).toString('hex');

    // Public base URL of this service (e.g. https://clinic-user-service.onrender.com).
    // Falls back to the host the request arrived on ('trust proxy' makes req.protocol correct behind Render).
    const publicApiBase = (process.env.USER_SERVICE_PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    const verificationUrl = `${publicApiBase}/api/users/verify/${verificationToken}`;

    // 2. Build the HTML template string right here inside your controller!
    const brand = await getClinicBrand();
    const subject = `Confirm your email address - ${brand.name}`;

    const htmlTemplate = verificationEmail({ name, verificationUrl, brand });

    const user = new User({
      name, email, phoneNumber, address, password: hashedPassword, role, verificationToken, gender,
      ...identityUpdates(req.body),
      ...(healthDataConsent ? { healthDataConsent: { acceptedAt: new Date(), recordedBy: 'patient' } } : {})
    });
    await user.save({ session });

    // Await the email send result
    const emailResult = await sendVerificationEmail(email, subject, htmlTemplate);

    // If the email failed (your util returns null on error), roll back the user creation
    if (!emailResult) {
      await session.abortTransaction();
      session.endSession();
      return res.status(500).json({
        success: false,
        message: 'Failed to send verification email. User creation was aborted.'
      });
    }

    await session.commitTransaction();
    session.endSession();

    res.status(201).json({ message: 'User created successfully' });
  } catch (error) {
    await session.abortTransaction();
    session.endSession();

    // Catch-all for database errors or unexpected crashes
    console.error(`❌ Error in registerUser controller: ${error.message}`);

    return res.status(500).json({
      success: false,
      message: 'Server Error, please try again later'
    });
  }
}

const verifyEmail = async (req, res) => {
  try {
    // 1. Extract the token out of the incoming URL path parameter
    const { token } = req.params;

    // 2. Search your MongoDB Atlas database for a user matching this token string
    const user = await User.findOne({ verificationToken: token });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired verification token'
      });
    }

    // 3. Flip their access switches and clear out the token field
    user.isVerified = true;
    user.verificationToken = undefined; // Clears the token out of the database so it can't be reused!
    await user.save();

    // 4. Redirect directly to frontend Login page!
    const frontendLoginUrl = `${getClientUrl()}/login?verified=true`;

    return res.redirect(frontendLoginUrl);

  } catch (error) {
    console.error(`❌ Error in verifyEmail: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Server Error' });
  }
}

const loginUser = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Check if user exists
    const user = await findByEmail(email);
    if (!user) {
      return res.status(400).json({ message: 'Invalid email or password' });
    }

    // Check if the password is correct
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid email or password' });
    }

    const isverified = user.isVerified;
    if (!isverified) {
      return res.status(403).json({ message: 'Please verify your email before logging in' });
    }

    if (user.isActive === false) {
      return res.status(403).json({ message: 'This account has been deactivated. Please contact the clinic administrator.' });
    }

    const accessToken = await startSession(user, res);

    // The refresh token travels only in the HttpOnly cookie; `user` is stripped of secrets by the model's toJSON
    return res.status(200).json({ message: 'Login successful', user, accessToken });
  } catch (error) {
    console.error(`❌ Error in loginUser: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Server Error' });
  }
}

const logoutUser = async (req, res) => {
  try {
    const refreshToken = req.cookies.refreshToken;
    let accessToken = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
      accessToken = authHeader.split(' ')[1];
    }

    // 1. Blacklist Access Token
    if (accessToken) {
      try {
        const decodedAccess = jwt.verify(accessToken, getJwtAccessSecret());
        if (decodedAccess.jti) {
          const remainingSeconds = decodedAccess.exp - Math.floor(Date.now() / 1000);
          if (remainingSeconds > 0) {
            await redisClient.set(`blacklist:${decodedAccess.jti}`, '1', { EX: remainingSeconds });
          }
        }
      } catch (err) {
        console.log("Access token decode skipped during logout");
      }
    }

    // 2. Blacklist Refresh Token & Remove from DB
    if (refreshToken) {
      try {
        const decodedRefresh = jwt.verify(refreshToken, getJwtRefreshSecret());

        await User.findByIdAndUpdate(decodedRefresh.userId, { refreshToken: null });

        if (decodedRefresh.jti) {
          const remainingSeconds = decodedRefresh.exp - Math.floor(Date.now() / 1000);
          if (remainingSeconds > 0) {
            await redisClient.set(`blacklist:${decodedRefresh.jti}`, '1', { EX: remainingSeconds });
          }
        }
      } catch (jwtError) {
        console.log("Refresh token decode skipped during logout execution");
      }
    }

    res.cookie('refreshToken', 'none', {
      expires: new Date(Date.now() + 5 * 1000),
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict'
    });

    return res.status(200).json({
      success: true,
      message: 'Logged out cleanly. Tokens revoked securely.'
    });
  } catch (error) {
    console.error(`❌ Logout Error: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
}

const refreshAccessToken = async (req, res) => {
  try {
    const refreshToken = req.cookies.refreshToken;
    if (!refreshToken) {
      return res.status(401).json({ message: 'Refresh token not found' });
    }

    let decoded;
    try {
      decoded = jwt.verify(refreshToken, getJwtRefreshSecret());
    } catch (err) {
      return res.status(403).json({ message: 'Invalid or expired refresh token' });
    }

    const user = await User.findById(decoded.userId);
    if (!user || user.refreshToken !== refreshToken) {
      return res.status(403).json({ message: 'Invalid refresh token' });
    }
    if (user.isActive === false) {
      return res.status(403).json({ message: 'This account has been deactivated.' });
    }

    const accessToken = signAccessToken(user);

    res.status(200).json({ accessToken });
  } catch (error) {
    console.error(`❌ Error in refreshAccessToken: ${error.message}`);
    res.status(500).json({ message: 'Server error during token refresh' });
  }
};

async function forgotPassword(req, res) {
  try {
    const email = req.body.email ? req.body.email.trim() : '';
    if (!email) {
      return res.status(400).json({ success: false, message: 'Email is required' });
    }

    // Same answer whether or not the account exists, so this form can't be used to find out who is a patient
    const reply = {
      success: true,
      message: 'If an account exists for this email, a password reset link has been sent.'
    };

    // Loaded before the lookup so both answers take about the same time
    const brand = await getClinicBrand();
    const user = await findByEmail(email);
    if (!user) {
      return res.status(200).json(reply);
    }
    const resetToken = crypto.randomBytes(32).toString('hex');
    user.resetPasswordToken = crypto.createHash('sha256').update(resetToken).digest('hex');
    user.resetPasswordExpires = Date.now() + 3600000; // 1 hour from now
    await user.save();
    const frontendUrl = `${getClientUrl()}/reset-password/${resetToken}`;

    // 6. Build the email template right here in the controller
    const subject = `Reset your password - ${brand.name}`;
    const userName = user.name || 'there';
    const htmlTemplate = passwordResetEmail({ userName, frontendUrl, brand });

    // 7. Fire the email using your generic Brevo helper!
    sendVerificationEmail(user.email, subject, htmlTemplate);

    return res.status(200).json(reply);

  } catch (error) {
    console.error(`❌ Error in forgotPassword: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Server Error' });
  }
}

const resetPassword = async (req, res) => {
  try {
    const { token } = req.params;
    const { password } = req.body;

    if (!password) {
      return res.status(400).json({ message: 'Password is required' });
    }
    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

    const user = await User.findOne({
      resetPasswordToken: hashedToken,
      resetPasswordExpires: { $gt: Date.now() }
    });

    if (!user) {
      return res.status(400).json({ message: 'Invalid or expired password reset token' });
    }

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(password, salt);

    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    user.refreshToken = null; // end every existing session: whoever had the old password is logged out
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Password reset successful! You can now log in with your new password.'
    });
  } catch (error) {
    console.error(`❌ Reset Password Error: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
}

const changePassword = async (req, res) => {
  try {

    const currentPassword = req.body.currentPassword || req.body.oldPassword;
    const { newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: 'Current and new password are required' });
    }

    const user = await User.findById(req.user.id).select('+password');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Current password is incorrect' });
    }
    const samePassword = await bcrypt.compare(newPassword, user.password);
    if (samePassword) {
      return res.status(400).json({ message: 'New password cannot be the same as the old one' });
    }
    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword, salt);

    // Replaces the stored refresh token, so other sessions can no longer be renewed.
    // The person changing the password stays logged in with the new session.
    const accessToken = await startSession(user, res);
    return res.status(200).json({ message: 'Password changed successfully', accessToken });
  } catch (error) {
    console.error(`❌ Change Password Controller Error: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
}

const requestEmailUpdate = async (req, res) => {
  try {
    const { newEmail, currentpassword } = req.body;
    const userId = req.user.id

    if (!newEmail || !currentpassword) {
      return res.status(400).json({ success: false, message: 'Please provide the new email and your current password.' });
    }

    const user = await User.findById(userId).select('+password')

    if (!user) {
      return res.status(400).json({
        success: false, message: 'the user doesnt exist'
      })
    }

    const isMatch = await bcrypt.compare(currentpassword, user.password);
    if (!isMatch) {
      return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
    }
    // 3. Check if the new email is already taken by another account
    const emailExists = await findByEmail(newEmail);
    if (emailExists && (emailExists.email === newEmail || !emailExists._id.equals(user._id))) {
      return res.status(400).json({ success: false, message: 'This email address is already registered to another account.' });
    }
    // 4. Generate a secure temporary token
    const rawUpdateToken = crypto.randomBytes(20).toString('hex');


    // 5. 🎯 FIX: Correctly define standalone variables for your MongoDB update query
    const hashedToken = crypto.createHash('sha256').update(rawUpdateToken).digest('hex');
    const tokenExpiry = Date.now() + 30 * 60 * 1000; // Expires in 30 minutes

    // 6. 🎯 FIX: Safely update the document directly in Atlas bypassing validation cascading
    await User.findByIdAndUpdate(userId, {
      $set: {
        emailUpdateToken: hashedToken,
        pendingEmail: newEmail,
        emailUpdateExpire: tokenExpiry
      }
    });

    // 6. Build the confirmation link pointing to your frontend layout
    const frontendUrl = `${getClientUrl()}/verify-email-update/${rawUpdateToken}`;

    // 7. Send the email notification via your Brevo helper
    const brand = await getClinicBrand();
    const subject = `Confirm your new email address - ${brand.name}`;
    const htmlTemplate = emailChangeEmail({ newEmail, frontendUrl, brand });

    await sendVerificationEmail(newEmail, subject, htmlTemplate);

    return res.status(200).json({
      success: true,
      message: 'Verification link sent to your new email inbox. Please confirm it to complete the update.'
    });

  } catch (error) {
    console.error(`❌ Request Email Update Error: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};

const confirmEmailUpdate = async (req, res) => {
  try {
    const { token } = req.params;

    // 1. Re-hash the incoming raw token from the URL parameters to match what is inside MongoDB
    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

    // 2. Query for the user holding this token whose expiry date is still valid
    const user = await User.findOne({
      emailUpdateToken: hashedToken,
      emailUpdateExpire: { $gt: Date.now() }
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired email update token.'
      });
    }

    // 3. Double check that the pending email wasn't taken while waiting for verification
    const emailExists = await findByEmail(user.pendingEmail);
    if (emailExists && !emailExists._id.equals(user._id)) {
      return res.status(400).json({ success: false, message: 'This new email address has already been claimed by another account.' });
    }

    // 4. 🎯 FIX: Perform the swap and clear the temporary fields directly in Atlas
    // This completely bypasses the strict schema validation cascading rules!
    await User.findByIdAndUpdate(user._id, {
      $set: {
        email: user.pendingEmail // Move the verified pending email to the primary email field
      },
      $unset: {
        pendingEmail: 1,       // $unset completely removes these temporary keys 
        emailUpdateToken: 1,   // from the document so your database stays clean
        emailUpdateExpire: 1
      }
    });

    return res.status(200).json({
      success: true,
      message: 'Your email address has been updated successfully! You can now log in using your new email.'
    });

  } catch (error) {
    console.error(`❌ Confirm Email Update Error: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};

const deleteMe = async (req, res) => {
  try {
    const { password } = req.body
    const userId = req.user.id

    if (!password) {
      return res.status(400).json({ message: 'Please provide your current password to confirm account deletion.' });
    }
    const user = await User.findById(userId).select('+password')

    if (!user) {
      return res.status(400).json({ message: 'User account not found.' })
    }
    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Incorrect password credentials. Deletion unauthorized.' });
    };
    const userRole = user.role;
    if (userRole === 'patient') {
      // Cancel upcoming visits first, so their times go back to the clinic. Visits that already took
      // place stay in the clinic's records.
      try {
        await axios.patch(
          `${APPOINTMENT_SERVICE_URL}/api/appointments/internal/patients/${userId}/cancel-upcoming`,
          {},
          { headers: { 'x-internal-service-secret': process.env.INTERNAL_SERVICE_SECRET || '' }, timeout: 15000 }
        );
      } catch (err) {
        console.error(`⚠️ Failed to cancel upcoming visits before account deletion: ${err.message}`);
        return res.status(502).json({
          success: false,
          message: 'Your upcoming appointments could not be cancelled, so your account was not deleted. Please try again shortly.'
        });
      }
      await closePatientAccount(user);
    }
    else if (userRole === 'doctor') {
      // Deactivate the clinic profile first (cancels open slots). Authenticated with the
      // internal service secret — never by forging an admin token.
      try {
        await axios.patch(
          `${CLINIC_SERVICE_URL}/api/clinics/internal/doctors/${userId}/deactivate`,
          {},
          { headers: { 'x-internal-service-secret': process.env.INTERNAL_SERVICE_SECRET || '' }, timeout: 5000 }
        );
        console.log(`✅ Doctor clinical profile deactivated in clinic-service for user ${userId}`);
      } catch (err) {
        // Abort: deleting the login while the doctor stays bookable would orphan patient bookings.
        console.error(`⚠️ Failed to deactivate doctor profile in clinic-service: ${err.message}`);
        return res.status(502).json({
          success: false,
          message: 'Could not deactivate your clinic schedule. Your account was not deleted; please try again or contact the clinic admin.'
        });
      }
    }
    if (userRole !== 'patient') await User.findByIdAndDelete(userId);
    // 5. 🧼 SESSION CLEAN-UP: Clear the HTTP-only JWT authentication cookie
    res.cookie('token', 'none', {
      expires: new Date(Date.now() + 10 * 1000), // Destroys cookie data within 10 seconds
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict'
    });

    return res.status(200).json({ success: true, message: 'Your account has been deleted.' });
  }
  catch (error) {
    console.error(`❌ Account Elimination Error: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};

export {
  createUser,
  verifyEmail,
  loginUser,
  logoutUser,
  refreshAccessToken,
  forgotPassword,
  resetPassword,
  changePassword,
  requestEmailUpdate,
  confirmEmailUpdate,
  deleteMe
};
