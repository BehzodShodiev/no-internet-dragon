// Performance gate: plays reference scenes with the autopilot in real time (?perf) and reports the
// frame-time distribution, CPU/GPU time, draw calls, triangles and load time. Run it SOLO (one Chrome).
//   node tools/perf.mjs [--scenes a,b] [--secs 15] [--save base.json] [--baseline base.json] [--url URL] [--raster] [--uncapped]
// Budget (the 1280x720 scenes): p95 frame <= 16.7 ms and no frame over 50 ms after warm-up (with --raster,
// also no page-raster flush over 50 ms). Exit 1 if over.
// Some headless browsers sync to the display. Use --uncapped to measure throughput independently.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Session, sleep } from './lib/cdp.mjs';
import { serve, args } from './lib/server.mjs';

const A = args();
const secs = Number(A.secs || 15);
// gentle on the machine: node and the headless Chromes it starts run below normal priority
try { os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not allowed: fine */ }

// --raster: trace Chrome's GPU process during the measured stretch and report page-raster flushes (the
// HUD's CSS effects painted for the first time make Skia Graphite compile a pipeline, which holds up the
// whole frame, WebGL canvas included). Each long frame is labelled "page raster" when one overlaps it.
const RASTER = /DoEndRasterCHROMIUM$/;
async function traceStart(s) {
  s.trace = { events: [], done: null };
  const orig = s.ws.onmessage;
  s.ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Tracing.dataCollected') {
      for (const e of m.params.value) {
        if ((e.ph === 'X' && RASTER.test(e.name)) || (e.ph === 'R' || e.ph === 'I' || e.ph === 'n' || e.ph === 'b' || e.ph === 'e' ? e.name === 'perf-reset' : false)) s.trace.events.push(e);
        else if ((e.ph === 'B' || e.ph === 'E') && e.cat && e.cat.includes('gpu')) s.trace.events.push({ ph: e.ph, pid: e.pid, tid: e.tid, ts: e.ts, name: e.name });
      }
      return;
    }
    if (m.method === 'Tracing.tracingComplete') { s.trace.done?.(); return; }
    orig(ev);
  };
  await s.send('Tracing.start', { traceConfig: { recordMode: 'recordContinuously', includedCategories: ['gpu', 'blink.user_timing'] }, transferMode: 'ReportEvents' });
}
async function traceEnd(s) {
  const fin = new Promise((r) => (s.trace.done = r));
  await s.send('Tracing.end');
  await Promise.race([fin, sleep(60000)]);
  const ev = s.trace.events;
  const zero = ev.find((e) => e.name === 'perf-reset')?.ts;
  const flushes = [];
  const stacks = new Map();
  for (const e of ev) {
    if (e.ph === 'X' && RASTER.test(e.name)) flushes.push({ ts: e.ts, dur: e.dur });
    if (e.ph === 'B') { const k = e.pid + ':' + e.tid; if (!stacks.has(k)) stacks.set(k, []); stacks.get(k).push(e); }
    if (e.ph === 'E') { const b = stacks.get(e.pid + ':' + e.tid)?.pop(); if (b && RASTER.test(b.name)) flushes.push({ ts: b.ts, dur: e.ts - b.ts }); }
  }
  // flushes that end after the reset, in ms since it (the 0.5 s the monitor ignores included: a stall is a stall)
  return zero == null ? [] : flushes.filter((f) => f.ts + f.dur > zero && f.dur > 30000).map((f) => ({ at: Math.round((f.ts - zero) / 1000), ms: Math.round(f.dur / 1000) }));
}
const resetPerf = (s) => s.evaluate("window.__perf.reset(); performance.mark('perf-reset'); true");
const bot = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'bot.js'), 'utf8');
// level index, view, quality, monster, day time, extra setup after the start, recurring action, screen
const SCENES = {
  'desert-noon-3d': { level: 0, view: '3d', quality: 'high', day: 0.25 },
  'city-siege-3d': { level: 1, view: '3d', quality: 'high', after: 'g.dist = 361;' },
  'volcano-boss-3d': { level: 2, view: '3d', quality: 'high', after: 'g.nextBossScore = 0;', every: 'if (g.boss.state === "fight") { if (g.rageT <= 0 && g.rage < 1) g._startRage(); g.charge = 1; g._breath(); }' },
  'desert-night-2d': { level: 0, view: '2d', quality: 'high', day: 0.66 },
  // Night City's first boss is the Dreadnought (laser, shockwaves, ram)
  'city-boss-3d': { level: 1, view: '3d', quality: 'high', after: 'g.nextBossScore = 0;', every: 'if (g.boss.state === "fight") { g.charge = 1; g._breath(); }' },
  // Very High: 1.5x supersampled, 4096 shadows and the detailed models (manual only, so no frame budget)
  'desert-noon-3d-vh': { level: 0, view: '3d', quality: 'veryhigh', day: 0.25, budgetless: true },
  'volcano-boss-3d-vh': { level: 2, view: '3d', quality: 'veryhigh', after: 'g.nextBossScore = 0;', every: 'if (g.boss.state === "fight") { if (g.rageT <= 0 && g.rage < 1) g._startRage(); g.charge = 1; g._breath(); }', budgetless: true },
  'volcano-boss-3d-vh-hydra': { level: 2, view: '3d', quality: 'veryhigh', monster: 'ghidorah', after: 'g.nextBossScore = 0;', every: 'if (g.boss.state === "fight") { if (g.rageT <= 0 && g.rage < 1) g._startRage(); g.charge = 1; g._breath(); }', budgetless: true },
  'desert-noon-3d-vh-moth': { level: 0, view: '3d', quality: 'veryhigh', monster: 'mothra', day: 0.25, budgetless: true },
  'phone-medium': { level: 0, view: '3d', quality: 'medium', day: 0.25, screen: { w: 844, h: 390, dpr: 2, mobile: true }, budgetless: true },
  // the monsters' own attacks (Attacks.js), fired every 1.5 s: the heaviest are the Dune Golem's tornado and the Moth Queen's swarm
  'desert-tornado-3d': { level: 0, view: '3d', quality: 'high', monster: 'dunegolem', day: 0.25, every: 'g.charge = 1; g._breath();' },
  'desert-stampede-3d': { level: 0, view: '3d', quality: 'high', monster: 'ramhead', day: 0.25, every: 'g.charge = 1; g._breath();' },
  'desert-volley-3d': { level: 0, view: '3d', quality: 'high', monster: 'geode', day: 0.25, every: 'g.charge = 1; g._breath();' },
  'desert-thunder-2d': { level: 0, view: '2d', quality: 'high', monster: 'stormwing', day: 0.66, every: 'g.charge = 1; g._breath();' },
  'desert-teeth-3d': { level: 0, view: '3d', quality: 'high', monster: 'rex', day: 0.25, every: 'g.charge = 1; g._breath();' },
  // Thornwood and Frostfall, and their bosses (the Ironhorn, the Aurora Serpent); the Volcano's wild Storm Wing
  'thornwood-3d': { level: 3, view: '3d', quality: 'high' },
  'frostfall-3d': { level: 4, view: '3d', quality: 'high' },
  'frostfall-2d': { level: 4, view: '2d', quality: 'high' },
  'thornwood-boss-3d': { level: 3, view: '3d', quality: 'high', after: 'g.nextBossScore = 0;', every: 'if (g.boss.state === "fight") { g.charge = 1; g._breath(); }' },
  'frostfall-boss-3d': { level: 4, view: '3d', quality: 'high', after: 'g.nextBossScore = 0;', every: 'if (g.boss.state === "fight") { g.charge = 1; g._breath(); }' },
  'volcano-storm-3d': { level: 2, view: '3d', quality: 'high', after: 'g.bossesSeen = 1; g.nextBossScore = 0;', every: 'if (g.boss.state === "fight") { g.charge = 1; g._breath(); }' },
  // the Wild Run from its first seconds: the first cards, the first boss, the cards after it, the move into a second world
  'wild-3d': { level: 0, view: '3d', quality: 'high', wild: true, secs: 70 },
  'wild-2d': { level: 0, view: '2d', quality: 'high', wild: true, secs: 70 },
  'wild-phone': { level: 0, view: '3d', quality: 'medium', wild: true, secs: 70, screen: { w: 390, h: 844, dpr: 2, mobile: true }, budgetless: true },
  // the title right after loading (background bakes and monster builds), and pressing jump to start a run
  'title-idle': { kind: 'title', level: 0 },
  'run-start': { kind: 'start', level: 0, view: '2d', quality: 'high' },
  // Saltwind Harbor: the sea, the quay's edge, cranes and ships in the late sun
  'harbor-3d': { level: 5, view: '3d', quality: 'high' },
  'harbor-2d': { level: 5, view: '2d', quality: 'high' },
  // the Tidewarden (Saltwind Harbor's first boss), breathing at it
  'harbor-boss-3d': { level: 5, view: '3d', quality: 'high', after: 'g.nextBossScore = 0;', every: 'if (g.boss.state === "fight") { g.charge = 1; g._breath(); }' },
  // Lantern Hollow: midnight, glowing mushrooms everywhere
  'hollow-3d': { level: 6, view: '3d', quality: 'high' },
  'hollow-2d': { level: 6, view: '2d', quality: 'high' },
  // the Lanternmaw (Lantern Hollow's first boss), breathing at it
  'hollow-boss-3d': { level: 6, view: '3d', quality: 'high', after: 'g.nextBossScore = 0;', every: 'if (g.boss.state === "fight") { g.charge = 1; g._breath(); }' },
  'desert-swarm-2d': { level: 0, view: '2d', quality: 'high', monster: 'mothra', day: 0.66, every: 'g.charge = 1; g._breath();' },
};
const pick = A.scenes ? String(A.scenes).split(',') : Object.keys(SCENES);
const { url, close } = await serve(A.url);
const results = {};
let over = 0;

