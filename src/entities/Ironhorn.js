// The Ironhorn: Thornwood's boss, an original giant horned beetle that backs up the trail ahead of the
// monster on six legs. A glossy green-black shell with a bronze sheen, a long forked horn on its head, a
// shorter one on its thorax, and amber wings folded under the wing cases. Its attacks, one at a time, each
// telegraphed (BossBase WARN_TIME, the charge CHARGE.warn):
//   thorn volleys flicked from its horn (jump the low ones, duck the high ones, smash to bat them back),
//   a stomp: it buzzes up on its wings and slams down, sending a shockwave along the trail at you (jump;
//     two in phase 2, announced as DOUBLE STOMP),
//   a horn charge down the trail (smash it as it arrives to PARRY: a hit point and a knock-back), on the
//     Dreadnought's ram rules, so the autopilot and the tests already know how to answer it.
// Breath, batted-back thorns and parries all hurt it.
import * as THREE from 'three';
import { BossBase, WARN_TIME, MISSILE_LOW, MISSILE_MID } from './BossBase.js';
import { sweep, mergeLoose, setVertexColor } from '../gfx/geometry.js';

const S = 1.2; // model scale
const HORN = 3.3 * S; // the horn's front, ahead of its centre
const CHARGE = { warn: 1.1, speed: 22, recoil: 1.0 };
const STOMP_GAP = 0.95; // two stomps: a full jump and a landing fit between them
const HOP = 2.2; // how high it rises before a stomp
const VOLLEYS = [['L'], ['M'], ['L', 'M'], ['M', 'L'], ['L', 'M', 'L'], ['M', 'L', 'M']];
const ATTACKS = [['thorns', 3], ['stomp', 2], ['charge', 2]];
const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const SHELL = new THREE.Color(0x14301e), SHEEN = new THREE.Color(0x5e6a2a), DARK = new THREE.Color(0x0c140e);

