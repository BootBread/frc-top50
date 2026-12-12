// Small helpers shared by every module. Nothing here touches the scene or the physics world.
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const r3 = (v) => Math.round(v * 1000) / 1000;
export const esc = (s) => String(s).replace(/[<&>"]/g, "");
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// value noise on a seed: hash2 gives a repeatable 0..1 per integer point, noise blends between them
export function makeNoise(seed) {
  function hash2(x, z) {
    let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ seed;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function noise(x, z) {
    const xi = Math.floor(x), zi = Math.floor(z), tx = x - xi, tz = z - zi;
    const sx = tx * tx * (3 - 2 * tx), sz = tz * tz * (3 - 2 * tz);
    return lerp(lerp(hash2(xi, zi), hash2(xi + 1, zi), sx), lerp(hash2(xi, zi + 1), hash2(xi + 1, zi + 1), sx), sz);
  }
  // a few octaves of noise, -1..1
  function fbm(x, z, oct = 4) {
    let s = 0, a = 1, f = 1, n = 0;
    for (let o = 0; o < oct; o++) { s += (noise(x * f + o * 17.3, z * f - o * 9.1) * 2 - 1) * a; n += a; a *= 0.5; f *= 2; }
    return s / n;
  }
  return { hash2, noise, fbm };
}

// base64 <-> bytes, for binary saves sent as text
export function bytesToB64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function b64ToBytes(b64) {
  const s = atob(b64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
