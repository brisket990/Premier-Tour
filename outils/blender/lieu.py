"""
Boîte à outils commune aux décors (bataclan.py, metro.py, nice.py)
==================================================================
Textures, matériaux, formes, véhicules, grille de marche, export glTF,
plan vu de dessus et fichiers du scénario. Chaque lieu appelle d'abord
configurer(id, largeur, hauteur), puis construit ses formes.

Repère du plan (mètres) : x vers l'est, y vers le sud, z vers le haut
(Blender : (x, -y, z)).
"""

import bpy  # noqa: F401  (doit précéder les autres modules Blender)
import bmesh
from mathutils import Vector, Matrix
import json
import math
import os
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
TMP = os.path.join(ROOT, 'outils', 'blender', 'tmp')
FONTE = '/usr/share/fonts/opentype/inter/Inter-Bold.otf'
PXM = 40                        # pixels du plan par mètre
W_M = H_M = 0.0                 # emprise du plan (configurer)
LIEU = SC = OUT_GLB = ''

#  Les quads sont accumulés par matériau puis réunis en un objet chacun
#  (peu d'appels de dessin dans le navigateur).
QUADS = {}
VEHICULES = []

#  Navigation : grille de marche à plusieurs niveaux ; chaque case de 25 cm
#  porte la hauteur de chacun de ses sols praticables. Un sol est praticable
#  s'il est fait d'un matériau de sol, sans obstacle au-dessus (1,9 m) ni à
#  moins de NAV_R à l'horizontale. Deux cases voisines se rejoignent si la
#  marche entre elles fait au plus NAV_PAS. Le jeu en tire ses chemins (js/nav.js).
NAV_CASE = 0.25
NAV_R = 0.28
NAV_PAS = 0.46
SOLS_MAT = set()                # noms des matériaux où l'on marche
NAV_TRAVERSABLE = set()         # obstacles entre lesquels on se faufile (sièges)


def configurer(id_, w, h, sols, traversable=()):
    global W_M, H_M, LIEU, SC, OUT_GLB
    LIEU, W_M, H_M = id_, w, h
    SC = os.path.join(ROOT, 'scenarios', id_)
    OUT_GLB = os.path.join(ROOT, 'modeles', 'lieux', id_ + '.glb')
    SOLS_MAT.update(sols)
    NAV_TRAVERSABLE.update(traversable)
    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    os.makedirs(TMP, exist_ok=True)


def save(img, name):
    p = os.path.join(TMP, name)
    img.save(p, quality=88)
    return p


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


def tex_lettres(text, w, h, color, bg=(0, 0, 0), font_size=None, name='l.png'):
    img = Image.new('RGB', (w, h), bg)
    d = ImageDraw.Draw(img)
    f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', font_size or int(h * 0.7))
    tw = d.textlength(text, font=f)
    d.text(((w - tw) / 2, h * 0.12), text, fill=color, font=f)
    return save(img, name)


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


def rect(x0, y0, x1, y1):
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]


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


def vehicule(M, x, y, kind, lum, rot=0):
    """Véhicule garé, avant vers le sud ; y = son pare-chocs arrière (côté nord).
    rot (degrés) : le tourne autour de son centre (90 = avant vers l'est, -90 = vers l'ouest).
    Les modèles viennent de outils/blender/vehicules.py (modeles/vehicules/<kind>.glb) ;
    ils sont importés après le lissage des formes du décor (importer_vehicules)."""
    fourgon = kind in ('vsav', 'umh')
    L = 6.8 if fourgon else 4.6
    a = math.radians(rot)
    cy = y + L / 2
    d = (L / 2 - 1.8) if fourgon else 0.1          # gyrophare : en avant du centre
    VEHICULES.append((kind, x, cy, rot))
    lum.append({'type': 'gyro', 'x': x + d * math.sin(a), 'y': cy + d * math.cos(a), 'h': 3.0 if fourgon else 1.75})


