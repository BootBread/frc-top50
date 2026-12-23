// BEARing: the robot builder. A design (a few parts and sizes) goes in; what it can reach, what breaks a rule,
// a rough weight, the reasons, and its score come out. No DOM here: the page and the node tests read the same answers.
//
// Side view, in inches. x = 0 is the front of the robot's frame and x grows toward the grid. z = 0 is the carpet.
// The point we follow is the middle of the claw, where it holds the cone.
//   arm            one pivot near the front of the frame; the claw is armLen away from it
//   elevator       a leaning tower; the claw rides up it, as far forward as it can sit and still start inside the frame
//   elevarm        the same tower with an arm that swings on top
//   none           the claw sits at one height
// A wrist lets the claw fold up inside the frame for the start and swing out later, so it also adds reach.
import { planMatch, MATCHES } from './model.js';
import { alignFor } from './stats.js';
import { rng } from './rng.js';
import { withArchetype } from './analysis.js';

// ---------- numbers from the manual that the game file does not hold ----------
export const MANUAL = { coneTall: 12.8125, coneBase: 8.375, chuteIn: 27.125 }; // 5.8.1 (p. 36), 5.8.1 (p. 36), 5.6.1 (p. 29)

// ---------- our own numbers: every one is a guess or a choice, and the page says so ----------
export const OURS = {
  bumper: 3, clear: 2, clearMax: 6, grip: 6, gripLo: 4, gripHi: 9, tip: 2, drop: 12, tilt: 25, wristLink: 12,
  bracket: 1, hinge: 3, pivotBack: 5, base: 3, low: 8, overlap: 6, stages: 3, shelfIn: 8, chuteOut: 10, lowOut: 7, room: 4, nearWeight: 115,
};
// what an extra part costs. "Extra" = not on the closest of the six robots, whose times already include their own parts.
export const EXTRA = {
  tank: 1.16,    // tank wheels on a robot whose closest match was timed on swerve: drives take 16% longer (shared/drive.js; the page passes the exact number)
  time: 1.03,    // each extra part: every pickup and every place takes 3% longer
  success: 0.01, // each extra part: 1 more miss in every 100 tries
  longArm: 1.03, longFrom: 36, longStep: 6, // each full 6 in of arm past 36 in: placing takes 3% longer
};
// pounds: rough, typical FRC parts, not weighed
export const POUNDS = { swerve: 66, tank: 54, arm: 9, armPerIn: .15, elevator: 10, stage: 5, swing: 6, wrist: 5, claw: 7, floor: 12, two: 5, frameFrom: 116, framePerIn: .2 };
// how much building each part is, 1 (a day or two) to 4 (weeks)
export const EFFORT = { arm: 2, elevator: 3, elevarm: 4, wrist: 1, claw: 1, floor: 2, two: 1, autoBal: 1, endBal: 0, size: 0 };

export const ASSUME = [
  ['The cone is 13 inches tall, 8⅜ inches wide', 'Manual 5.8.1, page 36.'],
  ['The chute opens 27 inches up', 'Manual 5.6.1, page 29.'],
  ['Bumpers stick out 3 inches', 'Our number. They touch the grid, so the frame stops 3 inches away.'],
  ['The cone clears the node by 2 inches', 'Our choice. Let go more than 6 inches up and it may bounce off.'],
  ['The claw holds the cone 6 inches up', 'Our choice.'],
  ['The claw sticks out 2 inches past the cone’s middle', 'Our choice. It counts toward the 48 inches.'],
  ['A cone still drops on if it leans 25° or less', 'Our guess.'],
  ['A cone can fall 12 inches into the low row', 'Our guess.'],
  ['A wrist adds 12 inches of reach', 'Our choice. It folds up inside the frame at the start.'],
  ['An elevator has 3 moving stages at most', 'Our choice.'],
  ['We never check tipping, motors or strength', 'A robot that passes here can still fall over.'],
];

