import { privy, walletIdOf, endpoint } from '../_privy.js';

/** Server-managed wallet (no owner): signing needs no user JWT. Each player's wallet id is kept on their Privy user. */
export default endpoint(async (_req, res, { userId }) => {
  const { id, metadata } = await walletIdOf(userId);
  let w;
  if (id) w = await privy.wallets().get(id);
  else {
    w = await privy.wallets().create({ chain_type: 'starknet', idempotency_key: `starknet-managed-${userId}` });
    await privy.users().setCustomMetadata(userId, { custom_metadata: { ...metadata, starknetWalletId: w.id } });
  }
  res.status(200).json({ walletId: w.id, publicKey: w.public_key });
});
