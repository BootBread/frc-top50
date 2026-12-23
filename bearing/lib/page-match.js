// The Match page's own pictures: a plan turned into a movie (tracks), the trip strip, and the field with a moving robot.
// Everything comes from planMatch's steps and the same action costs the planner used. tracks() rebuilds each step from
// those costs, so the pieces add up to the step's own dt; `drift` says by how much they don't (it should be 0).
import { esc } from './ui.js';
import { fieldMap } from './viz.js';
import { actionById, actionCost, autoWait } from '../shared/model.js';

const PLACE = { high: 'the high row', mid: 'the middle row', low: 'the low row' };
const GRAB = { pickup_staged: 'a staged cone off the floor', pickup_dbl: 'a cone from the shelf', pickup_sgl: 'a cone from the chute', pickup_floor: 'a tipped cone off the floor' };
const TO = { staged: 'the staged cones', dbl_sub: 'the shelf', sgl_sub: 'the chute', lz_floor: 'the loading zone', grid: 'our grid', charge: 'the charge station' };
export const SOURCE = { pickup_staged: 'Staged cone', pickup_dbl: 'Shelf', pickup_sgl: 'Chute', pickup_floor: 'Tipped cone' };
export const isTrip = (s) => s.seq.some((id) => id.startsWith('pickup'));

// what one step is called: "Trip 3: shelf to high"
export function stepName(plan, i) {
  const s = plan.steps[i], n = plan.steps.slice(0, i + 1).filter(isTrip).length;
  if (isTrip(s)) { const k = s.seq.filter((x) => x.startsWith('pickup')).length, rows = [...new Set(s.cones.map((c) => ({ high: 'high', mid: 'middle', low: 'low' }[c.node])))].join(' and '); return `Trip ${n}: ${(SOURCE[s.seq.find((x) => x.startsWith('pickup'))] || 'cone').toLowerCase()}${k > 1 ? ` ×${k}` : ''} to ${rows}`; }
  if (s.seq.includes('balance_auto')) return 'Balance in auto';
  if (s.seq.includes('balance_end')) return 'Balance at the end';
  if (s.seq.includes('park')) return 'Park at the end';
  return 'Score the starting cone';
}
// points a step adds to the rounded score, so the labels always add up to the score on the board
export const addOf = (plan, i) => Math.round(plan.steps[i].total) - Math.round(i ? plan.steps[i - 1].total : 0);

export function tracks(game, lib, plan) {
  const A = actionById(game), AUTO = game.match.auto, END = game.match.length, mid = game.field.length / 2, out = game.community?.maxX ?? 16;
  const segs = [], events = []; let pos = 'start', drift = 0, held = 1;
  const add = (o) => { if (o.t1 - o.t0 > 1e-9) segs.push(o); };
  plan.steps.forEach((s, step) => {
    const endsAuto = s.seq.includes('balance_auto'), slack = s.t0 >= AUTO && plan.idle > 0 && !endsAuto && s.phase !== 'endgame' ? 1 / (1 - plan.idle) : 1;
    let t = s.t0, cone = 0, cross = null; const conePts = (s.cones || []).reduce((k, c) => k + c.pts, 0);
    for (const id of s.seq) {
      const a = A[id], c = actionCost(lib, a, pos, plan.tier, plan.arch.id), x0 = game.zones[pos].x, x1 = game.zones[a.zone].x, wait = autoWait(game, a, x0, t, c.travel), f = wait > 0 && x1 > mid && x0 < mid ? (mid - x0) / (x1 - x0) : 1;
      const go = { from: pos, to: a.zone, step, held }, d = c.travel * slack, say = a.type === 'endgame' || a.type === 'auto' && id !== 'mobility' ? `Driving to ${TO.charge}` : id === 'mobility' ? 'Leaving the community' : a.zone === 'grid' ? `Driving back to ${TO.grid}` : `Driving to ${TO[a.zone] || a.zone}`;
      if (cross == null && x0 < out && x1 > out) cross = t + d * (out - x0) / (x1 - x0);
      add({ ...go, kind: 'drive', t0: t, t1: t + d * f, u0: 0, u1: f, say });
      add({ ...go, kind: 'wait', t0: t + d * f, t1: t + d * f + wait * slack, u0: f, u1: f, say: 'Waiting at midfield. Robots cannot cross until auto ends' });
      add({ ...go, kind: 'drive', t0: t + d * f + wait * slack, t1: t + d + wait * slack, u0: f, u1: 1, say });
      t += d + wait * slack; const work = (c.time - c.travel) * slack, at = { from: a.zone, to: a.zone, step, held, u0: 1, u1: 1, t0: t, t1: t + work };
      if (a.type === 'pickup') { add({ ...at, kind: 'grab', say: `Grabbing ${GRAB[id] || 'a cone'}` }); held++; }
      else if (a.type === 'score') { add({ ...at, kind: 'place', say: `Placing a cone on ${PLACE[a.node]}` }); held--; }
      else add({ ...at, kind: 'balance', say: id === 'park' ? 'Parking' : id === 'mobility' ? 'Leaving the community' : 'Balancing on the charge station' });
      t += work; pos = a.zone;
      if (a.type === 'score' && s.cones?.[cone]) { const k = s.cones[cone++]; drift = Math.max(drift, Math.abs(k.t - t)); events.push({ t: k.t, pts: k.pts, node: k.node, step }); }
      else if (id === 'balance_auto' || a.type === 'endgame') events.push({ t, pts: s.pts - conePts - (s.seq.includes('mobility') ? A.mobility.points : 0), step });
    }
    const extra = s.pts - events.filter((e) => e.step === step).reduce((k, e) => k + e.pts, 0);
    if (extra > .01) events.push({ t: cross ?? t, pts: extra, step, leave: true });
    if (endsAuto) { held = 0; add({ from: 'charge', to: 'charge', step, held, u0: 1, u1: 1, t0: t, t1: s.t0 + s.dt, kind: 'wait', say: 'On the charge station, waiting for auto to end' }); t = Math.max(t, s.t0 + s.dt); }
    drift = Math.max(drift, Math.abs(t - s.t0 - s.dt));
  });
  add({ from: pos, to: pos, step: plan.steps.length, held: 0, u0: 1, u1: 1, t0: plan.end, t1: END, kind: 'done', say: 'Finished' });
  return { segs, events: events.sort((a, b) => a.t - b.t), drift, end: END };
}

