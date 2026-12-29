// ============================================================
//  Accessoires posés sur les victimes (vue 3D)
// ============================================================
//  - jambes surélevées : un sac glissé sous les mollets ;
//  - demi-assis : un sac calé derrière le dos ;
//  - oxygène : masque sur le visage, bouteille posée à côté, tuyau ;
//  - couverture de survie : feuille dorée froissée, drapée sur le corps
//    (hors tête), calculée à partir de la pose réelle du personnage.
//  - bracelet SINUS : au poignet dès qu'il est posé.
//  Tout est placé à partir des os et des sommets animés : ça suit la
//  pose, quel que soit le gabarit (adulte, enfant, senior).

import * as THREE from 'three';
import { woundsOf } from '../wounds.js';

const UP = new THREE.Vector3(0, 1, 0);
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
const nose = new THREE.Vector3(), headC = new THREE.Vector3(), axis = new THREE.Vector3(), side = new THREE.Vector3();

// ---------- géométries et matériaux partagés ----------
function bagGeometry() {
  // sac d'intervention : pavé aux arêtes arrondies, base au sol, hauteur 1 (mis à l'échelle)
  const w = 0.5, r = 0.06;
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, 0);
  s.lineTo(w / 2 - r, 0); s.quadraticCurveTo(w / 2, 0, w / 2, r);
  s.lineTo(w / 2, 1 - r); s.quadraticCurveTo(w / 2, 1, w / 2 - r, 1);
  s.lineTo(-w / 2 + r, 1); s.quadraticCurveTo(-w / 2, 1, -w / 2, 1 - r);
  s.lineTo(-w / 2, r); s.quadraticCurveTo(-w / 2, 0, -w / 2 + r, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.26, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.02, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -0.13);
  return g;
}

