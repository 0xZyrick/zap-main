import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector';
import { ColorCurves } from '@babylonjs/core/Materials/colorCurves';
import { createStadiumScene, type Tier } from './stadium-scene';
import { loadKitAssets, spawnKitActor, makeBall, makeTrail, makeRing, recolorKit, type Actor } from './actors';
import { BeatPlayer, outfieldClip } from './beat-player';
import { sfx } from '../audio/sfx';
import { MomentHud, CLUBS } from '../hud/moment-hud';
import clubsData from '../data/clubs.json';
import { Matrix } from '@babylonjs/core/Maths/math.vector';
import { buildMatchTurn, LAYOUTS, stageSituation, stagePoint, kickoffEnd, keeperForAttack, mirrorForAttack, IDENTITY, type Layout, type MatchTimeline, type Phase, type StageTransform } from '../director/match-director';
import { clockPlan, createMatch, playTurn, readsFor, safeRead } from '../rules2/engine';
import { CHAIN, READ_IDX, READ_NAMES } from '../chain/config';
import { BotMatch } from '../chain/bot-client';
import { saveTranscript } from '../chain/transcript';
import { FORMATIONS } from '../rules2/formations';
import type { FormationId } from '../rules2/types';
import { chooseRead, styleRead } from '../rules2/ai';
import { bySlug, judge, type Scenario } from '../challenges/scenarios';
import { track } from '../app/analytics';
import { clubById } from '../data/ecosystems';
import { clubRead, teamOf } from '../league/styles';
import { other, type MatchState, type Read, type Side, type TurnResult } from '../rules2/types';
import { KITS, SKIN_TONES, HAIR_COLOURS, type Kit } from './remy';
import { sideForActor } from './team-side';
import extrasData from '../data/extras.json';
import { SITUATION as _unused } from '../director/director';
import timing from '../data/moment-timing.json';
void _unused;

const q = new URLSearchParams(location.search);
const autoTier = (): Tier => ((navigator as { deviceMemory?: number }).deviceMemory ?? 4) <= 3 || navigator.hardwareConcurrency <= 4 ? 'low' : 'high';
const tier: Tier = q.get('tier') === 'low' ? 'low' : q.get('tier') === 'high' ? 'high' : autoTier();
const manual = q.has('manual'), YOU: Side = 'home', THEM: Side = 'away', seed0 = Number(q.get('seed') ?? 1 + Math.floor(Math.random() * 1e6));
// On-chain matches (the app passes cm = the chain match id): the contract plays half-time after turn 10, so use a seed whose clock agrees. The roll and the zone coin come from both salts.
const chainId = q.get('cm');
let seed = seed0; if (chainId) while (clockPlan(seed).halfTurn !== 10) seed++;
/** Config-driven short scenario (`?scenario=slug`): a 3-6 read match that starts mid-story with a win condition. */
const sc: Scenario | null = q.has('scenario') ? bySlug(q.get('scenario')) : null;
const loading = document.getElementById('loading')!;

const app = await createStadiumScene(document.getElementById('view') as HTMLCanvasElement, { tier, manual, sponsorUrl: 'auto', onProgress: s => (loading.textContent = `LOADING ${s.toUpperCase()}`) });
const { scene, rig, crowd } = app;
{ const sm = crowd.setMood.bind(crowd); crowd.setMood = (v: number) => { sm(v); sfx.mood(v); }; }

// ---- kits: club colour only on the clothing, normal skin tones, squad numbers ----------------
const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return 0.299 * r + 0.587 * g + 0.114 * b; };
const NUMBERS: Record<string, number> = { C: 10, A: 9, B: 7, dC: 6, dW: 11, dL: 4, K: 1, hK: 1, hD1: 2, hD2: 3, hD3: 4, hD4: 5, hM1: 6, hM2: 8, hS1: 11, aD1: 2, aD2: 3, aD3: 5, aD4: 8, aF1: 7, aF2: 9, aF3: 14 };
const hash = (s: string) => [...s].reduce((a, c) => ((a * 33 + c.charCodeAt(0)) >>> 0), 5381);
const GK_HOME: Kit = { ...KITS.keeper(), number: 1 }; // lime, guards the -x goal
const GK_AWAY: Kit = { ...KITS.keeper(), jersey: clubsData.keeper, socks: clubsData.keeper, number: 1 }; // orange, guards the +x goal
/** Kits are side-mapped, and the sides swap with possession (see restage). Skin, hair and build vary per player. */
function teamKit(id: string, side: Side): Kit {
  if (id === 'hK') return GK_HOME;
  if (id === 'K') return GK_AWAY;
  const club = side === YOU ? CLUBS.you.color : CLUBS.them.color, h = hash(id);
  const base = side === YOU
    ? { jersey: club, shorts: '#0B1428', socks: club, boots: '#111418', trim: '#FFFFFF', sole: '#ECEBE4', numberColour: '#FFFFFF' }
    : { jersey: club, shorts: '#F1EEE4', socks: club, boots: '#111418', trim: '#0B1428', sole: '#0B1428', numberColour: lum(club) > 150 ? '#0B1428' : '#FFFFFF' };
  return { ...base, number: NUMBERS[id] ?? 12, skin: SKIN_TONES[h % SKIN_TONES.length], hair: HAIR_COLOURS[(h >> 3) % HAIR_COLOURS.length], bald: (h >> 6) % 5 === 0, height: 0.96 + ((h >> 9) % 9) / 100, width: 0.96 + ((h >> 12) % 7) / 100 };
}

