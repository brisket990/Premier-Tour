// ============================================================
//  Navigation : les personnages contournent murs et obstacles
// ============================================================
//  Grille de marche à plusieurs niveaux, générée avec le décor
//  (outils/blender/bataclan.py → scenarios/<lieu>/nav.json) : chaque case
//  de 25 cm connaît la hauteur de ses sols praticables (rez-de-chaussée,
//  balcon, marches…). Un personnage garde son niveau : passer sous le
//  balcon ne le fait pas monter dessus ; il n'y accède que par l'escalier.
//
//  Sans grille (autres scénarios), les déplacements restent en ligne droite.
//
//  Un trajet (route) = points { x, y, z } (pixels du plan, z en mètres) et
//  longueurs cumulées : pointAt(route, s) donne la position après s pixels.

const NONE = -32768;
const SQ2 = Math.SQRT2;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export async function loadNav(scenario, plan) {
  if (!scenario.nav) return null;
  try {
    const r = await fetch(scenario.base + scenario.nav);
    if (!r.ok) return null;
    return createNav(await r.json(), plan, scenario);
  } catch (e) {
    console.warn('Navigation indisponible :', e);
    return null;
  }
}

export function createNav(d, plan, scenario) {
  const { cols, rows } = d;
  const L = d.niveaux, N = cols * rows;
  const i16 = (b64) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Int16Array(bytes.buffer);
  };
  const H = i16(d.h);
  const TOP = d.dessus ? i16(d.dessus) : null;
  const pxPerM = plan.w / (scenario.scale?.planWidthMeters ?? 50);
  const cell = d.case * pxPerM;                 // pixels du plan par case
  const PAS = d.pas ?? 0.46;                    // plus haute marche franchissable (m)
  const Z = new Float32Array(L * N);
  for (let i = 0; i < L * N; i++) Z[i] = H[i] === NONE ? NaN : H[i] / 100;

  const cx = (ci) => ((ci % cols) + 0.5) * cell;
  const cy = (ci) => (Math.floor(ci / cols) + 0.5) * cell;
  const cellAt = (x, y) => {
    const c = Math.floor(x / cell), r = Math.floor(y / cell);
    return c < 0 || r < 0 || c >= cols || r >= rows ? -1 : r * cols + c;
  };

  /** Nœud de la case (x, y) au niveau le plus proche de z (à tol près), sinon -1 */
  function nodeAt(x, y, z, tol = PAS + 0.1) {
    const ci = cellAt(x, y);
    if (ci < 0) return -1;
    let best = -1, bd = tol;
    for (let l = 0; l < L; l++) {
      const zz = Z[l * N + ci];
      if (zz !== zz) continue;
      const dz = Math.abs(zz - z);
      if (dz <= bd) { bd = dz; best = l * N + ci; }
    }
    return best;
  }

  /** Nœud praticable le plus proche ; sans z, on prend le sol le plus haut (celui qu'on voit sur le plan) */
  function nearest(x, y, z = null, maxM = 8) {
    const c0 = Math.floor(x / cell), r0 = Math.floor(y / cell);
    const R = Math.ceil(maxM / d.case);
    let best = -1, bc = Infinity, foundAt = -1;
    for (let rad = 0; rad <= R; rad++) {
      if (foundAt >= 0 && rad > foundAt + 3) break;
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          if (Math.max(Math.abs(dr), Math.abs(dc)) !== rad) continue;
          const r = r0 + dr, c = c0 + dc;
          if (r < 0 || c < 0 || r >= rows || c >= cols) continue;
          const ci = r * cols + c;
          for (let l = 0; l < L; l++) {
            const zz = Z[l * N + ci];
            if (zz !== zz) continue;
            const dist = Math.hypot(cx(ci) - x, cy(ci) - y);
            const cost = dist + (z == null ? -zz * 0.01 * cell : Math.abs(zz - z) * pxPerM * 3);
            if (cost < bc) { bc = cost; best = l * N + ci; if (foundAt < 0) foundAt = rad; }
          }
        }
      }
    }
    return best;
  }

  /** Hauteur du sol sous (x, y) pour qui était à zPrev : on reste sur son niveau */
  function zAt(x, y, zPrev) {
    const n = nodeAt(x, y, zPrev);
    return n < 0 ? zPrev : Z[n];
  }
  /** Hauteur du sol « vu du dessus » (là où l'on voit une victime sur le plan) */
  function topZ(x, y) {
    const ci = cellAt(x, y);
    if (TOP && ci >= 0 && TOP[ci] !== NONE) return TOP[ci] / 100;
    const n = nearest(x, y, null, 2);
    return n < 0 ? 0 : Z[n];
  }

  // voisins d'un nœud (8 directions, pas de coin coupé)
  const nbBuf = new Int32Array(8), nbCost = new Float32Array(8);
  function levelNear(ci, z) {
    let best = -1, bd = PAS;
    for (let l = 0; l < L; l++) {
      const zz = Z[l * N + ci];
      if (zz !== zz) continue;
      const dz = Math.abs(zz - z);
      if (dz <= bd) { bd = dz; best = l * N + ci; }
    }
    return best;
  }
  function neighbours(n) {
    const ci = n % N, z = Z[n];
    const c = ci % cols, r = (ci - c) / cols;
    let k = 0;
    for (let i = 0; i < 8; i++) {
      const [dc, dr] = DIRS[i];
      const cc = c + dc, rr = r + dr;
      if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
      if (dc && dr && (levelNear(r * cols + cc, z) < 0 || levelNear(rr * cols + c, z) < 0)) continue;
      const m = levelNear(rr * cols + cc, z);
      if (m < 0) continue;
      nbBuf[k] = m; nbCost[k] = (dc && dr ? SQ2 : 1) * cell; k++;
    }
    return k;
  }

  // ---------- recherche (A* / Dijkstra) sur tableaux réutilisés ----------
  const g = new Float32Array(L * N), from = new Int32Array(L * N), stamp = new Uint32Array(L * N), closed = new Uint32Array(L * N);
  let gen = 0;
  const heapN = [], heapF = [];
  function push(n, f) {
    let i = heapN.length;
    heapN.push(n); heapF.push(f);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapF[p] <= f) break;
      heapN[i] = heapN[p]; heapF[i] = heapF[p]; i = p;
    }
    heapN[i] = n; heapF[i] = f;
  }
  function pop() {
    const top = heapN[0], n = heapN.pop(), f = heapF.pop();
    if (heapN.length) {
      let i = 0;
      const len = heapN.length;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= len) break;
        if (c + 1 < len && heapF[c + 1] < heapF[c]) c++;
        if (heapF[c] >= f) break;
        heapN[i] = heapN[c]; heapF[i] = heapF[c]; i = c;
      }
      heapN[i] = n; heapF[i] = f;
    }
    return top;
  }

  /** A* de s vers un but : nœud précis, ou n'importe quel nœud à moins de goal.r (px) */
  function search(s, goal) {
    gen++;
    heapN.length = 0; heapF.length = 0;
    const gx = goal.x, gy = goal.y, gr = goal.r ?? 0, gz = goal.z, gdz = goal.dz ?? 1.5;
    const target = goal.node ?? -1;
    const h = (n) => {
      const ci = n % N;
      return Math.max(0, Math.hypot(cx(ci) - gx, cy(ci) - gy) - gr);
    };
    const isGoal = (n) => (target >= 0 ? n === target
      : h(n) <= 0 && (gz == null || Math.abs(Z[n] - gz) <= gdz));
    g[s] = 0; from[s] = -1; stamp[s] = gen;
    push(s, h(s));
    let best = s, bestH = h(s), expanded = 0;
    while (heapN.length) {
      const n = pop();
      if (closed[n] === gen) continue;
      closed[n] = gen;
      if (isGoal(n)) return { end: n, ok: true };
      const hn = h(n);
      if (hn < bestH) { bestH = hn; best = n; }
      if (++expanded > 250000) break;
      const k = neighbours(n);
      for (let i = 0; i < k; i++) {
        const m = nbBuf[i], ng = g[n] + nbCost[i];
        if (stamp[m] === gen && ng >= g[m]) continue;
        stamp[m] = gen; g[m] = ng; from[m] = n;
        push(m, ng + h(m));
      }
    }
    return { end: best, ok: false };       // inaccessible : au plus près
  }

  /** Ligne droite praticable entre deux points, en suivant le niveau (pas de saut de plus d'une marche) */
  function clear(ax, ay, az, bx, by, bz) {
    const dist = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.ceil(dist / (cell * 0.35)));
    let z = az;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const n = nodeAt(ax + (bx - ax) * t, ay + (by - ay) * t, z, PAS);
      if (n < 0) return false;
      z = Z[n];
    }
    return Math.abs(z - bz) < 0.05;
  }

  // chemin de cases → quelques segments droits (on coupe dès qu'on voit plus loin)
  function smooth(pts) {
    if (pts.length <= 2) return pts;
    const out = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = i + 1;
      // on avance par bonds, puis on affine
      let stride = 8;
      while (stride >= 1) {
        while (j + stride < pts.length && clear(pts[i].x, pts[i].y, pts[i].z, pts[j + stride].x, pts[j + stride].y, pts[j + stride].z)) j += stride;
        stride >>= 1;
      }
      out.push(pts[j]);
      i = j;
    }
    return out;
  }

  function nodesToPts(end) {
    const pts = [];
    for (let n = end; n >= 0; n = from[n]) pts.push({ x: cx(n % N), y: cy(n % N), z: Z[n] });
    return pts.reverse();
  }

  function startNode(p) {
    if (p.z != null) {
      const n = nodeAt(p.x, p.y, p.z);
      if (n >= 0) return n;
    }
    return nearest(p.x, p.y, p.z);
  }

  /**
   * Trajet de `a` {x, y, z} vers `b` {x, y, z?, r?, dz?} :
   *  r (px) = s'arrêter dès qu'on est à moins de r du but (à un niveau compatible : |z − b.z| ≤ dz).
   */
  function route(a, b) {
    const s = startNode(a);
    if (s < 0) return straight(a, b);
    let goal;
    if (b.r) goal = { x: b.x, y: b.y, r: b.r, z: b.z, dz: b.dz };
    else {
      const t = startNode({ x: b.x, y: b.y, z: b.z ?? null });
      if (t < 0) return straight(a, b);
      goal = { x: cx(t % N), y: cy(t % N), node: t };
    }
    const { end, ok } = search(s, goal);
    const pts = nodesToPts(end);
    pts[0] = { x: a.x, y: a.y, z: Z[s] };
    // point exact visé, s'il est accessible depuis la dernière case
    const last = pts[pts.length - 1];
    if (ok && !b.r && (pts.length === 1 || clear(last.x, last.y, last.z, b.x, b.y, last.z))) pts.push({ x: b.x, y: b.y, z: last.z });
    return makeRoute(smooth(pts), ok, nav);
  }

  // ---------- champs de distance (beaucoup de marcheurs vers un même point) ----------
  const fields = new Map();
  /** Distances de chaque nœud jusqu'au point (calculées une fois) */
  function field(p) {
    const key = `${Math.round(p.x)}|${Math.round(p.y)}|${p.z ?? ''}`;
    if (fields.has(key)) return fields.get(key);
    const t = startNode(p);
    const dist = new Float32Array(L * N).fill(Infinity);
    if (t >= 0) {
      heapN.length = 0; heapF.length = 0;
      dist[t] = 0;
      push(t, 0);
      while (heapN.length) {
        const f = heapF[0], n = pop();
        if (f > dist[n]) continue;
        const k = neighbours(n);
        for (let i = 0; i < k; i++) {
          const m = nbBuf[i], nd = Math.fround(f + nbCost[i]);      // même précision que dist (Float32)
          if (nd < dist[m]) { dist[m] = nd; push(m, nd); }
        }
      }
    }
    const F = { dist, p, t };
    fields.set(key, F);
    return F;
  }
  /** Trajet en descendant un champ de distance */
  function routeField(F, a) {
    let n = startNode(a);
    if (n < 0 || F.t < 0 || !(F.dist[n] < Infinity)) return route(a, F.p);
    const pts = [{ x: a.x, y: a.y, z: Z[n] }];
    let guard = 0;
    while (F.dist[n] > 0 && guard++ < 20000) {
      const k = neighbours(n);
      let best = -1, bd = F.dist[n];
      for (let i = 0; i < k; i++) if (F.dist[nbBuf[i]] < bd) { bd = F.dist[nbBuf[i]]; best = nbBuf[i]; }
      if (best < 0) break;
      n = best;
      pts.push({ x: cx(n % N), y: cy(n % N), z: Z[n] });
    }
    const last = pts[pts.length - 1];
    if (clear(last.x, last.y, last.z, F.p.x, F.p.y, last.z)) pts.push({ x: F.p.x, y: F.p.y, z: last.z });
    return makeRoute(smooth(pts), true, nav);
  }

  /** Point praticable le plus proche (centre de case) */
  function snap(x, y, z = null) {
    const n = nearest(x, y, z);
    return n < 0 ? { x, y, z: z ?? 0 } : { x: cx(n % N), y: cy(n % N), z: Z[n] };
  }

  const nav = { cell, pxPerM, zOf: (n) => Z[n], nodeAt, nearest, snap, zAt, topZ, route, field, routeField, clear };
  return nav;
}

