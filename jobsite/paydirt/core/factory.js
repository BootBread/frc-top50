// The claim's equipment: sluices, trommels, belts and haul trucks placed in build mode, the crew's gold,
// the shop (a tech tree: each purchase opens up the next), and test-pan samples.
// The host's game runs it (every other game shows what the host reports), so there is one truth about how
// much gold is in a sluice or where a haul truck is.
import { clamp, r3 } from "./util.js";

// sluices: hopper at the head (on the bank), tail in the creek
export const SLUICES = {
  sluice: { len: 6.2, head: -2.6, tail: 3.0, hop: 2.2, rate: 1.5 / 60, recovery: 0.72 },
  bigsluice: { len: 9.4, head: -4.0, tail: 4.6, hop: 3.2, rate: 4 / 60, recovery: 0.8 },
};
export const SLUICE = SLUICES.sluice;
export const TROMMEL = { rate: 3 / 60, oversize: 0.2, oversizeGold: 0.03, head: -3.0, slurry: { x: 2.1, z: 0.6 }, over: 3.6 };
export const BELT = { speed: 1.6, slot: 0.5 };
export const HAUL = { cap: 12, speed: 5, tipTime: 4, rear: 3.6 };
export const EXCAVATOR = { cycle: 12, bite: 1.2, reach: 7, radius: 4.5, drop: 4.5 };     // digs 1.2 m3 every 12 s from the patch in front, drops it behind
// sluice levels: how much faster it washes, and how much more gold it keeps
export const SLUICE_LEVELS = { rate: [1, 1.6, 2.3, 3.2], recovery: [0, 0.03, 0.06, 0.09], cost: { sluice: [60, 150, 400], bigsluice: [150, 350, 800] } };
export const DEFS = {
  sluice: { name: "small sluice", r: 3.2 },
  bigsluice: { name: "big sluice", r: 4.2 },
  trommel: { name: "trommel", r: 3.6 },
  split: { name: "splitter / joiner", r: 1.2 },
  excavator: { name: "excavator", r: 3.0 },
  belt: { name: "belt", line: true, minLen: 2, maxLen: 30 },
  haul: { name: "haul truck", line: true, minLen: 10, maxLen: 160 },
};
export const START_YARD = { sluice: 1, bigsluice: 0, trommel: 0, belt: 0, haul: 0, split: 0, excavator: 0 };
// The shop. Buying something the first time opens up what lists it in `needs`.
export const SHOP = [
  { id: "sluice", name: "Small sluice", price: 25, gives: { sluice: 1 }, what: "Washes 1.5 m³ a minute and keeps 72% of the gold." },
  { id: "roller", name: "Road roller", price: 60, unlock: "roller", what: "Crushes rocks into gravel and packs loose ground. Switch to it with F." },
  { id: "truck", name: "Dump truck", price: 120, unlock: "truck", what: "Carries 18 m³ for you to drive. Switch to it with F." },
  { id: "belt", name: "10 m of belt", price: 20, needs: ["sluice"], gives: { belt: 10 }, what: "Carries dirt from where you tip it to a hopper." },
  { id: "bigsluice", name: "Big sluice", price: 150, needs: ["sluice"], gives: { bigsluice: 1 }, what: "Washes 4 m³ a minute and keeps 80%. A wide hopper that's easy to tip into." },
  { id: "haul", name: "Haul truck", price: 300, needs: ["truck"], gives: { haul: 1 }, what: "Waits at a loading spot until it's full, then backs up to its dump spot, tips, and comes back. Set its route in build mode." },
  { id: "bucket", name: "Big bucket", price: 200, needs: ["bigsluice"], unlock: "bucket", what: "The loader's bucket holds 9 m³ instead of 6." },
  { id: "detector", name: "Gold detector", price: 250, needs: ["bigsluice"], unlock: "detector", what: "Reads the ground under your vehicle as you drive: no more panning to find out." },
  { id: "trommel", name: "Trommel", price: 400, needs: ["bigsluice"], gives: { trommel: 1 }, what: "Screens 3 m³ of pay a minute. Goes anywhere: its side chute feeds a belt, a splitter or a sluice's hopper." },
  { id: "split", name: "Splitter / joiner", price: 60, needs: ["belt"], gives: { split: 1 }, what: "Belts, trucks and trommel chutes that end at it feed in; it shares the flow evenly between up to 3 belts that start at it." },
  { id: "hugebucket", name: "Huge bucket", price: 500, needs: ["bucket"], unlock: "hugebucket", what: "The loader's bucket holds 12 m³." },
  { id: "excavator", name: "Excavator", price: 600, needs: ["haul"], gives: { excavator: 1 }, what: "Digs the patch in front of it by itself (5 m³ a minute) and drops each scoop behind it: into a waiting haul truck, a hopper, a belt or a splitter." },
];

