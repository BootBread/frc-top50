// Music: a string band made in the browser (Web Audio, no sound files) playing the songbook in tunes.js.
//
//   instruments  banjo, mandolin, guitar and upright bass are plucked strings (Karplus-Strong, rendered into
//                small buffers once and reused); fiddle and harmonica are live "mono voices" (oscillators that
//                stay up and are bowed / blown by automating pitch and level); accordion and the string pad are
//                reeds / saws per chord; the drums (modern arrangements only) are rendered noise hits.
//   mix          each instrument has a bus (EQ, pan, reverb send) into a room reverb (a generated impulse),
//                a gentle compressor and a limiter, then the volume.
//   arranger     a tune's form is a list of sections; each section is turned into note events when it is
//                about 2 s away: the lead instrument plays the melody (varied a little, more on later passes),
//                the band backs it with the patterns of the tune's feel (boom-chuck, rolls, chops, walks...).
//                A seeded RNG humanises timing, loudness and ornaments, so no two passes are the same.
//   scheduler    a 100 ms timer hands events to the AudioContext 0.45 s ahead (1.5 s when the tab is hidden).
//   moods        "calm" (working the year) and "lively" (the land auction). A change of mood waits for the end
//                of the current section, plays a closing cadence, then the next tune of the new mood starts.
import { TUNES } from "./tunes.js";

