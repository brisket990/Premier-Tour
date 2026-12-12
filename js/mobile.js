// ============================================================
//  Téléphone : barre du haut, menus du terrain, fiche en grand
// ============================================================
//  Sur un petit écran tactile (body.mobile) :
//  - une barre en haut : sac, évacuation, équipes, radio (bilan de tri),
//    chrono, vue d'ensemble, recentrer, et un menu « ⋮ » pour le reste ;
//  - chaque bouton ouvre un petit panneau qui ne montre que sa partie du
//    tableau de bord (le tableau de l'ordinateur, réutilisé tel quel) ;
//  - la fiche victime s'ouvre en grand, avec des onglets en bas : gestes,
//    position, constantes, évacuation ;
//  - plein écran au lancement d'une partie.
//  Sur ordinateur, rien ne change.

const QUERY = '(pointer: coarse) and (max-width: 950px), (pointer: coarse) and (max-height: 540px)';

// les raccourcis du jeu écoutent le clavier : un bouton envoie la même touche
const press = (key) => dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
const PANELS = ['bag', 'evac', 'teams', 'radio', 'more'];

export function setupMobile() {
  const mq = matchMedia(QUERY);
  const isMobile = () => mq.matches;
  const apply = () => document.body.classList.toggle('mobile', mq.matches);
  apply();
  mq.addEventListener?.('change', apply);

  const bar = document.getElementById('mob-bar');
  const more = document.getElementById('mob-more');
  if (!bar) return;

  // ---------- panneaux du terrain ----------
  const panel = () => document.body.dataset.panel || '';
  const setPanel = (name) => {
    if (name) document.body.dataset.panel = name; else delete document.body.dataset.panel;
    document.body.classList.toggle('hud-open', !!name && name !== 'more');
    if (more) more.hidden = name !== 'more';
    for (const b of bar.querySelectorAll('[data-mob]')) if (PANELS.includes(b.dataset.mob)) b.setAttribute('aria-expanded', String(b.dataset.mob === name));
  };

  // ---------- plein écran ----------
  const root = document.documentElement;
  const fsOk = !!(root.requestFullscreen || root.webkitRequestFullscreen);
  const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const enterFs = () => {
    if (!fsOk || isFs()) return;
    try { (root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen())?.catch?.(() => {}); } catch { /* refusé */ }
  };
  const exitFs = () => { try { (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)?.catch?.(() => {}); } catch { /* déjà sorti */ } };
  const fsBtn = more?.querySelector('[data-mob="fs"]');
  if (fsBtn) {
    fsBtn.hidden = !fsOk;
    const syncFs = () => { fsBtn.textContent = isFs() ? '🗗 Quitter le plein écran' : '⛶ Plein écran'; };
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    syncFs();
  }
  document.getElementById('menu-form')?.addEventListener('submit', () => { if (isMobile()) enterFs(); }, true);

  const act = (a) => {
    if (PANELS.includes(a)) return setPanel(panel() === a ? null : a);
    setPanel(null);
    if (a === 'view') return;                         // bascule gérée par figures.js
    if (a === 'fs') isFs() ? exitFs() : enterFs();
    else if (a === 'debrief') document.getElementById('hud-debrief')?.click();
    else if (a === 'menu') document.querySelector('#hud .menu-back')?.click();
    else press(a);                                     // f, c, h, m
  };
  for (const box of [bar, more]) box?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-mob]');
    if (b) act(b.dataset.mob);
  });
  // toucher le plan referme le panneau ouvert
  document.getElementById('board')?.addEventListener('pointerdown', () => { if (panel()) setPanel(null); });

  // ---------- chrono et pastilles recopiés dans la barre ----------
  const clock = document.getElementById('hud-clock');
  const tri = document.getElementById('hud-triage');
  const evac = document.getElementById('hud-evac');
  const mClock = bar.querySelector('.mob-clock');
  const countIn = (list, re) => {
    const row = [...(list?.querySelectorAll('li') ?? [])].find((li) => re.test(li.textContent));
    return row?.textContent.match(/(\d+)\s*$/)?.[1] ?? null;
  };
  const badge = (name, n, title) => {
    const el = bar.querySelector(`[data-badge="${name}"]`);
    if (!el) return;
    el.hidden = !n || n === '0';
    el.textContent = n ?? '';
    el.title = title;
  };
  const sync = () => {
    if (clock) mClock.textContent = clock.textContent;
    const nt = countIn(tri, /non tri/i);
    badge('tri', nt, nt ? `${nt} non triée${nt === '1' ? '' : 's'}` : '');
    const wait = countIn(evac, /attente/i);
    badge('evac', wait, wait ? `${wait} en attente de brancard` : '');
  };
  const mo = new MutationObserver(sync);
  for (const el of [clock, tri, evac]) if (el) mo.observe(el, { childList: true, characterData: true, subtree: true });
  sync();

  // ---------- fiche victime : onglets ----------
  const vm = document.getElementById('victim-modal');
  if (vm) {
    const tabs = vm.querySelector('.care-tabs');
    const body = vm.querySelector('.modal-body');
    const flip = document.getElementById('modal-flip');
    const setSec = (sec) => {
      if (sec) vm.dataset.sec = sec; else delete vm.dataset.sec;
      for (const b of tabs?.querySelectorAll('button') ?? []) b.setAttribute('aria-selected', String(b.dataset.sec === sec));
    };
    // menu des gestes d'une blessure : sur téléphone, il sort de la carte (trop petite) et s'ouvre en bas de l'écran
    const wm = document.getElementById('wound-menu');
    const wmHome = wm?.parentElement;
    const inner = vm.querySelector('.modal-inner');
    const placeWm = () => { const to = isMobile() ? inner : wmHome; if (wm && to && wm.parentElement !== to) to.appendChild(wm); };
    placeWm();
    mq.addEventListener?.('change', placeWm);
    if (wm) new MutationObserver(() => { if (!wm.hidden && isMobile()) setSec(null); }).observe(wm, { attributes: true, attributeFilter: ['hidden'] });
    // Une fiche ouverte par un toucher sur le plan : le « click » de ce même toucher arrive juste après,
    // sur ce qui est maintenant sous le doigt (fond, case de tri…). On l'avale pour qu'il ne ferme ni ne trie rien.
    let lastDown = null, guardUntil = 0;
    document.addEventListener('pointerdown', (e) => { lastDown = e.target; }, true);
    new MutationObserver(() => { if (!vm.hidden) guardUntil = performance.now() + 700; }).observe(vm, { attributes: true, attributeFilter: ['hidden'] });
    document.addEventListener('click', (e) => {
      if (performance.now() < guardUntil && !(lastDown && vm.contains(lastDown))) { e.preventDefault(); e.stopPropagation(); guardUntil = 0; }
    }, true);
    // une fiche qui s'ouvre : panneaux du terrain fermés, fiche en grand
    new MutationObserver(() => { if (!vm.hidden) { setPanel(null); setSec(null); } }).observe(vm, { attributes: true, attributeFilter: ['hidden'] });
    tabs?.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-sec]');
      if (b) setSec(vm.dataset.sec === b.dataset.sec ? null : b.dataset.sec);
    });
    document.getElementById('care-close-mob')?.addEventListener('click', () => setSec(null));
    // toucher la partie visible de la fiche : retour à la fiche en grand (sans déclencher la case touchée)
    body?.addEventListener('click', (e) => {
      if (!isMobile() || !vm.dataset.sec) return;
      e.preventDefault(); e.stopPropagation();
      setSec(null);
    }, true);
  }
}

