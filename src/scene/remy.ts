/** The kitted player. One skeleton, one body mesh (+ hair), one 128x128 atlas per player: a palette strip plus the back-number panel.
 *  Built by scripts/build-player.mjs into public/models/remy.glb. */
import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Constants } from '@babylonjs/core/Engines/constants';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/loaders/glTF/2.0';

export interface Kit { jersey: string; shorts: string; socks: string; boots: string; trim: string; sole: string; numberColour: string; skin: string; hair: string; number: number | null; bald?: boolean; height?: number; width?: number }
export const SKIN_TONES = ['#F1C9A5', '#E0AC84', '#C68642', '#A0663A', '#7A4A2B', '#4E2E1B'];
export const HAIR_COLOURS = ['#14100E', '#2B1D14', '#4A3222', '#8A6A3B', '#C9B27C', '#6B1E14'];
const ATLAS = 128, CELL = 8, NUM = { x: 32, y: 24, w: 64, h: 96 }, SCALE = 0.485;
const CELLS = ['skin', 'hair', 'jersey', 'shorts', 'socks', 'boots', 'trim', 'eyeW', 'eyeD', 'sole'] as const;

export interface RemyAssets { container: AssetContainer }
export const loadRemy = async (scene: Scene): Promise<RemyAssets> => ({ container: await LoadAssetContainerAsync('/models/remy.glb', scene) });

/** Draw one player's atlas: palette cells on the top strip, jersey-coloured back panel with the number. */
export function paintAtlas(tex: DynamicTexture, kit: Kit): void {
  const c = tex.getContext() as unknown as CanvasRenderingContext2D, col: Record<(typeof CELLS)[number], string> = { skin: kit.skin, hair: kit.hair, jersey: kit.jersey, shorts: kit.shorts, socks: kit.socks, boots: kit.boots, trim: kit.trim, eyeW: '#F3F1EA', eyeD: '#1B1512', sole: kit.sole };
  c.fillStyle = kit.jersey; c.fillRect(0, 0, ATLAS, ATLAS);
  CELLS.forEach((k, i) => { c.fillStyle = col[k]; c.fillRect(i * CELL, 0, CELL, CELL); });
  if (kit.number !== null) {
    c.fillStyle = kit.numberColour; c.textAlign = 'center'; c.textBaseline = 'middle'; const s = String(kit.number); let fs = s.length > 1 ? 104 : 124;
    c.font = `italic 800 ${fs}px "Barlow Condensed", Impact, "Arial Narrow", sans-serif`; while (c.measureText(s).width > NUM.w - 4 && fs > 30) { fs -= 4; c.font = `italic 800 ${fs}px "Barlow Condensed", Impact, "Arial Narrow", sans-serif`; }
    c.save(); c.translate(NUM.x + NUM.w / 2, NUM.y + NUM.h / 2 + 4); c.scale(1, 1.0); c.fillText(s, 0, 0); c.restore();
  }
  tex.update(false);
}

export interface RemyPlayer {
  name: string; node: TransformNode; kit: Kit; clips: Record<string, AnimationGroup>; meshes: Mesh[]; material: PBRMaterial; texture: DynamicTexture;
  /** Play a clip. `at` freezes the pose at a 0..1 fraction of the clip (used for stills). */
  play(clip: string, o?: { loop?: boolean; speed?: number; at?: number }): AnimationGroup | null;
  /** Metres the clip travels, to drive the player along it (the clip itself is in place). Sampled as [seconds, x, z] in the player's local space. */
  travel(clip: string): { dur: number; samples: number[][] } | null;
  setKit(kit: Kit): void; dispose(): void;
}

export function spawnRemy(scene: Scene, assets: RemyAssets, name: string, kit: Kit, pos: Vector3, faceDeg: number, o: { lod?: boolean } = {}): RemyPlayer {
  const inst = assets.container.instantiateModelsToScene(n => `${name}_${n}`, false), node = inst.rootNodes[0] as TransformNode, tex = new DynamicTexture(`${name}_atlas`, { width: ATLAS, height: ATLAS }, scene, false, Texture.BILINEAR_SAMPLINGMODE, Constants.TEXTUREFORMAT_RGBA, false);
  const mat = new PBRMaterial(`${name}_kit`, scene); mat.albedoTexture = tex; mat.metallic = 0; mat.roughness = 0.86; mat.environmentIntensity = 0.6; mat.albedoColor = Color3.White(); mat.backFaceCulling = true;
  const meshes = node.getChildMeshes() as Mesh[], by = (p: string) => meshes.find(m => m.name.includes(p)) as Mesh | undefined, b0 = by('body_lod0'), b1 = by('body_lod1'), h0 = by('hair_lod0');
  for (const m of meshes) { m.material = mat; m.alwaysSelectAsActiveMesh = true; m.setEnabled(false); m.isPickable = false; }
  if (o.lod) b1?.setEnabled(true); else { b0?.setEnabled(true); if (!kit.bald) h0?.setEnabled(true); }
  const clips: Record<string, AnimationGroup> = {}; for (const g of inst.animationGroups) { g.stop(); clips[g.name.replace(`${name}_`, '')] = g; }
  const p: RemyPlayer = {
    name, node, kit, clips, meshes, material: mat, texture: tex,
    play(clip, op = {}) { const g = clips[clip]; if (!g) return null; for (const x of Object.values(clips)) if (x !== g && x.isPlaying) x.stop(); g.enableBlending = op.at === undefined; g.blendingSpeed = 0.08;
      if (op.at !== undefined) { g.start(false, 1, g.from, g.to, false); g.goToFrame(g.from + (g.to - g.from) * op.at); g.pause(); } else g.start(op.loop ?? true, op.speed ?? 1, g.from, g.to, false); return g; },
    travel(clip) { const ex = (clips[clip] as unknown as { metadata?: { gltf?: { extras?: { travel?: { dur: number; samples: number[][] } } } } })?.metadata?.gltf?.extras?.travel; return ex ?? null; },
    setKit(k) { p.kit = k; paintAtlas(tex, k); const s = SCALE * (k.height ?? 1), w = (k.width ?? 1); node.scaling.set(s * w, s, s * w); h0?.setEnabled(!!b0?.isEnabled() && !k.bald); },
    dispose() { inst.dispose(); tex.dispose(); mat.dispose(); },
  };
  node.position.copyFrom(pos); node.rotationQuaternion = Quaternion.FromEulerAngles(0, (faceDeg * Math.PI) / 180, 0); p.setKit(kit);
  return p;
}

export const KITS = {
  home: (club = '#1E6BFF'): Kit => ({ jersey: club, shorts: '#0B1428', socks: club, boots: '#111418', trim: '#FFFFFF', sole: '#ECEBE4', numberColour: '#FFFFFF', skin: SKIN_TONES[3], hair: HAIR_COLOURS[0], number: 10 }),
  away: (): Kit => ({ jersey: '#F1EEE4', shorts: '#F1EEE4', socks: '#F1EEE4', boots: '#111418', trim: '#0B1428', sole: '#0B1428', numberColour: '#0B1428', skin: SKIN_TONES[1], hair: HAIR_COLOURS[2], number: 9 }),
  keeper: (): Kit => ({ jersey: '#A3F522', shorts: '#0B1428', socks: '#0B1428', boots: '#111418', trim: '#0B1428', sole: '#ECEBE4', numberColour: '#0B1428', skin: SKIN_TONES[4], hair: HAIR_COLOURS[0], number: 1 }),
};
