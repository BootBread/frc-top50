// Saves: each 16 m chunk of the claim is saved on its own as compact binary (whole millimetres), gzipped,
// so an endless save only ever writes the parts of the claim that changed. Online the room server keeps
// them (host only); solo they go to this browser's IndexedDB.
import { bytesToB64, b64ToBytes } from "./util.js";

const VERSION = 2;            // 2: adds natural ground left (natTop) and gold in moved material (goldM)
const BYTES = 13;             // per vertex: height, firm, natTop (int16 mm), gravel (uint16 mm), pack (uint8), gold (float32 g)
async function gz(bytes) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer()); }
async function gunz(bytes) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()); }

export function installSave(ctx) {
  const T = ctx.T, { CH, NC, W, G } = T;
  const { heights, base, firm, loose, gravH, pack, pack0, natTop, goldM } = T;
  // the vertices a chunk owns: its own square, plus the far edge of the claim for the last row and column
  function span(k) {
    const x0 = Math.floor(k / NC) * CH, z0 = (k % NC) * CH;
    return { x0, z0, x1: x0 + CH === G ? G : x0 + CH - 1, z1: z0 + CH === G ? G : z0 + CH - 1 };
  }
  // "" when the chunk is as the claim started (so the save can be dropped)
  async function encodeChunk(k) {
    const s = span(k), nx = s.x1 - s.x0 + 1, nz = s.z1 - s.z0 + 1, n = nx * nz;
    const buf = new ArrayBuffer(1 + n * BYTES), dv = new DataView(buf);
    dv.setUint8(0, VERSION);
    let o = 1, changed = false;
    const each = (f) => { for (let xi = s.x0; xi <= s.x1; xi++) for (let zi = s.z0; zi <= s.z1; zi++) f(zi + xi * W); };
    each((i) => { const v = Math.max(-32767, Math.min(32767, Math.round((heights[i] - base[i]) * 1000))); if (v) changed = true; dv.setInt16(o, v, true); o += 2; });
    each((i) => { dv.setInt16(o, Math.max(-32767, Math.min(32767, Math.round((firm[i] - base[i]) * 1000))), true); o += 2; });
    each((i) => { const v = Math.min(65535, Math.round(gravH[i] * 1000)); if (v) changed = true; dv.setUint16(o, v, true); o += 2; });
    each((i) => { const v = Math.round(pack[i] * 255); if (v !== pack0[i] * 255) changed = true; dv.setUint8(o, v); o += 1; });
    each((i) => { const v = Math.max(-32767, Math.min(32767, Math.round((natTop[i] - base[i]) * 1000))); if (v) changed = true; dv.setInt16(o, v, true); o += 2; });
    each((i) => { if (goldM[i]) changed = true; dv.setFloat32(o, goldM[i], true); o += 4; });
    return changed ? bytesToB64(await gz(new Uint8Array(buf))) : "";
  }
  async function decodeChunk(k, b64) {
    if (!(k >= 0 && k < NC * NC) || typeof b64 !== "string" || !b64) return false;
    const bytes = await gunz(b64ToBytes(b64)), dv = new DataView(bytes.buffer);
    const s = span(k), n = (s.x1 - s.x0 + 1) * (s.z1 - s.z0 + 1);
    if (dv.getUint8(0) !== VERSION || bytes.length !== 1 + n * BYTES) return false;
    let o = 1;
    const each = (f) => { for (let xi = s.x0; xi <= s.x1; xi++) for (let zi = s.z0; zi <= s.z1; zi++) f(zi + xi * W); };
    each((i) => { const v = dv.getInt16(o, true); heights[i] = base[i] + v / 1000; if (v) loose[i] = 1; o += 2; });
    each((i) => { firm[i] = Math.min(heights[i], base[i] + dv.getInt16(o, true) / 1000); o += 2; });
    each((i) => { gravH[i] = dv.getUint16(o, true) / 1000; o += 2; });
    each((i) => { pack[i] = dv.getUint8(o) / 255; o += 1; });
    each((i) => { natTop[i] = Math.max(T.bedTop[i], Math.min(base[i], base[i] + dv.getInt16(o, true) / 1000)); o += 2; });
    each((i) => { const g = dv.getFloat32(o, true); goldM[i] = Number.isFinite(g) && g > 0 ? g : 0; o += 4; });
    T.dirtyChunk(k);
    return true;
  }

  // ---------- solo saves: IndexedDB ----------
  let dbp = null;
  const db = () => (dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open("paydirt", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  async function idb(mode, f) { const d = await db(); return new Promise((res, rej) => { const tx = d.transaction("kv", mode), st = tx.objectStore("kv"), out = f(st); tx.oncomplete = () => res(out && out.result); tx.onerror = () => rej(tx.error); }); }
  const local = {
    put: (key, val) => idb("readwrite", (st) => (val === "" ? st.delete(key) : st.put(val, key))),
    all: (prefix) => idb("readonly", (st) => st.getAll(IDBKeyRange.bound(prefix, prefix + "￿"))),
    keys: (prefix) => idb("readonly", (st) => st.getAllKeys(IDBKeyRange.bound(prefix, prefix + "￿"))),
    get: (key) => idb("readonly", (st) => st.get(key)),
  };

  // the claim's props (rocks): position, rotation, and which ones were crushed
  function propsState() {
    const r3 = (v) => Math.round(v * 1000) / 1000;
    return { rk: ctx.props.map((p) => { const t = p.body.translation(), q = p.body.rotation(); return [r3(t.x), r3(t.y), r3(t.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w)]; }), crushed: [...ctx.V.crushed],
      factory: ctx.factory ? ctx.factory.getState(true) : null, plots: ctx.plots ? ctx.plots.getState() : null };
  }
  function applyProps(s) {
    if (!s || !Array.isArray(s.rk)) return;
    if (s.factory && ctx.factory) ctx.factory.setState(s.factory);         // first: it re-makes the logs of felled trees, so every prop exists
    if (s.plots && ctx.plots) ctx.plots.setState(s.plots, false);
    ctx.props.forEach((p, n) => {
      const a = s.rk[n];
      if (!Array.isArray(a) || a.length !== 7 || !a.every(Number.isFinite)) return;
      p.body.setTranslation({ x: a[0], y: a[1], z: a[2] }, true); p.body.setRotation({ x: a[3], y: a[4], z: a[5], w: a[6] }, true);
      if (p.body.isDynamic()) { p.body.setLinvel({ x: 0, y: 0, z: 0 }, true); p.body.setAngvel({ x: 0, y: 0, z: 0 }, true); }
      T.ensureColliders(a[0], a[2], p.type === "log" ? 7 : 4);        // a long log needs ground under its whole length
    });
    if (Array.isArray(s.crushed)) for (const k of s.crushed) if (Number.isInteger(k)) ctx.V.markCrushed(k);
  }

  // write every changed chunk (and the props) somewhere: `put(key, value)`
  let saving = false;
  async function saveChanged(put) {
    if (saving) return 0;
    saving = true;
    try {
      const ks = [...T.saveDirty]; T.saveDirty.clear();
      for (const k of ks) await put("c:" + k, await encodeChunk(k));
      await put("props", JSON.stringify(propsState()));
      return ks.length;
    } finally { saving = false; }
  }
  const claimKey = () => `${ctx.claim.id}:`;
  async function saveSolo() { return saveChanged((k, v) => local.put(claimKey() + k, v)); }
  async function loadSolo() {
    const prefix = claimKey(), keys = await local.keys(prefix + "c:");
    let n = 0;
    for (const key of keys) { const k = +key.slice(prefix.length + 2); if (await decodeChunk(k, await local.get(key))) n++; }
    const p = await local.get(prefix + "props");
    if (p) { try { applyProps(JSON.parse(p)); } catch {} }
    T.flush(ctx.props);
    return n;
  }
  async function wipeSolo() { const prefix = claimKey(), keys = await local.keys(prefix); for (const k of keys) await local.put(k, ""); }

  return { encodeChunk, decodeChunk, propsState, applyProps, saveChanged, saveSolo, loadSolo, wipeSolo, span };
}
