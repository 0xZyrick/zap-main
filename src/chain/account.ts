/** The player's account: social sign-in through Privy, then a Starknet wallet that the Starkzap SDK uses for everything on chain.
 *
 *  Privy's Starknet wallets are created and sign on a server, so `server/index.mjs` must be running (see server/README.md).
 *  Without `VITE_PRIVY_APP_ID` the app runs in DEMO mode: a practice account on this device, no wallet and no address. */
import type { WalletInterface } from 'starkzap';
import { CHAIN } from './config';
import { validCoinReward, type CoinReward } from '../app/rewards';

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
const APP_ID = env.VITE_PRIVY_APP_ID, CLIENT_ID = env.VITE_PRIVY_CLIENT_ID;
const NETWORK = env.VITE_STARKNET_NETWORK === 'mainnet' ? 'mainnet' : 'sepolia';
export const demo = !APP_ID;
const OAUTH_RETURN_ROUTE = 'zap.oauth.return.route';

type PrivyClient = import('@privy-io/js-sdk-core').default;
let client: Promise<PrivyClient> | null = null;
/** Loaded only when somebody signs in, so free play never downloads it. */
function privy(): Promise<PrivyClient> {
  client ??= (async () => {
    const { default: Privy, LocalStorage } = await import('@privy-io/js-sdk-core');
    const p = new Privy({ appId: APP_ID!, clientId: CLIENT_ID, storage: new LocalStorage() });
    await p.initialize(); return p;
  })().catch(e => { client = null; throw e; });
  return client;
}

export const sendCode = async (email: string): Promise<void> => { await (await privy()).auth.email.sendCode(email); };
export const verifyCode = async (email: string, code: string): Promise<void> => { await (await privy()).auth.email.loginWithCode(email, code); };
/** Leaves the page for Google; `finishRedirect` picks it up on the way back. */
export async function googleStart(): Promise<void> {
  const { url } = await (await privy()).auth.oauth.generateURL('google', location.origin + location.pathname);
  try {
    const route = (history.state as { route?: unknown } | null)?.route;
    if (typeof route === 'string') sessionStorage.setItem(OAUTH_RETURN_ROUTE, route);
  } catch { /* sign-in still works if session storage is unavailable */ }
  location.assign(url);
}
/** Return the app route saved before the Google redirect, if the browser preserved session storage. */
export function takeOAuthReturnRoute(): string | null {
  try {
    const route = sessionStorage.getItem(OAUTH_RETURN_ROUTE);
    sessionStorage.removeItem(OAUTH_RETURN_ROUTE);
    return route;
  } catch { return null; }
}
/** True when this page load is the return from Google and sign-in succeeded. */
export async function finishRedirect(): Promise<boolean> {
  const q = new URLSearchParams(location.search), code = q.get('privy_oauth_code'), state = q.get('privy_oauth_state');
  if (demo || !code || !state) return false;
  for (const k of ['privy_oauth_code', 'privy_oauth_state', 'privy_oauth_provider']) q.delete(k);
  history.replaceState(null, '', location.pathname + (q.size ? `?${q}` : '') + location.hash);
  await (await privy()).auth.oauth.loginWithCode(code, state);
  return true;
}

/** Stable opaque identifier for analytics; deliberately excludes email and wallet details. */
export async function analyticsUserId(): Promise<string | null> {
  if (demo) return null;
  const { user } = await (await privy()).user.get();
  return user?.id ?? null;
}

async function token(): Promise<string> {
  const t = await (await privy()).getAccessToken();
  if (!t) throw new Error('Your sign-in has expired. Sign in again.');
  return t;
}
export async function syncCoinRewards(claims: CoinReward[]): Promise<CoinReward[]> {
  const response = await fetch('/api/rewards', {
    method: 'POST',
    headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ claims }),
  });
  let payload: unknown;
  try { payload = await response.json(); }
  catch { throw new Error(`Reward service returned an invalid response (${response.status})`); }
  if (!response.ok) {
    const message = payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string'
      ? payload.error : `Reward service replied ${response.status}`;
    throw new Error(message);
  }
  if (!payload || typeof payload !== 'object' || !('rewards' in payload) || !Array.isArray(payload.rewards) || !payload.rewards.every(validCoinReward)) {
    throw new Error('Reward service returned invalid coin data');
  }
  return payload.rewards;
}
let wallet: Promise<WalletInterface> | null = null;
/** The Starkzap wallet for the signed-in player. Creates the Privy Starknet wallet the first time. Use this for all chain calls. */
export function starknetWallet(): Promise<WalletInterface> {
  if (demo) return Promise.reject(new Error('Demo account: there is no wallet.'));
  wallet ??= (async () => {
    const res = await fetch('/api/wallet/starknet', { method: 'POST', headers: { Authorization: `Bearer ${await token()}` } });
    if (!res.ok) throw new Error(`Wallet service replied ${res.status}`);
    const w = (await res.json()) as { walletId: string; publicKey: string };
    const { StarkZap, OnboardStrategy, accountPresets } = await import('starkzap');
    // Sponsored fees: every call goes through the sponsor gateway (CHAIN.gatewayUrl). The player's wallet pays nothing.
    const sdk = new StarkZap({ network: NETWORK, allowInsecureHttp: location.protocol === 'http:', ...(CHAIN.rpcUrl ? { rpcUrl: CHAIN.rpcUrl } : {}), ...(CHAIN.gatewayUrl ? { paymaster: { nodeUrl: CHAIN.gatewayUrl } } : {}) });
    // 'never': a new account holds no funds. It is deployed atomically by its first sponsored call (register_club).
    const { wallet: ready } = await sdk.onboard({
      strategy: OnboardStrategy.Privy, accountPreset: accountPresets.argentXV050, deploy: 'never',
      privy: { resolve: async () => ({ walletId: w.walletId, publicKey: w.publicKey, serverUrl: `${location.origin}/api/wallet/sign`, headers: async () => ({ Authorization: `Bearer ${await token()}` }) }) },
    });
    return ready;
  })().catch(e => { wallet = null; throw e; });
  return wallet;
}

export async function signOut(): Promise<void> {
  wallet = null;
  if (demo) return;
  try { const p = await privy(), { user } = await p.user.get(); if (user) await p.auth.logout({ userId: user.id }); } catch { /* already signed out */ }
}
export const shortAddress = (a: string): string => `${a.slice(0, 6)}…${a.slice(-4)}`;
