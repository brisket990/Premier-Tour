"""
Promenade du bord de mer en 3D (d'après la Promenade des Anglais, Nice)
========================================================================
Usage :  python3 outils/blender/nice.py [--sans-plan | --apercu]

Ce qui est repris du vrai lieu, du nord au sud : hôtels et cafés à terrasses,
palais Art déco blanc à arcades et bas-reliefs, chaussée nord à trois voies,
terre-plein planté de palmiers, chaussée sud à trois voies, piste cyclable,
large trottoir rouge brun avec pergolas blanches, chaises bleues et candélabres
à globes, mur de soutènement et plage de galets en contrebas. Le camion blanc
s'est arrêté à l'est. Adapté au jeu : tronçon d'une centaine de mètres,
largeurs resserrées ; le carrousel et le kiosque à musique du jardin voisin
sont ramenés sur la promenade, comme dans le scénario d'origine.

Sorties : modeles/lieux/nice.glb, scenarios/nice/{plan.jpg, lumieres.json,
nav.json, scenario.json}. Repère : plan en mètres, z = 0 à la chaussée.
"""
import bpy  # noqa: F401  (doit précéder les autres modules Blender)
import math
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from lieu import *  # noqa: F401,F403
from lumiere import cuire

W_M, H_M = 104.0, 54.0
configurer('nice', W_M, H_M,
           sols={'bitume', 'trottoir', 'sol_prom', 'piste_verte', 'galets', 'marche', 'gazon', 'dallage', 'bache_pma', 'bache_verte', 'blanc_route'})

# ---------------------------------------------------------------- disposition
XO, XE = -26.0, 130.0                        # décor prolongé hors du plan (pas de vide au bord)
TZ = 0.14                                    # trottoirs
FAC = 7.5                                    # pied des façades
TROT_N = (7.5, 14.5)
RTE_N = (14.5, 22.5)
MED = (22.5, 25.5)
RTE_S = (25.5, 33.5)
PISTE = (33.5, 36.0)
PROM = (36.0, 44.5)
PLAGE = (45.0, 51.0)
Z_PLAGE = (-2.1, -3.0)                       # au pied du mur, au bord de l'eau
RUE_O, RUE_E = (4.0, 14.0), (88.0, 98.0)     # rues perpendiculaires
PORCHE = (14.5, 27.5)
CARROUSEL, KIOSQUE = (66.5, 40.4), (78.0, 40.6)
CAMION = (87.0, 34.6)
ESCALIERS = [(23.0, 26.5), (52.0, 55.5)]     # (bas, haut) le long du mur ; palier à l'est
DEPART = (12.0, 11.4)                        # au coin de la rue : les valides passent devant l'équipe puis continuent vers le PRV
PMA = (21.0, 5.0)
PRV = (11.0, 4.4)                            # rue de l'ouest, contre le porche du PMA


# ---------------------------------------------------------------- textures
def tex_galets():
    S = 1024
    r = random.Random(18)
    img = Image.new('RGB', (S, S), (74, 72, 70))
    d = ImageDraw.Draw(img)
    for _ in range(8200):
        x, y, a, b = r.randint(-10, S), r.randint(-10, S), r.randint(10, 26), r.randint(8, 19)
        c = r.randint(118, 196)
        t = r.choice([(1, 1, 1), (1, 0.97, 0.92), (0.94, 0.97, 1)])
        for ox in (0, S if x < 28 else 0):
            for oy in (0, S if y < 28 else 0):
                d.ellipse([x + ox, y + oy, x + ox + a, y + oy + b], fill=tuple(int(c * k) for k in t), outline=(70, 68, 66))
    return save(img.filter(ImageFilter.GaussianBlur(0.9)), 'galets.jpg')


def tex_prom():
    S = 512
    img = Image.open(tex_noise((0.40, 0.21, 0.175), amp=0.07, name='prom0.jpg', seed=41))
    d = ImageDraw.Draw(img)
    r = random.Random(4)
    for _ in range(3000):
        x, y = r.randint(0, S), r.randint(0, S)
        c = r.choice([(126, 70, 58), (82, 42, 36), (148, 96, 82)])
        d.rectangle([x, y, x + 1, y + 1], fill=c)
    d.line([(0, 0), (S, 0)], fill=(70, 36, 30), width=2)
    d.line([(0, 0), (0, S)], fill=(70, 36, 30), width=2)
    return save(img, 'sol_prom.jpg')


def tex_mer():
    S = 1024
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) / S * 2 * math.pi
    r = np.random.default_rng(5)
    h = np.zeros((S, S), np.float32)
    for _ in range(26):
        kx, ky = r.integers(-9, 10), r.integers(3, 22)
        h += np.sin(kx * xx + ky * yy + r.uniform(0, 6)) / (ky + 3)
    h = (h - h.min()) / np.ptp(h)
    a = np.array([8, 34, 54], np.float32) + h[..., None] ** 3 * np.array([44, 86, 96], np.float32)
    return save(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)), 'mer.jpg')


def tex_facade(name, fond, volets, etages, travees, seed, toit=(120, 62, 44)):
    """Façade d'hôtel : fenêtres à volets, certaines éclairées ; rez-de-chaussée vitré."""
    W, H = 1024, 1024
    r = random.Random(seed)
    img = Image.new('RGB', (W, H), fond)
    d = ImageDraw.Draw(img)
    he = H / (etages + 0.15)
    lw = W / travees
    fonce = tuple(int(c * 0.8) for c in fond)
    clair = tuple(min(255, int(c * 1.12)) for c in fond)
    for e in range(etages):
        y1 = H - e * he
        y0 = y1 - he
        d.rectangle([0, y0, W, y0 + 8], fill=clair)
        d.rectangle([0, y0 + 8, W, y0 + 13], fill=fonce)
        for t in range(travees):
            cx = (t + 0.5) * lw
            if e == 0:
                d.rectangle([cx - lw * 0.4, y0 + he * 0.22, cx + lw * 0.4, y1], fill=(60, 44, 30))
                d.rectangle([cx - lw * 0.36, y0 + he * 0.27, cx + lw * 0.36, y1], fill=r.choice([(250, 206, 130), (236, 184, 106), (250, 220, 160)]))
                for k in (-0.12, 0.12):
                    d.rectangle([cx + lw * k - 3, y0 + he * 0.27, cx + lw * k + 3, y1], fill=(60, 44, 30))
            else:
                w = lw * 0.2
                d.rectangle([cx - w - 6, y0 + he * 0.2 - 6, cx + w + 6, y1 - he * 0.1], fill=clair)
                on = r.random() < 0.38
                d.rectangle([cx - w, y0 + he * 0.2, cx + w, y1 - he * 0.1], fill=(248, 206, 128) if on else (26, 32, 42))
                d.rectangle([cx - 3, y0 + he * 0.2, cx + 3, y1 - he * 0.1], fill=clair)
                for s in (-1, 1):
                    a, b = sorted((cx + s * (w + 6), cx + s * (w * 1.95)))
                    d.rectangle([a, y0 + he * 0.2, b, y1 - he * 0.1], fill=volets)
                    for k in range(8):
                        yk = y0 + he * 0.22 + k * he * 0.085
                        d.line([(a + 3, yk), (b - 3, yk)], fill=tuple(int(c * 0.72) for c in volets), width=3)
    return save(img, name)


def tex_palais():
    """Palais Art déco : grandes baies entre pilastres, bas-reliefs (figures et chevaux stylisés) sous la corniche."""
    W, H = 2048, 1024
    img = Image.new('RGB', (W, H), (222, 216, 202))
    d = ImageDraw.Draw(img)
    r = random.Random(7)
    n = 7
    lw = W / n
    for i in range(n):
        x0, x1 = i * lw + lw * 0.17, (i + 1) * lw - lw * 0.17
        for e, (a, b) in enumerate(((0.27, 0.40), (0.43, 0.56))):
            for k in range(3):
                xa = x0 + (x1 - x0) * k / 3 + 6
                xb = x0 + (x1 - x0) * (k + 1) / 3 - 6
                on = r.random() < 0.45
                d.rectangle([xa, H * a, xb, H * b], fill=(250, 214, 142) if on else (30, 36, 46))
                d.rectangle([(xa + xb) / 2 - 2, H * a, (xa + xb) / 2 + 2, H * b], fill=(200, 192, 176))
        # bas-relief
        d.rectangle([x0 - 10, H * 0.07, x1 + 10, H * 0.235], fill=(198, 190, 172))
        cx, base = (x0 + x1) / 2, H * 0.23
        col, omb = (234, 228, 214), (160, 152, 136)
        if i % 2:                                    # cheval marin : encolure, tête, crinière
            for k, c in ((5, omb), (0, col)):
                d.polygon([(cx - 60 + k, base), (cx - 40 + k, base - 70), (cx - 8 + k, base - 128), (cx + 40 + k, base - 116), (cx + 62 + k, base - 92),
                           (cx + 24 + k, base - 92), (cx + 30 + k, base - 44), (cx + 74 + k, base)], fill=c)
            for k in range(4):
                d.arc([cx - 70 + k * 12, base - 118 + k * 24, cx - 20 + k * 12, base - 78 + k * 24], 90, 260, fill=omb, width=5)
        else:                                        # déesse : silhouette drapée, bras levés
            for k, c in ((5, omb), (0, col)):
                d.ellipse([cx - 13 + k, base - 136, cx + 13 + k, base - 106], fill=c)
                d.polygon([(cx - 22 + k, base - 104), (cx + 22 + k, base - 104), (cx + 16 + k, base - 60), (cx + 40 + k, base), (cx - 40 + k, base), (cx - 16 + k, base - 60)], fill=c)
                d.line([(cx - 20 + k, base - 98), (cx - 58 + k, base - 134)], fill=c, width=12)
                d.line([(cx + 20 + k, base - 98), (cx + 58 + k, base - 134)], fill=c, width=12)
            for k in (-14, 0, 14):
                d.line([(cx + k * 0.5, base - 60), (cx + k * 1.8, base)], fill=omb, width=4)
    for i in range(n + 1):                           # pilastres cannelés
        x = i * lw
        d.rectangle([x - lw * 0.1, H * 0.06, x + lw * 0.1, H * 0.6], fill=(232, 226, 212))
        for k in (-0.05, 0, 0.05):
            d.line([(x + lw * k, H * 0.07), (x + lw * k, H * 0.6)], fill=(178, 170, 154), width=6)
    d.rectangle([0, 0, W, H * 0.05], fill=(236, 230, 216))
    d.rectangle([0, H * 0.05, W, H * 0.06], fill=(150, 142, 126))
    d.rectangle([0, H * 0.6, W, H * 0.625], fill=(170, 162, 146))
    return save(img, 'palais.jpg')


def tex_rayures(c1, c2, name, n=8):
    img = Image.new('RGB', (256, 256), c1)
    d = ImageDraw.Draw(img)
    w = 256 / n
    for k in range(0, n, 2):
        d.rectangle([k * w, 0, (k + 1) * w - 1, 255], fill=c2)
    return save(img, name)


