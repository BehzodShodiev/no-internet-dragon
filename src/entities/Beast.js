// Four-legged monsters with bodies of their own (the owner, 2026-12-11: Ramhead, the Dune Golem and Geode all looked
// like the Kaiju, because they were variants of its upright lizard body). A Beast is a rig of rigid parts: a torso
// that bobs and pitches, a neck and head (with a jaw), and four two-part legs placed by IK on the ground.
//
// Fair play: the hitboxes are not this body's. Every Beast carries a hidden Kaiju rig (Dragon.js) that it drives with
// the same state, and getHitboxes() returns that rig's boxes, so jump, duck and smash heights are the Kaiju's to the
// hundredth (tools/hitcheck.mjs, tools/hdparity.mjs). The body is built to fill the same space: head forward at the
// Kaiju's head height, a deep chest, and in the duck pose a crouch with the head down, under the Kaiju's duck top.
//
// Coordinates: the visible body is built in world units (the game scales the root group by DRAGON_SCALE, and the
// body undoes that), facing +x, feet at y = 0.
import * as THREE from 'three';
import { Dragon, DRAGON_SCALE } from './Dragon.js';
import { blob, sweep, mergeLoose, setVertexColor } from '../gfx/geometry.js';
import { createNoise } from '../gfx/noise.js';

const TAU = Math.PI * 2;
const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
const RAGE = new THREE.Color(0xff4a0c);

