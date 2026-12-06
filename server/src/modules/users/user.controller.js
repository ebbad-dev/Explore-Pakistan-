import { User } from './user.model.js';
import { ok } from '../../utils/apiResponse.js';
import { asyncHandler } from '../../middleware/errorHandler.js';

export const getMe = asyncHandler(async (req, res) => {
  ok(res, req.user.toJSON());
});

export const updateMe = asyncHandler(async (req, res) => {
  const { name, profile } = req.body;

  // Built field-by-field from the already-validated, allowlisted body —
  // never `$set: req.body` — so there is no path from client input to a
  // protected field (role, accountStatus, passwordHash, email, tokens),
  // even if the Zod schema were ever loosened by mistake.
  const update = {};
  if (name !== undefined) update.name = name;
  if (profile !== undefined) {
    for (const [key, value] of Object.entries(profile)) {
      if (value !== undefined) update[`profile.${key}`] = value;
    }
  }

  const updated = await User.findByIdAndUpdate(req.user._id, { $set: update }, { new: true, runValidators: true });
  ok(res, updated.toJSON(), 'Profile updated.');
});
