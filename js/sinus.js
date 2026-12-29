// ============================================================
//  Identification SINUS : bracelet + fiche médicale de l'avant (FMA)
// ============================================================
//  Chaque victime évacuée doit porter un bracelet SINUS et sa FMA.
//  Un clic sur la fiche les pose ; le numéro est imprimé sur le bracelet
//  (stable : le même pour tous les postes en multijoueur).
//  Les SMUR de renfort les posent d'eux-mêmes avant d'évacuer.

import { logEvent } from './state.js';

const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

/** Numéro du bracelet, au format des bracelets d'exercice : FR-<département>-NOVI-0000-TR-00-01-72 (inventé, unique par victime) */
export function sinusNumber(v) {
  const [, pre, num] = /^(\D*)(\d+)/.exec(v.id) ?? [null, v.id, 0];
  const n = String((hash('SINUS' + pre) % 9000) + Number(num)).padStart(6, '0');
  return `FR-${pre.startsWith('NI') ? '060' : '750'}-NOVI-0000-TR-${n.slice(0, 2)}-${n.slice(2, 4)}-${n.slice(4)}`;
}

/** Pose du bracelet et de la FMA */
export function poseSinus(state, v, by = null) {
  if (!v) return { ok: false, message: 'Victime introuvable.' };
  if (v.sinus) return { ok: false, message: `Bracelet SINUS déjà posé (n° ${v.sinus.num}).` };
  v.sinus = { num: sinusNumber(v), t: state.clock.elapsedMs, by };
  logEvent(state, 'sinus', { id: v.id, num: v.sinus.num, by });
  return { ok: true, message: `Bracelet SINUS n° ${v.sinus.num} posé, autocollant collé sur la FMA.` };
}

export const SINUS_NEEDED = '⚠ Posez d\'abord le bracelet SINUS et la FMA avant d\'évacuer la victime.';

/** Petite étiquette SINUS dessinée sur le plan (repère monde) */
export function drawSinusTag(ctx, v) {
  const x = v.x + 6, y = v.y + 4, w = 11, h = 6;
  ctx.save();
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1565c0'; ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 1.2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#111';                                   // code-barres
  for (let i = 0; i < 7; i++) ctx.fillRect(x + 1.4 + i * 1.2, y + 1.2, (i % 3 === 0 ? 0.7 : 0.4), h - 2.4);
  ctx.restore();
}
