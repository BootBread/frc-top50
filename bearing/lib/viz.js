// BEARing's picture kit. Every function returns an HTML string; charts that need the real width go through mount().
// Rules: show the picture first, label it in plain words, put long tables in fold(). Demo of every part: tools/kit.html
import { esc } from './ui.js';
import { route, svgPath, offset } from '../shared/path.js';

const n1 = (x) => (Number.isFinite(x) ? +x.toFixed(1) : '–');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// ---------- tooltips: hover, keyboard focus or tap anything with data-tip ----------
export const tip = (text) => ` data-tip="${esc(text)}" tabindex="0"`;
let bubble, owner;
function showTip(el) {
  const text = el.getAttribute('data-tip'); if (!text) return; owner = el;
  bubble ??= document.body.appendChild(Object.assign(document.createElement('div'), { className: 'bubble', id: 'bubble' }));
  bubble.setAttribute('role', 'tooltip'); bubble.textContent = text; bubble.hidden = false; el.setAttribute('aria-describedby', 'bubble');
  const r = el.getBoundingClientRect(), b = bubble.getBoundingClientRect(), up = r.top > b.height + 70;
  bubble.style.left = `${clamp(r.left + r.width / 2 - b.width / 2, 8, innerWidth - b.width - 8)}px`;
  bubble.style.top = `${up ? r.top - b.height - 8 : r.bottom + 8}px`;
}
function hideTip() { if (bubble) bubble.hidden = true; owner?.removeAttribute('aria-describedby'); owner = null; }
if (typeof document !== 'undefined') {
  document.addEventListener('pointerover', (e) => { const el = e.target.closest?.('[data-tip]'); if (el) showTip(el); else if (owner && owner !== document.activeElement) hideTip(); });
  document.addEventListener('focusin', (e) => { const el = e.target.closest?.('[data-tip]'); if (el) showTip(el); else hideTip(); });
  document.addEventListener('focusout', hideTip);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideTip(); });
  addEventListener('scroll', hideTip, { passive: true });
}

// ---------- words: tap a dotted word to see what it means ----------
export const WORDS = {
  cycle: 'One full trip: grab a cone, drive back, score it.',
  'points per second': 'How many points a trip earns, divided by how many seconds it takes. Higher is a better use of time.',
  median: 'The middle result. Half of the matches score more, half score less.',
  archetype: 'A type of robot, like "tall with a claw" or "short with a floor intake".',
  dof: 'Degrees of freedom: how many separate motions the robot has. More motions = more to build and more to break.',
  tier: 'How good the driver and robot are, compared with every FRC team.',
  '+2.7σ': 'Powerhouse: teams like 254, 1678 and 2056. About 1 team in 300 plays at this level.',
  '+2σ': 'Elite: better than about 98 of every 100 teams.',
  '+1σ': 'Strong: better than about 84 of every 100 teams. A playoff pick.',
  mean: 'Typical: right in the middle of all teams.',
  '-1σ': 'Struggling: better than only about 16 of every 100 teams.',
  sigma: 'σ (sigma) measures how far from typical a team is. 0 is typical, +1σ is strong, +2σ is elite.',
  'ranking point': 'RP: bonus points for the standings, not the match score. More RP = higher seed.',
  link: 'Three scored cones side by side in one row. Worth 5 extra points.',
  'charge station': 'The tilting platform. Robots drive on and balance it for points.',
  engaged: 'The charge station is level with your robot on it.',
  auto: 'The first 15 seconds. The robot drives itself.',
  teleop: 'The part of the match where people drive.',
  endgame: 'The last seconds of the match, when robots balance or park.',
  'hybrid node': 'The bottom row. Easy to reach, fewest points.',
  shelf: 'Double substation: a high shelf where the human player sets cones.',
  chute: 'Single substation: a slide that drops cones to the robot.',
  success: 'How often it works. 80% means 8 tries out of 10.',
  'break-even': 'The slowest time where the idea is still worth doing.',
  'practice data': 'Made-up runs based on real 2023 numbers. Good for learning and comparing ideas. Real sim runs will replace them.',
  wpd: 'Wish, Prefer, Demand: must-have (Demand), should-have (Prefer), nice-to-have (Wish).',
};
export const term = (word, label = word) => `<button type="button" class="term" data-tip="${esc(WORDS[word.toLowerCase()] ?? WORDS[word] ?? '')}">${esc(label)}</button>`;

