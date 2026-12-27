// ============================================================
//  Matières du décor : photos CC0 (outils/matieres.py)
// ============================================================
//  Chaque matériau du lieu, reconnu à son nom, reçoit une couleur, un relief
//  et une rugosité photographiés. La teinte moyenne d'origine est gardée,
//  ainsi que les dessins (affiches, carrelages peints) : seul le grain change.
//  Rien n'est chargé qui ne serve au lieu affiché.

import * as THREE from 'three';

const DOSSIER = 'modeles/matieres/';
// matériau : [matière, taille d'une répétition (m), { relief, dessin: garder la texture d'origine, teinte: couleur moyenne imposée }]
const POSE = {
  parquet: ['parquet', 2.2, { relief: 0.8, teinte: [0.13, 0.062, 0.027] }], plancher_scene: ['planches', 2, { relief: 0.8, teinte: [0.05, 0.04, 0.035] }],
  bois_bar: ['planches', 1.4], bois_secours: ['planches', 1.2], manege_bois: ['planches', 1.2],
  mur_salle: ['crepi', 2.5, { relief: 0.7 }], mur_hall: ['crepi', 2.5, { relief: 0.7 }], facade: ['crepi', 2], facade_rouge: ['crepi', 2], facade_verte: ['crepi', 2],
  moquette: ['moquette', 0.8, { relief: 1.4 }], siege_velours: ['toile', 0.35], rideau: ['toile', 0.6], toile_hp: ['toile', 0.3], grille_hp: ['toile', 0.2],
  beton: ['beton_brut', 3], beton_mur: ['beton_brut', 3], pierre_quai: ['beton', 2], platras: ['platre', 1], immeubles_voisins: ['crepi', 3, { dessin: true }],
  carrelage: ['beton', 2, { dessin: true, relief: 0.3 }], paves: ['paves', 2.6], bitume: ['bitume', 2.6], trottoir: ['beton', 2.4, { dessin: true }],
  roche: ['roche', 3], sol_quai: ['enrobe', 2.4], sol_quai_brule: ['enrobe', 2.4, { dessin: true }], podotactile: ['beton', 1],
  ballast: ['ballast', 1.6, { relief: 1.3 }], traverse: ['beton_brut', 1.5], sol_couloir: ['granito', 1.2, { dessin: true }], marche: ['granito', 1.2],
  faience: ['beton', 2, { dessin: true, relief: 0.25 }], sol_voiture: ['granito', 0.8], sol_brule: ['enrobe', 1.5, { dessin: true }], caisse_brulee: ['roche', 1.5],
  siege_rouge: ['toile', 0.3], siege_bleu: ['toile', 0.3], siege_brule: ['roche', 0.6],
  sol_prom: ['bitume', 2, { dessin: true }], piste_verte: ['bitume', 2], dallage: ['dalles', 2.4], pierre: ['beton', 2], galets: ['galets', 1.8, { relief: 1.4 }],
  galets_mouilles: ['galets', 1.8], gazon: ['gazon', 1.5], haie: ['gazon', 0.9, { relief: 2 }], tronc: ['ecorce', 0.8, { relief: 1.4 }], toit: ['beton_brut', 2],
  corps_a: ['crepi', 2.4], corps_b: ['crepi', 2.4], corps_c: ['crepi', 2.4], stuc: ['platre', 2], palais: ['crepi', 2.4, { dessin: true }],
  facade_a: ['crepi', 2.4, { dessin: true }], facade_b: ['crepi', 2.4, { dessin: true }], facade_c: ['crepi', 2.4, { dessin: true }],
  bache_pma: ['lin', 0.5], bache_verte: ['lin', 0.5], toile_picot: ['lin', 0.4], toile_rouge: ['lin', 0.5], toile_creme: ['lin', 0.5], toile_bleue: ['lin', 0.5],
  store_rouge: ['lin', 0.5, { dessin: true }], store_vert: ['lin', 0.5, { dessin: true }], store_bleu: ['lin', 0.5, { dessin: true }], serviette: ['toile', 0.3, { dessin: true }],
  tissu_noir: ['toile', 0.3], tissu_jean: ['toile', 0.25], tissu_kaki: ['toile', 0.3], tissu_rouge: ['toile', 0.3], tissu_gris: ['toile', 0.3], tissu_beige: ['toile', 0.3],
};

