import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import type { Club } from '../hud/crest';
import { TrailMesh } from '@babylonjs/core/Meshes/trailMesh';
import type { Scene } from '@babylonjs/core/scene';
import { loadRemy, spawnRemy, type Kit, type RemyAssets, type RemyPlayer } from './remy';

export interface Actor { name: string; node: TransformNode; blob: Mesh; clip: AnimationGroup | null; home: Vector3; facing: number; bodyMats: PBRMaterial[]; remy?: RemyPlayer; }
export function recolor(a: Actor, hex: string): void { a.bodyMats.forEach(m => (m.albedoColor = Color3.FromHexString(hex))); }
export interface PlayerAssets { full: AssetContainer; lod: AssetContainer }

export async function loadPlayerAssets(scene: Scene): Promise<PlayerAssets> {
  const [full, lod] = await Promise.all([LoadAssetContainerAsync('/models/player.glb', scene), LoadAssetContainerAsync('/models/player_lod.glb', scene)]);
  return { full, lod };
}

export async function loadKitAssets(scene: Scene): Promise<RemyAssets> { return loadRemy(scene); }

/** Match actor on the kitted remy model: club colour only on the clothing, normal skin tones and hair,
 *  plus the same blob shadow the placeholder used. Holds a frozen rest pose until the beat player takes over. */
export function spawnKitActor(scene: Scene, assets: RemyAssets, name: string, kit: Kit, pos: Vector3, faceDeg: number, opts: { lod?: boolean; pose?: string } = {}): Actor {
  const remy = spawnRemy(scene, assets, name, kit, pos, faceDeg, opts);
  const pose = opts.pose ?? 'idle';
  remy.play(pose, { at: 0.12 }) ?? remy.play('gk_idle', { at: 0.12 }); // keeper rigs also carry idle; fall back for safety
  const blob = MeshBuilder.CreateDisc(`${name}_blob`, { radius: 0.55, tessellation: 12 }, scene);
  blob.rotation.x = Math.PI / 2; blob.position.set(pos.x, 0.13, pos.z); blob.isPickable = false;
  const bm = new StandardMaterial(`${name}_blobMat`, scene); bm.diffuseColor = Color3.Black(); bm.alpha = 0.35; bm.disableLighting = true; bm.emissiveColor = Color3.Black(); blob.material = bm;
  return { name, node: remy.node, blob, clip: null, home: pos.clone(), facing: faceDeg, bodyMats: [], remy };
}
/** Re-tint a kit actor (club side changed): repaints the atlas, so jersey, socks and number follow. */
export function recolorKit(a: Actor, kit: Kit): void { a.remy?.setKit(kit); }

/** Placeholder player: the keeper rig in a kit colour, with a blob shadow. */
export function spawnPlayer(scene: Scene, assets: PlayerAssets, name: string, hex: string, pos: Vector3, faceDeg: number, opts: { lod?: boolean; frame?: number | 'play' } = {}): Actor {
  const inst = (opts.lod ? assets.lod : assets.full).instantiateModelsToScene(n => `${name}_${n}`, true);
  const node = inst.rootNodes[0] as TransformNode;
  node.position.copyFrom(pos); node.rotationQuaternion = Quaternion.FromEulerAngles(0, faceDeg * Math.PI / 180, 0);
  const bodyMats: PBRMaterial[] = [];
  node.getChildMeshes().forEach(m => {
    if (m.material) { const body = /Body/i.test(m.material.name), mat = m.material.clone(`${name}_kit_${m.name}`) as PBRMaterial; m.material = mat; mat.albedoTexture = null; mat.albedoColor = Color3.FromHexString(body ? hex : '#1b2a1f'); mat.metallic = 0; mat.roughness = 0.8; if (body) bodyMats.push(mat); }
    m.alwaysSelectAsActiveMesh = true;
  });
  const clip = inst.animationGroups[0] ?? null;
  if (clip) { clip.start(opts.frame === 'play', 1, clip.from, clip.to, false); if (opts.frame !== 'play') { clip.goToFrame(clip.from + (clip.to - clip.from) * ((opts.frame as number | undefined) ?? 0)); clip.pause(); } }
  const blob = MeshBuilder.CreateDisc(`${name}_blob`, { radius: 0.55, tessellation: 12 }, scene);
  blob.rotation.x = Math.PI / 2; blob.position.set(pos.x, 0.13, pos.z); blob.isPickable = false;
  const bm = new StandardMaterial(`${name}_blobMat`, scene); bm.diffuseColor = Color3.Black(); bm.alpha = 0.35; bm.disableLighting = true; bm.emissiveColor = Color3.Black(); blob.material = bm;
  return { name, node, blob, clip, home: pos.clone(), facing: faceDeg, bodyMats };
}

