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
const LOT_TIME = 20, SNIPE = 6, LOT_GAP = 3, AUCTION_LOTS = 9;
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const RIVALS = [
  { name: "Blackjack Mining Co.", short: "Blackjack", color: "#e0523f" },
  { name: "Iron Pan Partners", short: "Iron Pan", color: "#b07be6" },
];
export const CREW_COLOR = "#46c46e";
export const DIFF = {
  easy: { name: "Easy", insight: 0, greed: 0.25, appetite: 0.5, budget: 50000 },
  normal: { name: "Normal", insight: 0.35, greed: 0.35, appetite: 0.7, budget: 90000 },
  hard: { name: "Hard", insight: 0.7, greed: 0.45, appetite: 0.9, budget: 140000 },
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
    return Math.floor((est * WORK * PRICE * d.greed * (0.8 + 0.4 * h2(p.id * 7 + r * 13, 91))) / 100) * 100;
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
  function openLot(p) { S.lot = { p, bid: 0, by: 0, left: LOT_TIME, react: [0, 0] }; S.dirty = true; }
  function place(by, amt) { const L = S.lot; L.bid = amt; L.by = by; L.left = Math.max(L.left, SNIPE); L.react = [0, 0]; S.dirty = true; }
  function closeLot() {
    const L = S.lot, p = plots[L.p];
    if (L.by) {
      S.owner[p.id] = L.by; S.paid[p.id] = L.bid; S.yearWins[L.by] = wins(L.by) + 1;
      if (L.by === 1) S.cash -= L.bid; else S.spent[L.by - 2] += L.bid;
      news(`${L.by === 1 ? "Your crew" : RIVALS[L.by - 2].name} leased plot ${p.name} for ${money(L.bid)}`);
      if (L.by === 1 && ctx.onEvent) ctx.onEvent("leased", p.id);
    } else { S.passed[p.id]++; news(`No bids on plot ${p.name}`); }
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
      if (!L.react[r]) L.react[r] = S.t + Math.min(1.2 + Math.random() * 2.8, Math.max(0.2, L.left - 0.6));
      else if (S.t >= L.react[r]) { place(r + 2, amt); break; }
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
  const COLOR_OF = (id) => (S.lot && S.lot.p === id ? "#ffc928" : ownerColor(id) || (S.queue.includes(id) ? "#ff9a3c" : "#9aa1a8"));
  let flagKey = "";
  function drawFlags() {
    const key = S.owner.join("") + "|" + S.queue.join(",") + "|" + (S.lot ? S.lot.p : -1);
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

  // ---------- the land office card (right): only before and during the year's auction ----------
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const elA = $("auction"), elMap = $("plotmap");
  const K = (k) => ctx.io.K(k);
  const stars = (n) => (n ? `<span class="stars">${"&#9733;".repeat(n)}<span style="opacity:.25">${"&#9733;".repeat(5 - n)}</span></span>` : "");
  const mmss = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  const dots = () => `<span class="dots">${Array.from({ length: TESTS }, (_, k) => `<span style="color:${k < S.tests ? "#ffe48a" : "rgba(255,255,255,.25)"}">&#9679;</span>`).join("")}</span>`;
  function crewSamples(p) {
    const F = ctx.factory, x0 = p.x - PLOT / 2, z0 = p.z - PLOT / 2;
    const ss = F.S.samples.filter((s) => s.x >= x0 && s.x < x0 + PLOT && s.z >= z0 && s.z < z0 + PLOT);
    if (!ss.length) return "";
    const best = Math.max(...ss.map((s) => s.g));
    return `your test: <b style="color:#${F.gradeColor(best).getHexString()}">${best.toFixed(1)} g/m&sup3;</b>`;
  }
  const bidder = (by) => (by ? `<b style="color:${by === 1 ? CREW_COLOR : RIVALS[by - 2].color}">${by === 1 ? "your crew" : RIVALS[by - 2].short}</b>` : "");
  const bidLabel = (L, amt) => (L.by === 1 ? "You're winning" : !mayBid(1) ? (S.crewDone ? "Done bidding" : `You have your ${YEAR_PLOTS} plots`) : `${K("N")} Bid ${money(amt)}`);
  const canBid = (L, amt) => L.by !== 1 && mayBid(1) && S.cash >= amt;
  const GO_TIP = "Skip your other tests and start the land auction now.";
  const DONE_TIP = "Stop bidding this year. The rivals finish the auction, then the year starts.";
  let panelKey = "";
  function renderPanel() {
    if (!elA) return;
    const show = ctx.running && !(ctx.build && ctx.build.B.on) && !mapOn && !S.season;
    elA.style.display = show ? "block" : "none";
    if (!show) { panelKey = ""; return; }
    const L = S.lot;
    let html = `<h2>Land office</h2>`;
    if (L) {
      const p = plots[L.p], amt = nextBid(L), cs = crewSamples(p);
      html += `<div class="lot"><span class="big">Plot ${p.name}</span> ${stars(ratingOf(p))} <span class="time">${mmss(L.left)}</span><br>${L.by ? `${money(L.bid)} ${bidder(L.by)}` : '<span class="sub">no bids yet</span>'}${cs ? `<div class="sub">${cs}</div>` : ""}`
        + `<button class="btn go" id="bidBtn" ${canBid(L, amt) ? "" : "disabled"}>${bidLabel(L, amt)}</button></div>`;
    } else if (S.phase === "test") html += `<div>Tests left ${dots()}</div><div class="sub">The auction starts when they're used.</div><button class="btn go" id="goBtn" data-tip="${GO_TIP}">Start auction</button>`;
    else html += `<div class="sub">Next plot coming up&hellip;</div>`;
    if (S.phase === "auction") html += `<div class="sub" style="margin-top:6px">Won ${wins(1)} of ${YEAR_PLOTS} this year</div>${mayBid(1) && canQuit() ? `<button class="btn" id="doneBtn" data-tip="${DONE_TIP}">I'm done bidding</button>` : ""}`;
    if (S.phase === "auction" && S.newsText) html += `<div class="sub" style="margin-top:6px;color:#dfe5ec">${esc(S.newsText)}</div>`;
    const key = html.replace(/<span class="time">[^<]*<\/span>/, "");
    if (key === panelKey) { const t = elA.querySelector(".time"); if (t && L) t.textContent = mmss(L.left); return; }
    panelKey = key;
    elA.innerHTML = html;
    const b = $("bidBtn"); if (b) b.onclick = bid;
    const g = $("goBtn"); if (g) g.onclick = () => ask({ a: "go" });
    const d = $("doneBtn"); if (d) d.onclick = () => ask({ a: "done" });
  }
  function sell() { ask({ a: "sell", g: ctx.factory.S.bank }); }

  // ---------- the map: takes over the screen (and opens by itself when an auction starts) ----------
  let mapOn = false, autoMap = false, lastPhase = S.phase;
  function setMap(on) {
    mapOn = on; elMap.style.display = on ? "flex" : "none";
    document.body.classList.toggle("mapping", on);
    if (!on) ctx.hud.tip("");
    sideKey = ""; renderPanel(); if (on) drawMap();
  }
  function toggleMap() { autoMap = false; setMap(!mapOn); }
  // the floor's plots only: crop the 16x16 grid to the squares that hold any
  const pxs = plots.map((p) => p.px), pzs = plots.map((p) => p.pz);
  const C0 = Math.min(...pxs), C1 = Math.max(...pxs), R0 = Math.min(...pzs), R1 = Math.max(...pzs), NC = C1 - C0 + 1, NR = R1 - R0 + 1;
  let cell = 40, sideKey = "";
  function layout(cv) {
    const side = Math.min(360, Math.max(250, innerWidth * 0.27));
    cell = Math.max(18, Math.floor(Math.min((innerWidth - side - 72) / NC, (innerHeight - 84) / NR)));
    if (cv.width !== NC * cell || cv.height !== NR * cell) { cv.width = NC * cell; cv.height = NR * cell; }
    elMap.querySelector(".side").style.width = side + "px";
  }
  const idAtCanvas = (cv, e) => {
    const r = cv.getBoundingClientRect(), px = C0 + Math.floor(((e.clientX - r.left) / r.width) * NC), pz = R0 + Math.floor(((e.clientY - r.top) / r.height) * NR);
    return px >= 0 && pz >= 0 && px < NP && pz < NP ? byCell[pz * NP + px] : -1;
  };
  // one line about a plot, for the map's hover tip
  function plotTip(id) {
    const p = plots[id], o = S.owner[id], n = ratingOf(p), cs = crewSamples(p), q = S.queue.indexOf(id);
    const who = o === 1 ? `<span style="color:${CREW_COLOR}">your crew's</span>` : o >= 2 ? `<span style="color:${RIVALS[o - 2].color}">${RIVALS[o - 2].short}'s</span>` : "unleased";
    const what = S.lot && S.lot.p === id ? "on auction now" : q >= 0 ? `up for auction (#${q + 1})` : "";
    const act = !o && !S.season && !(S.lot && S.lot.p === id) ? "<br><span style=\"color:#c9d1da\">Click to put it up next.</span>" : "";
    return `<b>Plot ${p.name}</b> &middot; ${who}${what ? ` &middot; ${what}` : ""}${n ? ` &middot; ${stars(n)}` : ""}${cs ? `<br>${cs}` : ""}${act}`;
  }
  function drawMap() {
    if (!mapOn) return;
    if (!elMap.querySelector("canvas")) {
      elMap.innerHTML = `<div class="side"></div><canvas></canvas><button class="btn closer" id="mClose">Close <kbd>M</kbd></button>`;
      const cv = elMap.querySelector("canvas");
      cv.onclick = (e) => { const id = idAtCanvas(cv, e); if (id >= 0 && !S.owner[id]) ask({ a: "nominate", p: id }); };
      cv.onmousemove = (e) => { const id = idAtCanvas(cv, e); ctx.hud.tip(id >= 0 ? plotTip(id) : "", e.clientX, e.clientY); };
      cv.onmouseleave = () => ctx.hud.tip("");
      $("mClose").onclick = toggleMap;
    }
    const cv = elMap.querySelector("canvas");
    layout(cv);
    const g = cv.getContext("2d"), F = ctx.factory, sc = cell / PLOT;
    const X = (x) => (x + HALF) * sc - C0 * cell, Z = (z) => (z + HALF) * sc - R0 * cell;
    g.fillStyle = "#3d5a35"; g.fillRect(0, 0, cv.width, cv.height);
    // the creek, under everything
    g.strokeStyle = "#5fa8d8"; g.lineWidth = Math.max(4, cell * 0.4); g.lineCap = "round"; g.beginPath();
    for (let z = (R0 * PLOT - HALF) - PLOT, k = 0; z <= (R1 + 2) * PLOT - HALF; z += 4, k++) { const x = X(claim.creekX(z)), y = Z(z); k ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
    for (const p of plots) {
      const x = (p.px - C0) * cell, y = (p.pz - R0) * cell, oc = ownerColor(p.id);
      g.fillStyle = oc || "rgba(186,196,120,.55)"; g.globalAlpha = oc ? 0.6 : 1; g.fillRect(x + 1, y + 1, cell - 2, cell - 2); g.globalAlpha = 1;
      g.strokeStyle = "rgba(255,255,255,.22)"; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
      // the rating in a disc: black for unleased, the holder's colour for leased
      const r = cell * 0.3, n = ratingOf(p);
      if (n) {
        g.fillStyle = oc || "#15181c"; g.beginPath(); g.arc(x + cell / 2, y + cell / 2, r, 0, 7); g.fill();
        g.fillStyle = "#fff"; g.font = `bold ${Math.round(r * 1.15)}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(n), x + cell / 2, y + cell / 2 + 1);
      }
    }
    for (const s of F.S.samples) { g.fillStyle = "#" + F.gradeColor(s.g).getHexString(); g.strokeStyle = "#000"; g.lineWidth = 1; g.beginPath(); g.arc(X(s.x), Z(s.z), Math.max(3, cell * 0.08), 0, 7); g.fill(); g.stroke(); }
    const ring = (id, color, w) => { const p = plots[id]; g.strokeStyle = color; g.lineWidth = w; g.strokeRect((p.px - C0) * cell + w / 2, (p.pz - R0) * cell + w / 2, cell - w, cell - w); };
    g.textAlign = "left"; g.textBaseline = "top";
    S.queue.forEach((id, k) => { ring(id, "#ff9a3c", 2); const p = plots[id]; g.fillStyle = "#ffb070"; g.font = `bold ${Math.max(10, Math.round(cell * 0.24))}px system-ui`; g.fillText(String(k + 1), (p.px - C0) * cell + 4, (p.pz - R0) * cell + 3); });
    if (S.lot) ring(S.lot.p, "#ffc928", Math.max(4, cell * 0.1));
    g.textAlign = "center"; g.textBaseline = "middle";
    for (const pr of ctx.net.peers.values()) { g.fillStyle = "#9fd4ff"; g.strokeStyle = "#000"; g.lineWidth = 1; g.beginPath(); g.arc(X(pr.pos.x), Z(pr.pos.z), cell * 0.12, 0, 7); g.fill(); g.stroke(); }
    const t = ctx.V.chassis.translation();
    g.fillStyle = "#fff"; g.strokeStyle = "#000"; g.lineWidth = 2; g.beginPath(); g.arc(X(t.x), Z(t.z), cell * 0.15, 0, 7); g.fill(); g.stroke();
    g.font = `bold ${Math.round(cell * 0.24)}px system-ui`; g.lineWidth = 3; g.strokeText("YOU", X(t.x), Z(t.z) - cell * 0.32); g.fillText("YOU", X(t.x), Z(t.z) - cell * 0.32);
    renderSide();
  }
  function renderSide() {
    const L = S.lot, el = elMap.querySelector(".side");
    const n = (o) => S.owner.filter((v) => v === o).length;
    let h = `<h2>${S.season ? dateText() : `Year ${S.year + 1} land auction`}</h2>`;
    if (L) {
      const p = plots[L.p], amt = nextBid(L), cs = crewSamples(p);
      h += `<div class="big">Plot ${p.name} ${stars(ratingOf(p))}</div>${cs ? `<div class="sub">${cs}</div>` : ""}`
        + `<div class="clock time">${mmss(L.left)}</div><div class="bid">${L.by ? `${money(L.bid)} ${bidder(L.by)}` : '<span class="sub" style="font-size:inherit">No bids yet</span>'}</div>`
        + `<button id="mBid" class="btn go" ${canBid(L, amt) ? "" : "disabled"}>${bidLabel(L, amt)}</button>`;
    } else if (S.season) {
      h += `<div class="sub">Plots you hold carry over. The next land auction is at the start of Year ${S.year + 2}.</div>`;
    } else if (S.phase === "test") {
      h += `<div class="big">Tests left ${dots()}</div><div class="sub">Pan a bucketful from an unleased plot to test it.</div><button id="mGo" class="btn go" data-tip="${GO_TIP}">Start auction</button>`;
    } else h += `<div class="big">Next plot&hellip;</div>`;
    if (!S.season && S.phase === "auction") h += `<div>You've won <b>${wins(1)} of ${YEAR_PLOTS}</b> this year ${mayBid(1) && canQuit() ? `<button class="btn" id="mDone" data-tip="${DONE_TIP}">I'm done bidding</button>` : ""}</div>`;
    h += `<div class="row"><span><i style="background:${CREW_COLOR}"></i>You ${n(1)}</span>${RIVALS.map((r, k) => `<span data-tip="${r.name}"><i style="background:${r.color}"></i>${r.short} ${n(k + 2)}</span>`).join("")}</div>`;
    h += S.season ? "" : `<div class="sub"><span style="color:#ff9a3c">&#9633;</span> up next &nbsp; <span style="color:#ffc928">&#9632;</span> on auction &nbsp; Click a plot to put it up next.</div>`;
    h += `<div class="news">${!S.season && S.newsText ? esc(S.newsText) : ""}</div>`;
    const key = h.replace(/<div class="clock time">[^<]*<\/div>/, "");
    if (key === sideKey) { const c = el.querySelector(".time"); if (c && L) c.textContent = mmss(L.left); return; }
    sideKey = key; el.innerHTML = h;
    const b = $("mBid"); if (b) b.onclick = bid;
    const g = $("mGo"); if (g) g.onclick = () => ask({ a: "go" });
    const d = $("mDone"); if (d) d.onclick = () => ask({ a: "done" });
  }

  // the context line about the ground under you: short, and only for a few seconds after you drive onto a
  // plot (the outline on the ground says the rest); a rival's plot always says so while you try to dig
  let lineId = -1, lineAt = 0;
  function promptLine(x, z) {
    const p = plotAt(x, z), now = performance.now();
    if (!p) { lineId = -1; return ""; }
    if (p.id !== lineId) { lineId = p.id; lineAt = now; }
    if (now - lineAt > 4500) return "";
    const o = S.owner[p.id];
    if (o === 1) return `<span class="sub">Plot ${p.name} &middot;</span> <b style="color:${CREW_COLOR}">yours</b> ${stars(ratingOf(p))}`;
    if (o >= 2) return `<span class="sub">Plot ${p.name} &middot;</span> <b style="color:${RIVALS[o - 2].color}">${RIVALS[o - 2].short}'s</b> <span class="sub">(no digging)</span>`;
    return `<span class="sub">Plot ${p.name} &middot; unleased${S.tests && !S.season ? " &middot; you can test here" : ""}</span>`;
  }

  let newsSeen = 0;
  // land office news: on the map while it's open, a short message otherwise
  // (during the auction it's on the map, or on the land office card, so it doesn't flash over the screen)
  function showNews() { if (S.news !== newsSeen) { newsSeen = S.news; if (ctx.running && S.newsText && !mapOn && (S.season || S.phase !== "auction")) ctx.hud.showBanner(`<b>Land office</b>${S.newsText}`, 3200, "office"); } }
  let drawAt = 0;
  function frame(now) {
    drawFlags(); drawOutline(now);
    if (S.phase !== lastPhase) {                     // the map pops up for an auction, and goes when it's over
      if (S.phase === "auction" && !mapOn && ctx.running) { autoMap = true; setMap(true); }
      else if (S.phase === "test" && mapOn && autoMap) { autoMap = false; setMap(false); if (S.newsText) ctx.hud.showBanner(`<b>Land office</b>${S.newsText}`, 4000, "office"); }
      lastPhase = S.phase;
    }
    if (now - drawAt > 200) { drawAt = now; renderPanel(); drawMap(); }
  }

  // ---------- state for saves and for the host to send everyone ----------
  function getState() {
    const L = S.lot, r1 = (v) => Math.round(v * 10) / 10;
    return { cash: Math.round(S.cash), diff: S.diff, own: S.owner, paid: S.paid, passed: S.passed, known: S.known, tests: S.tests, phase: S.phase, season: S.season, year: S.year, month: Math.round(S.month * 1000) / 1000, crewDone: S.crewDone,
      t: r1(S.t), queue: S.queue, lot: L ? { p: L.p, bid: L.bid, by: L.by, left: r1(L.left) } : null, gapAt: r1(S.gapAt), spent: S.spent, yearWins: S.yearWins, news: S.news, newsText: S.newsText };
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
    S.lot = l && plots[l.p] && [l.bid, l.by, l.left].every(Number.isFinite) ? { p: l.p, bid: l.bid, by: l.by, left: l.left, react: [0, 0] } : null;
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
