// Company leaderboards on the artifact's shared store: one row per player, with their best run on each
// level ('best' is the Desert level and predates levels; 'l2' to 'l7' are the City, Volcano, Thornwood, Frostfall, Saltwind Harbor and Lantern Hollow).
// Rows store only the player's opaque id; names and photos are resolved from claude.ai profiles each
// time the board renders. Outside claude.ai (dev server, offline build) the boards stay switched off.
import { weekOf, newerWeek, addRun } from './Week.js';
export { weekOf };
const TOP = 50;
const MAX_SCORE = 999999;
// wk and wild: the Wild Run, this week and of all time (the two boards the game opens with).
export const BOARD_FIELDS = ['best', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'daily', 'tour', 'rush', 'wk', 'wild'];
// The Daily board stores day * DAY + score (day: days since 1970, UTC), so today's scores sort first and
// older days read as 0; the weekly board does the same with the week's number. Your own values on these two are
// kept in that stored form (this.mine).
const DAY = 1e6;
export const today = () => Math.floor(Date.now() / 864e5);
/** The period a board's scores belong to (null: they stand for good). */
const periodOf = (field, day) => (field === 'daily' ? day : field === 'wk' ? weekOf(day) : null);
/** A stored board value as a score (0 for another day's daily, or another week's). */
export function decode(field, v, day = today()) {
  v = Number(v) || 0;
  const p = periodOf(field, day);
  if (p === null) return Math.min(MAX_SCORE, Math.floor(v));
  return Math.floor(v / DAY) === p ? Math.floor(v % DAY) : 0;
}
/** The value a board stores for a score made on a day. */
export function encode(field, score, day = today()) {
  const p = periodOf(field, day);
  return p === null ? score : p * DAY + Math.min(DAY - 1, Math.floor(score)); // (more would read as another day's)
}

export class Leaderboard {
  constructor() {
    this.status = 'off'; // off | loading | slow | ready | error
    this.boards = Object.fromEntries(BOARD_FIELDS.map((f) => [f, []])); // field -> [{ id, best }], best first
    this.profiles = {};
    this.me = null;
    this.mine = Object.fromEntries(BOARD_FIELDS.map((f) => [f, 0])); // your bests, per field
    this.mineExists = false;
    this.weeks = new Map(); // id -> that player's `week` object (Week.js), from whichever board they are on
    this.stored = new Map(); // id -> that player's `wk` as stored, so last week's scores can still be read (Share.js)
    this.loaded = new Set(); // boards whose rows have arrived
    this._weekDue = false; // yours has something not written yet
    // Whether your own row exists, as far as a SUCCESSFUL read says: 'exists' | 'missing' | 'unknown'.
    // Only 'missing' may create the row with set(); anything else writes with update(), which can't
    // wipe the fields it doesn't name (other levels' bests, progress).
    this.mineState = 'unknown';
    this.mineRead = false; // a read of your row succeeded (its progress has been seen and merged)
    this.readOnly = false;
    this.saveError = null; // why the last run couldn't be posted: 'readonly' | 'network' | null
    this.onChange = null;
    this._writing = Promise.resolve();
    this._mineLoaded = Promise.resolve();
  }

  get enabled() {
    return this.status !== 'off';
  }

  /** Everyone's week is known (every row has the field 'best', so that board holds everyone). */
  get weeksReady() {
    return this.loaded.has('best') && this.loaded.has('wk');
  }

