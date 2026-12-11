// Frostfall (level 5): a high mountain pass in the snow at dusk, under the northern lights. Builds the ice spikes,
// crevasses and frozen pines that Obstacles spawns on the track, and the pines and snow peaks that Scenery lays out.
import * as THREE from 'three';
import { mergeLoose, setVertexColor } from '../gfx/geometry.js';
import { createNoise, mulberry32 } from '../gfx/noise.js';

const part = (g, color, x = 0, y = 0, z = 0) => setVertexColor(g.translate(x, y, z), color);
const SNOW = new THREE.Color(0xeef3fa), NEEDLE = new THREE.Color(0x24412f), NEEDLE_D = new THREE.Color(0x172a20);

/** Colours a cone of needles: dark green, snow on the upper faces (by normal) and toward the tips. */
function snowCone(r, h, seed, segs = 9) {
  const g = new THREE.ConeGeometry(r, h, segs, 3);
  const noise = createNoise(seed);
  const p = g.attributes.position, n = g.attributes.normal;
  // ragged edges: push the rim in and out
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < -h * 0.45) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const k = 1 + 0.18 * Math.sin(a * 7 + seed) + 0.08 * noise.noise3(a, seed, 1);
      p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
      p.setY(i, y - 0.06 * Math.abs(Math.sin(a * 7 + seed)));
    }
  }
  g.computeVertexNormals();
  const col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const up = n.getY(i), t = (p.getY(i) + h / 2) / h;
    c.copy(NEEDLE_D).lerp(NEEDLE, 0.5 + 0.5 * noise.noise3(p.getX(i) * 4, p.getY(i) * 4, p.getZ(i) * 4));
    c.lerp(SNOW, THREE.MathUtils.smoothstep(up, 0.25, 0.6) * (0.65 + 0.35 * t));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** A frozen pine: a dark trunk and tiers of snow-laden needles, height h. */
export function buildPine(seed, h = 5, segs = 9) {
  const rand = mulberry32(seed);
  const parts = [part(new THREE.CylinderGeometry(0.12 * h / 5, 0.2 * h / 5, h * 0.4, 7).translate(0, h * 0.2, 0), 0x3a2a1e)];
  const tiers = 5;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const r = (1.25 - 0.95 * t) * h / 5 * (0.92 + 0.16 * rand()), th = (1.5 - 0.6 * t) * h / 5;
    parts.push(snowCone(r, th, seed + i, segs).translate(0, h * (0.22 + 0.17 * i) + th / 2, 0));
  }
  return mergeLoose(parts);
}

/** A snow peak for the horizon: a jagged cone, bare rock low down and snow above a ragged line. */
export function buildPeak(seed, r = 60, h = 90) {
  const noise = createNoise(seed);
  const g = new THREE.ConeGeometry(r, h, 48, 14, true);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3), c = new THREE.Color();
  const rock = new THREE.Color(0x4a4f5a), rockD = new THREE.Color(0x2c3038);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, x), t = (y + h / 2) / h;
    const k = 1 + 0.22 * noise.fbm3(Math.cos(a) * 2, t * 3, Math.sin(a) * 2, 4) + 0.12 * Math.abs(Math.sin(a * 5 + t * 4));
    p.setXYZ(i, x * k, y + h / 2 + noise.noise3(Math.cos(a) * 3, t * 5, Math.sin(a) * 3) * h * 0.04, z * k);
    const line = 0.42 + 0.12 * noise.noise3(Math.cos(a) * 4, 0, Math.sin(a) * 4);
    c.copy(rockD).lerp(rock, 0.5 + 0.5 * noise.noise3(a * 3, t * 8, 2));
    c.lerp(SNOW, THREE.MathUtils.smoothstep(t, line, line + 0.08) * (0.85 + 0.15 * Math.abs(Math.sin(a * 9 + t * 12))));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

export class Frost {
  constructor() {
    this.iceMat = new THREE.MeshStandardMaterial({
      color: 0xbfe6ff, emissive: 0x2a6aa0, emissiveIntensity: 0.35, roughness: 0.08, metalness: 0.05,
      transparent: true, opacity: 0.88, envMapIntensity: 1.6,
    });
    this.snowMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
    this.voidMat = new THREE.MeshBasicMaterial({ color: 0x050a16 });
    this._buildPieces();
  }

  _buildPieces() {
    const rand = mulberry32(606);
    // an ice spike cluster: hexagonal crystals leaning out from a snow mound
    const spikes = [];
    for (let i = 0; i < 7; i++) {
      const h = 0.45 + rand() * 0.6, r = 0.08 + rand() * 0.07;
      const g = mergeLoose([new THREE.CylinderGeometry(r, r * 1.1, h, 6).translate(0, h / 2, 0), new THREE.ConeGeometry(r, r * 2.2, 6).translate(0, h + r * 1.1, 0)]);
      g.rotateZ((rand() - 0.5) * 0.8).rotateX((rand() - 0.5) * 0.7);
      spikes.push(g.translate((rand() - 0.5) * 0.8, 0, (rand() - 0.5) * 0.8));
    }
    this.spikeGeo = mergeLoose(spikes);
    this.moundGeo = setVertexColor(new THREE.SphereGeometry(0.62, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.32, 1), 0xe8eef8);
    // a crevasse: a black-blue gap with lips of snow and blue ice shards at both ends (they read edge-on in 2D)
    this.gapGeo = new THREE.PlaneGeometry(2, 1.6).rotateX(-Math.PI / 2).translate(0, 0.02, 0);
    const lips = [];
    for (const s of [-1, 1]) {
      lips.push(part(new THREE.SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.22, 0.2, 0.95), 0xeaf0f8, s * 1.0, 0, 0));
      for (let i = 0; i < 4; i++) {
        const h = 0.25 + rand() * 0.35;
        lips.push(part(new THREE.ConeGeometry(0.06, h, 5).translate(0, h / 2, 0).rotateZ(s * (0.2 + rand() * 0.3)), 0x9fd4f2, s * (0.92 + rand() * 0.1), 0, (rand() - 0.5) * 1.4));
      }
    }
    this.lipGeo = mergeLoose(lips);
    // a frozen pine on the track: too tall to jump
    this.pineGeo = buildPine(77, 5.2, 12);
  }

  makeSpikes() {
    const g = new THREE.Group();
    const ice = new THREE.Mesh(this.spikeGeo, this.iceMat), mound = new THREE.Mesh(this.moundGeo, this.snowMat);
    ice.castShadow = true;
    mound.receiveShadow = true;
    g.add(mound, ice);
    return g;
  }

  makeCrevasse() {
    const g = new THREE.Group();
    const lip = new THREE.Mesh(this.lipGeo, this.snowMat);
    lip.receiveShadow = true;
    g.add(new THREE.Mesh(this.gapGeo, this.voidMat), lip);
    return g;
  }

  makePine() {
    const m = new THREE.Mesh(this.pineGeo, this.snowMat);
    m.castShadow = m.receiveShadow = true;
    const g = new THREE.Group();
    g.add(m);
    return g;
  }

  update(time) {
    this.iceMat.emissiveIntensity = 0.3 + 0.08 * Math.sin(time * 1.3);
  }
}
