"""
Le Bataclan (Paris 11e), reconstruit d'après sa disposition réelle
=================================================================
Usage : python3 outils/blender/bataclan.py [--sans-plan]

Sources (disposition publique de la salle) :
 - salle d'environ 23 m de large sur 25 m de profondeur, un balcon en U
   (fond + côtés), parterre debout (« fosse ») devant la scène ;
 - entrée au 50, boulevard Voltaire ; hall d'entrée éclairci en 2016 ;
 - bar et escalier vers l'étage sur la gauche de la salle (en regardant
   la scène), issues de secours à gauche près de l'entrée de la salle
   et derrière la scène, sur le passage Saint-Pierre-Amelot ;
 - rénovation 2016 : parquet, bar et peintures refaits, poteaux du balcon
   retirés ; lettres rouges BATACLAN sur la façade.

Repère du plan (mètres) : x vers l'est (boulevard Voltaire à droite),
y vers le sud (passage Saint-Pierre-Amelot en bas). La scène est à
l'ouest, comme dans la réalité (le bâtiment s'étend du boulevard vers
la rue Amelot, le passage longe son côté gauche).

Produit :
 modeles/lieux/bataclan.glb          décor 3D (matériaux et textures)
 scenarios/bataclan/plan.jpg         vue de dessus rendue (mode 2D, cartes)
 scenarios/bataclan/lumieres.json    lumières, sols surélevés (scène, balcon, escaliers)
 scenarios/bataclan/scenario.json    zones, départ de l'équipe, PMA, échelle (mis à jour)
 scenarios/bataclan/nav.json         grille de marche multi-niveaux (chemins des personnages)
"""

import bpy  # noqa: F401  (doit précéder les autres modules Blender)
import bmesh
import json
import math
import os
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SC = os.path.join(ROOT, 'scenarios', 'bataclan')
OUT_GLB = os.path.join(ROOT, 'modeles', 'lieux', 'bataclan.glb')
TMP = os.path.join(ROOT, 'outils', 'blender', 'tmp')
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
os.makedirs(TMP, exist_ok=True)

W_M, H_M = 64.0, 36.0          # emprise du plan
PXM = 40                        # pixels du plan par mètre → 2560 × 1440
rnd = random.Random(13)

# ---------------------------------------------------------------- disposition
MUR_EXT = 5.2                   # murs coupés (vue en coupe) : on voit dedans
BALCON = 3.4                    # niveau du balcon
GAL_D = 2.3                     # profondeur des galeries latérales
SALLE = dict(x0=19.5, x1=44.0, y0=7.0, y1=30.0)      # 24,5 × 23 m
SCENE = dict(x0=11.0, x1=19.5, y0=7.0, y1=30.0, h=1.1, ouv=(11.5, 25.5))
FOND = dict(x0=40.0, x1=45.0)   # balcon du fond (gradins montant vers l'est)
GALERIES = dict(x0=25.0, x1=40.0)
FOYER = dict(x0=44.4, x1=51.6, y0=10.6, y1=26.4)
ESC_S = dict(x0=45.0, x1=51.6, y0=27.0, y1=30.0, pied=50.0)   # escalier « de gauche » vers le balcon
ESC_N = dict(x0=45.0, x1=51.6, y0=7.0, y1=10.0, pied=50.0)    # (palier entre pied et x1, face à la porte du hall)
FACADE_X = 52.0
PASSAGE = dict(y0=31.0, y1=35.0)
BAR = dict(x0=30.5, x1=39.0, y=26.6)


# ---------------------------------------------------------------- textures (PIL)
def save(img, name):
    p = os.path.join(TMP, name)
    img.save(p, quality=88)
    return p


def tex_parquet():
    S = 1024
    a = np.zeros((S, S, 3), np.float32)
    plank_w = S // 8
    r = np.random.default_rng(1)
    for i in range(8):
        off = r.integers(0, S)
        x0 = i * plank_w
        y = 0
        while y < S + S:
            L = r.integers(S // 3, S)
            base = np.array([0.50, 0.33, 0.19]) * r.uniform(0.75, 1.1)
            ys = np.arange(y, y + L) + off
            for yy in ys:
                a[yy % S, x0:x0 + plank_w] = base
            y += L
    grain = r.normal(0, 1, (S, S)).astype(np.float32)
    grain = np.cumsum(grain, axis=0) / 40
    grain = (grain - grain.mean()) / (grain.std() + 1e-6)
    a *= (1 + 0.06 * grain[..., None])
    a[:, ::plank_w] *= 0.45
    img = Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8))
    return save(img.filter(ImageFilter.GaussianBlur(0.6)), 'parquet.jpg')


def tex_noise(color, amp=0.08, scale=3, name='n.jpg', S=512, seed=0):
    r = np.random.default_rng(seed)
    n = np.zeros((S, S), np.float32)
    for k in range(1, 6):
        g = r.normal(0, 1, (S // (2 ** (5 - k)) + 1,) * 2).astype(np.float32)
        img = Image.fromarray(((g - g.min()) / (np.ptp(g) + 1e-6) * 255).astype(np.uint8)).resize((S, S), Image.BICUBIC)
        n += (np.asarray(img, np.float32) / 255 - 0.5) / k
    a = np.array(color, np.float32)[None, None] * (1 + amp * scale * n[..., None])
    return save(Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8)), name)


