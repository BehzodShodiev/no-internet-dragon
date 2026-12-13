// Infinite scrolling desert. Heights are generated once on the CPU (periodic in x), stored in a
// half-float texture and displaced in the vertex shader. The mesh is snapped to its own grid so the
// surface never "swims" while scrolling.
import * as THREE from 'three';
import { createNoise } from '../gfx/noise.js';

export const TERRAIN_PERIOD = 512;
const Z_MIN = -440, Z_MAX = 340;
const TEX_W = 512, TEX_H = 512;
const DX = TERRAIN_PERIOD / TEX_W;
const DZ = (Z_MAX - Z_MIN) / TEX_H;

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// three's tangent-space normal map chunk, with the sand ripples flattened on city ground
const NORMAL_MAPS = THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * (1.0 - 0.85 * uCity) * (1.0 - 0.75 * uJungle) * (1.0 - 0.6 * uSnow) * (1.0 - 0.97 * uHarbor) * (1.0 - 0.8 * uHollow);');
if (NORMAL_MAPS === THREE.ShaderChunk.normal_fragment_maps) console.warn('Terrain: normal map chunk changed; city ground keeps sand ripples');

export class Terrain {
  /**
   * The dunes' heights and the half-float height/slope data the shader reads: pure functions of the noise,
   * so the loader keeps them in the browser's cache (computing them took ~200 ms of every load).
   */
  static bake() {
    const t = Object.create(Terrain.prototype);
    t.noise = createNoise(77);
    t.heights = new Float32Array(TEX_W * TEX_H);
    t._generate();
    return { heights: t.heights, data: t._bakeData() };
  }

  /** baked: Terrain.bake()'s result (from the cache); made here when missing or the wrong size. */
  constructor(sand, segmentsX = 400, baked = null) {
    if (!(baked?.heights?.length === TEX_W * TEX_H && baked.data?.length === TEX_W * TEX_H * 4)) baked = Terrain.bake();
    this.heights = baked.heights;
    this.uniforms = {
      uHeight: { value: this._makeTexture(baked.data) },
      uScroll: { value: 0 },
      uNear: { value: 1 },
      uAsh: { value: 0 }, // 0 = desert sand, 1 = volcanic ash
      uLava: { value: 0 }, // glowing lava veins off the track
      uCity: { value: 0 }, // 0 = dunes, 1 = Night City: flat ground painted as streets, sidewalks and plazas
      uSnow: { value: 0 }, // Frostfall: snow with blue shadows and glints, a packed trail down the track
      uJungle: { value: 0 }, // Thornwood: moss and leaf litter, with a trail of packed earth down the track
      uHollow: { value: 0 }, // Lantern Hollow: dark moss, glowing fairy rings and speckles, a pale trail of moonlit stones
      uHarbor: { value: 0 }, // Saltwind Harbor: a flat concrete quay, dropping away under the sea past its edge (Harbor.js)
      uNight: { value: 0 }, // street-lamp pools on the sidewalk after dark
      uLampScroll: { value: 0 }, // scroll % 4004, the same phase City's lamps use
      uTime: { value: 0 }, // lava flow
    };
    this.material = new THREE.MeshStandardMaterial({
      map: sand.map,
      normalMap: sand.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.96,
      metalness: 0,
      envMapIntensity: 0.6,
    });
    this.material.onBeforeCompile = (shader) => this._patch(shader);
    this.mesh = new THREE.Mesh(this._makeGeometry(segmentsX), this.material);
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'terrain';
  }

  _rawHeight(x, z) {
    const { noise3, fbm3 } = this.noise;
    const th = (x / TERRAIN_PERIOD) * Math.PI * 2;
    const R = TERRAIN_PERIOD / (Math.PI * 2);
    const cx = Math.cos(th) * R, sx = Math.sin(th) * R;
    const az = Math.abs(z);
    const track = smooth(3.5, 16, az);
    const f1 = 1 / 85;
    let dune = 1 - Math.abs(noise3(cx * f1, sx * f1, z * f1 * 1.6));
    dune = dune * dune * (3 - 2 * dune);
    const f2 = 1 / 38;
    const roll = fbm3(cx * f2, sx * f2, z * f2 + 9.3, 3);
    const f3 = 1 / 9;
    const small = noise3(cx * f3, sx * f3, z * f3 + 50);
    const far = z < 0 ? smooth(6, 150, -z) : smooth(8, 120, z);
    const amp = z < 0 ? 17 : 11;
    let h = dune * amp * far + roll * (0.9 + 6 * far) + small * 0.32;
    // distant rise so the horizon reads as rolling dunes
    h += (z < 0 ? smooth(200, 420, -z) : smooth(160, 330, z)) * 12;
    return h * track;
  }

