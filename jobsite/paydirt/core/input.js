// Input: keyboard, a standard-layout controller (Xbox or PlayStation labels), and the mouse camera.
// One-press actions call ctx.actions[name](); held controls are read into ctx.input every step.
import { clamp } from "./util.js";

export function installInput(ctx) {
  const input = { fwd: 0, turn: 0, brake: 0, arm: 0, tilt: 0, reel: 0 };
  const keys = new Set();
  const CAM_PITCH = 0.62, CAM_DIST = 19;
  const cam = { yaw: 0, offset: 0, pitch: CAM_PITCH, dist: CAM_DIST, drag: false, shake: 0 };
  const recenter = () => { cam.offset = 0; cam.pitch = CAM_PITCH; cam.dist = CAM_DIST; };
  const act = (name) => { const f = ctx.actions[name]; if (f) f(); };

  // keyboard: which key does what
  const KEY_ACTIONS = { KeyR: "reset", KeyC: "recenter", KeyE: "winch", KeyZ: "cutWinches", KeyF: "switchVehicle", KeyO: "overlay", KeyH: "hints", Backquote: "perf", KeyB: "build", KeyP: "pan", KeyN: "bid", KeyM: "map", KeyT: "music", Escape: "escape" };
  const building = () => ctx.build && ctx.build.B.on;
  addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT") return;
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (building()) { if (e.code === "Backquote") act("perf"); else if (e.code === "KeyT") act("music"); else ctx.build.key(e.code); return; }      // build mode has its own keys
    const a = KEY_ACTIONS[e.code];
    if (a === "recenter") recenter();
    else if (a && (ctx.running || a === "perf" || a === "music")) act(a);
    if (pad.on) { pad.on = false; ctx.hud.refreshHelp(); }          // back on the keyboard: show keyboard keys again
  });
  addEventListener("keyup", (e) => keys.delete(e.code));
  addEventListener("blur", () => keys.clear());

  // controller
  const pad = { on: false, prev: [], rx: 0, ry: 0, style: "xbox", state: null };
  const PAD_NAMES = {
    xbox: { A: "A", B: "B", X: "X", Y: "Y", LB: "LB", RB: "RB", LT: "LT", RT: "RT", View: "View", Menu: "Menu" },
    ps: { A: '<span style="color:#7fb2ff">&#10005;</span>', B: '<span style="color:#ff6a6a">&#9675;</span>', X: '<span style="color:#ff8ad8">&#9633;</span>', Y: '<span style="color:#6fe0a8">&#9651;</span>',
      LB: "L1", RB: "R1", LT: "L2", RT: "R2", View: "Create", Menu: "Options" },
  };
  const PB = (n) => PAD_NAMES[pad.style][n] ?? n;
  const PAD_LABEL = { KeyW: "RT", KeyS: "LT", KeyA: "Left stick", KeyD: "", Space: "A", ArrowUp: "RB", ArrowDown: "LB", ArrowLeft: "X", ArrowRight: "B",
    KeyE: "Y", KeyQ: "D-pad &uarr;", KeyX: "D-pad &darr;", KeyF: "D-pad &rarr;", KeyZ: "D-pad &larr;", KeyR: "View", KeyC: "R3", KeyH: "Menu", KeyO: "L3", KeyP: "R3", KeyB: "" };
  const KEY_CODE = { W: "KeyW", A: "KeyA", S: "KeyS", D: "KeyD", E: "KeyE", Q: "KeyQ", X: "KeyX", F: "KeyF", R: "KeyR", H: "KeyH", C: "KeyC", O: "KeyO", Z: "KeyZ", P: "KeyP", B: "KeyB", Space: "Space",
    "&uarr;": "ArrowUp", "&darr;": "ArrowDown", "&larr;": "ArrowLeft", "&rarr;": "ArrowRight" };
  // a key's label as a <kbd>, swapped for the controller button while a controller is in use
  const K = (k) => { const t = pad.on && KEY_CODE[k] ? PB(PAD_LABEL[KEY_CODE[k]]) : k; return t ? `<kbd>${t}</kbd>` : ""; };
  function readPad() {
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const g of list) if (g && g.connected && g.buttons.length >= 16) { gp = g; break; }
    if (!gp) { if (pad.on) { pad.on = false; ctx.hud.refreshHelp(); } pad.rx = pad.ry = 0; return (pad.state = null); }
    // 054c is Sony's maker id; some browsers just call a PS4 pad "Wireless Controller" (Xbox pads say "Xbox")
    const style = /054c|dualsense|dualshock|playstation/i.test(gp.id) || (/wireless controller/i.test(gp.id) && !/xbox|045e/i.test(gp.id)) ? "ps" : "xbox";
    if (style !== pad.style) { pad.style = style; ctx.hud.padStyleChanged(); }
    const dz = (v) => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84), b = (i) => (gp.buttons[i] ? gp.buttons[i].value : 0);
    const st = { lx: dz(gp.axes[0] || 0), rx: dz(gp.axes[2] || 0), ry: dz(gp.axes[3] || 0), b };
    const used = Math.abs(st.lx) + Math.abs(st.rx) + Math.abs(st.ry) > 0 || gp.buttons.some((x) => x.pressed);
    if (used && !pad.on) { pad.on = true; ctx.hud.refreshHelp(); }
    const hit = (i) => b(i) > 0.5 && !(pad.prev[i] > 0.5);       // buttons that act once per press
    if (pad.on) {
      if (ctx.guide && ctx.guide.introOpen()) { if (hit(0)) document.getElementById("introGo").click(); }
      else if (!ctx.running) { if (hit(0)) act("start"); }
      else {
        if (hit(3)) act("winch");
        if (hit(15)) act("switchVehicle");
        if (hit(14)) act("cutWinches");
        if (hit(8)) act("reset");
        if (hit(11)) act("pan");                               // R3: pan the bucket, or clean up a sluice
        if (hit(9)) act("hints");
        if (hit(10)) act("overlay");
      }
    }
    pad.prev = gp.buttons.map((x) => x.value);
    pad.rx = st.rx; pad.ry = st.ry;
    return (pad.state = st);
  }
  function readKeys() {
    const k = (c) => (keys.has(c) ? 1 : 0);
    input.fwd = k("KeyW") - k("KeyS");
    input.turn = k("KeyA") - k("KeyD");
    input.brake = k("Space");
    input.arm = k("ArrowUp") - k("ArrowDown");
    input.tilt = k("ArrowLeft") - k("ArrowRight");
    input.reel = k("KeyQ") - k("KeyX");
    if (building()) { input.fwd = input.turn = input.arm = input.tilt = input.reel = 0; input.brake = 1; return; }     // parked while building
    const g = pad.state;
    if (g && pad.on) {
      input.fwd = clamp(input.fwd + g.b(7) - g.b(6), -1, 1);
      input.turn = clamp(input.turn - g.lx, -1, 1);
      input.brake = input.brake || g.b(0) > 0.5 ? 1 : 0;
      input.arm = clamp(input.arm + g.b(5) - g.b(4), -1, 1);
      input.tilt = clamp(input.tilt + g.b(2) - g.b(1), -1, 1);
      input.reel = clamp(input.reel + g.b(12) - g.b(13), -1, 1);
    }
  }
  function lookStep(dt) {
    if (pad.rx || pad.ry) { cam.offset -= pad.rx * 2.4 * dt; cam.pitch = clamp(cam.pitch + pad.ry * 1.3 * dt, 0.08, 1.25); }
  }

  // mouse camera
  const el = ctx.renderer.domElement;
  el.addEventListener("pointerdown", (e) => { if (building()) return; cam.drag = true; el.setPointerCapture(e.pointerId); });
  el.addEventListener("pointerup", () => { cam.drag = false; });
  el.addEventListener("pointermove", (e) => {
    if (!cam.drag) return;
    cam.offset -= e.movementX * 0.006;
    cam.pitch = clamp(cam.pitch + e.movementY * 0.004, 0.08, 1.25);
  });
  el.addEventListener("wheel", (e) => { if (!building()) cam.dist = clamp(cam.dist * (e.deltaY > 0 ? 1.1 : 0.9), 7, 45); }, { passive: true });

  return { input, keys, cam, pad, PB, K, readPad, readKeys, lookStep, recenter };
}
