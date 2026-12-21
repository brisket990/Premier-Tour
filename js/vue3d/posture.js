// ============================================================
//  Postures naturelles et petits mouvements des victimes (vue 3D)
// ============================================================
//  Les poses de base sont symétriques et identiques pour tous : on dirait des
//  figurines. Une personne tombée ne l'est jamais : tête tournée sur le côté,
//  bras écartés, repliés ou au-dessus de la tête, jambes plus ou moins
//  ouvertes, pieds qui tombent vers l'extérieur. Chaque victime reçoit sa
//  variante (tirée de son identifiant), appliquée par-dessus l'animation.
//  Par-dessus encore, une couche « vivante » : la tête bouge, les mains et les
//  pieds remuent, et de temps en temps un geste (porter la main au ventre,
//  tourner la tête vers les secours, bouger une jambe). Plus agité quand
//  l'état s'aggrave, à peine perceptible chez l'inconscient, rien chez le mort.
//  Les rotations se font autour de la verticale (le membre reste posé au sol)
//  ou autour de l'axe du corps (tête) : rien ne passe sous le plancher.

import * as THREE from 'three';
import { STATUS } from '../config.js';

const LYING = new Set(['allonge', 'inconscient', 'jambes', 'flechi', 'appel']);
const SITTING = new Set(['assis', 'demi_assis']);
const MOVING = new Set(['walking', 'loading', 'transport']);
const UP = new THREE.Vector3(0, 1, 0);
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
const axis = new THREE.Vector3(), lat = new THREE.Vector3(), base = new THREE.Vector3(), tmp = new THREE.Vector3();
const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();

const hash = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
/** bruit lisse dans [-1, 1] (somme de sinus de périodes sans rapport) */
const noise = (t, s) => Math.sin(t * 0.37 + s * 6.1) * 0.5 + Math.sin(t * 0.83 + s * 11.7) * 0.3 + Math.sin(t * 1.71 + s * 3.3) * 0.2;
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Rythme propre de chaque victime (respiration plus ou moins rapide, haletante si elle s'aggrave) */
export function rythme(v) {
  if (v.status === STATUS.DEAD) return 0;
  return (0.82 + hash(v.id + 'rythme') * 0.4) * (v.status === STATUS.CRITICAL ? 1.45 : 1);
}

/** Tourne un os autour d'un axe du monde */
function turn(bone, worldAxis, angle) {
  if (!bone || !angle) return;
  q0.setFromAxisAngle(worldAxis, angle);
  bone.getWorldQuaternion(q1).premultiply(q0);
  bone.parent.getWorldQuaternion(q2).invert().multiply(q1);
  bone.quaternion.copy(q2);
  bone.updateMatrixWorld(true);
}
const pos = (o, out) => o.getWorldPosition(out);

/** Distance horizontale d'un point à la ligne du corps */
function off(p) {
  tmp.subVectors(p, base); tmp.y = 0;
  return Math.abs(tmp.x * axis.z - tmp.z * axis.x);
}
/** Signe de la rotation (autour de la verticale) qui écarte « child » de la ligne du corps,
 *  du côté où se trouve l'os (épaule, hanche) */
function outSign(bone, child) {
  pos(bone, a); pos(child, b);
  d.subVectors(b, a);
  const side = tmp.subVectors(a, base).dot(lat) >= 0 ? 1 : -1;
  return side * (c.crossVectors(UP, d).dot(lat) >= 0 ? 1 : -1);
}
/** Signe de la rotation (autour de la verticale) qui ramène « child » vers la tête */
function headSign(bone, child) {
  pos(bone, a); pos(child, b);
  d.subVectors(b, a);
  return c.crossVectors(UP, d).dot(axis) >= 0 ? 1 : -1;
}

// ---------- assise : fesses au sol ----------
// La pose « assis » fabriquée dans Blender laisse le bassin 15 à 30 cm au-dessus
// des talons : posée par les pieds, la victime semble flotter. On mesure l'écart
// une fois la pose en place, on descend le bassin jusqu'au sol et on fait pivoter
// les jambes à la hanche pour que les pieds restent posés (genoux un peu plus hauts).
const V = new THREE.Vector3(), side = new THREE.Vector3(), fwd = new THREE.Vector3();
function mesureAssise(p) {
  let all = Infinity, fesses = Infinity;
  p.obj.updateMatrixWorld(true);
  p.obj.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight, bones = o.skeleton.bones;
    for (let i = 0; i < si.count; i += 2) {
      o.getVertexPosition(i, V).applyMatrix4(o.matrixWorld);
      if (V.y < all) all = V.y;
      let bw = 0, bi = 0;
      for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; bi = si.getComponent(i, k); } }
      if (bones[bi]?.name === 'pelvis' && V.y < fesses) fesses = V.y;
    }
  });
  return Number.isFinite(fesses) ? Math.max(0, fesses - all - 0.002) : 0;
}
function asseoir(B, drop) {
  const fq = ['_l', '_r'].map((sd) => B['foot' + sd]?.getWorldQuaternion(new THREE.Quaternion()));
  const pel = B.pelvis;
  pel.getWorldPosition(a); a.y -= drop;
  pel.position.copy(pel.parent.worldToLocal(a));
  pel.updateMatrixWorld(true);
  if (!B.thigh_l || !B.thigh_r) return;
  side.subVectors(pos(B.thigh_l, b), pos(B.thigh_r, c)); side.y = 0;
  if (side.lengthSq() < 1e-6) return;
  side.normalize();
  fwd.crossVectors(UP, side);
  ['_l', '_r'].forEach((sd, i) => {
    const th = B['thigh' + sd], ft = B['foot' + sd];
    if (!th || !ft) return;
    pos(th, a); pos(ft, b);
    d.subVectors(b, a);
    const pf = d.dot(fwd), pu = d.dot(UP), rho = Math.hypot(pf, pu);
    const pu2 = Math.min(pu + drop, rho * 0.97);
    const th2 = Math.atan2(pu2, Math.sign(pf || 1) * Math.sqrt(Math.max(0, rho * rho - pu2 * pu2)));
    turn(th, side, th2 - Math.atan2(pu, pf));
    // le pied garde son orientation : semelle à plat
    ft.parent.getWorldQuaternion(q2).invert().multiply(fq[i]);
    ft.quaternion.copy(q2);
    ft.updateMatrixWorld(true);
  });
}

