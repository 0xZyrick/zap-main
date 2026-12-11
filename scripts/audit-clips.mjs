import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import fs from 'node:fs';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), dir = process.argv[2];
const rows = [];
const baseNames = new Set((await io.read(process.argv[3])).getRoot().listNodes().map(n => n.getName()));
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.glb')).sort()) {
  const doc = await io.read(`${dir}/${f}`), a = doc.getRoot().listAnimations().find(x => x.listChannels().length) ?? null;
  if (!a) { rows.push([f, 'no anim']); continue; }
  let dur = 0, hips = null, missing = 0; const bones = new Set();
  for (const ch of a.listChannels()) { const n = ch.getTargetNode()?.getName(); bones.add(n); if (!baseNames.has(n)) missing++; const s = ch.getSampler(); const t = s.getInput().getArray(); dur = Math.max(dur, t[t.length - 1]);
    if (n === 'mixamorig:Hips' && ch.getTargetPath() === 'translation') hips = s.getOutput().getArray(); }
  let travel = 0, dx = 0, dz = 0, ymin = 1e9, ymax = -1e9;
  if (hips) { const n = hips.length / 3; dx = hips[(n - 1) * 3] - hips[0]; dz = hips[(n - 1) * 3 + 2] - hips[2]; for (let i = 0; i < n; i++) { ymin = Math.min(ymin, hips[i * 3 + 1]); ymax = Math.max(ymax, hips[i * 3 + 1]); } travel = Math.hypot(dx, dz); }
  rows.push([f.replace('.glb', ''), dur.toFixed(2) + 's', 'bones ' + bones.size, 'missing ' + missing, 'hips travel ' + travel.toFixed(1) + ' (dx ' + dx.toFixed(1) + ' dz ' + dz.toFixed(1) + ')', 'hipsY ' + ymin.toFixed(1) + '..' + ymax.toFixed(1)]);
}
console.log(rows.map(r => r.join('  ')).join('\n'));
