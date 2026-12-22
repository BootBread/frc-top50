// Bearing page helpers: masthead + nav, data loading, formatting, URL state.
import { parseRuns, buildLibrary, badge, runsFit } from '../shared/stats.js';

// ---- theme: auto (follow the system) / light / dark, saved in localStorage ----
const THEME_KEY = 'bearing.theme', THEMES = ['auto', 'light', 'dark'];
const THEME_ICON = {
  auto: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 1.8a6.2 6.2 0 0 1 0 12.4z" fill="currentColor"/></svg>',
  light: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3.2" fill="currentColor"/><g stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M8 1v1.6M8 13.4V15M1 8h1.6M13.4 8H15M3 3l1.1 1.1M11.9 11.9 13 13M3 13l1.1-1.1M11.9 4.1 13 3"/></g></svg>',
  dark: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.5 10.2A6 6 0 0 1 5.8 2.5a6 6 0 1 0 7.7 7.7z" fill="currentColor"/></svg>',
};
const getTheme = () => { try { const t = localStorage.getItem(THEME_KEY); return THEMES.includes(t) ? t : 'auto'; } catch { return 'auto'; } };
function applyTheme(t) {
  if (t === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
}
applyTheme(getTheme());
const themeButton = (t = getTheme()) => `<button type="button" class="theme" data-theme-toggle title="Theme: ${t} (click to change)" aria-label="Theme: ${t}. Click to change.">${THEME_ICON[t]}<span class="lbl">${t[0].toUpperCase() + t.slice(1)}</span></button>`;
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-theme-toggle]'); if (!b) return;
  const next = THEMES[(THEMES.indexOf(getTheme()) + 1) % THEMES.length];
  try { localStorage.setItem(THEME_KEY, next); } catch { /* private mode */ }
  applyTheme(next);
  b.outerHTML = themeButton(next);
  document.querySelector('[data-theme-toggle]')?.focus();
});

const PAGES = [
  ['index.html', 'Home'], ['cycles.html', 'Cycles'], ['timeline.html', 'Timeline'],
  ['archetypes.html', 'Archetypes'], ['analysis.html', 'Analysis'], ['targets.html', 'Targets'], ['holes.html', 'Holes'], ['wpd.html', 'WPD'], ['history.html', 'History'], ['team.html', '9408'], ['report.html', 'Report'], ['timing.html', 'Data', 'right'],
];
export const RUNS_KEY = 'bearing.runs';

