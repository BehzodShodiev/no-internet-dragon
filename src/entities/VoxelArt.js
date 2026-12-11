// Voxel art for the monsters designed in cubes (the Dune Golem and Geode). The Pixel Rex is different: Voxel.js
// rebuilds its smooth model from cubes; these are sculpted in cubes from the start, like a voxel editor, so every
// block, seam, band and crystal is placed on purpose.
//
// A Sculpt is the cubes of one rigid part, in that part's frame (world units, the part's joint at the origin). Shapes
// are signed distance functions { d(x, y, z), box }; add() fills the cells inside a shape and paints them, carve()
// empties them, recolor() repaints filled ones. Later calls win, so a glowing core added first shows through the
// gaps between blocks added over it. mesh() keeps only faces that meet empty space, darkens each face corner by the
// cubes around it (voxel ambient occlusion: what makes voxel renders look solid) and splits the faces by tag:
// 'hide' (the monster's skin), 'glow' (its glowing parts) and 'eye'.
import * as THREE from 'three';

/** The Pixel Rex's cube in world units (0.12 of its model, scaled by DRAGON_SCALE), so the cube monsters match. */
export const VOXEL = 0.12 * 0.62;

const TAG = { hide: 0, glow: 1, eye: 2 };
const OFF = 512, K = 1024;
const pack = (i, j, k) => ((i + OFF) * K + (j + OFF)) * K + (k + OFF);
/** A stable pseudo-random number in [0, 1) for a cell. */
export const hash3 = (i, j, k) => { const h = Math.sin(i * 12.9898 + j * 78.233 + k * 37.719) * 43758.5453; return h - Math.floor(h); };
const _c = new THREE.Color();
const _v = new THREE.Vector3();

/** A colour (hex number, THREE.Color, or linear [r, g, b]) into out as linear rgb. */
function rgb(c, out) {
  if (typeof c === 'number') { _c.setHex(c); out[0] = _c.r; out[1] = _c.g; out[2] = _c.b; }
  else if (c.isColor) { out[0] = c.r; out[1] = c.g; out[2] = c.b; }
  else { out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; }
  return out;
}

const grow = (b, t) => [b[0] - t, b[1] - t, b[2] - t, b[3] + t, b[4] + t, b[5] + t];

// ------------------------------------------------------------------ shapes

/** A box centred at (cx, cy, cz) with half sizes (hx, hy, hz) and edges rounded by r. */
export const box = (cx, cy, cz, hx, hy, hz, r = 0) => ({
  d(x, y, z) {
    const qx = Math.abs(x - cx) - hx + r, qy = Math.abs(y - cy) - hy + r, qz = Math.abs(z - cz) - hz + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
  },
  box: [cx - hx, cy - hy, cz - hz, cx + hx, cy + hy, cz + hz],
});

/** An ellipsoid centred at (cx, cy, cz) with radii (rx, ry, rz). */
export const ball = (cx, cy, cz, rx, ry = rx, rz = rx) => ({
  d(x, y, z) {
    const px = (x - cx) / rx, py = (y - cy) / ry, pz = (z - cz) / rz;
    const k0 = Math.hypot(px, py, pz), k1 = Math.hypot(px / rx, py / ry, pz / rz);
    return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz);
  },
  box: [cx - rx, cy - ry, cz - rz, cx + rx, cy + ry, cz + rz],
});

/** A capsule from a to b whose radius runs from ra to rb. */
export const capsule = (ax, ay, az, bx, by, bz, ra, rb = ra) => {
  const dx = bx - ax, dy = by - ay, dz = bz - az, l2 = dx * dx + dy * dy + dz * dz || 1e-9, r = Math.max(ra, rb);
  return {
    d(x, y, z) {
      const px = x - ax, py = y - ay, pz = z - az;
      const t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / l2));
      return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - (ra + (rb - ra) * t);
    },
    box: [Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.min(az, bz) - r, Math.max(ax, bx) + r, Math.max(ay, by) + r, Math.max(az, bz) + r],
  };
};

/**
 * A crystal: a hexagonal prism from base (bx, by, bz) along (dx, dy, dz), radius r, length len, then a pointed tip
 * of length tip. turn spins the hexagon about its axis. d also reports how far up the crystal a point is (0..1)
 * through crystal.at, for paints that shade root to tip.
 */
export const crystal = (bx, by, bz, dx, dy, dz, r, len, tip, turn = 0) => {
  const l = Math.hypot(dx, dy, dz);
  dx /= l; dy /= l; dz /= l;
  const a = new THREE.Vector3(dx, dy, dz);
  const u = new THREE.Vector3(Math.abs(dy) < 0.9 ? 0 : 1, Math.abs(dy) < 0.9 ? 1 : 0, 0).cross(a).normalize().applyAxisAngle(a, turn);
  const w = new THREE.Vector3().crossVectors(a, u);
  const H = len + tip;
  const tx = bx + dx * H, ty = by + dy * H, tz = bz + dz * H;
  const s = {
    at: 0,
    d(x, y, z) {
      const px = x - bx, py = y - by, pz = z - bz;
      const h = px * dx + py * dy + pz * dz;
      const p = px * u.x + py * u.y + pz * u.z, q = px * w.x + py * w.y + pz * w.z;
      const R = h <= len ? r : r * Math.max(0, 1 - (h - len) / tip);
      s.at = h / H;
      return Math.max(Math.max(Math.abs(q), Math.abs(p) * 0.866 + Math.abs(q) * 0.5) - R * 0.866, -h, h - H);
    },
    box: [Math.min(bx, tx) - r, Math.min(by, ty) - r, Math.min(bz, tz) - r, Math.max(bx, tx) + r, Math.max(by, ty) + r, Math.max(bz, tz) + r],
  };
  return s;
};

