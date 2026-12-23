// The Robots page's own pictures: part icons, the range bars, the risk grid, and the words for parts and jobs.
import { esc } from './ui.js';
import { tip } from './viz.js';
import { chain, pointAt, towerLen, targets, OURS, MANUAL } from '../shared/build.js';

// ---------- parts as little drawings ----------
const S = 'fill="none" stroke="var(--ink)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"', C = 'stroke="var(--accent)" stroke-width="5" stroke-linecap="round" fill="none"';
const cone = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-6 0h12M0-15l4.6 15h-9.2z" fill="var(--cone)" stroke="var(--cone-edge)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></g>`;
const ICON = {
  Swerve: `<rect x="9" y="9" width="30" height="30" rx="4" ${S}/>${[[9, 9, 30], [39, 9, -30], [9, 39, -30], [39, 39, 30]].map(([x, y, r]) => `<rect x="${x - 3.5}" y="${y - 7}" width="7" height="14" rx="2.5" fill="var(--accent)" stroke="var(--ink)" stroke-width="1.6" transform="rotate(${r} ${x} ${y})"/>`).join('')}`,
  'Tank drive': `<rect x="14" y="8" width="20" height="32" rx="3" ${S}/>${[8, 32].map((x) => `<rect x="${x}" y="5" width="9" height="38" rx="4" fill="var(--accent)" stroke="var(--ink)" stroke-width="1.6"/><path d="M${x + 1} 13h7M${x + 1} 20h7M${x + 1} 27h7M${x + 1} 34h7" stroke="var(--bg)" stroke-width="1.6"/>`).join('')}`,
  Elevator: `<path d="M12 43V6h15v37M12 43h15" ${S}/><rect x="9" y="15" width="21" height="9" rx="2" fill="var(--accent)" stroke="var(--ink)" stroke-width="1.6"/><path d="M38 34V12M33 17l5-6 5 6" ${S}/>`,
  Arm: `<path d="M13 43V30M5 43h16" ${S}/><path d="M13 29L36 12" ${C}/><circle cx="13" cy="29" r="4.5" fill="var(--bg)" stroke="var(--ink)" stroke-width="2.4"/><path d="M40 21a28 28 0 0 1-9 13" ${S} stroke-dasharray="3 5"/>`,
  'Elevator and arm': `<path d="M10 43V6h12v37M10 43h12" ${S}/><path d="M22 20L40 12" ${C}/><circle cx="20" cy="21" r="4.5" fill="var(--bg)" stroke="var(--ink)" stroke-width="2.4"/><path d="M42 21a24 24 0 0 1-8 11" ${S} stroke-dasharray="3 5"/>`,
  'No lift': `<rect x="8" y="26" width="32" height="11" rx="3" fill="var(--accent)" stroke="var(--ink)" stroke-width="2.2"/><circle cx="15" cy="40" r="4" ${S}/><circle cx="33" cy="40" r="4" ${S}/>`,
  Wrist: `<path d="M5 24h13" ${C}/><circle cx="23" cy="24" r="5.5" fill="var(--bg)" stroke="var(--ink)" stroke-width="2.4"/><path d="M28 21l12-8" ${C}/><path d="M36 25a14 14 0 0 1-6 10M29 30l1 6 6-1" ${S}/>`,
  Claw: `<path d="M5 25h9" ${C}/><path d="M14 25l7-12h15l5 5M14 25l7 12h15l5-5" ${S}/>${cone(32, 32, .95)}`,
  'Floor intake': `<path d="M4 43h40" ${S}/><path d="M4 23l13 6" ${C}/><circle cx="21" cy="32" r="8" fill="var(--accent)" stroke="var(--ink)" stroke-width="2.2"/><path d="M21 27v10M16 32h10" stroke="var(--bg)" stroke-width="2"/>${cone(37, 41, .95)}`,
  balance: `<path d="M5 33l38-8" stroke="var(--copper-rule)" stroke-width="5" stroke-linecap="round"/><path d="M18 42l6-11 6 11z" fill="var(--copper-rule)"/><rect x="14" y="14" width="19" height="11" rx="3" transform="rotate(-12 24 20)" fill="var(--accent)" stroke="var(--ink)" stroke-width="1.8"/>`,
  auto: `<rect x="8" y="17" width="32" height="20" rx="5" fill="var(--accent)" stroke="var(--ink)" stroke-width="2.2"/><circle cx="18" cy="27" r="3" fill="var(--bg)"/><circle cx="30" cy="27" r="3" fill="var(--bg)"/><path d="M24 17V8M20 8h8" ${S}/><path d="M5 42h38" stroke="var(--copper-rule)" stroke-width="4" stroke-linecap="round"/>`,
  two: `${cone(15, 37, 1.45)}${cone(34, 37, 1.45)}`,
};
export const partPic = (name, size = 34) => `<svg class="part" viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true">${ICON[name] || `<circle cx="24" cy="24" r="14" ${S}/>`}</svg>`;

