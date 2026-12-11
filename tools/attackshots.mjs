// Frame strips of a monster's breath attack mid-run, for judging how it reads and its timing.
//   node tools/attackshots.mjs <outDir> [--monster dunegolem] [--level 1] [--view 2d|3d] [--skin 0] [--seed 7]
//     [--times 0.05,0.15,0.3,0.5,0.8,1.2,1.7] [--slow 0.25] [--lead 3] [--size 960x540] [--tag name] [--day 0.25] [--boss 1]
// Starts a run with collisions off (?debug), lets it play for --lead seconds, fills the meter and fires the breath,
// then saves <tag>-<view>-<t>.png at each time after the breath began (game seconds; the game runs at --slow speed
// meanwhile so the shots land close to their times). --boss 1 brings on the level's boss first.
import path from 'node:path';
import { Session, sleep } from './lib/cdp.mjs';
import { serve, args } from './lib/server.mjs';

const A = args();
const out = A._[0];
if (!out) { console.log('usage: node tools/attackshots.mjs <outDir> [--monster dunegolem] [--view 2d] [--times ...]'); process.exit(1); }
const monster = A.monster || 'dunegolem', view = A.view || '2d', slow = Number(A.slow || 0.25);
const times = String(A.times || '0.05,0.15,0.3,0.5,0.8,1.2,1.7').split(',').map(Number);
const tag = A.tag || monster;
const [W, H] = String(A.size || '960x540').split('x').map(Number);

const { url, close } = await serve(A.url);
const s = await Session.launch({ w: W, h: H });
await s.navigate(`${url}?debug&seed=${Number(A.seed || 7)}`);
if (!(await s.waitState('title', 120000))) { console.log('no title'); process.exit(1); }
console.log(await s.evaluate(`(() => { const g = window.__game;
  g.tips = new Proxy({}, { get: () => true, set: () => true });
  g.selectLevel(${Number(A.level || 1) - 1}, true);
  g._setQuality('${A.quality || 'high'}', false);
  g.selectMonster('${monster}', true);
  ${A.skin != null ? `g.selectSkin(${Number(A.skin)});` : ''}
  if (g.rig.mode !== '${view}') g.toggleView();
  g._onJump();
  return g.monster.id + ' ' + g.skin.id; })()`));
await s.waitState('running', 30000);
for (const id of ['toast']) await s.evaluate(`document.getElementById('${id}').style.display = 'none'; 1`);
await sleep(Number(A.lead || 3) * 1000);
if (A.day != null) await s.evaluate(`window.__game.dayT = ${Number(A.day)}; 1`);
if (A.boss) {
  await s.evaluate(`(() => { const g = window.__game; g.nextBossScore = g.score + 1; return 1; })()`);
  await sleep(6000);
}
// slow the game down, then fire
await s.evaluate(`(() => { const g = window.__game, u = g._update.bind(g); g._update = (dt) => u(dt * ${slow}); g.charge = 1; g._breath(); window.__t0 = performance.now(); return 1; })()`);
for (const t of times) {
  const wait = await s.evaluate(`${(t / slow) * 1000} - (performance.now() - window.__t0)`);
  if (wait > 0) await sleep(wait);
  await s.screenshot(path.join(out, `${tag}-${view}-${String(t).replace('.', '_')}.png`));
}
const errs = s.logs.filter((l) => /exception|error/i.test(l) && !/outside of Vite serving allow list/.test(l));
if (errs.length) console.log('ERRORS:\n' + errs.slice(0, 8).join('\n'));
await s.close();
await close();
