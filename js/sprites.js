// ============================================================
//  Personnages dessinés (planches générées) — démo
// ============================================================
//  Chaque victime est dessinée avec les poses d'une planche (images/persos/pN/),
//  choisies selon ce qu'on voit d'elle (posture : allongée, inconsciente, assise,
//  PLS, sous couverture, sur brancard…). Les blessures, le garrot, le cercle de tri
//  sont ajoutés par le jeu, aux endroits marqués sur la silhouette de la fiche.
//  Échelle : 4 px d'image = 1 px du plan (un adulte allongé ≈ 75 px ≈ 1,70 m).
//  Démo : activé par ?sprites=1 (mémorisé), sinon la vue « personnages » reste dessinée par le code.

import { TRIAGE, STATUS } from './config.js';
import { woundsOf } from './wounds.js';
import { posture, setView } from './figures.js';
import { sansMembres } from './amputation.js';

// complet : toutes les planches (positions, couverture, O2, brancards, housse). Les jeux incomplets ne servent qu'aux passants de l'intro.
const SETS = [{ id: 'p1', sex: 'F', complet: true }, { id: 'p2', sex: 'M', complet: true }, { id: 'p3', sex: 'F', complet: true }, { id: 'p4', sex: 'M', complet: true }, { id: 'p5', sex: 'F', complet: true }, { id: 'p6', sex: 'M', complet: true }, { id: 'p7', sex: 'F', complet: true },
  { id: 'p8', sex: 'M', complet: true }, { id: 'p9', sex: 'F', complet: true }, { id: 'p10', sex: 'M', complet: true }, { id: 'p11', sex: 'F', complet: true }, { id: 'p12', sex: 'M', complet: true }, { id: 'p13', sex: 'F', complet: true }, { id: 'p14', sex: 'M', complet: true }, { id: 'p15', sex: 'F', complet: true }, { id: 'p16', sex: 'M', complet: true }, { id: 'p17', sex: 'F', complet: true }, { id: 'p18', sex: 'M', complet: true },
  // enfants (planche réduite, taille d'enfant à la découpe) et personnes âgées
  { id: 'p19', sex: 'M', complet: true, age: 'enfant' }, { id: 'p20', sex: 'F', complet: true, age: 'enfant' },
  { id: 'p21', sex: 'M', complet: true, age: 'enfant' }, { id: 'p22', sex: 'F', complet: true, age: 'enfant' },
  { id: 'p23', sex: 'M', complet: true, age: 'senior' }, { id: 'p24', sex: 'F', complet: true, age: 'senior' },
  { id: 'p25', sex: 'M', complet: true, age: 'senior' }, { id: 'p26', sex: 'F', complet: true, age: 'senior' }];
/** Tranche d'âge d'une victime : enfant < 13 ans, senior ≥ 60 ans */
const ageGroup = (age) => (age == null ? 'adulte' : age < 13 ? 'enfant' : age >= 60 ? 'senior' : 'adulte');
const sets = [];                         // { id, pxw, img: {pose: HTMLImageElement}, size: {pose:{w,h}} }
let ready = false;

export function spritesWanted() {
  try {
    const q = new URLSearchParams(location.search).get('sprites');
    if (q != null) localStorage.setItem('smur.sprites', q === '0' ? '0' : '1');
    return localStorage.getItem('smur.sprites') === '1';
  } catch { return false; }
}
export const spritesOn = () => ready && document.body.classList.contains('figures');

