// How far do ordinary players get? Runs the autopilot with human mistakes (tools/bot.js, window.__clumsy) as a
// number of "players", each playing a few runs from their first one, and reports what they saw. Calibrated on the
// Desert against the real players of November 2026 (median 6 runs, median best about 2,000, most never past the
// first boss), then used on the Wild Run before publishing.
//   node tools/clumsy.mjs [--mode wild] [--level 1] [--players 24] [--runs 6] [--k 1.6] [--view 2d] [--monster rex]
//        [--sim 30] [--workers 2] [--from 0] [--cap 420] [--url URL] [--gate] [--tune '{"ease":[1.3,1]}']
// --tune: try other numbers for WildRun.js's WILD without editing it.
// --gate: exit 1 unless the Wild Run's targets hold (9 of 10 runs reach the first choice, 8 of 10 the first boss,
// half a second world, median run 2-3 minutes).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Session, sleep } from './lib/cdp.mjs';
import { serve, args } from './lib/server.mjs';

const A = args();
const players = Number(A.players || 24), runs = Number(A.runs || 6), k = Number(A.k || 1.6);
const view = A.view || '2d', monster = A.monster || 'rex', sim = Number(A.sim || 30), level = Number(A.level || 1);
try { os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not allowed: fine */ }
const bot = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'bot.js'), 'utf8');
const { url, close } = await serve(A.url);
const all = [];
const cap = Number(A.cap || 420); // game seconds a run may last (the medians don't need more)
let next = Number(A.from || 0);
const last = next + players;

await Promise.all(Array.from({ length: Math.min(Number(A.workers || 2), players) }, async () => {
  const s = await Session.launch({ w: 480, h: 270 });
  while (next < last) {
    const p = next++;
    const u = new URL(url);
    u.searchParams.set('sim', String(sim));
    u.searchParams.set('seed', String(5000 + p * 100));
    await s.navigate(u.toString());
    if (!(await s.waitState('title', 90000))) { console.log(`player ${p}: no title`); continue; }
    await s.evaluate(`(() => { const g = window.__game; g._setQuality('verylow');
      ${A.mode ? `g.setMode('${A.mode}');` : `g.selectLevel(${level - 1}, true);`}
      if (g.rig.mode !== '${view}') { g.rig.setMode('${view}'); g.rig.raw = g.rig.blend = '${view}' === '3d' ? 1 : 0; }
      g.selectMonster('${monster}', true); ${A.tune ? `Object.assign(g.wildRules, ${A.tune});` : ''} window.__clumsy = { k: ${k}, seed: ${p + 1}, cap: ${cap} }; return 1; })()`);
    await s.evaluate(bot);
    await s.evaluate('window.__game._onJump()');
    const t0 = Date.now();
    let hist = [];
    while (hist.length < runs && Date.now() - t0 < 240000) {
      await sleep(700);
      const r = await s.evaluate('JSON.stringify(window.__bot.history || [])');
      if (typeof r !== 'string') { console.log(`player ${p}:`, JSON.stringify(r)); break; }
      hist = JSON.parse(r);
    }
    await s.evaluate('window.__botStop = true');
    if (A.verbose) console.log(`player ${p}: ${hist.slice(0, runs).map((h) => `${h.score}/${h.t}s/${h.bosses}b${h.worlds ? `/${h.worlds}w` : ''}`).join('  ')}`);
    if (A.verbose) for (const h of hist.slice(0, runs)) if (h.worlds > 3) console.log(`   ${h.score} in ${h.t}s, world ${h.worlds}, x${h.mult}, ${h.powers} ${JSON.stringify(h.tally)}`);
    if (hist.length) all.push(hist.slice(0, runs));
  }
  await s.close();
}));
await close();

const med = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
const pct = (a, f) => Math.round((100 * a.filter(f).length) / Math.max(1, a.length));
const flat = all.flat();
const best = all.map((h) => Math.max(...h.map((r) => r.score)));
console.log(`\n${A.mode || `level ${level}`} ${view} ${monster}, k ${k}: ${all.length} players x ${runs} runs`);
console.log(`best score: median ${med(best)} (${Math.min(...best)}-${Math.max(...best)}) · a run: median score ${med(flat.map((r) => r.score))}, median ${med(flat.map((r) => r.t))}s, first run median ${med(all.map((h) => h[0].t))}s`);
console.log(`runs that meet the first boss: ${pct(flat, (r) => r.met > 0)}% · beat it: ${pct(flat, (r) => r.bosses > 0)}% · players who ever beat one: ${pct(all, (h) => h.some((r) => r.bosses > 0))}%`);
if (A.mode === 'wild') {
  const a = pct(flat, (r) => r.choices > 0), b = pct(flat, (r) => r.met > 0), c = pct(flat, (r) => r.worlds > 1), t = med(flat.map((r) => r.t));
  console.log(`first choice ${a}% (want 90) · first boss ${b}% (want 80) · second world ${c}% (want 50) · median run ${t}s (want 120-180)`);
  const dealt = flat.map((r) => r.dealt || 0);
  console.log(`damage to the week's Colossus (WEEK.minHp in src/game/Week.js): a run ${med(dealt)} (median), ${Math.round(dealt.reduce((x, y) => x + y, 0) / Math.max(1, dealt.length))} (mean) · runs that meet it ${pct(flat, (r) => r.met > 2)}%`);
  const hurts = flat.flatMap((r) => r.hurts || []), by = {};
  for (const h of hurts) by[h.by] = (by[h.by] || 0) + 1;
  console.log(`hearts lost by world (to its boss): ${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `${n}: ${hurts.filter((h) => h.w === n).length} (${hurts.filter((h) => h.w === n && h.boss).length})`).join('  ')}`);
  console.log(`hit by: ${Object.entries(by).sort((x, y) => y[1] - x[1]).slice(0, 14).map(([t, n]) => `${t} ${n}`).join(' · ')}`);
  console.log(`worlds reached: ${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `${n}: ${flat.filter((r) => r.worlds === n).length}`).join('  ')}`);
  if (A.gate && !(a >= 90 && b >= 80 && c >= 50 && t >= 100 && t <= 200)) { console.log('GATE FAILED'); process.exit(1); }
}