export function installFactory(ctx) {
  const { THREE, scene, T, lam } = ctx;
  const S = { bank: 0, cleaned: 0, yard: { ...START_YARD }, items: [], nextId: 1, samples: [], bought: [], unlocked: [], dirty: true };
  const byId = new Map();
  const host = () => ctx.net.isHost();
  const has = (k) => S.unlocked.includes(k) || S.bought.includes(k);
  const isSluice = (it) => !!SLUICES[it.type];

  // ---------- geometry helpers ----------
  const toWorld = (it, lx, lz) => { const c = Math.cos(it.yaw), s = Math.sin(it.yaw); return { x: it.x + lx * c + lz * s, z: it.z - lx * s + lz * c }; };
  const toLocal = (it, x, z) => { const dx = x - it.x, dz = z - it.z, c = Math.cos(it.yaw), s = Math.sin(it.yaw); return { lx: dx * c - dz * s, lz: dx * s + dz * c }; };
  const inCreek = (x, z) => ctx.waterAt(x, z) > -50 && ctx.waterAt(x, z) > T.heightAt(x, z) - 0.2;
  function sluicePoints(it) {
    const P = SLUICES[it.type], h = toWorld(it, 0, P.head), t = toWorld(it, 0, P.tail);
    const hy = T.heightAt(h.x, h.z) + 1.0, ty = Math.max(T.heightAt(t.x, t.z), ctx.waterAt(t.x, t.z)) + 0.25;
    return { h, t, hy, ty };
  }
  function linePoints(it) {
    const ty = T.heightAt(it.x, it.z) + 0.45, hy = Math.max(T.heightAt(it.x1, it.z1) + 1.6, ty + 0.2);
    return { ty, hy, len: Math.hypot(it.x1 - it.x, it.z1 - it.z) };
  }
  const intake = (it) => (isSluice(it) ? sluicePoints(it).h : toWorld(it, 0, it.type === "trommel" ? TROMMEL.head : 0));
  const center = (it) => (DEFS[it.type].line ? { x: (it.x + it.x1) / 2, z: (it.z + it.z1) / 2 } : { x: it.x, z: it.z });
  function nearWater(x, z, r = 6) { for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (ctx.waterAt(x + dx, z + dz) > -50) return true; return false; }
  // can this go here?
  function placeCheck(type, x, z, yaw) {
    const D = DEFS[type];
    if (!D || D.line) return "";
    const it = { x, z, yaw, type };
    if (SLUICES[type]) {
      const P = SLUICES[type], t = toWorld(it, 0, P.tail), h = toWorld(it, 0, P.head);
      if (ctx.waterAt(t.x, t.z) < -50) return "The tail end must sit in the creek.";
      if (ctx.waterAt(h.x, h.z) > T.heightAt(h.x, h.z) + 0.2) return "The hopper end must be on dry ground.";
    } else if (inCreek(x, z)) return "On dry ground, not in the creek.";
    if (type === "excavator" && ctx.plots && !ctx.plots.canWork(x, z)) return "Excavators only dig on plots your crew holds.";
    for (const o of S.items) {
      if (DEFS[o.type].line) continue;
      if (Math.hypot(o.x - x, o.z - z) < DEFS[o.type].r + D.r) return "Too close to something else.";
    }
    return "";
  }
  const sluiceCheck = (x, z, yaw) => placeCheck("sluice", x, z, yaw);

  // ---------- drawing ----------
  const wood = lam(0x9b7448), woodDark = lam(0x6e5034), steel = lam(0x707780), dark = lam(0x2a2d33), paint = lam(0xd9a531),
    waterMat = new THREE.MeshLambertMaterial({ color: 0x5fa0c8, transparent: true, opacity: 0.75 });
  function boxAt(parent, mat, sx, sy, sz, x, y, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; }
  function cylAt(parent, mat, r, len, x, y, z, along = "y") {
    const g = new THREE.CylinderGeometry(r, r, len, 14); if (along === "z") g.rotateX(Math.PI / 2); if (along === "x") g.rotateZ(Math.PI / 2);
    const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
  }
  function lamp(parent, x, y, z) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), new THREE.MeshBasicMaterial({ color: 0x888888 })); m.position.set(x, y, z); parent.add(m); return m; }
  function buildMesh(it) {
    if (it.type === "haul") return buildTruck(it);
    const g = new THREE.Group(), gy = T.heightAt(it.x, it.z);
    if (isSluice(it)) {
      const P = SLUICES[it.type], { h, t, hy, ty } = sluicePoints(it), len = Math.hypot(t.x - h.x, t.z - h.z, ty - hy), w = P.hop * 0.55;
      const trough = new THREE.Group();
      trough.position.set((h.x + t.x) / 2, (hy + ty) / 2, (h.z + t.z) / 2);
      trough.rotation.order = "YXZ"; trough.rotation.y = it.yaw; trough.rotation.x = Math.atan2(hy - ty, Math.hypot(t.x - h.x, t.z - h.z));
      boxAt(trough, wood, w * 2, 0.08, len, 0, 0, 0);
      boxAt(trough, wood, 0.08, 0.4, len, w, 0.2, 0); boxAt(trough, wood, 0.08, 0.4, len, -w, 0.2, 0);
      for (let k = -3; k <= 3; k++) boxAt(trough, woodDark, w * 2 - 0.08, 0.06, 0.06, 0, 0.07, k * len / 7.5);
      it.flow = boxAt(trough, waterMat, w * 2 - 0.1, 0.02, len - 0.3, 0, 0.1, 0); it.flow.castShadow = false;
      g.add(trough);
      const hop = new THREE.Group(); hop.position.set(h.x, hy, h.z); hop.rotation.y = it.yaw; g.add(hop);
      const H = P.hop / 2;
      boxAt(hop, wood, P.hop, 0.08, P.hop, 0, 0.35, 0);
      for (const [sx, sz, ww, d] of [[H, 0, 0.08, P.hop], [-H, 0, 0.08, P.hop], [0, H, P.hop, 0.08], [0, -H, P.hop, 0.08]]) boxAt(hop, wood, ww, 0.9, d, sx, 0.8, sz);
      for (const sx of [-H + 0.15, H - 0.15]) for (const sz of [-H + 0.15, H - 0.15]) boxAt(hop, woodDark, 0.14, 1.6, 0.14, sx, -0.5, sz);
      it.fill = boxAt(hop, lam(0x8a6238, true), P.hop - 0.2, 0.1, P.hop - 0.2, 0, 0.4, 0); it.fill.visible = false;
      it.hopY = hy;
      it.lamp = lamp(hop, 0, 1.55, -H);
    } else if (it.type === "trommel") {
      const l = new THREE.Group(); l.position.set(it.x, gy, it.z); l.rotation.y = it.yaw; g.add(l);
      boxAt(l, steel, 0.16, 1.6, 0.16, 1.0, 0.8, -2.2); boxAt(l, steel, 0.16, 1.6, 0.16, -1.0, 0.8, -2.2);
      boxAt(l, steel, 0.16, 1.2, 0.16, 1.0, 0.6, 2.4); boxAt(l, steel, 0.16, 1.2, 0.16, -1.0, 0.6, 2.4);
      boxAt(l, dark, 2.3, 0.2, 5.4, 0, 1.4, 0);
      it.drum = cylAt(l, lam(0x9aa0a8), 1.0, 5.2, 0, 2.5, 0.1, "z");
      for (let k = -2; k <= 2; k++) cylAt(it.drum, dark, 1.03, 0.12, 0, 0, k * 1.1, "z");
      const hopG = new THREE.Group(); hopG.position.set(0, 3.0, TROMMEL.head); l.add(hopG);
      for (const [sx, sz, w, d] of [[1.25, 0, 0.1, 2.5], [-1.25, 0, 0.1, 2.5], [0, 1.25, 2.5, 0.1], [0, -1.25, 2.5, 0.1]]) boxAt(hopG, paint, w, 1.2, d, sx, 0.5, sz);
      it.fill = boxAt(hopG, lam(0x8a6238, true), 2.3, 0.1, 2.3, 0, 0.0, 0); it.fill.visible = false;
      boxAt(l, paint, 1.2, 0.12, 1.0, TROMMEL.slurry.x - 0.6, 1.2, TROMMEL.slurry.z).rotation.z = -0.35;
      boxAt(l, paint, 1.4, 0.12, 1.0, 0, 1.6, TROMMEL.over - 0.6).rotation.x = 0.3;
      it.hopY = gy + 3.0;
      it.lamp = lamp(l, 1.0, 1.9, -2.6);
    } else if (it.type === "split") {
      const l = new THREE.Group(); l.position.set(it.x, gy, it.z); g.add(l);
      boxAt(l, steel, 0.12, 1.2, 0.12, 0.8, 0.6, 0.8); boxAt(l, steel, 0.12, 1.2, 0.12, -0.8, 0.6, 0.8); boxAt(l, steel, 0.12, 1.2, 0.12, 0.8, 0.6, -0.8); boxAt(l, steel, 0.12, 1.2, 0.12, -0.8, 0.6, -0.8);
      boxAt(l, paint, 2.0, 0.6, 2.0, 0, 1.4, 0);
      cylAt(l, dark, 0.35, 0.3, 0, 1.85, 0);
      it.fill = boxAt(l, lam(0x8a6238, true), 1.8, 0.1, 1.8, 0, 1.4, 0); it.fill.visible = false;
      it.lamp = lamp(l, 0, 2.2, 0);
    } else if (it.type === "excavator") {
      const l = new THREE.Group(); l.position.set(it.x, gy, it.z); l.rotation.y = it.yaw; g.add(l);
      for (const sx of [-1.2, 1.2]) boxAt(l, dark, 0.7, 0.8, 4.2, sx, 0.4, 0);
      const upper = new THREE.Group(); upper.position.y = 1.0; l.add(upper); it.upper = upper;
      boxAt(upper, paint, 2.6, 1.2, 3.0, 0, 0.6, -0.4);
      boxAt(upper, lam(0x9fd0e8), 1.0, 1.0, 1.1, -0.7, 1.6, 0.4);
      boxAt(upper, dark, 2.6, 0.6, 0.8, 0, 0.5, -1.9);
      const boom = new THREE.Group(); boom.position.set(0.5, 1.2, 0.9); upper.add(boom); it.boom = boom;
      boxAt(boom, paint, 0.4, 0.4, 5.0, 0, 0, 2.5);
      const stick = new THREE.Group(); stick.position.set(0, 0, 5.0); boom.add(stick); it.stick = stick;
      boxAt(stick, paint, 0.3, 0.3, 3.0, 0, 0, 1.5);
      boxAt(stick, steel, 1.2, 0.9, 0.8, 0, -0.3, 3.0);
      // the patch it digs (a ring on the ground) and where it drops (a post)
      const ring = new THREE.Mesh(new THREE.RingGeometry(EXCAVATOR.radius - 0.15, EXCAVATOR.radius, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc928, transparent: true, opacity: 0.6 }));
      const dz = toWorld(it, 0, EXCAVATOR.reach); ring.position.set(dz.x, T.heightAt(dz.x, dz.z) + 0.1, dz.z); g.add(ring);
      it.lamp = lamp(upper, 1.0, 1.6, -1.0);
    } else if (it.type === "belt") {
      const { ty, hy, len } = linePoints(it), mid = { x: (it.x + it.x1) / 2, z: (it.z + it.z1) / 2 };
      const run = new THREE.Group(); run.position.set(mid.x, (ty + hy) / 2, mid.z);
      run.rotation.order = "YXZ"; run.rotation.y = Math.atan2(it.x1 - it.x, it.z1 - it.z); run.rotation.x = -Math.atan2(hy - ty, len);
      const L = Math.hypot(len, hy - ty);
      boxAt(run, dark, 0.9, 0.08, L, 0, 0, 0);
      boxAt(run, steel, 0.08, 0.16, L, 0.48, 0.02, 0); boxAt(run, steel, 0.08, 0.16, L, -0.48, 0.02, 0);
      for (let k = 0; k <= Math.floor(len / 3); k++) {
        const f = Math.min(1, (k * 3) / len), x = it.x + (it.x1 - it.x) * f, z = it.z + (it.z1 - it.z) * f, y = ty + (hy - ty) * f, gy2 = T.heightAt(x, z);
        boxAt(g, steel, 0.1, Math.max(0.1, y - gy2), 0.1, x, (y + gy2) / 2, z);
      }
      g.add(run);
      it.ty = ty; it.hy = hy; it.L = len;
    }
    scene.add(g);
    it.mesh = g;
  }
  // a haul truck is a real dump truck body (it pushes things) that follows its route; plus flags at both ends
  const flagMat = new THREE.MeshBasicMaterial({ color: 0x5fd0ff });
  function buildTruck(it) {
    const ld = ctx.V.makeLoader(3, false);
    ctx.V.setKind(ld, "truck");
    ld.group.visible = true; ld.paint.color.setHex(0xe8e2d0);
    it.truck = ld;
    const g = new THREE.Group();
    for (const [x, z] of [[it.x, it.z], [it.x1, it.z1]]) { const y = T.heightAt(x, z); boxAt(g, woodDark, 0.08, 2.4, 0.08, x, y + 1.2, z); const f = boxAt(g, flagMat, 0.7, 0.4, 0.04, x + 0.35, y + 2.2, z); f.castShadow = false; }
    scene.add(g); it.mesh = g;
    it.st = it.st || "wait"; it.t = it.t || 0; it.ld = it.ld || [0, 0, 0]; it.tip = it.tip || 0;
    haulPose(it, true);
  }
  function dropMesh(it) {
    if (it.truck) { ctx.V.disposeLoader(it.truck); it.truck = null; }
    if (it.mesh) { scene.remove(it.mesh); it.mesh.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); it.mesh = null; }
  }
  const _m = new THREE.Matrix4();
  const LUMPS = 900, lumpMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, 0.16, 0.32), lam(0x8a6238, true), LUMPS);
  lumpMesh.count = 0; lumpMesh.frustumCulled = false; scene.add(lumpMesh);

  // ---------- sample stakes: a post with a ball on top, coloured and sized by how good the dirt was ----------
  const STAKE_BANDS = [
    { min: 30, color: 0xc04dff, h: 2.4, name: "jackpot" },
    { min: 10, color: 0xe5352b, h: 2.0, name: "rich" },
    { min: 3, color: 0xff8a1a, h: 1.7, name: "good" },
    { min: 1, color: 0xf2d23c, h: 1.4, name: "fair" },
    { min: -1, color: 0x8f949b, h: 1.1, name: "poor" },
  ];
  const bandOf = (g) => STAKE_BANDS.find((b) => g >= b.min);
  const SAMPLES = 400;
  const postMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 6).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), SAMPLES);
  const ballMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.24, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), SAMPLES);
  // the colour attribute has to exist before the first draw, or the shader is built without it and every stake comes out white
  for (const m of [postMesh, ballMesh]) { m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(SAMPLES * 3), 3); m.count = 0; m.frustumCulled = false; scene.add(m); }
  const _c = new THREE.Color();
  const gradeColor = (g) => _c.setHex(bandOf(g).color);
  function drawSamples() {
    const list = S.samples.slice(-SAMPLES);
    postMesh.count = ballMesh.count = list.length;
    list.forEach((s, i) => {
      const b = bandOf(s.g), y = T.heightAt(s.x, s.z);
      postMesh.setMatrixAt(i, _m.makeScale(1, b.h, 1).setPosition(s.x, y, s.z));
      ballMesh.setMatrixAt(i, _m.makeScale(1, 1, 1).setPosition(s.x, y + b.h + 0.15, s.z));
      _c.setHex(b.color); postMesh.setColorAt(i, _c); ballMesh.setColorAt(i, _c);
    });
    for (const m of [postMesh, ballMesh]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  }

  // ---------- adding and removing (the host decides; others ask it) ----------
  function newItem(def) {
    const it = { id: def.id || S.nextId++, type: def.type, x: +def.x, z: +def.z, yaw: +def.yaw || 0, x1: +def.x1 || 0, z1: +def.z1 || 0,
      hop: [0, 0, 0], rif: 0, slots: null, acc: 0, running: false };
    if (it.type === "belt") it.slots = Array.from({ length: Math.max(1, Math.ceil(Math.hypot(it.x1 - it.x, it.z1 - it.z) / BELT.slot)) }, () => [0, 0, 0]);
    S.nextId = Math.max(S.nextId, it.id + 1);
    return it;
  }
  function addItem(def) { const it = newItem(def); S.items.push(it); byId.set(it.id, it); buildMesh(it); S.dirty = true; return it; }
  function removeItem(id) {
    const it = byId.get(id);
    if (!it) return null;
    dropMesh(it); byId.delete(id); S.items.splice(S.items.indexOf(it), 1); S.dirty = true;
    return it;
  }
  const lineCost = (def) => (def.type === "haul" ? 1 : Math.ceil(Math.hypot(def.x1 - def.x, def.z1 - def.z)));
  function tryBuild(def) {
    if (!def || !DEFS[def.type] || ![def.x, def.z].every(Number.isFinite)) return "Bad request.";
    const D = DEFS[def.type];
    if (D.line) {
      if (![def.x1, def.z1].every(Number.isFinite)) return "Bad request.";
      const len = Math.hypot(def.x1 - def.x, def.z1 - def.z);
      if (!(len >= D.minLen && len <= D.maxLen)) return `A ${D.name} route runs ${D.minLen} to ${D.maxLen} m.`;
      if ((S.yard[def.type] || 0) < lineCost(def)) return def.type === "haul" ? "No haul truck in the yard: buy one in the shop." : `Not enough belt in the yard (${S.yard.belt} m): buy more in the shop.`;
      S.yard[def.type] -= lineCost(def);
    } else {
      if ((S.yard[def.type] || 0) < 1) return `No ${D.name} in the yard: buy one in the shop.`;
      const why = placeCheck(def.type, def.x, def.z, +def.yaw || 0); if (why) return why;
      S.yard[def.type]--;
    }
    addItem(def);
    return "";
  }
  // taking something down returns it to the yard, and spills whatever it held onto the ground
  function tryRemove(id) {
    const it = byId.get(id);
    if (!it) return "Nothing there.";
    S.yard[it.type] = (S.yard[it.type] || 0) + (DEFS[it.type].line ? lineCost(it) : 1);   // a belt gives its metres back; anything else is one item
    if (isSluice(it)) { S.bank += it.rif; S.cleaned += it.rif; }
    const spill = (p, a) => { if (a[0] > 0) ctx.V.splat(p.x, p.z, a[0], a[1], a[2]); };
    if (isSluice(it) || it.type === "trommel") spill(intake(it), it.hop);
    if (it.type === "split") spill(it, it.hop);
    if (it.type === "haul") spill(haulPose(it), it.ld);
    if (it.type === "belt") for (let k = 0; k < it.slots.length; k++) { const f = (k + 0.5) / it.slots.length; spill({ x: it.x + (it.x1 - it.x) * f, z: it.z + (it.z1 - it.z) * f }, it.slots[k]); }
    removeItem(id);
    return "";
  }

  // ---------- the shop ----------
  const shopItem = (id) => SHOP.find((s) => s.id === id);
  const shopOpen = (s) => !s.needs || s.needs.every((n) => S.bought.includes(n));
  function buy(id) {
    const s = shopItem(id);
    if (!s) return "Not for sale.";
    if (!shopOpen(s)) return `Buy ${s.needs.map((n) => shopItem(n).name).join(" and ")} first.`;
    if (s.unlock && has(s.unlock)) return "You already have that.";
    if (S.bank + 1e-6 < s.price) return `That costs ${s.price} g; the crew has ${S.bank.toFixed(1)} g.`;
    S.bank -= s.price;
    if (!S.bought.includes(id)) S.bought.push(id);
    if (s.gives) for (const [k, v] of Object.entries(s.gives)) S.yard[k] = (S.yard[k] || 0) + v;
    if (s.unlock && !S.unlocked.includes(s.unlock)) S.unlocked.push(s.unlock);
    S.dirty = true;
    applyUnlocks();
    if (ctx.onEvent) ctx.onEvent("bought-" + id);
    return "";
  }
  function applyUnlocks() { ctx.V.L.capacity = has("hugebucket") ? 12 : has("bucket") ? 9 : 6; }

  // ---------- feeding: dirt that lands in a hopper, on a belt's tail, or in a waiting haul truck's bed ----------
  const pendingFeed = new Map();
  function feed(it, v, g, au) {
    if (host()) { const t = it.type === "belt" ? it.slots[0] : it.type === "haul" ? it.ld : it.hop; t[0] += v; t[1] += g; t[2] += au; }
    else { const p = pendingFeed.get(it.id) || [0, 0, 0]; p[0] += v; p[1] += g; p[2] += au; pendingFeed.set(it.id, p); }
    if (ctx.onEvent) ctx.onEvent("fed-" + it.type);
  }
  const _inv = new THREE.Matrix4(), _p = new THREE.Vector3();
  function catchAt(x, y, z) {
    for (const it of S.items) {
      if (it.type === "belt") { if (Math.hypot(x - it.x, z - it.z) < 1.3 && y < it.ty + 1.2) return (v, g, au) => feed(it, v, g, au); continue; }
      if (it.type === "haul") {
        if (it.st !== "wait" || !it.truck || it.ld[0] >= HAUL.cap) continue;
        const tp = it.truck.group.position;
        if (Math.abs(x - tp.x) > 6 || Math.abs(z - tp.z) > 6) continue;
        _inv.copy(it.truck.group.matrixWorld).invert(); _p.set(x, y, z).applyMatrix4(_inv);
        if (Math.abs(_p.x) < 1.3 && _p.z > -3.2 && _p.z < 1.4 && _p.y > -0.4 && _p.y < 2.6) return (v, g, au) => feed(it, v, g, au);
        continue;
      }
      if (Math.abs(x - it.x) > 9 || Math.abs(z - it.z) > 9) continue;
      const P = SLUICES[it.type], { lx, lz } = toLocal(it, x, z), head = P ? P.head : TROMMEL.head, half = P ? P.hop / 2 + 0.05 : 1.25;
      if (Math.abs(lx) < half && Math.abs(lz - head) < half && y < it.hopY + 1.6 && y > it.hopY - 0.8) return (v, g, au) => feed(it, v, g, au);
    }
    return null;
  }

  // the funnel: a bucket tipping from above a hopper (or within a generous reach of it) pours straight in, so
  // feeding a sluice is about lining up roughly, not to the centimetre. Returns the sluice/trommel or null.
  function funnelAt(x, y, z) {
    for (const it of S.items) {
      if (!(isSluice(it) || it.type === "trommel")) continue;
      if (Math.abs(x - it.x) > 10 || Math.abs(z - it.z) > 10) continue;
      const P = SLUICES[it.type], { lx, lz } = toLocal(it, x, z), head = P ? P.head : TROMMEL.head, half = (P ? P.hop / 2 : 1.2) + 1.4;
      if (Math.abs(lx) < half && Math.abs(lz - head) < half && y > it.hopY - 0.6 && y < it.hopY + 6) return it;
    }
    return null;
  }

  // ---------- haul trucks: wait to fill, back up to the dump spot, tip, drive back ----------
  // The truck faces its loading spot the whole time, so it reverses up to the hopper and tips out the back.
  function haulGeom(it) {
    const dx = it.x - it.x1, dz = it.z - it.z1, L = Math.hypot(dx, dz) || 1, fx = dx / L, fz = dz / L;
    const end = { x: it.x1 + fx * HAUL.rear, z: it.z1 + fz * HAUL.rear };       // where the truck stops so its tail is over the dump spot
    return { fx, fz, yaw: Math.atan2(fx, fz), end, run: Math.max(0.1, Math.hypot(it.x - end.x, it.z - end.z)) };
  }
  function haulPose(it, snap = false) {
    const G = haulGeom(it), x = it.x + (G.end.x - it.x) * it.t, z = it.z + (G.end.z - it.z) * it.t;
    const ld = it.truck;
    if (ld) {
      const y = T.heightAt(x, z) + 1.42, q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), G.yaw);
      if (snap) { ld.body.setTranslation({ x, y, z }, true); ld.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true); }
      else { ld.body.setNextKinematicTranslation({ x, y, z }); ld.body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w }); }
      ld.group.position.set(x, y, z); ld.group.quaternion.copy(q); ld.group.updateMatrixWorld();
      ld.load = it.ld[0]; ld.loadG = it.ld[1]; ld.bed = it.st === "tip" ? Math.min(0.9, it.tip * 0.6) : 0;
      ctx.V.poseBucket(ld);
    }
    return { x, z };
  }
  function haulStep(it, dt) {
    const G = haulGeom(it), dtT = (HAUL.speed * dt) / G.run;
    if (it.st === "wait") { if (it.ld[0] >= HAUL.cap * 0.95) { it.st = "go"; S.dirty = true; } }
    else if (it.st === "go") { it.t = Math.min(1, it.t + dtT); if (it.t >= 1) { it.st = "tip"; it.tip = 0; } }
    else if (it.st === "tip") {
      it.tip += dt;
      if (it.tip > 1.5 && it.ld[0] > 0) {                     // pours out over the rest of the tip
        const out = Math.min(it.ld[0], (HAUL.cap / (HAUL.tipTime - 1.5)) * dt), f = out / it.ld[0], g = it.ld[1] * f, au = it.ld[2] * f;
        it.ld[0] -= out; it.ld[1] -= g; it.ld[2] -= au;
        dump(it, out, g, au);
      }
      if (it.tip >= HAUL.tipTime) { it.ld = [0, 0, 0]; it.st = "back"; S.dirty = true; if (ctx.onEvent) ctx.onEvent("hauled"); }
    } else if (it.st === "back") { it.t = Math.max(0, it.t - dtT); if (it.t <= 0) { it.st = "wait"; S.dirty = true; } }
  }
  // What takes a load dropped at (x, z): a hopper, a splitter, a waiting haul truck, then a belt's tail.
  // Returns the [m3, gravel, gold] it should be added to, or null (then it lands on the ground).
  function receiverAt(x, z, exclude, r = 2.2) {
    for (const o of S.items) {
      if (o === exclude || o.type === "belt") continue;
      if (isSluice(o) || o.type === "trommel") { const q = intake(o); if (Math.hypot(q.x - x, q.z - z) < (isSluice(o) ? SLUICES[o.type].hop / 2 + 1.2 : r)) return o.hop; }
      else if (o.type === "split") { if (Math.hypot(o.x - x, o.z - z) < 2) return o.hop; }
      else if (o.type === "haul") { if (o.st === "wait" && o.ld[0] < HAUL.cap && o.truck) { const tp = o.truck.group.position; if (Math.hypot(tp.x - x, tp.z - z) < 4) return o.ld; } }
    }
    for (const o of S.items) if (o.type === "belt" && o !== exclude && Math.hypot(o.x - x, o.z - z) < 1.8) return o.slots[0];
    return null;
  }
  const addTo = (t, v, g, au) => { t[0] += v; t[1] += g; t[2] += au; };
  function dropAt(x, z, v, g, au, exclude) {
    const t = receiverAt(x, z, exclude);
    if (t) addTo(t, v, g, au); else ctx.V.splat(x + (Math.random() - 0.5) * 1.2, z + (Math.random() - 0.5) * 1.2, v, g, au);
  }
  // a haul truck's load goes into whatever is at its dump spot
  function dump(it, v, g, au) { dropAt(it.x1, it.z1, v, g, au, it); }
  // a splitter shares what comes in between the belts that start at it (and holds it if none do)
  function splitStep(it) {
    const outs = S.items.filter((o) => o.type === "belt" && Math.hypot(o.x - it.x, o.z - it.z) < 2 && Math.hypot(o.x1 - it.x, o.z1 - it.z) > 2).slice(0, 3);
    it.running = it.hop[0] > 1e-4 && outs.length > 0;
    if (!it.running) { if (it.hop[0] > 8) { const h = it.hop; ctx.V.splat(it.x + 1.2, it.z, h[0] - 8, h[1] * (1 - 8 / h[0]), h[2] * (1 - 8 / h[0])); const f = 8 / h[0]; h[0] = 8; h[1] *= f; h[2] *= f; } return; }
    const h = it.hop, n = outs.length;
    for (const o of outs) addTo(o.slots[0], h[0] / n, h[1] / n, h[2] / n);
    it.hop = [0, 0, 0];
  }
  // the excavator: every cycle it takes a bite out of the patch in front of it and drops it behind
  function excavatorStep(it, dt) {
    if (it.done) { it.running = false; return; }
    it.running = true;
    it.cyc = (it.cyc || 0) + dt;
    if (it.cyc < EXCAVATOR.cycle) return;
    it.cyc = 0;
    const c = toWorld(it, 0, EXCAVATOR.reach), R = EXCAVATOR.radius, cells = [];
    const x0 = Math.ceil((c.x - R + T.HALF) / T.CELL), x1 = Math.floor((c.x + R + T.HALF) / T.CELL), z0 = Math.ceil((c.z - R + T.HALF) / T.CELL), z1 = Math.floor((c.z + R + T.HALF) / T.CELL);
    for (let xi = x0; xi <= x1; xi++) for (let zi = z0; zi <= z1; zi++) {
      const wx = xi * T.CELL - T.HALF, wz = zi * T.CELL - T.HALF;
      if (Math.hypot(wx - c.x, wz - c.z) > R) continue;
      const i = zi + xi * T.W, room = T.heights[i] - T.bedTop[i];
      if (room > 0.02) cells.push([room + T.heights[i] * 0.01, xi, zi]);
    }
    cells.sort((a, b) => b[0] - a[0]);                       // highest ground first, so it digs the patch down evenly
    let vol = 0, gv = 0, au = 0;
    const per = T.CELL * T.CELL;
    for (const [, xi, zi] of cells) {
      if (vol >= EXCAVATOR.bite) break;
      const d = -T.addHeight(xi, zi, -Math.min(0.25, (EXCAVATOR.bite - vol) / per));
      vol += d * per; gv += T.lastG * per; au += T.lastGold; T.touch(xi, zi);
    }
    if (vol < 0.05) { it.done = true; it.running = false; S.dirty = true; return; }
    it.dug = (it.dug || 0) + vol;
    const d = toWorld(it, 0, -EXCAVATOR.drop);
    dropAt(d.x, d.z, vol, gv, au, it);
  }
  // sluice levels
  const lvlOf = (it) => clamp(it.lvl || 1, 1, 4);
  function upgradeCost(it) { const c = SLUICE_LEVELS.cost[it.type]; return c ? c[lvlOf(it) - 1] : undefined; }
  function tryUpgrade(id) {
    const it = byId.get(id);
    if (!it || !isSluice(it)) return "Only sluices can be upgraded.";
    if (lvlOf(it) >= 4) return "That sluice is already at the top level.";
    const cost = upgradeCost(it);
    if (S.bank + 1e-6 < cost) return `Upgrading it costs ${cost} g; the crew has ${S.bank.toFixed(1)} g.`;
    S.bank -= cost; it.lvl = lvlOf(it) + 1; S.dirty = true;
    if (ctx.onEvent) ctx.onEvent("upgraded");
    return "";
  }

  // ---------- running it (host only) ----------
  function step(dt) {
    if (!host()) return;
    for (const it of S.items) {
      if (isSluice(it)) {
        const P = SLUICES[it.type], h = it.hop;
        if (h[0] <= 1e-6) { it.running = false; continue; }
        const L = lvlOf(it) - 1, rec = Math.min(0.95, P.recovery + SLUICE_LEVELS.recovery[L]);
        const dv = Math.min(h[0], P.rate * SLUICE_LEVELS.rate[L] * dt), f = dv / h[0], g = h[1] * f, au = h[2] * f;
        h[0] -= dv; h[1] -= g; h[2] -= au;
        const got = au * rec;                    // the gold it catches goes straight to the crew: nothing to empty
        S.bank += got; S.cleaned += got; it.earned = (it.earned || 0) + got;
        it.tailAcc = (it.tailAcc || 0) + dv; it.tailG = (it.tailG || 0) + g; it.tailAu = (it.tailAu || 0) + au * (1 - rec);
        if (it.tailAcc > 0.05) {
          const t = toWorld(it, (Math.random() - 0.5) * P.hop * 0.7, P.tail + 0.8 + Math.random() * 1.5);
          ctx.V.splat(t.x, t.z, it.tailAcc, it.tailG, it.tailAu);
          it.tailAcc = it.tailG = it.tailAu = 0;
        }
        it.running = true;
      } else if (it.type === "trommel") {
        const h = it.hop;
        it.running = h[0] > 1e-6;
        if (!it.running) continue;
        const dv = Math.min(h[0], TROMMEL.rate * dt), f = dv / h[0], g = h[1] * f, au = h[2] * f;
        h[0] -= dv; h[1] -= g; h[2] -= au;
        outTo(it, "slurry", dv * (1 - TROMMEL.oversize), g * (1 - TROMMEL.oversize), au * (1 - TROMMEL.oversizeGold));
        outTo(it, "over", dv * TROMMEL.oversize, g * TROMMEL.oversize, au * TROMMEL.oversizeGold);
      } else if (it.type === "haul") haulStep(it, dt);
      else if (it.type === "split") splitStep(it);
      else if (it.type === "excavator") excavatorStep(it, dt);
      else if (it.type === "belt") {
        it.acc += (BELT.speed * dt) / BELT.slot;
        while (it.acc >= 1) {
          it.acc -= 1;
          const out = it.slots.pop(); it.slots.unshift([0, 0, 0]);
          if (out[0] > 0) deliver(it, out);
        }
      }
    }
  }
  // every game moves haul trucks' bodies each physics step (the host's numbers, smoothed on everyone else's)
  function kinematics() {
    for (const it of S.items) {
      if (it.type !== "haul" || !it.truck) continue;
      if (!host() && it.tTarget !== undefined) it.t += clamp(it.tTarget - it.t, -0.02, 0.02);
      haulPose(it);
    }
  }
  const outAcc = new Map();
  function outTo(it, which, v, g, au) {
    const k = it.id + which, a = outAcc.get(k) || [0, 0, 0];
    a[0] += v; a[1] += g; a[2] += au; outAcc.set(k, a);
    if (a[0] < 0.04) return;
    const p = which === "slurry" ? toWorld(it, TROMMEL.slurry.x + 0.6, TROMMEL.slurry.z) : toWorld(it, 0, TROMMEL.over + 0.6);
    outAcc.set(k, [0, 0, 0]);
    dropAt(p.x, p.z, a[0], a[1], a[2], it);
  }
  function deliver(belt, load) {
    const hx = belt.x1, hz = belt.z1, t = receiverAt(hx, hz, belt);
    if (t) return addTo(t, load[0], load[1], load[2]);
    const L = linePoints(belt).len, dx = (hx - belt.x) / L, dz = (hz - belt.z) / L;
    ctx.V.splat(hx + dx * 0.8, hz + dz * 0.8, load[0], load[1], load[2]);
  }

  // ---------- every frame: show what each machine is doing ----------
  function draw(dt = 1 / 60) {
    let n = 0;
    for (const it of S.items) {
      if (it.lamp) it.lamp.material.color.setHex(it.running ? 0x4fd16a : 0xf2b21c);
      if (isSluice(it) || it.type === "trommel") {
        const f = clamp(it.hop[0] / 4, 0, 1);
        it.fill.visible = f > 0.01; it.fill.scale.y = 1 + f * 8; it.fill.position.y = (isSluice(it) ? 0.4 : 0) + f * 0.4;
      }
      if (it.type === "trommel" && it.running) it.drum.rotation.z += dt * 2.2;
      if (it.type === "split") { const f = clamp(it.hop[0] / 3, 0, 1); it.fill.visible = f > 0.01; }
      if (it.type === "excavator" && it.upper) {
        // dig (boom down), swing round, drop, swing back
        const ph = it.done ? 0 : (it.cyc || 0) / EXCAVATOR.cycle, sw = ph < 0.35 ? 0 : ph < 0.55 ? (ph - 0.35) / 0.2 : ph < 0.75 ? 1 : 1 - (ph - 0.75) / 0.25;
        it.upper.rotation.y = sw * Math.PI;
        it.boom.rotation.x = ph < 0.35 ? 0.35 + Math.sin((ph / 0.35) * Math.PI) * 0.3 : -0.15;
        it.stick.rotation.x = ph < 0.35 ? 0.9 : 0.4;
      }
      if (it.slots) {
        for (let k = 0; k < it.slots.length && n < LUMPS; k++) {
          const v = it.slots[k][0];
          if (v < 0.004) continue;
          const f = (k + 0.5 + it.acc) / it.slots.length, x = it.x + (it.x1 - it.x) * f, z = it.z + (it.z1 - it.z) * f, y = it.ty + (it.hy - it.ty) * f + 0.12;
          const sc = clamp(Math.sqrt(v / 0.04), 0.5, 2.2);
          lumpMesh.setMatrixAt(n++, _m.makeScale(sc, sc * 0.8, sc).setPosition(x, y, z));
        }
      }
    }
    lumpMesh.count = n; lumpMesh.instanceMatrix.needsUpdate = true;
  }
  function status(it) {
    if (it.type === "trommel") return `Trommel: ${it.hop[0] > 0.01 ? `washing, hopper ${it.hop[0].toFixed(1)} m&sup3;` : "tip pay dirt into its hopper (the raised box)"}`;
    if (it.type === "split") { const outs = S.items.filter((o) => o.type === "belt" && Math.hypot(o.x - it.x, o.z - it.z) < 2 && Math.hypot(o.x1 - it.x, o.z1 - it.z) > 2).length; return `Splitter: ${outs ? `sharing between ${outs} belt${outs > 1 ? "s" : ""}` : "no belts start here yet: start up to 3 belts at it"}${it.hop[0] > 0.05 ? `, holding ${it.hop[0].toFixed(1)} m&sup3;` : ""}`; }
    if (it.type === "excavator") return `Excavator: ${it.done ? "its patch is dug out: take it down and set it somewhere new" : `digging, ${(it.dug || 0).toFixed(0)} m&sup3; so far (drops behind it)`}`;
    if (isSluice(it)) return "";
    if (it.type === "haul") return `Haul truck: ${it.st === "wait" ? `loading, ${it.ld[0].toFixed(1)} of ${HAUL.cap} m&sup3; (tip your bucket into its bed)` : it.st === "go" ? "on its way to the dump spot" : it.st === "tip" ? "tipping" : "coming back"}`;
    return "";
  }
  function nearest(x, z, r, types) {
    let best = null, bd = r;
    for (const it of S.items) {
      if (types && !types.includes(it.type)) continue;
      const c = it.type === "haul" && it.truck ? it.truck.group.position : center(it), d = Math.hypot(c.x - x, c.z - z) - (DEFS[it.type].r || 2);
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }
  const nearestSluice = (x, z, r = 5) => nearest(x, z, r, ["sluice", "bigsluice"]);

  // ---------- clean-ups and samples ----------
  function cleanUp(id) {
    const it = byId.get(id);
    if (!it || !isSluice(it)) return 0;
    const g = it.rif; it.rif = 0; S.bank += g; S.cleaned += g; S.dirty = true;
    return g;
  }
  function addSample(x, z, g) {
    if (![x, z, g].every(Number.isFinite)) return;
    S.samples.push({ x: r3(x), z: r3(z), g: Math.round(g * 100) / 100 });
    if (S.samples.length > 600) S.samples.shift();
    S.dirty = true; drawSamples();
  }
  const nearestSample = (x, z, r = 4) => { let best = null, bd = r; for (const s of S.samples) { const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = s; } } return best; };

  // ---------- state: for saves and for the host to send everyone ----------
  function getState(full = true) {
    const items = S.items.map((it) => {
      const o = { id: it.id, type: it.type, x: r3(it.x), z: r3(it.z), yaw: r3(it.yaw), run: it.running ? 1 : 0 };
      if (DEFS[it.type].line) { o.x1 = r3(it.x1); o.z1 = r3(it.z1); }
      if (isSluice(it) || it.type === "trommel") o.hop = it.hop.map(r3);
      if (isSluice(it)) o.earned = r3(it.earned || 0);
      if (it.slots) o.slots = it.slots.map((s) => s.map(r3));
      if (it.type === "haul") { o.st = it.st; o.t = r3(it.t); o.ld = it.ld.map(r3); o.tip = r3(it.tip); }
      if (isSluice(it)) o.lvl = lvlOf(it);
      if (it.type === "split") o.hop = it.hop.map(r3);
      if (it.type === "excavator") { o.cyc = r3(it.cyc || 0); o.dug = r3(it.dug || 0); o.done = it.done ? 1 : 0; }
      return o;
    });
    const st = { bank: r3(S.bank), cleaned: r3(S.cleaned), yard: { ...S.yard }, items, nextId: S.nextId, bought: S.bought, unlocked: S.unlocked };
    if (full) st.samples = S.samples;
    return st;
  }
  function setState(st) {
    if (!st || typeof st !== "object" || !Array.isArray(st.items)) return;
    if (Number.isFinite(st.bank)) S.bank = st.bank;
    if (Number.isFinite(st.cleaned)) S.cleaned = st.cleaned;
    if (st.yard && typeof st.yard === "object") for (const k of Object.keys(START_YARD)) if (Number.isFinite(st.yard[k])) S.yard[k] = Math.max(0, Math.min(DEFS[k] && DEFS[k].line && k !== "haul" ? 5000 : 12, Math.floor(st.yard[k])));   // (also mends saves hit by the old take-down bug)
    if (Number.isInteger(st.nextId)) S.nextId = st.nextId;
    if (Array.isArray(st.samples)) { S.samples = st.samples.filter((s) => s && [s.x, s.z, s.g].every(Number.isFinite)).slice(-600); drawSamples(); }
    if (Array.isArray(st.bought)) S.bought = st.bought.filter((k) => shopItem(k));
    if (Array.isArray(st.unlocked)) S.unlocked = st.unlocked.filter((k) => typeof k === "string");
    applyUnlocks();
    const seen = new Set();
    for (const d of st.items) {
      if (!d || !Number.isInteger(d.id) || !DEFS[d.type]) continue;
      seen.add(d.id);
      let it = byId.get(d.id);
      if (!it) it = addItem(d);
      if (Array.isArray(d.hop) && d.hop.length === 3) it.hop = d.hop.map(Number);
      if (Number.isFinite(d.earned)) it.earned = d.earned;
      if (Array.isArray(d.slots) && it.slots && d.slots.length === it.slots.length) it.slots = d.slots.map((s) => s.map(Number));
      if (Number.isInteger(d.lvl)) it.lvl = clamp(d.lvl, 1, 4);
      if (it.type === "excavator") { if (Number.isFinite(d.cyc)) it.cyc = d.cyc; if (Number.isFinite(d.dug)) it.dug = d.dug; it.done = !!d.done; }
      if (it.type === "haul") {
        if (typeof d.st === "string") it.st = d.st;
        if (Number.isFinite(d.t)) { if (host()) it.t = d.t; else it.tTarget = d.t; }
        if (Array.isArray(d.ld)) it.ld = d.ld.map(Number);
        if (Number.isFinite(d.tip)) it.tip = d.tip;
      }
      it.running = !!d.run;
    }
    for (const it of [...S.items]) if (!seen.has(it.id)) removeItem(it.id);
  }

  drawSamples();
  applyUnlocks();
  return { S, SLUICE, SLUICES, TROMMEL, BELT, HAUL, DEFS, SHOP, byId, has, isSluice, sluiceCheck, placeCheck, sluicePoints, linePoints, beltPoints: linePoints, toLocal, toWorld, intake,
    funnelAt, tryBuild, tryRemove, buy, tryUpgrade, upgradeCost, lvlOf, SLUICE_LEVELS, EXCAVATOR, shopOpen, feed, catchAt, step, kinematics, draw, pendingFeed, nearestSluice, nearest, status, cleanUp, addSample, nearestSample,
    getState, setState, lineCost, beltCost: lineCost, gradeColor, bandOf, STAKE_BANDS };
}
