"""Véhicules de secours garés devant la salle, d'après des modèles libres (CC-BY 4.0).

  - VSAV et ambulance du SMUR (UMH) : « Rettungswagen / Krankenwagen / Ambulance » (Mercedes Sprinter 413 caisse),
    modèle de Spaehling, publié par GRIP420 sur Sketchfab
    https://sketchfab.com/3d-models/e6c4858d34f0440394c2aa772ebaca38
  - VL SMUR et voiture de police : « Peugeot 308 SW », Granty231 sur Sketchfab
    https://sketchfab.com/3d-models/45a15f0f7a7248ba800707db098ab6cc

Les modèles d'origine (sources/*.glb) se téléchargent avec un compte Sketchfab
(jeton dans SKETCHFAB_TOKEN). Ce script les repeint aux couleurs françaises
(caisse rouge et bande blanche « SAPEURS-POMPIERS » ; VL blanc à bandes),
efface les marquages d'origine (croix, textes allemands, logos), ajoute les
rampes de gyrophares, met à l'échelle et écrit modeles/vehicules/<id>.glb,
orientés l'avant vers -Y (le sud du plan), posés au sol, centrés.

    python3 outils/blender/vehicules.py
"""
import io
import json
import math
import os
import struct
import sys
import urllib.request

import bpy
import cv2
import numpy as np
from mathutils import Vector, Matrix
from PIL import Image, ImageDraw, ImageFont

ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.dirname(os.path.dirname(ICI))
SRC = os.path.join(ICI, 'sources')
TMP = os.path.join(ICI, 'tmp', 'vehicules')
OUT = os.path.join(RACINE, 'modeles', 'vehicules')
SOURCES = {'sprinter': 'e6c4858d34f0440394c2aa772ebaca38', 'p308': '45a15f0f7a7248ba800707db098ab6cc'}
FONTE = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'

ROUGE = np.array([196, 18, 20], np.float32)          # rouge incendie
BLANC = np.array([238, 238, 234], np.float32)


def source(nom):
    p = os.path.join(SRC, nom + '.glb')
    if not os.path.exists(p):
        os.makedirs(SRC, exist_ok=True)
        tok = os.environ.get('SKETCHFAB_TOKEN', 'proxy-injected')
        rq = urllib.request.Request(f'https://api.sketchfab.com/v3/models/{SOURCES[nom]}/download',
                                    headers={'Authorization': 'Token ' + tok})
        url = json.load(urllib.request.urlopen(rq))['glb']['url']
        urllib.request.urlretrieve(url, p)
    return p


def images_glb(path):
    f = open(path, 'rb').read()
    n = struct.unpack('<I', f[12:16])[0]
    j = json.loads(f[20:20 + n])
    b0 = 20 + n + 8
    out = []
    for im in j.get('images', []):
        bv = j['bufferViews'][im['bufferView']]
        o = b0 + bv.get('byteOffset', 0)
        out.append(Image.open(io.BytesIO(f[o:o + bv['byteLength']])).convert('RGB'))
    return out


# ------------------------------------------------------------------ livrée VSAV
def masques(a):
    hsv = cv2.cvtColor(a.astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32)
    H, S, V = hsv[..., 0] * 2, hsv[..., 1] / 255, hsv[..., 2] / 255
    rouge = (H < 25) | (H > 335)
    blanc = np.clip((0.2 - S) / 0.1, 0, 1) * np.clip((V - 0.55) / 0.25, 0, 1)
    bande = rouge * np.clip((S - 0.45) / 0.15, 0, 1) * np.clip((V - 0.62) / 0.15, 0, 1)
    return H, S, V, rouge, blanc, bande


def effacer(a, rects, rouge_aussi=True):
    """Efface textes et croix dans les rectangles (inpainting à partir de la peinture autour)."""
    H, S, V, rouge, blanc, bande = masques(a)
    m = np.zeros(a.shape[:2], np.uint8)
    for (x0, y0, x1, y1) in rects:
        sub = (V[y0:y1, x0:x1] < 0.6) & (blanc[y0:y1, x0:x1] < 0.5)
        if rouge_aussi:
            sub |= rouge[y0:y1, x0:x1] & (S[y0:y1, x0:x1] > 0.3) & (V[y0:y1, x0:x1] < 0.8)
        m[y0:y1, x0:x1] = sub
    m = cv2.dilate(m, np.ones((5, 5), np.uint8))
    return cv2.inpaint(a.astype(np.uint8), m, 6, cv2.INPAINT_TELEA).astype(np.float32)


