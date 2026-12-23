// Goals page parts, shared with Our plan: friendly names, little pictures, and the pace a goal score needs.
import { mcMean, mechsFor, measured, successRate } from '../shared/targets.js';

// plain name, what it is, when to start and stop a stopwatch (same clock as the runs: arrive to done; driving: leave to arrive)
export const PART = {
  drive: { name: 'Drive the field', what: 'our grid to the loading zone, one way', start: 'the robot leaves the grid', stop: 'it reaches the loading zone' },
  intake_shelf: { name: 'Shelf pickup', what: 'take a cone off the high shelf', start: 'the robot reaches the shelf', stop: 'it holds the cone' },
  intake_chute: { name: 'Chute pickup', what: 'catch a cone from the chute', start: 'the robot reaches the chute', stop: 'it holds the cone' },
  intake_floor: { name: 'Mid-field cone pickup', what: 'grab an upright cone mid-field', start: 'the robot reaches the cone', stop: 'it holds the cone' },
  intake_tipped: { name: 'Tipped-cone pickup', what: 'grab a cone lying on its side', start: 'the robot reaches the cone', stop: 'it holds the cone' },
  place_high: { name: 'Place high', what: 'line up and score on the top row', start: 'the robot reaches the grid', stop: 'it lets go of the cone' },
  place_mid: { name: 'Place middle', what: 'line up and score on the middle row', start: 'the robot reaches the grid', stop: 'it lets go of the cone' },
  place_low: { name: 'Place low', what: 'drop a cone on the bottom row', start: 'the robot reaches the grid', stop: 'it lets go of the cone' },
  balance: { name: 'Balance', what: 'drive on, get level, hold still', start: 'the robot reaches the charge station', stop: 'it is level' },
};
export const partName = (key) => PART[key]?.name ?? key;

