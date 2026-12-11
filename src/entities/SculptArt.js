// Sculpted art for the monsters built from shapes (the Dune Golem and Geode). Each rigid part is described the way a
// sculpting program works: signed distance shapes added, carved and repainted in order, then meshed as one smooth
// surface (narrow-band surface nets). The Pixel Rex is different: Voxel.js rebuilds its model from cubes.
//
// Shapes are signed distance functions { d(x, y, z), box }. A Sculpt records add(shape, paint, tag), carve(shape) and
// recolor(shape, paint, tag) in order; later calls win. mesh() turns each tag into a surface:
//   'hide': the union of the hide shapes, minus the carves that come after them. Each vertex takes the paint of the last
//           shape that holds it, darkened by ambient occlusion sampled from the field (what makes seams and crevices
//           read). recolor(..., 'glow') marks vertices as glowing: a per-vertex weight that the hide material turns into
//           light (veins and glyphs cut into stone).
//   'glow': solid glowing shapes (a core of light showing between blocks). Crystals are built as faceted prisms instead,
//           so they keep crisp edges.
//   'eye':  the eyes, meshed at half the cell size.
import * as THREE from 'three';

/** A design unit: the old voxel cube (0.12 of the Rex's model, scaled by DRAGON_SCALE). Rig numbers are given in it. */
export const UNIT = 0.12 * 0.62;

/** A stable pseudo-random number in [0, 1) for integer coordinates. */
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
    const mx = qx > 0 ? qx : 0, my = qy > 0 ? qy : 0, mz = qz > 0 ? qz : 0;
    return Math.sqrt(mx * mx + my * my + mz * mz) + Math.min(Math.max(qx, qy, qz), 0) - r;
  },
  box: [cx - hx, cy - hy, cz - hz, cx + hx, cy + hy, cz + hz],
});

/** An ellipsoid centred at (cx, cy, cz) with radii (rx, ry, rz). */
export const ball = (cx, cy, cz, rx, ry = rx, rz = rx) => ({
  d(x, y, z) {
    const px = (x - cx) / rx, py = (y - cy) / ry, pz = (z - cz) / rz;
    const ax = px / rx, ay = py / ry, az = pz / rz;
    const k0 = Math.sqrt(px * px + py * py + pz * pz), k1 = Math.sqrt(ax * ax + ay * ay + az * az);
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
      const ex = px - dx * t, ey = py - dy * t, ez = pz - dz * t;
      return Math.sqrt(ex * ex + ey * ey + ez * ez) - (ra + (rb - ra) * t);
    },
    box: [Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.min(az, bz) - r, Math.max(ax, bx) + r, Math.max(ay, by) + r, Math.max(az, bz) + r],
  };
};

/**
 * A crystal: a hexagonal prism from base (bx, by, bz) along (dx, dy, dz), radius r, length len, then a pointed tip
 * of length tip. turn spins the hexagon about its axis. d also reports how far up the crystal a point is (0..1)
 * through crystal.at, for paints that shade root to tip. facets(paint) builds it as flat-shaded geometry.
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
    /** The crystal as triangles: [x, y, z] corners in threes, each corner's paint from paint(x, y, z, 0, h) with s.at set. */
    facets() {
      const at = (h, k, R) => { const an = (k * Math.PI) / 3, c = Math.cos(an) * R, sn = Math.sin(an) * R; return [bx + dx * h + u.x * c + w.x * sn, by + dy * h + u.y * c + w.y * sn, bz + dz * h + u.z * c + w.z * sn, h / H]; };
      const tris = [];
      const tip3 = [tx, ty, tz, 1], root = [bx, by, bz, 0];
      for (let k = 0; k < 6; k++) {
        const a0 = at(0, k, r), a1 = at(0, k + 1, r), b0 = at(len, k, r), b1 = at(len, k + 1, r);
        tris.push([a0, a1, b1], [a0, b1, b0], [b0, b1, tip3], [a1, a0, root]);
      }
      // outward winding: each face's normal away from the axis (the root cap's away from the tip)
      for (const t of tris) {
        const [p, q, o] = t;
        const ex = q[0] - p[0], ey = q[1] - p[1], ez = q[2] - p[2], fx = o[0] - p[0], fy = o[1] - p[1], fz = o[2] - p[2];
        const nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
        const mx = (p[0] + q[0] + o[0]) / 3, my = (p[1] + q[1] + o[1]) / 3, mz = (p[2] + q[2] + o[2]) / 3;
        const h = (mx - bx) * dx + (my - by) * dy + (mz - bz) * dz;
        const cap = t.includes(root);
        const rx = cap ? -dx : mx - (bx + dx * h), ry = cap ? -dy : my - (by + dy * h), rz = cap ? -dz : mz - (bz + dz * h);
        if (nx * rx + ny * ry + nz * rz < 0) { t[1] = o; t[2] = q; }
      }
      return tris;
    },
  };
  return s;
};

