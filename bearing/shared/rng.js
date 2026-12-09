// Seeded random numbers, so fake data and Monte Carlo runs repeat exactly.
// mulberry32: small, fast, good enough for simulation.

export function rng(seed = 1) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => {
    let u = 0;
    while (u === 0) u = next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * next());
  };
  return {
    next,
    normal,
    // median-centered lognormal: median * e^(sigma * z)
    lognormal: (median, sigma) => median * Math.exp(sigma * normal()),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    weighted: (items, weightOf) => {
      const total = items.reduce((s, x) => s + weightOf(x), 0);
      let r = next() * total;
      for (const x of items) { r -= weightOf(x); if (r <= 0) return x; }
      return items[items.length - 1];
    },
    chance: (p) => next() < p,
  };
}
