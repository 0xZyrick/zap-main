import { privy, walletsOf, endpoint } from '../_privy.js';

export default endpoint(async (_req, res, { userId }) => {
  const w = (await walletsOf(userId))[0]
    ?? await privy.wallets().create({ chain_type: 'starknet', owner: { user_id: userId }, idempotency_key: `starknet-${userId}` });
  res.status(200).json({ walletId: w.id, publicKey: w.public_key });
});
