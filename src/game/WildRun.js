// The Wild Run: the main mode. Three hearts, a power every world, and the player picks the way.
//
//   first world: run -> choose 1 of 3 powers -> run -> boss
//   then, again and again: choose 1 of 3 cards (a world and a power) -> run -> run -> boss
// A beaten boss gives every lost heart back.
//
// This file is the rules only (no three.js, no page), so tools/wildtest.mjs can check them in Node. Game.js
// applies them: hearts in _hurt, powers through has(), the choice in _openChoice / _choose.
//
// Everything a run offers comes from its seed and from the choices made so far: offer n draws from its own stream
// (hash32(seed, 5000 + n)), the start world from hash32(seed, 4999). Rewards are never random: the cards are shown,
// and the player picks.
import { LEVELS } from './Stages.js';
import { WEEK } from './Week.js';
import { mulberry32, hash32 } from '../gfx/noise.js';

export const WILD = {
  hearts: 3,
  healWorlds: 7, // no hearts come back once this many worlds are behind you, so every run ends
  startSpeed: 14, // base pace at the start (a classic run: 11)
  capBase: 16.5, capStep: 1.5, capMax: 28, // the pace cap of each world, before the world's own (softened) factor
  paceShare: 0.4, // how much of a level's pace factor counts here (the worlds are met in any order)
  ease: [1.4, 1.35, 1.25, 1.12, 1], // room between obstacles, by world (the last value from there on; never below 1)
  hurtTime: 1.6, // seconds of safety after a hit
  resumeGrace: 1.0, // and after a choice, while the world starts moving again
  rush: 2.6, // seconds of Crystal Rush that open a new world
  lock: 0.4, // seconds a choice ignores input after it opens
  first: [140, 170], // distance points of the two stretches before the boss: the first world...
  later: [150, 190], // ...and every later one
  bossHp: [3, 4, 4, 5, 5, 6, 6, 7], // by world
  bossCharge: 1.5, // the breath refills this much faster in a boss fight (and starts it full)
  rageShare: 0.7, // crystals for Kaiju Rage, as a share of the level's
  stars: [1, 1, 1.5, 2], // points by the world's stars
  bonus: 1000, // a card's points when no power is left to offer (times the combo and the world, like all points)
  desertRuns: 3, // a player's first runs start in the Desert
  xpDist: 10, xpBoss: 30, xpWorld: 20,
};

/**
 * The powers. The first seven are the monsters' own abilities (Traits.js ids), which any monster can take here.
 * level: the Kaiju Level that adds it to the cards (1: from the start). not: powers it makes no sense with.
 * tint: its shard and icon. icon: one path in a 24 x 24 box.
 */
