// The slow sums behind the What if and Alliances pages. They run in background workers so the page never freezes;
// where workers aren't allowed the same jobs run here, one at a time. No page code in this file: it also loads inside a worker.
import { planMatch, monteCarlo, archById, actionById, actionCost, listCycles, missPts, MATCHES, TRIES } from '../shared/model.js';
import { SWEEP, atWall, wallSpeed, teleCycle, timeSplit, breakEven } from '../shared/analysis.js';
import { alignFor, travelFor } from '../shared/stats.js';
import { mcMean } from '../shared/targets.js';
import { simMatches } from '../shared/alliance.js';
import { rng } from '../shared/rng.js';

// the speeds a student can pick: button, words for the sentence, time multiplier (all are in SWEEP)
export const SPEEDS = [['Half speed', 'only half as fast', 2], ['A bit slower', 'a bit slower', 1.4], ['Normal', 'at normal speed', 1], ['A bit faster', 'a bit faster', 0.8], ['Twice as fast', 'twice as fast', 0.5]];
export const LEVELS = [['A', 0.8], ['B', 1], ['C', 1.5], ['D', 2]]; // same levels as the Match page
export const SAVE = 0.2; // "what if this part took 20% less time?"

const sweeps = new WeakMap();
const at = (G, arch, tier, m) => { const p = planMatch(G.game, G.lib, arch, tier, { speed: m }); return { m, total: p.total, filled: p.filled, full: atWall(G.game, archById(G.game, arch), p.filled), cyc: teleCycle(p) }; };
// The planner remembers one strategy per robot and rounded speed, so what runs first matters. The sweep always goes before
// anything else that uses in-between speeds, the way the page has always done it.
function sweepOf(G, arch, tier) {
  let m = sweeps.get(G.lib); if (!m) sweeps.set(G.lib, m = new Map());
  const k = `${arch}|${tier}`; if (!m.has(k)) m.set(k, { id: arch, pts: SWEEP.map((x) => at(G, arch, tier, x)), wall: wallSpeed(G.game, G.lib, arch, tier) });
  return m.get(k);
}

const JOBS = {
  speeds: (G, { arch, tier }) => ({ id: arch, pts: SPEEDS.map(([, , m]) => at(G, arch, tier, m)) }),
  sweep: (G, { arch, tier }) => sweepOf(G, arch, tier),
  sheets: (G, { arch, tier }) => { sweepOf(G, arch, tier); return LEVELS.map(([k, m]) => { const plan = planMatch(G.game, G.lib, arch, tier, { speed: m }); return { k, m, plan, cyc: teleCycle(plan) }; }); },
  limits: (G, { arch, tier }) => { sweepOf(G, arch, tier); return breakEven(G.game, G.lib, tier, arch); },
  scores: (G, { arch, tier }) => monteCarlo(G.game, G.lib, arch, tier, (i) => rng(1000 + i), MATCHES),
  // where the seconds of an average match go, and the points gained when one part takes 20% less time (same draws as the Goals page)
  time: (G, { arch, tier }) => {
    const { game } = G, lib = { ...G.lib }, n = 120, keys = Object.keys(game.timeClasses), k = 1 - SAVE, cut = (list) => ({ scale: Object.fromEntries(list.map((x) => [x, k])) });
    const base = mcMean(game, lib, arch, tier, { n }), calm = { ...lib, idle: { ...lib.idle, [tier]: lib.idle[tier] * k }, runStats: { ...lib.runStats, [tier]: (lib.runStats[tier] || []).map((r) => ({ ...r, idle: r.idle == null ? null : r.idle * k })) } };
    const run = (o, l = lib) => Math.max(0, mcMean(game, l, arch, tier, { n, ...o }) - base);
    return { split: timeSplit(game, lib, planMatch(game, lib, arch, tier)), base, gain: { drive: run(cut(['drive'])), pick: run(cut(keys.filter((x) => x.startsWith('intake')))), place: run(cut(keys.filter((x) => x.startsWith('place')))), charge: run(cut(['balance'])), wait: run({}, calm) } };
  },
  // the prototype tester: the student's time and success against the practice numbers
  test: (G, { arch, tier, key, now, sec, p }) => {
    const n = 200, run = (o) => mcMean(G.game, G.lib, arch, tier, { ...o, n }), opt = (t, pp) => ({ scale: { [key]: t / now.sec }, ...(p != null ? { success: { [key]: pp } } : {}) });
    const base = run({}), pts = run(opt(sec, p)); if (p == null) return { base, pts };
    return { base, pts, fast: Math.max(0, run(opt(sec * 0.8, p)) - pts), sure: p >= 0.995 ? null : Math.max(0, run(opt(sec, Math.min(1, p + 0.1))) - pts) };
  },
  matches: (G, { n, seed, defense }) => simMatches(G.game, G.lib, n, { seed, defense }),
};

