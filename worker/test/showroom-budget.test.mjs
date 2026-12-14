import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import * as THREE from '../../vendor/three.module.min.js';
import {createShowroomQuality} from '../../showroom-performance.mjs';

function sampleFor(quality,ms,seconds){let latest=null;for(let t=0;t<seconds*1000;t+=ms)latest=quality.sample(ms)||latest;return latest;}
test('showroom quality responds to sustained slow frames and recovers with hysteresis',()=>{
 const quality=createShowroomQuality();
 assert.equal(sampleFor(quality,16,1),null);
 assert.equal(sampleFor(quality,40,3).tier,0);
 assert.equal(quality.settings.reflectionSize,256);
 assert.equal(sampleFor(quality,16,3),null,'quality cannot oscillate immediately');
 sampleFor(quality,16,30);assert.equal(quality.settings.tier,2);
 assert.equal(quality.settings.reflectionSize,1024);
 sampleFor(quality,40,45);assert.equal(quality.settings.tier,0);
 for(const ms of [0,-1,1000])assert.equal(quality.sample(ms),null);
});
test('healthy 50fps stays stable rather than unnecessarily lowering quality',()=>{
 const quality=createShowroomQuality();assert.equal(sampleFor(quality,20,60),null);assert.equal(quality.settings.tier,1);
});
function budget(){const source=readFileSync(new URL('../../showroom-exhibit-lod.js',import.meta.url),'utf8');const context=vm.createContext({THREE});vm.runInContext(source.slice(source.indexOf('export function createExhibitBudget')).replace('export ',''),context);return context.createExhibitBudget();}
test('distant clear proxies and reflection overrides restore exact original materials',()=>{
 const manager=budget(),group=new THREE.Group(),glass=new THREE.MeshPhysicalMaterial({transmission:1}),art=new THREE.MeshBasicMaterial();
 const mesh=new THREE.Mesh(new THREE.BoxGeometry(),[glass,art]);group.add(mesh);manager.register(group);manager.register(group);
 const camera=new THREE.PerspectiveCamera();camera.position.z=20;manager.update(camera,1,async()=>{});
 const cheap=mesh.material;assert.notEqual(cheap[0],glass);assert.equal(cheap[1],art);
 camera.position.z=1;manager.update(camera,1,async()=>{});assert.equal(mesh.material[0],glass);
 const restore=manager.reflection();assert.equal(mesh.material,cheap);restore();assert.equal(mesh.material[0],glass);
 let disposed=0;cheap[0].addEventListener('dispose',()=>disposed++);manager.unregister(group);assert.equal(disposed,1);manager.update(camera,0,async()=>{});assert.equal(mesh.material[0],glass);
});
test('showroom optimized geometry stays within near and far budgets',()=>{
 const stats=JSON.parse(readFileSync(new URL('../../assets/models/showroom-optimized/metrics.json',import.meta.url)));
 const limits={'gremlin-near.glb':60000,'gremlin-far.glb':10000,'frame-near.glb':140000,'frame-far.glb':23000};
 for(const stat of stats){assert.ok(stat.triangles<=limits[stat.file]);assert.ok(stat.bytes<500000);const buffer=readFileSync(new URL('../../assets/models/showroom-optimized/'+stat.file,import.meta.url));assert.equal(buffer.toString('utf8',0,4),'glTF');assert.equal(buffer.length,stat.bytes);}
});
test('near detail stays hidden until prepared and distance hysteresis prevents flicker',async()=>{
 const source=readFileSync(new URL('../../showroom-exhibit-lod.js',import.meta.url),'utf8');let loads=0;
 const context=vm.createContext({THREE,URL,performance:{now:()=>1000},setTimeout:fn=>fn(),console,loader:{loadAsync:async()=>{loads++;return {scene:new THREE.Group()};}}});
 vm.runInContext(source.slice(source.indexOf('let upgrades='),source.indexOf('// Keep clear')).replace('export ','').replaceAll('import.meta.url',"'http://localhost/showroom-exhibit-lod.js'"),context);
 const root=await context.createExhibitLOD('frame'),lod=root.userData.exhibitLOD,far=root.children[0];
 let prepared;const pending=new Promise(resolve=>prepared=resolve);lod.update(1,1,()=>pending);
 await new Promise(resolve=>setImmediate(resolve));const near=root.children[1];assert.equal(loads,2);assert.equal(far.visible,true);assert.equal(near.visible,false);
 prepared();await new Promise(resolve=>setImmediate(resolve));lod.update(1,1,()=>{});assert.equal(near.visible,true);assert.equal(far.visible,false);
 lod.update(4.7,1,()=>{});assert.equal(near.visible,true,'retain detail through threshold margin');
 const restore=lod.reflection();assert.equal(near.visible,false);assert.equal(far.visible,true);restore();assert.equal(near.visible,true);assert.equal(far.visible,false);
 lod.update(5.1,1,()=>{});assert.equal(near.visible,false);lod.update(4.7,1,()=>{});assert.equal(near.visible,false);lod.update(4.4,1,()=>{});assert.equal(near.visible,true);assert.equal(loads,2,'reuse loaded geometry');
});
test('reflection throttling never reuses a stale moving camera projection',()=>{
 const source=readFileSync(new URL('../../showroom.js',import.meta.url),'utf8');
 const start=source.indexOf('    const viewCamera=args[2] || camera;'),end=source.indexOf('    reflectedView.copy(viewCamera.matrixWorld)',start);
 const camera=new THREE.PerspectiveCamera(60,1,.05,500);camera.updateMatrixWorld();
 const context=vm.createContext({camera,active:null,reflectedView:camera.matrixWorld.clone(),reflectedProjection:camera.projectionMatrix.clone(),reflectionReady:true,reflectionAt:100,performance:{now:()=>110},qualitySettings:{reflectionInterval:100},busy:false,sceneDirty:true});
 vm.runInContext('function shouldRender(...args){'+source.slice(start,end)+'return true;}',context);
 assert.equal(context.shouldRender(),undefined,'unchanged view can reuse the reflection');
 context.active={tradeCase:true,viewing:true};context.busy=true;
 assert.equal(context.shouldRender(),undefined,'lifting a card leaves the reflected floor unchanged');
 camera.position.x=.001;camera.updateMatrixWorld();assert.equal(context.shouldRender(),true,'translation updates even inside the throttle interval');
 camera.position.x=0;camera.rotation.y=.001;camera.updateMatrixWorld();assert.equal(context.shouldRender(),true,'rotation updates immediately');
 camera.rotation.y=0;camera.updateMatrixWorld();camera.fov=61;camera.updateProjectionMatrix();assert.equal(context.shouldRender(),true,'projection change updates immediately');
});

test('exhibit LOD controllers are registered once and do not traverse on recurring updates or reflections',()=>{
 const manager=budget(),group=new THREE.Group(),child=new THREE.Group();group.add(child);
 let updates=0,reflections=0,restores=0;
 child.userData.exhibitLOD={update(){updates++;},reflection(){reflections++;return ()=>restores++;}};
 manager.register(group);group.traverse=()=>{throw new Error('recurring tree traversal');};
 const camera=new THREE.PerspectiveCamera();
 for(let i=0;i<3;i++){manager.update(camera,1,async()=>{});const restore=manager.reflection();restore();}
 assert.equal(updates,3);assert.equal(reflections,3);assert.equal(restores,3);
 manager.unregister(group);manager.update(camera,1,async()=>{});manager.reflection()();assert.equal(updates,3);
});
