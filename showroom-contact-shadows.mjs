import * as THREE from 'three';

// Soft contact shadows that ground objects on the showroom tabletops. One
// instanced quad per object: a single draw call, left out of the floor reflection.
export function createContactShadows({scene,onChange=()=>{},capacity=512,tableTop=.8337}) {
  const size=128,inner=86,canvas=document.createElement('canvas');canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d'),image=ctx.createImageData(size,size);
  // Alpha falls off with distance from the object's footprint (the inner box).
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const dx=Math.max(0,Math.abs(x+.5-size/2)-inner/2),dy=Math.max(0,Math.abs(y+.5-size/2)-inner/2);
    const falloff=Math.max(0,1-Math.hypot(dx,dy)/((size-inner)/2));
    image.data[(y*size+x)*4+3]=Math.round(255*falloff*falloff);
  }
  ctx.putImageData(image,0,0);
  const texture=new THREE.CanvasTexture(canvas);
  const mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({map:texture,color:0x000000,transparent:true,opacity:.6,depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}),capacity);
  mesh.count=0;mesh.frustumCulled=false;mesh.renderOrder=1;mesh.name='showroom-contact-shadows';
  mesh.userData.excludeFloorReflection=true;scene.add(mesh);
  const matrices=[],bounds=new THREE.Box3(),hidden=new THREE.Matrix4().makeScale(0,0,0);
  const spread=size/inner,rotation=new THREE.Quaternion();
  const place=(matrix,object)=>{
    object.updateMatrixWorld(true);bounds.setFromObject(object);
    if(bounds.isEmpty())return false;
    matrix.compose(
      new THREE.Vector3((bounds.min.x+bounds.max.x)/2,tableTop,(bounds.min.z+bounds.max.z)/2),rotation,
      new THREE.Vector3((bounds.max.x-bounds.min.x)*spread,1,(bounds.max.z-bounds.min.z)*spread));
    return true;
  };
  const write=(index,matrix)=>{mesh.setMatrixAt(index,matrix);mesh.instanceMatrix.needsUpdate=true;onChange();};
  return {
    mesh,
    // Returns a handle for show()/move(), or -1 when the object has no size yet.
    add(object){
      if(mesh.count>=capacity)return -1;
      const matrix=new THREE.Matrix4();
      if(!place(matrix,object))return -1;
      const index=mesh.count++;matrices[index]=matrix;write(index,matrix);return index;
    },
    move(index,object){if(index>=0&&matrices[index]&&place(matrices[index],object))write(index,matrices[index]);},
    show(index,visible){if(index>=0&&matrices[index])write(index,visible?matrices[index]:hidden);},
  };
}