// ---------- the design ----------
export const LIFTS = ['none', 'arm', 'elevator', 'elevarm'];
export const SLIDERS = { // [low, high, name, which lifts]
  frameL: [22, 36, 'Frame, front to back'], frameW: [22, 36, 'Frame, side to side'],
  clawH: [8, 50, 'Claw height', ['none']],
  pivotH: [14, 52, 'Pivot height', ['arm']], armLen: [16, 60, 'Arm length', ['arm']],
  stow: [18, 60, 'Tower height at the start', ['elevator', 'elevarm']], lean: [0, 55, 'Lean', ['elevator', 'elevarm']], slide: [10, 80, 'How far it slides', ['elevator', 'elevarm']],
  link: [14, 44, 'Arm on top', ['elevarm']],
};
export const SIZES = { // starting sizes: each lift works for its job as given
  none: { clawH: 8 }, arm: { pivotH: 37, armLen: 34 }, elevator: { stow: 29, lean: 44, slide: 65 }, elevarm: { stow: 38, lean: 24, slide: 56, link: 26 },
};
export const LONG_ARM = { pivotH: 50, armLen: 48 };
const BLANK = { lift: 'none', claw: false, wrist: false, floor: false, two: false, autoBal: false, endBal: false, drive: 'swerve', driveKey: null, frameL: 30, frameW: 28, ...SIZES.none, ...SIZES.arm, ...SIZES.elevator, link: SIZES.elevarm.link };
// anything missing or odd (old saved designs, hand-edited storage) becomes a safe value
export function design(d = {}) {
  d = d && typeof d === 'object' ? d : {};
  const out = { ...BLANK }; out.lift = LIFTS.includes(d.lift) ? d.lift : 'none'; Object.assign(out, SIZES[out.lift]);
  for (const k of ['claw', 'wrist', 'floor', 'two', 'autoBal', 'endBal']) out[k] = d[k] === true;
  out.drive = d.drive === 'tank' ? 'tank' : 'swerve'; out.driveKey = typeof d.driveKey === 'string' ? d.driveKey : null;
  for (const [k, [lo, hi]] of Object.entries(SLIDERS)) if (Number.isFinite(d[k])) out[k] = Math.min(hi, Math.max(lo, Math.round(d[k])));
  return out;
}
export const withLift = (d, lift) => design({ ...d, lift, ...SIZES[lift] });
// one of the six as a design. The game file has no sizes, so it gets the starting sizes.
export function fromArch(a) {
  const m = new Set(a.mechanisms), lift = m.has('Elevator') && m.has('Arm') ? 'elevarm' : m.has('Elevator') ? 'elevator' : m.has('Arm') ? 'arm' : 'none';
  return design({ lift, claw: m.has('Claw'), wrist: m.has('Wrist'), floor: m.has('Floor intake'), two: (a.hold ?? 1) > 1, autoBal: a.can.includes('balance_auto'), endBal: a.can.includes('balance_end'), drive: m.has('Tank drive') ? 'tank' : 'swerve' });
}
export const mechsOf = (d) => [d.drive === 'tank' ? 'Tank drive' : 'Swerve', ...(d.lift === 'elevator' || d.lift === 'elevarm' ? ['Elevator'] : []), ...(d.lift === 'arm' || d.lift === 'elevarm' ? ['Arm'] : []), ...(d.wrist ? ['Wrist'] : []), ...(d.claw ? ['Claw'] : []), ...(d.floor ? ['Floor intake'] : [])];
export const movingParts = (d) => mechsOf(d).filter((m) => m !== 'Tank drive').length;
export const effortOf = (d) => (d.lift === 'none' ? 0 : EFFORT[d.lift]) + ['wrist', 'claw', 'floor', 'two', 'autoBal', 'endBal'].reduce((s, k) => s + (d[k] ? EFFORT[k] : 0), 0);

