// Pictures for the Our team page (team.html). Everything is drawn from data/team-9408-2025.json; gold diamond = us.
import { esc } from './ui.js';
import { tip } from './viz.js';

export const sigma = (n) => (n - 1500) / 250; // match13's normXp: 1500 is the mean, 250 is one standard deviation
export const sTxt = (z) => `${z >= 0 ? '+' : '−'}${Math.abs(z).toFixed(2)}σ`;
const gem = (x, y, r = 9, extra = '') => `<rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" rx="3" transform="rotate(45 ${x} ${y})" fill="var(--us)" stroke="var(--ink)" stroke-width="2" ${extra}/>`;

// every team on one bell curve, our seasons as flags. levels: [{ z, word }], seasons: [{ year, z, pct }]
export function bell({ w, seasons, pick, levels }) {
  const slim = w < 520, h = slim ? 270 : 310, base = h - 46, top = 26, L = slim ? -2.6 : -3.2, R = slim ? 2.9 : 3.2, X = (z) => 6 + (z - L) / (R - L) * (w - 12), hump = base - top - 34, Y = (z) => base - Math.exp(-z * z / 2) * hump, me = seasons.find((s) => s.year === pick);
  const area = (a, b) => { let d = `M${X(a)} ${base}`; for (let i = 0; i <= 80; i++) { const z = a + (b - a) * i / 80; d += `L${X(z).toFixed(1)} ${Y(z).toFixed(1)}`; } return `${d}L${X(b)} ${base}Z`; };
  let g = `<path d="${area(L, R)}" fill="var(--surface)" stroke="var(--line-strong)" stroke-width="1.5"/><path d="${area(L, me.z)}" fill="var(--tier-2)" opacity=".45"/>`;
  for (const l of levels) g += `<line x1="${X(l.z)}" x2="${X(l.z)}" y1="${Math.max(Y(l.z), base - hump * .16)}" y2="${base}" class="mk" opacity=".45"/><text x="${X(l.z)}" y="${base + 18}" text-anchor="middle" class="ax ink"${slim ? ' style="font-size:11.5px"' : ''}>${esc(l.word)}</text><text x="${X(l.z)}" y="${base + 34}" text-anchor="middle" class="ax">${esc(l.label)}</text>`;
  g += `<text x="${X(-.02)}" y="${base - hump * .34}" text-anchor="middle" class="ax ink" style="font-size:${slim ? 14 : 17}px">${Math.round(me.pct)} of every 100 teams</text><text x="${X(-.02)}" y="${base - hump * .34 + 20}" text-anchor="middle" class="ax">are behind us</text>`;
  const order = [...seasons.filter((s) => s !== me), me]; // the picked season is drawn last, on top
  for (const s of order) { const on = s === me, x = X(s.z), i = seasons.indexOf(s), y = top + i * 34 + 6, left = i < seasons.length - 1; g += `<g${tip(`${s.year}: ${sTxt(s.z)}, better than about ${Math.round(s.pct)} of every 100 teams`)}><line x1="${x}" x2="${x}" y1="${y}" y2="${base}" stroke="var(--ink)" stroke-width="${on ? 2.5 : 1}" opacity="${on ? 1 : .4}"/>${gem(x, y, on ? 10 : 6, on ? '' : 'opacity=".75"')}<text x="${left && slim ? x - 18 : x + 18}" y="${y + 5}" text-anchor="${left && slim ? 'end' : 'start'}" class="ax halo${on ? ' ink' : ''}" style="font-size:${on ? 16 : 13}px">${s.year}</text></g>`; }
  return `<svg class="viz" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Bell curve of all teams. In ${me.year} we were at ${sTxt(me.z)}, better than about ${Math.round(me.pct)} of every 100 teams.">${g}</svg>`;
}

// our seasons as a line, with next season's goals as flags on the right. goals: [{ z, name }]
export function journey({ w, seasons, goals, levels }) {
  const h = 290, m = { l: 62, r: 10, t: 14, b: 30 }, top = 3, n = seasons.length + 1, X = (i) => m.l + 30 + i * (w - m.l - m.r - (w < 520 ? 84 : 130)) / (n - 1), Y = (z) => h - m.b - z / top * (h - m.t - m.b); let g = '';
  for (const l of levels.filter((q) => q.z >= 0)) g += `<line x1="${m.l}" x2="${w - m.r}" y1="${Y(l.z)}" y2="${Y(l.z)}" class="${l.z ? 'gl' : 'bl'}" style="stroke:var(--line-strong)"/><text x="${m.l - 8}" y="${Y(l.z) + 4}" text-anchor="end" class="ax ink">${esc(l.word)}</text>`;
  g += `<path d="${seasons.map((s, i) => `${i ? 'L' : 'M'}${X(i)} ${Y(s.z)}`).join('')}" fill="none" stroke="var(--ink)" stroke-width="2.5"/>`;
  seasons.forEach((s, i) => { g += `<g${tip(`${s.year} ${s.game}: ${sTxt(s.z)}, rank ${s.rank}${s.note ? `. ${s.note}` : ''}`)}>${gem(X(i), Y(s.z), 9)}<text x="${X(i)}" y="${Y(s.z) + 30}" text-anchor="middle" class="ax ink halo">${sTxt(s.z)}</text></g><text x="${X(i)}" y="${h - 8}" text-anchor="middle" class="ax">${s.year}</text>`; });
  g += `<text x="${X(n - 1)}" y="${h - 8}" text-anchor="middle" class="ax">Next</text>`;
  for (const q of goals) g += `<g${tip(`${q.name}: ${q.tip}`)}><circle cx="${X(n - 1)}" cy="${Y(q.z)}" r="7" fill="var(--bg)" stroke="var(--ink)" stroke-width="2" stroke-dasharray="3 2.5"/><text x="${X(n - 1) + 13}" y="${Y(q.z) + 4}" class="ax ink halo">${esc(q.name)}</text></g>`;
  return `<svg class="viz" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Our level by season: ${seasons.map((s) => `${s.year} ${sTxt(s.z)}`).join(', ')}">${g}</svg>`;
}

// one trip as a bar, on a shared scale so two trips can be compared
export const trip = (name, parts, max, color, fmt) => { const sum = parts.reduce((s, p) => s + p[1], 0); return `<div class="trip"><div class="tr-n"><b>${esc(name)}</b><span>${fmt(sum)} s</span></div><div class="tr-b" style="width:${(sum / max * 100).toFixed(2)}%">${parts.map(([n, v], i) => `<i class="${v / max < .09 ? 'sm' : ''}" style="flex:${v} 1 0;background:${color[i]}"${tip(`${n}: ${fmt(v)} s`)}><em>${fmt(v)} s</em></i>`).join('')}</div></div>`; };
