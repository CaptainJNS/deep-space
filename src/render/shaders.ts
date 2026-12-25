import * as THREE from 'three';
import type { Preset } from './presets';

/** Something drawn by programs of its own. `make` builds a sample that fills a small picture, so that its price can be measured. */
export interface Kind {
  id: string;
  /** No picture is possible without it. */
  core?: boolean;
  /** Drawn straight to the screen, not into an HDR picture. */
  screen?: boolean;
  /** Computed per pixel: its price decides into how many portions a picture is split. */
  heavy?: boolean;
  /** `keep`: the sample is in use elsewhere and is never thrown away. */
  keep?: boolean;
  make(q: Preset): THREE.Object3D;
}
export type Drawn = THREE.Object3D & { material: THREE.Material };
interface Entry { id: string; kind: Kind; obj: THREE.Object3D; keys: string[]; state: 'wait' | 'busy' | 'ready'; /** ms per million pixels. */ cost: number; /** When a picture last asked for it. */ asked: number }

const SAMPLE = 128, PATIENCE = 40000;
const drawnIn = (o: THREE.Object3D): Drawn[] => { const out: Drawn[] = []; o.traverse((x) => { if ((x as Drawn).material) out.push(x as Drawn); }); return out; };
const texts = new Map<string, number>(), keys = new WeakMap<THREE.Material, string>();
const textId = (s: string) => { let n = texts.get(s); if (n === undefined) texts.set(s, (n = texts.size)); return n; };
/** The same source with the same constants is the same program for the graphics card. */
export function programKey(o: Drawn): string {
  const m = o.material as THREE.ShaderMaterial; let k = keys.get(m);
  if (!k) keys.set(m, (k = `${textId(m.vertexShader ?? m.type)}:${textId(m.fragmentShader ?? '')}:${JSON.stringify(m.defines ?? {})}`));
  return (o as unknown as { isInstancedMesh?: boolean }).isInstancedMesh ? k + ':i' : k;
}

/**
 * Prepares shaders one by one. What the present picture needs goes first, the rest follows in the background.
 * Until a program is ready, `ready` says no and the object is shown in a simpler way: nothing ever waits for the compiler.
 */
export class Shaders {
  private entries = new Map<string, Entry>(); private list: Entry[] = [];
  private stage = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(60, 1, 0.002, 20000);
  private small = new THREE.WebGLRenderTarget(SAMPLE, SAMPLE, { type: THREE.HalfFloatType });
  private base = 0; private busy = false; private gen = 0; private rest = 0; private q!: Preset;
  private chain: Promise<unknown> = Promise.resolve();
  /** While the context is lost nothing is started. */
  paused = false; private using = 0;
  /** Set before the first use. */
  kinds: Kind[] = [];
  constructor(private gl: THREE.WebGLRenderer, private simple: () => THREE.Object3D) { this.cam.updateMatrixWorld(true); }

  // ---- Questions of the picture ----
  /** May this object be drawn now? Asking puts it at the head of the queue. */
  ready(o: Drawn | THREE.Object3D): boolean {
    let all = true;
    for (const d of (o as Drawn).material ? [o as Drawn] : drawnIn(o)) { const e = this.entry(d); e.asked = performance.now(); if (e.state !== 'ready') all = false; }
    return all;
  }
  /** Price of a pixel of this object, ms per million. Zero until it has been measured. */
  cost(o: Drawn): number { return this.entry(o).cost; }
  /** These will be needed soon. */
  want(ids: Iterable<string>) { const s = new Set(ids), now = performance.now(); for (const e of this.list) if (s.has(e.id)) e.asked = Math.max(e.asked, now - 1); }
  /** Something the picture has asked for and not received yet. */
  get missing() { const since = performance.now() - 1500; return this.list.some((e) => e.state !== 'ready' && e.asked > since); }
  get progress() { let n = 0; for (const e of this.list) if (e.state === 'ready') n++; return { done: n, total: this.list.length }; }

  private entry(o: Drawn): Entry {
    const key = programKey(o), have = this.entries.get(key); if (have) return have;
    // A variant nobody has foreseen: a copy of the material keeps the program alive after the object itself is gone.
    const m = o.material as THREE.ShaderMaterial, copy = new THREE.ShaderMaterial({ vertexShader: m.vertexShader, fragmentShader: m.fragmentShader, defines: { ...m.defines }, uniforms: m.uniforms, side: m.side, transparent: m.transparent, depthTest: m.depthTest, depthWrite: m.depthWrite, blending: m.blending, blendSrc: m.blendSrc, blendDst: m.blendDst, blendEquation: m.blendEquation, premultipliedAlpha: m.premultipliedAlpha });
    const g = (o as unknown as THREE.Mesh).geometry, inst = (o as unknown as THREE.InstancedMesh).isInstancedMesh, obj = inst ? new THREE.InstancedMesh(g, copy, 1) : new THREE.Mesh(g, copy); obj.frustumCulled = false;
    return this.add({ id: key, make: () => obj }, obj);
  }
  private add(kind: Kind, obj: THREE.Object3D, into = this.entries, list = this.list): Entry {
    const all = drawnIn(obj).map(programKey), same = all.map((k) => into.get(k)).find((x) => x);
    if (same && all.every((k) => into.has(k))) { if (!kind.keep) scrap(obj, false); if (kind.core) same.kind = { ...same.kind, core: true }; return same; }
    const e: Entry = { id: kind.id, kind, obj, keys: all, state: 'wait', cost: 0, asked: -1e9 };
    for (const k of all) if (!into.has(k)) into.set(k, e);
    list.push(e); return e;
  }

