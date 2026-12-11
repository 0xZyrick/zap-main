import data from '../data/opponents.json';
import { MID_READS, ATTACK_READS, SETTINGS, currentPhase, mulberry32, other, type AttackRead, type MatchState, type MidRead, type Read, type Settings, type Side } from '../rules';

export interface Club {
  id: string;
  name: string;
  style: string;
  weights: { midfield: Record<MidRead, number>; attack: Record<AttackRead, number>; defend: Record<AttackRead, number> };
}
export interface CounterConfig { afterTurns: number; lean: number; window: number }

export const CLUBS = data.clubs as unknown as Club[];
export const COUNTER = data.counter as CounterConfig;

type Role = 'mid' | 'attack' | 'defend';

function mostFrequent(reads: Read[]): Read | null {
  if (!reads.length) return null;
  const count = new Map<Read, number>();
  const last = new Map<Read, number>();
  reads.forEach((r, i) => { count.set(r, (count.get(r) ?? 0) + 1); last.set(r, i); });
  let best: Read = reads[reads.length - 1];
  for (const [r, c] of count) {
    const b = count.get(best) ?? 0;
    if (c > b || (c === b && (last.get(r) ?? 0) > (last.get(best) ?? 0))) best = r;
  }
  return best;
}

/** The read that counters the user's habit, or null when there is not enough history. Never looks at the current turn. */
export function counterRead(state: MatchState, side: Side, role: Role, c: CounterConfig = COUNTER, s: Settings = SETTINGS): Read | null {
  if (state.turn < c.afterTurns) return null;
  const user = other(side);
  if (role === 'mid') {
    const seen = state.history.filter((h) => h.result.phase === 'MIDFIELD').slice(-c.window).map((h) => h.reads[user]);
    const m = mostFrequent(seen);
    if (!m) return null;
    return MID_READS.find((x) => s.midfield.beats[x] === m) ?? null; // the read that beats it
  }
  if (role === 'defend') {
    const seen = state.history.filter((h) => h.result.phase === 'ATTACK' && h.result.attacker === user).slice(-c.window).map((h) => h.reads[user]);
    return mostFrequent(seen); // block their favourite attack
  }
  const seen = state.history.filter((h) => h.result.phase === 'ATTACK' && h.result.attacker === side).slice(-c.window).map((h) => h.reads[user]);
  if (!seen.length) return null;
  const counts = new Map<Read, number>(ATTACK_READS.map((r) => [r, 0]));
  seen.forEach((r) => counts.set(r, (counts.get(r) ?? 0) + 1));
  // attack with the read the user blocks least, ties go to the higher chance points
  return [...ATTACK_READS].sort((a, b) => (counts.get(a)! - counts.get(b)!) || (s.attack.points[b as AttackRead] - s.attack.points[a as AttackRead]))[0];
}

export function roleOf(state: MatchState, side: Side): Role {
  if (currentPhase(state) === 'ATTACK') return state.attack!.attacker === side ? 'attack' : 'defend';
  return 'mid';
}

/**
 * Deterministic for a given club, seed and state before the turn.
 * It receives only past turns, so it cannot see the user's current choice.
 */
export function pickOpponentRead(club: Club, seed: number, state: MatchState, side: Side, c: CounterConfig = COUNTER, s: Settings = SETTINGS): Read {
  const phase = currentPhase(state);
  if (phase !== 'MIDFIELD' && phase !== 'ATTACK') throw new Error(`No read to pick in ${phase}`);
  const role = roleOf(state, side);
  const base: Record<string, number> = role === 'mid' ? club.weights.midfield : role === 'attack' ? club.weights.attack : club.weights.defend;
  const list: Read[] = role === 'mid' ? [...MID_READS] : [...ATTACK_READS];
  const total = list.reduce((t, r) => t + base[r], 0);
  const counter = counterRead(state, side, role, c, s);
  const p = list.map((r) => (1 - (counter ? c.lean : 0)) * (base[r] / total) + (counter === r ? c.lean : 0));
  const rng = mulberry32((seed * 1000003 + state.turn * 7919 + 17) >>> 0);
  let x = rng();
  for (let i = 0; i < list.length; i++) { x -= p[i]; if (x < 0) return list[i]; }
  return list[list.length - 1];
}
