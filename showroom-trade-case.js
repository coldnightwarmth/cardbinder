import * as THREE from 'three';
import { assembly, finish, panel } from './showroom-furniture.js?v=3';

const COLS=10,ROWS=4, CAPACITY=COLS*ROWS;
const dx=.211,dz=.304,cardWidth=.201,cardHeight=.282,tilt=.32;
const WIDTH=COLS*dx+.128,DEPTH=1.344,HINGE=.151;
const rowZ=row=>(row-(ROWS-1)/2)*dz;

function shell() {
  const body=assembly(),top=assembly(),bails=assembly();
  const anodized=finish(0x24272b,.69,.34),edge=finish(0x474b50,.82,.27);
  const rubber=finish(0x0c0d0f,.03,.8),metal=finish(0x777b80,.89,.26);
  const lining=new THREE.MeshBasicMaterial({color:0x111216,toneMapped:false});
  const grip=finish(0x101113,.15,.4);
  anodized.envMapIntensity=.60;edge.envMapIntensity=.68;metal.envMapIntensity=.83;
  body.add(panel(WIDTH,DEPTH,.042,.043,.006),anodized,0,.025,0);
  body.add(panel(WIDTH-.018,DEPTH-.018,.019,.034,.003),lining,0,.053,0);
  body.add(panel(WIDTH,DEPTH,.114,.041,.005,.044),anodized,0,.09,0);
  body.add(panel(WIDTH+.003,DEPTH+.003,.009,.042,.002,.045),edge,0,.039,0);
  body.add(panel(WIDTH+.003,DEPTH+.003,.011,.042,.002,.054),edge,0,.136,0);
  body.add(panel(WIDTH-.004,DEPTH-.004,.01,.039,.002,.046),rubber,0,.147,0);
  // The lining darkens into the folds under the rails.
  const felt=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
  const bed=new THREE.BoxGeometry(WIDTH-.12,.024,.285,1,1,12);
  const points=bed.attributes.position,colors=[];
  for(let i=0;i<points.count;i++){
    const t=points.getZ(i)/.285+.5;
    const c=new THREE.Color(0x29292c).multiplyScalar((.26+.74*Math.max(0,Math.sin(t*Math.PI))**.6)*(1-.28*t));
    colors.push(c.r,c.g,c.b);
  }
  bed.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  bed.rotateX(tilt);
  // Four raised felt beds. The top of each card leans away from the aisle.
  for(let row=0;row<ROWS;row++){
    const z=rowZ(row);
    body.add(bed.clone(),felt,0,.093,z);
    body.box(WIDTH-.12,.072,.014,rubber,0,.096,z-.144);
    body.box(WIDTH-.12,.008,.011,anodized,0,.133,z-.144);
    body.box(WIDTH-.12,.014,.013,grip,0,.069,z+.142);
  }
  bed.dispose();
  // Recessed rim around a clear pane, with a separate gasket and outer bead.
  top.add(panel(WIDTH,DEPTH,.036,.042,.005,.047),anodized,0,.019,0);
  top.add(panel(WIDTH-.062,DEPTH-.062,.009,.021,.002,.026),rubber,0,.029,0);
  top.add(panel(WIDTH-.006,DEPTH-.006,.006,.036,.0015,.008),edge,0,.036,0);
  top.add(panel(WIDTH-.086,DEPTH-.086,.005,.013,.001,.006),metal,0,.035,0);
  const front=DEPTH/2;
  for(const s of [-1,1]){
    for(let i=-3;i<=3;i++){
      const x=i*(WIDTH/2-.055)/3;
      const z=s*(front-.025);
      top.rod([x,.036,z],[x,.041,z],.009,metal);
      top.box(.009,.001,.002,rubber,x,.0415,z);
    }
    for(const z of [-.33,0,.33])top.rod([s*(WIDTH/2-.026),.036,z],[s*(WIDTH/2-.026),.041,z],.008,metal);
    for(const z of [-1,1]){
      const x=s*(WIDTH/2-.036);
      body.box(.075,.063,.009,edge,x,.045,z*(front+.003));
      body.box(.009,.063,.076,edge,s*(WIDTH/2),.045,z*(front-.035));
      body.rod([x,.047,z*front],[x,.047,z*(front+.01)],.008,metal);
      body.rod([s*(WIDTH/2),.047,z*(front-.035)],[s*(WIDTH/2+.009),.047,z*(front-.035)],.008,metal);
    }
    const x=s*.75;
    // Flush toggle catches with keepers fixed to the lid.
    body.box(.137,.102,.012,edge,x,.09,front+.006);
    body.box(.086,.071,.018,grip,x,.099,front+.018);
    body.rod([x-.05,.07,front+.03],[x+.05,.07,front+.03],.009,metal);
    body.box(.063,.06,.009,anodized,x,.105,front+.032);
    top.box(.102,.025,.024,edge,x,.018,front+.01);
    for(const sign of [-1,1]){
      bails.rod([x+sign*.039,.083,front+.034],[x+sign*.039,.173,front+.026],.005,metal,8);
      body.rod([x+sign*.057,.06,front+.011],[x+sign*.057,.06,front+.017],.006,metal,8);
    }
    bails.rod([x-.04,.173,front+.026],[x+.04,.173,front+.026],.005,metal,8);
    // Carry handle mounts and knuckles.
    body.box(.097,.073,.019,edge,s*.235,.087,front+.007);
    body.rod([s*.19,.09,front+.031],[s*.28,.09,front+.031],.02,anodized);
    body.rod([s*.19,.09,front+.031],[s*.19,.09,front+.108],.017,grip);
    body.rod([s*.275,.09,front+.031],[s*.288,.09,front+.031],.011,metal);
  }
  body.bent([[-.19,.09,front+.093],[-.181,.09,front+.133],[-.14,.09,front+.145],
    [0,.09,front+.145],[.14,.09,front+.145],[.181,.09,front+.133],[.19,.09,front+.093]],.022,grip);
  body.rod([-.133,.09,front+.145],[.133,.09,front+.145],.026,rubber,20);
  for(const x of [-.79,0,.79]){
    body.box(.21,.06,.009,edge,x,.117,-front-.004);
    body.rod([x-.11,HINGE,-front],[x+.11,HINGE,-front],.016,edge);
    top.rod([x-.052,0,-front],[x+.052,0,-front],.017,metal);
  }
  const group=body.build('showroom-trade-case');
  const hinge=new THREE.Group();hinge.name='case-hinge';hinge.position.set(0,HINGE,-front);
  const lid=top.build('glass-lid');lid.position.z=front;
  const pane=new THREE.Mesh(new THREE.PlaneGeometry(WIDTH-.096,DEPTH-.096),
    // Reflect a pair of broad strip lights. This varies with the eye, while
    // the printed faces stay opaque and need no second transmission render.
    new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,side:THREE.DoubleSide,toneMapped:false,
      vertexShader:`
        varying vec3 vWorld, vNormalWorld;
        void main(){
          vec4 world=modelMatrix*vec4(position,1.);
          vWorld=world.xyz;
          vNormalWorld=mat3(modelMatrix)*normal;
          gl_Position=projectionMatrix*viewMatrix*world;
        }`,
      fragmentShader:`
        varying vec3 vWorld, vNormalWorld;
        void main(){
          vec3 eye=normalize(cameraPosition-vWorld), n=normalize(vNormalWorld);
          vec3 ray=reflect(-eye,n);
          float grazing=pow(1.-abs(dot(eye,n)),4.);
          float d=dot(ray,normalize(vec3(.24,.55,.9)))-.22;
          float strip=1.-smoothstep(.065,.19,abs(d));
          float rim=1.-smoothstep(.004,.035,abs(d+.18));
          float alpha=.023+.13*grazing+.079*strip+.024*rim;
          gl_FragColor=vec4(mix(vec3(.37,.45,.54),vec3(.89,.94,1.),strip+rim*.4),alpha);
          #include <colorspace_fragment>
        }`,
    }));
  pane.name='case-glass';pane.rotation.x=-Math.PI/2;pane.position.y=.029;pane.renderOrder=3;
  pane.material.forceSinglePass=true;
  lid.add(pane);hinge.add(lid);group.add(hinge);
  const catches=bails.build('case-catches');
  catches.position.set(0,.083,front+.034);
  for(const mesh of catches.children)mesh.geometry.translate(0,-.083,-front-.034);
  group.add(catches);
  return {group,hinge,pane,catches};
}

