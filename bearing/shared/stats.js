// Bearing: runs.jsonl -> timing library ("stats off a bunch of runs").
//
// Every row is one attempt at one action with three timestamps:
//   travel        = t_arrive - t_start
//   align+execute = t_end - t_arrive
// The library rolls those up by time class and tier (and by archetype once an
// archetype has enough attempts of its own), and by zone pair for travel.

import { driveDist } from './path.js';

export const ARCH_MIN = 15; // attempts before an archetype gets its own row
export const OUTLIER_X = 3; // held for review when > 3x the median

export function parseRuns(text) {
  const runs = new Map();
  const actions = [];
  const errors = [];
  let meta = null; // first line: which game and rules version the runs were made for
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    let o;
    try { o = JSON.parse(line); } catch { errors.push(`line ${i + 1}: not JSON`); return; }
    if (o.type === 'meta') meta = o;
    else if (o.type === 'run') runs.set(o.run_id, o);
    else if (o.type === 'action') {
      if (!(o.t_start <= o.t_arrive && o.t_arrive <= o.t_end)) { errors.push(`line ${i + 1}: timestamps out of order`); return; }
      actions.push(o);
    } else errors.push(`line ${i + 1}: unknown type`);
  });
  for (const a of actions) if (!runs.has(a.run_id)) errors.push(`action in unknown run ${a.run_id}`);
  return { runs, actions, errors, meta };
}

// Do these runs belong to this game? A stamp decides; without one, the action names do.
export function runsFit(data, game) {
  if (data.meta?.game) return data.meta.game !== game.id ? `made for another game (${data.meta.game})` : data.meta.version && data.meta.version !== game.version ? `made for rules version ${data.meta.version}, this is ${game.version}` : null;
  const ids = new Set(game.actions.map((a) => a.id)), zones = game.zones;
  const known = data.actions.filter((a) => ids.has(a.action) && zones[a.to]).length;
  return data.actions.length && known / data.actions.length < 0.9 ? `only ${Math.round(known / data.actions.length * 100)}% of the rows use this game's actions and zones` : null;
}