let loading = null;
/** Charge les planches (démo ?sprites=1, ou force : choix « personnages dessinés » de la vue 3D) */
export function loadSprites(force = false) {
  if (!force && !spritesWanted()) return Promise.resolve();
  return (loading ??= loadAll());
}
async function loadAll() {
  // planches chargées en parallèle, rangées dans l'ordre de SETS (chaque victime garde son personnage)
  const got = await Promise.all(SETS.map(async ({ id, sex, complet, age = 'adulte', scale = 1 }) => {
    try {
      const man = await fetch(`images/persos/${id}/sprites.json`).then((r) => r.json());
      const img = {};
      if (man.atlas) {   // une seule image par personnage, découpée en poses
        const at = new Image(); at.src = `images/persos/${id}/${man.atlasFile || 'atlas.webp'}`;
        await at.decode();
        for (const [p, [x, y, w, h]] of Object.entries(man.atlas)) {
          const c = document.createElement('canvas'); c.width = w; c.height = h;
          c.getContext('2d').drawImage(at, x, y, w, h, 0, 0, w, h); c.complete = true; img[p] = c;
        }
      } else {
        await Promise.all(Object.keys(man.poses).map((p) => new Promise((res) => {
          const im = new Image(); im.onload = res; im.onerror = res; im.src = `images/persos/${id}/${p}.png`; img[p] = im;
        })));
      }
      return { id, sex, complet, age, pxw: man.pxPerWorld / scale, img, size: man.poses };
    } catch { return null; /* planche absente */ }
  }));
  sets.push(...got.filter(Boolean));
  ready = sets.length > 0;
  if (ready && new URLSearchParams(location.search).get('sprites') === '1') setView('figures');   // lien de démo : directement en personnages
}

const CARRY_LIFT = 24;        // px du plan : hauteur des mains des porteurs au-dessus du sol
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

