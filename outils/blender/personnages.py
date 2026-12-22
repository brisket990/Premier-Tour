"""
Génère les personnages 3D du jeu (victimes et intervenants) avec Blender + MPFB.

    python3 outils/blender/personnages.py [--only id1,id2] [--preview]

Prérequis (une fois) : pip install bpy, extension MPFB installée dans Blender,
packs CC0 makehuman_system_assets, skins01, suits02 décompressés dans les
données utilisateur MPFB (voir outils/blender/LISEZMOI.md).

Sortie : modeles/persos/<id>.glb (maillage + squelette + une animation par pose)
         modeles/persos/index.json (liste des personnages, âge, sexe)
"""
import json
import math
import os
import sys
import time

import bpy
import addon_utils  # noqa: E402  (fourni par bpy)
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(__file__))
import poses as P  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'modeles', 'persos')
FPS = 30
TEX = 1024           # taille maximale des textures exportées

# ---------------------------------------------------------------- casting
# phenotype : gender 0 = femme, 1 = homme ; age 0 = 1 an, 0.1875 = 11 ans, 0.5 = 25 ans, 1 = 90 ans
CAST = [
    dict(id='h1', sexe='M', age=28, ph=dict(gender=1, age=0.5, muscle=0.55, weight=0.5, height=0.55), race=(0.05, 0.9, 0.05),
         hair='short02', skin='young_caucasian_male', clothes=['male_casualsuit04', 'shoes02'], teintes=[('casualsuit04', (0, 0, 1, 0.42), (0.12, 0.12, 0.13))]),
    dict(id='h2', sexe='M', age=34, ph=dict(gender=1, age=0.56, muscle=0.6, weight=0.62, height=0.6), race=(0.05, 0.1, 0.85),
         hair='short04', skin='middleage_african_male', clothes=['male_casualsuit06', 'shoes04']),
    dict(id='h3', sexe='M', age=22, ph=dict(gender=1, age=0.47, muscle=0.5, weight=0.42, height=0.5), race=(0.1, 0.75, 0.15),
         hair='short03', skin='young_caucasian_male2', clothes=['male_casualsuit01', 'shoes01']),
    dict(id='h4', sexe='M', age=45, ph=dict(gender=1, age=0.66, muscle=0.5, weight=0.7, height=0.52), race=(0.6, 0.35, 0.05),
         hair='short01', skin='middleage_asian_male', clothes=['male_casualsuit03', 'shoes02']),
    dict(id='f1', sexe='F', age=26, ph=dict(gender=0, age=0.5, muscle=0.45, weight=0.45, height=0.5, cupsize=0.5), race=(0.05, 0.9, 0.05),
         hair='ponytail01', skin='young_caucasian_female', clothes=['female_casualsuit01', 'shoes05'], teintes=[('casualsuit01', (0, 0, 1, 0.47), (0.07, 0.07, 0.08)), ('casualsuit01', (0.7, 0.55, 1, 0.92), (0.07, 0.07, 0.08))]),
    dict(id='f2', sexe='F', age=31, ph=dict(gender=0, age=0.54, muscle=0.45, weight=0.55, height=0.45, cupsize=0.55), race=(0.05, 0.15, 0.8),
         hair='afro01', skin='young_african_female', clothes=['female_casualsuit02', 'shoes06'], teintes=[('casualsuit02', (0, 0, 1, 0.47), (0.6, 0.08, 0.1)), ('casualsuit02', (0.7, 0.55, 1, 0.92), (0.6, 0.08, 0.1))]),
    dict(id='f3', sexe='F', age=24, ph=dict(gender=0, age=0.49, muscle=0.4, weight=0.4, height=0.48, cupsize=0.45), race=(0.75, 0.2, 0.05),
         hair='bob01', skin='young_asian_female', clothes=['female_sportsuit01', 'shoes03']),
    dict(id='f4', sexe='F', age=41, ph=dict(gender=0, age=0.64, muscle=0.45, weight=0.6, height=0.47, cupsize=0.6), race=(0.05, 0.9, 0.05),
         hair='long01', skin='middleage_caucasian_female', clothes=['female_elegantsuit01', 'shoes05']),
    dict(id='s1', sexe='M', age=72, ph=dict(gender=1, age=0.86, muscle=0.4, weight=0.6, height=0.45), race=(0.05, 0.9, 0.05),
         hair='short01', skin='old_caucasian_male', clothes=['male_worksuit01', 'shoes02']),
    dict(id='s2', sexe='F', age=68, ph=dict(gender=0, age=0.83, muscle=0.35, weight=0.62, height=0.42, cupsize=0.6), race=(0.05, 0.9, 0.05),
         hair='bob02', skin='old_caucasian_female', clothes=['female_casualsuit02', 'shoes03'], teintes=[('casualsuit02', (0, 0, 1, 0.47), (0.38, 0.16, 0.42)), ('casualsuit02', (0.7, 0.55, 1, 0.92), (0.38, 0.16, 0.42))]),
    dict(id='e1', sexe='M', age=10, ph=dict(gender=1, age=0.17, muscle=0.5, weight=0.5, height=0.5), race=(0.05, 0.85, 0.1),
         hair='short02', skin='young_caucasian_male', clothes=['male_casualsuit02', 'shoes01'], teintes=[('casualsuit02', (0, 0, 0.7, 0.42), (0.16, 0.36, 0.17)), ('casualsuit02', (0.7, 0, 1, 1), (0.16, 0.36, 0.17))]),
    dict(id='e2', sexe='F', age=9, ph=dict(gender=0, age=0.16, muscle=0.5, weight=0.5, height=0.5, cupsize=0), race=(0.1, 0.2, 0.7),
         hair='braid01', skin='young_african_female', clothes=['female_casualsuit01', 'shoes06'], teintes=[('casualsuit01', (0, 0, 1, 0.47), (0.85, 0.62, 0.1)), ('casualsuit01', (0.7, 0.55, 1, 0.92), (0.85, 0.62, 0.1))]),
]

# ---------------------------------------------------------------- foule variée
# Personnages tirés au sort (graine fixe : toujours les mêmes) dans les ressources
# CC0 : peau, coiffure et couleur de cheveux, sourcils, morphologie, tenue,
# couleur du haut et du bas (zones de la texture recolorées, plis gardés).
import random as _random

