// Missions: three at a time, each a small goal such as 'Smash 3 tanks in one run'. A finished mission pays Kaiju XP
// when the run ends, and a new one takes its place. XP raises the Kaiju Level (Progress.kaijuLevel), and the XP
// earned with a monster is its mastery (stat m_<id>), which unlocks its looks (Skins.js and Monsters.js, `earn`).
// Looks never change a monster's build, hitbox or score factor.
// The three slots belong to this device (localStorage 'dragon.missions'); XP, mastery and the count of missions done
// are lifetime stats in Progress, so they follow the player to other devices. Stats merge by the larger value, so
// two devices played at the same time keep only the larger of the two totals.
// Templates: { id, tier, text, event, need, scope, kind, types, level, monster, mode }
//   event: what the game reports (Game._event); scope 'run' counts within one run, 'life' across runs;
//   kind 'sum' adds the events up, 'max' needs one value to reach need (a ×4 combo, a score);
//   types: obstacle or boss types that count; level: 1 Desert, 2 City, 3 Volcano, 4 Thornwood, 5 Frostfall, 6 Saltwind Harbor, 7 Lantern Hollow; monster: played as that monster
//   (offered only once it is unlocked); mode: 'rush' (Boss Rush) or 'wild' (the Wild Run). Ids are stored, so they never change.
//   A level's mission counts in any run that is in that world, so a Wild Run can choose its way there.
// No mission may reward dying, quitting or anything unfair.
import { kaijuLevel } from './Progress.js';

export const TIER_XP = [0, 100, 200, 350];
const KEY = 'dragon.missions';
const SLOTS = 3;

const run = (id, tier, text, event, need, extra) => ({ id, tier, text, event, need, scope: 'run', kind: 'sum', ...extra });
const life = (id, tier, text, event, need, extra) => ({ id, tier, text, event, need, scope: 'life', kind: 'sum', ...extra });
const best = (id, tier, text, event, need, extra) => ({ id, tier, text, event, need, scope: 'run', kind: 'max', ...extra });