const assets = await loadKitAssets(scene);
// 11 v 11: the seven cast actors perform authored beats; the other 15 use formation anchors and adjust
// their support positions around the ball so the pitch reads as a coordinated match, not a 5-a-side drill.
const CAST = ['C', 'A', 'B', 'dC', 'dW', 'dL', 'K'], FULL = new Set(['C', 'dC']);
const EXTRA_IDS = ['hK', 'hD1', 'hD2', 'hD3', 'hD4', 'hM1', 'hM2', 'hS1', 'aD1', 'aD2', 'aD3', 'aD4', 'aF1', 'aF2', 'aF3'];
const IDS = [...CAST, ...EXTRA_IDS];
const EXTRAS = extrasData as unknown as Record<Layout, Record<string, { at: number[]; face: number }>>;
const actors: Record<string, Actor> = {};
const lay = (l: Layout) => LAYOUTS[l] as unknown as { title: string; actors: Record<string, { team: string; at: number[]; face: number }>; lanes: Record<string, { points: number[][] }>; defLanes: Record<string, { points: number[][] }>; ballStart: number[] };
const CLAMP_N = (v: number, n: number) => Math.min(n, Math.max(-n, v));
const LATERAL = 14, LONGITUDE = 14; // how far the staged situation may sit wide of / along the middle from where the last play died
for (const id of IDS) {
  const a = lay('attack').actors[id] ?? lay('mid').actors[id] ?? EXTRAS.attack[id] ?? EXTRAS.mid[id];
  const gk = id === 'K' || id === 'hK';
  actors[id] = spawnKitActor(scene, assets, id, teamKit(id, YOU), new Vector3(a.at[0], 0.1, a.at[1]), a.face, { lod: !FULL.has(id), pose: gk ? 'gk_idle' : 'idle' });
}
const ball = makeBall(scene, new Vector3(-28, 0.22, -8)), trail = makeTrail(scene, ball), ring = makeRing(scene);
Object.assign(app.anchors, { ball: () => ball.position, carrier: () => actors.C.node.position, defender: () => actors.dC.node.position, keeper: () => actors[keeperForAttack(stage)].node.position });
const cc = new ColorCurves(); scene.imageProcessingConfiguration.colorCurves = cc; scene.imageProcessingConfiguration.colorCurvesEnabled = true; scene.imageProcessingConfiguration.isEnabled = true;
cc.highlightsHue = 42; cc.highlightsDensity = 18; cc.highlightsSaturation = 12; cc.shadowsHue = 232; cc.shadowsDensity = 22; cc.shadowsSaturation = 14; // static grade: warm highlights, cool shadows, kept subtle

// ---- match state (rules v2) -----------------------------------------
const formation = (sc ? sc.formation : q.get('form')) as FormationId | null, embedded = window.parent !== window; // inside the app shell the shell shows the result card
const rival = q.has('club') ? clubById(q.get('opp')) : null; // league match: the opponent brings its own strength and style
const oppRead = (s: MatchState): Read => (sc ? styleRead(s, THEM, sc.opponentStyle) : rival ? clubRead(s, THEM, rival) : chooseRead(s, THEM));
/** On-chain match: the bot plays the away side through commit and reveal, and the signed transcript is kept for settle_match. */
const chainMatch = chainId && CHAIN.botUrl ? new BotMatch({ botUrl: CHAIN.botUrl, matchId: BigInt(chainId), player: BigInt(q.get('cp') ?? '0') }) : null;
const chainFail = (e: unknown): void => { console.error('chain', e); if (ended) return; ended = true; if (embedded) window.parent.postMessage({ zap: 'chainerror', message: String((e as Error)?.message ?? e) }, location.origin); };
let state: MatchState = sc
  ? createMatch(seed, { home: { formation: sc.formation }, ...(rival ? { away: teamOf(rival) } : {}), totalTurns: sc.turns,
      start: { minute: sc.start.minute, score: { home: sc.start.you, away: sc.start.them }, possession: sc.start.possession === 'them' ? THEM : YOU, phase: sc.start.phase, momentum: sc.start.momentum } })
  : createMatch(seed, { ...(formation && formation in FORMATIONS ? { home: { formation } } : {}), ...(rival ? { away: teamOf(rival) } : {}) }), pending: { next: MatchState; result: TurnResult } | null = null, tl: MatchTimeline | null = null, player: BeatPlayer | null = null;
let forced: Read | null = (q.get('opp') as Read) || null, auto: Read | null = (q.get('auto') as Read) || null, you: Read | null = null, opp: Read = 'COVER';
let phase: Phase & { t: number } = { name: 'broadcast', dur: timing.broadcast, shot: 'wide_broadcast', mood: 0.35, t: 0 };
let hold = 0, sat = 0, satTarget = 0, stampShown = false, gainShown = false, first = true, restaged = true, minute = sc ? sc.start.minute : 0, ended = false;
let secondHalf = minute >= 45;
let restartWide = false; // the full-stadium establishing view is reserved for real restarts (kick-off, goal, half-time)
let rollTarget = new Vector3(0, 0.22, 0); // where the kickoff roll ends: frozen each broadcast so the carrier can turn to watch the ball without the ball chasing his facing
// ---- play continuity ---------------------------------------------------------------
// The match keeps its place on the pitch: `stage` is where this turn's situation is staged (continuity
// from where the ball died, mirrored for a leftward attack), `ballEnd` remembers where the last beat left the
// ball, and `kickoff` marks real restarts (goal, half-time, kick-off) which alone stage from the centre.
let stage: StageTransform = IDENTITY, ballEnd: Vector3 | null = null, kickoff = !sc, rollIn = true, rollFrom = new Vector3(0, 0.22, 0); // a challenge starts mid-story: no centre kick-off
let stagedKickoff = false; // the CURRENT turn was staged as a real centre kick-off (own-half clamp + centre-spot ball)
/** Between-turn flow: the ball receiver stays on it and takes the next action. Jammed/drawn plays
 *  return the ball to its sender; only a genuinely loose ball needs to be collected. */
