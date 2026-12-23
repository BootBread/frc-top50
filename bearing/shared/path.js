// BEARing: how a robot really gets from one place to another.
//
// The game file lists the solid things on the field (grids, charge stations, barriers, walls of the substations) and the
// other alliance's zones, with sizes from the manual. A route is the shortest line that keeps the whole robot, bumpers
// included, clear of all of them (visibility graph + Dijkstra). Time along it: speed up, cruise, slow for each corner,
// stop (a forward and a backward pass over the corner speeds). No page or tool measures driving in a straight line.

export const HALF = 34 / 12 / 2; // half of a 34 in robot, bumpers included (a 28 in frame plus 3 in of bumper on each side)
const EPS = 0.02;

const inside = (p, r) => p.x > r.x0 + EPS && p.x < r.x1 - EPS && p.y > r.y0 + EPS && p.y < r.y1 - EPS;
// does the segment pass through the inside of the box? (Liang-Barsky on a box shrunk by EPS)
function crosses(a, b, r) {
  let t0 = 0, t1 = 1; const dx = b.x - a.x, dy = b.y - a.y;
  for (const [p, q] of [[-dx, a.x - r.x0 - EPS], [dx, r.x1 - EPS - a.x], [-dy, a.y - r.y0 - EPS], [dy, r.y1 - EPS - a.y]]) {
    if (Math.abs(p) < 1e-12) { if (q < 0) return false; continue; }
    const t = q / p; if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return t1 - t0 > 1e-9;
}

// every blocked box, grown by half a robot: the robot's center must stay outside them
export function blocked(game, half = HALF, skip = []) {
  return (game.field.obstacles ?? []).filter((o) => !skip.includes(o.id)).flatMap((o) => o.boxes.map(([x0, y0, x1, y1]) => ({ id: o.id, x0: x0 - half, y0: y0 - half, x1: x1 + half, y1: y1 + half })));
}

// shortest clear line between two points: [{x, y}, ...], or null when there is no way through
export function shortest(game, a, b, { half = HALF, skip = [] } = {}) {
  const B = blocked(game, half, skip), W = game.field, ok = (p) => p.x >= half - EPS && p.x <= W.length - half + EPS && p.y >= half - EPS && p.y <= W.width - half + EPS && !B.some((r) => inside(p, r));
  const N = [a, b]; for (const r of B) for (const p of [{ x: r.x0, y: r.y0 }, { x: r.x0, y: r.y1 }, { x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }]) if (ok(p)) N.push(p);
  const D = N.map(() => Infinity), from = N.map(() => -1), done = N.map(() => false); D[0] = 0;
  for (;;) {
    let u = -1; for (let i = 0; i < N.length; i++) if (!done[i] && D[i] < Infinity && (u < 0 || D[i] < D[u])) u = i;
    if (u < 0) return null; if (u === 1) break; done[u] = true;
    for (let v = 0; v < N.length; v++) { if (done[v]) continue; const d = D[u] + Math.hypot(N[u].x - N[v].x, N[u].y - N[v].y); if (d < D[v] - 1e-9 && !B.some((r) => crosses(N[u], N[v], r))) { D[v] = d; from[v] = u; } }
  }
  const out = []; for (let i = 1; i >= 0; i = from[i]) out.unshift(N[i]); return out;
}

export const lengthOf = (pts) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - pts[i].x, p.y - pts[i].y), 0);

// where the robot's center stops for a zone: a list, because a cone can go to any of 9 columns
export const stopsFor = (game, zone) => { const z = game.zones[zone]; return z.columns ? z.columns.map((y) => ({ x: z.x, y })) : [{ x: z.x, y: z.y }]; };

// The column that stands for all of them in a drawing: its trips are closest to the 9-column average the plans use.
const usuals = new WeakMap();
export function usual(game) {
  if (usuals.has(game.zones)) return usuals.get(game.zones);
  const n = Math.max(...Object.keys(game.zones).map((z) => stopsFor(game, z).length)), wide = Object.keys(game.zones).filter((z) => stopsFor(game, z).length > 1 && z !== 'start')[0], far = Object.keys(game.zones).filter((z) => stopsFor(game, z).length === 1); let best = 0, low = Infinity;
  if (wide) for (let c = 0; c < n; c++) { const off = far.reduce((s, z) => s + Math.abs(lengthOf(route(game, wide, z, { column: c })) - driveDist(game, wide, z)), 0); if (off < low) { low = off; best = c; } }
  usuals.set(game.zones, best); return best;
}

// Route between two zones. Ends on the charge station drive up a ramp, so it does not count as an obstacle there: the
// robot goes to the nearer ramp first. column: which of the 9 grid columns (default: the usual one)
const cache = new WeakMap();
export function route(game, from, to, { half = HALF, column = null } = {}) {
  let m = cache.get(game.zones); if (!m) cache.set(game.zones, m = new Map());
  if (column == null) column = usual(game);
  const key = `${from}|${to}|${half}|${column}`; if (m.has(key)) return m.get(key);
  const pt = (z) => { const s = stopsFor(game, z); return s[s.length === 1 ? 0 : column]; }, a = pt(from), b = pt(to);
  let best = null; const st = (game.field.obstacles ?? []).find((o) => o.id === 'charge')?.boxes[0], ramps = st ? [st[0] - half, st[2] + half] : [];
  if ((from === 'charge') !== (to === 'charge') && st) {
    const far = from === 'charge' ? b : a, c = from === 'charge' ? a : b;
    for (const x of ramps) { const p = shortest(game, far, { x, y: c.y }, { half }); if (p && (!best || lengthOf(p) + Math.abs(x - c.x) < lengthOf(best))) best = [...p, c]; }
    if (best && from === 'charge') best = best.reverse();
  } else best = from === to ? [a] : shortest(game, a, b, { half });
  if (best) best = best.filter((p, i, l) => !i || Math.hypot(p.x - l[i - 1].x, p.y - l[i - 1].y) > 1e-6);
  m.set(key, best); return best;
}