# ---------------------------------------------------------------- mobilier
def palmier(M, x, y, z, h, rnd, n=15, L=2.5):
    pen = rnd.uniform(-0.35, 0.35), rnd.uniform(-0.25, 0.25)
    pts = [(x + pen[0] * t * t, y + pen[1] * t * t, z + h * t) for t in np.linspace(0, 1, 6)]
    for i, (a, b) in enumerate(zip(pts, pts[1:])):
        tube(M['tronc'], a, b, 0.24 - 0.02 * i, n=9, r1=0.2 - 0.018 * i, caps=False)
    cx, cy, cz = pts[-1]
    sphere(M['tronc'], (cx, cy, cz), 0.3, nu=9, nv=6, sz=0.9)
    for i in range(n):                               # palmes : nervure arquée, folioles en deux pans
        a = 2 * math.pi * i / n + rnd.uniform(-0.15, 0.15)
        leve = 0.9 if i % 2 else 0.35
        ca, sa = math.cos(a), math.sin(a)
        l = L * rnd.uniform(0.85, 1.1)
        prev = None
        for k in range(6):
            t = k / 5
            r = l * t
            zz = cz + 0.15 + leve * math.sin(math.pi * 0.62 * t) * 1.1 - 1.25 * t * t
            w = 0.36 * math.sin(math.pi * min(1, 0.12 + 0.88 * t)) + 0.03
            p = (cx + r * ca, cy + r * sa, zz)
            g = (p[0] - sa * w, p[1] + ca * w, zz - w * 0.55)
            d_ = (p[0] + sa * w, p[1] - ca * w, zz - w * 0.55)
            if prev:
                face(M['palme'], [prev[0], p, g, prev[1]], (0, 0, 1))
                face(M['palme2'], [prev[0], p, d_, prev[2]], (0, 0, 1))
            prev = (p, g, d_)


def candelabre(M, x, y, z, lum=None, h=7.2):
    tube(M['fonte'], (x, y, z), (x, y, z + 0.7), 0.16, n=10, r1=0.11)
    tube(M['fonte'], (x, y, z + 0.7), (x, y, z + h), 0.075, n=8, r1=0.055)
    sphere(M['globe'], (x, y, z + h + 0.28), 0.27, nu=10, nv=7)
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.5
        p = (x + 0.42 * math.cos(a), y + 0.42 * math.sin(a), z + h - 0.45)
        tube(M['fonte'], (x, y, z + h - 0.75), (p[0], p[1], p[2] - 0.2), 0.03, n=5)
        sphere(M['globe'], p, 0.22, nu=10, nv=7)
    if lum is not None:
        lum.append({'type': 'globe', 'x': x, 'y': y, 'h': z + h - 1.2})


def chaise(M, x, y, z, a, mat='chaise_bleue', couchee=False):
    """Chaise de la promenade (ou de terrasse) : quatre pieds, assise et dossier à lattes."""
    P0 = [(-0.22, -0.22), (0.22, -0.22), (0.22, 0.22), (-0.22, 0.22)]
    ca, sa = math.cos(a), math.sin(a)

    def T(u, v, h):                                  # couchée sur le dossier
        if couchee:
            u, h = 0.1 - h * 0.98 + 0.3, u + 0.26
        return (x + u * ca - v * sa, y + u * sa + v * ca, z + max(0.012, h))
    for (u, v) in P0:
        tube(M[mat], T(u, v, 0), T(u * 0.95, v, 0.45), 0.014, n=4, caps=False)
    for v in (-0.22, 0.22):
        tube(M[mat], T(-0.21, v, 0.45), T(-0.3, v, 0.92), 0.014, n=4, caps=False)
    for k in range(4):
        u = -0.17 + k * 0.115
        prism(M[mat], [(-0.045, -0.23), (0.045, -0.23), (0.045, 0.23), (-0.045, 0.23)], T(u, 0, 0.45), np.subtract(T(1, 0, 0.45), T(0, 0, 0.45)) if not couchee else np.subtract(T(0.5, 0, 0.5), T(-0.5, 0, 0.5)),
              (-sa, ca, 0), np.subtract(T(0, 0, 0.965), T(0, 0, 0.95)))
    for h in (0.62, 0.74, 0.86):
        u = -0.21 - (h - 0.45) * 0.19
        tube(M[mat], T(u, -0.22, h), T(u, 0.22, h), 0.022, n=5)


def table(M, x, y, z, renversee=False, a=0.0):
    if renversee:
        ca, sa = math.cos(a), math.sin(a)
        tube(M['marbre'], (x, y, z + 0.33), (x + 0.03 * ca, y + 0.03 * sa, z + 0.33), 0.33, n=18)
        tube(M['fonte'], (x, y, z + 0.33), (x + 0.7 * ca, y + 0.7 * sa, z + 0.2), 0.028, n=7)
        tube(M['fonte'], (x + 0.7 * ca, y + 0.7 * sa, z + 0.21), (x + 0.74 * ca, y + 0.74 * sa, z + 0.21), 0.2, n=12)
        return
    tube(M['fonte'], (x, y, z), (x, y, z + 0.03), 0.22, n=12)
    tube(M['fonte'], (x, y, z), (x, y, z + 0.72), 0.03, n=7)
    tube(M['marbre'], (x, y, z + 0.72), (x, y, z + 0.75), 0.33, n=18)


def parasol(M, x, y, z, ferme=False, mat='toile_rouge', r=1.15):
    tube(M['alu'], (x, y, z), (x, y, z + 2.55), 0.025, n=6)
    tube(M['gris'], (x, y, z), (x, y, z + 0.1), 0.26, n=12)
    if ferme:
        tube(M[mat], (x, y, z + 1.0), (x, y, z + 2.45), 0.13, n=8, r1=0.03)
        return
    n = 8
    b = [(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n), z + 2.15) for i in range(n)]
    for i in range(n):
        face(M[mat] if i % 2 else M['toile_creme'], [b[i], b[(i + 1) % n], (x, y, z + 2.6)], (0, 0, 1))


def barriere(M, x, y, z, a, couchee=False):
    """Barrière de police (type Vauban), debout ou renversée."""
    ca, sa = math.cos(a), math.sin(a)
    T = (lambda u, h: (x + u * ca - h * sa, y + u * sa + h * ca, z + 0.03)) if couchee else (lambda u, h: (x + u * ca, y + u * sa, z + h))
    c = [T(-1.05, 0.2), T(1.05, 0.2), T(1.05, 1.05), T(-1.05, 1.05)]
    for p, q in zip(c, c[1:] + c[:1]):
        tube(M['alu'], p, q, 0.02, n=6)
    for k in range(1, 14):
        u = -1.05 + 2.1 * k / 14
        tube(M['alu'], T(u, 0.2), T(u, 1.05), 0.009, n=4, caps=False)
    if not couchee:
        for u in (-0.8, 0.8):
            p = T(u, 0.02)
            tube(M['alu'], (p[0] - 0.28 * -sa, p[1] - 0.28 * ca, z + 0.02), (p[0] + 0.28 * -sa, p[1] + 0.28 * ca, z + 0.02), 0.018, n=5)
            tube(M['alu'], p, T(u, 0.22), 0.018, n=5)


def poussette(M, x, y, z, a, mat, renversee=False):
    ca, sa = math.cos(a), math.sin(a)

    def T(u, v, h):
        if renversee:                                # couchée sur le côté
            v, h = h - 0.45, v + 0.26
        return (x + u * ca - v * sa, y + u * sa + v * ca, z + h)
    for (u, v) in ((-0.33, -0.24), (-0.33, 0.24), (0.36, -0.2), (0.36, 0.2)):
        tube(M['noir'], T(u, v - 0.02, 0.11), T(u, v + 0.02, 0.11), 0.11, n=12)
    for v in (-0.24, 0.24):
        tube(M['alu'], T(0.36, v * 0.85, 0.12), T(-0.42, v, 0.98), 0.014, n=5)
        tube(M['alu'], T(-0.33, v, 0.12), T(0.1, v, 0.6), 0.014, n=5)
    tube(M['noir'], T(-0.42, -0.24, 0.98), T(-0.42, 0.24, 0.98), 0.02, n=6)
    # nacelle et capote
    sec = [(0.32, 0.42), (0.28, 0.33), (-0.12, 0.36), (-0.3, 0.74), (-0.24, 0.8), (-0.06, 0.46)]
    rg = [[T(u, v, h) for u, h in sec] for v in (-0.2, 0.2)]
    loft(M[mat], rg, axis=tuple(np.subtract(T(0, 1, 0.5), T(0, 0, 0.5))))
    arc = [(-0.3 + 0.36 * (1 - math.cos(t)) * 0.9, 0.74 + 0.3 * math.sin(t)) for t in np.linspace(0.1, 2.0, 6)]
    for (p, q) in zip(arc, arc[1:]):
        face(M[mat], [T(p[0], -0.21, p[1]), T(q[0], -0.21, q[1]), T(q[0], 0.21, q[1]), T(p[0], 0.21, p[1])], np.subtract(T(0, 0, 1), T(0, 0, 0)))


def velo(M, x, y, z, a, mat, taille=1.0):
    """Vélo couché au sol."""
    ca, sa = math.cos(a), math.sin(a)
    T = lambda u, h: (x + (u * ca - h * sa) * taille, y + (u * sa + h * ca) * taille, z + 0.05)
    for u in (-0.5, 0.5):
        c = T(u, 0.32)
        n = 16
        R = 0.32 * taille
        pts = [(c[0] + R * math.cos(2 * math.pi * i / n), c[1] + R * math.sin(2 * math.pi * i / n), z + 0.05) for i in range(n)]
        for p, q in zip(pts, pts[1:] + pts[:1]):
            tube(M['noir'], p, q, 0.017, n=4, caps=False)
        for i in range(0, n, 2):
            tube(M['alu'], c, pts[i], 0.003, n=3, caps=False)
    for (p, q) in (((-0.5, 0.32), (-0.05, 0.3)), ((-0.05, 0.3), (0.36, 0.72)), ((-0.05, 0.3), (-0.18, 0.76)), ((-0.18, 0.72), (0.36, 0.76)), ((-0.5, 0.32), (-0.18, 0.72)), ((0.5, 0.32), (0.34, 0.86))):
        tube(M[mat], T(*p), T(*q), 0.018, n=6)
    h = T(0.34, 0.86)
    tube(M['noir'], (h[0], h[1], z + 0.03), (h[0], h[1], z + 0.5 * taille), 0.014, n=6)
    s = T(-0.2, 0.84)
    rbox(M['noir'], (s[0], s[1]), (ca, sa), 0.12 * taille, 0.05, z + 0.03, z + 0.1, r=0.04, b=0.03, seg=2)


def ballon(M, x, y, z, mat, r=0.11):
    sphere(M[mat], (x, y, z + r), r, nu=12, nv=8)


