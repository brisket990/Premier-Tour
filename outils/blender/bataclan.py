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
from mathutils import Vector, Matrix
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


def tex_affiches():
    """Quatre affiches de concert imaginaires (atlas 2 × 2)."""
    S = 512
    img = Image.new('RGB', (S, S))
    d = ImageDraw.Draw(img)
    big = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 46)
    small = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 20)
    rnd = random.Random(5)
    designs = [((20, 20, 30), (230, 60, 40), 'LIVE', 'NUIT ROCK'), ((235, 200, 60), (30, 30, 30), 'ROCK', 'EN CONCERT'),
               ((40, 90, 160), (240, 240, 230), 'TOUR', 'SOLD OUT'), ((120, 20, 60), (250, 170, 40), 'GIG', 'GUITARES')]
    for k, (bg, fg, t1, t2) in enumerate(designs):
        x0, y0 = (k % 2) * S // 2, (k // 2) * S // 2
        d.rectangle([x0, y0, x0 + S // 2 - 1, y0 + S // 2 - 1], fill=bg)
        for _ in range(6):
            cx, cy, rr = x0 + rnd.randint(20, 236), y0 + rnd.randint(70, 200), rnd.randint(14, 60)
            d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], outline=fg, width=4)
        d.text((x0 + 128 - d.textlength(t1, font=big) / 2, y0 + 16), t1, fill=fg, font=big)
        d.text((x0 + 128 - d.textlength(t2, font=small) / 2, y0 + 215), t2, fill=fg, font=small)
        d.rectangle([x0 + 3, y0 + 3, x0 + S // 2 - 4, y0 + S // 2 - 4], outline=(235, 235, 230), width=5)
    return save(img, 'affiches.png')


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


# ---------------------------------------------------------------- formes arrondies
#  Points en coordonnées du plan (x, y, z) ; convertis pour Blender dans loft().
#  Les anneaux successifs sont reliés par des quads ; l'orientation est corrigée
#  automatiquement (faces vers l'extérieur), y compris quand un repère est miroir.
def _newell(ring):
    nx = ny = nz = 0.0
    for i in range(len(ring)):
        x0, y0, z0 = ring[i]
        x1, y1, z1 = ring[(i + 1) % len(ring)]
        nx += (y0 - y1) * (z0 + z1)
        ny += (z0 - z1) * (x0 + x1)
        nz += (x0 - x1) * (y0 + y1)
    return (nx, ny, nz)


def loft(mat, rings, caps=(True, True), axis=None, cap_mat=None):
    R = [[(p[0], -p[1], p[2]) for p in ring] for ring in rings]
    if axis is None:
        c0 = [sum(q[i] for q in R[0]) / len(R[0]) for i in range(3)]
        c1 = [sum(q[i] for q in R[-1]) / len(R[-1]) for i in range(3)]
        ax = (c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2])
    else:
        ax = (axis[0], -axis[1], axis[2])
    nrm = _newell(R[0])
    if nrm[0] * ax[0] + nrm[1] * ax[1] + nrm[2] * ax[2] < 0:
        R = [list(reversed(r)) for r in R]
    n = len(R[0])
    for k in range(len(R) - 1):
        A, Bn = R[k], R[k + 1]
        for i in range(n):
            j = (i + 1) % n
            quad(mat, [A[i], A[j], Bn[j], Bn[i]], [(i / n * 2, k * 0.3), ((i + 1) / n * 2, k * 0.3), ((i + 1) / n * 2, (k + 1) * 0.3), (i / n * 2, (k + 1) * 0.3)])
    cm = cap_mat or mat
    if caps[0]:
        r = list(reversed(R[0]))
        quad(cm, r, [(q[0], q[1]) for q in r])
    if caps[1]:
        quad(cm, R[-1], [(q[0], q[1]) for q in R[-1]])


def rr_pts(hx, hy, r, seg):
    """Rectangle arrondi (demi-côtés hx, hy, rayon r), sens trigonométrique."""
    r = max(0.004, min(r, hx - 1e-4, hy - 1e-4))
    pts = []
    for (cx, cy, a0) in [(hx - r, hy - r, 0), (-hx + r, hy - r, 90), (-hx + r, -hy + r, 180), (hx - r, -hy + r, 270)]:
        for k in range(seg + 1):
            a = math.radians(a0 + 90 * k / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def rbox(mat, c, f, hx, hy, z0, z1, r=0.04, b=0.02, seg=3, tilt=0.0, bb=0.0, cap_mat=None):
    """Pavé aux arêtes arrondies : centre c (plan), axe f (vecteur unitaire du plan, demi-longueur hx),
    demi-largeur hy, arêtes verticales de rayon r, chanfrein arrondi b en haut (bb en bas),
    tilt : décalage le long de f par mètre de hauteur (dossier incliné)."""
    fx, fy = f
    sx, sy = -fy, fx
    if bb > 0:     # arrondi du bas : de (retrait bb, z0) à (0, z0 + bb)
        prof = [(bb * (1 - math.sin(t)), z0 + bb * (1 - math.cos(t))) for t in np.linspace(0, math.pi / 2, seg + 1)]
    else:
        prof = [(0.0, z0)]
    prof.append((0.0, z1 - b))
    for k in range(1, seg + 1):
        t = math.pi / 2 * k / seg
        prof.append((b * (1 - math.cos(t)), z1 - b + b * math.sin(t)))
    rings = []
    for (ins, z) in prof:
        ring = []
        for (u, v) in rr_pts(hx - ins, hy - ins, r - ins, seg):
            u += tilt * (z - z0)
            ring.append((c[0] + u * fx + v * sx, c[1] + u * fy + v * sy, z))
        rings.append(ring)
    loft(mat, rings, axis=(0, 0, 1), cap_mat=cap_mat)


def _perp(w):
    w = Vector(w).normalized()
    a = Vector((1, 0, 0)) if abs(w.x) < 0.9 else Vector((0, 1, 0))
    u = w.cross(a).normalized()
    return w, u, w.cross(u)


def tube(mat, p0, p1, r, n=10, caps=True, r1=None, cap_mat=None):
    """Cylindre (ou cône si r1) de p0 à p1, points du plan (x, y, z)."""
    p0, p1 = Vector(p0), Vector(p1)
    if (p1 - p0).length < 1e-5:
        return
    w, u, v = _perp(p1 - p0)
    rings = []
    for (p, rr) in [(p0, r), (p1, r if r1 is None else r1)]:
        rings.append([tuple(p + rr * (math.cos(2 * math.pi * i / n) * u + math.sin(2 * math.pi * i / n) * v)) for i in range(n)])
    loft(mat, rings, caps=(caps, caps), axis=tuple(p1 - p0), cap_mat=cap_mat)


def sphere(mat, c, r, nu=12, nv=7, sz=1.0):
    rings = []
    for k in range(1, nv):
        t = -math.pi / 2 + math.pi * k / nv
        rings.append([(c[0] + r * math.cos(t) * math.cos(2 * math.pi * i / nu), c[1] + r * math.cos(t) * math.sin(2 * math.pi * i / nu),
                       c[2] + r * sz * math.sin(t)) for i in range(nu)])
    loft(mat, rings, axis=(0, 0, 1))


def prism(mat, poly, o, U, V, W, cap_mat=None):
    """Contour 2D (u, v) extrudé : point = o + u·U + v·V, épaisseur W (vecteurs du plan, en 3D)."""
    o, U, V, W = Vector(o), Vector(U), Vector(V), Vector(W)
    a = [tuple(o + float(u) * U + float(v) * V) for (u, v) in poly]
    b = [tuple(Vector(q) + W) for q in a]
    loft(mat, [a, b], axis=tuple(W), cap_mat=cap_mat)


def rot_pts(pts, pivot, axis, ang):
    m = Matrix.Rotation(ang, 3, Vector(axis).normalized())
    pv = Vector(pivot)
    return [tuple(m @ (Vector(q) - pv) + pv) for q in pts]


def disque(mat, c, r, ep=0.006, incl=0.0, dir_incl=(1, 0), cloche=0.04):
    """Cymbale : disque légèrement conique, incliné de incl rad vers dir_incl."""
    n = 16
    ring = lambda rr, z: [(c[0] + rr * math.cos(2 * math.pi * i / n), c[1] + rr * math.sin(2 * math.pi * i / n), c[2] + z) for i in range(n)]
    rings = [ring(r, 0), ring(r, ep), ring(cloche, ep + 0.025)]
    if incl:
        ax = (-dir_incl[1], dir_incl[0], 0)
        rings = [rot_pts(rg, c, ax, incl) for rg in rings]
    loft(mat, rings, axis=None)


def trepied(mat, x, y, z, h, r=0.25, rt=0.012):
    """Pied (micro, cymbale) : trois jambes et un mât."""
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.4
        tube(mat, (x, y, z + 0.28), (x + r * math.cos(a), y + r * math.sin(a), z + 0.005), rt, n=5, caps=False)
    tube(mat, (x, y, z + 0.2), (x, y, z + h), rt * 1.4, n=6)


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
        # habillage : fauteuils, instruments, objets
        accoudoir=material('accoudoir', (0.09, 0.05, 0.04), rough=0.45),
        futs=material('futs_batterie', (0.45, 0.03, 0.04), rough=0.25, metal=0.4),
        peau=material('peau_batterie', (0.86, 0.84, 0.78), rough=0.6),
        cymbale=material('cymbale', (0.72, 0.52, 0.22), rough=0.3, metal=0.95),
        chrome=material('chrome', (0.8, 0.8, 0.82), rough=0.15, metal=1.0),
        tolex=material('tolex', (0.025, 0.025, 0.028), rough=0.55),
        toile_hp=material('toile_hp', (0.12, 0.1, 0.08), rough=0.95),
        guitare_rouge=material('guitare_rouge', (0.5, 0.06, 0.03), rough=0.2, metal=0.1),
        guitare_noire=material('guitare_noire', (0.02, 0.02, 0.025), rough=0.15),
        guitare_bois=material('guitare_bois', (0.55, 0.3, 0.1), rough=0.3),
        manche=material('manche', (0.75, 0.55, 0.3), rough=0.45),
        cable=material('cable', (0.015, 0.015, 0.015), rough=0.6),
        papier=material('papier', (0.9, 0.9, 0.86), rough=0.9),
        eau=material('bouteille_eau', (0.55, 0.75, 0.9), rough=0.1),
        gobelet=material('gobelet', (0.82, 0.82, 0.8), rough=0.4),
        verre=material('verre_brun', (0.18, 0.08, 0.02), rough=0.1, metal=0.3),
        tel=material('telephone', (0.02, 0.02, 0.03), rough=0.2, emit=(0.25, 0.4, 0.6), strength=0.25),
        tissu_noir=material('tissu_noir', (0.03, 0.03, 0.035), rough=1.0),
        tissu_jean=material('tissu_jean', (0.09, 0.14, 0.24), rough=1.0),
        tissu_kaki=material('tissu_kaki', (0.2, 0.2, 0.12), rough=1.0),
        tissu_rouge=material('tissu_rouge', (0.4, 0.05, 0.06), rough=1.0),
        tissu_gris=material('tissu_gris', (0.3, 0.3, 0.32), rough=1.0),
        cuir=material('cuir', (0.12, 0.06, 0.03), rough=0.6),
        pedales=material('pedales', (0.1, 0.45, 0.2), rough=0.35, metal=0.3),
        pedales2=material('pedales_orange', (0.85, 0.35, 0.05), rough=0.35, metal=0.3),
        led=material('led_rouge', (1.0, 0.1, 0.05), emit=(1.0, 0.1, 0.05), strength=3.0),
        fonte=material('fonte', (0.08, 0.05, 0.05), rough=0.5, metal=0.6),
        affiches=material('affiches', tex=tex_affiches(), rough=0.7),
        terre=material('terre', (0.12, 0.08, 0.05), rough=1.0),
        pot=material('pot', (0.15, 0.15, 0.16), rough=0.6),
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
    # (batterie, amplis, retours, micros, guitares : habiller_scene)
    # PA (empilements de part et d'autre du cadre, dans la salle)
    for (a, b) in [(o0 - 1.5, o0 + 0.1), (o1 - 0.1, o1 + 1.5)]:
        box(M['hp'], P['x1'], a, P['x1'] + 1.3, b, 0, 2.6)
        box(M['grille'], P['x1'] + 1.29, a + 0.1, P['x1'] + 1.32, b - 0.1, 0.1, 2.5)
    # pont lumière (truss) au-dessus de la scène
    for xx in (13.0, 17.5):
        truss(M['alu'], (xx, o0 - 0.5), (xx, o1 + 0.5), 5.5)
    for yy in (o0 - 0.35, o1 + 0.35):
        truss(M['alu'], (12.85, yy), (17.65, yy), 5.5)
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
        canape(M, 7.25, yy + 3.8, (-1.0, 0.0))                                           # (pas devant la porte)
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
    # (tabourets, tireuses, verres : habiller_bar)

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
    vehicule(M, 59.0, 8.9, 'vsav', lum)
    vehicule(M, 59.0, 16.4, 'smur', lum)
    vehicule(M, 62.2, 16.5, 'vsav', lum)
    vehicule(M, 62.2, 8.9, 'umh', lum)                 # ambulance du SMUR (UMH)
    vehicule(M, 59.0, 30.6, 'police', lum)
    # tente du PMA
    tx0, ty0, tx1, ty1 = 58.0, 25.2, 63.0, 29.8
    for (a, b, c, d, op) in [(tx0, ty0, tx1, ty0, ()), (tx0, ty1, tx1, ty1, ()), (tx1, ty0, tx1, ty1, ()),
                             (tx0, ty0, tx0, ty1, [(26.3, 28.7, 2.2)])]:          # entrée côté trottoir
        wall(M['blanc'], a, b, c, d, 2.4, 0.08, openings=op)
    box(M['blanc'], tx0, ty0, tx1, ty1, 2.32, 2.4, uv=2, bottom=True)
    box(M['facade_rouge'], tx0, ty0, tx1, ty1, 2.4, 2.5)
    lum.append({'type': 'pma', 'x': 60.5, 'y': 27.5, 'h': 3.0})

    habiller(M, lum)

    build_quads()
    # ombrage lisse sur les formes arrondies, arêtes vives sur le reste (angle > 35°)
    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH':
            for p in ob.data.polygons:
                p.use_smooth = True
            try:
                ob.data.set_sharp_from_angle(angle=math.radians(35))
            except AttributeError:
                for p in ob.data.polygons:
                    p.use_smooth = False
    importer_vehicules()
    return sols, lum


def rect(x0, y0, x1, y1):
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]


def seat(M, x, y, z, rot=0):
    """Fauteuil de balcon (assise rembourrée, dossier incliné, flancs en bois aux bords arrondis),
    orienté vers la scène (ouest, rot 0) ou vers la salle depuis les galeries (rot ±90)."""
    f = {0: (-1.0, 0.0), 90: (0.0, 1.0)}.get(rot, (0.0, -1.0))
    sx, sy = -f[1], f[0]
    at = lambda u, v: (x + u * f[0] + v * sx, y + u * f[1] + v * sy)
    rbox(M['siege'], at(0.02, 0), f, 0.2, 0.205, z + 0.34, z + 0.47, r=0.06, b=0.045, bb=0.02, seg=2)       # assise
    rbox(M['siege'], at(-0.25, 0), f, 0.05, 0.215, z + 0.3, z + 0.86, r=0.05, b=0.05, seg=2, tilt=-0.16)    # dossier
    for v in (-0.245, 0.245):                                                                              # flancs + accoudoirs
        rbox(M['accoudoir'], at(-0.04, v), f, 0.25, 0.017, z, z + 0.6, r=0.015, b=0.012, seg=1)
        rbox(M['accoudoir'], at(-0.02, v), f, 0.22, 0.03, z + 0.6, z + 0.65, r=0.03, b=0.02, seg=2)


def face(mat, pts, hint, uvs=None):
    """Face plane (points du plan), tournée du côté de hint."""
    B = [(p[0], -p[1], p[2]) for p in pts]
    uvs = uvs or [(q[0], q[1]) for q in B]
    n = _newell(B)
    if n[0] * hint[0] - n[1] * hint[1] + n[2] * hint[2] < 0:
        B, uvs = list(reversed(B)), list(reversed(uvs))
    quad(mat, B, uvs)


def truss(mat, a, b, z):
    """Pont triangulaire : deux membrures basses, une haute, diagonales en zigzag."""
    a, b = Vector((a[0], a[1], 0)), Vector((b[0], b[1], 0))
    d = (b - a).normalized()
    s = Vector((-d.y, d.x, 0)) * 0.16
    up = Vector((0, 0, 0.3))
    z0 = Vector((0, 0, z))
    ch = [a + s + z0, a - s + z0, a + up + z0]
    L = (b - a).length
    for c0 in ch:
        tube(mat, tuple(c0), tuple(c0 + (b - a)), 0.025, n=6, caps=False)
    n = max(1, int(L / 0.5))
    for i in range(n):
        p0, p1 = a + d * (L * i / n), a + d * (L * (i + 1) / n)
        for (u, v) in [(s, up), (-s, up), (s, -s)]:
            tube(mat, tuple(p0 + u + z0), tuple(p1 + v + z0), 0.011, n=4, caps=False)


def courbe(a, b, rnd, n=9, amp=0.35):
    """Câble posé au sol : ligne de a à b qui ondule un peu."""
    ax, ay = a
    bx, by = b
    L = math.hypot(bx - ax, by - ay) or 1
    px, py = -(by - ay) / L, (bx - ax) / L
    ph = rnd.uniform(0, 6)
    return [(ax + (bx - ax) * t + px * amp * math.sin(ph + t * 5) * math.sin(math.pi * t),
             ay + (by - ay) * t + py * amp * math.sin(ph + t * 5) * math.sin(math.pi * t)) for t in np.linspace(0, 1, n)]


def cable(mat, pts, z, r=0.009):
    for (a, b) in zip(pts, pts[1:]):
        tube(mat, (a[0], a[1], z), (b[0], b[1], z), r, n=4, caps=False)


def canape(M, cx, cy, f):
    """Canapé de loge (assise, dossier, accoudoirs arrondis), tourné vers f."""
    sx, sy = -f[1], f[0]
    at = lambda u, v: (cx + u * f[0] + v * sx, cy + u * f[1] + v * sy)
    rbox(M['siege'], at(0.05, 0), f, 0.38, 0.72, 0, 0.42, r=0.08, b=0.07, bb=0.02)
    rbox(M['siege'], at(-0.33, 0), f, 0.1, 0.78, 0.25, 0.86, r=0.08, b=0.08, tilt=-0.12)
    for v in (-0.74, 0.74):
        rbox(M['siege'], at(0.0, v), f, 0.43, 0.08, 0, 0.62, r=0.07, b=0.07)


def guitare(M, x, y, z, corps, lean=0.26, longueur=1.0):
    """Guitare posée sur son stand, face au public (est), manche penché vers l'arrière."""
    U = Vector((-math.sin(lean), 0, math.cos(lean)))
    V = Vector((0, 1, 0))
    W = U.cross(V) * 0.045                          # épaisseur, vers l'arrière
    o = Vector((x, y, z + 0.13))

    def larg(u):
        w = 0.0
        if abs(u - 0.13) < 0.14:
            w = max(w, 0.19 * math.sqrt(1 - ((u - 0.13) / 0.14) ** 2))
        if abs(u - 0.34) < 0.12:
            w = max(w, 0.15 * math.sqrt(1 - ((u - 0.34) / 0.12) ** 2))
        if 0.12 < u < 0.38:
            w = max(w, 0.12)
        return w
    us = [float(u) for u in np.linspace(0.003, 0.457, 24) if larg(u) > 0.012]
    poly = [(u, larg(u)) for u in us] + [(u, -larg(u)) for u in reversed(us)]
    prism(corps, poly, o, U, V, W)
    prism(M['blanc'], [(0.04, -0.16), (0.27, -0.16), (0.3, 0.02), (0.06, 0.05)], o - W * 0.08, U, V, W * 0.08)   # plaque
    for uu in (0.1, 0.18):                                                                                      # micros
        prism(M['noir'], [(uu, -0.04), (uu + 0.035, -0.04), (uu + 0.035, 0.04), (uu, 0.04)], o - W * 0.14, U, V, W * 0.14)
    L = 0.42 + 0.6 * longueur
    prism(M['manche'], [(0.42, -0.022), (L, -0.02), (L, 0.02), (0.42, 0.022)], o + W * 0.2, U, V, W * 0.5)
    prism(M['manche'], [(L, -0.03), (L + 0.17, -0.045), (L + 0.18, 0.02), (L, 0.03)], o + W * 0.3, U, V, W * 0.35)
    # stand : deux pieds avant, berceau, montant arrière jusqu'au manche
    for v in (-0.15, 0.15):
        tube(M['metal'], (x + 0.12, y + v, z), (x + 0.01, y + v * 0.8, z + 0.13), 0.01, n=5)
    tube(M['metal'], (x + 0.01, y - 0.13, z + 0.13), (x + 0.01, y + 0.13, z + 0.13), 0.012, n=5)
    top = o + U * (0.42 + 0.3 * longueur) + W * 1.6
    tube(M['metal'], (x - 0.28, y, z), tuple(top), 0.01, n=5)


def ampli(M, x, y, z, etages=2, f=(1.0, 0.0), large=0.38, haut=0.75):
    """Empilement guitare : baffles grillagés + tête (lumière rouge allumée)."""
    sx, sy = -f[1], f[0]
    at = lambda u, v: (x + u * f[0] + v * sx, y + u * f[1] + v * sy)
    for k in range(etages):
        z0 = z + k * haut
        rbox(M['tolex'], at(0, 0), f, 0.18, large, z0, z0 + haut, r=0.03, b=0.02, seg=2)
        rbox(M['toile_hp'], at(0.177, 0), f, 0.008, large - 0.04, z0 + 0.05, z0 + haut - 0.05, r=0.02, b=0.004, seg=1)
        rbox(M['dore'], at(0.186, large - 0.12), f, 0.003, 0.06, z0 + haut - 0.12, z0 + haut - 0.09, r=0.005, b=0.002, seg=1)
    zt = z + etages * haut
    rbox(M['tolex'], at(-0.02, 0), f, 0.15, large, zt, zt + 0.26, r=0.03, b=0.02, seg=2)
    rbox(M['dore'], at(0.13, 0), f, 0.004, large - 0.04, zt + 0.06, zt + 0.18, r=0.01, b=0.003, seg=1)
    for k in range(6):
        p = at(0.14, -large + 0.12 + k * 0.1)
        tube(M['noir'], (p[0], p[1], zt + 0.12), (p[0] + 0.03 * f[0], p[1] + 0.03 * f[1], zt + 0.12), 0.012, n=6)
    p = at(0.14, large - 0.08)
    sphere(M['led'], (p[0], p[1], zt + 0.12), 0.012, nu=6, nv=4)
    return zt + 0.26


def micro(M, x, y, z, dirx=1.0, girafe=True, haut=1.45):
    trepied(M['metal'], x, y, z, 1.0 if girafe else haut)
    if girafe:
        a = (x, y, z + 1.0)
        e = (x + 0.38 * dirx, y, z + haut)
        tube(M['metal'], a, e, 0.009, n=5)
    else:
        e = (x, y, z + haut)
    m1 = (e[0] + 0.1 * dirx, e[1], e[2] - 0.03)
    tube(M['noir'], e, m1, 0.017, r1=0.023, n=8)
    sphere(M['grille'], (m1[0] + 0.02 * dirx, m1[1], m1[2] - 0.005), 0.028, nu=8, nv=5)


def habiller_scene(M):
    P = SCENE
    h = P['h']
    R = h + 0.45                                      # dessus du praticable batterie
    o0, o1 = P['ouv']
    X1 = P['x1']
    rnd = random.Random(23)
    # --- batterie (face au public)
    tube(M['tolex'], (13.75, 18.5, R + 0.47), (13.75, 18.5, R + 0.55), 0.17, n=14)            # tabouret
    trepied(M['chrome'], 13.75, 18.5, R, 0.47, r=0.2)
    tube(M['futs'], (14.55, 18.5, R + 0.29), (14.95, 18.5, R + 0.29), 0.28, n=22, cap_mat=M['peau'])   # grosse caisse
    for v in (-0.2, 0.2):
        tube(M['chrome'], (14.9, 18.5 + v, R + 0.15), (15.05, 18.5 + v * 1.5, R + 0.005), 0.008, n=4)
    rbox(M['metal'], (14.42, 18.5), (1, 0), 0.12, 0.05, R, R + 0.05, r=0.01, b=0.01, seg=1)            # pédale
    tube(M['futs'], (14.2, 18.0, R + 0.58), (14.2, 18.0, R + 0.72), 0.18, n=18, cap_mat=M['peau'])     # caisse claire
    trepied(M['chrome'], 14.2, 18.0, R, 0.58, r=0.2)
    ax = Vector((-math.sin(0.35), 0, math.cos(0.35)))
    for yy in (18.27, 18.73):                                                                          # toms
        c = Vector((14.64, yy, R + 0.76))
        tube(M['futs'], tuple(c - ax * 0.08), tuple(c + ax * 0.08), 0.13, n=16, cap_mat=M['peau'])
        tube(M['chrome'], (14.75, 18.5, R + 0.57), tuple(c - ax * 0.08), 0.012, n=4)
    tube(M['futs'], (14.2, 19.1, R + 0.15), (14.2, 19.1, R + 0.56), 0.2, n=18, cap_mat=M['peau'])      # tom basse
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.5
        tube(M['chrome'], (14.2 + 0.21 * math.cos(a), 19.1 + 0.21 * math.sin(a), R + 0.4),
             (14.2 + 0.26 * math.cos(a), 19.1 + 0.26 * math.sin(a), R + 0.005), 0.008, n=4)
    trepied(M['chrome'], 14.2, 17.42, R, 0.95, r=0.2)                                                  # charleston
    disque(M['cymbale'], (14.2, 17.42, R + 0.9), 0.18)
    disque(M['cymbale'], (14.2, 17.42, R + 0.935), 0.18)
    for (cx, cy, hh, rr, inc, d) in [(14.95, 17.72, 1.25, 0.22, 0.28, (-1, 0.3)), (14.6, 19.6, 1.05, 0.27, 0.2, (-1, -0.4)),
                                     (14.98, 19.28, 1.32, 0.2, 0.32, (-1, -0.2))]:                    # crash, ride
        trepied(M['chrome'], cx, cy, R, hh, r=0.24)
        dn = math.hypot(*d)
        disque(M['cymbale'], (cx, cy, R + hh), rr, incl=inc, dir_incl=(d[0] / dn, d[1] / dn))
    for k in range(2):                                                                                 # baguettes
        tube(M['manche'], (14.1, 18.95 + k * 0.05, R + 0.575), (14.32, 19.3 + k * 0.03, R + 0.575), 0.007, n=5)
    # --- amplis guitare et basse, clavier
    za = ampli(M, 12.75, 13.0, h)
    rbox(M['blanc'], (12.75, 13.1), (0.98, 0.2), 0.14, 0.11, za, za + 0.02, r=0.04, b=0.01, seg=1)      # serviette
    ampli(M, 12.75, 24.0, h)
    ampli(M, 12.75, 15.0, h, etages=1, large=0.33, haut=1.15)                                          # basse
    ampli(M, 16.05, 25.05, h, etages=1, large=0.3, haut=0.5)                                           # combo clavier
    for xx in (16.33, 16.57):                                                                          # stand en X
        tube(M['metal'], (xx, 22.95, h), (xx, 24.05, h + 0.76), 0.014, n=5)
        tube(M['metal'], (xx, 24.05, h), (xx, 22.95, h + 0.76), 0.014, n=5)
    rbox(M['tolex'], (16.45, 23.5), (1, 0), 0.17, 0.62, h + 0.76, h + 0.88, r=0.02, b=0.015, seg=2)
    rbox(M['blanc'], (16.54, 23.5), (1, 0), 0.07, 0.57, h + 0.88, h + 0.893, r=0.004, b=0.003, seg=1)
    for k in range(40):
        if k % 7 in (2, 6):
            continue
        yk = 22.95 + k * 0.0275
        box(M['noir'], 16.49, yk, 16.54, yk + 0.013, h + 0.893, h + 0.91)
    # --- guitares sur leurs stands
    guitare(M, 13.75, 12.25, h, M['guitare_rouge'])
    guitare(M, 13.75, 24.75, h, M['guitare_noire'])
    guitare(M, 13.65, 15.95, h, M['guitare_bois'], lean=0.3, longueur=1.25)
    # --- micros (un pied renversé)
    micro(M, 18.0, 14.3, h)
    micro(M, 18.25, 18.5, h, girafe=False, haut=1.55)
    micro(M, 18.0, 22.7, h)
    micro(M, 15.3, 18.0, R, dirx=-1.0, haut=1.2)
    tube(M['metal'], (17.3, 20.2, h + 0.03), (18.25, 21.3, h + 0.03), 0.012, n=5)
    for k in range(3):
        a = k * 2.1
        tube(M['metal'], (17.3, 20.2, h + 0.03), (17.3 + 0.26 * math.cos(a), 20.2 + 0.26 * math.sin(a), h + 0.12), 0.01, n=4)
    tube(M['noir'], (18.25, 21.3, h + 0.03), (18.37, 21.42, h + 0.04), 0.02, n=8)
    # --- retours (wedges) au nez de scène, face aux musiciens
    for yy in np.linspace(o0 + 1.2, o1 - 1.2, 5):
        x0 = X1 - 1.1
        prism(M['hp'], [(0, 0), (0.6, 0), (0.6, 0.42), (0.45, 0.42), (0, 0.13)], (x0, yy - 0.35, h), (1, 0, 0), (0, 0, 1), (0, 0.7, 0))
        face(M['grille'], [(x0 + 0.03, yy - 0.3, h + 0.155), (x0 + 0.43, yy - 0.3, h + 0.425), (x0 + 0.43, yy + 0.3, h + 0.425),
                           (x0 + 0.03, yy + 0.3, h + 0.155)], (-0.55, 0, 0.83))
        ang = rnd.uniform(-0.3, 0.3)                                                                   # set-list scotchée
        cx, cy = x0 - 0.3, yy + rnd.uniform(-0.2, 0.2)
        ca, sa = math.cos(ang), math.sin(ang)
        pts = [(cx + u * ca - v * sa, cy + u * sa + v * ca, h + 0.004) for (u, v) in [(-0.11, -0.15), (0.11, -0.15), (0.11, 0.15), (-0.11, 0.15)]]
        face(M['papier'], pts, (0, 0, 1))
    # --- pédaliers
    for (px, py) in [(17.55, 14.3), (17.55, 22.7)]:
        rbox(M['tolex'], (px, py), (1, 0), 0.16, 0.32, h, h + 0.05, r=0.02, b=0.01, seg=1)
        for k, mat in enumerate([M['pedales'], M['pedales2'], M['guitare_rouge'], M['blanc']]):
            rbox(mat, (px, py - 0.22 + k * 0.145), (1, 0), 0.065, 0.05, h + 0.05, h + 0.1, r=0.012, b=0.008, seg=1)
    # --- bouteilles d'eau
    for (bx, by, bz) in [(18.35, 15.3, h), (18.4, 21.8, h), (14.0, 17.75, R), (12.85, 23.4, h + 1.76), (17.9, 18.9, h)]:
        tube(M['eau'], (bx, by, bz), (bx, by, bz + 0.2), 0.034, n=8)
        tube(M['blanc'], (bx, by, bz + 0.2), (bx, by, bz + 0.235), 0.016, n=6)
    tube(M['eau'], (16.8, 19.6, h + 0.035), (16.95, 19.75, h + 0.035), 0.034, n=8)
    # --- câbles
    for (a, b) in [((12.95, 13.0), (17.45, 14.3)), ((12.95, 24.0), (17.45, 22.7)), ((12.95, 15.0), (16.9, 16.0)),
                   ((16.2, 25.0), (16.45, 23.7)), ((18.0, 14.3), (12.2, 11.8)), ((18.0, 22.7), (12.2, 25.2)),
                   ((18.25, 18.5), (15.8, 21.0)), ((18.5, 16.2), (12.0, 11.9))]:
        cable(M['cable'], courbe(a, b, rnd), h + 0.012)
    # --- lyres au lointain, projecteurs sur les ponts
    for yy in (12.6, 15.6, 21.4, 24.4):
        rbox(M['tolex'], (11.98, yy), (1, 0), 0.18, 0.18, h, h + 0.14, r=0.03, b=0.02, seg=2)
        for v in (-0.17, 0.17):
            rbox(M['tolex'], (11.98, yy + v), (1, 0), 0.05, 0.02, h + 0.14, h + 0.46, r=0.015, b=0.01, seg=1)
        sphere(M['tolex'], (11.98, yy, h + 0.38), 0.15, nu=12, nv=7, sz=1.1)
        tube(M['vitre'], (12.06, yy, h + 0.44), (12.1, yy, h + 0.48), 0.08, n=12)
    for (tx, d) in [(13.0, 1.0), (17.5, -1.0)]:
        for yy in np.arange(o0 + 0.6, o1 - 0.4, 1.4):
            tube(M['metal'], (tx, yy, 5.5), (tx, yy, 5.38), 0.015, n=4)
            tube(M['tolex'], (tx, yy, 5.38), (tx + 0.12 * d, yy, 5.08), 0.1, n=12, cap_mat=M['vitre'])
    # --- flight-cases en coulisses de scène
    for (cx, cy, k) in [(12.0, 8.2, 2), (13.3, 8.2, 1), (15.8, 8.4, 1), (12.1, 28.8, 2), (14.9, 29.0, 1), (17.6, 28.9, 1)]:
        for j in range(k):
            z0 = h + j * 0.7
            rbox(M['tolex'], (cx, cy), (1, 0), 0.5, 0.32, z0, z0 + 0.68, r=0.02, b=0.015, seg=2)
            for zz in (z0 + 0.01, z0 + 0.64):
                rbox(M['alu'], (cx, cy), (1, 0), 0.505, 0.325, zz, zz + 0.03, r=0.022, b=0.006, seg=1)


def habiller_salle(M):
    """Fosse : ce que le public a laissé en fuyant (gobelets, vestes, sacs, chaussures, téléphones),
    colonnes en fonte sous les galeries."""
    rnd = random.Random(41)

    def place():
        while True:
            x, y = rnd.uniform(22.6, 35.2), rnd.uniform(7.6, 29.4)
            if x > 30.0 and y > 25.9:
                continue                                  # bar
            return x, y

    def dirr():
        a = rnd.uniform(0, 2 * math.pi)
        return (math.cos(a), math.sin(a))
    z = 0.02
    for k in range(30):                                   # gobelets renversés ou debout
        x, y = place()
        d = dirr()
        if rnd.random() < 0.25:
            tube(M['gobelet'], (x, y, z), (x, y, z + 0.11), 0.03, r1=0.04, n=10)
        else:
            tube(M['gobelet'], (x, y, z + 0.035), (x + 0.11 * d[0], y + 0.11 * d[1], z + 0.04), 0.03, r1=0.04, n=10)
    for k in range(10):                                   # gobelets écrasés
        x, y = place()
        rbox(M['gobelet'], (x, y), dirr(), 0.05, 0.035, z, z + 0.015, r=0.02, b=0.005, seg=1)
    tissus = [M['tissu_noir'], M['tissu_jean'], M['tissu_kaki'], M['tissu_gris'], M['cuir']]
    for k in range(8):                                    # vestes
        x, y = place()
        d = dirr()
        m = rnd.choice(tissus)
        rbox(m, (x, y), d, 0.3, 0.22, z, z + 0.05, r=0.09, b=0.03, seg=2)
        sx, sy = -d[1], d[0]
        for sg in (-1, 1):
            sh = (x + 0.2 * d[0] + sg * 0.2 * sx, y + 0.2 * d[1] + sg * 0.2 * sy)
            a = math.atan2(sy * sg, sx * sg) + rnd.uniform(-1.2, 0.6)
            e = (sh[0] + 0.38 * math.cos(a), sh[1] + 0.38 * math.sin(a))
            tube(m, (sh[0], sh[1], z + 0.035), (e[0], e[1], z + 0.035), 0.045, n=7)
    for k in range(3):                                    # écharpes
        x, y = place()
        rbox(rnd.choice([M['tissu_rouge'], M['tissu_gris']]), (x, y), dirr(), 0.45, 0.08, z, z + 0.025, r=0.04, b=0.01, seg=2)
    for k in range(6):                                    # sacs
        x, y = place()
        d = dirr()
        m = rnd.choice([M['cuir'], M['tissu_noir'], M['tissu_kaki']])
        rbox(m, (x, y), d, 0.17, 0.12, z, z + 0.1, r=0.05, b=0.035, seg=2)
        pts = [(x + 0.17 * d[0] + rnd.uniform(-0.1, 0.1), y + 0.17 * d[1] + rnd.uniform(-0.1, 0.1))]
        for j in range(4):
            q = pts[-1]
            pts.append((q[0] + rnd.uniform(-0.18, 0.18), q[1] + rnd.uniform(-0.18, 0.18)))
        cable(m, pts, z + 0.008, r=0.008)
    for k in range(8):                                    # chaussures perdues
        x, y = place()
        rbox(rnd.choice([M['tissu_noir'], M['blanc'], M['cuir']]), (x, y), dirr(), 0.14, 0.05, z, z + 0.09, r=0.045, b=0.04, bb=0.008, seg=2)
    for k in range(7):                                    # téléphones
        x, y = place()
        rbox(M['tel'], (x, y), dirr(), 0.075, 0.037, z, z + 0.01, r=0.01, b=0.003, seg=1)
    for k in range(6):                                    # bouteilles de bière
        x, y = place()
        d = dirr()
        tube(M['verre'], (x, y, z + 0.032), (x + 0.16 * d[0], y + 0.16 * d[1], z + 0.032), 0.032, n=8)
        tube(M['verre'], (x + 0.16 * d[0], y + 0.16 * d[1], z + 0.032), (x + 0.24 * d[0], y + 0.24 * d[1], z + 0.032), 0.013, n=6)
    # colonnes en fonte sous les galeries et le balcon du fond
    G = GALERIES
    cols = [(x, y, BALCON - 0.35) for x in (26.5, 30.0, 33.5, 37.0) for y in (SALLE['y0'] + GAL_D - 0.18, SALLE['y1'] - GAL_D + 0.18)]
    cols += [(FOND['x0'] + 0.18, y, BALCON) for y in (10.0, 15.6, 21.4, 27.0)]
    for (x, y, top) in cols:
        rbox(M['fonte'], (x, y), (1, 0), 0.16, 0.16, 0, 0.28, r=0.04, b=0.03, seg=2)
        tube(M['fonte'], (x, y, 0.28), (x, y, top - 0.25), 0.085, n=12)
        tube(M['dore'], (x, y, top - 0.25), (x, y, top), 0.09, r1=0.19, n=12)


def habiller_bar(M):
    B = BAR
    S = SALLE
    rnd = random.Random(31)
    for xx in (32.0, 34.6, 37.2):                         # tireuses
        tube(M['chrome'], (xx, 26.95, 1.12), (xx, 26.95, 1.45), 0.035, n=10)
        tube(M['chrome'], (xx - 0.22, 26.95, 1.45), (xx + 0.22, 26.95, 1.45), 0.03, n=8)
        for o in (-0.15, 0.0, 0.15):
            tube(M['noir'], (xx + o, 26.93, 1.45), (xx + o, 26.9, 1.62), 0.013, n=6)
        rbox(M['zinc'], (xx, 26.82), (1, 0), 0.25, 0.08, 1.12, 1.14, r=0.02, b=0.005, seg=1)
    for k in range(16):                                   # verres sur le comptoir
        xx, yy = rnd.uniform(B['x0'] + 0.2, B['x1'] - 0.2), rnd.uniform(26.7, 27.2)
        if rnd.random() < 0.7:
            tube(M['gobelet'], (xx, yy, 1.12), (xx, yy, 1.24), 0.035, r1=0.042, n=10)
        else:
            a = rnd.uniform(0, 6.28)
            tube(M['gobelet'], (xx, yy, 1.16), (xx + 0.12 * math.cos(a), yy + 0.12 * math.sin(a), 1.16), 0.035, r1=0.042, n=10)
    rbox(M['tolex'], (38.5, 26.95), (1, 0), 0.2, 0.15, 1.12, 1.3, r=0.02, b=0.015, seg=2)            # caisse
    yb = S['y1'] - 0.7
    for zz in (1.2, 1.6, 2.0):                            # bouteilles sur l'arrière-bar
        for k, xx in enumerate(np.arange(B['x0'] + 0.3, B['x1'] - 0.3, 0.13)):
            m = [M['verre'], M['eau'], M['vert'], M['verre']][k % 4]
            hh = 0.2 + 0.08 * ((k * 7) % 3) / 2
            tube(m, (xx, yb, zz), (xx, yb, zz + hh), 0.033, n=8)
            tube(m, (xx, yb, zz + hh), (xx, yb, zz + hh + 0.07), 0.012, n=6)
    for k in range(7):                                    # tabourets (deux renversés)
        xx, yy = B['x0'] + 0.6 + k * 1.15, B['y'] - 0.55
        if k in (2, 5):
            a = rnd.uniform(0, 6.28)
            d = (math.cos(a), math.sin(a))
            p0, p1 = (xx, yy, 0.2), (xx + 0.72 * d[0], yy + 0.72 * d[1], 0.2)
            tube(M['chrome'], p0, p1, 0.025, n=6)
            tube(M['chrome'], (xx - 0.01 * d[0], yy - 0.01 * d[1], 0.2), (xx + 0.01 * d[0], yy + 0.01 * d[1], 0.2), 0.2, n=14)
            tube(M['tolex'], p1, (p1[0] + 0.06 * d[0], p1[1] + 0.06 * d[1], 0.2), 0.18, n=14)
        else:
            tube(M['chrome'], (xx, yy, 0.02), (xx, yy, 0.04), 0.2, n=14)
            tube(M['chrome'], (xx, yy, 0.04), (xx, yy, 0.72), 0.025, n=6)
            tube(M['tolex'], (xx, yy, 0.72), (xx, yy, 0.79), 0.18, n=14)


def habiller_hall(M):
    H = FOYER
    # affiches de concert sur les murs du hall
    cells = [(0.0, 0.5), (0.5, 0.5), (0.0, 0.0), (0.5, 0.0)]
    k = 0
    for (yf, sgn) in [(H['y0'] - 0.1 + 0.11, 1), (H['y1'] + 0.1 - 0.11, -1)]:
        for cx in (46.8, 48.2, 49.6):
            u0, v0 = cells[k % 4]
            k += 1
            xl, xr = (cx - 0.32, cx + 0.32) if sgn > 0 else (cx + 0.32, cx - 0.32)
            face(M['affiches'], [(xl, yf, 1.35), (xr, yf, 1.35), (xr, yf, 2.25), (xl, yf, 2.25)], (0, sgn, 0),
                 uvs=[(u0, v0), (u0 + 0.5, v0), (u0 + 0.5, v0 + 0.5), (u0, v0 + 0.5)])
    # stand de produits dérivés : piles de t-shirts
    for j, m in enumerate([M['tissu_noir'], M['tissu_rouge'], M['tissu_gris'], M['blanc']]):
        rbox(m, (48.85 + j * 0.45, 22.9), (1, 0), 0.17, 0.14, 1.05, 1.05 + 0.04 * (3 + j % 2), r=0.03, b=0.012, seg=2)
    # plantes et banquette
    for (px, py) in [(45.0, 15.5), (45.0, 21.6), (51.1, 25.9)]:
        tube(M['pot'], (px, py, 0), (px, py, 0.45), 0.2, r1=0.25, n=14)
        tube(M['terre'], (px, py, 0.43), (px, py, 0.44), 0.24, n=14)
        tube(M['tronc'], (px, py, 0.44), (px, py, 0.9), 0.025, n=6)
        blob(M['vert'], px, py, 1.2, 0.42, seed=int(px * 10 + py))
    canape(M, 47.6, 25.95, (0.0, -1.0))


def habiller(M, lum):
    habiller_scene(M)
    habiller_salle(M)
    habiller_bar(M)
    habiller_hall(M)


VEHICULES = []


def vehicule(M, x, y, kind, lum):
    """Véhicule garé le long du boulevard, avant vers le sud ; y = son pare-chocs arrière (côté nord).
    Les modèles viennent de outils/blender/vehicules.py (modeles/vehicules/<kind>.glb) ;
    ils sont importés après le lissage des formes du décor (importer_vehicules)."""
    fourgon = kind in ('vsav', 'umh')
    L = 6.8 if fourgon else 4.6
    VEHICULES.append((kind, x, y + L / 2))
    lum.append({'type': 'gyro', 'x': x, 'y': y + (L - 1.8 if fourgon else L / 2 + 0.1), 'h': 3.0 if fourgon else 1.75})


def importer_vehicules():
    modeles = {}
    for (kind, x, cy) in VEHICULES:
        if kind not in modeles:
            avant = set(bpy.data.objects)
            bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'modeles', 'vehicules', kind + '.glb'))
            modeles[kind] = [ob for ob in set(bpy.data.objects) - avant if ob.parent is None]
            obs = modeles[kind]
        else:                                     # même maillage partagé : exporté une seule fois
            obs = []
            for o in modeles[kind]:
                c = o.copy()
                bpy.context.scene.collection.objects.link(c)
                obs.append(c)
        for ob in obs:
            ob.location = (x, -cy, 0.0)
            ob.name = 'vehicule_' + kind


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
NAV_TRAVERSABLE = {'siege_velours', 'accoudoir'}      # on se faufile entre les rangées de fauteuils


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
