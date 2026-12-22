// ============================================================
//  Intervenants dessinés en personnages (vue « personnages »)
// ============================================================
//  Une planche par intervenant (images/equipes/<id>/atlas.webp) :
//  face / dos / gauche / droite (+ 2 pas de marche chacun), à genoux
//  (droite, gauche, face), radio, fiche, bras tendu, porteurs de
//  brancard (avant, arrière) et accroupi au sac.
//  Échelle : 4 px d'image = 1 px du plan, comme les victimes.
//  Dessin en repère écran (calque au-dessus de la pénombre) pour que les
//  équipes restent visibles partout sur le plan.

import { spritesOn } from './sprites.js';

const IDS = ['medecin', 'infirmier', 'ambulancier', 'pompier', 'secouriste_cr', 'secouriste_pc'];
const eq = {};
const PXW = 4;
export const LIE = 38;          // demi-longueur d'une victime allongée (px du plan)
export const STRETCHER = 42;    // demi-longueur d'un brancard

export async function loadEquipes() {
  await Promise.all(IDS.map(async (id) => {
    try {
      const man = await fetch(`images/equipes/${id}/sprites.json`).then((r) => r.json());
      const at = new Image(); at.src = `images/equipes/${id}/${man.atlasFile}`;
      await at.decode();
      const img = {};
      for (const [p, [x, y, w, h]] of Object.entries(man.atlas)) {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(at, x, y, w, h, 0, 0, w, h); img[p] = c;
      }
      eq[id] = img;
    } catch { /* planche absente : pastille d'origine */ }
  }));
}

// Vue 3D : les intervenants sont des modèles 3D (js/vue3d/scene3d.js). Les
// fonctions de dessin ci-dessous ne dessinent plus : elles notent chaque
// personnage (rôle, pose, position, hauteur du sol), que la scène 3D relève
// à chaque image. Étiquettes et anneaux restent dessinés par-dessus.
let rec = null;
export function record3D(on) { rec = on ? [] : null; }
/** Personnages notés depuis le dernier relevé (vue 3D), ou null en 2D */
export function take3D() {
  const l = rec;
  if (rec) rec = [];
  return l;
}

/** Les personnages remplacent les pastilles : vue personnages + planches chargées (toujours en 3D) */
export const equipesOn = (id = 'medecin') => !!rec || (spritesOn() && !!eq[id]);
export const has = (id) => !!eq[id];

/** Organisation → planche */
export function orgSprite(org = '') {
  if (/croix/i.test(org)) return 'secouriste_cr';
  if (/civil|protec|secour/i.test(org)) return 'secouriste_pc';
  return 'pompier';
}

// hauteur du sol (m) sous les personnages dessinés (vue 3D : balcon, scène, escaliers)
let H = 0;
/** Dessine `fn` avec des personnages posés à la hauteur h (m) */
export function atHeight(h, fn) {
  const o = H;
  H = h ?? 0;
  try { fn(); } finally { H = o; }
}

/** Dessine un intervenant, pieds en (wx, wy) du plan. */
export function drawPerson(ctx, camera, id, pose, wx, wy, { flip = false, alpha = 1, lift = 0 } = {}) {
  if (rec) { rec.push({ id, pose, x: wx, y: wy, z: H, flip }); return; }
  const im = eq[id]?.[pose] ?? eq[id]?.face;
  if (!im) return;
  const z = camera.zoom;
  const w = (im.width / PXW) * z, h = (im.height / PXW) * z;
  const [sx, sy] = camera.worldToScreen(wx, wy, H);
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(sx, sy - lift * z);
  if (flip) ctx.scale(-1, 1);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(im, -w / 2, -h, w, h);
  ctx.restore();
}

// ---------- marche : sens et pas ----------
const FR = ['1', '', '2', ''];
/** Mémorise le déplacement d'un objet (x, y) et renvoie la pose de marche ou d'attente. */
export function walkPose(o, key = '_eq') {
  const m = (o[key] ??= { x: o.x, y: o.y, dir: 'face', moving: 0, ph: Math.random() * 4 });
  const dx = o.x - m.x, dy = o.y - m.y;
  const now = performance.now();
  if (Math.hypot(dx, dy) > 0.05) {
    m.dir = Math.abs(dx) > Math.abs(dy) * 0.8 ? (dx > 0 ? 'droite' : 'gauche') : (dy < 0 ? 'dos' : 'face');
    m.moving = now;
  }
  m.x = o.x; m.y = o.y;
  if (now - m.moving < 250) return m.dir + FR[Math.floor(now / 160 + m.ph) % 4];
  return m.dir;
}

