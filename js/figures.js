// ============================================================
//  Vue « personnages » : chaque victime dessinée en petit personnage
// ============================================================
//  Tout vient des données de la victime, comme sa fiche :
//   - corps : homme / femme / enfant / bébé (âge et sexe de la fiche) ;
//   - blessures : aux endroits marqués sur la silhouette de la fiche
//     (rouge = saigne, violet = contusion / fracture, brun = brûlure ; flaque si grave) ;
//   - posture : ce qu'un sauveteur voit en arrivant (inconscient immobile,
//     allongé si atteinte des membres inférieurs / bassin / abdomen, sinon assis) ;
//   - gestes : garrot, couverture de survie, position d'attente ; drap si décès constaté ;
//   - tri : cercle au sol de la couleur choisie, seulement une fois trié.
//  Rien de ce qui demande un examen (FR, pouls, tri attendu) n'est montré.
//  Bascule cartes / personnages : touche V, bouton du tableau de bord ou menu ⋮ (téléphone).
//  Par défaut : personnages sur téléphone, cartes sur ordinateur.

import { TRIAGE, STATUS } from './config.js';
import { woundsOf } from './wounds.js';

// ---------- bascule ----------
const KEY = 'smur.view';
export const figuresOn = () => document.body.classList.contains('figures');
function defaultView() { return document.body.classList.contains('mobile') ? 'figures' : 'cards'; }
export function setView(view) {
  document.body.classList.toggle('figures', view === 'figures');
  try { localStorage.setItem(KEY, view); } catch { /* navigation privée */ }
  if (alt) return;
  for (const b of document.querySelectorAll('[data-view-toggle]')) {
    b.textContent = view === 'figures' ? b.dataset.labelCards : b.dataset.labelFigures;
  }
}
// vue 3D : la bascule passe d'un aspect des victimes à l'autre (modèles 3D, cartes, personnages)
let alt = null;
export function setViewHandler(fn) { alt = fn; }
export const toggleView = () => (alt ? alt() : setView(figuresOn() ? 'cards' : 'figures'));
export function setupViewToggle() {
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch { /* */ }
  setView(saved === 'figures' || saved === 'cards' ? saved : defaultView());
  addEventListener('keydown', (e) => {
    if ((e.key === 'v' || e.key === 'V') && !e.ctrlKey && !e.metaKey && !e.target?.closest?.('input, textarea, select, [contenteditable]')) toggleView();
  });
  document.addEventListener('click', (e) => { if (e.target.closest?.('[data-view-toggle]')) toggleView(); });
}

// ---------- apparence ----------
const SHIRTS = ['#3949ab', '#00897b', '#6d4c41', '#455a64', '#8e24aa', '#c0ca33', '#d84315', '#1e88e5', '#5d4037', '#37474f', '#ad1457', '#eceff1'];
const PANTS = ['#263238', '#1a237e', '#3e2723', '#424242', '#4e342e', '#1b5e20', '#212121'];
const SKINS = ['#f1c7a5', '#e0ac85', '#c68b62', '#8d5a3b', '#f5d3b8', '#a8714d'];
const HAIRS = ['#2b1d14', '#5a3a22', '#111111', '#a87444', '#d6b26e', '#6b6b6b'];
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const pick = (arr, h, k) => arr[(h >>> k) % arr.length];
function looks(seed, fem) {
  const h = hash(seed);
  return { shirt: pick(SHIRTS, h, 0), pants: pick(PANTS, h, 5), skin: pick(SKINS, h, 9), hair: pick(HAIRS, h, 13), fem, h };
}

// plaies : position sur le corps allongé sur le dos, vu du dessus (gauche du patient = droite de l'écran)
const SPOT = {
  head: [0, -0.41], forehead: [0, -0.44], face: [0, -0.4], ear: [0.08, -0.4], neck: [0, -0.33],
  shoulder: [0.15, -0.28], chest: [0.07, -0.2], ribs: [0.12, -0.14], heart: [0.05, -0.2], abdomen: [0, -0.07], flank: [0.13, -0.07],
  pelvis: [0, 0.03], groin: [0.07, 0.06], femoral: [0.07, 0.07],
  arm: [0.2, -0.2], elbow: [0.215, -0.11], forearm: [0.225, -0.03], hand: [0.235, 0.05],
  thigh: [0.075, 0.15], knee: [0.075, 0.24], calf: [0.075, 0.32], leg: [0.075, 0.32], ankle: [0.075, 0.41], foot: [0.075, 0.46], body: [0, -0.12],
};
const ARMS = new Set(['arm', 'elbow', 'forearm', 'hand']);
const LEGS = new Set(['thigh', 'knee', 'calf', 'leg', 'ankle', 'foot']);
const HEAD = new Set(['head', 'forehead', 'face', 'ear']);
const BLEED = new Set(['amput', 'ball', 'tear', 'cut', 'shards', 'exit', 'graze']);
const LOWER = /cuisse|jambe|genou|pied|mollet|cheville|bassin|fémor|fémur|tibia|abdom|racine/i;