  _generate() {
    const H = this.heights;
    for (let j = 0; j < TEX_H; j++) {
      const z = Z_MIN + (j + 0.5) * DZ;
      for (let i = 0; i < TEX_W; i++) {
        H[j * TEX_W + i] = this._rawHeight((i + 0.5) * DX, z);
      }
    }
  }

  _bakeData() {
    const H = this.heights;
    const data = new Uint16Array(TEX_W * TEX_H * 4);
    const toHalf = THREE.DataUtils.toHalfFloat;
    for (let j = 0; j < TEX_H; j++) {
      const jm = Math.max(0, j - 1), jp = Math.min(TEX_H - 1, j + 1);
      for (let i = 0; i < TEX_W; i++) {
        const im = (i - 1 + TEX_W) % TEX_W, ip = (i + 1) % TEX_W;
        const h = H[j * TEX_W + i];
        const dhdx = (H[j * TEX_W + ip] - H[j * TEX_W + im]) / (2 * DX);
        const dhdz = (H[jp * TEX_W + i] - H[jm * TEX_W + i]) / ((jp - jm) * DZ);
        const o = (j * TEX_W + i) * 4;
        data[o] = toHalf(h);
        data[o + 1] = toHalf(dhdx);
        data[o + 2] = toHalf(dhdz);
        data[o + 3] = toHalf(1);
      }
    }
    return data;
  }

  _makeTexture(data) {
    const t = new THREE.DataTexture(data, TEX_W, TEX_H, THREE.RGBAFormat, THREE.HalfFloatType);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }

  _makeGeometry(segX) {
    const width = 800, depth = Z_MAX - Z_MIN - 30;
    const segZ = Math.round(segX * 0.62);
    const g = new THREE.PlaneGeometry(width, depth, segX, segZ);
    g.rotateX(-Math.PI / 2);
    g.translate(-160 + width / 2, 0, Z_MIN + 15 + depth / 2);
    this.cell = width / segX;
    return g;
  }

  setResolution(segX) {
    const old = this.mesh.geometry;
    this.mesh.geometry = this._makeGeometry(segX);
    old.dispose();
  }

  /** CPU height lookup in terrain coordinates (x periodic). Matches the GPU sampling. */
  heightAt(x, z) {
    const fx = x / DX - 0.5;
    const fz = Math.min(TEX_H - 1, Math.max(0, (z - Z_MIN) / DZ - 0.5));
    const i0 = Math.floor(fx), j0 = Math.floor(fz);
    const tx = fx - i0, tz = fz - j0;
    const ia = ((i0 % TEX_W) + TEX_W) % TEX_W, ib = (ia + 1) % TEX_W;
    const ja = j0, jb = Math.min(TEX_H - 1, j0 + 1);
    const H = this.heights;
    const a = H[ja * TEX_W + ia] * (1 - tx) + H[ja * TEX_W + ib] * tx;
    const b = H[jb * TEX_W + ia] * (1 - tx) + H[jb * TEX_W + ib] * tx;
    return a * (1 - tz) + b * tz;
  }

  update(scroll, near) {
    const s = scroll % TERRAIN_PERIOD;
    this.uniforms.uScroll.value = s;
    this.uniforms.uNear.value = near;
    this.uniforms.uLampScroll.value = scroll % 4004;
    this.mesh.position.x = -(s % this.cell);
  }

