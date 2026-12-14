import * as THREE from "three";

// Each punch is one ring radius from the page pivot, so it travels over
// the crown of the wire as the sheet turns.
const RING_RADIUS = 0.19;
const HOLE_RADIUS = 0.076;
const WIRE_RADIUS = 0.024;
const STRIP_EDGE = 0.055;
const MOUNT_Z = -0.16;
const POCKET_LIP_OFFSET = 0.014;

function createRingGeometry() {
  const r = RING_RADIUS;
  const path = new THREE.CurvePath();
  const point = (x, z) => new THREE.Vector3(x, 0, z);
  // Two quarter circles at the top and two short curves returning into
  // the rail below the stack. The straight shanks accommodate extra leaves.
  const tangent = r * 0.5523;
  const foot = -0.111;
  path.add(new THREE.CubicBezierCurve3(
    point(0, r), point(tangent, r), point(r, tangent), point(r, 0),
  ));
  path.add(new THREE.LineCurve3(point(r, 0), point(r, foot)));
  path.add(new THREE.CubicBezierCurve3(
    point(r, foot), point(r, MOUNT_Z), point(r * 0.62, MOUNT_Z), point(0, MOUNT_Z),
  ));
  path.add(new THREE.CubicBezierCurve3(
    point(0, MOUNT_Z), point(-r * 0.62, MOUNT_Z), point(-r, MOUNT_Z), point(-r, foot),
  ));
  path.add(new THREE.LineCurve3(point(-r, foot), point(-r, 0)));
  path.add(new THREE.CubicBezierCurve3(
    point(-r, 0), point(-r, tangent), point(-tangent, r), point(0, r),
  ));
  const geometry = new THREE.TubeGeometry(path, 72, WIRE_RADIUS, 14, true);
  const position = geometry.attributes.position;
  const colors = [];
  for (let i = 0; i < position.count; i += 1) {
    const z = position.getZ(i);
    const join = Math.abs(position.getX(i)) < 0.006 && z > 0;
    const light = join ? 0.28 : 0.05 + 0.95 * THREE.MathUtils.smoothstep(z, -0.11, 0.11);
    colors.push(light, light, light);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

export function createBinderHardware(ringYs, height) {
  const group = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({
    color: 0x737679, metalness: 0.86, roughness: 0.34, envMapIntensity: 1.05,
    emissive: 0x151617, emissiveIntensity: 0.42, vertexColors: true, transparent: true,
  });
  const rail = new THREE.MeshStandardMaterial({
    color: 0x242220, metalness: 0.82, roughness: 0.5, envMapIntensity: 0.78,
    emissive: 0x040302, transparent: true,
  });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.2, height, 0.072, 12, 1, 1), rail);
  const p = bar.geometry.attributes.position;
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i);
    p.setZ(i, p.getZ(i) - 0.032 * (x / 0.1) ** 2);
  }
  bar.geometry.computeVertexNormals();
  bar.position.z = MOUNT_Z - 0.006;
  bar.renderOrder = 22;
  group.add(bar);
  const rivet = new THREE.SphereGeometry(0.046, 16, 8);
  for (const side of [-1, 1]) {
    const cap = new THREE.Mesh(rivet, rail);
    cap.scale.z = 0.46;
    cap.position.set(0, side * (height / 2 - 0.105), MOUNT_Z + 0.03);
    cap.renderOrder = 23;
    group.add(cap);
  }
  const wire = createRingGeometry();
  for (const y of ringYs) {
    const ring = new THREE.Mesh(wire, steel);
    ring.position.y = y;
    // After the translucent table covers and gutter shadow, before the
    // sleeves. Depth testing lets the wire pass through the actual openings.
    ring.renderOrder = 28;
    group.add(ring);
  }
  return { group, steel, rail };
}

