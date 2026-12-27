"""
Lumière précalculée des décors (Cycles)
=======================================
Appelé par les scripts de lieu avant l'export :

  cuire(lum, soleil, ciel)
    1. réunit tout le décor en un seul objet et lui donne un second jeu
       d'UV (« Lumiere ») : chaque surface a sa place dans un atlas ;
    2. Cycles calcule la lumière reçue partout (lampes fixes, enseignes,
       ciel, rebonds colorés, ombres douces) → scenarios/<id>/lumiere.webp ;
    3. la même chose en l'air, sur une grille de sondes à six faces, pour
       éclairer les personnages comme le décor → scenarios/<id>/sondes.png.

Les lampes qui bougent (torche, gyrophares, flammes) restent en temps réel.
Codage des deux images : sRGB 8 bits, valeur 1 = PLAFOND (js/vue3d/lumiere3d.js).
Une carte graphique est utilisée si Blender en voit une, sinon le processeur.
"""

import bpy
import json
import math
import os
import time

import numpy as np
from PIL import Image

import lieu

PLAFOND = 1.0                   # éclairement (÷ π) codé par la valeur 255
PAS = 1.0                       # sondes : une tous les mètres
FIXES = {'exit', 'bar', 'hall', 'scene', 'chaud', 'applique', 'rue', 'enseigne', 'pma', 'regie', 'secours', 'neon', 'guirlande', 'globe', 'phare'}
# couleur, puissance (W) : mêmes teintes que l'ancien éclairage temps réel
LAMPES = {
    'exit': ((0.03, 1, 0.16), 16), 'bar': ((1, 0.5, 0.18), 80), 'hall': ((1, 0.87, 0.73), 90), 'chaud': ((1, 0.53, 0.22), 45),
    'applique': ((1, 0.52, 0.2), 55), 'rue': ((1, 0.5, 0.16), 420), 'enseigne': ((1, 0.02, 0.01), 130), 'pma': ((1, 0.97, 0.92), 130),
    'regie': ((0.1, 0.22, 1), 20), 'secours': ((1, 0.03, 0.015), 95), 'neon': ((0.72, 0.85, 1), 120), 'guirlande': ((1, 0.53, 0.16), 60),
    'globe': ((1, 0.68, 0.36), 330), 'phare': ((1, 0.87, 0.6), 60),
}
SCENE = [(1, 0.05, 0.32), (0.1, 0.15, 1), (1, 0.46, 0.06)]


def moteur():
    """Cycles, sur la carte graphique si possible."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    pref = bpy.context.preferences.addons['cycles'].preferences
    for genre in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL'):
        try:
            pref.compute_device_type = genre
            pref.get_devices()
        except TypeError:
            continue
        cartes = [d for d in pref.devices if d.type == genre]
        if cartes:
            for d in pref.devices:
                d.use = d.type == genre
            sc.cycles.device = 'GPU'
            print('Calcul sur', cartes[0].name)
            return
    sc.cycles.device = 'CPU'
    print('Calcul sur le processeur')


def poser_lampes(lum, soleil, ciel):
    obs, n = [], 0
    for l in lum:
        t = l['type']
        if t not in FIXES:
            continue
        if t == 'scene':
            if 'cible' not in l:
                continue
            d = bpy.data.lights.new(t, 'SPOT')
            d.energy, d.color, d.spot_size, d.spot_blend = 700, SCENE[n % 3], 1.0, 0.6
            n += 1
        else:
            d = bpy.data.lights.new(t, 'POINT')
            d.color, d.energy = LAMPES[t][0], LAMPES[t][1] * l.get('i', 1)
        d.shadow_soft_size = 0.12
        o = bpy.data.objects.new(t, d)
        o.location = (l['x'], -l['y'], l.get('h', 5.5 if t == 'rue' else 2.6))
        if 'cible' in l:
            from mathutils import Vector
            o.rotation_euler = (Vector((l['cible'][0], -l['cible'][1], 1.1)) - o.location).to_track_quat('-Z', 'Y').to_euler()
        obs.append(o)
    s = bpy.data.lights.new('lune', 'SUN')
    s.energy, s.color, s.angle = soleil, (0.42, 0.5, 1.0), math.radians(6)
    o = bpy.data.objects.new('lune', s)
    o.rotation_euler = (math.radians(32), math.radians(-24), 0)
    obs.append(o)
    for o in obs:
        bpy.context.scene.collection.objects.link(o)
    w = bpy.data.worlds.new('nuit')
    w.use_nodes = True
    f = w.node_tree.nodes['Background']
    f.inputs['Color'].default_value, f.inputs['Strength'].default_value = (0.36, 0.44, 0.75, 1), ciel
    bpy.context.scene.world = w
    return obs


def reunir():
    """Tout le décor en un objet, second jeu d'UV sans chevauchement."""
    bpy.context.view_layer.update()
    obs = [o for o in bpy.context.scene.objects if o.type == 'MESH' and len(o.data.polygons)]
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        if o.data.users > 1:
            o.data = o.data.copy()
        if o.data.uv_layers:                      # un seul nom d'UV, sinon la réunion en crée plusieurs
            o.data.uv_layers.active.name = 'UVMap'
            o.data.uv_layers['UVMap'].active_render = True
        else:
            o.data.uv_layers.new(name='UVMap')
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ob.name = ob.data.name = 'decor'
    for o in [o for o in bpy.context.scene.objects if o.type == 'EMPTY']:
        bpy.data.objects.remove(o)
    for n in [u.name for u in ob.data.uv_layers if u.name != 'UVMap']:
        ob.data.uv_layers.remove(ob.data.uv_layers[n])
    uv = ob.data.uv_layers.new(name='Lumiere')
    ob.data.uv_layers.active = uv
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, correct_aspect=False, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='AXIS_ALIGNED', scale=True, margin_method='FRACTION', margin=1.4 / 4096, shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


