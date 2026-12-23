// "Make the case" on the Our plan page: claim, evidence, reason, and what would change our mind. Written by the student, kept in this browser, printed with the plan.
import { esc } from './ui.js';
import { memory, remember } from './think.js';

const MAX = 3;
// facts: [{ id, t }] computed by the page for this robot and level
export function caseCard({ el, robot, level, key, facts, hint }) {
  const all = memory().case ?? {}, me = all[key] ?? { ev: [], why: '', change: '' }, save = () => { const c = memory().case ?? {}; c[key] = me; remember({ case: c }); }, chosen = () => facts.filter((f) => me.ev.includes(f.id));
  const text = () => [`Our claim: at the ${level} level, we should build the ${robot}.`, ...(chosen().length ? ['Evidence:', ...chosen().map((f) => `- ${f.t}`)] : []), ...(me.why.trim() ? [`Why that matters for us: ${me.why.trim()}`] : []), ...(me.change.trim() ? [`We would change our mind if: ${me.change.trim()}`] : [])].join('\n');
  el.innerHTML = `<h3>Make the case</h3><p class="say">Someone at the meeting will ask why. Answer before they do.</p>
    <p class="cs-claim"><b>Our claim:</b> at the ${esc(level)} level, we should build the <b>${esc(robot)}</b>.</p>
    <fieldset class="cs-ev"><legend>Which facts would convince a teammate? Pick up to ${MAX}.</legend>${facts.map((f) => `<label><input type="checkbox" value="${f.id}"${me.ev.includes(f.id) ? ' checked' : ''}><span>${esc(f.t)}</span></label>`).join('')}</fieldset>
    <div class="cs-two"><label>Why do those facts matter for our team?<textarea id="csWhy" rows="3" maxlength="240" placeholder="Think about who builds it, who drives it, and how much practice we get.">${esc(me.why)}</textarea></label>
    <label>What would change our mind?<textarea id="csChange" rows="3" maxlength="240" placeholder="${esc(hint)}">${esc(me.change)}</textarea></label></div>
    <div class="cs-out" aria-hidden="true"></div>
    <div class="acts noprint"><button type="button" class="bigbtn" id="csCopy">Copy it for the team chat</button><span class="hint" id="csSaid" role="status">Saved in this browser. It prints with the plan.</span></div>`;
  const say = (s) => { el.querySelector('#csSaid').textContent = s; };
  const paint = () => { // the paper version, and whether there is anything worth printing
    const full = chosen().length || me.why.trim() || me.change.trim(); el.classList.toggle('blank', !full);
    el.querySelector('.cs-out').innerHTML = `${chosen().length ? `<ul>${chosen().map((f) => `<li>${esc(f.t)}</li>`).join('')}</ul>` : ''}${me.why.trim() ? `<p><b>Why it matters for us:</b> ${esc(me.why)}</p>` : ''}${me.change.trim() ? `<p><b>We change our mind if:</b> ${esc(me.change)}</p>` : ''}`;
    el.querySelectorAll('.cs-ev input').forEach((i) => { i.disabled = !i.checked && me.ev.length >= MAX; });
  };
  me.ev = me.ev.filter((id) => facts.some((f) => f.id === id));
  el.onchange = (e) => { if (e.target.type !== 'checkbox') return; me.ev = [...el.querySelectorAll('.cs-ev input:checked')].map((i) => i.value); save(); paint(); };
  el.oninput = (e) => { if (e.target.id === 'csWhy') me.why = e.target.value; else if (e.target.id === 'csChange') me.change = e.target.value; else return; save(); paint(); };
  el.querySelector('#csCopy').onclick = async () => { try { await navigator.clipboard.writeText(text()); say('Copied.'); } catch { say('This browser blocked copying. Print the plan instead.'); } };
  paint();
}
