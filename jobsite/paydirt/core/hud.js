// HUD: the status bar (date, cash, gold), the context line under your vehicle (only the keys that matter
// here and now), the bucket / bed bar (only while it holds something), first-drive keys (until you've driven
// and dug), gauges, messages (one at a time, queued), the room chip, hover tooltips, the full help (H),
// and a performance readout for testing (` key). See ui-notes.md for the reasoning.
import { esc } from "./util.js";

export function installHud(ctx) {
  const $ = (id) => document.getElementById(id);
  const elFill = $("fill"), elFillBar = $("fillbar"), elFillText = $("filltext"), elGauges = $("gauges"), elBanner = $("banner");
  const elPrompt = $("prompt"), elHelp = $("help"), elRoster = $("roster"), elLegend = $("legend"), elPerf = $("perf");
  const elStatus = $("status"), elBasics = $("basics"), elTip = $("tip");
  const K = (k) => ctx.io.K(k);

  // ---------- messages: one at a time; a new one waits its turn (briefly) instead of wiping the last ----------
  const queue = [];
  let bannerTimer = 0, bannerUntil = 0, bannerHtml = "";
  function next() {
    const now = performance.now();
    while (queue.length && now - queue[0].at > 8000) queue.shift();      // too old to matter now
    const m = queue.shift();
    if (!m) { elBanner.style.display = "none"; bannerHtml = ""; return; }
    bannerHtml = m.html; elBanner.innerHTML = m.html; elBanner.style.display = "block";
    bannerUntil = now + m.ms;
    clearTimeout(bannerTimer); bannerTimer = setTimeout(next, m.ms);
  }
  // kind: a newer message of the same kind (e.g. land office news) replaces one still waiting
  function showBanner(html, ms = 3000, kind = "") {
    if (html === bannerHtml || queue.some((q) => q.html === html)) return;
    if (kind) for (let i = queue.length - 1; i >= 0; i--) if (queue[i].kind === kind) queue.splice(i, 1);
    queue.push({ html, ms, kind, at: performance.now() });
    if (queue.length > 3) queue.splice(0, queue.length - 3);
    if (!bannerHtml) return next();
    // something is showing: let it stay at least 1.5 s more, then move on
    const left = Math.min(bannerUntil - performance.now(), 1500);
    clearTimeout(bannerTimer); bannerTimer = setTimeout(next, Math.max(0, left));
  }

  // ---------- hover tooltips: any element with data-tip, plus hud.tip() for the map canvas ----------
  let tipEl = null;
  function placeTip(x, y) {
    const w = elTip.offsetWidth, h = elTip.offsetHeight;
    elTip.style.left = Math.min(innerWidth - w - 8, x + 14) + "px";
    elTip.style.top = (y + h + 22 > innerHeight ? y - h - 10 : y + 18) + "px";
  }
  function tip(html, x, y) {
    if (!html) { elTip.style.display = "none"; return; }
    if (elTip.dataset.h !== html) { elTip.dataset.h = html; elTip.innerHTML = html; }
    elTip.style.display = "block"; placeTip(x, y);
  }
  addEventListener("mouseover", (e) => {
    const t = e.target.closest && e.target.closest("[data-tip]");
    tipEl = t;
    if (t) tip(t.dataset.tip, e.clientX, e.clientY); else if (!e.target.closest || !e.target.closest("canvas")) tip("");
  });
  addEventListener("mousemove", (e) => { if (tipEl) { if (!tipEl.isConnected) { tipEl = null; tip(""); } else placeTip(e.clientX, e.clientY); } });
  addEventListener("mousedown", () => { if (tipEl) { tipEl = null; tip(""); } });

  // ---------- the status bar: date, cash, gold (sell), map, help ----------
  elStatus.innerHTML = `<span class="date" id="stDate"><span></span><i class="yb"><i></i></i></span><span class="sep"></span>`
    + `<span class="cash" id="stCash" data-tip="Crew cash. It pays for plots at the land auction.">$0</span>`
    + `<span class="gold" id="stGold">0.0 g</span><button class="btn" id="stSell">Sell</button><span class="sep"></span>`
    + `<button class="btn" id="stMap">Map</button><button class="btn" id="stHelp" data-tip="Every key, your jobs, how a year runs (H)">?</button><span class="sep"></span>`
    + `<span class="music"><button class="btn" id="stMusic" aria-label="Music on or off">&#9835;</button><input type="range" id="stVol" min="0" max="100" step="1" aria-label="Music volume" data-tip="Music volume"></span>`;
  const stDate = $("stDate"), stCash = $("stCash"), stGold = $("stGold"), stSell = $("stSell"), stMap = $("stMap");
  stSell.onclick = () => ctx.plots.sell();
  stMap.onclick = () => ctx.plots.toggleMap();
  $("stHelp").onclick = () => toggleHelp();
  // music: the note button turns it on and off (T), the slider sets its volume; both are remembered
  const stMusic = $("stMusic"), stVol = $("stVol");
  stMusic.onclick = () => { ctx.actions.music(); stMusic.blur(); };
  stVol.value = Math.round(ctx.music.state().vol * 100);
  stVol.oninput = () => { ctx.music.setVolume(stVol.value / 100); if (!ctx.music.state().on) ctx.music.play(); };
  for (const ev of ["change", "pointerup"]) stVol.addEventListener(ev, () => stVol.blur());        // give the keys back to the game
  const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  const setTip = (el, t) => { if (el.dataset.tip !== t) el.dataset.tip = t; };
  function renderStatus() {
    const P = ctx.plots, F = ctx.factory;
    if (!P || !F) return;
    const S = P.S, gold = F.S.bank;
    setText(stDate.firstChild, S.season ? `Year ${S.year + 1} · ${P.MONTHS[Math.min(11, Math.floor(S.month))]}` : `Year ${S.year + 1} · land auction`);
    stDate.querySelector(".yb i").style.width = `${Math.min(100, (S.season ? S.month / 12 : 0) * 100).toFixed(1)}%`;
    setTip(stDate, S.season ? `A month is 2 minutes. The next land auction is at the start of Year ${S.year + 2}.` : "Time stops for the land auction.");
    setText(stCash, P.money(S.cash));
    setText(stGold, `${gold.toFixed(1)} g`);
    setTip(stGold, `Crew gold: everything your crew has panned or washed. It sells for ${P.money(P.PRICE)} a gram.`);
    stSell.style.display = gold >= 0.05 ? "" : "none";
    setTip(stSell, `Sell ${gold.toFixed(1)} g for ${P.money(gold * P.PRICE)}`);
    setTip(stMap, "The plot map: who holds what (M)");
    const ms = ctx.music.state();
    stMusic.classList.toggle("off", !ms.on);
    setTip(stMusic, ms.on ? (ms.playing ? `Playing <b>${ms.playing}</b> <span class="sub">(${ms.src})</span><br>Music off: click or T` : "Music on (it starts with your first click or key). Off: click or T") : "Music off. On: click or T");
  }

  // ---------- full help (H, or the ? button; Menu on a controller) ----------
  function keysHtml() {
    const { pad, PB } = ctx.io;
    const row = (keys, what) => `<div>${keys} ${what}</div>`;
    if (pad.on) return [
      row(`<kbd>Left stick</kbd>`, "steer"), row(`<kbd>${PB("RT")}</kbd><kbd>${PB("LT")}</kbd>`, "drive / reverse"), row(`<kbd>${PB("A")}</kbd>`, "brake"),
      row(`<kbd>${PB("RB")}</kbd><kbd>${PB("LB")}</kbd>`, "raise / lower arms (lower into the ground to dig)"), row(`<kbd>${PB("X")}</kbd><kbd>${PB("B")}</kbd>`, "curl / tip the bucket"),
      row(`<kbd>R3</kbd>`, "pan a bucketful at the creek"), row(`<kbd>${PB("Y")}</kbd>`, "winch hook / unhook"), row(`<kbd>D-pad &uarr;</kbd><kbd>&darr;</kbd>`, "reel in / out"),
      row(`<kbd>D-pad &rarr;</kbd>`, "switch vehicle"), row(`<kbd>D-pad &larr;</kbd>`, "unhook a friend's winch from you"), row(`<kbd>${PB("View")}</kbd>`, "reset"),
      row(`<kbd>Right stick</kbd>`, "look"), row(`<kbd>${PB("Menu")}</kbd>`, "this help"), row(`<kbd>T</kbd>`, "music on / off (keyboard)"),
      `<div class="sub">Bidding, the map and build mode use the keyboard and mouse.</div>`].join("");
    return [
      row(`<kbd>W</kbd><kbd>S</kbd>`, "drive / reverse"), row(`<kbd>A</kbd><kbd>D</kbd>`, "steer"), row(`<kbd>Space</kbd>`, "brake"),
      row(`<kbd>&uarr;</kbd><kbd>&darr;</kbd>`, "raise / lower arms (lower into the ground to dig)"), row(`<kbd>&larr;</kbd><kbd>&rarr;</kbd>`, "curl / tip the bucket (truck: bed)"),
      row(`<kbd>P</kbd>`, "pan a bucketful at the creek"), row(`<kbd>N</kbd>`, "bid at the land auction"), row(`<kbd>M</kbd>`, "plot map"), row(`<kbd>B</kbd>`, "build mode and the shop"),
      row(`<kbd>E</kbd>`, "winch hook / unhook"), row(`<kbd>Q</kbd><kbd>X</kbd>`, "reel in / out"), row(`<kbd>Z</kbd>`, "unhook a friend's winch from you"),
      row(`<kbd>F</kbd>`, "switch vehicle (when stopped)"), row(`<kbd>R</kbd>`, "reset"), row(`<kbd>C</kbd>`, "recenter camera"), row(`<kbd>O</kbd>`, "packing overlay"),
      row(`<kbd>T</kbd>`, "music on / off (volume: the slider top left)"),
      `<div class="sub">Drag the mouse to look, wheel to zoom.</div>`].join("");
  }
  function renderHelp() {
    const jobs = ctx.guide ? ctx.guide.listHtml() : "";
    elHelp.innerHTML = `<button class="btn close" id="helpX">Close ${ctx.io.pad.on ? "" : "<kbd>H</kbd>"}</button>
      <div class="cols"><div class="keys"><h2>Keys</h2>${keysHtml()}</div>
      <div><h2>Your jobs</h2><div class="jobs">${jobs}</div>
      <h2 style="margin-top:14px">How a year runs</h2>
      <p><b>Bid:</b> each year opens with the land auction. A dozen plots are on the board and the outfits take turns, the poorest first: claim a free plot, or outbid whoever holds one (they pick again). When everyone holds a plot, the round ends. Three rounds a year. You may only dig your own plots.</p>
      <p><b>Wash:</b> for the rest of the year, dig your plots and tip the dirt into a sluice. Sell the gold for cash.</p>
      <p><b>Scout:</b> you get 3 test pans a year. Dig a bucketful on an unleased plot and pan it at the creek to see its grade, before next year's auction.</p>
      <p class="sub">A plot's rating shows once it has been worked for a year.</p></div></div>`;
    $("helpX").onclick = () => toggleHelp(false);
  }
  const helpOpen = () => elHelp.style.display === "block";
  function toggleHelp(on = !helpOpen()) { if (on) renderHelp(); elHelp.style.display = on ? "block" : "none"; }
  function refreshHelp() {
    elPrompt.dataset.h = "\u0000"; elBasics.dataset.h = "\u0000";       // redraw with the right labels
    if (helpOpen()) renderHelp();
    if (ctx.T.overlay.mode) renderLegend();
  }
  function padStyleChanged() { const sa = $("padA"); if (sa) sa.innerHTML = ctx.io.PB("A"); if (ctx.io.pad.on) refreshHelp(); }
  function renderLegend() {
    elLegend.style.display = ctx.T.overlay.mode ? "block" : "none";
    if (ctx.T.overlay.mode === "pack") elLegend.innerHTML = `<b>Packing</b>: <i style="background:#f09a3e"></i>loose <i style="background:#2fb5a8"></i>packed (roll it with the road roller) &nbsp; ${K("O")} off`;
  }
  // the room chip: its code (to tell friends) and a dot per player in their paint colour; names on hover
  function renderRoster() {
    const net = ctx.net, me = ctx.V.me;
    elRoster.style.display = net.online ? "block" : "none";
    if (!net.online) return;
    const chip = (p) => { const ld = p.id === net.id ? me : net.peers.get(p.id) && net.peers.get(p.id).loader; return ld ? ld.paint.color.getHexString() : ctx.V.COLORS[p.slot].toString(16).padStart(6, "0"); };
    const names = net.roster.map((p) => `${esc(p.name)}${p.id === net.id ? " (you)" : ""}${p.id === net.hostId ? " &middot; host" : ""}`).join("<br>");
    elRoster.dataset.tip = `<b>Room ${net.room}</b>: friends join with this code.<br>${names}`;
    elRoster.innerHTML = `Room <b>${net.room}</b>${net.roster.map((p) => `<i style="background:#${chip(p)}"></i>`).join("")}`;
  }

  // ---------- first-drive keys: shown until you've driven a little and filled the bucket once ----------
  let basicsDone = false, drove = 0;
  try { basicsDone = localStorage.getItem("paydirt-basics") === "1"; } catch {}
  function basics(dt) {
    const me = ctx.V.me;
    if (!basicsDone && ctx.running) {
      drove += Math.abs(me.speed) * dt;
      if (drove > 40 && me.load > 1) { basicsDone = true; try { localStorage.setItem("paydirt-basics", "1"); } catch {} }
    }
    const show = !basicsDone && ctx.running && me.kind === "loader";
    const html = show ? `<span>${K("W")}${K("S")} drive</span><span>${K("A")}${K("D")} steer</span><span>${K("&uarr;")}${K("&darr;")} arms</span><span>${K("&larr;")}${K("&rarr;")} bucket</span><span>${K("Space")} brake</span><span class="sub">${ctx.io.pad.on ? "Menu" : "H"}: all keys</span>` : "";
    if (elBasics.dataset.h !== html) { elBasics.dataset.h = html; elBasics.innerHTML = html; elBasics.style.display = html ? "block" : "none"; }
  }

  // ---------- every frame: gauges, fill bar, the context line ----------
  let lastT = performance.now();
  function update(target) {
    const now = performance.now(), dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    const { me, KINDS, L } = ctx.V, w = ctx.winch.state;
    const isTruck = me.kind === "truck", fill = me.load / (isTruck ? KINDS.truck.cap : L.capacity), noun = isTruck ? "Bed" : "Bucket";
    // the fill bar: only while there's something in the bucket (or you're digging)
    const showFill = me.kind !== "roller" && (me.load > 0.05 || (ctx.input.arm < 0 && me.kind === "loader" && me.arm < L.armMin + 0.15));
    elFill.style.display = showFill ? "block" : "none";
    if (showFill) {
      elFillBar.style.width = `${Math.round(fill * 100)}%`;
      const gp = me.load > 0.05 ? Math.round((me.loadG / me.load) * 100) : 0;
      const stuff = me.load > 0.05 ? (gp >= 85 ? "gravel" : gp >= 15 ? `${gp}% gravel` : "dirt") : "";
      elFillBar.style.background = gp >= 50 ? "#b9bcc2" : fill > 0.98 ? "#8be28b" : "#c08a4a";
      elFillText.textContent = (fill > 0.98 ? `${noun} full` : `${noun} ${Math.round(fill * 100)}%`) + (stuff ? ` · ${stuff}` : "");
    }
    const kmh = Math.abs(me.speed) * 3.6;
    let gg;
    if (isTruck) gg = `<b>${kmh.toFixed(0)}</b> km/h &nbsp; bed ${me.bed > 0.45 ? "tipping" : me.bed > 0.05 ? "raised" : "down"}`;
    else if (me.kind !== "loader") gg = `<b>${kmh.toFixed(0)}</b> km/h &nbsp; ${KINDS[me.kind].name}`;
    else gg = `<b>${kmh.toFixed(0)}</b> km/h &nbsp; arms ${Math.round(((me.arm - L.armMin) / (L.armMax - L.armMin)) * 100)}% &nbsp; bucket ${me.tilt > 0.25 ? "curled" : me.tilt < -0.12 ? "tipping" : "level"}`;
    if (elGauges.dataset.h !== gg) { elGauges.dataset.h = gg; elGauges.innerHTML = gg; }
    basics(dt);
    // the context line: one row per thing that matters here
    const rows = [];
    if (w.on) {
      const strain = w.T / ctx.winch.WINCH.tmax;
      rows.push(`Winch on <b>${w.name}</b> &middot; ${w.len.toFixed(0)} m${strain > 0.95 ? ' <span class="hot">full power</span>' : ""} &nbsp; ${K("Q")} in ${K("X")} out ${K("E")} unhook`);
    }
    const onMe = ctx.running ? ctx.winch.hookedOnMe() : [];
    if (onMe.length) rows.push(`<b>${onMe.map((x) => x.name).join(" and ")}</b>'s winch is on you &nbsp; ${K("Z")} unhook`);
    if (ctx.extraPrompt) rows.push(...ctx.extraPrompt);
    // the winch is the least of it: offered only when you're parked close to something and nothing else is going on
    if (!w.on && !rows.length && target && ctx.running && target.dist < 14 && Math.abs(me.speed) < 1.5) rows.push(`${K("E")} winch the ${target.name} <span class="sub">${target.dist.toFixed(0)} m behind</span>`);
    const pr = ctx.build && ctx.build.B.on ? "" : rows.map((r) => `<div>${r}</div>`).join("");
    if (elPrompt.dataset.h !== pr) { elPrompt.dataset.h = pr; elPrompt.innerHTML = pr; elPrompt.style.display = pr ? "block" : "none"; }
  }
  // performance readout: frame time, physics time and what the terrain has built
  const perf = { on: new URLSearchParams(location.search).has("perf"), frames: 0, acc: 0, worst: 0, phys: 0, physN: 0, at: 0 };
  function perfFrame(dt, physMs) {
    perf.frames++; perf.acc += dt; perf.worst = Math.max(perf.worst, dt);
    if (physMs) { perf.phys += physMs; perf.physN++; }
    const now = performance.now();
    if (now - perf.at < 500) return;
    const fps = perf.frames / Math.max(perf.acc, 1e-3), s = ctx.T.stats, info = ctx.renderer.info.render;
    perf.last = { fps, worst: perf.worst * 1000, phys: perf.physN ? perf.phys / perf.physN : 0, near: s.near, far: s.far, colliders: s.colliders, tris: info.triangles, calls: info.calls };
    if (perf.on) elPerf.innerHTML = `${fps.toFixed(0)} fps &middot; worst frame ${(perf.worst * 1000).toFixed(0)} ms &middot; physics ${perf.last.phys.toFixed(1)} ms/step<br>chunks: ${s.near} near, ${s.far} far, ${s.colliders} colliders &middot; ${(info.triangles / 1000).toFixed(0)}k tris, ${info.calls} draws`;
    elPerf.style.display = perf.on ? "block" : "none";
    Object.assign(perf, { frames: 0, acc: 0, worst: 0, phys: 0, physN: 0, at: now });
  }
  function togglePerf() { perf.on = !perf.on; elPerf.style.display = perf.on ? "block" : "none"; }

  return { showBanner, refreshHelp, padStyleChanged, toggleHelp, helpOpen, renderLegend, renderRoster, renderStatus, update, perfFrame, togglePerf, perf, tip };
}
