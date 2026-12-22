// Kaiju Bootcamp: a guided stretch on the Desert, started from the settings. (A player's very first run is a Wild Run
// with the same prompts on its first real obstacles instead: see OPENING.) A script of
// obstacles comes one at a time (Obstacles.script); as each prompted one gets close, time slows and a
// big prompt says what to press, until the player does it (or a few seconds pass). Mistakes don't end
// the run: whatever was hit breaks with an "Again!" and the step comes back. When the script is done the
// real level starts from zero: Bootcamp never posts a score and never counts toward unlocks.
import { PTERO_HEIGHTS } from '../entities/Obstacles.js';

// prompt: the action that clears it (the game watches for it), or 'under' (nothing to press)
export const SCRIPT = [
  { type: 'cactusS', n: 1, prompt: 'jump' },
  { type: 'cactusS', n: 2, prompt: 'jump' },
  { type: 'ptero', y: PTERO_HEIGHTS[1], prompt: 'duck' },
  { type: 'ptero', y: PTERO_HEIGHTS[2], prompt: 'under' },
  { type: 'tower', prompt: 'smash' },
  { type: 'cactusL', n: 1, prompt: 'crystals' },
  { type: 'cactusL', n: 3, prompt: 'breath', charge: true },
];

export const PROMPTS = {
  jump: { key: 'Press SPACE to JUMP', touch: 'TAP to JUMP', sub: 'Hold it for a higher jump' },
  duck: { key: 'Hold ↓ to DUCK', touch: 'Hold the ▼ button to DUCK', sub: 'Flyers at head height pass over you' },
  under: { key: 'High flyer: just run under it', touch: 'High flyer: just run under it', sub: 'No need to do anything' },
  smash: { key: 'Too tall to jump: press → to SMASH', touch: 'Too tall to jump: tap the claw to SMASH', sub: 'Smashing breaks most things for points' },
  crystals: { key: 'Jump through the crystals', touch: 'Jump through the crystals', sub: 'Crystals build your combo and buy skins' },
  breath: { key: 'Breath full: press F to BURN them', touch: 'Breath full: tap the flame to BURN them', sub: 'The meter fills as you run' },
  boss: { key: 'Press F to BLAST the boss', touch: 'Tap the flame to BLAST the boss', sub: 'Then dodge its fire: every dodge refills your breath' },
};

export const COACH_SLOW = 0.3; // time scale while a prompt waits for its action
export const COACH_WAIT = 3; // real seconds a prompt waits before time runs on anyway
// Which presses answer each prompt ('under' and 'crystals' need none: they never slow time)
export const ANSWERS = { jump: ['jump'], crystals: [], duck: ['duck'], under: [], smash: ['smash'], breath: ['breath'] };

/** Whether this run should open with Bootcamp: asked for in the settings, on the Desert, and never a test run. */
export function wantsBootcamp(game, store) {
  if (game.sim || game.debug || game.seedFixed || game.daily || game.modeRun || game.level.id !== 1) return false;
  return store.get('dragon.tutorial', '') === 'again';
}

/**
 * A newcomer's first Wild Run opens with these, coached like Bootcamp's (one of each answer the game asks for), and
 * then goes on as usual. They are real: a hit costs a heart.
 */
export const OPENING = [
  { type: 'cactusS', n: 1, prompt: 'jump', gap: 1.6 },
  { type: 'cactusS', n: 1, prompt: 'crystals', gap: 1.6 },
  { type: 'ptero', y: PTERO_HEIGHTS[1], prompt: 'duck', gap: 1.6 },
  { type: 'tower', prompt: 'smash', gap: 1.6 },
];

/** In a player's first runs, a heart lost to something to duck or smash brings its prompt back at the next one like it. */
export const REMIND_RUNS = 10;
export const REMIND = ['duck', 'smash'];

/** Whether this is a player's first run ever (in any browser: their leaderboard row carries the count), and not a test. */
export function isNewcomer(game, store) {
  return !game.sim && !game.debug && !game.seedFixed && (game.progress.stats.runs || 0) === 0 && store.get('dragon.tutorial', '') !== 'done';
}
