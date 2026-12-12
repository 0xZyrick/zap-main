import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Scene } from '@babylonjs/core/scene';
import { PITCH } from './pitch';

const solid = (scene: Scene, name: string, hex: string) => {
  const m = new StandardMaterial(name, scene); m.diffuseColor = Color3.FromHexString(hex); m.emissiveColor = Color3.FromHexString(hex).scale(0.35); m.specularColor = Color3.Black(); return m;
};

/** Goals 7.32 x 2.44 m with a drawn net, on both ends. Merged into two meshes (frame, net). */
export function buildGoals(scene: Scene): Mesh[] {
  const out: Mesh[] = [], L = PITCH.L / 2, half = 3.66, H = 2.44, D = 2.2, r = 0.06;
  const frameMat = solid(scene, 'goalFrame', '#EDEFEC');
  const netTex = new DynamicTexture('netTex', { width: 256, height: 256 }, scene, true);
  const c = netTex.getContext() as unknown as CanvasRenderingContext2D; c.clearRect(0, 0, 256, 256);
  c.strokeStyle = 'rgba(237,239,236,0.75)'; c.lineWidth = 3;
  for (let i = 0; i <= 256; i += 32) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, 256); c.stroke(); c.beginPath(); c.moveTo(0, i); c.lineTo(256, i); c.stroke(); }
  netTex.hasAlpha = true; netTex.update();
  const netMat = new StandardMaterial('goalNet', scene); netMat.diffuseTexture = netTex; netMat.emissiveTexture = netTex; netMat.useAlphaFromDiffuseTexture = true; netMat.backFaceCulling = false; netMat.disableLighting = true;
  for (const s of [-1, 1]) {
    const parts: Mesh[] = [];
    const post = (x: number, z: number, h: number) => { const p = MeshBuilder.CreateCylinder('p', { diameter: r * 2, height: h, tessellation: 6 }, scene); p.position.set(x, h / 2 + 0.1, z); parts.push(p); };
    const bar = (x: number, y: number, z: number, len: number, axis: 'x' | 'z') => { const b = MeshBuilder.CreateCylinder('b', { diameter: r * 2, height: len, tessellation: 6 }, scene); b.position.set(x, y + 0.1, z); if (axis === 'z') b.rotation.x = Math.PI / 2; else b.rotation.z = Math.PI / 2; parts.push(b); };
    const gx = s * L, bx = s * (L + D);
    post(gx, -half, H); post(gx, half, H); bar(gx, H, 0, half * 2, 'z');
    post(bx, -half, H * 0.75); post(bx, half, H * 0.75);
    bar(bx, H * 0.75, 0, half * 2, 'z'); bar((gx + bx) / 2, H, -half, D, 'x'); bar((gx + bx) / 2, H, half, D, 'x');
    const frame = Mesh.MergeMeshes(parts, true)!; frame.name = s > 0 ? 'goal_frame_east' : 'goal_frame_west'; frame.material = frameMat; out.push(frame);
    const netParts: Mesh[] = [];
    const back = MeshBuilder.CreatePlane('n', { width: half * 2, height: H * 0.9 }, scene); back.rotation.y = Math.PI / 2; back.position.set(bx, H * 0.45 + 0.1, 0); netParts.push(back);
    const top = MeshBuilder.CreatePlane('n', { width: D, height: half * 2 }, scene); top.rotation.x = Math.PI / 2; top.position.set((gx + bx) / 2, H + 0.1, 0); top.rotation.y = 0; netParts.push(top);
    for (const z of [-half, half]) { const side = MeshBuilder.CreatePlane('n', { width: D, height: H * 0.9 }, scene); side.position.set((gx + bx) / 2, H * 0.45 + 0.1, z); netParts.push(side); }
    const net = Mesh.MergeMeshes(netParts, true)!; net.name = s > 0 ? 'goal_net_east' : 'goal_net_west'; net.material = netMat; out.push(net);
  }
  return out;
}

