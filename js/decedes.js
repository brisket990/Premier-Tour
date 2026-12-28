// ============================================================
//  Décédés supplémentaires au point d'impact (Nice, métro)
// ============================================================
//  scenario.json → "decedes": { type, part | nombre, chemin, largeurM, ou }
//   - type     : 'camion' ou 'explosion' (tableaux ci-dessous) ;
//   - part     : 0.3 = 15 décédés de plus pour 50 victimes demandées ; ou nombre : fixe ;
//   - chemin   : ligne le long de laquelle les poser (0..1 du plan) ;
//   - largeurM : distance maximale d'un corps à cette ligne (m) ;
//   - ou       : texte du menu (« au centre de l'explosion »).
//  Fiches inventées, fabriquées ici : adultes seulement, décès évident. Elles s'ajoutent
//  aux victimes demandées ; ni le sac ni le n° de partie n'en dépendent.

const TABLEAUX = {
  camion: {
    mecanismes: ['Écrasé(e) sous les roues du camion', 'Écrasé(e) sous les roues du camion', 'Percuté(e) par le camion'],
    // [bilan lésionnel, ce qui se voit, blessures dessinées]
    lesions: [
      ['Amputation traumatique des deux cuisses, écrasement du bassin.', 'deux jambes arrachées', 'amput:thigh:R amput:thigh:L fracture:pelvis:C:big'],
      ['Amputation de cuisse gauche, fracas du bassin.', 'jambe gauche arrachée', 'amput:thigh:L fracture:pelvis:C:big hematoma:abdomen:C'],
      ['Amputation de cuisse droite, éviscération.', 'jambe droite arrachée, abdomen ouvert', 'amput:thigh:R tear:abdomen:C:big'],
      ['Amputation de jambe droite, écrasement thoracique.', 'jambe droite arrachée, thorax enfoncé', 'amput:calf:R blunt:chest:C:big'],
      ['Amputation des deux jambes, traumatisme crânien majeur.', 'deux jambes sectionnées', 'amput:calf:R amput:calf:L fracture:head:C'],
      ['Amputation du bras droit, écrasement thoracique.', 'bras droit arraché, thorax enfoncé', 'amput:arm:R blunt:chest:C:big fracture:ribs:R'],
      ['Amputation du bras gauche et de la jambe gauche.', 'bras et jambe gauches arrachés', 'amput:arm:L amput:calf:L blunt:chest:L:big'],
      ['Amputation de cuisse droite et de l\'avant-bras droit.', 'jambe et avant-bras droits arrachés', 'amput:thigh:R amput:forearm:R fracture:pelvis:C:big'],
      ['Amputation de l\'avant-bras gauche, fracas crânien.', 'avant-bras gauche arraché, crâne déformé', 'amput:forearm:L fracture:head:C hematoma:face:C'],
      ['Amputation de jambe gauche, fracture ouverte de cuisse droite.', 'jambe gauche arrachée, cuisse droite déformée', 'amput:calf:L tear:thigh:R:big fracture:thigh:R'],
      ['Amputation du genou droit et du bras gauche, écrasement du bassin.', 'jambe droite et bras gauche arrachés', 'amput:knee:R amput:arm:L fracture:pelvis:C:big'],
      ['Amputation des deux bras, écrasement thoracique.', 'deux bras arrachés, thorax enfoncé', 'amput:arm:R amput:arm:L blunt:chest:C:big'],
      ['Écrasement abdominal avec éviscération, délabrement de cuisse droite.', 'abdomen et cuisse droite ouverts', 'tear:abdomen:C:big tear:thigh:R:big fracture:pelvis:C'],
      ['Fracas crânien, plaie de la face, écrasement thoracique.', 'crâne déformé, thorax enfoncé', 'fracture:head:C tear:face:C blunt:chest:C:big'],
    ],
  },
  explosion: {
    mecanismes: ['Explosion dans la rame (au contact)'],
    lesions: [
      ['Amputation des deux cuisses, éviscération, brûlures.', 'deux jambes arrachées, abdomen ouvert', 'amput:thigh:R amput:thigh:L tear:abdomen:C:big burn:body:C:big'],
      ['Amputation de cuisse droite et du bras droit, blast.', 'jambe et bras droits arrachés', 'amput:thigh:R amput:arm:R burn:body:C:big blast:body'],
      ['Amputation des deux jambes et de l\'avant-bras gauche, criblage.', 'deux jambes et avant-bras gauche arrachés', 'amput:calf:R amput:calf:L amput:forearm:L shards:chest:C:big'],
      ['Amputation des deux bras, criblage du thorax et de la face.', 'deux bras arrachés, visage criblé', 'amput:arm:R amput:arm:L shards:chest:C:big shards:face:C burn:face:C'],
      ['Amputation de cuisse gauche et du bras gauche, éviscération.', 'jambe et bras gauches arrachés, abdomen ouvert', 'amput:thigh:L amput:arm:L tear:abdomen:C:big burn:body:C'],
      ['Amputation de cuisse gauche et de jambe droite, blast.', 'deux jambes arrachées', 'amput:thigh:L amput:calf:R shards:abdomen:C:big blast:body'],
    ],
  },
};