const KS_SR = 32000;                       // the plucked-string buffers' sample rate (keeps them small)
const DR_SR = 44100;                       // the drum hits'
const LOOK = 0.45, LOOK_HIDDEN = 1.5;      // how far ahead events are handed to the AudioContext (s)
const GEN_AHEAD = 1.6;                     // how far ahead a section is turned into events (s)
const GAP = 0.9;                           // breath between one tune's last chord and the next tune (s)
const MAX_PLUCKS = 56;                     // polyphony cap for plucked notes
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
function mulberry(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const gauss = (r) => (r() + r() + r() - 1.5) / 1.5;            // about -1..1, mostly near 0

// ======================= theory =======================
const PCS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pcOf = (s) => (PCS[s[0]] + (s[1] === "#" ? 1 : s[1] === "b" ? -1 : 0) + 12) % 12;
function noteMidi(tok) {
  const m = /^([A-G])([#b]?)(\d)$/.exec(tok);
  return m ? 12 * (+m[3] + 1) + PCS[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) : null;
}
const QUAL = { "": [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], 6: [0, 4, 7, 9], add9: [0, 4, 7, 2],
  sus4: [0, 5, 7], sus2: [0, 2, 7], dim: [0, 3, 6], m9: [0, 3, 7, 10, 2] };
const chordCache = new Map();
function chordOf(sym) {
  if (chordCache.has(sym)) return chordCache.get(sym);
  const m = /^([A-G][#b]?)(.*)$/.exec(sym);
  if (!m || !QUAL[m[2]]) throw new Error(`music: unknown chord "${sym}"`);
  const root = pcOf(m[1]), iv = QUAL[m[2]];
  const c = { sym, root, iv, pcs: [...new Set(iv.map((i) => (root + i) % 12))], fifth: (root + (iv.includes(7) ? 7 : iv[2])) % 12,
    third: (root + iv[1]) % 12, major: m[2] === "", tri: iv.slice(0, 3).map((i) => (root + i) % 12) };
  chordCache.set(sym, c);
  return c;
}
// the midi note of pitch class pc nearest to target
function near(pc, target) { let m = target - (((target - pc) % 12) + 12) % 12; if (target - m > 6) m += 12; return m; }
const tonesIn = (pcs, lo, hi) => { const r = []; for (let m = lo; m <= hi; m++) if (pcs.includes(((m % 12) + 12) % 12)) r.push(m); return r; };
function closest(pcs, target, not = []) {
  let best = null, bd = 99;
  for (const pc of pcs) for (const m of [near(pc, target) - 12, near(pc, target), near(pc, target) + 12]) {
    if (not.includes(m)) continue;
    const d = Math.abs(m - target); if (d < bd) { bd = d; best = m; }
  }
  return best;
}
const MODES = { major: [0, 2, 4, 5, 7, 9, 11], mixo: [0, 2, 4, 5, 7, 9, 10] };
// the key's scale bent to fit the chord (over A7 in the key of C, C becomes C#)
function scaleFor(keyPcs, ch) {
  const s = keyPcs.slice();
  for (const pc of ch.pcs) if (!s.includes(pc)) { const i = s.findIndex((x) => (x + 1) % 12 === pc || (pc + 1) % 12 === x); if (i >= 0) s[i] = pc; }
  return s;
}
function dstep(midi, n, pcs) {
  const list = tonesIn(pcs, 24, 108);
  let i = list.length - 1; while (i > 0 && list[i] > midi) i--;
  return list[Math.max(0, Math.min(list.length - 1, i + n))];
}
// a harmony note under m: the highest chord tone 3..9 semitones down, else a diatonic third
function under(m, ch, keyPcs) {
  for (let d = 3; d <= 9; d++) if (ch.pcs.includes((((m - d) % 12) + 12) % 12)) return m - d;
  return dstep(m, -2, scaleFor(keyPcs, ch));
}

// ======================= tunes: parse and check =======================
function compilePart(tune, name, src) {
  const G = tune.grid, bars = src.chords.split("|").map((b) => b.trim().split(/\s+/));
  const chords = [];
  bars.forEach((b, i) => {
    if (G % b.length) throw new Error(`music: ${tune.name} ${name} bar ${i + 1}: ${b.length} chords don't split ${G} slots`);
    for (const sym of b) for (let k = 0; k < G / b.length; k++) chords.push(chordOf(sym));
  });
  const notes = [];
  if (src.mel) {
    const mb = src.mel.split("|").map((b) => b.trim().split(/\s+/));
    if (mb.length !== bars.length) throw new Error(`music: ${tune.name} ${name}: ${mb.length} melody bars, ${bars.length} chord bars`);
    let last = null;
    mb.forEach((toks, b) => {
      if (toks.length !== G) throw new Error(`music: ${tune.name} ${name} bar ${b + 1}: ${toks.length} slots, want ${G}`);
      toks.forEach((tk, s) => {
        if (tk === "-") { if (last) last.len++; return; }
        if (tk === ".") { last = null; return; }
        let t = tk; const n = { s: b * G + s, len: 1 };
        while (t[0] === "/" || t[0] === "~") { if (t[0] === "/") n.slide = true; else n.orn = true; t = t.slice(1); }
        n.m = noteMidi(t);
        if (n.m == null) throw new Error(`music: ${tune.name} ${name} bar ${b + 1}: bad note "${tk}"`);
        notes.push((last = n));
      });
    });
  }
  return { name, bars: bars.length, chords, notes };
}
function compileTune(t, index) {
  const parts = {};
  for (const [k, v] of Object.entries(t.parts)) parts[k] = compilePart(t, k, v);
  for (const sec of t.form) {
    const p = sec.p || sec.kick;
    if (p && !parts[p]) throw new Error(`music: ${t.name}: no part ${p}`);
    if (sec.intro) sec._part = compilePart(t, "intro", { chords: sec.intro });
  }
  const key = pcOf(t.key);
  return { ...t, index, parts, keyPc: key, keyPcs: (MODES[t.mode || "major"]).map((i) => (key + i) % 12), swing: t.swing || 0, spb: t.grid / t.beats };
}
export const SONGBOOK = TUNES.map(compileTune);

// ======================= sample synthesis (plain JS, once per note) =======================
const PLUCK = {
  banjo: { dur: 1.1, S: 0.1, bright: 0.92, pick: 0.09, t60: (m) => Math.max(0.7, 1.6 - (m - 55) * 0.03), vars: 2, twang: 0.55 },
  mandolin: { dur: 1.0, S: 0.2, bright: 0.8, pick: 0.12, t60: () => 1.3, vars: 2, course: 0.0015 },
  guitar: { dur: 2.0, S: 0.4, bright: 0.5, pick: 0.17, t60: (m) => Math.max(1.4, 3.4 - (m - 40) * 0.05), vars: 2 },
  bass: { dur: 1.7, S: 0.5, bright: 0.22, pick: 0.25, t60: () => 2.2, vars: 1, sine: 0.5, thump: 0.3 },
};
function ks(f, n, o, r, out, gain = 1, offset = 0) {
  const sr = KS_SR, P = sr / f, S = o.S;
  let L = Math.floor(P - S), frac = P - S - L;
  if (frac < 0.15 && L > 2) { L -= 1; frac += 1; }
  const C = (1 - frac) / (1 + frac), rho = Math.pow(10, -3 / (f * o.t60));
  // the pluck: noise, softened by brightness, with the pick position's comb notch
  const e = new Float32Array(L);
  let lp = 0;
  for (let i = 0; i < L; i++) { lp += o.bright * (r() * 2 - 1 - lp); e[i] = lp; }
  const pk = Math.max(1, Math.round(o.pick * L)), d = new Float32Array(L);
  let mean = 0;
  for (let i = 0; i < L; i++) { d[i] = e[i] - e[(i - pk + L) % L]; mean += d[i]; }
  mean /= L; for (let i = 0; i < L; i++) d[i] -= mean;
  let idx = 0, prev = 0, ax = 0, ay = 0;
  for (let i = offset; i < n; i++) {
    const v = d[idx]; out[i] += v * gain;
    const l = rho * ((1 - S) * v + S * prev); prev = v;
    const a = C * l + ax - C * ay; ax = l; ay = a;
    d[idx] = a; idx = idx + 1 === L ? 0 : idx + 1;
  }
}
function renderPluck(inst, midi, variant) {
  const o = PLUCK[inst], f = mtof(midi), n = Math.floor(KS_SR * o.dur), out = new Float32Array(n);
  const r = mulberry(midi * 131 + variant * 7919 + inst.length * 31), oo = { ...o, t60: o.t60(midi) };
  if (o.course) { ks(f * (1 + o.course), n, oo, r, out, 0.6); ks(f * (1 - o.course), n, oo, r, out, 0.6, Math.round(KS_SR * 0.0025)); }
  else ks(f, n, oo, r, out);
  for (let i = 0; i < n; i++) {
    const t = i / KS_SR;
    if (o.twang) out[i] *= 1 - o.twang + o.twang * Math.exp(-t / 0.12);            // the banjo head: a quick bright drop
    if (o.sine) out[i] += o.sine * Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.7) * Math.min(1, t / 0.004);
  }
  if (o.thump) { const r2 = mulberry(midi); let lp = 0; for (let i = 0; i < KS_SR * 0.03; i++) { lp += 0.08 * (r2() * 2 - 1 - lp); out[i] += lp * o.thump * 6 * Math.exp(-i / (KS_SR * 0.008)); } }
  return finish(out, KS_SR);
}
function finish(out, sr) {
  let pk = 1e-6; for (let i = 0; i < out.length; i++) pk = Math.max(pk, Math.abs(out[i]));
  const g = 0.85 / pk, fade = Math.floor(sr * 0.02);
  for (let i = 0; i < out.length; i++) out[i] *= g * Math.min(1, (out.length - i) / fade);
  const b = new AudioBuffer({ length: out.length, sampleRate: sr, numberOfChannels: 1 });
  b.copyToChannel(out, 0);
  return b;
}
// drum hits: a soft kick, a cajon-ish slap, a brush tap and a shaker
function renderDrum(name, variant) {
  const sr = DR_SR, r = mulberry(name.length * 977 + variant * 13), len = { kick: 0.45, slap: 0.3, brush: 0.28, shaker: 0.1 }[name];
  const n = Math.floor(sr * len), out = new Float32Array(n);
  let ph = 0, lp = 0, low = 0, band = 0;
  const svf = (x, fc, q) => { const f = 2 * Math.sin((Math.PI * fc) / sr); low += f * band; const high = x - low - q * band; band += f * high; return band; };
  for (let i = 0; i < n; i++) {
    const t = i / sr, w = r() * 2 - 1;
    if (name === "kick") {
      ph += (2 * Math.PI * (46 + 70 * Math.exp(-t / 0.03))) / sr;
      out[i] = Math.sin(ph) * Math.exp(-t / 0.15) * Math.min(1, t / 0.002) + w * 0.15 * Math.exp(-t / 0.003);
    } else if (name === "slap") {
      out[i] = svf(w, 1900 + variant * 200, 0.8) * Math.exp(-t / 0.04) * 1.3 + Math.sin(2 * Math.PI * 205 * t) * Math.exp(-t / 0.05) * 0.5 + w * 0.25 * Math.exp(-t / 0.008);
    } else if (name === "brush") {
      out[i] = svf(w, 4200, 1.4) * Math.min(1, t / 0.014) * Math.exp(-t / 0.07);
    } else {
      lp += 0.45 * (w - lp);
      out[i] = (w - lp) * Math.min(1, t / 0.005) * Math.exp(-Math.max(0, t - 0.005) / 0.022);
    }
  }
  return finish(out, sr);
}
const bufCache = new Map();
function getBuf(inst, midi, variant) {
  const k = `${inst}:${midi}:${variant}`;
  let b = bufCache.get(k);
  if (!b) { b = inst === "drums" ? renderDrum(midi, variant) : renderPluck(inst, midi, variant); bufCache.set(k, b); }
  return b;
}

// ======================= the engine: buses, room, master, instrument voices =======================
const BUS = {
  banjo: { lvl: 0.42, pan: -0.35, send: 0.14, eq: [["highpass", 170, 0.7], ["peaking", 1400, 1.2, 4], ["peaking", 3200, 1, 2], ["lowpass", 9500, 0.7]] },
  mandolin: { lvl: 0.4, pan: 0.38, send: 0.2, eq: [["highpass", 200, 0.7], ["peaking", 2000, 1, 2.5], ["lowpass", 8000, 0.7]] },
  guitar: { lvl: 0.55, pan: -0.12, send: 0.18, eq: [["highpass", 65, 0.7], ["peaking", 110, 1, 2], ["peaking", 2500, 1, -2], ["lowpass", 6000, 0.7]] },
  bass: { lvl: 0.55, pan: 0, send: 0.06, eq: [["highpass", 30, 0.7], ["peaking", 90, 1, 3], ["peaking", 700, 1.2, 2], ["lowpass", 1600, 0.7]] },
  fiddle: { lvl: 0.36, pan: 0.18, send: 0.3, eq: [] },
  harmonica: { lvl: 0.34, pan: 0.08, send: 0.28, eq: [] },
  accordion: { lvl: 0.22, pan: -0.28, send: 0.26, eq: [["lowpass", 3400, 0.7], ["peaking", 1000, 1, 2]] },
  pad: { lvl: 0.24, pan: 0, send: 0.55, eq: [["lowpass", 1100, 0.6], ["highpass", 90, 0.7]] },
  drums: { lvl: 0.42, pan: 0, send: 0.1, eq: [["highshelf", 6000, 0.7, -3]] },
};
export const INSTRUMENTS = Object.keys(BUS);
function impulse(ac, sec) {
  const sr = ac.sampleRate, n = Math.floor(sr * sec), b = ac.createBuffer(2, n, sr), pre = Math.floor(sr * 0.012);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch), r = mulberry(17 + ch * 101);
    let lp = 0;
    for (let i = pre; i < n; i++) {
      const x = (i - pre) / (n - pre), a = 0.75 - 0.6 * x;                 // the tail darkens as it dies
      lp += a * (r() * 2 - 1 - lp);
      d[i] = lp * Math.exp(-x * 6.5) * (1 - x);
    }
    for (const [ms, g] of [[9, 0.5], [17, 0.35], [23, 0.3], [31, 0.22], [43, 0.18], [58, 0.12]]) {       // a few early reflections
      const i = Math.floor((sr * (ms + ch * 1.7)) / 1000); if (i < n) d[i] += g * (r() < 0.5 ? -1 : 1);
    }
  }
  return b;
}
function periodic(ac, amps) { const re = new Float32Array(amps.length), im = new Float32Array(amps); return ac.createPeriodicWave(re, im); }

export function makeEngine(ac, dest) {
  const E = { ac, bus: {}, live: [], late: 0 };
  const bq = (type, f, q, g = 0) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = g; return b; };
  const chain = (nodes) => { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes; };
  E.bq = bq;
  // master: gentle EQ, compressor, limiter, then the volume
  const sum = ac.createGain(); sum.gain.value = 0.5;          // headroom: the compressor should only lean on peaks
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -20; comp.knee.value = 10; comp.ratio.value = 2.5; comp.attack.value = 0.02; comp.release.value = 0.25;
  const lim = ac.createDynamicsCompressor();
  lim.threshold.value = -4; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.08;
  const trim = ac.createGain(); trim.gain.value = 0.92;
  E.out = ac.createGain();
  chain([sum, bq("highpass", 32, 0.7), bq("peaking", 220, 0.9, 1.5), bq("peaking", 480, 1, -1.5), bq("highshelf", 6500, 0.7, -2.5), comp, lim, trim, E.out]);
  E.out.connect(dest);
  // the room
  const verb = ac.createConvolver(); verb.buffer = impulse(ac, 2.3);
  E.send = ac.createGain();
  const ret = ac.createGain(); ret.gain.value = 0.55;
  chain([E.send, verb, ret, sum]);
  for (const [name, c] of Object.entries(BUS)) {
    const inp = ac.createGain(); inp.gain.value = c.lvl;
    const eq = c.eq.map(([t, f, q, g]) => bq(t, f, q, g));
    const pan = ac.createStereoPanner(); pan.pan.value = c.pan;
    chain([inp, ...eq, pan]); pan.connect(sum);
    const s = ac.createGain(); s.gain.value = c.send; pan.connect(s); s.connect(E.send);
    E.bus[name] = inp;
  }
  // a looping noise for bow and breath
  const nb = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), nd = nb.getChannelData(0), nr = mulberry(5);
  for (let i = 0; i < nd.length; i++) nd[i] = nr() * 2 - 1;
  E.noise = nb;
  E.harpWave = periodic(ac, [0, 1, 0.72, 0.5, 0.36, 0.3, 0.2, 0.16, 0.1, 0.08, 0.05, 0.04]);
  E.reedWave = periodic(ac, [0, 1, 0.75, 0.55, 0.45, 0.36, 0.3, 0.24, 0.2, 0.16, 0.13, 0.11, 0.09, 0.07]);

  // a plucked string (or drum hit) from the sample cache
  E.pluck = (out, inst, t, m, d, v, o = {}) => {
    const live = E.live; while (live.length && live[0] < t) live.shift();
    if (live.length >= MAX_PLUCKS && v < 0.5) return;
    const buf = getBuf(inst, m, o.vr || 0);
    const src = ac.createBufferSource(); src.buffer = buf;
    const rate = Math.pow(2, (o.cents || 0) / 1200);
    if (o.slide) { src.playbackRate.setValueAtTime(rate * Math.pow(2, o.slide / 12), t); src.playbackRate.linearRampToValueAtTime(rate, t + 0.07); }
    else src.playbackRate.value = rate;
    const g = ac.createGain(), rel = o.rel ?? 0.08, end = Math.min(t + buf.duration / rate, t + d + rel * 5);
    g.gain.setValueAtTime(v, t);
    if (t + d < end) g.gain.setTargetAtTime(0, t + d, rel);
    src.connect(g); g.connect(out);
    src.start(t); src.stop(end + 0.02);
    src.onended = () => g.disconnect();
    let i = live.length; live.push(end); while (i > 0 && live[i - 1] > end) { live[i] = live[i - 1]; live[--i] = end; }
  };
  // accordion reeds: two reeds a little apart (musette), a third an octave down for the lead
  E.reed = (out, t, ms, d, v, lead) => {
    for (const m of ms) {
      const g = ac.createGain(), f = mtof(m), os = [];
      for (const [det, lv] of lead ? [[0, 1], [11, 0.8], [-1200, 0.35]] : [[0, 1], [11, 0.8]]) {
        const o = ac.createOscillator(); o.setPeriodicWave(E.reedWave); o.frequency.value = f; o.detune.value = det;
        const og = ac.createGain(); og.gain.value = lv * 0.5; o.connect(og); og.connect(g); os.push(o);
      }
      g.gain.setValueAtTime(0, t); g.gain.setTargetAtTime(v, t, 0.03); g.gain.setTargetAtTime(0, t + d, 0.07);
      g.connect(out);
      for (const o of os) { o.start(t); o.stop(t + d + 0.5); }
      os[0].onended = () => g.disconnect();
    }
  };
  // a slow bowed swell under a chord
  E.pad = (out, t, ms, d, v) => {
    const g = ac.createGain(), att = Math.min(1.4, d * 0.45);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + att); g.gain.setTargetAtTime(0, t + d, 0.45);
    g.connect(out);
    let first = null;
    for (const m of ms) for (const det of [-8, 7]) {
      const o = ac.createOscillator(); o.type = "sawtooth"; o.frequency.value = mtof(m); o.detune.value = det;
      const og = ac.createGain(); og.gain.value = 0.22; o.connect(og); og.connect(g);
      o.start(t); o.stop(t + d + 2.4); first = first || o;
    }
    if (first) first.onended = () => g.disconnect();
  };
  return E;
}

