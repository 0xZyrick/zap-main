/** Kit sheet: the kitted player on a dark stage, in the ZAP look. ?view=front|back|side|face|squad|clips|lod  &club=1E6BFF  */
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { Vector3, Matrix } from '@babylonjs/core/Maths/math.vector';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Camera } from '@babylonjs/core/Cameras/camera';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { loadRemy, spawnRemy, KITS, SKIN_TONES, HAIR_COLOURS, type RemyPlayer, type Kit } from '../scene/remy';

const q = new URLSearchParams(location.search), view = q.get('view') ?? 'front', club = '#' + (q.get('club') ?? '1E6BFF'), mobile = innerWidth < 700 || innerHeight > innerWidth;
const canvas = document.getElementById('c') as HTMLCanvasElement, ui = document.getElementById('ui')!;
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, antialias: true }, true), scene = new Scene(engine); engine.resize();
scene.clearColor = new Color4(0.043, 0.078, 0.157, 1);
const hemi = new HemisphericLight('h', new Vector3(0, 1, 0), scene); hemi.intensity = 0.7; hemi.groundColor = new Color3(0.18, 0.24, 0.3);
const sun = new DirectionalLight('s', new Vector3(-0.5, -1, 0.6), scene); sun.intensity = 1.2; sun.position = new Vector3(6, 12, -8);
const sg = new ShadowGenerator(1024, sun); sg.useBlurExponentialShadowMap = true; sg.blurKernel = 16; sg.darkness = 0.45;

// stage: dark disc with a lime ring, so every kit reads against navy
const floor = MeshBuilder.CreateGround('f', { width: 40, height: 40 }, scene), fm = new StandardMaterial('fm', scene); fm.diffuseColor = new Color3(0.03, 0.055, 0.12); fm.specularColor = Color3.Black(); floor.material = fm; floor.receiveShadows = true;
const ring = MeshBuilder.CreateTorus('r', { diameter: 1.9, thickness: 0.03, tessellation: 64 }, scene), rm = new StandardMaterial('rm', scene); rm.emissiveColor = Color3.FromHexString('#A3F522'); rm.disableLighting = true; ring.material = rm; ring.scaling.y = 0.5; ring.position.y = 0.01;

const cam = new ArcRotateCamera('c', 0, 1.4, 6, new Vector3(0, 1, 0), scene); cam.minZ = 0.05; cam.fov = mobile ? 0.9 : 0.55; if (mobile) cam.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED; cam.lowerRadiusLimit = 1; cam.upperRadiusLimit = 30; cam.attachControl(canvas, true);
const A = (deg: number) => (deg * Math.PI) / 180;
const label = (p: RemyPlayer, text: string, sub = '') => { const n = document.createElement('div'); n.className = 'tag'; n.innerHTML = `<b>${text}</b>${sub ? `<small>${sub}</small>` : ''}`; n.dataset.p = p.name; ui.appendChild(n); tags.push({ n, p }); };
const tags: { n: HTMLElement; p: RemyPlayer }[] = []; let labelY = 2.22;

const mk = (assets: Awaited<ReturnType<typeof loadRemy>>, id: string, kit: Kit, x: number, z = 0, face = 0, o: { lod?: boolean } = {}) => { const p = spawnRemy(scene, assets, id, kit, new Vector3(x, 0, z), face, o); p.meshes.forEach(m => { sg.addShadowCaster(m); m.receiveShadows = false; }); return p; };

