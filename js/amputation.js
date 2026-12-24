// ============================================================
//  Personnages dessinés : amputations
// ============================================================
//  Les planches montrent des corps entiers. Pour une victime amputée, on efface
//  le membre au-delà de la plaie et on ferme le bout par un moignon (pansé une
//  fois traité). Toutes les planches ont les mêmes poses : un seul relevé suffit.
//
//  Relevé par pose, en dixièmes de l'image de la pose « sans rien » :
//    jp / jl : jambe proche / éloignée     bp / bl : bras proche / éloigné
//    axe  : [hanche, genou, cheville, pied] ou [épaule, coude, poignet, main]
//    bas  : contour du mollet et du pied (ou avant-bras et main)
//    haut : contour de la cuisse (ou du bras) ; absent : coupé au genou (au coude)
//    toile : toile du brancard, repeinte derrière le membre effacé
//    fond : dessous de la cuisse, repeint derrière le mollet effacé (assis) ; coupe : place de la coupe sur le mollet
//    calque : décalage de l'image recopiée derrière (jambes derrière un bras, jambe éloignée cachée par la proche),
//             et abscisse où elle s'arrête (avant le pied)

const COUPE = {
  foot: ['bas', 1], ankle: ['bas', 1], calf: ['bas', 0.5], leg: ['bas', 0.5], knee: ['bas', 0], thigh: ['haut', 0.55],
  hand: ['bas', 1], forearm: ['bas', 0.5], elbow: ['bas', 0], arm: ['haut', 0.55],
};
const BRAS = new Set(['hand', 'forearm', 'elbow', 'arm']);

const DOS = {
  jp: { axe: [[5.3, 6], [7, 6], [8.7, 6.3], [9.3, 5.6]],
    bas: [[7, 4.7], [8, 5], [8.75, 5.15], [9, 4.4], [9.2, 3.7], [9.35, 3.2], [9.5, 2.9], [10.3, 2.9], [10.3, 8.6], [7, 8.6]],
    haut: [[5.3, 4.5], [7.05, 4.72], [7.05, 8.6], [6, 8.6], [6, 7.2], [5.3, 7]] },
  jl: { axe: [[5.3, 3.4], [7, 3.6], [8.4, 4.1], [9, 3]],
    bas: [[7, 0], [10.3, 0], [10.3, 2.8], [9.5, 2.9], [9.35, 3.2], [9.2, 3.7], [9, 4.4], [8.75, 5.1], [8, 4.95], [7, 4.65]],
    haut: [[5.9, 0], [7.05, 0], [7.05, 4.65], [5.3, 4.4], [5.3, 2.3], [5.9, 2.2]] },
  bp: { axe: [[2.6, 7.2], [3.9, 8], [5, 8], [5.7, 8]], bas: [[4.1, 7.1], [6.1, 6.95], [6.1, 9.6], [4.1, 9.6]], haut: [[2.6, 7.6], [4.15, 7.1], [4.15, 9.6], [2.6, 9.6]] },
  bl: { axe: [[2.6, 1.5], [3.9, 1.3], [5, 1.4], [5.6, 1.7]], bas: [[4.2, 0.8], [6, 0.8], [6, 2.15], [5.15, 2.1], [5.1, 1.5], [4.2, 1.35]] },
};
// l'appel : même corps, plus bas dans l'image ; le bras éloigné est levé
const descendre = (o) => Object.fromEntries(Object.entries(o).map(([m, d]) => [m, Object.fromEntries(Object.entries(d).map(([k, l]) => [k, l.map(([x, y]) => [x, 4.4 + y * 0.56])]))]));
const miroir = (d) => Object.fromEntries(Object.entries(d).map(([k, l]) => [k, k === 'calque' || k === 'coupe' ? l : l.map(([x, y]) => [10 - x, y])]));
const ASSIS_J = { axe: [[3.2, 6], [3.5, 5], [3.75, 8.1], [3.8, 9]], bas: [[2.6, 6.5], [3.9, 6.85], [4.95, 6.95], [4.95, 10], [2.3, 10], [2.3, 8.1], [2.6, 8.1]],
  fond: [[1.9, 6.2], [4.9, 6.2], [4.6, 7.7], [2.6, 7.9]], coupe: 0.68 };
