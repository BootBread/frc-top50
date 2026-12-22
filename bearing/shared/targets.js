// BEARing: mechanism targets. "To score X, how fast does each mechanism need to be?"
// Every number is the planner's Monte Carlo mean with one mechanism (or all of
// them) sped up, using the same random draws so comparisons are fair.
import { planMatch, archById } from './model.js';
import { alignFor, travelFor } from './stats.js';
import { rng } from './rng.js';

// mechanism -> what it speeds up
export const MECHS = [
  { key: 'drive', label: 'Driving (travel)', what: 'Human player ↔ launch zone drive: mostly driver practice and path, since WCP gearing changes it by about 1%', needs: [], unit: 's per trip' },
  { key: 'intake_bubble_floor', label: 'Bubble floor intake', what: 'Pick a speech bubble off the grid', needs: ['pickup_bubble_floor'], unit: 's per bubble' },
  { key: 'intake_bubble_hp', label: 'Bubble from the human player', what: 'Take a bubble from the chute', needs: ['pickup_bubble_hp'], unit: 's per bubble' },
  { key: 'shoot_bubble', label: 'Shooter', what: 'Aim and shoot one bubble into a city block', needs: ['shoot_bubble'], unit: 's per bubble' },
  { key: 'intake_panel_hp', label: 'Panel from the human player', what: 'Take a story panel from the slide', needs: ['pickup_panel_hp'], unit: 's per panel' },
  { key: 'intake_panel_floor', label: 'Panel off the floor', what: 'Grab a story panel lying along the wall', needs: ['pickup_panel_floor'], unit: 's per panel' },
  { key: 'deliver_slot', label: 'Slot mailbox', what: 'Line up and feed a panel into an uptown / downtown mailbox', needs: ['deliver_slot'], unit: 's per panel' },
  { key: 'deliver_top', label: 'Foothill mailbox', what: 'Lift a panel over the top of a foothill mailbox', needs: ['deliver_top'], unit: 's per panel' },
  { key: 'climb_high', label: 'High climb', what: 'Climb to 45 in', needs: ['climb_high'], unit: 's per climb' },
  { key: 'climb_mid', label: 'Medium climb', what: 'Climb to 35 in', needs: ['climb_mid'], unit: 's per climb', notIf: 'climb_high' },
  { key: 'climb_low', label: 'Low climb', what: 'Hang from a climb pad with nothing else touching', needs: ['climb_low'], unit: 's per climb', notIf: 'climb_mid' },
];

export function mechsFor(game, archId) {
  const can = new Set(archById(game, archId).can);
  return MECHS.filter((m) => (!m.needs.length || m.needs.some((id) => can.has(id))) && !(m.notIf && can.has(m.notIf))); // only the climb it actually goes for
}

// the measured time for a mechanism at a tier (what the scale multiplies)
export function measured(lib, mech, tier, archId) {
  if (mech.key === 'drive') return travelFor(lib, 'bubble_chute', 'launch_near', tier).median;
  const al = alignFor(lib, mech.key, tier, archId);
  return al ? al.median : NaN;
}

export function mcMean(game, lib, archId, tier, { scale, speed, success, without, n = 120, seed = 5000 } = {}) {
  let s = 0;
  for (let i = 0; i < n; i++) s += planMatch(game, lib, archId, tier, { random: rng(seed + i), scale, speed, success, without }).total;
  return s / n;
}

// points per match gained when one mechanism gets 20% faster
export function sensitivity(game, lib, archId, tier, n = 120) {
  const base = mcMean(game, lib, archId, tier, { n });
  return mechsFor(game, archId).map((m) => {
    const now = measured(lib, m, tier, archId);
    // a faster mechanism can't really cost points: a negative is the greedy plan's own noise, shown as 0
    const raw = mcMean(game, lib, archId, tier, { scale: { [m.key]: 0.8 }, n }) - base, gain = Math.max(0, raw);
    return { mech: m, now, gain, raw, perSec: now > 0 ? gain / (0.2 * now) : 0 };
  }).sort((a, b) => b.gain - a.gain);
}

// smallest-change multiplier k in [lo, 1] that reaches goal; null if it can't
function search(f, goal, lo = 0.15, iters = 9) {
  if (f(1) >= goal) return 1;
  if (f(lo) < goal) return null;
  let a = lo, b = 1;
  for (let i = 0; i < iters; i++) { const m = (a + b) / 2; if (f(m) >= goal) a = m; else b = m; }
  return a;
}

// target for each mechanism alone, plus everything improved together
export function targets(game, lib, archId, tier, goal, n = 100) {
  const ms = mechsFor(game, archId);
  const base = mcMean(game, lib, archId, tier, { n });
  const alone = ms.map((m) => {
    const now = measured(lib, m, tier, archId);
    const k = search((x) => mcMean(game, lib, archId, tier, { scale: { [m.key]: x }, n }), goal);
    return { mech: m, now, k, target: k == null ? null : now * k };
  });
  const kAll = search((x) => mcMean(game, lib, archId, tier, { speed: x, n }), goal, 0.3);
  const together = ms.map((m) => { const now = measured(lib, m, tier, archId); return { mech: m, now, target: kAll == null ? null : now * kAll }; });
  const plan = kAll == null ? null : planMatch(game, lib, archId, tier, { speed: kAll });
  return { base, goal, alone, kAll, together, plan };
}

// reliability: points per match from raising one success rate 10 points (max 99%)
export function successRate(lib, mech, tier, archId) {
  if (mech.key === 'drive') return null;
  return alignFor(lib, mech.key, tier, archId)?.success ?? null;
}
export function reliability(game, lib, archId, tier, n = 120) {
  const base = mcMean(game, lib, archId, tier, { n });
  return mechsFor(game, archId).filter((m) => m.key !== 'drive').map((m) => {
    const now = successRate(lib, m, tier, archId);
    if (now == null) return null;
    const up = Math.min(0.99, now + 0.1);
    const gain = up > now ? Math.max(0, mcMean(game, lib, archId, tier, { success: { [m.key]: up }, n }) - base) : 0;
    return { mech: m, now, up, gain };
  }).filter(Boolean).sort((a, b) => b.gain - a.gain);
}
