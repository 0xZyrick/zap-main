// Usage: node scripts/build-ball.mjs <FBX2glTF output .glb> public/models/ball.glb
// Keeps the two panel sets of the ball model, drops its backdrop planes and missing textures, and scales it to 0.44 m.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, prune, flatten } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
await MeshoptSimplifier.ready;
const [,, IN, OUT] = process.argv, io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read(IN), root = doc.getRoot();
for (const n of root.listNodes()) if (n.getName().startsWith('Plane')) { n.getMesh()?.dispose(); n.dispose(); }
for (const m of root.listMaterials()) { m.setBaseColorTexture(null).setNormalTexture(null).setMetallicRoughnessTexture(null).setOcclusionTexture(null); if (m.getName() === 'blinn2') m.setName('pentagons'); else if (m.getName() === 'blinn1') m.setName('hexagons'); }
for (const t of root.listTextures()) t.dispose();
for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) for (const s of p.listSemantics()) if (s !== 'POSITION' && s !== 'NORMAL') p.setAttribute(s, null);
await doc.transform(flatten());
let radius = 0; for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) { const a = p.getAttribute('POSITION'); for (let i = 0; i < a.getCount(); i++) radius = Math.max(radius, Math.hypot(...a.getElement(i, []))); }
for (const n of root.listNodes()) if (n.getMesh()) { const k = 0.22 / radius; n.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([k, k, k]); }
await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.35, error: 0.002, lockBorder: true }), prune());
await io.write(OUT, doc);
console.log(root.listMeshes().flatMap(m => m.listPrimitives()).map(p => `${p.getMaterial().getName()} ${p.getIndices().getCount() / 3}`).join(', '));
