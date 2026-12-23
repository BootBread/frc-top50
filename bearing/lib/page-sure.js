// How sure are we? Two pictures: how often the pick survives when our times are wrong (data/worlds-2023.json, tools/worlds.mjs),
// and BEARing's average scores beside real 2023 teams (data/reality-2023.json, tools/reality.mjs).
import { esc, loadWorlds, receipt } from './ui.js';
import { robotVar, tierWord, tierVar, tip } from './viz.js';
import { archById, holdOf } from '../shared/model.js';

export async function loadSure(data) {
  let real = null; if (!data.own) try { const r = await (await fetch('data/reality-2023.json')).json(); if (r.version === data.game.version) real = r; } catch { /* the page works without it */ }
  return { worlds: await loadWorlds(data), real };
}
// 100 squares, one per version of the game, colored by the robot that won it
export function sureHtml(worlds, game, tier) {
  const w = worlds?.tiers?.[tier]; if (!w) return '';
  const list = Object.entries(w.robots).map(([id, r]) => ({ id, a: archById(game, id), n: r.best * 100, ...r })).sort((x, y) => y.n - x.n), whole = list.map((x) => ({ ...x, k: Math.floor(x.n) })); let gap = 100 - whole.reduce((s, x) => s + x.k, 0);
  for (const x of [...whole].sort((p, q) => q.n % 1 - p.n % 1)) if (gap-- > 0) x.k++;
  const top = whole[0], f = w.flip, name = (id) => esc(archById(game, id).name), sq = whole.flatMap((x) => Array.from({ length: x.k }, () => x));
  const verdict = top.k >= 85 ? 'Very sure' : top.k >= 65 ? 'Fairly sure' : top.k >= 45 ? 'A lean, not a lock' : 'Close to a coin flip';
  const two = holdOf(top.a, game) > 1 ? ' The real 2023 rules allowed one piece at a time, so no real robot has tested this one.' : '';
  return `<h3>How sure are we? ${verdict}</h3><p class="say">We replayed the game 200 ways with our times wrong on purpose. Out of every 100:</p>
    <div class="sq" role="img" aria-label="${whole.filter((x) => x.k).map((x) => `${esc(x.a.name)} was best in ${x.k}`).join(', ')} out of 100">${sq.map((x) => `<i style="background:${robotVar(game, x.id)}"></i>`).join('')}</div>
    <ul class="key">${whole.filter((x) => x.k).map((x) => `<li><i style="background:${robotVar(game, x.id)}"></i>${esc(x.a.name)} <b>${x.k}</b></li>`).join('')}</ul>
    <p class="so">${f.slower && f.slower < 2 ? `<b>What would change it:</b> if the ${name(f.robot)} takes ${Math.round((f.slower - 1) * 100)}% longer to grab and place than we think, the ${name(f.next)} catches up.` : `<b>What would change it:</b> not much. The ${name(f.robot)} could be twice as slow at grabbing and placing and still lead the ${name(f.next)}.`}${two}</p>`;
}
// one line per level: a dot for BEARing, a diamond for real teams
export function realHtml(real, game, tier) {
  if (!real) return '';
  const rows = game.tiers.filter((t) => real.tiers[t.id]).map((t) => ({ t, h: real.tiers[t.id].here, r: real.tiers[t.id].real })), max = 80, X = (v) => (v / max * 100).toFixed(1), me = rows.find((x) => x.t.id === tier) ?? rows[0], worst = Math.max(...rows.map((x) => Math.abs(x.h.points / x.r.points - 1)));
  return `<h3>Do the scores match real teams?</h3><p class="say">Average points in a match. We tuned BEARing until these lined up.</p>
    <ul class="key"><li><i style="background:var(--accent);border-radius:50%"></i>BEARing</li><li><i class="dia"></i>Real 2023 teams (match13)</li></ul>
    <div class="fits">${rows.map(({ t, h, r }) => `<div class="ft${t.id === tier ? ' on' : ''}"${tip(`${tierWord(t)}: BEARing ${h.points}, real teams ${r.points}`)}><span>${esc(tierWord(t))}</span><span class="ft-l"><u style="left:${X(Math.min(h.points, r.points))}%;width:${X(Math.abs(h.points - r.points))}%"></u><i style="left:${X(h.points)}%"></i><b style="left:${X(r.points)}%"></b></span><span class="ft-v">${Math.round(h.points)} <small>vs ${Math.round(r.points)}</small></span></div>`).join('')}</div>
    <p class="so">${esc(tierWord(me.t))} robots here average ${Math.round(me.h.points)}. Real ones averaged ${Math.round(me.r.points)}. Every level is within ${Math.ceil(worst * 100)}%. That covers the one-cone robots only: the real rules allowed one piece at a time.</p>`;
}
// a check nothing was tuned to: average speed over a whole match against robots tracked with position tags. own: a 2023 team that
// logged its own distance { fps, ft, team, url }
const listed = (l) => l.join(', ').replace(/, ([^,]*)$/, ' and $1');
export function paceHtml(real, game, tier, own) {
  const p = real?.pace; if (!p) return '';
  const rows = game.tiers.filter((t) => p.here[t.id] != null).map((t) => ({ t, v: p.here[t.id], word: tierWord(t) })), k = p.tracked, max = Math.max(k.high, own?.fps ?? 0, ...rows.map((r) => r.v)) * 1.06, X = (v) => `${(v / max * 100).toFixed(1)}%`, over = rows.filter((r) => r.v > k.high), under = rows.filter((r) => r.v < k.low);
  return `<h4>One check we did not tune: average speed</h4><p class="say">Feet driven in a match ÷ ${game.match.length} seconds, stops included. The gold band comes from tracking robots ${k.n} times at a ${k.year} event of strong teams.</p>
    <ul class="key"><li><i style="background:var(--accent);border-radius:50%"></i>BEARing</li><li><i style="background:var(--cone);opacity:.5"></i>tracked, slowest to fastest team</li><li><i style="background:var(--ink);width:3px"></i>typical there</li></ul>
    <div class="fits pace">${rows.map(({ t, v, word }) => `<div class="ft${t.id === tier ? ' on' : ''}"${tip(`${word}: ${v} ft/s in BEARing. Tracked in ${k.year}: ${k.low} to ${k.high}, typical ${k.typ}`)}><span>${esc(word)}</span><span class="ft-l"><s style="left:${X(k.low)};width:${X(k.high - k.low)}"></s><em style="left:${X(k.typ)}"></em><i style="left:${X(v)}"></i></span><span class="ft-v">${v.toFixed(1)} <small>ft/s</small></span></div>`).join('')}</div>
    <p class="so">${over.length ? `<b>${listed(over.map((r) => esc(r.word)))} ${over.length > 1 ? 'robots drive' : 'drives'} more here than any team tracked there.</b> Maybe our best robots wait too little or drive too fast. Then their scores are right for the wrong reason. Or it is just another game, with other robots.` : 'No level drives more than the fastest team tracked there.'}${own ? ` One strong 2023 team, ${own.team}, <a href="${esc(own.url)}" target="_blank" rel="noopener">logged ${own.ft} ft a match</a>: ${own.fps.toFixed(1)} ft/s.` : ''}</p>
    ${under.length ? `<p class="hint">${listed(under.map((r) => esc(r.word)))} ${under.length > 1 ? 'are' : 'is'} below the band. Weaker teams were not at that event, so this check says little about them. We also count only drives from spot to spot. The tags counted every move, defense too.</p>` : ''}`;
}
// the level that misses most on one number, in words. Real pieces can be a range: inside it is no miss
function widest(real, game, key, name) {
  const l = game.tiers.filter((t) => real.tiers[t.id]).map((t) => { const h = real.tiers[t.id].here[key], r = [real.tiers[t.id].real[key]].flat(); return { t, d: h < r[0] ? h - r[0] : h > r.at(-1) ? h - r.at(-1) : 0 }; }), m = l.reduce((a, b) => (Math.abs(b.d) > Math.abs(a.d) + 1e-9 ? b : a));
  return Math.abs(m.d) < 0.05 ? `${name}: none` : `${name}: ${esc(tierWord(m.t))}, ${Math.abs(m.d).toFixed(1)} too ${m.d < 0 ? 'few' : 'many'}`;
}
// the same check in full, for The data page
export function realTable(real, game) {
  if (!real) return '';
  const cell = (h, r) => `<td class="n">${h}</td><td class="n">${Array.isArray(r) ? (r[0] === r[1] ? r[0] : `${r[0]}–${r[1]}`) : r}</td>`;
  return `<div class="scroll"><table class="sheet"><tr><th rowspan="2">Level</th>${['Points', 'Pieces scored', 'Auto points', 'Endgame points'].map((x) => `<th colspan="2">${x}</th>`).join('')}<th rowspan="2" class="n">Real teams</th></tr><tr>${'<th class="n">BEARing</th><th class="n">Real</th>'.repeat(4)}</tr>${game.tiers.filter((t) => real.tiers[t.id]).map((t) => { const { here: h, real: r } = real.tiers[t.id]; return `<tr><td><b>${esc(tierWord(t))}</b> <span class="sub">${esc(t.label)}</span></td>${cell(h.points, r.points)}${cell(h.pieces, r.pieces)}${cell(h.auto, r.auto)}${cell(h.end, r.end)}<td class="n">${r.teams}</td></tr>`; }).join('')}</table></div>
    <ul><li>Averages of the ${real.robots.length} one-cone robots, 200 matches each, beside match13's averages for real 2023 teams at the same level. Two-cone robots can't be checked: the real rules allowed one piece at a time. The manual we play by allows two ${receipt('two-cones', 'p. 61')}.</li><li>Real pieces include cubes. match13 counts pieces two ways, so some rows show a range.</li>
    <li><b>Where it is still off.</b> The widest miss on each number: ${[['points', 'total points'], ['pieces', 'pieces'], ['auto', 'auto points'], ['end', 'endgame points']].map(([k, n]) => widest(real, game, k, n)).join('; ')}.</li><li><b>Whole alliances score too low.</b> They land at ${real.alliance.here[2]} in the middle, against ${real.alliance.real[2]} in match13's 2023 forecasts, so treat alliance scores as low by about ${Math.round((1 - real.alliance.here[2] / real.alliance.real[2]) * 100)}%.</li>
    <li><b>What this does not prove:</b> we tuned waiting, misses, failed autos and breakdowns to fit these totals. Matching them means the model is not wildly off. It does not mean each second inside a trip is right.</li></ul>`;
}
