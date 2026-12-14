// Pay Dirt: a co-op gold-mining factory game, grown out of Job Site.
// Turmoil-style phase 1: lease plots at auction against two rival outfits (core/plots.js).
// Phase 0: the Job Site engine split into modules, on a 512 m claim whose terrain streams in chunks,
// with per-chunk binary saves. Phase 1: gold in the ground, test pans, the small sluice, belts, build mode.
import * as THREE from "three";
import RAPIER from "rapier";

await RAPIER.init();
// the ?t= stamp keeps every module as fresh as this file
const STAMP = new URL(import.meta.url).search;
const load = (f) => import(f + STAMP);
const [U, { installTerrain }, { installVehicles }, { installWinch }, { installInput }, { installHud }, { installNet }, { installSave }, { makeClaim }, { installFactory }, { installBuild }, { installGuide }, { installPlots }, M] = await Promise.all(
  ["./core/util.js", "./core/terrain.js", "./core/vehicle.js", "./core/winch.js", "./core/input.js", "./core/hud.js", "./core/net.js", "./core/save.js", "./data/claim.js", "./core/factory.js", "./core/build.js", "./core/guide.js", "./core/plots.js", "./core/music.js"].map(load));
const { clamp, mulberry32 } = U;

const params = new URLSearchParams(location.search);
const DT = 1 / 60;
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
const CFG = { PACK: { perSecond: 0.7, dumpFalloff: 0.08 } };

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const SKY = 0x9fc4e0;
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 150, 330);
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.3, 700);
scene.add(new THREE.HemisphereLight(0xdcecff, 0x7a6a4f, 1.15));
const sun = new THREE.DirectionalLight(0xfff2d6, 2.1);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 240 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.06;
scene.add(sun, sun.target);
const SUN_DIR = new THREE.Vector3(0.55, 1, 0.35).normalize();
addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
const lam = (color, flat = false) => new THREE.MeshLambertMaterial({ color, flatShading: flat });

// ---------- the shared context every module hangs off ----------
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
world.timestep = DT;
const claim = makeClaim(THREE);
const ctx = { THREE, RAPIER, DT, LOCAL, CFG, params, scene, camera, renderer, world, lam, U, claim, props: [], anchors: [], running: false, actions: {} };
ctx.waterAt = claim.waterAt;
ctx.spawnAt = (slot) => {
  const s = claim.spawn, off = -7.5 + slot * 5, c = Math.cos(s.yaw), n = Math.sin(s.yaw);
  return { x: s.x + off * c, z: s.z - off * n, yaw: s.yaw };
};
const tLoad0 = performance.now();
const T = (ctx.T = installTerrain(ctx, { cells: claim.cells, cell: claim.CELL, design: claim.design, shapeGrades: claim.shapeGrades, color: claim.color, looseSlope: claim.looseSlope, hash2: claim.hash2, pack: CFG.PACK, bedrock: 6 }));
const tTerrain = performance.now() - tLoad0;

