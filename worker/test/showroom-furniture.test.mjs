import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import * as THREE from '../../vendor/three.module.min.js';
import {CHAIR_SCALE,CHAIR_SEAT,chairsFor} from '../../showroom-layout.mjs';

function caseFixture() {
  const read=file=>readFileSync(new URL('../../'+file,import.meta.url),'utf8');
  const utils=read('vendor/BufferGeometryUtils.js');
  const merger=vm.createContext({...THREE,console});
  vm.runInContext(utils.slice(utils.indexOf('function mergeGeometries('),utils.indexOf('export function deepCloneAttribute(')),merger);
  const ctx={
    save(){},restore(){},translate(){},createLinearGradient(){return {addColorStop(){}};},
    drawImage(image){this.alpha=image.alpha;},
    fillRect(){assert.equal(this.globalCompositeOperation,'source-atop');},
    getImageData(x,y,w){return {data:[0,0,0,w===1?255:this.alpha]};},
  };
  const document={createElement:()=>({getContext:()=>ctx})};
  const context=vm.createContext({THREE,console,document,CHAIR_SCALE,mergeGeometries:merger.mergeGeometries});
  for(const file of ['showroom-furniture.js','showroom-trade-case.js']){
    vm.runInContext(read(file).replace(/^import .*$/gm,'').replaceAll('export ',''),context);
  }
  const renderer={capabilities:{maxTextureSize:4096,getMaxAnisotropy:()=>4},initTexture(){}};
  const display=context.createTradeCase({renderer,onDirty(){}});
  display.group.position.set(-3,.834,.7);
  display.group.rotation.y=Math.PI/2;
  function pick(index){
    display.group.updateMatrixWorld(true);
    const center=new THREE.Vector3((index%10-4.5)*.211,.112,(Math.floor(index/10)-1.5)*.304);
    const target=display.group.localToWorld(center);
    const eye=new THREE.Vector3(-2.44,2.7,.7);
    return display.pick(new THREE.Raycaster(eye,target.sub(eye).normalize()))?.card;
  }
  return {display,pick,createChairInstaller:context.createChairInstaller};
}

test('the case outline stops at the closed frame and leaves the handle outside',()=>{
  const {display}=caseFixture();
  const {group,closedBounds}=display;
  group.rotation.y=0;group.position.set(0,0,0);
  const full=new THREE.Box3().setFromObject(group,true);
  assert.ok(full.max.z-closedBounds.max.z>.15);
  assert.ok(Math.abs(full.max.y-closedBounds.max.y)<.002);
  const pane=new THREE.Box3().setFromObject(group.getObjectByName('case-glass'),true);
  assert.ok(closedBounds.containsBox(pane));
  assert.ok(Math.abs(closedBounds.max.z-pane.max.z-.048)<1e-5);
});

test('only a click beyond the open tray, glass or handle dismisses the case',async()=>{
  const {display}=caseFixture();
  const caseTargets=[];
  display.group.traverse(object=>{if(object.isMesh && object.visible)caseTargets.push(object);});
  await display.setCards([{index:0}],async card=>({card,image:{alpha:255,width:250,height:350}}));
  display.setOpen(1);
  display.group.updateMatrixWorld(true);
  const camera=new THREE.PerspectiveCamera(70,1,.05,600);
  camera.position.set(-2.3,3,.7);camera.lookAt(-3,.94,.7);camera.updateMatrixWorld();
  const events=[];
  const context=vm.createContext({camera,tradeCase:display,caseTargets,ray:new THREE.Raycaster(),
    close:()=>events.push('close'),inspectSlot:slot=>events.push(slot.card.index)});
  const source=readFileSync(new URL('../../showroom.js',import.meta.url),'utf8');
  vm.runInContext(source.slice(source.indexOf('  function caseSlot('),source.indexOf('  function frameCase(')),context);
  const click=(x,y,z)=>context.selectInCase(display.group.localToWorld(new THREE.Vector3(x,y,z)).project(camera));
  click(-4.5*.211,.112,-1.5*.304);
  click(0,.1,0);
  click(0,.09,.817);
  context.selectInCase(display.pane.getWorldPosition(new THREE.Vector3()).project(camera));
  assert.deepEqual(events,[0]);
  click(1.45,0,.25);
  assert.deepEqual(events,[0,'close']);
});

