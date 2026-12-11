import './scene-test.css';
import { createStadiumScene, type Tier } from './stadium-scene';
import { SHOTS } from './camera-rig';
import { BOARD_IDS, type BoardId } from './props';
import { loadPlayerAssets, spawnPlayer, makeBall } from './actors';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

const q = new URLSearchParams(location.search);
const autoTier = (): Tier => ((navigator as { deviceMemory?: number }).deviceMemory ?? 4) <= 3 || navigator.hardwareConcurrency <= 4 ? 'low' : 'high';
const tier: Tier = q.get('tier') === 'low' ? 'low' : q.get('tier') === 'high' ? 'high' : autoTier();
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const loading = $('loading');

const app = await createStadiumScene($('view') as HTMLCanvasElement, {
  tier, sponsorUrl: q.get('sponsor') ?? '/sponsors/zyrick.png', onProgress: s => (loading.textContent = `LOADING ${s.toUpperCase()}`),
});
const assets = await loadPlayerAssets(app.scene);
const cP = new Vector3(-8, 0.1, 2), dP = new Vector3(-2, 0.1, -3), kP = new Vector3(49.5, 0.1, 0);
spawnPlayer(app.scene, assets, 'carrier', '#4ADE80', cP, 90, { frame: 0 });
spawnPlayer(app.scene, assets, 'defender', '#F87171', dP, -90, { frame: 0.35 });
spawnPlayer(app.scene, assets, 'keeper', '#F6B93B', kP, -90, { frame: 'play' });
const ball = makeBall(app.scene, new Vector3(-6.9, 0.22, 2));
Object.assign(app.anchors, { ball: () => ball.position, carrier: () => cP, defender: () => dP, keeper: () => kP });
app.rig.snap('wide_broadcast');
loading.classList.add('done');

if (q.get('shot') && SHOTS[q.get('shot')!]) app.rig.snap(q.get('shot')!);
const shotsRow = $('shots'), toolsRow = $('tools');
const mk = (row: HTMLElement, label: string, fn: (b: HTMLButtonElement) => void) => { const b = document.createElement('button'); b.textContent = label; b.onclick = () => fn(b); row.appendChild(b); return b; };
const shotBtns = new Map<string, HTMLButtonElement>();
const choose = (name: string) => { app.rig.set(name); shotBtns.forEach((b, k) => b.classList.toggle('on', k === name)); };
for (const name of Object.keys(SHOTS)) shotBtns.set(name, mk(shotsRow, name.replace(/_/g, ' ').toUpperCase(), () => choose(name)));
choose(app.rig.current);

let tour = false, tourTimer = 0;
const tourBtn = mk(toolsRow, 'TOUR', b => {
  tour = !tour; b.classList.toggle('on', tour); clearTimeout(tourTimer);
  const names = Object.keys(SHOTS); let i = 0;
  const next = () => { if (!tour) return; const n = names[i++ % names.length]; choose(n); tourTimer = window.setTimeout(next, SHOTS[n].duration * 1000 + 600); };
  next();
});
void tourBtn;
mk(toolsRow, 'PUNCH', () => app.rig.punch(0.08));
mk(toolsRow, tier === 'high' ? 'TIER: HIGH' : 'TIER: LOW', () => { q.set('tier', tier === 'high' ? 'low' : 'high'); location.search = q.toString(); });

let boardIdx = 0; const file = $('file') as HTMLInputElement;
const boardBtn = mk(toolsRow, `BOARD: ${BOARD_IDS[0].toUpperCase()}`, b => { boardIdx = (boardIdx + 1) % BOARD_IDS.length; b.textContent = `BOARD: ${BOARD_IDS[boardIdx].toUpperCase()}`; });
mk(toolsRow, 'SWAP IMAGE', () => file.click());
mk(toolsRow, 'RESET', () => BOARD_IDS.forEach(id => app.boards.setSponsor(id, '/sponsors/zyrick.png')));
void boardBtn;
file.onchange = () => { const f = file.files?.[0]; if (f) app.boards.setSponsor(BOARD_IDS[boardIdx], URL.createObjectURL(f)); file.value = ''; };

const statsEl = $('stats');
setInterval(() => { const s = app.stats(); statsEl.innerHTML = `${s.fps} FPS<br>${(s.tris / 1000).toFixed(0)}k tris · ${s.draws} draws<br>tier ${tier}`; }, 500);
(window as unknown as Record<string, unknown>).__zap = { app, choose, setSponsor: (id: BoardId, url: string) => app.boards.setSponsor(id, url) };