// ---------- the trigonometry ----------
const RAD = Math.PI / 180, cos = (a) => Math.cos(a * RAD), sin = (a) => Math.sin(a * RAD), asin = (v) => Math.asin(v) / RAD, EPS = 1e-6;
// the claw's middle = pivot + slide up the tower + swing of the link
export function chain(d) {
  const tower = d.lift === 'elevator' || d.lift === 'elevarm', lean = tower ? d.lean : 0, T = tower ? d.slide : 0;
  if (d.lift === 'arm') return { x: -OURS.pivotBack, z: d.pivotH, L: d.armLen, lean, T };
  const L = d.lift === 'elevarm' ? d.link : d.wrist ? OURS.wristLink : 0;
  return { x: L ? -OURS.hinge : -OURS.bracket, z: tower ? OURS.low : d.clawH, L, lean, T };
}
export const pointAt = (c, s, phi) => ({ s, phi, x: c.x + s * sin(c.lean) + c.L * cos(phi), z: c.z + s * cos(c.lean) + c.L * sin(phi), top: 0 });
// every way to hold the claw at height z: a list of poses, 1 degree apart, plus the exact ends of the slide
function posesAt(c, z) {
  const out = [], add = (s, phi) => { if (s >= -EPS && s <= c.T + EPS) out.push(pointAt(c, Math.max(0, s), phi)); }, k = cos(c.lean);
  if (!c.L) { const s = (z - c.z) / k; if (c.T || Math.abs(s) < EPS) add(s, 0); return out; }
  for (const s of [0, c.T]) { const v = (z - c.z - s * k) / c.L; if (Math.abs(v) <= 1) add(s, asin(v)); }
  if (c.T) for (let phi = -90; phi <= 90; phi++) add((z - c.z - c.L * sin(phi)) / k, phi);
  return out;
}
const topOf = (c, p) => Math.max(p.z - OURS.grip + MANUAL.coneTall, c.z + p.s * cos(c.lean) + (c.T ? 4 : 3)); // the cone's tip, or the end of the lift
// can the claw be between z0 and z1, at least `out` inches past the frame, inside the height and reach limits?
export function solve(c, { z0, z1, out }, limits) {
  let all = []; const fixed = !c.L && !c.T, zs = fixed ? [c.z] : []; if (!fixed) for (let z = z0; z <= z1 + EPS; z += .5) zs.push(z);
  for (const z of zs) if (z >= z0 - EPS && z <= z1 + EPS) all = all.concat(posesAt(c, z));
  const lo = c.z - c.L, hi = c.z + c.T * cos(c.lean) + c.L;
  if (!all.length) return hi < z0 ? { ok: false, miss: 'high', by: z0 - hi, at: pointAt(c, c.T, c.L ? 90 : 0) } : { ok: false, miss: 'low', by: Math.max(0, lo - z1), at: pointAt(c, 0, c.L ? -90 : 0) };
  const far = all.filter((p) => p.x >= out - EPS), best = all.reduce((a, b) => (b.x > a.x ? b : a));
  if (!far.length) return { ok: false, miss: 'far', by: out - best.x, at: best };
  const good = far.filter((p) => p.x + OURS.tip <= limits.reachIn + EPS && topOf(c, p) <= limits.heightIn + EPS);
  if (!good.length) { const near = far.reduce((a, b) => (b.x < a.x ? b : a)), reach = near.x + OURS.tip > limits.reachIn + EPS; return { ok: false, miss: reach ? 'reach' : 'height', by: reach ? near.x + OURS.tip : topOf(c, near), at: near }; }
  // draw the calmest pose: closest to level, then closest in
  const pick = good.reduce((a, b) => (Math.abs(b.phi) + b.x * .2 < Math.abs(a.phi) + a.x * .2 ? b : a));
  return { ok: true, at: pick, phis: good.map((p) => p.phi) };
}
export function targets(game) {
  const N = game.nodes, over = (k) => ({ z0: N[k].topIn + OURS.clear + OURS.grip, z1: N[k].topIn + OURS.clearMax + OURS.grip, out: N[k].backIn + OURS.bumper });
  return { score_high: over('high'), score_mid: over('mid'), score_low: { z0: 4, z1: OURS.grip + OURS.drop, out: OURS.lowOut },
    pickup_dbl: { z0: game.shelfIn + OURS.gripLo, z1: game.shelfIn + OURS.gripHi, out: OURS.shelfIn }, pickup_sgl: { z0: MANUAL.chuteIn + 2, z1: MANUAL.chuteIn + 11, out: OURS.chuteOut } };
}
// the arm at the start: is there a way to fold it inside the frame, under the start height?
function stowArm(d, limits) {
  for (const phi of [-90, ...Array.from({ length: 90 }, (_, i) => -91 - i), 90]) {
    const x = -OURS.pivotBack + d.armLen * cos(phi), z = d.pivotH + d.armLen * sin(phi);
    if (x <= -1 && x >= -d.frameL + 1 && z >= 2 && z + 3 <= limits.startHeightIn) return { phi, x, z };
  }
  return null;
}
export const towerLen = (d) => (d.stow - OURS.base) / cos(d.lean); // along the tower
export const stagesOf = (d) => Math.max(1, Math.ceil(d.slide / Math.max(1, towerLen(d) - OURS.overlap) - EPS));