test('picking during a return starts preparation immediately and hands the viewer over exactly once',async()=>{
  const source=readFileSync(new URL('../../showroom.js',import.meta.url),'utf8');
  const events=[],active={tradeCase:true,viewing:true,lifted:1};
  const {promise,resolve}=Promise.withResolvers();
  const context=vm.createContext({
    active,busy:false,console,clearTimeout,setTimeout,loadSettling:Promise.resolve(),camera:{},
    canvas:{style:{},getBoundingClientRect:()=>({})},caseControls:{},closeCase:{},trayLabel:{},
    tradeCase:{cards:[],cardPose:()=>({}),setLifted:index=>events.push(['lifted',index])},
    bridge:{
      caseCardIndex:()=>active.viewing && active.returning?1:2,
      moveCaseCard:(_,returning)=>returning?promise:Promise.resolve(),
      hurryCaseReturn:()=>events.push('hurry'),prewarmCaseCard:card=>events.push(['warm',card.index]),
      stopCasePreload(){},closeCaseCard:()=>events.push('closed'),
      openCaseCard:card=>events.push(['open',card.index]),
    },
    document:{body:{classList:{add(){},remove(){},toggle(){}}}},
    updateCaseControls(){},refreshCaseHand(){},renderShowroom(){},
    restoreShowroomBuffers(){},suspendShowroomBuffers(){},hoverSlot(){},warmTimer:null,
  });
  vm.runInContext(source.slice(source.indexOf('  function canPickCaseCard('),source.indexOf('  function caseSlot('))+
    source.slice(source.indexOf('  function drawCaseWithLiftedCard('),source.indexOf('  let hand=null;')),context);
  const returning=context.returnFromCase();
  assert.equal(context.canPickCaseCard(),true);
  await context.inspectSlot({card:{index:2}});
  await context.inspectSlot({card:{index:3}});
  assert.deepEqual(events,['hurry',['warm',2]]);
  assert.equal(context.canPickCaseCard(),false);
  resolve();await returning;
  await new Promise(done=>setImmediate(done));
  assert.deepEqual(events,['hurry',['warm',2],'closed',['lifted',null],['open',2],['lifted',2]]);
  assert.equal(context.busy,false);
  assert.equal(active.viewing,true);
  assert.equal(active.nextSlot,null);
});

test('case resin blends the felt through flat areas while preserving inspect and opaque materials',async()=>{
  const {display}=caseFixture();
  const inspect=new THREE.MeshPhysicalMaterial({transmission:1,roughness:.065,clearcoat:.28,ior:1.47});
  const resin=inspect.clone(),ink=new THREE.MeshStandardMaterial({color:0x586379});
  const group=new THREE.Group();
  group.add(new THREE.Mesh(new THREE.BoxGeometry(2,3,.1),[resin,ink]));
  await display.setCards([{index:0}],async card=>({card,model:{group,dispose(){}}}));
  assert.equal(resin.transparent,true);
  assert.equal(resin.transmission,0);
  assert.equal(resin.color.getHex(),0);
  for(const key of ['roughness','ior','clearcoat'])assert.equal(resin[key],inspect[key]);
  const shader={fragmentShader:THREE.ShaderLib.physical.fragmentShader};
  resin.onBeforeCompile(shader);
  assert.match(shader.fragmentShader,/gl_FragColor\.a\s*\*=/);
  assert.equal(inspect.transmission,1);
  assert.equal(inspect.transparent,false);
  assert.equal(ink.transparent,false);
  assert.equal(ink.color.getHex(),0x586379);
});

