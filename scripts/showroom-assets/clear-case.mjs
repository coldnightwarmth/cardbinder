// Run with the original clear_cards/cards/{number}.glb files as arguments.
// The full resolution sources remain in the individual viewer.
import * as THREE from '../../vendor/three.module.js';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {weld,simplify,prune,dedup,draco} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';
import draco3d from 'draco3dgltf';
import {basename} from 'node:path';
import {fileURLToPath} from 'node:url';

await MeshoptSimplifier.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder':await draco3d.createDecoderModule(),
  'draco3d.encoder':await draco3d.createEncoderModule(),
});
for(const path of process.argv.slice(2)){
  const doc=await io.read(path);
  const primitives=()=>doc.getRoot().listMeshes().flatMap(m=>m.listPrimitives());
  for(const p of primitives())p.setAttribute('NORMAL',null);
  await doc.transform(weld(),simplify({simplifier:MeshoptSimplifier,ratio:.06,error:.003}),dedup(),prune());
  for(const p of primitives()){
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(p.getAttribute('POSITION').getArray(),3));
    if(p.getIndices())geometry.setIndex(new THREE.BufferAttribute(p.getIndices().getArray(),1));
    geometry.computeVertexNormals();
    p.setAttribute('NORMAL',doc.createAccessor().setType('VEC3').setArray(geometry.getAttribute('normal').array));
    console.log(path,geometry.index.count/3,'triangles');
  }
  await doc.transform(draco({method:'edgebreaker',quantizePosition:16,quantizeNormal:12}));
  await io.write(fileURLToPath(new URL('../../assets/models/showroom-optimized/clear-'+basename(path),import.meta.url)),doc);
}
