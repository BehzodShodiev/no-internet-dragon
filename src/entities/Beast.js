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
//
// Sculpted builds (`sculpt: true`: the Dune Golem and Geode) are modelled part by rigid part from shapes added,
// carved and repainted in order, and meshed as smooth surfaces (SculptArt.js): b.sculpt(part) is that part's Sculpt,
// in the part's own frame. (R2 built them in cubes; the owner liked the designs but not the cubes, so R3 smoothed them.)
import * as THREE from 'three';
import { Dragon, DRAGON_SCALE } from './Dragon.js';
import { blob, sweep, mergeLoose, mergeGeometries, setVertexColor } from '../gfx/geometry.js';
import { createNoise } from '../gfx/noise.js';
import { Sculpt, UNIT, box, ball, capsule, crystal, line, inter, thicken, skin, rough, move, mixHex } from './SculptArt.js';

/**
 * A fine grain of stone for sculpted hides (GLSL): two octaves of value noise in the part's own space, bumped into
 * the normal through screen-space derivatives (three's bump-map method), so the grain stays put on the body.
 */
const STONE_GRAIN = /* glsl */ `
  float sgHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float sgNoise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(sgHash(i), sgHash(i + vec3(1, 0, 0)), f.x), mix(sgHash(i + vec3(0, 1, 0)), sgHash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(sgHash(i + vec3(0, 0, 1)), sgHash(i + vec3(1, 0, 1)), f.x), mix(sgHash(i + vec3(0, 1, 1)), sgHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  vec3 stoneGrain(vec3 n, vec3 p, float faceDir) {
    float h = 0.006 * sgNoise(p * 24.0) + 0.0025 * sgNoise(p * 61.0);
    vec2 dH = vec2(dFdx(h), dFdy(h));
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
    vec3 r1 = cross(sy, n), r2 = cross(n, sx);
    float det = dot(sx, r1) * faceDir;
    vec3 g = sign(det) * (dH.x * r1 + dH.y * r2);
    return normalize(abs(det) * n - g);
  }
`;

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
    attackPose: 'rear',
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
  // The Dune Golem: an ancient desert guardian built from the same sandstone as the ruins, held together by amber
  // light. A gorilla's build in masonry: a stepped hump of stone over the shoulders, high above small hips, long
  // arms ending in huge block fists that it walks on, short bent legs, and a carved face mask sunk in a collar
  // between the shoulder blocks, with a jutting muzzle and a glowing eye slit under a heavy brow. Light shows
  // through the seams between its blocks, in veins across its chest and a glyph on each shoulder; a little
  // saguaro grows on its back.
  dunegolem: {
    sculpt: true, attackPose: 'slam', glowGain: 1.3, glowAlbedo: 0.35, // its light is embers: a dark base colour, so the glow carries it
    torso: [0.75, 1.6], tilt: 0.12, hips: [-0.75, -0.55, 0.36], shoulders: [0.7, 0.36, 0.74], upper: 0.55, lower: 0.52,
    armUpper: 1.05, armLower: 1.0, armBend: -1, legBend: -1, neck: [11 * UNIT, 2 * UNIT], head: 5 * UNIT, jaw: [UNIT, -2 * UNIT],
    stride: 0.85, crouch: 0.68,
    build(b, noise) {
      // a block of sandstone: crisp, a little chipped at the edges, strata by height (yOff: the part's height above the ground)
      const block = (S, yOff, cx, cy, cz, hx, hy, hz, r, seed, tone = 1) =>
        S.add(rough(box(cx, cy, cz, hx, hy, hz, r * 0.6), noise, 0.007, 6, seed), sandstone(noise, yOff, cy + hy, tone)); // crisp edges: narrow seams
      // a line of light cut into a face of a block (zf: the face's z): a shallow groove, glowing along it
      const vein = (S, x0, y0, x1, y1, zf) => {
        const s = Math.sign(zf), span = (inner, outer) => (s > 0 ? [zf - inner, zf + outer] : [zf - outer, zf + inner]);
        S.carve(line(x0, y0, x1, y1, 0.045, ...span(0.016, 0.12)));
        S.recolor(line(x0, y0, x1, y1, 0.026, ...span(0.07, 0.12)), lightPaint, 'glow');
      };
      // the light inside: mottled like embers (the glow follows the value), so it reads as light, not paint
      const ember = (x, y, z) => { const v = 0.42 + 0.58 * smooth01(-0.35, 0.65, noise.noise3(x * 5.5 + 7, y * 5.5, z * 5.5)); return [v, v, v]; };
      // ---- torso (origin 1.6 above the ground); a glowing core first, then blocks with seams of light between them
      const T = b.sculpt('torso'), ty = b.torso[1];
      T.add(ball(0.25, 0.1, 0, 0.78, 0.36, 0.4), ember, 'glow');
      T.add(ball(-0.72, -0.12, 0, 0.3, 0.2, 0.3), ember, 'glow');
      block(T, ty, -0.74, -0.14, 0, 0.25, 0.24, 0.38, 0.06, 1, 0.92); // pelvis
      block(T, ty, -0.2, 0.0, 0, 0.24, 0.3, 0.44, 0.06, 2, 0.96); // waist
      block(T, ty, 0.6, 0.3, 0, 0.5, 0.21, 0.62, 0.06, 3, 1.02); // the yoke across the shoulders
      block(T, ty, 0.42, 0.63, 0, 0.32, 0.1, 0.42, 0.04, 4, 1.08); // the hump on top
      block(T, ty, 0.78, -0.15, 0, 0.3, 0.19, 0.48, 0.06, 5, 0.94); // chest, under the yoke
      for (const s of [1, -1]) block(T, ty, 0.72, 0.42, s * 0.74, 0.27, 0.22, 0.16, 0.05, 6 + s, 0.9); // shoulder blocks
      T.carve(box(1.06, 0.34, 0, 0.13, 0.26, 0.22)); // the collar the head sits in
      // two slabs stepping up the back
      [[-0.74, 0.16, 0.3], [-0.2, 0.36, 0.34]].forEach(([x, y, w], i) => block(T, ty, x, y, 0, 0.2, 0.06, w, 0.02, 10 + i, 1.08));
      for (const s of [1, -1]) {
        // a chevron of light on each shoulder block (what the 2D view sees), veins across the chest
        vein(T, 0.58, 0.56, 0.72, 0.38, s * 0.9);
        vein(T, 0.72, 0.38, 0.86, 0.56, s * 0.9);
        vein(T, 0.6, 0.02, 0.72, -0.1, s * 0.48);
        vein(T, 0.72, -0.1, 0.68, -0.22, s * 0.48);
        vein(T, 0.68, -0.22, 0.86, -0.3, s * 0.48);
      }
      // the heart-stone: a diamond opening in the chest with the light behind it
      T.carve(move(box(0, 0, 0, 0.09, 0.09, 0.075), { x: 1.08, y: -0.14, rz: Math.PI / 4 }));
      T.add(ball(1.0, -0.14, 0, 0.08, 0.1, 0.08), ember, 'glow');
      // a saguaro on the back of the hump (the near side): a ribbed trunk with two arms, flowers on top, pebbles at its foot
      const gx = 0.15, gz = 0.23;
      const ribs = (x, y, z, d, h) => mixHex(0x3c6a2f, 0x5b8f45, 0.5 + 0.5 * Math.cos(Math.atan2(z - gz, x - gx) * 8) - 0.25 * (1 - smooth01(0.75, 1.0, y)) + 0.08 * h);
      const armPaint = (x, y, z, d, h) => mixHex(0x426f33, 0x5b8f45, 0.45 + 0.3 * h);
      T.add(capsule(gx, 0.7, gz, gx, 1.17, gz, 0.068, 0.058), ribs);
      T.add(capsule(gx - 0.03, 0.93, gz, -0.04, 0.93, gz, 0.042), armPaint);
      T.add(capsule(-0.04, 0.93, gz, -0.04, 1.08, gz, 0.042, 0.036), armPaint);
      T.add(capsule(gx + 0.03, 1.0, gz, 0.32, 1.0, gz, 0.042), armPaint);
      T.add(capsule(0.32, 1.0, gz, 0.32, 1.11, gz, 0.042, 0.036), armPaint);
      T.add(ball(gx - 0.02, 1.225, gz + 0.025, 0.04, 0.028, 0.04), 0xe8607e);
      T.add(ball(gx + 0.035, 1.215, gz - 0.02, 0.034, 0.025, 0.034), 0xf28aa0);
      T.add(ball(gx - 0.11, 0.75, gz + 0.07, 0.045, 0.032, 0.045), 0x9a8268);
      T.add(ball(gx + 0.13, 0.75, gz + 0.06, 0.04, 0.03, 0.04), 0x8a7058);
      // ---- neck: a block hidden in the collar
      const N = b.sculpt('neck'), ny = ty + b.neck[1];
      block(N, ny, 0.02, 0.0, 0, 0.3, 0.2, 0.2, 0.05, 20, 0.8);
      // ---- head: a carved stone mask under a heavy brow, a jutting muzzle, a glowing eye slit along each side
      const H = b.sculpt('head'), hy = ny;
      block(H, hy, 0.1, 0.12, 0, 0.27, 0.19, 0.24, 0.05, 30, 1); // skull
      H.add(box(0.42, 0.1, 0, 0.06, 0.14, 0.19, 0.02), sandstone(noise, hy, 0.24, 1.1)); // the face plate
      block(H, hy, 0.36, 0.3, 0, 0.17, 0.07, 0.27, 0.02, 31, 0.62); // brow shelf
      for (const s of [1, -1]) {
        H.carve(box(0.36, 0.17, s * 0.24, 0.13, 0.06, 0.06));
        H.add(box(0.36, 0.17, s * 0.19, 0.12, 0.055, 0.03), 0xffffff, 'eye');
      }
      H.add(box(0.32, -0.05, 0, 0.14, 0.04, 0.16), 0x2a1a10); // the dark inside of the mouth
      // ---- jaw: a heavy muzzle jutting past the face
      const J = b.sculpt('jaw');
      block(J, hy + b.jaw[1], 0.27, 0.05, 0, 0.24, 0.08, 0.2, 0.03, 32, 0.86);
      b.mouth.set(0.5, -0.06, 0);
      // ---- arms: a shoulder block, an upper arm, light at the elbow, a thick forearm and a huge fist with knuckles
      const AU = b.sculpt('armUpper'), AL = b.sculpt('armLower'), sy = ty + b.shoulders[1];
      AU.add(ball(0, -0.3, 0, 0.13), ember, 'glow');
      block(AU, sy, 0, -0.06, 0, 0.22, 0.22, 0.2, 0.05, 40, 0.98);
      block(AU, sy, 0, -0.68, 0, 0.19, 0.33, 0.19, 0.05, 41, 0.92);
      const ey = sy - b.armUpper;
      AL.add(ball(0, 0.02, 0, 0.14), ember, 'glow');
      block(AL, ey, 0, -0.42, 0, 0.22, 0.3, 0.22, 0.05, 42, 0.9);
      block(AL, ey, 0.05, -0.88, 0, 0.27, 0.14, 0.25, 0.05, 43, 0.82);
      for (const z of [-0.08, 0.08]) AL.carve(box(0.33, -0.88, z, 0.05, 0.15, 0.026, 0.01)); // knuckles
      // ---- legs: short and thick on flat stone feet, light in the knees
      const LU = b.sculpt('legUpper'), LL = b.sculpt('legLower'), hy0 = ty + b.hips[1];
      block(LU, hy0, 0, -0.22, 0, 0.21, 0.29, 0.21, 0.05, 50, 0.9);
      LL.add(ball(0, 0.02, 0, 0.12), ember, 'glow');
      block(LL, hy0 - b.upper, 0, -0.23, 0, 0.16, 0.2, 0.16, 0.04, 51, 0.86);
      block(LL, hy0 - b.upper, 0.08, -0.46, 0, 0.25, 0.075, 0.2, 0.03, 52, 0.8);
    },
  },
  // Geode: a plain grey boulder of a beast, until you see the split along its back packed with glowing crystals. A
  // domed shell in armoured bands (a glyptodont's build) broken by a crown of big crystals; the split shows a
  // geode's layers: grey rock, a blue agate band, a white rind, then the crystals. The shell's front hoods a short,
  // thick armoured neck; a heavy wedge head with a dark beak and a crystal horn; stout legs under a low skirt; a
  // tail club that is itself a cracked geode. Ducking, it hunkers down under its shell.
  geode: {
    sculpt: true, attackPose: 'brace', glowGain: 0.85,
    torso: [0.6, 1.4], hips: [-0.45, -0.34, 0.44], shoulders: [0.62, -0.34, 0.44], upper: 0.55, lower: 0.53,
    neck: [0.84, 0.46], neckUp: 0.22, head: 7 * UNIT, jaw: [UNIT, -2 * UNIT], stride: 0.8, crouch: 0.62,
    build(b, noise) {
      const T = b.sculpt('torso');
      const rock = shellPaint(noise);
      // ---- the shell: a dome cut flat underneath, in armoured bands with a groove between each
      const dome = rough(ball(-0.05, -0.04, 0, 1.0, 0.66, 0.78), noise, 0.01, 4, 60);
      const top = (x) => -0.04 + 0.66 * Math.sqrt(Math.max(0, 1 - ((x + 0.05) / 1.0) ** 2));
      T.add(inter(dome, box(0, 0.2, 0, 1.12, 0.62, 0.84)), rock);
      // the hood: the shell's front edge reaching forward over the neck
      T.add(move(rough(box(0, 0, 0, 0.22, 0.09, 0.4, 0.05), noise, 0.012, 6, 63), { x: 0.84, y: 0.5, rz: -0.38 }), rock);
      // grooves between the bands: wide and shallow (shellPaint darkens their floors)
      for (let xb = -0.88; xb < 0.85; xb += 0.27) T.carve(inter(box(xb, 0.25, 0, 0.042, 0.6, 0.85, 0.03), skin(dome, 0.035)));
      T.add(rough(ball(-0.05, -0.38, 0, 1.08, 0.17, 0.84), noise, 0.014, 6, 61), (x, y, z, d, h) => mixHex(ROCK.dark, ROCK.base, (y + 0.48) / 0.22 + 0.15 * h));
      T.add(box(-0.05, -0.48, 0, 0.84, 0.07, 0.52), ROCK.crevice); // the belly between the legs
      // ---- the split: a jagged crack along the spine, lined with agate, floored and crowned with crystals
      const cz = (x) => 0.03 * Math.sin(x * 7 + 1);
      const cw = (x) => { const t = (x + 0.78) / 1.5; return t <= 0 || t >= 1 ? -1 : 0.05 + 0.12 * Math.sin(Math.PI * t) + 0.02 * Math.sin(x * 19 + 1); };
      const crack = { d(x, y, z) { const w = cw(x); return w < 0 ? 1 : Math.max(Math.abs(z - cz(x)) - w, top(x) - 0.36 - y); }, box: [-0.8, -0.6, -0.3, 0.74, 0.8, 0.3] };
      T.carve(crack);
      // the split's walls in a geode's layers, by depth below the shell's surface: grey rock, a blue agate band, a white rind
      T.recolor(thicken(crack, 0.04), (x, y, z) => { const depth = -dome.d(x, y, z); return depth < 0.05 ? null : depth < 0.11 ? 0x8a9bb0 : 0xe8e2d6; });
      T.add({ d: (x, y, z) => Math.max(crack.d(x, y, z), y - (top(x) - 0.25)), box: crack.box }, (x, y, z, d, h) => [0.45 + 0.25 * h, 0.45 + 0.25 * h, 0.45 + 0.25 * h], 'glow');
      // the crown: three big crystals in the middle, smaller ones fanned out toward the ends
      const big = (x, dz, lean, r, len, turn) => { const cr = crystal(x, top(x) - 0.3, cz(x) + dz, lean, 1, dz * 3.2, r, len, r * 1.5, turn); T.add(cr, crystalPaint(cr), 'glow'); };
      big(-0.12, 0, -0.08, 0.13, 0.6, 0.2);
      big(0.14, 0.05, 0.12, 0.12, 0.5, 1.1);
      big(-0.36, -0.05, -0.2, 0.11, 0.44, 2.0);
      big(0.38, -0.04, 0.3, 0.1, 0.36, 0.6);
      big(-0.56, 0.04, -0.4, 0.085, 0.28, 1.5);
      big(0.57, 0.03, 0.5, 0.08, 0.22, 2.6);
      big(0.02, -0.12, 0.05, 0.075, 0.3, 0.9);
      big(-0.24, 0.12, -0.15, 0.07, 0.28, 2.3);
      // ---- the tail: a club that is a geode too
      T.add(capsule(-0.92, -0.28, 0, -1.32, -0.36, 0, 0.15, 0.11), rock);
      T.add(rough(ball(-1.44, -0.35, 0, 0.19, 0.17, 0.19), noise, 0.03, 6, 62), rock);
      const clubCrack = box(-1.45, -0.22, 0, 0.11, 0.08, 0.04);
      T.carve(clubCrack);
      T.recolor(thicken(clubCrack, UNIT), 0xe8e2d6);
      for (const [dx, lean] of [[-0.05, -0.3], [0.05, 0.3]]) { const cr = crystal(-1.45 + dx, -0.3, 0, lean, 1, 0, 0.05, 0.07, 0.07, dx * 20); T.add(cr, crystalPaint(cr), 'glow'); }
      // ---- neck: short and thick, in armoured rings, coming out from under the hood
      const N = b.sculpt('neck');
      N.add(capsule(-0.36, 0, 0, 0.46, 0, 0, 0.25, 0.21), (x, y, z, d, h) => _ringed((x + 0.3) / (2 * UNIT), ROCK.base, ROCK.mid, h).lerp(_tc.setHex(ROCK.light), y > 0.1 ? 0.25 : 0));
      // ---- head: a heavy wedge with a brow plate, a dark hooked beak, glowing eyes on its sides and a crystal horn
      const H = b.sculpt('head');
      H.add(rough(box(0.04, 0.04, 0, 0.22, 0.18, 0.22, 0.06), noise, 0.01, 6, 70), rock);
      H.blend(rough(box(0.36, -0.02, 0, 0.22, 0.13, 0.17, 0.05), noise, 0.01, 6, 71), rock, 0.12); // the snout, melted into the skull
      H.add(rough(box(0.16, 0.21, 0, 0.24, 0.06, 0.24, 0.03), noise, 0.01, 7, 72), ROCK.dark);
      for (const s of [1, -1]) H.blend(box(0.06, -0.03, s * 0.21, 0.13, 0.11, 0.04, 0.03), ROCK.dark, 0.05); // cheek plates
      H.recolor(box(0.55, -0.02, 0, 0.05, 0.15, 0.18), BEAK);
      H.add(box(0.6, -0.11, 0, 0.05, 0.06, 0.09), BEAK);
      H.add(box(0.3, -0.12, 0, 0.17, 0.03, 0.13), 0x1c1820); // inside the mouth
      for (const s of [1, -1]) {
        H.carve(box(0.26, 0.1, s * 0.22, 0.05, 0.045, 0.05));
        H.add(box(0.26, 0.1, s * 0.19, 0.045, 0.04, 0.035), 0xffffff, 'eye');
      }
      const horn = crystal(0.38, 0.12, 0, 0.3, 1, 0, 0.08, 0.18, 0.14);
      H.add(horn, crystalPaint(horn), 'glow');
      // ---- jaw
      const J = b.sculpt('jaw');
      J.add(rough(box(0.23, -0.02, 0, 0.23, 0.05, 0.15, 0.02), noise, 0.012, 8, 73), ROCK.dark);
      b.mouth.set(0.56, -0.07, 0);
      // ---- legs: stout banded pillars on round pads with pale toenails
      const LU = b.sculpt('legUpper'), LL = b.sculpt('legLower');
      const ring = (a, c) => (x, y, z, d, h) => _ringed(-y / (2 * UNIT), a, c, h);
      LU.add(capsule(0, 0.08, 0, 0, -0.5, 0, 0.24, 0.21), ring(ROCK.base, ROCK.mid));
      LL.add(capsule(0, 0.02, 0, 0, -0.42, 0, 0.21, 0.23), ring(ROCK.mid, ROCK.base));
      LL.add(rough(box(0.03, -0.48, 0, 0.26, 0.06, 0.25, 0.04), noise, 0.012, 8, 80), ROCK.dark);
      for (const z of [-0.12, 0, 0.12]) LL.add(box(0.26, -0.49, z, 0.05, 0.045, 0.04), 0xd6cdbd);
    },
  },
};

