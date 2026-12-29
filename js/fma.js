// ============================================================
//  Fiche médicale de l'avant (FMA), à droite de la fiche victime
// ============================================================
//  Redessinée d'après la fiche de terrain (état civil, pathologie / traitement,
//  transport, fiche navette). Elle se remplit toute seule :
//   - dès l'examen : ce que montre la carte (sexe, âge, lésions) ;
//   - PA, FC, FR, SpO2 : seulement si on les a MESURÉES (dernier relevé) ;
//   - UR / UA : case cochée par le tri ;
//     impliqué : aucune des deux ; UD : grand tampon DCD, victime encore en vie ou non —
//     on mesure ainsi la gravité de ce tri ;
//   - autocollant SINUS : quand le bracelet est posé (cliquer la case le pose) ;
//   - VVP, intubé, état civil, destination : hors du jeu, laissés vides.
//  Tout se clique : UR, UA et DCD trient (coins de couleur compris), une constante lance
//  sa mesure, « Garrot » pose un garrot, les autres cases se cochent et se décochent à la main.

import { CONFIG } from './config.js';
import { woundsOf, woundLabel, priorTq, bleedOfCare, BLEED_TEXT } from './wounds.js';
import { MEASURES, durationMs, currentVitals, readingText } from './vitals.js';
import { formatTime } from './hud.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

// ---------- lecture de la carte ----------
const ZONE = { head: 'crane', forehead: 'crane', face: 'crane', chest: 'thorax', ribs: 'thorax', heart: 'thorax', abdomen: 'abdomen', flank: 'abdomen', pelvis: 'abdomen' };
const PATHOS = [['crane', 'Crâne'], ['thorax', 'Thorax'], ['abdomen', 'Abdomen'], ['brule', 'Brûlé'], ['intox', 'Intoxiqué'], ['blast', 'Blasté'], ['fracture', 'Fracture(s)'],
  ['poly', 'Polytraumatisé'], ['rachis', 'Rachis'], ['autre', 'Autre']];

/** Pathologies dominantes d'après les lésions de la carte */
export function pathologies(v) {
  const on = new Set(), autres = new Set();
  const txt = `${v.clinical?.lesion ?? ''} ${v.clinical?.pres ?? ''}`;
  for (const m of woundsOf(v)) {
    if (m.kind === 'tq') continue;
    if (m.kind === 'burn') on.add('brule');
    else if (m.kind === 'blast' || m.kind === 'ear') on.add('blast');
    else if (m.kind === 'fracture' && ZONE[m.region] !== 'crane' && m.region !== 'neck') on.add('fracture');
    else if (ZONE[m.region] && !(m.kind === 'blunt' && m.dos && /rachis/i.test(txt))) on.add(ZONE[m.region]);
    else if (!/rachis/i.test(txt)) autres.add(woundLabel(m).replace(' · ', ' ').replace(' (dos)', ''));
    if (m.kind === 'fracture' && ZONE[m.region] === 'crane') on.add('crane');
    if (m.kind === 'fracture' && m.region === 'neck') on.add('rachis');
  }
  if (/fumée|intox/i.test(txt)) on.add('intox');
  if (/rachis|médullaire|paraplég|tétraplég|fracture cervicale/i.test(txt)) on.add('rachis');
  if (/polytrauma/i.test(txt) || ['crane', 'thorax', 'abdomen', 'fracture', 'rachis'].filter((k) => on.has(k)).length >= 3) on.add('poly');
  if (autres.size) on.add('autre');
  return { on, autres: [...autres] };
}

