// Lifetime stats, monster unlocks and crystal-shop purchases for this player. Kept in browser storage, and mirrored into the
// player's leaderboard row (when they can write to it) so it follows them to other devices.
const KEY = 'dragon.progress';
// xp: Kaiju XP (runs and missions, see game/Missions.js); missions: missions finished; m_<monster id>: the XP earned
// with that monster (its mastery, which unlocks its looks); bestL1-7: the best score in one run of each level (normal
// runs, not the Daily or the modes). Like every stat they only grow and merge by the larger value.
// The Wild Run's: wildRuns, hits (hearts lost), worlds (entered by choice), bestWorld (the most in one run). Whether people
// come back: days (played on), lastDay, playS (seconds in runs), and born = 1e5 - the first day, so that the larger value is
// the earlier day and the usual merge keeps it.
// The week's (see game/Week.js): s0-s6 (the last week each weekday was stamped), ck and cc (rewards paid, as week x 10 +
// count) and bonus (the crystals those rewards paid; kept apart from the crystals collected, which are a monster's goal).
export const STATS = ['s0', 's1', 's2', 's3', 's4', 's5', 's6', 'ck', 'cc', 'bonus', 'wildRuns', 'hits', 'worlds', 'bestWorld', 'days', 'lastDay', 'playS', 'born', 'runs', 'crystals', 'gunships', 'smashes', 'rages', 'closeCalls', 'bestScore', 'dailies', 'lastDaily',
  'xp', 'missions', 'm_kaiju', 'm_ghidorah', 'm_mothra', 'm_stormwing', 'm_rex', 'm_ramhead', 'm_dunegolem', 'm_geode', 'bestL1', 'bestL2', 'bestL3', 'bestL4', 'bestL5', 'bestL6', 'bestL7'];

/** Crystals to spend for every Kaiju Level reached. */
export const LEVEL_CRYSTALS = 100;

/** Kaiju XP from level k to level k + 1: 200, 300, 400… */
export const levelStep = (k) => 100 + 100 * k;

/** The XP that reaches Kaiju Level n (level 1 at 0 XP). */
export function xpForLevel(n) {
  let xp = 0;
  for (let k = 1; k < n; k++) xp += levelStep(k);
  return xp;
}

/** { level, into, need }: the Kaiju Level for an XP total, and how far into the next level it is. */
export function kaijuLevel(xp) {
  let level = 1, base = 0;
  while (xp >= base + levelStep(level)) base += levelStep(level++);
  return { level, into: xp - base, need: levelStep(level) };
}

export class Progress {
  constructor() {
    this.stats = Object.fromEntries(STATS.map((s) => [s, 0]));
    this.unlocked = new Set(['kaiju']);
    // the shop: crystals spent so far and what they bought. Spendable crystals = lifetime crystals - spent.
    this.spent = 0;
    this.owned = new Set();
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (saved) this.merge(saved);
    } catch { /* storage unavailable or corrupt: start fresh */ }
  }

  /** Takes the larger of each stat and of the crystals spent, and the union of unlocks and purchases. True if anything was new. */
  merge(data) {
    const before = JSON.stringify(this.toJSON());
    for (const s of STATS) this.stats[s] = Math.max(this.stats[s], Number(data?.stats?.[s]) || 0);
    // stats this version doesn't know (from a newer one) are kept too, so they survive a round trip
    for (const [s, v] of Object.entries(data?.stats || {})) if (!STATS.includes(s) && Number.isFinite(Number(v))) this.stats[s] = Math.max(this.stats[s] || 0, Number(v));
    for (const id of data?.unlocked || []) if (typeof id === 'string') this.unlocked.add(id);
    this.spent = Math.max(this.spent, Number(data?.spent) || 0);
    for (const id of data?.owned || []) if (typeof id === 'string') this.owned.add(id);
    return JSON.stringify(this.toJSON()) !== before;
  }

  /** Crystals available to spend in the shop: those collected, the week's rewards, and LEVEL_CRYSTALS for every Kaiju Level reached. */
  get balance() {
    return Math.max(0, this.stats.crystals + this.stats.bonus + LEVEL_CRYSTALS * (kaijuLevel(this.stats.xp).level - 1) - this.spent);
  }

  /** Counts today as a day played (once), and the first one ever. */
  playedOn(day) {
    if (!this.stats.born) this.stats.born = 1e5 - day;
    if (this.stats.lastDay >= day) return;
    this.stats.lastDay = day;
    this.add('days');
  }

  /**
   * Free items (no price) are everyone's; priced ones once bought; earned ones (earn: { stat, need }, the looks
   * that Kaiju Levels and mastery unlock) once that stat reaches need. Earned looks are never sold.
   */
  owns(item) {
    if (item.earn) return (this.stats[item.earn.stat] || 0) >= item.earn.need;
    return !item.price || this.owned.has(item.id);
  }

  /** Buys a priced item for its price in crystals; false if it can't be afforded, is already owned or isn't for sale. */
  buy(item) {
    if (!item.price || item.earn || this.owns(item) || this.balance < item.price) return false;
    this.spent += item.price;
    this.owned.add(item.id);
    return true;
  }

  add(stat, n = 1) {
    this.stats[stat] = (this.stats[stat] || 0) + n;
  }

  max(stat, v) {
    this.stats[stat] = Math.max(this.stats[stat] || 0, v);
  }

  /** Saves, first merging what is already stored (another tab may have counted more since). */
  save() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (saved) this.merge(saved);
      localStorage.setItem(KEY, JSON.stringify(this.toJSON()));
    } catch { /* storage unavailable or corrupt */ }
  }

  toJSON() {
    return { stats: { ...this.stats }, unlocked: [...this.unlocked], spent: this.spent, owned: [...this.owned] };
  }

  isUnlocked(m) {
    return !m.goal || this.unlocked.has(m.id);
  }

  /** { value, need, done } towards a monster's goal. */
  progressOf(m) {
    if (!m.goal) return { value: 1, need: 1, done: true };
    const value = Math.min(this.stats[m.goal.stat] || 0, m.goal.need);
    return { value, need: m.goal.need, done: this.unlocked.has(m.id) || value >= m.goal.need };
  }

  /** Unlocks every monster whose goal is now met; returns the newly unlocked ones. */
  check(monsters) {
    const fresh = [];
    for (const m of monsters) {
      if (!m.goal || this.unlocked.has(m.id)) continue;
      if ((this.stats[m.goal.stat] || 0) >= m.goal.need) {
        this.unlocked.add(m.id);
        fresh.push(m);
      }
    }
    return fresh;
  }
}
