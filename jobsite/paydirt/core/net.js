// Multiplayer. Each player simulates their own vehicle and the props near it, and sends both 20 times a
// second; the room server only relays. The longest-connected player (the host) looks after props nobody
// is near, brings newcomers up to date, and saves changed chunks of the claim to the room.
import { clamp, lerp, r3 } from "./util.js";

export function installNet(ctx) {
  const { THREE, DT, T, V, props } = ctx;
  const net = { ws: null, id: 0, online: false, room: "", roster: [], peers: new Map(), hostId: 0, lastSave: 0, loading: false };
  const SERVER = ctx.LOCAL ? "ws://localhost:8788" : "wss://jobsite-rooms.frctop50.workers.dev";
  const isHost = () => !net.online || net.hostId === net.id;
  function send(m) { if (net.ws && net.ws.readyState === 1) net.ws.send(JSON.stringify(m)); }
  net.send = send;
  net.isHost = isHost;

  // ---------- bringing a newcomer up to date: every changed chunk, then the props ----------
  async function sendWorld(to) {
    const batch = [];
    let size = 0;
    const flushBatch = (last) => { send({ t: "to", to, m: { t: "world", chunks: batch.splice(0), last } }); size = 0; };
    for (const c of T.chunks) {
      const d = await ctx.save.encodeChunk(c.k);
      if (!d) continue;
      batch.push([c.k, d]); size += d.length;
      if (size > 400000) flushBatch(false);
    }
    flushBatch(true);
    send({ t: "to", to, m: { t: "props", s: ctx.save.propsState() } });
  }
  async function applyChunks(list) {
    if (!Array.isArray(list)) return;
    for (const item of list) if (Array.isArray(item)) await ctx.save.decodeChunk(item[0], item[1]);
    T.flush(props);
  }

  function setRoster(list) {
    const known = new Set(net.roster.map((p) => p.id));
    net.roster = list;
    net.hostId = list.length ? Math.min(...list.map((p) => p.id)) : 0;
    for (const p of list) {
      if (p.id === net.id || net.peers.has(p.id)) continue;
      net.peers.set(p.id, { id: p.id, name: p.name, loader: V.makeLoader(p.slot, false), snaps: [], pos: new THREE.Vector3(1e6, 0, 1e6), seen: false, h: null });
      if (net.hostId === net.id && !known.has(p.id)) sendWorld(p.id);
    }
    for (const [id, peer] of net.peers) if (!list.some((p) => p.id === id)) { V.disposeLoader(peer.loader); net.peers.delete(id); }
    ctx.hud.renderRoster();
  }

  function connect(room, name) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`${SERVER}/paydirt/${room}/ws`);
      let done = false;
      const fail = (why) => { if (!done) { done = true; reject(new Error(why)); } };
      ws.onopen = () => ws.send(JSON.stringify({ t: "hello", name, claim: ctx.claim.id }));
      ws.onerror = () => fail("Could not reach the room server.");
      ws.onclose = () => {
        fail("The room server closed the connection.");
        if (net.online) { net.online = false; setRoster([]); ctx.hud.showBanner("<b>Disconnected</b>You can keep playing on your own.", 6000); }
      };
      ws.onmessage = async (e) => {
        let d; try { d = JSON.parse(e.data); } catch { return; }
        if (d.t === "full") return fail("That room is full (4 players).");
        if (d.t === "welcome") {
          Object.assign(net, { ws, id: d.id, online: true, room });
          V.me.slot = d.slot; V.applyLook(V.me, V.myLook);
          const s = ctx.spawnAt(d.slot); V.placeLoader(s.x, s.z, s.yaw);
          if (d.first) { net.loading = true; send({ t: "load" }); }        // first in: fetch the room's save of the claim
          setRoster(d.roster);
          done = true; resolve();
        } else if (d.t === "roster") setRoster(d.roster);
        else if (d.t === "chunks") { await applyChunks(d.list); if (d.last) net.loading = false; }
        else if (d.t === "savedProps") { try { ctx.save.applyProps(JSON.parse(d.d)); } catch {} }
        else if (d.m) onPeerMessage(d.f, d.m);
      };
    });
  }

  async function onPeerMessage(from, m) {
    if (!m || typeof m !== "object") return;
    if (m.t === "world") { if (from === net.hostId) await applyChunks(m.chunks); return; }         // only the host's world counts
    if (m.t === "props") { if (from === net.hostId) ctx.save.applyProps(m.s); return; }
    if (m.t === "ld") { if (V.me.kind === "truck") { const v = clamp(+m.v || 0, 0, 4); V.addLoad(v, clamp(+m.g || 0, 0, v), clamp(+m.au || 0, 0, 5000)); } return; }   // a friend tipped their bucket into my truck
    if (m.t === "fx") { if (net.isHost()) ctx.hostRequest(from, m); return; }                    // a friend asks the host to build, take down, clean up, record a sample
    if (m.t === "fxr") { if (typeof m.msg === "string") ctx.hud.showBanner(m.msg.slice(0, 300), 3500); return; }
    if (m.t === "cut") { ctx.winch.onCut(from); return; }                                          // a friend unhooked my winch from their vehicle
    const peer = net.peers.get(from);
    if (m.t !== "s" || !peer || !Array.isArray(m.p) || !Array.isArray(m.q)) return;
    peer.snaps.push({ at: performance.now(), p: m.p, q: m.q, a: +m.a || 0, b: +m.b || 0, w: +m.w || 0, l: +m.l || 0, v: +m.v || 0, bd: +m.bd || 0 });
    if (peer.snaps.length > 12) peer.snaps.shift();
    peer.pos.set(m.p[0], m.p[1], m.p[2]);
    peer.h = Array.isArray(m.h) ? m.h : null;
    V.setKind(peer.loader, V.KIND_ORDER[m.k] || "loader");
    if (Array.isArray(m.lk)) {
      const key = m.lk.join(",");
      if (key !== peer.lookKey) { peer.lookKey = key; V.applyLook(peer.loader, V.cleanLook(m.lk)); ctx.hud.renderRoster(); }
    }
    if (Array.isArray(m.gv)) for (const g of m.gv) if (Number.isInteger(g)) V.markCrushed(g);
    if (m.ps && from === net.hostId && ctx.plots) ctx.plots.setState(m.ps);                           // plots and auctions, as the host runs them
    if (m.fs && from === net.hostId) ctx.factory.setState(m.fs);                                    // the factory as the host runs it
    if (Array.isArray(m.ff) && net.isHost()) for (const f of m.ff) { const it = ctx.factory.byId.get(f[0]); if (it && f.slice(1).every((v) => Number.isFinite(v) && v >= 0 && v < 1e4)) ctx.factory.feed(it, f[1], f[2], f[3]); }
    if (Array.isArray(m.au)) for (let k = 0; k + 1 < m.au.length; k += 2) { const i = m.au[k]; if (i > 0 && i < T.goldM.length && Number.isFinite(m.au[k + 1])) T.goldM[i] = Math.max(0, T.goldM[i] + m.au[k + 1] / 1000); }
    if (m.eg) for (let k = 0; k + 1 < m.eg.length; k += 2) { const i = m.eg[k]; if (i > 0 && i < T.gravH.length) { T.gravH[i] = Math.max(0, T.gravH[i] + m.eg[k + 1] / 1000); T.markDirty(Math.floor(i / T.W), i % T.W); } }
    if (m.e) for (let k = 0; k + 1 < m.e.length; k += 2) { const i = m.e[k]; T.addHeight(Math.floor(i / T.W), i % T.W, m.e[k + 1] / 1000, false); }
    if (m.ep) for (let k = 0; k + 1 < m.ep.length; k += 2) {
      const i = m.ep[k];
      if (i > 0 && i < T.pack.length) { T.pack[i] = clamp(m.ep[k + 1] / 100, 0, 1); T.saveDirty.add(T.chunkAt(Math.floor(i / T.W) * T.CELL - T.HALF, (i % T.W) * T.CELL - T.HALF).k); if (T.overlay.mode === "pack") T.markDirty(Math.floor(i / T.W), i % T.W); }
    }
    if (m.r) for (let k = 0; k + 13 < m.r.length; k += 14) {
      const a = m.r, prop = props[a[k]];
      if (!prop || !prop.active || !prop.body.isDynamic()) continue;
      const w = ctx.winch.state;
      if (w.on && w.kind === 1 && w.ref === prop.index) continue;                    // I'm pulling it: mine wins
      if (prop.owner === net.id && net.id < from) continue;                        // we both claim it: the lower id wins
      if (!a.slice(k + 1, k + 14).every(Number.isFinite)) continue;
      const b = prop.body, at = b.translation();
      if (Math.hypot(a[k + 1] - at.x, a[k + 2] - at.y, a[k + 3] - at.z) > 10) continue;           // a jump no push or tow could make
      const sp = Math.hypot(a[k + 8], a[k + 9], a[k + 10]), spin = Math.hypot(a[k + 11], a[k + 12], a[k + 13]);
      if (sp > 30) { const f = 30 / sp; a[k + 8] *= f; a[k + 9] *= f; a[k + 10] *= f; }
      if (spin > 12) { const f = 12 / spin; a[k + 11] *= f; a[k + 12] *= f; a[k + 13] *= f; }
      prop.owner = from;
      T.ensureColliders(a[k + 1], a[k + 3], 4);
      b.setTranslation({ x: a[k + 1], y: a[k + 2], z: a[k + 3] }, true); b.setRotation({ x: a[k + 4], y: a[k + 5], z: a[k + 6], w: a[k + 7] }, true);
      b.setLinvel({ x: a[k + 8], y: a[k + 9], z: a[k + 10] }, true); b.setAngvel({ x: a[k + 11], y: a[k + 12], z: a[k + 13] }, true);
    }
  }

  // A prop belongs to whoever is winching it, else the nearest vehicle within reach, else the host.
  function updateOwnership() {
    const t = V.chassis.translation(), w = ctx.winch.state;
    for (const r of props) {
      if (!r.active || !r.body.isDynamic()) continue;
      if (w.on && w.kind === 1 && w.ref === r.index) { r.owner = net.id; continue; }
      let pulled = 0;
      for (const pr of net.peers.values()) if (pr.h && pr.h[0] === 1 && pr.h[1] === r.index) pulled = pr.id;
      if (pulled) { r.owner = pulled; continue; }
      const p = r.body.translation();
      const dist = (id) => { if (id === net.id) return Math.hypot(p.x - t.x, p.z - t.z); const pr = net.peers.get(id); return pr ? Math.hypot(p.x - pr.pos.x, p.z - pr.pos.z) : 1e9; };
      if (r.owner && dist(r.owner) < 8 + r.r) continue;
      let best = net.hostId, bd = 5.5 + r.r;
      for (const pl of net.roster) { const d = dist(pl.id); if (d < bd) { bd = d; best = pl.id; } }
      r.owner = best;
    }
  }

  let lookSent = "";
  function sendState(stepCount) {
    const me = V.me, chassis = V.chassis, t = chassis.translation(), q = chassis.rotation(), rk = [], e = [], w = ctx.winch.state;
    const tick = stepCount / 3;
    for (const r of props) {
      if (!r.active || r.owner !== net.id || !r.body.isDynamic() || (r.body.isSleeping() && (tick + r.index) % 40 !== 0)) continue;
      const p = r.body.translation(), o = r.body.rotation(), v = r.body.linvel(), wv = r.body.angvel();
      rk.push(r.index, r3(p.x), r3(p.y), r3(p.z), r3(o.x), r3(o.y), r3(o.z), r3(o.w), r3(v.x), r3(v.y), r3(v.z), r3(wv.x), r3(wv.y), r3(wv.z));
    }
    for (const [i, d] of T.netEdits) { const mm = Math.round(d * 1000); if (mm) e.push(i, mm); }
    T.netEdits.clear();
    const eg = [];
    for (const [i, d] of T.netG) { const mm = Math.round(d * 1000); if (mm) eg.push(i, mm); }
    T.netG.clear();
    const m = { t: "s", p: [r3(t.x), r3(t.y), r3(t.z)], q: [r3(q.x), r3(q.y), r3(q.z), r3(q.w)], a: r3(me.arm), b: r3(me.tilt), w: r3(me.steer), l: r3(me.load), v: r3(me.speed), k: V.KIND_ORDER.indexOf(me.kind), bd: r3(me.bed || 0) };
    if (w.on) m.h = [w.kind, w.ref, r3(w.local.x), r3(w.local.y), r3(w.local.z), r3(w.len), Math.round(w.T)];
    const lk = V.lookArr(V.myLook), lks = lk.join(",");
    if (lks !== lookSent || stepCount % 60 === 0) { m.lk = lk; lookSent = lks; }     // paint job: when it changes, and every second for newcomers
    if (V.crushed.length) m.gv = V.crushed;
    for (const [id, [v, g, au]] of V.pendingLoad) if (v > 1e-4) send({ t: "to", to: id, m: { t: "ld", v: r3(v), g: r3(g), au: r3(au || 0) } });
    const au = [];
    for (const [i, d] of T.netGold) { const mg = Math.round(d * 1000); if (mg) au.push(i, mg); }
    T.netGold.clear();
    if (au.length) m.au = au;
    const F = ctx.factory;
    if (F) {
      if (net.isHost()) { if (F.S.dirty) { m.fs = F.getState(true); F.S.dirty = false; } else if (stepCount % 30 === 0 && F.S.items.length) m.fs = F.getState(false); }
      else if (F.pendingFeed.size) { m.ff = [...F.pendingFeed].map(([id, f]) => [id, r3(f[0]), r3(f[1]), r3(f[2])]); F.pendingFeed.clear(); }
    }
    const PL = ctx.plots;
    if (PL && net.isHost() && (PL.S.dirty || (PL.S.lot && stepCount % 30 === 0))) { m.ps = PL.getState(); PL.S.dirty = false; }
    V.pendingLoad.clear();
    if (rk.length) m.r = rk;
    if (e.length) m.e = e;
    if (eg.length) m.eg = eg;
    if (T.netP.size) { m.ep = []; for (const i of T.netP) m.ep.push(i, Math.round(T.pack[i] * 100)); T.netP.clear(); }
    send(m);
    // the host saves changed chunks to the room every 30 seconds
    if (net.hostId === net.id && !net.loading && performance.now() - net.lastSave > 30000) { net.lastSave = performance.now(); saveRoom(); }
  }
  // changed chunks go up in batches (one message each, well under the server's size cap), then the props
  async function saveRoom() {
    const list = [];
    let propsD = null;
    const n = await ctx.save.saveChanged(async (k, d) => { if (k === "props") propsD = d; else list.push([+k.slice(2), d]); });
    for (let i = 0; i < list.length;) {
      const batch = [];
      let size = 0;
      while (i < list.length && (size < 400000 || !batch.length)) { batch.push(list[i]); size += list[i][1].length; i++; }
      send({ t: "saveChunks", list: batch });
    }
    if (propsD) send({ t: "saveProps", d: propsD });
    return n;
  }

  // Other players' vehicles are moved along the path they report, about a tenth of a second behind.
  const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _pm = new THREE.Matrix4(), _pp = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1), ZERO = { x: 0, y: 0, z: 0 };
  function updatePeers() {
    const now = performance.now() - 100;
    for (const peer of net.peers.values()) {
      const s = peer.snaps;
      if (!s.length) continue;
      let a = s[s.length - 1], b = a, k = 0;
      for (let i = s.length - 1; i > 0; i--) if (s[i - 1].at <= now) { a = s[i - 1]; b = s[i]; k = clamp((now - a.at) / Math.max(1, b.at - a.at), 0, 1); break; }
      const ld = peer.loader;
      _qa.set(a.q[0], a.q[1], a.q[2], a.q[3]).slerp(_qb.set(b.q[0], b.q[1], b.q[2], b.q[3]), k);
      const to = { x: lerp(a.p[0], b.p[0], k), y: lerp(a.p[1], b.p[1], k), z: lerp(a.p[2], b.p[2], k) }, rot = { x: _qa.x, y: _qa.y, z: _qa.z, w: _qa.w };
      const at = ld.body.translation();
      if (Math.hypot(to.x - at.x, to.y - at.y, to.z - at.z) > 3) { ld.body.setTranslation(to, true); ld.body.setRotation(rot, true); }   // a jump: appear there
      else { ld.body.setNextKinematicTranslation(to); ld.body.setNextKinematicRotation(rot); }
      ld.group.visible = true; peer.seen = true;
      ld.arm = lerp(a.a, b.a, k); ld.tilt = lerp(a.b, b.b, k); ld.steer = lerp(a.w, b.w, k); ld.load = b.l; ld.speed = b.v; ld.bed = lerp(a.bd, b.bd, k);
      V.poseBucket(ld);
      if (ld.kind === "truck" && ld.bed > 0.5 && b.l > 0.05 && Math.random() < 0.6) V.truckPour(ld, 0, 0, ZERO);
      if (ld.kind === "loader" && b.b < -0.12 && b.l > 0.02) {
        _pm.compose(_pp.set(to.x, to.y, to.z), _qa, _one).multiply(ld.armPivot.matrix).multiply(ld.bucketPivot.matrix);
        V.pourFrom(_pm, ZERO, 0);
      }
      ld.roll += (ld.speed * DT) / V.L.wheelR;
    }
  }

  return Object.assign(net, { connect, setRoster, onPeerMessage, updateOwnership, sendState, updatePeers, saveRoom, isHost });
}