def repeindre(a, garder=(), corps=ROUGE, bande_col=BLANC):
    """Blanc → corps (None : reste blanc), bandes rouges → bande_col, en gardant l'ombrage peint."""
    H, S, V, rouge, blanc, bande = masques(a)
    for (x0, y0, x1, y1) in garder:
        blanc[y0:y1, x0:x1] = 0
        bande[y0:y1, x0:x1] = 0
    ombre = np.clip(V / 0.97, 0, 1.05)[..., None]
    if corps is not None:
        a = a * (1 - blanc[..., None]) + corps * ombre * blanc[..., None]
    a = a * (1 - bande[..., None]) + bande_col * ombre * bande[..., None]
    return np.clip(a, 0, 255)


def texte(img, boite, txt, coul, flip=False, gras=1.0):
    """Écrit txt centré dans boite (x0, y0, x1, y1), retourné verticalement si flip."""
    x0, y0, x1, y1 = boite
    w, h = x1 - x0, y1 - y0
    pz = int(h * 0.8 * gras)
    f = ImageFont.truetype(FONTE, pz)
    while f.getlength(txt) > w * 0.94 and pz > 6:
        pz -= 1
        f = ImageFont.truetype(FONTE, pz)
    calque = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(calque)
    bb = d.textbbox((0, 0), txt, font=f)
    d.text(((w - (bb[2] - bb[0])) / 2 - bb[0], (h - (bb[3] - bb[1])) / 2 - bb[1]), txt, font=f, fill=255)
    if flip:
        calque = calque.transpose(Image.FLIP_TOP_BOTTOM)
    img.paste(Image.new('RGB', (w, h), coul), (x0, y0), calque)


BLEU = np.array([22, 62, 172], np.float32)           # bleu SAMU
ORANGE = np.array([245, 120, 20], np.float32)

ZONES_CAISSE = [(36, 70, 290, 102),                      # RETTUNGSDIENST (portes arrière)
                (120, 420, 335, 505),                    # 112 (toit)
                (36, 752, 300, 845), (560, 752, 830, 845),   # croix + Deutsches Rotes Kreuz (flancs)
                (305, 686, 420, 727), (550, 686, 662, 727),  # ☎ 112 (bandes des flancs)
                (920, 755, 1024, 1024)]                  # croix des hublots
ZONES_CABINE = [(0, 95, 140, 128), (620, 95, 760, 128),  # textes des portières
                (265, 120, 505, 152),                    # RETTUNGSDIENST (capot)
                (300, 232, 400, 258),                    # NOTARZT
                (530, 780, 800, 830),                    # Deutsches Rotes Kreuz + croix (fronton)
                (20, 0, 110, 22)]                        # plaque


def livree(imgs, kind):
    """Repeint la caisse (texture 12) et la cabine (texture 3) du fourgon :
    'vsav' rouge à bande blanche ; 'umh' (ambulance du SMUR) blanche à bande bleue liserée d'orange."""
    vsav = kind == 'vsav'
    C = lambda v: tuple(int(c) for c in v)
    a = effacer(np.asarray(imgs[12], np.float32).copy(), ZONES_CAISSE)
    garder = [(6, 306, 460, 604), (60, 140, 130, 260), (200, 140, 270, 260), (920, 755, 1024, 1024),
              (825, 0, 1024, 300)]                       # feux arrière et clignotants : gardent leurs couleurs
    a = repeindre(a, garder, corps=ROUGE if vsav else None, bande_col=BLANC if vsav else BLEU)
    if not vsav:                                         # liseré orange sous la bande bleue des flancs
        H, S, V, rouge, blanc, bande = masques(np.asarray(imgs[12], np.float32))
        cols = (bande[700:712].max(axis=0) > 0.5).astype(np.uint8)[None, :]
        cols = cv2.morphologyEx(cols, cv2.MORPH_CLOSE, np.ones((1, 161), np.uint8))[0] > 0
        for y in range(728, 736):
            a[y, cols] = ORANGE
    c12 = Image.fromarray(a.astype(np.uint8))
    if vsav:
        fond, ecrit, mot, sous, num = C(ROUGE), C(BLANC), 'VSAV', 'SAPEURS-POMPIERS', '18'
    else:
        fond, ecrit, mot, sous, num = C(BLEU), C(BLANC), 'SMUR', 'SAMU', '15'
    sur_bande = fond if vsav else ecrit                  # texte des bandes
    texte(c12, (40, 70, 286, 102), sous, sur_bande, flip=True)                   # portes arrière
    texte(c12, (130, 420, 330, 505), mot if vsav else 'SAMU', fond, flip=True)   # toit
    for x0 in (10, 470):                                                         # flancs
        texte(c12, (x0 + 20, 688, x0 + 430, 725), sous if vsav else 'SAMU · SMUR', sur_bande, flip=True)
        texte(c12, (x0 + 30, 755, x0 + 300, 845), mot, ecrit if vsav else fond, flip=True)
        texte(c12, (x0 + 300, 755, x0 + 420, 845), num, ecrit if vsav else fond, flip=True)
    b = effacer(np.asarray(imgs[3], np.float32).copy(), ZONES_CABINE)
    b = repeindre(b, garder=[(200, 225, 470, 270)], corps=ROUGE if vsav else None, bande_col=BLANC if vsav else BLEU)
    c3 = Image.fromarray(b.astype(np.uint8))
    if vsav:
        texte(c3, (270, 122, 500, 150), 'POMPIERS', ecrit)
        texte(c3, (210, 236, 450, 258), 'POMPIERS', fond, flip=True)
        texte(c3, (520, 785, 800, 828), 'SAPEURS-POMPIERS', ecrit, flip=True)
    else:
        texte(c3, (270, 122, 500, 150), 'SAMU', ecrit)
        texte(c3, (210, 236, 450, 258), 'SAMU', fond, flip=True)
        texte(c3, (520, 785, 800, 828), 'SAMU · SMUR', fond, flip=True)
    return {12: c12, 3: c3}


