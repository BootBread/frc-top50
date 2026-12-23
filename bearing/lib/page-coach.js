// "Beat the planner" on the Match page: the student calls every trip on the same clock and the same average times the planner uses.
// Choices replay through planMatch({ choices }), so both sides are scored by the same code.
import { planMatch } from '../shared/model.js';
import { esc, f1 } from './ui.js';
import { nodeGrid, robotVar } from './viz.js';
import { strip, axisRow, SOURCE } from './page-match.js';

const ROWS = ['high', 'mid', 'low'], ROW = { high: 'High row', mid: 'Middle row', low: 'Low row', mix: 'Split' }, pts = (v) => `+${v < 10 && Math.abs(v - Math.round(v)) > .05 ? v.toFixed(1) : Math.round(v)}`, plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export function coach({ el, game, lib, arch, tier, plan }) {
  let picks = [], shown = false;
  const END = game.match.length, color = robotVar(game, arch), run = (c) => planMatch(game, lib, arch, tier, { choices: c, fixedStrategy: true });
  const parse = (o) => { const pick = o.seq.filter((x) => x.startsWith('pickup')), score = o.seq.filter((x) => x.startsWith('score')).map((x) => x.slice(6)); return { src: pick[0] ?? null, n: pick.length, row: !score.length ? null : new Set(score).size > 1 ? 'mix' : score[0], split: score.map((r) => ({ high: 'high', mid: 'middle', low: 'low' }[r])).join(' + ') }; };
  const plain = (s) => { const p = parse(s); return !p.row ? ({ 'Mobility + auto balance': 'Leave the zone, then balance', 'Auto balance': 'Balance in auto', 'Endgame balance': 'Balance at the end' }[s.label] ?? s.label) : `${p.src ? `${SOURCE[p.src]}${p.n > 1 ? ` ×${p.n}` : ''} → ` : 'Starting cone → '}${p.row === 'mix' ? p.split : ROW[p.row].toLowerCase()}`; };
  function draw() {
    const now = run(picks), ask = now.ask, left = Math.max(0, Math.round(now.left));
    const head = `<div class="co-top"><div class="co-n"><small>Time left</small><b>${ask ? `${left} s` : 'Over'}</b></div><div class="co-n"><small>Your points</small><b>${Math.round(now.total)}</b></div><div class="co-n"><small>Planner</small><b>${ask ? '?' : Math.round(plan.total)}</b></div><div class="co-g">${nodeGrid(now.filled)}</div></div>`;
    const lane = (p, name) => `<div class="co-l"><span>${name}</span>${strip(game, p, { color })}</div>`, axis = `<div class="co-l"><span></span>${axisRow(game)}</div>`;
    if (!ask) { el.innerHTML = head + lane(now, 'You') + lane(plan, 'Planner') + axis + verdict(now) + `<div class="co-b"><button type="button" class="bigbtn main" data-co="again">Play again</button>${picks.length ? '<button type="button" class="bigbtn" data-co="undo">Take back the last call</button>' : ''}</div>`; return; }
    // what each call is worth right now: play it and look at the difference
    const opts = ask.options.map((o) => { const r = run([...picks, o.id]); return { ...o, ...parse(o), gain: (r.steps[picks.length]?.pts ?? 0), link: r.links > now.links }; });
    const cell = (o) => (o ? `<button type="button" data-pick="${esc(o.id)}" aria-label="${esc(plain(o))}: ${Math.round(o.time)} seconds, ${pts(o.gain)} points${o.link ? ', finishes a link' : ''}${o.closes ? ', then no time to balance or park' : ''}"><b>${pts(o.gain)}</b><span>${Math.round(o.time)} s</span>${o.link ? '<em>link</em>' : ''}${o.closes ? '<em class="late">too late to finish</em>' : ''}</button>` : '<span class="none">–</span>');
    const trips = opts.filter((o) => o.row), single = opts.filter((o) => !o.row), cols = [...ROWS, 'mix'].filter((r) => trips.some((o) => o.row === r)), lines = [...new Set(trips.map((o) => `${o.src}|${o.n}`))];
    const table = trips.length ? `<div class="scroll"><table class="co-t"><tr><th></th>${cols.map((r) => `<th>${ROW[r]}</th>`).join('')}</tr>${lines.map((k) => { const [src, n] = k.split('|'); return `<tr><th>${src === 'null' ? 'The cone we start with' : `${SOURCE[src]}${+n > 1 ? `, ${n} cones` : ''}`}</th>${cols.map((r) => `<td>${cell(trips.find((o) => `${o.src}|${o.n}` === k && o.row === r))}</td>`).join('')}</tr>`; }).join('')}</table></div>` : '';
    const end = ask.end, name = end?.id === 'balance_end' ? 'balance' : 'park', auto = now.t < game.match.auto || ask.t < game.match.auto;
    el.innerHTML = `${head}${now.steps.length ? lane(now, 'You') + axis : ''}<p class="co-q">${!picks.length ? 'Auto starts. What is the first move?' : auto ? 'Still in auto. What next?' : 'What next?'}</p>${table}<div class="co-b">${single.map((o) => `<button type="button" class="bigbtn" data-pick="${esc(o.id)}">${esc(o.label === 'Mobility + auto balance' ? 'Leave the zone, then balance' : 'Balance now')}: ${pts(o.gain)}, ends auto</button>`).join('')}<button type="button" class="bigbtn" data-pick="end">${end?.fits ? `Stop and ${name}: ${pts(end.pts)}, ${Math.round(end.time)} s` : 'Stop here'}</button>${picks.length ? '<button type="button" class="bigbtn" data-co="undo">Take back</button>' : ''}</div>`;
  }
  function verdict(me) {
    const d = Math.round(me.total) - Math.round(plan.total), rate = (s) => s.pts / s.dt; let k = 0; while (k < me.steps.length && k < plan.steps.length && me.steps[k].label === plan.steps[k].label) k++;
    const a = me.steps[k], b = plan.steps[k], win = d > 0 ? `You beat it by ${plural(d, 'point')}.` : d === 0 ? 'A tie with the planner.' : `The planner wins by ${plural(-d, 'point')}.`;
    const split = a && b ? `<p>You first split at ${Math.round(b.t0)} seconds. You: ${esc(plain(a))}, ${pts(a.pts)} in ${Math.round(a.dt)} s (${rate(a).toFixed(2)} a second). Planner: ${esc(plain(b))}, ${pts(b.pts)} in ${Math.round(b.dt)} s (${rate(b).toFixed(2)} a second).</p>` : a ? '<p>You kept going after the planner stopped.</p>' : b ? `<p>You stopped with ${Math.round(me.left)} seconds left. The planner still had time for ${esc(plain(b).toLowerCase())}.</p>` : '<p>Same calls, start to finish.</p>';
    const why = d > 0 ? 'It can be beaten: it takes the trip that pays best right now, without looking further ahead.' : d === 0 ? 'Can you find a point it missed? It takes the trip that pays best right now, without looking further ahead.' : a && b && rate(a) >= rate(b) ? 'Your trip was better at that moment, but look at what it left for later: links, full rows and the time at the end.' : 'Points per second is the first thing to compare. Then links and the last trip.';
    return `<div class="co-v" role="status"><p><b>${win}</b></p>${split}<p>${why}</p></div>`;
  }
  el.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.pick) picks.push(b.dataset.pick); else if (b.dataset.co === 'undo') picks.pop(); else if (b.dataset.co === 'again') picks = []; else return; draw(); (el.querySelector('.co-v button, [data-pick], [data-co]'))?.focus({ preventScroll: true }); };
  el.innerHTML = `<button type="button" class="bigbtn main" data-co="again">Start the clock</button>`;
}
