// Responsive UI regression test. Pass an output directory to keep screenshots.
import assert from 'node:assert/strict';
import path from 'node:path';
import { Session, sleep } from './lib/cdp.mjs';
import { serve } from './lib/server.mjs';

const screens = [[1366,768], [1280,720], [1024,768], [768,1024], [844,390], [667,375], [390,844], [360,740], [320,568]];
const server = await serve();
const session = await Session.launch({ w: 1366, h: 768 });
const out = process.argv[2];
const evaluate = async (code) => {
  const value = await session.evaluate(code);
  assert(!value?.__error, value?.__error);
  return value;
};
const click = (selector) => evaluate(`document.querySelector('${selector}').click()`);
const snapshot = async (name) => {
  if (out) await session.screenshot(path.join(out, name + '.png'));
};
async function resize(width, height) {
  const mobile = width <= 844;
  await session.send('Emulation.setDeviceMetricsOverride', { width, height, mobile, deviceScaleFactor: 1 });
  await session.send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
  await sleep(220);
}
async function check(name, selectors) {
  const errors = [];
  for (const [w,h] of screens) {
    await resize(w,h);
    const clipped = await evaluate(`(${JSON.stringify(selectors)}).filter(sel => {
      const el = document.querySelector(sel);
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width/2, r.y + r.height/2);
      return !r.width || r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight ||
        (el.tagName === 'BUTTON' && !el.contains(hit));
    })`);
    if (clipped.length) errors.push([name, w, h, clipped]);
    await snapshot(name + w);
  }
  console.log(name, errors.length ? errors : 'all viewports passed');
  if (errors.length) process.exitCode = 1;
}
try {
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
  await resize(390,844);
  await click('#levels button:last-child');
  assert.equal(await evaluate("document.querySelector('#run-label').textContent"), 'Run Lantern Hollow');
  await click('#btn-start');
  assert(await session.waitState('running', 15000));
  await sleep(2300);
  await check('play', ['#score','#charge','#rage','#btn-pause']);
  await click('#btn-pause');
  await resize(667,375);
  await snapshot('pause');
  await click('#pause-music');
  await click('#pause-sound');
  await click('#btn-resume');
  await evaluate('window.__game._die()');
  assert(await session.waitState('over', 10000));
  await sleep(500);
  await check('results', ['#btn-menu-over','#btn-restart','.over-title']);
  await click('#over-details summary');
  await snapshot('details');
  await click('#btn-menu-over');
  assert(await session.waitState('title', 3000));
  await resize(1280,720);
  await click('#btn-tour');
  assert(await session.waitState('running', 10000));
  const route = await evaluate("window.__game.modeRun.stages.filter(s => s.boss).map(s => s.bossId)");
  assert.deepEqual(route, ['gunship','dreadnought','stormwing','ironhorn','serpent','tidewarden','lanternmaw']);
  const errors = session.logs.filter(l => /^\[(exception|error)\]/.test(l));
  assert.deepEqual(errors, []);
} finally {
  await session.close();
  await server.close();
}
