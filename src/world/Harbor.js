// Saltwind Harbor (level 6): an old cargo port in late-afternoon gold, the sea on the far side of the quay. Builds what
// Obstacles spawns on the quay (crate stacks, container stacks, gaps in the pier, forklifts, loads swinging from the
// cranes; giant crabs and gulls), the harbour's set dressing for Scenery (gantry cranes, container yards, warehouses,
// ships, a lighthouse, bollards and fenders), and the sea itself: the quay's edge (its deck and sea wall) and the water
// beyond it. The terrain is flat quay up to the edge and drops away under the water there (Terrain uHarbor).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeLoose, setVertexColor } from '../gfx/geometry.js';
import { createNoise, mulberry32 } from '../gfx/noise.js';

/** The quay's sea wall (z) and the water's level (y). The deck mesh covers the quay from the wall to DECK_IN. */
export const QUAY_EDGE = -13;
export const SEA_Y = -1.3;
export const DECK_IN = -8.5;
/** Where the gantry cranes' rails run (their legs stand on them). */
export const CRANE_RAILS = [-5.6, -11.6];

const part = (g, color, x = 0, y = 0, z = 0) => setVertexColor(g.translate(x, y, z), color);
const tint = (g, fn) => {
  const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { fn(p.getX(i), p.getY(i), p.getZ(i), c, i); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
};
/** A thin bar from a to b (a cable, a brace, a rebar), radius r. */
function bar(ax, ay, az, bx, by, bz, r, color, seg = 5) {
  const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz);
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  return setVertexColor(g, color);
}

// container paint: rust red, teal, mustard, navy, faded white, green, maroon
const PAINT = [0xa8432c, 0x2f7f86, 0xc8962e, 0x2b4468, 0xd8d4c8, 0x5e7f36, 0x7e3450];

/**
 * A shipping container lying along x (2.6 long, 1.3 high and deep, base at y = 0): corrugated sides, doors with
 * locking bars at +x, dark corner castings, a rust streak along its foot.
 */
export function containerGeo(color, rand, simple = false) {
  const L = 2.6, H = 1.3, W = 1.3, N = simple ? 2 : 26;
  const g = new THREE.BoxGeometry(L, H, W, N, 1, 1).toNonIndexed();
  const p = g.attributes.position;
  const base = new THREE.Color(color), rust = new THREE.Color(0x5a2a18), c = new THREE.Color();
  const fade = 0.82 + 0.25 * rand();
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = Math.round((x + L / 2) / (L / N));
    // the long sides ripple in and out, one rib every tenth of a metre
    if (!simple && Math.abs(Math.abs(z) - W / 2) < 1e-4 && Math.abs(x) < L / 2 - 1e-4) p.setZ(i, z + Math.sign(z) * 0.028 * (k % 2));
    c.copy(base).multiplyScalar(fade * (simple || k % 2 ? 1 : 0.88));
    if (y > H / 2 - 1e-4) c.multiplyScalar(1.1);
    if (y < -H / 2 + 1e-4) c.lerp(rust, 0.35);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals(); // separate triangles: flat ribs
  g.translate(0, H / 2, 0);
  if (simple) return g; // background containers (yards, ships): a plain box, a dozen triangles
  const dark = 0x2a2622;
  const parts = [g];
  for (const zz of [-0.42, -0.14, 0.14, 0.42]) parts.push(part(new THREE.BoxGeometry(0.04, 1.18, 0.035), dark, L / 2 + 0.02, H / 2, zz)); // locking bars
  parts.push(part(new THREE.BoxGeometry(0.03, 1.22, 0.02), dark, L / 2 + 0.015, H / 2, 0)); // the doors' seam
  for (const sx of [-1, 1]) for (const sy of [0, 1]) for (const sz of [-1, 1]) parts.push(part(new THREE.BoxGeometry(0.12, 0.1, 0.12), dark, sx * (L / 2 - 0.05), sy ? H - 0.05 : 0.05, sz * (W / 2 - 0.05)));
  return mergeLoose(parts);
}

/** Three containers stacked, each a little off the one below, in three paints. */
function stackGeo(seed) {
  const rand = mulberry32(seed);
  const parts = [];
  let last = -1;
  for (let i = 0; i < 3; i++) {
    let ci = Math.floor(rand() * PAINT.length);
    if (ci === last) ci = (ci + 1) % PAINT.length;
    last = ci;
    parts.push(containerGeo(PAINT[ci], rand).translate((rand() - 0.5) * 0.16, i * 1.3, (rand() - 0.5) * 0.1));
  }
  return mergeLoose(parts);
}

