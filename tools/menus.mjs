// Responsive UI regression test, in two halves side by side (each in its own browser): the menus and settings, and the
// runs (the Wild Run's choices, hearts and results, a classic run, the World Tour).
//   node tools/menus.mjs [output directory for screenshots] [--only menus|runs]
import assert from 'node:assert/strict';
import path from 'node:path';
import { Session, sleep } from './lib/cdp.mjs';
import { serve, args } from './lib/server.mjs';

const A = args();
const screens = [[1366,768], [1280,720], [1024,768], [768,1024], [844,390], [667,375], [390,844], [360,740], [320,568]];
const server = await serve();
const out = A._[0];

async function suite(name, body) {
  if (A.only && A.only !== name) return;
  const session = await Session.launch({ w: 1366, h: 768 });
  const evaluate = async (code) => {
    const value = await session.evaluate(code);
    assert(!value?.__error, value?.__error);
    return value;
  };
  const click = (selector) => evaluate(`document.querySelector('${selector}').click()`);
  const snapshot = async (shot) => {
    if (out) await session.screenshot(path.join(out, shot + '.png'));
  };
  async function resize(width, height) {
    const mobile = width <= 844;
    await session.send('Emulation.setDeviceMetricsOverride', { width, height, mobile, deviceScaleFactor: 1 });
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    await sleep(220);
  }
  /** Every selector must be whole on every screen, not covered if it is a button, and a card must hold all its text. */
  async function check(what, selectors, before = '') {
    const errors = [];
    for (const [w,h] of screens) {
      await resize(w,h);
      if (before) { await evaluate(before + ';1'); await sleep(60); }
      const clipped = await evaluate(`(${JSON.stringify(selectors)}).filter(sel => {
        const el = document.querySelector(sel);
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width/2, r.y + r.height/2);
        return !r.width || (el.classList.contains('wcard') && el.scrollHeight > el.clientHeight + 2) ||
          r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight ||
          (el.tagName === 'BUTTON' && !el.contains(hit));
      })`);
      if (clipped.length) errors.push([w, h, clipped.join(' ')]);
      await snapshot(what + w);
    }
    console.log(errors.length ? 'FAIL' : 'pass', what, errors.length ? JSON.stringify(errors) : 'on all screens');
    if (errors.length) process.exitCode = 1;
  }
  try {
    await body({ session, evaluate, click, snapshot, resize, check });
    const errors = session.logs.filter(l => /^\[(exception|error)\]/.test(l));
    assert.deepEqual(errors, []);
  } finally {
    await session.close();
  }
}