// fiddle and harmonica: oscillators that stay up; notes move their pitch and level
function makeVoice(E, out, kind) {
  const ac = E.ac, t0 = ac.currentTime, fid = kind === "fiddle";
  const env = ac.createGain(); env.gain.value = 0;
  const trem = ac.createGain(); trem.gain.value = 1;
  const pre = ac.createGain(); pre.gain.value = fid ? 0.42 : 0.6;
  const filt = fid ? [E.bq("highpass", 190, 0.7), E.bq("peaking", 280, 1.4, 5), E.bq("peaking", 1050, 1.4, -4), E.bq("peaking", 2700, 1.1, 7), E.bq("peaking", 4300, 1.5, 2), E.bq("lowpass", 7200, 0.6)]
    : [E.bq("highpass", 220, 0.7), E.bq("peaking", 1250, 1.3, 4), E.bq("lowpass", 2600, 2.2)];
  const wah = fid ? null : filt[2];
  let n = pre; for (const f of filt) { n.connect(f); n = f; }
  n.connect(trem); trem.connect(env); env.connect(out);
  const oscs = [];
  for (const [det, lv] of fid ? [[-4, 1], [5, 1]] : [[0, 1], [6, 0.35]]) {
    const o = ac.createOscillator();
    if (fid) o.type = "sawtooth"; else o.setPeriodicWave(E.harpWave);
    o.frequency.value = 440; o.detune.value = det;
    const g = ac.createGain(); g.gain.value = lv; o.connect(g); g.connect(pre); oscs.push(o);
  }
  const ns = ac.createBufferSource(); ns.buffer = E.noise; ns.loop = true;
  const nf = E.bq("bandpass", fid ? 2800 : 1500, fid ? 0.6 : 0.8), ng = ac.createGain(); ng.gain.value = fid ? 0.05 : 0.06;
  ns.connect(nf); nf.connect(ng); ng.connect(pre);
  // vibrato: the fiddle's moves pitch, the harmonica's (a hand tremolo) moves level
  const lfo = ac.createOscillator(); lfo.frequency.value = fid ? 5.6 : 5.0;
  const depth = ac.createGain(); depth.gain.value = 0; lfo.connect(depth);
  if (fid) for (const o of oscs) depth.connect(o.frequency); else depth.connect(trem.gain);
  const all = [...oscs, ns, lfo];
  for (const o of all) o.start(t0);
  const st = { last: t0, on: false, nextIn: "rel" };
  return {
    note(t, m, d, v, o = {}) {
      t = Math.max(t, st.last + 0.004); d = Math.max(0.07, d);
      const f = mtof(m), fq = oscs.map((x) => x.frequency);
      if (o.slide) { for (const p of fq) { p.setTargetAtTime(f * Math.pow(2, o.slide / 12), t, 0.003); p.setTargetAtTime(f, t + 0.03, fid ? 0.035 : 0.06); } }
      else for (const p of fq) p.setTargetAtTime(f, t, st.on && st.nextIn === "slur" ? 0.014 : 0.004);
      if (wah) { if (o.slide) { wah.frequency.setTargetAtTime(1200, t, 0.005); wah.frequency.setTargetAtTime(2600, t + 0.04, 0.09); } else wah.frequency.setTargetAtTime(2600, t, 0.02); }
      if (!st.on) env.gain.setTargetAtTime(v, t, fid ? 0.028 : 0.022);
      else if (st.nextIn === "bow") { env.gain.setTargetAtTime(v * 0.42, t, 0.008); env.gain.setTargetAtTime(v, t + 0.03, 0.025); }
      else env.gain.setTargetAtTime(v, t, 0.03);
      depth.gain.setTargetAtTime(0, t, 0.03);
      if (o.vib && d > 0.28) depth.gain.setTargetAtTime(fid ? f * 0.0065 : 0.2, t + (fid ? 0.16 : 0.22), 0.13);
      if (o.leg === "rel" || !o.leg) {
        const r = t + d - 0.03;
        depth.gain.setTargetAtTime(0, r - 0.02, 0.02);
        env.gain.setTargetAtTime(0, r, o.relT || 0.04);
        st.on = false; st.last = r;
      } else { st.on = true; st.last = t + 0.035; }
      st.nextIn = o.leg || "rel";
    },
    stop(t) { env.gain.setTargetAtTime(0, t, 0.05); for (const o of all) { try { o.stop(t + 0.5); } catch { /* already */ } } setTimeout(() => env.disconnect(), Math.max(0, (t - ac.currentTime + 1) * 1000)); },
  };
}

