import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector';
import { ColorCurves } from '@babylonjs/core/Materials/colorCurves';
import { createStadiumScene, type Tier } from './stadium-scene';
import { loadKitAssets, spawnKitActor, makeBall, makeTrail, makeRing, type Actor } from './actors';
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
import { buildPaths } from './paths';
import { changeAfter, revealModel, type Change } from '../game/reveal';
import { newGoals, trackGoals, goalDone } from '../game/goals';
import { sideForActor, swapRoles, ATTACK_ROLES } from './team-side';
import { GRID, zoneMod } from '../rules2/grid';
import { recent } from '../rules2/ai';
import extrasData from '../data/extras.json';
import { SITUATION as _unused } from '../director/director';
import timing from '../data/moment-timing.json';
void _unused;

const q = new URLSearchParams(location.search);
const autoTier = (): Tier => ((navigator as { deviceMemory?: number }).deviceMemory ?? 4) <= 3 || navigator.hardwareConcurrency <= 4 ? 'low' : 'high';
const tier: Tier = q.get('tier') === 'low' ? 'low' : q.get('tier') === 'high' ? 'high' : autoTier();
const manual = q.has('manual'), YOU: Side = 'home', THEM: Side = 'away', seed0 = Number(q.get('seed') ?? 1 + Math.floor(Math.random() * 1e6));
// On-chain matches (the app passes cm = the chain match id). The roll and the zone coin come from both salts.
const chainId = q.get('cm');
const seed = seed0;
// The pick has no clock, except on-chain: the contract and bot service have not been checked for a time limit.
const timed = !!chainId;
const quietJam = q.get('jam') === 'big';
/** Config-driven short scenario (`?scenario=slug`): a scenario-length match that starts mid-story with a win condition. */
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
/** Kits are fixed to the body for the whole match (see bindTeams). Skin, hair and build vary per player. */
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
  actors[id] = spawnKitActor(scene, assets, id, teamKit(id, sideForActor(id, 'home')), new Vector3(a.at[0], 0.1, a.at[1]), a.face, { lod: !FULL.has(id), pose: gk ? 'gk_idle' : 'idle' });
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
let hold = 0, sat = 0, satTarget = 0, stampShown = false, first = true, minute = sc ? sc.start.minute : 0, ended = false;
const secondHalf = false; // ends never change: your side always attacks the same goal
let restartWide = false; // the full-stadium establishing view is reserved for real restarts (kick-off, goal, half-time)
let rollTarget = new Vector3(0, 0.22, 0); // where the kickoff roll ends: frozen each broadcast so the carrier can turn to watch the ball without the ball chasing his facing
// ---- play continuity ---------------------------------------------------------------
// The match keeps its place on the pitch: `stage` is where this turn's situation is staged (continuity
// from where the ball died, mirrored for a leftward attack), `ballEnd` remembers where the last beat left the
// ball, and `kickoff` marks real restarts (goal, half-time, kick-off) which alone stage from the centre.
let stage: StageTransform = IDENTITY, ballEnd: Vector3 | null = null, kickoff = !sc, rollIn = true, rollFrom = new Vector3(0, 0.22, 0); // a challenge starts mid-story: no centre kick-off
let stagedKickoff = false; // the CURRENT turn was staged as a real centre kick-off (own-half clamp + centre-spot ball)
/** Who the last play left on the ball (a role id); he takes the next action if his side still has it. */
let receiver: string | null = null;
/** Which squad currently fills the attacking roles. */
let bound: Side = 'home';
function bindTeams(side: Side): void { if (side !== bound) { swapRoles(actors); bound = side; } }
const isOutfielder = (id: string) => IDS.includes(id) && id !== 'K' && id !== 'hK';
function promoteToCarrier(id: string): void {
  if (!isOutfielder(id) || id === 'C') return;
  [actors.C, actors[id]] = [actors[id], actors.C];
  actors.C.name = 'C'; actors[id].name = id;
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
// Three per-match goals complement the main challenge mission when one is active.
let goalState = newGoals(seed);
hud.goals(goalState);
// ---- the line a card would play, drawn on the grass while you choose --------------------------
const pathSets: Record<string, ReturnType<typeof buildPaths>> = {};
let paths: ReturnType<typeof buildPaths> | null = null;
function preparePaths(): void {
  const L = layoutOf(state), mine = youCarry(), k = `${L}-${mine}`;
  paths?.show(false);
  paths = pathSets[k] ??= buildPaths(scene, mine ? lay(L).lanes : lay(L).defLanes, undefined, { defend: !mine });
  paths.setTransform(stage); paths.show(false);
}
function preview(r: string | null): void { if (phase.name !== 'commit') return; if (r) paths?.show(true, [r]); else paths?.show(false); }
if (sc) { const comp = document.querySelector('.comp'); if (comp) comp.innerHTML = `<span class="kicker">${sc.turns} reads left</span><span>${sc.win.label}</span>`; }
const ORDER: Record<string, string[]> = { 'mid-atk': ['LONG', 'DRIVE', 'WIDE'], 'attack-atk': ['HOLD', 'FINISH', 'SPLIT'], 'mid-def': ['COVER', 'PRESS', 'DROP'], 'attack-def': ['COVER', 'PRESS', 'DROP'] };
const setScore = () => hud.scoreboard(state.score.home, state.score.away, `${minute}'`);
const toScreen = (p: Vector3) => { const eng = app.engine, cam = scene.activeCamera!, w = eng.getRenderWidth(), h = eng.getRenderHeight(), v = Vector3.Project(p, Matrix.Identity(), scene.getTransformMatrix(), cam.viewport.toGlobal(w, h)); return { x: Math.min(0.85, Math.max(0.15, v.x / w)), y: Math.min(0.45, Math.max(0.12, v.y / h - 0.1)) }; };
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
const setIntel = () => hud.intel(theirRecent());
setScore();

try { await Promise.race([document.fonts.load('italic 800 40px "Barlow Condensed"'), new Promise(r => setTimeout(r, 1500))]); } catch { /* fall back to the system condensed font */ }
type TurnLog = { m: number; yr: string; or: string; w: 'you' | 'them' | 'even'; g: 'you' | 'them' | null; mo: number };
const turnLog: TurnLog[] = [];
const earned = () => goalState.goals.filter(g => goalDone(goalState, g.id));
const modeName = () => (sc ? 'challenge' : 'standalone') as 'challenge' | 'standalone';
/** Every committed read becomes one `turn_committed` event: inside the app shell it rides postMessage
 *  (the shell owns analytics, so the funnel never double-counts); standalone runs track directly. */
const emitTurn = (r: Read): void => {
  const props = { read: r, carried: youCarry(), turn: state.turn + 1, scenario: sc?.slug ?? '', opponent: CLUBS.them.code };
  if (embedded) window.parent.postMessage({ zap: 'turn', ...props }, location.origin);
  else track('turn_committed', { mode: modeName(), ...props });
};
const logTurn = (r: TurnResult): void => { const mine = r.carrier === YOU; turnLog.push({ m: r.minute, yr: mine ? r.atkRead : r.defRead, or: mine ? r.defRead : r.atkRead, w: r.base === 'neutral' ? 'even' : (r.base === 'win' ? r.carrier : other(r.carrier)) === YOU ? 'you' : 'them', g: r.goal ? (r.carrier === YOU ? 'you' : 'them') : null, mo: r.momentumDelta[YOU] }); };
const postFull = (h: number, a: number, stoppage: number, early: boolean): void => { const reads = { you: state.history[YOU].map(x => x.read), them: state.history[THEM].map(x => x.read) }; if (embedded) window.parent.postMessage({ zap: 'fulltime', you: h, them: a, stoppage, reads, turns: turnLog, goals: goalState.goals.map(g => ({ label: g.label, done: goalDone(goalState, g.id) })), seed, early, chain: !!chainMatch && !early,
  ...(sc ? { scenario: { slug: sc.slug, startYou: sc.start.you, startThem: sc.start.them, label: sc.win.label, won: judge(sc, { you: h, them: a }).ok } } : {}) }, location.origin); };
/** Leaving early must not bank a lead in the league: the rest of the match is played out at once, with your picks made at random. */
hud.onEnd = () => {
  if (ended) return; ended = true; hud.change(null); hud.reveal(null); paths?.show(false); hud.timer(null); ring.follow(null); hud.banner('');
  const play = (r: TurnResult, next: MatchState) => { logTurn(r); state = next; minute = r.minute; };
  if (pending && !['broadcast', 'freeze', 'commit', 'reset'].includes(phase.name)) play(pending.result, pending.next); // a pick already made stands
  while (!state.finished) { const mine = readsFor(state, YOU), turn = playTurn(state, { [YOU]: mine[Math.floor(Math.random() * mine.length)], [THEM]: oppRead(state) } as Record<Side, Read>); play(turn.result, turn.next); }
  setScore(); sfx.fullTime(); postFull(state.score.home, state.score.away, 0, true);
};
function restage(s: MatchState): void {
  const L = layoutOf(s), sit = stageSituation(L, stage, stagedKickoff);
  const holder = receiver ? actors[receiver] : null; receiver = null;
  bindTeams(s.possession);
  if (holder) { const id = ATTACK_ROLES.find(r => actors[r] === holder); if (id) promoteToCarrier(id); }
  for (const id of IDS) {
    const a = sit.actors[id], ac = actors[id]; ac.node.setEnabled(!!a); ac.blob.setEnabled(!!a); if (!a) continue;
    ac.node.position.set(a.at[0], 0.1, a.at[1]); ac.blob.position.set(a.at[0], 0.13, a.at[1]);
    ac.node.rotationQuaternion = Quaternion.FromEulerAngles(0, (a.face * Math.PI) / 180, 0);
    ac.remy?.play(id === 'K' || id === 'hK' ? 'gk_idle' : 'idle', { at: 0.12 });
  }
}
/** Where the ball waits when a turn opens: 0.9 m in front of the carrier. */
function carrierSpot(): Vector3 {
  const cA = stageSituation(layoutOf(state), stage, stagedKickoff).actors.C.at;
  return new Vector3(cA[0] + (stage.mirror ? -0.9 : 0.9), 0.22, cA[1]);
}
/** The screen change between two moments. Everything is re-set while it covers the pitch. */
let cutDone = false, change: Change = { kind: 'blur', title: '', sub: '' };
const CUTS = { jam: { secs: 1.05, covered: 0.3 }, blur: { secs: 1.2, covered: 0.45 } }; // card length, and how far in the pitch is safely hidden
/** The 3D payoff runs a little faster than authored, so it lands in about two to three seconds. */
const PAYOFF = 1.3;
let playedMinute = minute;
function setMoment(): void {
  restage(state);
  minute = nextMinute(); setScore();
  ball.position.copyFrom(kickoff ? new Vector3(0, 0.22, 0) : carrierSpot());
  rig.snap(restartWide ? 'kickoff_wide' : 'wide_broadcast', stage.mirror);
}
const nextMinute = (): number => clockPlan(state.seed, state.totalTurns, state.clockStart ?? 0).minutes[state.turn] ?? minute;
/** The ball carrier always faces the ball: he watches a pass travel toward him and keeps it in
 *  front of his chest once it is at his feet. Not applied while the beat player directs him. */
function faceCarrier(dt: number): void {
  const a = actors['C']; if (!a?.node.isEnabled()) return;
  const dx = ball.position.x - a.node.position.x, dz = ball.position.z - a.node.position.z;
  if (Math.hypot(dx, dz) < 0.05) return; // standing on the ball spot
  const q = Quaternion.FromEulerAngles(0, Math.atan2(dx, dz), 0);
  a.node.rotationQuaternion = Quaternion.Slerp(a.node.rotationQuaternion ?? q, q, Math.min(1, dt * 7));
}
const youCarry = () => state.possession === YOU;
const key = () => `${layoutOf(state)}-${youCarry() ? 'atk' : 'def'}`;
/** The reads on offer, in dock order — the buttons, the keyboard numbers and the pitch markers all count 1..3 in this order. */
const dockReads = (): string[] => ORDER[key()].filter(r => readsFor(state, YOU).includes(r as Read));

/** What each card beats and what beats it, straight from the rules grid, plus the zone bonus. Display only. */
function readHints(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of dockReads()) {
    const pairs: [string, string][] = youCarry()
      ? (['PRESS', 'COVER', 'DROP'] as const).map(d => [d, GRID[r as keyof typeof GRID][d]])
      : ORDER[`${layoutOf(state)}-atk`].map(a => { const b = GRID[a as keyof typeof GRID][r as 'PRESS']; return [a, b === 'win' ? 'lose' : b === 'lose' ? 'win' : b]; });
    const wins = pairs.filter(p => p[1] === 'win').map(p => p[0]), loses = pairs.filter(p => p[1] === 'lose').map(p => p[0]);
    const z = youCarry() ? zoneMod(state.zone, r as keyof typeof GRID) : 0;
    out[r] = [wins.length ? `✓ ${wins.join(' ')}` : '', loses.length ? `✗ ${loses.join(' ')}` : '', z ? `ZONE ${z > 0 ? '+' : ''}${z}` : ''].filter(Boolean).join('\n');
  }
  return out;
}
/** The opponent's recent reads in THIS situation (the same window the bot uses on you). */
const theirRecent = () => recent(state, THEM, youCarry() ? 'DEFEND' : layoutOf(state) === 'mid' ? 'MIDFIELD' : 'ATTACK');
function scout(): string {
  const seen = theirRecent(), top = seen.map(r => [r, seen.filter(x => x === r).length] as const).sort((a, b) => b[1] - a[1])[0];
  if (!top || top[1] < 2) return youCarry() ? 'Pick your read' : 'Read their move';
  return `Their habit: ${top[0]} ${top[1]} of ${seen.length}`;
}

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
    restage(state); // already set behind the time card; this covers the opening turn
    hud.reveal(null); hud.stamp(false); hud.reward([]); hud.enable(false); hud.timer(null); satTarget = 0; stampShown = false;
    if (wasKickoff) rollFrom.set(0, 0.22, 0); // a real kick-off: the ball starts ON the centre spot
    else { const sits = stageSituation(L, stage); rollFrom.set(sits.ballStart[0], 0.22, sits.ballStart[1]); }
    rollTarget = carrierSpot(); // the ball settles 0.9 m in front of the carrier's chest, on the side he attacks
    if (rollIn) ball.position.copyFrom(rollFrom); // kick-off roll from the centre spot
    else ball.position.copyFrom(rollTarget);
    if (sc) { const readsLeft = document.querySelector('.comp .kicker'); if (readsLeft) readsLeft.textContent = `${Math.max(0, sc.turns - state.turn)} reads left`; }
    hud.setReads(dockReads(), readHints()); setIntel(); hud.onPick = r => pick(r as Read);
    hud.caption(wasKickoff ? `KICK-OFF · ${mine ? 'YOUR BALL' : 'THEIR BALL'}` : `${L === 'mid' ? 'MIDFIELD' : mine ? 'IN THEIR BOX' : 'DEFEND YOUR BOX'} · ${mine ? 'YOUR BALL' : 'THEIR BALL'}`, '', clubOf(state.possession));
    if (wasKickoff) hud.showGoals(true, 3200);
    preparePaths(); hud.onHover = preview;
    if (first) { rig.snap('kickoff_wide', stage.mirror); first = false; } else if (restartWide) { rig.set('kickoff_wide', stage.mirror); restartWide = false; } else rig.set('wide_broadcast', stage.mirror);
  }
  if (name === 'freeze') { rig.set(mine ? 'behind_carrier' : 'behind_defender', stage.mirror); hud.caption(mine ? 'YOU HAVE THE BALL' : 'THEY ARE COMING', '', clubOf(state.possession)); satTarget = -40; }
  if (name === 'commit') {
    const o = readsFor(state, THEM); if (!chainMatch) opp = forced && o.includes(forced) ? forced : oppRead(state); rig.set(mine ? 'commit_creep' : 'commit_defend2', stage.mirror);
    hud.enable(true); { const habit = scout(); hud.prompt(habit.startsWith('Their habit') ? `${habit}. ${hud.howTo()}` : hud.howTo()); } if (!timed) hud.untimed(); hud.targetBadges(targetBadges()); satTarget = -10;
  }
  if (name === 'lock') { rig.punch(0.04); hud.timer(null); hud.showGoals(false); ring.progress(null); }
  if (name === 'reveal') { hud.targetBadges([]); hud.prompt(''); hud.reveal(revealModel(pending!.result, YOU)); hold = timing.hitstopReveal; satTarget = 0; crowd.setMood(0.8); }
  if (name === 'consequence') {
    hud.reveal(null); paths?.show(false); const b = tl!.beat; phase.dur = b.dur / PAYOFF; hud.caption(b.caption, b.tone, clubOf(pending!.result.carrier), phase.dur * 1000 - 300);
    player = new BeatPlayer(actors, ball, b, { punch: a => rig.punch(a), wipe: () => hud.wipe(), hitstop: () => {}, shot: s => rig.set(s, tl!.stage.mirror) }, stageSituation(tl!.layout, tl!.stage, stagedKickoff).actors);
  }
  if (name === 'replay') {
    hud.moment(false); hud.stamp(false); hud.burst(false); hud.wipe(); restage(state); skipReplay = false;
    const b = tl!.beat, st = stageSituation(tl!.layout, tl!.stage, stagedKickoff); ball.position.copyFrom(rollTarget); phase.dur = b.dur / REPLAY_SPEED + 0.5; crowd.setMood(0.7);
    player = new BeatPlayer(actors, ball, b, { punch: () => {}, wipe: () => hud.wipe(), hitstop: () => {}, shot: s => rig.set(s === 'behind_carrier' || s === 'behind_ball_low' ? 'replay_side' : s, tl!.stage.mirror) }, st.actors);
    rig.snap('replay_side', tl!.stage.mirror); hud.replay(true, clubOf(pending!.result.carrier), () => (skipReplay = true));
  }
  if (name === 'reset') {
    const r = pending!.result; ballEnd = ball.position.clone(); // where this play actually died: the next situation stages from here
    // who the play left holding the ball
    const seg = [...tl!.beat.ball].reverse().find(x => x.carry || x.toActor) ?? tl!.beat.ball.at(-1);
    receiver = r.goal || r.halfTime ? null : seg?.carry ?? seg?.toActor ?? null;
    logTurn(r);
    { const g = trackGoals(goalState, r, YOU); goalState = g.state; hud.goals(goalState); hud.reward(g.done); if (g.done.length) phase.dur += 1.2; }
    state = pending!.next; minute = playedMinute = r.minute; cutDone = false; kickoff = r.goal || r.halfTime; stagedKickoff = kickoff; stage = computeStage(state, kickoff);
    player = null;
    if (r.goal || r.halfTime) restartWide = true; // a restart deserves the establishing view once
    setScore();
    change = changeAfter(r, state.possession, YOU);
    if (quietJam && !r.goal && !r.halfTime) change = { ...change, kind: 'blur' }; // ?jam=big: steals blur too, the jam is kept for goals and half-time
    phase.dur = Math.max(phase.dur, CUTS[change.kind].secs + 0.4);
    if (r.fullTime) {
      ended = true; const h = state.score.home, a = state.score.away, jd = sc ? judge(sc, { you: h, them: a }) : null;
      if (chainMatch) saveTranscript(BigInt(chainId!), chainMatch.turns); // stored before settle_match is sent, so a failed call or a closed tab can retry
      const reads = { you: state.history[YOU].map(x => x.read), them: state.history[THEM].map(x => x.read) };
      if (embedded) postFull(h, a, r.stoppage, false);
      else { track('match_completed', { mode: modeName(), scenario: sc?.slug ?? '', opponent: CLUBS.them.code, you: h, them: a, outcome: h > a ? 'win' : h < a ? 'loss' : 'draw', early: false });
        hud.banner(jd ? (jd.ok ? 'Challenge won' : 'Challenge lost') : 'FULL TIME', `${CLUBS.you.name} v ${CLUBS.them.name}\n${r.stoppage ? `90+${r.stoppage}'` : "90'"} · ${h > a ? 'You win' : h < a ? 'You lose' : 'Draw'}${jd ? `\n${jd.line}` : ''}\n${earned().length} of ${goalState.goals.length} match goals`, 'PLAY AGAIN', () => { const n = new URLSearchParams(location.search); n.set('seed', String(1 + Math.floor(Math.random() * 1e6))); location.search = `?${n}`; }, `${h} – ${a}`, MomentHud.compare(reads.you, reads.them)); }
      sfx.fullTime();
    } else if (r.halfTime) { phase.dur += 2.6; sfx.halfTime(); hud.banner('HALF TIME', `${CLUBS.you.name} v ${CLUBS.them.name}\n${r.minute}${r.stoppage ? `+${r.stoppage}` : ''}'`, '', () => {}, `${state.score.home} – ${state.score.away}`); }
  }
}

const REPLAY_SPEED = 0.8; let skipReplay = false;
function pick(r: Read): void {
  if (phase.name !== 'commit') return; const mine = readsFor(state, YOU); if (!mine.includes(r)) r = safeRead(state, YOU);
  you = r; sfx.pick(); hud.lock(r); paths?.show(true, [r]); paths?.choose(r); emitTurn(r);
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

let trailOn = false; const lastBall = ball.position.clone(); trail.on(false);
const FAST = Math.max(1, Math.min(8, Number(q.get('fast') ?? 1) || 1)); // dev only: ?fast=4 runs the match clock 4x for tests
function update(dt: number): void {
  dt *= FAST;
  sat += (satTarget - sat) * Math.min(1, dt * 6); cc.globalSaturation = sat;
  {
    let carrier: string | null = null;
    if (!ended && phase.name === 'consequence' && player) carrier = player.carrierAt();
    else if (!ended && phase.name === 'reset') carrier = receiver;
    else if (!ended && ['freeze', 'commit', 'lock', 'reveal'].includes(phase.name)) carrier = youCarry() ? 'C' : 'dC';
    ring.follow(carrier ? actors[carrier]?.node.position ?? null : null);
  }
  { const sp = dt > 0 ? Vector3.Distance(ball.position, lastBall) / dt : 0, fly = !ended && (phase.name === 'consequence' || phase.name === 'replay') && sp > 9; lastBall.copyFrom(ball.position); if (fly !== trailOn) { trailOn = fly; trail.on(fly); } }
  paths?.update(dt);
  if (ended) return;
  if (hold > 0) { hold -= dt; return; }
  phase.t += dt; const p = phase, f = Math.min(1, p.t / p.dur);
  if (p.name === 'commit' && youCarry()) hud.targetBadges(targetBadges());
  if (!player) faceCarrier(dt);
  if (p.name === 'broadcast' && rollIn) { const s = rollFrom, k = 1 - (1 - f) * (1 - f); ball.position.set(s.x + (rollTarget.x - s.x) * k, 0.22, s.z + (rollTarget.z - s.z) * k); } // the kick-off roll only happens on real restarts; on continuity turns the ball is already at his feet
  if (p.name === 'commit') { if (timed) { hud.timer(1 - f, p.dur); ring.progress(1 - f); } if (auto && p.t > 1.0) pick(auto); }
  if (p.name === 'replay' && player) { const done = player.update(dt * REPLAY_SPEED); if (skipReplay || (done && p.t >= p.dur)) { skipReplay = false; hud.replay(false); hud.wipe(); begin('reset'); } return; }
  if (p.name === 'consequence' && player && tl) {
    const done = player.update(dt * PAYOFF), b = tl.beat;
    if (!stampShown && player.t >= b.stampAt) {
      stampShown = true; crowd.setMood(b.mood);
      if (tl.goal) { crowd.setMood(1); sfx.goal(pending!.result.carrier === YOU); hud.burst(true); hud.scoreboard(pending!.next.score.home, pending!.next.score.away, `${pending!.result.minute}'`); hud.moment(true, { club: clubOf(pending!.result.carrier), minute: `${pending!.result.minute}'`, score: `${pending!.next.score.home} – ${pending!.next.score.away}`, verdict: 'you' }); }
      else { if (b.tone !== 'same') sfx.duel(b.tone === 'win'); }
      if (!tl.goal) hud.stamp(true, b.tone, b.stamp, b.stampSub, toScreen(actors.C.node.position.add(new Vector3(0, 2.6, 0))));
    }
    if (done && p.t >= p.dur) begin(tl.goal ? 'replay' : 'reset');
    return;
  }
  if (p.name === 'reset') { // result on screen, then the screen change; players are moved only while it covers them
    const left = p.dur - p.t, cut = CUTS[change.kind];
    if (left <= cut.secs) hud.change(change, playedMinute, nextMinute(), cut.secs);
    if (!cutDone && left <= cut.secs - cut.covered) { cutDone = true; hud.stamp(false); hud.reward([]); hud.moment(false); hud.banner(''); setMoment(); }
  }
  if (p.t >= p.dur && !ended) {
    const order: Phase['name'][] = ['broadcast', 'freeze', 'commit', 'lock', 'reveal', 'consequence', 'reset'];
    if (p.name === 'commit') { if (timed) pick(safeRead(state, YOU)); return; }
    if (p.name === 'lock' && !pending) return; // waiting for the bot's reveal
    if (p.name === 'reset') hud.change(null);
    begin(order[(order.indexOf(p.name) + 1) % order.length]);
  }
}

if (chainMatch) { try { await chainMatch.open(); } catch (e) { chainFail(e); } }
begin('broadcast');
if (!embedded) track('match_started', { mode: modeName(), scenario: sc?.slug ?? '', opponent: CLUBS.them.code, formation: sc?.formation ?? (formation ?? '4-3-3') });
if (!manual) app.frameHooks.push(update);
const step = (s: number) => { for (let t = 0; t < s - 1e-9; t += 1 / 30) { update(1 / 30); rig.update(1 / 30); crowd.update(1 / 30); } };
(window as unknown as Record<string, unknown>).__zap = { app, match: { state: () => ({ phase: phase.name, t: +phase.t.toFixed(2), dur: phase.dur, turn: state.turn, possession: state.possession, mp: state.phase, score: state.score, minute, you, opp, outcome: tl?.outcome, ended }), advance: step, pick, setOpp: (o: Read | null) => (forced = o), auto: (a: Read | null) => (auto = a), tl: () => tl, getState: () => state, dbg: () => ({ receiver, bound, stage, ballEnd: ballEnd ? [Math.round(ballEnd.x), Math.round(ballEnd.z)] : null }) }, debug: { actors: () => actors, ball: () => ball.position.clone(), v3: Vector3, screenOf: (p: Vector3) => { const eng = app.engine, cam = scene.activeCamera!, w = eng.getRenderWidth(), h = eng.getRenderHeight(), v = Vector3.Project(p, Matrix.Identity(), scene.getTransformMatrix(), cam.viewport.toGlobal(w, h)); return { x: v.x / w, y: v.y / h }; } } };
loading.classList.add('done');
if (embedded) window.parent.postMessage({ zap: 'ready' }, location.origin);
