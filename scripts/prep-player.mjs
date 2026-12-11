import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, weld, simplify, quantize, getBounds } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
await MeshoptEncoder.ready; await MeshoptSimplifier.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(process.argv[2]);
const root = doc.getRoot();
let tris = 0; root.listMeshes().forEach(m => m.listPrimitives().forEach(p => tris += (p.getIndices()?.getCount() ?? 0) / 3));
const skin = root.listSkins()[0];
console.log('meshes', root.listMeshes().length, 'tris', tris, 'joints', skin?.listJoints().length, 'anims', root.listAnimations().map(a => a.getName() + ' ' + a.listChannels().length + 'ch'));
console.log('materials', root.listMaterials().map(m => m.getName()));
console.log('bounds', JSON.stringify(getBounds(root.listScenes()[0])));
console.log('scene children', root.listScenes()[0].listChildren().map(n => n.getName() + ' s' + n.getScale().map(v=>+v.toFixed(3))));
await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: Number(process.argv[4] ?? 0.15), error: 0.02 }), prune(), dedup(), quantize());
await io.write(process.argv[3], doc);

let t2=0; doc.getRoot().listMeshes().forEach(m => m.listPrimitives().forEach(p => t2 += (p.getIndices()?.getCount() ?? 0) / 3)); console.log('after tris', t2);