// ======================= the arranger: a section of a tune -> note events =======================
const FEEL = {
  reel: { guitar: "boom", bass: "two", mandolin: "chop", banjo: "roll", fiddle: "long" },
  walk: { guitar: "boom", bass: "walk", mandolin: "chop", banjo: "softroll", fiddle: "long", accordion: "pad" },
  waltz: { guitar: "boom", bass: "waltz", mandolin: "trem", accordion: "pad", fiddle: "long" },
  ballad: { guitar: "pick", bass: "ballad", accordion: "pad", fiddle: "long", mandolin: "trem" },
  lope: { guitar: "boom", bass: "two", mandolin: "chop", accordion: "pad", fiddle: "long" },
};
const RANGE = { fiddle: [55, 88], banjo: [55, 79], mandolin: [55, 86], harmonica: [60, 86], guitar: [43, 72], accordion: [55, 84] };
const LEAD_VEL = { fiddle: 0.8, banjo: 0.95, mandolin: 0.85, harmonica: 0.8, guitar: 0.9, accordion: 0.5 };

function rolesFor(tune, sec) {
  const feel = { ...FEEL[tune.feel] };
  if (tune.modern) { if (tune.mood === "calm") { feel.pad = "swell"; if (tune.feel === "waltz") feel.guitar = "pick"; } }
  const back = sec.back || (sec.kick ? "guitar" : "full"), keep = {
    full: Object.keys(feel), band: Object.keys(feel).filter((k) => k !== "fiddle" && k !== "accordion"),
    light: ["guitar", "bass", ...(feel.mandolin === "chop" ? ["mandolin"] : [])], bare: ["bass"], guitar: ["guitar"],
    pads: ["bass", "accordion", "pad"], solo: [],
  }[back] || [];
  const r = {};
  for (const k of keep) if (feel[k] && k !== sec.lead && k !== sec.harm) r[k] = feel[k];
  if (back === "pads" && !r.accordion && !r.pad) r.accordion = "pad";
  return r;
}

