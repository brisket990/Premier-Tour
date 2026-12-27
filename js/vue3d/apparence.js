// ============================================================
//  Apparence des victimes (vue 3D) : quel modèle, quelles couleurs
// ============================================================
//  - Modèles : 48 personnages de victimes (outils/blender/personnages.py),
//    répartis pour que deux victimes voisines dans la liste ne partagent pas
//    le même tant qu'il en reste de libres (selon sexe et âge de la fiche).
//    Sur téléphone, un sous-ensemble plus petit (mémoire graphique).
//  - Couleurs propres à chaque victime, sans texture supplémentaire : le
//    haut change de teinte (zones colorées de la texture), le pantalon peut
//    devenir noir, gris, beige ou kaki, les cheveux plus clairs ou plus foncés.

import * as THREE from 'three';
import { avecSondes } from './lumiere3d.js';

const H = Array.from({ length: 18 }, (_, i) => `h${i + 1}`);
const F = Array.from({ length: 18 }, (_, i) => `f${i + 1}`);
const LISTES = {
  h: H, f: F,
  sh: ['s1', 's3', 's5'], sf: ['s2', 's4', 's6'],
  eh: ['e1', 'e3', 'e5'], ef: ['e2', 'e4', 'e6'],
};
const MOBILE = { h: 6, f: 6, sh: 2, sf: 2, eh: 2, ef: 2 };

const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };

/** Répartiteur de modèles (un par scène) */
export function createCasting(mobile = false) {
  const used = new Map();
  return function modelFor(v) {
    const c = v.clinical ?? {};
    const fem = c.sex ? /^f/i.test(c.sex) : hash(v.id) < 0.45;
    const age = +c.age || 0;
    const cat = age && age < 14 ? (fem ? 'ef' : 'eh') : age >= 62 ? (fem ? 'sf' : 'sh') : fem ? 'f' : 'h';
    const list = LISTES[cat].slice(0, mobile ? MOBILE[cat] : undefined);
    // le moins utilisé, en partant d'un choix propre à la victime
    const start = Math.floor(hash(v.id + '#') * list.length);
    let best = list[start], bn = Infinity;
    for (let k = 0; k < list.length; k++) {
      const id = list[(start + k) % list.length];
      const n = used.get(id) ?? 0;
      if (n < bn) { bn = n; best = id; }
    }
    used.set(best, bn + 1);
    return best;
  };
}

// ---------- couleurs : haut et bas du vêtement ----------
// Chaque morceau de tissu (île de la texture) est rangé « bas » s'il suit
// surtout les jambes (pantalon, short), « haut » sinon (t-shirt, manches) : on
// le lit dans le squelette, pas dans des rectangles de texture approximatifs
// (qui coupaient un jean en deux couleurs).
// haut : le haut peut changer de teinte ; bas : le pantalon peut changer de
// couleur ; tout : toute la tenue change de teinte (robe)
const ZONES = {
  male_casualsuit01: { bas: true },
  male_casualsuit02: { haut: true, bas: true },
  male_casualsuit03: { haut: true, bas: true },
  male_casualsuit04: { haut: true, bas: true },
  male_casualsuit05: { haut: true, bas: true },
  male_casualsuit06: { bas: true },
  female_casualsuit01: { haut: true, bas: true },
  female_casualsuit02: { haut: true, bas: true },
  female_sportsuit01: { haut: true },
  female_elegantsuit01: { tout: true },
};
const LEG = /^(thigh|calf|foot|ball)_/;

/** Attribut aBas (1 : morceau de pantalon) calculé une fois par géométrie */
function zoneBas(o) {
  const g = o.geometry;
  if (g.attributes.aBas) return;
  const n = g.attributes.position.count, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const bones = o.skeleton?.bones ?? [];
  const leg = bones.map((b) => LEG.test(b.name));
  const parent = new Int32Array(n).map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const idx = g.index?.array;
  if (idx) for (let t = 0; t < idx.length; t += 3) {
    const a = find(idx[t]), b = find(idx[t + 1]), c = find(idx[t + 2]);
    parent[b] = a; parent[find(c)] = find(a);
  }
  const sum = new Float32Array(n), cnt = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let w = 0;
    if (si && sw) for (let k = 0; k < 4; k++) if (leg[si.getComponent(i, k)]) w += sw.getComponent(i, k);
    const r = find(i); sum[r] += w; cnt[r]++;
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) { const r = find(i); out[i] = sum[r] / cnt[r] > 0.3 ? 1 : 0; }
  const aBas = new THREE.BufferAttribute(out, 1);
  for (const l of g.userData.lods ?? [g]) l.setAttribute('aBas', aBas);      // mêmes sommets à tous les niveaux de détail
}

const BAS = [null, null, null, [0.05, 0.05, 0.055], [0.3, 0.3, 0.32], [0.52, 0.44, 0.31], [0.27, 0.29, 0.19], [0.09, 0.11, 0.2]];

const GLSL = /* glsl */`
uniform float uHue, uTout;
uniform vec3 uBotTint;
uniform float uBotMix;
varying float vBas;
vec3 rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1e-10)), d / (q.x + 1e-10), q.x);
}
vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}
`;
const PATCH = /* glsl */`
#include <map_fragment>
#ifdef USE_MAP
{
  if (vBas < 0.5 || uTout > 0.5) {
    vec3 h = rgb2hsv(diffuseColor.rgb);
    if (h.y > 0.28 && h.z > 0.03) { h.x = fract(h.x + uHue); diffuseColor.rgb = hsv2rgb(h); }
  }
  if (vBas > 0.5 && uTout < 0.5) {
    float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    diffuseColor.rgb = mix(diffuseColor.rgb, uBotTint * l * 2.4, uBotMix);
  }
}
#endif
`;

function tenueMat(src, zone, seed) {
  const m = src.clone();
  const bas = zone.bas ? BAS[Math.floor(hash(seed + 'b') * BAS.length)] : null;
  const U = {
    uHue: { value: (zone.haut || zone.tout) && hash(seed + 'h') < 0.85 ? hash(seed + 'hh') : 0 },
    uTout: { value: zone.tout ? 1 : 0 },
    uBotTint: { value: bas ?? [0, 0, 0] }, uBotMix: { value: bas ? 0.92 : 0 },
  };
  m.onBeforeCompile = (sh) => {
    avecSondes(sh);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aBas;\nvarying float vBas;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBas = aBas;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL).replace('#include <map_fragment>', PATCH);
  };
  m.customProgramCacheKey = () => 'tenue-variee';
  return m;
}

/** Couleurs propres à une victime (matériaux clonés pour ce personnage seulement) */
export function varier(obj, seed) {
  obj.traverse((o) => {
    if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
    const key = Object.keys(ZONES).find((k) => o.name.includes(k) || o.material.name?.includes(k));
    if (key) { zoneBas(o); o.material = tenueMat(o.material, ZONES[key], seed); return; }
    if (/short0|bob0|braid|long0|ponytail|afro/i.test(o.name)) {
      o.material = o.material.clone();
      o.material.color.multiplyScalar(0.55 + hash(seed + 'c') * 0.7);    // plus foncés ou plus clairs
    }
  });
}
