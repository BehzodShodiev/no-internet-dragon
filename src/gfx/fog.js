// Height fog with sun in-scattering, for every material that uses three's fog (part E2).
// The scene keeps its FogExp2 (colour and density are still set by Environment); on top of that:
//   - the fog thins with height: the density is scaled by exp(-falloff * (mean height of the view ray - base)),
//     so mist lies in the valleys and the tops of mesas, towers and canopy rise out of it;
//   - looking toward the sun, the fog takes on the sun's colour (a forward-scattering glow).
// The new uniforms hold Float32Arrays shared by reference: three's UniformsUtils.clone copies Colors and
// Vectors but passes typed arrays through, so one write per frame (Environment) reaches every material.
// A material without them (a ShaderMaterial built without UniformsLib.fog) reads zeros: plain fog, as before.
import * as THREE from 'three';

export const FOG = {
  sunDir: new Float32Array([0, 1, 0]),
  sun: new Float32Array([0, 0, 0]), // in-scattered sun colour (0 = none)
  height: new Float32Array([0, 0]), // [falloff per unit, base height]; falloff 0 = uniform fog
};

let installed = false;

export function installFog() {
  if (installed) return;
  installed = true;
  const U = { fogSunDir: { value: FOG.sunDir }, fogSun: { value: FOG.sun }, fogHeight: { value: FOG.height } };
  Object.assign(THREE.UniformsLib.fog, U);
  for (const lib of Object.values(THREE.ShaderLib)) if (lib.uniforms && 'fogColor' in lib.uniforms) Object.assign(lib.uniforms, U);
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = /* glsl */ `#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorld;
#endif`;
  // world position from the view-space one: the view matrix is a rotation R and a translation t, so
  // world = transpose(R) * (mv - t), with no per-vertex matrix inverse
  C.fog_vertex = /* glsl */ `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorld = transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz);
#endif`;
  C.fog_pars_fragment = /* glsl */ `#ifdef USE_FOG
  uniform vec3 fogColor;
  uniform vec3 fogSunDir;
  uniform vec3 fogSun;
  uniform vec2 fogHeight;
  varying float vFogDepth;
  varying vec3 vFogWorld;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`;
  C.fog_fragment = /* glsl */ `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogH = exp(-fogHeight.x * max(0.5 * (cameraPosition.y + vFogWorld.y) - fogHeight.y, 0.0));
    float fogD = fogDensity * fogH * vFogDepth;
    float fogFactor = 1.0 - exp(-fogD * fogD);
  #else
    float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  vec3 fogDirV = normalize(vFogWorld - cameraPosition + vec3(0.0, 1e-4, 0.0));
  float fogSunK = max(dot(fogDirV, fogSunDir), 0.0);
  vec3 fogC = fogColor + fogSun * (fogSunK * fogSunK * fogSunK * fogSunK * fogSunK * fogSunK);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogC, fogFactor);
#endif`;
}

installFog(); // before any material is built or compiled (main.js imports this module first)
