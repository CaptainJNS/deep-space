import type { Quat, V3 } from '../core/math';
import type { Loc } from '../space/frames';
import { EVENT_KINDS, type EventRec } from '../universe/fate';
import { DSO_CELL, LAYERS } from '../universe/stars';

/** Version of the container and of the record layout. 2 added events; codes of version 1 still load. */
export const FORMAT = 2;
export const PREFIX = `DS${FORMAT}-`;
/** Saves of Colonization: the same record with one more section. Version 1 of the game refuses them and says why. */
export const CAREER_FORMAT = 3, CAREER_PREFIX = `DS${CAREER_FORMAT}-`;
const MAX_CAREER = 1_000_000;
export const MAX_CODE_CHARS = 3_000_000;
export const MAX_RAW_BYTES = 6_000_000;
const MAX_LIST = 200_000;

export interface OrbitData { id: string; r: number; want: number; n: V3 }
export interface JournalEntry { id: string; play: number; date: number }
export interface SaveData {
  kind: 'full' | 'short';
  seed: number; generator: number; date: number;
  worldTime: number; playTime: number;
  loc: Loc; q: Quat; speed: number; limit: number;
  /** Camera direction; absent in saves made by 1.0, where it was the same as the ship's. */
  view?: Quat;
  orbit: OrbitData | null; target: string | null;
  route: { stops: string[]; index: number; auto: boolean };
  visited: [string, number][];
  journal: JournalEntry[];
  links: [string, string][];
  /** What has happened around the player, and the play time at which something may happen again. */
  events?: EventRec[]; due?: number;
  /** Colonization: its state as JSON. Exploration has none. */
  career?: string;
}
export type CodeError = 'empty' | 'prefix' | 'version' | 'chars' | 'tooLarge' | 'checksum' | 'corrupt' | 'world' | 'mode';
export class SaveError extends Error {
  constructor(readonly code: CodeError) { super(code); }
}