const ASSIS_B = { axe: [[1.8, 3.8], [1.3, 5.7], [3.7, 6.2], [4.6, 6.3]], bas: [[1.6, 5.2], [5, 5.7], [5, 6.95], [3.5, 6.9], [1.6, 6.4]], calque: [0, -1.2] };
const ASSIS = { jp: ASSIS_J, jl: miroir(ASSIS_J), bp: ASSIS_B, bl: miroir(ASSIS_B) };

const POSES = {
  dos: DOS, inconscient: DOS,
  appel: { ...descendre(DOS), bl: { axe: [[2.6, 5.4], [3.7, 3.9], [4, 2.4], [4.2, 1.3]], bas: [[3.1, -0.2], [4.9, -0.2], [4.9, 3], [4.2, 4.5], [3.1, 3.7]] } },
  assis: ASSIS, assis2: ASSIS,
  pos_plat: {
    jp: { axe: [[5.3, 5.8], [7, 5.8], [8.8, 6.3], [9.4, 5.4]],
      bas: [[7, 4.2], [8.5, 4.8], [8.9, 4.9], [9.2, 4.2], [9.5, 3.2], [9.65, 2.4], [10.3, 2.2], [10.3, 8.6], [7, 8.6]],
      haut: [[5.3, 3.9], [7.05, 4.2], [7.05, 8.6], [6.1, 8.6], [6.1, 7.6], [5.3, 7.3]] },
    jl: { axe: [[5.3, 2.8], [7, 3], [8.6, 3.9], [9.2, 2.4]],
      bas: [[7, -0.2], [10.3, -0.2], [10.3, 2.1], [9.65, 2.35], [9.5, 3.1], [9.2, 4.1], [8.9, 4.85], [8.5, 4.7], [7, 4.1]],
      haut: [[6.1, 0], [7.05, 0], [7.05, 4.1], [5.3, 3.8], [5.3, 2], [6.1, 1.8]] },
    bp: { axe: [[2.4, 7.5], [3.9, 8.6], [5.1, 8.3], [5.7, 8.5]], bas: [[4.1, 7.4], [5.1, 7.15], [6.1, 7.3], [6.1, 10.2], [4.1, 10.2]], haut: [[2.6, 8], [4.15, 7.5], [4.15, 10.2], [2.6, 10.2]] },
    bl: { axe: [[2.6, 0.9], [3.9, 0.5], [5, 0.7], [5.7, 1.2]], bas: [[4.2, -0.2], [6.1, -0.2], [6.1, 1.7], [5.2, 1.9], [5.1, 1], [4.2, 0.7]] },
  },
  pls: {
    jp: { axe: [[5.5, 2.2], [5.75, 7.4], [7.55, 7.2], [8.3, 8.2]], bas: [[6, 6.1], [7.4, 6], [7.9, 6], [8.7, 8], [8.7, 9.7], [5.2, 9.7], [5.2, 7.6]], haut: [[5, 1.1], [6, 1.6], [6.12, 6.3], [6.1, 9.7], [5, 9.7]] },
    jl: { axe: [[5.9, 3.2], [7.2, 4.4], [8.65, 4.6], [9.4, 5]], bas: [[7.2, 2.9], [8.6, 3.2], [9, 3], [10, 4.8], [10, 6.5], [9, 6.2], [8.5, 5.7], [7.2, 6]], haut: [[6.15, 2.5], [7.25, 3.2], [7.25, 6], [6.2, 6.05]] },
    bp: { axe: [[3.4, 5.6], [3, 6.9], [1.7, 7.3], [1, 7.4]], bas: [[0.3, 6.4], [3.1, 6.3], [3.1, 8.4], [0.3, 8.4]] },
  },
  pos_pls: {
    jp: { axe: [[5.5, 1.8], [5.8, 8], [7.7, 7.3], [8.4, 8.4]], bas: [[6.1, 6.25], [7.6, 6.4], [7.9, 6.2], [8.2, 6.2], [8.9, 8.4], [8.9, 10.2], [5.2, 10.2], [5.2, 7.8]], haut: [[5, 1], [6.05, 1.5], [6.15, 6.4], [6.1, 10.2], [5, 10.2]] },
    jl: { axe: [[6, 3], [7.3, 4.6], [8.75, 4.5], [9.5, 5]], bas: [[7.2, 3.2], [8.8, 3.2], [9.2, 2.9], [10.2, 5], [10.2, 6.8], [9.3, 6.4], [8.7, 5.8], [7.9, 6.1], [7.2, 6.2]], haut: [[6.15, 2.2], [7.25, 3.3], [7.25, 6.2], [6.2, 6.25]] },
    bp: { axe: [[3.4, 5.6], [3, 6.9], [1.4, 7.5], [0.8, 7.6]], bas: [[0.2, 6.5], [3, 6.2], [3, 8.8], [0.2, 8.8]] },
  },
  pos_demi: {
    jp: { axe: [[4.8, 8.4], [6.8, 8.2], [8.7, 8.7], [9.4, 8.3]], bas: [[6.8, 7.4], [8, 7.85], [8.8, 7.95], [9.15, 7.3], [9.4, 6.65], [10.3, 6.3], [10.3, 10.2], [6.8, 10.2]], haut: [[4.8, 7.3], [6.85, 7.4], [6.85, 10.2], [4.8, 10.2]] },
    jl: { axe: [[5, 6.9], [6.8, 6.9], [8.5, 7.5], [9.2, 6.8]], bas: [[6.8, 5.5], [10.3, 5.5], [10.3, 6.75], [9.5, 6.9], [9.2, 7.5], [8.8, 8.05], [8, 7.8], [6.8, 7.35]], haut: [[5.6, 6.5], [6.85, 6.2], [6.85, 7.35], [5, 7.25]] },
    bp: { axe: [[2, 5], [2.7, 8.1], [3.7, 9.1], [4.3, 9.6]], bas: [[2.9, 8.1], [3.9, 8.4], [4.9, 8.75], [4.9, 10.2], [2.7, 10.2]] },
    bl: { axe: [[3.8, 4.4], [4.6, 5.6], [5.5, 6.2], [6, 6.4]], bas: [[5, 5.7], [6.3, 6.05], [6.3, 6.6], [5.4, 6.4]] },
  },
  pos_jambes: {
    jp: { calque: [-0.3, -1.1, 8.9], axe: [[5.8, 7.2], [7.1, 5], [8.85, 3.6], [9.5, 2.5]], bas: [[6.95, 4.15], [7.8, 3.65], [8.9, 2.95], [9.07, 2.1], [9.24, 1.2], [9.36, 0.4], [10.2, 0.2], [10.2, 4.25], [9.1, 4.25], [8.6, 4.55], [7.4, 5.65]], haut: [[5.5, 6.1], [6.95, 4.15], [7.45, 5.65], [6.2, 8.6], [5.5, 8.6]] },
    jl: { axe: [[5.6, 5.4], [6.8, 3.9], [8.5, 2.7], [9, 1.2]], bas: [[6.7, 3.6], [8.4, 0], [9.5, 0], [9.4, 0.8], [9.25, 1.4], [9.05, 2.2], [8.9, 2.9], [7.8, 3.6], [6.95, 4.1]], haut: [[5.3, 5], [6.7, 3.3], [6.95, 4.1], [5.5, 6]] },
    bp: { axe: [[2.6, 8], [3.9, 9.1], [5.1, 9], [5.7, 9.1]], bas: [[4.1, 8.3], [6.2, 8.15], [6.2, 10.2], [4.1, 10.2]] },
  },
  pos_flechi: {
    jp: { calque: [0.3, -1.4, 8.7], axe: [[6.2, 6.4], [7.5, 2.2], [8.35, 6.9], [9.2, 8.7]], bas: [[7.45, 1.2], [7.7, 1.35], [8.05, 2.1], [8.55, 5], [8.7, 6.3], [8.8, 7.25], [10.2, 7.5], [10.2, 10.2], [8, 10.2], [7.95, 6.5], [7.45, 4.3]], haut: [[5.9, 4.9], [7.3, 1.3], [7.5, 1.2], [7.5, 4.5], [6.3, 8.1], [5.8, 8.1]] },
    jl: { axe: [[6, 4.3], [7.6, 0.7], [8.8, 5.4], [9.4, 6.5]], bas: [[7.6, -0.2], [8.1, 0.2], [10.2, 5], [10.2, 7.45], [8.85, 7.2], [8.72, 6.3], [8.6, 5], [8.1, 2.1], [7.75, 1.3], [7.6, 1.2]], haut: [[5.6, 3.9], [7.3, -0.2], [7.65, -0.2], [7.65, 1.25], [7.2, 1.3], [5.8, 4.8]] },
    bp: { axe: [[2.8, 8], [4.1, 9], [5.5, 8.9], [6.1, 9]], bas: [[4.4, 8.1], [6.7, 7.8], [6.7, 10.2], [4.4, 10.2]] },
  },
  br_plat: {
    toile: [[1.1, 3.4], [9, 3.4], [9.4, 7.1], [0.7, 7.1]],
    jp: { axe: [[5.3, 4.2], [7, 4.6], [8.35, 5.2], [9, 4.5]], bas: [[7, 3.35], [8.2, 3.9], [8.5, 3.95], [8.75, 3.2], [8.95, 2.2], [9.1, 1.9], [9.28, 1.9], [9.28, 6.6], [7, 6.6]], haut: [[5.3, 2.7], [7.05, 3.35], [7.05, 6.6], [6.05, 6.6], [6, 5.3], [5.3, 5.3]] },
    jl: { axe: [[5.3, 1.8], [7, 2.5], [8.25, 3.1], [8.8, 2]], bas: [[7, 0], [9.1, 0], [9.1, 1.85], [8.95, 2.15], [8.75, 3.1], [8.5, 3.9], [8.2, 3.85], [7, 3.3]], haut: [[5.3, 0.7], [7.05, 0.7], [7.05, 3.3], [5.3, 2.6]] },
    bp: { axe: [[2.8, 5.4], [4, 6.4], [5.15, 6.1], [5.7, 6.2]], bas: [[4.1, 5.5], [6.05, 5.35], [6.05, 7.05], [4.1, 7.05]] },
  },
  br_pls: {
    toile: [[1.1, 4.6], [8.95, 4.6], [9.4, 7.6], [0.65, 7.6]],
    jp: { axe: [[5.5, 1.5], [5.55, 6.4], [7.15, 6.2], [7.8, 7]], bas: [[5.95, 5.3], [7.2, 5.5], [7.5, 5.2], [7.75, 5.2], [8.15, 7.2], [8.15, 8.05], [7.7, 8], [7.2, 7.4], [5, 7.4], [5, 6.4]], haut: [[5.05, 0.9], [5.9, 1.3], [6, 5.4], [6, 7.5], [5.05, 7.5]] },
    jl: { axe: [[5.9, 2.2], [6.8, 3.8], [8.1, 3.9], [8.6, 4.2]], bas: [[6.7, 2.7], [8.1, 2.8], [8.5, 2.4], [9, 4], [9, 5.4], [8.6, 5.3], [8, 4.8], [6.7, 5.2]], haut: [[5.95, 1.9], [6.75, 2.8], [6.75, 5.2], [6, 5.3]] },
    bp: { axe: [[3.6, 4.8], [3.4, 5.9], [2.2, 6.3], [1.7, 6.5]], bas: [[1.3, 5.6], [3.5, 5.2], [3.5, 7.2], [1.3, 7.5]] },
  },
  br_demi: {
    toile: [[1.05, 6.3], [8.95, 6.3], [9.35, 8.4], [0.65, 8.4]],
    jp: { axe: [[4.8, 7.2], [6.5, 6.7], [8, 7.3], [8.6, 7]], bas: [[6.55, 5.8], [7.2, 6.2], [8.1, 6.75], [8.35, 6.5], [8.55, 6.1], [8.75, 5.8], [9.1, 5.8], [9.1, 8.2], [6.55, 8]], haut: [[4.8, 6.3], [6.6, 5.8], [6.6, 8.2], [4.8, 8.2]] },
    jl: { axe: [[5, 5.8], [6.6, 5.3], [8, 6.3], [8.5, 5.8]], bas: [[6.55, 4.6], [9, 4.6], [9, 5.75], [8.75, 5.75], [8.55, 6.05], [8.35, 6.45], [8.1, 6.7], [7.2, 6.15], [6.55, 5.75]], haut: [[5.2, 4.6], [6.6, 4.6], [6.6, 5.75], [5.2, 6.1]] },
    bp: { axe: [[2.7, 4.6], [3, 6.8], [3.9, 7.8], [4.4, 8]], bas: [[3.2, 7], [4.8, 7.6], [4.8, 8.4], [3.1, 8.4]] },
  },
  br_jambes: {
    toile: [[1.05, 5.6], [8.95, 5.6], [9.4, 8], [0.65, 8]],
    jp: { calque: [-0.3, -0.9, 8.35], axe: [[5.7, 5.5], [6.8, 4.1], [8.35, 3.3], [8.85, 2.2]], bas: [[6.65, 3.55], [7.5, 3.1], [8.35, 2.6], [8.5, 2], [8.65, 1.4], [8.75, 0.8], [9.1, 0.7], [9.1, 3.9], [8.5, 3.95], [7.9, 4.2], [7, 4.8]], haut: [[5.4, 5], [6.65, 3.55], [7, 4.85], [6, 6.9], [5.4, 6.9]] },
    jl: { axe: [[5.4, 4.3], [6.5, 3.2], [8.05, 2.4], [8.4, 1.1]], bas: [[6.4, 3], [7.9, 0], [8.8, 0], [8.7, 0.8], [8.6, 1.4], [8.45, 1.95], [8.35, 2.55], [7.5, 3.05], [6.65, 3.5]], haut: [[5.2, 4], [6.4, 2.8], [6.65, 3.5], [5.4, 4.9]] },
    bp: { axe: [[2.8, 6.6], [4, 7.6], [5.2, 7.4], [5.7, 7.5]], bas: [[4.2, 7], [6.05, 6.85], [6.05, 8.05], [4.2, 8.05]] },
  },
  br_flechi: {
    toile: [[1.05, 4.7], [8.95, 4.7], [9.4, 7.8], [0.65, 7.8]],
    jp: { calque: [0.2, -1.1, 7.6], axe: [[5.7, 5.2], [6.6, 1.8], [7.5, 5.5], [8, 6.7]], bas: [[6.6, 0.95], [6.8, 1.1], [7.1, 1.8], [7.5, 3.9], [7.65, 4.9], [7.75, 5.65], [8, 5.95], [8.8, 6.1], [8.8, 7.5], [7.2, 7.5], [7.1, 5.2], [6.6, 3.6]], haut: [[5.3, 4], [6.3, 1.1], [6.6, 0.95], [6.65, 3.6], [5.9, 6.2], [5.3, 6.2]] },
    jl: { axe: [[5.5, 3.5], [6.6, 0.6], [7.75, 4.2], [8.2, 5.2]], bas: [[6.7, -0.2], [7.1, 0.1], [8.8, 4], [8.8, 6.05], [8, 5.9], [7.8, 5.6], [7.68, 4.9], [7.55, 3.9], [7.15, 1.8], [6.85, 1.05], [6.7, 0.95]], haut: [[5.2, 3.1], [6.3, -0.2], [6.75, -0.2], [6.75, 0.95], [6.2, 1.1], [5.3, 3.9]] },
    bp: { axe: [[2.8, 6], [4, 7.1], [5.2, 6.9], [5.7, 7]], bas: [[4.2, 6.4], [6.05, 6.25], [6.05, 7.7], [4.2, 7.7]] },
  },
};

