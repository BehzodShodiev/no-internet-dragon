// Offline asset generation. Render the game's own models once, with no second renderer at runtime.
import fs from 'node:fs';
import { Session, sleep } from './lib/cdp.mjs';
import { serve } from './lib/server.mjs';

const { url, close } = await serve();
const s = await Session.launch({ w: 240, h: 240 });
try {
  await s.navigate(url);
  if (!await s.waitState('title', 90000)) throw Error('Game did not load');
  const ids = ['kaiju', 'ghidorah', 'mothra', 'stormwing', 'rex', 'ramhead', 'dunegolem', 'geode'];
  const setup = await s.evaluate(`(() => {
    const g = window.__game;
    // Force a stable landscape projection for the square captures.
    g.rig.intro = 0;
    g._setQuality('high', false);
    g.dayT = 0.25;
    for (const id of ['title-screen','hud','toast']) document.getElementById(id).style.display = 'none';
    const cam = g.camera;
    g.rig.update = () => {
      const p = g.dragon.group.position;
      const flying = ['stormwing', 'mothra'].includes(g.monster.id);
      cam.position.set(p.x + 4.8, p.y + (flying ? 5 : 2.7), 5.8);
      cam.lookAt(p.x + 0.52, p.y + 1.5, 0);
      cam.fov = flying ? 46 : 36;
      cam.updateProjectionMatrix();
    };
    const cv = window.atlas = document.createElement('canvas');
    cv.width = 4 * 112;
    cv.height = 2 * 112;
    return true;
  })()`);
  if (setup !== true) throw Error(JSON.stringify(setup));
  for (const [i, id] of ids.entries()) {
    await s.evaluate(`window.__game.selectMonster('${id}', true); true`);
    await sleep(700);
    const frame = await s.send('Page.captureScreenshot', { format: 'png' });
    const ok = await s.evaluate(`(async () => {
      const img = new Image();
      img.src = 'data:image/png;base64,${frame.result.data}';
      await img.decode();
      window.atlas.getContext('2d').drawImage(img,${i%4*112},${Math.floor(i/4)*112},112,112);
      return window.__game.monster.id;
    })()`);
    if (ok !== id) throw Error('Failed to render ' + id);
  }
  const data = await s.evaluate("window.atlas.toDataURL('image/webp',0.76).split(',')[1]");
  fs.writeFileSync(new URL('../src/portraits.webp', import.meta.url), Buffer.from(data, 'base64'));
} finally {
  await s.close();
  await close();
}