/** Ce qu'on voit de loin : posture */
export function posture(v) {
  if (v.status === STATUS.DEAD) return 'still';
  if (v.position === 'pls') return 'pls';
  if (v.position === 'posSit') return 'sit';
  if (v.position) return 'lying';
  const c = v.clinical ?? {};
  const gcs = +(/GCS\s*(\d+)/i.exec(c.neuro ?? '')?.[1] ?? 15);
  if (gcs <= 8 || /inerte|aréactif|inconscient/i.test(c.pres ?? '')) return 'still';
  if (gcs < 14 || LOWER.test(`${c.lesion ?? ''} ${c.pres ?? ''}`)) return 'lying';
  return 'sit';
}
const sizeOf = (age) => (age && age < 3 ? 0.45 : age && age < 13 ? 0.72 : 1);

// position d'une plaie selon la posture
function spotFor(m, kind) {
  const p = SPOT[m.region] ?? SPOT.body;
  const sx = m.side === 'R' ? -1 : m.side === 'L' ? 1 : (p[0] ? 1 : 0);
  let x = sx * Math.abs(p[0]), y = p[1];
  if (kind === 'sit') {
    if (HEAD.has(m.region) || m.region === 'neck') y = -0.24;
    else if (LEGS.has(m.region)) y = 0.08 + (y - 0.1) * 0.8, x = sx * 0.075;
    else if (ARMS.has(m.region)) y = -0.12 + (y + 0.2) * 0.7, x = sx * 0.19;
    else y = -0.17 + (y + 0.3) * 0.6;
  } else if (kind === 'pls') {
    x = HEAD.has(m.region) ? 0.02 : LEGS.has(m.region) ? 0.08 : 0;
    y = HEAD.has(m.region) ? -0.39 : LEGS.has(m.region) ? 0.2 : Math.max(-0.28, Math.min(0.02, y));
  }
  return [x, y];
}

const rr = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); };
const limb = (ctx, x1, y1, x2, y2, wd, col) => {
  ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
};

