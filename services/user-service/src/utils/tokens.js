import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { getCookieOptions } from './cookieConfig.js';

export const getJwtAccessSecret = () => {
  const secret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT access secret is not configured.');
  }
  return secret;
};

export const getJwtRefreshSecret = () => {
  const secret = process.env.JWT_REFRESH_SECRET || process.env.REFRESH_TOKEN_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT refresh secret is not configured.');
  }
  return secret;
};

const getJwtAccessExpiresIn = () => process.env.JWT_ACCESS_EXPIRES_IN || '15m';
const getJwtRefreshExpiresIn = () => process.env.JWT_REFRESH_EXPIRES_IN || '7d';

/** Short-lived token sent in the Authorization header. */
export const signAccessToken = (user, jti = crypto.randomUUID()) =>
  jwt.sign({ userId: user._id, role: user.role, jti }, getJwtAccessSecret(), { expiresIn: getJwtAccessExpiresIn() });

/**
 * Start a new session: store a fresh refresh token on the user (replacing, and so ending,
 * any earlier session) and set it as an HttpOnly cookie. The refresh token must never be
 * sent in a response body.
 * @returns the access token
 */
export const startSession = async (user, res) => {
  const jti = crypto.randomUUID();
  const refreshToken = jwt.sign({ userId: user._id, jti }, getJwtRefreshSecret(), { expiresIn: getJwtRefreshExpiresIn() });
  user.refreshToken = refreshToken;
  await user.save();
  res.cookie('refreshToken', refreshToken, { ...getCookieOptions(), maxAge: 7 * 24 * 60 * 60 * 1000 });
  return signAccessToken(user, jti);
};
