// BEARing: 3v3 alliance sim and the game hole report.
// Each robot is planned on its own (Monte Carlo, sampled times and misses), then
// the three plans are merged onto one shared grid in time order: a cone that
// finds its row full goes to another row the robot can reach, or is wasted
// (one cone per node; once all 27 are full, a second cone supercharges a node). One auto engage counts per
// alliance; four staged cones and 42 human player cones are shared.
import { planMatch, linkRow } from './model.js';
import { rng } from './rng.js';

// rough event mix: most robots are near the mean, a few are at the top
export const TIER_MIX = { '+2.7σ': 0.01, '+2σ': 0.06, '+1σ': 0.24, mean: 0.44, '-1σ': 0.25 };
export const DEFENSE_SLOW = 1.3; // drive time × this for an alliance being defended

const ROWS = ['high', 'mid', 'low'];

function pickRobot(game, R) {
  const arch = game.archetypes[Math.floor(R.next() * game.archetypes.length)].id;
  let x = R.next(), tier = game.tiers.at(-1).id;
  for (const t of game.tiers) { const w = TIER_MIX[t.id] ?? 0; if (x < w) { tier = t.id; break; } x -= w; }
  return { arch, tier };
}

// one alliance: robots [{arch, tier, defend}], slowed: being defended
export function playAlliance(game, lib, robots, R, slowed) {
  const auto = game.match.auto;
  const cap = Object.fromEntries(game.actions.filter((a) => a.type === 'score' && a.capacity).map((a) => [a.node, a.capacity]));
  const canRow = (arch) => new Set(game.archetypes.find((a) => a.id === arch).can.filter((x) => x.startsWith('score_')).map((x) => game.actions.find((a) => a.id === x).node));
  const P = (id) => game.actions.find((a) => a.id === id)?.points ?? 0, park = P('park').ok ?? P('park'); // point values come from the game file
  const events = [];
  const out = { docked: 0, autoPts: 0, autoEngage: 0, mobility: 0, endEngages: 0, endPts: 0, pickups: { pickup_dbl: 0, pickup_sgl: 0, pickup_floor: 0, pickup_staged: 0 }, defense: 0, wasted: 0, supercharged: 0, noSupply: 0 };
  const supply = game.supply ? { zones: new Set(game.supply.zones.flatMap((z) => game.actions.filter((a) => a.zone === z).map((a) => a.id))), cones: game.supply.cones } : null;
  let autoBal = 0;
  // split the shared staged cones: best robots first, two each
  const staged = game.actions.find((a) => a.id === 'pickup_staged')?.capacity ?? 0;
  const order = robots.map((r, i) => i).filter((i) => game.archetypes.find((a) => a.id === robots[i].arch).can.includes('pickup_staged'))
    .sort((x, y) => tierRank(game, robots[y].tier) - tierRank(game, robots[x].tier));
  const share = robots.map(() => 0);
  for (let k = 0; k < staged; k++) if (order.length) share[order[Math.floor(k / 2) % order.length]]++;
  robots.forEach((r, i) => {
    const p = planMatch(game, lib, r.arch, r.tier, { random: R, scale: slowed ? { drive: DEFENSE_SLOW } : undefined, capacity: { pickup_staged: share[i] } });
    if (p.mobility) out.mobility++;
    for (const s of p.steps) {
      const t = s.t0 + s.dt;
      if (r.defend && s.phase === 'teleop') continue; // spent teleop defending
      if (s.seq.includes('balance_auto')) { autoBal = Math.max(autoBal, s.pts - (s.seq.includes('mobility') ? P('mobility') : 0)); continue; }
      if (s.phase === 'endgame') { out.endPts += s.pts; if (s.seq[0] !== 'park' && s.pts !== park) out.docked += s.pts; if (s.seq[0] === 'balance_end' && s.pts >= P('balance_end').ok) out.endEngages++; continue; }
      // one event per cone placed (a two-cone robot can place 2 in one step)
      for (const c of s.cones || []) {
        if (c.pts <= 0) continue;
        if (c.pick && c.pick in out.pickups) out.pickups[c.pick]++;
        const pushed = game.actions.find((a) => a.id === c.pick)?.onlyTo;
        events.push({ t: c.t, node: c.node, rows: pushed ? new Set(pushed.map((id) => game.actions.find((a) => a.id === id).node)) : canRow(r.arch), staged: c.pick === 'pickup_staged', sub: !!supply?.zones.has(c.pick) });
      }
    }
    if (r.defend) out.defense = 1;
  });
  if (autoBal) { out.autoEngage = autoBal >= P('balance_auto').ok ? 1 : 0; }
  events.sort((a, b) => a.t - b.t);
  const filled = { high: 0, mid: 0, low: 0 };
  let stagedLeft = game.actions.find((a) => a.id === 'pickup_staged')?.capacity ?? 4;
  let subLeft = supply ? supply.cones : Infinity;
  let pts = autoBal + out.mobility * P('mobility');
  out.autoPts = autoBal + out.mobility * P('mobility');
  for (const e of events) {
    if (e.staged) { if (stagedLeft <= 0) { out.wasted++; continue; } stagedLeft--; }
    if (e.sub) { if (subLeft <= 0) { out.noSupply++; continue; } subLeft--; } // the substations ran dry
    // its planned row, else any other row it can reach (a robot just places elsewhere)
    const row = [e.node, ...ROWS].find((n) => cap[n] && e.rows.has(n) && filled[n] < cap[n]);
    if (!row) {
      const full = ROWS.every((n) => !cap[n] || filled[n] >= cap[n]); // a complete grid can be supercharged, teleop points only
      if (full && game.supercharge && out.supercharged < 27) { out.supercharged++; pts += game.supercharge.points; } else out.wasted++; // nowhere to go
      continue;
    }
    filled[row]++;
    const a = game.actions.find((x) => x.type === 'score' && x.node === row);
    const v = e.t < auto ? a.points.auto : a.points.teleop;
    pts += v; if (e.t < auto) out.autoPts += v;
  }
  const L = game.links;
  // links in every row (manual 6.4.1): an alliance fills each row in side-by-side threes
  const links = L ? ROWS.filter((n) => linkRow(game, n)).reduce((k, n) => k + Math.floor(filled[n] / L.size), 0) : 0;
  pts += links * (L?.points ?? 0) + out.endPts;
  return { ...out, score: pts, high: filled.high, mid: filled.mid, low: filled.low, links, cones: filled.high + filled.mid + filled.low,
    charge: autoBal + out.docked, best: Math.max(...robots.map((r) => tierRank(game, r.tier))), worst: Math.min(...robots.map((r) => tierRank(game, r.tier))) };
}
const tierRank = (game, t) => game.tiers.length - 1 - game.tiers.findIndex((x) => x.id === t);