// ---------- scenery: the creek, trees ----------
{
  // the creek's water: a ribbon following the channel down the valley
  const pts = [], idx = [], step = 2;
  for (let z = -T.HALF, n = 0; z <= T.HALF; z += step, n++) {
    const cx = claim.creekX(z), y = claim.floorY(z) - claim.WATER_DROP;
    pts.push(cx - 9, y, z, cx + 9, y, z);
    if (n) { const a = (n - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3)); g.setIndex(idx); g.computeVertexNormals();
  const water = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0x4f8fb5, transparent: true, opacity: 0.72, side: THREE.DoubleSide }));
  water.renderOrder = 1; scene.add(water);
}
// Trees: drawn as instances, each with a collider and a winch anchor. A hard enough pull on one fells it
// into a log (ctx.fellTree, run by the host), and logs are fuel for boilers and timber for the machine shop.
{
  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.35, 2.2, 6), leafGeo = new THREE.ConeGeometry(1.7, 4.6, 7);
  const n = claim.trees.length, trunks = new THREE.InstancedMesh(trunkGeo, lam(0x6b4a2b), n), leaves = new THREE.InstancedMesh(leafGeo, lam(0x3f7d3a, true), n), m = new THREE.Matrix4();
  const colliders = [];
  claim.trees.forEach((t, i) => {
    const y = T.heightAt(t.x, t.z), s = t.s;
    trunks.setMatrixAt(i, m.makeScale(s * 1.3, s, s * 1.3).setPosition(t.x, y + 1.1 * s, t.z));
    leaves.setMatrixAt(i, m.makeScale(s, s, s).setPosition(t.x, y + 4.2 * s, t.z));
    colliders.push(world.createCollider(RAPIER.ColliderDesc.cylinder(1.6 * s, 0.42 * s).setTranslation(t.x, y + 1.5 * s, t.z)));
    ctx.anchors.push({ pos: new THREE.Vector3(t.x, y + 1.2, t.z), name: "tree", tree: i });
  });
  leaves.castShadow = true; trunks.castShadow = true;
  scene.add(trunks, leaves);
  const felled = new Set();
  // the tree disappears and a log lies where it fell (towards whoever pulled it)
  ctx.trees = {
    list: claim.trees, felled,
    remove(i) {
      if (felled.has(i) || !claim.trees[i]) return false;
      felled.add(i);
      trunks.setMatrixAt(i, m.makeScale(0, 0, 0)); leaves.setMatrixAt(i, m.makeScale(0, 0, 0));
      trunks.instanceMatrix.needsUpdate = leaves.instanceMatrix.needsUpdate = true;
      world.removeCollider(colliders[i], true);
      const a = ctx.anchors.find((x) => x.tree === i); if (a) a.gone = true;
      if (ctx.winch && ctx.winch.state.on && ctx.winch.state.kind === 2 && ctx.anchors[ctx.winch.state.ref] === a) ctx.winch.hookOff();
      return true;
    },
  };
}
const barkMat = lam(0x6e5034, true), cutMat = lam(0xd9b98a);
const Q_Y_TO_Z = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
// a log prop lying on the ground; returns its index in ctx.props
ctx.addLog = (x, z, len, rad, yaw) => {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.1, len, 9).rotateX(Math.PI / 2), barkMat);
  mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh);
  for (const e of [1, -1]) {
    const cap = new THREE.Mesh(new THREE.CircleGeometry(rad * (e > 0 ? 0.97 : 1.07), 9), cutMat);
    cap.position.z = (e * len) / 2 + e * 0.01; if (e < 0) cap.rotation.y = Math.PI; mesh.add(cap);
  }
  T.ensureColliders(x, z, len);
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, T.heightAt(x, z) + rad + 0.3, z).setRotation(q).setLinearDamping(0.2).setAngularDamping(0.8));
  world.createCollider(RAPIER.ColliderDesc.cylinder(len / 2, rad).setRotation(Q_Y_TO_Z).setDensity(230).setFriction(0.9), body);
  const p = { type: "log", name: "log", body, mesh, r: rad, x, z, damp: 0.2, owner: 0, active: true, index: ctx.props.length,
    anchorsLocal: [new THREE.Vector3(0, 0, len * 0.42), new THREE.Vector3(0, 0, -len * 0.42)] };
  ctx.props.push(p);
  return p.index;
};

// ---------- props: rocks and boulders ----------
{
  const rng = mulberry32(claim.seed + 7);
  const rockMats = [0x8f8b84, 0x7c7872, 0x9a9388, 0x86807a].map((c) => lam(c, true));
  for (const R of claim.rocks) {
    const { x, z, r, type } = R;
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, bumps = new Map(), pts = [];
    const sq = [0.75 + rng() * 0.5, 0.6 + rng() * 0.35, 0.75 + rng() * 0.5];
    const key = (i) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    for (let i = 0; i < p.count; i++) {
      const k0 = key(i);
      if (!bumps.has(k0)) bumps.set(k0, 0.78 + rng() * 0.42);
      const k = bumps.get(k0) * r;
      p.setXYZ(i, p.getX(i) * k * sq[0], p.getY(i) * k * sq[1], p.getZ(i) * k * sq[2]);
    }
    const seen = new Set();
    for (let i = 0; i < p.count; i++) { const k0 = key(i); if (!seen.has(k0)) { seen.add(k0); pts.push(p.getX(i), p.getY(i), p.getZ(i)); } }
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, rockMats[Math.floor(rng() * rockMats.length)]);
    mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, T.heightAt(x, z) + r * 0.8 + 0.2, z)
      .setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(rng() * 6, rng() * 6, rng() * 6))).setLinearDamping(0.15).setAngularDamping(0.6));
    world.createCollider(RAPIER.ColliderDesc.convexHull(new Float32Array(pts)).setDensity(260).setFriction(0.85).setRestitution(0.05), body);
    ctx.props.push({ type, name: type, body, mesh, r, x, z, anchorsLocal: [new THREE.Vector3()], damp: 0.15, owner: 0, active: true, index: ctx.props.length });
  }
}
const props = ctx.props;

