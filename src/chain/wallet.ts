import type { Call } from 'starknet';
import { starknetWallet } from './account';
import { CHAIN } from './config';
import { settleCalldata } from './proto';
import { hasUnsettled, readStored, unpack, clearStored } from './transcript';
export { hasUnsettled };

/**
 * Parent page only. The signer is the player's own wallet: Privy (Google or email sign-in) creates it, Starkzap drives it (account.ts).
 * Every write is sponsored through the gateway, so nobody needs STRK, and the first one also deploys the account.
 * Privy signs on the server, so there are no session keys and no popups: a match costs two signatures (start_match, settle_match).
 * execute() returns once the relayer accepts, so every write waits for the chain before it returns.
 */
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const big = (x: string | undefined) => BigInt(x ?? '0x0');
const hex = (x: bigint) => '0x' + x.toString(16);

const wallet = () => starknetWallet();
export async function address(): Promise<bigint> { return BigInt((await wallet()).address); }

/** One write at a time: the account has a single nonce, and registering in the background must not race start_match. */
let queue: Promise<unknown> = Promise.resolve();
const serial = <T>(job: () => Promise<T>): Promise<T> => { const run = queue.then(job, job); queue = run.catch(() => undefined); return run; };

/** Sends one sponsored call to the game contract and waits until it is included. Returns the transaction hash. */
function send(entrypoint: string, calldata: string[]): Promise<string> {
  return serial(async () => {
    const w = await wallet();
    const tx = await w.execute([{ contractAddress: CHAIN.zapGame, entrypoint, calldata } as Call], { feeMode: { type: 'paymaster' } });
    await tx.wait(); // throws if the transaction reverted, with the reason
    return tx.hash;
  });
}
async function view(entrypoint: string, calldata: string[]): Promise<string[]> {
  const w = await wallet();
  return (await w.callContract({ contractAddress: CHAIN.zapGame, entrypoint, calldata })) as string[];
}
async function until<T>(read: () => Promise<T>, ok: (v: T) => boolean, ms = 60_000): Promise<T | null> {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { const v = await read(); if (ok(v)) return v; } catch { /* node hiccup: keep polling */ } await sleep(1500); }
  return null;
}

/** A club name as the contract's felt252 short string. Names are 3 to 16 characters; reject anything that will not fit in 31 bytes. */
export function nameFelt(name: string): string {
  const bytes = new TextEncoder().encode(name.trim());
  if (bytes.length === 0 || bytes.length > 31) throw new Error('club name too long for the chain');
  return '0x' + [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
}

const isRegistered = async (player: bigint): Promise<boolean> => big((await view('get_club', [hex(player)]))[1]) !== 0n;

let registering: Promise<void> | null = null;
/** Registers the player's club once (this call also deploys the account) and waits until the chain shows it. Safe to call again and from two places at once. */
export function ensureRegistered(name: string): Promise<void> {
  registering ??= (async () => {
    const me = await address();
    // If the read itself fails, throw: sending register_club again for a club that exists would only waste a sponsored call.
    let known: boolean | null = null;
    for (let i = 0; i < 3 && known === null; i++) { try { known = await isRegistered(me); } catch { await sleep(800); } }
    if (known === null) throw new Error('Could not reach the chain. Check your connection and try again.');
    if (known) return;
    await send('register_club', [nameFelt(name)]);
    if (!(await until(() => isRegistered(me), v => v))) throw new Error('The club is taking too long to register. Try again in a moment.');
  })().catch(e => { registering = null; throw e; });
  return registering;
}
/** Forget the cached registration, for sign-out: the next account must register for itself. */
export const resetChain = (): void => { registering = null; };

const activeMatch = async (player: bigint): Promise<bigint> => big((await view('get_active_match', [hex(player)]))[0]);

/** start_match is one sponsored call; the new match id is read back from the chain once it is included. */
export async function startMatch(formation: number, opponent: number, oppFormation: number): Promise<{ matchId: bigint; player: bigint }> {
  const player = await address(), prev = await activeMatch(player).catch(() => 0n);
  await send('start_match', [String(formation), String(opponent), String(oppFormation)]);
  const id = await until(() => activeMatch(player), v => v > prev && v !== 0n);
  if (!id) throw new Error('The match did not start in time.');
  return { matchId: id, player };
}

/** Sends settle_match for the stored transcript and waits until the chain shows the match closed. Returns the transaction hash ('' if it was already closed), or null if nothing is stored. */
export async function settleStored(): Promise<string | null> {
  const u = readStored(); if (!u) return null;
  const { matchId, turns } = unpack(u), player = await address();
  if ((await activeMatch(player).catch(() => matchId)) !== matchId) { clearStored(); return ''; } // already settled, forfeited or replaced
  const hash = await send('settle_match', settleCalldata(matchId, turns));
  const done = await until(() => activeMatch(player), v => v !== matchId);
  if (done === null) throw new Error('The result is still being recorded.');
  clearStored(); return hash;
}

/** What the result card runs: a few attempts at settle_match, spaced out. The transcript is already stored, so a closed tab retries on the next visit. */
export async function settleWithRetries(): Promise<string> {
  let last: unknown = new Error('nothing to settle');
  for (let i = 0; i < 4; i++) {
    try { return (await settleStored()) ?? ''; } catch (e) { last = e; console.warn('settle failed', e); }
    await sleep(4000 * (i + 1));
  }
  throw last;
}