// ---------- trajets ----------
function makeRoute(pts, ok = true, nav = null) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  return { pts, cum, len: cum[cum.length - 1], ok, nav };
}

/** Ligne droite (scénarios sans grille de navigation) */
export function straight(a, b) {
  let { x, y } = b;
  const d = Math.hypot(x - a.x, y - a.y);
  if (b.r && d > 0) { const k = Math.max(0, d - b.r) / d; x = a.x + (x - a.x) * k; y = a.y + (y - a.y) * k; }   // s'arrêter à r du but
  return makeRoute([{ x: a.x, y: a.y, z: a.z ?? null }, { x, y, z: a.z ?? null }]);
}

/** Trajet de a vers b : grille si disponible, sinon ligne droite */
export function routeTo(nav, a, b) {
  return nav ? nav.route(a, b) : straight(a, b);
}

/** Position après s pixels de marche ; zPrev : niveau où l'on se trouvait (pour ne pas sauter d'étage) */
export function pointAt(rt, s, zPrev = null) {
  const { pts, cum } = rt;
  if (s <= 0 || pts.length < 2) return { ...pts[0] };
  if (s >= rt.len) return { ...pts[pts.length - 1] };
  let i = 1;
  while (cum[i] < s) i++;
  const a = pts[i - 1], b = pts[i];
  const t = (s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
  const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
  if (a.z == null || b.z == null) return { x, y, z: null };
  const zi = a.z + (b.z - a.z) * t;
  if (!rt.nav) return { x, y, z: zi };
  // on garde son niveau ; si l'on a franchi plusieurs marches d'un coup (image lente), le tracé fait foi
  let n = zPrev == null ? -1 : rt.nav.nodeAt(x, y, zPrev);
  if (n < 0) n = rt.nav.nodeAt(x, y, zi);
  if (n < 0) n = rt.nav.nodeAt(x, y, zPrev ?? zi, 99);      // grand saut : le niveau le plus proche
  return { x, y, z: n < 0 ? zi : rt.nav.zOf(n) };
}

/** Avance un marcheur { x, y, z, route, s } de `step` pixels ; true à l'arrivée */
export function advance(m, step) {
  const rt = m.route;
  if (!rt) return true;
  m.s = Math.min(rt.len, (m.s ?? 0) + step);
  const p = pointAt(rt, m.s, m.z);
  m.x = p.x; m.y = p.y;
  if (p.z != null) m.z = p.z;
  return m.s >= rt.len;
}

/** Hauteur d'une victime : la sienne si elle se déplace, sinon le sol vu du dessus */
export function victimZ(nav, v) {
  if (v.z != null) return v.z;
  return nav ? nav.topZ(v.x, v.y) : null;
}

/** Deux personnages sont-ils au même étage (on ne soigne pas à travers le plancher du balcon) ? */
export function sameLevel(nav, a, v, tol = 1.6) {
  if (!nav || a.z == null) return true;
  const z = victimZ(nav, v);
  return z == null || Math.abs(a.z - z) <= tol;
}
