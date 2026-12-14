// Plots, the land office, land auctions and the calendar.
//
// The valley floor is cut into 32 m lease plots. Each plot's true worth is the gold really under it; the land
// office keeps a rough private estimate (what the rivals bid on). The crew sees no rating at all until a plot
// has been worked for a year; then it shows its real 1-5 rating. Rivals are formulas, not agents: each will
// pay up to (its estimate of the plot) x (its greed), and the difficulty decides how well it reads the ground.
//
// How a claim runs, year by year:
//  - Each year opens with the land auction (time stops). Every unleased plot is on the board. The outfits take
//    turns, the poorest first: claim a free plot, or outbid whoever holds one (they then pick again). When
//    every outfit holds a plot the round ends and those are leased. Three rounds, so up to 3 plots each.
//  - Then the year runs, month by month. Plots you hold carry over. During the year the crew has 3 test pans
//    for unleased plots: scouting for the next auction. At the year's end, worked plots show their real rating.
//
// The host runs all of it; everyone else gets the state in the regular update and asks the host to act.
export const PLOT = 32;                 // metres a side
export const PRICE = 50;                // $ a gram (one fixed price until the two buyers arrive in phase 2)
export const WORK = 250;                // m3 a crew can wash from one plot in a lease: what a plot's worth is reckoned on
export const TESTS = 3;                 // test pans the crew gets each year (for unleased plots: scouting for the next auction)
export const YEAR_PLOTS = 3;            // plots each outfit (the crew too) can win in a year's auction
export const MONTH = 120;               // seconds of play in a month (a year is 24 minutes)
export const START_CASH = 10000;
const RIVAL_THINK = 1.3;  // seconds a rival takes over its turn
const ROUND_GAP = 3.5;    // the results between rounds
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
  const stepOf = (bid) => r100(Math.max(500, bid * 0.15));     // the least you can outbid by
  const plotIdAt = (x, z) => {
    const px = Math.floor((x + HALF) / PLOT), pz = Math.floor((z + HALF) / PLOT);
    return px < 0 || pz < 0 || px >= NP || pz >= NP ? -1 : byCell[pz * NP + px];
  };
  const plotAt = (x, z) => { const i = plotIdAt(x, z); return i < 0 ? null : plots[i]; };

  // ---------- state (the host's is the real one) ----------
  // season: the year is running (months tick). Otherwise the year's land auction is on (S.auc).
  const S = {
    cash: START_CASH, diff: "normal", owner: plots.map(() => 0), paid: plots.map(() => 0), passed: plots.map(() => 0), known: plots.map(() => 0),
    tests: TESTS, phase: "auction", season: false, year: 0, month: 0, yearWins: {}, crewDone: false,
    t: 0, auc: null, gapAt: 0, spent: [0, 0], last: null, news: 0, newsText: "", dirty: true,
  };
  const D = () => DIFF[S.diff] || DIFF.normal;
  const host = () => ctx.net.isHost();
  const OUTFITS = [1, ...RIVALS.map((_, r) => r + 2)];
  const freeLeft = () => plots.some((p) => !S.owner[p.id]);
  const wins = (by) => S.yearWins[by] || 0;
  const holdsAny = (by) => S.owner.includes(by);
  const canQuit = () => holdsAny(1) || S.cash < MIN_BID;
  const dateText = () => (S.season ? `Year ${S.year + 1}, ${MONTHS[Math.min(11, Math.floor(S.month))]}` : `Year ${S.year + 1} land auction`);
  const purse = (by) => (by === 1 ? S.cash : D().budget - S.spent[by - 2]);

  // rivals: the most they'd pay for a plot (fixed by the seed and the difficulty)
  function rivalMax(r, p) {
    const d = D(), est = p.officeG + (p.trueG - p.officeG) * d.insight;
    const want = est * WORK * PRICE * d.greed * (0.8 + 0.4 * h2(p.id * 7 + r * 13, 91));
    // never more than a plot is worth to an outfit this year: a cap set by the difficulty that grows as the
    // claim gets richer (so a $10k crew can always contest a plot in Year 1), scaled a little by the plot's promise
    const cap = d.cap * (1 + 0.6 * S.year) * (0.75 + 0.1 * p.nug);
    return Math.floor(Math.min(want, cap) / 100) * 100;
  }
  // a plot's rating: none until it's been worked for a year (0 = unrated)
  const ratingOf = (p) => (S.known[p.id] ? p.trueNug : 0);
  // at the end of a year, every plot that was leased in it gets its real rating
  function markSeasonWorked() { S.owner.forEach((o, i) => { if (o) S.known[i] = 1; }); S.dirty = true; }
  function news(text) { S.news++; S.newsText = text; S.dirty = true; showNews(); }

  // ---------- the land auction (one board of plots, everyone bids on it in turn) ----------
  // The year's plots all lie on the board at once. The outfits take turns, the poorest first. On its turn an
  // outfit with no plot this round either claims a free plot at the opening price or outbids whoever holds one;
  // the outfit it bumps has no plot again and picks anew on its next turn. An outfit holding a plot sits its
  // turn out. When every outfit holds one, the round ends and those plots are leased. Three rounds a year.
  const A = () => S.auc;
  const boardIdx = (id) => (A() ? A().board.indexOf(id) : -1);
  const heldBy = (by) => (A() ? A().hold.indexOf(by) : -1);
  const priceOf = (i) => (A().hold[i] ? A().price[i] + stepOf(A().price[i]) : A().price[i]);   // what it costs to take plot i now
  const crewCanPay = () => A() && A().board.some((id, i) => A().hold[i] !== 1 && priceOf(i) <= S.cash);
  // still in this year's auction: not finished its plots, not out (done, broke, or a rival that has nothing it can take)
  const inAuction = (by) => wins(by) < YEAR_PLOTS && !A().out.includes(by) && !(by === 1 && S.crewDone);
  // needs a turn this round: in, holds nothing, and can pay for something
  const needsTurn = (by) => inAuction(by) && heldBy(by) < 0 && (by !== 1 || crewCanPay());
  const whoseTurn = () => (A() && !S.season && S.t >= S.gapAt ? A().order[A().turn] : 0);
  const mayBid = (by) => !S.season && !!A() && whoseTurn() === by && needsTurn(by);
  function poorestFirst() { return [...OUTFITS].sort((a, b) => purse(a) - purse(b) || a - b); }
  function nextTurn() {
    const a = A();
    for (let k = 1; k <= OUTFITS.length; k++) { const j = (a.turn + k) % OUTFITS.length; if (needsTurn(a.order[j])) { a.turn = j; a.at = S.t; S.dirty = true; return; } }
  }
  function startAuction() {
    // the board: the whole valley, every unleased plot
    const board = plots.filter((p) => !S.owner[p.id]).map((p) => p.id);
    S.season = false; S.phase = "auction"; S.yearWins = {}; S.crewDone = false;
    S.auc = { board, price: board.map(() => MIN_BID), hold: board.map(() => 0), order: poorestFirst(), turn: 0, round: 1, at: S.t, out: [], res: [], n: 0 };
    S.auc.turn = Math.max(0, S.auc.order.findIndex((by) => needsTurn(by)));
    S.gapAt = S.t + 1; S.dirty = true;
    news(`The Year ${S.year + 1} land auction is on: all ${board.length} unleased plots, ${YEAR_PLOTS} rounds. The poorest outfit picks first.`);
  }
  function bidOn(by, id) {
    const a = A(), i = boardIdx(id), amt = priceOf(i), bumped = a.hold[i];
    a.price[i] = amt; a.hold[i] = by; a.n++;
    S.last = { by, p: id, amt, bumped, n: a.n };
    news(`${by === 1 ? "Your crew" : RIVALS[by - 2].short} ${bumped ? `outbid ${bumped === 1 ? "your crew" : RIVALS[bumped - 2].short} on` : "claimed"} plot ${plots[id].name} for ${money(amt)}`);
    nextTurn();
  }
  function endRound() {
    const a = A(); a.res = [];
    a.board.forEach((id, i) => {
      const by = a.hold[i]; if (!by) { S.passed[id]++; return; }
      S.owner[id] = by; S.paid[id] = a.price[i]; S.yearWins[by] = wins(by) + 1;
      if (by === 1) S.cash -= a.price[i]; else S.spent[by - 2] += a.price[i];
      a.res.push([by, id, a.price[i]]);
      if (by === 1 && ctx.onEvent) ctx.onEvent("leased", id);
    });
    const keep = a.board.map((id, i) => !a.hold[i]);
    a.board = a.board.filter((_, i) => keep[i]); a.price = a.price.filter((_, i) => keep[i]).map(() => MIN_BID); a.hold = a.board.map(() => 0);
    a.round++; a.n++; a.order = poorestFirst(); a.turn = 0;
    const more = a.round <= YEAR_PLOTS && a.board.length && OUTFITS.some((by) => needsTurn(by));
    a.done = !more;
    if (more) a.turn = Math.max(0, a.order.findIndex((by) => needsTurn(by)));
    const r = a.res.map(([by, id, amt]) => `${by === 1 ? "you" : RIVALS[by - 2].short} ${plots[id].name} ${money(amt)}`).join(", ");
    news(`Round ${a.round - 1}: ${r || "no plots taken"}.`);
    S.gapAt = S.t + ROUND_GAP; S.dirty = true;
  }
  // a rival's turn: the plot it rates best for the price (outbidding if that's the one), or failing that the
  // cheapest free plot it can get (rivals always come away with plots); never more than its limit or budget
  function rivalTurn(by) {
    const a = A(), r = by - 2;
    let best = -1, bestScore = 0, fall = -1, fallV = -1;
    a.board.forEach((id, i) => {
      if (a.hold[i] === by) return;
      const amt = priceOf(i), v = rivalMax(r, plots[id]);
      if (S.spent[r] + amt > D().budget) return;
      if (amt <= v && v - amt >= bestScore) { bestScore = v - amt; best = i; }
      if (!a.hold[i] && v > fallV) { fallV = v; fall = i; }
    });
    const i = best >= 0 ? best : fall;
    if (i < 0) { a.out.push(by); nextTurn(); S.dirty = true; return; }
    bidOn(by, a.board[i]);
  }
  function startYear() {
    if (S.auc) { const won = wins(1); news(`The auction is over: your crew won ${won} plot${won === 1 ? "" : "s"}. Year ${S.year + 1} begins! Dig, wash and sell.`); }
    S.season = true; S.phase = "year"; S.month = 0; S.auc = null; S.dirty = true;
    if (ctx.onEvent) ctx.onEvent("season");
  }
  function endYear() {
    markSeasonWorked();
    S.year++; S.tests = TESTS; S.spent = [0, 0];   // rivals budget a year at a time
    S.dirty = true;
    if (!freeLeft()) { S.month = 0; news(`Year ${S.year + 1} begins. Every plot is leased: no auction this year.`); return; }
    news(`Year ${S.year} is over. Worked plots now show their ratings.`);
    startAuction();
  }
  function step(dt) {
    if (!ctx.running) return;
    if (!host()) { S.t += dt; if (S.season) S.month += dt / MONTH; return; }   // just the clocks, between the host's updates
    S.t += dt;
    if (S.season) {
      const m0 = Math.floor(S.month);
      S.month += dt / MONTH;
      if (S.month >= 12) endYear();
      else if (Math.floor(S.month) !== m0) S.dirty = true;
      return;
    }
    if (!A()) { if (freeLeft()) startAuction(); else startYear(); return; }
    if (S.t < S.gapAt) return;
    const a = A();
    if (a.done) return startYear();
    if (!OUTFITS.some((by) => needsTurn(by))) return endRound();
    const by = a.order[a.turn];
    if (!needsTurn(by)) return nextTurn();
    if (by !== 1 && S.t - a.at >= RIVAL_THINK) rivalTurn(by);
  }

  // ---------- what the crew can do ----------
  function crewBid(id, amt) {
    const i = boardIdx(id);
    if (S.season || !A()) return "There's no auction on.";
    if (i < 0) return "That plot isn't on this year's board.";
    if (!mayBid(1)) return S.crewDone ? "Your crew is done bidding this year." : wins(1) >= YEAR_PLOTS ? `Your crew already won its ${YEAR_PLOTS} plots this year.` : heldBy(1) >= 0 ? "You hold a plot this round: wait for the others." : "It's not your turn yet.";
    if (A().hold[i] === 1) return "That plot is already yours this round.";
    if (amt !== priceOf(i)) return "Someone bid first: try again.";
    if (S.cash < amt) return `The crew only has ${money(S.cash)}. Sell some gold first.`;
    bidOn(1, id); return "";
  }
  function crewDone() {
    if (S.season || !A()) return "";
    // a crew with no plot would sit out a whole year with nothing to dig: it has to win one first
    if (!holdsAny(1) && heldBy(1) < 0 && S.cash >= MIN_BID) return "Win at least one plot first.";
    S.crewDone = true; S.dirty = true;
    const h = heldBy(1);
    return h >= 0 ? `You keep plot ${plots[A().board[h]].name} if nobody outbids you, then sit out the rest.` : "Your crew is done bidding: the rivals finish the auction.";
  }
  function sellGold(g) {
    const F = ctx.factory, have = F.S.bank;
    g = Math.min(+g || 0, have);
    if (!(g > 0.005)) return "The crew has no gold to sell.";
    F.S.bank -= g; F.S.dirty = true; S.cash += g * PRICE; S.dirty = true;
    return `Sold ${g.toFixed(1)} g for ${money(g * PRICE)}.`;
  }
  // a test pan of an unleased plot (any time in the year): scouting for the next auction
  function useTest() {
    if (S.tests <= 0) return;
    S.tests--; S.dirty = true;
  }
  // host side of a friend's request
  function request(m) {
    if (m.a === "bid") return crewBid(m.p | 0, Math.round(+m.amt)) || "Bid placed.";
    if (m.a === "sell") return sellGold(+m.g);
    if (m.a === "try") { useTest(); return null; }
    if (m.a === "done") return crewDone() || null;
    return null;
  }
  const ask = (m) => {
    if (host()) { const msg = request(m); if (msg && msg !== "Bid placed.") ctx.hud.showBanner(`<b>Land office</b>${msg}`, 2500); }
    else ctx.net.send({ t: "to", to: ctx.net.hostId, m: { t: "fx", ...m } });
    renderPanel(); drawMap();
  };
  function bidPlot(id) { const i = boardIdx(id); if (i >= 0) ask({ a: "bid", p: id, amt: priceOf(i) }); }
  // N: on your turn, open the map (that's where you pick)
  function bid() {
    if (S.season || !A()) return ctx.hud.showBanner(`<b>No auction on</b>The next one is at the start of Year ${S.year + 2}.`, 2500);
    if (!mapOn) setMap(true);
  }

  // ---------- digging rules: who may dig where ----------
  // own: the crew's plot · free: off the valley floor (no gold) · sample: unleased, test samples left (the gold in
  // the bucket only shows the grade; it can't be kept) · rival: a rival's plot · spent: unleased, no tests left
  function digMode(x, z) {
    const id = plotIdAt(x, z);
    if (id < 0) return "free";
    const o = S.owner[id];
    return o === 1 ? "own" : o >= 2 ? "rival" : S.season && S.tests > 0 ? "sample" : "spent";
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
  // flags: the owner's colour; on the auction board, the colour of whoever holds it this round (white if free)
  const COLOR_OF = (id) => { const i = boardIdx(id); return ownerColor(id) || (i >= 0 && !S.season ? (A().hold[i] ? WHO[A().hold[i]].color : "#ffffff") : "#9aa1a8"); };
  let flagKey = "";
  function drawFlags() {
    const key = S.owner.join("") + "|" + (A() ? A().board.join(",") + "/" + A().hold.join(",") : "") + "|" + S.season;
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
  // green: yours
  const HL = [{ h: highlight(CREW_COLOR, 0.16, 0.75), pick: () => plots.filter((p) => S.owner[p.id] === 1) }];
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
  const DONE_TIP = "Stop bidding this year: keep what you have, and the rivals finish the auction.";
  let outbidUntil = 0, chipHover = -1, closeAt = 0;
  const pipAt = {};
  // what the desk shows: the board and the turns, the results between rounds, or the year
  function deskMode() {
    if (S.season || !A()) return "season";
    return S.t < S.gapAt && A().res.length ? "gap" : "turns";
  }
  function seatState(by) {
    const a = A(), h = a ? heldBy(by) : -1, turn = whoseTurn() === by && needsTurn(by);
    let out = "", why = "";
    if (wins(by) >= YEAR_PLOTS) { out = "Has 3"; why = `${by === 1 ? "Your crew has" : WHO[by].short + " has"} won its ${YEAR_PLOTS} plots this year.`; }
    else if (by === 1 && S.crewDone && h < 0) { out = "Done"; why = "Your crew is done bidding this year."; }
    else if (a && a.out.includes(by)) { out = "Out"; why = `${WHO[by].short} won't pay what's left on the board.`; }
    else if (by === 1 && h < 0 && a && !crewCanPay()) { out = "Short"; why = `The crew has ${money(S.cash)}: sell gold to bid.`; }
    const L = S.last, justBumped = L && L.bumped === by && heldBy(by) < 0, say = (k) => SAY[by][(a.n + by) % SAY[by].length][k];
    const status = out === "Has 3" ? (by === 1 ? "That's our three." : say(3)) : out === "Done" ? "We're set for the year." : out ? (by === 1 ? "Short of cash: sell gold to bid." : say(2))
      : turn ? (by === 1 ? "<b>Your turn: pick a plot on the map!</b>" : "Hmm, let me see&hellip;") : justBumped ? (by === 1 ? "Outbid! Pick again on your turn." : say(1))
      : h >= 0 ? (by === 1 ? `We're on plot <b>${plots[a.board[h]].name}</b>.` : `${say(0)} <span class="sub">(${plots[a.board[h]].name})</span>`) : "Waiting for my turn.";
    return { turn, held: h >= 0 ? money(a.price[h]) : "$0", status, out, why };
  }
  // the rivals' lines: [holding a plot, just outbid, out of money, has its three]
  const SAY = {
    2: [["Mark it down for Blackjack.", "Why, you claim-jumper!", "That's rich for my blood.", "Pleasure doing business."],
        ["There's color in that ground.", "We'll see about that.", "Not at that price.", "Blackjack is set."]],
    3: [["Iron Pan likes this one.", "Hmph. Fine.", "Til next year!", "We'll make do."],
        ["I can smell the gold.", "Back to the map, then.", "Too steep for us.", "That'll keep us busy."]],
  };
  SAY[1] = [["", "", "", ""]];
  function makeDesk(root, big) {
    root.innerHTML = `<div class="d-head"><div class="d-tag"></div><div class="d-turn"></div></div>`
      + `<div class="d-seats"><div class="bhead"><span>Bidders</span><span>Money</span><span>Bid</span></div>${OUTFITS.map((by) => `<div class="seat" data-by="${by}" style="--c:${WHO[by].color}">${emblem(by)}<span class="who"><b>${WHO[by].short}</b><span class="pips"></span></span><span class="smoney"></span><span class="sbid"></span><span class="sst"></span><span class="sout"></span></div>`).join("")}</div>`
      + `<div class="d-board"></div><div class="d-result"></div><div class="d-info"></div>`
      + `<div class="d-foot"><button class="btn d-done" data-tip="${DONE_TIP}">I'm done bidding</button></div>`;
    const q = (s) => root.querySelector(s);
    const dk = { root, big, tag: q(".d-tag"), turn: q(".d-turn"), board: q(".d-board"), result: q(".d-result"), info: q(".d-info"), foot: q(".d-foot"), seats: {}, mode: "" };
    root.querySelectorAll(".seat").forEach((el) => { dk.seats[el.dataset.by] = { el, money: el.querySelector(".smoney"), st: el.querySelector(".sst"), pips: el.querySelector(".pips"), bid: el.querySelector(".sbid"), out: el.querySelector(".sout") }; });
    q(".d-done").onclick = () => ask({ a: "done" });
    dk.board.onclick = (e) => { const b = e.target.closest(".brow"); if (b && !b.disabled) bidPlot(+b.dataset.p); };
    dk.board.onmouseover = (e) => { const b = e.target.closest(".brow"); chipHover = b ? +b.dataset.p : -1; };
    dk.board.onmouseleave = () => { chipHover = -1; };
    dk.info.onclick = (e) => { if (e.target.closest(".d-map")) setMap(true); };
    return dk;
  }
  // one row of the board: the plot, what you know of it, who holds it, the price, and what a click does
  function rowHtml(i, my) {
    const a = A(), id = a.board[i], p = plots[id], by = a.hold[i], amt = priceOf(i), w = by ? WHO[by] : null;
    const act = by === 1 ? "Yours" : !my ? (by ? `outbid ${money(amt)}` : "free") : S.cash < amt ? `need ${money(amt)}` : by ? `Outbid ${money(amt)}` : `Claim ${money(amt)}`;
    const can = my && by !== 1 && S.cash >= amt;
    return `<button class="brow${by ? " held" : ""}${by === 1 ? " mine" : ""}${can ? " can" : ""}" data-p="${id}" ${can ? "" : "disabled"} style="--c:${w ? w.color : "#e9edf1"}">`
      + `<b class="bn">${p.name}</b><span class="bf">${facts(p)}</span>`
      + `<span class="bh">${w ? emblem(by, "s") : ""}<b>${money(a.price[i])}</b></span><span class="ba">${act}</span></button>`;
  }
  function resultHtml() {
    const a = A(), r = a.res, mine = r.find((x) => x[0] === 1);
    return `<div class="stamp${mine ? " mine" : ""}" style="--c:${mine ? CREW_COLOR : "#e9edf1"}">${mine ? "Yours!" : `Round ${a.round - 1}`}</div>`
      + r.map(([by, id, amt]) => `<div class="r-line">${emblem(by, "s")}<b style="color:${WHO[by].color}">${by === 1 ? "Your crew" : WHO[by].short}</b> plot ${plots[id].name} <b>${money(amt)}</b></div>`).join("")
      + (a.done ? `<div class="sub r-next">That's the auction. The year starts&hellip;</div>` : `<div class="sub r-next">Round ${a.round} of ${YEAR_PLOTS} next</div>`);
  }
  function updateDesk(dk, now) {
    const m = deskMode(), a = A();
    if (dk.mode !== m) { dk.mode = m; dk.root.dataset.mode = m; }
    if (m === "season") {
      setH(dk.info, `<div class="d-tag">${dateText()}</div><div class="d-big">The year is on</div><div class="sub">Plots you hold carry over. Test unleased plots (${S.tests} test${S.tests === 1 ? "" : "s"} left) before the next land auction, at the start of Year ${S.year + 2}.</div>`);
      return;
    }
    const wt = whoseTurn(), my = mayBid(1);
    setT(dk.tag, `Year ${S.year + 1} land auction · round ${Math.min(m === "gap" ? a.round - 1 : a.round, YEAR_PLOTS)} of ${YEAR_PLOTS}`);
    setH(dk.turn, m === "gap" ? "Plots leased" : my ? `<b class="you">Your turn:</b> claim a free plot or outbid one` : wt === 1 ? "" : wt ? `<b style="color:${WHO[wt].color}">${WHO[wt].short}</b> is choosing&hellip;` : "&nbsp;");
    dk.root.classList.toggle("myturn", my);
    if (m === "gap") setH(dk.result, resultHtml());
    if (m === "turns") {
      if (dk.big) setH(dk.board, my ? `<div class="pick">Pick a piece of land on the map. Free plots cost ${money(MIN_BID)}; click a marked plot to outbid its holder.</div>` : "");
      else setH(dk.board, my ? `<button class="btn go d-map">Pick a plot ${K("M")}</button>` : "");
      if (!dk.big) dk.board.onclick = () => setMap(true);
    }
    for (const by of OUTFITS) {
      const s = dk.seats[by], st = seatState(by), w = wins(by);
      s.el.classList.toggle("lead", st.turn); s.el.classList.toggle("out", !!st.out);
      setT(s.money, money(purse(by)));
      setH(s.st, st.status);
      setH(s.pips, Array.from({ length: YEAR_PLOTS }, (_, k) => `<i class="${k < w ? "on" : ""}${k === w - 1 && now - (pipAt[by] || -1e9) < 900 ? " new" : ""}"></i>`).join(""));
      setT(s.bid, st.held);
      setT(s.out, st.out);
      const tip = `<b>${WHO[by].name}</b> &middot; won ${w} of ${YEAR_PLOTS} this year${st.why ? `<br>${st.why}` : ""}`;
      if (s.el.dataset.tip !== tip) s.el.dataset.tip = tip;
    }
    dk.foot.style.display = m === "turns" && inAuction(1) && canQuit() ? "block" : "none";
  }
  const desks = () => [mapOn && mapDesk, elA && elA.style.display === "block" && cardDesk].filter(Boolean);
  function fxPop(by) { for (const dk of desks()) { const s = dk.seats[by]; if (s) retrigger(s.el, "pop"); } }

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
  let lastKey = "", roundSeen = -1, wasMy = false;
  function listen(now) {
    const a = A();
    if (!a) { roundSeen = -1; wasMy = false; return; }
    const L = S.last, k = L ? `${S.year}:${L.n}` : "";
    if (L && k !== lastKey) {
      if (lastKey && ctx.running) {
        if (L.by === 1) SFX.mine();
        else if (L.bumped === 1) { SFX.outbid(); outbidUntil = now + 2500; if (!mapOn) ctx.hud.showBanner(`<b>Outbid!</b>${WHO[L.by].short} took plot ${plots[L.p].name} from you. Pick again on your turn.`, 3500, "office"); }
        else SFX.bid();
        fxPop(L.by);
      }
      lastKey = k;
    }
    if (a.round !== roundSeen) {
      if (roundSeen >= 0 && a.res.length && ctx.running) {
        const mine = a.res.find((x) => x[0] === 1);
        if (mine) { SFX.win(); burst(mine[1], now); } else SFX.sold();
        for (const [by] of a.res) pipAt[by] = now;
      }
      roundSeen = a.round;
    }
    const my = mayBid(1);
    if (my && !wasMy && ctx.running) { SFX.open(); if (!mapOn) ctx.hud.showBanner(`<b>Your turn at the land auction</b>Press ${K("M")} and pick a plot.`, 4000, "office"); }
    wasMy = my;
  }

  // ---------- the land office card (right, when the map is closed): the same desk, small ----------
  let cardDesk = null;
  function renderPanel(now = performance.now()) {
    if (!elA) return;
    const show = ctx.running && !(ctx.build && ctx.build.B.on) && !mapOn && !S.season;
    elA.style.display = show ? "block" : "none";
    if (!show) return;
    if (!cardDesk) { elA.classList.add("desk", "small"); cardDesk = makeDesk(elA, false); }
    updateDesk(cardDesk, now);
  }
  function sell() { ask({ a: "sell", g: ctx.factory.S.bank }); }

  // ---------- the map: takes over the screen (and opens by itself when an auction starts) ----------
  let mapOn = false, autoMap = false, lastPhase = true, mapDesk = null;
  function setMap(on) {
    mapOn = on; elMap.style.display = on ? "flex" : "none";
    document.body.classList.toggle("mapping", on);
    if (!on) ctx.hud.tip("");
    closeAt = 0; topAt = 0;
    renderPanel(); if (on) drawMap();
  }
  function toggleMap() { autoMap = false; setMap(!mapOn); }
  // the floor's plots only: crop the 16x16 grid to the squares that hold any
  const pxs = plots.map((p) => p.px), pzs = plots.map((p) => p.pz);
  const C0 = Math.min(...pxs), C1 = Math.max(...pxs), R0 = Math.min(...pzs), R1 = Math.max(...pzs), NC = C1 - C0 + 1, NR = R1 - R0 + 1;
  let cell = 40, OFF = 0, dpr = 1, cv = null, base = null, baseKey = "", hoverId = -1, topAt = 0;
  const onBoard = (id) => id >= 0 && !S.season && boardIdx(id) >= 0;
  function buildMap() {
    elMap.innerHTML = `<div class="pm-top"><div class="pm-title"></div><div class="pm-next"></div><button class="btn" id="mClose">Close <kbd>M</kbd></button></div>`
      + `<div class="pm-body"><div class="pm-left"><div class="pm-wrap"><canvas></canvas></div><div class="pm-legend"></div></div><div class="desk big"></div></div>`;
    cv = elMap.querySelector("canvas");
    mapDesk = makeDesk(elMap.querySelector(".desk"), true);
    cv.onclick = (e) => { const id = idAtCanvas(e); if (onBoard(id) && mayBid(1) && A().hold[boardIdx(id)] !== 1) bidPlot(id); };
    cv.onmousemove = (e) => { hoverId = idAtCanvas(e); ctx.hud.tip(hoverId >= 0 ? plotTip(hoverId) : "", e.clientX, e.clientY); };
    cv.onmouseleave = () => { hoverId = -1; ctx.hud.tip(""); };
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
    const p = plots[id], o = S.owner[id], n = ratingOf(p), cs = crewSamples(p), i = boardIdx(id);
    const who = o === 1 ? `<span style="color:${CREW_COLOR}">your crew's</span>` : o >= 2 ? `<span style="color:${RIVALS[o - 2].color}">${RIVALS[o - 2].short}'s</span>` : "unleased";
    let what = "", act = "";
    if (onBoard(id)) {
      const h = A().hold[i], amt = priceOf(i);
      what = h ? `held by <b style="color:${WHO[h].color}">${h === 1 ? "you" : WHO[h].short}</b> at ${money(A().price[i])}` : `free at ${money(amt)}`;
      if (h !== 1 && mayBid(1)) act = S.cash >= amt ? `<br><b>Click: ${h ? "outbid" : "claim"} for ${money(amt)}</b>` : `<br>You need ${money(amt)}`;
    }
    return `<b>Plot ${p.name}</b> &middot; ${who}${what ? ` &middot; ${what}` : ""}${n ? ` &middot; ${stars(n)}` : ""}${onCreek[id] ? " &middot; creek" : ""}${cs ? `<br>${cs}` : ""}${act}`;
  }
  const PX = (p) => (p.px - C0) * cell, PZ = (p) => (p.pz - R0) * cell;
  // the still part of the map (ground, creek, plots, owners, ratings, tests), redrawn only when it changes
  function drawBase() {
    const F = ctx.factory, w = cv._w, h = cv._h, ls = F.S.samples[F.S.samples.length - 1];
    const key = [w, h, dpr, S.owner.join(""), S.known.join(""), F.S.samples.length, ls ? ls.x + ls.z : 0].join("|");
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
    for (const s of F.S.samples) { g.fillStyle = gradeHex(s.g); g.strokeStyle = "#000"; g.lineWidth = 1; g.beginPath(); g.arc(X(s.x), Z(s.z), Math.max(3, cell * 0.1), 0, 7); g.fill(); g.stroke(); }
  }
  // the auction board on the map: everything else dims; each board plot shows its price and who holds it
  function drawBoard(g, now, w, h) {
    const a = A(); if (!a || S.season) return;
    const my = mayBid(1), pulse = (Math.sin(now / 220) + 1) / 2, L = S.last, recent = L && now - lastAt < 1400 ? L.p : -1;
    if (L && `${S.year}:${L.n}` !== lastSeenMap) { lastSeenMap = `${S.year}:${L.n}`; lastAt = now; }
    const fs = Math.round(Math.max(9, Math.min(16, cell * 0.24)));
    a.board.forEach((id, i) => {
      const p = plots[id], x = PX(p), y = PZ(p), by = a.hold[i], col = by ? WHO[by].color : "#ffffff";
      g.save();
      const can = my && by !== 1 && S.cash >= priceOf(i);
      g.strokeStyle = col; g.lineWidth = by ? 3 : 2;
      if (!by) g.setLineDash([5, 3]);
      if (can) { g.shadowColor = "#fff"; g.shadowBlur = 6 + 8 * pulse; }
      if (id === recent) { g.shadowColor = col; g.shadowBlur = 22; g.lineWidth = 4; }
      g.strokeRect(x + 2.5, y + 2.5, cell - 5, cell - 5); g.restore();
      g.textAlign = "center"; g.textBaseline = "middle"; g.font = `800 ${fs}px system-ui`;
      if (!by) return;                                  // free plots are all the opening price (it's in the legend)
      pin(g, by, x + cell / 2, y + cell * 0.52);
      const label = money(a.price[i]).replace(",000", "k").replace(/,(\d)00$/, ".$1k");
      g.lineWidth = 3; g.strokeStyle = "rgba(0,0,0,.85)"; g.strokeText(label, x + cell / 2, y + cell - fs * 0.75);
      g.fillStyle = by ? "#fff" : "#e9edf1"; g.fillText(label, x + cell / 2, y + cell - fs * 0.75);

    });
  }
  let lastAt = 0, lastSeenMap = "";
  // a bidder's marker: a pin in its colour with its emblem, standing on the plot it holds
  const glyphImg = {};
  function pin(g, by, cx, cy) {
    const r = Math.max(8, cell * 0.3), col = WHO[by].color;
    g.save(); g.shadowColor = "rgba(0,0,0,.6)"; g.shadowBlur = 6; g.shadowOffsetY = 2;
    g.fillStyle = col; g.beginPath(); g.arc(cx, cy - r * 0.9, r, Math.PI * 0.8, Math.PI * 2.2); g.lineTo(cx, cy + r * 0.5); g.closePath(); g.fill(); g.restore();
    g.strokeStyle = "rgba(0,0,0,.7)"; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = "rgba(255,255,255,.92)"; g.beginPath(); g.arc(cx, cy - r * 0.9, r * 0.7, 0, 7); g.fill();
    let im = glyphImg[by];
    if (!im) { im = glyphImg[by] = new Image(); im.src = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" color="${col}">${GLYPH[by]}</svg>`); }
    if (im.complete && im.naturalWidth) { const s = r * 1.15; g.drawImage(im, cx - s / 2, cy - r * 0.9 - s / 2, s, s); }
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
    drawBoard(g, now, w, h);
    // the plot under the mouse, or the one a board row points at
    for (const [id, dash] of [[hoverId, true], [chipHover, false]]) {
      if (id < 0 || !onBoard(id)) continue;
      const p = plots[id], x = PX(p), y = PZ(p);
      g.save(); g.strokeStyle = "#fff"; g.lineWidth = 2; if (dash) g.setLineDash([4, 3]); else { g.shadowColor = "#fff"; g.shadowBlur = 10; }
      g.strokeRect(x + 2, y + 2, cell - 4, cell - 4); g.restore();
    }
    drawCoins(g, now);
    updateDesk(mapDesk, now);
  }
  // the top line, and the legend under the map
  function renderTop(now) {
    if (now - topAt > 1000) { topAt = now; const st = $("status"), r = st && st.getBoundingClientRect(); elMap.querySelector(".pm-top").style.paddingLeft = (r && r.width ? r.right + 4 : 0) + "px"; }
    const auction = !S.season && !!A();
    setT(elMap.querySelector(".pm-title"), S.season ? dateText() : `Year ${S.year + 1} land auction`);
    setH(elMap.querySelector(".pm-next"), auction && mayBid(1) ? `<span class="lbl" style="color:#fff">Your turn: click a plot on the board</span>` : "");
    const n = (o) => S.owner.filter((v) => v === o).length, F = ctx.factory;
    let lg = OUTFITS.map((by) => `<span><i style="background:${WHO[by].color}"></i>${by === 1 ? "Yours" : WHO[by].short} ${n(by)}</span>`).join("");
    if (auction) lg += `<span><i class="ol"></i>Dashed: open for bids at ${money(MIN_BID)} &middot; a pin: held this round (click it to outbid)</span>`;
    if (F.S.samples.length) lg += `<span><i class="dot"></i>Your tests (colour = gold found)</span>`;
    if (S.known.some((v) => v)) lg += `<span><i class="disc">3</i>Rating, after a year's work</span>`;
    if (S.season) lg += `<span class="hint">${S.tests} test${S.tests === 1 ? "" : "s"} left this year: pan unleased plots to scout the next auction</span>`;
    setH(elMap.querySelector(".pm-legend"), lg);
  }

  // the context line about the ground under you: short, and only for a few seconds after you drive onto a
  // plot (the outline on the ground says the rest); a rival's plot always says so while you try to dig
  let lineId = -1, lineAt = 0;
  function promptLine(x, z) {
    const p = plotAt(x, z), now = performance.now();
    if (!p) { lineId = -1; return ""; }
    if (p.id !== lineId) { lineId = p.id; lineAt = now; }
    const testable = S.season && S.tests > 0 && !S.owner[p.id];
    if (now - lineAt > 4500 && !testable) return "";
    const o = S.owner[p.id];
    if (o === 1) return `<span class="sub">Plot ${p.name} &middot;</span> <b style="color:${CREW_COLOR}">yours</b> ${stars(ratingOf(p))}`;
    if (o >= 2) return `<span class="sub">Plot ${p.name} &middot;</span> <b style="color:${RIVALS[o - 2].color}">${RIVALS[o - 2].short}'s</b> <span class="sub">(no digging)</span>`;
    return testable ? `<span class="sub">Plot ${p.name} &middot;</span> <b style="color:#ffe48a">unleased: you can test it</b> <span class="sub">(${S.tests} left) dig a bucketful, pan it at the creek</span>` : `<span class="sub">Plot ${p.name} &middot; unleased</span>`;
  }

  let newsSeen = 0;
  // land office news: on the map while it's open, a short message otherwise
  // (during the auction it's on the map, or on the land office card, so it doesn't flash over the screen)
  function showNews() { if (S.news !== newsSeen) { newsSeen = S.news; if (ctx.running && S.newsText && !mapOn && S.season) ctx.hud.showBanner(`<b>Land office</b>${S.newsText}`, 3200, "office"); } }
  function frame(now) {
    drawFlags(); drawOutline(now); drawOwned(now); listen(now);
    if (S.season !== lastPhase && (ctx.running || S.season)) {                    // the map pops up for an auction, and goes (after the last round's results) when it's over
      if (!S.season && !mapOn && ctx.running) { autoMap = true; setMap(true); }
      else if (S.season && mapOn && autoMap) closeAt = now + 300;
      lastPhase = S.season;
    }
    if (closeAt && now >= closeAt) {
      closeAt = 0;
      if (mapOn && autoMap && S.season) { autoMap = false; setMap(false); if (S.newsText) ctx.hud.showBanner(`<b>Land office</b>${S.newsText}`, 4500, "office"); }
    }
    renderPanel(now); drawMap(now);
  }

  // ---------- state for saves and for the host to send everyone ----------
  function getState() {
    const r1 = (v) => Math.round(v * 10) / 10;
    return { cash: Math.round(S.cash), diff: S.diff, own: S.owner, paid: S.paid, passed: S.passed, known: S.known, tests: S.tests, season: S.season, year: S.year, month: Math.round(S.month * 1000) / 1000, crewDone: S.crewDone,
      t: r1(S.t), auc: S.auc, last: S.last, gapAt: r1(S.gapAt), spent: S.spent, yearWins: S.yearWins, news: S.news, newsText: S.newsText };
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
    if (typeof st.season === "boolean") { S.season = st.season; S.phase = st.season ? "year" : "auction"; }
    for (const k of ["t", "gapAt"]) if (Number.isFinite(st[k])) S[k] = st[k];
    if (Number.isInteger(st.year) && st.year >= 0) S.year = st.year;
    if (Number.isFinite(st.month)) S.month = Math.max(0, Math.min(12, st.month));
    if (typeof st.crewDone === "boolean") S.crewDone = st.crewDone;
    const a = st.auc, ints = (v) => Array.isArray(v) && v.every(Number.isInteger);
    S.auc = a && ints(a.board) && a.board.every((id) => plots[id]) && ints(a.hold) && Array.isArray(a.price) && a.price.every(Number.isFinite) && ints(a.order) && a.order.length === OUTFITS.length
      && a.hold.length === a.board.length && a.price.length === a.board.length && Number.isInteger(a.turn) && Number.isInteger(a.round)
      ? { board: a.board.slice(), price: a.price.slice(), hold: a.hold.slice(), order: a.order.slice(), turn: a.turn % OUTFITS.length, round: a.round, at: S.t, out: ints(a.out) ? a.out.slice() : [],
        res: Array.isArray(a.res) ? a.res.filter((r) => ints(r) && r.length === 3 && plots[r[1]]) : [], n: Number.isInteger(a.n) ? a.n : 0, done: !!a.done }
      : null;
    if (S.season) S.auc = null;
    const l = st.last;
    S.last = l && plots[l.p] && [l.by, l.amt, l.bumped, l.n].every(Number.isFinite) ? { by: l.by, p: l.p, amt: l.amt, bumped: l.bumped, n: l.n } : null;
    if (st.yearWins && typeof st.yearWins === "object") { S.yearWins = {}; for (const k of ["1", "2", "3"]) if (Number.isInteger(st.yearWins[k])) S.yearWins[k] = Math.max(0, Math.min(YEAR_PLOTS, st.yearWins[k])); }
    if (Array.isArray(st.spent) && st.spent.length === 2 && st.spent.every(Number.isFinite)) S.spent = st.spent.slice();
    if (Number.isInteger(st.news)) { S.newsText = typeof st.newsText === "string" ? st.newsText.slice(0, 200) : ""; S.news = st.news; if (live) showNews(); else newsSeen = S.news; }
    if (!live) lastPhase = S.season;                  // a loaded game doesn't pop the map up by itself
    renderPanel();
  }
  // a fresh claim picks its difficulty; a loaded one keeps the one it was started with
  function setDifficulty(d) { if (DIFF[d]) { S.diff = d; S.dirty = true; } }
  addEventListener("resize", () => { if (mapOn) drawMap(); });

  return { S, plots, PRICE, WORK, TESTS, RIVALS, DIFF, MONTHS, sell, plotAt, plotIdAt, digMode, canWork, step, frame, bid, bidPlot, toggleMap, request, useTest, sellGold, promptLine,
    getState, setState, setDifficulty, rivalMax, ratingOf, markSeasonWorked, officeValue, priceOf, boardIdx, whoseTurn, mayBid, money, renderPanel, get mapOn() { return mapOn; } };
}