def guirlande(M, a, b, lum=None, fleche=0.7, n=14):
    prev = None
    for i in range(n + 1):
        t = i / n
        p = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - fleche * 4 * t * (1 - t))
        if prev:
            tube(M['cable'], prev, p, 0.006, n=3, caps=False)
        if 0 < i < n:
            sphere(M['ampoule' + str(i % 3)], (p[0], p[1], p[2] - 0.05), 0.05, nu=6, nv=5)
        prev = p


def rubalise(M, pts, z):
    """Ruban de police tendu entre des piquets."""
    for (x, y) in pts:
        tube(M['caisse_rouge'], (x, y, z), (x, y, z + 0.06), 0.16, n=10)
        tube(M['blanc'], (x, y, z), (x, y, z + 1.05), 0.022, n=6)
    for a, b in zip(pts, pts[1:]):
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        n = (b[1] - a[1], -(b[0] - a[0]), 0)
        for s in (1, -1):
            q = [(a[0], a[1], z + 0.92), (b[0], b[1], z + 0.92), (b[0], b[1], z + 1.0), (a[0], a[1], z + 1.0)]
            face(M['ruban'], q, (n[0] * s, n[1] * s, 0), [(0, 0), (L / 0.8, 0), (L / 0.8, 1), (0, 1)] if s > 0 else [(L / 0.8, 1), (0, 1), (0, 0), (L / 0.8, 0)])


def pergola(M, x0, x1, y0, y1, z):
    """Pergola blanche : piliers carrés sur socle, poutres, lattes ajourées, bancs."""
    n = max(2, round((x1 - x0) / 4) + 1)
    for i in range(n):
        x = x0 + (x1 - x0) * i / (n - 1)
        for y in (y0, y1):
            rbox(M['blanc'], (x, y), (1, 0), 0.34, 0.34, z, z + 0.42, r=0.03, b=0.03, seg=2)
            rbox(M['blanc'], (x, y), (1, 0), 0.25, 0.25, z + 0.42, z + 2.1, r=0.03, b=0.02, seg=2)
            for (u, v) in ((-0.17, -0.17), (0.17, -0.17), (0.17, 0.17), (-0.17, 0.17)):
                tube(M['blanc'], (x + u, y + v, z + 2.1), (x + u, y + v, z + 2.8), 0.045, n=6)
            rbox(M['blanc'], (x, y), (1, 0), 0.3, 0.3, z + 2.8, z + 2.9, r=0.03, b=0.02, seg=1)
        box(M['blanc'], x - 0.06, y0 - 0.6, x + 0.06, y1 + 0.6, z + 3.06, z + 3.24, bottom=True)
        sphere(M['globe_doux'], (x, (y0 + y1) / 2, z + 2.8), 0.14, nu=8, nv=6)
    for y in (y0, y1):
        for d in (-0.14, 0.14):
            box(M['blanc'], x0 - 0.7, y + d - 0.04, x1 + 0.7, y + d + 0.04, z + 2.9, z + 3.08, bottom=True)
    m = int((x1 - x0) / 1.33)
    for i in range(m + 1):
        x = x0 + (x1 - x0) * i / m
        box(M['blanc'], x - 0.03, y0 - 0.5, x + 0.03, y1 + 0.5, z + 3.24, z + 3.34, bottom=True)
    for i in range(n - 1):                           # bancs entre les piliers, côté mer
        c = x0 + (x1 - x0) * (i + 0.5) / (n - 1)
        for k in range(4):
            box(M['blanc'], c - 0.9, y1 - 0.24 + k * 0.12, c + 0.9, y1 - 0.15 + k * 0.12, z + 0.42, z + 0.45, bottom=True)
        for dx in (-0.75, 0.75):
            box(M['fonte'], c + dx - 0.03, y1 - 0.22, c + dx + 0.03, y1 + 0.2, z, z + 0.42)


def cheval(M, x, y, z, a, mat):
    ca, sa = math.cos(a), math.sin(a)
    T = lambda u, v, h: (x + u * ca - v * sa, y + u * sa + v * ca, z + h)

    def anneau(u, h, rx, rz, n=8):
        return [T(u, rx * math.cos(2 * math.pi * i / n), h + rz * math.sin(2 * math.pi * i / n)) for i in range(n)]
    loft(M[mat], [anneau(-0.42, 0.66, 0.05, 0.07), anneau(-0.34, 0.67, 0.13, 0.17), anneau(0, 0.64, 0.13, 0.15), anneau(0.28, 0.68, 0.13, 0.18), anneau(0.4, 0.74, 0.06, 0.1)], axis=(ca, sa, 0))
    tube(M[mat], T(0.3, 0, 0.74), T(0.5, 0, 1.12), 0.12, n=8, r1=0.07)
    tube(M[mat], T(0.45, 0, 1.13), T(0.72, 0, 0.99), 0.08, n=8, r1=0.045)
    tube(M['crin'], T(0.2, 0, 0.88), T(0.43, 0, 1.22), 0.035, n=5)
    tube(M['crin'], T(-0.4, 0, 0.72), T(-0.6, 0, 0.42), 0.045, n=5, r1=0.02)
    for (u, v, du) in ((0.26, 0.08, 0.2), (0.26, -0.08, 0.05), (-0.28, 0.08, -0.18), (-0.28, -0.08, -0.04)):
        tube(M[mat], T(u, v, 0.58), T(u + du, v, 0.34), 0.045, n=6, r1=0.03)
        tube(M[mat], T(u + du, v, 0.34), T(u + du * 0.4, v, 0.12), 0.03, n=6, r1=0.022)
    rbox(M['caisse_rouge'], T(0, 0, 0)[:2], (ca, sa), 0.16, 0.14, z + 0.77, z + 0.84, r=0.05, b=0.03, seg=2)
    tube(M['laiton'], T(0.02, 0, 0.0), T(0.02, 0, 2.6), 0.02, n=6)


def carrousel(M, cx, cy, z, lum, R=3.5):
    n = 24
    C = lambda r, h, k=n: [(cx + r * math.cos(2 * math.pi * i / k), cy + r * math.sin(2 * math.pi * i / k), z + h) for i in range(k)]
    loft(M['manege_socle'], [C(R + 0.12, 0), C(R + 0.12, 0.22), C(R, 0.3)], axis=(0, 0, 1), cap_mat=M['manege_bois'])
    loft(M['manege_creme'], [C(0.85, 0.3, 12), C(0.85, 2.9, 12)], axis=(0, 0, 1))
    for i in range(12):
        a = 2 * math.pi * i / 12
        face(M['miroir'] if i % 2 else M['toile_rouge'], [(cx + 0.87 * math.cos(a), cy + 0.87 * math.sin(a), z + 0.8), (cx + 0.87 * math.cos(a + 0.5), cy + 0.87 * math.sin(a + 0.5), z + 0.8),
             (cx + 0.87 * math.cos(a + 0.5), cy + 0.87 * math.sin(a + 0.5), z + 2.5), (cx + 0.87 * math.cos(a), cy + 0.87 * math.sin(a), z + 2.5)], (math.cos(a + 0.25), math.sin(a + 0.25), 0))
    robes = ['cheval_blanc', 'cheval_noir', 'cheval_brun', 'cheval_blanc', 'cheval_brun']
    for i in range(10):
        a = 2 * math.pi * i / 10
        cheval(M, cx + 2.75 * math.cos(a), cy + 2.75 * math.sin(a), z + 0.3 + (0.18 if i % 2 else 0), a + math.pi / 2, robes[i % 5])
    for i in range(5):
        a = 2 * math.pi * (i + 0.5) / 5
        cheval(M, cx + 1.7 * math.cos(a), cy + 1.7 * math.sin(a), z + 0.36, a + math.pi / 2, robes[(i + 2) % 5])
    # toit : couronne à fronton, cône rayé, boule dorée
    loft(M['manege_creme'], [C(R + 0.15, 2.85), C(R + 0.15, 3.25)], caps=(False, False), axis=(0, 0, 1))
    b, t = C(R + 0.15, 3.25), C(0.12, 4.7)
    for i in range(n):
        j = (i + 1) % n
        face(M['toile_rouge'] if i % 2 else M['toile_creme'], [b[i], b[j], t[j], t[i]], (math.cos(2 * math.pi * (i + 0.5) / n), math.sin(2 * math.pi * (i + 0.5) / n), 1.2))
        a = 2 * math.pi * i / n
        sphere(M['ampoule0'], (cx + (R + 0.2) * math.cos(a), cy + (R + 0.2) * math.sin(a), z + 3.05), 0.07, nu=6, nv=5)
    sphere(M['laiton'], (cx, cy, z + 4.85), 0.17)
    lum.append({'type': 'guirlande', 'x': cx, 'y': cy + R + 0.6, 'h': z + 2.7, 'i': 1.5})


def kiosque(M, cx, cy, z, lum, R=2.7):
    """Kiosque à musique : soubassement, huit colonnes, garde-corps, toit à huit pans, pupitres."""
    n = 8
    C = lambda r, h: [(cx + r * math.cos(math.pi * (2 * i + 1) / n), cy + r * math.sin(math.pi * (2 * i + 1) / n), z + h) for i in range(n)]
    loft(M['pierre'], [C(R + 0.15, 0), C(R + 0.15, 0.7), C(R, 0.76)], axis=(0, 0, 1), cap_mat=M['manege_bois'])
    b = C(R - 0.18, 0.76)
    for i in range(n):
        tube(M['fonte_verte'], b[i], (b[i][0], b[i][1], z + 3.4), 0.055, n=8)
        if i != 1:
            j = (i + 1) % n
            for h in (0.35, 0.85):
                tube(M['fonte_verte'], (b[i][0], b[i][1], z + 0.76 + h), (b[j][0], b[j][1], z + 0.76 + h), 0.02, n=5)
            for k in range(1, 8):
                x, y = b[i][0] + (b[j][0] - b[i][0]) * k / 8, b[i][1] + (b[j][1] - b[i][1]) * k / 8
                tube(M['fonte_verte'], (x, y, z + 0.78), (x, y, z + 1.6), 0.01, n=4, caps=False)
    loft(M['manege_creme'], [C(R + 0.2, 3.4), C(R + 0.2, 3.55)], axis=(0, 0, 1))
    loft(M['zinc'], [C(R + 0.35, 3.55), C(R * 0.62, 4.15), C(0.35, 4.6), C(0.12, 5.2)], axis=(0, 0, 1))
    for k in range(3):                               # marches côté chaussée
        box(M['pierre'], cx - 0.8, cy - R - 0.85 + k * 0.28, cx + 0.8, cy - R + 0.05, z, z + 0.2 + k * 0.2)
    for (u, v) in ((-1.1, -0.4), (0.2, 0.9), (1.1, -0.2)):
        trepied(M['noir'], cx + u, cy + v, z + 0.76, 1.05)
        prism(M['papier'], [(-0.2, 0), (0.2, 0), (0.2, 0.28), (-0.2, 0.28)], (cx + u, cy + v, z + 1.75), (1, 0, 0), (0, -0.4, 0.9), (0, 0.01, 0.005))
    lum.append({'type': 'guirlande', 'x': cx, 'y': cy + R + 0.5, 'h': z + 3.0})