// Keep the prints and paper edges batched. Each slot owns a contiguous block
// of vertices, so taking a card only changes the index buffer, not the atlas.
function batchSlots(mesh,slots) {
  const geometry=mesh.geometry;
  const count=geometry.attributes.position.count;
  const stride=count/slots.length;
  const index=new THREE.BufferAttribute(new Uint16Array(count),1);
  geometry.setIndex(index);
  return {
    pick(hit){return slots[Math.floor(hit.face.a/stride)];},
    refresh(){
      let n=0;
      slots.forEach((slot,i)=>{
        if(!slot.hidden)for(let j=0;j<stride;j++)index.array[n++]=i*stride+j;
      });
      index.needsUpdate=true;
      geometry.setDrawRange(0,n);
    },
  };
}

// The felt sits directly under the resin. Blend the model's original specular
// lighting over it, keeping reflections on the bevels and engraved details
// stronger than the flat face. This also works in the floor reflection.
function caseResinShader(shader){
  shader.fragmentShader=shader.fragmentShader.replace('#include <colorspace_fragment>',`
    #include <colorspace_fragment>
    float glint=max(max(gl_FragColor.r,gl_FragColor.g),gl_FragColor.b);
    gl_FragColor.a*=mix(.08,.93,smoothstep(.09,.65,glint));
  `);
}