def tex_paves():
    S = 1024
    img = Image.new('RGB', (S, S), (40, 40, 44))
    d = ImageDraw.Draw(img)
    r = random.Random(3)
    step = 64
    for j in range(0, S, step):
        off = (j // step % 2) * step // 2
        for i in range(-step, S, step):
            c = r.randint(70, 105)
            d.rounded_rectangle([i + off + 3, j + 3, i + off + step - 3, j + step - 3], 10, fill=(c, c - 2, c - 6))
    return save(img.filter(ImageFilter.GaussianBlur(1.2)), 'paves.jpg')


def tex_bitume():
    return tex_noise((0.16, 0.16, 0.17), amp=0.12, name='bitume.jpg', seed=5)


def tex_trottoir():
    S = 512
    img = Image.open(tex_noise((0.42, 0.41, 0.39), amp=0.05, name='trot0.jpg', seed=7))
    d = ImageDraw.Draw(img)
    for k in range(0, S, 128):
        d.line([(k, 0), (k, S)], fill=(70, 70, 70), width=2)
        d.line([(0, k), (S, k)], fill=(70, 70, 70), width=2)
    return save(img, 'trottoir.jpg')


def tex_carrelage():
    S = 512
    img = Image.new('RGB', (S, S))
    d = ImageDraw.Draw(img)
    n = 8
    for j in range(n):
        for i in range(n):
            c = (232, 228, 220) if (i + j) % 2 else (40, 40, 44)
            d.rectangle([i * S // n, j * S // n, (i + 1) * S // n, (j + 1) * S // n], fill=c)
    return save(img, 'carrelage.jpg')


def tex_moquette():
    return tex_noise((0.30, 0.05, 0.06), amp=0.10, name='moquette.jpg', seed=9)


def tex_scene():
    S = 1024
    a = np.full((S, S, 3), 0.07, np.float32)
    r = np.random.default_rng(4)
    for i in range(0, S, S // 10):
        a[:, i:i + S // 10] *= r.uniform(0.8, 1.25)
    a[:, ::S // 10] = 0.02
    for _ in range(6):                                   # repères de scène (gaffer)
        x, y = r.integers(0, S - 40, 2)
        a[y:y + 6, x:x + 40] = (0.8, 0.8, 0.75)
    return save(Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8)), 'scene.jpg')


def tex_lettres(text, w, h, color, bg=(0, 0, 0), font_size=None, name='l.png'):
    img = Image.new('RGB', (w, h), bg)
    d = ImageDraw.Draw(img)
    f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', font_size or int(h * 0.7))
    tw = d.textlength(text, font=f)
    d.text(((w - tw) / 2, h * 0.12), text, fill=color, font=f)
    return save(img, name)


# ---------------------------------------------------------------- matériaux
def material(name, color=(0.8, 0.8, 0.8), rough=0.8, metal=0.0, tex=None, emit=None, strength=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if tex:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = bpy.data.images.load(tex)
        nt.links.new(t.outputs['Color'], p.inputs['Base Color'])
    if emit:
        p.inputs['Emission Color'].default_value = (*emit, 1)
        p.inputs['Emission Strength'].default_value = strength
        if tex:
            nt.links.new(nt.nodes['Image Texture'].outputs['Color'], p.inputs['Emission Color'])
    return m


# ---------------------------------------------------------------- géométrie
#  Les quads sont accumulés par matériau puis réunis en un objet chacun
#  (peu d'appels de dessin dans le navigateur). Coordonnées du plan :
#  (x, y) → Blender (x, -y), z vers le haut.
QUADS = {}


def quad(mat, pts, uvs):
    QUADS.setdefault(mat, []).append((pts, uvs))


def box(mat, x0, y0, x1, y1, z0, z1, uv=1.0, sides=True, top=True, bottom=False):
    """Pavé ; uv = taille en mètres d'une répétition de texture."""
    X0, X1, Y0, Y1 = x0, x1, -y1, -y0
    s = 1 / uv
    if top:
        quad(mat, [(X0, Y0, z1), (X1, Y0, z1), (X1, Y1, z1), (X0, Y1, z1)],
             [(x0 * s, y1 * s), (x1 * s, y1 * s), (x1 * s, y0 * s), (x0 * s, y0 * s)])
    if bottom:
        quad(mat, [(X0, Y1, z0), (X1, Y1, z0), (X1, Y0, z0), (X0, Y0, z0)],
             [(x0 * s, y0 * s), (x1 * s, y0 * s), (x1 * s, y1 * s), (x0 * s, y1 * s)])
    if not sides:
        return
    zs0, zs1 = z0 * s, z1 * s
    quad(mat, [(X0, Y0, z0), (X1, Y0, z0), (X1, Y0, z1), (X0, Y0, z1)], [(x0 * s, zs0), (x1 * s, zs0), (x1 * s, zs1), (x0 * s, zs1)])   # sud
    quad(mat, [(X1, Y1, z0), (X0, Y1, z0), (X0, Y1, z1), (X1, Y1, z1)], [(x1 * s, zs0), (x0 * s, zs0), (x0 * s, zs1), (x1 * s, zs1)])   # nord
    quad(mat, [(X1, Y0, z0), (X1, Y1, z0), (X1, Y1, z1), (X1, Y0, z1)], [(y1 * s, zs0), (y0 * s, zs0), (y0 * s, zs1), (y1 * s, zs1)])   # est
    quad(mat, [(X0, Y1, z0), (X0, Y0, z0), (X0, Y0, z1), (X0, Y1, z1)], [(y0 * s, zs0), (y1 * s, zs0), (y1 * s, zs1), (y0 * s, zs1)])   # ouest


def wall(mat, x0, y0, x1, y1, h, t=0.3, z0=0.0, openings=()):
    """Mur droit (horizontal ou vertical) avec ouvertures [(début, fin, hauteur)] le long du mur."""
    horiz = abs(y1 - y0) < 1e-6
    a0, a1 = (x0, x1) if horiz else (y0, y1)
    cuts = sorted(openings)
    segs, cur = [], a0
    for (o0, o1, oh) in cuts:
        segs.append((cur, o0, z0, h))
        if oh < h:
            segs.append((o0, o1, z0 + oh, h))       # linteau
        cur = o1
    segs.append((cur, a1, z0, h))
    for (s0, s1, za, zb) in segs:
        if s1 - s0 < 1e-3:
            continue
        if horiz:
            box(mat, s0, y0 - t / 2, s1, y0 + t / 2, za, zb, uv=2.5)
        else:
            box(mat, x0 - t / 2, s0, x0 + t / 2, s1, za, zb, uv=2.5)


def build_quads():
    objs = []
    for mat, qs in QUADS.items():
        me = bpy.data.meshes.new(mat.name)
        bm = bmesh.new()
        uvl = bm.loops.layers.uv.new('UVMap')
        for pts, uvs in qs:
            vs = [bm.verts.new(p) for p in pts]
            f = bm.faces.new(vs)
            for lp, uv in zip(f.loops, uvs):
                lp[uvl].uv = uv
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bm.to_mesh(me)
        bm.free()
        me.materials.append(mat)
        ob = bpy.data.objects.new(mat.name, me)
        bpy.context.collection.objects.link(ob)
        objs.append(ob)
    return objs


def cylinder(mat, x, y, r, z0, z1, n=12):
    X, Y = x, -y
    for i in range(n):
        a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        p0 = (X + r * math.cos(a0), Y + r * math.sin(a0))
        p1 = (X + r * math.cos(a1), Y + r * math.sin(a1))
        quad(mat, [(*p0, z0), (*p1, z0), (*p1, z1), (*p0, z1)], [(i / n, 0), ((i + 1) / n, 0), ((i + 1) / n, 1), (i / n, 1)])


def blob(mat, x, y, z, r, seed=0):
    """Feuillage : icosphère déformée."""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=r, location=(x, -y, z))
    ob = bpy.context.active_object
    rr = random.Random(seed)
    for v in ob.data.vertices:
        v.co *= 0.85 + 0.3 * rr.random()
    ob.data.materials.append(mat)
    return ob


# ---------------------------------------------------------------- construction
def construire():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    T = dict(parquet=tex_parquet(), paves=tex_paves(), bitume=tex_bitume(), trottoir=tex_trottoir(),
             carrelage=tex_carrelage(), moquette=tex_moquette(), scene=tex_scene(),
             mur=tex_noise((0.23, 0.07, 0.07), amp=0.05, name='mur.jpg', seed=11),
             mur_clair=tex_noise((0.80, 0.78, 0.72), amp=0.03, name='murclair.jpg', seed=12),
             beton=tex_noise((0.35, 0.34, 0.33), amp=0.08, name='beton.jpg', seed=13),
             voisins=tex_noise((0.10, 0.10, 0.11), amp=0.06, name='voisins.jpg', seed=14))
    M = dict(
        parquet=material('parquet', tex=T['parquet'], rough=0.55),
        scene=material('plancher_scene', tex=T['scene'], rough=0.7),
        mur=material('mur_salle', tex=T['mur'], rough=0.9),
        mur_clair=material('mur_hall', tex=T['mur_clair'], rough=0.85),
        noir=material('noir_mat', (0.03, 0.03, 0.035), rough=0.9),
        noir_sol=material('noir_sol', (0.035, 0.035, 0.04), rough=0.85),       # praticables, marches : on y marche
        balcon=material('balcon_face', (0.06, 0.05, 0.05), rough=0.6),
        dore=material('dorure', (0.75, 0.55, 0.22), rough=0.35, metal=0.8),
        moquette=material('moquette', tex=T['moquette'], rough=1.0),
        siege=material('siege_velours', (0.42, 0.03, 0.05), rough=0.85),
        bois=material('bois_bar', (0.22, 0.12, 0.06), rough=0.5),
        zinc=material('zinc', (0.7, 0.7, 0.72), rough=0.3, metal=0.9),
        carrelage=material('carrelage', tex=T['carrelage'], rough=0.35),
        beton=material('beton', tex=T['beton'], rough=0.95),
        paves=material('paves', tex=T['paves'], rough=0.9),
        bitume=material('bitume', tex=T['bitume'], rough=0.95),
        trottoir=material('trottoir', tex=T['trottoir'], rough=0.9),
        voisins=material('immeubles_voisins', tex=T['voisins'], rough=1.0),
        metal=material('metal_noir', (0.05, 0.05, 0.06), rough=0.4, metal=0.7),
        alu=material('alu_truss', (0.55, 0.56, 0.6), rough=0.35, metal=0.9),
        hp=material('enceintes', (0.02, 0.02, 0.025), rough=0.5),
        grille=material('grille_hp', (0.08, 0.08, 0.09), rough=0.7, metal=0.3),
        rideau=material('rideau', (0.25, 0.02, 0.03), rough=1.0),
        blanc=material('blanc', (0.85, 0.85, 0.82), rough=0.5),
        vert=material('vert_feuillage', (0.07, 0.16, 0.06), rough=1.0),
        tronc=material('tronc', (0.18, 0.14, 0.1), rough=1.0),
        facade=material('facade', (0.80, 0.60, 0.25), rough=0.8),
        facade_rouge=material('facade_rouge', (0.55, 0.08, 0.06), rough=0.7),
        facade_verte=material('facade_verte', (0.08, 0.28, 0.2), rough=0.7),
        vitre=material('vitre', (0.05, 0.07, 0.09), rough=0.1, metal=0.5),
        sortie=material('baes_sortie', tex=tex_lettres('SORTIE', 256, 96, (255, 255, 255), (20, 150, 60), name='sortie.png'), emit=(1, 1, 1), strength=3.0),
        lettres=material('lettres_bataclan', (0.9, 0.05, 0.04), emit=(1.0, 0.08, 0.05), strength=6.0),
        bouteilles=material('bouteilles', (0.2, 0.35, 0.2), rough=0.15, emit=(0.9, 0.55, 0.2), strength=0.6),
        vsav=material('vsav_rouge', (0.75, 0.05, 0.04), rough=0.4, metal=0.2),
        smur_auto=material('smur_blanc', (0.9, 0.9, 0.88), rough=0.35, metal=0.2),
        bleu=material('gyro_bleu', (0.1, 0.3, 1.0), emit=(0.1, 0.3, 1.0), strength=8.0),
        ambre=material('feu_ambre', (1.0, 0.6, 0.1), emit=(1.0, 0.6, 0.1), strength=4.0),
        console=material('console', (0.06, 0.06, 0.07), rough=0.5, emit=(0.2, 0.5, 1.0), strength=0.15),
    )
    lum = []          # lumières pour le jeu (coordonnées du plan, mètres)
    sols = []         # sols surélevés (hauteur sous les pieds)

    # ---- sols extérieurs
    box(M['voisins'], 0, 0, FACADE_X, 6.0, 0, 9.0, uv=6, sides=True)                 # immeubles au nord
    box(M['voisins'], 0, 6.0, 4.0, PASSAGE['y0'], 0, 9.0, uv=6)                       # mitoyen à l'ouest
    box(M['voisins'], 0, PASSAGE['y1'], 56.5, H_M, 0, 9.0, uv=6)                      # immeubles au sud du passage
    box(M['paves'], 0, PASSAGE['y0'], 56.5, PASSAGE['y1'], -0.02, 0.0, uv=3, sides=False)      # passage St-Pierre-Amelot
    box(M['trottoir'], FACADE_X, 0, 56.5, H_M, 0.0, 0.14, uv=4)                        # trottoir
    box(M['bitume'], 56.5, 0, W_M, H_M, -0.02, 0.0, uv=6, sides=False)                # boulevard Voltaire
    for yy in np.arange(1, H_M, 4.5):                                                  # marquage
        if yy + 2.5 > 25.0 and yy < 30.0:
            continue                                                                    # pas sous la tente du PMA
        box(M['blanc'], 60.2, yy, 60.35, yy + 2.5, 0, 0.005, sides=False)
    for i, ty in enumerate([3.5, 12.5, 24.0, 33.0]):                                   # platanes
        cylinder(M['tronc'], 55.3, ty, 0.22, 0, 3.2)
        blob(M['vert'], 55.3, ty, 4.6, 2.2, seed=i)
        lum.append({'type': 'rue', 'x': 55.6, 'y': ty + 2.2})

    # ---- dalle du bâtiment
    box(M['beton'], 4.0, 6.0, FACADE_X, PASSAGE['y0'], -0.02, 0.0, uv=4, sides=False)

    # ---- murs extérieurs (avec issues)
    t = 0.5
    wall(M['mur'], 4.0, 6.25, FACADE_X, 6.25, MUR_EXT, t)                                              # nord
    wall(M['mur'], 4.25, 6.0, 4.25, 31.0, MUR_EXT, t)                                                  # ouest
    wall(M['mur'], 4.0, 30.75, FACADE_X, 30.75, MUR_EXT, t,
         openings=[(8.6, 10.4, 2.3),         # issue derrière la scène, sur la gauche
                   (41.4, 43.4, 2.3)])       # issue de la salle, près de l'entrée de la salle
    # façade boulevard Voltaire : trois portes
    wall(M['facade'], FACADE_X - 0.25, 6.0, FACADE_X - 0.25, 31.0, MUR_EXT + 1.2, t,
         openings=[(14.6, 16.6, 2.8), (17.6, 19.6, 2.8), (20.6, 22.6, 2.8)])
    # décor de façade (bandes rouges et vertes, auvent « pagode », lettres)
    box(M['facade_rouge'], FACADE_X, 6.0, FACADE_X + 0.15, 31.0, 3.3, 3.7)
    box(M['facade_verte'], FACADE_X, 6.0, FACADE_X + 0.12, 31.0, MUR_EXT + 0.7, MUR_EXT + 1.2)
    for k, (a, b) in enumerate([(9.0, 13.5), (23.5, 28.0)]):
        box(M['vitre'], FACADE_X, a, FACADE_X + 0.05, b, 1.0, 2.8)
    # auvent : deux pans relevés aux extrémités (toit de pagode stylisé)
    box(M['facade_rouge'], FACADE_X, 13.4, FACADE_X + 1.6, 23.8, 3.0, 3.15, uv=2)
    box(M['dore'], FACADE_X + 1.5, 13.4, FACADE_X + 1.65, 23.8, 2.85, 3.15)
    for yy in (13.2, 23.6):
        box(M['facade_rouge'], FACADE_X, yy, FACADE_X + 1.9, yy + 0.4, 3.0, 3.6)
    # lettres BATACLAN (lumineuses) au-dessus de l'auvent
    bpy.ops.object.text_add(location=(FACADE_X + 0.25, -18.6, 3.9))
    tx = bpy.context.active_object
    tx.data.body = 'BATACLAN'
    tx.data.align_x = 'CENTER'
    tx.data.size = 1.35
    tx.data.extrude = 0.08
    tx.rotation_euler = (math.radians(90), 0, math.radians(90))
    tx.data.materials.append(M['lettres'])
    deps = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tx.evaluated_get(deps))
    lettres = bpy.data.objects.new('lettres_BATACLAN', me)
    lettres.matrix_world = tx.matrix_world.copy()
    bpy.context.collection.objects.link(lettres)
    bpy.data.objects.remove(tx)
    # mise à l'échelle : la largeur du mot couvre l'auvent (≈ 9 m)
    dims = lettres.dimensions
    lettres.scale = (9.0 / max(dims.x, 1e-3),) * 3
    lum.append({'type': 'enseigne', 'x': FACADE_X + 1.2, 'y': 18.6, 'h': 4.6})

    # ---- salle : sol, murs
    S = SALLE
    box(M['parquet'], S['x0'], S['y0'], S['x1'], S['y1'], 0, 0.02, uv=4, sides=False)
    # cloison salle / hall (porte le balcon du fond) : trois doubles portes
    wall(M['mur'], S['x1'], 6.5, S['x1'], 30.5, BALCON, 0.4,
         openings=[(11.6, 13.6, 2.4), (17.6, 19.6, 2.4), (23.4, 25.4, 2.4)])

    # ---- scène
    P = SCENE
    o0, o1 = P['ouv']
    box(M['scene'], P['x0'], P['y0'] + 0.3, P['x1'], P['y1'] - 0.3, 0, P['h'], uv=6)
    sols.append({'nom': 'scène', 'poly': rect(P['x0'], P['y0'] + 0.3, P['x1'], P['y1'] - 0.3), 'h': P['h']})
    box(M['noir'], P['x1'] - 0.05, o0, P['x1'] + 0.05, o1, 0, P['h'])                 # nez de scène
    # cadre de scène (murs du proscenium) + rideaux
    for (a, b) in [(P['y0'], o0), (o1, P['y1'])]:
        box(M['mur'], P['x1'] - 0.6, a, P['x1'], b, 0, MUR_EXT)
        box(M['dore'], P['x1'] - 0.05, (o0 - 0.25) if a < o0 else o1, P['x1'] + 0.05, (o0) if a < o0 else o1 + 0.25, 0, MUR_EXT)
    box(M['rideau'], P['x1'] - 1.3, o0, P['x1'] - 0.9, o0 + 1.2, P['h'], MUR_EXT)
    box(M['rideau'], P['x1'] - 1.3, o1 - 1.2, P['x1'] - 0.9, o1, P['h'], MUR_EXT)
    box(M['noir'], P['x0'] + 0.6, o0, P['x0'] + 0.8, o1, P['h'], MUR_EXT)             # pendrillon de fond
    # praticable batterie, amplis, retours, micros
    h = P['h']
    box(M['noir_sol'], 13.0, 16.4, 15.6, 20.6, h, h + 0.45)
    sols.append({'nom': 'praticable', 'poly': rect(13.0, 16.4, 15.6, 20.6), 'h': h + 0.45})
    for yy in (16.9, 19.3):
        cylinder(M['zinc'], 14.3, yy, 0.28, h + 0.45, h + 0.9)                              # fûts
    cylinder(M['zinc'], 13.6, 18.5, 0.35, h + 0.45, h + 0.75)
    for (ax, ay) in [(13.0, 12.5), (13.0, 23.2), (16.5, 12.2), (16.5, 24.0)]:          # amplis
        box(M['hp'], ax, ay, ax + 0.8, ay + 1.4, h, h + 1.3)
        box(M['grille'], ax + 0.79, ay + 0.1, ax + 0.82, ay + 1.3, h + 0.1, h + 1.2)
    for yy in np.linspace(o0 + 1.2, o1 - 1.2, 5):                                       # retours
        box(M['hp'], P['x1'] - 1.1, yy - 0.35, P['x1'] - 0.5, yy + 0.35, h, h + 0.4)
    for yy in np.linspace(o0 + 2.5, o1 - 2.5, 4):                                       # pieds de micro
        cylinder(M['metal'], P['x1'] - 1.8, yy, 0.025, h, h + 1.6, n=6)
    # PA (empilements de part et d'autre du cadre, dans la salle)
    for (a, b) in [(o0 - 1.5, o0 + 0.1), (o1 - 0.1, o1 + 1.5)]:
        box(M['hp'], P['x1'], a, P['x1'] + 1.3, b, 0, 2.6)
        box(M['grille'], P['x1'] + 1.29, a + 0.1, P['x1'] + 1.32, b - 0.1, 0.1, 2.5)
    # pont lumière (truss) au-dessus de la scène
    for xx in (13.0, 17.5):
        box(M['alu'], xx - 0.15, o0 - 0.5, xx + 0.15, o1 + 0.5, 5.5, 5.8, sides=True)
    for (a, b) in [(o0 - 0.5, o0 - 0.2), (o1 + 0.2, o1 + 0.5)]:
        box(M['alu'], 12.85, a, 17.65, b, 5.5, 5.8)
    for k, yy in enumerate(np.linspace(o0 + 0.5, o1 - 0.5, 6)):
        lum.append({'type': 'scene', 'x': 17.5, 'y': float(yy), 'h': 5.4, 'cible': [15.0 + (k % 2), float(yy)]})
    # marches d'accès à la scène, dans le couloir photo (entre les retours)
    for (a, b) in [(13.9, 15.1), (21.9, 23.1)]:
        for st in range(4):
            box(M['noir_sol'], P['x1'] + st * 0.3, a, P['x1'] + 0.3 + st * 0.3, b, 0, P['h'] - (st + 1) * P['h'] / 5)
    # crash barrier devant la scène
    bx = P['x1'] + 2.2
    box(M['metal'], bx, o0 + 0.5, bx + 0.08, o1 - 0.5, 0, 1.15)
    for yy in np.arange(o0 + 0.5, o1 - 0.5, 1.0):
        box(M['metal'], bx - 0.6, yy, bx + 0.08, yy + 0.06, 0, 0.05)

    # ---- coulisses / loges (ouest) et dégagement vers l'issue derrière la scène
    wall(M['mur_clair'], 8.0, 6.5, 8.0, 30.5, 2.8, 0.2, openings=[(9.5, 10.5, 2.1), (15.5, 16.5, 2.1), (21.5, 22.5, 2.1), (26.5, 27.5, 2.1)])
    for yy in (13.0, 19.0, 25.0):
        wall(M['mur_clair'], 4.5, yy, 8.0, yy, 2.8, 0.15)
    box(M['carrelage'], 4.5, 6.5, 8.0, 30.5, 0, 0.01, uv=3, sides=False)
    box(M['beton'], 8.0, 6.5, P['x0'], 30.5, 0, 0.01, uv=4, sides=False)
    for yy in (8.0, 14.0, 20.0):                                                         # loges : table, miroir, canapé
        box(M['bois'], 4.6, yy, 5.2, yy + 3.0, 0, 0.8)
        box(M['blanc'], 4.55, yy + 0.3, 4.6, yy + 2.7, 1.0, 1.9)
        box(M['siege'], 6.8, yy + 3.0, 7.7, yy + 4.6, 0, 0.5)                             # (pas devant la porte)
        lum.append({'type': 'chaud', 'x': 6.0, 'y': yy + 1.5, 'h': 2.6, 'i': 0.6})
    for k in range(5):                                                                    # flight-cases
        box(M['hp'], 9.0, 8.0 + k * 1.3, 10.6, 8.0 + k * 1.3 + 1.0, 0, 0.9)

    # ---- balcon du fond (gradins montant vers l'est)
    F = FOND
    n_g = 4
    pas = (F['x1'] - F['x0']) / n_g
    for g in range(n_g):
        z = BALCON + g * 0.42
        x0 = F['x0'] + g * pas
        box(M['moquette'], x0, S['y0'], F['x1'], S['y1'], z, z + 0.42 if g < n_g - 1 else z + 0.42, uv=3)
        sols.append({'nom': f'balcon gradin {g + 1}', 'poly': rect(x0, S['y0'], x0 + pas, S['y1']), 'h': z + 0.42})
        # fauteuils : un gradin sur deux (les autres restent dégagés), par blocs de
        # cinq séparés par des allées, pour qu'on puisse y coucher une victime
        if g % 2 == 0:
            continue
        for b0 in np.arange(S['y0'] + 1.2, S['y1'] - 1.0, 5 * 0.55 + 1.3):
            for yy in b0 + np.arange(5) * 0.55:
                if yy > S['y1'] - 1.0 or 17.0 < yy < 20.0:
                    continue                                                                # allée centrale
                seat(M, x0 + pas * 0.62, yy, z + 0.42)
    ga, gb = S['y0'] + GAL_D, S['y1'] - GAL_D           # garde-corps entre les galeries (on passe des galeries au fond)
    box(M['balcon'], F['x0'] - 0.15, ga, F['x0'], gb, BALCON - 0.5, BALCON + 1.0)
    box(M['dore'], F['x0'] - 0.2, ga, F['x0'] - 0.1, gb, BALCON + 0.92, BALCON + 1.02)
    box(M['dore'], F['x0'] - 0.2, ga, F['x0'] - 0.1, gb, BALCON - 0.1, BALCON - 0.02)

    # ---- galeries latérales (un rang, au-dessus des bas-côtés)
    G = GALERIES
    for (a, b, edge) in [(S['y0'], S['y0'] + GAL_D, S['y0'] + GAL_D), (S['y1'] - GAL_D, S['y1'], S['y1'] - GAL_D)]:
        box(M['moquette'], G['x0'], a, G['x1'], b, BALCON - 0.35, BALCON, uv=3, bottom=True)
        sols.append({'nom': 'galerie', 'poly': rect(G['x0'], a, G['x1'], b), 'h': BALCON})
        e0, e1 = (edge - 0.15, edge) if a < 15 else (edge, edge + 0.15)
        box(M['balcon'], G['x0'], e0, G['x1'], e1, BALCON - 0.5, BALCON + 1.0)
        box(M['dore'], G['x0'], e0 - 0.05, G['x1'], e1 + 0.05, BALCON + 0.92, BALCON + 1.02)
        for b0 in np.arange(G['x0'] + 0.8, G['x1'] - 0.5, 4 * 0.55 + 1.6):             # blocs de quatre, allées entre
            for xx in b0 + np.arange(4) * 0.55:
                if xx < G['x1'] - 0.3:
                    seat(M, xx, (a + b) / 2 + (0.35 if a < 15 else -0.35), BALCON, rot=90 if a < 15 else -90)
        # appliques murales
        for xx in np.arange(G['x0'] + 2, G['x1'], 5):
            lum.append({'type': 'applique', 'x': float(xx), 'y': (a + 0.3) if a < 15 else (b - 0.3), 'h': BALCON + 1.8})

    # ---- régie (au fond de la fosse, au centre)
    box(M['noir_sol'], 35.6, 16.4, 38.6, 20.6, 0, 0.3)
    sols.append({'nom': 'régie', 'poly': rect(35.6, 16.4, 38.6, 20.6), 'h': 0.3})
    for (a, b, c, d) in [(35.6, 16.4, 38.6, 16.5), (35.6, 20.5, 38.6, 20.6), (35.6, 16.4, 35.7, 20.6)]:
        box(M['noir'], a, b, c, d, 0.3, 1.25)
    box(M['console'], 36.4, 17.0, 37.4, 20.0, 0.3, 1.05)
    lum.append({'type': 'regie', 'x': 37.0, 'y': 18.5, 'h': 1.6})

    # ---- bar (gauche de la salle, au fond, sous la galerie)
    B = BAR
    box(M['bois'], B['x0'], B['y'], B['x1'], B['y'] + 0.7, 0, 1.08)
    box(M['zinc'], B['x0'] - 0.05, B['y'] - 0.05, B['x1'] + 0.05, B['y'] + 0.75, 1.08, 1.12)
    box(M['bois'], B['x0'], S['y1'] - 0.5, B['x1'], S['y1'] - 0.1, 0, 2.6)                  # arrière-bar
    for zz in (1.2, 1.6, 2.0):
        box(M['bouteilles'], B['x0'] + 0.2, S['y1'] - 0.62, B['x1'] - 0.2, S['y1'] - 0.5, zz, zz + 0.3)
    for k in range(4):
        lum.append({'type': 'bar', 'x': B['x0'] + 1.2 + k * 2.1, 'y': B['y'] + 1.4, 'h': 2.4})
    for k in range(7):                                                                    # tabourets renversés / debout
        xx = B['x0'] + 0.6 + k * 1.15
        cylinder(M['metal'], xx, B['y'] - 0.6, 0.18 if k % 3 else 0.2, 0, 0.75, n=8)

    # ---- hall d'entrée (clair, rénové en 2016)
    H = FOYER
    box(M['carrelage'], S['x1'], 6.5, FACADE_X - 0.5, 30.5, 0, 0.015, uv=2.4, sides=False)
    wall(M['mur_clair'], S['x1'] + 0.3, H['y0'] - 0.1, FACADE_X - 0.5, H['y0'] - 0.1, 3.2, 0.2, openings=[(50.0, 51.2, 2.2)])
    wall(M['mur_clair'], S['x1'] + 0.3, H['y1'] + 0.1, FACADE_X - 0.5, H['y1'] + 0.1, 3.2, 0.2, openings=[(50.0, 51.2, 2.2)])
    box(M['bois'], 45.0, 11.2, 46.0, 14.0, 0, 1.1)                                            # vestiaire
    box(M['blanc'], 44.7, 11.0, 44.75, 14.2, 0.8, 2.6)
    box(M['bois'], 48.6, 22.5, 50.6, 23.3, 0, 1.05)                                           # billetterie / merch
    for yy in (12.5, 18.5, 24.5):
        lum.append({'type': 'hall', 'x': 48.0, 'y': yy, 'h': 3.0})
    # BAES « SORTIE » au-dessus des issues
    for (x, y, r) in [(9.5, 30.4, 0), (42.4, 30.4, 0), (S['x1'] - 0.25, 18.6, 90), (FACADE_X - 0.6, 18.6, 90)]:
        if r == 0:
            quad(M['sortie'], [(x - 0.45, -y + 0.0, 2.55), (x + 0.45, -y + 0.0, 2.55), (x + 0.45, -y + 0.0, 2.85), (x - 0.45, -y + 0.0, 2.85)], [(0, 0), (1, 0), (1, 1), (0, 1)])
            box(M['blanc'], x - 0.47, y - 0.1, x + 0.47, y - 0.02, 2.53, 2.87)
        else:
            box(M['blanc'], x - 0.1, y - 0.47, x - 0.02, y + 0.47, 2.53, 2.87)
            quad(M['sortie'], [(x - 0.11, -y - 0.45, 2.55), (x - 0.11, -y + 0.45, 2.55), (x - 0.11, -y + 0.45, 2.85), (x - 0.11, -y - 0.45, 2.85)], [(0, 0), (1, 0), (1, 1), (0, 1)])
        lum.append({'type': 'exit', 'x': x, 'y': y, 'h': 2.7})

    # ---- escaliers vers le balcon (23 marches de 20 cm, montée vers l'ouest)
    top = BALCON + (n_g - 1) * 0.42 + 0.42
    for E, nom in [(ESC_S, 'escalier gauche'), (ESC_N, 'escalier droit')]:
        n = 23
        run = (E['pied'] - E['x0']) / n
        for i in range(n):
            z = (i + 1) * top / n
            box(M['moquette'], E['pied'] - (i + 1) * run, E['y0'], E['pied'] - i * run, E['y1'], 0, z, uv=2)
        # rampe côté hall (le palier, au pied, reste ouvert sur la porte)
        box(M['metal'], E['x0'], E['y0'] - 0.05 if E is ESC_S else E['y1'], E['pied'], (E['y0']) if E is ESC_S else E['y1'] + 0.05, 0, top + 1.0)
        sols.append({'nom': nom, 'poly': rect(E['x0'], E['y0'], E['pied'], E['y1']), 'rampe': {'axe': 'x', 'de': [E['pied'], 0.0], 'a': [E['x0'], top]}})

    # ---- dehors : véhicules de secours sur le boulevard
    vehicule(M, 59.0, 9.0, 'vsav', lum)
    vehicule(M, 59.0, 15.5, 'smur', lum)
    vehicule(M, 62.2, 16.5, 'vsav', lum)
    vehicule(M, 59.0, 30.6, 'police', lum)
    # tente du PMA
    tx0, ty0, tx1, ty1 = 58.0, 25.2, 63.0, 29.8
    for (a, b, c, d, op) in [(tx0, ty0, tx1, ty0, ()), (tx0, ty1, tx1, ty1, ()), (tx1, ty0, tx1, ty1, ()),
                             (tx0, ty0, tx0, ty1, [(26.3, 28.7, 2.2)])]:          # entrée côté trottoir
        wall(M['blanc'], a, b, c, d, 2.4, 0.08, openings=op)
    box(M['blanc'], tx0, ty0, tx1, ty1, 2.32, 2.4, uv=2, bottom=True)
    box(M['facade_rouge'], tx0, ty0, tx1, ty1, 2.4, 2.5)
    lum.append({'type': 'pma', 'x': 60.5, 'y': 27.5, 'h': 3.0})

    build_quads()
    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH':
            for p in ob.data.polygons:
                p.use_smooth = False
    return sols, lum


def rect(x0, y0, x1, y1):
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]


def seat(M, x, y, z, rot=0):
    """Fauteuil de balcon (assise + dossier) orienté vers la scène (ouest) ou la salle."""
    if rot == 0:
        box(M['siege'], x - 0.25, y - 0.24, x + 0.2, y + 0.24, z, z + 0.45)
        box(M['siege'], x + 0.2, y - 0.24, x + 0.3, y + 0.24, z, z + 0.78)
    elif rot == 90:      # galerie nord : regarde vers le sud
        box(M['siege'], x - 0.24, y - 0.2, x + 0.24, y + 0.25, z, z + 0.45)
        box(M['siege'], x - 0.24, y - 0.3, x + 0.24, y - 0.2, z, z + 0.78)
    else:                # galerie sud : regarde vers le nord
        box(M['siege'], x - 0.24, y - 0.25, x + 0.24, y + 0.2, z, z + 0.45)
        box(M['siege'], x - 0.24, y + 0.2, x + 0.24, y + 0.3, z, z + 0.78)


def vehicule(M, x, y, kind, lum):
    """Véhicule garé le long du boulevard (long de 6 m, orienté nord-sud)."""
    body = {'vsav': M['vsav'], 'smur': M['smur_auto'], 'police': M['smur_auto']}[kind]
    L = 6.2 if kind == 'vsav' else 4.8
    box(body, x - 1.05, y, x + 1.05, y + L * 0.72, 0.35, 2.7 if kind == 'vsav' else 1.6)
    box(body, x - 1.0, y + L * 0.72, x + 1.0, y + L, 0.35, 1.9 if kind == 'vsav' else 1.4)
    box(M['vitre'], x - 0.95, y + L * 0.86, x + 0.95, y + L * 0.97, 1.2 if kind == 'vsav' else 1.0, 1.85 if kind == 'vsav' else 1.38)
    if kind != 'vsav':
        box(M['bleu'] if kind == 'police' else M['ambre'], x - 1.06, y + 0.4, x + 1.06, y + L * 0.7, 0.8, 0.95)
    for (a, b) in [(-0.6, 0.6)]:
        box(M['bleu'], x + a - 0.15, y + L * 0.72 - 0.3, x + a + 0.15, y + L * 0.72, 2.7 if kind == 'vsav' else 1.6, 2.85 if kind == 'vsav' else 1.75)
        box(M['bleu'], x + b - 0.15, y + L * 0.72 - 0.3, x + b + 0.15, y + L * 0.72, 2.7 if kind == 'vsav' else 1.6, 2.85 if kind == 'vsav' else 1.75)
    for wy in (y + 0.9, y + L - 1.0):
        for wx in (x - 1.08, x + 0.93):
            box(M['hp'], wx, wy - 0.38, wx + 0.15, wy + 0.38, 0, 0.75)
    lum.append({'type': 'gyro', 'x': x, 'y': y + L * 0.72 - 0.15, 'h': 3.0 if kind == 'vsav' else 1.9})


# ---------------------------------------------------------------- navigation
#  Grille de marche à plusieurs niveaux (rez-de-chaussée, balcon, marches) :
#  chaque case de 25 cm porte la hauteur de chacun de ses sols praticables.
#  Un sol est praticable s'il est fait d'un matériau de sol, sans obstacle
#  au-dessus (1,9 m) ni à moins de NAV_R à l'horizontale (murs, garde-corps,
#  véhicules, comptoir…). Deux cases voisines se rejoignent si la marche
#  entre elles fait au plus NAV_PAS. Le jeu en tire ses chemins (js/nav.js).
NAV_CASE = 0.25
NAV_R = 0.28
NAV_PAS = 0.46
SOLS_MAT = {'parquet', 'plancher_scene', 'moquette', 'carrelage', 'beton', 'paves', 'bitume', 'trottoir', 'noir_sol'}
NAV_TRAVERSABLE = {'siege_velours'}      # on se faufile entre les rangées de fauteuils


def generer_nav(depart):
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    import base64
    from collections import deque
    bpy.context.view_layer.update()
    verts, polys, mats = [], [], []
    for ob in bpy.context.scene.objects:
        if ob.type != 'MESH':
            continue
        me, mw = ob.data, ob.matrix_world
        base = len(verts)
        verts.extend(mw @ v.co for v in me.vertices)
        for p in me.polygons:
            polys.append([base + i for i in p.vertices])
            mats.append(me.materials[p.material_index].name if len(me.materials) else '')
    bvh = BVHTree.FromPolygons(verts, polys)
    cols, rows = int(round(W_M / NAV_CASE)), int(round(H_M / NAV_CASE))
    down = Vector((0, 0, -1))
    dirs = [Vector((math.cos(a), math.sin(a), 0)) for a in np.arange(0, 2 * math.pi, math.pi / 4)]

    def libre(x, y, z):
        for hh in (0.55, 1.0, 1.6):
            o = Vector((x, -y, z + hh))
            for d in dirs:
                loc, n, i, dist = bvh.ray_cast(o, d, NAV_R)
                if loc is not None and mats[i] not in NAV_TRAVERSABLE:
                    return False
        return True

    niv = [[] for _ in range(cols * rows)]
    dessus = np.full(rows * cols, -32768, dtype='<i2')     # sol le plus haut de chaque case (vu du dessus)
    for r in range(rows):
        y = (r + 0.5) * NAV_CASE
        for c in range(cols):
            x = (c + 0.5) * NAV_CASE
            hits, o = [], Vector((x, -y, 15.0))
            while True:
                loc, n, i, dist = bvh.ray_cast(o, down, 40.0)
                if loc is None:
                    break
                hits.append((loc.z, n.z, mats[i]))
                o = Vector((x, -y, loc.z - 1e-3))
            gardes = []
            for (z, nz, m) in hits:
                if nz < 0.7 or m not in SOLS_MAT:
                    continue
                if dessus[r * cols + c] == -32768:
                    dessus[r * cols + c] = int(round(z * 100))
                if any(0 <= g - z < 0.3 for g in gardes):
                    continue                    # même sol (parquet posé sur la dalle…)
                gardes.append(z)
                if any(z + 0.12 < zz < z + 1.9 for (zz, _, _) in hits):
                    continue                    # obstacle au-dessus, ou intérieur d'un volume
                if libre(x, y, z):
                    niv[r * cols + c].append(z)
    # on ne garde que ce qui communique avec le point de départ de l'équipe
    def voisins(ci, z):
        r, c = divmod(ci, cols)
        for dr in (-1, 0, 1):
            for dc in (-1, 0, 1):
                if not (dr or dc):
                    continue
                rr, cc = r + dr, c + dc
                if not (0 <= rr < rows and 0 <= cc < cols):
                    continue
                for z2 in niv[rr * cols + cc]:
                    if abs(z2 - z) <= NAV_PAS:
                        yield rr * cols + cc, z2
    c0 = int(depart[1] / NAV_CASE) * cols + int(depart[0] / NAV_CASE)
    vu = set((c0, z) for z in niv[c0][:1])
    file = deque(vu)
    while file:
        ci, z = file.popleft()
        for nb in voisins(ci, z):
            if nb not in vu:
                vu.add(nb)
                file.append(nb)
    L = 0
    for ci in range(cols * rows):
        niv[ci] = sorted(z for z in niv[ci] if (ci, z) in vu)
        L = max(L, len(niv[ci]))
    arr = np.full((L, rows * cols), -32768, dtype='<i2')
    for ci, zs in enumerate(niv):
        for li, z in enumerate(zs):
            arr[li, ci] = int(round(z * 100))
    out = {'_comment': "Généré par outils/blender/bataclan.py : niveaux praticables par case (cm, -32768 = rien), du plus bas au plus haut.",
           'case': NAV_CASE, 'cols': cols, 'rows': rows, 'pxParMetre': PXM, 'pas': NAV_PAS, 'niveaux': L,
           'h': base64.b64encode(arr.tobytes()).decode(), 'dessus': base64.b64encode(dessus.tobytes()).decode()}
    json.dump(out, open(os.path.join(SC, 'nav.json'), 'w'))
    n = sum(len(z) for z in niv)
    print(f'Navigation : {cols}×{rows} cases, {L} niveaux, {n} cases praticables ({len(vu)} reliées)')
    return niv, cols, rows


# ---------------------------------------------------------------- export et plan
def exporter():
    bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format='GLB', export_image_format='JPEG',
                              export_jpeg_quality=82, export_apply=True, export_lights=False, export_cameras=False)
    print('GLB :', OUT_GLB, round(os.path.getsize(OUT_GLB) / 1e6, 2), 'Mo')


def rendre_plan(lum):
    """Vue de dessus orthographique (Cycles) → plan.jpg, puis légendes."""
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('plan')
    cam.type = 'ORTHO'
    cam.ortho_scale = W_M
    co = bpy.data.objects.new('plan', cam)
    co.location = (W_M / 2, -H_M / 2, 60)
    bpy.context.collection.objects.link(co)
    sc.camera = co
    sc.render.resolution_x = int(W_M * PXM)
    sc.render.resolution_y = int(H_M * PXM)
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 48
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.world = bpy.data.worlds.new('nuit')
    sc.world.use_nodes = True
    sc.world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.02, 0.025, 0.04, 1)
    sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.6
    sun = bpy.data.lights.new('lune', 'SUN')
    sun.energy = 1.4
    sun.angle = math.radians(8)
    so = bpy.data.objects.new('lune', sun)
    so.rotation_euler = (math.radians(18), math.radians(-12), 0)
    bpy.context.collection.objects.link(so)
    for l in lum:
        if l['type'] in ('exit', 'bar', 'hall', 'scene', 'chaud', 'applique', 'rue', 'gyro', 'enseigne', 'pma', 'regie'):
            col = {'exit': (0.2, 1, 0.4), 'bar': (1, 0.6, 0.25), 'hall': (1, 0.95, 0.85), 'scene': (1, 0.3, 0.6),
                   'chaud': (1, 0.75, 0.5), 'applique': (1, 0.7, 0.45), 'rue': (1, 0.8, 0.5), 'gyro': (0.2, 0.4, 1),
                   'enseigne': (1, 0.1, 0.05), 'pma': (1, 1, 1), 'regie': (0.3, 0.5, 1)}[l['type']]
            pw = {'exit': 40, 'bar': 120, 'hall': 300, 'scene': 500, 'chaud': 60, 'applique': 80, 'rue': 600,
                  'gyro': 300, 'enseigne': 400, 'pma': 400, 'regie': 40}[l['type']]
            pl = bpy.data.lights.new(l['type'], 'POINT')
            pl.energy = pw
            pl.color = col
            pl.shadow_soft_size = 0.4
            po = bpy.data.objects.new(l['type'], pl)
            po.location = (l['x'], -l['y'], l.get('h', 2.5) + 0.3)
            bpy.context.collection.objects.link(po)
    raw = os.path.join(TMP, 'plan_brut.png')
    sc.render.filepath = raw
    bpy.ops.render.render(write_still=True)
    legender(raw, os.path.join(SC, 'plan.jpg'))


