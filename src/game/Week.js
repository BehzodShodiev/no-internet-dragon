// The week: what brings people back on Monday. The Colossus that all colleagues wear down together, the week card with a
// stamp for each day played, the flags where colleagues' best runs ended, and the news since your last visit.
//
// This file is the rules only (no three.js, no page), so tools/weektest.mjs can check them in Node.
//
// What is stored, and where:
//   scores/<id>.week   { w, d, h, pd, ph, f, s, ps }, written by its player only (Leaderboard.js):
//                      w the week, d the damage dealt to its Colossus, h that Colossus's health, f how far the best Wild
//                      Run of the week got, s its score; pd, ph and ps are d, h and s of the week before (ps because
//                      the first run of a new week replaces the score on the board: Share.js still needs the old one).
//   progress.stats     s0..s6: the last week that weekday (0: Monday) was stamped. ck and cc: how many of the week card's
//                      and of the Colossus's rewards were paid, as week * 10 + count. bonus: the crystals they paid.
//                      All of them only grow, so two devices merge by the larger value like every other stat.
//
// The Colossus's health is worked out from everyone's rows and never stored as a shared number, because a player can
// only write their own row. Rewards are fixed and shown in advance; everyone who dealt any damage gets the same.
export const WEEK = {
  smash: 1, boss: 5, // damage of a smash, and of each hit point taken off a boss
  visitK: 5, // hits on the Colossus itself count this many times
  visitWorld: 3, visitTime: 30, // it comes in this world of a Wild Run, and stays this many seconds
  minHp: 4000, grow: 1.15, // its health: last week's damage and 15% more, but never less than minHp (about 28 ordinary runs)
  marks: [0.25, 0.5, 0.75, 1], markPay: [40, 60, 80, 120], // crystals at each share of its health
  days: [1, 2, 3, 5], dayPay: [20, 30, 50, 100], // crystals for this many days played in a week
  flags: 8, flagGap: 30, // the most flags in a run, and the least distance between two
};
const MAX = 1e6; // no honest week comes near this; larger numbers in a row are ignored

const day0 = (t = Date.now()) => Math.floor(t / 864e5);
/** A day's week number; weeks start on Monday (UTC). */
export const weekOf = (day = day0()) => Math.floor((day + 3) / 7);
/** 0 for Monday to 6 for Sunday. */
export const weekday = (day = day0()) => (((day + 3) % 7) + 7) % 7;
/** Whole days left in the week, today included. */
export const daysLeft = (day = day0()) => 7 - weekday(day);

/** The bosses take turns as the week's Colossus (ids of Game.bosses). */
export const GIANTS = [['ironhorn', 'IRONHORN'], ['stormwing', 'STORM WING'], ['tidewarden', 'TIDEWARDEN'], ['serpent', 'AURORA SERPENT'], ['lanternmaw', 'LANTERNMAW'], ['gunship', 'GUNSHIP']];
export function giantOf(week) {
  const [id, name] = GIANTS[((week % GIANTS.length) + GIANTS.length) % GIANTS.length];
  return { id, name: `COLOSSAL ${name}` };
}

const num = (v) => { v = Math.floor(Number(v)); return v > 0 && v <= MAX ? v : 0; };

/** A stored week object as seen in a given week: last week's numbers move to pd and ph, older ones read as nothing. */
export function readWeek(raw, week) {
  const z = { w: week, d: 0, h: 0, pd: 0, ph: 0, f: 0, s: 0, ps: 0 };
  if (!raw || typeof raw !== 'object') return z;
  if (raw.w === week) return { w: week, d: num(raw.d), h: num(raw.h), pd: num(raw.pd), ph: num(raw.ph), f: num(raw.f), s: num(raw.s), ps: num(raw.ps) };
  if (raw.w === week - 1) return { ...z, pd: num(raw.d), ph: num(raw.h), ps: num(raw.s) };
  return z;
}

/** Of two copies of one player's week object, the newer (weeks and damage only grow). */
export function newerWeek(a, b) {
  if (!a || !b) return a || b || null;
  if ((a.w || 0) !== (b.w || 0)) return (a.w || 0) > (b.w || 0) ? a : b;
  return (Number(a.d) || 0) >= (Number(b.d) || 0) ? a : b;
}

/**
 * Adds a run to your own week object. best: how far the run got if it is your best of the week, else 0; score: your best
 * score of the week. null: don't write.
 */
export function addRun(raw, week, { damage = 0, hp = 0, best = 0, score = 0 }) {
  if (raw?.w > week) return null; // written by a device whose clock is ahead: never replace it with an older week
  const me = readWeek(raw, week);
  if (!(damage > 0) && !(best > 0)) return null;
  return { ...me, d: Math.min(MAX, me.d + Math.max(0, Math.round(damage))), h: Math.max(me.h, num(hp)), f: num(best) || me.f, s: Math.max(me.s, num(score)) };
}