def importer_vehicules(z=0.0):
    modeles = {}
    for (kind, x, cy, rot) in VEHICULES:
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
            ob.location = (x, -cy, z)
            ob.name = 'vehicule_' + kind
            ob.rotation_mode = 'XYZ'
            ob.rotation_euler = (*ob.rotation_euler[:2], math.radians(rot))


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
    out = {'_comment': f"Généré par outils/blender/{LIEU}.py : niveaux praticables par case (cm, -32768 = rien), du plus bas au plus haut.",
           'case': NAV_CASE, 'cols': cols, 'rows': rows, 'pxParMetre': PXM, 'pas': NAV_PAS, 'niveaux': L,
           'h': base64.b64encode(arr.tobytes()).decode(), 'dessus': base64.b64encode(dessus.tobytes()).decode()}
    json.dump(out, open(os.path.join(SC, 'nav.json'), 'w'))
    n = sum(len(z) for z in niv)
    print(f'Navigation : {cols}×{rows} cases, {L} niveaux, {n} cases praticables ({len(vu)} reliées)')
    return niv, cols, rows


def exporter():
    bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format='GLB', export_image_format='JPEG',
                              export_jpeg_quality=82, export_apply=True, export_lights=False, export_cameras=False)
    print('GLB :', OUT_GLB, round(os.path.getsize(OUT_GLB) / 1e6, 2), 'Mo')


# lampes du plan rendu : couleur, puissance (W) ; mêmes types que js/vue3d/scene3d.js
LAMPES = {
    'exit': ((0.2, 1, 0.4), 40), 'bar': ((1, 0.6, 0.25), 120), 'hall': ((1, 0.95, 0.85), 300), 'scene': ((1, 0.3, 0.6), 500),
    'chaud': ((1, 0.75, 0.5), 60), 'applique': ((1, 0.7, 0.45), 80), 'rue': ((1, 0.8, 0.5), 600), 'gyro': ((0.2, 0.4, 1), 300),
    'enseigne': ((1, 0.1, 0.05), 400), 'pma': ((1, 1, 1), 400), 'regie': ((0.3, 0.5, 1), 40),
    'secours': ((1, 0.12, 0.08), 160), 'neon': ((0.85, 0.95, 1), 260), 'feu': ((1, 0.45, 0.12), 160), 'guirlande': ((1, 0.75, 0.4), 90),
    'globe': ((1, 0.84, 0.6), 420),
}


def rendre_plan(lum, legendes, lune=1.4, ciel=0.6, apercu=False, echantillons=48):
    """Vue de dessus orthographique (Cycles) → plan.jpg, puis légendes [(x, y, texte, taille, couleur, rotation)]."""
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
    if apercu:                                      # essai rapide : quart de définition, peu d'échantillons
        sc.render.resolution_percentage = 25
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 8 if apercu else echantillons
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.world = bpy.data.worlds.new('nuit')
    sc.world.use_nodes = True
    sc.world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.02, 0.025, 0.04, 1)
    sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value = ciel
    sun = bpy.data.lights.new('lune', 'SUN')
    sun.energy = lune
    sun.angle = math.radians(8)
    so = bpy.data.objects.new('lune', sun)
    so.rotation_euler = (math.radians(18), math.radians(-12), 0)
    bpy.context.collection.objects.link(so)
    for l in lum:
        if l['type'] in LAMPES:
            col, pw = LAMPES[l['type']]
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
    if not apercu:
        legender(raw, os.path.join(SC, 'plan.jpg'), legendes)


def legender(src, dst, legendes):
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

    for l in legendes:
        label(*l)
    im.save(dst, quality=90)
    print('Plan :', dst, im.size)


def norm(x0, y0, x1, y1):
    return [round(x0 / W_M, 4), round(y0 / H_M, 4), round((x1 - x0) / W_M, 4), round((y1 - y0) / H_M, 4)]


