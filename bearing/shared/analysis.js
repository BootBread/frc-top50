// Bearing: phase 2, 3 and 5 analysis on top of the planner.
//
// Archetypes (mechanisms -> actions, risk grid), the competency sweep,
// break-even prototype targets, Monte Carlo score spread and ranking-point
// odds. Every function takes the game + timing library and returns plain
// numbers, so the pages and node tests read the same results.

import { alignFor, travelFor, successFor, quantile } from './stats.js';
import { planMatch, monteCarlo, actionCost, actionById, archById, listCycles, missPts, TRIES } from './model.js';
import { rng } from './rng.js';

// ---------- mechanisms -> actions ----------
// These are the short rules for the six robots and the risk grid. The robot builder (shared/build.js) works from sizes and reach
// instead, and must give the six exactly these action lists (tests/build.test.mjs checks it).
// The rules the pages print. An action is possible when the robot has every
// mechanism the action needs:
//   every action           a drivetrain (Swerve or Tank drive)
//   mobility, park         the drivetrain only
//   balance (auto/end)     the drivetrain, plus the robot is built to balance
//   staged pickup          Floor intake
//   tipped-cone pickup     Floor intake
//   shelf pickup           Claw
//   chute pickup           Claw, or Floor intake (catches a cone that lands upright)
//   high node              Elevator + Claw (+ Wrist, when the robot has one)
//   mid node               Elevator or Arm, + Claw
//   hybrid node            Claw, or Floor intake when there is no claw
export const DRIVES = ['Swerve', 'Tank drive'];
export const PARTS = ['Elevator', 'Arm', 'Wrist', 'Claw', 'Floor intake'];
export const MECH_DOF = { Swerve: 1, 'Tank drive': 0, Elevator: 1, Arm: 1, Wrist: 1, Claw: 1, 'Floor intake': 1 };

export function canDo(actionId, mechs, flags = {}) {
  const m = new Set(mechs);
  if (!DRIVES.some((d) => m.has(d))) return false;
  switch (actionId) {
    case 'mobility': case 'park': return true;
    case 'balance_auto': return !!flags.autoBalance;
    case 'balance_end': return !!flags.endBalance;
    case 'pickup_staged': case 'pickup_floor': return m.has('Floor intake');
    case 'pickup_dbl': return m.has('Claw');
    case 'pickup_sgl': return m.has('Claw') || m.has('Floor intake');
    case 'score_high': return m.has('Elevator') && m.has('Claw');
    case 'score_mid': return (m.has('Elevator') || m.has('Arm')) && m.has('Claw');
    case 'score_low': return m.has('Claw') || m.has('Floor intake');
    default: return false;
  }
}

export function deriveCan(game, mechs, flags = {}) {
  return game.actions.map((a) => a.id).filter((id) => canDo(id, mechs, flags));
}
export const dofOf = (mechs) => mechs.reduce((s, m) => s + (MECH_DOF[m] ?? 1), 0);
export const flagsOf = (arch) => ({ autoBalance: arch.can.includes('balance_auto'), endBalance: arch.can.includes('balance_end'), hold: arch.hold ?? 1 });

// in-memory archetype from ticked mechanisms (never saved)
export function buildArchetype(game, mechs, flags, id = 'custom', name = 'Your build') {
  return { id, name, notes: 'Built on the page, not saved.', mechanisms: [...mechs], dof: dofOf(mechs), hold: Math.max(1, Math.min(game.carry?.max ?? 3, flags.hold ?? 1)), can: deriveCan(game, mechs, flags) };
}
// planMatch looks archetypes up in game.archetypes, so add ours to a copy
export function withArchetype(game, arch) {
  return { ...game, archetypes: [...game.archetypes.filter((a) => a.id !== arch.id), arch] };
}

// ---------- archetype x tier comparison ----------
export const q = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];

