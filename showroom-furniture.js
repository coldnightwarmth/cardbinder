import * as THREE from 'three';
import { CHAIR_SCALE } from './showroom-layout.mjs?v=collection-rows-5';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';

const V = THREE.Vector3;
export const finish = (color, metalness, roughness) => new THREE.MeshStandardMaterial({color,metalness,roughness});

function outline(w,h,r) {
  const x=w/2,y=h/2,s=new THREE.Shape();
  s.moveTo(-x+r,-y);s.lineTo(x-r,-y);s.quadraticCurveTo(x,-y,x,-y+r);
  s.lineTo(x,y-r);s.quadraticCurveTo(x,y,x-r,y);s.lineTo(-x+r,y);
  s.quadraticCurveTo(-x,y,-x,y-r);s.lineTo(-x,-y+r);s.quadraticCurveTo(-x,-y,-x+r,-y);
  return s;
}

// Extrude a horizontal panel or an actual hollow frame. Dimensions include the bevel.
export function panel(width,depth,height,radius,bevel,rail=0) {
  const shape=outline(width-bevel*2,depth-bevel*2,radius-bevel);
  if(rail)shape.holes.push(outline(width-2*(rail-bevel),depth-2*(rail-bevel),Math.max(.002,radius-rail+bevel)));
  const geo=new THREE.ExtrudeGeometry(shape,{depth:height-2*bevel,steps:1,curveSegments:5,
    bevelEnabled:!!bevel,bevelSize:bevel,bevelThickness:bevel,bevelSegments:3});
  return geo.translate(0,0,bevel-height/2).rotateX(-Math.PI/2);
}

// Bake static details together. Moving subassemblies have their own batch.
export function assembly() {
  const parts=new Map();
  function add(geometry,material,x=0,y=0,z=0) {
    if(!parts.has(material))parts.set(material,[]);
    const g=geometry.index?geometry.toNonIndexed():geometry;
    if(g!==geometry)geometry.dispose();
    parts.get(material).push(g.translate(x,y,z));
  }
  function box(w,h,d,m,x,y,z) {add(new THREE.BoxGeometry(w,h,d),m,x,y,z);}
  function rod(a,b,r,m,n=12) {
    const axis=new V(...b).sub(new V(...a)),mid=new V(...a).lerp(new V(...b),.5);
    const g=new THREE.CylinderGeometry(r,r,axis.length(),n);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0,1,0),axis.normalize()));
    add(g,m,mid.x,mid.y,mid.z);
  }
  function bent(points,r,m,segments=32) {
    const path=new THREE.CatmullRomCurve3(points.map(p=>new V(...p)));
    add(new THREE.TubeGeometry(path,segments,r,12,false),m);
  }
  function build(name) {
    const group=new THREE.Group();group.name=name;
    for(const [material,list] of parts) {
      const geometry=mergeGeometries(list,false);
      for(const part of list)part.dispose();
      const mesh=new THREE.Mesh(geometry,material);
      mesh.matrixAutoUpdate=false;group.add(mesh);
    }
    return group;
  }
  return {add,box,rod,bent,build};
}