export const MISSIONS = [
  // tier 1
  run('smash10', 1, 'Smash 10 things in one run', 'smash', 10),
  run('crystal40', 1, 'Collect 40 crystals in one run', 'crystal', 40),
  run('close3', 1, 'Make 3 close calls in one run', 'close', 3),
  best('mult3', 1, 'Reach a ×3 combo', 'mult', 3),
  run('cactus6', 1, 'Smash 6 cacti in one run', 'smash', 6, { types: ['cactusS', 'cactusL'] }),
  run('car4', 1, 'Smash 4 cars in one run', 'smash', 4, { types: ['car'] }),
  run('tree3', 1, 'Smash 3 giant trees in one run', 'smash', 3, { types: ['tree'] }),
  run('owl2', 2, 'Smash 2 frost owls in one run', 'smash', 2, { types: ['snowowl'] }),
  run('pine3', 1, 'Smash 3 frozen pines in one run', 'smash', 3, { types: ['pine'] }),
  run('stack3', 1, 'Smash 3 container stacks in one run', 'smash', 3, { types: ['stack'] }),
  run('crab3', 2, 'Smash 3 giant crabs in one run', 'smash', 3, { types: ['crab'] }),
  run('shroom3', 1, 'Smash 3 giant mushrooms in one run', 'smash', 3, { types: ['shroom'] }),
  run('toad3', 2, 'Smash 3 glow toads in one run', 'smash', 3, { types: ['toad'] }),
  run('pod3', 1, 'Smash 3 hanging seed pods in one run', 'smash', 3, { types: ['vinepod'] }),
  run('burn6', 1, 'Burn 6 things with your breath in one run', 'burn', 6),
  run('breath3', 1, 'Use your breath 3 times in one run', 'breath', 3),
  life('drop1', 1, 'Open a supply drop', 'drop', 1),
  best('score2k', 1, 'Score 2,000 in one run', 'score', 2000),
  best('stage3', 1, 'Reach stage 3 in one run', 'stage', 3),
  best('wild2', 1, 'Reach the 2nd world in a Wild Run', 'reach', 2, { mode: 'wild' }),
  run('power3', 1, 'Take 3 powers in one Wild Run', 'power', 3, { mode: 'wild' }),
  life('smash60', 1, 'Smash 60 things', 'smash', 60),
  life('crystal250', 1, 'Collect 250 crystals', 'crystal', 250),
  run('flap8', 1, 'As the Jade Hydra: Wing Flap 8 times in one run', 'flap', 8, { monster: 'ghidorah' }),
  // tier 2
  run('tank3', 2, 'Smash 3 tanks in one run', 'smash', 3, { types: ['tank'] }),
  run('heli2', 2, 'Smash 2 helicopters in one run', 'smash', 2, { types: ['heli'] }),
  run('ptero2', 2, 'Smash 2 pterodactyls in one run', 'smash', 2, { types: ['ptero'] }),
  run('dragonfly2', 2, 'Smash 2 giant dragonflies in one run', 'smash', 2, { types: ['dragonfly'] }),
  run('building3', 2, 'Smash 3 buildings in one run', 'smash', 3, { types: ['building'] }),
  run('pillar2', 2, 'Smash 2 basalt pillars in one run', 'smash', 2, { types: ['pillar'] }),
  run('tower2', 2, 'Smash 2 watchtowers in one run', 'smash', 2, { types: ['tower'] }),
  run('reflect2', 2, 'Bat back 2 missiles or shells in one run', 'reflect', 2),
  best('mult4city', 2, 'Reach a ×4 combo in Night City', 'mult', 4, { level: 2 }),
  best('wild3', 2, 'Reach the 3rd world in a Wild Run', 'reach', 3, { mode: 'wild' }),
  run('power5', 2, 'Take 5 powers in one Wild Run', 'power', 5, { mode: 'wild' }),
  run('clean1', 2, 'Down a boss in a Wild Run without losing a heart to it', 'cleanBoss', 1, { mode: 'wild' }),
  best('burnOne4', 2, 'Burn 4 things with one breath', 'burnOne', 4),
  run('perfect3', 2, 'Land 3 PERFECT smashes in one run', 'perfect', 3),
  run('sky2', 2, 'Bite 2 flyers out of the air in one run', 'sky', 2),
  run('boss1', 2, 'Down a boss', 'boss', 1),
  run('close8', 2, 'Make 8 close calls in one run', 'close', 8),
  best('score5k', 2, 'Score 5,000 in one run', 'score', 5000),
  best('volcano4k', 2, 'Have 4,000 points in the Volcano', 'score', 4000, { level: 3 }),
  best('frost4k', 2, 'Have 4,000 points in Frostfall', 'score', 4000, { level: 5 }),
  best('harbor4k', 2, 'Have 4,000 points in Saltwind Harbor', 'score', 4000, { level: 6 }),
  best('hollow4500', 2, 'Have 4,500 points in Lantern Hollow', 'score', 4500, { level: 7 }),
  best('jungle4k', 2, 'Have 4,000 points in Thornwood', 'score', 4000, { level: 4 }),
  run('rage1', 2, 'Unleash Kaiju Rage', 'rage', 1),
  run('crystal100', 2, 'Collect 100 crystals in one run', 'crystal', 100),
  life('burn40', 2, 'Burn 40 things with your breath', 'burn', 40),
  life('daily1', 2, 'Play the Daily Challenge', 'daily', 1),
  best('tour2', 2, 'Reach Night City in a World Tour', 'world', 2),
  run('rush2', 2, 'Down 2 bosses in one Boss Rush', 'boss', 2, { mode: 'rush' }),
  life('burst3', 2, 'As the Kaiju: use Crystal Burst 3 times', 'burst', 3, { monster: 'kaiju' }),
  life('scale30', 2, 'As the Moth Queen: sweep up 30 crystals with Scale Storm', 'scale', 30, { monster: 'mothra' }),
  life('dive3', 2, 'As Storm Wing: smash something with 3 Sonic Dives', 'dive', 3, { monster: 'stormwing' }),
  run('quake10', 2, 'As the Rex: skewer 10 things with the Tooth Quake in one run', 'burn', 10, { monster: 'rex' }),
  run('bash5', 2, 'As Ramhead: headbutt through 5 rocks or steel barriers in one run', 'smash', 5, { types: ['rock', 'hedgehog'], monster: 'ramhead' }),
  life('field30', 2, 'As Geode: leave 30 crystals with Crystal Field', 'field', 30, { monster: 'geode' }),
  best('golem5k', 2, 'As the Dune Golem: score 5,000 in one run', 'score', 5000, { monster: 'dunegolem' }),
  // tier 3
  best('mult5', 3, 'Reach a ×5 combo', 'mult', 5),
  run('boss2', 3, 'Down 2 bosses in one run', 'boss', 2),
  run('dreadnought1', 3, 'Down the Dreadnought', 'boss', 1, { types: ['dreadnought'] }),
  run('stormboss1', 3, 'Down the wild Storm Wing', 'boss', 1, { types: ['stormwing'] }),
  run('ironhorn1', 3, 'Down the Ironhorn', 'boss', 1, { types: ['ironhorn'] }),
  run('serpent1', 3, 'Down the Aurora Serpent', 'boss', 1, { types: ['serpent'] }),
  run('tidewarden1', 3, 'Down the Tidewarden', 'boss', 1, { types: ['tidewarden'] }),
  run('lanternmaw1', 3, 'Down the Lanternmaw', 'boss', 1, { types: ['lanternmaw'] }),
  run('return1', 3, 'Smash a tank shell back into its tank', 'return', 1),
  run('parry1', 3, 'Parry the Dreadnought’s ram', 'parry', 1),
  best('loop2', 3, 'Reach loop 2 on a classic level', 'loop', 2),
  best('wild5', 3, 'Reach the 5th world in a Wild Run', 'reach', 5, { mode: 'wild' }),
  run('clean2', 3, 'Down 2 bosses in one Wild Run without losing a heart to them', 'cleanBoss', 2, { mode: 'wild' }),
  best('score12k', 3, 'Score 12,000 in one run', 'score', 12000),
  run('perfect8', 3, 'Land 8 PERFECT smashes in one run', 'perfect', 8),
  run('close15', 3, 'Make 15 close calls in one run', 'close', 15),
  best('tour3', 3, 'Reach the Volcano in a World Tour', 'world', 3),
  run('rush3', 3, 'Down 3 bosses in one Boss Rush', 'boss', 3, { mode: 'rush' }),
  life('crystal1000', 3, 'Collect 1,000 crystals', 'crystal', 1000),
];