def camion(M, cx, cy, z, rnd):
    """Porteur blanc de 19 t, avant vers l'est : calandre enfoncée, pare-brise étoilé."""
    L, l = 9.0, 2.5
    x0, x1 = cx - L / 2, cx + L / 2
    y0, y1 = cy - l / 2, cy + l / 2
    rbox(M['camion'], ((x0 + x1 - 2.3) / 2, cy), (1, 0), (L - 2.3) / 2, l / 2, z + 1.05, z + 3.75, r=0.06, b=0.05, seg=2)
    for x in np.arange(x0 + 0.7, x1 - 2.4, 0.75):    # nervures et feux de gabarit
        for y in (y0 - 0.012, y1 + 0.004):
            box(M['camion_gris'], x, y, x + 0.03, y + 0.008, z + 1.15, z + 3.6)
    box(M['camion_gris'], x0 - 0.02, y0 + 0.1, x0, cy - 0.02, z + 1.15, z + 3.6)
    box(M['camion_gris'], x0 - 0.02, cy + 0.02, x0, y1 - 0.1, z + 1.15, z + 3.6)
    box(M['noir'], x0 + 0.2, cy - 0.5, x1 - 0.6, cy + 0.5, z + 0.62, z + 1.0)
    for x in (x0 + 1.7, x1 - 1.25):
        for y in (y0 + 0.16, y1 - 0.16):
            tube(M['noir'], (x, y - 0.15, z + 0.5), (x, y + 0.15, z + 0.5), 0.5, n=20)
            for s in (-0.155, 0.155):
                tube(M['camion_gris'], (x, y + s, z + 0.5), (x, y + s * 1.03, z + 0.5), 0.24, n=14)
    box(M['camion_gris'], x0 + 2.5, y0 + 0.1, x1 - 2.6, y0 + 0.16, z + 0.45, z + 0.95)          # protections latérales
    box(M['camion_gris'], x0 + 2.5, y1 - 0.16, x1 - 2.6, y1 - 0.1, z + 0.45, z + 0.95)
    # cabine
    c0 = x1 - 2.15
    prof = [(c0, 0.75), (x1 - 0.02, 0.75), (x1, 1.55), (x1 - 0.16, 2.0), (x1 - 0.42, 2.95), (x1 - 0.75, 3.12), (c0, 3.12)]
    prism(M['camion'], prof, (0, y0 + 0.02, z), (1, 0, 0), (0, 0, 1), (0, l - 0.04, 0))
    e = 0.012
    face(M['vitre'], [(x1 - 0.16 + e, y0 + 0.14, z + 2.02), (x1 - 0.16 + e, y1 - 0.14, z + 2.02), (x1 - 0.42 + e, y1 - 0.14, z + 2.9), (x1 - 0.42 + e, y0 + 0.14, z + 2.9)], (1, 0, 0.2))
    for _ in range(16):                              # impacts : étoiles dans le pare-brise
        v, t = rnd.uniform(y0 + 0.35, y1 - 0.35), rnd.uniform(0.15, 0.85)
        X, Z = x1 - 0.16 - 0.26 * t + e * 2.2, z + 2.02 + 0.88 * t
        for k in range(5):
            a = 2 * math.pi * k / 5 + rnd.uniform(-0.3, 0.3)
            r = rnd.uniform(0.05, 0.13)
            tube(M['blanc'], (X, v, Z), (X - r * math.sin(a) * 0.28, v + r * math.cos(a), Z + r * math.sin(a) * 0.95), 0.003, n=3, caps=False)
        sphere(M['noir'], (X, v, Z), 0.014, nu=6, nv=4)
    for (y, s) in ((y0 + 0.006, -1), (y1 - 0.006, 1)):
        face(M['vitre'], [(c0 + 0.55, y, z + 2.05), (x1 - 0.42, y, z + 2.05), (x1 - 0.62, y, z + 2.85), (c0 + 0.55, y, z + 2.85)], (0, s, 0))
        tube(M['noir'], (x1 - 0.3, y, z + 2.5), (x1 - 0.1, y + s * 0.28, z + 2.5), 0.015, n=5)
        rbox(M['noir'], (x1 - 0.1, y + s * 0.28), (1, 0), 0.04, 0.1, z + 2.15, z + 2.6, r=0.02, b=0.02, seg=1)
    # face avant enfoncée : calandre et pare-chocs froissés
    n = 9
    for (za, zb, m, creux) in ((0.95, 1.5, 'noir', 0.22), (0.42, 0.9, 'camion_gris', 0.3)):
        P = []
        for i in range(n + 1):
            v = y0 + 0.06 + (l - 0.12) * i / n
            d = -creux * math.exp(-((i / n - 0.62) / 0.24) ** 2) + rnd.uniform(-0.04, 0.03)
            P.append([(x1 + 0.09 + d, v, z + za + rnd.uniform(-0.05, 0.02)), (x1 + 0.12 + d * 0.8, v, z + (za + zb) / 2), (x1 + 0.03 + d * 0.5, v, z + zb + rnd.uniform(-0.02, 0.03))])
        for i in range(n):
            for j in range(2):
                face(M[m], [P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1]], (1, 0, 0.1))
                face(M[m], [(a - 0.12, b, c) for a, b, c in (P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1])], (-1, 0, 0))
    tube(M['phare'], (x1 - 0.03, y0 + 0.38, z + 1.22), (x1 + 0.13, y0 + 0.38, z + 1.22), 0.13, n=12)
    tube(M['noir'], (x1 - 0.03, y1 - 0.38, z + 1.22), (x1 + 0.1, y1 - 0.38, z + 1.22), 0.13, n=12)
    for (x, y, a) in ((x1 + 1.0, cy + 0.9, 0.4), (x1 + 0.7, cy - 1.0, 2.0)):   # morceaux de carénage
        rbox(M['camion_gris'], (x, y), (math.cos(a), math.sin(a)), 0.32, 0.1, z, z + 0.05, r=0.03, b=0.01, seg=1)


# ---------------------------------------------------------------- façades
def immeuble(M, x0, x1, h, mat, corps, etages, travees, balcons=True, y0=0.0, u=1.0):
    """Immeuble de front : façade sud texturée, balcons filants à garde-corps, corniche, toit."""
    box(M[corps], x0, y0 - 6, x1, FAC - 0.02, TZ, h, uv=5)
    quad(M[mat], [(x0, -FAC, TZ), (x1, -FAC, TZ), (x1, -FAC, h), (x0, -FAC, h)], [(0, 0), (u, 0), (u, 1), (0, 1)])
    box(M['pierre'], x0 - 0.1, FAC - 0.4, x1 + 0.1, FAC + 0.32, h - 0.12, h + 0.14, uv=2, bottom=True)
    box(M['toit'], x0 + 0.3, y0 - 5.7, x1 - 0.3, FAC - 0.6, h, h + 0.5, uv=2)
    he = (h - TZ) / (etages + 0.15)
    if balcons:
        for e in range(1, etages):
            z = TZ + e * he
            for t in range(travees):
                cx = x0 + (t + 0.5) * (x1 - x0) / travees * u ** 0
                w = (x1 - x0) / travees * 0.36
                box(M['pierre'], cx - w, FAC, cx + w, FAC + 0.72, z - 0.1, z, uv=2, bottom=True)
                for hh in (0.12, 0.92):
                    tube(M['fonte'], (cx - w, FAC + 0.7, z + hh), (cx + w, FAC + 0.7, z + hh), 0.016, n=5)
                m = int(w * 2 / 0.16)
                for k in range(m + 1):
                    x = cx - w + 2 * w * k / m
                    tube(M['fonte'], (x, FAC + 0.7, z), (x, FAC + 0.7, z + 0.92), 0.007, n=3, caps=False)
                for s in (-1, 1):
                    tube(M['fonte'], (cx + s * w, FAC, z + 0.92), (cx + s * w, FAC + 0.7, z + 0.92), 0.016, n=5)


def store(M, x0, x1, mat, z=2.75):
    """Store banne rayé, tendu au-dessus des vitrines."""
    s = (x1 - x0) / 2.0
    a, b = (FAC + 0.02, z + 0.55), (FAC + 1.7, z)
    face(M[mat], [(x0, b[0], b[1]), (x1, b[0], b[1]), (x1, a[0], a[1]), (x0, a[0], a[1])], (0, 0.3, 1), [(0, 0), (s, 0), (s, 1), (0, 1)])
    face(M[mat], [(x0, b[0], b[1] - 0.28), (x1, b[0], b[1] - 0.28), (x1, b[0], b[1]), (x0, b[0], b[1])], (0, 1, 0), [(0, 0), (s, 0), (s, 0.2), (0, 0.2)])


def enseigne(M, mat, x0, x1, z0, z1, lum=None):
    box(M['noir'], x0 - 0.06, FAC, x1 + 0.06, FAC + 0.08, z0 - 0.06, z1 + 0.06, bottom=True)
    affiche_sud(M[mat], x0, x1, z0, z1, FAC + 0.09)


