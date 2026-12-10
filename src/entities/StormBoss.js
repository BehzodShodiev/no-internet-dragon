// The Volcano Fortress's second boss: a wild Storm Wing, larger and darker than the playable one, that sweeps in
// out of the storm clouds over the fortress. It uses the playable Storm Wing's model (StormWing.js) at 1.4x scale in
// a storm-dark livery with violet lightning in its wing veins. Its attacks, one at a time, each telegraphed:
//   lightning volleys from its beak (jump the low bolts, duck the high ones, smash to bat them back),
//   a sonic boom it slams into the ground, rolling along the track at you (jump; two in phase 2),
//   a dive: it swoops down onto the track and charges (smash it as it arrives to PARRY: a hit point and a knock-back,
//   on the Dreadnought's ram rules, so the autopilot and the tests already know how to answer it).
// Breath, batted-back bolts and parries all hurt it.
import { BossBase, WARN_TIME, MISSILE_LOW, MISSILE_MID } from './BossBase.js';
import { StormWing } from './StormWing.js';

const S = 1.25; // model scale
const VOLLEYS = [['L'], ['M'], ['L', 'M'], ['M', 'L'], ['L', 'M', 'L'], ['M', 'L', 'M']];
const ATTACKS = [['bolts', 3], ['boom', 2], ['dive', 2]];
const DIVE = { warn: 1.1, speed: 22, recoil: 1.0, y: 1.6 };
const BOOM_GAP = 0.95;
const LOOK = {
  // a darker storm: slate-black hide and wings, violet lightning, white-hot eyes
  skin: [0.55, 0.55, 0.7], plate: [0.55, 0.5, 0.75], glow: 0xc47aff, eye: 0xf4f0ff, hitX: 1,
};
const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const easeIn = (t) => t * t;

export class StormBoss extends BossBase {
  constructor(scene) {
    super();
    this.id = 'stormwing';
    this.noun = 'storm wing';
    this.sound = 'wings';
    this.model = new StormWing('std');
    this.model.setSkin(LOOK);
    this.group = this.model.group;
    this.group.scale.setScalar(this.group.scale.x * S);
    this.group.visible = false;
    this.mat = { color: { set() {} } }; // no livery per level (the gunship's has one)
    scene.add(this.group);
    this.mode = 'idle'; // idle | dive | recoil
    this.move = 'storm'; // its phase-2 banner (Game PHASE2)
    this._st = { speed: 14, grounded: false, vy: 0, ducking: false, running: true, dead: false, roar: 0, breath: 0, bite: 0, glide: true };
  }

  box(out) {
    out[0] = this.x - 2.2; out[1] = this.y - 1.4; out[2] = this.x + 2.2; out[3] = this.y + 1.6;
    return out;
  }

  front() {
    return this.x - 2.2;
  }

  title(levelId, n) {
    return `WILD STORM WING ${n > 1 ? `MK-${n}` : ''}`.trim();
  }

  _homeX(home) {
    return home.x + 1.5;
  }

  _start(cycle, home) {
    this.hp = this.maxHp = 6 + cycle;
    this.cool = 1.0;
    this.mode = 'idle';
    this.count = 0;
    this.sinceDive = 0;
    this.last = null;
    this.dive = null;
    this.hx = this._homeX(home);
    this.hy = home.y - 1.6; // its wings rise well above its body: this keeps them on screen in 2D
    this.x = this.hx + 26;
    this.y = this.hy + 9;
    this.group.rotation.set(0, Math.PI, 0); // it faces the monster
  }

  reset() {
    super.reset();
    if (this.dive) { this.dive.dead = true; this.dive = null; }
    this.mode = 'idle';
  }

  _enter(k, time, ctx) {
    // a long swoop down out of the clouds
    this.x = this.hx + 26 * (1 - ease(k));
    this.y = this.hy + 9 * (1 - ease(k)) + Math.sin(time * 2) * 0.3;
    this._animate(ctx, 0.016, 0);
  }

