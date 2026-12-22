// BEARing: phase 2, 3 and 5 analysis on top of the planner (WCP Hero Heist).
//
// Archetypes (class + mechanisms -> actions, risk grid), the competency sweep,
// break-even prototype targets, Monte Carlo score spread and ranking-point
// odds. Every function takes the game + timing library and returns plain
// numbers, so the pages and node tests read the same results.

import { alignFor, travelFor, quantile } from './stats.js';
import { hasData, planMatch, monteCarlo, actionCost, actionById, archById, listCycles, canReach } from './model.js';
import { rng } from './rng.js';

// ---------- mechanisms -> actions ----------
// The rules the pages print. An action is possible when the robot has every
// mechanism it needs AND its class can carry the piece:
//   every action               a drivetrain (Swerve or Tank drive)
//   leave the tower, park      the drivetrain only
//   low climb                  Climber (every climb hangs from a pad 66 in up)
//   medium climb               Climber
//   high climb                 Climber, and the robot is folds to 33 in (45 + 33 = the 78 in limit)
//   bubble pickups             Ball intake (class must carry bubbles: Mystic or Gadgeteer)
//   shoot a bubble             Ball intake + Shooter, from a launch zone
//   panel pickups              Panel gripper (class must carry panels: Commander or Gadgeteer)
//   slot mailbox delivery      Panel gripper
//   foothill (top) mailbox     Panel gripper + Elevator (lift the disc over the top)
export const DRIVES = ['Swerve', 'Tank drive'];
export const PARTS = ['Panel gripper', 'Ball intake', 'Shooter', 'Elevator', 'Climber'];
export const MECH_DOF = { Swerve: 1, 'Tank drive': 0, 'Panel gripper': 1, 'Ball intake': 1, Shooter: 1, Elevator: 1, Climber: 1 };

export function canDo(actionId, mechs, flags = {}, cls = null) {
  const m = new Set(mechs);
  if (!DRIVES.some((d) => m.has(d))) return false;
  const panels = !cls || (cls.hold.panel || cls.holdOnly?.panel) > 0, bubbles = !cls || (cls.hold.bubble || cls.holdOnly?.bubble) > 0;
  switch (actionId) {
    case 'leave_tower': case 'park': return true;
    case 'climb_low': case 'climb_mid': return m.has('Climber');
    case 'climb_high': return m.has('Climber') && !!flags.highClimb;
    case 'pickup_bubble_floor': case 'pickup_bubble_hp': return bubbles && m.has('Ball intake');
    case 'shoot_bubble': return bubbles && m.has('Ball intake') && m.has('Shooter');
    case 'pickup_panel_hp': case 'pickup_panel_floor': case 'deliver_slot': return panels && m.has('Panel gripper');
    case 'deliver_top': return panels && m.has('Panel gripper') && m.has('Elevator');
    default: return false;
  }
}

export function deriveCan(game, mechs, flags = {}, clsId = null) {
  const cls = clsId ? game.classes[clsId] : null;
  return game.actions.map((a) => a.id).filter((id) => canDo(id, mechs, flags, cls));
}
export const dofOf = (mechs) => mechs.reduce((s, m) => s + (MECH_DOF[m] ?? 1), 0);
export const flagsOf = (arch) => ({ highClimb: arch.can.includes('climb_high') });

// in-memory archetype from a class and ticked mechanisms (never saved)
export function buildArchetype(game, clsId, mechs, flags, id = 'custom', name = 'Your build') {
  // a robot folded to 33 in for the high climb can't also carry a tall elevator
  return { id, class: clsId, ...(flags.highClimb && mechs.includes('Climber') ? { reachIn: 60 } : {}), name, notes: 'Built on the page, not saved.', mechanisms: [...mechs], dof: dofOf(mechs), can: deriveCan(game, mechs, flags, clsId) };
}
// planMatch looks archetypes up in game.archetypes, so add ours to a copy
export function withArchetype(game, arch) {
  return { ...game, archetypes: [...game.archetypes.filter((a) => a.id !== arch.id), arch] };
}