export function masthead(current) {
  const nav = PAGES.map(([href, name, side]) => {
    const cls = side ? ` class="${side}"` : '';
    if (!href) return `<span class="soon" title="Coming in a later phase">${name}</span>`;
    return href === current ? `<b${cls} aria-current="page">${name}</b>` : `<a${cls} href="${href}" data-keep>${name}</a>`;
  }).join('');
  document.body.insertAdjacentHTML('afterbegin', `
    <header class="mast"><div class="bar"><a class="brand" href="index.html"><svg class="logo" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" stroke-width="1.6"/><g stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M12 2.6v2"/><path d="M12 19.4v2"/><path d="M2.6 12h2"/><path d="M19.4 12h2"/></g><g transform="rotate(35 12 12)"><path d="M12 4.6 14.6 12H9.4z" fill="var(--accent)"/><path d="M12 19.4 9.4 12h5.2z" fill="currentColor" opacity=".35"/></g><circle cx="12" cy="12" r="1.3" fill="var(--bg)" stroke="currentColor" stroke-width="1"/></svg><b>BEARing</b><span>Which way to head on kickoff weekend</span></a><nav class="top" aria-label="Pages">${nav}</nav><button type="button" class="theme" id="bigbtn" aria-pressed="false" title="Bigger text for a projector or screen share">Projector</button>${themeButton()}</div></header>
    <div class="fake" id="datanote">Loading data…</div><div id="busy" class="busy-pill" role="status" aria-live="polite"></div>`);
  document.body.insertAdjacentHTML('afterbegin', '<a class="skip" href="#main">Skip to content</a>');
  const main = document.querySelector('main'); if (main && !main.id) main.id = 'main';
  for (const s of document.querySelectorAll('.story')) s.setAttribute('aria-live', 'polite');
  // projector mode: bigger type, remembered
  const big = (on) => { document.documentElement.classList.toggle('big', on); $('#bigbtn').setAttribute('aria-pressed', String(on)); };
  let wasBig = false; try { wasBig = localStorage.getItem('bearing.big') === '1'; } catch { /* storage blocked */ }
  big(wasBig);
  $('#bigbtn').onclick = () => { const on = !document.documentElement.classList.contains('big'); big(on); try { localStorage.setItem('bearing.big', on ? '1' : '0'); } catch { /* storage blocked */ } };
  { const nav = document.querySelector('nav.top'), cur = nav && nav.querySelector('b'); if (nav && cur && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = cur.offsetLeft - (nav.clientWidth - cur.offsetWidth) / 2; }
  jumpLinks();
}

// "On this page" links from the slide headings (ids added where missing)
function jumpLinks() {
  const hs = [...document.querySelectorAll('main h3.slide')];
  if (hs.length < 3) return;
  const used = new Set();
  const links = hs.map((h) => {
    if (!h.id) { let id = h.textContent.replace(/^Breakdown\s*[–-]\s*/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'section'; while (used.has(id) || document.getElementById(id)) id += '-2'; h.id = id; }
    used.add(h.id);
    return `<a href="#${h.id}">${esc(h.textContent.replace(/^Breakdown\s*[–-]\s*/, ''))}</a>`;
  });
  const nav = document.createElement('nav'); nav.className = 'jump'; nav.setAttribute('aria-label', 'On this page');
  nav.innerHTML = `<span class="sub">On this page:</span> ${links.join('')}`;
  const first = document.querySelector('main .story') || document.querySelector('main h2, main h1');
  (first || document.querySelector('main').firstChild)?.after?.(nav);
}

// slow pages: dim the stale numbers and say so, then run the work after a paint
export function busy(fn, msg = 'Recalculating…') {
  const main = document.querySelector('main'), pill = document.getElementById('busy');
  document.body.classList.add('busy'); main?.setAttribute('aria-busy', 'true'); if (pill) pill.textContent = msg;
  // a timer, not requestAnimationFrame: rAF never fires in a background tab; 30 ms is enough for the dim to paint
  setTimeout(async () => {
    try { await fn(); } finally { document.body.classList.remove('busy'); main?.removeAttribute('aria-busy'); if (pill) pill.textContent = ''; }
  }, 30);
}

// a readable error instead of a blank page
const showError = (msg) => {
  const n = document.getElementById('datanote'); if (!n || n.dataset.err) return;
  n.dataset.err = '1'; n.classList.add('err');
  n.innerHTML = `<b>Something broke on this page:</b> ${esc(msg)}. Reload to try again; if it keeps happening, the numbers below may be stale.`;
};
window.addEventListener('error', (e) => showError(e.message || 'script error'));
window.addEventListener('unhandledrejection', (e) => showError(String(e.reason?.message || e.reason)));

let cache = null;
export async function loadAll() {
  if (cache) return cache;
  const game = await (await fetch('data/game-heist.json')).json();
  let own = null; try { own = localStorage.getItem(RUNS_KEY); } catch { /* storage blocked */ }
  let data = own ? parseRuns(own) : null, refused = null;
  if (data && (refused = runsFit(data, game))) { own = null; data = null; } // saved runs from another game would give wrong answers quietly
  if (!data) data = parseRuns(await (await fetch('data/runs-heist.jsonl')).text());
  const lib = buildLibrary(data, game);
  const sims = [...data.runs.values()].filter((r) => r.source === 'sim3d').length;
  const note = document.getElementById('datanote');
  if (note) note.innerHTML = own
    ? `Your runs: ${data.runs.size} runs, ${data.actions.length} action rows · ${game.name} · <a href="timing.html#import">change</a>`
    : `<b>Fake data</b> ${game.name} · ${sims} sim runs + ${data.runs.size - sims} video checks, ${data.actions.length.toLocaleString()} action rows · <a href="timing.html#import">load your own</a>${refused ? `<br><b>Your saved runs were not used:</b> ${esc(refused)}.` : ''}`;
  cache = { game, data, lib, own: !!own };
  return cache;
}

// ranges over possible worlds (tools/worlds.mjs): how sure is the answer? null if missing or made for other rules or your own runs
export async function loadWorlds({ game, own }) {
  if (own) return null;
  try { const w = await (await fetch('data/worlds-heist.json')).json(); return w.game === game.id && w.version === game.version ? w : null; } catch { return null; }
}
export function worldsHtml(w, game, tier) {
  const t = w?.tiers?.[tier]; if (!t) return '<tr><td class="sub">No range data for these runs. Rerun tools/worlds.mjs after changing the runs.</td></tr>';
  const rows = Object.entries(t.archetypes).filter(([id]) => game.archetypes.some((a) => a.id === id)).sort((a, b) => b[1].best - a[1].best);
  return `<tr><th>Robot</th><th class="n">Low</th><th class="n">Middle</th><th class="n">High</th><th class="n">Best robot in</th></tr>` + rows.map(([id, v], i) =>
    `<tr class="${i ? '' : 'mark'}"><td>${esc(game.archetypes.find((a) => a.id === id).name)}</td><td class="n">${Math.round(v.p10)}</td><td class="n">${Math.round(v.p50)}</td><td class="n">${Math.round(v.p90)}</td><td class="n"><b>${pct(v.best)}</b> of worlds</td></tr>`).join('');
}
export const worldsNote = (w) => (w ? `Nobody has played this game, so every action time could be well off. ${w.worlds} possible worlds: each one shifts every time and success rate by as much as past seasons say we could be wrong. Low and High are the 10th and 90th percentile of the average score.` : '');

export const $ = (sel) => document.querySelector(sel);
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : '–');
export const f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : '–');
export const pct = (p) => (p == null ? '–' : `${Math.round(p * 100)}%`);
export const badgeHtml = (n) => `<span class="badge ${badge(n)}" title="${n} attempts">${badge(n)} · ${n}</span>`;
export const tierName = (game, id) => { const t = game.tiers.find((x) => x.id === id); return `${t.label} <span class="sub">${t.desc}</span>`; };

