import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Scene } from '@babylonjs/core/scene';

// One textured plane for the whole pitch: stripes + markings painted once. 105 x 68 m pitch, 2 m surround.
export const PITCH = { L: 105, W: 68, margin: 2 };
export function buildPitch(scene: Scene, tier: 'high' | 'low') {
  const w = PITCH.L + PITCH.margin * 2, h = PITCH.W + PITCH.margin * 2;
  const ppm = tier === 'high' ? 20 : 14, W = Math.round(w * ppm), H = Math.round(h * ppm);
  const tex = new DynamicTexture('pitchTex', { width: W, height: H }, scene, true);
  const c = tex.getContext() as unknown as CanvasRenderingContext2D;
  const X = (m: number) => (m + w / 2) * ppm, Y = (m: number) => (m + h / 2) * ppm;
  const stripes = 20, sw = PITCH.L / stripes;
  c.fillStyle = '#1D5A36'; c.fillRect(0, 0, W, H);
  for (let i = 0; i < stripes; i++) { c.fillStyle = i % 2 ? '#256A40' : '#1D5A36'; c.fillRect(X(-PITCH.L / 2 + i * sw), Y(-PITCH.W / 2), sw * ppm + 1, PITCH.W * ppm); }
  // grass grain: a few thousand faint blades so the pitch never reads as a flat fill
  for (let i = 0; i < (tier === 'high' ? 14000 : 6000); i++) { c.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(5,20,15,0.07)'; c.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 2, 2 + Math.random() * 5); }
  c.strokeStyle = '#FFFFFF'; c.fillStyle = '#FFFFFF'; c.lineWidth = Math.max(2, 0.13 * ppm);
  const rect = (x0: number, z0: number, x1: number, z1: number) => c.strokeRect(X(x0), Y(z0), (x1 - x0) * ppm, (z1 - z0) * ppm);
  const L = PITCH.L / 2, Wd = PITCH.W / 2;
  rect(-L, -Wd, L, Wd);
  c.beginPath(); c.moveTo(X(0), Y(-Wd)); c.lineTo(X(0), Y(Wd)); c.stroke();
  c.beginPath(); c.arc(X(0), Y(0), 9.15 * ppm, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.arc(X(0), Y(0), 0.25 * ppm, 0, Math.PI * 2); c.fill();
  for (const s of [-1, 1]) {
    rect(s > 0 ? L - 16.5 : -L, -20.16, s > 0 ? L : -L + 16.5, 20.16);
    rect(s > 0 ? L - 5.5 : -L, -9.16, s > 0 ? L : -L + 5.5, 9.16);
    const spot = s * (L - 11);
    c.beginPath(); c.arc(X(spot), Y(0), 0.25 * ppm, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(X(spot), Y(0), 9.15 * ppm, s > 0 ? Math.PI - 0.93 : -0.93, s > 0 ? Math.PI + 0.93 : 0.93); c.stroke();
  }
  tex.update(); tex.anisotropicFilteringLevel = tier === 'high' ? 8 : 2;
  const mat = new StandardMaterial('pitch', scene);
  mat.diffuseTexture = tex; mat.emissiveTexture = tex; mat.emissiveColor = new Color3(0.55, 0.55, 0.55);
  mat.specularColor = Color3.Black(); mat.disableLighting = true;
  const mesh = MeshBuilder.CreateGround('pitch', { width: w, height: h }, scene);
  mesh.material = mat; mesh.position.y = 0.1;
  return mesh;
}
