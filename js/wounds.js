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

// ---------- saignement d'une plaie après un geste (ce que l'équipe voit) ----------
const HEMOSTASE = new Set(['tourniquet', 'compressive', 'hemostatic']);
const STATE_OF = { stop: 'stop', excessive: 'stop', helpful: 'stop', slow: 'slow', useless: 'bleed', worsen: 'bleed' };
export const BLEED_TEXT = { stop: 'ne saigne plus', slow: 'saigne moins', bleed: 'saigne toujours', dry: 'ne saignait pas' };

const CHAIN = [['thigh', 'knee', 'calf', 'leg', 'ankle', 'foot'], ['arm', 'elbow', 'forearm', 'hand']];
const lvl = (r) => { for (const ch of CHAIN) { const k = ch.indexOf(r); if (k >= 0) return [ch, k]; } return [null, -1]; };
/** Un garrot posé sur la plaie g arrête aussi la plaie m si elle est plus bas sur le même membre */
function below(g, m) {
  if (!g || !m || g.side !== m.side) return false;
  const [cg, kg] = lvl(g.region), [cm, km] = lvl(m.region);
  return cg && cg === cm && km > kg;
}
/** Ligne du journal des gestes : état de la plaie juste après ce geste (un geste inutile ne fait pas repartir le saignement) */
export function bleedOfCare(v, c) {
  if (!HEMOSTASE.has(c.action) || c.w == null) return null;
  return woundBleed(v, c.w, v.careLog.slice(0, v.careLog.indexOf(c) + 1));
}

// ---------- hémorragie visible sur chaque plaie (avant même tout geste) ----------
const ARM = new Set(['arm', 'elbow', 'forearm', 'hand']);
const LEG = new Set(['groin', 'femoral', 'thigh', 'knee', 'calf', 'leg', 'ankle', 'foot']);
const limbOf = (r) => (ARM.has(r) ? 'arm' : LEG.has(r) ? 'leg' : null);
const ACTIVE = new Set(['stop', 'slow', 'excessive']);

/** Plaies qui saignent activement au départ (celles sur lesquelles un geste d'hémostase compte) */
function hemorrhagic(v) {
  const s = new Set();
  for (const a of HEMOSTASE) {
    const e = v.actions?.[a];
    if (e && ACTIVE.has(e.type)) for (const m of rightTargets(v, a, e.count ?? 1)) s.add(m.i);
  }
  return s;
}

/**
 * État d'une plaie tel que l'équipe le voit :
 *  'bleed' hémorragie active · 'slow' saigne moins · 'stop' ne saigne plus (geste ou garrot déjà en place)
 *  'dry' pas d'hémorragie · null : blessure qui ne saigne pas par nature (blast, brûlure…)
 */
export function woundBleed(v, i, log = v.careLog) {
  const W = woundsOf(v), m = W[i];
  if (!m || m.kind === 'tq') return null;
  const tq = W.find((t) => t.kind === 'tq' && t.side === m.side && limbOf(t.region) && limbOf(t.region) === limbOf(m.region));
  let s = null;                                    // état à l'arrivée de l'équipe
  if (BLEEDING.includes(m.kind)) s = hemorrhagic(v).has(i) ? 'bleed' : tq && !tq.bad ? 'stop' : 'dry';
  // victime stabilisée (par un geste sur une autre plaie) : plus d'hémorragie active
  const calme = () => { if (s === 'bleed') s = tq ? 'stop' : 'dry'; };
  // geste après geste : un geste améliore ou ne change rien, il ne fait jamais repartir le saignement
  for (const c of log) {
    const e = HEMOSTASE.has(c.action) && c.w != null ? STATE_OF[c.kind] : null;
    if (e === 'stop' && (c.w === i || (c.action === 'tourniquet' && below(W[c.w], m)))) s = 'stop';
    else if (e === 'slow' && c.w === i && s === 'bleed') s = 'slow';
    if (c.fige) calme();
  }
  if (log === v.careLog && v.evo?.frozen) calme();
  return s;
}
export const WOUND_BLEED_TEXT = { ...BLEED_TEXT, bleed: 'hémorragie active', dry: 'pas d\'hémorragie externe' };
/** garrot posé avant l'arrivée de l'équipe sur ce membre ? */
export const priorTq = (v, i) => { const W = woundsOf(v), m = W[i]; return !!m && W.some((t) => t.kind === 'tq' && t.side === m.side && limbOf(t.region) === limbOf(m.region) && limbOf(m.region)); };

/** Pourquoi ne pas ajouter de garrot sur cette plaie (null : possible). Le 2e n'est admis que si le 1er ne suffit pas. */
export function garrotRefuse(v, i) {
  const n = v.careLog.filter((c) => c.action === 'tourniquet' && c.w === i).length;
  if (n >= 2) return 'Deux garrots déjà posés sur cette plaie : inutile d\'en ajouter.';
  const W = woundsOf(v);
  const autre = W.some((t) => t.kind === 'tq' && !t.bad && t.side === W[i]?.side && limbOf(t.region) && limbOf(t.region) === limbOf(W[i].region))
    || v.careLog.some((c) => c.action === 'tourniquet' && c.w != null && c.w !== i && STATE_OF[c.kind] === 'stop' && below(W[c.w], W[i]));
  if (!n && !autre) return null;
  const s = woundBleed(v, i);
  if (s === 'bleed' || s === 'slow') return null;
  return s === 'stop' ? 'Garrot déjà en place et efficace : la plaie ne saigne plus.' : 'Garrot déjà posé sur cette plaie, qui ne saignait pas.';
}