// nav links carry the robot/tier pick to the next page
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-keep]'); if (!a) return;
  const here = new URLSearchParams(location.search), u = new URL(a.href);
  for (const k of ['arch', 'tier']) if (here.has(k)) u.searchParams.set(k, here.get(k));
  a.href = u.href;
});

export function param(name, fallback) { return new URLSearchParams(location.search).get(name) || fallback; }
export function setParams(obj) {
  const u = new URL(location.href);
  for (const [k, v] of Object.entries(obj)) u.searchParams.set(k, v);
  history.replaceState(null, '', u);
}

// background shade for a value between lo and hi (heatmap cells)
export function heat(v, lo, hi) {
  if (!Number.isFinite(v) || hi <= lo) return '';
  const k = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  // Tuscan Sun mixed into transparent; --heat-k tones it down in dark mode
  return `background: color-mix(in srgb, var(--heat) calc(${(8 + 55 * k).toFixed(0)}% * var(--heat-k, 1)), transparent)`;
}

// quotes from the team's kickoff handbook, one per page load
const QUOTES = [
  ['The strength of the team is each individual member. The strength of each member is the team.', 'Phil Jackson'],
  ['Setting goals is the first step in turning the invisible into the visible.', 'Tony Robbins'],
  ['Excellence is not an act, but a habit.', 'Aristotle'],
  ['If you want to go fast, go alone. If you want to go far, go together.', 'African proverb'],
  ["You don't have to be great to start, but you have to start to be great.", 'Nick Saban'],
  ['Success is not final, failure is not fatal: it is the courage to continue that counts.', 'Winston Churchill'],
  ['It is not the strongest of the species that survive, nor the most intelligent, but the one most responsive to change.', 'Charles Darwin'],
  ['I never lose. I either win or learn.', 'Nelson Mandela'],
  ['The best way to have a good idea is to have a lot of ideas.', 'Linus Pauling'],
  ['A good plan violently executed now is better than a perfect plan next week.', 'George S. Patton'],
  ["I can accept failure, everyone fails at something. But I can't accept not trying.", 'Michael Jordan'],
  ["It's hard to beat a person who never gives up.", 'Babe Ruth'],
  ['We believe in you! Try your best and have fun!', 'Mentors'],
];

export function footer() {
  const [q, who] = QUOTES[Math.floor(Math.random() * QUOTES.length)];
  document.body.insertAdjacentHTML('beforeend', `<footer class="quote"><q>${esc(q)}</q> <span class="who">— ${esc(who)}</span></footer>`);
}
