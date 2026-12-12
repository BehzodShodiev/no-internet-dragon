// The Tidewarden: Saltwind Harbor's boss, an original colossal hermit crab that has made a wrecked lighthouse its
// shell. It carries the tower over its back like a cannon, the lamp room forward and up and still burning; barnacles
// crust its great claws. It backs up the quay ahead of the monster. Its attacks, one at a time, each telegraphed
// (BossBase WARN_TIME, the charge CHARGE.warn):
//   barnacle volleys flicked from its big claw (jump the low ones, duck the high ones, smash to bat them back),
//   the lamp's beam: it swings the lighthouse down until the lamp is at head height, an aim-line shows, then a beam of
//     light sweeps down the quay and holds (duck, and hold it until it ends), on the Dreadnought's laser rules; in
//     phase 2 the lamp fires twice (DOUBLE BEAM),
//   a claw charge down the quay (smash it as it arrives to PARRY: a hit point and a knock-back), on the Dreadnought's
//     ram rules, so the autopilot and the tests already know how to answer it.
// Breath, batted-back barnacles and parries all hurt it.
import * as THREE from 'three';
import { BossBase, WARN_TIME, MISSILE_LOW, MISSILE_MID } from './BossBase.js';
import { mergeLoose, setVertexColor } from '../gfx/geometry.js';
import { createNoise } from '../gfx/noise.js';

const S = 1.1; // model scale
const FRONT = 3.3 * S; // the claws' front, ahead of its centre
const CHARGE = { warn: 1.1, speed: 22, recoil: 1.0 };
export const BEAM_Y = 1.95; // head height: duck it
const BEAM = { sweep: 46, hold: 0.5, reach: -6 };
const BEAM2_GAP = 1.8; // phase 2: the second beam starts well after the first has ended
const TILT = 0.45; // how far the tower swings down to bring the lamp to head height
const VOLLEYS = [['L'], ['M'], ['L', 'M'], ['M', 'L'], ['L', 'M', 'L'], ['M', 'L', 'M']];
const ATTACKS = [['barnacles', 3], ['beam', 2], ['charge', 2]];
const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const part = (g, color, x = 0, y = 0, z = 0) => setVertexColor(g.translate(x, y, z), color);
const SHELL = 0xb8452a, PALE = 0xf0c8a0, BARNACLE = 0xd8d4c8;

