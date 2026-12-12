// ============================================================
//  Téléphone : barre du haut + tableau de bord repliable
// ============================================================
//  Sur un petit écran tactile, le tableau de bord (2 colonnes à droite)
//  couvrirait tout le plan. On ajoute la classe body.mobile : le tableau
//  devient un panneau qui s'ouvre à la demande (☰), et une barre en haut
//  garde le chrono et remplace les raccourcis clavier par des boutons.
//  Sur ordinateur, rien ne change.

const QUERY = '(pointer: coarse) and (max-width: 950px), (pointer: coarse) and (max-height: 540px)';

// les raccourcis du jeu écoutent le clavier : un bouton envoie la même touche
const press = (key) => dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

export function setupMobile() {
  const mq = matchMedia(QUERY);
  const apply = () => document.body.classList.toggle('mobile', mq.matches);
  apply();
  mq.addEventListener?.('change', apply);

  const bar = document.getElementById('mob-bar');
  const hud = document.getElementById('hud');
  if (!bar || !hud) return;

  // deux panneaux : le sac (matériel, évacuation, équipes) et la radio (bilan UD / UA / UR / impliqués)
  const panel = () => document.body.dataset.panel || '';
  const setPanel = (name) => {
    if (name) document.body.dataset.panel = name; else delete document.body.dataset.panel;
    document.body.classList.toggle('hud-open', !!name);
    for (const b of bar.querySelectorAll('[aria-expanded]')) b.setAttribute('aria-expanded', String(b.dataset.mob === name));
  };
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-mob]');
    if (!b) return;
    const act = b.dataset.mob;
    if (act === 'hud') setPanel(panel() === 'bag' ? null : 'bag');
    else if (act === 'radio') setPanel(panel() === 'radio' ? null : 'radio');
    else if (act === 'fs') (isFs() ? exitFs() : enterFs());
    else if (act === 'debrief') { setPanel(null); document.getElementById('hud-debrief')?.click(); }
    else { if (act !== 'm') setPanel(null); press(act); }            // f, c, h, m
  });
  document.getElementById('hud-close-mob')?.addEventListener('click', () => setPanel(null));
  // toucher le plan referme la radio (petit menu), pas le sac
  document.getElementById('board')?.addEventListener('pointerdown', () => { if (panel() === 'radio') setPanel(null); });
  // une fiche qui s'ouvre referme le panneau (sinon il la masque en partie) et s'ouvre en grand, gestes repliés
  const vm = document.getElementById('victim-modal');
  const careToggle = document.getElementById('care-toggle');
  const setCare = (open) => { vm.classList.toggle('care-open', open); careToggle?.setAttribute('aria-expanded', String(open)); };
  if (vm) new MutationObserver(() => { if (!vm.hidden) { setPanel(null); setCare(false); } }).observe(vm, { attributes: true, attributeFilter: ['hidden'] });
  careToggle?.addEventListener('click', () => setCare(true));
  document.getElementById('care-close-mob')?.addEventListener('click', () => setCare(false));

  // plein écran : bouton ⛶, et automatiquement au lancement d'une partie sur téléphone
  const root = document.documentElement;
  const fsOk = !!(root.requestFullscreen || root.webkitRequestFullscreen);
  const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const enterFs = () => {
    if (!fsOk || isFs()) return;
    try { (root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen())?.catch?.(() => {}); } catch { /* refusé */ }
  };
  const exitFs = () => { try { (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)?.catch?.(() => {}); } catch { /* déjà sorti */ } };
  const fsBtn = bar.querySelector('[data-mob="fs"]');
  if (fsBtn) {
    fsBtn.hidden = !fsOk;
    const syncFs = () => { fsBtn.textContent = isFs() ? '🗗' : '⛶'; fsBtn.title = isFs() ? 'Quitter le plein écran' : 'Plein écran'; };
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    syncFs();
  }
  document.getElementById('menu-form')?.addEventListener('submit', () => { if (document.body.classList.contains('mobile')) enterFs(); }, true);

  // chrono recopié dans la barre ; pastille « non triées » sur la radio
  const clock = document.getElementById('hud-clock');
  const tri = document.getElementById('hud-triage');
  const mClock = bar.querySelector('.mob-clock');
  const badge = bar.querySelector('.mob-badge');
  const sync = () => {
    if (clock) mClock.textContent = clock.textContent;
    if (tri) {
      const row = [...tri.querySelectorAll('li')].find((li) => /non tri/i.test(li.textContent));
      const n = row?.textContent.match(/(\d+)\s*$/)?.[1];
      badge.hidden = !n || n === '0';
      badge.textContent = n ?? '';
      badge.title = n ? `${n} non triée${n === '1' ? '' : 's'}` : '';
    }
  };
  const mo = new MutationObserver(sync);
  if (clock) mo.observe(clock, { childList: true, characterData: true, subtree: true });
  if (tri) mo.observe(tri, { childList: true, characterData: true, subtree: true });
  sync();
}