/** The Colossus as everyone's rows have it: { week, id, name, hp, damage, share (0..1), marks (reached), players }. */
export function colossus(raws, week) {
  let damage = 0, last = 0, players = 0;
  for (const raw of raws) {
    const r = readWeek(raw, week);
    damage += r.d;
    last += r.pd;
    if (r.d) players++;
  }
  const hp = Math.max(WEEK.minHp, Math.ceil((last * WEEK.grow) / 10) * 10);
  const share = Math.min(1, damage / hp);
  return { week, ...giantOf(week), hp, damage, share, marks: marksAt(damage, hp), players };
}

/** How many reward marks a damage reaches. */
export const marksAt = (damage, hp) => (hp > 0 ? WEEK.marks.filter((m) => damage >= m * hp).length : 0);

/** The next reward of a week: { need (a share or a number of days), pay }, or null when all are reached. */
export const nextMark = (c) => (c.marks < WEEK.marks.length ? { need: WEEK.marks[c.marks], pay: WEEK.markPay[c.marks] } : null);
export function nextDay(days) {
  const i = WEEK.days.findIndex((n) => days < n);
  return i < 0 ? null : { need: WEEK.days[i], pay: WEEK.dayPay[i] };
}

/** Pays the rewards from the last one paid up to `reached` in a week, once. Returns the crystals paid. */
function pay(stats, key, week, reached, pays) {
  const at = stats[key] || 0, paidWeek = Math.floor(at / 10);
  if (paidWeek > week) return 0;
  const had = paidWeek === week ? at % 10 : 0;
  if (reached <= had) return 0;
  stats[key] = week * 10 + reached;
  const sum = pays.slice(had, reached).reduce((a, b) => a + b, 0);
  stats.bonus = (stats.bonus || 0) + sum;
  return sum;
}

/**
 * Pays what the Colossus owes you: last week's rewards first (it may have fallen after your last visit), then this week's.
 * Only a player who dealt damage in that week is paid. Returns { last, now }: the crystals paid for each week.
 */
export function payColossus(stats, mine, raws, week) {
  const me = readWeek(mine, week);
  let last = 0;
  if (me.pd && me.ph) {
    let sum = 0;
    for (const raw of raws) sum += readWeek(raw, week).pd;
    last = pay(stats, 'cc', week - 1, marksAt(sum, me.ph), WEEK.markPay);
  }
  const now = me.d ? pay(stats, 'cc', week, colossus(raws, week).marks, WEEK.markPay) : 0;
  return { last, now };
}

/** The week card: which weekdays are stamped (Monday first). */
export const stamps = (stats, week) => [0, 1, 2, 3, 4, 5, 6].map((i) => stats[`s${i}`] === week);

/** Stamps a day and pays what the card then owes. Returns { fresh (a new stamp), days, paid }. */
export function stampDay(stats, day) {
  const week = weekOf(day), key = `s${weekday(day)}`;
  const fresh = (stats[key] || 0) < week;
  if (fresh) stats[key] = week;
  const days = stamps(stats, week).filter(Boolean).length;
  return { fresh, days, paid: pay(stats, 'ck', week, WEEK.days.filter((n) => days >= n).length, WEEK.dayPay) };
}

/** Flags for a run: colleagues' best Wild Runs of the week, nearest first: [{ id, at }]. weeks: Map of id to stored object. */
export function flagsFor(weeks, week, me) {
  const all = [];
  for (const [id, raw] of weeks) {
    const at = readWeek(raw, week).f;
    if (id !== me && at) all.push({ id, at });
  }
  all.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  const apart = [];
  for (const f of all) if (!apart.length || f.at - apart[apart.length - 1].at >= WEEK.flagGap) apart.push(f);
  if (apart.length <= WEEK.flags) return apart;
  // too many: an even spread, so that every player meets some, the farthest included
  return Array.from({ length: WEEK.flags }, (_, i) => apart[Math.round((i * (apart.length - 1)) / (WEEK.flags - 1))]);
}

/**
 * What changed since the last visit. before (null: a first visit) and the returned `seen` are { w, above: ids ahead of you
 * on the week's board, share }. rows: the week's board, best first; mine: your score on it.
 * Returns { news: { week (a new one began), passed: ids, from, to } | null, seen }.
 */
export function newsSince(before, { week, rows, me, mine, share }) {
  const above = rows.filter((r) => r.id !== me && r.best > mine).map((r) => r.id);
  const seen = { w: week, above, share };
  if (!before || !(before.w <= week)) return { news: null, seen };
  if (before.w < week) return { news: { week: true, passed: [], from: 0, to: share }, seen };
  const passed = mine > 0 ? above.filter((id) => !before.above?.includes(id)) : []; // (without a score nobody can pass you)
  const from = Math.min(share, Number(before.share) || 0);
  return { news: passed.length || share - from >= 0.01 ? { week: false, passed, from, to: share } : null, seen };
}