/** Nombre de décédés à ajouter pour `n` victimes demandées */
export const decedesPour = (scenario, n) => scenario.decedes?.nombre ?? Math.round(n * (scenario.decedes?.part ?? 0));

export function creerDecedes(scenario, n, rng, victims) {
  const total = decedesPour(scenario, n);
  if (!total) return [];
  const { mecanismes, lesions } = TABLEAUX[scenario.decedes.type];
  const prefixe = victims[0].id.replace(/\d+$/, '');
  const dernier = Math.max(...victims.map((v) => parseInt(v.id.replace(/\D/g, ''), 10) || 0));
  let paquet = [];
  return Array.from({ length: total }, (_, i) => {
    if (!paquet.length) paquet = rng.shuffle(lesions.slice());      // chaque tableau une fois avant de recommencer
    const [lesion, vu, injuries] = paquet.pop();
    const homme = rng.next() < 0.5;
    const mechanism = mecanismes[Math.floor(rng.next() * mecanismes.length)];
    return {
      id: `${prefixe}${dernier + 1 + i}`, extra: true, zone: null, impact: true,
      clinical: { sex: homme ? 'Homme' : 'Femme', age: 19 + Math.floor(rng.next() * 58), mechanism,
        pres: `Inerte, ${homme ? 'aréactif' : 'aréactive'}, ${vu}.`,
        vent: 'FR : 0/min - Apnée.', circ: 'FC : 0 bpm - PA : imprenable.', neuro: 'GCS 3 (E1 V1 M1).', lesion },
      truth: { triage: 'BLACK', accept: [], limit: false, why: 'Décès constaté : aucune ressource à engager.', note: '', regle: 'decede' },
      profile: 'dead', actions: {}, injuries,
    };
  });
}

/** Tire un point le long du chemin, écarté au plus de `largeurM`, loin des corps déjà posés */
export function pointImpact(cfg, plan, placed, minDist, pxPerM, rng, avoid, sol) {
  const P = cfg.chemin.map(([x, y]) => [x * plan.w, y * plan.h]);
  const L = P.slice(1).map((b, i) => Math.hypot(b[0] - P[i][0], b[1] - P[i][1]));
  const total = L.reduce((a, b) => a + b, 0);
  let best = null, bestD = -1;
  for (let t = 0; t < 240; t++) {
    let s = rng.next() * total, i = 0;
    while (i < L.length - 1 && s > L[i]) s -= L[i++];
    const [ax, ay] = P[i], ux = (P[i + 1][0] - ax) / L[i], uy = (P[i + 1][1] - ay) / L[i];
    const e = (rng.next() + rng.next() - 1) * cfg.largeurM * pxPerM;     // plus dense sur la ligne
    const x = ax + ux * s - uy * e, y = ay + uy * s + ux * e;
    if ((sol && !sol(x, y)) || avoid.some((a) => Math.hypot(a.x - x, a.y - y) < a.r)) continue;
    let d = Infinity;
    for (const p of placed) d = Math.min(d, Math.hypot(p.x - x, p.y - y));
    if (d >= minDist) return { x, y };
    if (d > bestD) { bestD = d; best = { x, y }; }
  }
  return best ?? { x: P[0][0], y: P[0][1] };
}