const BY_ID = new Map(MISSIONS.map((t) => [t.id, t]));
const WEIGHT = [0, 3, 2.5, 2];

/** The hardest tier offered at a Kaiju Level: easy ones first, harder ones from levels 2 and 5. */
export const maxTier = (level) => (level >= 5 ? 3 : level >= 2 ? 2 : 1);

/** Today's number (days since 1970, UTC): one swap a day. */
export const today = () => Math.floor(Date.now() / 86400000);

export class Missions {
  /** opts: { rng, storage (null: nothing saved), unlocked(monsterId) } */
  constructor({ rng = Math.random, storage = safeStorage(), unlocked = () => true } = {}) {
    this.rng = rng;
    this.storage = storage;
    this.unlocked = unlocked;
    this.slots = [];
    this.swapDay = -1;
    try {
      const saved = JSON.parse(storage?.getItem(KEY) || 'null');
      for (const s of saved?.slots || []) {
        const t = BY_ID.get(s?.id);
        if (t && this.slots.length < SLOTS && !this.slots.some((x) => x.t === t)) {
          this.slots.push({ t, n: Math.min(t.need, Math.max(0, Number(s.n) || 0)), done: !!s.done, by: typeof s.by === 'string' ? s.by : null });
        }
      }
      this.swapDay = Number(saved?.swap) || -1;
    } catch { /* corrupt: start over */ }
  }

