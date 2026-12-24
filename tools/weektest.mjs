// The rules of the week (src/game/Week.js) in Node: the shared Colossus, the week card, flags and news.
//   node tools/weektest.mjs
import { WEEK, weekOf, weekday, daysLeft, giantOf, readWeek, newerWeek, addRun, colossus, marksAt, payColossus, stamps, stampDay, flagsFor, newsSince } from '../src/game/Week.js';
import { challengeIn, challengeText, lastWeek, resultsText, GAME_LINK } from '../src/game/Share.js';
import { weekOf as boardWeek, encode } from '../src/game/Leaderboard.js';
import { STATS, Progress } from '../src/game/Progress.js';

let fails = 0;
const check = (name, ok, detail = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${detail !== '' ? ' · ' + detail : ''}`);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sum = (a) => a.reduce((x, y) => x + y, 0);

// ---------------------------------------------------------------- the calendar
const monday = Date.UTC(2026, 11, 21) / 864e5, W = weekOf(monday);
check('a week runs from Monday to Sunday', [0, 1, 2, 3, 4, 5, 6].every((i) => weekOf(monday + i) === W && weekday(monday + i) === i) && weekOf(monday - 1) === W - 1 && weekOf(monday + 7) === W + 1);
check('and is the week of the boards', [0, 6, 7, 400].every((i) => boardWeek(monday + i) === weekOf(monday + i)) && Math.floor(encode('wk', 5, monday) / 1e6) === W);
check('days left count today', daysLeft(monday) === 7 && daysLeft(monday + 6) === 1);
check('six giants take turns', new Set([0, 1, 2, 3, 4, 5].map((i) => giantOf(W + i).id)).size === 6 && giantOf(W).id === giantOf(W + 6).id);

// ---------------------------------------------------------------- your own row
const a1 = addRun(null, W, { damage: 40, hp: 1500, best: 900, score: 5200 });
check('a first run starts the week', same(a1, { w: W, d: 40, h: 1500, pd: 0, ph: 0, f: 900, s: 5200, ps: 0 }), JSON.stringify(a1));
const a2 = addRun(a1, W, { damage: 25, hp: 1500 });
check('later runs add up, and a worse one leaves the flag and the score', a2.d === 65 && a2.f === 900 && a2.s === 5200);
const b1 = addRun(a2, W + 1, { damage: 10, hp: 1600, best: 300 });
check('a new week starts at zero and keeps the last one', same(b1, { w: W + 1, d: 10, h: 1600, pd: 65, ph: 1500, f: 300, s: 0, ps: 5200 }), JSON.stringify(b1));
check('two weeks on, nothing old counts', same(readWeek(a2, W + 2), { w: W + 2, d: 0, h: 0, pd: 0, ph: 0, f: 0, s: 0, ps: 0 }));
check('a run without a hit or a new best writes nothing', addRun(a2, W, { damage: 0 }) === null);
check('a device with a slow clock never replaces a newer week', addRun(b1, W, { damage: 99, best: 5000 }) === null);
check('of two copies the newer one counts', newerWeek(a1, a2) === a2 && newerWeek(b1, a2) === b1 && newerWeek(null, a1) === a1 && newerWeek(undefined, undefined) === null);
const junk = [null, 7, 'x', [], {}, { w: W, d: 'NaN' }, { w: W, d: -50 }, { w: W, d: 1e12 }, { w: W, d: { a: 1 } }, { w: String(W), d: 5 }];
check('broken rows count as nothing', junk.every((j) => readWeek(j, W).d === 0) && colossus(junk, W).damage === 0);

// ---------------------------------------------------------------- the Colossus
const team = [a2, { w: W, d: 1000, h: 1500, pd: 0, ph: 0, f: 2000 }, { w: W, d: 35, h: 1500 }];
const c = colossus(team, W);
check('its damage is the sum of the rows', c.damage === 1100 && c.hp === WEEK.minHp && c.players === 3 && c.marks === 1, JSON.stringify(c));
const big = [{ w: W, d: 3000, h: 1500 }, { w: W, d: 1000, h: 1500 }];
const next = colossus(big, W + 1);
check('the next one has 15% more than last week dealt', next.hp === 4600 && next.damage === 0 && next.share === 0, String(next.hp));
const moved = colossus([addRun(big[0], W + 1, { damage: 50, hp: 4600 }), big[1]], W + 1);
check('and its health does not move as people come back', moved.hp === 4600 && moved.damage === 50);
check('marks are reached at exactly their share', marksAt(374, 1500) === 0 && marksAt(375, 1500) === 1 && marksAt(1499, 1500) === 3 && marksAt(1500, 1500) === 4 && marksAt(1e5, 1500) === 4 && marksAt(5, 0) === 0);
const st = {};
let p = payColossus(st, a2, team, W);
check('taking part pays the reached rewards', p.now === WEEK.markPay[0] && st.bonus === WEEK.markPay[0], JSON.stringify(p));
p = payColossus(st, a2, team, W);
check('once', p.now === 0 && p.last === 0 && st.bonus === WEEK.markPay[0]);
const full = [...team, { w: W, d: 5000, h: 1500 }];
p = payColossus(st, a2, full, W);
check('the rest when it falls', p.now === sum(WEEK.markPay.slice(1)) && st.bonus === sum(WEEK.markPay));
check('a beginner gets as much as anyone', payColossus({}, { w: W, d: 1, h: 1500 }, full, W).now === sum(WEEK.markPay));
check('someone who dealt nothing gets nothing', payColossus({}, null, full, W).now === 0 && payColossus({}, { w: W, d: 0, h: 0, f: 10 }, full, W).now === 0);
const late = {};
p = payColossus(late, a2, full, W + 1);
check("last week's rewards wait for you", p.last === sum(WEEK.markPay) && p.now === 0, JSON.stringify(p));
check('and are paid once too', payColossus(late, a2, full, W + 1).last === 0 && payColossus(late, addRun(a2, W + 1, { damage: 5, hp: 9000 }), full, W + 1).last === 0);
check('but not two weeks later', payColossus({}, a2, full, W + 2).last === 0);

// ---------------------------------------------------------------- the week card
const s = {};
const card = [0, 0, 1, 3, 4, 6].map((i) => stampDay(s, monday + i));
check('one stamp a day', same(card.map((x) => x.days), [1, 1, 2, 3, 4, 5]) && same(card.map((x) => x.fresh), [true, false, true, true, true, true]));
check('rewards at 1, 2, 3 and 5 days, each once', same(card.map((x) => x.paid), [WEEK.dayPay[0], 0, WEEK.dayPay[1], WEEK.dayPay[2], 0, WEEK.dayPay[3]]) && s.bonus === sum(WEEK.dayPay), JSON.stringify(card.map((x) => x.paid)));
const m2 = stampDay(s, monday + 7);
check('Monday starts an empty card', m2.days === 1 && m2.paid === WEEK.dayPay[0] && same(stamps(s, W + 1), [true, false, false, false, false, false, false]));

// two devices: stamps, payments and an older save through Progress (which keeps no storage in Node)
check('the new stats are known', ['s0', 's1', 's2', 's3', 's4', 's5', 's6', 'ck', 'cc', 'bonus'].every((k) => STATS.includes(k)));
const A = new Progress(), B = new Progress();
stampDay(A.stats, monday); stampDay(B.stats, monday + 2);
A.merge(B.toJSON()); B.merge(A.toJSON());
check('stamps of two devices add up', same(stamps(A.stats, W), [true, false, true, false, false, false, false]) && same(A.toJSON().stats, B.toJSON().stats));
const again = stampDay(A.stats, monday + 2);
check('and the second day is paid once they meet', again.paid === WEEK.dayPay[1] && !again.fresh, JSON.stringify(again));
const old = new Progress();
old.merge({ stats: { crystals: 640, xp: 250, runs: 9 }, unlocked: ['kaiju', 'ghidorah'], spent: 300, owned: ['midnight'] });
const before = old.balance;
check('an old save has an empty card and the same balance', before === 640 + 100 - 300 && stamps(old.stats, W).every((x) => !x));
stampDay(old.stats, monday);
check('rewards can be spent, and leave the crystals collected alone', old.balance === before + WEEK.dayPay[0] && old.stats.crystals === 640);

// ---------------------------------------------------------------- flags
const weeks = new Map([['me', { w: W, d: 1, f: 500 }], ['a', { w: W, d: 1, f: 900 }], ['b', { w: W, d: 1, f: 200 }], ['old', { w: W - 1, d: 1, f: 700 }], ['near', { w: W, d: 1, f: 910 }], ['none', { w: W, d: 9 }]]);
check("flags: colleagues' runs of this week, nearest first, never two on one spot", same(flagsFor(weeks, W, 'me'), [{ id: 'b', at: 200 }, { id: 'a', at: 900 }]), JSON.stringify(flagsFor(weeks, W, 'me')));
const many = flagsFor(new Map(Array.from({ length: 40 }, (_, i) => [`p${i}`, { w: W, d: 1, f: 100 + i * 100 }])), W, 'me');
check('at most 8, spread over the whole field', many.length === 8 && many[0].at === 100 && many[7].at === 4000 && many.every((f, i) => !i || f.at > many[i - 1].at));

// ---------------------------------------------------------------- since you last played
const rows = (o) => Object.entries(o).map(([id, best]) => ({ id, best })).sort((x, y) => y.best - x.best);
let n = newsSince(null, { week: W, rows: rows({ a: 900, me: 500 }), me: 'me', mine: 500, share: 0.2 });
check('a first visit has no news', n.news === null && same(n.seen, { w: W, above: ['a'], share: 0.2 }));
let m = newsSince(n.seen, { week: W, rows: rows({ a: 950, b: 700, me: 500 }), me: 'me', mine: 500, share: 0.55 });
check('who passed you, and how far the Colossus came', same(m.news, { week: false, passed: ['b'], from: 0.2, to: 0.55 }), JSON.stringify(m.news));
check('nothing new says nothing', newsSince(m.seen, { week: W, rows: rows({ a: 950, b: 700, me: 500 }), me: 'me', mine: 500, share: 0.55 }).news === null);
check('nobody passes a player without a score', newsSince({ w: W, above: [], share: 0 }, { week: W, rows: rows({ a: 9 }), me: 'me', mine: 0, share: 0 }).news === null);
check('a new week is news', same(newsSince(m.seen, { week: W + 1, rows: [], me: 'me', mine: 0, share: 0 }).news, { week: true, passed: [], from: 0, to: 0 }));
check('broken memory of the last visit is harmless', [{}, 5, { w: W }, { w: W, above: 'x', share: 'y' }].every((x) => { try { newsSince(x, { week: W, rows: rows({ a: 9 }), me: 'me', mine: 1, share: 0.1 }); return true; } catch { return false; } }));

// ---------------------------------------------------------------- inviting colleagues (Share.js)
check('a challenge link names the score, and nothing else is one', challengeIn('#beat-12340') === 12340 && ['', '#', '#beat-', '#beat-0', '#beat--5', '#beat-1e9', '#beat-1234567', '#beat-12a', 'beat-12', '#week', undefined].every((h) => challengeIn(h) === 0));
const sent = challengeText(12340.7);
check('the copied challenge opens as itself', sent === `I scored 12,340 in No Internet Dragon. Beat it: ${GAME_LINK}#beat-12340` && challengeIn(sent.slice(sent.indexOf('#'))) === 12340, sent);
// Monday: a has played again already (its old score is in ps), b and c have not (theirs is still on the board), d is new
const now = new Map([['a', addRun({ w: W, d: 3000, h: 4000, s: 9000 }, W + 1, { damage: 5, hp: 4000, best: 10, score: 100 })], ['b', { w: W, d: 500, h: 4000, f: 5 }], ['c', { w: W - 1, d: 900, h: 4000 }], ['d', { w: W + 1, d: 70, h: 4000, s: 800 }]]);
const wk = new Map([['a', (W + 1) * 1e6 + 100], ['b', W * 1e6 + 12000], ['c', (W - 1) * 1e6 + 50000], ['d', (W + 1) * 1e6 + 800], ['e', W * 1e6 + 40]]);
const last = lastWeek(now, wk, W + 1);
check("last week's results: old scores count, this week's and older ones don't", same(last.top, [{ id: 'b', score: 12000 }, { id: 'a', score: 9000 }, { id: 'e', score: 40 }]) && last.players === 3 && last.hunters === 2 && last.share === 0.875 && last.name === giantOf(W).name, JSON.stringify(last));
const msg = resultsText(last, (id) => id.toUpperCase(), W + 1).split('\n');
check('as a message', msg.length === 7 && msg[1] === '1. B: 12,000' && msg[3] === '3. E: 40' && /got away with 13% of its health left/.test(msg[4]) && msg[6].endsWith(GAME_LINK), msg.join(' / '));
check('a Colossus that fell is told so', /fell\. 2 of us/.test(resultsText({ ...last, share: 1 }, (id) => id, W + 1)) && /alone/.test(resultsText({ ...last, share: 1, hunters: 1 }, (id) => id, W + 1)));
check('a week nobody played has no results', lastWeek(new Map([['c', { w: W - 1, d: 900, h: 4000 }]]), new Map(), W + 1) === null && lastWeek(new Map(), new Map(), W) === null);

console.log(fails ? `\n${fails} check(s) failed` : '\nall rules of the week hold');
process.exit(fails ? 1 : 0);
