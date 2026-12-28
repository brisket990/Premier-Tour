// ============================================================
//  Doctrine de tri : les règles, à un seul endroit
// ============================================================
//  data/doctrine.json contient UNE règle par situation clinique (« garrot efficace
//  sans choc », « fracture ouverte »…) : tri attendu, tris acceptés, explication, source.
//  Chaque fiche porte (chiffré) l'identifiant de sa règle : truth.regle.
//  Quand une recommandation change, on modifie la règle : toutes les fiches de cette
//  situation suivent, sur toutes les cartes (attendu, bilan, équipes autonomes).
//
//  Ordre : fiche d'origine < règle de doctrine < correction de la fiche (éditeur).
//  Comme les corrections : un brouillon local s'il existe, sinon la version publiée.

const URL_DOC = 'data/doctrine.json';
const DRAFT = 'smur.doctrine';
const clone = (o) => JSON.parse(JSON.stringify(o));
const CATS = ['BLACK', 'RED', 'YELLOW', 'GREEN'];
const NOTHING = { sources: [], regles: [], historique: [] };

let D = NOTHING;
let byId = new Map();

/** Doctrine utilisée par le jeu à partir de maintenant */
export function setDoctrine(d) {
  D = valid(d) ? d : NOTHING;
  byId = new Map(D.regles.map((r) => [r.id, r]));
}
export const doctrine = () => D;
export const rule = (id) => byId.get(id) ?? null;

export function valid(d) {
  return Array.isArray(d?.regles) && d.regles.every((r) => r.id && CATS.includes(r.tri) && Array.isArray(r.accepte) && r.accepte.every((c) => CATS.includes(c)));
}

export async function loadPublishedDoctrine() {
  try {
    const r = await fetch(URL_DOC, { cache: 'no-cache' });
    const d = r.ok ? await r.json() : null;
    return valid(d) ? d : null;
  } catch { return null; }
}
export function loadDoctrineDraft() {
  try { const d = JSON.parse(localStorage.getItem(DRAFT)); return valid(d) ? d : null; } catch { return null; }
}
export function saveDoctrineDraft(d) { try { localStorage.setItem(DRAFT, JSON.stringify(d)); return true; } catch { return false; } }
export function dropDoctrineDraft() { try { localStorage.removeItem(DRAFT); } catch { /* */ } }

/** Charge la doctrine active : brouillon de ce navigateur, sinon version publiée */
export async function loadDoctrine() {
  const pub = await loadPublishedDoctrine();
  let draft = loadDoctrineDraft();
  // brouillon publié depuis, et désormais en ligne : il a fait son temps
  if (draft?.envoi && pub?.version >= draft.envoi) { dropDoctrineDraft(); draft = null; }
  setDoctrine(draft ?? pub);
  return D;
}

/** Libellé court de la source principale : « SFAR · SFMC · SFMU, 2023 » */
export function sourceLabel(r) {
  const s = (r?.sources ?? []).map((id) => D.sources.find((x) => x.id === id)).filter(Boolean);
  return s.map((x) => (x.url ? `${x.organisme}, ${String(x.date).slice(0, 4)}` : x.titre)).join(' ; ');
}

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

/** Applique les règles aux fiches. Sans règle (ou règle inconnue), la fiche garde son propre tri. */
export function applyDoctrine(victims, profiles) {
  const P = { ...profiles };
  const out = victims.map((e) => {
    const r = rule(e.truth?.regle);
    if (!r) return e;
    const accept = r.accepte.filter((c) => c !== r.tri);
    const changed = r.tri !== e.truth.triage || !sameSet(accept, e.truth.accept ?? []);
    const n = { ...e };
    // l'explication écrite pour la fiche ne vaut que pour le tri d'origine ; sinon, celle de la règle
    if (changed) n.truth = { ...e.truth, triage: r.tri, accept, why: r.pourquoi };
    if (r.gestes) n.actions = { ...clone(r.gestes), ...e.actions };
    // les étapes « stable » suivent le tri de la fiche ; les aggravations, elles, ne bougent pas
    const p = P[e.profile];
    if (p?.stages.some((s) => s.status === 'STABLE' && s.triage !== r.tri)) {
      const name = `${e.profile}@${r.tri}`;
      P[name] ??= { ...p, stages: p.stages.map((s) => (s.status === 'STABLE' ? { ...s, triage: r.tri } : s)) };
      n.profile = name;
    }
    return n;
  });
  return { victims: out, profiles: P };
}
