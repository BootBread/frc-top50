// BEARing: trips, points per second and the match planner for WCP Hero Heist.
//
// The strategic design method as code:
//   robot actions -> trips (load pieces, deliver them) -> points per second -> match plan.
// Times come from the timing library (stats.js), never from guesses.
//
// Scoring is about state: every district has one ownership meter, signed here so
// positive = toward this robot's squad (-4..4). 2-3 = partial (10 pts), 4 = full (25 pts).
// Points are applied first, then the ownership change (manual, Ownership section).

import { alignFor, travelFor } from './stats.js';

export const actionById = (game) => Object.fromEntries(game.actions.map((a) => [a.id, a]));
export const archById = (game, id) => game.archetypes.find((a) => a.id === id);
export const classOf = (game, arch) => game.classes[arch.class];
export const MATCHES = 200; // sampled matches behind every headline score, so all pages show the same number
export const TRIES = 3; // a panel delivery or pickup is retried up to 3 times; a missed shot loses that bubble
const ONE_TRY = new Set(['auto', 'endgame']);

// ---------- ownership rules ----------
export const ownPts = (game, v) => { const O = game.ownership; return v >= O.fullAt ? O.points.full : v >= O.partialAt ? O.points.partial : 0; };
export const stateName = (game, v) => (v >= game.ownership.fullAt ? 'full' : v >= game.ownership.partialAt ? 'partial' : v <= -game.ownership.partialAt ? 'opponent' : 'neutral');
// a bubble: points from the state before it lands, then +1 toward us (neutral), -1 off the opponent (opponent-owned)
export function bubbleEffect(game, v, auto) {
  const P = game.pieces.bubble.points, W = game.pieces.bubble.ownership, O = game.ownership;
  if (v >= O.partialAt) return { pts: auto ? P.owned.auto : P.owned.teleop, v };
  if (v > -O.partialAt) return { pts: auto ? P.neutral.auto : P.neutral.teleop, v: v < 0 ? Math.min(0, v + W.neutral) : v + W.neutral };
  return { pts: auto ? P.opponentOwned.auto : P.opponentOwned.teleop, v: Math.min(0, v - W.opponentOwned) };
}
// a story panel: +2 toward us on neutral / our partial, -4 off an opponent-owned district (floors at 0)
export function panelEffect(game, v) {
  const O = game.ownership, W = game.pieces.panel.ownership;
  if (v <= -O.partialAt) return { pts: 0, v: Math.min(0, v - W.opponentOwned) };
  return { pts: 0, v: Math.min(O.max, v + (v >= O.fullAt ? W.ownFull : W.neutralOrOwnPartial)) };
}
// Margin value of a district for planning: our ownership points minus theirs, plus a
// potential term for progress that has no points yet (1 of 2 toward partial, 3 of 4
// toward full). Potential-based shaping (Ng, Harada & Russell 1999) changes which
// trip ranks first, never the real points.
const PHI = { 1: 5, 3: 7.5 };
export const shaped = (game, v) => ownPts(game, v) - ownPts(game, -v) + (PHI[v] || 0) - (PHI[-v] || 0);

// ---------- carrying ----------
export function canHold(game, arch, panel, bubble) {
  const c = classOf(game, arch);
  if (panel < 0 || bubble < 0) return false;
  if (panel && bubble) return panel <= c.hold.panel && bubble <= c.hold.bubble;
  const only = c.holdOnly || c.hold;
  return panel <= Math.max(c.hold.panel, only.panel ?? 0) && bubble <= Math.max(c.hold.bubble, only.bubble ?? 0);
}

// ---------- action cost ----------
// Expected cost of one action: travel + align/execute, failed attempts retried
// (align / p) except one-shot actions. Shots are single attempts.
export function actionCost(lib, action, from, to, tier, arch) {
  const tr = travelFor(lib, from, to, tier);
  const al = alignFor(lib, action.timeClass, tier, arch);
  const align = al ? al.mean : 0;
  const p = al?.success ?? 1;
  const retry = !ONE_TRY.has(action.type) && action.id !== 'shoot_bubble' && p > 0;
  const pDone = retry ? 1 - (1 - p) ** TRIES : p;
  return { travel: tr.median, travelN: tr.n, travelScope: tr.scope, align, alignN: al?.n ?? 0, alignScope: al?.scope ?? 'none', p, pDone, time: tr.median + (retry ? tryTime(align, p, lib.realign) : align) };
}
// expected align time with up to TRIES attempts; a retry takes `realign` × a first attempt (learned from the runs)
export const tryTime = (align, p, realign = 1) => { let t = align, miss = 1 - p; for (let i = 1; i < TRIES; i++) { t += align * realign * miss; miss *= 1 - p; } return t; };

