"""
Station souterraine du RER en 3D (d'après Saint-Michel – Notre-Dame, ligne B)
=============================================================================
Usage :  python3 outils/blender/metro.py [--sans-plan | --apercu]

Ce qui est repris de la vraie station : une voie par tube, un quai étroit le
long d'une paroi courbe habillée de panneaux crème et bleus, sol de quai sombre
et bordure de pierre, néons suspendus au-dessus du quai, sièges bleus, cloison
à baies et affiches de l'autre côté de la voie, sorties vers deux couloirs
opposés. La rame reprend les cotes du MI 79 : voitures de 26 m, 2,80 m de
large, quatre portes doubles par face, sièges rouges et bleus.
Adapté au jeu : quai élargi à 6 m, voûte et haut de la rame retirés (vue en
coupe), couloirs dessinés au même plan que le quai.

Sorties : modeles/lieux/metro.glb, scenarios/metro/{plan.jpg, lumieres.json,
nav.json, scenario.json}. Repère : plan en mètres, z = 0 au niveau du ballast.
"""
import bpy  # noqa: F401  (doit précéder les autres modules Blender)
import math
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from lieu import *  # noqa: F401,F403
from lumiere import cuire

W_M, H_M = 88.0, 36.0
configurer('metro', W_M, H_M,
           sols={'sol_quai', 'sol_quai_brule', 'pierre_quai', 'podotactile', 'ballast', 'traverse', 'sol_voiture', 'sol_brule',
                 'sol_couloir', 'marche', 'escalator', 'beton', 'bache_pma', 'bache_verte', 'bois_secours'})

# ---------------------------------------------------------------- disposition
QZ = 1.10                       # dessus du quai
VZ = 1.15                       # plancher des voitures
HZ = 3.50                       # couloirs
XA, XB = 8.0, 74.0              # quais (d'un bout à l'autre)
TUN_E, TUN_O = 78.0, 4.0        # têtes de tunnel
MUR_N = 12.5                    # paroi du quai 1
QN = (12.5, 18.5)               # quai 1
V1 = 20.02                      # axe de la voie 1 (la rame)
CLOISON = (22.9, 23.3)          # cloison à baies entre les deux tubes
V2 = 25.4                       # axe de la voie 2
QS = (27.5, 32.0)               # quai 2
MUR_S = 32.0
COUL = (1.6, 7.8)               # couloirs piétons (ouest et est)
ESC = [(21.0, 'ouest'), (55.0, 'est')]      # x de départ des escaliers (2,4 m) ; escalator à côté (1 m)
ESC_Y = (12.2, 8.0)
CAR_Y = (18.62, 21.42)
VOITURES = dict(tete=(10.0, 36.0), epicentre=(36.4, 62.2), arriere=(62.6, 88.0))
BOMBE = (54.0, 20.6)
BAIES = [(5.4, 8.4), (20.0, 22.0), (30.0, 32.0), (39.2, 41.6), (50.0, 52.0), (60.0, 62.0), (69.0, 71.0)]
DEPART = (19.4, 5.2)                         # en haut de l'escalier : les valides passent devant l'équipe puis continuent vers le PRV
PMA = (13.2, 4.9)
PRV = (5.4, 4.9)                             # juste à côté du PMA, au bout du couloir ouest


# ---------------------------------------------------------------- textures
def tex_ballast():
    S = 1024
    r = random.Random(8)
    img = Image.new('RGB', (S, S), (22, 20, 19))
    d = ImageDraw.Draw(img)
    for _ in range(9000):
        x, y, a, b = r.randint(-10, S), r.randint(-10, S), r.randint(9, 22), r.randint(7, 17)
        c = r.randint(52, 116)
        for ox in (0, S if x < 24 else 0):
            for oy in (0, S if y < 24 else 0):
                d.ellipse([x + ox, y + oy, x + ox + a, y + oy + b], fill=(c, int(c * 0.93), int(c * 0.86)), outline=(16, 15, 14))
    return save(img.filter(ImageFilter.GaussianBlur(0.8)), 'ballast.jpg')


def tex_paroi(suie=False):
    """Habillage de la paroi : socle bleu, panneaux crème, bandeau bleu (2,4 m de large, du bas vers le haut)."""
    W, H = 512, 768
    img = Image.new('RGB', (W, H), (214, 206, 184))
    d = ImageDraw.Draw(img)
    d.rectangle([0, int(H * 0.78), W, H], fill=(24, 96, 142))
    d.rectangle([0, 0, W, int(H * 0.2)], fill=(30, 104, 150))
    for y in (0.2, 0.49, 0.78):
        d.line([(0, H * y), (W, H * y)], fill=(38, 40, 44), width=7)
    for k, xs in enumerate([(0,), (0, 256), (128, 384), (0,)]):
        y0, y1 = [(0, 0.2), (0.2, 0.49), (0.49, 0.78), (0.78, 1)][k]
        for x in xs:
            d.line([(x, H * y0), (x, H * y1)], fill=(48, 50, 54), width=6)
    a = np.asarray(img, np.float32)
    n = np.asarray(Image.open(tex_noise((0.5, 0.5, 0.5), amp=0.05, name='grain.jpg', seed=21)).resize((W, H)), np.float32) / 127
    a = a * (0.75 + 0.25 * n)
    a[int(H * 0.9):] *= np.linspace(1, 0.62, H - int(H * 0.9))[:, None, None]        # pied encrassé
    if suie:
        r = np.random.default_rng(4)
        m = np.asarray(Image.fromarray((r.random((9, 6)) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC), np.float32) / 255
        m[:, -40:] = m[:, -40:] * np.linspace(1, 0, 40) + m[:, :1] * np.linspace(0, 1, 40)
        a = a * (0.18 + 0.42 * m[..., None])
    return save(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)), 'paroi_suie.jpg' if suie else 'paroi.jpg')


def tex_faience():
    """Petits carreaux blancs biseautés des couloirs."""
    S = 512
    img = Image.new('RGB', (S, S), (150, 148, 140))
    d = ImageDraw.Draw(img)
    r = random.Random(2)
    for j in range(16):
        for i in range(-1, 8):
            x0, y0 = i * 64 + (j % 2) * 32, j * 32
            c = r.randint(222, 240)
            d.rectangle([x0 + 2, y0 + 2, x0 + 62, y0 + 30], fill=(c, c, c - 8))
            d.line([(x0 + 3, y0 + 28), (x0 + 60, y0 + 28)], fill=(186, 186, 178), width=3)
            d.line([(x0 + 6, y0 + 6), (x0 + 50, y0 + 6)], fill=(250, 250, 246), width=2)
    return save(img, 'faience.jpg')


def tex_sol_couloir():
    S = 512
    img = Image.open(tex_noise((0.40, 0.37, 0.32), amp=0.05, name='coul0.jpg', seed=31))
    d = ImageDraw.Draw(img)
    r = random.Random(6)
    for _ in range(2600):
        x, y, c = r.randint(0, S), r.randint(0, S), r.choice([(70, 66, 60), (150, 142, 128), (52, 48, 46)])
        d.rectangle([x, y, x + 2, y + 2], fill=c)
    for k in range(0, S, 128):
        d.line([(k, 0), (k, S)], fill=(62, 58, 52), width=2)
        d.line([(0, k), (S, k)], fill=(62, 58, 52), width=2)
    return save(img, 'sol_couloir.jpg')


def tex_brule(base, name, trou=True):
    """Sol soufflé : noirci au centre, éclaboussures de suie, qui rejoint la teinte du sol sur les bords."""
    W, H = 768, 384
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    r = np.random.default_rng(9)
    m = np.asarray(Image.fromarray((r.random((10, 20)) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC), np.float32) / 255
    dist = np.hypot((xx / W - 0.5) * 2, (yy / H - 0.5) * 2) + (m - 0.5) * 0.45
    k = np.clip(dist, 0, 1) ** 1.3
    bruit = np.asarray(Image.open(tex_noise(base, amp=0.09, name='b_' + name, seed=33)).resize((W, H)), np.float32)
    k = np.clip(k * 1.5, 0, 1)
    a = bruit * k[..., None] + np.array([9, 8, 7], np.float32) * (1 - k[..., None])
    if trou:
        a[dist < 0.12] = (2, 2, 2)
    return save(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)), name)