function renderSection(P, sec, t0) {
  const tune = P.tune, rng = P.rng, ev = [];
  const { beats, grid, spb, keyPcs } = tune;
  let part, from, to;
  if (sec.end) { part = { chords: new Array(grid * 2).fill(chordOf(sec.tonic)), notes: [], bars: 2 }; from = 0; to = 2; }
  else if (sec.intro) { part = sec._part; from = 0; to = part.bars; }
  else if (sec.kick) { part = tune.parts[sec.kick]; from = part.bars - 2; to = part.bars; }
  else { part = tune.parts[sec.p]; from = sec.half ? part.bars / 2 : 0; to = sec.half === 0 ? part.bars / 2 : part.bars; }
  const s0 = from * grid, nslots = (to - from) * grid, slotDur = 60 / tune.bpm / spb, beatDur = 60 / tune.bpm;
  const T = (s) => t0 + s * slotDur + (s % 2 ? tune.swing * slotDur : 0);
  const chordAt = (s) => part.chords[Math.min(part.chords.length - 1, s0 + Math.max(0, s))];
  const dyn = (sec.dyn || 1) * (sec.kick ? 0.85 : 1);
  const hum = (amt = 0.007) => gauss(rng) * amt;
  const vel = (v) => v * (1 + gauss(rng) * 0.08);
  const pl = (i, t, m, d, v, o = {}) => ev.push({ k: "p", i, t, m: Math.round(m), d, v, vr: (rng() * (PLUCK[i] ? PLUCK[i].vars : 2)) | 0, cents: gauss(rng) * 3, ...o });
  const strum = (i, t, ms, d, v, up = false, spread = 0.011) => {
    const order = up ? ms.slice().reverse() : ms;
    order.forEach((m, k) => pl(i, t + k * spread * (0.8 + rng() * 0.4), m, d, vel(v) * (up ? 1 - k * 0.05 : 0.85 + k * 0.05), { rel: 0.05 }));
  };
  const rich = (ch) => (tune.modern && ch.major ? chordOf(ch.sym + "add9") : ch);
  const gVoicing = (ch) => { const t = tonesIn(rich(ch).pcs, 52, 67); return t.slice(Math.max(0, t.length - 5)); };
  const bassRoot = (ch) => near(ch.root, 38), bassFifth = (ch) => { const r = bassRoot(ch), f = near(ch.fifth, r + 7); return f <= 47 ? f : f - 12; };
  const isBoom = (b) => b % beats === 0 || (beats === 4 && b % beats === 2);
  const nbeats = (to - from) * beats, roles = sec.end ? {} : rolesFor(tune, sec);
  const progress = (s) => (sec.half == null ? s / nslots : (s + sec.half * nslots) / (2 * nslots));
  // chord spans in this section (a span breaks at a chord change, or every 2 bars)
  const spans = [];
  for (let s = 0; s < nslots; s++) {
    const ch = chordAt(s), last = spans[spans.length - 1];
    if (last && last.ch === ch && s - last.s < grid * 2) last.len++; else spans.push({ s, len: 1, ch });
  }

  // ---------- the lead ----------
  const lively = tune.mood === "lively", v = sec.v || 0;
  const notes = part.notes.filter((n) => n.s >= s0 && n.s < s0 + nslots).map((n) => ({ ...n, s: n.s - s0, len: Math.min(n.len, s0 + nslots - n.s) }));
  const varied = [];
  notes.forEach((n, i) => {
    const next = notes[i + 1], sc = scaleFor(keyPcs, chordAt(n.s));
    if (lively && v >= 1 && n.len >= 3 && next && rng() < 0.25 + 0.2 * v) {
      // a long note becomes a run toward the next one
      const keep = n.len >= 4 ? 2 : 1;
      varied.push({ ...n, len: keep });
      let cur = n.m, dir = next.m >= cur ? 1 : -1;
      for (let k = keep; k < n.len; k++) {
        cur = dstep(cur, dir, sc);
        if (cur === next.m && k < n.len - 1) { dir = -dir; cur = dstep(cur, 2 * dir, sc); }
        varied.push({ s: n.s + k, len: 1, m: cur });
      }
      return;
    }
    if (!lively && v >= 1 && n.len >= 4 && next && rng() < 0.3) {
      // a turn at the end of a long note
      varied.push({ ...n, len: n.len - 2 }, { s: n.s + n.len - 2, len: 1, m: dstep(n.m, 1, sc) }, { s: n.s + n.len - 1, len: 1, m: n.m });
      return;
    }
    const nn = { ...n };
    if (n.len >= 2 && rng() < 0.05 + 0.06 * v) nn.orn = true;
    if (n.len >= 2 && rng() < 0.1 + 0.08 * v) nn.slide = true;
    varied.push(nn);
  });
  const fit = (list, inst) => {
    if (!list.length) return list;
    const [lo, hi] = RANGE[inst];
    let best = 0, bad = 1e9;
    for (const k of [0, -12, 12, -24, 24]) { const b = list.reduce((a, n) => a + (n.m + k < lo || n.m + k > hi ? 1 : 0), 0); if (b < bad) { bad = b; best = k; } }
    return list.map((n) => { let m = n.m + best; while (m < lo) m += 12; while (m > hi) m -= 12; return { ...n, m }; });
  };
  const leadLine = (inst, list, vl, harm) => {
    if (inst === "fiddle" || inst === "harmonica") {
      const ch = harm ? 1 : 0;
      list.forEach((n, i) => {
        let t = T(n.s); const te = T(n.s + n.len), next = list[i + 1], cont = next && next.s === n.s + n.len;
        let d = te - t;
        const leg = cont ? (rng() < (lively ? 0.25 : 0.45) ? "slur" : "bow") : "rel";
        const vv = vl * (n.s % spb === 0 ? 1 : 0.86) * (1 + gauss(rng) * 0.05);
        if (inst === "fiddle" && n.orn && !harm && d > 0.16) {
          ev.push({ k: "v", i: inst, ch, t, m: dstep(n.m, 1, scaleFor(keyPcs, chordAt(n.s))), d: 0.05, v: vv * 0.8, leg: "slur" });
          t += 0.05; d -= 0.05;
        }
        const slide = n.slide && !harm ? (inst === "harmonica" ? -1 : rng() < 0.5 ? -2 : -1) : 0;
        const bend = inst === "harmonica" && !harm && d > 0.35 && rng() < 0.3 ? -1 : 0;
        ev.push({ k: "v", i: inst, ch, t, m: n.m, d, v: vv, leg, slide: slide || bend, vib: d > 0.28 });
      });
    } else if (inst === "mandolin") {
      const tremMin = lively ? 0.45 : 0.3;
      for (const n of list) {
        const t = T(n.s) + hum(0.005), d = T(n.s + n.len) - T(n.s);
        if (d >= tremMin) {
          const rate = 12.5 + rng() * 2; let k = 0;
          const dbl = !harm && !lively && rng() < 0.6 ? under(n.m, chordAt(n.s), keyPcs) : null;
          for (let tt = t; tt < t + d - 0.04; tt += 1 / rate, k++) {
            const a = vl * (k === 0 ? 1 : k % 2 ? 0.62 : 0.74) * (1 + gauss(rng) * 0.08);
            pl("mandolin", tt + hum(0.003), n.m, 1.5 / rate, a, { rel: 0.03 });
            if (dbl) pl("mandolin", tt + 0.004, dbl, 1.5 / rate, a * 0.55, { rel: 0.03 });
          }
        } else {
          if (n.orn && !harm) pl("mandolin", t - 0.045, dstep(n.m, 1, scaleFor(keyPcs, chordAt(n.s))), 0.05, vl * 0.6, { rel: 0.02 });
          pl("mandolin", t, n.m, d + 0.05, vl * (n.s % spb === 0 ? 1 : 0.82), { rel: 0.06, slide: n.slide && !harm ? -1 : 0 });
        }
      }
    } else if (inst === "guitar") {
      for (const n of list) {
        const t = T(n.s) + hum(0.006), d = T(n.s + n.len) - T(n.s);
        pl("guitar", t, n.m, d + 0.12, vl * (n.s % spb === 0 ? 1 : 0.85), { rel: 0.1, slide: n.slide ? -2 : 0 });
      }
      if (!roles.guitar) for (let b = 0; b < nbeats; b += beats) { const ch = chordAt(b * spb); pl("guitar", T(b * spb) + 0.01, near(ch.root, 43), beatDur * beats * 0.9, 0.45 * dyn, { rel: 0.2 }); }
    } else if (inst === "accordion") {
      for (const n of list) {
        const t = T(n.s), d = T(n.s + n.len) - t;
        const ms = harm ? [n.m] : d > 0.3 ? [n.m, under(n.m, chordAt(n.s), keyPcs)] : [n.m];
        ev.push({ k: "r", t, ms, d: d * 0.96, v: vl * (1 + gauss(rng) * 0.05), lead: !harm });
      }
    }
  };
  let melodyForBanjo = null;
  if (sec.lead && notes.length) {
    if (sec.lead === "banjo") melodyForBanjo = fit(varied, "banjo");
    else leadLine(sec.lead, fit(varied, sec.lead), LEAD_VEL[sec.lead]);
    if (sec.harm) {
      const h = fit(varied.map((n) => ({ ...n, m: under(n.m, chordAt(n.s), keyPcs), orn: false, slide: false })), sec.harm);
      leadLine(sec.harm, h, LEAD_VEL[sec.harm] * 0.62, true);
    }
  }

  // ---------- banjo rolls (backing, or carrying the melody: Scruggs style, the tune on the strong notes) ----------
  const ROLLS = grid % 8 === 0 ? ["TIMTIMTM", "TIMTMITM", "TITMTITM", "TMITMITM"] : ["TIMTIM", "TMITMI", "TITMTI"];
  const drone = near(tune.keyPc, 69);
  const banjo = (mel, vl) => {
    const onset = new Map(); if (mel) for (const n of mel) onset.set(n.s, n);
    let pat = ROLLS[0], tc = 0, sounding = null;
    for (let s = 0; s < nslots; s++) {
      if (s % (grid * 2) === 0) pat = ROLLS[(rng() * ROLLS.length) | 0];
      const ch = chordAt(s), f = pat[s % pat.length];
      const lowT = closest([ch.root, ch.fifth], 57), mid = closest(ch.pcs, 64, [lowT]), high = closest(ch.pcs, 71, [mid]);
      const n = onset.get(s);
      if (n) { sounding = n; pl("banjo", T(s) + hum(0.004), n.m, 0.6, vl, { rel: 0.12, slide: n.slide ? -2 : 0 }); continue; }
      let m = f === "T" ? (tc++ % 2 ? drone : lowT) : f === "I" ? mid : high;
      if (sounding && m === sounding.m && sounding.s + sounding.len > s) m = f === "M" ? mid : high;
      const acc = s % spb === 0 ? 1 : 0.8;
      pl("banjo", T(s) + hum(0.004), m, 0.45, vel((mel ? 0.5 : 1) * vl * acc), { rel: 0.12 });
    }
  };
  if (melodyForBanjo) banjo(melodyForBanjo, LEAD_VEL.banjo);
  if (roles.banjo) banjo(null, (roles.banjo === "softroll" ? 0.2 : 0.3) * dyn);

  // ---------- guitar ----------
  if (roles.guitar === "boom") {
    let booms = 0, lastCh = null;
    for (let b = 0; b < nbeats; b++) {
      const s = b * spb, ch = chordAt(s);
      if (isBoom(b)) {
        const changed = ch !== lastCh; lastCh = ch;
        pl("guitar", T(s) + hum(), changed || booms % 2 === 0 ? near(ch.root, 45) : bassFifth(ch) + 12, beatDur * 0.9, vel(0.6 * dyn), { rel: 0.07 });
        booms = changed ? 1 : booms + 1;
      } else {
        strum("guitar", T(s) + hum(), gVoicing(ch), beatDur * 0.5, 0.42 * dyn);
        if (spb % 2 === 0 && (tune.feel === "lope" || tune.modern || rng() < 0.2)) strum("guitar", T(s + spb / 2) + hum(), gVoicing(ch).slice(-3), beatDur * 0.3, 0.24 * dyn, true, 0.008);
      }
    }
  } else if (roles.guitar === "pick") {
    // fingerpicking: the thumb on the beats (root / fifth), fingers between (top / middle of the chord)
    for (let b = 0; b < nbeats; b++) {
      const s = b * spb, ch = chordAt(s), vo = gVoicing(ch), top = vo[vo.length - 1], mid = vo[vo.length - 2] ?? top;
      const thumb = b % beats === 0 ? near(ch.root, 45) : b % 2 ? bassFifth(ch) + 12 : near(ch.root, 45);
      pl("guitar", T(s) + hum(), thumb, beatDur * 1.3, vel(0.5 * dyn), { rel: 0.15 });
      if (b % beats === 0) pl("guitar", T(s) + 0.006, top, beatDur * 1.5, vel(0.36 * dyn), { rel: 0.2 });
      if (spb % 2 === 0) pl("guitar", T(s + spb / 2) + hum(), b % 2 ? top : mid, beatDur * 1.1, vel(0.33 * dyn), { rel: 0.2 });
    }
  }
  // ---------- bass ----------
  const nextRoot = (s) => chordAt(Math.min(nslots - 1, s)).root;
  if (roles.bass) {
    const bv = 0.85 * dyn;
    let booms = 0, prevCh = null;
    for (let b = 0; b < nbeats; b++) {
      const s = b * spb, ch = chordAt(s), bib = b % beats, root = bassRoot(ch), fifth = bassFifth(ch), changed = ch !== prevCh;
      const barEnd = (Math.floor(b / beats) + 1) * beats * spb, nr = nextRoot(barEnd), target = near(nr, 38);
      const walkUp = bib === beats - 1 && nr !== ch.root && barEnd < nslots;
      let m = null, d = beatDur * 0.85;
      if (roles.bass === "two") {
        // root and fifth on the strong beats; a step into the next chord now and then
        if (isBoom(b)) { m = changed || booms % 2 === 0 ? root : fifth; booms = changed ? 1 : booms + 1; }
        else if (changed) m = root;
        else if (walkUp && rng() < (tune.modern ? 0.6 : 0.4)) m = target + (rng() < 0.5 ? -1 : 2);
      } else if (roles.bass === "walk") {
        const sc = scaleFor(keyPcs, ch);
        m = [root, rng() < 0.5 ? near(ch.third, root + 4) : dstep(root, 1, sc), changed ? root : fifth, walkUp ? target + (rng() < 0.6 ? -1 : 1) : dstep(fifth, 1, sc)][bib];
      } else if (roles.bass === "waltz") {
        if (bib === 0) { m = changed || Math.floor(b / beats) % 2 === 0 ? root : fifth; d = beatDur * 1.8; }
      } else if (roles.bass === "ballad") {
        if (bib === 0) { m = root; d = beatDur * 1.8; }
        else if (bib === 2) { m = changed ? root : fifth; d = beatDur * 1.8; }
        else if (changed) { m = root; d = beatDur * 0.9; }
        else if (tune.modern && walkUp && rng() < 0.5) { m = target - 1; d = beatDur * 0.4; }
      }
      prevCh = ch;
      if (m != null) pl("bass", T(s) + hum(0.005), m, d, vel(bv), { rel: 0.09 });
    }
  }
  // ---------- mandolin backing ----------
  if (roles.mandolin === "chop") {
    for (let b = 0; b < nbeats; b++) {
      const s = b * spb, ch = chordAt(s), vo = tonesIn(rich(ch).pcs, 62, 74).slice(-4);
      if (!isBoom(b)) strum("mandolin", T(s) + hum(0.004), vo, 0.06, 0.5 * dyn, false, 0.004);
      // newer arrangements: a ghost chop pushed ahead of the beat
      if (tune.modern && spb >= 2 && (b % beats === beats - 1 || (beats === 4 && b % 4 === 2)) && rng() < 0.7) strum("mandolin", T(s + spb - 1) + hum(0.003), vo.slice(-3), 0.04, 0.26 * dyn, true, 0.003);
    }
  } else if (roles.mandolin === "trem") {
    for (const sp of spans) {
      if (sp.len < spb * 2) continue;
      const t = T(sp.s), d = T(sp.s + sp.len) - t - 0.06, ms = [closest([sp.ch.third], 67), closest([sp.ch.fifth], 71)], rate = 11 + rng() * 2;
      let k = 0;
      for (let tt = t; tt < t + d; tt += 1 / rate, k++) { const a = 0.16 * dyn * (k % 2 ? 0.8 : 1) * (1 + gauss(rng) * 0.1) * Math.min(1, 0.4 + (k / rate) * 1.5); for (const m of ms) pl("mandolin", tt + hum(0.003), m, 1.4 / rate, a, { rel: 0.03 }); }
    }
  }
  // ---------- fiddle pads, accordion, string pad ----------
  if (roles.fiddle === "long") for (const sp of spans) {
    if (sp.len < spb) continue;
    const t = T(sp.s), d = T(sp.s + sp.len) - t;
    const a = closest([sp.ch.third], 68), b2 = closest([sp.ch.fifth, sp.ch.root], 62, [a]);
    ev.push({ k: "v", i: "fiddle", ch: 0, t: t + 0.02, m: a, d: d - 0.02, v: 0.22 * dyn, leg: "rel", vib: true, relT: 0.08 });
    ev.push({ k: "v", i: "fiddle", ch: 1, t: t + 0.03, m: b2, d: d - 0.03, v: 0.17 * dyn, leg: "rel", vib: true, relT: 0.08 });
  }
  if (roles.accordion === "pad") for (const sp of spans) {
    const t = T(sp.s), d = T(sp.s + sp.len) - t;
    ev.push({ k: "r", t: t + 0.01, ms: tonesIn(sp.ch.tri, 55, 67).slice(0, 3), d: d - 0.03, v: 0.13 * dyn });
  }
  if (roles.pad === "swell") for (const sp of spans) {
    const t = T(sp.s), d = T(sp.s + sp.len) - t, ch = rich(sp.ch);
    ev.push({ k: "pad", t, ms: [near(ch.root, 48), ...tonesIn(ch.pcs, 55, 69).slice(0, 4)], d, v: 0.32 * dyn });
  }
  // ---------- drums (newer arrangements only) ----------
  const perc = tune.modern && !sec.end ? sec.perc || "full" : "off";
  if (perc !== "off") {
    const ballad = tune.mood === "calm";
    for (let s = 0; s < nslots; s++) {
      const p = progress(s), b = Math.floor(s / spb), bib = b % beats, on = s % spb === 0, half = spb % 2 === 0 && s % spb === spb / 2;
      const full = perc === "full" || (perc === "build" && p >= 0.5), mid = perc !== "light" && (perc !== "build" || p >= 0.25);
      const lastBar = s >= nslots - grid;
      const dr = (n, vv, tt = T(s)) => ev.push({ k: "p", i: "drums", t: tt + hum(0.003), m: n, d: 0.5, v: vel(vv * dyn), vr: (rng() * 2) | 0, rel: 0.1 });
      // shaker / brush pulse
      if (spb >= 4 ? s % 2 === 0 : true) dr(ballad ? "brush" : "shaker", (on ? 0.22 : 0.34) * (perc === "light" ? 0.7 : 1) * (perc === "build" ? 0.6 + p * 0.5 : 1));
      if (!mid) continue;
      // kick on the strong beats, pushed a little in full grooves
      if (full && on && (bib === 0 || (beats === 4 && bib === 2 && !ballad))) dr("kick", 0.8);
      if (full && beats === 4 && ballad && s % grid === 5) dr("kick", 0.45);
      if (full && beats === 2 && s % grid === grid - 2 && rng() < 0.35) dr("kick", 0.5);
      // the backbeat: a slap in reels, a brush in the slow ones
      const back = beats === 2 ? bib === 1 && on : beats === 3 ? bib === 2 && on : (bib === 1 || bib === 3) && on;
      if (back) dr(ballad ? "brush" : "slap", ballad ? 0.75 : 0.62);
      // a build ends in a little fill
      if (perc === "build" && lastBar && !on && (beats === 2 || half)) dr("slap", 0.25 + 0.4 * ((s % grid) / grid));
    }
  }

  // ---------- the closing cadence ----------
  if (sec.end) {
    const ch = chordOf(sec.tonic), dur = beatDur * beats * 2, L = sec.lastLead;
    strum("guitar", t0, gVoicing(ch).concat(near(ch.root, 45)).sort((a, b) => a - b), dur, 0.55, false, 0.02);
    pl("bass", t0, bassRoot(ch), dur * 0.8, 0.85, { rel: 0.4 });
    const top = closest([ch.root], L === "harmonica" ? 72 : 74);
    if (L === "banjo" || (tune.feel === "reel" && L !== "mandolin")) [lowRoll(ch)].flat().forEach((m, k) => pl("banjo", t0 + k * slotDur, m, 0.8, k === 3 ? 0.8 : 0.5, { rel: 0.2 }));
    if (L === "mandolin") for (let tt = 0, k = 0; tt < dur * 0.7; tt += 1 / 12, k++) pl("mandolin", t0 + tt, top, 0.12, 0.7 * (1 - tt / dur) * (k % 2 ? 0.75 : 1), { rel: 0.03 });
    else if (L === "harmonica") ev.push({ k: "v", i: "harmonica", ch: 0, t: t0, m: top, d: dur * 0.8, v: 0.75, leg: "rel", vib: true, slide: -1, relT: 0.25 });
    else if (L === "accordion") ev.push({ k: "r", t: t0, ms: [top, ...tonesIn(ch.tri, 57, 69)], d: dur * 0.8, v: 0.4, lead: true });
    else {
      ev.push({ k: "v", i: "fiddle", ch: 0, t: t0 + 0.02, m: top, d: dur * 0.85, v: 0.72, leg: "rel", vib: true, relT: 0.3 });
      ev.push({ k: "v", i: "fiddle", ch: 1, t: t0 + 0.04, m: under(top, ch, keyPcs), d: dur * 0.85, v: 0.45, leg: "rel", vib: true, relT: 0.3 });
    }
    if (tune.modern) { ev.push({ k: "p", i: "drums", t: t0, m: "kick", d: 0.5, v: 0.8, vr: 0, rel: 0.1 }); if (tune.mood === "calm") ev.push({ k: "pad", t: t0, ms: [near(ch.root, 48), ...tonesIn(ch.pcs, 55, 69)], d: dur, v: 0.3 }); }
    else if (FEEL[tune.feel].accordion) ev.push({ k: "r", t: t0, ms: tonesIn(ch.tri, 55, 67), d: dur * 0.8, v: 0.14 });
  }
  function lowRoll(ch) { return [closest([ch.root], 55), closest([ch.third], 64), closest([ch.fifth], 67), closest([ch.root], 74)]; }

  ev.sort((a, b) => a.t - b.t);
  return { ev, dur: (to - from) * beats * beatDur };
}