// ---------- archetype x tier comparison ----------
export const q = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
export const pieces = (plan) => plan.scored.panel + plan.scored.bubble;

export function compareAll(game, lib, n = 300, seed = 1000) {
  const rows = [];
  for (const a of game.archetypes) for (const t of game.tiers) {
    const p = planMatch(game, lib, a.id, t.id);
    const s = monteCarlo(game, lib, a.id, t.id, (i) => rng(seed + i), n);
    rows.push({ arch: a, tier: t.id, plan: p, total: p.total, pieces: pieces(p), mc: s, median: q(s, 0.5), p10: q(s, 0.1), p90: q(s, 0.9) });
  }
  return rows;
}

// ---------- risk grid ----------
// Risk of failure: success rate of the time class the mechanism is
// responsible for, at the chosen tier (>= 90% low, 75-90% medium, < 75% high).
// Drivetrains have no failure rows in the runs: tank is rated low and swerve
// medium as a stated assumption.
// Consequence of failure: share of the archetype's expected points lost when
// the planner reruns the match without the actions that mechanism enables
// (< 20% low, 20-50% medium, > 50% high).
export const MECH_CLASS = { 'Panel gripper': 'deliver_slot', 'Ball intake': 'intake_bubble_floor', Shooter: 'shoot_bubble', Elevator: 'deliver_top', Climber: 'climb_mid' };
export const level = (x, lo, hi) => (x < lo ? 0 : x < hi ? 1 : 2);
export const LEVELS = ['Low', 'Medium', 'High'];

export function riskGrid(game, lib, arch, tier) {
  const g = withArchetype(game, arch);
  // judged on sampled matches (same seeds both ways), so losing a part never looks like a gain
  const avg = (gg, id) => { const s = monteCarlo(gg, lib, id, tier, (i) => rng(500 + i), 60); return s.reduce((x, y) => x + y, 0) / s.length; };
  const base = avg(g, arch.id);
  const flags = flagsOf(arch), cls = game.classes[arch.class];
  return arch.mechanisms.map((m) => {
    let fail, failWhy, n = null;
    if (DRIVES.includes(m)) {
      fail = m === 'Swerve' ? 1 : 0; failWhy = `no failure rows for drivetrains; ${m === 'Swerve' ? 'swerve rated medium' : 'tank rated low'} (assumed)`;
    } else {
      const tc = m === 'Climber' && arch.can.includes('climb_high') ? 'climb_high' : MECH_CLASS[m], al = alignFor(lib, tc, tier, arch.id);
      const s = al?.success ?? 1; n = al?.attempts ?? 0;
      fail = 2 - level(s, 0.75, 0.9); failWhy = `${game.timeClasses[tc].label.toLowerCase()} succeeds ${Math.round(s * 100)}% at ${tier}`;
    }
    const rest = arch.mechanisms.filter((x) => x !== m);
    const keep = arch.can.filter((id) => canDo(id, rest, flags, cls));
    const lostActions = arch.can.filter((id) => !keep.includes(id));
    const broken = { ...arch, id: `${arch.id}__no_${m}`, can: keep };
    const after = lostActions.length ? Math.min(base, avg(withArchetype(g, broken), broken.id)) : base;
    const share = base > 0 ? (base - after) / base : 0;
    return { mech: m, fail, failWhy, n, lostActions, before: base, after, share, cons: level(share, 0.2, 0.5) };
  });
}

// ---------- competency sweep ----------
// speed multiplies every time (0.5 = twice as fast as the tier measured).
export const SWEEP = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.4, 2.8, 3];