def lampes_transparentes(ob):
    """Un globe ou un tube ne doit pas faire d'ombre à la lampe qu'il contient ; rend de quoi tout remettre."""
    remis = []
    for m in ob.data.materials:
        p = m.node_tree.nodes.get('Principled BSDF')
        if not p or p.inputs['Emission Strength'].default_value < 1.5 or max(p.inputs['Emission Color'].default_value[:3]) < 0.1:
            continue
        nt = m.node_tree
        sortie = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        chemin, vide, mix = (nt.nodes.new('ShaderNode' + n) for n in ('LightPath', 'BsdfTransparent', 'MixShader'))
        nt.links.new(chemin.outputs['Is Shadow Ray'], mix.inputs[0])
        nt.links.new(p.outputs[0], mix.inputs[1])
        nt.links.new(vide.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], sortie.inputs[0])
        remis.append((nt, p, sortie, (chemin, vide, mix)))

    def remettre():
        for nt, p, sortie, ajouts in remis:
            for n in ajouts:
                nt.nodes.remove(n)
            nt.links.new(p.outputs[0], sortie.inputs[0])
    return remettre


def cible(ob, img):
    """L'image à remplir, active dans chaque matériau de l'objet."""
    for m in ob.data.materials:
        if not m.use_nodes:
            m.use_nodes = True
        n = m.node_tree.nodes.new('ShaderNodeTexImage')
        n.name = 'cuisson'
        n.image = img
        m.node_tree.nodes.active = n


def ranger(ob):
    for m in ob.data.materials:
        n = m.node_tree.nodes.get('cuisson')
        if n:
            m.node_tree.nodes.remove(n)


def cuisson(ob, taille, ech, marge):
    img = bpy.data.images.new('cuisson', *taille, float_buffer=True, alpha=True)
    img.colorspace_settings.name = 'Non-Color'
    img.generated_color = (0, 0, 0, 0)
    cible(ob, img)
    sc = bpy.context.scene
    sc.cycles.samples = ech
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.max_bounces, sc.cycles.diffuse_bounces = 5, 4
    sc.cycles.sample_clamp_indirect = 1.5
    sc.cycles.caustics_reflective = sc.cycles.caustics_refractive = False
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=marge, margin_type='EXTEND', use_clear=True)
    a = np.empty(taille[0] * taille[1] * 4, np.float32)
    img.pixels.foreach_get(a)
    ranger(ob)
    bpy.data.images.remove(img)
    return a.reshape(taille[1], taille[0], 4)[::-1]


