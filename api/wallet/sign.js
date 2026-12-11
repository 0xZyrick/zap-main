import { privy, walletsOf, bodyOf, endpoint } from '../_privy.js';

export default endpoint(async (req, res, { token, userId }) => {
  const { walletId, hash } = bodyOf(req);
  if (typeof walletId !== 'string' || !/^0x[0-9a-fA-F]{1,64}$/.test(hash ?? '')) return res.status(400).json({ error: 'walletId and hash are required' });
  if (!(await walletsOf(userId)).some(w => w.id === walletId)) return res.status(403).json({ error: 'Not your wallet' });
  const { signature } = await privy.wallets().rawSign(walletId, { params: { hash }, authorization_context: { user_jwts: [token] } });
  res.status(200).json({ signature });
});