// sous une couverture, seuls les pieds qui dépassent sont à effacer (relevé dans l'image avec couverture)
const PIEDS = {
  pos_plat_couv: { jp: [[8.8, 5.2], [9.1, 4.9], [9.25, 4.2], [9.5, 3.2], [9.6, 2.3], [10.1, 2.1], [10.1, 7.7], [8.8, 7.7]], jl: [[8.5, 3], [8.8, 1.8], [9.1, -0.1], [9.7, -0.1], [9.58, 2.3], [9.45, 3.1], [9.2, 4.2], [9.05, 4.9], [8.8, 5.2]] },
  pos_pls_couv: { jl: [[8.8, 2.8], [9.1, 2.8], [10.1, 4.6], [10.1, 6.4], [9.4, 6.2], [8.9, 5.2]] },
  pos_demi_couv: { jp: [[8.7, 8.1], [9.15, 7.7], [9.5, 6.95], [9.65, 6.75], [10.1, 6.7], [10.1, 9.6], [8.8, 9.6]], jl: [[8.5, 7.2], [8.9, 6.4], [9.2, 5.4], [9.7, 5.4], [9.63, 6.7], [9.45, 6.95], [9.1, 7.65], [8.7, 8.05]] },
  pos_jambes_couv: { jp: [[8.98, 2.7], [9.2, 2], [9.4, 1.2], [9.5, 0.7], [10.1, 0.6], [10.1, 4], [9.1, 3.95]], jl: [[8.45, 2.2], [8.8, -0.1], [9.35, -0.1], [9.45, 0.7], [9.35, 1.2], [9.15, 2], [8.95, 2.6]] },
  pos_flechi_couv: { jp: [[8, 6.95], [10.1, 7], [10.1, 9], [8, 9]], jl: [[8.4, 5.2], [9, 4.8], [10.1, 5.7], [10.1, 6.95], [8.4, 6.95]] },
  br_plat_couv: { toile: [[1, 5], [9, 5], [9.35, 7.5], [0.6, 7.5]], jp: [[8.9, 3.4], [9.15, 2.7], [9.4, 1.65], [10.1, 1.6], [10.1, 6.6], [8.9, 6.6]], jl: [[8.5, 1.8], [8.8, -0.1], [9.5, -0.1], [9.4, 1.6], [9.13, 2.65], [8.9, 3.3]] },
  br_pls_couv: { toile: [[1, 6], [9, 6], [9.4, 8.3], [0.7, 8.3]], jp: [[7, 5.6], [8.4, 5.6], [8.6, 8.4], [7, 8.2]], jl: [[7.9, 2.6], [9.7, 2.6], [9.7, 5.65], [7.9, 5.55]] },
  br_demi_couv: { toile: [[1, 7.2], [8.9, 7.2], [9.2, 8.75], [0.7, 8.75]], jp: [[7.8, 7.3], [8.4, 7.2], [8.7, 6.7], [8.95, 6.1], [9.4, 6.1], [9.35, 8.7], [7.8, 8.7]], jl: [[7.9, 6.3], [8.5, 5], [9.05, 5], [8.95, 6.05], [8.7, 6.65], [8.4, 7.15], [7.9, 7.2]] },
  br_jambes_couv: { toile: [[1, 7], [9, 7], [9.4, 8.4], [0.7, 8.4]], jp: [[8.8, 2.5], [9, 1.6], [9.15, 0.6], [9.9, 0.5], [9.9, 3.8], [8.8, 3.8]], jl: [[8.3, 1.7], [8.7, -0.1], [9.1, -0.1], [9.12, 0.6], [8.98, 1.6], [8.75, 2.5]] },
  br_flechi_couv: { toile: [[1, 5.6], [9, 5.6], [9.35, 7.9], [0.7, 7.9]], jp: [[7.5, 6], [9.5, 6], [9.5, 7.8], [7.5, 7.8]], jl: [[8, 4], [8.5, 3.8], [9.4, 4.5], [9.55, 5.95], [8, 5.95]] },
};

