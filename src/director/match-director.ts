import type { TurnResult, Side, Outcome, Read } from '../rules2/types';
import beats from '../data/beats2.json';
import sits from '../data/situation2.json';
import extrasRaw from '../data/extras.json';
import timingData from '../data/moment-timing.json';
import { lanePoint, type V2 } from './curve';
import type { Beat, BallSeg, Move, Fx, Ease, ClipCue } from './director';

export type Tone = 'win' | 'lose' | 'same';
export type Layout = 'mid' | 'attack';
export const LAYOUTS = sits;
export interface Phase { name: 'broadcast' | 'freeze' | 'commit' | 'lock' | 'reveal' | 'consequence' | 'replay' | 'reset'; dur: number; shot: string; mood: number }
export interface MatchBeat extends Beat { stampAt: number; stampSub: string }
export interface MatchTimeline { layout: Layout; youCarry: boolean; phases: Phase[]; beat: MatchBeat; reads: { you: Read; them: Read }; tone: Tone; outcome: Outcome; goal: boolean; stage: StageTransform }
type Sit = { actors: Record<string, { at: number[] }>; lanes: Record<string, { points: number[][] }> };

/** Where this turn's situation is staged. `mirror` follows attack direction; `secondHalf` changes
 *  which real team owns each goal end, and only changes at half-time. */
export interface StageTransform { mirror: boolean; dx: number; dz: number; lateralMirror?: boolean; secondHalf?: boolean }
export const IDENTITY: StageTransform = { mirror: false, dx: 0, dz: 0 };
export function mirrorForAttack(possession: Side, you: Side, secondHalf: boolean): boolean {
  return (possession !== you) !== secondHalf;
}
/** The template K is remapped to whichever club's keeper defends the attacked goal. */
export function keeperForAttack(stage: Pick<StageTransform, 'mirror' | 'secondHalf'>): 'K' | 'hK' {
  return stage.mirror === (stage.secondHalf ?? false) ? 'K' : 'hK';
}
/** Points this close to the attacked goal line are goal-anchored: they keep their authored spot
 *  (after mirroring) so shots, dives and goals land in the real goal frame at both ends of the pitch. */
const GOAL_X = 48;
export function stagePoint(p: V2, s: StageTransform): V2 {
  const x = s.mirror ? -p[0] : p[0];
  const z = s.lateralMirror ? -p[1] : p[1];
  if (Math.abs(p[0]) > GOAL_X) return [x, z];
  return [x + s.dx, z + s.dz];
}
const EXTRAS = extrasRaw as unknown as Record<Layout, Record<string, { at: number[]; face: number }>>;
export interface StagedSit { actors: Record<string, { team: string; at: V2; face: number }>; lanes: Record<string, { points: V2[] }>; defLanes: Record<string, { points: V2[] }>; ballStart: V2 }
/** Keep outfield bodies on the grass even when the whole situation stages near a touchline. */
const onPitch = (p: V2): V2 => [p[0], Math.min(30, Math.max(-30, p[1]))];
const keeperPosition = (p: V2, s: StageTransform): V2 => s.secondHalf ? [-p[0], p[1]] : [p[0], p[1]];
const keeperFace = (face: number, s: StageTransform): number => face * (s.secondHalf ? -1 : 1);
/** Real kick-offs: every outfielder waits in his own half (2.5 m off the centre line). `world` is the
 *  staged spot; the answer is the clamped WORLD spot (the taker is exempt — computeStage already put
 *  him 1.2 m behind the centre spot). unstage() turns it back into the TEMPLATE coordinate so the beat
 *  moves can be seeded with the same shape and nobody teleports when play develops. */
const KICK_X = 2.5;
function kickoffSpot(id: string, world: V2, s: StageTransform): V2 {
  if (id === 'C') return world;
  const carrierRole = id === 'A' || id === 'B' || id.startsWith('h');
  const carrierOwnHalf = carrierRole !== s.mirror;
  const x = carrierOwnHalf ? Math.min(world[0], -KICK_X) : Math.max(world[0], KICK_X);
  return [x, Math.min(30, Math.max(-30, world[1]))];
}
/** Inverse of stagePoint for the field zone (|x| <= 48): the template coordinate that stages to `w`. */
function unstage(w: V2, s: StageTransform): V2 {
  const x = s.mirror ? -(w[0] - s.dx) : w[0] - s.dx, z = s.lateralMirror ? -(w[1] - s.dz) : w[1] - s.dz;
  return [x, z];
}
/** The authored situation placed on the pitch for this turn: cast + extras moved by the stage transform,
 *  faces flipped when mirrored, keepers pinned to their goals, lanes and ball start following the play. */