PEAUX_H = [('young_caucasian_male', (0.05, 0.9, 0.05)), ('young_caucasian_male2', (0.05, 0.9, 0.05)), ('young_african_male', (0.05, 0.1, 0.85)),
           ('young_asian_male', (0.85, 0.1, 0.05)), ('middleage_caucasian_male', (0.05, 0.9, 0.05)), ('middleage_african_male', (0.05, 0.15, 0.8)),
           ('middleage_asian_male', (0.8, 0.15, 0.05))]
PEAUX_F = [('young_caucasian_female', (0.05, 0.9, 0.05)), ('young_african_female', (0.05, 0.1, 0.85)), ('young_asian_female', (0.85, 0.1, 0.05)),
           ('middleage_caucasian_female', (0.05, 0.9, 0.05)), ('middleage_african_female', (0.05, 0.15, 0.8)), ('middleage_asian_female', (0.8, 0.15, 0.05)),
           ('callharvey3d_midtoned_female', (0.15, 0.7, 0.15)), ('cutoff3d_indian_female_skin', (0.35, 0.55, 0.1)), ('darthfurby_caucasian_female', (0.05, 0.9, 0.05)),
           ('flower-angel_red_head_skin', (0.05, 0.9, 0.05)), ('nyloseth_zoeyskin', (0.05, 0.9, 0.05)), ('toigo_light_skin_female_freckles', (0.05, 0.9, 0.05)),
           ('toigo_light_skin_female_bronze', (0.1, 0.8, 0.1)), ('onlytheghosts_young_eurasian_female', (0.4, 0.55, 0.05))]
PEAUX_SH = [('old_caucasian_male', (0.05, 0.9, 0.05)), ('old_african_male', (0.05, 0.1, 0.85)), ('old_asian_male', (0.85, 0.1, 0.05))]
PEAUX_SF = [('old_caucasian_female', (0.05, 0.9, 0.05)), ('old_african_female', (0.05, 0.1, 0.85)), ('old_asian_female', (0.85, 0.1, 0.05))]
COIFF_H = ['short01', 'short02', 'short03', 'short04']
COIFF_F = ['bob01', 'bob02', 'braid01', 'long01', 'ponytail01']
CHEVEUX = [None, None, (0.04, 0.03, 0.025), (0.05, 0.035, 0.02), (0.22, 0.13, 0.06), (0.42, 0.3, 0.14), (0.62, 0.48, 0.25), (0.35, 0.1, 0.04)]
HAUTS = [(0.08, 0.08, 0.09), (0.85, 0.85, 0.83), (0.55, 0.06, 0.07), (0.1, 0.3, 0.14), (0.42, 0.42, 0.44), (0.12, 0.17, 0.38), (0.7, 0.5, 0.1),
         (0.45, 0.12, 0.35), (0.08, 0.38, 0.4), (0.75, 0.32, 0.42), (0.85, 0.42, 0.1), (0.3, 0.2, 0.12), (0.55, 0.65, 0.8)]
BAS = [None, None, (0.06, 0.06, 0.07), (0.3, 0.3, 0.32), (0.55, 0.46, 0.32), (0.1, 0.12, 0.22), (0.28, 0.3, 0.2)]
# zones des textures (fractions de l'image, depuis le haut) : haut (t-shirt…), bas (jean…)
TENUES_H = {
    'male_casualsuit01': dict(bas=[(0, 0, 1, 1)]),
    'male_casualsuit02': dict(haut=[(0, 0, 1, 0.42)], bas=[(0, 0.42, 0.8, 1)]),
    'male_casualsuit03': dict(bas=[(0, 0, 0.62, 0.55)]),
    'male_casualsuit04': dict(haut=[(0, 0, 1, 0.42)], bas=[(0, 0.42, 0.8, 1)]),
    'male_casualsuit05': dict(bas=[(0, 0.55, 0.62, 1)]),
    'male_casualsuit06': dict(bas=[(0, 0.42, 0.8, 1)]),
    'male_elegantsuit01': dict(),
}
TENUES_F = {
    'female_casualsuit01': dict(haut=[(0, 0, 1, 0.47), (0.7, 0.55, 1, 0.92)], bas=[(0, 0.47, 0.7, 1)]),
    'female_casualsuit02': dict(haut=[(0, 0, 1, 0.47), (0.7, 0.55, 1, 0.92)], bas=[(0, 0.47, 0.7, 1)]),
    'female_sportsuit01': dict(haut=[(0, 0, 1, 0.47), (0.7, 0.55, 1, 0.92)]),
    'female_elegantsuit01': dict(),
}


def cast_genere():
    rnd = _random.Random(92)
    out = []

    def tenue(table, enfant=False):
        nom = rnd.choice(list(table))
        z = table[nom]
        t = []
        if z.get('haut'):
            c = rnd.choice(HAUTS)
            t += [(nom.split('_', 1)[1], b, c) for b in z['haut']]
        if z.get('bas'):
            c = rnd.choice(BAS[:2] + [(0.55, 0.46, 0.32), (0.06, 0.06, 0.07)] if enfant else BAS)
            if c:
                t += [(nom.split('_', 1)[1], b, c, 0.1) for b in z['bas']]
        return nom, t

    def perso(id_, sexe, age_ans, ph_age, peaux, coiffs, tenues, chaussures, enfant=False, senior=False):
        peau, race = rnd.choice(peaux)
        nom, t = tenue(tenues, enfant)
        coiff = rnd.choice(coiffs + (['afro01'] if race[2] > 0.5 else []))
        ch = (0.75, 0.75, 0.74) if senior and rnd.random() < 0.8 else rnd.choice(CHEVEUX)
        ph = dict(gender=1 if sexe == 'M' else 0, age=ph_age, muscle=round(rnd.uniform(0.35, 0.7), 2),
                  weight=round(rnd.uniform(0.3, 0.85), 2), height=round(rnd.uniform(0.35, 0.7), 2))
        if sexe == 'F':
            ph['cupsize'] = 0 if enfant else round(rnd.uniform(0.35, 0.65), 2)
        d = dict(id=id_, sexe=sexe, age=age_ans, ph=ph, race=race, hair=coiff, skin=peau,
                 clothes=[nom, rnd.choice(chaussures)], sourcils='eyebrow%03d' % rnd.randint(1, 12), tex=512)
        if t:
            d['teintes'] = t
        if ch:
            d['cheveux'] = ch
        out.append(d)

    for i in range(14):
        a = rnd.randint(18, 55)
        perso(f'h{5 + i}', 'M', a, round(0.5 + (a - 25) * 0.008, 3), PEAUX_H, COIFF_H, TENUES_H, ['shoes01', 'shoes02', 'shoes04'])
    for i in range(14):
        a = rnd.randint(18, 55)
        perso(f'f{5 + i}', 'F', a, round(0.5 + (a - 25) * 0.008, 3), PEAUX_F, COIFF_F, TENUES_F, ['shoes03', 'shoes05', 'shoes06'])
    for i in range(4):
        a = rnd.randint(64, 82)
        sexe = 'M' if i % 2 == 0 else 'F'
        perso(f's{3 + i}', sexe, a, round(0.8 + (a - 64) * 0.006, 3), PEAUX_SH if sexe == 'M' else PEAUX_SF,
              ['short01', 'short02'] if sexe == 'M' else ['bob02', 'bob01', 'long01'],
              {k: TENUES_H[k] for k in ('male_casualsuit03', 'male_casualsuit05', 'male_casualsuit06', 'male_elegantsuit01')} if sexe == 'M'
              else {k: TENUES_F[k] for k in ('female_casualsuit01', 'female_elegantsuit01')}, ['shoes02', 'shoes03', 'shoes05'], senior=True)
    for i in range(4):
        a = rnd.randint(6, 12)
        sexe = 'M' if i % 2 == 0 else 'F'
        perso(f'e{3 + i}', sexe, a, round(0.1 + (a - 6) * 0.015, 3), [x for x in (PEAUX_H if sexe == 'M' else PEAUX_F) if x[0].startswith('young')],
              ['short02', 'short03'] if sexe == 'M' else ['ponytail01', 'braid01', 'bob01'],
              {k: TENUES_H[k] for k in ('male_casualsuit02', 'male_casualsuit04', 'male_casualsuit06')} if sexe == 'M'
              else {k: TENUES_F[k] for k in ('female_casualsuit01', 'female_casualsuit02', 'female_sportsuit01')}, ['shoes01', 'shoes06'], enfant=True)
    return out


