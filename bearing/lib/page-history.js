// Pictures and small sums for the Past seasons page (history.html). Everything here reads data/history.json rows:
// { game, tag, note, src, power, tiers: { id: { min, typ, max } } }. No numbers live in this file.
import { esc } from './ui.js';

// plain names for the chips, the ladder and the stopwatch; the full label from the data shows when an action is opened
export const JOBS = {
  drive: ['Drive', 'When driving'], lift: ['Lift and place', 'When lifting and placing'], intake: ['Pick up', 'When picking up'], score: ['Line up and shoot', 'When lining up and shooting'],
  endgame: ['Climb', 'When climbing'], auto: ['Auto', 'In auto'], cycle: ['Whole match', 'Over a whole match'],
};
// what to do about it, taken from each category's own intro in the data
export const SO_WHAT = {
  drive: 'Practice driving before you pay for a faster motor. Most of this gap is the driver and the path.',
  lift: 'Raise the lift while you drive in. Then it costs almost no time.',
  intake: 'Aim for "touch it, own it": a wide intake that grabs the piece on contact.',
  score: 'Auto-align helps Typical teams the most. It makes a slow driver steady.',
  endgame: 'Start the season with a 10 s climb to the top as the goal, then cut it in half.',
  auto: 'Every point here is scored before anyone touches a joystick.',
  cycle: 'These trips are the best case. Defense, misses and waiting make a real match slower.',
};
const NAMES = {
  full_field: 'Cross the whole field', half_field: 'Cross half the field', free_speed: 'Top speed on paper (ft/s)', accel: 'Acceleration (ft/s²)', turn_180: 'Turn around on the spot', distance_match: 'Distance driven in a match (ft)',
  elev_full: 'Elevator, all the way up', elev_single: 'Short lift', elev_down: 'Elevator back down', arm_90: 'Swing an arm 90°', place_high: 'Score high', place_mid: 'Score in the middle', place_low: 'Score low',
  floor_toio: 'Floor pickup, easy piece', floor_oriented: 'Floor pickup, piece must face right', floor_tipped: 'Floor pickup, tipped piece', hp_shelf: 'Shelf pickup', hp_chute: 'Chute or station pickup', handoff: 'Pass it from intake to scorer',
  align_manual: 'Line up, driver only', align_auto: 'Line up with vision', shoot: 'Shoot',
  climb_2019: 'Platform climb', climb_2022: 'Rung climb', balance_2023: 'Balance the charge station', climb_2024: 'Chain climb', climb_2025: 'Cage climb', climb_rule: 'Climb goal for the season', park: 'Park',
  auto_points: 'Points in auto', cycle_clean: 'One full trip, no defense', idle_frac: 'Time spent not scoring', level_gap: 'Points in teleop', pieces_match: 'Pieces scored in a match',
};
export const plain = (a) => NAMES[a.id] ?? a.label;

export const num = (x, unit) => {
  if (x == null) return '';
  if (unit === 'fraction') return `${Math.round(x * 100)}%`;
  if (Math.abs(x) >= 100) return String(Math.round(x));
  if (Math.abs(x) >= 10) return x.toFixed(1).replace(/\.0$/, '');
  return x.toFixed(2).replace(/0$/, '').replace(/\.0$/, '');
};
const SHORT = { s: ' s', pts: ' pts', 'ft/s': ' ft/s', 'ft/s²': ' ft/s²', ft: ' ft', pieces: '' };
export const say = (x, unit) => num(x, unit) + (SHORT[unit] ?? '');            // exact, for tables and opened rows
export const round = (x, unit) => (unit === 's' ? `${x < 0.3 ? num(x, unit) : +x.toFixed(1)} s` : unit === 'pts' && x >= 10 ? `${Math.round(x)} pts` : say(x >= 10 ? +x.toFixed(1) : x, unit)); // rounded for people
const bare = (x, unit) => (unit === 's' ? round(x, 's') : unit === 'fraction' ? num(x, unit) : num(unit === 'pts' ? Math.round(x * 10) / 10 : x, unit));

export const seasonText = (g) => (g === 'any' ? 'any season' : g.replace('/', ' and '));
export const sure = (tag) => (tag === 'M' ? '<span class="badge solid">✓ measured</span>' : '<span class="badge rough">~ estimate</span>');

// years a row covers: "2023", "2024–25", "2022/2024", "2023+" or "any" (null)
export function years(g) {
  if (g === 'any') return null;
  const out = new Set();
  for (const part of g.split('/')) {
    const m = part.match(/^(\d{4})(?:[–-](\d{2,4}))?(\+)?$/); if (!m) continue;
    const a = +m[1], b = m[2] ? +(m[2].length === 2 ? String(a).slice(0, 2) + m[2] : m[2]) : a;
    for (let y = a; y <= (m[3] ? 2026 : b); y++) out.add(y);
  }
  return out;
}
export const newest = (g) => { const y = years(g); return y ? Math.max(...y) : 0; };

