// ============================================================
//  Compteur de parties
// ============================================================
//  - sur l'appareil : nombre de parties lancées ici (localStorage, rien ne sort) ;
//  - au total : un compteur public anonyme (service gratuit Abacus, sans compte) :
//    on n'envoie qu'un « +1 » au lancement d'une partie, aucun nom ni donnée.
//  Si le service ne répond pas, le total n'est simplement pas affiché.

const API = 'https://abacus.jasoncameron.dev';
const NS = 'lheure-dor-premier-tour';
const KEY = 'parties';
const LOCAL = 'smur.games.count';

const fmt = (n) => Number(n).toLocaleString('fr-FR');
function localCount() { try { return +(localStorage.getItem(LOCAL) ?? 0) || 0; } catch { return 0; } }

async function call(path) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const r = await fetch(`${API}/${path}/${NS}/${KEY}`, { signal: ctrl.signal, cache: 'no-store' });
    if (!r.ok) return null;
    const j = await r.json();
    return Number.isFinite(+j.value) ? +j.value : null;
  } catch { return null; } finally { clearTimeout(t); }
}

/** Une partie démarre : +1 ici et au total */
export function countGame() {
  try { localStorage.setItem(LOCAL, String(localCount() + 1)); } catch { /* navigation privée */ }
  call('hit');
}

/** Ligne du menu : « 1 284 parties jouées · 12 sur cet appareil » */
export async function showCounter(el) {
  if (!el) return;
  const mine = localCount();
  const minePart = mine ? `${fmt(mine)} sur cet appareil` : '';
  el.textContent = minePart;
  const total = await call('get');
  const totalPart = total != null && total > 0 ? `${fmt(total)} partie${total > 1 ? 's' : ''} jouée${total > 1 ? 's' : ''}` : '';
  el.textContent = [totalPart, minePart].filter(Boolean).join(' · ');
  el.hidden = !el.textContent;
}