# ------------------------------------------------------------------ livrée VL (bandes latérales)
def bandes(kind):
    """Texture de flanc 1024×256 : v = hauteur, u = longueur (avant à gauche)."""
    W, Hh = 1024, 256
    im = Image.new('RGB', (W, Hh), (236, 236, 232))
    d = ImageDraw.Draw(im)
    if kind == 'smur':
        d.rectangle((0, 118, W, 150), fill=(18, 60, 170))
        d.rectangle((0, 150, W, 162), fill=(250, 120, 10))
        mot, coul, fond = 'SMUR', (255, 255, 255), (18, 60, 170)
        box = (400, 118, 624, 150)
    else:
        d.rectangle((0, 112, W, 152), fill=(20, 40, 120))
        d.rectangle((0, 152, W, 158), fill=(200, 20, 30))
        mot, coul, fond = 'POLICE', (255, 255, 255), (20, 40, 120)
        box = (380, 112, 644, 152)
    texte(im, box, mot, coul)
    return im


# ------------------------------------------------------------------ Blender
def vider():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def importer(p):
    bpy.ops.import_scene.gltf(filepath=p)
    obs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for e in [e for e in bpy.context.scene.objects if e.type != 'MESH']:
        bpy.data.objects.remove(e)
    return o


def recadrer(o, echelle):
    """Avant (-X d'origine) vers -Y, mis à l'échelle, posé au sol, centré."""
    o.data.transform(Matrix.Rotation(math.radians(90), 4, 'Z') @ Matrix.Scale(echelle, 4))
    vs = [v.co for v in o.data.vertices]
    mn = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
    mx = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    o.data.transform(Matrix.Translation(Vector((-(mn.x + mx.x) / 2, -(mn.y + mx.y) / 2, -mn.z))))
    o.data.update()
    return mx - mn


def mat_emissif(nom, rgb, force):
    m = bpy.data.materials.new(nom)
    m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*rgb, 1)
    p.inputs['Emission Color'].default_value = (*rgb, 1)
    p.inputs['Emission Strength'].default_value = force
    return m


def mat_simple(nom, rgb, rough=0.4, metal=0.0, img=None):
    m = bpy.data.materials.new(nom)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*rgb, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if img is not None:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = img
        nt.links.new(t.outputs['Color'], p.inputs['Base Color'])
    return m


def boite(o, mat, c, d):
    """Ajoute un pavé (centre c, demi-tailles d) au maillage o avec le matériau mat."""
    import bmesh
    if mat.name not in [m.name for m in o.data.materials if m]:
        o.data.materials.append(mat)
    mi = [m.name for m in o.data.materials].index(mat.name)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    r = bmesh.ops.create_cube(bm, size=1.0)
    for v in r['verts']:
        v.co = Vector((c[0] + v.co.x * 2 * d[0], c[1] + v.co.y * 2 * d[1], c[2] + v.co.z * 2 * d[2]))
    for f in {f for v in r['verts'] for f in v.link_faces}:
        f.material_index = mi
        f.smooth = False
    bm.to_mesh(o.data)
    bm.free()


def rampe(o, y, z, larg, gyro, noir):
    """Rampe de gyrophares en travers du toit (deux feux bleus)."""
    boite(o, noir, (0, y, z + 0.02), (larg / 2, 0.11, 0.02))
    for s in (-1, 1):
        boite(o, gyro, (s * larg * 0.28, y, z + 0.075), (larg * 0.18, 0.09, 0.035))