/** A line from (x0, y0) to (x1, y1), r thick, running through z0..z1: for cutting grooves and veins into a face. */
export const line = (x0, y0, x1, y1, r, z0, z1) => {
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1e-9;
  return {
    d(x, y, z) {
      const t = Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / l2));
      const ex = x - x0 - dx * t, ey = y - y0 - dy * t;
      return Math.max(Math.sqrt(ex * ex + ey * ey) - r, z0 - z, z - z1);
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
/** Two shapes melted together over k (a smooth union: muscle into body, a neck into a hood). */
export const blend = (a, b, k) => ({
  d(x, y, z) { const da = a.d(x, y, z), db = b.d(x, y, z), h = Math.max(k - Math.abs(da - db), 0) / k; return Math.min(da, db) - h * h * k * 0.25; },
  box: union(a, b).box,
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

/** A colour between two hex colours (t 0..1), as a THREE.Color (linear). For paints. */
export function mixHex(a, b, t, out = new THREE.Color()) {
  return out.setHex(a).lerp(_c.setHex(b), Math.min(1, Math.max(0, t)));
}

// ------------------------------------------------------------------ the sculpt

const ADD = 0, CARVE = 1, RECOLOR = 2;
const BIG = 1e3; // "far outside": a finite stand-in for no shape at all

/** The field of one tag: its own shapes and every carve, in order. Shapes whose box (grown by margin) misses the point are skipped. */
function fieldOf(ops, margin) {
  const list = ops.map((o) => ({ k: o.k, d: o.shape.d, smooth: o.smooth || 0, b: grow(o.shape.box, margin + (o.smooth || 0)) }));
  const n = list.length;
  return (x, y, z) => {
    let d = BIG;
    for (let i = 0; i < n; i++) {
      const o = list[i], b = o.b;
      if (x < b[0] || y < b[1] || z < b[2] || x > b[3] || y > b[4] || z > b[5]) continue;
      const s = o.d(x, y, z);
      if (o.k === CARVE) { if (-s > d) d = -s; }
      else if (o.smooth) { const h = Math.max(o.smooth - Math.abs(d - s), 0) / o.smooth; d = Math.min(d, s) - h * h * o.smooth * 0.25; }
      else if (s < d) d = s;
    }
    return d;
  };
}

export class Sculpt {
  constructor() {
    this.ops = [];
  }

  /** Adds a shape painted with paint: a colour, or (x, y, z, d, h) -> colour (h: a stable random number per spot). */
  add(shape, paint = 0xffffff, tag = 'hide') {
    this.ops.push({ k: ADD, shape, paint, tag });
    return this;
  }

  /** Adds a shape melted into what is there over k (a smooth union). */
  blend(shape, paint, k, tag = 'hide') {
    this.ops.push({ k: ADD, shape, paint, tag, smooth: k });
    return this;
  }

  /** Cuts a shape out of everything added before it. */
  carve(shape) {
    this.ops.push({ k: CARVE, shape });
    return this;
  }

  /** Repaints what is inside shape (a paint returning null leaves a spot as it was); tag 'glow' makes it glow. */
  recolor(shape, paint, tag) {
    this.ops.push({ k: RECOLOR, shape, paint, tag });
    return this;
  }

  /** The surfaces as { hide, glow, eye } BufferGeometries (null where a tag has nothing), and tris: their triangle count. */
  mesh({ cell = 0.03 } = {}) {
    const out = { hide: null, glow: null, eye: null, tris: 0 };
    for (const tag of ['hide', 'glow', 'eye']) {
      const mine = this.ops.filter((o) => o.k === ADD && o.tag === tag && !(tag === 'glow' && o.shape.facets));
      const facets = tag === 'glow' ? this.ops.filter((o) => o.k === ADD && o.tag === 'glow' && o.shape.facets) : [];
      if (!mine.length && !facets.length) continue;
      const geo = new Builder(tag === 'hide');
      if (mine.length) this._surface(tag, mine, tag === 'eye' ? cell / 2 : cell, geo);
      for (const o of facets) this._facets(o, geo);
      out[tag] = geo.build();
      if (out[tag]) out.tris += out[tag].index.count / 3;
    }
    return out;
  }

  /** One tag's smooth surface into geo. */
  _surface(tag, mine, cell, geo) {
    // the field: this tag's shapes and the carves after the first of them
    const first = this.ops.indexOf(mine[0]);
    const ops = this.ops.filter((o, i) => (o.k === ADD && mine.includes(o)) || (o.k === CARVE && i > first));
    const C = cell * 4;
    const coarseField = fieldOf(ops, C * 1.9), fine = fieldOf(ops, cell * 2), wide = fieldOf(ops, 0.2);
    // the grid: the shapes' boxes, a cell over
    const bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const o of mine) for (let i = 0; i < 3; i++) { bb[i] = Math.min(bb[i], o.shape.box[i]); bb[i + 3] = Math.max(bb[i + 3], o.shape.box[i + 3]); }
    const ox = Math.floor(bb[0] / C) * C - C, oy = Math.floor(bb[1] / C) * C - C, oz = Math.floor(bb[2] / C) * C - C;
    const cx = Math.ceil((bb[3] - ox) / C) + 1, cy = Math.ceil((bb[4] - oy) / C) + 1, cz = Math.ceil((bb[5] - oz) / C) + 1; // coarse cells
    const nx = cx * 4 + 1, ny = cy * 4 + 1, nz = cz * 4 + 1; // fine points
    const F = new Float32Array(nx * ny * nz).fill(NaN);
    const at = (i, j, k) => (k * ny + j) * nx + i;
    // coarse pass: the field on every 4th point; only coarse cells near the surface get the fine one
    const cp = cx + 1, cq = cy + 1, Fc = new Float32Array(cp * cq * (cz + 1));
    for (let k = 0; k <= cz; k++) for (let j = 0; j <= cy; j++) for (let i = 0; i <= cx; i++) Fc[(k * cq + j) * cp + i] = coarseField(ox + i * C, oy + j * C, oz + k * C);
    const band = C * 1.7; // a surface point lies within the cell's diagonal (1.73 C) of every corner
    for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) {
      let lo = Infinity, neg = false, pos = false;
      for (let c = 0; c < 8; c++) {
        const v = Fc[((k + (c >> 2)) * cq + j + ((c >> 1) & 1)) * cp + i + (c & 1)];
        lo = Math.min(lo, Math.abs(v)); if (v < 0) neg = true; else pos = true;
      }
      if (!(neg && pos) && lo > band) continue;
      for (let kk = 0; kk <= 4; kk++) for (let jj = 0; jj <= 4; jj++) for (let ii = 0; ii <= 4; ii++) {
        const fi = i * 4 + ii, fj = j * 4 + jj, fk = k * 4 + kk, id = at(fi, fj, fk);
        if (F[id] !== F[id]) F[id] = fine(ox + fi * cell, oy + fj * cell, oz + fk * cell);
      }
    }
    // surface nets: a vertex in every cell the surface crosses, at the mean of its edge crossings
    const V = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
    const vat = (i, j, k) => (k * (ny - 1) + j) * (nx - 1) + i;
    const verts = [];
    const corner = new Float32Array(8);
    const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let neg = 0, ok = true;
      for (let c = 0; c < 8; c++) {
        const v = F[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))];
        if (v !== v) { ok = false; break; }
        corner[c] = v; if (v < 0) neg++;
      }
      if (!ok || neg === 0 || neg === 8) continue;
      let sx = 0, sy = 0, sz = 0, m = 0;
      for (const [a, b] of EDGES) {
        const va = corner[a], vb = corner[b];
        if ((va < 0) === (vb < 0)) continue;
        const t = va / (va - vb);
        sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
        m++;
      }
      V[vat(i, j, k)] = verts.length / 3;
      verts.push(ox + (i + sx / m) * cell, oy + (j + sy / m) * cell, oz + (k + sz / m) * cell);
    }
    // quads: one for every grid edge the surface crosses, joining the four cells around it, facing out
    // (the four cells around an edge along +x are c, c - y, c - y - z, c - z: counter-clockwise seen from +x; along +y
    // they are c, c - z, c - z - x, c - x; along +z, c, c - x, c - x - y, c - y)
    const quads = [];
    const quad = (f0, a, b, c, d) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      if (f0 < 0) quads.push(a, b, c, d); else quads.push(a, d, c, b);
    };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const f0 = F[at(i, j, k)];
      if (f0 !== f0) continue;
      const fx = F[at(i + 1, j, k)], fy = F[at(i, j + 1, k)], fz = F[at(i, j, k + 1)], inside = f0 < 0;
      if (fx === fx && (fx < 0) !== inside) quad(f0, V[vat(i, j, k)], V[vat(i, j - 1, k)], V[vat(i, j - 1, k - 1)], V[vat(i, j, k - 1)]);
      if (fy === fy && (fy < 0) !== inside) quad(f0, V[vat(i, j, k)], V[vat(i, j, k - 1)], V[vat(i - 1, j, k - 1)], V[vat(i - 1, j, k)]);
      if (fz === fz && (fz < 0) !== inside) quad(f0, V[vat(i, j, k)], V[vat(i - 1, j, k)], V[vat(i - 1, j - 1, k)], V[vat(i, j - 1, k)]);
    }
    // each vertex: pulled onto the surface once, its normal from the field, its paint, ambient occlusion on the hide
    // the field's gradient by forward differences from a known centre value d (into g, normalised); returns its length
    const e = cell * 0.3;
    const grad = (x, y, z, d, g) => {
      g[0] = fine(x + e, y, z) - d; g[1] = fine(x, y + e, z) - d; g[2] = fine(x, y, z + e) - d;
      const l = Math.sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]) || 1; g[0] /= l; g[1] /= l; g[2] /= l;
      return l / e;
    };
    const g = [0, 0, 0], col = [0, 0, 0];
    const base = geo.count;
    for (let v = 0; v < verts.length; v += 3) {
      let x = verts[v], y = verts[v + 1], z = verts[v + 2];
      const d0 = fine(x, y, z), slope = grad(x, y, z, d0, g);
      if (slope > 0.2) {
        const step = Math.max(-cell, Math.min(cell, d0 / slope));
        x -= g[0] * step; y -= g[1] * step; z -= g[2] * step;
        grad(x, y, z, fine(x, y, z), g);
      }
      const glow = this._paint(tag, x, y, z, cell, col);
      let ao = 1;
      if (tag === 'hide' && glow < 0.99) {
        let occ = 0, sca = 1;
        for (let s = 0; s < 4; s++) {
          const h = 0.03 + 0.05 * s;
          occ += (h - Math.min(h, wide(x + g[0] * h, y + g[1] * h, z + g[2] * h))) * sca;
          sca *= 0.8;
        }
        ao = Math.max(0.32, 1 - 2.4 * occ) * (1 - glow) + glow; // light carries its own: no shadow on it
      }
      geo.vertex(x, y, z, g[0], g[1], g[2], col[0] * ao, col[1] * ao, col[2] * ao, glow);
    }
    // two triangles a quad, split along the shorter diagonal
    const P = geo.pos;
    const dist = (a, b) => { const ia = (base + a) * 3, ib = (base + b) * 3; return (P[ia] - P[ib]) ** 2 + (P[ia + 1] - P[ib + 1]) ** 2 + (P[ia + 2] - P[ib + 2]) ** 2; };
    for (let q = 0; q < quads.length; q += 4) {
      const [a, b, c, d] = [quads[q], quads[q + 1], quads[q + 2], quads[q + 3]];
      if (dist(a, c) <= dist(b, d)) geo.tri(base + a, base + b, base + c), geo.tri(base + a, base + c, base + d);
      else geo.tri(base + b, base + c, base + d), geo.tri(base + b, base + d, base + a);
    }
  }

  /**
   * The paint at a point on a tag's surface into col: the last shape (or repaint) that holds it wins. Returns the glow
   * weight: light painted in by repaints tagged 'glow', soft-edged over about a cell (so a line of light stays smooth),
   * with the colour underneath left as it was (the hide material blends toward the glow by the weight).
   */
  _paint(tag, x, y, z, cell, col) {
    const eps = cell * 0.45, soft = cell * 0.7, h = hash3(Math.round(x / cell), Math.round(y / cell), Math.round(z / cell));
    let best = null, bestD = Infinity, glow = 0;
    for (let i = this.ops.length - 1; i >= 0; i--) {
      const o = this.ops[i];
      if (o.k === CARVE) continue;
      if (o.k === ADD && o.tag !== tag) continue;
      const glowing = o.k === RECOLOR && o.tag === 'glow';
      if (glowing && tag !== 'hide') continue;
      if (o.k === RECOLOR && o.tag && !glowing && o.tag !== tag) continue;
      const m = glowing ? soft : eps, b = o.shape.box;
      if (x < b[0] - m || y < b[1] - m || z < b[2] - m || x > b[3] + m || y > b[4] + m || z > b[5] + m) continue;
      const d = o.shape.d(x, y, z);
      if (glowing) {
        const t = Math.min(1, Math.max(0, (soft - d) / (2 * soft)));
        glow = Math.max(glow, t * t * (3 - 2 * t));
        continue;
      }
      if (d <= eps) {
        const p = typeof o.paint === 'function' ? o.paint(x, y, z, d, h) : o.paint;
        if (p == null) continue; // a repaint that leaves this spot alone
        rgb(p, col);
        return glow;
      }
      if (o.k === ADD && d < bestD) { bestD = d; best = o; }
    }
    // just outside every shape (a vertex pulled a little off): the nearest one
    if (best) { const p = typeof best.paint === 'function' ? best.paint(x, y, z, bestD, h) : best.paint; rgb(p ?? 0xffffff, col); }
    else rgb(0xffffff, col);
    return glow;
  }

  /** A crystal's facets into geo, flat shaded, painted root to tip. */
  _facets(o, geo) {
    const s = o.shape, col = [0, 0, 0];
    for (const t of s.facets()) {
      const [p, q, r] = t;
      const ex = q[0] - p[0], ey = q[1] - p[1], ez = q[2] - p[2], fx = r[0] - p[0], fy = r[1] - p[1], fz = r[2] - p[2];
      let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const i0 = geo.count;
      for (const c of t) {
        s.at = c[3];
        const paint = typeof o.paint === 'function' ? o.paint(c[0], c[1], c[2], 0, hash3(Math.round(c[0] * 97), Math.round(c[1] * 97), Math.round(c[2] * 97))) : o.paint;
        rgb(paint, col);
        geo.vertex(c[0], c[1], c[2], nx, ny, nz, col[0], col[1], col[2], 0);
      }
      geo.tri(i0, i0 + 1, i0 + 2);
    }
  }
}

/** Collects vertices and triangles into one indexed BufferGeometry (with a glow weight per vertex for the hide). */
class Builder {
  constructor(glow) {
    this.pos = []; this.nrm = []; this.col = []; this.glw = glow ? [] : null; this.idx = [];
    this.count = 0;
  }

  vertex(x, y, z, nx, ny, nz, r, g, b, glow) {
    this.pos.push(x, y, z); this.nrm.push(nx, ny, nz); this.col.push(r, g, b);
    if (this.glw) this.glw.push(glow);
    return this.count++;
  }

  tri(a, b, c) {
    this.idx.push(a, b, c);
  }

  build() {
    if (!this.idx.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.glw) geo.setAttribute('glow', new THREE.Float32BufferAttribute(this.glw, 1));
    geo.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    geo.computeBoundingSphere();
    return geo;
  }
}
