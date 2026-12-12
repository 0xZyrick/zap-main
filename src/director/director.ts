import type { MidfieldResult, AttackResult, MidRead, AttackRead } from '../rules/types';
import beatData from '../data/beats.json';
import attackData from '../data/beats-attack.json';
import situationData from '../data/situation.json';
import timingData from '../data/moment-timing.json';
import { lanePoint, type V2 } from './curve';

export type Tone = 'win' | 'lose' | 'same';
export type Kind = 'mid' | 'attack' | 'defend';
export type Ease = 'in' | 'out' | 'inout';
export interface Move { a: string; t0: number; t1: number; from: V2; to: V2; ease: Ease }
export interface BallSeg { carry?: string; from?: V2; to?: V2; fromActor?: string; toActor?: string; t0: number; t1: number; arc?: number; ease?: Ease }
export interface Fx { t: number; punch?: number; hitstop?: number }
/** One-shot animation cue: play `clip` on actor `a` when the beat reaches time t. 'gk_dive' resolves
 *  left/right at play time from the keeper's authored move direction, so one cue serves both goals. */
export interface ClipCue { a: string; clip: string; t: number }
export interface Beat {
  key: string; tone: Tone; stamp: string; caption: string; dur: number; mood: number; cue: string;
  shots: { t: number; shot: string; wipe?: boolean }[]; kick: { a: string; t: number } | null;
  moves: Move[]; ball: BallSeg[]; fx: Fx[]; clips?: ClipCue[];
}
export interface Phase { name: 'broadcast' | 'freeze' | 'commit' | 'lock' | 'reveal' | 'consequence' | 'replay' | 'reset'; dur: number; shot: string; mood: number }
export interface Timeline {
  kind: Kind; phases: Phase[]; beat: Beat; reads: { you: string; them: string }; gain: number; delta: number; meterBefore: number; meterAfter: number;
  tone: Tone; enteredAttack: boolean; outcome: string | null; points: number; goal: boolean;
}
export const SITUATIONS = situationData;
export type Situation = typeof situationData.mid;
export const SITUATION: Situation = situationData.mid;
export const TIMING = timingData;
type Sit = { actors: Record<string, { at: number[] }>; lanes: Record<string, { points: number[][] }> };

const pos = (s: string, sit: Sit, end: Map<string, V2>): V2 => {
  if (s.startsWith('lane:')) { const [, read, u] = s.split(':'); return lanePoint(sit.lanes[read].points as V2[], Number(u)); }
  if (s.startsWith('pt:')) { const [x, z] = s.slice(3).split(',').map(Number); return [x, z]; }
  if (end.has(s)) return end.get(s)!;
  throw new Error(`bad ref ${s}`);
};
interface RawMove { a: string; t0: number; t1: number; to: string; ease?: Ease }
interface RawBall { carry?: string; from?: string; to?: string; t0: number; t1: number; arc?: number; ease?: Ease }
interface Raw { tone?: Tone; stamp: string | null; caption: string | null; dur: number; mood?: number; cue?: string; shots: Beat['shots']; kick?: Beat['kick']; moves: RawMove[]; ball: RawBall[]; fx?: Fx[]; carrier?: string; goal?: boolean }

function resolve(raw: Raw, sit: Sit, key: string, tone: Tone, mood: number): Beat {
  const end = new Map<string, V2>(Object.entries(sit.actors).map(([k, v]) => [k, v.at as V2]));
  const moves: Move[] = [...raw.moves].sort((a, b) => a.t0 - b.t0).map(m => { const from = end.get(m.a)!, to = pos(m.to, sit, end); end.set(m.a, to); return { a: m.a, t0: m.t0, t1: m.t1, from, to, ease: m.ease ?? 'inout' }; });
  const ids = Object.keys(sit.actors);
  const ball: BallSeg[] = raw.ball.map(b => b.carry ? { carry: b.carry, t0: b.t0, t1: b.t1 } : {
    t0: b.t0, t1: b.t1, arc: b.arc ?? 0, ease: b.ease ?? 'inout',
    from: b.from && !ids.includes(b.from) ? pos(b.from, sit, end) : undefined, fromActor: b.from && ids.includes(b.from) ? b.from : undefined,
    to: b.to && !ids.includes(b.to) ? pos(b.to, sit, end) : undefined, toActor: b.to && ids.includes(b.to) ? b.to : undefined });
  return { key, tone, stamp: raw.stamp ?? '', caption: raw.caption ?? '', dur: raw.dur, mood, cue: raw.cue ?? key.toLowerCase(), shots: raw.shots, kick: raw.kick ?? null, moves, ball, fx: raw.fx ?? [] };
}
const shift = <T extends { t0?: number; t1?: number; t?: number }>(o: T, d: number): T => ({ ...o, ...(o.t0 !== undefined ? { t0: o.t0 + d, t1: (o.t1 as number) + d } : {}), ...(o.t !== undefined ? { t: o.t + d } : {}) });
const sub = (o: unknown, c: string) => JSON.parse(JSON.stringify(o).split('$carrier').join(c));

