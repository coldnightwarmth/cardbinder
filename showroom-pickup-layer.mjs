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

// Draw one opaque shell from table to viewer. Only the light contributions,
// exposure and finish change as it travels, never the opacity of the canvas.
export function createPickupView(THREE, model, roomCamera, viewer, room) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(roomCamera.fov, roomCamera.aspect, .01, 100);
  const face = model.getObjectByName('showroom-front-cover');
  const center = new THREE.Vector3();
  const addLight = source => {
    const light = source.clone();
    scene.add(light);
    return {source, light};
  };
  const roomLights = room.lights.map(addLight);
  const viewerLights = viewer.scene.children.filter(child => child.isLight).map(addLight);
  const environment = new THREE.Quaternion(), identity = new THREE.Quaternion();
  const white = new THREE.Color(0xffffff);
  const shade = model.userData.showroomCoverShade;
  const covers = new Map(shade.materials.map(({material}) => [material, material.clone()]));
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
      const blend = THREE.MathUtils.smoothstep(progress, .14, .72);
      roomCamera.updateMatrixWorld();
      const view = roomCamera.matrixWorldInverse;
      // Meshes are in camera space. Bring the floor lights into that same
      // space so the highlights still come from the room as the book lifts.
      for (const {source,light} of roomLights) {
        light.position.copy(source.position).transformDirection(view);
        light.intensity = source.intensity * (1 - blend);
      }
      for (const {source,light} of viewerLights) light.intensity = source.intensity * blend;
      scene.environment = viewer.scene.environment;
      scene.environmentIntensity = THREE.MathUtils.lerp(room.scene.environmentIntensity,viewer.scene.environmentIntensity,blend);
      // Both contexts use RoomEnvironment. Rotate the viewer's own map from
      // room space to studio space (r165 negates the sampling angles).
      environment.copy(roomCamera.quaternion).slerp(identity,blend);
      const rotation = scene.environmentRotation.setFromQuaternion(environment);
      rotation.set(-rotation.x,-rotation.y,-rotation.z);
      for (const [source,held] of covers) {
        held.color.copy(source.color);
        held.emissive.copy(source.emissive);
        // Phones omit the studio map, and it can still be warming up on a
        // first lift. Match the room's soft reflected fill until it fades.
        if (!scene.environment && held.emissiveIntensity > 0) {
          held.emissive.addScalar(.02 * (1 - blend) / held.emissiveIntensity);
        }
        held.specularIntensity = THREE.MathUtils.lerp(source.specularIntensity,1,blend);
        held.specularColor.copy(source.specularColor).lerp(white,blend);
      }
      // Keep the projected front cover size fixed as the lens narrows.
      camera.aspect = roomCamera.aspect;
      camera.fov = THREE.MathUtils.lerp(roomCamera.fov, viewer.fov, THREE.MathUtils.smoothstep(progress,.72,1));
      camera.updateProjectionMatrix();
      model.updateWorldMatrix(true,true);
      const z = center.setFromMatrixPosition(face.matrixWorld).applyMatrix4(view).z;
      const dz = z * (camera.projectionMatrix.elements[5] / roomCamera.projectionMatrix.elements[5] - 1);
      for (const {source,mesh} of meshes) {
        mesh.visible = source.visible;
        mesh.matrix.multiplyMatrices(view,source.matrixWorld);
        mesh.matrix.elements[14] += dz;
        mesh.matrixWorldNeedsUpdate = true;
      }
      const exposure = viewer.renderer.toneMappingExposure;
      try {
        viewer.renderer.toneMappingExposure = THREE.MathUtils.lerp(room.renderer.toneMappingExposure,exposure,blend);
        viewer.renderer.render(scene,camera);
      } finally {
        viewer.renderer.toneMappingExposure = exposure;
      }
    },
    finish() {
      for (const material of covers.values()) material.dispose();
      for (const {mesh} of meshes) if (mesh.isInstancedMesh) mesh.dispose();
      viewer.finish();
    },
  };
}