  // ---- Work ----
  /** The set for a preset. Whatever is the same as before stays ready. */
  private plan(q: Preset): { entries: Map<string, Entry>; list: Entry[] } {
    const entries = new Map<string, Entry>(), list: Entry[] = [];
    for (const k of this.kinds) {
      const obj = k.make(q); if (!drawnIn(obj).length) continue;
      const e = this.add(k, obj, entries, list), old = e.obj === obj ? this.entries.get(e.keys[0]) : undefined;
      if (old && old.state === 'ready' && e.keys.every((x) => this.entries.get(x)?.state === 'ready')) { e.state = 'ready'; e.cost = old.cost; } else if (old?.state === 'busy') e.state = 'wait';
      const before = this.list.find((x) => x.id === k.id); if (before) e.asked = Math.max(e.asked, before.asked);
    }
    return { entries, list };
  }
  /** Builds what is needed for any picture and whatever the picture has been asking for lately; the old set works until then. False when the context was lost on the way. */
  async use(q: Preset, onStep: (x: number) => void = () => {}): Promise<boolean> {
    const next = this.plan(q), now = performance.now(), lately = new Set(this.list.filter((e) => now - e.asked < 4000).map((e) => e.id)), gen = this.gen;
    const need = next.list.filter((e) => e.state !== 'ready' && (e.kind.core || lately.has(e.id)));
    let n = 0; this.using++; try { for (const e of need) { await this.build(e); if (gen !== this.gen || this.paused) return false; onStep(++n / need.length); } } finally { this.using--; }
    const old = this.list; this.entries = next.entries; this.list = next.list; this.q = q;
    for (const e of old) if (!e.kind.keep) scrap(e.obj, false);
    return true;
  }
  /** Builds everything the last picture has asked for. */
  async missingNow() { for (;;) { const e = this.next(true); if (!e || this.paused) return; await this.build(e); } }
  private next(urgent: boolean): Entry | null {
    let best: Entry | null = null; const since = performance.now() - 1500;
    for (const e of this.list) if (e.state === 'wait' && (!urgent || e.asked > since) && (!best || e.asked > best.asked)) best = e;
    return best;
  }
  /** Once per frame: starts the next program when the last one is done. The ones nobody waits for leave a pause after themselves. */
  work() {
    if (this.busy || this.paused || !this.q) return;
    const now = performance.now(), e = this.next(true) ?? (now > this.rest && !this.using ? this.next(false) : null); if (!e) return;
    this.busy = true; void this.build(e).finally(() => { this.busy = false; this.rest = performance.now() + 160; });
  }
  private build(e: Entry): Promise<void> { const run = this.chain.then(() => this.compile(e)); this.chain = run.catch(() => {}); return run; }
  private async compile(e: Entry) {
    if (e.state !== 'wait' || this.paused) return; e.state = 'busy'; const { gl } = this, gen = this.gen;
    const show = () => { if (e.kind.keep) return e.obj; this.stage.clear(); this.stage.add(e.obj); return this.stage; }, stale = () => gen !== this.gen || this.paused;
    try {
      gl.setRenderTarget(e.kind.screen ? null : this.small); let done = false; const wait = gl.compileAsync(show(), this.cam).then(() => { done = true; });
      await Promise.race([wait, new Promise((ok) => setTimeout(ok, PATIENCE))]);
      // One stubborn program must not hold up the others: its object keeps the simple look until it is done.
      if (!done) { void wait.then(() => { if (gen === this.gen) e.state = 'ready'; }); return; }
      if (stale()) { if (gen === this.gen) e.state = 'wait'; return; }
      // The first drawing makes the driver finish its part. It happens here, small, and not in the middle of a frame.
      if (!e.kind.screen) { this.draw(show()); if (e.kind.heavy) { const ms = Math.min(this.draw(show()), this.draw(show())); e.cost = (Math.max(0, ms - this.empty()) * 1e6) / (SAMPLE * SAMPLE); } this.stage.clear(); }
    } catch (x) { console.warn('shader', e.id, x); }
    e.state = 'ready';
  }
  private pixel = new Uint16Array(4);
  /** Time of a small picture including the graphics card, ms. */
  private draw(what: THREE.Object3D): number {
    const { gl, small } = this; gl.readRenderTargetPixels(small, 0, 0, 1, 1, this.pixel); const t0 = performance.now();
    gl.setRenderTarget(small); gl.clear(); gl.render(what, this.cam); gl.readRenderTargetPixels(small, 0, 0, 1, 1, this.pixel); return performance.now() - t0;
  }
  /** The same for a picture with hardly anything in it. */
  private empty() { if (!this.base) { const s = this.stage; s.clear(); s.add(this.simple()); this.draw(s); this.base = Math.min(this.draw(s), this.draw(s), this.draw(s)); s.clear(); } return this.base; }
  /** The graphics card has forgotten everything. */
  reset() { this.gen++; this.paused = false; this.base = 0; for (const e of this.list) { e.state = 'wait'; } this.chain = Promise.resolve(); this.busy = false; }
  /** Every number the measurements have given, for the tests in a browser. */
  prices() { return Object.fromEntries(this.list.map((e) => [e.id, `${e.state} ${e.cost.toFixed(1)}`])); }
}
/** Lets go of a sample. Shapes shared by all bodies stay. */
function scrap(o: THREE.Object3D, shapes: boolean) {
  o.traverse((x) => { const m = (x as Drawn).material, g = (x as THREE.Mesh).geometry; m?.dispose(); if (g && (shapes || !g.userData.shared)) g.dispose(); });
}