let repo: { from: Record<string, Vector3>; to: Record<string, [number, number]>; face: Record<string, number>; clip: Record<string, string>; lag: Record<string, number>; ballFrom: Vector3; elapsed: number; dur: number; holder: string | null; collect: string | null; heldAt: number; leg: { from: Vector3; t: number; dur: number; arc: number; toActor?: string } | null; jam: boolean; returnTo: Actor | null } | null = null;
/** Receiver and sender from the previous beat. The sender is retained by actor identity so role
 *  promotion does not break a required back-pass. */
let handoff: { holder: string | null; sender: Actor | null; previous: Side; jam: boolean } | null = null;
/** Role ids that represent the current possessing side before a turnover restage. */
const MINE = IDS.filter(id => id === 'C' || id === 'A' || id === 'B' || (id.startsWith('h') && id !== 'hK'));
const REPO_DUR = 2.4; // baseline jog time; restage scales it by the farthest walk (1.6-4.6 s)
const isOutfielder = (id: string) => IDS.includes(id) && id !== 'K' && id !== 'hK';
function promoteToCarrier(id: string): void {
  if (!isOutfielder(id) || id === 'C') return;
  [actors.C, actors[id]] = [actors[id], actors.C];
}
app.anchors.goal = () => new Vector3(stage.mirror ? -52.5 : 52.5, 0, Math.max(-12, Math.min(12, ball.position.z))); // film the net the play actually runs at; slides along the goal line so the ball stays framed
const layoutOf = (s: MatchState): Layout => (s.phase === 'MIDFIELD' ? 'mid' : 'attack');
/** Where this turn's situation sits: the carrier picks the ball up where the last beat left it. The final
 *  third keeps its authored distance from the goal (only the flank carries), midfield marches within band. */
function computeStage(s: MatchState, isKickoff: boolean): StageTransform {
  const mirror = mirrorForAttack(s.possession, YOU, secondHalf);
  const half = { mirror, secondHalf };
  if (isKickoff || !ballEnd) {
    if (!isKickoff) return { ...half, dx: 0, dz: 0 };
    // A real kick-off: the taker stands 1.2 m behind the ball, which sits ON the centre spot; the rest
    // of the shape clamps into the own halves (stageSituation kickoff), so the restart reads true.
    const cT = lay('mid').actors.C.at;
    return { ...half, dx: (mirror ? 1.2 : -1.2) - (mirror ? -cT[0] : cT[0]), dz: -cT[1] };
  }
  const cT = lay(layoutOf(s)).actors.C.at;
  const lateralMirror = ballEnd.z < 0, carrierZ = lateralMirror ? -cT[1] : cT[1];
  if (s.phase === 'ATTACK') return { ...half, dx: 0, dz: CLAMP_N(ballEnd.z, LATERAL) - carrierZ, lateralMirror };
  const ax = mirror ? -cT[0] : cT[0];
  return { ...half, dx: CLAMP_N(ballEnd.x, LONGITUDE) - ax, dz: CLAMP_N(ballEnd.z, LATERAL) - carrierZ, lateralMirror };
}
const hud = new MomentHud(document.getElementById('hud')!, [], q.has('debug'), o => (forced = o as Read | null));
if (sc) hud.mission(sc.win.label);
if (sc) { const comp = document.querySelector('.comp'); if (comp) comp.innerHTML = `<span class="kicker">${sc.turns} reads left</span><span>${sc.win.label}</span>`; }
const ORDER: Record<string, string[]> = { 'mid-atk': ['LONG', 'DRIVE', 'WIDE'], 'attack-atk': ['HOLD', 'FINISH', 'SPLIT'], 'mid-def': ['COVER', 'PRESS', 'DROP'], 'attack-def': ['COVER', 'PRESS', 'DROP'] };
const setScore = () => hud.scoreboard(state.score.home, state.score.away, `${minute}'`);
const toScreen = (p: Vector3) => { const eng = app.engine, cam = scene.activeCamera!, w = eng.getRenderWidth(), h = eng.getRenderHeight(), v = Vector3.Project(p, Matrix.Identity(), scene.getTransformMatrix(), cam.viewport.toGlobal(w, h)); return { x: Math.min(0.85, Math.max(0.15, v.x / w)), y: Math.min(0.45, Math.max(0.12, v.y / h - 0.1)) }; };
/** The mini-map follows the STAGED play: x from the carrier's real spot on the pitch, zone from how wide he is. */
const fieldStage = (): number => Math.min(0.9, Math.max(0.1, (actors.C.node.position.x + 52.5) / 105));
const stageZone = (): 'LEFT' | 'CENTER' | 'RIGHT' => { const z = actors.C.node.position.z; return z < -8 ? 'LEFT' : z > 8 ? 'RIGHT' : 'CENTER'; };
const TARGET_ACTOR: Record<string, string> = { LONG: 'B', DRIVE: 'C', WIDE: 'A' };
const targetBadges = () => {
  if (!youCarry() || !scene.activeCamera) return [];
  const eng = app.engine, w = eng.getRenderWidth(), h = eng.getRenderHeight(), viewport = scene.activeCamera.viewport.toGlobal(w, h);
  return dockReads().flatMap((read, i) => {
    const actor = actors[TARGET_ACTOR[read]];
    if (!actor?.node.isEnabled()) return [];
    const head = actor.node.position.add(new Vector3(0, 2.4, 0));
    const p = Vector3.Project(head, Matrix.Identity(), scene.getTransformMatrix(), viewport);
    if (p.z < 0 || p.z > 1) return [];
    return [{ read, number: i + 1, x: p.x / w, y: p.y / h }];
  });
};
const clubOf = (s: Side) => (s === YOU ? 'you' : 'them') as 'you' | 'them';
const setIntel = () => hud.intel(state.history[THEM].slice(-3).map(h => h.read));
setScore(); setIntel(); hud.momentum(state.teams[YOU].momentum); hud.field(fieldStage(), stageZone());

