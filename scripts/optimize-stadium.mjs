// Usage: node scripts/optimize-stadium.mjs <in.glb> <out-dir>
// Applies the Pass 0 section 18 plan. Prints real before/after numbers.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { prune, dedup, weld, simplify, flatten, join, getBounds, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier, MeshoptDecoder } from 'meshoptimizer';
import fs from 'node:fs';

const [inFile, outDir = 'public/models'] = process.argv.slice(2);
await MeshoptEncoder.ready; await MeshoptSimplifier.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

const REMOVE = [/handrails/i, /fin fence/i, /Roof luminaires/i, /Lighting \| ENTRANCES/i, /cantilever frames/i,
  /lower stair safety/i, /side gate/i, /Mown stripe/i, /^Pitch \|/i, /Turf surround/i, /lantern columns/i, /Swept column/i, /modern oak modules/i];
const tiers = { high: { ratio: 0.7, error: 0.02 }, low: { ratio: 0.2, error: 0.2 } };
const tris = (doc) => doc.getRoot().listMeshes().reduce((a, m) => a + m.listPrimitives().reduce((b, p) => b + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0);

for (const [tier, opt] of Object.entries(tiers)) {
  const doc = await io.read(inFile);
  const before = tris(doc);
  const scene = doc.getRoot().listScenes()[0];
  // 1. recentre (every node is offset 220 m on X)
  for (const n of scene.listChildren()) { const t = n.getTranslation(); n.setTranslation([t[0] - 220, t[1], t[2]]); }
  // 2. remove hidden / replaced geometry
  for (const n of doc.getRoot().listNodes()) if (REMOVE.some(r => r.test(n.getName()))) n.dispose();
  await doc.transform(prune());
  const afterCuts = tris(doc);
  // 3. bake transforms, simplify, merge by material
  await doc.transform(flatten(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: opt.ratio, error: opt.error }), join(), dedup(), prune());
  const final = tris(doc);
  // 4. meshopt compression
  await doc.transform(quantize());
  const out = `${outDir}/stadium_${tier}.glb`;
  await io.write(out, doc);
  const b = getBounds(doc.getRoot().listScenes()[0]);
  const draws = doc.getRoot().listMeshes().reduce((a, m) => a + m.listPrimitives().length, 0);
  console.log(`${tier}: ${before} -> ${afterCuts} (cuts) -> ${final} tris | draw calls ${draws} | ${(fs.statSync(out).size / 1e6).toFixed(2)} MB | bounds x ${b.min[0].toFixed(0)}..${b.max[0].toFixed(0)} y ${b.min[1].toFixed(1)}..${b.max[1].toFixed(1)} z ${b.min[2].toFixed(0)}..${b.max[2].toFixed(0)}`);
}
