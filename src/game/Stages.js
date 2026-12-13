// Levels and their stage loops. Each level is its own world with its own leaderboard, and loops through
// its stages, faster every time round. Progress is measured in distance points (the score before combo
// multipliers), so stage pacing doesn't depend on how many combos the player farms.
export const STAGE = {
  desert: { key: 'desert', title: 'DESERT RUN', length: [300, 240] }, // [first loop, later loops]
  army: { key: 'army', title: 'ARMY OUTPOST', length: [420, 360] },
  boss: { key: 'boss', title: 'GUNSHIP INCOMING', boss: true },
  city: { key: 'city', title: 'CITY RAMPAGE', length: [360, 300] },
  siege: { key: 'siege', title: 'CITY SIEGE', length: [420, 360] },
  cityBoss: { key: 'boss', title: 'GUNSHIP OVER THE CITY', boss: true },
  ashlands: { key: 'ashlands', title: 'ASHLANDS', length: [360, 300] },
  inferno: { key: 'inferno', title: 'INFERNO FORTRESS', length: [420, 360] },
  volcanoBoss: { key: 'boss', title: 'INFERNO GUNSHIP', boss: true },
  jungle: { key: 'jungle', title: 'JUNGLE RUN', length: [330, 270] },
  thicket: { key: 'thicket', title: 'DEEP THICKET', length: [420, 360] },
  jungleBoss: { key: 'boss', title: 'CANOPY SHOWDOWN', boss: true },
  snowfield: { key: 'snowfield', title: 'FROZEN PASS', length: [330, 270] },
  glacier: { key: 'glacier', title: 'GLACIER RIDGE', length: [420, 360] },
  frostBoss: { key: 'boss', title: 'SUMMIT SHOWDOWN', boss: true },
  dockside: { key: 'dockside', title: 'DOCKSIDE', length: [330, 270] },
  yard: { key: 'yard', title: 'CONTAINER YARD', length: [420, 360] },
  harborBoss: { key: 'boss', title: 'HARBOR SHOWDOWN', boss: true },
  glowcap: { key: 'glowcap', title: 'GLOWCAP TRAIL', length: [330, 270] },
  sporethicket: { key: 'sporethicket', title: 'SPORE THICKET', length: [420, 360] },
  hollowBoss: { key: 'boss', title: 'MOONLIT SHOWDOWN', boss: true },
};

/**
 * field: the leaderboard field holding each player's best on this level ('best' predates levels and
 * stays as the Desert board). pace: speed multiplier. tight: extra gap tightening and boss toughness.
 * time: a fixed time of day (cycle 0..1), or null for the normal day/night cycle.
 * breath: how fast the breath charges; bossCharge: its extra boost during the gunship fight;
 * rageCrystals: crystals to fill Kaiju Rage. Harder levels make you earn both.
 * bossMove: the gunship's phase-2 move at half health ('volleys' | 'strafe' | 'mines', see Boss.js).
 * bosses: the bosses that take turns at the boss stage (default: the gunship).
 * since: the day number (UTC days since 1970) a level joins the Daily rotation, so the day it ships
 * doesn't change a challenge people are already playing.
 */
