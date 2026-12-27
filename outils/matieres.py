"""
Matières photographiées (ambientCG, licence CC0) → modeles/matieres/
====================================================================
  python3 outils/matieres.py <dossier où sont dézippées les archives « <Id>_1K-JPG.zip »>

Pour chaque matière : <nom>.webp (couleur), <nom>_n.webp (relief), <nom>_r.webp (rugosité),
et matieres.json : couleur moyenne (linéaire) et source. js/vue3d/matieres.js les pose sur le décor.
"""
import json
import os
import sys

import numpy as np
from PIL import Image

SORTIE = os.path.join(os.path.dirname(__file__), '..', 'modeles', 'matieres')
MATIERES = {     # nom : (source, définition)
    'parquet': ('WoodFloor043', 1024), 'planches': ('Planks037A', 1024), 'bitume': ('Asphalt031', 1024), 'enrobe': ('Asphalt025C', 1024),
    'beton': ('Concrete034', 1024), 'beton_brut': ('Concrete042A', 1024), 'moquette': ('Carpet016', 512), 'ballast': ('Gravel022', 1024),
    'galets': ('Gravel023', 1024), 'roche': ('Rock030', 512), 'crepi': ('PaintedPlaster017', 512), 'platre': ('Plaster001', 512),
    'paves': ('PavingStones070', 1024), 'dalles': ('PavingStones126A', 1024), 'faience': ('Tiles133A', 512), 'granito': ('Terrazzo005', 512),
    'ecorce': ('Bark014', 512), 'gazon': ('Grass001', 512), 'toile': ('Fabric030', 512), 'lin': ('Fabric066', 512),
}
os.makedirs(SORTIE, exist_ok=True)
infos = {}
for nom, (ident, S) in MATIERES.items():
    f = lambda t: os.path.join(sys.argv[1], ident, f'{ident}_1K-JPG_{t}.jpg')
    c = Image.open(f('Color')).convert('RGB').resize((S, S), Image.LANCZOS)
    c.save(os.path.join(SORTIE, nom + '.webp'), quality=80, method=6)
    Image.open(f('NormalGL')).convert('RGB').resize((S, S), Image.LANCZOS).save(os.path.join(SORTIE, nom + '_n.webp'), quality=84, method=6)
    Image.open(f('Roughness')).convert('L').convert('RGB').resize((512, 512), Image.LANCZOS).save(os.path.join(SORTIE, nom + '_r.webp'), quality=70, method=6)
    lin = (np.asarray(c, np.float32) / 255) ** 2.2
    infos[nom] = {'moyenne': [round(float(v), 4) for v in lin.mean((0, 1))], 'source': f'ambientCG {ident}'}
json.dump(infos, open(os.path.join(SORTIE, 'matieres.json'), 'w'), indent=1)
