// DOM overlay: score, meters, combo, boss bar, banners, pop-ups, warnings, menus, toasts and leaderboards.
import { kaijuLevel } from './Progress.js';
import { POWER, WILD, HEART_ICON, GEM_ICON, worldPoints } from './WildRun.js';
import { LEVELS } from './Stages.js';

const $ = (id) => document.getElementById(id);
const num = (n) => Math.round(n).toLocaleString('en-US');
const pad = (n) => String(Math.floor(n)).padStart(5, '0');
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
/** 'NIGHT CITY' -> 'Night City' */
const nice = (name) => name.replace(/\b\w+/g, (w) => w[0] + w.slice(1).toLowerCase());
/** One of the game's own icons (a path in a 24 x 24 box), in a colour. */
const icon = (path, tint, cls = 'ico') => {
  const e = el('span', cls);
  e.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  if (tint != null) e.style.setProperty('--tint', `#${tint.toString(16).padStart(6, '0')}`);
  return e;
};
const powerIcon = (id) => {
  const p = POWER[id];
  const e = icon(p.icon, p.tint);
  e.title = `${p.name}: ${p.key}`;
  return e;
};

export class HUD {
  constructor() {
    this.el = {
      score: $('score'), hi: $('hi'), charge: $('charge'), chargeFill: $('charge-fill'),
      title: $('title-screen'), over: $('gameover'), pause: $('pause'), loading: $('loading'),
      loadBar: $('load-bar'), loadText: $('load-text'), toast: $('toast'), hud: $('hud'),
      finalScore: $('final-score'), finalBest: $('final-best'), newBest: $('new-best'),
      view: $('btn-view'), sound: $('btn-sound'), quality: $('btn-quality'), pauseBtn: $('btn-pause'),
      online: $('online-status'),
      combo: $('combo'), chainFill: $('chain-fill'), mult: $('mult'),
      rage: $('rage'), rageFill: $('rage-fill'),
      bossBar: $('boss-bar'), bossName: $('boss-name'), bossHp: $('boss-hp'),
      banner: $('banner'), bannerSub: $('banner-sub'), bannerTitle: $('banner-title'),
      popups: $('popups'), warnings: $('warnings'),
      rival: $('rival'), boardBtn: $('btn-board'), board: $('board'),
      boardTitle: $('board-title'), overBoard: $('over-board'), overRank: $('over-rank'), overStats: $('over-stats'),
      monsters: $('monsters'),
      wild: $('wild'), hearts: $('hearts'), powers: $('powers'), choice: $('choice'),
    };
    this._lastScore = -1;
    this._blink = 0;
    this._toastTimer = 0;
    this.fireButton = document.querySelector('.tbtn.fire');
    this._popups = Array.from({ length: 16 }, () => this.el.popups.appendChild(el('div', 'popup')));
    this._popIdx = 0;
    this._warns = Array.from({ length: 4 }, () => {
      const w = this.el.warnings.appendChild(el('div', 'warn'));
      w.hidden = true;
      return w;
    });
    this._rivalId = undefined;
    this._mult = 1;
    this._bossHp = -1;
    // the title's missions fold to their header on short screens: the header opens them
    for (const h of document.querySelectorAll('.missions .mi-head')) {
      h.addEventListener('click', (e) => {
        e.stopPropagation();
        h.setAttribute('aria-expanded', String(h.parentElement.classList.toggle('open')));
      });
    }
    this.updateOnline();
    window.addEventListener('online', () => this.updateOnline());
    window.addEventListener('offline', () => this.updateOnline());
  }

  updateOnline() {
    if (!this.el.online) return;
    this.el.online.textContent = navigator.onLine
      ? 'Psst — you are actually online. The dragon does not care.'
      : 'You are offline. Perfect conditions for a dragon.';
  }

  loading(p, text) {
    this.el.loadBar.style.width = `${Math.round(p * 100)}%`;
    if (text) this.el.loadText.textContent = text;
  }

  hideLoading() {
    this.el.loading.classList.add('hidden');
  }

  setHi(hi) {
    this.el.hi.textContent = `HI ${pad(hi)}`;
  }

  setScore(score, dt) {
    const s = Math.floor(score);
    if (this._blink > 0) {
      this._blink -= dt;
      const on = Math.floor(this._blink * 8) % 2 === 0;
      this.el.score.style.visibility = on ? 'visible' : 'hidden';
      if (this._blink <= 0) this.el.score.style.visibility = 'visible';
    }
    if (s === this._lastScore) return;
    this._lastScore = s;
    this.el.score.textContent = pad(s);
  }

  milestone() {
    this._blink = 0.9;
  }

  // per-frame setters only touch the DOM when the value changes (no style invalidation otherwise)
  setCharge(c, ready) {
    const k = c.toFixed(3);
    if (k !== this._chargeK) { this._chargeK = k; this.el.chargeFill.style.transform = `scaleX(${k})`; }
    if (ready !== this._chargeReady) {
      this._chargeReady = ready;
      this.el.charge.classList.toggle('ready', ready);
      this.fireButton.classList.toggle('ready', ready);
    }
  }

  chargeDenied() {
    this._restartAnim(this.el.charge, 'deny');
  }

  _restartAnim(node, cls) {
    node.classList.remove(cls);
    void node.offsetWidth; // restart the animation
    node.classList.add(cls);
  }

  // ------------------------------------------------------------------ the Wild Run
  /** Hearts left and powers taken, under the score. w: the WildRun, or null (a classic run shows neither). lost: a heart just broke. */
  setWild(w, lost = false) {
    this.el.wild.classList.toggle('hidden', !w);
    if (!w) return;
    if (!this._hearts) {
      this._hearts = Array.from({ length: WILD.hearts }, () => icon(HEART_ICON, null, 'heart'));
      this.el.hearts.replaceChildren(...this._hearts);
    }
    this._hearts.forEach((h, i) => {
      h.classList.toggle('gone', i >= w.hearts);
      if (lost && i === w.hearts) this._restartAnim(h, 'break');
      else h.classList.remove('break');
      if (w === this._wildOf && i < w.hearts && i >= this._heartsShown) this._restartAnim(h, 'gain');
    });
    this._wildOf = w;
    this._heartsShown = w.hearts;
    this.el.hearts.setAttribute('aria-label', `${w.hearts} of ${WILD.hearts} hearts`);
    const key = w.powers.join();
    if (key !== this._powersKey) { this._powersKey = key; this.el.powers.replaceChildren(...w.powers.map(powerIcon)); }
    this.el.rage.classList.toggle('off', w.has('glass')); // Glass Cannon: there is no Rage to fill
  }

