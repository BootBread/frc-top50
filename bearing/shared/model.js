// Bearing: cycles, points per second, and the greedy match planner.
//
// The strategic design method as code:
//   robot actions -> scoring cycles -> points per second -> match plan.
// Times come from the timing library (stats.js), never from guesses.

import { shareBefore, shareOut } from './path.js';
import { alignFor, travelFor, successFor, known } from './stats.js';

export const actionById = (game) => Object.fromEntries(game.actions.map((a) => [a.id, a]));
export const archById = (game, id) => game.archetypes.find((a) => a.id === id);

const logit = (p) => { const q = Math.min(.999, Math.max(.001, p)); return Math.log(q / (1 - q)); };
export const shiftP = (p, from, to) => (p === from ? to : 1 / (1 + Math.exp(-(logit(p) + logit(to) - logit(from)))));
export const TRIES = 3;
// expected link points per scored cone, discounted for half-finished links (game.links.credit)
export const linkValue = (game) => (game.links ? (game.links.points / game.links.size) * (game.links.credit ?? 1) : 0);
const ONE_TRY = new Set(['auto', 'endgame']); // balance: one attempt, the result sets the points
// does a cone in this row count toward links? (manual 6.4.1: every row)
export const linkRow = (game, node) => !!game.links && (game.links.rows ? game.links.rows.includes(node) : game.links.node === node);
// cones the robot carries at once, never more than the game allows (manual G403: 2)
export const holdOf = (arch, game) => Math.max(1, Math.min(game.carry?.max ?? 3, arch?.hold ?? 1));
// Auto limits: a robot may drive toward the loading zone in auto, but it waits at the
// center line until teleop (G302). from = the zone it leaves, travel in seconds, t = when it leaves.
export function autoWait(game, action, from, t, travel) {
  if (!action.teleopOnly || t >= game.match.auto) return 0;
  const toLine = travel * shareBefore(game, from, action.zone, game.field.length / 2);
  return Math.max(0, game.match.auto - t - toLine);
}
// a pickup that can only feed some scoring actions
export const feeds = (p, s) => !p.onlyTo || p.onlyTo.includes(s.id);

// Expected cost of one action from a zone: travel + align/execute, with failed
// attempts retried (align / p) except for one-shot actions.
export const MATCHES = 200; // sampled matches behind every headline score, so all pages show the same number
export function actionCost(lib, action, from, tier, arch) {
  const tr = travelFor(lib, from, action.zone, tier);
  const al = alignFor(lib, action.timeClass, tier, arch);
  const align = al ? al.mean : 0;
  const pooled = al?.success ?? 1, p = successFor(lib, action, tier, arch);
  const retry = !ONE_TRY.has(action.type) && p > 0;
  // up to TRIES attempts, then the cone is dropped: same rule as the Monte Carlo
  const pDone = retry ? 1 - (1 - p) ** TRIES : 1;
  return {
    travel: tr.median, travelN: tr.n, travelScope: tr.scope,
    align, alignN: al?.n ?? 0, alignScope: al?.scope ?? 'none', p, pooled, pDone,
    time: tr.median + (retry ? align * pDone / p : align),
  };
}

const inAuto = (game, t) => t < game.match.auto;

// Points for an action that finishes at time t, given how many nodes of its
// row are already filled.
export function actionPoints(game, action, t, filled = 0, p = 1) {
  const pts = action.points;
  if (typeof pts === 'number') return pts;
  if (action.type === 'score') {
    let v = inAuto(game, t) ? pts.auto : pts.teleop;
    const L = game.links;
    if (action.link && linkRow(game, action.node) && (filled + 1) % L.size === 0) v += L.points;
    return v;
  }
  return p * pts.ok + (1 - p) * missPts(action); // balance / park: expected points
}
// average points when it goes wrong: `dockedShare` of missed balances still count as docked. The rest are on the floor in
// the community, which pays the park points in the endgame (offPts) and nothing in auto
export const missPts = (a) => a.points.fail * (a.dockedShare ?? 1) + (a.offPts ?? 0) * (1 - (a.dockedShare ?? 1));

