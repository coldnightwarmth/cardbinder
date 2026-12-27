import { ASSET_BASE } from "./asset-origin.mjs";
import * as THREE from 'three';
import {GLTFLoader} from './vendor/GLTFLoader.js?v=three-r165-gltf-1';
import {DRACOLoader} from './vendor/DRACOLoader.js?v=three-r165-draco-1';
// One decoder and one serialized upgrade queue for small, showroom-only assets.
const draco=new DRACOLoader().setDecoderPath(new URL('./vendor/draco/r165/',import.meta.url).href).setWorkerLimit(1);
const loader=new GLTFLoader().setDRACOLoader(draco);
let upgrades=Promise.resolve();
export async function createExhibitLOD(name,configure=()=>{}) {
 const load=async level=>{
  const {scene}=await loader.loadAsync(new URL(`./assets/models/showroom-optimized/${name}-${level}.glb`,ASSET_BASE).href);
  configure(scene);
  scene.traverse(o=>{o.updateMatrix();o.matrixAutoUpdate=false;});return scene;
 };
 const root=new THREE.Group(),far=await load('far');root.add(far);
 let near=null,loading=false,retryAt=0,useNear=false;
 root.userData.exhibitLOD={
  update(distance,tier,prepare){
   const threshold=tier===0?2.8:tier===1?4.5:6;
   useNear=distance<threshold+(useNear?.5:0);
   if(useNear&&!near&&!loading&&performance.now()>retryAt){
    loading=true;
    upgrades=upgrades.catch(()=>{}).then(async()=>{
     // Defer parsing/upload until after the current interaction frame.
     await new Promise(resolve=>setTimeout(resolve,100));
     const model=await load('near');
     root.add(model);model.visible=false;root.updateMatrixWorld(true);
     await prepare(model);near=model;
    }).catch(error=>{retryAt=performance.now()+30000;console.warn('Exhibit detail unavailable',error);}).finally(()=>{loading=false;});
   }
   far.visible=!useNear||!near;if(near)near.visible=useNear;
  },
  reflection(){const visible=near?.visible;if(near)near.visible=false;const oldFar=far.visible;far.visible=true;return ()=>{far.visible=oldFar;if(near)near.visible=visible;};},
 };
 return root;
}
// Keep clear silhouettes at a distance without rendering another refraction
// framebuffer. Originals remain on the materials used for close inspection.
export function createExhibitBudget() {
 const exhibits=[],position=new THREE.Vector3();
 // The clear proxy and the refracting original are two different looks, so a
 // straight swap pops. Across the last stretch before the swap the original
 // eases its own settings toward the proxy's, and the swap lands on a match.
 const FAR={transmission:.02,thickness:0,opacity:.17,roughness:.12,metalness:.15,envMapIntensity:.65,clearcoat:0};
 const LATE=new Set(['roughness','metalness']);
 const ease=(material,base,fade)=>{
  for(const key in FAR)if(key in base&&key!=='transmission')material[key]=base[key]+(FAR[key]-base[key])*(LATE.has(key)?fade*fade*fade:fade);
  // Opacity and transmission both thin the glass body, so stepping each one
  // evenly makes the middle of the fade milkier than either end. Step the
  // amount of body that shows evenly instead and solve for transmission.
  if(fade>0&&'opacity' in base){const near=(1-base.transmission)*base.opacity,far=(1-FAR.transmission)*FAR.opacity;material.transmission=Math.max(FAR.transmission,1-(near+(far-near)*fade)/material.opacity);}
  else material.transmission=base.transmission+(FAR.transmission-base.transmission)*fade;
 };
 function register(group){
  if(exhibits.some(exhibit=>exhibit.group===group))return group;
  const entries=[],lods=[],seen=new Set(),clear=new Map();group.traverse(object=>{
   if(object.userData.exhibitLOD)lods.push(object.userData.exhibitLOD);
   if(!object.isMesh)return;
   const originals=[].concat(object.material),cheap=originals.map(material=>{
    if(!(material.transmission>0))return material;
    if(!clear.has(material)){
     const base={transparent:material.transparent};for(const key in FAR)if(typeof material[key]==='number')base[key]=material[key];
     // Blended from the start so easing never asks for a new shader mid-walk.
     clear.set(material,base);if(!material.transparent){material.transparent=true;material.needsUpdate=true;}
    }
    const proxy=new THREE.MeshStandardMaterial({color:material.color,roughness:.12,metalness:.15,envMap:material.envMap,envMapIntensity:.65,transparent:true,opacity:.17,depthWrite:false,side:material.side});seen.add(proxy);return proxy;
   });
   if(cheap.some((m,i)=>m!==originals[i]))entries.push({object,original:object.material,cheap:Array.isArray(object.material)?cheap:cheap[0]});
  });
  // Near geometry can arrive later, so register its materials when prepared.
  exhibits.push({group,entries,lods,owned:seen,clear,distant:false,fade:0});return group;
 }
 function unregister(group){
  for(let i=exhibits.length-1;i>=0;i--){
   const exhibit=exhibits[i];let belongs=false;for(let parent=exhibit.group;parent;parent=parent.parent)if(parent===group)belongs=true;
   if(!belongs)continue;
   for(const entry of exhibit.entries)entry.object.material=entry.original;
   for(const [material,base] of exhibit.clear){ease(material,base,0);if(material.transparent!==base.transparent){material.transparent=base.transparent;material.needsUpdate=true;}}
   for(const material of exhibit.owned)material.dispose();exhibits.splice(i,1);
  }
 }
 return {register,unregister,
  update(camera,tier,prepare){let changed=false;for(const exhibit of exhibits){
   exhibit.group.getWorldPosition(position);const distance=position.distanceTo(camera.position);
   for(const lod of exhibit.lods)lod.update(distance,tier,async model=>{register(model);await prepare(model);});
   const threshold=tier===0?2.8:tier===1?4.5:7,band=Math.min(1.6,threshold*.36);
   const distant=distance>threshold+(exhibit.distant?-.5:0),fade=distant?1:THREE.MathUtils.smoothstep(distance,threshold-band,threshold);
   if(distant!==exhibit.distant||Math.abs(fade-exhibit.fade)>1e-4)changed=true;
   exhibit.distant=distant;
   if(fade!==exhibit.fade){exhibit.fade=fade;for(const [material,base] of exhibit.clear)ease(material,base,fade);}
   for(const entry of exhibit.entries)entry.object.material=distant?entry.cheap:entry.original;
  }return changed;},
  reflection(){const restores=[];for(const exhibit of exhibits){
   for(const lod of exhibit.lods)restores.push(lod.reflection());
   for(const entry of exhibit.entries){const previous=entry.object.material;entry.object.material=entry.cheap;restores.push(()=>{entry.object.material=previous;});}
  }return ()=>{for(let i=restores.length-1;i>=0;i--)restores[i]();};},
 };
}