  _patch(shader) {
    Object.assign(shader.uniforms, this.uniforms);
    const head = /* glsl */ `
      uniform sampler2D uHeight;
      uniform float uScroll;
      uniform float uNear;
      uniform float uCity;
      uniform float uHarbor;
      varying float vTH;
      varying vec3 vTW;
      vec3 terrainSample(vec3 wp) {
        vec2 tuv = vec2((wp.x + uScroll) / ${TERRAIN_PERIOD.toFixed(1)}, (wp.z - (${Z_MIN.toFixed(1)})) / ${(Z_MAX - Z_MIN).toFixed(1)});
        vec4 s = textureLod(uHeight, tuv, 0.0);
        float k = wp.z > 0.0 ? uNear : 1.0;
        return s.xyz * k;
      }
    `;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + head)
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `
        vec3 tWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        vec3 tS = terrainSample(tWorld);
        float tFlat = 1.0 - max(uCity, uHarbor); // the city and the quay stand on flat ground
        vec3 objectNormal = normalize(vec3(-tS.y * tFlat, 1.0, -tS.z * tFlat));
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        vec3 transformed = vec3(position);
        transformed.y += tS.x * tFlat - uHarbor * 5.0 * (1.0 - smoothstep(-12.0, -9.0, tWorld.z)); // under the water past the quay
        vTH = tS.x * tFlat;
        vTW = tWorld;
        `
      )
      .replace(
        '#include <uv_vertex>',
        /* glsl */ `
        #include <uv_vertex>
        {
          vec3 w = (modelMatrix * vec4(position, 1.0)).xyz;
          vec2 tuv = vec2(w.x + uScroll, w.z) * 0.125;
          vMapUv = tuv;
          vNormalMapUv = tuv;
        }
        `
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying float vTH;
        varying vec3 vTW;
        uniform float uScroll;
        uniform float uAsh;
        uniform float uLava;
        uniform float uCity;
        uniform float uJungle;
        uniform float uSnow;
        uniform float uHarbor;
        uniform float uHollow;
        uniform float uNight;
        uniform float uLampScroll;
        uniform float uTime;
        float tHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float tNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(tHash(i), tHash(i + vec2(1, 0)), u.x), mix(tHash(i + vec2(0, 1)), tHash(i + vec2(1, 1)), u.x), u.y);
        }`)
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        #include <map_fragment>
        float tLava = 0.0, tWet = 0.0, tPool = 0.0;
        vec3 tLavaCol = vec3(0.0);
        {
          // break up tiling with a low-frequency lookup of the same texture
          vec2 wuv = vec2(vTW.x + uScroll, vTW.z);
          float macro = texture2D(map, wuv * 0.015625).r;
          float macro2 = texture2D(map, wuv * 0.00390625 + 0.37).g;
          diffuseColor.rgb *= 0.78 + 0.32 * macro + 0.18 * (macro2 - 0.5);
          float crest = clamp(vTH / 16.0, 0.0, 1.0);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(1.07, 1.0, 0.92), crest);
          float track = 1.0 - smoothstep(1.2, 4.5, abs(vTW.z));
          diffuseColor.rgb *= 1.0 - 0.1 * track;
          // volcano: sand turns to dark ash, with lava veins glowing away from the track
          float lum = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.17, 0.16) * (0.5 + lum), uAsh);
          // a paler ash path down the track, so dark obstacles stand out against it
          diffuseColor.rgb *= 1.0 + 0.7 * track * uAsh;
          // thin veins, kept well clear of the track so they never read as lava pools in the way
          float vein = tNoise(wuv * 0.07) * 0.65 + tNoise(wuv * 0.19 + 3.7) * 0.35;
          tLava = (1.0 - smoothstep(0.0, 0.016, abs(vein - 0.5))) * smoothstep(14.0, 22.0, abs(vTW.z)) * uLava;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.02, 0.01), tLava);
          // volcano: a river of lava winding along each side of the track (at least 6 m clear of the
          // road), crusted plates drifting on it, and the ash glowing along its banks
          if (uAsh > 0.001) {
            float cx = vTW.x + uScroll;
            float cz = vTW.z;
            float wv = 6.2831853 / 512.0;
            float zf = -(13.0 + 3.5 * sin(cx * wv * 3.0 + 1.0) + 1.6 * sin(cx * wv * 7.0 + 2.3));
            float zn = 12.5 + 3.0 * sin(cx * wv * 5.0 + 2.0) + 1.4 * sin(cx * wv * 11.0 + 0.7);
            float rd = min(abs(cz - zf), abs(cz - zn));
            float rv = (1.0 - smoothstep(1.3, 2.0, rd)) * uAsh;
            vec2 fp = vec2(cx * 0.18 + uTime * 0.9, cz * 0.7);
            float crust = smoothstep(0.44, 0.62, tNoise(fp) * 0.6 + tNoise(fp * 2.3 + 5.1) * 0.4);
            float hot = tNoise(vec2(cx * 0.07 + uTime * 0.5, cz * 0.3));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04, 0.02, 0.015), rv);
            tLavaCol = mix(vec3(1.7, 0.42, 0.06), vec3(2.6, 1.15, 0.25), hot) * (1.0 - 0.9 * crust) * rv
              + vec3(1.0, 0.25, 0.04) * exp(-max(rd - 1.6, 0.0) * 1.2) * (1.0 - rv) * uAsh * 0.45;
          }
          // Thornwood: dark moss and drifts of leaf litter, roots of light on the crests, and a pale trail of
          // packed earth down the track (wandering a little at its edges) so obstacles stand out against it
          if (uJungle > 0.001) {
            vec2 jp = vec2(vTW.x + uScroll, vTW.z);
            float n1 = tNoise(jp * 0.35), n2 = tNoise(jp * 0.06 + 2.1), n3 = tNoise(jp * 1.7 + 5.3);
            vec3 moss = mix(vec3(0.035, 0.065, 0.022), vec3(0.09, 0.15, 0.04), n1 * 0.7 + n3 * 0.3);
            moss = mix(moss, vec3(0.15, 0.1, 0.05), smoothstep(0.55, 0.8, n2) * 0.75);
            moss *= 0.8 + 0.35 * lum + 0.25 * crest;
            float edge = (tNoise(jp * vec2(0.25, 0.0) + 9.0) - 0.5) * 1.2;
            float path = 1.0 - smoothstep(2.2, 3.8, abs(vTW.z) + edge);
            vec3 dirt = vec3(0.3, 0.22, 0.13) * (0.72 + 0.45 * n3) * (0.85 + 0.3 * lum);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(moss, dirt, path), uJungle);
          }
          // Frostfall: snow, bluer in the hollows, wind-carved drifts, a trail of packed grey-blue snow
          if (uSnow > 0.001) {
            vec2 sp = vec2(vTW.x + uScroll, vTW.z);
            float s1 = tNoise(sp * 0.3), s2 = tNoise(sp * 2.1 + 4.0);
            vec3 snowC = mix(vec3(0.66, 0.74, 0.88), vec3(0.93, 0.95, 0.99), smoothstep(0.1, 0.8, lum * 1.4 + 0.25 * s1 + 0.15 * crest));
            snowC *= 0.94 + 0.08 * s2;
            float sedge = (tNoise(sp * vec2(0.3, 0.0) + 11.0) - 0.5) * 1.0;
            float spath = 1.0 - smoothstep(2.2, 3.6, abs(vTW.z) + sedge);
            vec3 packedC = vec3(0.6, 0.66, 0.76) * (0.9 + 0.15 * s2);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(snowC, packedC, spath), uSnow);
          }
          // Saltwind Harbor: concrete slabs (the same joints as the quay deck in Harbor.js, which it meets at z = -8.5),
          // rust and oil stains, a worn lane down the track, the cranes' landward rail, the road behind the container yard
          if (uHarbor > 0.001) {
            float qx = vTW.x + uScroll;
            float slab = tHash(floor(vec2(qx / 4.0, vTW.z / 2.25)));
            vec3 quay = vec3(0.4, 0.38, 0.35) * (0.88 + 0.16 * slab);
            vec2 qj = abs(fract(vec2(qx / 4.0, vTW.z / 2.25)) - 0.5);
            quay *= 1.0 - 0.18 * (1.0 - step(0.02, 0.5 - qj.x)) - 0.18 * (1.0 - step(0.03, 0.5 - qj.y));
            float inland = smoothstep(-8.5, -6.0, vTW.z);
            quay *= mix(1.0, 0.85 + 0.25 * tNoise(vec2(qx, vTW.z) * 0.3), inland);
            quay = mix(quay, vec3(0.3, 0.21, 0.15), smoothstep(0.62, 0.8, tNoise(vec2(qx, vTW.z) * 0.08 + 4.0)) * 0.45 * inland);
            quay *= 1.0 - 0.12 * (1.0 - smoothstep(1.5, 3.5, abs(vTW.z)));
            quay = mix(quay, vec3(0.2, 0.19, 0.18), step(abs(vTW.z + 5.6), 0.09));
            quay = mix(quay, vec3(0.15, 0.15, 0.16) * (0.9 + 0.2 * tNoise(vec2(qx, vTW.z))), smoothstep(30.0, 33.0, vTW.z));
            diffuseColor.rgb = mix(diffuseColor.rgb, quay, uHarbor);
          }
          // Lantern Hollow: dark moss in deep blue-green, a pale trail of moonlit stones down the track, and rings and
          // speckles of glowing fungus kept clear of the trail (they light up through the lava's emissive term)
          if (uHollow > 0.001) {
            vec2 hp = vec2(vTW.x + uScroll, vTW.z);
            float h1 = tNoise(hp * 0.3), h2 = tNoise(hp * 1.9 + 3.0);
            vec3 moss = mix(vec3(0.03, 0.035, 0.06), vec3(0.06, 0.09, 0.08), h1) * (0.85 + 0.3 * h2);
            float hedge = (tNoise(hp * vec2(0.3, 0.0) + 13.0) - 0.5) * 1.0;
            float hpath = 1.0 - smoothstep(2.0, 3.4, abs(vTW.z) + hedge);
            vec3 stone = vec3(0.26, 0.26, 0.32) * (0.75 + 0.4 * h2);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(moss, stone, hpath), uHollow);
            float ring = 1.0 - smoothstep(0.0, 0.018, abs(tNoise(hp * 0.12 + 7.0) - 0.5));
            ring *= step(0.55, tNoise(hp * 0.03 + 5.0)); // rings only here and there
            float speck = step(0.965, tNoise(hp * 2.7 + 1.0));
            float away = smoothstep(4.5, 7.5, abs(vTW.z));
            vec3 gc = mix(vec3(0.15, 0.9, 1.0), vec3(1.0, 0.3, 0.85), step(0.5, tNoise(hp * 0.05 + 2.0)));
            tLavaCol += gc * (0.45 * ring + 0.5 * speck) * away * uHollow;
          }
          // Night City: kerb and sidewalk slabs along the road, then city blocks (pale tiled plazas or dark
          // lots); a cross street every 64 m (City keeps its buildings out of them) with a zebra crossing
          // by the road; wet patches that catch the sky; lamp pools on the far sidewalk after dark
          if (uCity > 0.001) {
            float cx = vTW.x + uScroll;
            float cz = vTW.z;
            float az = abs(cz);
            float bx = mod(cx, 64.0);
            float cross = 1.0 - step(10.0, bx);
            float gh = tHash(floor(vec2(cx, cz) * 3.0));
            vec2 slab = fract(vec2(cx, cz) / 1.5);
            float seam = 1.0 - step(0.06, slab.x) * step(0.06, slab.y);
            vec3 walk = vec3(0.4, 0.39, 0.37) * (0.9 + 0.14 * tHash(floor(vec2(cx, cz) / 1.5))) * (1.0 - 0.35 * seam);
            walk = mix(walk, vec3(0.62, 0.61, 0.58), step(3.2, az) * (1.0 - step(3.5, az)));
            vec3 asph = vec3(0.075, 0.078, 0.085) * (0.85 + 0.3 * gh);
            float bh = tHash(vec2(floor(cx / 64.0), floor(cz / 40.0)) + 7.0);
            vec2 tile = fract(vec2(cx, cz) / 3.0);
            float tseam = 1.0 - step(0.04, tile.x) * step(0.04, tile.y);
            vec3 plaza = mix(vec3(0.3, 0.29, 0.28) * (1.0 - 0.3 * tseam), vec3(0.11, 0.115, 0.12) * (0.9 + 0.2 * gh), step(0.55, bh));
            float onWalk = 1.0 - step(7.5, az);
            vec3 cityCol = mix(plaza, walk, onWalk);
            float zebra = step(3.5, az) * step(az, 6.5) * step(0.5, fract(bx / 1.1)) * step(0.8, bx) * step(bx, 9.2);
            vec3 street = mix(asph, vec3(0.75, 0.74, 0.7), zebra);
            street = mix(street, vec3(0.7, 0.6, 0.2), step(abs(bx - 5.0), 0.08) * step(7.5, az) * step(0.5, fract(cz / 3.0)));
            cityCol = mix(cityCol, street, cross);
            cityCol *= 0.88 + 0.22 * tNoise(vec2(cx, cz) * 0.35);
            diffuseColor.rgb = mix(diffuseColor.rgb, cityCol, uCity);
            tWet = smoothstep(0.58, 0.68, tNoise(vec2(cx, cz) * 0.06 + 1.3)) * (1.0 - 0.6 * onWalk * (1.0 - cross)) * uCity;
            diffuseColor.rgb *= 1.0 - 0.35 * tWet;
            float ld = (fract((vTW.x + uLampScroll) / 14.0 + 0.5) - 0.5) * 14.0;
            tPool = exp(-ld * ld / 12.0) * exp(-(cz + 3.6) * (cz + 3.6) / 5.0) * uNight * uCity;
          }
        }
        `
      )
      .replace('#include <normal_fragment_maps>', NORMAL_MAPS)
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, mix(0.82, 0.16, tWet), uCity);
        `
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
        #include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(2.0, 0.55, 0.1) * tLava + tLavaCol;
        totalEmissiveRadiance += vec3(1.0, 0.72, 0.42) * tPool * 0.3;
        `
      );
  }
}
