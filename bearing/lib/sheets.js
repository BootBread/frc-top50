// Strategy tables as reusable templates. Each one is meant to be repeated
// across many aspects of the game: the same points/sec sheet for every
// scoring type, the same cycles/match sheet for every robot and competency.
import { esc } from './ui.js';

const fmt = (x, d = 2) => (Number.isFinite(x) ? +x.toFixed(d) : '–');

// Points / Sec Evaluations: rows of { label, points, time, grey?, mark? }
export function ppsSheet(title, rows, opts = {}) {
  return `<table class="sheet">${title ? `<caption>${title}</caption>` : ''}
    <tr><th>${esc(opts.head || 'Points / Sec Evaluations')}</th><th class="v">Points</th><th class="v">Time</th><th class="v">Pts/sec</th></tr>` +
    rows.map((r) => `<tr class="${r.grey ? 'grey' : ''}${r.mark ? ' mark' : ''}"><td>${esc(r.label)}${r.mark ? ` <span class="tag">${esc(r.mark)}</span>` : ''}</td><td class="n">${fmt(r.points, 1)}</td><td class="n">${fmt(r.time, 1)}</td><td class="n">${fmt(r.points / r.time)}</td></tr>`).join('') + `</table>`;
}

// One scoring type at a ladder of cycle times, with each tier's measured time
// slotted in where it falls (a "scoring in 8 sec … 20 sec" ladder).
// landed: optional chance per tier that the measured cycle scores, so those rows count misses
export function ladderRows(name, points, times, measured = {}, landed = {}) {
  const rows = times.map((t) => ({ label: `${name} in ${t} sec`, points, time: t }));
  for (const [tier, t] of Object.entries(measured)) rows.push({ label: `${name} in ${fmt(t, 1)} sec`, points: landed[tier] ? +(points * landed[tier]).toFixed(2) : points, time: t, mark: tier });
  return rows.sort((a, b) => a.time - b.time);
}

// cycles in a plan: a trip that loads pieces and scores them (the preloaded pieces are counted apart)
const SCORE = /^(shoot_|deliver_)/;
const isCycle = (s) => s.seq.some((id) => id.startsWith('pickup')) && s.seq.some((id) => SCORE.test(id));
const isPreload = (s) => !isCycle(s) && s.seq.length >= 1 && s.seq.every((id) => SCORE.test(id)) && s.phase === 'auto';
export function cycleCount(plan) {
  const c = plan.steps.filter(isCycle);
  return { total: c.length, auto: c.filter((s) => s.phase === 'auto').length, teleop: c.filter((s) => s.phase !== 'auto').length, preload: plan.steps.some(isPreload) };
}
export const cycleText = (plan) => {
  const c = cycleCount(plan);
  return `${c.total} cycle${c.total === 1 ? '' : 's'}${c.auto ? ` (${c.auto} auto, ${c.teleop} teleop)` : ''}${c.preload ? ' + preload' : ''}`;
};

// Cycles/Match: Cycle | Remaining Time | Time/action | Action | Point/action | Total Points
export function timelineSheet(plan, caption, footnote) {
  let n = 0;
  const c = cycleCount(plan);
  return `<table class="sheet">${caption ? `<caption>${caption}</caption>` : ''}
    <tr><th class="n">Cycle</th><th class="n">Remaining time (s)</th><th class="n">Time/action (s)</th><th>Action</th><th class="n">Points/action</th><th class="n">Total points</th></tr>` +
    plan.steps.map((s) => `<tr class="${s.phase === 'auto' ? 'auto' : ''}"><td class="n">${isCycle(s) ? ++n : isPreload(s) ? '<span class="sub">pre</span>' : ''}</td><td class="n">${Math.round(s.tLeft)}</td><td class="n">${Math.round(s.dt)}</td><td>${esc(s.label)}</td><td class="n">${fmt(s.pts, 1)}</td><td class="n">${fmt(s.total, 1)}</td></tr>`).join('') +
    `<tr><td></td><td class="n">${Math.round(plan.left)}</td><td></td><td colspan="3">Time left in Match</td></tr>` +
    `<tr class="total"><td class="n"><b>${c.total}</b></td><td colspan="5"><b>${cycleText(plan)}</b>${plan.steps.length ? ` · ${plan.steps.filter((s) => s.label.includes('(missed)')).length ? `${plan.steps.filter((s) => s.label.includes('(missed)')).length} missed · ` : ''}${Math.round(c.total ? plan.steps.filter(isCycle).reduce((a, s) => a + s.dt, 0) / c.total : 0)} s per cycle on average` : ''}</td></tr>` +
    (footnote ? `<tr><td colspan="6" class="sub">${footnote}</td></tr>` : '') + `</table>`;
}

// Action Count: what one goal takes, in cycles and actions
export function actionCount(title, lines) {
  return `<div class="countbox"><div class="sheet-title">${title}</div><div class="count">${lines.map((x) => `<div>${x}</div>`).join('')}</div></div>`;
}
