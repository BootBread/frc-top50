// Our plan page parts: which robot to recommend and why in words, the alliance's ranking point chances, and little pictures of ten matches.
import { playAlliance } from '../shared/alliance.js';
import { rng } from '../shared/rng.js';
import { partPic } from './page-goals.js';

// "3 more moving parts", "1 fewer moving part"
const parts = (k, word) => `${k} ${word} moving part${k === 1 ? '' : 's'}`, pt = (n) => `${n} point${n === 1 ? '' : 's'}`;
// one sentence, true for any pick: rec = the simplest robot within 10% of the best median, best = the highest median.
// name(r) returns the robot's name as html
export function planSentence({ ours, rec, best, tie }, name) {
  if (ours === rec) {
    if (rec === best) return `Build the ${name(rec)}. ${tie ? 'No robot scores more' : 'It scores the most'}: ${pt(rec.med)} in a middle match.`;
    const d = best.med - rec.med, k = best.a.dof - rec.a.dof;
    return `Build the ${name(rec)}: ${pt(rec.med)} in a middle match. The ${name(best, true)} gets ${d ? `${d} more` : 'the same'} but has ${parts(k, 'more')} to build.`;
  }
  const d = rec.med - ours.med, k = ours.a.dof - rec.a.dof, simple = k > 0 ? parts(k, 'fewer') : k < 0 ? parts(-k, 'more') : 'as many moving parts';
  return `The ${name(ours, true)} makes ${pt(ours.med)} in a middle match. The ${name(rec)} ${d > 0 ? `makes ${d} more with ${simple}` : d === 0 ? `makes the same with ${simple}` : `is ${-d} behind but has ${simple}`}, so build that one.`;
}

// how often these three robots make enough links for the ranking point, and what an average match puts on the grid
export function linkOdds(game, lib, robots, { n = 200, seed = 77 } = {}) {
  const R = rng(seed), list = Array.from({ length: n }, () => playAlliance(game, lib, robots, R, false)), avg = (k) => list.reduce((s, m) => s + m[k], 0) / n, need = (k) => list.filter((m) => m.links >= k).length / n;
  return { n, p: need(game.ranking.links), coop: need(game.ranking.linksCoop), links: avg('links'), cones: avg('cones'), filled: { high: avg('high'), mid: avg('mid'), low: avg('low') } };
}

// "3 out of 10 matches", as ten little pictures. The ones that don't get it are faded, and the platform is tipped.
const cone = (x) => `<path d="M${x - 7} 40h14M${x} 20l5.6 20h-11.2z" fill="var(--cone)" stroke="var(--cone-edge)" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>`;
const PIC = { balance: partPic('balance', 44), link: `<svg class="part" viewBox="0 0 64 48" width="44" height="33" aria-hidden="true">${cone(13)}${cone(32)}${cone(51)}<path d="M4 45h56" stroke="var(--copper-rule)" stroke-width="2.6" stroke-linecap="round"/></svg>` };
export const ten = (p, kind) => { const k = Math.round(p * 10); return `<div class="ten ${kind}" role="img" aria-label="${k} out of 10 matches">${Array.from({ length: 10 }, (_, i) => `<span class="${i < k ? 'on' : 'off'}">${PIC[kind]}</span>`).join('')}</div>`; };
export const outOfTen = (p) => { const k = Math.round(p * 10); return p === 0 ? 'Not in any match' : k === 0 ? 'Fewer than 1 in 10 matches' : k === 10 ? 'Nearly every match' : `About ${k} out of 10 matches`; };

// the mechanisms by the names builders use
export const MECH = { Swerve: 'swerve drive', 'Tank drive': 'tank drive', Elevator: 'elevator', Arm: 'arm', Wrist: 'wrist', Claw: 'claw', 'Floor intake': 'floor intake' };
export const FAILS = ['rarely fails', 'fails sometimes', 'fails often'];
