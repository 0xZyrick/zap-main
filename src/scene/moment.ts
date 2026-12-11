import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector';
import { ColorCurves } from '@babylonjs/core/Materials/colorCurves';
import { createStadiumScene, type Tier } from './stadium-scene';
import { loadKitAssets, spawnKitActor, makeBall, type Actor } from './actors';
import { buildPaths } from './paths';
import { BeatPlayer } from './beat-player';
import { MomentHud } from '../hud/moment-hud';
import { build, SITUATIONS, TIMING, type Timeline, type Phase, type Kind } from '../director/director';
import { resolveMidfield } from '../rules/midfield';
import { resolveAttack } from '../rules/attack';
import { MID_READS, ATTACK_READS } from '../rules/types';
import { KITS, SKIN_TONES, HAIR_COLOURS, type Kit } from './remy';

const q = new URLSearchParams(location.search);
const autoTier = (): Tier => ((navigator as { deviceMemory?: number }).deviceMemory ?? 4) <= 3 || navigator.hardwareConcurrency <= 4 ? 'low' : 'high';
const tier: Tier = q.get('tier') === 'low' ? 'low' : q.get('tier') === 'high' ? 'high' : autoTier();
const manual = q.has('manual');
const kind: Kind = q.get('sit') === 'attack' ? 'attack' : q.get('sit') === 'defend' ? 'defend' : 'mid';
const SIT = kind === 'mid' ? SITUATIONS.mid : SITUATIONS.attack;
const READS: readonly string[] = kind === 'mid' ? MID_READS : ATTACK_READS;
// buttons sit under their lane as the camera sees it: behind the attacker +z is right, from behind the defender it flips
const ORDER = kind === 'mid' ? ['LONG', 'DRIVE', 'WIDE'] : kind === 'attack' ? ['HOLD', 'FINISH', 'SPLIT'] : ['SPLIT', 'FINISH', 'HOLD'];
const loading = document.getElementById('loading')!;

const app = await createStadiumScene(document.getElementById('view') as HTMLCanvasElement, { tier, manual, sponsorUrl: '/sponsors/zyrick.png', onProgress: s => (loading.textContent = `LOADING ${s.toUpperCase()}`) });
const { scene, rig, crowd } = app;
const assets = await loadKitAssets(scene);
const FULL = new Set(['C', 'dC']);
const actors: Record<string, Actor> = {};
const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return 0.299 * r + 0.587 * g + 0.114 * b; };
const hash = (s: string) => [...s].reduce((a, c) => ((a * 33 + c.charCodeAt(0)) >>> 0), 5381);
const NUMBERS: Record<string, number> = { C: 10, A: 9, B: 7, dC: 6, dW: 11, dL: 4 };
/** Kit colour only on the clothing; skin, hair and build vary per player like a real squad. */
const kitFor = (id: string, team: string): Kit => {
  if (team === 'keeper') return { ...KITS.keeper(), jersey: '#F6B93B', socks: '#F6B93B' };
  const jersey = (team === 'home') === (kind !== 'defend') ? '#4ADE80' : '#F87171', h = hash(id), light = lum(jersey) > 150;
  return { jersey, shorts: light ? '#0B1428' : '#F1EEE4', socks: jersey, boots: '#111418', trim: light ? '#0B1428' : '#FFFFFF', sole: light ? '#ECEBE4' : '#0B1428', numberColour: light ? '#0B1428' : '#FFFFFF', skin: SKIN_TONES[h % SKIN_TONES.length], hair: HAIR_COLOURS[(h >> 3) % HAIR_COLOURS.length], bald: (h >> 6) % 5 === 0, height: 0.96 + ((h >> 9) % 9) / 100, width: 0.96 + ((h >> 12) % 7) / 100, number: NUMBERS[id] ?? 12 };
};
for (const [id, a] of Object.entries(SIT.actors)) actors[id] = spawnKitActor(scene, assets, id, kitFor(id, a.team), new Vector3(a.at[0], 0.1, a.at[1]), a.face, { lod: !FULL.has(id), pose: a.team === 'keeper' ? 'gk_idle' : 'idle' });
const ball = makeBall(scene, new Vector3(SIT.ballStart[0], 0.22, SIT.ballStart[1]));
Object.assign(app.anchors, { ball: () => ball.position, carrier: () => actors.C.node.position, defender: () => actors.dC.node.position, keeper: () => (actors.K ? actors.K.node.position : new Vector3(49.5, 0, 0)) });
const paths = buildPaths(scene, SIT.lanes);
const cc = new ColorCurves(); scene.imageProcessingConfiguration.colorCurves = cc; scene.imageProcessingConfiguration.colorCurvesEnabled = true; scene.imageProcessingConfiguration.isEnabled = true;