function cardTray(items,renderer) {
  const width=Math.min(256,Math.floor(renderer.capabilities.maxTextureSize/COLS)-4);
  const height=Math.round(width*cardHeight/cardWidth),w=width+4,h=height+4;
  const canvas=document.createElement('canvas');canvas.width=w*COLS;canvas.height=h*ROWS;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.imageSmoothingQuality='high';
  const rows=assembly(),paper=finish(0xbeb9ad,.01,.72);
  const atlas=new THREE.CanvasTexture(canvas);
  atlas.colorSpace=THREE.SRGBColorSpace;
  atlas.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  const ink=new THREE.MeshBasicMaterial({map:atlas,color:0xf1f1f1,toneMapped:false});
  const cutout=ink.clone();cutout.transparent=true;cutout.depthWrite=false;cutout.alphaTest=.01;
  const batches=new Map([[paper,[]],[ink,[]],[cutout,[]]]);
  const slots=[],models=[];
  const shape=new THREE.Shape(),a=cardWidth/2,b=cardHeight/2,r=.009;
  shape.moveTo(-a+r,-b);shape.lineTo(a-r,-b);shape.quadraticCurveTo(a,-b,a,-b+r);
  shape.lineTo(a,b-r);shape.quadraticCurveTo(a,b,a-r,b);shape.lineTo(-a+r,b);
  shape.quadraticCurveTo(-a,b,-a,b-r);shape.lineTo(-a,-b+r);shape.quadraticCurveTo(-a,-b,-a+r,-b);
  const face=new THREE.ShapeGeometry(shape,4);
  const backing=new THREE.ExtrudeGeometry(shape,{depth:.004,steps:1,bevelEnabled:false,curveSegments:3})
    .translate(0,0,-.002).rotateX(tilt-Math.PI/2);
  const shade=ctx.createLinearGradient(0,0,0,height);
  shade.addColorStop(0,'rgba(0,0,0,.04)');shade.addColorStop(.35,'rgba(0,0,0,0)');
  shade.addColorStop(.86,'rgba(0,0,0,.02)');shade.addColorStop(1,'rgba(0,0,0,.14)');
  items.forEach((item,i)=>{
    if(!item)return;
    const col=i%COLS,row=Math.floor(i/COLS),x=(col-(COLS-1)/2)*dx,z=rowZ(row);
    const slot={card:item.card,x,z,model:item.model,hidden:null,
      center:new THREE.Vector3(x,.1124,z+.0008),width:cardWidth,height:cardHeight,angle:0};
    slots.push(slot);
    if(item.model){
      const root=item.model.group;
      const size=new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
      // Lay a landscape sculpture sideways in the same portrait pocket.
      const scale=Math.min(cardWidth/Math.min(size.x,size.y),cardHeight/Math.max(size.x,size.y));
      root.scale.setScalar(scale);
      root.rotation.set(tilt-Math.PI/2,0,size.x>size.y?Math.PI/2:0);
      root.position.set(x,.107+size.z*scale/2,z);
      slot.center.copy(root.position);
      slot.width=size.x*scale;slot.height=size.y*scale;slot.angle=-root.rotation.z;
      models.push(slot);
      return;
    }
    const u=col*w+2,v=row*h+2;
    ctx.save();ctx.translate(u,v);
    const {width:iw,height:ih}=item.image;
    const scale=Math.min(width/iw,height/ih);
    if(Math.abs(iw/ih-width/height)<.015)ctx.drawImage(item.image,0,0,width,height);
    else {
      ctx.drawImage(item.image,(width-iw*scale)/2,(height-ih*scale)/2,iw*scale,ih*scale);
      slot.width*=iw*scale/width;slot.height*=ih*scale/height;
    }
    // Preserve the source alpha through the lighting pass. A rectangular
    // paper backing would otherwise fill holes and irregular silhouettes.
    ctx.globalCompositeOperation='source-atop';
    ctx.fillStyle=shade;ctx.fillRect(0,0,width,height);ctx.restore();
    const pixels=ctx.getImageData(u,v,width,height).data;
    let alpha=false;
    for(let j=3;j<pixels.length;j+=4)if(pixels[j]<254){alpha=true;break;}
    const print=alpha?new THREE.PlaneGeometry(cardWidth,cardHeight):face.clone();
    const {position,uv}=print.attributes;
    for(let j=0;j<position.count;j++){
      // Sample half a texel inside each tile to avoid bleeding at the rim.
      uv.setXY(j,(u+.5+(width-1)*(.5+position.getX(j)/cardWidth))/canvas.width,
        1-(v+.5+(height-1)*(.5-position.getY(j)/cardHeight))/canvas.height);
    }
    if(!alpha){
      batches.get(paper).push(slot);
      rows.add(backing.clone(),paper,x,.11,z);
    }
    const material=alpha?cutout:ink;
    batches.get(material).push(slot);
    rows.add(print.rotateX(tilt-Math.PI/2),material,...slot.center.toArray());
  });
  backing.dispose();face.dispose();
  const group=rows.build('trade-case-cards');
  const meshes=group.children.slice();
  const lookup=new Map(meshes.map(mesh=>[mesh,batchSlots(mesh,batches.get(mesh.material))]));
  if(meshes.length)renderer.initTexture(atlas);
  for(const {model} of models){
    // Only the case copies use this single material at every distance.
    // The viewer retains the source material and full refraction pass.
    model.group.traverse(object=>{
      if(!object.isMesh)return;
      for(const material of [].concat(object.material)){
        if(!(material.transmission>0))continue;
        material.transmission=0;
        material.color.setScalar(0);
        material.transparent=true;
        material.onBeforeCompile=caseResinShader;
      }
    });
    group.add(model.group);
  }
  return {
    group,slots,
    refresh(isHeld){
      let changed=false;
      for(const slot of slots){
        const hidden=!!isHeld(slot.card);
        if(slot.hidden===hidden)continue;
        changed=true;
        slot.hidden=hidden;
        if(slot.model)slot.model.group.visible=!slot.hidden;
      }
      if(changed)for(const batch of lookup.values())batch.refresh();
    },
    pick(ray){
      for(const hit of ray.intersectObjects(meshes,false)){
        if(hit.object.material===cutout && ctx.getImageData(Math.floor(hit.uv.x*canvas.width),
          Math.floor((1-hit.uv.y)*canvas.height),1,1).data[3]<3)continue;
        return lookup.get(hit.object).pick(hit);
      }
      // The open resin sculptures have holes, so target the entire slot.
      const line=ray.ray.clone().applyMatrix4(group.matrixWorld.clone().invert());
      const local=new THREE.Vector3();
      const normal=new THREE.Vector3(0,Math.cos(tilt),Math.sin(tilt));
      for(const slot of models){
        if(slot.hidden)continue;
        const origin=slot.model.group.position;
        const point=line.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(normal,origin),local);
        if(point && Math.abs(point.x-origin.x)<=a && Math.abs(point.z-origin.z)<=b*normal.y)return slot;
      }
      return null;
    },
    dispose(){
      group.removeFromParent();
      for(const mesh of meshes)mesh.geometry.dispose();
      for(const {model} of models)model.dispose();
      atlas.dispose();ink.dispose();cutout.dispose();paper.dispose();
    },
  };
}