// ---------- plain words ----------
export const PLAIN = { // robots in the game file, one line each; a robot not listed here shows its own notes
  high_balance: 'Does it all: floor, shelf, high row, balance.',
  high_hopper: 'Carries two shelf cones at once. No floor pickup.',
  high_shelf: 'Scores high. Cannot pick up off the floor.',
  high_no_balance: 'Same scorer, but it only parks.',
  mid_balance: 'Short arm: middle and low rows only.',
  floor_low: 'Scoops cones off the floor into the low row.',
};
export const JOB = { // [short name, what it is missing]
  mobility: ['Leaves in auto', ''], balance_auto: ['Balances in auto', 'needs “Balance in auto”'], pickup_staged: ['Staged cones', 'needs a floor intake'], pickup_dbl: ['Shelf', 'needs a claw'], pickup_sgl: ['Chute', 'needs a claw or floor intake'], pickup_floor: ['Tipped cones', 'needs a floor intake'],
  score_high: ['High row', 'needs an elevator and a claw'], score_mid: ['Middle row', 'needs a claw plus an elevator or arm'], score_low: ['Low row', 'needs a claw or floor intake'], balance_end: ['Balances at the end', 'needs “Balance at the end”'], park: ['Parks', ''],
};

// ---------- range bars: solid bar = the middle match, whisker = a bad match to a great match ----------
export const rangeBar = ({ v, lo, hi, max, color, say }) => { const X = (x) => `${Math.min(100, Math.max(0, x / max * 100)).toFixed(1)}%`; return `<span class="rb"${say ? tip(say) : ''}><i style="width:${X(v)};background:${color}"></i><u style="left:${X(lo)};width:calc(${X(hi)} - ${X(lo)})"></u></span>`; };
export const rangeAxis = (max, step = 20) => `<span class="rx" aria-hidden="true">${Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => `<em style="left:${i * step / max * 100}%">${i * step}</em>`).join('')}</span>`;

// ---------- the risk grid as a map: right = hurts more, up = fails more ----------
export function riskMap(risk, LEVELS) {
  const word = (f, c) => (f + c >= 4 ? 'Test first' : f + c === 3 ? 'Watch closely' : f + c === 0 ? 'Relax' : '');
  const cell = (f, c) => `<div class="rk-c h${Math.min(4, f + c)}">${word(f, c) ? `<small>${word(f, c)}</small>` : ''}${risk.filter((r) => r.fail === f && r.cons === c).map((r) => `<span class="rk-p"${tip(`${r.mech}: ${r.n == null ? 'no failure data, this is our guess' : r.failWhy}. Without it the robot loses ${Math.round(r.share * 100)}% of its points.`)}>${partPic(r.mech, 30)}<b>${esc(r.mech)}</b></span>`).join('')}</div>`;
  return `<div class="rk" role="group" aria-label="Risk grid"><div class="rk-y"><span>How often it fails ▶</span></div>${[2, 1, 0].map((f) => `<div class="rk-l">${LEVELS[f]}</div>${[0, 1, 2].map((c) => cell(f, c)).join('')}`).join('')}<i></i>${LEVELS.map((l) => `<div class="rk-b">${l}</div>`).join('')}<div class="rk-x">How much it hurts when it breaks ▶</div></div>`;
}