/** A wooden crate (side s, base at y = 0): planks with a darker frame along every edge. */
function crateGeo(s, color = 0xa87a4a) {
  const g = tint(new THREE.BoxGeometry(s, s, s, 4, 4, 4), (x, y, z, c) => {
    const edge = [x, y, z].filter((v) => Math.abs(Math.abs(v) - s / 2) < s * 0.13).length >= 2;
    c.set(color).multiplyScalar(edge ? 0.62 : 0.88 + 0.12 * Math.sin((x + y + z) * 31));
  });
  return g.translate(0, s / 2, 0);
}

/** A gantry crane over the quay (origin on its landward rail; legs on both rails, boom out over the sea, toward -z). */
export function buildCrane(seed) {
  const rand = mulberry32(seed);
  const RED = 0xb8342a, WHITE = 0xe4ded2, DARK = 0x2e2a28;
  const span = CRANE_RAILS[0] - CRANE_RAILS[1]; // 6 between the rails
  const parts = [];
  const H = 14;
  for (const x of [-3.6, 3.6]) {
    for (const z of [0, -span]) parts.push(part(new THREE.BoxGeometry(0.55, H, 0.55), RED, x, H / 2, z));
    parts.push(part(new THREE.BoxGeometry(0.4, 0.5, span), RED, x, 1.2, -span / 2)); // sill beam
    parts.push(bar(x, 1.4, 0, x, H - 1, -span, 0.12, RED), bar(x, 1.4, -span, x, H - 1, 0, 0.12, RED)); // cross braces
    parts.push(part(new THREE.BoxGeometry(0.9, 0.9, 1.2), DARK, x, 0.45, 0), part(new THREE.BoxGeometry(0.9, 0.9, 1.2), DARK, x, 0.45, -span)); // wheel bogies
  }
  for (const z of [0, -span]) parts.push(part(new THREE.BoxGeometry(7.8, 0.7, 0.6), RED, 0, H, z)); // portal beams
  // the boom: a white girder from the backreach over the quay to far out over the water, red bands, a walkway
  const b0 = 9, b1 = -38, by = H + 1.6;
  parts.push(tint(new THREE.BoxGeometry(1.6, 1.4, b0 - b1, 1, 1, 24), (x, y, z, c) => c.set(Math.floor((z + 40) / 6) % 3 === 0 ? RED : WHITE)).translate(0, by, (b0 + b1) / 2));
  parts.push(part(new THREE.BoxGeometry(0.2, 0.9, b0 - b1), DARK, 0.9, by - 0.2, (b0 + b1) / 2));
  // the apex over the legs, and its stays out to both ends of the boom
  parts.push(bar(-3.4, H, -span / 2, 0, H + 9, -span / 2, 0.3, RED), bar(3.4, H, -span / 2, 0, H + 9, -span / 2, 0.3, RED));
  parts.push(bar(0, H + 9, -span / 2, 0, by + 0.6, b0 - 1, 0.07, DARK), bar(0, H + 9, -span / 2, 0, by + 0.6, b1 + 2, 0.07, DARK), bar(0, H + 9, -span / 2, 0, by + 0.6, b1 + 14, 0.07, DARK));
  // the machinery house on the backreach, the operator's cab and trolley out over the water, the hoist and spreader
  parts.push(part(new RoundedBoxGeometry(4.4, 2.4, 4.2, 1, 0.15), WHITE, 0, by + 1.8, 4.4));
  parts.push(part(new THREE.BoxGeometry(4.5, 0.35, 4.3), RED, 0, by + 0.7, 4.4));
  const tz = -14 - rand() * 12;
  parts.push(part(new THREE.BoxGeometry(1.9, 0.8, 2.2), DARK, 0, by - 1.1, tz));
  parts.push(part(new THREE.BoxGeometry(1.4, 1.1, 1.4), 0x3a4a56, -0.4, by - 1.9, tz + 0.2)); // the cab's glass
  const sy = 5 + rand() * 5;
  for (const dx of [-0.5, 0.5]) parts.push(bar(dx, by - 1.4, tz, dx, sy + 0.3, tz, 0.035, DARK, 4));
  parts.push(part(new THREE.BoxGeometry(2.8, 0.25, 1.0), 0xe0b020, 0, sy, tz)); // spreader
  return mergeLoose(parts);
}