export function stageSituation(layout: Layout, s: StageTransform, kickoff = false): StagedSit {
  const sit = LAYOUTS[layout] as unknown as Sit & { ballStart: number[]; defLanes: Record<string, { points: number[][] }> }, out: StagedSit['actors'] = {};
  for (const [id, a] of Object.entries(sit.actors)) {
    const keeper = id === 'K' || id === 'hK', face = (a as unknown as { face: number }).face;
    const raw = stagePoint(a.at as V2, s);
    out[id] = { team: (a as unknown as { team: string }).team, at: keeper ? keeperPosition(a.at as V2, s) : onPitch(kickoff ? kickoffSpot(id, raw, s) : raw), face: keeper ? keeperFace(face, s) : face * (s.mirror ? -1 : 1) };
  }
  if (!out.hK) { const a = EXTRAS[layout].hK; out.hK = { team: 'home', at: keeperPosition(a.at as V2, s), face: keeperFace(a.face, s) }; }
  if (!out.K && EXTRAS[layout].K) { const a = EXTRAS[layout].K; out.K = { team: 'keeper', at: keeperPosition(a.at as V2, s), face: keeperFace(a.face, s) }; }
  for (const [id, a] of Object.entries(EXTRAS[layout])) if (!out[id]) { const raw = stagePoint(a.at as V2, s), keeper = id === 'hK' || id === 'K'; out[id] = { team: 'extra', at: keeper ? keeperPosition(a.at as V2, s) : onPitch(kickoff ? kickoffSpot(id, raw, s) : raw), face: keeper ? keeperFace(a.face, s) : a.face * (s.mirror ? -1 : 1) }; }
  const lanes = (what: Record<string, { points: number[][] }>) => Object.fromEntries(Object.entries(what).map(([r, l]) => [r, { points: (l.points as V2[]).map(p => stagePoint(p, s)) }]));
  const c = sit.actors.C.at, rel = [sit.ballStart[0] - c[0], sit.ballStart[1] - c[1]], cW = stagePoint(c as V2, s);
  const ballStart: V2 = [cW[0] + (s.mirror ? -rel[0] : rel[0]), cW[1] + (s.lateralMirror ? -rel[1] : rel[1])];
  return { actors: out, lanes: lanes(sit.lanes), defLanes: lanes(sit.defLanes), ballStart };
}

/** Template-space kick-off spots: seed buildMatchTurn with these so the beat's first moves start from
 *  where the cast ACTUALLY stands at the centre kick-off — the play develops out of the circle instead
 *  of teleporting anyone to the unclamped template shape. */
export function kickoffEnd(layout: Layout, s: StageTransform): Record<string, V2> {
  const sit = LAYOUTS[layout] as unknown as Sit;
  const out: Record<string, V2> = {};
  for (const [id, a] of Object.entries(sit.actors)) out[id] = id === 'K' || id === 'hK' ? (a.at as V2) : unstage(kickoffSpot(id, stagePoint(a.at as V2, s), s), s);
  return out;
}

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

/** Pure. One rules result (rules2) becomes one shot list: an ACTION for the two reads, then a TAIL for what the rules decided.
 *  The stage places the whole template on the pitch (continuity offset, mirrored for a leftward attack);
 *  positions resolve in template space and are transformed once at the end, so relative shape never changes. */
