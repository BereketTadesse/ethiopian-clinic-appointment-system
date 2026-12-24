import User from '../models/user-service.model.js';

/**
 * @desc    Which page guides the signed-in person has already seen
 * @route   GET /api/users/me/guides
 * @access  Private
 */
const getSeenGuides = (req, res) => res.status(200).json({ success: true, data: req.user.seenGuides || [] });

/**
 * @desc    Remember that a page guide was seen, so it is not shown again. 'all' turns every guide off.
 * @route   POST /api/users/me/guides   { guide }
 * @access  Private
 */
const markGuideSeen = async (req, res) => {
  const user = await User.findByIdAndUpdate(req.user._id, { $addToSet: { seenGuides: req.body.guide } }, { new: true });
  return res.status(200).json({ success: true, data: user.seenGuides });
};

export { getSeenGuides, markGuideSeen };