# ---------------------------------------------------------------- construction
def construire():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rnd = random.Random(14)
    M = materiaux_communs()
    N = lambda c, n, s, a=0.08: tex_noise(c, amp=a, name=n, seed=s)
    P = lambda t, w, h, f, c, n, s=None, fl=None: tex_panneau(t, w, h, f, c, n, s, fl)
    M.update(
        bitume=material('bitume', tex=N((0.21, 0.21, 0.22), 'bitume_n.jpg', 40, 0.12), rough=0.95),
        trottoir=material('trottoir', tex=tex_trottoir(), rough=0.9),
        prom=material('sol_prom', tex=tex_prom(), rough=0.9),
        piste=material('piste_verte', tex=N((0.10, 0.30, 0.22), 'piste.jpg', 42), rough=0.9),
        route=material('blanc_route', (0.72, 0.72, 0.7), rough=0.8),
        bordure=material('dallage', tex=N((0.55, 0.53, 0.49), 'dallage.jpg', 43), rough=0.85),
        pierre=material('pierre', tex=N((0.62, 0.58, 0.5), 'pierre.jpg', 44), rough=0.85),
        marche=material('marche', tex=N((0.46, 0.44, 0.4), 'marche_n.jpg', 45), rough=0.9),
        galets=material('galets', tex=tex_galets(), rough=0.95),
        galets_mouilles=material('galets_mouilles', (0.12, 0.125, 0.13), rough=0.35),
        mer=material('mer', tex=tex_mer(), rough=0.18, metal=0.1),
        ecume=material('ecume', (0.8, 0.86, 0.88), rough=0.7),
        gazon=material('gazon', tex=N((0.13, 0.22, 0.08), 'gazon.jpg', 46, 0.16), rough=1.0),
        haie=material('haie', tex=N((0.07, 0.16, 0.06), 'haie.jpg', 47, 0.3), rough=1.0),
        fleurs=material('fleurs', (0.62, 0.1, 0.2), rough=0.9),
        fleurs_j=material('fleurs_jaunes', (0.8, 0.5, 0.1), rough=0.9),
        tronc=material('tronc', tex=N((0.30, 0.23, 0.16), 'tronc.jpg', 48, 0.2), rough=1.0),
        palme=material('palme', (0.10, 0.23, 0.07), rough=0.8),
        palme2=material('palme_claire', (0.15, 0.29, 0.09), rough=0.8),
        fonte=material('fonte', (0.16, 0.17, 0.18), rough=0.45, metal=0.6),
        fonte_verte=material('fonte_verte', (0.05, 0.2, 0.14), rough=0.45, metal=0.5),
        globe=material('globe', (1, 0.95, 0.85), emit=(1.0, 0.86, 0.6), strength=2.2),
        globe_doux=material('globe_doux', (1, 0.95, 0.85), emit=(1.0, 0.82, 0.55), strength=2.0),
        ampoule0=material('ampoule_jaune', (1, 0.8, 0.4), emit=(1.0, 0.72, 0.3), strength=5.0),
        ampoule1=material('ampoule_rouge', (1, 0.3, 0.2), emit=(1.0, 0.2, 0.12), strength=4.0),
        ampoule2=material('ampoule_bleue', (0.3, 0.6, 1), emit=(0.25, 0.5, 1.0), strength=4.0),
        cable=material('cable', (0.015, 0.015, 0.015), rough=0.6),
        chaise_bleue=material('chaise_bleue', (0.04, 0.22, 0.5), rough=0.4, metal=0.2),
        rotin=material('rotin', (0.5, 0.33, 0.16), rough=0.8),
        marbre=material('marbre', (0.8, 0.79, 0.76), rough=0.25),
        toile_rouge=material('toile_rouge', (0.6, 0.05, 0.05), rough=0.9),
        toile_creme=material('toile_creme', (0.85, 0.8, 0.68), rough=0.9),
        toile_bleue=material('toile_bleue', (0.06, 0.2, 0.45), rough=0.9),
        store_r=material('store_rouge', tex=tex_rayures((236, 228, 208), (176, 32, 30), 'store_r.png'), rough=0.9),
        store_v=material('store_vert', tex=tex_rayures((236, 230, 212), (28, 96, 72), 'store_v.png'), rough=0.9),
        store_b=material('store_bleu', tex=tex_rayures((238, 234, 222), (32, 72, 140), 'store_b.png'), rough=0.9),
        facade_a=material('facade_a', tex=tex_facade('fac_a.jpg', (222, 178, 116), (70, 112, 96), 4, 5, 1), rough=0.9, emit=(1, 1, 1), strength=0.22),
        facade_b=material('facade_b', tex=tex_facade('fac_b.jpg', (214, 138, 112), (84, 124, 150), 4, 6, 2), rough=0.9, emit=(1, 1, 1), strength=0.22),
        facade_c=material('facade_c', tex=tex_facade('fac_c.jpg', (232, 214, 176), (120, 66, 48), 5, 5, 3), rough=0.9, emit=(1, 1, 1), strength=0.22),
        palais=material('palais', tex=tex_palais(), rough=0.8, emit=(1, 1, 1), strength=0.28),
        corps_a=material('corps_a', tex=N((0.62, 0.48, 0.32), 'corps_a.jpg', 51, 0.04), rough=0.95),
        corps_b=material('corps_b', tex=N((0.6, 0.38, 0.3), 'corps_b.jpg', 52, 0.04), rough=0.95),
        corps_c=material('corps_c', tex=N((0.66, 0.61, 0.52), 'corps_c.jpg', 53, 0.04), rough=0.95),
        stuc=material('stuc', tex=N((0.8, 0.77, 0.7), 'stuc.jpg', 54, 0.03), rough=0.7),
        toit=material('toit', tex=N((0.34, 0.17, 0.12), 'toit.jpg', 55, 0.14), rough=1.0),
        vitrine=material('vitrine', (0.6, 0.45, 0.25), rough=0.2, emit=(1.0, 0.72, 0.38), strength=0.9),
        vitre=material('vitre', (0.03, 0.04, 0.05), rough=0.08, metal=0.5),
        phare=material('phare', (1, 1, 0.9), emit=(1.0, 0.95, 0.8), strength=5.0),
        camion=material('camion_blanc', (0.78, 0.79, 0.8), rough=0.4, metal=0.1),
        camion_gris=material('camion_gris', (0.35, 0.36, 0.38), rough=0.5, metal=0.4),
        trace=material('trace_pneu', (0.03, 0.026, 0.025), rough=1.0),
        ruban=material('rubalise', tex=P(['POLICE  POLICE'], 512, 48, (240, 240, 236), (190, 24, 20), 'rubalise_n.png', [36]), rough=0.6),
        pma_p=material('panneau_pma', tex=P(['PMA', 'Poste médical avancé'], 512, 256, (240, 240, 236), (190, 24, 20), 'p_pma.png', [120, 38]), rough=0.5),
        prv_p=material('panneau_prv', tex=P(['PRV', 'Point de regroupement des victimes'], 512, 256, (240, 240, 236), (18, 110, 60), 'p_prv.png', [120, 26]), rough=0.5),
        ens_a=material('enseigne_a', tex=P(['CAFÉ DES MOUETTES'], 1024, 128, (28, 60, 46), (250, 214, 130), 'e_a.png', [78]), rough=0.5, emit=(1, 1, 1), strength=0.8),
        ens_b=material('enseigne_b', tex=P(['BRASSERIE DU LARGE'], 1024, 128, (120, 26, 24), (252, 226, 160), 'e_b.png', [76]), rough=0.5, emit=(1, 1, 1), strength=0.8),
        ens_c=material('enseigne_c', tex=P(['HÔTEL BELLE-RIVE'], 1024, 128, (24, 44, 92), (250, 240, 214), 'e_c.png', [82]), rough=0.5, emit=(1, 1, 1), strength=0.8),
        ens_p=material('enseigne_plage', tex=P(['PLAGE DU SOLEIL'], 1024, 160, (240, 238, 230), (20, 84, 150), 'e_p.png', [96]), rough=0.5),
        ens_g=material('enseigne_glaces', tex=P(['GLACES  •  CHICHIS'], 1024, 160, (246, 214, 222), (176, 34, 74), 'e_g.png', [92]), rough=0.5, emit=(1, 1, 1), strength=0.5),
        manege_socle=material('manege_socle', (0.5, 0.07, 0.07), rough=0.5),
        manege_bois=material('manege_bois', tex=N((0.42, 0.27, 0.15), 'manege_bois.jpg', 56, 0.1), rough=0.7),
        manege_creme=material('manege_creme', (0.86, 0.78, 0.58), rough=0.5),
        miroir=material('miroir', (0.7, 0.72, 0.75), rough=0.05, metal=1.0),
        laiton=material('laiton', (0.8, 0.58, 0.22), rough=0.25, metal=0.9),
        cheval_blanc=material('cheval_blanc', (0.85, 0.83, 0.78), rough=0.35),
        cheval_noir=material('cheval_noir', (0.05, 0.05, 0.06), rough=0.3),
        cheval_brun=material('cheval_brun', (0.4, 0.2, 0.09), rough=0.35),
        crin=material('crin', (0.75, 0.62, 0.35), rough=0.7),
        zinc=material('zinc', (0.42, 0.46, 0.48), rough=0.45, metal=0.7),
        ballon_r=material('ballon_rouge', (0.8, 0.06, 0.08), rough=0.3),
        ballon_j=material('ballon_jaune', (0.9, 0.7, 0.08), rough=0.3),
        ballon_b=material('ballon_bleu', (0.08, 0.3, 0.8), rough=0.3),
        serviette=material('serviette', tex=tex_rayures((236, 236, 230), (40, 120, 170), 'serviette.png', 10), rough=1.0),
        rose=material('rose', (0.85, 0.35, 0.5), rough=0.7),
        glace=material('barbe_a_papa', (0.95, 0.55, 0.7), rough=1.0),
        blanc_brut=material('blanc_casse', (0.75, 0.73, 0.68), rough=0.8),
    )
    lum, sols = [], []

    # ---- sols, du nord au sud
    for a, b in ((XO, RUE_O[0]), (RUE_O[1], RUE_E[0]), (RUE_E[1], XE)):
        box(M['trottoir'], a, 0, b, TROT_N[1], -0.3, TZ, uv=4)
        box(M['bordure'], a, TROT_N[1] - 0.18, b, TROT_N[1] + 0.02, -0.3, TZ + 0.005, uv=2)
    for a, b in (RUE_O, RUE_E):
        box(M['bitume'], a, -12, b, TROT_N[1], -0.02, 0.0, uv=6, sides=False)
        sols.append({'nom': 'rue', 'poly': rect(a, 0, b, TROT_N[1]), 'h': 0.0})
    box(M['bitume'], XO, TROT_N[1], XE, PISTE[0], -0.02, 0.0, uv=6, sides=False)
    # terre-plein planté, coupé aux passages piétons
    passages = [(9.0, 13.0), (56.0, 60.0), (94.0, 98.0)]
    cur = XO
    for a, b in passages + [(XE, XE)]:
        box(M['bordure'], cur, MED[0], a, MED[1], -0.1, TZ, uv=2)
        box(M['gazon'], cur + 0.25, MED[0] + 0.25, a - 0.25, MED[1] - 0.25, TZ, TZ + 0.03, uv=2)
        cur = b
    # marquages : lignes de voies, passages piétons, flèches de bus
    for (y0, y1) in (RTE_N, RTE_S):
        for k in (1, 2):
            y = y0 + (y1 - y0) * k / 3
            for x in np.arange(XO + 1, XE - 3, 4.5):
                if not any(a - 3.4 < x < b + 0.4 for a, b in passages):
                    box(M['route'], x, y - 0.06, x + 3.0, y + 0.06, 0, 0.005, sides=False)
        for a, b in passages:
            for y in np.arange(y0 + 0.3, y1 - 0.4, 1.0):
                box(M['route'], a, y, b, y + 0.5, 0, 0.005, sides=False)
    # piste cyclable (verte à l'approche des pergolas) et promenade
    box(M['bordure'], XO, PISTE[0] - 0.02, XE, PISTE[0] + 0.3, -0.1, TZ + 0.005, uv=2)
    cur = XO
    for (a, b, v) in ((XO, 4, 0), (4, 24, 1), (24, 34, 0), (34, 58, 1), (58, XE, 0)):
        box(M['piste'] if v else M['prom'], a, PISTE[0] + 0.3, b, PISTE[1], -0.1, TZ, uv=3)
    for x in np.arange(XO + 1, XE - 2, 3.6):
        box(M['route'], x, 34.86, x + 1.4, 34.94, TZ, TZ + 0.005, sides=False)
    for x in np.arange(XO, XE, 0.8):
        box(M['route'], x, PISTE[1] - 0.05, x + 0.4, PISTE[1] + 0.05, TZ, TZ + 0.005, sides=False)
    box(M['prom'], XO, PISTE[1], XE, PROM[1], -3.4, TZ, uv=3)
    sols.append({'nom': 'promenade', 'poly': rect(0, PISTE[0], W_M, PLAGE[0]), 'h': TZ})
    sols.append({'nom': 'trottoir nord', 'poly': rect(RUE_O[1], 0, RUE_E[0], TROT_N[1]), 'h': TZ})
    # mur de soutènement, garde-corps, escaliers, plage, mer
    ouvert = [(h, h + 2.0) for _, h in ESCALIERS]
    cur = XO
    for a, b in ouvert + [(XE, XE)]:
        box(M['pierre'], cur, PROM[1], a, PLAGE[0], -3.4, TZ + 0.1, uv=2.5)
        for h in (0.5, 0.95):
            tube(M['blanc'], (cur, PLAGE[0] - 0.25, TZ + h), (a, PLAGE[0] - 0.25, TZ + h), 0.028, n=6)
        for x in np.arange(cur, a + 0.01, 2.0):
            tube(M['blanc'], (x, PLAGE[0] - 0.25, TZ), (x, PLAGE[0] - 0.25, TZ + 0.98), 0.03, n=6)
        cur = b
    n = 10
    for (bas, haut) in ESCALIERS:
        box(M['marche'], haut, PROM[1], haut + 2.0, 46.8, -3.4, TZ, uv=2)
        run = (haut - bas) / n
        for i in range(n):
            z = TZ - (i + 1) * (TZ - Z_PLAGE[0]) / (n + 0.5)
            box(M['marche'], haut - (i + 1) * run, PLAGE[0], haut - i * run, 46.8, -3.4, z, uv=2)
        for y in (46.75,):
            tube(M['blanc'], (haut + 2.0, y, TZ + 0.95), (haut, y, TZ + 0.95), 0.028, n=6)
            tube(M['blanc'], (haut, y, TZ + 0.95), (bas, y, Z_PLAGE[0] + 0.98), 0.028, n=6)
            for (x, z) in ((haut + 1.95, TZ), (haut, TZ), ((bas + haut) / 2, (TZ + Z_PLAGE[0]) / 2), (bas, Z_PLAGE[0])):
                tube(M['blanc'], (x, y, z - 0.2), (x, y, z + 0.97), 0.03, n=6)
        tube(M['blanc'], (haut + 1.95, PLAGE[0], TZ + 0.95), (haut + 1.95, 46.75, TZ + 0.95), 0.028, n=6)
        sols.append({'nom': 'escalier de la plage', 'poly': rect(bas, PLAGE[0], haut, 46.8), 'rampe': {'axe': 'x', 'de': [bas, Z_PLAGE[0]], 'a': [haut, TZ]}})
        sols.append({'nom': 'palier', 'poly': rect(haut, PLAGE[0], haut + 2, 46.8), 'h': TZ})
    ya, yb = PLAGE
    m = 26                                           # grève de galets : pente douce, bourrelets
    zc = lambda x, t: Z_PLAGE[0] + (Z_PLAGE[1] - Z_PLAGE[0]) * t + 0.07 * math.sin(x * 0.35 + t * 5) * math.sin(math.pi * t)
    for i in range(m * 2):
        a, b = XO + (XE - XO) * i / (m * 2), XO + (XE - XO) * (i + 1) / (m * 2)
        for j in range(5):
            s, t = j / 5, (j + 1) / 5
            q = [(a, ya + (yb - ya) * t, zc(a, t)), (b, ya + (yb - ya) * t, zc(b, t)), (b, ya + (yb - ya) * s, zc(b, s)), (a, ya + (yb - ya) * s, zc(a, s))]
            face(M['galets'], q, (0, 0, 1), [(x / 3, -y / 3) for x, y, _ in q])
    box(M['galets_mouilles'], XO, yb, XE, yb + 1.4, -3.3, -3.02, sides=False)
    quad(M['mer'], [(XO, -yb - 34, -3.0), (XE, -yb - 34, -3.0), (XE, -yb - 0.5, -3.0), (XO, -yb - 0.5, -3.0)], [(XO / 14, 0), (XE / 14, 0), (XE / 14, 34 / 9), (XO / 14, 34 / 9)])
    for r_, off in ((0.16, 0.55), (0.1, 1.5), (0.07, 2.6)):     # lisérés d'écume
        prev = None
        for x in np.arange(XO, XE + 0.1, 1.3):
            y = yb + off + 0.28 * math.sin(x * 0.42 + off * 3) + 0.14 * math.sin(x * 1.31)
            if prev:
                face(M['ecume'], [(prev[0], prev[1] - r_, -2.985), (x, y - r_, -2.985), (x, y + r_ * 0.6, -2.985), (prev[0], prev[1] + r_ * 0.6, -2.985)], (0, 0, 1))
            prev = (x, y)
    sols.append({'nom': 'plage', 'poly': rect(0, ya, W_M, H_M), 'h': -2.5})

    # ---- front bâti
    immeuble(M, 28.5, 44.0, 12.6, 'facade_a', 'corps_a', 4, 5)
    store(M, 29.0, 36.0, 'store_v')
    store(M, 36.6, 43.5, 'store_v')
    enseigne(M, 'ens_a', 32.2, 40.2, 3.35, 4.1)
    palais(M, 45.0, 69.0, lum)
    immeuble(M, 70.0, 87.0, 13.4, 'facade_b', 'corps_b', 4, 6)
    store(M, 70.5, 78.2, 'store_r')
    store(M, 78.8, 86.5, 'store_b')
    enseigne(M, 'ens_b', 74.5, 82.5, 3.4, 4.1)
    immeuble(M, 98.5, 114.0, 14.6, 'facade_c', 'corps_c', 5, 5)
    enseigne(M, 'ens_c', 99.4, 103.6, 3.3, 3.9)
    immeuble(M, 114.5, XE, 12.0, 'facade_a', 'corps_a', 4, 5)
    immeuble(M, XO, -8.5, 12.8, 'facade_b', 'corps_b', 4, 6)
    immeuble(M, -8.0, 3.5, 14.0, 'facade_c', 'corps_c', 5, 4, u=0.8)
    for (x0, x1) in ((28.8, 43.7), (70.3, 86.7)):
        box(M['vitrine'], x0, FAC, x1, FAC + 0.03, TZ + 0.3, 2.6)
        for x in np.arange(x0, x1 + 0.1, (x1 - x0) / 8):
            box(M['fonte'], x - 0.05, FAC, x + 0.05, FAC + 0.06, TZ, 2.75)
        lum.append({'type': 'chaud', 'x': (x0 + x1) / 2, 'y': FAC + 2.4, 'h': 2.5, 'i': 2.2})
    porche(M, lum)

    # ---- terre-plein : palmiers, haies, fleurs
    for i, x in enumerate(np.arange(-22, XE - 3, 7.6)):
        if any(a - 1 < x < b + 1 for a, b in passages):
            continue
        palmier(M, x, 24.0, TZ, rnd.uniform(5.6, 7.4), rnd)
    for x in np.arange(-24, XE - 4, 7.6):
        c = x + 1.9
        if any(a - 2.4 < c < b + 2.4 for a, b in passages):
            continue
        rbox(M['haie'], (c, 24.0), (1, 0), 1.45, 0.55, TZ, TZ + 0.75, r=0.25, b=0.18, seg=3)
        for _ in range(9):
            u, v = rnd.uniform(-0.5, 0.5), rnd.uniform(-0.6, 0.6)
            sphere(M[rnd.choice(['fleurs', 'haie', 'fleurs_j'])], (c + 2.2 + u, 24.0 + v, TZ + 0.12), rnd.uniform(0.12, 0.2), nu=7, nv=5, sz=0.9)
    # palmiers en bac devant le palais
    for x in (46.2, 67.8):
        rbox(M['pierre'], (x, 9.0), (1, 0), 0.55, 0.55, TZ, TZ + 0.65, r=0.06, b=0.05, seg=2)
        palmier(M, x, 9.0, TZ + 0.6, 2.6, rnd, n=11, L=1.5)

    # ---- candélabres (les premiers de la liste éclairent vraiment la scène en 3D)
    posts = [x for x in np.arange(-20.0, XE - 4, 11.5)]
    dedans = [x for x in posts if 0 < x < W_M]
    ordre = dedans[1::2] + dedans[0::2]
    for x in ordre:
        candelabre(M, x, 36.35, TZ, lum)
    for x in posts:
        if x not in dedans:
            candelabre(M, x, 36.35, TZ)
        if not any(a - 1 < x + 5.7 < b + 1 for a, b in passages):
            candelabre(M, x + 5.7, 14.0, TZ, h=6.2)
    for a, b in zip(dedans, dedans[1:]):             # guirlandes de la fête, une partie arrachée
        if a in (dedans[2], dedans[5]):
            prev = (a, 36.35, TZ + 5.6)
            for k in range(1, 9):
                q = (a + 0.7 * k, 36.6 + 0.5 * math.sin(k), max(TZ + 0.05, TZ + 5.6 - 0.95 * k))
                tube(M['cable'], prev, q, 0.007, n=3, caps=False)
                sphere(M['ampoule' + str(k % 3)], q, 0.05, nu=6, nv=5)
                prev = q
            continue
        guirlande(M, (a, 36.35, TZ + 5.6), (b, 36.35, TZ + 5.6))

    # ---- promenade : pergolas, carrousel, kiosque, stands
    pergola(M, 8.5, 20.5, 40.9, 43.4, TZ)
    pergola(M, 37.5, 49.5, 40.9, 43.4, TZ)
    lum.append({'type': 'guirlande', 'x': 43.5, 'y': 42.0, 'h': 2.7})
    carrousel(M, *CARROUSEL, TZ, lum)
    kiosque(M, *KIOSQUE, TZ, lum)
    # stand de glaces
    rbox(M['rose'], (59.6, 43.0), (1, 0), 1.25, 0.8, TZ, TZ + 1.05, r=0.08, b=0.04, seg=2)
    for (u, v) in ((-1.15, -0.7), (1.15, -0.7), (1.15, 0.7), (-1.15, 0.7)):
        tube(M['blanc'], (59.6 + u, 43.0 + v, TZ + 1.0), (59.6 + u, 43.0 + v, TZ + 2.3), 0.03, n=6)
    box(M['store_r'], 58.2, 42.0, 61.0, 44.0, TZ + 2.3, TZ + 2.42, uv=1.6, bottom=True)
    box(M['noir'], 58.5, 42.12, 60.7, 42.16, TZ + 2.42, TZ + 2.86)
    affiche_sud(M['ens_g'], 58.5, 60.7, TZ + 2.44, TZ + 2.84, 43.95)
    box(M['ens_g'], 58.5, 43.9, 60.7, 43.94, TZ + 2.42, TZ + 2.86)
    lum.append({'type': 'guirlande', 'x': 59.6, 'y': 42.2, 'h': 2.6, 'i': 0.8})
    for (bas, haut) in ESCALIERS[1:]:                # portique de la plage privée, au droit de l'escalier
        for x in (haut - 0.05, haut + 2.05):
            rbox(M['blanc'], (x, 44.75), (1, 0), 0.12, 0.12, TZ, TZ + 2.7, r=0.02, b=0.02, seg=1)
        box(M['blanc'], haut - 0.4, 44.66, haut + 2.4, 44.84, TZ + 2.55, TZ + 3.1, bottom=True)
        affiche_sud(M['ens_p'], haut - 0.35, haut + 2.35, TZ + 2.6, TZ + 3.05, 44.85)
    # bancs et chaises bleues face à la mer
    for x in (5.6, 25.0, 34.0, 62.2, 72.4, 84.0, 91.0, 100.0):
        for k in range(rnd.randint(2, 4)):
            if rnd.random() < 0.7:
                chaise(M, x + k * 0.75, 44.0, TZ, math.pi / 2 + rnd.uniform(-0.2, 0.2))
    for (x, y) in ((22.4, 38.2), (27.6, 41.0), (29.8, 37.6), (33.0, 40.2), (52.8, 38.8), (54.4, 41.6), (56.0, 37.4), (62.4, 37.6), (72.2, 38.0), (31.4, 42.4), (15.0, 37.6), (6.6, 39.6)):
        chaise(M, x, y, TZ, rnd.uniform(0, 6.28), couchee=True)

    # ---- terrasses des cafés
    for (x0, x1, m) in ((29.6, 43.2, 'toile_creme'), (71.2, 86.2, 'toile_rouge')):
        k = 0
        for x in np.arange(x0 + 0.9, x1 - 0.5, 2.55):
            for y in (10.6, 12.9):
                k += 1
                jx, jy = x + rnd.uniform(-0.25, 0.25), y + rnd.uniform(-0.2, 0.2)
                bas = rnd.random() < 0.38
                table(M, jx, jy, TZ, bas, rnd.uniform(0, 6.28))
                for s in range(2):
                    a = rnd.uniform(0, 6.28)
                    if bas or rnd.random() < 0.4:
                        chaise(M, jx + 0.85 * math.cos(a), jy + 0.6 * math.sin(a), TZ, a, 'rotin', couchee=True)
                    else:
                        chaise(M, jx + 0.62 * (1 if s else -1), jy, TZ, math.pi if s else 0, 'rotin')
        for x in np.arange(x0 + 2.2, x1 - 1, 5.1):
            parasol(M, x, 11.75, TZ, ferme=True, mat='toile_rouge' if m == 'toile_creme' else 'toile_bleue')
        for x in np.arange(x0 - 0.4, x1 + 0.6, 2.6):     # bacs à plantes en limite de terrasse
            if rnd.random() < 0.7:
                rbox(M['fonte'], (x, 13.95), (1, 0), 0.6, 0.18, TZ, TZ + 0.45, r=0.03, b=0.02, seg=1)
                rbox(M['haie'], (x, 13.95), (1, 0), 0.55, 0.16, TZ + 0.42, TZ + 0.75, r=0.12, b=0.1, seg=2)

    # ---- traces du camion : de la promenade vers la chaussée, en contournant la pergola
    chemin = [(-20, 39.4), (4, 39.0), (18, 38.6), (30, 39.6), (34, 38.2), (42, 36.8), (52, 37.2), (58, 38.6), (62.4, 35.4), (70, 33.2), (78, 32.6), (83, 34.6)]
    pts = []
    for (a, b) in zip(chemin, chemin[1:]):
        for t in np.linspace(0, 1, 7)[:-1]:
            s = t * t * (3 - 2 * t)
            pts.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * s))
    for (a, b) in zip(pts, pts[1:]):
        if rnd.random() < 0.3:
            continue
        for d in (-0.95, 0.95):
            z = lambda y: (TZ if y > PISTE[0] else 0.0) + 0.009
            if (a[1] + d - PISTE[0]) * (b[1] + d - PISTE[0]) < 0 or min(abs(a[1] + d - PISTE[0]), abs(b[1] + d - PISTE[0])) < 0.35:
                continue
            face(M['trace'], [(a[0], a[1] + d - 0.13, z(a[1] + d)), (b[0], b[1] + d - 0.13, z(b[1] + d)), (b[0], b[1] + d + 0.13, z(b[1] + d)), (a[0], a[1] + d + 0.13, z(a[1] + d))], (0, 0, 1))
    camion(M, *CAMION, 0.06, rnd)
    rubalise(M, [(80.8, 31.0), (80.8, 38.4)], 0.02)
    rubalise(M, [(98.6, 26.5), (98.6, 31.6)], 0.0)
    rubalise(M, [(98.6, 36.8), (98.6, 44.0)], TZ)

    # ---- barrières de la fête, renversées sur le trajet
    for (x, y, a, c) in ((3.4, 37.4, 1.4, 0), (3.6, 40.0, 1.5, 0), (3.2, 42.6, 1.6, 0), (12.6, 38.6, 0.5, 1), (24.6, 39.6, 1.1, 1), (31.6, 38.4, -0.4, 1), (36.0, 39.4, 0.8, 1),
                         (53.6, 36.8, 0.2, 1), (57.4, 40.4, -0.9, 1), (71.9, 36.6, 0.4, 1), (28.0, 32.6, 0.05, 0), (30.2, 32.6, -0.05, 0), (44.2, 32.8, 0.0, 0), (46.4, 32.5, 0.3, 1), (50.0, 32.7, 0, 0)):
        barriere(M, x, y, TZ if y > PISTE[0] else 0.0, a, bool(c))

    # ---- poussettes, vélos, jouets
    for (x, y, a, m, r) in ((17.0, 39.0, 0.6, 'toile_bleue', 1), (28.8, 41.6, 2.2, 'tissu_gris', 0), (35.4, 42.6, 0.3, 'toile_rouge', 1), (52.2, 40.2, 4.0, 'tissu_noir', 0),
                            (61.6, 40.6, 1.0, 'rose', 0), (72.4, 42.2, 5.2, 'toile_bleue', 1), (73.0, 39.4, 2.6, 'tissu_kaki', 0), (40.6, 29.4, 1.2, 'toile_rouge', 1), (82.6, 41.6, 0.4, 'tissu_gris', 0)):
        poussette(M, x, y, TZ if y > PISTE[0] else 0.0, a, m, bool(r))
    for (x, y, a, m, t) in ((22.0, 34.9, 0.3, 'toile_bleue', 1), (39.0, 35.0, 2.6, 'caisse_rouge', 1), (55.2, 34.7, -0.5, 'ballon_j', 0.7), (68.6, 36.0, 0.9, 'rose', 0.65), (12.8, 36.8, 1.9, 'fonte_verte', 1), (48.8, 30.6, 0.2, 'toile_creme', 1)):
        velo(M, x, y, TZ if y > PISTE[0] else 0.0, a, m, t)
    for (x, y, m) in ((19.4, 37.4, 'ballon_r'), (45.2, 39.6, 'ballon_j'), (61.4, 38.8, 'ballon_b'), (70.4, 43.8, 'ballon_r'), (74.4, 37.0, 'ballon_j'), (30.6, 28.6, 'ballon_b'), (64.0, 47.6, 'ballon_r')):
        ballon(M, x, y, (TZ if PISTE[0] < y < PLAGE[0] else -2.55 if y > PLAGE[0] else 0.0), m, 0.1)
    for (x, y) in ((57.2, 42.6), (62.0, 42.0), (71.6, 40.2), (26.4, 38.0)):          # barbes à papa tombées
        tube(M['blanc'], (x, y, TZ + 0.02), (x + 0.28, y + 0.08, TZ + 0.02), 0.006, n=4)
        sphere(M['glace'], (x + 0.36, y + 0.1, TZ + 0.08), 0.1, nu=9, nv=6, sz=0.8)

    # ---- plage : transats, serviettes, parasols fermés, bouée
    for i, x in enumerate(np.arange(58.5, 78.0, 1.9)):
        for y in (47.3, 49.2):
            if rnd.random() < 0.35:
                continue
            zz = zc(x, (y - ya) / (yb - ya)) + 0.02
            box(M['blanc'], x - 0.32, y - 0.55, x + 0.32, y + 0.9, zz + 0.26, zz + 0.31, bottom=True)
            face(M['toile_bleue'], [(x - 0.3, y - 0.95, zz + 0.62), (x + 0.3, y - 0.95, zz + 0.62), (x + 0.3, y - 0.5, zz + 0.32), (x - 0.3, y - 0.5, zz + 0.32)], (0, 0.4, 1))
            box(M['toile_bleue'], x - 0.3, y - 0.52, x + 0.3, y + 0.86, zz + 0.31, zz + 0.35)
            for (u, v) in ((-0.28, -0.4), (0.28, -0.4), (-0.28, 0.8), (0.28, 0.8)):
                tube(M['blanc'], (x + u, y + v, zz - 0.05), (x + u, y + v, zz + 0.27), 0.018, n=5)
        if i % 3 == 1:
            parasol(M, x + 0.95, 48.2, zc(x, 0.53), ferme=True, mat='toile_creme')
    for (x, y, a) in ((8.6, 48.0, 0.3), (15.4, 49.2, -0.2), (30.4, 47.6, 0.1), (33.8, 49.4, 0.5), (39.0, 48.2, -0.4), (44.6, 49.0, 0.2), (86.0, 48.2, 0.2), (92.6, 49.0, -0.3)):
        ca, sa, zz = math.cos(a), math.sin(a), zc(x, (y - ya) / (yb - ya)) + 0.05
        q = [(x + u * ca - v * sa, y + u * sa + v * ca, zz - 0.15 * v / 1.0 * 1.0) for u, v in ((-0.42, 0.85), (0.42, 0.85), (0.42, -0.85), (-0.42, -0.85))]
        face(M['serviette'], q, (0, 0, 1), [(0, 0), (1, 0), (1, 2), (0, 2)])
    # poste de secours de plage
    for (u, v) in ((-0.6, -0.6), (0.6, -0.6), (0.6, 0.6), (-0.6, 0.6)):
        tube(M['blanc'], (82.5 + u, 48.0 + v, -2.8), (82.5 + u * 0.8, 48.0 + v * 0.8, -1.0), 0.05, n=6)
    box(M['caisse_rouge'], 81.8, 47.3, 83.2, 48.7, -1.0, -0.9, bottom=True)
    box(M['blanc'], 81.9, 47.4, 83.1, 47.45, -0.9, -0.2)

    # ---- véhicules de secours : rue ouest et chaussée nord
    vehicule(M, 6.1, 0.3, 'vsav', lum)
    vehicule(M, 4.6, 15.2, 'umh', lum, 90)
    vehicule(M, 14.6, 16.4, 'smur', lum, 90)
    vehicule(M, 22.6, 13.1, 'vsav', lum, 90)
    vehicule(M, 2.6, 27.4, 'police', lum, 60)
    vehicule(M, 101.0, 25.4, 'police', lum, -100)
    vehicule(M, 96.6, -1.0, 'police', lum, 10)

    desordre(M, rnd, zc)
    build_quads()
    lisser()
    importer_vehicules()
    return sols, lum