const canevas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const cache = new Map();
const MAX = 80;                                       // images gardées (quelques victimes amputées par partie)

/**
 * Image de la pose sans le ou les membres amputés.
 *  im      : image de la pose (éventuellement avec couverture / oxygène)
 *  pose    : pose de référence du relevé (« sans rien », ou « …_couv ») ; cle : identifiant du personnage et de la pose affichée
 *  B       : place de l'image de référence dans `im`, en pixels { x, y, w, h }
 *  plaies  : [{ m, near, panse }] amputations ; couvert : une couverture cache le moignon
 *  -> { im, bouts: Map(m -> [x, y] en pixels de `im`) } ; `im` d'origine si la pose n'est pas relevée
 */
export function sansMembres(im, pose, cle, B, plaies) {
  const couvert = !!PIEDS[pose], P = POSES[pose] ?? PIEDS[pose];
  if (!P) return { im, bouts: new Map() };
  const id = cle + '|' + plaies.map(({ m, near, panse }) => m.region + (near ? 'p' : 'l') + (panse ? 'x' : '')).join();
  let r = cache.get(id);
  if (!r) {
    r = decouper(im, P, B, plaies, couvert);
    if (cache.size >= MAX) cache.delete(cache.keys().next().value);
    cache.set(id, r);
  }
  return { im: r.im, bouts: new Map(plaies.map(({ m }, i) => [m, r.pts[i]]).filter(([, p]) => p)) };
}

