// Main game: state machine, physics, scoring, combos, stages, the boss, effects and the render loop.
import * as THREE from 'three';
import { Renderer, QUALITY } from './Renderer.js';
import { CameraRig } from './CameraRig.js';
import { Input } from './Input.js';
import { AudioEngine } from './Audio.js';
import { HUD } from './HUD.js';
import { Leaderboard, today, weekOf } from './Leaderboard.js';
import { Stages, LEVELS } from './Stages.js';
import { Dragon, DRAGON_SCALE, HD_VARIANTS } from '../entities/Dragon.js';
import { Moth } from '../entities/Moth.js';
import { StormWing } from '../entities/StormWing.js';
import { Obstacles, SMASH, SILENT, TALL, SPAWN_X } from '../entities/Obstacles.js';
import { TRAITS, BREATH_TIME, DIVE_FALL, DIVE_WINDOW, BASH, SAND, FIELD } from './Traits.js';
import { Crystals } from '../entities/Crystals.js';
import { Gunship } from '../entities/Boss.js';
import { Dreadnought } from '../entities/Dreadnought.js';
import { StormBoss } from '../entities/StormBoss.js';
import { Ironhorn } from '../entities/Ironhorn.js';
import { Beast } from '../entities/Beast.js';
import { AuroraSerpent } from '../entities/AuroraSerpent.js';
import { Tidewarden } from '../entities/Tidewarden.js';
import { Lanternmaw } from '../entities/Lanternmaw.js';
import { SCRIPT, OPENING, PROMPTS, COACH_SLOW, COACH_WAIT, ANSWERS, REMIND, REMIND_RUNS, wantsBootcamp, isNewcomer } from './Bootcamp.js';
import { ACHIEVEMENTS, checkTrophies, grant, closestTrophy, trophyProgress } from './Achievements.js';
import { dailyFor, dayId } from './Daily.js';
import { MODES, worldLevel, timeBonus } from './Modes.js';
import { WildRun, WILD, POW, POWER, POWERS } from './WildRun.js';
import { WEEK, colossus, giantOf, payColossus, stampDay, stamps, nextMark, nextDay, newsSince, flagsFor } from './Week.js';
import { challengeIn, challengeText, lastWeek, resultsText } from './Share.js';
import { Flags } from '../entities/Flags.js';
import { SKINS } from '../entities/Skins.js';
import { MONSTERS } from '../entities/Monsters.js';
import { Progress, kaijuLevel, LEVEL_CRYSTALS } from './Progress.js';
import { Missions, TIER_XP } from './Missions.js';
import { PerfMonitor } from './PerfMonitor.js';
import { Terrain } from '../world/Terrain.js';
import { City } from '../world/City.js';
import { Volcano } from '../world/Volcano.js';
import { Jungle } from '../world/Jungle.js';
import { Frost } from '../world/Frost.js';
import { Harbor, QUAY_EDGE } from '../world/Harbor.js';
import { Hollow } from '../world/Hollow.js';
import { Debris } from '../world/Debris.js';
import { Blasts } from '../world/Blasts.js';
import { SupplyDrops, POWERUPS } from './SupplyDrops.js';
import { CRESCENDO } from './Patterns.js';
import { Environment } from '../world/Environment.js';
import { Scenery } from '../world/Scenery.js';
import { Particles, BreathBeam, Footprints } from '../world/Particles.js';
import { Teeth } from '../world/Teeth.js';
import { AttackKit, Tornado, Volley, Stampede, Swarm, Storm } from '../world/Attacks.js';
import { Shards } from '../world/Shards.js';
import { PowerShards } from '../world/PowerShards.js';
import { ContactShadows } from '../world/ContactShadows.js';
import { runAOQueue } from '../gfx/ao.js';
import * as TX from '../gfx/textures.js';
import { TexCache, useCache } from '../gfx/TexCache.js';
import { mulberry32, hash32 } from '../gfx/noise.js';

export const STORM_TIME = 14; // seconds a sandstorm blows (see _sandstorm)
// The gunship's phase 2 (at half health), by its level's move (LEVELS bossMove)
const PHASE2 = {
  volleys: { title: 'FULL BARRAGE', tip: 'Phase 2: longer volleys now. Every missile you dodge charges your breath.' },
  strafe: { title: 'CHIN GUN', tip: 'Chin gun! One warning, then a burst at head height: hold duck through all of it.' },
  mines: { title: 'MINES', tip: 'Mines! It drops them on the track ahead: jump the craters.' },
  storm: { title: 'DOUBLE BOOM', tip: 'Phase 2: its sonic booms come in pairs. Jump, land, jump again.' },
  stomp: { title: 'DOUBLE STOMP', tip: 'Phase 2: it stomps twice. Jump, land, jump again.' },
  icefall: { title: 'ICEFALL', tip: 'Phase 2: icicles in pairs. Jump the first shards, land, jump the next.' },
  lamp: { title: 'DOUBLE BEAM', tip: 'Phase 2: the lamp fires twice. Duck, stand up, duck again.' },
  spores: { title: 'SPORE BARRAGE', tip: 'Phase 2: spore bombs in pairs. Jump the first spores, land, jump the next.' },
};

/** Each level's gunship livery (a tint over its paint), by level id. */
const GUNSHIP_LIVERY = { 2: 0xc4d0ff, 3: 0xff9a80, 4: 0xc8dcae, 5: 0xd4e0f4, 6: 0xc8d4dc, 7: 0xc8b8f0 };

const CFG = {
  startSpeed: 11,
  maxSpeed: 24,
  accel: 0.12,
  gravity: 58,
  jumpV: 19.6,
  jumpCut: 9,
  minCutHeight: 1.4,
  fastFall: 2.8,
  scoreRate: 0.75,
  dayLength: 1500, // distance points per full day/night cycle
  breathFill: 70, // distance points to fully charge the breath
  dodgeCharge: 0.08, // breath for each gunship missile or mine dodged (a chin-gun round gives a third of it)
  breathStart: 0.6, // every run starts mostly charged, so the first breath comes within seconds
  breathTime: 1.3,
  breathRange: 34,
  // The 3D chase cam shows ~120 units of track ahead (2D: ~20), so 3D runs faster and denser to stay a challenge.
  pace3d: 1.2, // world speed multiplier in 3D
  accel3d: 1.5, // acceleration multiplier in 3D
  // combo and rewards (points are multiplied by the combo multiplier)
  multTiers: [10, 30, 60, 100], // combo chain needed for ×2, ×3, ×4 and ×5
  crystalPoints: 5,
  closeCall: 0.35, // vertical clearance (units) that counts as a close call
  closePoints: 10,
  killPoints: 25,
  bossPoints: 500,
  // Kaiju Rage
  rageCrystals: 40, // crystals to fill the meter on the Desert (harder levels set their own)
  rageTime: 7,
  rageScale: 1.35,
  rageSpeed: 0.15,
  // boss
  missileSpeed: 19, // closing speed of the gunship's missiles, +1.5 per gunship downed
  // per-level breath and rage rates (and the gunship-fight boost) live in LEVELS (Stages.js)
  // smash: a jaws-first lunge that breaks most things in front of the snout
  smashTime: 0.45, // seconds the lunge can break things (generous: people's timing varies)
  smashReach: 3.0, // units ahead of the snout
  smashRecover: 0.12, // cooldown after a smash that connected
  smashMiss: 0.38, // cooldown after a whiff, so mashing the key is a gamble
  hitStop: 0.05, // freeze-frame on impact
  jumpBuffer: 0.12, // a jump pressed this long before landing still happens, the moment you land
  // smash mastery
  perfectLead: 1.2, // pressed when the target was within this many units of the jaws: PERFECT
  smashStreak: 1.5, // seconds between smashes that still count as a DOUBLE / TRIPLE SMASH
  smashRage: 0.6, // each smash fills Kaiju Rage like this share of a crystal
  lateDuck: 0.25, // a duck counts as a close call only if it started this close (seconds) to the threat
  // gliding (the Moth Queen): holding jump on the way down
  glideGravity: 0.3, // share of gravity while gliding
  glideFall: 6.5, // fastest fall while gliding (units/s)
  loopSpeed: 0.1, // every completed stage loop raises the speed cap by this much (up to 4 loops)
  rushTime: 4, // seconds of Crystal Rush (a river of crystals, nothing to dodge) after each gunship
  bossEvery: 14000, // after the first gunship, the next comes once you've scored this many more points (was 7000: too often)
};

