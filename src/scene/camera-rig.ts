import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import shotData from '../data/shots.json';

export interface Shot {
  anchor: string; offset: [number, number, number];
  lookAnchor: string; lookOffset: [number, number, number];
  fov: number; blend: number; duration: number;
  orbit?: { radius: number; degPerSec: number; startDeg: number };
  drift?: [number, number, number]; // metres per second added to the offset (slow creep)
}
export const SHOTS = Object.fromEntries(Object.entries(shotData).filter(([k]) => !k.startsWith('_'))) as Record<string, Shot>;
/** Every shot is authored in the attack frame (play running at the +x goal). When the play is mirrored
 *  (the opponent carries, the whole board stages at your end) the rig flips the x axis, so the camera
 *  ends up on the same side of the action as authored: behind YOUR defender when you defend, behind
 *  the carrier when he runs. Nothing is exempt — keepers and goal anchors already resolve mirrored. */
const PORTRAIT_LIFT = 2.2, LANDSCAPE_LIFT = 2.4;
/** Calmer camera: a little more smoothing time on every shot, so the rig glides instead of chasing. */
const CALM = 1.6;
/** Main viewing shots never flip, so your goal stays on the same side of the screen all match. */
export const FIXED_SHOTS = new Set(['wide_broadcast', 'kickoff_wide', 'commit_creep', 'behind_carrier', 'behind_ball_low', 'side_track', 'track_ball_side', 'track_ball_high']);
export type Anchors = Record<string, () => Vector3>;

// Critically damped spring (Unity SmoothDamp). One virtual camera, driven only by shot data.
class Damped {
  v = 0;
  constructor(public x: number) {}
  step(target: number, smooth: number, dt: number): number {
    const s = Math.max(0.0001, smooth), w = 2 / s, a = w * dt;
    const e = 1 / (1 + a + 0.48 * a * a + 0.235 * a * a * a);
    const d = this.x - target, tmp = (this.v + w * d) * dt;
    this.v = (this.v - w * tmp) * e;
    this.x = target + (d + tmp) * e;
    return this.x;
  }
}

export class CameraRig {
  readonly camera: FreeCamera;
  private p = [new Damped(0), new Damped(8), new Damped(-20)];
  private t = [new Damped(0), new Damped(1), new Damped(0)];
  private f = new Damped(56 * Math.PI / 180);
  private punchV = 0;
  private elapsed = 0;
  private mirror = false;
  current = 'wide_broadcast';

  constructor(scene: Scene, private anchors: Anchors) {
    this.camera = new FreeCamera('rig', new Vector3(0, 8, -20), scene);
    this.camera.minZ = 0.3; this.camera.maxZ = 400;
    this.camera.fovMode = FreeCamera.FOVMODE_VERTICAL_FIXED; // portrait: keep vertical field stable
    this.camera.inputs.clear();
    scene.activeCamera = this.camera;
  }

  private desired(name: string): { pos: Vector3; look: Vector3; fov: number; blend: number } {
    const s = SHOTS[name], anchor = (key: string) => {
      const p = this.anchors[key]();
      return key === 'ball' ? new Vector3(p.x, 0.22, p.z) : p;
    }, a = anchor(s.anchor), l = anchor(s.lookAnchor);
    const fx = this.mirror ? -1 : 1;
    let off = new Vector3(s.offset[0] * fx, s.offset[1], s.offset[2]);
    if (s.orbit) {
      const ang = (s.orbit.startDeg + s.orbit.degPerSec * this.elapsed) * Math.PI / 180;
      off = new Vector3(Math.cos(ang) * s.orbit.radius * fx, s.offset[1], Math.sin(ang) * s.orbit.radius);
    }
    if (s.drift) off = off.add(new Vector3(s.drift[0] * fx, s.drift[1], s.drift[2]).scale(Math.min(this.elapsed, 8)));
    const look = l.add(new Vector3(s.lookOffset[0] * fx, s.lookOffset[1], s.lookOffset[2])), eng = this.camera.getScene().getEngine();
    if (name.startsWith('commit')) look.y -= eng.getRenderWidth() < eng.getRenderHeight() ? PORTRAIT_LIFT : LANDSCAPE_LIFT;
    return { pos: a.add(off), look, fov: s.fov * Math.PI / 180, blend: Math.min(1.4, s.blend * CALM) };
  }

  set(name: string, mirror = false): void { this.current = name; this.mirror = mirror && !FIXED_SHOTS.has(name); this.elapsed = 0; }
  snap(name: string, mirror = false): void {
    this.set(name, mirror);
    const d = this.desired(name);
    [d.pos.x, d.pos.y, d.pos.z].forEach((v, i) => { this.p[i].x = v; this.p[i].v = 0; });
    [d.look.x, d.look.y, d.look.z].forEach((v, i) => { this.t[i].x = v; this.t[i].v = 0; });
    this.f.x = d.fov; this.f.v = 0;
  }
  /** Short camera punch (lock-in, goals): fov kicks in then springs back. */
  punch(amount = 0.06): void { this.punchV = amount; }

  update(dt: number): void {
    const sh = SHOTS[this.current]; if (!this.anchors[sh.anchor] || !this.anchors[sh.lookAnchor]) return; // actors not spawned yet
    dt = Math.min(dt, 0.05); this.elapsed += dt;
    const d = this.desired(this.current), b = d.blend;
    const px = this.p[0].step(d.pos.x, b, dt), py = this.p[1].step(d.pos.y, b, dt), pz = this.p[2].step(d.pos.z, b, dt);
    const tx = this.t[0].step(d.look.x, b * 0.8, dt), ty = this.t[1].step(d.look.y, b * 0.8, dt), tz = this.t[2].step(d.look.z, b * 0.8, dt);
    this.punchV *= Math.pow(0.001, dt);
    this.camera.position.set(px, py, pz);
    this.camera.setTarget(new Vector3(tx, ty, tz));
    this.camera.fov = this.f.step(d.fov, b, dt) - this.punchV;
  }
}