  /** Fills empty slots with new missions for this player (level: their Kaiju Level). New ones are marked isNew. */
  fill(level) {
    while (this.slots.length < SLOTS) {
      const t = this._roll(level, null);
      if (!t) break;
      this.slots.push({ t, n: 0, done: false, by: null, isNew: true });
    }
    this.save();
  }

  _roll(level, except) {
    const top = maxTier(level);
    const keys = new Set(this.slots.map((s) => key(s.t)));
    const pool = MISSIONS.filter((t) => t.tier <= top && t !== except && !keys.has(key(t)) && (!t.monster || this.unlocked(t.monster)));
    let w = 0;
    for (const t of pool) w += WEIGHT[t.tier];
    let r = this.rng() * w;
    for (const t of pool) if ((r -= WEIGHT[t.tier]) < 0) return t;
    return pool[pool.length - 1] || null;
  }

  /** A run starts: one-run missions count from zero again. */
  startRun() {
    for (const s of this.slots) {
      s.isNew = false;
      if (!s.done && s.t.scope === 'run') s.n = 0;
    }
  }

  /**
   * Something happened in a run. value: how many (or the value reached, for 'max' missions); type: what it was
   * (an obstacle or boss type); ctx: { level, monster, mode }. Returns the missions it finished, or null.
   */
  event(name, value, type, ctx) {
    let fresh = null;
    for (const s of this.slots) {
      const t = s.t;
      if (s.done || t.event !== name) continue;
      if ((t.types && !t.types.includes(type)) || (t.level && t.level !== ctx.level) || (t.monster && t.monster !== ctx.monster) || (t.mode && t.mode !== ctx.mode)) continue;
      s.n = t.kind === 'max' ? Math.max(s.n, value) : s.n + value;
      if (s.n < t.need) continue;
      s.n = t.need;
      s.done = true;
      s.by = ctx.monster;
      (fresh ||= []).push(t);
    }
    if (fresh) this.save();
    return fresh;
  }

  /**
   * The run is over: finished missions pay their XP (to the player and to the mastery of the monster that
   * finished them) and new missions take their places. Returns [{ text, xp, by }].
   */
  payout(progress) {
    const paid = [];
    this.slots = this.slots.filter((s) => {
      if (!s.done) return true;
      const xp = TIER_XP[s.t.tier];
      progress.add('xp', xp);
      progress.add('missions');
      if (s.by) progress.add(`m_${s.by}`, xp);
      paid.push({ text: s.t.text, xp, by: s.by });
      return false;
    });
    if (paid.length || this.slots.length < SLOTS) this.fill(kaijuLevel(progress.stats.xp || 0).level);
    return paid;
  }

  /** Swaps a mission that isn't done for a new one, once a day. */
  swap(i, level, day = today()) {
    const s = this.slots[i];
    if (!s || s.done || !this.canSwap(day)) return false;
    const t = this._roll(level, s.t);
    if (!t) return false;
    this.slots[i] = { t, n: 0, done: false, by: null, isNew: true };
    this.swapDay = day;
    this.save();
    return true;
  }

  canSwap(day = today()) {
    return this.swapDay !== day;
  }

  /** For the screens: [{ text, n, need, done, life, xp, isNew }]. */
  list() {
    return this.slots.map((s) => ({ text: s.t.text, n: s.n, need: s.t.need, done: s.done, life: s.t.scope === 'life', max: s.t.kind === 'max', xp: TIER_XP[s.t.tier], isNew: !!s.isNew }));
  }

  save() {
    try {
      this.storage?.setItem(KEY, JSON.stringify({ v: 1, swap: this.swapDay, slots: this.slots.map((s) => ({ id: s.t.id, n: s.n, done: s.done, by: s.by })) }));
    } catch { /* storage unavailable */ }
  }
}

// Two missions counting the same thing (the same event and types) never share the three slots.
const key = (t) => `${t.event}:${t.types ? t.types.join() : ''}`;

function safeStorage() {
  try { return globalThis.localStorage || null; } catch { return null; }
}
