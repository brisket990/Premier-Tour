// ============================================================
//  Blessures ciblées : quel geste sur quelle plaie
// ============================================================
//  Les blessures dessinées sur la fiche (victims[].injuries, à défaut lues dans
//  le bilan lésionnel) deviennent des cibles : on choisit SUR QUELLE plaie
//  poser un garrot, un pansement, un 3 côtés ou l'exsufflation.
//
//  Règles :
//   - compatibilité anatomique : garrot = membre ; 3 côtés / exsufflation = thorax ;
//     pansements = plaie (pas sur une contusion, une fracture fermée, une brûlure) ;
//   - « bonne » plaie : un geste qui doit ARRÊTER le saignement (effet « stop »), et tout
//     garrot, n'agit que sur la plaie la plus grave compatible (à gravité égale : n'importe
//     laquelle). Un garrot sur l'avant-bras quand c'est la cuisse qui saigne ne sert à rien.
//     Un pansement « utile » (slow, helpful) compte sur n'importe quelle plaie ;
//   - « count » (ex. 2 garrots pour deux cuisses) = autant de plaies DIFFÉRENTES traitées.
//  Sans blessure lisible (fiche PNG, bilan vide), le jeu garde l'ancien comportement.

import { parseSpec, autoSpec } from './cardgen.js';

const LIMB = new Set(['arm', 'elbow', 'forearm', 'hand', 'thigh', 'knee', 'calf', 'leg', 'ankle', 'foot']);
const THORAX = new Set(['chest', 'ribs', 'heart']);
const BLEEDING = ['amput', 'ball', 'tear', 'cut', 'shards', 'exit', 'hematoma', 'graze'];   // du plus au moins grave
const LOCAL = new Set(['tourniquet', 'compressive', 'hemostatic', 'chestSeal', 'needle']);

export const REGION_LABEL = {
  head: 'tête', forehead: 'front', face: 'visage', ear: 'oreille', neck: 'cou', shoulder: 'épaule', chest: 'thorax', ribs: 'côtes',
  heart: 'région précordiale', abdomen: 'abdomen', flank: 'flanc', pelvis: 'bassin', groin: 'racine de cuisse', femoral: 'pli de l\'aine',
  arm: 'bras', elbow: 'coude', forearm: 'avant-bras', hand: 'main', thigh: 'cuisse', knee: 'genou', calf: 'jambe', leg: 'jambe',
  ankle: 'cheville', foot: 'pied', body: 'corps',
};
const KIND_LABEL = {
  ball: 'plaie par balle', graze: 'plaie tangentielle', cut: 'plaie par arme blanche', shards: 'éclats', exit: 'orifice de sortie',
  tear: 'déchirure', hematoma: 'hématome', amput: 'amputation', blunt: 'contusion', fracture: 'fracture', burn: 'brûlure',
  blast: 'blast', ear: 'blast auriculaire',
};
const SIDE = { R: ' droit', L: ' gauche', C: '' };
const FEM = new Set(['tête', 'oreille', 'épaule', 'côtes', 'région précordiale', 'racine de cuisse', 'main', 'cuisse', 'jambe', 'cheville']);

export const isLocal = (action) => LOCAL.has(action);

/** Libellé lisible : « plaie par balle · cuisse droite » */
export function woundLabel(m) {
  const where = REGION_LABEL[m.region] ?? m.region;
  let side = SIDE[m.side] ?? '';
  if (side && FEM.has(where) && !side.endsWith('e')) side += 'e';   // droit → droite ; gauche reste gauche
  return `${KIND_LABEL[m.kind] ?? m.kind} · ${where}${side}${m.dos ? ' (dos)' : ''}`;
}

/** Blessures de la victime (mêmes indices que le dessin de la fiche) */
export function woundsOf(v) {
  if (v._wounds) return v._wounds;
  const spec = v.injuries ?? v.entry?.injuries;
  const list = spec != null ? parseSpec(spec) : autoSpec(v.clinical ?? v.entry?.clinical, v.id);
  v._wounds = list.map((m, i) => ({ ...m, i }));
  return v._wounds;
}

/** Ce geste peut-il se poser sur cette blessure ? null = oui, sinon la raison */
export function incompatible(action, m) {
  const r = m.region;
  const bleeding = BLEEDING.includes(m.kind);
  switch (action) {
    case 'tourniquet':
      if (!LIMB.has(r)) return r === 'groin' || r === 'femoral' || r === 'neck' || r === 'shoulder' || r === 'pelvis'
        ? 'Zone jonctionnelle : un garrot ne peut pas se poser ici (pansement hémostatique + compression).'
        : 'Un garrot se pose sur un membre.';
      if (!bleeding) return 'Pas de plaie qui saigne ici : le garrot n\'est pas indiqué.';
      return null;
    case 'compressive':
    case 'hemostatic':
      return bleeding ? null : 'Pas de plaie à panser ici.';
    case 'chestSeal':
      return THORAX.has(r) || r === 'flank' ? (bleeding ? null : 'Pas de plaie soufflante ici.') : 'Le pansement 3 côtés est réservé aux plaies du thorax.';
    case 'needle':
      return THORAX.has(r) || m.kind === 'blast' ? null : 'L\'exsufflation se fait sur le thorax.';
    default:
      return null;
  }
}

const sev = (m) => {
  const k = BLEEDING.indexOf(m.kind);
  return k < 0 ? 0 : BLEEDING.length - k;
};

/** Blessures compatibles avec le geste */
export function targetsFor(v, action) {
  if (!LOCAL.has(action)) return [];
  return woundsOf(v).filter((m) => m.kind !== 'tq' && !incompatible(action, m));
}

/**
 * Blessures sur lesquelles l'effet du profil joue : les plus graves compatibles
 * (autant que le profil demande de gestes ; ex-aequo inclus).
 */
export function rightTargets(v, action, need = 1) {
  const list = targetsFor(v, action);
  if (!list.length) return [];
  const sorted = [...list].sort((a, b) => sev(b) - sev(a));
  const bar = sev(sorted[Math.min(need, sorted.length) - 1]);
  return list.filter((m) => sev(m) >= bar);
}

/** Indices des plaies où ce geste est déjà posé */
export const treatedWith = (v, action) => new Set(v.careLog.filter((c) => c.action === action && c.w != null).map((c) => c.w));

/** Choix automatique (équipes de renfort, bouton sans choix) : la bonne plaie pas encore traitée */
export function pickWound(v, action, need = 1) {
  const done = treatedWith(v, action);
  const good = rightTargets(v, action, need).find((m) => !done.has(m.i));
  if (good) return good.i;
  const any = targetsFor(v, action).find((m) => !done.has(m.i));
  return any ? any.i : null;
}
