// Usage: node scripts/crowd-points.mjs <stadium.glb> <out.json>
// Finds the flat terrace treads and lays out one seat per ~0.62 m on them. Output is plain data.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import fs from 'node:fs';
const [inFile, outFile] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(inFile);
const node = doc.getRoot().listNodes().find(n => /supported terraced decks/.test(n.getName()));
const prim = node.getMesh().listPrimitives()[0], P = prim.getAttribute('POSITION'), I = prim.getIndices();
const v = i => P.getElement(i, []).slice(0, 3);
let seed = 12345; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const byLevel = new Map(), STEP = 0.2, MIN = 0.62;
for (let t = 0; t < I.getCount(); t += 3) {
  const a = v(I.getScalar(t)), b = v(I.getScalar(t + 1)), c = v(I.getScalar(t + 2));
  const u = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], w = [c[0]-a[0], c[1]-a[1], c[2]-a[2]];
  const n = [u[1]*w[2]-u[2]*w[1], u[2]*w[0]-u[0]*w[2], u[0]*w[1]-u[1]*w[0]]; if (n[1] / Math.hypot(...n) < 0.95) continue;
  const y = +((a[1] + b[1] + c[1]) / 3).toFixed(2), pts = byLevel.get(y) ?? []; byLevel.set(y, pts);
  const minx = Math.min(a[0], b[0], c[0]), maxx = Math.max(a[0], b[0], c[0]), minz = Math.min(a[2], b[2], c[2]), maxz = Math.max(a[2], b[2], c[2]);
  const sgn = (p, q, r) => (p[0] - r[0]) * (q[2] - r[2]) - (q[0] - r[0]) * (p[2] - r[2]);
  for (let x = minx; x <= maxx; x += STEP) for (let z = minz; z <= maxz; z += STEP) {
    const p = [x, 0, z], d1 = sgn(p, a, b), d2 = sgn(p, b, c), d3 = sgn(p, c, a);
    if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) pts.push([x, y, z]);
  }
}
const seats = [], hash = new Map(), key = (x, z, y) => `${Math.round(x / MIN)}|${Math.round(z / MIN)}|${y}`;
for (const [y, pts] of [...byLevel.entries()].sort((a, b) => a[0] - b[0])) {
  pts.sort(() => rnd() - 0.5); let kept = 0; const grid = new Map();
  for (const [x, , z] of pts) {
    const gx = Math.floor(x / MIN), gz = Math.floor(z / MIN); let ok = true;
    for (let i = -1; i <= 1 && ok; i++) for (let j = -1; j <= 1 && ok; j++) for (const q of grid.get(`${gx + i}|${gz + j}`) ?? []) if (Math.hypot(q[0] - x, q[1] - z) < MIN) { ok = false; break; }
    if (!ok) continue; const k = `${gx}|${gz}`; grid.set(k, [...(grid.get(k) ?? []), [x, z]]); seats.push(+x.toFixed(2), y, +z.toFixed(2)); kept++;
  }
  console.log('level y', y, 'candidates', pts.length, 'seats', kept);
}
void hash; void key;
fs.writeFileSync(outFile, JSON.stringify({ count: seats.length / 3, seats }));
console.log('total seats', seats.length / 3);