export function makeBall(scene: Scene, pos: Vector3) {
  const ball = MeshBuilder.CreateSphere('ball', { diameter: 0.44, segments: 8 }, scene); ball.position.copyFrom(pos);
  const m = new StandardMaterial('ballMat', scene); m.emissiveColor = new Color3(0.93, 0.94, 0.93); m.disableLighting = true; ball.material = m;
  void dressBall(scene, ball);
  // Contact shadow: one flat dark disc on the grass that follows the ball and shrinks as it rises.
  const sh = MeshBuilder.CreateDisc('ballShadow', { radius: 0.34, tessellation: 16 }, scene); sh.rotation.x = Math.PI / 2; sh.isPickable = false;
  const sm = new StandardMaterial('ballShadowMat', scene); sm.disableLighting = true; sm.emissiveColor = Color3.Black(); sm.alpha = 0.4; sm.zOffset = -1; sh.material = sm;
  scene.onBeforeRenderObservable.add(() => { const h = Math.max(0, ball.position.y - 0.22), k = 1 / (1 + h * 0.6); sh.position.set(ball.position.x, 0.16, ball.position.z); sh.scaling.setAll(k); sh.setEnabled(ball.isEnabled()); });
  return ball;
}

/** Swaps the plain sphere for the panelled ball (public/models/ball.glb) and rolls it as it travels. The plain sphere stays if the file fails. */
async function dressBall(scene: Scene, ball: Mesh): Promise<void> {
  let assets: AssetContainer;
  try { assets = await LoadAssetContainerAsync('/models/ball.glb', scene); } catch { return; }
  assets.addAllToScene();
  const spin = new TransformNode('ballSpin', scene); spin.parent = ball; spin.rotationQuaternion = Quaternion.Identity();
  const skin = (name: string, hex: string) => { const m = new StandardMaterial(name, scene), c = Color3.FromHexString(hex); m.diffuseColor = c; m.emissiveColor = c.scale(0.45); m.specularColor = new Color3(0.12, 0.12, 0.12); m.backFaceCulling = false; return m; };
  const white = skin('ballWhite', '#F4F4EF'), black = skin('ballBlack', '#17191F');
  for (const root of assets.rootNodes) root.parent = spin;
  for (const m of assets.meshes) { m.isPickable = false; m.alwaysSelectAsActiveMesh = true; if (m.material) m.material = m.material.name === 'pentagons' ? black : white; }
  // a dark core closes the small openings between panels
  const core = MeshBuilder.CreateSphere('ballCore', { diameter: 0.42, segments: 10 }, scene); core.material = black; core.parent = spin; core.isPickable = false;
  ball.isVisible = false;
  const last = ball.position.clone(), move = new Vector3();
  scene.onBeforeRenderObservable.add(() => {
    ball.position.subtractToRef(last, move); last.copyFrom(ball.position); move.y = 0; const d = move.length();
    if (d < 0.001 || d > 3) return; // standing still, or the ball was placed somewhere new
    const axis = Vector3.Cross(Vector3.Up(), move).normalize();
    Quaternion.RotationAxis(axis, Math.min(0.6, d / 0.22)).multiplyToRef(spin.rotationQuaternion!, spin.rotationQuaternion!);
  });
}

/** Shot trail: a flat paper-white tapered streak behind the ball. Only on while the ball is in flight. */
export function makeTrail(scene: Scene, ball: Mesh) {
  const t = new TrailMesh('ballTrail', ball, scene, 0.26, 22, true), m = new StandardMaterial('ballTrailMat', scene);
  m.disableLighting = true; m.emissiveColor = Color3.FromHexString('#FFFFFF'); m.backFaceCulling = false; t.material = m; t.isPickable = false;
  return { on(v: boolean) { if (v) { t.start(); } else { t.stop(); t.reset?.(); } t.setEnabled(v); } };
}

/** A clean, grounded lime ring marks the controlled player without covering the pitch. */
export function makeRing(scene: Scene) {
  const res = 256, tex = new DynamicTexture('controlledPlayerRing', { width: res, height: res }, scene, true), c = tex.getContext() as unknown as CanvasRenderingContext2D;
  tex.hasAlpha = true; c.clearRect(0, 0, res, res); c.beginPath(); c.arc(res / 2, res / 2, res * 0.39, 0, Math.PI * 2); c.strokeStyle = '#A3F522'; c.lineWidth = 9; c.stroke(); tex.update();
  const mesh = MeshBuilder.CreateGround('controlledPlayerRing', { width: 2.3, height: 2.3 }, scene), mat = new StandardMaterial('controlledPlayerRingMat', scene);
  mat.disableLighting = true; mat.emissiveTexture = tex; mat.opacityTexture = tex; mat.backFaceCulling = false; mat.zOffset = -3;
  mesh.material = mat; mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true; mesh.setEnabled(false);
  return {
    mesh,
    follow(p: Vector3 | null) { mesh.setEnabled(!!p); if (p) mesh.position.set(p.x, 0.145, p.z); },
    progress(_f: number | null) {},
  };
}

