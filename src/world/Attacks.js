// The monsters' own attacks, in place of the Kaiju's beam (the owner, 2026-12-11: only the Kaiju and the Hydra keep a
// beam). Each changes only how the breath looks and sounds. What it hits is still the beam's rule in Game: a front
// racing out from the mouth at 75 units/s to 34, everything between the monster and the front, the boss while the
// breath is strong. So scores stay comparable and the bot matrix checks the same game. Visual randomness uses
// Math.random, never the seeded streams.
//
// Every effect has one interface, driven by Game: setSkin(skin); start(g) when the breath begins; update(dt, g) while
// it lasts; hit(o, g, color) for each thing it destroys (color: the wreck's); hitBoss(x, y, g); tick(dt, speed) every
// frame, which plays out what is left once the breath ends and scrolls it away with the ground; clear() for a new run.
// g: { el (s since the breath began), len, amt (0..1 strength), front (x of the front), origin (where the attack
// starts, Vector3), mouth (Vector3), speed, time, lit (1 by day, lower at night) }.
// Everything is pooled and instanced; nothing is allocated per frame; no lights are added (a new light would
// recompile every material).
import * as THREE from 'three';
import { Sculpt, crystal } from '../entities/SculptArt.js';

const rand = Math.random;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const NOISE_GLSL = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }`;

/**
 * What the effects draw with: scene, dust, sparks, shards (particles), blasts (scorch marks), debris, and optionally
 * light (a point light they may borrow while they fire) and flash(k) (a flash of the screen in the breath's colour).
 */
export class AttackKit {
  constructor(parts) {
    Object.assign(this, parts);
  }
}

// ------------------------------------------------------------------ the Dune Golem's SAND TORNADO

const FUNNELS = 14; // the tornado and the dust devils it leaves on the ground behind it

/** A chunk of stone about the size of a unit cube: a dodecahedron with its corners pushed in and out, flat shaded. */
function rockChunk() {
  const g = new THREE.DodecahedronGeometry(0.56, 0);
  const p = g.attributes.position;
  // each corner moves by where it is, so a corner shared by three faces moves once and the faces stay closed
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.8 + 0.34 * (0.5 + 0.5 * Math.sin(x * 9.1 + y * 5.7 + z * 3.3));
    p.setXYZ(i, x * k, y * k * 0.84, z * k);
  }
  g.computeVertexNormals(); // the faces are separate triangles: flat shading
  return g;
}
const CHUNKS = 200; // sand and stone whirling round it
const TORNADO_H = 9.5, TORNADO_R = 3.1;
/** How far ahead the funnel rides in 2D, where only about 20 units of track show (in 3D it rides the attack's front). */
const REACH_2D = 12;

/** An open funnel one unit tall: narrow at the ground, flaring to the top. uv.x runs round it, uv.y up it. */
function funnelGeometry() {
  const R = 40, H = 30, pos = [], uv = [], idx = [];
  for (let j = 0; j <= H; j++) {
    const v = j / H, r = 0.09 + 0.91 * Math.pow(v, 1.6);
    for (let i = 0; i <= R; i++) { const u = i / R, a = u * Math.PI * 2; pos.push(Math.cos(a) * r, v, Math.sin(a) * r); uv.push(u, v); }
  }
  for (let j = 0; j < H; j++) for (let i = 0; i < R; i++) { const a = j * (R + 1) + i, b = a + R + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Where a funnel's axis bends at height v (0..1) at time t: the same sway the shader gives it. */
const swayX = (v, t, seed) => (0.22 * Math.sin(v * 2.6 - t * 1.7 + seed * 3) + 0.1 * Math.sin(v * 6 + t * 3.1)) * v;
const swayZ = (v, t, seed) => 0.18 * Math.cos(v * 2.2 - t * 1.3 + seed * 2) * v;

export class Tornado {
  constructor(kit) {
    this.kit = kit;
    this.killStyle = 'tornado';
    // ---- the funnels: one instanced draw, each with its own strength, seed and glow (aFx)
    const geo = funnelGeometry();
    this.fx = new THREE.InstancedBufferAttribute(new Float32Array(FUNNELS * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aFx', this.fx);
    this.uniforms = {
      uTime: { value: 0 }, uLit: { value: 1 },
      uSand: { value: new THREE.Color(0xb08458) }, uDark: { value: new THREE.Color(0x4e321e) }, uGlow: { value: new THREE.Color(0xffa040) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aFx; // strength, seed, spin, glow
        uniform float uTime;
        varying vec2 vUv; varying vec4 vFx; varying float vRim;
        void main() {
          vUv = uv; vFx = aFx;
          vec3 p = position;
          float v = uv.y, s = aFx.y;
          // a living funnel: its girth breathes in rings running up it, the column sways and bends toward the top
          p.xz *= 1.0 + 0.14 * sin(v * 9.0 - uTime * 7.0 * aFx.z + s * 5.0) * v;
          p.x += (0.22 * sin(v * 2.6 - uTime * 1.7 + s * 3.0) + 0.1 * sin(v * 6.0 + uTime * 3.1)) * v;
          p.z += 0.18 * cos(v * 2.2 - uTime * 1.3 + s * 2.0) * v;
          vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
          vec3 n = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * vec3(position.x, 0.0, position.z));
          vRim = abs(dot(n, normalize(-mv.xyz)));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uLit; uniform vec3 uSand, uDark, uGlow;
        varying vec2 vUv; varying vec4 vFx; varying float vRim;
        ${NOISE_GLSL}
        void main() {
          float v = vUv.y;
          // bands of sand spiralling round and up the funnel
          vec2 q = vec2(vUv.x * 12.0 + v * 9.0 - uTime * 3.2 * vFx.z + vFx.y * 7.0, v * 4.0 - uTime * 2.6);
          float n = noise(q) * 0.5 + noise(vec2(q.x * 2.7, q.y * 6.0) + 11.0) * 0.32 + noise(vec2(q.x * 6.1, q.y * 14.0) + 23.0) * 0.18;
          float band = smoothstep(0.32, 0.7, n);
          float a = (0.45 + 0.55 * band) * (1.0 - smoothstep(0.74, 1.0, v)) * smoothstep(0.0, 0.05, v) * vFx.x * (0.72 + 0.28 * clamp(vRim, 0.0, 1.0));
          if (a < 0.01) discard;
          vec3 c = mix(uDark, uSand, band) * uLit * (0.75 + 0.35 * v);
          // amber light caught in the storm: streaks, brightest on the inside of the funnel
          float streak = smoothstep(0.6, 0.92, noise(q * 1.7 + 31.0));
          c += uGlow * vFx.w * streak * (gl_FrontFacing ? 0.5 : 1.6);
          gl_FragColor = vec4(c * a, a);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true, fog: false,
    });
    this.funnels = new THREE.InstancedMesh(geo, mat, FUNNELS);
    this.funnels.count = 0;
    this.funnels.frustumCulled = false;
    this.funnels.renderOrder = 2;
    this.funnels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    kit.scene.add(this.funnels);
    // ---- the chunks of sand and stone: one instanced draw, coloured per chunk
    this.chunks = new THREE.InstancedMesh(rockChunk(), new THREE.MeshStandardMaterial({ roughness: 0.92 }), CHUNKS);
    this.chunks.count = 0;
    this.chunks.frustumCulled = false;
    this.chunks.castShadow = true;
    this.chunks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.chunks.setColorAt(0, new THREE.Color(1, 1, 1));
    kit.scene.add(this.chunks);
    // state
    this.main = { on: false, x: 0, z: 0, h: 0, a: 0, t: 0, fade: 0, seed: 0 };
    this.devils = []; // { x, z, h, r, age, life, seed }
    this.list = []; // chunks: { orbit, ang, w, rad, v, rise, x, y, z, vx, vy, vz, s, r, g, b, life, spin }
    this.fed = false;
    this.devilT = 0;
    this.markT = 0;
    this.time = 0;
    this.glow = new THREE.Color(0xffa040);
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._c = new THREE.Color();
  }

  setSkin(skin) {
    this.glow.set(skin.glow);
    this.uniforms.uGlow.value.copy(this.glow);
    // the storm takes the colour of the monster's stone: sand, red rock or green glass
    const k = skin.skin || [1, 1, 1];
    this.uniforms.uSand.value.setHex(0xb08458).multiply(this._c.setRGB(...k).lerp(this._c2 ||= new THREE.Color(1, 1, 1), 0.45));
    this.uniforms.uDark.value.setHex(0x4e321e).multiply(this._c.setRGB(...k).lerp(this._c2, 0.45));
    this.sandTint = [k[0], k[1], k[2]];
  }

  start(g) {
    const m = this.main;
    m.on = true; m.t = 0; m.fade = 0; m.a = 0; m.h = 0;
    m.x = g.origin.x + 0.6; m.z = g.origin.z;
    m.seed = rand() * 10;
    this.devilT = 0;
    // the slam: sand bursts out round the fists
    const { dust } = this.kit;
    for (let i = 0; i < 26; i++) {
      const a = rand() * Math.PI * 2, v = 3 + rand() * 5;
      dust.emit(g.origin.x + Math.cos(a) * 0.4, 0.15, g.origin.z + Math.sin(a) * 0.4, Math.cos(a) * v, 0.8 + rand() * 2.2, Math.sin(a) * v * 0.7,
        0.7 + rand() * 0.6, 0.8, 3.2 + rand() * 1.5, ...this._sand(0.95), 0.55, 1.8, -0.2, 1);
    }
  }

  /** A sand colour (linear-ish rgb for particles), tinted by the look. */
  _sand(k) {
    const t = this.sandTint || [1, 1, 1];
    return [0.72 * k * (0.55 + 0.45 * t[0]), 0.56 * k * (0.55 + 0.45 * t[1]), 0.38 * k * (0.55 + 0.45 * t[2])];
  }

  update(dt, g) {
    this.fed = true;
    const m = this.main;
    m.t = g.el;
    // the funnel rides the front of the attack (what it reaches is what the beam would); in 2D it stops where it
    // stays on screen, and what the front destroys further on is torn into it (hit)
    m.x = Math.max(g.origin.x + 0.6, Math.min(g.front, g.origin.x + REACH_2D + (40 - REACH_2D) * g.view));
    m.z = g.origin.z;
    m.h = THREE.MathUtils.smoothstep(g.el, 0, 0.22);
    m.a = Math.max(m.a, 0.15 + 0.85 * g.amt);
    const { dust, blasts } = this.kit;
    // the skirt: sand torn up round its foot, whirling out
    for (let i = 0; i < 4; i++) {
      const a = rand() * Math.PI * 2, r = 0.4 + rand() * 0.9, v = 2 + rand() * 4;
      dust.emit(m.x + Math.cos(a) * r, 0.1 + rand() * 0.4, m.z + Math.sin(a) * r, -Math.sin(a) * v + 1.5, 0.5 + rand() * 2.5, Math.cos(a) * v,
        0.6 + rand() * 0.7, 1.0, 2.6 + rand() * 1.6, ...this._sand(0.9 + rand() * 0.2), 0.5, 1.4, -0.3, 1);
    }
    // sand and stones drawn into it from the ground
    for (let i = 0; i < 5; i++) this._chunk(true, m.x, m.z, rand() * 0.15, null);
    // where it passes: a scoured groove, and small dust devils left spinning (they scroll into view in 2D)
    this.markT -= dt;
    if (this.markT <= 0 && m.h > 0.5) { this.markT = 0.07; blasts.mark(m.x, m.z + (rand() - 0.5) * 0.4, 1.5 + rand() * 0.4, this.glow); }
    this.devilT -= dt;
    if (this.devilT <= 0 && m.h > 0.4) {
      this.devilT = 0.11 + rand() * 0.06;
      if (this.devils.length >= FUNNELS - 1) this.devils.shift();
      this.devils.push({ x: m.x - 0.5 - rand() * 1.5, z: m.z + (rand() - 0.5) * 3, h: 2.2 + rand() * 2, r: 0.6 + rand() * 0.5, age: 0, life: 1.3 + rand() * 0.8, seed: rand() * 10 });
    }
  }

  /** A chunk of sand or stone. orbit: whirling round the tornado (from height v0), else flung from (x, y). */
  _chunk(orbit, x, z, v0, color, y = 0) {
    if (this.list.length >= CHUNKS) this.list.shift();
    const big = color ? rand() < 0.5 : rand() < 0.15;
    const s = big ? 0.2 + rand() * 0.16 : 0.08 + rand() * 0.08;
    let r, gr, b;
    if (color) { r = color.r; gr = color.g; b = color.b; } else {
      const c = big ? [0.3, 0.18, 0.1] : this._sand(0.68 + rand() * 0.22);
      [r, gr, b] = c;
    }
    const k = 0.8 + rand() * 0.4;
    this.list.push({
      orbit, ang: rand() * Math.PI * 2, w: (4 + rand() * 4) * (big ? 0.7 : 1), rad: 0.55 + rand() * 0.55, v: v0, rise: (0.8 + rand() * 0.9) * (big ? 0.7 : 1),
      x, y, z, vx: 0, vy: 0, vz: 0, s, r: r * k, g: gr * k, b: b * k, life: 3, spin: rand() * 6,
    });
  }

  hit(o, g, color) {
    // the wreck is torn up into the storm
    const m = this.main;
    for (let i = 0; i < 14; i++) this._chunk(true, m.x, m.z, rand() * 0.3, color, o.y);
    this.kit.debris.burst(o.x, o.y + 0.5, o.width, 1.5, 6, color, 0.24, 1.4);
  }

  hitBoss(x, y) {
    const { sparks } = this.kit;
    for (let i = 0; i < 14; i++) sparks.emit(x, y, 0, (rand() - 0.5) * 10, (rand() - 0.2) * 8, (rand() - 0.5) * 6, 0.4 + rand() * 0.3, 0.3, 0.05, 2.4, 1.6, 0.6, 1, 1.5, 6, 0.5);
  }

  /** Lets go of everything whirling: the storm blows itself out. */
  _release() {
    const m = this.main;
    m.fade = 0.001;
    for (const c of this.list) {
      if (!c.orbit) continue;
      c.orbit = false;
      const a = c.ang, sp = 3 + rand() * 4;
      c.vx = -Math.sin(a) * c.w * 0.6 + 2 + rand() * 3; c.vy = 2 + rand() * 4; c.vz = Math.cos(a) * sp;
      c.life = 1.4;
    }
  }

  tick(dt, speed, time = 0) {
    this.time += dt;
    const m = this.main;
    if (m.on && !this.fed && !m.fade) this._release();
    this.fed = false;
    if (m.on && m.fade) {
      // blown out: it drifts on ahead, thins and sinks into a cloud of dust
      m.fade += dt;
      m.x += 7 * dt;
      m.a = Math.max(0, 1 - m.fade / 0.7);
      if (m.a <= 0) {
        m.on = false;
        const { dust } = this.kit;
        for (let i = 0; i < 18; i++) {
          const a = rand() * Math.PI * 2, v = 1 + rand() * 3;
          dust.emit(m.x + Math.cos(a) * 0.8, 0.3 + rand() * 1.5, m.z + Math.sin(a) * 0.8, Math.cos(a) * v, rand() * 1.5, Math.sin(a) * v,
            1 + rand() * 0.8, 1.2, 4 + rand() * 2, ...this._sand(0.95), 0.45, 1.2, -0.2, 1);
        }
      }
    }
    // ---- funnels: the tornado first, then the dust devils, which stand on the ground and scroll with it
    const fx = this.fx.array;
    let n = 0;
    if (m.on) {
      const h = TORNADO_H * (0.15 + 0.85 * m.h) * (m.fade ? 1 - 0.4 * m.fade : 1);
      this._p.set(m.x, -0.05, m.z);
      this._s.set(TORNADO_R * (0.4 + 0.6 * m.h), h, TORNADO_R * (0.4 + 0.6 * m.h));
      this.funnels.setMatrixAt(n, this._m.compose(this._p, this._q.identity(), this._s));
      fx[n * 4] = m.a; fx[n * 4 + 1] = m.seed; fx[n * 4 + 2] = 1; fx[n * 4 + 3] = 1;
      n++;
    }
    let k = 0;
    for (const d of this.devils) {
      d.x -= speed * dt;
      d.age += dt;
      if (d.age >= d.life || d.x < -30) continue;
      this.devils[k++] = d;
      const grow = clamp01(d.age / 0.25), die = 1 - clamp01((d.age - d.life * 0.55) / (d.life * 0.45));
      this._p.set(d.x, -0.03, d.z);
      this._s.set(d.r * (0.6 + 0.4 * grow), d.h * grow * (0.6 + 0.4 * die), d.r * (0.6 + 0.4 * grow));
      this.funnels.setMatrixAt(n, this._m.compose(this._p, this._q.identity(), this._s));
      fx[n * 4] = 0.75 * die * grow; fx[n * 4 + 1] = d.seed; fx[n * 4 + 2] = 1.6; fx[n * 4 + 3] = 0.25;
      n++;
    }
    this.devils.length = k;
    this.funnels.count = n;
    if (n) { this.funnels.instanceMatrix.needsUpdate = true; this.fx.needsUpdate = true; }
    this.uniforms.uTime.value = this.time;
    // ---- chunks: whirling up round the tornado, then flung out to fall and roll away with the ground
    let c = 0;
    const T = this.time, H = TORNADO_H * (0.15 + 0.85 * m.h), R = TORNADO_R * (0.4 + 0.6 * m.h);
    for (const q of this.list) {
      if (q.orbit && m.on) {
        q.ang += q.w * dt;
        q.v += q.rise * dt;
        const r = (0.06 + 0.94 * Math.pow(q.v, 1.7)) * R * q.rad + 0.25;
        q.x = m.x + swayX(q.v, T, m.seed) * R + Math.cos(q.ang) * r;
        q.y = q.v * H;
        q.z = m.z + swayZ(q.v, T, m.seed) * R + Math.sin(q.ang) * r;
        if (q.v > 0.85) {
          // flung out of the top of the storm
          q.orbit = false; q.vx = -Math.sin(q.ang) * q.w * r * 0.5 + 2; q.vy = 2 + rand() * 3; q.vz = Math.cos(q.ang) * q.w * r * 0.5; q.life = 1.6;
        }
      } else {
        if (q.orbit) { q.orbit = false; q.life = 1.2; q.vx = 2 + rand() * 3; q.vy = 2 + rand() * 3; q.vz = (rand() - 0.5) * 6; }
        q.life -= dt;
        if (q.life <= 0) continue;
        q.vy -= 22 * dt;
        q.x += (q.vx - speed) * dt; q.y += q.vy * dt; q.z += q.vz * dt;
        if (q.y < q.s * 0.5) { q.y = q.s * 0.5; q.vy *= -0.3; q.vx *= 0.5; q.vz *= 0.5; }
      }
      q.spin += dt * 5;
      const shrink = q.orbit ? 1 : Math.min(1, q.life / 0.4);
      this._p.set(q.x, q.y, q.z);
      this._q.setFromEuler(this._e.set(q.spin, q.spin * 0.7, 0));
      this._s.setScalar(q.s * shrink);
      this.chunks.setMatrixAt(c, this._m.compose(this._p, this._q, this._s));
      this.chunks.setColorAt(c, this._c.setRGB(q.r, q.g, q.b));
      this.list[c++] = q;
    }
    this.list.length = c;
    this.chunks.count = c;
    if (c) { this.chunks.instanceMatrix.needsUpdate = true; this.chunks.instanceColor.needsUpdate = true; }
  }

  setLight(lit) {
    this.uniforms.uLit.value = lit;
  }

  clear() {
    this.main.on = false;
    this.devils.length = 0;
    this.list.length = 0;
    this.funnels.count = 0;
    this.chunks.count = 0;
  }
}

// ------------------------------------------------------------------ Geode's CRYSTAL VOLLEY

const SHARDS = 110;
const GRAV = 30;

/** A shard: a faceted hexagonal crystal, its root at 0 and its point at +1 (the Geode's own crystal), dim root to bright tip. */
function shardGeometry() {
  const s = new Sculpt();
  const cr = crystal(0, 0, 0, 0, 1, 0, 0.17, 0.46, 0.54);
  s.add(cr, () => { const v = 0.35 + 0.65 * Math.max(0, cr.at); return [v, v, v]; }, 'glow');
  return s.mesh().glow;
}

export class Volley {
  constructor(kit) {
    this.kit = kit;
    this.killStyle = 'crystal';
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x7a38e0, emissive: 0xa050ff, emissiveIntensity: 1.4, roughness: 0.3 });
    this.mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vColor;');
    };
    this.mat.customProgramCacheKey = () => 'crystal-glow';
    this.mesh = new THREE.InstancedMesh(shardGeometry(), this.mat, SHARDS);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    kit.scene.add(this.mesh);
    this.list = []; // { x0, y0, z0, vx, vy, vz, t, T, ty, stuck, life, len, x, y, z, dx, dy, dz }
    this.fireT = 0;
    this.markT = 0;
    this.glow = new THREE.Color(0xa050ff);
    this.spark = [2.4, 1.2, 3.4];
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._d = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
  }

  setSkin(skin) {
    this.mat.color.set(skin.crystal ?? 0x7a38e0);
    this.mat.emissive.set(skin.glow);
    this.glow.set(skin.glow);
    this.spark = skin.spark || this.spark;
  }

  /** A shard from (x0, y0, z0) landing at (tx, ty, tz) after T seconds (ty near 0: it sticks in the ground). */
  _fire(x0, y0, z0, tx, ty, tz, T, len) {
    if (this.list.length >= SHARDS) this.list.shift();
    this.list.push({
      x0, y0, z0, vx: (tx - x0) / T, vy: (ty - y0) / T + 0.5 * GRAV * T, vz: (tz - z0) / T, t: 0, T, ty,
      stuck: false, life: 0, len, x: x0, y: y0, z: z0, dx: 0, dy: 1, dz: 0,
    });
  }

  start(g) {
    this.fireT = 0;
    // the split flares: a spray of sparks off the back
    const { sparks } = this.kit, [r, gg, b] = this.spark;
    for (let i = 0; i < 18; i++) sparks.emit(g.origin.x + (rand() - 0.5) * 1.2, g.origin.y, g.origin.z + (rand() - 0.5) * 0.3, (rand() - 0.3) * 4, 3 + rand() * 5, (rand() - 0.5) * 3, 0.35 + rand() * 0.3, 0.25, 0.04, r, gg, b, 1, 1.5, 8, 1);
  }

  update(dt, g) {
    // a volley of crystals from the split in its back, arcing out over the track: half land anywhere up to the
    // front, half crowd the front itself
    this.fireT -= dt * (0.4 + 0.6 * g.amt);
    const { sparks } = this.kit, [r, gg, b] = this.spark;
    while (this.fireT <= 0) {
      this.fireT += 1 / 28;
      const x0 = g.origin.x + (rand() - 0.5) * 1.1, y0 = g.origin.y + 0.45, z0 = g.origin.z + (rand() - 0.5) * 0.25;
      const near = g.origin.x + 3, tx = rand() < 0.55 ? near + rand() * Math.max(1, g.front - near) : Math.max(near, g.front - rand() * 7);
      // high arcs: the longer the throw, the longer the flight
      const T = 0.45 + rand() * 0.2 + 0.012 * (tx - x0);
      this._fire(x0, y0, z0, tx, 0.12, z0 + (rand() - 0.5) * 2.6, T, 0.95 + rand() * 0.45);
      sparks.emit(x0, y0, z0, (rand() - 0.2) * 3, 2 + rand() * 3, (rand() - 0.5) * 2, 0.25 + rand() * 0.2, 0.22, 0.03, r, gg, b, 1, 1.5, 6, 1);
    }
  }

  hit(o, g) {
    // two shards strike it and it shatters into glass
    for (let i = 0; i < 2; i++) this._fire(o.x - 2.5 - rand(), o.y + 3 + rand(), (rand() - 0.5) * 0.6, o.x + (rand() - 0.5) * o.width * 0.5, o.y + 0.6 + rand() * 0.8, 0, 0.1, 0.6);
    const { shards, sparks } = this.kit, [r, gg, b] = this.spark;
    for (let i = 0; i < 6; i++) shards.emit(o.x, o.y + 0.6 + rand() * 1.2, (rand() - 0.5) * 0.6, (rand() - 0.3) * 8, 3 + rand() * 6, (rand() - 0.5) * 6, 0.6 + rand() * 0.4, 0.9 + rand() * 0.6, 18, true);
    for (let i = 0; i < 10; i++) sparks.emit(o.x, o.y + 0.8, 0, (rand() - 0.5) * 9, rand() * 7, (rand() - 0.5) * 6, 0.3 + rand() * 0.3, 0.3, 0.04, r, gg, b, 1, 1.5, 9, 0.6);
  }

  hitBoss(x, y, g) {
    for (let i = 0; i < 5; i++) this._fire(g.origin.x + (rand() - 0.5), g.origin.y, g.origin.z, x + (rand() - 0.5) * 1.5, y + (rand() - 0.5), 0, 0.22 + rand() * 0.1, 0.7);
  }

  tick(dt, speed) {
    const { shards, sparks, blasts } = this.kit, [r, gg, b] = this.spark;
    let n = 0;
    for (const s of this.list) {
      if (!s.stuck) {
        s.t += dt;
        // a trail of glitter off every other shard
        if (s.trail = !s.trail) sparks.emit(s.x, s.y, s.z, -s.vx * 0.05, 0.3, 0, 0.3 + rand() * 0.2, 0.14, 0.02, r, gg, b, 0.8, 2, 0, 1);
        const t = Math.min(s.t, s.T);
        s.x = s.x0 + s.vx * t; s.y = s.y0 + s.vy * t - 0.5 * GRAV * t * t; s.z = s.z0 + s.vz * t;
        // point along the flight
        this._d.set(s.vx, s.vy - GRAV * t, s.vz).normalize();
        s.dx = this._d.x; s.dy = this._d.y; s.dz = this._d.z;
        if (s.t >= s.T) {
          if (s.ty < 0.5) {
            // it lands and sticks in the ground (the ground then carries it away)
            s.stuck = true; s.life = 0.42 + rand() * 0.18;
            for (let i = 0; i < 3; i++) sparks.emit(s.x, 0.15, s.z, (rand() - 0.5) * 4, 1 + rand() * 3, (rand() - 0.5) * 4, 0.25 + rand() * 0.2, 0.25, 0.03, r, gg, b, 1, 2, 8, 1);
            this.markT -= 1;
            if (this.markT <= 0) { this.markT = 3; blasts.mark(s.x, s.z, 0.9, this.glow); }
          } else {
            // it strikes something in the air and shatters there
            for (let i = 0; i < 4; i++) shards.emit(s.x, s.y, s.z, (rand() - 0.5) * 7, (rand() - 0.2) * 6, (rand() - 0.5) * 6, 0.5, 0.8, 16, true);
            continue;
          }
        }
      } else {
        s.x -= speed * dt;
        s.life -= dt;
        if (s.life <= 0) {
          // and then it shatters into glitter
          for (let i = 0; i < 3; i++) shards.emit(s.x, 0.3 + rand() * 0.4, s.z, (rand() - 0.5) * 5, 2 + rand() * 4, (rand() - 0.5) * 5, 0.5 + rand() * 0.3, 0.7 + rand() * 0.4, 18, true);
          continue;
        }
      }
      this._p.set(s.x, s.y, s.z);
      // in flight a shard points along its path; landed, it stands point up (leaning back the way it came), half buried
      const k = s.stuck ? -1 : 1;
      this._q.setFromUnitVectors(this._up, this._d.set(s.dx * k, s.dy * k, s.dz * k));
      if (s.stuck) this._p.y = -s.len * 0.3;
      this._s.set(s.len * 0.75, s.len, s.len * 0.75);
      this.mesh.setMatrixAt(n, this._m.compose(this._p, this._q, this._s));
      this.list[n++] = s;
    }
    this.list.length = n;
    this.mesh.count = n;
    if (n) this.mesh.instanceMatrix.needsUpdate = true;
  }

  setLight() {}

  clear() {
    this.list.length = 0;
    this.mesh.count = 0;
  }
}

// ------------------------------------------------------------------ Ramhead's STAMPEDE

const RAMS = 28;

export class Stampede {
  constructor(kit) {
    this.kit = kit;
    this.killStyle = 'stampede';
    this.fx = new THREE.InstancedBufferAttribute(new Float32Array(RAMS * 4), 4).setUsage(THREE.DynamicDrawUsage); // alpha, stride phase, -, seed
    this.uniforms = { uTime: { value: 0 }, uColor: { value: new THREE.Color(0xffb347) }, uCore: { value: new THREE.Color(1, 0.94, 0.78) } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aFx;
        uniform float uTime;
        varying float vRim, vA, vBand;
        void main() {
          vec3 p = position;
          // the legs gallop: below the belly the front and hind pairs swing in turn
          float leg = smoothstep(0.95, 0.25, p.y), front = step(0.75, p.x);
          p.x += leg * sin(aFx.y + uTime * 19.0 + front * 3.1416) * 0.4 * (0.95 - p.y);
          vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
          vec3 n = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
          vRim = 1.0 - abs(dot(n, normalize(-mv.xyz)));
          vA = aFx.x;
          vBand = p.x * 7.0 + uTime * 26.0;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor, uCore;
        varying float vRim, vA, vBand;
        void main() {
          float rim = pow(clamp(vRim, 0.0, 1.0), 1.5);
          float band = 0.78 + 0.22 * sin(vBand);
          // a body of amber light, brightest at its outline, so it reads on bright sand as well as at night
          vec3 c = uColor * (0.55 + 1.3 * rim) * band + uCore * pow(rim, 4.0) * 0.6;
          float a = vA * (0.5 + 0.45 * rim);
          gl_FragColor = vec4(c * a, a);
        }`,
      transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false,
    });
    // until Ramhead is built (setBody), a stand-in shape with the same attributes, so the shader compiles at load
    const stand = new THREE.BoxGeometry(1, 1, 1);
    stand.setAttribute('aFx', this.fx);
    this.mesh = new THREE.InstancedMesh(stand, mat, RAMS);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    kit.scene.add(this.mesh);
    this.list = []; // { x, z, v, age, life, phase, s, lead, dustT }
    this.spawnT = 0;
    this.time = 0;
    this.glow = new THREE.Color(0xffb347);
    this.spark = [3.0, 2.0, 0.6];
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
  }

  /** The herd is made of Ramhead's own body, baked mid-gallop (Beast.ghostGeometry). */
  setBody(geo) {
    if (this.body) return;
    this.body = geo;
    geo.setAttribute('aFx', this.fx);
    this.mesh.geometry.dispose();
    this.mesh.geometry = geo;
  }

  setSkin(skin) {
    this.glow.set(skin.glow);
    this.uniforms.uColor.value.copy(this.glow).multiplyScalar(1.25);
    this.spark = skin.spark || this.spark;
  }

  _ram(x, z, lead) {
    if (this.list.length >= RAMS) this.list.shift();
    this.list.push({ x, z, v: lead ? 0 : 30 + rand() * 14, age: 0, life: 9, phase: rand() * 6.3, s: 0.85 + rand() * 0.25, lead, dustT: rand() * 0.1, out: 0 });
  }

  start(g) {
    this.spawnT = 0.05;
    // the lead ram charges with the front of the attack, the herd streams after it
    this._ram(g.origin.x, g.origin.z, true);
    const { dust } = this.kit;
    for (let i = 0; i < 20; i++) {
      const a = rand() * Math.PI * 2, v = 2 + rand() * 4;
      dust.emit(g.origin.x + 0.4, 0.15, g.origin.z, Math.cos(a) * v, 0.6 + rand() * 1.8, Math.sin(a) * v * 0.6, 0.6 + rand() * 0.5, 0.8, 3 + rand() * 1.5, 0.55, 0.45, 0.34, 0.5, 1.8, -0.2, 1);
    }
  }

  update(dt, g) {
    this.reach = Math.max(g.front, g.origin.x + 4);
    this.far = g.origin.x + 24 + 30 * (g.view ?? 1);
    for (const r of this.list) if (r.lead) r.x = Math.max(r.x, g.front);
    this.spawnT -= dt;
    while (this.spawnT <= 0 && g.amt > 0.15) {
      this.spawnT += 0.075;
      this._ram(g.origin.x - 0.3 - rand() * 0.6, g.origin.z + (rand() - 0.5) * (0.6 + 2.8 * (g.view ?? 1)), false);
    }
  }

  hit(o, g, color) {
    // butted high into the air
    const { debris, sparks, dust } = this.kit, [r, gg, b] = this.spark;
    debris.burst(o.x, o.y + 0.4, o.width, 1.2, 8, color, 0.26, 1.9);
    for (let i = 0; i < 14; i++) sparks.emit(o.x - 0.4, o.y + 0.8, 0, 2 + rand() * 9, rand() * 7, (rand() - 0.5) * 7, 0.3 + rand() * 0.3, 0.3, 0.05, r, gg, b, 1, 1.5, 9, 0.6);
    for (let i = 0; i < 10; i++) {
      const a = rand() * Math.PI * 2;
      dust.emit(o.x, 0.2, 0, Math.cos(a) * 4, 0.5 + rand(), Math.sin(a) * 3, 0.7 + rand() * 0.4, 0.8, 3, 0.55, 0.47, 0.36, 0.45, 1.8, -0.2, 1);
    }
  }

  hitBoss(x, y) {
    const { sparks } = this.kit, [r, gg, b] = this.spark;
    for (let i = 0; i < 18; i++) sparks.emit(x, y, 0, (rand() - 0.6) * 10, (rand() - 0.3) * 8, (rand() - 0.5) * 6, 0.4 + rand() * 0.3, 0.35, 0.05, r, gg, b, 1, 1.5, 6, 0.4);
  }

  tick(dt, speed) {
    this.time += dt;
    this.uniforms.uTime.value = this.time;
    const { dust } = this.kit, fx = this.fx.array;
    let n = 0;
    for (const r of this.list) {
      r.age += dt;
      if (!r.lead) r.x += r.v * dt;
      else if (r.age > 0.5) r.x += 40 * dt; // the lead ram runs on once the front has stopped
      const end = Math.min(this.far ?? 30, (this.reach ?? 30) + 4);
      if (r.x > end || r.age > 1.6) r.out += dt;
      const a = Math.min(1, r.age / 0.08) * Math.max(0, 1 - r.out / 0.18);
      if (a <= 0) continue;
      // hoof dust
      r.dustT -= dt;
      if (r.dustT <= 0) { r.dustT = 0.08; dust.emit(r.x + 0.4, 0.1, r.z, -2 - rand() * 2, 0.4 + rand(), (rand() - 0.5) * 2, 0.5 + rand() * 0.4, 0.6, 2.2, 0.6, 0.5, 0.38, 0.4, 2, -0.2, 1); }
      const bob = Math.abs(Math.sin(r.phase + this.time * 9.5)) * 0.16;
      this._p.set(r.x, bob, r.z);
      this._q.setFromEuler(this._e.set(0, 0, -0.06 + 0.12 * Math.sin(r.phase + this.time * 9.5)));
      this._s.setScalar(r.s);
      this.mesh.setMatrixAt(n, this._m.compose(this._p, this._q, this._s));
      fx[n * 4] = a * (r.lead ? 1 : 0.8); fx[n * 4 + 1] = r.phase; fx[n * 4 + 3] = r.phase;
      this.list[n++] = r;
    }
    this.list.length = n;
    this.mesh.count = this.body ? n : 0;
    if (n) { this.mesh.instanceMatrix.needsUpdate = true; this.fx.needsUpdate = true; }
  }

  setLight() {}

  clear() {
    this.list.length = 0;
    this.mesh.count = 0;
  }
}

