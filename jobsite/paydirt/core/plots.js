// Plots, the land office, land auctions and the calendar (Turmoil-style phase 1).
//
// The valley floor is cut into 32 m lease plots. Each plot's true worth is the gold really under it; the land
// office keeps a rough private estimate (what the rivals bid on). The crew sees no rating at all until a plot
// has been worked for a year; then it shows its real 1-5 rating. Rivals are formulas, not agents: each will
// pay up to (its estimate of the plot) x (its greed), and the difficulty decides how well it reads the ground.
//
// How a claim runs, year by year (time stops for the tests and the auction):
//  - New year: the crew gets 3 test samples to spend on unleased plots. When they're used (or the crew says go),
//    the year's land auction starts: plots come up one at a time and the crew and each rival may win up to 3.
//  - Once every outfit has its 3 (or the crew is done bidding), the year runs: month by month, no auctions,
//    no tests. Plots you hold carry over. At the year's end, worked plots show their real rating.
//  - Before a plot comes up, the crew can click an unleased plot on the map to put it up next.
//
// The host runs all of it; everyone else gets the state in the regular update and asks the host to act.
export const PLOT = 32;                 // metres a side
export const PRICE = 50;                // $ a gram (one fixed price until the two buyers arrive in phase 2)
export const WORK = 250;                // m3 a crew can wash from one plot in a lease: what a plot's worth is reckoned on
export const TESTS = 3;                 // test samples the crew gets before each year's auction
export const YEAR_PLOTS = 3;            // plots each outfit (the crew too) can win in a year's auction
export const MONTH = 120;               // seconds of play in a month (a year is 24 minutes)
export const START_CASH = 10000;
const LOT_TIME = 15, AUCTION_LOTS = 9;
const REACT = 7;          // after any bid the clock shows at least this long, so everyone has time to answer
const RIVAL_PAUSE = 2.5;  // a rival never bids within this long of the last bid (3.5 s after the crew's)
const LOT_GAP = 4;        // the "SOLD" moment between plots
const ONCE = 5, TWICE = 2.5; // "going once" / "going twice" at these seconds left
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const RIVALS = [
  { name: "Blackjack Mining Co.", short: "Blackjack", color: "#e0523f" },
  { name: "Iron Pan Partners", short: "Iron Pan", color: "#b07be6" },
];
export const CREW_COLOR = "#46c46e";
export const DIFF = {
  easy: { name: "Easy", insight: 0, greed: 0.25, appetite: 0.5, budget: 50000, cap: 4500 },
  normal: { name: "Normal", insight: 0.35, greed: 0.35, appetite: 0.7, budget: 90000, cap: 7000 },
  hard: { name: "Hard", insight: 0.7, greed: 0.45, appetite: 0.9, budget: 140000, cap: 11000 },
};
const COLS = "ABCDEFGHIJKLMNOP";
const r100 = (v) => Math.max(100, Math.round(v / 100) * 100);
export const money = (v) => "$" + Math.round(v).toLocaleString("en-US");

