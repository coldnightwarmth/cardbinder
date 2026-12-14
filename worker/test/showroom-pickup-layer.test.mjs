import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../vendor/three.module.min.js';
import { createShowroomPickupLayer, createPickupView } from '../../showroom-pickup-layer.mjs';
import { createSceneIndex } from '../../showroom-scene-index.mjs';

function setup() {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  scene.background = new THREE.Color('gray');
  scene.environment = new THREE.Texture();
  scene.fog = new THREE.Fog('gray', 14, 75);
  const lights = [new THREE.HemisphereLight(), new THREE.DirectionalLight()];
  scene.add(...lights, lights[1].target);
  lights[1].position.set(-3,9,4);
  const binder = new THREE.Group();
  binder.position.set(3,.838,-5); binder.rotation.set(-Math.PI/2,0,1.5);
  binder.updateMatrix(); binder.matrixAutoUpdate = false;
  const cover = new THREE.Mesh(new THREE.BoxGeometry(.7,1,.03),new THREE.MeshStandardMaterial());
  binder.add(cover); scene.add(binder);
  const index = createSceneIndex(scene), events = [];
  const renderer = { autoClear: true,
    clear(...args) { events.push(['clear',...args]); },
    render(s,c) { events.push(['render',s,c,this.autoClear]); s.updateMatrixWorld(); },
  };
  const layer = createShowroomPickupLayer({scene,renderer,lights});
  return {scene,camera,lights,binder,cover,index,events,renderer,layer};
}

test('moving binder renders over world depth and doorway stencil, retaining its own depth and lighting',()=>{
  const {scene,camera,lights,binder,cover,index,events,renderer,layer} = setup();
  scene.updateMatrixWorld();
  const world = binder.matrixWorld.clone();
  const end = layer.begin(binder);
  binder.updateWorldMatrix(true,true);
  assert.deepEqual(binder.matrixWorld.elements,world.elements,'pickup does not jump');
  assert.equal(index.renderables.has(cover),false,'not drawn again in world or reflections');
  assert.equal(cover.material.depthTest,true);
  assert.equal(cover.material.depthWrite,true);
  lights[0].intensity = 2.1;
  layer.render(()=>events.push(['world']),camera);
  assert.deepEqual(events.slice(0,2),[['world'],['clear',false,true,true]]);
  const foreground = events[2][1];
  assert.equal(events[2][2],camera);
  assert.equal(events[2][3],false,'retain room color');
  assert.equal(foreground.background,null);
  assert.equal(foreground.environment,scene.environment);
  assert.equal(foreground.fog,scene.fog);
  assert.equal(foreground.children.find(o=>o.isHemisphereLight).intensity,2.1);
  assert.deepEqual(foreground.children.find(o=>o.isDirectionalLight).position.toArray(),lights[1].position.toArray());
  assert.equal(renderer.autoClear,true);
  binder.position.set(1,2,3);binder.updateMatrix();
  end();end();
  assert.equal(binder.parent,scene);
  assert.deepEqual(binder.position.toArray(),[1,2,3]);
  assert.equal(index.renderables.has(cover),true);
  events.length=0;
  layer.render(()=>events.push(['world']),camera);
  assert.deepEqual(events,[['world']],'no extra pass outside transition');
});

test('hidden proxies stay hidden and cleanup restores render state after an overlay error',()=>{
  const {scene,camera,binder,events,renderer,layer} = setup();
  const end=layer.begin(binder);
  binder.visible=false;
  layer.render(()=>events.push(['world']),camera);
  assert.deepEqual(events,[['world']]);
  binder.visible=true;
  renderer.render=()=>{throw new Error('render failed');};
  assert.throws(()=>layer.render(()=>{},camera),/render failed/);
  assert.equal(renderer.autoClear,true);
  end();
  assert.equal(binder.parent,scene);
  const again=layer.begin(binder);again();
});

test('pickup and return keep a solid shell while the lights blend during travel',()=>{
  const room = setup();
  const {binder,cover,camera} = room;
  room.renderer.toneMappingExposure=1.12;
  camera.fov=68;camera.aspect=1.6;camera.lookAt(binder.position);
  camera.updateProjectionMatrix();
  cover.name='showroom-front-cover';
  cover.material=new THREE.MeshPhysicalMaterial({specularIntensity:.39});
  const shade=binder.userData.showroomCoverShade={
    restScale:.72, materials:[{material:cover.material,originalColor:new THREE.Color(0x292521),originalEmissive:new THREE.Color(0)}],
  };
  cover.userData.binder=binder;
  const scene=new THREE.Scene(),style=Object.freeze({opacity:"1"});
  scene.environment=new THREE.Texture();
  scene.environmentIntensity=.4;
  scene.add(new THREE.HemisphereLight());
  let frame,draws=0,finished=false;
  const renderer={domElement:{style},toneMappingExposure:.96,render(root,view){
    draws++;
    root.updateMatrixWorld(true);view.updateMatrixWorld();
    const copy=root.children.find(child=>child.isMesh);
    const position=copy.getWorldPosition(new THREE.Vector3()).project(view);
    const original=cover.getWorldPosition(new THREE.Vector3()).project(camera);
    assert.ok(Math.hypot(position.x-original.x,position.y-original.y)<1e-9);
    assert.equal(root.environment,scene.environment);
    assert.equal(copy.material.transparent,false);
    assert.equal(copy.material.opacity,1);
    assert.equal(copy.material.depthWrite,true);
    const [floor,studio]=root.children.filter(child=>child.isHemisphereLight);
    assert.ok(Math.abs(floor.intensity+studio.intensity-1)<1e-9);
    frame={copy,fov:view.fov,blend:studio.intensity,env:root.environmentIntensity,exposure:this.toneMappingExposure};
  }};
  const view=createPickupView(THREE,binder,camera,{scene,renderer,fov:34,finish(){finished=true;}},room);
  const at=progress=>{
    shade.scale=THREE.MathUtils.lerp(shade.restScale,1,progress);
    const before=draws;
    view.render();
    assert.equal(draws,before+1,'each pose renders exactly once, including the endpoints');
    assert.equal(renderer.toneMappingExposure,.96);
    return frame.blend;
  };
  assert.equal(at(0),0);
  assert.equal(frame.env,room.scene.environmentIntensity);
  assert.equal(frame.exposure,1.12);
  assert.equal(frame.copy.material.specularIntensity,.39);
  const samples=Array.from({length:41},(_,i)=>at(i/40));
  assert.deepEqual(Array.from({length:41},(_,i)=>at((40-i)/40)),samples.reverse());
  const halfway=at(.5);
  assert.ok(halfway>0 && halfway<1);
  assert.equal(frame.fov,camera.fov);
  assert.equal(at(.8),1);
  assert.equal(at(1),1);
  assert.equal(frame.fov,34);
  assert.equal(frame.env,scene.environmentIntensity);
  assert.equal(frame.exposure,.96);
  assert.equal(frame.copy.geometry,cover.geometry);
  assert.equal(frame.copy.material.specularIntensity,1);
  assert.equal(cover.material.specularIntensity,.39);
  scene.environment=null;
  at(0);
  assert.ok(frame.copy.material.emissive.r>cover.material.emissive.r,'keep the reflected fill on a cold pickup');
  at(1);
  assert.ok(frame.copy.material.emissive.equals(cover.material.emissive),'the extra fill ends before the viewer takes over');
  let disposed=false;
  frame.copy.material.addEventListener('dispose',()=>{disposed=true;});
  assert.equal(at(.5),halfway);
  assert.equal(at(0),0);
  view.finish();
  assert.ok(disposed && finished);
});
