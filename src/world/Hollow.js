// Lantern Hollow (level 7): a hollow of giant bioluminescent mushrooms at midnight under a big moon. Builds what
// Obstacles spawns on the trail (puffball clusters, mossy logs with glowing shelf fungus, giant mushrooms, glowing spore
// pools; glow toads, spore drifters and falling spore pods) and the hollow's mushrooms, moss mounds and dead trees for
// Scenery. What glows carries its colour in its vertices: the glow materials multiply their light by the vertex colour
// (like the sculpted monsters' crystals), so one material lights caps of every colour.
import * as THREE from 'three';
import { mergeLoose, setVertexColor } from '../gfx/geometry.js';
import { createNoise, mulberry32 } from '../gfx/noise.js';

const part = (g, color, x = 0, y = 0, z = 0) => setVertexColor(g.translate(x, y, z), color);
const tint = (g, fn) => {
  const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { fn(p.getX(i), p.getY(i), p.getZ(i), c, i); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
};
/** The glow colours: cyan, magenta, lime, violet, amber. */
export const GLOW = [0x3fe8ff, 0xff4fd8, 0x9cff4a, 0xa070ff, 0xffb040];

/** A material whose light is its vertex colour (times intensity): what glows, in every colour, in one draw. */
export function glowMaterial(intensity = 1.4, opts = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x202020, emissive: 0xffffff, emissiveIntensity: intensity, roughness: 0.5, ...opts });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vColor;');
  };
  m.customProgramCacheKey = () => 'hollow-glow';
  return m;
}

/**
 * A giant mushroom (height h): a pale fibrous stem flaring at the foot, a broad cap in one of the glow colours with
 * paler spots, and gills under it that glow. Returns { body (stem, unlit cap top), glow (cap rim, spots, gills) }.
 */
export function buildMushroom(seed, h = 5, segs = 14) {
  const rand = mulberry32(seed), noise = createNoise(seed);
  const col = GLOW[Math.floor(rand() * GLOW.length)];
  const capR = h * (0.42 + 0.12 * rand()), capH = h * 0.26, lean = (rand() - 0.5) * 0.25;
  const stem = tint(new THREE.CylinderGeometry(h * 0.08, h * 0.13, h * 0.86, segs, 6), (x, y, z, c) => {
    c.set(0xd8d0c0).multiplyScalar(0.55 + 0.25 * (0.5 + 0.5 * noise.noise3(x * 6, y * 2, z * 6)));
  });
  const sp = stem.attributes.position;
  for (let i = 0; i < sp.count; i++) { const y = sp.getY(i); const k = 1 + 0.6 * Math.max(0, -y / (h * 0.43) - 0.6); sp.setX(i, sp.getX(i) * k + lean * (y + h * 0.43)); sp.setZ(i, sp.getZ(i) * k); }
  stem.computeVertexNormals();
  stem.translate(0, h * 0.43, 0);
  // the cap: a dome, darker on top, its glowing colour toward the rim
  const cap = new THREE.SphereGeometry(1, segs + 6, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
  cap.scale(capR, capH, capR);
  const cp = cap.attributes.position;
  for (let i = 0; i < cp.count; i++) { const x = cp.getX(i), z = cp.getZ(i); const w = 1 + 0.06 * noise.noise3(x, 0, z); cp.setX(i, x * w); cp.setZ(i, z * w); }
  cap.computeVertexNormals();
  const glowC = new THREE.Color(col);
  tint(cap, (x, y, z, c) => {
    const rim = 1 - y / capH;
    c.set(0x1a1424).lerp(glowC, 0.35 + 0.5 * rim * rim);
  });
  const top = cap.translate(lean * h * 0.86, h * 0.84, 0);
  // the glowing parts: the gills (a ring under the cap) and spots on the cap
  const gills = tint(new THREE.CylinderGeometry(capR * 0.95, h * 0.1, capH * 0.35, segs + 6, 1, true), (x, y, z, c) => c.copy(glowC));
  gills.translate(lean * h * 0.86, h * 0.84 - capH * 0.15, 0);
  const spots = [];
  for (let i = 0; i < 9; i++) {
    const a = rand() * Math.PI * 2, r = capR * (0.25 + 0.6 * rand());
    const y = capH * Math.sqrt(Math.max(0, 1 - (r / capR) ** 2));
    spots.push(part(new THREE.SphereGeometry(h * 0.035 * (0.6 + rand()), 6, 4), new THREE.Color(col).lerp(new THREE.Color(0xffffff), 0.5), lean * h * 0.86 + Math.cos(a) * r, h * 0.84 + y, Math.sin(a) * r));
  }
  return { body: mergeLoose([stem, top]), glow: mergeLoose([gills, ...spots]) };
}

/** A mound of dark moss with a few small glowing caps on it. */
export function buildMossMound(seed) {
  const rand = mulberry32(seed), noise = createNoise(seed);
  const g = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = 1 + 0.2 * noise.noise3(x * 2, y * 2, z * 2); p.setXYZ(i, x * 2.2 * k, y * 0.9 * k, z * 1.8 * k); }
  g.computeVertexNormals();
  tint(g, (x, y, z, c) => c.set(0x14261a).lerp(new THREE.Color(0x2a4426), 0.5 + 0.5 * noise.noise3(x * 3, y * 3, z * 3)));
  const glow = [];
  for (let i = 0; i < 7; i++) {
    const a = rand() * Math.PI * 2, r = 0.6 + rand() * 1.2;
    const c = GLOW[Math.floor(rand() * GLOW.length)];
    glow.push(part(new THREE.SphereGeometry(0.14 + rand() * 0.1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.6, 1), c, Math.cos(a) * r, 0.75 - r * 0.25, Math.sin(a) * r * 0.8));
    glow.push(part(new THREE.CylinderGeometry(0.03, 0.04, 0.25, 5), 0xc8c0b0, Math.cos(a) * r, 0.62 - r * 0.25, Math.sin(a) * r * 0.8));
  }
  return { body: g, glow: mergeLoose(glow) };
}