// ---- sculpt paints (colours are sRGB hex; vertices store them linear)

const _sc = new THREE.Color(), _tc = new THREE.Color();
const smooth01 = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
/** The Dune Golem's sandstone strata: one colour per band (UNIT tall), so its blocks read as layered stone. */
const SANDSTONE = [0xa8653a, 0xa8653a, 0xa8653a, 0xbc7a4a, 0xbc7a4a, 0xbc7a4a, 0xa8653a, 0xa8653a, 0x94552f, 0x94552f];
const RUST_BAND = 0x84402a; // one row in 13
const SUN_EDGE = 0xd99a64;
/**
 * A block of sandstone: strata by height (yOff turns the part's y into height above the ground), darker toward the
 * ground, bleached along its top edges (top: the block's top in the part's frame), a little mottled.
 */
function sandstone(noise, yOff, top = Infinity, tone = 1) {
  return (x, y, z, d) => {
    const by = y + yOff;
    const row = Math.floor(by / UNIT + 0.6 * noise.noise3(x * 1.7 + 3, 0.5, z * 1.7));
    _sc.setHex(((row % 13) + 13) % 13 === 6 ? RUST_BAND : SANDSTONE[((row % SANDSTONE.length) + SANDSTONE.length) % SANDSTONE.length]);
    if (d > -UNIT * 1.2 && y > top - UNIT * 1.2) _sc.lerp(_tc.setHex(SUN_EDGE), 0.4);
    return _sc.multiplyScalar(tone * (0.8 + 0.2 * smooth01(0.8, 2.1, by)) * (1 + 0.04 * noise.noise3(x * 3.1, y * 3.1, z * 3.1)));
  };
}
/** Glowing stone and light: a value ramp only (the look's glow colour is the hue), a little uneven. */
const lightPaint = (x, y, z, d, h) => { const v = 0.82 + 0.18 * h; return [v, v, v]; };
/** Geode's rock: cool greys in alternating bands, darker toward the rim. */
const ROCK = { crevice: 0x2e2b33, dark: 0x4b4752, mid: 0x5b5762, base: 0x6b6772, light: 0x8b8693 };
const BEAK = 0x2f2a33;
/** Armour rings along u (one ring per unit of u): alternating a and c, a thin dark seam between rings, into _sc. */
function _ringed(u, a, c, h) {
  const n = Math.floor(u), f = u - n;
  const seam = 1 - smooth01(0.02, 0.14, Math.min(f, 1 - f));
  return _sc.setHex((n & 1) ? a : c).lerp(_tc.setHex(ROCK.crevice), 0.5 * seam + 0.08 * h);
}
/** The shell's bands, one between each pair of grooves (at x = -0.88 + 0.27 n), the groove floors dark. */
function shellPaint(noise) {
  return (x, y, z, d, h) => {
    const u = (x + 0.88) / 0.27, groove = Math.abs(u - Math.round(u)) * 0.27;
    _sc.setHex(Math.floor(u) & 1 ? ROCK.base : ROCK.light).lerp(_tc.setHex(ROCK.crevice), 0.5 * (1 - smooth01(0.03, 0.095, groove)));
    return _sc.multiplyScalar((0.8 + 0.2 * smooth01(-0.42, 0.45, y)) * (1 + 0.08 * noise.noise3(x * 2.3, y * 2.3, z * 2.3)));
  };
}
/** A crystal shaded from a dim root to a bright tip (a value ramp: the look's crystal colour is the hue). */
const crystalPaint = (cr) => (x, y, z, d, h) => { const v = 0.36 + 0.64 * Math.max(0, cr.at) ** 0.8 + 0.06 * h; return [v, v, v]; };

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
    this.atk = 0; this.atkT = 0; // the attack pose, and seconds since the breath began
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
    const sculpt = !!this.b.sculpt;
    // sculpted stone carries its own colours and shading (no scale grain: a fine grain of stone instead, below)
    this.hideMat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.92, metalness: 0, normalMap: sculpt ? null : tex?.normalMap || null, normalScale: new THREE.Vector2(0.35, 0.35),
    });
    this.plateMat = new THREE.MeshStandardMaterial({ vertexColors: sculpt, color: 0xd8c8a4, emissive: this.glowColor.clone(), emissiveIntensity: 0.5, roughness: sculpt ? 0.35 : 0.55 });
    if (sculpt) {
      // glowing solids glow by their value ramp too: crystals dim at the root, bright at the tip
      this.plateMat.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vColor;');
      };
      this.plateMat.customProgramCacheKey = () => 'sculpt-glow';
      // the hide: light in its painted veins (a per-vertex weight, in the plates' glow colour and strength), and a
      // fine grain of stone bumped into the normal, so the smooth surfaces read as rock rather than clay
      // (glowing spots take the glowing solids' base colour too, so a vein reads as light, not paint)
      this.hideGlow = { color: { value: this.plateMat.emissive }, gain: { value: 0.5 }, albedo: { value: this.plateMat.color } };
      this.hideMat.onBeforeCompile = (sh) => {
        sh.uniforms.uGlowColor = this.hideGlow.color;
        sh.uniforms.uGlowGain = this.hideGlow.gain;
        sh.uniforms.uGlowAlbedo = this.hideGlow.albedo;
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;\nvarying vec3 vObj;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvGlow = glow;\n\tvObj = position;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec3 uGlowColor;\nuniform float uGlowGain;\nuniform vec3 uGlowAlbedo;\nvarying float vGlow;\nvarying vec3 vObj;\n' + STONE_GRAIN)
          .replace('#include <color_fragment>', '#include <color_fragment>\n\tdiffuseColor.rgb = mix(diffuseColor.rgb, uGlowAlbedo, vGlow);')
          .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n\tnormal = stoneGrain(normal, vObj, faceDirection);')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += uGlowColor * uGlowGain * vGlow;');
      };
      this.hideMat.customProgramCacheKey = () => 'sculpt-hide';
    }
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
    this.jaw.position.set(...(b.jaw || [0.1, -0.12]), 0);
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
    const parts = (this._parts = { torso: [], plate: [], neck: [], head: [], jaw: [], sculpts: {} });
    const b = this.b;
    return {
      ...b,
      mouth: this.mouth.position,
      // sculpted builds: the shapes of a part (torso, neck, head, jaw, armUpper, armLower, legUpper, legLower)
      sculpt: (part) => (parts.sculpts[part] ||= new Sculpt()),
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
    if (this.b.sculpt) { this._finishSculpts(p.sculpts); delete this._parts; return; }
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

  /** Meshes each part's sculpt (finer on Very High) and puts the hide, the glowing solids and the eyes on the part's group. */
  _finishSculpts(sculpts) {
    const geos = {}, t0 = performance.now();
    const cell = this.detail === 'hd' ? 0.032 : 0.04;
    for (const [name, s] of Object.entries(sculpts)) geos[name] = s.mesh({ cell });
    this.buildMs = Math.round(performance.now() - t0);
    const attach = (g, parent) => {
      if (!g) return;
      for (const [geo, mat, shadow] of [[g.hide, this.hideMat, true], [g.glow, this.plateMat, true], [g.eye, this.eyeMat, false]]) {
        if (!geo) continue;
        const m = new THREE.Mesh(geo, mat);
        m.castShadow = shadow;
        m.receiveShadow = true;
        parent.add(m);
      }
    };
    attach(geos.torso, this.torso);
    attach(geos.neck, this.neck);
    attach(geos.head, this.head);
    attach(geos.jaw, this.jaw);
    for (const L of this.legs) {
      const arm = L.front && geos.armUpper;
      attach(arm ? geos.armUpper : geos.legUpper, L.hip);
      attach(arm ? geos.armLower : geos.legLower, L.knee);
    }
    // triangles drawn: each leg part's meshes are drawn twice (both sides)
    const legs = ['armUpper', 'armLower', 'legUpper', 'legLower'];
    this.sculptTris = Object.entries(geos).reduce((n, [name, g]) => n + g.tris * (legs.includes(name) ? 2 : 1), 0);
  }

  setGlow(base, waveAmp) {
    // glowGain: sculpted builds whose light is in thin seams need more of it to read in daylight
    this.plateMat.emissiveIntensity = Math.min(this.b.sculpt ? 4 : Infinity, (0.25 + 0.9 * base + 0.25 * (waveAmp || 0)) * (this.b.glowGain || 1));
    if (this.hideGlow) this.hideGlow.gain.value = this.plateMat.emissiveIntensity;
  }

  setRage(k) {
    this.plateMat.emissive.copy(this.glowColor).lerp(RAGE, k);
    this.plateMat.color.copy(this.plateTint).multiplyScalar((this.b.glowAlbedo ?? 0.85) * (1 - 0.7 * k));
    this.eyeMat.emissive.copy(this.eyeColor).lerp(RAGE, k);
  }

  setSkin(skin) {
    this.skin = skin;
    this.hideMat.color.setRGB(...skin.skin);
    this.hideMat.roughness = skin.rough ?? 0.92;
    this.hideMat.metalness = skin.metal ?? 0;
    // crystal: the colour of a voxel look's glowing cubes (they carry only a value ramp); otherwise a plate tint
    if (skin.crystal != null) this.plateTint.set(skin.crystal);
    else this.plateTint.setRGB(...(skin.plate || [1, 1, 1])).multiply(new THREE.Color(0xd8c8a4));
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
    // the attack's own pose (b.attackPose): the Golem hammers both fists into the ground (fists up for 0.07 s, then
    // down hard and planted), Geode braces low under its shell while its back fires, Ramhead rears and stamps
    const attacking = (st.breath || 0) > 0.001 && !st.dead;
    this.atkT = attacking ? this.atkT + dt : 0;
    const A = (this.atk = damp(this.atk, attacking ? 1 : 0, attacking ? 24 : 6, dt));
    const slam = b.attackPose === 'slam', brace = b.attackPose === 'brace', rear = b.attackPose === 'rear';
    const lift = (slam || rear) && attacking ? (this.atkT < 0.07 ? Math.sin((this.atkT / 0.07) * Math.PI * 0.5) : Math.max(0, 1 - (this.atkT - 0.07) / 0.05)) : 0;

    // torso: a gallop's rock and bob; down into a crouch for a duck; pitched by the climb or fall in the air
    const ty = b.torso[1] - b.crouch * duck + run * 0.07 * Math.cos(TAU * 2 * ph) + 0.015 * breathe * (1 - this.run) - 0.5 * this.dead
      - (brace ? 0.16 : slam ? 0.08 - 0.12 * lift : rear ? -0.14 * lift : 0) * A;
    const pitch = (b.tilt || 0) * (1 - duck) + 0.07 * Math.sin(TAU * ph) * run * (1 - A) + THREE.MathUtils.clamp((st.vy || 0) * 0.02, -0.25, 0.3) * this.air
      - 0.08 * duck + 0.06 * this.roar - 0.1 * this.bite + (slam ? 0.16 * lift - 0.08 * A : brace ? -0.06 * A : rear ? 0.5 * lift - 0.1 * A : 0);
    this.torso.position.set(b.torso[0] + 0.12 * this.bite, ty, 0);
    this.torso.rotation.set(1.35 * this.dead, 0, pitch);
    // neck and head: low for the duck and the charge, up for a roar or the breath; the head butts forward in a smash.
    // neckUp: a neck held up at rest (Geode's), with the head kept level on it
    const up = b.neckUp || 0;
    this.neck.rotation.z = up - 0.62 * duck + 0.4 * this.roar + (brace ? -0.2 : rear ? -0.35 : 0.25) * this.breath - 0.5 * this.bite + 0.04 * Math.sin(TAU * 2 * ph) * run - 0.3 * this.dead;
    this.head.rotation.z = -(this.neck.rotation.z - up) * 0.45 - up - (b.tilt || 0) * (1 - duck) - 0.2 * this.bite + 0.12 * duck;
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
      // the Golem's slam: both fists together, out in front, up and then hammered down
      // Ramhead rears up on its hind legs and stamps its forefeet down
      if ((slam || rear) && L.front && A > 0.001) { tx += (hx + (rear ? 0.3 : 0.42) - tx) * A; tyy += ((rear ? 0.75 : 0.6) * lift - tyy) * A; }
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

  /** Two-bone IK in the leg's plane: fore knees jut forward, hind hocks back (as on a ram); armBend and legBend flip them (-1). */
  _ik(L, hx, hy, tx, ty, pitch) {
    const a = L.a, b = L.b;
    let dx = tx - hx, dy = ty - hy;
    let d = Math.hypot(dx, dy);
    const max = a + b - 0.001;
    if (d > max) { dx *= max / d; dy *= max / d; d = max; }
    const base = Math.atan2(dx, -dy); // angle from straight down, + toward +x
    const k = Math.acos(THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
    const bend = L.front ? this.b.armBend ?? 1 : -(this.b.legBend ?? 1);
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

  /** Where the breath attack starts: between the Golem's fists, the split on Geode's back, otherwise the mouth. */
  getAttackWorld(target) {
    const b = this.b;
    if (b.attackPose === 'slam') {
      this.legs[0].knee.localToWorld(target.set(0.05, -b.armLower, 0));
      const x = target.x, y = target.y, z = target.z;
      this.legs[1].knee.localToWorld(target.set(0.05, -b.armLower, 0));
      return target.set((x + target.x) / 2, Math.max(0, (y + target.y) / 2), (z + target.z) / 2);
    }
    if (b.attackPose === 'brace') return this.torso.localToWorld(target.set(0.05, 0.45, 0));
    return this.getMouthWorld(target);
  }

  /** The body baked mid-gallop into one shape (positions and normals, in world units, feet at 0): Ramhead's stampede is made of it. */
  ghostGeometry() {
    const st = { speed: 16, grounded: true, vy: 0, ducking: false, running: true };
    for (let i = 0; i < 24; i++) this.update(1 / 60, st);
    this.body.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.body.matrixWorld).invert(), m = new THREE.Matrix4(), list = [];
    this.body.traverse((o) => {
      if (!o.isMesh || o.material === this.eyeMat) return;
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      g.applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld));
      list.push(g);
    });
    return mergeGeometries(list, false);
  }

  getSideMouths() {
    return 0;
  }
}