(async () => {
  await document.fonts.load('italic 800 20px "Barlow Condensed"').catch(() => 0);
  const assets = await loadRemy(scene), home = KITS.home(club);
  const head = (t: string, s: string) => { ui.insertAdjacentHTML('afterbegin', `<header><i></i><b>${t}</b><span>${s}</span></header>`); };
  const stamp = (p: RemyPlayer, clip = 'idle', at = 0.15) => p.play(clip, { at });
  const sw = (kit: Kit) => `<div class="sw">${[['Jersey', kit.jersey], ['Shorts', kit.shorts], ['Socks', kit.socks], ['Boots', kit.boots], ['Trim', kit.trim], ['Skin', kit.skin], ['Hair', kit.hair]].map(([n, c]) => `<span><i style="background:${c}"></i>${n}</span>`).join('')}</div>`;
  if (view === 'squad') {
    head('Kit sheet', 'Home, away and keeper kits. Skin, hair and build vary per player.');
    const sq: [Kit, string][] = [[{ ...home, number: 10 }, 'Home'], [{ ...home, number: 7, skin: SKIN_TONES[1], hair: HAIR_COLOURS[3], height: 1.04, width: 0.97 }, 'Home'], [{ ...home, number: 4, skin: SKIN_TONES[5], bald: true, height: 0.98, width: 1.04 }, 'Home'],
      [{ ...KITS.away(), number: 9 }, 'Away'], [{ ...KITS.away(), number: 11, skin: SKIN_TONES[4], hair: HAIR_COLOURS[0], height: 1.03 }, 'Away'], [{ ...KITS.keeper(), number: 1 }, 'Keeper']];
    const ps = sq.map(([k, t], i) => { const p = mk(assets, `s${i}`, k, mobile ? ((i % 3) - 1) * 1.9 : (i - 2.5) * 1.35, mobile ? 1.2 - Math.floor(i / 3) * 3.0 : 0, 0); stamp(p, i === 5 ? 'gk_idle' : 'idle', 0.1 + i * 0.07); label(p, `#${k.number}`, t); return p; });
    cam.setTarget(new Vector3(0, 0.95, mobile ? -0.4 : 0)); cam.alpha = -Math.PI / 2; cam.beta = mobile ? 0.95 : 1.4; cam.radius = mobile ? 7.0 : 8.6; ring.setEnabled(false); void ps;
  } else if (view === 'clips') {
    head('Clips', 'Every action plays on the same body. Travel is stripped and driven by the game.');
    const list: [string, number, string][] = [['run', 0.3, 'Drive, press'], ['strafe_l', 0.3, 'Cover'], ['pass', 0.42, 'Wide, split'], ['volley', 0.45, 'Finish'], ['header', 0.45, 'Header'], ['slide', 0.5, 'Tackle'], ['trip', 0.55, 'Tackled'], ['brace', 0.5, 'Block'], ['gk_dive_l', 0.5, 'Keeper'], ['victory', 0.55, 'Goal'], ['defeated', 0.35, 'Concede'], ['kickup', 0.4, 'Long ball']];
    const page = Number(q.get('page') ?? 0), shown = mobile ? list.slice(page * 6, page * 6 + 6) : list; const cols = mobile ? 3 : 6, sp = mobile ? 1.7 : 1.55, rows = Math.ceil(shown.length / cols), rs = mobile ? 3.3 : 3.5;
    shown.forEach(([c, at, t], i) => { const kit = c.startsWith('gk') ? KITS.keeper() : i % 2 ? KITS.away() : home; const p = mk(assets, `c${i}`, { ...kit, number: i + 1 }, ((i % cols) - (cols - 1) / 2) * sp, -Math.floor(i / cols) * rs + 1.7, 0); p.play(c, { at }); label(p, t, c.replace('_', ' ')); });
    cam.setTarget(new Vector3(0, 0.8, 1.7 - ((rows - 1) * rs) / 2)); cam.alpha = -Math.PI / 2; cam.beta = mobile ? 0.82 : 1.0; cam.radius = mobile ? 7.4 : 14.5; labelY = -0.12; ring.setEnabled(false);
  } else if (view === 'lod') {
    head('Level of detail', 'Near players get the full mesh and hair. Far ones drop to about a quarter of the triangles.');
    const a = mk(assets, 'l0', home, -0.9, 0, 0), b = mk(assets, 'l1', home, 0.9, 0, 0, { lod: true }); stamp(a); stamp(b); label(a, 'Near', '5.6k + 0.4k hair'); label(b, 'Far', '1.6k tris');
    cam.setTarget(new Vector3(0, 0.95, 0)); cam.alpha = -Math.PI / 2; cam.beta = 1.4; cam.radius = mobile ? 3.5 : 5.4;
  } else {
    const p = mk(assets, 'hero', { ...home, number: 10 }, 0, 0, 0); stamp(p, 'idle', 0.18);
    head('Kit sheet', view === 'back' ? 'Back: number panel' : view === 'side' ? 'Side: sleeves, socks, boots' : view === 'face' ? 'Close: trim, collar, boots' : 'Front: home kit');
    ui.insertAdjacentHTML('beforeend', sw(p.kit));
    cam.setTarget(new Vector3(0, view === 'face' ? 1.5 : 0.95, 0)); cam.beta = 1.42; cam.radius = view === 'face' ? (mobile ? 1.15 : 1.9) : mobile ? 2.7 : 4.4;
    cam.alpha = view === 'back' ? Math.PI / 2 : view === 'side' ? 0 : -Math.PI / 2 - 0.0; if (view === 'face') cam.alpha = -Math.PI / 2 + 0.5;
    if (q.get('spin')) scene.onBeforeRenderObservable.add(() => { cam.alpha += 0.006; });
  }
  const proj = new Vector3();
  scene.registerBeforeRender(() => { const w = engine.getRenderWidth(), h = engine.getRenderHeight(), vp = cam.viewport.toGlobal(w, h), vpm = cam.getViewMatrix().multiply(cam.getProjectionMatrix());
    for (const { n, p } of tags) { Vector3.ProjectToRef(new Vector3(p.node.position.x, labelY < 0 ? labelY : labelY * (p.kit.height ?? 1), p.node.position.z), Matrix.IdentityReadOnly, vpm, vp, proj); n.classList.toggle('below', labelY < 0); n.style.left = `${(proj.x / w) * innerWidth}px`; n.style.top = `${(proj.y / h) * innerHeight}px`; } });
  engine.resize(); engine.runRenderLoop(() => scene.render()); addEventListener('resize', () => engine.resize());
  (window as unknown as { __kit: unknown }).__kit = { ready: true, scene, tags }; document.body.dataset.ready = '1';
})();

