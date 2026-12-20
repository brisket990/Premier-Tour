"""
Carte de relief d'un scénario, tirée de son plan (vue 3D).

    python3 outils/relief.py bataclan

Lit scenarios/<id>/plan.jpg et scenarios/<id>/relief-zones.json, écrit :
  scenarios/<id>/relief.png   hauteurs en niveaux de gris (1 niveau = 1 cm, 255 = 2,55 m),
                              une case = CELL pixels du plan
  scenarios/<id>/lumieres.json  panneaux EXIT et autres lumières trouvées sur le plan

Les murs sont détectés automatiquement (traits doubles noirs, longs et fins) ;
relief-zones.json corrige ce que la détection ne peut pas deviner : zones de
sièges (traits = rangées de sièges, pas des murs), scène surélevée, comptoir…
"""
import json
import sys

import cv2
import numpy as np

CELL = 3          # pixels du plan par case de relief

sid = sys.argv[1] if len(sys.argv) > 1 else 'bataclan'
base = f'scenarios/{sid}/'
im = cv2.imread(base + 'plan.jpg')
H, W = im.shape[:2]
zones = json.load(open(base + 'relief-zones.json'))


def poly_mask(polys):
    m = np.zeros((H, W), np.uint8)
    for p in polys:
        cv2.fillPoly(m, [np.array(p, np.int32)], 255)
    return m > 0


# --- murs : traits noirs doublés, gardés s'ils sont longs (horizontaux, verticaux, diagonaux) et fins
dark = (im.max(2) < 18).astype(np.uint8) * 255
closed = cv2.morphologyEx(dark, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
long_ = np.zeros_like(closed)
L = 51
for k in (cv2.getStructuringElement(cv2.MORPH_RECT, (L, 1)), cv2.getStructuringElement(cv2.MORPH_RECT, (1, L)),
          np.eye(L, dtype=np.uint8), np.fliplr(np.eye(L, dtype=np.uint8)).copy()):
    long_ |= cv2.morphologyEx(closed, cv2.MORPH_OPEN, k)
thick = cv2.dilate(cv2.erode(long_, np.ones((17, 17), np.uint8)), np.ones((21, 21), np.uint8))
walls = (long_ > 0) & ~(thick > 0)
rails = (long_ > 0) & (thick > 0)

h = np.zeros((H, W), np.float32)
inside = poly_mask([zones['batiment']])
h[walls & inside] = zones.get('hauteurMurs', 2.4)

seats = poly_mask(zones.get('sieges', []))
h[(walls | rails) & seats] = 0.45                                # rangées de sièges / gradins
h[rails & poly_mask(zones.get('garde_corps', []))] = 1.0          # garde-corps du balcon
h[poly_mask(zones.get('effacer', []))] = 0                        # faux murs (texte, décor au sol…)

for z in zones.get('blocs', []):                                  # volumes posés : scène, comptoir…
    m = poly_mask([z['poly']])
    if z.get('sol'):            # plancher surélevé : ce qui dépasse (murs) reste
        h[m] = np.maximum(h[m], z['h'])
    else:
        h[m] = z['h']

# --- réduction à la grille de relief (max par case : un mur fin reste un mur)
gh, gw = H // CELL, W // CELL
hc = h[:gh * CELL, :gw * CELL].reshape(gh, CELL, gw, CELL).max(axis=(1, 3))
img = np.clip(np.round(hc * 100), 0, 255).astype(np.uint8)
cv2.imwrite(base + 'relief.png', img)

# --- lumières : panneaux EXIT (rouge vif, petits rectangles)
b, g, r = [im[..., i].astype(int) for i in range(3)]
red = ((r > 190) & (g < 110) & (b < 120)).astype(np.uint8)
n, lab, stats, cent = cv2.connectedComponentsWithStats(red)
lights = []
for i in range(1, n):
    x, y, w, hh, area = stats[i]
    if 25 <= area <= 3000 and max(w, hh) < 90:
        lights.append({'type': 'exit', 'x': round(float(cent[i][0])), 'y': round(float(cent[i][1]))})
lights += zones.get('lumieres', [])
stage = [z for z in zones.get('blocs', []) if z.get('sol')]
json.dump({'cell': CELL, 'w': W, 'h': H, 'lumieres': lights,
           'sols': [{'poly': z['poly'], 'h': z['h']} for z in stage]},
          open(base + 'lumieres.json', 'w'), ensure_ascii=False, indent=1)
print(f'{sid}: relief {gw}x{gh}, {len(lights)} lumières, murs {walls.mean() * 100:.1f} % du plan')
