// BEARing: Wish / Prefer / Demand. Builds the rows the sim can price, plus the
// construction rows a team always lists, and suggests a level for each.
// Value = average points per match the robot gains from having it (Monte Carlo,
// same random draws), so rows can be compared on one scale.
import { archById } from './model.js';
import { mcMean, measured, successRate, MECHS } from './targets.js';
import { configs, driveScale, reference, label as driveLabel } from './drive.js';

export const SECTIONS = ['Movement', 'Intake', 'Scoring', 'End Game', 'Autos', 'Robot Construction'];
export const LEVELS = ['W', 'P', 'D'];
export const LEVEL_NAME = { W: 'Wish', P: 'Prefer', D: 'Demand' };

// suggestion from value as a share of the robot's average score
export function suggest(value, base) {
  if (value == null || !Number.isFinite(value)) return null;
  if (value < NOISE) return 'W'; // inside the sampling noise: not evidence for Prefer
  const share = value / Math.max(1, base);
  return share >= 0.25 ? 'D' : share >= 0.08 ? 'P' : 'W';
}
// values move about ±1 pt between random seeds at 100 matches
export const NOISE = 1;
export const RULE = "Demand: worth 25%+ of the robot's points. Prefer: 8–25%. Wish: under 8%, or under 1 pt (inside the sampling noise).";

const r1 = (x) => Math.round(x * 10) / 10;