def ecrire_lumieres(sols, lum, ambiance=None, cuisson=None):
    """Sols surélevés et lumières (mètres → pixels du plan) → lumieres.json"""
    px = lambda v: round(v * PXM, 1)
    out = {
        '_comment': f"Généré par outils/blender/{LIEU}.py. Coordonnées en pixels du plan ; h en mètres.",
        'modele': LIEU + '.glb', 'pxParMetre': PXM, 'w': int(W_M * PXM), 'h': int(H_M * PXM),
        'lumieres': [{**{k: v for k, v in l.items() if k not in ('x', 'y', 'cible')}, 'x': px(l['x']), 'y': px(l['y']),
                      **({'cible': [px(l['cible'][0]), px(l['cible'][1])]} if 'cible' in l else {})} for l in lum],
        'sols': [],
    }
    if ambiance:                    # lumière générale de la vue 3D : multiplicateurs {ciel, lune}
        out['ambiance'] = ambiance
    if cuisson:                     # lumiere.webp et sondes.png (lumiere.py)
        out['cuisson'] = cuisson
    for s in sols:
        e = {'nom': s['nom'], 'poly': [[px(a), px(b)] for a, b in s['poly']]}
        if 'rampe' in s:
            r = s['rampe']
            e['rampe'] = {'axe': r['axe'], 'de': [px(r['de'][0]), r['de'][1]], 'a': [px(r['a'][0]), r['a'][1]]}
        else:
            e['h'] = s['h']
        out['sols'].append(e)
    json.dump(out, open(os.path.join(SC, 'lumieres.json'), 'w'), ensure_ascii=False, indent=1)


def rel(x, y):
    """Point du plan (mètres) → coordonnées relatives 0..1"""
    return [round(x / W_M, 4), round(y / H_M, 4)]


def ecrire_scenario(zones, labels, depart, pma, pma_libre=4, plus=None):
    """Zones, départ de l'équipe, PMA et décor 3D dans scenario.json (le reste du fichier est gardé)."""
    p = os.path.join(SC, 'scenario.json')
    sc = json.load(open(p))
    for z in sc['zones']:
        if z['id'] in zones:
            z['rects'] = zones[z['id']]
        if z['id'] in labels:
            z['label'] = labels[z['id']]
    sc['scale'] = {'planWidthMeters': W_M, '_comment': 'largeur réelle représentée par le plan, pour convertir distances et temps'}
    sc['team']['start'] = rel(*depart)
    sc['evacuation']['pma'] = rel(*pma)
    sc['evacuation']['pmaClearMeters'] = pma_libre
    sc['vue3d'] = {'modele': LIEU + '.glb', 'dossier': 'modeles/lieux/', 'lumieres': 'lumieres.json'}
    sc['nav'] = 'nav.json'
    if plus:
        plus(sc)
    json.dump(sc, open(p, 'w'), ensure_ascii=False, indent=1)
    print('Scénario mis à jour :', p)


# ---------------------------------------------------------------- éléments communs
def lisser():
    """Ombrage lisse sur les formes arrondies, arêtes vives sur le reste (angle > 35°)."""
    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH':
            for p in ob.data.polygons:
                p.use_smooth = True
            ob.data.set_sharp_from_angle(angle=math.radians(35))