// "the wall" in Hero Heist: every district this robot can work is as owned as its pieces can make it
// (fully owned for a panel robot, partly owned for a bubble-only robot). Past that, extra speed only buys
// 3-point bubbles into districts already owned.
export function atWall(game, arch, plan) {
  const panels = arch.can.includes('deliver_slot') || arch.can.includes('deliver_top');
  const reach = game.districts.filter((d) => !panels || (canReach(game, arch, d) && arch.can.includes(d.mailbox === 'top' ? 'deliver_top' : 'deliver_slot'))).length;
  return panels ? plan.owned.full >= reach : plan.owned.partial + plan.owned.full >= reach;
}

export function sweep(game, lib, archIds, tier, mults = SWEEP) {
  return archIds.map((id) => {
    const arch = archById(game, id);
    const pts = mults.map((m) => { const p = planMatch(game, lib, id, tier, { speed: m }); return { m, total: p.total, owned: p.owned, pieces: pieces(p), full: atWall(game, arch, p) }; });
    return { arch, pts, wall: wallSpeed(game, lib, id, tier) };
  });
}

// slowest multiplier at which the archetype still reaches the wall (bisection)
export function wallSpeed(game, lib, archId, tier, lo = 0.2, hi = 3) {
  const arch = archById(game, archId);
  const full = (m) => atWall(game, arch, planMatch(game, lib, archId, tier, { speed: m }));
  if (!full(lo)) return null;
  if (full(hi)) return hi;
  for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (full(mid)) lo = mid; else hi = mid; }
  return lo;
}

// average teleop seconds per piece in a plan
export function teleCycle(plan) {
  const s = plan.steps.filter((x) => x.phase === 'teleop' && x.events.length);
  const n = s.reduce((a, b) => a + b.events.length, 0);
  return n ? s.reduce((a, b) => a + b.dt, 0) / n : NaN;
}