// ---------- the modules ----------
ctx.net = { peers: new Map(), id: 0, online: false };                 // a stand-in until the real one is installed
// the string band (core/music.js): sound may only start after a click or a key, so the first one starts it
const music = (ctx.music = M.installMusic(ctx));
{
  const unlock = () => { music.unlock(); removeEventListener("pointerdown", unlock, true); removeEventListener("keydown", unlock, true); };
  addEventListener("pointerdown", unlock, true); addEventListener("keydown", unlock, true);
}
const V = (ctx.V = installVehicles(ctx));
ctx.io = installInput(ctx); ctx.input = ctx.io.input;
const hud = (ctx.hud = installHud(ctx));
const winch = (ctx.winch = installWinch(ctx));
const net = (ctx.net = installNet(ctx));
const save = (ctx.save = installSave(ctx));
const factory = (ctx.factory = installFactory(ctx));
const plots = (ctx.plots = installPlots(ctx));
const build = (ctx.build = installBuild(ctx));
const { cam } = ctx.io, chassis = V.chassis;
Object.assign(ctx.actions, {
  reset: V.resetLoader, winch: winch.toggle, cutWinches: winch.cutWinches, switchVehicle: V.switchVehicle,
  overlay: () => { T.cycleOverlay(); hud.renderLegend(); }, hints: () => hud.toggleHelp(),
  escape: () => { if (hud.helpOpen()) hud.toggleHelp(false); else if (plots.mapOn) plots.toggleMap(); }, perf: hud.togglePerf, start: () => begin(),
  build: () => build.toggle(), pan: () => panOrClean(), bid: () => plots.bid(), map: () => plots.toggleMap(),
  music: () => { const on = music.toggle(); hud.renderStatus(); if (ctx.running) hud.showBanner(`<b>Music ${on ? "on" : "off"}</b>${ctx.io.K("T")} turns it ${on ? "off" : "back on"}; the slider top left sets the volume.`, 1800, "music"); },
});

