// ============================================================
//  Menu du son en jeu (touche M) : choisir ce qu'on coupe
// ============================================================
//  Tout le son · téléphones · vos sonneries MP3 · sirènes et radio · musique.
//  Réglage pour la partie en cours ; les choix durables sont dans ⚙ Options.

export function createMixer({ sound, music, available = {} }) {
  const ROWS = [
    { k: 'all', label: 'Tout le son', sub: 'interrupteur général' },
    { k: 'phones', label: 'Téléphones qui sonnent', sub: 'toutes les sonneries', when: available.phones },
    { k: 'custom', label: 'Sonneries personnalisées', sub: 'vos MP3 ; sinon sonneries de synthèse', when: available.phones, sub2: true },
    { k: 'outside', label: 'Sirènes des renforts et radio', when: available.outside },
    { k: 'music', label: 'Musique d\'ambiance', when: available.music },
  ].filter((r) => r.when !== false);

  const st = { all: true, phones: true, custom: sound.channel('custom'), outside: true, music: true };
  const apply = () => {
    sound.setMuted(!st.all);
    sound.setChannel('phones', st.phones);
    sound.setChannel('custom', st.custom);
    sound.setChannel('outside', st.outside);
    music.setMuted(!st.all || !st.music);
  };
  apply();

  const box = document.createElement('div');
  box.className = 'mix';
  box.hidden = true;
  box.innerHTML = `<div class="mix-card" role="dialog" aria-label="Son">
    <header><b>🔊 Son</b><span class="muted">touche M pour fermer</span></header>
    ${ROWS.map((r) => `<label class="sw${r.sub2 ? ' sub' : ''}"><input type="checkbox" data-mix="${r.k}" /><span class="sw-track"></span><span>${r.label}${r.sub ? `<small>${r.sub}</small>` : ''}</span></label>`).join('')}
  </div>`;
  document.body.appendChild(box);
  const inputs = [...box.querySelectorAll('[data-mix]')];

  function sync() {
    for (const i of inputs) {
      const k = i.dataset.mix;
      i.checked = st[k];
      const off = k !== 'all' && (!st.all || (k === 'custom' && !st.phones));
      i.disabled = off;
      i.closest('label').classList.toggle('off', off);
    }
  }
  box.addEventListener('change', (e) => {
    const k = e.target.dataset.mix;
    if (!k) return;
    st[k] = e.target.checked;
    apply(); sync();
  });
  box.addEventListener('pointerdown', (e) => { if (e.target === box) close(); });

  function open() { sync(); box.hidden = false; }
  function close() { box.hidden = true; }
  return {
    toggle() { box.hidden ? open() : close(); },
    close,
    isOpen: () => !box.hidden,
    get allMuted() { return !st.all; },
  };
}
