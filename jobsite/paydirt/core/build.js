// Build mode (B): the camera rises over the claim, your vehicle parks, and the mouse places equipment from
// the crew's yard. Number keys pick a tool; belts and haul-truck routes take two clicks; R rotates; WASD pans;
// the wheel zooms; Esc or right-click cancels; B goes back to driving. The shop panel on the right spends
// the crew's gold: each purchase opens up the next.
// You can build within 70 m of your vehicle.
import { clamp } from "./util.js";

export function installBuild(ctx) {
  const { THREE, scene, camera, renderer, T } = ctx;
  const F = ctx.factory;
  const B = { on: false, tool: 1, yaw: 0, cx: 0, cz: 0, h: 34, start: null, hover: null, point: null, msg: "", msgAt: 0, why: "" };
  const RANGE = 70;
  const TOOLS = { 1: "sluice", 2: "bigsluice", 3: "trommel", 4: "belt", 5: "haul", 6: "split", 7: "excavator", 8: "upgrade", 0: "remove" };
  const TOOL_KEYS = [1, 2, 3, 4, 5, 6, 7, 8, 0];
  const HINTS = {
    sluice: "Hopper on the bank, tail in the creek. Tip pay dirt into the hopper.",
    bigsluice: "Like the small sluice, but washes 4 m³ a minute and keeps 80%.",
    trommel: "Goes anywhere off the creek. Feed its hopper; its side chute feeds a belt, a splitter or a sluice's hopper.",
    split: "Belts and trucks that end at it feed in; up to 3 belts that start at it share the flow evenly.",
    excavator: "Digs the ringed patch in front of it by itself and drops each scoop behind it: park a haul truck's loading spot there, or a hopper or belt.",
    upgrade: "Click a sluice to raise its level: each level washes faster and keeps more gold.",
    belt: "Two clicks: the tail (where you tip dirt on), then the head (where it drops off). Snaps onto hoppers.",
    haul: "Two clicks: the loading spot (where you'll fill it), then the dump spot (a hopper). It waits until full, then delivers.",
  };
  const el = document.getElementById("build"), elShop = document.getElementById("shop");

  // ---------- ghosts ----------
  const okMat = new THREE.MeshBasicMaterial({ color: 0x4fd16a, transparent: true, opacity: 0.45, depthWrite: false });
  const badMat = new THREE.MeshBasicMaterial({ color: 0xe0453a, transparent: true, opacity: 0.45, depthWrite: false });
  const ghosts = {};
  const ghostOf = (type) => {
    if (ghosts[type]) return ghosts[type];
    const g = new THREE.Group(), add = (sx, sy, sz, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), okMat); m.position.set(x, y, z); g.add(m); return m; };
    const P = F.SLUICES[type];
    if (P) { add(P.hop * 0.6, 0.4, P.len, 0, 0, (P.head + P.tail) / 2 + 0.2); add(P.hop, 1.0, P.hop, 0, 0.6, P.head); }
    else if (type === "trommel") { add(2.3, 2.6, 5.4, 0, 1.4, 0); add(2.5, 1.2, 2.5, 0, 3.4, F.TROMMEL.head); add(1.2, 0.3, 1.0, F.TROMMEL.slurry.x, 1.2, F.TROMMEL.slurry.z); }
    else if (type === "split") add(2.0, 1.8, 2.0, 0, 0.9, 0);
    else if (type === "excavator") {
      add(3.1, 2.4, 4.2, 0, 1.2, 0); add(0.5, 0.5, 6, 0, 2.2, 3.5);
      const ring = new THREE.Mesh(new THREE.RingGeometry(F.EXCAVATOR.radius - 0.2, F.EXCAVATOR.radius, 32).rotateX(-Math.PI / 2), okMat); ring.position.set(0, 0.2, F.EXCAVATOR.reach); g.add(ring);
      add(1.2, 0.2, 1.2, 0, 0.1, -F.EXCAVATOR.drop);
    }
    else add(type === "haul" ? 2.4 : 0.9, type === "haul" ? 0.3 : 0.12, 1, 0, 0, 0);
    g.visible = false; scene.add(g);
    return (ghosts[type] = g);
  };
  const paint = (g, bad) => g.traverse((o) => { if (o.isMesh) o.material = bad ? badMat : okMat; });
  const removeMark = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 4, 16, 1, true), badMat); removeMark.visible = false; scene.add(removeMark);
  const cursor = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.55, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc928, depthTest: false })); cursor.visible = false; cursor.renderOrder = 5; scene.add(cursor);

  function say(msg) { B.msg = msg; B.msgAt = performance.now(); render(); }
  function vehiclePos() { const t = ctx.V.chassis.translation(); return { x: t.x, z: t.z }; }
  function enter() {
    if (Math.abs(ctx.V.me.speed) > 2) return ctx.hud.showBanner("<b>Stop first</b>Park before you switch to build mode.", 2200);
    const p = vehiclePos();
    Object.assign(B, { on: true, cx: p.x, cz: p.z, start: null, hover: null, msg: "" });
    document.body.classList.add("building");
    render(); renderShop();
  }
  function hideGhosts() { for (const g of Object.values(ghosts)) g.visible = false; removeMark.visible = cursor.visible = false; }
  function exit() { B.on = false; B.start = null; hideGhosts(); el.style.display = elShop.style.display = "none"; document.body.classList.remove("building"); }
  function toggle() { if (B.on) exit(); else enter(); }

  // ---------- input while building ----------
  function key(code) {
    if (code === "KeyB" || (code === "Escape" && !B.start)) return exit();
    if (code === "Escape") { B.start = null; return render(); }
    const d = /^Digit(\d)$/.exec(code);
    if (d && TOOLS[+d[1]] !== undefined) { B.tool = +d[1]; B.start = null; return render(); }
    if (code === "KeyR") B.yaw += Math.PI / 12;
  }
  const mouse = new THREE.Vector2(), ray = new THREE.Raycaster();
  renderer.domElement.addEventListener("pointermove", (e) => { mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); });
  renderer.domElement.addEventListener("pointerdown", (e) => {
    if (!B.on) return;
    if (e.button === 2) { B.start = null; render(); return; }
    if (e.button === 0) click();
  });
  renderer.domElement.addEventListener("contextmenu", (e) => { if (B.on) e.preventDefault(); });
  renderer.domElement.addEventListener("wheel", (e) => { if (B.on) B.h = clamp(B.h * (e.deltaY > 0 ? 1.1 : 0.9), 14, 80); }, { passive: true });
  el.addEventListener("click", (e) => { const t = e.target.closest("[data-tool]"); if (t) { B.tool = +t.dataset.tool; B.start = null; render(); } });
  elShop.addEventListener("click", (e) => { const b = e.target.closest("[data-buy]"); if (b && !b.disabled) request("buy", { id: b.dataset.buy }); });

  function pick() {
    ray.setFromCamera(mouse, camera);
    const meshes = [];
    for (const c of T.chunks) if (c.mesh && c.lod === 2) meshes.push(c.mesh);
    const hit = ray.intersectObjects(meshes, false)[0];
    return hit ? { x: Math.round(hit.point.x * 2) / 2, z: Math.round(hit.point.z * 2) / 2 } : null;
  }
  const inRange = (p) => { const v = vehiclePos(); return Math.hypot(p.x - v.x, p.z - v.z) <= RANGE; };
  // a belt's head or a haul truck's dump spot snaps onto a hopper (or a belt's tail)
  function snap(p) {
    for (const it of F.S.items) {
      if (F.isSluice(it) || it.type === "trommel") { const q = F.intake(it); if (Math.hypot(q.x - p.x, q.z - p.z) < 3) return { x: q.x, z: q.z, to: `the ${F.DEFS[it.type].name}'s hopper` }; }
      if (it.type === "split" && Math.hypot(it.x - p.x, it.z - p.z) < 2.5) return { x: it.x, z: it.z, to: "the splitter" };
      if (it.type === "belt" && Math.hypot(it.x - p.x, it.z - p.z) < 2) return { x: it.x, z: it.z, to: "a belt's tail" };
    }
    return p;
  }
  function request(kind, def) {
    if (ctx.net.isHost()) {
      const why = kind === "build" ? F.tryBuild(def) : kind === "remove" ? F.tryRemove(def.id) : kind === "upgrade" ? F.tryUpgrade(def.id) : F.buy(def.id);
      say(why || { build: "Built.", remove: "Taken down; it's back in the yard.", buy: "Bought! It's in the yard (or unlocked).", upgrade: "Upgraded!" }[kind]);
      if (!why && kind === "build" && ctx.onEvent) ctx.onEvent("built-" + def.type);
      renderShop(); render();
    } else { ctx.net.send({ t: "to", to: ctx.net.hostId, m: { t: "fx", a: kind, def } }); say("Sent to the host…"); }
  }
  function click() {
    const p = B.point;
    if (!p) return;
    if (!inRange(p)) return say(`Too far: build within ${RANGE} m of your vehicle.`);
    const tool = TOOLS[B.tool];
    if (tool === "remove") { if (B.hover) request("remove", { id: B.hover.id }); return; }
    if (tool === "upgrade") { if (B.hover) request("upgrade", { id: B.hover.id }); return; }
    if (F.DEFS[tool].line) {
      if (!B.start) { B.start = p; return say(tool === "haul" ? "Now click the dump spot: the hopper it should tip into." : "Now click where the belt should end (its head)."); }
      const h = snap(p);
      request("build", { type: tool, x: B.start.x, z: B.start.z, x1: h.x, z1: h.z });
      B.start = null;
      return;
    }
    request("build", { type: tool, x: p.x, z: p.z, yaw: B.yaw });
  }

  // ---------- every frame while building ----------
  let shopAt = 0;
  function update(dt, keys) {
    if (!B.on) return;
    const sp = 26 * (B.h / 34) * dt, fwd = (keys.has("KeyW") ? 1 : 0) - (keys.has("KeyS") ? 1 : 0), side = (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0);
    B.cz -= fwd * sp; B.cx += side * sp;
    const v = vehiclePos(), d = Math.hypot(B.cx - v.x, B.cz - v.z);
    if (d > RANGE) { B.cx = v.x + (B.cx - v.x) * (RANGE / d); B.cz = v.z + (B.cz - v.z) * (RANGE / d); }
    if (performance.now() - shopAt > 400) { shopAt = performance.now(); renderShop(); }
    const p = (B.point = pick());
    hideGhosts();
    B.hover = null; B.why = "";
    if (!p) return render();
    cursor.visible = true; cursor.position.set(p.x, T.heightAt(p.x, p.z) + 0.15, p.z);
    const tool = TOOLS[B.tool], yard = F.S.yard;
    if (tool === "upgrade") {
      const best = F.nearest(p.x, p.z, 3, ["sluice", "bigsluice"]);
      B.hover = best;
      if (best) { removeMark.visible = true; removeMark.material = okMat; removeMark.position.set(best.x, T.heightAt(best.x, best.z) + 1.5, best.z); }
      const L = best && F.lvlOf(best), cost = best && F.upgradeCost(best);
      B.why = !best ? "Point at a sluice." : L >= 4 ? `This ${F.DEFS[best.type].name} is at the top level (4).`
        : `Level ${L} to ${L + 1}: washes ${F.SLUICE_LEVELS.rate[L].toFixed(1)}&times; as fast as level 1 and keeps ${Math.round(F.SLUICE_LEVELS.recovery[L] * 100)}% more gold. Costs ${cost} g (the crew has ${F.S.bank.toFixed(0)} g).`;
      return render();
    }
    if (tool === "remove") {
      removeMark.material = badMat;
      const best = F.nearest(p.x, p.z, 2.5);
      B.hover = best;
      if (best) { const c = F.DEFS[best.type].line ? { x: (best.x + best.x1) / 2, z: (best.z + best.z1) / 2 } : best; removeMark.visible = true; removeMark.position.set(c.x, T.heightAt(c.x, c.z) + 1.5, c.z); }
      B.why = best ? `Click to take down this ${F.DEFS[best.type].name}.` : "";
      return render();
    }
    const D = F.DEFS[tool], g = ghostOf(tool), have = yard[tool] || 0;
    if (D.line) {
      const a = B.start || p, b = B.start ? snap(p) : { x: p.x, z: p.z + 0.01 }, len = Math.max(0.5, Math.hypot(b.x - a.x, b.z - a.z));
      const ya = T.heightAt(a.x, a.z) + 0.45, yb = B.start && tool === "belt" ? Math.max(T.heightAt(b.x, b.z) + 1.6, ya + 0.2) : T.heightAt(b.x, b.z) + 0.45;
      g.visible = true; g.position.set((a.x + b.x) / 2, (ya + yb) / 2, (a.z + b.z) / 2);
      g.rotation.order = "YXZ"; g.rotation.y = Math.atan2(b.x - a.x, b.z - a.z); g.rotation.x = -Math.atan2(yb - ya, len);
      g.scale.set(1, 1, Math.hypot(len, yb - ya));
      const cost = tool === "haul" ? 1 : Math.ceil(len);
      const why = !have ? (tool === "haul" ? "No haul truck in the yard: buy one in the shop." : "No belt in the yard: buy some in the shop.")
        : !B.start ? "" : len < D.minLen || len > D.maxLen ? `A ${D.name} route runs ${D.minLen} to ${D.maxLen} m.` : cost > have ? `Only ${have} m of belt in the yard.` : "";
      paint(g, !!why);
      B.why = why || (B.start ? (tool === "haul" ? `Route ${Math.round(len)} m${b.to ? `, tipping into ${b.to}` : ": the dump spot isn't on a hopper, it will tip onto the ground"}` : `${cost} m of belt${b.to ? `, to ${b.to}` : ""}`)
        : (tool === "haul" ? "Click the loading spot: where you'll tip your bucket into the truck." : "Click where the belt starts (its tail)."));
    } else {
      const why = (have < 1 ? `No ${D.name} in the yard: buy one in the shop.` : "") || F.placeCheck(tool, p.x, p.z, B.yaw) || (inRange(p) ? "" : "Too far from your vehicle.");
      g.visible = true; g.position.set(p.x, T.heightAt(p.x, p.z) + (F.SLUICES[tool] ? 0.5 : 0), p.z); g.rotation.set(0, B.yaw, 0); g.scale.set(1, 1, 1);
      paint(g, !!why);
      B.why = why || HINTS[tool] || "";
    }
    render();
  }
  function placeCamera() {
    const gy = T.heightAt(B.cx, B.cz);
    camera.position.set(B.cx, gy + B.h, B.cz + B.h * 0.62);
    camera.lookAt(B.cx, gy, B.cz);
  }
  // the tool bar (bottom): each tool with its key and how many are in the yard; what it does on hover;
  // one line about what the selected tool needs right now; the few keys that move the build camera
  const cap = (t) => t[0].toUpperCase() + t.slice(1);
  function render() {
    if (!B.on) return;
    el.style.display = "block";
    const y = F.S.yard;
    const tab = (k) => {
      const t = TOOLS[k], special = t === "remove" || t === "upgrade";
      const have = special ? 1 : t === "belt" ? y.belt || 0 : y[t] || 0;
      const label = t === "remove" ? "Take down" : t === "upgrade" ? "Upgrade" : `${cap(F.DEFS[t].name)}${have ? ` <span class="sub">${t === "belt" ? `${have} m` : `&times;${have}`}</span>` : ""}`;
      const tip = t === "remove" ? "Take something down: it goes back to the yard." : (HINTS[t] || "") + (have || special ? "" : " None in the yard: buy one in the shop.");
      return `<span data-tool="${k}" data-tip="${tip}" class="${B.tool === k ? "on" : !have ? "none" : ""}"><kbd>${k}</kbd> ${label}</span>`;
    };
    const note = performance.now() - B.msgAt < 3500 && B.msg ? B.msg : B.why || "";
    const html = `<div class="tools">${TOOL_KEYS.map(tab).join("")}</div><div class="note">${note}</div>`
      + `<div class="sub">Click to place &nbsp; <kbd>R</kbd> rotate &nbsp; <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move &nbsp; wheel zoom &nbsp; <kbd>Esc</kbd> cancel &nbsp; <kbd>B</kbd> drive again</div>`;
    if (el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; }
  }
  // the shop: what's for sale, what it costs, and what you need to buy first; what each does on hover
  function renderShop() {
    if (!B.on) return;
    const S = F.S;
    const rows = F.SHOP.map((s) => {
      const open = F.shopOpen(s), owned = s.unlock && F.has(s.unlock), afford = S.bank + 1e-6 >= s.price;
      const tag = owned ? "owned" : !open ? `after: ${s.needs.map((k) => F.SHOP.find((x) => x.id === k).name).join(", ")}` : `${s.price} g`;
      const tip = `${s.what}${!owned && open && !afford ? ` <b>Needs ${Math.ceil(s.price - S.bank)} g more.</b>` : ""}`;
      return `<span data-tip="${tip.replace(/"/g, "&quot;")}"><button data-buy="${s.id}" ${owned || !open || !afford ? "disabled" : ""} class="${owned ? "owned" : open && afford ? "can" : ""}">${s.name}<i>${tag}</i></button></span>`;
    }).join("");
    const html = `<h2>Shop</h2><div class="sub">Prices are in grams of crew gold.</div><div class="grid">${rows}</div>`;
    elShop.style.display = "block";
    if (elShop.dataset.h !== html) { elShop.dataset.h = html; elShop.innerHTML = html; }
  }
  return { B, toggle, enter, exit, key, update, placeCamera, say, renderShop };
}