const menus = ({ session, evaluate, click, snapshot, resize, check }) => (async () => {
  await session.navigate(server.url + '?debug&seed=7');
  assert(await session.waitState('title', 60000), 'title');
  await sleep(1100);
  await check('start', ['#btn-start', '#btn-monsters']);
  await resize(1366,768);
  await click('#btn-monsters');
  await sleep(450);
  await snapshot('collection');
  await click('#mon-grid .mon-card button:not([hidden])');
  await resize(390,844);
  await snapshot('collectionPhone');
  await click('#btn-monsters-close');
  await click('#btn-settings');
  for (const key of ['grain', 'bloom', 'particles', 'shake', 'shadows']) await click('#set-' + key);
  await snapshot('settings');
  assert(await evaluate(`(() => {
    const g=window.__game;
    return !g.renderer.bloom.enabled && !g.renderer.grade.uniforms.uGrain.value &&
      !g.rig.shakeEnabled && !g.dust.enabled && !g.env.light.shadow.autoUpdate;
  })()`));
  await click('#btn-settings-close');
  await session.navigate(server.url + '?debug&seed=8');
  assert(await session.waitState('title', 60000));
  assert(await evaluate('Object.values(window.__game.effects).every(v=>!v)'));
  await click('#btn-settings');
  for (const key of ['grain', 'bloom', 'particles', 'shake', 'shadows']) await click('#set-' + key);
  await click('#btn-settings-close');
  // Check resizing and the preset caps with a real DPR-2 drawing buffer.
  await session.send('Emulation.setDeviceMetricsOverride', {width: 390, height: 844, mobile: true, deviceScaleFactor: 2});
  for (const name of ['verylow', 'low', 'medium', 'high', 'auto']) {
    await evaluate(`window.__game._setQuality('${name}', false);true`);
    await sleep(450);
    assert(await evaluate(`(() => {
      const r = window.__game.renderer;
      return r.bloom.enabled === r.quality.bloom && r.light.castShadow === !!r.quality.shadow &&
        r.composer.renderTarget1.width === r.renderer.domElement.width &&
        r.scenePass.target.height === r.renderer.domElement.height;
    })()`), name);
  }
  // a newcomer sees only Play and the monster; later the classic runs open below
  await evaluate('window.__game.hud.setNewcomer(true);1');
  await check('newcomer', ['#btn-start', '#btn-monsters']);
  assert(await evaluate("['#classic', '#btn-daily', '.missions'].every((s) => [...document.querySelectorAll('#title-screen ' + s)].every((e) => !e.getClientRects().length))"), 'a newcomer sees only Play and the monster');
  // someone who opens a colleague's challenge sees it above Play
  await evaluate('window.__game.hud.setChallenge(123456);1');
  await check('challenge', ['#challenge', '#btn-start']);
  await evaluate('window.__game.hud.setChallenge(0); window.__game.hud.setNewcomer(false);1');
  // the week, with its longest texts (nothing shared runs here, so the numbers are made up)
  const week = (run) => `window.__game.hud.setWeek({ c: { name: 'COLOSSAL AURORA SERPENT', share: 0.63, marks: 2 }, next: { need: 0.75, pay: 80 }, card: [1,1,0,1,0,0,0].map(Boolean), today: 4, day: { need: 5, pay: 100 },
    news: 'Aleksandra Konstantinopolskaya and 11 others passed you. The Colossus went from 31% to 63% down.', run: ${run} })`;
  await evaluate(week('null') + ';1');
  await check('week', ['#week-news', '#week-boss .wk-bar', '#week-days', '#week-next'], "document.querySelector('#week').scrollIntoView({block:'center'})");
  assert(await evaluate("(() => { const w = document.querySelector('#week'); return w.scrollWidth <= w.clientWidth + 1 && [...w.querySelectorAll('*')].every((e) => e.getBoundingClientRect().right <= w.getBoundingClientRect().right + 1); })()"), 'the week stays inside its box');
  await evaluate(`document.querySelector('#title-screen').classList.add('hidden'); document.querySelector('#gameover').classList.remove('hidden');
    ${week("{ dealt: 1234, lines: ['Day 5 of your week: +100 crystals', \"Last week's Colossus: +300 crystals\"] }")};1`);
  await check('weekOver', ['#over-week .wk-bar', '#over-week small', '#over-week .tro-new:last-child'], "document.querySelector('#over-week').scrollIntoView({block:'center'})");
  // challenging a colleague, and the text to copy by hand where the clipboard is refused
  await evaluate("document.querySelector('#btn-challenge').hidden = false; document.querySelector('#gameover').scrollTop = 0;1");
  await check('invite', ['#btn-restart', '#btn-challenge'], "document.querySelector('#btn-challenge').scrollIntoView({block:'center'})");
  await evaluate("(async () => { navigator.clipboard.writeText = async () => { throw 1; }; await window.__game.hud.copy('btn-challenge', 'I scored 123,456 in No Internet Dragon. Beat it: https://example.invalid/artifact/0123456789012345678901#beat-123456'); return 1; })()");
  await check('copyByHand', ['#share-text'], "document.querySelector('#share-text').scrollIntoView({block:'center'})");
  assert(await evaluate("(() => { const t = document.querySelector('#share-text'); return t.selectionEnd - t.selectionStart === t.value.length; })()"), 'the text to copy is selected');
  await evaluate("document.querySelector('#share-text').classList.add('hidden'); document.querySelector('#btn-challenge').hidden = true;1");
  await evaluate("document.querySelector('#gameover').classList.add('hidden'); document.querySelector('#title-screen').classList.remove('hidden');1");
  await click('#classic summary');
  await check('classicTop', ['#levels button:first-child'], "document.querySelector('#levels').scrollIntoView({block:'center'})");
  await check('classicEnd', ['#btn-tour', '#btn-rush'], "document.querySelector('#btn-tour').scrollIntoView({block:'center'})");
})();