export function quantile(sorted, q) {
  if (!sorted.length) return NaN;
  const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

export function summarize(samples, okN = null, attempts = null) {
  const s = [...samples].sort((a, b) => a - b);
  const n = s.length;
  const mean = n ? s.reduce((a, b) => a + b, 0) / n : NaN;
  return {
    n, samples: s, mean,
    median: quantile(s, 0.5), p10: quantile(s, 0.1), p90: quantile(s, 0.9),
    attempts, okN, success: attempts ? okN / attempts : null,
  };
}

export const badge = (n) => (n < 10 ? 'guess' : n < 30 ? 'rough' : 'solid');

// feet of the real route, around the charge station, barriers and the other alliance's zones
export const dist = (game, a, b) => driveDist(game, a, b);

const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function buildLibrary(data, game) {
  const { runs, actions } = data;
  const runOf = (a) => runs.get(a.run_id) || {};
  const checks = { practiceRuns: 0, practiceRows: 0, outliers: [], mismatches: [], bySource: {}, defensePenalty: {} };
  for (const r of runs.values()) {
    checks.bySource[r.source] = (checks.bySource[r.source] || 0) + 1;
    if (r.practice) checks.practiceRuns++;
  }

  // group attempts
  const groups = { sim: new Map(), video: new Map() };
  const push = (m, k, row) => { if (!m.has(k)) m.set(k, []); m.get(k).push(row); };
  const travel = new Map(), defended = new Map();
  for (const a of actions) {
    const run = runOf(a);
    if (run.practice) { checks.practiceRows++; continue; }
    const g = run.source === 'video' ? groups.video : groups.sim;
    push(g, `${a.time_class}|${run.tier}`, a);
    push(g, `${a.time_class}|${run.tier}|${run.archetype}`, a);
    const tr = a.t_arrive - a.t_start;
    if (!a.buzzer && run.source !== 'video' && a.from !== a.to && tr > 0) push(a.defended ? defended : travel, `${pairKey(a.from, a.to)}|${run.tier}`, { t: tr, who: a.run_id });
  }

  // align + execute summaries, outliers held back
  // Times come from first attempts only: a retry (row.retry > 0) re-aligns in place and is quicker,
  // so mixing them in would pull the median down wherever robots miss a lot. Retries still count
  // for success, and their time is learned separately as lib.realign.
  const summarizeGroup = (rows, k, recordOutliers) => {
    const times = rows.map((r) => r.t_end - r.t_arrive);
    const first = (r) => !r.buzzer && !r.retry;
    const med = quantile(times.filter((_, i) => first(rows[i])).sort((x, y) => x - y), 0.5);
    const kept = [], who = [];
    rows.forEach((r, i) => {
      if (!first(r)) return; // a retry, or cut off by the buzzer (counts as an attempt, time incomplete)
      if (med > 0 && times[i] > OUTLIER_X * med) { if (recordOutliers) checks.outliers.push({ key: k, row: r, time: times[i], median: med }); }
      else { kept.push(times[i]); who.push(r.run_id); }
    });
    const ok = rows.filter((r) => r.result === 'ok').length;
    return Object.assign(summarize(kept, ok, rows.filter((r) => !r.buzzer).length), { raw: kept, who }); // buzzer cut-offs say nothing about skill
  };
  const align = {}, video = {};
  for (const [k, rows] of groups.sim) align[k] = summarizeGroup(rows, k, k.split('|').length === 2);
  for (const [k, rows] of groups.video) video[k] = summarizeGroup(rows, k, false);
  // retry time as a share of a first attempt, pooled over every group with enough retries
  const ratios = [];
  for (const [k, rows] of groups.sim) {
    if (k.split('|').length !== 2) continue;
    const re = rows.filter((r) => r.retry && !r.buzzer).map((r) => r.t_end - r.t_arrive).sort((x, y) => x - y);
    if (re.length >= 10 && align[k].median > 0) ratios.push(quantile(re, 0.5) / align[k].median);
  }
  const realign = ratios.length ? quantile(ratios.sort((x, y) => x - y), 0.5) : 1;

  // video vs sim: flag > 25% difference in median time or > 5 points of success
  for (const [k, v] of Object.entries(video)) {
    if (k.split('|').length !== 2 || !align[k] || v.attempts < 5) continue; // too few video attempts to call a mismatch
    const s = align[k];
    const dt = s.median > 0 ? (v.median - s.median) / s.median : 0;
    const ds = (v.success ?? 1) - (s.success ?? 1);
    // a gap in success only counts when it is bigger than luck: three standard errors of the difference, because
    // there are about 30 comparisons and at two a couple would always trip. (+1 and +2 keep 8 for 8 from looking certain)
    const pv = (v.okN + 1) / (v.attempts + 2), ps = (s.okN + 1) / (s.attempts + 2), se = Math.sqrt(pv * (1 - pv) / v.attempts + ps * (1 - ps) / s.attempts);
    // same for time: medians of lognormal times wobble by about 1.25 x spread x sqrt(1/n + 1/m). n counts matches, not
    // tries: every try in one match shares that driver's day
    const runsIn = (x) => new Set(x.who).size;
    const spread = (x) => { const l = x.samples.filter((y) => y > 0).map(Math.log), m = l.reduce((a, b) => a + b, 0) / l.length; return Math.sqrt(l.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, l.length - 1)); };
    const wob = v.n > 1 && s.n > 1 ? 1.25 * spread(s) * Math.sqrt(1 / runsIn(v) + 1 / runsIn(s)) : Infinity;
    if (Math.abs(dt) > Math.max(0.25, 3 * wob) || Math.abs(ds) > Math.max(0.05, 3 * se)) checks.mismatches.push({ key: k, sim: s, video: v, dt, ds });
  }

  // travel by zone pair, plus a fitted speed per tier for pairs nobody drove
  const trav = {};
  for (const [k, ts] of travel) trav[k] = Object.assign(summarize(ts.map((x) => x.t)), { raw: ts.map((x) => x.t), who: ts.map((x) => x.who) });
  const speed = {};
  for (const tier of game.tiers.map((t) => t.id)) {
    const v = [];
    for (const [k, s] of Object.entries(trav)) {
      const [a, b, t] = k.split('|');
      if (t === tier && s.n >= 5 && dist(game, a, b) > 1) v.push(dist(game, a, b) / s.median);
    }
    speed[tier] = v.length ? quantile(v.sort((x, y) => x - y), 0.5) : 8;
  }
  for (const [k, ts] of defended) {
    const [a, b, tier] = k.split('|');
    const base = trav[`${a}|${b}|${tier}`];
    if (!base) continue;
    (checks.defensePenalty[tier] ||= []).push(quantile(ts.map((x) => x.t).sort((x, y) => x - y), 0.5) - base.median);
  }
  for (const t of Object.keys(checks.defensePenalty)) {
    const v = checks.defensePenalty[t].sort((x, y) => x - y);
    checks.defensePenalty[t] = quantile(v, 0.5);
  }

  // per run: how much of teleop the robot wasn't cycling (gaps between rows),
  // its form (how much slower or faster than its tier's medians it ran: driver form and robot
  // together), and when it died if it did; Monte Carlo borrows a whole run's form, idle and death
  const byRun = new Map();
  for (const a of actions) { const r = runOf(a); if (r.practice || r.source !== 'sim3d') continue; push(byRun, a.run_id, a); }
  const runStats = {};
  for (const [id, rows] of byRun) {
    const run = runs.get(id);
    rows.sort((x, y) => x.t_start - y.t_start);
    let gap = 0, logs = 0, k = 0;
    for (let i = 1; i < rows.length; i++) {
      const g = rows[i].t_start - Math.max(game.match.auto, rows[i - 1].t_end);
      if (rows[i].t_start > game.match.auto && g > 0.05) gap += g;
    }
    for (const r of rows) {
      const s = align[`${r.time_class}|${run.tier}`], t = r.t_end - r.t_arrive;
      if (s && !r.retry && !r.buzzer && s.median > 0.2 && t > 0 && t < OUTLIER_X * s.median) { logs += Math.log(t / s.median); k++; }
    }
    // a robot that stalls until the buzzer leaves no more rows: that time is idle too (unless it broke down)
    const last = rows.at(-1), stop = last.time_class && game.actions.find((x) => x.id === last.action)?.type === 'endgame' ? last.t_end : Math.min(game.match.length, run.died_at ?? Infinity);
    if (stop - last.t_end > 0.05) gap += stop - Math.max(game.match.auto, last.t_end);
    const span = stop - game.match.auto;
    (runStats[run.tier] ||= []).push({ id, idle: span > 30 ? Math.min(0.9, gap / span) : null, // too short to say: such a run borrows its level's middle
      form: k ? Math.exp(logs / k) : 1, ...(run.died_at ? { deadAt: run.died_at } : {}), ...(run.no_auto ? { noAuto: true } : {}) });
  }
  const idle = {}, form = {};
  for (const [tier, list] of Object.entries(runStats)) {
    idle[tier] = quantile(list.map((x) => x.idle).filter((x) => x != null).sort((a, b) => a - b), 0.5);
    form[tier] = summarize(list.map((x) => x.form));
  }
  checks.idle = idle;

  // the same tries with each match's own form divided out. A sampled match brings its own form, so drawing from the raw
  // times would count form twice
  const formOf = new Map(Object.values(runStats).flat().map((x) => [x.id, x.form]));
  for (const s of [...Object.values(align), ...Object.values(trav)]) { s.base = s.raw.map((t, i) => t / (formOf.get(s.who[i]) ?? 1)); delete s.raw; delete s.who; }

  // one-shot jobs (balancing) succeed at different rates in auto and at the end, though they share one time
  const once = {};
  for (const a of actions) { const r = runOf(a); if (r.practice || r.source !== 'sim3d' || a.retry || a.buzzer) continue; const o = (once[`${a.action}|${r.tier}`] ||= { n: 0, ok: 0 }); o.n++; if (a.result === 'ok') o.ok++; }

  return { align, video, travel: trav, speed, once, checks, game, idle, form, runStats, realign };
}