export function buildCornerFlags(scene: Scene): Mesh {
  const parts: Mesh[] = [], pole = solid(scene, 'flagPole', '#EDEFEC'), cloth = solid(scene, 'flagCloth', '#F6B93B');
  const pm: Mesh[] = [], fm: Mesh[] = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const p = MeshBuilder.CreateCylinder('fp', { diameter: 0.05, height: 1.5, tessellation: 5 }, scene); p.position.set(sx * PITCH.L / 2, 0.85, sz * PITCH.W / 2); pm.push(p);
    const f = MeshBuilder.CreateDisc('ff', { radius: 0.2, tessellation: 3, sideOrientation: Mesh.DOUBLESIDE }, scene); f.position.set(sx * PITCH.L / 2 - sx * 0.2, 1.35, sz * PITCH.W / 2); f.rotation.y = Math.PI / 2; fm.push(f);
  }
  const poles = Mesh.MergeMeshes(pm, true)!; poles.name = 'corner_flag_poles'; poles.material = pole;
  const cloths = Mesh.MergeMeshes(fm, true)!; cloths.name = 'corner_flag_cloth'; cloths.material = cloth; cloths.material.backFaceCulling = false;
  void parts; return poles;
}

export const BOARD_IDS = ['north', 'south', 'west', 'east'] as const;
export type BoardId = typeof BOARD_IDS[number];
const BOARD_H = 1.4; // LED perimeter boards: tall enough to read from the broadcast camera, still under the crossbar height

/** Four named ad boards. Each has its own material "sponsor_<id>"; swap the image with setSponsor. Pass url 'auto' for the banner sheets built by scripts/make-ads.py from scripts/assets/ads. */
const SHEET_TILES: Record<BoardId, number> = { north: 3, south: 3, west: 3, east: 3 };
export function buildAdBoards(scene: Scene, url: string) {
  const mats = new Map<BoardId, StandardMaterial>(), meshes: Mesh[] = [];
  const spec: Record<BoardId, { len: number; pos: [number, number, number]; ry: number }> = {
    north: { len: PITCH.L - 2, pos: [0, BOARD_H / 2 + 0.1, -(PITCH.W / 2 + 2.4)], ry: 0 },
    south: { len: PITCH.L - 2, pos: [0, BOARD_H / 2 + 0.1, PITCH.W / 2 + 2.4], ry: Math.PI },
    west: { len: PITCH.W - 8, pos: [-(PITCH.L / 2 + 5), BOARD_H / 2 + 0.1, 0], ry: Math.PI / 2 },
    east: { len: PITCH.W - 8, pos: [PITCH.L / 2 + 5, BOARD_H / 2 + 0.1, 0], ry: -Math.PI / 2 },
  };
    for (const id of BOARD_IDS) {
    const s = spec[id], mat = new StandardMaterial(`sponsor_${id}`, scene);
    mat.disableLighting = true; mat.specularColor = Color3.Black(); mat.backFaceCulling = false; mats.set(id, mat);
    const plane = MeshBuilder.CreatePlane(`adboard_${id}`, { width: s.len, height: BOARD_H }, scene);
    plane.position.set(...s.pos); plane.rotation.y = s.ry; plane.material = mat; meshes.push(plane);
  }
  const aspect = 1024 / 140;
  const apply = (id: BoardId, src: string, tiles = 1) => {
    const mat = mats.get(id)!, len = spec[id].len, old = mat.emissiveTexture;
    const tex = new Texture(src, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
    tex.uScale = Math.max(1, Math.round(len / (BOARD_H * aspect * tiles)));
    tex.anisotropicFilteringLevel = 4;
    mat.diffuseTexture = tex; mat.emissiveTexture = tex; old?.dispose();
  };
  for (const id of BOARD_IDS) url === 'auto' ? apply(id, `/sponsors/board_${id}.jpg`, SHEET_TILES[id]) : apply(id, url);
  return { meshes, setSponsor: (id: BoardId, src: string, tiles = 1) => apply(id, src, tiles), materials: mats };
}
