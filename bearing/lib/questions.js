// The check-yourself questions, three or four for each of the six steps. rule: the receipt (data/rules-2023.json) the student has to look up. Every number comes from the engine or is drawn fresh, so answers can't go stale or be memorized.
// make(ctx, R) returns { q, pic, options: [{ t, ok, why }], because } or null when the question has no clear answer for this robot and level.
// Rules: exactly one right option; every wrong option is a mistake people really make, and `why` names that mistake; `because` shows the arithmetic.
import { planMatch, monteCarlo, listCycles, actionCost, actionPoints, archById, MATCHES } from '../shared/model.js';
import { sensitivity, measured, mcMean, MECHS } from '../shared/targets.js';
import { rng } from '../shared/rng.js';
import { esc, f1 } from './ui.js';
import { tierWord, nodeGrid } from './viz.js';
import { parts, endless, earns, tripName } from './page-cycles.js';
import { partName } from './page-goals.js';

const memo = {}, keep = (k, fn) => (memo[k] ??= fn());
export function context({ game, lib, tier, arch, worlds }) {
  const T = (id) => game.tiers.find((t) => t.id === id), key = (...a) => a.join('|');
  return {
    game, lib, tier, arch, worlds, A: archById(game, arch), act: Object.fromEntries(game.actions.map((a) => [a.id, a])), name: (id) => esc(archById(game, id).name), level: (id) => tierWord(T(id)),
    middle: (a, t) => keep(key('mid', a, t), () => monteCarlo(game, lib, a, t, (i) => rng(1000 + i), MATCHES)[MATCHES / 2]),
    ranked(t) { return game.archetypes.map((a) => ({ id: a.id, v: this.middle(a.id, t) })).sort((x, y) => y.v - x.v); },
    trip: (a, t) => listCycles(game, lib, t, a).filter(endless).sort((x, y) => y.pps - x.pps)[0],
    sens: (a, t) => keep(key('sens', a, t), () => sensitivity(game, lib, a, t)),
  };
}
const between = (R, a, b) => a + Math.floor(R.next() * (b - a + 1)), pt = (n) => `${n} point${n === 1 ? '' : 's'}`, lower = (s) => s[0].toLowerCase() + s.slice(1);

