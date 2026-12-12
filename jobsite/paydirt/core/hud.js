// HUD: gauges, the bucket / bed fill bar, the prompt over the action, banners, the room roster,
// the key help, and a performance readout for testing (` key).
import { esc } from "./util.js";

export function installHud(ctx) {
  const $ = (id) => document.getElementById(id);
  const elFill = $("fill"), elFillBar = $("fillbar"), elFillText = $("filltext"), elGauges = $("gauges"), elBanner = $("banner");
  const elPrompt = $("prompt"), elHelp = $("help"), elRoster = $("roster"), elLegend = $("legend"), elPerf = $("perf");
  const HELP_KEYS = elHelp.innerHTML;
  let bannerTimer = 0;
  function showBanner(html, ms) { elBanner.innerHTML = html; elBanner.style.display = "block"; clearTimeout(bannerTimer); bannerTimer = setTimeout(() => { elBanner.style.display = "none"; }, ms); }
  function refreshHelp() {
    const { pad, PB } = ctx.io;
    elHelp.innerHTML = !pad.on ? HELP_KEYS : `<b>Controller</b><br>
      <kbd>Left stick</kbd> steer &nbsp; <kbd>${PB("RT")}</kbd> drive &nbsp; <kbd>${PB("LT")}</kbd> reverse &nbsp; <kbd>${PB("A")}</kbd> brake<br>
      <kbd>${PB("RB")}</kbd><kbd>${PB("LB")}</kbd> raise / lower arms &nbsp; <kbd>${PB("X")}</kbd><kbd>${PB("B")}</kbd> curl / dump<br>
      <kbd>${PB("Y")}</kbd> winch hook / unhook &nbsp; <kbd>D-pad &uarr;</kbd><kbd>&darr;</kbd> reel in / out<br>
      <kbd>D-pad &rarr;</kbd> switch vehicle &nbsp; <kbd>D-pad &larr;</kbd> unhook a friend's winch from you<br>
      <kbd>${PB("View")}</kbd> reset &nbsp; <kbd>${PB("Menu")}</kbd> hide help &nbsp; <kbd>L3</kbd> packing overlay<br>
      <kbd>Right stick</kbd> look &nbsp; <kbd>R3</kbd> recenter`;
    elPrompt.dataset.h = "\u0000";                  // redraw the prompt with the right labels
    if (ctx.T.overlay.mode) renderLegend();
  }
  function padStyleChanged() { const sa = $("padA"); if (sa) sa.innerHTML = ctx.io.PB("A"); if (ctx.io.pad.on) refreshHelp(); }
  function toggleHelp() { elHelp.style.display = elHelp.style.display === "none" ? "block" : "none"; }
  function renderLegend() {
    const K = ctx.io.K;
    elLegend.style.display = ctx.T.overlay.mode ? "block" : "none";
    if (ctx.T.overlay.mode === "pack") elLegend.innerHTML = `<b>Packing</b>: <i style="background:#f09a3e"></i>loose <i style="background:#2fb5a8"></i>packed (roll it with the road roller) &nbsp; ${K("O")} off`;
  }
  // the colour chip next to each name matches that player's paint job
  function renderRoster() {
    const net = ctx.net, me = ctx.V.me;
    elRoster.style.display = net.online ? "block" : "none";
    const chip = (p) => { const ld = p.id === net.id ? me : net.peers.get(p.id) && net.peers.get(p.id).loader; return ld ? ld.paint.color.getHexString() : ctx.V.COLORS[p.slot].toString(16).padStart(6, "0"); };
    elRoster.innerHTML = `<h2>Room ${net.room}</h2>` + net.roster.map((p) => `<div><i style="background:#${chip(p)}"></i>${esc(p.name)}${p.id === net.id ? " (you)" : ""}${p.id === net.hostId ? " &#9733;" : ""}</div>`).join("");
  }
  // every frame: gauges and fill bar; every quarter second: the prompt
  function update(target) {
    const { me, KINDS, L } = ctx.V, K = ctx.io.K, w = ctx.winch.state;
    const isTruck = me.kind === "truck", fill = me.load / (isTruck ? KINDS.truck.cap : L.capacity), noun = isTruck ? "Bed" : "Bucket";
    elFillBar.style.width = `${Math.round(fill * 100)}%`;
    const gp = me.load > 0.05 ? Math.round((me.loadG / me.load) * 100) : 0;
    const stuff = me.load > 0.05 ? (gp >= 85 ? "gravel" : gp >= 15 ? `${gp}% gravel` : "dirt") : "";
    elFillBar.style.background = gp >= 50 ? "#b9bcc2" : fill > 0.98 ? "#8be28b" : "#c08a4a";
    elFillText.textContent = (fill > 0.98 ? `${noun} full` : `${noun} ${Math.round(fill * 100)}%`) + (stuff ? ` · ${stuff}` : "");
    const kmh = Math.abs(me.speed) * 3.6;
    elFill.style.display = me.kind !== "roller" ? "block" : "none";
    if (isTruck) elGauges.innerHTML = `<b>${kmh.toFixed(0)}</b> km/h &nbsp; dump truck &nbsp; bed ${me.bed > 0.45 ? "tipping" : me.bed > 0.05 ? "raised" : "down"}`;
    else if (me.kind !== "loader") elGauges.innerHTML = `<b>${kmh.toFixed(0)}</b> km/h &nbsp; ${KINDS[me.kind].name}`;
    else elGauges.innerHTML = `<b>${kmh.toFixed(0)}</b> km/h &nbsp; arms ${Math.round(((me.arm - L.armMin) / (L.armMax - L.armMin)) * 100)}% &nbsp; bucket ${me.tilt > 0.25 ? "curled" : me.tilt < -0.12 ? "dumping" : "level"}`;
    let pr = "";
    if (w.on) {
      const strain = w.T / ctx.winch.WINCH.tmax;
      pr = `Winch on <b>${w.name}</b> &middot; rope ${w.len.toFixed(0)} m ${strain > 0.95 ? '<span class="hot">&middot; full power</span>' : strain > 0.05 ? "&middot; pulling" : ""}<br>${K("Q")} reel in &nbsp; ${K("X")} let out &nbsp; ${K("E")} unhook`;
    } else if (target && ctx.running) pr = `${K("E")} hook winch to <b>${target.name}</b> (${target.dist.toFixed(0)} m)`;
    const onMe = ctx.running ? ctx.winch.hookedOnMe() : [];
    if (onMe.length) pr += `${pr ? "<br>" : ""}<b>${onMe.map((x) => x.name).join(" and ")}</b>'s winch is on you &middot; ${K("Z")} unhook it`;
    if (ctx.extraPrompt) pr += `${pr ? "<br>" : ""}${ctx.extraPrompt}`;
    if (ctx.build && ctx.build.B.on) pr = "";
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

  return { showBanner, refreshHelp, padStyleChanged, toggleHelp, renderLegend, renderRoster, update, perfFrame, togglePerf, perf };
}
