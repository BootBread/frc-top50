// Hands-on student parts for the Analysis page. They use the same engine and numbers as the tables below them.
import { $, esc, f1, pct } from './ui.js';
import { archById, planMatch } from '../shared/model.js';
import { alignFor, travelFor } from '../shared/stats.js';
import { mechsFor, mcMean } from '../shared/targets.js';
import { timeSplit, bars, archColor, rpOdds, ACTIVATION, winShare, q } from '../shared/analysis.js';

const tenths = (p) => Math.round(p * 10);
const dots = (n, label) => `<span class="dots" role="img" aria-label="${esc(label)}">${Array.from({ length: 10 }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
const signed = (x) => (Math.abs(x) < 0.05 ? 'no change' : `${x > 0 ? '+' : '−'}${f1(Math.abs(x))}`);

// ---------- where the match goes ----------
const PARTS = [
  ['drive', 'Driving', 'var(--tier-0)', 'Shorter paths and driver practice shrink this one.'],
  ['pick', 'Picking up', '#00b894', 'A wider, more forgiving intake shrinks this one.'],
  ['place', 'Placing', '#f47230', 'Better lining up and fewer misses shrink this one.'],
  ['charge', 'Charge station and parking', '#f2a600', 'Practice balancing until it is boring.'],
  ['wait', 'Waiting', '#8a929c', 'Traffic, thinking and pauses. A clear plan before the match shrinks this one.'],
];
export function drawTime(game, lib, archId, tier) {
  const s = timeSplit(game, lib, planMatch(game, lib, archId, tier)), all = game.match.length;
  const list = PARTS.map(([k, name, color, tip]) => ({ name, color, tip, s: s[k] })), big = [...list].sort((a, b) => b.s - a.s)[0];
  $('#timebar').innerHTML = list.filter((x) => x.s >= 0.5).map((x) => `<div style="width:${100 * x.s / all}%;background:${x.color}" title="${x.name}: ${Math.round(x.s)} s"></div>`).join('');
  $('#timekey').innerHTML = `<tr><th></th><th>What the robot is doing</th><th class="n">Seconds</th><th class="n">Share</th><th>How to shrink it</th></tr>` +
    list.map((x) => `<tr class="${x === big ? 'mark' : ''}"><td><span class="sw" style="background:${x.color}"></span></td><td>${x.name}</td><td class="n">${Math.round(x.s)}</td><td class="n">${pct(x.s / all)}</td><td>${x.tip}</td></tr>`).join('');
  $('#timeline1').innerHTML = `A match is ${all} seconds. <b>${esc(archById(game, archId).name)}</b> spends the most on <span class="ans">${big.name.toLowerCase()}: ${Math.round(big.s)} seconds</span>, and only ${Math.round(s.place)} seconds actually placing cones.`;
}

// ---------- are we fast enough? ----------
const PLAIN = {
  high_vs_mid: ['Placing high instead of mid', 'a try'], high_vs_low: ['Placing high instead of low', 'a try'],
  engage: ['Balancing instead of scoring more cones', 'to balance'], staged: ['Grabbing a cone off the floor', 'a grab'], wall: ['Filling every spot we can reach, alone', 'a cone'],
};
export function drawChecks(rows) {
  $('#checks').innerHTML = rows.map((r) => {
    const [name, per] = PLAIN[r.id] || [r.mech, ''], max = Math.max(r.measured, r.limit) * 1.1, gap = Math.abs(r.limit - r.measured);
    return `<div class="chk"><div class="nm"><b>${esc(name)}</b> <span class="${r.met ? 'yes' : 'nope'}">${r.met ? '✓ worth it' : '✗ not yet'}</span></div>
      <div class="gauge"><div class="fill" style="width:${100 * r.measured / max}%;background:${r.met ? 'var(--ok)' : 'var(--bad)'}"></div><i style="left:${100 * r.limit / max}%"></i></div>
      <div class="sub">We take ${f1(r.measured)} s ${per}. The limit is ${f1(r.limit)} s, so ${r.met ? `we have ${f1(gap)} s to spare` : `we need to cut ${f1(gap)} s`}.</div></div>`;
  }).join('') || '<p class="hint">No speed limits apply to this robot.</p>';
}

// ---------- prototype tester ----------
const UNIT = { drive: 'one drive between the grid and the shelf', balance: 'one balance' };
export function setupTester(game, lib, get) {
  let now = null, base = 0;
  const N = 200, run = (o) => mcMean(game, lib, get().arch, get().tier, { ...o, n: N });
  const calc = () => {
    const sec = +$('#tsec').value, hits = +$('#thit').value, m = now.m;
    if (!(sec > 0) || sec > 120) { $('#tout').innerHTML = 'Type a time between 0.1 and 120 seconds.'; return; }
    const hasP = now.p != null, p = hits === tenths(now.p ?? 0) ? now.p : Math.max(0.01, hits / 10);
    const opt = (t, pp) => ({ scale: { [m.key]: t / now.sec }, ...(hasP ? { success: { [m.key]: pp } } : {}) });
    const pts = run(opt(sec, p)), d = pts - base;
    const lines = [`<p class="bigline">With your numbers, this robot scores about <span class="ans">${f1(pts)} points</span> a match. The practice numbers give ${f1(base)} (${signed(d)}).</p>`];
    if (hasP) {
      const fast = Math.max(0, run(opt(sec * 0.8, p)) - pts), sure = p >= 0.995 ? null : Math.max(0, run(opt(sec, Math.min(1, p + 0.1))) - pts);
      lines.push(`<table class="sheet"><tr><th>What should we work on next?</th><th class="n">Points gained</th></tr>
        <tr class="${sure == null || fast > sure ? 'mark' : ''}"><td>Make it faster: ${f1(sec * 0.8)} s instead of ${f1(sec)} s</td><td class="n">+${f1(fast)}</td></tr>
        <tr class="${sure != null && sure >= fast ? 'mark' : ''}"><td>${sure == null ? 'Make it more reliable: it already works every time' : 'Make it more reliable: it works 1 more time in every 10 tries'}</td><td class="n">${sure == null ? '–' : `+${f1(sure)}`}</td></tr></table>
        <p class="hint">${sure != null && Math.abs(fast - sure) < 0.5 ? 'These two are about equal, so do whichever is easier to build.' : `${sure != null && sure > fast ? 'Fixing misses' : 'Speed'} helps more right now. Change your numbers and see if that flips.`}</p>`);
    }
    $('#tout').innerHTML = lines.join('');
  };
  const pickMech = () => {
    const { arch, tier } = get(), m = mechsFor(game, arch).find((x) => x.key === $('#tmech').value), al = m.key === 'drive' ? null : alignFor(lib, m.key, tier, arch);
    now = m.key === 'drive' ? { m, sec: travelFor(lib, 'grid', 'dbl_sub', tier).median, p: null } : { m, sec: al.mean, p: al.success };
    $('#tsec').value = f1(now.sec); now.sec = +f1(now.sec) || now.sec;
    $('#thit').parentElement.hidden = now.p == null;
    if (now.p != null) $('#thit').value = tenths(now.p);
    $('#tnow').textContent = `Practice numbers: ${f1(now.sec)} s for ${UNIT[m.key] || 'one cone'}${now.p == null ? '' : `, works about ${tenths(now.p)} times in 10`}. Now type what you measured.`;
    calc();
  };
  $('#tmech').onchange = pickMech; $('#tsec').oninput = calc; $('#thit').onchange = calc; $('#treset').onclick = pickMech;
  return () => {
    const { arch } = get(), keep = $('#tmech').value, list = mechsFor(game, arch).filter((m) => m.key === 'drive' || alignFor(lib, m.key, get().tier, arch));
    $('#tmech').innerHTML = list.map((m) => `<option value="${m.key}">${esc(m.label)}</option>`).join('');
    $('#tmech').value = list.some((m) => m.key === keep) ? keep : (list.find((m) => m.key.startsWith('place_')) || list[0]).key;
    base = run({}); pickMech();
  };
}

// ---------- play matches ----------
export function setupPlay(game, getSets, get) {
  let played = [], axis = null;
  const cur = () => getSets().find((x) => x.a.id === get().arch);
  const draw = () => {
    const { a, s } = cur(), n = played.length;
    $('#playtip').innerHTML = `<b>${esc(a.name)}</b>: in 10 matches, expect about 1 below ${q(s, 0.1)}, about 8 from ${q(s, 0.1)} to ${q(s, 0.9)}, and about 1 above ${q(s, 0.9)}.`;
    if (!n) { $('#playout').innerHTML = '<p class="bigline">Press a button to play a match.</p>'; return; }
    const avg = played.reduce((x, y) => x + y, 0) / n, all = s.reduce((x, y) => x + y, 0) / s.length;
    const bins = []; for (let x = axis.lo; x < axis.hi; x += 5) bins.push({ x0: x, x1: x + 5, n: 0 });
    for (const v of played) bins[Math.min(bins.length - 1, Math.max(0, Math.floor((v - axis.lo) / 5)))].n++;
    $('#playout').innerHTML = `<p class="bigline">Last match: <span class="ans">${Math.round(played.at(-1))} points</span>. ${n === 1 ? 'Is that a good score for this robot? One match can\'t tell you.' : `After ${n} matches: lowest ${Math.round(Math.min(...played))}, highest ${Math.round(Math.max(...played))}, average ${f1(avg)}.`}</p>
      ${bars({ bins, color: archColor(game, a.id), x0: axis.lo, x1: axis.hi, yMax: Math.max(4, ...bins.map((b) => b.n)), label: 'scores you played' })}
      <p class="hint">${n < 10 ? 'Same robot, same driver, and the score still jumps around. Play more and watch the average.' : `This robot's true average is ${f1(all)}. You're ${f1(Math.abs(avg - all))} away after ${n} matches. That's why scouts watch a team many times, not once.`}</p>`;
  };
  const play = (k) => { const { s } = cur(); for (let i = 0; i < k; i++) played.push(s[Math.floor(Math.random() * s.length)]); draw(); };
  $('#play1').onclick = () => play(1); $('#play25').onclick = () => play(25); $('#play0').onclick = () => { played = []; draw(); };
  const duel = () => {
    const A = getSets().find((x) => x.a.id === $('#duela').value), B = getSets().find((x) => x.a.id === $('#duelb').value), w = winShare(A.s, B.s), n = tenths(w.a);
    $('#duelout').innerHTML = A === B ? '<p class="hint">Pick two different robots.</p>'
      : `<p class="bigline">${dots(n, `${n} of 10`)}<br><b>${esc(A.a.name)}</b> outscores <b>${esc(B.a.name)}</b> in about <span class="ans">${n} of 10</span> matches${w.tie >= 0.005 ? ` (${pct(w.tie)} are ties)` : ''}.</p>
        <p class="hint">Averages: ${f1(w.avgA)} and ${f1(w.avgB)} points. ${Math.abs(w.a - w.b) < 0.1 ? 'That is close to a coin flip, so pick the one that is easier to build and fix.' : 'The better robot still loses some matches. That is luck, not a broken robot.'}</p>`;
  };
  $('#duela').innerHTML = $('#duelb').innerHTML = game.archetypes.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join('');
  $('#duela').onchange = duel; $('#duelb').onchange = duel;
  return (lo, hi) => {
    axis = { lo, hi }; played = [];
    const { arch } = get(); $('#duela').value = arch;
    $('#duelb').value = [...getSets()].filter((x) => x.a.id !== arch).sort((x, y) => q(y.s, 0.5) - q(x.s, 0.5))[0].a.id;
    draw(); duel();
  };
}

// ---------- charge station ranking point ----------
export function drawRpHelp(game, lib, robots, dock) {
  const P = Object.fromEntries(game.actions.map((a) => [a.id, a.points])), odds = (rs) => rpOdds(game, lib, rs, { dockedShare: dock });
  const r = odds(robots), n = tenths(r.activation), A = P.balance_auto, E = P.balance_end;
  $('#rpdots').innerHTML = `<p class="bigline">${dots(n, `${n} of 10`)}<br>This alliance earns the charge station ranking point in about <span class="ans">${n} of 10</span> matches.</p>`;
  const ways = [[A.ok, 0, 1, 0], [A.ok, 0, 1, 1], [A.ok, 0, 2, 0], [A.fail, 1, 2, 0], [0, 2, 3, 0], [0, 2, 2, 0]];
  $('#rpways').innerHTML = `<caption>Can we get to ${ACTIVATION}?</caption><tr><th>In auto</th><th>In the endgame</th><th class="n">Points</th><th>Enough?</th></tr>` +
    ways.map(([a, k, ok, fail]) => { const t = a + ok * E.ok + fail * E.fail; return `<tr class="${t >= ACTIVATION ? 'mark' : ''}"><td>${['1 robot level', '1 robot on, not level', 'nobody'][k]}: ${a}</td><td>${ok} level${fail ? `, ${fail} on but not level` : ''}: ${ok * E.ok + fail * E.fail}</td><td class="n">${t}</td><td class="c ${t >= ACTIVATION ? 'ok' : 'no'}">${t >= ACTIVATION ? 'yes' : 'no'}</td></tr>`; }).join('');
  const who = (i) => (i ? `Partner ${i}` : 'We'), can = r.bots.map((b) => b.auto || b.end);
  const ideas = robots.map((x, i) => can[i] && r.bots[i].p < 0.995 ? { t: `${who(i)} practice${i ? 's' : ''} balancing: works 1 more time in every 10`, v: odds(robots.map((y, j) => (j === i ? { ...y, p: Math.min(1, r.bots[i].p + 0.1) } : y))).activation } : null).filter(Boolean);
  if (r.autoBot) ideas.push({ t: 'Nobody balances in auto', v: odds(robots.map((y) => ({ ...y, noAuto: true }))).activation });
  ideas.sort((x, y) => y.v - x.v);
  $('#rpideas').innerHTML = `<caption>What would change our odds?</caption><tr><th>Idea</th><th class="n">Now</th><th class="n">Then</th></tr>` +
    (ideas.length ? ideas.map((x, i) => `<tr class="${i === 0 && x.v > r.activation + 0.01 ? 'mark' : ''}"><td>${x.t}</td><td class="n">${pct(r.activation)}</td><td class="n">${pct(x.v)}</td></tr>`).join('') : '<tr><td colspan="3" class="sub">None of these robots can balance.</td></tr>');
}