const css = document.createElement('style'); css.textContent = `
html,body{margin:0;height:100%;background:#0B1428;overflow:hidden;font-family:Barlow,system-ui,sans-serif;color:#fff}
#c{position:fixed;inset:0;width:100%;height:100%;outline:0;touch-action:none}
#ui{position:fixed;inset:0;pointer-events:none}
header{position:absolute;left:16px;top:calc(14px + env(safe-area-inset-top));right:16px;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
header i{width:14px;height:14px;background:#A3F522;clip-path:polygon(45% 0,100% 0,55% 100%,0 100%)}
header b{font:italic 800 28px/1 'Barlow Condensed','Arial Narrow',Impact,sans-serif;text-transform:uppercase;letter-spacing:.01em}
header span{font:500 14px Barlow,sans-serif;color:#9AA7BC;flex-basis:100%;padding-left:24px}
.tag{position:absolute;transform:translate(-50%,-100%);}.tag.below{transform:translate(-50%,0);}.tag{text-align:center;white-space:nowrap}
.tag b{display:inline-block;background:#0B1428;border:1px solid #68758A;border-top:2px solid #A3F522;padding:2px 9px;font:italic 800 17px/1.1 'Barlow Condensed','Arial Narrow',Impact,sans-serif;text-transform:uppercase}
.tag small{display:block;margin-top:2px;font:600 10px Barlow,sans-serif;color:#9AA7BC;letter-spacing:.08em;text-transform:uppercase}
.sw{position:absolute;left:16px;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));display:flex;flex-wrap:wrap;gap:6px 10px;justify-content:center}
.sw span{display:flex;align-items:center;gap:6px;background:rgba(11,20,40,.85);border:1px solid #68758A;padding:4px 10px 4px 6px;font:700 11px Barlow,sans-serif;letter-spacing:.08em;text-transform:uppercase}
.sw i{width:16px;height:16px;border:1px solid rgba(255,255,255,.6)}
`; document.head.appendChild(css);