// Seconds to drive a line. v: top speed ft/s, a: ft/s2. Corners: the robot may round one off by CUT ft, which sets how
// fast it can take it (the "junction deviation" rule motion controllers use).
export const CUT = 0.75;
export function pathTime(pts, v, a) {
  const n = pts.length; if (n < 2) return 0;
  const L = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y)), V = Array(n).fill(v); V[0] = V[n - 1] = 0;
  for (let i = 1; i < n - 1; i++) {
    const p = pts[i - 1], q = pts[i], r = pts[i + 1], cos = ((p.x - q.x) * (r.x - q.x) + (p.y - q.y) * (r.y - q.y)) / (L[i - 1] * L[i]), s = Math.sqrt(Math.max(0, (1 - cos) / 2)); // sin of half the inside angle
    V[i] = s > 0.9999 ? v : Math.min(v, Math.sqrt(a * CUT * s / (1 - s)));
  }
  for (let i = 1; i < n; i++) V[i] = Math.min(V[i], Math.sqrt(V[i - 1] ** 2 + 2 * a * L[i - 1]));
  for (let i = n - 2; i >= 0; i--) V[i] = Math.min(V[i], Math.sqrt(V[i + 1] ** 2 + 2 * a * L[i]));
  return L.reduce((t, d, i) => { const top = Math.min(v, Math.sqrt((2 * a * d + V[i] ** 2 + V[i + 1] ** 2) / 2)), up = (top * top - V[i] ** 2) / (2 * a), down = (top * top - V[i + 1] ** 2) / (2 * a); return t + (top - V[i]) / a + (top - V[i + 1]) / a + Math.max(0, d - up - down) / top; }, 0);
}

// Feet and seconds between two zones. A trip to the grid is the average over its 9 columns.
const sets = (game, a, b) => { const n = Math.max(stopsFor(game, a).length, stopsFor(game, b).length); return n === 1 ? [null] : Array.from({ length: n }, (_, i) => i); };
const mean = (l) => l.reduce((s, x) => s + x, 0) / l.length;
const must = (p, a, b) => { if (!p) throw new Error(`No way to drive from ${a} to ${b}: check the obstacles and stops in the game file`); return p; };
export const driveDist = (game, a, b, o = {}) => (a === b ? 0 : mean(sets(game, a, b).map((c) => lengthOf(must(route(game, a, b, { ...o, column: c }), a, b)))));
export const driveTime = (game, a, b, v, acc, o = {}) => (a === b ? 0 : mean(sets(game, a, b).map((c) => pathTime(must(route(game, a, b, { ...o, column: c }), a, b), v, acc))));

// Share of the trip driven before the front bumper touches a line across the field (the center line, in auto: G302).
export function shareBefore(game, from, to, x, half = HALF) {
  const p = route(game, from, to); if (!p || p.length < 2) return 1; const all = lengthOf(p); let s = 0;
  for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y), a = p[i - 1].x + half, b = p[i].x + half; if (a <= x && b > x) return (s + d * (x - a) / (b - a)) / all; s += d; }
  return 1;
}
// Share of the trip driven before the whole robot is out of the community (mobility: Table 6-2). 1 = it never gets out.
const outs = new WeakMap();
export function shareOut(game, from, to, half = HALF) {
  let m = outs.get(game.zones); if (!m) outs.set(game.zones, m = new Map());
  const key = `${from}|${to}`; if (m.has(key)) return m.get(key);
  const p = route(game, from, to), B = game.community?.boxes ?? [[0, 0, game.community?.maxX ?? 16, game.field.width]], isIn = (q) => B.some(([x0, y0, x1, y1]) => q.x + half > x0 && q.x - half < x1 && q.y + half > y0 && q.y - half < y1);
  let f = 1; if (p?.length > 1 && isIn(p[0])) for (let i = 1; i <= 200; i++) if (!isIn(along(p, i / 200))) { f = i / 200; break; }
  m.set(key, f); return f;
}

// the line moved d feet to its left, so a trip there and a trip back can be drawn side by side
export function offset(pts, d) {
  const n = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: p.x - (b.y - a.y) / l * d, y: p.y + (b.x - a.x) / l * d }; });
  return n;
}

// the same line with its corners rounded, as an SVG path. X, Y turn feet into pixels
export function svgPath(pts, X, Y, r = 2.2) {
  if (!pts?.length) return ''; const P = (p) => `${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`; let d = `M${P(pts[0])}`;
  for (let i = 1; i < pts.length - 1; i++) { const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]], la = Math.hypot(a.x - b.x, a.y - b.y), lc = Math.hypot(c.x - b.x, c.y - b.y), k = Math.min(r, la / 2, lc / 2), at = (q, l) => ({ x: b.x + (q.x - b.x) * k / l, y: b.y + (q.y - b.y) * k / l }); d += `L${P(at(a, la))}Q${P(b)} ${P(at(c, lc))}`; }
  return pts.length > 1 ? `${d}L${P(pts.at(-1))}` : d;
}
// the point a share f of the way along
export function along(pts, f) { let left = lengthOf(pts) * Math.min(1, Math.max(0, f)); for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); if (left <= d || i === pts.length - 1) { const k = d ? Math.min(1, left / d) : 0; return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * k }; } left -= d; } return pts[0]; }