/** A block of the container yard: rows of containers along x, one to three high, in mixed paint. */
export function buildYard(seed) {
  const rand = mulberry32(seed);
  const parts = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      const n = 1 + Math.floor(rand() * 3);
      for (let k = 0; k < n; k++) parts.push(containerGeo(PAINT[Math.floor(rand() * PAINT.length)], rand, true).translate(col * 2.75 - 4.1, k * 1.3, row * 1.42 - 1.42));
    }
  }
  return mergeLoose(parts);
}

/** A warehouse shed: corrugated walls, a low red roof, a dark loading door on its long side. */
export function buildWarehouse(seed) {
  const rand = mulberry32(seed);
  const L = 22 + rand() * 8, W = 12, H = 6.5;
  const wall = [0x8e9294, 0x9a958a, 0x7e8a8c][Math.floor(rand() * 3)];
  const parts = [tint(new THREE.BoxGeometry(L, H, W, Math.round(L * 2), 1, 1).toNonIndexed(), (x, y, z, c) => c.set(wall).multiplyScalar(0.86 + 0.14 * (Math.round(x * 2) % 2)))];
  parts[0].translate(0, H / 2, 0);
  const roof = new THREE.BoxGeometry(L + 0.6, 0.4, W * 0.56, 1, 1, 1);
  for (const s of [1, -1]) parts.push(part(roof.clone().rotateX(s * 0.26), 0x8a3328, 0, H + 1.1, s * W * 0.25));
  parts.push(part(new THREE.BoxGeometry(L + 0.2, 2.2, 0.2), wall, 0, H + 0.6, W / 2), part(new THREE.BoxGeometry(L + 0.2, 2.2, 0.2), wall, 0, H + 0.6, -W / 2));
  for (const x of [-L / 4, L / 4]) parts.push(part(new THREE.BoxGeometry(5, 4.6, 0.1), 0x2e3236, x, 2.3, -W / 2 - 0.05));
  parts.push(part(new THREE.BoxGeometry(L * 0.8, 0.5, 0.06), 0xd8d0b8, 0, H - 0.6, -W / 2 - 0.06)); // a painted sign band
  return mergeLoose(parts);
}

/** A cargo ship moored or at anchor, along x: a dark hull with a red bottom, containers on deck, a white bridge aft. */
export function buildShip(seed) {
  const rand = mulberry32(seed);
  const L = 40 + rand() * 14, B = 7, D = 4.2;
  const hullTop = 0x23324a + Math.floor(rand() * 2) * 0x1a0a00;
  const hull = new THREE.BoxGeometry(L, D, B, 24, 4, 4);
  const p = hull.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const bow = Math.max(0, (x - (L / 2 - 8)) / 8); // the bow (+x) narrows and rises
    const keel = (y + D / 2) / D; // 0 at the keel
    p.setZ(i, z * (1 - 0.85 * bow * bow) * (0.75 + 0.25 * keel));
    p.setY(i, y + 0.6 * bow * bow * (y > 0 ? 1 : 0));
  }
  hull.computeVertexNormals();
  tint(hull, (x, y, z, c) => c.set(y < -D / 2 + 1.4 ? 0x8a2a22 : hullTop).multiplyScalar(y > D / 2 - 0.2 ? 1.25 : 1));
  hull.translate(0, D / 2, 0);
  const parts = [hull];
  // containers on deck, in bays
  for (let bay = 0; bay < Math.floor((L - 16) / 2.8); bay++) {
    const x = -L / 2 + 10 + bay * 2.8;
    const n = 1 + Math.floor(rand() * 3);
    for (let k = 0; k < n; k++) for (const z of [-1.4, 0, 1.4]) parts.push(containerGeo(PAINT[Math.floor(rand() * PAINT.length)], rand, true).rotateY(Math.PI / 2).scale(1, 1, 0.52).translate(x, D + k * 1.3, z));
  }
  // the bridge and accommodation aft, its windows, a funnel
  parts.push(tint(new THREE.BoxGeometry(6, 7, B - 0.6, 1, 7, 1), (x, y, z, c) => c.set(Math.round(y * 1.0) % 2 && Math.abs(z) < 3 ? 0x2a3440 : 0xe8e4dc)).translate(-L / 2 + 5, D + 3.5, 0));
  parts.push(part(new THREE.BoxGeometry(2.2, 0.4, B + 1.2), 0xe8e4dc, -L / 2 + 6, D + 6.8, 0));
  parts.push(part(new THREE.CylinderGeometry(0.8, 1, 3, 10), 0xb8342a, -L / 2 + 3, D + 8.5, 0), part(new THREE.CylinderGeometry(0.82, 0.82, 0.6, 10), 0x1a1a1a, -L / 2 + 3, D + 10.2, 0));
  return mergeLoose(parts);
}

