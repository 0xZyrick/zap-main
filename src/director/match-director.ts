import type { TurnResult, Side, Outcome, Read } from '../rules2/types';
import beats from '../data/beats2.json';
import sits from '../data/situation2.json';
import timingData from '../data/moment-timing.json';
import { lanePoint, type V2 } from './curve';
import type { Beat, BallSeg, Move, Fx, Ease } from './director';

export type Tone = 'win' | 'lose' | 'same';
export type Layout = 'mid' | 'attack';
export const LAYOUTS = sits;
export interface Phase { name: 'broadcast' | 'freeze' | 'commit' | 'lock' | 'reveal' | 'consequence' | 'replay' | 'reset'; dur: number; shot: string; mood: number }
export interface MatchBeat extends Beat { stampAt: number; stampSub: string }
export interface MatchTimeline { layout: Layout; youCarry: boolean; phases: Phase[]; beat: MatchBeat; reads: { you: Read; them: Read }; tone: Tone; outcome: Outcome; goal: boolean }
type Sit = { actors: Record<string, { at: number[] }>; lanes: Record<string, { points: number[][] }> };

/** Win / lose / same from YOUR side, whoever has the ball. */
export function toneOf(outcome: Outcome, youCarry: boolean): Tone {
  const forCarrier: Record<Outcome, Tone> = { GOAL: 'win', ADVANCE: 'win', HOLD_ADVANTAGE: 'win', TURNOVER: 'lose', BLOCKED: 'same', KEEP_MIDFIELD: 'same', WASTED: 'same', SURVIVED: 'same' };
  const t = forCarrier[outcome];
  if (youCarry) return t;
  if (outcome === 'BLOCKED') return 'win'; // you stopped a winning read
  return t === 'win' ? 'lose' : t === 'lose' ? 'win' : 'same';
}

const sub = (o: unknown, m: Record<string, string>) => { let s = JSON.stringify(o); for (const [k, v] of Object.entries(m)) s = s.split(k).join(v); return JSON.parse(s); };
const shift = <T extends { t0?: number; t1?: number; t?: number }>(o: T, d: number): T => ({ ...o, ...(o.t0 !== undefined ? { t0: o.t0 + d, t1: (o.t1 as number) + d } : {}), ...(o.t !== undefined ? { t: o.t + d } : {}) });

function pos(ref: string, sit: Sit, end: Map<string, V2>): V2 {
  if (ref.startsWith('lane:')) { const [, read, u] = ref.split(':'); return lanePoint(sit.lanes[read].points as V2[], Number(u)); }
  if (ref.startsWith('pt:')) { const [x, z] = ref.slice(3).split(',').map(Number); return [x, z]; }
  if (ref.startsWith('rel:')) { const i = ref.lastIndexOf(':'), [dx, dz] = ref.slice(i + 1).split(',').map(Number), b = pos(ref.slice(4, i), sit, end); return [b[0] + dx, b[1] + dz]; }
  if (ref.startsWith('lerp:')) { const i = ref.lastIndexOf(':'), f = Number(ref.slice(i + 1)), body = ref.slice(5, i), g = body.indexOf('>'), a = pos(body.slice(0, g), sit, end), b = pos(body.slice(g + 1), sit, end); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; }
  if (end.has(ref)) return end.get(ref)!;
  throw new Error(`bad ref ${ref}`);
}
interface RawMove { a: string; t0: number; t1: number; to: string; ease?: Ease }
interface RawBall { carry?: string; from?: string; to?: string; t0: number; t1: number; arc?: number; ease?: Ease }