def palais(M, x0, x1, lum):
    """Palais Art déco : arcades au rez-de-chaussée, grand mur à baies et bas-reliefs au-dessus."""
    h, ha = 15.0, 5.4
    box(M['stuc'], x0, -6, x1, FAC - 1.6, TZ, h - 0.05, uv=4)
    quad(M['palais'], [(x0, -FAC + 0.0, ha), (x1, -FAC, ha), (x1, -FAC, h), (x0, -FAC, h)], [(0, 0.38), (1, 0.38), (1, 1), (0, 1)])
    box(M['stuc'], x0, FAC - 1.62, x1, FAC - 0.01, ha, h, uv=4, bottom=True)
    box(M['pierre'], x0 - 0.15, FAC - 0.5, x1 + 0.15, FAC + 0.35, h, h + 0.35, uv=2, bottom=True)
    box(M['toit'], x0 + 0.5, -5.5, x1 - 0.5, FAC - 0.8, h, h + 0.12, uv=2)
    n = 7
    w = (x1 - x0) / n
    for i in range(n):                               # arcs en plein cintre
        a, b = x0 + i * w, x0 + (i + 1) * w
        c, r = (a + b) / 2, w * 0.36
        base = 3.3
        k = 12
        for j in range(k):
            t0, t1 = math.pi * j / k, math.pi * (j + 1) / k
            p0, p1 = (c + r * math.cos(t0), base + r * math.sin(t0)), (c + r * math.cos(t1), base + r * math.sin(t1))
            face(M['stuc'], [(p0[0], FAC, p0[1]), (p1[0], FAC, p1[1]), (p1[0], FAC, ha), (p0[0], FAC, ha)], (0, 1, 0))
            face(M['pierre'], [(p0[0], FAC, p0[1]), (p1[0], FAC, p1[1]), (p1[0], FAC - 1.6, p1[1]), (p0[0], FAC - 1.6, p0[1])], (-math.cos(t0), 0, -math.sin(t0)))
        for (u, v) in ((a, c - r), (c + r, b)):
            box(M['stuc'], u, FAC - 1.6, v, FAC, TZ, ha, uv=4)
        rbox(M['stuc'], (a, FAC + 0.12), (1, 0), 0.32, 0.18, TZ, h - 0.9, r=0.03, b=0.02, seg=1)
        box(M['vitrine'], c - r, FAC - 1.6, c + r, FAC - 1.57, TZ, base + r * 0.9)
        for q in (-0.33, 0.33):
            box(M['fonte'], c + r * q - 0.03, FAC - 1.57, c + r * q + 0.03, FAC - 1.53, TZ, base + r * 0.8)
        sphere(M['globe_doux'], (c, FAC - 0.8, 3.7), 0.2, nu=9, nv=6)
    rbox(M['stuc'], (x1, FAC + 0.12), (1, 0), 0.32, 0.18, TZ, h - 0.9, r=0.03, b=0.02, seg=1)
    lum.append({'type': 'chaud', 'x': (x0 + x1) / 2, 'y': FAC + 1.8, 'h': 3.4, 'i': 2.2})