  async connect() {
    const claude = window.claude;
    if (typeof claude?.use !== 'function') return;
    this.status = 'loading';
    this._emit();
    let db = null, user = null;
    try {
      [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
    } catch { /* treated as unavailable below */ }
    if (!db) {
      this.status = 'off';
      this._emit();
      return;
    }
    this.db = db;
    this.user = user;
    this.me = user ? await user.id() : null;
    const can = user ? await user.can('data.write') : null;
    this.readOnly = !this.me || can === false;
    this.isOwner = user ? await user.isOwner() : false; // the owner may preview locked monsters

    const slow = setTimeout(() => {
      if (this.status === 'loading') { this.status = 'slow'; this._emit(); }
    }, 10000);
    let answered = 0;
    for (const field of BOARD_FIELDS) {
      db.collection('scores').orderBy(field, 'desc').limit(TOP).onSnapshot(
        (snap) => {
          if (!snap.metadata.fromCache && ++answered >= 1) clearTimeout(slow);
          const rows = [];
          let myRaw = 0;
          for (const d of snap.docs) {
            const raw = Number(d.data()?.[field]) || 0;
            const v = decode(field, raw);
            if (v > 0) rows.push({ id: d.id, best: v });
            if (d.id === this.me) { myRaw = raw; this._seeProgress(d.data()?.progress); }
            if (field === 'wk' && raw > 0) this.stored.set(d.id, raw);
            this._seeWeek(d.id, d.data()?.week);
          }
          if (!snap.metadata.fromCache) this.loaded.add(field);
          this.boards[field] = rows;
          if (myRaw > 0) this.mine[field] = Math.max(this.mine[field], periodOf(field, 0) === null ? decode(field, myRaw) : myRaw);
          this.status = 'ready';
          this._resolveAndEmit();
        },
        () => {
          clearTimeout(slow);
          if (this.status !== 'ready') this.status = 'error';
          this._emit();
        },
      );
    }
    // your own row (it may sit below the top 50 on some boards)
    if (this.me) this._mineLoaded = this._loadMine();
  }

  /** Reads your own row. Only a successful read decides whether it exists; a failed read leaves 'unknown'. */
  async _loadMine() {
    try {
      const s = await this.db.doc(`scores/${this.me}`).get();
      this.mineState = s.exists ? 'exists' : 'missing';
      this.mineRead = true;
      this.mineExists = s.exists;
      if (s.exists) {
        const d = s.data() || {};
        for (const f of BOARD_FIELDS) this.mine[f] = Math.max(this.mine[f], Number(d[f]) || 0);
        this._seeProgress(d.progress);
        this._seeWeek(this.me, d.week);
      }
      this._emit();
    } catch { /* stays 'unknown': every write re-reads before touching the row */ }
  }

  /**
   * Your row's progress: unlocks and lifetime stats from your other devices. It is a new object whenever it changed, also
   * while the page is open, and the game takes it in before it writes its own (Game._mergeRemote).
   */
  _seeProgress(p) {
    const key = p && typeof p === 'object' ? JSON.stringify(p) : '';
    if (!key || key === this._progressKey) return;
    this._progressKey = key;
    this.remoteProgress = p;
  }

  /** Keeps the newest copy of a player's week (the boards' snapshots arrive in any order). */
  _seeWeek(id, raw) {
    if (raw && typeof raw === 'object') this.weeks.set(id, newerWeek(this.weeks.get(id), raw));
  }

  /**
   * Writes fields into your row without ever replacing it. A row is only created (set) when a successful
   * read showed there is none; otherwise update() changes just the named fields. After a failed read the
   * row is re-read first, and if it is still unknown, update() is used (it fails harmlessly if the row is
   * missing, and the next write tries again). requireKnown: skip the write unless a read succeeded (used
   * for progress, which must be merged with what other devices wrote before it's replaced). fields may be a
   * function, called once the row has been read.
   */
  async _write(fields, requireKnown = false) {
    await this._mineLoaded;
    for (let i = 0; i < 2 && (this.mineState === 'unknown' || (requireKnown && !this.mineRead)); i++) {
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
      await this._loadMine();
    }
    if (requireKnown && !this.mineRead) return;
    if (typeof fields === 'function') fields = fields();
    const ref = this.db.doc(`scores/${this.me}`);
    if (this.mineState === 'missing') await ref.set({ ...this.mine, ...fields });
    else await ref.update(fields);
    this.mineState = 'exists';
    this.mineExists = true;
  }

  async _resolveAndEmit() {
    const ids = [...new Set(BOARD_FIELDS.flatMap((f) => this.boards[f].map((r) => r.id)))];
    if (this.user && ids.length) {
      try { this.profiles = await this.user.profiles(ids); } catch { /* names fall back */ }
    }
    this._emit();
  }

  _emit() {
    this.onChange?.(this);
  }

  rows(field) {
    return this.boards[field] || [];
  }

  myBest(field) {
    return decode(field, this.mine[field]);
  }

  name(id) {
    return id === this.me ? this.profiles[id]?.name || 'You' : this.profiles[id]?.name || 'Someone';
  }

  avatar(id) {
    return this.profiles[id]?.avatarUrl || '';
  }

  /** Rank (1-based) a score would hold among the other players on a board. */
  rankOf(field, score) {
    let r = 1;
    for (const row of this.rows(field)) if (row.id !== this.me && row.best > score) r++;
    return r;
  }

  /** Whether a board is a full page, so ranks past it are only "50+". */
  truncated(field) {
    return this.rows(field).length >= TOP;
  }

  /** The nearest player above a live score (not you), or null when you'd be on top. */
  rival(field, score) {
    const rows = this.rows(field);
    for (let i = rows.length - 1; i >= 0; i--) {
      if (rows[i].id !== this.me && rows[i].best > score) return rows[i];
    }
    return null;
  }

  /**
   * Mirrors lifetime stats and unlocks into your row, so they follow you to other devices. Best effort.
   * run ({ week, damage, hp, best, score }, see Week.addRun): what a finished run adds to your week, in the same write. It is
   * added to the row as last read; if the write fails, the next one carries it.
   */
  syncProgress(progress, run = null) {
    if (!this.db || this.readOnly || !this.me) return;
    let due = run;
    const add = () => {
      const w = due && addRun(this.weeks.get(this.me), due.week, due);
      due = null;
      if (w) { this.weeks.set(this.me, w); this._weekDue = true; }
    };
    if (this.mineRead) add();
    const write = async () => {
      let sent = null;
      try {
        await this._write(() => {
          add();
          sent = this._weekDue ? this.weeks.get(this.me) : null;
          return sent ? { progress, week: sent } : { progress };
        }, true);
        if (sent && this.weeks.get(this.me) === sent) this._weekDue = false;
      } catch { /* the local copy still has it */ }
    };
    this._writing = this._writing.then(write).catch(() => {});
  }

  /**
   * Posts a run on its board, or on several at once (a Wild Run: this week's and all time's), where it beats your
   * best. meta.day: the day the run started, which the daily and weekly boards post it to. One write names only the
   * fields that improved. Resolves true when it was written.
   */
  async submit(boards, score, meta) {
    score = Math.min(MAX_SCORE, Math.floor(score));
    this.saveError = null;
    const better = [].concat(boards).map((f) => [f, encode(f, score, meta.day)]).filter(([f, v]) => score > 0 && v > (this.mine[f] || 0));
    if (!this.db || !better.length) return false;
    if (this.readOnly || !this.me) {
      this.saveError = 'readonly';
      this._emit();
      return false;
    }
    for (const [f, v] of better) this.mine[f] = v;
    this._emit();
    const write = async () => {
      const fields = { ...Object.fromEntries(better.map(([f]) => [f, this.mine[f]])), at: Date.now(), view: meta.view, stage: meta.stage };
      try {
        await this._write(fields);
        return true;
      } catch (e) {
        if (e?.code === 'unavailable') {
          await new Promise((r) => setTimeout(r, 600 + Math.random() * 900));
          try { await this._write(fields); return true; } catch { /* give up */ }
        }
        // A write below the access rules rejects invalid_argument: this viewer has view-only access.
        // Only trusted once the row's state is known (an update() of a missing row also rejects).
        if ((e?.code === 'invalid_argument' || e?.code === 'not_granted') && this.mineState !== 'unknown') this.readOnly = true;
        this.saveError = this.readOnly ? 'readonly' : 'network';
        this._emit();
        return false;
      }
    };
    // one write at a time to this player's row
    const p = this._writing.then(write);
    this._writing = p.catch(() => false);
    return p;
  }
}
