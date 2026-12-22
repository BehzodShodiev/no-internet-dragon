// Obstacles: procedural saguaro cacti, boulders and pterodactyls, pooled and spawned Chrome-dino style.
import * as THREE from 'three';
import { sweep, blob, mergeLoose, setVertexColor } from '../gfx/geometry.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mulberry32, createNoise, hash32 } from '../gfx/noise.js';
import { makeShock } from './Dreadnought.js';
import { Military } from './Military.js';
import { bakeAOLater as bakeAO } from '../gfx/ao.js';
import { Director, GAP, BREATHER_GAP } from '../game/Patterns.js';

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const RIBS = 12;
const ribFactor = (a) => 0.9 + 0.1 * Math.pow(Math.abs(Math.cos((a * RIBS) / 2)), 0.6);
const valley = new THREE.Color(0x2f4a24);
const ridge = new THREE.Color(0x6f8a4a);
const base = new THREE.Color(0x7c7140);

function swapUV(g) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i));
}

// radial / rings: mesh detail (around, and rings per unit of length). Obstacles you run into keep the
// full 48 x 14; background saguaros far off the track use a fraction of that.
function stem(points, R, len, { dome = true, ground = false, radial = 48, rings = 14 } = {}) {
  const g = sweep({
    points,
    segments: Math.max(6, Math.round(len * rings)),
    radial,
    uvScale: [len / (2 * Math.PI * R * 2), 1],
    curveType: 'catmullrom',
    section: (t, a, out) => {
      const d = t * len;
      let r = R * (1 + 0.025 * Math.sin(d * 4.1));
      if (dome && d > len - R) {
        const k = (d - (len - R)) / R;
        r *= Math.sqrt(Math.max(0, 1 - k * k));
      }
      r *= ribFactor(a);
      out.x = Math.sin(a) * r;
      out.y = Math.cos(a) * r;
    },
    color: (t, a, out) => {
      const rf = (ribFactor(a) - 0.9) / 0.1;
      out.copy(valley).lerp(ridge, rf);
      const d = t * len;
      if (ground) out.lerp(base, smooth(0.6, 0.0, d) * 0.6);
      if (dome) out.lerp(ridge, smooth(len - R * 1.5, len, d) * 0.35);
    },
    capEnd: dome,
  });
  swapUV(g);
  return g;
}

/** Builds a saguaro. Returns { geometry, boxes } with boxes in local space (x-y plane). */
export function buildCactus(rand, { height, radius, arms, radial = 48, rings = 14 }) {
  const geos = [];
  const boxes = [[-radius * 0.7, 0, radius * 0.7, height * 0.92]];
  const trunkLen = height + 0.3;
  geos.push(stem([V(0, -0.3), V(0.02 * (rand() - 0.5), height * 0.5), V(0, height)], radius, trunkLen, { ground: true, radial, rings }));
  const used = [];
  for (let i = 0; i < arms; i++) {
    let side = rand() < 0.5 ? 1 : -1;
    if (used.includes(side)) side = -side;
    used.push(side);
    const ar = radius * (0.55 + rand() * 0.15);
    const h0 = height * (0.32 + rand() * 0.22);
    const outX = radius + ar * (1.2 + rand() * 0.8);
    const h1 = Math.min(height * (0.7 + rand() * 0.25), h0 + ar * 6 + rand() * height * 0.25);
    const pts = [
      V(0, h0 - ar * 0.2), V(radius * 0.8, h0), V(outX - ar * 0.6, h0 + ar * 0.15),
      V(outX, h0 + ar * 1.4), V(outX + ar * 0.05, h1),
    ];
    let len = 0;
    for (let k = 1; k < pts.length; k++) len += pts[k].distanceTo(pts[k - 1]);
    const g = stem(pts, ar, len, { radial, rings });
    const ang = side > 0 ? (rand() - 0.5) * 0.7 : Math.PI + (rand() - 0.5) * 0.7;
    g.rotateY(ang);
    geos.push(g);
    const ex = Math.cos(ang) * (outX + ar);
    boxes.push([Math.min(0, ex) * 0.75, h0 - ar * 0.2, Math.max(0, ex) * 0.75, h1 * 0.92]);
  }
  return { geometry: mergeLoose(geos), boxes };
}

/** detail: icosphere subdivision (9 = 2,000 triangles for rocks you run into; scenery uses less). */
export function buildRock(seed, w, h, d, detail = 9) {
  const noise = createNoise(seed);
  const g = blob(1, detail, (v) => {
    const n = noise.fbm3(v.x * 1.4 + seed, v.y * 1.4, v.z * 1.4, 4) * 0.35;
    const facets = Math.abs(noise.noise3(v.x * 3 + 7, v.y * 3, v.z * 3)) * 0.08;
    v.multiplyScalar(1 + n - facets);
    v.x *= w * 0.5; v.z *= d * 0.5;
    v.y = v.y > 0 ? v.y * h : v.y * h * 0.25;
  }, 1.6);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  const r1 = new THREE.Color(0x9a6a4a), r2 = new THREE.Color(0x6e4c38), r3 = new THREE.Color(0xb88d67);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const n = noise.noise3(p.getX(i) * 0.8, y * 4, p.getZ(i) * 0.8);
    c.copy(r1).lerp(r2, smooth(-0.4, 0.6, n)).lerp(r3, smooth(0.6, 1.0, y / h) * 0.4);
    c.multiplyScalar(0.75 + 0.25 * smooth(-0.2, h * 0.5, y));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export function buildPterodactyl(materials) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const dark = new THREE.Color(0x9a5a34), belly = new THREE.Color(0xf0d2a4);

  const torso = sweep({
    points: [V(-0.62, -0.02), V(-0.2, 0), V(0.25, 0.03), V(0.48, 0.12), V(0.62, 0.18)],
    segments: 30, radial: 16, uvScale: [1.4, 0.8],
    section: (t, a, out) => {
      const r = t < 0.15 ? 0.02 + t * 0.6 : t < 0.65 ? 0.11 + 0.06 * Math.sin(((t - 0.15) / 0.5) * Math.PI) : 0.12 - (t - 0.65) * 0.16;
      out.x = Math.sin(a) * r * 0.9;
      out.y = Math.cos(a) * r;
    },
    color: (t, a, out) => out.copy(dark).lerp(belly, smooth(0.2, -0.7, Math.cos(a))),
    capStart: true,
  });
  const head = sweep({
    points: [V(0.32, 0.42), V(0.5, 0.26), V(0.66, 0.2), V(0.95, 0.14), V(1.25, 0.08)],
    segments: 30, radial: 12, uvScale: [1, 0.5],
    section: (t, a, out) => {
      const r = t < 0.3 ? 0.012 + t * 0.25 : t < 0.45 ? 0.09 : 0.09 * (1 - (t - 0.45) / 0.55) + 0.006;
      out.x = Math.sin(a) * r * (t < 0.3 ? 0.25 : 0.75);
      out.y = Math.cos(a) * r * (t < 0.3 ? 1.3 : 1);
    },
    color: (t, a, out) => out.copy(dark).lerp(new THREE.Color(0xf2c690), smooth(0.55, 1, t) * 0.6),
    capStart: true, capEnd: true,
  });
  const bodyMesh = new THREE.Mesh(mergeLoose([torso, head]), materials.skin);
  bodyMesh.castShadow = true;
  body.add(bodyMesh);
  const eyeGeo = new THREE.SphereGeometry(0.022, 8, 6);
  for (const s of [1, -1]) {
    const e = new THREE.Mesh(eyeGeo, materials.eye);
    e.position.set(0.62, 0.25, 0.055 * s);
    body.add(e);
  }

  // wings: inner (shoulder->wrist) and outer (wrist->tip) membranes with a bony leading edge
  const membrane = (pts) => {
    const shape = new THREE.Shape();
    pts.forEach(([x, z], i) => (i ? shape.lineTo(x, z) : shape.moveTo(x, z)));
    const g = new THREE.ShapeGeometry(shape, 6);
    g.rotateX(Math.PI / 2); // shape x/y -> world x/z
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      // slight camber
      p.setY(i, Math.sin(Math.min(1, Math.abs(p.getZ(i)) * 1.2) * Math.PI) * 0.03);
      c.set(0xe08a48).lerp(new THREE.Color(0x9a4a26), smooth(0.2, -0.4, p.getX(i)));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  };
  const bone = (a, b, r) => sweep({
    points: [a, a.clone().lerp(b, 0.5), b], segments: 8, radial: 6,
    sideHint: V(1, 0, 0),
    section: (t, ang, out) => { out.x = Math.sin(ang) * r * (1 - 0.5 * t); out.y = Math.cos(ang) * r * (1 - 0.5 * t); },
    color: (t, a2, out) => out.copy(dark),
  });
  const innerGeo = membrane([[0.18, 0.06], [0.12, 0.5], [0.22, 0.95], [-0.08, 0.82], [-0.3, 0.45], [-0.45, 0.08]]);
  const outerGeo = membrane([[0, 0], [-0.2, 0.55], [-0.55, 1.0], [-0.32, 0.45], [-0.3, -0.13]]);
  const innerBone = bone(V(0.18, 0.02, 0.06), V(0.22, 0.02, 0.95), 0.035);
  const outerBone = bone(V(0, 0.02, 0), V(-0.55, 0.01, 1.0), 0.025);
  const wings = [];
  for (const s of [1, -1]) {
    const inner = new THREE.Group();
    inner.position.set(0.12, 0.06, 0.08 * s);
    inner.scale.z = s;
    const im = new THREE.Mesh(innerGeo, materials.membrane);
    const ib = new THREE.Mesh(innerBone, materials.skin);
    im.castShadow = ib.castShadow = true;
    inner.add(im, ib);
    const outer = new THREE.Group();
    outer.position.set(0.22, 0, 0.95);
    const om = new THREE.Mesh(outerGeo, materials.membrane);
    const ob = new THREE.Mesh(outerBone, materials.skin);
    om.castShadow = ob.castShadow = true;
    outer.add(om, ob);
    inner.add(outer);
    body.add(inner);
    wings.push({ inner, outer, s });
  }
  root.rotation.y = Math.PI; // face -x, towards the dragon
  root.userData.wings = wings;
  root.userData.body = body;
  return root;
}

// ---------------------------------------------------------------------------

