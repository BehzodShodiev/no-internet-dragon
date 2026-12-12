// The Lanternmaw: Lantern Hollow's boss, an original colossal toad that hunts by the light of the glowing lure on a stalk
// over its head, like an anglerfish. A mossy back sprouting glowing mushrooms, luminous spots, a pale belly, a mouth as
// wide as its body. It squats on the trail ahead of the monster. Its attacks, one at a time, each telegraphed
// (BossBase WARN_TIME, the lunge LUNGE.warn):
//   spore volleys spat from its mouth (jump the low ones, duck the high ones, smash to bat them back),
//   a lunge down the trail, mouth open and tongue out (smash it as it arrives to PARRY: a hit point and a knock-back),
//     on the Dreadnought's ram rules (its whole body rides the ram, which stands as tall as it does),
//   spore bombs lobbed from its lure onto the trail ahead (the gunship's mine flow with Lantern Hollow's spore pod:
//     jump the spores; two in phase 2, SPORE BARRAGE).
// Breath, batted-back spores and parries all hurt it.
import * as THREE from 'three';
import { BossBase, WARN_TIME, MISSILE_LOW, MISSILE_MID } from './BossBase.js';
import { mergeLoose, setVertexColor } from '../gfx/geometry.js';
import { createNoise } from '../gfx/noise.js';
import { buildMushroom, glowMaterial, GLOW } from '../world/Hollow.js';

const S = 1.2; // model scale
const FRONT = 2.9 * S; // its lips, ahead of its centre
const LUNGE = { warn: 1.1, speed: 22, recoil: 1.0 };
const DROP_GAP = 0.95; // two bombs: a full jump and a landing fit between their spores
const DROP_CLEAR = 2.1; // after the last bomb, nothing else is aimed until its spores have passed
const VOLLEYS = [['L'], ['M'], ['L', 'M'], ['M', 'L'], ['L', 'M', 'L'], ['M', 'L', 'M']];
const ATTACKS = [['spores', 3], ['lunge', 2], ['bombs', 2]];
const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const part = (g, color, x = 0, y = 0, z = 0) => setVertexColor(g.translate(x, y, z), color);

export class Lanternmaw extends BossBase {
  constructor(scene) {
    super();
    this.id = 'lanternmaw';
    this.noun = 'Lanternmaw';
    this.sound = 'treads';
    this.move = 'spores'; // its phase-2 banner (Game PHASE2)
    this.mat = { color: { set() {} } }; // no livery per level
    this.group = new THREE.Group();
    this.root = new THREE.Group(); // squashes and tilts inside the group
    this.group.add(this.root);
    this._build();
    this.group.visible = false;
    scene.add(this.group);
    this.mode = 'idle'; // idle | lunge | recoil
    this._v = new THREE.Vector3();
  }

