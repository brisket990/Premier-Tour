// ============================================================
//  Application en arrière-plan : tout se met en pause
// ============================================================
//  Sur téléphone, passer sur WhatsApp laissait tourner la musique et le
//  chrono. Quand la page est masquée (autre appli, autre onglet, écran
//  verrouillé) : les sons sont suspendus et le chrono s'arrête ; tout
//  reprend au retour. En multijoueur le chrono est partagé : seul le son
//  se coupe.

const contexts = new Set();      // AudioContext créés par le jeu
const media = new Set();         // <audio>/<video> lancés par le jeu

// on recense les AudioContext au moment de leur création
for (const name of ['AudioContext', 'webkitAudioContext']) {
  const Base = globalThis[name];
  if (typeof Base !== 'function') continue;
  globalThis[name] = class extends Base {
    constructor(...args) { super(...args); contexts.add(this); }
  };
}
// et les lecteurs audio/vidéo au moment où ils démarrent
if (globalThis.HTMLMediaElement) {
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) { media.add(this); return play.apply(this, args); };
}

let game = null;                 // { pause() -> bool, resume() } fourni par la partie en cours
export function setGamePauser(p) { game = p; }

let paused = null;               // ce qu'on a mis en pause, pour ne relancer que ça
function goBackground() {
  if (paused) return;
  paused = { ctx: [], media: [], clock: false };
  for (const c of contexts) if (c.state === 'running') { c.suspend?.(); paused.ctx.push(c); }
  for (const m of media) if (!m.paused && !m.ended) { m.pause(); paused.media.push(m); }
  try { paused.clock = !!game?.pause(); } catch { /* partie terminée */ }
}
function goForeground() {
  if (!paused) return;
  const p = paused; paused = null;
  for (const c of p.ctx) c.resume?.();
  for (const m of p.media) m.play().catch(() => {});
  if (p.clock) try { game?.resume(); } catch { /* partie terminée */ }
}

document.addEventListener('visibilitychange', () => (document.hidden ? goBackground() : goForeground()));
addEventListener('pagehide', goBackground);
addEventListener('pageshow', () => { if (!document.hidden) goForeground(); });
