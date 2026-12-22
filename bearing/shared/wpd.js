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
  if (has('leave_tower')) add('Movement', 'leave', 'Leave the tower zone in auto', null, 'no points, but all three robots leaving is a ranking point', { source: 'game', fixed: 'D' });

  // Intake
  for (const [id, text] of [['pickup_bubble_floor', 'Pick speech bubbles off the floor (the 3×5 grid)'], ['pickup_bubble_hp', 'Take bubbles from the human player chute'], ['pickup_panel_hp', 'Take story panels from the human player slide'], ['pickup_panel_floor', 'Pick up the story panels along our wall']]) {
    if (has(id)) add('Intake', id, text, without([id]), 'points lost without it, if the robot keeps its other intakes');
  }
  for (const key of ['intake_bubble_floor', 'intake_bubble_hp', 'intake_panel_hp']) {
    const m = mech(key);
    if (!m.needs.some((x) => can.has(x))) continue;
    const now = measured(lib, m, tier, archId);
    for (const k of [0.8, 0.6]) add('Intake', `${key}${k}`, `${m.label} in under ${(now * k).toFixed(1)} s`, faster(key, k), `now ${now.toFixed(1)} s at this tier`, { ladder: true });
    const p = successRate(lib, m, tier, archId);
    if (p != null && p < 0.97) add('Intake', `${key}p`, `${m.label} works ${Math.round(Math.min(0.99, p + 0.1) * 100)}% of the time`, reliable(key, Math.min(0.99, p + 0.1)), `now ${Math.round(p * 100)}%`, { ladder: true });
  }

  // Scoring
  for (const [id, text] of [['shoot_bubble', 'Shoot speech bubbles into city blocks (from a launch zone)'], ['deliver_slot', 'Deliver story panels to uptown / downtown mailboxes'], ['deliver_top', 'Deliver story panels over the top of foothill mailboxes']]) {
    if (has(id)) add('Scoring', id, text, without([id]), 'points lost if the robot can\'t do it');
  }
  for (const key of ['shoot_bubble', 'deliver_slot']) {
    const m = mech(key);
    if (!m.needs.some((x) => can.has(x))) continue;
    const now = measured(lib, m, tier, archId);
    for (const k of [0.8, 0.6]) add('Scoring', `${key}${k}`, `${m.label} in under ${(now * k).toFixed(1)} s`, faster(key, k), `now ${now.toFixed(1)} s at this tier`, { ladder: true });
    const p = successRate(lib, m, tier, archId);
    if (p != null && p < 0.97) add('Scoring', `${key}p`, `${m.label} works ${Math.round(Math.min(0.99, p + 0.1) * 100)}% of the time`, reliable(key, Math.min(0.99, p + 0.1)), `now ${Math.round(p * 100)}%`, { ladder: true });
  }

  // End Game: the highest climb it does, against the next one down
  const climbs = ['climb_high', 'climb_mid', 'climb_low'].filter((id) => has(id));
  if (climbs.length) {
    const top = climbs[0], lower = ['climb_high', 'climb_mid', 'climb_low', 'park'].slice(['climb_high', 'climb_mid', 'climb_low'].indexOf(top) + 1);
    add('End Game', top, `${A[top].label}`, without([top]), `vs the next climb down (${A[lower.find((x) => has(x))]?.label.toLowerCase() ?? 'nothing'})`);
    const m = mech(top), now = measured(lib, m, tier, archId), p = successRate(lib, m, tier, archId);
    for (const k of [0.8, 0.6]) add('End Game', `${top}${k}`, `${m.label} in under ${(now * k).toFixed(1)} s`, faster(top, k), `now ${now.toFixed(1)} s`, { ladder: true });
    if (p != null) for (const q of [0.8, 0.95]) if (q > p) add('End Game', `${top}p${q}`, `${m.label} works ${Math.round(q * 100)}% of the time`, reliable(top, q), `now ${Math.round(p * 100)}%`, { ladder: true });
  }
  if (has('park')) add('End Game', 'park', 'Park in our tower zone at the end', without(['park', ...climbs]) - (climbs.length ? without(climbs) : 0), 'the fallback when a climb fails');

  // Autos
  add('Autos', 'preload', 'Score the preloaded pieces', null, `always in the plan; a bubble pays ${game.pieces.bubble.points.neutral.auto} in a neutral district in auto, ${game.pieces.bubble.points.owned.auto} once we own it`, { source: 'game', fixed: 'D' });
  add('Autos', 'autofull', 'Fully own a district in auto (+10 once)', null, 'needs two panels into one neutral district inside 15 s: a Commander with its preload plus one more, or two robots together', { source: 'game' });

  // Robot Construction: not priced by the sim
  const man = (text, why, level) => rows.push({ section: 'Robot Construction', id: `c_${text.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`, text, value: null, suggest: level || null, why, source: 'manual' });
  man('Pass inspection', 'must, to play', 'D');
  const cls = game.classes[arch.class];
  man(`Frame perimeter ≤ ${cls.perimeter} in (${cls.label})`, 'class limit (Hero Classes table)', 'D');
  man(`Start ≤ ${cls.startHeight} in tall; never taller than ${cls.maxHeight} in`, 'class limit (Hero Classes table)', 'D');
  man(`Weight ≤ ${cls.weight} lb`, 'class limit (Hero Classes table); the manual does not say whether bumpers and battery count', 'D');
  man('Robust bumpers, easy to swap colors', 'from last year\'s list', 'P');
  man('Easy to maintain; easy battery swap', 'from last year\'s list', 'P');
  man('Low number of DOF / simple design', `${arch.dof} DOF for this design; see Archetypes`, 'P');
  man('Protect electronics; organized, readable wiring', 'from last year\'s list', 'P');
  man('Low center of gravity / doesn\'t tip while climbing', 'climb pads hang 66 in up and can only be clamped, not hooked (G20)', 'P');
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
    if (p == null || p === 0) continue;
    if (typeof p === 'number') out.push({ label: a.label, auto: p, teleop: null });
    else if ('auto' in p || 'teleop' in p) out.push({ label: a.label, auto: p.auto || null, teleop: p.teleop || null });
    else out.push({ label: a.label, auto: a.type === 'auto' ? p.ok : null, teleop: a.type === 'auto' ? null : p.ok, note: p.fail ? `${p.fail} if the climb fails (still parked)` : '' });
  }
  if (game.ownership) {
    const P = game.pieces.bubble.points, O = game.ownership;
    out.unshift({ label: 'Bubble into our partly / fully owned district', auto: P.owned.auto, teleop: P.owned.teleop, note: 'no ownership change' },
      { label: 'Bubble into a neutral district', auto: P.neutral.auto, teleop: P.neutral.teleop, note: '+1 ownership' },
      { label: 'Story panel into a neutral or our partial district', auto: null, teleop: null, note: '+2 ownership' },
      { label: 'Story panel into an opponent-owned district', auto: null, teleop: null, note: '−4 opponent ownership' },
      { label: 'District partly owned (2-3), while it lasts', auto: O.points.partial, teleop: O.points.partial },
      { label: 'District fully owned (4), replaces the 10', auto: O.points.full, teleop: O.points.full },
      { label: 'Full ownership reached in auto, once per district', auto: O.autoFullBonus, teleop: null });
  }
  return out;
}