export const QUESTIONS = [
  // ---------- 1 Cycles ----------
  { id: 'rate', page: 'cycles.html', make(c, R) {
    const p = [c.act.score_high.points.teleop, c.act.score_mid.points.teleop], T = 120; let t, n, w;
    for (let k = 0; k < 60; k++) { const quick = R.next() < .5, a = between(R, 15, 24); t = [a, Math.round(a * p[1] / p[0] * (quick ? .76 : 1.3))]; n = t.map((x) => Math.floor(T / x)); const v = n.map((x, i) => x * p[i]); w = v[0] > v[1] ? 0 : 1; if (t[1] < t[0] && Math.abs(v[0] - v[1]) >= 5 && w === (p[0] / t[0] > p[1] / t[1] ? 0 : 1)) break; }
    return { q: `A high cone takes ${t[0]} s and earns ${p[0]}. A middle cone takes ${t[1]} s and earns ${p[1]}. We have two minutes. Which do we run?`, fixed: true,
      options: [{ t: 'High every time', ok: w === 0, why: 'It pays more per cone, but fewer trips fit.' }, { t: 'Middle every time', ok: w === 1, why: 'It is quicker, but not quick enough to make up for the smaller score.' }, { t: 'No difference', why: 'Work out points per second for each one. They are not equal.' }],
      because: `In 120 seconds: ${n[0]} high cones make ${n[0] * p[0]} points, ${n[1]} middle cones make ${n[1] * p[1]}. Points per second decides, not points per cone.` };
  } },
  { id: 'last', page: 'cycles.html', make(c) {
    const a = c.A.can.includes('balance_end') ? c.arch : 'high_balance', bal = c.act.balance_end, b = actionCost(c.lib, bal, 'grid', c.tier, a), trip = c.trip(a, c.tier), T = Math.round(trip.time), B = Math.round(b.time), left = Math.max(T, B) + 3, vb = actionPoints(c.game, bal, 140, 0, b.p), vt = earns(trip); if (Math.abs(vb - vt) < .7 || left >= T + B) return null;
    return { q: `${left} seconds left. One more trip takes ${T} s. Balancing takes ${B} s and works ${Math.round(b.p * 10)} times out of 10. What do we do?`, fixed: true,
      options: [{ t: 'One more trip', ok: vt > vb, why: `The cone trip is worth about ${f1(vt)} points here. The balance is worth more, even counting the misses.` }, { t: 'Go and balance', ok: vb > vt, why: 'The balance pays more when it works, but the misses pull it below the trip.' }, { t: 'The trip, then balance', why: `That needs ${T + B} seconds. There are ${left}.` }],
      because: `The trip is worth about ${f1(vt)} points. The balance pays ${bal.points.ok} when it works, and we count most misses as nothing, so it is worth about ${f1(vb)}.` };
  } },
  { id: 'faster', page: 'cycles.html', make(c) {
    const trip = c.trip(c.arch, c.tier), P = parts(trip), v = { Driving: P[0].v + P[2].v, Grabbing: P[1].v, Placing: P[3].v }, s = Object.entries(v).sort((x, y) => y[1] - x[1]); if (s[0][1] < s[1][1] * 1.12) return null;
    const why = { Driving: 'Driving feels slow, so it gets the blame. On this trip it is not the biggest part.', Grabbing: 'A better intake is worth having, but grabbing is a small slice of this trip.', Placing: 'Lining up takes patience, but it is not the biggest slice of this trip.' };
    return { q: `Our best trip (${esc(lower(tripName(c.game, trip, { cones: false })))}) takes ${Math.round(trip.time)} seconds. We can make one part 20% faster. Which one saves the most time?`, fixed: true,
      options: Object.keys(v).map((k) => ({ t: k, ok: k === s[0][0], why: why[k] })),
      because: `${s.map(([k, x]) => `${k} takes ${f1(x)} s, so 20% saves ${f1(x * .2)} s`).join('. ')}. Work on the biggest slice first.` };
  } },
  { id: 'spoil', page: 'cycles.html', rule: 'level', make(c) {
    const p = c.act.balance_end.points;
    return { q: 'The match ends. We are all the way on the charge station, and it is level. A partner is halfway on, with wheels on the floor. What does our robot earn? Look it up on page 47 of the manual.', fixed: true,
      options: [{ t: pt(p.ok), why: 'Level is half of the rule. Read what it says about the other robots touching it.' }, { t: pt(p.fail), ok: true }, { t: '0 points', why: 'We are still all the way on, and that pays something.' }],
      because: `To count as engaged, the station has to be level and every robot of ours touching it has to be all the way on. The partner is not, so we are only docked: ${p.fail}, not ${p.ok}. Agree before the match who goes on and who stays clear.` };
  } },
  // ---------- 2 Match ----------
  { id: 'fit', page: 'timeline.html', make(c, R) {
    const D = c.game.match.length - c.game.match.auto; let t, keepS, n, naive; do { t = between(R, 16, 27); keepS = between(R, 12, 16); n = Math.floor((D - keepS) / t); naive = Math.floor(D / t); } while (n === naive);
    return { q: `People drive for ${D} seconds. A trip takes ${t} s. We keep ${keepS} s at the end to balance. How many full trips fit?`, fixed: true,
      options: [{ t: String(n - 1), why: 'There is time for one more.' }, { t: String(n), ok: true }, { t: String(naive), why: 'That uses the seconds we saved for the balance.' }],
      because: `${D} − ${keepS} = ${D - keepS} seconds for trips. ${D - keepS} ÷ ${t} = ${((D - keepS) / t).toFixed(1)}, and part of a trip scores nothing. So ${n}.` };
  } },
  { id: 'middle', page: 'timeline.html', make(c, R) {
    const m = between(R, 48, 66), s = [m - between(R, 5, 8), m - between(R, 1, 3), m + between(R, 1, 3), m + between(R, 5, 9)], dud = between(R, 6, 12), all = [s[2], dud, m, s[3], s[0]].map((v) => v), sorted = [...all].sort((x, y) => x - y), mid = sorted[2], avg = Math.round(all.reduce((x, y) => x + y, 0) / 5), top = sorted[4];
    return { q: `Our last five scores: ${all.join(', ')}. In one of them the robot broke. What should we expect from a normal match?`, fixed: true,
      options: [{ t: `About ${avg}`, why: 'That is the average. One breakdown drags it down to a score we never got close to.' }, { t: `About ${mid}`, ok: true }, { t: `About ${top}`, why: 'That is our best day. Half the plan would go wrong on a normal one.' }],
      because: `In order: ${sorted.join(', ')}. The middle one is ${mid}. Then treat the breakdown as its own problem: how often does it happen, and what broke?` };
  } },
  { id: 'link', page: 'timeline.html', make(c) {
    const M = c.act.score_mid.points.teleop, Lo = c.act.score_low.points.teleop, L = c.game.links.points;
    return { q: 'The high row is full and we are holding a cone. Where does it go?', pic: nodeGrid({ high: c.game.links.size * 3, mid: 2, low: 0 }), fixed: true,
      options: [{ t: 'Middle row', ok: true }, { t: 'Low row, it is quicker', why: `Quicker, but it earns ${Lo} points. Look at what is already in the middle row.` }, { t: 'Either one', why: 'One of them finishes a link.' }],
      because: `It is the third in a row, so it finishes a link: ${M} + ${L} = ${M + L} points. The low row pays ${Lo}.` };
  } },
  { id: 'cross', page: 'timeline.html', rule: 'side', make(c, R) {
    const T = c.game.match.auto, a = between(R, 3, 6), b = between(R, 3, 6), k = between(R, 2, 4);
    return { q: `In auto we leave our grid at ${a} s. The center line is ${b} s away, and the shelf is ${k} s past it. When can we be at the shelf? Look up page 60 of the manual.`, fixed: true,
      options: [{ t: `${a + b + k} s`, why: `That crosses the center line at ${a + b} s, while auto is still running. It is a foul.` }, { t: `${T + k} s`, ok: true }, { t: `${T + b + k} s`, why: 'We don’t have to wait at our grid. Drive up to the line during auto and wait there.' }],
      because: `We reach the line at ${a} + ${b} = ${a + b} s and wait there until auto ends at ${T} s. Then ${k} s more: ${T + k} s. The planner does the same.` };
  } },
  // ---------- 3 Robots ----------
  { id: 'level', page: 'archetypes.html', make(c, R) {
    const here = c.ranked(c.tier), win = here[0].id, others = c.game.tiers.filter((t) => t.id !== c.tier).map((t) => ({ t: t.id, r: c.ranked(t.id) })).filter((x) => x.r[0].id !== win && Math.round(x.r[0].v) > Math.round(x.r[1].v)); if (!others.length) return null;
    const o = others[Math.floor(R.next() * others.length)], best = o.r[0], was = o.r.find((x) => x.id === win), third = o.r.slice(1).find((x) => x.id !== win && Math.round(x.v) < Math.round(best.v));
    return { q: `At the ${c.level(c.tier)} level, the ${c.name(win)} scores the most. What scores the most for a ${c.level(o.t)} team?`,
      options: [{ t: `Still the ${c.name(win)}`, why: 'A design that wins at one level can lose at another.' }, { t: c.name(best.id), ok: true }, { t: c.name(third.id), why: `Close. It makes ${pt(Math.round(third.v))} there.` }],
      because: `For a ${c.level(o.t)} team the ${c.name(best.id)} makes ${pt(Math.round(best.v))} and the ${c.name(win)} makes ${Math.round(was.v)}. Pick for the level we will really play at.` };
  } },
  { id: 'part', page: 'archetypes.html', make(c, R) {
    let g, k, L, net; do { g = between(R, 4, 12); k = between(R, 4, 7); L = between(R, 22, 48); net = (k - 1) * g - L; } while (Math.abs(net) < 9);
    return { q: `A new part adds ${g} points when it works. In 1 match out of ${k} it breaks and costs us ${L}. Do we add it?`, fixed: true,
      options: [{ t: 'Yes', ok: net > 0, why: `It helps in most matches, but the one bad match costs more than the good ones earn.` }, { t: 'No', ok: net < 0, why: 'The bad match hurts, but the good ones earn more than it costs.' }, { t: 'Yes, because it works most of the time', why: 'How often it works is half of it. The other half is how much each result is worth.' }].slice(0, net > 0 ? 2 : 3).concat(net > 0 ? [{ t: 'No, never add a part that breaks', why: 'Every part breaks sometimes. The question is whether it pays for itself.' }] : []),
      because: `Over ${k} matches: ${k - 1} good ones add ${(k - 1) * g}, one bad one costs ${L}. That is ${net > 0 ? '+' : '−'}${Math.abs(net)} in all, so ${net > 0 ? 'add it' : 'leave it off until it breaks less'}.` };
  } },
  { id: 'close', page: 'archetypes.html', make(c, R) {
    const a = between(R, 47, 66), b = a - between(R, 1, 2);
    return { q: `Robot A scores ${a}. Robot B scores ${b}. Each played 200 matches here, using times that are partly guesses. What do we do?`,
      options: [{ t: 'Build A. It won', why: `${pt(a - b)} is smaller than how wrong our times could be.` }, { t: 'Play 10,000 matches, then build the winner', why: 'More matches take out luck. They repeat the same wrong guesses 10,000 times.' }, { t: 'Call it a tie and pick the one we can build and practice sooner', ok: true }],
      because: `If our times are off by a few percent, ${pt(a - b)} disappears. When scores tie, choose on something real: fewer parts, sooner on the field, more practice.` };
  } },
  { id: 'third', page: 'archetypes.html', rule: 'two-cones', make(c, R) {
    const n = between(R, 4, 9), h = c.act.score_high.points.teleop, f = c.game.carry.foul, d = h - f;
    return { q: `Someone wants to carry 3 cones from the shelf on every trip and score them all high. After ${n} trips, what has the third cone done for us? Look up page 61 of the manual.`, fixed: true,
      options: [{ t: 'Put us ahead', ok: d > 0, why: `It scores ${n * h} points, but look at what the other side gets.` }, { t: 'Nothing. It comes out even', ok: d === 0, why: 'Compare what the cone scores with what the foul gives away.' }, { t: 'Put them ahead', ok: d < 0, why: `They get ${n * f} points from fouls. We still get the cones.` }],
      because: `The limit is ${c.game.carry.max} cones out on the field. The third one scores ${n} × ${h} = ${n * h} for us, and ${n} fouls give them ${n} × ${f} = ${n * f}. Doing it on every trip can also get us a yellow card.` };
  } },
  // ---------- 4 Goals ----------
  { id: 'gain', page: 'targets.html', slow: true, make(c) {
    const s = c.sens(c.arch, c.tier).filter((x) => c.lib && x.gain != null), top = s[0], rest = s.filter((x) => x.gain <= top.gain - 1).slice(0, 2); if (rest.length < 2) return null;
    return { q: `We can make one thing 20% faster on the ${c.name(c.arch)}. Which one adds the most points?`,
      options: [top, ...rest].map((x, i) => ({ t: esc(partName(x.mech.key)), ok: !i, why: `That adds about ${pt(Math.round(x.gain))} a match. Something else adds more.` })),
      because: `${[top, ...rest].map((x) => `${esc(partName(x.mech.key))}: +${Math.round(x.gain)}`).join('. ')}. A part matters when it is slow and we use it on every trip.` };
  } },
  { id: 'jam', page: 'targets.html', make(c, R) {
    const key = c.A.can.includes('score_high') ? 'place_high' : c.A.can.includes('score_mid') ? 'place_mid' : 'place_low', goal = Math.round(measured(c.lib, MECHS.find((m) => m.key === key), c.tier, c.arch) * 10) / 10, v = [.92, .97, .88, 2.9, .95].map((k) => +(goal * k + (R.next() - .5) * .04 * goal).toFixed(1)), avg = v.reduce((x, y) => x + y, 0) / 5;
    return { q: `The goal is to place a cone in ${goal} s. Five tries on the prototype: ${v.map((x) => `${x} s`).join(', ')}. What next?`,
      options: [{ t: 'It passes. Move on', why: `The middle try beats ${goal} s, but 1 try in 5 jammed. Place five cones and one of them jams.` }, { t: 'It is too slow. Speed it up', why: `The average is ${f1(avg)} s only because of one jam. A faster motor would not fix a jam.` }, { t: 'It is fast enough. Fix the jam', ok: true }],
      because: 'Speed and misses are two different problems with two different fixes. Write down both: the middle time, and how many tries failed.' };
  } },
  { id: 'steady', page: 'targets.html', make(c, R) {
    let a, b, pa, pb, ca, cb; do { a = between(R, 18, 28) / 10; b = +(a + between(R, 6, 14) / 10).toFixed(1); pa = between(R, 4, 7) / 10; pb = between(R, 8, 9) / 10; ca = a / pa; cb = b / pb; } while (Math.abs(ca - cb) < .45);
    const quick = ca < cb;
    return { q: `Claw A takes ${a} s a try and works ${pa * 10} times out of 10. Claw B takes ${b} s and works ${pb * 10} out of 10. If we miss, we try again. Which is faster in a match?`, fixed: true,
      options: [{ t: 'Claw A', ok: quick, why: 'It is quicker per try, but the misses mean more tries.' }, { t: 'Claw B', ok: !quick, why: 'It misses less, but here the extra time per try costs more than A’s misses.' }, { t: 'The same', why: 'Divide the seconds by how often it works.' }],
      because: `Seconds for each cone that lands: A is ${a} ÷ ${pa} = ${ca.toFixed(1)}, B is ${b} ÷ ${pb} = ${cb.toFixed(1)}. Time every try, misses included.` };
  } },
  // ---------- 5 Must-haves ----------
  { id: 'lose', page: 'wpd.html', slow: true, make(c) {
    const N = { score_high: 'Scoring in the high row', score_mid: 'Scoring in the middle row', score_low: 'Scoring in the low row', pickup_dbl: 'Picking up from the shelf', pickup_staged: 'Picking up staged cones', pickup_floor: 'Picking up tipped cones', balance_end: 'Balancing at the end', balance_auto: 'Balancing in auto' };
    const v = keep(`lose|${c.arch}|${c.tier}`, () => { const base = mcMean(c.game, c.lib, c.arch, c.tier, { n: 100 }); return Object.keys(N).filter((x) => c.A.can.includes(x)).map((x) => ({ x, v: base - mcMean(c.game, c.lib, c.arch, c.tier, { without: [x], n: 100 }) })).sort((p, q) => q.v - p.v); }), rest = v.filter((o) => o.v <= v[0].v - 2).slice(0, 2); if (rest.length < 2) return null;
    return { q: `The ${c.name(c.arch)} has to go without one of these. Which one costs the most points?`,
      options: [v[0], ...rest].map((o, i) => ({ t: N[o.x], ok: !i, why: `Without it we lose about ${pt(Math.max(0, Math.round(o.v)))} a match.` })),
      because: `${[v[0], ...rest].map((o) => `${N[o.x]}: −${Math.max(0, Math.round(o.v))}`).join('. ')}. Take each thing away and see what the score does. That is how a must-have is found.` };
  } },
  { id: 'shelf', page: 'wpd.html', make(c, R) {
    const total = between(R, 9, 13) * 5, pick = between(R, 0, 2), share = [between(R, 28, 40), between(R, 11, 21), between(R, 2, 6)][pick] / 100, x = Math.max(1, Math.round(total * share)), pc = Math.round(x / total * 100), right = pc >= 25 ? 0 : pc >= 8 ? 1 : 2;
    return { q: `Our robot averages ${total} points. An idea everyone likes adds ${x} of them. Where does it go?`, fixed: true,
      options: ['Must have', 'Should have', 'Nice to have'].map((t, i) => ({ t, ok: i === right, why: i < right ? 'People like it, but the points don’t back that up.' : 'It is worth more than that. Work out its share of the score.' })),
      because: `${x} of ${total} is ${pc}%. Must-haves are worth 25% or more, should-haves 8 to 25%, and under 8% is nice to have.` };
  } },
  { id: 'first', page: 'wpd.html', make() {
    return { q: 'Week one, one build crew. What do they work on?', options: [
      { t: 'The drivetrain', ok: true }, { t: 'The scoring arm, since that is where the points are', why: 'It is, but an arm that can’t cross the field scores zero.' }, { t: 'A bit of everything', why: 'Three half-built parts score nothing, and the drivers have nothing to practice on.' }],
      because: 'Every trip needs the drivetrain, and drivers need the most hours of anyone. Get it moving, then add the parts in order of points.' };
  } },
  // ---------- 6 Our plan ----------
  { id: 'sure', page: 'report.html', make(c) {
    const w = c.worlds?.tiers?.[c.tier]; if (!w) return null; const [id, r] = Object.entries(w.robots).sort((x, y) => y[1].best - x[1].best)[0], k = Math.round(r.best * 100); if (k > 96) return null;
    return { q: `We replayed the game with our times deliberately wrong, many different ways. The ${c.name(id)} was the best robot in ${k} of 100. What does that tell us?`,
      options: [{ t: `We will win ${k}% of our matches`, why: 'It compares our six robots with each other. It says nothing about who we play against.' }, { t: `It is the best bet, and we should test the risky part early`, ok: true }, { t: 'The answer is wrong, because it isn’t 100', why: 'No honest answer is 100. This one says how much room there is to be wrong.' }],
      because: `In ${100 - k} of 100 a different robot came out on top. An early prototype tells us which kind of version we are in, while there is still time to change.` };
  } },
  { id: 'change', page: 'report.html', make(c) {
    const f = c.worlds?.tiers?.[c.tier]?.flip; if (!f?.slower || f.slower < 1.08) return null; const at = Math.round((f.slower - 1) * 100), over = Math.ceil((at + 12) / 10) * 10, under = Math.max(3, Math.floor(at / 3));
    return { q: `Our pick is the ${c.name(f.robot)}. Which of these should make us switch to the ${c.name(f.next)}?`,
      options: [{ t: `Our prototype grabs and places ${under}% slower than planned`, why: `It can be up to ${at}% slower and still come out ahead.` }, { t: `Our prototype grabs and places ${over}% slower than planned`, ok: true }, { t: 'Another team online says theirs is better', why: 'Ask them why, and test their reason. The opinion alone is not a number.' }],
      because: `The two robots tie when grabbing and placing takes about ${at}% longer than planned. Knowing that number before we build tells us when to change course.` };
  } },
  { id: 'claim', page: 'report.html', make(c) {
    const r = c.ranked(c.tier), a = r[0], d = Math.round(a.v) - Math.round(r[1].v);
    return { q: 'A teammate doesn’t believe our pick. Which sentence should change their mind?',
      options: [{ t: `“BEARing says to build the ${c.name(a.id)}.”`, why: 'A tool is only as good as the times inside it. Say what the answer rests on.' }, { t: `“The ${c.name(a.id)} is obviously the strongest design.”`, why: 'No number and nothing to compare it with. There is nothing here to check.' }, { t: `“At our level it makes ${Math.round(a.v)} in a middle match, ${d > 0 ? `${d} more than` : 'the same as'} the next robot, if we can hit these times.”`, ok: true }],
      because: 'It has a number, a comparison and the condition it depends on. Your teammate can check every part of it, and so can you.' };
  } },
  { id: 'bonus', page: 'report.html', rule: 'activation', make(c, R) {
    const need = c.game.ranking.activation, A = c.act.balance_auto.points, e = c.act.balance_end.points.ok, a = [A.ok, A.fail, 0][between(R, 0, 2)], k = Math.ceil((need - a) / e); if (k < 1 || k > 3) return null;
    return { q: `Our side earned ${pt(a)} on the charge station in auto. How many robots have to finish level to get the bonus ranking point? Look up page 48 of the manual.`, fixed: true,
      options: [1, 2, 3].map((x) => ({ t: `${x} robot${x === 1 ? '' : 's'}`, ok: x === k, why: x < k ? `${a} + ${x * e} = ${a + x * e}. That is not enough.` : 'That works, but we can do it with fewer.' })),
      because: `The bonus needs ${need}. We have ${a}, and each level robot adds ${e}: ${a} + ${k} × ${e} = ${a + k * e}. ${k > 2 ? 'Without a balance in auto, all three have to make it.' : 'The third robot can keep scoring cones.'}` };
  } },
];