const loader = new THREE.TextureLoader();
const cache = new Map();
function tex(nom, couleur, aniso) {
  if (!cache.has(nom)) {
    cache.set(nom, loader.loadAsync(DOSSIER + nom + '.webp').then((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = couleur ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = aniso;
      return t;
    }));
  }
  return cache.get(nom);
}
// même image, répétition propre à un matériau
const repete = (t, r) => { const c = t.clone(); c.repeat.set(r, r); return c; };

/** Couleur moyenne (linéaire) d'un matériau, texture comprise */
function moyenne(m) {
  const c = m.color.clone();
  if (!m.map?.image) return c;
  const k = document.createElement('canvas');
  k.width = k.height = 16;
  const x = k.getContext('2d', { willReadFrequently: true });
  x.drawImage(m.map.image, 0, 0, 16, 16);
  const d = x.getImageData(0, 0, 16, 16).data, s = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) s[j] += (d[i + j] / 255) ** 2.2 / 256;
  return c.multiply(new THREE.Color().setRGB(...s));
}

/** Mètres par unité d'UV dans une géométrie (racine du rapport des surfaces) */
function echelle(g) {
  const P = g.attributes.position, T = g.attributes.uv, I = g.index;
  if (!T) return 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let S = 0, V = 0;
  const pas = 3 * Math.max(1, Math.floor(I.count / 3 / 400));         // 400 triangles suffisent
  for (let i = 0; i < I.count; i += pas) {
    const [p, q, r] = [I.getX(i), I.getX(i + 1), I.getX(i + 2)];
    a.fromBufferAttribute(P, p); b.fromBufferAttribute(P, q).sub(a); c.fromBufferAttribute(P, r).sub(a);
    S += b.cross(c).length();
    V += Math.abs((T.getX(q) - T.getX(p)) * (T.getY(r) - T.getY(p)) - (T.getX(r) - T.getX(p)) * (T.getY(q) - T.getY(p)));
  }
  return V > 0 ? Math.sqrt(S / V) : 0;
}

/** Habille le décor ; les textures arrivent en parallèle, avant la première image */
export async function poserMatieres(racine, aniso, leger = false) {
  let infos;
  try { infos = await fetch(DOSSIER + 'matieres.json').then((r) => r.json()); } catch { return; }
  const vus = new Map();
  racine.traverse((o) => { if (o.isMesh && POSE[o.material.name] && !vus.has(o.material)) vus.set(o.material, o.geometry); });
  await Promise.all([...vus].map(async ([m, g]) => {
    const [nom, taille, { relief = 1, dessin = false, teinte = null } = {}] = POSE[m.name];
    const e = echelle(g);
    if (!e || !infos[nom]) return;
    const rep = e / taille;
    try {
      const [c, n, r] = await Promise.all([dessin ? null : tex(nom, true, aniso), leger ? null : tex(nom + '_n', false, aniso), leger ? null : tex(nom + '_r', false, 1)]);
      if (c) {
        const but = teinte ? new THREE.Color().setRGB(...teinte) : moyenne(m), moy = infos[nom].moyenne;
        m.map = repete(c, rep);
        m.color.setRGB(...['r', 'g', 'b'].map((k, i) => Math.min(4, but[k] / Math.max(0.02, moy[i]))));
      }
      if (n) { m.normalMap = repete(n, rep); m.normalScale.setScalar(relief); }
      if (r) { m.roughnessMap = repete(r, rep); m.roughness = Math.min(1, m.roughness * 1.25); }
      m.needsUpdate = true;
    } catch (err) { console.warn('Matière non chargée :', nom, err?.message ?? err.type); }
  }));
}