def porche(M, lum):
    """Porche à colonnes de l'hôtel ouest (coupé à mi-hauteur, vue en coupe) : le PMA est dessous."""
    x0, x1 = PORCHE
    box(M['bordure'], x0, 0.4, x1, FAC + 0.3, TZ, TZ + 0.12, uv=2)
    box(M['corps_c'], x0 - 0.0, -6, x1, 0.4, TZ, 11.5, uv=5)
    quad(M['facade_c'], [(x0, -0.41, 0.3), (x1, -0.41, 0.3), (x1, -0.41, 11.5), (x0, -0.41, 11.5)], [(0, 0), (0.8, 0), (0.8, 1), (0, 1)])
    box(M['pierre'], x0 - 0.1, 0.2, x1 + 0.1, 0.7, 11.4, 11.7, uv=2, bottom=True)
    box(M['stuc'], x0, 0.4, x0 + 0.35, FAC, TZ, 2.3, uv=4)
    box(M['stuc'], x1 - 0.35, 0.4, x1, FAC, TZ, 2.3, uv=4)
    z = TZ + 0.12
    for i in range(5):
        x = x0 + 0.35 + (x1 - x0 - 0.7) * i / 4
        rbox(M['pierre'], (x, FAC), (1, 0), 0.32, 0.32, z, z + 0.3, r=0.04, b=0.03, seg=2)
        tube(M['stuc'], (x, FAC, z + 0.3), (x, FAC, 2.5), 0.22, n=16, r1=0.2)
        rbox(M['pierre'], (x, FAC), (1, 0), 0.3, 0.3, 2.5, 2.68, r=0.04, b=0.03, seg=2)
    box(M['noir'], 19.6, 0.42, 22.4, 0.5, 1.3, 2.75)
    affiche_sud(M['pma_p'], 19.7, 22.3, 1.35, 2.7, 0.51)
    poste_medical(M, 16.0, 0.9, 26.0, 6.6, z, lum)
    # PRV : rue de l'ouest, juste à côté du porche
    poste_regroupement(M, 8.2, 1.3, 13.8, 6.6, 0.0, lum)
    box(M['blanc'], 9.8, 0.9, 12.2, 0.96, 1.2, 2.5, bottom=True)
    affiche_sud(M['prv_p'], 9.85, 12.15, 1.27, 2.42, 0.97)
    for x in (9.9, 12.1):
        tube(M['alu'], (x, 0.92, 0), (x, 0.92, 2.5), 0.03, n=6)