export function installPlots(ctx) {
  const { THREE, T, claim, scene } = ctx;
  const NP = Math.round(T.SIZE / PLOT), HALF = T.HALF, per = PLOT / T.CELL, h2 = claim.hash2;

  // ---------- the plots: which squares are on the valley floor, and what's under them ----------
  const plots = [], byCell = new Int16Array(NP * NP).fill(-1);
  for (let px = 0; px < NP; px++) for (let pz = 0; pz < NP; pz++) {
    let n = 0, floor = 0, sum = 0;
    for (let a = 0; a < per; a += 2) for (let b = 0; b < per; b += 2) {
      const xi = px * per + a, zi = pz * per + b;
      if (xi >= T.W || zi >= T.W) continue;
      const g = T.grade[zi + xi * T.W]; n++;
      if (g > 0) { floor++; sum += g; }
    }
    if (!n || floor / n < 0.6) continue;
    const trueG = sum / n, officeG = trueG * (0.55 + 0.9 * h2(px * 31 + 5, pz * 17 + 3));
    byCell[pz * NP + px] = plots.length;
    plots.push({ id: plots.length, px, pz, x: (px + 0.5) * PLOT - HALF, z: (pz + 0.5) * PLOT - HALF, name: COLS[px] + (pz + 1), trueG, officeG, nug: 1 });
  }
  // the office's private rating: its rough grade, split into fifths across the claim
  [...plots].sort((a, b) => a.officeG - b.officeG).forEach((p, k, arr) => { p.nug = 1 + Math.floor((k * 5) / arr.length); });
  // the real rating (the true grade in fifths): only shown once a plot has been worked for a year
  [...plots].sort((a, b) => a.trueG - b.trueG).forEach((p, k, arr) => { p.trueNug = 1 + Math.floor((k * 5) / arr.length); });
  const officeValue = (p) => p.officeG * WORK * PRICE;
  // every plot opens at the same price and steps up with the bid, so the price gives nothing away
  const MIN_BID = 1000;
  const stepOf = (bid) => r100(Math.max(200, bid * 0.06));
  const plotIdAt = (x, z) => {
    const px = Math.floor((x + HALF) / PLOT), pz = Math.floor((z + HALF) / PLOT);
    return px < 0 || pz < 0 || px >= NP || pz >= NP ? -1 : byCell[pz * NP + px];
  };
  const plotAt = (x, z) => { const i = plotIdAt(x, z); return i < 0 ? null : plots[i]; };

  // ---------- state (the host's is the real one) ----------
  // season: the year is running (months tick). Otherwise it's the new year's tests (phase "test") or auction.
  const S = {
    cash: START_CASH, diff: "normal", owner: plots.map(() => 0), paid: plots.map(() => 0), passed: plots.map(() => 0), known: plots.map(() => 0),
    tests: TESTS, phase: "test", season: false, year: 0, month: 0, yearWins: {}, crewDone: false,
    t: 0, queue: [], lot: null, gapAt: 0, spent: [0, 0], news: 0, newsText: "", dirty: true,
  };
  const D = () => DIFF[S.diff] || DIFF.normal;
  const host = () => ctx.net.isHost();
  const OUTFITS = [1, ...RIVALS.map((_, r) => r + 2)];
  const freeLeft = () => plots.some((p) => !S.owner[p.id]);
  const wins = (by) => S.yearWins[by] || 0;
  const holdsAny = (by) => S.owner.includes(by);
  const canQuit = () => holdsAny(1) || S.cash < MIN_BID;
  // in the year's auction, an outfit that has won its 3 (or a crew that's done bidding) sits out
  const mayBid = (by) => !S.season && S.phase === "auction" && wins(by) < YEAR_PLOTS && !(by === 1 && S.crewDone);
  const auctionDone = () => !freeLeft() || OUTFITS.every((by) => wins(by) >= YEAR_PLOTS || (by === 1 && (S.crewDone || S.cash < MIN_BID)));
  const dateText = () => (S.season ? `Year ${S.year + 1}, ${MONTHS[Math.min(11, Math.floor(S.month))]}` : `Start of year ${S.year + 1}`);

  // rivals: a plot they'd want, and the most they'd pay for it (all fixed by the seed and the difficulty)
  function rivalMax(r, p) {
    const d = D(), est = p.officeG + (p.trueG - p.officeG) * d.insight;
    const want = est * WORK * PRICE * d.greed * (0.8 + 0.4 * h2(p.id * 7 + r * 13, 91));
    // never more than a plot is worth to an outfit this year: a cap set by the difficulty that grows as the
    // claim gets richer (so a $10k crew can always contest a plot in Year 1), scaled a little by the plot's promise
    const cap = d.cap * (1 + 0.6 * S.year) * (0.75 + 0.1 * p.nug);
    return Math.floor(Math.min(want, cap) / 100) * 100;
  }
  // a rival keeps bidding up to its limit; it always gets its 3 plots in the end, even if only at the opening price
  const rivalWants = (r, p, amt) => mayBid(r + 2) && (amt <= MIN_BID || (amt <= rivalMax(r, p) && S.spent[r] + amt <= D().budget));
  const nextBid = (L) => (L.by ? L.bid + stepOf(L.bid) : MIN_BID);
  // a plot's rating: none until it's been worked for a year (0 = unrated)
  const ratingOf = (p) => (S.known[p.id] ? p.trueNug : 0);
  // at the end of a year, every plot that was leased in it gets its real rating
  function markSeasonWorked() { S.owner.forEach((o, i) => { if (o) S.known[i] = 1; }); S.dirty = true; }
  function news(text) { S.news++; S.newsText = text; S.dirty = true; showNews(); }

  // which plots come up: any unleased plot, the ones passed over least first
  function fillQueue(n) {
    while (S.queue.length < n) {
      const free = plots.filter((p) => !S.owner[p.id] && !S.queue.includes(p.id) && !(S.lot && S.lot.p === p.id));
      if (!free.length) return;
      const least = Math.min(...free.map((p) => S.passed[p.id]));
      const pick = free.filter((p) => S.passed[p.id] === least);
      S.queue.push(pick[Math.floor(Math.random() * pick.length)].id); S.dirty = true;
    }
  }
  function startAuction() {
    if (S.season || S.phase !== "test") return;
    S.phase = "auction"; S.tests = 0; S.gapAt = S.t + LOT_GAP; S.dirty = true;
    news(`The Year ${S.year + 1} land auction is on! Each outfit can win ${YEAR_PLOTS} plots.`);
  }
  function startYear() {
    S.season = true; S.phase = "test"; S.tests = 0; S.month = 0; S.queue = []; S.lot = null; S.dirty = true;
    news(`Year ${S.year + 1} begins! Dig your plots, wash and sell.`);
    if (ctx.onEvent) ctx.onEvent("season");
  }
  function endYear() {
    markSeasonWorked();
    S.year++; S.season = false; S.phase = "test"; S.tests = TESTS; S.yearWins = {}; S.spent = [0, 0];   // rivals budget a year at a time
    S.crewDone = false; S.queue = []; S.dirty = true;
    if (!freeLeft()) return startYear();
    news(`Year ${S.year} is over. Worked plots now show their ratings. Test ${TESTS} plots, then bid.`);
  }
  function openLot(p) { S.lot = { p, bid: 0, by: 0, left: LOT_TIME, at: S.t, hist: [], react: [0, 0] }; S.dirty = true; }
  function place(by, amt) { const L = S.lot; L.bid = amt; L.by = by; L.left = Math.max(L.left, REACT); L.at = S.t; L.hist = [[by, amt], ...L.hist].slice(0, 5); L.react = [0, 0]; S.dirty = true; }
  function closeLot() {
    const L = S.lot, p = plots[L.p];
    if (L.by) {
      S.owner[p.id] = L.by; S.paid[p.id] = L.bid; S.yearWins[L.by] = wins(L.by) + 1;
      if (L.by === 1) S.cash -= L.bid; else S.spent[L.by - 2] += L.bid;
      news(`${L.by === 1 ? "Your crew" : RIVALS[L.by - 2].name} leased plot ${p.name} for ${money(L.bid)}`);
      if (L.by === 1 && ctx.onEvent) ctx.onEvent("leased", p.id);
    } else { S.passed[p.id]++; news(`No bids on plot ${p.name}`); }
    S.sold = { p: p.id, by: L.by, bid: L.bid, n: (S.sold ? S.sold.n : 0) + 1 };
    S.lot = null; S.gapAt = S.t + LOT_GAP; S.dirty = true;
    if (auctionDone()) startYear();
  }
  function step(dt) {
    if (!ctx.running) return;
    if (!host()) { S.t += dt; if (S.season) S.month += dt / MONTH; if (S.lot) S.lot.left = Math.max(0, S.lot.left - dt); return; }   // just the clocks, between the host's updates
    S.t += dt;
    if (S.season) {
      const m0 = Math.floor(S.month);
      S.month += dt / MONTH;
      if (S.month >= 12) endYear();
      else if (Math.floor(S.month) !== m0) S.dirty = true;
      return;
    }
    if (S.phase === "test") { fillQueue(AUCTION_LOTS); return; }
    if (!S.lot) {
      if (S.t < S.gapAt) return;
      if (auctionDone()) return startYear();
      fillQueue(1);                                   // the auction goes on until every outfit has its plots
      if (S.queue.length) openLot(S.queue.shift()); else startYear();
      return;
    }
    const L = S.lot, p = plots[L.p], amt = nextBid(L);
    L.left -= dt;
    for (let r = 0; r < RIVALS.length; r++) {
      if (L.by === r + 2 || !rivalWants(r, p, amt)) { L.react[r] = 0; continue; }
      // think 1.5-4.5 s, never sooner than the pause after the last bid, and (if it can) before the hammer falls
      // a duel between the rivals moves quickly; answering the crew takes a breath (so the crew sees it coming)
      const crewIn = L.by === 1 || (L.hist || []).some((h) => h[0] === 1);
      const think = crewIn ? 1.5 + Math.random() * 3 : 0.8 + Math.random() * 1.6, pause = L.by === 1 ? RIVAL_PAUSE + 1 : crewIn ? RIVAL_PAUSE : 1.2;
      if (!L.react[r]) L.react[r] = Math.max(L.at + pause, S.t + Math.min(think, Math.max(0.3, L.left - 0.8)));
      else if (S.t >= L.react[r]) {
        // far below its limit, a rival jumps (about +25%) to move things along; near the top it creeps
        const lim = Math.min(rivalMax(r, p), D().budget - S.spent[r]), jump = r100(Math.max(amt, (L.bid || MIN_BID) * 1.25));
        place(r + 2, L.by && lim >= jump * 1.2 ? jump : amt); break;
      }
    }
    if (L.left <= 0) closeLot();
  }

  // ---------- what the crew can do ----------
  function crewBid(p, amt) {
    const L = S.lot;
    if (!L || L.p !== p) return "That auction is over.";
    if (!mayBid(1)) return S.crewDone ? "Your crew is done bidding this year." : `Your crew already won its ${YEAR_PLOTS} plots this year.`;
    if (L.by === 1) return "Your crew already has the top bid.";
    if (amt !== nextBid(L)) return "Someone bid first: try again.";
    if (S.cash < amt) return `The crew only has ${money(S.cash)}. Sell some gold first.`;
    place(1, amt); return "";
  }
  function crewDone() {
    if (S.season || S.phase !== "auction") return "";
    // a crew with no plot would sit out a whole year with nothing to dig: it has to win one first
    if (!holdsAny(1) && S.cash >= MIN_BID) return "Win at least one plot first: once the rivals have theirs, plots go for $1,000.";
    S.crewDone = true; S.dirty = true;
    if (!S.lot && auctionDone()) startYear();
    return "Your crew is done bidding: the rivals finish the auction.";
  }
  function sellGold(g) {
    const F = ctx.factory, have = F.S.bank;
    g = Math.min(+g || 0, have);
    if (!(g > 0.005)) return "The crew has no gold to sell.";
    F.S.bank -= g; F.S.dirty = true; S.cash += g * PRICE; S.dirty = true;
    return `Sold ${g.toFixed(1)} g for ${money(g * PRICE)}.`;
  }
  function useTest() {
    if (S.season || S.phase !== "test" || S.tests <= 0) return;
    S.tests--; S.dirty = true;
    if (S.tests === 0) startAuction();
  }
  function nominate(id) {
    const p = plots[id];
    if (S.season) return "The next land auction is at the new year.";
    if (!p || S.owner[id] || (S.lot && S.lot.p === id)) return "That plot can't go up for auction.";
    S.queue = [id, ...S.queue.filter((q) => q !== id)].slice(0, S.phase === "test" ? AUCTION_LOTS : 99);
    S.dirty = true; return `Plot ${p.name} goes up next.`;
  }
  // host side of a friend's request
  function request(m) {
    if (m.a === "bid") return crewBid(m.p | 0, Math.round(+m.amt)) || "Bid placed.";
    if (m.a === "sell") return sellGold(+m.g);
    if (m.a === "try") { useTest(); return null; }
    if (m.a === "go") { startAuction(); return null; }
    if (m.a === "done") return crewDone() || null;
    if (m.a === "nominate") return nominate(m.p | 0);
    return null;
  }
  const ask = (m) => {
    if (host()) { const msg = request(m); if (msg && msg !== "Bid placed.") ctx.hud.showBanner(`<b>Land office</b>${msg}`, 2500); }
    else ctx.net.send({ t: "to", to: ctx.net.hostId, m: { t: "fx", ...m } });
    renderPanel(); drawMap();
  };
  function bid() {
    const L = S.lot;
    if (!L) return ctx.hud.showBanner(`<b>No auction on</b>${S.season ? `The next one is at the start of Year ${S.year + 2}.` : S.phase === "test" ? `It starts when your ${TESTS} tests are used.` : "The next plot comes up in a moment."}`, 2500);
    ask({ a: "bid", p: L.p, amt: nextBid(L) });
  }

  // ---------- digging rules: who may dig where ----------
  // own: the crew's plot · free: off the valley floor (no gold) · sample: unleased, test samples left (the gold in
  // the bucket only shows the grade; it can't be kept) · rival: a rival's plot · spent: unleased, no tests left
  function digMode(x, z) {
    const id = plotIdAt(x, z);
    if (id < 0) return "free";
    const o = S.owner[id];
    return o === 1 ? "own" : o >= 2 ? "rival" : S.tests > 0 ? "sample" : "spent";
  }
  const canWork = (x, z) => { const m = digMode(x, z); return m === "own" || m === "free"; };
  const ownerColor = (id) => (S.owner[id] === 1 ? CREW_COLOR : S.owner[id] >= 2 ? RIVALS[S.owner[id] - 2].color : null);

  // ---------- in the world: a flag in the middle of every plot, and an outline round the one you're on ----------
  const flagN = plots.length;
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.06, 3.2, 5).translate(0, 1.6, 0), ctx.lam(0xd9d4c8), flagN);
  const flags = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.3, 0.8).translate(0.65, 2.75, 0), new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), flagN);
  flags.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(flagN * 3), 3);
  scene.add(poles, flags);
  const _m = new THREE.Matrix4(), _c = new THREE.Color();
  // orange flags: the plots on this year's auction, only in testing time (where to test)
  const COLOR_OF = (id) => (S.lot && S.lot.p === id ? "#ffc928" : ownerColor(id) || (!S.season && S.phase === "test" && S.queue.includes(id) ? "#ff9a3c" : "#9aa1a8"));
  let flagKey = "";
  function drawFlags() {
    const key = S.owner.join("") + "|" + S.queue.join(",") + "|" + (S.lot ? S.lot.p : -1) + "|" + S.phase + S.season;
    if (key === flagKey) return;
    flagKey = key;
    for (const p of plots) {
      _m.makeTranslation(p.x, T.heightAt(p.x, p.z), p.z);
      poles.setMatrixAt(p.id, _m); flags.setMatrixAt(p.id, _m);
      flags.setColorAt(p.id, _c.set(COLOR_OF(p.id)));
    }
    poles.instanceMatrix.needsUpdate = flags.instanceMatrix.needsUpdate = true; flags.instanceColor.needsUpdate = true;
  }
  // the outline: a band 0.6 m wide lying on the ground just inside the plot's edge
  const EDGE = 4 * PLOT, BAND = 0.6;
  const outGeo = new THREE.BufferGeometry();
  outGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(EDGE * 2 * 3), 3));
  { const idx = []; for (let i = 0; i < EDGE; i++) { const a = i * 2, b = ((i + 1) % EDGE) * 2; idx.push(a, b, a + 1, a + 1, b, b + 1); } outGeo.setIndex(idx); }
  const outMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4 });
  const outline = new THREE.Mesh(outGeo, outMat);
  outline.renderOrder = 2; outline.frustumCulled = false; outline.visible = false; scene.add(outline);
  let outId = -2, outAt = 0;
  function drawOutline(now) {
    const t = ctx.V.chassis.translation(), id = ctx.running && !(ctx.build && ctx.build.B.on) ? plotIdAt(t.x, t.z) : -1;
    outline.visible = id >= 0;
    if (id < 0) { outId = -1; return; }
    outMat.color.set(COLOR_OF(id) === "#9aa1a8" ? "#ffffff" : COLOR_OF(id));
    if (id === outId && now - outAt < 1500) return;          // the ground under it changes as people dig
    outId = id; outAt = now;
    const p = plots[id], x0 = p.x - PLOT / 2, z0 = p.z - PLOT / 2, pos = outGeo.attributes.position;
    for (let i = 0; i < EDGE; i++) {
      const side = Math.floor(i / PLOT), k = i % PLOT;
      // walk round: north edge east-ward, east edge south-ward, south edge west-ward, west edge north-ward
      const [x, z, ix, iz] = side === 0 ? [x0 + k, z0, 0, 1] : side === 1 ? [x0 + PLOT, z0 + k, -1, 0] : side === 2 ? [x0 + PLOT - k, z0 + PLOT, 0, -1] : [x0, z0 + PLOT - k, 1, 0];
      pos.setXYZ(i * 2, x, T.heightAt(x, z) + 0.12, z);
      const xi = x + ix * BAND, zi = z + iz * BAND;
      pos.setXYZ(i * 2 + 1, xi, T.heightAt(xi, zi) + 0.12, zi);
    }
    pos.needsUpdate = true;
  }

  // your crew's plots: a light green tint draped on the ground plus a green border, so you can spot them from
  // anywhere in the valley. Rebuilt when ownership changes, and every few seconds as the ground is dug.
  const OWN_SEG = 16, OWN_BORDER = 1.1;
  function highlight(color, fillA, edgeA) {
    const fill = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: fillA, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
    const edge = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: edgeA, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4 }));
    fill.renderOrder = 1; edge.renderOrder = 2; fill.frustumCulled = edge.frustumCulled = false;
    scene.add(fill, edge);
    return { fill, edge, key: "", at: 0 };
  }
  // green: yours. Orange: the plots up for auction, only while it's testing time (where to test)
  const HL = [{ h: highlight(CREW_COLOR, 0.16, 0.75), pick: () => plots.filter((p) => S.owner[p.id] === 1) },
    { h: highlight("#ff9a3c", 0.1, 0.6), pick: () => (!S.season && S.phase === "test" && S.tests > 0 ? S.queue.map((id) => plots[id]) : []) }];
  function drawOwned(now) { for (const { h, pick } of HL) drawHighlight(h, pick(), now); }
  function drawHighlight(H, mine, now) {
    const show = ctx.running && mine.length > 0;
    H.fill.visible = H.edge.visible = show;
    if (!show) return;
    const key = mine.map((p) => p.id).join(",");
    if (key === H.key && now - H.at < 3000) return;
    H.key = key; H.at = now;
    const ownFill = H.fill, ownEdge = H.edge;
    const n = OWN_SEG + 1, step = PLOT / OWN_SEG, y = (x, z) => T.heightAt(x, z) + 0.08;
    const fp = [], fi = [], ep = [], ei = [];
    for (const p of mine) {
      const x0 = p.x - PLOT / 2, z0 = p.z - PLOT / 2;
      // the tint: a grid lying on the ground
      const b = fp.length / 3;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = x0 + i * step, z = z0 + j * step; fp.push(x, y(x, z), z); }
      for (let i = 0; i < OWN_SEG; i++) for (let j = 0; j < OWN_SEG; j++) { const a = b + i * n + j; fi.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
      // the border: a band just inside each edge, walked round in 1 m steps
      const EDGE_N = 4 * PLOT, e = ep.length / 3;
      for (let k = 0; k < EDGE_N; k++) {
        const side = Math.floor(k / PLOT), m = k % PLOT;
        const [x, z, ix, iz] = side === 0 ? [x0 + m, z0, 0, 1] : side === 1 ? [x0 + PLOT, z0 + m, -1, 0] : side === 2 ? [x0 + PLOT - m, z0 + PLOT, 0, -1] : [x0, z0 + PLOT - m, 1, 0];
        const xi = x + ix * OWN_BORDER, zi = z + iz * OWN_BORDER;   // (same band for both colours)
        ep.push(x, y(x, z) + 0.03, z, xi, y(xi, zi) + 0.03, zi);
        const a = e + k * 2, c = e + ((k + 1) % EDGE_N) * 2;
        ei.push(a, c, a + 1, a + 1, c, c + 1);
      }
    }
    for (const [mesh, pos, idx] of [[ownFill, fp, fi], [ownEdge, ep, ei]]) {
      mesh.geometry.dispose();
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
      mesh.geometry = g;
    }
  }

  // ---------- the land auction on screen: the map (M; it pops up for the auction) and the land office card ----------
  // One plot at a time, readable at a glance. The map dims everything but the plot on the block (a pulsing frame,
  // its name on a tag). The desk beside it: the plot and what the crew knows about it, one big price in the
  // leader's colour, a clock bar that drains (and refills on every bid), one big Bid button, and a seat for each
  // outfit: its emblem, plots won this year, its last bid, and "pass" / "done" / "has 3" when it's out.
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const elA = $("auction"), elMap = $("plotmap");
  const K = (k) => ctx.io.K(k);
  const stars = (n) => (n ? `<span class="stars">${"&#9733;".repeat(n)}<span style="opacity:.25">${"&#9733;".repeat(5 - n)}</span></span>` : "");
  const dots = () => `<span class="dots">${Array.from({ length: TESTS }, (_, k) => `<span style="color:${k < S.tests ? "#ffe48a" : "rgba(255,255,255,.25)"}">&#9679;</span>`).join("")}</span>`;
  const gradeHex = (g) => "#" + ctx.factory.gradeColor(g).getHexString();
  const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
  function bestTest(p) {
    const x0 = p.x - PLOT / 2, z0 = p.z - PLOT / 2;
    const ss = ctx.factory.S.samples.filter((s) => s.x >= x0 && s.x < x0 + PLOT && s.z >= z0 && s.z < z0 + PLOT);
    return ss.length ? Math.max(...ss.map((s) => s.g)) : null;
  }
  function crewSamples(p) { const b = bestTest(p); return b === null ? "" : `your test: <b style="color:${gradeHex(b)}">${b.toFixed(1)} g/m&sup3;</b>`; }
  // what the crew can see about a plot: its test, its rating (once worked), the creek, the crew's plots next door
  const onCreek = plots.map((p) => { for (let z = p.z - PLOT / 2; z <= p.z + PLOT / 2; z += 2) if (Math.abs(claim.creekX(z) - p.x) < PLOT / 2 + 3) return true; return false; });
  const nbrs = plots.map((p) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => { const x = p.px + dx, z = p.pz + dz; return x < 0 || z < 0 || x >= NP || z >= NP ? -1 : byCell[z * NP + x]; }).filter((i) => i >= 0));
  function facts(p) {
    const b = bestTest(p), n = ratingOf(p), next = nbrs[p.id].filter((i) => S.owner[i] === 1).length;
    let h = b === null ? `<span class="chip quiet" data-tip="Your crew hasn't test-panned this plot">Not tested</span>`
      : `<span class="chip" data-tip="The best of your test pans on this plot"><i style="background:${gradeHex(b)}"></i>Test ${b.toFixed(1)} g/m&sup3;</span>`;
    if (n) h += `<span class="chip" data-tip="Its real rating, from a year's work">${stars(n)}</span>`;
    if (onCreek[p.id]) h += `<span class="chip creek" data-tip="The creek runs through it: water for panning and sluicing">Creek</span>`;
    if (next) h += `<span class="chip mine" data-tip="It borders ${next} of your plot${next > 1 ? "s" : ""}">Next to yours</span>`;
    return h;
  }
  // the three outfits: an original emblem each (a pick, a spade, a gold pan), drawn in their colour
  const GLYPH = {
    1: '<path d="M3.5 10C8 5.2 16 5.2 20.5 10" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/><path d="M12 7.5v13" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>',
    2: '<path d="M12 3C9 7 4.5 9.6 4.5 13.6a3.8 3.8 0 0 0 6.6 2.5L10 20.5h4l-1.1-4.4a3.8 3.8 0 0 0 6.6-2.5C19.5 9.6 15 7 12 3z" fill="currentColor"/>',
    3: '<circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" stroke-width="2.6"/><circle cx="10" cy="11" r="1.8" fill="currentColor"/><circle cx="14.2" cy="13.4" r="1.4" fill="currentColor"/>',
  };
  const WHO = { 1: { name: "Your crew", short: "You", color: CREW_COLOR } };
  RIVALS.forEach((r, k) => { WHO[k + 2] = { name: r.name, short: r.short, color: r.color }; });
  const emblem = (by, cls = "") => `<span class="emb ${cls}" style="--c:${WHO[by].color}"><svg viewBox="0 0 24 24">${GLYPH[by]}</svg></span>`;
  const inkOn = (col) => (col === "#e0523f" || col === "#b07be6" ? "#fff" : "#15181c");
  const setH = (el, h) => { if (el._h !== h) { el._h = h; el.innerHTML = h; } };
  const setT = (el, t) => { if (el._t !== t) { el._t = t; el.textContent = t; } };
  const retrigger = (el, c) => { el.classList.remove(c); void el.offsetWidth; el.classList.add(c); };
  const GO_TIP = "Skip your other tests and start the land auction now.";
  const DONE_TIP = "Stop bidding this year. The rivals finish the auction, then the year starts.";
  const RESULT_MS = 3300;                         // how long a SOLD / No sale result stays up (the gap is 4 s)
  let outbidUntil = 0, soldAt = 0, soldSeen = -1, rippleAt = 0, flashNom = -1, flashUntil = 0, closeAt = 0;
  const pipAt = {};
  // where an outfit sits on this plot: leading, its last bid, or out (and why)
  function seatState(by) {
    const L = S.lot, lead = !!L && L.by === by, h = L && L.hist.find((x) => x[0] === by);
    let out = "", why = "";
    if (wins(by) >= YEAR_PLOTS) { out = "Has 3"; why = `${by === 1 ? "Your crew has" : WHO[by].short + " has"} won its ${YEAR_PLOTS} plots this year.`; }
    else if (by === 1 && S.crewDone) { out = "Done"; why = "Your crew is done bidding this year."; }
    else if (L && !lead) {
      const amt = nextBid(L);
      if (by === 1 && S.cash < amt) { out = "Short"; why = `The crew has ${money(S.cash)}: sell gold to bid ${money(amt)}.`; }
      else if (by !== 1 && !rivalWants(by - 2, plots[L.p], amt)) { out = "Pass"; why = `${WHO[by].short} won't go to ${money(amt)} for this plot.`; }
    }
    return { lead, last: h ? h[1] : 0, out, why };
  }
  // what the desk shows: the tests, the plot on the block, a result between plots, the wait for the next, the year
  function deskMode(now) {
    if (!S.lot && S.sold && soldAt && now - soldAt < RESULT_MS) return "gap";
    if (S.season) return "season";
    if (S.phase === "test") return "test";
    return S.lot ? "lot" : "wait";
  }
  function makeDesk(root, big) {
    root.innerHTML = `<div class="d-info"></div>`
      + `<div class="d-lot"><div class="d-tag">On the block</div><b class="d-name"></b><div class="d-facts"></div>`
      + `<div class="d-price"><b class="d-amt"></b><span class="d-secs"></span><span class="d-lead"></span></div>`
      + `<div class="d-timer"><i></i></div><div class="d-call"></div><button class="btn go d-bid"></button></div>`
      + `<div class="d-result"></div>`
      + `<div class="d-seats">${OUTFITS.map((by) => `<div class="seat" data-by="${by}" style="--c:${WHO[by].color}">${emblem(by)}<span class="who"><b>${WHO[by].short}</b><span class="pips"></span></span><span class="sbid"></span><span class="sout"></span></div>`).join("")}</div>`
      + `<div class="d-foot"><button class="btn d-done" data-tip="${DONE_TIP}">I'm done bidding</button></div>`;
    const q = (s) => root.querySelector(s);
    const dk = { root, big, info: q(".d-info"), lot: q(".d-lot"), name: q(".d-name"), facts: q(".d-facts"), amt: q(".d-amt"), secs: q(".d-secs"), lead: q(".d-lead"),
      timer: q(".d-timer"), bar: q(".d-timer i"), call: q(".d-call"), bidBtn: q(".d-bid"), result: q(".d-result"), foot: q(".d-foot"), seats: {}, mode: "", lotP: -1, left: 0, callT: "" };
    root.querySelectorAll(".seat").forEach((el) => { dk.seats[el.dataset.by] = { el, pips: el.querySelector(".pips"), bid: el.querySelector(".sbid"), out: el.querySelector(".sout") }; });
    dk.bidBtn.onclick = bid;
    q(".d-done").onclick = () => ask({ a: "done" });
    dk.info.onclick = (e) => { if (e.target.closest(".d-go")) ask({ a: "go" }); };
    return dk;
  }
  function infoHtml(m) {
    if (m === "test") return `<div class="d-big testing">Testing time</div><div class="testdots">${dots()}</div><div class="sub">Dig a bucketful on an <b style="color:#ff9a3c">orange</b> plot, then pan it at the creek (${K("P")}). The auction starts after your last test.</div><button class="btn d-go" data-tip="${GO_TIP}">Skip to the auction</button>`;
    if (m === "season") return `<div class="d-tag">${dateText()}</div><div class="d-big">The year is on</div><div class="sub">Plots you hold carry over. The next land auction is at the start of Year ${S.year + 2}.</div>`;
    const nx = S.queue.length ? plots[S.queue[0]] : null, secs = Math.max(1, Math.ceil(S.gapAt - S.t));
    return `<div class="d-tag">Year ${S.year + 1} land auction</div><div class="d-big">${nx ? `Plot ${nx.name}` : "Next plot"}</div><div class="sub">comes up in ${secs}&hellip;</div>`
      + (!S.sold || !Object.keys(S.yearWins).length ? `<div class="sub" style="margin-top:6px">Each outfit can win ${YEAR_PLOTS} plots.</div>` : "");
  }
  function resultHtml() {
    const d = S.sold, p = plots[d.p], nx = S.queue.length && !S.season ? `<div class="sub r-next">Next: Plot ${plots[S.queue[0]].name}</div>` : "";
    if (!d.by) return `<div class="stamp" style="--c:#9aa1a8">No sale</div><div class="r-line">No bids on plot ${p.name}</div>${nx}`;
    const w = WHO[d.by];
    return `<div class="stamp${d.by === 1 ? " mine" : ""}" style="--c:${w.color}">${d.by === 1 ? "Yours!" : "Sold"}</div>`
      + `<div class="r-line">Plot ${p.name} ${emblem(d.by, "s")}<b style="color:${w.color}">${d.by === 1 ? "your crew" : w.short}</b> ${money(d.bid)}</div>${nx}`;
  }
  function updateDesk(dk, now) {
    const m = deskMode(now), L = S.lot;
    if (dk.mode !== m) { dk.mode = m; dk.root.dataset.mode = m; }
    if (m === "test" || m === "season" || m === "wait") setH(dk.info, infoHtml(m));
    if (m === "gap") setH(dk.result, resultHtml());
    if (m === "lot") {
      const p = plots[L.p], amt = nextBid(L), lead = L.by ? WHO[L.by] : null;
      if (dk.lotP !== L.p) { dk.lotP = L.p; dk.left = L.left; retrigger(dk.lot, "slidein"); }
      setT(dk.name, `Plot ${p.name}`);
      setH(dk.facts, facts(p));
      dk.root.style.setProperty("--lead", lead ? lead.color : "#e9edf1");
      setT(dk.amt, money(L.by ? L.bid : MIN_BID));
      setT(dk.lead, L.by === 1 ? "You lead" : lead ? `${lead.short} leads` : "Opening bid");
      setT(dk.secs, `${Math.max(0, Math.ceil(L.left))}s`);
      dk.bar.style.width = (Math.max(0, Math.min(1, L.left / LOT_TIME)) * 100).toFixed(1) + "%";
      if (L.left > dk.left + 0.3) retrigger(dk.timer, "refill");
      dk.left = L.left;
      dk.timer.classList.toggle("warn", !!L.by && L.left <= ONCE);
      dk.timer.classList.toggle("hot", !!L.by && L.left <= TWICE);
      const c = now < outbidUntil && L.by !== 1 ? "Outbid!" : L.by && L.left <= TWICE ? "Going twice…" : L.by && L.left <= ONCE ? "Going once…" : "";
      if (c !== dk.callT) { dk.callT = c; dk.call.textContent = c; dk.call.classList.toggle("bad", c === "Outbid!"); if (c) retrigger(dk.call, "slam"); }
      const can = canBid(L, amt);
      setH(dk.bidBtn, L.by === 1 ? "You lead" : !mayBid(1) ? (S.crewDone ? "Done bidding" : `You have your ${YEAR_PLOTS}`) : S.cash < amt ? `Need ${money(amt)}` : `Bid ${money(amt)} ${K("N")}`);
      dk.bidBtn.disabled = !can; dk.bidBtn.classList.toggle("lead", L.by === 1);
    } else { dk.lotP = -1; dk.callT = ""; dk.call.textContent = ""; }
    if (m === "lot" || m === "gap" || m === "wait") for (const by of OUTFITS) {
      const s = dk.seats[by], st = seatState(by), w = wins(by);
      s.el.classList.toggle("lead", st.lead); s.el.classList.toggle("out", !!st.out);
      setH(s.pips, Array.from({ length: YEAR_PLOTS }, (_, k) => `<i class="${k < w ? "on" : ""}${k === w - 1 && now - (pipAt[by] || -1e9) < 900 ? " new" : ""}"></i>`).join(""));
      setT(s.bid, st.last && L ? money(st.last) : "");
      setT(s.out, st.out);
      const tip = `<b>${WHO[by].name}</b> &middot; won ${w} of ${YEAR_PLOTS} this year${st.why ? `<br>${st.why}` : ""}`;
      if (s.el.dataset.tip !== tip) s.el.dataset.tip = tip;
    }
    dk.foot.style.display = (m === "lot" || m === "wait" || m === "gap") && !S.season && S.phase === "auction" && mayBid(1) && canQuit() ? "block" : "none";
  }
  const canBid = (L, amt) => L.by !== 1 && mayBid(1) && S.cash >= amt;
  const callOf = (L) => (!L || !L.by ? "" : L.left <= TWICE ? "twice" : L.left <= ONCE ? "once" : "");
  // a bid lands: the bidder's seat pops and a coin flies from its emblem to the price
  const desks = () => [mapOn && mapDesk, elA && elA.style.display === "block" && cardDesk].filter(Boolean);
  function fxBid(by) {
    for (const dk of desks()) {
      const s = dk.seats[by]; if (!s) continue;
      retrigger(s.el, "pop"); retrigger(dk.amt, "punch");
      const a = s.el.querySelector(".emb").getBoundingClientRect(), b = dk.amt.getBoundingClientRect();
      if (!a.width || !b.width) continue;
      const c = document.createElement("i"), x = a.left + a.width / 2, y = a.top + a.height / 2;
      c.className = "coinfly"; c.style.cssText = `left:${x}px;top:${y}px;--c:${WHO[by].color}`;
      document.body.appendChild(c);
      const done = () => c.remove();
      try { c.animate([{ transform: "translate(0,0) scale(1)", opacity: 1 }, { transform: `translate(${b.left + Math.min(40, b.width / 2) - x}px,${b.top + b.height / 2 - y}px) scale(.55)`, opacity: 0.2 }], { duration: 380, easing: "cubic-bezier(.3,.7,.4,1)" }).onfinish = done; } catch { /* old browser */ }
      setTimeout(done, 1200);
    }
  }
  function fxOutbid() { for (const dk of desks()) retrigger(dk.lot, "outbid"); }

  // ---------- little sounds, made in the browser (no files) ----------
  let AC = null;
  function blip(f, d = 0.08, type = "triangle", v = 0.05, when = 0, f2 = 0) {
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)();
      if (AC.state === "suspended") AC.resume();
      const t = AC.currentTime + when, o = AC.createOscillator(), g = AC.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(AC.destination); o.start(t); o.stop(t + d + 0.02);
    } catch { /* no sound */ }
  }
  const SFX = {
    bid: () => blip(880, 0.07),
    mine: () => { blip(988, 0.07); blip(1319, 0.1, "triangle", 0.05, 0.07); },
    outbid: () => { blip(392, 0.12, "square", 0.035); blip(294, 0.18, "square", 0.035, 0.12); },
    once: () => blip(660, 0.35, "sine", 0.06),
    twice: () => { blip(740, 0.3, "sine", 0.06); },
    tick: () => blip(1250, 0.03, "square", 0.015),
    open: () => { blip(330, 0.12, "triangle", 0.035, 0, 520); blip(659, 0.12, "triangle", 0.035, 0.1); },
    nominate: () => blip(700, 0.06, "triangle", 0.035),
    sold: () => { blip(180, 0.06, "square", 0.09, 0, 90); blip(180, 0.08, "square", 0.09, 0.2, 80); },
    win: () => { blip(180, 0.06, "square", 0.08, 0, 90); blip(784, 0.12, "triangle", 0.06, 0.1); blip(988, 0.12, "triangle", 0.06, 0.22); blip(1319, 0.25, "triangle", 0.06, 0.34); blip(1568, 0.35, "sine", 0.04, 0.5); },
    nosale: () => blip(260, 0.25, "sine", 0.04, 0, 200),
    test: () => { blip(523, 0.15, "sine", 0.05); blip(659, 0.15, "sine", 0.05, 0.12); blip(784, 0.3, "sine", 0.05, 0.24); },
  };
  // watch the state for things to ring about (works the same for the host and for friends)
  let prevLot = null, prevCall = "", prevPhase = "", prevYear = -1, prevSec = -1;
  function listen(now) {
    const L = S.lot;
    if (L && (!prevLot || prevLot.p !== L.p)) { rippleAt = now; if (ctx.running && S.phase === "auction") SFX.open(); }
    if (L && prevLot && prevLot.p === L.p && L.bid !== prevLot.bid) {
      if (L.by === 1) SFX.mine();
      else if (prevLot.by === 1) { SFX.outbid(); outbidUntil = now + 2500; fxOutbid(); }
      else SFX.bid();
      if (L.by) fxBid(L.by);
    }
    const call = callOf(L);
    if (call && call !== prevCall) (call === "twice" ? SFX.twice : SFX.once)();
    prevCall = call;
    const sec = L && L.by ? Math.ceil(L.left) : -1;
    if (sec > 0 && sec <= 2 && sec < prevSec) SFX.tick();
    prevSec = sec;
    if (S.sold && S.sold.n !== soldSeen) {
      if (soldSeen >= 0 || S.phase === "auction") {
        soldAt = now; const by = S.sold.by;
        by === 1 ? SFX.win() : by ? SFX.sold() : SFX.nosale();
        if (by) pipAt[by] = now;
        if (by === 1) burst(S.sold.p, now);
      }
      soldSeen = S.sold.n;
    }
    prevLot = L ? { p: L.p, bid: L.bid, by: L.by } : null;
    // testing time: say so loudly at the start of each year's tests
    if (ctx.running && !S.season && S.phase === "test" && (prevPhase !== "test" || prevYear !== S.year) && !(ctx.guide && ctx.guide.introOpen())) {
      prevPhase = "test"; prevYear = S.year; SFX.test();
      ctx.hud.showBanner(`<b>Testing time &middot; Year ${S.year + 1}</b>You have ${S.tests} tests. Dig a bucketful on an <span style="color:#ff9a3c">orange-flag</span> plot and pan it at the creek (${K("P")}) to see its gold. The auction starts after your last test.`, 7000, "office");
    } else if (S.phase !== "test" || S.season) prevPhase = S.season ? "year" : S.phase;
  }

  // ---------- the land office card (right, when the map is closed): the same desk, small ----------
  let cardDesk = null;
  function renderPanel(now = performance.now()) {
    if (!elA) return;
    const show = ctx.running && !(ctx.build && ctx.build.B.on) && !mapOn && (!S.season || deskMode(now) === "gap");
    elA.style.display = show ? "block" : "none";
    if (!show) return;
    if (!cardDesk) { elA.classList.add("desk", "small"); cardDesk = makeDesk(elA, false); }
    updateDesk(cardDesk, now);
  }
  function sell() { ask({ a: "sell", g: ctx.factory.S.bank }); }

  // ---------- the map: takes over the screen (and opens by itself when an auction starts) ----------
  let mapOn = false, autoMap = false, lastPhase = S.phase, mapDesk = null;
  function setMap(on) {
    mapOn = on; elMap.style.display = on ? "flex" : "none";
    document.body.classList.toggle("mapping", on);
    if (!on) ctx.hud.tip("");
    closeAt = 0; topAt = 0; spot.a = 0;
    renderPanel(); if (on) drawMap();
  }
  function toggleMap() { autoMap = false; setMap(!mapOn); }
  // the floor's plots only: crop the 16x16 grid to the squares that hold any
  const pxs = plots.map((p) => p.px), pzs = plots.map((p) => p.pz);
  const C0 = Math.min(...pxs), C1 = Math.max(...pxs), R0 = Math.min(...pzs), R1 = Math.max(...pzs), NC = C1 - C0 + 1, NR = R1 - R0 + 1;
  let cell = 40, OFF = 0, dpr = 1, cv = null, base = null, baseKey = "", hoverId = -1, chipHover = -1, topAt = 0;
  const nominable = (id) => id >= 0 && !S.owner[id] && !S.season && !(S.lot && S.lot.p === id);
  function buildMap() {
    elMap.innerHTML = `<div class="pm-top"><div class="pm-title"></div><div class="pm-next"></div><button class="btn" id="mClose">Close <kbd>M</kbd></button></div>`
      + `<div class="pm-body"><div class="pm-left"><div class="pm-wrap"><canvas></canvas></div><div class="pm-legend"></div></div><div class="desk big"></div></div>`;
    cv = elMap.querySelector("canvas");
    mapDesk = makeDesk(elMap.querySelector(".desk"), true);
    cv.onclick = (e) => { const id = idAtCanvas(e); if (nominable(id) && S.queue[0] !== id) { flashNom = id; flashUntil = performance.now() + 1200; SFX.nominate(); ask({ a: "nominate", p: id }); } };
    cv.onmousemove = (e) => { hoverId = idAtCanvas(e); ctx.hud.tip(hoverId >= 0 ? plotTip(hoverId) : "", e.clientX, e.clientY); };
    cv.onmouseleave = () => { hoverId = -1; ctx.hud.tip(""); };
    const nx = elMap.querySelector(".pm-next");
    nx.onmouseover = (e) => { const c = e.target.closest(".nx"); chipHover = c ? +c.dataset.id : -1; };
    nx.onmouseleave = () => { chipHover = -1; };
    $("mClose").onclick = toggleMap;
  }
  function layout() {
    const wrap = cv.parentElement, W = wrap.clientWidth, H = wrap.clientHeight;
    // a margin round the map, so the frame and the tag of a plot on the edge aren't cut off
    cell = Math.max(12, Math.floor(Math.min(W / (NC + 1.2), H / (NR + 1.2))));
    OFF = Math.round(cell * 0.6);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = NC * cell, h = NR * cell, cw = w + OFF * 2, ch = h + OFF * 2;
    if (cv._w !== w || cv._h !== h || cv._d !== dpr) { cv._w = w; cv._h = h; cv._d = dpr; cv.width = cw * dpr; cv.height = ch * dpr; cv.style.width = cw + "px"; cv.style.height = ch + "px"; baseKey = ""; }
  }
  const idAtCanvas = (e) => {
    const r = cv.getBoundingClientRect(), px = C0 + Math.floor((e.clientX - r.left - OFF) / cell), pz = R0 + Math.floor((e.clientY - r.top - OFF) / cell);
    if (px < C0 || pz < R0 || px > C1 || pz > R1) return -1;
    return px >= 0 && pz >= 0 && px < NP && pz < NP ? byCell[pz * NP + px] : -1;
  };
  // one line about a plot, for the map's hover tip
  function plotTip(id) {
    const p = plots[id], o = S.owner[id], n = ratingOf(p), cs = crewSamples(p), q = S.queue.indexOf(id);
    const who = o === 1 ? `<span style="color:${CREW_COLOR}">your crew's</span>` : o >= 2 ? `<span style="color:${RIVALS[o - 2].color}">${RIVALS[o - 2].short}'s</span>` : "unleased";
    const what = S.lot && S.lot.p === id ? "on the block now" : S.season ? "" : q === 0 ? "up next" : q > 0 && S.phase === "test" ? "on this year's auction" : "";
    const act = nominable(id) && q !== 0 ? `<br><b>Click: put it up next</b>` : "";
    return `<b>Plot ${p.name}</b> &middot; ${who}${what ? ` &middot; ${what}` : ""}${n ? ` &middot; ${stars(n)}` : ""}${onCreek[id] ? " &middot; creek" : ""}${cs ? `<br>${cs}` : ""}${act}`;
  }
  const PX = (p) => (p.px - C0) * cell, PZ = (p) => (p.pz - R0) * cell;
  // the still part of the map (ground, creek, plots, owners, ratings, tests), redrawn only when it changes
  function drawBase() {
    const F = ctx.factory, w = cv._w, h = cv._h, test = !S.season && S.phase === "test", ls = F.S.samples[F.S.samples.length - 1];
    const key = [w, h, dpr, S.owner.join(""), S.known.join(""), F.S.samples.length, ls ? ls.x + ls.z : 0, test ? S.queue.join(",") : ""].join("|");
    if (key === baseKey) return;
    baseKey = key;
    base = base || document.createElement("canvas");
    base.width = cv.width; base.height = cv.height;
    const g = base.getContext("2d"), sc = cell / PLOT;
    g.setTransform(dpr, 0, 0, dpr, dpr * OFF, dpr * OFF);
    const X = (x) => (x + HALF) * sc - C0 * cell, Z = (z) => (z + HALF) * sc - R0 * cell;
    g.save(); g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 24; g.shadowOffsetY = 4; g.fillStyle = "#3d5a35"; g.fillRect(0, 0, w, h); g.restore();
    g.beginPath(); g.rect(0, 0, w, h); g.clip();             // (setting the size above resets the clip)
    g.strokeStyle = "#5fa8d8"; g.lineWidth = Math.max(4, cell * 0.4); g.lineCap = "round"; g.beginPath();
    for (let z = (R0 * PLOT - HALF) - PLOT, k = 0; z <= (R1 + 2) * PLOT - HALF; z += 4, k++) { const x = X(claim.creekX(z)), y = Z(z); k ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
    for (const p of plots) {
      const x = PX(p), y = PZ(p), oc = ownerColor(p.id);
      g.fillStyle = oc || "rgba(186,196,120,.55)"; g.globalAlpha = oc ? 0.75 : 1; g.fillRect(x + 1, y + 1, cell - 2, cell - 2); g.globalAlpha = 1;
      g.strokeStyle = "rgba(255,255,255,.22)"; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
      const r = cell * 0.26, n = ratingOf(p);
      if (n) {
        g.fillStyle = "#15181c"; g.beginPath(); g.arc(x + cell / 2, y + cell / 2, r, 0, 7); g.fill();
        g.fillStyle = "#ffc928"; g.font = `bold ${Math.round(r * 1.2)}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(n), x + cell / 2, y + cell / 2 + 1);
      }
    }
    // in testing time, the plots on this year's auction (the orange flags out in the valley): where to test
    if (test) for (const id of S.queue) { const p = plots[id]; g.strokeStyle = "#ff9a3c"; g.lineWidth = 2; g.setLineDash([5, 3]); g.strokeRect(PX(p) + 2, PZ(p) + 2, cell - 4, cell - 4); g.setLineDash([]); }
    for (const s of F.S.samples) { g.fillStyle = gradeHex(s.g); g.strokeStyle = "#000"; g.lineWidth = 1; g.beginPath(); g.arc(X(s.x), Z(s.z), Math.max(3, cell * 0.1), 0, 7); g.fill(); g.stroke(); }
  }
  // the spotlight: where it points, and how far it has got there (it glides from plot to plot)
  const spot = { x: 0, y: 0, a: 0, at: 0 };
  function spotTarget(now) {
    if (!S.lot && S.sold && soldAt && now - soldAt < RESULT_MS) return { id: S.sold.p, kind: "sold" };
    if (S.season || S.phase !== "auction") return { id: -1 };
    if (S.lot) return { id: S.lot.p, kind: "lot" };
    return S.queue.length ? { id: S.queue[0], kind: "next" } : { id: -1 };
  }
  function tag(g, text, cx, top, bot, col, w) {
    const fs = Math.round(Math.max(13, Math.min(22, cell * 0.36)));
    g.font = `800 ${fs}px system-ui`;
    const bw = g.measureText(text).width + 18, bh = fs + 12, up = top - bh - 9 >= 2 - OFF;
    const x = Math.max(2 - OFF, Math.min(w + OFF - bw - 2, cx - bw / 2)), y = up ? top - bh - 9 : bot + 9;
    g.fillStyle = col; g.beginPath(); g.roundRect(x, y, bw, bh, 6); g.fill();
    g.beginPath(); if (up) { g.moveTo(cx - 7, y + bh); g.lineTo(cx + 7, y + bh); g.lineTo(cx, y + bh + 7); } else { g.moveTo(cx - 7, y); g.lineTo(cx + 7, y); g.lineTo(cx, y - 7); } g.fill();
    g.fillStyle = inkOn(col); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, x + bw / 2, y + bh / 2 + 1);
  }
  function drawSpot(g, now, w, h) {
    const tg = spotTarget(now), dt = Math.min(0.1, Math.max(0, (now - spot.at) / 1000)), k = 1 - Math.exp(-dt * 7);
    spot.at = now;
    if (tg.id >= 0) {
      const p = plots[tg.id], tx = p.px - C0 + 0.5, ty = p.pz - R0 + 0.5;
      if (spot.a < 0.05) { spot.x = tx; spot.y = ty; }
      spot.x += (tx - spot.x) * k; spot.y += (ty - spot.y) * k;
    }
    spot.a += ((tg.id >= 0 ? 1 : 0) - spot.a) * k;
    if (spot.a < 0.03 || tg.id < 0) return;
    const A = spot.a, cx = spot.x * cell, cy = spot.y * cell, hs = cell / 2 + 2, p = plots[tg.id], d = S.sold;
    const col = tg.kind === "sold" ? (d.by ? WHO[d.by].color : "#9aa1a8") : tg.kind === "next" ? "#e9edf1" : "#ffc928";
    // everything else dims; a soft glow round the plot
    g.fillStyle = `rgba(5,8,11,${0.62 * A})`; g.beginPath(); g.rect(-OFF, -OFF, w + OFF * 2, h + OFF * 2); g.rect(cx - hs, cy - hs, hs * 2, hs * 2); g.fill("evenodd");
    const R = cell * 2.6, rg = g.createRadialGradient(cx, cy, hs * 0.8, cx, cy, R);
    rg.addColorStop(0, rgba(col, 0.3 * A)); rg.addColorStop(1, rgba(col, 0));
    g.fillStyle = rg; g.fillRect(cx - R, cy - R, R * 2, R * 2);
    if (tg.kind === "lot" && ownerColor(p.id) === null) { g.fillStyle = rgba("#ffc928", 0.22 * A); g.fillRect(cx - hs + 2, cy - hs + 2, hs * 2 - 4, hs * 2 - 4); }
    // guide lines out to the edges, so it can be found at a glance even in a corner
    g.save(); g.setLineDash([3, 6]); g.strokeStyle = rgba(col, 0.32 * A); g.lineWidth = 1; g.beginPath();
    g.moveTo(0, cy); g.lineTo(cx - hs - 12, cy); g.moveTo(cx + hs + 12, cy); g.lineTo(w, cy); g.moveTo(cx, 0); g.lineTo(cx, cy - hs - 12); g.moveTo(cx, cy + hs + 12); g.lineTo(cx, h);
    g.stroke(); g.restore();
    // the frame: pulses while the plot is on the block
    const pulse = tg.kind === "lot" ? (Math.sin(now / 210) + 1) / 2 : 0.35;
    g.save(); g.shadowColor = col; g.shadowBlur = 8 + 16 * pulse; g.strokeStyle = rgba(col, A); g.lineWidth = tg.kind === "next" ? 2 : 3;
    if (tg.kind === "next") g.setLineDash([6, 4]);
    g.strokeRect(cx - hs + 1.5, cy - hs + 1.5, hs * 2 - 3, hs * 2 - 3); g.restore();
    const o = hs + 5 + 5 * pulse, l = Math.max(7, cell * 0.3);
    if (tg.kind !== "next") {
      g.strokeStyle = rgba(col, A); g.lineWidth = 3; g.lineCap = "round"; g.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const x = cx + sx * o, y = cy + sy * o; g.moveTo(x, y - sy * l); g.lineTo(x, y); g.lineTo(x - sx * l, y); }
      g.stroke();
    }
    // a ring sweeps out as a new plot comes up
    const rt = (now - rippleAt) / 700;
    if (tg.kind === "lot" && rt >= 0 && rt < 1) { const r = hs + rt * cell * 1.8; g.strokeStyle = rgba(col, (1 - rt) * 0.9); g.lineWidth = 3; g.strokeRect(cx - r, cy - r, r * 2, r * 2); }
    const text = tg.kind === "lot" ? `Plot ${p.name}` : tg.kind === "next" ? `Up next · ${p.name}` : d.by ? `${p.name} · ${d.by === 1 ? "yours" : WHO[d.by].short}` : `${p.name} · no sale`;
    tag(g, text, cx, cy - o - 2, cy + o + 2, col, w);
    // SOLD: a stamp lands on the plot, with a shock ring
    if (tg.kind === "sold") {
      const t = Math.max(0, now - soldAt), big = d.by === 1 ? 1.3 : 1, sc = t < 220 ? 2.3 - 1.3 * (t / 220) : 1;
      if (t < 650) { const r = hs + (t / 650) * cell * 2.2; g.strokeStyle = rgba(col, 1 - t / 650); g.lineWidth = 4; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); }
      const fs = Math.max(15, cell * 0.36) * big, word = d.by === 1 ? "YOURS!" : d.by ? "SOLD" : "NO SALE";
      g.save(); g.translate(cx, cy); g.rotate(-0.2); g.scale(sc, sc); g.globalAlpha = Math.min(1, t / 120);
      g.font = `900 ${fs}px system-ui`; const tw = g.measureText(word).width + 14;
      g.fillStyle = "rgba(10,12,15,.78)"; g.strokeStyle = col; g.lineWidth = 3;
      g.beginPath(); g.roundRect(-tw / 2, -fs * 0.7, tw, fs * 1.4, 5); g.fill(); g.stroke();
      g.fillStyle = col; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(word, 0, 1); g.restore();
    }
  }
  // your win: a shower of gold coins out of the plot
  let coins = [], coinAt = 0;
  function burst(id, now) {
    const p = plots[id]; coins = []; coinAt = now;
    for (let i = 0; i < 40; i++) { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, v = 0.25 + Math.random() * 0.55; coins.push({ x: p.px - C0 + 0.5, y: p.pz - R0 + 0.5, vx: Math.cos(a) * v * 6, vy: Math.sin(a) * v * 9, r: 0.08 + Math.random() * 0.07, s: Math.random() * 6 }); }
  }
  function drawCoins(g, now) {
    if (!coins.length) return;
    const dt = Math.max(0, Math.min(0.05, (now - coinAt) / 1000)); coinAt = Math.max(coinAt, now);
    for (const c of coins) { c.vy += 14 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.s += dt; }
    coins = coins.filter((c) => c.s < 7.6 && c.y < NR + 1);
    for (const c of coins) {
      const sq = Math.abs(Math.cos(c.s * 5)), r = c.r * cell;
      g.fillStyle = "#ffc928"; g.strokeStyle = "#a8780f"; g.lineWidth = 1.5;
      g.beginPath(); g.ellipse(c.x * cell, c.y * cell, Math.max(1, r * sq), r, 0, 0, 7); g.fill(); g.stroke();
    }
  }
  function drawMap(now = performance.now()) {
    if (!mapOn) return;
    if (!mapDesk) buildMap();
    renderTop(now);
    layout(); drawBase();
    const g = cv.getContext("2d"), w = cv._w, h = cv._h, sc = cell / PLOT;
    const X = (x) => (x + HALF) * sc - C0 * cell, Z = (z) => (z + HALF) * sc - R0 * cell;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(base, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, dpr * OFF, dpr * OFF);
    g.textAlign = "center"; g.textBaseline = "middle";
    for (const pr of ctx.net.peers.values()) { g.fillStyle = "#9fd4ff"; g.strokeStyle = "#000"; g.lineWidth = 1; g.beginPath(); g.arc(X(pr.pos.x), Z(pr.pos.z), cell * 0.12, 0, 7); g.fill(); g.stroke(); }
    const t = ctx.V.chassis.translation();
    g.fillStyle = "#fff"; g.strokeStyle = "#000"; g.lineWidth = 2; g.beginPath(); g.arc(X(t.x), Z(t.z), cell * 0.14, 0, 7); g.fill(); g.stroke();
    g.font = `bold ${Math.round(Math.max(10, cell * 0.22))}px system-ui`; g.lineWidth = 3; g.strokeText("YOU", X(t.x), Z(t.z) - cell * 0.3); g.fillText("YOU", X(t.x), Z(t.z) - cell * 0.3);
    drawSpot(g, now, w, h);
    // the plot under the mouse (click: put it up next), or the one an "up next" chip points at
    for (const [id, dash] of [[hoverId, true], [chipHover, false]]) {
      if (id < 0 || (S.lot && S.lot.p === id) || (dash && !nominable(id))) continue;
      const p = plots[id], x = PX(p), y = PZ(p);
      g.save(); g.strokeStyle = "#fff"; g.lineWidth = 2; if (dash) g.setLineDash([4, 3]); else { g.shadowColor = "#fff"; g.shadowBlur = 10; }
      g.strokeRect(x + 2, y + 2, cell - 4, cell - 4); g.restore();
      if (dash && S.queue[0] !== id) { g.fillStyle = "#fff"; g.font = `900 ${Math.round(cell * 0.42)}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("+", x + cell / 2, y + cell / 2 + 1); }
    }
    drawCoins(g, now);
    updateDesk(mapDesk, now);
  }
  // the top line: the year's auction, what's up next (small, with a locator), the legend under the map
  function renderTop(now) {
    if (now - topAt > 1000) { topAt = now; const st = $("status"), r = st && st.getBoundingClientRect(); elMap.querySelector(".pm-top").style.paddingLeft = (r && r.width ? r.right + 4 : 0) + "px"; }
    const auction = !S.season && S.phase === "auction";
    setT(elMap.querySelector(".pm-title"), S.season ? dateText() : auction ? `Year ${S.year + 1} land auction` : `Year ${S.year + 1} · testing time`);
    let nx = "";
    if (auction) {
      const ids = S.queue.slice(0, 3);
      nx = (ids.length ? `<span class="lbl">Up next</span>` : "") + ids.map((id) => {
        const p = plots[id], b = bestTest(p);
        return `<span class="nx${id === flashNom && now < flashUntil ? " new" : ""}" data-id="${id}"><i class="loc"><i style="left:${(((p.px - C0 + 0.5) / NC) * 100).toFixed(1)}%;top:${(((p.pz - R0 + 0.5) / NR) * 100).toFixed(1)}%"></i></i><b>${p.name}</b>${b !== null ? `<i class="tdot" style="background:${gradeHex(b)}"></i>` : ""}</span>`;
      }).join("");
    }
    setH(elMap.querySelector(".pm-next"), nx);
    const n = (o) => S.owner.filter((v) => v === o).length, F = ctx.factory;
    let lg = OUTFITS.map((by) => `<span><i style="background:${WHO[by].color}"></i>${by === 1 ? "Yours" : WHO[by].short} ${n(by)}</span>`).join("");
    if (!S.season && S.phase === "test") lg += `<span><i class="ol"></i>On this year's auction: test here</span>`;
    if (F.S.samples.length) lg += `<span><i class="dot"></i>Your tests (colour = gold found)</span>`;
    if (S.known.some((v) => v)) lg += `<span><i class="disc">3</i>Rating, after a year's work</span>`;
    if (!S.season) lg += `<span class="hint">Click a free plot: ${auction ? "put it up next" : "put it on the auction first"}</span>`;
    setH(elMap.querySelector(".pm-legend"), lg);
  }

  // the context line about the ground under you: short, and only for a few seconds after you drive onto a
  // plot (the outline on the ground says the rest); a rival's plot always says so while you try to dig
  let lineId = -1, lineAt = 0;
  function promptLine(x, z) {
    const p = plotAt(x, z), now = performance.now();
    if (!p) { lineId = -1; return ""; }
    if (p.id !== lineId) { lineId = p.id; lineAt = now; }
    const testable = !S.season && S.phase === "test" && S.tests > 0 && !S.owner[p.id];
    if (now - lineAt > 4500 && !testable) return "";
    const o = S.owner[p.id];
    if (o === 1) return `<span class="sub">Plot ${p.name} &middot;</span> <b style="color:${CREW_COLOR}">yours</b> ${stars(ratingOf(p))}`;
    if (o >= 2) return `<span class="sub">Plot ${p.name} &middot;</span> <b style="color:${RIVALS[o - 2].color}">${RIVALS[o - 2].short}'s</b> <span class="sub">(no digging)</span>`;
    return testable ? `<span class="sub">Plot ${p.name} &middot;</span> <b style="color:#ff9a3c">test here:</b> <span class="sub">dig a bucketful, pan it at the creek</span>` : `<span class="sub">Plot ${p.name} &middot; unleased</span>`;
  }

  let newsSeen = 0;
  // land office news: on the map while it's open, a short message otherwise
  // (during the auction it's on the map, or on the land office card, so it doesn't flash over the screen)
  function showNews() { if (S.news !== newsSeen) { newsSeen = S.news; if (ctx.running && S.newsText && !mapOn && (S.season || S.phase !== "auction")) ctx.hud.showBanner(`<b>Land office</b>${S.newsText}`, 3200, "office"); } }
  function frame(now) {
    drawFlags(); drawOutline(now); drawOwned(now); listen(now);
    if (S.phase !== lastPhase) {                     // the map pops up for an auction, and goes (after the last SOLD) when it's over
      if (S.phase === "auction" && !mapOn && ctx.running) { autoMap = true; setMap(true); }
      else if (S.phase === "test" && mapOn && autoMap) closeAt = Math.max(now + 300, soldAt + RESULT_MS + 300);
      lastPhase = S.phase;
    }
    if (closeAt && now >= closeAt) {
      closeAt = 0;
      if (mapOn && autoMap && S.phase === "test") { autoMap = false; setMap(false); if (S.newsText) ctx.hud.showBanner(`<b>Land office</b>${S.newsText}`, 4000, "office"); }
    }
    renderPanel(now); drawMap(now);
  }

  // ---------- state for saves and for the host to send everyone ----------
  function getState() {
    const L = S.lot, r1 = (v) => Math.round(v * 10) / 10;
    return { cash: Math.round(S.cash), diff: S.diff, own: S.owner, paid: S.paid, passed: S.passed, known: S.known, tests: S.tests, phase: S.phase, season: S.season, year: S.year, month: Math.round(S.month * 1000) / 1000, crewDone: S.crewDone,
      t: r1(S.t), queue: S.queue, lot: L ? { p: L.p, bid: L.bid, by: L.by, left: r1(L.left), hist: L.hist } : null, sold: S.sold || null, gapAt: r1(S.gapAt), spent: S.spent, yearWins: S.yearWins, news: S.news, newsText: S.newsText };
  }
  const okArr = (a, f) => Array.isArray(a) && a.length === plots.length && a.every(f);
  function setState(st, live = true) {
    if (!st || typeof st !== "object") return;
    if (Number.isFinite(st.cash)) S.cash = st.cash;
    if (DIFF[st.diff]) S.diff = st.diff;
    if (okArr(st.own, (v) => Number.isInteger(v) && v >= 0 && v <= 3)) S.owner = st.own.slice();
    if (okArr(st.paid, Number.isFinite)) S.paid = st.paid.slice();
    if (okArr(st.passed, Number.isInteger)) S.passed = st.passed.slice();
    if (okArr(st.known, (v) => v === 0 || v === 1)) S.known = st.known.slice();
    if (Number.isInteger(st.tests)) S.tests = Math.max(0, Math.min(TESTS, st.tests));
    if (st.phase === "test" || st.phase === "auction") S.phase = st.phase;
    if (typeof st.season === "boolean") S.season = st.season;
    for (const k of ["t", "gapAt"]) if (Number.isFinite(st[k])) S[k] = st[k];
    if (Number.isInteger(st.year) && st.year >= 0) S.year = st.year;
    if (Number.isFinite(st.month)) S.month = Math.max(0, Math.min(12, st.month));
    if (typeof st.crewDone === "boolean") S.crewDone = st.crewDone;
    if (Array.isArray(st.queue)) S.queue = st.queue.filter((v) => Number.isInteger(v) && plots[v]).slice(0, 99);
    const l = st.lot;
    const hist = l && Array.isArray(l.hist) ? l.hist.filter((h) => Array.isArray(h) && h.length === 2 && h.every(Number.isFinite)).slice(0, 5) : [];
    S.lot = l && plots[l.p] && [l.bid, l.by, l.left].every(Number.isFinite) ? { p: l.p, bid: l.bid, by: l.by, left: l.left, at: S.t, hist, react: [0, 0] } : null;
    const sd = st.sold;
    if (sd && plots[sd.p] && [sd.by, sd.bid, sd.n].every(Number.isFinite)) S.sold = { p: sd.p, by: sd.by, bid: sd.bid, n: sd.n };
    if (st.yearWins && typeof st.yearWins === "object") { S.yearWins = {}; for (const k of ["1", "2", "3"]) if (Number.isInteger(st.yearWins[k])) S.yearWins[k] = Math.max(0, Math.min(YEAR_PLOTS, st.yearWins[k])); }
    if (Array.isArray(st.spent) && st.spent.length === 2 && st.spent.every(Number.isFinite)) S.spent = st.spent.slice();
    if (Number.isInteger(st.news)) { S.newsText = typeof st.newsText === "string" ? st.newsText.slice(0, 200) : ""; S.news = st.news; if (live) showNews(); else newsSeen = S.news; }
    if (!live) lastPhase = S.phase;                  // a loaded game doesn't pop the map up by itself
    renderPanel();
  }
  // a fresh claim picks its difficulty; a loaded one keeps the one it was started with
  function setDifficulty(d) { if (DIFF[d]) { S.diff = d; S.dirty = true; } }
  addEventListener("resize", () => { if (mapOn) drawMap(); });

  return { S, plots, PRICE, WORK, TESTS, RIVALS, DIFF, MONTHS, sell, plotAt, plotIdAt, digMode, canWork, step, frame, bid, toggleMap, request, useTest, sellGold, promptLine,
    getState, setState, setDifficulty, rivalMax, ratingOf, markSeasonWorked, officeValue, nextBid, mayBid, money, renderPanel, get mapOn() { return mapOn; } };
}