def exporter(o, nom):
    os.makedirs(OUT, exist_ok=True)
    o.name = nom
    p = os.path.join(OUT, nom + '.glb')
    bpy.ops.export_scene.gltf(filepath=p, export_format='GLB', export_image_format='JPEG',
                              export_jpeg_quality=85, use_selection=False, export_apply=True)
    print('Véhicule :', p, round(os.path.getsize(p) / 1e6, 2), 'Mo')


def fourgon(kind):
    src = source('sprinter')
    neufs = livree(images_glb(src), kind)
    os.makedirs(TMP, exist_ok=True)
    vider()
    o = importer(src)
    # images du glb importé : remplacer les textures repeintes (identifiées par leur matériau)
    cible = {'Sprinter_413_Body_Back_Mat': 12, 'Sprinter_413_Body_Front_Mat': 3}
    for m in o.data.materials:
        if m and m.name in cible:
            nt = m.node_tree
            bc = nt.nodes['Principled BSDF'].inputs['Base Color'].links[0].from_node
            p = os.path.join(TMP, f'{kind}_{cible[m.name]}.png')
            neufs[cible[m.name]].save(p)
            bc.image = bpy.data.images.load(p)
            bc.image.name = f'{kind}_{cible[m.name]}'
    # images trop lourdes pour le web : 512 px
    for im in bpy.data.images:
        if im.size[0] > 512:
            im.scale(512, 512)
    taille = recadrer(o, 0.01)
    # (le modèle a déjà sa rampe bleue sur le toit de la cabine et ses feux sur la caisse)
    exporter(o, kind)
    return taille


def vl(kind):
    src = source('p308')
    vider()
    o = importer(src)
    taille = recadrer(o, 0.8)
    import bmesh                                       # sommets dédoublés à chaque triangle : on les soude
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0008)
    bm.to_mesh(o.data)
    bm.free()
    dec = o.modifiers.new('allege', 'DECIMATE')        # moitié moins de triangles : vu de loin, ça suffit
    dec.ratio = 0.5
    dec.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier=dec.name)
    for p_ in o.data.polygons:
        p_.use_smooth = True
    o.data.set_sharp_from_angle(angle=math.radians(32))
    corps = next(m for m in o.data.materials if m and m.name == 'Silver')
    # logos de marque : même couleur que la carrosserie
    for m in o.data.materials:
        if m and m.name in ('Material.002',):
            m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.08, 0.08, 0.08, 1)
    im = bandes(kind)
    p = os.path.join(TMP, f'{kind}_bandes.png')
    os.makedirs(TMP, exist_ok=True)
    im.save(p)
    blanc = mat_simple(f'{kind}_blanc', (0.86, 0.86, 0.84), rough=0.3, metal=0.1)
    flanc = mat_simple(f'{kind}_flanc', (1, 1, 1), rough=0.3, metal=0.1, img=bpy.data.images.load(p))
    for m in (blanc, flanc):
        o.data.materials.append(m)
    names = [m.name for m in o.data.materials]
    ic, ib, ifl = names.index(corps.name), names.index(blanc.name), names.index(flanc.name)
    while o.data.uv_layers:                            # aucune texture d'origine : une seule carte UV, les flancs
        o.data.uv_layers.remove(o.data.uv_layers[0])
    uv = o.data.uv_layers.new(name='flancs')
    o.data.uv_layers.active = uv
    uv.active_render = True
    y0, y1 = -taille.y / 2, taille.y / 2
    zb = 0.25                                          # hauteur couverte par la texture de flanc : 0,25 → 1,25 m
    for poly in o.data.polygons:
        if poly.material_index != ic:
            continue
        cote = 1 if poly.center.x > 0 else -1          # côté d'après la position (certaines normales sont inversées)
        nx = cote * abs(poly.normal.x)
        if abs(nx) < 0.45:
            poly.material_index = ib
            continue
        poly.material_index = ifl                     # lu de gauche à droite des deux côtés
        for li in poly.loop_indices:
            co = o.data.vertices[o.data.loops[li].vertex_index].co
            u = (co.y - y0) / (y1 - y0)
            uv.data[li].uv = ((u if nx > 0 else 1 - u), (co.z - zb) / 1.0)
    noir = mat_simple('rampe_noire', (0.02, 0.02, 0.02))
    gyro = mat_emissif('gyro_bleu', (0.05, 0.2, 1.0), 2.0)
    ztoit = max(v.co.z for v in o.data.vertices if abs(v.co.y + 0.1) < 0.3 and abs(v.co.x) < 0.3)
    rampe(o, -0.1, ztoit - 0.02, 1.1, gyro, noir)
    exporter(o, kind)
    return taille


if __name__ == '__main__':
    for k in ('vsav', 'umh'):
        t = fourgon(k)
        print(k, tuple(round(c, 2) for c in t))
    for k in ('smur', 'police'):
        t = vl(k)
        print(k, tuple(round(c, 2) for c in t))
