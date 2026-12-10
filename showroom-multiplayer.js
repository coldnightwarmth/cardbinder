import {eyeAboveFeet} from './showroom-locomotion.mjs?v=3';
import {chatAnchor,chatVisibleThroughDoor} from './showroom-chat-projection.mjs';
import {createChatBubble} from './showroom-chat.js?v=5';
import {createShowroomAvatar} from './showroom-avatar.js?v=42';
import {appearanceKey,loadAppearance,normalizeAppearance,subscribeAppearance} from './drifmaker-config.mjs?v=23';
import {createPoseBuffer,remoteHandPose} from './showroom-motion.mjs?v=6';
import * as THREE from 'three';
import {connectShowroom} from './showroom-network.js?v=4';
import {normalizePose,normalizePoseTime} from './drifmaker-poses.mjs?v=5';
export function createShowroomMultiplayer({local=false,scene,room,camera,portal,bridge,columns,ripples,onDirty,onRoomState,onOwnChat,onOtherChat}) {
 let hand=null,lastSent=0,lastPose='',settlePackets=0,state=null,epoch=0,lastSnapshot=null,retryTimer=null;
 let appearance=loadAppearance();
 const unsubscribeAppearance=subscribeAppearance(value=>{appearance=value;lastPose='';});
 const peers=new Map();
 const socketPosition=new THREE.Vector3(),speechPosition=new THREE.Vector3();
 function peer(id){
  if(id===network.id)return null;
  if(!peers.has(id)){
   const group=new THREE.Group();group.userData.excludeFloorReflection=true;
   const cardsRoot=new THREE.Group();cardsRoot.name='showroom-player-hand';group.add(cardsRoot);scene.add(group);
   const p={id,presentedCard:null,layoutDirty:true,group,cardsRoot,cards:new Map(),room:null,motion:createPoseBuffer(),avatar:null,lastUpdate:0,previous:null,holding:false,appearance:normalizeAppearance(),appearanceKey:''};peers.set(id,p);
   const load=()=>createShowroomAvatar({appearance:p.appearance}).then(async avatar=>{if(peers.get(id)!==p){avatar.dispose();return;}await avatar.setAppearance(p.appearance);if(peers.get(id)!==p){avatar.dispose();return;}p.avatar=avatar;group.add(avatar.model);onDirty();}).catch(error=>{console.warn('Player character unavailable',error);if(peers.get(id)===p)p.retry=setTimeout(load,5000);});load();
  }
  return peers.get(id);
 }
 function pose(id,p,time){const node=peer(id);if(!node)return;
  const nextAppearance=normalizeAppearance(p.appearance),key=appearanceKey(nextAppearance);
  if(node.appearanceKey!==key){node.appearance=nextAppearance;node.appearanceKey=key;node.avatar?.setAppearance(nextAppearance).then(onDirty).catch(error=>console.warn('Character appearance unavailable',error));}
  if(p.typing===true&&!node.typingBubble)node.typingBubble=createChatBubble('',{typing:true});
  if(p.typing!==true&&node.typingBubble){node.typingBubble.dispose();node.typingBubble=null;}
  if(node.presentedCard!==(p.presentedCard||null)){node.presentedCard=p.presentedCard||null;node.layoutDirty=true;}
  const parent=p.room==='cube'?room:scene;if(node.group.parent!==parent||node.room===null){parent.add(node.group);node.group.position.set(p.x,p.y,p.z);}
  if(node.room!==p.room)ripples.forget(id);node.motion.push(p,performance.now(),time);if(node.room!==p.room)node.previous=null;node.room=p.room;
 }
 function layoutCard(display,index,count){const p=remoteHandPose(index,count);display.group.position.set(p.x,p.y+.57,p.z+.49);display.group.rotation.set(p.rx,p.ry,p.rz);}

 function layoutPeerHand(p){
  const held=Object.values(state?.cards||{}).filter(card=>card.holder===p.id).slice(0,24);
  const presented=held.some(card=>card.id===p.presentedCard)?p.presentedCard:null;
  held.forEach((card,index)=>{const display=p.cards.get(card.id);if(!display?.group)return;
    display.group.visible=!presented||card.id===presented;
    display.group.scale.setScalar(presented ? .34 : .27);
    if(presented){display.group.rotation.set(.16,Math.PI,0);
      // Preserve the lower-left grip of a .27 card while growing to .34.
      display.group.position.set(.714*(.34-.27)/2,(.34-.27)/2,0).applyEuler(display.group.rotation);}
    else layoutCard(display,index,held.length);
  });p.layoutDirty=false;
 }
 function remove(id){const p=peers.get(id);if(!p)return;clearTimeout(p.retry);p.bubble?.dispose();p.typingBubble?.dispose();p.avatar?.dispose();p.group.removeFromParent();ripples.forget(id);for(const d of p.cards.values())d.dispose?.();peers.delete(id);}
 async function refresh(message){state=message.room;onRoomState?.(state,network.id,message.now);const token=++epoch;const live=new Set(message.players.map(p=>p.id));for(const id of peers.keys())if(!live.has(id))remove(id);for(const p of message.players)pose(p.id,p.pose,p.poseTime||message.now);
 await hand?.syncShared(state,network.id,bridge.resolveSharedCard).catch(console.warn);
 if(token!==epoch)return;
 await columns.syncShared(state,network.now());
 if(token!==epoch)return;
 for(const [id,p] of peers){const cards=Object.values(state.cards).filter(c=>c.holder===id).slice(0,24),wanted=new Set(cards.map(c=>c.id));p.holding=cards.length>0;p.layoutDirty=true;
 for(const [key,d] of p.cards)if(!wanted.has(key)){d.group?.removeFromParent();d.dispose?.();p.cards.delete(key);}
 cards.forEach((card,index)=>{
  const existing=p.cards.get(card.id);if(existing?.group)layoutCard(existing,index,cards.length);if(existing)return;
  const loading={};p.cards.set(card.id,loading);
  bridge.createSharedHandCard(card).then(display=>{
   if(peers.get(id)!==p||p.cards.get(card.id)!==loading||state.cards[card.id]?.holder!==id){display.dispose();return;}
   p.cards.set(card.id,display);display.group.userData.sharedCardId=card.id;display.group.scale.multiplyScalar(.27);
   const held=Object.values(state.cards).filter(c=>c.holder===id).slice(0,24);
   layoutCard(display,held.findIndex(c=>c.id===card.id),held.length);p.cardsRoot.add(display.group);layoutPeerHand(p);onDirty();
  }).catch(()=>{if(p.cards.get(card.id)===loading)p.cards.delete(card.id);});
 });
 }
 onDirty();}
 const network=connectShowroom({url:location.hostname==='localhost'&&local?'ws://localhost:8788/connect':'wss://cards-art-showroom.kururuga-online-leaderboard.workers.dev/connect',onState:m=>{lastSnapshot=m;void refresh(m).catch(error=>{console.warn(error);clearTimeout(retryTimer);retryTimer=setTimeout(()=>{if(lastSnapshot)void refresh(lastSnapshot).catch(console.warn);},2000);});},onChat:m=>{if(m.id===network.id){onOwnChat?.(m.text);return;}onOtherChat?.(m.text);const p=peers.get(m.id);if(!p)return;p.bubble?.dispose();p.bubble=createChatBubble(m.text);p.bubbleExpires=m.expiresAt;onDirty();},onPose:m=>{if(m.type==='leave')remove(m.id);else pose(m.id,m.pose,m.time);onDirty();},onStatus:status=>{if(status==='Online')lastPose='';}});
 columns.setNetwork(network);
 return {network,setHand(value){hand=value;hand.setNetwork(network);if(state)void hand.syncShared(state,network.id,bridge.resolveSharedCard);},
 update(now,{speechVisible=true,typing=false}={}){if(now-lastSent>=1000/15){const p={x:+camera.position.x.toFixed(3),y:+camera.position.y.toFixed(3),z:+camera.position.z.toFixed(3),yaw:+camera.rotation.y.toFixed(3),pitch:+camera.rotation.x.toFixed(3),room:portal.inside?'cube':'showroom',crouch:+(camera.userData.locomotion?.crouch||0).toFixed(3),jumpTime:+(camera.userData.locomotion?.jumpTime??-1).toFixed(3),emote:normalizePose(camera.userData.pose?.emote),emoteTime:normalizePoseTime(camera.userData.pose?.emoteTime),typing:Boolean(typing),presentedCard:hand?.presentedCardId||null,appearance};const serialized=JSON.stringify(p);if(serialized!==lastPose)settlePackets=3;if(serialized!==lastPose||settlePackets>0){network.send({type:'pose',pose:p});if(serialized===lastPose)settlePackets--;lastPose=serialized;}lastSent=now;}
 for(const [id,p] of peers){if(p.bubble&&network.now()>=p.bubbleExpires){p.bubble.dispose();p.bubble=null;}const sample=p.motion.sample(now);if(!sample)continue;
  const dt=Math.min(.1,Math.max(0,(now-(p.lastUpdate||now))/1000));p.lastUpdate=now;
  const velocity=p.previous&&dt>0?Math.hypot(sample.x-p.previous.x,sample.z-p.previous.z)/dt:0;p.previous=sample;
  p.group.position.set(sample.x,sample.y,sample.z);p.group.rotation.y=sample.yaw;
  if(p.avatar){
   // The eye height is what travels, so the feet follow from it: on the
   // floor, in a hop of any height, or up on a table.
   p.avatar.model.position.y=Math.max(-sample.y,-eyeAboveFeet(sample.crouch||0,sample.jumpTime??-1));
   p.avatar.update(dt,velocity,p.holding,sample.pitch,sample);
   // The socket query updates its animated ancestors without walking the
   // whole avatar (and every held card) again before the render pass.
   if(p.avatar.socket){p.avatar.socket.getWorldPosition(socketPosition);p.group.worldToLocal(socketPosition);p.cardsRoot.position.copy(socketPosition);const tilt=p.avatar.handPitch;
    p.cardsRoot.rotation.x=tilt;
    p.cardsRoot.position.y+=.09*Math.cos(tilt)+.07*Math.sin(tilt);
    p.cardsRoot.position.z+=.09*Math.sin(tilt)-.07*Math.cos(tilt);}
  }else p.cardsRoot.position.set(0,-.57,-.49);
  if(p.layoutDirty)layoutPeerHand(p);
  if(p.bubble||p.typingBubble){
   const anchor=chatAnchor(p.group.position,p.room,portal.inside,portal.z);
   speechPosition.set(anchor.x,anchor.y+.27,anchor.z);camera.updateMatrixWorld();speechPosition.project(camera);
   const visible=speechVisible&&speechPosition.z>=-1&&speechPosition.z<=1&&Math.abs(speechPosition.x)<1.05&&Math.abs(speechPosition.y)<1.05
     &&chatVisibleThroughDoor(camera.position,anchor,portal.inside,portal.z);
   const x=(speechPosition.x+1)*innerWidth/2,y=(1-speechPosition.y)*innerHeight/2;
   const messageTop=p.bubble?.update(x,y,visible);
   p.typingBubble?.update(x,messageTop??y,visible);
  }
  if(sample.room==='showroom'&&sample.y<=1.67)ripples.update(now,p.group,id);
 }


 },async registerSeats(addresses){
  const until=Date.now()+8000;
  while(!network.online && Date.now()<until)await new Promise(resolve=>setTimeout(resolve,100));
  network.send({type:'seats',addresses});
  while(addresses.some(address=>!state?.seats.includes(address)) && Date.now()<until)await new Promise(resolve=>setTimeout(resolve,100));
 },dispose(){unsubscribeAppearance();clearTimeout(retryTimer);for(const id of peers.keys())remove(id);network.close?.();},get seats(){return state?.seats||[];}};
}