// ======================= a player: one tune from start to its last chord =======================
class Player {
  constructor(E, tune, t0, seed, opt = {}) {
    this.E = E; this.tune = tune; this.rng = mulberry(seed); this.seed = seed;
    // long (16-bar) parts are played as two halves, so a change of mood never waits more than 8 bars
    this.form = tune.form.flatMap((sec) => (sec.p && tune.parts[sec.p].bars >= 16 ? [{ ...sec, half: 0 }, { ...sec, half: 1 }] : [sec]));
    this.idx = opt.startSection || 0; this.tNext = t0;
    this.q = []; this.qi = 0; this.ending = false; this.endQueued = false; this.endAt = Infinity; this.lastLead = "fiddle";
    this.out = {}; this.voices = {};
    for (const k of INSTRUMENTS) { const g = E.ac.createGain(); g.connect(E.bus[k]); this.out[k] = g; }
  }
  finishSoon() { this.ending = true; }
  generate() {
    let sec;
    if (this.ending || this.idx >= this.form.length) { sec = { end: true, tonic: this.tune.key, lastLead: this.lastLead }; this.endQueued = true; }
    else { sec = this.form[this.idx++]; if (sec.lead) this.lastLead = sec.lead; }
    const { ev, dur } = renderSection(this, sec, this.tNext);
    for (const e of ev) this.q.push(e);
    this.tNext += dur;
    if (sec.end) this.endAt = this.tNext;
  }
  pump(until) {
    while (!this.endQueued && this.tNext < until + GEN_AHEAD) this.generate();
    while (this.qi < this.q.length && this.q[this.qi].t < until) this.play(this.q[this.qi++]);
    if (this.qi > 1500) { this.q = this.q.slice(this.qi); this.qi = 0; }
  }
  play(e) {
    const E = this.E;
    if (e.t < E.ac.currentTime) E.late++;                        // handed over too late (would mean a stutter)
    if (e.k === "p") E.pluck(this.out[e.i], e.i, e.t, e.m, e.d, e.v, e);
    else if (e.k === "v") { const key = e.i + e.ch; (this.voices[key] ||= makeVoice(E, this.out[e.i], e.i)).note(e.t, e.m, e.d, e.v, e); }
    else if (e.k === "r") E.reed(this.out.accordion, e.t, e.ms, e.d, e.v, e.lead);
    else if (e.k === "pad") E.pad(this.out.pad, e.t, e.ms, e.d, e.v);
  }
  get done() { return this.endQueued && this.qi >= this.q.length; }
  dispose(t = this.E.ac.currentTime) {
    for (const v of Object.values(this.voices)) v.stop(t);
    for (const g of Object.values(this.out)) { g.gain.setTargetAtTime(0, t, 0.2); }
    setTimeout(() => { for (const g of Object.values(this.out)) g.disconnect(); }, 2500);
  }
}
// sample buffers a tune will need, so they can be made a few at a time before they're due
function needs(tune, seed) {
  const fake = { tune, rng: mulberry(seed) }, set = new Set();
  let t = 0;
  for (const sec of [...tune.form, { end: true, tonic: tune.key, lastLead: "fiddle" }]) {
    const { ev, dur } = renderSection(fake, sec, t); t += dur;
    for (const e of ev) if (e.k === "p") set.add(`${e.i}:${e.m}:${e.vr}`);
  }
  return set;
}