// A pressed-steel folding chair in its deployed position. +Z faces the table.
// The long front rails continue into the back hoop. The rear legs pivot inside them.
export function createFoldingChair() {
  const {add,box,rod,bent,build}=assembly();
  const enamel=finish(0x141619,.55,.285),steel=finish(0x414349,.76,.32);
  const vinyl=finish(0x0d0f12,.32,.48),rubber=finish(0x090a0c,.04,.77);
  vinyl.envMapIntensity=.46;
  // The seat is .257 from center to edge. Both tubes and the hinge
  // barrels sit outboard, with the rear tube just inside the main hoop.
  const outer=.302,inner=.273,hingeY=.492;
  const front=y=>.302-.555*y;
  const rear=y=>-.309+y*(front(hingeY)+.309)/hingeY;
  const shoulder=.898,radius=.148;
  const backZ=(x,y)=>front(y)-.025*(1-(x/outer)**2);
  const backPoint=(u,v,side)=>{
    const y=.817+v*.223;
    const arc=Math.max(0,y-shoulder);
    const x=u*(outer-.009-radius+Math.sqrt(radius*radius-arc*arc));
    const roll=Math.sin(v*Math.PI)*(1-u*u);
    return new V(x,y,backZ(x,y)+side*(.014+.009*roll));
  };
  for(const side of [-1,1]){
    const skin=new THREE.PlaneGeometry(2,1,28,14),p=skin.attributes.position;
    for(let i=0;i<p.count;i++){
      const v=backPoint(p.getX(i)*side,p.getY(i)+.5,side);
      p.setXYZ(i,v.x,v.y,v.z);
    }
    skin.computeVertexNormals();add(skin,enamel);
    const rim=new THREE.PlaneGeometry(2,1,28,1),edge=rim.attributes.position;
    for(let i=0;i<edge.count;i++){
      const v=backPoint(edge.getX(i)*side,(1-side)/2,edge.getY(i)*2);
      edge.setXYZ(i,v.x,v.y,v.z);
    }
    rim.computeVertexNormals();add(rim,enamel);
    const seam=new THREE.PlaneGeometry(2,1,1,14),sideEdge=seam.attributes.position;
    for(let i=0;i<sideEdge.count;i++){
      const v=backPoint(side,sideEdge.getY(i)+.5,-side*sideEdge.getX(i));
      sideEdge.setXYZ(i,v.x,v.y,v.z);
    }
    seam.computeVertexNormals();add(seam,enamel);
  }
  // A single bent tube from foot to foot. Keep both sides on a straight
  // line until the circular shoulders turn into the top of the backrest.
  const left=[.017,.47,.79,.86,shoulder].map(y=>[-outer,y]);
  for(let i=1;i<=8;i++){
    const angle=i*Math.PI/16;
    left.push([-outer+radius*(1-Math.cos(angle)),shoulder+radius*Math.sin(angle)]);
  }
  const arch=[...left,[0,shoulder+radius],...left.slice().reverse().map(([x,y])=>[-x,y])];
  bent(arch.map(([x,y])=>[x,y,backZ(x,y)]),.016,enamel,112);

  const cushion=panel(.514,.49,.061,.063,.019);
  const seat=cushion.attributes.position;
  for(let i=0;i<seat.count;i++){
    const x=seat.getX(i),z=seat.getZ(i);
    seat.setY(i,seat.getY(i)+.012*(x/.257)**2-.009*z);
  }
  add(cushion,vinyl,0,.483,.045);
  add(panel(.508,.477,.029,.052,.009),enamel,0,.454,.041);
  add(panel(.501,.466,.013,.05,.005),rubber,0,.467,.041);
  for(const s of [-1,1]){
    const x=s*outer,inside=s*inner;
    rod([inside,.018,rear(.018)],[inside,hingeY,rear(hingeY)],.0135,enamel);
    // The seat pivots on a stamped flange beneath the pan. The upper
    // fastener only joins the two rails, never extending over the vinyl.
    box(.029,.022,.244,enamel,s*.235,.434,.061);
    rod([s*.249,.428,.164],[s*.25,.304,rear(.304)],.01,enamel);
    for(const [y,z,from,to,r] of [
      [hingeY,front(hingeY),inner-.01,outer+.017,.0195],
      [.432,front(.432),.224,outer+.017,.019],
      [.428,.164,.229,.263,.014],
      [.304,rear(.304),.239,inner+.015,.016],
    ]){
      rod([s*from,y,z],[s*to,y,z],r,enamel);
      rod([s*to,y,z],[s*(to+.004),y,z],r*.55,steel);
    }
    for(const [side,line,r] of [[x,front,.02],[inside,rear,.018]]){
      rod([side,.01,line(.01)],[side,.061,line(.061)],r,rubber);
      rod([side,.057,line(.057)],[side,.065,line(.065)],r+.0005,enamel);
    }
  }
  for(const [span,y,line] of [[outer,.16,front],[inner,.14,rear],[inner,.304,rear]]){
    const pts=[[-span,-.045],[-span+.012,-.017],[-span+.04,0],[0,0],[span-.04,0],[span-.012,-.017],[span,-.045]];
    bent(pts.map(([x,dy])=>[x,y+dy,line(y+dy)]),.011,enamel,28);
  }
  return build('showroom-folding-chair');
}

// One instance per chair, with four draw calls shared across a nine-row
// stretch of floor. The first wallet block includes one additional fixed seat.
export function createChairInstaller(scene) {
  const chair=createFoldingChair(),chunks=new Map(),pose=new THREE.Object3D();
  pose.scale.setScalar(CHAIR_SCALE);
  return function install(side,row,chairs){
    if(!chairs.length)return;
    const key=side+':'+Math.floor(row/9);
    if(!chunks.has(key)){
      chunks.set(key,chair.children.map(part=>{
        const mesh=new THREE.InstancedMesh(part.geometry,part.material,side===-1 && row<9 ? 7 : 6);
        mesh.count=0;mesh.name=chair.name;mesh.matrixAutoUpdate=false;
        scene.add(mesh);return mesh;
      }));
    }
    const meshes=chunks.get(key);
    for(const {x,z,yaw} of chairs){
      pose.position.set(x,0,z);pose.rotation.y=yaw;pose.updateMatrix();
      for(const mesh of meshes)mesh.setMatrixAt(mesh.count++,pose.matrix);
    }
    for(const mesh of meshes){
      mesh.instanceMatrix.needsUpdate=true;
      mesh.computeBoundingBox();mesh.computeBoundingSphere();
    }
  };
}