// ---------- break-even prototype targets ----------
// Each row: the time (or success rate) a mechanism must reach before it beats the alternative,
// priced in points per second of the robot's best repeatable trip.
export function breakEven(game, lib, tier, archId) {
  const A = actionById(game), arch = archById(game, archId), can = new Set(arch.can.filter((id) => hasData(lib, A[id], tier, archId)));
  const rows = [];
  const trips = listCycles(game, lib, tier, archId).filter((c) => c.kind === 'cycle');
  const best = trips.find((c) => c.repeat === 'infinite') || trips[0]; // a stack that runs out can't price the whole match

  // climbs: each climb against the next one down (or parking), priced at the best trip's points per second
  const ladder = ['climb_high', 'climb_mid', 'climb_low', 'park'].filter((id) => can.has(id));
  for (let i = 0; i < ladder.length - 1 && best; i++) {
    const up = ladder[i], down = ladder[i + 1];
    const cu = actionCost(lib, A[up], 'launch_mid', 'tower', tier, archId), cd = actionCost(lib, A[down], 'launch_mid', 'tower', tier, archId);
    const ev = (a, c) => c.p * a.points.ok + (1 - c.p) * a.points.fail;
    const gain = ev(A[up], cu) - ev(A[down], cd);
    const maxAlign = cd.time - cu.travel + gain / best.pps; // whole climb must cost at most this
    const minP = (best.pps * (cu.time - cd.time) + ev(A[down], cd) - A[up].points.fail) / (A[up].points.ok - A[up].points.fail);
    if (gain <= 0) { // at the measured success rate the higher climb loses points: the target is reliability
      const need = Math.min(1, Math.max(0, minP));
      rows.push({
        id: up, mech: `${A[up].label} instead of ${A[down].label.toLowerCase()}`,
        target: need < 1 ? `succeed ≥ ${Math.round(need * 100)}%` : 'cannot pay at the measured time', limit: need * 100, measured: cu.p * 100, unit: '%', met: false, n: cu.alignN,
        alt: `or climb faster than ${fmt(cu.align)} s`,
        why: `at ${Math.round(cu.p * 100)}% success it averages ${fmt(-gain)} pts less than the ${A[down].label.toLowerCase()}, so it costs points until it succeeds ≥ ${Math.round(need * 100)}% of the time`,
      });
      continue;
    }
    rows.push({
      id: up, mech: `${A[up].label} instead of ${A[down].label.toLowerCase()}`,
      target: `climb in ≤ ${fmt(maxAlign)} s`, limit: maxAlign, measured: cu.align, unit: 's', met: metBy(cu.align, maxAlign), n: cu.alignN,
      alt: minP <= 0 ? 'any success rate pays at the measured time' : minP <= 1 ? `or keep ${fmt(cu.align)} s and succeed ≥ ${Math.round(minP * 100)}%` : 'no success rate is enough at the measured time',
      why: `worth ${fmt(gain)} pts more on average (${A[up].points.ok} × ${Math.round(cu.p * 100)}%); the best trip (${best.label}) earns ${fmt(best.pps)} pts/s, ${cu.time <= cd.time ? 'and it takes no longer, so it always pays' : `so the extra ${fmt(cu.time - cd.time)} s must stay under ${fmt(gain / best.pps)} s`}`,
    });
  }

  // panels vs bubbles: for a robot that can do both, how fast must a panel delivery be to beat a bubble trip?
  const panelTrip = trips.find((c) => c.pickup.piece === 'panel'), bubbleTrip = trips.find((c) => c.pickup.piece === 'bubble');
  if (panelTrip && bubbleTrip) {
    const d = actionCost(lib, A.deliver_slot, 'panel_slide', 'U3', tier, archId);
    const slack = panelTrip.points / bubbleTrip.pps - (panelTrip.time - d.align * panelTrip.cones);
    const maxAlign = slack / panelTrip.cones;
    rows.push({
      id: 'panel', mech: 'Panel gripper: deliver a story panel',
      target: `deliver in ≤ ${fmt(maxAlign)} s`, limit: maxAlign, measured: d.align, unit: 's', met: metBy(d.align, maxAlign), n: d.alignN,
      alt: `the bubble trip (${bubbleTrip.label}) earns ${fmt(bubbleTrip.pps)} pts/s`,
      why: `a panel trip (${panelTrip.label}) is worth ${fmt(panelTrip.points)} pts on an empty district; it beats bubbles only while each delivery takes ≤ ${fmt(maxAlign)} s`,
    });
  }

  // the pace that reaches the wall
  const w = wallSpeed(game, lib, archId, tier);
  const plan1 = planMatch(game, lib, archId, tier);
  const c1 = teleCycle(plan1);
  if (w != null && Number.isFinite(c1)) {
    const cw = teleCycle(planMatch(game, lib, archId, tier, { speed: w }));
    rows.push({
      id: 'wall', mech: 'Whole cycle (drive, pick, score)',
      target: `average ≤ ${fmt(cw)} s per piece`, limit: cw, measured: c1, unit: 's', met: w >= 1, n: null,
      alt: `${(Math.floor(w * 100) / 100).toFixed(2)}× the measured times`,
      why: `at that pace one robot owns every district it can work on an empty field (the wall); past it, extra pieces are 3-point bubbles into owned districts`,
    });
  }
  return rows;
}
const metBy = (m, lim) => Math.round(m * 10) <= Math.round(lim * 10); // compare at the shown precision
const fmt = (x) => (Number.isFinite(x) ? x.toFixed(1) : '–');

// ---------- score distribution ----------
export function histogram(scores, width = 5) {
  if (!scores.length) return [];
  const lo = Math.floor(Math.min(...scores) / width) * width, hi = Math.max(...scores);
  const bins = [];
  for (let x = lo; x <= hi; x += width) bins.push({ x0: x, x1: x + width, n: 0 });
  for (const s of scores) bins[Math.min(bins.length - 1, Math.floor((s - lo) / width))].n++;
  return bins;
}