  /**
   * The Wild Run's three cards. Each shows its way on (a picture of the world, its stars and what its points are worth)
   * and what it gives: a power, or points when none is left. onPick(i): a card was clicked or tapped.
   */
  showChoice(w, cards, touch, onPick) {
    const first = !cards[0].world;
    $('choice-title').textContent = first ? 'Choose a power' : 'Where next?';
    $('choice-sub').textContent = first ? 'It stays with you for the whole run.' : 'Every way leads to a boss. Harder worlds pay more points.';
    this.pickCards = cards.map((c, i) => {
      const b = el('button', 'wcard');
      b.type = 'button';
      if (c.world) {
        const lv = LEVELS[c.world - 1];
        const pic = el('span', `landscape ${lv.biome}`);
        const where = el('span', 'pk-where');
        const pay = worldPoints(c.world);
        where.append(el('b', '', nice(lv.name)), el('span', 'pk-pay', pay > 1 ? `×${pay} points` : 'Normal points'));
        const st = el('span', 'st', '★'.repeat(lv.stars));
        st.append(el('i', '', '★'.repeat(3 - lv.stars)));
        where.append(st);
        b.append(pic, where);
      }
      const p = POWER[c.power];
      const gift = el('span', 'pk-gift');
      const text = el('span', 'pk-text');
      if (p) {
        gift.append(icon(p.icon, p.tint, 'pk-icon'));
        text.append(el('b', '', p.name), el('small', '', (touch && p.touch) || p.key));
      } else {
        gift.append(icon(GEM_ICON, 0xffd166, 'pk-icon'));
        text.append(el('b', '', `${num(c.bonus)} POINTS`), el('small', '', 'Times your combo and the world. You have every power that is open.'));
      }
      gift.append(text);
      b.append(gift, el('kbd', '', String(i + 1)));
      b.addEventListener('click', (e) => { e.stopPropagation(); onPick(i); });
      return b;
    });
    $('choice-cards').replaceChildren(...this.pickCards);
    this.el.score.style.visibility = 'visible'; // (it may be blinking for a milestone, and the world stops now)
    this.el.choice.classList.toggle('worlds', !first);
    this.el.choice.classList.remove('hidden');
    this.selectChoice(0);
  }

  selectChoice(i) {
    this.pickCards.forEach((b, k) => b.classList.toggle('sel', k === i));
    this.pickCards[i].focus({ preventScroll: true });
  }

  hideChoice() {
    if (this.el.choice.classList.contains('hidden')) return;
    this.el.choice.classList.add('hidden');
    document.activeElement?.blur?.();
  }

  /**
   * While the game's shaders compile: a pop-up and a banner of every kind, the warnings, the meters' glows and
   * the cards run once under a loading screen that is 99% opaque (what a fully opaque one covers, Chrome skips).
   * Their glows need shaders, which would otherwise be compiled mid-run: the first pop-up held a frame up for
   * 50 ms, the first full breath 70 ms.
   */
  async warm() {
    const E = this.el, wait = () => new Promise((r) => setTimeout(r, 600)); // (a tab in the background draws no frames)
    E.loading.classList.add('thin');
    ['', 'pick', 'close', 'kill', 'big', 'hurt'].forEach((k, i) => this.popup('SMASH +125', 200, 120 + i * 30, k));
    this.setWarnings(['low', 'mid', 'smash'].map((kind, i) => ({ x: 400 + i * 60, y: 200, kind })));
    const banners = ['', 'warn', 'rage', 'clear', 'piece'].map((k) => {
      const b = el('div', `banner show ${k}`);
      b.append(el('small', '', 'STAGE 1'), el('b', '', 'BOSS 25'));
      return b;
    });
    E.hud.append(...banners);
    const lit = [[$('charge'), 'ready'], [$('rage'), 'active'], [E.combo, 'on']].filter(([e, c]) => !e.classList.contains(c));
    for (const [e, c] of lit) e.classList.add(c);
    const bars = [E.chargeFill, E.rageFill, E.chainFill], widths = bars.map((e) => e.style.transform); // (an empty bar has never been drawn)
    for (const e of bars) e.style.transform = 'scaleX(0.04)';
    await wait();
    bars.forEach((e, i) => { e.style.transform = widths[i]; });
    for (const b of banners) b.remove();
    for (const [e, c] of lit) e.classList.remove(c);
    for (const p of this._popups) p.getAnimations().forEach((x) => x.cancel());
    this.setWarnings([]);
    const [a, b, c] = Object.keys(POWER);
    this.showChoice(null, [{ power: a, world: 2 }, { power: b, world: 5 }, { power: c, world: 7 }], false, () => {});
    await wait();
    this.hideChoice();
    E.loading.classList.remove('thin');
  }

  /** Whether the classic levels are on screen (their number keys work only then). */
  classicOpen(state) {
    return state === 'title' ? $('classic').open : state === 'over' && $('over-details').open;
  }

  // ------------------------------------------------------------------ combo / rage / boss
  setCombo(mult, progress) {
    const k = progress.toFixed(3), on = mult > 1 || progress > 0;
    if (k !== this._chainK) { this._chainK = k; this.el.chainFill.style.transform = `scaleX(${k})`; }
    if (on !== this._comboOn) { this._comboOn = on; this.el.combo.classList.toggle('on', on); }
    if (mult !== this._mult) {
      this.el.mult.textContent = `×${mult}`;
      if (mult > this._mult) this._restartAnim(this.el.combo, 'up');
      this._mult = mult;
    }
  }