def legender(src, dst):
    im = Image.open(src).convert('RGB')
    d = ImageDraw.Draw(im, 'RGBA')
    f = lambda s: ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-SemiBold.otf', s)
    P = lambda x, y: (x * PXM, y * PXM)

    def label(x, y, txt, size=34, col=(235, 235, 240, 235), rot=0):
        font = f(size)
        tw = d.textlength(txt, font=font)
        if rot:
            t = Image.new('RGBA', (int(tw) + 20, size + 20), (0, 0, 0, 0))
            td = ImageDraw.Draw(t)
            td.text((10 + 2, 8 + 2), txt, font=font, fill=(0, 0, 0, 200))
            td.text((10, 8), txt, font=font, fill=col)
            t = t.rotate(rot, expand=True)
            im.paste(t, (int(P(x, y)[0] - t.width / 2), int(P(x, y)[1] - t.height / 2)), t)
            return
        X, Y = P(x, y)
        d.text((X - tw / 2 + 2, Y - size / 2 + 2), txt, font=font, fill=(0, 0, 0, 200))
        d.text((X - tw / 2, Y - size / 2), txt, font=font, fill=col)

    label(15.2, 18.5, 'SCÈNE', 40)
    label(29.0, 18.5, 'FOSSE', 44, (235, 235, 240, 160))
    label(42.5, 18.5, 'BALCON', 30, rot=90)
    label(32.5, 8.2, 'GALERIE', 22, (235, 235, 240, 170))
    label(32.5, 29.0, 'GALERIE', 22, (235, 235, 240, 170))
    label(34.7, 25.6, 'BAR', 28, (255, 210, 160, 235))
    label(37.1, 21.3, 'RÉGIE', 20, (200, 215, 255, 220))
    label(48.0, 18.5, "HALL D'ENTRÉE", 24)
    label(6.2, 18.5, 'LOGES', 24, rot=90)
    label(28.0, 33.0, 'PASSAGE SAINT-PIERRE-AMELOT', 30, (220, 220, 225, 220))
    label(62.6, 9.0, 'BOULEVARD VOLTAIRE', 30, (220, 220, 225, 220), rot=90)
    label(54.4, 18.6, 'ENTRÉE', 24, rot=90)
    for (x, y) in [(9.5, 31.6), (42.4, 31.6)]:
        label(x, y + 0.2, 'SORTIE', 18, (120, 255, 160, 255))
    label(48.3, 28.6, 'ESCALIER', 18)
    label(48.3, 8.6, 'ESCALIER', 18)
    label(60.5, 27.5, 'PMA', 30, (20, 20, 20, 255))
    im.save(dst, quality=90)
    print('Plan :', dst, im.size)