export const SPAWN_X = 120;
const DESPAWN_X = -25;
// Destroyed structures don't vanish: they leave the active list (nothing collides with them or answers
// them any more) and sink into the ground with a slight tilt over WRECK_TIME seconds.
const COLLAPSE = { building: true, tower: true, tree: true, pine: true, stack: true, shroom: true }; // trees topple away instead of sinking // a tree topples away instead of sinking
const WRECK_TIME = 0.9;
export const PTERO_HEIGHTS = [0.95, 1.95, 3.2];
// Stages where some helicopters are gunners, and the loop they start from (all from the first).
const GUNNER_STAGES = { army: 0, siege: 0, inferno: 0 };
const SHELL_SPEED = 16; // on top of the ground speed
const SHELL_CLEAR = 0.9; // seconds between the last thing on the track passing and a shooter's shell arriving
// Crystal Rush (after a gunship falls): a river of crystals and nothing to dodge
const RUSH_STEP = 3.5; // units between crystals (sparse: every crystal also feeds the combo chain)
const RUSH_TAIL = 1.2; // the river ends this many seconds' run before the rush does: a clear run-in to the next obstacle
const JAM_PITCH = 2.5; // spacing of the cars in a traffic jam
const FLYERS = ['ptero', 'heli', 'shell', 'missile', 'dragonfly', 'vinepod', 'snowowl', 'hook', 'gull', 'drifter'];
// Off the ground when they spawn (no crystal arc over them); a hanging pod doesn't fly in faster than the ground.
const AIRBORNE = { ptero: true, heli: true, dragonfly: true, vinepod: true, snowowl: true, hook: true, gull: true, drifter: true };
// Chargers come at you faster than the ground scrolls.
const CHARGERS = { boulder: true, jeep: true, thornpod: true, snowball: true, forklift: true, crab: true, toad: true };
export const isFlyer = (type) => FLYERS.includes(type);
// What the smash does to each type: points when it breaks, 0 = too solid (jump it), 'reflect' = batted back.
export const SMASH = {
  cactusS: 10, cactusL: 10, ptero: 20, heli: 25, tank: 30, car: 20, tower: 40, fuel: 50, building: 50, pillar: 40, boulder: 15, jeep: 25, tree: 40, vinepod: 20, dragonfly: 20, icespike: 15, pine: 35, snowball: 10, snowowl: 20,
  crates: 10, stack: 45, forklift: 25, hook: 20, crab: 15, gull: 20, piergap: 0,
  puffball: 10, log: 20, shroom: 35, toad: 15, drifter: 20, sporepool: 0, sporepod: 0,
  rock: 0, hedgehog: 0, lava: 0, bog: 0, crevasse: 0, thornpod: 0, icicle: 0, meteor: 0, artillery: 0, shell: 'reflect', missile: 'reflect',
  shock: 0, beam: 0, ram: 'parry', // the Dreadnought's attacks: a ram is smashed to parry it
};
// Too tall to jump: smash it or burn it.
export const TALL = { tower: true, fuel: true, building: true, pillar: true, tree: true, pine: true, stack: true, shroom: true, ram: true };
// Can't be smashed, but nothing to clang off either: the smash just passes over.
export const SILENT = { lava: true, bog: true, crevasse: true, piergap: true, sporepool: true, sporepod: true, icicle: true, meteor: true, artillery: true, shock: true, beam: true };
// How each type must be answered. 'height': by the height it flies at (see respond()). The spawner,
// the tips and the autopilot all read this, so a new type can't be added without saying how to beat it.
export const RESPONSE = {
  cactusS: 'jump', cactusL: 'jump', rock: 'jump', hedgehog: 'jump', lava: 'jump', meteor: 'jump', artillery: 'jump', car: 'jump', tank: 'jump',
  boulder: 'jump', jeep: 'jump', // chargers: they come at you faster than the ground scrolls
  tower: 'smash', fuel: 'smash', building: 'smash', pillar: 'smash',
  tree: 'smash', bog: 'jump', // Thornwood: giant trees, bog pools
  icespike: 'jump', crevasse: 'jump', pine: 'smash', snowball: 'jump', icicle: 'jump', snowowl: 'height', // and rolling snowballs, falling icicles, owls // Frostfall: ice spikes (or shatter them), crevasses, frozen pines
  crates: 'jump', stack: 'smash', piergap: 'jump', forklift: 'jump', crab: 'jump', hook: 'height', gull: 'height', // Saltwind Harbor: crates, container stacks, gaps in the pier, forklifts and crabs (chargers), crane loads, gulls
  puffball: 'jump', log: 'jump', shroom: 'smash', sporepool: 'jump', toad: 'jump', drifter: 'height', sporepod: 'jump', // Lantern Hollow: puffballs, logs, giant mushrooms, spore pools, glow toads (chargers), spore drifters, falling spore pods
  thornpod: 'jump', vinepod: 'height', dragonfly: 'height', // a rolling burr, a pod on a vine (duck, or jump once it drops), a dragonfly
  ptero: 'height', heli: 'height', shell: 'height', missile: 'height',
  shock: 'jump', beam: 'height', ram: 'smash', // boss attacks: a shockwave on the ground, a laser at head height, a ram
};
/** 'jump' | 'duck' | 'under' | 'smash' for one obstacle: low flyers are jumped, mid ones ducked, high ones run under. */
export function respond(o) {
  const r = o.resp || RESPONSE[o.type]; // o.resp: an instance that differs from its type (a traffic jam must be smashed)
  if (r !== 'height') return r;
  const y = o.ty ?? o.y;
  return y > 2.5 ? 'under' : y > 1.5 ? 'duck' : 'jump';
}
// Spawn weights per stage: [type, weight, from loop] (the desert keeps Chrome's original table in
// _pickType). Rows with a loop number only join from that loop on, so every loop adds threats.
const TABLES = {
  army: [['tank', 22], ['heli', 20], ['jeep', 12], ['hedgehog', 14], ['tower', 12], ['fuel', 8], ['cactusS', 12], ['cactusL', 8], ['rock', 4], ['artillery', 10], ['tower', 8, 1], ['tank', 8, 2], ['jeep', 6, 1]],
  city: [['car', 30], ['building', 30], ['heli', 18], ['hedgehog', 14], ['tank', 12, 1]],
  siege: [['building', 22], ['tank', 20], ['heli', 18], ['car', 16], ['hedgehog', 12], ['fuel', 6], ['building', 8, 1], ['artillery', 8, 1]],
  ashlands: [['lava', 22], ['rock', 16], ['boulder', 10], ['meteor', 14], ['ptero', 18], ['pillar', 14], ['meteor', 10, 1], ['boulder', 6, 1]],
  // Thornwood: no army, the jungle itself is in the way
  jungle: [['bog', 18], ['tree', 14], ['rock', 10], ['boulder', 8], ['ptero', 8], ['dragonfly', 14], ['vinepod', 12], ['bog', 6, 1], ['thornpod', 8, 1]],
  thicket: [['tree', 18], ['bog', 14], ['thornpod', 14], ['vinepod', 16], ['dragonfly', 16], ['boulder', 6], ['ptero', 6], ['tree', 8, 1], ['vinepod', 6, 1]],
  // Frostfall: the mountain itself is in the way
  snowfield: [['icespike', 18], ['crevasse', 16], ['pine', 12], ['rock', 8], ['snowball', 12], ['snowowl', 16], ['ptero', 4], ['icicle', 10], ['crevasse', 6, 1], ['snowball', 6, 1]],
  glacier: [['crevasse', 18], ['icespike', 14], ['pine', 16], ['snowball', 14], ['icicle', 14], ['snowowl', 16], ['boulder', 4], ['pine', 6, 1], ['icicle', 8, 1]],
  // Saltwind Harbor: the port itself is in the way (gunboats shell the quay from the water: the artillery's rules)
  dockside: [['crates', 18], ['piergap', 14], ['stack', 10], ['forklift', 10], ['gull', 16], ['hook', 10], ['crab', 12], ['artillery', 6, 1], ['crab', 6, 1]],
  yard: [['stack', 18], ['crates', 12], ['hook', 16], ['forklift', 12], ['gull', 14], ['crab', 10], ['piergap', 8], ['artillery', 8], ['stack', 6, 1], ['hook', 6, 1]],
  // Lantern Hollow: the glowing forest itself is in the way
  glowcap: [['puffball', 18], ['sporepool', 14], ['shroom', 12], ['log', 10], ['drifter', 16], ['toad', 12], ['sporepod', 8], ['toad', 6, 1], ['sporepod', 6, 1]],
  sporethicket: [['shroom', 18], ['sporepool', 12], ['toad', 14], ['drifter', 16], ['sporepod', 12], ['puffball', 10], ['log', 10], ['shroom', 6, 1], ['sporepod', 8, 1]],
  inferno: [['tank', 16], ['heli', 16], ['jeep', 8], ['lava', 14], ['meteor', 12], ['artillery', 8], ['tower', 10], ['fuel', 8], ['pillar', 10], ['rock', 8], ['hedgehog', 6], ['pillar', 6, 1]],
};

/** A rolling boulder: a lumpy stone ball, radius about 0.8 (the jitter is keyed on position, so the faces stay closed). */
function buildBoulder() {
  const g = new THREE.IcosahedronGeometry(0.8, 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.9 + 0.1 * Math.sin(x * 7.1 + y * 5.3) * Math.cos(z * 6.7 - x * 2.1) + 0.05 * Math.sin(y * 13.0 + z * 11.0);
    p.setXYZ(i, x * k, y * k * 0.94, z * k);
  }
  g.computeVertexNormals();
  return setVertexColor(g, 0xa47c5c); // the rock material multiplies its texture by vertex colour
}

/** An army jeep, nose toward -x: body in olive drab, roll bar and gun, wheels; headlights separately (they glow). */
function buildJeep() {
  const part = (g, c, x, y, z) => setVertexColor(g.translate(x, y, z), c);
  const OD = 0x5b6236, DARK = 0x2b2f22, TYRE = 0x1b1b1b;
  const parts = [
    part(new RoundedBoxGeometry(2.6, 0.55, 1.5, 2, 0.1), OD, 0, 0.78, 0),
    part(new THREE.BoxGeometry(0.95, 0.24, 1.42), OD, -0.82, 1.15, 0), // hood
    part(new THREE.BoxGeometry(1.15, 0.42, 1.5), OD, 0.68, 1.22, 0), // rear tub
    part(new THREE.BoxGeometry(0.08, 0.52, 1.38), DARK, -0.32, 1.5, 0), // windshield frame
    part(new THREE.BoxGeometry(0.4, 0.06, 1.6), DARK, -1.25, 0.62, 0), // bumper
    part(new THREE.BoxGeometry(0.08, 0.55, 0.08), DARK, 0.95, 1.7, -0.66), // roll bar
    part(new THREE.BoxGeometry(0.08, 0.55, 0.08), DARK, 0.95, 1.7, 0.66),
    part(new THREE.BoxGeometry(0.08, 0.08, 1.4), DARK, 0.95, 1.96, 0),
    part(new THREE.BoxGeometry(0.34, 0.2, 0.2), DARK, 0.6, 1.98, 0), // mounted gun
    part(new THREE.CylinderGeometry(0.045, 0.045, 1.0, 6).rotateZ(Math.PI / 2), DARK, 0.0, 2.0, 0),
    part(new THREE.CylinderGeometry(0.38, 0.38, 0.22, 14).rotateZ(Math.PI / 2), TYRE, 1.38, 1.0, 0), // spare
  ];
  for (const x of [-0.85, 0.85]) for (const z of [-0.74, 0.74]) parts.push(part(new THREE.CylinderGeometry(0.42, 0.42, 0.32, 14).rotateX(Math.PI / 2), TYRE, x, 0.42, z));
  const lights = mergeLoose([0.5, -0.5].map((z) => part(new THREE.BoxGeometry(0.06, 0.14, 0.24), 0xfff1cf, -1.31, 0.95, z)));
  return { body: mergeLoose(parts), lights };
}