/** Paints a geometry: base colour, darker underneath, a little noise. */
function paint(g, base, under, noise, k = 0.12) {
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  const a = new THREE.Color(base), b = new THREE.Color(under), c = new THREE.Color();
  g.computeBoundingBox();
  const y0 = g.boundingBox.min.y, y1 = g.boundingBox.max.y;
  for (let i = 0; i < p.count; i++) {
    const t = (p.getY(i) - y0) / Math.max(1e-3, y1 - y0);
    c.copy(b).lerp(a, THREE.MathUtils.smoothstep(t, 0.1, 0.75));
    if (noise) c.multiplyScalar(1 - k + 2 * k * (0.5 + 0.5 * noise.noise3(p.getX(i) * 3, p.getY(i) * 3, p.getZ(i) * 3)));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** A lumpy ellipsoid: radii (rx, ry, rz), bumps of amp at frequency f. */
function lump(noise, seed, rx, ry, rz, amp = 0.08, f = 2.2, detail = 3) {
  return blob(1, detail, (v) => {
    v.multiplyScalar(1 + amp * noise.noise3(v.x * f + seed, v.y * f, v.z * f));
    v.x *= rx; v.y *= ry; v.z *= rz;
  });
}

/** Per-variant build: body proportions and parts. Units are world units. */
const BUILDS = {
  // Ramhead: a stocky, ram-like charger. A barrel body under a shaggy mane, a dome of bone for a skull, two great
  // ridged horns curling back and round past the cheeks, hooves, and a row of bone knobs down the spine that glow
  // with its roar.
  ramhead: {
    torso: [0.42, 1.38], hips: [-0.34, -0.22, 0.33], shoulders: [0.86, -0.2, 0.35], upper: 0.6, lower: 0.62,
    neck: [1.12, 0.3], head: 0.42, stride: 1.0, crouch: 0.42,
    hide: 0x625a50, under: 0x34302b, mane: 0x857b6f, bone: 0xd2c19c, hoof: 0x221d19,
    build(b, noise) {
      const { hide, under, mane, bone, hoof } = b;
      // torso: one swept body, deep in the chest with a hump over the shoulders, tapering to the rump
      b.addTorso(paint(sweptBody(RAM_BODY), hide, under, noise, 0.08), 0, 0);
      // haunches and shoulders: muscle where the legs join, so the legs grow out of the body
      for (const z of [1, -1]) {
        b.addTorso(paint(lump(noise, 11, 0.4, 0.44, 0.2, 0.05), hide, under, noise), -0.34, -0.05, z * 0.32);
        b.addTorso(paint(lump(noise, 12, 0.34, 0.4, 0.2, 0.05), hide, under, noise), 0.86, -0.02, z * 0.34);
      }
      // a shaggy ruff over the shoulders and down the chest
      b.addTorso(paint(lump(noise, 3, 0.55, 0.46, 0.6, 0.18, 6), mane, hide, noise, 0.22), 0.95, 0.1);
      b.addTorso(paint(lump(noise, 13, 0.26, 0.3, 0.38, 0.2, 6), mane, hide, noise, 0.22), 1.3, -0.05);
      b.addTorso(paint(new THREE.ConeGeometry(0.1, 0.34, 8).rotateZ(2.3), mane, hide), -1.08, 0.1); // tail tuft
      // bone knobs down the spine: they glow
      for (let i = 0; i < 7; i++) {
        const x = -0.75 + i * 0.27, h = 0.13 + 0.05 * Math.sin(i * 1.7) + (i > 3 ? 0.04 : 0);
        b.addPlate(new THREE.ConeGeometry(0.075, h + 0.06, 6).translate(0, (h + 0.06) / 2, 0), x, RAM_BODY.top(x) - 0.06);
      }
      // neck: short, thick and shaggy
      b.addNeck(paint(lump(noise, 4, 0.36, 0.32, 0.32, 0.14, 5), mane, hide, noise, 0.2), 0.14, 0.0);
      // head: a wedge of a skull with a Roman nose, a dome of bone on top, a heavy brow, and the horns
      b.addHead(paint(skull(noise), hide, under, noise, 0.06), 0, 0);
      b.addHead(paint(lump(noise, 5, 0.24, 0.16, 0.24, 0.05), bone, hide, noise, 0.06), -0.02, 0.15);
      b.addHead(setVertexColor(new THREE.CapsuleGeometry(0.055, 0.32, 4, 8).rotateX(Math.PI / 2), 0xb6a682), 0.16, 0.13);
      for (const z of [0.07, -0.07]) b.addHead(setVertexColor(new THREE.SphereGeometry(0.04, 8, 6).scale(1, 0.7, 1), 0x15110e), 0.43, -0.01, z);
      for (const s of [1, -1]) b.addHead(hornCurl(s, bone), 0, 0);
      b.addJaw(paint(lump(noise, 7, 0.19, 0.065, 0.14, 0.03), hide, under), 0.14, -0.01);
      b.addEyes([[0.19, 0.08, 0.16], [0.19, 0.08, -0.16]], 0.042);
      b.mouth.set(0.46, -0.1, 0);
      // legs: muscled upper legs, slim shins with a knob at the fetlock, cloven hooves
      const upper = paint(limb(b.upper, 0.2, 0.13, 0.03), hide, under, noise);
      const hooves = [0.05, -0.05].map((z) => setVertexColor(new THREE.CylinderGeometry(0.07, 0.09, 0.14, 8, 1, false, 0, Math.PI).rotateY(z > 0 ? 0 : Math.PI).translate(0.02, -b.lower + 0.03, z), hoof));
      const lower = mergeLoose([paint(limb(b.lower - 0.08, 0.115, 0.085, 0.02), hide, under, noise),
        paint(new THREE.SphereGeometry(0.1, 10, 8).translate(0, -b.lower + 0.12, 0), hide, under), ...hooves]);
      b.legGeo = { upper, lower };
    },
  },
  // The Dune Golem: a hulking giant of packed sandstone that walks on its fists like a great ape. Massive arms,
  // shoulders riding high, a small head sunk between them, short legs. Slabs of sandstone plate its back, and
  // amber light glows in the seams between its boulders.
  dunegolem: {
    torso: [0.85, 1.36], tilt: 0.32, hips: [-0.42, -0.22, 0.34], shoulders: [0.62, 0.12, 0.6], upper: 0.6, lower: 0.56,
    armUpper: 0.74, armLower: 0.72, armBend: -1, neck: [0.82, 0.38], head: 0.3, stride: 0.85, crouch: 0.62,
    hide: 0xb89462, under: 0x6e5434, mane: 0xa07c4c, bone: 0xc8a674, hoof: 0x5a4430,
    build(b, noise) {
      const { hide, under, mane } = b;
      const rock = (seed, rx, ry, rz) => paint(lump(noise, seed, rx, ry, rz, 0.22, 1.6, 1), hide, under, noise, 0.14);
      b.addTorso(rock(21, 0.72, 0.5, 0.66), 0.42, 0.22); // chest and shoulders
      b.addTorso(rock(22, 0.5, 0.42, 0.5), -0.3, -0.08); // belly and hips
      b.addTorso(rock(23, 0.36, 0.34, 0.34), 0.7, 0.3, 0.4); // shoulder boulders
      b.addTorso(rock(24, 0.36, 0.34, 0.34), 0.7, 0.3, -0.4);
      // sandstone slabs over the back, and the glowing seams between the boulders
      for (let i = 0; i < 5; i++) {
        const x = -0.45 + i * 0.25, w = 0.34 - i * 0.015;
        b.addTorso(paint(new THREE.BoxGeometry(0.34, 0.12, w * 2).rotateZ(-0.2 + i * 0.06).rotateX(0.12 * Math.sin(i * 2.1)), mane, under, noise, 0.1), x, 0.28 + 0.08 * i);
      }
      // amber light in the joints between the boulders: glowing stones half sunk in them
      for (const [x, y, z, r] of [[0.08, 0.1, 0.44, 0.1], [0.08, 0.1, -0.44, 0.1], [0.6, -0.1, 0.5, 0.09], [0.6, -0.1, -0.5, 0.09], [-0.1, 0.38, 0.22, 0.08], [-0.1, 0.38, -0.22, 0.08], [0.78, 0.52, 0, 0.09]]) {
        b.addPlate(new THREE.IcosahedronGeometry(r, 0), x, y, z);
      }
      b.addNeck(rock(25, 0.24, 0.22, 0.26), 0.06, -0.02);
      // head: a block of a brow over deep-set eyes, a heavy jaw
      b.addHead(paint(lump(noise, 26, 0.24, 0.2, 0.22, 0.12, 2.2, 2), hide, under, noise), 0.04, 0.02);
      b.addHead(paint(lump(noise, 33, 0.12, 0.07, 0.2, 0.1, 2, 2), mane, under, noise), 0.16, 0.1);
      b.addJaw(paint(lump(noise, 27, 0.18, 0.08, 0.18, 0.1, 2, 2), hide, under), 0.1, 0.0);
      b.addEyes([[0.22, 0.04, 0.09], [0.22, 0.04, -0.09]], 0.035);
      b.mouth.set(0.3, -0.12, 0);
      // arms: boulder upper arms and forearms, knuckles of stone; legs short and thick on flat stone feet
      b.armGeo = {
        upper: mergeLoose([rock(28, 0.2, b.armUpper * 0.5, 0.2).translate(0, -b.armUpper * 0.48, 0)]),
        lower: mergeLoose([rock(29, 0.16, b.armLower * 0.5, 0.16).translate(0, -b.armLower * 0.45, 0), rock(30, 0.2, 0.15, 0.22).translate(0.04, -b.armLower + 0.1, 0)]),
      };
      b.legGeo = {
        upper: mergeLoose([rock(31, 0.2, b.upper * 0.52, 0.2).translate(0, -b.upper * 0.48, 0)]),
        lower: mergeLoose([rock(32, 0.15, b.lower * 0.5, 0.15).translate(0, -b.lower * 0.48, 0), rock(34, 0.22, 0.1, 0.17).translate(0.07, -b.lower + 0.08, 0)]),
      };
    },
  },
  // Geode: a low, armadillo-like beast under a dome of grey rock, split open along its spine with violet crystals
  // glowing inside the split. Stubby legs, a small pointed head with a crystal horn, a rock-club tail. Ducking, it
  // hunkers down under its shell.
  geode: {
    torso: [0.42, 1.3], hips: [-0.36, -0.3, 0.4], shoulders: [0.78, -0.28, 0.4], upper: 0.5, lower: 0.5,
    neck: [1.12, 0.26], head: 0.5, stride: 0.8, crouch: 0.6,
    hide: 0x77767a, under: 0x3c3a3e, mane: 0x8d8b90, bone: 0xb8b0c8, hoof: 0x2a2830,
    build(b, noise) {
      const { hide, under } = b;
      // the shell: a domed, faceted rock with banded plates, and two lips along the split
      const shell = blob(1, 3, (v) => {
        const top = Math.max(0, v.y);
        v.multiplyScalar(1 + 0.05 * noise.noise3(v.x * 2.5, v.y * 2.5, v.z * 2.5) - 0.04 * Math.abs(Math.sin(v.x * 9)));
        const skirt = 1 + 0.2 * Math.max(0, -v.y);
        v.x *= 1.25 * skirt; v.z *= 0.74 * skirt; v.y = v.y > 0 ? v.y * 0.66 : v.y * 0.9;
        v.y -= 0.12 * Math.exp(-(v.z * v.z) / 0.012) * top; // the split along the spine
      });
      b.addTorso(paint(shell, hide, under, noise, 0.16), 0, 0.05);
      for (const z of [0.13, -0.13]) b.addTorso(paint(sweep({ points: [V(-0.9, 0.44, z), V(-0.3, 0.64, z * 1.1), V(0.4, 0.66, z * 1.1), V(0.85, 0.5, z)], segments: 20, radial: 8,
        section: (t, a, out) => { const r = 0.06 * (0.6 + 0.4 * Math.sin(Math.PI * t)); out.x = Math.sin(a) * r; out.y = Math.cos(a) * r * 1.4; } }), 0x9a989e, 0x5a585e), 0, 0);
      // crystals in the split: clusters of glowing points
      for (let i = 0; i < 11; i++) {
        const x = -0.85 + i * 0.17, h = 0.18 + 0.14 * Math.abs(Math.sin(i * 2.3)) + 0.1 * Math.sin((i / 10) * Math.PI);
        const top = 0.28 + 0.36 * Math.sqrt(Math.max(0, 1 - (x / 1.25) ** 2));
        for (const [dz, k, tilt] of [[0, 1, 0], [0.06, 0.65, 0.35], [-0.06, 0.6, -0.35]]) {
          b.addPlate(new THREE.ConeGeometry(0.05 * k + 0.02, h * k, 5).translate(0, (h * k) / 2, 0).rotateX(tilt), x + 0.04 * k, top - 0.04, dz);
        }
      }
      // tail: a short club of rock
      b.addTorso(paint(lump(noise, 41, 0.3, 0.12, 0.12, 0.1), hide, under, noise), -1.3, -0.1);
      b.addTorso(paint(lump(noise, 42, 0.16, 0.15, 0.15, 0.2, 2, 2), hide, under, noise), -1.58, -0.14);
      // head: small and pointed, a crystal horn on the snout
      b.addNeck(paint(sweep({ points: [V(-0.15, -0.2), V(0.15, -0.02), V(0.42, 0.08)], segments: 8, radial: 10,
        section: (t, a, out) => { const r = 0.2 - 0.07 * t; out.x = Math.sin(a) * r; out.y = Math.cos(a) * r; } }), under, hide, noise), 0, 0);
      b.addHead(paint(lump(noise, 44, 0.3, 0.17, 0.18, 0.05).translate(0.06, 0, 0), hide, under, noise), 0, 0.02);
      b.addPlate(new THREE.ConeGeometry(0.06, 0.3, 5).rotateZ(-0.35).translate(0, 0.15, 0), 0.16, 0.12);
      b.addPlate(new THREE.ConeGeometry(0.04, 0.18, 5).rotateZ(-0.7).translate(0, 0.09, 0), 0.3, 0.06);
      b.addJaw(paint(lump(noise, 45, 0.2, 0.05, 0.11, 0.03), under, hide), 0.12, 0.0);
      b.addEyes([[0.16, 0.06, 0.12], [0.16, 0.06, -0.12]], 0.035);
      b.mouth.set(0.38, -0.08, 0);
      // stubby legs with blunt claws
      const leg = (len, r0, r1) => paint(limb(len, r0, r1, 0.02), hide, under, noise);
      b.legGeo = {
        upper: leg(b.upper, 0.22, 0.16),
        lower: mergeLoose([leg(b.lower - 0.06, 0.16, 0.14), ...[-0.07, 0, 0.07].map((z) => setVertexColor(new THREE.ConeGeometry(0.035, 0.14, 5).rotateZ(-1.3).translate(0.1, -b.lower + 0.04, z), 0x2a2830))]),
      };
    },
  },
};

const key = (arr, t) => { const f = THREE.MathUtils.clamp(t, 0, 1) * (arr.length - 1), i = Math.min(arr.length - 2, Math.floor(f)), k = f - i; return arr[i] + (arr[i + 1] - arr[i]) * (k * k * (3 - 2 * k)); };

/** A swept body: spine points along +x, radii keyed along it, a hump. top(x) is its top line (for parts that sit on it). */
function body(points, ry, rz, hump, humpAt) {
  const x0 = points[0].x, x1 = points[points.length - 1].x;
  const ys = points.map((p) => p.y);
  return {
    points, ry, rz, hump, humpAt,
    top(x) { const t = (x - x0) / (x1 - x0); return key(ys, t) + key(ry, t) + hump * Math.exp(-((t - humpAt) ** 2) / 0.02); },
  };
}
const RAM_BODY = body([V(-0.95, 0.06), V(-0.5, 0.02), V(0.1, 0.0), V(0.7, 0.06), V(1.2, 0.1), V(1.5, 0.08)],
  [0.16, 0.4, 0.45, 0.56, 0.5, 0.18], [0.16, 0.44, 0.5, 0.58, 0.5, 0.2], 0.12, 0.7);

/** The swept body's mesh (ry up, rz across, a hump on top, a slightly flat belly). */
function sweptBody({ points, ry, rz, hump, humpAt }) {
  return sweep({
    points, segments: 40, radial: 22, capStart: true, capEnd: true,
    section: (t, a, out) => {
      const top = Math.cos(a);
      const y = key(ry, t) * (top > 0 ? 1 : 0.92);
      out.x = Math.sin(a) * key(rz, t);
      out.y = top * y + (top > 0 ? hump * Math.exp(-((t - humpAt) ** 2) / 0.02) * top * top : 0);
    },
  });
}

/** A tapered limb hanging from its joint (0 at the top, -len at the bottom), with a muscle swell near the top. */
function limb(len, r0, r1, swell) {
  const pts = [new THREE.Vector2(0.001, 0.02)];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    pts.push(new THREE.Vector2(r0 + (r1 - r0) * t + swell * Math.sin(Math.PI * Math.min(1, t * 1.6)), -len * t));
  }
  pts.push(new THREE.Vector2(0.001, -len - 0.02));
  return new THREE.LatheGeometry(pts.reverse(), 12);
}

/** The ram's skull: a wedge, narrow at the nose, a convex (Roman) profile on top, flat underneath. */
function skull(noise) {
  return blob(1, 3, (v) => {
    const x = 0.07 + v.x * 0.37; // -0.3 .. 0.44
    const k = THREE.MathUtils.clamp((x + 0.2) / 0.64, 0, 1);
    v.z *= 0.27 * (1 - 0.3 * k);
    v.y = v.y > 0 ? v.y * (0.25 - 0.07 * k) + 0.04 * Math.sin(Math.PI * k) : v.y * (0.19 - 0.05 * k);
    v.x = x;
    v.multiplyScalar(1 + 0.03 * noise.noise3(v.x * 6, v.y * 6, v.z * 6));
  });
}

/** A ram's horn: thick and ridged at the root, curling back, down and forward, flaring out from the skull. */
function hornCurl(s, color) {
  const pts = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14, a = Math.PI * 0.42 + t * Math.PI * 1.6, r = 0.36 * (1 - 0.5 * t);
    pts.push(V(-0.08 + r * Math.cos(a), 0.06 + r * Math.sin(a), s * (0.17 + 0.3 * t)));
  }
  const dark = new THREE.Color(0x7a6a52), pale = new THREE.Color(color);
  return sweep({
    points: pts, segments: 40, radial: 10,
    section: (t, a, out) => { const r = 0.15 * (1 - 0.75 * t) * (1 + 0.08 * Math.max(0, Math.sin(t * 70))); out.x = Math.sin(a) * r; out.y = Math.cos(a) * r; },
    color: (t, a, out) => out.copy(dark).lerp(pale, 0.45 + 0.55 * Math.max(0, Math.sin(t * 70))),
    capEnd: true,
  });
}

