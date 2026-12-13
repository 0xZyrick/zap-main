import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Actor } from './actors';
import type { BallSeg, Beat, Ease } from '../director/director';

const ease = (e: Ease | undefined, t: number) => { t = Math.max(0, Math.min(1, t)); return e === 'in' ? t * t : e === 'out' ? 1 - (1 - t) * (1 - t) : t * t * (3 - 2 * t); };
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
/** Keeper movement tuning: metres per second above which a sideways move becomes a dive; +1 or -1 to flip which way is left. */
const GK_DIVE_SPEED = 4.2, GK_SIDE_SIGN = 1;
/** Outfield locomotion tiers: metres per second at which a travel becomes a run, and below which it is a walk. */
const RUN_SPEED = 4.5, WALK_SPEED = 1.9;
const supportTuning = (id: string) => id.startsWith('hD') ? { forward: 0.045, min: -0.75, max: 1.4, lateral: 0.08, width: 1.5 }
  : id.startsWith('hM') ? { forward: 0.085, min: -1.2, max: 2.4, lateral: 0.22, width: 2.6 }
    : id === 'hS1' ? { forward: 0.025, min: -0.5, max: 1, lateral: 0.3, width: 3.5 }
      : id.startsWith('aD') ? { forward: 0.12, min: -0.5, max: 3, lateral: 0.16, width: 2.5 }
        : id.startsWith('aF') ? { forward: 0.025, min: -0.3, max: 0.8, lateral: 0.1, width: 2 }
          : null;

/** Off-ball roles make small, ball-aware adjustments without abandoning their formation lanes. */
export function offBallPosition(id: string, base: readonly [number, number], ball: readonly [number, number], attackSign: number): [number, number] {
  const tuning = supportTuning(id);
  if (!tuning) return [base[0], base[1]];
  const ahead = (ball[0] - base[0]) * attackSign;
  const advance = clamp(ahead * tuning.forward, tuning.min, tuning.max);
  const lateral = clamp((ball[1] - base[1]) * tuning.lateral, -tuning.width, tuning.width);
  return [base[0] + attackSign * advance, base[1] + lateral];
}

export function activeCarrier(ball: readonly Pick<BallSeg, 'carry' | 't0'>[], t: number): string | null {
  let active = ball[0];
  for (const segment of ball) if (t >= segment.t0) active = segment;
  return active?.carry ?? null;
}

export function outfieldClip(speed: number, carryingBall = false): string {
  if (speed > RUN_SPEED) return 'run';
  return carryingBall || speed > WALK_SPEED ? 'jog' : 'walk';
}
export interface Hooks { punch(a: number): void; wipe(): void; hitstop(s: number): void; shot(name: string): void }

/** Plays a Beat (pure data) on the actors and the ball. Nothing here decides an outcome. */
export class BeatPlayer {
  t = 0; private fxDone = new Set<number>(); private cueDone = new Set<number>(); private shotIdx = -1; private kicked = false; private hold = 0; private lastPos = new Map<string, Vector3>();
  private moving = new Map<string, string>(); private clipLock = new Map<string, number>();
  private readonly attackSign: number;
  constructor(private actors: Record<string, Actor>, private ball: Mesh, private beat: Beat, private hooks: Hooks, private sitActors: Record<string, { at: number[] }>) {
    const forward = new Vector3(0, 0, 1);
    forward.rotateByQuaternionToRef(actors.C.node.rotationQuaternion ?? Quaternion.Identity(), forward);
    this.attackSign = forward.x < 0 ? -1 : 1;
  }

