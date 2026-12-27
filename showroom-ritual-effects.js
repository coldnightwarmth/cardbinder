import { ASSET_BASE } from "./asset-origin.mjs";
import * as THREE from 'three';
import {WALL_ART_MS} from './showroom-ritual.mjs?v=3';
import {PORTAL_ROOM_SIZE} from './showroom-portal-layout.mjs?v=2';

// Page-local only: reconnects keep the current effect; a refresh creates a new
// multiplayer identity and starts with the ordinary showroom rendering again.
export function createRitualCameraState(onChange) {
  let lastId=null,mode=null;
  return {
    get mode(){return mode;},
    sync(effect,playerId){
      if(!effect||effect.id===lastId)return;
      lastId=effect.id;
      if(!['native','quarter'].includes(effect.kind)||!effect.recipients?.includes(playerId))return;
      mode=effect.kind;onChange(mode);
    },
  };
}
export function ritualPixelRatio(mode,dpr,ordinaryRatio) {
  return mode==='native'?dpr:mode==='quarter'?dpr/4:ordinaryRatio;
}

export function createShowroomRitualEffects({room,renderer,onCameraChange,onDirty}) {
  const cameraState=createRitualCameraState(onCameraChange);
  const material=new THREE.MeshBasicMaterial({toneMapped:false});
  const art=new THREE.Mesh(new THREE.PlaneGeometry(PORTAL_ROOM_SIZE*.85,PORTAL_ROOM_SIZE*.85*1327/3125),material);
  art.name='drif-triptych-summon';art.position.set(PORTAL_ROOM_SIZE/2-.025,art.geometry.parameters.height/2+.45,-PORTAL_ROOM_SIZE/2);art.rotation.y=-Math.PI/2;
  art.visible=false;room.add(art);
  let wallArt=null,ready=false;
  let loading=null, retryAt=0;
  function prepareArtwork() {
    if (loading || ready || performance.now() < retryAt) return;
    loading=new THREE.TextureLoader().loadAsync(new URL('./assets/showroom/rituals/drif-triptych.jpg',ASSET_BASE).href)
      .then(loaded=>{
        loaded.colorSpace=THREE.SRGBColorSpace;
        loaded.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
        renderer.initTexture(loaded);
        material.map=loaded;
        material.needsUpdate=true;
        ready=true;
        onDirty();
      }).catch(error=>{
        retryAt=performance.now()+10000;
        console.warn('Ritual artwork unavailable',error);
      }).finally(()=>{loading=null;});
  }
  function update(now){
    const visible=ready&&wallArt?.kind==='drif-triptych'&&wallArt.expiresAt>now;
    if(art.visible!==!!visible){art.visible=!!visible;onDirty();}
  }
  return {
    get cameraMode(){return cameraState.mode;},
    get artworkReady(){return loading;},
    localRitual(kind,done,inside,now){
      if(!kind)return;
      if(kind==='drif-triptych'){
        prepareArtwork();
        if(done)wallArt={kind,expiresAt:now+WALL_ART_MS};
      }else if(done && inside){
        cameraState.sync({id:now,kind,recipients:['local']},'local');
      }
      update(now);
    },
    sync(state,playerId,now){
      wallArt=state.wallArt||null;
      // Warm during the summoning animation, or immediately on joining an active room.
      if(state.ritual?.kind==='drif-triptych' || (wallArt?.kind==='drif-triptych' && wallArt.expiresAt>now))prepareArtwork();
      cameraState.sync(state.lastRitualEffect,playerId);
      update(now);
    },
    update,
  };
}
