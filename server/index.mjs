/** Wallet service. Privy creates and signs Starknet wallets on a server (it needs the app secret), so the browser asks here.
 *  Every call must carry the player's Privy access token, and a player can only sign with their own wallet.
 *  Also serves the built game from dist/. Run: `npm run server` (reads .env). */
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrivyClient } from '@privy-io/node';
import { syncRewardClaims, validateRewardClaims } from '../api/_rewards.js';

const { PRIVY_APP_ID, PRIVY_APP_SECRET, PORT = '8787' } = process.env;
const privy = PRIVY_APP_ID && PRIVY_APP_SECRET ? new PrivyClient({ appId: PRIVY_APP_ID, appSecret: PRIVY_APP_SECRET }) : null;
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm', '.woff2': 'font/woff2' };

const send = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
async function body(req) {
  let s = '';
  for await (const chunk of req) { s += chunk; if (s.length > 1_000_000) throw Object.assign(new Error('Body too large'), { status: 413 }); }
  try { return JSON.parse(s || '{}'); } catch { throw Object.assign(new Error('Bad JSON'), { status: 400 }); }
}
/** Who is asking, from the Privy access token. */
async function signedIn(req) {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
  if (!token) throw Object.assign(new Error('Sign in first'), { status: 401 });
  try { const { user_id } = await privy.utils().auth().verifyAccessToken(token); return { token, userId: user_id }; }
  catch { throw Object.assign(new Error('Sign-in not accepted'), { status: 401 }); }
}
async function walletsOf(userId) {
  const out = [];
  for await (const w of privy.wallets().list({ user_id: userId, chain_type: 'starknet' })) out.push(w);
  return out;
}

async function api(req, res, path) {
  if (!privy) return send(res, 503, { error: 'PRIVY_APP_ID and PRIVY_APP_SECRET are not set' });
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  const { token, userId } = await signedIn(req);
  if (path === '/api/rewards') {
    const request = await body(req);
    const { claims } = request ?? {};
    const rewards = await syncRewardClaims(userId, validateRewardClaims(claims));
    return send(res, 200, { rewards });
  }
  if (path === '/api/wallet/starknet') {
    const w = (await walletsOf(userId))[0] ?? await privy.wallets().create({ chain_type: 'starknet', owner: { user_id: userId }, idempotency_key: `starknet-${userId}` });
    return send(res, 200, { walletId: w.id, publicKey: w.public_key });
  }
  if (path === '/api/wallet/sign') {
    const { walletId, hash } = await body(req);
    if (typeof walletId !== 'string' || !/^0x[0-9a-fA-F]{1,64}$/.test(hash ?? '')) return send(res, 400, { error: 'walletId and hash are required' });
    if (!(await walletsOf(userId)).some(w => w.id === walletId)) return send(res, 403, { error: 'Not your wallet' });
    const { signature } = await privy.wallets().rawSign(walletId, { params: { hash }, authorization_context: { user_jwts: [token] } });
    return send(res, 200, { signature });
  }
  return send(res, 404, { error: 'No such endpoint' });
}

function file(res, path) {
  let rel; try { rel = normalize(decodeURIComponent(path)); } catch { rel = '/'; }
  const full = join(DIST, rel === '/' || rel === sep ? 'landing.html' : rel);
  if (!full.startsWith(DIST) || !existsSync(full) || !statSync(full).isFile()) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': TYPES[extname(full)] ?? 'application/octet-stream' });
  createReadStream(full).pipe(res);
}

createServer((req, res) => {
  const path = new URL(req.url ?? '/', 'http://x').pathname;
  if (!path.startsWith('/api/')) return file(res, path);
  api(req, res, path).catch(e => { if (!e.status) console.error(e); send(res, e.status ?? 502, { error: e.status ? e.message : 'Wallet service error' }); });
}).listen(Number(PORT), () => console.log(`ZAP on http://localhost:${PORT} (wallet service ${privy ? 'ready' : 'off: no Privy keys'})`));
