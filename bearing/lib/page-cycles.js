// Pictures and math for the Cycles page (cycles.html). The start page borrows the trip names.
// Every number comes from listCycles(); nothing here makes up a time or a score.
import { esc } from './ui.js';
import { tip } from './viz.js';
import { shortZone } from '../shared/model.js';

export const ROW = { high: 'high row', mid: 'middle row', low: 'low row' };
export const CONE = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-6 0h12M0-15l4.6 15h-9.2z" fill="var(--cone)" stroke="var(--cone-edge)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></g>`;
export const PART_COLOR = { drive: 'var(--tier-0)', grab: 'var(--robot-2)', place: 'var(--robot-3)' }; // same parts, same colors as the kit

export const tripName = (game, c, { cones = true } = {}) => `${shortZone(game, c.pickup.zone)} → ${ROW[c.score.node]}${cones && c.cones > 1 ? ` (${c.cones} cones)` : ''}`;
export const isTrip = (c) => c.kind === 'cycle';
export const endless = (c) => isTrip(c) && !c.pickup.capacity; // the human player keeps feeding; staged cones run out
export const earns = (c) => c.pps * c.time;                    // points a trip brings home, misses counted
export const lands = (c) => c.steps[1].pDone * c.steps[3].pDone;
// the four parts of a trip; retries after a miss are inside grab and place
export const parts = (c) => [
  { key: 'drive', name: 'Drive there', v: c.steps[0].travel },
  { key: 'grab', name: c.cones > 1 ? `Grab ${c.cones}` : 'Grab', v: c.steps[1].time - c.steps[1].travel },
  { key: 'drive', name: 'Drive back', v: c.steps[2].travel },
  { key: 'place', name: c.cones > 1 ? `Score ${c.cones}` : 'Score', v: c.steps[3].time - c.steps[3].travel },
].map((p) => ({ ...p, color: PART_COLOR[p.key] }));

// Whole trips that fit into the driving time. They stop early when the row is full or the staged cones are gone.
export function fit(game, c, time = c.time) {
  const T = game.match.length - game.match.auto, per = c.points / c.cones, land = c.cones * lands(c), cap = c.score.capacity ?? Infinity;
  const n = Math.floor(T / time + 1e-9), supply = Math.floor((c.pickup.capacity ?? Infinity) / c.cones), used = Math.min(n, supply, Math.ceil(cap / land - 1e-9)), cones = Math.min(used * land, cap);
  return { T, time, n, used, why: used < n && used === supply ? 'cones' : used < n || n * land > cap ? 'row' : '', pts: cones * per, cones, left: T - used * time };
}
export const FULL = { cones: 'no cones left', row: 'row is full' };

// one lane of the race: a block per trip
export function lane(game, c, { time = c.time, name = tripName(game, c), note = '', best = false, on = false, w = 600 } = {}) {
  const f = fit(game, c, time), pc = (t) => (t / f.T * 100).toFixed(2), px = time / f.T * w, coneW = Math.min(15, (px - 6) / c.cones);
  const cone = `<svg viewBox="-8 -17 16 19" width="${Math.max(7, coneW).toFixed(0)}" height="20" aria-hidden="true">${CONE(0, 0)}</svg>`;
  const blocks = Array.from({ length: f.used }, (_, i) => `<i class="tb" data-end="${((i + 1) * time).toFixed(3)}" data-dt="${time.toFixed(3)}" style="left:${pc(i * time)}%;width:calc(${pc(time)}% - 2px)"><b>${cone.repeat(c.cones)}</b></i>`).join('');
  const room = f.left / f.T * w, say = f.why ? FULL[f.why] : `${Math.round(f.left)} s left`;
  const rest = room > say.length * 6.6 + 12 ? `<em style="left:${pc(f.used * time)}%">${say}</em>` : '';
  return `<div class="lane${best ? ' best' : ''}${on ? ' on' : ''}" data-pts="${f.pts}" data-n="${f.used}"${tip(`${name}: ${f.used} trips of ${time.toFixed(1)} s, about ${Math.round(f.pts)} points${f.why ? `. Then ${f.why === 'row' ? 'the row is full' : 'the cones are gone'}` : `, ${f.left.toFixed(0)} s left over`}`)}><div class="ln-n">${esc(name)}${best ? '<span class="win">wins</span>' : ''}${note ? `<small>${esc(note)}</small>` : ''}</div><div class="ln-t">${blocks}${rest}</div><div class="ln-v"><b><span class="pts">${Math.round(f.pts)}</span> pts</b><small><span class="cnt">${f.used}</span> trip${f.used === 1 ? '' : 's'}</small></div></div>`;
}

// play the lanes: 135 seconds in about 7. Leaves the finished picture behind.
let raceId = 0;
export function runRace(box, T, { clock, done, secs = 7 } = {}) {
  const id = ++raceId, lanes = [...box.querySelectorAll('.lane')].map((l) => ({ l, tb: [...l.querySelectorAll('.tb')], pts: +l.dataset.pts, n: +l.dataset.n, p: l.querySelector('.pts'), c: l.querySelector('.cnt') }));
  box.classList.add('racing'); const t0 = performance.now();
  const step = (now) => {
    if (id !== raceId || !box.isConnected) return;
    const t = Math.min(T, (now - t0) / 1000 / secs * T);
    for (const x of lanes) { let k = 0; for (const b of x.tb) { const f = Math.max(0, Math.min(1, 1 - (+b.dataset.end - t) / +b.dataset.dt)); b.style.setProperty('--f', f); b.classList.toggle('on', f >= 1); if (f >= 1) k++; } x.p.textContent = Math.round(x.pts * (x.n ? k / x.n : 0)); x.c.textContent = k; x.c.nextSibling.textContent = k === 1 ? ' trip' : ' trips'; }
    if (clock) clock.textContent = `${Math.round(T - t)} s left`;
    if (t < T) return requestAnimationFrame(step);
    box.classList.remove('racing'); if (clock) clock.textContent = ''; done?.();
  };
  requestAnimationFrame(step);
}

// lines from Struggling to Elite, one per row, named at the right end
export function levelLines({ w, tiers, series, here, label }) {
  const h = Math.min(330, Math.max(240, w * .42)), small = w < 520, m = { l: 40, r: small ? 78 : 104, t: 26, b: 28 }, top = Math.max(...series.flatMap((s) => s.pts.map((p) => p.y))), st = [.05, .1, .2, .25, .5].find((s) => top / s <= 5) ?? 1, hi = Math.ceil(top / st) * st;
  const X = (i) => m.l + 10 + i * (w - m.l - m.r - 20) / (tiers.length - 1), Y = (v) => h - m.b - v / hi * (h - m.t - m.b); let g = '';
  for (let v = 0; v <= hi + 1e-9; v += st) g += `<line x1="${m.l}" x2="${w - m.r}" y1="${Y(v)}" y2="${Y(v)}" class="${v ? 'gl' : 'bl'}"/><text x="${m.l - 7}" y="${Y(v) + 4}" text-anchor="end" class="ax">${+v.toFixed(2)}</text>`;
  g += `<text x="2" y="13" class="ax">points per second</text><rect x="${X(here) - 24}" y="${m.t - 4}" width="48" height="${h - m.t - m.b + 4}" rx="8" fill="var(--accent-soft)"/>`;
  tiers.forEach((t, i) => { g += `<text x="${X(i)}" y="${h - 8}" text-anchor="middle" class="ax${i === here ? ' ink' : ''}">${esc(t)}</text>`; });
  const ends = series.map((s) => ({ s, y: Y(s.pts.at(-1).y) + 4 })).sort((a, b) => a.y - b.y); ends.forEach((e, i) => { if (i && e.y - ends[i - 1].y < 16) e.y = ends[i - 1].y + 16; });
  let marks = '';
  for (const { s, y } of ends) {
    g += `<path d="${s.pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p.y).toFixed(1)}`).join('')}" fill="none" stroke="${s.color}" stroke-width="${s.bold ? 3.5 : 2.2}" stroke-linejoin="round"/><text x="${X(tiers.length - 1) + 14}" y="${y}" class="ax ink">${esc(s.name)}</text>`;
    s.pts.forEach((p, i) => { const d = `<g${tip(p.tip)}><circle cx="${X(i)}" cy="${Y(p.y)}" r="12" fill="transparent"/>${p.best ? `<path d="M${X(i)} ${Y(p.y) - 8.5}l8.5 8.5-8.5 8.5-8.5-8.5z" fill="${s.color}" class="ring"/>` : `<circle cx="${X(i)}" cy="${Y(p.y)}" r="4.5" fill="${s.color}" class="ring"/>`}</g>`; if (p.best) marks += d; else g += d; });
  }
  g += marks;
  return `<svg class="viz" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">${g}</svg>`;
}