export function weightOf(d) {
  const P = POUNDS, w = { drive: P[d.drive] + Math.max(0, 2 * (d.frameL + d.frameW) - P.frameFrom) * P.framePerIn };
  if (d.lift === 'arm') w.lift = P.arm + P.armPerIn * d.armLen;
  if (d.lift === 'elevator' || d.lift === 'elevarm') w.lift = P.elevator + P.stage * stagesOf(d) + (d.lift === 'elevarm' ? P.swing + P.armPerIn * d.link : 0);
  for (const k of ['wrist', 'claw', 'floor', 'two']) if (d[k]) w[k] = P[k];
  return { parts: w, total: Object.values(w).reduce((a, b) => a + b, 0) };
}

const up = (n) => { const k = Math.max(1, Math.ceil(n - .05)); return `${k} inch${k === 1 ? '' : 'es'}`; }, whole = (n) => Math.round(n);
const PLACE = { score_high: 'the high node', score_mid: 'the middle node', score_low: 'the low row', pickup_dbl: 'the shelf', pickup_sgl: 'the chute' };
const NODE = { score_high: 'high row', score_mid: 'middle row', score_low: 'low row' };

// ---------- what the design can do, and why not ----------
// { can, only: { pickup: [scores] }, why: { action: sentence }, notes, reach: { target: pose }, checks, legal, weight }
export function inspect(game, raw) {
  const d = design(raw), lim = game.limits, c = chain(d), T = targets(game), acts = game.actions.map((a) => a.id), why = {}, only = {}, notes = [], reach = {};
  const who = d.lift === 'arm' || d.lift === 'elevarm' ? 'Your arm' : 'Your claw';
  for (const k of Object.keys(T)) reach[k] = d.claw ? solve(c, T[k], lim) : { ok: false, miss: 'claw' };
  const say = (k) => {
    const r = reach[k], to = PLACE[k];
    if (r.miss === 'claw') return k.startsWith('score') ? 'Nothing holds the cone up there. It needs a claw.' : `Nothing can grab a cone from ${to}. It needs a claw.`;
    if (d.lift === 'none' && k !== 'score_low' && (r.miss === 'high' || r.miss === 'low')) return `The claw stays at one height, and ${to} is not there. It needs an arm or an elevator.`;
    if (r.miss === 'far' && (k === 'score_low' || (!c.L && d.lift === 'none'))) return 'The claw can’t get past your own bumpers. A wrist would swing it out.';
    if (r.miss === 'far') return `${who} ends ${up(r.by)} short of ${to}.`;
    if (r.miss === 'high') return `${who} stops ${up(r.by)} too low for ${to}.`;
    if (r.miss === 'low') return `${who} can’t get low enough for ${to}.`;
    if (r.miss === 'reach') return `To get to ${to} it would stick out ${whole(r.by)} inches. The limit is ${lim.reachIn}.`;
    return `To get to ${to} it would stand ${whole(r.by)} inches tall. The limit is ${lim.heightIn}.`;
  };
  const can = new Set(['mobility', 'park']);
  if (d.autoBal) can.add('balance_auto'); else why.balance_auto = 'It has no balancing code for auto.';
  if (d.endBal) can.add('balance_end'); else why.balance_end = 'You chose not to balance at the end.';
  const claws = ['score_high', 'score_mid', 'score_low'].filter((k) => reach[k].ok);
  for (const k of ['score_high', 'score_mid', 'score_low']) { if (reach[k].ok || (k === 'score_low' && d.floor)) can.add(k); else why[k] = k === 'score_low' && !d.claw ? 'Nothing holds a cone. It needs a claw or a floor intake.' : say(k); }
  // which rows can a cone from this pickup go to? A claw without a wrist places a cone at the angle it took it, plus its own swing. In the low row any angle counts.
  const leanOk = (from, k) => k === 'score_low' || d.wrist || !c.L || from.some((a) => reach[k].phis.some((b) => Math.abs(a - b) <= OURS.tilt));
  // floor cones come in on their side. A wrist stands them up. So does an arm that hangs down to the intake and swings up level.
  const hang = c.L && !d.wrist ? [c.z - c.L, c.z + c.T * cos(c.lean) - c.L] : null, reachesIn = hang && hang[1] >= 2 - EPS && hang[0] <= 14 + EPS;
  const floorTo = d.floor ? ['score_high', 'score_mid', 'score_low'].filter((k) => k === 'score_low' || (reach[k].ok && (d.wrist || (d.lift !== 'none' && c.L > 0 && reachesIn && leanOk([0], k))))) : [];
  const rows = ['score_high', 'score_mid', 'score_low'].filter((k) => can.has(k));
  const feed = (id, to, missing) => { if (!to.length) { why[id] = missing; return; } can.add(id); if (to.length < rows.length) only[id] = to; };
  if (d.floor) for (const id of ['pickup_staged', 'pickup_floor']) feed(id, floorTo, '');
  else { why.pickup_staged = 'The claw can’t scoop off the floor in our data. It needs a floor intake.'; why.pickup_floor = 'A tipped cone needs a floor intake.'; }
  for (const id of ['pickup_dbl', 'pickup_sgl']) {
    let to = reach[id].ok ? claws.filter((k) => leanOk(reach[id].phis, k)) : [];
    if (id === 'pickup_sgl' && d.floor) to = rows.filter((k) => to.includes(k) || floorTo.includes(k));
    feed(id, to, reach[id].ok ? 'It can grab this cone, but it can’t place it anywhere.' : id === 'pickup_sgl' && !d.claw ? 'It needs a claw or a floor intake.' : say(id));
  }
  if (only.pickup_floor && claws.some((k) => k !== 'score_low')) notes.push(d.lift === 'elevator' ? 'Floor cones only go in the low row. They come in on their side, and nothing turns them up. A wrist would.' : hang && !reachesIn ? 'Floor cones only go in the low row. Your arm can’t hang down to the intake. Move the pivot, or add a wrist.' : 'Some rows are off limits for floor cones: they would arrive leaning. A wrist would fix it.');
  if (only.pickup_dbl) notes.push(`Shelf cones can’t go in the ${rows.filter((k) => !only.pickup_dbl.includes(k)).map((k) => NODE[k]).join(' or ')}: they would lean too far. A wrist would fix it.`);

  // ---- the rules, each with its receipt ----
  const tower = c.T > 0, S = tower ? towerLen(d) : 0, checks = [], add = (id, level, text) => checks.push({ id, level, text }), around = 2 * (d.frameL + d.frameW);
  const stow = d.lift === 'arm' ? stowArm(d, lim) : null;
  const tall0 = Math.max(12, d.lift === 'arm' ? Math.max(d.pivotH + 3, stow ? stow.z + 3 : 0) : tower ? Math.max(d.stow, d.lift === 'elevarm' ? c.z + c.L + 3 : 0, d.claw && d.wrist ? c.z + c.L + 3 : 0) : d.claw ? c.z + (c.L || 3) + 3 : 0);
  if (around > lim.startPerimeterIn) add('start-size', 'bad', `${around} inches around. The limit is ${lim.startPerimeterIn}.`);
  if (tall0 > lim.startHeightIn) add('start-size', 'bad', `${whole(tall0)} inches tall at the start. The limit is ${lim.startHeightIn}.`);
  if (d.lift === 'arm' && !stow && tall0 <= lim.startHeightIn) add('start-size', 'bad', 'The arm is too long to fold up inside the frame at the start.');
  const stick = tower ? S * sin(d.lean) - (d.frameL - OURS.room) : 0;
  if (stick > EPS) add('start-size', 'bad', `The leaning tower sticks out of the frame by ${up(stick)} at the start.`);
  if (!checks.length) add('start-size', 'ok', `At the start: ${around} inches around, ${whole(tall0)} tall.`);
  if (tower && stagesOf(d) > OURS.stages) add(null, 'bad', `Sliding ${d.slide} inches takes ${stagesOf(d)} stages with a tower this short. We stop at ${OURS.stages}.`);
  const used = Object.values(reach).filter((r) => r.ok).map((r) => r.at), tallest = Math.max(tall0, ...used.map((p) => topOf(c, p))), out = Math.max(d.floor ? 14 : 0, ...used.map((p) => p.x + OURS.tip));
  const full = tower && d.claw ? pointAt(c, c.T, 0) : null, armUp = d.claw && d.lift === 'arm' ? d.pivotH + d.armLen + 7 : 0;
  const maxTall = Math.max(full ? topOf(c, full) : 0, armUp), maxOut = full ? full.x + OURS.tip : d.lift === 'arm' && d.claw ? c.x + c.L + OURS.tip : 0;
  add('height', maxTall > lim.heightIn ? 'watch' : 'ok', maxTall > lim.heightIn ? (d.lift === 'arm' ? `Never swing the arm straight up: ${whole(maxTall)} inches. The limit is ${lim.heightIn}.` : `All the way up it is ${whole(maxTall)} inches. Stop it in code at ${lim.heightIn}.`) : `Never taller than ${whole(Math.max(tallest, maxTall))} inches.`);
  add('reach', maxOut > lim.reachIn ? 'watch' : 'ok', maxOut > lim.reachIn ? `All the way out it reaches ${whole(maxOut)} inches. Stop it in code at ${lim.reachIn}.` : out > 0 ? `Reaches ${whole(Math.max(out, maxOut))} inches past the frame.` : 'Nothing sticks out.');
  const weight = weightOf(d), lb = whole(weight.total);
  add('weight', lb > lim.weightLb ? 'bad' : lb > OURS.nearWeight ? 'watch' : 'ok', `About ${lb} pounds, by our rough guess.${lb > lim.weightLb ? ` The limit is ${lim.weightLb}.` : lb > OURS.nearWeight ? ' Close. Weigh every part.' : ''}`);
  if (d.floor && d.claw) add('one-side', 'ok', 'Claw and intake both go out the front. That is one side, so it is allowed.');
  if (d.two) add('two-cones', 'ok', 'Carries 2 cones, the most allowed.');
  return { d, can: acts.filter((a) => can.has(a)), only, why, notes, reach, stow, checks, legal: !checks.some((x) => x.level === 'bad'), weight, tall0, hold: d.two ? Math.min(2, game.carry?.max ?? 2) : 1 };
}

