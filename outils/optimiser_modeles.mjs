// ============================================================
//  Allège les modèles 3D du jeu (à lancer après Blender)
// ============================================================
//    npm i --no-save @gltf-transform/core@4 @gltf-transform/functions@4 @gltf-transform/extensions@4 meshoptimizer
//    node outils/optimiser_modeles.mjs                       (tous les modèles du jeu)
//    node outils/optimiser_modeles.mjs modeles/persos/h1.glb (ceux-là seulement)
//
//  - géométrie compressée (EXT_meshopt_compression) ; positions gardées en
//    mètres (flottants arrondis à 0,06 mm) : blessures.js, accessoires.js et
//    posture.js les lisent telles quelles ;
//  - personnages : deux niveaux de détail de plus, « <nom>__lod1 » et
//    « __lod2 », qui partagent les sommets du modèle complet (scene3d.js) ;
//  - pistes d'animation constantes, égales à la pose de repos : retirées ;
//  - textures communes à plusieurs personnages (yeux, peaux, chaussures…) :
//    sorties une seule fois dans modeles/persos/tex/.
//  Un fichier déjà traité est laissé tel quel.

import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, resample } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PERSOS = join(RACINE, 'modeles/persos'), LIEUX = join(RACINE, 'modeles/lieux');
const MARQUE = 'optimiser_modeles';
// part des triangles visée, et erreur permise (fraction de la taille de la pièce)
const LOD = [{ part: 0.3, erreur: 0.002 }, { part: 0.13, erreur: 0.006 }];

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const arrondi = (a, pas) => { for (let i = 0; i < a.length; i++) a[i] = Math.round(a[i] / pas) * pas; return a; };

/** Range sommets et triangles dans l'ordre du cache graphique (et arrondit positions et UV) */
function ranger(prim) {
  // dedup() fait partager des accesseurs (indices, normales…) à des pièces différentes : chacune reprend les siens
  const seul = (a) => (a.listParents().filter((x) => x.propertyType === 'Primitive').length > 1 ? a.clone() : a);
  prim.setIndices(seul(prim.getIndices()));
  for (const sem of prim.listSemantics()) prim.setAttribute(sem, seul(prim.getAttribute(sem)));
  const idx = new Uint32Array(prim.getIndices().getArray());
  const [remap, n] = MeshoptEncoder.reorderMesh(idx, true, true);
  for (const sem of prim.listSemantics()) {
    const acc = prim.getAttribute(sem), src = acc.getArray(), k = acc.getElementSize();
    const out = new src.constructor(n * k);
    for (let i = 0; i < remap.length; i++) if (remap[i] !== 0xffffffff) for (let j = 0; j < k; j++) out[remap[i] * k + j] = src[i * k + j];
    if (out instanceof Float32Array && sem === 'POSITION') arrondi(out, 2 ** -14);
    if (out instanceof Float32Array && sem.startsWith('TEXCOORD')) arrondi(out, 2 ** -14);
    acc.setArray(out);
  }
  prim.getIndices().setArray(n < 65536 ? new Uint16Array(idx) : idx);
}

function ajouterLods(doc) {
  const buf = doc.getRoot().listBuffers()[0];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh || !node.getSkin() || /eyelash|eyebrow|low-poly/.test(node.getName())) continue;
    LOD.forEach(({ part, erreur }, l) => {
      const m2 = doc.createMesh(`${mesh.getName()}__lod${l + 1}`);
      for (const prim of mesh.listPrimitives()) {
        const idx = new Uint32Array(prim.getIndices().getArray());
        const pos = new Float32Array(prim.getAttribute('POSITION').getArray());
        // normales et UV comptent dans l'erreur : sinon les textures peintes (gilets) bavent d'une zone à l'autre
        const nor = prim.getAttribute('NORMAL'), uv = prim.getAttribute('TEXCOORD_0'), att = new Float32Array(pos.length / 3 * 5), n = [0, 0, 0], t = [0, 0];
        for (let i = 0; i < pos.length / 3; i++) { nor.getElement(i, n); uv?.getElement(i, t); att.set([...n, ...t], i * 5); }
        const [low] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, att, 5, [0.3, 0.3, 0.3, 3, 3], null,
          Math.max(3, Math.floor(idx.length * part / 3) * 3), erreur);
        const p2 = prim.clone().setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(low)).setBuffer(buf));
        m2.addPrimitive(p2);
      }
      const n2 = doc.createNode(`${node.getName()}__lod${l + 1}`).setMesh(m2).setSkin(node.getSkin());
      (node.getParentNode() ?? doc.getRoot().listScenes()[0]).addChild(n2);
    });
  }
}

function retirerPistesInutiles(doc) {
  for (const anim of doc.getRoot().listAnimations()) for (const ch of anim.listChannels()) {
    const path = ch.getTargetPath(), node = ch.getTargetNode(), s = ch.getSampler(), out = s.getOutput().getArray();
    const rest = path === 'rotation' ? node.getRotation() : path === 'translation' ? node.getTranslation() : path === 'scale' ? node.getScale() : null;
    if (!rest) continue;
    let same = true;
    for (let i = 0; i < out.length && same; i++) if (Math.abs(out[i] - rest[i % rest.length]) > 2e-5) same = false;
    if (same) { ch.dispose(); if (!s.listParents().some((p) => p.propertyType === 'AnimationChannel')) s.dispose(); }
  }
}