try { await Promise.race([document.fonts.load('italic 800 40px "Barlow Condensed"'), new Promise(r => setTimeout(r, 1500))]); } catch { /* fall back to the system condensed font */ }
type TurnLog = { m: number; yr: string; or: string; w: 'you' | 'them' | 'even'; g: 'you' | 'them' | null; mo: number };
const turnLog: TurnLog[] = [];
const modeName = () => (sc ? 'challenge' : 'standalone') as 'challenge' | 'standalone';
/** Every committed read becomes one `turn_committed` event: inside the app shell it rides postMessage
 *  (the shell owns analytics, so the funnel never double-counts); standalone runs track directly. */
const emitTurn = (r: Read): void => {
  const props = { read: r, carried: youCarry(), turn: state.turn + 1, scenario: sc?.slug ?? '', opponent: CLUBS.them.code };
  if (embedded) window.parent.postMessage({ zap: 'turn', ...props }, location.origin);
  else track('turn_committed', { mode: modeName(), ...props });
};
const logTurn = (r: TurnResult): void => { const mine = r.carrier === YOU; turnLog.push({ m: r.minute, yr: mine ? r.atkRead : r.defRead, or: mine ? r.defRead : r.atkRead, w: r.base === 'neutral' ? 'even' : (r.base === 'win' ? r.carrier : other(r.carrier)) === YOU ? 'you' : 'them', g: r.goal ? (r.carrier === YOU ? 'you' : 'them') : null, mo: r.momentumDelta[YOU] }); };
const postFull = (h: number, a: number, stoppage: number, early: boolean): void => { const reads = { you: state.history[YOU].map(x => x.read), them: state.history[THEM].map(x => x.read) }; if (embedded) window.parent.postMessage({ zap: 'fulltime', you: h, them: a, stoppage, reads, turns: turnLog, seed, early, chain: !!chainMatch && !early,
  ...(sc ? { scenario: { slug: sc.slug, startYou: sc.start.you, startThem: sc.start.them, label: sc.win.label, won: judge(sc, { you: h, them: a }).ok } } : {}) }, location.origin); };
/** Leaving early must not bank a lead in the league: the rest of the match is played out at once, with your picks made at random. */
hud.onEnd = () => {
  if (ended) return; ended = true; hud.timer(null); ring.follow(null); hud.banner('');
  const play = (r: TurnResult, next: MatchState) => { logTurn(r); state = next; minute = r.minute; };
  if (pending && !['broadcast', 'freeze', 'commit', 'reset'].includes(phase.name)) play(pending.result, pending.next); // a pick already made stands
  while (!state.finished) { const mine = readsFor(state, YOU), turn = playTurn(state, { [YOU]: mine[Math.floor(Math.random() * mine.length)], [THEM]: oppRead(state) } as Record<Side, Read>); play(turn.result, turn.next); }
  setScore(); sfx.fullTime(); postFull(state.score.home, state.score.away, 0, true);
};
function restage(s: MatchState, smooth = false): void {
  const L = layoutOf(s), sit = stageSituation(L, stage, stagedKickoff), carrierSide = s.possession;
  if (smooth) {
    const received = !!handoff?.holder && isOutfielder(handoff.holder);
    let holder = received ? handoff!.holder : null;
    let collect = false;
    if (!received) {
      const candidates = handoff && handoff.previous !== s.possession
        ? IDS.filter(id => isOutfielder(id) && !MINE.includes(id))
        : MINE.filter(isOutfielder);
      let nearest = '', distance = Infinity;
      for (const id of candidates) {
        const n = actors[id].node.position, d = Math.hypot(n.x - ball.position.x, n.z - ball.position.z);
        if (d < distance) { distance = d; nearest = id; }
      }
      holder = nearest || null;
      collect = !!holder && distance > 0.9;
    }
    const sender = handoff?.sender ?? null;
    if (holder) promoteToCarrier(holder);
    repo = { from: {}, to: {}, face: {}, clip: {}, lag: {}, ballFrom: ball.position.clone(), elapsed: 0, dur: REPO_DUR, holder: holder && !collect ? 'C' : null, collect: holder && collect ? 'C' : null, heldAt: 0, leg: null, jam: !!handoff?.jam, returnTo: sender };
    handoff = null;
  }
  let maxD = 0;
  for (const id of IDS) {
    const a = sit.actors[id], ac = actors[id]; ac.node.setEnabled(!!a); ac.blob.setEnabled(!!a); if (!a) continue;
    const side = sideForActor(id, carrierSide);
    const keeper = id === 'K' || id === 'hK';
    if (smooth && !keeper) { repo!.from[id] = ac.node.position.clone(); repo!.to[id] = [a.at[0], a.at[1]]; repo!.face[id] = (a.face * Math.PI) / 180; repo!.lag[id] = (hash(id) % 7) * 0.045; const dd = Math.hypot(a.at[0] - repo!.from[id].x, a.at[1] - repo!.from[id].z); if (dd > maxD) maxD = dd; } // jog in, staggered starts so the group moves like people, not like a swarm
    else { ac.node.position.set(a.at[0], 0.1, a.at[1]); ac.blob.position.set(a.at[0], 0.13, a.at[1]); } // keepers and real restarts: straight to the spot
    ac.node.rotationQuaternion = Quaternion.FromEulerAngles(0, (a.face * Math.PI) / 180, 0);
    recolorKit(ac, teamKit(id, side));
    ac.remy?.play(keeper ? 'gk_idle' : 'idle', { at: 0.12 });
  }
  if (smooth && maxD > 0) repo!.dur = Math.min(4.6, Math.max(1.6, maxD / 11)); // a sprint across the pitch takes longer than a stroll into shape
}
/** The ball carrier always faces the ball: he watches a pass travel toward him and keeps it in
 *  front of his chest once it is at his feet. Not applied while the beat player directs him. */
