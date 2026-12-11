// Build pipeline for the kitted player. Input: the FBX pack converted with FBX2glTF (see scripts/build-player.sh).
// Output: public/models/remy.glb  = one skeleton, two LOD body meshes + hair, 24 in-place clips (with their travel stored as extras).
// Kit design: no textures from the pack. Every triangle gets ONE palette cell (skin, hair, jersey, shorts, socks, boots, trim, eyes) so a player is one
// mesh + one tiny 128x128 atlas texture (palette strip + back-number panel).
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { prune } from '@gltf-transform/functions';
import fs from 'node:fs';
await MeshoptSimplifier.ready;
const [,, BASE, CLIPDIR, OUT] = process.argv;
const SCALE = 0.485; // Remy is 3.78 units tall in the converted file
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(BASE), root = doc.getRoot(), buf = root.listBuffers()[0];

// ---- palette cells (index = cell in the 16 x 1 strip)
const CELL = { skin: 0, hair: 1, jersey: 2, shorts: 3, socks: 4, boots: 5, trim: 6, eyeW: 7, eyeD: 8, sole: 9 };
const ATLAS = 128, CELLPX = 8, NUM = { x: 32, y: 24, w: 64, h: 96 };
const cellUV = c => [(c * CELLPX + CELLPX / 2) / ATLAS, (CELLPX / 2) / ATLAS];

// ---- skeleton: master skin = the one with all the bones
const skins = root.listSkins().sort((a, b) => b.listJoints().length - a.listJoints().length), master = skins[0], joints = master.listJoints();
const jIndex = new Map(joints.map((n, i) => [n, i])), jName = joints.map(n => n.getName().replace('mixamorig:', ''));
const ibm = master.getInverseBindMatrices().getArray(), P = joints.map((_, i) => { const m = ibm.subarray(i * 16, i * 16 + 16), inv = invert(m); return [inv[12], inv[13], inv[14]]; });
function invert(m) { const o = new Float64Array(16), [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  let d = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06; d = 1 / d;
  o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * d; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * d; o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * d; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * d;
  o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * d; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * d; o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * d; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * d;
  o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * d; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * d; o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * d; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * d;
  o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * d; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * d; o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * d; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * d; return o; }
const J = n => jName.indexOf(n), childOf = { Arm: 'ForeArm', ForeArm: 'Hand', UpLeg: 'Leg', Leg: 'Foot' };
const side = n => (n.startsWith('Left') ? 'Left' : n.startsWith('Right') ? 'Right' : ''), base = n => n.replace(/^(Left|Right)/, '');
const along = (c, name) => { const j = J(name), ch = J(side(name) + childOf[base(name)]); if (j < 0 || ch < 0) return 0; const a = P[j], b = P[ch], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; return (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]); };

// ---- read every skinned mesh in master joint space
const parts = {};
for (const node of root.listNodes()) { const mesh = node.getMesh(), skin = node.getSkin(); if (!mesh || !skin) continue;
  const map = skin.listJoints().map(j => jIndex.get(j)), prim = mesh.listPrimitives()[0];
  const pos = prim.getAttribute('POSITION').getArray(), nrm = prim.getAttribute('NORMAL').getArray(), jn = prim.getAttribute('JOINTS_0').getArray(), wt = prim.getAttribute('WEIGHTS_0').getArray(), idx = prim.getIndices().getArray();
  const wn = prim.getAttribute('WEIGHTS_0').getComponentType() !== 5126, w = new Float32Array(wt.length); for (let i = 0; i < wt.length; i++) w[i] = wn ? wt[i] / (wt instanceof Uint8Array ? 255 : 65535) : wt[i];
  const j2 = new Uint16Array(jn.length); for (let i = 0; i < jn.length; i++) j2[i] = map[jn[i]] ?? 0;
  parts[mesh.getName()] = { pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), j: j2, w, idx: Uint32Array.from(idx) }; }
console.log('parts', Object.entries(parts).map(([k, v]) => `${k}:${v.idx.length / 3}`).join(' '));

