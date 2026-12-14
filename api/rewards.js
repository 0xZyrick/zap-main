import { bodyOf, endpoint } from './_privy.js';
import { syncRewardClaims, validateRewardClaims } from './_rewards.js';

export default endpoint(async (req, res, { userId }) => {
  const body = bodyOf(req);
  const claims = validateRewardClaims(body?.claims);
  const rewards = await syncRewardClaims(userId, claims);
  return res.status(200).json({ rewards });
});
