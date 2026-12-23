// The Daily Challenge: one Wild Run a day that is the same for the whole company. The day number (UTC) picks the world it
// starts in, a featured monster (often a locked one, playable for that day only) and the power everyone begins with; the
// seed deals everyone the same cards, with every power open whatever your Kaiju Level. Attempts are unlimited, and the best
// counts on the Daily board (field 'daily', stored as day * 1e6 + score so today's scores sort first; see Leaderboard.js).
// Hearts, worlds and cards are the Wild Run's (WildRun.js).
import { LEVELS } from './Stages.js';
import { POWERS } from './WildRun.js';
import { MONSTERS } from '../entities/Monsters.js';

export const dayId = (t = Date.now()) => Math.floor(t / 864e5);

/** The challenge for a day: { day, base (the level of its first world), monster, power, seed }. */
export function dailyFor(day) {
  const worlds = LEVELS.filter((lv) => lv.stars <= 2 && (!lv.since || lv.since <= day)); // the hardest worlds come later in the run
  // every monster in turn; a new monster joins from its `since` day
  const pool = MONSTERS.filter((m) => !m.since || m.since <= day);
  const monster = pool[(day + 2) % pool.length];
  const powers = POWERS.filter((p) => p.id !== monster.trait);
  return { day, base: worlds[day % worlds.length], monster, power: powers[(day * 7 + 3) % powers.length], seed: Math.imul(day, 2654435761) >>> 0 };
}