// ---- helpers
const tri = (p, t) => { const a = p.idx[t * 3], b = p.idx[t * 3 + 1], c = p.idx[t * 3 + 2], V = i => [p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]], N = i => [p.nrm[i * 3], p.nrm[i * 3 + 1], p.nrm[i * 3 + 2]];
  const va = V(a), vb = V(b), vc = V(c), na = N(a), nb = N(b), nc = N(c), cen = [0, 1, 2].map(k => (va[k] + vb[k] + vc[k]) / 3), nm = [0, 1, 2].map(k => (na[k] + nb[k] + nc[k]) / 3), wj = new Map();
  for (const v of [a, b, c]) for (let k = 0; k < 4; k++) { const w = p.w[v * 4 + k]; if (w > 0) wj.set(p.j[v * 4 + k], (wj.get(p.j[v * 4 + k]) ?? 0) + w); }
  let dom = 0, best = -1; for (const [j, w] of wj) if (w > best) { best = w; dom = j; }
  return { a, b, c, cen, nm, dom: jName[dom] }; };
function canonical(p) { const m = new Map(), c = new Uint32Array(p.pos.length / 3); for (let i = 0; i < c.length; i++) { const k = `${Math.round(p.pos[i * 3] * 2000)},${Math.round(p.pos[i * 3 + 1] * 2000)},${Math.round(p.pos[i * 3 + 2] * 2000)}`; if (!m.has(k)) m.set(k, i); c[i] = m.get(k); } return c; }
function simplify(p, ratio, err = 0.04, sloppy = false) { if (ratio >= 1) return p; const cn = canonical(p); p = { ...p, idx: p.idx.map(i => cn[i]) }; const target = Math.max(60, Math.floor(p.idx.length * ratio / 3) * 3), [out] = (ratio < 0.12 || sloppy) ? MeshoptSimplifier.simplifySloppy(p.idx, p.pos, 3, null, target, err) : MeshoptSimplifier.simplify(p.idx, p.pos, 3, target, err, ['LockBorder']); return { ...p, idx: out }; }
const body = parts.Body, bbox = p => { const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < p.pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p.pos[i + k]); mx[k] = Math.max(mx[k], p.pos[i + k]); } return { mn, mx }; };

// ---- region rules (one palette cell per triangle)
function regionBody(t) { const n = base(t.dom);
  if (['Head', 'HeadTop_End', 'Neck', 'Eye'].includes(n) || /Hand/.test(n)) return CELL.skin;
  if (n === 'Hips') return CELL.shorts; if (/^Spine/.test(n) || n === 'Shoulder') return CELL.jersey;
  if (n === 'Arm') { const a = along(t.cen, t.dom); return a < 0.58 ? CELL.jersey : a < 0.70 ? CELL.trim : CELL.skin; }
  if (n === 'ForeArm') return CELL.skin;
  if (n === 'UpLeg') return t.cen[1] > hipsY - (hipsY - kneeY) * 0.82 ? CELL.shorts : CELL.skin;
  if (n === 'Leg') { const a = along(t.cen, t.dom); return a < 0.1 ? CELL.skin : a < 0.2 ? CELL.trim : CELL.socks; }
  if (n === 'Foot' || /Toe/.test(n)) return CELL.socks; return CELL.skin; }
const neckY = P[J('Neck')][1], hipsY = P[J('Hips')][1], kneeY = (P[J('LeftLeg')][1] + P[J('RightLeg')][1]) / 2;
const regionOf = {
  Body: regionBody, Hair: () => CELL.hair, Eyelashes: () => CELL.hair,
  Eyes: t => (t.nm[2] > 0.72 ? CELL.eyeD : CELL.eyeW),
  Tops: t => (['Neck', 'Head'].includes(base(t.dom)) || t.cen[1] > neckY + 0.06 ? CELL.trim : CELL.jersey),
  Bottoms: (t, ctx) => { const hem = hipsY - (hipsY - kneeY) * 0.82; if (t.cen[1] < hem) return t.cen[1] < kneeY - 0.15 ? CELL.socks : CELL.skin; return Math.abs(t.cen[0]) > ctx.sideX ? CELL.trim : CELL.shorts; },
  Shoes: (t, ctx) => (t.cen[1] < ctx.hemY + (ctx.soleY - ctx.hemY) * 0.55 ? CELL.sole : CELL.boots),
};

