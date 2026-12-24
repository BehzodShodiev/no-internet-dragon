// Data-safety gate: leaderboard writes never lose a player's other fields, and old local saves still load.
//   node tools/datatest.mjs [--url URL]
// Runs the game against tools/mock-claude.js with injected failures. Exit 1 on any failed check.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Session, sleep } from './lib/cdp.mjs';
import { serve, args } from './lib/server.mjs';

const A = args();
const mock = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'mock-claude.js'), 'utf8');
const { url, close } = await serve(A.url);
const s = await Session.launch({ w: 960, h: 540 });
await s.send('Page.addScriptToEvaluateOnNewDocument', { source: mock });
// ?wipe: a browser that never played (emptied as the new page starts: the old one saves its progress as it closes)
await s.send('Page.addScriptToEvaluateOnNewDocument', { source: "if (new URLSearchParams(location.search).get('wipe')) localStorage.clear();" });

let fails = 0;
const check = (name, ok, detail = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${detail ? ' · ' + detail : ''}`);
};
async function open(params, hash = '') {
  const u = new URL(url);
  u.hash = hash;
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  // (Chrome lets the old page save its progress even after the new one has started, which would undo the wipe)
  await s.evaluate(`window.__old = true; ${params.wipe ? 'Storage.prototype.setItem = () => {};' : ''}`);
  await s.navigate(u.toString());
  // (on a busy machine the old page can still answer for a moment, and it is on its title too)
  for (let i = 0; i < 100 && (await s.evaluate('window.__old')); i++) await sleep(50);
  if (!(await s.waitState('title', 90000))) throw new Error('no title');
  for (let i = 0; i < 40; i++) {
    if ((await s.evaluate('window.__game.board.status')) === 'ready') break;
    await sleep(150);
  }
}
const row = () => s.evaluate("JSON.stringify(window.__mockDocs.get('scores/u_me') || null)").then((j) => JSON.parse(j));
const writes = () => s.evaluate('JSON.stringify(window.__mockWrites)').then((j) => JSON.parse(j));
const submit = (field, score) => s.evaluate(`window.__game.board.submit('${field}', ${score}, { view: '3d', stage: 2 })`);
const sync = () => s.evaluate("(async () => { const b = window.__game.board; b.syncProgress({ stats: { crystals: 1 }, unlocked: ['kaiju'] }); await b._writing; return true; })()");

// 1. existing row, every read of it fails: the post must not replace the row
await open({ mockmine: '1', mockfail: 'get' });
await submit('l2', 1234);
await sync();
let r = await row(), w = await writes();
check('row kept when its reads fail', r && r.best === 500 && r.l3 === 900 && r.l2 === 1234 && r.progress?.stats?.crystals === 42, JSON.stringify(r));
check('no set() without a successful read', !w.some((x) => x.op === 'set'), w.map((x) => x.op).join(','));
check('progress not overwritten blind', !w.some((x) => 'progress' in x.body));

// 2. existing row, first read fails, retry succeeds
await open({ mockmine: '1', mockfail: 'get1' });
await submit('l2', 2222);
r = await row();
check('retry reads the row, then updates', r && r.best === 500 && r.l3 === 900 && r.l2 === 2222 && r.progress?.stats?.crystals === 42, JSON.stringify(r));
const merged = await s.evaluate('window.__game.progress.stats.crystals');
check('remote progress merged after the retry', merged >= 42, `crystals ${merged}`);

// 3. a new player: the first post creates the row
await open({});
await submit('l3', 3333);
await sync();
r = await row();
check('new row created', r && r.l3 === 3333 && r.best === 0 && r.progress?.stats?.crystals === 1, JSON.stringify(r));

// 3b. the Daily board: only today's scores show, and a daily post writes just its own field (encoded)
await open({ mockmine: '1' });
const daily = await s.evaluate(`JSON.stringify(window.__game.board.rows('daily'))`).then(JSON.parse);
check('daily shows only today', daily.length === 1 && daily[0].id === 'u_a' && daily[0].best === 4321, JSON.stringify(daily));
await s.evaluate('window.__mockWrites.length = 0');
await submit('daily', 1500);
await s.evaluate('window.__game.board._writing');
r = await row();
const w3 = await writes();
const dday = Math.floor(Date.now() / 864e5);
check('daily writes only its field, encoded', w3.length === 1 && w3[0].op === 'update' && w3[0].body.daily === dday * 1e6 + 1500 && !('best' in w3[0].body) && !('progress' in w3[0].body), JSON.stringify(w3));
check('daily post keeps the other fields', r && r.best === 500 && r.l3 === 900 && r.progress?.stats?.crystals === 42, JSON.stringify(r));
// 3c. Thornwood's board (a field added after launch): its post is a plain update of that one field
await s.evaluate('window.__mockWrites.length = 0');
await submit('l4', 4444);
await s.evaluate('window.__game.board._writing');
r = await row();
const w4 = await writes();
check('l4 writes only its field', w4.length === 1 && w4[0].op === 'update' && w4[0].body.l4 === 4444 && !['best', 'l2', 'l3', 'daily', 'progress'].some((k) => k in w4[0].body), JSON.stringify(w4));
// Frostfall's board the same way
await s.evaluate('window.__mockWrites.length = 0');
await submit('l5', 5555);
await s.evaluate('window.__game.board._writing');
const w5 = await writes();
check('l5 writes only its field', w5.length === 1 && w5[0].op === 'update' && w5[0].body.l5 === 5555 && !['best', 'l2', 'l3', 'l4', 'daily', 'progress'].some((k) => k in w5[0].body), JSON.stringify(w5));
// Saltwind Harbor's board the same way
await s.evaluate('window.__mockWrites.length = 0');
await submit('l6', 6666);
await s.evaluate('window.__game.board._writing');
const w6 = await writes();
check('l6 writes only its field', w6.length === 1 && w6[0].op === 'update' && w6[0].body.l6 === 6666 && !['best', 'l2', 'l3', 'l4', 'l5', 'daily', 'progress'].some((k) => k in w6[0].body), JSON.stringify(w6));
// Lantern Hollow's board the same way
await s.evaluate('window.__mockWrites.length = 0');
await submit('l7', 7777);
await s.evaluate('window.__game.board._writing');
const w7 = await writes();
check('l7 writes only its field', w7.length === 1 && w7[0].op === 'update' && w7[0].body.l7 === 7777 && !['best', 'l2', 'l3', 'l4', 'l5', 'l6', 'daily', 'progress'].some((k) => k in w7[0].body), JSON.stringify(w7));
r = await row();
check('l4 post keeps the other fields', r && r.best === 500 && r.l3 === 900 && r.l4 === 4444 && r.l5 === 5555 && r.l6 === 6666 && r.l7 === 7777 && r.progress?.stats?.crystals === 42, JSON.stringify(r));
const mb = await s.evaluate("window.__game.board.myBest('daily')");
check('daily best reads back', mb === 1500, String(mb));

// 4. no row and reads fail: nothing is created blind, and the viewer isn't marked read-only
await open({ mockfail: 'get' });
const ok4 = await submit('l2', 4444);
r = await row();
const ro = await s.evaluate('window.__game.board.readOnly');
check('no blind create', ok4 === false && r === null, `posted ${ok4}, row ${JSON.stringify(r)}`);
check('not wrongly read-only', ro === false);

// 5. view-only viewer
await open({ mockro: '1' });
const ok5 = await submit('best', 5555);
const err5 = await s.evaluate('window.__game.board.saveError');
check('view-only viewer is told', ok5 === false && err5 === 'readonly', `saveError ${err5}`);

// 6. old local saves keep working (pre-unlock progress, local bests, saved picks)
await open({ mockro: '1' });
await s.evaluate(`(() => { localStorage.setItem('dragon.progress', JSON.stringify({ stats: { crystals: 600, gunships: 5, runs: 9, futureStat: 7 }, unlocked: ['kaiju', 'a:future-trophy'] }));
  localStorage.setItem('dragon.hi', '777'); localStorage.setItem('dragon.hi.2', '888'); localStorage.setItem('dragon.monster', 'mothra');
  localStorage.setItem('dragon.skin', 'shin'); localStorage.setItem('dragon.level', '1'); return true; })()`);
await s.send('Page.reload', {});
await sleep(500);
await s.waitState('title', 90000);
const st = await s.evaluate(`JSON.stringify({ crystals: window.__game.progress.stats.crystals, unlocked: [...window.__game.progress.unlocked],
  monster: window.__game.monster.id, bests: window.__game.localBests, level: window.__game.levelIndex, skin: window.__game.skinIndex })`).then((j) => JSON.parse(j));
check('old progress loads', st.crystals === 600, JSON.stringify(st));
check('met goals unlock on load', st.unlocked.includes('ghidorah') && st.unlocked.includes('mothra'));
check('trophies kept and earned on load', st.unlocked.includes('a:future-trophy') && st.unlocked.includes('a:m-ghidorah'), st.unlocked.join(','));
const fut = await s.evaluate('window.__game.progress.stats.futureStat');
check('unknown stats kept', fut === 7, String(fut));
check('saved monster, level and bests restored', st.monster === 'mothra' && st.level === 1 && st.bests[0] === 777 && st.bests[1] === 888);

// 7. crystal shop: buying costs the price once, needs the crystals, is saved, merged and synced to the
// row, and a skin only tried on never starts a run
await open({});
await s.evaluate(`(() => { localStorage.setItem('dragon.progress', JSON.stringify({ stats: { crystals: 1000 }, unlocked: ['kaiju'] }));
  localStorage.setItem('dragon.monster', 'kaiju'); localStorage.removeItem('dragon.skin'); return true; })()`);
await s.send('Page.reload', {});
await sleep(500);
await s.waitState('title', 90000);
for (let i = 0; i < 40 && (await s.evaluate('window.__game.board.status')) !== 'ready'; i++) await sleep(150);
const buy = await s.evaluate(`(() => { const g = window.__game; g.selectMonster('kaiju');
  const at = (id) => g.monster.skins.findIndex((k) => k.id === id);
  g.selectSkin(at('midnight')); const before = g.progress.balance; g.buySkin();
  const after = g.progress.balance, owned = g.progress.owned.has('midnight'), saved = localStorage.getItem('dragon.skin');
  g.buySkin(); const again = g.progress.balance; // buying what you own costs nothing
  g.selectSkin(at('ivory')); g.buySkin(); // 1600: can't afford
  const ivory = g.progress.owned.has('ivory'), tried = g.skin.id, savedAfter = localStorage.getItem('dragon.skin');
  g._startIntro(); const runSkin = g.skin.id;
  return JSON.stringify({ before, after, owned, saved, again, ivory, tried, savedAfter, runSkin }); })()`).then((j) => JSON.parse(j));
check('a shop skin can be bought', buy.before === 1000 && buy.after === 700 && buy.owned && buy.saved === 'midnight' && buy.again === 700, JSON.stringify(buy));
check('not without the crystals', !buy.ivory && buy.savedAfter === 'midnight', JSON.stringify(buy));
check('a tried-on skin never starts a run', buy.tried === 'ivory' && buy.runSkin === 'midnight', JSON.stringify(buy));
await sleep(1500);
const shopRow = await row();
check('purchase synced to the row', shopRow?.progress?.owned?.includes('midnight') && shopRow.progress.spent === 300, JSON.stringify(shopRow?.progress));
await s.send('Page.reload', {});
await sleep(500);
await s.waitState('title', 90000);
const kept = await s.evaluate(`(() => { const p = window.__game.progress; const a = { owned: p.owned.has('midnight'), balance: p.balance };
  p.merge({ spent: 100, owned: ['dune'] }); a.mergedSpent = p.spent; a.mergedOwned = [...p.owned].sort().join(','); return JSON.stringify(a); })()`).then((j) => JSON.parse(j));
check('purchase kept after a reload', kept.owned && kept.balance === 700, JSON.stringify(kept));
check('purchases merge (spent: larger, owned: union)', kept.mergedSpent === 300 && kept.mergedOwned === 'dune,midnight', JSON.stringify(kept));

// 8. Kaiju XP, mastery and missions: a mission finished in a tab that closed mid-run pays on the next load, mastery
// unlocks a look that can't be bought, and the XP reaches the row
await open({});
await s.evaluate(`(() => { localStorage.setItem('dragon.progress', JSON.stringify({ stats: { crystals: 50, gunships: 5, xp: 300, m_ghidorah: 1400 }, unlocked: ['kaiju', 'ghidorah'] }));
  localStorage.setItem('dragon.missions', JSON.stringify({ v: 1, swap: -1, slots: [{ id: 'tank3', n: 3, done: true, by: 'ghidorah' }, { id: 'close3', n: 0 }] }));
  localStorage.setItem('dragon.monster', 'ghidorah'); return true; })()`);
await s.send('Page.reload', {});
await sleep(500);
await s.waitState('title', 90000);
for (let i = 0; i < 40 && (await s.evaluate('window.__game.board.status')) !== 'ready'; i++) await sleep(150);
const xp = await s.evaluate(`(() => { const g = window.__game, p = g.progress;
  const ember = g.monster.skins.findIndex((k) => k.id === 'hydra-ember');
  const r = { xp: p.stats.xp, mastery: p.stats.m_ghidorah, missions: p.stats.missions, slots: g.missions.slots.length,
    owned: p.owns(g.monster.skins[ember]), list: document.querySelectorAll('.missions.in-card .mi-list li').length };
  r.spent0 = p.spent; g.selectSkin(ember); g.buySkin(); r.spent = p.spent; r.tried = g.skin.id;
  return JSON.stringify(r); })()`).then((j) => JSON.parse(j));
check('a finished mission pays on load', xp.xp === 500 && xp.mastery === 1600 && xp.missions === 1 && xp.slots === 3 && xp.list === 3, JSON.stringify(xp));
check('mastery unlocks a look that is not sold', xp.owned && xp.spent === xp.spent0 && xp.tried === 'hydra-ember', JSON.stringify(xp));
await s.evaluate("(async () => { const g = window.__game; g.board.syncProgress(g.progress.toJSON()); await g.board._writing; return 1; })()");
r = await row();
check('XP and mastery reach the row', r?.progress?.stats?.xp === 500 && r.progress.stats.m_ghidorah === 1600, JSON.stringify(r?.progress?.stats));

// 9. the Wild Run's boards: this week's (wk, week x 1e6 + score) and all time's (wild), posted in one write that names
// only what improved; last week's scores read as nothing; the new stats merge without touching the old ones
await open({ mockmine: '1' });
const week = Math.floor((dday + 3) / 7);
const names = (o) => Object.keys(o).filter((k) => !['at', 'view', 'stage'].includes(k)).sort().join();
const post = async (score) => { await s.evaluate('window.__mockWrites.length = 0'); await s.evaluate(`window.__game.board.submit(['wk', 'wild'], ${score}, { view: '2d', stage: 3 })`); await s.evaluate('window.__game.board._writing'); return writes(); };
const wkRows = await s.evaluate("JSON.stringify(window.__game.board.rows('wk'))").then(JSON.parse);
check("this week's board hides last week's scores", wkRows.length === 3 && wkRows[0].best === 9350 && !wkRows.some((x) => x.id === 'u_b'), JSON.stringify(wkRows.map((x) => [x.id, x.best])));
const wildRows = await s.evaluate("JSON.stringify(window.__game.board.rows('wild'))").then(JSON.parse);
check('the all-time board keeps them', wildRows[0].id === 'u_b' && wildRows[0].best === 99000);
let p9 = await post(4321.7);
check('a Wild Run posts both boards in one write', p9.length === 1 && p9[0].op === 'update' && names(p9[0].body) === 'wild,wk' && p9[0].body.wk === week * 1e6 + 4321 && p9[0].body.wild === 4321, JSON.stringify(p9));
r = await row();
check('and keeps every other field', r.best === 500 && r.l3 === 900 && r.l2 === 0 && r.progress?.stats?.crystals === 42 && r.progress.stats.runs === 3, JSON.stringify(r));
check('a lower score posts nothing', (await post(4000)).length === 0);
await s.evaluate(`(() => { const d = window.__mockDocs.get('scores/u_me'); d.wk = ${(week - 1) * 1e6 + 8000}; d.wild = 8000; const b = window.__game.board; b.mine.wk = d.wk; b.mine.wild = d.wild; return 1; })()`);
check('your score of last week reads as zero', (await s.evaluate("window.__game.board.myBest('wk')")) === 0 && (await s.evaluate("window.__game.board.myBest('wild')")) === 8000);
p9 = await post(5000);
check('a new week posts below the all-time best, and leaves that alone', p9.length === 1 && names(p9[0].body) === 'wk' && (await row()).wild === 8000, JSON.stringify(p9));
p9 = await post(2.5e6);
check('a huge score stays in its week', p9.length === 1 && Math.floor(p9[0].body.wk / 1e6) === week, JSON.stringify(p9));
const mg = await s.evaluate(`(() => { const P = window.__game.progress.constructor; localStorage.setItem('dragon.progress', JSON.stringify({ stats: { crystals: 640, gunships: 2, runs: 9, xp: 250, bestL1: 3000 }, unlocked: ['kaiju'], spent: 300, owned: ['midnight'] }));
  const old = new P(), a = new P(), b = new P(), day = ${dday};
  a.playedOn(day - 9); a.playedOn(day - 9); a.playedOn(day - 2); b.playedOn(day - 4); b.add('hits', 7); a.add('hits', 3); a.add('worlds', 5);
  a.merge(b.toJSON());
  return JSON.stringify({ old: old.toJSON(), balance: old.balance, a: a.stats, first: 1e5 - a.stats.born - day }); })()`).then(JSON.parse);
check('an old save loads unchanged', mg.old.stats.crystals === 640 && mg.old.stats.gunships === 2 && mg.old.stats.runs === 9 && mg.old.stats.xp === 250 && mg.old.stats.bestL1 === 3000 && mg.old.spent === 300 && mg.old.owned.join() === 'midnight', JSON.stringify(mg.old));
check('Kaiju Level 2 brought its 100 crystals', mg.balance === 640 + 100 - 300, String(mg.balance));
check('two devices merge: the first day, the last day, the larger counts', mg.first === -9 && mg.a.days === 2 && mg.a.lastDay === dday - 2 && mg.a.hits === 7 && mg.a.worlds === 5, JSON.stringify([mg.first, mg.a.days, mg.a.hits, mg.a.worlds]));

// 10. the week: a run adds its damage to your own row in the write that carries progress, and touches nothing else;
// rewards are paid once; a failed read or write loses nothing; a view-only viewer writes and earns nothing
const ran = (o) => s.evaluate(`(async () => { const g = window.__game, b = g.board; window.__mockWrites.length = 0;
  b.syncProgress(g.progress.toJSON(), ${JSON.stringify(o)}); await b._writing; return JSON.stringify(window.__mockWrites); })()`).then(JSON.parse);
const gate = async () => { for (let i = 0; i < 40 && !(await s.evaluate('window.__game.board.weeksReady')); i++) await sleep(100); };
await open({ mockmine: '1', wipe: '1' });
await gate();
const seen = await s.evaluate("(() => { const g = window.__game; return JSON.stringify({ share: document.querySelector('#week-boss .wk-head span')?.textContent, bonus: g.progress.stats.bonus, writes: window.__mockWrites.length }); })()").then(JSON.parse);
check('the Colossus shows what colleagues did; looking at it pays and writes nothing', seen.share === '63% down' && seen.bonus === 0 && seen.writes === 0, JSON.stringify(seen));
const purse = () => s.evaluate('JSON.stringify([window.__game.progress.stats.crystals, window.__game.progress.balance])').then(JSON.parse);
const purse0 = await purse();
let w10 = await ran({ week, damage: 45, hp: 1500, best: 700 });
check("a run's damage goes out with progress, in one update", w10.length === 1 && w10[0].op === 'update' && names(w10[0].body) === 'progress,week' && JSON.stringify(w10[0].body.week) === JSON.stringify({ w: week, d: 45, h: 1500, pd: 0, ph: 0, f: 700, s: 0, ps: 0 }), JSON.stringify(w10.map((x) => [x.op, x.body.week])));
r = await row();
check('and keeps every other field', r.best === 500 && r.l3 === 900 && r.l2 === 0 && r.at === 1 && r.progress.stats.crystals === 42, JSON.stringify(r));
w10 = await ran({ week, damage: 5, hp: 1500, best: 0 });
check('the next run adds to it', w10.length === 1 && w10[0].body.week.d === 50 && w10[0].body.week.f === 700);
w10 = await ran({ week, damage: 0, hp: 1500, best: 0 });
check('a run without a hit leaves it alone', w10.length === 1 && names(w10[0].body) === 'progress');
// (the title pays by itself as soon as it sees your damage; asking again must pay nothing more)
await s.evaluate('(async () => { const g = window.__game; g._payWeek(); g._payWeek(); await g.board._writing; return 1; })()');
const purse1 = await purse(), paid = await s.evaluate('window.__game.progress.stats.bonus');
r = await row();
check('taking part pays 25% and 50% once, apart from the crystals collected', paid === 100 && purse1[0] === purse0[0] && purse1[1] === purse0[1] + 100, JSON.stringify([paid, purse0, purse1]));
check('the payment reaches the row, for your other devices', r.progress.stats.bonus === 100 && r.progress.stats.cc === week * 10 + 2 && r.week.d === 50, JSON.stringify([r.progress.stats.bonus, r.progress.stats.cc]));
await s.evaluate("(() => { const b = window.__game.board, real = b._write.bind(b); b._write = async (f) => { b._write = real; if (typeof f === 'function') f(); throw { code: 'unavailable' }; }; return 1; })()");
w10 = await ran({ week, damage: 30, hp: 1500, best: 0 });
check('a failed write writes nothing', w10.length === 0);
w10 = await ran({ week, damage: 0, hp: 1500, best: 0 });
check('and the next one carries it', w10.length === 1 && w10[0].body.week?.d === 80, JSON.stringify(w10.map((x) => x.body.week)));
w10 = await ran({ week: week + 1, damage: 7, hp: 1700, best: 90 });
check('a new week starts at zero and keeps the last one for its rewards', JSON.stringify(w10[0].body.week) === JSON.stringify({ w: week + 1, d: 7, h: 1700, pd: 80, ph: 1500, f: 90, s: 0, ps: 0 }), JSON.stringify(w10[0]?.body.week));
w10 = await ran({ week, damage: 7, hp: 1500, best: 90 });
check('and an older week never comes back', w10.length === 1 && !('week' in w10[0].body));
await open({ mockmine: '1', mockfail: 'get' });
w10 = await ran({ week, damage: 45, hp: 1500, best: 700 });
r = await row();
check('nothing is written while your row cannot be read', w10.length === 0 && r.best === 500 && !r.week && r.progress.stats.crystals === 42);
await open({ wipe: '1' });
await gate();
w10 = await ran({ week, damage: 45, hp: 1500, best: 700 });
r = await row();
check("a new player's row is created with it", w10.length === 1 && w10[0].op === 'set' && r.week.d === 45 && r.best === 0);
await open({ mockro: '1', wipe: '1' });
await gate();
w10 = await ran({ week, damage: 45, hp: 1500, best: 700 });
await s.evaluate('window.__game._payWeek()');
const ro10 = await s.evaluate("(() => { const g = window.__game; return JSON.stringify({ search: location.search, bonus: g.progress.stats.bonus, readOnly: g.board.readOnly, week: g.board.weeks.get('u_me') || null }); })()").then(JSON.parse);
check('a view-only viewer writes and earns nothing', w10.length === 0 && ro10.bonus === 0 && ro10.week === null, JSON.stringify([w10.map((x) => x.op), ro10]));

// 11. the Daily Challenge is a Wild Run of its own: it posts to its board only, plants no flag, and leaves your monster alone
await open({ mockmine: '1', wipe: '1' });
await gate();
await s.evaluate("window.__game.selectMonster('kaiju'); window.__game.startDaily()");
await s.waitState('running', 30000);
const d11 = await s.evaluate(`(() => { const g = window.__game; window.__mockWrites.length = 0; const at = { seed: g.seed, day: g.daily?.seed, start: g.wild?.powers.join(), power: g.daily?.power.id, monster: g.monster.id, want: g.daily?.monster.id, field: g.level.field, flags: g.flags.count, hearts: g.wild?.hearts };
  g.score = 2345; g.dist = 500; g.dealt = 12; g._die(); return JSON.stringify(at); })()`).then(JSON.parse);
check('the Daily starts with its power, monster and seed, and without flags', d11.seed === d11.day && d11.start === d11.power && d11.monster === d11.want && d11.field === 'daily' && d11.flags === 0 && d11.hearts === 3, JSON.stringify(d11));
await s.waitState('over', 30000);
await s.evaluate('window.__game.board._writing');
await sleep(300);
const w11 = await writes(), all11 = [...new Set(w11.flatMap((x) => Object.keys(x.body)))].sort().join();
r = await row();
check('it posts to the Daily board, and nothing to the Wild Run ones', w11.every((x) => x.op === 'update') && all11 === 'at,daily,progress,stage,view,week' && r.daily === dday * 1e6 + 2345 && !r.wk && !r.wild, all11);
check('its damage counts for the Colossus, without a flag', r.week.d === 12 && r.week.f === 0, JSON.stringify(r.week));
await s.evaluate('window.__game.hud.hideReveal?.(); window.__game._toTitle()');
const t11 = await s.evaluate('JSON.stringify({ daily: !!window.__game.daily, monster: window.__game.monster.id, field: window.__game.level.field, short: window.__game.level.short })').then(JSON.parse);
check('the title is back on the Wild Run, with your own monster', !t11.daily && t11.monster === 'kaiju' && t11.field === 'wk', JSON.stringify(t11));

// 12. a page left open on one device while you play on another: what it writes later never undoes the other's progress
await open({ mockmine: '1', wipe: '1' });
await gate();
const other = (stats, more = {}) => s.evaluate(`(async () => { const db = await window.claude.use('db'), d = window.__mockDocs.get('scores/u_me');
  await db.doc('scores/u_me').update({ progress: { ...d.progress, stats: { ...d.progress?.stats, ...${JSON.stringify(stats)} }, unlocked: ['kaiju', 'mothra'] }, ...${JSON.stringify(more)} }); window.__mockWrites.length = 0; return 1; })()`);
await other({ xp: 5000, crystals: 700, runs: 40 }, { week: { w: week, d: 60, h: 4000, pd: 0, ph: 0, f: 0 } });
await sleep(500);
await s.evaluate('window.__game.board._writing');
r = await row();
const w12 = await writes();
check('an open page that pays a reward keeps what the other device wrote', w12.length >= 1 && r.progress.stats.bonus === 100 && r.progress.stats.xp === 5000 && r.progress.stats.crystals === 700 && r.progress.stats.runs === 40 && r.progress.unlocked.includes('mothra') && r.week.d === 60, JSON.stringify([w12.length, r.progress.stats.xp, r.progress.stats.crystals, r.progress.unlocked]));
await s.evaluate('window.__game._onJump()');
await s.waitState('running', 30000);
await other({ xp: 9000, crystals: 900, runs: 55 });
await sleep(300);
const mid = await s.evaluate('window.__game.progress.stats.xp');
await s.evaluate('(() => { const g = window.__game; g.score = 900; g.dist = 200; g.crystalsRun = 0; g._die(); return 1; })()');
await s.waitState('over', 30000);
await s.evaluate('window.__game.board._writing');
await sleep(200);
r = await row();
check('and a run finished on it adds to the newer progress', mid === 5000 && r.progress.stats.xp >= 9020 && r.progress.stats.runs === 56 && r.progress.stats.crystals >= 900 && r.best === 500 && r.l3 === 900, JSON.stringify([mid, r.progress.stats.xp, r.progress.stats.runs, r.progress.stats.crystals]));

// 13. a colleague's challenge link: shown on the title (a first visit too), chased in the run, beaten once, sent back
const js = (e) => s.evaluate(`JSON.stringify(${e})`).then((v) => JSON.parse(v));
const shown = (id) => `!!document.getElementById('${id}').offsetParent`;
await open({ wipe: '1' }, 'beat-12340');
await gate();
const t13 = await js(`{ line: ${shown('challenge')} && document.getElementById('challenge').textContent, newcomer: document.body.classList.contains('newcomer'), writes: window.__mockWrites.length }`);
check('the title shows the challenge, also on a first visit', /12,340/.test(t13.line) && t13.newcomer && t13.writes === 0, JSON.stringify(t13));
await s.evaluate('window.__game._onJump()');
await s.waitState('running', 30000);
await s.evaluate('window.__game.graceT = 1e9');
await sleep(300);
const chip = () => js("(() => { const r = document.getElementById('rival'); return { on: !r.classList.contains('hidden'), goal: r.classList.contains('goal'), pts: r.querySelector('.pts').textContent }; })()");
const c13 = await chip();
check('the run shows it as the score to beat', c13.on && c13.goal && c13.pts === '12340', JSON.stringify(c13));
await s.evaluate('window.__game.score = 12341');
await sleep(300);
const won = await js("({ won: window.__game.challengeWon, left: window.__game.challenge, toast: document.getElementById('toast').textContent })");
const c14 = await chip();
check('beating it says so, and the next colleague takes its place', won.won === 12340 && won.left === 0 && /12,340/.test(won.toast) && !c14.goal, JSON.stringify([won, c14]));
await s.evaluate('window.__game._die()');
await s.waitState('over', 30000);
await s.evaluate('window.__game.hud.hideReveal?.(); window.__game.board._writing');
await sleep(300);
r = await row();
check("your best score of the week is kept with the week, for Monday's results", r.week.s > 12340 && r.week.s === r.wk % 1e6 && r.week.ps === 0, JSON.stringify([r.week, r.wk]));
const o13 = await js(`{ why: document.getElementById('over-next').textContent, button: ${shown('btn-challenge')}, score: Math.floor(window.__game.score) }`);
check('the results say so and offer to send one back', /beat the challenge/.test(o13.why) && o13.button, JSON.stringify(o13));
await s.evaluate("Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied = t; } } }); document.getElementById('btn-challenge').click()");
await sleep(100);
const k13 = await js("[window.__copied, document.getElementById('btn-challenge').textContent, window.__game.state]");
check('the button copies the score and the link, and starts no run', k13[0] === `I scored ${o13.score.toLocaleString('en-US')} in No Internet Dragon. Beat it: https://claude.ai/artifact/38LU4dJei24uvhwcSq25td#beat-${o13.score}` && /Copied/.test(k13[1]) && k13[2] === 'over', JSON.stringify(k13));
await s.evaluate("navigator.clipboard.writeText = async () => { throw new Error('refused'); }; document.getElementById('btn-challenge').click()");
await sleep(100);
const f13 = await js(`(() => { const t = document.getElementById('share-text'); return [!!t.offsetParent, t.value === window.__copied, t.selectionEnd - t.selectionStart === t.value.length]; })()`);
check('where copying is refused, the text stands ready to copy by hand', f13.every(Boolean), JSON.stringify(f13));
await s.evaluate('window.__game._toTitle()');
const hash = async (h) => { await s.evaluate(`location.hash = '${h}'`); await sleep(100); return js(`[window.__game.challenge, ${shown('challenge')}]`); };
const h13 = [await hash('beat-50000'), await hash('beat-12340'), await hash('nothing')];
check('a new link asks again; a beaten one and other names do not', JSON.stringify(h13) === '[[50000,true],[0,false],[0,false]]', JSON.stringify(h13));
// the owner's Monday message
await s.evaluate("navigator.clipboard.writeText = async (t) => { window.__copied = t; }; document.getElementById('btn-results').click()");
await sleep(100);
const m13 = await js(`[${shown('btn-results')}, window.__copied]`);
check("the owner can copy last week's results", m13[0] && /^1\. Farrukh Aliev: 99,000$/m.test(m13[1]) && /got away with 47%/.test(m13[1]) && !/12,34/.test(m13[1]), JSON.stringify(m13));
const n13 = await js(`(() => { const g = window.__game; g.board.isOwner = false; g._renderWeek(); return ${shown('btn-results')}; })()`);
check('nobody else sees that button', n13 === false);

await s.close();
await close();
console.log(fails ? `\n${fails} check(s) failed` : '\nall data checks passed');
process.exit(fails ? 1 : 0);