def tex_reclames():
    """Quatre affiches imaginaires 4 × 3 (atlas 2 × 2)."""
    W, H = 512, 384
    img = Image.new('RGB', (2 * W, 2 * H))
    d = ImageDraw.Draw(img)
    f = lambda s: ImageFont.truetype(FONTE, s)

    def titre(x0, y0, t, s, c, yy):
        ft = f(s)
        d.text((x0 + W / 2 - d.textlength(t, font=ft) / 2, y0 + yy), t, font=ft, fill=c)
    # plage
    d.rectangle([0, 0, W, H], fill=(94, 176, 214))
    d.rectangle([0, 200, W, 300], fill=(28, 108, 158))
    d.rectangle([0, 290, W, H], fill=(232, 204, 142))
    d.ellipse([370, 40, 450, 120], fill=(252, 226, 120))
    d.pieslice([70, 190, 250, 370], 180, 360, fill=(206, 60, 48))
    d.pieslice([115, 190, 205, 370], 180, 360, fill=(246, 240, 226))
    d.line([(160, 280), (160, 360)], fill=(90, 60, 40), width=6)
    titre(0, 0, 'ÉTÉ BLEU', 60, (255, 255, 255), 26)
    # café
    x0 = W
    d.rectangle([x0, 0, x0 + W, H], fill=(58, 34, 24))
    d.ellipse([x0 + 130, 150, x0 + 380, 340], fill=(238, 230, 214))
    d.ellipse([x0 + 160, 170, x0 + 350, 290], fill=(96, 56, 30))
    d.arc([x0 + 350, 190, x0 + 430, 280], 260, 100, fill=(238, 230, 214), width=16)
    titre(x0, 0, 'CAFÉ DU PONT', 52, (240, 196, 120), 40)
    # cinéma
    y0 = H
    d.rectangle([0, y0, W, y0 + H], fill=(16, 20, 52))
    d.ellipse([300, y0 + 40, 430, y0 + 170], fill=(236, 232, 206))
    r = random.Random(3)
    for _ in range(40):
        x, y = r.randint(0, W), r.randint(0, 260)
        d.ellipse([x, y0 + y, x + 5, y0 + y + 5], fill=(236, 214, 120))
    d.polygon([(0, y0 + H), (0, y0 + 270), (120, y0 + 220), (260, y0 + 290), (400, y0 + 210), (W, y0 + 280), (W, y0 + H)], fill=(6, 8, 22))
    titre(0, y0, 'LA NUIT DES LUCIOLES', 38, (246, 236, 180), 306)
    # théâtre
    d.rectangle([x0, y0, x0 + W, y0 + H], fill=(226, 172, 44))
    for k in range(6):
        d.polygon([(x0 + k * 90 - 30, y0), (x0 + k * 90 + 20, y0), (x0 + k * 90 - 30, y0 + H), (x0 + k * 90 - 80, y0 + H)], fill=(206, 48, 40))
    d.rectangle([x0 + 40, y0 + 120, x0 + W - 40, y0 + 270], fill=(250, 244, 228))
    titre(x0, y0, 'LE GRAND BAZAR', 44, (30, 26, 30), 145)
    titre(x0, y0, 'comédie en trois actes', 26, (120, 40, 36), 212)
    for a in range(2):
        for b in range(2):
            d.rectangle([a * W + 2, b * H + 2, a * W + W - 3, b * H + H - 3], outline=(240, 240, 236), width=8)
    return save(img, 'reclames.jpg')


def tex_plan_reseau():
    """Plan de réseau stylisé et tableau des horaires (illisibles, imaginaires)."""
    S = 512
    img = Image.new('RGB', (S, S), (240, 240, 234))
    d = ImageDraw.Draw(img)
    r = random.Random(12)
    for c in [(200, 40, 40), (30, 90, 170), (60, 140, 70), (230, 160, 30), (120, 60, 140), (20, 150, 160)]:
        x, y = r.randint(20, 120), r.randint(60, 440)
        pts = [(x, y)]
        for _ in range(6):
            x += r.randint(40, 90)
            y = min(470, max(50, y + r.choice([-70, 0, 0, 60])))
            pts.append((x, y))
        d.line(pts, fill=c, width=9, joint='curve')
        for p in pts:
            d.ellipse([p[0] - 7, p[1] - 7, p[0] + 7, p[1] + 7], fill=(255, 255, 255), outline=c, width=3)
    d.rectangle([0, 0, S, 34], fill=(24, 60, 120))
    return save(img, 'plan_reseau.jpg')


# ---------------------------------------------------------------- petites formes


PROFIL = [(12.50, QZ), (12.36, 1.75), (12.28, 2.45), (12.30, 3.15), (12.42, 3.8), (12.66, 4.4)]
PROFIL_L = [0.0]
for _a, _b in zip(PROFIL, PROFIL[1:]):
    PROFIL_L.append(PROFIL_L[-1] + math.hypot(_b[0] - _a[0], _b[1] - _a[1]))


def paroi(M, x0, x1, brule=(47.0, 61.0)):
    """Paroi courbe du quai, de x0 à x1 (face au sud), noircie près de l'explosion."""
    n = max(1, round((x1 - x0) / 1.2))
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        m = M['paroi_suie'] if a >= brule[0] and b <= brule[1] else M['paroi']
        for j in range(len(PROFIL) - 1):
            (ya, za), (yb, zb) = PROFIL[j], PROFIL[j + 1]
            va, vb = PROFIL_L[j] / PROFIL_L[-1], PROFIL_L[j + 1] / PROFIL_L[-1]
            quad(m, [(a, -ya, za), (b, -ya, za), (b, -yb, zb), (a, -yb, zb)], [(a / 2.4, va), (b / 2.4, va), (b / 2.4, vb), (a / 2.4, vb)])
    ym, zm = PROFIL[-1]
    box(M['alu'], x0, ym - 0.5, x1, ym + 0.04, zm, zm + 0.05)       # cornière du haut


def banquette(M, x, y, z, sens, coul, large=0.92, renverse=False):
    """Deux places côte à côte (profondes le long de x) ; sens ±1 : vers l'est ou l'ouest."""
    if renverse:
        rbox(M[coul], (x, y), (0.9, 0.43), 0.45, 0.24, z, z + 0.13, r=0.06, b=0.04, seg=2)
        rbox(M[coul], (x + 0.35, y + 0.5), (0.3, 0.95), 0.44, 0.22, z, z + 0.11, r=0.06, b=0.04, seg=2)
        return
    for v in (-large / 4, large / 4):
        rbox(M[coul], (x, y + v), (sens, 0), 0.23, large / 4 - 0.015, z + 0.3, z + 0.45, r=0.05, b=0.04, bb=0.03, seg=2)
        rbox(M[coul], (x - sens * 0.24, y + v), (sens, 0), 0.05, large / 4 - 0.015, z + 0.4, z + 0.98, r=0.04, b=0.04, seg=2, tilt=-0.16)
    box(M['gris'], x - 0.16, y - large / 2 + 0.08, x + 0.16, y + large / 2 - 0.08, z, z + 0.3)