  comboBroken() {
    this.el.combo.classList.remove('up');
    this._restartAnim(this.el.combo, 'broken');
  }

  setRage(v, active, ending, ready = false) {
    if (ready !== this._rageReady) {
      this._rageReady = ready;
      this.el.rage.classList.toggle('ready', ready);
      this.el.hud.classList.toggle('rage-ready', ready);
      const sub = document.getElementById('rage-sub');
      if (sub) sub.textContent = ready ? (matchMedia('(pointer: coarse)').matches ? 'READY · TAP' : 'READY · PRESS R') : 'FROM CRYSTALS';
    }
    const k = v.toFixed(3);
    if (k !== this._rageK) { this._rageK = k; this.el.rageFill.style.transform = `scaleX(${k})`; }
    if (active !== this._rageA) { this._rageA = active; this.el.rage.classList.toggle('active', active); }
    if (ending !== this._rageE) { this._rageE = ending; this.el.rage.classList.toggle('ending', ending); }
  }

  setBoss(name, hp, max) {
    const bar = this.el.bossBar;
    // called every frame: only touch the page when something changed
    if (hp < 0) {
      if (this._bossShown !== false) { bar.classList.add('hidden'); this._bossShown = false; }
      this._bossHp = -1;
      return;
    }
    if (this._bossShown !== true) { bar.classList.remove('hidden'); this._bossShown = true; }
    if (this.el.bossHp.children.length !== max) {
      this.el.bossHp.replaceChildren(...Array.from({ length: max }, () => el('i')));
      this._bossHp = -1;
    }
    if (name !== this._bossName) { this._bossName = name; this.el.bossName.textContent = name; }
    if (hp !== this._bossHp) {
      [...this.el.bossHp.children].forEach((c, i) => c.classList.toggle('gone', i >= hp));
      this._bossHp = hp;
    }
  }

  /** Whether a banner is still on screen (they last 2.4 s). */
  bannerBusy() {
    return performance.now() - (this.bannerAt || -1e9) < 2500;
  }

  banner(sub, title, kind = '') {
    this.bannerAt = performance.now();
    const b = this.el.banner;
    this.el.bannerSub.textContent = sub;
    this.el.bannerTitle.textContent = title;
    b.className = `banner ${kind}`;
    void b.offsetWidth;
    b.classList.add('show');
  }

  /** Floating text at a screen position (px). */
  popup(text, x, y, kind = '') {
    const p = this._popups[this._popIdx++ % this._popups.length];
    p.textContent = text;
    p.className = `popup ${kind}`;
    p.getAnimations().forEach((a) => a.cancel());
    p.animate(
      [
        { opacity: 0, transform: `translate(${x}px, ${y}px) translate(-50%, 0) scale(0.7)` },
        { opacity: 1, transform: `translate(${x}px, ${y - 14}px) translate(-50%, 0) scale(1.1)`, offset: 0.15 },
        { opacity: 1, transform: `translate(${x}px, ${y - 40}px) translate(-50%, 0) scale(1)`, offset: 0.7 },
        { opacity: 0, transform: `translate(${x}px, ${y - 60}px) translate(-50%, 0) scale(1)` },
      ],
      { duration: 950, easing: 'ease-out', fill: 'forwards' },
    );
  }

  /** Incoming-fire markers: list of { x, y, kind: 'low' | 'mid' } in px. */
  setWarnings(list) {
    if (!list.length && !this._warnShown) return;
    this._warnShown = list.length;
    this._warns.forEach((w, i) => {
      const it = list[i];
      if (w.hidden !== !it) w.hidden = !it;
      if (!it) return;
      w.style.transform = `translate(${it.x | 0}px, ${it.y | 0}px)`;
      if (w.dataset.kind !== it.kind) {
        w.className = `warn ${it.kind}`;
        w.dataset.kind = it.kind;
      }
    });
  }

  // ------------------------------------------------------------------ menus
  /** Menus (title, game over): the in-run scoreboard, meters, touch buttons and pause button hide. */
  setMenu(on) {
    this.el.hud.classList.toggle('menu', on);
    if (!on) this.el.title.querySelector('.card').scrollTop = 0;
  }

  show(name, on) {
    const node = this.el[name];
    if (node) node.classList.toggle('hidden', !on);
  }