export class Beast {
  /** tex: the scale textures (for the hidden Kaiju rig and the hide's grain); variant: a BUILDS key. */
  constructor(tex, variant = 'ramhead', detail = 'std') {
    this.variant = variant;
    this.detail = detail;
    const b = (this.b = { ...BUILDS[variant] });
    this.group = new THREE.Group();
    this.group.name = variant;
    this.group.scale.setScalar(DRAGON_SCALE);
    // the hidden Kaiju rig: its bones give the hitboxes (see the header)
    this.proxy = new Dragon(tex, 'kaiju', 'std');
    this.proxy.group.scale.setScalar(1);
    this.proxy.group.visible = false;
    this.group.add(this.proxy.group);
    this.body = new THREE.Group();
    this.body.scale.setScalar(1 / DRAGON_SCALE);
    this.group.add(this.body);
    this.time = 0;
    this.phase = 0;
    this.run = 0; this.air = 0; this.duck = 0; this.dead = 0; this.roar = 0; this.breath = 0; this.bite = 0;
    this.glowColor = new THREE.Color(0xffb347);
    this.eyeColor = new THREE.Color(0xffc21a);
    this.plateTint = new THREE.Color(1, 1, 1);
    this.hitX = 1;
    this.onFootstep = null;
    this.lastStance = [true, true];
    this._materials(tex);
    this._rig();
    b.build.call(null, this._builder(), createNoise(variant.length * 31 + 7));
    this._finish();
  }

