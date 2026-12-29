// ============================================================
//  Le sac et les positions, posés sur la carte (ordinateur)
// ============================================================
//  Quand la FMA est affichée à côté de la carte, il n'y a plus de colonne de droite : les boutons
//  de gestes passent dans un sac qui s'ouvre au pied de la carte, les positions d'attente dans un
//  tiroir voisin, et les messages à la place du logo. Sur téléphone et en MPAP, tout reste dans le
//  panneau habituel. Les boutons sont les mêmes : ils sont seulement déplacés.

const svg = (d) => `<svg viewBox="0 0 32 32" aria-hidden="true">${d}</svg>`;

export const DESSIN = {
  tourniquet: svg('<rect x="2" y="12" width="28" height="9" rx="2" fill="#23262d"/><rect x="2" y="15.4" width="28" height="2" fill="#5b616d"/><rect x="11" y="9.5" width="11" height="14" rx="2" fill="#3b404a"/><rect x="5" y="14.6" width="23" height="3.6" rx="1.8" fill="#e53935" transform="rotate(-24 16.5 16.4)"/>'),
  compressive: svg('<rect x="13" y="8" width="17" height="16" fill="#efe6d2"/><path d="M17 8v16M21 8v16M25 8v16" stroke="#d5c8a8"/><circle cx="11" cy="16" r="9" fill="#fbf6ea" stroke="#cdbf9d"/><circle cx="11" cy="16" r="5.4" fill="none" stroke="#cdbf9d"/><circle cx="11" cy="16" r="2" fill="#cdbf9d"/>'),
  hemostatic: svg('<rect x="3" y="6" width="26" height="20" rx="2.5" fill="#e9f3ea" stroke="#5c9a63"/><path d="M3 11h26" stroke="#5c9a63"/><path d="M16 12.5c3 3.8 4.4 5.6 4.4 7.6a4.4 4.4 0 0 1-8.8 0c0-2 1.400-3.800 4.400-7.600z" fill="#c62828"/>'),
  chestSeal: svg('<rect x="5" y="5" width="22" height="22" rx="2" fill="#dff1fb" stroke="#7fb4d0"/><path d="M5 27V5h22v22" fill="none" stroke="#1976d2" stroke-width="4"/><path d="M12 20l4 4 4-4" fill="none" stroke="#1976d2" stroke-width="2"/>'),
  needle: svg('<g transform="rotate(-45 16 16)"><rect x="9" y="12" width="13" height="8" rx="1.500" fill="#cfe6f5" stroke="#6f9ab3"/><rect x="3" y="14.500" width="6" height="3" fill="#ef6c00"/><rect x="2" y="11.500" width="2" height="9" rx="1" fill="#ef6c00"/><path d="M22 16h9" stroke="#8a97a3" stroke-width="1.800"/></g>'),
  blanket: svg('<path d="M4 9l12-4 12 4v15l-12 4-12-4z" fill="#e7b43a"/><path d="M4 9l12 4v15L4 24z" fill="#f7d774"/><path d="M16 13l12-4M8 10.400v15M12 11.700v15M20 11.700v15M24 10.400v15" stroke="#b98512" stroke-width=".9" fill="none"/>'),
  oxygen: svg('<rect x="10" y="9" width="12" height="21" rx="4" fill="#f4f6f8" stroke="#8d99a5"/><rect x="10" y="17" width="12" height="6" fill="#1976d2"/><rect x="13" y="4" width="6" height="5" fill="#8d99a5"/><rect x="9" y="3" width="14" height="2.600" rx="1.300" fill="#4a5560"/>'),
};
const SAC = svg('<path d="M11 9V6.500A2.500 2.500 0 0 1 13.500 4h5A2.500 2.500 0 0 1 21 6.500V9" fill="none" stroke="#7f1016" stroke-width="2.200"/><rect x="3" y="8.500" width="26" height="19.500" rx="4" fill="#d32029"/><path d="M3 14.500h26" stroke="#8e1219" stroke-width="1.400"/><rect x="3" y="21.500" width="26" height="2.600" fill="#e9edf1"/><circle cx="16" cy="17.500" r="5" fill="#fff"/><path d="M16 14.600v5.800M13.100 17.500h5.800" stroke="#d32029" stroke-width="2"/>');

export function createSac({ modal, fma, careBox, posBox, toast }) {
  const $ = (id) => document.getElementById(id);
  const outils = $('outils');
  const bSac = outils.querySelector('[data-tiroir="sac"]'), bPos = outils.querySelector('[data-tiroir="pos"]');
  const T = { sac: $('tiroir-sac'), pos: $('tiroir-pos') };
  // place d'origine de chaque élément déplacé
  const chez = [[careBox, T.sac], [posBox, T.pos], [toast, outils.parentNode]].map(([e, ici]) => ({ e, ici, parent: e.parentNode, suite: e.nextSibling }));
  let surCarte = false, minuteur = null;
  bSac.innerHTML = `${SAC}<span>Sac</span>`;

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
      outils.hidden = !veut;
      fermer();
    }
    if (!veut) return;
    const p = v.position && picto[v.position] ? v.position : 'posFlat';
    if (bPos.dataset.p !== p + !!v.position) {
      bPos.dataset.p = p + !!v.position;
      bPos.innerHTML = `<svg viewBox="0 0 44 21" aria-hidden="true">${picto[p]}</svg><span>Position${v.position ? ' ✓' : ''}</span>`;
    }
  }
  return { refresh, fermer, ouvert: () => !T.sac.hidden || !T.pos.hidden };
}