// ----- repères des plaies sur chaque pose (fractions de l'image) : [près, loin] pour les côtés -----
// Allongé sur le dos, vu de côté, tête à gauche : le côté droit du patient est vers nous (« près »).
const DOS = {
  head: [0.08, 0.35], forehead: [0.07, 0.25], face: [0.1, 0.32], ear: [0.09, 0.45], neck: [0.19, 0.48],
  shoulder: [[0.22, 0.72], [0.22, 0.3]], chest: [0.31, 0.46], heart: [0.31, 0.42], ribs: [0.37, 0.52], abdomen: [0.44, 0.5],
  flank: [[0.44, 0.72], [0.44, 0.3]], body: [0.38, 0.5], pelvis: [0.51, 0.52], groin: [[0.56, 0.62], [0.56, 0.42]], femoral: [[0.58, 0.62], [0.58, 0.42]],
  arm: [[0.32, 0.8], [0.33, 0.16]], elbow: [[0.41, 0.82], [0.43, 0.16]], forearm: [[0.47, 0.8], [0.48, 0.16]], hand: [[0.54, 0.84], [0.55, 0.16]],
  thigh: [[0.65, 0.66], [0.65, 0.42]], knee: [[0.75, 0.67], [0.75, 0.42]], calf: [[0.82, 0.68], [0.82, 0.42]], leg: [[0.82, 0.68], [0.82, 0.42]],
  ankle: [[0.87, 0.7], [0.87, 0.4]], foot: [[0.93, 0.62], [0.92, 0.22]],
};
const PLS = {
  head: [0.1, 0.38], forehead: [0.08, 0.3], face: [0.12, 0.42], ear: [0.12, 0.3], neck: [0.19, 0.33],
  shoulder: [0.22, 0.22], chest: [0.3, 0.3], heart: [0.3, 0.3], ribs: [0.36, 0.25], abdomen: [0.42, 0.27], flank: [0.42, 0.2], body: [0.36, 0.28],
  pelvis: [0.5, 0.3], groin: [0.55, 0.35], femoral: [0.56, 0.35],
  arm: [[0.17, 0.62], [0.3, 0.15]], elbow: [[0.12, 0.68], [0.35, 0.15]], forearm: [[0.08, 0.72], [0.4, 0.18]], hand: [[0.05, 0.75], [0.4, 0.18]],
  thigh: [[0.62, 0.55], [0.62, 0.3]], knee: [[0.7, 0.68], [0.75, 0.35]], calf: [[0.75, 0.8], [0.85, 0.38]], leg: [[0.75, 0.8], [0.85, 0.38]],
  ankle: [[0.78, 0.88], [0.88, 0.42]], foot: [[0.8, 0.92], [0.93, 0.45]],
};
// Assis de face : le côté droit du patient est à gauche de l'image (« près » = droite du patient)
const ASSIS = {
  head: [0.5, 0.16], forehead: [0.5, 0.1], face: [0.5, 0.22], ear: [[0.3, 0.2], [0.7, 0.2]], neck: [0.5, 0.32],
  shoulder: [[0.25, 0.37], [0.75, 0.37]], chest: [0.5, 0.42], heart: [0.58, 0.42], ribs: [[0.25, 0.48], [0.75, 0.48]], abdomen: [0.5, 0.56],
  flank: [[0.2, 0.55], [0.8, 0.55]], body: [0.5, 0.45], pelvis: [0.5, 0.75], groin: [[0.4, 0.74], [0.6, 0.74]], femoral: [[0.4, 0.72], [0.6, 0.72]],
  arm: [[0.18, 0.46], [0.82, 0.46]], elbow: [[0.2, 0.56], [0.8, 0.56]], forearm: [[0.32, 0.6], [0.68, 0.6]], hand: [[0.42, 0.63], [0.58, 0.63]],
  thigh: [[0.38, 0.5], [0.62, 0.5]], knee: [[0.38, 0.47], [0.62, 0.47]], calf: [[0.38, 0.72], [0.62, 0.72]], leg: [[0.38, 0.72], [0.62, 0.72]],
  ankle: [[0.4, 0.86], [0.6, 0.86]], foot: [[0.4, 0.93], [0.6, 0.93]],
};
// positions d'attente dessinées (planches « positions ») : demi-assis, jambes surélevées, jambes fléchies
const DEMI = {
  head: [0.27, 0.12], forehead: [0.27, 0.08], face: [0.3, 0.16], ear: [0.26, 0.15], neck: [0.3, 0.3],
  shoulder: [[0.25, 0.4], [0.33, 0.36]], chest: [0.33, 0.46], heart: [0.34, 0.45], ribs: [0.36, 0.55], abdomen: [0.4, 0.62], flank: [[0.37, 0.7], [0.42, 0.58]],
  body: [0.36, 0.55], pelvis: [0.47, 0.78], groin: [[0.52, 0.82], [0.52, 0.74]], femoral: [[0.53, 0.82], [0.53, 0.74]],
  arm: [[0.33, 0.62], [0.36, 0.5]], elbow: [[0.38, 0.75], [0.4, 0.62]], forearm: [[0.43, 0.85], [0.45, 0.7]], hand: [[0.48, 0.92], [0.5, 0.76]],
  thigh: [[0.6, 0.86], [0.6, 0.76]], knee: [[0.7, 0.85], [0.7, 0.74]], calf: [[0.8, 0.86], [0.8, 0.76]], leg: [[0.8, 0.86], [0.8, 0.76]],
  ankle: [[0.88, 0.86], [0.88, 0.74]], foot: [[0.95, 0.8], [0.94, 0.66]],
};
const JAMBES = {
  head: [0.06, 0.74], forehead: [0.05, 0.68], face: [0.08, 0.72], ear: [0.08, 0.8], neck: [0.15, 0.8],
  shoulder: [[0.19, 0.88], [0.19, 0.72]], chest: [0.26, 0.8], heart: [0.26, 0.78], ribs: [0.31, 0.82], abdomen: [0.37, 0.82], flank: [[0.37, 0.9], [0.37, 0.72]],
  body: [0.3, 0.8], pelvis: [0.45, 0.8], groin: [[0.49, 0.8], [0.49, 0.7]], femoral: [[0.5, 0.78], [0.5, 0.68]],
  arm: [[0.28, 0.92], [0.28, 0.7]], elbow: [[0.35, 0.93], [0.35, 0.7]], forearm: [[0.41, 0.93], [0.41, 0.72]], hand: [[0.47, 0.95], [0.47, 0.72]],
  thigh: [[0.56, 0.66], [0.56, 0.56]], knee: [[0.66, 0.5], [0.66, 0.4]], calf: [[0.76, 0.4], [0.76, 0.3]], leg: [[0.76, 0.4], [0.76, 0.3]],
  ankle: [[0.85, 0.3], [0.85, 0.2]], foot: [[0.93, 0.18], [0.92, 0.06]],
};
const FLECHI = {
  head: [0.07, 0.66], forehead: [0.06, 0.6], face: [0.09, 0.64], ear: [0.09, 0.74], neck: [0.16, 0.74],
  shoulder: [[0.2, 0.84], [0.2, 0.66]], chest: [0.27, 0.74], heart: [0.27, 0.72], ribs: [0.32, 0.76], abdomen: [0.38, 0.76], flank: [[0.38, 0.86], [0.38, 0.66]],
  body: [0.3, 0.74], pelvis: [0.46, 0.74], groin: [[0.5, 0.72], [0.5, 0.64]], femoral: [[0.51, 0.7], [0.51, 0.62]],
  arm: [[0.29, 0.88], [0.29, 0.64]], elbow: [[0.36, 0.9], [0.36, 0.64]], forearm: [[0.42, 0.9], [0.42, 0.66]], hand: [[0.48, 0.92], [0.48, 0.66]],
  thigh: [[0.58, 0.52], [0.58, 0.42]], knee: [[0.67, 0.2], [0.69, 0.12]], calf: [[0.75, 0.5], [0.78, 0.4]], leg: [[0.75, 0.5], [0.78, 0.4]],
  ankle: [[0.83, 0.78], [0.86, 0.7]], foot: [[0.9, 0.88], [0.92, 0.8]],
};
const HEAD_ONLY = new Set(['head', 'forehead', 'face', 'ear', 'neck']);
const COUV = { head: [0.07, 0.4], forehead: [0.06, 0.3], face: [0.08, 0.4], ear: [0.09, 0.5], neck: [0.17, 0.55] };
const PROXIMAL = { thigh: 1, knee: 1, calf: 1, leg: 1, ankle: 1, foot: 1, arm: 1, elbow: 1, forearm: 1, hand: 1 };
const BLEED = new Set(['amput', 'ball', 'tear', 'cut', 'shards', 'exit', 'graze']);

