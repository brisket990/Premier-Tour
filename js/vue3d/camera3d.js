// ============================================================
//  Caméra 3D : même interface que la caméra 2D (camera.js)
// ============================================================
//  Le reste du jeu continue de raisonner en « pixels du plan » :
//  (x, y) = point du sol visé au centre de l'écran, zoom = pixels
//  d'écran par pixel de plan au centre. La caméra perspective en est
//  déduite : plus on zoome, plus elle s'abaisse (vue rasante).
//  Repère Three.js : X = est, Y = haut, Z = sud, en mètres.

import * as THREE from 'three';
import { Camera } from '../camera.js';

const DEG = Math.PI / 180;

export class Camera3D extends Camera {
  constructor(pxPerM, zoomCfg) {
    super();
    this.k = 1 / pxPerM;                 // mètres par pixel de plan
    this.yaw = 0;                        // rotation autour de la verticale (Q / E, clic droit)
    this.pitchFar = 70 * DEG;            // plan entier : presque vu de dessus
    this.pitchNear = 47 * DEG;           // au plus près : plongée, par-dessus les murs
    this.zoomMax = zoomCfg?.max ?? 12;
    this.cam = new THREE.PerspectiveCamera(36, 1, 0.1, 500);
    this.ray = new THREE.Raycaster();
    this.picker = null;                  // (raycaster) → victime touchée ou null
    this.floorPicker = null;             // (raycaster) → plancher touché { x, y, z } ou null
    this._key = '';
    this._v = new THREE.Vector3();
    this._ndc = new THREE.Vector2();
    this._plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  }

  get pitch() {
    const r = Math.min(1, Math.max(0, Math.log(this.zoom / this.fitZoom) / Math.log(this.zoomMax)));
    return this.pitchFar + (this.pitchNear - this.pitchFar) * Math.pow(r, 0.8);
  }

  // distance caméra → cible pour que le zoom demandé soit respecté au centre
  get distance() {
    const t = Math.tan(this.cam.fov * DEG / 2);
    return (this.vh * this.k) / (2 * t * this.zoom);
  }

  sync() {
    const key = `${this.x}|${this.y}|${this.zoom}|${this.yaw}|${this.vw}|${this.vh}`;
    if (key === this._key) return;
    this._key = key;
    const c = this.cam, p = this.pitch, d = this.distance;
    const tx = this.x * this.k, tz = this.y * this.k;
    c.aspect = this.vw / this.vh;
    c.near = Math.max(0.05, d * 0.04);
    c.far = d * 6 + 120;
    c.updateProjectionMatrix();
    c.position.set(tx + d * Math.cos(p) * Math.sin(this.yaw), d * Math.sin(p), tz + d * Math.cos(p) * Math.cos(this.yaw));
    c.up.set(0, 1, 0);
    c.lookAt(tx, 0, tz);
    c.updateMatrixWorld();
  }

  worldToScreen(wx, wy, h = 0) {
    this.sync();
    const v = this._v.set(wx * this.k, h, wy * this.k).project(this.cam);
    return [(v.x + 1) / 2 * this.vw, (1 - v.y) / 2 * this.vh];
  }

  setRay(sx, sy) {
    this.sync();
    this.raySX = sx; this.raySY = sy;           // point d'écran visé (clic sur les victimes dessinées)
    this._ndc.set(sx / this.vw * 2 - 1, 1 - sy / this.vh * 2);
    this.ray.setFromCamera(this._ndc, this.cam);
    return this.ray;
  }

  // point du sol sous un point de l'écran (pixels du plan)
  ground(sx, sy) {
    const r = this.setRay(sx, sy).ray;
    const hit = r.intersectPlane(this._plane, this._v);
    if (!hit) return [this.x, this.y];
    return [hit.x / this.k, hit.z / this.k];
  }

  // Sol visé ; si un personnage est sous le curseur, renvoie son centre :
  // le test de clic 2D (pickVictim) le retrouve alors à coup sûr.
  screenToWorld(sx, sy) {
    if (this.picker) {
      const v = this.picker(this.setRay(sx, sy));
      if (v) return [v.x, v.y];
    }
    return this.ground(sx, sy);
  }

  /** Plancher visé sous le curseur { x, y, z } (décor 3D), ou null */
  floorPoint(sx, sy) {
    return this.floorPicker ? this.floorPicker(this.setRay(sx, sy)) : null;
  }

  pan(dx, dy) {
    this.anim = null;
    const cx = this.vw / 2, cy = this.vh / 2;
    const a = this.ground(cx, cy), b = this.ground(cx + dx, cy + dy);
    this.x -= b[0] - a[0];
    this.y -= b[1] - a[1];
    this.clamp();
  }

  zoomAt(sx, sy, factor, minRel, maxRel) {
    this.anim = null;
    const a = this.ground(sx, sy);
    this.zoom = Math.min(this.fitZoom * maxRel, Math.max(this.fitZoom * minRel, this.zoom * factor));
    const b = this.ground(sx, sy);
    this.x += a[0] - b[0];
    this.y += a[1] - b[1];
    this.clamp();
  }

  rotate(dYaw) {
    this.yaw = (this.yaw + dYaw) % (Math.PI * 2);
  }

  // vue de dessus inclinée : on recule un peu pour que tout le plan tienne
  fit(planW, planH, opts = {}) {
    super.fit(planW, planH, opts);
    this.fitZoom *= 0.92;
    this.zoom = this.fitZoom;
  }
}
