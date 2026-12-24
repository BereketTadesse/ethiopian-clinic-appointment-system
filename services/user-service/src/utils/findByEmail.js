import User from '../models/user-service.model.js';

// Compares text without regard to upper/lower case
export const IGNORE_CASE = { locale: 'en', strength: 2 };

/**
 * Finds an account by email, ignoring capital letters. New accounts are stored in lowercase, but
 * older ones may contain capitals, and two old accounts may differ only by case. The address
 * exactly as typed therefore wins, so each of those people still reaches their own account.
 */
export const findByEmail = async (email, session = null) => {
  const typed = email.trim();
  const exact = await User.findOne({ email: typed }).session(session);
  if (exact) return exact;
  const matches = await User.find({ email: typed }).collation(IGNORE_CASE).session(session);
  return matches.find((user) => user.email === typed.toLowerCase()) || matches[0] || null;
};
