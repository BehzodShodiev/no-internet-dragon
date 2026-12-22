// What a run can be, besides the Daily and the classic levels:
//   WILD RUN: the main mode (Play). Hearts, powers and a route the player picks: its rules are in WildRun.js.
//   WORLD TOUR: every level in order, then round again. Keep its original leaderboard field.
//   BOSS RUSH: every boss back to back, each in its own world and tougher than the last, with the Crystal
//   Rush between them to refill; the breath starts full and fast kills earn a time bonus.
// A mode's stages carry their world (1-7). Entering a stage in another world switches the game's level
// settings to that world's (Game._switchWorld), so pace, rules, biome and bosses all follow the world.
import { LEVELS, STAGE } from './Stages.js';

const W = (st, world, extra = {}) => ({ ...st, world, ...extra });

export const MODES = {
  // the main mode: its route is made as it is run (WildRun.js), so its stages live there
  wild: {
    id: 'wild', name: 'WILD RUN', short: 'Wild Run', field: 'wk', bestField: 'wild', wild: true, stages: null,
    blurb: 'Three hearts, a new power every world, and you pick the way.',
  },
  tour: {
    id: 'tour', name: 'WORLD TOUR', short: 'Tour', field: 'tour',
    blurb: 'All seven worlds in one run, each ending with its own boss.',
    stages: LEVELS.flatMap((level) => level.stages.map((stage) =>
      W(stage, level.id, stage.boss ? { bossId: level.biome === 'volcano' ? 'stormwing' : level.bosses?.[0] || 'gunship' } : {}))),
  },
  rush: {
    id: 'rush', name: 'BOSS RUSH', short: 'Rush', field: 'rush', breathFull: true, timeBonus: true,
    blurb: 'Every boss back to back, each tougher than the last. Fast kills earn a time bonus.',
    stages: [
      W(STAGE.boss, 1, { bossId: 'gunship' }),
      W(STAGE.cityBoss, 2, { bossId: 'dreadnought', title: 'THE DREADNOUGHT' }),
      W(STAGE.cityBoss, 2, { bossId: 'gunship' }),
      W(STAGE.volcanoBoss, 3, { bossId: 'gunship' }),
      W(STAGE.volcanoBoss, 3, { bossId: 'stormwing', title: 'WILD STORM WING' }),
      W(STAGE.jungleBoss, 4, { bossId: 'ironhorn', title: 'THE IRONHORN' }),
      W(STAGE.frostBoss, 5, { bossId: 'serpent', title: 'THE AURORA SERPENT' }),
      W(STAGE.harborBoss, 6, { bossId: 'tidewarden', title: 'THE TIDEWARDEN' }),
      W(STAGE.hollowBoss, 7, { bossId: 'lanternmaw', title: 'THE LANTERNMAW' }),
    ],
  },
};

/** The level settings for a mode while it is in a world: that world's knobs, the mode's board and stage list. */
export function worldLevel(mode, world) {
  const base = LEVELS[world - 1];
  return { ...base, field: mode.field, short: mode.short, mode: mode.id, stages: mode.stages };
}

/** Time bonus for a boss downed in t seconds (Boss Rush): 20 points a second under a minute, before the multiplier. */
export const timeBonus = (t) => Math.max(0, Math.round((60 - t) * 20));
