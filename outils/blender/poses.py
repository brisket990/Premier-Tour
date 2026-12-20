"""
Bibliothèque de poses pour le squelette « game_engine » de MPFB.

Chaque pose est décrite par des DIRECTIONS d'os dans le repère du corps
debout (B(l, f, u) : l = vers la gauche du personnage, f = vers l'avant,
u = vers le haut), plus une rotation globale G du corps (debout, allongé
sur le dos, sur le côté…). Le script calcule les rotations d'os qui
amènent chaque os dans la direction voulue, puis pose le corps au sol.

Avantage : pas besoin de connaître les axes locaux de chaque os, et les
mêmes poses s'appliquent à tous les personnages (adultes, enfants, seniors).
"""
import math
from mathutils import Matrix, Vector


def B(l, f, u):
    """Direction dans le repère du corps debout → repère de repos du squelette (le personnage regarde vers -Y)."""
    return Vector((l, -f, u)).normalized()


def mirror(spec):
    """Complète les os _r à partir des os _l (symétrie gauche/droite) quand ils ne sont pas donnés."""
    out = dict(spec)
    for k, v in spec.items():
        if k.endswith('_l'):
            r = k[:-2] + '_r'
            if r not in out:
                if isinstance(v, tuple):
                    out[r] = tuple(Vector((-x.x, x.y, x.z)) for x in v)
                else:
                    out[r] = Vector((-v.x, v.y, v.z))
    return out


DEG = math.pi / 180
G_DEBOUT = Matrix.Identity(3)
G_DOS = Matrix.Rotation(-90 * DEG, 3, 'X')            # sur le dos : tête vers +Y, visage vers +Z
# sur le côté gauche (PLS) : tête +Y, visage +X (colonnes : image des axes gauche, arrière, haut)
G_COTE_G = Matrix(((0, -1, 0), (0, 0, 1), (-1, 0, 0)))

BRAS_LE_LONG = {
    'upperarm_l': B(0.13, 0.03, -1), 'lowerarm_l': B(0.06, 0.18, -1), 'hand_l': B(0.03, 0.1, -1),
}
JAMBES_DROITES = {
    'thigh_l': B(0.07, 0, -1), 'calf_l': B(0.02, -0.02, -1), 'foot_l': B(0.25, 0.85, -0.25),
}
TETE_DROITE = {'neck_01': B(0, 0.05, 1), 'head': B(0, 0.02, 1)}
COLONNE_DROITE = {'spine_01': B(0, 0, 1), 'spine_02': B(0, 0, 1), 'spine_03': B(0, 0.02, 1)}


def pose(G, **bones):
    return {'G': G, 'bones': mirror(bones)}


POSES = {
    # --- debout ---
    'debout': pose(G_DEBOUT, **BRAS_LE_LONG),
    'porter': pose(G_DEBOUT, upperarm_l=B(0.1, 0.18, -1), lowerarm_l=B(0.04, 0.42, -1), hand_l=B(0, 0.3, -1)),
    'genou': pose(G_DEBOUT,                                   # secouriste à genoux (un genou à terre), penché sur la victime
                  pelvis=B(0, 0.25, 1),
                  spine_01=B(0, 0.45, 1), spine_02=B(0, 0.5, 1), spine_03=B(0, 0.5, 1),
                  neck_01=B(0, 0.6, 1), head=B(0, 0.9, 0.6),
                  thigh_r=B(-0.1, 0.12, -1), calf_r=B(0, -1, -0.06), foot_r=B(0, -0.25, -1),
                  thigh_l=B(0.18, 1, -0.12), calf_l=B(0.02, 0.05, -1), foot_l=B(0, 1, 0),
                  upperarm_l=B(0.2, 0.75, -0.7), lowerarm_l=B(-0.2, 0.75, -0.65), hand_l=B(-0.1, 0.5, -1)),
    'radio': pose(G_DEBOUT,                                   # debout, radio à l'oreille
                  upperarm_l=B(0.13, 0.03, -1), lowerarm_l=B(0.06, 0.18, -1), hand_l=B(0.03, 0.1, -1),
                  upperarm_r=B(-0.55, 0.35, -0.6), lowerarm_r=B(0.25, 0.25, 1), hand_r=B(0, 0, 1)),
    # --- au sol, assis ---
    'assis': pose(G_DEBOUT,                                   # assis par terre, genoux repliés, bras autour des genoux
                  pelvis=B(0, -0.25, 1),
                  spine_01=B(0, 0.15, 1), spine_02=B(0, 0.2, 1), spine_03=B(0, 0.25, 1),
                  neck_01=B(0, 0.3, 1), head=B(0, 0.25, 1),
                  thigh_l=B(0.16, 0.85, 0.42), calf_l=B(0.0, 0.3, -1), foot_l=B(0, 1, -0.1),
                  upperarm_l=B(0.3, 0.7, -0.6), lowerarm_l=B(-0.45, 0.85, 0.15), hand_l=B(-0.8, 0.4, 0)),
    'demi_assis': pose(G_DEBOUT,                              # demi-assis (dos calé à 45°)
                       pelvis=B(0, -0.95, 0.35),
                       spine_01=B(0, -0.75, 0.66), spine_02=B(0, -0.7, 0.7), spine_03=B(0, -0.65, 0.75),
                       neck_01=B(0, -0.3, 1), head=B(0, 0.1, 1),
                       thigh_l=B(0.1, 1, 0.02), calf_l=B(0.03, 1, -0.04), foot_l=B(0.25, 0.25, 1),
                       upperarm_l=B(0.35, 0.15, -1), lowerarm_l=B(0.05, 1, -0.25), hand_l=B(0, 1, -0.3)),
    # --- allongé sur le dos ---
    'allonge': pose(G_DOS, **BRAS_LE_LONG, **JAMBES_DROITES, **TETE_DROITE, **COLONNE_DROITE),
    'inconscient': pose(G_DOS, **JAMBES_DROITES, **COLONNE_DROITE,
                        upperarm_l=B(1, 0.05, 0.25), lowerarm_l=B(0.55, 0.15, 0.85), hand_l=B(0.3, 0.1, 1),
                        upperarm_r=B(-0.22, 0, -1), lowerarm_r=B(-0.25, 0.25, -1), hand_r=B(-0.1, 0.2, -1),
                        thigh_r=B(-0.3, 0.12, -1), calf_r=B(-0.1, -0.15, -1), foot_r=B(-0.6, 0.7, -0.2),
                        neck_01=B(0, 0.05, 1), head=(B(0, 0, 1), B(-0.75, 0.6, 0))),
    'jambes': pose(G_DOS, **BRAS_LE_LONG, **TETE_DROITE, **COLONNE_DROITE,      # jambes surélevées
                   thigh_l=B(0.07, 0.5, -0.86), calf_l=B(0.02, 0.48, -0.86), foot_l=B(0.25, 0.85, 0.4)),
    'flechi': pose(G_DOS, **BRAS_LE_LONG, **TETE_DROITE, **COLONNE_DROITE,      # jambes fléchies (abdomen)
                   thigh_l=B(0.12, 0.85, -0.5), calf_l=B(0.02, -0.62, -0.78), foot_l=B(0.1, 0.7, -0.7)),
    'appel': pose(G_DOS, **JAMBES_DROITES, **COLONNE_DROITE,                      # allongé, bras levé (appelle à l'aide)
                  upperarm_l=B(0.13, 0.03, -1), lowerarm_l=B(0.06, 0.18, -1), hand_l=B(0.03, 0.1, -1),
                  upperarm_r=B(-0.2, 1, 0.35), lowerarm_r=B(-0.15, 0.8, 0.7), hand_r=B(-0.1, 0.6, 0.8),
                  neck_01=B(0, 0.1, 1), head=(B(0, 0.25, 1), B(-0.4, 0.9, 0))),
    # --- sur le côté (PLS, côté gauche au sol) ---
    'pls': pose(G_COTE_G, **COLONNE_DROITE,
                upperarm_l=B(0.1, 1, 0.05), lowerarm_l=B(0, 0.3, 1), hand_l=B(0, 0.1, 1),
                upperarm_r=B(-0.05, 1, -0.25), lowerarm_r=B(0.5, 0.35, 0.8), hand_r=B(0.4, 0.2, 1),
                thigh_l=B(0.05, 0.12, -1), calf_l=B(0.02, -0.05, -1), foot_l=B(0, 1, -0.2),
                thigh_r=B(-0.05, 1, -0.15), calf_r=B(0, 0.12, -1), foot_r=B(0, 1, 0),
                neck_01=B(0, 0.25, 1), head=B(0, 0.35, 1)),
}