CAST += cast_genere()

# Intervenants : copiés des planches dessinées du jeu (images/equipes/<id>/atlas.webp).
# Combinaison de travail CC0 repeinte pixel par pixel (peindre_uniforme) : couleurs,
# bandes réfléchissantes, liseré, col, poignets, inscription dans le dos ; casque
# pour les secouristes. Couleurs en sRGB.
JAUNE, GRIS_REFL, MARINE, BLANC_P = (0.83, 0.97, 0.12), (0.72, 0.74, 0.76), (0.08, 0.11, 0.24), (0.93, 0.93, 0.95)
HV_SMUR = dict(haut=JAUNE, bas=BLANC_P,
               torse=[(0.0, 0.07, MARINE), (0.15, 0.22, GRIS_REFL), (0.45, 0.52, GRIS_REFL), (0.97, 1.01, MARINE)],
               bras=[(0.52, 0.58, GRIS_REFL), (0.74, 0.80, GRIS_REFL), (0.9, 1.01, MARINE)],
               jambes=[(0.68, 0.73, GRIS_REFL), (0.80, 0.85, GRIS_REFL)],
               badge=MARINE, dos_coul=MARINE)
EQUIPES = [
    dict(id='medecin', sexe='M', age=52, ph=dict(gender=1, age=0.72, muscle=0.55, weight=0.58, height=0.6), race=(0.05, 0.9, 0.05),
         hair='short04', cheveux=(0.55, 0.53, 0.5), skin='middleage_caucasian_male', clothes=['male_worksuit01', 'shoes04'],
         uniforme=dict(HV_SMUR, dos='MEDECIN')),
    dict(id='infirmier', sexe='F', age=32, ph=dict(gender=0, age=0.55, muscle=0.5, weight=0.5, height=0.5, cupsize=0.5), race=(0.05, 0.9, 0.05),
         hair='ponytail01', cheveux=(0.36, 0.24, 0.15), skin='young_caucasian_female', clothes=['male_worksuit01', 'shoes03'],
         uniforme=dict(HV_SMUR, dos='INFIRMIER', dos_l=0.21)),
    dict(id='ambulancier', sexe='M', age=34, ph=dict(gender=1, age=0.56, muscle=0.62, weight=0.55, height=0.58), race=(0.05, 0.85, 0.1),
         hair='short02', cheveux=(0.33, 0.22, 0.13), skin='young_caucasian_male', clothes=['male_worksuit01', 'shoes04'],
         uniforme=dict(HV_SMUR, dos='AMBULANCIER')),
    dict(id='pompier', sexe='M', age=30, ph=dict(gender=1, age=0.53, muscle=0.7, weight=0.55, height=0.6), race=(0.05, 0.8, 0.15),
         hair='short02', cheveux=(0.25, 0.17, 0.11), skin='young_caucasian_male', clothes=['male_worksuit01', 'shoes04'],
         uniforme=dict(haut=MARINE, bas=MARINE, torse=[(0.0, 0.07, (0.05, 0.05, 0.05)), (0.07, 0.09, (0.75, 0.62, 0.35))],
                       bras=[(0.9, 1.01, (0.06, 0.09, 0.2))], jambes=[], liseré=(0.8, 0.1, 0.12), manches=False,
                       dos='POMPIER', dos_coul=(0.93, 0.9, 0.7))),
    dict(id='secouriste_cr', sexe='F', age=27, ph=dict(gender=0, age=0.51, muscle=0.5, weight=0.52, height=0.5, cupsize=0.5), race=(0.05, 0.75, 0.2),
         hair='ponytail01', cheveux=(0.22, 0.14, 0.09), skin='young_caucasian_female', clothes=['male_worksuit01', 'shoes04'],
         uniforme=dict(haut=(0.8, 0.05, 0.04), bas=MARINE,
                       torse=[(0.0, 0.05, MARINE), (0.14, 0.2, (0.9, 0.9, 0.62)), (0.3, 0.36, (0.9, 0.9, 0.62)), (0.74, 1.01, MARINE)],
                       bras=[(0.0, 0.25, MARINE), (0.5, 0.56, (0.9, 0.9, 0.62)), (0.66, 0.72, (0.9, 0.9, 0.62)), (0.92, 1.01, MARINE)],
                       jambes=[(0.68, 0.73, (0.9, 0.9, 0.62)), (0.8, 0.85, (0.9, 0.9, 0.62))],
                       dos='SECOURISTE', dos_coul=BLANC_P, dos_s=(0.47, 0.63), dos_l=0.2),
         casque=((0.86, 0.1, 0.1), (0.95, 0.95, 0.95))),
    dict(id='secouriste_pc', sexe='M', age=36, ph=dict(gender=1, age=0.58, muscle=0.6, weight=0.6, height=0.57), race=(0.05, 0.9, 0.05),
         hair='short03', cheveux=(0.3, 0.2, 0.12), skin='middleage_caucasian_male', clothes=['male_worksuit01', 'shoes04'],
         uniforme=dict(haut=(1.0, 0.45, 0.08), bas=MARINE,
                       torse=[(0.0, 0.3, MARINE), (0.3, 0.36, BLANC_P), (0.12, 0.17, BLANC_P), (0.92, 1.01, MARINE)],
                       bras=[(0.58, 1.01, MARINE), (0.52, 0.58, BLANC_P), (0.76, 0.82, BLANC_P)],
                       jambes=[(0.68, 0.73, BLANC_P), (0.8, 0.85, BLANC_P)], liseré=(1.0, 0.45, 0.08),
                       dos='SECOURISTE', dos_coul=MARINE, dos_s=(0.47, 0.63)),
         casque=(MARINE, (1.0, 0.45, 0.08))),
]

