import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import '@babylonjs/loaders/glTF/2.0';
import { buildPitch } from './pitch';
import { buildGoals, buildCornerFlags, buildAdBoards } from './props';
import { CameraRig, type Anchors } from './camera-rig';
import { Crowd } from './crowd';
import { resolveClubs } from '../data/ecosystems';

export type Tier = 'high' | 'low';
export interface Stats { fps: number; tris: number; draws: number; meshes: number }

export async function createStadiumScene(canvas: HTMLCanvasElement, opts: { tier: Tier; manual?: boolean; sponsorUrl: string; onProgress?: (s: string) => void }) {
  const { tier } = opts, say = opts.onProgress ?? (() => {});
  const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: false, powerPreference: 'high-performance' }, true);
  const dpr = window.devicePixelRatio || 1;
  engine.setHardwareScalingLevel(1 / Math.min(dpr, tier === 'low' ? 1.5 : 2));
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true; // keep the glTF axes as authored: attack is +x
  scene.clearColor = Color4.FromHexString('#1B2140FF');
  buildSky(scene);
  const ipc = scene.imageProcessingConfiguration; ipc.vignetteEnabled = true; ipc.vignetteWeight = 2.2; ipc.vignetteStretch = 0.4; ipc.vignetteColor = new Color4(0.08, 0.09, 0.11, 0); ipc.vignetteBlendMode = 0; ipc.contrast = 1.12;
  scene.skipPointerMovePicking = true; scene.autoClear = true;
  const hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), scene); hemi.intensity = 0.85; hemi.groundColor = new Color3(0.25, 0.3, 0.27);
  const sun = new DirectionalLight('sun', new Vector3(-0.4, -1, -0.3), scene); sun.intensity = 0.7;

  say('Pitch');
  const pitch = buildPitch(scene, tier);
  buildGoals(scene); buildCornerFlags(scene);
  const boards = buildAdBoards(scene, opts.sponsorUrl);

  say('Stadium');
  const stadium = await LoadAssetContainerAsync(`/models/stadium_${tier}.glb`, scene);
  stadium.addAllToScene();
  stadium.meshes.forEach(m => { m.freezeWorldMatrix(); m.alwaysSelectAsActiveMesh = true; m.isPickable = false; });
  stadium.materials.forEach(m => { const p = m as PBRMaterial; if (p.metallic !== undefined) { p.metallic = Math.min(p.metallic ?? 0, 0.2); p.roughness = Math.max(p.roughness ?? 0.6, 0.6); } p.freeze?.(); });
  pitch.freezeWorldMatrix();

  say('Crowd');
  const crowdData = await (await fetch('/models/crowd.json')).json();
  const crowd = new Crowd(scene, crowdData, tier, (({ you, them }) => ({ you: you.color, them: them.color }))(resolveClubs()));
  const anchors: Anchors = { goal: () => new Vector3(52.5, 0, 0) };
  const rig = new CameraRig(scene, anchors);
  const inst = new SceneInstrumentation(scene); inst.captureFrameTime = false; inst.captureRenderTime = false;
  const drawsCounter = inst.drawCallsCounter;
  const frameHooks: Array<(dt: number) => void> = [];
  engine.runRenderLoop(() => { const dt = Math.min(engine.getDeltaTime() / 1000, 0.05); if (!opts.manual) { frameHooks.forEach(h => h(dt)); rig.update(dt); crowd.update(dt); } scene.render(); });
  window.addEventListener('resize', () => engine.resize());
  const stats = (): Stats => ({ fps: Math.round(engine.getFps()), tris: Math.round(scene.getActiveIndices() / 3), draws: drawsCounter.current, meshes: scene.getActiveMeshes().length });
  return { engine, scene, rig, boards, stats, anchors, crowd, frameHooks };
}

/** Dusk sky: a flat vertical gradient on a dome that follows the camera. Deep indigo overhead, one warm band at the horizon, no glow. */
function buildSky(scene: Scene): Mesh {
  const dome = MeshBuilder.CreateSphere('sky', { diameter: 700, segments: 12, sideOrientation: Mesh.BACKSIDE }, scene);
  const t = new DynamicTexture('skyTex', { width: 8, height: 256 }, scene, false), c = t.getContext() as unknown as CanvasRenderingContext2D;
  const g = c.createLinearGradient(0, 0, 0, 256); // top of the texture is the zenith, the middle is the horizon
  [[0, '#141830'], [0.28, '#232A52'], [0.44, '#3C4670'], [0.49, '#C98A62'], [0.5, '#E3A46E'], [0.52, '#4A3F55'], [1, '#2B2A3A']].forEach(([k, col]) => g.addColorStop(k as number, col as string));
  c.fillStyle = g; c.fillRect(0, 0, 8, 256); t.update();
  const m = new StandardMaterial('skyMat', scene); m.disableLighting = true; m.emissiveTexture = t; m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black(); m.backFaceCulling = false; m.disableDepthWrite = true; m.fogEnabled = false;
  dome.material = m; dome.infiniteDistance = true; dome.isPickable = false; dome.renderingGroupId = 0; dome.alwaysSelectAsActiveMesh = true; return dome;
}
