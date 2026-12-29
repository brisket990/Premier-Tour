// ============================================================
//  L'équipe SMUR du joueur : un pion sur le plan, un périmètre
//  d'action, des déplacements qui prennent du temps.
// ============================================================
//  On n'examine / soigne que les victimes à portée (reachMeters).
//  Cliquer plus loin fait marcher l'équipe (speedMps) : impossible de
//  « sauter » d'un bout à l'autre de la salle.
import { CONFIG } from './config.js';
import { equipesOn, drawSmurTrio } from './equipes.js';
import { routeTo, advance, victimZ, sameLevel } from './nav.js';

export function createTeam(state, scenario, plan) {
  const t = scenario.team ?? {};
  const pxPerM = plan.w / (scenario.scale?.planWidthMeters ?? 50);
  const start = t.start ?? [0.5, 0.9];
  const team = {
    label: t.label ?? 'SMUR',
    x: start[0] * plan.w,
    y: start[1] * plan.h,
    reach: (t.reachMeters ?? 4) * pxPerM,
    speed: (t.speedMps ?? 1.5) * CONFIG.allure * pxPerM,     // px par seconde de jeu
    target: null,                            // { x, y, z?, victim? }
    route: null,                             // trajet en cours (contourne murs et obstacles)
    walkedM: 0,
  };
  const nav = () => state.nav ?? null;
  if (nav()) team.z = nav().zAt(team.x, team.y, nav().topZ(team.x, team.y));
  let onArrive = null;

  const toM = (px) => px / pxPerM;
  const dist = (x, y) => Math.hypot(x - team.x, y - team.y);
  const inReach = (v) => dist(v.x, v.y) <= team.reach + v.w * 0.5 && sameLevel(nav(), team, v);

  // trajet vers la cible : on s'arrête dès que la victime est à portée (et au même niveau)
  function plan_(tg) {
    const from = { x: team.x, y: team.y, z: team.z };
    if (tg.victim) {
      const v = tg.victim;
      tg.vx = v.x; tg.vy = v.y;
      return routeTo(nav(), from, { x: v.x, y: v.y, z: victimZ(nav(), v), dz: 1.2, r: Math.max(team.reach * 0.25, team.reach + v.w * 0.5 - 0.6 * pxPerM) });
    }
    return routeTo(nav(), from, { x: tg.x, y: tg.y, z: tg.z ?? null });
  }

  /** Se diriger vers un point ou une victime (ouverture automatique à l'arrivée) ; z : niveau visé (vue 3D) */
  function goTo(x, y, victim = null, z = null) {
    team.target = { x, y, z, victim };
    team.route = plan_(team.target);
    team.s = 0;
  }

  /** Secondes de marche pour atteindre la portée de la victime */
  function etaTo(v) {
    let d = dist(v.x, v.y) - team.reach - v.w * 0.5;
    if (nav() && (d > 0 || !sameLevel(nav(), team, v))) {
      const rt = plan_({ victim: v });
      d = rt.len;
    }
    return Math.max(0, toM(d)) / (team.speed / pxPerM);
  }

  function update(dtMs) {
    const tg = team.target;
    if (!tg || !state.clock.running) return;
    if (tg.victim && (tg.victim.evac?.state === 'pma')) { team.target = null; return; }
    if (tg.victim && inReach(tg.victim)) {
      team.target = null; team.route = null;
      onArrive?.(tg.victim);
      return;
    }
    // cible posée par le réseau, ou victime qui s'est déplacée : nouveau trajet
    if (!team.route || (tg.victim && Math.hypot(tg.victim.x - tg.vx, tg.victim.y - tg.vy) > 1.5 * pxPerM)) {
      team.route = plan_(tg); team.s = 0;
    }
    const x0 = team.x, y0 = team.y;
    const done = advance(team, team.speed * (dtMs / 1000));
    team.walkedM += toM(Math.hypot(team.x - x0, team.y - y0));
    if (done) {
      team.route = null;
      if (!tg.victim) team.target = null;
      else if (!inReach(tg.victim)) team.target = null;      // inaccessible : on s'arrête au plus près
    }
  }

  // ---------- dessin (repère écran, par-dessus la pénombre) ----------
  function draw(ctx, camera, now, { victim = null } = {}) {
    const [sx, sy] = camera.worldToScreen(team.x, team.y);
    const r = team.reach * camera.zoom;

    // périmètre d'action
    ctx.save();
    ctx.strokeStyle = 'rgba(120, 200, 255, 0.75)';
    ctx.fillStyle = 'rgba(120, 200, 255, 0.07)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.lineDashOffset = -now / 60;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // trajet en cours
    const tg = team.target;
    if (tg) {
      const [tx, ty] = camera.worldToScreen(tg.victim ? tg.victim.x : tg.x, tg.victim ? tg.victim.y : tg.y);
      ctx.setLineDash([4, 6]);
      ctx.strokeStyle = 'rgba(120, 200, 255, 0.9)';
      ctx.beginPath(); ctx.moveTo(sx, sy);
      const rt = team.route;                      // le trajet réel (il contourne les obstacles)
      if (rt) {
        for (let i = 1; i < rt.pts.length; i++) {
          if (rt.cum[i] <= (team.s ?? 0)) continue;
          const [px, py] = camera.worldToScreen(rt.pts[i].x, rt.pts[i].y);
          ctx.lineTo(px, py);
        }
      }
      ctx.lineTo(tx, ty); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(tx, ty, 6, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();

    // personnages (vue personnages) : le trio, à genoux autour de la victime examinée
    if (equipesOn()) {
      drawSmurTrio(ctx, camera, team, { victim: victim && inReach(victim) ? victim : null });
      return;
    }
    // pion
    ctx.save();
    ctx.fillStyle = team.color ?? '#0b3d91';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(sx, sy, 15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = '800 9px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(team.label, sx, sy + 0.5);
    if (tg) {
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(200, 230, 255, 0.95)';
      ctx.fillText('déplacement…', sx, sy + 26);
    }
    ctx.restore();
  }

  return {
    team, goTo, etaTo, inReach, update, draw,
    distMeters: (v) => toM(dist(v.x, v.y)),
    stop: () => { team.target = null; },
    set onArrive(fn) { onArrive = fn; },
  };
}