def materiaux_communs():
    """Objets perdus et matériel de secours, communs aux lieux."""
    return dict(
        blanc=material('blanc', (0.85, 0.85, 0.82), rough=0.5),
        noir=material('noir_mat', (0.03, 0.03, 0.035), rough=0.9),
        metal=material('metal_noir', (0.05, 0.05, 0.06), rough=0.4, metal=0.7),
        alu=material('alu', (0.55, 0.56, 0.6), rough=0.35, metal=0.9),
        chrome=material('chrome', (0.8, 0.8, 0.82), rough=0.15, metal=1.0),
        gobelet=material('gobelet', (0.82, 0.82, 0.8), rough=0.4),
        papier=material('papier', (0.9, 0.9, 0.86), rough=0.9),
        tel=material('telephone', (0.02, 0.02, 0.03), rough=0.2, emit=(0.25, 0.4, 0.6), strength=0.25),
        tissu_noir=material('tissu_noir', (0.03, 0.03, 0.035), rough=1.0),
        tissu_jean=material('tissu_jean', (0.09, 0.14, 0.24), rough=1.0),
        tissu_kaki=material('tissu_kaki', (0.2, 0.2, 0.12), rough=1.0),
        tissu_rouge=material('tissu_rouge', (0.4, 0.05, 0.06), rough=1.0),
        tissu_gris=material('tissu_gris', (0.3, 0.3, 0.32), rough=1.0),
        tissu_beige=material('tissu_beige', (0.55, 0.47, 0.35), rough=1.0),
        cuir=material('cuir', (0.12, 0.06, 0.03), rough=0.6),
        bache=material('bache_pma', (0.75, 0.42, 0.06), rough=0.7),
        bache_verte=material('bache_verte', (0.05, 0.3, 0.16), rough=0.7),
        toile_picot=material('toile_picot', (0.75, 0.33, 0.05), rough=0.9),
        caisse_rouge=material('caisse_rouge', (0.6, 0.05, 0.04), rough=0.5),
        caisse_bleue=material('caisse_bleue', (0.05, 0.13, 0.4), rough=0.5),
        lampe=material('lampe_blanche', (1, 1, 1), emit=(1.0, 0.97, 0.9), strength=6.0),
        gris=material('gris_plastique', (0.3, 0.31, 0.33), rough=0.6),
    )


def direction(rnd):
    a = rnd.uniform(0, 2 * math.pi)
    return (math.cos(a), math.sin(a))


def objets_perdus(M, rnd, place, vestes=6, sacs=8, chaussures=8, telephones=6, papiers=8, gobelets=0, echarpes=2):
    """Ce que les gens ont laissé en fuyant ; place() → (x, y, z) d'un point au sol."""
    tissus = [M['tissu_noir'], M['tissu_jean'], M['tissu_kaki'], M['tissu_gris'], M['cuir'], M['tissu_beige']]
    for _ in range(vestes):
        x, y, z = place()
        d, m = direction(rnd), rnd.choice(tissus)
        rbox(m, (x, y), d, 0.3, 0.22, z, z + 0.05, r=0.09, b=0.03, seg=2)
        sx, sy = -d[1], d[0]
        for sg in (-1, 1):
            sh = (x + 0.2 * d[0] + sg * 0.2 * sx, y + 0.2 * d[1] + sg * 0.2 * sy)
            a = math.atan2(sy * sg, sx * sg) + rnd.uniform(-1.2, 0.6)
            tube(m, (sh[0], sh[1], z + 0.035), (sh[0] + 0.38 * math.cos(a), sh[1] + 0.38 * math.sin(a), z + 0.035), 0.045, n=6)
    for _ in range(echarpes):
        x, y, z = place()
        rbox(rnd.choice([M['tissu_rouge'], M['tissu_gris']]), (x, y), direction(rnd), 0.45, 0.08, z, z + 0.025, r=0.04, b=0.01, seg=2)
    for _ in range(sacs):
        x, y, z = place()
        d, m = direction(rnd), rnd.choice([M['cuir'], M['tissu_noir'], M['tissu_kaki'], M['caisse_bleue'], M['tissu_rouge']])
        rbox(m, (x, y), d, 0.18, 0.13, z, z + 0.11, r=0.05, b=0.035, seg=2)
        pts = [(x + 0.17 * d[0], y + 0.17 * d[1])]
        for _j in range(4):
            q = pts[-1]
            pts.append((q[0] + rnd.uniform(-0.18, 0.18), q[1] + rnd.uniform(-0.18, 0.18)))
        cable(m, pts, z + 0.008, r=0.008)
    for _ in range(chaussures):
        x, y, z = place()
        rbox(rnd.choice([M['tissu_noir'], M['blanc'], M['cuir']]), (x, y), direction(rnd), 0.14, 0.05, z, z + 0.09, r=0.045, b=0.04, bb=0.008, seg=2)
    for _ in range(telephones):
        x, y, z = place()
        rbox(M['tel'], (x, y), direction(rnd), 0.075, 0.037, z, z + 0.01, r=0.01, b=0.003, seg=1)
    for _ in range(papiers):
        x, y, z = place()
        rbox(M['papier'], (x, y), direction(rnd), 0.15, 0.105, z, z + 0.006, r=0.005, b=0.002, seg=1)
    for _ in range(gobelets):
        x, y, z = place()
        d = direction(rnd)
        tube(M['gobelet'], (x, y, z + 0.035), (x + 0.11 * d[0], y + 0.11 * d[1], z + 0.04), 0.03, r1=0.04, n=8)