// the match at second t
export function stateAt(tr, plan, t) {
  const seg = tr.segs.find((s) => t < s.t1 - 1e-6) || tr.segs.at(-1), filled = { high: 0, mid: 0, low: 0 }; let score = 0, staged = 0;
  for (const e of tr.events) if (e.t <= t + 1e-6) { score += e.pts; if (e.node) filled[e.node]++; }
  for (const s of tr.segs) if (s.kind === 'grab' && s.to === 'staged' && s.t1 <= t + 1e-6) staged++;
  return { seg, score, filled, staged, u: seg ? seg.u0 + (seg.u1 - seg.u0) * Math.min(1, Math.max(0, (t - seg.t0) / (seg.t1 - seg.t0 || 1))) : 1 };
}

// where the points come from. A cone that finishes three in a row also pays the link bonus; the rest is its own row.
export function pointSources(game, plan) {
  const A = actionById(game), L = game.links, n = { high: 0, mid: 0, low: 0 }, o = { cones: 0, links: 0, balance: 0, other: 0 };
  for (const s of plan.steps) {
    let c = 0;
    for (const k of s.cones || []) { n[k.node]++; c += k.pts; const a = A[`score_${k.node}`], own = k.t < game.match.auto ? a.points.auto : a.points.teleop, bonus = L && n[k.node] % L.size === 0 ? L.points : 0; o.links += k.pts * bonus / (own + bonus); o.cones += k.pts * own / (own + bonus); }
    const rest = s.pts - c, mob = s.seq.includes('balance_auto') ? (s.seq.includes('mobility') ? A.mobility.points : 0) : 0;
    if (s.seq.includes('balance_auto') || s.seq.includes('balance_end')) { o.balance += rest - mob; o.other += mob; } else o.other += rest;
  }
  return o;
}