// ---- Binary primitives ----
class Writer {
  buf = new Uint8Array(1024); n = 0;
  private dv = new DataView(this.buf.buffer);
  private need(k: number) {
    if (this.n + k <= this.buf.length) return;
    const b = new Uint8Array(Math.max(this.buf.length * 2, this.n + k));
    b.set(this.buf); this.buf = b; this.dv = new DataView(b.buffer);
  }
  u8(v: number) { this.need(1); this.buf[this.n++] = v; }
  f64(v: number) { this.need(8); this.dv.setFloat64(this.n, v, true); this.n += 8; }
  f32(v: number) { this.need(4); this.dv.setFloat32(this.n, v, true); this.n += 4; }
  /** Unsigned, up to 2^53. */
  uint(v: number) { v = Math.max(0, Math.floor(v)); while (v >= 128) { this.u8((v % 128) | 128); v = Math.floor(v / 128); } this.u8(v); }
  int(v: number) { this.uint(v >= 0 ? v * 2 : -v * 2 - 1); }
  str(s: string) { const b = new TextEncoder().encode(s); this.uint(b.length); this.need(b.length); this.buf.set(b, this.n); this.n += b.length; }
  v3(v: V3) { v.forEach((x) => this.f64(x)); }
  done() { return this.buf.slice(0, this.n); }
}
class Reader {
  n = 0;
  private dv: DataView;
  constructor(private b: Uint8Array) { this.dv = new DataView(b.buffer, b.byteOffset, b.byteLength); }
  private need(k: number) { if (this.n + k > this.b.length) throw new SaveError('corrupt'); }
  u8() { this.need(1); return this.b[this.n++]; }
  f64() { this.need(8); const v = this.dv.getFloat64(this.n, true); this.n += 8; if (!Number.isFinite(v)) throw new SaveError('corrupt'); return v; }
  f32() { this.need(4); const v = this.dv.getFloat32(this.n, true); this.n += 4; if (!Number.isFinite(v)) throw new SaveError('corrupt'); return v; }
  uint() {
    let v = 0, m = 1;
    for (let i = 0; i < 8; i++) { const c = this.u8(); v += (c & 127) * m; if (c < 128) { if (v > Number.MAX_SAFE_INTEGER) break; return v; } m *= 128; }
    throw new SaveError('corrupt');
  }
  int() { const v = this.uint(); return v % 2 ? -(v + 1) / 2 : v / 2; }
  str() {
    const k = this.uint(); if (k > 64) throw new SaveError('corrupt'); this.need(k);
    const s = new TextDecoder().decode(this.b.subarray(this.n, this.n + k)); this.n += k;
    if (!/^[\w./#-]*$/.test(s)) throw new SaveError('corrupt');
    return s;
  }
  v3(): V3 { return [this.f64(), this.f64(), this.f64()]; }
  text(): string { const k = this.uint(); if (k > MAX_CAREER) throw new SaveError('corrupt'); this.need(k); const s = new TextDecoder().decode(this.b.subarray(this.n, this.n + k)); this.n += k; return s; }
  list(max = MAX_LIST) { const k = this.uint(); if (k > max || k > this.b.length) throw new SaveError('corrupt'); return k; }
  sub(k: number) { this.need(k); const r = new Reader(this.b.subarray(this.n, this.n + k)); this.n += k; return r; }
  get left() { return this.b.length - this.n; }
}

// ---- Object ids: written relative to the previous one, so a journal stays compact ----
const enum T { raw, galaxy, star, core, real, cluster, dso, realDso }
const KEYS = ['b0', 'b1', 'c0', 'm0', 'w0', 's0', 's1'];
class IdContext { gal = 0; pos: V3 = [-26000, 55, 0]; }

function writeKey(w: Writer, k: string) {
  const i = KEYS.indexOf(k);
  let m: RegExpExecArray | null;
  if (i >= 0) w.u8(32 + i);
  else if (/^\d{1,2}$/.test(k) && +k < 32) w.u8(+k);
  else if ((m = /^(\d{1,2})\.(\d)$/.exec(k)) && +m[1] >= 1 && +m[1] <= 15 && +m[2] < 8) w.u8(64 + (+m[1] - 1) * 8 + +m[2]);
  else { w.u8(255); w.str(k); }
}
function readKey(r: Reader): string {
  const c = r.u8();
  if (c < 32) return String(c);
  if (c < 32 + KEYS.length) return KEYS[c - 32];
  if (c >= 64 && c < 184) return `${Math.floor((c - 64) / 8) + 1}.${(c - 64) % 8}`;
  if (c === 255) return r.str();
  throw new SaveError('corrupt');
}
function writeCell(w: Writer, ctx: IdContext, cell: number, c: number[], n: number) {
  for (let i = 0; i < 3; i++) { w.int(c[i] - Math.floor(ctx.pos[i] / cell)); ctx.pos[i] = (c[i] + 0.5) * cell; }
  w.uint(n);
}
function readCell(r: Reader, ctx: IdContext, cell: number): [number, number, number, number] {
  const c = [0, 0, 0];
  for (let i = 0; i < 3; i++) { c[i] = r.int() + Math.floor(ctx.pos[i] / cell); if (Math.abs(c[i]) > 999999) throw new SaveError('corrupt'); ctx.pos[i] = (c[i] + 0.5) * cell; }
  const n = r.uint(); if (n > 99999) throw new SaveError('corrupt');
  return [c[0], c[1], c[2], n];
}
function writeId(w: Writer, ctx: IdContext, id: string) {
  const [path, key] = id.split('#');
  const m = /^(\d{1,3})\/(.+)$/.exec(path);
  const head = (t: T, gal: number) => {
    const same = gal === ctx.gal;
    w.u8(t | (key !== undefined ? 8 : 0) | (same ? 16 : 0));
    if (!same) { w.uint(gal); ctx.gal = gal; ctx.pos = [0, 0, 0]; }
  };
  let x: RegExpExecArray | null;
  if ((x = /^G(\d{1,3})$/.exec(path))) { w.u8(T.galaxy); w.uint(+x[1]); return; }
  const sid = m?.[2] ?? '';
  if (m && sid === 'c') head(T.core, +m[1]);
  else if (m && (x = /^r(\d+)$/.exec(sid))) { head(T.real, +m[1]); w.uint(+x[1]); }
  else if (m && (x = /^R(\d+)$/.exec(sid))) { head(T.realDso, +m[1]); w.uint(+x[1]); }
  else if (m && (x = /^([0-6])\.(-?\d+)\.(-?\d+)\.(-?\d+)\.(\d+)$/.exec(sid))) {
    head(T.star, +m[1]); w.u8(+x[1]); writeCell(w, ctx, LAYERS[+x[1]].cell, [+x[2], +x[3], +x[4]], +x[5]);
  } else if (m && (x = /^D\.(-?\d+)\.(-?\d+)\.(-?\d+)\.(\d+)$/.exec(sid))) {
    head(T.dso, +m[1]); writeCell(w, ctx, DSO_CELL, [+x[1], +x[2], +x[3]], +x[4]);
  } else if (m && (x = /^kD\.(-?\d+)\.(-?\d+)\.(-?\d+)\.(\d+)\.(\d+)$/.exec(sid))) {
    head(T.cluster, +m[1]); writeCell(w, ctx, DSO_CELL, [+x[1], +x[2], +x[3]], +x[4]); w.uint(+x[5]);
  } else { w.u8(T.raw); w.str(id); return; }
  if (key !== undefined) writeKey(w, key);
}
function readId(r: Reader, ctx: IdContext): string {
  const h = r.u8(), t = h & 7;
  if (h > 31) throw new SaveError('corrupt');
  if (t === T.raw) return r.str();
  if (t === T.galaxy) return `G${r.uint()}`;
  if (!(h & 16)) { ctx.gal = r.uint(); ctx.pos = [0, 0, 0]; if (ctx.gal > 999) throw new SaveError('corrupt'); }
  let s: string;
  switch (t) {
    case T.core: s = 'c'; break;
    case T.real: s = `r${r.uint()}`; break;
    case T.realDso: s = `R${r.uint()}`; break;
    case T.star: { const l = r.u8(); if (l > 6) throw new SaveError('corrupt'); s = `${l}.${readCell(r, ctx, LAYERS[l].cell).join('.')}`; break; }
    case T.dso: s = `D.${readCell(r, ctx, DSO_CELL).join('.')}`; break;
    default: s = `kD.${readCell(r, ctx, DSO_CELL).join('.')}.${r.uint()}`;
  }
  return `${ctx.gal}/${s}` + (h & 8 ? '#' + readKey(r) : '');
}

// ---- Record: tagged sections. Unknown tags are skipped, so later versions can add fields ----
const enum S { head = 1, place = 2, orbit = 3, target = 4, route = 5, visited = 6, journal = 7, links = 8, view = 9, events = 10, clock = 11, career = 12 }

export function encodeRecord(d: SaveData): Uint8Array {
  const out = new Writer();
  const section = (tag: S, fn: (w: Writer, ctx: IdContext) => void) => {
    const w = new Writer(); fn(w, new IdContext());
    const b = w.done(); out.uint(tag); out.uint(b.length);
    for (const x of b) out.u8(x);
  };
  out.u8(d.career ? CAREER_FORMAT : FORMAT); out.u8(d.kind === 'full' ? 1 : 2);
  section(S.head, (w) => { w.uint(d.seed); w.uint(d.generator); w.uint(d.date / 1000); w.f64(d.worldTime); w.uint(d.playTime); });
  section(S.place, (w) => {
    w.int(d.loc.gal); w.str(d.loc.sys ?? ''); w.str(d.loc.body ?? ''); w.v3(d.loc.p); d.q.forEach((x) => w.f32(x)); w.f64(d.speed); w.u8(Math.round(d.limit * 200));
  });
  if (d.view) section(S.view, (w) => d.view!.forEach((x) => w.f32(x)));
  if (d.kind === 'full') {
    if (d.orbit) section(S.orbit, (w, c) => { writeId(w, c, d.orbit!.id); w.f64(d.orbit!.r); w.f64(d.orbit!.want); w.v3(d.orbit!.n); });
    if (d.target) section(S.target, (w, c) => writeId(w, c, d.target!));
    if (d.route.stops.length) section(S.route, (w, c) => { w.u8(d.route.auto ? 1 : 0); w.uint(d.route.index); w.uint(d.route.stops.length); d.route.stops.forEach((s) => writeId(w, c, s)); });
    section(S.visited, (w, c) => {
      w.uint(d.visited.length);
      let t = 0;
      for (const [id, at] of d.visited) { writeId(w, c, id); w.int(Math.round(at) - t); t = Math.round(at); }
    });
    if (d.journal.length) section(S.journal, (w, c) => { w.uint(d.journal.length); d.journal.forEach((j) => { writeId(w, c, j.id); w.uint(j.play); w.uint(j.date / 1000); }); });
    if (d.links.length) section(S.links, (w, c) => { w.uint(d.links.length); d.links.forEach(([a, b]) => { writeId(w, c, a); writeId(w, c, b); }); });
    // Flybys leave no trace, so only the latest thousands of events are worth keeping.
    const events = d.events?.slice(-5000) ?? [];
    if (events.length) section(S.events, (w, c) => {
      w.uint(events.length);
      for (const e of events) {
        writeId(w, c, e.sys); w.u8(EVENT_KINDS.indexOf(e.kind)); w.f64(e.at); w.uint(e.seed); w.uint(e.play); w.uint(e.date / 1000);
        if (e.kind === 'impact') { w.str(e.a ?? ''); w.str(e.b ?? ''); }
        const ways = [e.p, e.v, e.w]; w.u8(ways.reduce((n, x, i) => n | (x ? 1 << i : 0), 0)); if (e.p) w.str(e.body ?? ''); ways.forEach((x) => x && w.v3(x));
      }
    });
    if (d.due !== undefined) section(S.clock, (w) => w.uint(d.due!));
    if (d.career) section(S.career, (w) => { const b = new TextEncoder().encode(d.career); w.uint(b.length); for (const x of b) w.u8(x); });
  }
  return out.done();
}

export function decodeRecord(b: Uint8Array): SaveData {
  const r = new Reader(b);
  const format = r.u8();
  if (format > CAREER_FORMAT || format < 1) throw new SaveError('version');
  // Records of format 1 have the same sections, only without events.
  const kind = r.u8();
  if (kind !== 1 && kind !== 2) throw new SaveError('corrupt');
  const d: Partial<SaveData> & Pick<SaveData, 'visited' | 'journal' | 'links' | 'route' | 'orbit' | 'target'> = {
    kind: kind === 1 ? 'full' : 'short', visited: [], journal: [], links: [], route: { stops: [], index: 0, auto: false }, orbit: null, target: null,
  };
  while (r.left > 0) {
    const tag = r.uint(), s = r.sub(r.uint()), c = new IdContext();
    switch (tag) {
      case S.head: d.seed = s.uint(); d.generator = s.uint(); d.date = s.uint() * 1000; d.worldTime = s.f64(); d.playTime = s.uint(); break;
      case S.place: {
        const gal = s.int(), sys = s.str() || null, body = s.str() || null, p = s.v3();
        d.loc = { gal, sys, body, p }; d.q = [s.f32(), s.f32(), s.f32(), s.f32()]; d.speed = s.f64(); d.limit = Math.min(1, s.u8() / 200);
        break;
      }
      case S.view: {
        const v: Quat = [s.f32(), s.f32(), s.f32(), s.f32()];
        if (Math.abs(Math.hypot(...v) - 1) > 0.05) throw new SaveError('corrupt');
        d.view = v;
        break;
      }
      case S.orbit: d.orbit = { id: readId(s, c), r: s.f64(), want: s.f64(), n: s.v3() }; break;
      case S.target: d.target = readId(s, c); break;
      case S.route: {
        const auto = s.u8() === 1, index = s.uint(), n = s.list(30), stops: string[] = [];
        for (let i = 0; i < n; i++) stops.push(readId(s, c));
        d.route = { stops, index: Math.min(index, n), auto };
        break;
      }
      case S.visited: { const n = s.list(); let t = 0; for (let i = 0; i < n; i++) { const id = readId(s, c); t += s.int(); d.visited.push([id, Math.max(0, t)]); } break; }
      case S.journal: { const n = s.list(); for (let i = 0; i < n; i++) d.journal.push({ id: readId(s, c), play: s.uint(), date: s.uint() * 1000 }); break; }
      case S.links: { const n = s.list(); for (let i = 0; i < n; i++) d.links.push([readId(s, c), readId(s, c)]); break; }
      case S.events: {
        const n = s.list(5000); d.events = [];
        for (let i = 0; i < n; i++) {
          const sys = readId(s, c), kind = EVENT_KINDS[s.u8()], e: EventRec = { sys, kind, at: s.f64(), seed: s.uint(), play: s.uint(), date: s.uint() * 1000 };
          if (!kind || Math.abs(e.at) > 1e13 || e.seed > 0xffffffff || e.play > 1e10 || e.date > 8.6e15) throw new SaveError('corrupt');
          if (kind === 'impact') { e.a = s.str(); e.b = s.str(); }
          const has = s.u8(), way = () => { const v = s.v3(); if (v.some((x) => Math.abs(x) > 1e14)) throw new SaveError('corrupt'); return v; };
          if (has & 1) { e.body = s.str() || undefined; e.p = way(); } if (has & 2) e.v = way(); if (has & 4) e.w = way();
          d.events.push(e);
        }
        break;
      }
      case S.clock: d.due = s.uint(); break;
      case S.career: { const x = s.text(); let v: unknown; try { v = JSON.parse(x); } catch { v = null; } if (!v || typeof v !== 'object') throw new SaveError('corrupt'); d.career = x; break; }
    }
  }
  const { loc, q } = d;
  if (d.seed === undefined || !loc || !q) throw new SaveError('corrupt');
  if (loc.gal < -1 || loc.gal > 999 || (loc.gal < 0 && loc.sys) || (loc.body && !loc.sys)) throw new SaveError('corrupt');
  if (loc.p.some((x) => Math.abs(x) > 1e14) || Math.abs(Math.hypot(...q) - 1) > 0.05) throw new SaveError('corrupt');
  if (d.worldTime! < 0 || d.worldTime! > 1e13 || d.playTime! > 1e10 || d.date! > 8.6e15 || d.speed! < 0 || d.speed! > 1e24) throw new SaveError('corrupt');
  return d as SaveData;
}

// ---- Checksum, Base64url, compression ----
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; }
  return t;
})();
export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const A64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const R64 = (() => { const r = new Int16Array(128).fill(-1); for (let i = 0; i < 64; i++) r[A64.charCodeAt(i)] = i; return r; })();
function toB64(b: Uint8Array): string {
  const parts: string[] = [];
  let s = '';
  for (let i = 0; i < b.length; i += 3) {
    const v = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0), k = b.length - i;
    s += A64[v >> 18] + A64[(v >> 12) & 63] + (k > 1 ? A64[(v >> 6) & 63] : '') + (k > 2 ? A64[v & 63] : '');
    if (s.length > 8192) { parts.push(s); s = ''; }
  }
  return parts.join('') + s;
}
function fromB64(s: string): Uint8Array {
  const out = new Uint8Array(Math.floor((s.length * 3) / 4));
  let acc = 0, bits = 0, n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i), v = c < 128 ? R64[c] : -1;
    if (v < 0) throw new SaveError('chars');
    acc = ((acc << 6) | v) & 0xffffff; bits += 6;
    if (bits >= 8) { bits -= 8; out[n++] = (acc >> bits) & 255; }
  }
  // The last character carries a few spare bits. They are always zero, so any other value means damage.
  if (acc & ((1 << bits) - 1)) throw new SaveError('checksum');
  return out.subarray(0, n);
}
async function pipe(b: Uint8Array, s: GenericTransformStream, limit: number): Promise<Uint8Array> {
  const rd = (new Blob([b as BlobPart]).stream().pipeThrough(s as ReadableWritablePair<Uint8Array, Uint8Array>)).getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    n += value.length;
    // Stops a small code from unpacking into gigabytes.
    if (n > limit) { void rd.cancel(); throw new SaveError('tooLarge'); }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

function seal(flag: number, body: Uint8Array, prefix: string): string {
  const b = new Uint8Array(body.length + 5);
  b[0] = flag; b.set(body, 1);
  new DataView(b.buffer).setUint32(body.length + 1, crc32(b.subarray(0, body.length + 1)), true);
  return prefix + toB64(b);
}
function open(code: string): { flag: number; body: Uint8Array } {
  if (code.length > MAX_CODE_CHARS) throw new SaveError('tooLarge');
  const s = code.replace(/\s+/g, '');
  if (!s) throw new SaveError('empty');
  const m = /^DS(\d+)-/.exec(s);
  if (!m) throw new SaveError('prefix');
  if (+m[1] < 1 || +m[1] > CAREER_FORMAT) throw new SaveError('version');
  const b = fromB64(s.slice(m[0].length));
  if (b.length < 6) throw new SaveError('checksum');
  const sum = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(b.length - 4, true);
  if (crc32(b.subarray(0, b.length - 4)) !== sum) throw new SaveError('checksum');
  return { flag: b[0], body: b.subarray(1, b.length - 4) };
}
const wrap = <T>(fn: () => T): T => {
  try { return fn(); } catch (e) { throw e instanceof SaveError ? e : new SaveError('corrupt'); }
};

/** Uncompressed and synchronous: used by the autosave, which must finish while the page closes. */
const prefixOf = (d: SaveData) => (d.career ? CAREER_PREFIX : PREFIX);
export const encodeSync = (d: SaveData) => seal(0, encodeRecord(d), prefixOf(d));
export async function encodeCode(d: SaveData): Promise<string> {
  const raw = encodeRecord(d);
  try {
    const z = await pipe(raw, new CompressionStream('deflate-raw'), Infinity);
    return z.length < raw.length ? seal(1, z, prefixOf(d)) : seal(0, raw, prefixOf(d));
  } catch { return seal(0, raw, prefixOf(d)); }
}
export const decodeSync = (code: string): SaveData => wrap(() => {
  const { flag, body } = open(code);
  if (flag !== 0) throw new SaveError('corrupt');
  return decodeRecord(body);
});
export async function decodeCode(code: string): Promise<SaveData> {
  const { flag, body } = wrap(() => open(code));
  if (flag > 1) throw new SaveError('version');
  let raw = body;
  if (flag === 1) {
    try { raw = await pipe(body, new DecompressionStream('deflate-raw'), MAX_RAW_BYTES); }
    catch (e) { throw e instanceof SaveError ? e : new SaveError('corrupt'); }
  }
  return wrap(() => decodeRecord(raw));
}
