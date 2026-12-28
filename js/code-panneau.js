// ============================================================
//  « Codes d'accès » (éditeur des fiches, propriétaire seulement)
// ============================================================
//  Aucun code n'est écrit nulle part : data/keys.json contient la clé des fichiers,
//  chiffrée par chaque code. Changer un code refait seulement son entrée ; fiches,
//  corrections et brouillons ne bougent pas, et l'accès libre au jeu non plus.

import { CONFIG } from './config.js';
import { unlock, changeCodes, normalize, roleOf } from './secure.js';
import { loadGH, getFile, putFile } from './github.js';

const MIN = 8, MIN_TRAINER = 6;
let pending = null;   // dernier fichier téléchargé : le suivant repart de lui
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const PATH = CONFIG.access.keysSrc;
const sameKey = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** box : élément de dialogue ; key : clé des fichiers déjà ouverte ; onSetup : réglage du jeton GitHub */
export async function openCodeDialog({ box, key, onSetup }) {
  const cfg = await loadGH(key);
  let has = false;
  try { has = (pending ?? await (await fetch(PATH, { cache: 'no-cache' })).json()).entries.some((e) => roleOf(e) === 'formateur'); } catch { /* */ }
  box.innerHTML = `<form class="ed-dlg wide ed-code-form" autocomplete="off">
    <h3>🔑 Codes d'accès</h3>
    <p class="muted small">Le jeu reste libre : ces codes n'ouvrent que les fiches et la doctrine. Majuscules et minuscules sont équivalentes.</p>
    <label class="ed-field"><span>Votre code actuel</span><input name="cur" type="password" autocomplete="current-password" required /></label>
    <fieldset><legend>Votre code</legend>
      <p class="muted small">Tous les droits : corriger, publier, gérer les codes. Gardez-le pour vous.</p>
      <label class="ed-field"><span>Nouveau code <em>vide = inchangé · ${MIN} caractères au moins</em></span><input name="next" type="password" autocomplete="new-password" /></label>
      <label class="ed-field"><span>Encore une fois</span><input name="again" type="password" autocomplete="new-password" /></label>
    </fieldset>
    <fieldset><legend>Code formateur</legend>
      <p class="muted small">Voir les fiches et essayer des changements sur son propre navigateur, sans publier. ${has ? 'Un code formateur existe.' : 'Aucun code formateur pour l\'instant.'}</p>
      <label class="ed-field"><span>${has ? 'Nouveau code formateur' : 'Code formateur à créer'} <em>vide = inchangé · ${MIN_TRAINER} caractères au moins</em></span><input name="trainer" type="text" autocomplete="off" spellcheck="false" /></label>
      ${has ? '<label class="ed-chk"><input type="checkbox" name="drop" /> Supprimer le code formateur</label>' : ''}
    </fieldset>
    <label class="ed-chk"><input type="checkbox" name="show" /> Afficher mes codes</label>
    ${cfg ? `<p class="muted small">Envoi au dépôt <b>${esc(cfg.repo)}</b> · branche ${esc(cfg.branch)}</p>`
    : `<p class="small">Sans publication directe, vous téléchargez un fichier <code>keys.json</code> à mettre à la place de <code>${esc(PATH)}</code> dans le dossier du jeu. <button type="button" class="linkish" data-setup>Configurer la publication directe</button></p>`}
    <p class="ed-gh-msg" role="status" hidden></p>
    <div class="ed-dlg-actions">
      <button type="button" class="muted-btn" data-x>Fermer</button>
      ${cfg ? '<button type="submit" class="muted-btn" value="file">⬇ Télécharger</button><button type="submit" class="ed-primary" value="push">Enregistrer les codes</button>'
    : '<button type="submit" class="ed-primary" value="file">⬇ Télécharger keys.json</button>'}
    </div></form>`;
  box.hidden = false;
  const f = box.querySelector('form'), msg = box.querySelector('.ed-gh-msg');
  const say = (cls, text) => { msg.hidden = false; msg.className = `ed-gh-msg ${cls}`; msg.textContent = text; };
  f.cur.focus();
  f.show.onchange = () => ['cur', 'next', 'again'].forEach((n) => { f[n].type = f.show.checked ? 'text' : 'password'; });
  box.querySelector('[data-x]').onclick = () => { box.hidden = true; box.innerHTML = ''; };
  const setup = box.querySelector('[data-setup]');
  if (setup) setup.onclick = () => onSetup();

  f.onsubmit = async (e) => {
    e.preventDefault();
    const push = e.submitter?.value === 'push' || (!!cfg && !e.submitter);
    const cur = f.cur.value, mine = f.next.value.trim(), drop = !!f.drop?.checked;
    const trainer = drop ? null : f.trainer.value.trim();
    if (!mine && trainer === '') return say('bad', 'Rien à changer : saisissez un nouveau code.');
    if (mine && normalize(mine).length < MIN) return say('bad', `Votre nouveau code est trop court : ${MIN} caractères au moins.`);
    if (normalize(mine) !== normalize(f.again.value)) return say('bad', 'Les deux saisies de votre nouveau code ne sont pas identiques.');
    if (trainer && normalize(trainer).length < MIN_TRAINER) return say('bad', `Code formateur trop court : ${MIN_TRAINER} caractères au moins.`);
    const btns = [...f.querySelectorAll('[type=submit]')];
    btns.forEach((b) => { b.disabled = true; });
    say('', 'Vérification…');
    let done = false;
    try {
      // en publication directe, partir du fichier du dépôt : le site peut avoir une version de retard
      let doc;
      if (push) {
        const raw = await getFile(cfg, PATH);
        if (!raw) throw new Error(`${PATH} est introuvable dans le dépôt : vérifiez la publication directe.`);
        doc = JSON.parse(new TextDecoder().decode(raw));
      } else if (pending) doc = pending;
      else {
        const r = await fetch(PATH, { cache: 'no-cache' });
        if (!r.ok) throw new Error('Fichier des codes illisible.');
        doc = await r.json();
      }
      const res = await changeCodes(doc, cur, { mine, trainer });
      if (!res) throw new Error('Votre code actuel est incorrect.');
      // garde-fous avant de remplacer le fichier : bonne clé, et chaque code ouvre bien son propre accès
      if (!sameKey(res.key, key)) throw new Error('Le fichier des codes ne correspond pas à ces fiches : rien n\'a été changé.');
      for (const [code, role] of [[mine || cur, 'proprietaire'], [trainer, 'formateur']]) {
        if (!code) continue;
        const a = await unlock(res.doc, code);
        const twice = a && await unlock({ ...res.doc, entries: res.doc.entries.filter((_, i) => i !== a.index) }, code);
        if (a?.role !== role || twice || !sameKey(a.key, key)) throw new Error('Ce code sert déjà à un autre accès : choisissez-en un autre.');
      }
      const bytes = new TextEncoder().encode(JSON.stringify(res.doc, null, 1) + '\n');
      if (push) {
        await putFile(cfg, PATH, bytes, 'Changement des codes d\'accès');
        say('ok', 'C\'est enregistré. Le changement sera en ligne d\'ici quelques minutes ; d\'ici là, les anciens codes marchent encore. Notez bien les nouveaux.');
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/json' }));
        a.download = 'keys.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        pending = res.doc;
        say('ok', `Fichier téléchargé. Les codes changeront quand il aura remplacé ${PATH}. Notez bien les nouveaux.`);
      }
      done = true;
      f.reset(); f.show.onchange();
    } catch (err) { say('bad', err.message || 'Changement impossible.'); }
    btns.forEach((b) => { b.disabled = done && push; });
  };
}