function spot(map, m, nearIsRight) {
  const e = map[m.region] ?? (map === COUV ? null : map.body);
  if (!e) return null;
  if (typeof e[0] === 'number') return e;
  const near = m.side ? ((m.side === 'R') === nearIsRight) : true;
  return near ? e[0] : e[1];
}

// ----- pose à afficher -----
// position d'attente posée -> planche « positions » ; couverture / O2 -> variante dessinée de la même position
const POSKEY = { pls: 'pls', posSit: 'demi', posLegs: 'jambes', posFlexed: 'flechi', posFlat: 'plat' };
const POSMAP = { pls: PLS, demi: DEMI, jambes: JAMBES, flechi: FLECHI, plat: DOS };
// planche réduite (enfants) : pose manquante -> pose voisine dessinée
const ALIAS = { inconscient: 'dos', appel: 'dos', assis2: 'assis', inconscient_couv: 'couverture', lit: 'brancard', housse_brancard: 'brancard' };
function poseOf(v, t, set) {
  let r = poseOf0(v, t, set);
  if (r.base && !set.size[r.base]) r = { ...r, base: undefined, alignRight: false, pos: false };
  if (set.size[r.p] || !ALIAS[r.p] || !set.size[ALIAS[r.p]]) return r;
  return { ...r, p: ALIAS[r.p], base: undefined, alignRight: false };
}
function poseOf0(v, t, set) {
  const k = posture(v);
  const couv = !!v.care?.blanket, o2 = !!v.care?.oxygen && v.status !== STATUS.DEAD;
  const suf = (couv ? '_couv' : '') + (o2 ? '_o2' : '');
  const dead = v.status === STATUS.DEAD && v.seenAt != null;
  let pk = POSKEY[v.position];
  if (v.evac?.state === 'loading' || v.evac?.state === 'transport') {
    if (dead && set.size.housse_brancard) return { p: 'housse_brancard', map: null, center: true };
    const bk = pk ?? (k === 'pls' ? 'pls' : 'plat');
    if (set.size[`br_${bk}${suf}`]) return { p: `br_${bk}${suf}`, base: `br_${bk}`, map: null, pos: true, center: true };
    return { p: 'brancard', map: DOS };
  }
  if (v.evac?.state === 'walking') {                 // rejoint le PRV / PMA à pied : se lève et marche
    const ph = (hash(v.id) % 1000) / 1000;
    return { p: ['profil', 'profil1', 'profil', 'profil2'][Math.floor(t * 6 + ph * 4) % 4], map: null, walk: true };
  }
  if (dead && set.size.housse) return { p: 'housse', map: null, center: true, covered: true };
  // inconscient sans position posée : couverture OU oxygène dessinés
  if (!pk && k === 'still' && suf === '_couv' && set.size.inconscient_couv) return { p: 'inconscient_couv', map: COUV };
  if (!pk && k === 'still' && suf === '_o2' && set.size.inconscient_o2) return { p: 'inconscient_o2', base: 'inconscient', map: DOS, alignRight: true };
  // position d'attente (ou, sans position, la variante la plus proche si couverture / O2) quand la planche l'a
  if (!pk && suf) pk = k === 'pls' ? 'pls' : k === 'sit' ? 'demi' : 'plat';
  if (pk && set.size[`pos_${pk}${suf}`]) {
    const map = couv ? Object.fromEntries(Object.entries(POSMAP[pk]).filter(([r]) => HEAD_ONLY.has(r))) : POSMAP[pk];
    return { p: `pos_${pk}${suf}`, base: `pos_${pk}`, map, pos: true };
  }
  // planche sans les positions : poses de base (+ couverture provisoire dessinée par le jeu)
  if (couv && k !== 'pls' && k !== 'sit') return { p: 'couverture', map: COUV };
  if (couv) return k === 'pls' ? { p: 'pls', map: PLS, blanket: 'pls', o2 } : { p: 'assis', map: ASSIS, blanket: 'sit', o2 };
  const ph = (hash(v.id) % 1000) / 1000;
  if (k === 'still') return { p: 'inconscient', map: DOS, o2 };
  if (k === 'pls') return { p: 'pls', map: PLS, o2 };
  if (k === 'sit') return { p: (t * 1.6 + ph * 3) % 2 < 1 ? 'assis' : 'assis2', map: ASSIS, o2 };
  // allongé conscient : appelle de temps en temps (sauf si une position d'attente a été posée)
  const calls = !v.position && v.status !== STATUS.DEAD && ((t / 1.7 + ph * 5) % 4) < 1;
  return { p: calls ? 'appel' : 'dos', map: DOS, o2 };
}

