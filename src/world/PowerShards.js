// The Wild Run's powers, seen in the world: one glowing shard circles the monster for every power it has taken,
// in that power's colour. One small instanced mesh (additive, HDR colours, so they bloom); nothing is allocated
// per frame. Looks only: the shards touch nothing.
import * as THREE from 'three';
import { POWERS, POWER } from '../game/WildRun.js';

export class PowerShards {
  constructor(scene) {
    const g = new THREE.OctahedronGeometry(0.13, 0);
    g.scale(0.62, 1.7, 0.62);
    this.mat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    this.mesh = new THREE.InstancedMesh(g, this.mat, POWERS.length);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this._c = new THREE.Color();
    for (let i = 0; i < POWERS.length; i++) this.mesh.setColorAt(i, this._c.setRGB(1, 1, 1)); // (the colour buffer exists from load, so its shader is the one compiled)
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.n = 0;
    this.pop = 0; // seconds since the last power joined (the ring swells for a moment)
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    scene.add(this.mesh);
  }

  /** powers: the ids taken so far, or null outside a Wild Run. */
  set(powers) {
    this.n = powers ? powers.length : 0;
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    powers.forEach((id, i) => this.mesh.setColorAt(i, this._c.setHex(POWER[id].tint).multiplyScalar(1.7)));
    this.mesh.instanceColor.needsUpdate = true;
  }

  /** One in view, for the loader's shader compile. */
  sample() {
    this.set([POWERS[0].id]);
    this.update(0, 0, 0, 1);
  }

  burst() {
    this.pop = 0.0001;
  }

  /** y: the monster's height; k: its size (Kaiju Rage grows it). */
  update(dt, time, y, k) {
    if (!this.n) return;
    if (this.pop) { this.pop += dt; if (this.pop > 0.7) this.pop = 0; }
    const swell = this.pop ? Math.sin((Math.PI * this.pop) / 0.7) : 0;
    const r = (1.9 + 0.9 * swell) * k;
    for (let i = 0; i < this.n; i++) {
      const a = time * 1.5 + (i * Math.PI * 2) / this.n;
      this._p.set(-0.1 + Math.cos(a) * r, y + 1.55 * k + 0.22 * Math.sin(time * 2.2 + i * 1.7), Math.sin(a) * r * 0.8);
      this._q.setFromEuler(this._e.set(0.25, time * 2.4 + i, 0));
      this._s.setScalar((1 + 0.12 * Math.sin(time * 5 + i * 2)) * (1 + 0.8 * swell));
      this.mesh.setMatrixAt(i, this._m.compose(this._p, this._q, this._s));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
