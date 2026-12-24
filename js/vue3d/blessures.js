// ============================================================
//  Blessures visibles sur les victimes (vue 3D)
// ============================================================
//  Les plaies de la fiche (mêmes données que la silhouette et que la vue
//  « personnages » 2D) sont posées sur le corps :
//  - tache « décalque » taillée dans le maillage du vêtement ou de la peau
//    à l'endroit de la plaie, liée au squelette : elle suit la pose ;
//  - couleur selon l'état : sang frais tant que ça saigne, sang séché une
//    fois arrêté, violacé (contusion, fracture), brun (brûlure) ;
//  - flaque au sol sous les hémorragies graves ;
//  - gestes posés : pansement (compressif, hémostatique), pansement 3 côtés,
//    garrot (sangle noire haut sur le membre, « high and tight »).
//  Rien n'est montré de ce qui demande un examen : seulement ce qui se voit.

import * as THREE from 'three';
import { woundsOf, woundBleed } from '../wounds.js';

const BLEED = new Set(['amput', 'ball', 'tear', 'cut', 'shards', 'exit', 'graze', 'hematoma']);
const ARMS = new Set(['arm', 'elbow', 'forearm', 'hand']);
const LEGS = new Set(['groin', 'femoral', 'thigh', 'knee', 'calf', 'leg', 'ankle', 'foot']);
const SKIP = /eye|lash|brow|teeth|tongue/i;

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), m4 = new THREE.Matrix4();

// ---------- textures (formes en niveaux d'alpha, teintées par le matériau) ----------
function canvasTex(draw, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296; }
// tache : plusieurs gouttes fondues, bord irrégulier, éclaboussures
const splat = (seed) => canvasTex((g, n) => {
  const r = rng(seed);
  for (let i = 0; i < 9; i++) {
    const a = r() * 6.28, d = r() * n * 0.16, rad = n * (0.1 + r() * 0.16);
    const x = n / 2 + Math.cos(a) * d, y = n / 2 + Math.sin(a) * d;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.75, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
  }
  for (let i = 0; i < 10; i++) {
    const a = r() * 6.28, d = n * (0.28 + r() * 0.16);
    g.fillStyle = 'rgba(255,255,255,.85)';
    g.beginPath(); g.arc(n / 2 + Math.cos(a) * d, n / 2 + Math.sin(a) * d, n * (0.01 + r() * 0.025), 0, 7); g.fill();
  }
});
// flaque : grande forme lisse et irrégulière
const pool = (seed) => canvasTex((g, n) => {
  const r = rng(seed);
  g.fillStyle = '#fff';
  g.beginPath();
  const K = 14;
  for (let i = 0; i <= K; i++) {
    const a = (i / K) * 6.283, rad = n * (0.3 + r() * 0.15);
    const x = n / 2 + Math.cos(a) * rad, y = n / 2 + Math.sin(a) * rad;
    if (i === 0) g.moveTo(x, y); else g.quadraticCurveTo(n / 2 + Math.cos(a - 0.22) * rad * 1.12, n / 2 + Math.sin(a - 0.22) * rad * 1.12, x, y);
  }
  g.fill();
}, 128);
// compresse : carré blanc aux bords souples, tramé
const gauze = canvasTex((g, n) => {
  g.fillStyle = 'rgba(255,255,255,1)';
  g.beginPath(); g.roundRect(n * 0.12, n * 0.12, n * 0.76, n * 0.76, n * 0.08); g.fill();
  g.strokeStyle = 'rgba(200,200,200,1)'; g.lineWidth = 1;
  for (let i = 0.16; i < 0.86; i += 0.06) { g.beginPath(); g.moveTo(n * 0.14, n * i); g.lineTo(n * 0.86, n * i); g.stroke(); g.beginPath(); g.moveTo(n * i, n * 0.14); g.lineTo(n * i, n * 0.86); g.stroke(); }
});
// pansement 3 côtés : film clair, bord adhésif
const seal = canvasTex((g, n) => {
  g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(n * 0.1, n * 0.1, n * 0.8, n * 0.8);
  g.strokeStyle = 'rgba(255,255,255,1)'; g.lineWidth = n * 0.07;
  g.beginPath(); g.moveTo(n * 0.1, n * 0.9); g.lineTo(n * 0.1, n * 0.1); g.lineTo(n * 0.9, n * 0.1); g.lineTo(n * 0.9, n * 0.9); g.stroke();
});

