/** Free play: one free session a day. A session is two matches between random clubs; it refills 24 hours after you start it.
 *  Tracked on this device only (its own key, so "Start over" does not refill it). Clearing browser data does. */
import { ECOSYSTEMS } from '../data/ecosystems';

export const FREE_MATCHES = 2;
export const REFILL_MS = 24 * 60 * 60 * 1000;
export interface Pairing { you: string; opp: string }
export interface FreeState {
  /** When today's session started (its first kick-off). 0 = not started. */
  since: number;
  played: number;
  /** Drawn once per session, so a reload cannot reroll the clubs. */
  matches: Pairing[];
  scores: { you: number; them: number }[];
}

export function draw(rnd: () => number = Math.random): Pairing[] {
  const pool = ECOSYSTEMS.map(e => e.id);
  const take = () => pool.splice(Math.floor(rnd() * pool.length), 1)[0];
  return Array.from({ length: FREE_MATCHES }, () => ({ you: take(), opp: take() }));
}

/** The session as it stands now: a new one if there is none, or the last one has refilled. */
export function current(saved: FreeState | null, now: number, rnd?: () => number): FreeState {
  const ok = saved && Array.isArray(saved.matches) && saved.matches.length === FREE_MATCHES;
  if (!ok || (saved.since && now - saved.since >= REFILL_MS)) return { since: 0, played: 0, matches: draw(rnd), scores: [] };
  // A clock that was set back must not stretch the wait past one full day.
  return saved.since > now ? { ...saved, since: now } : saved;
}
export const left = (s: FreeState): number => Math.max(0, FREE_MATCHES - s.played);
/** Spend one match. Called when the stadium has loaded, so a failed load costs nothing. */
export const spend = (s: FreeState, now: number): FreeState => ({ ...s, since: s.since || now, played: Math.min(FREE_MATCHES, s.played + 1) });
export const refillIn = (s: FreeState, now: number): number => (s.since ? Math.max(0, s.since + REFILL_MS - now) : 0);
export function clock(ms: number): string {
  const t = Math.ceil(ms / 1000), p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(t / 3600))}:${p(Math.floor(t / 60) % 60)}:${p(t % 60)}`;
}

const KEY = 'zap.free';
let cache: FreeState | null = null;
const write = (s: FreeState) => { cache = s; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* blocked storage: lasts until reload */ } };
export function readFree(now = Date.now()): FreeState {
  let saved = cache;
  try { saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? cache; } catch { /* corrupt or blocked */ }
  const s = current(saved, now); write(s); return s;
}
export const spendFree = (now = Date.now()): FreeState => { const s = spend(readFree(now), now); write(s); return s; };
export function scoreFree(i: number, you: number, them: number): void { const s = readFree(); s.scores[i] = { you, them }; write(s); }