def voiture(M, x0, x1, rnd, lum, etat='normal', cabine=False, portes_sud=()):
    """Voiture coupée au-dessus de l'appui des fenêtres. Portes ouvertes côté quai (nord)."""
    yn, ys = CAR_Y
    e = 0.07
    ht = VZ + 0.98                                   # coupe
    xi = x0 + (2.6 if cabine else 0.0)               # début du compartiment
    # châssis, plancher
    box(M['noir'], x0 + 0.3, yn + 0.35, x1 - 0.1, ys - 0.35, 0.45, 0.98)
    box(M['gris'], x0 + (1.0 if cabine else 0), yn, x1, ys, 0.95, VZ - 0.02)
    box(M['sol_voiture'], xi, yn - 0.02, x1, ys, VZ - 0.02, VZ, uv=1.6)
    for bx in (x0 + 4.0, x1 - 4.0):                  # bogies et roues
        if bx > W_M - 1:
            continue
        for dx in (-1.1, 1.1):
            for y in (V1 - 0.74, V1 + 0.74):
                tube(M['metal'], (bx + dx, y - 0.06, 0.52), (bx + dx, y + 0.06, 0.52), 0.42, n=14)
        rbox(M['noir'], (bx, V1), (1, 0), 1.7, 1.05, 0.4, 0.8, r=0.1, b=0.05, seg=1)
    L = x1 - x0
    portes = [x0 + L * f for f in ((0.17, 0.385, 0.615, 0.845) if not cabine else (0.2, 0.41, 0.63, 0.855))]
    portes = [p for p in portes if p < W_M - 2]
    soufflee = lambda a, b: etat == 'epicentre' and b > BOMBE[0] - 5.0 and a < BOMBE[0] + 4.6

    def flanc(a, b, y, sens):
        """Bas de caisse entre deux portes : tôle blanche, bandeau bleu, liseré rouge."""
        if b - a < 0.05:
            return
        y0, y1 = (y - e / 2, y + e / 2)
        if soufflee(a, b):
            tole(M['caisse_brulee'], a, b, y, 0.95, ht + 0.25, sens, 0.75 if sens > 0 else 0.55, rnd, nx=max(4, int((b - a) * 2.5)))
            return
        box(M['caisse_blanche'], a, y0, b, y1, 0.75, ht - 0.38)
        box(M['caisse_filet'], a, y0 - 0.004, b, y1 + 0.004, ht - 0.38, ht - 0.33)
        box(M['caisse_bande'], a, y0, b, y1, ht - 0.33, ht)
        box(M['alu'], a, y0 - 0.01, b, y1 + 0.01, ht, ht + 0.025)
        s = -sens                                    # habillage intérieur jaune pâle
        box(M['paroi_jaune'], a, y + s * (e / 2 + 0.004) - 0.004, b, y + s * (e / 2 + 0.004) + 0.004, VZ, ht)

    fin = min(x1, W_M)
    for y, sens in ((yn + e / 2, -1), (ys - e / 2, 1)):
        cur = xi
        for p in portes:
            flanc(cur, p - 0.65, y, sens)
            ouverte = sens < 0 or p in portes_sud
            broken = soufflee(p - 1, p + 1)
            for k in (-1, 1):                        # vantaux : glissés le long de la caisse, ou fermés
                if broken:
                    continue
                c = p + k * (0.98 if ouverte else 0.33)
                yy = y + sens * (0.055 if ouverte else 0)
                box(M['porte_rouge'], c - 0.32, yy - 0.02, c + 0.32, yy + 0.02, VZ - 0.05, ht)
                box(M['alu'], c - 0.32, yy - 0.025, c + 0.32, yy + 0.025, ht, ht + 0.02)
            cur = p + 0.65
        flanc(cur, fin, y, sens)
    # cloisons d'extrémité (bleu foncé), un peu plus hautes
    for x in ([] if cabine else [x0 + 0.05]) + ([x1 - 0.05] if x1 < W_M - 0.5 else []):
        for a, b in ((yn, V1 - 0.45), (V1 + 0.45, ys)):
            box(M['cloison_bleue'], x - 0.05, a, x + 0.05, b, 0.95, ht + 0.35)
        box(M['metal'], x - 0.03, V1 - 0.45, x + 0.03, V1 + 0.45, 0.95, ht + 0.35)
    # sièges, barres
    coul = ['siege_rouge', 'siege_bleu']
    bornes = [xi] + portes + [fin]
    for i, (a, b) in enumerate(zip(bornes, bornes[1:])):
        a2, b2 = a + (0.35 if a == xi else 1.15), b - (0.35 if b == fin else 1.15)
        n = int((b2 - a2) / 1.55 + 0.05)
        for j in range(n):
            c = (a2 + b2) / 2 + (j - (n - 1) / 2) * 1.62
            for s in (-1, 1):
                X, col = c + s * 0.52, coul[(i + j) % 2]
                dist = abs(X - BOMBE[0]) if etat == 'epicentre' else 99
                if dist < 1.8:
                    continue
                banquette(M, X, yn + 0.58, VZ, -s, 'siege_brule' if dist < 4.5 else col, renverse=dist < 3.6)
        if etat != 'epicentre' or abs((a2 + b2) / 2 - BOMBE[0]) > 4:
            for j in range(int((b2 - a2) / 0.6)):    # strapontins relevés, côté voie
                X = a2 + 0.3 + j * 0.6
                rbox(M[coul[i % 2]], (X, ys - 0.17), (1, 0), 0.23, 0.045, VZ + 0.38, VZ + 0.86, r=0.03, b=0.03, bb=0.02, seg=2)
    for p in portes:
        if soufflee(p - 0.6, p + 0.6):
            continue
        for dx in (-1.05, 1.05):
            tube(M['chrome'], (p + dx, yn + 1.14, VZ), (p + dx, yn + 1.14, VZ + 1.95), 0.02, n=8)
        tube(M['chrome'], (p, V1 + 0.25, VZ), (p, V1 + 0.25, VZ + 1.95), 0.02, n=8)
    if cabine:
        # face avant : nez biseauté, pare-brise, phares, attelage
        prof = [(x0 + 0.55, 0.62), (x0 + 0.0, 1.0), (x0 + 0.02, 2.0), (x0 + 0.42, 3.3), (x0 + 0.95, 3.72), (x0 + 2.5, 3.78), (x0 + 2.5, 0.62)]
        prism(M['caisse_blanche'], prof, (0, yn, 0), (1, 0, 0), (0, 0, 1), (0, ys - yn, 0))
        for (a, b) in ((yn + 0.18, V1 - 0.06), (V1 + 0.06, ys - 0.18)):
            face(M['pare_brise'], [(x0 + 0.03, a, 2.12), (x0 + 0.03, b, 2.12), (x0 + 0.36, b, 3.2), (x0 + 0.36, a, 3.2)], (-1, 0, 0.3))
        face(M['caisse_bande'], [(x0 - 0.012, yn + 0.02, 1.55), (x0 - 0.012, ys - 0.02, 1.55), (x0 - 0.0, ys - 0.02, 2.02), (x0 - 0.0, yn + 0.02, 2.02)], (-1, 0, 0))
        face(M['caisse_filet'], [(x0 - 0.014, yn + 0.02, 1.48), (x0 - 0.014, ys - 0.02, 1.48), (x0 - 0.012, ys - 0.02, 1.55), (x0 - 0.012, yn + 0.02, 1.55)], (-1, 0, 0))
        for y in (yn + 0.42, ys - 0.42):
            tube(M['phare'], (x0 - 0.04, y, 1.24), (x0 + 0.05, y, 1.24), 0.13, n=12)
            tube(M['led_rouge'], (x0 - 0.04, y + (0.3 if y < V1 else -0.3), 1.24), (x0 + 0.05, y + (0.3 if y < V1 else -0.3), 1.24), 0.07, n=10)
        for (y, s) in ((yn - 0.008, -1), (ys + 0.008, 1)):     # vitres latérales de la cabine
            face(M['pare_brise'], [(x0 + 0.9, y, 2.25), (x0 + 1.9, y, 2.25), (x0 + 1.9, y, 3.2), (x0 + 0.9, y, 3.2)], (0, s, 0))
            face(M['caisse_bande'], [(x0 + 0.05, y, 1.8), (x0 + 2.5, y, 1.8), (x0 + 2.5, y, 2.13), (x0 + 0.05, y, 2.13)], (0, s, 0))
        tube(M['metal'], (x0 - 0.35, V1, 0.8), (x0 + 0.5, V1, 0.8), 0.13, n=10)
        lum.append({'type': 'phare', 'x': x0 - 1.0, 'y': V1, 'h': 1.4})


def escalier(M, x0, x1, mat, n=14):
    """Volée droite vers le nord, du quai au couloir."""
    ya, yb = ESC_Y
    run = (ya - yb) / n
    for i in range(n):
        z = QZ + (i + 1) * (HZ - QZ) / n
        box(M[mat], x0, yb, x1, ya - i * run, z - 0.2 if i else 0, z, uv=1.5)
        box(M['nez_marche'], x0, ya - i * run - 0.05, x1, ya - i * run + 0.004, z - 0.02, z + 0.003)