const SPLATS = Array.from({ length: 6 }, (_, i) => splat(1234 + i * 977));
const POOLS = Array.from({ length: 3 }, (_, i) => pool(77 + i * 313));

// couleurs : frais, ralenti, séché ; contusion, brûlure
const COL = { bleed: 0x8c0000, slow: 0x740606, stop: 0x5a0f0b, dry: 0x5e100c, blunt: 0x5d3079, burn: 0x2a160c };
function decalMat(map, color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    map, color, transparent: true, alphaTest: 0.08, depthWrite: false, roughness: opts.rough ?? 0.35, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: opts.po ?? -2, polygonOffsetUnits: (opts.po ?? -2) * 2, opacity: opts.opacity ?? 1,
  });
}

// ---------- repère de repos (bind) ----------
function restBones(mesh) {
  const sk = mesh.skeleton, pos = new Map();
  sk.bones.forEach((b, j) => pos.set(b.name, new THREE.Vector3().setFromMatrixPosition(m4.copy(sk.boneInverses[j]).invert())));
  return pos;
}

/** Point du corps et direction de recherche (repère de repos) pour une plaie */
function anchorOf(m, R) {
  const s = m.side === 'R' ? '_r' : '_l';
  const sg = m.side === 'R' ? -1 : m.side === 'L' ? 1 : 0;
  const L = R.get('clavicle_l'), Rr = R.get('clavicle_r');
  const left = v1.subVectors(L, Rr).normalize().clone();
  const up = v2.subVectors(R.get('neck_01'), R.get('pelvis')).normalize().clone();
  const front = new THREE.Vector3().crossVectors(left, up).normalize();   // vers l'avant du corps
  const lerp = (a, b, t) => new THREE.Vector3().lerpVectors(R.get(a), R.get(b), t);
  let p, dir = front.clone(), seg = null;
  const lat = (x) => left.clone().multiplyScalar(x);
  switch (m.region) {
    case 'head': p = R.get('head').clone().addScaledVector(up, 0.1); dir = up.clone().add(front).normalize(); break;
    case 'forehead': p = R.get('head').clone().addScaledVector(up, 0.08); break;
    case 'face': p = R.get('head').clone().addScaledVector(up, 0.04).add(lat(0.03 * sg)); break;
    case 'ear': p = R.get('head').clone().addScaledVector(up, 0.05); dir = lat(sg || 1).normalize(); break;
    case 'neck': p = lerp('neck_01', 'head', 0.45); break;
    case 'shoulder': p = lerp('clavicle' + s, 'upperarm' + s, 0.75); dir = front.clone().add(up).normalize(); break;
    case 'chest': p = lerp('spine_03', 'neck_01', 0.25).add(lat(0.09 * sg)); break;
    case 'heart': p = lerp('spine_03', 'neck_01', 0.1).add(lat(0.06)); break;
    case 'ribs': p = R.get('spine_02').clone().add(lat(0.1 * (sg || 1))); dir = front.clone().add(lat(0.35 * (sg || 1))).normalize(); break;
    case 'abdomen': p = lerp('spine_01', 'spine_02', 0.2).add(lat(0.04 * sg)); break;
    case 'flank': p = R.get('spine_01').clone().add(lat(0.13 * (sg || 1))); dir = lat(sg || 1).normalize(); break;
    case 'pelvis': p = R.get('pelvis').clone().add(lat(0.07 * sg)); break;
    case 'groin': case 'femoral': p = lerp('thigh' + s, 'calf' + s, 0.08); seg = ['thigh' + s, 'calf' + s]; break;
    case 'arm': p = lerp('upperarm' + s, 'lowerarm' + s, 0.5); seg = ['upperarm' + s, 'lowerarm' + s]; break;
    case 'elbow': p = lerp('upperarm' + s, 'lowerarm' + s, 0.97); seg = ['upperarm' + s, 'lowerarm' + s]; break;
    case 'forearm': p = lerp('lowerarm' + s, 'hand' + s, 0.5); seg = ['lowerarm' + s, 'hand' + s]; break;
    case 'hand': p = R.get('hand' + s).clone(); seg = ['lowerarm' + s, 'hand' + s]; break;
    case 'thigh': p = lerp('thigh' + s, 'calf' + s, 0.45); seg = ['thigh' + s, 'calf' + s]; break;
    case 'knee': p = lerp('thigh' + s, 'calf' + s, 0.97); seg = ['thigh' + s, 'calf' + s]; break;
    case 'calf': case 'leg': p = lerp('calf' + s, 'foot' + s, 0.45); seg = ['calf' + s, 'foot' + s]; break;
    case 'ankle': p = lerp('calf' + s, 'foot' + s, 0.93); seg = ['calf' + s, 'foot' + s]; break;
    case 'foot': p = lerp('foot' + s, 'ball' + s, 0.5); dir = up.clone(); break;
    default: p = R.get('spine_02').clone(); break;
  }
  if (m.dos) dir.negate();
  return { p, dir, seg };
}