function faceCarrier(dt: number): void {
  const a = actors['C']; if (!a?.node.isEnabled()) return;
  const dx = ball.position.x - a.node.position.x, dz = ball.position.z - a.node.position.z;
  if (Math.hypot(dx, dz) < 0.05) return; // standing on the ball spot
  const q = Quaternion.FromEulerAngles(0, Math.atan2(dx, dz), 0);
  a.node.rotationQuaternion = Quaternion.Slerp(a.node.rotationQuaternion ?? q, q, Math.min(1, dt * 7));
}
/** Ease the cast into the staged shape while the receiver keeps the ball into the next action. */
function repoStep(dt: number): void {
  const r = repo!; r.elapsed += dt;
  const feet = (id: string): Vector3 => { const n = actors[id].node.position, f = actors[id].node.rotationQuaternion, fw = new Vector3(0, 0, 1); fw.rotateByQuaternionToRef(f ?? Quaternion.Identity(), fw); return new Vector3(n.x + fw.x * 0.9, 0.22, n.z + fw.z * 0.9); };
  if (r.collect && !r.holder) { // the collector leaves the group and fetches the loose ball at once
    const ac = actors[r.collect], n = ac.node.position, dx = ball.position.x - n.x, dz = ball.position.z - n.z, d = Math.hypot(dx, dz);
    if (d > 0.5) {
      const step = Math.min(d, 4.2 * dt);
      ac.node.position.set(n.x + (dx / d) * step, 0.1 + 0.05 * Math.abs(Math.sin(r.elapsed * 11)), n.z + (dz / d) * step);
      ac.blob.position.set(ac.node.position.x, 0.13, ac.node.position.z);
      ac.node.rotationQuaternion = Quaternion.FromEulerAngles(0, Math.atan2(dx, dz), 0);
      const gait = d > 6 ? 'run' : 'jog'; // a ball lying far away is sprinted to, not strolled to
      if (r.clip[r.collect] !== gait) { r.clip[r.collect] = gait; ac.remy?.play(gait); }
      r.dur = Math.max(r.dur, r.elapsed + d / 4.2 + 0.7); // he still has to reach his own spot afterwards
    } else { r.holder = r.collect; r.collect = null; r.heldAt = r.elapsed; r.from[r.holder] = ac.node.position.clone(); r.lag[r.holder] = Math.max(0.01, r.elapsed - 0.01); r.clip[r.holder] = ''; ac.remy?.play('idle'); }
  }
  for (const id of Object.keys(r.to)) {
    if (id === r.collect) continue; // the collector is fetching the ball; his jog to the spot resumes on pickup
    const ac = actors[id], to = r.to[id], fp = r.from[id];
    const lag = r.lag[id] ?? 0, f = Math.min(1, Math.max(0, (r.elapsed - lag) / Math.max(0.001, r.dur - lag))), e = f * f * (3 - 2 * f); // smoothstep, staggered per player
    const mdx = to[0] - fp.x, mdz = to[1] - fp.z, far = mdx * mdx + mdz * mdz;
    ac.node.position.set(fp.x + mdx * e, 0.1 + (far > 1 && f < 1 ? 0.05 * Math.abs(Math.sin((r.elapsed - lag) * 11)) : 0), fp.z + mdz * e);
    ac.blob.position.set(ac.node.position.x, 0.13, ac.node.position.z);
    const moving = far > 0.25 && f > 0 && f < 1;
    ac.node.rotationQuaternion = Quaternion.FromEulerAngles(0, moving ? Math.atan2(mdx, mdz) : r.face[id], 0); // face the jog, then the staged stance
    // Keep the carrier's gait purposeful while the ball rides at his feet; teammates can walk short shuffles.
    const pace = far / Math.max(0.4, r.dur), carrying = id === r.holder && !r.leg;
    const want = !moving ? 'idle' : outfieldClip(pace, carrying);
    if (want !== r.clip[id]) { r.clip[id] = want; ac.remy?.play(want); }
  }
  // The receiving player remains the next turn's carrier. Only a jammed/drawn play returns it to the sender.
  if (r.holder) {
    const senderId = r.jam && r.returnTo ? Object.keys(actors).find(id => actors[id] === r.returnTo) : undefined;
    if (!r.leg && r.holder === 'C' && senderId && senderId !== 'C' && r.elapsed >= r.heldAt + 0.55) {
      const to = feet(senderId), dist = Vector3.Distance(ball.position, to);
      r.leg = { from: ball.position.clone(), t: 0, dur: Math.min(1.05, Math.max(0.4, dist / 7.5)), arc: 0.5, toActor: senderId };
      actors[r.holder].remy?.play('pass', { loop: false, speed: 1.5 }); // the kick: distribute, or the jam back-pass
    }
    if (r.leg) {
      const L = r.leg; L.t += dt; const k = Math.min(1, L.t / L.dur), e = k * k * (3 - 2 * k), to = feet(L.toActor ?? 'C');
      ball.position.set(L.from.x + (to.x - L.from.x) * e, 0.22 + L.arc * 4 * k * (1 - k), L.from.z + (to.z - L.from.z) * e);
      if (k >= 1) {
        if (L.toActor && L.toActor !== 'C') {
          promoteToCarrier(L.toActor);
          for (const id of Object.keys(r.to)) { r.from[id] = actors[id].node.position.clone(); r.lag[id] = r.elapsed; }
          r.holder = 'C'; r.jam = false; r.returnTo = null;
        }
        r.leg = null;
      }
    } else ball.position.copyFrom(feet(r.holder)); // dribbling: the ball rides at his feet
  }
  if (r.elapsed >= r.dur && !r.leg && !r.collect) repo = null;
}
const youCarry = () => state.possession === YOU;
const key = () => `${layoutOf(state)}-${youCarry() ? 'atk' : 'def'}`;
/** The reads on offer, in dock order — the buttons, the keyboard numbers and the pitch markers all count 1..3 in this order. */
const dockReads = (): string[] => ORDER[key()].filter(r => readsFor(state, YOU).includes(r as Read));