  _build() {
    const noise = createNoise(1919);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.02 });
    // the same moonlit rim as Lantern Hollow's obstacles, so it reads against the dark
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float lRim = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.5);
        totalEmissiveRadiance += vec3(0.45, 0.6, 1.0) * lRim * 0.8 + diffuseColor.rgb * 0.25;`);
    };
    mat.customProgramCacheKey = () => 'hollow-rim';
    this.glowMat = glowMaterial(1.6);
    this.eyeMat = new THREE.MeshStandardMaterial({ color: 0x140a00, emissive: 0xffb030, emissiveIntensity: 1.6, roughness: 0.2 });
    this.lureMat = new THREE.MeshStandardMaterial({ color: 0x203040, emissive: 0xb8f8ff, emissiveIntensity: 3, roughness: 0.3 });
    this.tongueMat = new THREE.MeshStandardMaterial({ color: 0xc04080, emissive: 0xff4fa8, emissiveIntensity: 0.8, roughness: 0.4 });
    const body = (this.body = new THREE.Group());
    body.scale.setScalar(S);
    this.root.add(body);
    const add = (g, m = mat, parent = body) => { const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
    // the body: a broad squat dome, mossy and warty on top, pale underneath, widest at the mouth
    const bg = new THREE.SphereGeometry(1, 32, 18);
    const p = bg.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const wart = 1 + 0.05 * Math.max(0, noise.noise3(x * 9, y * 9, z * 9)) + 0.04 * noise.noise3(x * 3, y * 3, z * 3);
      const front = Math.max(0, -x); // the front is wider and flatter: the mouth
      p.setXYZ(i, x * 2.5 * wart, y * (y > 0 ? 1.35 : 0.8) * wart * (1 - 0.15 * front), z * 2.0 * wart * (1 + 0.12 * front));
      c.set(y < -0.2 ? 0xd8c8a0 : 0x3a5a3a).multiplyScalar(0.7 + 0.35 * (0.5 + 0.5 * noise.noise3(x * 4, y * 4, z * 4)));
      if (y > 0.3) c.lerp(new THREE.Color(0x2a4430), 0.4 * (0.5 + 0.5 * noise.noise3(x * 2, 3, z * 2))); // moss
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    bg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    bg.computeVertexNormals();
    add(bg.translate(0, 1.45, 0));
    // the mouth: a dark seam round the front, lips a little paler
    add(part(new THREE.TorusGeometry(1.0, 0.07, 6, 24, Math.PI).rotateY(Math.PI / 2).scale(1, 0.5, 1.95), 0x10140e, -1.9, 1.2, 0));
    // eyes: big domes on top of the head, glowing amber
    for (const z of [-0.85, 0.85]) {
      add(part(new THREE.SphereGeometry(0.42, 16, 10), 0x3a5a3a, -1.35, 2.55, z));
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), this.eyeMat);
      eye.position.set(-1.6, 2.62, z * 1.05);
      body.add(eye);
    }
    // luminous spots along its back and flanks
    const spots = [];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 * 3.1, t = (i % 9) / 9;
      spots.push(part(new THREE.SphereGeometry(0.09 + 0.05 * (i % 3), 6, 4), GLOW[i % 3 === 0 ? 0 : i % 3 === 1 ? 2 : 3], -1.5 + t * 3.6, 2.1 + 0.55 * Math.sin(t * Math.PI), Math.sin(a) * 1.4));
    }
    add(mergeLoose(spots), this.glowMat);
    // mushrooms growing out of the moss on its back
    [[0.6, 0.55, 2.9, 91], [1.2, -0.6, 2.6, 92], [-0.2, -0.3, 2.8, 93], [1.7, 0.2, 2.2, 94]].forEach(([x, z, y, seed], i) => {
      const m = buildMushroom(seed, 1.1 - 0.15 * i, 10);
      add(m.body.clone().translate(x, y - 0.1, z));
      add(m.glow.clone().translate(x, y - 0.1, z), this.glowMat);
    });
    // legs: folded haunches behind, short splayed forelegs
    for (const z of [-1.5, 1.5]) {
      add(part(new THREE.SphereGeometry(1, 16, 10).scale(0.9, 0.75, 0.55), 0x3a5a3a, 1.3, 0.75, z));
      add(part(new THREE.SphereGeometry(1, 12, 8).scale(0.75, 0.18, 0.42), 0x34503a, 0.4, 0.12, z * 1.1));
      add(part(new THREE.CylinderGeometry(0.22, 0.28, 0.9, 8), 0x3a5a3a, -1.3, 0.45, z * 0.85));
      add(part(new THREE.SphereGeometry(1, 10, 6).scale(0.45, 0.12, 0.38), 0x34503a, -1.5, 0.1, z * 0.9));
    }
    // the lure: a stalk curving up from the forehead and out over the mouth, a glowing bulb at its tip
    const stalk = new THREE.Group();
    stalk.position.set(-1.1, 2.75, 0);
    body.add(stalk);
    const pts = [V(0, 0), V(-0.3, 0.9), V(-1.0, 1.55), V(-1.85, 1.6), V(-2.25, 1.15)];
    add(setVertexColor(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.08, 6), 0x2e4430), mat, stalk);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), this.lureMat);
    bulb.position.set(-2.25, 0.95, 0);
    stalk.add(bulb);
    this.stalk = stalk;
    this.bulb = bulb;
    // the tongue: hidden in the mouth until it lunges, then it flicks out ahead of it
    const tg = mergeLoose([new THREE.CylinderGeometry(0.2, 0.28, 1.4, 10, 1).rotateZ(Math.PI / 2).translate(-0.7, 0, 0), new THREE.SphereGeometry(0.38, 14, 10).scale(1.2, 0.8, 1).translate(-1.4, 0, 0)]);
    this.tongue = new THREE.Mesh(tg, this.tongueMat);
    this.tongue.position.set(-2.4, 1.05, 0);
    this.tongue.visible = false;
    body.add(this.tongue);
  }

  box(out) {
    out[0] = this.x - FRONT; out[1] = 0.2; out[2] = this.x + 2.6 * S; out[3] = 3.6 * S;
    return out;
  }

  front() {
    return this.x - FRONT;
  }

  title(levelId, n) {
    return `THE LANTERNMAW ${n > 1 ? `MK-${n}` : ''}`.trim();
  }

  _homeX(home) {
    return Math.max(home.x + 1, 13.5);
  }

  _start(cycle, home) {
    this.hp = this.maxHp = 6 + cycle;
    this.cool = 1.0;
    this.mode = 'idle';
    this.count = 0;
    this.sinceLunge = 0;
    this.last = null;
    this.ram = null;
    this.squash = 0;
    this.hx = this._homeX(home);
    this.x = this.hx + 30;
    this.y = 2.4; // what the breath aims at (the model sits on the trail)
    this.root.rotation.set(0, 0, 0);
    this.tongue.visible = false;
  }

  reset() {
    super.reset();
    if (this.ram) { this.ram.dead = true; this.ram = null; }
    this.mode = 'idle';
    if (this.tongue) this.tongue.visible = false;
  }

  _place() {
    this.group.position.set(this.x, 0, 0);
  }

  _enter(k, time, ctx) {
    // it comes in in great hops up the trail
    this.group.rotation.y = ctx.yaw * 0.35;
    this.x = this.hx + 30 * (1 - ease(k));
    this._animate(0.016, time);
    this.root.position.y = 1.6 * Math.abs(Math.sin(k * Math.PI * 3)) * (1 - k);
  }

  _fightPose(dt, time, ctx) {
    this.hx = this._homeX(ctx.home);
    this.group.rotation.y = ctx.yaw * 0.35;
    if (this.mode === 'lunge') {
      const o = this.ram;
      if (o && !o.dead && o.x > -20) this.x = o.x + FRONT - 1;
      else { this.mode = 'recoil'; this.recoilT = 0; this.recoilFrom = this.x; this.flinch = 1; this.ram = null; }
    } else if (this.mode === 'recoil') {
      this.recoilT += dt;
      this.x = this.recoilFrom + (this.hx - this.recoilFrom) * ease(this.recoilT / LUNGE.recoil);
      if (this.recoilT >= LUNGE.recoil) this.mode = 'idle';
    } else {
      this.x = this.hx + Math.sin(time * 0.5) * 0.3 + this.flinch * 0.9;
    }
    const lunge = this.queue.find((s) => s.kind === 'smash');
    const want = lunge ? 0.25 * ease(1 - lunge.t / LUNGE.warn) : 0; // it rears back before it lunges
    this.squash += (want - this.squash) * Math.min(1, dt * 8);
    this._animate(dt, time);
  }

  _animate(dt, time) {
    // breathing (the throat swells), the lure swaying and pulsing, a jolt when it is hit
    const breathe = 0.5 + 0.5 * Math.sin(time * 2.2);
    this.body.scale.set(S * (1 + 0.02 * breathe), S * (1 - this.squash * 0.25 + 0.03 * breathe), S * (1 + 0.03 * breathe));
    this.root.rotation.z = this.squash * 0.25 - this.flinch * 0.08;
    this.stalk.rotation.z = 0.1 * Math.sin(time * 1.3) + (this.queue.some((q) => q.kind === 'mine') ? -0.35 : 0);
    this.stalk.rotation.x = 0.12 * Math.sin(time * 0.9);
    const aimed = this.queue.length > 0;
    this.lureMat.emissiveIntensity = this.state === 'dying' ? Math.max(0, 3 - this.t * 2) : 3 + (aimed ? 2.5 * (0.5 + 0.5 * Math.sin(time * 26)) : 0.8 * Math.sin(time * 2));
    this.eyeMat.emissiveIntensity = 1.6 + (aimed ? 3 : 0);
    // the tongue flicks out while it lunges, mouth open
    this.tongue.visible = this.mode === 'lunge';
    if (this.tongue.visible) this.tongue.scale.x = 0.7 + 0.3 * Math.abs(Math.sin(time * 9));
    this.root.position.y = this.mode === 'lunge' ? 0.25 * Math.abs(Math.sin(time * 8)) : 0;
  }

  _ready() {
    return this.mode === 'idle';
  }

  _attack() {
    const rand = this.rand || Math.random;
    const rest = Math.max(0.9, 1.5 - 0.15 * this.cycle) * (this.phase === 2 ? 0.8 : 1);
    let kind;
    if (this.count === 0) kind = 'spores'; // opens with something everyone knows
    else if (this.sinceLunge >= 3) kind = 'lunge';
    else {
      let total = 0;
      for (const [k, w] of ATTACKS) if (k !== this.last) total += w;
      let r = rand() * total;
      for (const [k, w] of ATTACKS) {
        if (k === this.last) continue;
        if ((r -= w) <= 0) { kind = k; break; }
      }
      kind ||= 'spores';
    }
    this.count++;
    this.sinceLunge = kind === 'lunge' ? 0 : this.sinceLunge + 1;
    this.last = kind;
    if (kind === 'spores') {
      const v = VOLLEYS[Math.floor(rand() * (this.cycle <= 1 ? 4 : VOLLEYS.length))];
      const gap = Math.max(0.78, 0.9 - 0.04 * this.cycle);
      v.forEach((k, i) => this.queue.push({ t: WARN_TIME + i * gap, y: k === 'L' ? MISSILE_LOW : MISSILE_MID, kind: 'missile' }));
      this.cool = WARN_TIME + v.length * gap + rest;
    } else if (kind === 'lunge') {
      this.queue.push({ t: LUNGE.warn, warn: LUNGE.warn, y: 2.2, kind: 'smash' });
      this.cool = LUNGE.warn + rest; // and it waits until it is back (_ready)
    } else {
      const n = this.phase === 2 ? 2 : 1;
      for (let i = 0; i < n; i++) this.queue.push({ t: WARN_TIME + i * DROP_GAP, y: 0.4, kind: 'mine' });
      this.cool = WARN_TIME + (n - 1) * DROP_GAP + DROP_CLEAR;
    }
  }

  _fire(s, ctx) {
    if (s.kind === 'missile') {
      ctx.fire(s.y, this.x - FRONT + 0.3, 1.5 * S);
      this.hold = Math.max(this.hold, 1.1);
    } else if (s.kind === 'smash') {
      this.mode = 'lunge';
      this.squash = 0;
      this.ram = ctx.ram(this.x - FRONT + 1, LUNGE.speed);
    } else if (s.kind === 'mine') {
      this.bulb.getWorldPosition(this._v);
      ctx.drop(this._v.x, this._v.y, 'sporepod');
      this.hold = DROP_CLEAR;
    }
  }

  _die() {
    if (this.ram) { this.ram.dead = true; this.ram = null; }
    this.mode = 'idle';
    this.tongue.visible = false;
  }

  _dying(dt, ctx) {
    // the lure goes out, it deflates and rolls over, and bursts in a cloud of spores
    this.x += dt * 2;
    this.body.scale.y = S * Math.max(0.4, 1 - this.t * 0.3);
    this.root.rotation.x = Math.min(Math.PI * 0.6, this.t * 1.4);
    this.stalk.rotation.z = -Math.min(1.2, this.t);
    if (Math.random() < dt * 12) ctx.smoke(this.x + (Math.random() - 0.5) * 4, 1 + Math.random() * 2);
    if (this.t > 2.2) {
      ctx.blast(this.x, 1.4, 1.8);
      return true;
    }
    return false;
  }
}
