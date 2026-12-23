// Must-haves page parts, shared with Our plan: the build order, and what a shelf of ideas would score.
import { mcMean, successRate, MECHS } from '../shared/targets.js';
import { planMatch, archById } from '../shared/model.js';
import { configs, driveScale, reference } from '../shared/drive.js';

// short names for the rows shared/wpd.js builds; anything not listed keeps its own text
export const SHORT = {
  swerve: 'Swerve drive', mobility: 'Drive out of the start zone in auto', pickup_dbl: 'Grab cones from the shelf', pickup_sgl: 'Catch cones from the chute', pickup_floor: 'Pick up tipped cones', pickup_staged: 'Grab the cones mid-field',
  hold2: 'Carry 2 cones at once', hp_any: 'Take cones from the human player', score_high: 'Place cones high', score_mid: 'Place cones in the middle row', score_low: 'Place cones low', balance_end: 'Balance at the end', park: 'Park at the end',
  balance_auto: 'Balance in auto', preload: 'Score the cone we start with', twopiece: 'Two-cone auto',
};
export const shortName = (r) => SHORT[r.id] ?? r.text.replace(/^Free speed ([\d.]+) ft\/s.*/, 'Top speed $1 ft/s').replace(/ \(.*\)$/, '').replace(/^Staged pickup/, 'Mid-field pickup').replace(/^Engage /, 'Balance ');
const FREE = ['mobility', 'park'], isPick = (x) => x.startsWith('pickup'), isScore = (x) => x.startsWith('score');

// What to build first. Start with a robot that only drives, then add whatever earns the most points per piece.
// The first cone step is a pair (a pickup and a row to place in), because one is no use without the other.
// Same planner, seeds and 100 matches as the prices on the sheet. Under 1 point is noise, so the list stops there;
// choices within that noise go to the one the finished robot uses most.
export function buildOrder(game, lib, archId, tier, { n = 100, noise = 1 } = {}) {
  const all = archById(game, archId).can, pts = (have) => mcMean(game, lib, archId, tier, { without: all.filter((x) => !have.includes(x)), n });
  const used = {}; for (const s of planMatch(game, lib, archId, tier).steps) for (const id of s.seq) used[id] = (used[id] || 0) + 1;
  const use = (ids) => ids.reduce((s, x) => s + (used[x] || 0), 0) / ids.length;
  let have = all.filter((x) => FREE.includes(x)), left = all.filter((x) => !have.includes(x)), cur = pts(have);
  const full = mcMean(game, lib, archId, tier, { n }), steps = [{ ids: ['drive'], pts: cur, gain: cur }];
  while (left.length) {
    const cones = have.some(isPick) && have.some(isScore), opts = left.filter((x) => cones || !isPick(x)).map((x) => [x]);
    if (!cones) for (const p of left.filter(isPick)) for (const s of left.filter(isScore)) opts.push([p, s]);
    const c = opts.map((ids) => { const v = pts([...have, ...ids]); return { ids, v, gain: v - cur, per: (v - cur) / ids.length }; }).sort((a, b) => b.per - a.per), best = c[0];
    if (!best || best.gain < noise) break;
    const pick = c.filter((o) => o.ids.length === best.ids.length && o.gain >= best.gain - noise).sort((a, b) => use(b.ids) - use(a.ids) || b.gain - a.gain)[0];
    have = [...have, ...pick.ids]; left = left.filter((x) => !pick.ids.includes(x)); cur = pick.v; steps.push({ ids: pick.ids, pts: cur, gain: pick.gain });
  }
  return { full, steps, left };
}
// the steps that already make 80% of the score: the must-haves we suggest on the shelves
export const coreSteps = (order) => { const i = order.steps.findIndex((s) => s.pts >= order.full * .8); return order.steps.slice(0, (i < 0 ? order.steps.length : i) + 1); };

export const STEP = {
  drive: ['Drivetrain', 'drives out and parks'], pickup_dbl: ['Shelf pickup'], pickup_sgl: ['Chute pickup'], pickup_floor: ['Tipped-cone pickup'], pickup_staged: ['Mid-field cone pickup'],
  score_high: ['Place high'], score_mid: ['Place middle'], score_low: ['Place low'], balance_end: ['Balance at the end'], balance_auto: ['Balance in auto'],
};
export const stepName = (s, arch) => (s.ids[0] === 'drive' ? `${arch?.mechanisms.includes('Swerve') ? 'Swerve' : arch?.mechanisms.includes('Tank drive') ? 'Tank' : ''} drivetrain`.trim().replace(/^./, (c) => c.toUpperCase()) : s.ids.map((x, i) => { const n = STEP[x]?.[0] ?? x; return i ? n[0].toLowerCase() + n.slice(1) : n; }).join(' + '));

// What a robot with only these sheet rows would score. Ability rows switch actions on; ladder rows ("in under 2.0 s", "works 87%") speed one part up.
export function shelfScore(game, lib, cat, archId, tier, ids, { n = 100 } = {}) {
  const arch = archById(game, archId), all = arch.can, on = new Set(), scale = {}, success = {}, opt = {};
  const low = (k, v) => { scale[k] = Math.min(scale[k] ?? 1, v); }, up = (k, v) => { success[k] = Math.max(success[k] ?? 0, v); };
  const cfgs = configs(cat), ref = reference(cat); let gear = 1;
  for (const id of ids) {
    let m;
    if (all.includes(id)) on.add(id);
    else if (id === 'hp_any') { on.add('pickup_dbl'); on.add('pickup_sgl'); }
    else if (id === 'twopiece') on.add('pickup_staged');
    else if (id === 'hold2') opt.hold = 2;
    else if ((m = id.match(/^fps([\d.]+)$/))) { const c = cfgs.find((x) => x.option.id === ref.option.id && x.fps === +m[1]); if (c) gear = Math.min(gear, driveScale(game, cat, c)); }
    else if ((m = id.match(/^bal([\d.]+)$/))) low('balance', +m[1]);
    else if ((m = id.match(/^balp([\d.]+)$/))) up('balance', +m[1]);
    else if ((m = id.match(/^((?:intake|place)_[a-z]+?)([\d.]+)$/))) low(m[1], +m[2]);
    else if ((m = id.match(/^((?:intake|place)_[a-z]+)p$/))) { const k = MECHS.find((x) => x.key === m[1]), p = k && successRate(lib, k, tier, archId); if (p != null) up(m[1], Math.min(.99, p + .1)); }
  }
  // a swerve robot without its swerve card drives like the best tank option, as on the sheet
  if (arch.mechanisms.includes('Swerve') && !ids.includes('swerve')) gear = Math.min(...cfgs.filter((c) => c.type === 'tank').map((c) => driveScale(game, cat, c)));
  if (gear !== 1) scale.drive = gear;
  const off = all.filter((x) => !on.has(x)), has = (k) => [...on].some((x) => x.startsWith(k));
  return { pts: mcMean(game, lib, archId, tier, { without: off, n, ...opt, ...(Object.keys(scale).length ? { scale } : {}), ...(Object.keys(success).length ? { success } : {}) }), picks: has('pickup'), places: has('score'), balances: has('balance') };
}