/** Shell colour: deep green-black, bronze toward the rims and along the top highlight. */
function shellColor(g, rim = 0.6) {
  const p = g.attributes.position;
  g.computeBoundingBox();
  const bb = g.boundingBox, c = new THREE.Color();
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const y = (p.getY(i) - bb.min.y) / Math.max(1e-3, bb.max.y - bb.min.y);
    c.copy(DARK).lerp(SHELL, THREE.MathUtils.smoothstep(y, 0.0, 0.5)).lerp(SHEEN, rim * Math.max(0, 1 - Math.abs(y - 0.55) * 3) * 0.6);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** A horn swept along points, thick at the root and tapering to a point, black-brown to a pale tip. */
function horn(points, r0, segments = 16) {
  const dark = new THREE.Color(0x1c140c), tip = new THREE.Color(0x8a6a40);
  return sweep({
    points, segments, radial: 10, uvScale: [1, 1],
    section: (t, a, out) => { const r = r0 * (1 - 0.85 * t); out.x = Math.sin(a) * r; out.y = Math.cos(a) * r * 1.15; },
    color: (t, a, out) => out.copy(dark).lerp(tip, t * t),
    capStart: true, capEnd: true,
  });
}

/** One leg from the hip (origin), out and up to the knee, then down to the foot; spines along the shin. */
function leg(side, reach, foot) {
  const c = 0x22180f;
  const femur = sweep({
    points: [V(0, 0, 0), V(0, 0.35, side * reach * 0.5), V(0, 0.55, side * reach)],
    segments: 6, radial: 8,
    section: (t, a, out) => { const r = 0.21 * (1 - 0.3 * t); out.x = Math.sin(a) * r; out.y = Math.cos(a) * r * 1.3; },
  });
  const tibia = sweep({
    points: [V(0, 0.55, side * reach), V(foot * 0.4, 0.0, side * (reach + 0.35)), V(foot, -1.0, side * (reach + 0.45))],
    segments: 8, radial: 7,
    section: (t, a, out) => { const r = 0.16 * (1 - 0.55 * t); out.x = Math.sin(a) * r; out.y = Math.cos(a) * r; },
  });
  const parts = [setVertexColor(femur, c), setVertexColor(tibia, c)];
  for (let i = 0; i < 3; i++) {
    const k = 0.25 + i * 0.22;
    const sp = new THREE.ConeGeometry(0.035, 0.22, 4).rotateX(side * -1.2).translate(foot * 0.4 * k * 2, 0.55 - 1.55 * k, side * (reach + 0.4 * k + 0.05));
    parts.push(setVertexColor(sp, 0x3a2a18));
  }
  return mergeLoose(parts);
}

export class Ironhorn extends BossBase {
  constructor(scene) {
    super();
    this.id = 'ironhorn';
    this.noun = 'Ironhorn';
    this.sound = 'wings';
    this.move = 'stomp'; // its phase-2 banner (Game PHASE2)
    this.mat = { color: { set() {} } }; // no livery per level
    this.group = new THREE.Group();
    this.root = new THREE.Group(); // tilts and bobs inside the group
    this.group.add(this.root);
    this._build();
    this.group.visible = false;
    scene.add(this.group);
    this.mode = 'idle'; // idle | charge | recoil
    this.hopY = 0;
    this.buzz = 0;
  }

  _build() {
    const shellMat = (this.shellMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.26, metalness: 0.45 }));
    const legMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.2 });
    this.eyeMat = new THREE.MeshStandardMaterial({ color: 0x120800, emissive: 0xffa030, emissiveIntensity: 1.5, roughness: 0.2 });
    const body = new THREE.Group();
    body.scale.setScalar(S);
    this.root.add(body);
    const add = (g, m = shellMat) => { const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; mesh.receiveShadow = true; body.add(mesh); return mesh; };
    // underside and the thorax shield (pronotum), with the short thorax horn curving forward over the head
    add(shellColor(new THREE.SphereGeometry(1, 28, 14).scale(2.5, 0.75, 1.3).translate(0.6, 1.05, 0), 0.2));
    add(shellColor(new THREE.SphereGeometry(1, 28, 16).scale(1.15, 0.95, 1.35).translate(-1.0, 1.75, 0)));
    add(horn([V(-1.1, 2.55), V(-1.9, 2.95), V(-2.55, 2.75)], 0.26, 10));
    // the head, low and forward, with the long forked horn sweeping up from it
    add(shellColor(new THREE.SphereGeometry(1, 20, 12).scale(0.62, 0.5, 0.68).translate(-2.15, 1.3, 0), 0.3));
    add(horn([V(-2.55, 1.35), V(-3.15, 1.9), V(-3.3, 2.9), V(-3.0, 3.75)], 0.36, 18));
    for (const z of [-0.14, 0.14]) add(horn([V(-3.02, 3.6), V(-2.85, 3.95, z * 1.5), V(-2.75, 4.15, z * 2.6)], 0.1, 6));
    for (const z of [-0.5, 0.5]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), this.eyeMat);
      eye.position.set(-2.5, 1.42, z);
      body.add(eye);
      add(setVertexColor(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(-2.6, 1.2, z * 0.8), V(-2.95, 1.05, z * 1.3), V(-3.05, 1.25, z * 1.6)]), 6, 0.03, 5), 0x3a2a18), legMat);
    }
    // the wing cases (elytra): two domed halves with a seam, hinged at the front so they can lift
    this.elytra = [];
    for (const s of [1, -1]) {
      const g = new THREE.SphereGeometry(1, 28, 14, s > 0 ? 0 : Math.PI, Math.PI, 0, Math.PI * 0.62);
      g.scale(2.35, 1.25, 1.42).translate(1.05, 0, s * 0.03); // the dome's centre, behind the hinge
      shellColor(g, 0.9);
      const pivot = new THREE.Group();
      pivot.position.set(-0.15, 1.55, 0); // the hinge, just behind the thorax shield
      const m = new THREE.Mesh(g, shellMat);
      m.castShadow = true;
      pivot.add(m);
      body.add(pivot);
      this.elytra.push({ pivot, s });
    }
    // hind wings: amber membranes folded away, opened and buzzing when it rises
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0);
    wingShape.quadraticCurveTo(1.4, 0.5, 3.2, 0.35);
    wingShape.quadraticCurveTo(2.2, -0.45, 0, -0.25);
    const wingMat = new THREE.MeshStandardMaterial({ color: 0xc89a50, roughness: 0.3, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
    this.wings = [];
    for (const s of [1, -1]) {
      const w = new THREE.Mesh(new THREE.ShapeGeometry(wingShape, 8).rotateX(Math.PI / 2), wingMat);
      w.position.set(0.1, 2.3, s * 0.3);
      w.scale.set(1, 1, s);
      body.add(w);
      this.wings.push({ w, s });
    }
    // six legs: a tripod gait (front and back on one side with the middle on the other)
    this.legs = [];
    [[-1.3, 0], [0.2, 1], [1.5, 0]].forEach(([x, ph], i) => {
      for (const s of [1, -1]) {
        const pivot = new THREE.Group();
        pivot.position.set(x, 1.05, s * 0.95);
        const m = new THREE.Mesh(leg(s, 1.0 + i * 0.1, i === 0 ? -0.5 : i === 2 ? 0.5 : 0), legMat);
        m.castShadow = true;
        pivot.add(m);
        body.add(pivot);
        this.legs.push({ pivot, ph: (ph + (s > 0 ? 0 : 1)) % 2 });
      }
    });
  }

  box(out) {
    out[0] = this.x - HORN; out[1] = 0.2 + this.hopY; out[2] = this.x + 3.2 * S; out[3] = 3.4 * S + this.hopY;
    return out;
  }

  front() {
    return this.x - HORN;
  }

  title(levelId, n) {
    return `THE IRONHORN ${n > 1 ? `MK-${n}` : ''}`.trim();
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
    this.hopY = 0;
    this.buzz = 0;
    this.walk = 0;
    this.hx = this._homeX(home);
    this.x = this.hx + 30;
    this.y = 2.4; // what the breath aims at (the model stays on the trail)
    this.root.rotation.set(0, 0, 0);
  }

  reset() {
    super.reset();
    if (this.charge) { this.charge.dead = true; this.charge = null; }
    this.mode = 'idle';
    this.hopY = 0;
  }

  _place() {
    this.group.position.set(this.x, this.hopY, 0);
  }

  _enter(k, time, ctx) {
    // it scuttles in backwards up the trail
    this.group.rotation.y = ctx.yaw * 0.35;
    this.x = this.hx + 30 * (1 - ease(k));
    this._animate(0.016, time, ctx, 1 - k);
  }

  _fightPose(dt, time, ctx) {
    this.hx = this._homeX(ctx.home);
    this.group.rotation.y = ctx.yaw * 0.35;
    const stomp = this.queue.find((s) => s.kind === 'shock');
    if (this.mode === 'charge') {
      const o = this.charge;
      if (o && !o.dead && o.x > -20) this.x = o.x + HORN - 1;
      else { this.mode = 'recoil'; this.recoilT = 0; this.recoilFrom = this.x; this.flinch = 1; this.charge = null; }
    } else if (this.mode === 'recoil') {
      this.recoilT += dt;
      this.x = this.recoilFrom + (this.hx - this.recoilFrom) * ease(this.recoilT / CHARGE.recoil);
      if (this.recoilT >= CHARGE.recoil) this.mode = 'idle';
    } else {
      this.x = this.hx + Math.sin(time * 0.6) * 0.4 + this.flinch * 0.9;
    }
    // a stomp: it rises on buzzing wings while the stomp is aimed, and drops onto the trail as it fires
    const want = stomp && stomp.t < WARN_TIME ? HOP * ease(1 - stomp.t / WARN_TIME) : 0;
    this.hopY += (want - this.hopY) * Math.min(1, dt * (want > this.hopY ? 5 : 22));
    this.buzz += ((stomp ? 1 : 0) - this.buzz) * Math.min(1, dt * 8);
    this._animate(dt, time, ctx, this.mode === 'charge' ? 2 : this.mode === 'recoil' ? 1 : 0.4);
  }

  /** Legs scuttle (faster when it charges), the wing cases lift and the wings buzz while it hovers. */
  _animate(dt, time, ctx, pace) {
    this.walk += dt * (6 + 10 * pace);
    for (const { pivot, ph } of this.legs) {
      const a = this.walk + ph * Math.PI;
      pivot.rotation.y = 0.35 * Math.sin(a) * Math.min(1, pace + 0.3);
      pivot.rotation.x = 0.12 * Math.max(0, Math.cos(a)) * (pivot.position.z > 0 ? -1 : 1);
    }
    const open = Math.max(this.buzz, this.state === 'dying' ? 1 : 0);
    for (const { pivot, s } of this.elytra) { pivot.rotation.z = 0.55 * open; pivot.rotation.x = -s * 0.35 * open; }
    for (const { w, s } of this.wings) {
      w.visible = open > 0.05;
      w.scale.x = Math.max(0.05, open);
      w.rotation.x = s * (0.15 + 0.5 * open * Math.sin(time * 70));
    }
    const charging = this.mode === 'charge' || this.queue.some((q) => q.kind === 'smash');
    // the head dips for a charge; a jolt when it is hit
    this.root.rotation.z += ((charging ? -0.12 : 0) + this.flinch * 0.08 - this.root.rotation.z) * Math.min(1, dt * 8);
    this.root.position.y = 0.04 * Math.abs(Math.sin(this.walk));
    this.eyeMat.emissiveIntensity = 1.5 + (this.queue.length ? 4 + 2 * Math.sin(time * 30) : 0);
  }

  _ready() {
    return this.mode === 'idle';
  }

  _attack() {
    const rand = this.rand || Math.random;
    const rest = Math.max(0.9, 1.5 - 0.15 * this.cycle) * (this.phase === 2 ? 0.8 : 1);
    let kind;
    if (this.count === 0) kind = 'thorns'; // opens with something everyone knows
    else if (this.sinceCharge >= 3) kind = 'charge';
    else {
      let total = 0;
      for (const [k, w] of ATTACKS) if (k !== this.last) total += w;
      let r = rand() * total;
      for (const [k, w] of ATTACKS) {
        if (k === this.last) continue;
        if ((r -= w) <= 0) { kind = k; break; }
      }
      kind ||= 'thorns';
    }
    this.count++;
    this.sinceCharge = kind === 'charge' ? 0 : this.sinceCharge + 1;
    this.last = kind;
    if (kind === 'thorns') {
      const v = VOLLEYS[Math.floor(rand() * (this.cycle <= 1 ? 4 : VOLLEYS.length))];
      const gap = Math.max(0.78, 0.9 - 0.04 * this.cycle);
      v.forEach((k, i) => this.queue.push({ t: WARN_TIME + i * gap, y: k === 'L' ? MISSILE_LOW : MISSILE_MID, kind: 'missile' }));
      this.cool = WARN_TIME + v.length * gap + rest;
    } else if (kind === 'stomp') {
      const n = this.phase === 2 ? 2 : 1;
      for (let i = 0; i < n; i++) this.queue.push({ t: WARN_TIME + i * STOMP_GAP, y: 0.3, kind: 'shock' });
      this.cool = WARN_TIME + (n - 1) * STOMP_GAP + 0.7 + rest;
    } else {
      this.queue.push({ t: CHARGE.warn, warn: CHARGE.warn, y: 2.2, kind: 'smash' });
      this.cool = CHARGE.warn + rest; // and it waits until it is back (_ready)
    }
  }

  _fire(s, ctx) {
    if (s.kind === 'missile') {
      // a thorn flicked from the horn's fork
      ctx.fire(s.y, this.x - 3.0 * S, 4.0 * S + this.hopY);
      this.root.rotation.z = 0.1;
      this.hold = Math.max(this.hold, 1.1);
    } else if (s.kind === 'shock') {
      this.hopY = 0; // it slams down
      ctx.shock(this.x - HORN - 0.4, this.x - 4.5 * S, 0.6);
      this.hold = 1.1;
    } else if (s.kind === 'smash') {
      this.mode = 'charge';
      this.charge = ctx.ram(this.x - HORN + 1, CHARGE.speed);
    }
  }

  _die() {
    if (this.charge) { this.charge.dead = true; this.charge = null; }
    this.mode = 'idle';
    this.hopY = 0;
  }

  _dying(dt, ctx) {
    // it rolls onto its back, legs kicking, smoking, and the shell bursts
    this.x += dt * 3;
    this.root.rotation.x = Math.min(Math.PI * 0.9, this.t * 2.2);
    this.root.position.y = Math.sin(Math.min(1, this.t * 1.4) * Math.PI) * 1.2;
    this._animate(dt, this.t, ctx, 2);
    if (Math.random() < dt * 12) ctx.smoke(this.x + (Math.random() - 0.5) * 4, 1 + Math.random() * 2);
    if (this.t > 2.2) {
      ctx.blast(this.x, 1.4, 1.8);
      return true;
    }
    return false;
  }
}
