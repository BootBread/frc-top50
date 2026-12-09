// Culvert's tables as reusable templates. Each one is meant to be repeated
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
// slotted in where it falls (his "Scoring Disk in 8 sec … 20 sec" sheet).
// landed: optional chance per tier that the measured cycle scores, so those rows count misses
export function ladderRows(name, points, times, measured = {}, landed = {}) {
  const rows = times.map((t) => ({ label: `${name} in ${t} sec`, points, time: t }));
  for (const [tier, t] of Object.entries(measured)) rows.push({ label: `${name} in ${fmt(t, 1)} sec`, points: landed[tier] ? +(points * landed[tier]).toFixed(2) : points, time: t, mark: tier });
  return rows.sort((a, b) => a.time - b.time);
}

// Cycles/Match: Remaining Time | Time/action | Action | Point/action | Total Points
export function timelineSheet(plan, caption, footnote) {
  return `<table class="sheet">${caption ? `<caption>${caption}</caption>` : ''}
    <tr><th class="n">Remaining time (s)</th><th class="n">Time/action (s)</th><th>Action</th><th class="n">Points/action</th><th class="n">Total points</th></tr>` +
    plan.steps.map((s) => `<tr class="${s.phase === 'auto' ? 'auto' : ''}"><td class="n">${Math.round(s.tLeft)}</td><td class="n">${Math.round(s.dt)}</td><td>${esc(s.label)}</td><td class="n">${fmt(s.pts, 1)}</td><td class="n">${fmt(s.total, 1)}</td></tr>`).join('') +
    `<tr><td class="n">${Math.round(plan.left)}</td><td></td><td class="c" colspan="3">Time left in Match</td></tr>` +
    (footnote ? `<tr><td colspan="5" class="sub">${footnote}</td></tr>` : '') + `</table>`;
}

// Action Count: what one goal takes, in cycles and actions
export function actionCount(title, lines) {
  return `<div class="countbox"><div class="sheet-title">${title}</div><div class="count">${lines.map((x) => `<div>${x}</div>`).join('')}</div></div>`;
}
