// ============================================================
//  Vue 3D (Three.js) : décor modélisé (ou relief du plan) + personnages Blender
// ============================================================
//  La simulation ne change pas : cette vue lit state.victims et
//  l'équipe à chaque image et les montre en 3D. Le canvas 2D reste
//  au-dessus (transparent) pour les bulles, badges et infobulles.
//
//  Décor : scenario.vue3d.modele (glTF, ex. outils/blender/bataclan.py)
//  ou, à défaut, relief extrudé depuis le plan (outils/relief.py) :
//   relief.png    hauteur des murs, sièges, scène… (1 niveau = 1 cm)
//   lumieres.json sorties de secours, projecteurs, sols surélevés
//  Personnages : modeles/persos/*.glb (outils/blender/personnages.py)

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { TRIAGE, STATUS, CONFIG } from '../config.js';
import { posture } from '../figures.js';
import { victimZ } from '../nav.js';
import { record3D, take3D } from '../equipes.js';
import { createAccessoires } from './accessoires.js';
import { createBlessures } from './blessures.js';
import { createPosture, rythme } from './posture.js';
import { createCasting, varier } from './apparence.js';
import { preparer, cloner, createChamp, boitePose } from './allege.js';
import { chargerLumiere, installerLumiere, prendreReflets, avecSondes } from './lumiere3d.js';
import { poserMatieres } from './matieres.js';
import { createRendu } from './rendu.js';

const MODELES = 'modeles/persos/';
const CREW = ['medecin', 'infirmier', 'ambulancier'];

// petit hachage stable (choix du modèle, orientation…)
function hash(s) {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
}

function loadImg(url) {
  return new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = url; });
}

function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Le scénario a-t-il un décor 3D ? (et le navigateur, WebGL 2 ?)
export async function has3D(scenario) {
  try {
    if (!document.createElement('canvas').getContext('webgl2')) return false;
    const url = scenario.vue3d ? (scenario.vue3d.dossier ?? scenario.base) + scenario.vue3d.modele : scenario.base + 'relief.png';
    const r = await fetch(url, { method: 'HEAD' });
    return r.ok;
  } catch { return false; }
}

// ---------- Salle : maillage du relief (rectangles fusionnés) ----------

// wallH : murs coupés à mi-hauteur (vue en coupe), pour voir dans les pièces
function buildVenue(relief, cell, k, plan, wallH = 1.5) {
  const { w, h, d } = relief;
  const used = new Uint8Array(w * h);
  const pos = [], uv = [], col = [], idx = [];
  const s = cell * k;                                    // taille d'une cellule en mètres
  const quad = (a, b, c, e, shade) => {
    const n = pos.length / 3;
    for (const [p, sh] of [[a, shade[0]], [b, shade[1]], [c, shade[2]], [e, shade[3]]]) {
      pos.push(p[0] * s, p[1], p[2] * s);
      uv.push((p[3] ?? p[0]) * cell / plan.w, 1 - (p[4] ?? p[2]) * cell / plan.h);
      col.push(sh, sh, sh);
    }
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]);
  // un côté a-t-il au moins une cellule voisine plus basse ?
  const lowerAlong = (x0, y0, x1, y1, dx, dy, hv) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (at(x + dx, y + dy) < hv) return true;
    return false;
  };
  const TOP = 1, HI = 0.5, LO = 0.16;                    // ombrage figé : pied des murs plus sombre
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x, hv = d[i];
      if (!hv || used[i]) continue;
      let x2 = x;
      while (x2 + 1 < w && d[i + x2 + 1 - x] === hv && !used[i + x2 + 1 - x]) x2++;
      let y2 = y;
      grow: while (y2 + 1 < h) {
        for (let xx = x; xx <= x2; xx++) { const j = (y2 + 1) * w + xx; if (d[j] !== hv || used[j]) break grow; }
        y2++;
      }
      for (let yy = y; yy <= y2; yy++) used.fill(1, yy * w + x, yy * w + x2 + 1);
      const H = hv >= 200 ? wallH : hv / 100, X0 = x, X1 = x2 + 1, Y0 = y, Y1 = y2 + 1;
      quad([X0, H, Y0], [X0, H, Y1], [X1, H, Y1], [X1, H, Y0], [TOP, TOP, TOP, TOP]);
      // côtés (texture du bord supérieur étirée vers le bas)
      if (lowerAlong(x, y, x2, y, 0, -1, hv)) quad([X1, H, Y0], [X1, 0, Y0, X1, Y0], [X0, 0, Y0, X0, Y0], [X0, H, Y0], [HI, LO, LO, HI]);
      if (lowerAlong(x, y2, x2, y2, 0, 1, hv)) quad([X0, H, Y1], [X0, 0, Y1, X0, Y1], [X1, 0, Y1, X1, Y1], [X1, H, Y1], [HI, LO, LO, HI]);
      if (lowerAlong(x, y, x, y2, -1, 0, hv)) quad([X0, H, Y0], [X0, 0, Y0, X0, Y0], [X0, 0, Y1, X0, Y1], [X0, H, Y1], [HI, LO, LO, HI]);
      if (lowerAlong(x2, y, x2, y2, 1, 0, hv)) quad([X1, H, Y1], [X1, 0, Y1, X1, Y1], [X1, 0, Y0, X1, Y0], [X1, H, Y0], [HI, LO, LO, HI]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

async function loadRelief(url) {
  const img = await loadImg(url);
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0);
  const px = x.getImageData(0, 0, img.width, img.height).data;
  const d = new Uint8Array(img.width * img.height);
  for (let i = 0; i < d.length; i++) d[i] = px[i * 4];
  return { w: img.width, h: img.height, d };
}

// ---------- Choix du personnage et de son attitude ----------

const LYING = new Set(['allonge', 'inconscient', 'jambes', 'flechi', 'appel', 'pls']);

function clipFor(v) {
  const ev = v.evac?.state;
  if (ev === 'walking') return 'marche';
  if (ev === 'loading' || ev === 'transport') return 'allonge';
  if (v.status === STATUS.DEAD) return 'inconscient';
  switch (v.position) {
    case 'pls': return 'pls';
    case 'posSit': return 'demi_assis';
    case 'posLegs': return 'jambes';
    case 'posFlexed': return 'flechi';
    case 'posFlat': return 'allonge';
    default: break;
  }
  const p = posture(v);
  if (p === 'still') return 'inconscient';
  if (p === 'sit') return 'assis';
  if (p === 'pls') return 'pls';
  if (v.care?.blanket || v.care?.oxygen) return 'allonge';      // couverte / sous masque : elle ne s'agite plus
  return hash(v.id + 'appel') < 0.35 ? 'appel' : 'allonge';
}

// ---------- Scène ----------

