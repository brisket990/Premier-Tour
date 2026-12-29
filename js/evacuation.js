// ============================================================
//  Évacuation des victimes vers le PMA
// ============================================================
//  - À pied : seulement si la victime peut marcher ; elle rejoint seule le PMA.
//  - Brancardage : une équipe (pompiers, Croix-Rouge, Sécurité civile…) part du
//    PMA, rejoint la victime, la conditionne, la ramène, puis se libère.
//    Les équipes arrivent progressivement (scenario.json → evacuation.teams).
//  - Les demandes de brancardage forment une file d'attente, servie dans
//    l'ordre des demandes : c'est au joueur de choisir qui passe en premier.
//  - Arrivée au PMA = prise en charge médicale : l'aggravation s'arrête.

import { CONFIG } from './config.js';
import { logEvent } from './state.js';
import { expectedTriage } from './evolution.js';
import { equipesOn, drawBearers, orgSprite, atHeight } from './equipes.js';
import { routeTo, straight, pointAt, victimZ } from './nav.js';

const LOWER_BODY = /cuisse|jambe|genou|pied|mollet|cheville|bassin|fémor|fémur|tibia|abdom|racine/i;

/** La victime peut-elle rejoindre le PMA à pied ? { ok, reason } */
export function canWalk(v) {
  if (v.status === 'DEAD') return { ok: false, reason: 'Victime décédée.' };
  if (v.status === 'CRITICAL') return { ok: false, reason: "État critique : elle ne tient pas debout." };
  const exp = expectedTriage(v);
  if (exp === 'RED' || exp === 'BLACK') return { ok: false, reason: 'Détresse vitale : brancardage nécessaire.' };
  if (v.garroted) return { ok: false, reason: 'Victime garrottée : brancardage nécessaire.' };
  const c = v.clinical;
  if (!c) return { ok: false, reason: 'Impossible à évaluer.' };
  const gcs = +(/GCS\s*(\d+)/i.exec(c.neuro ?? '')?.[1] ?? 15);
  if (gcs < 14) return { ok: false, reason: 'Troubles de conscience : ne peut pas marcher seule.' };
  if (LOWER_BODY.test(`${c.lesion} ${c.pres}`)) return { ok: false, reason: 'Lésion du membre inférieur, du bassin ou de l\'abdomen : ne peut pas marcher.' };
  return { ok: true };
}

/** Pouvait-elle marcher d'après la fiche initiale ? (pour le bilan) */
export function walkableAtStart(v) {
  if (!['GREEN', 'YELLOW'].includes(v.truth.triage) || v.profile?.garroted) return false;
  const c = v.clinical;
  if (!c) return false;
  const gcs = +(/GCS\s*(\d+)/i.exec(c.neuro ?? '')?.[1] ?? 15);
  return gcs >= 14 && !LOWER_BODY.test(`${c.lesion} ${c.pres}`);
}

