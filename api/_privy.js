/** Shared helpers for the wallet functions. Files starting with "_" are not exposed as endpoints by Vercel. */
import { PrivyClient } from '@privy-io/node';

const { PRIVY_APP_ID, PRIVY_APP_SECRET } = process.env;
export const privy = PRIVY_APP_ID && PRIVY_APP_SECRET ? new PrivyClient({ appId: PRIVY_APP_ID, appSecret: PRIVY_APP_SECRET }) : null;

const fail = (status, message) => Object.assign(new Error(message), { status });

/** Who is asking, from the Privy access token. */
async function signedIn(req) {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
  if (!token) throw fail(401, 'Sign in first');
  try { const { user_id } = await privy.utils().auth().verifyAccessToken(token); return { token, userId: user_id }; }
  catch { throw fail(401, 'Sign-in not accepted'); }
}

/** The player's server-managed Starknet wallet id, remembered on their Privy user (custom metadata). */
export async function walletIdOf(userId) {
  const user = await privy.users()._get(userId);
  return { id: user.custom_metadata?.starknetWalletId ?? null, metadata: user.custom_metadata ?? {} };
}

export const bodyOf = req => {
  if (typeof req.body !== 'string') return req.body ?? {};
  try { return JSON.parse(req.body || '{}'); } catch { throw fail(400, 'Invalid JSON body'); }
};

/** Wraps an endpoint: POST only, Privy keys required, player must be signed in. */
export const endpoint = fn => async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!privy) return res.status(503).json({ error: 'PRIVY_APP_ID and PRIVY_APP_SECRET are not set' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  try { await fn(req, res, await signedIn(req)); }
  catch (e) { if (!e.status) console.error(e); res.status(e.status ?? 502).json({ error: e.status ? e.message : 'Wallet service error' }); }
};