const cle = (b) => createHash('sha1').update(b).digest('hex').slice(0, 10);
const args = process.argv.slice(2);
const fichiers = args.length ? args.map((f) => resolve(f))
  : [...(await readdir(PERSOS)).filter((f) => f.endsWith('.glb')).map((f) => join(PERSOS, f)), ...(await readdir(LIEUX)).filter((f) => f.endsWith('.glb')).map((f) => join(LIEUX, f))];

// textures présentes dans plusieurs personnages
const vues = new Map(), docs = [];
let avant = 0, apres = 0;
for (const f of fichiers) {
  const brut = await readFile(f);
  if (JSON.parse(brut.subarray(20, 20 + brut.readUInt32LE(12))).asset.generator?.includes(MARQUE)) { console.log(basename(f), ': déjà traité'); continue; }
  const doc = await io.readBinary(new Uint8Array(brut));
  avant += brut.length;
  docs.push([f, doc, brut.length]);
  if (dirname(f) === PERSOS) for (const h of new Set(doc.getRoot().listTextures().map((t) => cle(t.getImage())))) vues.set(h, (vues.get(h) ?? 0) + 1);
}
const dejaSorties = new Set(await readdir(join(PERSOS, 'tex')).catch(() => []));
for (const [f, doc, taille] of docs) {
  const perso = dirname(f) === PERSOS;
  await doc.transform(dedup({ keepUniqueNames: true }), resample({ tolerance: 1e-4 }));
  if (perso) retirerPistesInutiles(doc);
  for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
    if (prim.getIndices()) ranger(prim);
  }
  if (perso) ajouterLods(doc);
  await doc.transform(prune({ keepLeaves: true, keepAttributes: true }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  doc.getRoot().getAsset().generator = `Blender + ${MARQUE}`;
  const partagees = new Map();
  if (perso) for (const t of doc.getRoot().listTextures()) {
    const img = t.getImage(), nom = `${cle(img)}.webp`;
    if (t.getMimeType() === 'image/webp' && ((vues.get(cle(img)) ?? 0) > 1 || dejaSorties.has(nom))) partagees.set(t, [nom, img]);
  }
  let glb = Buffer.from(await io.writeBinary(doc));
  if (partagees.size) glb = await sortirTextures(glb, new Map([...partagees.values()]));
  await writeFile(f, glb);
  apres += glb.length;
  console.log(`${basename(f)} : ${(taille / 1e6).toFixed(2)} → ${(glb.length / 1e6).toFixed(2)} Mo`);
}
console.log(`total : ${(avant / 1e6).toFixed(1)} → ${(apres / 1e6).toFixed(1)} Mo (hors textures partagées)`);

/** Remplace dans un GLB les images données par des fichiers tex/<empreinte>.webp */
async function sortirTextures(glb, noms) {
  await mkdir(join(PERSOS, 'tex'), { recursive: true });
  const lj = glb.readUInt32LE(12), j = JSON.parse(glb.subarray(20, 20 + lj)), bin = glb.subarray(28 + lj);
  const retirees = new Set();
  for (const im of j.images) {
    const bv = j.bufferViews[im.bufferView], o = bv.byteOffset ?? 0, data = bin.subarray(o, o + bv.byteLength), nom = `${cle(data)}.webp`;
    if (!noms.has(nom)) continue;
    await writeFile(join(PERSOS, 'tex', nom), data);
    retirees.add(im.bufferView);
    delete im.bufferView; im.uri = `tex/${nom}`; im.name = nom;
    for (const t of j.textures) if ((t.extensions?.EXT_texture_webp?.source ?? t.source) === j.images.indexOf(im)) t.name = nom;
  }
  // tampon resserré sans les images sorties
  const neufs = [], vue = new Map(), morceaux = [];
  let pos = 0;
  j.bufferViews.forEach((bv, i) => {
    if (retirees.has(i)) return;
    vue.set(i, neufs.length); neufs.push(bv);
    const src = bv.extensions?.EXT_meshopt_compression ?? bv;       // données réelles (la vue déclarée est virtuelle)
    const d = bin.subarray(src.byteOffset ?? 0, (src.byteOffset ?? 0) + src.byteLength), pad = -d.length & 3;
    src.byteOffset = pos; morceaux.push(d, Buffer.alloc(pad)); pos += d.length + pad;
  });
  j.bufferViews = neufs;
  for (const im of j.images) if (im.bufferView != null) im.bufferView = vue.get(im.bufferView);
  for (const a of j.accessors) if (a.bufferView != null) a.bufferView = vue.get(a.bufferView);
  j.buffers[0].byteLength = pos;
  let txt = Buffer.from(JSON.stringify(j)); txt = Buffer.concat([txt, Buffer.alloc(-txt.length & 3, 0x20)]);
  const tete = Buffer.alloc(20), tb = Buffer.alloc(8);
  tete.write('glTF', 0); tete.writeUInt32LE(2, 4); tete.writeUInt32LE(28 + txt.length + pos, 8);
  tete.writeUInt32LE(txt.length, 12); tete.write('JSON', 16);
  tb.writeUInt32LE(pos, 0); tb.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([tete, txt, tb, ...morceaux]);
}