// ---------- gold: test pans, sluice clean-ups, and what the host does when a friend asks ----------
const PAN_FLAKES = 2;                         // colours you see in a pan per g/m3 of grade
const PAN_RECOVERY = 0.15;                    // share of a bucketful's gold you keep panning it by hand (a sluice keeps 72%): panning is for testing
const PAN_TIME = 6;                           // seconds a hand pan takes; you can't pan again until it's done
let panBusyUntil = 0;
function nearWater(x, z) {
  for (const [dx, dz] of [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5], [9, 0], [-9, 0], [0, 9], [0, -9]]) {
    const w = claim.waterAt(x + dx, z + dz);
    if (w > -50 && w > T.heightAt(x + dx, z + dz) - 0.25) return true;
  }
  return false;
}
function verdict(g) {
  return g < 0.5 ? "Barely a speck. Poor ground." : g < 2 ? "A few colours. Poor pay." : g < 5 ? "Decent colour. Workable." : g < 15 ? "Good pay! Worth a bid." : "Jackpot! A rich pocket.";
}
function panOrClean() {
  const t = chassis.translation(), me = V.me, sl = factory.nearestSluice(t.x, t.z);
  if (me.load < 0.05) return hud.showBanner("<b>Nothing to pan</b>Dig a bucketful first.", 2500);
  if (!nearWater(t.x, t.z)) return hud.showBanner("<b>Pan at the water</b>Take the bucketful to the creek's edge.", 2500);
  const nowS = performance.now() / 1000;
  if (nowS < panBusyUntil) return hud.showBanner(`<b>Still panning&hellip;</b>${Math.ceil(panBusyUntil - nowS)} s more. Hand-panning is slow: a sluice does it for you.`, 1500);
  // a test needs a proper bucketful, or the reading means nothing (and the test would be wasted)
  if ((me.sAu > 1e-6 || me.sPlot >= 0) && me.load < 0.35 * V.L.capacity) return hud.showBanner(`<b>Not enough for a test</b>Fill the bucket at least a third full (now ${Math.round((me.load / V.L.capacity) * 100)}%), so the test counts.`, 3000);
  panBusyUntil = nowS + PAN_TIME;
  const sample = me.sAu > 1e-6 || me.sPlot >= 0, grade = (me.gold + me.sAu) / me.load, flakes = Math.round(grade * PAN_FLAKES), sPlot = me.sPlot;
  const x = me.srcV > 0 ? me.srcX / me.srcV : t.x, z = me.srcV > 0 ? me.srcZ / me.srcV : t.z;
  // panning washes the whole bucketful by hand: you keep PAN_RECOVERY of its gold, and the washed gravel
  // (with the gold that got away) goes back on the bank as tailings
  const kept = me.gold * PAN_RECOVERY, h = V.heading(), tx = t.x + Math.sin(h) * 4.5, tz = t.z + Math.cos(h) * 4.5;
  V.splat(tx, tz, me.load, me.loadG, 0);           // the fine gold that gets away washes downstream
  V.unload(me, me.load);
  const got = kept < 0.005 ? "nothing" : kept < 0.05 ? "a speck" : `${kept.toFixed(kept < 10 ? 1 : 0)} g`;
  const sp = sample && plots.plots[sPlot], left = sp ? Math.max(0, plots.S.tests - 1) : 0;
  const tail = sp ? `Test of plot ${sp.name} (gold not kept). ${left ? `${left} test${left > 1 ? "s" : ""} left this year.` : "That was your last test this year."}`
    : `You kept ${got} (hand-panning loses most of it). A sluice keeps ${Math.round(factory.SLUICES ? factory.SLUICES.sluice.recovery * 100 : 72)}%.`;
  hud.showBanner(`<b>${grade < 0.1 ? "No colour" : `${grade.toFixed(1)} g/m&sup3;`}</b>${verdict(grade)}<div class="sub">${tail}</div>`, 6000);
  if (net.isHost()) { factory.addSample(x, z, grade); factory.S.bank += kept; factory.S.dirty = true; if (sp) plots.useTest(); }
  else { net.send({ t: "to", to: net.hostId, m: { t: "fx", a: "sample", x, z, g: grade, kept } }); if (sp) net.send({ t: "to", to: net.hostId, m: { t: "fx", a: "try", p: sPlot } }); }
  onEvent("pan", grade);
}
ctx.requestFell = null;                       // trees stay standing (they're winch anchors)
ctx.hostRequest = (from, m) => {
  let msg = "";
  if (m.a === "build") msg = factory.tryBuild(m.def) || "Built.";
  else if (m.a === "remove") msg = factory.tryRemove(m.def && m.def.id) || "Taken down; the parts are back in the yard.";
  else if (m.a === "sample") { factory.addSample(+m.x, +m.z, +m.g); const k = +m.kept; if (k > 0 && k < 2000) { factory.S.bank += k; factory.S.dirty = true; } return; }
  else if (m.a === "buy") msg = factory.buy(m.def && m.def.id) || "Bought!";
  else if (m.a === "upgrade") msg = factory.tryUpgrade(m.def && m.def.id) || "Upgraded!";
  else if (["bid", "sell", "try", "go", "done", "nominate"].includes(m.a)) { msg = plots.request(m); if (!msg || msg === "Bid placed.") return; }
  else return;
  net.send({ t: "to", to: from, m: { t: "fxr", msg } });
};

