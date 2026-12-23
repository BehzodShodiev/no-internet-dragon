// The Aurora Serpent: Frostfall's boss, an original sky serpent that rides the northern lights over the pass. A long
// body of icy blue scales trailing behind its head in slow S-curves, fins along its back that glow in the aurora's
// green and violet, a horned head with a pale mane and white eyes. Its attacks, one at a time, each telegraphed:
//   ice bolts spat from its jaws (jump the low ones, duck the high ones, smash to bat them back),
//   frost breath: it dips its head to the track and breathes a beam at head height (duck, and hold it until it ends),
//     on the Dreadnought's laser rules,
//   an icefall: it flicks icicles onto the trail ahead that leave shards to jump (the gunship's mine rules; two in
//     phase 2, announced as ICEFALL).
// Breath and batted-back bolts hurt it.
import * as THREE from 'three';
import { BossBase, WARN_TIME, MISSILE_LOW, MISSILE_MID } from './BossBase.js';
import { mergeLoose, setVertexColor } from '../gfx/geometry.js';

const N = 24; // body segments
const S = 1.1; // model scale
export const BEAM_Y = 1.95; // head height: duck it
const BEAM = { sweep: 46, hold: 0.5, reach: -6 };
const DROP_GAP = 0.95; // two icicles: a full jump and a landing fit between their shards
const DROP_CLEAR = 2.1; // after the last icicle, nothing else is aimed until its shards have passed
const VOLLEYS = [['L'], ['M'], ['L', 'M'], ['M', 'L'], ['L', 'M', 'L'], ['M', 'L', 'M']];
const ATTACKS = [['bolts', 3], ['beam', 2], ['icefall', 2]];
const MOUTH = new THREE.Vector3(-1.05, -0.12, 0); // in the head group, before S
const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const part = (g, color, x = 0, y = 0, z = 0) => setVertexColor(g.translate(x, y, z), color);

export class AuroraSerpent extends BossBase {
  constructor(scene) {
    super();
    this.id = 'serpent';
    this.noun = 'Aurora Serpent';
    this.sound = 'wings';
    this.move = 'icefall'; // its phase-2 banner (Game PHASE2)
    this.mat = { color: { set() {} } };
    this.group = new THREE.Group();
    this.group.visible = false;
    this._build();
    scene.add(this.group);
    this.fx = this._buildBeam();
    scene.add(this.fx);
    this.headY = 0; // extra drop of the head while it breathes along the track
  }