ANIMS_VICTIME = ['debout', 'marche', 'assis', 'demi_assis', 'allonge', 'inconscient', 'jambes', 'flechi', 'appel', 'pls']
ANIMS_EQUIPE = ['debout', 'marche', 'genou', 'radio', 'porter', 'porter_marche']


def mpfb():
    addon_utils.enable("bl_ext.user_default.mpfb", default_set=True)
    from bl_ext.user_default.mpfb.services.humanservice import HumanService
    return HumanService


def build(spec):
    HS = mpfb()
    info = HS._create_default_human_info_dict()
    ph = dict(gender=0.5, age=0.5, muscle=0.5, weight=0.5, proportions=0.5, height=0.5, cupsize=0.5, firmness=0.5)
    ph.update(spec['ph'])
    a, c, af = spec['race']
    ph['race'] = dict(asian=a, caucasian=c, african=af)
    info['phenotype'] = ph
    info.update(dict(rig='game_engine', eyes='low-poly.mhclo', eyebrows=spec.get('sourcils', 'eyebrow001') + '.mhclo', eyelashes='eyelashes01.mhclo',
                     hair=spec['hair'] + '.mhclo', clothes=[c + '.mhclo' for c in spec['clothes']],
                     skin_mhmat=spec['skin'] + '.mhmat', skin_material_type='MAKESKIN', name=spec['id']))
    s = HS.get_default_deserialization_settings()
    s['subdiv_levels'] = 0
    body = HS.deserialize_from_dict(info, s)
    rig = body.parent
    return rig, body


# ---------------------------------------------------------------- poses

def rest_rel(b):
    return b.parent.matrix_local.inverted() @ b.matrix_local if b.parent else b.matrix_local.copy()


def align(M0, ty, tz=None):
    rot = M0.to_3x3()
    y = rot.col[1].normalized()
    R = y.rotation_difference(ty).to_matrix()
    rot = R @ rot
    if tz is not None:
        z = rot.col[2].normalized()
        t = ty.normalized()
        tzp = (tz - t * tz.dot(t)).normalized()
        zp = (z - t * z.dot(t)).normalized()
        ang = zp.angle(tzp, 0)
        if zp.cross(tzp).dot(t) < 0:
            ang = -ang
        rot = Matrix.Rotation(ang, 3, t) @ rot
    M = rot.to_4x4()
    M.translation = M0.translation
    return M


def solve(rig, spec, lift=0.0):
    """Matrices posées (repère de l'armature) de tous les os pour une pose."""
    G = spec['G'].to_4x4()
    bones = spec['bones']
    posed = {}
    pelvis_head = rig.data.bones['pelvis'].head_local.copy()
    for b in rig.data.bones:                         # ordre parent → enfant
        if b.name == 'Root':
            posed[b.name] = b.matrix_local.copy()
            continue
        if b.parent.name == 'Root':                  # le bassin porte la rotation globale du corps
            T = Matrix.Translation(pelvis_head) @ G @ Matrix.Translation(-pelvis_head)
            M0 = T @ b.matrix_local
        else:
            M0 = posed[b.parent.name] @ rest_rel(b)
        target = bones.get(b.name)
        if target is not None:
            if isinstance(target, tuple):
                ty, tz = target
                M0 = align(M0, (G.to_3x3() @ ty).normalized(), (G.to_3x3() @ tz).normalized())
            else:
                M0 = align(M0, (G.to_3x3() @ target).normalized())
        posed[b.name] = M0
    if lift:
        for k in posed:
            if k != 'Root':
                posed[k] = Matrix.Translation((0, 0, lift)) @ posed[k]
    return posed


def apply_posed(rig, posed):
    for b in rig.data.bones:
        pb = rig.pose.bones[b.name]
        pb.rotation_mode = 'QUATERNION'
        if b.parent:
            basis = rest_rel(b).inverted() @ posed[b.parent.name].inverted() @ posed[b.name]
        else:
            basis = b.matrix_local.inverted() @ posed[b.name]
        loc, q, _ = basis.decompose()
        pb.location = loc
        pb.rotation_quaternion = q
        pb.scale = (1, 1, 1)


