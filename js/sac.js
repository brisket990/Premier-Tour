// ============================================================
//  Le sac et les positions, posés sur la carte (ordinateur)
// ============================================================
//  Quand la FMA est affichée à côté de la carte, il n'y a plus de colonne de droite : les boutons
//  de gestes passent dans un sac qui s'ouvre sur la moitié droite de la carte, les positions d'attente dans un
//  tiroir voisin, et les messages à la place du logo. Sur téléphone et en MPAP, tout reste dans le
//  panneau habituel. Les boutons sont les mêmes : ils sont seulement déplacés.

const svg = (d) => `<svg viewBox="0 0 32 32" aria-hidden="true">${d}</svg>`;

// Matériel dessiné au format 64 × 36
const mat = (d) => `<svg viewBox="0 0 64 36" aria-hidden="true"><g stroke="#1b2a3a" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">${d}</g></svg>`;
export const DESSIN = {
  // sangle noire en boucle, tourniquet rouge et étiquette de l'heure
  tourniquet: mat('<ellipse cx="29" cy="21" rx="25" ry="12.5" fill="#2b2f38"/><ellipse cx="29" cy="19.5" rx="17.5" ry="7" fill="#fdf3f3"/><path d="M50 14l12-4v8l-9 4z" fill="#2b2f38"/><path d="M6 25c6 6 40 6.5 46 0" fill="none" stroke="#6d7584" stroke-dasharray="2.5 2.5"/><rect x="17" y="21" width="24" height="11" rx="2.5" fill="#4a5160"/><rect x="21" y="23.5" width="16" height="6" rx="1" fill="#fff"/><path d="M27 23.5v6M32 23.5v6" stroke-width=".7"/><g transform="rotate(-17 30 17)"><rect x="10" y="14" width="40" height="5.5" rx="2.75" fill="#e02b2b"/><path d="M14 15.7h32" stroke="#ff9a94" stroke-width="1.2"/></g>'),
  // bande élastique en rouleau, compresse blanche au milieu de la bande
  compressive: mat('<path d="M14 24h47v8H14z" fill="#e3c797"/><path d="M50 24v8M54 24v8M58 24v8" stroke="#b9955c" stroke-width=".9"/><rect x="29" y="18" width="19" height="13" rx="2" fill="#fff"/><path d="M38.5 21v7M35 24.5h7" stroke="#d32029" stroke-width="2.6"/><circle cx="16" cy="18" r="14" fill="#efd8ae"/><path d="M16 18a3 3 0 1 1 3 3 6 6 0 1 1 3-7 9.5 9.5 0 1 1-5-5.5" fill="none" stroke="#b08a50" stroke-width="1.5"/>'),
  // sachet ouvert, gaze pliée en accordéon et goutte barrée
  hemostatic: mat('<path d="M6 12h31v21H6z" fill="#3f9a56"/><path d="M6 12l3-2.5 3 2.5 3-2.5 3 2.5 3-2.5 3.5 2.5 3-2.5 3 2.5 3-2.5 3.5 2.5" fill="#8fd0a0"/><path d="M37 17c5-5 7 5 11.5 0s7 5 12 0v11c-5 5-7.5-5-12 0s-6.5-5-11.5 0z" fill="#fff"/><path d="M42.7 15.5v11M48.5 17v11M54.5 18.5v11" stroke="#b9c4cf" stroke-width="1"/><circle cx="21.5" cy="22.5" r="8.5" fill="#fff"/><path d="M21.5 16c2.8 3.7 4.2 5.7 4.2 7.9a4.2 4.2 0 0 1-8.4 0c0-2.2 1.4-4.2 4.2-7.9z" fill="#d32029"/><path d="M15.8 28.2l11.4-11.4" stroke="#1b2a3a" stroke-width="2"/>'),
  // film transparent collé sur trois côtés, l'air sort par le quatrième
  chestSeal: mat('<path d="M13 3h38v25H13z" fill="#d9effb"/><path d="M13 28V3h38v25h-6.5V9.5h-25V28z" fill="#2f86d1"/><circle cx="32" cy="17" r="4" fill="#d32029"/><path d="M25 24v8M32 25v8.5M39 24v8M22.8 30l2.2 2.5 2.2-2.5M29.8 31.5l2.2 2.5 2.2-2.5M36.8 30l2.2 2.5 2.2-2.5" fill="none" stroke="#1565c0" stroke-width="1.8"/>'),
  // stylo : bouton orange, corps, longue aiguille
  needle: mat('<path d="M45 18h17" stroke="#76838f" stroke-width="2.4"/><path d="M58 18h4.5" stroke="#1b2a3a" stroke-width="1.2"/><path d="M38 12.5l8 3.5v4l-8 3.5z" fill="#f28a1c"/><rect x="11" y="10.5" width="27" height="15" rx="3" fill="#fff"/><rect x="16" y="13.5" width="15" height="9" rx="1.5" fill="#bfe0f3"/><path d="M34.5 10.5v15" stroke-width="1"/><rect x="6.5" y="13.5" width="4.5" height="9" fill="#76838f"/><rect x="2" y="11" width="4.5" height="14" rx="1.8" fill="#f28a1c"/>'),
  // personne allongée sous la feuille dorée, revers argenté
  blanket: mat('<path d="M2 32h60" stroke="#76838f" stroke-width="1.6"/><circle cx="9.5" cy="23" r="6.5" fill="#f1c9a5"/><path d="M3.300 21c1-6 11-7 12.600-1-4-1.500-8-1.500-12.600 1z" fill="#5a3b26"/><path d="M17 31c-1-9 1-16 8-18 9-2 14 3 21 2 5-1 7-5 10-5 4 0 5 8 6 21z" fill="#f6c43c"/><path d="M17 31c-1-9 1-16 8-18l5-.3c-5 4-6 10-5 18.300z" fill="#dfe5ea"/><path d="M35 14l-3 7 4 4-2 6M43 15.500l-2 6 4 4-1 5.500M52 12.500l-3 8 4 4-1 6.500" fill="none" stroke="#b67f0c" stroke-width="1.100"/><path d="M39 17l2.500 5M47.500 17l2 5M56 13l2 7" fill="none" stroke="#fff3c4" stroke-width="1.500"/>'),
  // bouteille blanche couchée, détendeur, tuyau et masque
  oxygen: mat('<path d="M9 11C9 1 34 2 47 7" fill="none" stroke="#3aa36a" stroke-width="2.4"/><rect x="12" y="13" width="33" height="17" rx="7" fill="#fff"/><path d="M22 13v17M38 13v17" stroke="#b9c4cf" stroke-width="1"/><path d="M12.5 18H9v-5H6M9 18v7h3.5" fill="none" stroke="#76838f" stroke-width="3"/><rect x="3" y="8.5" width="8" height="5.5" rx="1.5" fill="#4a5160"/><text x="30" y="25.4" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10.5" font-weight="800" fill="#1565c0" stroke="none">O₂</text><path d="M47 6c6-4 13 0 14 7 1 8-2 15-7 17-5-1-8.5-6-9-12-.3-5 0-9 2-12z" fill="#a9e3c3"/><path d="M50 14c2-2 5-2 7 0M50.5 20c2 1.5 4 1.5 6 0" fill="none" stroke="#2c7d50"/>'),
};
const SAC = svg('<path d="M11 9V6.500A2.500 2.500 0 0 1 13.500 4h5A2.500 2.500 0 0 1 21 6.500V9" fill="none" stroke="#7f1016" stroke-width="2.200"/><rect x="3" y="8.500" width="26" height="19.500" rx="4" fill="#d32029"/><path d="M3 14.500h26" stroke="#8e1219" stroke-width="1.400"/><rect x="3" y="21.500" width="26" height="2.600" fill="#e9edf1"/><circle cx="16" cy="17.500" r="5" fill="#fff"/><path d="M16 14.600v5.800M13.100 17.500h5.800" stroke="#d32029" stroke-width="2"/>');
const SECOURISTE = svg('<path d="M3 30c0-7.500 5-11 13-11s13 3.500 13 11z" fill="#1d3f72"/><path d="M7.500 20.800 11 30h3l-3.200-10.600zM24.500 20.800 21 30h-3l3.200-10.600z" fill="#ffb300"/><circle cx="16" cy="13" r="6.200" fill="#f1c9a5"/><path d="M7.500 12.500C7.500 6 11 2.500 16 2.500s8.500 3.500 8.500 10c-5-1.800-12-1.800-17 0z" fill="#d32029"/><path d="M6.300 13.300c6-2.600 13.400-2.600 19.400 0" fill="none" stroke="#8e1219" stroke-width="1.800" stroke-linecap="round"/><path d="M16 4.600v5M13.500 7.100h5" stroke="#fff" stroke-width="1.800"/>');

