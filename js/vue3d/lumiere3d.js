// ============================================================
//  Lumière précalculée (outils/blender/lumiere.py) et reflets
// ============================================================
//  - lumiere.webp : lumière reçue par chaque surface du décor (ombres
//    douces, rebonds colorés), posée en « lightMap » sur le second jeu d'UV ;
//  - sondes.png : la même lumière en l'air, une sonde à six faces par mètre.
//    Tout ce qui n'a pas de lightMap (personnages, matériel, brancards)
//    s'y éclaire : une victime sous un néon rouge devient rouge ;
//  - reflets : le lieu lui-même, pris une fois, atténué dans les coins sombres.
//  Seules la torche, la lanterne, les gyrophares et les flammes restent des
//  lampes temps réel.

import * as THREE from 'three';

const image = (url) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = url; });

/** Charge les deux images ; null si le lieu n'en a pas */
export async function chargerLumiere(base, cuisson) {
  if (!cuisson) return null;
  try {
    const [carte, son] = await Promise.all([image(base + 'lumiere.webp'), image(base + 'sondes.png')]);
    return { carte: textureCarte(carte), volume: textureSondes(son, cuisson), force: 1, ...cuisson };
  } catch (e) {
    console.warn('Lumière précalculée absente, éclairage temps réel :', e?.message ?? e.type);
    return null;
  }
}

function textureCarte(img) {
  const t = new THREE.Texture(img);
  t.flipY = false;                               // même sens que les UV du glTF
  t.colorSpace = THREE.SRGBColorSpace;
  t.channel = 1;
  t.generateMipmaps = false;                     // un atlas réduit mélangerait des surfaces voisines
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// image (nx × 6·nz·ny) → texture 3D (nx, ny, 6·nz), en linéaire
function textureSondes(img, { sondes: g, plafond }) {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0);
  const src = x.getImageData(0, 0, img.width, img.height).data;
  const LIN = new Uint16Array(256);
  for (let i = 0; i < 256; i++) { const v = i / 255; LIN[i] = THREE.DataUtils.toHalfFloat((v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * plafond); }
  const out = new Uint16Array(src.length), un = THREE.DataUtils.toHalfFloat(1);
  for (let i = 0; i < src.length; i += 4) { out[i] = LIN[src[i]]; out[i + 1] = LIN[src[i + 1]]; out[i + 2] = LIN[src[i + 2]]; out[i + 3] = un; }
  const t = new THREE.Data3DTexture(out, g.nx, g.ny, 6 * g.nz);
  t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const U = { sondesTex: { value: null }, sondesDim: { value: new THREE.Vector4() }, sondesPas: { value: new THREE.Vector2(1, 0) }, sondesForce: { value: 1 } };
let pret = false;

/** À appeler dans tout onBeforeCompile propre à un matériau */
export function avecSondes(sh) { if (pret) Object.assign(sh.uniforms, U); }

const SONDES = /* glsl */`
#if ! defined( USE_LIGHTMAP )
uniform highp sampler3D sondesTex;
uniform vec4 sondesDim;
uniform vec2 sondesPas;
uniform float sondesForce;
vec3 lireSonde( vec3 g, float face ) {
  return texture( sondesTex, vec3( ( g.xz + 0.5 ) / sondesDim.xy, ( face * sondesDim.z + g.y + 0.5 ) / ( 6.0 * sondesDim.z ) ) ).rgb;
}
vec3 lumiereSondes( vec3 p, vec3 n ) {
  vec3 g = clamp( vec3( p.x, p.y - sondesPas.y, p.z ) / sondesPas.x, vec3( 0.0 ), sondesDim.xzy - 1.0 );
  vec3 n2 = n * n;
  return n2.x * lireSonde( g, n.x > 0.0 ? 0.0 : 1.0 ) + n2.y * lireSonde( g, n.y > 0.0 ? 2.0 : 3.0 ) + n2.z * lireSonde( g, n.z > 0.0 ? 4.0 : 5.0 );
}
#endif
`;

function remplacer(chunk, a, b) {
  const s = THREE.ShaderChunk[chunk];
  if (!s.includes(a)) { console.warn('Three.js a changé :', chunk); return false; }
  THREE.ShaderChunk[chunk] = s.replace(a, b);
  return true;
}

/** Branche les sondes sur tous les matériaux sans lightMap, et atténue les reflets à l'ombre */
export function installerLumiere(L) {
  U.sondesTex.value = L.volume;
  U.sondesDim.value.set(L.sondes.nx, L.sondes.ny, L.sondes.nz, 0);
  U.sondesPas.value.set(L.sondes.pas, L.sondes.z0);
  U.sondesForce.value = L.force;
  L.regler = (f) => { U.sondesForce.value = f; };          // essais de niveau (outils de test)
  if (pret) return;
  pret = true;
  THREE.ShaderChunk.lights_pars_begin += SONDES;
  remplacer('lights_fragment_begin', 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );', `vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );
	#if ! defined( USE_LIGHTMAP )
		irradiance += PI * sondesForce * lumiereSondes( ( ( vec4( geometryPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz, normalize( ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz ) );
	#endif`);
  // la lumière diffuse vient déjà de la cuisson : de l'image du lieu, on ne garde que les reflets
  remplacer('lights_fragment_maps', 'iblIrradiance += getIBLIrradiance( geometryNormal );', '');
  remplacer('lights_fragment_maps', 'radiance += iblRadiance;', 'radiance += iblRadiance * clamp( dot( irradiance, vec3( 0.2126, 0.7152, 0.0722 ) ) * 3.0, 0.04, 1.6 );');
  THREE.Material.prototype.onBeforeCompile = function (sh) { avecSondes(sh); };
}

/** Le lieu vu depuis un point → image des reflets */
export function prendreReflets(renderer, scene, [x, y, z]) {
  const cible = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
  const cam = new THREE.CubeCamera(0.3, 90, cible);
  cam.position.set(x, y, z);
  const tm = renderer.toneMapping, ombres = renderer.shadowMap.enabled;
  renderer.toneMapping = THREE.NoToneMapping;
  cam.update(renderer, scene);
  renderer.toneMapping = tm; renderer.shadowMap.enabled = ombres;
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromCubemap(cible.texture).texture;
  pm.dispose(); cible.dispose();
  return env;
}