def desordre(M, rnd, zc):
    """Affaires abandonnées dans la fuite, sur la promenade, la chaussée, les terrasses et la plage."""
    def prom():
        while True:
            x, y = rnd.uniform(3, 98), rnd.uniform(36.6, 44.0)
            if math.hypot(x - CARROUSEL[0], y - CARROUSEL[1]) > 4 and math.hypot(x - KIOSQUE[0], y - KIOSQUE[1]) > 3.4:
                return x, y, TZ + 0.004

    def route():
        while True:
            x, y = rnd.uniform(5, 98), rnd.uniform(26.2, 33.0)
            if not (81 < x < 93 and y > 32):
                return x, y, 0.004

    def terrasse():
        x = rnd.choice([rnd.uniform(29.5, 43.5), rnd.uniform(71, 86.5)])
        return x, rnd.uniform(9.5, 13.6), TZ + 0.004

    def plage():
        x, y = rnd.uniform(6, 96), rnd.uniform(47.2, 50.2)
        return x, y, zc(x, (y - PLAGE[0]) / (PLAGE[1] - PLAGE[0])) + 0.01
    objets_perdus(M, rnd, prom, vestes=16, sacs=22, chaussures=34, telephones=12, papiers=24, gobelets=22, echarpes=5)
    objets_perdus(M, rnd, route, vestes=6, sacs=8, chaussures=16, telephones=5, papiers=16, gobelets=8, echarpes=1)
    objets_perdus(M, rnd, terrasse, vestes=4, sacs=6, chaussures=5, telephones=3, papiers=8, gobelets=10, echarpes=1)
    objets_perdus(M, rnd, plage, vestes=3, sacs=6, chaussures=10, telephones=3, papiers=3, gobelets=6, echarpes=1)


# ---------------------------------------------------------------- scénario
def scenario():
    zones = {
        'promenade_debut': [norm(4.4, PISTE[0] + 0.6, 31.5, PROM[1] - 0.6)],
        'promenade_milieu': [norm(32.5, PISTE[0] + 0.6, 60.5, PROM[1] - 0.6)],
        'carrousel': [norm(61.5, PISTE[0] + 0.6, 82.0, PROM[1] - 0.6)],
        'camion': [norm(92.2, 31.0, 97.6, 39.5)],
        'chaussee': [norm(8.0, RTE_S[0] + 0.5, 79.5, RTE_S[1] - 0.4)],
        'terrasses': [norm(29.2, 9.6, 43.6, 13.7), norm(70.8, 9.6, 86.6, 13.7)],
        'plage': [norm(20.0, 46.0, 57.0, 50.2), norm(57.5, 46.9, 81.0, 50.2)],
    }

    def plus(sc):
        sc['evacuation']['walkTo'] = rel(*PRV)
        sc['mpap']['entrance'] = rel(43.0, 38.0)
        sc['placement'] = 'sol'
        sc['_comment'] = ('Description publique du scénario (aucune donnée clinique). Les fiches et le tri attendu sont chiffrés à part par '
                          'outils/chiffrer.py. Coordonnées des zones : 0..1 du plan, [x, y, largeur, hauteur] ; touche D en jeu pour les afficher. '
                          "Décor : outils/blender/nice.py (inspiré de la Promenade des Anglais, 14 juillet 2016).")
    ecrire_scenario(zones, {}, DEPART, PMA, 5, plus)


PALE, RUE = (240, 238, 232, 215), (225, 225, 230, 205)
LEGENDES = [
    (34.5, 30.2, 'CHAUSSÉE SUD', 32, RUE), (40.0, 18.6, 'CHAUSSÉE NORD', 32, RUE),
    (27.5, 42.6, 'PROMENADE', 40, PALE), (36.0, 48.4, 'PLAGE', 38, (40, 40, 44, 235)),
    (36.3, 12.0, 'CAFÉ', 24, PALE), (78.5, 12.0, 'BRASSERIE', 24, PALE), (57.0, 10.6, 'PALAIS', 30, PALE),
    (21.0, 5.9, 'PMA', 34, (20, 20, 20, 255)), (11.4, 5.9, 'PRV', 34, PALE),
    (10.6, 12.6, 'ARRIVÉE', 24, PALE), (87.0, 37.4, 'CAMION', 26, PALE),
    (24.8, 47.6, 'ESCALIER', 18, (40, 40, 44, 235)), (53.8, 47.6, 'ESCALIER', 18, (40, 40, 44, 235)),
]


if __name__ == '__main__':
    sols, lum = construire()
    generer_nav(DEPART)
    cuisson = cuire(lum, soleil=0.14, ciel=0.06, z=(-2.2, 4.8), force=3.2)
    exporter()
    ecrire_lumieres(sols, lum, {'ciel': 1.9, 'lune': 2.0}, cuisson)
    scenario()
    if '--sans-plan' not in sys.argv:
        rendre_plan(lum, LEGENDES, lune=2.2, ciel=1.4, apercu='--apercu' in sys.argv, echantillons=24)