/** Couleur médiane autour d'un point de l'image, assombrie de `f` */
function couleur(im, [x, y], f) {
  const c = canevas(9, 9), g = c.getContext('2d'); g.drawImage(im, 4 - Math.round(x), 4 - Math.round(y));
  const d = g.getImageData(0, 0, 9, 9).data, L = [[], [], []];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) for (let j = 0; j < 3; j++) L[j].push(d[i + j]);
  return `rgb(${L.map((l) => Math.round((l.sort((a, b) => a - b)[l.length >> 1] ?? 120) * f)).join()})`;
}

/** Couleur médiane de la toile du brancard (beige-brun), cherchée dans la moitié basse de l'image */
function teinteToile(im) {
  const W = im.width, H = im.height, c = canevas(W, H), g = c.getContext('2d'); g.drawImage(im, 0, 0);
  const y0 = H >> 1, d = g.getImageData(0, y0, W, H - y0).data, L = [[], [], []];
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], v = d[i + 1], b = d[i + 2];
    if (d[i + 3] > 200 && r > 115 && r < 165 && r - v > 12 && r - v < 40 && v - b > 12 && v - b < 45) { L[0].push(r); L[1].push(v); L[2].push(b); }
  }
  return L[0].length < 30 ? '#8f7350' : `rgb(${L.map((l) => l.sort((a, b) => a - b)[l.length >> 1]).join()})`;
}

