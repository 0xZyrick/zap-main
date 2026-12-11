import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Scene } from '@babylonjs/core/scene';

const NEUTRAL = ['#F3EFE6', '#8A8F98', '#35507A', '#C9C4B8'];
/** Each end wears its club's colour; the sides stay neutral. */
const shirtFor = (x: number, u: number, you: string, them: string) => { const pool = x < -22 ? [you, you, you, '#F3EFE6'] : x > 22 ? [them, them, them, '#F3EFE6'] : NEUTRAL; return pool[Math.floor(u * pool.length)]; };
const SEATS = ['#2A2F3A', '#232832', '#2A2F3A', '#343B49', '#1E6BFF'];
const SKIN = ['#E0AC84', '#C68642', '#A0663A', '#7A4A2B', '#5C3720'];
const rgb = (h: string) => { const c = Color3.FromHexString(h); return [c.r, c.g, c.b, 1]; };

type Pose = 'sit' | 'clap' | 'up' | 'head';
type Part = 'shirt' | 'skin' | 'legs';
const POSES: Pose[] = ['sit', 'clap', 'up', 'head'], PARTS: Part[] = ['shirt', 'skin', 'legs'];
type V = [number, number, number];

/* ---------- the spectator model: about 95 flat-shaded triangles, built in code ---------- */
class Shape {
  pos: number[] = []; nrm: number[] = []; idx: number[] = [];
  /** One triangle, its normal turned away from `centre` (the middle of the solid it belongs to). */
  tri(a: V, b: V, c: V, centre: V): void {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const L = Math.hypot(...n) || 1; n = n.map(v => v / L);
    if (n[0] * (a[0] - centre[0]) + n[1] * (a[1] - centre[1]) + n[2] * (a[2] - centre[2]) < 0) n = n.map(v => -v);
    const o = this.pos.length / 3; this.pos.push(...a, ...b, ...c); this.nrm.push(...n, ...n, ...n); this.idx.push(o, o + 1, o + 2);
  }
  /** Eight corners: bottom ring then top ring. The ends are only drawn when `caps` is set. */
  solid(p: V[], caps: boolean): void {
    const m = [0, 1, 2].map(k => p.reduce((s, v) => s + v[k], 0) / 8) as V, quad = (a: number, b: number, c: number, d: number) => { this.tri(p[a], p[b], p[c], m); this.tri(p[a], p[c], p[d], m); };
    for (let i = 0; i < 4; i++) quad(i, (i + 1) % 4, 4 + ((i + 1) % 4), 4 + i);
    if (caps) quad(4, 5, 6, 7);
  }
  /** A square-section limb from a to b. */
  limb(a: V, b: V, r: number): void {
    const d = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), s = Vector3.Cross(d, Math.abs(d.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).normalize().scale(r), t = Vector3.Cross(d, s).normalize().scale(r);
    const ring = (p: V): V[] => [s, t, s.scale(-1), t.scale(-1)].map(o => [p[0] + o.x, p[1] + o.y, p[2] + o.z] as V);
    this.solid([...ring(a), ...ring(b)], false);
  }
  /** An icosahedron head (20 triangles). */
  ball(c: V, r: number): void {
    const g = 1.618, raw = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]];
    const p = raw.map(v => v.map((x, k) => c[k] + (x / 1.902) * r) as V);
    for (const f of [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]) this.tri(p[f[0]], p[f[1]], p[f[2]], c);
  }
}
/** Local space: the seat is at the origin, +z faces the pitch, y is up from the terrace. */
function person(pose: Pose): Record<Part, Shape> {
  const shirt = new Shape(), skin = new Shape(), legs = new Shape(), stand = pose === 'up', hip = stand ? 0.66 : 0.34, top = hip + 0.5, z = stand ? 0.1 : 0.02;
  const box = (y: number, w: number, d: number): V[] => [[-w, y, z - d], [w, y, z - d], [w, y, z + d], [-w, y, z + d]];
  shirt.solid([...box(hip, 0.14, 0.09), ...box(top, 0.2, 0.1)], true);
  skin.ball([0, top + 0.14, z], 0.13);
  for (const s of [-1, 1]) {
    const shoulder: V = [s * 0.2, top - 0.05, z];
    const [elbow, hand]: [V, V] = pose === 'sit' ? [[s * 0.24, hip + 0.22, z + 0.07], [s * 0.1, hip + 0.1, z + 0.28]]
      : pose === 'clap' ? [[s * 0.25, hip + 0.24, z + 0.14], [s * 0.04, hip + 0.38, z + 0.3]]
      : pose === 'up' ? [[s * 0.33, top + 0.14, z], [s * 0.3, top + 0.42, z + 0.04]]
      : [[s * 0.36, top - 0.01, z + 0.04], [s * 0.13, top + 0.19, z + 0.02]];
    shirt.limb(shoulder, elbow, 0.065); skin.limb(elbow, hand, 0.05);
    if (stand) legs.limb([s * 0.09, hip, z], [s * 0.11, 0.02, z], 0.085);
    else { legs.limb([s * 0.09, hip + 0.02, z], [s * 0.11, hip + 0.02, z + 0.34], 0.085); legs.limb([s * 0.11, hip + 0.02, z + 0.34], [s * 0.11, 0.02, z + 0.36], 0.07); }
  }
  return { shirt, skin, legs };
}

/** Seats as flat thin instances, spectators as 3D thin instances. Seat positions are data: models/crowd.json.
 *  Spectators are split by stand (so stands out of view are skipped) and by wave (so they do not all move together).
 *  Poses are switched, not animated: skeletal crowd clips would replace `person()`. */