export const LEVELS = [
  {
    id: 1, name: 'DESERT OUTPOST', short: 'Desert', stars: 1, field: 'best', biome: 'desert', pace: 1, tight: 0, time: null, startT: 0.035,
    breath: 1, bossCharge: 0.75, rageCrystals: 40, bossMove: 'volleys',
    stages: [STAGE.desert, STAGE.army, STAGE.boss],
    blurb: 'Cacti, tanks, watchtowers and a gunship. The place to learn jump, duck and smash.',
  },
  {
    id: 2, name: 'NIGHT CITY', short: 'City', stars: 2, field: 'l2', biome: 'city', pace: 1.12, tight: 1, time: 0.575,
    breath: 0.85, bossCharge: 0.65, rageCrystals: 55, bossMove: 'strafe', bosses: ['dreadnought', 'gunship'],
    stages: [STAGE.city, STAGE.siege, STAGE.cityBoss],
    blurb: 'Traffic, buildings to flatten and the army in the streets, under the street lights.',
  },
  {
    id: 3, name: 'VOLCANO FORTRESS', short: 'Volcano', stars: 3, field: 'l3', biome: 'volcano', pace: 1.25, tight: 2, time: 0.53,
    breath: 0.72, bossCharge: 0.6, rageCrystals: 70, bossMove: 'mines', bosses: ['gunship', 'stormwing'],
    stages: [STAGE.ashlands, STAGE.inferno, STAGE.volcanoBoss],
    blurb: 'Lava pools, falling meteors, basalt pillars and the Inferno Gunship. Fast.',
  },
  {
    id: 4, name: 'THORNWOOD', short: 'Jungle', stars: 2, field: 'l4', biome: 'jungle', pace: 1.18, tight: 1, time: 0.09,
    breath: 0.8, bossCharge: 0.65, rageCrystals: 60, bossMove: 'strafe', since: 20799, bosses: ['ironhorn', 'gunship'],
    stages: [STAGE.jungle, STAGE.thicket, STAGE.jungleBoss],
    blurb: 'An old jungle in the morning mist: giant trees, bogs, thorn pods, dragonflies and the Ironhorn.',
  },
  {
    id: 5, name: 'FROSTFALL', short: 'Frost', stars: 3, field: 'l5', biome: 'frost', pace: 1.22, tight: 2, time: 0.585,
    breath: 0.75, bossCharge: 0.62, rageCrystals: 65, bossMove: 'mines', since: 20801, bosses: ['serpent', 'gunship'],
    stages: [STAGE.snowfield, STAGE.glacier, STAGE.frostBoss],
    blurb: 'A mountain pass in the snow at dusk: ice spikes, crevasses, icicles, owls and the Aurora Serpent.',
  },
  {
    id: 6, name: 'SALTWIND HARBOR', short: 'Harbor', stars: 2, field: 'l6', biome: 'harbor', pace: 1.15, tight: 1, time: 0.51,
    breath: 0.8, bossCharge: 0.65, rageCrystals: 60, bossMove: 'volleys', since: 20802, bosses: ['tidewarden', 'gunship'],
    stages: [STAGE.dockside, STAGE.yard, STAGE.harborBoss],
    blurb: 'An old cargo port in the late-afternoon sun: container stacks, forklifts, crane loads, crabs, gulls and the Tidewarden.',
  },
  {
    id: 7, name: 'LANTERN HOLLOW', short: 'Hollow', stars: 3, field: 'l7', biome: 'hollow', pace: 1.24, tight: 2, time: 0.72,
    breath: 0.75, bossCharge: 0.62, rageCrystals: 65, bossMove: 'mines', since: 20803, bosses: ['lanternmaw', 'gunship'],
    stages: [STAGE.glowcap, STAGE.sporethicket, STAGE.hollowBoss],
    blurb: 'A hollow of giant glowing mushrooms at midnight: spore pools, glow toads, drifters, falling spore pods and the Lanternmaw.',
  },
];

export class Stages {
  constructor() {
    this.level = LEVELS[0];
    this.reset();
  }

  setLevel(level) {
    this.level = level;
    this.reset();
  }

  reset() {
    this.cycle = 0; // completed loops
    this.index = 0;
    this.start = 0;
  }

  get list() {
    return this.level.stages;
  }

  get current() {
    return this.list[this.index];
  }

  get key() {
    return this.current.key;
  }

  /** 1-based stage number across loops, for the banner. */
  get number() {
    return this.cycle * this.list.length + this.index + 1;
  }

  /**
   * Advances by distance; returns the stage that just began, or null. Boss stages wait for afterBoss().
   * The first gunship comes at the end of the first loop; later ones come by score (bossDue), wherever
   * the loop is, and the loop's own boss stage is skipped (loopBoss false).
   */
  update(dist, { bossDue = false, loopBoss = true } = {}) {
    const st = this.current;
    if (st.boss) return null;
    if (bossDue) {
      this.index = this.list.findIndex((s) => s.boss);
      this.start = dist;
      return this.current;
    }
    if (dist - this.start < st.length[this.cycle ? 1 : 0]) return null;
    let next = this._advance(dist);
    if (next.boss && !loopBoss) next = this._advance(dist);
    return next;
  }

  /** The gunship fell: move on to the next stage. */
  afterBoss(dist) {
    return this._advance(dist);
  }

  _advance(dist) {
    this.index++;
    if (this.index >= this.list.length) {
      this.index = 0;
      this.cycle++;
    }
    this.start = dist;
    return this.current;
  }
}