function begin(name: Phase['name']): void {
  const base = tl?.phases.find(p => p.name === name) ?? { name, dur: (timing as Record<string, number>)[name] ?? 1, shot: 'wide_broadcast', mood: 0.3 };
  phase = { ...base, t: 0 }; crowd.setMood(phase.mood);
  const L = layoutOf(state), mine = youCarry();
  if (name === 'broadcast') {
    // the stage for this turn is decided now: real restarts (kick-off, after a goal, half-time) stage from the
    // centre, everything else continues from where the last beat actually left the ball
    const wasKickoff = kickoff; kickoff = false; rollIn = wasKickoff;
    stage = computeStage(state, wasKickoff); stagedKickoff = wasKickoff;
    ring.progress(null); hud.targetBadges([]); you = null; tl = null; player = null; pending = null;
    if (!repo) restage(state, !wasKickoff); // a real restart stages instantly; on continuity turns the jog is already running from the reset phase
    hud.reveal(false); hud.stamp(false); hud.gain(false); hud.enable(false); hud.timer(null); satTarget = 0; stampShown = gainShown = false;
    if (wasKickoff) rollFrom.set(0, 0.22, 0); // a real kick-off: the ball starts ON the centre spot
    else { const sits = stageSituation(L, stage); rollFrom.set(sits.ballStart[0], 0.22, sits.ballStart[1]); }
    const cA = stageSituation(L, stage, stagedKickoff).actors.C.at; rollTarget = new Vector3(cA[0] + (stage.mirror ? -0.9 : 0.9), 0.22, cA[1]); // the ball settles 0.9 m in front of the carrier's chest, on the side he attacks
    if (rollIn) ball.position.copyFrom(rollFrom); // kick-off roll from the centre spot
    else if (!repo) ball.position.copyFrom(rollTarget); // nobody had to move: park the ball at the taker
    // on continuity turns the ball is already in the holder's hands — repoStep carries it to the taker
    if (sc) { const readsLeft = document.querySelector('.comp .kicker'); if (readsLeft) readsLeft.textContent = `${Math.max(0, sc.turns - state.turn)} reads left`; }
    hud.setReads(dockReads()); hud.onPick = r => pick(r as Read);
    hud.field(fieldStage(), stageZone()); hud.caption(wasKickoff ? `KICK-OFF · ${mine ? 'YOUR BALL' : 'THEIR BALL'}` : `${L === 'mid' ? 'MIDFIELD' : mine ? 'IN THEIR BOX' : 'DEFEND YOUR BOX'} · ${mine ? 'YOUR BALL' : 'THEIR BALL'}`, '', clubOf(state.possession));
    if (first) { rig.snap('kickoff_wide', stage.mirror); first = false; } else if (restartWide) { rig.set('kickoff_wide', stage.mirror); restartWide = false; } else rig.set('wide_broadcast', stage.mirror);
  }
  if (name === 'freeze') { rig.set(mine ? 'behind_carrier' : 'behind_defender', stage.mirror); hud.caption(mine ? 'YOU HAVE THE BALL' : 'THEY ARE COMING', '', clubOf(state.possession)); satTarget = -40; }
  if (name === 'commit') {
    const o = readsFor(state, THEM); if (!chainMatch) opp = forced && o.includes(forced) ? forced : oppRead(state); rig.set(mine ? 'commit_creep' : 'commit_defend2', stage.mirror);
    hud.enable(true); hud.prompt(mine ? sc ? 'Choose 1, 2, or 3' : 'Pick your read' : 'Read their move'); hud.targetBadges(targetBadges()); satTarget = -10;
  }
  if (name === 'lock') { rig.punch(0.04); hud.timer(null); ring.progress(null); }
  if (name === 'reveal') { hud.targetBadges([]); const rr = pending!.result, winner = rr.base === 'neutral' ? 'even' : ((rr.base === 'win' ? rr.carrier : other(rr.carrier)) === YOU ? 'you' : 'them'); hud.reveal(true, you!, opp, winner as 'you' | 'them' | 'even', tl!.beat.caption); hold = timing.hitstopReveal; satTarget = 0; crowd.setMood(0.8); }
  if (name === 'consequence') {
    hud.reveal(false); const b = tl!.beat; hud.caption(b.caption, b.tone, clubOf(pending!.result.carrier), b.dur * 1000 - 300);
    player = new BeatPlayer(actors, ball, b, { punch: a => rig.punch(a), wipe: () => hud.wipe(), hitstop: () => {}, shot: s => rig.set(s, tl!.stage.mirror) }, stageSituation(tl!.layout, tl!.stage, stagedKickoff).actors);
  }
  if (name === 'replay') {
    hud.moment(false); hud.stamp(false); hud.gain(false); hud.burst(false); hud.wipe(); restage(state); skipReplay = false;
    const b = tl!.beat, st = stageSituation(tl!.layout, tl!.stage, stagedKickoff); ball.position.copyFrom(rollTarget); phase.dur = b.dur / REPLAY_SPEED + 0.5; crowd.setMood(0.7);
    player = new BeatPlayer(actors, ball, b, { punch: () => {}, wipe: () => hud.wipe(), hitstop: () => {}, shot: s => rig.set(s === 'behind_carrier' || s === 'behind_ball_low' ? 'replay_side' : s, tl!.stage.mirror) }, st.actors);
    rig.snap('replay_side', tl!.stage.mirror); hud.replay(true, clubOf(pending!.result.carrier), () => (skipReplay = true));
  }
  if (name === 'reset') {
    const r = pending!.result; ballEnd = ball.position.clone(); // where this play actually died: the next situation stages from here
    // who the play left holding the ball, and whether he was jammed: the receiver of a dead pass with
    // no chance plays the back-pass to the sender instead of distributing forward
    const segments = tl!.beat.ball, seg = [...segments].reverse().find(x => x.carry || x.toActor) ?? segments.at(-1);
    const senderId = [...segments].reverse().find(x => x.fromActor)?.fromActor ?? 'C';
    const jam = r.base === 'neutral' || ['KEEP_MIDFIELD', 'WASTED', 'SURVIVED'].includes(r.outcome);
    handoff = r.goal || r.halfTime ? null : {
      holder: seg?.carry ?? seg?.toActor ?? null,
      sender: actors[senderId] ?? actors.C,
      previous: r.carrier,
      jam,
    };
    logTurn(r); state = pending!.next; minute = r.minute; secondHalf = minute >= 45; kickoff = r.goal || r.halfTime; stagedKickoff = kickoff; stage = computeStage(state, kickoff); // teams change ends only when the clock reaches half-time
    restaged = false; rig.set('wide_broadcast', stage.mirror); player = null;
    if (r.goal || r.halfTime) restartWide = true; // a restart deserves the establishing view once
    hud.momentum(state.teams[YOU].momentum); setIntel(); setScore();
    if (r.fullTime) {
      ended = true; const h = state.score.home, a = state.score.away, jd = sc ? judge(sc, { you: h, them: a }) : null;
      if (chainMatch) saveTranscript(BigInt(chainId!), chainMatch.turns); // stored before settle_match is sent, so a failed call or a closed tab can retry
      const reads = { you: state.history[YOU].map(x => x.read), them: state.history[THEM].map(x => x.read) };
      if (embedded) postFull(h, a, r.stoppage, false);
      else { track('match_completed', { mode: modeName(), scenario: sc?.slug ?? '', opponent: CLUBS.them.code, you: h, them: a, outcome: h > a ? 'win' : h < a ? 'loss' : 'draw', early: false });
        hud.banner(jd ? (jd.ok ? 'Challenge won' : 'Challenge lost') : 'FULL TIME', `${CLUBS.you.name} v ${CLUBS.them.name}\n${r.stoppage ? `90+${r.stoppage}'` : "90'"} · ${h > a ? 'You win' : h < a ? 'You lose' : 'Draw'}${jd ? `\n${jd.line}` : ''}`, 'PLAY AGAIN', () => { const n = new URLSearchParams(location.search); n.set('seed', String(1 + Math.floor(Math.random() * 1e6))); location.search = `?${n}`; }, `${h} – ${a}`, MomentHud.compare(reads.you, reads.them)); }
      sfx.fullTime();
    } else if (r.halfTime) { phase.dur += 2.6; sfx.halfTime(); hud.banner('HALF TIME', `${CLUBS.you.name} v ${CLUBS.them.name}\n45+${r.stoppage}'`, '', () => {}, `${state.score.home} – ${state.score.away}`); }
  }
}

const REPLAY_SPEED = 0.8; let skipReplay = false;
function pick(r: Read): void {
  if (phase.name !== 'commit') return; const mine = readsFor(state, YOU); if (!mine.includes(r)) r = safeRead(state, YOU);
  you = r; sfx.pick(); hud.lock(r); emitTurn(r);
  if (chainMatch) { // the bot's read and the roll only exist after commit and reveal, so the lock animation covers the round trip
    const mine2 = r; pending = null; tl = null; begin('lock');
    chainMatch.turn(READ_IDX[mine2]).then(({ awayRead, roll10, zoneBit }) => {
      if (ended) return; // left early or failed while the bot was answering
      opp = READ_NAMES[awayRead] as Read;
      const next = playTurn(state, { [YOU]: mine2, [THEM]: opp } as Record<Side, Read>, { roll: roll10 / 10, zoneBit });
      pending = next; tl = buildMatchTurn(next.result, YOU, stage, stagedKickoff ? kickoffEnd(layoutOf(state), stage) : undefined);
    }).catch(chainFail);
    return;
  }
  const reads = { [YOU]: r, [THEM]: opp } as Record<Side, Read>; pending = playTurn(state, reads); tl = buildMatchTurn(pending.result, YOU, stage, stagedKickoff ? kickoffEnd(layoutOf(state), stage) : undefined); begin('lock');
}

function gainText(): string {
  const r = pending!.result, d = r.momentumDelta[YOU];
  if (r.goal) return `${pending!.next.score.home} – ${pending!.next.score.away}`;
  return d ? `MOMENTUM ${d > 0 ? '+' : ''}${d}` : 'NO CHANGE';
}

let trailOn = false; const lastBall = ball.position.clone(); trail.on(false);
const FAST = Math.max(1, Math.min(8, Number(q.get('fast') ?? 1) || 1)); // dev only: ?fast=4 runs the match clock 4x for tests
function update(dt: number): void {
  dt *= FAST;
  sat += (satTarget - sat) * Math.min(1, dt * 6); cc.globalSaturation = sat;
  {
    let carrier: string | null = null;
    if (!ended && phase.name === 'consequence' && player) carrier = player.carrierAt();
    else if (!ended && phase.name === 'reset' && handoff?.holder) carrier = handoff.holder;
    else if (!ended && repo) carrier = !repo.leg && repo.holder && !repo.collect ? repo.holder : null;
    else if (!ended && ['freeze', 'commit', 'lock', 'reveal'].includes(phase.name)) carrier = youCarry() ? 'C' : 'dC';
    ring.follow(carrier ? actors[carrier]?.node.position ?? null : null);
  }
  { const sp = dt > 0 ? Vector3.Distance(ball.position, lastBall) / dt : 0, fly = !ended && (phase.name === 'consequence' || phase.name === 'replay') && sp > 9; lastBall.copyFrom(ball.position); if (fly !== trailOn) { trailOn = fly; trail.on(fly); } }
  if (ended) return;
  if (hold > 0) { hold -= dt; return; }
  phase.t += dt; const p = phase, f = Math.min(1, p.t / p.dur);
  if (p.name === 'commit' && youCarry()) hud.targetBadges(targetBadges());
  if (!player) { if (repo) repoStep(dt); else faceCarrier(dt); } // the jog moves the whole cast; otherwise the carrier tracks the ball
  if (!player && !ended) hud.field(fieldStage(), stageZone()); // the mini-map glides with the play as it repositions
  if (p.name === 'broadcast' && rollIn) { const s = rollFrom, k = 1 - (1 - f) * (1 - f); ball.position.set(s.x + (rollTarget.x - s.x) * k, 0.22, s.z + (rollTarget.z - s.z) * k); } // the kick-off roll only happens on real restarts; on continuity turns the ball is already at his feet
  if (p.name === 'commit') { hud.timer(1 - f); ring.progress(1 - f); if (auto && p.t > 1.0) pick(auto); }
  if (p.name === 'replay' && player) { const done = player.update(dt * REPLAY_SPEED); if (skipReplay || (done && p.t >= p.dur)) { skipReplay = false; hud.replay(false); hud.wipe(); begin('reset'); } return; }
  if (p.name === 'consequence' && player && tl) {
    const done = player.update(dt), b = tl.beat;
    if (!stampShown && player.t >= b.stampAt) {
      stampShown = true; crowd.setMood(b.mood);
      if (tl.goal) { crowd.setMood(1); sfx.goal(pending!.result.carrier === YOU); hud.burst(true); hud.scoreboard(pending!.next.score.home, pending!.next.score.away, `${pending!.result.minute}'`); hud.moment(true, { club: clubOf(pending!.result.carrier), minute: `${pending!.result.minute}'`, score: `${pending!.next.score.home} – ${pending!.next.score.away}`, verdict: 'you' }); }
      else { if (b.tone !== 'same') sfx.duel(b.tone === 'win'); }
      if (!tl.goal) hud.stamp(true, b.tone, b.stamp, b.stampSub, toScreen(actors.C.node.position.add(new Vector3(0, 2.6, 0))));
    }
    if (!gainShown && player.t >= b.stampAt + 0.6) { gainShown = true; hud.gain(true, gainText(), b.tone); }
    if (done && p.t >= p.dur) begin(tl.goal ? 'replay' : 'reset');
    return;
  }
  if (p.name === 'reset' && p.t > 0.2 && !restaged) { restaged = true; restage(state, !kickoff); hud.stamp(false); hud.gain(false); hud.moment(false); }
  if (p.t >= p.dur && !ended) {
    const order: Phase['name'][] = ['broadcast', 'freeze', 'commit', 'lock', 'reveal', 'consequence', 'reset'];
    if (p.name === 'commit') { pick(safeRead(state, YOU)); return; }
    if (p.name === 'lock' && !pending) return; // waiting for the bot's reveal
    if (p.name === 'reset') hud.banner('');
    begin(order[(order.indexOf(p.name) + 1) % order.length]);
  }
}

if (chainMatch) { try { await chainMatch.open(); } catch (e) { chainFail(e); } }
begin('broadcast');
if (!embedded) track('match_started', { mode: modeName(), scenario: sc?.slug ?? '', opponent: CLUBS.them.code, formation: sc?.formation ?? (formation ?? '4-3-3') });
if (!manual) app.frameHooks.push(update);
const step = (s: number) => { for (let t = 0; t < s - 1e-9; t += 1 / 30) { update(1 / 30); rig.update(1 / 30); crowd.update(1 / 30); } };
(window as unknown as Record<string, unknown>).__zap = { app, match: { state: () => ({ phase: phase.name, t: +phase.t.toFixed(2), dur: phase.dur, turn: state.turn, possession: state.possession, mp: state.phase, score: state.score, minute, you, opp, outcome: tl?.outcome, ended }), advance: step, pick, setOpp: (o: Read | null) => (forced = o), auto: (a: Read | null) => (auto = a), tl: () => tl, getState: () => state, dbg: () => ({ repo: repo ? { holder: repo.holder, collect: repo.collect, elapsed: +repo.elapsed.toFixed(2), dur: +repo.dur.toFixed(2), leg: !!repo.leg, jam: repo.jam } : null, handoff, stage, ballEnd: ballEnd ? [Math.round(ballEnd.x), Math.round(ballEnd.z)] : null }) }, debug: { actors: () => actors, ball: () => ball.position.clone(), v3: Vector3, screenOf: (p: Vector3) => { const eng = app.engine, cam = scene.activeCamera!, w = eng.getRenderWidth(), h = eng.getRenderHeight(), v = Vector3.Project(p, Matrix.Identity(), scene.getTransformMatrix(), cam.viewport.toGlobal(w, h)); return { x: v.x / w, y: v.y / h }; } } };
loading.classList.add('done');
if (embedded) window.parent.postMessage({ zap: 'ready' }, location.origin);
