// Thornwood (level 4): an old jungle under a misty canopy. Builds the giant trees and bog pools that
// Obstacles spawns on the track, and the canopy trees and ferns that Scenery lays out around it.
import * as THREE from 'three';
import { sweep, blob, mergeLoose, setVertexColor } from '../gfx/geometry.js';
import { createNoise, mulberry32 } from '../gfx/noise.js';

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const part = (g, color, x = 0, y = 0, z = 0) => setVertexColor(g.translate(x, y, z), color);
const BARK = new THREE.Color(0x5e4632), BARK_D = new THREE.Color(0x3a2a1e), MOSS = new THREE.Color(0x4d6b2a);
const LEAF = [0x2f5a1e, 0x3d6e22, 0x27491a, 0x4a7a2a].map((c) => new THREE.Color(c));

/** A trunk swept up a gentle S-curve, with bark ridges and moss on the shaded side near the ground. */
function trunk(noise, { h, r0, r1, radial = 18, rings = 3, lean = 0.12 }) {
  const c = new THREE.Color();
  return sweep({
    points: [V(0, -0.3), V(lean, h * 0.35), V(-lean * 0.6, h * 0.7), V(lean * 0.4, h)],
    segments: Math.max(4, Math.round(h * rings)),
    radial,
    sideHint: V(0, 0, 1),
    uvScale: [h * 0.5, 2],
    section: (t, a, out) => {
      const flare = Math.max(0, 0.12 - t) / 0.12; // the foot spreads into the roots
      const r = THREE.MathUtils.lerp(r0, r1, Math.sqrt(t)) * (1 + 0.07 * Math.sin(a * 9 + t * 5) + 0.45 * flare * flare);
      out.x = Math.sin(a) * r;
      out.y = Math.cos(a) * r;
    },
    color: (t, a, out) => {
      const ridge = 0.5 + 0.5 * Math.sin(a * 9 + t * 5);
      out.copy(BARK_D).lerp(BARK, ridge * 0.8 + 0.2 * noise.noise3(a * 2, t * 9, 1));
      const moss = Math.max(0, Math.cos(a - 2.2)) * (1 - THREE.MathUtils.smoothstep(t, 0.05, 0.45));
      out.lerp(MOSS, moss * 0.85);
    },
    capEnd: true,
  });
}

/** A cluster of leaves: a lumpy, flattened ball in shades of green, darker underneath. */
function crown(noise, seed, r, detail, flat = 0.62) {
  const g = blob(r, detail, (v) => {
    const n = noise.fbm3(v.x * 1.3 + seed, v.y * 1.3, v.z * 1.3, 3);
    v.multiplyScalar(1 + 0.32 * n);
    v.y *= flat;
  });
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / r;
    const k = Math.abs(noise.noise3(p.getX(i) * 0.9 + seed, p.getY(i) * 0.9, p.getZ(i) * 0.9));
    c.copy(LEAF[Math.floor(k * 7) % LEAF.length]).lerp(LEAF[(seed + 1) % LEAF.length], 0.4);
    c.multiplyScalar(0.55 + 0.6 * THREE.MathUtils.smoothstep(y, -0.6, 0.7));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Buttress roots: thin curved fins flaring out from the foot of a big trunk. */
function buttresses(rand, n, reach, height, thick) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(reach, 0);
  s.quadraticCurveTo(reach * 0.3, height * 0.18, 0.05, height);
  s.lineTo(0, height);
  s.lineTo(0, 0);
  const fins = [];
  for (let i = 0; i < n; i++) {
    const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelThickness: thick * 0.4, bevelSize: thick * 0.4, bevelSegments: 1, curveSegments: 6 });
    g.translate(0, 0, -thick / 2);
    g.rotateY((i / n) * Math.PI * 2 + rand() * 0.5);
    fins.push(setVertexColor(g, i % 2 ? 0x4e3a28 : 0x5a432f));
  }
  return fins;
}

/** A hanging vine: a thin tube that sags from a branch. */
function vine(from, drop, sway, r = 0.035) {
  const pts = [from, from.clone().add(V(sway * 0.4, -drop * 0.45, sway * 0.3)), from.clone().add(V(sway, -drop))];
  return setVertexColor(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, r, 5), 0x2c4a1a);
}