// ---------- décalque taillé dans le maillage ----------
/** Point de surface le plus en avant, dans la direction donnée, autour de l'ancre */
function surfacePoint(obj, anchor, dir, head) {
  let best = null, ba = -Infinity;
  for (let rr = 0.03; rr <= 0.12 && !best; rr *= 2) {
    obj.traverse((o) => {
      if (!o.isSkinnedMesh || o.userData.decal || SKIP.test(o.name) || (!head && /hair/i.test(o.name))) return;
      const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        v3.fromBufferAttribute(pos, i).applyMatrix4(o.bindMatrix).sub(anchor);
        const along = v3.dot(dir);
        if (along <= 0) continue;
        if (v3.addScaledVector(dir, -along).lengthSq() > rr * rr) continue;
        if (along > ba) { ba = along; best = { mesh: o, i }; }
      }
    });
  }
  return best;
}
function makeDecal(src, ci, radius, mat, offset) {
  const g = src.geometry.userData.lods?.[0] ?? src.geometry, pos = g.attributes.position, nor = g.attributes.normal;
  const si = g.attributes.skinIndex, sw = g.attributes.skinWeight, idx = g.index;
  const sc = src.bindMatrix.getMaxScaleOnAxis() || 1;              // repère du maillage → mètres
  radius /= sc; offset /= sc;
  const c = new THREE.Vector3().fromBufferAttribute(pos, ci), nc = new THREE.Vector3().fromBufferAttribute(nor, ci).normalize();
  const t1 = new THREE.Vector3().crossVectors(nc, Math.abs(nc.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
  const t2 = new THREE.Vector3().crossVectors(nc, t1);
  const r2 = radius * radius, ok = new Map(), P = [], N = [], UV = [], SI = [], SW = [], I = [];
  const take = (k) => {
    if (ok.has(k)) return ok.get(k);
    v1.fromBufferAttribute(pos, k); v2.fromBufferAttribute(nor, k);
    if (v1.distanceToSquared(c) > r2 * 1.6 || v2.dot(nc) < 0.15) { ok.set(k, -1); return -1; }
    const n = P.length / 3;
    v3.subVectors(v1, c);
    P.push(v1.x + v2.x * offset, v1.y + v2.y * offset, v1.z + v2.z * offset);
    N.push(v2.x, v2.y, v2.z);
    UV.push(v3.dot(t1) / (2 * radius) + 0.5, v3.dot(t2) / (2 * radius) + 0.5);
    SI.push(si.getX(k), si.getY(k), si.getZ(k), si.getW(k));
    SW.push(sw.getX(k), sw.getY(k), sw.getZ(k), sw.getW(k));
    ok.set(k, n);
    return n;
  };
  const nTri = idx ? idx.count / 3 : pos.count / 3;
  for (let t = 0; t < nTri; t++) {
    const a = idx ? idx.getX(t * 3) : t * 3, b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, d = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    v1.fromBufferAttribute(pos, a);
    if (v1.distanceToSquared(c) > r2 * 2.2) continue;
    const A = take(a), B = take(b), D = take(d);
    if (A >= 0 && B >= 0 && D >= 0) I.push(A, B, D);
  }
  if (!I.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
  geo.setIndex(I);
  const d = new THREE.SkinnedMesh(geo, mat);
  d.bind(src.skeleton, src.bindMatrix);
  d.position.copy(src.position); d.quaternion.copy(src.quaternion); d.scale.copy(src.scale);
  d.boundingSphere = src.boundingSphere;
  d.renderOrder = 3;
  d.userData.decal = true;
  src.parent.add(d);
  return d;
}

// ---------- garrot : sangle autour du membre, haut sur la cuisse ou le bras ----------
const bandGeo = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true);
const bandMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.8, side: THREE.DoubleSide });
const tabMat = new THREE.MeshStandardMaterial({ color: 0xc62828, roughness: 0.6 });
function makeTourniquet(obj, R, limb, side) {
  const s = side === 'R' ? '_r' : '_l';
  const [a, b, t] = limb === 'arm' ? ['upperarm' + s, 'lowerarm' + s, 0.35] : ['thigh' + s, 'calf' + s, 0.32];
  const A = R.get(a), B = R.get(b);
  if (!A || !B) return null;
  const axis = v1.subVectors(B, A).normalize().clone(), c = new THREE.Vector3().lerpVectors(A, B, t);
  // rayon du membre à cette hauteur (vêtements compris)
  let rad = 0;
  obj.traverse((o) => {
    if (!o.isSkinnedMesh || o.userData.decal || SKIP.test(o.name) || /hair/i.test(o.name)) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v3.fromBufferAttribute(pos, i).applyMatrix4(o.bindMatrix).sub(c);
      const al = v3.dot(axis);
      if (Math.abs(al) > 0.02) continue;
      const r = v3.addScaledVector(axis, -al).length();
      if (r < 0.13 && r > rad) rad = r;
    }
  });
  if (!rad) rad = limb === 'arm' ? 0.05 : 0.08;
  const bone = obj.getObjectByName(a);
  const g = new THREE.Group();
  const band = new THREE.Mesh(bandGeo, bandMat);
  band.scale.set(rad + 0.008, 0.038, rad + 0.008);
  const tab = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.03, 0.02), tabMat);   // languette et tige
  tab.position.set(0, 0, rad + 0.015);
  g.add(band, tab);
  // repère de repos → repère de l'os (l'os porte la sangle, elle suit la pose)
  const inv = boneInverseOf(obj, a);
  if (!bone || !inv) return null;
  const boneRest = inv.clone();                                    // os ← repos
  const local = new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis), new THREE.Vector3(1, 1, 1));
  local.premultiply(boneRest);
  local.decompose(g.position, g.quaternion, g.scale);
  bone.add(g);
  return g;
}
function boneInverseOf(obj, name) {
  let out = null;
  obj.traverse((o) => {
    if (out || !o.isSkinnedMesh) return;
    const j = o.skeleton.bones.findIndex((b) => b.name === name);
    if (j >= 0) out = o.skeleton.boneInverses[j];
  });
  return out;
}