/** Tout ce qui est inscrit sur la FMA à cet instant */
export function fmaData(v, state) {
  const c = v.clinical ?? {};
  const age = Number(c.age);
  const last = {}, releves = {};      // dernier relevé, et tous les relevés (info-bulle)
  const heure = (t) => (state.mpap ? '' : formatTime(t));      // MPAP : le temps ne passe pas
  // MPAP : les constantes de l'état affiché s'inscrivent d'elles-mêmes (en mode réel, on clique pour les relever)
  if (state.mpap && !state.real) { const x = currentVitals(v); for (const k in MEASURES) last[k] = readingText(k, x); }
  for (const r of v.vitals ?? []) { last[r.k] = r.text; (releves[r.k] ??= []).push(`${heure(r.t)} ${r.text}${r.by ? ` (${r.by})` : ''}`); }
  const mes = (k, re) => (last[k] == null ? '' : (re.exec(last[k])?.[1] ?? { fc: 'absent', fr: /apnée/.test(last[k]) ? '0' : '?', spo2: '—', pa: 'impren.' }[k]));
  const { on, autres } = pathologies(v);
  // le tri : première ligne ; après une aggravation connue, le nouveau tri va sur la ligne « évolution »
  const seen = v.evo?.seenStage ?? 0;
  const at = seen ? v.evo.stages[0].atMs : Infinity;
  const H = (v.triageHistory ?? []).map((h) => (state.mpap ? { ...h, t: (h.min ?? 0) * 60000 } : h));      // MPAP : le moment T+n choisi
  const avant = H.filter((h) => h.t < at).at(-1)?.category ?? null;
  const retri = seen > 0 && avant != null && H.some((h) => h.t >= at);
  const now = v.assignedTriage;
  const garrot = (v.careLog ?? []).some((x) => x.action === 'tourniquet') || woundsOf(v).some((m) => m.kind === 'tq' || priorTq(v, m.i));
  const soins = (v.careLog ?? []).map((x) => {
    const it = CONFIG.items[x.action];
    const w = x.w != null ? woundsOf(v)[x.w] : null;
    const bs = v.status === 'DEAD' ? null : bleedOfCare(v, x);
    return { t: heure(x.t), txt: `${it?.label ?? x.action}${w ? ` ${woundLabel(w).split(' · ')[1].replace(' (dos)', '')}` : ''}`, bs, par: x.by ?? '' };
  });
  // cases cochées ou décochées à la main (v.fma) : elles priment sur le remplissage automatique
  const main = v.fma ?? {};
  for (const [k] of PATHOS) if (main[k] != null) (main[k] ? on.add(k) : on.delete(k));
  const pma = v.evac?.state === 'pma'
    ? v.evac.ordre ?? 1 + state.victims.filter((x) => x !== v && x.evac?.state === 'pma' && x.evac.arrivedAt < v.evac.arrivedAt).length : null;
  return {
    f: /femme|fille/i.test(c.sex ?? ''), sexe: !!c.sex, age: Number.isFinite(age) ? `${c.age} an${age > 1 ? 's' : ''}` : (c.age ?? ''),
    tranche: !Number.isFinite(age) ? '' : age < 2 ? 'bebe' : age <= 14 ? 'enfant' : 'adulte',
    gcs: mes('gcs', /GCS (\d+)/),
    pa: mes('pa', /(\d+\/\d+)/), fc: mes('fc', /(\d+)/), fr: mes('fr', /FR (\d+)/), spo2: mes('spo2', /(\d+) %/),
    main, releves, prise: !['pma', 'walking', 'transport'].includes(v.evac?.state), encours: (v.measuring ?? []).filter((m) => !m.by).map((m) => m.k),
    on: [...on], autres: autres.slice(0, 2).join(', '),
    tri: retri ? avant : now, tri2: retri ? now : null, aggrave: main.aggr ?? seen > 0,
    dcd: now === 'BLACK', dcdT: heure(v.triagedAt ?? 0), instant: !!state.mpap,
    garrot, lesion: c.lesion ?? '', soins,
    allonge: main.all ?? (['pls', 'posLegs', 'posFlexed', 'posFlat'].includes(v.position) || ['queued', 'pickup', 'loading', 'transport'].includes(v.evac?.state)),
    sinus: v.sinus?.num ?? '', pma,
  };
}

// ---------- dessin ----------
/** Faux QR code (décor : ne se lit pas) */
export function fauxQR(seed, n = 17) {
  let h = hash(seed), d = '';
  const eye = (x, y) => [[0, 0], [n - 5, 0], [0, n - 5]].some(([a, b]) => x >= a && x < a + 5 && y >= b && y < b + 5);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    h = Math.imul(h ^ (h >>> 13), 1540483477) + 0x9e3779b9 >>> 0;
    if (!eye(x, y) && (h >>> 9) & 1) d += `M${x} ${y}h1v1h-1z`;
  }
  for (const [a, b] of [[0, 0], [n - 5, 0], [0, n - 5]]) d += `M${a} ${b}h5v5h-5zM${a + 1} ${b + 1}v3h3v-3zM${a + 2} ${b + 2}h1v1h-1z`;
  return `<svg class="fma-qr" viewBox="0 0 ${n} ${n}" aria-hidden="true"><path d="${d}"/></svg>`;
}

