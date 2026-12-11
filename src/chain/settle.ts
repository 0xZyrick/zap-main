/** Match settlement: the single place the app talks to the chain at full time.
 *
 *  Trigger: the 90' whistle, or the End button. The player already knows the result from the local replay, so the wait hides behind the
 *  full-time screen. This file is the plug point for your SDK: call `useSettler(fn)` once at start-up with a function that sends
 *  `settle_match` and resolves when the transaction is confirmed. Until then a stand-in waits a moment and returns a fake id, so the
 *  flow can be built and tested. Dev switches: `?chainslow` (8 s), `?chainfail` (first attempt fails, retry works). */
export interface SettleInput {
  /** Stable id for this match, so a retry can never settle it twice. */
  matchId: string; seed: number; opponent: string; formation: string; early: boolean;
  /** Final score from your side. */
  you: number; them: number;
  /** Every turn: minute, both reads, who won the duel, who scored. */
  turns: { m: number; yr: string; or: string; w: 'you' | 'them' | 'even'; g: 'you' | 'them' | null; mo: number }[];
}
export interface SettleOutput { tx: string }
export type Settler = (input: SettleInput) => Promise<SettleOutput>;

const q = new URLSearchParams(location.search);
let tries = 0;
const standIn: Settler = async i => {
  await new Promise(r => setTimeout(r, q.has('chainslow') ? 8000 : 1800 + Math.random() * 1400));
  if (q.has('chainfail') && tries++ === 0) throw new Error('Stand-in: simulated failure');
  const h = [...i.matchId].reduce((a, c) => (a * 33 + c.charCodeAt(0)) >>> 0, 5381).toString(16).padStart(8, '0');
  return { tx: `0x${h}${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')}` };
};
let settler: Settler = standIn;
/** Replace the stand-in with the real call. */
export const useSettler = (fn: Settler): void => { settler = fn; };
export const settleMatch = (i: SettleInput): Promise<SettleOutput> => settler(i);
export const shortTx = (tx: string): string => (tx.length > 14 ? `${tx.slice(0, 8)}…${tx.slice(-4)}` : tx);