  /**
   * extra: { rows: [[label, points]], why: { text, k } | null (the best reason to go again; k: how close, 0..1),
   *   wild: the WildRun just ended | null, trophies: [names], xp, missions, canSwap, instant }.
   * The score counts up (instant with reduced motion), the breakdown rows come in one by one.
   */
  gameOver(score, best, isBest, stats, extra = {}) {
    $('over-details').open = false;
    clearTimeout(this._toastTimer);
    this._toastNext = null;
    this._toastPrio = 0;
    this.el.toast.classList.remove('show');
    const fs = this.el.finalScore;
    this.el.finalBest.textContent = pad(best);
    this.el.newBest.classList.toggle('hidden', !isBest);
    this.el.overStats.textContent = stats;
    cancelAnimationFrame(this._countRaf);
    if (extra.instant || score <= 0) fs.textContent = pad(score);
    else {
      const t0 = performance.now(), dur = Math.min(1100, 400 + score / 40);
      const tick = (now) => {
        const k = Math.min(1, (now - t0) / dur);
        fs.textContent = pad(Math.round(score * (1 - Math.pow(1 - k, 3))));
        if (k < 1) this._countRaf = requestAnimationFrame(tick);
      };
      fs.textContent = pad(0);
      this._countRaf = requestAnimationFrame(tick);
    }
    const br = document.getElementById('over-break');
    br.replaceChildren(...(extra.rows || []).filter((r) => r[1] > 0).map(([label, pts], i) => {
      const d = el('div');
      d.style.animationDelay = `${0.15 + i * 0.09}s`;
      d.append(el('span', '', label), el('b', '', Math.round(pts).toLocaleString('en-US')));
      return d;
    }));
    $('btn-challenge').hidden = !extra.canChallenge;
    $('share-text').classList.add('hidden');
    const nx = document.getElementById('over-next');
    nx.classList.toggle('hidden', !extra.why);
    nx.replaceChildren();
    if (extra.why) {
      const bar = el('div', 'bar');
      const fill = el('i');
      fill.style.width = '0%';
      bar.append(fill);
      nx.append(el('b', '', extra.why.text), bar);
      requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${Math.round(100 * extra.why.k)}%`; }));
    }
    this._overRoute(extra.wild, extra.trophies || []);
    this._overXP(extra.xp, extra.missions || [], extra.canSwap);
    this.show('over', true);
    $('gameover').scrollTop = 0;
  }

  /** Game over, after a Wild Run: the worlds it reached, in order, and the powers it took; then any trophies. */
  _overRoute(w, trophies) {
    const box = $('over-route');
    box.classList.toggle('hidden', !w && !trophies.length);
    const rows = [];
    if (w) {
      const way = el('div', 'or-way');
      way.setAttribute('aria-label', `Worlds reached: ${w.worlds.length}`);
      way.append(...w.worlds.map((id) => {
        const lv = LEVELS[id - 1], s = el('span', 'or-w');
        s.append(el('span', `landscape ${lv.biome}`), el('small', '', lv.short));
        return s;
      }));
      rows.push(way);
      if (w.powers.length) {
        const pw = el('div', 'or-pow');
        pw.append(...w.powers.map(powerIcon));
        rows.push(pw);
      }
    }
    for (const t of trophies) rows.push(el('div', 'tro-new', `Trophy earned: ${t}`));
    box.replaceChildren(...rows);
  }

  /** Game over: the Kaiju XP the run earned (the bar fills), missions it finished, looks it unlocked, the next missions. */
  _overXP(xp, missions, canSwap) {
    const box = $('over-xp');
    box.classList.toggle('hidden', !xp);
    if (!xp) return;
    const a = kaijuLevel(xp.from), b = kaijuLevel(xp.to);
    const head = el('div', 'ox-head');
    const bar = el('div', 'bar');
    const fill = el('i');
    bar.append(fill);
    head.append(el('b', '', `KAIJU LV ${b.level}`), bar, el('span', 'ox-gain', `+${num(xp.to - xp.from)} XP`));
    if (b.level > a.level) head.append(el('span', 'ox-up', 'LEVEL UP'));
    const rows = [head];
    if (xp.crystals) rows.push(el('div', 'ox-look', `Level ${b.level}: ${xp.crystals} crystals to spend`));
    for (const p of xp.powers || []) {
      const d = el('div', 'ox-look ox-pow');
      d.append(powerIcon(p.id), `New power on the cards: ${p.name}`);
      rows.push(d);
    }
    for (const p of xp.paid) rows.push(el('div', 'ox-done', `Mission complete · ${p.text} · +${p.xp} XP`));
    for (const l of xp.looks) rows.push(el('div', 'ox-look', `New look unlocked: ${l.name} for the ${l.monster}`));
    const ol = el('ol', 'mi-list');
    ol.id = 'over-mi';
    ol.append(...this._missionRows(missions, canSwap));
    rows.push(ol);
    box.replaceChildren(...rows);
    // the bar fills from where it was (from empty after a level up)
    fill.style.width = `${b.level > a.level ? 0 : (100 * a.into) / a.need}%`;
    requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${(100 * b.into) / b.need}%`; }));
  }

  /** The game-over mission list again (after a swap). */
  renderOverMissions(missions, canSwap) {
    $('over-mi')?.replaceChildren(...this._missionRows(missions, canSwap));
  }

  /**
   * The title's missions: Kaiju Level and its XP bar, then the three missions. lvl: Progress.kaijuLevel(). Two copies
   * (in the card, and beside it on wide screens); CSS shows one.
   */
  renderMissions(missions, lvl, canSwap) {
    for (const box of document.querySelectorAll('#title-screen .missions')) {
      box.querySelector('.mi-level').textContent = lvl.level;
      box.querySelector('.mi-bar i').style.width = `${(100 * lvl.into) / lvl.need}%`;
      box.querySelector('.mi-xp').textContent = `${num(lvl.into)} / ${num(lvl.need)} XP`;
      box.querySelector('.mi-list').replaceChildren(...this._missionRows(missions, canSwap));
    }
  }

  /** Mission rows: done, new, the count so far (for counts that carry over, or this run's), XP, and a swap button. */
  _missionRows(missions, canSwap) {
    return missions.map((m, i) => {
      const li = el('li', m.done ? 'done' : m.isNew ? 'new' : '');
      li.append(el('span', 'mi-t', m.text));
      if (!m.done && !m.max && m.need > 1 && (m.life || m.n > 0)) li.append(el('span', 'mi-n', `${num(m.n)}/${num(m.need)}`));
      li.append(el('span', 'mi-x', `+${m.xp}`));
      if (!m.done) {
        const b = el('button', 'mi-swap', '↻');
        b.type = 'button';
        b.disabled = !canSwap;
        b.title = canSwap ? 'Swap for another mission (one swap a day)' : 'One swap a day: another tomorrow';
        b.setAttribute('aria-label', `Swap mission: ${m.text}`);
        b.addEventListener('click', (e) => { e.stopPropagation(); this.onSwap?.(i); b.blur(); });
        li.append(b);
      }
      return li;
    });
  }

  setView(mode) {
    this.el.view.dataset.mode = mode;
  }

  setMuted(m) {
    $('pause-sound').textContent = m ? 'Sound off' : 'Sound on';
    this.el.sound.classList.toggle('muted', m);
  }

  /** Wires the shop's buy buttons (title card and game-over screen) to onBuy. */
  bindShop() {
    for (const id of ['skin-buy', 'skin-buy-over']) $(id).addEventListener('click', (e) => { e.stopPropagation(); this.onBuy?.(); });
  }

  setQuality(label) {
    this.el.quality.textContent = label;
  }

  setPaused(p) {
    this.el.pauseBtn.classList.toggle('paused', p);
    this.el.hud.classList.toggle('paused-ui', p); // the stage banner hides behind the pause menu
    this.show('pause', p);
  }

  /** prio 1 (a mission complete) is not cut short: a plain toast arriving meanwhile is shown after it (the latest one). */
  toast(text, ms = 1600, prio = 0) {
    const now = performance.now();
    if (prio < (this._toastPrio || 0) && now < this._toastEnd) {
      this._toastNext = [text, ms];
      return;
    }
    const t = this.el.toast;
    t.textContent = text;
    t.classList.add('show');
    this._toastPrio = prio;
    this._toastEnd = now + ms;
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      t.classList.remove('show');
      this._toastPrio = 0;
      const next = this._toastNext;
      this._toastNext = null;
      if (next) this._toastTimer = setTimeout(() => this.toast(next[0], next[1]), 200);
    }, ms);
  }

  // ------------------------------------------------------------------ leaderboard
  /** The colleague to beat next; null hides the chip. top = you're ahead of everyone. goal: a challenge's score, shown instead. */
  setRival(board, row, top, goal = 0) {
    const r = this.el.rival;
    const id = goal ? '#goal' : top ? '#top' : row?.id ?? null;
    if (id === this._rivalId) return;
    this._rivalId = id;
    r.classList.toggle('hidden', !id);
    if (!id) return;
    r.classList.toggle('goal', !!goal);
    r.classList.toggle('top', !!top && !goal);
    if (goal) {
      r.querySelector('.lbl').textContent = 'CHALLENGE';
      r.querySelector('.nm').textContent = 'Score to beat';
      r.querySelector('.pts').textContent = pad(goal);
      return;
    }
    r.querySelector('.lbl').textContent = top ? 'YOU LEAD THE COMPANY' : 'NEXT TO BEAT';
    r.querySelector('.nm').textContent = top ? board.name(board.me) : board.name(row.id);
    r.querySelector('img').src = board.avatar(top ? board.me : row.id) || BLANK;
    r.querySelector('.pts').textContent = top ? '' : pad(row.best);
  }

  /** The title's line about a challenge link that was opened (0: none). */
  setChallenge(score) {
    $('challenge').hidden = !score;
    if (score) $('challenge').textContent = `You've been challenged. Beat ${num(score)} in a Wild Run!`;
  }

  /** The owner's button that copies last week's results. */
  setResults(on) {
    $('btn-results').hidden = !on;
  }

  /** Puts text on the clipboard and says so on the button; where that isn't allowed, shows it ready to copy by hand. */
  async copy(id, text) {
    const b = $(id), field = $('share-text');
    field.classList.add('hidden');
    let ok = true;
    try { await navigator.clipboard.writeText(text); } catch { ok = false; }
    b.dataset.label ||= b.textContent;
    b.textContent = ok ? 'Copied. Paste it in a chat' : 'Copy the text below';
    clearTimeout(this._copyTimer);
    this._copyTimer = setTimeout(() => { b.textContent = b.dataset.label; }, 3500);
    if (ok) return;
    b.after(field);
    field.value = text;
    field.classList.remove('hidden');
    field.focus();
    field.select();
  }

  resetRival() {
    this._rivalId = undefined;
    this.el.rival.classList.add('hidden');
  }

  showBoard(on) {
    this.show('board', on);
  }

  isBoardOpen() {
    return !this.el.board.classList.contains('hidden');
  }

  // ------------------------------------------------------------------ levels
  /** Builds the level picker once; onPick(index) fires when one is chosen. */
  buildLevels(levels, onPick) {
    this.levelButtons = levels.map((lv, i) => {
      const b = el('button', 'lvl');
      b.type = 'button';
      const st = el('span', 'st');
      st.append('★'.repeat(lv.stars), Object.assign(el('i'), { textContent: '★'.repeat(3 - lv.stars) }));
      b.title = lv.blurb;
      const landscape = el('span', 'landscape ' + lv.biome);
      landscape.setAttribute('aria-hidden', 'true');
      b.append(landscape, el('span', 'n', `LEVEL ${lv.id}`), el('span', 'nm', nice(lv.name)), st, el('span', 'best', ''));
      b.addEventListener('click', (e) => { e.stopPropagation(); onPick(i); b.blur(); });
      return b;
    });
    $('levels').replaceChildren(...this.levelButtons);
    // the same choice on the game-over screen: pick one and the next run starts there
    this.overLevelButtons = levels.map((lv, i) => {
      const b = el('button');
      b.type = 'button';
      b.title = `Run ${lv.name.toLowerCase()} (${lv.id})`;
      b.append(Object.assign(el('kbd'), { textContent: String(lv.id) }), lv.short, el('span', 'st', '★'.repeat(lv.stars)));
      b.addEventListener('click', (e) => { e.stopPropagation(); onPick(i); b.blur(); });
      return b;
    });
    $('over-levels').replaceChildren(...this.overLevelButtons);
    // the boards: the Wild Run's two first, then the classic ones
    const tabs = [['wk', 'This week'], ['wild', 'All time'], ['daily', 'Daily'], ...levels.map((lv) => [lv.field, lv.short]), ['tour', 'Tour'], ['rush', 'Rush']];
    this.tabButtons = tabs.map(([field, label]) => {
      const b = el('button', '', label);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.addEventListener('click', (e) => { e.stopPropagation(); this.boardField = field; this.onBoardTab?.(); });
      return b;
    });
    this.tabFields = tabs.map((t) => t[0]);
    $('board-tabs').replaceChildren(...this.tabButtons);
    this.levels = levels;
  }

  // ------------------------------------------------------------------ monsters
  // Shared by the roster and unlocks. See tools/portraits.mjs for the atlas order.
  portrait(node, id) {
    const i = ['kaiju', 'ghidorah', 'mothra', 'stormwing', 'rex', 'ramhead', 'dunegolem', 'geode'].indexOf(id);
    node.style.backgroundPosition = (i % 4) * 100 / 3 + '% ' + (i >= 4 ? 100 : 0) + '%';
  }

  /** The unlock reveal: a monster's card, name, note and ability; onPlay / onLater for its buttons. */
  showReveal(m, traitLine, onPlay, onLater) {
    this.portrait($('reveal-art'), m.id);
    $('reveal-name').textContent = m.name;
    $('reveal-note').textContent = m.note || '';
    $('reveal-trait').textContent = traitLine || '';
    $('btn-reveal-play').onclick = (e) => { e.stopPropagation(); onPlay(); };
    $('btn-reveal-later').onclick = (e) => { e.stopPropagation(); onLater(); };
    $('reveal').classList.remove('hidden');
    $('btn-reveal-play').focus();
  }

  hideReveal() {
    $('reveal').classList.add('hidden');
  }

  isRevealOpen() {
    return !$('reveal').classList.contains('hidden');
  }

  /** Bootcamp's big prompt above the track ('' hides it). */
  coach(text, sub = '') {
    const c = $('coach');
    c.classList.toggle('hidden', !text);
    if (!text) return;
    $('coach-text').textContent = text;
    $('coach-sub').textContent = sub;
  }

  /** onPick selects an unlocked monster. The owner can preview locked ones. */
  buildMonsters(monsters, onPick, onPreview) {
    const lock = '<svg viewBox="0 0 24 24"><path d="M7 10V8a5 5 0 0 1 10 0v2h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h1zm2 0h6V8a3 3 0 0 0-6 0v2z"/></svg>';
    this.monsterCards = monsters.map((m) => {
      const card = el('div', 'mon-card');
      const pic = el('div', 'mon-art');
      this.portrait(pic, m.id);
      pic.innerHTML = lock; // shown only while locked (see renderMonsters)
      const body = el('div', 'mon-body');
      const info = el('details');
      info.append(el('summary', '', m.attackName || 'Breath'), el('p', '', m.note));
      body.append(el('b', '', m.name), info);
      const goal = el('div', 'mon-goal');
      if (m.goal) {
        const bar = el('div', 'bar');
        bar.append(el('i'));
        goal.append(el('span', '', m.goal.text), el('span', 'cnt', ''), bar);
      }
      // mastery: XP earned as this monster, and the next look it unlocks
      const mast = el('div', 'mon-mastery');
      mast.append(el('span'), el('div', 'bar'));
      mast.lastChild.append(el('i'));
      const actions = el('div', 'mon-actions');
      const pick = el('button', '', 'Select');
      pick.type = 'button';
      pick.addEventListener('click', (e) => { e.stopPropagation(); onPick(m.id); });
      const preview = el('button', 'ghost', 'Preview (owner)');
      preview.type = 'button';
      preview.title = 'As the owner you can try a locked monster. Colleagues have to earn it.';
      preview.addEventListener('click', (e) => { e.stopPropagation(); onPreview(m.id); });
      actions.append(pick, preview);
      body.append(goal, mast, actions);
      card.append(pic, body);
      return { m, card, pic, goal, mast, pick, preview };
    });
    $('mon-grid').replaceChildren(...this.monsterCards.map((c) => c.card));
  }

  /** The Trophies list, at the end of the monsters panel. */
  buildTrophies(list) {
    const wrap = el('div', 'tro-wrap');
    const head = el('h3', 'tro-h', 'Trophies ');
    this.troCount = el('span', 'cnt', '');
    head.append(this.troCount);
    const grid = el('div', 'tro-grid');
    this.trophyCards = list.map((a) => {
      const c = el('div', 'tro');
      const bar = el('div', 'bar');
      bar.append(el('i'));
      c.append(el('b', '', a.name), el('span', '', a.desc), bar);
      grid.append(c);
      return { a, c, bar };
    });
    wrap.append(head, grid);
    $('mon-grid').append(wrap);
  }

  /** Marks earned trophies; lifetime ones show their progress. prog(a): { value, need } or null. */
  renderTrophies(progress, prog) {
    if (!this.trophyCards) return;
    let n = 0;
    for (const t of this.trophyCards) {
      const got = progress.unlocked.has(`a:${t.a.id}`);
      if (got) n++;
      t.c.classList.toggle('got', got);
      const p = !got && prog(t.a);
      t.bar.hidden = !p;
      if (p) t.bar.firstChild.style.width = `${(100 * p.value) / p.need}%`;
    }
    this.troCount.textContent = `${n} / ${this.trophyCards.length}`;
  }

  /** Refreshes every card's lock state, goal progress and buttons. */
  renderMonsters(progress, currentId, isOwner) {
    for (const c of this.monsterCards) {
      const unlocked = progress.isUnlocked(c.m);
      c.card.classList.toggle('locked', !unlocked);
      c.card.classList.toggle('selected', c.m.id === currentId);
      c.pic.querySelector('svg').style.display = unlocked ? 'none' : '';
      if (c.m.goal) {
        const p = progress.progressOf(c.m);
        c.goal.querySelector('.cnt').textContent = unlocked ? 'UNLOCKED' : `${p.value} / ${p.need}`;
        c.goal.querySelector('.bar i').style.width = `${(unlocked ? 1 : p.value / p.need) * 100}%`;
      }
      const looks = c.m.skins.filter((k) => k.earn);
      const next = looks.find((k) => !progress.owns(k));
      c.mast.hidden = !unlocked || !looks.length;
      if (!c.mast.hidden) {
        const xp = progress.stats[`m_${c.m.id}`] || 0;
        const have = next ? progress.stats[next.earn.stat] || 0 : 1;
        c.mast.firstChild.replaceChildren(el('b', '', `Mastery ${num(xp)} XP`), next ? ` · next look, ${next.name}: ${next.earn.text}` : ' · every look earned');
        c.mast.lastChild.firstChild.style.width = `${next ? Math.min(100, (100 * have) / next.earn.need) : 100}%`;
      }
      c.pick.hidden = !unlocked;
      c.pick.disabled = c.m.id === currentId;
      c.pick.textContent = c.m.id === currentId ? 'Selected' : 'Select';
      c.preview.hidden = unlocked || !isOwner;
    }
  }

  showMonsters(on) {
    this.show('monsters', on);
  }

  isMonstersOpen() {
    return !$('monsters').classList.contains('hidden');
  }

  /** Shows the current monster's name, and its skin swatches if it has skins. */
  setMonster(m, preview) {
    for (const id of ['monster-name', 'monster-name-over']) $(id).textContent = m.name + (preview ? ' (preview)' : '');
    $('outfit-name').textContent = m.name;
    $('charge').querySelector('.label').firstChild.textContent = `${m.attackName || 'BREATH'} `;
    for (const id of ['skins', 'over-skins']) $(id).hidden = !m.skins;
    if (!m.skins) $('skin-info').textContent = m.note;
  }

  /** Builds the skin swatches (title card and game-over screen); onPick(index) fires on a click. */
  buildSkins(skins, onPick) {
    const hex = (h) => `#${h.toString(16).padStart(6, '0')}`;
    const hide = (k) => {
      if (k.swatch != null) return hex(k.swatch);
      if (k.flat != null) return hex(k.flat);
      const c = [0x38 / 255, 0x40 / 255, 0x38 / 255].map((v, i) => Math.min(255, Math.round(255 * v * k.skin[i] * 1.6)));
      return `rgb(${c.join(',')})`;
    };
    const glow = (k) => hex(k.glow);
    const breath = (k) => {
      const [r, g, b] = k.beam[0], m = Math.max(r, g, b);
      return `rgb(${[r, g, b].map((v) => Math.round((255 * v) / m)).join(',')})`;
    };
    const make = (k, i) => {
      const b = el('button', 'skin-sw');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.title = `${k.name}: ${k.note}`;
      b.setAttribute('aria-label', k.name);
      // hide, plate glow and breath, corner to corner
      b.style.background = `linear-gradient(135deg, ${hide(k)} 0 46%, ${glow(k)} 46% 72%, ${breath(k)} 72% 100%)`;
      b.addEventListener('click', (e) => { e.stopPropagation(); onPick(i); b.blur(); });
      if (k.price) b.dataset.price = k.price;
      return b;
    };
    this.skins = skins;
    this.skinIndexShown = null; // a new list: the old index means nothing here
    this.skinButtons = [...skins.map(make), ...skins.map(make)];
    $('skins').replaceChildren(...this.skinButtons.slice(0, skins.length));
    $('over-skins').replaceChildren(...this.skinButtons.slice(skins.length));
  }

  setSkin(index) {
    const n = this.skins.length;
    this.skinButtons.forEach((b, i) => b.setAttribute('aria-checked', String(i % n === index)));
    const k = this.skins[index];
    this.skinIndexShown = index;
    const pct = Math.round(k.hitX * 100);
    const owned = !this.shopOwns || this.shopOwns(k);
    let info = `${k.name} · ${k.note} · trying it on`;
    if (owned) info = `${k.name} · ${k.note} · hitbox ${pct}% wide · score ×${(k.score ?? k.hitX).toFixed(2)}`;
    else if (k.earn) {
      const have = this.shopHave ? this.shopHave(k) : 0;
      info = `${k.name} · ${k.note} · ${k.earn.text} (${k.earn.stat === 'xp' ? `you are level ${kaijuLevel(have).level}` : `${num(have)} / ${num(k.earn.need)}`})`;
    }
    $('skin-info').textContent = info;
    // a shop skin not bought yet: the buy button, on the title card and the game-over screen (earned looks aren't sold)
    for (const id of ['skin-buy', 'skin-buy-over']) {
      const b = $(id);
      b.hidden = owned || !!k.earn;
      if (b.hidden) continue;
      const short = this.shopBalance < k.price;
      b.classList.toggle('short', short);
      b.innerHTML = short ? `<span class="gem"></span>${k.price} · need ${k.price - this.shopBalance} more` : `Buy for <span class="gem"></span>${k.price}`;
    }
  }

  /**
   * owns(skin) says whether a skin is bought or earned; balance: crystals to spend; have(skin): how far a player is
   * toward an earned look (the value of its earn.stat). Marks locked swatches: a gem for the shop, a star for earned.
   */
  setShop(owns, balance, have) {
    this.shopOwns = owns;
    this.shopBalance = balance;
    this.shopHave = have;
    for (const id of ['wallet', 'wallet-over']) $(id).querySelector('b').textContent = balance.toLocaleString('en-US');
    const n = this.skins.length;
    this.skinButtons.forEach((b, i) => {
      const k = this.skins[i % n];
      const locked = !owns(k);
      b.classList.toggle('locked', locked);
      b.classList.toggle('earn', !!k.earn);
      b.title = !locked ? `${k.name}: ${k.note}` : k.earn ? `${k.name}: ${k.note} · ${k.earn.text}` : `${k.name}: ${k.note} · ${k.price} crystals`;
    });
    if (this.skinIndexShown != null) this.setSkin(this.skinIndexShown);
  }

  setMusicOn(on) {
    $('pause-music').textContent = on ? 'Music on' : 'Music off';
    $('btn-music').classList.toggle('muted', !on);
  }

  /** Each level's personal best on its card, and the Wild Run's under Play. index: the classic level just played, or -1. */
  setLevel(index, bests, wildBest) {
    this.levelButtons.forEach((b, i) => { b.querySelector('.best').textContent = bests[i] ? `HI ${pad(bests[i])}` : 'NEW'; });
    this.overLevelButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
    $('selected-best').textContent = wildBest ? 'Best ' + pad(wildBest) : '';
  }

  /**
   * The week: the Colossus everyone wears down, your card of days, and what happened since your last visit.
   * c: the Colossus (null: no shared data here); next: its next reward; card: 7 stamps, Monday first; day: the next
   * reward for days played; run: what the run just ended did ({ dealt, lines }), for the results.
   */
  setWeek({ c, next, card, today, day, news, run }) {
    const pct = c ? Math.floor(100 * c.share) : 0;
    const name = c ? nice(c.name) : '';
    const bar = () => {
      const b = el('div', 'wk-bar');
      b.setAttribute('role', 'img');
      b.setAttribute('aria-label', `${pct}% of its health is gone`);
      const fill = el('i');
      fill.style.width = `${pct}%`;
      b.append(fill, ...[25, 50, 75].map((x) => { const t = el('u'); t.style.left = `${x}%`; return t; }));
      return b;
    };
    const head = () => {
      const h = el('div', 'wk-head');
      h.append(el('b', '', name), el('span', '', c.share >= 1 ? 'DEFEATED' : `${pct}% down`));
      return h;
    };
    $('week-news').textContent = news;
    $('week-news').hidden = !news;
    const box = $('week-boss');
    box.hidden = !c;
    if (c) {
      box.replaceChildren(head(), bar(), el('small', '', next
        ? `Everyone's hits count. At ${100 * next.need}%: +${next.pay} crystals for all who took part.`
        : 'It fell! A new one comes on Monday.'));
    }
    $('week-days').replaceChildren(...[...'MTWTFSS'].map((d, i) => {
      const li = el('li', `${card[i] ? 'on' : ''}${i === today ? ' now' : ''}`, d);
      return li;
    }));
    const n = card.filter(Boolean).length;
    $('week-days').setAttribute('aria-label', `Days played this week: ${n}`);
    $('week-next').textContent = day ? `Play ${day.need === 1 ? 'today' : `on ${day.need} days`}: +${day.pay} crystals` : 'Card full. A new one on Monday.';
    const o = $('over-week');
    const show = !!run && (!!c || run.lines.length > 0);
    o.classList.toggle('hidden', !show);
    if (show) {
      o.replaceChildren(...(c ? [head(), bar(), el('small', '', run.dealt ? `This run took ${num(run.dealt)} off its health.` : 'Smash, burn and hit bosses to wear it down.')] : []),
        ...run.lines.map((t) => el('div', 'tro-new', t)));
    }
  }

  /** The very first visit: the title shows only Play and the monster until a run is done. */
  setNewcomer(on) {
    document.body.classList.toggle('newcomer', on);
  }

  /** Redraws every leaderboard view. level: the level being played or picked; lastRun: the run just ended. */
  renderBoards(board, level, lastRun) {
    const on = board.enabled;
    this.el.boardBtn.classList.toggle('hidden', !on);
    this.el.boardTitle.classList.toggle('hidden', !on);
    if (!on) {
      this.el.overBoard.classList.add('hidden');
      this.showBoard(false);
      return;
    }
    const field = level.field;
    const tabField = this.boardField || field;
    this.tabButtons?.forEach((b, i) => b.setAttribute('aria-selected', String(this.tabFields[i] === tabField)));
    let status = '';
    if (board.status === 'loading') status = 'Loading the leaderboard…';
    else if (board.status === 'slow') status = "Can't reach the leaderboard yet.";
    else if (board.status === 'error') status = 'The leaderboard is unavailable right now.';
    const blocked = board.readOnly && board.status === 'ready';
    if (blocked) status = "Your scores aren't saved: your access to this game is view-only. Ask its owner for Contributor access.";
    document.querySelectorAll('.board-status').forEach((s) => {
      const empty = board.status === 'ready' && !board.rows(s.closest('#board') ? tabField : field).length;
      s.textContent = status || (empty ? { daily: 'No scores today yet. Set the first one!', wk: 'A new week: no scores yet. Set the first one!', wild: 'No Wild Runs yet. Set the first score!' }[s.closest('#board') ? tabField : field] || 'No scores on this level yet. Set the first one!' : '');
      s.classList.toggle('alert', blocked);
    });

    const ranked = (f) => board.rows(f).map((r, i) => ({ ...r, rank: i + 1 }));
    const rows = ranked(field);
    const meIdx = rows.findIndex((r) => r.id === board.me);
    // title card: top five, plus you if you're further down
    const top = rows.slice(0, 5);
    if (meIdx >= 5) top.push(null, rows[meIdx]);
    this._fillList(this.el.boardTitle.querySelector('.board-list'), top, board);
    this._fillList(this.el.board.querySelector('.board-list'), ranked(tabField), board);

    // game over: where this run landed, the top three, and the players either side of you
    const ob = this.el.overBoard;
    ob.classList.toggle('hidden', !lastRun || board.status !== 'ready');
    if (!lastRun) return;
    const rank = board.rankOf(field, lastRun.score);
    const label = board.truncated(field) && rank > rows.length ? `${rows.length}+` : `#${rank}`;
    const where = field === 'wk' ? 'THIS WEEK' : `ON ${level.short.toUpperCase()}`;
    this.el.overRank.textContent = lastRun.posted
      ? `${field === 'wk' ? 'YOUR BEST THIS WEEK' : 'NEW PERSONAL BEST'} · ${label} ${field === 'wk' ? '' : where}`.trim()
      : board.saveError === 'readonly'
        ? `NOT SAVED · VIEW-ONLY ACCESS · WOULD RANK ${label}`
        : board.saveError === 'network'
          ? `COULDN'T SAVE · WOULD RANK ${label}`
          : `THIS RUN: ${label} ${where} · YOUR BEST ${pad(board.myBest(field))}`;
    const pick = rows.slice(0, 3);
    if (meIdx >= 3) {
      if (meIdx > 4) pick.push(null);
      for (let i = Math.max(3, meIdx - 1); i <= Math.min(rows.length - 1, meIdx + 1); i++) pick.push(rows[i]);
    }
    this._fillList(ob.querySelector('.board-list'), pick, board);
  }

  _fillList(ol, items, board) {
    ol.replaceChildren(...items.map((r) => {
      if (!r) return el('li', 'gap', '• • •');
      const li = el('li', r.id === board.me ? 'me' : '');
      const img = el('img');
      img.alt = '';
      img.src = board.avatar(r.id) || BLANK;
      li.append(el('span', 'rk', String(r.rank)), img, el('span', 'nm', board.name(r.id)), el('span', 'pts', pad(r.best)));
      return li;
    }));
  }
}