// an action nobody has logged at this tier has no known time or success: leave it out of plans
export const hasData = (lib, a, tier, arch) => a.timeClass === 'drive' || !!alignFor(lib, a.timeClass, tier, arch);

export const shortZone = (game, z) => ({ panel_slide: 'Human player', bubble_chute: 'Human player', launch_near: 'Launch (near)', panel_wall: 'Wall panels', bubble_grid: 'Bubble grid', launch_mid: 'Launch (mid)', launch_w: 'Launch (our end)', launch_e: 'Launch (far end)', tower: 'Tower', start: 'Start' }[z] || game.zones[z]?.label || z);
// where a piece is scored from: a panel at the mailbox, a bubble from the nearest launch spot that can aim at it
const gap = (game, a, b) => (a === b ? 0 : Math.hypot(game.zones[a].x - game.zones[b].x, game.zones[a].y - game.zones[b].y));
export const scoreZone = (game, a, d, here) => (a.piece !== 'bubble' ? d.id : d.shootFrom.length === 1 || !here ? d.shootFrom[0] : d.shootFrom.reduce((x, y) => (gap(game, here, y) < gap(game, here, x) ? y : x)));
// can this robot's gripper get a panel into that mailbox? Class height limits (and a shorter robot's own) decide.
export const reachOf = (game, arch) => Math.min(arch.reachIn ?? Infinity, classOf(game, arch).maxHeight);
export const canReach = (game, arch, d) => reachOf(game, arch) >= d.reachIn;
// G19: a class too short to touch a pad 66 in up may only extend to it in the last 20 s
export const climbLock = (game, arch, a) => (a.id !== 'park' && classOf(game, arch).maxHeight < game.climb.padIn ? game.match.length - game.match.endgame : 0);
const scoreAction = (game, A, piece, d) => (piece === 'bubble' ? A.shoot_bubble : d.mailbox === 'top' ? A.deliver_top : A.deliver_slot);

// ---------- the world ----------
// One world per match: ownership by district (absolute: + = blue), auto bonuses
// taken, and the finite piece stacks per squad. A lone robot gets its own world;
// the alliance sim shares one between all six robots.
export function newWorld(game) {
  const s = Object.fromEntries(game.districts.map((d) => [d.id, 0]));
  const left = {};
  for (const side of [1, -1]) left[side] = Object.fromEntries(game.actions.filter((a) => a.capacity).map((a) => [a.id, a.capacity]));
  // human player stock per squad: each entry is the time a piece is ready at the distribution center.
  // It starts with everything not on the field; preloads come out of it, scored pieces come back.
  const hp = {};
  for (const side of [1, -1]) hp[side] = Object.fromEntries(Object.entries(game.pieces).map(([k, p]) => [k, Array(p.perSquad - Object.values(p.onField).reduce((a, b) => a + b, 0)).fill(0)]));
  return { s, bonus: new Set(), left, hp, log: [] };
}

