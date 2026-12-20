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

// ---------- couleurs : zones des textures de vêtements ----------
// fractions de l'image depuis le haut : [x0, y0, x1, y1]
const ZONES = {
  male_casualsuit01: { bas: [0, 0, 1, 1] },
  male_casualsuit02: { haut: [[0, 0, 1, 0.42]], bas: [0, 0.42, 0.8, 1] },
  male_casualsuit03: { haut: [[0.62, 0.2, 1, 0.6], [0, 0.55, 1, 1]], bas: [0, 0, 0.62, 0.55] },
  male_casualsuit04: { haut: [[0, 0, 1, 0.42]], bas: [0, 0.42, 0.8, 1] },
  male_casualsuit05: { bas: [0, 0.55, 0.62, 1] },
  male_casualsuit06: { bas: [0, 0.42, 0.8, 1] },
  female_casualsuit01: { haut: [[0, 0, 1, 0.47], [0.7, 0.55, 1, 0.92]], bas: [0, 0.47, 0.7, 1] },
  female_casualsuit02: { haut: [[0, 0, 1, 0.47], [0.7, 0.55, 1, 0.92]], bas: [0, 0.47, 0.7, 1] },
  female_sportsuit01: { haut: [[0, 0, 1, 0.47], [0.7, 0.55, 1, 0.92]] },
  female_elegantsuit01: { haut: [[0, 0, 1, 1]] },
};
const BAS = [null, null, null, [0.05, 0.05, 0.055], [0.3, 0.3, 0.32], [0.52, 0.44, 0.31], [0.27, 0.29, 0.19], [0.09, 0.11, 0.2]];
const NONE = [0, 0, -1, -1];

const GLSL = /* glsl */`
uniform float uHue;
uniform vec4 uTop0, uTop1, uBot;
uniform vec3 uBotTint;
uniform float uBotMix;
float inBox(vec2 p, vec4 b) { return step(b.x, p.x) * step(p.x, b.z) * step(b.y, p.y) * step(p.y, b.w); }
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
  vec2 q = vMapUv;
  if (inBox(q, uTop0) + inBox(q, uTop1) > 0.0) {
    vec3 h = rgb2hsv(diffuseColor.rgb);
    if (h.y > 0.28 && h.z > 0.03) { h.x = fract(h.x + uHue); diffuseColor.rgb = hsv2rgb(h); }
  }
  if (inBox(q, uBot) > 0.0) {
    float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    diffuseColor.rgb = mix(diffuseColor.rgb, uBotTint * l * 2.4, uBotMix);
  }
}
#endif
`;

function tenueMat(src, zone, seed) {
  const m = src.clone();
  const top = zone.haut ?? [];
  const bas = zone.bas ? BAS[Math.floor(hash(seed + 'b') * BAS.length)] : null;
  const U = {
    uHue: { value: top.length && hash(seed + 'h') < 0.85 ? hash(seed + 'hh') : 0 },
    uTop0: { value: top[0] ?? NONE }, uTop1: { value: top[1] ?? NONE },
    uBot: { value: bas ? zone.bas : NONE }, uBotTint: { value: bas ?? [0, 0, 0] }, uBotMix: { value: bas ? 0.92 : 0 },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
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
    if (key) { o.material = tenueMat(o.material, ZONES[key], seed); return; }
    if (/short0|bob0|braid|long0|ponytail|afro/i.test(o.name)) {
      o.material = o.material.clone();
      o.material.color.multiplyScalar(0.55 + hash(seed + 'c') * 0.7);    // plus foncés ou plus clairs
    }
  });
}