export async function createScene3D({ scenario, plan, planImage, camera, mobile = false, team = null, nav = null }) {
  const k = camera.k;
  record3D(true);                            // intervenants en 3D (equipes.js note, la scène dessine)
  let style = '3d';                          // victimes : modèles 3D, cartes ou personnages dessinés (js/victimes3d.js)
  const V = scenario.vue3d ?? null;          // décor modélisé (Blender) ; sinon relief extrudé depuis le plan
  const [relief, lum, lieu] = await Promise.all([
    V ? null : loadRelief(scenario.base + 'relief.png'),
    fetch(scenario.base + (V?.lumieres ?? 'lumieres.json')).then((r) => r.json()).catch(() => ({ cell: 3, lumieres: [], sols: [] })),
    V ? new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync((V.dossier ?? scenario.base) + V.modele) : null,
  ]);
  // lumière calculée par Blender : remplace les lampes fixes (sinon, éclairage temps réel comme avant)
  const cuite = lieu ? await chargerLumiere(scenario.base, lum.cuisson) : null;
  if (cuite) installerLumiere(cuite);
  const cell = relief ? (lum.cell ?? Math.round(plan.w / relief.w)) : 1;

  // --- rendu WebGL, sous le canvas 2D ---
  const canvas = document.createElement('canvas');
  canvas.id = 'board3d';
  const board = document.getElementById('board');
  board.parentNode.insertBefore(canvas, board);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 1.25 : 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = cuite ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = cuite ? 1.5 : 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05060a);
  scene.fog = new THREE.FogExp2(0x05060a, 0.006);

  const W = plan.w * k, H = plan.h * k;
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(W * 8, H * 8), new THREE.MeshStandardMaterial({ color: 0x07080b, roughness: 1 }));
  outside.rotation.x = -Math.PI / 2;
  // fond sombre sous le décor : plus bas que le plus bas des sols (plage en contrebas)
  outside.position.set(W / 2, Math.min(0, ...(lum.sols ?? []).map((s) => (s.h ?? 0) * 1.4)) - 0.03, H / 2);
  outside.receiveShadow = true;
  scene.add(outside);

  if (lieu) {
    // --- décor modélisé : matériaux et textures du fichier glTF ---
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    lieu.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      for (const m of [o.material].flat()) {
        if (m.map) m.map.anisotropy = aniso;
        if (cuite && !m.lightMap) { m.lightMap = cuite.carte; m.lightMapIntensity = cuite.plafond * cuite.force * Math.PI; }
        if (m.emissive?.getHex() && m.emissiveIntensity >= 1) m.toneMapped = false;   // enseignes, BAES, gyrophares : éclat franc
      }
    });
    await poserMatieres(lieu.scene, aniso, mobile);
    lieu.scene.updateMatrixWorld(true);
    lieu.scene.traverse((o) => { o.matrixAutoUpdate = false; });      // décor immobile
    scene.add(lieu.scene);
  } else {
    // --- sol : le plan de salle, murs extrudés depuis relief.png ---
    const planTex = new THREE.Texture(planImage);
    planTex.colorSpace = THREE.SRGBColorSpace;
    planTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    planTex.needsUpdate = true;
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(W, H),
      // le plan garde sa propre luminosité (émissif) : on n'a pas à sur-éclairer la salle,
      // ce qui brûlerait les personnages
      new THREE.MeshStandardMaterial({ map: planTex, emissiveMap: planTex, emissive: 0xffffff, emissiveIntensity: mobile ? 0.75 : 0.5, roughness: 0.78, metalness: 0.05 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(W / 2, 0, H / 2);
    floor.receiveShadow = true;
    scene.add(floor);
    const venue = new THREE.Mesh(
      buildVenue(relief, cell, k, plan),
      new THREE.MeshStandardMaterial({ map: planTex, emissiveMap: planTex, emissive: 0xffffff, emissiveIntensity: mobile ? 0.45 : 0.28, vertexColors: true, roughness: 0.85, metalness: 0.02 }),
    );
    venue.castShadow = true;
    venue.receiveShadow = true;
    scene.add(venue);
  }

  // hauteur du sol sous un point du plan : la plus haute surface qui le couvre
  // (scène, praticable, gradins, galeries ; escaliers en pente)
  const sols = lum.sols ?? [];
  const floorAt = (px, py) => {
    let h = null;                                           // (une plage peut être plus basse que 0)
    for (const s of sols) {
      if (!inPoly(px, py, s.poly)) continue;
      let v = s.h ?? 0;
      if (s.rampe) {
        const r = s.rampe, t = Math.min(1, Math.max(0, ((r.axe === 'y' ? py : px) - r.de[0]) / (r.a[0] - r.de[0])));
        v = r.de[1] + (r.a[1] - r.de[1]) * t;
      }
      if (h == null || v > h) h = v;
    }
    return h ?? 0;
  };

  // --- lumières ---
  const hemi = new THREE.HemisphereLight(0x9aa8d0, 0x2a2228, lieu ? (mobile ? 1.3 : 0.75) : (mobile ? 1.5 : 0.9));
  hemi.intensity *= cuite ? 0.06 : lum.ambiance?.ciel ?? 1;                // réglage propre au lieu
  scene.add(hemi);
  const moon = new THREE.DirectionalLight(0xa8b8ff, mobile ? 0.8 : 0.5);
  moon.position.set(W * 0.3, 40, H * 1.2);
  moon.target.position.set(W / 2, 0, H / 2);
  moon.intensity *= lum.ambiance?.lune ?? 1;
  if (!cuite) scene.add(moon, moon.target);

  const glowMat = (c) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
  const gyros = [];                                         // gyrophares : clignotent dans render()
  // nombre de lumières limité (chaque lampe coûte sur chaque pixel)
  const budget = { exit: mobile ? 0 : 4, scene: mobile ? 2 : 6, bar: mobile ? 1 : 3, hall: mobile ? 1 : 3, chaud: mobile ? 0 : 3,
    applique: mobile ? 0 : 4, rue: mobile ? 1 : 2, gyro: mobile ? 2 : 4, enseigne: 1, pma: 1, regie: 0,
    secours: mobile ? 2 : 6, neon: mobile ? 1 : 3, phare: mobile ? 0 : 1, feu: 1, guirlande: mobile ? 1 : 3, globe: mobile ? 2 : 6 };
  const used = {};
  const take = (t) => (used[t] = (used[t] ?? 0) + 1) <= (budget[t] ?? 0);
  const POINT = {            // couleur, intensité, portée
    exit: [0x30ff70, 2.5, 4], bar: [0xffa050, 10, 8], hall: [0xfff0dd, 8, 10], chaud: [0xffc080, 4, 5],
    applique: [0xffb070, 5, 7], rue: [0xffb060, 40, 20], enseigne: [0xff2010, 12, 9], pma: [0xffffff, 10, 9], regie: [0x5080ff, 3, 4],
    secours: [0xff2a18, 9, 9], neon: [0xdcecff, 12, 9], phare: [0xfff0cc, 6, 7], feu: [0xff7a20, 5, 6], guirlande: [0xffc070, 7, 8],
    globe: [0xffd6a0, 34, 17],
  };
  const feux = [], fumees = [];                             // flammes résiduelles (vacillent), nappes de fumée (dérivent)
  // fumée : quelques grandes taches floues qui montent et tournent lentement
  let texFumee = null;
  function ajouterFumee(l, x, z) {
    if (!texFumee) {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d');
      for (let i = 0; i < 26; i++) {
        const a = hash('a' + i) * 6.28, d = hash('d' + i) * 34, r = 14 + hash('r' + i) * 22;
        const cx = 64 + Math.cos(a) * d, cy = 64 + Math.sin(a) * d;
        const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r);
        gr.addColorStop(0, 'rgba(255,255,255,0.13)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      }
      texFumee = new THREE.CanvasTexture(c);
    }
    for (let i = 0; i < (mobile ? 1 : 3); i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texFumee, color: cuite ? 0x262321 : 0x4c4a4a, transparent: true, opacity: 0, depthWrite: false, rotation: hash(l.x + 'f' + i) * 6.28 }));
      s.scale.setScalar((l.r ?? 2) * 2);
      s.raycast = () => {};                                 // ne gêne pas les clics
      scene.add(s);
      fumees.push({ s, x, z, h: l.h ?? 2, r: l.r ?? 2, t: i / 3 + hash(l.y + 'p' + i) * 0.2, v: (hash(l.x + 'v' + i) - 0.5) * 0.12 });
    }
  }
  function animerAmbiance(now, dt) {
    for (const f of feux) f.p.intensity = f.i * (0.7 + 0.3 * Math.sin(now * 11) * Math.sin(now * 7.3 + 1) + 0.15 * Math.sin(now * 23));
    for (const f of fumees) {
      f.t = (f.t + dt / 14) % 1;
      const t = f.t;
      f.s.position.set(f.x + f.v * t * 10, f.h + t * 1.6, f.z + f.v * t * 6);
      f.s.scale.setScalar(f.r * (1.5 + t * 1.3));
      f.s.material.rotation += f.v * dt;
      f.s.material.opacity = Math.sin(Math.PI * t) * 0.5;
    }
  }

  const VIVES = new Set(['gyro', 'feu', 'fumee']);            // tout le reste est dans la lumière précalculée
  for (const l of lum.lumieres ?? []) {
    if (cuite && !VIVES.has(l.type)) continue;
    const x = l.x * k, z = l.y * k;
    if (!lieu && l.type === 'exit') {
      // ancien décor : pavé lumineux + halo rouge
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.42), glowMat(new THREE.Color(3, 0.25, 0.18)));
      sign.position.set(x, 1.75, z);
      scene.add(sign);
      if (!mobile) {
        const p = new THREE.PointLight(0xff2a18, 6, 7, 1.6);
        p.position.set(x, 1.6, z);
        scene.add(p);
      }
    } else if (l.type === 'scene') {
      if (!take('scene')) continue;
      const colors = [0xff3d9a, 0x5a6bff, 0xffb347];
      const c = colors[(used.scene - 1) % 3];
      if (lieu && l.cible) {
        const sp = new THREE.SpotLight(c, 60, 14, 0.5, 0.6, 1.4);
        sp.position.set(x, l.h ?? 5.4, z);
        sp.target.position.set(l.cible[0] * k, floorAt(l.cible[0], l.cible[1]), l.cible[1] * k);
        scene.add(sp, sp.target);
      } else {
        const sp = new THREE.SpotLight(c, 45, 22, 0.42, 0.7, 1.4);
        sp.position.set(x, 7.5, z + 3);
        sp.target.position.set(x + (hash(l.y) - 0.5) * 3, floorAt(l.x, l.y), z + 4);
        scene.add(sp, sp.target);
      }
    } else if (l.type === 'gyro') {
      if (!take('gyro')) continue;
      const p = new THREE.PointLight(0x2a5cff, 0, 14, 1.6);
      p.position.set(x, (l.h ?? 2) + 0.3, z);
      scene.add(p);
      gyros.push({ p, phase: hash(l.x + ':' + l.y) * 6.28 });
    } else if (l.type === 'fumee') {
      ajouterFumee(l, x, z);
    } else if (POINT[l.type] && lieu) {
      if (!take(l.type)) continue;
      const [c, i, d] = POINT[l.type];
      const p = new THREE.PointLight(c, i * (l.i ?? 1), d, 1.6);
      p.position.set(x, l.h ?? (l.type === 'rue' ? 5.5 : 2.6), z);
      scene.add(p);
      if (l.type === 'feu') feux.push({ p, i });
    }
  }

  // lampe torche : tenue par le regard du joueur, elle suit le curseur
  const torch = new THREE.SpotLight(0xffe7c4, mobile ? 30 : 38, 0, 0.36, 0.55, 1.25);
  torch.castShadow = true;
  torch.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024);
  torch.shadow.bias = -0.0004;
  torch.shadow.normalBias = 0.03;
  torch.shadow.camera.near = 0.5;
  torch.shadow.camera.far = 80;
  scene.add(torch, torch.target);
  // lanterne de l'équipe : petite lumière chaude autour du SMUR
  const lantern = new THREE.PointLight(0xffd29a, 6, 9, 2);
  scene.add(lantern);

  // reflets : le lieu pris une fois, à hauteur d'homme, au milieu de la zone des victimes
  if (cuite) {
    const c = lum.centre ?? [plan.w / 2, plan.h / 2];
    scene.environment = prendreReflets(renderer, scene, [c[0] * k, floorAt(...c) + 2.2, c[1] * k]);
  }

  // --- post-traitement : halo des lumières vives ---
  const rendu = mobile ? null : createRendu(renderer, scene, camera.cam);

  // --- personnages ---
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const champ = createChamp();
  const gltfs = new Map();
  const loadModel = (id) => {
    if (!gltfs.has(id)) gltfs.set(id, loader.loadAsync(MODELES + id + '.glb').then((g) => { g.userData.id = id; return preparer(g); }));
    return gltfs.get(id);
  };
  // Les matériaux exportés par MPFB sont tous en « transparence » : on les
  // rend opaques (peau, vêtements, yeux) ou découpés (cils, sourcils, cheveux),
  // sinon les couches se mélangent mal à l'affichage.
  function fixMaterials(gltf, id) {
    if (gltf.userData.fixed) return;
    gltf.userData.fixed = true;
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of [o.material].flat()) {
        const n = (m.name ?? '').toLowerCase();
        const fine = /eyebrow|eyelash|hair|short0|long0|bob0|ponytail|braid|afro/.test(n);
        m.transparent = false;
        m.depthWrite = true;
        m.alphaTest = fine ? 0.45 : 0.5;
        m.alphaToCoverage = fine && !mobile;
        m.side = fine ? THREE.DoubleSide : THREE.FrontSide;
        m.clearcoat = 0;
        m.roughness = /body/.test(n) ? 0.62 : 0.88;
        if (/\.body$|^body$/.test(n)) skin(m);
        if (/worksuit/.test(n) && /medecin|infirmier|ambulancier/.test(id)) m.color.setScalar(0.85);   // jaune fluo et blanc moins éblouissants sous la lampe
        m.needsUpdate = true;
      }
    });
  }
  // Peau : la lumière diffuse un peu sous la surface (ombres adoucies, plus
  // rouges à la limite ombre/lumière) et un léger velouté rasant, au lieu du
  // rendu plastique d'un matériau standard.
  const SKIN_CHUNK = THREE.ShaderChunk.lights_physical_pars_fragment
    .replace('vec3 irradiance = dotNL * directLight.color;',
      'vec3 irradiance = dotNL * directLight.color;\n\tvec3 skinIrr = directLight.color * clamp( ( vec3( dot( geometryNormal, directLight.direction ) ) + vec3( 0.5, 0.22, 0.14 ) ) / vec3( 1.5, 1.22, 1.14 ), 0.0, 1.0 );')
    .replace('reflectedLight.directDiffuse += irradiance * diffuseBRDF', 'reflectedLight.directDiffuse += skinIrr * diffuseBRDF');
  const skinOK = SKIN_CHUNK.includes('skinIrr * diffuseBRDF');
  function skin(m) {
    m.roughness = 0.56;
    if (m.isMeshPhysicalMaterial) {
      m.sheen = 0.35; m.sheenRoughness = 0.55; m.sheenColor.setRGB(0.55, 0.32, 0.28);
      m.specularIntensity = 0.6;
    }
    if (!skinOK) return;
    m.onBeforeCompile = (sh) => {
      avecSondes(sh);
      sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', SKIN_CHUNK);
    };
    m.customProgramCacheKey = () => 'peau';
  }
  function instantiate(gltf) {
    fixMaterials(gltf, gltf.userData.id);
    const { obj, pieces } = cloner(gltf.scene);
    const mixer = new THREE.AnimationMixer(obj);
    const clips = new Map(gltf.animations.map((a) => [a.name, a]));
    return { obj, pieces, mixer, clips, actions: new Map(), cur: null };
  }
  function play(p, name, fade = 0.45) {
    if (p.cur === name || !p.clips.has(name)) return;
    let a = p.actions.get(name);
    if (!a) { a = p.mixer.clipAction(p.clips.get(name)); p.actions.set(name, a); }
    const old = p.cur ? p.actions.get(p.cur) : null;
    a.reset().setEffectiveWeight(1).play();
    if (old) { a.crossFadeFrom(old, fade, false); }
    p.cur = name;
  }

  // anneaux au sol (tri, survol, état critique)
  const ringGeo = new THREE.RingGeometry(0.78, 0.92, 48).rotateX(-Math.PI / 2);
  const thinGeo = new THREE.RingGeometry(0.96, 1.02, 48).rotateX(-Math.PI / 2);
  const discGeo = new THREE.CircleGeometry(0.78, 40).rotateX(-Math.PI / 2);
  // marquages au sol : décalés en profondeur pour ne jamais se mêler au parquet (scintillement)
  const ringMat = (c, o = 0.9) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  const TRI = Object.fromEntries(Object.entries(TRIAGE).map(([key, t]) => [key, new THREE.Color(t.color).multiplyScalar(2.4)]));

  const people = new Map();                      // id victime → personnage
  const acc = createAccessoires();
  const bl = createBlessures();
  const pose = createPosture();                  // postures propres à chaque victime, gestes, agitation
  const modelFor = createCasting(mobile);         // un modèle par victime, le moins répété possible
  const box = new THREE.Box3(), hitPt = new THREE.Vector3();

  function addVictim(v) {
    const p = { v, no: people.size, ready: false, obj: null, hit: new THREE.Box3(), boxClip: null, last: { x: v.x, y: v.y }, yaw: hash(v.id + 'yaw') * Math.PI * 2 };
    const g = new THREE.Group();
    p.group = g;
    p.ring = new THREE.Mesh(ringGeo, ringMat(0xffffff));
    p.disc = new THREE.Mesh(discGeo, ringMat(0xffffff, cuite ? 0.05 : 0.12));
    p.halo = new THREE.Mesh(thinGeo, ringMat(0xb8c4d0, 0.7));
    p.crit = new THREE.Mesh(thinGeo, ringMat(0xff2a1e, 0.8));
    for (const m of [p.ring, p.disc, p.halo, p.crit]) { m.position.y = 0.06; m.renderOrder = 2; m.visible = false; g.add(m); }
    scene.add(g);
    people.set(v.id, p);
    const mid = modelFor(v);
    loadModel(mid).then((gltf) => {
      Object.assign(p, instantiate(gltf));
      p.obj.userData.model = mid;
      varier(p.obj, v.id);                       // couleurs du haut, du pantalon, des cheveux propres à la victime
      // léger écart de taille entre personnes ; un enfant a la taille de son âge (modèles : 10 ans, 1,38 m)
      const age = +v.clinical?.age;
      const enfant = age > 0 && age < 14 ? (0.86 + (Math.max(1, age) - 2) * 0.0645) / 1.38 : 1;
      p.obj.scale.setScalar((0.94 + hash(v.id + 's') * 0.1) * enfant);
      g.add(p.obj);
      p.ready = true;
    }).catch((e) => console.warn('Personnage 3D indisponible :', e));
  }

  // --- équipe SMUR du joueur (trio) ---
  const crew = [];
  const crewState = { x: 0, y: 0, moving: false, heading: 0 };
  const reach = new THREE.Group();
  const reachRing = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 96).rotateX(-Math.PI / 2), ringMat(0x78c8ff, 0.75));
  const reachDisc = new THREE.Mesh(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), ringMat(0x78c8ff, cuite ? 0.012 : 0.06));
  // fantôme du cercle, visible à travers le décor (équipe sous le balcon)
  const reachGhost = new THREE.Mesh(reachRing.geometry, new THREE.MeshBasicMaterial({ color: 0x78c8ff, transparent: true, opacity: 0.3, depthTest: false, depthWrite: false, toneMapped: false }));
  reachGhost.renderOrder = 3;
  reach.add(reachRing, reachDisc, reachGhost);
  reach.position.y = 0.06;
  reach.renderOrder = 2;
  reach.visible = false;
  scene.add(reach);
  const PATH_MAX = 96;                            // trajet réel (il contourne les obstacles)
  const pathGeo = new THREE.BufferGeometry();
  pathGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PATH_MAX * 3), 3));
  const path = new THREE.Line(pathGeo, new THREE.LineDashedMaterial({ color: 0x78c8ff, dashSize: 0.5, gapSize: 0.35, transparent: true, opacity: 0.9, toneMapped: false }));
  path.visible = false;
  path.renderOrder = 3;
  scene.add(path);
  if (team) {
    // l'équipe du joueur : médecin, infirmière, ambulancier (tenues des planches dessinées)
    Promise.all(CREW.map(loadModel)).then((gl) => {
      gl.forEach((gltf, i) => {
        const p = instantiate(gltf);
        scene.add(p.obj);
        play(p, 'debout');
        p.mixer.setTime(i * 0.7);
        crew.push(p);
      });
    }).catch((e) => console.warn('Équipe 3D indisponible :', e));
  }

  // décalages du trio : en marche (colonne), à l'arrêt (en cercle), autour d'une victime (à genoux)
  // (0 : médecin devant ; 1 : infirmière ; 2 : ambulancier, à la radio pendant l'examen)
  const FORM = [[0, 0], [-0.75, 0.7], [0.75, 0.75]];
  function updateCrew(dt, now, examined) {
    if (!team || !crew.length) return;
    const t = team;
    const dx = t.x - crewState.x, dy = t.y - crewState.y;
    const moved = Math.hypot(dx, dy);
    crewState.moving = moved > 0.02;
    if (crewState.moving) crewState.heading = Math.atan2(dx, dy);
    crewState.x = t.x; crewState.y = t.y;
    const kneel = examined && !crewState.moving;
    crew.forEach((p, i) => {
      let px, pz, face;
      if (kneel) {
        const a = crewState.heading + Math.PI + (i - 1) * 0.9;
        px = examined.x * k + Math.sin(a) * 0.85;
        pz = examined.y * k + Math.cos(a) * 0.85;
        face = Math.atan2(examined.x * k - px, examined.y * k - pz);
        play(p, i === 2 ? 'radio' : 'genou');
      } else {
        const [ox, oz] = FORM[i];
        const h = crewState.heading, c = Math.cos(h), s = Math.sin(h);
        px = t.x * k + ox * c + oz * s;
        pz = t.y * k - ox * s + oz * c;
        face = h;
        play(p, crewState.moving ? 'marche' : (i === 2 ? 'radio' : 'debout'));
      }
      // déplacement amorti (pas de téléportation quand on change de formation)
      const o = p.obj.position;
      const a = Math.min(1, dt * 6);
      o.x += (px - o.x) * a; o.z += (pz - o.z) * a;
      // même niveau que l'équipe (sous le balcon, on reste en bas ; dans l'escalier, chacun sur sa marche)
      const zRef = kneel ? (victimZ(nav, examined) ?? t.z) : t.z;
      if (nav && zRef != null) {
        let n = p.zPrev != null ? nav.nodeAt(o.x / k, o.z / k, p.zPrev) : -1;
        if (n < 0) n = nav.nodeAt(o.x / k, o.z / k, zRef, 1.2);
        p.zPrev = n < 0 ? (p.zPrev ?? zRef) : nav.zOf(n);
        if (Math.abs(p.zPrev - zRef) > 1.6) p.zPrev = zRef;       // décroché (téléportation, réseau) : on recolle
        o.y = p.zPrev;
      } else o.y = floorAt(o.x / k, o.z / k);
      let dr = face - p.obj.rotation.y;
      dr = Math.atan2(Math.sin(dr), Math.cos(dr));
      p.obj.rotation.y += dr * Math.min(1, dt * 8);
      champ.suivre(p, o);
      p.mixer.update(dt * (crewState.moving ? Math.min(1.6, CONFIG.allure) : 1));      // le pas suit l'allure
    });
    // périmètre d'action et trajet
    reach.visible = true;
    const tz = t.z ?? floorAt(t.x, t.y);
    reach.position.set(t.x * k, tz + 0.06, t.y * k);
    reach.scale.setScalar(t.reach * k);
    reachRing.material.opacity = 0.55 + 0.2 * Math.sin(now * 3);
    const tg = t.target;
    path.visible = !!tg;
    if (tg) {
      const pp = pathGeo.attributes.position;
      let n = 0;
      pp.setXYZ(n++, t.x * k, tz + 0.08, t.y * k);
      const rt = t.route;
      if (rt) {
        let i = 1;
        while (i < rt.pts.length - 1 && rt.cum[i] <= (t.s ?? 0)) i++;
        for (; i < rt.pts.length && n < PATH_MAX; i++) {
          const q = rt.pts[i];
          pp.setXYZ(n++, q.x * k, (q.z ?? tz) + 0.08, q.y * k);
        }
      } else {
        const gx = tg.victim ? tg.victim.x : tg.x, gy = tg.victim ? tg.victim.y : tg.y;
        pp.setXYZ(n++, gx * k, tz + 0.08, gy * k);
      }
      pp.needsUpdate = true;
      pathGeo.setDrawRange(0, n);
      pathGeo.computeBoundingSphere();
      path.computeLineDistances();
    }
    lantern.position.set(t.x * k, tz + 3.4, t.y * k);
  }

  // --- victimes : pas à travers les fauteuils, le comptoir ou les marches ---
  // Une fois la pose en place, on vérifie que le corps (tête → bassin → pieds,
  // mains) repose sur un même sol praticable de la grille de marche. Sinon on
  // cherche, tout près, l'orientation et le léger décalage qui l'y allongent
  // (entre deux rangées de fauteuils, le long de l'allée…). Décalage visuel
  // seulement : la victime reste au même endroit pour le jeu.
  const FIT_BONES = ['head', 'spine_03', 'pelvis', 'foot_l', 'foot_r', 'hand_l', 'hand_r'];
  const fv = new THREE.Vector3();
  function fitVictim(p, v) {
    if (!nav) return;
    const B = FIT_BONES.map((n) => p.obj.getObjectByName(n));
    if (B.some((b) => !b)) return;
    p.group.updateMatrixWorld(true);
    const th0 = p.fit?.th ?? 0, c0 = Math.cos(-th0), s0 = Math.sin(-th0);
    const L = B.map((b) => {
      b.getWorldPosition(fv).sub(p.group.position);
      return [fv.x * c0 + fv.z * s0, -fv.x * s0 + fv.z * c0];     // repère sans la correction actuelle
    });
    // échantillons : tête → haut du dos → bassin, puis chaque jambe jusqu'au pied (tous les 20 cm), et les mains
    const S = [];
    const seg = ([ax, az], [bx, bz], w) => {
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2));
      for (let j = 0; j < n; j++) S.push([ax + (bx - ax) * j / n, az + (bz - az) * j / n, w]);
    };
    seg(L[0], L[1], 1); seg(L[1], L[2], 1);
    seg(L[2], L[3], 0.6); seg(L[2], L[4], 0.6);
    S.push([L[3][0], L[3][1], 0.6], [L[4][0], L[4][1], 0.6], [L[5][0], L[5][1], 0.5], [L[6][0], L[6][1], 0.5]);
    const px = 1 / k;
    // corps des victimes déjà posées au même niveau : on ne se couche pas dessus
    const near = 0.36 * px, others = [];
    for (const q of people.values()) {
      if (q === p || !q.fitPts || !q.group.visible) continue;
      if (Math.hypot(q.v.x - v.x, q.v.y - v.y) > 3.5 * px) continue;
      others.push(...q.fitPts);
    }
    const body = (wx, wz, z0) => {
      for (const [x, z, h] of others) if (Math.abs(h - z0) < 0.5 && Math.abs(x - wx) < near && Math.abs(z - wz) < near && Math.hypot(x - wx, z - wz) < near) return 1;
      return 0;
    };
    let touche = 0;                                // part due aux autres corps
    const blocked = (th, ox, oz, pts) => {
      const c = Math.cos(th), sn = Math.sin(th);
      const X = v.x + ox * px, Y = v.y + oz * px;
      const z0 = nav.topZ(X + (L[2][0] * c + L[2][1] * sn) * px, Y + (-L[2][0] * sn + L[2][1] * c) * px);
      let bad = 0;
      touche = 0;
      for (const [x, z, w] of S) {
        const wx = X + (x * c + z * sn) * px, wz = Y + (-x * sn + z * c) * px;
        if (nav.nodeAt(wx, wz, z0, 0.2) < 0) bad += w;
        else if (others.length) touche += body(wx, wz, z0) * w;
        pts?.push([wx, wz, z0]);
      }
      return bad + touche;
    };
    let best = { th: 0, ox: 0, oz: 0 }, bs = blocked(0, 0, 0);
    if (bs >= 1.5 || touche > 0) {
      bs = bs * 10;
      for (let a = 0; a < 24; a++) {
        const th = (a < 12 ? a : a - 24) * Math.PI / 12;
        for (let ox = -0.9; ox <= 0.91; ox += 0.15) for (let oz = -0.9; oz <= 0.91; oz += 0.15) {
          const r = Math.hypot(ox, oz);
          if (r > 0.92) continue;
          const sc = blocked(th, ox, oz) * 10 + r + Math.abs(th) * 0.3;
          if (sc < bs) { bs = sc; best = { th, ox, oz }; }
        }
      }
    }
    p.fit = best;
    p.fitPts = [];
    p.fitBad = blocked(best.th, best.ox, best.oz, p.fitPts);    // reste en travers d'un obstacle (0 : bien posé)
    p.boxClip = null;                              // zone cliquable à recalculer
  }

  // --- victimes : position, attitude, marquages ---
  let frameNo = 0;
  function updateVictims(state, dt0, now) {
    const seen = new Set();
    frameNo++;
    for (const v of state.victims) {
      seen.add(v.id);
      let p = people.get(v.id);
      if (!p) { addVictim(v); p = people.get(v.id); }
      p.v = v;
      const gone = v.evac?.state === 'pma';
      p.gone = gone;
      p.group.visible = !gone && style === '3d';     // cartes ou personnages dessinés : dessinés par renderer.js
      if (gone) continue;
      // orientation : vers la marche, sinon fixe
      const mdx = v.x - p.last.x, mdy = v.y - p.last.y;
      if (Math.hypot(mdx, mdy) > 0.05) p.yaw = Math.atan2(mdx, mdy);
      p.last.x = v.x; p.last.y = v.y;
      const lift = v.evac?.state === 'transport' ? 0.72 : v.evac?.state === 'loading' ? 0.12 : 0;   // brancard au sol, puis porté
      const still = !lift && v.evac?.state !== 'walking';
      const f = still && p.fit ? p.fit : null;
      const fx = v.x + (f ? f.ox / k : 0), fy = v.y + (f ? f.oz / k : 0);
      p.group.position.set(fx * k, (f && nav ? nav.topZ(fx, fy) : (victimZ(nav, v) ?? floorAt(v.x, v.y))) + lift, fy * k);
      // marquages au sol
      const tri = v.assignedTriage && TRI[v.assignedTriage];
      p.ring.visible = !!tri;
      p.disc.visible = !!tri;
      if (tri) { p.ring.material.color.copy(tri); p.disc.material.color.copy(tri); }
      p.halo.visible = v.id === state.ui.hoveredId;
      p.crit.visible = v.status === STATUS.CRITICAL;
      if (p.crit.visible) { p.crit.material.opacity = 0.35 + 0.45 * Math.sin(now * 6); p.crit.scale.setScalar(1.08 + 0.05 * Math.sin(now * 6)); }
      if (!p.ready) continue;
      const clip = clipFor(v);
      // Hors champ (ou victimes affichées en cartes) : une image sur dix ; au loin : une sur deux.
      // Le temps sauté est rattrapé à la mise à jour suivante.
      const vu = champ.suivre(p, p.group.position) && style === '3d';
      if (clip !== p.cur || p.fitAt != null || mdx || mdy) p.poseAt = now;
      p.wait = (p.wait ?? 0) + dt0;
      if (still && now - p.poseAt > 3 && (frameNo + p.no) % (vu && v.status !== STATUS.DEAD ? (p.lod === 2 ? 2 : 1) : 10)) continue;
      const dt = Math.min(0.4, p.wait);
      p.wait = 0;
      if (clip !== p.cur) {
        const first = !p.cur;
        play(p, clip);
        if (first) p.mixer.setTime(hash(v.id + clip) * 3);     // respirations désynchronisées
      }
      // chacun respire à son rythme (plus vite s'il s'aggrave) ; les morts ne respirent plus
      const act = p.actions.get(p.cur);
      if (act) act.timeScale = rythme(v) * (clip === 'marche' ? Math.min(1.6, CONFIG.allure) : 1);
      p.obj.rotation.y = p.yaw + (f ? f.th : 0);
      pose.restore(p);
      p.mixer.update(dt);
      pose.update(p, v, now, dt);                  // pose personnelle + petits mouvements, par-dessus l'animation
      // placement vérifié une fois la pose en place (et à chaque déplacement de la victime)
      const fitKey = still ? `${v.x | 0},${v.y | 0},${p.cur}` : null;
      if (fitKey !== p.fitKey) { p.fitKey = fitKey; p.fitAt = fitKey ? now + 0.7 : null; if (!fitKey) { p.fit = null; p.fitPts = null; } }
      const placee = p.fitAt != null && now >= p.fitAt;
      if (placee) { p.fitAt = null; fitVictim(p, v); }
      acc.update(p, v, now);                       // sac, masque et bouteille d'O2, couverture de survie
      bl.update(p, v, now, dt);                    // plaies, flaques, pansements, garrots
      // zone cliquable : boîte de la pose, recalculée au changement d'attitude
      // (le corps ne rejoint sa place ajustée qu'à l'image suivante : on attend celle-ci)
      if (!placee && (p.boxClip !== p.cur || p.boxAge++ > 120)) {
        p.group.updateMatrixWorld(true);
        p.hit.copy(boitePose(p, box)).expandByScalar(0.08);
        p.boxClip = p.cur; p.boxAge = 0;
      } else if (mdx || mdy) {
        p.hit.translate(hitPt.set(mdx * k, 0, mdy * k));
      }
    }
    for (const [id, p] of people) if (!seen.has(id)) { scene.remove(p.group); people.delete(id); }
  }

  // --- autres intervenants : pompiers, secouristes, brancardiers, renforts SMUR ---
  // Les modules du jeu (pompiers.js, rescuers.js, evacuation.js, smurTeams.js)
  // « dessinent » leurs personnages comme en 2D ; en vue 3D, equipes.js note
  // chaque personnage (rôle, pose, position) au lieu de le dessiner, et on
  // en fait ici des modèles 3D : marche, à genoux près de la victime, radio,
  // brancard porté à deux.
  const actors = [];
  const actorFree = new Map();                   // rôle → modèles libres (réutilisés)
  const maxActors = mobile ? 18 : 48;
  const DIRS = { face: 0, dos: Math.PI, droite: Math.PI / 2, gauche: -Math.PI / 2 };
  const vA = new THREE.Vector3(), vB = new THREE.Vector3();
  function nearestVictim(x, y, maxD, test) {
    let best = null, bd = maxD;
    for (const p of people.values()) {
      if (p.gone || (test && !test(p.v))) continue;
      const d = Math.hypot(p.v.x - x, p.v.y - y);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  // axe tête → bassin d'une victime allongée (monde), et son centre
  function bodyAxis(p) {
    p.bHead ??= p.obj.getObjectByName('head');
    p.bPelvis ??= p.obj.getObjectByName('pelvis');
    if (!p.bHead || !p.bPelvis) return null;
    p.bHead.getWorldPosition(vA); p.bPelvis.getWorldPosition(vB);
    let ux = vA.x - vB.x, uz = vA.z - vB.z;
    const L = Math.hypot(ux, uz) || 1;
    ux /= L; uz /= L;
    return { ux, uz, cx: vB.x + ux * 0.2, cz: vB.z + uz * 0.2 };
  }
  function groundY(a, x, y, zRef) {
    if (!nav) return floorAt(x, y);
    let n = a.zPrev != null ? nav.nodeAt(x, y, a.zPrev) : -1;
    if (n < 0) n = nav.nodeAt(x, y, zRef ?? 0, 1.2);
    a.zPrev = n < 0 ? (a.zPrev ?? zRef ?? floorAt(x, y)) : nav.zOf(n);
    if (zRef != null && Math.abs(a.zPrev - zRef) > 1.6) a.zPrev = zRef;
    return a.zPrev;
  }
  function releaseActor(a) {
    if (!a.p) return;
    scene.remove(a.p.obj);
    if (!actorFree.has(a.id)) actorFree.set(a.id, []);
    actorFree.get(a.id).push(a.p);
    a.p = null;
  }
  function updateActors(list, dt) {
    if (!list) return;
    for (const a of actors) a.d = null;
    for (const d of list) {
      let best = null, bd = 90;                  // même rôle, le plus proche (px du plan)
      for (const a of actors) {
        if (a.d || a.id !== d.id) continue;
        const dd = Math.hypot(a.x - d.x, a.y - d.y);
        if (dd < bd) { bd = dd; best = a; }
      }
      if (!best) {
        if (actors.length >= maxActors) continue;
        best = { id: d.id, p: null, x: d.x, y: d.y, yaw: DIRS[d.pose.replace(/[12]$/, '')] ?? 0, spd: 0 };
        actors.push(best);
        const a = best;
        const free = actorFree.get(d.id)?.pop();
        if (free) { a.p = free; scene.add(a.p.obj); a.p.obj.visible = false; }
        else {
          loadModel(d.id).then((gltf) => {
            if (!actors.includes(a)) return;
            a.p = instantiate(gltf);
            a.p.obj.visible = false;
            scene.add(a.p.obj);
          }).catch(() => {});
        }
      }
      best.d = d;
    }
    for (let i = actors.length - 1; i >= 0; i--) if (!actors[i].d) { releaseActor(actors[i]); actors.splice(i, 1); }
    for (const a of actors) placeActor(a, dt);
  }
  function placeActor(a, dt) {
    const d = a.d, pose = d.pose;
    const mdx = d.x - a.x, mdy = d.y - a.y;
    a.spd += (Math.hypot(mdx, mdy) / Math.max(dt, 1e-3) - a.spd) * Math.min(1, dt * 6);
    const moving = a.spd > 10;                   // px/s
    if (Math.hypot(mdx, mdy) > 0.3) a.head = Math.atan2(mdx, mdy);
    a.x = d.x; a.y = d.y;
    if (!a.p) return;
    let x = d.x * k, z = d.y * k, face = moving && a.head != null ? a.head : a.yaw, anim = moving ? 'marche' : 'debout', zRef = d.z;
    if (/^porte/.test(pose)) {                   // brancard : porteurs aux deux bouts, dans l'axe du corps
      const vp = nearestVictim(d.x, d.y, 160, (v) => v.evac?.state === 'transport');
      const ax = vp && bodyAxis(vp);
      if (ax) {
        const t = vp.yaw ?? 0, tx = Math.sin(t), tz = Math.cos(t);
        const sgn = ax.ux * tx + ax.uz * tz >= 0 ? 1 : -1;   // bout de devant = sens de la marche
        const end = pose === 'porte_av' ? sgn : -sgn;
        x = ax.cx + ax.ux * end * 1.2; z = ax.cz + ax.uz * end * 1.2;
        face = Math.atan2(ax.ux * sgn, ax.uz * sgn);
        zRef = victimZ(nav, vp.v) ?? d.z;
      }
      anim = moving ? 'porter_marche' : 'porter';
    } else if (/^genou|^sac$/.test(pose)) {      // à genoux contre la victime, tourné vers elle
      const vp = nearestVictim(d.x, d.y, 110);
      if (vp) {
        const c = vp.group.position;
        let ux = x - c.x, uz = z - c.z;
        const L = Math.hypot(ux, uz) || 1;
        const r = pose === 'sac' ? 1.15 : 0.75;
        x = c.x + ux / L * r; z = c.z + uz / L * r;
        face = Math.atan2(-ux, -uz);
      }
      anim = 'genou';
    } else if (pose === 'radio') {
      const vp = nearestVictim(d.x, d.y, 110);
      if (vp) face = Math.atan2(vp.group.position.x - x, vp.group.position.z - z);
      anim = 'radio';
    }
    const o = a.p.obj;
    if (!o.visible) { o.position.set(x, 0, z); o.rotation.y = face; o.visible = true; }
    const s = Math.min(1, dt * 8);
    o.position.x += (x - o.position.x) * s; o.position.z += (z - o.position.z) * s;
    o.position.y = groundY(a, o.position.x / k, o.position.z / k, zRef);
    a.yaw = face;
    let dr = face - o.rotation.y;
    dr = Math.atan2(Math.sin(dr), Math.cos(dr));
    o.rotation.y += dr * Math.min(1, dt * 8);
    play(a.p, anim, 0.35);
    champ.suivre(a.p, o.position);
    a.p.mixer.update(dt * (anim === 'marche' || anim === 'porter_marche' ? Math.min(2.1, Math.max(0.6, a.spd / 52)) : 1));
  }

  // brancard sous la victime, du conditionnement jusqu'au PMA
  const stretcherGeo = (() => {
    const g = new THREE.Group();
    const toile = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.03, 1.95), new THREE.MeshStandardMaterial({ color: 0xe8701a, roughness: 0.8 }));
    g.add(toile);
    const metal = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.4, metalness: 0.7 });
    for (const sx of [-0.3, 0.3]) {
      const barre = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.35, 8).rotateX(Math.PI / 2), metal);
      barre.position.set(sx, 0.01, 0);
      g.add(barre);
    }
    for (const sz of [-0.75, 0.75]) for (const sx of [-0.24, 0.24]) {
      const pied = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, 0.04), metal);
      pied.position.set(sx, -0.05, sz);
      g.add(pied);
    }
    g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    return g;
  })();
  const stretchers = new Map();                  // victime → brancard
  function updateStretchers(state) {
    const keep = new Set();
    for (const v of state.victims) {
      const st = v.evac?.state;
      if (st !== 'loading' && st !== 'transport') continue;
      const p = people.get(v.id);
      if (!p?.ready || p.gone || style !== '3d') continue;
      const ax = bodyAxis(p);
      if (!ax) continue;
      keep.add(v.id);
      let b = stretchers.get(v.id);
      if (!b) { b = stretcherGeo.clone(); scene.add(b); stretchers.set(v.id, b); }
      b.position.set(ax.cx, p.group.position.y - 0.02, ax.cz);
      b.rotation.y = Math.atan2(ax.ux, ax.uz);
    }
    for (const [id, b] of stretchers) if (!keep.has(id)) { scene.remove(b); stretchers.delete(id); }
  }

  // --- impliqués qui se relèvent et marchent vers l'équipe puis le PMA (intro) ---
  const walkerPool = new Map();                  // objet marcheur → personnage
  const WALK_MODELS = mobile ? ['h1', 'h2', 'h3', 'h4', 'f1', 'f2', 'f3', 'f4', 's1', 's2']
    : [...Array.from({ length: 18 }, (_, i) => `h${i + 1}`), ...Array.from({ length: 18 }, (_, i) => `f${i + 1}`), 's1', 's2', 's3', 's4', 's5', 's6'];
  const maxWalkers = mobile ? 16 : 60;
  function updateWalkers(list, dt) {
    const alive = new Set(list ?? []);
    for (const [w, p] of walkerPool) if (!alive.has(w)) { if (p.obj) scene.remove(p.obj); walkerPool.delete(w); }
    if (!list) return;
    let n = 0;
    for (const w of list) {
      if (++n > maxWalkers) break;
      let p = walkerPool.get(w);
      if (!p) {
        p = { ready: false, last: { x: w.x, y: w.y }, yaw: w.seed };
        walkerPool.set(w, p);
        loadModel(WALK_MODELS[Math.floor(w.seed * 997) % WALK_MODELS.length]).then((gltf) => {
          if (!walkerPool.has(w)) return;
          Object.assign(p, instantiate(gltf));
          scene.add(p.obj);
          p.ready = true;
        }).catch(() => {});
      }
      if (!p.ready) continue;
      const dx = w.x - p.last.x, dy = w.y - p.last.y;
      if (Math.hypot(dx, dy) > 0.05) p.yaw = Math.atan2(dx, dy);
      p.last.x = w.x; p.last.y = w.y;
      play(p, w.phase === 'wait' ? (w.age < w.wait * 0.6 ? 'assis' : 'debout') : 'marche', 0.35);
      p.obj.visible = w.alpha > 0.25;
      p.obj.position.set(w.x * k, w.z ?? floorAt(w.x, w.y), w.y * k);
      let dr = p.yaw - p.obj.rotation.y;
      dr = Math.atan2(Math.sin(dr), Math.cos(dr));
      p.obj.rotation.y += dr * Math.min(1, dt * 8);
      if (champ.suivre(p, p.obj.position)) p.mixer.update(dt * (w.phase === 'wait' ? 1 : w.spd / (3.2 / k) * 1.3));
    }
  }

  // --- clic : rayon contre les boîtes des personnages, puis contre leur corps ---
  // La boîte d'une victime allongée déborde souvent sur sa voisine : entre plusieurs boîtes
  // touchées, on garde le corps (tête, buste, bras, jambes) le plus proche du curseur.
  const MEMBRES = [['head', 'spine_03', 0.16], ['spine_03', 'pelvis', 0.2], ['pelvis', 'calf_l', 0.12], ['calf_l', 'foot_l', 0.09],
    ['pelvis', 'calf_r', 0.12], ['calf_r', 'foot_r', 0.09], ['spine_03', 'hand_l', 0.1], ['spine_03', 'hand_r', 0.1]];
  const mA = new THREE.Vector3(), mB = new THREE.Vector3();
  function ecartCorps(p, ray) {
    p.os ??= new Map(MEMBRES.flat().filter((n) => typeof n === 'string').map((n) => [n, p.obj.getObjectByName(n)]));
    let e = Infinity;
    for (const [a, b, r] of MEMBRES) {
      const A = p.os.get(a), B = p.os.get(b);
      if (!A || !B) continue;
      mA.setFromMatrixPosition(A.matrixWorld); mB.setFromMatrixPosition(B.matrixWorld);
      e = Math.min(e, Math.max(0, Math.sqrt(Math.max(0, ray.distanceSqToSegment(mA, mB))) - r));
    }
    return e;
  }
  camera.picker = (ray) => {
    if (style !== '3d') return api.hit2D ? api.hit2D(camera.raySX, camera.raySY) : null;
    let best = null, bestD = Infinity;
    for (const p of people.values()) {
      if (!p.group.visible || !p.ready || p.hit.isEmpty()) continue;
      if (!ray.ray.intersectBox(p.hit, hitPt)) continue;
      // le corps d'abord ; à égalité (corps superposés), le plus près de la caméra
      const d = ecartCorps(p, ray.ray) * 1000 + hitPt.distanceTo(ray.ray.origin);
      if (d < bestD) { bestD = d; best = p.v; }
    }
    return best;
  };

  // --- clic au sol : le plancher visé (balcon, scène, marche…) et non le rez-de-chaussée en dessous ---
  const floorHits = [], nrm = new THREE.Vector3();
  camera.floorPicker = (ray) => {
    if (!lieu) return null;
    floorHits.length = 0;
    ray.intersectObject(lieu.scene, true, floorHits);
    let first = null;
    for (const h of floorHits) {
      if (!h.face) continue;
      if (nrm.copy(h.face.normal).transformDirection(h.object.matrixWorld).y < 0.6) continue;
      const p = { x: h.point.x / k, y: h.point.z / k, z: h.point.y };
      if (!nav || nav.nodeAt(p.x, p.y, p.z, 0.35) >= 0) return p;
      first ??= p;
    }
    return first;
  };

  // --- lampe torche : suit le curseur, avec un léger retard ---
  const aim = { x: plan.w / 2, y: plan.h / 2, init: false };
  const tmpV = new THREE.Vector3();
  function updateTorch(mouse, dt) {
    const sx = mouse?.inside === false || mobile ? camera.vw / 2 : mouse.x;
    const sy = mouse?.inside === false || mobile ? camera.vh / 2 : mouse.y;
    const [gx, gy] = camera.ground(sx, sy);
    const a = aim.init ? Math.min(1, dt * 10) : 1;
    aim.x += (gx - aim.x) * a; aim.y += (gy - aim.y) * a; aim.init = true;
    const tx = aim.x * k, tz = aim.y * k, ty = floorAt(aim.x, aim.y);
    // la lampe est du côté de la caméra, en hauteur : ombres derrière les obstacles
    tmpV.set(camera.cam.position.x - tx, 0, camera.cam.position.z - tz).normalize();
    torch.position.set(tx + tmpV.x * 5, ty + 7.5, tz + tmpV.z * 5);
    torch.target.position.set(tx, ty, tz);
    torch.target.updateMatrixWorld();
    // le cône s'élargit quand on dézoome (on garde un halo lisible)
    const span = Math.min(0.75, Math.max(0.3, 0.36 * Math.sqrt(camera.fitZoom * 3.2 / camera.zoom)));
    torch.angle = span;
  }

  // --- rotation de la vue : clic droit glissé, Q / E ---
  let rot = null;
  board.addEventListener('contextmenu', (e) => e.preventDefault());
  board.addEventListener('pointerdown', (e) => { if (e.button === 2) { rot = e.clientX; board.setPointerCapture?.(e.pointerId); } });
  board.addEventListener('pointermove', (e) => { if (rot != null) { camera.rotate((e.clientX - rot) * 0.006); rot = e.clientX; } });
  board.addEventListener('pointerup', (e) => { if (e.button === 2) rot = null; });
  const keys = new Set();
  addEventListener('keydown', (e) => { if (!e.target.closest?.('input, textarea, select')) keys.add(e.key.toLowerCase()); });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());

  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    canvas.style.width = '100vw';
    canvas.style.height = '100vh';
    rendu?.setSize(innerWidth, innerHeight);
  }
  resize();
  addEventListener('resize', resize);

  function render(state, mouse, now, dtSec, { examined = null, walkers = null } = {}) {
    const dt = Math.min(0.1, dtSec);
    if (keys.has('q')) camera.rotate(-dt * 1.4);
    if (keys.has('e')) camera.rotate(dt * 1.4);
    camera.sync();
    champ.relever(camera.cam, canvas.height);
    for (const g of gyros) g.p.intensity = Math.max(0, Math.sin(now * 9 + g.phase)) ** 4 * 30;
    animerAmbiance(now, dt);
    updateVictims(state, dt, now);
    updateCrew(dt, now, examined);
    updateWalkers(walkers, dt);
    updateActors(take3D(), dt);
    updateStretchers(state);
    updateTorch(mouse, dt);
    if (rendu) rendu.render(dt);
    else renderer.render(scene, camera.cam);
  }

  // badges au-dessus des personnages (canvas 2D) : soins, garrot, non examinée
  function drawBadges(ctx, state) {
    const z = Math.max(0.6, Math.min(1.4, camera.zoom / (camera.fitZoom * 2.5)));
    for (const v of state.victims) {
      if (v.evac?.state === 'pma') continue;
      const p = people.get(v.id);
      const top = p?.ready && !p.hit.isEmpty() ? p.hit.max.y - p.group.position.y + 0.15 : 0.6;
      const [x, y] = camera.worldToScreen(v.x, v.y, (victimZ(nav, v) ?? floorAt(v.x, v.y)) + top);
      let bx = x - 10 * z;
      ctx.save();
      if (v.seenAt == null && !v.assignedTriage) {
        ctx.fillStyle = 'rgba(20,24,32,0.75)'; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x, y, 9 * z, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.font = `800 ${Math.round(12 * z)}px system-ui, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('?', x, y + 0.5);
      }
      if (v.careLog?.length) {
        const r = 8 * z;
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(bx, y - 16 * z, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#c62828';
        ctx.fillRect(bx - r * 0.6, y - 16 * z - r * 0.18, r * 1.2, r * 0.36);
        ctx.fillRect(bx - r * 0.18, y - 16 * z - r * 0.6, r * 0.36, r * 1.2);
        bx += 20 * z;
      }
      if (v.garroted) {
        ctx.fillStyle = '#121212'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
        ctx.fillRect(bx - 9 * z, y - 20 * z, 18 * z, 8 * z); ctx.strokeRect(bx - 9 * z, y - 20 * z, 18 * z, 8 * z);
        ctx.fillStyle = '#d32f2f'; ctx.fillRect(bx - 4 * z, y - 18 * z, 8 * z, 4 * z);
      }
      ctx.restore();
    }
  }

  const api = {
    render, drawBadges, resize, canvas, renderer, rendu, cuite, floorAt, scene, people, actors,
    hit2D: null,                                 // renderer.js : victime dessinée sous un point de l'écran
    victimStyle: () => style,
    setVictimStyle: (s) => { style = s; },
    floorOf: (v) => victimZ(nav, v) ?? floorAt(v.x, v.y),
  };
  return api;
}