def debruiter(rgb):
    """Débruiteur de Cycles (OpenImageDenoise) : l'atlas, projeté sur un écran lumineux, est « photographié »."""
    H, W = rgb.shape[:2]
    src = bpy.data.images.new('bruit', W, H, float_buffer=True)
    src.colorspace_settings.name = 'Non-Color'
    src.pixels.foreach_set(np.dstack([rgb, np.ones((H, W), np.float32)])[::-1].astype(np.float32).ravel())
    sc = bpy.data.scenes.new('debruitage')
    me = bpy.data.meshes.new('ecran')
    me.from_pydata([(-0.5, -0.5, 0), (0.5, -0.5, 0), (0.5, 0.5, 0), (-0.5, 0.5, 0)], [], [(0, 1, 2, 3)])
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', [0, 0, 1, 0, 1, 1, 0, 1])
    m = bpy.data.materials.new('ecran')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    i, e, o = nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeEmission'), nt.nodes.new('ShaderNodeOutputMaterial')
    i.image, i.interpolation = src, 'Closest'
    nt.links.new(i.outputs[0], e.inputs[0])
    nt.links.new(e.outputs[0], o.inputs[0])
    me.materials.append(m)
    sc.collection.objects.link(bpy.data.objects.new('ecran', me))
    cam = bpy.data.cameras.new('ecran')
    cam.type, cam.ortho_scale = 'ORTHO', 1.0
    co = bpy.data.objects.new('oeil', cam)
    co.location = (0, 0, 1)
    sc.collection.objects.link(co)
    sc.camera = co
    sc.render.engine = 'CYCLES'
    sc.render.resolution_x, sc.render.resolution_y = W, H
    sc.render.filter_size = 0.01
    sc.cycles.samples, sc.cycles.use_denoising = 1, True
    sc.cycles.denoising_input_passes = 'RGB'
    sc.cycles.pixel_filter_type = 'BOX'
    sc.view_settings.view_transform = 'Raw'
    sc.render.image_settings.file_format = 'OPEN_EXR'
    sc.render.filepath = os.path.join(lieu.TMP, 'cuisson_nette.exr')
    bpy.ops.render.render(write_still=True, scene=sc.name)
    res = bpy.data.images.load(sc.render.filepath)
    res.colorspace_settings.name = 'Non-Color'
    a = np.empty(W * H * 4, np.float32)
    res.pixels.foreach_get(a)
    bpy.data.scenes.remove(sc)
    return a.reshape(H, W, 4)[::-1, :, :3]


def coder(rgb):
    v = np.clip(rgb / PLAFOND, 0, 1)
    s = np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.maximum(v, 1e-9), 1 / 2.4) - 0.055) * 255
    return np.clip(s + np.random.default_rng(1).uniform(-0.5, 0.5, s.shape[:2])[..., None] + 0.5, 0, 255).astype(np.uint8)


def boucher(rgb, plein, tours=24):
    """Étale les couleurs dans les vides (joints de l'atlas, sondes dans les murs)."""
    rgb, plein = rgb.copy(), plein.copy()
    ax = tuple(range(plein.ndim))
    for _ in range(tours):
        if plein.all():
            break
        s, n = np.zeros_like(rgb), np.zeros(plein.shape, np.float32)
        for a in ax:
            for d in (1, -1):
                p = np.roll(plein, d, a)
                s += np.roll(rgb, d, a) * p[..., None]
                n += p
        neuf = ~plein & (n > 0)
        rgb[neuf] = s[neuf] / n[neuf][:, None]
        plein |= neuf
    return rgb