// ======================= the game's music: moods, playlist, settings =======================
export function installMusic(ctx = {}) {
  const KEY = "paydirt-music";
  let on = true, vol = 0.4;
  try { const s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s) { on = s.on !== false; vol = Math.min(1, Math.max(0, +s.vol || 0)); if (!(s.vol >= 0)) vol = 0.4; } } catch { /* defaults */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ on, vol })); } catch { /* private mode */ } };
  let ac = null, E = null, timer = 0, unlocked = false, mood = "calm", cur = null, players = [], warmQ = [];
  const lists = { calm: SONGBOOK.filter((t) => t.mood === "calm").map((t) => t.index), lively: SONGBOOK.filter((t) => t.mood === "lively").map((t) => t.index) };
  const session = (Math.random() * 1e9) | 0, ptr = { calm: (Math.random() * lists.calm.length) | 0, lively: (Math.random() * lists.lively.length) | 0 }, plays = {};
  const gainOf = (v) => v * v;                                    // the slider is perceptual-ish
  const listeners = new Set();
  const changed = () => { for (const f of listeners) f(api.state()); };

  function ensure() {
    if (ac) return true;
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "playback" });
      E = makeEngine(ac, ac.destination); E.out.gain.value = 0;
      return true;
    } catch (e) { console.warn("music: no audio", e); ac = null; return false; }
  }
  function newPlayer(t) {
    const list = lists[mood], idx = list[ptr[mood]++ % list.length], tune = SONGBOOK[idx];
    plays[idx] = (plays[idx] || 0) + 1;
    const seed = (session + idx * 7919 + plays[idx] * 104729) | 0;
    const p = new Player(E, tune, t, seed);
    players.push(p);
    for (const k of needs(tune, seed)) if (!bufCache.has(k)) warmQ.push(k);
    changed();
    return p;
  }
  function warm(ms) {
    const t0 = performance.now();
    while (warmQ.length && performance.now() - t0 < ms) { const [i, m, v] = warmQ.shift().split(":"); getBuf(i, i === "drums" ? m : +m, +v); }
  }
  function tick() {
    if (!ac || !on) return;
    const now = ac.currentTime, until = now + (document.hidden ? LOOK_HIDDEN : LOOK);
    if (!cur) cur = newPlayer(now + 0.15);
    if (cur.tune.mood !== mood) cur.finishSoon();
    if (cur.endQueued && until + GEN_AHEAD >= cur.endAt + GAP) cur = newPlayer(cur.endAt + GAP);
    for (const p of players) p.pump(until);
    players = players.filter((p) => { if (p !== cur && p.done && now > p.endAt + 5) { p.dispose(); return false; } return true; });
    warm(4);
  }
  function start() {
    if (!ensure()) return;
    if (ac.state !== "running") ac.resume();
    E.out.gain.cancelScheduledValues(ac.currentTime);
    E.out.gain.setTargetAtTime(gainOf(vol), ac.currentTime, 0.15);
    if (!timer) timer = setInterval(tick, 100);
    tick();
  }
  function halt() {
    if (!ac) return;
    clearInterval(timer); timer = 0;
    E.out.gain.cancelScheduledValues(ac.currentTime);
    E.out.gain.setTargetAtTime(0, ac.currentTime, 0.12);
    setTimeout(() => {
      if (on) return;
      for (const p of players) p.dispose(); players = []; cur = null;
      ac.suspend();
    }, 700);
  }
  const api = {
    // the first click or key: browsers only let sound start after one
    unlock() { if (unlocked) return; unlocked = true; if (on) start(); },
    play() { on = true; save(); if (unlocked) start(); changed(); },
    stop() { on = false; save(); halt(); changed(); },
    toggle() { unlocked = true; if (on) api.stop(); else api.play(); return on; },
    setVolume(v) {
      vol = Math.min(1, Math.max(0, +v || 0)); save();
      if (ac && on) E.out.gain.setTargetAtTime(gainOf(vol), ac.currentTime, 0.08);
      changed();
    },
    // "calm" (working the year) or "lively" (the land auction): the switch waits for the end of a section
    setMood(m) { if ((m === "calm" || m === "lively") && m !== mood) { mood = m; } },
    state() { return { on, vol, mood, playing: cur ? cur.tune.name : "", src: cur ? cur.tune.src : "", unlocked, late: E ? E.late : 0, players: players.length }; },
    onChange(f) { listeners.add(f); },
    get ac() { return ac; },
  };
  return api;
}