// ---------- trips (the cycle list) ----------
// A trip: load k pieces at one source, then deliver them where they are worth most.
// The list ranks repeatable trips on an empty field, like a cycles table.
export function listCycles(game, lib, tier, archId) {
  const arch = archById(game, archId), A = actionById(game), can = new Set(arch.can.filter((id) => hasData(lib, A[id], tier, archId)));
  const c = classOf(game, arch), out = [];
  for (const p of game.actions.filter((a) => a.type === 'pickup' && can.has(a.id))) {
    const k = Math.max(1, Math.min(p.piece === 'panel' ? (c.holdOnly?.panel ?? c.hold.panel) : (c.holdOnly?.bubble ?? c.hold.bubble), p.capacity ?? Infinity));
    if (!k) continue;
    for (const group of ['uptown', 'downtown', 'west', 'east']) {
      const ds = game.districts.filter((d) => d.group === group && (p.piece === 'bubble' || canReach(game, arch, d)));
      if (!ds.length) continue;
      const sa = scoreAction(game, A, p.piece, ds[0]);
      if (!can.has(sa.id)) continue;
      const toPick = actionCost(lib, p, scoreZone(game, sa, ds[0], p.zone), p.zone, tier, archId);
      const pickEach = toPick.time - toPick.travel;
      // deliver k pieces into neutral districts of this group, the planner's way
      const s = Object.fromEntries(ds.map((d) => [d.id, 0]));
      let here = p.zone, t = toPick.travel + k * pickEach, pts = 0, land = 1;
      const seq = [];
      for (let i = 0; i < k; i++) {
        let best = null;
        for (const d of ds) {
          const z = scoreZone(game, sa, d, here), cc = actionCost(lib, sa, here, z, tier, archId);
          const e = p.piece === 'bubble' ? bubbleEffect(game, s[d.id], false) : panelEffect(game, s[d.id]);
          const gain = e.pts + shaped(game, e.v) - shaped(game, s[d.id]);
          const real = e.pts + ownPts(game, e.v) - ownPts(game, s[d.id]);
          if (!best || gain / cc.time > best.r) best = { d, z, cc, e, real, r: gain / cc.time };
        }
        s[best.d.id] = best.e.v; t += best.cc.time; pts += best.real * best.cc.pDone; land *= 1; here = best.z;
        seq.push(best.d.id);
      }
      const back = travelFor(lib, here, p.zone, tier).median;
      const time = t - toPick.travel + back; // steady state: from the source and back
      const xk = k > 1 ? ` ×${k}` : '';
      out.push({
        id: `${p.id}>${group}`, kind: 'cycle', phase: 'teleop', pickup: p, score: sa, cones: k, group,
        label: `${shortZone(game, p.zone)}${xk} → ${group}`,
        steps: [
          { label: `${p.label}${xk}`, ...toPick, travel: 0, align: k * toPick.align, time: k * pickEach, part: 'align' },
          { label: `Drive to ${group}`, travel: travelFor(lib, p.zone, scoreZone(game, sa, ds[0], p.zone), tier).median, part: 'travel' },
          { label: `${sa.label}${xk} (${seq.join(', ')})`, part: 'align', align: t - toPick.travel - k * pickEach - travelFor(lib, p.zone, scoreZone(game, sa, ds[0], p.zone), tier).median },
          { label: 'Back to the pickup', travel: back, part: 'travel' },
        ],
        actionCount: 2 + 2 * k, time, points: pts, pointsNote: `${k} ${p.piece}${k > 1 ? 's' : ''} into neutral ${group} districts`,
        pps: (pts * toPick.pDone) / time, repeat: p.capacity ? 'finite' : 'infinite', capacity: p.capacity ?? Infinity,
      });
    }
  }
  for (const a of game.actions.filter((x) => (x.type === 'auto' || x.type === 'endgame') && can.has(x.id))) {
    const from = a.type === 'endgame' ? 'launch_mid' : 'start';
    const cc = actionCost(lib, a, from, a.zone, tier, archId);
    const pts = typeof a.points === 'number' ? a.points : cc.p * a.points.ok + (1 - cc.p) * a.points.fail;
    out.push({ id: a.id, kind: 'single', phase: a.type === 'auto' ? 'auto' : 'endgame', action: a, label: a.label,
      steps: [{ label: `Drive to ${game.zones[a.zone].label.toLowerCase()}`, ...cc, part: 'travel' }, { label: a.label, ...cc, part: 'align' }],
      actionCount: 2, time: cc.time, points: pts, pointsNote: typeof a.points === 'number' ? `${a.points}` : `${a.points.ok} × ${Math.round(cc.p * 100)}% + ${a.points.fail} × ${Math.round((1 - cc.p) * 100)}%`,
      pps: pts / Math.max(cc.time, 0.1), repeat: 'once', capacity: 1 });
  }
  return out.sort((x, y) => y.pps - x.pps);
}

// ---------- the planner ----------
// planner() is a generator: it plans and plays one trip per step and yields the
// robot's clock, so the alliance sim can run six robots on one shared clock and each
// decision sees what partners and opponents have done so far.
// opts: random (rng, Monte Carlo), speed, scale {drive, <timeClass>}, success {<timeClass>: p},
//       without [action ids], world, side (+1 blue / -1 red), defend, hold, fixedStrategy.
const STRATEGY = new WeakMap();
function seeded(a) { return { next() { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; } }; }

