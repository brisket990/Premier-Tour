// ============================================================
//  Rappel des commandes : affiché à la fin du briefing, avant le départ
// ============================================================
//  Beaucoup de joueurs ne remarquent pas qu'on peut zoomer sur le plan :
//  une affiche souris + clavier, fermée d'un clic (ou Entrée), puis la
//  partie démarre. Désactivable (case à cocher, ou ⚙ Options).

const MOUSE = `
<svg class="ct-mouse" viewBox="0 0 140 200" aria-hidden="true">
  <defs>
    <linearGradient id="ctBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a2f3c"/><stop offset="1" stop-color="#14171f"/></linearGradient>
  </defs>
  <path d="M70 8 C34 8 18 40 18 78 L18 130 C18 168 42 192 70 192 C98 192 122 168 122 130 L122 78 C122 40 106 8 70 8 Z" fill="url(#ctBody)" stroke="#5a6273" stroke-width="3"/>
  <!-- bouton gauche (clic) -->
  <path class="ct-left" d="M66 11 C38 13 21 40 21 76 L21 86 L66 86 Z"/>
  <path d="M74 11 C102 13 119 40 119 76 L119 86 L74 86 Z" fill="#232733"/>
  <line x1="70" y1="10" x2="70" y2="86" stroke="#5a6273" stroke-width="2"/>
  <line x1="20" y1="86" x2="120" y2="86" stroke="#5a6273" stroke-width="2"/>
  <!-- molette (zoom) -->
  <rect class="ct-wheel" x="61" y="26" width="18" height="40" rx="9"/>
  <g class="ct-wheel-lines" stroke="#0b0d12" stroke-width="2"><line x1="64" y1="36" x2="76" y2="36"/><line x1="64" y1="44" x2="76" y2="44"/><line x1="64" y1="52" x2="76" y2="52"/></g>
  <g class="ct-arrows" fill="#3ddc97"><path d="M70 0 L78 12 L62 12 Z"/><path d="M70 92 L78 80 L62 80 Z" transform="translate(0 -0)"/></g>
</svg>`;

const key = (k, cls = '') => `<kbd class="ct-key ${cls}">${k}</kbd>`;