function drawBody(ctx, H, kind, c, t, moving, legsUp, flexed) {
  const s = (q) => q * H;
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  ctx.beginPath(); ctx.ellipse(s(0.02), s(0.02), s(0.2), s(kind === 'sit' ? 0.36 : 0.5), 0, 0, Math.PI * 2); ctx.fill();
  if (kind === 'sit') {
    limb(ctx, s(-0.07), s(0.02), s(-0.08), s(0.36), s(0.1), c.pants);
    limb(ctx, s(0.07), s(0.02), s(0.08), s(0.36), s(0.1), c.pants);
    ctx.fillStyle = '#222'; rr(ctx, s(-0.13), s(0.36), s(0.1), s(0.07), s(0.03)); rr(ctx, s(0.03), s(0.36), s(0.1), s(0.07), s(0.03));
    ctx.fillStyle = c.shirt; rr(ctx, s(-0.17), s(-0.2), s(0.34), s(0.26), s(0.09));
    const wv = moving ? Math.sin(t * 2 + c.h) * 0.04 : 0;
    limb(ctx, s(-0.17), s(-0.15), s(-0.2), s(0.06 + wv), s(0.08), c.shirt);
    limb(ctx, s(0.17), s(-0.15), s(0.2), s(0.06 - wv), s(0.08), c.shirt);
    ctx.fillStyle = c.skin; ctx.beginPath(); ctx.arc(0, s(-0.24), s(0.085), 0, 7); ctx.fill();
    ctx.fillStyle = c.hair; ctx.beginPath(); ctx.arc(0, s(-0.27), s(c.fem ? 0.095 : 0.08), Math.PI, 0); ctx.fill();
    return;
  }
  if (kind === 'pls') {
    limb(ctx, 0, s(0.03), s(0.02), s(0.42), s(0.1), c.pants);
    limb(ctx, s(0.02), s(0.03), s(0.17), s(0.18), s(0.1), c.pants);
    limb(ctx, s(0.17), s(0.18), s(0.15), s(0.32), s(0.09), c.pants);
    ctx.fillStyle = c.shirt; rr(ctx, s(-0.1), s(-0.3), s(0.2), s(0.36), s(0.08));
    limb(ctx, s(0.06), s(-0.25), s(0.2), s(-0.36), s(0.075), c.shirt);
    ctx.fillStyle = c.skin; ctx.beginPath(); ctx.arc(s(0.02), s(-0.39), s(0.08), 0, 7); ctx.fill();
    ctx.fillStyle = c.hair; ctx.beginPath(); ctx.arc(s(-0.01), s(-0.4), s(0.07), Math.PI * 0.5, Math.PI * 1.5); ctx.fill();
    return;
  }
  const sp = kind === 'still' ? 0.03 : 0;
  if (legsUp) { ctx.fillStyle = '#6d4c41'; rr(ctx, s(-0.18), s(0.3), s(0.36), s(0.09), s(0.02)); }   // jambes posées sur un sac
  limb(ctx, s(-0.07), s(0.02), s(-0.08 - sp), s(flexed ? 0.34 : 0.44), s(0.11), c.pants);
  limb(ctx, s(0.07), s(0.02), s(0.08 + sp), s(flexed ? 0.34 : 0.44), s(0.11), c.pants);
  const fy = flexed ? 0.33 : 0.43;
  ctx.fillStyle = '#222'; rr(ctx, s(-0.14 - sp), s(fy), s(0.1), s(0.07), s(0.03)); rr(ctx, s(0.04 + sp), s(fy), s(0.1), s(0.07), s(0.03));
  ctx.fillStyle = c.shirt; rr(ctx, s(-0.16), s(-0.32), s(0.32), s(0.38), s(0.09));
  const wv = moving ? Math.sin(t * 2.2 + c.h) * 0.05 : 0;
  const ax = kind === 'still' ? 0.27 : 0.22;
  limb(ctx, s(-0.16), s(-0.27), s(-ax), s(0.04 + wv), s(0.08), c.shirt);
  limb(ctx, s(0.16), s(-0.27), s(ax), s(0.04 - wv), s(0.08), c.shirt);
  ctx.fillStyle = c.skin;
  ctx.beginPath(); ctx.arc(s(-ax), s(0.07 + wv), s(0.04), 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(s(ax), s(0.07 - wv), s(0.04), 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(0, s(-0.41), s(0.085), 0, 7); ctx.fill();
  ctx.fillStyle = c.hair;
  if (c.fem) {
    ctx.beginPath(); ctx.ellipse(0, s(-0.45), s(0.1), s(0.07), 0, Math.PI, 0); ctx.fill();
    ctx.fillRect(s(-0.1), s(-0.45), s(0.035), s(0.12)); ctx.fillRect(s(0.065), s(-0.45), s(0.035), s(0.12));
  } else { ctx.beginPath(); ctx.arc(0, s(-0.43), s(0.08), Math.PI * 1.05, Math.PI * 1.95); ctx.fill(); }
}

/** Une victime en personnage, à la place de sa carte (repère monde, comme drawCard) */
export function drawFigure(ctx, v, hovered, t) {
  const c = v.clinical ?? {};
  const look = looks(v.id, /femme|fille/i.test(c.sex ?? ''));
  const dead = v.status === STATUS.DEAD;
  if (dead) look.skin = '#9e9e9e';
  const H = v.h * 1.05 * sizeOf(+c.age || 0) * (hovered ? 1.12 : 1);
  const kind = posture(v);
  const s = (q) => q * H;
  ctx.save();
  ctx.translate(v.x, v.y);
  ctx.rotate(v.rot * 1.6);

  // cercle de tri au sol : seulement une fois trié
  if (v.assignedTriage) {
    ctx.strokeStyle = TRIAGE[v.assignedTriage].color; ctx.lineWidth = s(0.05);
    ctx.beginPath(); ctx.ellipse(0, 0, s(0.33), s(0.58), 0, 0, 7); ctx.stroke();
  }
  drawBody(ctx, H, kind, look, t, !dead && kind !== 'still', v.position === 'posLegs', v.position === 'posFlexed');

  // plaies
  let marks = [];
  try { marks = woundsOf(v).map((m) => ({ m, p: spotFor(m, kind) })); } catch { /* fiche sans silhouette */ }
  for (const { m, p } of marks) {
    if (BLEED.has(m.kind) && (m.big || m.bad || m.kind === 'amput') && kind !== 'sit') {
      ctx.fillStyle = 'rgba(110,0,0,.75)';
      ctx.beginPath(); ctx.ellipse(s(p[0] * 1.4), s(p[1] + 0.03), s(0.13), s(0.09), 0.6, 0, 7); ctx.fill();
    }
  }
  for (const { m, p } of marks) {
    const bleed = BLEED.has(m.kind);
    ctx.fillStyle = bleed ? '#b71c1c' : m.kind === 'burn' ? '#5d2a12' : '#6a1b9a';
    ctx.globalAlpha = bleed ? 0.95 : 0.7;
    ctx.beginPath(); ctx.arc(s(p[0]), s(p[1]), s(m.big || m.bad ? 0.065 : 0.045), 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
  }
  // garrot : sangle noire au-dessus de la plaie de membre
  if (v.garroted) {
    const w = marks.find(({ m }) => ARMS.has(m.region) || LEGS.has(m.region)) ?? marks[0];
    const [x, y] = w ? w.p : [0.075, 0.12];
    ctx.fillStyle = '#111'; ctx.fillRect(s(x - 0.07), s(y - 0.075), s(0.14), s(0.035));
    ctx.fillStyle = '#d32f2f'; ctx.fillRect(s(x - 0.03), s(y - 0.085), s(0.06), s(0.015));
  }
  // couverture de survie
  if (v.care?.blanket) {
    const y0 = kind === 'sit' ? -0.2 : -0.31, hh = kind === 'sit' ? 0.62 : 0.8;
    ctx.fillStyle = 'rgba(255,196,0,.92)';
    ctx.beginPath(); ctx.roundRect(s(-0.2), s(y0), s(0.4), s(hh), s(0.06)); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = s(0.012);
    for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(s(-0.18), s(y0 + 0.1 + k * 0.16)); ctx.lineTo(s(0.18), s(y0 + 0.14 + k * 0.16)); ctx.stroke(); }
  }
  // décès constaté : drap
  if (dead && v.seenAt != null) {
    ctx.fillStyle = '#eceff1';
    ctx.beginPath(); ctx.roundRect(s(-0.24), s(-0.52), s(0.48), s(1.02), s(0.1)); ctx.fill();
    ctx.strokeStyle = '#90a4ae'; ctx.lineWidth = s(0.015); ctx.stroke();
  }
  // état critique : anneau rouge pulsant (comme sur les cartes)
  if (v.status === STATUS.CRITICAL) {
    ctx.strokeStyle = `rgba(255,40,30,${0.45 + 0.45 * Math.sin(t * 6)})`; ctx.lineWidth = s(0.05);
    ctx.beginPath(); ctx.ellipse(0, 0, s(0.4), s(0.65), 0, 0, 7); ctx.stroke();
  }
  // pastille de tri
  if (v.assignedTriage) {
    ctx.fillStyle = TRIAGE[v.assignedTriage].color; ctx.beginPath(); ctx.arc(s(-0.3), s(-0.5), s(0.09), 0, 7); ctx.fill();
    ctx.strokeStyle = '#000'; ctx.lineWidth = s(0.025); ctx.stroke();
  }
  if (hovered) {
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = s(0.025);
    ctx.beginPath(); ctx.ellipse(0, 0, s(0.36), s(0.6), 0, 0, 7); ctx.stroke();
  }
  ctx.restore();
}

/** Impliqué qui marche (appel « Si vous pouvez marcher ») : personnage debout vu du dessus, repère écran */
export function drawWalker(ctx, w, size, t, alpha, sx, sy) {
  const look = looks(`w${w.seed}`, (w.seed * 1000 | 0) % 2 === 0);
  const s = (q) => q * size;
  const stride = w.phase === 'wait' ? 0 : Math.sin(w.age * 9 + w.seed) * 0.12;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(sx, sy);
  if (w.phase === 'wait') { const r = Math.min(1, w.age / w.wait); ctx.scale(0.7 + 0.3 * r, 0.7 + 0.3 * r); }   // se relève
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  ctx.beginPath(); ctx.ellipse(s(0.03), s(0.04), s(0.22), s(0.16), 0, 0, 7); ctx.fill();
  limb(ctx, s(-0.07), 0, s(-0.07), s(stride), s(0.1), look.pants);     // jambes (on les voit dépasser en marchant)
  limb(ctx, s(0.07), 0, s(0.07), s(-stride), s(0.1), look.pants);
  ctx.fillStyle = look.shirt;
  ctx.beginPath(); ctx.ellipse(0, 0, s(0.2), s(0.1), 0, 0, 7); ctx.fill();                       // épaules
  limb(ctx, s(-0.19), 0, s(-0.21), s(-stride * 0.8), s(0.07), look.shirt);
  limb(ctx, s(0.19), 0, s(0.21), s(stride * 0.8), s(0.07), look.shirt);
  ctx.fillStyle = look.hair; ctx.beginPath(); ctx.arc(0, 0, s(0.085), 0, 7); ctx.fill();          // tête vue du dessus
  ctx.strokeStyle = 'rgba(129,199,132,.95)'; ctx.lineWidth = Math.max(1.5, s(0.02));
  ctx.beginPath(); ctx.arc(0, 0, s(0.27), 0, 7); ctx.stroke();
  ctx.restore();
}