// what one row can tell us. ids = tier ids, best first
export function read(row, action, ids) {
  const v = ids.map((t) => row.tiers[t]?.typ), have = v.filter(Number.isFinite), low = action.better === 'low';
  const ordered = have.every((x, i) => !i || (low ? x >= have[i - 1] : x <= have[i - 1]));   // false when the levels did different things (a 2019 Level 3 climb against a Level 2)
  const [top, strong, typical] = v, ok = ordered && action.better !== 'none';
  return { v, ordered, full: ok && have.length === ids.length, times: ok && Number.isFinite(top) && Number.isFinite(typical) && top > 0 ? (low ? typical / top : top / typical) : null, save: ok && Number.isFinite(strong) && Number.isFinite(typical) ? Math.abs(typical - strong) : null };
}
// the season to draw first: the newest one that has every level, then the newest at all; "any season" rows come last
export const pick = (rows, action, ids) => [...rows].sort((a, b) => (read(b, action, ids).v.filter(Number.isFinite).length > 1) - (read(a, action, ids).v.filter(Number.isFinite).length > 1) || newest(b.game) - newest(a.game))[0];

// where a time lands: the best level it is at least as good as, and the next one up
export function level(x, row, action, ids) {
  const v = read(row, action, ids).v, beats = (y) => (action.better === 'low' ? x <= y : x >= y), i = v.findIndex((y) => Number.isFinite(y) && beats(y));
  return { at: i < 0 ? null : i, next: i < 0 ? ids.length - 1 : i ? i - 1 : null };
}

// one line of dots from zero, a label on every dot. Labels take turns above and below so they never collide.
export function track(row, action, tiers, color, { you, max, who = 'You' } = {}) {
  const v = tiers.map((t) => row.tiers[t.id]?.typ), pw = row.power?.typ, all = [...v, pw, you].filter(Number.isFinite), hi = max ?? Math.max(...all) * 1.06, X = (x) => `${Math.min(100, x / hi * 100).toFixed(1)}%`, dots = v.filter(Number.isFinite);
  const lab = (x, up, cls = '') => `<em class="${up ? 'up' : ''}${cls}" style="left:${X(x)}">${bare(x, action.unit)}</em>`;
  return `<span class="trk"><s style="left:${X(Math.min(...dots))};width:calc(${X(Math.max(...dots))} - ${X(Math.min(...dots))})"></s>`
    + tiers.map((t, i) => (Number.isFinite(v[i]) ? `<i class="dot" style="left:${X(v[i])};background:${color(t.id)}" data-tip="${esc(`${t.word}: ${say(v[i], action.unit)}`)}"></i>${you == null ? lab(v[i], i % 2 === 1) : i === 1 ? '' : lab(v[i], false)}` : '')).join('')
    + (Number.isFinite(pw) ? `<i class="pw" style="left:${X(pw)}" data-tip="${esc(`Powerhouse: ${say(pw, action.unit)}${row.power.who ? ` (${row.power.who})` : ''}`)}">★</i>${lab(pw, true)}` : '')
    + (you != null ? `<i class="us" style="left:${X(you)}" data-tip="${esc(who)}: ${say(you, action.unit)}"></i>${lab(you, true, ' you')}` : '') + '</span>';
}

// one season of one action, opened up: a bar from the lowest to the highest value for every level
export function ranges(row, action, tiers, color, max) {
  const X = (x) => Math.min(100, x / max * 100), list = [...(row.power ? [{ word: 'Powerhouse', r: row.power, c: 'var(--copper-rule)', pw: true }] : []), ...tiers.map((t) => ({ word: t.word, r: row.tiers[t.id], c: color(t.id) }))].filter((x) => x.r);
  return `<div class="rng">${list.map(({ word, r, c, pw }) => { const span = r.min != null && r.max != null; return `<div><span>${word}${r.who ? ` <small>${esc(r.who)}</small>` : ''}</span><span class="rt">${span ? `<s style="left:${X(r.min)}%;width:${X(r.max) - X(r.min)}%;background:${c}"></s>` : ''}<i class="${pw ? 'pw' : 'dot'}" style="left:${X(r.typ)}%;${pw ? '' : `background:${c}`}">${pw ? '★' : ''}</i></span><span><b>${say(r.typ, action.unit)}</b>${span ? ` <small>${num(r.min, action.unit)} to ${num(r.max, action.unit)}</small>` : ''}</span></div>`; }).join('')}</div>`;
}
export const topOf = (rows, tiers) => Math.max(...rows.flatMap((r) => [r.power, ...tiers.map((t) => r.tiers[t.id])]).filter(Boolean).map((x) => x.max ?? x.typ)) * 1.04;
