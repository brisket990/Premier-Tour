<div align="center">

# 🚑 L'Heure d'Or

#### — Premier Tour —

### Simulation de tri en afflux massif de victimes

**Premier tour de catégorisation · UD · UA · UR · Impliqué**

*Formation aux Situations Sanitaires Exceptionnelles*

[![Jouer](https://img.shields.io/badge/▶_Jouer-en_ligne-d32f2f?style=for-the-badge)](https://brisket990.github.io/Premier-Tour/)
&nbsp;
![Navigateur](https://img.shields.io/badge/navigateur-sans_installation-1b2a3a?style=for-the-badge)
&nbsp;
![Multijoueur](https://img.shields.io/badge/multijoueur-réseau_local-2e7d32?style=for-the-badge)

<img src="docs/terrain.jpg" alt="Le terrain : plan de la salle, cartes victimes face cachée, équipe SMUR, VSAV et PMA" width="900">

</div>

---

## 🎯 Le principe

Vous êtes la **première équipe SMUR engagée** sur un attentat. Des dizaines de victimes sont au sol, le chrono tourne, les téléphones sonnent, les blessés appellent à l'aide.

Votre mission : **examiner, trier, poser les gestes qui sauvent, organiser l'évacuation vers le PMA**, avant que l'état des victimes ne s'aggrave.

Chaque victime est une **fiche clinique** (présentation, ventilation, circulation, neurologie, bilan lésionnel) qui **évolue dans le temps** : un garrot bien posé stabilise, un oubli fait basculer une UA en UD. Le bilan de fin d'exercice compare chacune de vos décisions au tri attendu.

## 🗺️ Trois scénarios

| | Scénario | |
|---|---|---|
| 🎭 | **Attaque armée — salle de spectacle** | fosse, balcon, bar, escaliers |
| 🚇 | **Explosion — station de métro (RER)** | quais, rames, voies, couloirs |
| 🌊 | **Véhicule-bélier — promenade en bord de mer** | victimes dispersées sur la promenade |

De 15 à 150 victimes, tirées au hasard à chaque partie — ou rejouez exactement la même avec son numéro de partie.

<div align="center">
<img src="docs/menu.jpg" alt="Menu de départ" width="430">
&nbsp;
<img src="docs/briefing.jpg" alt="Briefing de la régulation" width="390">
</div>

## 🩺 Ce que vous faites sur le terrain

- **Se déplacer et examiner** — l'équipe n'agit que dans son périmètre ; la fiche se retourne au premier examen.
- **Trier** — un clic sur la case UD / UA / UR / Impliqué de la fiche, ou les touches 1 à 4.
- **Gestes ciblés** — cliquez la blessure sur la silhouette : garrot, pansement compressif ou hémostatique, pansement 3 côtés, exsufflation… sur *cette* plaie. Plus positions d'attente, couverture, oxygène.
- **Constantes** — pouls, fréquence respiratoire, SpO2, tension : chaque mesure prend du temps.
- **Évacuer** — à pied vers le PRV (point de regroupement des victimes), ou demande de brancardage (normale ou prioritaire) ; les équipes de brancardage arrivent progressivement et **se fatiguent**.
- **Coordonner les renforts** — VSAV déjà sur place qui signale les UA, secouristes à poster auprès d'une victime, équipes SMUR de renfort à orienter par secteur, VL LOG qui réapprovisionnent le sac.

<div align="center">
<img src="docs/commandes.jpg" alt="Rappel des commandes" width="760">
</div>

## 🎮 Trois façons de jouer

| Mode | Pour qui | Comment |
|---|---|---|
| **Jeu** | seul ou en binôme | terrain, chrono, renforts, bilan détaillé |
| **MPAP** | un groupe, scène projetée | on discute chaque carte ensemble : gestes, tri, évolution à T+5, T+10… La FMA se remplit à côté, avec les constantes du moment choisi ; victimes en cartes par défaut |
| **Multi** | une équipe SMUR sur 3 PC | médecin, infirmier, ambulancier en réseau local ; sac réparti entre les joueurs, l'écran du formateur voit tout en direct |

**Mode réel** : plus aucune constante chiffrée sur les fiches — seulement ce qui se constate à mains nues (respiration comptée, pouls frappé ou filant, TRC, conscience). Les chiffres ne s'obtiennent qu'en mesurant.

## 🔐 Contenu protégé

Les fiches et le tri attendu sont **chiffrés (AES-256)** : le jeu est public, mais les cas cliniques ne se lisent qu'avec le **code d'accès fourni par le formateur**. L'accès libre (`access.openCode` dans `js/config.js`) permet de jouer sans code ; les réglages (fiches victimes et doctrine de tri) demandent un code. Le **code propriétaire** donne tous les droits (corriger, publier, gérer les codes) ; le **code formateur** permet de voir les fiches et d'essayer des changements dans son navigateur, sans publier. Pour les choisir : ⚙ Options → fiches et doctrine → « 🔑 Codes d'accès » (envoi sur GitHub, ou fichier `data/keys.json` à remplacer).

## 💻 Jouer sur son ordinateur, hors ligne

Le jeu ne s'ouvre pas en double-cliquant sur `index.html` : le navigateur doit le recevoir d'un petit serveur local.

- **Windows** : double-cliquez sur **`lancer.bat`**. Le jeu s'ouvre dans le navigateur, sans rien installer (le serveur `outils/serveur.ps1` utilise PowerShell, présent sur Windows). Laissez la fenêtre noire ouverte pendant la partie ; fermez-la pour arrêter.
- **Mac, Linux, ou Windows avec Python** : dans le dossier du jeu, `python3 -m http.server 8000` (sous Windows : `py -m http.server 8000`), puis ouvrez http://localhost:8000/.

## 🛠️ Technique

- 100 % navigateur : HTML, CSS, JavaScript (modules ES, Canvas, WebGL, Web Audio), aucune dépendance à installer.
- Jouable sur **ordinateur, vidéoprojecteur et téléphone** (interface adaptée aux petits écrans).
- **Vue 3D** (les trois scénarios) : lieu en relief et personnages animés, rendus avec [Three.js](https://threejs.org) (inclus dans `js/vendor/three/`). Lampe torche qui suit le curseur, ombres, sorties de secours lumineuses. `?3d=0` dans l'adresse revient au plan 2D.
  - Commandes en plus : **Q / E** ou **clic droit glissé** pour tourner la vue ; la caméra plonge quand on zoome.
  - Personnages : générés dans Blender avec MPFB (MakeHuman, ressources CC0) par `outils/blender/personnages.py` → `modeles/persos/*.glb` : 48 victimes (hommes, femmes, seniors, enfants ; peau, coiffure, couleur de cheveux, morphologie et tenue tirées au sort, graine fixe) et les intervenants, avec leurs poses (assis, allongé, PLS, jambes surélevées, inconscient, appel à l'aide, marche). En jeu, chaque victime reçoit un modèle le moins répété possible et ses propres couleurs de haut, de pantalon et de cheveux (`js/vue3d/apparence.js`) ; sur téléphone, un sous-ensemble plus léger.
  - **Allègement des modèles** : après chaque passage dans Blender, lancer `node outils/optimiser_modeles.mjs` (commandes en tête du fichier). Il compresse les fichiers (meshopt), sort une seule fois les textures communes (`modeles/persos/tex/`) et ajoute deux versions légères de chaque personnage. En jeu, `js/vue3d/allege.js` choisit la version selon la taille à l'écran et ne dessine pas ce qui est hors champ ; les plaies et pansements partent toujours du modèle complet.
  - Décor du Bataclan : modélisé d'après la disposition réelle de la salle (≈ 23 × 25 m, balcon en U, bar et escalier à gauche, issues de secours sur le passage Saint-Pierre-Amelot, entrée boulevard Voltaire) par `outils/blender/bataclan.py`, qui produit aussi le plan vu de dessus (`plan.jpg`), les sols surélevés et lumières (`lumieres.json`) et recale les zones du scénario.
  - Décor du métro : `outils/blender/metro.py`, d'après la station RER B Saint-Michel – Notre-Dame (deux quais latéraux étroits sous une voûte, panneaux crème et bleus, affiches, rame de type MI 79). La voiture éventrée est au milieu de la rame ; on rejoint les voies par des marches de secours, les couloirs par les escaliers. Fumée, éclairage de secours rouge et néons défaillants.
  - Décor de Nice : `outils/blender/nice.py`, d'après la Promenade des Anglais (hôtels et cafés à terrasses, palais Art déco blanc, deux fois trois voies séparées par des palmiers, piste cyclable, trottoir rouge brun, pergolas et chaises bleues, plage de galets en contrebas). Tronçon d'une centaine de mètres aux largeurs resserrées ; le carrousel et le kiosque y sont ramenés pour le jeu.
  - Ces deux décors s'inspirent des lieux réels, ils n'en sont pas le relevé : les dimensions sont estimées. Enseignes et affiches sont fictives, le camion ne porte aucune marque.
  - **Outils communs aux lieux** : `outils/blender/lieu.py` (matériaux, murs, mobilier, véhicules, objets perdus, export, grille de marche, rendu du plan). Chaque script de lieu accepte `--sans-plan` (quelques secondes, sans refaire `plan.jpg`) et `--apercu` (plan rapide de contrôle, non enregistré dans le jeu). Relancer ensuite `node outils/optimiser_modeles.mjs`.
  - **Lumière précalculée** (`outils/blender/lumiere.py`) : à chaque passage d'un script de lieu, Cycles calcule la lumière des lampes fixes, des enseignes et du ciel, avec ombres douces et rebonds colorés : `scenarios/<id>/lumiere.webp` pour le décor (second jeu d'UV du modèle) et `sondes.png` (une sonde par mètre) pour éclairer personnages et matériel de la même façon. Compter quelques minutes par lieu sur un processeur ; une carte graphique est utilisée si Blender en trouve une ; `CUISSON_ECH=8` fait un essai rapide. En jeu (`js/vue3d/lumiere3d.js`), seuls la torche, la lanterne, les gyrophares et les flammes restent des lampes temps réel.
  - **Matières** (`outils/matieres.py` → `modeles/matieres/`) : couleur, relief et rugosité photographiés (parquet, béton, bitume, pavés, ballast, galets, moquette, tissus…), d'[ambientCG](https://ambientcg.com), licence CC0. `js/vue3d/matieres.js` les pose d'après le nom du matériau, en gardant sa teinte d'origine.
  - **Image** (`js/vue3d/rendu.js`) : bords lissés, ombres de contact, halos, courbe de film. Si l'ordinateur ne suit pas (plus de 30 ms par image), la définition puis les ombres de contact baissent toutes seules (`?rendu=fixe` dans l'adresse garde la pleine qualité). Téléphone : lumière précalculée, sans ces effets.
  - `"placement": "sol"` dans `scenario.json` : les victimes ne sont posées que sur des cases praticables de la grille (métro et Nice). `ambiance` dans `lumieres.json` règle la clarté générale du lieu.
  - `"decedes"` dans `scenario.json` (`js/decedes.js`) : décédés ajoutés aux victimes demandées, au point d'impact, la plupart amputés. Nice : `part` 0.3, sur le trajet du camion (15 de plus pour 50 victimes) ; métro : `nombre` 5, au centre de l'explosion. Le sac de départ et le n° de partie n'en dépendent pas. 0 pour les retirer.
  - **Enfants** : avant 14 ans, la taille du personnage suit l'âge de la fiche.
  - **Intervenants en 3D**, copiés des personnages dessinés de la version 2D (`images/equipes/`) : médecin, infirmière et ambulancier du SMUR (veste jaune fluo à bandes réfléchissantes, pantalon blanc, fonction inscrite dans le dos), pompier (polo et pantalon marine à liseré rouge), secouristes Croix-Rouge (veste rouge, casque rouge et blanc) et Protection civile (veste orange et marine, casque). La tenue est peinte pixel par pixel sur la combinaison CC0 d'après la position de chaque point sur le corps (bandes, col, poignets, liseré, lettrage), le casque est modélisé. Votre équipe est ce trio SMUR ; les pompiers, secouristes, brancardiers (avec leur brancard) et renforts SMUR apparaissent aussi en 3D, à genoux auprès des victimes, à la radio ou brancard porté.
  - **Aspect des victimes en 3D, au choix** (⚙ Options, ou en jeu bouton « Afficher en… » / touche V) : modèles 3D, **cartes** du jeu posées à plat sur le sol, ou **personnages dessinés** (planches pixel de `images/persos/`, debout face à la caméra, blessures comprises). Les équipes restent en 3D ; le clic et le survol suivent l'aspect choisi (`js/victimes3d.js`).
  - **Déplacements** : le script produit aussi une grille de marche à plusieurs niveaux (`nav.json`, cases de 25 cm). Votre équipe, les équipes autonomes, les brancardiers et les impliqués qui marchent contournent murs, comptoir, véhicules et rangées de fauteuils (`js/nav.js`, recherche A*). Chacun garde son étage : on passe **sous** le balcon, on n'y monte que par l'escalier ; la scène s'atteint par ses marches. En 3D, un clic vise le plancher sous le curseur (balcon, scène, marche). Sans grille, les déplacements restent en ligne droite.
  - **Gestes visibles sur les victimes** (`js/vue3d/accessoires.js`) : sac glissé sous les mollets, genoux pliés (jambes surélevées) ou calé derrière le dos (demi-assis), masque à oxygène sur le visage avec la bouteille posée à côté et son tuyau, couverture de survie dorée drapée sur le corps allongé ou enroulée autour de la personne assise, visage toujours dégagé. Tout est placé à partir du squelette animé et suit la pose ; chaque victime est posée au sol (plus de victimes assises qui flottent).
  - **Victimes assises** : fesses au sol (la pose de base laissait le bassin 15 à 30 cm en l'air), jambes repliées pieds à plat. **Couleurs des vêtements** : le pantalon et le haut sont distingués par le squelette (morceaux de tissu qui suivent les jambes), plus de jean à moitié recoloré. **Balcon** : fauteuils sur un gradin sur deux, par blocs avec allées ; les victimes évitent aussi de se coucher les unes sur les autres.
  - **Véhicules de secours** (`outils/blender/vehicules.py` → `modeles/vehicules/`) : deux VSAV, une ambulance du SMUR (UMH, blanche à bande bleue « SAMU · SMUR 15 »), un VL SMUR et une voiture de police, faits à partir de modèles 3D libres (CC-BY 4.0) repeints aux couleurs françaises (VSAV rouge à bande blanche « SAPEURS-POMPIERS », VL blancs à bandes « SMUR » et « POLICE »), marquages d'origine effacés, rampes de gyrophares ajoutées. Les scripts des lieux les garent aux abords (`vehicule()` dans `lieu.py`).
    Crédits (CC-BY 4.0) : « Rettungswagen / Krankenwagen / Ambulance », modèle de Spaehling publié par GRIP420 (https://sketchfab.com/3d-models/e6c4858d34f0440394c2aa772ebaca38) ; « Peugeot 308 SW », Granty231 (https://sketchfab.com/3d-models/45a15f0f7a7248ba800707db098ab6cc). Modèles modifiés (livrée, marquages, gyrophares, maillage allégé).
  - **Écran de crédits** (bouton « ⓘ Crédits » du menu) : auteurs et licences des modèles 3D, outils, sons et bibliothèques utilisés.
  - **Habillage du lieu** (`habiller()` dans `outils/blender/bataclan.py`) : fauteuils arrondis (assise rembourrée, dossier incliné, flancs en bois) ; sur scène, batterie complète (fûts, cymbales, charleston), têtes et baffles d'amplis, guitares sur stands, clavier, pieds de micro (un renversé), retours, pédaliers, câbles, set-lists, bouteilles d'eau, lyres, projecteurs sur des ponts en treillis, flight-cases ; dans la fosse, ce que le public a laissé (gobelets, vestes, sacs, chaussures, téléphones) et des colonnes en fonte sous les galeries ; au bar, tireuses, verres, bouteilles, tabourets (deux renversés) ; dans le hall, affiches, plantes, banquette, t-shirts. Les objets posés au sol restent sous 12 cm : on marche dessus sans détour.
  - **Postures et mouvements** (`js/vue3d/posture.js`) : chaque victime allongée a sa propre posture (tête tournée, bras écartés, repliés ou au-dessus de la tête, jambes ouvertes, pieds qui tombent), et bouge : tête et mains qui remuent, gestes de temps en temps (main au ventre, tête vers les secours, jambe qui bouge), respiration à son propre rythme. Plus agitée si elle s'aggrave, presque immobile si inconsciente, immobile si décédée, calme sous couverture ou oxygène. Peau rendue avec une diffusion de la lumière sous la surface plutôt qu'un aspect plastique.
  - **Blessures visibles** (`js/vue3d/blessures.js`) : les plaies de la fiche (même emplacement que sur la silhouette) apparaissent sur le vêtement ou la peau : sang frais tant que ça saigne, séché une fois arrêté, violacé pour une contusion, brun pour une brûlure ; flaque au sol pour les hémorragies graves ; une amputation raccourcit vraiment le membre (moignon, pansé une fois traité), aussi sur les personnages pixel (`js/amputation.js`). Une fois posés, garrot (haut sur le membre), pansement et pansement 3 côtés se voient aussi.
  - **Placement** : une victime ne traverse ni les fauteuils ni le comptoir : si son corps tombe en travers, la vue 3D l'allonge à côté (entre deux rangées, dans l'allée), à moins d'un mètre de sa place.
  - Nouveau scénario sans décor modélisé : `outils/relief.py <scénario>` extrude le plan dessiné (`relief.png`, `lumieres.json`, corrections dans `relief-zones.json`).
- **Fiche médicale de l'avant** (`js/fma.js`) : à droite de la fiche victime, elle se remplit au fil de l'examen. Sexe, âge et lésions viennent de la carte ; GCS, PA, FC, FR et SpO2 ne s'inscrivent que si on les a mesurées. UR ou UA se coche avec le tri, l'impliqué n'a aucune des deux cases, l'UD reçoit un grand tampon DCD. Poser le bracelet SINUS (visible au poignet en 3D) colle son autocollant sur la fiche. Sur ordinateur, il n'y a plus de colonne de droite : le secouriste et l'évacuation passent sur la carte. Tout s'y clique : UR, UA et DCD trient, une constante lance sa mesure (le GCS ouvre la grille de Glasgow, `js/gcs.js`, cochée d'après la fiche), « Garrot » pose un garrot, les autres cases se cochent à la main. Numéros et QR codes inventés.
- **Sac et positions sur la carte** (`js/sac.js`) : sur ordinateur, les gestes sont dans un sac qui s'ouvre sur la moitié droite de la carte (UD et UA restent cliquables), les positions d'attente dans un tiroir voisin, les messages à la place du logo. Le cadre épouse la carte et la FMA : un clic à côté ferme la fiche et donne l'ordre sur le terrain. L'évacuation (à pied, brancardage, prioritaire) est sous le choix de tri et s'allume une fois la victime triée ; l'icône « Secouriste », à côté du sac et des positions, le poste puis le rappelle, avec le nombre de libres en pastille. Téléphone et MPAP gardent leur panneau.
- **La carte d'abord** : au premier examen, la carte est seule éclairée ; la FMA se remplit après `lectureCarte` secondes (`js/config.js`, 0 = désactivé) ou au premier clic.
- **Allure des personnages** : `allure` dans `js/config.js` multiplie toutes les vitesses de déplacement (1 = vitesses réelles des `scenario.json`, 1.8 par défaut).
- **Doctrine de tri** (`data/doctrine.json`, `js/doctrine.js`) : une règle par situation clinique (« garrot efficace, sans signe de choc », « fracture ouverte »…) avec le tri attendu, les tris acceptés, l'explication et les textes de référence. Chaque fiche porte le nom de sa règle : modifier une règle change toutes les fiches de cette situation, sur toutes les cartes, ainsi que le bilan et les équipes autonomes.
  - **Quand une recommandation change** : ⚙ Options → Fiches victimes → « ⚖ Doctrine de tri ». Ajouter le nouveau texte dans « Textes de référence », choisir UD / UA / UR / Impliqué pour la règle, cocher les tris acceptés. L'essai est immédiat dans ce navigateur ; « Publier la doctrine » l'envoie en ligne (ou télécharge le fichier). L'historique garde la date et le résumé de chaque changement.
  - **Score de Glasgow** : le même panneau règle le détail E, V, M de chaque total, pour les aggravations qui ne donnent que le total (« GCS 8 »).
  - Ordre de priorité : fiche d'origine, puis règle de doctrine, puis correction faite sur une fiche précise dans l'éditeur.
- **Sons** : ambiance de salle, alarme, sirènes, radio et voix de victimes enregistrées (`sons/bruitages/`, `sons/voix/victimes/`, musique `sons/musique/`), avec repli sur la synthèse si un fichier manque.

<p align="center"><img src="docs/apercu-3d/2-fosse.jpg" width="49%" alt="Vue 3D : la fosse"> <img src="docs/apercu-3d/3-equipe-smur.jpg" width="49%" alt="Vue 3D : l'équipe SMUR auprès d'une victime"></p>
<p align="center"><img src="docs/apercu-3d/metro.jpg" width="49%" alt="Vue 3D : la station et la voiture éventrée"> <img src="docs/apercu-3d/nice.jpg" width="49%" alt="Vue 3D : la promenade, le carrousel et la plage"></p>
<p align="center"><img src="docs/apercu-3d/intervenants.jpg" width="98%" alt="Les six intervenants en 3D, de face et de dos : médecin, infirmière, ambulancier, pompier, secouristes Croix-Rouge et Protection civile"></p>
- Multijoueur : un petit serveur Python sur le PC du formateur, les joueurs se connectent par le navigateur.

---

<div align="center">

**Exercice, exercice, exercice.**

*Outil pédagogique : il ne remplace ni la doctrine en vigueur ni l'encadrement d'un formateur.*

</div>