// ---------- the closest of the six ----------
// Same lift first (then adding a part can never swap in a different kind of robot's times), then fewest parts it does not have,
// then fewest parts it has and we don't, then the same balancing, then the order in the game file.
const family = (d) => (d.lift === 'elevarm' ? 'elevator' : d.lift);
const partSet = (d) => new Set([...(d.lift === 'arm' ? ['arm'] : d.lift === 'none' ? [] : ['elevator']), ...(d.lift === 'elevarm' ? [d.wrist ? 'swing' : 'wrist'] : []), ...['wrist', 'claw', 'floor', 'two'].filter((k) => d[k])]); // an arm on the elevator does a wrist's job, so it counts as one
function match(game, raw) {
  const d = design(raw), mine = partSet(d); let best = null;
  game.archetypes.forEach((a, i) => {
    const f = fromArch(a), its = partSet(f), extra = [...mine].filter((k) => !its.has(k)), less = [...its].filter((k) => !mine.has(k)).length, flags = (f.autoBal !== d.autoBal) + (f.endBal !== d.endBal), k = [family(f) === family(d) ? 0 : 1, extra.length, less, flags, i];
    if (!best || k.find((v, j) => v !== best.k[j]) < best.k[k.findIndex((v, j) => v !== best.k[j])]) best = { arch: a, design: f, extra, k };
  });
  return best;
}
export const isCopy = (game, raw) => { const d = design(raw), n = match(game, d); return n.k[0] + n.k[1] + n.k[2] + n.k[3] === 0 && n.design.drive === d.drive && d.lift === n.design.lift ? n.arch : null; };
// A part that opens nothing must not swap in another robot's times, so it is set aside for the match and then counted as extra.
export function nearest(game, raw) {
  const d = design(raw); if (isCopy(game, d)) return match(game, d);
  const now = inspect(game, d); let bare = d; const off = [];
  for (const k of ['wrist', 'claw', 'two', 'floor']) if (bare[k]) { const t = design({ ...bare, [k]: false }); if (same(now, inspect(game, t))) { bare = t; off.push(k); } }
  const n = match(game, bare), its = partSet(n.design); return { ...n, extra: [...n.extra, ...off.filter((k) => !its.has(k))] };
}
export function costOf(near, d) { // the guesses in EXTRA, for this design
  const long = d.lift === 'arm' ? Math.max(0, Math.floor((d.armLen - EXTRA.longFrom) / EXTRA.longStep)) : 0;
  return { extra: near.extra, long, tank: d.drive === 'tank' && near.design.drive === 'swerve', time: EXTRA.time ** near.extra.length, place: EXTRA.longArm ** long, miss: EXTRA.success * near.extra.length };
}

