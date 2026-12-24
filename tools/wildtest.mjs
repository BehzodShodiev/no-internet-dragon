// The Wild Run's rules (src/game/WildRun.js) in Node, then the same rules in the real game: three hits end a run, a
// seed always deals the same cards, powers reset between runs, and neither Space nor a jump can pick a card.
//   node tools/wildtest.mjs [--url URL] [--rules]      (--rules: skip the browser part)
import { WildRun, WILD, POWERS, POWER, POW, startWorld, worldPoints } from '../src/game/WildRun.js';
import { LEVELS } from '../src/game/Stages.js';
import { TRAITS } from '../src/game/Traits.js';
import { dailyFor } from '../src/game/Daily.js';
import { WEEK } from '../src/game/Week.js';
import { Session, sleep } from './lib/cdp.mjs';
import { serve, args } from './lib/server.mjs';

const A = args();
let fails = 0;
const check = (name, ok, detail = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${detail !== '' ? ' · ' + detail : ''}`);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------------------------------------------------------------- the rules
{
  // the Daily Challenge: the same start, power and cards for everyone, whatever their level and number of runs
  const day0 = 20800, days = Array.from({ length: 240 }, (_, i) => dailyFor(day0 + i));
  const daily = (d, extra = {}) => new WildRun({ seed: d.seed, trait: d.monster.trait, world: d.base.id, daily: { power: d.power.id }, ...extra });
  check('a day is the same for everyone', days.every((d) => { const a = daily(d, { runs: 0, level: 1 }), b = daily(d, { runs: 80, level: 12 });
    for (let n = 0; n < 5; n++) { const x = a.offer(); if (!same(x, b.offer())) return false; a.take(x[n % 3]); b.take(x[n % 3]); } return same(a.worlds, b.worlds) && same(a.powers, b.powers); }));
  check('it starts with a power that is not the monster\'s own, never offers it again, and opens every level\'s powers', days.every((d) => d.power.id !== d.monster.trait && daily(d).has(d.power.id) && !daily(d).pool().includes(d.power.id))
    && days.some((d) => daily(d).offer().some((c) => POWER[c.power]?.level > 1)));
  check('it never starts in a three-star world, and goes to its own board', days.every((d) => d.base.stars <= 2) && daily(days[0]).level().field === 'daily' && new WildRun({ seed: 1 }).level().field === 'wk');
  check('every monster and most powers get their day', new Set(days.map((d) => d.monster.id)).size === 8 && new Set(days.map((d) => d.power.id)).size === 16, `${new Set(days.map((d) => d.power.id)).size} powers`);
  // the Colossus: in the third world only, instead of that world's boss
  const g = new WildRun({ seed: 5, runs: 9, giant: 'ironhorn' });
  for (let n = 0; n < 5; n++) g.take(g.offer()[0]);
  const bosses = g.stages.filter((s) => s.boss);
  check('the Colossus waits in the third world', bosses.length === 5 && bosses.every((s, i) => !!s.colossus === (i + 1 === WEEK.visitWorld)) && bosses[2].bossId === 'ironhorn', bosses.map((s) => s.bossId).join());
}
check('16 powers with unique ids, a text and an icon each', POWERS.length === 16 && new Set(POWERS.map((p) => p.id)).size === 16 && POWERS.every((p) => p.name && p.key && p.icon && p.tint));
check('10 powers open from the start; levels 2 to 7 add one each', POWERS.filter((p) => p.level === 1).length === 10 && [2, 3, 4, 5, 6, 7].every((n) => POWERS.filter((p) => p.level === n).length === 1));
check('every monster ability is a power', Object.keys(TRAITS).every((t) => POWER[t]));
check('powers that exclude each other do so both ways', POWERS.every((p) => (p.not || []).every((x) => POWER[x].not?.includes(p.id))));

/** Plays a run's choices without the game: pick(cards, n) returns the card taken. */
const play = (opts, picks, pick) => {
  const w = new WildRun(opts);
  const log = [w.world];
  for (let n = 0; n < picks; n++) {
    const cards = w.offer();
    log.push(cards);
    w.take(pick(cards, n, w));
  }
  return { w, log };
};
let ok = { replay: true, three: true, worlds: true, easy: true, hard: true, fresh: true, native: true, locked: true, not: true, dup: true, stages: true, pure: true };
for (let seed = 1; seed <= 400; seed++) {
  const level = 1 + (seed % 9), trait = [null, 'flap', 'sand', 'bash'][seed % 4];
  const pick = (cards, n) => cards[(seed + n) % 3];
  const a = play({ seed, runs: 9, level, trait }, 14, pick), b = play({ seed, runs: 9, level, trait }, 14, pick);
  if (!same(a.log, b.log)) ok.replay = false;
  const w = new WildRun({ seed, runs: 9, level, trait });
  for (let n = 0; n < 12; n++) {
    const cards = w.offer();
    if (!same(cards, w.offer())) ok.pure = false;
    if (cards.length !== 3) ok.three = false;
    const ps = cards.filter((c) => c.power).map((c) => c.power);
    if (new Set(ps).size !== ps.length || ps.some((p) => w.has(p))) ok.dup = false;
    if (ps.includes(trait)) ok.native = false;
    if (ps.some((p) => POWER[p].level > level)) ok.locked = false;
    if (ps.some((p) => POWER[p].not?.some((x) => w.has(x)))) ok.not = false;
    if (n === 0) { if (cards.some((c) => c.world)) ok.worlds = false; } else {
      const ws = cards.map((c) => c.world), st = ws.map((x) => LEVELS[x - 1].stars);
      if (new Set(ws).size !== 3 || ws.includes(w.world) || ws.some((x) => !LEVELS[x - 1])) ok.worlds = false;
      if (!st.some((s) => s <= 2)) ok.easy = false;
      if (!st.some((s) => s === 3)) ok.hard = false;
      if (n === 1 && ws.some((x) => w.worlds.includes(x))) ok.fresh = false;
    }
    const before = w.stages.length;
    const c = cards[(seed + n) % 3];
    w.take(c);
    if (w.stages.length !== before + (c.world ? 3 : 0) || (c.world && !w.stages[w.stages.length - 1].bossId)) ok.stages = false;
  }
}
check('the same seed and choices deal the same cards', ok.replay && ok.pure);
check('three different cards, with different powers', ok.three && ok.dup);
check('three different worlds, never the one you are in', ok.worlds);
check('one way is always one or two stars, one always three', ok.easy && ok.hard);
check('new worlds come first', ok.fresh);
check('never the monster\'s own ability, a locked power or one that clashes', ok.native && ok.locked && ok.not);
check('a chosen world adds two stretches and a boss', ok.stages);
{
  const w = new WildRun({ seed: 5 });
  check('three hits end a run', w.hurt() && w.hurt() && !w.hurt() && w.hearts === 0 && w.hits === 3);
}
{
  const w = new WildRun({ seed: 5, runs: 9 });
  const full = w.bossDown();
  w.hurt();
  w.hurt();
  const back = w.bossDown();
  check('a beaten boss gives the lost hearts back, and never a fourth', full === 0 && back === 2 && w.hearts === 3 && w.bossDown() === 0 && w.hearts === 3);
  w.hurt();
  for (let n = 0; n < 9; n++) w.worlds.push(1);
  check('but not once seven worlds are behind you', !w.bossDown() && w.hearts === 2);
}
check('the first three runs start in the Desert', [0, 1, 2].every((n) => [1, 2, 3, 77].every((s) => startWorld(s, n) === 1)));
{
  const seen = new Set(Array.from({ length: 200 }, (_, s) => startWorld(s, 3)));
  check('later runs start in any one- or two-star world', [...seen].every((w) => LEVELS[w - 1].stars <= 2) && seen.size === LEVELS.filter((l) => l.stars <= 2).length, [...seen].sort().join(','));
}
{
  const first = new WildRun({ seed: 9, runs: 0 }).offer().map((c) => c.power);
  check('a newcomer first sees the three easiest powers', same(first, ['flap', 'magnet', 'sand']), first.join(','));
  const w = new WildRun({ seed: 9, runs: 0, trait: 'flap' });
  check('(and never the one their monster has)', !w.offer().some((c) => c.power === 'flap'));
}
{
  const w = new WildRun({ seed: 3, runs: 5, level: 1 });
  for (let n = 0; n < 16; n++) w.take(w.offer()[0]);
  check('with no power left the cards pay points', w.offer().every((c) => c.bonus > 0), `${w.powers.length} powers taken`);
  check('worlds speed up, up to a limit', w.cap <= WILD.capMax * 1.1 + 1e-9);
}
{
  const w = new WildRun({ seed: 3, runs: 0 });
  const caps = [w.cap];
  for (let n = 0; n < 5; n++) { w.worlds.push(1); caps.push(w.cap); }
  check('each world is faster than the last', caps.every((c, i) => !i || c > caps[i - 1]), caps.map((c) => c.toFixed(1)).join(' '));
  check('harder worlds pay more', worldPoints(1) === 1 && worldPoints(2) === 1.5 && worldPoints(3) === 2);
  w.powers.push('turbo');
  check('Turbo adds 30% to every point', w.scoreK === POW.turboScore);
  check('XP: distance, bosses and worlds', new WildRun({ seed: 1 }).xp(1000, 2) === 100 + 60 + 20);
}
if (A.rules) { console.log(fails ? `\n${fails} FAILED` : '\nall wild rules passed'); process.exit(fails ? 1 : 0); }

// ---------------------------------------------------------------- in the game
const { url, close } = await serve(A.url);
const s = await Session.launch({ w: 960, h: 540 });
const ev = (js) => s.evaluate(js);
const js = async (expr) => JSON.parse(await ev(`JSON.stringify(${expr})`));
async function open(params = {}) {
  const u = new URL(url);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  await s.navigate(u.toString());
  if (!(await s.waitState('title', 90000))) throw new Error('no title');
}
const until = async (expr, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await ev(expr)) return true; await sleep(100); } return false; };
const KEEP = 'window.__game.stepHook = () => { const g = window.__game; for (const o of g.obstacles.active) o.dead = true; }'; // a clear track

await open({ seed: 77, sim: 6 });
check('the title offers the Wild Run', (await ev('window.__game.modeRun && window.__game.modeRun.id')) === 'wild');
await ev(`${KEEP}; window.__game._onJump()`);
check('Play starts it, in the Desert, with three hearts', (await s.waitState('running', 30000)) && same(await js('[__game.level.id, __game.wild.hearts, __game.wild.powers.length]'), [1, 3, 0]));
check('the first choice comes', await until("__game.state === 'choice'"));
const cards1 = await js('__game.choice.cards');
check('three cards, a power each', cards1.length === 3 && cards1.every((c) => c.power && !c.world), cards1.map((c) => c.power).join(','));
check('they are on the page', (await ev("document.querySelectorAll('#choice:not(.hidden) .wcard').length")) === 3);
// pressed the instant it opens, nothing happens (the lock); Space and up never pick
await ev('__game.choice.t = 0; __game.sim = 0'); // real time from here, so the lock is a real 0.4 s
await s.press('Digit1', 20);
await sleep(60);
check('a key in the first 0.4 s does not pick', (await ev('__game.state')) === 'choice');
await sleep(600);
await s.press('Space');
await s.press('ArrowUp');
await sleep(120);
await s.press('Space');
check('Space and jump never pick', (await ev('__game.state')) === 'choice');
await s.press('ArrowRight');
await sleep(50);
check('the arrows move the selection', (await ev('__game.choice.sel')) === 1);
await s.press('Enter');
check('Enter takes the selected card', (await until("__game.state === 'running'", 3000)) && same(await js('__game.wild.powers'), [cards1[1].power]));
await ev('__game.sim = 6');
check('the boss comes', await until("__game.boss.state === 'fight'", 40000));
check('with the breath full and three hit points', same(await js('[__game.charge, __game.boss.maxHp]'), [1, WILD.bossHp[0]]));
await ev(`__game.stepHook = null; for (let i = 0; i < 9 && __game.boss.state === 'fight'; i++) __game._bossHit('breath')`);
check('then a choice of worlds', await until("__game.state === 'choice'", 20000));
const cards2 = await js('__game.choice.cards');
check('three worlds, each with a power', cards2.length === 3 && new Set(cards2.map((c) => c.world)).size === 3 && cards2.every((c) => c.world > 1 && c.power));
await ev('__game.sim = 0');
await sleep(500);
await s.press('Digit3');
check('key 3 takes the third card and moves there', (await until("__game.state === 'running'", 3000)) && same(await js('[__game.level.id, __game.wild.worlds.length, __game.wild.powers.length]'), [cards2[2].world, 2, 2]));
check('obstacles are on the way at once', (await ev('__game.obstacles.active.filter((o) => o.x > 30 && o.x < 125).length')) >= 2);
check('the nearest leaves time to react', (await ev('Math.min(...__game.obstacles.active.map((o) => (o.x - o.width / 2) / (__game.speed + o.vx)))')) > 2);

// hearts: a real obstacle at the monster's feet
const bump = async () => {
  await ev(`(() => { const g = __game; g.graceT = 0; g.hurtT = 0; g.wild.sand = 0; g.sandLeft = 0; for (const o of g.obstacles.active) o.dead = true;
    const o = g.obstacles._spawnRock(); o.y = 0; o.x = 1.2; g.obstacles.active.push(o); window.__hit = o; g._setChain(12);
    // (what the hit left behind, in its own frame: on a busy machine the next crystal can be in before this test looks)
    window.__after = null; const look = () => { if (o.dead) window.__after = [g.state, g.wild.hearts, g.chain]; else requestAnimationFrame(look); }; requestAnimationFrame(look); })()`);
  return until('window.__after', 3000);
};
await ev("__game.wild.powers.length = 0; __game._applyPowers(); __game.wild.powers.push('magnet'); __game.rageT = 0");
check('a hit takes a heart and the combo, and breaks what was hit', (await bump()) && same(await js('window.__after'), ['running', 2, 0]), JSON.stringify([await js('window.__after'), await js('__game.chain')]));
check('and gives a moment of safety', (await ev('__game.graceT')) > 0.5);
await bump();
check('one heart left', same(await js('[__game.state, __game.wild.hearts]'), ['running', 1]));
await bump();
check('the third hit ends the run', await until("__game.state === 'dying' || __game.state === 'over'", 3000));
check('the game-over screen comes', await s.waitState('over', 8000));
await sleep(600);
await ev('__game.hud.hideReveal(); __game._onJump()'); // (downing the first boss unlocks a monster: its card comes up)
check('a new run starts with three hearts and no powers', (await s.waitState('running', 5000)) && same(await js('[__game.wild.hearts, __game.wild.powers.length, __game.wild.worlds.length, __game.level.id, __game.has("magnet")]'), [3, 0, 1, 1, false]));

// the same seed deals the same first cards in the game too
await ev("__game.progress.save = () => {}; localStorage.removeItem('dragon.progress')"); // (the cards also depend on the runs and the level so far)
await open({ seed: 77, sim: 6 });
await ev(`${KEEP}; window.__game._onJump()`);
await until("__game.state === 'choice'", 30000);
check('the same seed deals the same cards again', same(await js('__game.choice.cards'), cards1));
// classic runs are untouched: one hit ends them
await open({ seed: 78, sim: 6 });
await ev(`${KEEP}; __game.selectLevel(0, true); __game._onJump()`);
await s.waitState('running', 30000);
check('a classic run has no hearts and no powers', same(await js('[__game.wild, __game.modeRun]'), [null, null]));
await ev(`(() => { const g = __game; g.stepHook = null; g.graceT = 0; const o = g.obstacles._spawnRock(); o.y = 0; o.x = 1.2; g.obstacles.active.push(o); })()`);
check('one hit ends it', await until("__game.state === 'dying' || __game.state === 'over'", 4000));
// a player's first runs: a heart lost to something tall brings the smash prompt back at the next tall thing
await open({ seed: 79 });
await ev('window.__game._onJump()');
await s.waitState('running', 30000);
await ev(`(() => { const g = __game, o = g.obstacles; g.progress.stats.runs = 2; g.graceT = 0; o.spawning = false; for (const q of o.active) q.dead = true;
  for (const x of [1.2, 48]) { const t = o._spawnStructure('tower'); t.y = 0; t.x = x; o.active.push(t); } })()`);
check('a heart lost to a tower', await until('__game.wild.hearts === 2', 4000));
check('the next one brings the smash prompt back', await until("/SMASH/.test(document.getElementById('coach').textContent) && !document.getElementById('coach').classList.contains('hidden')", 8000));
await s.press('ArrowRight');
check('and once smashed, it goes', await until("document.getElementById('coach').classList.contains('hidden') && !__game.lesson", 6000));
const errors = s.logs.filter((l) => /exception|\[error\]/.test(l));
check('no errors on the page', !errors.length, errors.slice(0, 3).join(' | '));

await s.close();
await close();
console.log(fails ? `\n${fails} FAILED` : '\nall wild checks passed');
process.exit(fails ? 1 : 0);