// ------------------------------------------------------------------ the Moth Queen's MOON SWARM

const MOTHS = 320;

/** A small moth: two wings on the body line, flat (x forward, wings out to +z and -z), uv.x out along the wing. */
function mothGeometry() {
  const pos = [], uv = [], side = [], idx = [];
  for (const s of [1, -1]) {
    const b = pos.length / 3;
    pos.push(-0.5, 0, 0, 0.5, 0, 0, 0.5, 0, s, -0.5, 0, s);
    uv.push(0, 0, 0, 1, 1, 1, 1, 0);
    side.push(s, s, s, s);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
  g.setIndex(idx);
  return g;
}

export class Swarm {
  constructor(kit) {
    this.kit = kit;
    this.killStyle = 'swarm';
    const geo = mothGeometry();
    this.fx = new THREE.InstancedBufferAttribute(new Float32Array(MOTHS * 2), 2).setUsage(THREE.DynamicDrawUsage); // alpha, flap phase
    geo.setAttribute('aFx', this.fx);
    this.uniforms = { uTime: { value: 0 }, uWing: { value: new THREE.Color(0xd8f0e0) }, uMark: { value: new THREE.Color(0xb07aff) } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute float aSide; attribute vec2 aFx;
        uniform float uTime;
        varying vec2 vUv; varying float vA;
        void main() {
          vec3 p = position;
          // wingbeats: each wing turns about the body line
          float th = 0.95 * sin(uTime * 30.0 + aFx.y);
          float w = abs(p.z);
          p.y = w * sin(th);
          p.z = aSide * w * cos(th);
          vUv = uv; vA = aFx.x;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uWing, uMark;
        varying vec2 vUv; varying float vA;
        void main() {
          // a moon moth's wing: a broad forewing, a hind wing trailing a long tail, a crescent mark
          vec2 q = vUv;
          float fore = length((q - vec2(0.62, 0.5)) / vec2(0.36, 0.45));
          float tail = length((q - vec2(0.2, 0.35)) / vec2(0.22, 0.2));
          float wing = 1.0 - smoothstep(0.82, 1.0, min(fore, tail));
          if (wing < 0.02) discard;
          float mark = 1.0 - smoothstep(0.08, 0.13, length(q - vec2(0.6, 0.52)));
          vec3 c = mix(uWing * 1.5, uMark * 2.0, mark) * (0.7 + 0.3 * q.y);
          float a = wing * vA;
          gl_FragColor = vec4(c * a, a);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true, fog: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, MOTHS);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    kit.scene.add(this.mesh);
    this.list = []; // { x0, y0, z0, s, v, amp, f, ph, age, lane, orbit (x, y), out, size }
    this.spawnAcc = 0;
    this.time = 0;
    this._c = new THREE.Color();
    this.origin = new THREE.Vector3();
    this.reach = 20;
    this.spark = [2.5, 2.3, 3.2];
    this._v = new THREE.Vector3();
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
  }

  setSkin(skin) {
    // her wings' colour (the look's swatch), lightened toward her glow, with her eyes' violet for the crescents
    this.uniforms.uWing.value.set(skin.swatch ?? skin.glow).lerp(this._c.set(skin.glow), 0.25).multiplyScalar(1.15);
    this.uniforms.uMark.value.set(skin.eye);
    this.spark = skin.spark || this.spark;
  }

  _moth(x, y, z, orbit) {
    if (this.list.length >= MOTHS) this.list.shift();
    this.list.push({
      x0: x, y0: y, z0: z, s: 0, v: 22 + rand() * 16, amp: 0.25 + rand() * 1.0, f: 4 + rand() * 6, ph: rand() * 6.3, age: 0,
      lane: (rand() - 0.5) * 2, ox: orbit ? orbit.x : 0, oy: orbit ? orbit.y : 0, orbit: !!orbit, out: 0, size: 0.34 + rand() * 0.24,
      x, y, z, hx: 1, hy: 0,
    });
  }

  start(g) {
    this.spawnAcc = 0;
  }

  update(dt, g) {
    this.origin.copy(g.mouth);
    this.reach = Math.max(g.front, g.origin.x + 4) + 2;
    this.far = g.origin.x + 22 + 30 * (g.view ?? 1);
    this.view = g.view ?? 1;
    // the swarm pours out of her wings
    this.spawnAcc += dt * 150 * (0.3 + 0.7 * g.amt);
    while (this.spawnAcc > 1) {
      this.spawnAcc--;
      const p = g.dragon?.wingDust ? g.dragon.wingDust(this._v) : this._v.copy(g.mouth);
      this._moth(p.x, p.y, p.z, null);
    }
  }

  hit(o) {
    // the swarm settles on it and it is gone in a glitter
    for (let i = 0; i < 16; i++) this._moth(o.x + (rand() - 0.5) * 2, o.y + 0.5 + rand() * 1.5, (rand() - 0.5) * 2, { x: o.x, y: o.y + 1 });
    const { sparks } = this.kit, [r, gg, b] = this.spark;
    for (let i = 0; i < 22; i++) sparks.emit(o.x + (rand() - 0.5) * o.width, o.y + rand() * 1.8, (rand() - 0.5) * 0.8, (rand() - 0.5) * 3, 1 + rand() * 3, (rand() - 0.5) * 3, 0.5 + rand() * 0.5, 0.18, 0.03, r, gg, b, 1, 1.2, -1, 0.7);
  }

  hitBoss(x, y) {
    for (let i = 0; i < 12; i++) this._moth(x + (rand() - 0.5) * 2, y + (rand() - 0.5), (rand() - 0.5) * 2, { x, y });
  }

  tick(dt, speed) {
    this.time += dt;
    this.uniforms.uTime.value = this.time;
    const T = this.time, fx = this.fx.array, o = this.origin, end = Math.min(this.far ?? 30, this.reach);
    let n = 0;
    for (const m of this.list) {
      m.age += dt;
      let x, y, z;
      if (m.orbit) {
        // circling what it settled on, then away up and on
        const a = m.ph + m.age * 9;
        x = m.ox + Math.cos(a) * (0.9 + 0.3 * Math.sin(m.age * 7)) + Math.max(0, m.age - 0.35) * 12 - speed * m.age * 0.5;
        y = m.oy + Math.sin(a * 0.7) * 0.6 + Math.max(0, m.age - 0.35) * 6;
        z = Math.sin(a) * 0.9;
        if (m.age > 0.9) m.out += dt;
      } else {
        // along a ribbon that weaves out ahead of her: from the wing it was born on, into its lane
        m.s += m.v * dt;
        const k = Math.min(1, m.age / 0.18), w = T * 2.2 + m.s * 0.3;
        const cy = o.y + 0.5 + 0.7 * Math.sin(w), cz = o.z + 0.9 * Math.cos(w * 0.8) * (0.3 + this.view);
        x = m.x0 + m.s;
        y = m.y0 + (cy + m.amp * Math.sin(m.f * T + m.ph) - m.y0) * k;
        z = m.z0 + (cz + m.lane * (0.4 + 1.2 * this.view) + m.amp * Math.cos(m.f * 0.8 * T + m.ph) - m.z0) * k;
        if (x > end) m.out += dt;
      }
      const a = Math.min(1, m.age / 0.1) * Math.max(0, 1 - m.out / 0.25);
      if (a <= 0) continue;
      // face where it is going
      const hx = x - m.x, hy = y - m.y;
      if (hx * hx + hy * hy > 1e-6) { m.hx = hx; m.hy = hy; }
      m.x = x; m.y = y; m.z = z;
      this._p.set(x, y, z);
      this._q.setFromEuler(this._e.set(0, 0, Math.atan2(m.hy, Math.max(0.01, Math.abs(m.hx))) * 0.6));
      this._s.setScalar(m.size);
      this.mesh.setMatrixAt(n, this._m.compose(this._p, this._q, this._s));
      fx[n * 2] = a; fx[n * 2 + 1] = m.ph;
      this.list[n++] = m;
    }
    this.list.length = n;
    this.mesh.count = n;
    if (n) { this.mesh.instanceMatrix.needsUpdate = true; this.fx.needsUpdate = true; }
  }

  setLight() {}

  clear() {
    this.list.length = 0;
    this.mesh.count = 0;
  }
}

// ------------------------------------------------------------------ the Storm Wing's THUNDERSTRIKE

const BOLTS = 12, PTS = 26; // a bolt: 18 points down from the cloud, a branch of 8
const QUADS = 4; // per segment: a white core and a coloured halo, each as two crossed ribbons (so 2D and 3D both see them)

export class Storm {
  constructor(kit) {
    this.kit = kit;
    this.killStyle = 'zap';
    const verts = BOLTS * PTS * QUADS * 4;
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(verts * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(verts * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.pos);
    geo.setAttribute('aCol', this.col);
    const idx = new Uint16Array(BOLTS * PTS * QUADS * 6);
    for (let q = 0, i = 0; q < BOLTS * PTS * QUADS; q++) { const b = q * 4; idx.set([b, b + 1, b + 2, b, b + 2, b + 3], i); i += 6; }
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec4 aCol;
        varying vec4 vCol;
        void main() { vCol = aCol; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec4 vCol;
        void main() { gl_FragColor = vec4(vCol.rgb * vCol.a, vCol.a); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    kit.scene.add(this.mesh);
    this.bolts = Array.from({ length: BOLTS }, () => ({ on: false, age: 0, life: 0, x: 0, z: 0, top: 0, bottom: 0, flick: 0, pts: new Float32Array(PTS * 3), n: 0, branchAt: 0 }));
    this.strikeT = 0;
    this.glow = new THREE.Color(0x7fe8ff);
    this.spark = [1.6, 2.6, 3.4];
    this.lightK = 0;
    this.lightX = 0;
  }

  setSkin(skin) {
    this.glow.set(skin.glow);
    this.spark = skin.spark || this.spark;
  }

  /** A bolt from the clouds to (x, bottom). */
  strike(x, bottom, z = 0) {
    const b = this.bolts.find((q) => !q.on) || this.bolts.reduce((a, q) => (q.age > a.age ? q : a));
    Object.assign(b, { on: true, age: 0, life: 0.2 + rand() * 0.12, x, z, top: 13 + rand() * 3, bottom, flick: 0 });
    this._shape(b);
    const { sparks, blasts } = this.kit, [r, g, bb] = this.spark;
    for (let i = 0; i < 16; i++) sparks.emit(x, bottom + 0.1, z, (rand() - 0.5) * 10, 1 + rand() * 7, (rand() - 0.5) * 8, 0.25 + rand() * 0.3, 0.3, 0.04, r, g, bb, 1, 1.6, 10, 0.7);
    if (bottom < 0.4) blasts.mark(x, z, 1.1 + rand() * 0.5, this.glow);
    this.lightK = 1;
    this.lightX = x;
    this.kit.flash?.(0.18);
  }

  /** A jagged path down, with one branch off it. */
  _shape(b) {
    const p = b.pts, main = PTS - 8;
    for (let i = 0; i < main; i++) {
      const t = i / (main - 1), j = (1 - Math.abs(2 * t - 1)) * 0.25 + 0.12;
      p[i * 3] = b.x + (rand() - 0.5) * 2 * j * 2.2 + (1 - t) * 0.6;
      p[i * 3 + 1] = b.top + (b.bottom - b.top) * t;
      p[i * 3 + 2] = b.z + (rand() - 0.5) * 2 * j;
    }
    p[(main - 1) * 3] = b.x; p[(main - 1) * 3 + 2] = b.z; // it lands exactly where it was sent
    b.branchAt = 3 + ((rand() * (main - 8)) | 0);
    const dir = rand() < 0.5 ? -1 : 1;
    for (let i = 0; i < 8; i++) {
      const s = b.branchAt * 3;
      p[(main + i) * 3] = p[s] + dir * (i + 1) * (0.25 + rand() * 0.15);
      p[(main + i) * 3 + 1] = p[s + 1] - (i + 1) * (0.45 + rand() * 0.2);
      p[(main + i) * 3 + 2] = p[s + 2] + (rand() - 0.5) * 0.3;
    }
    b.n = main;
  }

  start(g) {
    this.strikeT = 0.04;
    // the storm gathers: dark cloud over the track ahead
    const { dust } = this.kit;
    for (let i = 0; i < 26; i++) {
      dust.emit(g.origin.x + 3 + rand() * (14 + 16 * (g.view ?? 1)), 9 + rand() * 3, (rand() - 0.5) * 6, (rand() - 0.5) * 2, (rand() - 0.5) * 0.4, (rand() - 0.5) * 1,
        1.4 + rand() * 0.6, 0.4, 6 + rand() * 4, 0.16, 0.17, 0.22, 0.55, 0.6, 0, 0.3);
    }
  }

  update(dt, g) {
    // bolts all along the reach of the attack (in 2D, where the screen shows them)
    this.strikeT -= dt;
    while (this.strikeT <= 0 && g.amt > 0.2) {
      this.strikeT += 0.06 + rand() * 0.05;
      const near = g.origin.x + 3, far = Math.max(near + 1, Math.min(g.front, g.origin.x + 19 + 30 * (g.view ?? 1)));
      this.strike(near + rand() * (far - near), 0, (rand() - 0.5) * 3 * (g.view ?? 1));
    }
  }

  hit(o) {
    this.strike(o.x, o.y > 0.5 ? o.y + 0.4 : 0, o.group?.position.z ?? 0);
  }

  hitBoss(x, y) {
    this.strike(x, y);
  }

  tick(dt) {
    const P = this.pos.array, C = this.col.array, glow = this.glow;
    let q = 0;
    for (const b of this.bolts) {
      if (!b.on) continue;
      b.age += dt;
      if (b.age >= b.life) { b.on = false; continue; }
      // it flickers: a new path every few frames, its brightness stuttering
      b.flick -= dt;
      if (b.flick <= 0) { b.flick = 0.035; this._shape(b); }
      const fade = (1 - b.age / b.life) * (0.6 + 0.4 * Math.sin(b.age * 90));
      const seg = (i0, i1, w, k) => {
        const p = b.pts;
        const ax = p[i0 * 3], ay = p[i0 * 3 + 1], az = p[i0 * 3 + 2], bx = p[i1 * 3], by = p[i1 * 3 + 1], bz = p[i1 * 3 + 2];
        for (let pl = 0; pl < 2; pl++) {
          const dx = pl ? 0 : w, dz = pl ? w : 0; // ribbons in the xy plane (2D sees it) and the zy plane (3D sees it)
          const v = q * 4;
          P.set([ax - dx, ay, az - dz, ax + dx, ay, az + dz, bx + dx, by, bz + dz, bx - dx, by, bz - dz], v * 3);
          for (let c = 0; c < 4; c++) {
            const o = (v + c) * 4;
            if (k > 1) { C[o] = 3; C[o + 1] = 3; C[o + 2] = 3.4; } else { C[o] = glow.r * 2.2; C[o + 1] = glow.g * 2.2; C[o + 2] = glow.b * 2.2; }
            C[o + 3] = fade * (k > 1 ? 1 : 0.6);
          }
          q++;
        }
      };
      for (let i = 0; i + 1 < b.n; i++) { seg(i, i + 1, 0.34, 0); seg(i, i + 1, 0.075, 2); }
      seg(b.branchAt, b.n, 0.18, 0); seg(b.branchAt, b.n, 0.045, 2);
      for (let i = b.n; i + 1 < PTS; i++) { seg(i, i + 1, 0.18, 0); seg(i, i + 1, 0.045, 2); }
    }
    this.mesh.geometry.setDrawRange(0, q * 6);
    if (q) { this.pos.needsUpdate = true; this.col.needsUpdate = true; }
    // the flash lights the ground where it struck (the breath's own light, otherwise idle)
    const was = this.lightK;
    this.lightK = Math.max(0, this.lightK - dt * 9);
    const L = this.kit.light;
    if (L && was > 0) { L.position.set(this.lightX, 3, 1.5); L.color.copy(glow); L.intensity = 60 * this.lightK; }
  }

  setLight() {}

  clear() {
    for (const b of this.bolts) b.on = false;
    this.mesh.geometry.setDrawRange(0, 0);
  }
}