// Auto starts at Medium on every device (and never climbs above where it started); it can still step down.
const AUTO_START = 'medium';
const FOOT_SAND = [0.62, 0.5, 0.36], FOOT_EARTH = [0.34, 0.28, 0.18], FOOT_SNOW = [0.85, 0.9, 0.98], FOOT_QUAY = [0.6, 0.58, 0.54], FOOT_MOSS = [0.2, 0.24, 0.3]; // footstep dust: sand, or Thornwood's earth
const qualityLabel = (name) => ({ verylow: 'VERY LOW', veryhigh: 'VERY HIGH' })[name] || name.toUpperCase();
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
};

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.hud = new HUD();
    this.audio = new AudioEngine();
    this.input = new Input(canvas);
    this.board = new Leaderboard();
    this.stages = new Stages();
    this.levelIndex = Math.min(LEVELS.length - 1, Math.max(0, Number(store.get('dragon.level', 0)) || 0));
    this.level = LEVELS[this.levelIndex];
    this.stages.setLevel(this.level);
    this.progress = new Progress();
    // local bests per level (the Desert keeps the pre-levels key); they also seed the per-level best stats
    this.localBests = LEVELS.map((lv) => Number(store.get(lv.id === 1 ? 'dragon.hi' : `dragon.hi.${lv.id}`, 0)) || 0);
    LEVELS.forEach((lv, i) => this.progress.max(`bestL${lv.id}`, this.localBests[i]));
    // a goal reached in a run that ended without a death (tab closed) unlocks now, before the saved pick is restored
    this.lateUnlocks = this.progress.check(MONSTERS);
    checkTrophies(this.progress); // lifetime trophies already earned before trophies existed
    if (this.lateUnlocks.length) this.progress.save();
    const savedMonster = MONSTERS.find((m) => m.id === store.get('dragon.monster', 'rex')); // new players start as the Pixel Rex
    this.monster = savedMonster && this.progress.isUnlocked(savedMonster) ? savedMonster : MONSTERS[0];
    this.preview = false; // the owner trying a locked monster
    this.challenge = 0; // the score a colleague's link asks you to beat (Share.js), until you do
    this.challengeWon = 0; // the one this run beat
    this.skinIndex = Math.min(SKINS.length - 1, Math.max(0, SKINS.findIndex((k) => k.id === store.get('dragon.skin', 'classic'))));
    // other monsters' chosen skins (the Kaiju's stays in skinIndex and 'dragon.skin', as before)
    this.skinIdx = {};
    for (const m of MONSTERS) {
      if (!m.skins || m.id === 'kaiju') continue;
      this.skinIdx[m.id] = Math.max(0, m.skins.findIndex((k) => k.id === store.get(`dragon.skin.${m.id}`, '')));
    }
    this.skin = SKINS[this.skinIndex];
    this.scoreK = this.skin.hitX; // score factor of the current look (see _applyLook)
    this.gliding = false;
    this.state = 'loading';
    this.time = 0;
    this.scroll = 0;
    this.pace = 0; // base run speed, as in the 2D view
    this.speed = 0; // actual world speed: pace scaled up in the 3D view and during Kaiju Rage
    this.score = 0;
    this.dist = 0; // distance points: the score before combo multipliers; drives stages, breath and day
    this.hi = this.localBests[this.levelIndex];
    this.y = 0;
    this.vy = 0;
    this.grounded = true;
    this.ducking = false;
    this.cutPending = false;
    this.charge = 0;
    this.breathT = 0;
    this.timeScale = 1;
    this.flash = 0;
    this.flashColor = new THREE.Color(1, 0.25, 0.1);
    this.dayT = 0.035;
    this.settings = {
      view: store.get('dragon.view', '2d'), // new players start in the classic 2D view (a hint offers 3D)
      quality: ['auto', 'veryhigh', 'high', 'medium', 'low', 'verylow'].includes(store.get('dragon.quality', 'auto')) ? store.get('dragon.quality', 'auto') : 'auto',
    };
    this.effects = {};
    for (const key of ['bloom', 'shadows', 'particles', 'grain', 'shake']) {
      this.effects[key] = store.get('dragon.fx.' + key, 'on') === 'on';
    }
    this.boxes = Array.from({ length: 8 }, () => new Float32Array(4));
    const params = new URLSearchParams(location.search);
    this.debug = params.has('debug');
    // ?sim=N: fixed-step fast simulation for automated tests (N steps of 1/60 s per frame; never posts or saves)
    this.sim = Math.min(32, Math.max(0, Math.floor(Number(params.get('sim')) || 0)));
    // missions: this device's three (test runs keep theirs in memory only); finished ones left from a closed tab pay now
    this.missions = new Missions({ storage: this.sim ? null : undefined, unlocked: (id) => this.progress.isUnlocked(MONSTERS.find((m) => m.id === id) || {}) });
    if (this.missions.payout(this.progress).length && !this.sim) this.progress.save();
    this._mctx = { level: 1, monster: 'kaiju', mode: null };
    // ?seed=N replays runs: run k of this page uses seed N + k (a random base otherwise)
    this.seedFixed = params.has('seed');
    this.seedBase = this.seedFixed ? Number(params.get('seed')) >>> 0 : (Math.random() * 4294967296) >>> 0;
    this.runCount = 0;
    this.seed = this.seedBase;
    this._dustDay = new THREE.Color();
    this._dir = new THREE.Vector3();
    this._v = new THREE.Vector3();
    this._mouth = new THREE.Vector3();
    this._bossBox = new Float32Array(4);
    this._v3c = new THREE.Color();
    this._sideMouths = [new THREE.Vector3(), new THREE.Vector3()];
    // per-frame scratch (the main loop allocates nothing)
    this.coarseMQ = matchMedia('(pointer: coarse)');
    this.reducedMotion = store.get('dragon.motion', matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduce' : 'full') === 'reduce';
    this._scr = { x: 0, y: 0, behind: false };
    this._warnList = Array.from({ length: 8 }, () => ({ x: 0, y: 0, kind: 'low' }));
    this._warns = [];
    // where a boss hovers: near enough for the side view to show it, and well down the road in 3D, which leaves more time to react
    this._homes = { wide: { x: 15.5, y: 4.6 }, tall: { x: 9, y: 5.4 }, wide3d: { x: 23, y: 5 }, tall3d: { x: 20, y: 5.4 } };
    this._home = { x: 0, y: 0 };
    this._dst = { speed: 0, grounded: true, vy: 0, ducking: false, running: false, dead: false, roar: 0, breath: 0, bite: 0, glide: false };
    this._rigOpts = { aspect: 1, dragonY: 0, speed: 0, rage: 0, dead: 0, boss: 0 };
    this._crystalOpts = { magnet: 0, onPick: (c) => this._pickCrystal(c), onMiss: () => this._missCrystal() };
    this._bossCtx = {
      home: null, yaw: 0, speed: 0,
      fire: (y, x0, y0) => {
        this.obstacles.spawnMissile(x0, y0, y, CFG.missileSpeed + 1.5 * Math.min(this.bossesDowned + this.level.tight, 5), this.speed);
        this.audio.missileLaunch(x0);
        for (let i = 0; i < 8; i++) this.dust.emit(x0, y0, 0, Math.random() * 2, -1 + Math.random() * 2, (Math.random() - 0.5) * 2, 0.7, 0.4, 2, 0.5, 0.5, 0.5, 0.5, 2, 0, 0);
      },
      // phase 2: a chin-gun round (faster than a missile), or a mine onto the track well ahead
      shoot: (y, x0, y0) => {
        this.obstacles.spawnShell(x0, y, y0, CFG.missileSpeed + 6 + 1.5 * Math.min(this.bossesDowned + this.level.tight, 5), this.speed);
        this.audio.missileLaunch(x0);
        for (let i = 0; i < 4; i++) this.sparks.emit(x0, y0, 0, -4 - Math.random() * 3, (Math.random() - 0.5) * 2, (Math.random() - 0.5), 0.08, 0.3, 0.06, 2, 1.2, 0.4, 1, 1, 0, 0);
      },
      drop: (x0, y0, kind) => this.obstacles.spawnMine(x0, y0, 14, this.speed, kind),
      // the Dreadnought: a cannon shot into the road (a shockwave), the nose laser, the ram
      shock: (x0, mx, my) => {
        this.obstacles.spawnShock(x0, CFG.missileSpeed - 2 + 1.5 * Math.min(this.bossesDowned + this.level.tight, 5), this.speed);
        this.audio.cannon();
        this._blast(mx, my, 0.5);
        this._blast(x0, 0.4, 0.7);
        this.rig.shake(0.25);
      },
      beam: (x0, y) => {
        this.audio.breath(0.7, 'gravity');
        return this.obstacles.spawnBeam(x0, y, this.speed);
      },
      ram: (x0, vm) => {
        this.audio.roar?.(0.6, 0.55, 'growl');
        return this.obstacles.spawnRam(x0, vm, this.speed);
      },
      smoke: (x, y) => this.dust.emit(x, y, (Math.random() - 0.5), Math.random() * 2, 1 + Math.random() * 2, 0, 1.4, 1, 4, 0.12, 0.11, 0.1, 0.6, 1.5, -0.4, 0),
      blast: (x, y, size) => this._blast(x, y, size),
      onGone: () => this._afterBoss(),
    };
    // the Wild Run (WildRun.js): the run's rules while one is on, else null
    this.wild = null;
    this.wildRules = WILD; // tests: the numbers of the Wild Run (tools/clumsy.mjs --tune)
    this.wildStart = 0; // tests: the world every Wild Run starts in (0: as the seed says)
    this.abil = {}; // abilities in this run (see has)
    this.runK = 1; // points factor of the world and of Turbo
    // one-time hints already shown (remembered across visits)
    try { this.tips = JSON.parse(store.get('dragon.tips', '{}')) || {}; } catch { this.tips = {}; }
    this._resetRun();
  }

  /** Per-run state shared by the first start and every restart. */
  _resetRun() {
    this.seed = this.daily ? this.daily.seed : (this.seedBase + this.runCount++) >>> 0;
    if (this.modeRun?.wild) this._newWild(this.seed);
    else {
      this.wild = null;
      if (this.modeRun && this.level.id !== this.modeRun.stages[0].world && this.obstacles) this.level = worldLevel(this.modeRun, this.modeRun.stages[0].world);
    }
    this._applyPowers();
    this.choice = null; // the cards on screen (state 'choice')
    this.choiceDue = 0; // seconds since a choice came due, waiting for a safe moment (0: none)
    this.rampT = 0; // the world eases back into motion after a choice
    this.hurtT = 0; // seconds left of the safety after a hit
    this.bossHurt = false; // a heart was lost in this boss fight
    this.lesson = null; // a newcomer's first run: the prompts still to come (see _coach)
    this.remind = ''; // what the next obstacle of that kind should prompt again (see _hurt)
    this.runT = 0; // seconds of play
    this.runDay = today(); // the day (and so the week) its score counts for
    this.dealt = 0; // damage to the week's Colossus
    this.flags?.clear();
    this.airJumps = 1; // the Hydra's WING FLAP
    this.sandLeft = 1; // the Dune Golem's SANDFORM: one per stage
    this.sandSaves = 0;
    this.sandT = 0; // seconds left as a cloud of sand
    this.ghostT = 0; // seconds that obstacles pass through it
    if (this.dragon) this.dragon.group.visible = true;
    this.diveT = 0; // Storm Wing's SONIC DIVE window
    this.breathDur = CFG.breathTime;
    this.burstT = 0;
    // the Desert's sandstorm comes once a run, at a seeded time (its own stream: spawns are untouched)
    this.stormAt = 50 + 30 * mulberry32(hash32(this.seed, 4000))();
    this.stormLeft = 0;
    this.viewHintT = 8; // seconds into the run before the 3D hint (see _viewHint)
    this.score = 0;
    this.tally = { distance: 0, smash: 0, close: 0, crystal: 0, burn: 0, boss: 0 }; // where the score came from
    this.feats = { returns: 0, reflectKill: false, parries: 0, dreadnoughts: 0, closeCalls: 0, breathsLoop1: 0, stormwings: 0, ironhorns: 0, serpents: 0, tidewardens: 0, lanternmaws: 0 }; // for the one-run trophies
    this.dist = 0;
    this.chain = 0;
    this.mult = 1;
    this.bestMult = 1;
    this.rage = 0;
    this.rageT = 0;
    this.rageK = 0;
    this.graceT = 0;
    this.slowT = 0;
    this.crystalsRun = 0;
    this.bossesDowned = 0;
    this.bossesSeen = 0;
    this.nextBossScore = Infinity; // set when a gunship falls
    this.toastAfter = null;
    this.bossPending = false;
    this.bossHitThisBreath = false;
    this.pendingBanner = null;
    this.lastRun = null;
    this.xpRun = null;
    this.rivalRow = null;
    this.passToastT = 0;
    this.challengeWon = 0;
    this.toldPB = false;
    this.warnCount = 0;
    this.smashT = 0;
    this.smashCool = 0;
    this.smashHit = false;
    this.hitStopT = 0;
    this.smashes = 0;
    this.jumpBuf = 0;
    this.rageReady = false;
    this.streak = 0;
    this.streakT = 0;
    this.breathKills = 0;
    this.perfects = 0;
    this.charge = CFG.breathStart;
    this.toldReady = false;
    this.breathT = 0;
    this.breathGlow = 0;
    this.stages.reset();
    if (this.obstacles) {
      this.obstacles.reset(this.seed);
      this.obstacles.cycle = 0;
      this.crystals.clear();
      for (const b of Object.values(this.bosses)) b.reset();
      this.boss = this.bosses.gunship;
      this.debris.clear();
      this.blasts?.clear();
      this.supply?.reset(this.seed);
      this.magnetT = 0;
      this._setupWorld();
      this.dragon.setRage(0);
      this.hud.setBoss('', -1, 0);
      this.hud.setCombo(1, 0);
      this.hud.setRage(0, false, false);
      this.hud.hideChoice();
      this.hud.coach('');
      this._showWild();
      this.hud.resetRival();
      this.hud.setWarnings([]);
      this.audio.setRotor(0);
    }
  }

  /** A run is on (or held by the pause menu or a choice): nothing heavy may change now. */
  _inRun() {
    return this.state === 'running' || this.state === 'intro' || this.state === 'dying' || this.state === 'paused' || this.state === 'choice';
  }

  _startPace() {
    return this.wild ? this.wild.startPace : CFG.startSpeed * this.level.pace;
  }

  /** Lays out the current level's world: biome, city or volcano set dressing, time of day, first stage. */
  _setupWorld(instant = true) {
    const lv = this.level;
    this.env.setBiome(lv.biome, instant);
    this.audio.setBiome(lv.biome);
    this.scenery.setBiome(lv.biome);
    this.obstacles.setBiome(lv.biome);
    this.city.reset();
    if (lv.biome === 'city') this.city.prefill();
    this.volcano.setActive(lv.biome === 'volcano');
    this.harbor.setActive(lv.biome === 'harbor');
    const ash = lv.biome === 'volcano' ? 1 : 0;
    if (instant) {
      this.terrain.uniforms.uAsh.value = this.terrain.uniforms.uLava.value = ash;
      this.terrain.uniforms.uCity.value = lv.biome === 'city' ? 1 : 0;
      this.terrain.uniforms.uJungle.value = lv.biome === 'jungle' ? 1 : 0;
      this.terrain.uniforms.uSnow.value = lv.biome === 'frost' ? 1 : 0;
      this.terrain.uniforms.uHarbor.value = lv.biome === 'harbor' ? 1 : 0;
      this.terrain.uniforms.uHollow.value = lv.biome === 'hollow' ? 1 : 0;
    }
    this.obstacles.stage = this.stages.current.key;
    this.obstacles.levelTight = lv.tight;
    this.dayT = lv.time ?? lv.startT;
    this.env.setTimeOfDay(this.dayT);
    // each level's gunship has its own livery
    this.bosses.gunship.mat.color.set(GUNSHIP_LIVERY[lv.id] ?? 0xffffff);
  }

  /** Points for a scoring event: the combo multiplier and the skin's build (or the monster's score factor) both apply. */
  _pts(base) {
    return Math.round(base * this.mult * this.scoreK * this.runK);
  }

  /** Whether the monster has an ability in this run: its own, or a power taken on the way (Wild Run). */
  has(id) {
    return this.abil[id] === true;
  }

  /** The current monster's roar (the Moth Queen's is a high cry). */
  _roar(duration, pitch = 1) {
    this.audio.roar(duration, pitch * (this.monster.voice ?? 1), this.monster.sound?.roar);
  }

  /**
   * Picks a skin of the current monster (only between runs); the monster on screen changes straight away.
   * A monster without skins switches to the Kaiju, as before.
   */
  selectSkin(index) {
    const m = this.monster.skins ? this.monster : MONSTERS[0];
    index = (index + m.skins.length) % m.skins.length;
    const k = m.skins[index];
    const owned = this.progress.owns(k);
    if (m.id === 'kaiju') this.skinIndex = index;
    else this.skinIdx[m.id] = index;
    // a shop skin not bought yet is tried on (shown, not saved) until it's bought or a run starts
    if (owned) store.set(m.id === 'kaiju' ? 'dragon.skin' : `dragon.skin.${m.id}`, k.id);
    this.trySkin = owned ? null : m.id;
    if (m !== this.monster) { this.selectMonster(m.id); return; }
    this.hud.setSkin(index);
    this._applyLook();
  }

  /** Puts a tried-on (not bought) shop skin back to the monster's saved skin. */
  _dropTrySkin() {
    if (!this.trySkin) return;
    const m = MONSTERS.find((x) => x.id === this.trySkin);
    this.trySkin = null;
    const saved = store.get(m.id === 'kaiju' ? 'dragon.skin' : `dragon.skin.${m.id}`, '');
    const i = Math.max(0, m.skins.findIndex((k) => k.id === saved && this.progress.owns(k)));
    if (m.id === 'kaiju') this.skinIndex = i;
    else this.skinIdx[m.id] = i;
    if (this.monster === m) { this.hud.setSkin(i); this._applyLook(); }
  }

  /** Buys the shop skin being tried on, for crystals. */
  buySkin() {
    const m = this.monster;
    if (!m.skins || (this.state !== 'title' && this.state !== 'over')) return;
    const i = this._skinIndexOf(m), k = m.skins[i];
    if (this.progress.owns(k) || !k.price) return;
    this.audio.init();
    if (!this.progress.buy(k)) {
      this.audio.denied();
      this.hud.toast(`${k.name} costs ${k.price} crystals: ${k.price - this.progress.balance} more to go`, 2400);
      return;
    }
    this.progress.save();
    this.board.syncProgress(this.progress.toJSON());
    this.selectSkin(i); // now owned: saved as this monster's skin
    this._refreshShop();
    this.audio.ui('open');
    this.audio.music?.stinger('unlock');
    this.hud.toast(`${k.name} is yours!`, 2200);
  }

  /** The crystal balance and which shop skins are owned, on the swatches and the buy button. */
  _refreshShop() {
    this.hud.setShop((k) => this.progress.owns(k), this.progress.balance, (k) => this.progress.stats[k.earn.stat] || 0);
  }

  /** The chosen skin index of a monster with skins. */
  _skinIndexOf(m) {
    return m.id === 'kaiju' ? this.skinIndex : this.skinIdx[m.id] || 0;
  }

  /** The current monster's colours, breath and build (from its chosen look). */
  _applyLook() {
    this.skin = this.monster.skins[this._skinIndexOf(this.monster)];
    this.scoreK = this.skin.score ?? this.skin.hitX;
    this.dragon.setSkin(this.skin);
    this.beam.setColors(this.skin.beam);
    this.beam.setStyle(this.monster.beam === 'prism');
    for (const b of this.sideBeams) b.setColors(this.skin.beam);
    this.shards.setColor(this.skin.spark);
    this.teeth?.setStyle(this.skin.model);
    this.attacks?.[this.monster.attack]?.setSkin(this.skin);
    // the breath's own colour (its sheath, normalised): scorch marks and the impact light use it
    const [r, g, b] = this.skin.beam[0], m = Math.max(r, g, b);
    (this.breathColor ||= new THREE.Color()).setRGB(r / m, g / m, b / m);
  }

  /** Switches monster between runs. Locked ones need preview (owner only). Models are built on first use. */
  selectMonster(id, preview = false) {
    const m = MONSTERS.find((x) => x.id === id);
    if (!m || (!this.progress.isUnlocked(m) && !preview)) return;
    if (this.trySkin && this.trySkin !== m.id) this._dropTrySkin();
    const d = this.dragons[m.id] || this._buildMonster(m);
    for (const k in this.dragons) this.dragons[k].group.visible = k === m.id;
    d.group.position.copy(this.dragon.group.position);
    this.dragon = d;
    this.monster = m;
    this.preview = preview && !this.progress.isUnlocked(m);
    if (!this.preview) store.set('dragon.monster', m.id);
    this._applyLook();
    this.hud.setMonster(m, this.preview);
    if (m.skins) {
      if (this.hud.skins !== m.skins) { this.hud.buildSkins(m.skins, this._onSkinPick); this._refreshShop(); }
      this.hud.setSkin(this._skinIndexOf(m));
    }
    this.hud.renderMonsters(this.progress, m.id, this.board.isOwner);
    this.hud.renderTrophies(this.progress, (t) => trophyProgress(this.progress, t));
  }

  /** Builds a monster's model (hidden) and keeps it for later picks. */
  _buildMonster(m) {
    const d = (this.dragons[m.id] = m.model === 'moth' ? new Moth(this.modelDetail || 'std') : m.model === 'stormwing' ? new StormWing(this.modelDetail || 'std') : m.model === 'beast' ? new Beast(this.tex.scales, m.variant, this.modelDetail || 'std') : new Dragon(this.tex.scales, m.variant, this.modelDetail || 'std'));
    d.onFootstep = (leg, fx) => this._footstep(leg, fx);
    d.onWingbeat = (k) => this._wingbeat(k);
    // Ramhead's stampede is a herd made of its own body
    if (m.attack === 'stampede' && d.ghostGeometry) this.attacks.stampede.setBody(d.ghostGeometry());
    d.group.visible = false;
    this.scene.add(d.group);
    return d;
  }

  /**
   * While the title sits idle, builds the monsters the player can pick one at a time and compiles their
   * shaders in the background, so picking one later is instant instead of a visible freeze. Only those:
   * unlocked ones, today's Daily monster, and every monster for the artifact's owner (who can preview them).
   * Each build is a short hitch on the title, so locked monsters wait until they are unlocked (the reveal
   * calls this again) or picked. Safe to call again: one queue runs at a time.
   */
  _prebuildMonsters(delay = 2500) {
    if (this._prebuilding) return;
    this._prebuilding = true;
    const daily = dailyFor(dayId()).monster.id;
    const wanted = () => MONSTERS.find((m) => !this.dragons[m.id] && (this.sim || this.board.isOwner || m.id === daily || this.progress.isUnlocked(m)));
    const next = () => {
      const m = wanted();
      if (!m) { this._prebuilding = false; return; }
      if (this.state !== 'title' && this.state !== 'over') { setTimeout(next, 3000); return; }
      this._buildMonster(m);
      this._compileScene().then(() => setTimeout(next, 400));
    };
    // the monsters' painted textures come from the browser's cache: read them ahead (no work in a frame)
    const sizes = this.modelDetail === 'hd' ? [[512, 1024]] : [[256, 512]];
    const names = sizes.flatMap(([s, w]) => [`fur-${s}`, `mothwing-fore-${w}x${w / 2}`, `mothwing-hind-${w / 2}x${w}`, `stormwing-${w}x${w / 2}`]);
    const ready = this.texCache ? this.texCache.prefetch(names).catch(() => {}) : Promise.resolve();
    setTimeout(() => ready.then(next), this.sim ? 0 : delay);
  }

  toggleMonsters(force) {
    if (this.state !== 'title' && this.state !== 'over') return;
    const want = force ?? !this.hud.isMonstersOpen();
    if (want) this.hud.renderMonsters(this.progress, this.monster.id, this.board.isOwner);
    this.hud.renderTrophies(this.progress, (t) => trophyProgress(this.progress, t));
    if (want !== this.hud.isMonstersOpen()) this.audio.ui(want ? 'open' : 'close');
    this.hud.showMonsters(want);
    this.rig.showroom = want;
    if (want) document.getElementById('btn-monsters-close').focus({ preventScroll: true });
    document.body.classList.toggle('showroom', want);
  }

  /** Picks a level (on the title screen the world behind the menu changes with it). */
  selectLevel(index, instant = false) {
    const wasDaily = this.daily;
    this.daily = null;
    this.modeRun = null;
    this.wild = null;
    if (wasDaily && this._dailyPrev && this._dailyPrev !== this.monster.id) this.selectMonster(this._dailyPrev);
    index = (index + LEVELS.length) % LEVELS.length;
    this.levelIndex = index;
    this.level = LEVELS[index];
    this.stages.setLevel(this.level);
    store.set('dragon.level', String(index));
    this.hi = Math.max(this.localBests[index], this.board.myBest(this.level.field));
    this.hud.setHi(this.hi);
    this.hud.boardField = null;
    if (this.obstacles) {
      this.obstacles.reset();
      this.crystals.clear();
      this.debris.clear();
      this.blasts?.clear();
      this.supply?.clear();
      this.magnetT = 0;
      this._setupWorld(instant);
    }
    this._onBoard();
  }

  // ------------------------------------------------------------------ the Daily Challenge
  /** Sets up a day's challenge (its level, featured monster and seed) without starting it. */
  setDaily(day = dayId()) {
    if (this.state !== 'title' && this.state !== 'over') return null;
    if (!this.daily) this._dailyPrev = this.monster.id;
    const d = (this.daily = dailyFor(day));
    this.modeRun = MODES.wild; // (a Wild Run that posts to the Daily board only)
    this.selectMonster(d.monster.id, true); // a locked featured monster is playable for the day
    this._newWild(d.seed);
    this.hud.boardField = 'daily';
    if (this.obstacles) {
      this.obstacles.reset();
      this.crystals.clear();
      this.debris.clear();
      this.blasts?.clear();
      this.supply?.clear();
      this._setupWorld(true);
    }
    this.hi = this._dailyBest();
    this.hud.setHi(this.hi);
    this._onBoard();
    return d;
  }

  // ------------------------------------------------------------------ the Wild Run, World Tour and Boss Rush
  /** Sets up a mode ('wild' | 'tour' | 'rush') in its first world, without starting it. */
  setMode(id) {
    if (this.state !== 'title' && this.state !== 'over' && this.state !== 'loading') return null;
    const mode = MODES[id];
    if (this.daily) this.selectLevel(this.levelIndex, true); // leaves the daily (and its featured monster)
    this.modeRun = mode;
    if (mode.wild) this._newWild((this.seedBase + this.runCount) >>> 0); // the next run's: the title shows where it starts
    else {
      this.wild = null;
      this.level = worldLevel(mode, mode.stages[0].world);
      this.stages.setLevel({ ...this.level, stages: mode.stages });
    }
    this.hud.boardField = mode.field;
    if (this.obstacles) {
      this.obstacles.reset();
      this.crystals.clear();
      this.debris.clear();
      this.blasts?.clear();
      this.supply?.clear();
      this._setupWorld(true);
    }
    this.hi = this._modeBest(mode);
    this.hud.setHi(this.hi);
    this._onBoard();
    return mode;
  }

  /** Plays a mode (from the title or the game-over screen). */
  startMode(id) {
    this.audio.init();
    if (!this.setMode(id)) return;
    if (this.state === 'title') this._startIntro();
    else { this.overT = 1; this._restart(); }
  }

  _modeBest(mode) {
    return Math.max(Number(store.get(`dragon.hi.${mode.id}`, '0')) || 0, this.board.myBest(mode.bestField || mode.field));
  }

  _firstBanner() {
    if (this.wild) return { sub: this.daily ? `DAILY · ${this.daily.power.name}` : 'WILD RUN', title: this.level.name };
    return { sub: `LEVEL ${this.level.id} · STAGE 1`, title: this.stages.current.title };
  }

  /** A mode's run starts: a Boss Rush opens on a boss (with the breath full), a Wild Run with its track already laid. */
  _modeStart() {
    const m = this.modeRun;
    if (!m) return;
    if (this.wild) {
      // a flag for each colleague's best run of the week, where it ended (not in the Daily, which is another race)
      const b = this.board;
      this.flags.set((this.daily ? [] : flagsFor(b.weeks, weekOf(), b.me)).map((f) => ({ at: f.at, name: b.name(f.id) })), this.renderer.renderer);
      if (isNewcomer(this, store)) {
        this.lesson = { wait: null, acts: {}, boss: false };
        this.pendingBanner = null; // the first prompt goes where the banner would be
        this.obstacles.script = OPENING.map((s) => ({ ...s }));
      }
      this.obstacles.ease = this.wild.ease;
      const v = this._startPace() * (1 + (CFG.pace3d - 1) * this.rig.blend);
      this.obstacles.startFill(Math.max(40, 2.4 * v + 6));
      return;
    }
    if (m.breathFull) this.charge = 1;
    if (this.stages.current.boss) this._enterStage(this.stages.current);
  }

  /**
   * A mode's run moves into another world (behind the Crystal Rush after a boss): the level settings
   * become that world's, and the sky, ground, scenery, city or volcano, sound and rules follow.
   */
  _switchWorld(world) {
    const lv = (this.level = this.wild ? this.wild.level() : worldLevel(this.modeRun, world));
    if (!this.wild) this._event('world', world); // (a mission of the World Tour's)
    this.env.setBiome(lv.biome, false);
    this.audio.setBiome(lv.biome);
    this.scenery.setBiome(lv.biome);
    this.obstacles.setBiome(lv.biome);
    this.city.reset();
    if (lv.biome === 'city') this.city.prefill();
    this.volcano.setActive(lv.biome === 'volcano');
    this.harbor.setActive(lv.biome === 'harbor');
    this.obstacles.levelTight = lv.tight;
    if (lv.time != null) this.dayT = lv.time;
    else if (this.dayT > 0.45) this.dayT = lv.startT;
    this.env.setTimeOfDay(this.dayT);
    this.bosses.gunship.mat.color.set(GUNSHIP_LIVERY[lv.id] ?? 0xffffff);
    // the swap happens in a flash of dust
    this.flash = 0.45;
    this.flashColor.setRGB(1, 0.92, 0.8);
    this._dustBurst(2, 50, 6);
    if (!this.wild) this.hud.toast(`Entering ${lv.name}`, 1800); // (a Wild Run names it in the banner)
  }

  // ------------------------------------------------------------------ the Wild Run: hearts, powers, choices (rules: WildRun.js)
  /** A fresh Wild Run for a seed, and the level settings of the world it starts in. */
  _newWild(seed) {
    const st = this.progress.stats, d = this.daily;
    const own = d ? { world: d.base.id, daily: { power: d.power.id } } : { runs: st.runs || 0, level: kaijuLevel(st.xp || 0).level, world: this.wildStart };
    this.wild = new WildRun({ seed, trait: this.monster.trait, giant: this.wildGiant || giantOf(weekOf()).id, ...own });
    this.level = this.wild.level();
    this.stages.setLevel(this.level);
  }

  /** What this run's abilities are and what its points are worth: once per run, and after every choice. */
  _applyPowers() {
    const a = (this.abil = {});
    if (this.monster.trait) a[this.monster.trait] = true;
    if (this.wild) for (const p of this.wild.powers) a[p] = true;
    this.runK = this.wild ? this.wild.scoreK : 1;
    this.rageTime = a.rage ? POW.rageTime : CFG.rageTime;
    this.turboK = a.turbo ? POW.turboPace : 1;
  }

  /** The hearts and powers under the score, and the shards around the monster. */
  _showWild(lost = false) {
    this.hud.setWild(this.wild, lost);
    this.powerShards.set(this.wild ? this.wild.powers : null);
  }

  /** A hit in a Wild Run: it takes a heart and the combo, breaks what was hit and leaves a moment of safety. */
  _hurt(hit) {
    const w = this.wild;
    const alive = w.hurt();
    this.lastHit = hit; // (the test tools report what it was)
    this.bossHurt = true;
    this.progress.add('hits');
    this._showWild(true);
    if (!alive) return this._die();
    hit.dead = true;
    this._explode(hit, 0);
    if (this.chain >= 3 && !this.has('iron')) this.hud.comboBroken();
    this._setChain(this.has('iron') ? Math.floor(this.chain / 2) : 0);
    this.graceT = this.hurtT = WILD.hurtTime;
    this.slowT = Math.max(this.slowT, 0.22);
    this.flash = 0.4;
    this.flashColor.setRGB(1, 0.18, 0.08);
    this.rig.shake(0.7);
    this.audio.hit((this.monster.voice ?? 1) * 1.15, this.monster.sound?.roar);
    this._haptic(60);
    this._dustBurst(1.1, 24, 2.6);
    const need = this.obstacles.respond(hit);
    if (!this.sim && (this.progress.stats.runs || 0) < REMIND_RUNS && REMIND.includes(need)) this.remind = need;
    this._popup(w.hearts === 1 ? 'LAST HEART!' : `${w.hearts} HEARTS LEFT`, 1.5, 3.8, 'hurt');
  }

  /** A choice is due: it opens at the first safe moment (on the ground, nothing about to arrive). */
  _tryChoice(realDt) {
    this.choiceDue += realDt;
    if (!this.grounded || this.sandT > 0) return;
    if (this.choiceDue < 3) {
      for (const o of this.obstacles.active) {
        if (!o.dead && !o.reflected && o.x > -3 && (o.x - o.width / 2 - 2.6) / Math.max(1, this.speed + o.vx) < 0.6) return;
      }
    }
    this._openChoice();
  }

  _openChoice() {
    const w = this.wild;
    this.choiceDue = 0;
    this.choice = { cards: w.offer(), t: 0, sel: 0, ready: 0 };
    this.state = 'choice';
    this.dragon.group.visible = true; // (it may be flickering after a hit)
    this.audio.setRotor(0);
    this.audio.setTreads(0);
    if (this.lesson?.wait) { this.lesson.wait = null; this.hud.coach(''); }
    this.audio.ui('open');
    this.hud.setWarnings([]);
    this.hud.showChoice(w, this.choice.cards, this.coarseMQ.matches, (i) => this._choose(i));
  }

  /** Moves the selection (the arrow keys). */
  _moveChoice(d) {
    const c = this.choice;
    c.sel = (c.sel + d + c.cards.length) % c.cards.length;
    this.hud.selectChoice(c.sel);
    this.audio.ui('hover');
  }

  /** Takes card i: its power, then on through this world or into the next one. */
  _choose(i) {
    const c = this.choice, w = this.wild;
    if (this.state !== 'choice' || !c || c.t < WILD.lock || !c.cards[i]) return;
    const card = c.cards[i];
    this.choice = null;
    this.hud.hideChoice();
    this.state = 'running';
    this.last = performance.now();
    w.take(card);
    this._applyPowers();
    this.audio.ui('select');
    this.audio.charged();
    const p = POWER[card.power];
    if (card.power === 'sand') this.sandLeft = 1;
    if (this.has('glass')) { this.rage = this.rageT > 0 ? this.rage : 0; this.rageReady = false; }
    if (card.bonus) {
      const pts = this._pts(card.bonus);
      this.score += pts;
      this.tally.boss += pts;
      this._popup(`+${pts.toLocaleString('en-US')}`, 2, 3.6, 'big');
    }
    if (p) this._event('power');
    this._showWild();
    this.powerShards.burst();
    this.graceT = Math.max(this.graceT, WILD.resumeGrace);
    this.rampT = 0.6;
    if (card.world) this._wildWorld(card.world);
    const name = p ? p.name : 'BONUS POINTS';
    if (card.world) this.hud.banner(`WORLD ${w.depth + 1} · ${name}`, this.level.name, 'clear');
    else this.hud.banner('NEW POWER', name, 'clear');
    if (p) this.hud.toast((this.coarseMQ.matches && p.touch) || p.key, 3200);
  }

  /** The chosen world opens on a short river of crystals, with its first obstacles already in sight behind it. */
  _wildWorld(world) {
    const w = this.wild, o = this.obstacles;
    const st = this.stages.afterBoss(this.dist);
    this._switchWorld(world);
    this.progress.add('worlds');
    this.progress.max('bestWorld', w.depth + 1);
    this._event('reach', w.depth + 1);
    this.sandLeft = 1;
    o.cycle = w.cycle;
    o.ease = w.ease;
    o.spawning = true;
    o.holdSpawns = false;
    this._enterStage(st);
    o.startRush(WILD.rush, this.speed);
    o.rushT = 0;
    o.startFill(o.rushEnd(WILD.rush, this.speed));
  }

  /** Plays today's challenge (from the title or the game-over screen). */
  startDaily() {
    this.audio.init();
    if (!this.setDaily()) return;
    if (this.state === 'title') this._startIntro();
    else { this.overT = 1; this._restart(); }
  }

  /** Your best today: this browser's and the board's. */
  _dailyBest() {
    const [day, score] = String(store.get('dragon.daily', '0:0')).split(':').map(Number);
    return Math.max(day === dayId() ? score || 0 : 0, this.board.myBest('daily'));
  }

  /** The title's Daily card: today's monster, starting power and first world, and your best today. */
  _renderDaily() {
    const d = dailyFor(dayId());
    const $ = (id) => document.getElementById(id);
    if (!$('daily-what')) return;
    for (const m of Object.values(MODES)) {
      const b = this._modeBest(m);
      if ($(`${m.id}-best`)) $(`${m.id}-best`).textContent = b ? `BEST ${b.toLocaleString('en-US')}` : '';
    }
    $('daily-what').textContent = `${d.monster.name} · ${d.power.name}`;
    $('daily-mod').textContent = `Starts in ${d.base.short}, with the same cards for everyone. Today only.`;
    const best = this._dailyBest();
    $('daily-best').textContent = best ? `BEST ${best.toLocaleString('en-US')}` : 'PLAY';
  }

  async init() {
    // load-step timestamps (ms since navigation), for tools/perf.mjs and the ?perf overlay
    this.loadTimes = [];
    const mark = (this._mark = (text) => this.loadTimes.push({ text, t: Math.round(performance.now()) }));
    const step = async (p, text) => { mark(text); this.hud.loading(p, text); await nextFrame(); };
    await step(0.05, 'Warming up the GPU…');
    this.renderer = new Renderer(this.canvas);
    this.renderer.effects = this.effects;
    if (new URLSearchParams(location.search).has('perf')) this.perf = new PerfMonitor(this.renderer);
    const scene = (this.scene = new THREE.Scene());
    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.3, 6000);
    this.rig = new CameraRig(this.camera);
    this.rig.reducedMotion = this.reducedMotion;
    document.body.classList.toggle('reduce-motion', this.reducedMotion);
    this.rig.mode = this.settings.view;
    this.rig.raw = this.rig.blend = this.settings.view === '3d' ? 1 : 0;
    this.rig.intro = 1;

    await step(0.12, 'Raking the sand…');
    const tex = {};
    // procedural textures come from the browser's cache after the first visit (see TexCache)
    const cache = (this.texCache = await new TexCache().open());
    useCache(cache); // textures made later (the monsters built on the title) are cached too
    tex.sand = await cache.textures('sand', () => TX.makeSandTextures());
    await step(0.24, 'Growing dragon scales…');
    tex.scales = await cache.textures('scales', () => TX.makeScaleTextures());
    await step(0.36, 'Weathering rocks…');
    tex.rock = await cache.textures('rock', () => TX.makeRockTextures());
    tex.cactus = await cache.textures('cactus', () => TX.makeCactusTextures());
    tex.brush = await cache.textures('brush', () => TX.makeBrushTexture());
    tex.dot = await cache.textures('dot', () => TX.makeSoftDotTexture());
    tex.footprint = await cache.textures('footprint', () => TX.makeFootprintTexture());
    tex.noise = await cache.textures('noise', () => TX.makeNoiseTexture());
    this.tex = tex;

    await step(0.48, 'Shaping dunes…');
    const qName = this.settings.quality === 'auto' ? AUTO_START : this.settings.quality;
    // the dunes' heights come from the cache after the first visit, like the textures
    this.terrain = new Terrain(tex.sand, QUALITY[qName].terrain, await cache.arrays('terrain', () => Terrain.bake()));
    scene.add(this.terrain.mesh);

    await step(0.58, 'Painting the sky…');
    this.env = new Environment(this.renderer.renderer, scene, tex.noise, await cache.textures('moon', () => TX.makeMoonTexture()));
    this.env.setTimeOfDay(this.dayT);

    await step(0.68, 'Hatching the dragon…');
    this.dragon = new Dragon(tex.scales);
    this.dragons = { kaiju: this.dragon }; // other monsters are built the first time they're picked
    scene.add(this.dragon.group);
    this.dragon.onFootstep = (leg, fx) => this._footstep(leg, fx);

    await step(0.78, 'Planting cacti, rolling out tanks…');
    this.obstacles = new Obstacles(scene, tex);
    this.obstacles.jump = { v: CFG.jumpV, g: CFG.gravity };
    this.obstacles.onFire = (o) => this._tankFired(o);
    this.crystals = new Crystals(scene);
    this.obstacles.crystals = this.crystals;
    this.bosses = { gunship: new Gunship(scene, tex), dreadnought: new Dreadnought(scene), stormwing: new StormBoss(scene), ironhorn: new Ironhorn(scene), serpent: new AuroraSerpent(scene), tidewarden: new Tidewarden(scene), lanternmaw: new Lanternmaw(scene) };
    this.boss = this.bosses.gunship; // the boss of the current (or last) fight
    this.city = new City(scene);
    this.obstacles.city = this.city;
    this.volcano = new Volcano(scene, tex);
    this.obstacles.volcano = this.volcano;
    this.jungle = new Jungle(tex);
    this.obstacles.jungle = this.jungle;
    this.frost = new Frost();
    this.obstacles.frost = this.frost;
    this.harbor = new Harbor(scene);
    this.obstacles.harbor = this.harbor;
    this.hollow = new Hollow();
    this.obstacles.hollow = this.hollow;
    this.obstacles.onMeteor = (o) => this._meteorImpact(o);
    this.obstacles.onPiece = (p) => this._onPiece(p);
    this.debris = new Debris(scene, tex);
    this.blasts = new Blasts(scene, this.tex.noise);
    this.supply = new SupplyDrops(scene);
    this.flags = new Flags(scene); // colleagues' best runs of the week
    this.magnetT = 0;
    // volcano plumes and eruptions are drawn by Blasts (one instanced draw)
    this.volcano.onPuff = (x, y, z, r, life, rise, heat) => this.blasts.puff(x, y, z, r, life, rise, heat);
    this.volcano.onErupt = (x, y, z, s) => this._erupt(x, y, z, s);
    // explosions light up what's around them: one pooled light, present from load at zero (the light
    // set never changes, so no shader ever recompiles for it)
    this.blastLight = new THREE.PointLight(0xff8a3a, 0, 26, 2);
    this.blastLightT = 0;
    this.blastPeak = 0;
    scene.add(this.blastLight);
    // The dragon's glow lights the way after dark: a soft forward beam that picks out what's coming.
    // It always exists (at zero by day) so the shaders compile with it during loading.
    this.dragonLight = new THREE.SpotLight(0xcfe6ff, 0, 42, 0.62, 0.75, 1);
    scene.add(this.dragonLight, this.dragonLight.target);
    this.scenery = new Scenery(scene, this.terrain, tex, { rock: this.obstacles.rockMat, cactus: this.obstacles.cactusMat });

    await step(0.86, 'Stirring up dust…');
    this.dust = new Particles(900, tex.dot);
    this.sparks = new Particles(900, tex.dot, { additive: true });
    scene.add(this.dust.points, this.sparks.points);
    this.beam = new BreathBeam();
    // the Jade Hydra breathes from all three heads: two extra beams (without their own lights)
    this.sideBeams = [new BreathBeam(), new BreathBeam()];
    for (const b of this.sideBeams) scene.add(b.mesh);
    scene.add(this.beam.mesh, this.beam.light);
    this.teeth = new Teeth(scene); // the Rex's Tooth Quake
    this.shards = new Shards(200); // thrown off by the Kaiju's prism beam
    // the other monsters' own attacks in place of the beam (Monsters.js `attack`; Attacks.js): same hits, their own look
    const kit = new AttackKit({
      scene, dust: this.dust, sparks: this.sparks, shards: this.shards, blasts: this.blasts, debris: this.debris,
      light: this.beam.light, // the breath's own light: idle while these attacks fire, so a lightning strike can borrow it
      flash: (k) => { this.flash = Math.max(this.flash, k); this.flashColor.copy(this.breathColor); },
    });
    this.attacks = { tornado: new Tornado(kit), volley: new Volley(kit), stampede: new Stampede(kit), swarm: new Swarm(kit), storm: new Storm(kit) };
    this._atk = { el: 0, len: 0, amt: 0, front: 0, origin: new THREE.Vector3(), mouth: new THREE.Vector3(), speed: 0, time: 0, view: 0 };
    scene.add(this.shards.mesh);
    // the Kaiju's CRYSTAL BURST: a ring of light racing out over the ground
    this.burstRing = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 56).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    }));
    this.burstRing.visible = false;
    this.burstRing.renderOrder = 3;
    scene.add(this.burstRing);
    this.powerShards = new PowerShards(scene); // a glowing shard around the monster for every power taken
    this.contact = new ContactShadows(scene, tex.dot);
    this.footprints = new Footprints(tex.footprint);
    scene.add(this.footprints.mesh);

    this.renderer.setup(scene, this.camera, this.env.light);
    // Auto quality asks for another preset: applied now on menus, or when the current run ends
    this.renderer.onPreset = (name) => {
      if (this._inRun()) this.pendingPreset = name;
      else this._autoPreset(name);
    };
    this._setQuality(this.settings.quality, false);
    // the saved monster (new players: the Pixel Rex) is built now, so its shaders, shadow ones included,
    // compile with everything else instead of in the title's first frame
    if (!this.dragons[this.monster.id]) this._buildMonster(this.monster);

    await step(0.93, 'Compiling shaders…');
    const warm = this.hud.warm();
    await this._prewarm();
    await warm;

    this._bindUI();
    this.selectLevel(this.levelIndex, true);
    // restore the saved skin and monster (selectSkin would switch to the Kaiju, so only mark the swatch)
    this.hud.setSkin(this.skinIndex);
    this.selectMonster(this.monster.id);
    this.setMode('wild');
    this._readChallenge();
    window.addEventListener('hashchange', () => this._readChallenge());
    this.hud.setHi(this.hi);
    this.hud.setScore(0, 0);
    this.hud.setView(this.rig.mode);
    this.hud.setMuted(this.audio.muted);
    this.hud.setMusicOn(this.audio.musicOn);
    window.addEventListener('resize', () => { this.renderer.resize(); this._pausedDrawn = false; });
    // Lifetime stats count during a run; keep them if the tab is hidden or closed mid-run.
    const saveProgress = () => { if (!this.sim) this.progress.save(); };
    window.addEventListener('pagehide', saveProgress);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) { if (this.state !== 'paused') this.audio.setPaused(false); return; }
      saveProgress();
      if (this.state === 'running') this.togglePause(true);
      this.audio.setPaused(true);
    });
    // clicking another window mid-run would otherwise mean an unfair death
    window.addEventListener('blur', () => { if (this.state === 'running' && !this.sim) this.togglePause(true); });
    if (this.lateUnlocks.length) {
      const m = this.lateUnlocks[0];
      setTimeout(() => this.hud.toast(`${m.name} unlocked! Pick it in Monsters.`, 4200), 1200);
    }

    // Opening the audio device can stall the main thread for ~100ms, so do it now (suspended)
    // rather than on the first key press; the first gesture merely resumes it.
    this.audio.init();

    // the company leaderboard lights up when the claude.ai viewer answers (never blocks the game)
    this.board.onChange = () => this._onBoard();
    this.board.connect().catch(() => {});

    await step(1, 'Ready');
    window.__loadTimes = this.loadTimes;
    this.state = 'title';
    this.hud.setMenu(true);
    this.covered = 2; // the canvas still shows the prewarm's jumble of samples: the loading screen stays until the title is drawn
    this._prebuildMonsters();
    this._renderMissions();
    this.hud.show('title', true);
    this.last = performance.now();
    requestAnimationFrame((t) => this._loop(t));
  }

  /**
   * The shadow pass draws each caster with three's own depth material (a variant per kind of object, side
   * and alpha test), which compileAsync never sees, so those programs used to compile one by one in the first
   * frame (~250 ms on a return visit, ~600 ms on a first). Stand-ins with the same kind of object, geometry
   * and depth material compile in parallel with everything else instead, so the shadow pass finds its
   * programs ready (three shares programs by their settings). The stand-ins are never disposed: that would
   * release programs the shadow pass may still need.
   */
  _shadowProxies() {
    const sc = new THREE.Scene();
    const seen = new Set();
    const shadowSide = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
    this.scene.traverse((o) => {
      if (!o.castShadow || !o.isMesh) return;
      for (const m of [].concat(o.material)) {
        if (!m) continue;
        // three gives an alpha-tested (or displaced) material its own depth material, with its map
        const own = (m.map && m.alphaTest > 0) || (m.alphaMap && m.alphaTest > 0) || (m.displacementMap && m.displacementScale !== 0);
        const side = m.shadowSide ?? shadowSide[m.side];
        // (three's shared depth material also takes every caster's map and alpha test, so those count too)
        const key = [o.isSkinnedMesh, o.isInstancedMesh, !!o.instanceColor, !!o.geometry.morphAttributes?.position, !!m.map, !!m.alphaMap, m.alphaTest > 0, own ? m.uuid : '', side, o.customDepthMaterial?.uuid ?? ''].join();
        if (seen.has(key)) continue;
        seen.add(key);
        let dm = o.customDepthMaterial;
        if (!dm) {
          dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side });
          Object.assign(dm, { map: m.map, alphaMap: m.alphaMap, alphaTest: m.alphaTest, displacementMap: m.displacementMap, displacementScale: m.displacementScale, displacementBias: m.displacementBias });
        }
        let p;
        if (o.isSkinnedMesh) { p = new THREE.SkinnedMesh(o.geometry, dm); p.bind(o.skeleton, o.bindMatrix); }
        else if (o.isInstancedMesh) {
          p = new THREE.InstancedMesh(o.geometry, dm, 1);
          if (o.instanceColor) p.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(o.instanceColor.itemSize), o.instanceColor.itemSize);
        } else p = new THREE.Mesh(o.geometry, dm);
        p.frustumCulled = false;
        sc.add(p);
      }
    });
    this._shadowStandIns = sc; // kept (see above)
    return sc;
  }

  async _prewarm() {
    // spawn one of everything so every material/program is compiled before play
    const o = this.obstacles;
    // one sample of every pool type, keyed by type (a new type without a sample is reported)
    const T = {
      cactusS: o._spawnCactus('cactusS', 1), cactusL: o._spawnCactus('cactusL', 1), rock: o._spawnRock(), ptero: o._spawnPtero(12),
      tank: o._spawnTank(12, true), heli: o._spawnHeli(12), shell: o.spawnShell(0, 1), missile: o.spawnMissile(0, 1, 1, 10, 0),
      tower: o._spawnStructure('tower'), fuel: o._spawnStructure('fuel'), hedgehog: o._spawnStructure('hedgehog'), building: o._spawnBuilding(),
      car: o._spawnCar(), lava: o._spawnLava(), meteor: o._spawnMeteor(), artillery: o._spawnArtillery(), pillar: o._spawnPillar(),
      boulder: o._spawnBoulder(12), jeep: o._spawnJeep(12), tree: o._spawnTree(), bog: o._spawnBog(),
      thornpod: o._spawnThornPod(12), vinepod: o._spawnVinePod(), dragonfly: o._spawnDragonfly(12),
      icespike: o._spawnSpikes(), crevasse: o._spawnCrevasse(), pine: o._spawnPine(),
      snowball: o._spawnSnowball(12), icicle: o._spawnIcicle(), snowowl: o._spawnOwl(12),
      crates: o._spawnCrates(), stack: o._spawnStack(), piergap: o._spawnPierGap(), forklift: o._spawnForklift(12), hook: o._spawnHook(), crab: o._spawnCrab(12), gull: o._spawnGull(12),
      puffball: o._spawnPuffballs(), log: o._spawnLog(), shroom: o._spawnShroom(), sporepool: o._spawnSporePool(), toad: o._spawnToad(12), drifter: o._spawnDrifter(12), sporepod: o._spawnSporePod(),
      shock: o.spawnShock(0, 10, 0), beam: o.spawnBeam(0, 1.95, 0), ram: o.spawnRam(0, 10, 0),
    };
    const unwarmed = Object.keys(o.pools).filter((k) => !T[k]);
    if (unwarmed.length) console.warn('prewarm: no sample for', unwarmed.join(', '), '(its shaders will compile mid-run)');
    const temp = Object.values(T);
    temp.forEach((t, i) => t.group.position.set(-2 + i * 2.5, 1, 2));
    for (const k of ['meteor', 'artillery', 'icicle', 'sporepod']) { const u = T[k].model.userData; u.ball.visible = u.crater.visible = true; }
    this.volcano.setActive(true);
    this.harbor.setActive(true);
    this.dragonLight.intensity = 1;
    this.city.setActive(true);
    this.city.update(0, 0, 0, 1);
    this.city.towers.forEach((t, i) => { t.x = 10 + i * 4; });
    this.city.update(0, 0, 0, 1);
    this.city.road.visible = true;
    this.debris.burst(2, 1, 1, 1, 6, 0x888888);
    this.debris.update(0, 0);
    const heli = T.heli.model.userData;
    heli.beam.visible = true;
    const tank = T.tank.model.userData;
    tank.flash.visible = true;
    this.crystals.add(1, 1);
    this.crystals.update(0, 0, this.boxes, 0);
    for (const b of Object.values(this.bosses)) { b.group.visible = true; b.group.position.set(6, 4, 0); }
    const dn = this.bosses.dreadnought;
    dn.beamCore.visible = dn.beamGlow.visible = dn.aimLine.visible = true;
    const sp = this.bosses.serpent;
    sp.beamCore.visible = sp.beamGlow.visible = sp.aimLine.visible = true;
    const tw = this.bosses.tidewarden;
    tw.beamCore.visible = tw.beamGlow.visible = tw.aimLine.visible = true;
    this.beam.mesh.visible = true;
    for (const b of this.sideBeams) b.mesh.visible = true;
    // empty particle systems and decals are skipped by the renderer, so give them something to draw
    this.dust.emit(4, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1);
    this.sparks.emit(4, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1);
    this.shards.emit(4, 1, 0, 0, 0, 0, 1, 1);
    this.burstRing.visible = true;
    this.powerShards.sample();
    this.dust.update(0, 0);
    this.sparks.update(0, 0);
    this.shards.update(0, 0);
    this.footprints.add(4, 0);
    this.footprints.update(0, 0);
    this.env.update(0, this.camera, 0, this.rig.blend);
    // Compile against the composer's HDR target: that is what the scene really renders into, and its
    // program variants (no tone mapping, linear output) differ from the on-screen ones.
    const gl = this.renderer.renderer;
    gl.setRenderTarget(this.renderer.scenePass.target);
    try {
      this._mark('Compiling: programs');
      // The scene and the post-processing shaders compile together (in parallel where the browser can),
      // each against the kind of target it really draws into, so the first frame has nothing left to build.
      const post = this.renderer.postMaterials();
      const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const quadScene = (mats) => {
        const sc = new THREE.Scene();
        const geo = new THREE.PlaneGeometry(2, 2);
        for (const m of mats) sc.add(new THREE.Mesh(geo, m));
        return sc;
      };
      // the shadow pass's depth programs too (stand-ins: see _shadowProxies), with the scene's lights
      const jobs = [gl.compileAsync(this.scene, this.camera), gl.compileAsync(quadScene(post.hdr), cam)];
      // (compiled against the scene's lights without its fog: the shadow pass draws with no fog, and the
      // program keys include it; compileAsync reads the scene synchronously, so the fog is back at once)
      const fog = this.scene.fog;
      this.scene.fog = null;
      try { jobs.push(gl.compileAsync(this._shadowProxies(), this.camera, this.scene)); } finally { this.scene.fog = fog; }
      gl.setRenderTarget(null);
      jobs.push(gl.compileAsync(quadScene(post.screen), cam));
      await Promise.all(jobs);
    } catch { /* compileAsync unsupported: first render compiles instead */ }
    gl.setRenderTarget(null);
    this.rig.update(0.016, { aspect: this.renderer.aspect, dragonY: 0, speed: 0 });
    this._mark(`Compiling: first frame (${gl.info.programs.length} programs before)`);
    this.renderer.render(0, 0);
    this._mark(`Compiling: cleanup (${gl.info.programs.length} after)`);
    heli.beam.visible = false;
    tank.flash.visible = false;
    o.active.length = 0; // the shell and missile registered themselves as active
    temp.forEach((t) => o._release(t));
    this.crystals.clear();
    for (const b of Object.values(this.bosses)) b.reset();
    this.city.reset();
    this.volcano.setActive(false);
    this.harbor.setActive(false);
    this.dragonLight.intensity = 0;
    this.debris.clear();
    this.beam.mesh.visible = false;
    for (const b of this.sideBeams) b.mesh.visible = false;
    this.dust.clear();
    this.sparks.clear();
    this.shards.clear();
    this.burstRing.visible = false;
    this.powerShards.set(null);
    this.footprints.clear();
  }

  _bindUI() {
    const inp = this.input;
    inp.allowUi = () => this.state === 'paused' || !this._inRun();
    // interface sounds: a soft tick when the mouse moves onto a button, a click when one is pressed
    let hovered = null;
    document.addEventListener('pointerover', (e) => {
      const b = e.target.closest?.('button');
      if (b === hovered) return;
      hovered = b;
      if (b && e.pointerType === 'mouse' && !b.classList.contains('tbtn')) this.audio.ui('hover');
    });
    document.addEventListener('click', (e) => {
      const b = e.target.closest?.('button');
      if (b && !b.classList.contains('tbtn')) this.audio.ui('select');
    }, true);
    inp.on('jump', () => this._onJump());
    inp.on('tap', () => this.audio.init());
    inp.on('jumpRelease', () => { if (!this.grounded && this.vy > 0) this.cutPending = true; });
    inp.on('duck', () => { if (this.state === 'title') this.audio.init(); });
    inp.on('breath', () => this._breath());
    inp.on('rage', () => this._triggerRage());
    // in a run → smashes; on a Wild Run's cards → / ← move the selection, and Enter or 1-3 pick
    inp.on('smash', () => (this.state === 'choice' ? this._moveChoice(1) : this._smash()));
    inp.on('prev', () => { if (this.state === 'choice') this._moveChoice(-1); });
    // picking a level (Classic runs, on the title or the game-over screen) starts a run there
    const pick = (i) => {
      this.audio.init();
      if (this.hud.isMonstersOpen() || this._settingsOpen() || this.hud.isBoardOpen() || this.hud.isRevealOpen()) return;
      if (this.state === 'title') {
        this.selectLevel(i, true);
        this._startIntro();
      } else if (this.state === 'over' && this.overT > 0.45) {
        this.selectLevel(i, true);
        this._restart();
      }
    };
    // (number keys only while the classic levels are on screen: 1-3 also pick cards, and a late press must not start a run)
    for (let i = 0; i < LEVELS.length; i++) inp.on(`level${i + 1}`, () => (this.state === 'choice' ? this._choose(i) : this.hud.classicOpen(this.state) && pick(i)));
    this.hud.buildLevels(LEVELS, pick);
    this.hud.onBoardTab = () => this._onBoard();
    inp.on('view', () => this.toggleView());
    inp.on('pause', () => {
      if (this.hud.isRevealOpen()) this.hud.hideReveal();
      else if (this._settingsOpen()) this.toggleSettings(false);
      else if (this.hud.isMonstersOpen()) this.toggleMonsters(false);
      else if (this.hud.isBoardOpen()) this.toggleBoard(false);
      else if (this.state === 'over') this._toTitle(); // Esc from game over: back to the title menu
      else this.togglePause();
    });
    inp.on('mute', () => this.toggleMute());
    inp.on('start', () => (this.state === 'choice' ? this._choose(this.choice.sel) : this._onJump()));
    inp.on('quality', () => this._cycleQuality());
    inp.on('monsters', () => this.toggleMonsters());
    this.hud.buildMonsters(MONSTERS, (id) => this.selectMonster(id), (id) => this.selectMonster(id, true));
    this.hud.buildTrophies(ACHIEVEMENTS);
    inp.on('skin', () => {
      if (this.state !== 'title' && this.state !== 'over') return;
      if (!this.hud.isMonstersOpen()) this.toggleMonsters(true);
      this.selectSkin(this._skinIndexOf(this.monster) + 1);
    });
    this._onSkinPick = (i) => { this.audio.init(); if (this.state === 'title' || this.state === 'over') this.selectSkin(i); };
    this.hud.buildSkins(SKINS, this._onSkinPick);
    this._refreshShop();
    this.hud.onBuy = () => this.buySkin();
    this.hud.bindShop();
    this.hud.onSwap = (i) => this._swapMission(i);
    inp.on('music', () => this.toggleMusic());
    inp.on('board', () => this.toggleBoard());

    const click = (id, fn) => document.getElementById(id).addEventListener('click', (e) => { e.stopPropagation(); fn(); e.currentTarget.blur(); });
    click('btn-view', () => this.toggleView());
    click('btn-sound', () => this.toggleMute());
    click('btn-quality', () => this._cycleQuality());
    click('btn-music', () => this.toggleMusic());
    click('btn-pause', () => this.togglePause());
    click('btn-fullscreen', () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
      else document.exitFullscreen?.();
    });
    click('btn-start', () => this._onJump());
    click('btn-daily', () => this.startDaily());
    click('btn-tour', () => this.startMode('tour'));
    click('btn-rush', () => this.startMode('rush'));
    click('btn-restart', () => this._onJump());
    document.getElementById('gameover').addEventListener('click', (e) => {
      if (e.target.id === 'gameover') this._onJump();
    });
    click('btn-menu-over', () => this._toTitle());
    click('btn-challenge', () => this.hud.copy('btn-challenge', challengeText(this.score)));
    click('btn-results', () => {
      const b = this.board, last = lastWeek(b.weeks, b.stored, weekOf());
      if (last) this.hud.copy('btn-results', resultsText(last, (id) => b.profiles[id]?.name || 'A colleague', weekOf()));
    });
    click('pause-sound', () => this.toggleMute());
    click('pause-music', () => this.toggleMusic());
    click('btn-resume', () => this.togglePause(false));
    click('btn-restart-run', () => this._endFromPause('restart'));
    click('btn-quit', () => this._endFromPause('title'));
    click('btn-settings', () => this.toggleSettings());
    click('btn-settings-pause', () => this.toggleSettings(true));
    click('btn-settings-close', () => this.toggleSettings(false));
    click('btn-tutorial', () => this._playBootcamp());
    document.getElementById('settings').addEventListener('click', (e) => { if (e.target.id === 'settings') this.toggleSettings(false); });
    this._bindSettings();
    click('btn-board', () => this.toggleBoard());
    click('btn-board-more', () => this.toggleBoard(true));
    click('btn-board-close', () => this.toggleBoard(false));
    click('btn-monsters', () => this.toggleMonsters(true));
    click('btn-monsters-over', () => this.toggleMonsters(true));
    click('btn-monsters-close', () => this.toggleMonsters(false));
    document.getElementById('monsters').addEventListener('click', (e) => { if (e.target.id === 'monsters') this.toggleMonsters(false); });
    document.getElementById('board').addEventListener('click', (e) => { if (e.target.id === 'board') this.toggleBoard(false); });
    document.querySelectorAll('[data-act]').forEach((el) => inp.bindButton(el, el.dataset.act));
  }

  // ------------------------------------------------------------------ settings and the pause menu
  _settingsOpen() {
    return !document.getElementById('settings').classList.contains('hidden');
  }

  /** The settings panel; opening it during a run pauses the run. */
  toggleSettings(force) {
    const el = document.getElementById('settings');
    const on = force ?? el.classList.contains('hidden');
    if (on && (this.state === 'running' || this.state === 'intro' || this.state === 'choice')) this.togglePause(true);
    if (on) this._fillSettings();
    el.classList.toggle('hidden', !on);
    this.audio.ui?.(on ? 'open' : 'close');
    if (on) document.getElementById('set-music').focus();
    else if (this.state === 'paused') document.getElementById('btn-resume').focus();
  }

  _fillSettings() {
    const v = this.audio.vol;
    document.getElementById('set-music').value = Math.round(v.music * 100);
    document.getElementById('set-sfx').value = Math.round(v.sfx * 100);
    document.getElementById('set-motion').checked = this.reducedMotion;
    document.getElementById('set-quality').value = this.settings.quality;
    document.getElementById('btn-tutorial').hidden = this._inRun(); // (it starts a run of its own)
  }

  /** Bootcamp, from the settings: a guided stretch, then a classic Desert run. */
  _playBootcamp() {
    if (this.state !== 'title' && this.state !== 'over') return;
    this.audio.init();
    this.toggleSettings(false);
    store.set('dragon.tutorial', 'again');
    this.selectLevel(0, true);
    if (this.state === 'title') this._startIntro();
    else { this.overT = 1; this._restart(); }
  }

  _bindSettings() {
    const $ = (id) => document.getElementById(id);
    for (const key of Object.keys(this.effects)) {
      const input = $('set-' + key);
      input.checked = this.effects[key];
      input.addEventListener('change', () => {
        this.effects[key] = input.checked;
        store.set('dragon.fx.' + key, input.checked ? 'on' : 'off');
        this._applyEffects();
      });
    }
    const sel = $('set-quality');
    for (const q of ['auto', 'veryhigh', 'high', 'medium', 'low', 'verylow']) {
      const o = document.createElement('option');
      o.value = q;
      o.textContent = q === 'auto' ? 'Auto' : qualityLabel(q).replace(/\B\w+/g, (w) => w.toLowerCase());
      sel.append(o);
    }
    sel.addEventListener('change', () => this._setQuality(sel.value, true));
    const vol = () => this.audio.setVolumes($('set-music').value / 100, $('set-sfx').value / 100);
    $('set-music').addEventListener('input', vol);
    $('set-sfx').addEventListener('input', () => { vol(); this.audio.ui?.('select'); });
    $('set-motion').addEventListener('change', (e) => {
      this.reducedMotion = e.target.checked;
      this.rig.reducedMotion = this.reducedMotion;
      document.body.classList.toggle('reduce-motion', this.reducedMotion);
      store.set('dragon.motion', this.reducedMotion ? 'reduce' : 'full');
    });
  }

  /** Pause menu: end the run here (the score so far counts, as at a death), then restart or go to the title. */
  _endFromPause(next) {
    if (this.state !== 'paused') return;
    this.togglePause(false);
    this._recordRun();
    this.state = 'over';
    this.overT = 1;
    if (next === 'restart') this._restart();
    else this._toTitle();
  }

  // ------------------------------------------------------------------ state changes
  _onJump() {
    this.audio.init();
    if (this._settingsOpen() || this.hud.isRevealOpen()) return;
    if (this.hud.isMonstersOpen()) return this.toggleMonsters(false);
    if (this.hud.isBoardOpen()) return this.toggleBoard(false);
    if (this.state === 'title') return this._startIntro();
    if (this.state === 'over') {
      if (this.overT > 0.45) this._restart();
      return;
    }
    if (this.state === 'paused') return this.togglePause(false);
    if (this.state === 'running' || this.state === 'intro') {
      this._act('jump');
      if (this.grounded) this._doJump();
      else if (this.has('flap') && this.airJumps > 0 && this.y > 0.6 && this.state === 'running') this._flap();
      else this.jumpBuf = CFG.jumpBuffer; // pressed a moment early: jump on landing
    }
  }

  _doJump() {
    this.jumpBuf = 0;
    this.vy = CFG.jumpV;
    this.grounded = false;
    this.cutPending = !this.input.jump;
    this.audio.jump();
    this._dustBurst(0.4, 10, 1.2);
  }

  /** WING FLAP (the Hydra): a second jump in mid-air, once per jump. */
  _flap() {
    this.airJumps--;
    this._event('flap');
    this.jumpBuf = 0;
    this.vy = Math.max(this.vy, 0.75 * CFG.jumpV);
    this.cutPending = !this.input.jump;
    this.audio.flutter(1);
    this._dustBurst(0.3, 8, 2.2);
  }

  /** CRYSTAL BURST (the Kaiju): half a charge shatters everything close by, rocks and shells included. */
  _crystalBurst() {
    if (this.stages.cycle === 0) this.feats.breathsLoop1++;
    this._event('burst');
    this.charge -= 0.5;
    let n = 0;
    this.obstacles.inZone(-3, 0, 6, 4.5, (o) => {
      o.dead = true;
      this._explode(o, 15);
      n++;
    });
    if (n) this._setChain(this.chain + n);
    const [r, g, b] = this.skin.beam[0], m = Math.max(r, g, b);
    this.burstRing.material.color.setRGB((r / m) * 2.2, (g / m) * 2.2, (b / m) * 2.2);
    this.burstT = 0.0001;
    this._blast(1.5, 1.2, 1.2);
    this.audio.cannon();
    this._roar(1.2, 1.1);
    this.rig.shake(0.5);
    this._popup(n ? `CRYSTAL BURST ×${n}` : 'CRYSTAL BURST', 2, 3.2, 'close');
  }

  /**
   * SANDFORM (the Dune Golem): the hit that would have ended the run turns it into a cloud of sand instead. It re-forms
   * a moment later; until then obstacles pass through it, with nothing broken and nothing scored. One per stage, and the
   * combo is lost.
   */
  _sandform() {
    this.sandLeft--;
    this.sandSaves++;
    this.sandT = SAND.scatter;
    this.ghostT = SAND.ghost;
    this.dragon.group.visible = false;
    this._setChain(this.has('iron') ? Math.floor(this.chain / 2) : 0);
    this._sandBurst(1);
    this.audio.breath(0.6, 'dust');
    this.audio.land();
    this.rig.shake(0.35);
    this._haptic(35);
    this._popup('SANDFORM!', 1.5, 3.8, 'close');
    this.hud.toast(this.wild ? 'Sandform! The next hit in this world costs a heart' : 'Sandform! The next hit in this stage is real', 1800);
  }

  /** The sand cloud swirls, then the Golem re-forms and flickers while obstacles still pass through it. */
  _updateSand(dt) {
    this.ghostT = Math.max(0, this.ghostT - dt);
    if (this.sandT > 0) {
      this.sandT -= dt;
      const p = this.dragon.group.position;
      for (let i = 0; i < 3; i++) {
        const a = Math.random() * Math.PI * 2;
        this.dust.emit(p.x + Math.cos(a) * 1.4, p.y + 0.6 + Math.random() * 2.2, Math.sin(a) * 0.8, -Math.sin(a) * 3, 0.4 + Math.random(), Math.cos(a) * 2,
          0.5, 0.9, 2.0, 0.66, 0.46, 0.24, 0.7, 2, 0, 1);
      }
      if (this.sandT <= 0) this._sandBurst(-1);
    }
    this.dragon.group.visible = this.sandT <= 0 && (this.ghostT <= 0 || Math.floor(this.ghostT * 14) % 2 === 0);
  }

  /** dir 1: sand bursts out of the Golem, with sparks of the light inside it; -1: it pours back in (re-forming). */
  _sandBurst(dir) {
    const p = this.dragon.group.position;
    for (let i = 0; i < 64; i++) {
      const a = Math.random() * Math.PI * 2, h = 0.3 + Math.random() * 2.6, r = 0.4 + Math.random() * (dir > 0 ? 0.6 : 2.4);
      const v = dir > 0 ? 3 + Math.random() * 5 : -(4 + Math.random() * 3);
      const k = 0.85 + Math.random() * 0.3; // darker ochre than the desert floor, so the cloud reads on sand
      this.dust.emit(p.x + Math.cos(a) * r, p.y + h, Math.sin(a) * r * 0.6, Math.cos(a) * v, dir > 0 ? 1 + Math.random() * 2 : 0.2, Math.sin(a) * v * 0.6,
        dir > 0 ? 1.0 + Math.random() * 0.7 : 0.35, 1.0, dir > 0 ? 3.4 : 1.4, 0.64 * k, 0.44 * k, 0.22 * k, 0.8, dir > 0 ? 2.2 : 0.5, dir > 0 ? -0.5 : 0, 1);
    }
    const [r, g, b] = this.skin.beam[0], m = Math.max(r, g, b);
    for (let i = 0; i < (dir > 0 ? 26 : 12); i++) {
      const a = Math.random() * Math.PI * 2, v = dir > 0 ? 4 + Math.random() * 6 : 2;
      this.sparks.emit(p.x + 0.4, p.y + 1.4 + Math.random(), 0, Math.cos(a) * v, Math.sin(a) * v, (Math.random() - 0.5) * 3,
        0.4 + Math.random() * 0.3, 0.3, 0.05, (r / m) * 2.4, (g / m) * 2.4, (b / m) * 2.4, 1, 1.2, 4, 1);
    }
  }

  /** SONIC DIVE (Storm Wing): the boom on landing shatters smashable things just ahead (not tall ones). */
  _sonicBoom() {
    const before = this.smashes;
    this.obstacles.inZone(-1, 0, 4.5, 2.5, (o) => {
      if (TALL[o.type] || typeof o.smash !== 'number' || o.smash <= 0) return;
      this._smashHit(o);
    });
    if (this.smashes > before) this._event('dive');
    this.rig.shake(0.45);
    this.audio.land();
    this._dustBurst(1.4, 26, 3.2);
    this._blast(1.2, 0.3, 0.7, 0.6);
  }

  _startIntro() {
    this._dropTrySkin();
    this.state = 'intro';
    this.hud.setMenu(false);
    this.introT = 0;
    this.hud.show('title', false);
    this._roar(1.7);
    this.rig.shake(0.35);
    this._resetRun();
    this.pace = 0;
    this.pendingBanner = { t: 0.4, ...this._firstBanner(), kind: '' };
    if (wantsBootcamp(this, store)) this._beginBootcamp();
    else this._monsterTip();
    this.missions.startRun();
    this._modeStart();
  }

  /** A monster was just unlocked: its card full screen, with Play now (pick it and run) or Later. */
  _reveal(m) {
    this.pendingReveal = null;
    this._prebuildMonsters(300); // build it behind its card, so Play now doesn't stall
    const tr = TRAITS[m.trait];
    const line = [m.attackName, tr && tr.name].filter(Boolean).join(' · ');
    this.hud.showReveal(m, line, () => {
      this.hud.hideReveal();
      this.selectMonster(m.id);
      this.overT = 1;
      this._restart();
    }, () => this.hud.hideReveal());
  }

  /**
   * The best reason to go again: whichever is closest of a colleague just ahead, the next monster, a mission, the
   * next Kaiju Level, a look to buy and a trophy. { text, k: how close it is, 0..1 }
   */
  _overWhy() {
    const n = (v) => Math.floor(v).toLocaleString('en-US');
    if (this.challengeWon) return { k: 1, text: `You beat the challenge of ${n(this.challengeWon)}. Send one back!` };
    if (this.challenge && this.wild && !this.daily) return { k: this.score / this.challenge, text: `The challenge of ${n(this.challenge)}: ${n(this.challenge + 1 - Math.floor(this.score))} points to go` };
    const list = [];
    const b = this.board, f = this.level.field, st = this.progress.stats;
    if (b.status === 'ready') {
      const s = Math.floor(this.score), mine = Math.max(s, b.myBest(f));
      const rv = b.rival(f, mine);
      if (rv) list.push({ k: mine / rv.best, text: `${b.name(rv.id)} is ${n(rv.best - mine)} points ahead of ${s >= mine ? 'you' : 'your best'}${f === 'wk' ? ' this week' : ''}` });
    }
    for (const m of MONSTERS) {
      if (this.progress.isUnlocked(m)) continue;
      const p = this.progress.progressOf(m);
      list.push({ k: p.value / p.need, text: `${m.goal.text} and ${m.name} is yours: ${n(p.value)} of ${n(p.need)}` });
    }
    for (const m of this.missions.list()) if (!m.done && !m.isNew && m.need > 1 && m.n > 0) list.push({ k: m.n / m.need, text: `Mission: ${m.text}. You got ${n(m.n)}` });
    const lv = kaijuLevel(st.xp || 0), pw = POWERS.find((p) => p.level === lv.level + 1);
    list.push({ k: lv.into / lv.need, text: `${n(lv.need - lv.into)} XP to Kaiju Level ${lv.level + 1}: ${LEVEL_CRYSTALS} crystals${pw ? ` and a new power, ${pw.name}` : ''}` });
    const looks = MONSTERS.filter((m) => this.progress.isUnlocked(m)).flatMap((m) => m.skins.filter((k) => k.price && !this.progress.owns(k)).map((k) => [m, k])).sort((x, y) => x[1].price - y[1].price);
    if (looks.length) {
      const [m, k] = looks[0], have = this.progress.balance;
      if (have < k.price) list.push({ k: have / k.price, text: `${n(k.price - have)} crystals to go for ${k.name}, a look for the ${m.name}` });
    }
    const near = closestTrophy(this.progress);
    if (near) {
      const p = trophyProgress(this.progress, near);
      list.push({ k: p.value / p.need, text: `Trophy ${near.name}: ${near.desc.toLowerCase()} (${n(p.value)} of ${n(p.need)})` });
    }
    return list.sort((x, y) => y.k - x.k)[0];
  }

  /** Game over: the reason to go again, the way the run went, where the score came from, and what it earned. */
  _overExtra() {
    const t = this.tally;
    const rows = [['Distance', t.distance], ['Smashes', t.smash], ['Close calls', t.close], ['Crystals', t.crystal], ['Burned', t.burn], ['Bosses', t.boss]];
    return { rows, why: this._overWhy(), wild: this.wild, canChallenge: !!this.wild && !this.daily && this.score >= 1, instant: this.reducedMotion || !!this.sim, trophies: (this.newTrophies || []).map((a) => a.name),
      xp: this.xpRun, missions: this.missions.list(), canSwap: this.missions.canSwap() };
  }

  // ------------------------------------------------------------------ missions, Kaiju XP and mastery
  /** Something a mission may count happened. value: how many, or the value reached; type: what it was. */
  _event(name, value = 1, type = null) {
    if (this.bootcamp || this.state === 'title') return; // Bootcamp counts for nothing
    const c = this._mctx;
    c.level = this.level.id;
    c.monster = this.monster.id;
    c.mode = this.daily ? 'daily' : this.modeRun?.id ?? null;
    const done = this.missions.event(name, value, type, c);
    if (!done) return;
    const xp = done.reduce((n, t) => n + TIER_XP[t.tier], 0);
    this.hud.toast(done.length > 1 ? `${done.length} missions complete · +${xp} XP` : `Mission complete · ${done[0].text} · +${xp} XP`, 2800, 1);
    this.audio.charged();
  }

  /**
   * The run is over: Kaiju XP for its distance (1 per 10 distance points), its bosses and worlds, and the missions
   * finished in it (new ones take their places). The monster played earns the same XP as mastery. The looks and the
   * powers this unlocks are listed, and the crystals each new level gives (Progress.balance).
   */
  _payXP(score) {
    this._event('score', score);
    if (this.daily) this._event('daily');
    const st = this.progress.stats;
    const from = st.xp || 0;
    const earnable = MONSTERS.flatMap((m) => m.skins.filter((k) => k.earn && !this.progress.owns(k)).map((k) => [m, k]));
    const runXP = this.wild ? this.wild.xp(this.dist, this.bossesDowned) : Math.floor(this.dist / WILD.xpDist) + WILD.xpBoss * this.bossesDowned;
    this.progress.add('xp', runXP);
    this.progress.add(`m_${this.monster.id}`, runXP);
    const paid = this.missions.payout(this.progress);
    const looks = earnable.filter(([, k]) => this.progress.owns(k)).map(([m, k]) => ({ name: k.name, monster: m.name }));
    const l0 = kaijuLevel(from).level, l1 = kaijuLevel(st.xp).level;
    this.xpRun = { from, to: st.xp, run: runXP, paid, looks, crystals: LEVEL_CRYSTALS * (l1 - l0), powers: POWERS.filter((p) => p.level > l0 && p.level <= l1) };
    if (looks.length) this.audio.music?.stinger('unlock');
  }

  /** The mission list and Kaiju Level on the title card. */
  _renderMissions() {
    this.hud.renderMissions(this.missions.list(), kaijuLevel(this.progress.stats.xp || 0), this.missions.canSwap());
  }

  /** Swaps a mission for a new one (once a day, between runs). */
  _swapMission(i) {
    this.audio.init();
    if (this.state !== 'title' && this.state !== 'over') return;
    if (!this.missions.swap(i, kaijuLevel(this.progress.stats.xp || 0).level)) {
      this.audio.denied();
      this.hud.toast('One mission swap a day: another tomorrow', 2200);
      return;
    }
    this.audio.ui('select');
    this._renderMissions();
    if (this.state === 'over') this.hud.renderOverMissions(this.missions.list(), this.missions.canSwap());
  }

  // ------------------------------------------------------------------ Kaiju Bootcamp
  _beginBootcamp() {
    this.bootcamp = { snap: JSON.parse(JSON.stringify(this.progress.stats)), wait: null, acts: {}, endT: -1 };
    this.obstacles.script = SCRIPT.map((s) => ({ ...s }));
    this.obstacles.nextGap = 26;
    this.pendingBanner = { t: 0.4, sub: 'YOUR FIRST RUN', title: 'KAIJU BOOTCAMP', kind: '' };
  }

  /** An action the player took (Bootcamp checks it against the prompt that is waiting). */
  _act(kind) {
    const bc = this.bootcamp || this.lesson;
    if (bc) bc.acts[kind] = this.time;
  }

  /**
   * Bootcamp (and a newcomer's first run), every frame: prompt the next taught obstacle as it gets close. Bootcamp
   * finishes when its script is done; the first run's last prompt is to fire at the first boss.
   */
  _coach(realDt) {
    if (this.remind && this.graceT <= 0 && this.state === 'running') {
      for (const q of this.obstacles.active) {
        if (q.dead || q.prompt || q.passed || q.x < 10 + 0.6 * this.speed || this.obstacles.respond(q) !== this.remind) continue;
        q.prompt = this.remind;
        this.remind = '';
        this.lesson ||= { wait: null, acts: {}, boss: true };
        break;
      }
    }
    const bc = this.bootcamp || this.lesson;
    if (!bc || this.state !== 'running') return;
    if (this.input.duck) bc.acts.duck = this.time;
    const touch = this.coarseMQ.matches;
    let o = null;
    for (const q of this.obstacles.active) if (q.prompt && !q.coached && !q.dead && !q.passed && (!o || q.x < o.x)) o = q;
    if (o && o.x - o.width / 2 - 2.6 < 6 + 0.35 * this.speed) {
      o.coached = true;
      if (o.script?.charge) this.charge = 1;
      const p = PROMPTS[o.prompt];
      this.hud.coach(touch ? p.touch : p.key, p.sub);
      bc.wait = { o, t: 0, from: this.time, need: ANSWERS[o.prompt] };
    }
    if (this.lesson && !bc.boss && !bc.wait && this.boss.state === 'fight' && this.charge >= 1) {
      bc.boss = true;
      this.hud.coach(touch ? PROMPTS.boss.touch : PROMPTS.boss.key, PROMPTS.boss.sub);
      bc.wait = { o: {}, t: 0, from: this.time, need: ANSWERS.breath };
    }
    const w = bc.wait;
    if (w) {
      w.t += realDt;
      const answered = w.need.some((k) => (bc.acts[k] ?? -1) >= w.from);
      w.slow = w.need.length > 0 && !answered && w.t < COACH_WAIT && !w.o.dead;
      if (!w.slow && (w.o.dead || w.o.passed || w.t > COACH_WAIT + 1.2)) { bc.wait = null; this.hud.coach(''); }
    }
    if (!this.bootcamp) {
      if (bc.boss && !bc.wait && !o) this.lesson = null;
      return;
    }
    if (!this.obstacles.script.length && !this.obstacles.active.some((q) => q.script && !q.dead && !q.passed) && !bc.wait) {
      if (bc.endT < 0) bc.endT = this.time;
      if (this.time - bc.endT > 0.8) this._endBootcamp(true);
    }
  }

  /** Bootcamp is over (done: finished, or abandoned): nothing it scored or collected counts. */
  _endBootcamp(done) {
    const bc = this.bootcamp;
    if (!bc) return;
    this.bootcamp = null;
    this.hud.coach('');
    this.obstacles.script = [];
    this.progress.stats = bc.snap;
    store.set('dragon.tutorial', 'done');
    if (!done) return;
    // the real run starts here, from zero
    this.score = 0;
    this.dist = 0;
    this.tally = { distance: 0, smash: 0, close: 0, crystal: 0, burn: 0, boss: 0 };
    this.chain = 0;
    this.mult = 1;
    this.bestMult = 1;
    this.crystalsRun = 0;
    this.smashes = 0;
    this.breathKills = 0;
    this.perfects = 0;
    this.rage = 0;
    this.charge = CFG.breathStart;
    this.stages.reset();
    this.obstacles.stage = this.stages.current.key;
    this.hud.setScore(0, 0);
    this.hud.setCombo(1, 0);
    this.hud.setRage(0, false, false);
    this.hud.banner('BOOTCAMP COMPLETE', `LEVEL ${this.level.id} · ${this.stages.current.title}`, 'clear');
    this.missions.startRun();
    if (grant(this.progress, 'bootcamp')) {
      this.hud.toast('Trophy earned: Graduate', 2600);
      if (!this.sim) { this.progress.save(); this.board.syncProgress(this.progress.toJSON()); }
    }
    this.audio.music?.stinger('clear');
    this._monsterTip();
  }

  /** One-time hint for a monster that plays differently. */
  _monsterTip() {
    const touch = matchMedia('(pointer: coarse)').matches;
    const who = this.monster.name;
    const tr = TRAITS[this.monster.trait];
    if (tr) this._tip(`trait-${this.monster.trait}`, `${who} · ${tr.name}: ${touch ? tr.touch : tr.key}`);
    if (!this.monster.glide) return;
    this._tip('glide', touch ? `${who}: keep your finger down after a jump to glide. Let go to drop.` : `${who}: keep holding jump after the top of a jump to glide. Let go to drop.`);
  }

  _restart() {
    this.hud.show('over', false);
    this.hud.setMenu(false);
    this.dust.clear();
    this.sparks.clear();
    this.shards.clear();
    this.footprints.clear();
    this.teeth.clear();
    for (const k in this.attacks) this.attacks[k].clear();
    this._resetRun();
    this.pace = this._startPace();
    this.y = 0;
    this.vy = 0;
    this.grounded = true;
    this.timeScale = 1;
    this.state = 'running';
    this.hud.setScore(0, 0);
    this._roar(0.9, 1.15);
    if (wantsBootcamp(this, store)) this._beginBootcamp();
    else this._monsterTip();
    this.missions.startRun();
    this._modeStart();
    if (this.lesson || this.bootcamp) return; // (Bootcamp brings its own)
    const b = this._firstBanner();
    this.hud.banner(b.sub, b.title);
  }

  /** From the game-over screen back to the level picker. */
  _toTitle() {
    if (this.state !== 'over') return;
    this.hud.show('over', false);
    this.dust.clear();
    this.sparks.clear();
    this.shards.clear();
    this.footprints.clear();
    this._resetRun();
    this.pace = 0;
    this.speed = 0;
    this.y = 0;
    this.vy = 0;
    this.grounded = true;
    this.timeScale = 1;
    this.lastRun = null;
    this.state = 'title';
    this.setMode('wild'); // the title always offers the Wild Run (this also leaves the daily, with its featured monster)
    this.hud.setMenu(true);
    this.hud.show('title', true);
    this._renderDaily();
    this._renderMissions();
    if (this.pendingPreset) this._autoPreset(this.pendingPreset);
    this._applyModels();
    this._onBoard();
  }

  _die() {
    this.state = 'dying';
    this.dieT = 0;
    this.flash = 0.55;
    this.flashColor.setRGB(1, 0.18, 0.08);
    this.rig.shake(1.0);
    this.audio.hit(this.monster.voice ?? 1, this.monster.sound?.roar);
    this._dustBurst(1.4, 40, 3);
    if (this.lesson) { this.lesson = null; this.hud.coach(''); }
    this._recordRun();
  }

  /** A run ends: personal best, lifetime stats, unlocks, and the leaderboard post. */
  _recordRun() {
    if (this.bootcamp) { this._endBootcamp(false); this.lastRun = null; return; }
    const s = Math.floor(this.score);
    this.isBest = s > this.hi;
    if (this.isBest) {
      this.hi = s;
      if (this.daily) {
        if (!this.sim) store.set('dragon.daily', `${this.daily.day}:${s}`);
      } else if (this.modeRun) { // (a Wild Run's best is of all time; the week's lives on the board)
        if (!this.sim) store.set(`dragon.hi.${this.modeRun.id}`, String(s));
      } else {
        this.localBests[this.levelIndex] = Math.max(this.localBests[this.levelIndex], s);
        if (!this.sim) store.set(this.level.id === 1 ? 'dragon.hi' : `dragon.hi.${this.level.id}`, String(this.localBests[this.levelIndex]));
      }
      this.hud.setHi(s);
    }
    if (this.daily && (this.progress.stats.lastDaily || 0) < this.daily.day) {
      this.progress.add('dailies');
      this.progress.max('lastDaily', this.daily.day);
    }
    this._mergeRemote();
    const run = (this.lastRun = { score: s, posted: false, seed: this.seed });
    this.progress.add('runs');
    if (this.wild) this.progress.add('wildRuns');
    this.progress.add('playS', Math.round(this.runT));
    this.progress.playedOn(this.runDay);
    const day = stampDay(this.progress.stats, this.runDay);
    this.weekRun = { dealt: this.dealt, lines: day.paid ? [`Day ${day.days} of your week: +${day.paid} crystals`] : [] };
    this.progress.max('bestScore', s);
    if (!this.daily && !this.modeRun) this.progress.max(`bestL${this.level.id}`, s);
    this._payXP(s);
    const unlocked = this.progress.check(MONSTERS);
    const f = this.feats;
    this.newTrophies = checkTrophies(this.progress, {
      score: s, level: this.wild ? 0 : this.level.id, worlds: this.wild ? this.wild.depth + 1 : 0, hits: this.wild?.hits ?? 0, powers: this.wild?.powers.length ?? 0, loops: this.stages.cycle, bestMult: this.bestMult, perfects: this.perfects,
      returns: f.returns, reflectKill: f.reflectKill, parries: f.parries, dreadnoughts: f.dreadnoughts, stormwings: f.stormwings, ironhorns: f.ironhorns, serpents: f.serpents, tidewardens: f.tidewardens, lanternmaws: f.lanternmaws, closeCalls: f.closeCalls,
      loopNoBreath: this.stages.cycle >= 1 && f.breathsLoop1 === 0,
    }).filter((a) => !a.reward); // a monster's own trophy is announced by its reveal
    if (!this.sim) {
      this.progress.save();
      // (the flag stands where the best Wild Run of the week ended: asked before this score is posted)
      const mine = this.board.myBest('wk'), wild = this.wild && !this.daily;
      const best = wild && s > mine ? Math.floor(this.dist) : 0;
      const week = weekOf(this.runDay);
      this.board.syncProgress(this.progress.toJSON(), { week, damage: this.dealt, hp: colossus(this.board.weeks.values(), week).hp, best, score: wild ? Math.max(s, mine) : 0 });
    }
    if (unlocked.length) {
      const m = unlocked[0];
      this.hud.banner('NEW MONSTER UNLOCKED', m.name.toUpperCase(), 'clear');
      this.audio.music?.stinger('unlock');
      this.pendingReveal = this.sim ? null : m; // shown over the game-over screen
    }
    if (this.board.enabled && !this.sim) {
      this.board.submit(this.wild && !this.daily ? ['wk', 'wild'] : this.level.field, s, { view: this.rig.mode, stage: this.stages.number, day: this.daily?.day ?? this.runDay }).then((ok) => {
        run.posted = ok;
        if (this.board.saveError === 'readonly') this.hud.toast("Score not saved: you have view-only access. Ask the game's owner for Contributor access.", 4500);
        else if (this.board.saveError === 'network') this.hud.toast("Couldn't save your score. Check your connection.", 3500);
        if (this.lastRun === run) this._onBoard();
      });
    }
  }

  togglePause(force) {
    const want = force ?? this.state !== 'paused';
    if (want && (this.state === 'running' || this.state === 'choice')) {
      this.pausedFrom = this.state;
      this.state = 'paused';
      this.hud.setPaused(true);
      this.audio.setRotor(0);
      this.audio.setPaused(true);
    } else if (!want && this.state === 'paused') {
      this.state = this.pausedFrom || 'running';
      this.hud.setPaused(false);
      this.audio.setPaused(false);
      this.last = performance.now();
    }
  }

  toggleBoard(force) {
    if (!this.board.enabled) return;
    const want = force ?? !this.hud.isBoardOpen();
    if (want && (this.state === 'running' || this.state === 'choice')) this.togglePause(true);
    if (want !== this.hud.isBoardOpen()) this.audio.ui(want ? 'open' : 'close');
    this.hud.showBoard(want);
    if (want) this._onBoard();
  }

  toggleView() {
    const mode = this.rig.toggle();
    this.hud.setView(mode);
    this.hud.toast(mode === '3d' ? '3D view · faster run' : '2D view · classic pace');
    store.set('dragon.view', mode);
    if (!this.tips.viewTried) { this.tips.viewTried = true; store.set('dragon.tips', JSON.stringify(this.tips)); }
  }

  /**
   * A few seconds into a run in 2D, a hint at the bottom offers the 3D view: in the first three runs, and
   * never again once the player has switched views.
   */
  _viewHint(dt) {
    if (this.tips.viewTried || (this.tips.viewHints || 0) >= 3 || this.rig.mode !== '2d' || this.sim || !(this.viewHintT > 0)) return;
    this.viewHintT -= dt;
    if (this.viewHintT > 0) return;
    if (this.hud.bannerBusy()) { this.viewHintT = 0.5; return; } // a banner is up: try again in a moment
    this.viewHintT = 0; // once per run
    this.tips.viewHints = (this.tips.viewHints || 0) + 1;
    store.set('dragon.tips', JSON.stringify(this.tips));
    this.hud.toast(this.coarseMQ.matches ? 'Tap 3D at the top to see the run in 3D' : 'Press V to switch to the 3D view', 3600);
  }

  /** The monster's breath attack in sentence case, for tips: 'Prism beam', 'Tooth quake'. */
  _attackLabel() {
    const n = this.monster.attackName || 'BREATH';
    return n[0] + n.slice(1).toLowerCase();
  }

  toggleMusic() {
    this.audio.init();
    this.audio.setMusic(!this.audio.musicOn);
    this.hud.setMusicOn(this.audio.musicOn);
    this.hud.toast(this.audio.musicOn ? 'Music on' : 'Music off · sound effects stay on', 1600);
  }

  toggleMute() {
    this.audio.init();
    this.audio.setMuted(!this.audio.muted);
    this.hud.setMuted(this.audio.muted);
  }

  _cycleQuality() {
    const order = ['auto', 'veryhigh', 'high', 'medium', 'low', 'verylow'];
    const next = order[(order.indexOf(this.settings.quality) + 1) % order.length];
    this._setQuality(next, true);
  }

  _setQuality(mode, announce) {
    this.settings.quality = mode;
    store.set('dragon.quality', mode);
    const name = mode === 'auto' ? AUTO_START : mode;
    this.renderer.scale = mode === 'auto' ? this.renderer.scale : 1;
    this.renderer.setQuality(name);
    this._applyQualityContent(name);
    const label = mode === 'auto' ? `AUTO · ${qualityLabel(name)}` : qualityLabel(mode);
    this.hud.setQuality(label);
    if (announce) this.hud.toast(`Graphics: ${label}`);
  }

  _autoPreset(name) {
    this.pendingPreset = null;
    if (this.settings.quality !== 'auto' || name === this.renderer.qualityName) return;
    this.renderer.applyPreset(name);
    this._applyQualityContent(name);
    this.hud.setQuality(`AUTO · ${qualityLabel(name)}`);
  }

  _applyEffects() {
    const fx = this.effects;
    this.rig.shakeEnabled = fx.shake;
    if (!fx.shake) this.rig.shakeAmp = 0;
    this.dust.enabled = this.sparks.enabled = fx.particles;
    if (!fx.particles) { this.dust.clear(); this.sparks.clear(); }
    this.renderer.applyEffects();
    this._pausedDrawn = false;
  }

  _applyQualityContent(name) {
    this._applyEffects();
    const q = QUALITY[name];
    this.scenery.setDensity(q.density);
    if (Math.round(800 / this.terrain.cell) !== q.terrain) this.terrain.setResolution(q.terrain);
    this.env.shadowReach = q.reach || 1;
    // texture filtering: the textures made at 8x get the preset's level (16x on Very High), others keep theirs
    const aniso = Math.min(q.aniso || 8, this.renderer.renderer.capabilities.getMaxAnisotropy());
    for (const v of Object.values(this.tex)) {
      for (const t of v?.isTexture ? [v] : Object.values(v || {})) {
        if (!t?.isTexture) continue;
        t.userData.aniso0 ??= t.anisotropy;
        const want = t.userData.aniso0 >= 8 ? Math.max(aniso, 1) : t.userData.aniso0;
        if (t.anisotropy !== want) { t.anisotropy = want; t.needsUpdate = true; }
      }
    }
    this.wantModels = q.models || 'std';
    this._applyModels();
  }

  /**
   * Swaps the monster models to the preset's detail level (the detailed Kaiju, Hydra and Moth Queen on Very High). Only on menus:
   * a change during a run waits for it to end. The new model's shaders compile in the background.
   */
  _applyModels() {
    const want = this.wantModels || 'std';
    if ((this.modelDetail || 'std') === want || !this.dragons) return;
    if (this._inRun()) return;
    this.modelDetail = want;
    for (const id of Object.keys(this.dragons)) {
      const old = this.dragons[id];
      if (!(old instanceof Moth) && !(old instanceof Dragon && HD_VARIANTS.has(old.variant))) continue; // the Rex has no detailed model
      const d = this._buildMonster(MONSTERS.find((x) => x.id === id));
      d.group.position.copy(old.group.position);
      d.group.visible = old.group.visible;
      this.scene.remove(old.group);
      // a background compile may still be waiting on the old materials: free them once it has finished
      Promise.allSettled([...(this.compiles || [])]).then(() => old.dispose());
      if (this.dragon === old) { this.dragon = d; this._applyLook(); }
    }
    if (this.state !== 'loading') this._compileScene(); // (while loading, the loader's prewarm compiles it)
  }

  /** Compiles the scene's shaders in the background, for the target the scene draws into. */
  _compileScene() {
    const gl = this.renderer.renderer;
    gl.setRenderTarget(this.renderer.scenePass.target);
    const p = gl.compileAsync(this.scene, this.camera).catch(() => {});
    gl.setRenderTarget(null);
    (this.compiles ||= new Set()).add(p);
    p.then(() => this.compiles.delete(p));
    return p;
  }

  // ------------------------------------------------------------------ the week (game/Week.js)
  /** Pays the Colossus's rewards that you took part in, once each, and says so. */
  _payWeek() {
    const b = this.board;
    if (this.sim || !b.weeksReady || !b.mineRead || b.readOnly || (this.state !== 'title' && this.state !== 'over' && this.state !== 'dying')) return;
    const raws = [...b.weeks.values()];
    const { last, now } = payColossus(this.progress.stats, b.weeks.get(b.me), raws, weekOf());
    if (!last && !now) return;
    this.progress.save();
    b.syncProgress(this.progress.toJSON());
    this._refreshShop();
    const lines = [];
    if (last) lines.push(`Last week's Colossus: +${last} crystals`);
    if (now) lines.push(`The Colossus is ${Math.round(100 * WEEK.marks[colossus(raws, weekOf()).marks - 1])}% down: +${now} crystals`);
    if (this.state === 'title') this.hud.toast(lines.join(' · '), 4200, 1);
    else this.weekRun?.lines.push(...lines);
  }

  /** The Colossus, the week card and the news since the last visit, on the title and after a run. */
  _renderWeek() {
    if (this.state === 'running' || this.state === 'choice' || this.state === 'paused') return; // (neither screen is up)
    const b = this.board, week = weekOf(), over = this.state === 'over' || this.state === 'dying';
    const c = b.weeksReady ? colossus(b.weeks.values(), week) : null;
    const card = stamps(this.progress.stats, week);
    if (c) {
      let before = null;
      try { before = JSON.parse(store.get('dragon.seen', 'null')); } catch { /* as on a first visit */ }
      const { news, seen } = newsSince(before, { week, rows: b.rows('wk'), me: b.me, mine: b.myBest('wk'), share: c.share });
      if (this.weekNews === undefined) this.weekNews = news; // this visit's news stay until a run is played
      if (!this.sim) store.set('dragon.seen', JSON.stringify(seen));
    }
    if (over) this.weekNews = null;
    this.hud.setResults(b.isOwner && b.weeksReady && !!lastWeek(b.weeks, b.stored, week));
    this.hud.setWeek({ c, next: c && nextMark(c), card, today: (today() + 3) % 7, day: nextDay(card.filter(Boolean).length), news: this._weekNews(), run: over ? this.weekRun : null });
  }

  _weekNews() {
    const n = this.weekNews, b = this.board;
    if (!n) return '';
    if (n.week) return 'A new week: a fresh Colossus, an empty board and a new card.';
    const out = [];
    const who = n.passed.map((id) => b.name(id));
    if (who.length) out.push(`${who.length > 2 ? `${who[0]} and ${who.length - 1} others` : who.join(' and ')} passed you.`);
    if (n.to - n.from >= 0.01) out.push(`The Colossus went from ${Math.floor(100 * n.from)}% to ${Math.floor(100 * n.to)}% down.`);
    return out.join(' ');
  }

  // ------------------------------------------------------------------ leaderboard
  /**
   * Takes in what your other devices wrote to your row, also while this page stays open: what this page writes later is
   * the whole of your progress, so it must never be older than the row. True if anything was new.
   */
  _mergeRemote() {
    const p = this.board.remoteProgress;
    if (!p || p === this._merged) return false;
    this._merged = p;
    return this.progress.merge(p);
  }

  _onBoard() {
    const b = this.board;
    if (b.isOwner && this.state !== 'loading') this._prebuildMonsters(1000); // the owner can preview every monster
    if (this.state !== 'running' && this.state !== 'choice' && this.state !== 'paused' && this._mergeRemote()) {
      this.progress.check(MONSTERS);
      this.progress.save();
      this.hud.renderMonsters(this.progress, this.monster.id, b.isOwner);
      this.hud.renderTrophies(this.progress, (t) => trophyProgress(this.progress, t));
      this._refreshShop();
      if (this.state === 'title') {
        this._renderMissions();
        if (this.modeRun?.wild) this.setMode('wild'); // (where the next run starts depends on the runs so far)
      }
    }
    // your best on each level is the higher of this browser's and the board's (and counts for the per-level best stats)
    const bests = LEVELS.map((lv, i) => Math.max(this.localBests[i], b.myBest(lv.field)));
    if (LEVELS.some((lv, i) => bests[i] > (this.progress.stats[`bestL${lv.id}`] || 0))) {
      LEVELS.forEach((lv, i) => this.progress.max(`bestL${lv.id}`, bests[i]));
      const fresh = this.progress.check(MONSTERS);
      if (!this.sim) this.progress.save();
      if (fresh.length) this.hud.toast(`${fresh[0].name} unlocked! Pick it in Monsters.`, 4200);
      this.hud.renderMonsters(this.progress, this.monster.id, b.isOwner);
    }
    this._renderDaily();
    this._payWeek();
    this._renderWeek();
    this.hud.setNewcomer(this.state !== 'over' && this.state !== 'dying' && isNewcomer(this, store));
    if (this.daily || this.modeRun) {
      const db = this.daily ? this._dailyBest() : this._modeBest(this.modeRun);
      if (db > this.hi && this.state !== 'running') { this.hi = db; this.hud.setHi(db); }
    } else if (bests[this.levelIndex] > this.hi && this.state !== 'running') {
      this.hi = bests[this.levelIndex];
      this.hud.setHi(this.hi);
    }
    this.hud.setLevel(this.daily || this.modeRun ? -1 : this.levelIndex, bests, this._modeBest(MODES.wild));
    this.hud.renderBoards(b, this.level, this.state === 'over' || this.state === 'dying' ? this.lastRun : null);
  }

  /** The challenge in the page's address (a link ending in #beat-12340), unless this browser already beat it. */
  _readChallenge() {
    const n = challengeIn(location.hash);
    this.challenge = n && store.get('dragon.beat') !== String(n) ? n : 0;
    this.hud.setChallenge(this.challenge);
  }

  /** Live rival chip during a run (a challenge comes first), and a cheer when it or a colleague is overtaken. */
  _updateRival(realDt) {
    const b = this.board;
    const f = this.level.field;
    this.passToastT -= realDt;
    let goal = this.wild && !this.daily ? this.challenge : 0;
    if (goal && Math.floor(this.score) > goal) {
      this.challengeWon = goal;
      this.challenge = goal = 0;
      if (!this.sim) store.set('dragon.beat', String(this.challengeWon));
      this.hud.setChallenge(0);
      this.passToastT = 2.6;
      this.hud.toast(`Challenge beaten: ${this.challengeWon.toLocaleString('en-US')}`, 2600, 1);
      this.audio.passed();
    }
    if (b.status !== 'ready' || !b.rows(f).some((r) => r.id !== b.me)) return this.hud.setRival(b, null, false, goal);
    const rv = b.rival(f, this.score);
    const prev = this.rivalRow;
    if (prev && rv?.id !== prev.id && this.score > prev.best && this.passToastT <= 0) {
      this.passToastT = 1.4;
      this.hud.toast(`You passed ${b.name(prev.id)} · now #${b.rankOf(f, this.score)}`, 1800);
      this.audio.passed();
    }
    this.rivalRow = rv;
    this.hud.setRival(b, rv, !rv, goal);
  }

  /** Soft contact patches under the monster (smaller as it leaves the ground) and what stands on the track. */
  _contactShadows() {
    const cs = this.contact;
    cs.begin();
    cs.add(-0.1, 0, 2.8 * this.skin.hitX, 1.7, 1 - Math.min(1, Math.max(0, this.y) / 3.5));
    for (const o of this.obstacles.active) {
      if (o.dead || o.y > 0.3 || !o.group || o.type === 'lava' || o.type === 'meteor' || o.type === 'artillery' || o.type === 'icicle' || o.type === 'bog' || o.type === 'crevasse' || o.type === 'piergap' || o.type === 'sporepool' || o.type === 'sporepod') continue;
      const p = o.group.position;
      if (p.x < -20 || p.x > 120) continue;
      cs.add(p.x, p.z, o.width * 1.3, Math.min(3, Math.max(1.1, o.width * 0.8)));
    }
    cs.end();
  }

  // ------------------------------------------------------------------ gameplay helpers
  _breath() {
    this._act('breath');
    if (this.state !== 'running' || this.breathT > 0) return;
    // the Kaiju's CRYSTAL BURST: duck + breath with the meter half full (a full meter always fires the beam)
    if (this.has('burst') && this.input.duck && this.charge >= 0.5 && this.charge < 1) { this._crystalBurst(); return; }
    this.breathKills = 0;
    if (this.charge < 1) {
      // tell the player why nothing happened instead of silently ignoring the key
      this.audio.denied();
      this.hud.chargeDenied();
      this.hud.toast(`${this._attackLabel()} charging · ${Math.floor(this.charge * 100)}%`, 1100);
      return;
    }
    this.charge = 0;
    this.breathDur = (this.has('scale') ? BREATH_TIME.scale : CFG.breathTime) * (this.has('deep') ? POW.deep : 1);
    if (this.stages.cycle === 0) this.feats.breathsLoop1++;
    this._event('breath');
    this.breathT = this.breathDur;
    this.bossHitThisBreath = false;
    this.audio.breath(this.breathDur, this.monster.sound?.breath);
    this._roar(1.1, 0.85);
    this.rig.shake(0.5);
    this.flash = 0.1;
    this.flashColor.setRGB(0.25, 0.6, 1.0);
    if (this.monster.attack === 'teeth') {
      // where the next row of teeth comes up: just ahead of the jaws (ground x, scrolls with the world)
      this.toothX = this.dragon.getMouthWorld(this._mouth).x + 1.4;
      this.flashColor.setRGB(0.9, 0.75, 0.5);
      this.rig.shake(0.8);
    }
    const fx = this.attacks[this.monster.attack];
    if (fx) {
      fx.start(this._attackCtx(0, 0, 0));
      this.flashColor.copy(this.breathColor);
      if (fx === this.attacks.tornado) this.rig.shake(0.9);
    }
  }

  _smash() {
    if (this.state !== 'running' || this.smashT > 0 || this.smashCool > 0) return;
    this._act('smash');
    this.smashT = CFG.smashTime;
    this.smashHit = false;
    this.audio.swing();
    // how close each target is right now: pressed at the last instant, the bite is PERFECT
    const mx = this.dragon.getMouthWorld(this._mouth).x;
    for (const o of this.obstacles.active) {
      const lead = o.x - o.width / 2 - mx;
      o.smashLead = lead > -2 && lead < 6 ? lead : null;
    }
  }

  /** A short vibration on phones (skipped when motion is reduced). */
  _haptic(ms) {
    if (this.reducedMotion || !this.coarseMQ.matches) return;
    try { navigator.vibrate?.(ms); } catch { /* not allowed */ }
  }

  /** Ducking just started: threats about to pass overhead make it a late (honest) close call. */
  _markLateDucks() {
    const v = Math.max(1, this.speed);
    for (const o of this.obstacles.active) {
      if (o.dead || this.obstacles.respond(o) !== 'duck') continue;
      const t = (o.x - o.width / 2 - 2.6) / (v + o.vx);
      if (t < CFG.lateDuck) o.lateDuck = true;
    }
  }

  /** The jaws met something: break it, bat it back, or clang off it. */
  _smashHit(o) {
    if (o.smash === 'parry') return this._parry(o);
    if (o.smash === 'reflect') {
      this.obstacles.reflect(o, this.speed);
      this.smashHit = true;
      this.hitStopT = CFG.hitStop;
      this.audio.reflect();
      this.rig.shake(0.2);
      this._popup('REFLECT!', o.x, o.y + 1.2, 'close');
      this._setChain(this.chain + 2);
      this._event('reflect');
      return;
    }
    // SKULL BASH (Ramhead): rocks and steel barriers break too
    const value = o.smash || (this.has('bash') && BASH.breaks[o.type]) || 0;
    if (!value) {
      if (o.clanged || SILENT[o.type]) return;
      o.clanged = true;
      this.audio.clang();
      for (let i = 0; i < 10; i++) this.sparks.emit(o.x - o.width / 2, 0.6 + Math.random(), 0, -3 - Math.random() * 4, Math.random() * 4, (Math.random() - 0.5) * 3, 0.25, 0.2, 0.03, 1.6, 1.3, 0.9, 1, 1, 9, 1);
      this._tip('solid', 'Too solid to smash. Jump it!');
      return;
    }
    o.dead = true;
    this.smashHit = true;
    this.smashes++;
    this.dealt += WEEK.smash;
    this.progress.add('smashes');
    this.crystals.release(o.uid); // crystals over it fly to you instead of breaking the chain
    // mastery: last-instant timing, smashes in quick succession, biting a flyer out of the air
    const perfect = o.smashLead != null && o.smashLead < CFG.perfectLead;
    this.streak = this.time - this.streakT < CFG.smashStreak ? this.streak + 1 : 1;
    this.streakT = this.time;
    const sky = !this.grounded && this.obstacles.flies(o);
    const bonus = Math.min(2, (perfect ? 2 : 1) * (this.streak >= 3 ? 1.5 : this.streak === 2 ? 1.25 : 1) * (sky ? 1.5 : 1));
    const pts = this._pts(value * bonus);
    this.score += pts;
    this.tally.smash += pts;
    this._setChain(this.chain + (perfect ? 2 : 1));
    this._addRage(CFG.smashRage / this.level.rageCrystals);
    const label = o.jam > 1 ? `TRAFFIC JAM ×${o.jam}` : perfect ? 'PERFECT' : sky ? 'SKY BITE' : this.streak >= 3 ? 'TRIPLE SMASH' : this.streak === 2 ? 'DOUBLE SMASH' : 'SMASH';
    this._popup(`${label} +${pts}`, o.x, o.y + (o.tall ? 4.2 : 2.2), perfect || sky || this.streak >= 2 ? 'close' : 'kill');
    if (perfect) this.perfects++;
    this._event('smash', 1, o.type);
    if (perfect) this._event('perfect');
    if (sky) this._event('sky');
    this.hitStopT = perfect ? CFG.hitStop * 1.8 : CFG.hitStop;
    this.rig.punch(perfect ? 1 : 0.5);
    this._haptic(perfect ? 25 : 14);
    this._debris(o);
    if (o.type === 'hedgehog') this.audio.clang();
    if (o.type === 'fuel' || o.type === 'tank' || o.type === 'jeep') this._blast(o.x, o.y + 1, o.type === 'fuel' ? 1.8 : 1);
    else {
      this.audio.crunch(o.tall ? 1.6 : 0.8);
      if (o.type === 'building') this.audio.glass();
      this.rig.shake(o.tall ? 0.4 : 0.15);
      for (let i = 0; i < (o.tall ? 26 : 10); i++) {
        const a = Math.random() * Math.PI * 2;
        this.dust.emit(o.x + (Math.random() - 0.5) * o.width, Math.random() * (o.tall ? 3 : 1), (Math.random() - 0.5),
          Math.cos(a) * 3, 1 + Math.random() * 2, Math.sin(a) * 2, 1 + Math.random(), 0.8, o.tall ? 4 : 2.5, 0.55, 0.5, 0.45, 0.5, 2, -0.2, 1);
      }
    }
  }

  /** The Dreadnought's ram met the jaws (or Kaiju Rage): it is knocked back and takes a hit point. */
  _parry(o) {
    o.dead = true;
    this.smashHit = true;
    this.hitStopT = CFG.hitStop * 1.8;
    this.audio.clang();
    this.audio.crunch(1.4);
    this.rig.shake(0.5);
    this.rig.punch(1);
    this._haptic(30);
    this._popup('PARRY!', o.x, 4.4, 'close');
    this.feats.parries++;
    this._event('parry');
    this._setChain(this.chain + 2);
    for (let i = 0; i < 18; i++) this.sparks.emit(o.x - 1, 0.8 + Math.random() * 2.4, (Math.random() - 0.5), -3 - Math.random() * 5, Math.random() * 5, (Math.random() - 0.5) * 4, 0.3, 0.25, 0.05, 1.8, 1.3, 0.7, 1, 1.2, 12, 1);
    this._bossHit('parry');
  }

  /** The breath attack's state for its effect (Attacks.js), in a reused object. */
  _attackCtx(el, len, amt) {
    const a = this._atk;
    this.dragon.getMouthWorld(a.mouth);
    if (this.dragon.getAttackWorld) this.dragon.getAttackWorld(a.origin); else a.origin.copy(a.mouth);
    a.el = el; a.len = len; a.amt = amt; a.front = a.mouth.x + len; a.speed = this.speed; a.time = this.time; a.view = this.rig.blend; a.dragon = this.dragon;
    return a;
  }

  /** The colour of an obstacle's wreck (the chunks _debris throws: keep the two in step), as a reused colour. */
  _wreckColor(o) {
    const c = {
      tank: 0x6f6448, heli: 0x56603f, ptero: 0x6b4a36, tower: 0x7a5a3c, fuel: 0xd0cbbd, building: 0xc9bba4, car: 0x8a8f96, rock: 0x8a5f45, boulder: 0x8a5f45,
      jeep: 0x5b6236, tree: 0x5e4632, thornpod: 0x5e5a24, vinepod: 0xc4521c, dragonfly: 0x2a8f8a, cactusS: 0x4f7a3a, cactusL: 0x4f7a3a,
      icespike: 0xbfe6ff, pine: 0x24412f, snowball: 0xf2f6fc, snowowl: 0x6c7484,
      crates: 0xa87a4a, stack: 0xa8432c, forklift: 0xe2b023, hook: 0x9a7048, crab: 0xc8502a, gull: 0xe8ecf0,
      puffball: 0xd8d0c0, log: 0x3a2a1c, shroom: 0xd8d0c0, toad: 0x2a3a22, drifter: 0xa070ff,
    }[o.type] ?? 0x888888;
    return (this._wreck ||= new THREE.Color()).setHex(c);
  }

  /** Chunks flying off a broken obstacle, in its own colours. */
  _debris(o) {
    const DEB = {
      cactusS: [0x4f7a3a, 8, 0.22], cactusL: [0x4f7a3a, 12, 0.26], tank: [0x6f6448, 16, 0.32], heli: [0x56603f, 12, 0.26],
      ptero: [0x6b4a36, 8, 0.2], tower: [0x7a5a3c, 18, 0.3], fuel: [0xd0cbbd, 16, 0.34], building: [0xc9bba4, 28, 0.45],
      car: [0x8a8f96, 12, 0.26], rock: [0x8a5f45, 12, 0.3], hedgehog: [0x55595e, 6, 0.2], shell: [0x553322, 3, 0.1], missile: [0xbbbbbb, 4, 0.12],
      boulder: [0x8a5f45, 14, 0.32], jeep: [0x5b6236, 14, 0.28], tree: [0x5e4632, 14, 0.34],
      icespike: [0xbfe6ff, 12, 0.18], pine: [0x24412f, 14, 0.32], snowball: [0xf2f6fc, 16, 0.28], snowowl: [0x6c7484, 10, 0.18],
      thornpod: [0x5e5a24, 12, 0.24], vinepod: [0xc4521c, 10, 0.2], dragonfly: [0x2a8f8a, 8, 0.16],
      crates: [0xa87a4a, 12, 0.2], stack: [0xa8432c, 26, 0.42], forklift: [0xe2b023, 14, 0.26], hook: [0x9a7048, 10, 0.2], crab: [0xc8502a, 12, 0.22], gull: [0xe8ecf0, 8, 0.16],
      puffball: [0xd8d0c0, 10, 0.18], log: [0x3a2a1c, 12, 0.26], shroom: [0xd8d0c0, 14, 0.3], toad: [0x2a3a22, 10, 0.2], drifter: [0xa070ff, 8, 0.14],
    };
    const [c, n, s] = DEB[o.type] || [0x888888, 8, 0.25];
    const h = o.tall ? (o.type === 'building' ? 4.2 : 3.5) : 1.2;
    this.debris.burst(o.x, o.y, o.width, h, n, c, s, o.tall ? 1.25 : 1);
    if (o.type === 'building') this.debris.burst(o.x, o.y, o.width, h, 8, 0x1a242e, 0.22);
    if (o.type === 'tree') this.debris.burst(o.x, o.y + 3, o.width * 2, 2.5, 14, 0x3d6e22, 0.26); // leaves from the crown
    if (o.type === 'pine') this.debris.burst(o.x, o.y + 2.5, o.width * 2, 2.5, 16, 0xeef3fa, 0.2); // snow off the branches
    if (o.type === 'stack') this.debris.burst(o.x, o.y + 1.5, o.width, 3, 14, 0x2f7f86, 0.36); // the other containers' paint
    if (o.type === 'shroom') this.debris.burst(o.x, o.y + 3.5, o.width * 2, 2, 14, 0x3fe8ff, 0.2); // bits of the glowing cap
    if (o.type === 'puffball') for (let i = 0; i < 10; i++) this.dust.emit(o.x + (Math.random() - 0.5), 0.5, (Math.random() - 0.5), (Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 2, 0.9, 0.6, 2.2, 0.5, 0.75, 0.8, 0.6, 2, 0.3, 1); // a puff of spores
  }

  _tip(key, text) {
    if (this.tips[key]) return;
    this.tips[key] = true;
    store.set('dragon.tips', JSON.stringify(this.tips));
    this.hud.toast(text, 2800);
  }

  /** One-time hints the first time each kind of threat shows up. */
  _checkTips() {
    if (this.tips.tall && this.tips.smash && this.tips.reflect) return;
    const touch = this.coarseMQ.matches;
    for (const o of this.obstacles.active) {
      if (o.dead || o.reflected || o.x < 2) continue;
      if (o.tall && o.x < 30) this._tip('tall', touch ? 'Too tall to jump! Tap the claw to SMASH it.' : 'Too tall to jump! SMASH it (→) or burn it (F).');
      else if (typeof o.smash === 'number' && o.smash > 0 && !o.tall && o.x < 24 && !this.smashes) {
        this._tip('smash', touch ? 'Tap the claw to SMASH it!' : 'Press → or D to SMASH it!');
      } else if (o.type === 'missile' && this.boss.active) this._tip('reflect', `Smash a missile just before it hits to bat it back at the ${this.boss.noun}!`);
    }
  }

  _toScreen(x, y, z = 0) {
    const v = this._v.set(x, y, z).project(this.camera);
    const p = this._scr;
    p.x = ((v.x + 1) / 2) * window.innerWidth;
    p.y = ((1 - v.y) / 2) * window.innerHeight;
    p.behind = v.z > 1;
    return p;
  }

  _popup(text, x, y, kind) {
    const p = this._toScreen(x, y);
    if (!p.behind) this.hud.popup(text, p.x, p.y, kind);
  }

  _setChain(c) {
    this.chain = c;
    const tiers = CFG.multTiers;
    let m = 1;
    while (m <= tiers.length && c >= tiers[m - 1]) m++;
    const up = m > this.mult;
    if (up) {
      this.audio.multUp(m);
      this.hud.toast(`×${m} combo`, 900);
    }
    this.mult = m;
    if (up) this._event('mult', m);
    this.bestMult = Math.max(this.bestMult, m);
    const lo = m > 1 ? tiers[m - 2] : 0;
    const hi = tiers[m - 1];
    this.hud.setCombo(m, hi ? (c - lo) / (hi - lo) : 1);
  }

  /** The rage meter fills; when full it waits for the player (R / G, or the rage button on touch). */
  _addRage(v) {
    if (this.rageT > 0 || this.rageReady || this.has('glass')) return;
    this.rage = Math.min(1, this.rage + (this.has('fuse') ? POW.fuse * v : v));
    if (this.rage >= 1 && this.state === 'running') {
      this.rageReady = true;
      this.audio.charged();
      this._tip('rage', this.coarseMQ.matches ? 'KAIJU RAGE ready: tap the rage button when you need it!' : 'KAIJU RAGE ready: press R when you need it!');
    }
  }

  /** Unleashes a full rage meter. */
  _triggerRage() {
    if (!this.rageReady || this.state !== 'running') return;
    this.rageReady = false;
    this._startRage();
  }

  _startRage() {
    this.progress.add('rages');
    this._event('rage');
    this.rageT = this.rageTime;
    this.hud.banner('', 'KAIJU RAGE!', 'rage');
    this._roar(1.5, 0.75);
    this.rig.shake(0.7);
    this.flash = 0.3;
    this.flashColor.setRGB(1, 0.35, 0.08);
  }

  _pickCrystal(c) {
    this.crystalsRun++;
    this.progress.add('crystals');
    this._event('crystal');
    this._setChain(this.chain + 1);
    this._addRage(1 / this.level.rageCrystals); // harder levels need more crystals
    const pts = this._pts(CFG.crystalPoints);
    this.score += pts;
    this.tally.crystal += pts;
    this.audio.crystal(this.chain);
    this._popup(`+${pts}`, c.x, c.y + 0.4, 'pick');
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2, v = 2 + Math.random() * 4;
      this.sparks.emit(c.x, c.y, 0, Math.cos(a) * v, Math.sin(a) * v, (Math.random() - 0.5) * 3, 0.3 + Math.random() * 0.3, 0.25, 0.04, 0.3, 1.6, 1.0, 1, 2, 0, 1);
    }
  }

  _missCrystal() {
    if (this.rageT > 0 || this.graceT > 0) return; // Kaiju Rage forgives
    if (this.chain >= 3) {
      this.audio.chainBreak();
      this.hud.comboBroken();
    }
    this._setChain(this.has('iron') ? Math.floor(this.chain / 2) : 0);
  }

  _passObstacle(o, clearance) {
    if (this.ghostT > 0) clearance = Infinity; // passing through the Dune Golem's sand is no close call
    let c = this.chain + 1;
    // dodging the gunship's fire charges the breath (capped just short of full, so the ready cue still plays)
    if (this.boss.active && (o.type === 'missile' || o.type === 'shock' || o.mine || (o.type === 'shell' && o.vm))) {
      const k = o.type === 'shell' ? CFG.dodgeCharge / 3 : CFG.dodgeCharge;
      this.charge = Math.max(this.charge, Math.min(0.999, this.charge + k));
    }
    // ducking under a mid flyer always clears it closely; only a last-moment duck earns the CLOSE!
    if (this.obstacles.respond(o) === 'duck' && !o.lateDuck) clearance = Infinity;
    if (clearance < CFG.closeCall) {
      c++;
      const dare = this.has('dare');
      const pts = this._pts(CFG.closePoints * (dare ? POW.dare : 1));
      if (dare) this.charge = Math.max(this.charge, Math.min(0.999, this.charge + POW.dareCharge));
      this.score += pts;
      this.tally.close += pts;
      this._addRage(CFG.rageCrystals / (15 * this.level.rageCrystals));
      this.audio.closeCall();
      this._popup(`CLOSE! +${pts}`, 1, 3.4, 'close');
    }
    if (clearance < CFG.closeCall) { this.progress.add('closeCalls'); this.feats.closeCalls++; this._event('close'); }
    this._setChain(c);
  }

  /** A meteor or an artillery shell hits the track ahead: fireball, shake, and it leaves a crater to jump. */
  _meteorImpact(o) {
    if (o.type === 'sporepod') {
      // a spore pod bursts on the moss: a cloud of glowing spores, no fire
      this.audio.crunch(0.7);
      this.rig.shake(0.15);
      for (let i = 0; i < 18; i++) {
        const a = Math.random() * Math.PI;
        this.sparks.emit(o.x, 0.3, (Math.random() - 0.5), Math.cos(a) * 4, 1.5 + Math.random() * 4, (Math.random() - 0.5) * 4, 0.6 + Math.random() * 0.5, 0.3, 0.05, 1.3, 0.45, 1.4, 1, 1.2, 14, 1);
      }
      for (let i = 0; i < 10; i++) this.dust.emit(o.x + (Math.random() - 0.5) * 2, 0.3, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 3, 0.8 + Math.random(), (Math.random() - 0.5) * 2, 0.9, 0.6, 2.2, 0.5, 0.4, 0.7, 0.6, 2, 0.3, 1);
      return;
    }
    if (o.type === 'icicle') {
      // an icicle shatters on the snow: a burst of ice and powder, no fire
      this.audio.glass();
      this.rig.shake(0.2);
      for (let i = 0; i < 18; i++) {
        const a = Math.random() * Math.PI;
        this.sparks.emit(o.x, 0.3, (Math.random() - 0.5), Math.cos(a) * 5, 2 + Math.random() * 5, (Math.random() - 0.5) * 4, 0.45 + Math.random() * 0.4, 0.3, 0.05, 0.8, 1.0, 1.3, 1, 1.2, 14, 1);
      }
      for (let i = 0; i < 10; i++) this.dust.emit(o.x + (Math.random() - 0.5) * 2, 0.3, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 3, 0.8 + Math.random(), (Math.random() - 0.5) * 2, 0.9, 0.6, 2.2, 0.88, 0.92, 0.98, 0.6, 2, 0.3, 1);
      return;
    }
    this._blast(o.x, 0.4, 0.9);
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI;
      this.sparks.emit(o.x, 0.3, (Math.random() - 0.5), Math.cos(a) * 6, 3 + Math.random() * 6, (Math.random() - 0.5) * 4,
        0.5 + Math.random() * 0.5, 0.35, 0.06, 1.8, 0.7, 0.15, 1, 1.2, 14, 1);
    }
  }

  /**
   * The Desert's sandstorm, once a run: a seeded 50-80 s into a Desert Outpost run, never during a gunship,
   * it blows in, holds for STORM_TIME and dies down: sand-coloured haze (Environment.storm), a dimmer sun,
   * louder wind and sand streaming past. Looks only: obstacles, gaps and hitboxes are unchanged, and the
   * haze stays thin near the monster, so the track reads in 2D.
   */
  _sandstorm(dt) {
    let target = 0;
    if (this.level.id === 1 && this.state === 'running') {
      if (this.stormAt > 0 && !this.boss.active && !this.bossPending) {
        this.stormAt -= dt;
        if (this.stormAt <= 0) {
          this.stormLeft = STORM_TIME;
          if (!this.hud.bannerBusy() && !this.pendingBanner) this.hud.banner('HOLD YOUR COURSE', 'SANDSTORM', 'piece');
        }
      }
      if (this.stormLeft > 0) { this.stormLeft -= dt; target = this.boss.active ? 0 : 1; }
    }
    const k = (this.stormK = THREE.MathUtils.damp(this.stormK || 0, target, target ? 1.2 : 0.9, dt));
    this.env.storm = k;
    if (k < 0.02) return;
    // sand streaming past on the wind
    this._sandAcc = (this._sandAcc || 0) + dt * 140 * k;
    while (this._sandAcc > 1) {
      this._sandAcc--;
      const x = -6 + Math.random() * 46, y = 0.2 + Math.random() * 5.5, z = (Math.random() - 0.5) * 22;
      this.dust.emit(x, y, z, -16 - Math.random() * 12, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 2,
        0.7 + Math.random() * 0.6, 0.25 + Math.random() * 0.3, 0.6, 0.78, 0.64, 0.46, 0.45 * k, 0.4, 0, 1);
    }
  }

  /** Volcano air: embers drifting up from the lava, ash drifting down. */
  _volcanoAir(dt) {
    this._emberAcc = (this._emberAcc || 0) + dt * 30;
    while (this._emberAcc > 1) {
      this._emberAcc--;
      const x = -12 + Math.random() * 50, z = (Math.random() - 0.5) * 24;
      this.sparks.emit(x, 0.2, z, (Math.random() - 0.5) * 1.5, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 1.5,
        1.5 + Math.random() * 1.5, 0.12, 0.03, 1.6, 0.55, 0.12, 0.9, 0.6, -0.4, 1);
      if (Math.random() < 0.5) {
        this.dust.emit(x, 8 + Math.random() * 6, z, (Math.random() - 0.5), -1 - Math.random(), (Math.random() - 0.5),
          4, 0.12, 0.18, 0.22, 0.2, 0.19, 0.5, 0.4, 0.1, 1);
      }
    }
  }

  /** A supply crate opens: a burst in its colour, the power-up's name, and its effect. */
  _takeDrop(d) {
    const P = POWERUPS[d.kind];
    const c = this._dropC || (this._dropC = new THREE.Color());
    c.set(P.color);
    for (let i = 0; i < 44; i++) {
      const a = Math.random() * Math.PI * 2, v = 3 + Math.random() * 7;
      this.sparks.emit(d.x, d.y + 0.7, 0, Math.cos(a) * v, 2 + Math.random() * 7, Math.sin(a) * v * 0.6,
        0.5 + Math.random() * 0.5, 0.4, 0.05, c.r * 2.2, c.g * 2.2, c.b * 2.2, 1, 1.2, 6, 1);
    }
    this._popup(P.label, d.x, d.y + 2.8, 'close');
    this.hud.toast(`${P.label}: ${P.sub}`, 2400);
    this.audio.charged();
    this._haptic?.(25);
    this._event('drop', 1, d.kind);
    if (d.kind === 'magnet') this.magnetT = 10;
    else if (d.kind === 'core') this.charge = 1;
    else this._addRage(0.5);
    this.supply.clear();
  }

  /** A volcano on the horizon erupts: lava bombs arc out of the crater, a boom rolls in, the ground shakes. */
  _erupt(x, y, z, s) {
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2, v = (10 + Math.random() * 20) * s;
      this.sparks.emit(
        x + (Math.random() - 0.5) * 6, y + 3 * s, z, Math.cos(a) * v * 0.6, (28 + Math.random() * 26) * s, Math.sin(a) * v * 0.4,
        2.6 + Math.random() * 1.6, 7 * s, 3 * s, 2.6, 0.75, 0.16, 1, 0.12, 24 * s, 1
      );
    }
    if (this.state === 'running') {
      this.audio.explosion(1.6);
      this.rig.shake(0.3);
    }
  }

  /** The dragon's forward glow: on after dark, tinted by its plates (blue, or red in Kaiju Rage). */
  _updateDragonLight(night) {
    const m = this.dragon.getMouthWorld(this._mouth);
    const L = this.dragonLight;
    L.position.set(m.x - 0.4, m.y + 1.0, m.z);
    L.target.position.set(m.x + 16, 0.4, 0);
    // after dark everywhere, and at the volcano's smoky dusk too
    const dark = Math.max(night, this.env.biome.volc * 0.6);
    L.intensity = dark * (24 + 16 * this.rageK);
    L.color.copy(this.dragon.glowColor).lerp(this._v3c.setRGB(1, 1, 1), 0.65).lerp(this._dustDay.setRGB(1.0, 0.55, 0.3), this.rageK);
  }

  /** A tank or a gunner helicopter fired: the bang and a puff of smoke at the muzzle. */
  _tankFired(o) {
    this.audio.cannon();
    const x = o.x - (o.type === 'heli' ? 1.4 : 2.3), y = o.type === 'heli' ? o.y - 0.2 : o.shellY;
    for (let i = 0; i < 12; i++) {
      this.dust.emit(x, y, 0, -2 - Math.random() * 4, (Math.random() - 0.3) * 2, (Math.random() - 0.5) * 2,
        0.8 + Math.random() * 0.6, 0.4, 2 + Math.random(), 0.42, 0.4, 0.38, 0.4, 2, 0.4, 1);
    }
  }

  /** The score follows the game: theme by screen and biome, intensity by stage, boss and Rage. */
  _scoreMusic(realDt) {
    const m = this.audio.music;
    if (!m) return;
    const st = this.state;
    let theme, k;
    if (st === 'title' || st === 'loading') { theme = 'title'; k = 0; }
    else if (st === 'over' || st === 'dying') { theme = 'over'; k = 0; }
    else {
      theme = this.level.biome === 'city' ? 'city' : this.level.biome === 'volcano' ? 'volcano' : 'desert'; // Thornwood shares the Desert's score for now
      const combat = ['army', 'siege', 'inferno'].includes(this.stages.key);
      k = this.rageT > 0 ? 4 : this.boss.active || this.bossPending ? 3 : combat ? 2 : 1;
      if (st === 'intro') k = 1;
    }
    m.set(theme, k);
    m.tempo = this.boss.active && this.boss.phase === 2 ? 1.18 : 1; // the drums speed up for phase 2
    m.update(realDt);
  }

  /**
   * Colour grade per world and hour: warm, crisp sunlight in the desert, a teal-and-orange blue hour in
   * the city, red-amber in the volcano, cooler and deeper at night. Blended by the sky's biome weights.
   */
  _grade(night) {
    const b = this.env.biome, noon = this.env.noonK || 0;
    const des = Math.max(0, 1 - b.volc - b.city - b.jung - b.snow - b.sea - b.hol);
    const g = (this._gradeGain ||= new THREE.Vector3());
    const l = (this._gradeLift ||= new THREE.Vector3());
    g.set(1.02, 1.0, 0.98).multiplyScalar(des)
      .addScaledVector(this._v.set(1.04, 0.98, 0.93), b.city)
      .addScaledVector(this._v.set(1.07, 0.95, 0.86), b.volc)
      .addScaledVector(this._v.set(1.0, 1.03, 0.94), b.jung) // jungle: lush greens, warm light in the mist
      .addScaledVector(this._v.set(0.97, 1.0, 1.05), b.snow) // snow: cold, clean whites
      .addScaledVector(this._v.set(1.04, 1.0, 0.95), b.sea) // harbour: warm late sun on the water
      .addScaledVector(this._v.set(0.98, 0.97, 1.06), b.hol); // the hollow: violet night, cyan glow
    l.set(0.0, 0.004, 0.012).multiplyScalar(des).addScaledVector(this._v.set(-0.006, 0.01, 0.03), b.city).addScaledVector(this._v.set(0.02, 0.0, -0.01), b.volc)
      .addScaledVector(this._v.set(0.004, 0.012, 0.006), b.jung)
      .addScaledVector(this._v.set(0.0, 0.006, 0.02), b.snow)
      .addScaledVector(this._v.set(0.0, 0.008, 0.016), b.sea)
      .addScaledVector(this._v.set(0.01, 0.006, 0.03), b.hol);
    // night: cooler highlights, bluer shadows
    g.lerp(this._v.set(0.96, 0.99, 1.06), night * des * 0.8);
    l.lerp(this._v.set(0.0, 0.006, 0.03), night * des * 0.8);
    const sat = 1.06 + 0.1 * noon * des + 0.05 * b.city + 0.06 * b.jung;
    const contrast = 1.0 + 0.08 * noon * des + 0.06 * b.city + 0.1 * b.volc;
    this.renderer.setGrade(sat, contrast, g, l);
  }

  // Reuse the warm particle pools. Stay off the lane and leave headroom for gameplay effects.
  _weather(dt) {
    const biome = this.level.biome;
    if (biome !== 'harbor' && biome !== 'jungle' && biome !== 'frost') return;
    if (this.sparks.count > 120 || Math.random() >= dt * (biome === 'frost' ? 22 : 10)) return;
    const x = 4 + Math.random() * 36;
    if (biome === 'harbor') {
      this.sparks.emit(x, 0, QUAY_EDGE, -1, 4, 0.6, 0.85, 0.15, 0.05, 0.68, 0.88, 1, 0.7, 0.5, 5);
    } else {
      const leaf = biome === 'jungle';
      this.sparks.emit(x, 2 + Math.random() * 6, -3 - Math.random() * 6, -1.3, -1, 0.6,
        3, leaf ? 0.19 : 0.1, 0.06, leaf ? 0.72 : 0.9, 1, leaf ? 0.12 : 1, 0.8, 0.1, 0.3, 0.75);
    }
  }

  _footstep(leg, fx) {
    const x = fx * this.dragon.group.scale.x;
    const z = (leg === 0 ? 0.62 : -0.62) * this.dragon.group.scale.z;
    if (this.y > 0.05) return;
    this.footprints.add(x + 0.15, z);
    const k = Math.min(1, this.speed / CFG.maxSpeed);
    for (let i = 0; i < 6 + k * 6 + this.rageK * 8; i++) {
      this.dust.emit(
        x + (Math.random() - 0.5) * 0.5, 0.08, z + (Math.random() - 0.5) * 0.4,
        -2 - Math.random() * 3, 0.6 + Math.random() * 1.6, (Math.random() - 0.5) * 2.5,
        0.7 + Math.random() * 0.7, 0.35, 1.6 + Math.random() * 1.2,
        ...(this.level.biome === 'jungle' ? FOOT_EARTH : this.level.biome === 'frost' ? FOOT_SNOW : this.level.biome === 'harbor' ? FOOT_QUAY : this.level.biome === 'hollow' ? FOOT_MOSS : FOOT_SAND), 0.2, 2.2, 0.6, 1
      );
    }
    this.audio.footstep(0.55 + 0.45 * k + 0.5 * this.rageK);
    if (this.rageK > 0.5) this.rig.shake(0.12);
    else if (this.rig.blend > 0.5) this.rig.shake(0.04);
  }

  /** the Moth Queen's downstroke: a soft whoosh, and near the ground the air it pushes down stirs up dust. */
  _wingbeat(k) {
    if (this.state !== 'running' && this.state !== 'intro' && this.state !== 'title') return;
    this.audio.flutter(0.35 + 0.4 * k + 0.3 * this.rageK);
    if (this.y > 2.5) return;
    const near = 1 - this.y / 2.5;
    const n = Math.round((6 + 6 * this.rageK) * k * near);
    for (let i = 0; i < n; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.dust.emit(
        0.4 + Math.random() * 1.6, 0.1, side * (0.8 + Math.random() * 2.2),
        -1.5 - Math.random() * 2, 0.4 + Math.random() * 0.8, side * (1.5 + Math.random() * 2.5),
        0.8 + Math.random() * 0.6, 0.5, 2 + Math.random() * 1.2, 0.6, 0.5, 0.37, 0.18 * near, 2.2, 0.3, 1
      );
    }
  }

  /** Glittering scale dust off the Moth Queen's wings: a faint trail in flight, a storm while the beam fires. */
  _wingGlitter(dt, breathAmt) {
    if (this.state !== 'running' && this.state !== 'intro') return;
    this._glitterAcc = (this._glitterAcc || 0) + dt * (2.5 + 55 * breathAmt + 20 * this.rageK);
    const [r, g, b] = this.skin.spark;
    while (this._glitterAcc > 1) {
      this._glitterAcc--;
      const p = this.dragon.wingDust(this._v);
      const blow = breathAmt > 0.05 ? 6 + Math.random() * 8 : 0; // the beam's wind carries it forward
      this.sparks.emit(p.x, p.y, p.z, blow + (Math.random() - 0.5) * 1.5, (Math.random() - 0.6) * 1.2, (Math.random() - 0.5) * 1.5,
        0.5 + Math.random() * 0.7, 0.09, 0.02, r, g, b, 0.9, 1.2, 0.4, 1);
    }
  }

  _dustBurst(strength, n, spread) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (1 + Math.random() * 3) * strength;
      this.dust.emit(
        (Math.random() - 0.3) * spread, 0.1, (Math.random() - 0.5) * spread * 0.6,
        Math.cos(a) * v, 0.5 + Math.random() * 1.5 * strength, Math.sin(a) * v * 0.6,
        0.8 + Math.random() * 0.9, 0.5, 2.2 + Math.random() * 1.5 * strength,
        0.6, 0.49, 0.36, 0.26, 2.5, 0.5, 1
      );
    }
  }

  _blast(x, y, size = 1, scroll = 0.6) {
    this.blasts.burst(x, y, size, y < 2.5, scroll);
    this.blastLight.position.set(x, y + 1.4, 1.2);
    this.blastLight.color.setHex(0xff8a3a);
    this.blastPeak = Math.max(this.blastLightT > 0 ? this.blastPeak : 0, 70 * Math.min(1.8, size));
    this.blastLightT = 0.4;
    for (let i = 0; i < 46 * size; i++) {
      const a = Math.random() * Math.PI * 2, e = (Math.random() - 0.2) * Math.PI * 0.6;
      const v = (4 + Math.random() * 9) * Math.sqrt(size);
      this.sparks.emit(
        x, y, (Math.random() - 0.5) * 0.6,
        Math.cos(a) * Math.cos(e) * v, Math.abs(Math.sin(e)) * v + 2, Math.sin(a) * v * 0.6,
        0.4 + Math.random() * 0.6, 0.35, 0.05, 0.6, 1.4, 3.2, 1, 1.5, 14, 0.5
      );
    }
    for (let i = 0; i < 22 * size; i++) {
      const a = Math.random() * Math.PI * 2;
      this.dust.emit(
        x + (Math.random() - 0.5) * size, y - 0.5 + Math.random() * 1.2, (Math.random() - 0.5) * 0.8,
        Math.cos(a) * 3 * size, 1 + Math.random() * 3, Math.sin(a) * 2,
        1 + Math.random(), 0.8, 3.5 * size, 0.32, 0.27, 0.22, 0.55, 2, -0.3, 1
      );
    }
    this.audio.explosion(Math.min(1.6, size));
    this.rig.shake(0.3 * size);
  }

  /** fx: the attack that destroyed it, when it is not the beam's fire (a tornado tears it up, crystals shatter it). */
  _explode(o, points = CFG.killPoints, fx = null) {
    this.crystals.release(o.uid);
    // structures stay standing while they collapse: the fireball bursts on the face toward the monster
    const front = o.type === 'building' || o.type === 'tower' || o.type === 'stack' ? o.width * 0.5 : 0;
    const style = fx?.killStyle;
    if (!style || style === 'zap') this._blast(o.x - front, o.y + 0.8 + front * 0.3, o.type === 'tank' || o.type === 'fuel' || o.type === 'jeep' ? 1.4 : 1, front ? 1 : 0.6);
    else if (style === 'crystal') { this.audio.glass(); this.rig.shake(0.12); }
    else if (style === 'stampede') { this.audio.crunch(1.2); this.rig.shake(0.24); }
    else if (style === 'swarm') this.audio.explosion(0.3);
    else { this.audio.explosion(0.55); this.rig.shake(0.18); }
    if (o.type === 'building') this.audio.glass();
    this._debris(o);
    // structures collapse into the ground (Obstacles wrecks): a cloud of dust rolls out from the base
    if (o.type === 'building' || o.type === 'tower' || o.type === 'tree' || o.type === 'pine' || o.type === 'stack' || o.type === 'shroom') {
      const w = o.width * 0.5 + 0.5;
      for (let i = 0; i < 30; i++) {
        const a = Math.random() * Math.PI * 2, v = 2 + Math.random() * 4;
        this.dust.emit(
          o.x + Math.cos(a) * w, 0.3 + Math.random() * 1.6, Math.sin(a) * w * 0.6,
          Math.cos(a) * v, 0.6 + Math.random() * 1.6, Math.sin(a) * v * 0.6,
          1.3 + Math.random() * 1.0, 1.4, 4.6, 0.78, 0.72, 0.64, 0.7, 1.6, -0.25, 1
        );
      }
    }
    if (!points) return; // broken by a hit: nothing earned
    this.dealt += WEEK.smash;
    const pts = this._pts(points);
    this.score += pts;
    this.tally.burn += pts;
    this._popup(`+${pts}`, o.x, o.y + 2.2, 'kill');
  }

  // ------------------------------------------------------------------ stages and the boss
  _enterStage(st, delay = 0) {
    if (this.modeRun && st.world && st.world !== this.level.id) this._switchWorld(st.world);
    if (!this.wild) this.sandLeft = 1; // SANDFORM: one per stage (in a Wild Run, one per world)
    // the city stays built for the whole Night City level (siege and gunship included)
    this.city.setActive(this.level.biome === 'city');
    if (st.boss) {
      this.obstacles.spawning = false;
      this.obstacles.pendingShooter = false;
      this.bossPending = true;
      if (this.modeRun?.breathFull || this.wild) this.charge = 1; // Boss Rush: the Crystal Rush between bosses refills the breath
      const next = this._nextBoss();
      const callout = this.modeRun?.id === 'rush' ? `BOSS ${this.bossesSeen + 1}` : `${(this.level.world || this.level.short).toUpperCase()} · BOSS INCOMING`;
      this.hud.banner(callout, next.id === 'gunship' ? st.title : next.noun.toUpperCase(), 'warn');
      this.audio.alarm();
      return;
    }
    this.obstacles.stage = st.key;
    const loop = this.stages.cycle;
    this._event('stage', this.stages.number);
    this._event('loop', loop + 1);
    if (this.wild) return; // (its banners name the worlds and the powers)
    const banner = { t: delay, sub: loop && this.stages.index === 0 ? `LOOP ${loop + 1} · STAGE ${this.stages.number}` : `STAGE ${this.stages.number}`, title: st.title, kind: '' };
    if (delay) this.pendingBanner = banner;
    else this.hud.banner(banner.sub, banner.title);
  }

  /** The boss of the next fight: the level's bosses take turns (most levels have only the gunship). */
  _nextBoss() {
    if (this.stages.current.bossId) return this.bosses[this.stages.current.bossId];
    const ids = this.level.bosses || ['gunship'];
    return this.bosses[ids[this.bossesSeen % ids.length]];
  }

  _bossHome() {
    const tall = this.renderer.aspect < 1, H = this._homes, b = this.rig.blend, h = this._home;
    const flat = tall ? H.tall : H.wide, deep = tall ? H.tall3d : H.wide3d;
    h.x = flat.x + (deep.x - flat.x) * b;
    h.y = flat.y + (deep.y - flat.y) * b;
    return h;
  }

  _updateBoss(dt) {
    if (this.bossPending && this.state === 'running') {
      // wait for the last stragglers to pass, then the gunship swoops in
      if (!this.obstacles.active.some((o) => !o.projectile && o.x > -3)) {
        this.bossPending = false;
        // each gunship downed makes the next one tougher; harder levels add one more hit point
        this.boss = this._nextBoss();
        this.bossStartT = this.time;
        this.bossHurt = false;
        this.boss.start((this.wild ? this.wild.cycle : this.bossesDowned) + (this.level.tight ? 1 : 0), this._bossHome(), mulberry32(hash32(this.seed, 1000 + this.bossesSeen)), this.stages.current.colossus ? { move: this.level.bossMove, hp: 1e6, visit: WEEK.visitTime } : { move: this.level.bossMove, hp: this.wild?.bossHp });
        this.bossesSeen++;
        if (this.boss.visit) {
          this.visitFrom = this.dealt;
          this.hud.banner("THE WEEK'S COLOSSUS", this._giantName(), 'warn');
          this.hud.toast(`It stays for ${WEEK.visitTime} seconds. Every hit counts ${WEEK.visitK} times.`, 3600, 1);
        }
        if (this.boss.id === 'dreadnought') this._tip('dreadnought', this.coarseMQ.matches
          ? 'The Dreadnought! Jump its shockwaves, duck its laser, and tap the claw as it rams you to PARRY.'
          : 'The Dreadnought! Jump its shockwaves, duck its laser, and SMASH (→) as it rams you to PARRY.');
        if (this.boss.id === 'serpent') this._tip('serpent', 'The Aurora Serpent! Dodge its ice bolts, DUCK its frost breath until it ends, and jump the icicle shards.');
        if (this.boss.id === 'tidewarden') this._tip('tidewarden', 'The Tidewarden! Dodge its barnacles, DUCK the lamp\'s beam until it ends, and SMASH its claw charge to parry it.');
        if (this.boss.id === 'lanternmaw') this._tip('lanternmaw', 'The Lanternmaw! Dodge its spores, SMASH its lunge to parry it, and jump the spore bombs from its lure.');
        if (this.boss.id === 'ironhorn') this._tip('ironhorn', this.coarseMQ.matches
          ? 'The Ironhorn! Dodge its thorns, jump the shockwave when it stomps, and tap the claw as it charges to PARRY.'
          : 'The Ironhorn! Dodge its thorns, jump the shockwave when it stomps, and SMASH (→) as it charges to PARRY.');
        if (this.boss.id === 'stormwing') this._tip('stormboss', this.coarseMQ.matches
          ? 'A wild Storm Wing! Jump its sonic booms, dodge its bolts, and tap the claw as it dives at you to PARRY.'
          : 'A wild Storm Wing! Jump its sonic booms, dodge its bolts, and SMASH (→) as it dives at you to PARRY.');
      }
    }
    const ctx = this._bossCtx;
    ctx.speed = this.speed;
    ctx.home = this._bossHome();
    ctx.yaw = 0.85 * this.rig.blend;
    this.boss.update(dt, this.time, ctx);
    const b = this.boss;
    if (b.leaving) {
      b.leaving = false;
      if (this.state === 'running') this._colossusLeaves(); // (after a run's last hit its score is final)
    }
    if (b.visit && b.state === 'fight') this.hud.setBoss(this._giantName(), Math.max(0, Math.ceil((b.visit - b.t) / 2)), Math.ceil(b.visit / 2)); // (its bar is the time left)
    else if (b.active && b.state === 'fight') this.hud.setBoss(b.title(this.level.id, this.bossesDowned + 1), b.hp, b.maxHp);
    else if (b.state !== 'dying') this.hud.setBoss('', -1, 0);
  }

  _giantName() {
    return giantOf(weekOf()).name;
  }

  /** The Colossus's visit is over: you stood your ground, which pays like a boss, and it takes the damage with it. */
  _colossusLeaves() {
    const pts = this._pts(CFG.bossPoints), took = this.dealt - this.visitFrom;
    this.score += pts;
    this.tally.boss += pts;
    this._popup(`+${pts}`, 2, 3.6, 'big');
    this.hud.banner('IT RETREATS', took ? `${took} DAMAGE` : 'UNTIL NEXT TIME', 'clear');
    this.audio.music?.stinger('clear');
    this._roar(1.6, 0.9);
  }

  /** source: 'breath' or 'reflect' (its own missile, batted back); n: hit points it takes off. */
  _bossHit(source, n = 1) {
    const boss = this.boss;
    if (source === 'breath') this.bossHitThisBreath = true;
    if (this.has('slayer')) n += POW.slayer; // (one more, not double: the Hydra's breath already hits twice as hard)
    const was = boss.hp;
    const dead = boss.hit(n);
    const dmg = WEEK.boss * (boss.visit ? WEEK.visitK : 1) * (was - boss.hp);
    this.dealt += dmg;
    this._blast(boss.x - 1, boss.y, 0.8);
    if (!dead && boss.phaseUp) {
      // half health: phase 2, with its level's move
      boss.phaseUp = false;
      const p = PHASE2[boss.move] || PHASE2.volleys;
      this.hud.banner('PHASE 2', p.title, 'warn');
      this.audio.alarm();
      this._tip('phase2-' + boss.move, p.tip);
      return;
    }
    if (boss.visit) {
      this._popup(`−${dmg}`, boss.x - 2, boss.y + 1.6, 'big');
      return;
    }
    if (!dead) {
      this.hud.toast(source === 'reflect' ? `Its own missile! · ${boss.hp} to go` : source === 'parry' ? `Parried! · ${boss.hp} to go` : `Direct hit · ${boss.hp} to go`, 1100);
      return;
    }
    this.bossesDowned++;
    this.progress.add('gunships');
    if (source === 'reflect') this.feats.reflectKill = true;
    if (boss.id === 'dreadnought') this.feats.dreadnoughts++;
    if (boss.id === 'stormwing') this.feats.stormwings++;
    if (boss.id === 'ironhorn') this.feats.ironhorns++;
    if (boss.id === 'serpent') this.feats.serpents++;
    if (boss.id === 'tidewarden') this.feats.tidewardens++;
    if (boss.id === 'lanternmaw') this.feats.lanternmaws++;
    this._event('boss', 1, boss.id);
    if (this.wild && !this.bossHurt) this._event('cleanBoss');
    let pts = this._pts(CFG.bossPoints);
    if (this.modeRun?.timeBonus) {
      const bonus = this._pts(timeBonus(this.time - (this.bossStartT ?? this.time)));
      if (bonus) this.hud.toast(`Time bonus +${bonus.toLocaleString('en-US')}`, 1600);
      pts += bonus;
    }
    this.score += pts;
    this.tally.boss += pts;
    this._popup(`+${pts}`, boss.x, boss.y + 1.6, 'big');
    this.hud.setBoss('', 0, boss.maxHp);
    this.hud.banner('STAGE CLEAR', `${boss.noun.toUpperCase()} DOWN`, 'clear');
    this.audio.music?.stinger('clear');
    if (!this.wild) this.nextBossScore = Math.ceil((this.score + CFG.bossEvery) / 100) * 100;
    if (!this.modeRun) this.toastAfter = { t: 2.6, text: `Next boss at ${this.nextBossScore.toLocaleString('en-US')} points` };
    this.slowT = 1.1;
    this.flash = 0.35;
    this.flashColor.setRGB(1, 0.75, 0.35);
    this._roar(1.6, 0.9);
  }

  /** Batted-back shells and missiles: they hit the gunship, or the tank that fired them. */
  _updateReflected() {
    const boss = this.boss;
    for (const o of this.obstacles.active) {
      if (!o.reflected || o.dead) continue;
      if (boss.state === 'fight' && o.x >= boss.front()) {
        o.dead = true;
        this._bossHit('reflect');
        continue;
      }
      for (const t of this.obstacles.active) {
        if (t.type === 'tank' && !t.dead && Math.abs(t.x - o.x) < 1.5) {
          o.dead = t.dead = true;
          this._explode(t, SMASH.tank * 2);
          this._popup('RETURN TO SENDER!', t.x, 3.2, 'close');
          this.feats.returns++;
          this._event('return');
          break;
        }
      }
      if (o.x > 70) o.dead = true;
    }
  }

  _afterBoss() {
    this.hud.setBoss('', -1, 0);
    if (this.wild) {
      const back = this.wild.bossDown();
      if (back) {
        this._showWild();
        this._popup(back > 1 ? 'HEARTS BACK!' : 'HEART BACK!', 1.5, 3.8, 'close');
      }
      this.choiceDue = 0.001;
      return;
    } // the way on is the player's choice
    const st = this.stages.afterBoss(this.dist);
    const o = this.obstacles;
    o.cycle = this.stages.cycle;
    o.spawning = true;
    o.nextGap = 30;
    // a victory lap: a river of crystals and nothing to dodge, then the next stage
    o.startRush(CFG.rushTime, this.speed);
    this.hud.banner(`${CFG.rushTime} SECONDS`, 'CRYSTAL RUSH', 'clear');
    this._enterStage(st, CFG.rushTime + 0.4);
  }

  /** A set piece starts spawning: name it, unless a banner is already up. */
  _onPiece(p) {
    if (p.id === 'jam') this._tip('jam', this.coarseMQ.matches ? 'Traffic jam! Too long to jump: tap the claw to SMASH the lot.' : 'Traffic jam! Too long to jump: SMASH (→) the lot in one bite.');
    if (this.hud.bannerBusy() || this.pendingBanner) return;
    this.hud.banner('SET PIECE', p.title, 'piece');
  }

  /** Seconds until the next gunship stage at the current pace (Infinity if none is due). */
  _secsToBoss() {
    const st = this.stages;
    if (st.current.boss) return Infinity;
    const rate = Math.max(1, this.speed * CFG.scoreRate);
    let s = Infinity;
    if ((this.bossesSeen === 0 || this.wild) && st.list[st.index + 1]?.boss) s = (st.current.length[st.cycle ? 1 : 0] - (this.dist - st.start)) / rate;
    if (Number.isFinite(this.nextBossScore)) s = Math.min(s, (this.nextBossScore - this.score) / (rate * Math.max(1, this.mult) * this.scoreK));
    return s;
  }

  // ------------------------------------------------------------------ main loop
  _loop(now) {
    requestAnimationFrame((t) => this._loop(t));
    // Keep the time since the last accepted frame for both gameplay and the frame monitor.
    if (!this.sim && !this.renderer.frameDue(now - this.last)) return;
    const realDt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const perf = this.perf;
    perf?.frameStart(now);
    const u0 = perf ? performance.now() : 0;
    if (this.sim) {
      // fast fixed-step simulation for tests: N steps of 1/60 s, one render (quality stays put)
      for (let i = 0; i < this.sim && this.state !== 'paused'; i++) {
        this.stepHook?.(1 / 60);
        this._update(1 / 60);
      }
    } else {
      this.renderer.adapt(realDt * 1000, this.settings.quality === 'auto');
      if (this.state !== 'paused') {
        this.stepHook?.(realDt);
        this._update(realDt);
      }
    }
    if (perf) perf.update(performance.now() - u0);
    // Idle screens don't need the full frame rate: paused (or choosing a card) draws once, menus about 30 times a second.
    if (this.state === 'paused' || this.state === 'choice') {
      if (this._pausedDrawn) return;
      this._pausedDrawn = true;
    } else this._pausedDrawn = false;
    if ((this.state === 'title' || this.state === 'over') && !this.sim && now - (this._lastDraw || 0) < 30) return;
    this._lastDraw = now;
    perf?.renderBegin();
    this.renderer.render(this.time, this.reducedMotion ? this.flash * 0.25 : this.flash, this.flashColor);
    perf?.renderEnd();
    if (this.covered && --this.covered === 0) this.hud.hideLoading();
  }

  _update(realDt) {
    this.time += realDt;
    const st = this.state;
    let dt = realDt;

    if (st === 'choice') { // a Wild Run's cards are up: the world waits
      const c = this.choice;
      c.t += realDt;
      // while the cards slide in (the browser moves them by itself) and are still locked: the echoes of the
      // worlds on offer, one step per frame
      while (c.t > 0.05 && c.ready < c.cards.length) {
        const world = c.cards[c.ready].world;
        if (world && this.audio.prepare(LEVELS[world - 1].biome)) break;
        c.ready++;
      }
      this._scoreMusic(realDt);
      return;
    }
    if (st === 'intro') {
      this.introT += realDt;
      const k = this.introT / 1.7;
      this.rig.intro = 1 - smooth(0, 1, k);
      this.pace = this._startPace() * smooth(0.55, 1, k);
      if (k >= 1) { this.state = 'running'; this.rig.intro = 0; }
    } else if (st === 'title') {
      this.rig.intro = Math.min(1, this.rig.intro + realDt);
    } else if (st === 'dying') {
      this.dieT += realDt;
      this.timeScale = Math.max(0, 1 - this.dieT * 3.2);
      dt = realDt * this.timeScale;
      if (this.dieT > 0.85) {
        this.state = 'over';
        this._refreshShop();
        this.overT = 0;
        const stats = `${this.level.short} · ${this.smashes} smashed · ${this.crystalsRun} crystals · best ×${this.bestMult}`
          + (this.bossesDowned ? ` · ${this.bossesDowned} boss${this.bossesDowned > 1 ? 'es' : ''} down` : '')
          + ` · stage ${this.stages.number}`
          + (this.seedFixed || this.debug || this.sim ? ` · seed ${this.seed}` : '');
        this.hud.gameOver(Math.floor(this.score), this.hi, this.isBest, stats, this._overExtra());
        if (this.pendingReveal) this._reveal(this.pendingReveal);
        this.audio.music?.stinger(this.isBest ? 'best' : 'over');
        if (this.pendingPreset) this._autoPreset(this.pendingPreset); // a quality change waits for the run to end
        this._applyModels();
        this.hud.setMenu(true);
        this.hud.resetRival();
        this.hud.setBoss('', -1, 0);
        this.hud.setWarnings([]);
        this._onBoard();
      }
    } else if (st === 'over') {
      this.overT += realDt;
      dt = 0;
    }
    if (this.slowT > 0 && this.state === 'running') {
      this.slowT -= realDt;
      dt = realDt * 0.35; // slow motion as the gunship goes down
    }
    if (this.rampT > 0 && this.state === 'running') {
      this.rampT -= realDt;
      dt *= 1 - 0.75 * Math.max(0, this.rampT / 0.6); // after a choice the world eases back into motion
    }
    if ((this.bootcamp || this.lesson)?.wait?.slow && this.state === 'running') dt = realDt * COACH_SLOW; // time slows for the lesson
    if (this.hitStopT > 0) {
      this.hitStopT -= realDt;
      if (this.state === 'running') dt *= 0.08; // freeze-frame on a smash
    }

    const running = this.state === 'running';
    const playing = running || this.state === 'intro';
    // 3D difficulty follows the camera blend, so switching views mid-run eases in rather than jolting
    const hard = this.rig.blend;
    // the speed cap keeps rising with every completed stage loop, so long runs never plateau
    const cap = this.wild ? this.wild.cap : CFG.maxSpeed * this.level.pace * (1 + CFG.loopSpeed * Math.min(this.stages.cycle, 4));
    if (running) this.pace = Math.min(cap, this.pace + CFG.accel * (1 + (CFG.accel3d - 1) * hard) * dt);

    // Kaiju Rage
    if (this.rageT > 0 && running) {
      this.rageT -= dt;
      this.rage = Math.max(0, this.rageT / this.rageTime);
      if (this.rageT <= 0) {
        this.rageT = 0;
        this.rage = 0;
        this.graceT = 0.8; // a moment to land before obstacles can hurt again
      }
    }
    this.graceT = Math.max(0, this.graceT - dt);
    if (this.ghostT > 0) this._updateSand(dt);
    if (this.hurtT > 0) {
      this.hurtT = Math.max(0, this.hurtT - dt);
      this.dragon.group.visible = this.hurtT <= 0 || this.state !== 'running' || this.reducedMotion || Math.floor(this.hurtT * 12) % 2 === 0; // flickers while it can't be hurt
    }
    this.rageK += ((this.rageT > 0 ? 1 : 0) - this.rageK) * (1 - Math.exp(-realDt * 5));
    this.speed = this.pace * this.turboK * (1 + (CFG.pace3d - 1) * hard) * (1 + CFG.rageSpeed * this.rageK);

    if (running) {
      const step = this.speed * dt * CFG.scoreRate;
      const before = Math.floor(this.dist / 100);
      this.dist += step;
      this.runT += realDt;
      const pts = step * this.mult * this.scoreK * this.runK;
      this.score += pts;
      this.tally.distance += pts; // slimmer builds (and gliding) are easier, so they score a little less
      if (Math.floor(this.dist / 100) > before) {
        this.audio.milestone();
        this.hud.milestone();
        this._event('score', Math.floor(this.score));
      }
      if (this.hi > 0 && this.score > this.hi && !this.toldPB) {
        this.toldPB = true;
        this.hud.toast('New personal best!', 1400);
      }
      if (this.charge < 1) {
        // charges by base pace, so the breath refills just as quickly in either view (faster against the boss)
        // harder levels charge slower, and give less of a boost against the gunship
        const boost = this.level.breath * (this.boss.active ? this.level.bossCharge : 1) * (this.has('glass') ? POW.glass : 1);
        this.charge = Math.min(1, this.charge + (this.pace * dt * CFG.scoreRate * boost) / CFG.breathFill);
        if (this.charge >= 1) {
          this.audio.charged();
          if (!this.toldReady) this.hud.toast(this.coarseMQ.matches ? `${this._attackLabel()} ready — tap the blue flame` : this.boss.active ? `Breath ready — fire at the ${this.boss.noun}! (F)` : `${this._attackLabel()} ready — press F`);
          this.toldReady = true;
        }
      }
      // the first gunship ends the first loop; after that one comes every CFG.bossEvery points
      const next = this.stages.update(this.dist, this.modeRun ? { bossDue: false, loopBoss: true } : { bossDue: this.score >= this.nextBossScore, loopBoss: this.bossesSeen === 0 });
      if (this.toastAfter && (this.toastAfter.t -= realDt) <= 0) {
        this.hud.toast(this.toastAfter.text, 2600);
        this.toastAfter = null;
      }
      if (next) {
        this.obstacles.cycle = Math.max(this.obstacles.cycle, this.stages.cycle); // every loop is tighter and busier
        this._enterStage(next);
        if (this.wild?.choices === 0 && !next.boss) this.choiceDue = 0.001; // the first power
      }
      const toBoss = this._secsToBoss();
      if (this.wild) {
        // a Wild Run's boss comes on time: spawning stops early enough for the last obstacle to pass just before it
        const run = SPAWN_X / Math.max(1, this.speed);
        this.obstacles.holdSpawns = toBoss < run;
        this.obstacles.director.crescendo = toBoss < run + 0.7 * CRESCENDO;
      } else this.obstacles.director.crescendo = toBoss < CRESCENDO; // the run into a gunship is a peak
      this.obstacles.update(dt, this.speed, this.dist, hard);
      this._updateReflected();
      if (!this.lesson) { // (a newcomer's prompts already say it)
        this._checkTips();
        this._viewHint(dt);
      }
    } else if (this.state === 'dying') {
      this.obstacles.update(dt, this.speed, this.dist, hard);
    }
    if (running || this.state === 'dying') this._updateBoss(dt);
    this._coach(realDt);
    if (this.pendingBanner && running) {
      this.pendingBanner.t -= realDt;
      if (this.pendingBanner.t <= 0) {
        const b = this.pendingBanner;
        this.hud.banner(b.sub, b.title, b.kind);
        this.pendingBanner = null;
      }
    }

    // vertical physics
    if (playing || this.state === 'dying') {
      // gliding monsters (the Moth Queen) fall slowly while jump is held on the way down
      this.gliding = !!this.monster.glide && playing && !this.grounded && this.vy < 0 && this.input.jump && !this.input.duck;
      if (!this.grounded) {
        const diving = this.has('dive') && this.input.duck && playing;
        if (diving) this.diveT = DIVE_WINDOW; else if (this.diveT > 0) this.diveT -= dt;
        let g = CFG.gravity * (this.input.duck ? (diving ? DIVE_FALL : CFG.fastFall) : 1);
        if (this.gliding) g *= CFG.glideGravity;
        if (this.cutPending && this.y >= CFG.minCutHeight && this.vy > CFG.jumpCut) {
          this.vy = CFG.jumpCut;
          this.cutPending = false;
        }
        this.vy -= g * dt;
        if (this.gliding) this.vy = Math.max(this.vy, -CFG.glideFall);
        this.y += this.vy * dt;
        if (this.y <= 0) {
          this.y = 0;
          this.vy = 0;
          this.grounded = true;
          this.cutPending = false;
          this.airJumps = 1;
          if (this.diveT > 0 && this.state === 'running') { this.diveT = 0; this._sonicBoom(); }
          if (this.state !== 'dying') this._haptic(8);
          if (this.state !== 'dying') {
            if (this.dragon.flyer) {
              // a flyer settles back onto her legs: a puff of air, no thud
              this.audio.flutter(0.8);
              this._dustBurst(0.5 + this.rageK, 10, 2.4);
            } else {
              this.audio.land();
              this._dustBurst(0.8 + this.rageK, 18, 1.8);
              this.rig.shake(this.rig.blend > 0.5 ? 0.22 : 0.08);
            }
          }
        }
      }
      const wasDucking = this.ducking;
      this.ducking = this.grounded && this.input.duck && playing;
      if (this.ducking && !wasDucking) this._markLateDucks();
      // a buffered jump fires the moment the monster lands
      if (this.jumpBuf > 0) {
        this.jumpBuf -= dt;
        if (this.grounded && this.state === 'running' && this.jumpBuf > 0) this._doJump();
      }
    }

    // the breath: the Kaiju's prism beam, the Hydra's fire, the Rex's tooth quake or another monster's own attack (Attacks.js)
    let breathAmt = 0;
    this.breathGlow = 0;
    if (this.breathT > 0) {
      this.breathT -= dt;
      const el = this.breathDur - this.breathT;
      breathAmt = smooth(0, 0.12, el) * smooth(0, 0.25, this.breathT);
      const mouth = this.dragon.getMouthWorld(this._mouth);
      const len = Math.min(CFG.breathRange, el * 75);
      // the Rex: teeth erupt from the ground up to where the beam would reach (the hits below are the beam's)
      const teeth = this.monster.attack === 'teeth';
      // the other monsters' own attacks (a sand tornado, a crystal volley, ...): drawn by their effect, hits as the beam's
      const fx = this.attacks[this.monster.attack];
      const atk = fx ? this._attackCtx(el, len, breathAmt) : null;
      if (fx) fx.update(dt, atk);
      if (teeth) {
        this.toothX -= this.speed * dt;
        const front = mouth.x + len;
        while (this.toothX < front && breathAmt > 0.05) {
          const x = this.toothX, d = Math.max(0, x - mouth.x);
          const h = 1.3 + Math.min(1.8, d * 0.07) + Math.random() * 0.9;
          this.teeth.erupt(x, (Math.random() - 0.5) * 0.7, h, { hold: 0.5 + Math.random() * 0.25, lean: 0.15 });
          for (const side of [-1, 1]) {
            if (Math.random() < 0.75) this.teeth.erupt(x + Math.random() * 0.6, side * (1.0 + Math.random() * 1.4), h * (0.5 + Math.random() * 0.3), { hold: 0.45 + Math.random() * 0.2, lean: 0.1 });
          }
          this.dust.emit(x, 0.3, (Math.random() - 0.5) * 1.2, -2 + Math.random() * 3, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 2,
            0.6 + Math.random() * 0.4, 0.6, 2.4, 0.5, 0.46, 0.42, 0.5, 2, 0.3, 1);
          this.toothX += 1.25;
        }
      }
      // against the gunship the beam tilts up to meet it
      const boss = this.boss;
      const aim = boss.active ? Math.min(0.4, Math.max(-0.06, Math.atan2(boss.y - mouth.y, boss.x - mouth.x))) : -0.06;
      const prism = this.monster.beam === 'prism';
      this.beam.set(mouth, teeth || fx ? 0 : len, prism ? 0.5 + 0.03 * Math.sin(this.time * 25) : 0.55 + 0.15 * Math.sin(this.time * 40), teeth || fx ? 0 : breathAmt, this.time, aim);
      const nSide = this.dragon.getSideMouths(this._sideMouths);
      this.sideBeams.forEach((b, i) => b.set(this._sideMouths[i], i < nSide ? len * 0.85 : 0, 0.4 + 0.1 * Math.sin(this.time * 33 + i),
        i < nSide ? breathAmt : 0, this.time, aim + (i ? 0.05 : -0.05)));
      // the Moth Queen's SCALE STORM: the beam sweeps up the crystals it touches
      if (this.has('scale') && breathAmt > 0.2) this.crystals.collect(mouth.x - 1, mouth.x + len, this._scalePick ||= (c) => { this._pickCrystal(c); this._event('scale'); });
      let burned = 0;
      for (const o of this.obstacles.active) {
        if (!o.dead && o.x - o.width / 2 < mouth.x + len && o.x > mouth.x - 2) {
          o.dead = true;
          if (teeth) {
            // a big tooth skewers it: up to a flyer, through a building
            const top = o.y > 0.5 ? o.y + 0.9 : o.type === 'building' || o.type === 'tower' || o.type === 'tree' || o.type === 'pine' || o.type === 'stack' || o.type === 'shroom' ? 5.5 : 3.2;
            this.teeth.erupt(o.x, o.group?.position.z ?? 0, top, { hold: 0.75 });
          }
          if (fx) fx.hit(o, atk, this._wreckColor(o));
          this._explode(o, CFG.killPoints, fx);
          burned++;
          // CRYSTAL FIELD (Geode): two bonus crystals where it stood
          if (this.has('field')) for (const dx of FIELD.drop) this.crystals.add(o.x + dx, 1.0, 0, true);
        }
      }
      if (burned) {
        // burning keeps the combo going, and a big sweep says so
        this._setChain(this.chain + burned);
        const before = this.breathKills;
        this.breathKills += burned;
        if (before < 3 && this.breathKills >= 3) this._popup(`MULTI-BURN ×${this.breathKills}`, mouth.x + 6, mouth.y + 2.4, 'close');
        this._event('burn', burned);
        if (this.has('field')) this._event('field', burned * FIELD.drop.length);
        this._event('burnOne', this.breathKills);
      }
      if (boss.state === 'fight' && !this.bossHitThisBreath && breathAmt > 0.5) {
        const b = boss.box(this._bossBox);
        if (Math.hypot(b[0] - mouth.x, boss.y - mouth.y) < len) {
          this._bossHit('breath', this.monster.trait === 'flap' ? 2 : 1); // the Hydra's three mouths hit twice as hard
          if (teeth) this.teeth.erupt(b[0], 0, boss.y + 0.6, { hold: 0.9 });
          if (fx) fx.hitBoss(b[0], boss.y, atk);
        }
      }
      // the prism beam throws off crystal shards along its length
      if (prism && breathAmt > 0.2) {
        for (let i = 0; i < 2; i++) {
          const d = Math.random() * len;
          this.shards.emit(mouth.x + d * Math.cos(aim), mouth.y + d * Math.sin(aim) + (Math.random() - 0.5) * 0.5, mouth.z + (Math.random() - 0.5) * 0.6,
            12 + Math.random() * 10, (Math.random() - 0.4) * 4, (Math.random() - 0.5) * 5, 0.35 + Math.random() * 0.25, 0.9 + Math.random() * 0.7);
        }
      }
      for (let i = 0; i < (teeth || fx ? 0 : prism ? 2 : 4); i++) {
        const d = Math.random() * len;
        this.sparks.emit(
          mouth.x + d * Math.cos(aim), mouth.y + d * Math.sin(aim) + (Math.random() - 0.5) * 0.6, mouth.z + (Math.random() - 0.5) * 0.6,
          8 + Math.random() * 10, (Math.random() - 0.3) * 3, (Math.random() - 0.5) * 3,
          0.25 + Math.random() * 0.3, 0.3, 0.05, ...this.skin.spark, 0.9, 1, 2, 0
        );
      }
      // where the beam ends: a splash of sparks, and on the ground dust and a glowing scorch trail
      if (breathAmt > 0.3 && len > 6 && !teeth && !fx) {
        const tx = mouth.x + len * Math.cos(aim), ty = mouth.y + len * Math.sin(aim);
        const ground = ty < 1.0;
        const sy = ground ? 0.1 : ty;
        if (prism) {
          for (let i = 0; i < 2; i++) {
            this.shards.emit(tx, sy + 0.2, mouth.z + (Math.random() - 0.5) * 0.8, -4 + Math.random() * 7, 3 + Math.random() * 6, (Math.random() - 0.5) * 6,
              0.6 + Math.random() * 0.4, 1 + Math.random() * 0.8, 18, ground);
          }
        }
        for (let i = 0; i < 3; i++) {
          this.sparks.emit(
            tx, sy, mouth.z + (Math.random() - 0.5) * 0.8,
            -3 + Math.random() * 8, 2 + Math.random() * 6, (Math.random() - 0.5) * 5,
            0.3 + Math.random() * 0.3, 0.32, 0.05, ...this.skin.spark, 0.9, 1.2, 9, 1
          );
        }
        if (ground) {
          if (Math.random() < 0.5) {
            this.dust.emit(tx, 0.3, (Math.random() - 0.5) * 1.2, -2 + Math.random() * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 2,
              0.7 + Math.random() * 0.5, 0.6, 2.2, 0.5, 0.46, 0.42, 0.5, 2, 0.3, 1);
          }
          this.scorchT = (this.scorchT || 0) - dt;
          if (this.scorchT <= 0) {
            this.scorchT = 0.06;
            this.blasts.mark(tx, mouth.z + (Math.random() - 0.5) * 0.3, 1.3 + Math.random() * 0.5, this.breathColor);
          }
        }
        this.breathGlow = breathAmt;
        if (this.blastLightT <= 0) {
          this.blastLight.position.set(tx - 1, sy + 1.2, mouth.z + 1.2);
          this.blastLight.color.copy(this.breathColor);
        }
      }
      if (this.breathT <= 0) {
        this.beam.set(mouth, 0, 0, 0, this.time);
        for (const b of this.sideBeams) b.set(b.mesh.position, 0, 0, 0, this.time);
      }
    } else if (this.beam.mesh.visible) {
      this.beam.set(this.beam.mesh.position, 0, 0, 0, this.time);
      for (const b of this.sideBeams) b.set(b.mesh.position, 0, 0, 0, this.time);
    }

    this.scroll += this.speed * dt;

    // dragon animation (keeps breathing at reduced rate when the run has ended)
    const animDt = this.state === 'over' ? realDt * 0.5 : this.state === 'dying' ? realDt * 0.6 : dt;
    this.dragon.group.position.set(0, this.y, 0);
    const bodyScale = DRAGON_SCALE * (1 + (CFG.rageScale - 1) * this.rageK);
    this.dragon.group.scale.set(bodyScale * this.skin.hitX, bodyScale, bodyScale); // the skin's build: x only
    this.dragon.setRage(this.rageK);
    const ds = this._dst;
    ds.speed = this.speed;
    ds.grounded = this.grounded;
    ds.vy = this.vy;
    ds.ducking = this.ducking;
    ds.running = playing && this.speed > 0.5;
    ds.dead = this.state === 'dying' || (this.state === 'over' && !this.rig.showroom);
    ds.roar = this.state === 'intro' ? smooth(0, 0.25, this.introT) * smooth(1.6, 0.9, this.introT) : 0;
    ds.breath = breathAmt;
    ds.bite = this.smashT > 0 ? 1 : 0;
    ds.glide = this.gliding;
    this.dragon.update(animDt, ds);
    if (this.dragon.wingDust) this._wingGlitter(dt, breathAmt);
    this.powerShards.update(realDt, this.time, this.y, bodyScale / DRAGON_SCALE);

    // Plate glow: idles softly, charges up, flares when firing, burns during rage
    const night = this.env.nightness;
    const ready = this.charge >= 1;
    const wave = (this.time * (ready ? 0.9 : 0.5)) % 1.6 - 0.2;
    if (breathAmt > 0.01) this.dragon.setGlow(1.5 + 5 * breathAmt, 6 * breathAmt, (this.time * 3) % 1.4 - 0.2);
    else if (this.state === 'intro') this.dragon.setGlow(0.5 + 2.5 * this.dragon.roar, 3 * this.dragon.roar, (this.introT * 0.9) % 1.4 - 0.2);
    else if (this.rageK > 0.05) {
      const flicker = this.rageT > 0 && this.rageT < 1 && Math.floor(this.time * 12) % 2 === 0 ? 0.3 : 1;
      this.dragon.setGlow((1.6 + 0.5 * Math.sin(this.time * 9)) * this.rageK * flicker, 2.5, (this.time * 1.6) % 1.4 - 0.2);
    } else this.dragon.setGlow(0.18 + 0.35 * night + 0.7 * this.charge * this.charge + (ready ? 0.4 * Math.sin(this.time * 5) + 0.6 : 0), ready ? 3.2 : 0.6 * this.charge, wave);

    this._updateDragonLight(night);

    // collisions, close calls and crystals
    let n = 0;
    if (running) {
      n = this.dragon.getHitboxes(this.boxes);
      // the smash is checked first, so anything meeting the jaws breaks before it can hurt
      if (this.smashT > 0) {
        this.smashT -= dt;
        const m = this.dragon.getMouthWorld(this._mouth);
        const sx = this.dragon.group.scale.x / DRAGON_SCALE, sy = this.dragon.group.scale.y / DRAGON_SCALE;
        const bash = this.has('bash'); // SKULL BASH: a longer reach, a shorter wait after a miss
        this.obstacles.inZone(m.x - 1.4 * sx, Math.max(0, m.y - 2.6 * sy), m.x + CFG.smashReach * sx * (bash ? BASH.reach : 1), m.y + 0.9 * sy, (o) => this._smashHit(o));
        if (this.smashT <= 0) this.smashCool = this.smashHit ? CFG.smashRecover : bash ? BASH.miss : CFG.smashMiss;
      } else this.smashCool = Math.max(0, this.smashCool - dt);
      const hit = this.debug ? null : this.obstacles.collide(this.boxes, n);
      if (hit) {
        if (this.bootcamp) {
          hit.dead = true;
          this._explode(hit, 0);
          this._popup('Again!', hit.x, 3.2, 'close');
          // the step comes back once; missed twice, Bootcamp moves on (it must never trap anyone)
          if (hit.script && !hit.script.retried) this.obstacles.script.unshift({ ...hit.script, retried: true });
          if (this.bootcamp.wait?.o === hit) { this.bootcamp.wait = null; this.hud.coach(''); }
          this.graceT = 0.6;
        } else if (this.ghostT > 0) {
          // SANDFORM: it passes through the sand (nothing breaks, nothing scores)
        } else if (this.hurtT > 0) {
          hit.dead = true; // just hit: whatever touches it breaks, for nothing
          this._explode(hit, 0);
        } else if (hit.smash === 'parry' && (this.rageT > 0 || this.graceT > 0)) this._parry(hit); // Rage shrugs a ram off
        else if (this.rageT > 0 && hit.smash === 'reflect') {
          // in Kaiju Rage, shells and missiles that touch you are batted straight back
          this.obstacles.reflect(hit, this.speed);
          this.audio.reflect();
          this._popup('RAGE REFLECT!', hit.x, hit.y + 1.2, 'close');
          this._event('reflect');
        } else if (this.rageT > 0 || this.graceT > 0) {
          hit.dead = true; // Kaiju Rage smashes straight through
          this._explode(hit);
        } else if (this.has('sand') && this.sandLeft > 0) this._sandform();
        else if (this.wild) this._hurt(hit);
        else this._die();
      }
      if (this.state === 'running') {
        let rear = Infinity;
        for (let i = 0; i < n; i++) rear = Math.min(rear, this.boxes[i][0]);
        this.obstacles.passed(rear, (o, clearance) => this._passObstacle(o, clearance));
      }
    }
    this._crystalOpts.magnet = this.has('magnet') ? Math.max(this.rageK, POW.magnetPull) : this.rageK;
    this._crystalOpts.homeY = this.y;
    this._crystalOpts.reach = this.has('field') && this.rageK > 0.1 ? FIELD.reach : this.has('magnet') ? POW.magnetReach : 9;
    this.crystals.snow.value = this.env.biome.snow;
    this.crystals.update(dt, this.speed, this.boxes, this.state === 'running' ? n : 0, this._crystalOpts);

    // projectile trails and incoming-fire warnings
    const bossOn = this.boss.active || this.boss.state === 'dying' ? 1 : 0;
    let rotor = this.boss.sound === 'rotor' ? bossOn : 0;
    let treads = this.boss.sound === 'treads' ? bossOn : 0;
    for (const o of this.obstacles.active) {
      if (o.type === 'shell' || o.type === 'missile') {
        this.sparks.emit(o.x + 0.4, o.y, 0, 2 + Math.random() * 2, (Math.random() - 0.5), (Math.random() - 0.5), 0.12, 0.25, 0.05, 1.6, 0.8, 0.3, 0.9, 1, 0, 0);
        if (o.type === 'missile') this.dust.emit(o.x + 0.5, o.y, 0, 1, 0.3, 0, 0.6, 0.25, 0.9, 0.55, 0.55, 0.55, 0.35, 1.5, 0.2, 1);
      } else if (o.type === 'heli' && o.x > -10 && o.x < 50) rotor = Math.max(rotor, 0.55);
      else if (o.type === 'tank' && !o.dead && o.x > -8 && o.x < 34) treads = Math.max(treads, 1 - Math.abs(o.x - 4) / 30);
      else if (o.type === 'shock' && Math.random() < 0.7) this.dust.emit(o.x + 0.3, 0.3, (Math.random() - 0.5) * 3, 2 + Math.random() * 2, 1.5 + Math.random() * 2, (Math.random() - 0.5), 0.6, 0.5, 1.6, 0.42, 0.38, 0.34, 0.6, 1.4, -0.3, 1);
      else if (o.type === 'ptero' && !o.cried && o.x < 40 && running) { o.cried = true; this.audio.screech(o.x); }
      else if (o.type === 'artillery' && o.fallT >= 0 && !o.landed) {
        if (!o.cried && running) { o.cried = true; this.audio.meteorWhistle(o.x, 1); } // an incoming shell
      } else if (o.type === 'meteor' && o.fallT >= 0 && !o.landed) {
        if (!o.cried && running) { o.cried = true; this.audio.meteorWhistle(o.x, 1); }
        const b = o.model.userData.ball.position;
        this.sparks.emit(o.x + b.x, b.y, 0, 3 + Math.random() * 3, 4 + Math.random() * 3, (Math.random() - 0.5) * 2, 0.3, 0.6, 0.1, 1.8, 0.6, 0.15, 1, 1, 0, 1);
        this.dust.emit(o.x + b.x + 0.4, b.y + 0.4, 0, 2, 2.5, 0, 1.2, 0.5, 2.2, 0.16, 0.13, 0.12, 0.55, 1.2, -0.2, 1);
      }
    }
    const warns = this._warns;
    warns.length = 0;
    if (running) {
      const lists = [this.obstacles.warnings, this.boss.warnings];
      for (const list of lists) {
        for (const w of list) {
          if (warns.length >= this._warnList.length) break;
          const p = this._toScreen(w.x, w.y);
          const e = this._warnList[warns.length];
          e.x = Math.min(window.innerWidth - 30, Math.max(30, p.x));
          e.y = Math.min(window.innerHeight - 70, Math.max(60, p.y));
          e.kind = w.kind === 'smash' ? 'smash' : w.y < 1.5 ? 'low' : 'mid';
          warns.push(e);
        }
      }
      if (warns.length > this.warnCount) this.audio.warning();
    }
    this.warnCount = warns.length;
    this.hud.setWarnings(warns);
    this.obstacles.night = night;
    this.audio.setRotor(running ? rotor : 0);
    this.audio.setTreads(running ? treads : 0);
    this._scoreMusic(realDt);

    // world
    const near = this.rig.blend;
    this.terrain.update(this.scroll, near);
    this.scenery.update(this.scroll, near);
    const groundSpeed = this.speed * (this.state === 'over' ? 0 : 1);
    this.city.update(dt, groundSpeed, this.scroll, night, this.rig.blend);
    this.volcano.update(dt, groundSpeed, this.time);
    this.jungle.update(this.time);
    this.frost.update(this.time);
    this.harbor.update(dt, this.scroll, this.time);
    this.hollow.update(this.time);
    // the volcano's ash and lava veins ease in and out with the level
    const ashT = this.level.biome === 'volcano' ? 1 : 0;
    const tu = this.terrain.uniforms;
    tu.uAsh.value += (ashT - tu.uAsh.value) * (1 - Math.exp(-realDt * 2.5));
    tu.uLava.value = tu.uAsh.value;
    // Night City's flat street grid eases in and out the same way
    tu.uCity.value += ((this.level.biome === 'city' ? 1 : 0) - tu.uCity.value) * (1 - Math.exp(-realDt * 2.5));
    tu.uJungle.value += ((this.level.biome === 'jungle' ? 1 : 0) - tu.uJungle.value) * (1 - Math.exp(-realDt * 2.5));
    tu.uSnow.value += ((this.level.biome === 'frost' ? 1 : 0) - tu.uSnow.value) * (1 - Math.exp(-realDt * 2.5));
    tu.uHarbor.value += ((this.level.biome === 'harbor' ? 1 : 0) - tu.uHarbor.value) * (1 - Math.exp(-realDt * 2.5));
    tu.uHollow.value += ((this.level.biome === 'hollow' ? 1 : 0) - tu.uHollow.value) * (1 - Math.exp(-realDt * 2.5));
    tu.uNight.value = night;
    tu.uTime.value = this.time;
    if (this.volcano.active && this.state !== 'over') this._volcanoAir(realDt);
    this._sandstorm(dt);
    this.debris.update(dt, this.speed * (this.state === 'over' ? 0 : 1));
    this.blasts.update(dt, this.speed * (this.state === 'over' ? 0 : 1), this.time, this.env.hemi);
    // chargers kick up a trail of dust, so you can see them coming in fast
    if (this.state === 'running') {
      for (const o of this.obstacles.active) {
        if ((o.type !== 'boulder' && o.type !== 'jeep' && o.type !== 'thornpod' && o.type !== 'snowball' && o.type !== 'forklift' && o.type !== 'crab' && o.type !== 'toad') || o.dead || o.x > 90 || Math.random() > dt * 22) continue;
        const ash = this.level.biome === 'volcano', earth = this.level.biome === 'jungle', snowy = this.level.biome === 'frost';
        this.dust.emit(o.x + o.width * 0.45, 0.25, o.group.position.z + (Math.random() - 0.5) * 1.2, 2 + Math.random() * 3, 0.6 + Math.random(), (Math.random() - 0.5),
          0.8 + Math.random() * 0.5, 0.5, 1.9, ash ? 0.3 : earth ? 0.36 : snowy ? 0.85 : 0.62, ash ? 0.24 : earth ? 0.3 : snowy ? 0.9 : 0.54, ash ? 0.22 : earth ? 0.2 : snowy ? 0.98 : 0.42, 0.5, 2, 0.2, 1);
      }
    }
    const flag = this.flags.update(this.dist, 1 / CFG.scoreRate, this.rig.blend, this.time);
    if (flag && this.state === 'running') {
      this._popup(`PAST ${flag.name.split(' ')[0].toUpperCase()}!`, 1.5, 4.4, 'close');
      this.audio.passed();
    }
    // supply drops: run through a crate, smash it or burn it to open it
    this.supply.update(dt, this.speed * (this.state === 'over' ? 0 : 1), this.state === 'running', this.obstacles.active, this.time);
    const drop = this.supply.drop;
    if (drop && this.state === 'running') {
      const touch = drop.x > -1.6 && drop.x < 2.6 && this.y < drop.y + 1.0;
      const smashed = this.smashT > 0 && drop.x > -0.5 && drop.x < 4.5 && drop.y < 3.5;
      const burned = this.breathT > 0 && drop.x > 1 && drop.x < CFG.breathRange && drop.y < 6;
      if (touch || smashed || burned) this._takeDrop(drop);
    }
    if (this.magnetT > 0) {
      this.magnetT -= dt;
      for (const c of this.crystals.items) c.mag = 1; // every crystal ahead homes in
    }
    // a glide carries the Moth Queen above the crystal arcs (they follow the normal jump): the crystals passing just
    // under her wings drift up to her, so gliding doesn't cost her the combo (it did: the bot lost a quarter of its points)
    if (this.gliding) for (const c of this.crystals.items) if (!c.mag && c.x > -1 && c.x < 4 && c.y < this.y + 2.4) c.mag = 1;
    if (this.blastLightT > 0) {
      this.blastLightT -= dt;
      this.blastLight.position.x -= this.speed * dt;
      const k = Math.max(0, this.blastLightT / 0.4);
      this.blastLight.intensity = this.blastPeak * k * k;
    } else if (this.breathGlow > 0) this.blastLight.intensity = 26 * this.breathGlow; // the breath lights its impact
    else if (this.blastLight.intensity) this.blastLight.intensity = 0;
    this.env.scrollClouds(this.scroll);
    // the Desert has a day/night cycle; the City and the Volcano keep their own fixed hour
    if (running && this.level.time == null) this.dayT += (this.speed * dt * CFG.scoreRate) / CFG.dayLength;
    this.env.setTimeOfDay(this.dayT);
    const ground = this.speed * (this.state === 'over' ? 0 : 1);
    if (playing && this.effects.particles && !this.reducedMotion && this.renderer.quality.density >= 0.7) this._weather(dt);
    this.dust.update(dt, ground);
    this.sparks.update(dt, ground);
    this.footprints.update(dt, this.speed);
    this.teeth.update(dt, this.state === 'over' ? 0 : this.speed);
    for (const k in this.attacks) { const fx = this.attacks[k]; fx.setLight(1 - 0.62 * this.env.nightness); fx.tick(dt, this.state === 'over' ? 0 : this.speed); }
    this.shards.update(dt, this.state === 'over' ? 0 : this.speed);
    if (this.burstT > 0) {
      this.burstT += realDt;
      const k = Math.min(1, this.burstT / 0.55), r = 1 + 7.5 * (1 - (1 - k) ** 2);
      this.burstRing.visible = k < 1;
      this.burstRing.position.set(1.5, 0.25, 0);
      this.burstRing.scale.set(r, 1, r * 0.8);
      this.burstRing.material.opacity = 1 - k;
      if (k >= 1) this.burstT = 0;
    }
    if (this.state !== 'loading') runAOQueue(this.state === 'running' ? 2 : 6); // baked shading, a slice per frame
    this._contactShadows();
    const pxScale = this.renderer.pixelHeight / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    this.dust.uniforms.uScale.value = pxScale;
    this.sparks.uniforms.uScale.value = pxScale;
    // dust takes on scene light: warm sand by day, cool and dim by night
    const sunK = Math.min(1, this.env.light.intensity / 6) * (1 - night);
    this.dust.uniforms.uTint.value.setRGB(0.12, 0.14, 0.2).lerp(this._dustDay.copy(this.env.light.color).multiplyScalar(0.55).addScalar(0.5), sunK);

    const ro = this._rigOpts;
    ro.aspect = this.renderer.aspect;
    ro.width = this.renderer.width;
    ro.height = this.renderer.height;
    ro.dragonY = this.y;
    ro.speed = this.speed;
    ro.rage = this.rageK;
    ro.dead = this.state === 'dying' || this.state === 'over' ? 1 : 0;
    ro.boss = this.boss.active ? 1 : 0;
    ro.entering = this.boss.state === 'enter';
    this.rig.update(realDt, ro);
    this.env.update(realDt, this.camera, this.time, this.rig.blend);
    this.renderer.renderer.toneMappingExposure = this.env.exposure;
    this._grade(night);
    if (this.dragon.moonlight) this.dragon.moonlight.value = this.env.biome.hol;
    // heat haze sits on the horizon line, wherever the camera pitch puts it on screen
    const dir = this.camera.getWorldDirection(this._dir);
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    this.renderer.setHaze((1 - night) * smooth(-2, 12, this.env.sunElev), 0.5 - (0.5 * dir.y) / Math.sqrt(1 - dir.y * dir.y) / tanHalf);
    this.audio.setWind(Math.min(1, this.speed / CFG.maxSpeed), this.stormK || 0);

    this.flash *= Math.exp(-realDt * 4);
    this.hud.setScore(this.score, realDt);
    this.hud.setCharge(this.charge, ready && running);
    this.hud.setRage(this.rage, this.rageT > 0, this.rageT > 0 && this.rageT < 1.2, this.rageReady && running);
    if (running) this._updateRival(realDt);
    if (this.choiceDue && this.state === 'running') this._tryChoice(realDt); // (last: the frame it opens on is a whole one)
  }
}
