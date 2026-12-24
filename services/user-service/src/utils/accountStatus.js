import redisClient from '../config/redis.js';

// Shared with clinic-service (same Redis): lets other services reject a disabled
// user's still-valid access token immediately instead of waiting for it to expire.
export const disabledUserKey = (userId) => `user:disabled:${userId}`;

// Must outlive the longest access token (JWT_ACCESS_EXPIRES_IN, 15m by default).
const DISABLED_FLAG_TTL_SECONDS = 24 * 60 * 60;

/** Tell the other services (through Redis) to reject, or accept again, this user's tokens. */
export const setDisabledFlag = async (userId, isDisabled) => {
  if (!redisClient?.isReady) return;
  try {
    if (isDisabled) await redisClient.set(disabledUserKey(userId), '1', { EX: DISABLED_FLAG_TTL_SECONDS });
    else await redisClient.del(disabledUserKey(userId));
  } catch (err) {
    console.warn(`⚠️ Could not update disabled-user flag in Redis for ${userId}: ${err.message}`);
  }
};

/**
 * Apply an active/inactive state to a user document and propagate it:
 *  - deactivating clears the stored refresh token, so the session cannot be renewed;
 *  - a Redis flag marks the user disabled for services that only verify the JWT.
 * Saves the user document.
 */
export const applyUserActiveState = async (user, isActive) => {
  user.isActive = isActive;
  if (!isActive) user.refreshToken = undefined;
  await user.save();
  await setDisabledFlag(user._id, !isActive);
};