def lowest_z(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    z = 1e9
    for o in objs:
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        mw = ev.matrix_world
        for v in me.vertices:
            z = min(z, (mw @ v.co).z)
        ev.to_mesh_clear()
    return z


def pose_on_ground(rig, meshes, spec):
    apply_posed(rig, solve(rig, spec))
    bpy.context.view_layer.update()
    dz = -lowest_z(meshes)
    posed = solve(rig, spec, lift=dz)
    apply_posed(rig, posed)
    bpy.context.view_layer.update()
    return posed


def key_all(rig, frame):
    for pb in rig.pose.bones:
        pb.keyframe_insert('location', frame=frame)
        pb.keyframe_insert('rotation_quaternion', frame=frame)


def make_action(rig, meshes, name, keys, shot=None):
    """keys = [(t_sec, spec)] → action « name » (une image si pose fixe)."""
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    rig.animation_data_create()
    rig.animation_data.action = act
    for t, spec in keys:
        pose_on_ground(rig, meshes, spec)
        key_all(rig, round(t * FPS))
    if shot:
        shot(name, keys)
    # interpolation linéaire pour les cycles (pas d'à-coups au bouclage)
    try:
        for fc in act.fcurves:
            for kp in fc.keyframe_points:
                kp.interpolation = 'LINEAR'
    except AttributeError:   # actions « en couches » (Blender ≥ 4.4)
        for layer in act.layers:
            for strip in layer.strips:
                for cb in strip.channelbags:
                    for fc in cb.fcurves:
                        for kp in fc.keyframe_points:
                            kp.interpolation = 'LINEAR'
    tr = rig.animation_data.nla_tracks.new()
    tr.name = name
    tr.strips.new(name, 0, act)
    tr.mute = True                     # n'influence pas la construction des poses suivantes
    rig.animation_data.action = None
    return act


def anim_keys(name):
    if name == 'marche':
        return P.walk_keys()
    if name == 'porter_marche':
        return P.walk_keys(carry=True)
    if name == 'appel':
        return P.wave_keys()
    if name in ('allonge', 'jambes', 'flechi', 'demi_assis', 'assis', 'pls'):
        return P.breathe_keys(name)
    return [(0, P.POSES[name])]


# ---------------------------------------------------------------- matériaux

def downscale_images(limit=TEX):
    for img in bpy.data.images:
        if img.size[0] > limit or img.size[1] > limit:
            k = limit / max(img.size)
            img.scale(max(1, int(img.size[0] * k)), max(1, int(img.size[1] * k)))


def zone_masks(o, w, h):
    """Masques « haut » et « bas » d'une texture de vêtement, tirés du maillage.

    Chaque île UV (morceau de tissu) est rangée « bas » si ses sommets suivent
    surtout les jambes (groupes thigh/calf/foot), « haut » sinon. Bien plus sûr
    que des rectangles de texture, qui coupaient un jean en deux couleurs.
    Renvoie (haut, bas) en tableaux booléens h × w (lignes de haut en bas), ou None.
    """
    import re
    import numpy as np
    me = o.data
    if not me.uv_layers or not o.vertex_groups:
        return None
    leg = {g.index for g in o.vertex_groups if re.match(r'(thigh|calf|foot|ball)_', g.name)}
    if not leg:
        return None
    legw = np.array([sum(g.weight for g in v.groups if g.group in leg) for v in me.vertices])
    uv = me.uv_layers.active.data
    npoly = len(me.polygons)
    parent = list(range(npoly))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    seen = {}
    for p in me.polygons:
        for li in p.loop_indices:
            key = (me.loops[li].vertex_index, round(uv[li].uv[0], 5), round(uv[li].uv[1], 5))
            q = seen.setdefault(key, p.index)
            if q != p.index:
                a, b = find(q), find(p.index)
                if a != b:
                    parent[b] = a
    tot, cnt = {}, {}
    for p in me.polygons:
        r = find(p.index)
        tot[r] = tot.get(r, 0) + sum(legw[v] for v in p.vertices)
        cnt[r] = cnt.get(r, 0) + len(p.vertices)
    bas = np.zeros((h, w), bool)
    haut = np.zeros((h, w), bool)
    for p in me.polygons:
        r = find(p.index)
        m = bas if tot[r] / cnt[r] > 0.3 else haut
        pts = [(uv[li].uv[0] * w, (1 - uv[li].uv[1]) * h) for li in p.loop_indices]
        for k in range(1, len(pts) - 1):
            (x0, y0), (x1, y1), (x2, y2) = pts[0], pts[k], pts[k + 1]
            xa, xb = int(max(0, min(x0, x1, x2) - 2)), int(min(w, max(x0, x1, x2) + 3))
            ya, yb = int(max(0, min(y0, y1, y2) - 2)), int(min(h, max(y0, y1, y2) + 3))
            if xa >= xb or ya >= yb:
                continue
            yy, xx = np.mgrid[ya:yb, xa:xb] + 0.5
            den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
            if abs(den) < 1e-9:
                continue
            l0 = ((y1 - y2) * (xx - x2) + (x2 - x1) * (yy - y2)) / den
            l1 = ((y2 - y0) * (xx - x2) + (x0 - x2) * (yy - y2)) / den
            e = 2.0 / max(abs(den), 1e-6) ** 0.5           # marge d'environ 2 pixels (couture)
            m[ya:yb, xa:xb] |= (l0 >= -e) & (l1 >= -e) & (1 - l0 - l1 >= -e)
    return haut, bas


def recolor(meshes, rules):
    """Recolore une partie d'une texture de vêtement (zones bleues saturées dans un rectangle UV).

    rules = [(nom_vêtement, (x0, y0, x1, y1) en fractions de l'image depuis le haut, (r, g, b)[, sat_min])]
    Une règle avec sat_min vise le bas (pantalon), sans : le haut ; la zone vient
    des îles UV du vêtement (zone_masks), le rectangle ne sert que s'il couvre
    toute l'image (tenue entière) ou si le maillage n'a pas de groupes de jambes.
    La luminosité d'origine est gardée (plis, coutures), seule la teinte change.
    """
    import numpy as np
    for rule in rules:
        garment, box, rgb = rule[:3]
        smin = rule[3] if len(rule) > 3 else 0.3
        for o in meshes:
            if garment not in o.name:
                continue
            for slot in o.material_slots:
                nt = slot.material.node_tree
                tex = nt.nodes.get('diffuseTexture')
                if not tex or not tex.image:
                    continue
                img = tex.image.copy()
                img.name = o.name + '.recolor'
                w, h = img.size
                px = np.empty(w * h * 4, np.float32)
                img.pixels.foreach_get(px)
                px = px.reshape(h, w, 4)[::-1]            # lignes de haut en bas
                im = px[..., :3]
                mx, mn = im.max(2), im.min(2)
                sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
                d = np.maximum(mx - mn, 1e-6)
                r, g, b = im[..., 0], im[..., 1], im[..., 2]
                hue = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) / 6
                yy, xx = np.mgrid[0:h, 0:w]
                x0, y0, x1, y1 = box
                zone = (xx >= x0 * w) & (xx < x1 * w) & (yy >= y0 * h) & (yy < y1 * h)
                masks = None if tuple(box) == (0, 0, 1, 1) else zone_masks(o, w, h)
                if masks is not None:
                    zone = masks[1] if len(rule) > 3 else masks[0]
                m = (sat > smin) & (hue > 0.5) & (hue < 0.72) & (mx > 0.06) & zone
                if m.any():
                    vm = mx[m].mean()
                    im[m] = np.clip(np.array(rgb, np.float32)[None, :] * (mx[m] / vm)[:, None], 0, 1)
                    px[..., :3] = im
                img.pixels.foreach_set(px[::-1].ravel())
                img.pack()
                tex.image = img