/** Ôte de la zone à effacer (q) le doré de la couverture et son trait */
function garderCouverture(q, g, W, H) {
  const im = g.getImageData(0, 0, W, H).data, z = q.getImageData(0, 0, W, H), or = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const r = im[i * 4], v = im[i * 4 + 1], b = im[i * 4 + 2];
    if (im[i * 4 + 3] > 128 && r > v && v > b && r - b > 60 && (v - b) / (r - b) > 0.52) or[i] = 1;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let n = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (or[(y + dy) * W + x + dx] && x + dx >= 0 && x + dx < W) n++;
    if (n > 3) z.data[(y * W + x) * 4 + 3] = 0;
  }
  q.putImageData(z, 0, 0);
}

/** Retire les petits morceaux détachés laissés au bord de la zone effacée (bout de semelle, trait) */
function miettes(g, k, W, H) {
  const im = g.getImageData(0, 0, W, H), z = k.getContext('2d').getImageData(0, 0, W, H).data, vu = new Uint8Array(W * H);
  let change = false;
  for (let s = 0; s < W * H; s++) {
    if (vu[s] || im.data[s * 4 + 3] < 40) continue;
    const pile = [s], tas = []; let bord = false; vu[s] = 1;
    while (pile.length) {
      const i = pile.pop(), x = i % W; tas.push(i);
      for (const j of [i - 1, i + 1, i - W, i + W]) {
        if (j < 0 || j >= W * H || Math.abs(j % W - x) > 1) continue;
        if (z[j * 4 + 3] > 0) bord = true;
        if (!vu[j] && im.data[j * 4 + 3] >= 40) { vu[j] = 1; pile.push(j); }
      }
    }
    if (bord && tas.length < 260) { change = true; for (const i of tas) im.data[i * 4 + 3] = 0; }
  }
  if (change) g.putImageData(im, 0, 0);
}

