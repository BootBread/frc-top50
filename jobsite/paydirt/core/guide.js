// Old Ginston's guide: one goal card (top centre) with the next job and the exact keys for it, an arrow over
// your vehicle pointing at where it happens, and a welcome card on a new claim. The full job list is in the help (H).
// Progress is kept per claim: per room online, and for the solo claim (starting it over resets it).
export function installGuide(ctx, { nearWater }) {
  const { THREE, scene, T, V, claim } = ctx;
  const F = ctx.factory, K = (k) => ctx.io.K(k);
  const $ = (id) => document.getElementById(id);
  const elHint = $("hint"), elIntro = $("intro");
  const done = new Set();
  const key = () => `paydirt-guide:${claim.id}:${ctx.net.online ? ctx.net.room : "solo"}`;
  function load() { done.clear(); try { for (const k of JSON.parse(localStorage.getItem(key()) || "[]")) done.add(k); } catch {} }
  function save() { try { localStorage.setItem(key(), JSON.stringify([...done])); } catch {} }
  function reset() { done.clear(); try { localStorage.removeItem(`paydirt-guide:${claim.id}:solo`); } catch {} }

  // ---------- where things are ----------
  const me = () => V.chassis.translation();
  function creekPoint() {           // the nearest bit of creek bank
    const t = me();
    let best = null, bd = 1e9;
    for (let dz = -40; dz <= 40; dz += 4) { const z = t.z + dz, x = claim.creekX(z), d = Math.hypot(x - t.x, z - t.z); if (d < bd) { bd = d; best = { x: x + Math.sign(t.x - x) * 6, z }; } }
    return best && { ...best, label: "the creek" };
  }
  const nearestOf = (type) => { const t = me(); let b = null, bd = 1e9; for (const it of F.S.items) if (it.type === type) { const d = Math.hypot(it.x - t.x, it.z - t.z); if (d < bd) { bd = d; b = it; } } return b; };
  const at = (it, label) => it && { x: it.x, z: it.z, label };
  function bestStake() { let b = null; for (const s of F.S.samples) if (s.g >= 3 && (!b || s.g > b.g)) b = s; return b && { x: b.x, z: b.z, label: `your best sample (${b.g.toFixed(1)} g/m&sup3;)` }; }
  function nearestTree() {
    const t = me(); let b = null, bd = 1e9;
    ctx.trees.list.forEach((tr, i) => { if (ctx.trees.felled.has(i)) return; const d = Math.hypot(tr.x - t.x, tr.z - t.z); if (d < bd) { bd = d; b = tr; } });
    return b && { x: b.x, z: b.z, label: "the nearest tree" };
  }
  function nearestLog() {
    const t = me(); let b = null, bd = 1e9;
    for (const p of ctx.props) if (p.active && p.type === "log") { const q = p.body.translation(), d = Math.hypot(q.x - t.x, q.z - t.z); if (d < bd) { bd = d; b = q; } }
    return b && { x: b.x, z: b.z, label: "a log" };
  }
  const loaded = () => V.me.load >= 0.05;
  const plotTarget = (id, label) => { const p = ctx.plots && ctx.plots.plots[id]; return p && { x: p.x, z: p.z, label: `${label} (${p.name})` }; };
  const upNext = () => { const P = ctx.plots; if (!P) return null; const ids = [...(P.S.lot ? [P.S.lot.p] : []), ...P.S.queue]; return ids.length ? plotTarget(ids[0], "a plot up for auction") : null; };
  const poorPans = () => F.S.samples.length;

  // ---------- the steps, each with how to do it right now (one short line, with the keys) ----------
  const P = () => ctx.plots;
  const modeHere = () => (ctx.plots ? ctx.plots.digMode(me().x, me().z) : "own");
  const digHere = () => `You're on it: hold ${K("&darr;")} to lower the bucket, then drive in with ${K("W")}.`;
  const STEPS1 = [
    { id: "pan", text: "Test a plot", say: "That's how you look for gold: scoop, pan, read the colour.",
      how: () => !loaded() ? (!P().S.season && P().S.tests > 0 && modeHere() === "sample" ? { html: `Plot you can test. ${digHere()}` }
        : !P().S.season && P().S.tests > 0
        ? { html: `Drive to a plot with an orange flag. Hold ${K("&darr;")} to lower the bucket, then drive in with ${K("W")}.`, target: upNext() }
        : { html: `Dig a bucketful: hold ${K("&darr;")} to lower the bucket, then drive in with ${K("W")}.` })
        : nearWater(me().x, me().z) ? { html: `Press ${K("P")} to pan this bucketful.` } : { html: `Take it to the creek, then press ${K("P")} to pan it.`, target: creekPoint() } },
    { id: "lease", text: "Win a plot at the land auction", say: "Signed and stamped. That ground is yours to dig.",
      how: () => { const S = P().S, L = S.lot;
        if (L) return { html: `Plot <b>${P().plots[L.p].name}</b> is up. Press ${K("N")} to bid ${P().money(P().nextBid(L))}.`, target: plotTarget(L.p, "the plot on auction") };
        if (S.season) return { html: `No new plots until the land auction at the start of Year ${S.year + 2}.` };
        if (S.phase === "auction") return { html: "The next plot comes up in a moment." };
        return { html: `Use your other tests (orange flags), or press <b>Start auction</b> on the right.`, target: upNext() }; } },
    { id: "sluice", text: "Build a sluice on the creek", say: "Good spot. Hopper on the bank, tail in the water.",
      how: () => ({ html: `Press ${K("B")} for build mode, then <kbd>1</kbd>. Its tail must reach the creek: the ghost turns <b style="color:#8be28b">green</b> when it fits.`, target: creekPoint() }) },
    { id: "fed", text: "Tip pay dirt into the sluice", say: "Let it wash. The gold sinks behind the riffles.",
      how: () => !loaded() ? (modeHere() === "own" ? { html: `Your plot. ${digHere()}` } : { html: "Fill your bucket on one of your plots (green ground).", target: bestStake() })
        : { html: `Drive up to the sluice's hopper, raise the arms ${K("&uarr;")}, tip with ${K("&rarr;")}.`, target: at(nearestOf("sluice"), "your sluice") } },
    { id: "cleaned", text: "Wash out your first gold", say: "Your first sluice gold! It goes straight to the crew.",
      how: () => ({ html: `Keep the hopper fed. The gold it catches goes straight to the crew.`, target: at(nearestOf("sluice"), "your sluice") }) },
    { id: "bank50", text: "Bank 50 g", say: "Fifty grams. You've got the knack. Have a look in the shop.",
      how: () => ({ html: `Dig your plots and keep the sluice fed. <span class="sub">${F.S.bank.toFixed(1)} of 50 g</span>`,
        target: loaded() ? at(nearestOf("sluice"), "your sluice") : modeHere() === "own" ? null : bestStake() }) },
  ];
  // the second hour: spend gold in the shop on bigger and smarter equipment
  const shopHow = (what, price) => `Press ${K("B")} and buy the <b>${what}</b> in the shop (${price} g).`;
  const earnHow = (price) => `Wash ${Math.max(0, Math.ceil(price - F.S.bank))} g more to afford it.`;
  const STEPS2 = [
    { id: "bought-bigsluice", text: "Buy a big sluice", say: "Now we're talking. Four cubic metres a minute.",
      how: () => (F.S.bank >= 150 ? { html: shopHow("Big sluice", 150) } : { html: earnHow(150), target: loaded() ? at(nearestOf("sluice"), "your sluice") : bestStake() }) },
    { id: "built-bigsluice", text: "Place the big sluice", say: "Wide hopper, easy to hit. Keep it fed.",
      how: () => ({ html: `Press ${K("B")}, then <kbd>2</kbd>: hopper on the bank, tail in the creek.`, target: creekPoint() }) },
    { id: "bought-truck", text: "Buy a dump truck", say: "Eighteen cubes a load. Switch to it with F.",
      how: () => (F.S.bank >= 120 ? { html: shopHow("Dump truck", 120) } : { html: earnHow(120), target: bestStake() }) },
    { id: "built-haul", text: "Give a haul truck a route", say: "It'll wait until it's full, then deliver by itself.",
      how: () => (F.S.yard.haul < 1 ? (F.S.bank >= 300 ? { html: shopHow("Haul truck", 300) } : { html: earnHow(300), target: bestStake() })
        : { html: `Press ${K("B")}, then <kbd>5</kbd>: click a loading spot by your dig, then a sluice's hopper.`, target: bestStake() }) },
    { id: "hauled", text: "Fill the haul truck", say: "That's automation, partner. You dig, it hauls.",
      how: () => ({ html: "Tip bucketfuls into its bed. When it's full it delivers by itself.", target: at(nearestOf("haul"), "the haul truck") }) },
    { id: "bought-trommel", text: "Buy a trommel", say: "The trommel screens pay by the ton.",
      how: () => (F.S.bank >= 400 ? { html: shopHow("Trommel", 400) } : { html: earnHow(400), target: bestStake() }) },
  ];
  const ALL = [...STEPS1, ...STEPS2];
  const list = () => (done.has("bank50") ? STEPS2 : STEPS1);

  function tick(id, quiet = false) {
    if (done.has(id)) return;
    done.add(id); save();
    const g = ALL.find((x) => x.id === id);
    if (g && !quiet) flash = { g, until: performance.now() + 5000 };
  }
  function onEvent(what, arg) {
    if (what === "pan") tick("pan");
    if (what === "pan" && arg >= 3) tick("rich");
    if (what === "fed-sluice") tick("fed");
    if (what === "cleaned") tick("cleaned");
    if (what === "built-sluice") tick("sluice");
    if (what === "leased") tick("lease");
    if (["bought-bigsluice", "built-bigsluice", "bought-truck", "built-haul", "hauled", "bought-trommel"].includes(what)) tick(what);
  }

  // ---------- the arrow ----------
  const arrow = new THREE.Group();
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.6, 12).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc928 }));
  cone.position.z = 1.2; arrow.add(cone);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.6, 8).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc928 }));
  arrow.add(stem); arrow.visible = false; scene.add(arrow);
  let target = null;
  function frame(now) {
    const t = me();
    const show = !!target && ctx.running && !ctx.build.B.on && Math.hypot(target.x - t.x, target.z - t.z) > 9;
    arrow.visible = show;
    if (!show) return;
    arrow.position.set(t.x, t.y + 4.2 + Math.sin(now / 260) * 0.2, t.z);
    arrow.rotation.y = Math.atan2(target.x - t.x, target.z - t.z);
  }

  // ---------- every quarter second: the goal card and the arrow's target ----------
  let flash = null;
  function listHtml() {
    const L = list(), next = L.find((g) => !done.has(g.id));
    return L.map((g) => `<div class="${done.has(g.id) ? "done" : g === next ? "next" : ""}">${done.has(g.id) ? "&#10003;" : g === next ? "&#9656;" : "&#9675;"} ${g.text}</div>`).join("")
      + (next ? "" : `<div class="done">All done! Keep the plant fed and growing.</div>`);
  }
  function update() {
    const S = F.S, items = S.items;
    if (items.some((i) => i.type === "sluice")) tick("sluice");
    // the test step can't be done once the tests are gone (skipped with Start auction): move on quietly
    const PS = P().S;
    if (PS.season || PS.phase === "auction") tick("pan", true);
    if (PS.owner.includes(1)) tick("lease", true);              // a loaded game or a friend's win
    if ((S.cleaned || 0) > 0.01) tick("cleaned");            // gold from a sluice clean-up (panning banks gold too, so the bank alone won't do)
    if (S.bank >= 50) tick("bank50");
    for (const k of ["bigsluice", "truck", "trommel"]) if (S.bought.includes(k)) tick("bought-" + k);
    if (items.some((i) => i.type === "bigsluice")) tick("built-bigsluice");
    if (items.some((i) => i.type === "haul")) tick("built-haul");
    const L = list(), open = L.filter((g) => !done.has(g.id)), next = open[0];
    // the goal card: just done (Old Ginston's word on it), or the one next job and how to do it now
    let html = "";
    target = null;
    const now = performance.now();
    if (flash && now > flash.until) flash = null;
    if (ctx.running && !ctx.build.B.on && !introOpen()) {
      if (flash) html = `<div class="lbl ok">&#10003; Done</div><div class="what">${flash.g.text}</div><div class="how say">&ldquo;${flash.g.say}&rdquo; &mdash; Old Ginston</div>`;
      else if (next) {
        const h = next.how();
        target = h.target || null;
        const t = me(), far = target ? Math.hypot(target.x - t.x, target.z - t.z) : 0;
        html = `<div class="lbl">Next &middot; ${L.indexOf(next) + 1} of ${L.length}</div><div class="what">${next.text}</div>`
          + `<div class="how">${h.html}${target && far > 9 ? `<span class="dist" data-tip="Follow the yellow arrow over your vehicle to ${target.label}.">&#10148; ${Math.round(far)} m</span>` : ""}</div>`;
      }
    }
    if (elHint.dataset.h !== html) { elHint.dataset.h = html; elHint.innerHTML = html; elHint.style.display = html ? "block" : "none"; }
  }

  // ---------- the welcome card: three words of how it goes ----------
  function welcome(onClose) {
    if (done.size) return onClose && onClose();
    elIntro.innerHTML = `<h1>${claim.name}</h1>
      <div class="sub">There's gold under this valley. Each year goes like this:</div>
      <div class="three"><div><b>1. Test</b>Dig a bucketful on a plot and pan it at the creek.</div>
      <div><b>2. Bid</b>Win up to 3 plots at the land auction.</div>
      <div><b>3. Wash</b>Dig your plots, wash the dirt in a sluice, sell the gold.</div></div>
      <div class="sub">The card at the top always says what to do next. ${ctx.io.pad.on ? "Menu" : "<kbd>H</kbd>"} shows every key.</div>
      <button class="btn go" id="introGo">Let's dig</button>`;
    elIntro.style.display = "block";
    const close = () => { elIntro.style.display = "none"; removeEventListener("keydown", onKey); onClose && onClose(); };
    const onKey = (e) => { if (e.code === "Enter" || e.code === "Escape") close(); };
    $("introGo").onclick = close;
    addEventListener("keydown", onKey);
  }
  const introOpen = () => elIntro.style.display === "block";

  return { load, reset, update, frame, onEvent, tick, welcome, introOpen, listHtml, done };
}