// ---------- tiers and robots, the same everywhere ----------
export const tierWord = (t) => t.desc[0].toUpperCase() + t.desc.slice(1); // Powerhouse, Elite, Strong, Typical, Struggling
export const tierVar = (game, id) => `var(--tier-${Math.max(0, game.tiers.findIndex((t) => t.id === id))})`;
export const robotVar = (game, id) => { const i = game.archetypes.findIndex((a) => a.id === id); return i < 0 ? 'var(--muted)' : `var(--robot-${i % 6})`; };

// a side view of the robot, drawn from its mechanisms
const coneAt = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-6 0h12M0-15l4.6 15h-9.2z" fill="var(--cone)" stroke="var(--cone-edge)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></g>`;
export function robotPic(arch, { size = 96, color = 'var(--accent)' } = {}) {
  const has = (m) => arch.mechanisms.includes(m), can = (a) => arch.can.includes(a), S = 'stroke="var(--ink)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"';
  let g = '', hx = 60, hy = 44;
  if (can('balance_end')) g += `<path d="M14 101h92" stroke="var(--copper-rule)" stroke-width="4" stroke-linecap="round"/><path d="M52 108l8-6 8 6z" fill="var(--copper-rule)"/>`;
  if (has('Elevator')) { g += `<path d="M46 76V14M60 76V14M46 14h14M46 45h14" fill="none" ${S}/><rect x="43" y="24" width="20" height="11" rx="2" fill="${color}" ${S}/>`; hx = 63; hy = 29; g += `<path d="M63 29h${has('Wrist') ? 13 : 18}" ${S}/>`; hx = has('Wrist') ? 76 : 81; }
  if (has('Arm')) { g += `<path d="M46 76V52" ${S}/><path d="M46 52L80 38" stroke="${color}" stroke-width="7" stroke-linecap="round"/><circle cx="46" cy="52" r="5" fill="var(--bg)" ${S}/>`; hx = 80; hy = 38; }
  if (has('Wrist')) g += `<circle cx="${hx}" cy="${hy}" r="4.5" fill="var(--bg)" ${S}/>`;
  if (has('Claw')) { g += `<path d="M${hx + 3} ${hy}l7-7h9M${hx + 3} ${hy}l7 8h9" fill="none" ${S}/>` + coneAt(hx + 18, hy + 7, .8); if ((arch.hold ?? 1) > 1) g += coneAt(76, 74, .9); }
  if (has('Floor intake')) g += `<path d="M88 74l14 8" ${S}/><circle cx="105" cy="87" r="7" fill="${color}" ${S}/><path d="M105 83v8M101 87h8" stroke="var(--ink)" stroke-width="1.4"/>`;
  g += `<rect x="22" y="75" width="68" height="14" rx="4" fill="${color}" ${S}/>`;
  g += has('Tank drive') ? `<rect x="24" y="88" width="64" height="12" rx="6" fill="var(--bg)" ${S}/>${[32, 48, 64, 80].map((x) => `<circle cx="${x}" cy="94" r="3" fill="var(--ink)"/>`).join('')}` : [32, 80].map((x) => `<circle cx="${x}" cy="94" r="6.5" fill="var(--bg)" ${S}/><circle cx="${x}" cy="94" r="1.8" fill="var(--ink)"/>`).join('');
  return `<svg class="robot" viewBox="8 2 108 108" width="${size}" height="${size}" role="img" aria-label="${esc(arch.name)}: ${esc(arch.mechanisms.join(', '))}">${g}</svg>`;
}

// ---------- pickers: big buttons instead of dropdowns ----------
// chips('tier', 'How good are we?', [{ v, label, sub, pic }], value); then onPick('tier', fn)
export const chips = (name, label, options, value) => `<fieldset class="chips" data-chips="${esc(name)}"><legend>${label}</legend><div>${options.map((o) => `<label class="chip"><input type="radio" name="${esc(name)}" value="${esc(o.v)}"${o.v === value ? ' checked' : ''}><span>${o.pic || ''}<b>${esc(o.label)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span></label>`).join('')}</div></fieldset>`;
export const onPick = (name, fn) => document.addEventListener('change', (e) => { if (e.target.name === name && e.target.closest('[data-chips]')) fn(e.target.value); });
export const tierChips = (game, value, label = 'How good is the team?') => chips('tier', `${label} <small>9408 finished above Strong in 2024, 2025 and 2026.</small>`, game.tiers.map((t) => ({ v: t.id, label: tierWord(t), sub: `${t.label} · ${t.like ?? `${t.level.match(/[\d.]+(?=\w* pct)/)?.[0] ?? ''}th percentile`}` })), value);
export const robotChips = (game, value, label = 'Which robot?') => chips('arch', label, game.archetypes.map((a) => ({ v: a.id, label: a.name, pic: robotPic(a, { size: 56, color: robotVar(game, a.id) }) })), value);

// ---------- numbers and bars ----------
// tiles([{ v: '89', unit: 'pts', k: 'a typical match', note, tone: 'good|bad|warn|star' }])
export const tiles = (list) => `<div class="tiles">${list.map((t) => `<div class="tile ${t.tone || ''}"><div class="k">${t.k}</div><div class="v">${t.v}${t.unit ? `<small> ${t.unit}</small>` : ''}</div>${t.note ? `<div class="note">${t.note}</div>` : ''}</div>`).join('')}</div>`;

// hbars({ unit: 'pts', rows: [{ name, v, color, pic, best, muted, tip, note }], mark: { v, label } })
export function hbars({ rows, unit = '', max, fmt = n1, mark, label = 'bar chart' }) {
  const top = (max ?? Math.max(...rows.map((r) => r.v), mark?.v ?? 0) * 1.02) || 1;
  return `<div class="hbars${rows.some((r) => r.pic) ? ' pics' : ''}" role="group" aria-label="${esc(label)}">${mark ? `<div class="hb-key"><i></i>${esc(mark.label)}</div>` : ''}${rows.map((r) => `<div class="hb${r.best ? ' best' : ''}${r.muted ? ' dim' : ''}${r.mine ? ' mine' : ''}"${tip(r.tip || `${r.name}: ${fmt(r.v)} ${unit}`)}><span class="hb-n">${r.pic || ''}<span>${esc(r.name)}${r.best ? '<b class="star" aria-label="best">\u00a0★</b>' : ''}${r.note ? `<small>${esc(r.note)}</small>` : ''}</span></span><span class="hb-t"><i style="width:${(clamp(r.v / top, 0, 1) * 100).toFixed(1)}%;background:${r.color || 'var(--accent)'}"></i>${mark ? `<u style="left:${(clamp(mark.v / top, 0, 1) * 100).toFixed(1)}%"></u>` : ''}</span><span class="hb-v">${fmt(r.v)}<small> ${esc(unit)}</small></span></div>`).join('')}</div>`;
}

// stack({ unit: 's', parts: [{ name, v, color, tip }] }): one bar cut into parts, with a legend that carries the numbers
export function stack({ parts, unit = '', fmt = n1, label = 'parts of a whole' }) {
  const sum = parts.reduce((s, p) => s + p.v, 0) || 1, on = parts.filter((p) => p.v > 0);
  return `<div class="stack" role="group" aria-label="${esc(label)}"><div class="st-bar">${on.map((p) => `<i style="flex:${p.v} 1 0;background:${p.color}"${tip(p.tip || `${p.name}: ${fmt(p.v)} ${unit} (${Math.round(p.v / sum * 100)}%)`)}></i>`).join('')}</div><ul class="key">${on.map((p) => `<li><i style="background:${p.color}"></i>${esc(p.name)} <b>${fmt(p.v)} ${esc(unit)}</b></li>`).join('')}</ul></div>`;
}

// ladder({ unit: 's', better: 'low', rows: [{ name, note, dots: [{ v, name, color, us }] }] }): dots on a line, one line per row
// every row has its own scale unless you pass x0 and x1; `us` draws a gold diamond on top
export function ladder({ rows, unit = '', better = 'low', x0, x1, fmt = n1, key = [] }) {
  return `<div class="ladder">${key.length ? `<ul class="key">${key.map((k) => `<li><i class="${k.us ? 'us' : 'dot'}" style="background:${k.color}"></i>${esc(k.name)}</li>`).join('')}</ul>` : ''}${rows.map((r) => {
    const vs = r.dots.map((d) => d.v).filter(Number.isFinite), lo = x0 ?? 0, hi = x1 ?? Math.max(...vs) * 1.08, X = (v) => clamp((v - lo) / (hi - lo || 1), 0, 1) * 100, s = [...vs].sort((a, b) => a - b);
    const lab = [r.dots.find((d) => d.v === s[0]), r.dots.find((d) => d.v === s.at(-1))];
    return `<div class="ld"><div class="ld-n">${esc(r.name)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</div><div class="ld-t"><s style="left:${X(s[0])}%;width:${X(s.at(-1)) - X(s[0])}%"></s>${r.dots.filter((d) => Number.isFinite(d.v)).map((d) => `<i class="${d.us ? 'us' : 'dot'}" style="left:${X(d.v).toFixed(1)}%;background:${d.color}"${tip(`${r.name}, ${d.name}: ${fmt(d.v)} ${unit}`)}></i>`).join('')}${lab.filter((d, i, a) => d && a.indexOf(d) === i).map((d) => `<em style="left:${X(d.v).toFixed(1)}%">${fmt(d.v)}</em>`).join('')}</div></div>`;
  }).join('')}<div class="ld-foot">${better === 'low' ? '◀ faster is better' : 'more is better ▶'}${unit ? ` · ${esc(unit === 's' ? 'seconds' : unit)}` : ''}</div></div>`;
}

// meter({ v, goal, max, unit, better: 'low' }): are we there yet? green when we beat the goal, with words, never color alone
export function meter({ name, v, goal, max, unit = '', better = 'low', fmt = n1, say, tip: t }) {
  const ok = better === 'low' ? v <= goal : v >= goal, top = max ?? Math.max(v, goal) * 1.25;
  return `<div class="meter ${ok ? 'good' : 'bad'}"${tip(t || `${name}: ${fmt(v)} ${unit}, goal ${better === 'low' ? 'at most' : 'at least'} ${fmt(goal)} ${unit}`)}><div class="mt-n"><b>${esc(name)}</b><span>${ok ? '✓' : '✗'} ${esc(say || (ok ? 'Good enough' : 'Not yet'))}</span></div><div class="mt-t"><i style="width:${(clamp(v / top, 0, 1) * 100).toFixed(1)}%"></i><u style="left:${(clamp(goal / top, 0, 1) * 100).toFixed(1)}%"></u></div><div class="mt-f"><span>us ${fmt(v)} ${esc(unit)}</span><span>goal ${fmt(goal)} ${esc(unit)}</span></div></div>`;
}

// tenths(0.8, 'cones'): "8 out of 10" as ten little cones
export const tenths = (p, what = 'tries') => { const k = Math.round(clamp(p, 0, 1) * 10); return `<span class="tenths"${tip(`Works about ${k} out of 10 ${what} (${Math.round(p * 100)}%)`)}><svg viewBox="0 0 170 18" width="170" height="18" role="img" aria-label="${k} out of 10">${Array.from({ length: 10 }, (_, i) => `<g opacity="${i < k ? 1 : .22}">${coneAt(9 + i * 17, 16, .85)}</g>`).join('')}</svg></span>`; };

// nodeGrid({ high: 9, mid: 4, low: 2 }): our scoring grid with cones in it
export function nodeGrid(filled, { points = { high: 5, mid: 3, low: 2 } } = {}) {
  const rows = [['high', 'High'], ['mid', 'Middle'], ['low', 'Low']], c = 34; let g = '';
  rows.forEach(([k, name], r) => { g += `<text x="0" y="${r * c + 21}" class="ax ng">${name}</text><text x="${62 + 9 * c + 8}" y="${r * c + 21}" class="ax ng">${points[k]} pts</text>`; for (let i = 0; i < 9; i++) { const x = 62 + i * c, on = i < (filled[k] ?? 0); g += `<rect x="${x + 2}" y="${r * c + 2}" width="${c - 4}" height="${c - 5}" rx="6" fill="${on ? 'var(--hl)' : 'var(--surface)'}" stroke="var(--line-strong)"/>${on ? coneAt(x + c / 2, r * c + 25, 1.15) : ''}`; } });
  return `<svg class="viz grid27" viewBox="0 0 ${62 + 9 * c + 48} ${3 * c}" role="img" aria-label="Cones scored: ${rows.map(([k, n]) => `${filled[k] ?? 0} of 9 ${n.toLowerCase()}`).join(', ')}">${g}</svg>`;
}

// ---------- charts drawn at the real width ----------
// mount('#chart', (w) => lines({ w, ... })): draws now and again whenever the box changes width
const drawn = new WeakMap();
export function mount(el, draw) { el = typeof el === 'string' ? document.querySelector(el) : el; if (!el) return; const go = () => { const w = Math.floor(el.clientWidth); if (w > 60 && el.dataset.w !== String(w)) { el.dataset.w = w; el.innerHTML = draw(w); } }; drawn.get(el)?.disconnect(); delete el.dataset.w; go(); const ro = new ResizeObserver(() => setTimeout(go)); /* redraw after this layout pass, so the observer never loops */ ro.observe(el); drawn.set(el, ro); }

const nice = (top, n = 4) => { const raw = (top || 1) / n, p = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 2.5, 5, 10].find((x) => raw / p <= x + 1e-9) * p; return { st, top: st * Math.ceil(top / st - 1e-9) || st }; };
function axes({ w, h, x0, x1, y1, xTicks, xFmt = (x) => x, xLabel, yLabel, m }) {
  const { st, top } = nice(y1), sx = (x) => m.l + (x - x0) / (x1 - x0 || 1) * (w - m.l - m.r), sy = (y) => h - m.b - y / top * (h - m.t - m.b); let g = '';
  for (let y = 0; y <= top + 1e-9; y += st) g += `<line x1="${m.l}" x2="${w - m.r}" y1="${sy(y)}" y2="${sy(y)}" class="${y ? 'gl' : 'bl'}"/><text x="${m.l - 7}" y="${sy(y) + 4}" text-anchor="end" class="ax">${+y.toFixed(2)}</text>`;
  const room = Math.max(1, Math.ceil(xTicks.length / Math.max(2, (w - m.l - m.r) / 46))); xTicks.forEach((x, i) => { const s = String(xFmt(x)), px = Math.min(sx(x), w - s.length * 3.4 - 1); if (i % room === 0) g += `<text x="${px}" y="${h - m.b + 18}" text-anchor="middle" class="ax">${esc(s)}</text>`; });
  if (yLabel) g += `<text x="${m.l - 30}" y="13" class="ax">${esc(yLabel)}</text>`; if (xLabel) g += `<text x="${(m.l + w - m.r) / 2}" y="${h - 4}" text-anchor="middle" class="ax">${esc(xLabel)}</text>`;
  return { g, sx, sy };
}
const legend = (list) => `<ul class="key">${list.map((s) => `<li><i style="background:${s.color}"></i>${esc(s.name)}</li>`).join('')}</ul>`;

// lines({ w, series: [{ name, color, bold, pts: [{ x, y, tip }] }], xTicks, xLabel, yLabel, marks: [{ x, label }] })
export function lines({ w, h = Math.min(340, Math.max(230, w * .5)), series, xTicks, xFmt, xLabel, yLabel, marks = [], x0, x1, y1, label = 'line chart' }) {
  const all = series.flatMap((s) => s.pts), m = { l: 36, r: 14, t: 24, b: xLabel ? 42 : 26 }; x0 ??= Math.min(...all.map((p) => p.x)); x1 ??= Math.max(...all.map((p) => p.x));
  const a = axes({ w, h, x0, x1, y1: y1 ?? Math.max(...all.map((p) => p.y)) * 1.04, xTicks: xTicks ?? [...new Set(all.map((p) => p.x))].sort((p, q) => p - q), xFmt, xLabel, yLabel, m }); let g = a.g;
  for (const k of marks) g += `<line x1="${a.sx(k.x)}" x2="${a.sx(k.x)}" y1="${m.t}" y2="${h - m.b}" class="mk"/><text x="${a.sx(k.x) + (a.sx(k.x) > w * .7 ? -5 : 5)}" y="${m.t + 10}" class="ax ink" text-anchor="${a.sx(k.x) > w * .7 ? 'end' : 'start'}">${esc(k.label)}</text>`;
  for (const s of series) { g += `<path d="${s.pts.map((p, i) => `${i ? 'L' : 'M'}${a.sx(p.x).toFixed(1)} ${a.sy(p.y).toFixed(1)}`).join('')}" fill="none" stroke="${s.color}" stroke-width="${s.bold ? 3.5 : 2}" stroke-linejoin="round" stroke-linecap="round"/>`; for (const p of s.pts) g += `<g${tip(p.tip || `${s.name}: ${n1(p.y)}`)}><circle cx="${a.sx(p.x).toFixed(1)}" cy="${a.sy(p.y).toFixed(1)}" r="12" fill="transparent"/><circle cx="${a.sx(p.x).toFixed(1)}" cy="${a.sy(p.y).toFixed(1)}" r="${s.bold ? 5 : 4}" fill="${s.color}" class="ring"/></g>`; }
  return `${series.length > 1 ? legend(series) : ''}<svg class="viz" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">${g}</svg>`;
}