def walk_keys(carry=False, steps=8):
    """Cycle de marche (1 s) : [(t_sec, spec)]."""
    keys = []
    for i in range(steps + 1):
        t = i / steps
        ph = 2 * math.pi * t
        spec = {}
        for side, s, off in (('l', 1, 0), ('r', -1, math.pi)):
            a = 24 * DEG * math.sin(ph + off)                       # balancier de la cuisse (avant > 0)
            k = 55 * DEG * max(0.0, math.cos(ph + off)) ** 1.6        # flexion du genou pendant le pas
            c = a - k
            spec['thigh_' + side] = B(0.07 * s, math.sin(a), -math.cos(a))
            spec['calf_' + side] = B(0.02 * s, math.sin(c), -math.cos(c))
            spec['foot_' + side] = B(0.1 * s, math.cos(c), math.sin(c) * 0.6 - 0.15)
            if not carry:
                b = -16 * DEG * math.sin(ph + off)
                spec['upperarm_' + side] = B(0.12 * s, math.sin(b), -math.cos(b))
                spec['lowerarm_' + side] = B(0.06 * s, math.sin(b + 18 * DEG), -math.cos(b + 18 * DEG))
                spec['hand_' + side] = B(0.03 * s, math.sin(b + 12 * DEG), -math.cos(b + 12 * DEG))
            else:
                spec['upperarm_' + side] = B(0.1 * s, 0.18, -1)
                spec['lowerarm_' + side] = B(0.04 * s, 0.42, -1)
                spec['hand_' + side] = B(0, 0.3, -1)
        spec['spine_03'] = B(0, 0.06, 1)
        keys.append((t, {'G': G_DEBOUT, 'bones': spec}))
    return keys


def wave_keys():
    """Allongé, bras levé qui s'agite (2 s)."""
    base = POSES['appel']
    keys = []
    for i, t in enumerate((0, 0.5, 1.0, 1.5, 2.0)):
        b = dict(base['bones'])
        w = 0.35 if i % 2 else -0.15
        b['lowerarm_r'] = B(-0.15 + w, 0.8, 0.7)
        b['hand_r'] = B(-0.1 + w * 1.2, 0.6, 0.8)
        keys.append((t, {'G': base['G'], 'bones': b}))
    return keys


def breathe_keys(name, amp=0.03, period=4.0):
    """Pose statique avec une légère respiration (thorax) pour que les vivants ne soient pas figés."""
    base = POSES[name]
    keys = []
    for t in (0, period / 2, period):
        b = dict(base['bones'])
        k = amp if t == period / 2 else 0.0
        s3 = b.get('spine_03', B(0, 0.02, 1))
        b['spine_03'] = (s3 + Vector((0, -k, 0))).normalized()
        keys.append((t, {'G': base['G'], 'bones': b}))
    return keys