export function planMatch(game, lib, archId, tier, opts = {}) {
  const g = planner(game, lib, archId, tier, opts);
  let s; do { s = g.next(); } while (!s.done);
  return s.value;
}

// Strategy choice: greedy is short-sighted, so it also tries giving up a few optional
// behaviours and keeps a subset only if it wins on the same 40 seeded matches by more
// than twice the paired standard error AND again on 40 fresh seeds (common random
// numbers, then a confirmation set, so a lucky draw can't pick the strategy).
function chooseStrategy(game, lib, archId, tier, opts, can) {
  const optional = ['pickup_bubble_floor', 'pickup_panel_floor', 'deliver_top', 'shoot_bubble'].filter((x) => can.has(x));
  if (!optional.length) return [];
  const key = JSON.stringify([archId, [...can].sort().join(','), tier, Math.round((opts.speed ?? 1) * 10) / 10, opts.scale?.drive ? Math.round(opts.scale.drive * 10) / 10 : 1, opts.without || [], opts.hold || 0]);
  let cache = STRATEGY.get(lib); if (!cache) STRATEGY.set(lib, (cache = new Map()));
  if (cache.has(key)) return cache.get(key);
  const run = (w, seed0) => Array.from({ length: 40 }, (_, i) => planMatch(game, lib, archId, tier, { ...opts, world: undefined, side: 1, defend: false, success: undefined, scale: opts.scale?.drive ? { drive: opts.scale.drive } : undefined, random: seeded(seed0 + i), fixedStrategy: true, without: [...(opts.without || []), ...w] }).total);
  const subsets = [[]];
  for (const x of optional) for (const s of [...subsets]) if (s.length < 2) subsets.push([...s, x]);
  const base = run([], 900);
  let best = [], bestGain = 0;
  for (const w of subsets.slice(1)) {
    if (w.length === optional.length) continue; // never give up every way to score
    const v = run(w, 900), d = v.map((x, i) => x - base[i]);
    const m = d.reduce((a, b) => a + b, 0) / d.length, sd = Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / (d.length - 1));
    if (m > 2 * sd / Math.sqrt(d.length) && m > bestGain) { best = w; bestGain = m; }
  }
  if (best.length) { // confirm on fresh seeds
    const b2 = run([], 5000), v2 = run(best, 5000);
    if (v2.reduce((a, b) => a + b, 0) <= b2.reduce((a, b) => a + b, 0)) best = [];
  }
  cache.set(key, best);
  return best;
}

