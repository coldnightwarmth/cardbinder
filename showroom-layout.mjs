// Each category grows independently, three binders per table, nearest slot first.
export function seatFor(index, side = -1) {
  return { side, row: Math.floor(index / 3), slot: 2 - index % 3 };
}
export const TABLE_TOP = .8337;
// Feet this close under the top still step onto the table. A plain jump
// (two thirds of a metre) stays just short of that; a clean hop can catch
// the edge, and each further hop in the chain makes it easier.
const TABLE_REACH = .15;
const overTable = (t, x, z, halfX, halfZ) => Math.abs(x - t.x) < halfX && Math.abs(z - t.z) < halfZ;
export function canWalkAt(x, z, endZ, tables, feet = 0) {
  return Math.abs(x) < 450 && z < 450 && z > Math.min(-450, endZ - 200)
    && (feet >= TABLE_TOP - TABLE_REACH || !tables.some(t => overTable(t, x, z, 1.08, 2.5)));
}
// The height of whatever is under the feet: a table top, or the floor.
export function groundAt(x, z, tables, feet = 0) {
  return feet >= TABLE_TOP - TABLE_REACH && tables.some(t => overTable(t, x, z, .97, 2.37)) ? TABLE_TOP : 0;
}
// How far inside a table's solid outline a point is (0 when clear of all of
// them), so someone who slips off an edge can always walk back out.
export function tableDepth(x, z, tables) {
  let depth = 0;
  for (const t of tables) depth = Math.max(depth, Math.min(1.08 - Math.abs(x - t.x), 2.5 - Math.abs(z - t.z)));
  return depth;
}

// Stable, restrained variation around a straight, aisle-facing placement.
export function facingStart(x, z, seed = 0) {
  const random = Math.sin((seed + 1) * 127.1 + x * 31.7 + z * 17.3) * 43758.5453;
  return (x < 0 ? Math.PI / 2 : -Math.PI / 2) + ((random - Math.floor(random)) - .5) * .12;
}