// ---------- the strip: 150 seconds as colored trips ----------
export const coneSvg = (h = 16) => `<svg class="mini" viewBox="-8 -17 16 19" width="${h * .84}" height="${h}" aria-hidden="true"><path d="M-6 0h12M0-15l4.6 15h-9.2z" fill="var(--cone)" stroke="var(--cone-edge)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
export function strip(game, plan, { color, buttons = false } = {}) {
  const T = game.match.length, P = (x) => `${(x / T * 100).toFixed(2)}%`;
  const blocks = plan.steps.map((s, i) => {
    const add = addOf(plan, i), bal = !(s.cones?.length), say = `${stepName(plan, i)}. ${Math.round(s.dt)} seconds, ${add} point${add === 1 ? '' : 's'}`, at = `left:${P(s.t0)};width:${P(s.dt)};--c:${bal ? 'var(--copper-rule)' : color}`;
    const inner = buttons ? `<b>+${add}</b>` : '';
    return buttons ? `<button type="button" class="tb${bal ? ' bal' : ''}${s.dt < 3 ? ' tiny' : s.dt < (add > 9 ? 12 : 8) ? ' thin' : ''}" style="${at}" data-go="${i}" data-tip="${esc(say)}" aria-label="${esc(say)}. Jump there">${inner}</button>` : `<span class="tb${bal ? ' bal' : ''}" style="${at}"></span>`;
  }).join('');
  const cones = plan.steps.flatMap((s) => s.cones || []).map((c) => `<i class="cn" style="left:${P(c.t)}">${coneSvg(buttons ? 19 : 15)}</i>`).join('');
  return `<div class="ts"><u class="au" style="width:${P(game.match.auto)}"></u>${blocks}${cones}</div>`;
}
export const axisRow = (game) => `<div class="tx" aria-hidden="true">${[0, 30, 60, 90, 120, 150].filter((x) => x <= game.match.length).map((x) => `<span style="left:${x / game.match.length * 100}%">${x}${x ? '' : ' s'}</span>`).join('')}</div>`;

// ---------- the field ----------
// one curve per pair of places, bent so it goes around the charge station (feet; + is up the page)
const BEND = { 'grid|staged': -11.4, 'dbl_sub|grid': 10.5, 'grid|sgl_sub': 9.5, 'grid|lz_floor': 12 };
const bend = (a, b) => BEND[[a, b].sort().join('|')] ?? 0;
export function fieldGeo(game, w) {
  const p = 10, k = (w - p * 2) / game.field.length, X = (x) => p + x * k, Y = (y) => p + (game.field.width - y) * k, Z = game.zones;
  const curve = (a, b) => { const q = bend(a, b); return { ax: X(Z[a].x), ay: Y(Z[a].y), bx: X(Z[b].x), by: Y(Z[b].y), cx: (X(Z[a].x) + X(Z[b].x)) / 2, cy: (Y(Z[a].y) + Y(Z[b].y)) / 2 - q * k }; };
  return { k, X, Y, curve, at: (a, b, u) => { const c = curve(a, b), v = 1 - u; return [v * v * c.ax + 2 * v * u * c.cx + u * u * c.bx, v * v * c.ay + 2 * v * u * c.cy + u * u * c.by]; }, d: (a, b) => { const c = curve(a, b); return `M${c.ax} ${c.ay}Q${c.cx} ${c.cy} ${c.bx} ${c.by}`; }, small: w < 520 };
}
export function matchField(game, tr, { w, color }) {
  const G = fieldGeo(game, w), pairs = new Map(), size = G.small ? 17 : 25;
  for (const s of tr.segs) if (s.kind === 'grab') { const o = pairs.get(s.to) || { n: 0, steps: new Set() }; o.n++; o.steps.add(s.step); pairs.set(s.to, o); }
  const trips = [...pairs].map(([z, o]) => ({ from: 'grid', to: z, color, wide: 3, bow: -bend('grid', z) * G.k / (G.small ? .5 : 1), label: `${o.steps.size} trip${o.steps.size === 1 ? '' : 's'} between our grid and ${TO[z]}` }));
  const counts = [...pairs].map(([z, o]) => { const [x, y] = G.at('grid', z, z === 'staged' ? .72 : .6); return `<g><rect x="${x - 26}" y="${y - 12}" width="52" height="23" rx="11.5" fill="var(--bg)" stroke="${color}" stroke-width="1.5"/><text x="${x}" y="${y + 4.5}" text-anchor="middle" class="ax ink">${o.steps.size} trip${o.steps.size === 1 ? '' : 's'}</text></g>`; }).join('');
  const bx = G.X(12.85), extra = `<text x="${bx}" y="${G.Y(11.4)}" text-anchor="middle" class="ax ink">Balance</text><text x="${G.X(23.4)}" y="${G.Y(.7)}" text-anchor="middle" class="ax ink halo">${G.small ? 'Cones' : 'Staged cones'}</text><text x="${G.X(G.small ? 47.8 : 43.4)}" y="${G.Y(24.4)}" ${G.small ? ' text-anchor="end"' : ''} class="ax ink halo">Chute</text><text x="${G.X(.5)}" y="${G.Y(20)}" class="ax ink halo">Our grid</text><text x="${G.X(53.9)}" y="${G.Y(24.4)}" text-anchor="end" class="ax ink halo">Shelf</text><path id="nowpath" d="" fill="none" stroke="var(--ink)" stroke-width="2" stroke-dasharray="2 6" stroke-linecap="round"/>${counts}<g id="bot"><rect x="${-size / 2}" y="${-size / 2}" width="${size}" height="${size}" rx="${size / 5}" fill="${color}" stroke="var(--ink)" stroke-width="2.2"/><g id="cargo"></g></g>`;
  return fieldMap(game, { w, trips, labels: ['lz_floor'], extra });
}
export const cargo = (n, small) => { const s = small ? .72 : 1; return Array.from({ length: n }, (_, i) => `<g transform="translate(${n > 1 ? (i ? 6 : -6) * s : 0} ${6 * s}) scale(${s})"><path d="M-6 0h12M0-15l4.6 15h-9.2z" fill="var(--cone)" stroke="var(--cone-edge)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></g>`).join(''); };
