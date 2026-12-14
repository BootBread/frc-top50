// Vehicles: the wheel loader (bucket), road roller (drums) and dump truck (tipping bed) are one machine
// that changes body. Also here: digging, the clods of falling dirt, packing, and paint jobs.
// Ported from Job Site with the level rules taken out.
import { clamp, lerp, smooth } from "./util.js";

export function installVehicles(ctx) {
  const { THREE, RAPIER, scene, world, DT, T, props, lam } = ctx;
  const { CELL, HALF, G, W } = T;
  const heights = T.heights, firm = T.firm, rockA = T.rockA, loose = T.loose, pack = T.pack;

  const L = {
    mass: 3000, engine: 7200, maxSpeed: 9.5, reverseSpeed: 6, brake: 130, park: 70000, idleBrake: 80, steer: 0.55, slip: 3.2,
    wheelR: 0.8, rest: 0.45, wx: 1.3, wz: 1.55, wy: -0.25,
    pivot: new THREE.Vector3(0, 0.55, 1.7), armLen: 2.7, armMin: -0.93, armMax: 0.72, tiltMin: -0.95, tiltMax: 0.8,
    assist: true, capacity: 6, loadDrag: 1500, pushDrag: 450, firmDrag: 5000, looseRate: 2.5, firmRate: 0.45, pour: 2.4,
  };
  // what each vehicle can do; every vehicle has the winch
  const KINDS = {
    loader: { name: "wheel loader", engine: 7200, maxSpeed: 9.5, reverseSpeed: 6, steer: 0.55 },
    roller: { name: "road roller", engine: 6200, maxSpeed: 5.5, reverseSpeed: 4.5, steer: 0.5 },
    truck: { name: "dump truck", engine: 7400, maxSpeed: 12, reverseSpeed: 6, steer: 0.5, cap: 18 },
  };
  const KIND_ORDER = ["loader", "roller", "truck"];
  const HOOK = new THREE.Vector3(0, 0.15, -2.85);       // the winch fairlead on the counterweight
  const COLORS = [0xf2b21c, 0xe2572b, 0x3b8fe0, 0x52b45a];
  const dark = lam(0x2b2f36), steel = lam(0x565c66), glass = lam(0x9fd0e8);
  function box(mat, sx, sy, sz, x, y, z, parent) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m);
    return m;
  }

  // ---------- paint jobs ----------
  const PAINTS = [0xf2b21c, 0xe2572b, 0xd8333a, 0xff7ab8, 0x8a4fd1, 0x3b8fe0, 0x2fc4c4, 0x52b45a, 0xa6e22e, 0xf2f2ee, 0x9aa3ad, 0x22262c];
  const FLAME_SETS = [
    { name: "Classic", c: ["#fff3a0", "#ffb21f", "#e8461a"] }, { name: "Blue", c: ["#e6f7ff", "#59c1ff", "#1d52d9"] },
    { name: "Green", c: ["#f0ffc4", "#8ee34f", "#1f8a2e"] }, { name: "White", c: ["#ffffff", "#dfe3e8", "#9aa3ad"] },
    { name: "Purple", c: ["#ffe1ff", "#d27bff", "#6a2bd1"] },
  ];
  const DEFAULT_LOOK = { p: -1, s: 0, sc: 9, f: 0, fc: 0 };       // p -1: the crew colour of your room slot
  const flameTex = [];
  // Flame decal: tongues of fire that start at the left edge (the front) and lick back to the right.
  function getFlameTex(i) {
    if (flameTex[i]) return flameTex[i];
    const W2 = 512, H2 = 192, cv = document.createElement("canvas"); cv.width = W2; cv.height = H2;
    const g = cv.getContext("2d"), lens = [0.72, 0.98, 0.82, 1.0, 0.76], n = lens.length;
    const layer = (color, k, grow) => {
      g.fillStyle = color;
      g.fillRect(0, H2 * 0.08, W2 * 0.12 * k, H2 * 0.84);
      for (let t = 0; t < n; t++) {
        const yc = H2 * (0.16 + (0.68 * t) / (n - 1)), len = W2 * lens[t] * k, h = H2 * 0.34 * grow;
        g.beginPath();
        g.moveTo(0, yc - h * 0.6);
        g.bezierCurveTo(len * 0.4, yc - h * 0.8, len * 0.72, yc - h * 0.05, len, yc - h * 0.4);
        g.bezierCurveTo(len * 0.8, yc + h * 0.12, len * 0.5, yc + h * 0.6, 0, yc + h * 0.62);
        g.closePath(); g.fill();
      }
    };
    const c = FLAME_SETS[i].c;
    layer("rgba(20,20,24,0.55)", 1.03, 1.08);
    layer(c[2], 1, 1); layer(c[1], 0.76, 0.78); layer(c[0], 0.48, 0.55);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    return (flameTex[i] = tex);
  }
  const cleanLook = (a) => {
    const L2 = Array.isArray(a) ? a : [];
    const n = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
    return { p: n(L2[0], -1, PAINTS.length - 1, -1), s: n(L2[1], 0, 2, 0), sc: n(L2[2], 0, PAINTS.length - 1, 9), f: n(L2[3], 0, 3, 0), fc: n(L2[4], 0, FLAME_SETS.length - 1, 0) };
  };
  const lookArr = (k) => [k.p, k.s, k.sc, k.f, k.fc];
  function applyLook(ld, look) {
    ld.look = { ...look };
    ld.paint.color.set(look.p >= 0 ? PAINTS[look.p] : COLORS[ld.slot]);
    ld.decor.stripeMat.color.set(PAINTS[look.sc]);
    ld.decor.flameMat.map = getFlameTex(look.fc); ld.decor.flameMat.needsUpdate = true;
    showDecor(ld);
  }
  function showDecor(ld) {
    const k = ld.look || DEFAULT_LOOK, d = ld.decor;
    for (const m of d.single) m.visible = m.userData.kind === ld.kind && k.s === 1;
    for (const m of d.twin) m.visible = m.userData.kind === ld.kind && k.s === 2;
    for (const m of d.sides) m.visible = m.userData.kind === ld.kind && (k.f & 1) > 0;
    for (const m of d.hood) m.visible = m.userData.kind === ld.kind && (k.f & 2) > 0;
  }
  const DECOR = {
    loader: { side: { x: 1.012, y: 0.56, z: -1.3, len: 2.26, h: 0.78 }, hood: { y: 0.957, z: -1.62, len: 1.6, w: 1.8 },
      stripes: [[0.962, -1.625, 1.65], [1.948, -0.15, 1.45], [0.407, 0.9, 2.0]] },
    roller: { side: { x: 0.962, y: 0.5, z: -0.75, len: 2.55, h: 0.7 }, hood: { y: 0.857, z: -1.62, len: 0.8, w: 1.7 },
      stripes: [[0.862, -1.625, 0.85], [2.128, -0.55, 1.5], [0.862, 0.33, 0.45]] },
    truck: { side: { x: 1.112, y: 0.62, z: 2.05, len: 1.45, h: 0.95 }, hood: { y: 1.567, z: 2.05, len: 1.5, w: 2.0 },
      stripes: [[1.567, 2.05, 1.55]] },
  };
  function buildDecor(group) {
    const d = { stripeMat: lam(0xf2f2ee), single: [], twin: [], sides: [], hood: [],
      flameMat: new THREE.MeshLambertMaterial({ map: getFlameTex(0), transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }) };
    const add = (kind, mesh, list) => { mesh.visible = false; mesh.userData.kind = kind; group.add(mesh); list.push(mesh); };
    for (const kind of KIND_ORDER) {
      const D = DECOR[kind];
      for (const [y, z, len] of D.stripes) {
        const one = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.012, len), d.stripeMat); one.position.set(0, y, z); add(kind, one, d.single);
        for (const sx of [-0.32, 0.32]) { const two = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.012, len), d.stripeMat); two.position.set(sx, y, z); add(kind, two, d.twin); }
      }
      for (const e of [1, -1]) {
        const geo = new THREE.PlaneGeometry(D.side.len, D.side.h);
        if (e < 0) geo.scale(-1, 1, 1);
        geo.rotateY((e * Math.PI) / 2);
        const m = new THREE.Mesh(geo, d.flameMat); m.position.set(e * D.side.x, D.side.y, D.side.z); add(kind, m, d.sides);
      }
      const hg = new THREE.PlaneGeometry(D.hood.len, D.hood.w).rotateX(-Math.PI / 2).rotateY(Math.PI / 2);
      const hm = new THREE.Mesh(hg, d.flameMat); hm.position.set(0, D.hood.y, D.hood.z); add(kind, hm, d.hood);
    }
    return d;
  }

  // ---------- the machine ----------
  function makeLoader(slot, local) {
    const paint = lam(COLORS[slot]);
    const group = new THREE.Group(); scene.add(group);
    box(paint, 2.0, 1.1, 2.3, 0, 0.4, -1.3, group);        // engine housing
    box(dark, 2.1, 0.5, 0.5, 0, 0.05, -2.5, group);        // counterweight
    box(steel, 0.5, 0.45, 0.3, 0, 0.15, -2.75, group);     // winch drum
    box(paint, 1.5, 0.7, 2.0, 0, 0.05, 0.9, group);        // front frame
    box(dark, 1.9, 0.3, 4.4, 0, -0.35, -0.2, group);       // underbody
    box(glass, 1.4, 1.1, 1.3, 0, 1.25, -0.15, group);      // cab
    box(paint, 1.55, 0.14, 1.45, 0, 1.87, -0.15, group);   // roof
    box(dark, 0.16, 0.9, 0.16, 0.6, 1.3, -1.9, group);     // exhaust
    box(steel, 2.2, 0.5, 0.4, 0, 0.55, 1.75, group);       // arm tower
    const armPivot = new THREE.Group(); armPivot.position.copy(L.pivot); group.add(armPivot);
    box(paint, 0.22, 0.3, L.armLen, 0.95, 0, L.armLen / 2, armPivot);
    box(paint, 0.22, 0.3, L.armLen, -0.95, 0, L.armLen / 2, armPivot);
    box(steel, 1.9, 0.16, 0.16, 0, 0, L.armLen * 0.55, armPivot);
    const bucketPivot = new THREE.Group(); bucketPivot.position.set(0, 0, L.armLen); armPivot.add(bucketPivot);
    const bucketParts = [
      box(steel, 2.9, 0.1, 1.35, 0, 0, 0.62, bucketPivot),      // floor
      box(steel, 2.9, 1.15, 0.12, 0, 0.55, 0, bucketPivot),     // back
      box(steel, 0.1, 0.95, 1.3, 1.45, 0.45, 0.62, bucketPivot),
      box(steel, 0.1, 0.95, 1.3, -1.45, 0.45, 0.62, bucketPivot),
    ];
    box(dark, 2.9, 0.06, 0.12, 0, 0.0, 1.3, bucketPivot);       // cutting edge (visual only)
    const heap = new THREE.Mesh(new THREE.SphereGeometry(1, 9, 5), lam(0x8a6238, true));
    heap.position.set(0, 0.08, 0.62); heap.visible = false; heap.castShadow = true; bucketPivot.add(heap);

    const s = ctx.spawnAt(slot);
    const desc = (local ? RAPIER.RigidBodyDesc.dynamic().setCanSleep(false).setLinearDamping(0.05).setAngularDamping(0.6) : RAPIER.RigidBodyDesc.kinematicPositionBased())
      .setTranslation(s.x, local ? T.heightAt(s.x, s.z) + 1.9 : -300, s.z)    // other players wait out of sight until their first report
      .setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.yaw));
    const body = world.createRigidBody(desc);
    group.visible = local;
    world.createCollider(RAPIER.ColliderDesc.cuboid(1.0, 0.55, 2.4).setTranslation(0, 0.2, -0.3).setMass(L.mass * 0.3).setFriction(0.4), body);
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.8, 0.15, 1.9).setTranslation(0, -0.5, -0.2).setMass(L.mass * 0.7).setFriction(0.4), body);   // low ballast keeps it upright
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.7, 0.6, 0.65).setTranslation(0, 1.3, -0.15).setMass(1).setFriction(0.4), body);          // cab
    const bucketColliders = bucketParts.map((m) => {
      const p = m.geometry.parameters;   // the bucket passes through the ground, so the lip can sit on it and cut into it
      return world.createCollider(RAPIER.ColliderDesc.cuboid(p.width / 2, p.height / 2, p.depth / 2).setMass(1).setFriction(0.3).setCollisionGroups(0x0002fffe), body);
    });
    const wheels = [];
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const steerNode = new THREE.Group(); steerNode.position.set(sx * L.wx, L.wy - L.rest + 0.08, sz * L.wz); group.add(steerNode);
      const spin = new THREE.Group(); steerNode.add(spin);
      const tyre = new THREE.Mesh(new THREE.CylinderGeometry(L.wheelR, L.wheelR, 0.62, 14).rotateZ(Math.PI / 2), dark); tyre.castShadow = true;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.66, 8).rotateZ(Math.PI / 2), paint);
      spin.add(tyre, hub, new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.16, 0.5), paint));
      wheels.push({ steerNode, spin, front: sz > 0, sx, sz });
    }
    // the same machine can also be a road roller: its own bodywork and two drums, hidden until chosen
    const loaderVis = [...group.children], rollerVis = [];
    const rb = (mat, sx, sy, sz, x, y, z) => { const m = box(mat, sx, sy, sz, x, y, z, group); m.visible = false; rollerVis.push(m); return m; };
    rb(paint, 1.9, 1.0, 2.6, 0, 0.35, -0.75); rb(dark, 2.0, 0.45, 0.5, 0, 0.05, -2.5); rb(steel, 0.5, 0.45, 0.3, 0, 0.15, -2.75);
    rb(glass, 1.5, 1.15, 1.3, 0, 1.4, -0.55); rb(paint, 1.65, 0.14, 1.5, 0, 2.05, -0.55); rb(dark, 0.16, 0.8, 0.16, 0.65, 1.2, -1.8);
    rb(paint, 0.24, 0.5, 2.3, 1.48, -0.1, 1.45); rb(paint, 0.24, 0.5, 2.3, -1.48, -0.1, 1.45); rb(paint, 3.2, 0.34, 0.34, 0, 0.12, 0.5);
    const drums = [[2.7, 1.7], [2.3, -1.5]].map(([w, z]) => {
      const d = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, w, 20).rotateZ(Math.PI / 2), steel);
      d.position.set(0, -0.56, z); d.castShadow = true; d.visible = false; group.add(d); rollerVis.push(d);
      const mark = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.12, 0.4), dark); mark.position.y = 0.81; d.add(mark);
      return d;
    });
    // ... or a dump truck: cab at the front, a tipping bed behind
    const truckVis = wheels.map((w) => w.steerNode);
    const tb = (mat, sx, sy, sz, x, y, z) => { const m = box(mat, sx, sy, sz, x, y, z, group); m.visible = false; truckVis.push(m); return m; };
    tb(dark, 1.7, 0.35, 5.6, 0, -0.2, -0.4); tb(paint, 2.2, 1.5, 1.5, 0, 0.7, 2.05); tb(glass, 2.0, 0.75, 0.1, 0, 1.0, 2.81);
    tb(paint, 2.25, 0.12, 1.55, 0, 1.5, 2.05); tb(dark, 2.3, 0.3, 0.25, 0, -0.1, 2.9); tb(dark, 0.14, 1.1, 0.14, 1.0, 1.55, 1.25);
    const bedPivot = new THREE.Group(); bedPivot.position.set(0, 0.2, -3.05); bedPivot.visible = false; group.add(bedPivot); truckVis.push(bedPivot);
    box(steel, 2.5, 0.12, 4.4, 0, 0, 2.2, bedPivot); box(paint, 0.1, 1.1, 4.4, 1.25, 0.55, 2.2, bedPivot); box(paint, 0.1, 1.1, 4.4, -1.25, 0.55, 2.2, bedPivot);
    box(paint, 2.5, 1.35, 0.12, 0, 0.67, 4.4, bedPivot);
    const bedHeap = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), lam(0x8a6238, true)); bedHeap.position.set(0, 0.12, 2.2); bedHeap.visible = false; bedHeap.castShadow = true; bedPivot.add(bedHeap);
    const decor = buildDecor(group);
    return { slot, paint, bedPivot, bedHeap, bed: 0, group, armPivot, bucketPivot, bucketParts, bucketColliders, heap, body, wheels, arm: -0.5, tilt: 0.1, steer: 0, speed: 0, load: 0, loadG: 0, gold: 0, sAu: 0, sPlot: -1, blocked: "", roll: 0, srcX: 0, srcZ: 0, srcV: 0,
      kind: "loader", vis: { loader: loaderVis, roller: rollerVis, truck: truckVis }, drums, decor, look: { ...DEFAULT_LOOK } };
  }
  function setKind(ld, kind) {
    if (!KINDS[kind] || ld.kind === kind) return;
    ld.kind = kind;
    for (const k in ld.vis) for (const m of ld.vis[k]) m.visible = false;      // wheels belong to two kinds, so hide all first
    for (const m of ld.vis[kind]) m.visible = true;
    for (const c of ld.bucketColliders) c.setEnabled(kind === "loader");
    showDecor(ld);
  }
  function disposeLoader(ld) { world.removeRigidBody(ld.body); scene.remove(ld.group); }

  const me = makeLoader(0, true);
  let myLook = { ...DEFAULT_LOOK };
  try { myLook = cleanLook(JSON.parse(localStorage.getItem("jobsite-look") || "null")); } catch {}
  applyLook(me, myLook);
  // (the vehicle you drove last is restored once the shop state says you own it: see main.js)
  const chassis = me.body;
  const vehicle = world.createVehicleController(chassis);
  vehicle.indexUpAxis = 1;
  vehicle.setIndexForwardAxis = 2;
  me.wheels.forEach((w, i) => {
    vehicle.addWheel({ x: w.sx * L.wx, y: L.wy, z: w.sz * L.wz }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, L.rest, L.wheelR);
    vehicle.setWheelSuspensionStiffness(i, 26);
    vehicle.setWheelSuspensionCompression(i, 3.2);
    vehicle.setWheelSuspensionRelaxation(i, 4.2);
    vehicle.setWheelMaxSuspensionTravel(i, 0.4);
    vehicle.setWheelMaxSuspensionForce(i, L.mass * 40);
    vehicle.setWheelFrictionSlip(i, L.slip);
    vehicle.setWheelSideFrictionStiffness(i, 1.0);
  });
  const notChassis = (c) => { const p = c.parent(); return !p || p.handle !== chassis.handle; };

  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
  const _bpq = new THREE.Quaternion(), _bpt = new THREE.Vector3();
  function bodyPoint(body, local, out) {
    const t = body.translation(), r = body.rotation();
    return out.copy(local).applyQuaternion(_bpq.set(r.x, r.y, r.z, r.w)).add(_bpt.set(t.x, t.y, t.z));
  }
  function heading() { const r = chassis.rotation(); return Math.atan2(2 * (r.x * r.z + r.w * r.y), 1 - 2 * (r.x * r.x + r.y * r.y)); }

  function poseBucket(ld) {
    ld.armPivot.rotation.x = -ld.arm;
    ld.bucketPivot.rotation.x = ld.arm - ld.tilt;       // stays level as the arms rise, like a real loader linkage
    ld.armPivot.updateMatrix(); ld.bucketPivot.updateMatrix();
    for (let i = 0; i < ld.bucketParts.length; i++) {
      ld.bucketParts[i].updateMatrix();
      _m.multiplyMatrices(ld.armPivot.matrix, ld.bucketPivot.matrix).multiply(ld.bucketParts[i].matrix).decompose(_p, _q, _s);
      ld.bucketColliders[i].setTranslationWrtParent({ x: _p.x, y: _p.y, z: _p.z });
      ld.bucketColliders[i].setRotationWrtParent({ x: _q.x, y: _q.y, z: _q.z, w: _q.w });
    }
    ld.bedPivot.rotation.x = -(ld.bed || 0);
    const fb = (ld.load || 0) / KINDS.truck.cap;
    ld.bedHeap.visible = ld.kind === "truck" && fb > 0.03;
    if (ld.bedHeap.visible) { ld.bedHeap.scale.set(1.15, 0.15 + 0.8 * fb, 1.95); ld.bedHeap.material.color.copy(ld.loadG > ld.load * 0.5 ? T.colors.gravel : T.colors.loose); }
    const f = ld.load / L.capacity;
    ld.heap.visible = ld.kind === "loader" && f > 0.03;
    if (ld.heap.visible) { ld.heap.scale.set(1.35, 0.2 + 0.95 * f, 0.45 + 0.25 * f); ld.heap.material.color.copy(ld.loadG > ld.load * 0.5 ? T.colors.gravel : T.colors.loose); }
  }

  // world matrix of my bucket (origin at the back of the floor, z out to the lip, y up through the floor)
  const _bw = new THREE.Matrix4(), _bi = new THREE.Matrix4(), _cq = new THREE.Quaternion(), _cp = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1),
    _up = new THREE.Vector3(), _back = new THREE.Vector3(), _rp = new THREE.Vector3();
  function bucketFrame() {
    const t = chassis.translation(), r = chassis.rotation();
    _bw.compose(_cp.set(t.x, t.y, t.z), _cq.set(r.x, r.y, r.z, r.w), _one).multiply(me.armPivot.matrix).multiply(me.bucketPivot.matrix);
    _bi.copy(_bw).invert();
    _up.setFromMatrixColumn(_bw, 1); _back.setFromMatrixColumn(_bw, 2).negate();
  }
  // Scoop assist: a rock sitting just ahead of the bucket lip while the loader drives into it is
  // nudged up and back so it slides in, instead of being bulldozed along the ground forever.
  function scoopAssist(speed) {
    if (!L.assist || speed < 0.4 || me.tilt < -0.2 || me.tilt > 0.5) return;
    for (const k of props) {
      if (!k.active || k.type !== "rock" || k.r > 1.0) continue;
      const p = k.body.translation();
      _rp.set(p.x, p.y, p.z).applyMatrix4(_bi);
      if (Math.abs(_rp.x) > 1.4 || _rp.z < 0.75 || _rp.z > 1.5 + k.r || _rp.y < -0.3 || _rp.y > k.r + 0.45) continue;
      const m = k.body.mass() * DT;
      k.body.applyImpulse({ x: (_up.x * 10 + _back.x * 6) * m, y: (_up.y * 10 + _back.y * 6) * m, z: (_up.z * 10 + _back.z * 6) * m }, true);
    }
  }

  // ---------- falling dirt ----------
  // Dumped dirt leaves the bucket as clods that fall and only become ground where they land.
  const PMAX = 900, PVOL = 0.012;
  const parts = { n: 0, x: new Float32Array(PMAX * 3), v: new Float32Array(PMAX * 3), vol: new Float32Array(PMAX), g: new Float32Array(PMAX), au: new Float32Array(PMAX), s: new Float32Array(PMAX) };
  const partMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.17, 0), lam(0xffffff, true), PMAX);
  partMesh.count = 0; partMesh.frustumCulled = false; partMesh.castShadow = true; scene.add(partMesh);
  // au: grams of gold in it
  function splat(x, z, vol, gvol = 0, au = 0) {
    const fx = (x + HALF) / CELL, fz = (z + HALF) / CELL, xi = Math.floor(fx), zi = Math.floor(fz), tx = fx - xi, tz = fz - zi, v = vol / (CELL * CELL), gv = gvol / (CELL * CELL);
    const put = (ax, az, w) => T.addHeight(ax, az, v * w, true, gv * w, au * w);
    put(xi, zi, (1 - tx) * (1 - tz)); put(xi + 1, zi, tx * (1 - tz)); put(xi, zi + 1, (1 - tx) * tz); put(xi + 1, zi + 1, tx * tz);
    T.touch(xi, zi);
  }
  // gvol is the part of the clod that is gravel (with vol 0 it only picks the colour)
  function spawnDirt(px, py, pz, vx, vy, vz, vol, gvol = 0, au = 0) {
    if (parts.n >= PMAX) { if (vol) splat(px, pz, vol, gvol, au); return; }
    const i = parts.n++, o = i * 3;
    parts.x[o] = px; parts.x[o + 1] = py; parts.x[o + 2] = pz; parts.v[o] = vx; parts.v[o + 1] = vy; parts.v[o + 2] = vz;
    parts.vol[i] = vol; parts.g[i] = gvol; parts.au[i] = au; parts.s[i] = 0.7 + Math.random() * 0.9;
  }
  // where the dirt leaves the bucket (world), for the hopper funnel and the "tip now" prompt
  const _lip = new THREE.Vector3();
  function bucketLip() { return _lip.set(0, 0.12, 1.1).applyMatrix4(_bw); }
  // vol 0 makes clods that are only for show (another player's dirt: their own game moves the ground)
  const _pv = new THREE.Vector3(), _pd = new THREE.Vector3();
  function pourFrom(matrix, vel, vol, gvol = 0, au = 0) {
    _pv.set((Math.random() - 0.5) * 2.6, 0.12, 0.85 + Math.random() * 0.45).applyMatrix4(matrix);
    _pd.setFromMatrixColumn(matrix, 2).multiplyScalar(1 + Math.random() * 0.8);
    spawnDirt(_pv.x, _pv.y, _pv.z, vel.x + _pd.x + (Math.random() - 0.5) * 0.5, vel.y + _pd.y, vel.z + _pd.z + (Math.random() - 0.5) * 0.5, vol, gvol, au);
  }
  // clods land in truck beds; catchers are hooks the factory will add more of (hoppers, bins)
  const catchers = [], pendingLoad = new Map();
  const _tw = new THREE.Matrix4(), _tv = new THREE.Vector3(), _tf = new THREE.Vector3();
  function truckPose(ld, out) { const t = ld.body.translation(), r = ld.body.rotation(); return out.compose(_cp.set(t.x, t.y, t.z), _cq.set(r.x, r.y, r.z, r.w), _one); }
  function prepCatch() {
    catchers.length = 0;
    const add = (ld, who) => { if (ld.kind !== "truck" || (ld.bed || 0) > 0.3) return; catchers.push({ inv: truckPose(ld, new THREE.Matrix4()).invert(), who }); };
    if (me.load < KINDS.truck.cap - 0.01) add(me, 0);
    for (const pr of ctx.net.peers.values()) if (pr.seen) add(pr.loader, pr.id);
  }
  function updateDirt() {
    prepCatch();
    for (let i = parts.n - 1; i >= 0; i--) {
      const o = i * 3, x = parts.x, v = parts.v;
      v[o + 1] -= 9.81 * DT;
      x[o] += v[o] * DT; x[o + 1] += v[o + 1] * DT; x[o + 2] += v[o + 2] * DT;
      let caught = false;
      if (v[o + 1] < 0) {
        for (const c of catchers) {
          _rp.set(x[o], x[o + 1], x[o + 2]).applyMatrix4(c.inv);
          if (Math.abs(_rp.x) < 1.2 && _rp.z > -3.0 && _rp.z < 1.3 && _rp.y > -0.3 && _rp.y < 2.4) {
            caught = true;
            if (parts.vol[i] > 0) {
              if (c.who === 0) addLoad(parts.vol[i], parts.g[i], parts.au[i]);
              else { const pl = pendingLoad.get(c.who) || [0, 0, 0]; pl[0] += parts.vol[i]; pl[1] += parts.g[i]; pl[2] += parts.au[i]; pendingLoad.set(c.who, pl); }
            }
            break;
          }
        }
        if (!caught && ctx.factory) {                                   // sluice hoppers, belt tails
          const f = ctx.factory.catchAt(x[o], x[o + 1], x[o + 2]);
          if (f) { caught = true; if (parts.vol[i] > 0) f(parts.vol[i], parts.g[i], parts.au[i]); }
        }
      }
      if (!caught) {
        if (x[o + 1] > T.heightAt(x[o], x[o + 2]) + 0.05) continue;
        if (parts.vol[i] > 0) splat(x[o], x[o + 2], parts.vol[i], parts.g[i], parts.au[i]);
      }
      const l = --parts.n, lo = l * 3;                               // remove by moving the last clod into this slot
      x[o] = x[lo]; x[o + 1] = x[lo + 1]; x[o + 2] = x[lo + 2]; v[o] = v[lo]; v[o + 1] = v[lo + 1]; v[o + 2] = v[lo + 2];
      parts.vol[i] = parts.vol[l]; parts.g[i] = parts.g[l]; parts.au[i] = parts.au[l]; parts.s[i] = parts.s[l];
    }
  }
  let pourAcc = 0, pourG = 0, pourAu = 0;
  // Put a volume of dirt on the ground under a point of the bucket (lz metres out from its back), spread across its width.
  function deposit(vol, lz, gvol = 0, au = 0) {
    for (const lx of [-1.1, -0.37, 0.37, 1.1]) {
      _rp.set(lx, 0, lz).applyMatrix4(_bw);
      splat(_rp.x, _rp.z, vol / 4, gvol / 4, au / 4);
    }
  }
  // take `out` m3 out of a load, with its share of gravel and gold
  function unload(ld, out) {
    const f = ld.load > 0 ? Math.min(1, out / ld.load) : 1, g = ld.loadG * f, au = ld.gold * f;
    ld.load -= out; ld.loadG = Math.max(0, ld.loadG - g); ld.gold = Math.max(0, ld.gold - au); ld.sAu = Math.max(0, (ld.sAu || 0) * (1 - f));   // test-sample gold just goes
    if (ld.load < 1e-3) { ld.load = 0; ld.loadG = 0; ld.gold = 0; ld.sAu = 0; ld.sPlot = -1; ld.srcX = ld.srcZ = ld.srcV = 0; }
    return [g, au];
  }

  // Digging: ground that pokes up through the bucket floor is cut away. It fills the bucket first;
  // once the bucket is full the rest is shoved ahead of the lip like a bulldozer.
  const _bp = new THREE.Vector3();
  function digStep() {
    const input = ctx.input, P = _bp.setFromMatrixPosition(_bw);
    let cut = 0, cutFirm = 0, cutG = 0, cutAu = 0;
    // firm ground only gives way to a moving blade or a bucket being pushed down: a stalled loader doesn't sink a pit
    const bite = Math.max(clamp(Math.abs(me.speed) / 1.2, 0, 1), input.arm < 0 ? 1 : 0);
    // whose ground is this? a rival's plot (or an unleased one with no test samples left) can't be dug, and gold
    // scooped from an unleased plot only shows its grade: it can't be kept
    const mode = ctx.plots ? ctx.plots.digMode(P.x, P.z) : "own";
    me.blocked = mode === "rival" || mode === "spent" ? mode : "";
    // ground you may not dig: the bucket can't cut it, so it would be a wall in front of the loader. Lift it clear.
    if (me.blocked && P.y - T.heightAt(P.x, P.z) < 0.6) me.arm = Math.min(L.armMax, me.arm + 0.9 * DT);
    if (!me.blocked && me.tilt > -0.1 && _up.y > 0.35 && P.y - T.heightAt(P.x, P.z) < 3) {      // a bucket tipped to dump doesn't cut
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const [lx, lz] of [[-1.5, -0.15], [1.5, -0.15], [-1.5, 1.4], [1.5, 1.4]]) {
        _rp.set(lx, 0, lz).applyMatrix4(_bw);
        x0 = Math.min(x0, _rp.x); x1 = Math.max(x1, _rp.x); z0 = Math.min(z0, _rp.z); z1 = Math.max(z1, _rp.z);
      }
      const xa = Math.ceil((x0 + HALF) / CELL), xb = Math.floor((x1 + HALF) / CELL), za = Math.ceil((z0 + HALF) / CELL), zb = Math.floor((z1 + HALF) / CELL);
      for (let xi = xa; xi <= xb; xi++) for (let zi = za; zi <= zb; zi++) {
        if (xi < 1 || zi < 1 || xi >= G || zi >= G) continue;
        const wx = xi * CELL - HALF, wz = zi * CELL - HALF;
        const top = P.y - (_up.x * (wx - P.x) + _up.z * (wz - P.z)) / _up.y;        // height of the bucket floor above this spot
        _rp.set(wx, top, wz).applyMatrix4(_bi);
        if (Math.abs(_rp.x) > 1.5 || _rp.z < -0.15 || _rp.z > 1.4) continue;
        const i = zi + xi * W, over = heights[i] - (top - 0.05);
        if (over <= 0.02) continue;
        // loose dirt scoops up fast; firm ground is shaved a little at a time, so the bucket can't bury itself
        const soft = Math.min(over, Math.max(0, heights[i] - firm[i]), L.looseRate * DT);
        const hard = !rockA[i] && heights[i] - soft - firm[i] < 1e-3 ? Math.min(over - soft, L.firmRate * bite * DT) : 0;
        cut -= T.addHeight(xi, zi, -(soft + hard)) * CELL * CELL; cutG += T.lastG * CELL * CELL; cutAu += T.lastGold; cutFirm += hard * CELL * CELL; T.touch(xi, zi);
      }
    }
    me.cut = cut;
    if (cut > 0) {
      const take = Math.min(cut, L.capacity - me.load), takeG = (cutG * take) / cut, takeAu = (cutAu * take) / cut;
      me.load += take; me.loadG += takeG;
      if (mode === "sample") { me.sAu += takeAu; me.sPlot = ctx.plots.plotIdAt(P.x, P.z); } else me.gold += takeAu;
      me.srcX += P.x * take; me.srcZ += P.z * take; me.srcV += take;           // where this bucketful came from (for test pans)
      if (cut - take > 1e-4) deposit(cut - take, 2.1, cutG - takeG, cutAu - takeAu);
      const v = chassis.linvel(), sp = Math.hypot(v.x, v.z);                          // moving dirt is hard work: it slows the loader
      if (sp > 0.05) { const j = Math.min(L.loadDrag * take + L.pushDrag * (cut - take) + L.firmDrag * cutFirm, L.mass * sp * 0.3) / sp; chassis.applyImpulse({ x: -v.x * j, y: 0, z: -v.z * j }, true); }
    }
    if (me.tilt < -0.12 && me.load > 0) {                                             // dirt starts sliding out as soon as the bucket tips forward
      const out = Math.min(me.load, L.pour * DT * clamp((-0.12 - me.tilt) / 0.45, 0.25, 1));
      const [g, au] = unload(me, out);
      pourAcc += out; pourG += g; pourAu += au;
      const v = chassis.linvel();
      // over (or near) a hopper: the funnel takes it all; you still see the dirt fall (show-only clods)
      const lip = bucketLip(), hop = ctx.factory && ctx.factory.funnelAt(lip.x, lip.y, lip.z);
      if (hop) { ctx.factory.feed(hop, pourAcc, pourG, pourAu); pourFrom(_bw, v, 0); pourAcc = pourG = pourAu = 0; }
      while (pourAcc >= PVOL || (me.load === 0 && pourAcc > 1e-5)) { const vol = Math.min(PVOL, pourAcc), f = vol / pourAcc; pourFrom(_bw, v, vol, pourG * f, pourAu * f); pourAcc -= vol; pourG -= pourG * f; pourAu -= pourAu * f; }
    }
  }

  // Grip: steep slopes and mud make the tyres slide. Mud also drags.
  const V = { grip: 1 };
  function groundStep() {
    const t = chassis.translation(), mud = T.mudAt(t.x, t.z), slope = T.slopeAt(t.x, t.z);
    const deep = mud * smooth(0.35, 0.85, (ctx.waterAt ? ctx.waterAt(t.x, t.z) : -9) - T.heightAt(t.x, t.z));    // down in the creek bed, under the water: very sticky
    const m1 = Math.min(1, mud), bog = Math.max(0, mud - 1);            // mud above 1 is swamp: it all but stops a loader
    const wet = smooth(-0.3, 0.4, (ctx.waterAt ? ctx.waterAt(t.x, t.z) : -9) - T.heightAt(t.x, t.z));   // in or at the edge of the creek
    // creek banks: tyres bite on the wet gravel, so a loader can always climb back out of the bed
    const steep = (0.88 - 0.4 * wet) * smooth(0.42, 0.63, slope);
    V.grip = (1 - steep) * (1 - 0.5 * m1 - 0.12 * deep) * (1 - 0.55 * bog);
    for (let i = 0; i < 4; i++) vehicle.setWheelFrictionSlip(i, L.slip * V.grip);
    if (mud > 0.05) {
      const v = chassis.linvel(), j = Math.min(0.5, (4500 * m1 + 5000 * deep + 70000 * bog) * (me.kind === "truck" ? 1 + me.load / 6 : 1) * DT / L.mass) * L.mass;   // a loaded truck sinks
      chassis.applyImpulse({ x: -v.x * j, y: 0, z: -v.z * j }, true);
    }
  }

  // Road roller: any rock that gets under the front drum is crushed into a patch of gravel.
  const crushed = [];
  function markCrushed(idx) {
    if (crushed.includes(idx)) return false;
    crushed.push(idx);
    const p = props[idx];
    if (p && p.active) { p.active = false; p.body.setEnabled(false); p.mesh.visible = false; if (ctx.winch && ctx.winch.state.on && ctx.winch.state.kind === 1 && ctx.winch.state.ref === idx) ctx.winch.hookOff(); }
    return true;
  }
  // Called by whoever crushed it: the rock becomes a heap of loose gravel you can scoop, carry and spread.
  function layGravel(idx, x, z, size) {
    if (!markCrushed(idx)) return;
    const vol = 3 + size * 3, n = 30;
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * (1.2 + size);
      splat(x + Math.cos(a) * d, z + Math.sin(a) * d, vol / n, vol / n);
    }
    for (let k = 0; k < 24; k++) spawnDirt(x + (Math.random() - 0.5) * 2, T.heightAt(x, z) + 0.8, z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 6, 3 + Math.random() * 3, (Math.random() - 0.5) * 6, 0, 1);
  }
  const _ci = new THREE.Matrix4(), _bwr = new THREE.Matrix4();
  function rollStep(speed) {
    if (Math.abs(speed) < 0.3) return;
    const t = chassis.translation(), r = chassis.rotation(), net = ctx.net;
    _bwr.compose(_cp.set(t.x, t.y, t.z), _cq.set(r.x, r.y, r.z, r.w), _one);
    _ci.copy(_bwr).invert();
    for (const k of props) {
      if (!k.active || k.type !== "rock" || (net.online && k.owner !== net.id && k.owner !== 0)) continue;
      const p = k.body.translation();
      if (Math.abs(p.x - t.x) > 6 || Math.abs(p.z - t.z) > 6) { k.squash = 0; continue; }
      _rp.set(p.x, p.y, p.z).applyMatrix4(_ci);
      const under = Math.abs(_rp.x) < 1.5 + k.r * 0.4 && _rp.y < 0.6 && ((_rp.z > 0.4 && _rp.z < 2.8 + k.r) || (_rp.z < -0.4 && _rp.z > -2.6 - k.r));
      k.squash = under ? (k.squash || 0) + DT : 0;
      if (k.squash > 0.22) { k.squash = 0; layGravel(k.index, p.x, p.z, k.r); }
    }
    // the drums also flatten loose ground: bumps are pressed down into the hollows beside them,
    // and what they roll over is packed firm (it stops slumping)
    const k = Math.min(1, Math.abs(speed) / 2) * 5 * DT;
    for (const [dz, hw] of [[1.7, 1.35], [-1.5, 1.15]]) flattenUnder(hw, dz, k);
  }
  const _fl = [];
  function flattenUnder(hw, dz, k) {
    _fl.length = 0;
    let sum = 0;
    for (let lx = -hw + 0.25; lx < hw; lx += CELL) for (let lz = dz - 0.5; lz <= dz + 0.5; lz += CELL) {
      _rp.set(lx, 0, lz).applyMatrix4(_bwr);
      const xi = Math.round((_rp.x + HALF) / CELL), zi = Math.round((_rp.z + HALF) / CELL);
      if (xi < 1 || zi < 1 || xi >= G || zi >= G) continue;
      const i = zi + xi * W;
      if (_fl.includes(i)) continue;
      _fl.push(i); sum += heights[i];
    }
    if (_fl.length < 4) return;
    const mean = sum / _fl.length;
    let down = 0, upWant = 0;
    for (const i of _fl) { const d = heights[i] - mean; if (d > 0) down += Math.min(d * k, Math.max(0, heights[i] - firm[i])); else upWant += -d * k; }
    const scale = upWant > 1e-6 ? Math.min(1, down / upWant) : 0, upGot = upWant * scale, take = upGot / Math.max(down, 1e-9);
    let gRem = 0, auRem = 0;
    for (const i of _fl) {
      const d = heights[i] - mean;
      if (d > 0) { const c = Math.min(d * k, Math.max(0, heights[i] - firm[i])) * take; if (c > 1e-5) { T.addHeight(Math.floor(i / W), i % W, -c); gRem += T.lastG; auRem += T.lastGold; } }
    }
    const gShare = upGot > 1e-6 ? gRem / upGot : 0;          // the part of what was pressed down that was gravel
    for (const i of _fl) {
      const xi = Math.floor(i / W), zi = i % W, d = heights[i] - mean;
      if (d < 0 && scale > 0) { const a = -d * k * scale; T.addHeight(xi, zi, a, true, a * gShare, upGot > 1e-6 ? auRem * a / upGot : 0); }
      if (loose[i] && Math.abs(heights[i] - mean) < 0.06) firm[i] = Math.max(firm[i], heights[i] - 0.02);       // packed once it is level
      if (Math.abs(heights[i] - mean) < 0.06 && pack[i] < 1) {                                             // and each pass packs it harder
        pack[i] = Math.min(1, pack[i] + (k / (5 * DT)) * ctx.CFG.PACK.perSecond * DT); T.netP.add(i);
        T.saveDirty.add(Math.min(Math.floor(xi / T.CH), T.NC - 1) * T.NC + Math.min(Math.floor(zi / T.CH), T.NC - 1));
        if (T.overlay.mode === "pack") T.markDirty(xi, zi);
      }
    }
  }

  // ---------- the dump truck ----------
  function truckPour(ld, vol, gvol, vel, au = 0) {
    truckPose(ld, _tw);
    _tv.set((Math.random() - 0.5) * 2.2, 0.3 + Math.random() * 0.5, -3.2).applyMatrix4(_tw);
    _tf.setFromMatrixColumn(_tw, 2).multiplyScalar(-(1.0 + Math.random()));
    spawnDirt(_tv.x, _tv.y, _tv.z, vel.x + _tf.x, vel.y - 0.4, vel.z + _tf.z, vol, gvol, au);
  }
  function addLoad(v, g, au = 0) {
    const cap = KINDS.truck.cap, take = Math.min(v, cap - me.load);
    if (take <= 0) return;
    me.load += take; me.loadG += (g * take) / v; me.gold += (au * take) / v;
  }
  function truckStep() {
    me.bed = clamp((me.bed || 0) - ctx.input.tilt * 0.55 * DT, 0, 0.95);
    if (me.bed > 0.45 && me.load > 0) {
      const out = Math.min(me.load, 3.4 * DT * clamp((me.bed - 0.45) / 0.3, 0.3, 1));
      const [g, au] = unload(me, out);
      pourAcc += out; pourG += g; pourAu += au;
      const v = chassis.linvel(), step = PVOL * 1.5;
      while (pourAcc >= step || (me.load === 0 && pourAcc > 1e-5)) { const vol = Math.min(step, pourAcc), f = vol / pourAcc; truckPour(me, vol, pourG * f, v, pourAu * f); pourAcc -= vol; pourG -= pourG * f; pourAu -= pourAu * f; }
    }
  }

  // ---------- driving ----------
  function driveStep() {
    const input = ctx.input, KV = KINDS[me.kind], isLoader = me.kind === "loader";
    if (isLoader) {
      me.arm = clamp(me.arm + input.arm * 0.55 * DT, L.armMin, L.armMax);
      me.tilt = clamp(me.tilt + input.tilt * 1.5 * DT, L.tiltMin, L.tiltMax);
    }
    poseBucket(me);
    bucketFrame();
    const speed = me.speed = vehicle.currentVehicleSpeed();
    if (isLoader) { scoopAssist(speed); digStep(); } else if (me.kind === "roller") rollStep(speed); else truckStep();
    groundStep();
    const against = input.fwd !== 0 && Math.sign(input.fwd) !== Math.sign(speed) && Math.abs(speed) > 1.2;
    const top = input.fwd > 0 ? KV.maxSpeed : KV.reverseSpeed;
    const heavy = me.kind === "truck" ? 1 / (1 + (0.6 * me.load) / KV.cap) : 1;          // a full truck is slow uphill
    const force = input.fwd !== 0 && !against && !input.brake ? input.fwd * KV.engine * heavy * clamp(1.15 - Math.abs(speed) / top, 0, 1) : 0;
    const brake = input.brake || against ? L.brake : input.fwd === 0 ? L.idleBrake : 0;
    const steerTarget = input.turn * KV.steer * lerp(1, 0.55, clamp(Math.abs(speed) / L.maxSpeed, 0, 1));
    me.steer += clamp(steerTarget - me.steer, -2.2 * DT, 2.2 * DT);
    for (let i = 0; i < 4; i++) {
      vehicle.setWheelEngineForce(i, force);
      vehicle.setWheelBrake(i, brake);
      vehicle.setWheelSteering(i, me.wheels[i].front ? me.steer : 0);
    }
    vehicle.updateVehicle(DT, undefined, undefined, notChassis);
  }
  // Parking brake: stopped with Space held, the loader digs its tyres in and holds against a heavy
  // pull (the wheel brakes alone give way around 25 kN). Mud and slopes weaken it.
  function parkStep() {
    const input = ctx.input;
    if (!input.brake || input.fwd !== 0) return;
    const v = chassis.linvel(), sp = Math.hypot(v.x, v.z);
    if (sp > 1.5 || sp < 1e-4) return;
    const j = Math.min(L.mass * sp, L.park * V.grip * DT) / sp;
    chassis.applyImpulse({ x: -v.x * j, y: 0, z: -v.z * j }, true);
  }
  function placeLoader(x, z, yaw) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    T.ensureColliders(x, z, 20);
    chassis.setTranslation({ x, y: T.heightAt(x, z) + 2.2, z }, true);
    chassis.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    chassis.setLinvel({ x: 0, y: 0, z: 0 }, true);
    chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }
  // R: back on your wheels at the nearest dry, gentle spot (out of the creek, off a dug pit)
  function resetLoader() {
    const t = chassis.translation();
    if (ctx.winch) ctx.winch.hookOff();
    const ok = (x, z) => Math.abs(x) < T.HALF - 8 && Math.abs(z) < T.HALF - 8 && T.slopeAt(x, z) < 0.3 && (ctx.waterAt ? ctx.waterAt(x, z) : -99) < T.heightAt(x, z) - 0.3;
    let best = { x: clamp(t.x, -T.HALF + 8, T.HALF - 8), z: clamp(t.z, -T.HALF + 8, T.HALF - 8) };
    search: for (let r = 0; r <= 60; r += 3) for (let a = 0; a < 16; a++) {
      const x = t.x + Math.cos((a / 16) * Math.PI * 2) * r, z = t.z + Math.sin((a / 16) * Math.PI * 2) * r;
      if (ok(x, z)) { best = { x, z }; break search; }
    }
    placeLoader(best.x, best.z, heading());
    if (ctx.hud) ctx.hud.showBanner("<b>Back on your wheels</b>Moved to the nearest dry, flat spot.", 2200);
  }
  // the loader is yours from the start; the roller and dump truck are bought in the shop. Switch when nearly stopped.
  const owned = (k) => k === "loader" || (ctx.factory && ctx.factory.has(k));
  function nextKind() {
    const i = KIND_ORDER.indexOf(me.kind);
    for (let n = 1; n < KIND_ORDER.length; n++) { const k = KIND_ORDER[(i + n) % KIND_ORDER.length]; if (owned(k)) return k; }
    return null;
  }
  const KIND_TIPS = { loader: "Bucket and winch.", roller: "Drive over rocks to crush them, and over loose ground to flatten and pack it. No bucket, same winch.",
    truck: "Carries 18 m³. Raise the bed with → to pour it out the back, lower it with ←. Fill up from a friend's loader." };
  function switchVehicle() {
    if (Math.abs(me.speed) > 2) return;
    const next = nextKind();
    if (!next) return ctx.hud.showBanner("<b>Just the loader for now</b>Buy a dump truck or a road roller in the shop (build mode, B).", 3500);
    if (me.load > 0) { if (me.kind === "loader") deposit(me.load, 1.6, me.loadG, me.gold); else { const t = chassis.translation(); splat(t.x, t.z, me.load, me.loadG, me.gold); } unload(me, me.load); }
    me.bed = 0;
    setKind(me, next);
    try { localStorage.setItem("paydirt-kind", next); } catch {}
    ctx.hud.showBanner(`<b>${KINDS[next].name[0].toUpperCase() + KINDS[next].name.slice(1)}</b>${KIND_TIPS[next]}`, 4500);
  }

  // ---------- drawing ----------
  function syncLoader(ld) {
    const t = ld.body.translation(), r = ld.body.rotation();
    ld.group.position.set(t.x, t.y, t.z); ld.group.quaternion.set(r.x, r.y, r.z, r.w);
  }
  function syncVehicles() {
    syncLoader(me);
    for (let i = 0; i < 4; i++) {
      const w = me.wheels[i];
      w.steerNode.position.y = L.wy - (vehicle.wheelSuspensionLength(i) ?? L.rest);
      w.steerNode.rotation.y = vehicle.wheelSteering(i) || 0;
      w.spin.rotation.x = vehicle.wheelRotation(i) || 0;
    }
    if (me.kind === "roller") for (const d of me.drums) d.rotation.x = (vehicle.wheelRotation(0) || 0) * (L.wheelR / 0.85);
    for (const peer of ctx.net.peers.values()) {
      syncLoader(peer.loader);
      for (const w of peer.loader.wheels) { w.steerNode.rotation.y = w.front ? peer.loader.steer : 0; w.spin.rotation.x = peer.loader.roll; }
      for (const d of peer.loader.drums) d.rotation.x = peer.loader.roll;
    }
    partMesh.count = parts.n;
    for (let i = 0; i < parts.n; i++) { const sc = parts.s[i]; partMesh.setMatrixAt(i, _m.makeScale(sc, sc, sc).setPosition(parts.x[i * 3], parts.x[i * 3 + 1], parts.x[i * 3 + 2])); }
    for (let i = 0; i < parts.n; i++) partMesh.setColorAt(i, parts.g[i] > parts.vol[i] * 0.5 ? T.colors.gravel : T.colors.loose);
    partMesh.instanceMatrix.needsUpdate = true; if (partMesh.instanceColor) partMesh.instanceColor.needsUpdate = true;
  }

  return Object.assign(V, {
    L, KINDS, KIND_ORDER, HOOK, COLORS, me, chassis, vehicle, bodyPoint, heading, poseBucket, makeLoader, setKind, disposeLoader,
    cleanLook, lookArr, applyLook, get myLook() { return myLook; }, driveStep, parkStep, updateDirt, placeLoader, resetLoader,
    switchVehicle, nextKind, bucketLip, addLoad, unload, pendingLoad, truckPour, pourFrom, spawnDirt, splat, crushed, markCrushed, layGravel, syncVehicles, parts,
  });
}
