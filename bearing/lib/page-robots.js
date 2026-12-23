// The Robots page's own pictures: part icons, the range bars, the risk grid, and the words for parts and jobs.
import { esc } from './ui.js';
import { tip } from './viz.js';

// ---------- parts as little drawings ----------
const S = 'fill="none" stroke="var(--ink)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"', C = 'stroke="var(--accent)" stroke-width="5" stroke-linecap="round" fill="none"';
const cone = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-6 0h12M0-15l4.6 15h-9.2z" fill="var(--cone)" stroke="var(--cone-edge)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></g>`;
const ICON = {
  Swerve: `<rect x="9" y="9" width="30" height="30" rx="4" ${S}/>${[[9, 9, 30], [39, 9, -30], [9, 39, -30], [39, 39, 30]].map(([x, y, r]) => `<rect x="${x - 3.5}" y="${y - 7}" width="7" height="14" rx="2.5" fill="var(--accent)" stroke="var(--ink)" stroke-width="1.6" transform="rotate(${r} ${x} ${y})"/>`).join('')}`,
  'Tank drive': `<rect x="14" y="8" width="20" height="32" rx="3" ${S}/>${[8, 32].map((x) => `<rect x="${x}" y="5" width="9" height="38" rx="4" fill="var(--accent)" stroke="var(--ink)" stroke-width="1.6"/><path d="M${x + 1} 13h7M${x + 1} 20h7M${x + 1} 27h7M${x + 1} 34h7" stroke="var(--bg)" stroke-width="1.6"/>`).join('')}`,
  Elevator: `<path d="M12 43V6h15v37M12 43h15" ${S}/><rect x="9" y="15" width="21" height="9" rx="2" fill="var(--accent)" stroke="var(--ink)" stroke-width="1.6"/><path d="M38 34V12M33 17l5-6 5 6" ${S}/>`,
  Arm: `<path d="M13 43V30M5 43h16" ${S}/><path d="M13 29L36 12" ${C}/><circle cx="13" cy="29" r="4.5" fill="var(--bg)" stroke="var(--ink)" stroke-width="2.4"/><path d="M40 21a28 28 0 0 1-9 13" ${S} stroke-dasharray="3 5"/>`,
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
export const PART_JOB = { Elevator: 'Lifts to the high row', Arm: 'Reaches the middle row', Wrist: 'Tilts the claw', Claw: 'Holds a cone', 'Floor intake': 'Scoops up floor cones' };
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