const GESTES = ['tete', 'main', 'main', 'jambe', 'tete'];
const BONES = ['pelvis', 'spine_02', 'head', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r',
  'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r', 'ball_l', 'ball_r'];

export function createPosture() {
  function profile(p) {
    if (p.posture) return p.posture;
    const id = p.v.id, r = (k) => hash(id + k);
    const raised = r('up') < 0.18;           // un bras au-dessus de la tête
    const B = {};
    for (const n of BONES) B[n] = p.obj.getObjectByName(n);
    const list = Object.values(B).filter(Boolean);
    p.posture = {
      B,
      // pose laissée par l'animation, remise en place avant l'image suivante : le mélangeur
      // ne réécrit un os que si sa valeur animée change, nos décalages s'additionneraient sinon
      saved: list.map((o) => [o, o.quaternion.clone()]), dirty: false,
      pelvisPos: B.pelvis?.position.clone(), drop: {}, dropW: 0,
      head: (r('h') < 0.5 ? -1 : 1) * (0.25 + r('hh') * 0.55),
      arm: {
        _l: raised && r('side') < 0.5 ? 2.3 + r('aL') * 0.5 : -0.1 + r('aL') * 0.85,
        _r: raised && r('side') >= 0.5 ? 2.3 + r('aR') * 0.5 : -0.1 + r('aR') * 0.85,
      },
      elbow: { _l: r('eL') * 1.3, _r: r('eR') * 1.3 },
      leg: { _l: r('lL') * 0.32, _r: r('lR') * 0.32 },
      foot: { _l: 0.25 + r('fL') * 0.45, _r: 0.25 + r('fR') * 0.45 },
      spine: (r('s') - 0.5) * 0.22,
      seed: r('seed') * 10,
      w: 0, armK: 1, life: 0, signs: {},
      geste: null, nextGeste: 2 + r('g') * 6, nGeste: 0,
    };
    return p.posture;
  }

  /** Geste en cours : enveloppe 0..1 (montée, tenue, retour) */
  function geste(P, v, now) {
    if (P.geste && now > P.geste.end) P.geste = null;
    if (!P.geste && now > P.nextGeste) {
      const r = (k) => hash(v.id + k + P.nGeste);
      P.nGeste++;
      const dur = 1.8 + r('d') * 2.5;
      P.geste = { type: GESTES[(r('t') * GESTES.length) | 0], side: r('s') < 0.5 ? '_l' : '_r', dir: r('dir') < 0.5 ? -1 : 1, start: now, end: now + dur + 1.6 };
      P.nextGeste = P.geste.end + (v.status === STATUS.CRITICAL ? 1.5 + r('n') * 4 : 4 + r('n') * 9);
    }
    if (!P.geste) return null;
    const g = P.geste;
    g.e = smooth((now - g.start) / 0.8) * smooth((g.end - now) / 0.8);
    return g;
  }

  /** À appeler juste avant la mise à jour de l'animation */
  function restore(p) {
    const P = p.posture;
    if (!P?.dirty) return;
    for (const [o, q] of P.saved) o.quaternion.copy(q);
    if (P.pelvisPos) P.B.pelvis.position.copy(P.pelvisPos);
    P.dirty = false;
  }

  /** À appeler juste après la mise à jour de l'animation */
  function update(p, v, now, dt) {
    if (!p.ready) return;
    const P = profile(p), B = P.B;
    if (!B.pelvis || !B.head) return;
    for (const [o, q] of P.saved) q.copy(o.quaternion);
    P.pelvisPos?.copy(B.pelvis.position);
    P.dirty = true;
    const moving = MOVING.has(v.evac?.state);
    const lying = LYING.has(p.cur) && !moving;
    const sitting = SITTING.has(p.cur) && !moving;
    const covered = !!v.care?.blanket;
    const k = Math.min(1, dt * 3);
    // dosage progressif (pas de saut quand la victime change de position)
    const wT = lying ? (p.actions?.get(p.cur)?.getEffectiveWeight() ?? 1) : 0;
    P.w += (wT - P.w) * k;
    P.armK += ((covered ? 0.15 : 1) - P.armK) * k;            // bras ramenés le long du corps sous la couverture
    const lifeT = moving || v.status === STATUS.DEAD ? 0
      : p.cur === 'inconscient' || p.cur === 'pls' ? 0.12
      : (v.status === STATUS.CRITICAL ? 1.4 : 1) * (covered || v.care?.oxygen ? 0.4 : 1);
    P.life += (lifeT - P.life) * Math.min(1, dt * 1.5);
    if (!sitting) P.dropW = 0;
    if (!(lying || sitting) || (lying && P.w < 0.01 && P.life < 0.01)) return;

    p.obj.updateMatrixWorld(true);
    pos(B.pelvis, base);
    axis.subVectors(pos(B.head, a), base); axis.y = 0;
    if (axis.lengthSq() < 1e-6) return;
    axis.normalize();
    lat.crossVectors(axis, UP);
    const w = P.w, L = P.life, s = P.seed;
    const g = L > 0.5 && !covered ? geste(P, v, now) : null;
    const ge = (type, side) => (g && g.type === type && (!side || g.side === side) ? g.e : 0);
    const gdir = g?.dir ?? 0;
    // sens de chaque rotation : mesuré sur la pose de base, puis figé pour cette posture (pas de bascule d'une image à l'autre)
    const settled = (p.actions?.get(p.cur)?.getEffectiveWeight() ?? 0) > 0.95;
    const sign = (key, f) => {
      const kk = p.cur + key;
      if (kk in P.signs) return P.signs[kk];
      const v = f();
      if (settled) P.signs[kk] = v;
      return v;
    };

    if (lying) {
      // buste légèrement de travers, tête tournée sur le côté (et qui bouge)
      turn(B.spine_02, UP, P.spine * w);
      turn(B.head, axis, P.head * w + L * (0.12 * noise(now, s) + 0.55 * ge('tete') * gdir));
      turn(B.head, lat, L * 0.05 * noise(now * 0.7, s + 3));
      // bras : écartés ou ramenés, coudes pliés (dans le plan du sol), mains qui remuent
      if (p.cur !== 'appel') {
        for (const sd of ['_l', '_r']) {
          const ua = B['upperarm' + sd], la = B['lowerarm' + sd], hand = B['hand' + sd];
          if (!ua || !la || !hand) continue;
          const main = ge('main', sd);
          const ouvert = P.arm[sd] * P.armK * w;
          turn(ua, UP, sign('ua' + sd, () => outSign(ua, la)) * (ouvert - main * Math.min(0.7, ouvert + 0.35)));   // la main revient vers le ventre
          const elb = P.elbow[sd] * P.armK * w + main * 1.1 + L * 0.08 * noise(now * 1.3, s + (sd === '_l' ? 5 : 7));
          turn(la, UP, sign('la' + sd, () => headSign(la, hand)) * elb);
          turn(hand, axis, L * 0.25 * noise(now * 1.6, s + (sd === '_l' ? 9 : 13)));
        }
      }
      // jambes un peu ouvertes, pieds qui tombent vers l'extérieur et bougent (pas les jambes posées sur le sac)
      if (p.cur !== 'jambes' && p.cur !== 'flechi') {
        for (const sd of ['_l', '_r']) {
          const th = B['thigh' + sd], ca = B['calf' + sd], ft = B['foot' + sd], ball = B['ball' + sd];
          if (!th || !ca || !ft) continue;
          const jambe = ge('jambe', sd);
          turn(th, UP, sign('th' + sd, () => outSign(th, ca)) * (P.leg[sd] * w + jambe * 0.22 + L * 0.03 * noise(now * 0.6, s + (sd === '_l' ? 17 : 19))));
          if (!ball) continue;
          pos(ca, a); pos(ft, b);
          const legAx = d.subVectors(b, a).normalize().clone();
          const toe = pos(ball, c).sub(b).clone();
          const ecart = (sg) => off(toe.clone().applyAxisAngle(legAx, sg * 0.4).add(b));
          const sg = sign('ft' + sd, () => (ecart(1) > ecart(-1) ? 1 : -1));
          turn(ft, legAx, sg * (P.foot[sd] * w + L * (0.12 * noise(now * 1.1, s + (sd === '_l' ? 23 : 29)) + jambe * 0.3)));
        }
      }
    } else {
      // fesses au sol (écart mesuré une fois la pose en place)
      const ws = p.actions?.get(p.cur)?.getEffectiveWeight() ?? 0;
      if (!(p.cur in P.drop) && ws > 0.95) P.drop[p.cur] = mesureAssise(p);
      P.dropW += ((P.drop[p.cur] ?? 0) * ws - P.dropW) * Math.min(1, dt * 4);
      if (P.dropW > 0.005) asseoir(B, P.dropW);
      // assise : regarde autour d'elle, le buste se balance, les mains bougent un peu
      turn(B.spine_02, UP, L * 0.05 * noise(now * 0.5, s + 31));
      turn(B.head, UP, L * (0.3 * noise(now * 0.6, s + 37) + 0.6 * ge('tete') * gdir));
      turn(B.head, lat, L * 0.06 * noise(now * 0.9, s + 41));
      for (const sd of ['_l', '_r']) {
        const hand = B['hand' + sd], la = B['lowerarm' + sd];
        if (!hand || !la) continue;
        pos(la, a); pos(hand, b);
        turn(hand, d.subVectors(b, a).normalize(), L * 0.3 * noise(now * 1.4, s + (sd === '_l' ? 43 : 47)));
      }
    }
  }

  return { update, restore };
}