def lit_picot(M, x, y, z, f=(0.0, 1.0)):
    """Lit de camp du PMA (toile orange sur piètement en X)."""
    fx, fy = f
    sx, sy = -fy, fx
    P = lambda u, v, h: (x + u * fx + v * sx, y + u * fy + v * sy, z + h)
    rbox(M['toile_picot'], (x, y), f, 0.95, 0.31, z + 0.38, z + 0.41, r=0.03, b=0.008, seg=2)
    for v in (-0.33, 0.33):
        tube(M['alu'], P(-1.0, v, 0.4), P(1.0, v, 0.4), 0.016, n=6)
    for u in (-0.8, 0, 0.8):
        tube(M['alu'], P(u, -0.33, 0.4), P(u, 0.27, 0.0), 0.012, n=5)
        tube(M['alu'], P(u, 0.33, 0.4), P(u, -0.27, 0.0), 0.012, n=5)


def caisse(M, x, y, z, m='caisse_rouge', f=(1.0, 0.0), dims=(0.32, 0.2, 0.32)):
    rbox(M[m], (x, y), f, dims[0], dims[1], z, z + dims[2], r=0.03, b=0.02, seg=2)
    rbox(M['gris'], (x, y), f, dims[0] * 0.45, 0.02, z + dims[2], z + dims[2] + 0.035, r=0.01, b=0.01, seg=1)


def projecteur(M, x, y, z, h=2.3):
    """Lampe de chantier sur trépied (PMA)."""
    trepied(M['alu'], x, y, z, h, r=0.45, rt=0.015)
    for s in (-0.22, 0.22):
        rbox(M['noir'], (x + s, y), (1, 0), 0.18, 0.06, z + h, z + h + 0.26, r=0.03, b=0.02, seg=1)
        box(M['lampe'], x + s - 0.14, y + 0.055, x + s + 0.14, y + 0.075, z + h + 0.04, z + h + 0.22)


def poste_medical(M, x0, y0, x1, y1, z, lum):
    """PMA : bâche au sol, lits de camp, caisses et projecteurs, dans le rectangle donné (centre libre)."""
    box(M['bache'], x0, y0, x1, y1, z, z + 0.006, sides=False)
    box(M['bache_verte'], x0, y0, x1, y0 + 0.22, z, z + 0.012, sides=False)
    n = max(1, int((x1 - x0 - 0.8) / 1.5))
    for i in range(n):
        lit_picot(M, x0 + 0.9 + i * 1.5, y0 + 1.35, z)
    for i, m in enumerate(['caisse_rouge', 'caisse_bleue', 'caisse_rouge']):
        caisse(M, x1 - 0.5 - i * 0.75, y1 - 0.35, z, m)
    caisse(M, x1 - 0.55, y1 - 0.35, z + 0.36, 'caisse_bleue')
    projecteur(M, x0 + 0.3, y0 + 0.4, z)
    projecteur(M, x1 - 0.3, y0 + 0.4, z)
    lum.append({'type': 'pma', 'x': (x0 + x1) / 2, 'y': (y0 + y1) / 2, 'h': z + 3.0})