/** Pose à genoux tournée vers la victime */
export const kneelToward = (fromX, toX) => (toX >= fromX ? 'genou_d' : 'genou_g');

/** Trio SMUR autour d'un point (déplacement ou attente) ; examen : à genoux autour de la victime */
export function drawSmurTrio(ctx, camera, o, { victim = null, busy = false, t = performance.now() } = {}) {
  const ids = ['medecin', 'infirmier', 'ambulancier'];
  if (victim) {
    const lw = LIE;
    const y = victim.y + 6;
    drawPerson(ctx, camera, 'infirmier', 'genou_d', victim.x - lw - 8, y);
    drawPerson(ctx, camera, 'medecin', 'genou_g', victim.x + lw + 8, y);
    drawPerson(ctx, camera, 'ambulancier', (Math.floor(t / 4000) % 2) ? 'radio' : 'sac', victim.x - lw - 32, y - 18, { flip: false });
    return;
  }
  const pose = walkPose(o);
  const side = pose.startsWith('droite') || pose.startsWith('gauche');
  // en file indienne de profil, en rang de face / de dos
  const off = side ? [[0, 0], [-24, -3], [-48, 0]] : [[0, 0], [-22, -10], [22, -10]];
  const sgn = pose.startsWith('gauche') ? -1 : 1;
  const order = busy ? [] : ids.map((id, i) => ({ id, x: o.x + off[i][0] * sgn, y: o.y + off[i][1] }));
  order.sort((a, b) => a.y - b.y);                       // les plus hauts derrière
  for (const p of order) {
    const pp = p.id === 'medecin' ? pose : pose.replace(/[12]$/, (d) => (d === '1' ? '2' : '1'));   // pas décalés
    drawPerson(ctx, camera, p.id, pp, p.x, p.y);
  }
}

/** Petite étiquette (nom d'équipe) au-dessus des personnages */
export function tag(ctx, camera, text, wx, wy, color) {
  const [x, y] = camera.worldToScreen(wx, wy, H);
  ctx.save();
  ctx.font = '800 10px system-ui, sans-serif';
  const w = ctx.measureText(text).width + 10;
  ctx.fillStyle = color; ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - 8, w, 15, 4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

/** Anneau de progression au-dessus d'une victime (examen, bilan) */
export function ring(ctx, camera, v, k, color) {
  const [x, y] = camera.worldToScreen(v.x, v.y - 34, H);
  ctx.save();
  ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = color; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, k))); ctx.stroke();
  ctx.restore();
}

/** Équipe de brancardage : deux porteurs ; brancard chargé entre eux pendant le transport */
export function drawBearers(ctx, camera, id, tm, { v = null, phase = 'walk', towardX = null } = {}) {
  if (phase === 'carry' && v) {
    const right = (towardX ?? v.x + 1) >= v.x;
    const y = v.y + 14;
    // porteur de tête devant (sens de la marche), porteur de pied derrière
    drawPerson(ctx, camera, id, 'porte_ar', v.x + (right ? -STRETCHER - 6 : STRETCHER + 6), y, { flip: !right });
    drawPerson(ctx, camera, id, 'porte_av', v.x + (right ? STRETCHER + 6 : -STRETCHER - 6), y, { flip: !right });
    return;
  }
  if (phase === 'load' && v) {                        // conditionnement : à genoux de part et d'autre
    drawPerson(ctx, camera, id, 'genou_d', v.x - LIE - 8, v.y + 6);
    drawPerson(ctx, camera, id, 'genou_g', v.x + LIE + 8, v.y + 6);
    return;
  }
  const p = walkPose(tm);
  const side = /^(droite|gauche)/.test(p), s = p.startsWith('gauche') ? -1 : 1;
  drawPerson(ctx, camera, id, p.replace(/[12]$/, (d) => (d === '1' ? '2' : '1')), tm.x - (side ? 24 * s : 18), tm.y - (side ? 2 : 8));
  drawPerson(ctx, camera, id, p, tm.x + (side ? 0 : 18), tm.y);
}