export const POWERS = [
  { id: 'flap', name: 'WING FLAP', level: 1, tint: 0x6dff8a, key: 'Press jump again in mid-air for a second jump.', touch: 'Tap again in mid-air for a second jump.',
    icon: 'M2 5c6 0 10 2 12 6 1-2 3-3 8-3-2 2-3 3-3 5 0 4-4 7-9 7 1-2 1-3 0-5-3-1-6-4-8-10z' },
  { id: 'bash', name: 'SKULL BASH', level: 1, tint: 0xffb347, key: 'Your smash reaches farther, and breaks rocks and steel too.',
    icon: 'M13 2l1.5 5L20 5l-2 5 5 2-5 2 2 5-5.5-2L13 22l-2-5-5.5 2 2-5-5-2 5-2-2-5L11 7z' },
  { id: 'sand', name: 'SANDFORM', level: 1, tint: 0xe8b060, key: 'The first hit in every world turns you to sand instead of costing a heart.',
    icon: 'M6 2h12v4l-5 6 5 6v4H6v-4l5-6-5-6z' },
  { id: 'field', name: 'CRYSTAL FIELD', level: 1, tint: 0xb07aff, key: 'Everything your breath burns leaves two crystals.',
    icon: 'M7 3l4 6-4 12L3 9zM17 6l3.5 5L17 21l-3.5-10z' },
  { id: 'dive', name: 'SONIC DIVE', level: 2, tint: 0x7fe8ff, key: 'Hold ↓ in mid-air to slam down: the boom shatters what is just ahead.', touch: 'Hold ▼ in mid-air to slam down: the boom shatters what is just ahead.',
    icon: 'M12 22l-8-9h5V3h6v10h5z' },
  { id: 'burst', name: 'CRYSTAL BURST', level: 3, tint: 0x3ff0c0, key: 'Hold ↓ and press F with your breath half full: everything close by shatters.', touch: 'Hold ▼ and tap the flame with your breath half full: everything close by shatters.',
    icon: 'M12 1l3 7-3 4-3-4zM12 23l-3-7 3-4 3 4zM1 12l7-3 4 3-4 3zM23 12l-7 3-4-3 4-3z' },
  { id: 'scale', name: 'SCALE STORM', level: 7, tint: 0xd9b0ff, key: 'Your breath lasts longer and sweeps up every crystal it touches.',
    icon: 'M2 8c4-4 7 3 11 0s6-3 9 0v3c-3-3-5-3-9 0s-7-4-11 0zM2 15c4-4 7 3 11 0s6-3 9 0v3c-3-3-5-3-9 0s-7-4-11 0z' },
  { id: 'magnet', name: 'MAGNET', level: 1, tint: 0xff5a6a, key: 'Crystals fly to you.',
    icon: 'M4 3h5v8a3 3 0 0 0 6 0V3h5v8a8 8 0 0 1-16 0z' },
  { id: 'turbo', name: 'TURBO', level: 1, tint: 0xffe14a, key: 'You run 12% faster and score 30% more.',
    icon: 'M3 4l8 8-8 8zM12 4l9 8-9 8z' },
  { id: 'deep', name: 'DEEP BREATH', level: 1, tint: 0x4aa2ff, key: 'Your breath lasts 60% longer.',
    icon: 'M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-3-1-6 1-9z' },
  { id: 'fuse', name: 'SHORT FUSE', level: 1, tint: 0xff6a35, not: ['glass'], key: 'Kaiju Rage fills twice as fast.',
    icon: 'M13 1L4 14h6l-2 9 10-14h-6z' },
  { id: 'iron', name: 'IRON COMBO', level: 1, tint: 0xc0ccd8, key: 'A hit or a missed crystal only halves your combo.',
    icon: 'M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z' },
  { id: 'slayer', name: 'GIANT SLAYER', level: 1, tint: 0xff8a4a, key: 'Every hit on a boss takes off one more of its health.',
    icon: 'M20 2l2 2L10 16l2 2-2 2-3-3-4 4-2-2 4-4-3-3 2-2 2 2z' },
  { id: 'rage', name: 'LONG RAGE', level: 4, tint: 0xff3c3c, not: ['glass'], key: 'Kaiju Rage lasts 11 seconds instead of 7.',
    icon: 'M12 2l2.6 6.3L21 9l-5 4.4L17.5 20 12 16.6 6.5 20 8 13.4 3 9l6.4-.7z' },
  { id: 'glass', name: 'GLASS CANNON', level: 5, tint: 0x9fe8ff, not: ['fuse', 'rage'], key: 'Your breath fills twice as fast, but there is no Kaiju Rage.',
    icon: 'M5 2h14l-5 10v6l4 3v1H6v-1l4-3v-6z' },
  { id: 'dare', name: 'DAREDEVIL', level: 6, tint: 0xff7ad0, key: 'Close calls pay triple and charge your breath.',
    icon: 'M12 5c6 0 10 7 10 7s-4 7-10 7S2 12 2 12s4-7 10-7zm0 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8z' },
];
export const POWER = Object.fromEntries(POWERS.map((p) => [p.id, p]));
export const HEART_ICON = 'M12 21s-7.5-4.7-10-9.3C.3 8.2 2.2 4 6.2 4c2.4 0 4.3 1.3 5.8 3.4C13.5 5.3 15.4 4 17.8 4c4 0 5.9 4.2 4.2 7.7C19.5 16.3 12 21 12 21z';
export const GEM_ICON = 'M12 2l7 7-7 13L5 9z';

