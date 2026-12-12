// Terrain: a height-map grid split into 32 x 32 cell chunks (16 m at 0.5 m cells).
// Every cell's data lives in flat typed arrays for the whole claim. Meshes and physics colliders exist
// only for chunks near the action: full detail close to the camera, a coarse mesh further out, and
// colliders only under things that are moving. That keeps a 512 m claim cheap to draw and to simulate.
import { clamp, lerp, smooth } from "./util.js";

export function installTerrain(ctx, opt) {
  const { THREE, RAPIER, scene, world } = ctx;
  const G = opt.cells, CELL = opt.cell, SIZE = G * CELL, HALF = SIZE / 2, CH = 32, NC = G / CH, W = G + 1, N = W * W;
  const BEDROCK = opt.bedrock ?? 6;
  const PACK = opt.pack;
  // heights[zi + xi * W]: rows along z, columns along x, the layout Rapier's heightfield wants.
  // firm[i] is the top of undisturbed ground: anything above it is loose dirt.
  const heights = new Float32Array(N), base = new Float32Array(N), firm = new Float32Array(N), loose = new Uint8Array(N),
    mudA = new Float32Array(N), gravH = new Float32Array(N), rockA = new Uint8Array(N), pack = new Float32Array(N), pack0 = new Uint8Array(N);
  // The ground's layers. Natural ground runs from the surface down through overburden (no gold) to the top
  // of the pay gravel (payTop), then pay down to bedrock (bedTop), which a bucket can't dig into.
  // grade is grams of gold per cubic metre of pay; the bottom 30 cm of pay, on bedrock, holds three times as much.
  // natTop is the top of natural ground still in place; everything above it in a cell is moved material
  // (dumped, slumped, tailings), which carries goldM grams of gold in total.
  const payTop = new Float32Array(N), bedTop = new Float32Array(N), grade = new Float32Array(N), natTop = new Float32Array(N), goldM = new Float32Array(N);
  {
    const d = { h: 0, loose: 0, mud: 0, rock: 0, grav: 0, over: 3, pay: 0, grade: 0 };           // the design function fills this in for each point
    for (let xi = 0; xi <= G; xi++) for (let zi = 0; zi <= G; zi++) {
      const i = zi + xi * W;
      d.h = 0; d.loose = 0; d.mud = 0; d.rock = 0; d.grav = 0; d.over = 3; d.pay = 0; d.grade = 0;
      opt.design(xi * CELL - HALF, zi * CELL - HALF, d);
      heights[i] = base[i] = natTop[i] = d.h; firm[i] = d.h - d.loose; loose[i] = d.loose > 0.02 ? 1 : 0;
      mudA[i] = d.mud; rockA[i] = d.rock ? 1 : 0; gravH[i] = d.grav; pack[i] = pack0[i] = loose[i] ? 0 : 1;
      payTop[i] = d.h - d.over; bedTop[i] = payTop[i] - d.pay; grade[i] = d.grade;
    }
  }
  if (opt.shapeGrades) opt.shapeGrades(grade);                 // the claim sets how much of its ground pays what
  const BONUS = 0;                      // extra richness just above bedrock (none: gold depends on where you dig, not how deep)
  // grams of gold in natural ground between heights lo and hi of cell i
  function natGold(i, lo, hi) {
    const g = grade[i];
    if (g <= 0 || hi <= lo) return 0;
    const a = Math.max(0, Math.min(hi, payTop[i]) - Math.max(lo, bedTop[i]));
    const b = Math.max(0, Math.min(hi, bedTop[i] + BONUS, payTop[i]) - Math.max(lo, bedTop[i]));
    return (a + 2 * b) * g * CELL * CELL;
  }
  const idxAt = (x, z) => Math.round((z + HALF) / CELL) + Math.round((x + HALF) / CELL) * W;
  function sample(arr, x, z) {
    const fx = clamp((x + HALF) / CELL, 0, G - 1e-4), fz = clamp((z + HALF) / CELL, 0, G - 1e-4);
    const xi = Math.floor(fx), zi = Math.floor(fz), tx = fx - xi, tz = fz - zi, i = zi + xi * W;
    return lerp(lerp(arr[i], arr[i + W], tx), lerp(arr[i + 1], arr[i + W + 1], tx), tz);
  }
  const heightAt = (x, z) => sample(heights, x, z);
  const mudAt = (x, z) => sample(mudA, x, z) * (1 - smooth(0.03, 0.12, sample(gravH, x, z)));     // a layer of gravel makes mud firm
  function slopeAt(x, z) {
    const gx = (heightAt(x + 0.75, z) - heightAt(x - 0.75, z)) / 1.5, gz = (heightAt(x, z + 0.75) - heightAt(x, z - 0.75)) / 1.5;
    return Math.atan(Math.hypot(gx, gz));
  }

  // invisible fence round the claim
  for (const [x, z, hx, hz] of [[HALF - 3, 0, 1, HALF], [-HALF + 3, 0, 1, HALF], [0, HALF - 3, HALF, 1], [0, -HALF + 3, HALF, 1]]) {
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx, 80, hz).setTranslation(x, 30, z));
  }

  // ---------- drawing ----------
  const groundMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const cLoose = new THREE.Color(0x8a6238), cMud = new THREE.Color(0x4f3a26), cGravel = new THREE.Color(0xa9a8a2),
    cSoft = new THREE.Color(0xf09a3e), cPacked = new THREE.Color(0x2fb5a8), cPay = new THREE.Color(0x8c7a5e), cBed = new THREE.Color(0x5d6168), _c = new THREE.Color();
  const overlay = { mode: "" };          // "" or "pack"
  const hash2 = opt.hash2;
  function colorTri(ia, ib, ic, wx, wz, span) {
    const ha = heights[ia], hb = heights[ib], hc = heights[ic];
    opt.color(wx, wz, (ha + hb + hc) / 3, (Math.max(ha, hb, hc) - Math.min(ha, hb, hc)) / span, _c);
    const l = loose[ia] + loose[ib] + loose[ic], gq = (gravH[ia] + gravH[ib] + gravH[ic]) / 3;
    const m = ((mudA[ia] + mudA[ib] + mudA[ic]) / 3) * (1 - smooth(0.03, 0.12, gq));
    // natural ground cut down into the pay shows grey-brown gravel; down on bedrock, slate
    const moved = Math.min(ha - natTop[ia], hb - natTop[ib], hc - natTop[ic]);
    if (moved < 0.05 && grade[ia] > 0) {
      const depth = Math.max(ha - payTop[ia], hb - payTop[ib], hc - payTop[ic]), onBed = Math.max(ha - bedTop[ia], hb - bedTop[ib], hc - bedTop[ic]);
      if (onBed < 0.05) _c.lerp(cBed, 0.85);
    } else if (l) _c.lerp(cLoose, 0.3 * l);
    if (m > 0.05) _c.lerp(cMud, Math.min(1, m) * 0.85);
    if (gq > 0.008) _c.lerp(cGravel, Math.min(1, gq / 0.06));
    _c.multiplyScalar(0.93 + hash2(ia & 0xffff, ib & 0xffff) * 0.14);
    if (overlay.mode === "pack") _c.lerp(cSoft, 0.75).lerp(cPacked, 0.75 * (pack[ia] + pack[ib] + pack[ic]) / 3);
  }
  // lod 2: every cell; lod 1: every 4th, with a skirt hanging down its edges to hide cracks against finer neighbours
  function buildMesh(c) {
    const step = c.lod === 2 ? 1 : 4, n = CH / step, skirt = c.lod === 1 ? n * 4 * 2 : 0, len = (n * n * 2 + skirt) * 9;
    if (!c.pos || c.pos.length !== len) {
      if (c.geo) c.geo.dispose();
      c.pos = new Float32Array(len); c.col = new Float32Array(len);
      c.geo = new THREE.BufferGeometry();
      c.geo.setAttribute("position", new THREE.BufferAttribute(c.pos, 3));
      c.geo.setAttribute("color", new THREE.BufferAttribute(c.col, 3));
      if (!c.mesh) { c.mesh = new THREE.Mesh(c.geo, groundMat); c.mesh.receiveShadow = true; scene.add(c.mesh); }
      else c.mesh.geometry = c.geo;
    }
    const pos = c.pos, col = c.col, span = CELL * step;
    let o = 0;
    const put = (xi, zi, y) => { pos[o] = xi * CELL - HALF; pos[o + 1] = y; pos[o + 2] = zi * CELL - HALF; col[o] = _c.r; col[o + 1] = _c.g; col[o + 2] = _c.b; o += 3; };
    const tri = (ax, az, bx, bz, cx, cz) => {
      const ia = az + ax * W, ib = bz + bx * W, ic = cz + cx * W;
      colorTri(ia, ib, ic, ((ax + bx + cx) / 3) * CELL - HALF, ((az + bz + cz) / 3) * CELL - HALF, span);
      put(ax, az, heights[ia]); put(bx, bz, heights[ib]); put(cx, cz, heights[ic]);
    };
    for (let x = c.x0; x < c.x0 + CH; x += step) for (let z = c.z0; z < c.z0 + CH; z += step) {
      tri(x, z, x, z + step, x + step, z); tri(x + step, z, x, z + step, x + step, z + step);
    }
    if (skirt) {
      const drop = 4;
      const quad = (ax, az, bx, bz) => {          // a wall from edge a-b down by `drop`, coloured like the ground above it
        const ia = az + ax * W, ib = bz + bx * W;
        colorTri(ia, ib, ib, (ax + bx) / 2 * CELL - HALF, (az + bz) / 2 * CELL - HALF, span); _c.multiplyScalar(0.8);
        put(ax, az, heights[ia]); put(bx, bz, heights[ib]); put(ax, az, heights[ia] - drop);
        put(bx, bz, heights[ib]); put(bx, bz, heights[ib] - drop); put(ax, az, heights[ia] - drop);
      };
      const x1 = c.x0 + CH, z1 = c.z0 + CH;
      for (let k = 0; k < CH; k += step) {
        quad(c.x0 + k, c.z0, c.x0 + k + step, c.z0); quad(c.x0 + k + step, z1, c.x0 + k, z1);
        quad(c.x0, c.z0 + k + step, c.x0, c.z0 + k); quad(x1, c.z0 + k, x1, c.z0 + k + step);
      }
    }
    c.geo.attributes.position.needsUpdate = true; c.geo.attributes.color.needsUpdate = true;
    c.geo.computeVertexNormals(); c.geo.computeBoundingSphere();
  }
  function dropMesh(c) {
    if (!c.mesh) return;
    scene.remove(c.mesh); c.geo.dispose();
    c.mesh = null; c.geo = null; c.pos = null; c.col = null; c.lod = 0;
  }
  groundMat.side = THREE.DoubleSide;           // skirts are seen from either side

  // ---------- physics ----------
  function buildCollider(c) {
    if (c.collider) world.removeCollider(c.collider, false);
    const hf = new Float32Array((CH + 1) * (CH + 1));
    for (let lx = 0; lx <= CH; lx++) for (let lz = 0; lz <= CH; lz++) hf[lz + lx * (CH + 1)] = heights[c.z0 + lz + (c.x0 + lx) * W];
    c.collider = world.createCollider(RAPIER.ColliderDesc.heightfield(CH, CH, hf, { x: CH * CELL, y: 1, z: CH * CELL })
      .setTranslation(c.cx, 0, c.cz).setFriction(0.9).setCollisionGroups(0x0001ffff));
  }
  function dropCollider(c) { if (c.collider) { world.removeCollider(c.collider, false); c.collider = null; } }

  const chunks = [];
  for (let cx = 0; cx < NC; cx++) for (let cz = 0; cz < NC; cz++) {
    const x0 = cx * CH, z0 = cz * CH;
    chunks.push({ k: chunks.length, x0, z0, cx: (x0 + CH / 2) * CELL - HALF, cz: (z0 + CH / 2) * CELL - HALF, collider: null, mesh: null, geo: null, pos: null, col: null, lod: 0 });
  }
  const chunkAt = (x, z) => chunks[clamp(Math.floor((x + HALF) / (CH * CELL)), 0, NC - 1) * NC + clamp(Math.floor((z + HALF) / (CH * CELL)), 0, NC - 1)];
  // distance from a point to the nearest edge of a chunk's square (0 inside it)
  const rectDist = (c, x, z) => Math.hypot(Math.max(0, Math.abs(x - c.cx) - (CH * CELL) / 2), Math.max(0, Math.abs(z - c.cz) - (CH * CELL) / 2));

  // ---------- streaming ----------
  const NEAR = opt.near ?? 112, FAR = opt.far ?? 330, COLL = opt.coll ?? 40;
  const stats = { near: 0, far: 0, colliders: 0, built: 0 };
  // Pick the right detail for every chunk around a focus point, nearest first, building meshes only until
  // `budgetMs` has been spent, so driving about never stalls a frame. Returns how many are still to do.
  function streamMeshes(fx, fz, budgetMs = 3) {
    const todo = [];
    let near = 0, far = 0;
    for (const c of chunks) {
      const d = rectDist(c, fx, fz);
      const want = d < NEAR + (c.lod === 2 ? 12 : 0) ? 2 : d < FAR + (c.lod >= 1 ? 16 : 0) ? 1 : 0;
      if (want !== c.lod) todo.push([d, c, want]);
      if (c.lod === 2) near++; else if (c.lod === 1) far++;
    }
    todo.sort((a, b) => a[0] - b[0]);
    let done = 0;
    const t0 = performance.now();
    for (const [, c, want] of todo) {
      if (want === 0) { dropMesh(c); done++; continue; }        // dropping is free
      if (performance.now() - t0 > budgetMs) continue;
      c.lod = want; buildMesh(c); done++; stats.built++;
    }
    Object.assign(stats, { near, far });
    return todo.length - done;
  }
  // colliders for every chunk within r of the point
  function ensureColliders(x, z, r) {
    const span = CH * CELL, a = clamp(Math.floor((x - r + HALF) / span), 0, NC - 1), b = clamp(Math.floor((x + r + HALF) / span), 0, NC - 1);
    const p = clamp(Math.floor((z - r + HALF) / span), 0, NC - 1), q = clamp(Math.floor((z + r + HALF) / span), 0, NC - 1);
    for (let cx = a; cx <= b; cx++) for (let cz = p; cz <= q; cz++) {
      const c = chunks[cx * NC + cz];
      if (!c.collider && rectDist(c, x, z) <= r) { buildCollider(c); stats.colliders++; }
    }
  }
  // drop colliders far from every point that needs ground under it
  function pruneColliders(points) {
    for (const c of chunks) {
      if (!c.collider) continue;
      if (points.some(([x, z, r]) => rectDist(c, x, z) < r + 16)) continue;
      dropCollider(c); stats.colliders--;
    }
  }

  // ---------- editing ----------
  const dirtyChunks = new Set(), saveDirty = new Set();
  function markDirty(xi, zi) {
    const a = clamp(Math.floor((xi - 1) / CH), 0, NC - 1), b = clamp(Math.floor(xi / CH), 0, NC - 1);
    const c = clamp(Math.floor((zi - 1) / CH), 0, NC - 1), d = clamp(Math.floor(zi / CH), 0, NC - 1);
    dirtyChunks.add(a * NC + c); dirtyChunks.add(a * NC + d); dirtyChunks.add(b * NC + c); dirtyChunks.add(b * NC + d);
    saveDirty.add(Math.min(Math.floor(xi / CH), NC - 1) * NC + Math.min(Math.floor(zi / CH), NC - 1));
  }
  // a whole chunk changed at once (a save or a friend's world arrived): redraw it and its neighbours
  function dirtyChunk(k) {
    const cx = Math.floor(k / NC), cz = k % NC;
    for (let a = Math.max(0, cx - 1); a <= Math.min(NC - 1, cx + 1); a++) for (let b = Math.max(0, cz - 1); b <= Math.min(NC - 1, cz + 1); b++) dirtyChunks.add(a * NC + b);
  }
  const netEdits = new Map();          // vertex index -> height change made here since the last network send
  const netG = new Map();              // vertex index -> gravel thickness change made here since the last network send
  const netP = new Set();              // vertex indices this game's roller packed since the last network send
  const netGold = new Map();           // vertex index -> change in moved material's gold made here since the last network send
  const T = { lastG: 0, lastGold: 0 };
  // Every terrain change goes through here. Returns the change actually applied (bedrock stops digging).
  // g is how much of an added amount is gravel. Taking ground away takes the gravel on top first:
  // T.lastG says how much gravel the last call removed.
  // gold: grams of gold riding in an added amount. T.lastGold says how much gold the last removal took.
  function addHeight(xi, zi, dh, mine = true, g = 0, gold = 0) {
    T.lastG = 0; T.lastGold = 0;
    if (xi < 1 || zi < 1 || xi >= G || zi >= G) return 0;
    const i = zi + xi * W, h = Math.max(bedTop[i], heights[i] + dh), d = h - heights[i];
    if (d === 0) return 0;
    // gold: removed material comes off the moved material on top first (its share of that gold), then out
    // of natural ground (whatever pay that slice cuts through)
    if (d < 0) {
      const movedH = Math.max(0, heights[i] - natTop[i]), fromMoved = Math.min(-d, movedH);
      let took = 0;
      if (fromMoved > 0 && mine) { took = goldM[i] * (fromMoved / movedH); goldM[i] -= took; netGold.set(i, (netGold.get(i) || 0) - took); }   // a friend's edits: their gold changes arrive on their own
      const fromNat = -d - fromMoved;
      if (fromNat > 0) { took += natGold(i, natTop[i] - fromNat, natTop[i]); natTop[i] -= fromNat; }
      T.lastGold = took;
    } else if (gold > 0 && mine) { goldM[i] += gold; netGold.set(i, (netGold.get(i) || 0) + gold); }
    heights[i] = h; loose[i] = 1; markDirty(xi, zi);
    if (h < firm[i]) firm[i] = h;
    // dumped dirt is unpacked; digging down to undisturbed ground leaves it firm. Every game works this out
    // the same way from the same edits, so only the roller's packing needs sending.
    if (d > 0) pack[i] *= Math.exp(-d / PACK.dumpFalloff);
    else if (h <= firm[i] + 0.005) pack[i] = 1;
    if (mine) {
      netEdits.set(i, (netEdits.get(i) || 0) + d);
      let dg = 0;
      if (d < 0) { dg = -Math.min(gravH[i], -d); T.lastG = -dg; } else if (g > 0) dg = Math.min(g, d);
      if (dg) { gravH[i] = Math.max(0, gravH[i] + dg); netG.set(i, (netG.get(i) || 0) + dg); }
    }
    return d;
  }
  function flush(props) {
    if (!dirtyChunks.size) return;
    for (const k of dirtyChunks) {
      const c = chunks[k];
      if (c.collider) buildCollider(c);
      if (c.mesh) buildMesh(c);
      const x0 = c.cx - (CH * CELL) / 2 - 2, z0 = c.cz - (CH * CELL) / 2 - 2, x1 = x0 + CH * CELL + 4, z1 = z0 + CH * CELL + 4;
      for (const r of props) { if (!r.active || !r.body.isDynamic()) continue; const p = r.body.translation(); if (p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1) r.body.wakeUp(); }
    }
    dirtyChunks.clear();
  }

  // Loose dirt slumps to a gentle slope; undisturbed ground only collapses when cut nearly vertical.
  const active = { on: false, x0: 0, x1: 0, z0: 0, z1: 0, ttl: 0 };
  function touch(xi, zi) {
    if (!active.on) Object.assign(active, { on: true, x0: xi, x1: xi, z0: zi, z1: zi });
    else { active.x0 = Math.min(active.x0, xi); active.x1 = Math.max(active.x1, xi); active.z0 = Math.min(active.z0, zi); active.z1 = Math.max(active.z1, zi); }
    active.ttl = 50;
  }
  const looseSlope = opt.looseSlope ? (i) => opt.looseSlope(heights[i], i, Math.floor(i / W) * CELL - HALF, (i % W) * CELL - HALF) : () => 0.62;
  function relaxStep() {
    if (!active.on) return;
    if (--active.ttl <= 0) { active.on = false; return; }
    const x0 = Math.max(1, active.x0 - 5), x1 = Math.min(G - 1, active.x1 + 5), z0 = Math.max(1, active.z0 - 5), z1 = Math.min(G - 1, active.z1 + 5);
    let moved = false;
    const pair = (xa, za, xb, zb) => {
      const ia = za + xa * W, ib = zb + xb * W, d = heights[ia] - heights[ib], hi = d > 0 ? ia : ib;
      if (rockA[hi] && heights[hi] - firm[hi] <= 0.03) return;                                    // bedrock never slumps
      const over = Math.abs(d) - (heights[hi] - firm[hi] > 0.03 ? looseSlope(hi) : 1.5) * CELL;
      if (over <= 0.01) return;
      const took = -addHeight(d > 0 ? xa : xb, d > 0 ? za : zb, -over * 0.3), tookG = T.lastG, tookGold = T.lastGold;
      if (took > 0) { addHeight(d > 0 ? xb : xa, d > 0 ? zb : za, took, true, tookG, tookGold); moved = true; }
    };
    for (let it = 0; it < 2; it++) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { pair(x, z, x + 1, z); pair(x, z, x, z + 1); }
    if (moved) active.ttl = 50;
  }

  function cycleOverlay() {
    overlay.mode = overlay.mode ? "" : "pack";
    for (const c of chunks) if (c.mesh) buildMesh(c);
    return overlay.mode;
  }

  return Object.assign(T, {
    G, CELL, SIZE, HALF, CH, NC, W, BEDROCK, heights, base, firm, loose, mudA, gravH, rockA, pack, pack0, payTop, bedTop, grade, natTop, goldM, natGold, netGold,
    idxAt, sample, heightAt, mudAt, slopeAt, addHeight, touch, relaxStep, flush, markDirty, dirtyChunk, chunks, chunkAt,
    netEdits, netG, netP, saveDirty, overlay, cycleOverlay, streamMeshes, ensureColliders, pruneColliders, stats,
    colors: { loose: cLoose, gravel: cGravel }, COLL,
  });
}