/** A tug: a short red-and-black hull, a white wheelhouse, a black tyre fender round its bow. */
export function buildTug(seed) {
  const L = 9, B = 3.4;
  const hull = new THREE.BoxGeometry(L, 2.2, B, 8, 2, 2);
  const p = hull.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), bow = Math.max(0, (x - 1.5) / 3); p.setZ(i, p.getZ(i) * (1 - 0.6 * bow * bow)); }
  hull.computeVertexNormals();
  tint(hull, (x, y, z, c) => c.set(y < -0.3 ? 0x1c1c1e : 0xa8302a));
  hull.translate(0, 1.1, 0);
  return mergeLoose([
    hull,
    part(new THREE.BoxGeometry(3, 2, 2.4), 0xe8e4dc, -1, 3.2, 0),
    part(new THREE.BoxGeometry(3.1, 0.5, 2.5), 0x2a3440, -1, 3.6, 0),
    part(new THREE.CylinderGeometry(0.35, 0.4, 1.6, 8), 0xe0b020, -2.6, 3.4, 0),
    part(new THREE.TorusGeometry(1.4, 0.3, 6, 16, Math.PI).rotateX(Math.PI / 2).rotateY(-Math.PI / 2), 0x151515, 3.2, 1.6, 0),
  ]);
}

/** A lighthouse on a rocky islet: a white tower with red bands, a gallery, a glass lamp room and a red cap. */
export function buildLighthouse() {
  const noise = createNoise(919);
  const rock = new THREE.IcosahedronGeometry(7, 2);
  const rp = rock.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i);
    const k = 1 + 0.25 * noise.noise3(x * 0.3, y * 0.3, z * 0.3);
    rp.setXYZ(i, x * k * 1.4, y * k * 0.45, z * k);
  }
  rock.computeVertexNormals();
  tint(rock, (x, y, z, c) => c.set(0x5c5650).multiplyScalar(0.8 + 0.3 * (noise.noise3(x, y, z) * 0.5 + 0.5)));
  const tower = tint(new THREE.CylinderGeometry(1.5, 2.2, 16, 18, 8), (x, y, z, c) => c.set(Math.floor((y + 8) / 4) % 2 ? 0xb8342a : 0xece8e0));
  tower.translate(0, 2 + 8, 0);
  return mergeLoose([
    rock,
    tower,
    part(new THREE.CylinderGeometry(2.4, 2.4, 0.3, 18), 0x2a2622, 0, 18.1, 0),
    part(new THREE.CylinderGeometry(1.2, 1.2, 1.8, 12), 0xfff2b0, 0, 19.1, 0),
    part(new THREE.ConeGeometry(1.5, 1.6, 12), 0xb8342a, 0, 20.8, 0),
  ]);
}

/** An iron mooring bollard at the quay's edge. */
export function buildBollard() {
  return mergeLoose([
    part(new THREE.CylinderGeometry(0.24, 0.3, 0.55, 10), 0x2a2a2c, 0, 0.27, 0),
    part(new THREE.CylinderGeometry(0.36, 0.3, 0.14, 10), 0x2a2a2c, 0, 0.6, 0),
  ]);
}

/** A tyre fender hanging on the sea wall (on its face, toward -z). */
export function buildFender() {
  return mergeLoose([
    part(new THREE.TorusGeometry(0.42, 0.17, 8, 14), 0x161616, 0, 0, -0.2),
    part(new THREE.CylinderGeometry(0.02, 0.02, 0.45, 4), 0x3a3a3a, 0, 0.5, -0.05),
  ]);
}

