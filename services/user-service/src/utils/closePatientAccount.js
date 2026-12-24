import User from '../models/user-service.model.js';
import { setDisabledFlag } from './accountStatus.js';

/**
 * Delete a patient's login but keep the clinic's medical record: who the person is, their medical
 * profile and their family members' profiles stay, so doctors can still read the history of past visits.
 *
 * Everything used to log in or be contacted is removed. Email and phone become free, so the person
 * can register again (as a new account). The phone number is kept only as part of the record, to
 * tell patients with the same name apart. One update, so an account is never left half deleted.
 */
export const closePatientAccount = async (user) => {
  await User.updateOne({ _id: user._id }, {
    $set: {
      isActive: false,
      deletedAt: new Date(),
      deletedPhoneNumber: user.phoneNumber,
      email: `deleted-${user._id}@deleted.invalid`, // must stay unique; .invalid can never receive mail
      password: '!', // not a valid hash, so no password matches
      refreshToken: null
    },
    $unset: {
      phoneNumber: 1, profilePicture: 1, pendingEmail: 1, emailUpdateToken: 1, emailUpdateExpire: 1,
      verificationToken: 1, resetPasswordToken: 1, resetPasswordExpires: 1
    }
  });
  await setDisabledFlag(user._id, true); // other services stop accepting the current token
};