// ---------- amputation : le membre s'arrête au niveau de la plaie ----------
// On raccourcit l'os coupé (le long de son axe) et on réduit à rien ce qui
// est au-delà ; un moignon sanglant ferme le bout (pansé une fois traité).
const CUT = {
  foot: ['calf', 1, 'foot'], ankle: ['calf', 1, 'foot'],
  calf: ['calf', 0.5, 'foot'], leg: ['calf', 0.5, 'foot'], knee: ['thigh', 1, 'calf'],
  thigh: ['thigh', 0.55, 'calf'],
  hand: ['lowerarm', 1, 'hand'], forearm: ['lowerarm', 0.5, 'hand'], elbow: ['upperarm', 1, 'lowerarm'], arm: ['upperarm', 0.55, 'lowerarm'],
};
const stumpGeo = new THREE.SphereGeometry(1, 16, 10);
const stumpMat = new THREE.MeshStandardMaterial({ color: 0x4a0404, roughness: 0.3 });
const stumpBandage = new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.9 });
function makeAmputation(obj, R, m) {
  const c = CUT[m.region];
  if (!c) return null;
  const s = m.side === 'R' ? '_r' : '_l';
  const bone = obj.getObjectByName(c[0] + s), gone = obj.getObjectByName(c[2] + s);
  if (!bone || !gone || !R.get(c[0] + s) || !R.get(c[2] + s)) return null;
  // Le membre raccourci se referme sur son articulation (l'os d'après est réduit à rien) : le moignon est
  // un dôme centré un peu avant, à la largeur qu'a la peau à cet endroit.
  const A = R.get(c[0] + s), B = R.get(c[2] + s), axis = v1.subVectors(B, A).clone(), L = axis.length(), back = 0.12;
  axis.normalize();
  const rs = [];
  obj.traverse((o) => {
    if (!o.isSkinnedMesh || o.userData.decal || SKIP.test(o.name) || /hair/i.test(o.name)) return;
    const pos = o.geometry.attributes.position, sk = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight;
    const ib = o.skeleton.bones.findIndex((q) => q.name === bone.name), ig = o.skeleton.bones.findIndex((q) => q.name === gone.name);
    for (let i = 0; i < pos.count; i++) {
      let wb = 0, wg = 0;                             // sommets de ce membre seulement (pas l'autre jambe)
      for (let j = 0; j < 4; j++) { const q = sk.getComponent(i, j); if (q === ib) wb += sw.getComponent(i, j); else if (q === ig) wg += sw.getComponent(i, j); }
      if (wb + wg < 0.5) continue;
      v3.fromBufferAttribute(pos, i).applyMatrix4(o.bindMatrix).sub(B).multiplyScalar(wb / (wb + wg));
      const al = v3.dot(axis);
      if (Math.abs(al + back * L) < 0.02) rs.push(v3.addScaledVector(axis, -al).length());
    }
  });
  rs.sort((p, q) => p - q);
  const rad = Math.max(0.022, Math.min(0.085, rs[Math.floor(rs.length * 0.8)] ?? 0.04));
  const cap = new THREE.Mesh(stumpGeo, stumpMat);
  cap.position.copy(gone.position).multiplyScalar(1 - back);   // repère de l'os, mis à l'échelle avec lui
  cap.scale.set(rad * 1.05, Math.max(rad * 0.85 / c[1], back * L * 1.35), rad * 1.05);
  bone.add(cap);
  return { bone, len: c[1], gone, cap, i: m.i };
}