function createBindingGeometry({ height, stripEnd, ringYs }) {
  const half = height / 2;
  const edge = STRIP_EDGE;
  const corner = 0.05;
  const shape = new THREE.Shape();
  shape.moveTo(stripEnd, -half);
  shape.lineTo(stripEnd, half);
  shape.lineTo(edge + corner, half);
  shape.quadraticCurveTo(edge, half, edge, half - corner);
  shape.lineTo(edge, -half + corner);
  shape.quadraticCurveTo(edge, -half, edge + corner, -half);
  shape.closePath();
  for (const y of ringYs) {
    const hole = new THREE.Path();
    hole.absarc(RING_RADIUS, y, HOLE_RADIUS, 0, 2 * Math.PI, true);
    shape.holes.push(hole);
  }
  const geometry = new THREE.ShapeGeometry(shape, 18);
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i += 1) {
    uv.setXY(i, (position.getX(i) - edge) / (stripEnd - edge), position.getY(i) / height + 0.5);
  }
  return geometry;
}

// Paint in page units. The small specular ridges and heat welds are filtered
// with the film instead of drawing subpixel lines over every layer.
function filmTexture(width, height, pixels, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = pixels;
  canvas.height = 2048;
  const ctx = canvas.getContext("2d");
  ctx.scale(canvas.width / width, canvas.height / height);
  draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  return texture;
}