const cone = (x, y, s = 1, turn = 0) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${s})"><path d="M-6 0h12M0-15l4.6 15h-9.2z" fill="var(--cone)" stroke="var(--cone-edge)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></g>`;
const S = 'fill="none" stroke="var(--ink)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"', G = 'fill="none" stroke="var(--copper-rule)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"';
const bot = (x, y, w = 22) => `<rect x="${x}" y="${y}" width="${w}" height="9" rx="3" fill="var(--accent)" stroke="var(--ink)" stroke-width="2.2"/><circle cx="${x + 5}" cy="${y + 11}" r="3.4" fill="var(--bg)" stroke="var(--ink)" stroke-width="2"/><circle cx="${x + w - 5}" cy="${y + 11}" r="3.4" fill="var(--bg)" stroke="var(--ink)" stroke-width="2"/>`;
const claw = (x, y) => `<path d="M${x - 14} ${y}h8l6-6h7M${x - 6} ${y}l6 7h7" ${S}/>`;
const posts = (on) => `<path d="M4 45h56M34 45V29M52 45V16" ${G}/>${on === 'low' ? cone(17, 43, 1.15) : ''}${on === 'mid' ? cone(34, 29, 1.15) : ''}${on === 'high' ? cone(52, 17, 1.15) : ''}`;
const DRAW = {
  drive: `<path d="M4 45h56" ${G}/>${bot(6, 30)}<path d="M36 34h20m-6-6 6 6-6 6" ${S}/><path d="M36 25h9M36 43h9" ${G}/>`,
  intake_shelf: `<path d="M34 24h26M38 24v21M56 24v21" ${G}/>${cone(47, 23, 1.15)}${claw(22, 15)}`,
  intake_chute: `<path d="M60 8 26 34M60 20 34 40M58 10v35M34 41v4" ${G}/>${cone(44, 24, 1.05, -38)}${claw(16, 38)}`,
  intake_floor: `<path d="M4 45h56" ${G}/>${cone(46, 43, 1.35)}<path d="M6 26 22 34" ${S}/><circle cx="26" cy="36" r="7" fill="var(--accent)" stroke="var(--ink)" stroke-width="2.2"/>`,
  intake_tipped: `<path d="M4 45h56" ${G}/>${cone(38, 36, 1.35, 90)}<path d="M4 26 18 34" ${S}/><circle cx="22" cy="36" r="7" fill="var(--accent)" stroke="var(--ink)" stroke-width="2.2"/>`,
  place_high: posts('high'), place_mid: posts('mid'), place_low: posts('low'),
  balance: `<path d="M6 33h52" ${G}/><path d="M26 45l6-10 6 10z" fill="var(--copper-rule)"/>${bot(21, 14)}<path d="M4 45h56" ${G}/>`,
};
export const partPic = (key, size = 56) => `<svg class="part" viewBox="0 0 64 48" width="${size}" height="${Math.round(size * .75)}" aria-hidden="true">${DRAW[key] ?? ''}</svg>`;

// Everything sped up by one share until the average reaches the goal. Same search, seeds and sample count as targets() in
// shared/targets.js, without its slower one-part-at-a-time half (tests: same kAll and base).
export function goalPace(game, lib, archId, tier, goal, n = 100) {
  const f = (speed) => mcMean(game, lib, archId, tier, { speed, n }), base = f(1), ms = mechsFor(game, archId);
  let k = 1;
  if (base < goal) { if (f(0.3) < goal) k = null; else { let a = 0.3, b = 1; for (let i = 0; i < 9; i++) { const m = (a + b) / 2; if (f(m) >= goal) a = m; else b = m; } k = a; } }
  return { base, goal, kAll: k, parts: ms.map((m) => { const now = measured(lib, m, tier, archId); return { mech: m, now, target: k == null ? null : now * k, p: successRate(lib, m, tier, archId) }; }) };
}
// the first goal the Goals page offers: the next tier up, or 10 points more for the best tier
export function firstGoal(game, lib, archId, tier) {
  const i = game.tiers.findIndex((t) => t.id === tier);
  return i > 0 ? { pts: mcMean(game, lib, archId, game.tiers[i - 1].id), tier: game.tiers[i - 1] } : { pts: Math.round(mcMean(game, lib, archId, tier) + 10), tier: null };
}
// one list of parts: time now, time to beat, how often it has to work (the biggest miss gets a higher bar), what it is worth.
// sens and rel come from sensitivity() and reliability(); goalOf(key) is the time to beat. `big` = the cards worth showing, `first` = start here.
export function rankParts(game, lib, archId, tier, { sens, rel, goalOf }) {
  const S = Object.fromEntries(sens.map((x) => [x.mech.key, x])), L = Object.fromEntries(rel.map((x) => [x.mech.key, x])), topRel = rel[0] && rel[0].gain > 0.5 ? rel[0].mech.key : null;
  const parts = mechsFor(game, archId).map((m) => { const t = measured(lib, m, tier, archId), p = successRate(lib, m, tier, archId); return { key: m.key, m, now: t, goal: goalOf(m.key) ?? t, p, pGoal: p == null ? null : m.key === topRel ? rel[0].up : p, gain: S[m.key].gain, perSec: S[m.key].perSec, relGain: L[m.key]?.gain ?? 0 }; });
  const worth = (x) => Math.max(x.gain, x.relGain), sorted = [...parts].sort((a, b) => worth(b) - worth(a));
  let big = sorted.filter((x) => worth(x) >= 0.25).slice(0, 6); if (big.length < 2) big = sorted.slice(0, 2);
  const rest = sorted.filter((x) => !big.includes(x)), first = parts.filter((x) => x.key !== 'drive' && x.gain >= 0.05).sort((a, b) => b.perSec - a.perSec)[0], clear = !!first && worth(first) >= 1;
  if (clear) big = [first, ...big.filter((x) => x !== first)];
  return { parts, big, rest, first, clear };
}