/** A line from (x0, y0) to (x1, y1), r thick, running through z0..z1: for cutting grooves and veins into a face. */
export const line = (x0, y0, x1, y1, r, z0, z1) => {
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1e-9;
  return {
    d(x, y, z) {
      const t = Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / l2));
      return Math.max(Math.hypot(x - x0 - dx * t, y - y0 - dy * t) - r, z0 - z, z - z1);
    },
    box: [Math.min(x0, x1) - r, Math.min(y0, y1) - r, z0, Math.max(x0, x1) + r, Math.max(y0, y1) + r, z1],
  };
};

// ------------------------------------------------------------------ combining shapes

export const union = (...list) => ({
  d(x, y, z) { let d = Infinity; for (const s of list) d = Math.min(d, s.d(x, y, z)); return d; },
  box: list.reduce((b, s) => [Math.min(b[0], s.box[0]), Math.min(b[1], s.box[1]), Math.min(b[2], s.box[2]), Math.max(b[3], s.box[3]), Math.max(b[4], s.box[4]), Math.max(b[5], s.box[5])], [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]),
});
/** Where both shapes are. */
export const inter = (a, b) => ({
  d: (x, y, z) => Math.max(a.d(x, y, z), b.d(x, y, z)),
  box: [Math.max(a.box[0], b.box[0]), Math.max(a.box[1], b.box[1]), Math.max(a.box[2], b.box[2]), Math.min(a.box[3], b.box[3]), Math.min(a.box[4], b.box[4]), Math.min(a.box[5], b.box[5])],
});
/** a without b. */
export const minus = (a, b) => ({ d: (x, y, z) => Math.max(a.d(x, y, z), -b.d(x, y, z)), box: a.box });
/** The shape made thicker (t > 0) or thinner. */
export const thicken = (s, t) => ({ d: (x, y, z) => s.d(x, y, z) - t, box: grow(s.box, Math.max(0, t)) });
/** Only the outer layer of a shape, t thick: for carving grooves and painting rims into a surface. */
export const skin = (s, t) => ({ d: (x, y, z) => { const d = s.d(x, y, z); return Math.max(d, -d - t); }, box: s.box });
/** A shape with its surface pushed in and out by noise: chipped stone. */
export const rough = (s, noise, amp, f = 6, seed = 0) => ({
  d: (x, y, z) => s.d(x, y, z) + amp * noise.noise3(x * f + seed, y * f - seed, z * f),
  box: grow(s.box, amp),
});
/** A shape moved and turned: position (x, y, z), rotation (rx, ry, rz) in radians, XYZ order. */
export function move(s, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0 }) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
  const inv = m.clone().invert();
  const b = s.box, out = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let c = 0; c < 8; c++) {
    _v.set(c & 1 ? b[3] : b[0], c & 2 ? b[4] : b[1], c & 4 ? b[5] : b[2]).applyMatrix4(m);
    out[0] = Math.min(out[0], _v.x); out[1] = Math.min(out[1], _v.y); out[2] = Math.min(out[2], _v.z);
    out[3] = Math.max(out[3], _v.x); out[4] = Math.max(out[4], _v.y); out[5] = Math.max(out[5], _v.z);
  }
  const e = inv.elements;
  return {
    d: (px, py, pz) => s.d(e[0] * px + e[4] * py + e[8] * pz + e[12], e[1] * px + e[5] * py + e[9] * pz + e[13], e[2] * px + e[6] * py + e[10] * pz + e[14]),
    box: out,
  };
}

// ------------------------------------------------------------------ the sculpt

// face directions, then the four corners of a unit cube counter-clockwise seen from outside
const FACES = [
  [[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]],
  [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]]],
  [[0, 1, 0], [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]]],
  [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]],
  [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]],
  [[0, 0, -1], [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]]],
];
// each face's two tangent axes
const TANGENTS = FACES.map(([n]) => [0, 1, 2].filter((a) => n[a] === 0));
/** Brightness of a face corner with 0..3 open neighbours (the corner rule of voxel ambient occlusion). */
const AO = [0.42, 0.62, 0.82, 1];

export class Sculpt {
  constructor(size = VOXEL) {
    this.s = size;
    this.cells = new Map(); // packed (i, j, k) -> [tag, r, g, b, i, j, k]
  }