/** Rectangle occupé (repère monde) — pour viser la victime au doigt */
function box(v, set) {
  const s = set.size.dos, q = set.pxw;
  const lw = s.w / q, lh = s.h / q;
  return { x0: v.x - lw / 2, y0: v.y - lh / 2 - 22, x1: v.x + lw / 2, y1: v.y + lh / 2 + 8 };
}
function setOf(v) {
  const sex = /femme|fille/i.test(v.clinical?.sex ?? '') ? 'F' : 'M';
  const full = sets.filter((x) => x.complet);
  const all = full.length ? full : sets;
  // même tranche d'âge si on en a, sinon adultes (le jeu reste jouable sans les planches enfants / seniors)
  const grp = ageGroup(v.clinical?.age);
  const byAge = all.filter((x) => (x.age ?? 'adulte') === grp);
  const base = byAge.length ? byAge : all.filter((x) => (x.age ?? 'adulte') === 'adulte');
  const same = base.filter((x) => x.sex === sex);
  const pool = same.length ? same : base;
  return pool[hash(v.id) % pool.length];
}
export function spriteHit(v, wx, wy) {
  const b = box(v, setOf(v));
  return wx >= b.x0 - 4 && wx <= b.x1 + 4 && wy >= b.y0 - 4 && wy <= b.y1 + 4;
}