  _fightPose(dt, time, ctx) {
    this.hx = this._homeX(ctx.home);
    this.hy = ctx.home.y - 1.6;
    if (this.mode === 'dive') {
      const o = this.dive;
      if (o && !o.dead && o.x > -20) {
        this.x = o.x + 1.2;
        this.y += (DIVE.y + 1.0 - this.y) * Math.min(1, dt * 10);
      } else { this.mode = 'recoil'; this.recoilT = 0; this.from = [this.x, this.y]; this.flinch = 1; this.dive = null; }
    } else if (this.mode === 'recoil') {
      this.recoilT += dt;
      const k = ease(this.recoilT / DIVE.recoil);
      this.x = this.from[0] + (this.hx - this.from[0]) * k;
      this.y = this.from[1] + (this.hy - this.from[1]) * k;
      if (this.recoilT >= DIVE.recoil) this.mode = 'idle';
    } else {
      // it circles on the spot: a slow figure of eight, lifting as it winds up
      const diving = this.queue.some((s) => s.kind === 'smash');
      this.x = this.hx + Math.sin(time * 0.9) * 0.8 + this.flinch * 1.2;
      this.y = this.hy + Math.sin(time * 1.8) * 0.45 + (diving ? 1.2 : 0);
    }
    this._animate(ctx, dt, this.queue.length ? 1 : 0);
  }

  /** The model flaps and glides like the playable Storm Wing; it screams (beak open) while aiming. */
  _animate(ctx, dt, aiming) {
    const st = this._st;
    st.speed = ctx.speed || 14;
    st.roar = aiming ? 1 : 0;
    st.glide = this.mode !== 'idle';
    st.dead = this.state === 'dying';
    st.vy = this.mode === 'dive' ? -6 : 0;
    this.model.update(dt, st);
    this.group.rotation.z = this.mode === 'dive' ? -0.25 : this.flinch * 0.2;
  }

  _ready() {
    return this.mode === 'idle';
  }

  _attack() {
    const rand = this.rand || Math.random;
    const rest = Math.max(0.9, 1.5 - 0.15 * this.cycle) * (this.phase === 2 ? 0.8 : 1);
    let kind;
    if (this.count === 0) kind = 'bolts';
    else if (this.sinceDive >= 3) kind = 'dive';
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
    this.sinceDive = kind === 'dive' ? 0 : this.sinceDive + 1;
    this.last = kind;
    if (kind === 'bolts') {
      const v = VOLLEYS[Math.floor(rand() * (this.cycle <= 1 ? 4 : VOLLEYS.length))];
      const gap = Math.max(0.78, 0.9 - 0.04 * this.cycle);
      v.forEach((k, i) => this.queue.push({ t: WARN_TIME + i * gap, y: k === 'L' ? MISSILE_LOW : MISSILE_MID, kind: 'missile' }));
      this.cool = WARN_TIME + v.length * gap + rest;
    } else if (kind === 'boom') {
      const n = this.phase === 2 ? 2 : 1;
      for (let i = 0; i < n; i++) this.queue.push({ t: WARN_TIME + i * BOOM_GAP, y: 0.3, kind: 'shock' });
      this.cool = WARN_TIME + (n - 1) * BOOM_GAP + 0.7 + rest;
    } else {
      this.queue.push({ t: DIVE.warn, warn: DIVE.warn, y: 2.2, kind: 'smash' });
      this.cool = DIVE.warn + rest; // and it waits until it is back aloft (_ready)
    }
  }

  _fire(s, ctx) {
    if (s.kind === 'missile') {
      ctx.fire(s.y, this.x - 1.6, this.y);
      // nothing else is aimed until this bolt has arrived (a duck mid-jump would be a fast-fall)
      this.hold = Math.max(this.hold, 1.1);
    } else if (s.kind === 'shock') {
      ctx.shock(this.x - 4, this.x - 3, 0.6);
      this.hold = 1.1;
    } else if (s.kind === 'smash') {
      this.mode = 'dive';
      this.dive = ctx.ram(this.x - 1.5, DIVE.speed);
    }
  }

  _die() {
    if (this.dive) { this.dive.dead = true; this.dive = null; }
    this.mode = 'idle';
    this.fallV = 0;
  }

  _dying(dt, ctx) {
    // it tumbles out of the sky, trailing smoke, and hits the ground beyond the track
    this.fallV += 12 * dt;
    this.y -= this.fallV * dt;
    this.x += dt * 4;
    this.group.rotation.z += dt * 2.2;
    this._animate(ctx, dt, 0);
    if (Math.random() < dt * 14) ctx.smoke(this.x + (Math.random() - 0.5) * 2, this.y);
    if (this.y < 0.5 || this.t > 3) {
      ctx.blast(this.x, 0.8, 1.8);
      return true;
    }
    return false;
  }

  _place() {
    this.group.position.set(this.x, this.y, 0);
  }
}