/** Shirt print: club name and number on the back, small club crest on the chest. Flat planes on the player node, retextured whenever the actor changes side. Approximate until the real player model has proper UVs. */
const SQUAD_NO: Record<string, number> = { C: 10, A: 9, B: 7, dC: 6, dW: 11, dL: 4, K: 1 };
const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return 0.299 * r + 0.587 * g + 0.114 * b; };
const SHAPE_PATH: Record<Club['shape'], string> = { roundel: 'M32 4a28 28 0 1 0 .01 0z', hex: 'M32 4 56 18V46L32 60 8 46V18z', shield: 'M10 6h44v28c0 12-10 20-22 24C20 54 10 46 10 34z' };
export function makeJerseys(scene: Scene, actors: Record<string, Actor>) {
  const cache = new Map<string, DynamicTexture>(), plane = new Map<string, { back: Mesh; front: Mesh }>();
  const tex = (key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, flip = false) => {
    let t = cache.get(key); if (t) return t;
    t = new DynamicTexture(`jersey_${key}`, { width: w, height: h }, scene, true); t.hasAlpha = true; const c = t.getContext() as unknown as CanvasRenderingContext2D; c.clearRect(0, 0, w, h); draw(c); t.update(); if (flip) { t.uScale = -1; t.uOffset = 1; } cache.set(key, t); return t;
  };
  const mat = (t: DynamicTexture) => { const m = new StandardMaterial('jm', scene); m.diffuseTexture = t; m.opacityTexture = t; m.emissiveTexture = t; m.disableLighting = true; m.backFaceCulling = true; m.zOffset = -2; return m; };
  const make = (id: string) => {
    const a = actors[id]; const keep = { r: a.node.rotation.clone(), q: a.node.rotationQuaternion }; a.node.rotationQuaternion = null; a.node.rotation.set(0, 0, 0); a.node.computeWorldMatrix(true);
    const b = a.node.getHierarchyBoundingVectors(true), H = Math.max(1.2, b.max.y - b.min.y), D = Math.max(0.18, (b.max.z - b.min.z) / 2); a.node.rotation.copyFrom(keep.r); a.node.rotationQuaternion = keep.q;
    const back = MeshBuilder.CreatePlane(`jb_${id}`, { width: 0.5, height: 0.4 }, scene), front = MeshBuilder.CreatePlane(`jf_${id}`, { width: 0.16, height: 0.16 }, scene);
    for (const m of [back, front]) { m.parent = a.node; m.isPickable = false; }
    back.position.set(0, H * 0.7, -D * 0.62); front.position.set(0.1, H * 0.74, D * 0.62); front.rotation.y = Math.PI; return { back, front };
  };
  return {
    set(id: string, club: Club, kit: string): void {
      if (id === 'K' || !actors[id]) return; if (!plane.has(id)) plane.set(id, make(id)); const p = plane.get(id)!, ink = lum(kit) > 150 ? '#0B1428' : '#FFFFFF', no = SQUAD_NO[id] ?? 12;
      p.back.material = mat(tex(`b_${club.name}_${no}_${ink}`, 256, 205, c => {
        c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
        let fs = 52; c.font = `italic 800 ${fs}px "Barlow Condensed", "Arial Narrow", sans-serif`; while (c.measureText(club.name.toUpperCase()).width > 240 && fs > 20) { fs -= 2; c.font = `italic 800 ${fs}px "Barlow Condensed", "Arial Narrow", sans-serif`; }
        c.fillText(club.name.toUpperCase(), 128, 56); c.font = 'italic 800 140px "Barlow Condensed", "Arial Narrow", sans-serif'; c.fillText(String(no), 128, 190);
      }, true));
      p.front.material = mat(tex(`f_${club.code}_${club.color}_${club.shape}`, 128, 128, c => {
        const path = new Path2D(SHAPE_PATH[club.shape]); c.scale(2, 2); c.fillStyle = '#FFFFFF'; c.fill(path); c.save(); c.translate(32, 32); c.scale(0.7, 0.7); c.translate(-32, -32); c.fillStyle = club.color === kit ? ink : club.color; c.fill(path); c.restore();
      }));
    },
  };
}