function decouper(im, P, B, plaies, couvert) {
  const W = im.width, H = im.height, c = canevas(W, H), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(im, 0, 0);
  const px = ([x, y]) => [B.x + x / 10 * B.w, B.y + y / 10 * B.h];
  const pts = [], moignons = [];
  // retire la zone `k`, puis peint ce qu'on voit derrière : toile du brancard, dessous de cuisse, jambes derrière un bras
  const effacer = (k, M = {}) => {
    g.globalCompositeOperation = 'destination-out'; g.drawImage(k, 0, 0);
    miettes(g, k, W, H);
    const derriere = (peindre) => {
      const f = canevas(W, H), z = f.getContext('2d');
      peindre(z);
      z.globalCompositeOperation = 'destination-in'; z.drawImage(k, 0, 0);
      g.globalCompositeOperation = 'destination-over'; g.drawImage(f, 0, 0);
    };
    if (M.calque) derriere((z) => {
      const [dx, dy, fin = 20] = M.calque;
      z.save(); z.beginPath(); z.rect(0, 0, px([fin, 0])[0], H); z.clip();
      z.drawImage(im, dx / 10 * B.w, dy / 10 * B.h); z.restore();
    });
    const poly = M.fond ?? P.toile;
    if (poly) derriere((z) => {
      z.beginPath(); poly.forEach((p, i) => z[i ? 'lineTo' : 'moveTo'](...px(p))); z.closePath();
      z.fillStyle = M.fond ? couleur(im, px([M.axe[1][0], 7.2]), 0.62) : teinteToile(im); z.fill();
    });
    g.globalCompositeOperation = 'source-over';
  };
  for (const { m, near, panse } of plaies) {
    const M = P[(BRAS.has(m.region) ? 'b' : 'j') + (near ? 'p' : 'l')], C = COUPE[m.region];
    if (!M || !C) { pts.push(null); continue; }
    const k = canevas(W, H), q = k.getContext('2d', { willReadFrequently: true });
    const trace = (ctx, poly) => { ctx.beginPath(); poly.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](...px(p))); ctx.closePath(); };
    if (couvert) {
      trace(q, M); q.fill(); garderCouverture(q, g, W, H);
      effacer(k); pts.push(null); continue;
    }
    let [ou, t] = C;
    if (ou === 'haut' && !M.haut) { ou = 'bas'; t = 0; }
    if (M.coupe && t <= 0.5) t = M.coupe;
    const [a, b] = ou === 'haut' ? [px(M.axe[0]), px(M.axe[1])] : [px(M.axe[1]), px(M.axe[2])];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-u[1], u[0]];
    const o = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    // masque : contour du membre, au-delà de la coupe
    const zone = (poly, coupe) => {
      q.save();
      if (coupe) {
        const F = W + H;
        q.beginPath(); q.moveTo(o[0] + n[0] * F, o[1] + n[1] * F); q.lineTo(o[0] - n[0] * F, o[1] - n[1] * F);
        q.lineTo(o[0] - n[0] * F + u[0] * F, o[1] - n[1] * F + u[1] * F); q.lineTo(o[0] + n[0] * F + u[0] * F, o[1] + n[1] * F + u[1] * F); q.closePath(); q.clip();
      }
      trace(q, poly); q.fill(); q.restore();
    };
    if (ou === 'haut') { zone(M.haut, true); zone(M.bas, false); } else zone(M.bas, t > 0);
    // demi-largeurs du membre à la coupe, mesurées dans l'image
    const src = g.getImageData(0, 0, W, H).data, poly = ou === 'haut' ? M.haut : M.bas;
    trace(q, poly);
    const demi = (s) => {
      let d = 0;
      for (let i = 1; i < 60; i++) {
        const x = Math.round(o[0] - u[0] * 2 + n[0] * i * s), y = Math.round(o[1] - u[1] * 2 + n[1] * i * s);
        if (x < 0 || y < 0 || x >= W || y >= H || src[(y * W + x) * 4 + 3] < 128 || !q.isPointInPath(x + u[0] * 5, y + u[1] * 5)) break;
        d = i;
      }
      return d;
    };
    const d1 = demi(1), d2 = demi(-1);
    effacer(k, M);
    const e = [o[0] + n[0] * (d1 - d2) / 2, o[1] + n[1] * (d1 - d2) / 2];
    pts.push(e);
    if (d1 + d2 > 3) moignons.push({ e, r: (d1 + d2) / 2, a: Math.atan2(u[1], u[0]), panse });
  }
  // moignons : bout arrondi, cerné comme le reste du dessin
  for (const { e, r, a, panse } of moignons) {
    g.save(); g.translate(...e); g.rotate(a);
    g.beginPath(); g.moveTo(-1, -r); g.bezierCurveTo(r * 0.85, -r, r * 0.85, r, -1, r); g.closePath();
    g.fillStyle = panse ? '#f1efe8' : '#8e1414'; g.fill();
    g.lineWidth = 1.6; g.strokeStyle = '#1c1414'; g.stroke();
    if (panse) {
      g.fillRect(-r * 1.1, -r, r * 1.15, r * 2);
      g.strokeStyle = 'rgba(120,115,105,.8)'; g.lineWidth = 1;
      for (const x of [-0.75, -0.35, 0.05]) { g.beginPath(); g.moveTo(r * x, -r); g.lineTo(r * (x + 0.2), r); g.stroke(); }
      g.fillStyle = 'rgba(150,20,20,.55)'; g.beginPath(); g.ellipse(r * 0.3, 0, r * 0.2, r * 0.35, 0, 0, 7); g.fill();
    } else {
      g.fillStyle = '#5a0808'; g.beginPath(); g.ellipse(r * 0.22, 0, r * 0.24, r * 0.6, 0, 0, 7); g.fill();
    }
    g.restore();
  }
  return { im: c, pts };
}
