// Home Creek: the first claim. A 512 m valley with a meandering creek down the middle, a wide gravel
// floor to work on, and wooded hills either side. Everything comes from the seed, so friends in one
// room get the same ground.
//
// Gold: how rich the ground is depends on where you dig, not how deep. The whole valley floor holds a
// little gold from the surface down to bedrock; an old buried channel (not where today's creek runs)
// carries the good gold, with a few nugget pockets in it. The hills hold none.
import { smooth, makeNoise } from "../core/util.js";

export function makeClaim(THREE, seed = 20261130) {
  const N = makeNoise(seed);
  const SIZE = 512, CELL = 0.5;
  // the creek's centre line wanders across the valley, and the valley falls gently from north to south
  const creekX = (z) => 38 * Math.sin(z / 95 + 0.6) + 16 * Math.sin(z / 41 + 2.1);
  const floorY = (z) => 3 - z * 0.008;
  const WATER_DROP = 0.55;                      // water surface below the valley floor
  const waterAt = (x, z) => (Math.abs(x - creekX(z)) < 9 ? floorY(z) - WATER_DROP : -99);

  // The rich places:
  //  - the old channel, winding across the far side of the valley, with nugget pockets along it
  //  - a shorter, poorer second channel on the spawn side, in the north half of the valley
  //  - nugget pockets scattered anywhere on the valley floor
  //  - broad rich patches: decent pay that's easier to stumble on than a pocket
  const oldX = (z) => creekX(z) + 24 * Math.sin(z / 63 + 1.3) + 9 * Math.sin(z / 23 + 0.4);
  const oldX2 = (z) => creekX(z) - 40 + 10 * Math.sin(z / 55 + 2) + 5 * Math.sin(z / 19);
  const old2Here = (z) => smooth(-245, -200, z) * smooth(95, 55, z);          // the second channel runs from the north end to just past the middle
  const pockets = [], patches = [];
  {
    let a = seed ^ 0x2f6b; const r = () => { a = (Math.imul(a, 1664525) + 1013904223) | 0; return (a >>> 0) / 4294967296; };
    for (let k = 0; k < 15; k++) { const z = (r() * 2 - 1) * 225; pockets.push({ x: oldX(z) + (r() - 0.5) * 8, z, r: 1.6 + r() * 1.4, g: 40 + r() * 50 }); }
    for (let k = 0; k < 12; k++) { const z = (r() * 2 - 1) * 225, side = r() < 0.5 ? -1 : 1; pockets.push({ x: creekX(z) + side * (10 + r() * 45), z, r: 1.8 + r() * 1.7, g: 25 + r() * 45 }); }
    for (let k = 0; k < 10; k++) { const z = (r() * 2 - 1) * 220, side = r() < 0.5 ? -1 : 1; patches.push({ x: creekX(z) + side * (12 + r() * 40), z, r: 8 + r() * 8, g: 4 + r() * 6 }); }
  }
  const GOLD = { channel: 9, channel2: 6, floor: 0.25, bar: 0.6 };    // g/m3: in the old channels, elsewhere on the floor, on creek gravel bars
  function gradeAt(x, z, adx, floorish) {
    if (floorish <= 0) return 0;
    const dOld = Math.abs(x - oldX(z)), dOld2 = Math.abs(x - oldX2(z)), vary = 0.45 + N.noise(x / 11 + 3, z / 11) * 1.1;
    let g = GOLD.floor * (0.35 + N.noise(x / 9 + 21, z / 9 - 4) * 1.3) + GOLD.channel * smooth(9, 2.5, dOld) * vary + GOLD.channel2 * smooth(7, 2, dOld2) * old2Here(z) * vary + GOLD.bar * smooth(10, 4, adx);
    for (const P of pockets) { if (Math.abs(x - P.x) > P.r || Math.abs(z - P.z) > P.r) continue; const dd = Math.hypot(x - P.x, z - P.z); if (dd < P.r) g += P.g * smooth(P.r, P.r * 0.3, dd); }
    for (const P of patches) { if (Math.abs(x - P.x) > P.r || Math.abs(z - P.z) > P.r) continue; const dd = Math.hypot(x - P.x, z - P.z); if (dd < P.r) g += P.g * smooth(P.r, P.r * 0.4, dd) * (0.7 + N.noise(x / 6, z / 6 + 11) * 0.6); }
    return g * floorish;
  }
  // How much of the valley floor pays what: 40% pays 1 g/m3 or more, 20% pays 3 or more, 10% pays 10 or more.
  // The grades above only set where it's rich; this stretches them to hit those shares exactly, keeping
  // every spot's rank (and letting pockets above 10 keep growing in proportion).
  const SHARE = [[1, 0.4], [3, 0.2], [10, 0.1]];
  function shapeGrades(grade) {
    const vals = [];
    for (let i = 0; i < grade.length; i++) if (grade[i] > 0) vals.push(grade[i]);
    if (vals.length < 100) return;
    const sorted = Float32Array.from(vals).sort(), q = (share) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * (1 - share)))];
    const cut = SHARE.map(([g, share]) => [q(share), g]);              // raw value at each share, and the grade it should become
    for (let i = 0; i < grade.length; i++) {
      const v = grade[i];
      if (v <= 0) continue;
      if (v <= cut[0][0]) { grade[i] = cut[0][1] * (v / cut[0][0]); continue; }
      let done = false;
      for (let k = 1; k < cut.length; k++) {
        if (v <= cut[k][0]) { const [a, ga] = cut[k - 1], [b, gb] = cut[k]; grade[i] = ga + (gb - ga) * ((v - a) / Math.max(1e-6, b - a)); done = true; break; }
      }
      if (!done) grade[i] = cut[cut.length - 1][1] * (v / cut[cut.length - 1][0]);
    }
  }
  function design(x, z, d) {
    const adx = Math.abs(x - creekX(z));
    let h = floorY(z) + N.fbm(x / 70, z / 70, 3) * 1.1;
    h -= smooth(7.5, 3.2, adx) * 1.75;                                      // the creek channel
    const wall = smooth(50, 130, adx);                                      // the valley sides
    h += wall * (16 + N.fbm(x / 90 + 3, z / 90, 4) * 10) + smooth(150, 230, adx) * 10;
    h += wall * N.fbm(x / 28, z / 28, 3) * 3;
    d.h = h;
    d.mud = smooth(9, 4.5, adx) * 0.9;
    d.rock = wall > 0.85 && N.noise(x / 15, z / 15) > 0.62 ? 1 : 0;
    const floorish = smooth(75, 45, adx);                                    // pay only lies under the valley floor
    const dOld = Math.abs(x - oldX(z));
    // depth to bedrock (unchanged), and every bit of it above bedrock carries this spot's grade
    const toBedrock = 0.35 + 1.0 * smooth(6, 16, adx) + 0.8 * smooth(14, 4, dOld) + N.noise(x / 17, z / 17 + 4) * 0.7 + wall * 2.5
      + (0.7 + N.noise(x / 21 + 8, z / 21) * 1.0 + smooth(10, 3, dOld) * 0.6) * floorish;
    d.over = 0;
    d.pay = toBedrock;
    d.grade = gradeAt(x, z, adx, floorish);
  }

  const cGrass = new THREE.Color(0x7fa653), cGrass2 = new THREE.Color(0x6d9a48), cDry = new THREE.Color(0xa7a35c), cSand = new THREE.Color(0xc9b285),
    cGravel = new THREE.Color(0x9f9b90), cRock = new THREE.Color(0x8d8a85);
  function color(wx, wz, hm, steep, c) {
    const adx = Math.abs(wx - creekX(wz)), up = hm - floorY(wz);
    c.copy(cGrass).lerp(cGrass2, N.noise(wx / 13 + 5, wz / 13));
    c.lerp(cDry, smooth(6, 20, up) * 0.55);                                 // drier grass up the hills
    c.lerp(cGravel, smooth(16, 9, adx) * 0.55 * (0.6 + N.noise(wx / 7, wz / 7) * 0.8));   // gravel bars along the creek
    c.lerp(cSand, smooth(8, 4.5, adx) * 0.8);
    c.lerp(cRock, smooth(0.75, 1.2, steep) * 0.85);
  }
  // loose dirt tipped into the creek spreads out flatter
  const looseSlope = (hAt, i, x, z) => (hAt < waterAt(x, z) ? 0.36 : 0.62);

  // where things go: rocks on the valley floor, boulders near the creek, trees on the hills
  const rnd = (() => { let a = seed ^ 0x5bd1e995; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
  const rocks = [], trees = [];
  const H = SIZE / 2 - 10;
  while (rocks.length < 170) {
    const z = (rnd() * 2 - 1) * H, side = rnd() < 0.5 ? -1 : 1, adx = 10 + rnd() * 42, x = creekX(z) + side * adx;
    if (Math.abs(x) > H) continue;
    const big = rnd() < 0.15;
    rocks.push({ x, z, r: big ? 1.25 + rnd() * 0.5 : 0.35 + rnd() * 0.65, type: big ? "boulder" : "rock" });
  }
  let tries = 0;
  while (trees.length < 380 && tries++ < 20000) {
    const x = (rnd() * 2 - 1) * H, z = (rnd() * 2 - 1) * H, adx = Math.abs(x - creekX(z));
    if (adx < 62 || N.noise(x / 40 + 9, z / 40) < 0.42) continue;               // woods come in clumps
    trees.push({ x, z, s: 0.9 + rnd() * 0.6 });
  }

  const spawn = { x: creekX(0) - 18, z: 0, yaw: Math.PI };            // across the creek from the old channel: you have to go looking
  return { id: "home", name: "Home Creek", seed, SIZE, CELL, cells: SIZE / CELL, design, shapeGrades, oldX, oldX2, pockets, patches, GOLD, color, looseSlope, waterAt, creekX, floorY, WATER_DROP, rocks, trees, spawn, hash2: N.hash2 };
}