const runs = ({ session, evaluate, click, snapshot, resize, check }) => (async () => {
  await session.navigate(server.url + '?debug&seed=7');
  assert(await session.waitState('title', 60000), 'title');
  // the Wild Run: its choices (with the longest texts), its hearts and all its powers, and its game-over screen
  await resize(390,844);
  await click('#btn-start');
  assert(await session.waitState('running', 15000));
  assert.equal(await evaluate('window.__game.wild.hearts'), 3);
  const cards = ['#choice-title', '.wcard:nth-child(1)', '.wcard:nth-child(2)', '.wcard:nth-child(3)'];
  await evaluate("(() => { const g = window.__game; g.obstacles.active.forEach((o) => { o.dead = true; }); g.wild.offer = () => [{ world: 0, power: 'burst' }, { world: 0, power: 'glass' }, { world: 0, power: 'sand' }]; g._openChoice(); return 1; })()");
  await sleep(400);
  await check('choice', cards);
  await evaluate("(() => { const g = window.__game; g._choose(0); g.wild.hearts = 2; g.wild.offer = () => [{ world: 6, power: 'dive' }, { world: 7, bonus: 1000 }, { world: 3, power: 'glass' }]; g._openChoice(); return 1; })()");
  await sleep(400);
  await check('choiceWorlds', cards);
  await evaluate("(() => { const g = window.__game; g._choose(2); g.stepHook = () => g.obstacles.active.forEach((o) => { o.dead = true; }); g.wild.powers = ['flap','bash','sand','field','dive','burst','scale','magnet','turbo','deep','fuse','iron','slayer','rage','dare']; g._applyPowers(); g._showWild(); return 1; })()");
  await sleep(2600);
  await check('playWild', ['#score', '#hearts', '#powers', '#charge', '#rage', '#btn-pause']);
  await evaluate('window.__game.stepHook = null; window.__game._die();1');
  assert(await session.waitState('over', 10000));
  await sleep(500);
  await evaluate('window.__game.hud.hideReveal();1');
  await check('resultsWild', ['#btn-menu-over', '#btn-restart', '.over-title', '#over-next']);
  await click('#btn-menu-over');
  assert(await session.waitState('title', 3000));
  // a level's card starts a classic run there
  await resize(390,844);
  await evaluate("document.querySelector('#classic').open = true;1");
  await click('#levels button:last-child');
  assert(await session.waitState('running', 15000));
  assert.equal(await evaluate("window.__game.level.short + '/' + !!window.__game.wild"), 'Hollow/false');
  await sleep(2300);
  await check('play', ['#score', '#charge', '#rage', '#btn-pause']);
  await click('#btn-pause');
  await resize(667,375);
  await snapshot('pause');
  await click('#pause-music');
  await click('#pause-sound');
  await click('#btn-resume');
  await evaluate('window.__game._die()');
  assert(await session.waitState('over', 10000));
  await sleep(500);
  await check('results', ['#btn-menu-over', '#btn-restart', '.over-title']);
  await click('#over-details summary');
  await snapshot('details');
  await click('#btn-menu-over');
  assert(await session.waitState('title', 3000));
  await resize(1280,720);
  await evaluate("document.querySelector('#classic').open = true;1");
  await click('#btn-tour');
  assert(await session.waitState('running', 10000));
  const route = await evaluate("window.__game.modeRun.stages.filter(s => s.boss).map(s => s.bossId)");
  assert.deepEqual(route, ['gunship','dreadnought','stormwing','ironhorn','serpent','tidewarden','lanternmaw']);
})();

try {
  await Promise.all([suite('menus', menus), suite('runs', runs)]);
} finally {
  await server.close();
}