export function compareAll(game, lib, n = 300, seed = 1000) {
  const rows = [];
  for (const a of game.archetypes) for (const t of game.tiers) {
    const p = planMatch(game, lib, a.id, t.id);
    const s = monteCarlo(game, lib, a.id, t.id, (i) => rng(seed + i), n);
    rows.push({ arch: a, tier: t.id, plan: p, total: p.total, cones: p.filled.high + p.filled.mid + p.filled.low,
      mc: s, median: q(s, 0.5), p10: q(s, 0.1), p90: q(s, 0.9) });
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
export const MECH_CLASS = { Elevator: 'place_high', Wrist: 'place_high', Arm: 'place_mid', Claw: 'intake_shelf', 'Floor intake': 'intake_floor' };
export const level = (x, lo, hi) => (x < lo ? 0 : x < hi ? 1 : 2);
export const LEVELS = ['Low', 'Medium', 'High'];

export function riskGrid(game, lib, arch, tier) {
  const g = withArchetype(game, arch);
  // judged on sampled matches (same seeds both ways), like the strategy search, so losing a part never looks like a gain
  const avg = (gg, id) => { const s = monteCarlo(gg, lib, id, tier, (i) => rng(500 + i), 80); return s.reduce((x, y) => x + y, 0) / s.length; };
  const base = avg(g, arch.id);
  const flags = flagsOf(arch);
  return arch.mechanisms.map((m) => {
    let fail, failWhy, n = null;
    if (DRIVES.includes(m)) {
      fail = m === 'Swerve' ? 1 : 0; failWhy = `no failure rows for drivetrains; ${m === 'Swerve' ? 'swerve rated medium' : 'tank rated low'} (assumed)`;
    } else {
      const tc = MECH_CLASS[m], al = alignFor(lib, tc, tier, arch.id);
      const s = al?.success ?? 1; n = al?.attempts ?? 0;
      fail = 2 - level(s, 0.75, 0.9); failWhy = `${game.timeClasses[tc].label.toLowerCase()} succeeds ${Math.round(s * 100)}% at ${tier}`;
    }
    // without m, only actions that are still possible (and that the archetype had)
    const rest = arch.mechanisms.filter((x) => x !== m);
    // a robot without the wrist keeps scoring high in the rules above, but if it was built with one, losing it costs the high node
    let keep = arch.can.filter((id) => canDo(id, rest, flags));
    if (m === 'Wrist') keep = keep.filter((id) => id !== 'score_high');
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

// rows the archetype can reach and how many nodes each holds
function reachRows(game, arch) {
  const A = actionById(game);
  return ['score_high', 'score_mid', 'score_low'].filter((id) => arch.can.includes(id)).map((id) => ({ node: A[id].node, cap: A[id].capacity }));
}
// "full" = every high and mid node it can reach is filled (hybrid-only robots: the hybrid row)
export function atWall(game, arch, filled) {
  const rows = reachRows(game, arch);
  const top = rows.filter((r) => r.node !== 'low');
  const use = top.length ? top : rows;
  return use.length > 0 && use.every((r) => filled[r.node] >= r.cap);
}

export function sweep(game, lib, archIds, tier, mults = SWEEP) {
  return archIds.map((id) => {
    const arch = archById(game, id);
    const pts = mults.map((m) => { const p = planMatch(game, lib, id, tier, { speed: m }); return { m, total: p.total, filled: p.filled, full: atWall(game, arch, p.filled) }; });
    return { arch, pts, wall: wallSpeed(game, lib, id, tier) };
  });
}

// slowest multiplier at which the archetype still fills its top rows (bisection)
export function wallSpeed(game, lib, archId, tier, lo = 0.2, hi = 3) {
  const arch = archById(game, archId);
  const full = (m) => atWall(game, arch, planMatch(game, lib, archId, tier, { speed: m }).filled);
  if (!full(lo)) return null;
  if (full(hi)) return hi;
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (full(mid)) lo = mid; else hi = mid; }
  return lo;
}

// average teleop seconds per scoring step in a plan
export function teleCycle(plan) {
  const s = plan.steps.filter((x) => x.phase === 'teleop' && x.pts > 0);
  return s.length ? s.reduce((a, b) => a + b.dt, 0) / s.length : NaN;
}

// Where an average-pace plan's seconds go. Every step is rebuilt from the same costs the planner used;
// what is left over (pauses between cycles, the auto wait at midfield, time after the last action) is waiting.
export function timeSplit(game, lib, plan) {
  const A = actionById(game), out = { drive: 0, pick: 0, place: 0, charge: 0, wait: 0 };
  let pos = 'start';
  for (const st of plan.steps) {
    let used = 0;
    for (const id of st.seq) {
      const a = A[id], c = actionCost(lib, a, pos, plan.tier, plan.arch.id), work = c.time - c.travel;
      out.drive += c.travel;
      out[a.type === 'pickup' ? 'pick' : a.type === 'score' ? 'place' : id === 'mobility' ? 'drive' : 'charge'] += work;
      used += c.time; pos = a.zone;
    }
    out.wait += st.dt - used;
  }
  out.wait += game.match.length - plan.steps.reduce((k, s) => k + s.dt, 0);
  return out;
}

// how often a score from list a beats one from list b, over every pairing
export function winShare(a, b) {
  let w = 0, t = 0;
  for (const x of a) for (const y of b) { if (x > y) w++; else if (x === y) t++; }
  const n = a.length * b.length, avg = (v) => v.reduce((k, x) => k + x, 0) / v.length;
  return { a: w / n, tie: t / n, b: 1 - (w + t) / n, avgA: avg(a), avgB: avg(b) };
}

// ---------- break-even prototype targets ----------
// Cycle-level points per second, the same convention as the Cycles page:
// teleop points, each cone carries its share of a link (5/3 × link credit).
const linkShare = (game, a) => (a.link && game.links ? (game.links.points / game.links.size) * (game.links.credit ?? 1) : 0);

export function breakEven(game, lib, tier, archId) {
  const A = actionById(game), arch = archById(game, archId), can = new Set(arch.can);
  const rows = [];
  const pickId = can.has('pickup_dbl') ? 'pickup_dbl' : can.has('pickup_staged') ? 'pickup_staged' : [...can].find((x) => A[x].type === 'pickup');
  const pick = A[pickId];
  const toPick = pickId ? actionCost(lib, pick, 'grid', tier, archId) : null;
  const back = pickId ? travelFor(lib, pick.zone, 'grid', tier).median : 0;
  const base = toPick ? toPick.time + back : 0; // pickup + drive back, before the place
  const place = (id) => { const al = alignFor(lib, A[id].timeClass, tier, archId); return al ? { a: al.mean, p: al.success ?? 1, n: al.attempts } : null; };
  const ptsOf = (id) => A[id].points.teleop + linkShare(game, A[id]);

  if (pickId && can.has('score_high') && place('score_high')) {
    const h = place('score_high');
    for (const vs of ['score_mid', 'score_low']) {
      if (!can.has(vs) || !place(vs)) continue;
      // same 3-try rule as the planner: a cone lands with pDone = 1-(1-p)^3 and the place takes a·pDone/p
      const done = (p) => 1 - (1 - p) ** TRIES;
      const o = place(vs), other = base + o.a * done(o.p) / o.p, rateO = ptsOf(vs) * done(o.p) / other;
      const H = ptsOf('score_high');
      const maxAlign = (H * done(h.p) / rateO - base) * h.p / done(h.p);
      const rateH = (p) => H * done(p) / (base + h.a * done(p) / p);
      let minP = 2; for (let p = 0.05; p <= 1.0001; p += 0.01) if (rateH(p) >= rateO) { minP = p; break; }
      rows.push({
        id: `high_vs_${A[vs].node}`, mech: `Elevator: high instead of ${A[vs].node === 'low' ? 'hybrid' : A[vs].node}`,
        target: `place high in ≤ ${fmt(maxAlign)} s`, limit: maxAlign, measured: h.a, unit: 's', met: metBy(h.a, maxAlign), n: h.n,
        alt: minP <= 1 ? `or keep ${fmt(h.a)} s and succeed ≥ ${Math.round(minP * 100)}%` : 'no success rate is enough at the measured time',
        why: `${A[pickId].label.replace(/^Pick up a cone from the /, '').replace(/^Pick up (a |the )?/, '')} → high (${fmt(ptsOf('score_high'))} pts) beats → ${A[vs].node === 'low' ? 'hybrid' : A[vs].node} (${fmt(ptsOf(vs))} pts${A[vs].link ? ' with link share' : ''}, ${fmt(other)} s cycle) only while the place takes ≤ ${fmt(maxAlign)} s a try at its ${Math.round(h.p * 100)}% success (up to 3 tries)`,
      });
    }
  }

  // engage vs one more cone: balancing costs seconds a cycle could have used
  const cycles = listCycles(game, lib, tier, archId).filter((c) => c.kind === 'cycle');
  const best = cycles[0];
  if (best && can.has('balance_end')) {
    const b = actionCost(lib, A.balance_end, 'grid', tier, archId);
    const pk = can.has('park') ? actionCost(lib, A.park, 'grid', tier, archId) : { time: 0 };
    const parkPts = can.has('park') ? A.park.points.ok : 0;
    const { ok } = A.balance_end.points, fail = missPts(A.balance_end);
    const gain = fail + (ok - fail) * b.p - parkPts;
    const extra = b.time - pk.time;
    const maxTime = gain / best.pps + pk.time; // whole balance (drive + engage) seconds
    const maxAlign = maxTime - b.travel;
    const minP = (best.pps * extra - (fail - parkPts)) / (ok - fail);
    rows.push({
      id: 'engage', mech: 'Dock and engage (endgame)',
      target: `engage in ≤ ${fmt(maxAlign)} s`, limit: maxAlign, measured: b.align, unit: 's', met: metBy(b.align, maxAlign), n: b.alignN,
      alt: minP <= 0 ? 'any success rate pays at the measured time' : minP <= 1 ? `or keep ${fmt(b.align)} s and engage ≥ ${Math.round(minP * 100)}%` : 'no success rate is enough at the measured time',
      why: `engaging is worth ${fmt(gain)} pts over parking (${ok} × ${Math.round(b.p * 100)}% + ${fail} × ${Math.round((1 - b.p) * 100)}% − ${parkPts}); the best cone cycle (${best.label}) earns ${fmt(best.pps)} pts/s, so the ${fmt(extra)} s it costs must stay under ${fmt(gain / best.pps)} s`,
    });
  }

  // staged cones (floor intake, close) vs the shelf (far, but quick to grab)
  if (can.has('pickup_staged') && can.has('pickup_dbl')) {
    const sc = can.has('score_high') ? 'score_high' : can.has('score_mid') ? 'score_mid' : 'score_low';
    const sh = place(sc) || { a: 0, p: 1 };
    const scoreT = sh.a / sh.p;
    const shelfT = actionCost(lib, A.pickup_dbl, 'grid', tier, archId).time + travelFor(lib, 'dbl_sub', 'grid', tier).median + scoreT;
    const rt = 2 * travelFor(lib, 'grid', 'staged', tier).median;
    const fl = alignFor(lib, 'intake_floor', tier, archId) || { mean: NaN, success: 1, attempts: 0 };
    const maxAlign = (fl.success ?? 1) * (shelfT - rt - scoreT);
    rows.push({
      id: 'staged', mech: 'Floor intake (staged cones)',
      target: `grab a staged cone in ≤ ${fmt(maxAlign)} s`, limit: maxAlign, measured: fl.mean, unit: 's', met: metBy(fl.mean, maxAlign), n: fl.attempts,
      alt: '4 staged cones only, then back to the shelf',
      why: `the staged cones are a ${fmt(rt)} s round trip against a ${fmt(shelfT)} s shelf cycle, so the floor grab (at ${Math.round((fl.success ?? 1) * 100)}% success) has ${fmt(maxAlign)} s to spare`,
    });
  }

  // the pace that reaches the capacity wall
  const w = wallSpeed(game, lib, archId, tier);
  const plan1 = planMatch(game, lib, archId, tier);
  const c1 = teleCycle(plan1);
  if (w != null && Number.isFinite(c1)) {
    const planW = planMatch(game, lib, archId, tier, { speed: w });
    const cw = teleCycle(planW);
    rows.push({
      id: 'wall', mech: 'Whole cycle (drive, pick, place)',
      target: `average ≤ ${fmt(cw)} s per cone`, limit: cw, measured: c1, unit: 's', met: w >= 1, n: null,
      alt: `${(Math.floor(w * 100) / 100).toFixed(2)}× the measured times`,
      why: `at that pace the plan fills every ${reachRows(game, arch).some((r) => r.node !== 'low') ? 'high and mid' : 'hybrid'} node it can reach (the capacity wall); faster cycles only add hybrid cones`,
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
// Activation: 26 charge station points per alliance. Auto: only one robot's
// dock/engage counts (12 engaged, 8 docked), so the robot with the best engage
// rate goes. Endgame: every robot that can balance tries (10 engaged, 6
// docked). Each robot's engage is drawn on its own from its tier's success
// rate (a simplification: on the real field one level station engages all).
// A failed engage scores the game file's docked points only for the share
// `dockedShare` of failures (from the game file: about a quarter, our estimate from the
// research notes; the same share the match planner uses);
// the rest roll off or never get on, 0 charge station points.
// Sustainability needs 6 links, or 5 when both alliances earn the co-op bonus
// (game.ranking). Every row links, so an alliance can make 9 (3 per row).
export const ACTIVATION = 26;
export function maxLinks(game) {
  if (!game.links) return 0;
  const rows = game.links.rows || [game.links.node];
  return game.actions.filter((a) => a.type === 'score' && rows.includes(a.node) && a.capacity).reduce((k, a) => k + Math.floor(a.capacity / game.links.size), 0);
}

export function rpOdds(game, lib, robots, { n = 10000, seed = 7, dockedShare = null } = {}) {
  const A = actionById(game);
  dockedShare ??= A.balance_end.dockedShare ?? 1;
  const bots = robots.map((r) => {
    const arch = archById(game, r.arch);
    const al = alignFor(lib, 'balance', r.tier, r.arch);
    return { ...r, name: arch.name, p: r.p ?? successFor(lib, A.balance_end, r.tier, r.arch), pAuto: r.p ?? successFor(lib, A.balance_auto, r.tier, r.arch), n: al?.attempts ?? 0, auto: !r.noAuto && arch.can.includes('balance_auto'), end: arch.can.includes('balance_end') };
  });
  const autoBot = bots.filter((b) => b.auto).sort((x, y) => y.pAuto - x.pAuto)[0] || null;
  const R = rng(seed);
  const totals = [];
  let hit = 0;
  for (let i = 0; i < n; i++) {
    let pts = 0;
    const one = (p, pts) => (R.next() < p ? pts.ok : R.next() < dockedShare ? pts.fail : 0);
    if (autoBot) pts += one(autoBot.pAuto, A.balance_auto.points);
    for (const b of bots) if (b.end) pts += one(b.p, A.balance_end.points);
    totals.push(pts);
    if (pts >= ACTIVATION) hit++;
  }
  totals.sort((x, y) => x - y);
  const counts = {};
  for (const t of totals) counts[t] = (counts[t] || 0) + 1;
  const links = maxLinks(game);
  return {
    bots, autoBot, n, dockedShare, activation: hit / n, mean: totals.reduce((a, b) => a + b, 0) / n,
    counts, maxPts: (autoBot ? A.balance_auto.points.ok : 0) + bots.filter((b) => b.end).length * A.balance_end.points.ok,
    sustainability: null, maxLinks: links, linksNeeded: game.ranking.links, linksCoop: game.ranking.linksCoop,
  };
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
export const SERIES = ['var(--robot-0)', 'var(--robot-1)', 'var(--robot-2)', 'var(--robot-3)', 'var(--robot-4)', 'var(--robot-5)', '#8f5bd6', '#5f6670']; // light and dark steps live in lib/style.css
export const archColor = (game, id) => SERIES[Math.max(0, game.archetypes.findIndex((a) => a.id === id)) % SERIES.length] || SERIES.at(-1);
// tiers are ordinal: one cerulean ramp, strongest = best tier. CSS vars so dark mode can flip it.
const TIER_RAMP = ['var(--tier-0)', 'var(--tier-1)', 'var(--tier-2)', 'var(--tier-3)', 'var(--tier-4)'];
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