export class Jungle {
  constructor(tex) {
    this.uniforms = { uTime: { value: 0 } };
    this.barkMat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.9, metalness: 0, normalMap: tex.rock.normalMap, normalScale: new THREE.Vector2(0.9, 0.9),
    });
    this.leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 });
    this.mudMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
    this.bogMat = bogMaterial(this.uniforms);
    this._buildPieces();
  }

  // ------------------------------------------------------------------ track pieces
  _buildPieces() {
    const noise = createNoise(404);
    const rand = mulberry32(404);
    // a giant tree: too tall to jump. Buttress roots, a mossy trunk, vines, a crown of leaves on top.
    const wood = [trunk(noise, { h: 6.2, r0: 0.62, r1: 0.42, radial: 22, rings: 4 }), ...buttresses(rand, 5, 0.95, 1.7, 0.12)];
    for (const [x, z, a] of [[0.25, 0.5, 0.6], [-0.2, -0.55, -0.3], [0.55, -0.1, 0.2]]) {
      const b = sweep({
        points: [V(0, 4.3), V(x * 1.6, 4.9, z * 1.4), V(x * 2.8, 5.6 + a * 0.3, z * 2.4)],
        segments: 6, radial: 8, uvScale: [2, 1],
        section: (t, ang, out) => { const r = 0.2 * (1 - 0.6 * t); out.x = Math.sin(ang) * r; out.y = Math.cos(ang) * r; },
        color: (t, ang, out) => out.copy(BARK),
        capEnd: true,
      });
      wood.push(b);
    }
    this.treeWood = mergeLoose(wood);
    const leaves = [];
    [[0, 6.3, 0, 1.6], [1.3, 5.7, 0.9, 1.2], [-1.1, 5.8, -0.8, 1.25], [0.9, 6.0, -1.1, 1.1], [-0.9, 6.1, 1.0, 1.1]].forEach(([x, y, z, r], i) => {
      leaves.push(crown(noise, i + 3, r, 2).translate(x, y, z));
    });
    for (const [x, z, d, s] of [[0.6, 0.7, 2.6, 0.2], [-0.9, -0.5, 3.1, -0.15], [1.2, -0.6, 2.2, 0.1], [-0.4, 0.9, 1.8, 0.05]]) leaves.push(vine(V(x, 5.6, z), d, s));
    this.treeLeaves = mergeLoose(leaves);

    // a bog: dark water with scum, a raised rim of mud, reeds and cattails at both ends (they read in 2D)
    this.bogGeo = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2).translate(0, 0.04, 0);
    const rimG = new THREE.TorusGeometry(1.05, 0.16, 6, 40).rotateX(Math.PI / 2).translate(0, 0.05, 0);
    rimG.scale(1, 0.9, 1);
    const reeds = [];
    const rr = mulberry32(77);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 16; i++) {
        const z = (rr() - 0.5) * 1.9, x = side * (0.9 + rr() * 0.18), h = 0.55 + rr() * 0.6;
        const tz = side * -(0.1 + rr() * 0.25), tx = (rr() - 0.5) * 0.4;
        const blade = new THREE.ConeGeometry(0.045, h, 4).translate(0, h / 2, 0).rotateZ(tz).rotateX(tx);
        reeds.push(part(blade, i % 3 ? 0x5a7a2e : 0x6e8a36, x, 0, z));
        // every fourth reed carries a cattail: the same lean, so it sits on the stem
        if (i % 4 === 0) reeds.push(part(new THREE.CylinderGeometry(0.06, 0.06, 0.22, 6).translate(0, h * 0.85, 0).rotateZ(tz).rotateX(tx), 0x5b3a1e, x, 0, z));
      }
    }
    this.bogRim = mergeLoose([setVertexColor(rimG, 0x6b5434), ...reeds]);
    const pads = [];
    for (let i = 0; i < 5; i++) {
      const a = rr() * Math.PI * 2, d = 0.3 + rr() * 0.5, r = 0.12 + rr() * 0.1;
      pads.push(part(new THREE.CircleGeometry(r, 10, 0.4, Math.PI * 2 - 0.5).rotateX(-Math.PI / 2), 0x4f8a2a, Math.cos(a) * d, 0.06, Math.sin(a) * d * 0.8));
    }
    this.bogPads = mergeLoose(pads);
  }

  makeTree() {
    const g = new THREE.Group();
    const w = new THREE.Mesh(this.treeWood, this.barkMat), l = new THREE.Mesh(this.treeLeaves, this.leafMat);
    w.castShadow = l.castShadow = true;
    w.receiveShadow = true;
    g.add(w, l);
    return g;
  }

  makeBog() {
    const g = new THREE.Group();
    const rim = new THREE.Mesh(this.bogRim, this.mudMat);
    rim.receiveShadow = true;
    g.add(new THREE.Mesh(this.bogGeo, this.bogMat), rim, new THREE.Mesh(this.bogPads, this.leafMat));
    return g;
  }

  update(time) {
    this.uniforms.uTime.value = time;
  }
}

