// ============================================================
//  Vue 3D : personnages allégés (niveaux de détail, hors champ)
// ============================================================
//  Les fichiers sortis de outils/optimiser_modeles.mjs contiennent, pour
//  chaque pièce, deux versions plus légères (« <nom>__lod1 », « __lod2 ») qui
//  partagent les sommets de la version complète. Selon la taille du
//  personnage à l'écran, on change seulement la liste des triangles.

import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const FIN = /eyelash|eyebrow/i, YEUX = /low-?poly/i;      // cils, sourcils ; yeux
const TEX = /^[0-9a-f]{10}\.webp$/;                       // texture partagée (modeles/persos/tex/)
// un personnage tient toujours dans cette sphère autour de son point d'appui, quelle que soit la pose
const RAYON = 2.6;
// pixels d'écran par mètre : au-dessus de PRES, modèle complet ; sous LOIN, le plus léger
const PRES = 260, LOIN = 48, MARGE = 1.12;                // marge : pas d'aller-retour au seuil

const partagees = new Map();
const commune = (t) => {
  if (!t || !TEX.test(t.name)) return t;
  if (!partagees.has(t.name)) partagees.set(t.name, t);
  return partagees.get(t.name);
};

/** Une fois par fichier : range les versions légères avec leur modèle, met en commun les textures */
export function preparer(gltf) {
  const pieces = new Map(), legers = [];
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.name.match(/^(.*)__lod(\d)$/);
    if (m) legers.push([m[1], +m[2], o]); else pieces.set(o.name, o);
    for (const mat of [o.material].flat()) { mat.map = commune(mat.map); mat.normalMap = commune(mat.normalMap); }
  });
  for (const [nom, l, o] of legers) {
    const plein = pieces.get(nom)?.geometry;
    if (plein) {
      (plein.userData.lods ??= [plein])[l] = o.geometry;
      o.geometry.userData.lods = plein.userData.lods;      // le modèle complet reste accessible (plaies, pansements)
    }
    o.removeFromParent();
  }
  return gltf;
}

/** Copie d'un personnage : un seul squelette pour toutes ses pièces (au lieu d'un par pièce) */
export function cloner(source) {
  const obj = SkeletonUtils.clone(source), pieces = [];
  let sk = null;
  obj.traverse((o) => {
    if (!o.isMesh) return;
    o.receiveShadow = true;
    o.castShadow = !FIN.test(o.name) && !YEUX.test(o.name);   // cachés dans la tête : pas d'ombre propre
    if (o.isSkinnedMesh) {
      if (sk && sk.bones.length === o.skeleton.bones.length && sk.bones.every((b, i) => b === o.skeleton.bones[i])) o.skeleton = sk;
      else sk ??= o.skeleton;
      // la boîte de repos ne suit pas les poses allongées : sphère assez large pour toutes
      o.boundingSphere = new THREE.Sphere(new THREE.Vector3(), RAYON);
    }
    pieces.push({ o, lods: o.geometry.userData.lods ?? null, fin: FIN.test(o.name) });
  });
  return { obj, pieces };
}

/** Champ de la caméra, relevé une fois par image */
export function createChamp() {
  const frustum = new THREE.Frustum(), m = new THREE.Matrix4(), s = new THREE.Sphere(), oeil = new THREE.Vector3();
  let focale = 1;
  return {
    relever(cam, hauteurPx) {
      cam.updateMatrixWorld();
      frustum.setFromProjectionMatrix(m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      oeil.setFromMatrixPosition(cam.matrixWorld);
      focale = hauteurPx / (2 * Math.tan(cam.fov * Math.PI / 360));
    },
    /** Choisit le niveau de détail du personnage p posé en `pos` ; renvoie false s'il est hors champ */
    suivre(p, pos) {
      s.center.copy(pos); s.radius = RAYON;
      if (!frustum.intersectsSphere(s)) return false;
      const px = focale / Math.max(0.1, oeil.distanceTo(pos)), a = p.lod ?? -1;
      const l = px > (a === 0 ? PRES / MARGE : PRES) ? 0 : px > (a >= 0 && a < 2 ? LOIN / MARGE : LOIN) ? 1 : 2;
      if (l !== a) {
        p.lod = l;
        for (const { o, lods, fin } of p.pieces) {
          if (lods) o.geometry = lods[l] ?? lods[0];
          if (fin) o.visible = l < 2;
        }
      }
      return true;
    },
  };
}

/** Boîte (monde) d'un personnage dans sa pose, sur un sommet sur dix : sert au clic, à quelques mm près */
const vt = new THREE.Vector3();
export function boitePose(p, box) {
  box.makeEmpty();
  for (const { o, fin } of p.pieces) {
    if (fin) continue;
    const n = o.geometry.attributes.position.count;
    for (let i = 0; i < n; i += 10) box.expandByPoint(o.getVertexPosition(i, vt).applyMatrix4(o.matrixWorld));
  }
  return box;
}