// The align+execute summary to use for a time class: the archetype's own row
// when it has enough attempts, else the whole tier.
// Climbs are logged once a match, so a tier may have only a handful: lean the success rate toward the tier's
// rate over all climbs, as if 4 extra attempts had gone that way (beta-binomial shrinkage). 5 for 5 isn't 100%.
const lean = (lib, timeClass, tier, x) => {
  if (!timeClass.startsWith('climb') || !x?.attempts) return x;
  const all = ['climb_low', 'climb_mid', 'climb_high'].map((c) => lib.align[`${c}|${tier}`]).filter((a) => a?.attempts);
  const n = all.reduce((s, a) => s + a.attempts, 0), pool = all.reduce((s, a) => s + a.okN, 0) / n;
  return { ...x, rawSuccess: x.success, success: (x.okN + 4 * pool) / (x.attempts + 4) };
};

// The planner asks for the same few numbers millions of times. A library never changes once built, so remember the answers.
const memo = new WeakMap();
const remember = (lib, key, make) => {
  let m = memo.get(lib); if (!m) memo.set(lib, m = new Map());
  let x = m.get(key); if (x === undefined) m.set(key, x = make());
  return x;
};

export const alignFor = (lib, timeClass, tier, arch) => remember(lib, `a|${timeClass}|${tier}|${arch ?? ''}`, () => findAlign(lib, timeClass, tier, arch));
function findAlign(lib, timeClass, tier, arch) {
  const own = arch && lib.align[`${timeClass}|${tier}|${arch}`];
  if (own && own.attempts >= ARCH_MIN) return { ...lean(lib, timeClass, tier, own), scope: 'archetype' };
  const all = lib.align[`${timeClass}|${tier}`];
  return all?.attempts ? { ...lean(lib, timeClass, tier, all), scope: 'tier' } : null; // no finished attempts = no data, never 'instant and perfect'
}

