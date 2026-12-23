// Pictures for The data page (timing.html): where a try goes, one try up close, and how a pile of tries becomes one time.
import { esc, receipt } from './ui.js';
import { route, along } from '../shared/path.js';
import { tip } from './viz.js';

const s1 = (x) => `${+x.toFixed(1)} s`;
const PLAIN = { intake_floor: 'Pick up a standing cone', intake_tipped: 'Pick up a tipped cone', intake_shelf: 'Pick up from the shelf', intake_chute: 'Pick up from the chute', place_high: 'Place a high cone', place_mid: 'Place a middle cone', place_low: 'Place a low cone', balance: 'Balance', park: 'Park' };
export const plain = (game, tc) => PLAIN[tc] ?? game.timeClasses[tc]?.label ?? tc;
export const SURE = { solid: ['●', '30 tries or more'], rough: ['◐', '10 to 29 tries'], guess: ['○', 'fewer than 10 tries'] };

// what happened to every try in the file
export function sortTries(data, lib) {
  const n = { practice: 0, video: 0, extra: 0, held: lib.checks.outliers.length, used: 0 }; let sim = 0;
  for (const a of data.actions) { const r = data.runs.get(a.run_id) ?? {}; if (r.practice) n.practice++; else if (r.source === 'video') n.video++; else { sim++; if (a.retry || a.buzzer) n.extra++; } }
  n.used = sim - n.extra - n.held;
  return n;
}

// a real try from the file: it leaves, it arrives, it is done
export function exampleTry(data) {
  const ok = (a) => a.result === 'ok' && !a.retry && !a.defended && !(data.runs.get(a.run_id) ?? {}).practice;
  return data.actions.find((a) => ok(a) && a.time_class !== 'drive' && a.t_arrive - a.t_start > 3 && a.t_end - a.t_arrive > 1.5) ?? data.actions.find((a) => ok(a) && a.t_end > a.t_arrive && a.t_arrive > a.t_start) ?? data.actions[0];
}
export function stamps(a, game, w) {
  const h = 150, L = 34, R = w - 34, X = (t) => L + (t - a.t_start) / (a.t_end - a.t_start || 1) * (R - L), y = 74, xs = [a.t_start, a.t_arrive, a.t_end].map(X), drive = a.t_arrive - a.t_start, work = a.t_end - a.t_arrive;
  const seg = (x0, x1, c, name, t) => (x1 - x0 < 3 ? '' : `<rect x="${x0}" y="${y - 17}" width="${Math.max(0, x1 - x0)}" height="34" fill="${c}"${tip(`${name}: ${s1(t)}`)}/><text x="${(x0 + x1) / 2}" y="${y - 27}" text-anchor="middle" class="ax ink">${name} ${s1(t)}</text>`);
  const pin = (x, name, t, an) => `<line x1="${x}" x2="${x}" y1="${y - 22}" y2="${y + 26}" stroke="var(--ink)" stroke-width="2.5"/><circle cx="${x}" cy="${y + 26}" r="5" fill="var(--ink)"/><text x="${x + (an === 'start' ? -6 : an === 'end' ? 6 : 0)}" y="${y + 48}" text-anchor="${an}" class="ax ink">${name}</text><text x="${x + (an === 'start' ? -6 : an === 'end' ? 6 : 0)}" y="${y + 64}" text-anchor="${an}" class="ax">${s1(t)}</text>`;
  return `<svg class="viz" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="One try: ${s1(drive)} of driving, then ${s1(work)} to do it">${seg(xs[0], xs[1], 'var(--line-strong)', 'Drive', drive)}${seg(xs[1], xs[2], 'var(--accent)', 'Do it', work)}${pin(xs[0], 'Leaves', a.t_start, 'start')}${pin(xs[1], 'Arrives', a.t_arrive, 'middle')}${pin(xs[2], 'Done', a.t_end, 'end')}</svg>`;
}

// many tries at one action, as bars; the dark ones are where 8 of 10 tries land and the line is the middle
export function pile({ w, s, color = 'var(--accent)' }) {
  const h = 220, m = { l: 14, r: 14, t: 34, b: 40 }, hi = s.samples.at(-1), width = [.1, .2, .25, .5, 1, 2, 5].find((q) => hi / q <= Math.max(10, Math.min(26, w / 18))) ?? 10, k = Math.max(1, Math.ceil(hi / width + 1e-9)), bin = Array(k).fill(0);
  for (const x of s.samples) bin[Math.min(k - 1, Math.floor(x / width))]++;
  const X = (x) => m.l + x / (k * width) * (w - m.l - m.r), Y = (n) => h - m.b - n / Math.max(...bin) * (h - m.t - m.b), st = [.2, .5, 1, 2, 5, 10, 20].find((q) => k * width / q <= Math.max(3, w / 70)) ?? 50; let g = '';
  bin.forEach((n, i) => { if (n) g += `<rect x="${X(i * width) + 1}" y="${Y(n)}" width="${Math.max(1, X(width) - X(0) - 2)}" height="${Y(0) - Y(n)}" rx="2" fill="${(i + .5) * width >= s.p10 && (i + .5) * width <= s.p90 ? color : 'var(--tier-3)'}"${tip(`${n} ${n === 1 ? 'try' : 'tries'} took ${+(i * width).toFixed(2)} to ${+((i + 1) * width).toFixed(2)} s`)}/>`; });
  g += `<line x1="${m.l}" x2="${w - m.r}" y1="${h - m.b}" y2="${h - m.b}" class="bl"/>`; for (let x = 0; x <= k * width + 1e-9; x += st) g += `<text x="${X(x)}" y="${h - m.b + 18}" text-anchor="middle" class="ax">${+x.toFixed(1)}</text>`;
  g += `<line x1="${X(s.median)}" x2="${X(s.median)}" y1="${m.t - 6}" y2="${h - m.b}" stroke="var(--ink)" stroke-width="2.5"/><text x="${X(s.median)}" y="${m.t - 13}" text-anchor="middle" class="ax ink">middle: ${s1(s.median)}</text><text x="${w / 2}" y="${h - 4}" text-anchor="middle" class="ax">seconds</text>`;
  return `<svg class="viz" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${s.n} tries. The middle one took ${s1(s.median)}; 8 of 10 took ${s1(s.p10)} to ${s1(s.p90)}">${g}</svg>`;
}

