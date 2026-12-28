// ============================================================
//  « Changer le code » (éditeur des fiches)
// ============================================================
//  Le code n'est écrit nulle part : data/keys.json contient la clé des fichiers,
//  chiffrée par le code. Changer de code refait seulement cette entrée ; fiches,
//  corrections et brouillons ne bougent pas, et l'accès libre au jeu non plus.

import { CONFIG } from './config.js';
import { unlock, changeCode, normalize } from './secure.js';
import { loadGH, getFile, putFile } from './github.js';

const MIN = 8;
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const PATH = CONFIG.access.keysSrc;
const sameKey = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** box : élément de dialogue ; key : clé des fichiers déjà ouverte ; onSetup : réglage du jeton GitHub */
export async function openCodeDialog({ box, key, onSetup }) {
  const cfg = await loadGH(key);
  box.innerHTML = `<form class="ed-dlg ed-code-form" autocomplete="off">
    <h3>🔑 Changer le code formateur</h3>
    <p class="muted small">Ce code ouvre les fiches victimes et la doctrine de tri. Le jeu, lui, reste libre.</p>
    <label class="ed-field"><span>Code actuel</span><input name="cur" type="password" autocomplete="current-password" required /></label>
    <label class="ed-field"><span>Nouveau code <em>${MIN} caractères au moins ; majuscules et minuscules sont équivalentes</em></span><input name="next" type="password" autocomplete="new-password" required /></label>
    <label class="ed-field"><span>Nouveau code, encore une fois</span><input name="again" type="password" autocomplete="new-password" required /></label>
    <label class="ed-chk"><input type="checkbox" name="show" /> Afficher les codes</label>
    ${cfg ? `<p class="muted small">Envoi au dépôt <b>${esc(cfg.repo)}</b> · branche ${esc(cfg.branch)}</p>`
    : `<p class="small">Sans publication directe, vous téléchargez un fichier <code>keys.json</code> à mettre à la place de <code>${esc(PATH)}</code> dans le dossier du jeu. <button type="button" class="linkish" data-setup>Configurer la publication directe</button></p>`}
    <p class="ed-gh-msg" role="status" hidden></p>
    <div class="ed-dlg-actions">
      <button type="button" class="muted-btn" data-x>Fermer</button>
      ${cfg ? '<button type="submit" class="muted-btn" value="file">⬇ Télécharger</button><button type="submit" class="ed-primary" value="push">Changer le code</button>'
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
    const cur = f.cur.value, next = f.next.value;
    if (normalize(next).length < MIN) return say('bad', `Nouveau code trop court : ${MIN} caractères au moins.`);
    if (normalize(next) !== normalize(f.again.value)) return say('bad', 'Les deux nouveaux codes ne sont pas identiques.');
    if (CONFIG.access.openCode && normalize(cur) === normalize(CONFIG.access.openCode)) return say('bad', 'Code actuel incorrect.');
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
      } else {
        const r = await fetch(PATH, { cache: 'no-cache' });
        if (!r.ok) throw new Error('Fichier des codes illisible.');
        doc = await r.json();
      }
      const res = await changeCode(doc, cur, next);
      if (!res) throw new Error('Code actuel incorrect.');
      if (await unlock(doc, next)) throw new Error('Ce code est déjà utilisé : choisissez-en un autre.');
      // garde-fous : bonne clé, et nouveau fichier réellement utilisable avant de remplacer l'ancien
      const back = await unlock(res.doc, next);
      if (!sameKey(res.key, key) || !back || !sameKey(back.key, key)) throw new Error('Le fichier des codes ne correspond pas à ces fiches : rien n\'a été changé.');
      const bytes = new TextEncoder().encode(JSON.stringify(res.doc, null, 1) + '\n');
      if (push) {
        await putFile(cfg, PATH, bytes, 'Changement du code formateur');
        say('ok', 'Code changé. Le nouveau code fonctionnera d\'ici quelques minutes ; l\'ancien marche encore jusque-là. Notez bien le nouveau.');
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/json' }));
        a.download = 'keys.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        say('ok', `Fichier téléchargé. Le code changera quand il aura remplacé ${PATH}. Notez bien le nouveau code.`);
      }
      done = true;
      f.reset(); f.show.onchange();
    } catch (err) { say('bad', err.message || 'Changement impossible.'); }
    btns.forEach((b) => { b.disabled = done && push; });
  };
}
