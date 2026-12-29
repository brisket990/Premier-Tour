// ============================================================
//  Fiche victime plein écran
//  - tri en cliquant directement les cases imprimées sur la fiche
//  - gestes du premier tour (panneau de droite)
//  - fenêtre de réévaluation quand l'état a évolué
// ============================================================

import { CONFIG, TRIAGE } from './config.js';
import { formatTime } from './hud.js';
import { KIND_LABEL } from './evolution.js';
import { woundSpots } from './cardgen.js';
import { SINUS_NEEDED } from './sinus.js';
import { isLocal, woundsOf, woundLabel, targetsFor, incompatible, treatedWith, bleedOfCare, BLEED_TEXT, woundBleed, WOUND_BLEED_TEXT, priorTq, garrotRefuse } from './wounds.js';
import { MEASURES, durationMs } from './vitals.js';
import { createGCS } from './gcs.js';
import { createFMA } from './fma.js';
import { createSac, DESSIN } from './sac.js';

const JUDGE_LABEL = { exact: 'Tri juste', accepted: 'Tri défendable', over: 'Sur-tri', under: 'Sous-tri' };

export function createModal({ state, evac, onEvac, onSinus, rescuers, onRescuer, onTriage, onCare, onMeasure, isMine = (m) => m.by == null && m.pid == null, onClose, onRevealed, onView, onEvoAt }) {
  const $ = (id) => document.getElementById(id);
  const modal = $('victim-modal');
  const title = $('modal-title');
  const img = $('modal-img');
  const back = $('modal-back');
  const flip = $('modal-flip');
  const hotspots = modal.querySelector('.triage-hotspots');
  const hsButtons = [...modal.querySelectorAll('[data-triage]')];
  const careBox = $('care-buttons');
  const toast = $('care-toast');
  const done = $('care-done');
  const popup = $('evo-popup');
  const evoHist = $('evo-hist');
  const evoHistTitle = $('evo-hist-title');
  let current = null;
  let popupDelay = null;

  // ---------- boutons de gestes (générés depuis la config) ----------
  const posBox = $('pos-buttons');
  // pictogrammes des positions d'attente (vue de profil, sol en bas)
  const L = (d) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>`;
  const H = (x, y) => `<circle cx="${x}" cy="${y}" r="2.9" fill="currentColor"/>`;
  const G = '<line x1="1" y1="19" x2="43" y2="19" stroke="currentColor" stroke-width="1" opacity=".35"/>';
  const POS_ICON = {
    pls: G + H(6, 12.5) + L('M9 14 L24 15') + L('M24 15 L31 9.5 L36 15') + L('M24 16 L39 17.5') + L('M10 16.5 L16 18'),
    posSit: G + '<line x1="5" y1="19" x2="15" y2="4" stroke="currentColor" stroke-width="1" opacity=".45"/>' + H(12.5, 4.5) + L('M14.5 8 L21 16.5') + L('M21 16.5 L39 17') + L('M16 10.5 L22 13'),
    posLegs: G + '<rect x="30" y="10" width="11" height="9" rx="1" fill="currentColor" opacity=".25"/>' + H(5, 15.5) + L('M8 16.5 L22 16.5') + L('M22 16.5 L39 8.5'),
    posFlexed: G + H(5, 15.5) + L('M8 16.5 L23 16.5') + L('M23 16.5 L30 8 L37 17.5'),
    posFlat: G + H(5, 15.5) + L('M8 16.5 L24 16.5') + L('M24 16.5 L40 16.5'),
  };
  const careButtons = Object.entries(CONFIG.items).map(([key, item]) => {
    const b = document.createElement('button');
    b.dataset.care = key;
    b.innerHTML = POS_ICON[key]
      ? `<svg class="pos-ico" viewBox="0 0 44 21" aria-hidden="true">${POS_ICON[key]}</svg><span class="pos-label">${item.label}</span><span class="court">${item.court ?? item.short}</span><span class="qty"></span>`
      : `<span class="dessin">${DESSIN[key] ?? ''}</span><span class="long">${item.label}</span><span class="court">${item.short}</span><span class="qty"></span>`;
    b.title = item.label;
    if (item.group === 'position') b.classList.add('pos-btn');
    b.addEventListener('click', () => {
      if (!current) return;
      if (isLocal(key)) careLocal(key);
      else doCare(key);
    });
    (item.group === 'position' && posBox ? posBox : careBox).appendChild(b);
    return b;
  });

  // ---------- gestes ciblés : sur quelle plaie ? ----------
  //  Clic sur une blessure de la silhouette → gestes possibles sur CETTE plaie.
  //  Bouton du panneau avec plusieurs plaies possibles → on demande laquelle.
  const spotsBox = $('wound-spots');
  const wMenu = $('wound-menu');
  let pick = null;            // { key, ids:Set } : choix de la plaie en cours
  let spotsKey = '';
  const ITEM_ICON = { tourniquet: '▬', compressive: '▤', hemostatic: '◉', chestSeal: '◳', needle: '↗' };

  function doCare(key, wound) {
    const res = onCare(current.id, key, wound != null ? { wound } : {});
    showToast(res, key);
    closeWoundMenu(); endPick();
    refresh();
  }
  function careLocal(key) {
    const v = current;
    if (!v.entry) return doCare(key);                      // fiche PNG : plaie choisie automatiquement
    const list = targetsFor(v, key);
    if (list.length <= 1) return doCare(key, list[0]?.i);
    const done = treatedWith(v, key);
    const open = list.filter((m) => (key === 'tourniquet' ? !garrotRefuse(v, m.i) : !done.has(m.i)));
    if (!open.length) return doCare(key, list[0].i);          // refus expliqué
    if (open.length === 1) return doCare(key, open[0].i);
    startPick(key, open);
  }
  function startPick(key, list) {
    closeWoundMenu();
    pick = { key, ids: new Set(list.map((m) => m.i)) };
    const view = current.cardView === 'dos' ? 'dos' : 'face';
    const hidden = list.some((m) => !!m.dos !== (view === 'dos'));
    toast.textContent = `${CONFIG.items[key].label} : sur quelle plaie ? Cliquez la blessure sur la fiche${hidden ? ` (une plaie est ${view === 'dos' ? 'de face' : 'au dos'} : ↻)` : ''}. Échap pour annuler.`;
    toast.classList.remove('warn');
    spotsKey = '';
    refresh();
  }
  function endPick() { if (pick) { pick = null; spotsKey = ''; } }

  function renderSpots(v) {
    const show = !!v.entry && flip.dataset.side !== 'back';
    spotsBox.hidden = !show;
    if (!show) { spotsBox.innerHTML = ''; spotsKey = ''; return; }
    const key = `${v.id}|${v.cardView}|${v.careLog.length}|${v.evo?.frozen ? 1 : 0}|${v.status}|${pick ? pick.key + [...pick.ids].join(',') : ''}`;
    if (key === spotsKey) return;
    spotsKey = key;
    const W = woundsOf(v);
    spotsBox.classList.toggle('picking', !!pick);
    spotsBox.innerHTML = woundSpots(v.entry, v.cardView === 'dos' ? 'dos' : 'face').map((sp) => {
      const m = W[sp.i];
      const on = [...new Set(v.careLog.filter((c) => c.w === sp.i).map((c) => ITEM_ICON[c.action] ?? ''))].join('');
      const bs = v.status === 'DEAD' ? null : woundBleed(v, sp.i);           // hémorragie sur cette plaie ?
      const cls = ['ws', sp.big ? 'big' : '', pick ? (pick.ids.has(sp.i) ? 'pick' : 'dim') : '', on ? 'treated' : '', bs ? `bs-${bs}` : ''].join(' ');
      const tq = !on && bs === 'stop' && priorTq(v, sp.i);
      const tip = (m ? woundLabel(m) : '') + (bs ? ` · ${tq ? 'garrot déjà en place, ' : ''}${WOUND_BLEED_TEXT[bs]}` : '');
      const mark = bs === 'stop' ? '✓' : bs === 'dry' ? '–' : bs ? '🩸' : '';
      return `<button type="button" class="${cls}" data-w="${sp.i}" style="left:${(sp.x * 100).toFixed(2)}%;top:${(sp.y * 100).toFixed(2)}%" title="${tip}">${on || bs ? `<span class="ws-done">${on}${mark ? `<i>${mark}</i>` : ''}</span>` : ''}</button>`;
    }).join('');
  }
  spotsBox.addEventListener('click', (e) => {
    const b = e.target.closest('[data-w]');
    if (!b || !current) return;
    e.stopPropagation();
    const i = Number(b.dataset.w);
    if (pick) {
      if (pick.ids.has(i)) doCare(pick.key, i);
      else {
        const m = woundsOf(current)[i];
        toast.textContent = (m && incompatible(pick.key, m)) || 'Choisissez une des plaies en surbrillance.';
        toast.classList.add('warn');
      }
      return;
    }
    openWoundMenu(i, b);
  });

  function openWoundMenu(i, btn) {
    const v = current;
    const m = woundsOf(v)[i];
    if (!m) return;
    const done = treatedWith;
    const opts = Object.entries(CONFIG.items).filter(([k]) => isLocal(k) && !incompatible(k, m));
    const rows = opts.map(([k, it]) => {
      const n = state.inventory[k] ?? 0;
      const again = k === 'tourniquet' ? !!garrotRefuse(v, i) : done(v, k).has(i);
      const dis = n <= 0 || again;
      return `<button type="button" data-wcare="${k}" ${dis ? 'disabled' : ''}><span><i class="wm-dessin">${DESSIN[k] ?? ''}</i>${it.label}</span><span class="qty">${again ? 'déjà posé' : n > 0 ? `×${n}` : 'épuisé'}</span></button>`;
    }).join('');
    wMenu.innerHTML = `<div class="wm-head"><b>${woundLabel(m)}</b><button type="button" class="wm-x" title="Fermer">✕</button></div>`
      + (rows || '<p class="muted small">Pas de geste local sur cette lésion : couverture, oxygène (dans le sac), position d\'attente.</p>');
    wMenu.dataset.w = i;
    // à côté de la blessure, du côté où il y a de la place
    const x = parseFloat(btn.style.left), y = parseFloat(btn.style.top);
    wMenu.style.left = `${Math.min(x + 3, 39)}%`;
    wMenu.style.top = `${Math.max(2, Math.min(y - 4, 62))}%`;
    wMenu.hidden = false;
  }
  function closeWoundMenu() { wMenu.hidden = true; }
  wMenu.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.target.closest('.wm-x')) return closeWoundMenu();
    const b = e.target.closest('[data-wcare]');
    if (b && current) doCare(b.dataset.wcare, Number(wMenu.dataset.w));
  });
  flip.addEventListener('click', (e) => { if (!e.target.closest('#wound-menu, #wound-spots')) closeWoundMenu(); });

  // ---------- constantes : pouls, FR, SpO2, tension ----------
  const vitalBox = $('vital-buttons');
  const vitalList = $('vital-list');
  const vitalSec = $('vital-section');
  vitalBox.innerHTML = Object.entries(MEASURES).map(([k, m]) => `<button type="button" data-measure="${k}" title="${m.label} (${durationMs(k) / 1000} s)"><span>${m.icon} ${m.short}</span><span class="qty">${durationMs(k) / 1000} s</span><i class="vm-bar"></i></button>`).join('');
  vitalBox.addEventListener('click', (e) => {
    const b = e.target.closest('[data-measure]');
    if (b) mesurer(b.dataset.measure);
  });
  const gcs = createGCS($('gcs'), { state, isMine: (m) => isMine(m), onReprise: () => mesurer('gcs', true) });
  function mesurer(k, reprise = false) {
    if (!current || !onMeasure) return;
    // GCS déjà relevé ou en cours : on montre la grille, sans refaire l'examen
    if (k === 'gcs' && !reprise && [...(current.vitals ?? []), ...(current.measuring ?? []).filter(isMine)].some((x) => x.k === 'gcs')) return gcs.open(current);
    if (vitalBox.querySelector(`[data-measure="${k}"]`)?.disabled) return;
    const res = onMeasure(current.id, k);
    if (k === 'gcs' && res?.ok !== false) gcs.open(current);
    if (res?.message) { toast.textContent = res.message; toast.classList.toggle('warn', res.ok === false); }
    refresh();
  }
  function refreshVitals(v) {
    vitalSec.hidden = !!state.mpap || !onMeasure;
    if (vitalSec.hidden) return;
    const t = state.clock.elapsedMs;
    const running = v.measuring ?? [];
    vitalBox.querySelectorAll('[data-measure]').forEach((b) => {
      const k = b.dataset.measure;
      const m = running.find((x) => x.k === k && isMine(x));
      const bar = b.querySelector('.vm-bar');
      b.classList.toggle('busy', !!m);
      b.disabled = !!m || v.evac?.state === 'pma' || ['walking', 'transport'].includes(v.evac?.state);
      if (m) {
        const p = t < m.start ? 0 : Math.min(1, (t - m.start) / (m.end - m.start));
        bar.style.width = `${(p * 100).toFixed(1)}%`;
        b.querySelector('.qty').textContent = t < m.start ? 'ensuite' : `${Math.max(0, Math.ceil((m.end - t) / 1000))} s`;
      } else {
        bar.style.width = '0';
        b.querySelector('.qty').textContent = `${durationMs(k) / 1000} s`;
      }
    });
    const others = running.filter((x) => !isMine(x)).map((x) => `<li class="muted">⏳ ${MEASURES[x.k].short} en cours (${x.by ?? 'équipe'})</li>`);
    const rows = [...(v.vitals ?? [])].reverse().slice(0, 10).map((r) =>
      `<li>${state.mpap ? '' : `<span class="t">${formatTime(r.t)}</span>`}${r.text}${r.by ? ` <span class="muted">(${r.by})</span>` : ''}</li>`);
    vitalList.innerHTML = [...others, ...rows].join('') || '<li class="muted">Aucune mesure</li>';
  }

  // ---------- MPAP : envoi au PMA et évolution à la demande ----------
  const pmaBtn = $('evac-pma');
  pmaBtn.addEventListener('click', () => evacAction('pma')());   // evacAction est défini plus bas
  const evoBox = $('mpap-evo');
  const evoNote = $('mpap-evo-note');
  const EVO_TIMES = [0, 5, 10, 20, 30];
  evoBox.innerHTML = EVO_TIMES.map((m) => `<button type="button" data-evo="${m}">${m ? `T+${m}` : 'Initial'}</button>`).join('');
  evoBox.addEventListener('click', (e) => {
    const b = e.target.closest('[data-evo]');
    if (!b || !current || !onEvoAt) return;
    const res = onEvoAt(current, Number(b.dataset.evo));
    evoNote.textContent = evoNote.title = res?.message ?? '';
    gcs.close();
    // ordinateur : l'aggravation s'affiche sur la carte ; le reste (« pas d'aggravation… ») passe en message
    if (modal.classList.contains('sac-carte')) { toast.textContent = current.evo.seenStage && !/^Stabilisée/.test(evoNote.title) ? '' : evoNote.title; toast.classList.remove('warn'); }
    refresh();
  });
  function refreshMpap(v) {
    if (!state.mpap) return;
    const has = v.evo.stages.length > 0;
    evoBox.querySelectorAll('[data-evo]').forEach((b) => {
      b.classList.toggle('on', Number(b.dataset.evo) === (v.mpapT ?? 0));
      b.disabled = !has;
    });
    if (!has) evoNote.textContent = 'Pas d\'évolution prévue pour cette victime.';
    evoBox.title = has ? '' : evoNote.textContent;
    const st = v.evac?.state ?? 'none';
    pmaBtn.disabled = st === 'pma' || v.status === 'DEAD';
    pmaBtn.textContent = st === 'pma' ? '🏥 Au PMA' : '🏥 Envoyer au PMA';
  }

  // ---------- vue de face / de dos (fiches générées) ----------
  const viewBtn = $('card-view-btn');
  const viewLabel = (v) => (v.cardView === 'dos' ? '↻ Voir de face' : '↻ Voir le dos');
  viewBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (!current || !onView) return;
    viewBtn.disabled = true;
    await onView(current);
    viewBtn.disabled = false;
    viewBtn.textContent = viewLabel(current);
  });

  /** La fiche a été redessinée (geste posé, vue changée) */
  function updateImage(v) {
    if (current !== v) return;
    img.src = v.src;
  }

  // ---------- évacuation ----------
  const evacStatus = $('evac-status');
  const evacWalk = $('evac-walk');
  const evacStretch = $('evac-stretcher');
  const evacCancel = $('evac-cancel');
  const evacPrio = $('evac-priority');
  const sinusBtn = $('sinus-btn');
  const sinusStatus = $('sinus-status');
  const poseBracelet = () => {
    if (!current || !onSinus) return;
    const res = onSinus(current.id);
    if (res) { toast.textContent = res.message; toast.classList.toggle('warn', !res.ok); }
    refresh();
  };
  sinusBtn.addEventListener('click', poseBracelet);
  const sac = createSac({ modal, fma: $('fma'), careBox, posBox, toast });
  const fma = createFMA($('fma'), { state, onTriage: (cat) => setTriage(cat), onSinus: onSinus ? poseBracelet : null, onMeasure: mesurer,
    onGarrot: () => {
      document.querySelector('.care-tabs [data-sec="fma"][aria-selected="true"]')?.click();     // téléphone : retour à la carte pour choisir la plaie
      careLocal('tourniquet');
    } });
  function refreshSinus(v) {
    if (!onSinus) { $('sinus-title').hidden = sinusStatus.hidden = sinusBtn.hidden = true; return; }
    const s = v.sinus;
    sinusStatus.textContent = s ? `🏷 ${s.num}${s.by ? ` (${s.by})` : ''}` : 'Pas encore de bracelet SINUS';
    sinusStatus.className = `evac-status ${s ? 's-sinus' : 's-nosinus'}`;
    sinusBtn.hidden = !!s;
  }
  const evacAction = (mode) => () => {
    if (!current || !onEvac) return;
    if (!current.sinus && onSinus && ['walk', 'stretcher', 'priority'].includes(mode) && !state.mpap) {
      // bracelet SINUS + FMA obligatoires avant l'évacuation : on le dit et on montre le bouton
      toast.textContent = SINUS_NEEDED;
      toast.classList.add('warn');
      for (const b of [sinusBtn, document.querySelector('#fma .fma-pose')]) if (b) { b.classList.remove('evac-blink'); void b.offsetWidth; b.classList.add('evac-blink'); }
      $('fma').scrollTo?.({ top: 0, behavior: 'smooth' });
      return;
    }
    if (!current.assignedTriage && ['walk', 'stretcher', 'priority', 'pma'].includes(mode) && !state.mpap) {
      // pas encore triée : on le dit, et on montre où trier
      toast.textContent = '⚠ Victime non triée : cliquez UD, UA, UR ou Impliqué sur la carte ou la FMA (touches 1 à 4) avant de l\'évacuer.';
      toast.classList.add('warn');
      hotspots.classList.remove('flash'); void hotspots.offsetWidth; hotspots.classList.add('flash');
      return;
    }
    const res = onEvac(current.id, mode);
    toast.textContent = res.message;
    toast.classList.toggle('warn', !res.ok);
    refresh();
  };
  evacWalk.addEventListener('click', evacAction('walk'));
  evacStretch.addEventListener('click', evacAction('stretcher'));
  evacCancel.addEventListener('click', evacAction('cancel'));
  evacPrio.addEventListener('click', () => evacAction(current?.evac?.priority ? 'unpriority' : 'priority')());

  // ---------- secouriste ----------
  const rescStatus = $('resc-status');
  const rescPost = $('resc-post');
  const rescFree = $('resc-free');
  const rescAction = (what) => () => {
    if (!current || !onRescuer) return;
    const res = onRescuer(current.id, what);
    toast.textContent = res.message;
    toast.classList.toggle('warn', !res.ok);
    refresh();
  };
  rescPost.addEventListener('click', rescAction('post'));
  rescFree.addEventListener('click', rescAction('free'));
  // sur la carte : une seule icône pour poster puis rappeler (personne de libre : le message dit pourquoi)
  const secouriste = $('secouriste');
  secouriste.addEventListener('click', () => rescAction(current && rescuers?.of(current) ? 'free' : 'post')());

  function refreshRescuer(v) {
    secouriste.hidden = !rescuers;
    if (!rescuers) return;
    const r = rescuers.of(v);
    const s = rescuers.summary();
    rescStatus.textContent = r
      ? `${r.id} (${r.org}) : ${r.mode}`
      : s.total ? `Secouristes libres : ${s.free} / ${s.total}` : `Aucun secouriste sur place${s.next ? ` · ${s.next.org} dans ${Math.ceil(s.next.inMs / 60000)} min` : ''}`;
    rescStatus.title = rescStatus.textContent;
    rescStatus.className = `evac-status ${r ? 's-pickup' : ''}`;
    rescPost.hidden = !!r;
    rescPost.disabled = !s.free || v.status === 'DEAD' || ['pma', 'transport', 'loading', 'walking'].includes(v.evac?.state);
    rescFree.hidden = !r;
    // icône de la carte : combien sont libres, dans combien de temps ils arrivent, ou ce que fait celui qui est posté
    const min = s.next ? Math.ceil(s.next.inMs / 60000) : 0;
    const non = !r && rescPost.disabled;
    secouriste.classList.toggle('fait', !!r);
    secouriste.classList.toggle('non', non);
    secouriste.setAttribute('aria-pressed', String(!!r));
    secouriste.children[1].textContent = !r ? 'Secouriste' : /compression/.test(r.mode) ? 'Comprime' : 'Surveille';
    secouriste.children[2].textContent = r ? '✓' : s.free ? s.free : !s.total && s.next ? `${min} min` : '0';
    secouriste.title = r ? `${rescStatus.title} · cliquer pour le rappeler`
      : non ? (s.total ? 'Aucun secouriste disponible pour cette victime' : rescStatus.title) : `Poster un secouriste auprès de la victime · ${rescStatus.title}`;
  }

  function refreshEvac(v) {
    if (!evac) return;
    const st = v.evac?.state ?? 'none';
    evacStatus.textContent = evac.statusText(v);
    evacStatus.title = evacStatus.textContent;
    // sur la carte, la place est comptée : même information en plus court (texte complet en info-bulle)
    if (modal.classList.contains('sac-carte')) {
      evacStatus.textContent = evacStatus.title.replace(/^En attente de brancardage \((.+?) dans la file\)/, '🚑 $1 dans la file')
        .replace(/ · premières équipes \(.*\) dans (.+)$/, ' · équipes dans $1').replace(' en route vers la victime', ' en route').replace(/ · équipe fatiguée.*$/, '').replace(' — ', ' : ');
    }
    evacStatus.className = `evac-status s-${st}`;
    const free = st === 'none';
    const untriaged = !v.assignedTriage;
    for (const b of [evacWalk, evacStretch]) {
      b.disabled = !free || v.status === 'DEAD';
      b.classList.toggle('needs-triage', untriaged && free);
      b.title = untriaged ? 'Triez la victime d\'abord (UD, UA, UR ou Impliqué)' : '';
    }
    // correction d'un mauvais clic : tant que la victime n'est pas partie
    evacCancel.hidden = !['queued', 'pickup', 'walking'].includes(st);
    evacCancel.textContent = st === 'walking' ? '↩ Rappeler la victime (annuler)' : st === 'pickup' ? '↩ Annuler (l\'équipe fait demi-tour)' : '↩ Annuler la demande de brancardage';
    // priorité : demandée ou retirée tant que l'équipe n'a pas chargé la victime
    const prio = !!v.evac?.priority;
    evacPrio.hidden = !['none', 'queued', 'pickup'].includes(st) || v.status === 'DEAD' || (st === 'pickup' && !prio);
    evacPrio.disabled = false;
    evacPrio.classList.toggle('needs-triage', untriaged);
    evacPrio.textContent = prio ? '⚡ Prioritaire · retirer' : '⚡ Brancardage prioritaire';
    evacPrio.title = prio ? 'Mauvais clic ? Retire la priorité (la demande reste dans la file)' : 'Passe devant la file ; une seule priorité en attente par équipe (la plus ancienne saute) ; une équipe en route ailleurs est détournée';
    evacPrio.classList.toggle('on', prio);
    // sur la carte (sous le choix de tri) : libellés courts, le geste habituel de ce tri mis en avant
    const marche = v.assignedTriage === 'GREEN';
    evacWalk.dataset.court = '🚶 À pied';
    evacStretch.dataset.court = '🚑 Brancardage';
    evacPrio.dataset.court = prio ? '⚡ Retirer' : '⚡ Prioritaire';
    evacCancel.dataset.court = '↩ Annuler';
    evacWalk.classList.toggle('principal', marche);
    evacStretch.classList.toggle('principal', !marche);
    $('evac-carte').classList.toggle('pret', free && !untriaged && needsEvac(v));
  }

  function showToast(res, key) {
    let msg = res.message;
    if (res.kind === 'impossible') msg = res.message; // toujours expliqué : c'est une impossibilité physique
    else if (CONFIG.immediateFeedback && res.kind) {
      const detail = current.actions[key]?.msg;
      msg = `${KIND_LABEL[res.kind] ?? ''} — ${res.message}${detail ? ' ' + detail : ''}`;
    }
    toast.textContent = msg;
    toast.classList.toggle('warn', !res.ok);
  }

  // ---------- rafraîchissement ----------
  function refresh() {
    if (!current) return;
    const v = current;

    const choice = v.assignedTriage;
    hsButtons.forEach((b) => b.classList.toggle('active', b.dataset.triage === choice));
    hotspots.classList.toggle('has-choice', !!choice);

    let tri = choice ? ` — ${TRIAGE[choice].short}` : '';
    if (choice && CONFIG.immediateFeedback) tri += ` (${JUDGE_LABEL[v.triageJudgement]})`;
    const dead = v.status === 'DEAD' ? ' — ✝ décédé' : '';
    title.textContent = `${v.id} · ${v.zoneLabel ?? v.zone}${tri}${dead}`;

    careButtons.forEach((b) => {
      const key = b.dataset.care;
      const item = CONFIG.items[key];
      const q = b.querySelector('.qty');
      if (item.group === 'position') {
        const on = v.position === key;
        q.textContent = on ? '✓' : '';
        b.classList.toggle('on', on);
        b.disabled = on;
      } else if (item.consumable === false) {
        q.textContent = v.care[key] ? '✓' : '';
        b.disabled = !!v.care[key];
      } else {
        const n = state.inventory[key] ?? 0;
        q.textContent = n > 0 ? `×${n}` : (item.note && !state.inventoryEver?.[key] ? 'à venir' : 'épuisé');
        if (item.note) b.title = item.note;
        q.classList.toggle('empty', n === 0);
        b.disabled = n === 0;
      }
    });

    done.innerHTML = v.careLog.length
      ? v.careLog.map((c) => {
          const cls = CONFIG.immediateFeedback ? `k-${c.kind}` : '';
          const it = CONFIG.items[c.action];
          const who = (c.by || c.who) ? ` <span class="muted">(${c.by ?? c.who})</span>` : '';
          const wm = c.w != null ? woundsOf(v)[c.w] : null;
          const where = wm ? ` <span class="muted">· ${woundLabel(wm).split(' · ')[1]}</span>` : '';
          const bs = v.status === 'DEAD' ? null : bleedOfCare(v, c);
          const bleed = bs ? ` <span class="bleed bleed-${bs}">${bs === 'stop' ? '✓' : bs === 'dry' ? '–' : '🩸'} ${BLEED_TEXT[bs]}</span>` : '';
          return `<li class="${cls}">${state.mpap ? '' : `<span class="t">${formatTime(c.t)}</span>`}${it.group === 'position' ? 'Position : ' + it.label.toLowerCase() : it.label}${where}${bleed}${who}</li>`;
        }).join('')
      : '<li class="muted">Aucun</li>';

    refreshSinus(v);
    const news = !popup.hidden || (popupDelay != null && hasNews(v));   // réévaluation à lire d'abord
    modal.classList.toggle('fma-ombre', lecture || news);
    fma.refresh(v, flip.dataset.side !== 'back' && !lecture && !news);
    sac.refresh(v, POS_ICON);
    gcs.refresh(v);
    refreshEvac(v);
    refreshVitals(v);
    renderSpots(v);
    refreshRescuer(v);
    refreshMpap(v);
    refreshSheet(v);

    const seen = v.evo.stages.slice(0, v.evo.seenStage);
    evoHistTitle.hidden = seen.length === 0;
    evoHist.innerHTML = seen
      .map((s) => `<li><span class="t">${formatTime(s.atMs)}</span>${s.tShow ?? s.text}<br><span class="muted">${s.pShow ?? s.params}</span></li>`)
      .join('');
  }

  // ---------- évolution complète par-dessus la fiche ----------
  const esSheet = $('evo-sheet');
  const esBody = $('es-body');
  const esShow = $('es-show');
  let esHidden = false;           // le joueur a demandé à revoir la fiche d'origine
  let esKey = '';
  $('es-hide').addEventListener('click', () => { esHidden = true; esKey = ''; refresh(); });
  esShow.addEventListener('click', () => { esHidden = false; esKey = ''; refresh(); });

  function refreshSheet(v) {
    const n = v.evo.seenStage;     // seules les évolutions déjà annoncées (la fenêtre de réévaluation annonce les nouvelles)
    esSheet.hidden = !n || esHidden;
    esShow.hidden = !n || !esHidden;
    const key = `${v.id}|${n}|${v.status}`;
    if (!n || key === esKey) return;
    esKey = key;
    const seen = v.evo.stages.slice(0, n);
    const cur = seen[n - 1];
    const dead = v.status === 'DEAD';
    esBody.innerHTML = `
      <div class="es-now ${dead ? 'dead' : ''}">
        <div class="es-t">${dead ? '✝ Décès constaté' : 'Maintenant'} · T+${formatTime(cur.atMs)}</div>
        <div class="es-text">${cur.tShow ?? cur.text}</div>
        ${cur.params ? `<div class="es-params">${cur.pShow ?? cur.params}</div>` : ''}
      </div>
      <ol class="es-steps">
        <li><span class="t">T+00:00</span>Fiche imprimée (état initial)</li>
        ${seen.slice(0, -1).map((st) => `<li><span class="t">T+${formatTime(st.atMs)}</span>${st.tShow ?? st.text}${st.params ? `<br><span class="p">${st.pShow ?? st.params}</span>` : ''}</li>`).join('')}
        <li class="cur"><span class="t">T+${formatTime(cur.atMs)}</span>${dead ? 'Décès' : 'État actuel (ci-dessus)'}</li>
      </ol>`;
  }

  // ---------- la carte d'abord ----------
  //  Au premier examen, la carte est seule éclairée, au centre. Elle glisse ensuite à gauche et la FMA
  //  se remplit : après CONFIG.lectureCarte secondes, au premier clic ou à la première touche.
  let lecture = false, lectureT = null;
  function debutLecture() {
    clearTimeout(lectureT);
    const f = $('fma');
    lecture = CONFIG.lectureCarte > 0 && !f.hidden && f.offsetWidth > 0 && getComputedStyle(f).position !== 'absolute' && !document.body.classList.contains('mobile');
    if (!lecture) return;
    modal.style.setProperty('--centre', `${Math.round(f.offsetWidth / 2)}px`);
    modal.classList.add('carte-dabord');
    refresh();
  }
  function finLecture(ms = 0) {
    if (!lecture) return;
    clearTimeout(lectureT);
    lectureT = setTimeout(() => {
      modal.classList.remove('carte-dabord');           // la carte rejoint sa place…
      lectureT = setTimeout(() => { lecture = false; if (current) refresh(); }, 1050);     // … puis la FMA s'éclaire et s'écrit
    }, ms);
  }
  function stopLecture() { clearTimeout(lectureT); lecture = false; modal.classList.remove('carte-dabord', 'fma-ombre'); }
  modal.addEventListener('pointerdown', (e) => { if (lecture && flip.dataset.side !== 'back' && !e.target.closest('#evo-popup')) finLecture(); }, true);
  addEventListener('keydown', (e) => { if (lecture && current && popup.hidden && flip.dataset.side !== 'back' && e.key !== 'Escape') finLecture(); }, true);

  // ---------- réévaluation ----------
  function hasNews(v) {
    return v.evo.stage > v.evo.seenStage;
  }

  function showEvolution() {
    popupDelay = null; // popupDelay sert de verrou pendant l'animation de retournement
    const v = current;
    if (!v || !hasNews(v)) return;
    const fresh = v.evo.stages.slice(v.evo.seenStage, v.evo.stage);
    const last = fresh[fresh.length - 1];
    $('evo-time').textContent = `T+${formatTime(last.atMs)}`;
    const deadBanner = v.status === 'DEAD' ? '<div class="evo-dead">✝ Décès constaté</div>' : '';
    const more = fresh.length > 1
      ? `<p class="muted small">${fresh.length} aggravations depuis la dernière évaluation.</p>` : '';
    $('evo-content').innerHTML = `${deadBanner}<p class="evo-text">${last.tShow ?? last.text}</p>`
      + (last.params ? `<div class="evo-params">${last.pShow ?? last.params}</div>` : '') + more;
    popup.hidden = false;
    clearTimeout(lectureT);              // le délai de lecture repart après « Compris »
    refresh();
  }

  function ackEvolution() {
    if (!current) return;
    current.evo.seenStage = current.evo.stage;
    popup.hidden = true;
    refresh();
    finLecture(CONFIG.lectureCarte * 1000);
  }
  $('evo-ok').addEventListener('click', ackEvolution);

  // ---------- retournement de la carte ----------
  //  En deux temps pour ne jamais dépendre de backface-visibility (mal gérée
  //  par certains navigateurs) : le verso seul pivote jusqu'à la tranche,
  //  puis le recto seul termine la rotation.
  let flipRun = null; // jeton : une nouvelle ouverture annule l'animation en cours
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function setFlip(deg, ms = 0, ease = 'linear') {
    flip.style.transition = ms ? `transform ${ms}ms ${ease}` : 'none';
    flip.style.transform = `rotateY(${deg}deg)`;
    if (!ms) void flip.offsetWidth; // applique immédiatement, sans animation
  }

  async function flipReveal(backSrc) {
    const run = (flipRun = {});
    back.src = backSrc;
    flip.dataset.side = 'back';          // seul le verso est visible
    setFlip(180);
    // le recto doit être décodé avant de commencer, sinon il "pop" en cours de route
    await Promise.all([img.decode?.(), back.decode?.()].map((p) => p?.catch(() => {})));
    await wait(220);
    if (run !== flipRun) return false;
    setFlip(90, 300, 'ease-in');         // verso → tranche
    await wait(300);
    if (run !== flipRun) return false;
    flip.dataset.side = 'front';         // bascule invisible : la carte est vue par la tranche
    setFlip(0, 420, 'cubic-bezier(.2,.8,.3,1)');
    await wait(420);
    return run === flipRun;
  }

  function showFront() {
    flipRun = null;
    back.removeAttribute('src');
    flip.dataset.side = 'front';
    setFlip(0);
  }

  // ---------- ouverture / fermeture ----------
  function open(victim, backSrc = null) {
    current = victim;
    pick = null; spotsKey = ''; closeWoundMenu();
    evoNote.textContent = '';
    viewBtn.hidden = !victim.entry || !onView;
    if (victim.entry) viewBtn.textContent = viewLabel(victim);
    esHidden = false;
    esKey = '';
    img.src = victim.src;
    popup.hidden = true;
    toast.textContent = '';
    clearTimeout(popupDelay);
    popupDelay = null;
    if (backSrc) {
      flip.dataset.side = 'back';        // avant affichage : aucune image du recto ne peut flasher
      setFlip(180);
    } else {
      showFront();
    }
    modal.hidden = false;
    stopLecture();
    refresh();
    if (backSrc) debutLecture();
    // la fiche imprimée = état initial ; s'il a changé depuis, on l'annonce par-dessus
    const news = hasNews(victim);
    if (backSrc) {
      if (news) popupDelay = 'flip'; // verrou : pas de réévaluation pendant le retournement
      flipReveal(backSrc).then((done) => {
        if (!done || current !== victim) return;
        spotsKey = ''; refresh();
        if (onRevealed?.(victim) === false) return; // false = la partie s'arrête (mode non autorisé)
        if (news) showEvolution();
        else finLecture(CONFIG.lectureCarte * 1000);
      });
    } else if (news) {
      popupDelay = setTimeout(showEvolution, 150);
    }
  }

  function close() {
    if (!current) return;
    stopBlink();
    flipRun = null;
    clearTimeout(popupDelay);
    popupDelay = null;
    if (!popup.hidden) current.evo.seenStage = current.evo.stage;
    modal.hidden = true;
    popup.hidden = true;
    pick = null; closeWoundMenu();
    stopLecture();
    sac.fermer();
    gcs.close();
    fma.close();
    img.removeAttribute('src');
    current = null;
    onClose?.();
  }

  // Fermeture demandée par le joueur : si aucune évacuation n'a été décidée, la partie
  // « Évacuation » clignote 1 s pour le signaler, puis la fiche se ferme quand même.
  // Un second clic pendant le clignotement ferme tout de suite.
  let blinkTimer = null;
  function needsEvac(v) {
    if (!evac || !v || v.decoy || v.status === 'DEAD') return false;
    if (v.assignedTriage === 'BLACK') return false;            // trié UD : pas d'évacuation à réclamer
    return (v.evac?.state ?? 'none') === 'none';
  }
  // apres : ordre donné sur le terrain, exécuté une fois la fiche fermée
  function requestClose(apres) {
    if (!current) return;
    if (blinkTimer || !needsEvac(current)) { stopBlink(); close(); apres?.(); return; }
    const els = [...document.querySelectorAll('#evac-carte, #victim-modal .care-sec[data-sec="evac"], #victim-modal .care-tabs [data-sec="evac"]')];
    els.forEach((el) => { el.classList.remove('evac-blink'); void el.offsetWidth; el.classList.add('evac-blink'); });
    blinkTimer = setTimeout(() => { stopBlink(); close(); apres?.(); }, 1000);
  }
  function stopBlink() {
    clearTimeout(blinkTimer); blinkTimer = null;
    document.querySelectorAll('#victim-modal .evac-blink').forEach((el) => el.classList.remove('evac-blink'));
  }

  // Appelé par la boucle de jeu : la victime peut s'aggraver sous nos yeux
  function tick() {
    if (!current) return;
    if (popup.hidden && hasNews(current) && !popupDelay) showEvolution();
    refresh();
  }

  function setTriage(cat) {
    if (!current) return;
    const r = onTriage(current.id, cat);
    if (r && r.ok === false && r.message) showToast(r);
    refresh();
  }

  hsButtons.forEach((b) => b.addEventListener('click', () => setTriage(b.dataset.triage)));
  $('modal-close').addEventListener('click', () => requestClose());
  modal.addEventListener('click', (e) => { if (e.target === modal) requestClose(); });
  addEventListener('keydown', (e) => {
    if (!current) return;
    if (e.key === 'Escape') {
      if (gcs.isOpen() && popup.hidden) { gcs.close(); return; }
      if (sac.ouvert() && !pick && wMenu.hidden && popup.hidden) { sac.fermer(); return; }
      if (pick || !wMenu.hidden) { endPick(); closeWoundMenu(); toast.textContent = ''; refresh(); return; }
      if (!popup.hidden) ackEvolution(); else requestClose();
      return;
    }
    if (e.key === 'Enter' && !popup.hidden) { ackEvolution(); return; }
    // touches dans l'ordre du cartouche : 1 UD, 2 UA, 3 UR, 4 Impliqué
    const k = { 1: 'BLACK', 2: 'RED', 3: 'YELLOW', 4: 'GREEN' }[e.key];
    if (k) setTriage(k);
  });

  return { open, close, quitter: requestClose, tick, updateImage, isOpen: () => current != null, current: () => current, toast: (res, key) => { showToast(res, key); refresh(); } };
}