export function drawSpriteVictim(ctx, v, hovered, t) {
  const set = setOf(v);
  const pose = poseOf(v, t, set);
  const { p, map } = pose;
  let im = set.img[p];
  const sz = set.size[p], q = set.pxw;
  if (!im?.complete || !sz) return;
  let flip = hash(v.id + 'f') % 2 === 1;
  if (pose.walk) {                                  // regarde dans le sens de la marche (planche : de profil vers la droite)
    const px = v._sprX ?? v.x; if (Math.abs(v.x - px) > 0.01) v._sprDir = v.x < px ? -1 : 1;
    v._sprX = v.x; flip = (v._sprDir ?? 1) < 0;
  }
  const dos = set.size.dos;
  const lw = dos.w / q, lh = dos.h / q;
  const w = sz.w / q, h = sz.h / q;
  const sc = hovered ? 1.08 : 1;
  // pied de la silhouette posé au même endroit quelle que soit la pose
  // porté par l'équipe de brancardage : le brancard monte à hauteur des mains des porteurs
  const lift = v.evac?.state === 'transport' && /^(br|housse_br)/.test(pose.p ?? '') ? CARRY_LIFT : 0;
  const bottom = v.y + lh / 2 - lift;
  ctx.save();
  ctx.translate(v.x, bottom);
  ctx.scale(flip ? -sc : sc, sc);
  const upright = p === 'assis' || p === 'assis2' || pose.walk;
  let x0 = upright ? -w / 2 : -lw / 2, y0 = -h;
  // repères des plaies : sur l'image de la position « sans rien » ; la variante (couverture / O2) est décalée d'autant
  let mx0 = x0, my0 = y0, mw = w, mh = h;
  if (pose.pos) {
    const b = set.size[pose.base] ?? sz, e = set.size[p];
    mw = b.w / q; mh = b.h / q; mx0 = pose.center ? -mw / 2 : -lw / 2; my0 = -mh;
    x0 = mx0 + (e.ox ?? 0); y0 = (e.oy ?? 0) - h;
  } else if (pose.center) { x0 = -w / 2; mx0 = x0; }
  else if (pose.alignRight) {                       // l'image est plus large à gauche (bouteille) : pieds au même endroit
    const b = set.size[pose.base]; mw = b.w / q; mh = b.h / q; mx0 = -lw / 2; my0 = -mh; x0 = mx0 + mw - w;
  }

  // sol : flaque, cercle de tri, état critique
  const marks = [];
  let list = []; try { list = woundsOf(v); } catch { /* */ }
  // membre amputé : effacé au-delà de la plaie, moignon au bout
  let bouts = null;
  if (list.some((m) => m.kind === 'amput')) {
    const amp = list.filter((m) => m.kind === 'amput').map((m) => ({ m, near: m.side ? (m.side === 'R') === !flip : true,
      panse: (v.careLog ?? []).some((c) => c.w === m.i && (c.action === 'compressive' || c.action === 'hemostatic')) }));
    // relevé fait sur la pose « sans rien », ou sur la même pose sous couverture (dessinée autrement)
    const ref = /_couv/.test(p) ? p.replace(/_o2$/, '') : pose.base ?? p, rs = set.size[ref];
    const B = ref !== pose.base && pose.pos && rs ? { x: (mx0 + (rs.ox ?? 0) - x0) * q, y: ((rs.oy ?? 0) - rs.h / q - y0) * q, w: rs.w, h: rs.h }
      : { x: (mx0 - x0) * q, y: (my0 - y0) * q, w: mw * q, h: mh * q };
    const r = sansMembres(im, ref, `${set.id}/${p}`, B, amp);
    im = r.im; bouts = r.bouts;
  }
  if (map) {
    for (const m of list) {
      const bt = bouts?.get(m);
      if (bt) { marks.push({ m, x: x0 + bt[0] / q, y: y0 + bt[1] / q, coupe: true }); continue; }
      const s = spot(map, m, !flip);
      if (!s) continue;
      let [fx, fy] = s;
      if (p === 'appel') fy = 0.44 + fy * 0.56;        // le bras levé agrandit l'image vers le haut
      marks.push({ m, x: mx0 + fx * mw, y: my0 + fy * mh });
    }
  }
  const lying = !upright;
  for (const { m } of marks) {
    if (BLEED.has(m.kind) && (m.big || m.bad || m.kind === 'amput') && p !== 'brancard') {
      const mk = marks.find((x) => x.m === m);
      ctx.fillStyle = 'rgba(105,0,0,.7)';
      ctx.beginPath(); ctx.ellipse(mk.x, 0, lying ? 9 : 7, 3.2, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (v.assignedTriage) {
    ctx.strokeStyle = TRIAGE[v.assignedTriage].color; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.ellipse(lying ? 0 : 0, -1, lying ? lw * 0.56 : w * 0.75, lying ? 7 : 6, 0, 0, Math.PI * 2); ctx.stroke();
  }
  if (v.status === STATUS.CRITICAL) {
    ctx.strokeStyle = `rgba(255,40,30,${0.45 + 0.45 * Math.sin(t * 6)})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, -1, lying ? lw * 0.62 : w * 0.85, lying ? 10 : 8, 0, 0, Math.PI * 2); ctx.stroke();
  }
  // ombre puis personnage
  if (lift) {                                        // brancard en l'air : ombre portée au sol
    ctx.fillStyle = 'rgba(0,0,0,.32)';
    ctx.beginPath(); ctx.ellipse(x0 + w / 2, lift - 1, w * 0.5, 4, 0, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.globalAlpha = 0.35; ctx.filter = 'brightness(0)';
    ctx.drawImage(im, x0 + 1.2, y0 + 1.6, w, h);
    ctx.globalAlpha = 1; ctx.filter = 'none';
  }
  if (v.status === STATUS.DEAD) ctx.filter = 'grayscale(0.7) brightness(0.85)';
  ctx.drawImage(im, x0, y0, w, h);
  ctx.filter = 'none';

  // plaies (taches de sang « pixel », taille fixe à l'écran minimum pour rester visibles de loin)
  const z = Math.max(1, Math.abs(ctx.getTransform().a) / sc);    // zoom courant
  const u = Math.max(1, 1.6 / z) ;
  for (const { m, x, y, coupe } of marks) {
    if (coupe) continue;                              // moignon déjà dessiné
    const bleed = BLEED.has(m.kind);
    const r = (m.big || m.bad ? 2.6 : 1.9) * u;
    let seed = hash(v.id + m.region + (m.side ?? ''));
    const rnd = () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822507) >>> 0) % 1000) / 1000;
    ctx.fillStyle = bleed ? '#9e0b0b' : m.kind === 'burn' ? '#5d2a12' : '#6a1b9a';
    ctx.globalAlpha = bleed ? 0.95 : 0.75;
    for (let i = 0; i < 7; i++) {
      const dx = (rnd() - 0.5) * r * 2.4, dy = (rnd() - 0.5) * r * 1.4, s = r * (0.5 + rnd() * 0.6);
      ctx.fillRect(x + dx - s / 2, y + dy - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  }
  // garrot : sangle noire juste au-dessus (côté tronc) de la plaie de membre
  if (v.garroted) {
    const g = marks.find(({ m }) => PROXIMAL[m.region]) ?? marks[0];
    if (g) {
      const gx = lying ? g.x - 3.2 : g.x, gy = lying ? g.y : g.y - 3.2;
      ctx.fillStyle = '#111';
      if (lying) ctx.fillRect(gx - 0.9, gy - 3.2, 1.8, 6.4); else ctx.fillRect(gx - 3.2, gy - 0.9, 6.4, 1.8);
      ctx.fillStyle = '#e8c020'; ctx.fillRect(gx - 1.1, gy - 4.2, 2.2, 1.4);
    }
  }
  // couverture de survie sur une PLS / une victime assise (provisoire, en attendant les poses dessinées)
  if (pose.blanket) {
    ctx.fillStyle = 'rgba(232,186,40,.93)'; ctx.strokeStyle = 'rgba(120,90,10,.9)'; ctx.lineWidth = 0.6;
    ctx.beginPath();
    if (pose.blanket === 'pls') ctx.roundRect(x0 + w * 0.2, y0 + h * 0.08, w * 0.72, h * 0.62, 4);
    else ctx.roundRect(x0 + w * 0.06, y0 + h * 0.3, w * 0.88, h * 0.5, 4);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,170,.7)';
    for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(x0 + w * (0.2 + i * 0.17), y0 + h * 0.12); ctx.lineTo(x0 + w * (0.17 + i * 0.17), y0 + h * 0.66); ctx.stroke(); }
  }
  // oxygène : bouteille posée à côté de la tête + masque (provisoire, en attendant les objets dessinés)
  if (pose.o2) {
    const f = (map === COUV ? COUV : map)?.face ?? [0.1, 0.32];
    let fx = f[0], fy = f[1]; if (p === 'appel') fy = 0.44 + fy * 0.56;
    const mx = x0 + fx * w, my = y0 + fy * h;
    ctx.fillStyle = 'rgba(120,210,140,.75)'; ctx.strokeStyle = 'rgba(30,90,50,.9)'; ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.ellipse(mx + 1.2, my + 0.6, 2.2, 1.7, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    const bx = lying ? x0 - 6 : x0 - 4, by = -9;
    ctx.fillStyle = '#f2f2f2'; ctx.strokeStyle = '#555'; ctx.lineWidth = 0.6;
    ctx.beginPath(); ctx.roundRect(bx, by, 3.4, 9, 1.2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3a8f4e'; ctx.fillRect(bx + 0.6, by - 1.6, 2.2, 1.8);
    ctx.strokeStyle = 'rgba(160,220,170,.9)'; ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.moveTo(bx + 1.7, by - 1.5); ctx.quadraticCurveTo(bx + 2, my - 4, mx, my + 1.5); ctx.stroke();
  }
  // décès constaté : bâche mortuaire (provisoire, en attendant la pose dessinée)
  if (v.status === STATUS.DEAD && v.seenAt != null && lying && !pose.covered && p !== 'housse_brancard') {
    ctx.fillStyle = '#4a5146'; ctx.strokeStyle = '#2b2f29'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.roundRect(x0 - 3, y0 - 1, lw + 6, h + 2, 4); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.12)';
    for (let i = 1; i < 6; i++) { ctx.beginPath(); ctx.moveTo(x0 + lw * i / 6, y0); ctx.lineTo(x0 + lw * i / 6 + 2, y0 + h); ctx.stroke(); }
  }
  ctx.restore();

  // pastille de tri + survol (non retournés)
  if (v.assignedTriage) {
    ctx.fillStyle = TRIAGE[v.assignedTriage].color;
    ctx.beginPath(); ctx.arc(v.x - lw * 0.5, bottom - (lying ? lh + 4 : h + 2), 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#000'; ctx.lineWidth = 0.8; ctx.stroke();
  }
  if (hovered) {
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.ellipse(v.x, bottom - 1, (lying ? lw : w) * 0.62, lying ? 11 : 9, 0, 0, Math.PI * 2); ctx.stroke();
  }
}

/** Impliqué qui marche vers l'appel (repère écran) */
export function drawSpriteWalker(ctx, w, size, alpha, sx, sy) {
  const set = sets[(w.seed * 1000 | 0) % sets.length];
  const moving = w.phase !== 'wait';
  const f = moving ? (Math.floor(w.age * 6 + w.seed * 10) % 4) : 0;
  const p = ['debout', 'marche1', 'debout', 'marche2'][f];
  const im = set.img[p], sz = set.size[p];
  if (!im?.complete) return;
  const h = size, ww = sz.w / sz.h * h;
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(sx, sy + h * 0.48, ww * 0.4, h * 0.05, 0, 0, Math.PI * 2); ctx.fill();
  ctx.drawImage(im, sx - ww / 2, sy - h * 0.5, ww, h);
  ctx.restore();
}