// ---------- cycles ----------
// Every pickup -> score loop (back to the pickup), plus single-instance actions.
export function listCycles(game, lib, tier, archId = null) {
  const A = game.actions;
  const can = archId ? new Set(archById(game, archId).can) : null;
  const ok = (a) => known(lib, a, tier, archId) && (!can || can.has(a.id));
  const out = [];
  const pickups = A.filter((a) => a.type === 'pickup' && ok(a));
  const scores = A.filter((a) => a.type === 'score' && ok(a));
  const L = game.links;
  const hold = holdOf(archId ? archById(game, archId) : null, game);
  for (const p of pickups) {
    for (const s of scores) {
      if (!feeds(p, s)) continue;
      // a two-cone robot loads `hold` cones at the pickup, then places them all in one trip
      const k = p.capacity || p.zone === 'lz_floor' ? 1 : hold;
      const toPick = actionCost(lib, p, s.zone, tier, archId);
      const toScore = actionCost(lib, s, p.zone, tier, archId);
      const pickEach = toPick.time - toPick.travel, placeEach = toScore.time - toScore.travel;
      const time = toPick.travel + k * pickEach + toScore.travel + k * placeEach;
      const linkShare = s.link && linkRow(game, s.node) ? linkValue(game) : 0;
      const points = k * (s.points.teleop + linkShare);
      const cap = Math.min(p.capacity ?? Infinity, s.capacity ?? Infinity);
      const xk = k > 1 ? ` ×${k}` : '';
      out.push({
        id: `${p.id}>${s.id}`, kind: 'cycle', phase: 'teleop', pickup: p, score: s, cones: k,
        label: `${shortZone(game, p.zone)} → cone ${s.node}${xk}`,
        steps: [
          { label: `Drive to ${game.zones[p.zone].label.toLowerCase()}`, ...toPick, part: 'travel' },
          { label: p.label + xk, ...toPick, align: k * toPick.align, time: toPick.travel + k * pickEach, part: 'align' },
          { label: 'Drive to the grid', ...toScore, part: 'travel' },
          { label: s.label + xk, ...toScore, align: k * toScore.align, time: toScore.travel + k * placeEach, part: 'align' },
        ],
        actionCount: 2 + 2 * k, time, points,
        pointsNote: `${k > 1 ? `${k} × (` : ''}${s.points.teleop}${linkShare ? ` + ${L.points}/${L.size} link × ${Math.round((L.credit ?? 1) * 100)}%` : ''}${k > 1 ? ')' : ''}`,
        pps: points * toPick.pDone * toScore.pDone / time, repeat: Number.isFinite(cap) ? 'finite' : 'infinite', capacity: cap,
        autoPoints: s.points.auto,
      });
    }
  }
  for (const a of A.filter((x) => (x.type === 'auto' || x.type === 'endgame') && ok(x))) {
    const from = a.type === 'endgame' ? 'grid' : 'start';
    const c = actionCost(lib, a, from, tier, archId);
    const points = actionPoints(game, a, a.type === 'auto' ? 0 : 140, 0, c.p);
    out.push({
      id: a.id, kind: 'single', phase: a.type === 'auto' ? 'auto' : 'endgame', action: a, label: a.label,
      steps: [
        { label: `Drive to ${game.zones[a.zone].label.toLowerCase()}`, ...c, part: 'travel' },
        { label: a.label, ...c, part: 'align' },
      ],
      actionCount: 2, time: c.time, points, pointsNote: typeof a.points === 'number' ? `${a.points}` : `${a.points.ok} × ${pct(c.p)} + ${+missPts(a).toFixed(1)} × ${pct(1 - c.p)}`,
      pps: points / c.time, repeat: 'once', capacity: 1,
    });
  }
  return out.sort((x, y) => y.pps - x.pps);
}

const pct = (p) => `${Math.round(p * 100)}%`;
export const shortZone = (game, z) => ({ staged: 'Staged', lz_floor: 'Floor', dbl_sub: 'Shelf', sgl_sub: 'Chute', grid: 'Grid', charge: 'Charge station', start: 'Start' }[z] || game.zones[z].label);

// ---------- the planner ----------
// Greedy: at every decision run the option with the most points per second
// that still has room, keeping enough time for the endgame.
// opts.random: an rng() for Monte Carlo (sampled times and real failures);
// without it the plan uses expected times and expected points.
const AUTO_CHOICE = new WeakMap();
// tiny local mulberry32 so model.js needs no import for the auto probe
function seeded(a) { return { next() { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; } }; }

export function planMatch(game, lib, archId, tier, opts = {}) {
  const R = opts.random || null;
  const miss = (a) => (R.next() < (a.dockedShare ?? 1) ? a.points.fail : a.offPts ?? 0); // one missed balance in a sampled match
  let deadAt = Infinity, noAuto = false; // a sampled match borrows these from a real run too
  // competency multiplier on every time (1 = as measured). In Monte Carlo each
  // match borrows one real run's form and idle share, so spread is realistic.
  let speed = opts.speed ?? 1;
  let idle = opts.idle ?? lib.idle?.[tier] ?? 0;
  if (R && lib.runStats?.[tier]?.length && opts.borrowRun !== false) {
    const list = lib.runStats[tier], one = list[Math.floor(R.next() * list.length)];
    speed *= one.form; idle = one.idle ?? lib.idle?.[tier] ?? 0; deadAt = one.deadAt ?? Infinity; noAuto = !!one.noAuto;
  }
  const arch = archById(game, archId);
  const can = new Set(arch.can);
  for (const x of opts.without || []) can.delete(x); // opts.without: action ids this robot gives up
  for (const x of game.actions) if (can.has(x.id) && !known(lib, x, tier, archId)) can.delete(x.id); // nobody has timed it at this level
  // auto engage or cones in auto? Plan both (expected values) once and keep the better.
  // Strategy choice: the greedy planner is short-sighted, so it also tries skipping the
  // mid row, the hybrid row and the auto engage (each subset), and keeps whichever
  // scores most on 24 sampled matches. A robot with more abilities can then never
  // score less. Cached per library + robot + settings.
  if (!opts._probe && !opts.fixedStrategy) {
    const optional = ['score_mid', 'score_low', 'balance_auto'].filter((x) => can.has(x) && !(x === 'balance_auto' && opts.forceAutoBalance));
    if (optional.length) {
      // one strategy per robot + tier (+ overall pace): small mechanism tweaks don't re-pick it, so their gains aren't strategy noise
      const key = JSON.stringify([archId, holdOf(arch, game), [...can].sort().join(','), tier, Math.round((opts.speed ?? 1) * 10) / 10, opts.scale?.drive ? Math.round(opts.scale.drive * 10) / 10 : 1, opts.without || [], opts.capacity || {}, opts.forceAutoBalance || false, opts.hold || 0]);
      let cache = AUTO_CHOICE.get(lib); if (!cache) AUTO_CHOICE.set(lib, (cache = new Map()));
      if (!cache.has(key)) {
        const subsets = [[]];
        for (const x of optional) for (const s of [...subsets]) subsets.push([...s, x]);
        // judged with the same crowded-row link credit the cycle ranking uses
        const linkLoss = game.links ? game.links.points * (1 - (game.links.credit ?? 1)) : 0;
        const score = (w) => { let s = 0; for (let i = 0; i < 40; i++) { const r = planMatch(game, lib, archId, tier, { ...opts, scale: opts.scale?.drive ? { drive: opts.scale.drive } : undefined, success: undefined, random: seeded(900 + i), _probe: true, without: [...(opts.without || []), ...w] }); s += r.total - r.links * linkLoss; } return s / 40; };
        let best = [], bestS = score([]);
        for (const w of subsets.slice(1)) { const v = score(w); if (v > bestS + 0.05) { best = w; bestS = v; } }
        cache.set(key, best);
      }
      for (const x of cache.get(key)) can.delete(x);
    }
  }
  const A = actionById(game);
  const END = game.match.length, AUTO = game.match.auto;
  const has = (id) => can.has(id) && A[id];
  const left = {};
  for (const a of game.actions) if (a.capacity) left[a.id] = a.capacity;
  // opts.capacity: an alliance share of a shared piece pool, e.g. { pickup_staged: 2 }
  for (const [id, n] of Object.entries(opts.capacity || {})) left[id] = n;
  const filled = { high: 0, mid: 0, low: 0 };
  const hold = holdOf(opts.hold ? { hold: opts.hold } : arch, game); // opts.hold: try a different cone capacity
  // held: cones on board (every robot starts with one preload)
  let t = 0, pos = 'start', held = 1, mobility = false, autoBalanced = false, total = 0, links = 0;
  const steps = [];

  // opts.scale: per-mechanism multipliers, { drive: travel, <timeClass>: align }
  const sc = opts.scale || {};
  const kT = sc.drive ?? 1, kA = (tc) => sc[tc] ?? 1;
  const cost = (a, from) => {
    const c = actionCost(lib, a, from, tier, archId);
    const travel = c.travel * speed * kT, align = c.align * speed * kA(a.timeClass);
    // opts.success: { <timeClass>: p } overrides the measured success rate
    // (auto and endgame balances share a time class: a what-if moves both by the same amount from where each one is)
    const p = opts.success?.[a.timeClass] == null ? c.p : shiftP(c.p, c.pooled, opts.success[a.timeClass]);
    const retry = !ONE_TRY.has(a.type) && p > 0, pDone = retry ? 1 - (1 - p) ** TRIES : 1;
    return { ...c, travel, align, p, pDone, time: travel + (retry ? align * pDone / p : align) };
  };
  const endAction = has('balance_end') ? A.balance_end : has('park') ? A.park : null;
  const community = game.community?.maxX ?? 16;
  const outside = (z) => game.zones[z].x > community;

  // sample one attempt's times when running Monte Carlo. base = tries with their own match's form taken out, because
  // speed already carries the form this match borrowed
  const sampleAlign = (a) => {
    const al = alignFor(lib, a.timeClass, tier, archId);
    if (!al || !al.samples.length) return 0;
    return al.base[Math.floor(R.next() * al.base.length)] * speed * kA(a.timeClass);
  };
  const sampleTravel = (from, to) => {
    const tr = travelFor(lib, from, to, tier);
    if (tr.samples?.length) return tr.base[Math.floor(R.next() * tr.base.length)] * speed * kT;
    return tr.median * speed * kT;
  };

  // run one action for real (plan mode: expected; MC mode: sampled). Returns {dt, ok, p}
  const run = (a, from, at = t) => {
    const c = cost(a, from);
    if (!R) return { dt: c.time + autoWait(game, a, from, at, c.travel), ok: true, p: c.p, pDone: c.pDone, travel: c.travel };
    let dt = sampleTravel(from, a.zone); const out = a.type === 'pickup' && at < AUTO ? dt * shareOut(game, from, a.zone) : 0; // when the robot is out of the community
    dt += autoWait(game, a, from, at, dt);
    const tries = ONE_TRY.has(a.type) ? 1 : TRIES;
    for (let i = 0; i < tries; i++) {
      dt += sampleAlign(a);
      if (R.next() < c.p) return { dt, ok: true, p: 1, out };
    }
    return { dt, ok: false, p: 0, out };
  };

  // room: free nodes per scoring action (a copy, so a load of cones can be planned ahead)
  const scoreOptions = (from, tStart, room = left, fill = filled, pick = null) => {
    const out = [];
    for (const id of ['score_high', 'score_mid', 'score_low']) {
      if (!has(id) || room[id] <= 0) continue;
      if (pick && !feeds(pick, A[id])) continue;
      const a = A[id], c = cost(a, from);
      // ranking value: expected points, with a cone carrying its share of a link
      const base = actionPoints(game, a, tStart + c.time, fill[a.node]);
      const share = a.link && linkRow(game, a.node) && !inAuto(game, tStart + c.time) ? a.points.teleop + linkValue(game) : base;
      out.push({ a, c, pts: share * c.pDone });
    }
    return out;
  };
  // the best n placements for a load, one cone at a time (each from the grid after the first)
  const loadPlan = (from, tStart, n, pick, only = null) => {
    const room = { ...left }, fill = { ...filled }, seq = [];
    let time = 0, pts = 0, here = from;
    for (let i = 0; i < n; i++) {
      const o = scoreOptions(here, tStart + time, room, fill, pick).filter((x) => !only || x.a.id === only).sort((x, y) => y.pts / y.c.time - x.pts / x.c.time)[0];
      if (!o) break;
      seq.push(o.a); time += o.c.time; pts += o.pts; room[o.a.id]--; fill[o.a.node]++; here = o.a.zone;
    }
    return { seq, time, pts };
  };

  if (noAuto) t = AUTO; // the auto didn't run: still holding the preload when people start driving
  const STOP = Math.min(END, deadAt); // the buzzer, or the moment the robot breaks down
  while (t < STOP) {
    const eNeed = endAction ? cost(endAction, 'grid').time + 3 : 0;
    const options = [];
    if (held > 0) {
      for (const s of scoreOptions(pos, t)) options.push({ seq: [s.a], time: s.c.time, pts: s.pts, label: `Cone ${s.a.node}` });
    } else {
      for (const p of game.actions.filter((x) => x.type === 'pickup' && has(x.id) && (left[x.id] ?? 1) > 0)) {
        const cp = cost(p, pos), pickEach = cp.time - cp.travel;
        const wait = autoWait(game, p, pos, t, cp.travel);
        cp.travel += wait; cp.time += wait;
        // mobility counts once the robot is out of the community, even if the trip ends in teleop
        const out = (cp.travel - wait) * shareOut(game, pos, p.zone);
        const mob = inAuto(game, t + out) && !mobility && has('mobility') && outside(p.zone) ? A.mobility.points : 0;
        const most = p.zone === 'lz_floor' ? 1 : Math.min(hold, left[p.id] ?? Infinity);
        if (most === 1) {
          // one cone: every row it could go to is its own option
          for (const s of scoreOptions(p.zone, t + cp.time, left, filled, p)) {
            options.push({ seq: [p, s.a], time: cp.time + s.c.time, pts: s.pts * cp.pDone + mob, label: `${shortZone(game, p.zone)} → cone ${s.a.node}`, mob });
          }
          continue;
        }
        // a two-cone robot: load 1..hold cones here, then place them all
        for (let n = 1; n <= most; n++) {
          const tPick = cp.travel + n * pickEach;
          // the planner takes the best mix of rows; a student may also send the whole load to one row
          const plans = [null, ...(opts.choices ? ['score_high', 'score_mid', 'score_low'] : [])].map((only) => loadPlan(p.zone, t + tPick, n, p, only)).filter((lp) => lp.seq.length === n);
          if (!plans.length) break;
          for (const lp of plans) {
          const rows = lp.seq.map((a) => a.node).join(', ');
          if (options.some((o) => o.rows === `${p.id}${n}${rows}`)) continue;
          options.push({ rows: `${p.id}${n}${rows}`, seq: [...Array(n).fill(p), ...lp.seq], time: tPick + lp.time, pts: lp.pts * cp.pDone + mob, label: `${shortZone(game, p.zone)}${n > 1 ? ` ×${n}` : ''} → ${n > 1 ? rows : `cone ${rows}`}`, mob });
          }
        }
      }
    }
    if (inAuto(game, t) && has('balance_auto') && !autoBalanced) {
      const cb = cost(A.balance_auto, pos);
      const pb = actionPoints(game, A.balance_auto, t + cb.time, 0, cb.p);
      if (t + cb.time <= AUTO) options.push({ seq: [A.balance_auto], time: cb.time, pts: pb, label: 'Auto balance', endsAuto: true });
      if (!mobility && has('mobility')) {
        const cm = cost(A.mobility, pos), cb2 = cost(A.balance_auto, A.mobility.zone);
        if (t + cm.time + cb2.time <= AUTO) options.push({ seq: [A.mobility, A.balance_auto], time: cm.time + cb2.time, pts: A.mobility.points + pb, label: 'Mobility + auto balance', endsAuto: true });
      }
    }
    // keep room to balance in auto: a cone that would leave too little time is dropped
    if (!opts.choices && inAuto(game, t) && has('balance_auto') && !autoBalanced && options.some((o) => o.endsAuto)) {
      for (let i = options.length - 1; i >= 0; i--) {
        const o = options[i];
        if (o.endsAuto) continue;
        const reserve = cost(A.balance_auto, o.seq.at(-1).zone).time;
        if (t + o.time + reserve > AUTO) options.splice(i, 1);
      }
    }
    // balancing ends the robot's auto, so it costs all the auto time that is left
    for (const o of options) o.cost = o.endsAuto ? Math.max(o.time, AUTO - t) : o.time;
    // teleop cycles also carry the robot's non-cycling time (defense duty, waiting)
    const slack = t >= AUTO && idle > 0 ? 1 / (1 - idle) : 1;
    for (const o of options) if (!o.endsAuto) { o.cost *= slack; o.time *= slack; }
    const fits = options.filter((o) => o.endsAuto || t + o.time + eNeed <= END);
    let best = fits.sort((x, y) => y.pts / y.cost - x.pts / x.cost)[0];
    if (opts.choices) { // a student decides instead (Match page): any trip that ends before the buzzer, or 'end' to go and balance
      const open = options.filter((o) => o.pts > 0 && (o.endsAuto || t + o.time <= END)).sort((x, y) => y.pts / y.cost - x.pts / x.cost), id = opts.choices[steps.length];
      if (id === 'end' || !open.length) break;
      if (id === undefined) return { ask: { options: open.map((o) => ({ id: o.label, label: o.label, time: o.cost, pts: o.pts, seq: o.seq.map((a) => a.id), closes: !o.endsAuto && !!endAction && t + o.time + cost(endAction, 'grid').time > END })), end: endAction ? { id: endAction.id, time: cost(endAction, pos).time, pts: actionPoints(game, endAction, t, 0, cost(endAction, pos).p), fits: t + cost(endAction, pos).time <= END } : null, t }, steps, total, end: t, left: END - t, filled: { ...filled }, links, mobility, arch, tier };
      best = open.find((o) => o.label === id); if (!best) break;
    }
    if (!best || best.pts <= 0) break;

    // execute
    const t0 = t;
    let pts = 0, ok = true, here = pos, pickDone = 1, pickId = null;
    const cones = [];
    const slackNow = t >= AUTO && idle > 0 && !best.endsAuto ? 1 / (1 - idle) : 1;
    for (const a of best.seq) {
      if (a.type === 'score' && held <= 0) continue; // its cone was never picked up
      const r = run(a, here), t1 = t;
      t += r.dt * slackNow; here = a.zone;
      const inTime = !R || t <= AUTO; // auto points only count if the job is done before auto ends
      if (a.type === 'pickup' && best.mob && !mobility && (!R || t1 + r.out <= AUTO)) { pts += best.mob; mobility = true; } // leaving counts even if the pickup then fails
      if (R && t > STOP) { ok = false; break; } // past the buzzer or broken down: it doesn't count
      if (!r.ok) {
        ok = false;
        if (a.type === 'score') { held--; continue; } // dropped this cone, place the rest
        if (a.type === 'pickup') continue; // one cone fewer on board
        if (a.id === 'balance_auto') { autoBalanced = true; if (inTime) pts += miss(a); } // missed, but it may still be docked
        break;
      }
      if (a.type === 'score') {
        const p = actionPoints(game, a, t, filled[a.node]) * (R ? 1 : r.pDone * pickDone); // expected: chance the pickup and place both land
        if (a.link && linkRow(game, a.node) && (filled[a.node] + 1) % game.links.size === 0) links++;
        filled[a.node]++; if (left[a.id] !== undefined) left[a.id]--; pts += p; held--;
        cones.push({ t, node: a.node, pts: p, pick: pickId });
      } else if (a.type === 'pickup') {
        held++; pickId = a.id; if (left[a.id] !== undefined) left[a.id]--; if (!R) pickDone = r.pDone;
      } else if (a.id === 'mobility') { if (inTime) { pts += a.points; mobility = true; } }
      else if (a.id === 'balance_auto') { if (inTime) pts += R ? a.points.ok : actionPoints(game, a, t, 0, r.p); autoBalanced = true; }
    }
    if (held > 0 && best.seq.at(-1).type === 'score') held = 0; // out of time or dropped: nothing left to place
    pos = here;
    if (best.endsAuto) { t = Math.max(t, AUTO); pos = 'charge'; }
    total += pts;
    steps.push({ t0, tLeft: END - t0, dt: t - t0, label: best.label + (ok ? '' : ' (missed)'), pts, total, seq: best.seq.map((a) => a.id), cones, phase: t0 < AUTO ? 'auto' : 'teleop' });
  }

  // endgame
  if (endAction && t < STOP) {
    const c = cost(endAction, pos);
    if (t + c.time <= END) {
      const t0 = t;
      let pts;
      if (R) { const r = run(endAction, pos); t += r.dt; pts = t > STOP ? 0 : r.ok ? endAction.points.ok : miss(endAction); }
      else { t += c.time; pts = actionPoints(game, endAction, t, 0, c.p); }
      total += pts;
      steps.push({ t0, tLeft: END - t0, dt: t - t0, label: endAction.id === 'park' ? 'Park' : 'Endgame balance', pts, total, seq: [endAction.id], phase: 'endgame' });
    }
  }
  return { steps, total, end: t, left: END - t, deadAt: deadAt < END ? deadAt : null, noAuto, filled, links, mobility, arch, tier, idle, speed };
}

// Monte Carlo: n sampled matches -> score list
export function monteCarlo(game, lib, archId, tier, rngFactory, n = 300) {
  const scores = [];
  for (let i = 0; i < n; i++) scores.push(planMatch(game, lib, archId, tier, { random: rngFactory(i + 1) }).total);
  return scores.sort((a, b) => a - b);
}