// middle time and usual range on a shared scale; the shape of the dot says how sure we are
export const span = (s, max, color, sure) => { const X = (x) => Math.min(100, x / max * 100).toFixed(1); return `<span class="rt"><s style="left:${X(s.p10)}%;width:${(X(s.p90) - X(s.p10)).toFixed(1)}%;background:${color}"></s><i class="${sure}" style="left:${X(s.median)}%;--c:${color}"></i></span>`; };
export const ticks = (max) => { const st = [.5, 1, 2, 5, 10, 20].find((q) => max / q <= 6) ?? 50, out = []; for (let x = 0; x <= max; x += st) out.push(x); return out; };

// time labels to lay over the kit's field map (same scale as fieldMap: 10 px border)
export function onField(game, w, trips) {
  const F = game.field, p = 10, k = (w - 2 * p) / F.length, small = w < 520;
  return trips.map((t) => { const q = along(route(game, t.from, t.to), t.at ?? .5); return `<text x="${p + q.x * k}" y="${p + (F.width - q.y) * k - 8 + (t.dy ?? 0)}" text-anchor="middle" class="ax ink halo" style="font-size:${small ? 13 : 17}px;font-weight:700">${esc(t.time)}</text>`; }).join('');
}

// where each action time comes from: real stopwatch data beside ours at the same level of team, then the jobs nobody timed
export function timesHtml(T, game, plain) {
  const t = Object.entries(T.times).filter(([k]) => k !== 'drive' && k !== 'park'), sw = t.filter(([, v]) => v.timed), max = Math.max(...sw.map(([, v]) => v.timed.p90)) * 1.05, X = (x) => `${(100 * x / max).toFixed(1)}%`, f = (x) => x.toFixed(1), less = (v) => v.timed.minus || 0;
  const rows = sw.map(([k, v]) => { const m = v.timed, d = less(v); return `<div><b>${esc(plain(game, k))}</b><small>${m.n} tries by one team</small></div><div class="sw-t" role="img" aria-label="${esc(plain(game, k))}: stopwatch ${f(m.median - d)} seconds, 8 of 10 tries from ${f(m.p10 - d)} to ${f(m.p90 - d)}. BEARing said ${f(m.ours)}, now ${f(m.now)}."><s style="left:${X(m.p10 - d)};width:${X(m.p90 - m.p10)}"></s><i class="old" style="left:${X(m.ours)}"></i><i class="tm" style="left:${X(m.median - d)}"></i><i style="left:${X(m.now)}"></i></div><div><b>${f(m.now)} s</b> <small style="display:inline">was ${f(m.ours)} s. Stopwatch: ${f(m.median - d)} s</small></div>`; }).join('');
  const list = (kind) => t.filter(([, v]) => v.kind === kind).map(([k, v]) => `<p><b>${esc(plain(game, k))}.</b> ${esc(v.why).replace('46 in.', `46 in ${receipt('node-high', 'p. 26')}.`)}</p>`).join('');
  return `<h3>Which times were really timed?</h3><p class="say">${['None', 'One', 'Two', 'Three', 'Four', 'Five'][sw.length] ?? sw.length} of them, by <a href="${esc(T.team.url)}">team ${T.team.team} in ${T.team.season}</a>. They beat ${T.team.better} of 100 teams that year (match13), so we compare them with our robots at that level.</p>
    <ul class="key"><li><i style="background:var(--cone)"></i>stopwatch, 8 of 10 tries</li><li><i style="background:var(--bg);box-shadow:inset 0 0 0 3px var(--accent)"></i>our old guess</li><li><i style="background:var(--accent)"></i>what we use now</li></ul><div class="sw">${rows}</div><p class="so">We moved most of the way to the stopwatch, not all of it. One robot in another game is a good clue, not proof.</p>
    <div class="why3"><div><h4>● Timed for real</h4>${list('stopwatch')}</div><div><h4>◐ Moves with a timed one</h4>${list('cousin')}</div><div><h4>○ Still our guess. Time these first</h4>${list('estimate')}</div></div>`;
}