// ---------- Old Ginston's guide: checklist, "do this now" hint, arrow, welcome card ----------
const guide = (ctx.guide = installGuide(ctx, { nearWater }));
function onEvent(what, arg) { guide.onEvent(what, arg); }
ctx.onEvent = onEvent;
// the context rows under your vehicle: only what the thing in front of you does and the keys for it
function extraPrompt() {
  if (!ctx.running || build.B.on) return "";
  const t = chassis.translation(), me = V.me, sl = factory.nearestSluice(t.x, t.z), K = ctx.io.K, out = [], loaded = me.load >= 0.05;
  if (sl) {
    const name = factory.DEFS[sl.type].name, lvl = factory.lvlOf(sl), earned = (sl.earned || 0).toFixed(1);
    const title = `<b>${name[0].toUpperCase() + name.slice(1)}</b>`;
    if (loaded) {
      const lip = V.bucketLip(), over = factory.funnelAt(lip.x, lip.y, lip.z) === sl;
      if (over) out.push(`${title} &middot; <b style="color:#8be28b">lined up!</b> tip ${K("&rarr;")}`);
      else if (lip.y < sl.hopY - 0.6) out.push(`${title} &middot; raise the arms ${K("&uarr;")} above the hopper`);
      else out.push(`${title} &middot; drive the bucket over the hopper (the raised box)`);
    }
    else out.push(`${title} <span class="sub">level ${lvl}</span> &middot; ${sl.hop[0] > 0.01 ? `washing ${sl.hop[0].toFixed(1)} m&sup3;` : "hopper empty"} <span class="sub">&middot; ${earned} g so far</span>`);
  }
  if (loaded && nearWater(t.x, t.z)) out.push(`${K("P")} pan this bucketful${sl ? " by hand" : ""}`);
  const mach = factory.nearest(t.x, t.z, 4, ["trommel", "haul", "split", "excavator"]);
  if (mach && !sl) out.push(factory.status(mach));
  // the gold detector reads the ground under you (give or take a little)
  if (factory.has("detector")) {
    const g = T.grade[T.idxAt(t.x, t.z)] * (0.85 + 0.3 * claim.hash2(Math.round(t.x), Math.round(t.z)));
    out.push(`Detector: <b style="color:#${factory.gradeColor(g).getHexString()}">about ${g.toFixed(1)} g/m&sup3;</b> <span class="sub">(${factory.bandOf(g).name})</span>`);
  }
  if (me.blocked && me.cut === 0 && ctx.input.arm < 0) out.push(`<span class="hot">${me.blocked === "rival" ? "A rival holds this plot: no digging here." : (plots.S.season ? "No tests left this year: win this plot at auction to dig it." : "Unleased: win it at the land auction to dig it.")}</span>`);
  else { const pl = plots.promptLine(t.x, t.z); if (pl) out.push(pl); }
  const s = factory.nearestSample(t.x, t.z, 5);
  if (s) out.push(`<span class="sub">Your test here:</span> <b style="color:#${factory.gradeColor(s.g).getHexString()}">${s.g.toFixed(1)} g/m&sup3;</b>`);
  return out;
}

