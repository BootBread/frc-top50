// BEARing: WCP drivetrain options -> drive time. Speeds come from data/drivetrains-wcp.json.
// A trip is a trapezoid: speed up, cruise, slow down. Effective top speed is 80% of
// free speed (battery sag, carpet). Acceleration is traction-limited, and gearing
// taller than ~17 ft/s loses some of it, so the fastest gearing is not always quickest
// over a short trip. Tank pays a short turn-to-face on every trip.
import { driveTime } from './path.js';

export const EFF = 0.8, TRACTION = { swerve: 12, tank: 11 }, TURN = { swerve: 0, tank: 0.4 };

export async function loadDrives(base = '') {
  return (await fetch(`${base}data/drivetrains-wcp.json`)).json();
}

const tankFps = (cat, ratio) => (cat.motor.freeRpm / ratio) * (Math.PI * cat.tankWheelIn / 12) / 60;

// every buyable configuration: option + ratio
export function configs(cat) {
  const out = [];
  for (const o of cat.options) {
    if (o.type === 'swerve') {
      for (const r of cat.swerveRatios) ['low', 'mid', 'high'].forEach((p, i) => out.push({ key: `${o.id}|${r.id} ${p}`, option: o, ratio: `${r.id} ${p}`, fps: r.fps[i], type: 'swerve', cost: o.price * 4 }));
    } else {
      for (const r of o.ratios) out.push({ key: `${o.id}|${r}:1`, option: o, ratio: `${r}:1`, fps: +tankFps(cat, r).toFixed(1), type: 'tank', cost: o.price * 2 });
    }
  }
  return out;
}

export function tripTime(d, fps, type) {
  const v = EFF * fps, a = Math.min(TRACTION[type], TRACTION[type] * 17 / fps);
  const t = d < v * v / a ? 2 * Math.sqrt(d / a) : d / v + v / a;
  return t + TURN[type];
}

// the trips that matter for a cones cycle: grid <-> shelf, grid <-> staged cones, grid <-> charge station, on their real
// routes (shared/path.js), slowing for every corner
const TRIPS = [['grid', 'dbl_sub'], ['grid', 'staged'], ['grid', 'charge']];
const cfgSecs = (game, c) => TRIPS.reduce((s, [a, b]) => s + driveTime(game, a, b, EFF * c.fps, Math.min(TRACTION[c.type], TRACTION[c.type] * 17 / c.fps)) + TURN[c.type], 0);
const secs = new WeakMap();
const secsOf = (game, c) => { let m = secs.get(game.zones); if (!m) secs.set(game.zones, m = new Map()); const k = `${c.fps}|${c.type}`; if (!m.has(k)) m.set(k, cfgSecs(game, c)); return m.get(k); };

export const reference = (cat) => configs(cat).find((c) => c.key === `${cat.reference.id}|${cat.reference.ratio}`);

// drive-time multiplier vs the sim robot's drivetrain (planMatch opts.scale.drive)
export function driveScale(game, cat, cfg) {
  return secsOf(game, cfg) / secsOf(game, reference(cat));
}

// the configurations that reach a drive-time multiplier, cheapest first
export function meeting(game, cat, maxScale) {
  return configs(cat).map((c) => ({ ...c, scale: driveScale(game, cat, c) }))
    .filter((c) => c.scale <= maxScale + 1e-9).sort((a, b) => a.cost - b.cost || a.scale - b.scale);
}

export function bestConfig(game, cat) {
  return configs(cat).map((c) => ({ ...c, scale: driveScale(game, cat, c) })).sort((a, b) => a.scale - b.scale)[0];
}

export const label = (c) => `${c.option.name}, ${c.ratio} (${c.fps} ft/s)`;
