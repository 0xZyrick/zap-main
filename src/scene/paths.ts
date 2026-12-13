import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import { laneSamples, type V2 } from '../director/curve';
import { stagePoint, IDENTITY, type StageTransform } from '../director/match-director';
import { ICON_SVG } from '../hud/icons';

/** Path decals use the card-diagram look: one flat team colour, no outline. Colours come from the club, not from the read. */
export const PATH_BLUE = '#1E6BFF', PAPER = '#FFFFFF', NAVY = '#0B1428', LIME = '#A3F522';
/** Chalk-board arrows: a tiny white dashed line with a small head, like a coach's tactics diagram. */
const BODY = 0.24, HEAD = 1.1, HEAD_LEN = 1.3, PERIOD = 1.3;

/** White dashes on a transparent strip. Attack runs are long dashes, defensive moves are short dots. */
function chalkTex(scene: Scene, defend: boolean): DynamicTexture {
  const t = new DynamicTexture(`chalk_${defend}`, { width: 128, height: 16 }, scene, true), c = t.getContext() as unknown as CanvasRenderingContext2D;
  t.hasAlpha = true; c.clearRect(0, 0, 128, 16); c.fillStyle = PAPER; c.fillRect(0, 0, defend ? 34 : 74, 16);
  t.wrapU = 1; t.update(); return t;
}