// ---------- loop ----------
let stepCount = 0;
function physicsStep() {
  stepCount++;
  net.updatePeers();
  V.driveStep();
  winch.step();
  V.parkStep();
  V.updateDirt();
  factory.step(DT);
  factory.kinematics();
  plots.step(DT);
  T.relaxStep();
  T.flush(props);
  // ground under me, and under anything moving
  if (stepCount % 15 === 0) { const t = chassis.translation(); T.ensureColliders(t.x, t.z, T.COLL); }
  for (const p of props) if (p.active && p.body.isDynamic() && !p.body.isSleeping()) { const q = p.body.translation(); T.ensureColliders(q.x, q.z, 3); }
  if (stepCount % 120 === 0) {
    // keep ground under every prop, asleep or not: taking it away wakes the prop to fall
    const t = chassis.translation(), pts = [[t.x, t.z, T.COLL]];
    for (const p of props) if (p.active && p.body.isDynamic()) { const q = p.body.translation(); pts.push([q.x, q.z, p.body.isSleeping() ? 2 : 6]); }
    T.pruneColliders(pts);
  }
  // every 10 steps: mud drag on moving props (only when it changes: setting it wakes a body), and props
  // that have been nearly still for 1.5 s are put to sleep, so a claim full of rocks costs nothing
  if (stepCount % 10 === 0) for (const p of props) {
    if (!p.active || !p.body.isDynamic() || p.body.isSleeping()) continue;
    const t = p.body.translation(), want = p.damp + T.mudAt(t.x, t.z) * 2;
    if (Math.abs(want - (p.dampNow ?? -1)) > 0.05) { p.body.setLinearDamping(want); p.dampNow = want; }
    const v = p.body.linvel(), w = p.body.angvel();
    p.calm = Math.hypot(v.x, v.y, v.z) < 0.15 && Math.hypot(w.x, w.y, w.z) < 0.3 && winch.pullOn(p) === 0 ? (p.calm || 0) + 10 * DT : 0;
    if (p.calm > 1.5) { p.body.sleep(); p.calm = 0; }
  }
  world.step();
  if (chassis.translation().y < -40) V.resetLoader();
  if (net.online) {
    if (stepCount % 10 === 0) net.updateOwnership();
    if (stepCount % 3 === 0) net.sendState(stepCount);
  }
}

const _f = new THREE.Vector3(), _target = new THREE.Vector3();
function syncVisuals(dt, now) {
  V.syncVehicles();
  for (const k of props) {
    if (!k.active) continue;
    const p = k.body.translation(), q = k.body.rotation();
    k.mesh.position.set(p.x, p.y, p.z); k.mesh.quaternion.set(q.x, q.y, q.z, q.w);
  }
  winch.draw(target, ctx.running, now);
  factory.draw(dt);
  const t = V.me.group.position;
  if (build.B.on) {                                  // build mode: the camera hangs over the build point
    build.placeCamera();
    sun.target.position.set(build.B.cx, t.y, build.B.cz); sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 110);
    hud.update(null);
    return;
  }
  // chase camera, aimed a little ahead at the bucket
  _f.set(0, 0, 1).applyQuaternion(V.me.group.quaternion);
  const hd = Math.atan2(_f.x, _f.z);
  let d = hd - cam.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
  cam.yaw += d * Math.min(1, dt * 3.2);
  const yaw = cam.yaw + cam.offset, ch = Math.cos(cam.pitch) * cam.dist;
  _target.set(t.x + Math.sin(hd) * 2.5, t.y + 1.6, t.z + Math.cos(hd) * 2.5);
  camera.position.set(_target.x - Math.sin(yaw) * ch, _target.y + Math.sin(cam.pitch) * cam.dist, _target.z - Math.cos(yaw) * ch);
  camera.position.y = Math.max(camera.position.y, T.heightAt(camera.position.x, camera.position.z) + 1.2);
  camera.lookAt(_target);
  sun.target.position.copy(_target);
  sun.position.copy(_target).addScaledVector(SUN_DIR, 110);
  hud.update(target);
}

let last = 0, acc = 0, hudAt = 0, streamAt = 0, target = null, soloSaveAt = 0;
function frame(now) { requestAnimationFrame(frame); tick(now); }
function tick(now) {
  const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
  ctx.io.readPad();
  ctx.io.lookStep(dt);
  let physMs = 0;
  if (ctx.running) {
    ctx.io.readKeys();
    acc += dt;
    let n = 0;
    const p0 = performance.now();
    while (acc >= DT && n++ < 4) { physicsStep(); acc -= DT; }
    if (n) physMs = (performance.now() - p0) / n;
    if (acc > DT) acc = 0;
  }
  build.update(dt, ctx.io.keys);
  guide.frame(now);
  plots.frame(now);
  syncVisuals(dt, now);
  if (now - streamAt > 100) { streamAt = now; const t = chassis.translation(); T.streamMeshes(t.x, t.z, 3); }
  if (now - hudAt > 250) { hudAt = now; target = !winch.state.on && ctx.running && !build.B.on ? winch.findTarget() : null; ctx.extraPrompt = extraPrompt(); guide.update(); hud.renderStatus();
    music.setMood(!plots.S.season && plots.S.phase === "auction" ? "lively" : "calm"); }   // reels for the land auction
  if (ctx.running && !net.online && now - soloSaveAt > 30000) { soloSaveAt = now; save.saveSolo(); }
  renderer.render(scene, camera);
  hud.perfFrame(dt, physMs);
}

