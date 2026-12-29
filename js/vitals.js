// ============================================================
//  Prise des constantes : pouls, fréquence respiratoire, SpO2, tension
// ============================================================
//  Une mesure prend du temps de jeu (réglages : CONFIG.vitals). Le résultat
//  est la valeur ACTUELLE de la victime (fiche + évolutions déjà survenues),
//  inscrite sur sa fiche avec l'heure et l'auteur (vous, VSAV, SMUR 2…).
//  Le joueur doit rester auprès de la victime : s'il s'éloigne, la mesure
//  en cours est perdue. En mode réel, c'est le seul moyen d'avoir des chiffres.

import { CONFIG } from './config.js';
import { parseVitals } from './realmode.js';
import { logEvent } from './state.js';
import { gcsDetail } from './doctrine.js';

export const MEASURES = {
  fc: { label: 'Pouls', short: 'Pouls', icon: '♥' },
  fr: { label: 'Fréquence respiratoire', short: 'FR', icon: '≈' },
  spo2: { label: 'Saturation (SpO2)', short: 'SpO2', icon: '◔' },
  pa: { label: 'Tension artérielle', short: 'TA', icon: '◎' },
  gcs: { label: 'Score de Glasgow', short: 'GCS', icon: '☉' },
};
export const durationMs = (k) => (CONFIG.vitals?.sec?.[k] ?? { fc: 15, fr: 20, spo2: 20, pa: 40, gcs: 10 }[k]) * 1000;

/** Valeurs actuelles : fiche imprimée, puis chaque évolution survenue */
export function currentVitals(v) {
  const c = v.clinical ?? v.entry?.clinical ?? {};
  const out = {};
  const merge = (txt) => {
    const p = parseVitals(txt);
    if (p.gcs !== undefined && p.E === undefined) out.E = out.V = out.M = undefined;      // nouveau total : l'ancien détail ne vaut plus
    for (const [k, x] of Object.entries(p)) if (k !== 'extras' && x !== undefined) out[k] = x;
  };
  merge(c.vent); merge(c.circ); merge(c.neuro);
  for (const st of (v.evo?.stages ?? []).slice(0, v.evo?.stage ?? 0)) merge(st.params);
  if (v.status === 'DEAD') Object.assign(out, { fc: 0, fr: 0, spo2: 0, paNone: true, pas: undefined, thready: false, gcs: 3, E: 1, V: 1, M: 1 });
  return out;
}

// Fiche ou évolution : le détail E, V, M si elle le donne, sinon celui de la doctrine pour ce total
export function detailGCS(x) {
  const g = Math.min(15, Math.max(3, x.gcs ?? 15));
  const [E, V, M] = x.E ? [x.E, x.V, x.M] : gcsDetail(g);
  return { gcs: g, E, V, M };
}

/** Texte du relevé */
export function readingText(k, x) {
  switch (k) {
    case 'fc':
      if (!x.fc) return 'Pouls : absent';
      return `Pouls ${x.fc}/min${x.thready ? ', filant' : ''}${x.fcIrreg ? ', irrégulier' : ''}`;
    case 'fr':
      if (x.fr === 0) return 'FR : apnée';
      if (x.fr == null) return 'FR : difficile à compter';
      return `FR ${x.fr}/min${x.gasps ? ' (gasps)' : x.agonal ? ' (agonique)' : x.frIrreg ? ', irrégulière' : ''}`;
    case 'spo2':
      return x.spo2 ? `SpO2 ${x.spo2} %` : 'SpO2 : pas de signal';
    case 'pa':
      return x.pas && !x.paNone ? `TA ${x.pas}/${x.pad} mmHg` : 'TA : imprenable';
    case 'gcs': {
      const d = detailGCS(x);
      return `GCS ${d.gcs} (E${d.E} V${d.V} M${d.M})`;
    }
    default:
      return '';
  }
}

/**
 * Lance une mesure. who = { by: 'SMUR 2' | null (vous), pid } ;
 * parallel : plusieurs mesures en même temps (équipe de plusieurs personnes).
 */
export function startMeasure(state, v, k, who = {}, parallel = false) {
  if (!MEASURES[k]) return { ok: false, message: 'Mesure inconnue.' };
  v.measuring ??= [];
  const by = who.by ?? null, pid = who.pid ?? null;
  const mine = v.measuring.filter((m) => m.by === by && m.pid === pid);
  if (mine.some((m) => m.k === k)) return { ok: false, message: `${MEASURES[k].short} : mesure déjà en cours.` };
  const t = state.clock.elapsedMs;
  const start = parallel ? t : Math.max(t, ...mine.map((m) => m.end));
  const m = { k, by, pid, start, end: start + durationMs(k) };
  v.measuring.push(m);
  logEvent(state, 'measure-start', { id: v.id, k, by });
  const wait = Math.round((m.end - t) / 1000);
  return { ok: true, message: `${MEASURES[k].label} : mesure en cours (${wait} s)…`, end: m.end };
}

/** MPAP : relevé immédiat de l'état affiché (le temps ne passe pas) */
export function readNow(state, v, k) {
  const x = currentVitals(v);
  const r = { k, t: state.clock.elapsedMs, by: null, text: readingText(k, x), ...(k === 'gcs' ? detailGCS(x) : {}) };
  v.vitals = [...(v.vitals ?? []).filter((o) => o.k !== k), r];
  logEvent(state, 'measure', { id: v.id, k, by: null, text: r.text });
  return { ok: true, message: '' };
}

/**
 * Termine les mesures arrivées à échéance. stillThere(m, v) → false = l'auteur
 * s'est éloigné : la mesure est perdue. Retourne les relevés terminés.
 */
export function updateMeasures(state, stillThere = () => true) {
  const t = state.clock.elapsedMs;
  const done = [];
  for (const v of state.victims) {
    if (!v.measuring?.length) continue;
    const keep = [];
    for (const m of v.measuring) {
      if (!stillThere(m, v)) { logEvent(state, 'measure-lost', { id: v.id, k: m.k, by: m.by }); continue; }
      if (t < m.end) { keep.push(m); continue; }
      const r = { k: m.k, t: m.end, by: m.by, pid: m.pid, text: readingText(m.k, currentVitals(v)) };
      if (m.k === 'gcs') Object.assign(r, detailGCS(currentVitals(v)));
      (v.vitals ??= []).push(r);
      logEvent(state, 'measure', { id: v.id, k: m.k, by: m.by, text: r.text });
      done.push({ v, r });
    }
    v.measuring = keep;
  }
  return done;
}
