// Colleagues in the world: a flag with a name stands beside the track where each one's best Wild Run of the week ended
// (which flags: flagsFor in game/Week.js). They are only scenery: no shadow, nothing to touch.
// All names share one texture, a row each. It is drawn and sent to the graphics card before the run starts, so a flag
// coming into view costs nothing.
import * as THREE from 'three';
import { WEEK } from '../game/Week.js';

const ROWS = WEEK.flags, ROW_W = 512, ROW_H = 112;
const CLOTH_W = 4.4, CLOTH_H = 0.96, POLE = 4.8, SIDE = -2.9; // (SIDE: beside the lane, on the far side in 2D and the left one in 3D)
const PARK = -200; // where unused flags wait: still "visible", so they compile at load

export class Flags {
  constructor(scene) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = ROW_W;
    this.canvas.height = ROW_H * ROWS;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    const cloth = new THREE.MeshBasicMaterial({ map: this.texture, side: THREE.DoubleSide });
    const wood = new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.6, metalness: 0 });
    const pole = new THREE.CylinderGeometry(0.07, 0.09, POLE, 8).translate(0, POLE / 2, 0);
    this.flags = Array.from({ length: ROWS }, (_, i) => {
      // the cloth hangs back from the pole, away from the lane in 3D, and shows its own row of the texture
      const g = new THREE.PlaneGeometry(CLOTH_W, CLOTH_H).translate(-CLOTH_W / 2, 0, 0), uv = g.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (i + 1 - uv.getY(k)) / ROWS);
      const mesh = new THREE.Mesh(g, cloth);
      mesh.position.y = POLE - CLOTH_H / 2 - 0.08;
      const group = new THREE.Group();
      group.add(new THREE.Mesh(pole, wood), mesh);
      group.position.set(0, PARK, SIDE);
      scene.add(group);
      return { group, mesh, at: 0, name: '', passed: true };
    });
    this.count = 0;
  }

  /** The flags of the next run: [{ at (distance points), name }], nearest first. gl: the renderer, to send the names now. */
  set(list, gl) {
    this.count = Math.min(ROWS, list.length);
    this.flags.forEach((f, i) => {
      const on = i < this.count;
      f.at = on ? list[i].at : 0;
      f.name = on ? list[i].name : '';
      f.passed = !on;
      f.group.position.y = PARK;
    });
    const key = this.flags.map((f) => f.name).join('\n');
    if (!this.count || key === this.key) return;
    this.key = key;
    const c = this.canvas.getContext('2d');
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    c.font = '700 58px system-ui, "Segoe UI", sans-serif';
    for (let i = 0; i < this.count; i++) {
      const y = i * ROW_H;
      c.fillStyle = '#c8452c';
      c.fillRect(0, y, ROW_W, ROW_H);
      c.fillStyle = '#f0c65a';
      c.fillRect(0, y, ROW_W, 8);
      c.fillRect(0, y + ROW_H - 8, ROW_W, 8);
      c.fillStyle = '#f4ead6';
      c.fillText(this.flags[i].name, ROW_W / 2, y + ROW_H / 2 + 1, ROW_W - 36); // (a long name is squeezed to fit)
    }
    this.texture.needsUpdate = true;
    gl?.initTexture(this.texture);
  }

  /**
   * dist: how far the run is; unit: world units per distance point; blend: 0 in 2D to 1 in 3D (the cloth turns to the
   * camera). Returns the flag passed in this frame, or null.
   */
  update(dist, unit, blend, time) {
    let hit = null;
    for (let i = 0; i < this.count; i++) {
      const f = this.flags[i], x = (f.at - dist) * unit;
      if (x < -20 || x > 130) { f.group.position.y = PARK; continue; }
      f.group.position.x = x;
      f.group.position.y = 0;
      f.mesh.rotation.y = -blend * 1.45 + Math.sin(time * 2.2 + i) * 0.07;
      if (!f.passed && x <= 0) { f.passed = true; hit = f; }
    }
    return hit;
  }

  clear() {
    this.count = 0;
    for (const f of this.flags) f.group.position.y = PARK;
  }
}