  /** Kick clip for the carrier, from the attacking read that opens the beat key. */
  private kickClip(): string {
    const read = this.beat.key.split('_')[0];
    return read === 'LONG' ? 'kickup' : read === 'FINISH' ? 'volley' : 'pass';
  }
  private isKeeper(a: Actor): boolean { return a.name === 'K' || a.name === 'hK'; }
  private idleClip(a: Actor): string { return this.isKeeper(a) ? 'gk_idle' : 'idle'; }
  private carriesBall(id: string, t: number): boolean {
    return activeCarrier(this.beat.ball, t) === id;
  }
  carrierAt(t = this.t): string | null { return activeCarrier(this.beat.ball, t); }
  /** Keeper clip from his velocity in his own frame: he keeps facing the play, slides sideways with strafe, dives when the move is fast, and only jogs when he goes forward or back.
   *  If left and right look swapped in a match, flip GK_SIDE_SIGN. */
  private keeperClip(a: Actor, dx: number, dz: number, sp: number): { clip: string; once: boolean } {
    const q = a.node.rotationQuaternion ?? Quaternion.Identity(), f = new Vector3(0, 0, 1); f.rotateByQuaternionToRef(q, f);
    const fwd = (dx * f.x + dz * f.z) / (sp || 1), side = GK_SIDE_SIGN * ((dx * f.z - dz * f.x) / (sp || 1)); // side > 0: his right
    if (Math.abs(side) < 0.55) return { clip: 'jog', once: false };
    if (sp > GK_DIVE_SPEED) return { clip: side > 0 ? 'gk_dive_r' : 'gk_dive_l', once: true };
    void fwd; return { clip: side > 0 ? 'strafe_r' : 'strafe_l', once: false };
  }
  /** Which way the keeper dives for a 'gk_dive' cue: the direction of his authored move around the cue
   *  time, read through his facing so the same cue picks the right clip at both ends of the pitch. */
  private diveSide(a: Actor, t: number): string {
    let dx = 0, dz = 0;
    for (const m of this.beat.moves) if (m.a === a.name && m.t1 > m.t0 && m.t0 <= t + 0.25 && t <= m.t1) { dx = m.to[0] - m.from[0]; dz = m.to[1] - m.from[1]; break; }
    if (!dx && !dz) for (const m of this.beat.moves) if (m.a === a.name && m.t1 > m.t0 && m.t0 >= t - 0.1) { dx = m.to[0] - m.from[0]; dz = m.to[1] - m.from[1]; break; }
    const q = a.node.rotationQuaternion ?? Quaternion.Identity(), f = new Vector3(0, 0, 1); f.rotateByQuaternionToRef(q, f);
    const sp = Math.hypot(dx, dz) || 1;
    return GK_SIDE_SIGN * ((dx * f.z - dz * f.x) / sp) >= 0 ? 'gk_dive_r' : 'gk_dive_l';
  }
  /** One-shot cue clip: plays once at natural pace and holds its lock for the clip's real length, so nothing cuts it off mid-dive. */
  private playOnce(a: Actor, clip: string, speed = 1): void {
    const g = a.remy!.play(clip, { loop: false, speed });
    if (!g) return;
    this.clipLock.set(a.name, this.t + (g.to - g.from) / 30 / speed + 0.05);
    this.moving.set(a.name, clip);
  }
  /** Fire the beat's animation cues: every cue whose time has passed, once, unless an earlier clip still owns the actor. */
  private runCues(): void {
    (this.beat.clips ?? []).forEach((c, i) => {
      if (this.t < c.t || this.cueDone.has(i)) return;
      this.cueDone.add(i);
      const a = this.actors[c.a];
      if (!a?.remy || this.t < (this.clipLock.get(c.a) ?? 0)) return;
      this.playOnce(a, c.clip === 'gk_dive' ? this.diveSide(a, this.t) : c.clip, c.clip === 'gk_dive' ? 1.1 : 1);
    });
  }

  private actorPos(id: string, t: number): [number, number] {
    const a = this.actors[id], base = this.sitActors[id].at as [number, number];
    let p: [number, number] = [base[0], base[1]]; void a;
    for (const m of this.beat.moves) { if (m.a !== id) continue; if (t >= m.t1) p = m.to; else if (t > m.t0) { const k = ease(m.ease, (t - m.t0) / (m.t1 - m.t0)); p = [m.from[0] + (m.to[0] - m.from[0]) * k, m.from[1] + (m.to[1] - m.from[1]) * k]; break; } }
    return p;
  }