// ---------- the builder ----------
export const LIFT = { none: ['No lift', 'Stays low'], arm: ['Arm', 'One pivot, swings up'], elevator: ['Elevator', 'A leaning tower'], elevarm: ['Elevator and arm', 'An arm on a tower'] };
export const PART = { lift: ['lift', ''], claw: ['Claw', 'Holds a cone'], wrist: ['Wrist', 'Turns and folds the claw'], floor: ['Floor intake', 'Scoops up floor cones'], two: ['Room for 2 cones', 'The most allowed'], autoBal: ['Balance in auto', ''], endBal: ['Balance at the end', ''] };
export const partIcon = { claw: 'Claw', wrist: 'Wrist', floor: 'Floor intake', two: 'two', autoBal: 'auto', endBal: 'balance' };
export const partWord = (k, d) => (k === 'lift' ? LIFT[d.lift][0].toLowerCase() : k === 'two' ? 'room for 2 cones' : PART[k][0].toLowerCase());
export const VIEWS = [['start', 'Start'], ['pickup_floor', 'Floor'], ['pickup_dbl', 'Shelf'], ['score_low', 'Low'], ['score_mid', 'Middle'], ['score_high', 'High']];
// does this view work? start = it fits the rules folded up
export const viewOk = (look, v) => (v === 'start' ? !look.checks.some((c) => c.id === 'start-size' && c.level === 'bad') : look.can.includes(v));

