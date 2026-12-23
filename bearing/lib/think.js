// Guess first, then check. Everything a student answers stays in this browser (localStorage 'bearing.think').
import { esc, PATH, loadWorlds } from './ui.js';
import { rng } from '../shared/rng.js';
import { QUESTIONS, context } from './questions.js';

const KEY = 'bearing.think';
export const memory = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export const remember = (patch) => { const m = { ...memory(), ...patch }; try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* storage blocked: it still works, it just forgets */ } return m; };
export const idsFor = (page) => QUESTIONS.filter((x) => x.page === page).map((x) => x.id);
// a step is ticked in the menu once each of its questions has been right at least once
function record(id, right, sure) {
  const m = memory(), q = m.q ?? {}, o = q[id] ?? { n: 0, right: 0, run: 0 }; q[id] = { n: o.n + 1, right: o.right + right, run: right ? o.run + 1 : 0, sure, last: Date.now() };
  remember({ q }); for (const [p] of PATH) tick(p, idsFor(p));
}
function tick(p, ids) {
  const m = memory(); if (!ids.length || !ids.every((x) => m.q?.[x]?.right)) return; remember({ done: { ...m.done, [p]: true } });
  document.querySelectorAll('nav.top [data-page]').forEach((e) => { if (e.dataset.page === p) e.classList.add('done'); });
}
const shuffle = (list, R) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const STEP = Object.fromEntries(PATH.map(([p, name], i) => [p, { n: i + 1, name }]));

// One question at a time: pick, say how sure, then see why. onEnd(results) runs after the last one.
export function quiz(box, list, ctxOf, { topics = false, onEnd } = {}) {
  let at = -1, cur = null, picked = null; const got = [];
  const seed = () => (Date.now() ^ Math.floor(Math.random() * 1e9)) | 0;
  function next() {
    for (at++; at < list.length; at++) { const R = rng(seed()), item = list[at], made = item.make(ctxOf(), R); if (made && made.options.filter((o) => o.ok).length === 1) { cur = { item, ...made, options: made.fixed ? made.options : shuffle(made.options, R) }; picked = null; return draw(); } got.push(null); }
    onEnd(got.filter(Boolean));
  }
  const dots = () => `<ol class="ck-dots" aria-label="Question ${at + 1} of ${list.length}">${list.map((_, i) => `<li class="${i < at ? (got[i]?.right ? 'ok' : got[i] ? 'no' : '') : i === at ? 'on' : ''}"></li>`).join('')}</ol>`;
  function draw() {
    const s = STEP[cur.item.page];
    box.innerHTML = `${dots()}<div class="ck-q" tabindex="-1">${topics ? `<small class="ck-t">${s.n} ${esc(s.name)}</small>` : ''}<p>${cur.q}</p></div>${cur.pic ? `<div class="ck-pic">${cur.pic}</div>` : ''}<div class="ck-o" role="group" aria-label="Answers">${cur.options.map((o, i) => `<button type="button" data-o="${i}" aria-pressed="false">${o.t}</button>`).join('')}</div><div class="ck-sure" hidden><span>How sure are you?</span><button type="button" data-sure="1">Sure</button><button type="button" data-sure="0">Guessing</button></div><div class="ck-why" aria-live="polite"></div>`;
  }
  function reveal(sure) {
    const o = cur.options[picked], right = !!o.ok; record(cur.item.id, right, sure); got[at] = { id: cur.item.id, page: cur.item.page, right, sure };
    box.querySelectorAll('[data-o]').forEach((b, i) => { b.disabled = true; b.classList.add(cur.options[i].ok ? 'ok' : i === picked ? 'no' : 'rest'); if (cur.options[i].ok || i === picked) b.insertAdjacentHTML('beforeend', `<span class="ck-m" aria-label="${cur.options[i].ok ? 'right' : 'your answer, not right'}">${cur.options[i].ok ? '✓' : '✗'}</span>`); });
    box.querySelector('.ck-dots').outerHTML = dots().replace('class="on"', `class="${right ? 'ok' : 'no'}"`); box.querySelector('.ck-sure').hidden = true;
    const say = right ? (sure ? 'Right.' : 'Right, even though you were guessing. Here is why it works.') : sure ? 'Not this time. You were sure, so this is a good one to remember.' : 'Not quite.';
    box.querySelector('.ck-why').innerHTML = `<p><b>${say}</b> ${right ? '' : `${o.why} `}</p><p>${cur.because}</p><button type="button" class="ck-next">${at + 1 < list.length ? 'Next question' : 'See how you did'}</button>`; box.querySelector('.ck-next').focus({ preventScroll: true });
  }
  box.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.o) { picked = +b.dataset.o; box.querySelectorAll('[data-o]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); box.querySelector('.ck-sure').hidden = false; }
    else if (b.dataset.sure) reveal(b.dataset.sure === '1');
    else if (b.classList.contains('ck-next')) { next(); box.querySelector('.ck-q, .ck-end')?.focus({ preventScroll: true }); }
  };
  next();
}

// "Check yourself" at the end of a step. where() gives the robot and level the page is showing.
export async function checkCard(page, data, where) {
  const at = document.querySelector('#folds') ?? document.querySelector('main').lastElementChild, card = document.createElement('section'); card.className = 'card check'; card.id = 'check';
  const mine = QUESTIONS.filter((x) => x.page === page), worlds = await loadWorlds(data);
  card.innerHTML = `<h3>Check yourself</h3><p class="say">${['', 'One', 'Two', 'Three', 'Four', 'Five'][mine.length] ?? mine.length} questions. Decide first, then see why.</p><div class="ck"></div>`; at.before(card);
  const box = card.querySelector('.ck'), ctx = () => context({ ...data, ...where(), worlds });
  const cover = () => { box.innerHTML = '<button type="button" class="bigbtn main" data-start>Start</button>'; box.onclick = (e) => { if (e.target.closest('[data-start]')) { play(); box.querySelector('.ck-q')?.focus({ preventScroll: true }); } }; };
  const play = () => quiz(box, mine, ctx, { onEnd(r) {
    tick(page, r.map((x) => x.id)); // a question that has no clear answer for this robot isn't asked, and isn't held against anyone
    const k = r.filter((x) => x.right).length; box.onclick = (e) => { if (e.target.closest('[data-again]')) play(); };
    box.innerHTML = `<div class="ck-end" tabindex="-1"><p><b>${k} of ${r.length}.</b> ${k === r.length ? 'You can explain this step to someone else. Try it.' : 'The ones you missed come back in the mixed questions.'}</p><button type="button" class="bigbtn" data-again>Again, new numbers</button> <a class="bigbtn main" href="practice.html" data-keep>Mixed questions</a></div>`;
  } });
  cover();
}

// The mixed round: missed ones first, then new ones, then the ones not seen for longest. Topics alternate.
export function mixed(n = 6) {
  const q = memory().q ?? {}, score = (x) => { const o = q[x.id]; return !o ? 1 + Math.random() * .5 : o.run === 0 ? Math.random() * .5 : 2 + o.run + (o.last - Date.now()) / 864e5 * .5; };
  const pool = QUESTIONS.map((x) => ({ x, s: score(x) })).sort((a, b) => a.s - b.s).map((o) => o.x), out = [];
  while (out.length < n && pool.length) { let i = pool.findIndex((x) => x.page !== out.at(-1)?.page); if (i < 0) i = 0; out.push(pool.splice(i, 1)[0]); }
  return out;
}
export { QUESTIONS, context, STEP };