// ---- turn state -------------------------------------------------------
let meter = 0, atkPts = 0, atkTurns = 0, goals = { you: 0, them: 0 };
let history = [...SIT.intelHistory] as string[], forced: string | null = q.get('opp'), auto: string | null = q.get('auto');
let seed = Number(q.get('seed') ?? 7); const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
if (q.has('state')) { const [p, t] = (q.get('state') as string).split(',').map(Number); atkPts = p; atkTurns = t; }
let you: string | null = null, opp = 'DRIVE', tl: Timeline | null = null, player: BeatPlayer | null = null;
let phase: Phase & { t: number } = { name: 'broadcast', dur: TIMING.broadcast, shot: 'wide_broadcast', mood: 0.35, t: 0 };
let hold = 0, satTarget = 0, sat = 0, stampShown = false, gainShown = false, first = true, restaged = true, resetFaded = false, stampAt = 1.3;

const hud = new MomentHud(document.getElementById('hud')!, ORDER, q.has('debug'), o => (forced = o));
const scoreText = () => `ZAP ${goals.you} – ${goals.them} RIV`;
hud.intel(history); hud.meter(meter); hud.score(scoreText());
if (kind !== 'mid') { const meterEl = document.getElementById('meter'); if (meterEl) meterEl.style.display = 'none'; }

function restage(): void {
  for (const [id, a] of Object.entries(SIT.actors)) { const ac = actors[id]; ac.node.position.set(a.at[0], 0.1, a.at[1]); ac.blob.position.set(a.at[0], 0.13, a.at[1]); ac.node.rotationQuaternion = Quaternion.FromEulerAngles(0, (a.face * Math.PI) / 180, 0); ac.remy?.play(a.team === 'keeper' ? 'gk_idle' : 'idle', { at: 0.12 }); }
}
const fw = (id: string) => new Vector3(actors[id].node.position.x + 0.9, 0.22, actors[id].node.position.z);
const resolveTurn = (y: string, o: string) => kind === 'mid' ? resolveMidfield(y as never, o as never, meter) : kind === 'attack' ? resolveAttack('home', y as never, o as never, atkPts, atkTurns) : resolveAttack('away', o as never, y as never, atkPts, atkTurns);

function begin(name: Phase['name']): void {
  const base = tl?.phases.find(p => p.name === name) ?? { name, dur: (TIMING as Record<string, number>)[name] ?? 1, shot: 'wide_broadcast', mood: 0.3 };
  phase = { ...base, t: 0 }; crowd.setMood(phase.mood);
  if (name === 'broadcast') { you = null; tl = null; player = null; restage(); hud.reveal(false); hud.stamp(false); hud.gain(false); hud.enable(false); hud.timer(null); paths.show(false); hud.caption(SIT.title.toUpperCase()); satTarget = 0; stampShown = gainShown = false; if (first) { rig.snap('kickoff_wide'); first = false; } else rig.set('wide_broadcast'); }
  if (name === 'freeze') { rig.set(kind === 'defend' ? 'behind_defender' : 'behind_carrier'); hud.caption(SIT.caption); satTarget = -40; }
  if (name === 'commit') { opp = forced ?? READS[Math.floor(rnd() * 3)]; rig.set(kind === 'defend' ? 'commit_defend' : 'commit_creep'); paths.show(true); hud.enable(true); hud.caption(kind === 'defend' ? 'GUESS THEIR MOVE' : 'PICK A PATH'); satTarget = -10; }
  if (name === 'lock') { rig.punch(0.06); hud.timer(null); }
  if (name === 'reveal') { hud.reveal(true, you!, opp); hud.caption('THE BLUFF IS CALLED'); hold = TIMING.hitstopReveal; satTarget = 0; crowd.setMood(0.8); }
  if (name === 'consequence') {
    hud.reveal(false); paths.show(false); const b = tl!.beat; hud.caption(b.caption, b.tone);
    const fxT = b.fx.map(f => f.t); stampAt = tl!.goal ? Math.max(1.3, ...fxT) : kind === 'mid' ? 1.3 : fxT.length ? Math.min(...fxT) + 0.3 : b.dur - 1;
    player = new BeatPlayer(actors, ball, b, { punch: a => rig.punch(a), wipe: () => hud.wipe(), hitstop: () => {}, shot: s => rig.set(s) }, SIT.actors);
  }
  if (name === 'reset') {
    hud.fade(true); resetFaded = false; restaged = false; rig.set('wide_broadcast'); history.push(opp); hud.intel(history);
    if (tl) {
      if (kind === 'mid') { meter = Math.abs(tl.meterAfter) >= 3 ? 0 : tl.meterAfter; hud.meter(meter); }
      else { if (tl.outcome === 'CONTINUES') { atkPts += tl.points; atkTurns += 1; } else { atkPts = 0; atkTurns = 0; } if (tl.goal) { if (kind === 'attack') goals.you++; else goals.them++; hud.score(scoreText()); } }
    }
  }
}