export function createSac({ modal, fma, careBox, posBox, toast }) {
  const $ = (id) => document.getElementById(id);
  const outils = $('outils');
  const bSac = outils.querySelector('[data-tiroir="sac"]'), bPos = outils.querySelector('[data-tiroir="pos"]');
  const T = { sac: $('tiroir-sac'), pos: $('tiroir-pos') };
  // place d'origine de chaque élément déplacé
  const evac = $('evac-carte');
  const chez = [[careBox, T.sac], [posBox, T.pos], [toast, outils.parentNode], [$('evac-bloc'), evac]].map(([e, ici]) => ({ e, ici, parent: e.parentNode, suite: e.nextSibling }));
  let surCarte = false, minuteur = null;
  bSac.innerHTML = `${SAC}<span>Sac</span>`;
  $('secouriste').innerHTML = `${SECOURISTE}<span></span><em></em>`;      // état mis à jour par js/modal.js

  function fermer() { for (const k in T) T[k].hidden = true; for (const b of [bSac, bPos]) b.setAttribute('aria-expanded', 'false'); }
  function ouvrir(k) {
    const etait = !T[k].hidden;
    fermer();
    if (!etait) { T[k].hidden = false; (k === 'sac' ? bSac : bPos).setAttribute('aria-expanded', 'true'); }
  }
  outils.addEventListener('click', (e) => { const b = e.target.closest('[data-tiroir]'); if (b) ouvrir(b.dataset.tiroir); });
  // un clic ailleurs referme (sauf sur la silhouette : on y choisit la plaie)
  modal.addEventListener('pointerdown', (e) => { if (!e.target.closest('.outils, .tiroir, #wound-spots, #wound-menu')) fermer(); });

  // messages : effacés au bout de quelques secondes (sauf la question « sur quelle plaie ? »)
  new MutationObserver(() => {
    clearTimeout(minuteur);
    toast.classList.remove('passe');
    if (surCarte && toast.textContent && !/Échap/.test(toast.textContent)) minuteur = setTimeout(() => toast.classList.add('passe'), 6000);
  }).observe(toast, { childList: true, characterData: true, subtree: true });

  /** À chaque rafraîchissement : range les boutons au bon endroit et met à jour l'icône de position */
  function refresh(v, picto) {
    const veut = !fma.hidden && !document.body.classList.contains('mobile') && innerWidth > 760;
    if (veut !== surCarte) {
      surCarte = veut;
      for (const c of chez) { if (veut) c.ici.append(c.e); else c.parent.insertBefore(c.e, c.suite); }
      modal.classList.toggle('sac-carte', veut);
      outils.hidden = evac.hidden = !veut;
      fermer();
    }
    if (!veut) return;
    const p = v.position && picto[v.position] ? v.position : 'posFlat';
    if (bPos.dataset.p !== p + !!v.position) {
      bPos.dataset.p = p + !!v.position;
      bPos.innerHTML = `<svg viewBox="0 0 44 21" aria-hidden="true">${picto[p]}</svg><span>Position</span>`;
      bPos.classList.toggle('fait', !!v.position);
    }
  }
  return { refresh, fermer, ouvert: () => !T.sac.hidden || !T.pos.hidden };
}