/** Pure. One rules result (rules2) becomes one shot list: an ACTION for the two reads, then a TAIL for what the rules decided. */
export function buildMatchTurn(result: TurnResult, you: Side): MatchTimeline {
  const layout: Layout = result.phase === 'MIDFIELD' ? 'mid' : 'attack', sit = LAYOUTS[layout] as unknown as Sit, youCarry = result.carrier === you;
  const A = (beats.atk as Record<string, any>)[result.atkRead], T: number = A.T, tailRaw = (beats.tails as Record<string, any>)[result.outcome];
  if (!A || !tailRaw) throw new Error(`no beat for ${result.atkRead} / ${result.outcome}`);
  const map = { $carrier: A.carrier, $def: A.def, $contact: A.contact };
  const defMoves: RawMove[] = (beats.def as Record<string, any[]>)[result.defRead].map(m => ({ a: m.a, t0: m.f0 * T, t1: m.f1 * T, to: m.to, ease: m.ease }));
  const tail = sub(tailRaw, map), d = T;
  const rawMoves: RawMove[] = [...A.moves, ...defMoves, ...tail.moves.map((m: RawMove) => shift(m, d))].map((m: RawMove) => sub(m, map));
  const rawBall: RawBall[] = [...A.ball, ...tail.ball.map((b: RawBall) => shift(b, d))];
  const end = new Map<string, V2>(Object.entries(sit.actors).map(([k, v]) => [k, v.at as V2]));
  const moves: Move[] = rawMoves.filter(m => end.has(m.a)).sort((a, b) => a.t0 - b.t0).map(m => { const from = end.get(m.a)!, to = pos(m.to, sit, end); end.set(m.a, to); return { a: m.a, t0: m.t0, t1: m.t1, from, to, ease: m.ease ?? 'inout' }; });
  const ids = Object.keys(sit.actors);
  const ball: BallSeg[] = rawBall.map(b => b.carry ? { carry: b.carry, t0: b.t0, t1: b.t1 } : {
    t0: b.t0, t1: b.t1, arc: b.arc ?? 0, ease: b.ease ?? 'inout',
    from: b.from && !ids.includes(b.from) ? pos(b.from, sit, end) : undefined, fromActor: b.from && ids.includes(b.from) ? b.from : undefined,
    to: b.to && !ids.includes(b.to) ? pos(b.to, sit, end) : undefined, toActor: b.to && ids.includes(b.to) ? b.to : undefined });
  const dur = T + tail.dur, fx: Fx[] = [...A.fx, ...tail.fx.map((f: Fx) => shift(f, d))];
  let shots = [...A.shots, ...tail.shots.map((s: { t: number }) => shift(s, d))] as Beat['shots'];
  if (!youCarry) shots = shots.map(s => ({ ...s, shot: s.shot === 'behind_carrier' ? 'behind_defender' : s.shot }));
  const tone = toneOf(result.outcome, youCarry), w = (beats.words as Record<string, Record<string, string[]>>)[youCarry ? 'carry' : 'defend'][result.outcome];
  const why = (beats.why as Record<string, Record<string, string>>)[result.atkRead][result.defRead];
  const stampSub = result.goal ? (tone === 'win' ? 'YOU SCORE' : 'THEY SCORE') : tone === 'win' ? 'YOU WIN THE DUEL' : tone === 'lose' ? 'THEY WIN THE DUEL' : 'STAND-OFF';
  const beat: MatchBeat = { key: `${result.atkRead}_${result.defRead}_${result.outcome}`, tone, stamp: w[0], caption: `${why}. ${w[1]}`, dur, mood: tone === 'win' ? (result.goal ? 1 : 0.8) : tone === 'lose' ? 0.1 : 0.5, cue: result.outcome.toLowerCase(),
    shots, kick: A.kick, moves, ball, fx, stampAt: d + (tail.stampAt ?? 0.3), stampSub };
  const defend = !youCarry, TM = timingData;
  const phases: Phase[] = [
    { name: 'broadcast', dur: TM.broadcast, shot: 'wide_broadcast', mood: 0.35 }, { name: 'freeze', dur: TM.freeze, shot: defend ? 'behind_defender' : 'behind_carrier', mood: 0.05 },
    { name: 'commit', dur: TM.commit, shot: defend ? 'commit_defend2' : 'commit_creep', mood: 0.6 }, { name: 'lock', dur: TM.lock, shot: defend ? 'commit_defend2' : 'commit_creep', mood: 0.6 },
    { name: 'reveal', dur: TM.reveal, shot: defend ? 'commit_defend2' : 'commit_creep', mood: 0.6 }, { name: 'consequence', dur, shot: shots[0].shot, mood: beat.mood }, { name: 'reset', dur: TM.reset, shot: 'wide_broadcast', mood: 0.3 },
  ];
  return { layout, youCarry, phases, beat, reads: { you: youCarry ? result.atkRead : result.defRead, them: youCarry ? result.defRead : result.atkRead }, tone, outcome: result.outcome, goal: result.goal };
}