// dots({ w, points: [{ x, y, color, name, tip, big }] }): scatter with names beside the dots
export function dots({ w, h = Math.min(360, Math.max(250, w * .55)), points, xTicks, xFmt, xLabel, yLabel, x0, x1, y1, label = 'dot chart' }) {
  const m = { l: 36, r: 14, t: 24, b: xLabel ? 42 : 26 }, xs = points.map((p) => p.x), pad = (Math.max(...xs) - Math.min(...xs) || 1) * .08; x0 ??= Math.min(...xs) - pad; x1 ??= Math.max(...xs) + pad;
  const a = axes({ w, h, x0, x1, y1: y1 ?? Math.max(...points.map((p) => p.y)) * 1.1, xTicks: xTicks ?? [...new Set(xs)].sort((p, q) => p - q), xFmt, xLabel, yLabel, m }), used = []; let g = a.g, t = '';
  for (const p of [...points].sort((p, q) => q.y - p.y)) { const X = a.sx(p.x), Y = a.sy(p.y); g += `<g${tip(p.tip || `${p.name}: ${n1(p.y)}`)}><circle cx="${X}" cy="${Y}" r="16" fill="transparent"/><circle cx="${X}" cy="${Y}" r="${p.big ? 9 : 6.5}" fill="${p.color}" class="ring"/></g>`; if (!p.name || p.quiet || w < 520) continue; const len = p.name.length * 6.6, end = X + 14 + len > w - 2, tx = end ? X - 12 : X + 12; let ty = Y + 4; const bx = end ? tx - len : tx; for (let k = 0; k < 9 && used.some((u) => Math.abs(u.y - ty) < 14 && bx < u.x + u.len && u.x < bx + len); k++) ty += 14; used.push({ x: bx, y: ty, len }); t += `<text x="${tx}" y="${ty}" text-anchor="${end ? 'end' : 'start'}" class="ax ink halo">${esc(p.name)}</text>`; }
  return `${w < 520 ? legend(points.filter((p) => p.name)) : ''}<svg class="viz" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">${g}${t}</svg>`;
}