  update(dt: number): boolean {
    if (this.hold > 0) { this.hold -= dt; dt = 0; } else this.t += dt;
    const t = this.t, b = this.beat;
    b.fx.forEach((f, i) => { if (t >= f.t && !this.fxDone.has(i)) { this.fxDone.add(i); if (f.punch) this.hooks.punch(f.punch); if (f.hitstop) { this.hold = f.hitstop; this.hooks.hitstop(f.hitstop); } } });
    this.runCues();
    for (let i = b.shots.length - 1; i >= 0; i--) if (t >= b.shots[i].t) { if (i !== this.shotIdx) { this.shotIdx = i; this.hooks.shot(b.shots[i].shot); if (b.shots[i].wipe) this.hooks.wipe(); } break; }
    if (b.kick && !this.kicked && t >= b.kick.t) {
      this.kicked = true; const a = this.actors[b.kick.a];
      if (a.remy) { a.remy.play(this.kickClip(), { loop: false, speed: 1.5 }); this.clipLock.set(b.kick.a, t + 0.55); }
      else if (a.clip) a.clip.start(false, 1.6, a.clip.from, a.clip.to, false);
    }
    for (const id of Object.keys(this.sitActors)) {
      const a = this.actors[id], base = this.actorPos(id, t), target = offBallPosition(id, base, [this.ball.position.x, this.ball.position.z], this.attackSign);
      const previous = this.lastPos.get(id), tuning = supportTuning(id);
      const follow = tuning && previous ? 1 - Math.exp(-Math.max(0, dt) * 2.5) : 1;
      const x = previous ? previous.x + (target[0] - previous.x) * follow : target[0], z = previous ? previous.z + (target[1] - previous.z) * follow : target[1];
      const prev = previous ?? new Vector3(x, 0, z);
      const dx = x - prev.x, dz = z - prev.z, sp = dt > 0 ? Math.hypot(dx, dz) / dt : 0;
      a.node.position.set(x, 0.1 + (sp > 1.5 ? 0.05 * Math.abs(Math.sin(t * 11)) : 0), z); a.blob.position.set(x, 0.13, z);
      if (sp > 0.8 && !this.isKeeper(a)) { const q = Quaternion.FromEulerAngles(0, Math.atan2(dx, dz), 0); a.node.rotationQuaternion = Quaternion.Slerp(a.node.rotationQuaternion ?? q, q, Math.min(1, dt * 8)); }
      // Kitted actors run while they travel and settle back to idle when they stop; a fresh kick keeps the frame for its follow-through.
      if (a.remy) {
        const lock = this.clipLock.get(id) ?? 0;
        if (t >= lock) {
          let want = this.idleClip(a), once = false;
          if (sp > (tuning ? 0.12 : 0.9)) { if (this.isKeeper(a)) ({ clip: want, once } = this.keeperClip(a, dx, dz, sp)); else want = outfieldClip(sp, this.carriesBall(id, t)); }
          if (want !== this.moving.get(id)) {
            this.moving.set(id, want);
            if (once) { a.remy.play(want, { loop: false, speed: 1.4 }); this.clipLock.set(id, t + 0.8); } else a.remy.play(want);
          }
        }
      }
      this.lastPos.set(id, new Vector3(x, 0, z));
    }
    this.updateBall(t);
    return t >= b.dur;
  }

  private at(id: string): Vector3 { const n = this.actors[id].node.position, f = this.actors[id].node.rotationQuaternion; const fw = new Vector3(0, 0, 1); fw.rotateByQuaternionToRef(f ?? Quaternion.Identity(), fw); return new Vector3(n.x + fw.x * 0.9, 0.22, n.z + fw.z * 0.9); }
  private updateBall(t: number): void {
    const segs = this.beat.ball; let seg = segs[0];
    for (const s of segs) if (t >= s.t0) seg = s;
    if (seg.carry) { this.ball.position.copyFrom(this.at(seg.carry)); return; }
    const k = ease(seg.ease, (t - seg.t0) / (seg.t1 - seg.t0)), lin = Math.max(0, Math.min(1, (t - seg.t0) / (seg.t1 - seg.t0)));
    const from = seg.fromActor ? this.at(seg.fromActor) : new Vector3(seg.from![0], 0.22, seg.from![1]);
    const to = seg.toActor ? this.at(seg.toActor) : new Vector3(seg.to![0], 0.22, seg.to![1]);
    this.ball.position.set(from.x + (to.x - from.x) * k, 0.22 + (seg.arc ?? 0) * 4 * lin * (1 - lin), from.z + (to.z - from.z) * k);
  }
}