// n random matches. opts.defense: chance an alliance sends its weakest robot to defend
export function simMatches(game, lib, n = 1000, { seed = 77, defense = 0.3 } = {}) {
  const R = rng(seed), list = [];
  for (let i = 0; i < n; i++) {
    const red = [0, 1, 2].map(() => pickRobot(game, R)), blue = [0, 1, 2].map(() => pickRobot(game, R));
    const weakest = (al) => al.reduce((w, r, j) => (tierRank(game, r.tier) < tierRank(game, al[w].tier) ? j : w), 0);
    const rd = R.next() < defense, bd = R.next() < defense;
    if (rd) red[weakest(red)].defend = true;
    if (bd) blue[weakest(blue)].defend = true;
    const r = playAlliance(game, lib, red, R, bd), b = playAlliance(game, lib, blue, R, rd);
    list.push({ red, blue, r, b });
  }
  return list;
}

// features an alliance can "control"; group: how the page sorts them
export const FEATURES = [
  { part: true, key: 'autoPts', label: 'Auto points', group: 'Phase' },
  { part: true, key: 'autoEngage', label: 'Auto engage', group: 'Charge station' },
  { part: true, key: 'endEngages', label: 'Endgame engages', group: 'Charge station' },
  { part: true, key: 'charge', label: 'Charge station points', group: 'Charge station' },
  { part: true, key: 'mobility', label: 'Mobility', group: 'Phase' },
  { part: true, key: 'high', label: 'High row cones', group: 'Grid' },
  { part: true, key: 'mid', label: 'Mid row cones', group: 'Grid' },
  { part: true, key: 'low', label: 'Hybrid row cones', group: 'Grid' },
  { part: true, key: 'links', label: 'Links', group: 'Grid' },
  { part: true, key: 'cones', label: 'Cones scored', group: 'Grid' },
  { key: 'pickup_dbl', label: 'Shelf pickups', group: 'Loading zone', pick: true },
  { key: 'pickup_sgl', label: 'Chute pickups', group: 'Loading zone', pick: true },
  { key: 'pickup_floor', label: 'Tipped cones picked up', group: 'Loading zone', pick: true },
  { key: 'pickup_staged', label: 'Staged cones', group: 'Middle of field', pick: true },
  { key: 'defense', label: 'Played defense', group: 'Strategy' },
  { key: 'best', label: 'Best robot\'s tier', group: 'Alliance' },
  { key: 'worst', label: 'Weakest robot\'s tier', group: 'Alliance' },
  { key: 'wasted', label: 'Cones with nowhere to go', group: 'Grid', lowerBetter: true },
  { key: 'noSupply', label: 'Cones the substations ran out of', group: 'Loading zone', lowerBetter: true },
];
const val = (al, f) => (f.pick ? al.pickups[f.key] : al[f.key]);

// for each feature: how often the alliance ahead on it wins
export function holeReport(matches) {
  const decided = matches.filter((m) => m.r.score !== m.b.score);
  const rows = FEATURES.map((f) => {
    let ahead = 0, aheadWins = 0, wSum = 0, lSum = 0;
    for (const m of decided) {
      const [w, l] = m.r.score > m.b.score ? [m.r, m.b] : [m.b, m.r];
      const vw = val(w, f), vl = val(l, f);
      wSum += vw; lSum += vl;
      if (vw === vl) continue;
      ahead++;
      if (f.lowerBetter ? vw < vl : vw > vl) aheadWins++;
    }
    return { f, winPct: ahead ? aheadWins / ahead : NaN, decides: ahead / decided.length, winAvg: wSum / decided.length, loseAvg: lSum / decided.length };
  });
  return { rows: rows.sort((a, b) => (b.winPct || 0) - (a.winPct || 0)), decided: decided.length, ties: matches.length - decided.length };
}

// grid capacity: how often one alliance runs out of room in each row
export function capacityReport(game, matches) {
  const cap = Object.fromEntries(game.actions.filter((a) => a.type === 'score' && a.capacity).map((a) => [a.node, a.capacity]));
  const all = matches.flatMap((m) => [m.r, m.b]);
  return ROWS.map((row) => ({ row, cap: cap[row], full: all.filter((a) => a[row] >= cap[row]).length / all.length, avg: all.reduce((s, a) => s + a[row], 0) / all.length }))
    .concat([{ row: 'wasted', avg: all.reduce((s, a) => s + a.wasted, 0) / all.length, full: all.filter((a) => a.wasted > 0).length / all.length }]);
}

export const scores = (matches) => matches.flatMap((m) => [m.r.score, m.b.score]);
