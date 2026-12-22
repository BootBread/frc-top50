// BEARing: 3v3 squad sim (WCP Hero Heist) and the game hole report.
//
// All six robots play on ONE shared clock and ONE shared board. Each robot's planner
// is a generator that plays one trip and yields its clock; the sim always advances the
// robot that is furthest behind, so every decision sees what partners and opponents
// have done up to that moment. Red and blue fight over the same 20 districts: a blue
// panel can knock a red district back to neutral. (A trip's pieces land when the trip
// is decided, a few seconds early; that look-ahead is small next to a 10-20 s trip.)
import { planner, newWorld, ownPts } from './model.js';
import { rng } from './rng.js';

// rough event mix: most robots are near the mean, a few are at the top
export const TIER_MIX = { '+2σ': 0.06, '+1σ': 0.24, mean: 0.45, '-1σ': 0.25 };
export const DEFENSE_SLOW = 1.3; // open-field drive time × this for a squad being defended (teleop only, protected zones respected)

const tierRank = (game, t) => game.tiers.length - 1 - game.tiers.findIndex((x) => x.id === t);
function pickRobot(game, R) {
  const arch = game.archetypes[Math.floor(R.next() * game.archetypes.length)].id;
  let x = R.next(), tier = game.tiers.at(-1).id;
  for (const t of game.tiers) { const w = TIER_MIX[t.id] ?? 0; if (x < w) { tier = t.id; break; } x -= w; }
  return { arch, tier };
}

// One match. blue / red: [{arch, tier, defend}]. Returns per-squad results.
export function playMatch(game, lib, blue, red, R) {
  const world = newWorld(game);
  const squads = [{ side: 1, robots: blue }, { side: -1, robots: red }];
  const runners = [];
  for (const sq of squads) {
    const defended = squads.find((o) => o !== sq).robots.some((r) => r.defend);
    sq.robots.forEach((r, i) => {
      const gen = planner(game, lib, r.arch, r.tier, { random: R, world, side: sq.side, defend: r.defend, defended: defended ? DEFENSE_SLOW : undefined });
      runners.push({ sq, r, i, gen, t: 0, done: false, plan: null });
    });
  }
  // shared clock: step the robot that is furthest behind
  for (;;) {
    const live = runners.filter((x) => !x.done);
    if (!live.length) break;
    const x = live.reduce((a, b) => (b.t < a.t ? b : a));
    const s = x.gen.next();
    if (s.done) { x.done = true; x.plan = s.value; } else x.t = s.value;
  }
  const out = {};
  for (const sq of squads) {
    const mine = runners.filter((x) => x.sq === sq), plans = mine.map((x) => x.plan);
    const key = sq.side === 1 ? 'b' : 'r';
    let bubblePts = 0, autoPts = 0, panels = 0, bubbles = 0, flips = 0;
    for (const p of plans) for (const s of p.steps) for (const e of s.events) {
      bubblePts += e.pts; if (e.t < game.match.auto) autoPts += e.pts;
      if (e.piece === 'panel') panels++; else bubbles++;
      if (e.before <= -game.ownership.partialAt && e.after > e.before) flips++;
    }
    // ownership at the end, and the most districts ever held (ranking point: "throughout the match")
    let ownership = 0, partial = 0, full = 0;
    for (const d of game.districts) { const v = sq.side * world.s[d.id]; ownership += ownPts(game, v); if (v >= game.ownership.fullAt) full++; else if (v >= game.ownership.partialAt) partial++; }
    const everPartial = new Set(), everFull = new Set();
    for (const e of world.log) { const v = sq.side * e.after; if (v >= game.ownership.partialAt) everPartial.add(e.district); if (v >= game.ownership.fullAt) everFull.add(e.district); }
    const autoBonus = [...world.bonus].filter((k) => k.startsWith(`${sq.side}|`)).length * game.ownership.autoFullBonus;
    const endPts = plans.reduce((s, p) => s + p.endPts, 0);
    const climbs = { high: 0, mid: 0, low: 0, park: 0 };
    for (const p of plans) if (p.endAction && p.endPts > 0) climbs[{ climb_high: 'high', climb_mid: 'mid', climb_low: 'low', park: 'park' }[p.endAction]]++;
    out[key] = {
      score: bubblePts + autoBonus + ownership + endPts,
      bubblePts, autoPts: autoPts + autoBonus, autoBonus, ownership, endPts, panels, bubbles, flips, partial, full,
      everPartial: everPartial.size, everFull: everFull.size, ...climbs,
      allLeave: plans.every((p) => p.leftTower) ? 1 : 0,
      defense: sq.robots.some((r) => r.defend) ? 1 : 0,
      best: Math.max(...sq.robots.map((r) => tierRank(game, r.tier))), worst: Math.min(...sq.robots.map((r) => tierRank(game, r.tier))),
      robots: sq.robots.map((r, i) => ({ ...r, total: plans[i].total, end: plans[i].endAction })),
    };
  }
  for (const [me, them] of [['b', 'r'], ['r', 'b']]) {
    const a = out[me], o = out[them], RP = game.rp;
    a.win = a.score > o.score ? 1 : 0;
    a.rpDistricts = a.everPartial >= RP.districts.partial || a.everFull >= RP.districts.full ? 1 : 0;
    a.rpTower = a.endPts >= RP.tower.points ? 1 : 0;
    a.rp = (a.score > o.score ? RP.win : a.score === o.score ? RP.tie : 0) + a.allLeave * RP.allLeaveAuto + a.rpDistricts * RP.districts.rp + a.rpTower * RP.tower.rp;
  }
  return { board: { ...world.s }, ...out };
}