# ---------------------------------------------------------------- scénario
def norm(x0, y0, x1, y1):
    return [round(x0 / W_M, 4), round(y0 / H_M, 4), round((x1 - x0) / W_M, 4), round((y1 - y0) / H_M, 4)]


def ecrire_scenario(sols, lum):
    S = SALLE
    # sols et lumières (mètres → pixels du plan)
    px = lambda v: round(v * PXM, 1)
    out = {
        '_comment': "Généré par outils/blender/bataclan.py. Coordonnées en pixels du plan ; h en mètres.",
        'modele': 'bataclan.glb', 'pxParMetre': PXM, 'w': int(W_M * PXM), 'h': int(H_M * PXM),
        'lumieres': [{**{k: v for k, v in l.items() if k not in ('x', 'y', 'cible')}, 'x': px(l['x']), 'y': px(l['y']),
                      **({'cible': [px(l['cible'][0]), px(l['cible'][1])]} if 'cible' in l else {})} for l in lum],
        'sols': [],
    }
    for s in sols:
        e = {'nom': s['nom'], 'poly': [[px(a), px(b)] for a, b in s['poly']]}
        if 'rampe' in s:
            r = s['rampe']
            e['rampe'] = {'axe': r['axe'], 'de': [px(r['de'][0]), r['de'][1]], 'a': [px(r['a'][0]), r['a'][1]]}
        else:
            e['h'] = s['h']
        out['sols'].append(e)
    json.dump(out, open(os.path.join(SC, 'lumieres.json'), 'w'), ensure_ascii=False, indent=1)

    p = os.path.join(SC, 'scenario.json')
    sc = json.load(open(p))
    G = GALERIES
    zones = {
        'fosse': [norm(S['x0'] + 2.6, S['y0'] + GAL_D + 0.4, 35.2, BAR['y'] - 0.8),            # devant la régie et le bar
                  norm(35.2, S['y0'] + GAL_D + 0.4, 39.6, 16.0), norm(35.2, 21.0, 39.6, 25.8),
                  norm(S['x0'] + 2.6, S['y0'] + 0.3, G['x0'] - 0.2, S['y0'] + GAL_D),           # bas-côtés hors galeries
                  norm(S['x0'] + 2.6, S['y1'] - GAL_D, G['x0'] - 0.2, S['y1'] - 0.3)],
        'balcon': [norm(FOND['x0'] + 0.3, S['y0'] + 0.4, FOND['x1'] - 0.2, S['y1'] - 0.4),
                   norm(G['x0'] + 0.3, S['y0'] + 0.3, G['x1'], S['y0'] + GAL_D - 0.3),
                   norm(G['x0'] + 0.3, S['y1'] - GAL_D + 0.3, G['x1'], S['y1'] - 0.3)],
        'bar': [norm(BAR['x0'], BAR['y'] - 1.6, BAR['x1'], BAR['y'] - 0.2)],
        'scene': [norm(SCENE['x0'] + 2.2, SCENE['ouv'][0] + 0.5, SCENE['x1'] - 0.4, SCENE['ouv'][1] - 0.5)],
        'escaliers_gauche': [norm(ESC_S['x0'], ESC_S['y0'] + 0.3, ESC_S['x1'], ESC_S['y1'] - 0.3),
                             norm(ESC_N['x0'], ESC_N['y0'] + 0.3, ESC_N['x1'], ESC_N['y1'] - 0.3)],
        'mezzanine': [norm(FOYER['x0'] + 2.0, FOYER['y0'] + 3.6, FACADE_X - 1.0, FOYER['y1'] - 0.6)],
        'couloir_gauche': [norm(6.0, PASSAGE['y0'] + 0.5, 50.0, PASSAGE['y1'] - 0.6)],          # victimes sorties dans le passage
        'couloir_droit': [norm(8.3, 7.0, 10.8, 30.2), norm(SCENE['x0'] + 0.4, 26.0, SCENE['x1'] - 0.8, 30.0)],
    }
    labels = {'balcon': 'Balcon (gradins et galeries)', 'mezzanine': "Hall d'entrée", 'escaliers_gauche': 'Escaliers du balcon',
              'couloir_gauche': 'Passage Saint-Pierre-Amelot (issues de secours)', 'couloir_droit': 'Coulisses et loges'}
    for z in sc['zones']:
        if z['id'] in zones:
            z['rects'] = zones[z['id']]
        if z['id'] in labels:
            z['label'] = labels[z['id']]
    sc['scale'] = {'planWidthMeters': W_M, '_comment': 'largeur réelle représentée par le plan, pour convertir distances et temps'}
    sc['team']['start'] = [round(54.2 / W_M, 4), round(18.6 / H_M, 4)]        # devant l'entrée, boulevard Voltaire
    sc['evacuation']['pma'] = [round(60.5 / W_M, 4), round(27.5 / H_M, 4)]     # tente du PMA sur le boulevard
    sc['evacuation']['pmaClearMeters'] = 4
    sc['vue3d'] = {'modele': 'bataclan.glb', 'dossier': 'modeles/lieux/', 'lumieres': 'lumieres.json'}
    sc['nav'] = 'nav.json'
    json.dump(sc, open(p, 'w'), ensure_ascii=False, indent=1)
    print('Scénario mis à jour :', p)


if __name__ == '__main__':
    sols, lum = construire()
    exporter()
    ecrire_scenario(sols, lum)
    generer_nav((54.2, 18.6))
    if '--sans-plan' not in sys.argv:
        rendre_plan(lum)