export class Harbor {
  constructor(scene) {
    this.metalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0.28 });
    this.woodMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 });
    this.shellMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05 });
    this.beaconMat = new THREE.MeshStandardMaterial({ color: 0x331a00, emissive: 0xff9a20, emissiveIntensity: 2.2, roughness: 0.3 });
    this.gapMat = new THREE.MeshStandardMaterial({ color: 0x0c3440, roughness: 0.12, metalness: 0.1, envMapIntensity: 1.4 });
    this.active = false;
    this._buildPieces();
    this._buildSea(scene);
  }

  _buildPieces() {
    const rand = mulberry32(1606);
    // crates: two on the ground and one on top
    this.cratesGeo = mergeLoose([crateGeo(0.55).translate(-0.3, 0, 0.02), crateGeo(0.52, 0x9a6c40).translate(0.29, 0, -0.04), crateGeo(0.48, 0xb48650).translate(0.02, 0.55, 0).rotateY(0.25)]);
    // container stacks: a few paint schemes to pick from
    this.stackGeos = [11, 12, 13, 14].map(stackGeo);
    // a gap in the pier: dark water below, broken concrete lips with bent rebar at both ends (they read edge-on in 2D)
    this.gapGeo = new THREE.PlaneGeometry(2, 1.7).rotateX(-Math.PI / 2).translate(0, 0.02, 0);
    const noise = createNoise(1607);
    const lips = [];
    for (const s of [-1, 1]) {
      const lip = new THREE.BoxGeometry(0.34, 0.26, 1.8, 3, 2, 8);
      const lp = lip.attributes.position;
      for (let i = 0; i < lp.count; i++) { const x = lp.getX(i), y = lp.getY(i), z = lp.getZ(i); lp.setXYZ(i, x + 0.07 * noise.noise3(z * 3 + s, y * 4, 1), y + (y > 0 ? 0.06 * noise.noise3(z * 4, s, 2) : 0), z); }
      lip.computeVertexNormals();
      lips.push(tint(lip, (x, y, z, c) => c.set(0x8c877e).multiplyScalar(0.8 + 0.25 * (noise.noise3(x * 6, y * 6, z * 6) * 0.5 + 0.5))).translate(s * 0.95, 0.13, 0));
      for (let i = 0; i < 3; i++) {
        const z = (rand() - 0.5) * 1.4;
        lips.push(bar(s * 0.85, 0.2, z, s * (0.75 - 0.2 * rand()), 0.55 + rand() * 0.25, z + (rand() - 0.5) * 0.3, 0.025, 0x4a3a30, 4));
      }
      lips.push(part(new THREE.BoxGeometry(0.7, 0.06, 0.22).rotateZ(-s * 0.35), 0x7a5a3a, s * 0.75, 0.32, (rand() - 0.5) * 1.1)); // a broken plank
    }
    this.lipGeo = mergeLoose(lips);
    // a forklift, forks toward -x: yellow body, black counterweight, mast and overhead guard, a beacon on top
    const Y = 0xe2b023, K = 0x262626, T = 0x141414;
    const fl = [
      part(new RoundedBoxGeometry(1.5, 0.62, 1.15, 2, 0.08), Y, 0.15, 0.62, 0),
      part(new RoundedBoxGeometry(0.6, 0.8, 1.15, 2, 0.12), K, 0.95, 0.72, 0), // counterweight
      part(new THREE.BoxGeometry(0.5, 0.35, 0.5), K, 0.25, 1.05, 0), // seat
      part(new THREE.BoxGeometry(0.08, 1.62, 0.1), K, -0.72, 0.81, 0.38), part(new THREE.BoxGeometry(0.08, 1.62, 0.1), K, -0.72, 0.81, -0.38), // mast
      part(new THREE.BoxGeometry(0.1, 0.08, 0.86), K, -0.72, 1.56, 0),
      part(new THREE.BoxGeometry(1.25, 0.05, 0.12), 0x5a5a5a, -1.3, 0.1, 0.25), part(new THREE.BoxGeometry(1.25, 0.05, 0.12), 0x5a5a5a, -1.3, 0.1, -0.25), // forks
      part(new THREE.BoxGeometry(0.06, 0.5, 0.9), 0x5a5a5a, -0.72, 0.35, 0), // carriage
      part(new THREE.BoxGeometry(1.0, 0.05, 1.0), K, 0.3, 1.58, 0), // overhead guard
    ];
    for (const [x, z] of [[-0.25, 0.48], [-0.25, -0.48], [0.75, 0.48], [0.75, -0.48]]) fl.push(bar(x, 1.05, z, x, 1.56, z, 0.035, K, 4));
    for (const x of [-0.45, 0.65]) for (const z of [-0.55, 0.55]) fl.push(part(new THREE.CylinderGeometry(0.3, 0.3, 0.24, 14).rotateX(Math.PI / 2), T, x, 0.3, z));
    this.forkliftGeo = mergeLoose(fl);
    this.beaconGeo = new THREE.CylinderGeometry(0.08, 0.1, 0.14, 8).translate(0.55, 1.68, 0);
    // a crane's load: a crate in a cargo net under a striped hook block, on a steel cable
    const load = [crateGeo(0.78, 0x9a7048).translate(0, -0.39, 0)];
    for (const z of [-0.2, 0.2]) load.push(part(new THREE.BoxGeometry(0.82, 0.02, 0.02), 0x3a3a3a, 0, 0.0, z), part(new THREE.BoxGeometry(0.02, 0.8, 0.02), 0x3a3a3a, z, -0.39, 0.4));
    for (const [x, z] of [[-0.38, -0.38], [0.38, -0.38], [-0.38, 0.38], [0.38, 0.38]]) load.push(bar(x, 0.0, z, 0, 0.45, 0, 0.018, 0x3a3a3a, 4));
    load.push(tint(new THREE.BoxGeometry(0.3, 0.3, 0.22, 1, 4, 1), (x, y, z, c) => c.set(Math.floor((y + 0.15) * 13) % 2 ? 0xe0b020 : 0x1c1c1c)).translate(0, 0.6, 0));
    load.push(part(new THREE.TorusGeometry(0.1, 0.03, 6, 10, Math.PI * 1.4), 0x3a3a3a, 0, 0.42, 0));
    this.loadGeo = mergeLoose(load);
    this.cableGeo = setVertexColor(new THREE.CylinderGeometry(0.035, 0.035, 12, 5, 1, true).translate(0, 6.75, 0), 0x2a2a2a);
    // a giant crab, facing +z (toward the 2D camera) and scuttling sideways down the track
    const SH = 0xc8502a, UNDER = 0xf0c8a0;
    const shell = new THREE.SphereGeometry(1, 22, 12);
    const sp = shell.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i);
      const rim = Math.max(0, 1 - Math.abs(y) * 3) * (z > 0 ? 0.08 * Math.abs(Math.sin(x * 9)) : 0); // little teeth along its front edge
      sp.setXYZ(i, x * (0.66 + rim), y * (y > 0 ? 0.32 : 0.16), z * (0.48 + rim));
    }
    shell.computeVertexNormals();
    tint(shell, (x, y, z, c) => {
      c.set(y < -0.02 ? UNDER : SH);
      if (y >= -0.02) c.multiplyScalar(0.78 + 0.3 * (noise.noise3(x * 5, z * 5, 3) * 0.5 + 0.5)); // mottled
    });
    const body = [shell.translate(0, 0.52, 0)];
    for (const x of [-0.13, 0.13]) {
      body.push(bar(x, 0.66, 0.3, x * 1.3, 0.92, 0.38, 0.03, SH, 5));
      body.push(part(new THREE.SphereGeometry(0.065, 8, 6), 0x111111, x * 1.3, 0.95, 0.39));
    }
    this.crabBody = mergeLoose(body);
    // a claw: arm, then a heavy pincer (the right one bigger), opening toward +z
    const claw = (s, k) => mergeLoose([
      bar(s * 0.42, 0.5, 0.25, s * 0.62, 0.56, 0.52, 0.06 * k, SH, 6),
      part(new THREE.SphereGeometry(1, 12, 8).scale(0.15 * k, 0.11 * k, 0.2 * k), SH, s * 0.64, 0.58, 0.68),
      part(new THREE.ConeGeometry(0.05 * k, 0.24 * k, 6).rotateX(Math.PI / 2), 0x3a1a10, s * 0.6, 0.66, 0.86),
      part(new THREE.ConeGeometry(0.045 * k, 0.2 * k, 6).rotateX(Math.PI / 2), UNDER, s * 0.67, 0.5, 0.84),
    ]);
    this.crabClaws = mergeLoose([claw(1, 1.25), claw(-1, 0.9)]);
    // a leg (one side, three to a side): out from the body, then down to a point; pivots at the body
    this.crabLeg = mergeLoose([bar(0, 0, 0, 0.42, 0.14, 0, 0.045, SH, 5), bar(0.42, 0.14, 0, 0.62, -0.52, 0, 0.035, SH, 5)]);
    // a gull, beak toward -x: white body and head, grey wings with black tips, a yellow beak
    const gb = [];
    gb.push(part(new THREE.SphereGeometry(0.22, 12, 8).scale(1.5, 0.8, 0.8), 0xf2f2f0));
    gb.push(part(new THREE.SphereGeometry(0.13, 10, 8), 0xf6f6f4, -0.32, 0.08, 0));
    gb.push(part(new THREE.ConeGeometry(0.04, 0.16, 5).rotateZ(Math.PI / 2), 0xe8b020, -0.5, 0.07, 0));
    gb.push(part(new THREE.ConeGeometry(0.12, 0.3, 5).rotateZ(-Math.PI / 2).scale(1, 0.35, 1.2), 0xdadada, 0.42, 0.02, 0));
    for (const z of [0.07, -0.07]) gb.push(part(new THREE.SphereGeometry(0.025, 6, 4), 0x111111, -0.4, 0.12, z));
    this.gullBody = mergeLoose(gb);
    const wing = new THREE.Shape();
    wing.moveTo(0, 0);
    wing.quadraticCurveTo(0.22, 0.55, 0.05, 1.25);
    wing.lineTo(-0.12, 1.2);
    wing.quadraticCurveTo(-0.18, 0.55, -0.26, 0.04);
    wing.lineTo(0, 0);
    const wg = new THREE.ShapeGeometry(wing, 8).rotateX(Math.PI / 2); // spans +z
    this.gullWing = tint(wg, (x, y, z, c) => c.set(0x9aa2ac).lerp(new THREE.Color(0x1a1a1c), THREE.MathUtils.smoothstep(z, 0.9, 1.15)));
  }

  makeCrates() {
    const m = new THREE.Mesh(this.cratesGeo, this.woodMat);
    m.castShadow = m.receiveShadow = true;
    const g = new THREE.Group();
    g.add(m);
    return g;
  }

  makeStack() {
    const m = new THREE.Mesh(this.stackGeos[0], this.metalMat);
    m.castShadow = m.receiveShadow = true;
    const g = new THREE.Group();
    g.add(m);
    g.userData = { mesh: m };
    return g;
  }

  /** A stack's paint scheme for this spawn. */
  restyleStack(g, rand) {
    g.userData.mesh.geometry = this.stackGeos[Math.floor(rand() * this.stackGeos.length)];
  }

  makeGap() {
    const g = new THREE.Group();
    const lip = new THREE.Mesh(this.lipGeo, this.woodMat);
    lip.castShadow = lip.receiveShadow = true;
    g.add(new THREE.Mesh(this.gapGeo, this.gapMat), lip);
    return g;
  }

  makeForklift() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(this.forkliftGeo, this.metalMat);
    body.castShadow = true;
    g.add(body, new THREE.Mesh(this.beaconGeo, this.beaconMat));
    return g;
  }

  /** The vine pod's parts (Obstacles._updateVinePod): pod = the load, vine = the cable above it. */
  makeHook() {
    const g = new THREE.Group();
    const pod = new THREE.Mesh(this.loadGeo, this.woodMat), vine = new THREE.Mesh(this.cableGeo, this.metalMat);
    pod.castShadow = vine.castShadow = true;
    g.add(pod, vine);
    g.userData = { pod, vine };
    return g;
  }

  makeCrab() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(this.crabBody, this.shellMat), claws = new THREE.Mesh(this.crabClaws, this.shellMat);
    body.castShadow = claws.castShadow = true;
    g.add(body, claws);
    const legs = [];
    for (const s of [1, -1]) for (let i = 0; i < 3; i++) {
      const leg = new THREE.Mesh(this.crabLeg, this.shellMat);
      leg.castShadow = true;
      const pivot = new THREE.Group();
      pivot.position.set(s * 0.45, 0.52, -0.22 + i * 0.2);
      pivot.scale.x = s;
      pivot.rotation.y = s * (i - 1) * 0.35;
      pivot.add(leg);
      g.add(pivot);
      legs.push({ pivot, ph: i * 2.1 + (s > 0 ? 0 : 1) });
    }
    g.userData = { legs, claws };
    return g;
  }

  /** mats: { body (rimmed by Obstacles, like the other flyers) } */
  makeGull(mats) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(this.gullBody, mats.body);
    body.castShadow = true;
    g.add(body);
    const wings = [];
    for (const s of [1, -1]) {
      const w = new THREE.Mesh(this.gullWing, mats.body);
      w.position.set(-0.02, 0.06, s * 0.14);
      w.scale.set(1, 1, s);
      w.castShadow = true;
      g.add(w);
      wings.push({ w, s });
    }
    g.scale.setScalar(1.25);
    g.userData = { wings };
    return g;
  }

  // ------------------------------------------------------------------ the sea
  _buildSea(scene) {
    this.seaU = { uScroll: { value: 0 }, uTime: { value: 0 } };
    const X0 = -150, X1 = 470;
    // the quay's edge: one long block whose top is the deck and whose face is the sea wall, painted by world
    // position so its joints scroll with the ground: concrete slabs, a crane rail, a yellow safety line at the edge;
    // the wall darker below the tide line, green with weed at the water
    const deckGeo = new THREE.BoxGeometry(X1 - X0, -SEA_Y + 0.7, DECK_IN - QUAY_EDGE);
    deckGeo.translate((X0 + X1) / 2, (SEA_Y - 0.7) / 2 + 0.005, (QUAY_EDGE + DECK_IN) / 2);
    const deckMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
    deckMat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.seaU);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vQW;\nvarying vec3 vQN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvQW = (modelMatrix * vec4(position, 1.0)).xyz;\nvQN = normal;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uScroll;
          varying vec3 vQW;
          varying vec3 vQN;
          float qHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          {
            float qx = vQW.x + uScroll;
            float slab = qHash(floor(vec2(qx / 4.0, vQW.z / 2.25)));
            vec3 top = vec3(0.4, 0.38, 0.35) * (0.88 + 0.16 * slab);
            vec2 j = abs(fract(vec2(qx / 4.0, vQW.z / 2.25)) - 0.5);
            top *= 1.0 - 0.18 * (1.0 - step(0.02, 0.5 - j.x)) - 0.18 * (1.0 - step(0.03, 0.5 - j.y));
            top = mix(top, vec3(0.86, 0.66, 0.12), step(abs(vQW.z - (${(QUAY_EDGE + 0.55).toFixed(2)})), 0.12)); // safety line
            top = mix(top, vec3(0.2, 0.19, 0.18), step(abs(vQW.z - (${CRANE_RAILS[1].toFixed(2)})), 0.09)); // crane rail
            vec3 wall = vec3(0.5, 0.48, 0.45) * (0.9 + 0.12 * qHash(floor(vec2(qx / 6.0, 0.0))));
            wall *= 1.0 - 0.25 * step(0.015, abs(fract(qx / 6.0) - 0.5) - 0.48); // a seam every 6 m
            float tide = smoothstep(${(SEA_Y + 0.7).toFixed(2)}, ${(SEA_Y + 0.2).toFixed(2)}, vQW.y);
            wall = mix(wall, vec3(0.16, 0.2, 0.16), tide);
            diffuseColor.rgb = vQN.y > 0.5 ? top : wall;
          }`);
    };
    this.deck = new THREE.Mesh(deckGeo, deckMat);
    this.deck.receiveShadow = true;
    this.deck.castShadow = false;
    this.deck.visible = false;
    scene.add(this.deck);
    // the water: low swell and ripples moving with the wind (normals from a sum of waves, scrolled with the ground),
    // deeper colour out from the quay, foam lapping at the wall
    const waterGeo = new THREE.PlaneGeometry(X1 - X0, 470).rotateX(-Math.PI / 2).translate((X0 + X1) / 2, SEA_Y, QUAY_EDGE - 235);
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x1d5866, roughness: 0.14, metalness: 0.05, envMapIntensity: 1.3 });
    waterMat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.seaU);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSW = (modelMatrix * vec4(position, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uScroll;
          uniform float uTime;
          varying vec3 vSW;
          vec2 waveSlope(vec2 p, vec2 d, float k, float a, float w) { float ph = dot(p, d) * k + uTime * w; return d * (a * k * cos(ph)); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          {
            float farOut = smoothstep(0.0, 60.0, ${QUAY_EDGE.toFixed(1)} - vSW.z);
            diffuseColor.rgb *= mix(0.75, 1.1, farOut);
            float foam = (1.0 - smoothstep(0.0, 1.4, ${QUAY_EDGE.toFixed(1)} - vSW.z)) * (0.55 + 0.45 * sin((vSW.x + uScroll) * 0.9 + uTime * 2.0));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.9, 0.9), foam * 0.7);
          }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {
            vec2 wp = vec2(vSW.x + uScroll, vSW.z);
            vec2 g = waveSlope(wp, normalize(vec2(0.8, 0.6)), 0.35, 0.12, 1.1) + waveSlope(wp, normalize(vec2(-0.3, 1.0)), 0.9, 0.04, 1.9)
              + waveSlope(wp, normalize(vec2(1.0, -0.2)), 2.3, 0.012, 3.1) + waveSlope(wp, normalize(vec2(0.2, -1.0)), 5.1, 0.004, 4.3);
            g *= 1.0 - 0.6 * smoothstep(60.0, 300.0, -vSW.z); // calmer far out (and no shimmer on the horizon)
            normal = normalize((viewMatrix * vec4(normalize(vec3(-g.x, 1.0, -g.y)), 0.0)).xyz);
          }`);
    };
    this.water = new THREE.Mesh(waterGeo, waterMat);
    this.water.receiveShadow = true;
    this.water.visible = false;
    scene.add(this.water);
  }

  /** The sea and the quay's edge show while the harbour is the world. */
  setActive(on) {
    this.active = on;
    this.deck.visible = this.water.visible = on;
  }

  update(dt, scroll, time) {
    this.seaU.uScroll.value = scroll % 4096;
    this.seaU.uTime.value = time;
    this.beaconMat.emissiveIntensity = Math.sin(time * 9) > 0 ? 2.6 : 0.2;
  }
}
