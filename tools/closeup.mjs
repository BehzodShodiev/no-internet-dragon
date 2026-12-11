// Close-up screenshots of a monster on the title screen, for judging models.
//   node tools/closeup.mjs <outDir> [--quality high] [--monster kaiju] [--skin 0] [--level 1] [--tag name] [--day 0.25]
//     [--noglow 1] [--views side,front,head,back,game] [--pose run|duck|jump|smash|breath] [--boxes 1] [--silhouette 1]
//     [--size 1280x720]
// Writes <tag>-<view>.png for each view. --pose holds the monster in that pose (as mid-run); --boxes draws its
// hitboxes over the shots (the Kaiju's, which every monster uses: the body should fill them) and its mouth;
// --silhouette draws the monster flat black on white, to judge its outline. 'game' is about the 2D camera's distance.
import path from 'node:path';
import { Session, sleep } from './lib/cdp.mjs';
import { serve, args } from './lib/server.mjs';

const A = args();
const out = A._[0];
if (!out) { console.log('usage: node tools/closeup.mjs <outDir> [--quality high] [--monster kaiju] [--skin 0] [--level 1] [--tag name] [--views side,front] [--pose run] [--boxes 1] [--silhouette 1]'); process.exit(1); }
const quality = A.quality || 'high';
const monster = A.monster || 'kaiju';
const pose = A.pose || '';
const tag = A.tag || `${monster}-${quality}${pose ? '-' + pose : ''}`;
const [W, H] = String(A.size || '1280x720').split('x').map(Number);
// camera offsets from the monster's middle: [x, y, z], look-at offset [x, y, z], fov
const VIEWS = {
  side: [[0.3, 0.5, 7.2], [0.3, 0.1, 0], 30],
  front: [[5.2, 1.0, 4.2], [0.6, 0.2, 0], 30],
  head: [[3.6, 1.0, 2.6], [1.75, 0.75, 0], 26],
  back: [[-4.6, 2.2, 4.4], [0, 0.2, 0], 30],
  game: [[4, 1.2, 17], [4, 0.9, 0], 30], // about what the 2D camera shows
};
const views = String(A.views || 'side,front,head,back').split(',');
const POSES = {
  run: '{ speed: 14, grounded: true, vy: 0, ducking: false, running: true }',
  duck: '{ speed: 14, grounded: true, vy: 0, ducking: true, running: true }',
  jump: '{ speed: 14, grounded: false, vy: 5, ducking: false, running: true }',
  smash: '{ speed: 14, grounded: true, vy: 0, ducking: false, running: true, bite: 1 }',
  breath: '{ speed: 14, grounded: true, vy: 0, ducking: false, running: true, breath: 1 }',
};

const { url, close } = await serve(A.url);
const s = await Session.launch({ w: W, h: H });
await s.navigate(url);
if (!(await s.waitState('title', 120000))) { console.log('no title'); process.exit(1); }
const setup = await s.evaluate(`(async () => { const g = window.__game;
  g.selectLevel(${Number(A.level || 1) - 1}, true);
  g._setQuality('${quality}', false);
  g.selectMonster('${monster}', true);
  ${A.skin != null ? `g.selectSkin(${Number(A.skin)});` : ''}
  ${A.day != null ? `g.dayT = ${Number(A.day)}; g.env.setTimeOfDay(g.dayT);` : ''}
  ${A.noglow ? 'g.dragon.setGlow(0, 0, -1); g.dragon.setGlow = () => {};' : ''}
  for (const id of ['title-screen', 'hud', 'toast']) document.getElementById(id).style.display = 'none';
  window.__cam = null;
  const rig = g.rig, up = rig.update.bind(rig);
  rig.update = (dt, o) => { up(dt, o); const c = window.__cam; if (!c) return;
    const p = g.dragon.group.position; const cx = p.x, cy = p.y + 1.25;
    g.camera.fov = c[2]; g.camera.position.set(cx + c[0][0], cy + c[0][1], c[0][2]);
    g.camera.lookAt(cx + c[1][0], cy + c[1][1], c[1][2]); g.camera.updateProjectionMatrix(); };
  ${POSES[pose] ? `{ const d = g.dragon, held = ${POSES[pose]}; const u = d.update.bind(d);
    d.update = (dt, st) => { d.__bt = held.breath ? (d.__bt || 0) + dt : 0; return u(dt, { ...st, ...held, breath: held.breath ? Math.min(1, d.__bt * 8) : 0 }); }; }` : ''}
  ${A.silhouette ? `{ const B = g.burstRing.material.constructor;
    const black = new B({ color: 0x000000, fog: false });
    for (const c of g.scene.children) if (c !== g.dragon.group && !c.isLight) c.visible = false;
    g.dragon.group.traverse((o) => { if (o.isMesh) o.material = black; });
    g.scene.background = new (g.dragon.glowColor.constructor)(0xffffff); }` : ''}
  ${A.boxes ? `{ const cv = document.createElement('canvas'); cv.width = innerWidth; cv.height = innerHeight;
    cv.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:99';
    document.body.appendChild(cv); const ctx = cv.getContext('2d');
    const V3 = g.dragon.group.position.constructor, boxes = Array.from({ length: 8 }, () => new Float32Array(4)), v = new V3(), m = new V3();
    const P = (x, y) => { v.set(x, y, 0).project(g.camera); return [(v.x + 1) / 2 * cv.width, (1 - v.y) / 2 * cv.height]; };
    const draw = () => { ctx.clearRect(0, 0, cv.width, cv.height); const n = g.dragon.getHitboxes(boxes);
      ctx.lineWidth = 2; ctx.strokeStyle = '#ff2a6a';
      for (let i = 0; i < n; i++) { const b = boxes[i]; const a = P(b[0], b[1]), c = P(b[2], b[3]); ctx.strokeRect(a[0], c[1], c[0] - a[0], a[1] - c[1]); }
      g.dragon.getMouthWorld(m); const q = P(m.x, m.y); ctx.fillStyle = '#00e0ff'; ctx.fillRect(q[0] - 4, q[1] - 4, 8, 8);
      requestAnimationFrame(draw); };
    draw(); }` : ''}
  return g.monster.id + ' ' + g.renderer.qualityName + ' detail ' + (g.dragon.detail || 'std') + (g.dragon.sculptTris ? ' tris ' + g.dragon.sculptTris + ' built in ' + g.dragon.buildMs + ' ms' : ''); })()`);
console.log(setup);
await sleep(2500); // a pending model swap and its shader compile
for (const name of views) {
  await s.evaluate(`window.__cam = ${JSON.stringify(VIEWS[name])}; 1`);
  await sleep(700);
  await s.screenshot(path.join(out, `${tag}-${name}.png`));
}
console.log(await s.evaluate(`(() => { const g = window.__game; return 'now: detail ' + (g.dragon.detail || 'std') + ', programs ' + g.renderer.renderer.info.programs.length + ', buffer ' + g.renderer.renderer.domElement.width + 'x' + g.renderer.renderer.domElement.height; })()`));
const errs = s.logs.filter((l) => /exception|error/i.test(l) && !/outside of Vite serving allow list/.test(l));
if (errs.length) console.log('ERRORS:\n' + errs.slice(0, 8).join('\n'));
await s.close();
await close();