// The slowest try that is still worth it depends on how often it works. breakEven() gives the limit at the measured success rate p0;
// this moves it to another success rate with the same formulas.
export function limitAt(game, lib, row, arch, tier, p) {
  const A = actionById(game), can = new Set(archById(game, arch).can), done = (x) => 1 - (1 - x) ** TRIES;
  if (row.id.startsWith('high_vs')) {
    const p0 = alignFor(lib, A.score_high.timeClass, tier, arch).success ?? 1, id = can.has('pickup_dbl') ? 'pickup_dbl' : can.has('pickup_staged') ? 'pickup_staged' : [...can].find((x) => A[x].type === 'pickup');
    const base = actionCost(lib, A[id], 'grid', tier, arch).time + travelFor(lib, A[id].zone, 'grid', tier).median, k = (row.limit * done(p0) / p0 + base) / done(p0);
    return (k * done(p) - base) * p / done(p);
  }
  if (row.id === 'staged') return row.limit * p / (alignFor(lib, 'intake_floor', tier, arch)?.success ?? 1);
  if (row.id === 'engage') { const ok = A.balance_end.points.ok, fail = missPts(A.balance_end), best = listCycles(game, lib, tier, arch).find((c) => c.kind === 'cycle'); return row.limit + (ok - fail) * (p - actionCost(lib, A.balance_end, 'grid', tier, arch).p) / best.pps; }
  return row.limit;
}

// ---------- the crew: a few workers, each with its own copy of the runs ----------
const inWorker = typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope;
if (inWorker) {
  let G;
  globalThis.onmessage = ({ data: d }) => {
    if (d.game) { G = d; return; }
    try { postMessage({ id: d.id, out: JOBS[d.job](G, d.args) }); } catch (e) { postMessage({ id: d.id, err: String(e?.message || e) }); }
  };
  postMessage({ up: true });
}

// ask = crew(); ask.load({ game, lib }); await ask('scores', { arch, tier }). Jobs for one robot always go to the same worker, in order.
export function crew(size = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))) {
  let G = null, next = 0, here = Promise.resolve(); const memo = new Map();
  const lanes = Array.from({ length: size }, () => ({ w: null, state: 'new', jobs: new Map() }));
  // no workers (or one broke): run its jobs on the page, with a breath between them
  const local = (x) => { here = here.then(() => new Promise((r) => setTimeout(r, 0))).then(() => { try { x.ok(JOBS[x.job](G, x.args)); } catch (e) { x.no(e); } }); };
  const send = (L) => { if (!G) return; if (L.state === 'off') { for (const x of L.jobs.values()) local(x); L.jobs.clear(); } else if (L.state === 'up') { if (!L.fed) { L.fed = true; L.w.postMessage(G); } for (const [id, x] of L.jobs) if (!x.sent) { x.sent = true; L.w.postMessage({ id, job: x.job, args: x.args }); } } };
  const boot = (i) => { // one after another, so a small server isn't hit with every file at once
    const L = lanes[i]; if (!L) return; const done = (state) => { const first = L.state === 'new'; L.state = state; send(L); if (first) boot(i + 1); };
    try {
      L.w = new Worker(new URL('./page-whatif.js', import.meta.url), { type: 'module' }); L.w.onerror = (e) => { e.preventDefault?.(); L.w.terminate(); done('off'); };
      L.w.onmessage = ({ data: d }) => { if (d.up) { done('up'); return; } const x = L.jobs.get(d.id); if (!x) return; L.jobs.delete(d.id); if (d.err) x.no(new Error(d.err)); else x.ok(d.out); };
    } catch { done('off'); }
  };
  const ask = (job, args) => {
    const key = job + JSON.stringify(args); if (memo.has(key)) return memo.get(key);
    const i = Math.max(0, G ? G.game.archetypes.findIndex((a) => a.id === args.arch) : 0), L = lanes[i % size], p = new Promise((ok, no) => { L.jobs.set(++next, { job, args, ok, no }); send(L); });
    memo.set(key, p); p.catch(() => memo.delete(key)); return p;
  };
  ask.load = (data) => { G = { game: data.game, lib: data.lib }; lanes.forEach(send); };
  boot(0); return ask;
}
