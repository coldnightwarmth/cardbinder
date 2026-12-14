import * as THREE from 'three';

// Contact shadows that ground objects on the showroom tabletops. One instanced
// quad per object: a single draw call, left out of the floor reflection.
//
// A thin object lying on a table under one high light does not have a halo. It
// has two things: a tight dark line where it meets the surface, and a short,
// soft shadow on the side facing away from the light. Each quad is fitted to
// the object's own rotated footprint and shades those two terms from the
// distance to that footprint, so nothing spills past the lit edges.
//
// `lift` (0 at rest, 1 gone) follows an object as it is picked up: the cast
// shadow slides out, widens and fades the way a real one does, and comes back
// the same way when the object lands.
const MARGIN=.11;        // metres of quad around the footprint, room for the shadow at full lift
const CONTACT=.014;      // reach of the contact line
const CAST_SOFT=.022;    // penumbra width at rest

export function createContactShadows({scene,light=new THREE.Vector3(-3,9,4),onChange=()=>{},capacity=512,tableTop=.8337}) {
  const geometry=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
  const footprints=new THREE.InstancedBufferAttribute(new Float32Array(capacity*4),4);  // half extents, light offset per metre of height
  const lifts=new THREE.InstancedBufferAttribute(new Float32Array(capacity).fill(1),1);
  lifts.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('footprint',footprints);geometry.setAttribute('lift',lifts);
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,fog:true,toneMapped:false,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,
    uniforms:THREE.UniformsUtils.merge([THREE.UniformsLib.fog,{margin:{value:MARGIN},contact:{value:CONTACT},castSoft:{value:CAST_SOFT}}]),
    vertexShader:`
      attribute vec4 footprint;attribute float lift;
      uniform float margin;
      varying vec2 vLocal;varying vec4 vFootprint;varying float vLift;
      #include <fog_pars_vertex>
      void main(){
        // Metres from the footprint's centre, in its own rotated frame.
        vec3 corner=position;corner.xz*=2.*(footprint.xy+margin);
        vLocal=corner.xz;vFootprint=footprint;vLift=lift;
        vec4 mvPosition=viewMatrix*modelMatrix*instanceMatrix*vec4(corner,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      uniform float contact;uniform float castSoft;
      varying vec2 vLocal;varying vec4 vFootprint;varying float vLift;
      #include <fog_pars_fragment>
      float outside(vec2 point,vec2 halfSize){vec2 d=abs(point)-halfSize;return length(max(d,0.))+min(max(d.x,d.y),0.);}
      void main(){
        float rest=1.-vLift;
        // Where the object meets the table: tight, all the way round, gone as soon as it lifts.
        float line=(1.-smoothstep(0.,contact,outside(vLocal,vFootprint.xy)))*.5*rest*rest*rest;
        // The cast shadow: the footprint pushed away from the light by the object's
        // height (a few centimetres of binder at rest, more as it rises).
        float height=.034+vLift*.2;
        float thrown=(1.-smoothstep(0.,castSoft+vLift*.07,outside(vLocal-vFootprint.zw*height,vFootprint.xy)))*.44*rest*rest;
        float alpha=max(line,thrown);
        if(alpha<.004)discard;
        gl_FragColor=vec4(0.,0.,0.,alpha);
        #include <fog_fragment>
      }`,
  });
  const mesh=new THREE.InstancedMesh(geometry,material,capacity);
  mesh.count=0;mesh.frustumCulled=false;mesh.renderOrder=1;mesh.name='showroom-contact-shadows';
  mesh.userData.excludeFloorReflection=true;scene.add(mesh);
  // Horizontal shadow travel per metre of height, pointing away from the light.
  const travel=new THREE.Vector2(-light.x,-light.z).divideScalar(Math.max(.001,light.y));
  const local=new THREE.Box3(),saved=new THREE.Matrix4(),world=new THREE.Matrix4(),corner=new THREE.Vector3();
  const axisA=new THREE.Vector3(),axisB=new THREE.Vector3(),axisC=new THREE.Vector3();
  const matrix=new THREE.Matrix4(),position=new THREE.Vector3(),quaternion=new THREE.Quaternion(),scale=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
  // Fit a rotated rectangle to the object's footprint on the table.
  function place(index,object,footprint) {
    object.updateMatrixWorld(true);world.copy(object.matrixWorld);
    // A carrying handle can extend far beyond the actual contact patch.
    if(footprint)local.copy(footprint);
    else {
      // Bounds in the object's own frame: measure it with its transform set aside.
      saved.copy(object.matrix);const auto=object.matrixAutoUpdate,parent=object.parent;
      object.matrixAutoUpdate=false;object.matrix.identity();object.parent=null;object.updateMatrixWorld(true);
      local.setFromObject(object);
      object.parent=parent;object.matrix.copy(saved);object.matrixAutoUpdate=auto;object.updateMatrixWorld(true);
    }
    if(local.isEmpty())return false;
    // The local axis that lies longest along the table sets the rectangle's direction.
    world.extractBasis(axisA,axisB,axisC);
    const size=local.getSize(corner).clone();
    const along=[axisA,axisB,axisC].map((axis,i)=>Math.hypot(axis.x,axis.z)*size.getComponent(i));
    const main=[axisA,axisB,axisC][along.indexOf(Math.max(...along))];
    const yaw=Math.atan2(-main.z,main.x),cos=Math.cos(yaw),sin=Math.sin(yaw);
    let minU=Infinity,maxU=-Infinity,minV=Infinity,maxV=-Infinity;
    for(let i=0;i<8;i++){
      corner.set(i&1?local.max.x:local.min.x,i&2?local.max.y:local.min.y,i&4?local.max.z:local.min.z).applyMatrix4(world);
      const u=corner.x*cos-corner.z*sin,v=corner.x*sin+corner.z*cos;
      minU=Math.min(minU,u);maxU=Math.max(maxU,u);minV=Math.min(minV,v);maxV=Math.max(maxV,v);
    }
    const halfU=(maxU-minU)/2,halfV=(maxV-minV)/2,centreU=(minU+maxU)/2,centreV=(minV+maxV)/2;
    position.set(centreU*cos+centreV*sin,tableTop,-centreU*sin+centreV*cos);
    quaternion.setFromAxisAngle(up,yaw);scale.set(1,1,1);
    mesh.setMatrixAt(index,matrix.compose(position,quaternion,scale));
    // The light's direction, turned into the rectangle's frame.
    footprints.setXYZW(index,halfU,halfV,travel.x*cos-travel.y*sin,travel.x*sin+travel.y*cos);
    mesh.instanceMatrix.needsUpdate=true;footprints.needsUpdate=true;
    return true;
  }
  const setLift=(index,lift)=>{
    if(!(index>=0)||index>=mesh.count)return;
    const value=Math.min(1,Math.max(0,lift));
    if(Math.abs(lifts.getX(index)-value)<1e-4)return;
    lifts.setX(index,value);lifts.needsUpdate=true;onChange();
  };
  return {
    mesh,
    // Returns a handle for setLift()/move(), or -1 when the object has no size yet.
    add(object,footprint){
      if(mesh.count>=capacity)return -1;
      const index=mesh.count;
      if(!place(index,object,footprint))return -1;
      mesh.count++;lifts.setX(index,0);lifts.needsUpdate=true;onChange();return index;
    },
    move(index,object){if(index>=0&&index<mesh.count&&place(index,object))onChange();},
    setLift,
    show(index,visible){setLift(index,visible?0:1);},
  };
}