// The robot from the side, to scale, against the grid or the shelf. Everything is in inches: x = 0 is the front of the grid, z = 0 the carpet.
export function sideView(game, look, { w, view = 'score_high', say = '' } = {}) {
  const d = look.d, c = chain(d), N = game.nodes, lim = game.limits, X0 = -70, X1 = 57, Z0 = -5, Z1 = view === 'start' ? 64 : 86, k = w / (X1 - X0), h = (Z1 - Z0) * k, X = (x) => ((x - X0) * k).toFixed(1), Y = (z) => ((Z1 - z) * k).toFixed(1), small = w < 460;
  const line = (a, b, st) => `<path d="M${X(a[0])} ${Y(a[1])}L${X(b[0])} ${Y(b[1])}" ${st}/>`, ink = (n) => `stroke="var(--ink)" stroke-width="${n}" stroke-linecap="round" fill="none"`, us = (n) => `stroke="var(--accent)" stroke-width="${n}" stroke-linecap="round" fill="none"`, fine = 'stroke="var(--line-strong)" stroke-width="1.5" fill="none"', limit = 'stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="5 5" fill="none"', red = 'stroke="var(--bad)" stroke-width="2.5" stroke-dasharray="3 4" fill="none"';
  const box = (x, z, bw, bh, st) => `<rect x="${X(x)}" y="${Y(z + bh)}" width="${(bw * k).toFixed(1)}" height="${(bh * k).toFixed(1)}" ${st}/>`, dot = (x, z, r, st) => `<circle cx="${X(x)}" cy="${Y(z)}" r="${(r * k).toFixed(1)}" ${st}/>`;
  const word = (x, z, t, a = 'start', cls = 'ax ink') => `<text x="${X(x)}" y="${Y(z)}" text-anchor="${a}" class="${cls} halo">${esc(t)}</text>`;
  const coneAt = (x, z, o = 1, turn = 0) => { const b = MANUAL.coneBase / 2; return `<g opacity="${o}" transform="rotate(${turn} ${X(x)} ${Y(z + 6)})"><path d="M${X(x - b)} ${Y(z)}H${X(x + b)}M${X(x - b * .75)} ${Y(z)}L${X(x)} ${Y(z + MANUAL.coneTall)}L${X(x + b * .75)} ${Y(z)}z" fill="var(--cone)" stroke="var(--cone-edge)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></g>`; };
  const start = view === 'start', shelf = view === 'pickup_dbl', floor = view === 'pickup_floor', row = view.startsWith('score') ? view.slice(6) : null, spit = view === 'score_low' && !look.reach.score_low.ok && look.can.includes('score_low');
  const r = look.reach[view], T = targets(game)[view], goal = row ? (row === 'low' ? 5 : N[row].backIn) : 5;
  // the pose, seen from the frame, then how far back the robot has to stand
  let p = null; if (d.claw) p = start || floor || spit ? (d.lift === 'arm' ? pointAt(c, 0, look.stow?.phi ?? 90) : pointAt(c, 0, c.L ? 90 : 0)) : r?.at ?? null;
  const F = start ? -14 : floor ? -20 : r?.ok ? Math.min(-OURS.bumper, goal - p.x) : -OURS.bumper;
  let g = line([X0, 0], [X1, 0], ink(2));
  // what it reaches for
  if (row) {
    g += `<path d="M${X(14.5)} ${Y(0)}V${Y(11)}L${X(54)} ${Y(38.5)}V${Y(0)}z" fill="var(--hl)" stroke="var(--hl-rule)" stroke-width="1.5"/>` + box(54, 0, 3, 80, 'fill="var(--grey)"') + box(0, 0, 1, 5, 'fill="var(--hl-rule)"');
    for (const [n, z] of [['mid', 17], ['high', 28.7]]) g += line([N[n].backIn, z], [N[n].backIn, N[n].topIn], `stroke="var(--copper-rule)" stroke-width="${Math.max(3, 1.7 * k)}" fill="none"`);
    if (!small) g += word(N.high.backIn + 3, N.high.topIn - 4, `${N.high.topIn} in`) + word(N.mid.backIn + 3, N.mid.topIn - 4, `${N.mid.topIn} in`);
  } else if (shelf) g += box(0, game.shelfIn - 2, 13, 2, 'fill="var(--hl)" stroke="var(--hl-rule)" stroke-width="1.5"') + box(13, 0, 3, 78, 'fill="var(--grey)"') + (small ? '' : word(18, game.shelfIn - 1, 'Shelf')) + (r?.ok ? '' : coneAt(6, game.shelfIn));
  // the limits
  if (start) g += line([F - d.frameL - 4, lim.startHeightIn], [F + 4, lim.startHeightIn], limit) + word(F + 6, lim.startHeightIn - 1.5, `${lim.startHeightIn} in limit`, 'start', 'ax') + line([F, 0], [F, lim.startHeightIn], limit) + line([F - d.frameL, 0], [F - d.frameL, lim.startHeightIn], limit) + (small ? '' : word(F + 6, 24, 'Everything starts inside', 'start', 'ax') + word(F + 6, 24 - 16 / k, 'the frame', 'start', 'ax'));
  else g += line([X0 + 1, lim.heightIn], [F + lim.reachIn, lim.heightIn], limit) + line([F + lim.reachIn, 0], [F + lim.reachIn, lim.heightIn], limit) + word(X0 + 1, lim.heightIn + 1.5, `${lim.heightIn} in tall`, 'start', 'ax') + word(F + lim.reachIn, lim.heightIn + 1.5, `${lim.reachIn} in past the frame`, F + lim.reachIn > 10 ? 'end' : 'start', 'ax');
  // the robot
  const tower = c.T > 0, lean = c.lean * Math.PI / 180, S = tower ? towerLen(d) : 0, bx = tower ? Math.max(F - d.frameL + 2, F - 2 - S * Math.sin(lean)) : 0, rail = (t) => [bx + t * Math.sin(lean), OURS.base + t * Math.cos(lean)];
  if (tower) { const at = (OURS.low - OURS.base) / Math.cos(lean) + (p?.s ?? 0), end = at + 3; if (end > S) g += line(rail(S - 6), rail(end), ink(Math.max(2.5, 1.1 * k))); g += line(rail(0), rail(S), ink(Math.max(4, 2 * k))); if (p) { const q = rail(at); g += line(q, [F + c.x + p.s * Math.sin(lean), q[1]], us(Math.max(3.5, 1.6 * k))); } }
  if (d.lift === 'arm') g += line([F + c.x, 6], [F + c.x, c.z], ink(Math.max(4, 2 * k)));
  if (d.lift === 'none' && d.claw) g += line([F + c.x - 3, 6], [F + c.x - 3, c.z], ink(Math.max(3, 1.4 * k))) + line([F + c.x - 3, c.z], [F + c.x, c.z], ink(3));
  if (d.lift === 'arm' && !d.claw) g += line([F + c.x, c.z], [F + c.x, c.z - Math.min(d.armLen, c.z - 4)], us(Math.max(4, 2 * k)));
  if (d.two && !start) g += coneAt(F - d.frameL * .72, 7.5);
  g += box(F - d.frameL, 3, d.frameL, 4, 'rx="2" fill="var(--us)" stroke="var(--ink)" stroke-width="2"') + (start ? '' : box(F, 2, OURS.bumper, 5, 'rx="1.5" fill="var(--accent)"') + box(F - d.frameL - 3, 2, 3, 5, 'rx="1.5" fill="var(--accent)"'));
  g += (d.drive === 'tank' ? [.15, .38, .62, .85] : [.15, .85]).map((f) => dot(F - d.frameL * f, 2, 2, 'fill="var(--bg)" stroke="var(--ink)" stroke-width="2"')).join('');
  if (d.floor) { const out = floor || spit; g += line([F - 1, 8], out ? [F + 9, 7] : [F - 1, 17], us(Math.max(3, 1.5 * k))) + dot(out ? F + 10 : F - 2.5, out ? 6 : 18, 2.4, 'fill="var(--accent)" stroke="var(--ink)" stroke-width="1.6"') + (out ? coneAt(F + (spit ? 13 : 17), spit ? 1 : 0, 1, 90) : ''); }
  if (p) {
    const px = F + c.x + p.s * Math.sin(lean), pz = c.z + p.s * Math.cos(lean), cx = F + p.x;
    if (c.L) g += line([px, pz], [cx, p.z], us(Math.max(4, (d.lift === 'none' || d.lift === 'elevator' ? 1.6 : 2) * k))) + dot(px, pz, 1.8, 'fill="var(--bg)" stroke="var(--ink)" stroke-width="2"');
    if (d.wrist && (d.lift === 'arm' || d.lift === 'elevarm')) g += dot(cx - 3 * Math.cos(p.phi * Math.PI / 180), p.z - 3 * Math.sin(p.phi * Math.PI / 180), 1.5, 'fill="var(--bg)" stroke="var(--ink)" stroke-width="2"');
    if (!start && !floor && !spit) g += coneAt(cx, p.z - OURS.grip);
    g += line([cx - 4, p.z + 2.5], [cx + OURS.tip, p.z + 2.5], ink(2.5)) + line([cx - 4, p.z - 2.5], [cx + OURS.tip, p.z - 2.5], ink(2.5)) + line([cx - 4, p.z - 2.5], [cx - 4, p.z + 2.5], ink(2.5));
    if (r && !r.ok && T && !start && !spit) { // how far off
      const tx = F + T.out, tz = T.z0;
      if (r.miss === 'far') g += line([cx + 5, p.z], [tx, p.z], red) + line([tx, p.z - 4], [tx, p.z + 4], red) + word((cx + 5 + tx) / 2, p.z + 5, `${Math.max(1, Math.ceil(r.by - .05))} in short`, 'middle', 'ax sv-bad');
      if (r.miss === 'high') g += line([cx, p.z + 9], [cx, tz + 7], red) + word(cx + 3, (p.z + tz) / 2 + 9, `${Math.max(1, Math.ceil(r.by - .05))} in too low`, 'start', 'ax sv-bad');
    }
  }
  return `<svg class="viz sv" width="${w}" height="${h.toFixed(0)}" viewBox="0 0 ${w} ${h.toFixed(0)}" role="img" aria-label="${esc(`Side view, to scale. ${say}`)}">${g}</svg>`;
}