// ---- shorts: cut the knee-length bottoms to football length (delete triangles below mid-thigh; the body leg underneath shows skin)
function cutShorts(p) { const keep = []; for (let t = 0; t < p.idx.length / 3; t++) { const T = tri(p, t), n = base(T.dom); const low = n === 'UpLeg' ? along(T.cen, T.dom) > 0.58 : (n === 'Leg' || n === 'Foot'); if (!low) keep.push(p.idx[t * 3], p.idx[t * 3 + 1], p.idx[t * 3 + 2]); } return { ...p, idx: Uint32Array.from(keep) }; }

// ---- build one LOD: simplify, assign regions, unweld per region, back-number panel on the jersey
function buildLOD(name, ratio, errBase = 0.05) {
  const p0 = parts[name]; if (!p0) return null; const bb = bbox(p0), H = bb.mx[1] - bb.mn[1], ctx = { sideX: bb.mx[0] * 0.8, hemY: bb.mn[1], soleY: bb.mn[1] + H * 0.2, laceY: bb.mn[1] + H * 0.45 };
  // 1. region per VERTEX on the dense mesh, so borders (sleeve hem, shorts hem, sock top, sole) are accurate before any reduction
  const nV = p0.pos.length / 3, vr = new Uint8Array(nV), attrs = new Float32Array(nV * 10);
  for (let i = 0; i < nV; i++) { let dom = 0, best = -1; for (let k = 0; k < 4; k++) if (p0.w[i * 4 + k] > best) { best = p0.w[i * 4 + k]; dom = p0.j[i * 4 + k]; }
    vr[i] = regionOf[name]({ cen: [p0.pos[i * 3], p0.pos[i * 3 + 1], p0.pos[i * 3 + 2]], nm: [p0.nrm[i * 3], p0.nrm[i * 3 + 1], p0.nrm[i * 3 + 2]], dom: jName[dom] }, ctx); attrs[i * 10 + vr[i]] = 1; }
  // 2. reduce. Region ids ride along as attributes so the simplifier keeps region borders where it can
  const cn = canonical(p0), idx0 = p0.idx.map(i => cn[i]), target = Math.max(60, Math.floor(idx0.length * ratio / 3) * 3), sloppy = name === 'Hair' || name === 'Shoes' || ratio < 0.12;
  const [out] = sloppy ? MeshoptSimplifier.simplifySloppy(idx0, p0.pos, 3, null, target, 0.4) : MeshoptSimplifier.simplifyWithAttributes(idx0, p0.pos, 3, attrs, 10, new Array(10).fill(0.6), null, target, errBase * 2, ['LockBorder']);
  const p = { ...p0, idx: out };
  console.log('  LOD', name, ratio, 'in', p0.idx.length / 3, 'out', out.length / 3);
  const outPos = [], outNrm = [], outUV = [], outJ = [], outW = [], outIdx = [], cache = new Map(); let panel = null;
  if (name === 'Tops') { const W = bb.mx[0] - bb.mn[0], rw = W * 0.42, rh = rw * (NUM.h / NUM.w), top = bb.mx[1] - H * 0.2; panel = { cx: (bb.mx[0] + bb.mn[0]) / 2, rw, rh, top }; }
  for (let t = 0; t < p.idx.length / 3; t++) { const a = p.idx[t * 3], b = p.idx[t * 3 + 1], c = p.idx[t * 3 + 2], ra = vr[a], rb = vr[b], rc = vr[c];
    const cell = ra === rb || ra === rc ? ra : rb === rc ? rb : ra; let uvMode = 'cell';
    if (panel) { const nz = (p.nrm[a * 3 + 2] + p.nrm[b * 3 + 2] + p.nrm[c * 3 + 2]) / 3; if (nz < -0.45 && [a, b, c].every(i => Math.abs(p.pos[i * 3] - panel.cx) < panel.rw / 2 && p.pos[i * 3 + 1] < panel.top && p.pos[i * 3 + 1] > panel.top - panel.rh)) uvMode = 'panel'; }
    for (const vi of [a, b, c]) { const key = uvMode === 'panel' ? `p${vi}` : `${vi}:${cell}`; let o = cache.get(key);
      if (o === undefined) { o = outPos.length / 3; cache.set(key, o); outPos.push(p.pos[vi * 3], p.pos[vi * 3 + 1], p.pos[vi * 3 + 2]); outNrm.push(p.nrm[vi * 3], p.nrm[vi * 3 + 1], p.nrm[vi * 3 + 2]);
        for (let k = 0; k < 4; k++) { outJ.push(p.j[vi * 4 + k]); outW.push(p.w[vi * 4 + k]); }
        if (uvMode === 'panel') { const x = p.pos[vi * 3], y = p.pos[vi * 3 + 1]; outUV.push((NUM.x + ((panel.cx - x) / panel.rw + 0.5) * NUM.w) / ATLAS, (NUM.y + ((panel.top - y) / panel.rh) * NUM.h) / ATLAS); } else outUV.push(...cellUV(cell)); }
      outIdx.push(o); } }
  return { pos: outPos, nrm: outNrm, uv: outUV, j: outJ, w: outW, idx: outIdx, tris: outIdx.length / 3 };
}
const LODS = { lod0: { Body: 0.2, Tops: 0.26, Bottoms: 0.24, Shoes: 0.11, Eyes: 0.2, Hair: 0.16 }, lod1: { Body: 0.065, Tops: 0.08, Bottoms: 0.1, Shoes: 0.04 } };
function merge(list) { const o = { pos: [], nrm: [], uv: [], j: [], w: [], idx: [] }; let off = 0; for (const m of list) { if (!m) continue; o.pos.push(...m.pos); o.nrm.push(...m.nrm); o.uv.push(...m.uv); o.j.push(...m.j); o.w.push(...m.w); for (const i of m.idx) o.idx.push(i + off); off += m.pos.length / 3; } return o; }