// No timed tries at this level = we don't know, so plans leave the job out. (Reading it as 0 seconds and 100% would make
// an untested job look like the best one.) Jobs that are only a drive need no tries.
export const known = (lib, action, tier, arch) => action.timeClass === 'drive' || !!alignFor(lib, action.timeClass, tier, arch);

// Success rate of one action. One-shot jobs use their own tries, leaned toward the shared rate as if 6 more tries had
// gone that way (few robots get to the endgame, so a level can have only a handful). The rest use their time class.
export function successFor(lib, action, tier, arch) {
  const o = action.type === 'auto' || action.type === 'endgame' ? lib.once?.[`${action.id}|${tier}`] : null;
  const pooled = alignFor(lib, action.timeClass, tier, arch)?.success ?? 1;
  return o && lib.align[`${action.timeClass}|${tier}`]?.attempts ? (o.ok + 6 * pooled) / (o.n + 6) : pooled;
}

// Median travel seconds between two zones at a tier.
export const travelFor = (lib, a, b, tier) => remember(lib, `t|${a}|${b}|${tier}`, () => findTravel(lib, a, b, tier));
function findTravel(lib, a, b, tier) {
  if (a === b) return { median: 0, n: 0, scope: 'same' };
  const s = lib.travel[`${pairKey(a, b)}|${tier}`];
  if (s && s.n >= 3) return { ...s, scope: 'runs' };
  return { median: dist(lib.game, a, b) / lib.speed[tier], n: 0, scope: 'estimate' };
}