/** Pure. The rules decided already; this only turns the result into a shot list. Same result, same timeline. */
export function build(result: MidfieldResult | AttackResult, kind?: Kind): Timeline {
  const T = TIMING, isMid = result.phase === 'MIDFIELD', k: Kind = isMid ? 'mid' : kind ?? 'attack', sit: Sit = isMid ? situationData.mid : situationData.attack;
  let beat: Beat, tone: Tone, gain = 0, delta = 0, before = 0, after = 0, outcome: string | null = null, points = 0, goal = false, reads = { you: '', them: '' };
  if (result.phase === 'MIDFIELD') {
    const key = `${result.reads.home}_${result.reads.away}`, raw = (beatData as unknown as Record<string, Raw>)[key];
    if (!raw) throw new Error(`no beat for ${key}`);
    tone = result.winner === 'home' ? 'win' : result.winner === 'away' ? 'lose' : 'same';
    beat = resolve(raw, sit, key, tone, raw.mood ?? 0.5); gain = result.gain; before = result.meterBefore; after = result.meterAfter; delta = after - before;
    reads = { you: result.reads.home, them: result.reads.away };
  } else {
    const key = `${result.attackRead}_${result.defendRead}`, raw = (attackData.actions as unknown as Record<string, Raw>)[key];
    if (!raw) throw new Error(`no attack beat for ${key}`);
    outcome = result.outcome; points = result.pointsGained; goal = result.outcome === 'GOAL';
    const carrier = raw.carrier ?? 'C'; let merged: Raw = { ...raw };
    const tailKey = outcome === 'GOAL' && !raw.goal ? 'GOAL' : outcome === 'CONTINUES' ? 'CONTINUES' : outcome === 'FAILED' ? 'FAILED' : null;
    if (tailKey) {
      const tail = sub((attackData.tails as Record<string, unknown>)[tailKey], carrier) as Raw, d = raw.dur;
      merged = { ...raw, stamp: tail.stamp ?? raw.stamp, caption: tail.caption ?? raw.caption, dur: raw.dur + tail.dur, shots: [...raw.shots, ...tail.shots.map(s => shift(s, d))],
        moves: [...raw.moves, ...tail.moves.map(m => shift(m, d))], ball: [...raw.ball, ...tail.ball.map(b => shift(b, d))], fx: [...(raw.fx ?? []), ...(tail.fx ?? []).map(f => shift(f, d))] };
    }
    const youAttack = k === 'attack', good = outcome === 'GOAL' || outcome === 'CONTINUES'; // good for the attacker
    tone = good === youAttack ? 'win' : 'lose';
    const m = outcome === 'GOAL' ? 1.0 : outcome === 'CONTINUES' ? 0.6 : 0.2;
    beat = resolve(merged, sit, `ATK_${key}${tailKey ? '+' + tailKey : ''}`, tone, tone === 'win' ? Math.max(m, 0.7) : 0.1);
    if (k === 'defend') beat.shots = beat.shots.map(s => ({ ...s, shot: s.shot === 'behind_carrier' ? 'behind_defender' : s.shot }));
    gain = result.pointsGained; delta = result.pointsGained;
    reads = youAttack ? { you: result.attackRead, them: result.defendRead } : { you: result.defendRead, them: result.attackRead };
  }
  const defend = k === 'defend';
  const phases: Phase[] = [
    { name: 'broadcast', dur: T.broadcast, shot: 'wide_broadcast', mood: 0.35 },
    { name: 'freeze', dur: T.freeze, shot: defend ? 'behind_defender' : 'behind_carrier', mood: 0.05 },
    { name: 'commit', dur: T.commit, shot: defend ? 'commit_defend' : 'commit_creep', mood: 0.6 },
    { name: 'lock', dur: T.lock, shot: defend ? 'commit_defend' : 'commit_creep', mood: 0.6 },
    { name: 'reveal', dur: T.reveal, shot: defend ? 'commit_defend' : 'commit_creep', mood: 0.6 },
    { name: 'consequence', dur: beat.dur, shot: beat.shots[0].shot, mood: beat.mood },
    { name: 'reset', dur: T.reset, shot: 'wide_broadcast', mood: 0.3 },
  ];
  return { kind: k, phases, beat, reads, gain, delta, meterBefore: before, meterAfter: after, tone, enteredAttack: isMid && result.enteredAttack === 'home', outcome, points, goal };
}
export type { MidRead, AttackRead };