export function* planner(game, lib, archId, tier, opts = {}) {
  const R = opts.random || null;
  const arch = archById(game, archId), A = actionById(game);
  const END = game.match.length, AUTO = game.match.auto;
  const side = opts.side ?? 1, mirror = side === 1 ? null : game.mirror;
  const abs = (id) => (mirror ? mirror[id] : id); // our frame -> absolute district id
  const world = opts.world || newWorld(game);
  const left = world.left[side];
  const val = (id) => side * world.s[abs(id)];
  const setVal = (id, v) => { world.s[abs(id)] = side * v; };
  const hp = world.hp[side];
  const giveBack = (piece, at) => { hp[piece].push(at + game.supply.returnSec); hp[piece].sort((a, b) => a - b); };

  // pace: overall multiplier; Monte Carlo borrows one real run's driver form, idle
  // share and (if it died) the time the robot was lost
  let speed = opts.speed ?? 1, idle = opts.idle ?? lib.idle?.[tier] ?? 0, deadAt = Infinity;
  if (R && lib.runStats?.[tier]?.length && opts.borrowRun !== false) {
    const list = lib.runStats[tier], one = list[Math.floor(R.next() * list.length)];
    speed *= one.form; idle = one.idle; if (one.deadAt) deadAt = one.deadAt;
  }
  const can = new Set(arch.can.filter((id) => hasData(lib, A[id], tier, archId)));
  for (const x of opts.without || []) can.delete(x);
  if (!opts.fixedStrategy) for (const x of chooseStrategy(game, lib, archId, tier, opts, can)) can.delete(x);
  const has = (id) => can.has(id) && A[id];
  const sc = opts.scale || {}, kT = sc.drive ?? 1, kA = (tc) => sc[tc] ?? 1;
  const holdArch = opts.hold ? { ...arch, class: arch.class } : arch;

  // Defense slows drives in teleop only (G04: no contact across the center line in auto), half as much on a trip that
  // starts or ends in a protected zone, and not at all on the way to our tower in the last 20 s (G14).
  const safe = (z) => z === 'panel_slide' || z === 'bubble_chute' || game.districts.some((d) => d.id === z && d.group === 'east');
  const kD = (from, to) => { const k = opts.defended ?? 1; return k === 1 || t < AUTO || (to === 'tower' && t >= END - game.match.endgame) ? 1 : safe(from) || safe(to) ? 1 + (k - 1) / 2 : k; };
  const costs = new Map(); // one match's action costs, by action, from, to and how much defense slows the drive
  const cost = (a, from, to) => {
    const k = kD(from, to);
    let byFrom = costs.get(a); if (!byFrom) costs.set(a, byFrom = new Map());
    let byTo = byFrom.get(from); if (!byTo) byFrom.set(from, byTo = new Map());
    const hit = byTo.get(to); if (hit && hit.k === k) return hit.c;
    const c = freshCost(a, from, to, k); byTo.set(to, { k, c });
    return c;
  };
  const freshCost = (a, from, to, k) => {
    const c = actionCost(lib, a, from, to, tier, archId);
    const travel = c.travel * speed * kT * k, align = c.align * speed * kA(a.timeClass);
    const p = opts.success?.[a.timeClass] ?? c.p;
    const retry = !ONE_TRY.has(a.type) && a.id !== 'shoot_bubble' && p > 0, pDone = retry ? 1 - (1 - p) ** TRIES : p;
    return { ...c, travel, align, p, pDone, time: travel + (retry ? tryTime(align, p, lib.realign) : align) };
  };
  const sample = (arr, k) => arr[Math.floor(R.next() * arr.length)] * k;
  const run = (a, from, to) => {
    const c = cost(a, from, to);
    if (!R) return { dt: c.time, ok: true, pDone: c.pDone };
    const tr = travelFor(lib, from, to, tier), al = alignFor(lib, a.timeClass, tier, archId);
    let dt = tr.samples?.length ? sample(tr.samples, speed * kT * kD(from, to)) : c.travel;
    const tries = ONE_TRY.has(a.type) || a.id === 'shoot_bubble' ? 1 : TRIES;
    for (let i = 0; i < tries; i++) {
      dt += (i ? lib.realign ?? 1 : 1) * (al?.samples?.length ? sample(al.samples, speed * kA(a.timeClass)) : c.align);
      if (R.next() < c.p) return { dt, ok: true, pDone: 1 };
    }
    return { dt, ok: false, pDone: 0 };
  };

  const cls = classOf(game, arch);
  const pre = cls.preload || {};
  const held = { panel: has('deliver_slot') || has('deliver_top') ? pre.panel || 0 : 0, bubble: has('shoot_bubble') ? pre.bubble || 0 : 0 };
  for (const k of ['panel', 'bubble']) hp[k].splice(0, held[k]);
  const capOf = (piece) => { let k = 0; while (canHold(game, holdArch, piece === 'panel' ? held.panel + k + 1 : held.panel, piece === 'bubble' ? held.bubble + k + 1 : held.bubble)) k++; return k; };
  let t = 0, pos = 'start', total = 0, leftTower = false;
  const steps = [], scored = { panel: 0, bubble: 0 };
  const endActions = ['climb_high', 'climb_mid', 'climb_low', 'park'].filter(has).map((id) => A[id]);
  const endValue = (a, from) => { const c = cost(a, from, a.zone); const lock = climbLock(game, arch, a);
    if (lock && c.align > END - lock) return { a, c, lock, v: a.points.fail }; // can't finish inside the last 20 s
    return { a, c, lock, v: c.p * a.points.ok + (1 - c.p) * a.points.fail }; };
  const bestEnd = (from) => endActions.map((a) => endValue(a, from)).sort((x, y) => y.v - x.v)[0] || null;

  // greedy delivery of a load, on a copy of the board: each next piece goes where it
  // adds the most shaped margin per second
  const deliveries = (from, tStart, load) => {
    const s = {}, seq = [];
    for (const d of game.districts) s[d.id] = val(d.id);
    let here = from, time = 0, gain = 0;
    const n = { ...load };
    while (n.panel + n.bubble > 0) {
      let best = null;
      for (const piece of ['panel', 'bubble']) {
        if (!n[piece]) continue;
        for (const d of game.districts) {
          const a = scoreAction(game, A, piece, d);
          if (!has(a.id) || (piece === 'panel' && !canReach(game, arch, d))) continue;
          const z = scoreZone(game, a, d, here), c = cost(a, here, z);
          const e = piece === 'bubble' ? bubbleEffect(game, s[d.id], tStart + time + c.time < AUTO) : panelEffect(game, s[d.id]);
          const g = (e.pts + shaped(game, e.v) - shaped(game, s[d.id])) * c.pDone;
          if (g <= 0) continue;
          if (!best || g / c.time > best.g / best.c.time) best = { piece, d, a, z, c, e, g };
        }
      }
      if (!best) break;
      seq.push(best); s[best.d.id] = best.e.v; n[best.piece]--; time += best.c.time; gain += best.g; here = best.z;
    }
    return { seq, time, gain, end: here };
  };

  while (t < END && t < deadAt) {
    const endNeed = (() => { const b = bestEnd(pos); return b ? b.c.time + 2 : 0; })();
    const options = [];
    const slack = t >= AUTO && idle > 0 ? 1 / (1 - idle) : 1;
    // deliver what we hold
    if (held.panel + held.bubble > 0) {
      const dv = deliveries(pos, t, held);
      if (dv.seq.length) options.push({ load: null, dv, time: dv.time, gain: dv.gain, label: deliverLabel(dv) });
    }
    // or load more first (top up at one source, then deliver everything)
    if (!opts.defend || t < AUTO) {
      for (const p of game.actions.filter((a) => a.type === 'pickup' && has(a.id) && (left[a.id] ?? 1) > 0)) {
        const stock = p.supply === 'hp' ? hp[p.piece] : null;
        const most = Math.min(capOf(p.piece), left[p.id] ?? Infinity, stock?.length ?? Infinity);
        if (most <= 0) continue;
        const cp = cost(p, pos, p.zone), each = cp.time - cp.travel;
        for (let k = 1; k <= most; k++) {
          const load = { ...held, [p.piece]: held[p.piece] + k };
          let tLoad = cp.travel + k * each;
          if (stock) tLoad = Math.max(tLoad, stock[k - 1] - t + each); // wait for the human player to have it
          const dv = deliveries(p.zone, t + tLoad, load);
          if (!dv.seq.length) break;
          options.push({ load: { p, k, cp }, dv, time: tLoad + dv.time, gain: dv.gain * cp.pDone, label: `${shortZone(game, p.zone)}${k > 1 ? ` ×${k}` : ''} → ${deliverLabel(dv)}` });
        }
      }
    }
    for (const o of options) o.time *= slack;
    const fits = options.filter((o) => t + o.time + endNeed <= END);
    const best = fits.sort((x, y) => y.gain / y.time - x.gain / x.time)[0];
    if (!best || best.gain <= 0) break;

    // play the trip
    const t0 = t; let pts = 0, here = pos, ok = true, pickDone = 1;
    const events = [];
    // out of the tower zone = across the line before auto ends, not a finished action (T01.4); a robot length takes about a second
    const step = (a, to) => { if (!leftTower && to !== 'start' && to !== 'tower' && t < AUTO - 1 && t < deadAt) leftTower = true; const r = run(a, here, to); t += r.dt * slack; here = to; return r; };
    if (best.load) {
      for (let i = 0; i < best.load.k; i++) {
        if (best.load.p.supply === 'hp') {
          if (!hp[best.load.p.piece].length) break; // a partner took the last one
          const ready = hp[best.load.p.piece].shift(), there = t + (here === best.load.p.zone ? 0 : best.load.cp.travel);
          if (ready > there) t += ready - there;
        }
        const r = step(best.load.p, best.load.p.zone);
        if (R && t > deadAt) break;
        if (r.ok) { held[best.load.p.piece]++; if (left[best.load.p.id] !== undefined) left[best.load.p.id]--; if (!R) pickDone = r.pDone; }
        else { ok = false; if (best.load.p.supply === 'hp') hp[best.load.p.piece].unshift(t); }
      }
    }
    // deliver: re-plan the order with what is actually on board, then play it
    const dv = deliveries(here, t, held);
    for (const x of dv.seq) {
      if (!held[x.piece]) continue;
      if (R && (t > END || t > deadAt)) break;
      const r = step(x.a, x.z);
      if (R && (t > END || t > deadAt)) { ok = false; break; } // past the buzzer (or broken): doesn't count
      held[x.piece]--;
      if (!r.ok) { // a missed shot rolls back to midfield; a dropped panel is out of play
        ok = false; if (x.piece === 'bubble' && left.pickup_bubble_floor !== undefined) left.pickup_bubble_floor++;
        continue;
      }
      giveBack(x.piece, t);
      const before = val(x.d.id);
      const e = x.piece === 'bubble' ? bubbleEffect(game, before, t < AUTO) : panelEffect(game, before);
      setVal(x.d.id, e.v);
      let gain = e.pts + ownPts(game, e.v) - ownPts(game, before);
      const bonusKey = `${side}|${abs(x.d.id)}`;
      if (t < AUTO && e.v >= game.ownership.fullAt && !world.bonus.has(bonusKey)) { world.bonus.add(bonusKey); gain += game.ownership.autoFullBonus; }
      const w = R ? 1 : r.pDone * pickDone; // plan mode: expected points
      pts += gain * w; total += e.pts * w + (gain - e.pts) * w; scored[x.piece]++;
      events.push({ t, piece: x.piece, district: x.d.id, before, after: e.v, pts: e.pts, own: gain - e.pts });
      world.log.push({ t, side, piece: x.piece, district: abs(x.d.id), before: side * before, after: side * e.v });
    }
    pos = here;
    steps.push({ t0, tLeft: END - t0, dt: t - t0, label: best.label + (ok ? '' : ' (missed)'), pts, total, seq: [...(best.load ? Array(best.load.k).fill(best.load.p.id) : []), ...dv.seq.map((x) => x.a.id)], events, phase: t0 < AUTO ? 'auto' : 'teleop' });
    yield t;
  }

  // endgame
  let endPts = 0;
  const b = t < deadAt ? bestEnd(pos) : null;
  if (b && t + b.c.time <= END) {
    const t0 = t;
    if (R) { const r = run(b.a, pos, b.a.zone); t = Math.max(t + r.dt, b.lock + r.dt - b.c.travel); endPts = r.ok && t <= END ? b.a.points.ok : b.a.points.fail; }
    else { t = Math.max(t + b.c.time, b.lock + b.c.align); endPts = b.v; }
    total += endPts;
    steps.push({ t0, tLeft: END - t0, dt: t - t0, label: b.a.label, pts: endPts, total, seq: [b.a.id], events: [], phase: 'endgame' });
    yield t;
  }
  const board = Object.fromEntries(game.districts.map((d) => [d.id, val(d.id)]));
  const owned = { partial: 0, full: 0 };
  for (const v of Object.values(board)) { if (v >= game.ownership.fullAt) owned.full++; else if (v >= game.ownership.partialAt) owned.partial++; }
  return { steps, total, end: t, left: END - t, board, owned, scored, endPts, endAction: b?.a.id ?? null, leftTower, arch, tier, idle, speed, deadAt: Number.isFinite(deadAt) ? deadAt : null };

  function deliverLabel(dv) {
    const by = {};
    for (const x of dv.seq) { const k = `${x.piece === 'panel' ? 'panel' : 'bubble'}`; (by[k] ||= []).push(x.d.id); }
    return Object.entries(by).map(([k, ids]) => `${ids.length} ${k}${ids.length > 1 ? 's' : ''} → ${[...new Set(ids)].join(' ')}`).join(', ');
  }
}

// Monte Carlo: n sampled matches -> score list (each match uses its own seed: reproducible)
export function monteCarlo(game, lib, archId, tier, rngFactory, n = 300) {
  const scores = [];
  for (let i = 0; i < n; i++) scores.push(planMatch(game, lib, archId, tier, { random: rngFactory(i + 1) }).total);
  return scores.sort((a, b) => a - b);
}