/** Bog water: near-black and glossy, with drifting bright scum and slow rings where bubbles pop. */
function bogMaterial(uniforms) {
  const m = new THREE.MeshStandardMaterial({ color: 0x0e140a, roughness: 0.12, metalness: 0, envMapIntensity: 1.4 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBL;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBL = position.xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        varying vec2 vBL;
        float bHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float bNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(bHash(i), bHash(i + vec2(1, 0)), u.x), mix(bHash(i + vec2(0, 1)), bHash(i + vec2(1, 1)), u.x), u.y);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float scum = smoothstep(0.55, 0.75, bNoise(vBL * 3.0 + vec2(uTime * 0.05, 0.0)) * 0.7 + bNoise(vBL * 7.0) * 0.3);
        float edge = smoothstep(0.7, 1.0, length(vBL));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.42, 0.1), max(scum * 0.85, edge * 0.6));
        vec2 bc = vec2(sin(floor(uTime * 0.7) * 3.1), cos(floor(uTime * 0.7) * 1.7)) * 0.5;
        float ring = fract(uTime * 0.7);
        float rd = abs(length(vBL - bc) - ring * 0.45);
        diffuseColor.rgb += vec3(0.25, 0.3, 0.12) * (1.0 - smoothstep(0.0, 0.03, rd)) * (1.0 - ring);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.7, scum);');
  };
  return m;
}

// ------------------------------------------------------------------ scenery (instanced by Scenery)
/** A rainforest giant for the background: tall straight trunk, buttresses, layered crowns. One geometry, vertex colours. */
export function buildCanopyTree(seed, h = 18) {
  const noise = createNoise(seed);
  const rand = mulberry32(seed);
  const parts = [trunk(noise, { h, r0: 1.15, r1: 0.6, radial: 8, rings: 0.6, lean: 0.4 }), ...buttresses(rand, 4, 2.0, 3.2, 0.24)];
  parts.push(crown(noise, seed, 4.2, 1, 0.75).translate(0, h + 1.2, 0));
  const n = 6 + Math.floor(rand() * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand() * 0.5, d = 3.0 + rand() * 1.6, r = 2.4 + rand() * 1.2;
    parts.push(crown(noise, seed + i + 1, r, 1, 0.7).translate(Math.cos(a) * d, h - 0.4 + rand() * 1.4, Math.sin(a) * d));
  }
  return mergeLoose(parts);
}

/** Undergrowth: a mound of leafy clusters. */
export function buildShrub(seed) {
  const noise = createNoise(seed);
  const rand = mulberry32(seed);
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const a = rand() * Math.PI * 2, d = i ? 0.9 + rand() * 0.6 : 0, r = i ? 0.9 + rand() * 0.5 : 1.4;
    parts.push(crown(noise, seed + i, r, 1, 0.8).translate(Math.cos(a) * d, r * 0.5, Math.sin(a) * d));
  }
  return mergeLoose(parts);
}

/** A fern: a ring of arching fronds, each a strip that droops toward its tip. */
export function buildFern(seed) {
  const rand = mulberry32(seed);
  const fronds = [];
  const n = 7;
  for (let i = 0; i < n; i++) {
    const len = 0.8 + rand() * 0.5, rise = 0.5 + rand() * 0.3;
    const g = new THREE.PlaneGeometry(len, 0.26, 6, 1);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const t = p.getX(k) / len + 0.5; // 0 at the root, 1 at the tip
      const w = Math.sin(Math.PI * Math.min(1, t * 1.1)) * (1 - 0.5 * t);
      p.setXYZ(k, t * len, rise * Math.sin(t * Math.PI * 0.85) - t * t * 0.25, p.getY(k) * w);
    }
    g.computeVertexNormals();
    g.rotateY((i / n) * Math.PI * 2 + rand() * 0.4);
    fronds.push(setVertexColor(g, i % 2 ? 0x3f7426 : 0x4f8a2c));
  }
  return mergeLoose(fronds);
}