export class Crowd {
  private groups: { wave: number; meshes: Record<Pose, Mesh[]> }[] = [];
  private mood = 0.2; private moodTarget = 0.2; private t = 0;

  constructor(scene: Scene, data: { seats: number[] }, tier: 'high' | 'low', colours: { you: string; them: string }) {
    // rows that sit in front of the pitch-side boards are dropped, so the boards can be read
    data = { seats: data.seats.filter((_, i) => { const k = i - (i % 3), x = Math.abs(data.seats[k]), z = Math.abs(data.seats[k + 2]); return !((z < 37.4 && x < 53) || (x < 58.4 && z < 31)); }) };
    const n = data.seats.length / 3, fill = tier === 'high' ? 0.88 : 0.55, WAVES = 3;
    let s = 987654321; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const one = new Vector3(1, 1, 1), mtx = new Matrix();

    const mat = (name: string, glow: number) => { const m = new StandardMaterial(name, scene); m.specularColor = Color3.Black(); m.emissiveColor = new Color3(glow, glow, glow); m.backFaceCulling = false; return m; };
    const seatMat = mat('crowdSeat', 0.2), bodyMat = mat('crowdPerson', 0.22);
    const seatMesh = MeshBuilder.CreatePlane('crowd_seats', { width: 0.5, height: 0.42 }, scene); seatMesh.material = seatMat; seatMesh.isPickable = false;
    const sm = new Float32Array(n * 16), sc = new Float32Array(n * 4);

    const cells = Array.from({ length: 4 * WAVES }, () => ({ m: [] as number[], shirt: [] as number[], skin: [] as number[], legs: [] as number[] }));
    for (let i = 0; i < n; i++) {
      const x = data.seats[i * 3], y = data.seats[i * 3 + 1], z = data.seats[i * 3 + 2];
      const yaw = Math.atan2(-x, -z), q = Quaternion.FromEulerAngles(0, yaw, 0);
      Matrix.ComposeToRef(one, q, new Vector3(x - Math.sin(yaw) * 0.14, y + 0.3, z - Math.cos(yaw) * 0.14), mtx); mtx.copyToArray(sm, i * 16);
      sc.set(rgb(SEATS[Math.floor(rnd() * SEATS.length)]), i * 4);
      if (rnd() >= fill) continue;
      const stand = Math.abs(x) / 52.5 > Math.abs(z) / 34 ? (x < 0 ? 0 : 1) : z < 0 ? 2 : 3, cell = cells[stand * WAVES + (i % WAVES)], size = 0.92 + rnd() * 0.18;
      Matrix.ComposeToRef(new Vector3(size, size, size), q, new Vector3(x, y, z), mtx);
      cell.m.push(...(mtx.m as unknown as number[])); cell.shirt.push(...rgb(shirtFor(x, rnd(), colours.you, colours.them))); cell.skin.push(...rgb(SKIN[Math.floor(rnd() * SKIN.length)])); cell.legs.push(...rgb(rnd() < 0.5 ? '#2B3140' : '#4A5266'));
    }
    seatMesh.thinInstanceSetBuffer('matrix', sm, 16, true); seatMesh.thinInstanceSetBuffer('color', sc, 4, true);
    seatMesh.thinInstanceRefreshBoundingInfo(true); seatMesh.alwaysSelectAsActiveMesh = true;

    const models = Object.fromEntries(POSES.map(p => [p, person(p)])) as Record<Pose, Record<Part, Shape>>;
    cells.forEach((cell, c) => {
      if (!cell.m.length) return;
      const meshes = Object.fromEntries(POSES.map(pose => [pose, PARTS.map(part => {
        const m = new Mesh(`crowd_${c}_${pose}_${part}`, scene), v = new VertexData(), shape = models[pose][part];
        v.positions = shape.pos; v.normals = shape.nrm; v.indices = shape.idx; v.applyToMesh(m); m.material = bodyMat; m.isPickable = false;
        m.thinInstanceSetBuffer('matrix', new Float32Array(cell.m), 16, true); m.thinInstanceSetBuffer('color', new Float32Array(cell[part]), 4, true);
        m.thinInstanceRefreshBoundingInfo(true); m.setEnabled(pose === 'sit'); return m;
      })])) as Record<Pose, Mesh[]>;
      this.groups.push({ wave: c % WAVES, meshes });
    });
  }

  /** 0 = hushed, 0.2 = idle murmur, 1 = on their feet. */
  setMood(v: number): void { this.moodTarget = Math.max(0, Math.min(1, v)); }
  /** Seated by default; as the mood rises the waves start clapping, then stand one after another. A flat mood puts hands on heads. */
  update(dt: number): void {
    this.t += dt; this.mood += (this.moodTarget - this.mood) * Math.min(1, dt * 3);
    this.groups.forEach(({ wave, meshes }) => {
      const up = this.mood > 0.7 + wave * 0.09, beat = Math.sin(this.t * (4 + 5 * this.mood) + wave * 2.1);
      const pose: Pose = up ? 'up' : this.moodTarget < 0.15 && wave === 0 ? 'head' : this.mood > 0.4 + wave * 0.1 && beat > 0 ? 'clap' : 'sit';
      for (const p of POSES) for (const m of meshes[p]) { m.setEnabled(p === pose); m.position.y = up ? 0.14 * Math.abs(beat) : 0.012 * Math.abs(beat); }
    });
  }
}
