// Missions, Kaiju XP and earned looks, without a browser: a scripted list of game events goes through
// src/game/Missions.js and the results are checked against what the rules say.
//   node tools/missiontest.mjs
import fs from 'node:fs';
import { MISSIONS, Missions, TIER_XP, maxTier } from '../src/game/Missions.js';
import { Progress, xpForLevel, kaijuLevel, STATS } from '../src/game/Progress.js';
import { MONSTERS } from '../src/entities/Monsters.js';
import { ACHIEVEMENTS, checkTrophies } from '../src/game/Achievements.js';

let fails = 0;
const check = (name, ok, detail = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${detail ? ' · ' + detail : ''}`);
};
// a fake localStorage and a repeatable random stream
const store = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m }; };
const rng = (seed = 7) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const slots = (list) => JSON.stringify({ v: 1, swap: -1, slots: list });
const ctx = (level = 1, monster = 'kaiju', mode = null) => ({ level, monster, mode });

// 1. the templates: unique ids, tiers, and every event is one the game reports
const ids = new Set(MISSIONS.map((t) => t.id));
check('about 40 templates with unique ids', MISSIONS.length >= 40 && ids.size === MISSIONS.length, `${MISSIONS.length} templates`);
check('tiers 1 to 3, positive needs', MISSIONS.every((t) => TIER_XP[t.tier] > 0 && t.need > 0 && ['run', 'life'].includes(t.scope)));
const game = fs.readFileSync(new URL('../src/game/Game.js', import.meta.url), 'utf8');
const fired = new Set([...game.matchAll(/_event\('(\w+)'/g)].map((m) => m[1]));
const unknown = [...new Set(MISSIONS.map((t) => t.event))].filter((e) => !fired.has(e));
check('every mission event is reported by the game', !unknown.length, unknown.length ? `never fired: ${unknown.join(', ')}` : [...fired].join(','));
const monsterIds = new Set(MONSTERS.map((m) => m.id));
check('monster missions name real monsters', MISSIONS.every((t) => !t.monster || monsterIds.has(t.monster)));
check('every monster has a mastery stat', MONSTERS.every((m) => STATS.includes(`m_${m.id}`)));

// 2. a new player: three different easy missions; monster missions only once that monster is unlocked
const fresh = new Missions({ rng: rng(1), storage: store(), unlocked: (id) => id === 'kaiju' || id === 'rex' });
fresh.fill(1);
const L = fresh.slots.map((s) => s.t);
check('three missions, all tier 1 at level 1', L.length === 3 && L.every((t) => t.tier <= maxTier(1)), L.map((t) => t.id).join(','));
check('no two count the same thing', new Set(L.map((t) => t.event + (t.types || ''))).size === 3);
let lockedOffered = false;
for (let i = 0; i < 300; i++) {
  const m = new Missions({ rng: rng(i + 2), storage: null, unlocked: (id) => id === 'kaiju' });
  m.fill(9);
  if (m.slots.some((s) => s.t.monster && s.t.monster !== 'kaiju')) lockedOffered = true;
}
check('locked monsters get no missions', !lockedOffered);

// 3. a scripted run: events count only where their filters match, and finish at need
const st = store({ 'dragon.missions': slots([{ id: 'tank3', n: 0 }, { id: 'mult4city', n: 0 }, { id: 'smash60', n: 58 }]) });
const m = new Missions({ rng: rng(3), storage: st });
m.startRun();
const done = [];
const ev = (name, v, type, c) => { const r = m.event(name, v, type, c); if (r) done.push(...r.map((t) => t.id)); };
ev('smash', 1, 'cactusS', ctx());
ev('smash', 1, 'tank', ctx());
ev('mult', 4, null, ctx(1)); // ×4 on the Desert: not Night City
ev('smash', 1, 'tank', ctx(1, 'ghidorah'));
check('a life mission finishes across runs', done.join() === 'smash60', done.join());
ev('smash', 1, 'tank', ctx(1, 'ghidorah'));
check('three tanks finish "Smash 3 tanks"', done.join() === 'smash60,tank3', done.join());
check('the Desert combo did not count for Night City', !m.slots.find((s) => s.t.id === 'mult4city').done);
ev('mult', 3, null, ctx(2));
ev('mult', 4, null, ctx(2));
check('×4 on Night City finishes it', done.join() === 'smash60,tank3,mult4city');
ev('smash', 5, 'tank', ctx());
check('a finished mission counts no more', done.length === 3);
const saved = JSON.parse(st.getItem('dragon.missions'));
check('finishing is saved at once', saved.slots.filter((s) => s.done).length === 3, st.getItem('dragon.missions'));

// 4. the run ends: XP for each, mastery to the monster that finished it, and three new missions
const p = new Progress();
p.stats.xp = 150;
const paid = m.payout(p);
check('payout: 100 + 200 + 200 XP', paid.length === 3 && p.stats.xp === 650 && p.stats.missions === 3, JSON.stringify(paid));
check('mastery goes to who finished it', p.stats.m_kaiju === 300 && p.stats.m_ghidorah === 200, `kaiju ${p.stats.m_kaiju}, hydra ${p.stats.m_ghidorah}`);
check('three new missions take their places', m.slots.length === 3 && m.slots.every((s) => !s.done && s.isNew), m.slots.map((s) => s.t.id).join(','));
check('level 3 now: up to tier 2', kaijuLevel(p.stats.xp).level === 3 && m.slots.every((s) => s.t.tier <= 2), `level ${kaijuLevel(p.stats.xp).level}`);

// 5. one-run counts restart at the next run; counts across runs don't
const st2 = store({ 'dragon.missions': slots([{ id: 'close8', n: 0 }, { id: 'crystal250', n: 10 }, { id: 'score5k', n: 0 }]) });
const m2 = new Missions({ storage: st2 });
m2.startRun();
m2.event('close', 1, null, ctx());
m2.event('close', 1, null, ctx());
m2.event('crystal', 1, null, ctx());
m2.event('score', 3000, null, ctx());
m2.save();
m2.startRun();
const byId = (mm, id) => mm.slots.find((s) => s.t.id === id);
check('one-run counts restart', byId(m2, 'close8').n === 0 && byId(m2, 'score5k').n === 0);
check('lifetime counts carry over', byId(m2, 'crystal250').n === 11);
const back = new Missions({ storage: st2 });
check('missions reload from storage', back.slots.map((s) => `${s.t.id}:${s.n}`).join() === 'close8:2,crystal250:11,score5k:3000', back.slots.map((s) => `${s.t.id}:${s.n}`).join());

// 6. bad storage: unknown ids and corrupt data are dropped, not fatal
const odd = new Missions({ rng: rng(4), storage: store({ 'dragon.missions': slots([{ id: 'gone' }, { id: 'tank3', n: 99 }, { id: 'tank3' }]) }) });
check('unknown and repeated ids dropped, counts capped', odd.slots.length === 1 && odd.slots[0].n === 3, JSON.stringify(odd.slots.map((s) => [s.t.id, s.n])));
const broken = new Missions({ rng: rng(5), storage: store({ 'dragon.missions': '{oops' }) });
broken.fill(1);
check('corrupt storage starts over', broken.slots.length === 3);

// 7. one swap a day, never of a finished mission
const sw = new Missions({ rng: rng(6), storage: store({ 'dragon.missions': slots([{ id: 'tank3', n: 3, done: true }, { id: 'close3', n: 0 }, { id: 'drop1', n: 0 }]) }) });
const before = sw.slots[1].t.id;
check('a finished mission cannot be swapped', !sw.swap(0, 5, 100));
check('a swap rolls a different mission', sw.swap(1, 5, 100) && sw.slots[1].t.id !== before, `${before} -> ${sw.slots[1].t.id}`);
check('only one swap a day', !sw.swap(2, 5, 100) && sw.swap(2, 5, 101));

// 8. Kaiju Level curve
check('level curve', xpForLevel(1) === 0 && xpForLevel(2) === 200 && xpForLevel(10) === 5400 && xpForLevel(20) === 20900);
const k = kaijuLevel(5399), k2 = kaijuLevel(5400);
check('level from XP', kaijuLevel(0).level === 1 && kaijuLevel(199).level === 1 && kaijuLevel(200).level === 2 && k.level === 9 && k2.level === 10 && k2.into === 0 && k2.need === 1100, JSON.stringify([k, k2]));

// 9. earned looks: never sold, owned at their goal, and the build and score of their monster's own look
const pr = new Progress();
pr.stats.crystals = 99999;
const all = MONSTERS.flatMap((mm) => mm.skins.map((s) => [mm, s]));
const earned = all.filter(([, s]) => s.earn);
check('earned looks for every monster', MONSTERS.every((mm) => mm.skins.some((s) => s.earn)), earned.map(([, s]) => s.id).join(','));
check('earned looks keep build and score', earned.every(([mm, s]) => s.hitX === mm.skins[0].hitX && (s.score ?? s.hitX) === (mm.skins[0].score ?? mm.skins[0].hitX)));
check('skin ids unique per monster', MONSTERS.every((mm) => new Set(mm.skins.map((s) => s.id)).size === mm.skins.length));
const ember = MONSTERS.find((mm) => mm.id === 'ghidorah').skins.find((s) => s.id === 'hydra-ember');
check('an earned look cannot be bought', !pr.buy(ember) && !pr.owns(ember) && pr.spent === 0);
pr.stats.m_ghidorah = 1500;
check('it is owned at its goal', pr.owns(ember));
const aurora = MONSTERS[0].skins.find((s) => s.id === 'aurora');
pr.stats.xp = xpForLevel(10) - 1;
const notYet = pr.owns(aurora);
pr.stats.xp = xpForLevel(10);
check('Aurora at Kaiju Level 10', !notYet && pr.owns(aurora));
const midnight = MONSTERS[0].skins.find((s) => s.id === 'midnight');
check('shop skins still sell', pr.buy(midnight) && pr.owns(midnight) && pr.spent === midnight.price);

// 10. stats merge by the larger value (two devices) and round-trip
const a = new Progress(), b = new Progress();
a.stats.xp = 900; a.stats.m_rex = 400; b.stats.xp = 700; b.stats.m_rex = 650; b.stats.missions = 4;
a.merge(JSON.parse(JSON.stringify(b.toJSON())));
check('XP, mastery and missions merge by max', a.stats.xp === 900 && a.stats.m_rex === 650 && a.stats.missions === 4);

// 11. the new trophies
const tp = new Progress();
tp.stats.missions = 25;
tp.stats.xp = xpForLevel(10);
const got = checkTrophies(tp).map((t) => t.id);
// 12. the Wild Run's missions and trophies: they count only there, and a level's mission counts wherever that level is
const st3 = store({ 'dragon.missions': slots([{ id: 'wild3', n: 0 }, { id: 'power3', n: 0 }, { id: 'volcano4k', n: 0 }]) });
const m3 = new Missions({ storage: st3 });
m3.startRun();
m3.event('reach', 3, null, ctx(1));
check('a Wild Run mission needs a Wild Run', byId(m3, 'wild3').n === 0);
m3.event('reach', 2, null, ctx(2, 'rex', 'wild'));
for (let n = 0; n < 3; n++) m3.event('power', 1, null, ctx(2, 'rex', 'wild'));
m3.event('score', 4100, null, ctx(2, 'rex', 'wild'));
check('three powers, not yet the 3rd world', byId(m3, 'power3').done && !byId(m3, 'wild3').done && byId(m3, 'volcano4k').n === 0);
m3.event('reach', 3, null, ctx(3, 'rex', 'wild'));
m3.event('score', 4200, null, ctx(3, 'rex', 'wild'));
check('the 3rd world, and the points in the Volcano', byId(m3, 'wild3').done && byId(m3, 'volcano4k').done);
const wt = (rec) => checkTrophies(new Progress(), { level: 0, loops: 0, worlds: 0, hits: 0, powers: 0, score: 0, ...rec }).map((t) => t.id);
check('Wild Run trophies', wt({ worlds: 4, hits: 1, powers: 6 }).includes('wild4') && wt({ worlds: 4, hits: 1, powers: 6 }).includes('loaded') && !wt({ worlds: 4, hits: 1 }).includes('unhurt') && wt({ worlds: 3 }).includes('unhurt') && !wt({ worlds: 7 }).includes('wild8'), wt({ worlds: 8, powers: 6 }).join());
check('mission and level trophies', got.includes('missions25') && got.includes('level10') && ACHIEVEMENTS.length >= 26, got.join(','));

console.log(fails ? `\n${fails} mission check(s) failed` : '\nall mission checks passed');
process.exit(fails ? 1 : 0);