// ======================= a self-test: render offline and measure (no ears needed) =======================
function stats(name, buf) {
  let peak = 0, sum = 0, nan = 0, n = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) { const x = d[i]; if (!Number.isFinite(x)) { nan++; continue; } const a = Math.abs(x); if (a > peak) peak = a; sum += x * x; n++; }
  }
  const rms = Math.sqrt(sum / Math.max(1, n));
  return { name, peak: +peak.toFixed(3), rmsDb: +(20 * Math.log10(rms + 1e-9)).toFixed(1), nan, ok: nan === 0 && peak < 1 && rms > 1e-3 };
}
// one instrument alone through the whole chain
async function renderDemo(inst, sec = 3, sr = 44100) {
  const oac = new OfflineAudioContext(2, Math.floor(sr * sec), sr), E = makeEngine(oac, oac.destination);
  E.out.gain.value = 1;
  const out = oac.createGain(); out.connect(E.bus[inst]);
  const notes = [55, 59, 62, 67, 71, 74, 67, 62];
  if (PLUCK[inst]) notes.forEach((m, k) => E.pluck(out, inst, 0.05 + k * 0.3, inst === "bass" ? m - 24 : m, 0.4, 0.9));
  else if (inst === "fiddle" || inst === "harmonica") { const v = makeVoice(E, out, inst); notes.forEach((m, k) => v.note(0.05 + k * 0.32, m + 12, 0.3, 0.8, { leg: k % 2 ? "bow" : "slur", vib: true, slide: k === 4 ? -1 : 0 })); v.note(2.7, 79, 0.2, 0.5, {}); }
  else if (inst === "accordion") { E.reed(out, 0.05, [55, 59, 62], 1.2, 0.4); E.reed(out, 1.3, [67, 71], 1.2, 0.5, true); }
  else if (inst === "pad") E.pad(out, 0.05, [43, 55, 59, 62, 66], 2.4, 0.35);
  else if (inst === "drums") ["kick", "shaker", "slap", "shaker", "kick", "brush", "slap", "shaker"].forEach((n, k) => E.pluck(out, "drums", 0.05 + k * 0.3, n, 0.5, 0.8, { rel: 0.1 }));
  return stats(inst, await oac.startRendering());
}
// a stretch of a tune from a given section, the whole band
async function renderTune(index, startSection = 0, sec = 8, sr = 44100) {
  const oac = new OfflineAudioContext(2, Math.floor(sr * sec), sr), E = makeEngine(oac, oac.destination);
  E.out.gain.value = 1;
  const tune = SONGBOOK[index], p = new Player(E, tune, 0.05, 12345 + index, { startSection });
  p.pump(sec);
  const buf = await oac.startRendering();
  return { ...stats(`${tune.name} @${startSection}`, buf), events: p.qi };
}
export async function musicSelfTest({ seconds = 8 } = {}) {
  const out = { instruments: [], tunes: [], lengths: [] };
  for (const k of INSTRUMENTS) out.instruments.push(await renderDemo(k));
  for (const t of SONGBOOK) {
    for (const s of [0, Math.floor(t.form.length / 2), t.form.length - 1]) out.tunes.push(await renderTune(t.index, s, seconds));
    out.lengths.push({ name: t.name, mood: t.mood, sec: Math.round(tuneLength(t)) });
  }
  out.allOk = [...out.instruments, ...out.tunes].every((r) => r.ok);
  return out;
}
export function tuneLength(t) {
  const beat = 60 / t.bpm;
  let bars = 2;                                          // the closing cadence
  for (const s of t.form) bars += s.intro ? s._part.bars : s.kick ? 2 : t.parts[s.p].bars;
  return bars * t.beats * beat;
}
