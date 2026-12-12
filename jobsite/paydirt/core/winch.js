// The winch: a rope from the hook on the back of the vehicle to a prop, a fixed anchor or another player.
// It is a stiff spring that only pulls, capped at the winch's strength; Q shortens it, X lets it out.
import { clamp, lerp } from "./util.js";

export function installWinch(ctx) {
  const { THREE, scene, DT, T, V, props, anchors, lam } = ctx;
  const WINCH = { max: 35, tmax: 60000, reelIn: 2.5, payOut: 3.5, min: 2.5 };
  const TREE_PULL = 30000;
  const state = { on: false, kind: 0, ref: 0, local: new THREE.Vector3(), len: 0, T: 0, name: "" };
  const ZV = new THREE.Vector3();
  const _wa = new THREE.Vector3(), _wb = new THREE.Vector3(), _wd = new THREE.Vector3(), _wv = new THREE.Vector3(), _wv2 = new THREE.Vector3(), _wl = new THREE.Vector3();
  const chassis = V.chassis, HOOK = V.HOOK, L = V.L, bodyPoint = V.bodyPoint;
  // kind 1 prop (ref index, local point), 2 fixed anchor (ref index), 3 player (ref id)
  function anchorPos(kind, ref, local, out) {
    if (kind === 1) { const p = props[ref]; return p && p.active ? bodyPoint(p.body, local, out) : null; }
    if (kind === 2) { const a = anchors[ref]; return a && !a.gone ? out.copy(a.pos) : null; }
    if (kind === 3) {
      if (ref === ctx.net.id) return bodyPoint(chassis, ZV, out);
      const pr = ctx.net.peers.get(ref);
      return pr && pr.seen ? bodyPoint(pr.loader.body, ZV, out) : null;
    }
    return null;
  }
  function pointVel(body, pt, out) {
    const v = body.linvel(), w = body.angvel(), c = body.translation();
    const rx = pt.x - c.x, ry = pt.y - c.y, rz = pt.z - c.z;
    return out.set(v.x + w.y * rz - w.z * ry, v.y + w.z * rx - w.x * rz, v.z + w.x * ry - w.y * rx);
  }
  // a friend who cut me loose can't be hooked again straight away
  const ropeCut = new Map(), noHookUntil = new Map(), CUT_IGNORE = 3000, CUT_BLOCK = 10000;
  function findTarget() {
    const A = bodyPoint(chassis, HOOK, _wa), h = V.heading(), bx = -Math.sin(h), bz = -Math.cos(h);
    let best = null, bestScore = Infinity;
    const consider = (kind, ref, local, pos, name) => {
      const dx = pos.x - A.x, dy = pos.y - A.y, dz = pos.z - A.z, dist = Math.hypot(dx, dy, dz), hd = Math.hypot(dx, dz);
      if (dist > WINCH.max || dist < 1.2 || hd < 0.5) return;
      const dot = (dx * bx + dz * bz) / hd;
      if (dot < 0.35) return;
      const score = dist * (1 + 3 * (1 - dot));          // whatever is most squarely behind wins over something just closer
      if (score < bestScore) { bestScore = score; best = { kind, ref, local: local ? local.clone() : new THREE.Vector3(), pos: pos.clone(), name, dist }; }
    };
    for (const p of props) {
      if (!p.active) continue;
      const q = p.body.translation();
      if (Math.abs(q.x - A.x) > WINCH.max + 6 || Math.abs(q.z - A.z) > WINCH.max + 6) continue;
      for (const lp of p.anchorsLocal) consider(1, p.index, lp, bodyPoint(p.body, lp, _wb), p.name);
    }
    anchors.forEach((a, i) => { if (!a.gone && Math.abs(a.pos.x - A.x) < WINCH.max + 2 && Math.abs(a.pos.z - A.z) < WINCH.max + 2) consider(2, i, null, a.pos, a.name); });
    for (const pr of ctx.net.peers.values()) if (pr.seen && !((noHookUntil.get(pr.id) || 0) > performance.now())) consider(3, pr.id, ZV, bodyPoint(pr.loader.body, ZV, _wb), pr.name + "'s loader");
    return best;
  }
  function hookOn(t) {
    Object.assign(state, { on: true, kind: t.kind, ref: t.ref, name: t.name, T: 0 });
    state.local.copy(t.local);
    state.len = Math.min(WINCH.max, t.dist + 0.3);
  }
  function hookOff() { state.on = false; state.T = 0; }
  function toggle() {
    if (state.on) return hookOff();
    const t = findTarget();
    if (t) hookOn(t);
  }
  // Cutting a friend's rope off your vehicle: my game stops feeling it at once, their game drops it when the
  // message arrives, and they can't hook me again for a few seconds.
  function hookedOnMe() {
    const now = performance.now(), out = [];
    for (const pr of ctx.net.peers.values()) if (pr.seen && pr.h && pr.h[0] === 3 && pr.h[1] === ctx.net.id && !((ropeCut.get(pr.id) || 0) > now)) out.push(pr);
    return out;
  }
  function cutWinches() {
    const list = hookedOnMe();
    if (!list.length) return false;
    for (const pr of list) { ropeCut.set(pr.id, performance.now() + CUT_IGNORE); ctx.net.send({ t: "to", to: pr.id, m: { t: "cut" } }); }
    ctx.hud.showBanner(`<b>Unhooked</b>${list.map((pr) => pr.name).join(" and ")}'s winch is off you.`, 2500);
    return true;
  }
  function onCut(from) {
    noHookUntil.set(from, performance.now() + CUT_BLOCK);
    if (state.on && state.kind === 3 && state.ref === from) { hookOff(); const pn = ctx.net.peers.get(from); ctx.hud.showBanner(`<b>${pn ? pn.name : "Your friend"} unhooked your winch</b>`, 2500); }
  }
  // one rope's pull, as a spring: k and c are scaled by the masses so it stays stable for a light log or a fixed tree
  function ropeTension(len, A, vA, B, vB, mEff) {
    _wd.subVectors(B, A);
    const d = _wd.length();
    if (d < 1e-4) return 0;
    _wd.divideScalar(d);
    const k = mEff * 25, c = mEff * 7, stretch = d - len;
    if (stretch <= 0) return 0;
    const vrel = (vB.x - vA.x) * _wd.x + (vB.y - vA.y) * _wd.y + (vB.z - vA.z) * _wd.z;
    return clamp(k * stretch + c * vrel, 0, WINCH.tmax);
  }
  // A rope to a fixed anchor set back from a hilltop bends over the edge: if the straight line runs into the
  // ground, pull towards the highest point it would cross instead (keeping the rope's full length).
  const _lip = new THREE.Vector3();
  function overTheLip(A, B) {
    let worst = 0, wt = 0;
    for (let k = 1; k < 16; k++) {
      const t = k / 16, x = lerp(A.x, B.x, t), z = lerp(A.z, B.z, t), over = T.heightAt(x, z) + 0.4 - lerp(A.y, B.y, t);
      if (over > worst) { worst = over; wt = t; }
    }
    if (worst <= 0) return B;
    const x = lerp(A.x, B.x, wt), z = lerp(A.z, B.z, wt);
    _lip.set(x, T.heightAt(x, z) + 0.4, z);
    const toLip = A.distanceTo(_lip), path = toLip + _lip.distanceTo(B);
    return _lip.sub(A).multiplyScalar(path / toLip).add(A);
  }
  function step() {
    const input = ctx.input, net = ctx.net;
    if (state.on) {
      let B = anchorPos(state.kind, state.ref, state.local, _wb);
      if (!B) hookOff();
      else {
        const A = bodyPoint(chassis, HOOK, _wa);
        if (state.kind === 2) B = overTheLip(A, B);
        if (input.reel > 0) state.len -= WINCH.reelIn * DT;
        else if (input.reel < 0) state.len += WINCH.payOut * DT;
        const prop = state.kind === 1 ? props[state.ref] : null, dyn = !!prop && prop.body.isDynamic();
        const mB = dyn ? prop.body.mass() : Infinity, mEff = mB === Infinity ? L.mass : (L.mass * mB) / (L.mass + mB);
        const d = A.distanceTo(B);
        state.len = clamp(Math.max(state.len, d - (WINCH.tmax / (mEff * 25)) * 1.1), WINCH.min, WINCH.max);   // a stalled winch doesn't store a huge stretch
        const vA = pointVel(chassis, A, _wv), vB = dyn ? pointVel(prop.body, B, _wv2) : _wv2.set(0, 0, 0);
        const tension = (state.T = ropeTension(state.len, A, vA, B, vB, mEff));
        // a tree pulled hard for a second comes down (TREE_PULL N; a stopped loader on its parking brake manages it)
        const an = state.kind === 2 ? anchors[state.ref] : null;
        if (an && an.tree !== undefined) {
          state.treePull = tension > TREE_PULL ? (state.treePull || 0) + DT : 0;
          if (state.treePull > 1) { state.treePull = 0; ctx.requestFell && ctx.requestFell(an.tree, A.x - B.x, A.z - B.z); }
        }
        if (tension > 0) {
          const J = tension * DT;
          chassis.applyImpulseAtPoint({ x: _wd.x * J, y: _wd.y * J, z: _wd.z * J }, { x: A.x, y: A.y, z: A.z }, true);
          if (dyn) prop.body.applyImpulseAtPoint({ x: -_wd.x * J, y: -_wd.y * J, z: -_wd.z * J }, { x: B.x, y: B.y, z: B.z }, true);
        }
      }
    }
    // other players' ropes hooked to me: my game pulls my vehicle towards their hook
    for (const pr of net.peers.values()) {
      const h = pr.h;
      if (!h || h[0] !== 3 || h[1] !== net.id || !pr.seen || (ropeCut.get(pr.id) || 0) > performance.now()) continue;
      const A = bodyPoint(pr.loader.body, HOOK, _wa), B = bodyPoint(chassis, ZV, _wb), vB = pointVel(chassis, B, _wv2);
      const tension = ropeTension(h[5], A, _wv.set(0, 0, 0), B, vB, L.mass * 0.5);
      if (tension > 0) { const J = tension * DT; chassis.applyImpulse({ x: -_wd.x * J, y: -_wd.y * J, z: -_wd.z * J }, true); }
    }
  }

  // ---------- drawing: up to four ropes of ten segments each, and a marker over the hook target ----------
  const ROPE_SEG = 10;
  const ropeMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 5), lam(0x1d2126), ROPE_SEG * 4);
  ropeMesh.frustumCulled = false; ropeMesh.count = 0; scene.add(ropeMesh);
  const marker = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.0, 12).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xffc928 }));
  marker.visible = false; scene.add(marker);
  const _ra = new THREE.Vector3(), _rb = new THREE.Vector3(), _r0 = new THREE.Vector3(), _r1 = new THREE.Vector3(), _ry = new THREE.Vector3(0, 1, 0), _rq = new THREE.Quaternion(), _rs = new THREE.Vector3(), _rsc = new THREE.Vector3(), _m = new THREE.Matrix4();
  function draw(target, running, now) {
    let n = 0;
    const rope = (A, B, len) => {
      const d = A.distanceTo(B), sag = Math.min(4, Math.max(0, len - d) * 0.5);
      for (let s = 0; s < ROPE_SEG; s++) {
        const t0 = s / ROPE_SEG, t1 = (s + 1) / ROPE_SEG;
        _r0.lerpVectors(A, B, t0); _r0.y -= sag * 4 * t0 * (1 - t0);
        _r1.lerpVectors(A, B, t1); _r1.y -= sag * 4 * t1 * (1 - t1);
        const l = _r0.distanceTo(_r1);
        _rq.setFromUnitVectors(_ry, _rs.subVectors(_r1, _r0).normalize());
        ropeMesh.setMatrixAt(n++, _m.compose(_rs.addVectors(_r0, _r1).multiplyScalar(0.5), _rq, _rsc.set(1, l, 1)));
      }
    };
    if (state.on) { const B = anchorPos(state.kind, state.ref, state.local, _rb); if (B) rope(bodyPoint(chassis, HOOK, _ra), B, state.len); }
    for (const pr of ctx.net.peers.values()) {
      const h = pr.h;
      if (!h || !pr.seen || n >= ROPE_SEG * 4) continue;
      const B = anchorPos(h[0], h[1], _wl.set(h[2], h[3], h[4]), _rb);
      if (B) rope(bodyPoint(pr.loader.body, HOOK, _ra), B, h[5]);
    }
    ropeMesh.count = n; ropeMesh.instanceMatrix.needsUpdate = true;
    marker.visible = !state.on && !!target && running;
    if (marker.visible) marker.position.set(target.pos.x, target.pos.y + 2.2 + Math.sin(now / 220) * 0.25, target.pos.z);
  }
  // the rope's tension on a prop from everyone's winches
  function pullOn(prop) {
    let t = state.on && state.kind === 1 && state.ref === prop.index ? state.T : 0;
    for (const pr of ctx.net.peers.values()) if (pr.h && pr.h[0] === 1 && pr.h[1] === prop.index) t += pr.h[6] || 0;
    return t;
  }

  return { WINCH, state, findTarget, hookOn, hookOff, toggle, step, draw, pullOn, hookedOnMe, cutWinches, onCut, anchorPos };
}