export function createEvacuation(state, scenario, plan, { onSupply } = {}) {
  const E = scenario.evacuation ?? {};
  const pxPerM = plan.w / (scenario.scale?.planWidthMeters ?? 50);
  const pma = { x: (E.pma?.[0] ?? 0.5) * plan.w, y: (E.pma?.[1] ?? 0.95) * plan.h, label: E.pmaLabel ?? 'PMA' };
  // PRV, point de regroupement des victimes qui marchent : sinon, le PMA
  const cri = E.walkTo
    ? { x: E.walkTo[0] * plan.w, y: E.walkTo[1] * plan.h, label: E.walkLabel ?? 'PRV', separate: true }
    : pma;
  const destOf = (v) => (v.evac?.mode === 'walk' ? cri : pma);
  const speed = {
    walk: (E.walkSpeedMps ?? 0.8) * CONFIG.allure * pxPerM,
    stretcher: (E.stretcherSpeedMps ?? 0.9) * CONFIG.allure * pxPerM,
    empty: (E.emptySpeedMps ?? 1.4) * CONFIG.allure * pxPerM,
  };
  const loadMs = (E.loadSec ?? 70) * 1000;
  const unloadMs = (E.unloadSec ?? 30) * 1000;
  // Fatigue : chaque brancardage effectué allonge les suivants (plafonné) ;
  //  une équipe au repos récupère (un brancardage « effacé » toutes les restMinPerTrip minutes).
  const fatigueOf = (tm) => Math.min(E.fatigueMax ?? 0.6, (E.fatiguePerTrip ?? 0.12) * (tm.load ?? tm.trips));
  const restMs = (E.restMinPerTrip ?? 5) * 60000;
  // Répartition : on préfère une équipe plus reposée, quitte à perdre un peu de temps
  //  (restBiasSec = secondes « payées » pour une équipe au repos plutôt qu'une équipe épuisée).
  const restBiasMs = (E.restBiasSec ?? 90) * 1000;

  // équipes : toutes connues d'avance, disponibles à leur heure d'arrivée
  const counters = {};
  const teams = (E.teams ?? []).flatMap((g) => Array.from({ length: g.count }, () => {
    counters[g.prefix] = (counters[g.prefix] ?? 0) + 1;
    return { id: `${g.prefix} ${counters[g.prefix]}`, org: g.org, color: g.color ?? '#e53935', arriveAt: g.atMin * 60000, job: null, x: pma.x, y: pma.y, trips: 0, load: 0, lastT: null, items: g.items ?? null };
  }));
  const queue = [];     // victimes en attente de brancardage (ordre des demandes)
  state.evac = { teams, queue, pma, cri };

  const now = () => state.clock.elapsedMs;
  const travelMs = (x1, y1, x2, y2, v) => (Math.hypot(x2 - x1, y2 - y1) / v) * 1000;

  // ---------- trajets : on contourne murs et obstacles (grille de navigation), sinon ligne droite ----------
  const nav = () => state.nav ?? null;
  if (nav()) for (const p of [pma, cri]) p.z ??= nav().topZ(p.x, p.y);
  for (const tm of teams) tm.z = pma.z ?? null;
  /** trajet vers le PMA ou le PRV (champ de distances partagé par tous) */
  const routeHome = (a, dest = pma) => (nav() ? nav().routeField(nav().field(dest), a) : straight(a, dest));
  const routeVictim = (a, v) => routeTo(nav(), a, { x: v.x, y: v.y, z: victimZ(nav(), v), dz: 1.2, r: 0.9 * pxPerM });
  const walkRoutes = new Map();       // victime à pied → trajet
  const walkRoute = (v) => {
    let rt = walkRoutes.get(v);
    if (!rt) { rt = routeHome({ ...v.evac.from }, cri); walkRoutes.set(v, rt); }
    return rt;
  };

  function ensure(v) {
    v.evac ??= { state: 'none' };
    return v.evac;
  }

  function precheck(v) {
    const e = ensure(v);
    if (!v.assignedTriage) return '⚠ Victime non triée : choisissez UD, UA, UR ou Impliqué sur la fiche avant de l\'évacuer.';
    if (e.state !== 'none') return 'Évacuation déjà engagée.';
    return null;
  }

  /** Envoi à pied vers le PMA */
  function walk(v, by = null) {
    const err = precheck(v);
    if (err) return { ok: false, message: err };
    const cw = canWalk(v);
    logEvent(state, 'evac', { id: v.id, mode: 'walk', ok: cw.ok, by });
    if (!cw.ok) return { ok: false, message: `Ne peut pas marcher : ${cw.reason}` };
    const t = now();
    const from = { x: v.x, y: v.y, z: victimZ(nav(), v) };
    const rt = routeHome(from, cri);
    walkRoutes.set(v, rt);
    Object.assign(v.evac, {
      state: 'walking', mode: 'walk', by, requestedAt: t, startAt: t, from,
      arriveAt: t + (rt.len / speed.walk) * 1000,
    });
    return { ok: true, message: `Victime orientée à pied vers ${cri.separate ? 'le ' + cri.label : 'le PMA'}.` };
  }

  /** Demande de brancardage (mise en file d'attente) */
  function requestStretcher(v, by = null) {
    const err = precheck(v);
    if (err) return { ok: false, message: err };
    Object.assign(v.evac, { state: 'queued', mode: 'stretcher', by, requestedAt: now() });
    queue.push(v);
    logEvent(state, 'evac', { id: v.id, mode: 'stretcher', by });
    return { ok: true, message: `Brancardage demandé (${queue.length}ᵉ en attente).` };
  }

  // ---------- priorités ----------
  //  Une priorité passe devant la file. On ne peut avoir en attente qu'autant de priorités
  //  que d'équipes sur place : au-delà, la plus ancienne (pas encore prise en charge) redevient normale.
  //  S'il n'y a pas d'équipe libre, l'équipe la plus proche encore EN ROUTE vers une victime
  //  non prioritaire lâche sa mission (cette victime retourne dans la file) et part vers la priorité.
  const byOrder = (a, b) => (a.evac.priority ? 0 : 1) - (b.evac.priority ? 0 : 1)
    || (a.evac.priority ?? a.evac.requestedAt) - (b.evac.priority ?? b.evac.requestedAt);
  function nextInQueue() {
    const waiting = queue.filter((v) => v.evac?.state === 'queued').sort(byOrder);
    const v = waiting[0];
    if (v) queue.splice(queue.indexOf(v), 1);
    return v ?? null;
  }
  const activeTeams = () => teams.filter((tm) => now() >= tm.arriveAt);
  const isFree = (tm) => !tm.job || tm.job.ret;          // libre, ou en train de rentrer au PMA à vide

  /** Durée estimée de la mission pour cette équipe (fatigue comprise) + préférence pour les équipes reposées */
  function score(tm, v) {
    const f = 1 + fatigueOf(tm);
    const mission = (travelMs(tm.x, tm.y, v.x, v.y, speed.empty) + loadMs + travelMs(v.x, v.y, pma.x, pma.y, speed.stretcher) + unloadMs) * f;
    return mission + restBiasMs * (fatigueOf(tm) / (E.fatigueMax ?? 0.6)) + tm.trips * 1000;
  }
  const bestTeam = (list, v) => list.reduce((b, tm) => (!b || score(tm, v) < score(b, v) ? tm : b), null);

  function startJob(tm, v, fx = pma.x, fy = pma.y) {
    const t = now();
    const f = 1 + fatigueOf(tm);   // équipe fatiguée : tout prend plus de temps
    const rt1 = routeVictim({ x: fx, y: fy, z: tm.z }, v);
    const rt2 = routeHome({ x: v.x, y: v.y, z: victimZ(nav(), v) });
    const toVictim = (rt1.len / speed.empty) * 1000 * f;
    const back = (rt2.len / speed.stretcher) * 1000 * f;
    const load = loadMs * f, unload = unloadMs * f;
    tm.job = { v, fatigue: f - 1, t0: t, fx, fy, at: t + toVictim, loaded: t + toVictim + load, atPMA: t + toVictim + load + back, free: t + toVictim + load + back + unload, vx: v.x, vy: v.y, rt1, rt2 };
    v.evac.fatigue = f - 1;
    Object.assign(v.evac, { state: 'pickup', team: tm.id, org: tm.org, startAt: t, pickupAt: tm.job.at });
    logEvent(state, 'evac-team', { id: v.id, team: tm.id, fatigue: f - 1, trip: tm.trips + 1, priority: !!v.evac.priority });
  }

  function prioritize(v) {
    const e = ensure(v);
    if (e.state === 'none') {
      const r = requestStretcher(v);
      if (!r.ok) return r;
    }
    if (e.state !== 'queued') return { ok: false, message: e.priority ? 'Déjà prioritaire et prise en charge.' : 'Brancardage déjà en cours.' };
    if (e.priority) return { ok: false, message: 'Déjà prioritaire.' };
    e.priority = now();
    logEvent(state, 'evac-priority', { id: v.id });
    let msg = 'Brancardage PRIORITAIRE demandé.';
    // limite : une priorité « pas encore commencée » par équipe sur place
    //  (pas commencée = encore dans la file, ou équipe en route sans avoir chargé la victime)
    const t = now();
    const teamOf = (x) => teams.find((tm) => tm.job?.v === x);
    const notStarted = () => state.victims.filter((x) => x.evac?.priority && (x.evac.state === 'queued'
      || (x.evac.state === 'pickup' && t < (teamOf(x)?.job.at ?? 0)))).sort((a, b) => a.evac.priority - b.evac.priority);
    const limit = Math.max(1, activeTeams().length);
    const divert = (tm, why) => {                    // l'équipe lâche sa mission et part vers la nouvelle priorité
      const dropped = tm.job.v;
      Object.assign(dropped.evac, { state: 'queued', team: null, org: null, pickupAt: null });
      queue.push(dropped);
      logEvent(state, 'evac-diverted', { id: dropped.id, team: tm.id, to: v.id });
      const fx = tm.x, fy = tm.y;
      tm.job = null;
      queue.splice(queue.indexOf(v), 1);
      startJob(tm, v, fx, fy);
      msg += ` ${tm.id} abandonne ${dropped.id}${why} et part vers ${v.id}.`;
    };
    let done = false;
    let list = notStarted();
    while (list.length > limit) {
      const lost = list.find((x) => x !== v);
      lost.evac.priority = null;
      logEvent(state, 'evac-priority-lost', { id: lost.id, by: v.id });
      msg += ` ${lost.id} perd sa priorité (une seule priorité par équipe).`;
      const tm = lost.evac.state === 'pickup' ? teamOf(lost) : null;
      if (tm && !done && v.evac.state === 'queued') { divert(tm, ' (remise dans la file)'); done = true; }
      list = notStarted();
    }
    // pas d'équipe libre : on détourne l'équipe la plus proche encore en route vers une victime non prioritaire
    if (!done && v.evac.state === 'queued' && !activeTeams().some(isFree)) {
      const cand = activeTeams().filter((tm) => tm.job && !tm.job.ret && t < tm.job.at && !tm.job.v.evac.priority)
        .sort((a, b) => Math.hypot(a.x - v.x, a.y - v.y) - Math.hypot(b.x - v.x, b.y - v.y))[0];
      if (cand) divert(cand, ' (remise dans la file)');
      else if (activeTeams().length) msg += ' Aucune équipe ne peut être détournée : première équipe libérée.';
    }
    return { ok: true, message: msg };
  }

  /** MPAP : envoi immédiat au PMA (pas de brancardage simulé) */
  function sendToPMA(v) {
    const e = ensure(v);
    if (e.state === 'pma') return { ok: false, message: 'Déjà au PMA.' };
    const i = queue.indexOf(v);
    if (i >= 0) queue.splice(i, 1);
    const ordre = 1 + state.victims.filter((x) => x.evac?.state === 'pma').length;      // n° patient PMA (sans chrono, l'heure ne les départage pas)
    Object.assign(e, { state: 'pma', mode: 'mpap', requestedAt: now(), ordre });
    logEvent(state, 'evac', { id: v.id, mode: 'pma' });
    arrive(v, now());
    return { ok: true, message: 'Victime envoyée au PMA.' };
  }

  /** Correction d'un mauvais clic : annule la demande tant que la victime n'est pas partie */
  function cancel(v) {
    const e = ensure(v);
    const t = now();
    if (e.state === 'queued') {
      const i = queue.indexOf(v);
      if (i >= 0) queue.splice(i, 1);
      v.evac = { state: 'none' };
      logEvent(state, 'evac-cancel', { id: v.id, was: 'queued' });
      return { ok: true, message: 'Demande de brancardage annulée.' };
    }
    if (e.state === 'pickup') {
      const tm = teams.find((x) => x.job?.v === v);
      if (tm && t >= tm.job.at) return { ok: false, message: 'L\'équipe est déjà auprès de la victime : trop tard pour annuler.' };
      if (tm) goHome(tm);
      v.evac = { state: 'none' };
      logEvent(state, 'evac-cancel', { id: v.id, was: 'pickup', team: tm?.id ?? null });
      return { ok: true, message: `Brancardage annulé${tm ? ` : ${tm.id} fait demi-tour` : ''}.` };
    }
    if (e.state === 'walking') {
      if (e.from) { v.x = e.from.x; v.y = e.from.y; v.z = null; }
      walkRoutes.delete(v);
      v.evac = { state: 'none' };
      logEvent(state, 'evac-cancel', { id: v.id, was: 'walking' });
      return { ok: true, message: 'Victime rappelée : elle reste sur place.' };
    }
    if (e.state === 'loading' || e.state === 'transport') return { ok: false, message: 'Brancardage déjà en cours : impossible d\'annuler.' };
    if (e.state === 'pma') return { ok: false, message: 'Déjà arrivée : impossible d\'annuler.' };
    return { ok: false, message: 'Aucune évacuation à annuler.' };
  }

  /** Retire la priorité (mauvais clic) : la victime reste dans la file, à son rang normal */
  function unprioritize(v) {
    const e = ensure(v);
    if (!e.priority) return { ok: false, message: 'Pas de priorité à retirer.' };
    e.priority = null;
    logEvent(state, 'evac-priority-off', { id: v.id });
    return { ok: true, message: 'Priorité retirée : brancardage normal.' };
  }

  /** Équipe libérée loin du PMA : elle y retourne à vide (et reste disponible en route) */
  function goHome(tm) {
    const t = now();
    const rtHome = routeHome({ x: tm.x, y: tm.y, z: tm.z });
    tm.job = { ret: true, t0: t, fx: tm.x, fy: tm.y, at: t + (rtHome.len / speed.empty) * 1000, fatigue: fatigueOf(tm), rtHome };
  }

  function arrive(v, t) {
    v.evac.state = 'pma';
    v.evac.arrivedAt = t;
    const d = destOf(v);
    v.x = d.x; v.y = d.y; v.z = null;
    walkRoutes.delete(v);
    // prise en charge médicale au PMA : l'aggravation s'arrête
    if (v.status !== 'DEAD' && !v.evo.frozen) { v.evo.frozen = true; v.evo.frozenAt = t; v.evo.byPMA = true; }
    logEvent(state, 'pma', { id: v.id, mode: v.evac.mode, team: v.evac.team ?? null });
  }

  function update() {
    const t = now();
    if (!state.clock.running) return;

    // victimes à pied
    for (const v of state.victims) {
      const e = v.evac;
      if (e?.state !== 'walking') continue;
      if (t >= e.arriveAt) arrive(v, e.arriveAt);
      else {
        const rt = walkRoute(v);
        const p = pointAt(rt, rt.len * (t - e.startAt) / (e.arriveAt - e.startAt), v.z);
        v.x = p.x; v.y = p.y; v.z = p.z;
      }
    }

    // équipes de brancardage
    for (const tm of teams) {
      if (t < tm.arriveAt) continue;
      // récupération au repos (au PMA ou en rentrant à vide)
      if (tm.lastT != null && isFree(tm)) tm.load = Math.max(0, (tm.load ?? 0) - (t - tm.lastT) / restMs);
      tm.lastT = t;
      if (tm.items && !tm.supplied) {        // matériel apporté par l'équipe (ex. oxygène des pompiers) → sac commun
        tm.supplied = true;
        state.inventoryEver ??= {};
        for (const [k, q] of Object.entries(tm.items)) {
          state.inventory[k] = (state.inventory[k] ?? 0) + q;
          state.inventoryEver[k] = true;
        }
        logEvent(state, 'team-supply', { team: tm.id, items: tm.items });
        onSupply?.(tm);
      }
      const j = tm.job;
      if (!j) continue;
      const go = (rt, k, z) => { const p = pointAt(rt, rt.len * Math.min(1, Math.max(0, k)), z); return p; };
      if (j.ret) {                                       // retour à vide vers le PMA
        if (t >= j.at) { tm.x = pma.x; tm.y = pma.y; tm.z = pma.z ?? null; tm.job = null; }
        else {
          j.rtHome ??= routeHome({ x: j.fx, y: j.fy, z: tm.z });
          const p = go(j.rtHome, (t - j.t0) / (j.at - j.t0), tm.z);
          tm.x = p.x; tm.y = p.y; tm.z = p.z;
        }
        continue;
      }
      const v = j.v;
      j.rt1 ??= routeVictim({ x: j.fx, y: j.fy, z: tm.z }, { x: j.vx, y: j.vy, w: v.w, z: v.z });
      j.rt2 ??= routeHome({ x: j.vx, y: j.vy, z: victimZ(nav(), v) });
      if (t < j.at) {                                    // en route vers la victime
        const p = go(j.rt1, (t - j.t0) / (j.at - j.t0), tm.z);
        tm.x = p.x; tm.y = p.y; tm.z = p.z;
      } else if (t < j.loaded) {                         // conditionnement
        const p = j.rt1.pts[j.rt1.pts.length - 1];
        tm.x = p.x; tm.y = p.y; tm.z = p.z ?? tm.z;
        v.evac.state = 'loading';
      } else if (t < j.atPMA) {                          // transport
        const p = go(j.rt2, (t - j.loaded) / (j.atPMA - j.loaded), v.z ?? tm.z);
        tm.x = v.x = p.x;
        tm.y = v.y = p.y;
        tm.z = v.z = p.z;
        v.evac.state = 'transport';
      } else if (t < j.free) {                           // dépose au PMA
        if (v.evac.state !== 'pma') arrive(v, j.atPMA);
        tm.x = pma.x; tm.y = pma.y; tm.z = pma.z ?? null;
      } else {
        tm.job = null; tm.trips++; tm.load = (tm.load ?? 0) + 1;
      }
    }

    // attribution : priorités d'abord, puis ordre des demandes ; pour chaque victime,
    //  l'équipe libre la mieux placée en tenant compte de la fatigue (rotation des équipes)
    let free = teams.filter((tm) => t >= tm.arriveAt && isFree(tm));
    while (free.length) {
      const v = nextInQueue();
      if (!v) break;
      const tm = bestTeam(free, v);
      free = free.filter((x) => x !== tm);
      startJob(tm, v, tm.x, tm.y);
    }
  }

  // ---------- résumé pour le tableau de bord ----------
  function summary() {
    const t = now();
    const active = teams.filter((tm) => t >= tm.arriveAt);
    const next = teams.filter((tm) => t < tm.arriveAt).sort((a, b) => a.arriveAt - b.arriveAt)[0];
    const at = state.victims.filter((v) => v.evac?.state === 'pma');
    return {
      free: active.filter(isFree).length,
      busy: active.filter((tm) => !isFree(tm)).length,
      next: next ? { org: next.org, count: teams.filter((x) => x.arriveAt === next.arriveAt).length, inMs: next.arriveAt - t } : null,
      queued: queue.filter((v) => v.evac?.state === 'queued').length,
      moving: state.victims.filter((v) => ['walking', 'pickup', 'loading', 'transport'].includes(v.evac?.state)).length,
      atPMA: at.length,
      atPMARed: at.filter((v) => v.truth.triage === 'RED').length,
      trips: active.reduce((n, tm) => n + tm.trips, 0),
      fatigue: active.length ? active.reduce((n, tm) => n + fatigueOf(tm), 0) / active.length : 0,
    };
  }

  /** Texte d'état pour la fiche */
  function statusText(v) {
    const e = v.evac;
    const fat = (ev) => (ev.fatigue > 0.001 ? ` · équipe fatiguée (+${Math.round(ev.fatigue * 100)} % de temps)` : '');
    const fmt = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    switch (e?.state) {
      case 'queued': {
        const pos = queue.filter((x) => x.evac?.state === 'queued').sort(byOrder).indexOf(v) + 1;
        if (e.priority) return `⚡ PRIORITAIRE — ${pos === 1 ? 'prochaine équipe libre' : `${pos}ᵉ dans la file`}`;
        const s = summary();
        return `En attente de brancardage (${pos}ᵉ dans la file)${s.free + s.busy === 0 && s.next ? ` · premières équipes (${s.next.org}) dans ${fmt(s.next.inMs)}` : ''}`;
      }
      case 'pickup': return `${e.priority ? '⚡ ' : ''}${e.team} (${e.org}) en route vers la victime${fat(e)}`;
      case 'loading': return `${e.team} : conditionnement sur brancard${fat(e)}`;
      case 'transport': return `${e.team} : transport vers le PMA${fat(e)}`;
      case 'walking': return cri.separate ? `Rejoint à pied : ${cri.label}` : 'Rejoint le PMA à pied';
      case 'pma': return e.mode === 'walk' && cri.separate ? `Arrivée : ${cri.label}` : 'Au PMA';
      default: return 'Sur place';
    }
  }

  // ---------- dessin (repère écran) ----------
  function draw(ctx, camera) {
    const t = now();
    // PMA
    const [px, py] = camera.worldToScreen(pma.x, pma.y, pma.z ?? 0);
    const s = summary();
    ctx.save();
    ctx.fillStyle = '#1b5e20';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px - 22, py + 12); ctx.lineTo(px, py - 16); ctx.lineTo(px + 22, py + 12); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.fillRect(px - 2, py - 6, 4, 14); ctx.fillRect(px - 7, py - 1, 14, 4);
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#c8f7c5';
    ctx.fillText(`${pma.label} · ${cri.separate ? state.victims.filter((v) => v.evac?.state === 'pma' && v.evac.mode !== 'walk').length : s.atPMA}`, px, py + 28);
    ctx.restore();
    // PRV (s'il est distinct du PMA)
    if (cri.separate) {
      const [cx, cy] = camera.worldToScreen(cri.x, cri.y, cri.z ?? 0);
      const n = state.victims.filter((v) => v.evac?.state === 'pma' && v.evac.mode === 'walk').length;
      ctx.save();
      ctx.fillStyle = '#1565c0'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff';                        // pictogramme : deux personnes
      for (const dx of [-5, 5]) { ctx.beginPath(); ctx.arc(cx + dx, cy - 5, 3.2, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(cx + dx - 3.5, cy - 1, 7, 9); }
      ctx.font = '800 12px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = '#bbdefb';
      ctx.fillText(`${cri.label} · ${n}`, cx, cy + 30);
      ctx.restore();
    }

    // équipes en mission
    for (const tm of teams) {
      if (!tm.job || t < tm.arriveAt) continue;
      if (tm.job.ret && t >= tm.job.at) continue;
      let [x, y] = camera.worldToScreen(tm.x, tm.y, tm.z ?? 0);
      const sid = orgSprite(tm.org);
      if (equipesOn(sid)) {
        const j = tm.job, v = j.v;
        const phase = j.ret || t < j.at ? 'walk' : t < j.loaded ? 'load' : t < j.atPMA ? 'carry' : 'walk';
        const ahead = phase === 'carry' && j.rt2 ? pointAt(j.rt2, j.rt2.len * Math.min(1, (t - j.loaded) / (j.atPMA - j.loaded) + 0.02)).x : pma.x;
        atHeight(phase === 'load' ? victimZ(nav(), v) : tm.z, () => drawBearers(ctx, camera, sid, tm, { v, phase, towardX: ahead }));
        y += 8 * camera.zoom;                         // étiquette sous les pieds
      }
      ctx.save();
      ctx.fillStyle = tm.color;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 2;
      const label = tm.trips ? `${tm.id} · ${tm.trips}✚` : tm.id;
      ctx.font = '800 10px system-ui, sans-serif';
      const w = ctx.measureText(label).width + 12;
      roundRect(ctx, x - w / 2, y + 14, w, 16, 4);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = tm.color === '#f5f5f5' ? '#c62828' : '#111';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, x, y + 22.5);
      // jauge de fatigue sous l'étiquette
      const fg = tm.job.fatigue / (E.fatigueMax ?? 0.6);
      if (fg > 0) {
        ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(x - w / 2, y + 32, w, 4);
        ctx.fillStyle = fg > 0.66 ? '#ff5252' : fg > 0.33 ? '#ffb300' : '#9ccc65';
        ctx.fillRect(x - w / 2, y + 32, w * Math.min(1, fg), 4);
      }
      ctx.restore();
    }
  }

  /** Étiquettes des demandes de brancardage (dessinées en dernier, par-dessus tout) */
  function drawBadges(ctx, camera) {
    const t = now();
    // demandes de brancardage : étiquette au-dessus de la carte
    //  rouge = prioritaire, ambre = normale ; n° = rang dans la file ; « → VSAV 2 » = équipe en route
    const waiting = queue.filter((x) => x.evac?.state === 'queued').sort(byOrder);
    for (const v of state.victims) {
      const e = v.evac;
      if (e?.mode !== 'stretcher' || !['queued', 'pickup', 'loading'].includes(e.state)) continue;
      const [x, y] = camera.worldToScreen(v.x, v.y, victimZ(nav(), v) ?? 0);
      const prio = !!e.priority;
      const txt = e.state === 'queued'
        ? `${prio ? 'PRIO ' : ''}${waiting.indexOf(v) + 1}`
        : e.state === 'pickup' ? `→ ${e.team ?? ''}` : (e.team ?? '');
      ctx.save();
      ctx.font = '800 11px system-ui, sans-serif';
      const tw = ctx.measureText(txt).width;
      const w = tw + 32, h = 18;
      const bx = x - w / 2, by = y - v.h * camera.zoom * 0.5 - h - 6;
      const bg = prio ? '#d32f2f' : '#ffb300';
      const fg = prio ? '#fff' : '#1a1a1a';
      if (prio && e.state === 'queued') {             // halo pulsé : priorité en attente
        ctx.globalAlpha = 0.35 + 0.35 * Math.sin(t / 220);
        ctx.fillStyle = '#ff5252';
        roundRect(ctx, bx - 3, by - 3, w + 6, h + 6, 11); ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = e.state === 'queued' ? bg : '#263238';
      ctx.strokeStyle = e.state === 'queued' ? '#111' : bg;
      ctx.lineWidth = 2;
      roundRect(ctx, bx, by, w, h, 9); ctx.fill(); ctx.stroke();
      // pictogramme brancard
      const ic = e.state === 'queued' ? fg : bg;
      ctx.fillStyle = ic; ctx.strokeStyle = ic; ctx.lineWidth = 1.6;
      ctx.fillRect(bx + 6, by + 7, 15, 3.5);
      ctx.beginPath(); ctx.moveTo(bx + 4, by + 8.7); ctx.lineTo(bx + 23, by + 8.7); ctx.stroke();
      ctx.beginPath(); ctx.arc(bx + 9, by + 13.5, 1.6, 0, Math.PI * 2); ctx.arc(bx + 18, by + 13.5, 1.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = e.state === 'queued' ? fg : '#fff';
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(txt, bx + 26, by + h / 2 + 0.5);
      ctx.restore();
    }

  }

  /** Rang dans la file / priorités disponibles (pour les équipes SMUR de renfort) */
  function canPrioritize() {
    const t = now();
    const pending = state.victims.filter((x) => x.evac?.priority && (x.evac.state === 'queued'
      || (x.evac.state === 'pickup' && t < (teams.find((tm) => tm.job?.v === x)?.job.at ?? 0)))).length;
    return pending < Math.max(1, activeTeams().length);
  }

  return { walk, requestStretcher, prioritize, unprioritize, canPrioritize, sendToPMA, cancel, update, summary, statusText, draw, drawBadges, pma, cri, teams };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