export class Obstacles {
  constructor(scene, tex) {
    this.scene = scene;
    this.rand = mulberry32(2024);
    this.active = [];
    this.wrecks = []; // collapsing structures (see COLLAPSE)
    this.pools = {
      cactusS: [], cactusL: [], rock: [], ptero: [], tank: [], heli: [], shell: [], missile: [],
      tower: [], fuel: [], hedgehog: [], building: [], car: [], lava: [], meteor: [], artillery: [], pillar: [], boulder: [], jeep: [], tree: [], bog: [], thornpod: [], vinepod: [], dragonfly: [], icespike: [], crevasse: [], pine: [], snowball: [], icicle: [],
      crates: [], stack: [], piergap: [], forklift: [], hook: [], crab: [], gull: [],
      puffball: [], log: [], shroom: [], sporepool: [], toad: [], drifter: [], sporepod: [], snowowl: [],
      shock: [], beam: [], ram: [],
    };
    this.city = null; // set by the game: builds the city's buildings and cars
    this.volcano = null; // set by the game: builds lava pools, meteors and basalt pillars
    this.jungle = null; // set by the game: builds Thornwood's trees and bogs
    this.frost = null; // set by the game: builds Frostfall's ice spikes, crevasses and pines
    this.harbor = null; // set by the game: builds Saltwind Harbor's crates, stacks, gaps, forklifts, loads, crabs and gulls
    this.hollow = null; // set by the game: builds Lantern Hollow's puffballs, logs, mushrooms, pools, toads, drifters and pods
    this.levelTight = 0; // harder levels tighten gaps and arm more tanks
    this.onMeteor = null;
    this.time = 0;
    this.mil = new Military(tex);
    this.stage = 'desert';
    this.cycle = 0;
    this.spawning = true;
    this.night = 0;
    this.warnings = []; // [{x, y}] incoming shells being aimed, for the HUD
    this.crystals = null; // set by the game: crystal patterns are laid out with the obstacles
    this.jump = { v: 19.6, g: 58 }; // the dragon's full jump, used to lay crystals along its arc
    this.director = new Director(); // tempo phases and set pieces (Patterns.js)
    this.onPiece = null; // set by the game: a set piece began spawning (for its banner)
    this.script = []; // Bootcamp: items spawned one at a time before anything else ({type, n, y, prompt})
    this.rushT = 0;
    this.onFire = null;
    this.root = new THREE.Group();
    scene.add(this.root);

    this.cactusMat = new THREE.MeshStandardMaterial({
      map: tex.cactus.map, normalMap: tex.cactus.normalMap, normalScale: new THREE.Vector2(0.8, 0.8),
      vertexColors: true, roughness: 0.72, metalness: 0,
    });
    this.rockMat = new THREE.MeshStandardMaterial({
      map: tex.rock.map, normalMap: tex.rock.normalMap, vertexColors: true, roughness: 0.92, metalness: 0,
    });
    // Flyers get a warm rim glow around their silhouettes (stronger after dark) so they read against
    // any sky. The shared uniform is set from the night level in update().
    this.rim = { uRim: { value: 0.5 } };
    this.rimBoost = 1;
    // rim colour and a body shade are uniforms per material, so a world can restyle them without a recompile
    const rimmed = (m, color, shade = { value: 1 }) => {
      const u = { uRimC: { value: color }, uShade: shade };
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, this.rim, u);
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uRim;\nuniform vec3 uRimC;\nuniform float uShade;')
          .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= uShade;')
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
            float rimF = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.5);
            totalEmissiveRadiance += uRimC * rimF * uRim;`);
      };
      return m;
    };
    const rimC = (this.pteroRimC = new THREE.Color(1.0, 0.78, 0.5));
    this.pteroShade = { value: 1 };
    // Thornwood's dragonflies: a metallic teal body with the flyers' rim, and glassy wings
    // Frostfall's snow owls: white, with the flyers' rim so they read against the snow and the aurora
    this.owlMats = {
      body: rimmed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), rimC, this.pteroShade),
      eye: new THREE.MeshStandardMaterial({ color: 0x221400, emissive: 0xffa020, emissiveIntensity: 2, roughness: 0.3 }),
    };
    this.flyMats = {
      body: rimmed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.45 }), rimC, this.pteroShade),
      wing: new THREE.MeshStandardMaterial({ color: 0xb8e8e4, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }),
    };
    this.pteroMats = {
      skin: rimmed(new THREE.MeshStandardMaterial({ normalMap: tex.scales.normalMap, vertexColors: true, roughness: 0.7 }), rimC, this.pteroShade),
      membrane: rimmed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), rimC, this.pteroShade),
      eye: new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffbb33, emissiveIntensity: 2.5, roughness: 0.25 }),
    };

    // pre-built variants
    const r = mulberry32(99);
    this.cactusVariants = { cactusS: [], cactusL: [] };
    for (let i = 0; i < 6; i++) {
      this.cactusVariants.cactusS.push(buildCactus(r, { height: 1.0 + r() * 0.4, radius: 0.17 + r() * 0.05, arms: r() < 0.45 ? 1 : 0 }));
      this.cactusVariants.cactusL.push(buildCactus(r, { height: 1.65 + r() * 0.55, radius: 0.24 + r() * 0.06, arms: 1 + (r() < 0.55 ? 1 : 0) }));
    }
    this.rockVariants = [];
    for (let i = 0; i < 4; i++) {
      const w = 1.3 + r() * 0.5, h = 0.85 + r() * 0.3;
      this.rockVariants.push({ geometry: buildRock(50 + i, w, h, 1.1 + r() * 0.4), w, h });
    }
    // baked shading where cacti and rocks meet the sand (and under the cactus arms)
    for (const v of [...this.cactusVariants.cactusS, ...this.cactusVariants.cactusL, ...this.rockVariants]) bakeAO(v.geometry);
    // helicopters (and the missiles sharing their paint) get a subtler version of the same rim
    rimmed(this.mil.mats.paint, new THREE.Color(0.75, 0.85, 1.0));
    this.lastType = null;
    this.repeat = 0;
    this.nextGap = 30;
    this.ease = 1; // a Wild Run's first worlds leave more room between obstacles (never less than 1)
    this.uidSeq = 0;
  }

  /**
   * seed: the run's seed. Every spawn draws from its own stream (seed, spawn index), so the sequence of
   * types and variants is the same for everyone on that seed even when speeds (and so gaps) differ.
   */
  /** Flyers must read against every world. In the volcano a warm rim and an orange-lit hide vanished
   *  against the lava, so there pterodactyls turn into dark silhouettes with a bright, icy rim. */
  setBiome(name) {
    const volc = name === 'volcano';
    if (volc) this.pteroRimC.setRGB(0.32, 0.66, 1.0);
    else this.pteroRimC.setRGB(1.0, 0.78, 0.5);
    this.pteroShade.value = volc ? 0.32 : 1;
    this.rimBoost = volc ? 1.85 : name === 'harbor' ? 0.45 : 1;
  }

  reset(seed = this.seed ?? 2024) {
    this.script = [];
    for (const o of this.active) this._release(o);
    this.active.length = 0;
    for (const w of this.wrecks) this._release(w);
    this.wrecks.length = 0;
    this.seed = seed >>> 0;
    this.spawnIdx = 0;
    this.rand = mulberry32(hash32(this.seed, 0x5eed));
    this.lastType = null;
    this.repeat = 0;
    this.nextGap = 40;
    this.firstSpawnX = 72;
    this.pendingShooter = false;
    this.spawning = true;
    this.warnings.length = 0;
    this.director.reset(hash32(this.seed, 0xd1ec));
    this.rushT = 0;
    this.fillX = null;
    this.holdSpawns = false;
  }

  /**
   * Wild Run: the next stretch is laid at once, near to far, from x units ahead (behind a Crystal Rush, if one is
   * running). Normally everything comes in from the far end, which leaves about 8 empty seconds at these speeds.
   * Gaps, set pieces and the spawn stream are the usual ones; only what fires is left out (it needs its full run-in).
   */
  startFill(x) {
    this.fillX = x;
    this.pendingShooter = false;
    this.director.queue.length = 0;
  }

  /** Where a stretch laid behind a Crystal Rush of t seconds may start: past its last crystal, with time to look up. */
  rushEnd(t, speed) {
    return 12 + Math.max(11, speed) * (t - RUSH_TAIL) + 0.9 * speed;
  }

  /**
   * Crystal Rush: for t seconds nothing spawns, and a river of crystals is laid at once from just ahead of
   * the monster, as long as the rush minus a clear run-in, so it is on screen with the banner in either view.
   */
  startRush(t, speed) {
    this.rushT = t;
    this.firstSpawnX = null; // the first obstacle after it comes in from the far end, behind the last crystal
    this.director.queue.length = 0;
    const x0 = 12; // time to land if the rush starts mid-jump
    const len = Math.min(SPAWN_X - x0, Math.max(11, speed) * (t - RUSH_TAIL));
    for (let k = 0, x = x0; x < x0 + len; k++, x += RUSH_STEP) this.crystals?.add(x, 1.0 + 0.22 * Math.sin(k * 0.45));
  }

  /** How an obstacle must be answered: 'jump' | 'duck' | 'under' | 'smash' (also used by the autopilot). */
  respond(o) {
    return respond(o);
  }

  /** Whether a type is answered by its flight height (flyers and projectiles). */
  flies(o) {
    return RESPONSE[o.type] === 'height';
  }

  _acquire(type) {
    const pool = this.pools[type];
    let o = pool.pop();
    if (!o) o = { type, group: new THREE.Group(), boxes: [], width: 0, x: 0, y: 0, vx: 0, t: 0, ptero: null, model: null };
    o.group.visible = true;
    o.dead = false;
    o.passed = false;
    o.near = Infinity; // smallest vertical clearance seen while overlapping the dragon (close calls)
    o.projectile = false;
    o.shooter = false;
    o.reflected = false;
    o.clanged = false;
    o.cried = false; // its incoming sound (screech, whistle) has played
    o.uid = ++this.uidSeq; // crystals arcing over it are tied to it (Crystals.release)
    o.smashLead = null; // its distance from the jaws when the smash was pressed (PERFECT timing)
    o.lateDuck = false; // the monster ducked under it at the last moment (an honest close call)
    o.z0 = 0; // 3D only: where it comes in from the side before locking onto the track
    o.vm = 0;
    o.resp = null; // answer override for this instance (see respond)
    o.jam = 0; // cars in a traffic jam
    o.mine = false; // an artillery strike dropped by a gunship (spawnMine)
    o.script = null; // the Bootcamp item it came from
    o.prompt = null; // Bootcamp: what the player is asked to do about it
    o.coached = false;
    o.smash = SMASH[type];
    o.tall = !!TALL[type];
    o.t = this.rand() * 10;
    o.group.rotation.set(0, 0, 0);
    this.root.add(o.group);
    return o;
  }

  _release(o) {
    o.group.visible = false;
    this.root.remove(o.group);
    this.pools[o.type].push(o); // children stay: the next spawn of this object restyles them
  }

  _spawnStructure(kind) {
    const o = this._acquire(kind);
    this._model(o, () => this.mil.makeStructure(kind));
    o.boxes.length = 0;
    if (kind === 'tower') { o.boxes.push([-0.8, 0, 0.8, 3.0], [-0.9, 3.0, 0.9, 4.8]); o.width = 1.9; }
    else if (kind === 'fuel') { o.boxes.push([-1.0, 0, 1.0, 3.7]); o.width = 2.3; }
    else { o.boxes.push([-0.6, 0, 0.6, 0.95]); o.width = 1.4; }
    o.vx = 0;
    return o;
  }

  _spawnBuilding() {
    const o = this._acquire('building');
    if (!o.model) {
      o.model = this.city.makeBuilding(this.rand);
      o.group.add(o.model);
    } else this.city.restyleBuilding(o.model, this.rand);
    const { w, h } = o.model.userData;
    o.boxes.length = 0;
    o.boxes.push([-w / 2, 0, w / 2, h]);
    o.width = w;
    o.vx = 0;
    return o;
  }

  _spawnBoulder(speed) {
    const o = this._acquire('boulder');
    if (!o.parts) {
      this.boulderGeo ||= buildBoulder();
      const m = new THREE.Mesh(this.boulderGeo, this.rockMat);
      m.castShadow = m.receiveShadow = true;
      o.parts = [m];
      o.group.add(m);
    }
    o.r = 0.78;
    o.parts[0].position.y = o.r;
    o.parts[0].rotation.order = 'ZYX'; // rolls about the world z axis whatever its starting tumble
    o.parts[0].rotation.set(this.rand() * 6.28, 0, 0);
    o.boxes.length = 0;
    o.boxes.push([-0.68, 0, 0.68, 1.45]);
    o.width = 1.6;
    o.vx = 2.5 + this.rand() * 2 + (speed > 18 ? 1 : 0);
    return o;
  }

  _spawnJeep(speed) {
    const o = this._acquire('jeep');
    if (!o.parts) {
      if (!this.jeepGeo) {
        this.jeepGeo = buildJeep();
        bakeAO(this.jeepGeo.body);
        this.jeepMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.2 });
        this.jeepLightMat = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(3, 3, 3) });
      }
      const body = new THREE.Mesh(this.jeepGeo.body, this.jeepMat);
      body.castShadow = true;
      o.parts = [body, new THREE.Mesh(this.jeepGeo.lights, this.jeepLightMat)];
      o.group.add(...o.parts);
    }
    o.boxes.length = 0;
    o.boxes.push([-1.3, 0, 1.3, 1.3], [0.45, 1.3, 1.05, 1.85]);
    o.width = 2.7;
    o.vx = 3.5 + this.rand() * 2.5 + (speed > 18 ? 1 : 0);
    return o;
  }

  /** A car, or with jam = 2..3 a pile-up of that many cars, too long to jump: one smash takes the lot. */
  _spawnCar(jam = 0) {
    const o = this._acquire('car');
    if (!o.model) {
      o.model = this.city.makeCar(this.rand);
      o.group.add(o.model);
    } else this.city.restyleCar(o.model, this.rand);
    const extra = (o.jamCars ||= []);
    const n = Math.max(1, jam);
    o.boxes.length = 0;
    for (let i = 0; i < 3; i++) {
      const m = i === 0 ? o.model : extra[i - 1] || (extra[i - 1] = o.group.add(this.city.makeCar(this.rand)).children.at(-1));
      m.visible = i < n;
      if (i >= n) continue;
      if (i > 0) this.city.restyleCar(m, this.rand);
      const x = (i - (n - 1) / 2) * JAM_PITCH;
      m.position.x = x;
      m.rotation.y = n > 1 ? (this.rand() - 0.5) * 0.3 : 0; // nose to tail at odd angles
      o.boxes.push([x - 1.1, 0, x + 1.1, 1.15]);
    }
    o.width = 2.2 + (n - 1) * JAM_PITCH;
    o.vx = 0;
    if (jam) {
      o.jam = n;
      o.resp = 'smash';
      o.smash = Math.round(SMASH.car * 1.5); // one bite, a little more than one car
    }
    return o;
  }

  _spawnLava() {
    const o = this._acquire('lava');
    const m = this._model(o, () => this.volcano.makeLava());
    const w = 2.2 + this.rand() * 1.6;
    m.scale.set(w / 2, 1, 1.25);
    o.boxes.length = 0;
    o.boxes.push([-w / 2 + 0.35, 0, w / 2 - 0.35, 0.3]);
    o.width = w;
    o.vx = 0;
    return o;
  }

  /** A meteor: a marker on the sand first, then a fireball lands on it and leaves a burning crater. */
  _spawnMeteor() {
    const o = this._acquire('meteor');
    const { ring, ball, crater } = this._model(o, () => this.volcano.makeMeteor()).userData;
    ring.visible = true;
    ball.visible = false;
    crater.visible = false;
    o.landed = false;
    o.fallT = -1;
    o.boxes.length = 0; // harmless until it lands
    o.width = 2.3;
    o.vx = 0;
    return o;
  }

  /** An artillery strike: a target marker first, then a shell drops on it and leaves a crater to jump. */
  _spawnArtillery() {
    const o = this._acquire('artillery');
    const { ring, ball, crater } = this._model(o, () => this.mil.makeArtillery()).userData;
    ring.visible = true;
    ball.visible = false;
    crater.visible = false;
    o.landed = false;
    o.fallT = -1;
    o.boxes.length = 0; // harmless until it lands
    o.width = 2.3;
    o.vx = 0;
    return o;
  }

  /** A bog pool: jump it (like lava, but dark water ringed with reeds). */
  _spawnBog() {
    const o = this._acquire('bog');
    const m = this._model(o, () => this.jungle.makeBog());
    const w = 2.2 + this.rand() * 1.6;
    m.scale.set(w / 2, 1, 1.25);
    o.boxes.length = 0;
    o.boxes.push([-w / 2 + 0.35, 0, w / 2 - 0.35, 0.3]);
    o.width = w;
    o.vx = 0;
    return o;
  }

  /** An ice spike cluster: jump it, or smash it to shatter it. */
  _spawnSpikes() {
    const o = this._acquire('icespike');
    const m = this._model(o, () => this.frost.makeSpikes());
    m.rotation.y = this.rand() * Math.PI * 2;
    o.boxes.length = 0;
    o.boxes.push([-0.5, 0, 0.5, 1.0]);
    o.width = 1.2;
    o.vx = 0;
    return o;
  }

  /** A crevasse: a gap in the snow to jump (like lava, but a black-blue drop with ice at its lips). */
  _spawnCrevasse() {
    const o = this._acquire('crevasse');
    const m = this._model(o, () => this.frost.makeCrevasse());
    const w = 2.2 + this.rand() * 1.6;
    m.scale.set(w / 2, 1, 1);
    o.boxes.length = 0;
    o.boxes.push([-w / 2 + 0.35, 0, w / 2 - 0.35, 0.3]);
    o.width = w;
    o.vx = 0;
    return o;
  }

  /** A snowball rolling at you (a charger): jump it, or smash it into powder. */
  _spawnSnowball(speed) {
    const o = this._acquire('snowball');
    if (!o.parts) {
      const m = this.frost.makeSnowball();
      o.parts = [m];
      o.group.add(m);
    }
    o.r = 0.76;
    o.parts[0].position.y = o.r;
    o.parts[0].rotation.order = 'ZYX';
    o.parts[0].rotation.set(this.rand() * 6.28, 0, 0);
    o.boxes.length = 0;
    o.boxes.push([-0.66, 0, 0.66, 1.42]);
    o.width = 1.6;
    o.vx = 2.5 + this.rand() * 2 + (speed > 18 ? 1 : 0);
    return o;
  }

  /** An icicle: a marker on the snow first, then an icicle drops straight onto it and leaves shards to jump. */
  _spawnIcicle() {
    const o = this._acquire('icicle');
    const { ring, ball, crater } = this._model(o, () => this.frost.makeIcicle()).userData;
    ring.visible = true;
    ball.visible = false;
    crater.visible = false;
    o.landed = false;
    o.fallT = -1;
    o.boxes.length = 0; // harmless until it lands
    o.width = 2.3;
    o.vx = 0;
    return o;
  }

  /** A snow owl: glides in at one of the three flyer heights (like a pterodactyl), slow wingbeats. */
  _spawnOwl(speed) {
    const o = this._acquire('snowowl');
    this._model(o, () => this.frost.makeOwl(this.owlMats));
    o.y = PTERO_HEIGHTS[Math.floor(this.rand() * PTERO_HEIGHTS.length)];
    o.boxes.length = 0;
    o.boxes.push([-0.6, -0.15, 0.6, 0.18]);
    o.width = 1.6;
    o.vx = speed > 16 ? 1.5 + this.rand() * 2.0 : 0.6;
    return o;
  }

  /** A frozen pine: too tall to jump, smash it or burn it. */
  _spawnPine() {
    const o = this._acquire('pine');
    const m = this._model(o, () => this.frost.makePine());
    m.rotation.y = this.rand() * Math.PI * 2;
    o.boxes.length = 0;
    o.boxes.push([-0.8, 0, 0.8, 4.6]);
    o.width = 1.7;
    o.vx = 0;
    return o;
  }

  // ------------------------------------------------------------------ Saltwind Harbor

  /** A stack of wooden crates: jump it, or smash it to kindling. */
  _spawnCrates() {
    const o = this._acquire('crates');
    const m = this._model(o, () => this.harbor.makeCrates());
    m.rotation.y = (this.rand() - 0.5) * 0.5;
    o.boxes.length = 0;
    o.boxes.push([-0.6, 0, 0.6, 1.0]);
    o.width = 1.3;
    o.vx = 0;
    return o;
  }

  /** Three shipping containers stacked: too tall to jump, smash it (it collapses like a building) or burn it. */
  _spawnStack() {
    const o = this._acquire('stack');
    this.harbor.restyleStack(this._model(o, () => this.harbor.makeStack()), this.rand);
    o.boxes.length = 0;
    o.boxes.push([-1.35, 0, 1.35, 3.9]);
    o.width = 2.8;
    o.vx = 0;
    return o;
  }

  /** A gap in the pier, water below: jump it (the crevasse's rules, broken concrete and rebar at its lips). */
  _spawnPierGap() {
    const o = this._acquire('piergap');
    const m = this._model(o, () => this.harbor.makeGap());
    const w = 2.2 + this.rand() * 1.6;
    m.scale.set(w / 2, 1, 1);
    o.boxes.length = 0;
    o.boxes.push([-w / 2 + 0.35, 0, w / 2 - 0.35, 0.3]);
    o.width = w;
    o.vx = 0;
    return o;
  }

  /** A forklift driving at you (a charger, like the jeep): jump it, or smash it. */
  _spawnForklift(speed) {
    const o = this._acquire('forklift');
    this._model(o, () => this.harbor.makeForklift());
    o.boxes.length = 0;
    o.boxes.push([-1.3, 0, 1.3, 1.25], [-0.8, 1.25, 0.85, 1.62]);
    o.width = 2.7;
    o.vx = 3.2 + this.rand() * 2.2 + (speed > 18 ? 1 : 0);
    return o;
  }

  /** A crate swinging from a crane: the vine pod's rules (lowered to head height, or its cable snaps and it drops). */
  _spawnHook() {
    const o = this._acquire('hook');
    this._model(o, () => this.harbor.makeHook());
    o.drop = this.rand() < 0.4;
    o.ty = o.drop ? 0.38 : PTERO_HEIGHTS[1];
    o.y0 = o.drop ? 4.6 : 7.5;
    o.y = o.y0;
    o.vy = 0;
    o.snapped = false;
    o.landed = false;
    o.retract = 0;
    o.model.userData.vine.position.y = 0;
    o.model.userData.vine.visible = true;
    o.model.userData.pod.rotation.set(0, 0, 0);
    o.boxes.length = 0;
    o.boxes.push(o.drop ? [-0.42, -0.38, 0.42, 0.3] : [-0.42, -0.32, 0.42, 0.28]);
    o.width = 1.0;
    o.vx = 0;
    return o;
  }

  /** A giant crab scuttling sideways at you (a charger): jump it, or smash it. */
  _spawnCrab(speed) {
    const o = this._acquire('crab');
    this._model(o, () => this.harbor.makeCrab());
    o.boxes.length = 0;
    o.boxes.push([-0.72, 0, 0.72, 0.95]);
    o.width = 1.6;
    o.vx = 2.4 + this.rand() * 2 + (speed > 18 ? 1 : 0);
    return o;
  }

  /** A gull: glides in at one of the three flyer heights, quick wingbeats. */
  _spawnGull(speed) {
    const o = this._acquire('gull');
    this._model(o, () => this.harbor.makeGull(this.owlMats));
    o.y = PTERO_HEIGHTS[Math.floor(this.rand() * PTERO_HEIGHTS.length)];
    o.boxes.length = 0;
    o.boxes.push([-0.6, -0.15, 0.6, 0.18]);
    o.width = 1.6;
    o.vx = speed > 16 ? 1.8 + this.rand() * 2.0 : 0.8;
    return o;
  }

  // ------------------------------------------------------------------ Lantern Hollow

  /** A cluster of puffballs: jump it, or smash it into a cloud of spores. */
  _spawnPuffballs() {
    const o = this._acquire('puffball');
    const m = this._model(o, () => this.hollow.makePuffballs());
    m.rotation.y = this.rand() * Math.PI * 2;
    o.boxes.length = 0;
    o.boxes.push([-0.55, 0, 0.55, 0.9]);
    o.width = 1.3;
    o.vx = 0;
    return o;
  }

  /** A mossy log across the trail, glowing shelf fungus along it: jump it, or smash it. */
  _spawnLog() {
    const o = this._acquire('log');
    this._model(o, () => this.hollow.makeLog());
    o.boxes.length = 0;
    o.boxes.push([-1.05, 0, 1.05, 0.85]);
    o.width = 2.3;
    o.vx = 0;
    return o;
  }

  /** A giant mushroom: too tall to jump, smash it (it topples like a tree) or burn it. */
  _spawnShroom() {
    const o = this._acquire('shroom');
    const m = this._model(o, () => this.hollow.makeShroom());
    m.rotation.y = this.rand() * Math.PI * 2;
    o.boxes.length = 0;
    o.boxes.push([-0.85, 0, 0.85, 4.6]);
    o.width = 1.9;
    o.vx = 0;
    return o;
  }

  /** A pool of glowing spores: jump it (the bog's rules). */
  _spawnSporePool() {
    const o = this._acquire('sporepool');
    const m = this._model(o, () => this.hollow.makePool());
    const w = 2.2 + this.rand() * 1.6;
    m.scale.set(w / 2, 1, 1.25);
    o.boxes.length = 0;
    o.boxes.push([-w / 2 + 0.35, 0, w / 2 - 0.35, 0.3]);
    o.width = w;
    o.vx = 0;
    return o;
  }

  /** A glow toad hopping at you (a charger): jump it, or smash it. */
  _spawnToad(speed) {
    const o = this._acquire('toad');
    this._model(o, () => this.hollow.makeToad());
    o.boxes.length = 0;
    o.boxes.push([-0.7, 0, 0.7, 1.0]);
    o.width = 1.6;
    o.vx = 2.4 + this.rand() * 2 + (speed > 18 ? 1 : 0);
    return o;
  }

  /** A spore drifter: floats in at one of the three flyer heights, its bell pulsing. */
  _spawnDrifter(speed) {
    const o = this._acquire('drifter');
    this._model(o, () => this.hollow.makeDrifter(this.owlMats));
    o.y = PTERO_HEIGHTS[Math.floor(this.rand() * PTERO_HEIGHTS.length)];
    o.boxes.length = 0;
    o.boxes.push([-0.6, -0.15, 0.6, 0.18]);
    o.width = 1.6;
    o.vx = speed > 16 ? 1.4 + this.rand() * 1.8 : 0.6;
    return o;
  }

  /** A spore pod: a marker on the moss first, then the pod drops straight onto it and bursts, spores to jump. */
  _spawnSporePod() {
    const o = this._acquire('sporepod');
    const { ring, ball, crater } = this._model(o, () => this.hollow.makeSporePod()).userData;
    ring.visible = true;
    ball.visible = false;
    crater.visible = false;
    o.landed = false;
    o.fallT = -1;
    o.boxes.length = 0; // harmless until it lands
    o.width = 2.3;
    o.vx = 0;
    return o;
  }

  _animateToad(o) {
    const k = Math.abs(Math.sin(o.t * 5.5));
    o.model.position.y = 0.3 * k;
    o.model.rotation.z = -0.18 * k;
  }

  _animateDrifter(o) {
    o.model.userData.bell.scale.set(1 + 0.08 * Math.sin(o.t * 4), 1 - 0.12 * Math.sin(o.t * 4), 1 + 0.08 * Math.sin(o.t * 4));
    o.model.position.y = 0.07 * Math.sin(o.t * 2);
  }

  _animateCrab(o) {
    const { legs, claws } = o.model.userData;
    for (const L of legs) L.pivot.rotation.z = 0.28 * Math.sin(o.t * 17 + L.ph);
    claws.rotation.x = 0.06 * Math.sin(o.t * 5);
    o.model.position.y = 0.03 * Math.abs(Math.sin(o.t * 17));
  }

  _animateGull(o) {
    for (const { w, s } of o.model.userData.wings) w.rotation.x = s * (0.1 + 0.55 * Math.sin(o.t * 9));
    o.model.position.y = 0.05 * Math.sin(o.t * 9 + 1.2);
  }

  /** A thorn pod: a spiny burr rolling at you. Too spiny to smash: jump it. */
  _spawnThornPod(speed) {
    const o = this._acquire('thornpod');
    if (!o.parts) {
      const m = this.jungle.makeThornPod();
      o.parts = [m];
      o.group.add(m);
    }
    o.r = 0.72;
    o.parts[0].position.y = o.r;
    o.parts[0].rotation.order = 'ZYX';
    o.parts[0].rotation.set(this.rand() * 6.28, 0, 0);
    o.boxes.length = 0;
    o.boxes.push([-0.62, 0, 0.62, 1.35]);
    o.width = 1.5;
    o.vx = 3 + this.rand() * 2 + (speed > 18 ? 1 : 0);
    return o;
  }

  /**
   * A seed pod on a vine. Most are lowered from the canopy to head height (duck, or smash it); on some the
   * vine snaps and the pod drops onto the trail (jump it). Either way its height is settled by x = 50,
   * well over a second before it arrives.
   */
  _spawnVinePod() {
    const o = this._acquire('vinepod');
    this._model(o, () => this.jungle.makeVinePod());
    o.drop = this.rand() < 0.4;
    o.ty = o.drop ? 0.35 : PTERO_HEIGHTS[1];
    o.y0 = o.drop ? 4.6 : 7.5;
    o.y = o.y0;
    o.vy = 0;
    o.snapped = false;
    o.landed = false;
    o.retract = 0;
    o.model.userData.vine.position.y = 0;
    o.model.userData.vine.visible = true;
    o.model.userData.pod.rotation.set(0, 0, 0);
    o.boxes.length = 0;
    o.boxes.push(o.drop ? [-0.42, -0.35, 0.42, 0.3] : [-0.4, -0.2, 0.4, 0.25]);
    o.width = 1.0;
    o.vx = 0;
    return o;
  }

  _updateVinePod(o, dt) {
    const { pod, vine } = o.model.userData;
    if (!o.drop) {
      o.y = o.ty + (o.y0 - o.ty) * smooth(50, 85, o.x);
      pod.rotation.z = 0.12 * Math.sin(o.t * 2.1);
      return;
    }
    if (!o.snapped && o.x < 66) o.snapped = true;
    if (o.snapped && !o.landed) {
      o.vy -= 30 * dt;
      o.y += o.vy * dt;
      if (o.y <= o.ty) { o.y = o.ty; o.landed = true; }
    }
    // the snapped vine springs back up into the canopy
    // (the vine hangs from the group, so it is held at its old height plus the spring-back)
    if (o.snapped) {
      o.retract += 14 * dt;
      vine.position.y = o.y0 - o.y + o.retract;
      vine.visible = o.retract < 10;
    }
    pod.rotation.z = o.landed ? 0.3 : 0.12 * Math.sin(o.t * 2.1);
  }

  /** A giant dragonfly: darts up and down far off, then holds one flyer height from x = 50. */
  _spawnDragonfly(speed) {
    const o = this._acquire('dragonfly');
    this._model(o, () => this.jungle.makeDragonfly(this.flyMats));
    o.ty = PTERO_HEIGHTS[Math.floor(this.rand() * PTERO_HEIGHTS.length)];
    o.y = o.ty;
    o.boxes.length = 0;
    o.boxes.push([-0.55, -0.12, 0.75, 0.16]);
    o.width = 1.6;
    o.vx = speed > 16 ? 2 + this.rand() * 2.0 : 1;
    return o;
  }

  _animateDragonfly(o) {
    for (const { w, s, ph } of o.model.userData.wings) w.rotation.x = s * 0.55 * Math.sin(o.t * 48 + ph);
    o.model.rotation.z = 0.08 * Math.sin(o.t * 3.1);
  }

  /** A giant tree: too tall to jump, smash it or burn it. */
  _spawnTree() {
    const o = this._acquire('tree');
    const m = this._model(o, () => this.jungle.makeTree());
    m.rotation.y = this.rand() * Math.PI * 2;
    o.boxes.length = 0;
    o.boxes.push([-0.9, 0, 0.9, 4.6]);
    o.width = 1.9;
    o.vx = 0;
    return o;
  }

  _spawnPillar() {
    const o = this._acquire('pillar');
    this._model(o, () => this.volcano.makePillar());
    o.boxes.length = 0;
    o.boxes.push([-0.9, 0, 0.9, 4.4]);
    o.width = 1.9;
    o.vx = 0;
    return o;
  }

  _updateMeteor(o, dt, speed) {
    if (o.landed) return;
    const { ring, ball } = o.model.userData;
    ring.material.opacity = 0.45 + 0.35 * Math.sin(o.t * 12);
    // falls for a second, timed to land well ahead of the dragon (on screen in 2D)
    if (o.fallT < 0 && o.x < 18 + speed) o.fallT = 0;
    if (o.fallT < 0) return;
    o.fallT += dt;
    const k = Math.min(1, o.fallT);
    ball.visible = true;
    if (o.mine) ball.position.set((o.fromX - o.x) * (1 - k), o.fromY * (1 - k * k), 0); // falls from the gunship
    else if (o.type === 'artillery') ball.position.set(1.5 * (1 - k), 20 * (1 - k) * (1 - k * 0.3), 0); // a shell from high up, nose first
    else if (o.type === 'icicle' || o.type === 'sporepod') ball.position.set(0, 16 * (1 - k * k), 0); // straight down from the crags (or the canopy of caps), speeding up
    else {
      ball.position.set(9 * (1 - k), 0.6 + 17 * (1 - k), 0);
      ball.rotation.x += dt * 6;
    }
    if (k < 1) return;
    o.landed = true;
    ball.visible = false;
    ring.visible = false;
    o.model.userData.crater.visible = true;
    o.boxes.push([-1.0, 0, 1.0, 0.35]);
    this.onMeteor?.(o);
  }

  /** Bats a shell or missile back the way it came. */
  reflect(o, speed) {
    o.reflected = true;
    o.vm = -26;
    o.vx = o.vm - speed;
    o.ty = o.y;
    o.group.rotation.y = Math.PI;
  }

  /** Calls hit(o) once for each live obstacle overlapping the box [x0, y0, x1, y1]. */
  inZone(x0, y0, x1, y1, hit) {
    for (const o of this.active) {
      if (o.dead || o.reflected) continue;
      for (const b of o.boxes) {
        if (o.x + b[0] < x1 && o.x + b[2] > x0 && o.y + b[1] < y1 && o.y + b[3] > y0) {
          hit(o);
          break;
        }
      }
    }
  }

  _model(o, make) {
    if (!o.model) {
      o.model = make();
      o.group.add(o.model);
    }
    return o.model;
  }

  _spawnCactus(type, count) {
    const o = this._acquire(type);
    o.boxes.length = 0;
    const variants = this.cactusVariants[type];
    let x = 0;
    const spacing = type === 'cactusS' ? 0.62 : 0.95;
    // pooled objects keep their cactus meshes between spawns (no allocation per spawn)
    const parts = (o.parts ||= []);
    for (let i = 0; i < parts.length; i++) parts[i].visible = i < count;
    let minX = Infinity, maxX = -Infinity;
    for (let i = 0; i < count; i++) {
      const v = variants[Math.floor(this.rand() * variants.length)];
      let m = parts[i];
      if (!m) {
        m = parts[i] = new THREE.Mesh(v.geometry, this.cactusMat);
        m.castShadow = true;
        m.receiveShadow = true;
        o.group.add(m);
      }
      m.geometry = v.geometry;
      m.visible = true;
      const s = 0.92 + this.rand() * 0.16;
      m.scale.setScalar(s);
      m.position.set(x, 0, (this.rand() - 0.5) * 0.5);
      m.rotation.y = (this.rand() - 0.5) * 0.4;
      for (const b of v.boxes) {
        o.boxes.push([x + b[0] * s, b[1] * s, x + b[2] * s, b[3] * s]);
        minX = Math.min(minX, x + b[0] * s);
        maxX = Math.max(maxX, x + b[2] * s);
      }
      x += spacing * (0.85 + this.rand() * 0.4);
    }
    // centre the group
    const cx = (minX + maxX) / 2;
    for (let i = 0; i < count; i++) parts[i].position.x -= cx;
    for (const b of o.boxes) { b[0] -= cx; b[2] -= cx; }
    o.width = maxX - minX;
    o.vx = 0;
    return o;
  }

  _spawnRock() {
    const o = this._acquire('rock');
    const v = this.rockVariants[Math.floor(this.rand() * this.rockVariants.length)];
    let m = o.parts?.[0];
    if (!m) {
      m = new THREE.Mesh(v.geometry, this.rockMat);
      m.castShadow = m.receiveShadow = true;
      m.position.y = -0.05;
      o.parts = [m];
      o.group.add(m);
    }
    m.geometry = v.geometry;
    m.rotation.y = this.rand() * Math.PI * 2;
    o.boxes.length = 0;
    o.boxes.push([-v.w * 0.3, 0, v.w * 0.3, v.h * 0.75]);
    o.width = v.w;
    o.vx = 0;
    return o;
  }

  _spawnPtero(speed) {
    const o = this._acquire('ptero');
    if (!o.ptero) {
      o.ptero = buildPterodactyl(this.pteroMats);
      o.group.add(o.ptero);
    }
    const level = Math.floor(this.rand() * PTERO_HEIGHTS.length);
    o.y = PTERO_HEIGHTS[level];
    o.boxes.length = 0;
    o.boxes.push([-0.6, -0.15, 0.6, 0.18]);
    o.width = 1.6;
    o.vx = speed > 16 ? 1.5 + this.rand() * 2.0 : 0.6;
    return o;
  }

  /**
   * gunner: it hovers at the top height (run under it) and, like a shooting tank, fires one shell that
   * drops to jump or duck height, after a 0.75 s warning. The spawner keeps the track clear in front of it.
   */
  _spawnHeli(speed, gunner = false) {
    const o = this._acquire('heli');
    this._model(o, () => this.mil.makeHeli());
    o.y = gunner ? PTERO_HEIGHTS[2] : PTERO_HEIGHTS[Math.floor(this.rand() * PTERO_HEIGHTS.length)];
    o.boxes.length = 0;
    o.boxes.push([-0.9, -0.15, 0.9, 0.35]);
    o.width = 2.0;
    o.vx = gunner ? 0 : speed > 16 ? 1.8 + this.rand() * 2.0 : 0.8;
    o.shooter = gunner;
    o.fired = false;
    o.aim = 0;
    o.fireX = 2.4 * speed;
    o.shellY = this.rand() < 0.5 ? PTERO_HEIGHTS[0] : PTERO_HEIGHTS[1];
    return o;
  }

  _spawnTank(speed, shooter) {
    const o = this._acquire('tank');
    this._model(o, () => this.mil.makeTank());
    o.boxes.length = 0;
    o.boxes.push([-1.3, 0, 1.3, 0.78], [-0.45, 0.78, 0.8, 1.26]);
    o.width = 2.8;
    o.vx = 0;
    o.shooter = shooter;
    o.fired = false;
    o.aim = 0;
    o.flashT = 0;
    // fire ~2.4 s before the tank arrives, so the shell lands well clear of the jump over the tank
    o.fireX = 2.4 * speed;
    o.shellY = this.rand() < 0.5 ? PTERO_HEIGHTS[0] : PTERO_HEIGHTS[1];
    return o;
  }

  /**
   * A shell flying at height ty; from a gunner it starts at y0 (its nose) and drops to ty at once.
   * vm: a gunship's chin-gun round instead, closing at vm units/s whatever the ground does (like a missile).
   */
  spawnShell(x, ty, y0 = ty, vm = 0, speed = 0) {
    const o = this._acquire('shell');
    this._model(o, () => this.mil.makeShell());
    o.projectile = true;
    o.x = x;
    o.y = y0;
    o.ty = ty;
    o.vm = vm;
    o.vx = vm ? vm - speed : SHELL_SPEED;
    o.width = 0.6;
    o.boxes.length = 0;
    o.boxes.push([-0.3, -0.12, 0.3, 0.12]);
    o.group.position.set(o.x, o.y, 0);
    this.active.push(o);
    return o;
  }

  /** A boss missile: launched at (x, y0), levels out at height ty and closes at vm units/s. */
  spawnMissile(x, y0, ty, vm, speed) {
    const o = this._acquire('missile');
    this._model(o, () => this.mil.makeMissile());
    o.projectile = true;
    o.x = x;
    o.y = y0;
    o.ty = ty;
    o.vm = vm;
    o.vx = vm - speed;
    o.width = 0.9;
    o.boxes.length = 0;
    o.boxes.push([-0.45, -0.14, 0.45, 0.14]);
    o.group.position.set(o.x, o.y, 0);
    this.active.push(o);
    return o;
  }

  /**
   * A gunship's mine: dropped from (fromX, fromY), it falls for a second (the meteor flow, with the
   * artillery model) onto the track landX units ahead and leaves a crater to jump.
   */
  /** kind 'icicle': the Aurora Serpent's icefall; 'sporepod': the Lanternmaw's spore bombs (the same rules as a shell). */
  spawnMine(fromX, fromY, landX, speed, kind = 'artillery') {
    const o = kind === 'icicle' ? this._spawnIcicle() : kind === 'sporepod' ? this._spawnSporePod() : this._spawnArtillery();
    o.mine = true;
    o.x = landX + speed; // where the ground will have carried it in the second it falls
    o.y = 0;
    o.fromX = fromX;
    o.fromY = fromY;
    o.fallT = 0;
    o.group.position.set(o.x, 0, 0);
    this.active.push(o);
    return o;
  }

  /** The Dreadnought's shockwave: rolls along the road at you, closing at vm units/s (jump it). */
  spawnShock(x, vm, speed) {
    const o = this._acquire('shock');
    this._model(o, () => makeShock());
    o.projectile = true;
    o.x = x;
    o.y = 0;
    o.ty = 0;
    o.vm = vm;
    o.vx = vm - speed;
    o.width = 1.2;
    o.boxes.length = 0;
    o.boxes.push([-0.6, 0, 0.6, 0.6]);
    o.group.position.set(o.x, 0, 0);
    this.active.push(o);
    return o;
  }

  /**
   * The Dreadnought's laser at height y (duck it): a hitbox only (the boss draws the beam). It starts at
   * the nose (x) and the boss stretches it toward the monster each frame: o.x is its tip, boxes[0][2] its length.
   */
  spawnBeam(x, y, speed) {
    const o = this._acquire('beam');
    o.projectile = true;
    o.x = x;
    o.y = 0;
    o.ty = y;
    o.vx = -speed; // holds still relative to the monster
    o.width = 1;
    o.boxes.length = 0;
    o.boxes.push([0, y - 0.15, 0, y + 0.15]);
    this.active.push(o);
    return o;
  }

  /** The Dreadnought's ram: its blade, closing at vm units/s (the boss rides along). Smash it to parry. */
  spawnRam(x, vm, speed) {
    const o = this._acquire('ram');
    o.projectile = true;
    o.x = x;
    o.y = 0;
    o.vm = vm;
    o.ty = 0;
    o.vx = vm - speed;
    o.width = 2;
    o.boxes.length = 0;
    o.boxes.push([-1, 0, 1, 3.6]);
    this.active.push(o);
    return o;
  }

  /** hard: 0 = 2D rules, 1 = 3D rules (tighter sequences, more flyers). dist: distance points so far. */
  update(dt, speed, dist, hard = 0) {
    this.warnings.length = 0;
    this.time += dt;
    this.rim.uRim.value = (0.45 + 1.1 * this.night) * this.rimBoost;
    // hedgehog beacons blink, brighter after dark
    this.mil.mats.beacon.emissiveIntensity = (Math.sin(this.time * 7) > 0 ? 1 : 0.15) * (1.5 + 6 * this.night);
    // move & animate
    for (let i = this.active.length - 1; i >= 0; i--) {
      const o = this.active[i];
      if (o.vm) {
        // missiles hold their closing speed whatever the ground does, and drop to their flight level
        o.vx = o.vm - speed;
        o.y += (o.ty - o.y) * (1 - Math.exp(-dt * 10));
      } else if (o.type === 'shell' && o.ty != null) o.y += (o.ty - o.y) * (1 - Math.exp(-dt * 12)); // a gunner's shell drops to its height
      o.x -= (speed + o.vx) * dt;
      o.t += dt;
      if (o.type === 'dragonfly') o.y = o.ty + 0.55 * Math.sin(o.t * 4.2 + o.uid) * smooth(50, 80, o.x); // darting, then steady
      else if (o.type === 'vinepod' || o.type === 'hook') this._updateVinePod(o, dt);
      o.group.position.set(o.x, o.y + (o.z0 && (o.type === 'heli' || o.type === 'ptero' || o.type === 'dragonfly' || o.type === 'snowowl' || o.type === 'gull' || o.type === 'drifter') ? 3 * smooth(50, 110, o.x) * hard : 0), o.z0 ? o.z0 * smooth(50, 110, o.x) * hard : 0);
      // 3D: things rise out of the ground far down the track instead of popping into view (2D never sees x > 25)
      o.group.scale.y = hard > 0 && o.x > 96 ? Math.max(0.001, 1 - hard * (1 - smooth(122, 100, o.x))) : 1;
      if (o.type === 'boulder' || o.type === 'thornpod' || o.type === 'snowball') {
        o.parts[0].rotation.z += ((speed + o.vx) * dt) / o.r; // rolling at you
        o.parts[0].position.y = o.r + Math.abs(Math.sin(o.t * 9)) * 0.06;
      } else if (o.type === 'jeep' || o.type === 'forklift') o.group.rotation.z = Math.sin(o.t * 23) * 0.012; // bouncing over the ground
      if (o.type === 'ptero') this._animatePtero(o);
      else if (o.type === 'dragonfly') this._animateDragonfly(o);
      else if (o.type === 'heli') { this._animateHeli(o); if (o.shooter) this._updateGunner(o, dt, speed); }
      else if (o.type === 'tank') this._updateTank(o, dt, speed);
      else if (o.type === 'meteor' || o.type === 'artillery' || o.type === 'icicle' || o.type === 'sporepod') this._updateMeteor(o, dt, speed);
      else if (o.type === 'snowowl') this._animateOwl(o);
      else if (o.type === 'gull') this._animateGull(o);
      else if (o.type === 'crab') this._animateCrab(o);
      else if (o.type === 'toad') this._animateToad(o);
      else if (o.type === 'drifter') this._animateDrifter(o);
      if (o.dead && COLLAPSE[o.type] && o.x > DESPAWN_X) {
        this.active.splice(i, 1);
        o.wreckT = 0;
        o.wreckH = 0;
        for (const b of o.boxes) o.wreckH = Math.max(o.wreckH, b[3]);
        o.wreckDir = o.uid & 1 ? 1 : -1; // not from the spawn stream: seeded runs stay identical
        this.wrecks.push(o);
        continue;
      }
      if (o.x < DESPAWN_X || o.dead) {
        this._release(o);
        this.active.splice(i, 1);
      }
    }
    for (let i = this.wrecks.length - 1; i >= 0; i--) {
      const w = this.wrecks[i];
      w.wreckT += dt;
      w.x -= speed * dt;
      const k = Math.min(1, w.wreckT / WRECK_TIME);
      const e = k * k * (1.4 - 0.4 * k); // the fall speeds up
      w.group.position.x = w.x;
      if (w.type === 'tree' || w.type === 'pine' || w.type === 'shroom') {
        // a tree topples off the track, away from the 2D camera, then sinks into the undergrowth
        w.group.position.y = w.y - 1.6 * Math.max(0, w.wreckT - WRECK_TIME) / 0.7;
        w.group.rotation.x = -1.4 * e;
        w.group.rotation.z = 0.15 * e * w.wreckDir;
        if (w.wreckT < WRECK_TIME + 0.7 && w.x >= DESPAWN_X) continue;
      } else {
        w.group.position.y = w.y - e * (w.wreckH + 0.4);
        w.group.rotation.z = 0.22 * e * w.wreckDir;
        w.group.rotation.x = 0.07 * e * w.wreckDir;
      }
      if (k >= 1 || w.x < DESPAWN_X) {
        this._release(w);
        this.wrecks.splice(i, 1);
      }
    }
    if (!this.spawning) return;
    if (this.fillX != null) {
      this.fillX -= speed * dt;
      while (this.fillX != null) {
        this.firstSpawnX = this.fillX;
        const n = this.active.length;
        this._spawnNext(speed, dist, hard, Infinity);
        const o = this.active[n];
        this.fillX = o.x + o.width / 2 + this.nextGap;
        if (this.fillX >= SPAWN_X) this.fillX = null; // the far end: from here on they come in as usual
      }
      this.firstSpawnX = null;
      return;
    }
    if (this.holdSpawns) return; // Wild Run: the boss is close, and the track should be clear when it comes
    if (this.rushT > 0) {
      this.rushT -= dt; // Crystal Rush: nothing spawns (see startRush)
      return;
    }
    this.director.update(dt);
    // spawn: measure the free run-in from the furthest obstacle (projectiles don't count)
    let edge = -Infinity;
    for (const o of this.active) if (!o.projectile) edge = Math.max(edge, o.x + o.width / 2);
    const freeSpace = SPAWN_X - edge;
    if (freeSpace >= this.nextGap) this._spawnNext(speed, dist, hard, freeSpace);
  }

  _pickType(dist, hard, avoid) {
    const r = this.rand();
    const table = TABLES[this.stage];
    if (table) {
      // 3D adds flyers, as it does in the desert
      let total = 0;
      for (const [t, w, from = 0] of table) if (t !== avoid && from <= this.cycle) total += t === 'heli' ? w + 8 * hard : w;
      let acc = r * total;
      for (const [t, w, from = 0] of table) {
        if (t === avoid || from > this.cycle) continue;
        acc -= t === 'heli' ? w + 8 * hard : w;
        if (acc <= 0) return t;
      }
      return table[0][0];
    }
    // later desert loops bring the army in: helicopters from loop 2, tanks from loop 3
    if (this.cycle >= 1 && r > 0.93 && avoid !== 'heli') return 'heli';
    if (this.cycle >= 2 && r > 0.87 && r <= 0.93 && avoid !== 'tank') return 'tank';
    const pteroOk = dist > 250 - 130 * hard;
    if (pteroOk && r < 0.2 + 0.1 * hard) return 'ptero';
    if (r >= 0.8 && r < (this.cycle >= 1 ? 0.87 : 0.835) && avoid !== 'boulder') return 'boulder';
    if (r < 0.5) return 'cactusS';
    if (r < 0.84) return 'cactusL';
    return 'rock';
  }

  _spawnNext(speed, dist, hard, freeSpace) {
    // this spawn's own stream (a held-back shooter retries with the same one)
    this.rand = mulberry32(hash32(this.seed ?? 2024, this.spawnIdx));
    const dir = this.director;
    let type;
    let item = null; // a set-piece item
    let piece = null; // the set piece that starts with this spawn
    let scripted = null;
    if (this.pendingShooter) type = this.pendingShooter; // 'tank' or 'heli', held back for room to fire
    else if (this.script.length) {
      scripted = item = this.script.shift(); // Bootcamp, or a newcomer's first run: one taught obstacle at a time
      type = item.type;
    } else {
      piece = dir.start(this.stage, speed, this.cycle, this.rand);
      item = dir.queue.shift() || null;
      if (item) type = item.type;
      else {
        type = this._pickType(dist, hard);
        if (type === this.lastType && this.repeat >= 2) {
          type = TABLES[this.stage] ? this._pickType(dist, hard, type) : type === 'cactusS' ? 'cactusL' : 'cactusS';
        }
      }
    }

    let shooter = false;
    // set-piece tanks never fire: the convoy itself is the threat. Gunner helicopters fly with the army
    // (Army Outpost, City Siege, Inferno Fortress).
    const gunnerOk = type === 'heli' && GUNNER_STAGES[this.stage] != null && this.cycle >= GUNNER_STAGES[this.stage];
    if ((type === 'tank' || gunnerOk) && !item && this.fillX == null) {
      shooter = !!this.pendingShooter || this.rand() < (type === 'tank'
        ? Math.min(0.8, 0.45 + 0.1 * (this.cycle + this.levelTight))
        : Math.min(0.5, 0.25 + 0.08 * (this.cycle + this.levelTight)));
      // A shooter needs the track between it and the dragon clear by the time it fires, so the
      // shell is the only thing to react to. Hold the spawn back until there is that much room, and
      // until everything already coming has passed the monster SHELL_CLEAR seconds before the shell
      // arrives: the shell is faster than anything else, so at high speed it could catch up with a
      // fast flyer and arrive with it (a jump and a duck at once).
      const need = 2.4 * speed + 4;
      if (shooter && this.firstSpawnX == null && (freeSpace < need || !this._shellClear(speed, type === 'heli' ? 1.3 : 2.2))) {
        this.pendingShooter = type;
        this.nextGap = need; // with room already there, this re-checks every frame until it fits
        return;
      }
      this.pendingShooter = false;
    }
    this.repeat = type === this.lastType ? this.repeat + 1 : 1;
    this.lastType = type;

    let o;
    if (type === 'ptero') o = this._spawnPtero(speed);
    else if (type === 'heli') o = this._spawnHeli(speed, shooter);
    else if (type === 'tank') o = this._spawnTank(speed, shooter);
    else if (type === 'rock') o = this._spawnRock();
    else if (type === 'tower' || type === 'fuel' || type === 'hedgehog') o = this._spawnStructure(type);
    else if (type === 'building') o = this._spawnBuilding();
    else if (type === 'car') o = this._spawnCar(item?.jam ? (speed >= 18 ? 3 : 2) : 0);
    else if (type === 'lava') o = this._spawnLava();
    else if (type === 'meteor') o = this._spawnMeteor();
    else if (type === 'artillery') o = this._spawnArtillery();
    else if (type === 'pillar') o = this._spawnPillar();
    else if (type === 'tree') o = this._spawnTree();
    else if (type === 'icespike') o = this._spawnSpikes();
    else if (type === 'crevasse') o = this._spawnCrevasse();
    else if (type === 'pine') o = this._spawnPine();
    else if (type === 'snowball') o = this._spawnSnowball(speed);
    else if (type === 'icicle') o = this._spawnIcicle();
    else if (type === 'snowowl') o = this._spawnOwl(speed);
    else if (type === 'thornpod') o = this._spawnThornPod(speed);
    else if (type === 'vinepod') o = this._spawnVinePod();
    else if (type === 'dragonfly') o = this._spawnDragonfly(speed);
    else if (type === 'bog') o = this._spawnBog();
    else if (type === 'boulder') o = this._spawnBoulder(speed);
    else if (type === 'jeep') o = this._spawnJeep(speed);
    else if (type === 'crates') o = this._spawnCrates();
    else if (type === 'stack') o = this._spawnStack();
    else if (type === 'piergap') o = this._spawnPierGap();
    else if (type === 'forklift') o = this._spawnForklift(speed);
    else if (type === 'hook') o = this._spawnHook();
    else if (type === 'crab') o = this._spawnCrab(speed);
    else if (type === 'gull') o = this._spawnGull(speed);
    else if (type === 'puffball') o = this._spawnPuffballs();
    else if (type === 'log') o = this._spawnLog();
    else if (type === 'shroom') o = this._spawnShroom();
    else if (type === 'sporepool') o = this._spawnSporePool();
    else if (type === 'toad') o = this._spawnToad(speed);
    else if (type === 'drifter') o = this._spawnDrifter(speed);
    else if (type === 'sporepod') o = this._spawnSporePod();
    else {
      const maxCount = this.ease > 1.3 ? 1 : speed < 13 ? 1 : speed < 17 ? 2 : 3; // (a Wild Run's first world: one at a time)
      o = this._spawnCactus(type, item?.n ? Math.min(item.n, maxCount) : 1 + Math.floor(this.rand() * maxCount));
    }
    if (piece) this.onPiece?.(piece, o);
    if (scripted) {
      o.script = scripted;
      o.prompt = scripted.prompt;
      if (scripted.y != null) { o.y = scripted.y; o.vx = 0.6; }
    }
    const airborne = !!AIRBORNE[type];
    const flyer = airborne && !o.shooter && type !== 'vinepod' && type !== 'hook'; // (a crane's load hangs from its crane: it rides with the ground) // flies in faster than the ground (a gunner hovers in place, like a tank)
    if (!airborne) o.y = 0;
    const far = this.fillX ?? SPAWN_X; // how far it travels to the monster
    o.x = (this.firstSpawnX ?? SPAWN_X) + o.width / 2;
    this.firstSpawnX = null;
    // 3D: traffic, tanks and flyers can come in from the side; they lock onto the track by x = 50, long
    // before they matter, and 2D never sees the offset. Anything that will fire stays on the track.
    // (set pieces come straight down the track, so they read as one sequence)
    if (!item && !o.shooter && (type === 'car' || type === 'tank' || type === 'heli' || type === 'ptero' || type === 'dragonfly' || type === 'snowowl' || type === 'gull' || type === 'drifter' || type === 'jeep' || type === 'forklift') && this.rand() < 0.55) {
      o.z0 = (this.rand() < 0.5 ? -1 : 1) * (type === 'car' || type === 'jeep' || type === 'forklift' ? 10 : type === 'tank' ? 14 : 18);
    }
    // Flyers and chargers move faster than the ground scrolls and would eat into the gap behind the
    // previous obstacle on the way in; push them back by that amount plus time to land and duck.
    if (flyer || CHARGERS[type]) o.x += o.vx * (far / Math.max(1, speed)) + speed * 0.3;
    o.group.position.set(o.x, o.y, 0);
    this.active.push(o);
    this.spawnIdx++;

    // Chrome-like gap: enough room to land between obstacles, growing with speed. The 3D view sees
    // far down the track, so it gives up reaction room for tighter sequences (still clearable with full jumps).
    // Each boss beaten tightens it a little more.
    const tight = 1 - 0.05 * Math.min(this.cycle + this.levelTight, 4);
    const air = (0.72 - 0.16 * hard) * speed;
    const minGap = (air + 3.5 - 1.5 * hard + speed * 0.15) * tight + o.width;
    const maxGap = minGap * (1.55 - 0.35 * hard) + 6 - 3 * hard;
    // The director places the gap inside [minGap, maxGap]: tight in a peak, roomier while warming up,
    // minGap × gapK (>= 1) inside a set piece, and one long gap with a crystal line in a breather.
    let long = false;
    if (dir.queue.length) this.nextGap = minGap * dir.gapK;
    else if (dir.breathe && !item) {
      dir.breathe = false;
      long = true;
      this.nextGap = Math.max(maxGap, minGap * BREATHER_GAP);
    } else {
      const [a, b] = GAP[dir.phase];
      this.nextGap = minGap + (a + this.rand() * (b - a)) * (maxGap - minGap);
    }
    this.nextGap *= this.ease;
    if (scripted) this.nextGap = Math.max(this.nextGap, speed * (scripted.gap || 2.6) + 12); // room to breathe between lessons
    // crystal arcs ride with the ground; a charger would outrun its own and break the combo, so it gets none
    if (!airborne && !CHARGERS[type]) this._layCrystals(o, speed, long);
  }

  /** Lays one crystal pattern on or after a ground obstacle, shaped by the dragon's real jump. */
  _layCrystals(o, speed, long = false) {
    const cr = this.crystals;
    if (!cr) return;
    if (long && !o.tall && !o.resp) {
      // breather: a long ground line through the gap (start/end as below)
      const half = (this.jump.v / this.jump.g) * speed;
      const start = o.x + o.width / 2 + half + 1.2;
      const end = o.x + o.width / 2 + this.nextGap - half * 0.9 - 1.5;
      const n = Math.min(9, Math.floor((end - start) / 2.2) + 1);
      for (let k = 0; k < n; k++) cr.add(start + k * 2.2, 1.0);
      return;
    }
    const { v, g } = this.jump;
    const apex = (v * v) / (2 * g);
    const half = (v / g) * speed; // horizontal distance from take-off to apex
    const lift = 1.15; // crystals sit at the middle of the dragon's body
    const arcY = (dx) => apex + lift - 0.5 * g * (dx / speed) ** 2;
    const r = this.rand();
    const start = o.x + o.width / 2 + half + 1.2; // past the landing of a jump over o
    const end = o.x + o.width / 2 + this.nextGap - half * 0.9 - 1.5; // before the take-off for the next one
    if (o.tall || o.resp === 'smash') {
      // nothing to jump here: a line just past it, to grab right after the smash
      if (r < 0.5 && end - (o.x + o.width / 2 + 2) > 3) {
        for (let k = 0; k < 4; k++) cr.add(o.x + o.width / 2 + 2 + k * 1.5, 1.0);
      }
      return;
    }
    if (r < 0.4) {
      // arc over the obstacle: a full jump timed over its middle collects all five
      for (let k = -2; k <= 2; k++) cr.add(o.x + k * 0.09 * speed, arcY(k * 0.09 * speed), o.uid);
    } else if (r < 0.6) {
      if (end - start < 3) return;
      const n = Math.min(6, Math.floor((end - start) / 1.5) + 1);
      for (let k = 0; k < n; k++) cr.add(start + k * 1.5, 1.0); // ground line: just keep running
    } else if (r < 0.72) {
      if (end - start < 2 * half + 2) return;
      const c = (start + end) / 2; // high trio: worth an extra jump in the gap, if there's time
      for (let k = -1; k <= 1; k++) cr.add(c + k * 0.09 * speed, arcY(k * 0.09 * speed), 0, true);
    }
  }

  /**
   * Whether a shooter spawning now would fire a shell that reaches the monster at least SHELL_CLEAR s
   * after everything already on the track has passed it. muzzle: how far ahead of the shooter it fires.
   */
  _shellClear(speed, muzzle) {
    const v = Math.max(1, speed);
    const x0 = SPAWN_X + 1.4, fireX = 2.4 * v;
    const tHit = Math.max(0, (x0 - fireX) / v) + Math.max(0, fireX - muzzle - 2) / (v + SHELL_SPEED);
    for (const o of this.active) {
      if (o.projectile || o.dead) continue;
      const tPass = (o.x + o.width / 2 + 1) / Math.max(1, v + o.vx);
      if (tPass > tHit - SHELL_CLEAR) return false;
    }
    return true;
  }

  /** A gunner helicopter: noses down to aim (with the warning), then fires its shell from the nose. */
  _updateGunner(o, dt, speed) {
    if (!o.fired && o.x < o.fireX + 0.75 * speed) {
      o.aim = Math.min(1, o.aim + dt * 3);
      this.warnings.push({ x: o.x - 1.6, y: o.shellY });
      if (o.x <= o.fireX) {
        o.fired = true;
        this.spawnShell(o.x - 1.3, o.shellY, o.y - 0.2);
        this.onFire?.(o);
      }
    } else if (o.fired) o.aim = Math.max(0, o.aim - dt * 1.5);
    o.model.rotation.z = 0.28 * o.aim; // nose down toward the track
  }

  _updateTank(o, dt, speed) {
    const { barrel, flash } = o.model.userData;
    if (o.shooter && !o.fired && o.x < o.fireX + 0.75 * speed) {
      // aim for 0.75 s before firing, with a warning on screen
      o.aim = Math.min(1, o.aim + dt * 3);
      this.warnings.push({ x: o.x - 1.6, y: o.shellY });
      if (o.x <= o.fireX) {
        o.fired = true;
        o.flashT = 0.14;
        this.spawnShell(o.x - 2.2, o.shellY);
        this.onFire?.(o);
      }
    } else if (o.fired) o.aim = Math.max(0, o.aim - dt * 1.5);
    const target = o.shellY > 1.5 ? -0.42 : 0.06; // barrel up for a head-height shell
    barrel.rotation.z = target * o.aim;
    barrel.position.x = -0.6 + (o.flashT > 0 ? 0.18 : 0); // recoil
    o.flashT = Math.max(0, o.flashT - dt);
    flash.visible = o.flashT > 0;
    flash.material.opacity = o.flashT / 0.14;
    flash.scale.setScalar(1 + (0.14 - o.flashT) * 9);
    o.model.position.y = Math.sin(o.t * 40) * 0.008; // engine rumble
  }

  _animateHeli(o) {
    const { rotor, tail, beam } = o.model.userData;
    rotor.rotation.y = o.t * 28;
    tail.rotation.z = o.t * 40;
    o.model.position.y = 0.06 * Math.sin(o.t * 2.1);
    o.model.rotation.z = 0.08 + 0.03 * Math.sin(o.t * 1.3); // nose down, flying at the dragon
    beam.material.opacity = 0.22 * this.night;
    beam.visible = this.night > 0.05;
  }

  _animateOwl(o) {
    for (const { w, s } of o.model.userData.wings) w.rotation.x = s * (0.15 + 0.5 * Math.sin(o.t * 6.5));
    o.model.position.y = 0.05 * Math.sin(o.t * 6.5 + 1.2);
  }

  _animatePtero(o) {
    const w = o.ptero.userData.wings;
    const t = o.t * 2.3 * Math.PI * 2;
    for (const { inner, outer, s } of w) {
      inner.rotation.x = s * (0.55 * Math.sin(t) - 0.1);
      outer.rotation.x = s * (0.45 * Math.sin(t - 0.9) - 0.05);
    }
    const body = o.ptero.userData.body;
    body.position.y = -0.09 * Math.sin(t + 0.4);
    body.rotation.z = 0.05 * Math.sin(t + 1.2);
  }

  /**
   * Returns the first obstacle overlapping any of the dragon boxes, or null. Also records each
   * obstacle's smallest vertical clearance while it passes, for close calls.
   */
  collide(boxes, n) {
    for (const o of this.active) {
      if (o.dead || o.reflected || o.x > 12 || o.x < -8) continue;
      for (const b of o.boxes) {
        const ox0 = o.x + b[0], oy0 = o.y + b[1], ox1 = o.x + b[2], oy1 = o.y + b[3];
        for (let i = 0; i < n; i++) {
          const d = boxes[i];
          if (d[0] >= ox1 || d[2] <= ox0) continue;
          const sep = Math.max(oy0 - d[3], d[1] - oy1);
          if (sep < 0) return o;
          if (sep < o.near) o.near = sep;
        }
      }
    }
    return null;
  }

  /** Reports each obstacle once as it clears the dragon's rear: onPass(o, clearance). */
  passed(rear, onPass) {
    for (const o of this.active) {
      if (o.passed || o.dead || o.reflected || o.x + o.width / 2 >= rear) continue;
      o.passed = true;
      onPass(o, o.near);
    }
  }
}