// ---- write meshes into a clean copy of the skeleton
for (const n of root.listNodes()) { if (n.getMesh()) n.setMesh(null); n.setSkin(null); }
for (const m of root.listMeshes()) m.dispose(); for (const s of skins.slice(1)) s.dispose(); for (const m of root.listMaterials()) m.dispose(); for (const a of root.listAnimations()) a.dispose();
const mat = doc.createMaterial('kit').setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.85).setMetallicFactor(0);
const rootNode = root.listScenes()[0].listChildren()[0], tris = {};
function addMesh(name, m) { const acc = (arr, type, Ctor) => doc.createAccessor().setType(type).setArray(Ctor.from(arr)).setBuffer(buf);
  const prim = doc.createPrimitive().setAttribute('POSITION', acc(m.pos, 'VEC3', Float32Array)).setAttribute('NORMAL', acc(m.nrm, 'VEC3', Float32Array)).setAttribute('TEXCOORD_0', acc(m.uv, 'VEC2', Float32Array))
    .setAttribute('JOINTS_0', acc(m.j, 'VEC4', Uint16Array)).setAttribute('WEIGHTS_0', acc(m.w, 'VEC4', Float32Array)).setIndices(acc(m.idx, 'SCALAR', Uint32Array)).setMaterial(mat);
  const mesh = doc.createMesh(name).addPrimitive(prim), node = doc.createNode(name).setMesh(mesh).setSkin(master); root.listScenes()[0].addChild(node); tris[name] = m.idx.length / 3; }
for (const [lod, spec] of Object.entries(LODS)) { addMesh(`body_${lod}`, merge(['Body', 'Tops', 'Bottoms', 'Shoes', 'Eyes'].map(n => spec[n] ? buildLOD(n, spec[n], lod === 'lod1' ? 0.6 : 0.15) : null))); if (spec.Hair) addMesh(`hair_${lod}`, buildLOD('Hair', spec.Hair, 0.2)); }
console.log('tris', JSON.stringify(tris));