/** Autocollant du bracelet : FR-750 / NOVI-0000 / TR-00-01-72 */
function autocollant(num) {
  const m = /^(FR-\d+)-(NOVI-\d+)-(.+)$/.exec(num);
  return `<span class="fma-colle" data-f="sinus">${fauxQR(num)}<span>${m ? `${m[1]}<br>${m[2]}<br><b>${m[3]}</b>` : esc(num)}</span></span>`;
}

function html(d, canPose) {
  const box = (key, on, attr = '') => `<i class="fma-box${on ? ' on' : ''}" ${on ? `data-f="${key}"` : ''}${attr}></i>`;
  const enc = (key, val, cls = '') => `<span class="fma-l ${cls}">${val !== '' && val != null ? `<em data-f="${key}:${esc(val)}">${esc(val)}</em>` : ''}</span>`;
  // case cliquable : libellé + case, d'un seul tenant
  const clic = (act, inner, title = '', cls = '') => `<button type="button" class="fma-c ${cls}" data-act="${act}"${title ? ` title="${title}"` : ''}>${inner}</button>`;
  const coche = (k, lbl, key = k, on = d.main?.[k]) => clic(`coche:${k}`, `${lbl} ${box(key, on)}`);
  const pathos = (p) => `<div class="fma-pathos">${PATHOS.map(([k, l]) => coche(k, l, p + k, d.on.includes(k))).join('')}</div>`;
  const cst = (k, lbl, val, cls = '') => clic(`mes:${k}`, `${lbl} :${d.encours?.includes(k) ? `<span class="fma-l attente"><i data-bar="${k}"></i>mesure…</span>`
    : val === '' && d.prise ? `<span class="fma-prise">${d.instant ? 'relever' : `⏱ ${durationMs(k) / 1000} s`}</span>` : enc(k, val)}`,
    `${MEASURES[k].label} : ${d.releves?.[k] ? `${d.releves[k].join(' ; ')}. Cliquer pour reprendre la mesure` : 'cliquer pour mesurer'}`, cls);
  const garrot = (key) => clic('garrot', `Garrot ${box(key, d.garrot)}`, 'Poser un garrot');
  const tri = (cat, lbl, sub, cur, p) => clic(`tri:${cat}`, `<b>${lbl}</b> ${box(p + cat, cur)}${sub ? ` <small>${sub}</small>` : ''}`, cat === 'BLACK' ? 'Classer UD : tampon DCD' : `Trier ${lbl}`, `fma-tri${cur ? ' on' : ''}`);
  const cases = (sticker) => `<div class="fma-num"><div><u>N° patient PMA</u>${d.pma ? `<em data-f="pma">${d.pma}</em>` : ''}</div><div>N° SINUS <small>(autocollant)</small>${
    d.sinus ? autocollant(d.sinus) : sticker && canPose ? '<button type="button" class="fma-pose">🏷 Poser le bracelet</button>' : ''}</div></div>`;
  const ua = d.tri === 'RED', ur = d.tri === 'YELLOW';
  return `<div class="fma-page${d.tri === null ? ' a-trier' : ''}">
    <button type="button" class="fma-coin g${coin(d, 'YELLOW', 'RED')}" aria-label="UR" data-act="tri:YELLOW" title="Trier UR">UR</button><button type="button" class="fma-coin r${coin(d, 'RED', 'YELLOW')}" aria-label="UA" data-act="tri:RED" title="Trier UA">UA</button>
    <h4 class="fma-titre">Fiche médicale de l'avant</h4>
    <h5>État civil</h5>
    <div class="fma-r">Nom :${enc('', '')}Prénom :${enc('', '')}</div>
    <div class="fma-r">Sexe :<span>Féminin ${box('f', d.sexe && d.f)}</span><span>Masculin ${box('m', d.sexe && !d.f)}</span><span class="fma-sp"></span></div>
    <div class="fma-r">Âge :${enc('age', d.age, 'court')}<span>0-24 mois ${box('bebe', d.tranche === 'bebe')}</span><span>2-14 ans ${box('enfant', d.tranche === 'enfant')}</span><span>Adulte ${box('adulte', d.tranche === 'adulte')}</span></div>
    <div class="fma-r fma-r-num"><div class="fma-adr"><div class="fma-r">Nationalité :${enc('', '')}</div><div class="fma-r">Adresse :${enc('', '')}</div></div>${cases(true)}</div>
    <hr>
    <h5>Pathologie / Traitement</h5>
    <div class="fma-r fma-cst">${cst('gcs', 'GCS', d.gcs)}${cst('pa', 'PA', d.pa, 'pa')}${cst('fc', 'FC', d.fc)}${cst('fr', 'FR', d.fr)}${cst('spo2', 'SpO2', d.spo2)}</div>
    <div class="fma-cadre">
      <div class="fma-r"><u><b>Pathologies dominantes :</b></u><span class="fma-sp"></span>${tri('YELLOW', 'UR', '(U2-U3)', ur, 't')}${tri('RED', 'UA', '(EU-U1)', ua, 't')}</div>
      ${pathos('p-')}
      ${d.on.includes('autre') ? `<div class="fma-r">Préciser :${enc('autres', d.autres)}</div>` : ''}
      <div class="fma-r"><u><b>Diagnostic et traitement :</b></u><span class="fma-sp"></span><span>VVP ${box('', false)}</span><span>Intubé ${box('', false)}</span>${garrot('garrot')}</div>
      <div class="fma-libre">${d.lesion ? `<em data-f="lesion">${esc(d.lesion)}</em>` : ''}${d.soins.map((s, i) => `<em class="soin" data-f="s${i}${s.bs ?? ''}"><span><small>${s.t}</small> ${esc(s.txt)}${s.par ? ` <small>(${esc(s.par)})</small>` : ''}</span>${s.bs ? `<b class="effet ${s.bs}"><i>${s.bs === 'stop' ? '✓' : s.bs === 'dry' ? '–' : '🩸'}</i>${BLEED_TEXT[s.bs]}</b>` : ''}</em>`).join('')}</div>
    </div>
    <div class="fma-r"><u><b>Évolution :</b></u>${coche('amel', 'Amélioration')}${coche('stab', 'Stabilisation')}${coche('aggr', 'Aggravation', 'aggr', d.aggrave)}</div>
    <div class="fma-r fma-evo">${tri('YELLOW', 'UR', '(U2-U3)', d.tri2 === 'YELLOW', 't2')}${tri('RED', 'UA', '(EU-U1)', d.tri2 === 'RED', 't2')}${tri('BLACK', 'DCD', '', d.dcd, 't2')}</div>
    <hr>
    <h5>Transport / Destination</h5>
    <div class="fma-r">${coche('nonmed', 'Non médicalisé')}${coche('med', 'Médicalisé')}${coche('coll', 'Collectif')}${coche('all', 'À transporter allongé', 'all', d.allonge)}</div>
    ${d.dcd ? `<div class="fma-tampon" data-f="tampon" role="img" aria-label="Décédé">DCD<small>Décédé${d.dcdT ? ` · T+${d.dcdT}` : ''}</small></div>` : ''}
  </div>
  <div class="fma-page fma-navette">
    <div class="fma-r"><h5>Fiche navette</h5><span>(PRV / PMA / Triage) <b class="fl">→</b> Régulation SAMU <b class="fl">→</b> Évacuation</span></div>
    <div class="fma-r fma-r-num"><div class="fma-adr"><div class="fma-r">${tri('YELLOW', 'UR', '(U2-U3)', now(d) === 'YELLOW', 'n')}${tri('RED', 'UA', '(EU-U1)', now(d) === 'RED', 'n')}</div>
      <div class="fma-r"><span>F ${box('nf', d.sexe && d.f)}</span><span>M ${box('nm', d.sexe && !d.f)}</span><span>Âge :</span>${enc('nage', d.age)}</div></div>${cases(false)}</div>
    <div class="fma-cadre"><div class="fma-r"><u><b class="rouge">Synthèse pour régulation :</b></u><span class="fma-sp"></span><span>VVP ${box('', false)}</span><span>Intubé ${box('', false)}</span>${garrot('ng')}</div>
      ${pathos('n-')}
      <div class="fma-libre petit">${d.lesion ? `<em data-f="nl">${esc(d.lesion)}</em>` : ''}</div>
      <div class="fma-r"><span class="fma-sp"></span>${coche('all', 'À transporter allongé', 'nall', d.allonge)}</div></div>
  </div>`;
}
const now = (d) => d.tri2 ?? d.tri;
// coin du tri choisi : en couleur ; l'autre : plié, comme sur la fiche papier. Impliqué : les deux sont pliés
const coin = (d, le, autre) => (now(d) === le ? ' on' : [autre, 'GREEN'].includes(now(d)) ? ' plie' : '');