// ---------- ranking points ----------
// Tower RP: 60 tower points as a squad (park 5, low 20, medium 35, high 50). Each robot goes for the
// highest climb it can do; its success is its tier's measured rate, and a failed climb still parks
// (5 pts) when parkShare says so (1 = always ends in the tower zone). Robots are independent here.
// The districts RP (8 partial or 5 full) and the leave-the-tower RP depend on the whole squad and
// the opponents: see Holes (3v3 sim).
export function rpOdds(game, lib, robots, { n = 10000, seed = 7, parkShare = 1 } = {}) {
  const A = actionById(game);
  const bots = robots.map((r) => {
    const arch = archById(game, r.arch);
    const id = ['climb_high', 'climb_mid', 'climb_low', 'park'].find((x) => arch.can.includes(x) && hasData(lib, A[x], r.tier, r.arch));
    const al = id ? alignFor(lib, A[id].timeClass, r.tier, r.arch) : null;
    return { ...r, name: arch.name, climb: id, label: id ? A[id].label : 'none', p: id === 'park' ? 1 : al?.success ?? 0, n: al?.attempts ?? 0, ok: id ? A[id].points.ok : 0, fail: id ? A[id].points.fail : 0 };
  });
  const R = rng(seed);
  const totals = []; let hit = 0;
  for (let i = 0; i < n; i++) {
    let pts = 0;
    for (const b of bots) pts += R.next() < b.p ? b.ok : R.next() < parkShare ? b.fail : 0;
    totals.push(pts); if (pts >= game.rp.tower.points) hit++;
  }
  const counts = {};
  for (const t of totals) counts[t] = (counts[t] || 0) + 1;
  return { bots, n, parkShare, tower: hit / n, mean: totals.reduce((a, b) => a + b, 0) / n, counts, maxPts: bots.reduce((s, b) => s + b.ok, 0) };
}

// ---------- runs used ----------
export function runsUsed(data) {
  const rows = {};
  for (const r of data.runs.values()) {
    const k = `${r.source}|${r.tier}`;
    rows[k] ||= { source: r.source, tier: r.tier, runs: 0, practice: 0, actions: 0 };
    if (r.practice) rows[k].practice++; else rows[k].runs++;
  }
  for (const a of data.actions) {
    const r = data.runs.get(a.run_id); if (!r || r.practice) continue;
    rows[`${r.source}|${r.tier}`].actions++;
  }
  return Object.values(rows).sort((a, b) => a.source.localeCompare(b.source) || a.tier.localeCompare(b.tier));
}

export { quantile };