// ---------- par victime ----------
export function createBlessures() {
  const careKey = (v) => v.careLog?.length ?? 0;

  function build(p, v) {
    const W = (() => { try { return woundsOf(v); } catch { return []; } })();
    let src = null;
    p.obj.traverse((o) => { if (!src && o.isSkinnedMesh && !SKIP.test(o.name)) src = o; });
    if (!src) return;
    const R = restBones(src);
    if (!R.get('pelvis') || !R.get('clavicle_l')) return;
    p.wounds = [];
    W.forEach((m, i) => {
      if (m.kind === 'tq' || m.kind === 'blast') return;
      const an = anchorOf(m, R);
      const hit = surfacePoint(p.obj, an.p, an.dir, /head|forehead|face|ear/.test(m.region));
      if (!hit) return;
      const bleedKind = BLEED.has(m.kind);
      const big = m.big || m.bad || m.kind === 'amput';
      const rad = (m.kind === 'ear' ? 0.022 : bleedKind ? 0.045 : m.kind === 'burn' ? 0.07 : 0.05) * (big ? 1.55 : 1) * (m.kind === 'amput' ? 1.3 : 1);
      const tex = SPLATS[(i + v.id.length) % SPLATS.length];
      const col = bleedKind || m.kind === 'ear' ? COL.dry : m.kind === 'burn' ? COL.burn : COL.blunt;
      const mat = decalMat(tex, col, { rough: bleedKind ? 0.3 : 0.8, opacity: bleedKind ? 1 : 0.85 });
      const decal = makeDecal(hit.mesh, hit.i, rad, mat, 0.003);
      if (!decal) return;
      p.wounds.push({ m, i, decal, mat, hit, rad, bleedKind, big, dressing: null, pool: null, poolR: 0, state: null });
    });
    // amputations
    p.amputs = W.filter((m) => m.kind === 'amput').map((m) => makeAmputation(p.obj, R, m)).filter(Boolean);
    // garrots déjà en place à l'arrivée (posés par des témoins)
    p.tqs = new Map();
    W.forEach((m) => {
      if (m.kind !== 'tq') return;
      const limb = ARMS.has(m.region) ? 'arm' : LEGS.has(m.region) ? 'leg' : null;
      const key = limb + (m.side ?? 'L');
      if (limb && !p.tqs.has(key)) p.tqs.set(key, makeTourniquet(p.obj, R, limb, m.side ?? 'L'));
    });
    p.woundRest = R;
    p.careSeen = -1;
  }

  // gestes posés : pansements, 3 côtés, garrots
  function applyCare(p, v) {
    const R = p.woundRest;
    for (const c of v.careLog ?? []) {
      if (c.w == null) continue;
      const w = p.wounds.find((x) => x.i === c.w);
      const m = w?.m ?? woundsOf(v)[c.w];
      if (c.action === 'tourniquet' && m) {
        const limb = ARMS.has(m.region) ? 'arm' : LEGS.has(m.region) ? 'leg' : null;
        const key = limb + (m.side ?? 'L');
        if (limb && !p.tqs.has(key)) p.tqs.set(key, makeTourniquet(p.obj, R, limb, m.side ?? 'L'));
      } else if ((c.action === 'compressive' || c.action === 'hemostatic' || c.action === 'chestSeal') && w && !w.dressing) {
        const isSeal = c.action === 'chestSeal';
        const mat = isSeal ? decalMat(seal, 0xe8eef2, { rough: 0.2, po: -4, opacity: 0.85 })
          : decalMat(gauze, c.action === 'hemostatic' ? 0xeee6dc : 0xf4f4f0, { rough: 0.9, po: -4 });
        w.dressing = makeDecal(w.hit.mesh, w.hit.i, w.rad * (isSeal ? 1.9 : 1.5), mat, 0.006);
        if (w.dressing) w.dressing.renderOrder = 4;            // par-dessus la tache
      }
    }
  }

  const gp = new THREE.Vector3(), pel = new THREE.Vector3();
  function update(p, v, now, dt) {
    if (!p.ready) return;
    if (p.wounds === undefined) build(p, v);
    if (!p.wounds) return;
    if (p.careSeen !== careKey(v)) { p.careSeen = careKey(v); applyCare(p, v); }
    // amputations : réappliquées après l'animation (qui remet les échelles des os)
    for (const a of p.amputs ?? []) {
      a.bone.scale.y = a.len;
      a.gone.scale.setScalar(1e-4);
      a.bone.updateMatrixWorld(true);
      const dressed = (v.careLog ?? []).some((c) => c.w === a.i && (c.action === 'compressive' || c.action === 'hemostatic'));
      a.cap.material = dressed ? stumpBandage : stumpMat;
    }
    const ev = v.evac?.state;
    const onFloor = ev !== 'walking' && ev !== 'loading' && ev !== 'transport';
    // état du saignement : relu de temps en temps (il change avec les gestes et le temps)
    if (!(now < p.woundAt)) {
      p.woundAt = now + 0.8;
      for (const w of p.wounds) {
        if (!w.bleedKind) continue;
        let st;
        try { st = woundBleed(v, w.i); } catch { st = null; }
        if (v.status === 'DEAD') st = 'stop';
        st ??= 'dry';
        if (st !== w.state) {
          w.state = st;
          w.mat.color.setHex(COL[st] ?? COL.dry);
          w.mat.roughness = st === 'bleed' ? 0.18 : st === 'slow' ? 0.3 : 0.75;
        }
      }
    }
    // flaques : sous les hémorragies graves ou actives, sur le côté du corps
    for (const w of p.wounds) {
      const want = w.bleedKind && (w.state === 'bleed' || w.state === 'slow' || w.big);
      if (!want) { if (w.pool) w.pool.visible = false; continue; }
      if (!w.pool) {
        const mat = new THREE.MeshStandardMaterial({ map: POOLS[w.i % POOLS.length], color: 0x5a0000, transparent: true, alphaTest: 0.1, depthWrite: false,
          roughness: 0.12, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -10 });
        w.pool = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), mat);
        w.pool.rotation.y = (w.i * 2.4 + v.id.length) % 6.28;
        w.pool.renderOrder = 1;
        p.group.add(w.pool);
        w.poolR = w.big ? 0.16 : 0.08;
      }
      w.pool.visible = onFloor;
      if (!onFloor) continue;
      // grandit tant que ça saigne
      const target = w.state === 'bleed' ? (w.big ? 0.42 : 0.26) : w.state === 'slow' ? (w.big ? 0.32 : 0.2) : (w.big ? 0.24 : 0.12);
      if (w.poolR < target) w.poolR = Math.min(target, w.poolR + dt * 0.012);
      w.pool.material.color.setHex(w.state === 'bleed' ? 0x5a0000 : w.state === 'slow' ? 0x4a0202 : 0x2e0504);
      // sous la plaie, poussée vers l'extérieur du corps
      const mesh = w.hit.mesh;
      mesh.getVertexPosition(w.hit.i, gp).applyMatrix4(mesh.matrixWorld).sub(p.group.position);
      const pb = p.obj.getObjectByName('pelvis');
      if (pb) { pb.getWorldPosition(pel).sub(p.group.position); }
      const out = v1.set(gp.x - pel.x, 0, gp.z - pel.z);
      const L = out.length();
      if (L > 1e-3) out.multiplyScalar(1 / L); else out.set(0, 0, 0);
      w.pool.position.set(gp.x + out.x * w.poolR * 0.5, 0.005, gp.z + out.z * w.poolR * 0.5);
      w.pool.scale.setScalar(w.poolR);
    }
  }

  return { update };
}