def poste_regroupement(M, x0, y0, x1, y1, z, lum):
    """PRV : bâche verte au sol, bancs, caisses et projecteur, à côté du PMA (centre libre)."""
    box(M['bache_verte'], x0, y0, x1, y1, z, z + 0.006, sides=False)
    n = max(1, int((x1 - x0 - 0.6) / 1.5))
    for i in range(n):
        x = (x0 + x1) / 2 + (i - (n - 1) / 2) * 1.5
        rbox(M['caisse_bleue'], (x, y0 + 0.5), (1, 0), 0.62, 0.2, z + 0.4, z + 0.45, r=0.04, b=0.015, seg=2)
        for dx in (-0.5, 0.5):
            tube(M['alu'], (x + dx, y0 + 0.5, z), (x + dx, y0 + 0.5, z + 0.4), 0.025, n=6)
    caisse(M, x0 + 0.5, y1 - 0.35, z, 'caisse_bleue')
    caisse(M, x0 + 1.25, y1 - 0.35, z, 'caisse_rouge')
    projecteur(M, x0 + 0.3, y0 + 0.4, z)
    lum.append({'type': 'pma', 'x': (x0 + x1) / 2, 'y': (y0 + y1) / 2, 'h': z + 3.0})


def tex_panneau(lignes, w, h, fond, col, name, tailles=None, fleche=None):
    img = Image.new('RGB', (w, h), fond)
    d = ImageDraw.Draw(img)
    for i, t in enumerate(lignes):
        s = (tailles or [int(h * 0.6 / len(lignes))] * len(lignes))[i]
        ft = ImageFont.truetype(FONTE, s)
        d.text((w / 2 - d.textlength(t, font=ft) / 2 + (h * 0.25 if fleche else 0), h * (i + 0.5) / len(lignes) - s * 0.62), t, font=ft, fill=col)
    if fleche:
        cx, cy, q = h * 0.55, h / 2, h * 0.28
        p = [(0, -q), (q, 0), (q * 0.35, 0), (q * 0.35, q), (-q * 0.35, q), (-q * 0.35, 0), (-q, 0)]
        ang = {'haut': 0, 'gauche': -math.pi / 2, 'droite': math.pi / 2}[fleche]
        d.polygon([(cx + a * math.cos(ang) - b * math.sin(ang), cy + a * math.sin(ang) + b * math.cos(ang)) for a, b in p], fill=col)
    d.rectangle([0, 0, w - 1, h - 1], outline=col, width=max(2, h // 40))
    return save(img, name)


def affiche_sud(mat, x0, x1, z0, z1, y, k=None, n=2):
    """Panneau vertical tourné vers le sud ; k : case d'un atlas n × n."""
    u0, v0, s = (0, 0, 1) if k is None else ((k % n) / n, 1 - (k // n + 1) / n, 1 / n)
    quad(mat, [(x0, -y, z0), (x1, -y, z0), (x1, -y, z1), (x0, -y, z1)],
         [(u0, v0), (u0 + s, v0), (u0 + s, v0 + s), (u0, v0 + s)])


def tole(mat, x0, x1, y, z0, z1, sens, ampl, rnd, nx=10, nz=4, ep=0.03):
    """Panneau de caisse soufflé : bombé vers l'extérieur (sens ±1), bord supérieur déchiqueté."""
    P = []
    for i in range(nx + 1):
        t = i / nx
        A = ampl * math.sin(math.pi * t) ** 0.7
        haut = z1 - rnd.uniform(0, 0.45) * math.sin(math.pi * t)
        col = []
        for j in range(nz + 1):
            s = j / nz
            col.append((x0 + (x1 - x0) * t + rnd.uniform(-0.05, 0.05) * s, y + sens * (A * s ** 1.6 + rnd.uniform(-0.05, 0.05) * s), z0 + (haut - z0) * s * (1 - 0.25 * A * s)))
        P.append(col)
    for i in range(nx):
        for j in range(nz):
            q = [P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1]]
            face(mat, q, (0, 1, 0))
            face(mat, [(a, b - ep, c) for a, b, c in q], (0, -1, 0))