// ---------- plain SVG strings (no DOM, so node can build them too) ----------
// Archetype colors follow the archetype (game order), never its rank.
export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#8f5bd6', '#5f6670'];
export const archColor = (game, id) => SERIES[Math.max(0, game.archetypes.findIndex((a) => a.id === id)) % SERIES.length] || SERIES.at(-1);
// tiers are ordinal: one cerulean ramp, strongest = best tier. CSS vars so dark mode can flip it.
const TIER_RAMP = ['var(--tier-0)', 'var(--tier-1)', 'var(--tier-2)', 'var(--tier-3)'];
export const tierColor = (game, id) => {
  const i = game.tiers.findIndex((t) => t.id === id), n = game.tiers.length;
  return TIER_RAMP[n <= 1 ? 0 : Math.round((i / (n - 1)) * (TIER_RAMP.length - 1))];
};
const xmlEsc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// frame: axes, ticks and gridlines. Returns { sx, sy, svg parts }
function frame({ w, h, x0, x1, y1, xTicks, xFmt = (x) => x, yLabel, xLabel, m = { l: 48, r: 16, t: 14, b: 40 } }) {
  const raw = (y1 > 0 ? y1 : 10) / 5, p10 = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((x) => raw / p10 <= x + 1e-9) * p10, nT = Math.ceil(y1 / step - 1e-9) || 1;
  const ymax = step * nT, sx = (x) => m.l + ((x - x0) / (x1 - x0 || 1)) * (w - m.l - m.r), sy = (y) => h - m.b - (y / ymax) * (h - m.t - m.b);
  let g = '';
  for (let i = 0; i <= nT; i++) {
    const y = step * i, Y = sy(y).toFixed(1);
    g += `<line x1="${m.l}" x2="${w - m.r}" y1="${Y}" y2="${Y}" stroke="#e4e7eb"/><text x="${m.l - 6}" y="${Y}" dy="4" text-anchor="end">${+y.toFixed(1)}</text>`;
  }
  for (const x of xTicks) g += `<line x1="${sx(x).toFixed(1)}" x2="${sx(x).toFixed(1)}" y1="${h - m.b}" y2="${h - m.b + 4}" stroke="#8f96a0"/><text x="${sx(x).toFixed(1)}" y="${h - m.b + 16}" text-anchor="middle">${xmlEsc(xFmt(x))}</text>`;
  g += `<line x1="${m.l}" x2="${w - m.r}" y1="${h - m.b}" y2="${h - m.b}" stroke="#8f96a0"/>`;
  if (xLabel) g += `<text x="${(m.l + w - m.r) / 2}" y="${h - 6}" text-anchor="middle" fill="#5f6670">${xmlEsc(xLabel)}</text>`;
  if (yLabel) g += `<text x="12" y="${(m.t + h - m.b) / 2}" transform="rotate(-90 12 ${(m.t + h - m.b) / 2})" text-anchor="middle" fill="#5f6670">${xmlEsc(yLabel)}</text>`;
  return { sx, sy, g, m, ymax };
}
const open = (w, h, label) => `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${xmlEsc(label)}" style="width:100%;max-width:${w}px;font:11.5px system-ui,sans-serif;fill:#5f6670">`;

// series: [{ name, color, pts: [{ x, y, tip, ring }] }]; vlines: [{ x, label }]
export function lineChart({ series, w = 720, h = 320, xTicks, xFmt, xLabel, yLabel, label = 'line chart', x0, x1 }) {
  const all = series.flatMap((s) => s.pts);
  x0 ??= Math.min(...all.map((p) => p.x)); x1 ??= Math.max(...all.map((p) => p.x));
  const f = frame({ w, h, x0, x1, y1: Math.max(...all.map((p) => p.y)) * 1.05, xTicks, xFmt, xLabel, yLabel, m: { l: 48, r: 190, t: 14, b: 40 } });
  let out = open(w, h, label) + f.g;
  const ends = [];
  for (const s of series) {
    const d = s.pts.map((p, i) => `${i ? 'L' : 'M'}${f.sx(p.x).toFixed(1)},${f.sy(p.y).toFixed(1)}`).join('');
    out += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round"${s.dash ? ' stroke-dasharray="5 4"' : ''}/>`;
    for (const p of s.pts) {
      out += `<circle cx="${f.sx(p.x).toFixed(1)}" cy="${f.sy(p.y).toFixed(1)}" r="${p.ring ? 5.5 : 3}" fill="${p.ring ? '#fff' : s.color}" stroke="${s.color}" stroke-width="2"><title>${xmlEsc(p.tip || `${s.name}: ${p.y}`)}</title></circle>`;
      out += `<circle cx="${f.sx(p.x).toFixed(1)}" cy="${f.sy(p.y).toFixed(1)}" r="9" fill="transparent"><title>${xmlEsc(p.tip || `${s.name}: ${p.y}`)}</title></circle>`;
    }
    const last = s.pts[0];
    ends.push({ y: f.sy(last.y), name: s.name, color: s.color });
  }
  // direct labels at the left end of each line, nudged apart, printed in the right margin as a legend
  ends.sort((a, b) => a.y - b.y);
  const lx = w - f.m.r + 10;
  ends.forEach((e, i) => { const y = f.m.t + 8 + i * 18; out += `<rect x="${lx}" y="${y - 7}" width="12" height="3" rx="1.5" fill="${e.color}"/><text x="${lx + 17}" y="${y}" dy="-1" fill="#15171a">${xmlEsc(e.name)}</text>`; });
  return out + '</svg>';
}