// n random matches. opts.defense: chance a squad sends its weakest robot to defend
export function simMatches(game, lib, n = 300, { seed = 77, defense = 0.3 } = {}) {
  const R = rng(seed), list = [];
  for (let i = 0; i < n; i++) {
    const blue = [0, 1, 2].map(() => pickRobot(game, R)), red = [0, 1, 2].map(() => pickRobot(game, R));
    const weakest = (al) => al.reduce((w, r, j) => (tierRank(game, r.tier) < tierRank(game, al[w].tier) ? j : w), 0);
    if (R.next() < defense) blue[weakest(blue)].defend = true;
    if (R.next() < defense) red[weakest(red)].defend = true;
    const m = playMatch(game, lib, blue, red, R);
    list.push({ blue, red, b: m.b, r: m.r, board: m.board });
  }
  return list;
}

// features a squad can "control"; group: how the page sorts them
export const FEATURES = [
  { key: 'autoPts', label: 'Auto points (incl. full-ownership bonus)', group: 'Phase' },
  { key: 'allLeave', label: 'All three left the tower zone in auto', group: 'Phase' },
  { key: 'bubbles', label: 'Speech bubbles scored', group: 'Pieces' },
  { key: 'panels', label: 'Story panels delivered', group: 'Pieces' },
  { key: 'bubblePts', label: 'Bubble points', group: 'Pieces' },
  { key: 'full', label: 'Districts fully owned at the end', group: 'Ownership' },
  { key: 'partial', label: 'Districts partly owned at the end', group: 'Ownership' },
  { key: 'ownership', label: 'Ownership points at the end', group: 'Ownership' },
  { key: 'flips', label: 'Opponent districts knocked back', group: 'Ownership' },
  { key: 'high', label: 'High climbs', group: 'Tower' },
  { key: 'mid', label: 'Medium climbs', group: 'Tower' },
  { key: 'endPts', label: 'Tower points', group: 'Tower' },
  { key: 'defense', label: 'Played defense', group: 'Strategy' },
  { key: 'best', label: "Best robot's tier", group: 'Squad' },
  { key: 'worst', label: "Weakest robot's tier", group: 'Squad' },
];

// for each feature: how often the squad ahead on it wins
export function holeReport(matches) {
  const decided = matches.filter((m) => m.r.score !== m.b.score);
  const rows = FEATURES.map((f) => {
    let ahead = 0, aheadWins = 0, wSum = 0, lSum = 0;
    for (const m of decided) {
      const [w, l] = m.r.score > m.b.score ? [m.r, m.b] : [m.b, m.r];
      const vw = w[f.key], vl = l[f.key];
      wSum += vw; lSum += vl;
      if (vw === vl) continue;
      ahead++;
      if (f.lowerBetter ? vw < vl : vw > vl) aheadWins++;
    }
    return { f, winPct: ahead ? aheadWins / ahead : NaN, decides: ahead / decided.length, winAvg: wSum / decided.length, loseAvg: lSum / decided.length };
  });
  return { rows: rows.sort((a, b) => (b.winPct || 0) - (a.winPct || 0)), decided: decided.length, ties: matches.length - decided.length };
}

// the board: how often each district ends partly / fully owned by either squad, and contested
export function districtReport(game, matches) {
  return game.districts.map((d) => {
    let own = 0, full = 0, neutral = 0;
    for (const m of matches) { const v = Math.abs(m.board[d.id]); if (v >= game.ownership.fullAt) full++; else if (v >= game.ownership.partialAt) own++; else neutral++; }
    const n = matches.length;
    return { id: d.id, group: d.group, partial: own / n, full: full / n, neutral: neutral / n };
  });
}

// ranking-point odds across the matches
export function rpReport(matches) {
  const all = matches.flatMap((m) => [m.b, m.r]), n = all.length, avg = (k) => all.reduce((s, a) => s + a[k], 0) / n;
  return { allLeave: avg('allLeave'), districts: avg('rpDistricts'), tower: avg('rpTower'), rp: avg('rp') };
}

export const scores = (matches) => matches.flatMap((m) => [m.r.score, m.b.score]);