  dispose() {
    this.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    for (const m of [this.hideMat, this.plateMat, this.eyeMat]) m.dispose();
    this.proxy.dispose?.();
  }

  _materials(tex) {
    this.hideMat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.92, metalness: 0, normalMap: tex?.normalMap || null, normalScale: new THREE.Vector2(0.35, 0.35),
    });
    this.plateMat = new THREE.MeshStandardMaterial({ color: 0xd8c8a4, emissive: this.glowColor.clone(), emissiveIntensity: 0.5, roughness: 0.55 });
    this.eyeMat = new THREE.MeshStandardMaterial({ color: 0x140a00, emissive: this.eyeColor.clone(), emissiveIntensity: 2.2, roughness: 0.2 });
  }

  _rig() {
    const b = this.b;
    this.torso = new THREE.Group();
    this.torso.position.set(b.torso[0], b.torso[1], 0);
    this.body.add(this.torso);
    this.neck = new THREE.Group();
    this.neck.position.set(b.neck[0], b.neck[1], 0);
    this.torso.add(this.neck);
    this.head = new THREE.Group();
    this.head.position.set(b.head, 0, 0);
    this.neck.add(this.head);
    this.jaw = new THREE.Group();
    this.jaw.position.set(0.1, -0.12, 0);
    this.head.add(this.jaw);
    this.mouth = new THREE.Object3D();
    this.head.add(this.mouth);
    this.legs = [];
    const mk = (x, y, z, front) => {
      const hip = new THREE.Group();
      hip.position.set(x, y, z);
      this.torso.add(hip);
      const knee = new THREE.Group();
      knee.position.set(0, -(front ? b.armUpper ?? b.upper : b.upper), 0);
      hip.add(knee);
      return { hip, knee, front, z, foot: new THREE.Object3D() };
    };
    // order: front left, front right, hind left, hind right; a gallop: the hind pair lands, then the front pair
    const [hx, hy, hz] = b.hips, [sx, sy, sz] = b.shoulders;
    this.legs.push({ ...mk(sx, sy, sz, true), off: 0.5 }, { ...mk(sx, sy, -sz, true), off: 0.6 }, { ...mk(hx, hy, hz, false), off: 0.0 }, { ...mk(hx, hy, -hz, false), off: 0.1 });
    for (const L of this.legs) {
      L.a = L.front ? b.armUpper ?? b.upper : b.upper;
      L.b = L.front ? b.armLower ?? b.lower : b.lower;
      L.knee.position.y = -L.a;
    }
  }

  /** The build functions add geometry to parts through this (merged per part and material at the end). */
  _builder() {
    const parts = (this._parts = { torso: [], plate: [], neck: [], head: [], jaw: [] });
    const b = this.b;
    return {
      ...b,
      mouth: this.mouth.position,
      addTorso: (g, x, y, z = 0) => parts.torso.push(g.translate(x, y, z)),
      addPlate: (g, x, y, z = 0) => parts.plate.push(g.translate(x, y, z)),
      addNeck: (g, x, y, z = 0) => parts.neck.push(g.translate(x, y, z)),
      addHead: (g, x, y, z = 0) => parts.head.push(g.translate(x, y, z)),
      addJaw: (g, x, y, z = 0) => parts.jaw.push(g.translate(x, y, z)),
      addEyes: (list, r) => { for (const [x, y, z] of list) { const e = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), this.eyeMat); e.position.set(x, y, z); this.head.add(e); } },
      set legGeo(v) { parts.legGeo = v; },
      set armGeo(v) { parts.armGeo = v; },
      upper: b.upper, lower: b.lower,
    };
  }

  _finish() {
    const p = this._parts;
    const mesh = (list, mat, parent) => {
      if (!list.length) return null;
      const m = new THREE.Mesh(mergeLoose(list), mat);
      m.castShadow = true; m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    mesh(p.torso, this.hideMat, this.torso);
    mesh(p.plate, this.plateMat, this.torso);
    mesh(p.neck, this.hideMat, this.neck);
    mesh(p.head, this.hideMat, this.head);
    mesh(p.jaw, this.hideMat, this.jaw);
    for (const L of this.legs) {
      const g = L.front && p.armGeo ? p.armGeo : p.legGeo;
      const u = new THREE.Mesh(g.upper, this.hideMat), l = new THREE.Mesh(g.lower, this.hideMat);
      u.castShadow = l.castShadow = true;
      L.hip.add(u);
      L.knee.add(l);
    }
    delete this._parts;
  }

  setGlow(base, waveAmp) {
    this.plateMat.emissiveIntensity = 0.25 + 0.9 * base + 0.25 * (waveAmp || 0);
  }

  setRage(k) {
    this.plateMat.emissive.copy(this.glowColor).lerp(RAGE, k);
    this.plateMat.color.copy(this.plateTint).multiplyScalar(0.85 * (1 - 0.7 * k));
    this.eyeMat.emissive.copy(this.eyeColor).lerp(RAGE, k);
  }

  setSkin(skin) {
    this.skin = skin;
    this.hideMat.color.setRGB(...skin.skin);
    this.hideMat.roughness = skin.rough ?? 0.92;
    this.hideMat.metalness = skin.metal ?? 0;
    this.plateTint.setRGB(...(skin.plate || [1, 1, 1])).multiply(new THREE.Color(0xd8c8a4));
    this.glowColor.set(skin.glow);
    this.eyeColor.set(skin.eye);
    this.hitX = skin.hitX;
    this.proxy.setSkin(skin); // the hitbox width follows the look's build, as on the Kaiju
    this.setRage(0);
  }

  /** st: as Dragon.update. */
  update(dt, st) {
    this.proxy.update(dt, st);
    this.time += dt;
    this.run = damp(this.run, st.running ? 1 : 0, 6, dt);
    this.air = damp(this.air, st.grounded ? 0 : 1, 14, dt);
    this.duck = damp(this.duck, st.ducking ? 1 : 0, 18, dt);
    this.dead = damp(this.dead, st.dead ? 1 : 0, 6, dt);
    this.roar = damp(this.roar, st.roar || 0, 8, dt);
    this.breath = damp(this.breath, st.breath || 0, 12, dt);
    this.bite = damp(this.bite, st.bite || 0, 30, dt);
    const b = this.b, speed = Math.max(0, st.speed);
    const freq = 1.8 + speed * 0.08;
    if (!st.dead) this.phase = (this.phase + dt * freq * this.run) % 1;
    const ph = this.phase, run = this.run * (1 - this.air), duck = this.duck;
    const breathe = Math.sin(this.time * 1.6);

    // torso: a gallop's rock and bob; down into a crouch for a duck; pitched by the climb or fall in the air
    const ty = b.torso[1] - b.crouch * duck + run * 0.07 * Math.cos(TAU * 2 * ph) + 0.015 * breathe * (1 - this.run) - 0.5 * this.dead;
    const pitch = (b.tilt || 0) * (1 - duck) + 0.07 * Math.sin(TAU * ph) * run + THREE.MathUtils.clamp((st.vy || 0) * 0.02, -0.25, 0.3) * this.air
      - 0.08 * duck + 0.06 * this.roar - 0.1 * this.bite;
    this.torso.position.set(b.torso[0] + 0.12 * this.bite, ty, 0);
    this.torso.rotation.set(1.35 * this.dead, 0, pitch);
    // neck and head: low for the duck and the charge, up for a roar or the breath; the head butts forward in a smash
    this.neck.rotation.z = -0.62 * duck + 0.4 * this.roar + 0.25 * this.breath - 0.5 * this.bite + 0.04 * Math.sin(TAU * 2 * ph) * run - 0.3 * this.dead;
    this.head.rotation.z = -this.neck.rotation.z * 0.45 - (b.tilt || 0) * (1 - duck) - 0.2 * this.bite + 0.12 * duck;
    this.head.position.x = b.head + 0.22 * this.bite;
    this.jaw.rotation.z = -(0.03 + 0.5 * this.roar + 0.45 * this.breath + 0.25 * this.dead);

    // legs: feet planted by IK; stance slides back with the ground, swing lifts forward
    this.body.updateMatrixWorld(true);
    const stanceF = 0.45, stride = THREE.MathUtils.clamp(0.25 + speed * 0.018, 0.25, 0.6) * b.stride * run;
    const c = Math.cos(pitch), s = Math.sin(pitch);
    for (let i = 0; i < 4; i++) {
      const L = this.legs[i];
      const p = (ph + L.off) % 1;
      let fx, fy;
      if (p < stanceF) { const u = p / stanceF; fx = stride - 2 * stride * u; fy = 0; }
      else { const u = (p - stanceF) / (1 - stanceF); const e = u * u * (3 - 2 * u); fx = -stride + 2 * stride * e; fy = Math.sin(Math.PI * u) * 0.35 * run; }
      // hip in body space
      const hx0 = L.hip.position.x, hy0 = L.hip.position.y;
      const hx = this.torso.position.x + hx0 * c - hy0 * s, hy = ty + hx0 * s + hy0 * c;
      // feet under the hip; in the air they tuck up (fore legs folded back, hind legs forward)
      let tx = hx + fx * (1 - this.air) + (L.front ? 0.12 : -0.05) * duck, tyy = fy * (1 - this.air);
      tx += ((L.front ? hx - 0.35 : hx + 0.3) - tx) * this.air;
      tyy += (hy - (L.a + L.b) * 0.62 - tyy) * this.air;
      this._ik(L, hx, hy, tx, tyy, pitch);
      const inStance = p < stanceF && this.air < 0.3 && this.run > 0.5;
      if (i === 0 || i === 3) {
        const leg = i === 0 ? 0 : 1;
        if (inStance && !this.lastStance[leg] && this.onFootstep) this.onFootstep(leg, tx / DRAGON_SCALE); // in the root group's units, as the Kaiju reports them
        this.lastStance[leg] = inStance;
      }
    }
    this.group.updateMatrixWorld(true);
  }

  /** Two-bone IK in the leg's plane: fore knees jut forward, hind hocks back (as on a ram). */
  _ik(L, hx, hy, tx, ty, pitch) {
    const a = L.a, b = L.b;
    let dx = tx - hx, dy = ty - hy;
    let d = Math.hypot(dx, dy);
    const max = a + b - 0.001;
    if (d > max) { dx *= max / d; dy *= max / d; d = max; }
    const base = Math.atan2(dx, -dy); // angle from straight down, + toward +x
    const k = Math.acos(THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
    const bend = (L.front ? 1 : -1) * (L.front ? this.b.armBend ?? 1 : 1);
    const th1 = base + bend * k;
    const kx = hx + a * Math.sin(th1), ky = hy - a * Math.cos(th1);
    const th2 = Math.atan2(hx + dx - kx, -(hy + dy - ky));
    L.hip.rotation.z = th1 - pitch;
    L.knee.rotation.z = th2 - th1;
  }

  getHitboxes(out) {
    return this.proxy.getHitboxes(out);
  }

  getMouthWorld(target) {
    return this.mouth.getWorldPosition(target);
  }

  getSideMouths() {
    return 0;
  }
}