// points: [{ x, y, color, label, tip, shape }]
export function scatter({ points, w = 720, h = 340, xTicks, xLabel, yLabel, label = 'scatter', x0, x1, legend = [] }) {
  const f = frame({ w, h, x0, x1, y1: Math.max(...points.map((p) => p.y)) * 1.08, xTicks, xLabel, yLabel, m: { l: 48, r: 140, t: 14, b: 40 } });
  let out = open(w, h, label) + f.g;
  for (const p of points) {
    const X = f.sx(p.x).toFixed(1), Y = f.sy(p.y).toFixed(1);
    out += `<circle cx="${X}" cy="${Y}" r="5" fill="${p.color}" stroke="#fff" stroke-width="2"><title>${xmlEsc(p.tip)}</title></circle><circle cx="${X}" cy="${Y}" r="10" fill="transparent"><title>${xmlEsc(p.tip)}</title></circle>`;
  }
  // labels: nudge apart when two land on the same spot (same x column)
  const placed = [];
  for (const p of points.filter((q) => q.label).sort((a, b) => b.y - a.y)) {
    const X = f.sx(p.x); let Y = f.sy(p.y) + 4;
    for (const o of placed) if (Math.abs(o.x - X) < 40 && Math.abs(o.y - Y) < 13) Y = o.y + 13;
    placed.push({ x: X, y: Y });
    out += `<text x="${(X + 8).toFixed(1)}" y="${Y.toFixed(1)}" fill="#15171a">${xmlEsc(p.label)}</text>`;
  }
  const lx = w - f.m.r + 14;
  legend.forEach((e, i) => { const y = f.m.t + 10 + i * 18; out += `<circle cx="${lx + 5}" cy="${y - 4}" r="5" fill="${e.color}"/><text x="${lx + 16}" y="${y}" fill="#15171a">${xmlEsc(e.name)}</text>`; });
  return out + '</svg>';
}

// bins from histogram(); marks: [{ x, label }]
export function bars({ bins, w = 340, h = 170, color = 'var(--accent)', xLabel = 'match points', label = 'histogram', marks = [], x0, x1, yMax }) {
  x0 ??= bins[0].x0; x1 ??= bins.at(-1).x1;
  const ticks = []; const step = (x1 - x0) > 80 ? 20 : 10;
  for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) ticks.push(x);
  const f = frame({ w, h, x0, x1, y1: yMax ?? Math.max(...bins.map((b) => b.n)), xTicks: ticks, xLabel, yLabel: 'matches', m: { l: 40, r: 10, t: 10, b: 36 } });
  let out = open(w, h, label) + f.g;
  for (const b of bins) {
    if (!b.n) continue;
    const X = f.sx(b.x0) + 1, W = Math.max(1, f.sx(b.x1) - f.sx(b.x0) - 2), Y = f.sy(b.n), H = f.sy(0) - Y;
    out += `<path d="M${X.toFixed(1)},${(Y + H).toFixed(1)}V${(Y + Math.min(4, H)).toFixed(1)}q0,-4 4,-4h${Math.max(0, W - 8).toFixed(1)}q4,0 4,4V${(Y + H).toFixed(1)}z" fill="${color}"><title>${b.x0}–${b.x1 - 1} pts: ${b.n} matches</title></path>`;
  }
  for (const k of marks) out += `<line x1="${f.sx(k.x).toFixed(1)}" x2="${f.sx(k.x).toFixed(1)}" y1="${f.m.t}" y2="${h - f.m.b}" stroke="#15171a" stroke-dasharray="3 3"/><text x="${(f.sx(k.x) + 4).toFixed(1)}" y="${f.m.t + 9}" fill="#15171a">${xmlEsc(k.label)}</text>`;
  return out + '</svg>';
}