// ---- clips
const skip = n => /Hand(Thumb|Index|Middle|Ring|Pinky)\d/.test(n);
const byName = new Map(root.listNodes().map(n => [n.getName(), n]));
const NAMES = { Fast_Run: 'run', Jog_Forward: 'jog', Standard_Walk: 'walk', Strike_Foward_Jog: 'strike_jog', Left_Strafe: 'strafe_l', Right_Strafe: 'strafe_r', Running_Backward: 'back', Running_Turn_180: 'turn180', Offensive_Idle: 'idle', Soccer_Pass: 'pass', volley: 'volley', Soccer_Header: 'header', Kick_Up_Soccerball: 'kickup', Soccer_sliding_Tackle: 'slide', Soccer_Trip_falling: 'trip', brace: 'brace', Goalkeeper_Idle: 'gk_idle', Goalkeeper_Catch: 'gk_catch', Goalkeeper_left_Diving_Save: 'gk_dive_l', Goalkeeper_right_Diving_Save: 'gk_dive_r', Victory: 'victory', Fist_Pump: 'fist', Defeated: 'defeated', Sad_Idle: 'sad' };
const report = [];
for (const [file, name] of Object.entries(NAMES)) { const cd = await io.read(`${CLIPDIR}/${file}.glb`), src = cd.getRoot().listAnimations().find(a => a.listChannels().length);
  const anim = doc.createAnimation(name); let travel = null, dur = 0;
  for (const ch of src.listChannels()) { const tn = ch.getTargetNode()?.getName(), path = ch.getTargetPath(), target = byName.get(tn); if (!target || path === 'scale' || skip(tn)) continue;
    const s = ch.getSampler(), tIn = Float32Array.from(s.getInput().getArray()); let out = Float32Array.from(s.getOutput().getArray()); dur = Math.max(dur, tIn[tIn.length - 1]);
    if (tn === 'mixamorig:Hips' && path === 'translation') { const n = out.length / 3, dx = out[(n - 1) * 3] - out[0], dz = out[(n - 1) * 3 + 2] - out[2];
      if (Math.hypot(dx, dz) > 0.5) { travel = { dur: tIn[tIn.length - 1], samples: [] }; const x0 = out[0], z0 = out[2]; for (let i = 0; i < n; i++) { travel.samples.push([+tIn[i].toFixed(3), +((out[i * 3] - x0) * SCALE).toFixed(3), +((out[i * 3 + 2] - z0) * SCALE).toFixed(3)]); out[i * 3] = x0; out[i * 3 + 2] = z0; } } }
    const a = (arr, type) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf), sampler = doc.createAnimationSampler().setInput(a(tIn, 'SCALAR')).setOutput(a(out, path === 'rotation' ? 'VEC4' : 'VEC3')).setInterpolation('LINEAR');
    anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(target).setTargetPath(path).setSampler(sampler)); }
  if (travel) { const step = Math.max(1, Math.floor(travel.samples.length / 24)); travel.samples = travel.samples.filter((_, i) => i % step === 0 || i === travel.samples.length - 1); }
  anim.setExtras({ dur: +dur.toFixed(3), travel }); report.push(`${name} ${dur.toFixed(2)}s${travel ? ' travel ' + Math.hypot(travel.samples.at(-1)[1], travel.samples.at(-1)[2]).toFixed(2) + 'm' : ''}`); }
console.log(report.join(' | '));
rootNode.setExtras({ kit: { scale: SCALE, atlas: ATLAS, cell: CELLPX, cells: CELL, number: NUM } });
for (const t of root.listTextures()) t.dispose();
await doc.transform(prune({ keepAttributes: true }));
await io.write(OUT, doc); console.log('wrote', OUT, (fs.statSync(OUT).size / 1024).toFixed(0) + ' KB');
