import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import * as THREE from "../../vendor/three.module.min.js";

const app = readFileSync(new URL("../../app.js", import.meta.url), "utf8");
const surfaces = readFileSync(new URL("../../binder-surfaces.mjs", import.meta.url), "utf8");
function section(start, end) {
  const from = app.indexOf(start);
  const to = app.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from);
  return app.slice(from, to);
}

function binderContext() {
  const noop = () => {};
  const context = vm.createContext({
    THREE, WALLET_ROUTE_ADDRESS: "", clamp: THREE.MathUtils.clamp, binderPageCount: 12, binderTurn: 0,
    binderBendDirection: 1, binderTableViewProgress: 0, binderOuterFlipState: null,
    binderEvilTableSwapState: null, isBinderFocusView: () => false,
    binderPages: Array.from({ length: 12 }, (_, pageIndex) => ({ pageIndex, group: new THREE.Group() })),
    updateBinderShellTransforms: noop, updateBinderIntroNoteOpacity: noop, setBinderPageRenderOrder: noop,
    getBinderPageRenderOrder: noop, performance,
    applyBinderColumnBend: noop,
  });
  vm.runInContext([
    surfaces.replace('import * as THREE from "three";', "").replaceAll("export ", ""),
    section("const BINDER_COVER_BASE_COLOR =", "const BINDER_TABLE_COVER_RENDER_ORDER"),
    section("const BINDER_COVER_DEFAULT_COLOR_HEX =", "const BINDER_COVER_DEFAULT_TEXT_COLOR_HEX"),
    section("function createBinderCoverMaterial(", "// Bake shallow slopes"),
    section("const CARD_WIDTH =", "const INDIVIDUAL_CARD_WORLD_Y"),
    section("const BINDER_COLUMNS =", "const BINDER_ORDER_DRAG_THRESHOLD_PX"),
    section("const BINDER_CARD_WIDTH =", "const BINDER_TRADE_STICKER_TEXTURE_URL"),
    section("const BINDER_POCKET_PAD_X =", "const BINDER_COVER_OVERHANG"),
    section("const BINDER_PLASTIC_REST_OPACITY =", "const BINDER_TOP_PAGE_RENDER_ORDER"),
    section("function easeInOut(value)", "function getCardTexture("),
    section("function updateBinderPageTransforms()", "function applyBinderColumnBend("),
    section("function setBinderSheetOpacity(", "function setBinderCardStickerOpacity("),
    section("function createBinderColumnPivots(", "function addBinderCellToColumn("),
    section("function getBinderSleeveSurfaces()", "function getBinderCardGeometry("),
    section("function markBinderSheetLayer(", "function createBinderCard("),
    section("function getBinderCoverGrain()", "let binderGutterShadowTexture"),
    "let binderSleeveSurfaces, binderCoverGrain;",
    // Capture the viewer's actual dimensions without requesting a browser canvas.
    "createSleeveSurfaces = layout => layout;",
    "this.layout = getBinderSleeveSurfaces();",
    "this.hingeZ = BINDER_HINGE_Z;",
    "this.holeRadius = HOLE_RADIUS;",
  ].join("\n"), context);
  return context;
}