def tint_hair(meshes, hair, rgb):
    """Couleur des cheveux : luminance de la texture d'origine × teinte voulue (mèches gardées)."""
    import numpy as np
    for o in meshes:
        if hair not in o.name:
            continue
        for slot in o.material_slots:
            nt = slot.material.node_tree
            for tex in [n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image and 'normal' not in n.image.name.lower()][:1]:
                img = tex.image.copy()
                img.name = o.name + '.teinte'
                w, h = img.size
                px = np.empty(w * h * 4, np.float32)
                img.pixels.foreach_get(px)
                px = px.reshape(h, w, 4)
                lum = px[..., :3] @ np.array([0.3, 0.59, 0.11], np.float32)
                a = px[..., 3] > 0.05
                ref = lum[a].mean() if a.any() else 0.2
                px[..., :3] = np.clip(np.array(rgb, np.float32)[None, None, :] * (lum / max(ref, 1e-3))[..., None], 0, 1)
                img.pixels.foreach_set(px.ravel())
                img.pack()
                tex.image = img


def bake_flat_textures(meshes):
    """glTF ne comprend que le Principled BSDF : on vérifie que chaque matériau en a un."""
    for o in meshes:
        for slot in o.material_slots:
            m = slot.material
            if m and m.use_nodes and not any(n.type == 'BSDF_PRINCIPLED' for n in m.node_tree.nodes):
                print('  ! matériau sans Principled BSDF :', m.name)


def _srgb_lin(c):
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def positions(o):
    """Sommets (monde) avec les formes du corps appliquées (clés de forme), sans modificateurs :
    même ordre et même nombre que o.data.vertices."""
    import numpy as np
    etat = [(m, m.show_viewport) for m in o.modifiers]
    for m, _ in etat:
        m.show_viewport = False
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    ev = o.evaluated_get(dg)
    me = ev.to_mesh()
    P = np.array([tuple(o.matrix_world @ v.co) for v in me.vertices], np.float32)
    ev.to_mesh_clear()
    for m, v in etat:
        m.show_viewport = v
    bpy.context.evaluated_depsgraph_get().update()
    assert len(P) == len(o.data.vertices)
    return P


def _raster(o, P, R, w, h, couleur, garder=None):
    """Peint, pixel par pixel, les triangles UV du maillage o.
    P : positions (monde) des sommets ; R : région de chaque sommet ;
    couleur(région, côté, points) → couleurs ; garder(région, côté, points) → masque des points à peindre."""
    import numpy as np
    me = o.data
    uv = me.uv_layers.active.data
    out = np.zeros((h, w, 3), np.float32)
    done = np.zeros((h, w), bool)
    for p in me.polygons:
        vs = list(p.vertices)
        regs = [R[v] for v in vs]
        reg = max(set(regs), key=regs.count)
        if reg is None:
            continue
        pts = [(uv[li].uv[0] * w, (1 - uv[li].uv[1]) * h) for li in p.loop_indices]
        for k in range(1, len(pts) - 1):
            ids = (0, k, k + 1)
            (x0, y0), (x1, y1), (x2, y2) = (pts[i] for i in ids)
            xa, xb = int(max(0, min(x0, x1, x2) - 2)), int(min(w, max(x0, x1, x2) + 3))
            ya, yb = int(max(0, min(y0, y1, y2) - 2)), int(min(h, max(y0, y1, y2) + 3))
            if xa >= xb or ya >= yb:
                continue
            den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
            if abs(den) < 1e-9:
                continue
            yy, xx = np.mgrid[ya:yb, xa:xb] + 0.5
            l0 = ((y1 - y2) * (xx - x2) + (x2 - x1) * (yy - y2)) / den
            l1 = ((y2 - y0) * (xx - x2) + (x0 - x2) * (yy - y2)) / den
            l2 = 1 - l0 - l1
            e = 2.0 / max(abs(den), 1e-6) ** 0.5
            m = (l0 >= -e) & (l1 >= -e) & (l2 >= -e)
            if not m.any():
                continue
            L = np.stack([l0[m], l1[m], l2[m]], 1).clip(0, 1)
            L /= L.sum(1, keepdims=True)
            Q = L @ P[[vs[i] for i in ids]]
            c = couleur(reg[0], reg[1], Q)
            if garder is not None:
                g = garder(reg[0], reg[1], Q)
                mm = np.zeros_like(m)
                mm[m] = g
                m = mm
                c = c[g]
            out[ya:yb, xa:xb][m] = c
            done[ya:yb, xa:xb] |= m
    return out, done


def _texture(o):
    import numpy as np
    for sl in o.material_slots:
        if sl.material and sl.material.node_tree.nodes.get('diffuseTexture') and sl.material.node_tree.nodes['diffuseTexture'].image:
            tex = sl.material.node_tree.nodes['diffuseTexture']
            w, h = tex.image.size
            px = np.empty(w * h * 4, np.float32)
            tex.image.pixels.foreach_get(px)
            return sl, tex, px.reshape(h, w, 4)[::-1].copy()
    return None, None, None


def _poser(tex, px, nom):
    img = tex.image.copy()
    img.name = nom
    img.pixels.foreach_set(px[::-1].ravel())
    img.pack()
    tex.image = img