function stroke(ctx, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function bindingTexture({ height, stripEnd, ringYs }) {
  const w = stripEnd - STRIP_EDGE;
  const texture = filmTexture(w, height, 128, ctx => {
    // Leave the doubled film clear between the cut edge and the heat weld.
    // Only the edges of the punches catch a stronger highlight.
    const band = ctx.createLinearGradient(0, 0, w, 0);
    for (const [position, value] of [
      [0, "#d4e0e967"], [0.035, "#57636a37"], [0.08, "#717f8627"],
      [0.42, "#46515922"], [0.74, "#59656b24"], [0.85, "#707e8529"],
      [0.89, "#30373f45"], [0.94, "#99a8af4f"], [1, "#37424a41"],
    ]) band.addColorStop(position, value);
    ctx.fillStyle = band;
    ctx.fillRect(0, 0, w, height);
    const x = RING_RADIUS - STRIP_EDGE;
    for (const ringY of ringYs) {
      const y = height / 2 - ringY;
      // A muted shadow falls from the arch onto the doubled film.
      const shadow = ctx.createRadialGradient(x * 0.44, y + 0.042, 0, x * 0.44, y + 0.042, 0.147);
      shadow.addColorStop(0, "#06090d70");
      shadow.addColorStop(1, "#06090d00");
      ctx.fillStyle = shadow;
      ctx.fillRect(0, y - 0.15, w, 0.35);
      const relief = ctx.createRadialGradient(x, y, HOLE_RADIUS, x, y, 0.121);
      relief.addColorStop(0, "#080d12ed");
      relief.addColorStop(0.18, "#162129ae");
      relief.addColorStop(0.38, "#b9c9ce82");
      relief.addColorStop(0.64, "#77858a26");
      relief.addColorStop(1, "#09111900");
      ctx.fillStyle = relief;
      ctx.fillRect(x - 0.122, y - 0.122, 0.244, 0.244);
      ctx.beginPath();
      ctx.arc(x, y, HOLE_RADIUS + 0.007, 0.28, 2.78);
      stroke(ctx, "#edf6fcd6", 0.008);
    }
  });
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function pocketTexture({ width, height, rows, pitch }) {
  const texture = filmTexture(width, height, 512, ctx => {
    const margin = (height - pitch * rows) / 2;
    const left = 0.023;
    const right = width - left;
    // A pair of pressed beads running either side of each folding joint.
    for (const x of [0, width]) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      stroke(ctx, "#b5c4c92a", 0.051);
      stroke(ctx, "#10181f78", 0.029);
      stroke(ctx, "#ccdce433", 0.01);
    }
    for (let row = 0; row < rows; row += 1) {
      const top = margin + row * pitch;
      const lip = top + POCKET_LIP_OFFSET;
      const bottom = top + pitch - 0.012;
      // The open edge runs straight between the two side welds.
      ctx.beginPath();
      ctx.moveTo(left, lip);
      ctx.lineTo(left, bottom - 0.04);
      ctx.quadraticCurveTo(left, bottom, left + 0.04, bottom);
      ctx.lineTo(right - 0.04, bottom);
      ctx.quadraticCurveTo(right, bottom, right, bottom - 0.04);
      ctx.lineTo(right, lip);
      stroke(ctx, "#11182023", 0.042);
      stroke(ctx, "#11182033", 0.024);
      const bead = ctx.createLinearGradient(0, top, 0, bottom);
      bead.addColorStop(0, "#dceaf071");
      bead.addColorStop(0.12, "#dceaf048");
      bead.addColorStop(0.62, "#dceaf036");
      bead.addColorStop(0.95, "#dceaf06b");
      bead.addColorStop(1, "#dceaf04c");
      stroke(ctx, bead, 0.009);
      // Diffuse highlights in the folds along the pocket walls.
      const fold = ctx.createLinearGradient(left, 0, right, 0);
      for (const [t, tint] of [
        [0, "#05090f30"], [0.023, "#b2c0cb12"], [0.06, "#ebf5ff00"],
        [0.94, "#ebf5ff00"], [0.98, "#edf8ff0c"], [1, "#060a0f34"],
      ]) fold.addColorStop(t, tint);
      ctx.fillStyle = fold;
      ctx.fillRect(left, lip, right - left, bottom - lip);
      ctx.beginPath();
      ctx.moveTo(left, lip);
      ctx.lineTo(right, lip);
      stroke(ctx, "#10191f70", 0.028);
      stroke(ctx, "#dce8ed95", 0.011);
      // A soft shadow above the lower weld.
      const shade = ctx.createLinearGradient(0, bottom - 0.11, 0, bottom);
      shade.addColorStop(0, "#10161b00");
      shade.addColorStop(0.78, "#10161b1b");
      shade.addColorStop(1, "#10161b00");
      ctx.fillStyle = shade;
      ctx.fillRect(left, bottom - 0.11, right - left, 0.11);
    }
    ctx.beginPath();
    ctx.rect(0, 0.004, width, height - 0.008);
    stroke(ctx, "#dae9ee4d", 0.008);
  });
  // Keep subpixel highlight coverage when downsampling transparent film.
  texture.premultiplyAlpha = true;
  return texture;
}

// A single skin per column. It rises over the cards and pinches back to
// the backing at the welds. The shader selects the side facing the viewer.
function createPocketSkin({ width, height, rows, pitch, lift }) {
  const margin = (height - pitch * rows) / 2;
  const xs = [0, 0.026, 0.10, width / 2, width - 0.10, width - 0.026, width];
  const bulge = [0, 0.12, 1, 1.14, 1, 0.12, 0];
  const positions = [], uvs = [], indices = [];
  function line(y, z) {
    const base = positions.length / 3;
    for (let i = 0; i < xs.length; i += 1) {
      positions.push(xs[i] - width / 2, height / 2 - y, z * lift * bulge[i]);
      uvs.push(xs[i] / width, 1 - y / height);
      if (i === 0 || !base) continue;
      const b = base + i;
      const a = b - xs.length;
      indices.push(a - 1, b - 1, a, a, b - 1, b);
    }
  }
  line(0, 0);
  for (let i = 0; i < rows; i += 1) {
    const y = margin + i * pitch;
    // Keep the seam on a single flat row, even when viewed at an angle.
    const lip = y + POCKET_LIP_OFFSET;
    line(lip, 0);
    line(lip + 0.045, 1.18);
    line(y + 0.13, 1);
    line(y + pitch - 0.12, 1);
    line(y + pitch - 0.022, 0.1);
  }
  line(height, 0);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createSleeveSurfaces(layout) {
  const binding = createBindingGeometry(layout);
  const column = new THREE.PlaneGeometry(layout.width, layout.height);
  const skin = createPocketSkin(layout);
  for (const geometry of [binding, column, skin]) geometry.userData.sharedBinderGeometry = true;
  return { binding, column, skin, stripMap: bindingTexture(layout), pocketMap: pocketTexture(layout) };
}