test("each punched opening clears the wire through a complete turn and both stacks", () => {
  const viewer = binderContext();
  const { ringYs } = viewer.layout;
  const strip = new THREE.Mesh(viewer.createBindingGeometry(viewer.layout),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const hardware = viewer.createBinderHardware(ringYs, viewer.layout.height);
  const rings = hardware.group.children.filter(mesh => mesh.material === hardware.steel);
  assert.equal(rings.length, 3);
  const ray = new THREE.Raycaster();
  function hitsPlastic(x, y) {
    ray.set(new THREE.Vector3(x, y, 1), new THREE.Vector3(0, 0, -1));
    return ray.intersectObject(strip).length > 0;
  }
  for (const ring of rings) {
    const { path, radius } = ring.geometry.parameters;
    const y = ring.position.y;
    const x = path.getPoint(0.25).x;
    assert.equal(hitsPlastic(x, y), false);
    assert.equal(hitsPlastic(x, y + 0.10), true);
    assert.equal(hitsPlastic(x, y - 0.10), true);
    assert.equal(hitsPlastic(x - 0.10, y), true);
    assert.equal(hitsPlastic(x + 0.10, y), true);
    const wire = path.getSpacedPoints(480);
    for (let frame = 0; frame <= 40; frame++) {
      viewer.binderTurn = 6 + frame / 40;
      viewer.updateBinderPageTransforms();
      for (const { group } of viewer.binderPages) {
        if (!group.visible) continue;
        const hole = new THREE.Vector3(x, 0, 0).applyQuaternion(group.quaternion);
        hole.z += group.position.z - viewer.hingeZ;
        const clearance = Math.min(...wire.map(p => p.distanceTo(hole))) + radius;
        assert.ok(clearance < viewer.holeRadius, `wire outside opening at turn ${viewer.binderTurn}`);
      }
    }
  }
});

test("both faces of binder cards use the source colors without lighting or tone mapping", () => {
  const viewer = binderContext();
  Object.assign(viewer, {
    CARDS: [{}], binderCardMeshes: [], binderCardMeshByPosition: new Map(),
    getBinderCardGeometry: () => new THREE.PlaneGeometry(),
    getBinderCardStickerKinds: () => [], syncFixedClearBinderStickerLayout() {},
    applyBinderCardAspectFit() {}, getCachedBackTexture: () => null, prepareTextureForImmediateDisplay() {},
  });
  vm.runInContext([
    section("const BINDER_CARD_PLACEHOLDER_OPACITY =", "const BINDER_LOADING_RING_RADIUS"),
    section("function configureDisplayTexture(", "async function loadBinderDisplayTexture("),
    section("function createCardFaceMaterial(", "function createCardSwapEffectMeshes("),
    section("function createBinderCard(", "function getLoadedCardTextureDimensions("),
  ].join("\n"), viewer);
  const texture = viewer.configureDisplayTexture(new THREE.Texture());
  assert.equal(texture.colorSpace, THREE.SRGBColorSpace);
  const front = viewer.createBinderCard(texture, 0, 1, 0, { textureLoaded: true });
  const reverse = viewer.createBinderBackCard(texture, 0, -1, 1, 0);
  for (const { material } of [front, reverse]) {
    assert.equal(material.map, texture);
    assert.equal(material.isMeshBasicMaterial, true);
    assert.equal(material.color.getHex(), 0xffffff);
    assert.equal(material.toneMapped, false);
    assert.equal(material.opacity, 1);
    assert.ok(material.transparent && !material.depthWrite && !material.depthTest);
  }
});

test("the sleeve fades on both stacks are gradual and retrace a reversed drag", () => {
  const viewer = binderContext();
  const materials = { strip: new THREE.MeshBasicMaterial(), plastic: new THREE.MeshBasicMaterial() };
  for (const page of viewer.binderPages) {
    const pivots = viewer.createBinderColumnPivots(page.group);
    viewer.addBinderPageSheets(page.group, pivots, materials);
    page.sheetMeshes = viewer.collectBinderSheetMeshes(page.group);
    assert.equal(page.sheetMeshes.length, 7);
  }
  const sample = (frame, direction) => {
    viewer.binderTurn = 6 + frame / 50;
    viewer.binderBendDirection = direction;
    viewer.updateBinderPageTransforms();
    const film = viewer.binderPages[6].sheetMeshes.find(mesh => mesh.userData.binderPocketFilm);
    if (frame === 0 || frame === 50) assert.ok(film.material.uniforms.uTurn.value < 1e-8);
    if (frame === 25) assert.equal(film.material.uniforms.uTurn.value, 1);
    return viewer.binderPages.slice(5, 8).map(page => [
      page.cardOpacity, ...page.sheetMeshes.map(mesh => mesh.material.opacity),
    ]);
  };
  for (const focused of [false, true]) {
    viewer.isBinderFocusView = () => focused;
    const forward = Array.from({ length: 51 }, (_, frame) => sample(frame, 1));
    for (const [card, ...sleeve] of [forward[0][2], forward[50][0]]) {
      assert.ok(card > 0 && card < 0.2);
      assert.ok(sleeve.every(opacity => opacity === 0));
    }
    assert.ok(viewer.binderPages[5].sheetMeshes.every(mesh => !mesh.visible));
    assert.equal(viewer.binderPages[4].group.visible, false);
    assert.equal(viewer.binderPages[9].group.visible, false);
    assert.ok(forward.every(([, active]) => active[0] === 1));
    for (const page of [0, 2]) {
      assert.ok(forward[25][page].every(opacity => opacity > 0));
    }
    for (let frame = 50; frame >= 0; frame--) {
      const reverse = sample(frame, -1);
      assert.deepEqual(reverse, forward[frame]);
      if (!frame) continue;
      for (const [page, layers] of forward[frame].entries()) {
        layers.forEach((opacity, layer) => {
          const change = opacity - forward[frame - 1][page][layer];
          assert.ok(Math.abs(change) < 0.045);
          if (page === 0) assert.ok(change <= 0);
          if (page === 2) assert.ok(change >= 0);
        });
      }
    }
  }
});

test("cover grain uses filtered shallow normals and low contrast across both palettes", () => {
  const viewer = binderContext();
  const grain = viewer.getBinderCoverGrain();
  assert.equal(viewer.getBinderCoverGrain(), grain);
  for (const texture of Object.values(grain)) {
    assert.ok(texture.generateMipmaps);
    assert.equal(texture.minFilter, THREE.LinearMipmapLinearFilter);
    assert.ok(texture.anisotropy > 1);
  }
  for (const map of [grain.dark, grain.light]) {
    const values = map.image.data.filter((_, index) => index % 4 === 0);
    assert.ok(Math.max(...values) - Math.min(...values) <= 8);
  }
  const defaultCover = viewer.createBinderCoverMaterial(null, true);
  const customCover = viewer.createBinderCoverMaterial({ baseColor: "#558866" });
  const pickedUp = viewer.createBinderCoverMaterial();
  assert.equal(pickedUp.color.getHexString(), "11100d");
  assert.equal(pickedUp.map, defaultCover.map);
  assert.equal(pickedUp.normalMap, defaultCover.normalMap);
  assert.equal(pickedUp.specularIntensityMap, grain.normal);
  assert.equal(defaultCover.map, grain.dark);
  assert.equal(customCover.emissiveMap, grain.light);
  assert.equal(customCover.emissive.getHexString(), "558866");
  for (const material of [defaultCover, customCover]) {
    assert.equal(material.specularIntensityMap, grain.normal);
    assert.ok(material.specularIntensity > 0 && material.specularIntensity < 0.5);
    assert.equal(material.normalMap, grain.normal);
    assert.ok(material.normalScale.x > 0 && material.normalScale.x <= 0.1);
    assert.equal(material.normalScale.x, material.normalScale.y);
  }
});

test("side binders fade as a single layer behind the active book", () => {
  const table = new THREE.Group(), active = new THREE.Group(), sides = new THREE.Group();
  const book = new THREE.Group();
  sides.add(book);
  const passes = [];
  const viewer = vm.createContext({
    THREE, showroomPickupActive: false, binderScene: new THREE.Scene(), binderCamera: new THREE.PerspectiveCamera(),
    binderTableGroup: table, binderActivePlacementRoot: active, binderEvilTableSetRoot: sides,
    binderEvilTableEntries: [{ group: book }], binderEvilTableSetOpacity: 0, binderSideFadeLayer: null,
    getEvilBinderTableSetBaseOpacity: () => 0.5,
    binderRenderer: {
      domElement: { width: 720, height: 480 },
      render() { passes.push([table.visible, active.visible, sides.visible, viewer.binderSideFadeLayer.visible]); },
      copyFramebufferToTexture(texture) { passes.push(texture.image.width); },
    },
  });
  vm.runInContext(section("function applyEvilBinderTableSetVisibility()", "function canStartEvilBinderTableSwap()"), viewer);
  viewer.applyEvilBinderTableSetVisibility();
  viewer.renderBinderFrame();
  assert.deepEqual(passes, [[false, false, true, false], 720, [true, true, false, true]]);
  const fade = viewer.binderSideFadeLayer;
  assert.equal(fade.material.uniforms.uOpacity.value, 0.5);
  assert.equal(fade.material.premultipliedAlpha, true);
  assert.equal(fade.visible, false);
  assert.equal(sides.visible, true);
  viewer.binderRenderer.copyFramebufferToTexture = () => { throw new Error("copy failed"); };
  assert.throws(() => viewer.renderBinderFrame(), /copy failed/);
  assert.ok(table.visible && active.visible && sides.visible && !fade.visible);
  viewer.binderEvilTableSetOpacity = 1;
  viewer.renderBinderFrame();
  assert.deepEqual(passes.at(-1), [true, true, true, false]);
});

test("table shadows stay on the wood through flips and line up after side swaps", () => {
  const viewer = binderContext();
  const active = new THREE.Group();
  const root = new THREE.Group();
  root.position.y = 0.84;
  const side = { group: new THREE.Group(), slot: 1, baseX: 6.45, baseY: root.position.y, baseZ: 0 };
  Object.assign(viewer, {
    binderRoot: root, binderActivePlacementRoot: active, binderEvilTableEntries: [side],
    binderDefaultCameraPosition: new THREE.Vector3(0, 0.24, 12), binderEvilTableSetOpacity: 1,
    binderEvilTableSwapState: { selectedEntry: side, startedAt: 0, duration: 100, committing: true },
    applyEvilBinderTableSetVisibility() {},
  });
  vm.runInContext([
    section("const BINDER_COVER_OVERHANG =", "const BINDER_TABLE_SURFACE_TEXTURE_URL"),
    section("const BINDER_TABLE_Y =", "const BINDER_COVER_BASE_COLOR"),
    section("const BINDER_EVIL_TABLE_SIDE_X =", "const BINDER_EVIL_TABLE_SWAP_STORAGE_KEY"),
    section("function easeInOutCubic(", "function easeOutCubic("),
    section("function updateEvilBinderTableSwap(", "function resetEvilBinderTableSwap("),
    section("function createBinderTableShadows(", "function updateBinderItems("),
    section("function updateBinderRootHorizontalCentering(", "function setBinderClosingShellLayer("),
    "this.binderShellState = { coverWidth: BINDER_COVER_OUTER_X - BINDER_COVER_SPINE_WIDTH / 2,",
    "  coverHeight: BINDER_PAGE_HEIGHT + BINDER_COVER_VERTICAL_OVERHANG };",
  ].join("\n"), viewer);
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(14, 8));
  const { mesh, update } = viewer.createBinderTableShadows(surface);
  assert.equal(mesh.geometry, surface.geometry);
  assert.equal(mesh.material.depthWrite, false);
  const { uBounds: { value: boxes }, uWeights: { value: weights } } = mesh.material.uniforms;
  viewer.updateBinderRootHorizontalCentering(-1, 1);
  viewer.updateEvilBinderTableSwap(0);
  update(-1, 1);
  assert.equal(mesh.visible, false);
  viewer.binderTableViewProgress = 1;
  update(-1, 1);
  assert.equal(mesh.visible, true);
  const centerBox = boxes[0].clone();
  const sideBox = boxes[2].clone();
  assert.equal(weights[0].x, 1);
  assert.ok(weights[0].equals(weights[2]));
  for (const progress of [0.49, 0.5, 0.51]) {
    viewer.binderOuterFlipState = { progress };
    root.position.z = 2.9 * Math.sin(progress * Math.PI);
    update(progress < 0.5 ? -1 : 1, 1);
    assert.equal(boxes[0].x, centerBox.x);
    assert.equal(boxes[0].y, centerBox.y);
    assert.ok(weights[0].x < 0.15);
    assert.equal(weights[2].x, 1);
  }
  viewer.binderOuterFlipState = null;
  root.position.z = 0;
  viewer.updateEvilBinderTableSwap(50);
  update(-1, 1);
  assert.ok(weights[2].x < weights[0].x && weights[0].x < 1);
  viewer.updateEvilBinderTableSwap(100);
  update(-1, 1);
  assert.ok(boxes[0].clone().sub(sideBox).length() < 1e-6);
  assert.ok(boxes[2].clone().sub(centerBox).length() < 1e-6);
  side.group.visible = false;
  update(-1, 1);
  assert.equal(weights[2].x, 0);
});