// Toucher à côté de la fiche (le fond, pas la carte) referme la fiche — téléphone et ordinateur
export function setupCloseOnBackdrop() {
  const vm = document.getElementById('victim-modal');
  const body = vm?.querySelector('.modal-body');
  const flip = document.getElementById('modal-flip');
  if (!body || !flip) return;
  // Le toucher qui OUVRE la fiche (posé sur le plan) se termine par un « click » que le téléphone envoie
  // à ce qui est sous le doigt… c'est-à-dire le fond de la fiche qui vient de s'ouvrir : elle se refermait aussitôt.
  // On ne ferme donc que si le doigt (ou la souris) s'est posé sur le fond de la fiche elle-même.
  let downOnBody = false;
  body.addEventListener('pointerdown', (e) => { downOnBody = e.target === body; }, true);
  body.addEventListener('click', (e) => {
    const ok = downOnBody; downOnBody = false;
    if (!ok) return;
    if (vm.dataset.sec) return;                                  // panneau ouvert : géré plus haut
    if (e.target !== body) return;                                // seulement le fond, pas la carte ni ses fenêtres
    if (!vm.querySelector('#evo-popup')?.hidden) return;          // une réévaluation à lire : on ne ferme pas
    document.getElementById('modal-close')?.click();
  });
}