// ---------- the score: the same 200 sampled matches the six robots play ----------
const q = (s, p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
const store = new WeakMap(); // library -> answers, so a part switched off and on again is instant
// gear: this gearing's drive time against the usual gearing of the same drivetrain (1 = the same). The six were all timed at the same
// drive speeds, tank or swerve, so swerve on a tank robot earns nothing extra: the data has no such difference to give. tank: see EXTRA.tank.
// guesses: false leaves EXTRA out
export function setup(game, lib, raw, tier, { gear = 1, tank = EXTRA.tank, guesses = true, look = inspect(game, raw) } = {}) {
  const near = nearest(game, look.d), cost = costOf(near, look.d), k = guesses ? cost : { time: 1, place: 1, miss: 0 }, scale = {}, success = {}, driveScale = gear * (k.tank ? tank : 1);
  if (Math.abs(driveScale - 1) > 1e-9) scale.drive = driveScale;
  if (k.time !== 1 || k.place !== 1 || k.miss) for (const tc of Object.keys(game.timeClasses)) {
    if (!/^(intake|place)_/.test(tc)) continue; const m = k.time * (tc.startsWith('place') ? k.place : 1), al = alignFor(lib, tc, tier, near.arch.id);
    if (m !== 1) scale[tc] = m; if (k.miss && al?.success != null) success[tc] = Math.max(.02, al.success - k.miss);
  }
  const arch = { ...near.arch, name: 'Your robot', mechanisms: mechsOf(look.d), dof: movingParts(look.d), hold: look.hold, can: look.can };
  const g = withArchetype({ ...game, actions: Object.keys(look.only).length ? game.actions.map((a) => (look.only[a.id] ? { ...a, onlyTo: look.only[a.id] } : a)) : game.actions }, arch);
  const opts = {}; if (Object.keys(scale).length) opts.scale = scale; if (Object.keys(success).length) opts.success = success;
  // the planner remembers one strategy per robot id and ability list. This makes ours its own: it is not an action, so it changes nothing else
  const tag = [Object.entries(look.only).map(([p, s]) => `${p}>${s.join('+')}`).join(), scale.drive ? scale.drive.toFixed(5) : ''].join('~');
  if (tag !== '~') opts.without = [`~${tag}`];
  return { g, arch, opts, near, cost, key: [near.arch.id, look.can, look.hold, tag, JSON.stringify([scale, success]), tier].join('|') };
}
const sample = (game, lib, s, tier, n) => {
  let m = store.get(lib); if (!m) store.set(lib, m = new Map()); const key = `${s.key}|${s.opts.without ?? ''}|${n}`;
  if (!m.has(key)) { const v = Array.from({ length: n }, (_, i) => planMatch(s.g, lib, s.arch.id, tier, { ...s.opts, random: rng(1000 + i + 1) }).total), mean = v.reduce((a, b) => a + b, 0) / n; v.sort((a, b) => a - b); m.set(key, { med: q(v, .5), lo: q(v, .1), hi: q(v, .9), mean }); }
  return m.get(key);
};
// The planner picks its strategy from 40 trial matches that leave out our penalties, so it sometimes balances in auto when that costs points.
// A team can simply not do it. So a new design also plays without the auto balance, and keeps that when it averages 1 point more or better.
// A copy of one of the six is left alone: it must score exactly what the six score.
export const SKIP_GAIN = 1;
function choose(game, lib, raw, tier, o = {}) {
  const s = setup(game, lib, raw, tier, o), n = o.n ?? MATCHES, a = sample(game, lib, s, tier, n), keep = { s, a, skipAuto: 0 };
  if (!s.arch.can.includes('balance_auto') || (isCopy(game, raw) && !s.opts.scale && !s.opts.success)) return keep;
  const s2 = { ...s, opts: { ...s.opts, without: [...(s.opts.without ?? []), 'balance_auto'] } }, b = sample(game, lib, s2, tier, n);
  return b.mean - a.mean >= SKIP_GAIN ? { s: s2, a: b, skipAuto: b.mean - a.mean } : keep;
}
// skipAuto: how many points it gains by not balancing in auto (0 = it balances, or it can't)
export function play(game, lib, raw, tier, o = {}) { const c = choose(game, lib, raw, tier, o); return { ...c.a, skipAuto: c.skipAuto, near: c.s.near, cost: c.s.cost }; }
export const plan = (game, lib, raw, tier, o = {}) => { const { s } = choose(game, lib, raw, tier, o); return planMatch(s.g, lib, s.arch.id, tier, s.opts); };

// ---------- one part switched ----------
export const PART_KEYS = ['lift', 'claw', 'wrist', 'floor', 'two', 'autoBal', 'endBal'];
export const partsOn = (d) => PART_KEYS.filter((k) => (k === 'lift' ? d.lift !== 'none' : d[k]));
export const without = (d, k) => (k === 'lift' ? withLift(d, 'none') : design({ ...d, [k]: false }));
// a part that opens nothing: taking it off leaves the same abilities
const same = (a, b) => a.can.join() === b.can.join() && a.hold === b.hold && JSON.stringify(a.only) === JSON.stringify(b.only);
export const idleParts = (game, d, look = inspect(game, d)) => partsOn(d).filter((k) => same(look, inspect(game, without(d, k))));

// every single change worth trying: [{ to, kind, key, effort }]. Only legal robots that can do something new.
export function changes(game, raw) {
  const d = design(raw), now = inspect(game, d), out = [], better = (l) => l.legal && (!now.legal || l.hold > now.hold || l.can.some((a) => !now.can.includes(a)) || Object.keys(now.only).some((p) => l.can.includes(p) && (l.only[p]?.length ?? 9) > now.only[p].length));
  const add = (to, kind, key, effort) => { const l = inspect(game, to); if (better(l)) out.push({ to: l.d, kind, key, effort }); };
  for (const k of PART_KEYS.slice(1)) if (!d[k]) add({ ...d, [k]: true }, 'part', k, EFFORT[k]);
  for (const l of LIFTS.slice(1)) if (l !== d.lift) add(withLift(d, l), 'lift', l, EFFORT[l]);
  if (d.lift === 'arm') add({ ...d, ...LONG_ARM }, 'long', 'arm', 1);
  if (d.lift !== 'none') add({ ...d, ...SIZES[d.lift] }, 'reset', d.lift, 1);
  for (const [k, [lo, hi, , lifts]] of Object.entries(SLIDERS)) {
    if (lifts && !lifts.includes(d.lift)) continue;
    for (let n = 1; n <= hi - lo; n++) { const v = [d[k] + n, d[k] - n].filter((x) => x >= lo && x <= hi), hit = v.find((x) => better(inspect(game, { ...d, [k]: x }))); if (hit !== undefined) { add({ ...d, [k]: hit }, 'size', k, EFFORT.size); break; } }
  }
  return out;
}
export const CLOSE = 3; // closer than this, 200 sampled matches cannot tell two robots apart
// the change that adds the most points; among those within CLOSE of the best, the least work
export function bestChange(scored) {
  const top = Math.max(0, ...scored.map((x) => x.gain)); if (top < CLOSE) return null;
  return scored.filter((x) => x.gain >= CLOSE && x.gain > top - CLOSE).sort((a, b) => a.effort - b.effort || b.gain - a.gain)[0];
}