function pick(r: string): void {
  if (phase.name !== 'commit') return; you = r; hud.lock(r); paths.choose(r);
  tl = build(resolveTurn(r, opp), kind); begin('lock');
}

function gainText(): string {
  const t = tl!;
  if (kind === 'mid') return Math.abs(t.meterAfter) >= 3 ? (t.meterAfter > 0 ? 'INTO THE BOX!' : 'THEY ATTACK!') : t.tone === 'same' ? 'NO CHANGE' : `FIELD ${t.delta > 0 ? '+' : ''}${t.delta}`;
  if (t.outcome === 'GOAL') return `${goals.you + (kind === 'attack' ? 1 : 0)} – ${goals.them + (kind === 'defend' ? 1 : 0)}`;
  if (t.outcome === 'STOPPED') return kind === 'attack' ? 'ATTACK STOPPED' : 'YOU STOPPED IT';
  if (t.outcome === 'FAILED') return 'MOVE ENDS';
  return `CHANCE +${t.points} (${atkPts + t.points}/3)`;
}

function update(dt: number): void {
  sat += (satTarget - sat) * Math.min(1, dt * 6); cc.globalSaturation = sat; paths.update(dt);
  if (hold > 0) { hold -= dt; return; }
  phase.t += dt; const p = phase, f = Math.min(1, p.t / p.dur);
  if (p.name === 'broadcast') { const end = fw('C'), s = SIT.ballStart, k = 1 - (1 - f) * (1 - f); ball.position.set(s[0] + (end.x - s[0]) * k, 0.22, s[1] + (end.z - s[1]) * k); }
  if (p.name === 'commit') { hud.timer(1 - f); if (auto && p.t > 1.0) pick(auto); }
  if (p.name === 'consequence' && player) {
    const done = player.update(dt), b = tl!.beat;
    if (!stampShown && player.t >= stampAt) {
      stampShown = true; const t = tl!;
      hud.stamp(true, b.tone, b.stamp, t.goal ? (t.tone === 'win' ? 'YOU SCORE' : 'THEY SCORE') : b.tone === 'win' ? 'YOU WIN THE DUEL' : b.tone === 'lose' ? 'THEY WIN THE DUEL' : 'STAND-OFF'); crowd.setMood(b.mood);
    }
    if (!gainShown && player.t >= stampAt + 0.6) { gainShown = true; hud.gain(true, gainText(), b.tone); }
    if (done && p.t >= p.dur) { begin('reset'); return; }
    return;
  }
  if (p.name === 'reset') { if (p.t > 0.2 && !restaged) { restaged = true; restage(); hud.stamp(false); hud.gain(false); } if (p.t > 0.3 && !resetFaded) { resetFaded = true; hud.fade(false); } }
  if (p.t >= p.dur) {
    const order: Phase['name'][] = ['broadcast', 'freeze', 'commit', 'lock', 'reveal', 'consequence', 'reset'];
    if (p.name === 'commit') { pick(kind === 'mid' ? 'WIDE' : 'HOLD'); return; } // timeout picks the safe read
    begin(order[(order.indexOf(p.name) + 1) % order.length]);
  }
}

hud.onPick = pick;
begin('broadcast');
if (!manual) app.frameHooks.push(update);
const step = (s: number) => { for (let t = 0; t < s - 1e-9; t += 1 / 30) { update(1 / 30); rig.update(1 / 30); crowd.update(1 / 30); } };
(window as unknown as Record<string, unknown>).__zap = { app, moment: { state: () => ({ phase: phase.name, t: +phase.t.toFixed(2), dur: phase.dur, you, opp, meter, atkPts, atkTurns, goals }), advance: step, pick, setOpp: (o: string | null) => (forced = o), auto: (a: string | null) => (auto = a), tl: () => tl } };
loading.classList.add('done');
