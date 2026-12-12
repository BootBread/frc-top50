// Old Ginston's guide: a checklist of first jobs (top left), a "do this now" hint with the exact keys
// (top centre), an arrow over your vehicle pointing at where it happens, and a welcome card on a new claim.
// Progress is kept per claim: per room online, and for the solo claim (starting it over resets it).
export function installGuide(ctx, { nearWater }) {
  const { THREE, scene, T, V, claim } = ctx;
  const F = ctx.factory, K = (k) => ctx.io.K(k);
  const $ = (id) => document.getElementById(id);
  const elTasks = $("tasks"), elHint = $("hint"), elIntro = $("intro");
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

  // ---------- the steps, each with how to do it right now ----------
  const STEPS1 = [
    { id: "pan", text: "Test a plot: dig a bucketful and pan it", say: "That's how you look for gold: scoop, pan, read the colour. You get 3 tests before each auction.",
      how: () => !loaded() ? { html: `Dig a bucketful on a plot with an orange flag (it's up for auction): hold ${K("&darr;")} to lower the bucket, then drive into the ground with ${K("W")}. ${K("M")} shows the map.`, target: upNext() }
        : nearWater(me().x, me().z) ? { html: `Press ${K("P")} to pan this bucketful.` } : { html: `Take it to the creek and press ${K("P")} to pan it.`, target: creekPoint() } },
    { id: "lease", text: "Win a plot at the land auction", say: "Signed and stamped. That ground is yours to dig: everything you pan or wash from it is the crew's.",
      how: () => { const P = ctx.plots, L = P.S.lot; return L ? { html: `Plot <b>${P.plots[L.p].name}</b> is up for auction: press ${K("N")} to bid ${P.money(P.nextBid(L))} (the land office panel, right). Rivals bid too; the last bid when the clock runs out wins.`, target: plotTarget(L.p, "the plot on auction") }
        : { html: `Use your tests on the plots with orange flags (each pan is one test). The auction starts when they're used, or press <b>Start the auction now</b> on the right. Click a plot on the map (${K("M")}) to put it up next.`, target: upNext() }; } },
    { id: "sluice", text: "Build a sluice on the creek", say: "Good spot. Hopper on the bank, tail in the water.",
      how: () => ({ html: `Press ${K("B")} for build mode, then <kbd>1</kbd> for a small sluice. Its long tail must reach into the creek: the ghost turns <b style="color:#8be28b">green</b> when it fits (<kbd>R</kbd> rotates). Click to build, ${K("B")} to drive again.`, target: creekPoint() }) },
    { id: "fed", text: "Tip pay dirt into the sluice's hopper", say: "Let it wash. The gold sinks behind the riffles; the gravel goes out the tail.",
      how: () => !loaded() ? { html: "Fill your bucket with pay from a plot your crew holds (green flag).", target: bestStake() }
        : { html: `Drive up to the sluice's square hopper (the bank end), raise the arms with ${K("&uarr;")}, then tip the bucket with ${K("&rarr;")}.`, target: at(nearestOf("sluice"), "your sluice") } },
    { id: "cleaned", text: "Let the sluice wash out your first gold", say: "Your first sluice gold! It goes straight into the crew's gold as it washes.",
      how: () => ({ html: `The sluice washes while its light is <b style="color:#8be28b">green</b>, and the gold it catches goes straight into the crew's gold. Keep its hopper fed.`, target: at(nearestOf("sluice"), "your sluice") }) },
    { id: "bank50", text: "Bank 50 g", say: "Fifty grams. You've got the knack. Time to spend some in the shop.",
      how: () => ({ html: `Keep it going: dig pay and tip it in the sluice. Rich buckets can be panned by hand too (${K("P")} at the creek). <span class="sub">${F.S.bank.toFixed(1)} of 50 g</span>`,
        target: loaded() ? at(nearestOf("sluice"), "your sluice") : bestStake() }) },
  ];
  // the second hour: spend gold in the shop on bigger and smarter equipment
  const shopHow = (what, price) => `Press ${K("B")}: the <b>Shop</b> is on the right. Buy the <b>${what}</b> (${price} g; the crew has ${F.S.bank.toFixed(0)} g).`;
  const earnHow = (price) => `Earn ${Math.max(0, Math.ceil(price - F.S.bank))} g more: dig rich ground and tip it in a sluice.`;
  const STEPS2 = [
    { id: "bought-bigsluice", text: "Buy a big sluice in the shop", say: "Now we're talking. Four cubic metres a minute.",
      how: () => (F.S.bank >= 150 ? { html: shopHow("Big sluice", 150) } : { html: earnHow(150), target: loaded() ? at(nearestOf("sluice"), "your sluice") : bestStake() }) },
    { id: "built-bigsluice", text: "Place the big sluice on the creek", say: "Wide hopper, easy to hit. Keep it fed.",
      how: () => ({ html: `Press ${K("B")}, then <kbd>2</kbd>: hopper on the bank, tail in the creek.`, target: creekPoint() }) },
    { id: "bought-truck", text: "Buy a dump truck", say: "Eighteen cubes a load. Switch to it with F.",
      how: () => (F.S.bank >= 120 ? { html: shopHow("Dump truck", 120) } : { html: earnHow(120), target: bestStake() }) },
    { id: "built-haul", text: "Buy a haul truck and give it a route", say: "It'll wait there until it's full, then take the load to the hopper by itself.",
      how: () => (F.S.yard.haul < 1 ? (F.S.bank >= 300 ? { html: shopHow("Haul truck", 300) } : { html: earnHow(300), target: bestStake() })
        : { html: `Press ${K("B")}, then <kbd>5</kbd>: click the <b>loading spot</b> next to where you dig, then the <b>dump spot</b> on a sluice's hopper.`, target: bestStake() }) },
    { id: "hauled", text: "Fill the haul truck and watch it deliver", say: "That's automation, partner. You dig, it hauls.",
      how: () => ({ html: "Tip bucketfuls of pay into the haul truck's bed. When it's full it backs up to its dump spot and tips, then comes back for more.", target: at(nearestOf("haul"), "the haul truck") }) },
    { id: "bought-trommel", text: "Buy a trommel", say: "The trommel screens pay by the ton. Run its side chute into a splitter and fan it out to your sluices.",
      how: () => (F.S.bank >= 400 ? { html: shopHow("Trommel", 400) } : { html: earnHow(400), target: bestStake() }) },
  ];
  const ALL = [...STEPS1, ...STEPS2];
  const list = () => (done.has("bank50") ? STEPS2 : STEPS1);

  function tick(id) {
    if (done.has(id)) return;
    done.add(id); save();
    const g = ALL.find((x) => x.id === id);
    if (g) setTimeout(() => ctx.hud.showBanner(`<b>Old Ginston</b>${g.say}`, 5000), 1800);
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

  // ---------- every quarter second: the list, the hint, the arrow's target ----------
  function update() {
    const S = F.S, items = S.items;
    if (items.some((i) => i.type === "sluice")) tick("sluice");
    if ((S.cleaned || 0) > 0.01) tick("cleaned");            // gold from a sluice clean-up (panning banks gold too, so the bank alone won't do)
    if (S.bank >= 50) tick("bank50");
    for (const k of ["bigsluice", "truck", "trommel"]) if (S.bought.includes(k)) tick("bought-" + k);
    if (items.some((i) => i.type === "bigsluice")) tick("built-bigsluice");
    if (items.some((i) => i.type === "haul")) tick("built-haul");
    const L = list(), open = L.filter((g) => !done.has(g.id)), next = open[0];
    const rows = L.map((g) => `<div class="${done.has(g.id) ? "done" : g === next ? "next" : ""}">${done.has(g.id) ? "&#10003;" : g === next ? "&#9656;" : "&#9675;"} ${g.text}</div>`).join("");
    const html = `<h2>${claim.name}</h2><div class="gold">Crew gold: <b>${S.bank.toFixed(1)} g</b></div>`
      + `<div class="steps">${rows}</div>${open.length ? "" : `<div class="sub">All done! Keep the plant fed and growing.</div>`}`;
    if (elTasks.dataset.h !== html) { elTasks.dataset.h = html; elTasks.innerHTML = html; }
    // the hint: how to do the next step, right now
    let hint = "";
    target = null;
    if (ctx.running && !ctx.build.B.on && next) {
      const h = next.how();
      target = h.target || null;
      const t = me(), far = target ? Math.hypot(target.x - t.x, target.z - t.z) : 0;
      hint = `${h.html}${target && far > 9 ? ` <span class="sub">The arrow points to ${target.label} (${Math.round(far)} m).</span>` : ""}`;
    }
    if (elHint.dataset.h !== hint) { elHint.dataset.h = hint; elHint.innerHTML = hint ? `<span class="who">Next</span> ${hint}` : ""; elHint.style.display = hint ? "block" : "none"; }
  }

  // ---------- the welcome card ----------
  function welcome(onClose) {
    if (done.size) return onClose && onClose();
    elIntro.innerHTML = `<h2>Old Ginston</h2>
      <p>Welcome to ${claim.name}! There's gold under this valley, but it's buried. Here's how it goes:</p>
      <ol><li><b>Test:</b> the valley is cut into plots. Before each auction you get 3 tests: dig a bucketful on a plot and pan it at the creek to see how rich it is.</li>
      <li><b>Bid:</b> win the rich plots before the two rival outfits do. Each year opens with a land auction where every outfit can win 3 plots; then the months tick by until next year's auction. You only keep gold from plots your crew holds.</li>
      <li><b>Wash it:</b> build a sluice on the creek and tip pay dirt into it. The gold it catches goes straight into the crew's gold.</li>
      <li><b>Build up:</b> spend your gold in the shop (build mode): bigger sluices, trucks, a haul truck that delivers by itself, a trommel, a gold detector.</li></ol>
      <p>The <b>yellow hint</b> at the top always says what to do next, the <b>arrow</b> over your loader points where, and your jobs are listed top left.</p>
      <button id="introGo">Let's dig</button> <span class="sub">(or press Enter)</span>`;
    elIntro.style.display = "block";
    const close = () => { elIntro.style.display = "none"; removeEventListener("keydown", onKey); onClose && onClose(); };
    const onKey = (e) => { if (e.code === "Enter" || e.code === "Escape") close(); };
    $("introGo").onclick = close;
    addEventListener("keydown", onKey);
  }
  const introOpen = () => elIntro.style.display === "block";

  return { load, reset, update, frame, onEvent, tick, welcome, introOpen, done };
}
