import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(process.argv[2]);
const root = doc.getRoot();
const rows = [];
for (const node of root.listNodes()) {
  const m = node.getMesh(); if (!m) continue;
  let tris = 0, mats = new Set();
  for (const p of m.listPrimitives()) { const i = p.getIndices(); tris += (i ? i.getCount() : p.getAttribute('POSITION').getCount()) / 3; mats.add(p.getMaterial()?.getName()); }
  rows.push({ name: node.getName(), tris, mats: [...mats].join('|'), t: node.getWorldTranslation().map(v=>+v.toFixed(1)).join(',') });
}
rows.sort((a,b)=>b.tris-a.tris);
console.log('meshes', rows.length, 'tris', rows.reduce((a,r)=>a+r.tris,0));
for (const r of rows.slice(0, 45)) console.log(r.tris, r.name, '|', r.mats);
console.log('materials', root.listMaterials().map(m=>m.getName()+':'+(m.getBaseColorTexture()?'tex':'')+(m.getEmissiveFactor().some(v=>v>0)?'emis':'')).join(' ; '));
