// ============================================================
//  Grille du score de Glasgow
// ============================================================
//  Le GCS se prend comme une constante : un clic sur « GCS » lance l'examen et affiche la grille
//  classique. Les lignes se cochent toutes seules, d'après la fiche de la victime et son évolution,
//  puis le total s'inscrit sur la FMA. Le joueur ne choisit pas le score.

import { currentVitals, detailGCS } from './vitals.js';
import { formatTime } from './hud.js';

export const GRILLE = [
  ['E', 'Ouverture des yeux', [[4, 'Spontanée'], [3, 'À la demande'], [2, 'À la douleur'], [1, 'Aucune']]],
  ['V', 'Réponse verbale', [[5, 'Orientée'], [4, 'Confuse'], [3, 'Inappropriée'], [2, 'Incompréhensible'], [1, 'Aucune']]],
  ['M', 'Réponse motrice', [[6, 'Obéit à la demande'], [5, 'Localise la douleur'], [4, 'Évitement (retrait)'], [3, 'Flexion stéréotypée (décortication)'], [2, 'Extension stéréotypée (décérébration)'], [1, 'Aucune']]],
];
const VERBAL_ENFANT = [[5, 'Babille, interagit'], [4, 'Pleurs consolables, irritable'], [3, 'Pleurs inconsolables'], [2, 'Gémit'], [1, 'Aucune']];

export function createGCS(el, { state, isMine, onReprise }) {
  let cur = null, key = '', ouvertA = 0;
  el.addEventListener('click', (e) => {
    if (e.target.closest('.gcs-x')) close();
    else if (e.target.closest('.gcs-re')) onReprise();
  });

  function open(v) { cur = v; key = ''; ouvertA = performance.now(); el.hidden = false; placer(); refresh(v); }
  // posée sur la FMA, sans déborder sur la carte
  function placer() {
    const f = document.getElementById('fma'), i = el.offsetParent;
    if (!i || !f.offsetWidth) return;
    const r = f.getBoundingClientRect(), o = i.getBoundingClientRect();
    el.style.setProperty('--gcs-x', `${Math.round(r.left - o.left + 4)}px`);
    el.style.setProperty('--gcs-l', `${Math.round(Math.min(640, r.width - 26))}px`);
  }
  function close() { cur = null; key = ''; el.hidden = true; }

  function refresh(v) {
    if (!cur) return;
    if (v !== cur) return close();
    let m = (v.measuring ?? []).find((x) => x.k === 'gcs' && isMine(x));
    const fait = (v.vitals ?? []).filter((r) => r.k === 'gcs').at(-1);
    if (!m && !fait) {
      if (performance.now() - ouvertA > 3000) return close();      // examen interrompu
      m = { start: Infinity, end: Infinity };                      // en équipe : la mesure revient du poste maître
    }
    const val = m ? detailGCS(currentVitals(v)) : fait;
    // pendant l'examen : les yeux, puis la voix, puis la motricité et le total à la fin
    const p = m?.start === Infinity ? 0 : m ? (state.clock.elapsedMs - m.start) / (m.end - m.start) : 1;
    const vu = { E: p >= 0.3, V: p >= 0.65, M: p >= 1 };
    const libre = !['pma', 'walking', 'transport'].includes(v.evac?.state);
    const k = [v.id, val.E, val.V, val.M, vu.E, vu.V, vu.M, m ? 1 : fait.t, libre].join('|');
    if (k === key) return;
    key = k;
    const age = Number((v.clinical ?? v.entry?.clinical ?? {}).age);
    const note = (l) => (vu[l] ? val[l] : '…');
    el.innerHTML = `<div class="gcs-tete"><b>Score de Glasgow (GCS)</b><button type="button" class="gcs-x" title="Fermer (Échap)">✕</button></div>
      <div class="gcs-cols">${GRILLE.map(([l, titre, lignes]) => `<table><thead><tr><th colspan="3">${titre} <b>${l}</b></th></tr></thead><tbody>${
        (l === 'V' && age < 5 ? VERBAL_ENFANT : lignes).map(([n, txt]) => `<tr class="${vu[l] && val[l] === n ? 'on' : ''}"><td>${n}</td><td>${txt}</td><td><i class="fma-box${vu[l] && val[l] === n ? ' on' : ''}"></i></td></tr>`).join('')
      }</tbody></table>`).join('')}</div>
      <div class="gcs-total"><span>E ${note('E')} + V ${note('V')} + M ${note('M')} =</span><strong>${vu.M ? val.gcs : '…'}<small>/15</small></strong></div>
      <div class="gcs-pied">${m ? 'Examen en cours…' : state.mpap ? '' : `Relevé à ${formatTime(fait.t)}${fait.by ? ` (${fait.by})` : ''}${libre ? ' <button type="button" class="gcs-re">↻ Réévaluer</button>' : ''}`}</div>`;
  }
  return { open, close, refresh, isOpen: () => cur != null };
}
