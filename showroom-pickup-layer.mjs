// Draw a moving binder after the world with a fresh depth buffer. Its own
// covers/pages still depth-test normally, unlike disabling depth on materials.
export function createShowroomPickupLayer({ scene, renderer, lights }) {
  const foreground = scene.clone(false);
  foreground.background = null;
  const lighting = lights.map(source => {
    const copy = source.clone();
    foreground.add(copy);
    if (copy.target) foreground.add(copy.target);
    return { source, copy };
  });
  let moving = null;
  return {
    begin(object) {
      if (moving) throw new Error('A binder pickup is already active');
      const parent = object.parent;
      foreground.attach(object);
      moving = object;
      let finished = false;
      return () => {
        if (finished) return;
        finished = true;
        if (parent) parent.attach(object);
        else foreground.remove(object);
        moving = null;
      };
    },
    render(drawWorld, camera) {
      drawWorld();
      if (!moving?.visible) return;
      foreground.environment = scene.environment;
      foreground.fog = scene.fog;
      for (const { source, copy } of lighting) {
        copy.color.copy(source.color);
        copy.intensity = source.intensity;
        if (copy.groundColor) copy.groundColor.copy(source.groundColor);
      }
      const autoClear = renderer.autoClear;
      try {
        renderer.autoClear = false;
        // Keep the finished room color, discard table depth and doorway stencil.
        renderer.clear(false, true, true);
        renderer.render(foreground, camera);
      } finally {
        renderer.autoClear = autoClear;
      }
    },
  };
}

// Draw the same moving shell under the viewer's actual lights and exposure.
// Both passes share a projection while they crossfade. Once the room pass is
// gone we can narrow the lens, keeping the front cover at the same screen size.
export function createPickupView(THREE, model, roomCamera, viewer) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(roomCamera.fov, roomCamera.aspect, .01, 100);
  const face = model.getObjectByName('showroom-front-cover');
  const center = new THREE.Vector3();
  const lights = viewer.scene.children.filter(child => child.isLight).map(source => {
    const light = source.clone();
    scene.add(light);
    return {source, light};
  });
  const shade = model.userData.showroomCoverShade;
  const covers = new Map(shade.materials.map(({material,originalColor,originalEmissive}) => {
    const held = material.clone();
    held.color.copy(originalColor);
    held.emissive.copy(originalEmissive);
    held.specularIntensity = 1;
    held.specularColor.set(0xffffff);
    return [material, held];
  }));
  // Share geometry, grain and artwork without cloning circular binder metadata.
  const meshes = [];
  model.traverse(source => {
    if (!source.isMesh) return;
    const material = covers.get(source.material) || source.material;
    const mesh = source.isInstancedMesh
      ? new THREE.InstancedMesh(source.geometry, material, source.count)
      : new THREE.Mesh(source.geometry, material);
    if (source.isInstancedMesh) {
      mesh.instanceMatrix.copy(source.instanceMatrix);
      mesh.instanceColor = source.instanceColor?.clone() || null;
    }
    mesh.renderOrder = source.renderOrder;
    mesh.matrixAutoUpdate = false;
    meshes.push({source,mesh});
    scene.add(mesh);
  });
  return {
    render() {
      const progress = ((shade.scale ?? shade.restScale) - shade.restScale) / (1 - shade.restScale);
      const opacity = THREE.MathUtils.smoothstep(progress, .14, .72);
      viewer.renderer.domElement.style.opacity = String(opacity);
      if (!opacity) return false;
      scene.environment = viewer.scene.environment;
      scene.environmentIntensity = viewer.scene.environmentIntensity;
      for (const {source,light} of lights) light.intensity = source.intensity;
      camera.aspect = roomCamera.aspect;
      camera.fov = THREE.MathUtils.lerp(roomCamera.fov, viewer.fov, THREE.MathUtils.smoothstep(progress,.72,1));
      camera.updateProjectionMatrix();
      roomCamera.updateMatrixWorld();
      model.updateWorldMatrix(true,true);
      const view = roomCamera.matrixWorldInverse;
      const z = center.setFromMatrixPosition(face.matrixWorld).applyMatrix4(view).z;
      const dz = z * (camera.projectionMatrix.elements[5] / roomCamera.projectionMatrix.elements[5] - 1);
      for (const {source,mesh} of meshes) {
        mesh.visible = source.visible;
        mesh.matrix.multiplyMatrices(view,source.matrixWorld);
        mesh.matrix.elements[14] += dz;
        mesh.matrixWorldNeedsUpdate = true;
      }
      viewer.renderer.render(scene,camera);
      return opacity === 1;
    },
    finish() {
      for (const material of covers.values()) material.dispose();
      for (const {mesh} of meshes) if (mesh.isInstancedMesh) mesh.dispose();
      viewer.finish();
    },
  };
}
