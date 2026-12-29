// ============================================================
//  Panneau « Doctrine de tri » (éditeur des fiches)
// ============================================================
//  Une règle = toutes les fiches d'une même situation, sur toutes les cartes.
//  Modifier le tri d'une règle le change partout : tri attendu, bilan, équipes autonomes.
//  Les changements restent dans ce navigateur (brouillon) jusqu'à « Publier »,
//  qui écrit data/doctrine.json dans le dépôt (ou le télécharge).

import { doctrine, setDoctrine, loadPublishedDoctrine, loadDoctrineDraft, saveDoctrineDraft, dropDoctrineDraft, valid, GCS_BASE, gcsCombos, gcsDetail } from './doctrine.js';
import { GRILLE } from './gcs.js';
import { loadGH, putFile } from './github.js';

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const TRI = [['BLACK', 'UD'], ['RED', 'UA'], ['YELLOW', 'UR'], ['GREEN', 'Impliqué']];
const L = Object.fromEntries(TRI);
const triText = (r) => L[r.tri] + (r.accepte.length ? ` (${r.accepte.map((c) => L[c]).join(', ')} accepté)` : '');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/**
 * box : élément de dialogue ; key : clé des fichiers (jeton GitHub chiffré) ;
 * counts : Map(règle → { total, detail }) ; onSetup : réglage du jeton ; onClose(changé)
 */
