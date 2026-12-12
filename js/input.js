// ============================================================
//  Souris / tactile : glisser = déplacer, molette = zoom, clic = action
//  Au doigt : un doigt glisse, deux doigts pincent pour zoomer
// ============================================================

const DRAG_THRESHOLD = 5; // px : en dessous, c'est un clic

export function attachInput(canvas, camera, cfg, { onMove, onClick, onGrab }) {
  const mouse = { x: camera.vw / 2, y: camera.vh / 2, inside: false };
  let down = null; // { x, y, lastX, lastY, dragging }
  const touches = new Map();   // doigts posés : id -> { x, y }
  let pinch = null;            // { dist, cx, cy } au dernier mouvement à deux doigts

  const pinchState = () => {
    const [a, b] = [...touches.values()];
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) {               // deuxième doigt : on passe en pincement, pas de clic
        pinch = pinchState();
        down = null;
        canvas.classList.remove('dragging');
        return;
      }
      if (touches.size > 2) return;
    }
    down = { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, dragging: false };
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && touches.size === 2) {
        const now = pinchState();
        if (pinch.dist > 0) camera.zoomAt(now.cx, now.cy, now.dist / pinch.dist, cfg.zoom.min, cfg.zoom.max);
        camera.pan(now.cx - pinch.cx, now.cy - pinch.cy);   // deux doigts déplacent aussi la vue
        pinch = now;
        onMove?.(mouse, true);
        return;
      }
    }
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.inside = true;
    if (down) {
      if (!down.dragging && Math.hypot(e.clientX - down.x, e.clientY - down.y) > (e.pointerType === 'touch' ? 10 : DRAG_THRESHOLD)) {
        down.dragging = true;
        down.grab = onGrab?.(down.x, down.y) ?? null;      // une carte sous le pointeur : on la déplace
        canvas.classList.add('dragging');
      }
      if (down.dragging) {
        if (down.grab) down.grab.move(e.clientX - down.lastX, e.clientY - down.lastY);
        else camera.pan(e.clientX - down.lastX, e.clientY - down.lastY);
      }
      down.lastX = e.clientX;
      down.lastY = e.clientY;
    }
    onMove?.(mouse, !!down?.dragging);
  });

  const release = (e) => {
    if (e.pointerType === 'touch') {
      touches.delete(e.pointerId);
      if (pinch) {                              // fin du pincement : aucun clic, on attend que tous les doigts soient levés
        if (touches.size < 2) pinch = null;
        down = null;
        return;
      }
      if (touches.size) return;
    }
    if (!down) return;
    const wasDrag = down.dragging;
    down = null;
    canvas.classList.remove('dragging');
    if (!wasDrag && e.type === 'pointerup') onClick?.(e.clientX, e.clientY);
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') mouse.inside = false; });

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      // exp() : zoom doux à la molette comme au pavé tactile
      const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015));
      camera.zoomAt(e.clientX, e.clientY, factor, cfg.zoom.min, cfg.zoom.max);
      onMove?.(mouse, false);
    },
    { passive: false }
  );

  return mouse;
}