def sondes(ob, z0, z1, ech):
    """Grille de sondes : six petites faces par point (est, ouest, haut, bas, sud, nord)."""
    nx, ny, nz = int(math.ceil(lieu.W_M / PAS)) + 1, int(math.ceil(lieu.H_M / PAS)) + 1, int(math.ceil((z1 - z0) / PAS)) + 1
    N = nx * ny * nz
    # image : une colonne par point (x), une ligne par (face, niveau, y)
    X, Z, Y = np.meshgrid(np.arange(nx), np.arange(nz), np.arange(ny), indexing='ij')
    dirs = [((1, 0, 0), (0, 1, 0), (0, 0, 1)), ((-1, 0, 0), (0, 0, 1), (0, 1, 0)), ((0, 0, 1), (1, 0, 0), (0, 1, 0)),
            ((0, 0, -1), (0, 1, 0), (1, 0, 0)), ((0, -1, 0), (1, 0, 0), (0, 0, 1)), ((0, 1, 0), (0, 0, 1), (1, 0, 0))]
    co, uv = [], []
    W, H = nx, 6 * nz * ny
    c = np.stack([X * PAS, -Y * PAS, z0 + Z * PAS], -1).reshape(-1, 3).astype(np.float32)
    ix, iz, iy = X.ravel(), Z.ravel(), Y.ravel()
    r = 0.02
    for f, (n, u, v) in enumerate(dirs):
        n, u, v = (np.array(q, np.float32) for q in (n, u, v))
        lig = (f * nz + iz) * ny + iy
        for su, sv in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            co.append(c + n * 0.03 + u * su * r + v * sv * r)
            uv.append(np.stack([(ix + 0.5 + su * 0.62) / W, 1 - (lig + 0.5 + sv * 0.62) / H], -1))
    co = np.stack([np.stack(co[f * 4:f * 4 + 4], 1) for f in range(6)]).reshape(-1, 3)
    uv = np.stack([np.stack(uv[f * 4:f * 4 + 4], 1) for f in range(6)]).reshape(-1, 2)
    me = bpy.data.meshes.new('sondes')
    me.from_pydata(co.tolist(), [], np.arange(len(co)).reshape(-1, 4).tolist())
    me.uv_layers.new(name='Lumiere').data.foreach_set('uv', uv.astype(np.float32).ravel())
    mat = bpy.data.materials.new('sonde')
    mat.use_nodes = True
    me.materials.append(mat)
    so = bpy.data.objects.new('sondes', me)
    bpy.context.scene.collection.objects.link(so)
    for a in ('visible_diffuse', 'visible_glossy', 'visible_transmission', 'visible_volume_scatter', 'visible_shadow'):
        setattr(so, a, False)
    a = cuisson(so, (W, H), ech, 0)[..., :3].reshape(6, nz, ny, nx, 3)
    bpy.data.objects.remove(so)
    # sondes enfermées dans un mur ou un meuble : un rayon vers le haut, le bas ou les côtés touche l'envers d'une face
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    bvh = BVHTree.FromPolygons([v.co for v in ob.data.vertices], [p.vertices for p in ob.data.polygons])
    libre = np.ones((nz, ny, nx), bool)
    for p, i, j, l in zip(c, ix, iz, iy):
        dos = sum(1 for d in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))
                  if (h := bvh.ray_cast(Vector(p), Vector(d), 3.0))[0] is not None and h[1].dot(Vector(d)) > 0.1)
        libre[j, l, i] = dos < 2
    print(f'sondes : {N}, {(~libre).sum()} dans la matière')
    a = np.stack([boucher(a[f], libre, 6) for f in range(6)])
    Image.fromarray(coder(a.reshape(H, W, 3))).save(os.path.join(lieu.SC, 'sondes.png'), optimize=True)
    return {'nx': nx, 'ny': ny, 'nz': nz, 'pas': PAS, 'z0': z0}


def cuire(lum, soleil=0.1, ciel=0.1, z=(0.3, 5.3), taille=2048, ech=64, force=1.0):
    """→ description à ranger dans lumieres.json ('cuisson')"""
    t0 = time.time()
    essai = os.environ.get('CUISSON_ECH')         # essai rapide : CUISSON_ECH=8
    ech = int(essai) if essai else ech
    moteur()
    lampes = poser_lampes(lum, soleil, ciel)
    ob = reunir()
    remettre = lampes_transparentes(ob)
    print(f'atlas prêt ({time.time() - t0:.0f} s)', flush=True)
    a = cuisson(ob, (taille, taille), ech, 0)
    plein = a[..., 3] > 0.5
    print(f'lumière calculée ({time.time() - t0:.0f} s), atlas rempli à {plein.mean() * 100:.0f} %', flush=True)
    rgb = debruiter(boucher(a[..., :3], plein))
    print('éclairement : médiane', np.round(np.median(rgb[plein], 0), 3), '99 %', np.round(np.percentile(rgb[plein], 99, 0), 2), flush=True)
    Image.fromarray(coder(boucher(rgb, plein))).save(os.path.join(lieu.SC, 'lumiere.webp'), quality=88, method=6)
    g = sondes(ob, *z, ech * 2)
    remettre()
    for o in lampes:
        bpy.data.objects.remove(o)
    print(f'cuisson finie ({time.time() - t0:.0f} s)', flush=True)
    return {'plafond': PLAFOND, 'force': force, 'sondes': g}