# ---------------------------------------------------------------- construction
def construire():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rnd = random.Random(25)
    M = materiaux_communs()
    N = lambda c, n, s, a=0.08: tex_noise(c, amp=a, name=n, seed=s)
    M.update(
        roche=material('roche', tex=N((0.06, 0.06, 0.068), 'roche.jpg', 1), rough=1.0),
        beton=material('beton', tex=N((0.27, 0.265, 0.25), 'beton_m.jpg', 2), rough=0.95),
        beton_mur=material('beton_mur', tex=N((0.27, 0.262, 0.25), 'beton_mur.jpg', 3, 0.12), rough=0.95),
        sol_quai=material('sol_quai', tex=N((0.19, 0.19, 0.2), 'sol_quai.jpg', 4, 0.09), rough=0.7),
        sol_quai_brule=material('sol_quai_brule', tex=tex_brule((0.19, 0.19, 0.2), 'quai_brule.jpg', trou=False), rough=0.95),
        pierre=material('pierre_quai', tex=N((0.56, 0.52, 0.44), 'pierre_quai.jpg', 5), rough=0.8),
        podo=material('podotactile', tex=N((0.36, 0.35, 0.32), 'podo.jpg', 6), rough=0.8),
        ballast=material('ballast', tex=tex_ballast(), rough=1.0),
        traverse=material('traverse', tex=N((0.31, 0.29, 0.265), 'traverse.jpg', 7, 0.12), rough=1.0),
        rail=material('rail', (0.55, 0.5, 0.45), rough=0.4, metal=0.35),
        paroi=material('paroi', tex=tex_paroi(), rough=0.35),
        paroi_suie=material('paroi_suie', tex=tex_paroi(True), rough=0.9),
        faience=material('faience', tex=tex_faience(), rough=0.25),
        sol_couloir=material('sol_couloir', tex=tex_sol_couloir(), rough=0.6),
        marche=material('marche', tex=N((0.33, 0.32, 0.30), 'marche.jpg', 9), rough=0.8),
        nez_marche=material('nez_marche', (0.8, 0.68, 0.2), rough=0.7),
        escalator=material('escalator', (0.2, 0.2, 0.21), rough=0.45, metal=0.7),
        sol_voiture=material('sol_voiture', tex=N((0.24, 0.235, 0.22), 'sol_voiture.jpg', 10, 0.06), rough=0.7),
        sol_brule=material('sol_brule', tex=tex_brule((0.24, 0.235, 0.22), 'voiture_brulee.jpg'), rough=1.0),
        caisse_blanche=material('caisse_blanche', (0.66, 0.67, 0.68), rough=0.35, metal=0.2),
        caisse_bande=material('caisse_bande', (0.03, 0.11, 0.33), rough=0.35, metal=0.2),
        caisse_filet=material('caisse_filet', (0.62, 0.04, 0.05), rough=0.4),
        caisse_brulee=material('caisse_brulee', tex=N((0.13, 0.12, 0.115), 'caisse_brulee.jpg', 13, 0.3), rough=0.8, metal=0.3),
        paroi_jaune=material('paroi_jaune', (0.62, 0.52, 0.26), rough=0.6),
        cloison_bleue=material('cloison_bleue', (0.03, 0.06, 0.18), rough=0.5),
        porte_rouge=material('porte_rouge', (0.55, 0.05, 0.05), rough=0.35, metal=0.2),
        siege_rouge=material('siege_rouge', (0.45, 0.04, 0.05), rough=0.5),
        siege_bleu=material('siege_bleu', (0.04, 0.12, 0.38), rough=0.5),
        siege_brule=material('siege_brule', (0.05, 0.042, 0.04), rough=1.0),
        pare_brise=material('pare_brise', (0.02, 0.03, 0.04), rough=0.08, metal=0.5),
        phare=material('phare', (1, 1, 0.9), emit=(1.0, 0.95, 0.8), strength=6.0),
        led_rouge=material('led_rouge', (1.0, 0.1, 0.05), emit=(1.0, 0.1, 0.05), strength=3.0),
        tube_rouge=material('tube_rouge', (1.0, 0.1, 0.06), emit=(1.0, 0.07, 0.04), strength=7.0),
        neon_mort=material('neon_mort', (0.6, 0.62, 0.62), rough=0.3),
        neon=material('neon', (1, 1, 1), emit=(0.85, 0.95, 1.0), strength=6.0),
        banc_bleu=material('banc_bleu', (0.03, 0.12, 0.42), rough=0.35, metal=0.3),
        reclames=material('reclames', tex=tex_reclames(), rough=0.4),
        cadre=material('cadre_affiche', (0.35, 0.36, 0.38), rough=0.35, metal=0.8),
        plan=material('plan_reseau', tex=tex_plan_reseau(), rough=0.5),
        nom=material('nom_station', tex=tex_panneau(['SAINT-MICHEL'], 1024, 160, (18, 52, 128), (255, 255, 255), 'nom.png', [104]), rough=0.4),
        sortie_h=material('panneau_sortie', tex=tex_panneau(['Sortie'], 512, 128, (18, 52, 128), (255, 255, 255), 'p_sortie.png', [76], 'haut'), rough=0.4),
        corres_g=material('panneau_corres', tex=tex_panneau(['Correspondance'], 768, 128, (235, 235, 230), (18, 52, 128), 'p_corres.png', [66], 'gauche'), rough=0.4),
        pma_p=material('panneau_pma', tex=tex_panneau(['PMA', 'Poste médical avancé'], 512, 256, (240, 240, 236), (190, 24, 20), 'p_pma.png', [120, 38]), rough=0.5),
        prv_p=material('panneau_prv', tex=tex_panneau(['PRV', 'Point de regroupement des victimes'], 512, 256, (240, 240, 236), (18, 110, 60), 'p_prv.png', [120, 26]), rough=0.5),
        horaires=material('horaires', tex=tex_panneau(['1  .............  à quai', '2  .............  00', '3  .............  08'], 640, 256, (14, 14, 16), (240, 150, 30), 'horaires.png', [38, 38, 38]),
                          emit=(1, 1, 1), strength=0.5),
        baes=material('baes_sortie', tex=tex_lettres('SORTIE', 256, 96, (255, 255, 255), (20, 150, 60), name='sortie.png'), emit=(1, 1, 1), strength=3.0),
        rideau_fer=material('rideau_fer', (0.28, 0.29, 0.31), rough=0.4, metal=0.8),
        guichet=material('guichet', (0.18, 0.3, 0.42), rough=0.5),
        ecran=material('ecran', (0.1, 0.3, 0.4), emit=(0.2, 0.6, 0.8), strength=1.2),
        verre=material('verre_brise', (0.35, 0.5, 0.52), rough=0.08, metal=0.4),
        platre=material('platras', (0.42, 0.4, 0.37), rough=1.0),
        cable=material('cable', (0.015, 0.015, 0.015), rough=0.6),
        bois=material('bois_secours', (0.55, 0.36, 0.16), rough=0.8),
        ruban=material('rubalise', tex=tex_panneau(['//////////'], 256, 32, (240, 240, 236), (200, 24, 20), 'rubalise.png', [34]), rough=0.6),
    )
    lum, sols = [], []

    # ---- terrain autour (la station est creusée dans la masse)
    R = M['roche']
    haut_n, haut_s = 4.40, 1.62
    box(R, 0, 0, W_M, COUL[0], 0, 6.1, uv=5)                                  # au nord des couloirs
    box(R, 0, COUL[0], 2.0, COUL[1], 0, haut_n, uv=5)
    box(R, 86.0, COUL[0], W_M, COUL[1], 0, haut_n, uv=5)
    cages = [(x - 0.15, x + 3.75) for x, _ in ESC]                            # escalier + escalator
    cur = 0.0
    for a, b in cages + [(W_M, W_M)]:                                         # entre couloirs et quai, sauf les cages d'escalier
        box(R, cur, COUL[1], a, 12.3, 0, haut_n, uv=5)
        cur = b
    box(R, 0, 12.3, TUN_O, 18.1, 0, haut_n, uv=5)                             # masses des tunnels
    box(R, TUN_E, 12.3, W_M, 18.1, 0, haut_n, uv=5)
    box(R, 0, 28.2, TUN_O, H_M, 0, haut_s, uv=5)
    box(R, TUN_E, 28.2, W_M, H_M, 0, haut_s, uv=5)
    box(R, TUN_O, MUR_S + 0.3, TUN_E, H_M, 0, haut_s, uv=5)

    # ---- voies : ballast, traverses, rails
    box(M['ballast'], 0, 18.1, W_M, 28.2, -0.05, 0.0, uv=3, sides=False)
    for vy in (V1, V2):
        for x in np.arange(0.35, W_M, 0.62):
            if vy == V1 and VOITURES['tete'][0] + 1 < x < 87:
                continue                                                      # sous la rame : invisible
            box(M['traverse'], x - 0.12, vy - 1.2, x + 0.12, vy + 1.2, 0, 0.035, uv=2)
        for y in (vy - 0.72, vy + 0.72):
            box(M['rail'], 0, y - 0.035, W_M, y + 0.035, 0, 0.11)
    # bouts de quai : plateformes de service en contrebas
    for (x0, x1) in ((TUN_O, XA), (XB, TUN_E)):
        box(M['beton'], x0, 12.3, x1, 18.1, -0.05, 0.03, uv=3)
        box(M['beton'], x0, 28.2, x1, MUR_S, -0.05, 0.03, uv=3)
    # caniveau à câbles le long de la voie 2
    for k, z in enumerate((0.55, 0.72, 0.89)):
        tube(M['cable'], (XA, QS[0] + 0.02 - 0.03, z), (XB, QS[0] + 0.02 - 0.03, z), 0.028, n=5)

    # ---- quais
    for (y0, y1, bord) in ((QN[0], QN[1], 1), (QS[0], QS[1], -1)):
        nez = y1 if bord > 0 else y0
        box(M['beton_mur'], XA, y0 + (0 if bord > 0 else 0.12), XB, y1 - (0.12 if bord > 0 else 0), 0, QZ - 0.12, uv=2.5)
        a, b = (y0 - 0.2, nez - 0.48) if bord > 0 else (nez + 0.48, y1)
        box(M['sol_quai'], XA, a, XB, b, QZ - 0.12, QZ, uv=3)
        box(M['pierre'], XA, min(nez, nez - bord * 0.48), XB, max(nez, nez - bord * 0.48), QZ - 0.12, QZ, uv=1.5)
        c = nez - bord * 0.75
        box(M['podo'], XA, c - 0.2, XB, c + 0.2, QZ, QZ + 0.008, uv=1)
        for x in np.arange(XA + 0.1, XB, 0.2):                                # plots de la bande d'éveil
            for dy in (-0.12, 0, 0.12):
                box(M['podo'], x, c + dy - 0.02, x + 0.04, c + dy + 0.02, QZ + 0.008, QZ + 0.014, sides=False)
    # escaliers de service aux bouts des quais (5 marches de 22 cm)
    for (x, s) in ((XA, -1), (XB, 1)):
        for (y0, y1) in ((15.9, 17.9), (28.4, 30.4)):
            for i in range(4):
                a, b = x + s * i * 0.32, x + s * (i + 1) * 0.32
                box(M['marche'], min(a, b), y0, max(a, b), y1, 0, QZ - (i + 1) * 0.22, uv=1.5)
            tube(M['alu'], (x, y0, QZ + 0.95), (x + s * 1.3, y0, 1.0), 0.022, n=7)
            tube(M['alu'], (x + s * 1.3, y0, 0), (x + s * 1.3, y0, 1.0), 0.022, n=7)
            tube(M['alu'], (x, y0, QZ), (x, y0, QZ + 0.95), 0.022, n=7)

    # ---- paroi courbe du quai 1, percée par les deux escaliers
    cur = XA
    for a, b in cages + [(XB, XB)]:
        paroi(M, cur, a)
        cur = b
    for a, b in cages:                                                        # tableaux des baies et bandeau
        for x in (a, b):
            box(M['banc_bleu'], x - 0.09, 12.2, x + 0.09, 12.62, QZ, haut_n + 0.1)
        box(M['banc_bleu'], a, 12.3, b, 12.6, 4.05, haut_n + 0.1)
        affiche_sud(M['sortie_h'], (a + b) / 2 - 1.0, (a + b) / 2 + 1.0, 4.0, 4.5, 12.62)
        box(M['faience'], a - 0.02, COUL[1], a + 0.02, 12.3, QZ, haut_n + 0.02, uv=1.4)      # parois de la cage
        box(M['faience'], b - 0.02, COUL[1], b + 0.02, 12.3, QZ, haut_n + 0.02, uv=1.4)
        lum.append({'type': 'exit', 'x': (a + b) / 2, 'y': 12.9, 'h': 3.9})
        quad(M['baes'], [(a + 0.2, -12.63, 3.62), (a + 0.95, -12.63, 3.62), (a + 0.95, -12.63, 3.92), (a + 0.2, -12.63, 3.92)], [(0, 0), (1, 0), (1, 1), (0, 1)])
    for (x, nom) in ESC:
        escalier(M, x, x + 2.4, 'marche')
        escalier(M, x + 2.6, x + 3.6, 'escalator')
        for xx in (x + 2.45, x + 3.62):                                       # balustrades de l'escalator
            face(M['metal'], [(xx, 12.4, QZ), (xx, 12.4, QZ + 0.95), (xx, 7.9, HZ + 0.95), (xx, 7.9, HZ)], (-1, 0, 0))
            face(M['metal'], [(xx + 0.06, 12.4, QZ), (xx + 0.06, 12.4, QZ + 0.95), (xx + 0.06, 7.9, HZ + 0.95), (xx + 0.06, 7.9, HZ)], (1, 0, 0))
            tube(M['noir'], (xx + 0.03, 12.5, QZ + 0.97), (xx + 0.03, 7.8, HZ + 0.97), 0.045, n=7)
        tube(M['chrome'], (x + 0.08, 12.3, QZ + 0.95), (x + 0.08, 8.0, HZ + 0.95), 0.025, n=8)
        sols.append({'nom': 'escalier ' + nom, 'poly': rect(x, ESC_Y[1], x + 3.6, ESC_Y[0]), 'rampe': {'axe': 'y', 'de': [ESC_Y[0], QZ], 'a': [ESC_Y[1], HZ]}})

    # ---- couloirs piétons
    y0, y1 = COUL
    for a, b in ((2.0, 40.0), (42.0, 86.0)):
        box(M['sol_couloir'], a, y0, b, y1 + 0.2, HZ - 0.1, HZ, uv=2.4)
        box(M['beton_mur'], a, y1 + 0.2, b, y1 + 0.21, 0, HZ - 0.1)
        n = int((b - a) / 2)
        quad(M['faience'], [(a, -y0 - 0.02, HZ), (b, -y0 - 0.02, HZ), (b, -y0 - 0.02, 6.1), (a, -y0 - 0.02, 6.1)], [(a / 1.4, 0), (b / 1.4, 0), (b / 1.4, 2.6 / 1.4), (a / 1.4, 2.6 / 1.4)])
        box(M['banc_bleu'], a, y0, b, y0 + 0.05, HZ, HZ + 0.16)               # plinthe
        box(M['banc_bleu'], a, y0, b, y0 + 0.05, 5.85, 6.1)
        sols.append({'nom': 'couloir', 'poly': rect(a, y0, b, y1 + 0.2), 'h': HZ})
    for x, s in ((2.0, 1), (86.0, -1), (40.0, -1), (42.0, 1)):                # murs de bout
        face(M['faience'], [(x + s * 0.01, y0, HZ), (x + s * 0.01, y1, HZ), (x + s * 0.01, y1, haut_n), (x + s * 0.01, y0, haut_n)], (s, 0, 0),
             [(y0 / 1.4, 0), (y1 / 1.4, 0), (y1 / 1.4, 0.64), (y0 / 1.4, 0.64)])
    box(R, 40.0, COUL[0], 42.0, COUL[1], 0, haut_n + 0.6, uv=5)
    for k in range(9):                                                        # rideau de fer baissé entre les deux couloirs
        for x in (39.95, 42.05):
            box(M['rideau_fer'], x - 0.03, 3.0, x + 0.03, 6.6, HZ + k * 0.17, HZ + k * 0.17 + 0.15)
    parapets = [(2.0, cages[0][0]), (cages[0][1], 40.0), (42.0, cages[1][0]), (cages[1][1], 86.0)]
    for a, b in parapets:
        box(M['faience'], a, y1, b, y1 + 0.12, HZ, haut_n + 0.03, uv=1.4)
        tube(M['chrome'], (a + 0.1, y1 - 0.08, HZ + 0.88), (b - 0.1, y1 - 0.08, HZ + 0.88), 0.022, n=7)
    k = 0
    for x in (19.6, 25.5, 31.0, 36.0, 44.5, 49.5, 61.0, 77.5, 82.0):          # affiches des couloirs
        box(M['cadre'], x - 1.36, y0 + 0.02, x + 1.36, y0 + 0.07, HZ + 0.45, HZ + 2.45)
        affiche_sud(M['reclames'], x - 1.3, x + 1.3, HZ + 0.5, HZ + 2.4, y0 + 0.075, k % 4)
        k += 1
    for x, m in ((21.5, 'sortie_h'), (28.3, 'corres_g'), (56.5, 'sortie_h'), (53.0, 'corres_g')):
        affiche_sud(M[m], x - 0.95, x + 0.95, 5.35, 5.8, y0 + 0.09)
    affiche_sud(M['pma_p'], 12.1, 14.3, HZ + 1.2, HZ + 2.3, y0 + 0.08)
    affiche_sud(M['prv_p'], 4.3, 6.5, HZ + 1.2, HZ + 2.3, y0 + 0.08)
    # machines à billets, guichet, lignes de contrôle au bout est
    for x in (33.0, 34.0, 46.6, 47.6):
        rbox(M['guichet'], (x, y0 + 0.42), (1, 0), 0.4, 0.32, HZ, HZ + 1.75, r=0.05, b=0.04, seg=2)
        affiche_sud(M['ecran'], x - 0.22, x + 0.22, HZ + 1.05, HZ + 1.4, y0 + 0.75)
    for y in (2.3, 3.5, 6.2, 7.3):
        rbox(M['alu'], (81.0, y), (1, 0), 0.65, 0.12, HZ, HZ + 1.0, r=0.05, b=0.04, seg=2)
        box(M['led_rouge'], 80.5, y - 0.04, 80.62, y + 0.04, HZ + 1.0, HZ + 1.012)
    for x in (4.5, 9.0, 16.0, 28.0, 37.0, 45.0, 52.5, 64.0, 70.0, 76.0, 84.0):      # néons des couloirs (une partie sur secours)
        allume = x in (4.5, 9.0, 16.0, 28.0, 64.0, 70.0, 76.0)
        box(M['neon'] if allume else M['neon_mort'], x - 0.75, 4.62, x + 0.75, 4.74, 6.0, 6.08, bottom=True)
        if allume and x not in (9.0,):
            lum.append({'type': 'neon', 'x': x, 'y': 4.7, 'h': 5.9})
    # PRV et PMA côte à côte dans le couloir ouest
    poste_regroupement(M, 2.5, 2.2, 8.3, 6.6, HZ, lum)
    poste_medical(M, 9.4, 2.2, 16.6, 6.6, HZ, lum)
    for x in (66.5, 67.7, 68.9, 72.0, 73.2):                                  # bancs du couloir est
        rbox(M['banc_bleu'], (x, y0 + 0.55), (1, 0), 0.5, 0.22, HZ + 0.4, HZ + 0.46, r=0.05, b=0.02, seg=2)
        for dx in (-0.4, 0.4):
            tube(M['alu'], (x + dx, y0 + 0.55, HZ), (x + dx, y0 + 0.55, HZ + 0.4), 0.025, n=6)

    # ---- mobilier du quai 1
    noms = [13.5, 31.0, 45.0, 67.5]
    for x in noms:
        box(M['cadre'], x - 1.75, 12.3, x + 1.75, 12.42, 3.3, 3.92)
        affiche_sud(M['nom'], x - 1.7, x + 1.7, 3.33, 3.89, 12.43)
    k = 1
    for x in (10.6, 17.4, 27.6, 34.6, 38.4, 41.6, 48.6, 63.0, 71.6):          # affiches 4 × 3 réduites
        box(M['cadre'], x - 1.36, 12.2, x + 1.36, 12.47, 1.72, 3.22)
        affiche_sud(M['reclames'], x - 1.28, x + 1.28, 1.78, 3.16, 12.48, k % 4)
        k += 3
    for x in (31.0, 66.0):                                                    # plans du réseau
        box(M['cadre'], x - 0.66, 12.2, x + 0.66, 12.47, 1.85, 3.15)
        affiche_sud(M['plan'], x - 0.6, x + 0.6, 1.9, 3.1, 12.48)
    for x in (24.0 + 2.6, 60.4):                                              # tableaux des départs, en potence
        box(M['metal'], x - 0.8, 13.0, x + 0.8, 13.16, 3.5, 4.2, bottom=True)
        affiche_sud(M['horaires'], x - 0.75, x + 0.75, 3.55, 4.15, 13.17)
        tube(M['metal'], (x, 13.08, 4.2), (x, 12.5, 4.35), 0.03, n=6)
    for x in (13.5, 29.4, 36.5, 45.0, 64.6, 69.4):                            # assis-debout bleus
        rbox(M['banc_bleu'], (x, 12.93), (1, 0), 0.95, 0.13, QZ + 0.62, QZ + 0.76, r=0.06, b=0.05, bb=0.04, seg=3)
        for dx in (-0.7, 0.7):
            tube(M['banc_bleu'], (x + dx, 12.93, QZ), (x + dx, 12.93, QZ + 0.64), 0.035, n=8)
    for x in (19.6, 40.0, 65.4):                                              # distributeurs, corbeilles condamnées
        rbox(M['caisse_rouge'], (x, 12.88), (1, 0), 0.42, 0.33, QZ, QZ + 1.8, r=0.05, b=0.04, seg=2)
        affiche_sud(M['ecran'], x - 0.32, x + 0.32, QZ + 0.75, QZ + 1.6, 13.22)
    for x in (15.6, 32.9, 43.2, 61.6):
        tube(M['gris'], (x, 12.9, QZ), (x, 12.9, QZ + 0.85), 0.2, n=12)
        tube(M['caisse_filet'], (x, 12.9, QZ + 0.62), (x, 12.9, QZ + 0.72), 0.205, n=12)
    # ligne de néons au-dessus du quai : éteints, un tronçon arraché près de l'explosion
    for x in np.arange(XA + 1.2, XB - 1, 3.0):
        if 50.5 < x < 57:
            continue
        for (y, dz) in ((16.2, 0),):
            box(M['cadre'], x - 1.35, y - 0.09, x + 1.35, y + 0.09, 4.62, 4.70)
            box(M['neon_mort'], x - 1.25, y - 0.04, x + 1.25, y + 0.04, 4.56, 4.62, bottom=True)
    for (x, y, a) in ((51.6, 15.2, 0.5), (55.9, 16.4, -0.9)):                 # luminaires tombés
        f = (math.cos(a), math.sin(a))
        rbox(M['cadre'], (x, y), f, 1.3, 0.08, QZ, QZ + 0.09, r=0.01, b=0.01, seg=1)
        rbox(M['neon_mort'], (x + 0.1, y + 0.02), f, 1.1, 0.03, QZ + 0.09, QZ + 0.12, r=0.01, b=0.01, seg=1)
    # éclairage de secours rouge
    for x in (11.0, 18.8, 28.6, 37.4, 46.6, 59.6, 66.0, 72.8):
        box(M['cadre'], x - 0.62, 12.42, x + 0.62, 12.6, 4.08, 4.22)
        box(M['tube_rouge'], x - 0.55, 12.6, x + 0.55, 12.68, 4.1, 4.2, bottom=True)
        lum.append({'type': 'secours', 'x': x, 'y': 13.4, 'h': 3.9})

    # ---- cloison à baies entre les deux tubes (affiches côté voie 2)
    cur = TUN_O
    for a, b in BAIES + [(TUN_E, TUN_E)]:
        box(M['beton_mur'], cur, CLOISON[0], a, CLOISON[1], 0, 2.35, uv=2.5)
        if a - cur > 1:
            affiche_sud(M['paroi'], cur + 0.02, a - 0.02, 0.62, 2.33, CLOISON[1] + 0.012)
            m = int((a - cur - 0.6) // 3.1)
            for j in range(m):
                x = (cur + a) / 2 + (j - (m - 1) / 2) * 3.1
                if 44 < x < 62 and rnd.random() < 0.5:
                    continue
                box(M['cadre'], x - 1.36, CLOISON[1], x + 1.36, CLOISON[1] + 0.05, 0.75, 2.2)
                affiche_sud(M['reclames'], x - 1.3, x + 1.3, 0.8, 2.15, CLOISON[1] + 0.055, rnd.randrange(4))
        for x in (a, b):
            if x < TUN_E - 1:
                box(M['cadre'], x - 0.08, CLOISON[0] - 0.03, x + 0.08, CLOISON[1] + 0.03, 0, 2.4)
        cur = b
    # ---- quai 2 : paroi basse (vue en coupe), bancs
    box(M['paroi'], TUN_O, MUR_S, TUN_E, MUR_S + 0.3, 0, haut_s + 0.03, uv=2.4)
    for x in (16.0, 28.0, 44.0, 58.0, 68.0):
        rbox(M['banc_bleu'], (x, 31.55), (1, 0), 0.95, 0.22, QZ + 0.4, QZ + 0.48, r=0.06, b=0.03, bb=0.02, seg=3)
        for dx in (-0.7, 0.7):
            tube(M['banc_bleu'], (x + dx, 31.55, QZ), (x + dx, 31.55, QZ + 0.42), 0.035, n=8)
    for x in (12.6, 33.0, 52.0, 72.4):
        rbox(M['caisse_rouge'] if x in (33.0,) else M['gris'], (x, 31.62), (1, 0), 0.42, 0.3, QZ, QZ + (1.7 if x == 33.0 else 0.85), r=0.05, b=0.04, seg=2)
    for x in np.arange(XA + 3, XB - 2, 6.0):                                  # lignes de dalles
        box(M['podo'], x, QS[0] + 1.0, x + 0.05, QS[1], QZ, QZ + 0.004, sides=False)
    for x in (21.0, 37.0, 63.0):
        lum.append({'type': 'secours', 'x': x, 'y': 30.6, 'h': 2.6})
        box(M['tube_rouge'], x - 0.5, 31.9, x + 0.5, 31.98, haut_s - 0.12, haut_s - 0.04)

    # ---- têtes de tunnel : arcs, murs, piste
    for (x, s) in ((TUN_O, -1), (TUN_E, 1)):
        for (c, r0) in ((V1 + 0.45, 2.35), (V2 + 0.35, 2.4)):
            n, ep = 14, 0.38
            for i in range(n):
                p = []
                for t, r in ((i, r0), (i + 1, r0), (i + 1, r0 + ep), (i, r0 + ep)):
                    a = math.pi * t / n
                    p.append((c - r * math.cos(a), 2.0 + r * math.sin(a) * 1.06))
                rg = [[(x - 0.3, u, v) for u, v in p], [(x + 0.3, u, v) for u, v in p]]
                loft(M['beton_mur'], rg, axis=(1, 0, 0))
        for yy in (18.0, CLOISON[0] - 0.02, 28.2):
            box(M['beton_mur'], x - 0.3, yy, x + 0.3, yy + 0.45, 0, 2.1, uv=2.5)
        a, b = (0, TUN_O) if s < 0 else (TUN_E, W_M)
        box(M['beton_mur'], a, CLOISON[0], b, CLOISON[1], 0, 2.0, uv=2.5)
        box(M['beton_mur'], a, 18.05, b, 18.12, 0, haut_n, uv=2.5)
        box(M['beton_mur'], a, 28.15, b, 28.22, 0, haut_s, uv=2.5)
        for z in (0.7, 0.85, 1.0):
            tube(M['cable'], (a, 28.1, z), (b, 28.1, z), 0.03, n=5)
        lum.append({'type': 'secours', 'x': (a + b) / 2, 'y': 27.6, 'h': 2.2})
        box(M['tube_rouge'], (a + b) / 2 - 0.4, 28.06, (a + b) / 2 + 0.4, 28.14, 1.4, 1.48)
    # armoires électriques des bouts de quai
    for x in (4.9, 5.9, 75.2, 76.2, 77.2):
        rbox(M['gris'], (x, 12.7), (1, 0), 0.42, 0.28, 0.03, 1.75, r=0.03, b=0.02, seg=1)

    # ---- la rame
    voiture(M, *VOITURES['tete'], rnd, lum, cabine=True)
    c0, c1 = VOITURES['epicentre']
    voiture(M, c0, c1, rnd, lum, etat='epicentre', portes_sud=[c0 + (c1 - c0) * 0.17])
    voiture(M, *VOITURES['arriere'], rnd, lum)
    for a, b in (('tete', 'epicentre'), ('epicentre', 'arriere')):            # soufflets
        x0, x1 = VOITURES[a][1], VOITURES[b][0]
        for k in range(3):
            box(M['noir'], x0 + k * 0.13 + 0.02, V1 - 0.6, x0 + k * 0.13 + 0.1, V1 + 0.6, 0.9, 2.4)
    # escalier de secours posé par les pompiers entre la voiture et la voie 2
    px = c0 + (c1 - c0) * 0.17
    for i in range(4):
        z = VZ - (i + 1) * 0.23
        box(M['bois'], px - 0.6, CAR_Y[1] + 0.02 + i * 0.34, px + 0.6, CAR_Y[1] + 0.02 + (i + 1) * 0.34, max(0, z - 0.3), z, uv=1)

    epicentre(M, rnd, lum)
    desordre(M, rnd)
    build_quads()
    lisser()
    return sols, lum


def epicentre(M, rnd, lum):
    """La voiture soufflée : plancher noirci et percé, toit arraché, débris, câbles, fumée."""
    bx, by = BOMBE
    yn, ys = CAR_Y
    quad(M['sol_brule'], [(bx - 5.4, -ys + 0.08, VZ + 0.004), (bx + 5.4, -ys + 0.08, VZ + 0.004), (bx + 5.4, -yn, VZ + 0.004), (bx - 5.4, -yn, VZ + 0.004)], [(0, 0), (1, 0), (1, 1), (0, 1)])
    quad(M['sol_quai_brule'], [(bx - 6.0, -18.0, QZ + 0.016), (bx + 6.0, -18.0, QZ + 0.016), (bx + 6.0, -13.4, QZ + 0.016), (bx - 6.0, -13.4, QZ + 0.016)], [(0, 0), (1, 0), (1, 1), (0, 1)])
    # morceaux de toit : contre la paroi, sur la cloison, sur la voie 2
    tole(M['caisse_brulee'], bx - 7.2, bx - 4.4, 13.1, QZ, QZ + 1.5, -1, 0.35, rnd, nx=8)
    for (cx, cy, a, l, w) in ((58.6, 25.6, 0.4, 1.7, 0.8), (47.6, 26.3, -0.7, 1.1, 0.6)):
        f = (math.cos(a), math.sin(a))
        n = 6
        rings = []
        for i in range(n + 1):
            u = -l + 2 * l * i / n
            h = 0.12 + 0.35 * math.sin(math.pi * i / n)
            rings.append([(cx + u * f[0] - v * f[1], cy + u * f[1] + v * f[0], h + dz + 0.1 * abs(v)) for v, dz in ((-w, 0), (w, 0.08), (w, 0.12), (-w, 0.04))])
        loft(M['caisse_brulee'], rings, axis=(f[0], f[1], 0))
    # vantaux de porte arrachés
    for (x, y, a) in ((52.0, 16.9, 0.3), (56.9, 14.6, 1.2)):
        rbox(M['porte_rouge'], (x, y), (math.cos(a), math.sin(a)), 0.95, 0.32, QZ + 0.02, QZ + 0.065, r=0.03, b=0.01, seg=1)
    # arceaux de toit tordus au-dessus de la voiture
    for x in (49.2, 51.4, 56.8, 58.6):
        k = 1 if x < bx else -1
        pts = [(x, yn + 0.05, VZ + 0.95), (x - k * 0.1, yn - 0.05, VZ + 1.7), (x - k * 0.35, yn + 0.5, VZ + 2.35), (x - k * 0.6, V1 - 0.1, VZ + 2.45 + rnd.uniform(-0.1, 0.2))]
        for a, b in zip(pts, pts[1:]):
            tube(M['caisse_brulee'], a, b, 0.045, n=6)
    # câbles qui pendent
    for _ in range(9):
        x, y = bx + rnd.uniform(-4, 4), rnd.choice([yn + 0.05, ys - 0.1])
        z = VZ + 1.2
        p = (x, y, z)
        for j in range(4):
            q = (p[0] + rnd.uniform(-0.15, 0.15), p[1] + rnd.uniform(-0.12, 0.12), max(VZ + 0.05, p[2] - rnd.uniform(0.2, 0.4)))
            tube(M['cable'], p, q, 0.011, n=4, caps=False)
            p = q
    # éclats de verre, tôles, plâtras et boulons : denses près de la bombe
    for _ in range(420):
        r, a = abs(rnd.gauss(0, 5.5)), rnd.uniform(0, 2 * math.pi)
        x, y = bx + r * math.cos(a) * 1.4, by + r * math.sin(a)
        if yn < y < ys:
            z = VZ
        elif 13.0 < y < 18.4:
            z = QZ
        elif CLOISON[1] + 0.2 < y < 27.3:
            z = 0.0
        else:
            continue
        if not (XA < x < XB):
            continue
        m, s = rnd.choice([(M['verre'], 0.035), (M['verre'], 0.05), (M['platre'], 0.05), (M['platre'], 0.09), (M['caisse_brulee'], 0.08), (M['caisse_brulee'], 0.13)])
        d = direction(rnd)
        k = s * rnd.uniform(0.6, 1.3)
        c = [(x + d[0] * k, y + d[1] * k, z + 0.016), (x - d[1] * k * 0.7, y + d[0] * k * 0.7, z + 0.02), (x - d[0] * k * 0.8, y - d[1] * k * 0.8, z + rnd.uniform(0.018, 0.05))]
        c.append((x + d[1] * k * 0.6, y - d[0] * k * 0.6, z + 0.018))
        face(m, c, (0, 0, 1))
    lum.append({'type': 'feu', 'x': bx - 1.2, 'y': by - 0.3, 'h': VZ + 0.6})
    for (x, y, h, r) in ((bx, by, 2.4, 2.4), (bx - 3.0, by - 1.0, 2.2, 1.9), (bx + 3.0, by + 0.5, 2.6, 2.0), (bx + 0.5, 15.5, 2.4, 2.1), (bx + 8, 21.0, 2.8, 2.2), (81.0, 25.4, 1.6, 2.0)):
        lum.append({'type': 'fumee', 'x': x, 'y': y, 'h': h, 'r': r})


def desordre(M, rnd):
    """Affaires abandonnées sur le quai, dans la rame, les couloirs et sur la voie 2."""
    def quai():
        return rnd.uniform(XA + 1, XB - 1), rnd.uniform(13.5, 17.6), QZ + 0.004

    def rame():
        while True:
            x = rnd.uniform(13.2, 84)
            if not any(a - 0.6 < x < b + 0.6 for a, b in ((36.0, 36.4), (62.2, 62.6))):
                return x, rnd.uniform(20.1, 20.9), VZ + 0.003

    def couloir():
        x = rnd.choice([rnd.uniform(18, 38), rnd.uniform(44, 64)])
        return x, rnd.uniform(3.2, 7.2), HZ

    def voie():
        return rnd.uniform(12, 72), V2 + rnd.uniform(-0.5, 0.5), 0.036
    objets_perdus(M, rnd, quai, vestes=9, sacs=14, chaussures=14, telephones=9, papiers=26, gobelets=7, echarpes=4)
    objets_perdus(M, rnd, rame, vestes=4, sacs=10, chaussures=6, telephones=5, papiers=14, gobelets=2, echarpes=2)
    objets_perdus(M, rnd, couloir, vestes=3, sacs=5, chaussures=5, telephones=2, papiers=14, gobelets=4, echarpes=1)
    objets_perdus(M, rnd, lambda: (rnd.uniform(XA + 1, XB - 1), rnd.uniform(28.6, 31.0), QZ + 0.004),
                  vestes=2, sacs=5, chaussures=4, telephones=2, papiers=18, gobelets=5, echarpes=1)
    objets_perdus(M, rnd, voie, vestes=1, sacs=2, chaussures=4, telephones=2, papiers=8, gobelets=2, echarpes=0)
    # valises à roulettes renversées
    for (x, y, z, a) in ((33.6, 16.8, QZ, 0.6), (48.9, 14.3, QZ, 2.1), (62.8, 15.6, QZ, 1.0), (51.0, 6.1, HZ, 0.2)):
        f = (math.cos(a), math.sin(a))
        rbox(rnd.choice([M['caisse_bleue'], M['tissu_noir'], M['tissu_rouge']]), (x, y), f, 0.34, 0.23, z, z + 0.24, r=0.05, b=0.04, seg=2)
        for s in (-0.12, 0.12):
            tube(M['alu'], (x + 0.34 * f[0] - s * f[1], y + 0.34 * f[1] + s * f[0], z + 0.12), (x + 0.75 * f[0] - s * f[1], y + 0.75 * f[1] + s * f[0], z + 0.05), 0.008, n=5)


# ---------------------------------------------------------------- scénario
def scenario():
    t0, t1 = VOITURES['tete']
    e0, e1 = VOITURES['epicentre']
    a0 = VOITURES['arriere'][0]
    yn, ys = CAR_Y
    zones = {
        'epicentre': [norm(45.5, yn + 0.1, e1 - 0.2, ys - 0.1)],
        'voiture_tete': [norm(t0 + 2.8, yn + 0.1, t1 - 0.2, ys - 0.1), norm(e0 + 0.2, yn + 0.1, 44.5, ys - 0.1)],
        'voiture_arriere': [norm(a0 + 0.2, yn + 0.1, 84.5, ys - 0.1)],
        'quai_est': [norm(50.0, 13.4, 72.5, 17.6)],
        'quai_centre': [norm(29.5, 13.4, 49.0, 17.6)],
        'quai_ouest': [norm(XA + 0.8, 13.4, 28.5, 17.6)],
        'voies': [norm(12.0, CLOISON[1] + 0.3, 72.0, QS[0] - 0.3)],
        'tunnel': [norm(74.5, CLOISON[1] + 0.3, 86.5, QS[0] + 0.2)],
        'escalier_gauche': [norm(ESC[0][0] + 0.1, ESC_Y[1] - 0.6, ESC[0][0] + 2.3, ESC_Y[0])],
        'escalier_droit': [norm(ESC[1][0] + 0.1, ESC_Y[1] - 0.6, ESC[1][0] + 2.3, ESC_Y[0])],
    }
    labels = {'escalier_gauche': 'Escalier ouest', 'escalier_droit': 'Escalier est', 'voiture_tete': 'Voiture de tête'}

    def plus(sc):
        sc['evacuation']['walkTo'] = rel(*PRV)
        sc['mpap']['entrance'] = rel(*BOMBE)
        sc['placement'] = 'sol'                 # victimes posées sur les sols praticables (js/placement.js)
        sc['_comment'] = ('Description publique du scénario (aucune donnée clinique). Les fiches et le tri attendu sont chiffrés à part par '
                          'outils/chiffrer.py. Coordonnées des zones : 0..1 du plan, [x, y, largeur, hauteur] ; touche D en jeu pour les afficher. '
                          'Décor : outils/blender/metro.py (inspiré de Saint-Michel, 25 juillet 1995).')
    ecrire_scenario(zones, labels, DEPART, PMA, 5, plus)


PALE, SOMBRE = (235, 235, 240, 175), (225, 225, 230, 215)
LEGENDES = [
    (24.0, 15.4, 'QUAI 1', 40, PALE), (40.0, 30.0, 'QUAI 2', 40, PALE), (30.0, 25.4, 'VOIE 2', 28, PALE),
    (26.0, 10.6, 'ESCALIER', 20, SOMBRE, 90), (60.0, 10.6, 'ESCALIER', 20, SOMBRE, 90),
    (30.0, 5.0, 'COULOIR OUEST', 32, SOMBRE), (61.0, 5.0, 'COULOIR EST', 32, SOMBRE),
    (12.4, 6.1, 'PMA', 34, (20, 20, 20, 255)), (6.0, 6.1, 'PRV', 34, PALE),
    (2.0, 25.4, 'TUNNEL', 24, PALE, 90), (86.6, 25.4, 'TUNNEL', 24, PALE, 90),
    (19.0, 6.9, 'ARRIVÉE', 22, SOMBRE),
]


if __name__ == '__main__':
    sols, lum = construire()
    generer_nav(DEPART)
    cuisson = cuire(lum, soleil=0.0, ciel=0.12, z=(0.3, 6.3), force=5.0)
    exporter()
    ecrire_lumieres(sols, lum, {'ciel': 2.0, 'lune': 1.6}, cuisson)
    scenario()
    if '--sans-plan' not in sys.argv:
        rendre_plan(lum, LEGENDES, lune=2.4, ciel=1.6, apercu='--apercu' in sys.argv, echantillons=24)
