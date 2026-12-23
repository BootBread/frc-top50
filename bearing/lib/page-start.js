// Pictures for the start page (index.html): the game on one field, 100 teams as dots, and a tiny live preview per step.
// Everything is read from the game file or worked out by the same engine the other pages use.
import { esc, receipt } from './ui.js';
import { robotPic, robotVar, tierVar, tierWord, fieldMap } from './viz.js';
import { CONE } from './page-cycles.js';

// ---------- the game in one picture ----------
const pin = (x, y, n, r = 13) => `<g><circle cx="${x}" cy="${y}" r="${r}" fill="var(--ink)" stroke="var(--bg)" stroke-width="2.5"/><text x="${x}" y="${y + 5}" text-anchor="middle" style="fill:var(--bg);font-size:14px;font-weight:700">${n}</text></g>`;
export const pinDot = (n) => `<span class="pin">${n}</span>`;
export function gameField(game, w) {
  const k = (w - 20) / game.field.length, X = (x) => 10 + x * k, Y = (y) => 10 + (game.field.width - y) * k, Z = game.zones, small = w < 520, out = game.community.maxX, r = small ? 10 : 13;
  const leave = `<path d="M${X(out - 5)} ${Y(1.9)}H${X(out + 4.4)}" stroke="var(--ink)" stroke-width="2.5" fill="none"/><path d="M${X(out + 4.4) + 7} ${Y(1.9)}l-9-5v10z" fill="var(--ink)"/>`;
  return fieldMap(game, { w, labels: ['grid', 'staged', 'dbl_sub', 'sgl_sub', 'lz_floor'], trips: [{ from: 'dbl_sub', to: 'grid', color: 'var(--accent)', dash: '2 9', wide: 4, label: 'One trip: grab a cone, drive back, score it' }],
    extra: pin(X(2.25), Y(14.6), 1, r) + pin(X(Z.charge.x), Y(Z.charge.y - 1.6), 2, r) + leave + pin(X(out - 5), Y(1.9), 3, r) });
}
// 150 seconds to scale: the robot drives itself, then people drive
export const clock = (game) => { const { auto, length } = game.match; return `<div class="clock" role="img" aria-label="A match is ${length} seconds: ${auto} on its own, then ${length - auto} with drivers"><i style="flex:${auto}"></i><i style="flex:${length - auto}">${length - auto} seconds: people drive</i></div><p class="clocknote"><b>${auto} seconds: the robot drives itself</b> ${receipt('auto', 'p. 44')}</p>`; };

