// The What if page: six small experiments on one set of picks. Sums run in lib/page-whatif.js, page-only pictures live in lib/page-alliances.js.
import { OPEN, receipt, $, esc, f1, f2, pct, param, setParams, busy } from './ui.js';
import * as V from './viz.js';
import * as P from './page-alliances.js';
import { crew, limitAt, SPEEDS, SAVE } from './page-whatif.js';
import { timelineSheet } from './sheets.js';
import { MATCHES } from '../shared/model.js';
import { alignFor, travelFor } from '../shared/stats.js';
import { mechsFor } from '../shared/targets.js';
import { SWEEP, rpOdds, ACTIVATION, winShare, q, bars, atWall } from '../shared/analysis.js';

const tenth = (p) => Math.round(p * 10), fx = (m) => `${+m.toFixed(2)}×`, less = Math.round(SAVE * 100);
const so = (html) => `<p class="so"><b>So what?</b> <span>${html}</span></p>`;
const icon = (g) => `<svg class="ic" viewBox="0 0 40 28" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${g}</svg>`;

export function startLab({ game, lib }, ask) {
  const tiers = game.tiers, robots = game.archetypes, ids = robots.map((a) => a.id), archOf = (id) => robots.find((a) => a.id === id), tierOf = (id) => tiers.find((t) => t.id === id), col = (id) => V.robotVar(game, id), pic = (id, size = 40) => V.robotPic(archOf(id), { size, color: col(id) });
  const tierTxt = (id) => `${tierOf(id).label} (${tierOf(id).desc})`, known = (list, v, fb) => (list.includes(v) ? v : fb);
  const scoresOf = async (tier) => Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await ask('scores', { arch: id, tier })])));

  const LABS = {
    speed: { name: 'Go faster', sub: 'What does speed buy?', ic: '<path d="M6 24a14 14 0 0 1 28 0M20 24l7-10"/>', draw: speedLab },
    time: { name: 'Save time', sub: 'Which seconds matter?', ic: '<rect x="3" y="9" width="34" height="11" rx="2"/><path d="M17 9v11M27 9v11"/>', draw: timeLab },
    test: { name: 'Test a part', sub: 'Is it good enough?', ic: '<circle cx="20" cy="16" r="10"/><path d="M20 16V10M17 2h6M20 2v4"/>', draw: testLab },
    play: { name: 'Play matches', sub: 'How lucky can we get?', ic: '<path d="M5 25V17h7v8M16.500 25V5h7v20M28 25V12h7v13"/>', draw: playLab },
    duel: { name: 'Face-off', sub: 'Which robot wins?', ic: '<path d="M4 14h11M11 9l5 5-5 5M36 14H25M29 9l-5 5 5 5"/>', draw: duelLab },
    rp: { name: 'Bonus point', sub: 'Can we all balance?', ic: '<path d="M5 20h30M16 26l4-6 4 6"/><rect x="13" y="8" width="14" height="8" rx="2"/>', draw: rpLab },
  };
  const S = {
    lab: known(Object.keys(LABS), param('try', location.hash === '#competency-sweep' ? 'speed' : ''), 'speed'), tier: known(tiers.map((t) => t.id), param('tier', OPEN.tier), tiers[0].id), arch: known(ids, param('arch', OPEN.arch), ids[0]),
    speed: 1, part: null, mech: null, foe: known(ids, param('foe', ''), null), played: [],
    // the alliance: three robots, each archetype:tier in the URL as r1, r2, r3
    team: [1, 2, 3].map((i) => { const [a, t] = (param(`r${i}`, '') || '').split(':'); return { arch: known(ids, a, ids[0]), tier: known(tiers.map((x) => x.id), t, tiers[i === 1 ? 0 : Math.min(tiers.length - 1, Math.floor(tiers.length / 2))].id) }; }),
    dock: known(['1', '0.25', '0'], param('dock', ''), '0.25'),
  };

  // ---------- folds that work out what is inside when they open ----------
  const FILL = {}, opened = new Set();
  const lazy = (id, title, fill) => { FILL[id] = fill; return V.fold(title, '', { id: `f-${id}` }); };
  const fillFold = async (d) => { const id = d.id.slice(2), body = d.querySelector(':scope > div'), fill = FILL[id]; if (!fill || d.dataset.full) return; d.dataset.full = '1'; body.innerHTML = '<p class="hint">Working it out…</p>'; const html = await fill(); if (FILL[id] === fill) body.innerHTML = html; };
  document.addEventListener('toggle', (e) => { const d = e.target; if (!d.matches?.('details.fold') || !d.id.startsWith('f-')) return; if (d.open) { opened.add(d.id); fillFold(d); } else if (d.isConnected) opened.delete(d.id); }, true);

  // ---------- the frame: experiment buttons, pickers, panel ----------
  $('#labs').innerHTML = V.chips('try', 'Pick an experiment', Object.entries(LABS).map(([v, x]) => ({ v, label: x.name, sub: x.sub, pic: icon(x.ic) })), S.lab);
  const pickers = () => { $('#who').innerHTML = S.lab === 'rp' ? '' : V.tierChips(game, S.tier) + V.robotChips(game, S.arch, S.lab === 'duel' ? 'First robot' : 'Which robot?'); };
  let turn = 0;
  const panel = (html) => {
    const names = Object.keys(LABS), nx = names[(names.indexOf(S.lab) + 1) % names.length];
    $('#lab').innerHTML = `${html}<p class="onward"><button type="button" data-next="${nx}">Next experiment: <b>${LABS[nx].name}</b> →</button></p>`;
    for (const d of document.querySelectorAll('#lab details.fold')) if (opened.has(d.id)) d.open = true;
  };
  const go = async () => {
    const me = ++turn; setParams({ try: S.lab, ...(S.lab === 'rp' ? {} : { tier: S.tier, arch: S.arch }) });
    await LABS[S.lab].draw(() => me === turn);
  };
  const redo = () => busy(go, 'Working it out…');
  const open = (lab) => { S.lab = lab; $('#lab').innerHTML = '<p class="hint wait">Working it out…</p>'; pickers(); redo(); };
  V.onPick('try', open);
  V.onPick('tier', (v) => { S.tier = v; S.played = []; redo(); });
  V.onPick('arch', (v) => { S.arch = v; S.played = []; S.part = null; if (S.foe === v) S.foe = null; redo(); });
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-next]'); if (!b) return; const r = document.querySelector(`#labs input[value="${b.dataset.next}"]`); r.checked = true; open(b.dataset.next); $('#labs').scrollIntoView({ block: 'start' }); r.focus({ preventScroll: true }); });

  // ================= 1. go faster =================
  let setSpeed = () => {};
  V.onPick('speed', (v) => { S.speed = +v; setSpeed(); });
  async function speedLab(alive) {
    const { tier, arch } = S, A = archOf(arch), five = await Promise.all(ids.map((id) => ask('speeds', { arch: id, tier }))); if (!alive()) return;
    const at = (s, m) => s.pts.find((p) => p.m === m), n = (s, m) => Math.round(at(s, m).total), me = five.find((s) => s.id === arch), order = [...five].sort((x, y) => n(y, 1) - n(x, 1)), max = Math.max(...five.flatMap((s) => SPEEDS.map(([, , m]) => n(s, m))));
    let sweep = null;
    panel(`<div class="answer" id="speedline" aria-live="polite"></div>
      <section class="card try speedcard"><h3>Turn the speed dial</h3>
        ${V.chips('speed', 'How fast does everything get done?', SPEEDS.map(([label, , m]) => ({ v: String(m), label })), String(S.speed))}
        <div class="rig"><div class="mine">${P.dial(SPEEDS.length)}<div class="big"><b id="nowpts"></b> points</div><div id="nowgrid"></div><p class="cap" id="nowcap"></p></div>
        <div><div id="race">${V.hbars({ unit: 'pts', max: max * 1.02, rows: order.map((s) => ({ name: archOf(s.id).name, v: n(s, 1), color: col(s.id), pic: pic(s.id), note: ' ' })), label: 'Points in one match for each robot' })}</div><p class="cap"><i class="was"></i> its score at normal speed</p></div></div>
        <div id="sweepsub"></div></section>
      ${V.card('When does more speed stop helping?', '<div id="sweep"><p class="hint">Working it out…</p></div><div id="pay"></div>', { say: 'One line per robot. An open ring means its best spots are full.' })}
      ${lazy('sweep', 'Show the points at every speed', async () => { const sw = await Promise.all(ids.map((id) => ask('sweep', { arch: id, tier }))); return sweepTable(sw); })}
      ${lazy('sheets', `See the match trip by trip, at four speeds`, async () => `<p class="hint">The same Cycles/Match sheet, repeated: only the speed changes.</p><div class="sheets">${(await ask('sheets', { arch, tier })).map(({ k, m, plan: p, cyc }) => `<div class="scroll">${timelineSheet(p, `${k}) ${fx(m)} ${tierOf(tier).label} times <span class="sub">· ${f1(p.total)} pts · avg teleop cycle ${f1(cyc)} s</span>`, `Cones ${p.filled.high} high, ${p.filled.mid} mid, ${p.filled.low} hybrid. Peach rows are autonomous.`)}</div>`).join('')}</div>`)}
      ${V.fold('What “normal speed” means here', '<ul><li>Normal is the measured speed for the team level you picked.</li><li>Faster means faster driving, picking up <i>and</i> placing. Practice and a better mechanism both count.</li><li>Same robots, same match. Only the time for each job changes. Strategy people call this a competency sweep.</li><li>Best spots: every high and middle spot the robot can reach. For a robot that only scores low, the low row.</li></ul>')}`);
    const rows = [...document.querySelectorAll('#race .hb')]; rows.forEach((el, i) => { el.classList.toggle('sel', order[i].id === arch); el.querySelector('.hb-t').insertAdjacentHTML('beforeend', `<u class="was" style="left:${(100 * n(order[i], 1) / (max * 1.02)).toFixed(1)}%"></u>`); });
    const curve = () => { if (!sweep || !alive()) return; const m = S.speed; V.mount('#sweep', (w) => P.speedLines({ w, now: { x: 1 / m, label: m === 1 ? 'normal speed' : SPEEDS.find((x) => x[2] === m)[0].toLowerCase() }, xTicks: w < 520 ? [[.5, 'half'], [1, 'normal'], [2, 'twice as fast']] : [[.33, '⅓ speed'], [.5, 'half speed'], [1, 'normal'], [1.5, '1.5×'], [2, 'twice as fast']], lines: sweep.map((s) => ({ name: archOf(s.id).name, color: col(s.id), us: s.id === arch, pts: s.pts.map((p) => ({ x: 1 / p.m, y: p.total, full: p.full, tip: `${archOf(s.id).name}, ${speedWord(p.m)}: ${Math.round(p.total)} points. Cones ${p.filled.high} high, ${p.filled.mid} middle, ${p.filled.low} low. ${f1(p.cyc)} s per trip${p.full ? '. Best spots full' : ''}.` })) })) })); };
    setSpeed = () => {
      if (!alive()) return; const m = S.speed, i = SPEEDS.findIndex((x) => x[2] === m), top = Math.max(...five.map((s) => n(s, m))), tops = five.filter((s) => n(s, m) === top).length, base = n(me, 1), mine = n(me, m), f = at(me, m);
      rows.forEach((el, k) => { const s = order[k], v = n(s, m), d = v - n(s, 1), best = v === top; el.classList.toggle('best', best); el.querySelector('.hb-t i').style.width = `${(100 * v / (max * 1.02)).toFixed(1)}%`; el.querySelector('.hb-v').innerHTML = `${v}<small> pts</small>`; el.querySelector('.hb-n small').textContent = [m === 1 ? '' : d ? `${d > 0 ? '+' : '−'}${Math.abs(d)} points` : 'no change', at(s, m).full ? 'best spots full' : '', best && tops > 1 ? 'tied best' : ''].filter(Boolean).join(' · ') || ' '; el.dataset.tip = `${archOf(s.id).name}: ${v} points ${SPEEDS[i][1] === 'at normal speed' ? 'at normal speed' : `if everything is ${SPEEDS[i][1]}`}`; });
      $('#lab .dial').style.setProperty('--turn', `${P.dialTurn(i)}deg`); document.querySelectorAll('#lab .seg').forEach((x, k) => x.classList.toggle('on', k === i));
      $('#nowpts').textContent = mine; $('#nowgrid').innerHTML = V.nodeGrid(f.filled); const cones = f.filled.high + f.filled.mid + f.filled.low; $('#nowcap').textContent = `${cones} cones${f.full ? ', and its best spots are full' : ''}`;
      const twice = n(me, 0.5);
      $('#speedline').innerHTML = m === 1 ? `At normal speed, the <b>${esc(A.name)}</b> plan scores <span class="ans">${base} points</span>. ${twice - base >= 2 ? `Twice as fast, it would score ${twice}.` : 'Going twice as fast would barely change that.'}`
        : `If we were ${SPEEDS[i][1]}, <b>${esc(A.name)}</b> would score about <span class="ans">${mine} points</span> ${mine === base ? 'too: no change' : `instead of ${base}`}.`;
      $('#race').parentElement.classList.toggle('still', m === 1); $('#sweepsub').innerHTML = highPays(five, m, n); curve();
    };
    setSpeed();
    sweep = await Promise.all(ids.map((id) => ask('sweep', { arch: id, tier }))); if (!alive()) return;
    curve(); $('#pay').innerHTML = so(wallLine(sweep.find((s) => s.id === arch), A)) + `<p class="hint">${payLine(sweep)}</p>`;
  }
  const speedWord = (m) => (m === 1 ? 'normal speed' : m < 1 ? `${+(1 / m).toFixed(1)}× as fast` : `${fx(m)} the time per job`);
  const isHigh = (s) => archOf(s.id).can.includes('score_high');
  function highPays(list, m, n) { // the takeaway for the speed that is pressed
    const hi = list.filter(isHigh), lo = list.filter((s) => !isHigh(s)), top = (l) => l.reduce((x, s) => (n(s, m) > n(x, m) ? s : x)); if (!hi.length || !lo.length) return '';
    const H = top(hi), L = top(lo), gap = n(H, m) - n(L, m);
    return so(gap >= 3 ? `At this speed, reaching the high row is worth it: ${gap} more points than the best robot that can’t.` : gap > -3 ? 'At this speed it’s about a tie. A simpler robot that can’t reach the high row scores about the same, and it’s easier to build.' : `At this speed, simple wins. ${esc(archOf(L.id).name)} beats every high robot by ${-gap} points or more.`);
  }
  function payLine(sw) { // from the fastest speed down: how far does a clear lead (3+ points) of the best high robot last?
    const hi = sw.filter(isHigh), lo = sw.filter((s) => !isHigh(s)); if (!hi.length || !lo.length) return '';
    const best = (l, i) => Math.max(...l.map((s) => s.pts[i].total)), pays = SWEEP.map((m, i) => best(hi, i) - best(lo, i)), stop = pays.findIndex((d) => d < 3), last = stop < 0 ? SWEEP.length - 1 : stop - 1, lead = Math.round(pays[SWEEP.indexOf(1)]);
    return last < 0 ? 'Reaching the high row never clearly pays off at this level: a simpler robot scores about the same.' : last === SWEEP.length - 1 ? `Robots that reach the high row win at every speed we tried, by ${lead} points at normal speed.`
      : SWEEP[last] < 1 ? 'Reaching the high row only clearly pays off if we are faster than normal for this level.' : `Reaching the high row is worth ${lead} more points at normal speed. If jobs take more than ${fx(SWEEP[last])} as long, a simpler robot does about as well.`;
  }
  // past the wall the only cones left to add are low ones (see breakEven's 'wall' row in shared/analysis.js)
  const wallLine = (s, A) => {
    const after = atWall(game, A, { high: 99, mid: 99, low: 0 }) ? 'extra cones can only go low' : 'more speed adds little';
    return s.wall == null ? `${esc(A.name)} doesn’t fill its best spots even at 5× normal speed, so faster keeps helping.` : s.wall >= 1 ? `${esc(A.name)} already fills its best spots at normal speed. From here, ${after}.` : `${esc(A.name)} fills its best spots at about ${+(1 / s.wall).toFixed(1)}× normal speed. After that, ${after}.`;
  };
  const sweepTable = (sw) => `<div class="scroll"><table class="sheet"><tr><th>Robot</th>${SWEEP.map((m) => `<th class="n">${fx(m)}</th>`).join('')}<th>Fills its spots at</th></tr>${sw.map((s) => `<tr><td class="nw">${esc(archOf(s.id).name)}</td>${s.pts.map((p) => `<td class="n"${p.full ? ' style="background:var(--hl);color:var(--hl-ink)"' : ''}>${f1(p.total)}</td>`).join('')}<td class="c">${s.wall == null ? 'never' : s.wall >= 3 ? '≥ 3×' : `≤ ${fx(Math.floor(s.wall * 100) / 100)}`}</td></tr>`).join('')}</table></div><p class="hint">0.5× means every job takes half the time (twice as fast). 2× means double the time. Yellow = every high and mid spot it can reach is full (called the capacity wall). Last column: how fast it has to be to do that.</p>`;

  // ================= 2. where the time goes =================
  const PARTS = [
    ['drive', 'Driving', 'var(--tier-0)', 'Shorter paths and driver practice shrink this one.', 'driving'], ['pick', 'Picking up', 'var(--robot-2)', 'A wider, more forgiving intake shrinks this one.', 'picking up'],
    ['place', 'Placing', 'var(--robot-3)', 'Better lining up and fewer misses shrink this one.', 'placing'], ['charge', 'Balance and park', 'var(--robot-1)', 'Practice balancing until it is boring.', 'balancing and parking'],
    ['wait', 'Waiting', 'var(--muted)', 'Traffic, thinking and pauses. A clear plan before the match shrinks this one.', 'waiting'],
  ];
  async function timeLab(alive) {
    const { tier, arch } = S, A = archOf(arch), T = await ask('time', { arch, tier }); if (!alive()) return;
    const all = game.match.length, list = PARTS.map(([k, name, color, how, verb]) => ({ k, name, color, how, verb, s: T.split[k], gain: T.gain[k] })), big = list.reduce((a, b) => (b.s > a.s ? b : a)), best = list.reduce((a, b) => (b.gain > a.gain ? b : a)), shown = list.filter((x) => x.s >= 0.5), g1 = (x) => `+${f1(x)}`;
    if (!shown.some((x) => x.k === S.part)) S.part = big.k;
    panel(`<div class="answer">${big === best ? `Work on <span class="ans">${best.verb}</span> first. It takes the most time (${Math.round(big.s)} of ${all} seconds) and saving some of it is worth the most.` : best.gain < 0.5 ? `The most time goes to <span class="ans">${big.verb}: ${Math.round(big.s)} of ${all} seconds</span>. But no single part is worth much on its own.` : `The most time goes to ${big.verb} (${Math.round(big.s)} of ${all} seconds). But saving time on <span class="ans">${best.verb}</span> is worth more points.`}</div>
      <section class="card try"><h3>Tap a part of the match to shrink it</h3><p class="say">One average match for ${esc(A.name)}. What if one part took ${less}% less time?</p>
        <div class="cut" role="group" aria-label="The ${all} seconds of a match">${shown.map((x) => `<button type="button" data-part="${x.k}" style="flex:${x.s} 1 0;--c:${x.color}" aria-label="${x.name}: ${Math.round(x.s)} seconds"><b>${Math.round(x.s)}<small> s</small></b></button>`).join('')}</div>
        <ul class="key">${shown.map((x) => `<li><i style="background:${x.color}"></i>${x.name}</li>`).join('')}</ul><div id="cutout" aria-live="polite"></div></section>
      ${V.card(`Which ${less}% is worth the most?`, `<div id="gains">${V.hbars({ unit: 'pts', max: Math.max(1, best.gain) * 1.05, fmt: g1, rows: [...list].sort((a, b) => b.gain - a.gain).map((x) => ({ name: x.name, v: x.gain, color: x.color, best: x === best && best.gain >= 0.5, note: `saves ${Math.round(x.s * SAVE)} s`, tip: `${x.name} takes ${less}% less time: about ${g1(x.gain)} points a match` })) })}</div>${so(big === best ? `The biggest slice is also the best fix here. ${best.how}` : `The biggest slice isn’t always the best fix. ${best.how}`)}`, { say: 'Extra points per match. Longer bar = better use of our time.' })}
      ${V.fold('Show every part, its share, and how to shrink it', `<div class="scroll"><table class="sheet"><tr><th></th><th>What the robot is doing</th><th class="n">Seconds</th><th class="n">Share</th><th>How to shrink it</th></tr>${list.map((x) => `<tr class="${x === big ? 'mark' : ''}"><td><span class="sw" style="background:${x.color}"></span></td><td>${x.name}</td><td class="n">${Math.round(x.s)}</td><td class="n">${pct(x.s / all)}</td><td>${x.how}</td></tr>`).join('')}</table></div><p class="hint">Think about it: a mechanism that places twice as fast only shrinks the placing part. If driving is the biggest part, practice may be worth more than a new arm. <a href="targets.html" data-keep>Goals</a> shows the points each fix is worth.</p><p class="hint">How the points are worked out: 120 sampled matches with that part ${less}% shorter, against the same 120 matches without the change. Below zero counts as zero.</p>`)}`);
    const pickPart = (k) => {
      S.part = k; const x = list.find((y) => y.k === k), cutS = Math.round(x.s * SAVE);
      for (const b of document.querySelectorAll('.cut button')) b.setAttribute('aria-pressed', String(b.dataset.part === k));
      $('#cutout').innerHTML = `<div class="cut thin" aria-hidden="true">${shown.map((y) => `<span style="flex:${y === x ? y.s * (1 - SAVE) : y.s} 1 0;--c:${y.color}"></span>${y === x ? `<span class="free" style="flex:${y.s * SAVE} 1 0"></span>` : ''}`).join('')}</div>
        <div class="split"><p class="bigline"><b>${x.name}</b> ${less}% faster saves <b>${cutS} s</b>. That is worth about <span class="ans">${g1(x.gain)} points</span> a match.</p><p class="hint">${x.how}</p></div>`;
    };
    document.querySelector('.cut').onclick = (e) => { const b = e.target.closest('button'); if (b) pickPart(b.dataset.part); }; pickPart(S.part);
  }

  // ================= 3. is it good enough? =================
  const NAMES = { drive: 'Driving', intake_shelf: 'Shelf pickup', intake_chute: 'Chute pickup', intake_floor: 'Floor pickup', intake_tipped: 'Tipped cone', place_high: 'Place high', place_mid: 'Place middle', place_low: 'Place low', balance: 'Balance' };
  const WORTH = { high_vs_mid: ['Placing high instead of middle', 'placing high instead of middle', 'place_high'], high_vs_low: ['Placing high instead of low', 'placing high instead of low', 'place_high'], engage: ['Balancing instead of more cones', 'balancing', 'balance'], staged: ['Grabbing a cone off the floor', 'grabbing cones off the floor', 'intake_floor'], wall: ['Filling every spot, all alone', 'filling every spot alone', null] };
  const UNIT = { drive: 'one drive between the grid and the shelf', balance: 'one balance' };
  const meterOf = (r, v, limit, name) => { const ok = Math.round(v * 10) <= Math.round(limit * 10), gap = Math.abs(Math.round(limit * 10) - Math.round(v * 10)) / 10; return V.meter({ name, v: ok ? Math.min(v, limit) : v, goal: limit, unit: 's', max: Math.max(v, limit) * 1.1, say: ok ? `worth it, ${f1(gap)} s to spare` : `not yet, cut ${f1(gap)} s`, tip: `${name}: takes ${f1(v)} s, limit ${f1(limit)} s` }).replace('<span>us ', '<span>takes ').replace('<span>goal ', '<span>limit '); };
  let clock = null;
  async function testLab(alive) {
    const { tier, arch } = S, A = archOf(arch), be = await ask('limits', { arch, tier }); if (!alive()) return; clearInterval(clock); clock = null;
    const moves = be.filter((r) => r.id !== 'wall'), miss = moves.filter((r) => !r.met), list = mechsFor(game, arch).filter((m) => m.key === 'drive' || alignFor(lib, m.key, tier, arch));
    if (!list.some((m) => m.key === S.mech)) S.mech = (list.find((m) => m.key.startsWith('place_')) || list[0]).key;
    panel(`<div class="answer">${!moves.length ? `No speed limits apply to <b>${esc(A.name)}</b>.` : !miss.length ? `<b>${esc(A.name)}</b> is <span class="ans">fast enough</span> for ${moves.length === 1 ? 'its one extra move: it is worth the seconds it costs' : `all ${moves.length} of its extra moves: they are worth the seconds they cost`}.` : `<b>${esc(A.name)}</b> is fast enough for ${moves.length - miss.length} of its ${moves.length} extra moves. Not yet: <span class="ans">${miss.map((r) => WORTH[r.id]?.[1] || r.mech).join(', ')}</span>.`}</div>
      <section class="card try"><h3>Test your prototype</h3><p class="say">Time one try, count how many of 10 work, and see what it does to the score.</p>
        ${V.chips('mech', 'What did you build?', list.map((m) => ({ v: m.key, label: NAMES[m.key] || m.label })), S.mech)}
        <div class="bench"><div><label class="lab" for="tsec">Seconds for one try</label><div class="row"><input type="number" id="tsec" min="0.1" max="120" step="0.1" inputmode="decimal"><button type="button" id="watch">Start stopwatch</button></div>
          <div id="hitbox"><label class="lab" for="thit">How many of 10 tries worked? <b id="hitn"></b></label><div id="cones" aria-hidden="true"></div><input type="range" id="thit" min="0" max="10" step="1"></div>
          <p class="hint" id="tnow"></p><button type="button" id="treset">Reset</button></div>
        <div id="tout" aria-live="polite"><p class="hint">Working it out…</p></div></div></section>
      ${V.card('Which moves are worth their seconds?', `${be.length ? be.map((r) => meterOf(r, r.measured, r.limit, (WORTH[r.id] || [r.mech])[0])).join('') : '<p class="hint">No speed limits apply to this robot.</p>'}`, { say: 'Every extra move costs time. Finish before the upright line and it pays off.' })}
      ${V.fold('Show the full target table', `<div class="scroll"><table class="sheet"><tr><th>Mechanism</th><th>Must reach</th><th>Measured</th><th>Met?</th><th>Or</th><th>Why</th></tr>${be.length ? be.map((r) => `<tr><td class="nw"><b>${esc(r.mech)}</b></td><td class="nw">${esc(r.target)}</td><td class="nw">${f2(r.measured)} ${r.unit}${r.n ? ` <span class="sub">(${r.n})</span>` : ''}</td><td class="c ${r.met ? 'ok' : 'no'}">${r.met ? 'yes' : 'no'}</td><td>${esc(r.alt)}</td><td>${esc(r.why)}</td></tr>`).join('') : '<tr><td colspan="6" class="sub">No targets apply to this robot.</td></tr>'}</table></div><p class="hint">${esc(A.name)} at ${esc(tierTxt(tier))}. Targets compare points per second the way the Cycles page does: teleop points, a hybrid cone carries a third of a link, discounted because not every link gets finished (5/3 × 85% ≈ 1.4 pts), failed places are retried (time ÷ success). A mechanism that cannot reach its number is not worth its build time at this level.</p><p class="hint">“Filling every spot” is much harder than the others, and three robots share that job in a real match.</p>`)}`);
    // ---- the tester
    let now = null, ask1 = 0; const rowsFor = (k) => be.filter((r) => WORTH[r.id]?.[2] === k);
    const calc = async () => {
      const m = S.mech, sec = +$('#tsec').value, hits = +$('#thit').value, mine = ++ask1, hasP = now.p != null;
      $('#hitn').textContent = hits; $('#cones').innerHTML = V.tenths(hits / 10).replace(/ data-tip="[^"]*" tabindex="0"/, '');
      if (!(sec > 0) || sec > 120) { $('#tout').innerHTML = '<p>Type a time between 0.1 and 120 seconds.</p>'; return; }
      const p = hasP ? (hits === tenth(now.p) ? now.p : Math.max(0.01, hits / 10)) : null, r = await ask('test', { arch, tier, key: m, now: { sec: now.sec }, sec, p }); if (!alive() || mine !== ask1 || !$('#tout')) return;
      const d = r.pts - r.base, same = Math.abs(d) < 0.05, tight = rowsFor(m).map((x) => ({ x, l: limitAt(game, lib, x, arch, tier, p) })).sort((a, b) => a.l - b.l)[0], sure = r.sure != null && r.sure > r.fast, tie = r.sure != null && Math.abs(r.fast - r.sure) < 0.5;
      $('#tout').innerHTML = `<p class="bigline">With your numbers: <span class="ans">${f1(r.pts)} points</span> a match${same ? ', same as the practice numbers' : `, ${f1(Math.abs(d))} ${d > 0 ? 'more' : 'fewer'} than the practice numbers`}.</p>
        ${V.hbars({ unit: 'pts', fmt: f1, rows: [{ name: 'Your prototype', v: r.pts, color: 'var(--us)' }, { name: 'Practice numbers', v: r.base, color: col(arch) }] })}
        ${tight ? (tight.l > 0 ? meterOf(tight.x, sec, tight.l, WORTH[tight.x.id][0]) : `<p><b>${WORTH[tight.x.id][0]}</b> is not worth it when only ${hits} of 10 tries work, however fast it is.</p>`) : ''}
        ${hasP ? `<h4>What should we work on next?</h4>${V.hbars({ unit: 'pts', fmt: (x) => `+${f1(x)}`, max: Math.max(1, r.fast, r.sure ?? 0) * 1.05, rows: [{ name: 'Faster', note: `${f1(sec * 0.8)} s instead of ${f1(sec)} s`, v: r.fast, best: !sure && !tie }, r.sure == null ? { name: 'More reliable', note: 'already works every time', v: 0, muted: true } : { name: 'More reliable', note: 'works 1 more time in 10', v: r.sure, best: sure && !tie }] })}<p class="hint">${r.fast < 0.05 && (r.sure ?? 0) < 0.05 ? 'Neither one moves the score right now. Try another part.' : tie ? 'About equal, so do whichever is easier to build.' : `${sure ? 'Fixing misses' : 'Speed'} helps more right now. Change your numbers and see if that flips.`}</p>` : ''}`;
    };
    const pickMech = () => {
      const k = S.mech, al = k === 'drive' ? null : alignFor(lib, k, tier, arch), sec = k === 'drive' ? travelFor(lib, 'grid', 'dbl_sub', tier).median : al.mean;
      now = { sec: +f1(sec) || sec, p: k === 'drive' ? null : al.success }; $('#tsec').value = f1(sec); $('#hitbox').hidden = now.p == null; $('#thit').value = now.p == null ? 10 : tenth(now.p);
      $('#tnow').textContent = `Practice numbers: ${f1(now.sec)} s for ${UNIT[k] || 'one cone'}${now.p == null ? '' : `, works about ${tenth(now.p)} times in 10`}.`; calc();
    };
    let typing; onMech = (v) => { S.mech = v; pickMech(); }; $('#tsec').oninput = () => { clearTimeout(typing); typing = setTimeout(calc, 200); }; $('#thit').oninput = () => { $('#hitn').textContent = $('#thit').value; clearTimeout(typing); typing = setTimeout(calc, 120); }; $('#treset').onclick = pickMech;
    $('#watch').onclick = () => { const b = $('#watch'); if (clock) { clearInterval(clock); clock = null; b.textContent = 'Start stopwatch'; b.classList.remove('on'); calc(); return; } const t0 = performance.now(); b.textContent = 'Stop'; b.classList.add('on'); clock = setInterval(() => { const i = $('#tsec'); if (!i || !b.isConnected) { clearInterval(clock); clock = null; return; } i.value = ((performance.now() - t0) / 1000).toFixed(1); }, 100); };
    pickMech();
  }
  let onMech = () => {}; V.onPick('mech', (v) => onMech(v));

  // ================= 4. play matches =================
  async function playLab(alive) {
    const { tier, arch } = S, A = archOf(arch), sets = await scoresOf(tier); if (!alive()) return;
    const s = sets[arch], lo = Math.floor(Math.min(...ids.map((id) => sets[id][0])) / 5) * 5, hi = Math.ceil((Math.max(...ids.map((id) => sets[id].at(-1))) + 1) / 5) * 5, all = s.reduce((x, y) => x + y, 0) / s.length, a10 = q(s, 0.1), a90 = q(s, 0.9), top = [...ids].sort((x, y) => q(sets[y], 0.5) - q(sets[x], 0.5));
    panel(`<div class="answer">In 10 matches, <b>${esc(A.name)}</b> scores <span class="ans">${a10} to ${a90} points</span> about 8 times. One match will be worse, and one better.</div>
      <section class="card try"><h3>Play some matches</h3><p class="say">Guess the score first. Then press a button. Each match drops one brick.</p>
        <div class="row plays">${[1, 10, 25, 100].map((k) => `<button type="button" data-play="${k}">Play ${k}</button>`).join('')}<button type="button" data-play="0" class="quiet">Start over</button></div>
        <div id="pile"></div><p class="cap"><i class="ghost"></i> where the bricks pile up in the long run</p><div id="playout" aria-live="polite"></div></section>
      <section class="card" id="avgcard" hidden><h3>Watch the average settle down</h3><div id="avgline"></div><p class="hint" id="avgsay"></p></section>
      ${V.card('Which robot can we count on?', P.spread(top.map((id) => ({ name: archOf(id).name, pic: pic(id), lo: q(sets[id], 0.1), mid: q(sets[id], 0.5), hi: q(sets[id], 0.9), color: col(id), us: id === arch })), { max: Math.max(...ids.map((id) => q(sets[id], 0.9))) * 1.03 }) + so(`${esc(archOf(top[0]).name)} has the best middle score, ${q(sets[top[0]], 0.5)} points. A short bar means fewer surprises.`), { say: 'Points. The bar holds 8 of every 10 matches. The dashed line is the middle match.' })}
      ${V.fold('Show every robot’s scores (six charts and a table)', `<p class="hint">${MATCHES} sampled matches per robot at ${esc(tierTxt(tier))}: sampled times, real misses, and each match borrows one real run’s form and idle share. Same axes on every chart.</p><div class="sheets narrow">${hists(sets, lo, hi)}</div><div class="scroll"><table class="sheet"><tr><th>Robot</th><th class="n">1 in 10 is below</th><th class="n">Middle (median)</th><th class="n">1 in 10 is above</th><th class="n">Average</th><th class="n">DOF</th></tr>${robots.map((r) => { const x = sets[r.id]; return `<tr class="${r.id === arch ? 'mark' : ''}"><td>${esc(r.name)}</td><td class="n">${q(x, 0.1)}</td><td class="n">${q(x, 0.5)}</td><td class="n">${q(x, 0.9)}</td><td class="n">${f1(x.reduce((a, b) => a + b, 0) / x.length)}</td><td class="n">${r.dof}</td></tr>`; }).join('')}</table></div>`)}`);
    const draw = () => {
      const pl = S.played, k = pl.length, avg = pl.reduce((x, y) => x + y, 0) / (k || 1), off = Math.abs(avg - all);
      V.mount('#pile', (w) => P.bricks({ w, played: pl, all: s, lo, hi, color: col(arch), marks: k >= 2 ? [{ x: avg, label: 'your average' }] : [] }));
      $('#playout').innerHTML = !k ? '' : k === 1 ? `<p class="bigline">Your match: <span class="ans">${Math.round(pl[0])} points</span>. Is that good for this robot? One match can’t tell you.</p>` : V.tiles([{ k: 'Last match', v: Math.round(pl.at(-1)), unit: 'pts', tone: 'star' }, { k: 'Lowest', v: Math.round(Math.min(...pl)), unit: 'pts' }, { k: 'Highest', v: Math.round(Math.max(...pl)), unit: 'pts' }, { k: `Average of ${k}`, v: f1(avg), unit: 'pts' }]);
      let run = 0; const step = Math.max(1, Math.ceil(k / 40)), pts = pl.map((v, i) => ({ x: i + 1, y: (run += v) / (i + 1) })).filter((p) => p.x === 1 || p.x === k || p.x % step === 0).map((p) => ({ ...p, tip: `After ${p.x} ${p.x === 1 ? 'match' : 'matches'}: average ${f1(p.y)} points` }));
      $('#avgcard').hidden = k < 2; if (k < 2) return;
      V.mount('#avgline', (w) => V.lines({ w, h: 220, series: [{ name: 'Your average so far', color: col(arch), bold: true, pts }, { name: 'Long-run average', color: 'var(--muted)', pts: [1, k].map((x) => ({ x, y: all, tip: `Long-run average: ${f1(all)} points` })) }], xTicks: k <= 12 ? pl.map((_, i) => i + 1) : [1, ...[.25, .5, .75, 1].map((f) => Math.round(k * f))], xLabel: 'matches played', yLabel: 'points' }));
      $('#avgsay').textContent = `You’re ${f1(off)} points from the long-run average (${f1(all)}) after ${k} matches. That’s why scouts watch a team many times, not once.`;
    };
    document.querySelector('.plays').onclick = (e) => { const b = e.target.closest('[data-play]'); if (!b) return; const k = +b.dataset.play; if (!k) S.played = []; for (let i = 0; i < k; i++) S.played.push(s[Math.floor(Math.random() * s.length)]); draw(); };
    draw();
  }
  function hists(sets, lo, hi) {
    const bins = (s) => { const b = []; for (let x = lo; x < hi; x += 5) b.push({ x0: x, x1: x + 5, n: 0 }); for (const v of s) b[Math.min(b.length - 1, Math.floor((v - lo) / 5))].n++; return b; }, yMax = Math.max(...ids.map((id) => Math.max(...bins(sets[id]).map((b) => b.n))));
    return robots.map((a) => { const s = sets[a.id]; return `<div><div class="sheet-title">${esc(a.name)}</div><div class="sub">median ${q(s, 0.5)} · 10th–90th ${q(s, 0.1)}–${q(s, 0.9)} · ${a.dof} DOF</div>${bars({ bins: bins(s), color: col(a.id), x0: lo, x1: hi, yMax, marks: [{ x: q(s, 0.5), label: 'median' }], label: `${a.name} score histogram` })}</div>`; }).join('');
  }

  // ================= 5. face-off =================
  V.onPick('foe', (v) => { S.foe = v; redo(); });
  async function duelLab(alive) {
    const { tier, arch } = S, sets = await scoresOf(tier); if (!alive()) return;
    const foe = S.foe && S.foe !== arch ? S.foe : ids.filter((x) => x !== arch).sort((x, y) => q(sets[y], 0.5) - q(sets[x], 0.5))[0]; if (S.foe) setParams({ foe });
    const A = archOf(arch), B = archOf(foe), w = winShare(sets[arch], sets[foe]), n = tenth(w.a), close = Math.abs(w.a - w.b) < 0.1, b = Math.min(tenth(w.b), 10 - n), ties = 10 - n - b, lo = Math.floor(Math.min(sets[arch][0], sets[foe][0]) / 5) * 5, hi = Math.ceil((Math.max(sets[arch].at(-1), sets[foe].at(-1)) + 1) / 5) * 5;
    const face = (id, word) => `<div class="face${id ? '' : ' tie'}">${id ? V.robotPic(archOf(id), { size: 34, color: col(id) }) : '<b>=</b>'}<small>${word}</small></div>`, seats = [...Array(n).fill(face(arch, 'wins')), ...Array(ties).fill(face('', 'tie')), ...Array(b).fill(face(foe, 'wins'))];
    panel(`${V.chips('foe', 'Second robot', robots.filter((a) => a.id !== arch).map((a) => ({ v: a.id, label: a.name, pic: V.robotPic(a, { size: 56, color: col(a.id) }) })), foe)}
      <div class="answer"><b>${esc(A.name)}</b> outscores <b>${esc(B.name)}</b> in about <span class="ans">${n} of 10</span> matches. ${close ? 'That’s close to a coin flip.' : ''}</div>
      ${V.card('Ten matches between them', `<div class="ring2"><div class="corner" style="--c:${col(arch)}">${pic(arch, 110)}<b>${esc(A.name)}</b><span>${f1(w.avgA)} points on average</span></div><div class="mid"><div class="faces">${seats.join('')}</div></div><div class="corner" style="--c:${col(foe)}">${pic(foe, 110)}<b>${esc(B.name)}</b><span>${f1(w.avgB)} points on average</span></div></div>
        <p class="hint">${w.tie >= 0.005 ? `${pct(w.tie)} of matches are ties. ` : ''}Every score of one robot is matched with every score of the other.</p>${so(close ? 'Too close to call, so pick the one that is easier to build and fix.' : n === 0 || n === 10 ? 'This one is lopsided. Luck alone almost never flips it.' : 'The better robot still loses some matches. That is luck, not a broken robot.')}`)}
      ${V.card('Where their scores overlap, luck decides', '<div id="over"></div>')}
      ${V.card('Every match-up', matrix(sets, arch, foe), { say: 'Wins out of 10 for the robot on the left. Tap a square to see that pair.' })}`);
    V.mount('#over', (wd) => P.twoHists({ w: wd, a: { name: A.name, s: sets[arch], color: col(arch) }, b: { name: B.name, s: sets[foe], color: col(foe) }, lo, hi }));
    $('#vsall').onclick = (e) => { const c = e.target.closest('[data-pair]'); if (!c) return; [S.arch, S.foe] = c.dataset.pair.split('|'); S.played = []; pickers(); redo(); };
  }
  function matrix(sets, arch, foe) {
    const shade = (v) => (v >= 0.5 ? `color-mix(in srgb, var(--accent) ${Math.round((v - .5) * 130)}%, var(--bg))` : `color-mix(in srgb, var(--robot-1) ${Math.round((.5 - v) * 130)}%, var(--bg))`);
    return `<div class="scroll"><table class="vsall" id="vsall"><tr><th></th>${robots.map((b) => `<th scope="col">${pic(b.id, 38)}<span class="sr">${esc(b.name)}</span></th>`).join('')}</tr>${robots.map((a) => `<tr><th scope="row">${pic(a.id, 38)}<span>${esc(a.name)}</span></th>${robots.map((b) => { if (a === b) return '<td class="self">–</td>'; const v = winShare(sets[a.id], sets[b.id]).a; return `<td><button type="button" data-pair="${a.id}|${b.id}" class="${a.id === arch && b.id === foe ? 'on' : ''}" style="background:${shade(v)}" aria-label="${esc(a.name)} beats ${esc(b.name)} in ${tenth(v)} of 10 matches">${tenth(v)}</button></td>`; }).join('')}</tr>`).join('')}</table></div>`;
  }

  // ================= 6. the charge station ranking point =================
  V.onPick('dock', (v) => { S.dock = v; redo(); });
  document.addEventListener('change', (e) => { const m = /^(ra|rt)([123])$/.exec(e.target.id || ''); if (!m) return; S.team[m[2] - 1][m[1] === 'ra' ? 'arch' : 'tier'] = e.target.value; busy(async () => { const id = e.target.id; await go(); document.getElementById(id)?.focus({ preventScroll: true }); }); });
  async function rpLab() {
    const T = S.team, dock = +S.dock, E = Object.fromEntries(game.actions.map((a) => [a.id, a.points])), AU = E.balance_auto, EN = E.balance_end, odds = (rs) => rpOdds(game, lib, rs, { dockedShare: dock }), r = odds(T), n = tenth(r.activation), who = (i) => (i ? `Partner ${i}` : 'We');
    setParams({ r1: `${T[0].arch}:${T[0].tier}`, r2: `${T[1].arch}:${T[1].tier}`, r3: `${T[2].arch}:${T[2].tier}`, dock });
    const ideas = T.map((x, i) => ((r.bots[i].auto || r.bots[i].end) && r.bots[i].p < 0.995 ? { t: `${who(i)} practice${i ? 's' : ''} balancing`, note: 'works 1 more time in 10', full: `${who(i)} practice${i ? 's' : ''} balancing: works 1 more time in every 10`, v: odds(T.map((y, j) => (j === i ? { ...y, p: Math.min(1, r.bots[i].p + 0.1) } : y))).activation } : null)).filter(Boolean);
    if (r.autoBot) ideas.push({ t: 'Nobody balances in auto', note: 'the first 15 seconds', full: 'Nobody balances in auto', v: odds(T.map((y) => ({ ...y, noAuto: true }))).activation });
    ideas.sort((x, y) => y.v - x.v); const best = ideas[0], up = best && best.v > r.activation + 0.01, ways = [[AU.ok, 0, 1, 0], [AU.ok, 0, 1, 1], [AU.ok, 0, 2, 0], [AU.fail, 1, 2, 0], [0, 2, 3, 0], [0, 2, 2, 0]].map(([a, k, ok, fail]) => ({ a, k, ok, fail, t: a + ok * EN.ok + fail * EN.fail }));
    const keys = Object.keys(r.counts).map(Number).sort((a, b) => a - b), n100 = (x) => Math.round(x * 100), can = r.bots.filter((b) => b.end).length;
    const need = Math.max(...ways.map((x) => x.t), ACTIVATION), block = (v, cls, txt) => (v ? `<i class="${cls}" style="width:${(v / need * 100).toFixed(1)}%">${txt}</i>` : '');
    const opts = (list, v) => list.map(([id, name]) => `<option value="${esc(id)}"${id === v ? ' selected' : ''}>${esc(name)}</option>`).join('');
    panel(`<div class="team">${T.map((x, i) => `<div class="mate" style="--c:${col(x.arch)}"><span class="tagline">${i ? `Partner ${i}` : 'Us'}</span>${V.robotPic(archOf(x.arch), { size: 92, color: col(x.arch) })}<select id="ra${i + 1}" aria-label="${i ? `Partner ${i}` : 'Our'} robot">${opts(robots.map((a) => [a.id, a.name]), x.arch)}</select><select id="rt${i + 1}" aria-label="${i ? `Partner ${i}` : 'Our'} level">${opts(tiers.map((t) => [t.id, `${V.tierWord(t)} (${t.label})`]), x.tier)}</select><small>${r.bots[i].end || r.bots[i].auto ? `balances ${tenth(r.bots[i].p)} of 10 tries` : 'can’t balance'}</small></div>`).join('')}</div>
      <div class="answer">This alliance earns the charge station ${V.term('ranking point')} in about <span class="ans">${n} of 10</span> matches.</div>
      ${V.card(`${r.maxPts < ACTIVATION ? 'Out of reach with these robots' : 'Ten matches with this alliance'}`, `${P.balanceTen(n)}${V.chips('dock', 'A balance fails. Is the robot still on the platform?', [{ v: '1', label: 'Always', sub: `game file: ${AU.fail} auto, ${EN.fail} end` }, { v: '0.25', label: '1 time in 4', sub: 'research notes' }, { v: '0', label: 'Never', sub: 'it rolls off' }], S.dock)}`, { say: 'A ranking point moves a team up the standings even when it loses the match.' })}
      ${V.card('How do we raise it?', ideas.length ? V.hbars({ unit: 'of 100', fmt: n100, max: 1, rows: [{ name: 'Now', v: r.activation, color: 'var(--muted)' }, ...ideas.map((x, i) => ({ name: x.t, note: x.note, v: x.v, best: !i && up, color: x.v >= r.activation ? 'var(--accent)' : 'var(--robot-1)' }))] }) + so(up ? `Best idea here: ${best.t[0].toLowerCase()}${best.t.slice(1)}. It lifts the odds from ${n100(r.activation)} to ${n100(best.v)} of 100.` : r.activation >= 0.95 ? 'We nearly always get it. Spend practice time somewhere else.' : 'No single change here moves the odds. Look for partners that balance.') : '<p>None of these robots can balance. Pick a partner that can.</p>', { say: 'Matches with the ranking point, out of 100.' })}
      ${V.card(`Six ways to try for ${ACTIVATION} points`, `<ul class="key"><li><i class="k-a"></i>auto</li><li><i class="k-e"></i>level at the end</li><li><i class="k-d"></i>on, but not level</li></ul><div class="ways">${ways.map((x) => `<div class="way"${V.tip(`Auto: ${['1 robot level', '1 robot on, not level', 'nobody'][x.k]} (${x.a}). End: ${x.ok} level${x.fail ? `, ${x.fail} on but not level` : ''} (${x.ok * EN.ok + x.fail * EN.fail}). Total ${x.t}.`)}><span class="wt">${block(x.a, x.k ? 'k-d' : 'k-a', x.a)}${block(EN.ok, 'k-e', EN.ok).repeat(x.ok)}${block(EN.fail, 'k-d', EN.fail).repeat(x.fail)}<u style="left:${(ACTIVATION / need * 100).toFixed(1)}%"></u></span><span class="${x.t >= ACTIVATION ? 'ok' : 'no'}">${x.t >= ACTIVATION ? '✓' : '✗'} ${x.t}</span></div>`).join('')}</div>${so(`Balance once in auto and twice at the end, and it’s ours.${can < 2 ? ' This alliance has too few robots that can.' : ''}`)}`, { say: 'Each block is one robot on the charge station. Get past the upright line. ' + receipt('activation', 'p. 48') })}
      ${V.fold('Show the charge station numbers and how they are counted', `<div class="tabs2"><div class="scroll"><table class="sheet"><caption>Charge station by robot</caption><tr><th></th><th>Robot</th><th>Tier</th><th>Engage success</th><th>Auto</th><th>Endgame</th></tr>${r.bots.map((b, i) => `<tr><td>${i ? `Partner ${i}` : 'Us'}</td><td>${esc(b.name)}</td><td class="nw">${esc(tierTxt(b.tier))}</td><td class="c">${b.end || b.auto ? `${pct(b.p)} <span class="sub">(${b.n})</span>` : '–'}</td><td class="c">${r.autoBot === b ? 'engages' : b.auto ? 'mobility' : '–'}</td><td class="c">${b.end ? 'engages' : 'parks'}</td></tr>`).join('')}</table>
        <table class="sheet"><caption>Ranking points</caption><tr><th>Ranking point</th><th>Needs</th><th>Odds</th><th>Why</th></tr><tr class="${r.activation >= 0.5 ? 'mark' : ''}"><td>Activation</td><td class="nw">${ACTIVATION} charge station pts</td><td class="c"><b>${pct(r.activation)}</b></td><td>mean ${f1(r.mean)} pts, best case ${r.maxPts}${r.maxPts < ACTIVATION ? ': out of reach with these robots' : ''}</td></tr><tr><td>Sustainability</td><td class="nw">${r.linksNeeded} links (${r.linksCoop} with co-op)</td><td class="c">–</td><td>every row links, so up to ${r.maxLinks}; it depends on the cones scored, so see <a href="holes.html#room">Alliances</a> for how often alliances get there.</td></tr></table>
        <table class="sheet"><caption>Can we get to ${ACTIVATION}?</caption><tr><th>In auto</th><th>In the endgame</th><th class="n">Points</th><th>Enough?</th></tr>${ways.map((x) => `<tr class="${x.t >= ACTIVATION ? 'mark' : ''}"><td>${['1 robot level', '1 robot on, not level', 'nobody'][x.k]}: ${x.a}</td><td>${x.ok} level${x.fail ? `, ${x.fail} on but not level` : ''}: ${x.ok * EN.ok + x.fail * EN.fail}</td><td class="n">${x.t}</td><td class="c">${x.t >= ACTIVATION ? 'yes' : 'no'}</td></tr>`).join('')}</table>
        <table class="sheet"><caption>What would change our odds?</caption><tr><th>Idea</th><th class="n">Now</th><th class="n">Then</th></tr>${ideas.length ? ideas.map((x, i) => `<tr class="${!i && up ? 'mark' : ''}"><td>${x.full}</td><td class="n">${pct(r.activation)}</td><td class="n">${pct(x.v)}</td></tr>`).join('') : '<tr><td colspan="3" class="sub">None of these robots can balance.</td></tr>'}</table></div>
        <div class="scroll"><table class="sheet"><caption>Charge station points, ${r.n.toLocaleString()} sampled matches</caption><tr><th class="n">Points</th><th class="n">Matches</th><th class="n">Share</th><th></th></tr>${keys.map((k) => `<tr class="${k >= ACTIVATION ? 'mark' : ''}"><td class="n">${k}</td><td class="n">${r.counts[k].toLocaleString()}</td><td class="n">${pct(r.counts[k] / r.n)}</td><td>${k >= ACTIVATION ? 'activation' : ''}</td></tr>`).join('')}</table></div></div>
        <ul><li>Auto: only one robot’s dock or engage counts (${AU.ok} engaged, ${AU.fail} docked), so the robot with the best engage rate goes.</li><li>Endgame: every robot that can balance tries (${EN.ok} engaged, ${EN.fail} docked).</li><li>Each robot engages on its own with its level’s measured success rate. On the real field one level station engages everyone on it, so this is a simplification ${receipt('level', 'p. 47')}.</li><li>10,000 sampled matches, seeded, so the numbers repeat.</li><li>The other bonus point, sustainability, needs ${r.linksNeeded} links, or ${r.linksCoop} when both alliances earn the co-op bonus.</li></ul>`)}`);
  }

  pickers(); return redo();
}