// ---------- start-up: build the ground near the spawn, let the rocks settle, then show the lobby ----------
{
  const s = ctx.spawnAt(0);
  for (const p of props) T.ensureColliders(p.x, p.z, 3);
  T.ensureColliders(s.x, s.z, T.COLL);
  V.poseBucket(V.me);
  V.placeLoader(s.x, s.z, s.yaw); cam.yaw = s.yaw;
  for (let i = 0; i < 90; i++) physicsStep();
  T.netEdits.clear(); T.netG.clear(); T.saveDirty.clear();
  T.pruneColliders([[s.x, s.z, T.COLL]]);
  while (T.streamMeshes(s.x, s.z, 1e6) > 0);
}
ctx.loadMs = { terrain: Math.round(tTerrain), total: Math.round(performance.now() - tLoad0) };
requestAnimationFrame(frame);

// ---------- lobby ----------
const $ = (id) => document.getElementById(id);
const elStart = $("start"), elMsg = $("msg"), elName = $("name"), elCode = $("code");
try { elName.value = localStorage.getItem("jobsite-name") || ""; } catch {}
function begin(fresh = false) {
  elStart.style.display = "none"; ctx.running = true;
  document.body.classList.add("playing");
  if (fresh && net.isHost()) plots.setDifficulty($("diff").value);
  plots.renderPanel();
  guide.load();
  try { const kk = localStorage.getItem("paydirt-kind"); if (kk && kk !== "loader" && factory.has(kk)) V.setKind(V.me, kk); } catch {}
  guide.welcome();
}
async function playSolo() {
  elMsg.textContent = "Loading your claim…";
  let n = 0;
  try { n = await save.loadSolo(); } catch (e) { console.warn(e); }
  begin(!n);
  if (n) hud.showBanner(`<b>Welcome back</b>${claim.name} is as you left it.`, 3000);
}
async function join(room) {
  const name = (elName.value.trim() || "Driver").slice(0, 16);
  try { localStorage.setItem("jobsite-name", name); } catch {}
  elMsg.textContent = "Connecting…";
  try { await net.connect(room, name); begin(true); } catch (e) { elMsg.textContent = e.message; }
}
$("solo").addEventListener("click", playSolo);
$("create").addEventListener("click", () => {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  join(Array.from({ length: 4 }, () => abc[Math.floor(Math.random() * abc.length)]).join(""));
});
$("join").addEventListener("click", () => {
  const room = elCode.value.trim().toUpperCase();
  if (!/^[A-Z2-9]{4}$/.test(room)) { elMsg.textContent = "Room codes are 4 letters or digits."; return; }
  join(room);
});
$("wipe").addEventListener("click", async (e) => {
  e.preventDefault();
  if (!confirm("Start Home Creek over? This deletes your solo save of it in this browser.")) return;
  await save.wipeSolo(); guide.reset(); location.reload();
});
addEventListener("pagehide", () => { if (ctx.running && !net.online) save.saveSolo(); });
for (const b of elStart.querySelectorAll("button")) b.disabled = false;
elMsg.textContent = "";
ctx.actions.start = () => { if (elStart.style.display !== "none") playSolo(); };
if (params.get("room") && /^[A-Z2-9]{4}$/.test(params.get("room"))) join(params.get("room"));
else if (params.get("solo")) playSolo();

// hooks for automated checks: only on a local test server
if (LOCAL) window.__pd = { ctx, T, V, net, winch, save, plots, factory, physicsStep, tick, begin, claim, music, M, run(steps, set = {}) { Object.assign(ctx.input, set); for (let i = 0; i < steps; i++) physicsStep(); syncVisuals(DT, performance.now()); } };