export function createAccessoires() {
  const M = {
    bracelet: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, side: THREE.DoubleSide, emissive: 0x3a3a3a }),
    lisere: new THREE.MeshStandardMaterial({ color: 0xffd400, roughness: 0.5, side: THREE.DoubleSide, emissive: 0x4a3c00 }),
    sac: new THREE.MeshStandardMaterial({ color: 0xb3261e, roughness: 0.75, metalness: 0.05 }),
    bande: new THREE.MeshStandardMaterial({ color: 0xd8dde3, roughness: 0.3, metalness: 0.6, emissive: 0x30343a }),
    masque: new THREE.MeshStandardMaterial({ color: 0xc8f0d8, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.72, side: THREE.DoubleSide, emissive: 0x1e3a2a }),
    elastique: new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.6 }),
    bouteille: new THREE.MeshStandardMaterial({ color: 0xf2f2f0, roughness: 0.35, metalness: 0.2 }),
    ogive: new THREE.MeshStandardMaterial({ color: 0x1b5e20, roughness: 0.4, metalness: 0.2 }),
    robinet: new THREE.MeshStandardMaterial({ color: 0x5f6368, roughness: 0.3, metalness: 0.9 }),
    tuyau: new THREE.LineBasicMaterial({ color: 0xa5e6be, transparent: true, opacity: 0.85 }),
    couverture: new THREE.MeshStandardMaterial({ color: 0xd9a63a, roughness: 0.4, metalness: 0.6, side: THREE.DoubleSide, flatShading: true, emissive: 0x2a1c04 }),
  };
  const G = {
    bracelet: new THREE.CylinderGeometry(0.043, 0.043, 0.026, 20, 1, true),
    etiquette: new THREE.BoxGeometry(0.03, 0.05, 0.004),
    sac: bagGeometry(),
    bande: new THREE.BoxGeometry(0.54, 1, 0.012),
    masque: new THREE.ConeGeometry(0.05, 0.065, 18, 1, true),
    nez: new THREE.CylinderGeometry(0.012, 0.012, 0.03, 8),
    bouteille: new THREE.CylinderGeometry(0.065, 0.065, 0.46, 16),
    ogive: new THREE.SphereGeometry(0.065, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    robinet: new THREE.CylinderGeometry(0.022, 0.026, 0.09, 10),
  };

  function makeBag() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(G.sac, M.sac);
    const band = new THREE.Mesh(G.bande, M.bande);         // bande réfléchissante
    band.position.set(0, 0.5, 0.165);
    band.scale.y = 0.12;
    g.add(body, band);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }
  function makeO2() {
    const mask = new THREE.Group();
    const cone = new THREE.Mesh(G.masque, M.masque);
    const tip = new THREE.Mesh(G.nez, M.elastique);
    tip.position.y = 0.045;
    mask.add(cone, tip);
    const bottle = new THREE.Group();                   // couchée : axe Y du cylindre → horizontal
    const body = new THREE.Mesh(G.bouteille, M.bouteille);
    const top = new THREE.Mesh(G.ogive, M.ogive);
    top.position.y = 0.23;
    const valve = new THREE.Mesh(G.robinet, M.robinet);
    valve.position.y = 0.33;
    bottle.add(body, top, valve);
    bottle.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const tubeGeo = new THREE.BufferGeometry();
    tubeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(14 * 3), 3));
    const tube = new THREE.Line(tubeGeo, M.tuyau);
    tube.frustumCulled = false;
    return { mask, bottle, tube };
  }

  // ---------- repères du personnage ----------
  function bonesOf(p) {
    if (p.bones) return p.bones;
    const B = {};
    for (const n of ['head', 'neck_01', 'spine_01', 'spine_02', 'spine_03', 'pelvis', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r', 'hand_l', 'hand_r']) B[n] = p.obj.getObjectByName(n);
    // maillage du corps et sommet du bout du nez (le plus en avant, à hauteur du nez, en pose de repos)
    let body = null;
    p.obj.traverse((o) => { if (o.isSkinnedMesh && (!body || /body|base/i.test(o.name) || o.geometry.attributes.position.count > body.geometry.attributes.position.count && !/body|base/i.test(body.name))) body = o; });
    let noseIdx = -1;
    if (body) {
      const pos = body.geometry.attributes.position;
      let top = -Infinity;
      for (let i = 0; i < pos.count; i++) top = Math.max(top, pos.getY(i));
      const s = top / 1.75;
      let best = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        if (y < top - 0.16 * s || y > top - 0.09 * s || Math.abs(pos.getX(i)) > 0.03 * s) continue;
        if (pos.getZ(i) > best) { best = pos.getZ(i); noseIdx = i; }
      }
    }
    p.bones = { B, body, noseIdx };
    return p.bones;
  }
  // position d'un os dans le repère du groupe de la victime (sans rotation : simple translation)
  const local = (p, bone, out) => bone.getWorldPosition(out).sub(p.group.position);

  // axe du corps (bassin → tête), à plat
  function bodyAxis(p, B) {
    local(p, B.pelvis, a); local(p, B.head, b);
    axis.set(b.x - a.x, 0, b.z - a.z);
    if (axis.lengthSq() < 1e-4) axis.set(Math.sin(p.obj.rotation.y), 0, Math.cos(p.obj.rotation.y));
    return axis.normalize();
  }

  // ---------- appui au sol ----------
  // Les poses n'ont pas toutes le bassin à la même hauteur (assis : la personne
  // flottait). Quand la pose a fini de changer, on mesure le point le plus bas
  // du corps animé et on recale le personnage pour qu'il touche le sol.
  function ground(p, now) {
    if (p.groundClip !== p.cur) { p.groundClip = p.cur; p.groundAt = now + 0.6; }
    if (p.groundAt != null && now >= p.groundAt) {
      p.groundAt = null;
      p.obj.updateMatrixWorld(true);
      let minY = Infinity;
      p.obj.traverse((o) => {
        if (!o.isSkinnedMesh) return;
        const n = o.geometry.attributes.position.count;
        for (let i = 0; i < n; i += 3) {
          o.getVertexPosition(i, d).applyMatrix4(o.matrixWorld);
          if (d.y < minY) minY = d.y;
        }
      });
      if (minY < Infinity) p.groundY = p.obj.position.y - (minY - p.group.position.y) + 0.004;
    }
    if (p.groundY != null) {
      const dt = Math.min(0.1, Math.max(0, now - (p.groundT ?? now)));
      p.obj.position.y += (p.groundY - p.obj.position.y) * Math.min(1, dt * 6);
    }
    p.groundT = now;
  }

  // ---------- jambes surélevées : genoux pliés, mollets à plat sur le sac ----------
  // Appliqué par-dessus l'animation (après le mixer), dosé par le poids du clip
  // pendant le fondu : cuisse relevée d'environ 40°, mollet presque horizontal.
  const P0 = new THREE.Vector3(), P1 = new THREE.Vector3(), K = new THREE.Vector3(), A2 = new THREE.Vector3(), feet = new THREE.Vector3();
  const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
  function aim(bone, child, target, w) {
    bone.getWorldPosition(P0); child.getWorldPosition(P1);
    q0.setFromUnitVectors(P1.sub(P0).normalize(), c.subVectors(target, P0).normalize());
    bone.getWorldQuaternion(q1).premultiply(q0);                 // orientation voulue (monde)
    bone.parent.getWorldQuaternion(q2).invert().multiply(q1);    // … dans le repère du parent
    bone.quaternion.slerp(q2, w);
    bone.updateMatrixWorld(true);
  }
  function bendLegs(p, w) {
    const { B } = bonesOf(p);
    if (!(w > 0) || !B.pelvis || !B.head || !B.thigh_l || !B.calf_l || !B.foot_l) return;
    p.obj.updateMatrixWorld(true);
    B.head.getWorldPosition(a); B.pelvis.getWorldPosition(b);
    feet.set(b.x - a.x, 0, b.z - a.z).normalize();               // vers les pieds
    for (const sfx of ['_l', '_r']) {
      const th = B['thigh' + sfx], ca = B['calf' + sfx], ft = B['foot' + sfx];
      th.getWorldPosition(a); ca.getWorldPosition(b); ft.getWorldPosition(d);
      const L1 = a.distanceTo(b), L2 = b.distanceTo(d);
      const ang = 0.7;                                           // ≈ 40° : genou plié
      K.copy(a).addScaledVector(feet, L1 * Math.cos(ang)); K.y = a.y + L1 * Math.sin(ang);
      A2.copy(K).addScaledVector(feet, Math.sqrt(L2 * L2 - 0.05 * 0.05)); A2.y = K.y - 0.05;
      aim(th, ca, K, w);
      aim(ca, ft, A2, w);
    }
  }

  // ---------- sac sous les jambes / derrière le dos ----------
  function placeBag(p, mode) {
    const { B } = bonesOf(p);
    if (!B.pelvis || !B.head) return false;
    p.bag ??= makeBag();
    if (p.bag.parent !== p.group) p.group.add(p.bag);
    const ax = bodyAxis(p, B);
    let x, z, top, depth = 1;
    if (mode === 'jambes') {
      // sous le milieu des mollets : les talons dépassent du sac, rien ne le traverse
      local(p, B.calf_l, a).lerp(local(p, B.foot_l, c), 0.4);
      local(p, B.calf_r, b).lerp(local(p, B.foot_r, d), 0.4);
      a.add(b).multiplyScalar(0.5);
      x = a.x; z = a.z; top = a.y - 0.06;
      depth = 0.85;
    } else {
      // demi-assis : sous le haut du dos (dos orienté vers le bas et vers la tête)
      local(p, B.spine_02, a).lerp(local(p, B.spine_03, b), 0.5);
      x = a.x + ax.x * 0.07; z = a.z + ax.z * 0.07; top = a.y - 0.1;
      depth = 1.25;
    }
    const h = Math.max(0.08, top);
    p.bag.position.set(x, 0, z);
    p.bag.scale.set(1, h, depth);
    p.bag.rotation.y = Math.atan2(ax.x, ax.z);
    p.bag.visible = true;
    return true;
  }

  // ---------- oxygène : masque, bouteille, tuyau ----------
  function placeO2(p, onFloor) {
    const { B, body, noseIdx } = bonesOf(p);
    if (!body || noseIdx < 0 || !B.head || !B.neck_01) return false;
    p.o2 ??= makeO2();
    const { mask, bottle, tube } = p.o2;
    for (const o of [mask, bottle, tube]) if (o.parent !== p.group) p.group.add(o);
    body.getVertexPosition(noseIdx, nose).applyMatrix4(body.matrixWorld).sub(p.group.position);
    local(p, B.head, headC); local(p, B.neck_01, c);
    // centre du crâne : un peu au-delà de l'os de la tête, dans l'axe du cou
    a.subVectors(headC, c).normalize();
    headC.addScaledVector(a, 0.07);
    const dir = b.subVectors(nose, headC).normalize();               // regard
    const chin = d.copy(a).negate().addScaledVector(dir, -dir.dot(a.clone().negate())).normalize();   // vers le menton
    mask.position.copy(nose).addScaledVector(dir, 0.012).addScaledVector(chin, 0.028);
    mask.quaternion.setFromUnitVectors(UP, dir);                     // base large contre le visage, embout vers l'avant
    mask.visible = true;
    // bouteille couchée à côté de la tête, robinet vers la tête
    const ax = bodyAxis(p, B);
    side.set(ax.z, 0, -ax.x);
    if ((p.v.id.charCodeAt(p.v.id.length - 1) & 1) === 0) side.negate();
    bottle.visible = onFloor;
    tube.visible = onFloor;
    if (!onFloor) return true;
    bottle.position.set(headC.x + side.x * 0.56 - ax.x * 0.15, 0.066, headC.z + side.z * 0.56 - ax.z * 0.15);
    bottle.quaternion.setFromUnitVectors(UP, c.set(ax.x, 0, ax.z));
    // tuyau : du robinet au masque, en pendant jusqu'au sol
    const v0 = a.copy(bottle.position).addScaledVector(ax, 0.37);
    const v2 = b.copy(mask.position);
    const mid = c.addVectors(v0, v2).multiplyScalar(0.5);
    mid.y = Math.max(0.01, Math.min(v0.y, v2.y) - 0.15);
    const pos = tube.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const t = i / (pos.count - 1), u = 1 - t;
      pos.setXYZ(i, u * u * v0.x + 2 * u * t * mid.x + t * t * v2.x, u * u * v0.y + 2 * u * t * mid.y + t * t * v2.y, u * u * v0.z + 2 * u * t * mid.z + t * t * v2.z);
    }
    pos.needsUpdate = true;
    return true;
  }

  // ---------- couverture de survie drapée ----------
  // Une feuille rectangulaire alignée sur le corps, des épaules aux pieds,
  // posée sur la silhouette (carte des hauteurs dans le repère du corps),
  // lissée pour faire tissu, les bords latéraux retombant au sol.
  const CELL = 0.04;
  const HEAD_R = 0.16;
  const bagBox = new THREE.Box3();
  const pelv = new THREE.Vector3(), neck = new THREE.Vector3(), hc = new THREE.Vector3();
  // centre du crâne : un peu au-dessus de l'os de la tête, dans l'axe du cou
  function headCenter(p, B, out) {
    local(p, B.head, out); local(p, B.neck_01, d);
    return out.addScaledVector(c.subVectors(out, d).normalize(), 0.07);
  }
  // tronc redressé (assis, debout) : la couverture est enroulée autour du corps
  function upright(p) {
    const { B } = bonesOf(p);
    local(p, B.pelvis, a); local(p, B.neck_01, b);
    return b.sub(a).normalize().y > 0.8;
  }

  // Enveloppe : feuille enroulée des épaules au sol, autour d'un axe vertical
  // (rayon par angle et par hauteur, le tissu tombe sans rentrer sous le corps).
  function wrap(p) {
    const { B } = bonesOf(p);
    p.group.updateMatrixWorld(true);
    local(p, B.pelvis, pelv); local(p, B.neck_01, neck);
    headCenter(p, B, hc);
    const cx = (pelv.x + neck.x) / 2, cz = (pelv.z + neck.z) / 2;
    const NT = 48, DY = 0.04;
    let minY = Infinity;
    const raw = [];
    p.obj.traverse((o) => {
      if (!o.isSkinnedMesh || /eye|lash|brow|teeth|tongue|hair/i.test(o.name)) return;
      const n = o.geometry.attributes.position.count;
      const step = n > 12000 ? 2 : 1;
      for (let i = 0; i < n; i += step) {
        o.getVertexPosition(i, d).applyMatrix4(o.matrixWorld).sub(p.group.position);
        if (d.y < minY) minY = d.y;
        if (d.distanceTo(hc) < HEAD_R) continue;
        raw.push(d.x - cx, d.y, d.z - cz);
      }
    });
    if (!raw.length) return null;
    const floor = Math.min(0, minY) + 0.008;
    const top = neck.y + 0.03;
    const NY = Math.max(2, Math.ceil((top - floor) / DY) + 1);
    const dy = (top - floor) / (NY - 1);
    const rb = new Float32Array(NT * NY);              // rayon du corps par case (angle, hauteur)
    for (let i = 0; i < raw.length; i += 3) {
      const y = raw[i + 1];
      if (y > top + dy * 0.5) continue;
      const r = Math.hypot(raw[i], raw[i + 2]);
      const t = Math.round(((Math.atan2(raw[i + 2], raw[i]) / (2 * Math.PI)) + 1) * NT) % NT;
      const j = Math.min(NY - 1, Math.max(0, Math.round((y - floor) / dy)));
      for (let e = -1; e <= 1; e++) { const k = j * NT + (t + e + NT) % NT; if (r > rb[k]) rb[k] = r; }
    }
    // du haut vers le bas, le tissu ne rentre jamais (il tombe des épaules)
    const R = new Float32Array(NT * NY);
    for (let t = 0; t < NT; t++) R[(NY - 1) * NT + t] = Math.max(0.07, rb[(NY - 1) * NT + t] + 0.02);
    for (let j = NY - 2; j >= 0; j--) for (let t = 0; t < NT; t++) R[j * NT + t] = Math.max(rb[j * NT + t] + 0.03, R[(j + 1) * NT + t]);
    // lissage, sans passer à l'intérieur du corps
    const T = new Float32Array(R.length);
    for (let pass = 0; pass < 4; pass++) {
      for (let j = 0; j < NY; j++) for (let t = 0; t < NT; t++) {
        let s2 = 0, w = 0;
        for (let e = -1; e <= 1; e++) for (let f = -1; f <= 1; f++) {
          const jj = j + f; if (jj < 0 || jj >= NY) continue;
          const g = (e ? 1 : 2) * (f ? 1 : 2);
          s2 += R[jj * NT + (t + e + NT) % NT] * g; w += g;
        }
        T[j * NT + t] = s2 / w;
      }
      for (let k = 0; k < R.length; k++) R[k] = Math.max(T[k], rb[k] + 0.015);
    }
    const rnd = (i) => { const s3 = Math.sin(i * 12.9898 + p.v.id.length * 78.233) * 43758.5453; return s3 - Math.floor(s3); };
    const verts = [];
    // rangée 0 : le pan posé au sol, un peu plus large ; puis du sol au cou
    for (let j = -1; j < NY; j++) for (let t = 0; t <= NT; t++) {
      const tt = t % NT, jj = Math.max(0, j);
      const k = jj * NT + tt;
      const th = (tt / NT) * Math.PI * 2;
      const r = j < 0 ? R[k] + 0.08 : R[k] + (j > 0 && j < NY - 1 ? (rnd(k) - 0.5) * 0.012 : 0);
      const y = j < 0 ? floor : floor + jj * dy;
      verts.push(cx + Math.cos(th) * r, y, cz + Math.sin(th) * r);
    }
    const W1 = NT + 1, tri = [];
    for (let j = 0; j < NY; j++) for (let t = 0; t < NT; t++) {
      const k = j * W1 + t;
      tri.push(k, k + W1, k + 1, k + 1, k + W1, k + W1 + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setIndex(tri);
    g.computeVertexNormals();
    return g;
  }
  function drape(p) {
    const { B } = bonesOf(p);
    p.group.updateMatrixWorld(true);
    local(p, B.pelvis, pelv); local(p, B.neck_01, neck); local(p, B.head, headC);
    // axe du corps (bassin → tête) à plat, et sa perpendiculaire
    axis.set(headC.x - pelv.x, 0, headC.z - pelv.z);
    if (axis.lengthSq() < 1e-4) axis.set(0, 0, -1);
    axis.normalize();
    side.set(-axis.z, 0, axis.x);
    // repère : u le long du corps (0 au cou, positif vers les pieds), w en travers
    const U = (x, z) => -((x - neck.x) * axis.x + (z - neck.z) * axis.z);
    const W = (x, z) => (x - neck.x) * side.x + (z - neck.z) * side.z;
    headCenter(p, B, hc);
    const pts = [];
    let minY = Infinity, headU = -Infinity;
    p.obj.traverse((o) => {
      if (!o.isSkinnedMesh || /eye|lash|brow|teeth|tongue|hair/i.test(o.name)) return;
      const n = o.geometry.attributes.position.count;
      const step = n > 12000 ? 2 : 1;
      for (let i = 0; i < n; i += step) {
        o.getVertexPosition(i, d).applyMatrix4(o.matrixWorld).sub(p.group.position);
        if (d.y < minY) minY = d.y;
        const u = U(d.x, d.z), w = W(d.x, d.z);
        // la tête n'est jamais couverte ; tête penchée en avant : la couverture s'arrête sous le menton
        if (d.distanceTo(hc) < HEAD_R) { if (Math.abs(w) < 0.14 && u > headU) headU = u; continue; }
        pts.push(u, d.y, w);
      }
    });
    if (!pts.length) return null;
    // le sac glissé dessous soulève la couverture aussi
    if (p.bag?.visible) {
      bagBox.setFromObject(p.bag);
      const gp = p.group.position;
      for (let x = bagBox.min.x; x <= bagBox.max.x; x += CELL * 0.7) {
        for (let z = bagBox.min.z; z <= bagBox.max.z; z += CELL * 0.7) pts.push(U(x - gp.x, z - gp.z), bagBox.max.y - gp.y, W(x - gp.x, z - gp.z));
      }
    }
    const floor = Math.min(0, minY) + 0.008;
    // emprise : largeur du tronc et des jambes (les mains écartées dépassent), longueur jusqu'aux pieds
    const u0 = Math.max(0.02, headU + 0.03);
    let u1 = u0 + 0.5, wMax = 0.15;
    for (let i = 0; i < pts.length; i += 3) {
      const u = pts[i], w = Math.abs(pts[i + 2]);
      if (u > u0 && w < 0.34) { if (u > u1) u1 = u; if (w > wMax) wMax = w; }
    }
    const hw = Math.min(0.44, wMax + 0.08);
    u1 += 0.1;
    const nu = Math.ceil((u1 - u0) / CELL) + 1, nw = Math.ceil((2 * hw) / CELL) + 1;
    const du = (u1 - u0) / (nu - 1), dw = (2 * hw) / (nw - 1);
    const N = nu * nw;
    const body = new Float32Array(N).fill(-Infinity);
    for (let i = 0; i < pts.length; i += 3) {
      const iu = Math.round((pts[i] - u0) / du), iw = Math.round((pts[i + 2] + hw) / dw);
      if (iu < 0 || iw < 0 || iu >= nu || iw >= nw) continue;
      const k = iu * nw + iw, y = pts[i + 1] + 0.025;
      if (y > body[k]) body[k] = y;
    }
    // pas de trou entre deux sommets voisins
    const B0 = body.slice();
    for (let iu = 0; iu < nu; iu++) for (let iw = 0; iw < nw; iw++) {
      const k = iu * nw + iw;
      let m = B0[k];
      if (iw > 0) m = Math.max(m, B0[k - 1]);
      if (iw < nw - 1) m = Math.max(m, B0[k + 1]);
      if (iu > 0) m = Math.max(m, B0[k - nw]);
      if (iu < nu - 1) m = Math.max(m, B0[k + nw]);
      body[k] = m;
    }
    // le tissu tendu d'un relief à l'autre (lissage), sans passer sous le corps
    const H = new Float32Array(N), T = new Float32Array(N);
    for (let k = 0; k < N; k++) H[k] = Math.max(body[k], floor);
    const pin = (iu, iw) => iw === 0 || iw === nw - 1 || iu === nu - 1;   // bords posés au sol
    for (let pass = 0; pass < 5; pass++) {
      for (let iu = 0; iu < nu; iu++) for (let iw = 0; iw < nw; iw++) {
        let s = 0, w = 0;
        for (let a1 = -1; a1 <= 1; a1++) for (let b1 = -1; b1 <= 1; b1++) {
          const uu = iu + a1, ww = iw + b1;
          if (uu < 0 || ww < 0 || uu >= nu || ww >= nw) continue;
          const f = (a1 ? 1 : 2) * (b1 ? 1 : 2);
          s += H[uu * nw + ww] * f; w += f;
        }
        T[iu * nw + iw] = s / w;
      }
      for (let iu = 0; iu < nu; iu++) for (let iw = 0; iw < nw; iw++) {
        const k = iu * nw + iw;
        H[k] = pin(iu, iw) && !(body[k] > floor + 0.03) ? floor : Math.max(T[k], body[k] - 0.01, floor);
      }
    }
    // maillage, avec de petites cassures (feuille d'aluminium froissée)
    const rnd = (i) => { const s = Math.sin(i * 12.9898 + p.v.id.length * 78.233) * 43758.5453; return s - Math.floor(s); };
    const verts = [];
    for (let iu = 0; iu < nu; iu++) for (let iw = 0; iw < nw; iw++) {
      const k = iu * nw + iw;
      const u = u0 + iu * du + (rnd(k + 7) - 0.5) * du * 0.2, w = -hw + iw * dw + (rnd(k + 3) - 0.5) * dw * 0.2;
      const y = H[k] + (H[k] > floor + 0.005 ? (rnd(k) - 0.5) * 0.01 : 0);
      verts.push(neck.x - axis.x * u + side.x * w, Math.max(floor, y), neck.z - axis.z * u + side.z * w);
    }
    const tri = [];
    for (let iu = 0; iu < nu - 1; iu++) for (let iw = 0; iw < nw - 1; iw++) {
      const k = iu * nw + iw;
      tri.push(k, k + 1, k + nw + 1, k, k + nw + 1, k + nw);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setIndex(tri);
    g.computeVertexNormals();
    return g;
  }
  // la couverture est recalculée quand la pose a bougé (fondu, animation de mise en position)
  const SIG = ['head', 'spine_03', 'pelvis', 'hand_l', 'hand_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r'];
  function poseMoved(p) {
    const { B } = bonesOf(p);
    const sig = p.blanketSig ?? (p.blanketSig = new Float32Array(SIG.length * 3).fill(1e9));
    let moved = false;
    SIG.forEach((n, i) => {
      if (!B[n]) return;
      local(p, B[n], d);
      if (Math.abs(d.x - sig[i * 3]) + Math.abs(d.y - sig[i * 3 + 1]) + Math.abs(d.z - sig[i * 3 + 2]) > 0.03) moved = true;
    });
    if (moved) SIG.forEach((n, i) => { if (B[n]) { local(p, B[n], d); sig[i * 3] = d.x; sig[i * 3 + 1] = d.y; sig[i * 3 + 2] = d.z; } });
    return moved;
  }
  function placeBlanket(p, now) {
    if (p.blanketAt == null || now >= p.blanketAt) {
      p.blanketAt = now + 0.4;
      if (!p.blanket || poseMoved(p)) {
        if (!p.blanket) poseMoved(p);
        const g = upright(p) ? wrap(p) : drape(p);
        if (g) {
          if (!p.blanket) {
            p.blanket = new THREE.Mesh(g, M.couverture);
            p.blanket.castShadow = true; p.blanket.receiveShadow = true;
            p.group.add(p.blanket);
          } else { p.blanket.geometry.dispose(); p.blanket.geometry = g; }
        }
      }
    }
    if (p.blanket) p.blanket.visible = true;
  }

  const hide = (o) => { if (o) o.visible = false; };

  // ---------- bracelet SINUS : au poignet, à la cheville si les deux bras sont amputés ----------
  // Fixé à l'os (il suit le membre) : anneau blanc à liseré jaune et son étiquette.
  function placeSinus(p) {
    const W = p.wounds ? woundsOf(p.v).filter((m) => m.kind === 'amput') : [];
    const libre = (re, s) => !W.some((m) => m.side === s && re.test(m.region));
    const BRAS = /arm|elbow|hand/, JAMBE = /thigh|knee|calf|leg|ankle|foot/;
    const bout = libre(BRAS, 'L') ? ['lowerarm_l', 'hand_l'] : libre(BRAS, 'R') ? ['lowerarm_r', 'hand_r']
      : libre(JAMBE, 'L') ? ['calf_l', 'foot_l'] : libre(JAMBE, 'R') ? ['calf_r', 'foot_r'] : null;
    const os = bout && p.obj.getObjectByName(bout[0]), fin = bout && p.obj.getObjectByName(bout[1]);
    p.sinus = new THREE.Group();
    if (!os || !fin) return;
    const k = os.getWorldPosition(a).distanceTo(fin.getWorldPosition(b)) / (fin.position.length() || 1);     // mètres par unité de l'os
    const r0 = /calf/.test(bout[0]) ? 1.35 : 1;
    const anneau = new THREE.Mesh(G.bracelet, M.bracelet), bord = new THREE.Mesh(G.bracelet, M.lisere), carte = new THREE.Mesh(G.etiquette, M.bracelet);
    bord.scale.set(1.015, 0.3, 1.015); bord.position.y = -0.012;
    carte.position.set(0, 0.004, 0.047);
    p.sinus.add(anneau, bord, carte);
    p.sinus.position.copy(fin.position).multiplyScalar(0.9);
    p.sinus.quaternion.setFromUnitVectors(UP, c.copy(fin.position).normalize());
    p.sinus.scale.setScalar(r0 / k);
    os.add(p.sinus);
  }

  /** À appeler après la mise à jour de l'animation de la victime */
  function update(p, v, now) {
    if (!p.ready) return;
    const ev = v.evac?.state;
    const moving = ev === 'walking';
    const lifted = ev === 'loading' || ev === 'transport';
    p.group.updateMatrixWorld(true);
    // genoux pliés en position jambes surélevées (aussi sur le brancard)
    if (!moving && p.cur === 'jambes') bendLegs(p, p.actions?.get('jambes')?.getEffectiveWeight() ?? 1);
    ground(p, now);
    // sac : jambes surélevées, demi-assis (pas pendant le brancardage)
    const bag = !moving && !lifted && (p.cur === 'jambes' || p.cur === 'demi_assis');
    if (!(bag && placeBag(p, p.cur))) hide(p.bag);
    // oxygène
    const o2 = !!v.care?.oxygen && v.status !== 'DEAD' && !moving;
    if (!(o2 && placeO2(p, !lifted))) { hide(p.o2?.mask); hide(p.o2?.bottle); hide(p.o2?.tube); }
    // bracelet SINUS
    if (v.sinus && !p.sinus) placeSinus(p);
    // couverture
    if (v.care?.blanket && !moving) placeBlanket(p, now);
    else { hide(p.blanket); p.blanketAt = null; p.blanketSig = null; }
  }

  return { update };
}