/** What the numbers of the powers are (Game.js reads them). */
export const POW = { turboPace: 1.12, turboScore: 1.3, deep: 1.6, glass: 2, fuse: 2, rageTime: 11, slayer: 1, dare: 3, dareCharge: 0.05, magnetPull: 0.75, magnetReach: 16 };

/** A newcomer's very first cards: the three easiest to understand. */
const FRIENDLY = ['flap', 'magnet', 'sand', 'deep'];

const star = (w) => LEVELS[w - 1].stars;
const EASY = LEVELS.filter((l) => l.stars <= 2).map((l) => l.id);

/** The world a run starts in: the Desert for a player's first runs, then any one- or two-star world. */
export function startWorld(seed, runs) {
  if (runs < WILD.desertRuns) return 1;
  return EASY[Math.floor(mulberry32(hash32(seed >>> 0, 4999))() * EASY.length)];
}

/** Score multiplier of a world. */
export const worldPoints = (world) => WILD.stars[star(world)];

const shuffle = (a, r) => {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

export class WildRun {
  /** opts: { seed, runs (lifetime runs before this one), level (Kaiju Level), trait (the monster's own ability), world (tests: start here), giant (the week's Colossus: a boss id),
   * daily (the Daily Challenge: { power } everyone starts with; every power is open, whatever the level) } */
  constructor({ seed, runs = 0, level = 1, trait = null, world = 0, giant = null, daily = null }) {
    if (daily) { runs = WILD.desertRuns; level = 99; }
    this.daily = daily;
    this.seed = seed >>> 0;
    this.giant = giant;
    this.kaijuLevel = level;
    this.trait = trait;
    this.newcomer = runs === 0;
    this.hearts = WILD.hearts;
    this.hits = 0;
    this.powers = daily ? [daily.power] : []; // ids, in the order they were taken
    this.choices = 0; // choices made
    this.worlds = [world || startWorld(seed, runs)]; // worlds entered, in order
    this.stages = this.stagesFor(this.worlds[0]); // the stage list the game runs through; every choice of a world adds to it
  }

  /** Worlds behind you (0 in the first). */
  get depth() { return this.worlds.length - 1; }
  get world() { return this.worlds[this.worlds.length - 1]; }

  has(id) { return this.powers.includes(id); }

  /**
   * A world's three stages: two shortened stretches and its boss (its other boss when the world comes round again).
   * In the third world the week's Colossus comes instead, and leaves again after a while (Week.js).
   */
  stagesFor(world) {
    const lv = LEVELS[world - 1];
    const [a, b, boss] = lv.stages;
    const [la, lb] = this.worlds.length > 1 ? WILD.later : WILD.first;
    const seen = this.worlds.filter((w) => w === world).length - 1;
    const ids = world === 3 ? ['stormwing', 'gunship'] : lv.bosses || ['gunship'];
    return [
      { ...a, world, length: [la, la] },
      { ...b, world, length: [lb, lb] },
      this.giant && this.worlds.length === WEEK.visitWorld ? { ...boss, world, bossId: this.giant, colossus: true } : { ...boss, world, bossId: ids[Math.max(0, seen) % ids.length] },
    ];
  }

  /** The level settings for the world the run is in: that world's own, with the Wild Run's faster breath and Rage. */
  level() {
    const base = LEVELS[this.world - 1];
    return { ...base, field: this.daily ? 'daily' : 'wk', short: this.daily ? 'Daily' : 'Wild Run', world: base.short, mode: 'wild', stages: this.stages,
      breath: Math.max(0.9, base.breath), bossCharge: WILD.bossCharge, rageCrystals: Math.round(base.rageCrystals * WILD.rageShare) };
  }

  /** The base pace cap in this world. */
  get cap() {
    return Math.min(WILD.capMax, WILD.capBase + WILD.capStep * this.depth) * (1 + (LEVELS[this.world - 1].pace - 1) * WILD.paceShare);
  }

  get startPace() {
    return WILD.startSpeed * (1 + (LEVELS[this.world - 1].pace - 1) * WILD.paceShare);
  }

  /** How far the worlds behind you tighten things, in the units of a classic level's loops. */
  get cycle() { return Math.floor(this.depth / 2); }

  get bossHp() { return WILD.bossHp[Math.min(this.depth, WILD.bossHp.length - 1)]; }

  /** Room between obstacles in this world. */
  get ease() { return Math.max(1, WILD.ease[Math.min(this.depth, WILD.ease.length - 1)]); }

  /** A boss is down: the lost hearts come back. Returns how many did. */
  bossDown() {
    if (this.worlds.length > WILD.healWorlds) return 0;
    const lost = WILD.hearts - this.hearts;
    this.hearts = WILD.hearts;
    return lost;
  }

  /** Points factor of this world and of Turbo. */
  get scoreK() { return worldPoints(this.world) * (this.has('turbo') ? POW.turboScore : 1); }

  /** Takes a heart; false when it was the last one. */
  hurt() {
    this.hits++;
    this.hearts--;
    return this.hearts > 0;
  }

  /** Powers that may be offered now. */
  pool() {
    return POWERS.filter((p) => p.level <= this.kaijuLevel && p.id !== this.trait && !this.has(p.id) && !p.not?.some((x) => this.has(x))).map((p) => p.id);
  }

  /**
   * The next three cards: [{ world, power | bonus }]. The first choice of a run stays in its world (world: 0).
   * After a boss: three different worlds (not this one; unvisited ones first), one of them easy and one
   * of them hard.
   */
  offer() {
    const r = mulberry32(hash32(this.seed, 5000 + this.choices));
    const first = this.choices === 0;
    const pool = this.pool();
    let powers = shuffle(pool.slice(), r);
    if (first && this.newcomer) powers = FRIENDLY.filter((p) => pool.includes(p)).concat(powers.filter((p) => !FRIENDLY.includes(p)));
    const cards = [0, 1, 2].map((i) => (powers[i] ? { world: 0, power: powers[i] } : { world: 0, bonus: WILD.bonus }));
    if (first) return cards;
    const others = shuffle(LEVELS.map((l) => l.id).filter((w) => w !== this.world), r);
    const fresh = others.filter((w) => !this.worlds.includes(w));
    const order = fresh.concat(others.filter((w) => !fresh.includes(w)));
    const pick = order.slice(0, 3);
    // always a way that isn't the hardest, and (once there is a choice) one that pays the most
    if (!pick.some((w) => star(w) <= 2)) pick[2] = order.find((w) => star(w) <= 2 && !pick.includes(w)) ?? pick[2];
    if (!pick.some((w) => star(w) === 3)) pick[2] = order.find((w) => star(w) === 3 && !pick.includes(w)) ?? pick[2];
    shuffle(pick, r).forEach((w, i) => { cards[i].world = w; });
    return cards;
  }

  /** Takes a card: its power, and its world (whose stages join the list). */
  take(card) {
    this.choices++;
    if (card.power && !this.has(card.power)) this.powers.push(card.power);
    if (card.world) {
      this.worlds.push(card.world);
      this.stages.push(...this.stagesFor(card.world));
    }
  }

  /** Kaiju XP for the run. */
  xp(dist, bosses) {
    return Math.floor(dist / WILD.xpDist) + WILD.xpBoss * bosses + WILD.xpWorld * this.worlds.length;
  }
}