// ---------- 100 teams, spread the way a bell curve says ----------
const cdf = (z) => { const t = 1 / (1 + .2316419 * Math.abs(z)), d = .3989423 * Math.exp(-z * z / 2), p = d * t * (.3193815 + t * (-.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
const inv = (p) => { let a = -4, b = 4; for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (cdf(m) < p) a = m; else b = m; } return (a + b) / 2; };
export const pctOf = (t) => parseFloat(t.level.match(/([\d.]+)\w* pct/)?.[1] ?? '50');
export function teamDots(game, tier, w) {
  const step = .25, m = { l: 8, r: 8, t: 46, b: 30 }, lo = -2.75, hi = 3.1, k = (w - m.l - m.r) / (hi - lo), d = Math.min(k * step, 24), bins = {}, sel = game.tiers.find((t) => t.id === tier), beat = Math.round(pctOf(sel));
  const dots = Array.from({ length: 100 }, (_, i) => { const z = inv((i + .5) / 100), b = Math.floor(z / step + 1e-9); return { i, b, n: (bins[b] = (bins[b] ?? 0) + 1) - 1 }; }), tall = Math.max(...Object.values(bins)), h = m.t + tall * d + m.b, X = (z) => m.l + (z - lo) * k;
  let g = `<line x1="${m.l}" x2="${w - m.r}" y1="${h - m.b + 1}" y2="${h - m.b + 1}" class="bl"/>`;
  for (const o of dots) g += `<circle cx="${(X(o.b * step) + k * step / 2).toFixed(1)}" cy="${(h - m.b - d / 2 - o.n * d).toFixed(1)}" r="${(d / 2 - 1).toFixed(1)}" ${o.i < beat ? `fill="var(--accent)"` : `fill="var(--bg)" stroke="var(--line-strong)" stroke-width="1.5"`}/>`;
  const used = []; // names that would run into each other are left out; the picked level always shows
  for (const t of [sel, ...game.tiers.filter((x) => x !== sel)]) { const x = X(inv(pctOf(t) / 100)), on = t === sel, half = tierWord(t).length * 3.5 + 4, cx = Math.min(x, w - half), free = used.every(([a, b]) => cx + half < a || cx - half > b); if (free) used.push([cx - half, cx + half]); g += `<line x1="${x}" x2="${x}" y1="${on ? 24 : h - m.b}" y2="${h - m.b + 7}" stroke="var(--ink)" stroke-width="${on ? 2.5 : 1.5}"/>${free ? `<text x="${cx}" y="${h - 8}" text-anchor="middle" class="ax${on ? ' ink' : ''}">${esc(tierWord(t))}</text>` : ''}`; if (on) { const e = x + 175 > w; g += `<text x="${x + (e ? -8 : 8)}" y="32" text-anchor="${e ? 'end' : 'start'}" class="ax ink halo" style="font-size:15px">beats ${beat} of 100 teams</text>`; } }
  return `<svg class="viz" width="${w}" height="${h.toFixed(0)}" viewBox="0 0 ${w} ${h.toFixed(0)}" role="img" aria-label="100 teams as dots, weakest on the left. ${esc(tierWord(sel))} beats ${beat} of them.">${g}</svg>`;
}

// ---------- step previews: small, live, one idea each ----------
export const miniBars = (rows, fmt) => { const top = Math.max(...rows.map((r) => r.v), .001); return `<div class="mb">${rows.map((r) => `<span>${esc(r.name)}</span><i><u style="width:${(100 * Math.max(0, r.v) / top).toFixed(0)}%${r.color ? `;background:${r.color}` : ''}"></u></i><b>${fmt(r.v)}</b>`).join('')}</div>`; };
export function miniMatch(game, plan) {
  const L = game.match.length, X = (t) => t / L * 300; let g = `<rect width="300" height="40" y="14" rx="6" fill="var(--surface)"/><rect width="${X(game.match.auto)}" y="14" height="40" rx="4" fill="var(--auto)"/>`;
  for (const s of plan.steps) { const bal = s.seq.some((id) => id.startsWith('balance') || id === 'park'), x = X(s.t0), wd = Math.max(2, X(s.dt) - 1.5); g += `<rect x="${x.toFixed(1)}" y="14" width="${wd.toFixed(1)}" height="40" rx="4" fill="${bal ? 'var(--copper-rule)' : 'var(--accent)'}"/>`; (s.cones ?? []).forEach((c, i) => { g += CONE(Math.max(7, x + wd / 2) + (i - (s.cones.length - 1) / 2) * 13, 42, wd < 13 ? .7 : .95); }); }
  return `<svg class="viz" viewBox="0 0 300 74" role="img" aria-label="One match, second by second">${g}<text x="0" y="70" class="ax">0 s</text><text x="300" y="70" text-anchor="end" class="ax">${L} s</text></svg>`;
}
export function miniRobots(game, med) {
  const top = Math.max(...game.archetypes.map((a) => med[a.id])), bw = 50; let g = '';
  game.archetypes.forEach((a, i) => { const h = 50 * med[a.id] / top, x = i * bw, win = med[a.id] === top; g += `<rect x="${x + 8}" y="${66 - h}" width="34" height="${h}" rx="4" fill="${robotVar(game, a.id)}"/><text x="${x + 25}" y="${61 - h}" text-anchor="middle" class="ax${win ? ' ink' : ''}">${Math.round(med[a.id])}</text><g transform="translate(${x + 8} 68)">${robotPic(a, { size: 34, color: robotVar(game, a.id) })}</g>`; });
  return `<svg class="viz" viewBox="0 0 300 104" role="img" aria-label="Points in a typical match for each robot">${g}</svg>`;
}
export function miniSpeeds(game, rows, tier) {
  const lo = Math.min(...rows.map((r) => r.v)), most = Math.max(...rows.map((r) => r.v)), hi = most * 1.06, X = (v) => 8 + v / hi * 284; let g = `<line x1="0" x2="300" y1="34" y2="34" class="bl"/>`;
  const order = [...rows].sort((a, b) => (a.id === tier) - (b.id === tier));
  for (const r of order) { const on = r.id === tier, t = game.tiers.find((q) => q.id === r.id); g += `<circle cx="${X(r.v)}" cy="34" r="${on ? 10 : 7}" fill="${tierVar(game, r.id)}" class="ring"/>`; if (on || r.v === lo || r.v === most) g += `<text x="${X(r.v)}" y="14" text-anchor="${X(r.v) > 250 ? 'end' : X(r.v) < 50 ? 'start' : 'middle'}" class="ax${on ? ' ink' : ''}">${esc(tierWord(t))}</text><text x="${X(r.v)}" y="62" text-anchor="${X(r.v) > 250 ? 'end' : X(r.v) < 50 ? 'start' : 'middle'}" class="ax${on ? ' ink' : ''}">${r.v.toFixed(1)} s</text>`; }
  return `<svg class="viz" viewBox="0 0 300 68" role="img" aria-label="How long one placement takes at each level">${g}</svg>`;
}
export const miniPlan = (game, arch, lines) => `<div class="paper"><span>${robotPic(arch, { size: 64, color: robotVar(game, arch.id) })}</span><ul>${lines.map((l) => `<li>${l}</li>`).join('')}</ul></div>`;