export function showControls({ mpap = false } = {}) {
  return new Promise((resolve) => {
    const box = document.createElement('div');
    box.className = 'ct';
    const touch = document.body.classList.contains('mobile');
    box.innerHTML = touch ? `
      <div class="ct-card ct-touch" role="dialog" aria-modal="true" aria-labelledby="ct-title">
        <h2 id="ct-title">Les commandes, avant de commencer</h2>
        <div class="ct-zoom"><span class="ct-zoom-ico">🔍</span> <b>Pincez à deux doigts pour zoomer</b> : les fiches sont petites vues de loin.</div>
        <ul class="ct-list">
          <li><span class="ct-tag ct-tag-left">Toucher</span> ${mpap ? 'une carte : l’ouvrir' : 'une fiche : l’examiner (ou s’y rendre si elle est loin)'}</li>
          ${mpap ? '<li><span class="ct-tag ct-tag-left">Glisser une carte</span> la déplacer (dégager les corps)</li>' : '<li><span class="ct-tag ct-tag-left">Toucher</span> le plan : y déplacer l’équipe</li>'}
          <li><span class="ct-tag ct-tag-left">Glisser</span> le plan : déplacer la vue</li>
          <li><span class="ct-tag ct-tag-wheel">Pincer</span> zoomer / dézoomer</li>
        </ul>
        <ul class="ct-keys ct-mob-keys">
          ${mpap ? '' : '<li><span class="ct-caps"><kbd class="ct-key"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 6V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V6" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="2.5" y="6" width="19" height="14.5" rx="2.5" fill="#c62828" stroke="currentColor" stroke-width="1.4"/><path d="M12 9.5v7.5M8.25 13.25h7.5" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg></kbd></span> le sac : matériel, évacuation, équipes, tri</li>'}
          <li><span class="ct-caps"><kbd class="ct-key">⤢</kbd></span> voir tout le plan</li>
          ${mpap ? '' : '<li><span class="ct-caps"><kbd class="ct-key">◎</kbd></span> recentrer sur votre équipe</li>'}
          <li><span class="ct-caps"><kbd class="ct-key">?</kbd></span> aide et légende</li>
        </ul>
        <p class="ct-tip">Plus confortable téléphone tenu à l’horizontale.</p>
        <div class="ct-foot">
          <label class="ct-never"><input type="checkbox" /> Ne plus afficher ce rappel</label>
          <button type="button" class="ct-go">C'est parti ▸</button>
        </div>
      </div>` : `
      <div class="ct-card" role="dialog" aria-modal="true" aria-labelledby="ct-title">
        <h2 id="ct-title">Les commandes, avant de commencer</h2>
        <div class="ct-zoom"><span class="ct-zoom-ico">🔍</span> <b>Zoomez sur le plan avec la molette</b> : les fiches sont petites vues de loin.</div>
        <div class="ct-cols">
          <section class="ct-col">
            <h3>Souris</h3>
            <div class="ct-mouse-row">
              ${MOUSE}
              <ul class="ct-list">
                <li><span class="ct-tag ct-tag-wheel">Molette</span> zoomer / dézoomer, là où est le pointeur</li>
                <li><span class="ct-tag ct-tag-left">Clic</span> ${mpap ? 'sur une carte : l’ouvrir' : 'sur une fiche : l’examiner (ou s’y rendre si elle est loin)'}</li>
                ${mpap ? '<li><span class="ct-tag ct-tag-left">Glisser une carte</span> la déplacer (dégager les corps)</li>' : '<li><span class="ct-tag ct-tag-left">Clic</span> sur le plan : y déplacer l’équipe</li>'}
                <li><span class="ct-tag ct-tag-left">Glisser</span> le plan : déplacer la vue</li>
              </ul>
            </div>
          </section>
          <section class="ct-col">
            <h3>Clavier</h3>
            <ul class="ct-keys">
              <li><span class="ct-caps">${key('1')}${key('2')}${key('3')}${key('4')}</span> trier la fiche ouverte : UD · UA · UR · impliqué</li>
              <li><span class="ct-caps">${key('Échap', 'wide')}</span> fermer la fiche</li>
              <li><span class="ct-caps">${key('F')}</span> voir tout le plan</li>
              ${mpap ? '' : `<li><span class="ct-caps">${key('C')}</span> recentrer sur votre équipe</li>`}
              <li><span class="ct-caps">${key('H')}</span> aide et légende</li>
              <li><span class="ct-caps">${key('B')}</span> bilan</li>
              ${mpap ? '' : `<li><span class="ct-caps">${key('M')}</span> menu du son : tout, téléphones, sonneries, sirènes, musique</li>`}
            </ul>
          </section>
        </div>
        <div class="ct-foot">
          <label class="ct-never"><input type="checkbox" /> Ne plus afficher ce rappel</label>
          <button type="button" class="ct-go">C'est parti ▸</button>
        </div>
      </div>`;
    document.body.appendChild(box);
    const go = box.querySelector('.ct-go');
    go.focus();
    const close = () => {
      if (box.querySelector('.ct-never input').checked) {
        try { localStorage.setItem('smur.opt.controls', '0'); } catch { /* navigation privée */ }
      }
      document.removeEventListener('keydown', onKey, true);
      box.classList.add('out');
      setTimeout(() => box.remove(), 250);
      resolve();
    };
    const onKey = (e) => {
      if (e.key === 'Tab' || e.key === ' ') return;                 // navigation au clavier
      e.stopImmediatePropagation();                                  // pas de raccourci du jeu tant que l'affiche est ouverte
      if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); close(); }
    };
    document.addEventListener('keydown', onKey, true);
    go.addEventListener('click', close);
  });
}