export function buildRows(game, lib, cat, archId, tier, { n = 100 } = {}) {
  const arch = archById(game, archId), can = new Set(arch.can);
  const A = Object.fromEntries(game.actions.map((a) => [a.id, a]));
  const base = mcMean(game, lib, archId, tier, { n });
  const rows = [];
  // negative values are planner/sampling noise, not a real cost: shown as 0
  const add = (section, id, text, value, why, extra = {}) => { const v = value == null ? null : Math.max(0, value); rows.push({ section, id, text, value: v == null ? null : r1(v), suggest: suggest(v, base), why, source: 'sim', ...extra }); };
  const without = (ids) => base - mcMean(game, lib, archId, tier, { without: ids, n });
  const faster = (key, k) => mcMean(game, lib, archId, tier, { scale: { [key]: k }, n }) - base;
  const reliable = (key, p) => mcMean(game, lib, archId, tier, { success: { [key]: p }, n }) - base;
  const mech = (key) => MECHS.find((m) => m.key === key);
  const has = (id) => can.has(id) && A[id];

  // Movement
  const ref = reference(cat), all = configs(cat).map((c) => ({ c, s: driveScale(game, cat, c) }));
  const bestTank = all.filter((x) => x.c.type === 'tank').sort((a, b) => a.s - b.s)[0];
  const drivePts = (s) => mcMean(game, lib, archId, tier, { scale: { drive: s }, n });
  add('Movement', 'swerve', 'Move omnidirectionally (swerve, WCP Swerve X2 family)', base - drivePts(bestTank.s), `vs the best WCP tank option (${driveLabel(bestTank.c)})`);
  for (const fps of [14.5, 16.5, 18, 20]) {
    const c = all.find((x) => x.c.option.id === ref.option.id && x.c.fps === fps);
    if (c) add('Movement', `fps${fps}`, `Free speed ${fps} ft/s (${c.c.ratio} ratio set)`, drivePts(c.s) - base, `vs the sim robot's ${ref.ratio}; a trip model, so too tall a gear loses acceleration`, { ladder: true });
  }
  if (has('mobility')) add('Movement', 'mobility', 'Leave the community in auto', without(['mobility']), '3 pts once, if it fits the auto');

  // Intake
  for (const [id, text] of [['pickup_dbl', 'Grab cones from the double substation shelf'], ['pickup_sgl', 'Catch cones from the single substation chute'], ['pickup_floor', 'Pick up tipped cones off the loading zone floor'], ['pickup_staged', 'Pick up the staged cones mid-field']]) {
    if (has(id)) add('Intake', id, text, without([id]), 'points lost without it, if the robot keeps its other intakes');
  }
  const hp = ['pickup_dbl', 'pickup_sgl'].filter((id) => has(id));
  if ((arch.hold ?? 1) < 2 && (has('pickup_dbl') || has('pickup_sgl'))) add('Intake', 'hold2', 'Hold 2 cones at once (the most the manual allows)', mcMean(game, lib, archId, tier, { hold: 2, n }) - base, 'load 2 at the substation, place both in one trip');
  if (hp.length > 1) add('Intake', 'hp_any', 'Take cones from the human player (shelf or chute)', without(hp), 'both stations together: they cover for each other');
  for (const key of ['intake_shelf', 'intake_floor', 'intake_tipped']) {
    const m = mech(key);
    if (!m.needs.some((x) => can.has(x))) continue;
    const now = measured(lib, m, tier, archId);
    for (const k of [0.8, 0.6]) add('Intake', `${key}${k}`, `${m.label} in under ${(now * k).toFixed(1)} s`, faster(key, k), `now ${now.toFixed(1)} s at this tier`, { ladder: true });
    const p = successRate(lib, m, tier, archId);
    if (p != null && p < 0.97) add('Intake', `${key}p`, `${m.label} works ${Math.round(Math.min(0.99, p + 0.1) * 100)}% of the time`, reliable(key, Math.min(0.99, p + 0.1)), `now ${Math.round(p * 100)}%`, { ladder: true });
  }

  // Scoring
  for (const [id, text] of [['score_high', 'Place cones on high nodes'], ['score_mid', 'Place cones on mid nodes'], ['score_low', 'Place cones on hybrid nodes']]) {
    if (has(id)) add('Scoring', id, text, without([id]), 'points lost if the robot can\'t do it');
  }
  for (const key of ['place_high', 'place_mid']) {
    const m = mech(key);
    if (!m.needs.some((x) => can.has(x))) continue;
    const now = measured(lib, m, tier, archId);
    for (const k of [0.8, 0.6]) add('Scoring', `${key}${k}`, `${m.label} in under ${(now * k).toFixed(1)} s`, faster(key, k), `now ${now.toFixed(1)} s at this tier`, { ladder: true });
    const p = successRate(lib, m, tier, archId);
    if (p != null && p < 0.97) add('Scoring', `${key}p`, `${m.label} works ${Math.round(Math.min(0.99, p + 0.1) * 100)}% of the time`, reliable(key, Math.min(0.99, p + 0.1)), `now ${Math.round(p * 100)}%`, { ladder: true });
  }

  // End Game
  if (has('balance_end')) {
    add('End Game', 'balance_end', 'Dock and engage the charge station in the endgame', without(['balance_end']), 'vs parking');
    const m = mech('balance'), now = measured(lib, m, tier, archId), p = successRate(lib, m, tier, archId);
    for (const k of [0.8, 0.6]) add('End Game', `bal${k}`, `Engage in under ${(now * k).toFixed(1)} s`, faster('balance', k), `now ${now.toFixed(1)} s`, { ladder: true });
    if (p != null) for (const q of [0.8, 0.95]) if (q > p) add('End Game', `balp${q}`, `Engage ${Math.round(q * 100)}% of the time`, reliable('balance', q), `now ${Math.round(p * 100)}%`, { ladder: true });
  }
  if (has('park')) add('End Game', 'park', 'Park in the community at the end', without(['park', 'balance_end']) - (has('balance_end') ? without(['balance_end']) : 0), 'the fallback when engaging fails');

  // Autos
  if (has('balance_auto')) add('Autos', 'balance_auto', 'Engage the charge station in auto', without(['balance_auto']), 'auto engage also predicts wins: see Holes');
  add('Autos', 'preload', 'Score the preloaded cone', null, 'always in the plan; free points', { source: 'game', fixed: 'D' });
  if (has('pickup_staged')) add('Autos', 'twopiece', 'Two-cone auto (preload + a staged cone)', without(['pickup_staged']), 'value of the staged cones over the whole match');

  // Robot Construction: not priced by the sim
  const man = (text, why, level) => rows.push({ section: 'Robot Construction', id: `c_${text.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`, text, value: null, suggest: level || null, why, source: 'manual' });
  man('Pass inspection', 'must, to play', 'D');
  man('Frame perimeter ≤ 120 in', '2023 rule: check the manual', 'D');
  man('Height ≤ 6 ft 6 in; extension ≤ 48 in past the frame', '2023 rule: check the manual', 'D');
  man('Weight ≤ 125 lb without bumpers and battery', '2023 rule: check the manual', 'D');
  man('Robust bumpers, easy to swap colors', 'from last year\'s list', 'P');
  man('Easy to maintain; easy battery swap', 'from last year\'s list', 'P');
  man('Low number of DOF / simple design', `${arch.dof} DOF for this design; see Archetypes`, 'P');
  man('Protect electronics; organized, readable wiring', 'from last year\'s list', 'P');
  man('Low center of gravity / doesn\'t tip on the charge station', 'charge station tilts 15°', 'P');
  man('Camera / AprilTag tracking', 'from last year\'s list', 'W');
  man('Status LEDs', 'from last year\'s list', 'W');
  man('Looks nice; sponsor panel', 'from last year\'s list', 'W');
  return { base: r1(base), rows };
}

// the "Value" column of last year's sheet: what each scoring action is worth
export function scoringTable(game) {
  const out = [];
  for (const a of game.actions) {
    const p = a.points;
    if (p == null) continue;
    if (typeof p === 'number') out.push({ label: a.label, auto: p, teleop: null });
    else if ('auto' in p || 'teleop' in p) out.push({ label: a.label, auto: p.auto || null, teleop: p.teleop || null });
    else out.push({ label: a.label, auto: a.type === 'auto' ? p.ok : null, teleop: a.type === 'auto' ? null : p.ok, note: p.fail ? `${p.fail} if only docked` : '' });
  }
  if (game.links) out.push({ label: `Link (${game.links.size} side by side)`, auto: game.links.points, teleop: game.links.points });
  return out;
}
