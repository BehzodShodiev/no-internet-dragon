// Modes beyond the three levels, each with its own board:
//   WORLD TOUR: one endless run through all three worlds (Desert, then Night City, then the Volcano, each
//   ending with its boss), looping faster each time.
//   BOSS RUSH: every boss back to back, each in its own world and tougher than the last, with the Crystal
//   Rush between them to refill; the breath starts full and fast kills earn a time bonus.
// A mode's stages carry their world (1-7; World Tour visits the first three). Entering a stage in another world switches the game's level
// settings to that world's (Game._switchWorld), so pace, rules, biome and bosses all follow the world.
import { LEVELS, STAGE } from './Stages.js';

const W = (st, world, extra = {}) => ({ ...st, world, ...extra });

export const MODES = {
  tour: {
    id: 'tour', name: 'WORLD TOUR', short: 'Tour', field: 'tour',
    blurb: 'All three worlds in one run: the Desert, Night City, then the Volcano, each ending with its boss.',
    stages: [
      W(STAGE.desert, 1), W(STAGE.army, 1), W(STAGE.boss, 1),
      W(STAGE.city, 2), W(STAGE.siege, 2), W(STAGE.cityBoss, 2),
      W(STAGE.ashlands, 3), W(STAGE.inferno, 3), W(STAGE.volcanoBoss, 3),
    ],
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