class Ribbon {
  mesh: Mesh; private samples: V2[]; private len: number[] = []; private pos: Float32Array;
  private tf: StageTransform = IDENTITY;
  constructor(scene: Scene, name: string, pts: V2[], private y: number, private grow: number, mat: StandardMaterial, private bar = false) {
    this.samples = laneSamples(pts, 48);
    let acc = 0; this.len = this.samples.map((p, i) => (i ? (acc += Math.hypot(p[0] - this.samples[i - 1][0], p[1] - this.samples[i - 1][1])) : 0));
    const n = this.samples.length, uv: number[] = [], idx: number[] = [];
    for (let i = 0; i < n; i++) { uv.push(this.len[i] / PERIOD, 0, this.len[i] / PERIOD, 1); if (i < n - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
    const e = n * 2; // arrow head: base (2 verts, wide) + tip
    uv.push((acc) / PERIOD, 0, acc / PERIOD, 1, (acc + HEAD_LEN) / PERIOD, 0.5); idx.push(e, e + 1, e + 2);
    this.pos = new Float32Array((n * 2 + 3) * 3);
    this.mesh = new Mesh(name, scene); const vd = new VertexData(); vd.positions = this.pos; vd.indices = idx; vd.uvs = uv;
    vd.normals = new Array(this.pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)); vd.applyToMesh(this.mesh, true);
    this.mesh.material = mat; this.mesh.isPickable = false; this.mesh.alwaysSelectAsActiveMesh = true; this.setWidth(1);
  }
  /** Stage the ribbon onto the pitch: re-projects every vertex through the current transform. */
  setOrigin(tf: StageTransform): void { this.tf = tf; this.setWidth(1); }
  private at(p: V2): V2 { return stagePoint(p, this.tf); }
  setWidth(f: number): void {
    const n = this.samples.length, p = this.pos, w = (BODY + this.grow) * f;
    const put = (k: number, x: number, z: number) => { p[k * 3] = x; p[k * 3 + 1] = this.y; p[k * 3 + 2] = z; };
    for (let i = 0; i < n; i++) {
      const s = this.at(this.samples[i]), a = this.at(this.samples[Math.max(0, i - 1)]), b = this.at(this.samples[Math.min(n - 1, i + 1)]);
      let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const half = (w * (1 - 0.35 * (i / (n - 1)))) / 2; // tapers toward the head
      put(i * 2, s[0] - dz * half, s[1] + dx * half); put(i * 2 + 1, s[0] + dz * half, s[1] - dx * half);
    }
    const e = n * 2, end = this.at(this.samples[n - 1]), hh = ((HEAD + this.grow) * f) / 2, tan = this.headTan();
    if (this.bar) { // bar end: a blunt T instead of an arrowhead
      const bw = hh * 1.25; put(e, end[0] - tan[1] * bw, end[1] + tan[0] * bw); put(e + 1, end[0] + tan[1] * bw, end[1] - tan[0] * bw);
      put(e + 2, end[0] + tan[0] * 1.1 * f, end[1] + tan[1] * 1.1 * f); this.mesh.updateVerticesData(VertexBuffer.PositionKind, p); return;
    }
    put(e, end[0] - tan[1] * hh, end[1] + tan[0] * hh); put(e + 1, end[0] + tan[1] * hh, end[1] - tan[0] * hh);
    put(e + 2, end[0] + tan[0] * HEAD_LEN * f, end[1] + tan[1] * HEAD_LEN * f);
    this.mesh.updateVerticesData(VertexBuffer.PositionKind, p);
  }
  /** Arrow direction from the last two staged samples, so a mirrored/offset lane still points the right way. */
  private headTan(): V2 {
    const a = this.at(this.samples[this.samples.length - 2]), b = this.at(this.samples[this.samples.length - 1]), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  }
}

/** Solid, flat, tapered arrows on the grass with chevrons that move along the path. The preview is the ball's own lane. */
/** Read badge standing just past the end of its path: round navy badge with the read's icon, and its name on a lime tab. Icon and word, no numbers. */
function marker(scene: Scene, id: string, at: V2) {
  const t = new DynamicTexture(`mk_${id}`, { width: 192, height: 232 }, scene, true), c = t.getContext() as unknown as CanvasRenderingContext2D;
  const draw = (read: string) => {
    c.clearRect(0, 0, 192, 232); c.fillStyle = NAVY; c.beginPath(); c.arc(96, 84, 66, 0, 7); c.fill(); c.lineWidth = 6; c.strokeStyle = PAPER; c.stroke();
    c.lineWidth = 3; c.strokeStyle = LIME; c.setLineDash([5, 9]); c.beginPath(); c.arc(96, 84, 78, 0, 7); c.stroke(); c.setLineDash([]);
    c.save(); c.translate(96 - 40, 84 - 40); c.scale(80 / 24, 80 / 24); c.strokeStyle = PAPER; c.fillStyle = 'none'; c.lineWidth = 2.6; c.lineCap = 'round'; c.lineJoin = 'round';
    for (const m of (ICON_SVG[read] ?? '').matchAll(/<(path|circle)\s+([^>]*)\/>/g)) { const a = m[2], d = /d="([^"]+)"/.exec(a)?.[1]; if (m[1] === 'path' && d) c.stroke(new Path2D(d)); else { const num = (k: string) => Number(new RegExp(`${k}="([^"]+)"`).exec(a)?.[1] ?? 0); c.beginPath(); c.arc(num('cx'), num('cy'), num('r'), 0, 7); c.stroke(); } }
    c.restore();
    const label = read.toUpperCase(); c.fillStyle = LIME; c.beginPath(); c.moveTo(22, 168); c.lineTo(182, 168); c.lineTo(170, 220); c.lineTo(10, 220); c.closePath(); c.fill();
    c.fillStyle = NAVY; c.textAlign = 'center'; c.textBaseline = 'middle'; let fs = 48; c.font = `italic 800 ${fs}px "Barlow Condensed", Impact, sans-serif`; while (c.measureText(label).width > 140 && fs > 24) { fs -= 2; c.font = `italic 800 ${fs}px "Barlow Condensed", Impact, sans-serif`; } c.fillText(label, 96, 196); t.update();
  };
  t.hasAlpha = true;
  const m = MeshBuilder.CreatePlane(`mk_${id}`, { width: 1.5, height: 1.8 }, scene), mm = new StandardMaterial(`mkm_${id}`, scene);
  mm.disableLighting = true; mm.emissiveTexture = t; mm.opacityTexture = t; mm.backFaceCulling = false;
  m.material = mm; m.position.set(at[0], 3.1, at[1]); m.billboardMode = Mesh.BILLBOARDMODE_ALL; m.renderingGroupId = 1; m.isPickable = false; m.setEnabled(false);
  let shown = '';
  /** Stand at the arrow's end; if that is past the screen edge (narrow phones), nudge sideways until it is in view. */
  const place = (lane: V2[], prefer: number, anchor?: Vector3 | null) => {
    const cam = scene.activeCamera; if (!cam || !m.isEnabled()) return;
    const eng = scene.getEngine(), w = eng.getRenderWidth(), h = eng.getRenderHeight(), vp = cam.viewport.toGlobal(w, h), right = cam.getDirection(Vector3.Right());
    const p = lane[Math.round((lane.length - 1) * prefer)]; m.position.set(p[0], 3.1, p[1]);
    if (anchor) m.position.copyFrom(anchor);
    for (let i = 0; i < 80; i++) {
      const v = Vector3.Project(m.position, Matrix.Identity(), cam.getViewMatrix().multiply(cam.getProjectionMatrix()), vp), side = v.x > w * 0.92 ? -1 : v.x < w * 0.08 ? 1 : 0;
      if (!side) return; m.position.addInPlace(right.scale(side * 0.25));
    }
  };
  return { place, show(read: string) { m.setEnabled(read !== ''); if (read && read !== shown) { shown = read; draw(read); } } };
}

export function buildPaths(scene: Scene, lanes: Record<string, { points: number[][] }>, color: string = PATH_BLUE, opts: { defend?: boolean; order?: string[]; anchorOf?: (read: string) => Vector3 | null } = {}) {
  const reads = Object.keys(lanes), items = new Map<string, { fill: Ribbon; mk: ReturnType<typeof marker>; lane: V2[]; staged?: V2[]; at: number; fm: StandardMaterial; tex: DynamicTexture; width: number; alpha: number }>();
  for (const r of reads) {
    const pts = lanes[r].points as V2[], tex = chalkTex(scene, !!opts.defend);
    const fm = new StandardMaterial(`path_${r}`, scene); fm.disableLighting = true; fm.emissiveTexture = tex; fm.diffuseTexture = tex; fm.backFaceCulling = false; fm.specularColor = Color3.Black(); fm.zOffset = -2; fm.opacityTexture = tex;
    const along = laneSamples(pts, 48), at = opts.defend ? 0.4 : 0.84, end = along[Math.round((along.length - 1) * at)];
    items.set(r, { lane: along, at, fill: new Ribbon(scene, `pathfill_${r}`, pts, 0.14, 0, fm, !!opts.defend), mk: marker(scene, `${r}_${!!opts.defend}_${pts[0][0]}`, end), fm, tex, width: 1, alpha: 1 });
  }
  let vis = false, chosen: string | null = null, hovered: string | null = null, allowed: string[] | null = null, tf: StageTransform = IDENTITY;
  void color; void opts.order;
  const apply = () => items.forEach((it, r) => { const on = vis && (!allowed || allowed.includes(r)), isC = chosen === r, isH = hovered === r, a = !on ? 0 : chosen && !isC ? 0.0 : 1; it.alpha = a; it.fill.mesh.setEnabled(a > 0.01);
    it.mk.show(a > 0.01 && (!chosen || isC) ? r : ''); const w = isC ? 1.7 : isH ? 1.35 : chosen ? 0.6 : 1; if (w !== it.width) { it.width = w; it.fill.setWidth(w); } });
  const stage = (t: StageTransform) => { tf = t; items.forEach((it, r) => { it.fill.setOrigin(tf); it.staged = it.lane.map(p => stagePoint(p, tf)); it.mk.place(it.staged, it.at, opts.anchorOf?.(r)); }); };
  return {
    show(v: boolean, only?: string[]) { vis = v; chosen = null; hovered = null; allowed = only ?? null; apply(); },
    choose(r: string | null) { chosen = r; apply(); },
    hover(r: string | null) { hovered = r; apply(); },
    setTransform(t: StageTransform) { stage(t); apply(); },
    update(dt: number) { items.forEach((it, r) => { it.tex.uOffset -= dt * 0.9; it.mk.place(it.staged ?? it.lane.map(p => stagePoint(p, tf)), it.at, opts.anchorOf?.(r)); }); },
  };
}