/** A thin limb from a to b, radius r (crab legs, claw arms, eye stalks). */
function limb(a, b, r, color) {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r * 0.8, r, len, 8, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()));
  return part(g, color, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

/** A mottled crab-shell paint over a geometry: orange-red above, pale below, a few dark spots. */
function shellPaint(g, noise, k = 1) {
  const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color(), pale = new THREE.Color(PALE);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    c.set(SHELL).multiplyScalar(0.75 + 0.35 * (0.5 + 0.5 * noise.noise3(x * 2.5 * k, y * 2.5 * k, z * 2.5 * k)));
    c.lerp(pale, THREE.MathUtils.smoothstep(-y, -0.1, 0.4) * 0.7);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export class Tidewarden extends BossBase {
  constructor(scene) {
    super();
    this.id = 'tidewarden';
    this.noun = 'Tidewarden';
    this.sound = 'treads';
    this.move = 'lamp'; // its phase-2 banner (Game PHASE2)
    this.mat = { color: { set() {} } }; // no livery per level
    this.group = new THREE.Group();
    this.root = new THREE.Group(); // tilts and bobs inside the group
    this.group.add(this.root);
    this._build();
    this.group.visible = false;
    scene.add(this.group);
    this.fx = this._buildBeam();
    scene.add(this.fx);
    this.mode = 'idle'; // idle | charge | recoil
    this.tilt = 0;
    this._lamp = new THREE.Vector3();
  }

  _build() {
    const noise = createNoise(1717);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.06 });
    this.eyeMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, emissive: 0xffe08a, emissiveIntensity: 1.2, roughness: 0.2 });
    this.lampMat = new THREE.MeshStandardMaterial({ color: 0x3a3020, emissive: 0xffe6a0, emissiveIntensity: 2.4, roughness: 0.2 });
    const body = (this.body = new THREE.Group());
    body.scale.setScalar(S);
    this.root.add(body);
    const add = (g, m = mat, parent = body) => { const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
    // the crab: a broad, bumpy carapace low over its legs
    const cara = new THREE.SphereGeometry(1, 28, 14);
    const cp = cara.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i);
      const k = 1 + 0.07 * noise.noise3(x * 3, y * 3, z * 3);
      cp.setXYZ(i, x * 1.55 * k, y * (y > 0 ? 0.8 : 0.5) * k, z * 1.35 * k);
    }
    cara.computeVertexNormals();
    add(shellPaint(cara, noise).translate(-0.4, 1.35, 0));
    // eyes on stalks, and feelers
    for (const z of [-0.35, 0.35]) {
      add(limb(V(-1.5, 1.8, z * 0.8), V(-1.9, 2.55, z), 0.07, SHELL));
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), this.eyeMat);
      eye.position.set(-1.95, 2.62, z);
      body.add(eye);
      add(limb(V(-1.8, 1.5, z * 0.6), V(-2.9, 2.1, z * 1.9), 0.025, 0x7a2a18));
    }
    // the lighthouse it wears: its base over the crab's back, the tower reaching forward and up like a gun, red and
    // white bands, crusted with barnacles and weed low down, the gallery, the glowing lamp room and the red cap
    const tower = (this.tower = new THREE.Group());
    tower.position.set(1.6, 1.85, 0); // the pivot it swings down about
    body.add(tower);
    const axis = new THREE.Group();
    axis.rotation.z = Math.PI / 2 - 0.48; // the tower's +y points forward (-x) and up, about 27 degrees
    tower.add(axis);
    const L = 5.2;
    const tw = new THREE.CylinderGeometry(0.82, 1.2, L, 20, 10, true);
    const tp = tw.attributes.position, tcol = new Float32Array(tp.count * 3), tc = new THREE.Color();
    for (let i = 0; i < tp.count; i++) {
      const y = tp.getY(i), a = Math.atan2(tp.getZ(i), tp.getX(i));
      tc.set(Math.floor((y + L / 2) / 1.05) % 2 ? 0xb83a2c : 0xe6e0d4);
      const low = THREE.MathUtils.smoothstep(-y, 0.4, 2.2); // weathered toward the base
      tc.lerp(new THREE.Color(0x4a5a3a), low * (0.35 + 0.35 * (0.5 + 0.5 * noise.noise3(a * 2, y, 1))));
      tcol[i * 3] = tc.r; tcol[i * 3 + 1] = tc.g; tcol[i * 3 + 2] = tc.b;
    }
    tw.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
    add(tw.translate(0, L / 2, 0), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), axis);
    const crust = [];
    for (let i = 0; i < 26; i++) {
      const y = noise.noise3(i, 0, 0) * 0.5 + 0.5, a = i * 2.39;
      const r = 1.2 - 0.38 * y * 0.9;
      crust.push(part(new THREE.SphereGeometry(0.09 + 0.06 * ((i * 7) % 3), 6, 4), BARNACLE, Math.cos(a) * r, y * 2.2, Math.sin(a) * r));
    }
    add(mergeLoose(crust), mat, axis);
    add(part(new THREE.CylinderGeometry(1.05, 1.05, 0.14, 20), 0x2a2622, 0, L + 0.05, 0), mat, axis); // gallery
    const lamp = add(new THREE.CylinderGeometry(0.6, 0.6, 0.85, 14).translate(0, L + 0.55, 0), this.lampMat, axis);
    lamp.castShadow = false;
    this.lampMesh = lamp;
    add(part(new THREE.ConeGeometry(0.75, 0.75, 14), 0xb83a2c, 0, L + 1.35, 0), mat, axis);
    this.lampLocal = V(0, L + 0.55, 0);
    this.lampAxis = axis;
    // the claws: a great right claw (toward the 2D camera) and a smaller left, crusted with barnacles
    this.claws = [];
    for (const [s, k] of [[1, 1.3], [-1, 0.9]]) {
      const g = new THREE.Group();
      g.position.set(-1.4, 1.2, s * 0.85);
      body.add(g);
      const arm = [limb(V(0, 0, 0), V(-0.7, -0.15, s * 0.35), 0.17 * k, SHELL), limb(V(-0.7, -0.15, s * 0.35), V(-1.2, 0.1, s * 0.45), 0.15 * k, SHELL)];
      const palm = shellPaint(new THREE.SphereGeometry(1, 16, 10).scale(0.62 * k, 0.42 * k, 0.36 * k), noise, 2).translate(-1.75 * k, 0.15, s * 0.5);
      const fingerTop = part(new THREE.ConeGeometry(0.17 * k, 0.75 * k, 8).rotateZ(Math.PI / 2 + 0.25), 0x5a1a10, -2.45 * k, 0.32, s * 0.5);
      const fingerLow = part(new THREE.ConeGeometry(0.15 * k, 0.65 * k, 8).rotateZ(Math.PI / 2 - 0.2), PALE, -2.35 * k, -0.05, s * 0.5);
      const bumps = [];
      for (let i = 0; i < 8; i++) bumps.push(part(new THREE.SphereGeometry(0.06 * k, 5, 4), BARNACLE, -1.75 * k + (i % 4 - 1.5) * 0.18 * k, 0.15 + 0.3 * k, s * (0.5 + ((i >> 2) - 0.5) * 0.2)));
      add(mergeLoose([...arm, palm, fingerTop, fingerLow, ...bumps]), mat, g);
      this.claws.push({ g, s });
    }
    // eight walking legs, four a side, each out from the carapace and down to a point
    this.legs = [];
    for (const s of [1, -1]) {
      for (let i = 0; i < 4; i++) {
        const pivot = new THREE.Group();
        pivot.position.set(-0.9 + i * 0.6, 1.15, s * 1.05);
        const reach = 1.1 + 0.1 * i;
        add(mergeLoose([limb(V(0, 0, 0), V(0.1 * i - 0.2, 0.55, s * reach * 0.6), 0.11, SHELL), limb(V(0.1 * i - 0.2, 0.55, s * reach * 0.6), V(0.15 * i - 0.35, -1.15, s * reach), 0.08, SHELL)]), mat, pivot);
        body.add(pivot);
        this.legs.push({ pivot, ph: i * 1.6 + (s > 0 ? 0 : 0.8) });
      }
    }
    this._m = new THREE.Matrix4();
  }

  /** The lamp's beam and its aim-line, drawn here (the hitbox is the Dreadnought's beam obstacle). */
  _buildBeam() {
    const fx = new THREE.Group();
    const geo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).rotateZ(Math.PI / 2).translate(-0.5, 0, 0);
    this.beamCore = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.4, 1.8), fog: false }));
    this.beamGlow = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.aimLine = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    for (const m of [this.beamCore, this.beamGlow, this.aimLine]) { m.frustumCulled = false; m.visible = false; fx.add(m); }
    return fx;
  }

  box(out) {
    out[0] = this.x - FRONT; out[1] = 0.2; out[2] = this.x + 3.0 * S; out[3] = 4.2 * S;
    return out;
  }

  front() {
    return this.x - FRONT;
  }

  title(levelId, n) {
    return `THE TIDEWARDEN ${n > 1 ? `MK-${n}` : ''}`.trim();
  }

  _homeX(home) {
    return Math.max(home.x + 1, 13.5);
  }

  _start(cycle, home) {
    this.hp = this.maxHp = 6 + cycle;
    this.cool = 1.0;
    this.mode = 'idle';
    this.count = 0;
    this.sinceCharge = 0;
    this.last = null;
    this.charge = null;
    this.beam = null;
    this.tilt = 0;
    this.walk = 0;
    this.hx = this._homeX(home);
    this.x = this.hx + 30;
    this.y = 2.4; // what the breath aims at (the model stays on the quay)
    this.root.rotation.set(0, 0, 0);
    this._endBeam();
  }

  reset() {
    super.reset();
    if (this.charge) { this.charge.dead = true; this.charge = null; }
    this._endBeam();
    if (this.aimLine) this.aimLine.visible = false;
    this.mode = 'idle';
    this.tilt = 0;
  }

  _place() {
    this.group.position.set(this.x, 0, 0);
  }

  _enter(k, time, ctx) {
    // it scuttles in sideways up the quay, the lamp swinging
    this.group.rotation.y = ctx.yaw * 0.35;
    this.x = this.hx + 30 * (1 - ease(k));
    this._animate(0.016, time, 1 - k);
  }

  _fightPose(dt, time, ctx) {
    this.hx = this._homeX(ctx.home);
    this.group.rotation.y = ctx.yaw * 0.35;
    if (this.mode === 'charge') {
      const o = this.charge;
      if (o && !o.dead && o.x > -20) this.x = o.x + FRONT - 1;
      else { this.mode = 'recoil'; this.recoilT = 0; this.recoilFrom = this.x; this.flinch = 1; this.charge = null; }
    } else if (this.mode === 'recoil') {
      this.recoilT += dt;
      this.x = this.recoilFrom + (this.hx - this.recoilFrom) * ease(this.recoilT / CHARGE.recoil);
      if (this.recoilT >= CHARGE.recoil) this.mode = 'idle';
    } else {
      this.x = this.hx + Math.sin(time * 0.6) * 0.4 + this.flinch * 0.9;
    }
    // the beam: the tower swings down while a beam is aimed or burning
    const aiming = !!this.beam || this.queue.some((s) => s.kind === 'beam' && s.t < WARN_TIME + 0.3);
    this.tilt += ((aiming ? TILT : 0) - this.tilt) * Math.min(1, dt * 5);
    this._animate(dt, time, this.mode === 'charge' ? 2 : this.mode === 'recoil' ? 1 : 0.4);
  }

  /** Legs scuttle (faster in a charge), claws raise for a charge and snap, the tower swings, a jolt when hit. */
  _animate(dt, time, pace) {
    this.walk += dt * (6 + 10 * pace);
    for (const { pivot, ph } of this.legs) {
      const a = this.walk + ph;
      pivot.rotation.z = 0.22 * Math.sin(a) * Math.min(1, pace + 0.3);
      pivot.rotation.x = 0.1 * Math.max(0, Math.cos(a)) * (pivot.position.z > 0 ? -1 : 1);
    }
    const charging = this.mode === 'charge' || this.queue.some((q) => q.kind === 'smash');
    for (const { g, s } of this.claws) {
      g.rotation.z = (charging ? 0.35 : 0.08 * Math.sin(time * 2 + s)) + (this.queue.some((q) => q.kind === 'missile') ? -0.25 : 0);
      g.rotation.y = s * (charging ? -0.25 : 0);
    }
    this.tower.rotation.z = this.tilt + 0.03 * Math.sin(time * 1.3) - this.flinch * 0.06;
    this.root.rotation.z += ((charging ? -0.08 : 0) + this.flinch * 0.06 - this.root.rotation.z) * Math.min(1, dt * 8);
    this.root.position.y = 0.05 * Math.abs(Math.sin(this.walk));
    const aimed = this.queue.some((q) => q.kind === 'beam');
    this.lampMat.emissiveIntensity = this.state === 'dying' ? Math.max(0, 2.4 - this.t * 2) : 2.4 + (aimed || this.beam ? 3 + 2 * Math.sin(time * 30) : 0.6 * Math.sin(time * 2));
    this.eyeMat.emissiveIntensity = 1.2 + (this.queue.length ? 3 + 2 * Math.sin(time * 30) : 0);
  }

  /** The lamp in world space. */
  _lampWorld() {
    this.group.updateMatrixWorld(true);
    return this.lampMesh.localToWorld(this._lamp.set(0, 0, 0));
  }

  _ready() {
    return this.mode === 'idle' && !this.beam;
  }

  _attack() {
    const rand = this.rand || Math.random;
    const rest = Math.max(0.9, 1.5 - 0.15 * this.cycle) * (this.phase === 2 ? 0.8 : 1);
    let kind;
    if (this.count === 0) kind = 'barnacles'; // opens with something everyone knows
    else if (this.sinceCharge >= 3) kind = 'charge';
    else {
      let total = 0;
      for (const [k, w] of ATTACKS) if (k !== this.last) total += w;
      let r = rand() * total;
      for (const [k, w] of ATTACKS) {
        if (k === this.last) continue;
        if ((r -= w) <= 0) { kind = k; break; }
      }
      kind ||= 'barnacles';
    }
    this.count++;
    this.sinceCharge = kind === 'charge' ? 0 : this.sinceCharge + 1;
    this.last = kind;
    if (kind === 'barnacles') {
      const v = VOLLEYS[Math.floor(rand() * (this.cycle <= 1 ? 4 : VOLLEYS.length))];
      const gap = Math.max(0.78, 0.9 - 0.04 * this.cycle);
      v.forEach((k, i) => this.queue.push({ t: WARN_TIME + i * gap, y: k === 'L' ? MISSILE_LOW : MISSILE_MID, kind: 'missile' }));
      this.cool = WARN_TIME + v.length * gap + rest;
    } else if (kind === 'beam') {
      const n = this.phase === 2 ? 2 : 1;
      for (let i = 0; i < n; i++) this.queue.push({ t: WARN_TIME + i * BEAM2_GAP, y: BEAM_Y, kind: 'beam' });
      this.cool = WARN_TIME + (n - 1) * BEAM2_GAP + BEAM.hold + 0.6 + rest;
    } else {
      this.queue.push({ t: CHARGE.warn, warn: CHARGE.warn, y: 2.2, kind: 'smash' });
      this.cool = CHARGE.warn + rest; // and it waits until it is back (_ready)
    }
  }

  _fire(s, ctx) {
    if (s.kind === 'missile') {
      // a barnacle flicked from the big claw
      ctx.fire(s.y, this.x - 2.9 * S, 1.6 * S);
      this.hold = Math.max(this.hold, 1.1);
    } else if (s.kind === 'beam') {
      this._endBeam();
      this.beam = { t: 0, o: ctx.beam(this.x - FRONT, BEAM_Y) };
      this.hold = 1.0;
    } else if (s.kind === 'smash') {
      this.mode = 'charge';
      this.charge = ctx.ram(this.x - FRONT + 1, CHARGE.speed);
    }
  }

  _endBeam() {
    if (this.beam?.o) this.beam.o.dead = true;
    this.beam = null;
    if (this.beamCore) this.beamCore.visible = this.beamGlow.visible = false;
  }

  _afterUpdate(dt, time) {
    // the beam leaves the lamp and runs down the quay at head height (the lamp comes down to meet it)
    const lamp = this._lampWorld();
    const ox = Math.min(lamp.x, this.x - FRONT + 0.5);
    const aimBeam = this.queue.find((s) => s.kind === 'beam' && s.t < WARN_TIME);
    this.aimLine.visible = !!aimBeam && this.state === 'fight';
    if (this.aimLine.visible) {
      this.aimLine.position.set(ox, BEAM_Y, 0);
      this.aimLine.scale.set(ox - BEAM.reach, 0.03, 0.03);
      this.aimLine.material.opacity = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(time * 28));
    }
    if (this.beam) {
      const b = this.beam;
      b.t += dt;
      const len = Math.min(b.t * BEAM.sweep, ox - BEAM.reach);
      const full = (ox - BEAM.reach) / BEAM.sweep;
      if (b.o) { b.o.x = ox - len; b.o.boxes[0][2] = len; }
      const flick = 0.85 + 0.15 * Math.sin(time * 50);
      this.beamCore.visible = this.beamGlow.visible = true;
      this.beamCore.position.set(ox, BEAM_Y, 0);
      this.beamGlow.position.set(ox, BEAM_Y, 0);
      this.beamCore.scale.set(Math.max(0.01, len), 0.1 * flick, 0.1 * flick);
      this.beamGlow.scale.set(Math.max(0.01, len), 0.36 * flick, 0.36 * flick);
      if (b.t > full + BEAM.hold || this.state !== 'fight') this._endBeam();
    }
  }

  _die() {
    if (this.charge) { this.charge.dead = true; this.charge = null; }
    this._endBeam();
    this.aimLine.visible = false;
    this.mode = 'idle';
  }

  _dying(dt, ctx) {
    // the lamp goes out, the tower topples back, and the crab flips over, legs kicking
    this.x += dt * 3;
    this.tilt = Math.max(-0.9, this.tilt - dt * 1.2);
    this.root.rotation.x = Math.min(Math.PI * 0.85, this.t * 2.0);
    this.root.position.y = Math.sin(Math.min(1, this.t * 1.3) * Math.PI) * 1.1;
    this._animate(dt, this.t, 2);
    if (Math.random() < dt * 12) ctx.smoke(this.x + (Math.random() - 0.5) * 4, 1 + Math.random() * 2);
    if (this.t > 2.2) {
      ctx.blast(this.x, 1.4, 1.8);
      return true;
    }
    return false;
  }
}