export function buildMatchTurn(result: TurnResult, you: Side, stage: StageTransform = IDENTITY, bases?: Record<string, V2>): MatchTimeline {
  const layout: Layout = result.phase === 'MIDFIELD' ? 'mid' : 'attack', sit = LAYOUTS[layout] as unknown as Sit, youCarry = result.carrier === you;
  const A = (beats.atk as Record<string, any>)[result.atkRead], T: number = A.T, tailRaw = (beats.tails as Record<string, any>)[result.outcome];
  if (!A || !tailRaw) throw new Error(`no beat for ${result.atkRead} / ${result.outcome}`);
  const map = { $carrier: A.carrier, $def: A.def, $contact: A.contact };
  const defMoves: RawMove[] = (beats.def as Record<string, any[]>)[result.defRead].map(m => ({ a: m.a, t0: m.f0 * T, t1: m.f1 * T, to: m.to, ease: m.ease }));
  const tail = sub(tailRaw, map), d = T;
  const rawMoves: RawMove[] = [...A.moves, ...defMoves, ...tail.moves.map((m: RawMove) => shift(m, d))].map((m: RawMove) => sub(m, map));
  const rawBall: RawBall[] = [...A.ball, ...tail.ball.map((b: RawBall) => shift(b, d))];
  const end = new Map<string, V2>(bases ? Object.entries(bases) : Object.entries(sit.actors).map(([k, v]) => [k, v.at as V2]));
  const targetKeeper = keeperForAttack(stage);
  const mapActor = (a: string): string => (a === 'K' ? targetKeeper : a);
  if (targetKeeper === 'hK' && layout === 'attack') end.set('hK', EXTRAS.attack.hK.at as V2); // the remapped keeper move needs a template-space base
  const moves: Move[] = rawMoves.filter(m => end.has(m.a)).sort((a, b) => a.t0 - b.t0).map(m => {
    const id = mapActor(m.a), keeper = id === 'hK' || id === 'K';
    const rawFrom = (m.a === 'K' && targetKeeper === 'hK' ? end.get('hK') : end.get(m.a))!, to = pos(m.to, sit, end);
    end.set(m.a, to);
    // Keepers stay on their club's goal line; only the attack target is mirrored in world space.
    const from = keeper ? keeperPosition(rawFrom, stage) : stagePoint(rawFrom, stage), toS = keeper ? (stage.mirror ? [-to[0], to[1]] as V2 : to) : stagePoint(to, stage);
    return { a: id, t0: m.t0, t1: m.t1, from, to: toS, ease: m.ease ?? 'inout' };
  });
  const ids = Object.keys(sit.actors);
  const ball: BallSeg[] = rawBall.map(b => b.carry ? { carry: mapActor(b.carry), t0: b.t0, t1: b.t1 } : {
    t0: b.t0, t1: b.t1, arc: b.arc ?? 0, ease: b.ease ?? 'inout',
    from: b.from && !ids.includes(b.from) ? stagePoint(pos(b.from, sit, end), stage) : undefined, fromActor: b.from && ids.includes(b.from) ? mapActor(b.from) : undefined,
    to: b.to && !ids.includes(b.to) ? stagePoint(pos(b.to, sit, end), stage) : undefined, toActor: b.to && ids.includes(b.to) ? mapActor(b.to) : undefined });
  const dur = T + tail.dur, fx: Fx[] = [...A.fx, ...tail.fx.map((f: Fx) => shift(f, d))];
  // Animation cues (slides, dives, celebrations): the action's own cues plus the tail's shifted into
  // the tail's time frame, placeholders resolved, then mapped to the mirrored keeper where needed.
  const clips: ClipCue[] = [...(A.clips ?? []), ...(tail.clips ?? []).map((c: ClipCue) => shift(c, d))]
    .map((c: ClipCue) => sub(c, map))
    .map(c => ({ ...c, a: mapActor(c.a) }))
    .filter(c => end.has(c.a));
  let shots = [...A.shots, ...tail.shots.map((s: { t: number }) => shift(s, d))] as Beat['shots'];
  if (!youCarry) shots = shots.map(s => ({ ...s, shot: s.shot === 'behind_carrier' ? 'behind_defender' : s.shot }));
  const tone = toneOf(result.outcome, youCarry), w = (beats.words as Record<string, Record<string, string[]>>)[youCarry ? 'carry' : 'defend'][result.outcome];
  const why = (beats.why as Record<string, Record<string, string>>)[result.atkRead][result.defRead];
  const stampSub = result.goal ? (tone === 'win' ? 'YOU SCORE' : 'THEY SCORE') : tone === 'win' ? 'YOU WIN THE DUEL' : tone === 'lose' ? 'THEY WIN THE DUEL' : 'STAND-OFF';
  const beat: MatchBeat = { key: `${result.atkRead}_${result.defRead}_${result.outcome}`, tone, stamp: w[0], caption: `${why}. ${w[1]}`, dur, mood: tone === 'win' ? (result.goal ? 1 : 0.8) : tone === 'lose' ? 0.1 : 0.5, cue: result.outcome.toLowerCase(),
    shots, kick: A.kick, moves, ball, fx, clips, stampAt: d + (tail.stampAt ?? 0.3), stampSub };
  const defend = !youCarry, TM = timingData;
  const phases: Phase[] = [
    { name: 'broadcast', dur: TM.broadcast, shot: 'wide_broadcast', mood: 0.35 }, { name: 'freeze', dur: TM.freeze, shot: defend ? 'behind_defender' : 'behind_carrier', mood: 0.05 },
    { name: 'commit', dur: TM.commit, shot: defend ? 'commit_defend2' : 'commit_creep', mood: 0.6 }, { name: 'lock', dur: TM.lock, shot: defend ? 'commit_defend2' : 'commit_creep', mood: 0.6 },
    { name: 'reveal', dur: TM.reveal, shot: defend ? 'commit_defend2' : 'commit_creep', mood: 0.6 }, { name: 'consequence', dur, shot: shots[0].shot, mood: beat.mood }, { name: 'reset', dur: TM.reset, shot: 'wide_broadcast', mood: 0.3 },
  ];
  return { layout, youCarry, phases, beat, reads: { you: youCarry ? result.atkRead : result.defRead, them: youCarry ? result.defRead : result.atkRead }, tone, outcome: result.outcome, goal: result.goal, stage };
}
