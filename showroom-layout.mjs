// Each category grows independently, three binders per table, nearest slot first.
export function seatFor(index, side = -1) {
  return { side, row: Math.floor(index / 3), slot: 2 - index % 3 };
}
// Keep network seat IDs unchanged. Slots 0 and 1 are the case, slot 2
// is on the right when looking at the wallet row from the aisle.
export const FEATURED_WALLET = 'HxdFH2HsqwtJJCbdaW3Dh5KuBuov3Q9fMz7BL4pmmNVh';
export function walletSeatIndex(address, seats, occupied) {
  if (address === FEATURED_WALLET) return 2;
  const wallets = seats.filter(id => id !== FEATURED_WALLET);
  const shared = wallets.indexOf(address);
  let index = 3 + (shared < 0 ? wallets.length : shared);
  while (occupied.has(index)) index++;
  return index;
}
export function walletTableCount(seats) {
  return 1 + Math.ceil((seats.length - Number(seats.includes(FEATURED_WALLET))) / 3);
}

// Seed one table in each group of three, so a late join or a new row
// doesn't move anybody's furniture. Chairs face in from the outer edge.
export function chairsFor(side, row) {
  // The second wallet table has one permanent seat in addition to the
  // seeded groups. Leave the random sequence for all other rows intact.
  if (side === -1 && row === 1) return [{x:-4.37,z:-5,yaw:Math.PI/2-.09}];
  const seed = Math.floor(row / 3) * 2 + (side > 0 ? 1 : 0);
  function random(n) {
    const v = Math.sin((seed * 7 + n) * 127.1 + 32.7) * 43758.545;
    return v - Math.floor(v);
  }
  if (row % 3 !== Math.floor(random(0) * 3)) return [];
  const count = random(1) < .5 ? 1 : 2;
  return Array.from({length:count}, (_, i) => ({
    x: side * (4.27 + .18 * random(2 + i * 3)),
    z: -row * 5 + (count === 2 ? (i ? -.92 : .92) : 0) + .56 * (random(3 + i * 3) - .5),
    yaw: -side * Math.PI / 2 + .52 * (random(4 + i * 3) - .5),
  }));
}
export const TABLE_TOP = .8337;
export const CHAIR_SCALE = 1.045;
export const CHAIR_SEAT = .52 * CHAIR_SCALE;
const chairX=.45*CHAIR_SCALE,chairZ=.45*CHAIR_SCALE;
// Feet this close under the top still step onto the table. A plain jump
// (two thirds of a metre) stays just short of that; a clean hop can catch
// the edge, and each further hop in the chain makes it easier.
const TABLE_REACH = .15;
const overTable = (t, x, z, halfX, halfZ) => Math.abs(x - t.x) < halfX && Math.abs(z - t.z) < halfZ;
export function canWalkAt(x, z, endZ, tables, feet = 0) {
  return Math.abs(x) < 450 && z < 450 && z > Math.min(-450, endZ - 200)
    && (feet >= TABLE_TOP - TABLE_REACH || !tables.some(t => overTable(t, x, z, 1.08, 2.5)))
    && (feet >= CHAIR_SEAT - TABLE_REACH || !tables.some(t => t.chairs?.some(c => overTable(c,x,z,chairX,chairZ))));
}
// The height of whatever is under the feet: a table top, or the floor.
export function groundAt(x, z, tables, feet = 0) {
  if (feet >= TABLE_TOP - TABLE_REACH && tables.some(t => overTable(t,x,z,.97,2.37))) return TABLE_TOP;
  return feet >= CHAIR_SEAT - TABLE_REACH && tables.some(t => t.chairs?.some(c => overTable(c,x,z,.31*CHAIR_SCALE,.3*CHAIR_SCALE))) ? CHAIR_SEAT : 0;
}
// How far inside a table's solid outline a point is (0 when clear of all of
// them), so someone who slips off an edge can always walk back out.
export function tableDepth(x, z, tables) {
  let depth = 0;
  for (const t of tables) {
    depth = Math.max(depth, Math.min(1.08 - Math.abs(x - t.x), 2.5 - Math.abs(z - t.z)));
    for (const c of t.chairs || []) depth = Math.max(depth, Math.min(chairX - Math.abs(x - c.x), chairZ - Math.abs(z - c.z)));
  }
  return depth;
}

// Stable, restrained variation around a straight, aisle-facing placement.
export function facingStart(x, z, seed = 0) {
  const random = Math.sin((seed + 1) * 127.1 + x * 31.7 + z * 17.3) * 43758.5453;
  return (x < 0 ? Math.PI / 2 : -Math.PI / 2) + ((random - Math.floor(random)) - .5) * .12;
}