def peindre_uniforme(rig, meshes, u, garment='worksuit01'):
    """Repeint la combinaison (et les manches longues, sur les bras) d'après la planche dessinée.

    Chaque pixel de texture est rattaché au point du vêtement qu'il couvre
    (position au repos, interpolée dans le triangle) : torse (hauteur relative
    s du bassin au cou), bras ou jambe (position t le long du membre, de
    l'épaule au poignet, de la hanche à la cheville), devant ou dans le dos.
    Bandes, col, poignets, liseré et inscription du dos en découlent. Les plis
    de la texture d'origine sont gardés (luminance)."""
    import re
    import numpy as np
    from PIL import Image, ImageDraw, ImageFont
    o = next((m for m in meshes if garment in m.name), None)
    if o is None:
        return
    RW = rig.matrix_world
    B = {b.name: (RW @ b.head_local, RW @ b.tail_local) for b in rig.data.bones}
    zp, zn = B['pelvis'][0].z, B['neck_01'][0].z
    yc = B['spine_03'][0].y
    yeux = [m for m in meshes if re.search(r'eye', m.name, re.I) and not re.search(r'brow|lash', m.name, re.I)]
    av = -1.0
    if yeux:
        ye = float(positions(yeux[0])[:, 1].mean())
        av = 1.0 if ye > B['head'][0].y else -1.0             # signe de y vers l'avant
    seg = {}
    for sd in ('l', 'r'):
        seg['bras', sd] = (np.array(B[f'upperarm_{sd}'][0]), np.array(B[f'hand_{sd}'][0]))
        seg['jambe', sd] = (np.array(B[f'thigh_{sd}'][0]), np.array(B[f'foot_{sd}'][0]))

    def regions(ob):
        os_ = set(rig.data.bones.keys())
        gname = {g.index: g.name for g in ob.vertex_groups if g.name in os_}
        out = []
        for v in ob.data.vertices:
            best, bw = '', 0
            for g in v.groups:
                if g.weight > bw and g.group in gname:
                    best, bw = gname[g.group], g.weight
            m = re.match(r'(upperarm|lowerarm|hand)_(l|r)', best)
            if m:
                out.append(('bras', m.group(2)))
                continue
            m = re.match(r'(thigh|calf|foot|ball)_(l|r)', best)
            out.append(('jambe', m.group(2)) if m else ('torse', None))
        return out

    txt = u.get('dos')
    if txt:
        f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 120)
        tw = int(f.getlength(txt)) + 20
        lab = Image.new('L', (tw, 150), 0)
        ImageDraw.Draw(lab).text((10, 5), txt, font=f, fill=255)
        lab = np.asarray(lab, np.float32) / 255
        s0, s1 = u.get('dos_s', (0.58, 0.74))
        largeur = u.get('dos_l', min(0.25, 0.034 * len(txt)))   # m (sur le plat du dos)

    def tparam(reg, sd, Q):
        A, Bp = seg[reg, sd]
        d = Bp - A
        return A, d, ((Q - A) @ d) / (d @ d)

    def couleur(reg, sd, Q):
        n = len(Q)
        if reg == 'torse':
            s = (Q[:, 2] - zp) / (zn - zp)
            base = np.tile(np.array(u['haut'], np.float32), (n, 1))
            for (a, b, c) in u.get('torse', []):
                base[(s >= a) & (s < b)] = c
            base[s < 0] = u['bas']                             # sous la ceinture : le pantalon
            dos = (Q[:, 1] - yc) * av < 0
            if u.get('badge') is not None:                     # badge nominatif, poitrine gauche
                m = ~dos & (s > 0.6) & (s < 0.67) & (Q[:, 0] * -av > 0.035) & (np.abs(Q[:, 0]) < 0.11)
                base[m] = u['badge']
            if txt:
                ss = (s - s0) / (s1 - s0)
                xx = (Q[:, 0] * av) / largeur + 0.5
                m = dos & (ss > 0) & (ss < 1) & (xx > 0) & (xx < 1)
                if m.any():
                    iy = ((1 - ss[m]) * (lab.shape[0] - 1)).astype(int)
                    ix = (xx[m] * (lab.shape[1] - 1)).astype(int)
                    a = lab[iy, ix][:, None]
                    base[m] = base[m] * (1 - a) + np.array(u['dos_coul'], np.float32) * a
            return base
        A, d, t = tparam(reg, sd, Q)
        cle = 'bras' if reg == 'bras' else 'jambes'
        base = np.tile(np.array(u['haut'] if reg == 'bras' else u['bas'], np.float32), (n, 1))
        for (a, b, c) in u.get(cle, []):
            base[(t >= a) & (t < b)] = c
        if reg == 'jambe' and u.get('liseré') is not None:     # liseré sur le côté extérieur
            r = Q - (A + np.clip(t, 0, 1)[:, None] * d)
            r[:, 2] = 0
            nr = np.linalg.norm(r, axis=1) + 1e-6
            cote = 1.0 if A[0] > 0 else -1.0
            base[(r[:, 0] * cote / nr > 0.93) & (t > 0.05)] = u['liseré']
        return base

    # 1. la combinaison
    sl, tex, px = _texture(o)
    h, w = px.shape[:2]
    lum = px[..., :3] @ np.array([0.3, 0.59, 0.11], np.float32)
    haut_m, bas_m = zone_masks(o, w, h)
    P = positions(o)
    out, done = _raster(o, P, regions(o), w, h, couleur)
    for zone in (haut_m, bas_m):
        z = zone & done
        if z.any():
            k = 1 + (np.clip(lum / max(lum[z].mean(), 1e-3), 0.6, 1.2) - 1) * 0.55   # plis adoucis (bretelles du bleu de travail)
            px[..., :3] = np.where(z[..., None], np.clip(out * k[..., None], 0, 1), px[..., :3])
    _poser(tex, px, o.name + '.uniforme')
    bsdf = next((n for n in sl.material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if bsdf:
        bsdf.inputs['Roughness'].default_value = 0.8
    # 2. manches longues peintes sur les bras (la combinaison CC0 est à manches courtes)
    if u.get('manches', True):
        body = next(m for m in meshes if re.search(r'body', m.name, re.I))
        sl, tex, px = _texture(body)
        if tex is None:
            return
        h, w = px.shape[:2]
        Pb = positions(body)
        Rb = [r if r[0] == 'bras' else None for r in regions(body)]

        def bras(reg, sd, Q):
            return tparam(reg, sd, Q)[2] < 0.93
        out, done = _raster(body, Pb, Rb, w, h, couleur, garder=bras)
        if done.any():
            lb = px[..., :3] @ np.array([0.3, 0.59, 0.11], np.float32)
            k = np.clip(lb / max(lb[done].mean(), 1e-3), 0.8, 1.1)[..., None]
            px[..., :3] = np.where(done[..., None], np.clip(out * k, 0, 1), px[..., :3])
            _poser(tex, px, body.name + '.manches')


def casque(rig, meshes, coul, bande):
    """Casque de secouriste : calotte, visière, jugulaire, bande centrale ; suit l'os de la tête."""
    import bmesh
    body = next(m for m in meshes if 'body' in m.name.lower())
    gi = body.vertex_groups.get('head')
    aides = {g.index for g in body.vertex_groups if g.name in ('HelperGeometry', 'JointCubes')}
    PB = positions(body)
    pts = [Vector(PB[v.index]) for v in body.data.vertices
           if any(g.group == gi.index and g.weight > 0.5 for g in v.groups) and not any(g.group in aides for g in v.groups)]
    xs, ys, zs = [p.x for p in pts], [p.y for p in pts], [p.z for p in pts]
    top = max(zs)
    cx = (min(xs) + max(xs)) / 2
    cy = (min(ys) + max(ys)) / 2
    rx = (max(xs) - min(xs)) / 2 + 0.028
    ry = (max(ys) - min(ys)) / 2 + 0.03
    zc = top - 0.085
    me = bpy.data.meshes.new('casque')
    bm = bmesh.new()
    seg, rings = 24, 9
    verts = []
    for i in range(rings + 1):
        a = (math.pi / 2) * i / rings                        # du bord (0) au sommet
        row = []
        for j in range(seg):
            th = 2 * math.pi * j / seg
            row.append(bm.verts.new((cx + rx * math.cos(a) * math.cos(th), cy + ry * math.cos(a) * math.sin(th), zc + 0.115 * math.sin(a))))
        verts.append(row)
    for i in range(rings):
        for j in range(seg):
            bm.faces.new((verts[i][j], verts[i][(j + 1) % seg], verts[i + 1][(j + 1) % seg], verts[i + 1][j]))
    # rebord (épaisseur) et visière vers l'avant
    bas = [bm.verts.new((v.co.x + (v.co.x - cx) * 0.06, v.co.y + (v.co.y - cy) * 0.06, v.co.z - 0.012)) for v in verts[0]]
    for j in range(seg):
        bm.faces.new((bas[j], bas[(j + 1) % seg], verts[0][(j + 1) % seg], verts[0][j]))
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new('casque', me)
    bpy.context.scene.collection.objects.link(ob)
    m1 = bpy.data.materials.new('casque_coque')
    m1.use_nodes = True
    b1 = m1.node_tree.nodes['Principled BSDF']
    b1.inputs['Base Color'].default_value = (*_srgb_lin(coul), 1)
    b1.inputs['Roughness'].default_value = 0.35
    m2 = bpy.data.materials.new('casque_bande')
    m2.use_nodes = True
    b2 = m2.node_tree.nodes['Principled BSDF']
    b2.inputs['Base Color'].default_value = (*_srgb_lin(bande), 1)
    b2.inputs['Roughness'].default_value = 0.4
    me.materials.append(m1)
    me.materials.append(m2)
    for p in me.polygons:                                    # bande centrale avant-arrière + bandeau bas
        c = p.center
        if abs(c.x - cx) < rx * 0.16 and c.z > zc + 0.04 or (zc - 0.02 < c.z < zc + 0.025):
            p.material_index = 1
        p.use_smooth = True
    g = ob.vertex_groups.new(name='head')
    g.add(list(range(len(me.vertices))), 1.0, 'REPLACE')
    ob.parent = rig
    mod = ob.modifiers.new('Armature', 'ARMATURE')
    mod.object = rig
    meshes.append(ob)


# ---------------------------------------------------------------- export

def export(spec, anims, preview=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    t0 = time.time()
    rig, body = build(spec)
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    if 'teintes' in spec:
        recolor(meshes, spec['teintes'])
    if 'cheveux' in spec:
        tint_hair(meshes, spec['hair'], spec['cheveux'])
    if 'uniforme' in spec:
        peindre_uniforme(rig, meshes, spec['uniforme'])
    if 'casque' in spec:
        casque(rig, meshes, *spec['casque'])
    bake_flat_textures(meshes)
    shot = setup_preview(rig, meshes, spec) if preview else None
    for name in anims:
        make_action(rig, meshes, name, anim_keys(name), shot)
    downscale_images(spec.get('tex', TEX))
    for tr in rig.animation_data.nla_tracks:
        tr.mute = False
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.object.select_all(action='SELECT')
    path = os.path.join(OUT, spec['id'] + '.glb')
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=False,
        export_apply=True, export_animations=True, export_animation_mode='NLA_TRACKS',
        export_force_sampling=True, export_frame_step=1, export_optimize_animation_size=True,
        export_image_format='WEBP', export_image_quality=82,
        export_skins=True, export_morph=False, export_def_bones=True, export_leaf_bone=False,
        export_yup=True, export_texcoords=True, export_normals=True, export_materials='EXPORT',
    )
    print(f"{spec['id']}: {os.path.getsize(path) / 1e6:.1f} Mo en {time.time() - t0:.0f} s")


def setup_preview(rig, meshes, spec):
    """Planche de contrôle : chaque pose rendue de 3/4 (Cycles CPU, rapide)."""
    scn = bpy.context.scene
    scn.render.engine = 'CYCLES'
    scn.cycles.samples = 12
    scn.render.resolution_x, scn.render.resolution_y = 360, 360
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scn.collection.objects.link(cam)
    scn.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 2.4
    for loc, en in [((3, -3, 4), 900), ((-3, -2, 2), 300), ((0, 3, 3), 400)]:
        l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'AREA'))
        l.data.energy, l.data.size = en, 2
        l.location = loc
        scn.collection.objects.link(l)
        tc = l.constraints.new('TRACK_TO')
        tc.target = rig
    scn.world = bpy.data.worlds.new('w')
    scn.world.color = (0.08, 0.08, 0.09)
    d = os.path.join(os.path.dirname(__file__), 'apercus')
    os.makedirs(d, exist_ok=True)

    def shot(name, keys):
        rig.animation_data.action = None
        posed = pose_on_ground(rig, meshes, keys[len(keys) // 4][1])
        c = posed['pelvis'].translation
        cam.location = (c.x + 3.2, c.y - 3.2, c.z + 2.4)
        cam.rotation_euler = (math.radians(62), 0, math.radians(45))
        scn.render.filepath = os.path.join(d, f"{spec['id']}-{name}.png")
        bpy.ops.render.render(write_still=True)
    return shot


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    only = None
    if '--only' in args:
        only = set(args[args.index('--only') + 1].split(','))
    preview = '--preview' in args
    index = []
    for spec in CAST + EQUIPES:
        role = 'equipe' if spec in EQUIPES else 'victime'
        anims = ANIMS_EQUIPE if role == 'equipe' else ANIMS_VICTIME
        index.append(dict(id=spec['id'], role=role, sexe=spec['sexe'], age=spec['age'], anims=anims))
        if only and spec['id'] not in only:
            continue
        export(spec, anims, preview)
    with open(os.path.join(OUT, 'index.json'), 'w') as f:
        json.dump(dict(persos=index), f, ensure_ascii=False, indent=1)