// histo({ w, scores, width: 5, marks: [{ x, label }] }): how often each score happens
export function histo({ w, h = 210, scores, width = 5, color = 'var(--accent)', xLabel = 'points in the match', marks = [], x0, x1, label = 'How often each score happens' }) {
  const lo = Math.floor((x0 ?? Math.min(...scores)) / width) * width, hi = Math.ceil(((x1 ?? Math.max(...scores)) + .01) / width) * width, k = Math.max(1, Math.round((hi - lo) / width)), bin = Array(k).fill(0); for (const s of scores) bin[clamp(Math.floor((s - lo) / width), 0, k - 1)]++;
  const per = bin.map((n) => n / scores.length * 100), m = { l: 36, r: 12, t: 24, b: 42 }, st = [5, 10, 20, 25, 50, 100].find((s) => (hi - lo) / s <= Math.max(3, w / 60)) ?? 100, tk = []; for (let x = Math.ceil(lo / st) * st; x <= hi; x += st) tk.push(x);
  const a = axes({ w, h, x0: lo, x1: hi, y1: Math.max(...per), xTicks: tk, xLabel, yLabel: 'out of 100 matches', m }); let g = a.g;
  per.forEach((p, i) => { if (p) g += `<rect x="${a.sx(lo + i * width) + 1}" y="${a.sy(p)}" width="${Math.max(1, a.sx(lo + width) - a.sx(lo) - 2)}" height="${a.sy(0) - a.sy(p)}" rx="3" fill="${color}"${tip(`${lo + i * width} to ${lo + (i + 1) * width - 1} points: about ${n1(p)} of every 100 matches`)}/>`; });
  for (const q of marks) { const X = a.sx(q.x), e = X > w * .65; g += `<line x1="${X}" x2="${X}" y1="${m.t}" y2="${h - m.b}" class="mk"/><text x="${X + (e ? -5 : 5)}" y="${m.t + 10}" text-anchor="${e ? 'end' : 'start'}" class="ax ink halo">${esc(q.label)}</text>`; }
  return `<svg class="viz" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">${g}</svg>`;
}