test('the hinged case keeps all ten columns selectable, including clear meshes and cutouts',async()=>{
  const {display,pick}=caseFixture();
  const models=()=>display.group.getObjectByName('trade-case-cards').children.filter(child=>child.isGroup);
  const cards=Array.from({length:41},(_,index)=>({index}));
  let disposed=0;
  await display.setCards(cards,async card=>{
    if(card.index===8 || card.index===13){
      const group=new THREE.Group();
      group.add(new THREE.Mesh(new THREE.BoxGeometry(3,2,.1)));
      return {card,model:{group,dispose(){disposed++;}}};
    }
    return {card,image:{alpha:card.index===5?0:255,width:250,height:350}};
  });
  assert.equal(display.pages,2);
  assert.equal(display.cards.length,40);
  assert.equal(display.group.getObjectByName('case-hinge').rotation.x,0);
  display.setOpen(1);
  assert.ok(display.group.getObjectByName('case-hinge').rotation.x<-Math.PI/2);
  assert.equal(models().length,2);
  const prints=display.group.getObjectByName('trade-case-cards').children.filter(m=>m.material?.map);
  assert.equal(prints.filter(m=>m.material.transparent).length,1);
  assert.equal(prints.find(m=>m.material.transparent).geometry.drawRange.count,6);
  for(const card of cards.slice(0,40))assert.equal(pick(card.index),card);
  const camera=new THREE.PerspectiveCamera(65,1,.05,600);
  camera.position.set(-2.44,2.7,.7);camera.lookAt(-3,.944,.7);
  const pose=display.cardPose(8,camera,{left:0,top:0,width:800,height:800});
  assert.equal(pose.angle,-Math.PI/2);
  assert.ok(pose.width>pose.height && pose.x>400 && pose.y<400);
  display.setLifted(8);
  assert.equal(pick(8),undefined);
  display.setLifted(5);
  assert.equal(pick(8),cards[8]);
  assert.equal(pick(5),undefined);
  display.setLifted(null);
  assert.equal(pick(5),cards[5]);
  display.refreshHeld(card=>[1,5,13].includes(card.index));
  for(const i of [1,5,13])assert.equal(pick(i),undefined);
  for(const i of [0,2,6,8,14,39])assert.equal(pick(i),cards[i]);
  await display.step(1);
  assert.equal(pick(0),cards[40]);
  assert.equal(pick(1),undefined);
  assert.equal(models().length,0);
  assert.equal(disposed,2);
  await display.step(-1);
  assert.equal(pick(13),undefined);
  display.refreshHeld(()=>false);
  assert.equal(pick(13),cards[13]);
  assert.equal(pick(5),cards[5]);
});

test('the folding chair frame stays outside the vinyl and follows the physical seat height',()=>{
  const {createChairInstaller}=caseFixture();
  const scene=new THREE.Scene();
  createChairInstaller(scene)(-1,0,[{x:0,z:0,yaw:0}]);
  const cushion=scene.children.find(mesh=>mesh.material.color.getHex()===0x0d0f12);
  const scale=new THREE.Matrix4();
  cushion.getMatrixAt(0,scale);
  const seat=new THREE.Box3().setFromBufferAttribute(cushion.geometry.attributes.position).applyMatrix4(scale);
  assert.ok(Math.abs(CHAIR_SEAT-seat.max.y)<.01);
  const point=new THREE.Vector3();
  for(const mesh of scene.children){
    if(mesh===cushion)continue;
    const vertices=mesh.geometry.attributes.position;
    for(let i=0;i<vertices.count;i++){
      point.fromBufferAttribute(vertices,i).applyMatrix4(scale);
      if(point.y<.475*CHAIR_SCALE || point.y>.64*CHAIR_SCALE)continue;
      assert.ok(Math.abs(point.x)>seat.max.x,'hardware must clear the seat on both sides');
    }
  }
});

test('the additional wallet chair fits in the first nine rows without dropping the last chair',()=>{
  const scene=new THREE.Scene();
  const install=caseFixture().createChairInstaller(scene);
  for(let row=0;row<9;row++)install(-1,row,chairsFor(-1,row));
  for(const mesh of scene.children){
    assert.equal(mesh.count,7);
    assert.ok(mesh.instanceMatrix.count>=mesh.count);
    const matrix=new THREE.Matrix4();
    mesh.getMatrixAt(2,matrix);
    assert.equal(matrix.elements[14],-5);
    mesh.getMatrixAt(6,matrix);
    assert.ok(Math.abs(matrix.elements[14]-chairsFor(-1,8)[1].z)<1e-5);
  }
});
