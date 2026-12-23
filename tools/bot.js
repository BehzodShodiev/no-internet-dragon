// Autopilot, to `eval` into the page. It answers each threat the way the game's RESPONSE table says
// (Obstacles.respond): jump low things, duck mid flyers, run under high ones, smash what's too tall.
// Fixed, human-scale reflexes: jump 0.17 s before contact, duck from 0.45 s, smash at 0.12 s; full jumps,
// no fast-fall. With a gliding monster (the Moth Queen) it holds the glide only while nothing is due before it
// would land. It fires the breath at the gunship. Set window.__smasher = true first to also smash
// everything breakable. In fast simulation (?sim=N) it runs on every step through game.stepHook;
// otherwise once per frame. Results in window.__bot (deaths, log with the seed of each death).
// Set window.__clumsy = { k, seed } first for a player who makes mistakes (tools/clumsy.mjs): presses come early or
// late, some jumps are short taps, some threats get no answer at all (tall ones most often: people forget they can
// smash), the breath is fired late, and Kaiju Rage is often forgotten. k scales all of it; the first runs are worse.
// In a Wild Run a lost heart counts like a Sandform save: B.saves (botmatrix fails on it). It picks its cards by the
// run's seed; window.__cards = 'hard' always takes the hardest world. window.__powers = ['turbo', ...] are switched on
// from the start of every run.
(() => {
  const g = window.__game;
  const SMASHER = !!window.__smasher;
  window.__bot = { jumps: 0, ducks: 0, deaths: 0, saves: 0, maxScore: 0, breaths: 0, smashes: 0, glides: 0, glideTime: 0, drops: 0, runs: 1, log: [], bossTimes: [] };
  const B = window.__bot;
  let holding = false, ducking = false, fightT = -1, lastSaves = 0, lastHits = 0, forced = null, pickT = 1;
  const C = window.__clumsy || null;
  let cs = ((C?.seed ?? 1) * 2654435761) >>> 0;
  const rnd = () => { cs = (cs + 0x6d2b79f5) >>> 0; let t = Math.imul(cs ^ (cs >>> 15), cs | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.283185 * rnd());
  const plans = new Map(); // obstacle uid -> how this one will be answered
  let runT0 = -1, readyT = -1, breathWait = 0.6, tapT = -1;
  /** The clumsy player's answer to one threat: miss (none), dt (seconds early, or late when negative), tap (a short jump). */
  const planFor = (o, r) => {
    if (!C) return SURE;
    let p = plans.get(o.uid);
    if (!p || p.r !== r) {
      const k = C.k * (1 + 0.8 * Math.exp(-(B.runs - 1) / 2));
      const slip = ({ jump: 0.012, duck: 0.05, smash: 0.12 })[r] || 0;
      p = { r, miss: rnd() < slip * k, dt: 0.03 + gauss() * 0.05 * k, tap: rnd() < 0.2 ? 0.05 + rnd() * 0.1 : 0 };
      if (plans.size > 400) plans.clear();
      plans.set(o.uid, p);
    }
    return p;
  };
  const SURE = { miss: false, dt: 0, tap: 0 };

  /** The cards of a Wild Run. The clumsy player takes a moment. */
  function choose() {
    if (window.__cards === 'wait') return; // (someone else picks)
    const c = g.choice, w = g.wild;
    if (c.t < 0.5) pickT = C ? 0.9 + rnd() * 2 : 0.5;
    if (c.t < pickT) return;
    const r = C ? rnd() : (((g.seed + 1) * 2654435761 + w.choices * 40503 * 65537) >>> 0) / 4294967296;
    let i = Math.min(2, Math.floor(r * 3));
    if (window.__cards === 'hard' && c.cards[0].world) c.cards.forEach((k, j) => { if (STARS[k.world] > STARS[c.cards[i].world]) i = j; });
    (B.route ||= []).push((c.cards[i].world || '') + (c.cards[i].power || 'bonus'));
    g._choose(i);
  }
  const STARS = [0, 1, 2, 3, 2, 3, 2, 3]; // by world

  function step(dt) {
    if (window.__botStop) return;
    if (g.state === 'choice') { choose(); return; }
    if (window.__powers && g.wild && g.wild !== forced && g.state === 'running') {
      forced = g.wild;
      for (const p of window.__powers) if (!g.wild.has(p) && p !== g.monster.trait) g.wild.powers.push(p);
      g._applyPowers();
    }
    B.worlds = Math.max(B.worlds || 0, g.wild ? g.wild.depth + 1 : 0);
    if (g.state === 'over') {
      B.deaths++;
      B.runs++;
      B.maxScore = Math.max(B.maxScore, g.score | 0);
      if (C) { (B.history ||= []).push({ score: g.score | 0, dist: Math.round(g.dist), dealt: g.dealt || 0, t: +(g.time - runT0).toFixed(1), bosses: g.bossesDowned, met: g.bossesSeen, stage: g.stages.number, ...(g.wild ? { worlds: g.wild.depth + 1, choices: g.wild.choices, powers: [...g.wild.powers], hurts: B.hurts || [], tally: { ...g.tally }, mult: g.bestMult } : {}) }); runT0 = -1; B.hurts = []; }
      const near = g.obstacles.active.filter((o) => o.x > -6 && o.x < 9).map((o) => o.type + '/' + (o.ty ?? o.y).toFixed(2) + '@' + o.x.toFixed(1) + (o.dead ? 'D' : '') + (o.reflected ? 'R' : ''));
      B.log.push({ seed: g.seed, score: g.score | 0, stage: g.stages.key, loop: g.stages.cycle, speed: +g.speed.toFixed(1), y: +g.y.toFixed(2), duck: g.ducking, smashT: +g.smashT.toFixed(2), cool: +g.smashCool.toFixed(2), near });
      g.overT = 1;
      g._onJump();
      holding = false;
      return;
    }
    if (g.state !== 'running') return;
    if (runT0 < 0) runT0 = g.time;
    if (C?.cap && g.time - runT0 > C.cap) { runT0 = g.time - C.cap; g._die(); return; } // long enough to know
    // a Sandform save (the Dune Golem) means the bot was hit: logged like a death, and botmatrix counts it as one
    if ((g.sandSaves || 0) > lastSaves) {
      lastSaves = g.sandSaves;
      B.saves++;
      B.log.push({ save: true, seed: g.seed, score: g.score | 0, stage: g.stages.key, loop: g.stages.cycle, speed: +g.speed.toFixed(1), y: +g.y.toFixed(2), duck: g.ducking,
        near: g.obstacles.active.filter((o) => o.x > -6 && o.x < 9).map((o) => o.type + '/' + (o.ty ?? o.y).toFixed(2) + '@' + o.x.toFixed(1)) });
    }
    if (!g.sandSaves) lastSaves = 0;
    // so does a lost heart in a Wild Run
    if ((g.wild?.hits || 0) > lastHits) {
      (B.hurts ||= []).push({ w: g.wild.depth + 1, by: g.lastHit?.type, t: Math.round(g.time - runT0), boss: g.boss.state === 'fight' });
      B.saves++;
      B.log.push({ heart: g.wild.hearts, by: g.lastHit?.type, seed: g.seed, world: g.wild.world, depth: g.wild.depth, powers: g.wild.powers.join(), score: g.score | 0, stage: g.stages.key, boss: g.boss.state, speed: +g.speed.toFixed(1), y: +g.y.toFixed(2), duck: g.ducking,
        near: g.obstacles.active.filter((o) => o.x > -6 && o.x < 12).map((o) => o.type + '/' + (o.ty ?? o.y).toFixed(2) + '@' + o.x.toFixed(1) + (o.dead ? 'D' : '')) });
    }
    lastHits = g.wild?.hits || 0;
    B.maxScore = Math.max(B.maxScore, g.score | 0);
    // boss fight lengths (game seconds from its first shot to its fall), for the fight-time targets
    if (g.boss.state === 'fight' && fightT < 0) fightT = g.time;
    else if (g.boss.state !== 'fight' && fightT >= 0) { if (g.boss.state === 'dying') B.bossTimes.push(+(g.time - fightT).toFixed(1)); fightT = -1; }
    if (g.charge < 1) { readyT = -1; if (C) breathWait = 0.4 + rnd() * 1.4 * C.k; } else if (readyT < 0) readyT = g.time;
    if (g.boss.state === 'fight' && g.charge >= 1 && g.breathT <= 0 && (!C || g.time - readyT > breathWait)) { g._breath(); B.breaths++; }
    // Kaiju Rage (on demand): the bot saves it for the gunship
    if (g.rageReady && g.boss.state === 'fight' && (!C || rnd() < 0.003)) { g._triggerRage(); B.rages = (B.rages || 0) + 1; }
    const v = g.speed;
    const obs = g.obstacles;
    // threats still to deal with, nearest first (flyers stay until they're well past, so a duck is held)
    const ahead = obs.active.filter((o) => !o.dead && !o.reflected && o.x + o.width / 2 > (obs.flies(o) ? -3.5 : -0.5)).sort((a, b) => a.x - b.x);
    const o = ahead[0];
    let wantDuck = false;
    if (o) {
      const front = o.x - o.width / 2 - 2.6; // distance from the snout to the obstacle
      const t = front / (v + o.vx);
      const r = obs.respond(o);
      const y = o.ty ?? o.y;
      const smashIt = r === 'smash' || (SMASHER && typeof o.smash === 'number' && o.smash > 0 && (!obs.flies(o) || y < 2.5));
      const p = planFor(o, smashIt ? 'smash' : r);
      if (p.miss) { /* the clumsy player does nothing about this one */ }
      else if (smashIt) {
        if (t < 0.12 + p.dt * 1.6 && g.smashT <= 0 && g.smashCool <= 0) { g._smash(); B.smashes++; }
      } else if (r === 'under') { /* run under */ }
      else if (r === 'duck') { if (t < 0.45 + p.dt * 2) wantDuck = true; }
      else if (t < 0.17 + p.dt && g.grounded && front > -1.5) { g.input.jump = true; g._onJump(); B.jumps++; holding = true; tapT = p.tap ? g.time + p.tap : -1; }
    }
    // a boss laser fills head height: be down before it fires, and stay down while it lasts
    if (g.boss.warnings.some((w) => w.kind === 'beam' && w.t < 0.35) || obs.active.some((q) => q.type === 'beam' && !q.dead)) wantDuck = true;
    if (holding && g.grounded && g.vy === 0) holding = false;
    if (holding && tapT > 0 && g.time > tapT) { holding = false; tapT = -1; if (g.vy > 0) g.cutPending = true; } // a short tap: a low jump
    // Gliders: past the top of a jump, keep holding (gliding) only while nothing is due before landing,
    // plus a moment to jump again; otherwise let go and drop on the normal arc. A glide is always at or
    // above the normal arc, so whatever is under her already is cleared either way.
    if (holding && g.monster.glide && !g.grounded && g.vy <= 0) {
      const tLand = g.y / 6.5 + 0.2;
      const due = obs.active.some((q) => {
        if (q.dead || q.reflected) return false;
        const front = q.x - q.width / 2 - 2.6;
        return front > 0 && front < (v + q.vx) * (tLand + 0.35);
      });
      if (due) { holding = false; B.drops++; }
      else { if (!g.gliding) B.glides++; B.glideTime += dt; }
    }
    if (!holding) g.input.jump = false;
    g.input.duck = wantDuck;
    if (wantDuck && !ducking) B.ducks++;
    ducking = wantDuck;
  }

  g.stepHook = step;
  return 'bot on' + (g.sim ? ` (sim x${g.sim})` : '') + ` seed ${g.seed}`;
})()