for (const name of pick) {
  const sc = SCENES[name];
  if (!sc) { console.log(`unknown scene ${name}`); continue; }
  const s = await Session.launch({ ...sc.screen, uncapped: !!A.uncapped });
  const u = new URL(url);
  u.searchParams.set('perf', '');
  u.searchParams.set('seed', '7');
  if (A.raster && sc.kind === 'title') await traceStart(s); // from before the load: the title's first seconds
  await s.navigate(u.toString());
  if (!(await s.waitState('title', 120000))) { over++; console.log(`${name}: no title`); await s.close(); continue; }
  const load = await s.evaluate('JSON.stringify(window.__loadTimes)').then((j) => JSON.parse(j || '[]'));
  if (sc.kind === 'title') {
    // the title as a player first sees it: background bakes and monster builds included
    await resetPerf(s);
    await sleep(10000);
  } else {
    await s.evaluate(`(() => { const g = window.__game; g.selectLevel(${sc.level}, true);
      g.rig.setMode('${sc.view}'); g.rig.raw = g.rig.blend = ${sc.view === '3d' ? 1 : 0}; g.hud.setView('${sc.view}');
      g._setQuality('${sc.quality}', false); g.selectMonster('${sc.monster || 'kaiju'}', true); ${sc.wild ? "g.setMode('wild');" : ''} return true; })()`);
    if (sc.kind === 'start') {
      await sleep(12000); // let the title's background work finish, then time pressing jump
      if (A.raster) await traceStart(s);
      await resetPerf(s);
      await s.evaluate('window.__game._onJump()');
      await s.waitState('running', 30000);
      await s.evaluate(bot);
      await sleep(5000);
    } else {
      await s.evaluate('window.__game._onJump()');
      await s.waitState('running', 30000);
      await s.evaluate(bot);
      await s.evaluate(`(() => { const g = window.__game; ${sc.day != null ? `g.dayT = ${sc.day};` : ''} ${sc.after || ''} return true; })()`);
      if (sc.every) await s.evaluate(`(() => { const g = window.__game; window.__perfTimer = setInterval(() => { ${sc.every} }, 1500); return true; })()`);
      if (A.raster) await traceStart(s);
      await sleep(4000); // warm-up: first spawns, shader variants, the boss arriving
      await resetPerf(s);
      await sleep((sc.secs || secs) * 1000);
      if (sc.wild) console.log(`      wild: ${await s.evaluate('(() => { const w = window.__game.wild; return w ? w.worlds.length + " world(s), " + w.powers.length + " power(s), " + w.hearts + " heart(s), state " + window.__game.state : "no wild run"; })()')}`);
    }
  }
  const st = await s.evaluate('JSON.stringify(window.__perf.snapshot())').then((j) => JSON.parse(j));
  const deaths = await s.evaluate('window.__bot ? window.__bot.deaths : 0');
  if (A.raster) {
    st.raster = await traceEnd(s);
    st.raster50 = st.raster.filter((f) => f.ms > 50).length;
    // a long frame is "page raster" when a raster flush ended inside it
    for (const f of st.longFrames || []) if (st.raster.some((r) => r.at + r.ms <= f.at + 5 && r.at + r.ms >= f.at - f.ms - 5)) f.cause = 'page raster';
  }
  // Full-load render cost: freeze the scene and time back-to-back renders with a forced GPU sync.
  // At vsync the iGPU clocks down to fit the frame, so the timer-query figure above drifts with power
  // management; this one runs the GPU flat out (median of 3 batches of 20 frames).
  st.full = +(await s.evaluate(`(() => { const g = window.__game; g._update = () => {}; clearInterval(window.__perfTimer);
    const r = g.renderer, gl = r.renderer.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (let i = 0; i < 10; i++) r.render(g.time, 0, g.flashColor); sync();
    const b = []; for (let k = 0; k < 3; k++) { const t0 = performance.now(); for (let i = 0; i < 20; i++) r.render(g.time, 0, g.flashColor); sync(); b.push((performance.now() - t0) / 20); }
    b.sort((x, y) => x - y); return b[1].toFixed(2); })()`));
  await s.close();
  const loadTotal = load.length ? load[load.length - 1].t : null;
  const steps = load.map((x, i) => (i ? `${load[i - 1].text.replace(/…/g, '')} ${x.t - load[i - 1].t}` : null)).filter(Boolean).join(' · ');
  const ok = sc.budgetless || (st.p95 <= 16.7 && st.long50 === 0 && !st.raster50);
  if (!ok) over++;
  results[name] = { ...st, loadMs: loadTotal, loadSteps: steps, deaths };
  for (const f of st.longFrames || []) console.log(`      long frame ${f.ms} ms at ${f.at} ms: ${f.cause ? f.cause + ', ' : ''}${f.newPrograms} new programs, update ${f.update} ms, render ${f.render} ms`);
  if (st.raster?.length) console.log(`      page raster flushes > 30 ms: ${st.raster.map((r) => `${r.ms} ms at ${r.at}`).join(', ')}`);
  console.log(`${ok ? 'pass' : 'OVER'}  ${name.padEnd(16)} p50 ${st.p50} p95 ${st.p95} p99 ${st.p99} ms · >33ms ${st.long33} >50ms ${st.long50}${A.raster ? ` · raster>50ms ${st.raster50}` : ''} · cpu ${st.cpuUpdate}+${st.cpuRender} ms · gpu ${st.gpu ?? 'n/a'} ms · full ${st.full} ms · ${st.calls} draws · ${(st.triangles / 1e6).toFixed(2)}M tris · load ${loadTotal} ms`);
}
await close();
console.log('load steps (ms):', Object.values(results)[0]?.loadSteps || '');

if (A.baseline && fs.existsSync(A.baseline)) {
  const base = JSON.parse(fs.readFileSync(A.baseline, 'utf8'));
  console.log('\nvs baseline:');
  for (const [name, r] of Object.entries(results)) {
    const b = base[name];
    if (!b) continue;
    const d = (k, unit = '') => `${k} ${b[k]}→${r[k]}${unit}`;
    console.log(`  ${name.padEnd(16)} ${d('p95', 'ms')} · ${d('calls')} · tris ${(b.triangles / 1e6).toFixed(2)}→${(r.triangles / 1e6).toFixed(2)}M · ${d('gpu', 'ms')} · ${d('full', 'ms')} · ${d('loadMs', 'ms')}`);
  }
}
if (A.save) fs.writeFileSync(A.save, JSON.stringify(results, null, 1));
process.exit(over ? 1 : 0);