export function createTradeCase({renderer,onDirty}) {
  const {group,hinge,pane,catches}=shell();
  let cards=[],loadCard,primePage,page=0,requested=0,tray=null,generation=0,loading=false;
  let isHeld=()=>false,lifted=null;
  const unavailable=card=>card.index===lifted || isHeld(card);
  const pageCount=()=>Math.max(1,Math.ceil(cards.length/CAPACITY));
  function project(center,width,height,camera,viewport){
    camera.updateMatrixWorld();
    const point=group.localToWorld(center.clone()).applyMatrix4(camera.matrixWorldInverse);
    const pixels=-viewport.height*camera.projectionMatrix.elements[5]/(2*point.z);
    point.applyMatrix4(camera.projectionMatrix);
    return {x:viewport.left+(1+point.x)*viewport.width/2,y:viewport.top+(1-point.y)*viewport.height/2,
      width:width*pixels,height:height*pixels};
  }
  async function display(index) {
    const token=++generation,items=cards.slice(index*CAPACITY,(index+1)*CAPACITY);
    requested=index;loading=true;
    const loaded=new Array(items.length).fill(null);
    // Start the slower GLB loads alongside the first images. Keep each
    // result at its original tray position, regardless of completion order.
    const order=items.map((_,i)=>i);
    const isModel=i=>items[i].stableId?.startsWith('clear:') ?? false;
    order.sort((a,b)=>Number(isModel(b))-Number(isModel(a)));
    let next=0;
    try{
      primePage?.(items);
      await Promise.all(Array.from({length:Math.min(items.length,6)},async()=>{
        while(next<items.length && generation===token) {
          const i=order[next++];
          try{loaded[i]=await loadCard(items[i]);}
          catch(error){console.warn('Case card unavailable',error);}
        }
      }));
      if(generation!==token){
        for(const item of loaded)item?.model?.dispose();
        return;
      }
      const replacement=cardTray(loaded,renderer);
      tray?.dispose();tray=replacement;group.add(tray.group);
      tray.refresh(unavailable);
      page=index;
      return loaded.every(Boolean);
    }finally{
      if(generation===token){loading=false;onDirty();}
    }
  }
  return {
    group,pane,
    slotBounds(slot,camera,viewport){
      return project(new THREE.Vector3(slot.x,.12,slot.z),dx-.002,dz-.01,camera,viewport);
    },
    // The outline and contact patch follow the closed shell, excluding the carry handle.
    closedBounds:new THREE.Box3(new THREE.Vector3(-WIDTH/2,0,-DEPTH/2),
      new THREE.Vector3(WIDTH/2,HINGE+.042,DEPTH/2)),
    get page(){return page;},get pages(){return pageCount();},get loading(){return loading;},
    get cards(){return tray?.slots.map(slot=>slot.card) || [];},
    pick(ray){return !loading && tray?.pick(ray);},
    refreshHeld(check){isHeld=check;tray?.refresh(unavailable);onDirty();},
    setLifted(index){
      lifted=index;tray?.refresh(unavailable);onDirty();
    },
    // The inspection camera looks along the bed normal. Project the real
    // print or model center at its own depth, including sideways sculptures.
    cardPose(index,camera,viewport){
      const slot=tray?.slots.find(item=>item.card.index===index);
      if(!slot)return null;
      return {...project(slot.center,slot.width,slot.height,camera,viewport),angle:slot.angle};
    },
    setOpen(t){
      catches.rotation.x=1.86*THREE.MathUtils.smoothstep(t,0,.17);
      hinge.rotation.x=-1.82*THREE.MathUtils.smoothstep(t,.1,1);
      onDirty();
    },
    setCards(items,loader,prime){
      cards=items.slice();loadCard=loader;primePage=prime;
      return display(Math.min(page,pageCount()-1));
    },
    step(direction){return display(THREE.MathUtils.euclideanModulo(requested+direction,pageCount()));},
  };
}