/** A dead tree: a bare, twisted trunk and a few crooked branches, black against the moonlit mist. */
export function buildDeadTree(seed, h = 12) {
  const rand = mulberry32(seed);
  const parts = [];
  const branch = (x0, y0, a, len, r, depth) => {
    const x1 = x0 + Math.sin(a) * len, y1 = y0 + Math.cos(a) * len;
    const g = new THREE.CylinderGeometry(r * 0.6, r, len, 6, 1);
    g.rotateZ(-a).translate((x0 + x1) / 2, (y0 + y1) / 2, (rand() - 0.5) * 0.3);
    parts.push(setVertexColor(g, 0x1a1614));
    if (depth > 0) for (let i = 0; i < 2; i++) branch(x1, y1, a + (i ? 1 : -1) * (0.4 + rand() * 0.5), len * (0.55 + rand() * 0.2), r * 0.6, depth - 1);
  };
  branch(0, 0, (rand() - 0.5) * 0.2, h * 0.55, h * 0.06, 3);
  return mergeLoose(parts);
}

export class Hollow {
  constructor() {
    // what stands on the trail must read at midnight in 2D: a cool moonlit rim, and a little of its own colour as light
    this.bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
    this.bodyMat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float hRim = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.5);
        totalEmissiveRadiance += vec3(0.45, 0.6, 1.0) * hRim * 0.9 + diffuseColor.rgb * 0.3;`);
    };
    this.bodyMat.customProgramCacheKey = () => 'hollow-rim';
    this.glowMat = glowMaterial(1.5);
    this.poolMat = glowMaterial(0.9, { transparent: true, opacity: 0.9, roughness: 0.15 });
    this._buildPieces();
  }

  _buildPieces() {
    const rand = mulberry32(1707), noise = createNoise(1708);
    // a puffball cluster: pale round puffballs, the biggest in the middle, glowing speckles
    const balls = [], specks = [];
    [[0, 0.42, 0.42], [-0.42, 0.26, 0.26], [0.4, 0.3, 0.3], [0.1, 0.2, 0.2]].forEach(([x, y, r], i) => {
      const g = new THREE.SphereGeometry(r, 14, 10);
      tint(g, (px, py, pz, c) => c.set(0xe8e0d0).multiplyScalar(0.5 + 0.35 * (0.5 + 0.5 * noise.noise3(px * 8 + i, py * 8, pz * 8))));
      balls.push(g.translate(x, y, (i - 1.5) * 0.12));
      for (let k = 0; k < 6; k++) {
        const a = rand() * Math.PI * 2, b = rand() * 1.2;
        specks.push(part(new THREE.SphereGeometry(r * 0.09, 5, 3), GLOW[0], x + Math.cos(a) * Math.cos(b) * r, y + Math.sin(b) * r, (i - 1.5) * 0.12 + Math.sin(a) * Math.cos(b) * r));
      }
    });
    this.puffGeo = mergeLoose(balls);
    this.puffGlow = mergeLoose(specks);
    // a mossy log across the trail with shelf fungus glowing along it
    const log = new THREE.CylinderGeometry(0.42, 0.46, 2.2, 14, 6).rotateZ(Math.PI / 2);
    tint(log, (x, y, z, c) => c.set(y > 0.1 ? 0x3e6a30 : 0x6a5038).multiplyScalar(0.75 + 0.4 * (0.5 + 0.5 * noise.noise3(x * 3, y * 5, z * 5))));
    const ends = [-1.1, 1.1].map((x) => part(new THREE.CircleGeometry(0.42, 14).rotateY(x > 0 ? Math.PI / 2 : -Math.PI / 2), 0x6a5030, x, 0, 0));
    this.logGeo = mergeLoose([log, ...ends]).translate(0, 0.44, 0);
    const shelves = [];
    for (let i = 0; i < 6; i++) {
      const x = -0.8 + i * 0.32, s = i % 2 ? 1 : -1;
      shelves.push(part(new THREE.CylinderGeometry(0.28 + rand() * 0.1, 0.06, 0.07, 10, 1, false, 0, Math.PI).rotateY(s > 0 ? 0 : Math.PI), GLOW[i % 2 ? 4 : 0], x, 0.5 + rand() * 0.2, s * 0.42));
    }
    this.logGlow = mergeLoose(shelves);
    // a giant mushroom on the trail: too tall to jump
    const shroom = buildMushroom(77, 5.0, 16);
    this.shroomGeo = shroom.body;
    this.shroomGlow = shroom.glow;
    // a spore pool: a disc of glowing spores in a ring of dark moss
    this.poolGeo = tint(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), (x, y, z, c) => {
      const r = Math.hypot(x, z);
      c.set(GLOW[0]).multiplyScalar(0.25 + 0.6 * (1 - r) + 0.2 * (0.5 + 0.5 * noise.noise3(x * 4, 0, z * 4)));
    }).translate(0, 0.03, 0);
    const rimParts = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      rimParts.push(part(new THREE.SphereGeometry(0.16 + rand() * 0.1, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0x1e321c, Math.cos(a) * 1.0, 0, Math.sin(a) * 0.85));
    }
    this.poolRim = mergeLoose(rimParts);
  }

  makePuffballs() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(this.puffGeo, this.bodyMat);
    body.castShadow = body.receiveShadow = true;
    g.add(body, new THREE.Mesh(this.puffGlow, this.glowMat));
    return g;
  }

  makeLog() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(this.logGeo, this.bodyMat);
    body.castShadow = body.receiveShadow = true;
    g.add(body, new THREE.Mesh(this.logGlow, this.glowMat));
    return g;
  }

  makeShroom() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(this.shroomGeo, this.bodyMat);
    body.castShadow = body.receiveShadow = true;
    g.add(body, new THREE.Mesh(this.shroomGlow, this.glowMat));
    return g;
  }

  makePool() {
    const g = new THREE.Group();
    const rim = new THREE.Mesh(this.poolRim, this.bodyMat);
    rim.receiveShadow = true;
    g.add(new THREE.Mesh(this.poolGeo, this.poolMat), rim);
    return g;
  }

  // ------------------------------------------------------------------ creatures
  _buildCreatures() {
    const noise = createNoise(1709), rand = mulberry32(1710);
    // a glow toad, facing -x: a squat warty body, dark above with glowing spots, pale throat, big eyes
    const body = new THREE.SphereGeometry(1, 20, 12);
    const bp = body.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i);
      const k = 1 + 0.05 * noise.noise3(x * 6, y * 6, z * 6);
      bp.setXYZ(i, x * 0.62 * k * (x < 0 ? 1.1 : 1), y * (y > 0 ? 0.42 : 0.3) * k, z * 0.55 * k);
    }
    body.computeVertexNormals();
    tint(body, (x, y, z, c) => c.set(y < -0.05 ? 0xd8d0a8 : 0x4a7038).multiplyScalar(0.75 + 0.35 * (0.5 + 0.5 * noise.noise3(x * 7, y * 7, z * 7))));
    const legs = [];
    for (const s of [1, -1]) {
      legs.push(part(new THREE.SphereGeometry(0.22, 10, 8).scale(1.4, 0.8, 0.9), 0x4a7038, 0.35, -0.12, s * 0.42)); // haunches
      legs.push(part(new THREE.SphereGeometry(0.12, 8, 6).scale(1.6, 0.5, 1), 0x4a7038, -0.4, -0.32, s * 0.35)); // fore feet
    }
    const eyes = [];
    for (const s of [1, -1]) eyes.push(part(new THREE.SphereGeometry(0.11, 10, 8), 0x1a1a10, -0.38, 0.32, s * 0.22));
    this.toadBody = mergeLoose([body, ...legs, ...eyes]).translate(0, 0.42, 0);
    const spots = [];
    for (let i = 0; i < 12; i++) {
      const a = rand() * Math.PI, b = (rand() - 0.5) * 2.4;
      spots.push(part(new THREE.SphereGeometry(0.07 + rand() * 0.04, 6, 4), GLOW[i % 2 ? 2 : 0], Math.cos(b) * 0.5 - 0.05, 0.42 + Math.sin(a) * 0.3 + 0.05, Math.sin(b) * 0.42));
    }
    spots.push(part(new THREE.SphereGeometry(0.05, 6, 4), 0xfff0a0, -0.45, 0.76, 0.22), part(new THREE.SphereGeometry(0.05, 6, 4), 0xfff0a0, -0.45, 0.76, -0.22)); // eye shine
    this.toadGlow = mergeLoose(spots);
    // a spore drifter: a glowing bell (open below) with a ring of trailing tendrils, nose toward -x
    const bell = new THREE.SphereGeometry(0.42, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
    tint(bell, (x, y, z, c) => c.set(GLOW[3]).lerp(new THREE.Color(GLOW[1]), Math.max(0, y / 0.42)));
    const tend = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const pts = [];
      for (let k = 0; k <= 6; k++) pts.push(new THREE.Vector3(Math.cos(a) * 0.3 + 0.18 * k * 0.12, -k * 0.13, Math.sin(a) * 0.3 + 0.04 * Math.sin(k + i)));
      tend.push(setVertexColor(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 6, 0.018, 4), GLOW[i % 2 ? 0 : 3]));
    }
    this.drifterGlow = mergeLoose([bell, ...tend]);
    this.drifterCore = part(new THREE.SphereGeometry(0.16, 10, 8), 0xffe8ff, 0, 0.12, 0);
    // a spore pod: a marker ring on the moss first, then a heavy glowing pod drops, and bursts into spores to jump
    this.podGeo = tint(new THREE.SphereGeometry(0.42, 14, 10).scale(1, 1.25, 1), (x, y, z, c) => c.set(GLOW[1]).multiplyScalar(0.55 + 0.45 * (0.5 + 0.5 * Math.sin(y * 14))));
    const burst = [];
    for (let i = 0; i < 9; i++) burst.push(part(new THREE.SphereGeometry(0.1 + rand() * 0.1, 7, 5), GLOW[i % 3 === 0 ? 1 : 3], (rand() - 0.5) * 1.4, 0.08, (rand() - 0.5) * 1.0));
    this.burstGeo = mergeLoose(burst);
    this.markGeo = new THREE.RingGeometry(0.75, 1.05, 32).rotateX(-Math.PI / 2).translate(0, 0.04, 0);
    this.markMat = new THREE.MeshBasicMaterial({ color: GLOW[1], transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  }

  makeToad() {
    this.toadBody || this._buildCreatures();
    const g = new THREE.Group();
    const body = new THREE.Mesh(this.toadBody, this.bodyMat);
    body.castShadow = true;
    g.add(body, new THREE.Mesh(this.toadGlow, this.glowMat));
    g.scale.setScalar(1.25);
    return g;
  }

  /** mats: { body (rimmed by Obstacles, like the other flyers) } */
  makeDrifter(mats) {
    this.drifterGlow || this._buildCreatures();
    const g = new THREE.Group();
    const m = new THREE.Mesh(this.drifterGlow, this.glowMat);
    g.add(m, new THREE.Mesh(this.drifterCore, this.glowMat));
    g.scale.setScalar(1.3);
    g.userData = { bell: m };
    return g;
  }

  /** The meteor flow's parts (Obstacles._updateMeteor): ring = the marker, ball = the falling pod, crater = the spores. */
  makeSporePod() {
    this.podGeo || this._buildCreatures();
    const g = new THREE.Group();
    const ring = new THREE.Mesh(this.markGeo, this.markMat.clone());
    const ball = new THREE.Mesh(this.podGeo, this.glowMat);
    const crater = new THREE.Mesh(this.burstGeo, this.glowMat);
    g.add(ring, ball, crater);
    g.userData = { ring, ball, crater };
    return g;
  }

  update(time) {
    this.glowMat.emissiveIntensity = 1.4 + 0.15 * Math.sin(time * 1.7);
    this.poolMat.emissiveIntensity = 0.8 + 0.2 * Math.sin(time * 2.3);
  }
}