/** Pilote le volet FMA de la fenêtre victime */
export function createFMA(el, { state, onTriage, onSinus, onMeasure, onGarrot }) {
  let key = '', cur = null;      // cur : victime affichée, carte retournée
  const lus = new Map();          // victime → ce qui était déjà écrit : seul le nouveau s'écrit sous nos yeux
  el.addEventListener('click', (e) => {
    if (!cur) return;
    if (e.target.closest('.fma-pose')) return onSinus();
    const [act, x] = e.target.closest('[data-act]')?.dataset.act.split(':') ?? [];
    if (act === 'tri') onTriage(x);
    else if (act === 'mes') onMeasure?.(x);
    else if (act === 'garrot') onGarrot?.();
    else if (act === 'coche') {
      const d = fmaData(cur, state);
      const on = x === 'all' ? d.allonge : x === 'aggr' ? d.aggrave : d.on.includes(x) || !!d.main[x];
      cur.fma = { ...cur.fma, [x]: !on };
      refresh(cur);
    }
  });

  /** ready = false : carte encore retournée, la FMA reste vierge */
  function refresh(v, ready = true) {
    el.hidden = !v.clinical;
    el.closest('.modal').classList.toggle('avec-fma', !el.hidden);
    cur = !el.hidden && ready ? v : null;
    if (el.hidden) return;
    const d = ready ? fmaData(v, state) : { on: [], soins: [] };
    for (const m of v.measuring ?? []) {          // avancement des mesures en cours
      const bar = m.by ? null : el.querySelector(`[data-bar="${m.k}"]`);
      if (bar) bar.style.width = `${Math.max(0, Math.min(100, (100 * (state.clock.elapsedMs - m.start)) / (m.end - m.start)))}%`;
    }
    const k = `${v.id}|${ready}|${JSON.stringify(d)}`;
    if (k === key) return;
    const autre = !key.startsWith(`${v.id}|`);
    // tri choisi sous nos yeux : on voit se plier les coins qui ne l'étaient pas encore
    const deplies = key.startsWith(`${v.id}|true|`) ? ['g', 'r'].filter((c) => !el.querySelector(`.fma-coin.${c}.plie`)) : [];
    key = k;
    const top = el.scrollTop;
    el.innerHTML = html(d, ready && !!onSinus && v.status !== 'DEAD');
    el.scrollTop = autre ? 0 : top;
    for (const c of deplies) el.querySelector(`.fma-coin.${c}.plie`)?.classList.add('anim');
    if (!ready) return;
    const deja = lus.get(v.id) ?? new Set();
    let i = 0, dernier = null;
    for (const f of el.querySelectorAll('[data-f]')) {
      if (!deja.has(f.dataset.f)) { f.classList.add('neuf'); if (!autre && f.matches('.soin')) dernier = f; f.style.animationDelay = `${Math.min(1200, i++ * 60)}ms`; }
    }
    // nouveau geste hors de vue : la fiche défile pour montrer son effet
    if (dernier) {
      const r = dernier.getBoundingClientRect(), c = el.getBoundingClientRect();
      if (r.bottom > c.bottom - 8 || r.top < c.top) el.scrollBy({ top: r.bottom - c.bottom + 40, behavior: 'smooth' });
    }
    lus.set(v.id, new Set([...el.querySelectorAll('[data-f]')].map((f) => f.dataset.f)));
  }
  return { refresh, close: () => { key = ''; cur = null; } };
}