  _each(shape, fn) {
    const s = this.s, b = shape.box;
    const i0 = Math.floor(b[0] / s) - 1, i1 = Math.ceil(b[3] / s), j0 = Math.floor(b[1] / s) - 1, j1 = Math.ceil(b[4] / s), k0 = Math.floor(b[2] / s) - 1, k1 = Math.ceil(b[5] / s);
    for (let i = i0; i <= i1; i++) {
      const x = (i + 0.5) * s;
      for (let j = j0; j <= j1; j++) {
        const y = (j + 0.5) * s;
        for (let k = k0; k <= k1; k++) {
          const z = (k + 0.5) * s;
          const d = shape.d(x, y, z);
          if (d <= 0) fn(i, j, k, x, y, z, d);
        }
      }
    }
  }

  /** Fills the cells inside shape. paint: a colour, or (x, y, z, d, h) -> colour (h: the cell's random number). */
  add(shape, paint = 0xffffff, tag = 'hide') {
    const t = TAG[tag], c = [0, 0, 0], fn = typeof paint === 'function';
    this._each(shape, (i, j, k, x, y, z, d) => {
      rgb(fn ? paint(x, y, z, d, hash3(i, j, k)) : paint, c);
      this.cells.set(pack(i, j, k), [t, c[0], c[1], c[2], i, j, k]);
    });
    return this;
  }

  /** Empties the cells inside shape. */
  carve(shape) {
    this._each(shape, (i, j, k) => this.cells.delete(pack(i, j, k)));
    return this;
  }

  /** Repaints the filled cells inside shape (and retags them if tag is given). A paint returning null skips the cell. */
  recolor(shape, paint, tag) {
    const c = [0, 0, 0], fn = typeof paint === 'function';
    this._each(shape, (i, j, k, x, y, z, d) => {
      const cell = this.cells.get(pack(i, j, k));
      if (!cell) return;
      const p = fn ? paint(x, y, z, d, hash3(i, j, k), cell) : paint;
      if (p == null) return;
      rgb(p, c);
      cell[1] = c[0]; cell[2] = c[1]; cell[3] = c[2];
      if (tag) cell[0] = TAG[tag];
    });
    return this;
  }

  has(i, j, k) {
    return this.cells.has(pack(i, j, k));
  }

  /** Sets one cube by its cell (i, j, k): for pixel-sized details placed by hand. */
  set(i, j, k, color, tag = 'hide') {
    const c = rgb(color, [0, 0, 0]);
    this.cells.set(pack(i, j, k), [TAG[tag], c[0], c[1], c[2], i, j, k]);
    return this;
  }

  /** The cubes as { hide, glow, eye } BufferGeometries (null where a tag has no cubes). */
  mesh({ jitter = 0.035 } = {}) {
    const s = this.s, cells = this.cells;
    const out = [0, 1, 2].map(() => ({ pos: [], nrm: [], col: [], idx: [] }));
    const lv = [0, 0, 0, 0];
    for (const cell of cells.values()) {
      const [t, r, g, b, i, j, k] = cell;
      const f = 1 + jitter * (2 * hash3(i, j, k) - 1);
      const o = out[t];
      for (let fi = 0; fi < 6; fi++) {
        const [n, quad] = FACES[fi];
        const fx = i + n[0], fy = j + n[1], fz = k + n[2];
        if (cells.has(pack(fx, fy, fz))) continue;
        const [a1, a2] = TANGENTS[fi];
        const base = o.pos.length / 3;
        for (let c = 0; c < 4; c++) {
          const q = quad[c];
          // the corner's neighbours in front of the face: two sides and the diagonal
          const s1 = [fx, fy, fz], s2 = [fx, fy, fz];
          s1[a1] += q[a1] ? 1 : -1;
          s2[a2] += q[a2] ? 1 : -1;
          const e1 = cells.has(pack(s1[0], s1[1], s1[2])) ? 1 : 0, e2 = cells.has(pack(s2[0], s2[1], s2[2])) ? 1 : 0;
          s1[a2] += q[a2] ? 1 : -1;
          const ec = cells.has(pack(s1[0], s1[1], s1[2])) ? 1 : 0;
          const level = t !== 0 ? 3 : e1 && e2 ? 0 : 3 - (e1 + e2 + ec); // glowing cubes and eyes carry their own light
          lv[c] = level;
          const shade = f * AO[level];
          o.pos.push((i + q[0]) * s, (j + q[1]) * s, (k + q[2]) * s);
          o.nrm.push(n[0], n[1], n[2]);
          o.col.push(r * shade, g * shade, b * shade);
        }
        // split the quad along the diagonal that keeps a dark corner in one triangle
        if (lv[0] + lv[2] < lv[1] + lv[3]) o.idx.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
        else o.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    const build = (o) => {
      if (!o.pos.length) return null;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(o.nrm, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3));
      geo.setIndex(o.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(o.idx, 1) : new THREE.Uint16BufferAttribute(o.idx, 1));
      geo.computeBoundingSphere();
      return geo;
    };
    return { hide: build(out[0]), glow: build(out[1]), eye: build(out[2]) };
  }
}

/** A colour between two hex colours (t 0..1), as a THREE.Color (linear). For paints. */
export function mixHex(a, b, t, out = new THREE.Color()) {
  return out.setHex(a).lerp(_c.setHex(b), Math.min(1, Math.max(0, t)));
}