export async function openDoctrine({ box, key, counts, onSetup, onClose, focus = null, canPublish = true }) {
  const pub = (await loadPublishedDoctrine()) ?? doctrine();
  let cur = clone(loadDoctrineDraft() ?? pub);
  const start = JSON.stringify([cur.regles, cur.gcs]);
  let query = '', sent = false;
  const opened = new Set(focus ? [focus] : []);
  const pubRule = (id) => pub.regles.find((r) => r.id === id);
  const content = (d) => ({ sources: d.sources, regles: d.regles, gcs: d.gcs ?? {} });
  const isDraft = () => !same(content(cur), content(pub));
  const changes = () => cur.regles.filter((r) => !same(r, pubRule(r.id)));

  const evm = ([e, v, m]) => `E${e} V${v} M${m}`;
  const totaux = Object.keys(GCS_BASE).map(Number).sort((a, b) => b - a);
  const gcsChanges = () => totaux.filter((n) => !same(gcsDetail(n, cur), gcsDetail(n, pub)));

  /** Résumé automatique, repris dans l'historique */
  const summary = () => [...changes().map((r) => {
    const p = pubRule(r.id);
    return p && triText(p) !== triText(r) ? `${r.titre} : ${triText(p)} → ${triText(r)}` : `${r.titre} : texte ou source`;
  }), ...gcsChanges().map((n) => `GCS ${n} : ${evm(gcsDetail(n, pub))} → ${evm(gcsDetail(n, cur))}`)].join(' ; ') || 'Sources mises à jour';

  function save() {
    sent = false;
    if (isDraft()) saveDoctrineDraft({ ...cur, base: pub.version }); else dropDoctrineDraft();
    setDoctrine(cur);
    status();
  }

  box.innerHTML = `<div class="ed-dlg doc">
    <h3>⚖ Doctrine de tri <span class="doc-status"></span></h3>
    <p class="muted small">Une règle vaut pour <b>toutes les fiches</b> de cette situation, sur toutes les cartes. Quand une recommandation change, modifiez la règle : le tri attendu, le bilan et les autres équipes suivent.</p>
    ${loadDoctrineDraft()?.base < pub.version ? '<p class="ed-gh-msg bad">Une version plus récente a été publiée depuis votre brouillon : abandonnez-le pour la récupérer, ou publiez pour la remplacer.</p>' : ''}
    <details class="ed-adv doc-gcs"><summary>Score de Glasgow : détail E, V, M de chaque total</summary>
      <p class="muted small">Sert quand une aggravation ne donne que le total : c'est ce que coche la grille du GCS, et ce que décrit le mode réel. Une fiche qui donne son propre détail le garde.</p>
      <div class="gcs-reglage"></div></details>
    <input type="search" class="doc-q" placeholder="Rechercher une situation : garrot, brûlure, œil…" />
    <div class="doc-list"></div>
    <details class="ed-adv doc-src"><summary>Textes de référence (${cur.sources.length})</summary><div class="doc-sources"></div></details>
    <details class="ed-adv"><summary>Historique</summary><ul class="doc-hist">${[...(pub.historique ?? [])].reverse().map((h) => `<li><b>${esc(h.date)}</b> ${esc(h.texte)}</li>`).join('')}</ul></details>
    <div class="doc-pub" hidden></div>
    <div class="ed-dlg-actions">
      <button type="button" class="muted-btn" data-drop hidden>Abandonner le brouillon</button>
      <button type="button" class="muted-btn" data-x>Fermer</button>
      <button type="button" class="ed-primary" data-publish ${canPublish ? '' : 'hidden'}>⬆ Publier la doctrine…</button>
    </div></div>`;
  box.hidden = false;
  const $ = (s) => box.querySelector(s);

  function status() {
    const n = changes().length, g = gcsChanges().length, d = isDraft();
    const quoi = [n || !g ? `${n} règle${n > 1 ? 's' : ''} modifiée${n > 1 ? 's' : ''}` : '', g ? `${g} détail${g > 1 ? 's' : ''} du GCS` : ''].filter(Boolean).join(', ');
    const el = $('.doc-status');
    el.className = `doc-status ed-status ${sent ? 'ok' : d ? 'draft' : 'ok'}`;
    el.textContent = sent ? '✓ Publiée · en ligne d\'ici 1 à 2 minutes' : d ? `● Brouillon · ${quoi} · actif ici, non publié` : `✓ Version publiée du ${pub.maj ?? '?'}`;
    $('[data-publish]').disabled = !d || sent;
    $('[data-drop]').hidden = !d;
  }

  const srcName = (id) => cur.sources.find((s) => s.id === id)?.titre ?? id;
  function row(r) {
    const c = counts.get(r.id);
    const mod = !same(r, pubRule(r.id));
    return `<details class="doc-rule" data-id="${esc(r.id)}" ${opened.has(r.id) ? 'open' : ''}>
      <summary><span class="tag t-${r.tri}">${L[r.tri]}</span><b>${esc(r.titre)}</b>${mod ? '<span class="ed-mod" title="Modifiée">✎</span>' : ''}
        <small class="muted" title="${esc(c?.detail ?? '')}">${c?.total ?? 0} fiche${(c?.total ?? 0) > 1 ? 's' : ''}</small></summary>
      <div class="doc-body">
        <div class="ed-field"><span>Tri attendu</span><div class="ed-seg">${TRI.map(([t, l]) => `<button type="button" data-tri="${t}" class="t-${t} ${r.tri === t ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="ed-field"><span>Aussi accepté <em>compté « défendable » au bilan</em></span><div class="ed-checks">${TRI.filter(([t]) => t !== r.tri).map(([t, l]) => `<label class="ed-chk"><input type="checkbox" data-acc="${t}" ${r.accepte.includes(t) ? 'checked' : ''} /><span class="dot t-${t}"></span>${l}</label>`).join('')}</div></div>
        <label class="ed-field"><span>Explication <em>affichée au bilan quand la règle change le tri d'origine d'une fiche</em></span><textarea rows="2" data-k="pourquoi">${esc(r.pourquoi)}</textarea></label>
        <div class="ed-field"><span>Textes de référence</span><div class="ed-checks col">${cur.sources.map((s) => `<label class="ed-chk"><input type="checkbox" data-src="${esc(s.id)}" ${r.sources?.includes(s.id) ? 'checked' : ''} />${esc(s.titre)} <em class="muted">${esc(String(s.date).slice(0, 4))}</em></label>`).join('')}</div></div>
        <label class="ed-field"><span>Note pour le formateur</span><textarea rows="2" data-k="note">${esc(r.note ?? '')}</textarea></label>
        <p class="muted small">${esc(c?.detail ?? 'Aucune fiche rattachée.')}</p>
        ${mod && pubRule(r.id) ? '<button type="button" class="linkish" data-back>↺ Revenir à la règle publiée</button>' : ''}
      </div></details>`;
  }
  function list() {
    const q = query.trim().toLowerCase();
    const rows = cur.regles.filter((r) => !q || [r.titre, r.pourquoi, r.note, ...(r.sources ?? []).map(srcName)].join(' ').toLowerCase().includes(q));
    $('.doc-list').innerHTML = rows.map(row).join('') || '<p class="muted">Aucune règle.</p>';
  }
  const refresh = (r) => { const el = box.querySelector(`.doc-rule[data-id="${r.id}"]`); if (el) { opened.add(r.id); el.outerHTML = row(r); } };
  const ruleOf = (el) => cur.regles.find((r) => r.id === el.closest('.doc-rule')?.dataset.id);

  $('.doc-list').addEventListener('toggle', (e) => {
    const id = e.target.dataset?.id;
    if (id) e.target.open ? opened.add(id) : opened.delete(id);
  }, true);
  $('.doc-list').addEventListener('click', (e) => {
    const r = ruleOf(e.target);
    if (!r) return;
    const t = e.target.closest('[data-tri]')?.dataset.tri;
    if (t && t !== r.tri) {
      const old = r.tri;
      r.tri = t;
      r.accepte = r.accepte.filter((c) => c !== t);
      // texte resté celui de l'ancien tri : à relire
      const p = pubRule(r.id);
      if (p && r.pourquoi === p.pourquoi && r.tri !== p.tri) r.pourquoi = `${r.titre} : ${L[t]} (doctrine modifiée, auparavant ${L[old]}).`;
      else if (p && r.tri === p.tri) { r.pourquoi = p.pourquoi; r.accepte = clone(p.accepte); }
      save(); refresh(r);
    }
    if (e.target.closest('[data-back]')) { Object.keys(r).forEach((k) => delete r[k]); Object.assign(r, clone(pubRule(e.target.closest('.doc-rule').dataset.id))); save(); refresh(r); }
  });
  $('.doc-list').addEventListener('input', (e) => {
    const r = ruleOf(e.target), k = e.target.dataset.k;
    if (!r) return;
    if (k) { if (e.target.value || k === 'pourquoi') r[k] = e.target.value; else delete r[k]; }
    else if (e.target.dataset.acc) r.accepte = TRI.map(([c]) => c).filter((c) => (c === e.target.dataset.acc ? e.target.checked : r.accepte.includes(c)));
    else if (e.target.dataset.src) r.sources = cur.sources.map((s) => s.id).filter((s) => (s === e.target.dataset.src ? e.target.checked : r.sources?.includes(s)));
    else return;
    save();
  });
  $('.doc-q').oninput = (e) => { query = e.target.value; list(); };

  // ---------- score de Glasgow ----------
  function glasgow() {
    const mots = (c) => GRILLE.map(([, , lignes], i) => lignes.find(([n]) => n === c[i])[1].replace(/ \(.*/, '').toLowerCase());
    box.querySelector('.gcs-reglage').innerHTML = totaux.map((n) => {
      const c = gcsDetail(n, cur), [y, v, m] = mots(c), mod = !same(c, GCS_BASE[n]), choix = gcsCombos(n);
      return `<div class="gcs-r"><b>${n}</b><select data-gcs="${n}" aria-label="Détail du GCS ${n}" ${choix.length < 2 ? 'disabled' : ''}>${choix.map((x) => `<option value="${x}" ${same(x, c) ? 'selected' : ''}>${evm(x)}</option>`).join('')}</select>
        <span class="muted small">Yeux : ${y} · Voix : ${v} · Motricité : ${m}</span>${mod ? `<button type="button" class="linkish" data-gcs-base="${n}">↺ ${evm(GCS_BASE[n])}</button>` : ''}</div>`;
    }).join('');
  }
  function reglerGCS(n, c) {
    const g = { ...cur.gcs, [n]: c };
    for (const k in g) if (same(g[k], GCS_BASE[k])) delete g[k];      // seuls les totaux modifiés sont gardés
    if (Object.keys(g).length) cur.gcs = g; else delete cur.gcs;
    save(); glasgow();
  }
  $('.gcs-reglage').addEventListener('change', (e) => { const n = e.target.dataset.gcs; if (n) { reglerGCS(n, e.target.value.split(',').map(Number)); box.querySelector(`[data-gcs="${n}"]`)?.focus(); } });
  $('.gcs-reglage').addEventListener('click', (e) => { const n = e.target.dataset.gcsBase; if (n) reglerGCS(n, GCS_BASE[n]); });

  // ---------- textes de référence ----------
  function sources() {
    $('.doc-sources').innerHTML = cur.sources.map((s, i) => `<div class="doc-s" data-i="${i}">
      <input data-s="titre" value="${esc(s.titre)}" placeholder="Titre du texte" aria-label="Titre" />
      <input data-s="organisme" value="${esc(s.organisme)}" placeholder="Organisme" aria-label="Organisme" />
      <input data-s="date" value="${esc(s.date)}" placeholder="2027 ou 2027-03-01" aria-label="Date" />
      <input data-s="url" value="${esc(s.url)}" placeholder="https://…" aria-label="Adresse" />
      ${/^https?:\/\//.test(s.url) ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">Ouvrir</a>` : '<span></span>'}</div>`).join('')
      + '<button type="button" class="linkish" data-add>+ Ajouter un texte (nouvelle recommandation)</button>';
  }
  $('.doc-sources').addEventListener('input', (e) => {
    const s = cur.sources[e.target.closest('.doc-s')?.dataset.i];
    if (s) { s[e.target.dataset.s] = e.target.value; save(); }
  });
  $('.doc-sources').addEventListener('change', () => list());
  $('.doc-sources').addEventListener('click', (e) => {
    if (!e.target.closest('[data-add]')) return;
    let n = cur.sources.length + 1;
    while (cur.sources.some((s) => s.id === `texte${n}`)) n++;
    cur.sources.push({ id: `texte${n}`, titre: '', organisme: '', date: today().slice(0, 4), url: '' });
    save(); sources(); list();
    box.querySelector('.doc-s:last-of-type input')?.focus();
  });

  // ---------- publier ----------
  const fileOf = (texte) => {
    const { base, envoi, ...d } = cur;
    return { ...d, version: (pub.version ?? 0) + 1, maj: today(), historique: [...(pub.historique ?? []), { date: today(), texte }] };
  };
  const bytesOf = (d) => new TextEncoder().encode(JSON.stringify(d, null, 1) + '\n');
  $('[data-publish]').onclick = async () => {
    const cfg = await loadGH(key);
    const p = $('.doc-pub');
    p.hidden = false;
    p.innerHTML = `<div class="ed-gh">
      <label class="ed-field"><span>Résumé du changement <em>gardé dans l'historique</em></span><textarea rows="2" data-sum>${esc(summary())}</textarea></label>
      ${cfg ? `<button type="button" class="ed-primary" data-push>🚀 Publier sur GitHub</button><p class="muted small">Dépôt <b>${esc(cfg.repo)}</b> · branche ${esc(cfg.branch)}</p>`
    : '<p class="small">Publication en un clic : <button type="button" class="linkish" data-setup>configurer la publication directe</button> (une seule fois). Sinon, téléchargez le fichier et remplacez <code>data/doctrine.json</code> dans le dossier du jeu.</p>'}
      <button type="button" class="linkish" data-dl>⬇ Télécharger doctrine.json</button>
      <p class="ed-gh-msg" hidden></p></div>`;
    p.scrollIntoView({ block: 'nearest' });
    const text = () => p.querySelector('[data-sum]').value.trim() || summary();
    p.querySelector('[data-dl]').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([bytesOf(fileOf(text()))], { type: 'application/json' }));
      a.download = 'doctrine.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    const setup = p.querySelector('[data-setup]');
    if (setup) setup.onclick = () => onSetup();
    const push = p.querySelector('[data-push]');
    if (push) push.onclick = async () => {
      const msg = p.querySelector('.ed-gh-msg');
      push.disabled = true; push.textContent = 'Envoi en cours…'; msg.hidden = true;
      try {
        const d = fileOf(text());
        if (!valid(d)) throw new Error('Doctrine incomplète.');
        await putFile(cfg, 'data/doctrine.json', bytesOf(d), `Doctrine de tri : ${text()}`.slice(0, 200));
        saveDoctrineDraft({ ...cur, base: pub.version, envoi: d.version });
        sent = true; status();       // le brouillon reste actif jusqu'à ce que le site serve la nouvelle version
        push.textContent = '✓ Publiée';
        msg.hidden = false; msg.className = 'ed-gh-msg ok'; msg.textContent = 'Envoyée. Le site sera à jour d\'ici 1 à 2 minutes.';
      } catch (err) {
        push.disabled = false; push.textContent = '🚀 Réessayer';
        msg.hidden = false; msg.className = 'ed-gh-msg bad'; msg.textContent = err.message || 'Publication impossible.';
      }
    };
  };
  let sure = false;
  $('[data-drop]').onclick = (e) => {
    if (!sure) { sure = true; e.target.textContent = 'Confirmer l\'abandon'; return; }
    sure = false; e.target.textContent = 'Abandonner le brouillon';
    cur = clone(pub); save(); list(); sources(); glasgow(); $('.doc-pub').hidden = true;
  };
  $('[data-x]').onclick = () => { box.hidden = true; box.innerHTML = ''; onClose(JSON.stringify([cur.regles, cur.gcs]) !== start); };

  list(); sources(); glasgow(); status();
  if (focus) box.querySelector(`.doc-rule[data-id="${focus}"]`)?.scrollIntoView({ block: 'center' });
}
