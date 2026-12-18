// ============================================================
//  Caméra 2D : déplacement + zoom centré sur le curseur
// ============================================================
//  Coordonnées "monde" = pixels du plan de salle.
//  (x, y) = point du monde affiché au centre de l'écran.

export class Camera {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.zoom = 1;
    this.fitZoom = 1;
    this.vw = 1;
    this.vh = 1;
    this.bounds = null; // { w, h } du plan
  }

  setViewport(w, h) {
    this.vw = w;
    this.vh = h;
  }

  // Recadre pour voir toute la salle (en laissant la place du HUD à droite).
  fit(planW, planH, { padding = 24, rightReserve = 0, topReserve = 0 } = {}) {
    this.bounds = { w: planW, h: planH };
    if (rightReserve > this.vw * 0.6) rightReserve = 0;        // petit écran : le HUD se replie, pas de réserve
    const availW = Math.max(40, this.vw - rightReserve - padding * 2);
    const availH = Math.max(40, this.vh - topReserve - padding * 2);
    this.fitZoom = Math.min(availW / planW, availH / planH);
    this.zoom = this.fitZoom;
    // centrer le plan dans la zone libre (à gauche du HUD)
    this.x = planW / 2 + rightReserve / 2 / this.zoom;
    this.y = planH / 2 - topReserve / 2 / this.zoom;
  }

  worldToScreen(wx, wy) {
    return [(wx - this.x) * this.zoom + this.vw / 2, (wy - this.y) * this.zoom + this.vh / 2];
  }

  screenToWorld(sx, sy) {
    return [(sx - this.vw / 2) / this.zoom + this.x, (sy - this.vh / 2) / this.zoom + this.y];
  }

  // Vol animé vers un point (zoom automatique à l'ouverture d'une fiche).
  flyTo(wx, wy, zoom, ms = 450) {
    this.anim = { x0: this.x, y0: this.y, z0: this.zoom, x1: wx, y1: wy, z1: zoom, t0: performance.now(), ms };
  }

  stopAnim() { this.anim = null; }

  update(now) {
    const a = this.anim;
    if (!a) return;
    const k = Math.min(1, (now - a.t0) / a.ms);
    const e = 1 - Math.pow(1 - k, 3);                 // départ vif, arrivée douce
    // zoom interpolé en logarithme : vitesse perçue constante
    this.zoom = a.z0 * Math.pow(a.z1 / a.z0, e);
    this.x = a.x0 + (a.x1 - a.x0) * e;
    this.y = a.y0 + (a.y1 - a.y0) * e;
    this.clamp();
    if (k >= 1) this.anim = null;
  }

  pan(dxScreen, dyScreen) {
    this.anim = null;
    this.x -= dxScreen / this.zoom;
    this.y -= dyScreen / this.zoom;
    this.clamp();
  }

  zoomAt(sx, sy, factor, minRel, maxRel) {
    this.anim = null;
    const [wx, wy] = this.screenToWorld(sx, sy);
    const z = Math.min(this.fitZoom * maxRel, Math.max(this.fitZoom * minRel, this.zoom * factor));
    this.zoom = z;
    // garder le point sous le curseur immobile
    this.x = wx - (sx - this.vw / 2) / z;
    this.y = wy - (sy - this.vh / 2) / z;
    this.clamp();
  }

  // Empêche de perdre le plan hors de l'écran.
  clamp() {
    if (!this.bounds) return;
    const { w, h } = this.bounds;
    this.x = Math.min(w, Math.max(0, this.x));
    this.y = Math.min(h, Math.max(0, this.y));
  }

  applyTo(ctx, dpr) {
    const s = this.zoom * dpr;
    ctx.setTransform(s, 0, 0, s, dpr * (this.vw / 2 - this.x * this.zoom), dpr * (this.vh / 2 - this.y * this.zoom));
  }
}
