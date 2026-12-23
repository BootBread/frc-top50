// Pictures that only the What if and Alliances pages use, in the style of lib/viz.js. Every function returns an HTML string.
import { esc } from './ui.js';
import { tip, robotPic, robotVar } from './viz.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), r1 = (x) => +x.toFixed(1);
export const outOf = (p, n = 100) => Math.round(p * n); // 0.63 -> 63 of 100

// ---------- wins out of 100, drawn from the "no difference" line ----------
// versus([{ name, note, v: 0.63, pic, tip, color }]): right of the middle line wins more, left of it wins less. All rows share one scale.
export function versus(rows, { lo = 0.2, hi = 1, label = 'How often each side won, out of 100 matches', ends = ['wins less', 'wins more'], head = true } = {}) {
  const X = (v) => (clamp(v, lo, hi) - lo) / (hi - lo) * 100, mid = X(0.5);
  return `<div class="vs${rows.some((r) => r.pic) ? ' pics' : ''}" role="group" aria-label="${esc(label)}">${head ? `<div class="vs-r vs-h" aria-hidden="true"><span></span><span class="vs-t"><em style="right:${(100 - mid).toFixed(1)}%">◀ ${ends[0]}</em><em style="left:${mid.toFixed(1)}%">${ends[1]} ▶</em></span><span class="vs-v"><small>of 100</small></span></div>` : ''}${rows.map((r) => {
    const x = X(r.v), up = r.v >= 0.5, n = outOf(r.v);
    return `<div class="vs-r"${tip(r.tip || `${r.name}: won ${n} of 100`)}><span class="vs-n">${r.pic || ''}<span>${esc(r.name)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</span></span><span class="vs-t"><i class="${up ? 'up' : 'dn'}" style="left:${Math.min(mid, x).toFixed(1)}%;width:${Math.max(0.6, Math.abs(x - mid)).toFixed(1)}%"></i><u style="left:${mid.toFixed(1)}%"></u></span><span class="vs-v"><b>${n}</b></span></div>`;
  }).join('')}</div>`;
}

// ---------- a few columns with the number on top ----------
// cols({ w, bars: [{ name, v, top, tip, color, dim }], line: { v, label } })
export function cols({ w, h = 190, bars, max, line, label = 'column chart' }) {
  const m = { t: 26, b: 24 }, top = max ?? Math.max(...bars.map((b) => b.v), line?.v ?? 0) * 1.05, Y = (v) => h - m.b - v / top * (h - m.t - m.b), step = w / bars.length, bw = Math.min(74, step * .68);
  let g = `<line x1="0" x2="${w}" y1="${Y(0)}" y2="${Y(0)}" class="bl"/>`;
  bars.forEach((b, i) => { const x = step * (i + .5); g += `<g${b.tip ? tip(b.tip) : ''}><rect x="${r1(x - step / 2)}" y="0" width="${r1(step)}" height="${h}" fill="transparent"/>${b.v > 0 ? `<rect x="${r1(x - bw / 2)}" y="${r1(Y(b.v))}" width="${r1(bw)}" height="${r1(Y(0) - Y(b.v))}" rx="4" fill="${b.color || 'var(--accent)'}"${b.dim ? ' opacity=".4"' : ''}/>` : ''}<text x="${r1(x)}" y="${r1(Y(Math.max(0, b.v)) - 7)}" text-anchor="middle" class="cv">${esc(b.top ?? r1(b.v))}</text><text x="${r1(x)}" y="${h - 6}" text-anchor="middle" class="ax">${esc(b.name)}</text></g>`; });
  if (line) g += `<line x1="0" x2="${w}" y1="${Y(line.v)}" y2="${Y(line.v)}" class="mk"/>${line.label ? `<text x="${w}" y="${Y(line.v) - 5}" text-anchor="end" class="ax ink halo">${esc(line.label)}</text>` : ''}`;
  return `<svg class="viz" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">${g}</svg>`;
}

// ---------- the speed dial ----------
// five stops from slow to fast; the needle turns by itself when --turn changes
export const dialTurn = (i, n = 5) => -72 + 144 * i / (n - 1);
export function dial(n = 5) {
  const p = (deg, r) => { const a = (deg - 90) * Math.PI / 180; return `${r1(110 + r * Math.cos(a))} ${r1(112 + r * Math.sin(a))}`; };
  let g = '';
  for (let i = 0; i < n; i++) { const a = dialTurn(i, n) - 16, b = dialTurn(i, n) + 16; g += `<path d="M${p(a, 88)}A88 88 0 0 1 ${p(b, 88)}" fill="none" stroke-width="20" class="seg" data-i="${i}"/>`; }
  return `<svg class="dial" viewBox="0 0 220 128" role="img" aria-label="Speed dial">${g}<text x="14" y="126" class="ax">slow</text><text x="206" y="126" text-anchor="end" class="ax">fast</text><g class="needle"><path d="M105 112L110 38L115 112z" fill="var(--ink)"/></g><circle cx="110" cy="112" r="9" fill="var(--ink)"/></svg>`;
}

// ---------- points at every speed ----------
// lines: [{ name, color, us, pts: [{ x: speed, y, full, tip }] }]; an open ring = its best spots are full
export function speedLines({ w, lines, now, xTicks }) {
  const wide = w >= 620, h = wide ? 360 : 300, m = { l: 34, r: wide ? 176 : 12, t: 24, b: 44 }, all = lines.flatMap((s) => s.pts), x0 = Math.min(...all.map((p) => p.x)), x1 = Math.max(...all.map((p) => p.x)), st = Math.max(...all.map((p) => p.y)) > 90 ? 25 : 20, top = Math.ceil(Math.max(...all.map((p) => p.y)) / st) * st;
  const X = (x) => m.l + (x - x0) / (x1 - x0) * (w - m.l - m.r), Y = (y) => h - m.b - y / top * (h - m.t - m.b); let g = '';
  for (let y = 0; y <= top; y += st) g += `<line x1="${m.l}" x2="${w - m.r}" y1="${Y(y)}" y2="${Y(y)}" class="${y ? 'gl' : 'bl'}"/><text x="${m.l - 7}" y="${Y(y) + 4}" text-anchor="end" class="ax">${y}</text>`;
  g += `<text x="2" y="12" class="ax">points</text>`;
  for (const [x, name] of xTicks) g += `<line x1="${X(x)}" x2="${X(x)}" y1="${h - m.b}" y2="${h - m.b + 5}" class="bl"/><text x="${X(x)}" y="${h - m.b + 20}" text-anchor="${X(x) > w - m.r - 30 && !wide ? 'end' : 'middle'}" class="ax">${esc(name)}</text>`;
  g += `<text x="${(m.l + w - m.r) / 2}" y="${h - 4}" text-anchor="middle" class="ax">faster ▶</text>`;
  g += `<line x1="${X(now.x)}" x2="${X(now.x)}" y1="${m.t}" y2="${h - m.b}" class="mk"/><text x="${X(now.x) + (now.x > 1.6 ? -6 : 6)}" y="${m.t + 6}" text-anchor="${now.x > 1.6 ? 'end' : 'start'}" class="ax ink halo">${esc(now.label)}</text>`;
  for (const s of [...lines].sort((a, b) => !!a.us - !!b.us)) {
    g += `<path d="${s.pts.map((p, i) => `${i ? 'L' : 'M'}${r1(X(p.x))} ${r1(Y(p.y))}`).join('')}" fill="none" stroke="${s.color}" stroke-width="${s.us ? 4 : 2}" stroke-linejoin="round" stroke-linecap="round"/>`;
    for (const p of s.pts) g += `<g${tip(p.tip)}><circle cx="${r1(X(p.x))}" cy="${r1(Y(p.y))}" r="11" fill="transparent"/><circle cx="${r1(X(p.x))}" cy="${r1(Y(p.y))}" r="${p.full ? 5 : s.us ? 4.5 : 3}" fill="${p.full ? 'var(--bg)' : s.color}" stroke="${p.full ? s.color : 'var(--bg)'}" stroke-width="${p.full ? 2.4 : 1.2}"/></g>`;
  }
  if (wide) { // names at the fast end, nudged apart
    const ends = lines.map((s) => ({ s, y: Y(s.pts.reduce((a, b) => (b.x > a.x ? b : a)).y) + 4 })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 16);
    const over = ends.at(-1).y - (h - m.b); if (over > 0) for (let i = ends.length - 1, lim = h - m.b; i >= 0; i--, lim -= 16) ends[i].y = Math.min(ends[i].y, lim);
    for (const e of ends) g += `<circle cx="${w - m.r + 14}" cy="${e.y - 4}" r="4.5" fill="${e.s.color}"/><text x="${w - m.r + 24}" y="${e.y}" class="ax ink"${e.s.us ? ' style="font-weight:750"' : ''}>${esc(e.s.name)}</text>`;
  }
  return `${wide ? '' : `<ul class="key">${lines.map((s) => `<li><i style="background:${s.color}"></i>${s.us ? `<b>${esc(s.name)}</b>` : esc(s.name)}</li>`).join('')}</ul>`}<svg class="viz" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Points for every robot at every speed">${g}</svg>`;
}

// ---------- matches as bricks ----------
// every match you play drops one brick on its score; the outline is where the bricks should end up
export function bricks({ w, h = 240, played, all, lo, hi, color, width = 5, marks = [] }) {
  const k = Math.round((hi - lo) / width), bin = (list) => { const b = Array(k).fill(0); for (const v of list) b[clamp(Math.floor((v - lo) / width), 0, k - 1)]++; return b; };
  const got = bin(played), ghost = bin(all).map((n) => n / all.length * Math.max(played.length, 10)), top = played.length ? Math.max(4, ...got, ...ghost) : Math.max(...ghost) * 1.1, m = { l: 6, r: 6, t: 22, b: 40 }, X = (i) => m.l + i / k * (w - m.l - m.r), unit = (h - m.t - m.b) / top, y0 = h - m.b, last = played.length ? clamp(Math.floor((played.at(-1) - lo) / width), 0, k - 1) : -1, gap = unit > 7 ? 1.5 : unit > 3 ? .7 : 0;
  let g = `<path d="M${r1(X(0))} ${y0}${ghost.map((n, i) => `V${r1(y0 - n * unit)}H${r1(X(i + 1))}`).join('')}V${y0}z" fill="var(--surface)" stroke="var(--line-strong)" stroke-width="1.5" stroke-dasharray="4 3"/>`;
  got.forEach((n, i) => { if (!n) return; const x = X(i) + 1, bw = X(i + 1) - X(i) - 2; g += `<g${tip(`${lo + i * width} to ${lo + (i + 1) * width - 1} points: ${n} ${n === 1 ? 'match' : 'matches'}`)}>`; if (gap) for (let j = 0; j < n; j++) g += `<rect x="${r1(x)}" y="${r1(y0 - (j + 1) * unit)}" width="${r1(bw)}" height="${r1(Math.max(1, unit - gap))}" rx="2" fill="${color}"${i === last && j === n - 1 ? ' stroke="var(--ink)" stroke-width="2.5"' : ''}/>`; else g += `<rect x="${r1(x)}" y="${r1(y0 - n * unit)}" width="${r1(bw)}" height="${r1(n * unit)}" fill="${color}"/>`; g += '</g>'; });
  g += `<line x1="${m.l}" x2="${w - m.r}" y1="${y0}" y2="${y0}" class="bl"/>`;
  const st = [10, 20, 25, 50].find((s) => (hi - lo) / s <= Math.max(4, w / 60)) ?? 50; for (let s = Math.ceil(lo / st) * st; s <= hi; s += st) { const x = m.l + (s - lo) / (hi - lo) * (w - m.l - m.r); g += `<text x="${clamp(x, 10, w - 12)}" y="${y0 + 17}" text-anchor="middle" class="ax">${s}</text>`; }
  g += `<text x="${w / 2}" y="${h - 4}" text-anchor="middle" class="ax">points in the match</text>`;
  for (const q of marks) { const x = m.l + (q.x - lo) / (hi - lo) * (w - m.l - m.r), e = x > w * .6; g += `<line x1="${x}" x2="${x}" y1="${m.t - 6}" y2="${y0}" class="mk"/><text x="${x + (e ? -5 : 5)}" y="${m.t - 8}" text-anchor="${e ? 'end' : 'start'}" class="ax ink halo">${esc(q.label)}</text>`; }
  return `<svg class="viz" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${played.length} matches played, one brick each">${g}</svg>`;
}

// ---------- how far a robot's scores spread ----------
// spread([{ name, pic, lo, mid, hi, color, us }], { max }): bar = 8 of every 10 matches, line = the middle match
export const spread = (rows, { max }) => `<div class="hbars pics spread">${rows.map((r) => `<div class="hb${r.us ? ' sel' : ''}"${tip(`${r.name}: 8 of 10 matches land between ${r.lo} and ${r.hi} points. The middle match is ${r.mid}.`)}><span class="hb-n">${r.pic || ''}<span>${esc(r.name)}</span></span><span class="hb-t"><i style="margin-left:${r1(r.lo / max * 100)}%;width:${r1((r.hi - r.lo) / max * 100)}%;background:${r.color}"></i><u style="left:${r1(r.mid / max * 100)}%"></u></span><span class="hb-v">${r.lo}–${r.hi}</span></div>`).join('')}</div>`;

// ---------- two robots' scores on one axis ----------
export function twoHists({ w, a, b, lo, hi, width = 5 }) { // a above the line, b below it, same scale
  const k = Math.round((hi - lo) / width), bin = (s) => { const n = Array(k).fill(0); for (const v of s) n[clamp(Math.floor((v - lo) / width), 0, k - 1)] += 100 / s.length; return n; }, A = bin(a.s), B = bin(b.s), top = Math.max(...A, ...B), h = 270, mid = 126, half = 96, X = (i) => 6 + i / k * (w - 12); let g = '';
  for (const [n, s, up] of [[A, a, 1], [B, b, 0]]) n.forEach((v, i) => { if (v) { const H = v / top * half; g += `<rect x="${r1(X(i) + 1)}" y="${r1(up ? mid - H : mid + 24)}" width="${r1(X(i + 1) - X(i) - 2)}" height="${r1(H)}" rx="2" fill="${s.color}"${tip(`${s.name}, ${lo + i * width} to ${lo + (i + 1) * width - 1} points: about ${r1(v)} of every 100 matches`)}/>`; } });
  g += `<line x1="6" x2="${w - 6}" y1="${mid}" y2="${mid}" class="bl"/><line x1="6" x2="${w - 6}" y1="${mid + 24}" y2="${mid + 24}" class="bl"/>`;
  const st = [10, 20, 25, 50].find((s) => (hi - lo) / s <= Math.max(4, w / 60)) ?? 50; for (let s = Math.ceil(lo / st) * st; s <= hi; s += st) g += `<text x="${clamp(6 + (s - lo) / (hi - lo) * (w - 12), 12, w - 14)}" y="${mid + 17}" text-anchor="middle" class="ax">${s}</text>`;
  g += `<text x="6" y="14" class="ax ink halo">${esc(a.name)}</text><text x="6" y="${h - 4}" class="ax ink halo">${esc(b.name)}</text>`;
  return `<svg class="viz" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Scores of ${esc(a.name)} above, ${esc(b.name)} below">${g}</svg>`;
}

// ---------- one alliance: three robots in a row ----------
export const lineup = (game, robots, { size = 74, tierWord }) => `<div class="lineup">${robots.map((r) => { const a = game.archetypes.find((x) => x.id === r.arch), t = game.tiers.find((x) => x.id === r.tier); return `<div class="bot">${robotPic(a, { size, color: robotVar(game, a.id) })}<b>${esc(tierWord(t))}</b><small>${esc(a.name)}</small>${r.defend ? '<span class="dtag">plays defense</span>' : ''}</div>`; }).join('')}</div>`;

// a tilting platform: level with a robot on it, or not
export const balanceTen = (k) => `<svg class="ten" viewBox="0 0 410 40" role="img" aria-label="${k} of 10 matches">${Array.from({ length: 10 }, (_, i) => { const on = i < k; return `<g transform="translate(${i * 41 + 20} 22)${on ? '' : ' rotate(-14)'}" opacity="${on ? 1 : .38}"><path d="M-17 6h34" stroke="${on ? 'var(--ok)' : 'var(--muted)'}" stroke-width="4.5" stroke-linecap="round"/><rect x="-9" y="-9" width="18" height="10" rx="3" fill="${on ? 'var(--ok)' : 'var(--muted)'}"/><circle cx="-5" cy="2" r="2.6" fill="var(--ink)"/><circle cx="5" cy="2" r="2.6" fill="var(--ink)"/></g><path d="M${i * 41 + 14} 37l6-8 6 8z" fill="${on ? 'var(--ok)' : 'var(--muted)'}" opacity="${on ? 1 : .38}"/>`; }).join('')}</svg>`;

// one alliance's score cut into where the points came from; both bars share one scale
export const PIECES = [['auto', 'Auto', 'var(--tier-0)'], ['cones', 'Cones', 'var(--robot-3)'], ['links', 'Links', 'var(--robot-2)'], ['end', 'Endgame', 'var(--robot-1)']];
export const pieces = (game, a) => { const links = a.links * (game.links?.points ?? 0); return { auto: a.autoPts, links, end: a.endPts, cones: a.score - a.autoPts - links - a.endPts }; };
export const scoreBar = (p, max, name) => `<div class="sbar" role="group" aria-label="${esc(name)}">${PIECES.map(([k, label, c]) => (p[k] > 0 ? `<i style="width:${r1(p[k] / max * 100)}%;background:${c}"${tip(`${name}, ${label.toLowerCase()}: ${Math.round(p[k])} points`)}></i>` : '')).join('')}</div>`;
