// ============================================================
//  Vue 3D : apparence des victimes
// ============================================================
//  « 3d »     : modèles 3D (Blender / MPFB)
//  « cartes » : les cartes du jeu 2D, posées à plat sur le sol
//  « pixel »  : les personnages dessinés (images/persos/), debout face à la caméra
//  En MPAP : cartes par défaut, avec son propre choix mémorisé.
//  Choix mémorisé dans ce navigateur ; menu Options, bouton du HUD ou touche V en jeu.

let KEY = 'smur.victimes3d', defaut = '3d';
/** Passe au choix du mode MPAP (cartes par défaut) ou du jeu (modèles 3D par défaut) */
export function victimesMPAP(on) {
  KEY = on ? 'smur.victimes3d.mpap' : 'smur.victimes3d';
  defaut = on ? 'cartes' : '3d';
  dispatchEvent(new CustomEvent('victimes3d', { detail: getVictimStyle() }));
}
export const STYLES = ['3d', 'cartes', 'pixel'];
export const STYLE_LABEL = { '3d': '🧊 Modèles 3D', cartes: '🃏 Cartes', pixel: '👾 Personnages dessinés' };

export function getVictimStyle() {
  try { const s = localStorage.getItem(KEY); if (STYLES.includes(s)) return s; } catch { /* navigation privée */ }
  return defaut;
}
export function setVictimStyle(s) {
  if (!STYLES.includes(s)) return;
  try { localStorage.setItem(KEY, s); } catch { /* */ }
  dispatchEvent(new CustomEvent('victimes3d', { detail: s }));
}
/** Texte du bouton de bascule : l'aspect vers lequel il mène */
export const STYLE_BUTTON = { '3d': '🧊 Afficher en modèles 3D', cartes: '🃏 Afficher en cartes', pixel: '👾 Afficher en personnages dessinés' };
export const nextVictimStyle = (s = getVictimStyle()) => STYLES[(STYLES.indexOf(s) + 1) % STYLES.length];