// fieldMap(game, { w, trips: [{ from, to, color, label, lane }], here: 'grid', labels: ['grid', ...] }): the field from above, our wall on the left.
// Obstacles and routes come from the game file and shared/path.js, so a drawn trip is the one the planner timed. lane: feet to the left, to draw two trips side by side
const SOLID = { grid: 'fill="var(--hl)" stroke="var(--hl-rule)"', charge: 'rx="3" fill="var(--grey)" stroke="var(--copper-rule)"', barrier: 'fill="var(--ink)" stroke="var(--ink)" stroke-width="2.5"', their: 'fill="var(--grey)" stroke="var(--line-strong)"' };
export function fieldMap(game, { w, trips = [], here, labels, extra = '' } = {}) {
  const F = game.field, p = 10, k = (w - p * 2) / F.length, h = F.width * k + p * 2, X = (x) => p + x * k, Y = (y) => p + (F.width - y) * k, Z = game.zones, small = w < 520;
  const box = (x0, y0, x1, y1, a) => `<rect x="${X(x0)}" y="${Y(y1)}" width="${(x1 - x0) * k}" height="${(y1 - y0) * k}" ${a}/>`, O = F.obstacles ?? [];
  let g = box(0, 0, F.length, F.width, 'rx="6" fill="var(--surface)" stroke="var(--line-strong)" stroke-width="1.5"');
  for (const b of game.community.boxes ?? []) g += box(...b, 'fill="var(--tint)"');
  g += box(43.2, 18, F.length, F.width, 'fill="var(--tint)"') + `<line x1="${X(F.length / 2)}" x2="${X(F.length / 2)}" y1="${Y(0)}" y2="${Y(F.width)}" stroke="var(--line-strong)" stroke-dasharray="5 5"/>`;
  for (const o of O.filter((x) => x.kind === 'zone')) for (const b of o.boxes) g += box(...b, `fill="url(#keepout)"${tip(`${o.label}: planned trips stay out`)}`);
  for (const o of O.filter((x) => x.kind !== 'zone')) for (const b of o.boxes) g += box(...b, `${SOLID[o.id] ?? (o.id.endsWith('barrier') ? SOLID.barrier : SOLID.their)}${tip(`${o.label}: robots go around`)}`);
  for (const y of [3, 7, 11, 15]) g += coneAt(X(Z.staged?.x ?? 23.4), Y(y) + 6, small ? .6 : .9);
  for (const t of trips) { const a = Z[t.from], b = Z[t.to], pts = offset(route(game, t.from, t.to, { column: t.column ?? null }), t.lane ?? 0), d = svgPath(pts, X, Y), e = pts.at(-1); g += `<g${tip(t.label || `${a.label} to ${b.label}`)}><path d="${d}" fill="none" stroke="transparent" stroke-width="18"/><path d="${d}" fill="none" stroke="${t.color || 'var(--accent)'}" stroke-width="${t.wide ?? 3.5}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${t.dash || ''}"/><circle cx="${X(e.x)}" cy="${Y(e.y)}" r="5" fill="${t.color || 'var(--accent)'}" class="ring"/></g>`; }
  const L = { grid: [0, 20.2, 'start', 'Our grid'], charge: [12.9, 3.2, 'middle', small ? 'Balance' : 'Charge station'], staged: [23.4, 19.4, 'middle', small ? 'Cones' : 'Staged cones'], dbl_sub: [F.length - .6, 23.4, 'end', 'Shelf'], sgl_sub: small ? [42.4, 23.4, 'end', 'Chute'] : [43.6, 23.4, 'start', 'Chute'], lz_floor: [48.6, 19.3, 'middle', 'Floor'] };
  for (const id of labels ?? Object.keys(L)) { const q = L[id]; if (q) g += `<text x="${X(q[0])}" y="${Y(q[1])}" text-anchor="${q[2]}" class="ax ink halo">${q[3]}</text>`; }
  if (here && Z[here]) g += `<rect x="${X(Z[here].x) - 9}" y="${Y(Z[here].y) - 9}" width="18" height="18" rx="4" fill="var(--accent)" class="ring"/>`;
  return `<svg class="viz field" width="${w}" height="${h.toFixed(0)}" viewBox="0 0 ${w} ${h.toFixed(0)}" role="img" aria-label="The field from above. Our grid is on the left, the loading zone is on the right. Routes go around the charge stations, barriers and the other alliance's zones."><defs><pattern id="keepout" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V7" stroke="var(--line-strong)" stroke-width="2" opacity=".55"/></pattern></defs>${g}${extra}</svg>`;
}

// ---------- layout ----------
export const fold = (title, html, { open = false, id = '' } = {}) => `<details class="fold"${id ? ` id="${id}"` : ''}${open ? ' open' : ''}><summary>${esc(title)}</summary><div>${html}</div></details>`;
export const card = (title, html, { say = '', cls = '' } = {}) => `<section class="card ${cls}"><h3>${title}</h3>${say ? `<p class="say">${say}</p>` : ''}${html}</section>`;