  _build() {
    const scale = (this.scaleMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.35, emissive: 0x0a2236, emissiveIntensity: 0.6 }));
    // fins: unlit and brighter than white, times each fin's own aurora colour (green into violet), so they bloom
    this.finMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.6, 1.6), side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
    this.eyeMat = new THREE.MeshStandardMaterial({ color: 0x0a0a10, emissive: 0xe8f4ff, emissiveIntensity: 3, roughness: 0.2 });
    this.root = new THREE.Group();
    this.root.scale.setScalar(S);
    this.group.add(this.root);
    // body: one instanced segment (blue above, pale below), with a glowing fin on each
    const seg = new THREE.SphereGeometry(1, 16, 12);
    const p = seg.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      c.set(0xd8e6f2).lerp(new THREE.Color(0x2a5f94), THREE.MathUtils.smoothstep(p.getY(i), -0.5, 0.4));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    seg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.body = new THREE.InstancedMesh(seg, scale, N);
    this.body.castShadow = true;
    this.body.frustumCulled = false;
    const fin = new THREE.Shape();
    fin.moveTo(-0.5, 0);
    fin.quadraticCurveTo(-0.1, 0.9, 0.55, 1.05);
    fin.quadraticCurveTo(0.25, 0.45, 0.5, 0);
    this.fins = new THREE.InstancedMesh(new THREE.ShapeGeometry(fin, 6), this.finMat, N);
    this.fins.frustumCulled = false;
    const fc = new THREE.Color();
    for (let i = 0; i < N; i++) this.fins.setColorAt(i, fc.setHSL(0.42 + 0.36 * (i / (N - 1)), 0.9, 0.55)); // green into violet
    this.root.add(this.body, this.fins);
    // head: a long skull, a lower jaw, swept horns, a pale mane, white eyes
    this.head = new THREE.Group();
    this.root.add(this.head);
    const skull = new THREE.SphereGeometry(1, 18, 12).scale(0.95, 0.42, 0.5).translate(-0.45, 0.05, 0);
    const pc = skull.attributes.position, sc = new Float32Array(pc.count * 3);
    for (let i = 0; i < pc.count; i++) {
      c.set(0xd8e6f2).lerp(new THREE.Color(0x2f6aa2), THREE.MathUtils.smoothstep(pc.getY(i), -0.1, 0.3));
      sc[i * 3] = c.r; sc[i * 3 + 1] = c.g; sc[i * 3 + 2] = c.b;
    }
    skull.setAttribute('color', new THREE.BufferAttribute(sc, 3));
    const horns = [];
    for (const z of [0.22, -0.22]) {
      const curve = new THREE.CatmullRomCurve3([V(-0.1, 0.25, z), V(0.35, 0.55, z * 1.6), V(0.9, 0.6, z * 2.2)]);
      horns.push(setVertexColor(new THREE.TubeGeometry(curve, 10, 0.06, 6).scale(1, 1, 1), 0xe6eef8));
    }
    const mane = [];
    for (let i = 0; i < 9; i++) mane.push(part(new THREE.ConeGeometry(0.07, 0.5, 5).rotateZ(-1.9 + (i % 3) * 0.2).rotateX((i - 4) * 0.25), 0xeef6ff, 0.15 + (i % 3) * 0.12, 0.1, (i - 4) * 0.06));
    const headMesh = new THREE.Mesh(mergeLoose([skull, ...horns, ...mane]), scale);
    headMesh.castShadow = true;
    this.head.add(headMesh);
    this.jaw = new THREE.Mesh(part(new THREE.SphereGeometry(1, 14, 8).scale(0.75, 0.16, 0.38), 0xc8d8ea, -0.4, 0, 0), scale);
    this.jaw.position.set(0, -0.16, 0);
    this.head.add(this.jaw);
    for (const z of [0.2, -0.2]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), this.eyeMat);
      e.position.set(-0.75, 0.18, z);
      this.head.add(e);
    }
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._s = new THREE.Vector3();
    this._p = new THREE.Vector3();
    this._mouth = new THREE.Vector3();
  }

  /** The frost breath's beam, drawn here (the hitbox is the Dreadnought's beam obstacle). */
  _buildBeam() {
    const fx = new THREE.Group();
    const geo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).rotateZ(Math.PI / 2).translate(-0.5, 0, 0);
    this.beamCore = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.2, 2.6), fog: false }));
    this.beamCore.scale.set(1, 0.11, 0.11);
    this.beamGlow = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x66d8ff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.aimLine = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    for (const m of [this.beamCore, this.beamGlow, this.aimLine]) { m.frustumCulled = false; m.visible = false; fx.add(m); }
    return fx;
  }

  box(out) {
    out[0] = this.x - 1.4 * S; out[1] = this.y - 0.9; out[2] = this.x + 1.6 * S; out[3] = this.y + 1.1;
    return out;
  }

  front() {
    return this.x - 1.2 * S;
  }

  title(levelId, n) {
    return `AURORA SERPENT ${n > 1 ? `MK-${n}` : ''}`.trim();
  }

  _start(cycle, home) {
    // fewer hit points than the Dreadnought and Ironhorn: it has no parry move, only breath and batted-back bolts hurt it
    // (at 6 + cycle its fights ran 35 s against their 21-25 s)
    this.hp = this.maxHp = 4 + cycle;
    this.cool = 1.0;
    this.count = 0;
    this.last = null;
    this.lastMove = false;
    this.beam = null;
    this.headY = 0;
    this.hx = home.x + 1.5;
    this.hy = home.y - 0.6;
    this.x = this.hx + 22;
    this.y = this.hy + 8;
    this._endBeam();
  }

  reset() {
    super.reset();
    this._endBeam();
    this.aimLine.visible = false;
  }

  _enter(k, time) {
    // it pours down out of the aurora in a long S
    this.x = this.hx + 22 * (1 - ease(k));
    this.y = this.hy + 8 * (1 - ease(k)) + Math.sin(time * 1.5) * 0.3;
    this._pose(time, 0);
  }

  _fightPose(dt, time, ctx) {
    this.hx = ctx.home.x + 1.5; // (the view may change mid-fight)
    this.hy = ctx.home.y - 0.6;
    // the beam: the head comes down to the track while it is aimed and held
    const breathing = !!this.beam || this.queue.some((s) => s.kind === 'beam' && s.t < WARN_TIME);
    const want = breathing ? BEAM_Y - (this.hy + MOUTH.y * S) : 0;
    this.headY += (want - this.headY) * Math.min(1, dt * 6);
    this.x = this.hx + Math.sin(time * 0.8) * 0.6 + this.flinch * 1.0;
    this.y = this.hy + Math.sin(time * 1.6) * 0.35 * (breathing ? 0 : 1) + this.headY;
    this._pose(time, this.queue.length ? 1 : 0);
  }

  /** Lays the body out behind the head in rippling S-curves, rising toward the tail; the fins ride on top. */
  _pose(time, aiming) {
    const m = this._m, q = this._q, e = this._e, sc = this._s, p = this._p;
    let px = 0, py = 0;
    for (let i = 0; i < N; i++) {
      const s = i / (N - 1);
      const x = 0.4 + s * 10.5;
      const y = Math.sin(time * 2.1 - s * 6.0) * 0.7 * Math.min(1, s * 3) + s * s * 3.2 - this.headY * Math.min(1, s * 2.5); // the neck follows the head down, the tail stays aloft
      const z = Math.cos(time * 1.4 - s * 4.5) * 0.8 * s;
      const r = 0.5 * (1 - 0.78 * s) + 0.08 * Math.max(0, 1 - s * 6);
      const ang = i ? Math.atan2(y - py, x - px) : 0;
      e.set(0, 0, ang);
      q.setFromEuler(e);
      p.set(x, y, z);
      sc.set(r * 1.35, r, r);
      m.compose(p, q, sc);
      this.body.setMatrixAt(i, m);
      p.y += r * 0.85;
      sc.set(r * 1.1, r * 1.2, 1);
      m.compose(p, q, sc);
      this.fins.setMatrixAt(i, m);
      px = x; py = y;
    }
    this.body.instanceMatrix.needsUpdate = true;
    this.fins.instanceMatrix.needsUpdate = true;
    this.head.rotation.z = 0.15 * Math.sin(time * 2.1) + (this.headY < -0.5 ? 0.25 : 0);
    this.jaw.rotation.z = -(0.08 + 0.45 * aiming + (this.beam ? 0.3 : 0));
    this.group.rotation.z = this.flinch * 0.15;
    if (this.state !== 'dying') this.finMat.color.setScalar(1.3 + 0.4 * Math.sin(time * 3) + 1.2 * aiming);
  }

  _mouthWorld() {
    return this._mouth.set(this.x + MOUTH.x * S, this.y + MOUTH.y * S, 0);
  }

  _attack() {
    const rand = this.rand || Math.random;
    const rest = Math.max(0.9, 1.5 - 0.15 * this.cycle) * (this.phase === 2 ? 0.8 : 1);
    let kind;
    if (this.count === 0) kind = 'bolts';
    else {
      let total = 0;
      for (const [k, w] of ATTACKS) if (k !== this.last) total += w;
      let r = rand() * total;
      for (const [k, w] of ATTACKS) {
        if (k === this.last) continue;
        if ((r -= w) <= 0) { kind = k; break; }
      }
      kind ||= 'bolts';
    }
    this.count++;
    this.last = kind;
    if (kind === 'bolts') {
      const v = VOLLEYS[Math.floor(rand() * (this.cycle <= 1 ? 4 : VOLLEYS.length))];
      const gap = Math.max(0.78, 0.9 - 0.04 * this.cycle);
      v.forEach((k, i) => this.queue.push({ t: WARN_TIME + i * gap, y: k === 'L' ? MISSILE_LOW : MISSILE_MID, kind: 'missile' }));
      this.cool = WARN_TIME + v.length * gap + rest;
    } else if (kind === 'beam') {
      this.queue.push({ t: WARN_TIME, y: BEAM_Y, kind: 'beam' });
      this.cool = WARN_TIME + BEAM.hold + 0.6 + rest;
    } else {
      const n = this.phase === 2 ? 2 : 1;
      for (let i = 0; i < n; i++) this.queue.push({ t: WARN_TIME + i * DROP_GAP, y: 0.4, kind: 'mine' });
      this.cool = WARN_TIME + (n - 1) * DROP_GAP + DROP_CLEAR;
    }
  }

  _fire(s, ctx) {
    const mth = this._mouthWorld();
    if (s.kind === 'missile') {
      ctx.fire(s.y, mth.x, mth.y);
      this.hold = Math.max(this.hold, 1.1);
    } else if (s.kind === 'beam') {
      this.beam = { t: 0, o: ctx.beam(mth.x, BEAM_Y) };
      this.hold = 1.0;
    } else if (s.kind === 'mine') {
      ctx.drop(this.x + 0.5, this.y + 0.4, 'icicle');
      this.hold = DROP_CLEAR;
    }
  }

  _endBeam() {
    if (this.beam?.o) this.beam.o.dead = true;
    this.beam = null;
    if (this.beamCore) this.beamCore.visible = this.beamGlow.visible = false;
  }

  _afterUpdate(dt, time) {
    const mth = this._mouthWorld();
    const aimBeam = this.queue.find((s) => s.kind === 'beam' && s.t < WARN_TIME);
    this.aimLine.visible = !!aimBeam && this.state === 'fight';
    if (this.aimLine.visible) {
      this.aimLine.position.set(mth.x, BEAM_Y, 0);
      this.aimLine.scale.set(mth.x - BEAM.reach, 0.03, 0.03);
      this.aimLine.material.opacity = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(time * 28));
    }
    if (this.beam) {
      const b = this.beam;
      b.t += dt;
      const len = Math.min(b.t * BEAM.sweep, mth.x - BEAM.reach);
      const full = (mth.x - BEAM.reach) / BEAM.sweep;
      if (b.o) { b.o.x = mth.x - len; b.o.boxes[0][2] = len; }
      const flick = 0.85 + 0.15 * Math.sin(time * 50);
      this.beamCore.visible = this.beamGlow.visible = true;
      this.beamCore.position.set(mth.x, BEAM_Y, 0);
      this.beamGlow.position.set(mth.x, BEAM_Y, 0);
      this.beamCore.scale.set(Math.max(0.01, len), 0.11 * flick, 0.11 * flick);
      this.beamGlow.scale.set(Math.max(0.01, len), 0.34 * flick, 0.34 * flick);
      if (b.t > full + BEAM.hold || this.state !== 'fight') this._endBeam();
    }
  }

  _die() {
    this._endBeam();
    this.aimLine.visible = false;
    this.fallV = 0;
  }

  _dying(dt, ctx) {
    // the light goes out of it and it falls, coiling, and shatters on the snow
    this.fallV += 10 * dt;
    this.y -= this.fallV * dt;
    this.x += dt * 3;
    this.finMat.color.setScalar(Math.max(0.15, this.finMat.color.r - dt * 1.5));
    this._pose(this.t * 3, 0);
    this.group.rotation.z += dt * 1.2;
    if (Math.random() < dt * 12) ctx.smoke(this.x + (Math.random() - 0.5) * 3, this.y);
    if (this.y < 0.6 || this.t > 3) {
      ctx.blast(this.x, 0.8, 1.8);
      return true;
    }
    return false;
  }
}
