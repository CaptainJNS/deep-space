import { add, clamp, dot, len, mul, norm, qAxis, qFwd, qMul, qNorm, qRot, smooth, sub, type Quat, type V3 } from './core/math';
import { Autopilot } from './autopilot/autopilot';
import { Course } from './navigation/course';
import { GameAudio } from './audio/audio';
import { CALM_SPACE, type Situation } from './audio/situation';
import { hashStr } from './core/rng';
import { NO_INPUT, Sim, type FlightInput } from './flight/sim';
import { DebugMode } from './debug/mode';
import { placeAtStart } from './flight/start';
import { OrbitState, TunnelState, WarpState } from './flight/states';
import { objName, setLang, t, typeLabel } from './i18n/i18n';
import { Input, type Action } from './input/input';
import { MapView } from './navigation/map';
import { Route } from './navigation/route';
import { installPortals } from './portals/portals';
import { CameraRig, HullMotion, SEAT } from './render/camera';
import { SHIP_KM } from './render/ship';
import type { ShipLook } from './ships/look';
import { ColonyMode } from './colony';
import { openDurable } from './save/durable';
import { lifeNear } from './universe/mega';
import { boundaryDistance, diskAt, flashOf } from './universe/shapes';
import { systemKm } from './space/frames';
import { Album, shrink } from './save/album';
import { codeIn, linkOf, placeIn } from './save/link';
import { Beacon } from './events/signal';
import { LaunchGuard, type Quality } from './launch';
import { Pace } from './render/pace';
import { bestPreset, foretell, guessPreset, median, PRESET_NAMES, ROOM, TOO_LONG, type PresetName } from './render/presets';
import { SpaceRenderer } from './render/renderer';
import { SaveManager, type SaveMode, type Store } from './save/autosave';
import { encodeCode, type SaveData } from './save/codec';
import { capture, reset, type Game as Progress } from './save/progress';
import { loadSettings, saveSettings, type Settings } from './settings';
import { galaxyLy } from './space/frames';
import type { CameraPose } from './render/renderer';
import { KM_PER_LY } from './space/units';
import { Catalog, isSuperHole, secretsFound } from './universe/catalog';
import { getGalaxy } from './universe/galaxies';
import { dsosNear, findStar } from './universe/stars';
import type { Body, MegaType, Obj, StarRec } from './universe/types';
import { Ui } from './ui/ui';
import { Pool } from './worker/pool';

/** A frozen moment with a free camera. */
export interface Photo { q: Quat; dist: number; ship: boolean; line: boolean; busy: boolean }
export type Overlay = null | 'menu' | 'map' | 'routes' | 'journal' | 'debug' | 'station' | 'jump' | 'rescue';

function storage(): Store | null {
  try { localStorage.setItem('ds.test', '1'); localStorage.removeItem('ds.test'); return localStorage; } catch { return null; }
}

/** Ties the simulation, picture, sound, saves and interface together. */
export class Game implements Progress {
  readonly settings: Settings = loadSettings();
  readonly sim = new Sim(new Catalog());
  readonly route = new Route();
  readonly autopilot = new Autopilot(this.sim, this.route);
  /** Target and route together. Everything that changes either of them goes through it. */
  readonly course = new Course(this.sim, this.route);
  journal: Progress['journal'] = [];
  readonly saves: SaveManager;
  readonly audio = new GameAudio();
  readonly rig = new CameraRig();
  readonly input: Input;
  readonly renderer: SpaceRenderer;
  readonly map: MapView;
  readonly ui: Ui;
  readonly pool = new Pool();
  /** The second mode. While it is off nothing of it touches the game. */
  readonly colony = new ColonyMode(this);
  get career() { return this.colony.on ? this.colony.career : null; }
  mode: 'boot' | 'start' | 'play' = 'boot';
  overlay: Overlay = null;
  /** The cursor is free and the "click to continue" prompt is shown. */
  waiting = false;
  /** Clean screen: nothing but the world. */
  hudHidden = false;
  photo: Photo | null = null;
  /** Exists only in local builds, see src/debug. */
  readonly debug = __DEBUG__ ? new DebugMode(this) : null;
  readonly hull = new HullMotion();
  readonly album = new Album(); private beacon: Beacon;
  /** Position in an accretion disk, for shaking, sound and light. */
  disk = { gas: 0, deep: 0 };
  hover: Obj | null = null;
  /** Object that leads the music. */
  private leader = '';
  boosting = false; /** The engines push. */ pushing = false;
  /** Seconds since the mouse has moved, and since the same thing is under the reticle. */
  still = 9; dwell = 0;
  /** Shaking of the hull after a distant blow, 0..1. */
  private rumble = 0;
  private time = 0; private last = 0; private slow = 0; private startYaw = 0;
  private releasing = false;
  private lastWarp = false;
  fps = 60; private pacer = new Pace();
  private guard: LaunchGuard; /** Frames until the present preset has proved itself. */ private armed = 0;
  /** Quality that was given up after a broken launch: the start screen offers it. */
  offer: Quality | null = null;
  private power = 0;

  constructor(canvas: HTMLCanvasElement, root: HTMLElement) {
    setLang(this.settings.lang);
    placeAtStart(this.sim); installPortals(this.sim); this.beacon = new Beacon(this.sim);
    const store = storage(); this.saves = new SaveManager(this, store, undefined, openDurable()); this.guard = new LaunchGuard(store, PRESET_NAMES);
    this.renderer = new SpaceRenderer(canvas, this.pool, this.settings.preset, this.look());
    this.input = new Input(canvas);
    this.map = new MapView(this.renderer.gl, this.pool, this.sim, this.route); this.renderer.extra = this.map.kinds; this.colony.chart();
    this.ui = new Ui(root, this);
    this.applySettings();
    this.renderer.bg.sky = (gal) => ({ t: this.sim.t, now: this.sim.cat.novae(gal) });
    this.sim.exitReady = (x) => this.renderer.exitReady(x);
    this.wire();
  }

  async boot() {
    const s = this.settings, r = this.renderer, { broken } = this.guard;
    if (broken) {
      // The last launch never got to its end. This one is as light as possible, and what broke it is not tried again by itself.
      this.offer = broken.preset === 'minimum' ? null : { preset: broken.preset, auto: broken.auto };
      this.ceiling = Math.max(0, PRESET_NAMES.indexOf(broken.tried) - 1); s.preset = 'minimum'; s.tuned = true; saveSettings(s);
    } else if (s.autoPreset && !s.tuned) s.preset = guessPreset(r.gl.getContext() as WebGL2RenderingContext);
    this.guard.begin(broken ? { preset: broken.preset, auto: broken.auto } : this.quality(), s.preset);
    if (s.preset !== r.presetName) r.preparePreset(s.preset);
    this.resize();
    await r.init((x) => this.ui.progress(x * 0.5));
    await this.saves.prepare(); this.colony.set(s.mode === 'colony'); this.saves.use(s.mode);
    const best = this.restore();
    this.rig.snap(this.sim, best?.data.view);
    // The first frames are small. They fetch everything this place needs and tell whether a full one may be drawn.
    r.probe = 0.25; this.resize(); await this.settle(20000, (x) => this.ui.progress(0.5 + 0.35 * x));
    // Once chosen, the preset is only checked at the start; `rise` tries a better one in flight.
    if (s.autoPreset && !broken) await this.calibrate(!s.tuned); else this.brace();
    r.probe = 1; this.resize(); if (r.lost) return;
    this.ui.progress(1);
    this.mode = 'start';
    this.ui.showStart(); this.overture();
    this.last = performance.now(); this.armed = 40;
    requestAnimationFrame(this.frame);
    void this.visitLink(); window.addEventListener('hashchange', () => void this.visitLink());
  }
  /** A browser allows sound only after a click or a key: the first one opens the theme of the start screen. */
  private overture() {
    this.audio.setMode(false, true);
    const go = () => { for (const e of ['pointerdown', 'keydown'] as const) window.removeEventListener(e, go, true); this.audio.start(); };
    for (const e of ['pointerdown', 'keydown'] as const) window.addEventListener(e, go, true);
  }
  private quality(): Quality { return { preset: this.settings.preset, auto: this.settings.autoPreset }; }
  /** Draws until everything in view has arrived: shaders, textures, the kept sky. `limit` in ms. */
  private async settle(limit: number, onStep: (x: number) => void = () => {}) {
    const r = this.renderer, t0 = performance.now(); r.bg.hurry = true;
    try {
      for (let n = 1; !r.lost; n++) {
        this.draw(1 / 60); await breath(); if (r.shaders.missing) await r.shaders.missingNow();
        const gone = performance.now() - t0; onStep(1 - 1 / (1 + n * 0.12)); if (gone > limit || (n > 2 && r.bg.settled && r.here.complete && !r.shaders.missing)) return;
      }
    } finally { r.bg.hurry = false; }
  }
  /** Time of a full frame, foretold from two small ones, ms: one that would stop the browser is never drawn. */
  private foresee(): number {
    const r = this.renderer, was = r.probe, at = (k: number): [number, number] => { r.probe = k; this.resize(); this.cost(); return [r.size.w * r.size.h, this.typical()]; };
    try { const a = at(0.25), b = at(0.5); r.probe = 1; this.resize(); return foretell(a, b, r.size.w * r.size.h); } finally { r.probe = was; this.resize(); }
  }
  /** A preset that nobody has measured here begins at a resolution it can manage. */
  private brace() {
    const r = this.renderer, ms = this.settings.dynamic ? this.foresee() : 0; if (ms > 30) r.scale = clamp(Math.sqrt(28 / ms), r.preset.minScale, 1);
  }

  /** Somebody has sent a place in the address of the page. */
  private async visitLink() {
    const hash = location.hash; if (!codeIn(hash)) return;
    history.replaceState(null, '', location.pathname + location.search);
    try { const d = await placeIn(hash); if (d && this.colony.on && this.mode === 'play') this.ui.toast(t('msg.linkExplore'), { ms: 9000, important: true }); else if (d) this.ui.invite(d); else throw new Error('not a place'); } catch { this.ui.toast(t('msg.badLink'), { ms: 9000, important: true }); }
  }
  async copyLink(): Promise<string> {
    const url = linkOf(await this.code('short'));
    try { await navigator.clipboard.writeText(url); this.ui.toast(t('msg.linkCopied')); } catch { this.ui.toast(t('msg.copyFail')); }
    return url;
  }

  // ---- Settings ----
  applySettings() {
    const s = this.settings;
    this.input.sensitivity = s.sensitivity; this.input.invertY = s.invertY;
    this.audio.volumes(s.music, s.effects);
    this.renderer.post.final.uniforms.uGrain.value = s.grain ? 0.02 : 0; this.renderer.post.bloom = s.bloom;
    this.renderer.dynamic = s.dynamic;
    if (!s.dynamic && this.renderer.scale !== 1) { this.renderer.scale = 1; this.renderer.applyScale(); }
    this.sim.director.disasters = s.disasters;
    this.ui?.setFps(s.fps);
    saveSettings(s);
  }
  async setPreset(p: PresetName, auto: boolean) {
    const s = this.settings, was = this.quality(), r = this.renderer;
    s.preset = p; s.autoPreset = auto; saveSettings(s); if (!auto) this.offer = null;
    if (p === r.presetName) return;
    this.guard.begin(was, p); await r.setPreset(p); this.pacer.half = false; this.pacer.reset(); this.armed = 60;
  }
  /** The player wants the quality back that was given up after a failure. */
  async retry(q: Quality) { this.offer = null; this.ceiling = PRESET_NAMES.length - 1; await this.setPreset(q.preset, q.auto); }
  /** Time of one frame including the graphics card, ms. */
  private cost(): number {
    const gl = this.renderer.gl.getContext(), t0 = performance.now();
    this.draw(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    return performance.now() - t0;
  }
  /** The same without chance outliers. A long one is measured once: three would be felt. */
  private typical(): number { const ms = this.cost(); return ms > 50 ? ms : median([ms, this.cost(), this.cost()]); }
  /** Measures real frame cost and picks the best preset that leaves room for heavier scenes. */
  async calibrate(up = true) {
    const r = this.renderer, boot = this.mode === 'boot', was = this.quality();
    // Changed twice in a row, the settings wait for the first measurement.
    if (this.measuring) return; this.measuring = true; let step = 0;
    try {
      const best = await bestPreset(r.presetName, async (p) => {
        if (r.lost) return TOO_LONG;
        if (boot) this.ui.progress(Math.min(0.99, 0.86 + 0.03 * step++)); this.guard.begin(was, p);
        if (p !== r.presetName) { await r.setPreset(p); if (boot) { r.probe = 0.25; this.resize(); } await this.settle(boot ? 9000 : 3000); }
        const far = this.foresee(); if (far > TOO_LONG) return far;
        r.probe = 1; this.resize();
        // The first frames build textures, and a graphics card needs a moment to wake up: they say nothing about the game.
        for (let t0 = performance.now(), t1 = t0, n = 0; n < 4 || (n < 60 && performance.now() - t0 < 450); n++) { if (this.cost() > TOO_LONG && n > 2) return TOO_LONG; if (performance.now() - t1 > 80) { await breath(); t1 = performance.now(); } }
        const all: number[] = []; for (let t1 = performance.now(); all.length < 9; ) { all.push(this.cost()); if (performance.now() - t1 > 80) { await breath(); t1 = performance.now(); } }
        return median(all);
      }, ROOM, up);
      if (r.lost) return;
      if (best !== r.presetName) await r.setPreset(best);
      r.probe = 1; this.resize(); this.settings.preset = best; this.settings.tuned = true; if (!this.guard.broken) this.ceiling = PRESET_NAMES.length - 1; saveSettings(this.settings); if (best === 'minimum') this.brace(); this.armed = 60;
    } finally { r.probe = 1; this.measuring = false; }
  }

  // ---- When the graphics card gives up ----
  private turn = 0; private reviving = false; private rescue: ReturnType<typeof setTimeout> | undefined; private before: Quality | null = null;
  /** Lets a program that has taken the context away ask for it back. */
  private asker: WEBGL_lose_context | null = null;
  private contextLost() {
    const r = this.renderer; if (r.lost) return;
    this.turn++; this.before ??= this.quality(); this.guard.begin(this.before, r.presetName); r.drop(); this.saves.save(); this.audio.setMode(false); this.ui.trouble(t('lost.title'), t('lost.about'));
    // The browser returns the context by itself. If it does not, the page starts over: everything is saved.
    clearTimeout(this.rescue); this.rescue = setTimeout(() => { this.asker?.restoreContext(); this.rescue = setTimeout(() => this.startOver(), 5000); }, 1200);
  }
  private startOver() {
    let again = true; try { again = Date.now() - Number(sessionStorage.getItem('ds.again') ?? 0) < 120000; sessionStorage.setItem('ds.again', String(Date.now())); } catch { /* without a storage nothing can be started over */ }
    if (again) this.ui.trouble(t('lost.title'), t('lost.stuck'), [t('lost.reload'), () => location.reload()]); else location.reload();
  }
  private async contextBack() {
    const r = this.renderer; if (!r.lost) return;
    clearTimeout(this.rescue); if (this.mode === 'boot') { this.startOver(); return; }
    const turn = this.turn, s = this.settings, was = this.before!, i = Math.max(0, PRESET_NAMES.indexOf(r.presetName) - 1), p = PRESET_NAMES[i]; this.reviving = true; this.ceiling = i;
    await r.restore(p, (x) => this.ui.troubleAt(x * 0.8)); if (turn !== this.turn) return;
    r.probe = 0.25; this.resize(); await this.settle(3500, (x) => this.ui.troubleAt(0.8 + 0.2 * x)); r.probe = 1; if (turn !== this.turn) return;
    this.resize(); this.brace(); this.resize(); s.preset = p; saveSettings(s); this.before = null; this.reviving = false; this.pacer.half = false; this.pacer.reset(); this.last = performance.now(); this.armed = 60;
    this.ui.trouble(null); if (this.mode === 'play') this.setWaiting(this.waiting); this.ui.refreshPanels();
    const q = t(('gfx.' + p) as never); this.ui.toast(was.preset === p ? t('msg.back') : t('msg.revived', { name: q }), { ms: 15000, important: true, action: was.preset === p ? undefined : [t('gfx.restore', { name: t(('gfx.' + was.preset) as never) }), () => void this.retry(was)] });
  }
  /** The ship as it is drawn. */
  look(): ShipLook { return this.career ? this.career.look : { type: this.settings.ship, model: this.settings.model }; }
  setShip(look: ShipLook) { this.settings.ship = look.type; this.settings.model = look.model; saveSettings(this.settings); this.renderer.setShip(this.look()); }
  setLanguage(code: string) { this.settings.lang = code; saveSettings(this.settings); setLang(code); }

  // ---- Two modes ----
  /** Opens the last progress of the present mode, or a new one. */
  private restore() { const best = this.saves.newest(); try { if (best) this.saves.load(best.data); else reset(this); } catch { reset(this); } this.colony.again(); return best; }
  /** Each mode has saves, a journal and a route of its own. */
  setMode(mode: SaveMode) {
    if (mode === this.settings.mode) return; this.debug?.end(true); this.settings.mode = mode; saveSettings(this.settings);
    this.colony.set(mode === 'colony'); this.saves.use(mode); const best = this.restore(); this.map.selected = null; this.renderer.setShip(this.look()); this.renderer.bg.renew(); this.rig.snap(this.sim, best?.data.view);
  }
  enter(mode: SaveMode, fresh: boolean) { this.setMode(mode); this.play(fresh); }

  // ---- Starting and stopping ----
  resize() { this.renderer.resize(window.innerWidth, window.innerHeight); }
  play(fresh: boolean) {
    this.audio.start();
    if (fresh) { this.debug?.forget(); reset(this); this.colony.again(); this.saves.stable.reset(); this.rig.snap(this.sim); } else this.colony.wake();
    this.mode = 'play'; this.setClean(false); this.photo = null; this.hull.reset();
    this.saves.start(); this.saves.save();
    this.ui.hideStart();
    this.overlay = null; this.resume();
    this.ui.hint();
  }
  resume() {
    this.audio.start();
    void this.input.capture().then((ok) => { this.setWaiting(!ok); });
  }
  private setWaiting(w: boolean) {
    this.waiting = w && this.mode === 'play' && !this.overlay;
    this.sim.halt = this.mode === 'play' && (this.waiting || (!!this.overlay && this.overlay !== 'menu')) && !this.photo;
    this.ui.setWaiting(this.waiting);
    this.audio.setMode(this.mode === 'play' && this.overlay !== 'menu' && !this.photo);
  }
  toStart() { this.saves.save(); this.closeOverlay(false); this.mode = 'start'; this.input.release(); this.setWaiting(false); this.audio.setMode(false, true); this.ui.showStart(); }
  open(o: Exclude<Overlay, null>) {
    if (this.mode !== 'play') return;
    if (this.photo) this.leavePhoto();
    if (this.overlay === o) { this.closeOverlay(); return; }
    this.overlay = o; this.releasing = true; this.input.release(); this.releasing = false;
    if (o === 'map') { this.map.open(); if (!this.map.selected) this.map.selected = this.sim.target; }
    this.input.onSteps = o === 'map' ? (n) => { this.map.zoom(n); return true; } : () => true;
    this.setWaiting(false); this.ui.showOverlay(o);
    if (o === 'menu') this.saves.save();
  }
  closeOverlay(capture = true) {
    if (!this.overlay) return;
    // Whatever is opened at a station leads back to its window.
    if (capture && this.overlay !== 'station' && this.colony.x.docked) { this.overlay = null; this.open('station'); return; }
    this.overlay = null; this.input.onSteps = null; this.ui.showOverlay(null);
    if (capture) this.resume(); else this.setWaiting(false);
  }
  /** Hides or shows the whole interface. Messages that matter wait until it is back. */
  setClean(on: boolean) { this.hudHidden = on; this.ui.setClean(on); }

  // ---- Photo mode ----
  private enterPhoto() {
    const { sim } = this;
    if (sim.state instanceof TunnelState) { this.ui.toast(t('msg.photoTunnel')); this.audio.cue('error'); return; }
    this.photo = { q: [...this.rig.q], dist: len(SEAT), ship: true, line: !this.hudHidden, busy: false };
    this.setWaiting(false); this.ui.setPhoto(this.photo); this.lastWarp = true;
  }
  private leavePhoto() { this.photo = null; this.lastWarp = true; this.ui.setPhoto(null); this.setWaiting(this.waiting); }
  private photoOffset(): V3 {
    const p = this.photo!, { sim } = this, dir = qRot(p.q, norm(SEAT)), me = systemPos(sim);
    // Pull the camera in when a planet, a star or an asteroid is in the way.
    const free = (d: number) => {
      const o = mul(dir, d * SHIP_KM);
      return sim.contacts.every((c) => boundaryDistance(c.body, add(c.rel, o), sim.t) > -1e-3 * c.scale) && sim.rocks.every((r) => len(sub(add(me, o), r.p)) > r.r * 1.12 + 0.02);
    };
    let d = 0.9;
    for (let i = 1; i <= 40; i++) { const x = 0.9 + ((p.dist - 0.9) * i) / 40; if (!free(x)) break; d = x; }
    return mul(dir, d);
  }
  private photoInput(input: FlightInput, dt: number) {
    const p = this.photo!;
    p.q = qNorm(qMul(p.q, qMul(qMul(qAxis([0, 1, 0], input.yaw), qAxis([1, 0, 0], input.pitch)), qAxis([0, 0, 1], input.roll * 0.9 * dt))));
    if (input.steps) p.dist = clamp(p.dist * Math.pow(0.9, input.steps), 0.9, 60);
    if (input.warp && !this.lastWarp) void this.shoot();
    this.lastWarp = input.warp;
  }
  private drawPhoto() { this.renderer.render(this.sim, { q: this.photo!.q, off: this.photoOffset(), shipQ: this.sim.q, fov: 60, hull: this.hull }, 0, this.time, { ship: this.photo!.ship }); }
  /** Saves the frame as a PNG at the full resolution of the screen. */
  async shoot(): Promise<Blob | null> {
    const p = this.photo;
    if (!p || p.busy) return null;
    p.busy = true;
    try {
      const blob = await this.renderer.capture(() => this.drawPhoto());
      const d = new Date(), z = (n: number) => String(n).padStart(2, '0');
      const name = `deep-space_${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}.png`;
      this.ui.saveFile(blob, name); this.ui.flash(); this.audio.cue('shutter');
      // The atlas keeps a small copy; without it the picture is saved all the same.
      const id = this.subject(), at = this.placeName(), date = Date.now(), play = Math.round(this.sim.playTime), { sys, body } = this.sim.loc, near = sys && body ? `${sys}#${body}` : undefined;
      void shrink(blob).then((jpeg) => jpeg && this.album.add({ date, play, id, near, place: [at.main, at.sub].filter(Boolean).join(' · '), jpeg })).catch(() => {});
      if (!this.settings.photoTip) { this.settings.photoTip = true; saveSettings(this.settings); this.ui.toast(t('photo.tip'), { ms: 12000, important: true }); }
      return blob;
    } catch { this.ui.toast(t('msg.photoFailed'), { important: true }); this.audio.cue('error'); return null; } finally { p.busy = false; }
  }

  /** What the photo camera looks at: the largest thing near the middle of the picture. Nothing undiscovered. */
  private subject(): string | null {
    const { sim } = this, f = qFwd(this.photo?.q ?? this.rig.q); let best = 0.004, id: string | null = null;
    const see = (o: Obj) => {
      const rel = sim.relTo(o), d = Math.max(len(rel), 1e-6), size = Math.atan2(o.radius, d), off = Math.acos(clamp(dot(f, rel) / d, -1, 1));
      const s = size * smooth(0.55 + size, 0.15 + size * 0.6, off); if (s > best) { best = s; id = o.id; }
    };
    const sys = sim.system, g = sim.loc.gal >= 0 ? getGalaxy(sim.loc.gal) : null;
    if (sys) for (const b of sys.bodies) { if (sim.cat.isVisible(b) && !b.nova && !b.belt) see(sim.cat.bodyObj(sys, b)); }
    else if (g) { for (const d of dsosNear(g, sim.loc.p, 400)) see(sim.cat.dsoObj(d)); if (len(sim.loc.p) > g.radius * 0.9) see(sim.cat.galaxyObj(g)); }
    return id;
  }

  async fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch { this.ui.toast(t('msg.noFullscreen')); }
  }

  // ---- Events ----
  private wire() {
    const { sim, ui, audio } = this, e = sim.events;
    window.addEventListener('resize', () => this.resize());
    const view = this.renderer.canvas; this.asker = this.renderer.gl.getContext().getExtension('WEBGL_lose_context');
    view.addEventListener('webglcontextlost', (x) => { x.preventDefault(); this.contextLost(); }); view.addEventListener('webglcontextrestored', () => void this.contextBack());
    this.input.onAction = (a) => this.action(a);
    this.input.onCapture = (on) => {
      if (on) { this.setWaiting(false); return; }
      if (this.releasing || this.overlay || this.mode !== 'play') return;
      // Esc: the browser has taken the cursor back. Leave full screen at the same time.
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      this.setWaiting(true);
    };
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.saves.save(); });
    window.addEventListener('pagehide', () => { this.saves.save(); this.saves.release(); });

    e.on('arrived', ({ id }) => { const o = sim.cat.lookup(id); if (o && !this.autopilot.active) ui.toast(t('msg.arrived', { name: objName(o.name) })); audio.cue('arrive'); this.saves.save(); });
    e.on('discovered', ({ id }) => {
      if (this.journal.some((j) => j.id === id)) return;
      const o = sim.cat.lookup(id); if (!o) return;
      const known = secretsFound(sim.cat).filter((x) => sim.cat.resolve(id)?.type === x && !this.journal.some((j) => sim.cat.resolve(j.id)?.type === x));
      this.journal.push({ id, play: Math.round(sim.playTime), date: Date.now() });
      ui.toast(t('msg.discovered', { name: objName(o.name) }), { cls: 'find', small: t('msg.discoveredHint'), ms: 7000 }); audio.cue('discover'); this.saves.save();
      for (const k of known) ui.toast(t('msg.category', { name: t(('type.' + k) as never) }), { ms: 7000 });
      ui.refreshPanels();
    });
    e.on('danger', ({ phase }) => { if (phase !== 'none') audio.cue(phase); });
    e.on('enteredGalaxy', ({ gal }) => { const g = getGalaxy(gal); if (g) ui.toast(t('msg.newGalaxy', { name: objName(g.name) })); });
    e.on('tunnel', ({ turn }) => { this.rig.turn(turn); audio.cue('wormhole'); ui.toast(t('msg.wormhole')); });
    e.on('tunnelEnd', () => { audio.cue('warpOut'); this.saves.save(); });
    e.on('bump', ({ strength }) => audio.cue('bump', strength));
    e.on('autopilotOff', () => { ui.toast(t(this.route.done ? 'msg.routeDone' : 'msg.autoOff')); audio.cue(this.route.done ? 'arrive' : 'off'); ui.refreshPanels(); });
    e.on('visited', () => ui.refreshPanels());
    e.on('omen', ({ rec }) => { ui.toast(t(`omen.${rec.kind}`), { ms: 9000 }); audio.cue('notice'); });
    e.on('event', ({ rec }) => {
      this.saves.save(); ui.refreshPanels();
      const b = rec.b ? sim.system?.byKey.get(rec.b) : null; if (b && len(sim.relToFrame(b.key)) < b.radius * 9) ui.toast(t('msg.moveAway'), { ms: 6000 });
    });
    e.on('shields', ({ on }) => { ui.toast(t(on ? 'msg.shields' : 'msg.shieldsOff'), { ms: on ? 6000 : 3600 }); audio.cue(on ? 'shieldsUp' : 'shieldsDown'); });
    e.on('pull', () => { ui.toast(t('msg.pull'), { ms: 8000 }); audio.cue('notice'); });
    e.on('changed', () => { this.renderer.bg.renew(); this.route.mend(sim.cat); this.map.mend(); ui.refreshPanels(); });
    this.saves.events.on('saved', () => ui.saved());
    this.saves.events.on('failed', () => ui.toast(t('msg.saveFailed'), { ms: 20000, important: true, action: [t('msg.copyCode'), () => void this.copyCode('full')] }));
    this.saves.events.on('otherTab', ({ active }) => { if (active) ui.toast(t('msg.otherTab'), { ms: 9000, important: true }); });
  }
  /** A blow shakes the view. */
  shake(k: number) { this.rumble = Math.max(this.rumble, k); }
  private action(a: Action) {
    const { sim, ui, audio } = this;
    if (a === 'fullscreen') { if (this.mode !== 'boot') void this.fullscreen(); return; }
    if (this.mode !== 'play') { if (a === 'escape') ui.dismiss(); return; }
    if (a === 'escape') {
      if (ui.dismiss()) return;
      if (this.overlay === 'station' && !document.fullscreenElement) this.colony.leave(); else if (this.overlay && !document.fullscreenElement) this.closeOverlay();
      return;
    }
    if (this.photo) {
      if (a === 'photo') this.leavePhoto();
      else if (a === 'ship') this.photo.ship = !this.photo.ship;
      else if (a === 'hide') { this.photo.line = !this.photo.line; ui.setPhoto(this.photo); }
      else if (a === 'menu') this.open('menu');
      return;
    }
    if (this.colony.on && a === 'dock' && this.overlay === 'station') { this.colony.leave(); return; }
    if (a === 'menu' || a === 'map' || a === 'routes' || a === 'journal') { this.open(a); return; }
    if (a === 'debug') { if (this.debug) this.open(a); return; }
    if (this.overlay && a !== 'autopilot') return;
    if (this.colony.on && !this.waiting) {
      const { colony: c } = this, { fight } = c.x;
      if (a === 'dock') { c.dock(); return; } if (a === 'perk') { c.press(); return; } if (a === 'next') { c.aim(true); return; } if (a.startsWith('slot')) { c.digit(+a[4] - 1); return; }
      // The left button fires as soon as an enemy is locked; until then it locks.
      if (a === 'pick' && fight.on && fight.target) return; if ((a === 'lock' || a === 'pick') && c.aim()) return; if (a === 'unlock' && fight.lock !== null) { fight.lock = null; return; }
      if (sim.state.id === 'dock') return;
    }
    switch (a) {
      case 'lock': this.lock(); break;
      case 'pick': this.lock(false); break;
      case 'stop': { const o = this.aim(0.05); if (o) this.addStop(o.id); else { ui.toast(t('msg.noTarget')); audio.cue('error'); } break; }
      case 'unlock': if (sim.target) this.unlock(); break;
      case 'orbit': {
        if (sim.state instanceof TunnelState) break;
        if (sim.state instanceof OrbitState) { this.autopilot.stop(); sim.state.leave(sim); audio.cue('off'); break; }
        const id = this.orbitCandidate();
        if (!id) { ui.toast(t('msg.noOrbit')); audio.cue('error'); break; }
        this.autopilot.stop(); sim.setState(new OrbitState(id)); audio.cue('orbit'); ui.hint();
        break;
      }
      case 'autopilot': this.toggleAutopilot(); break;
      case 'photo': if (!this.waiting) this.enterPhoto(); break;
      case 'hide': this.setClean(!this.hudHidden); if (this.hudHidden) ui.farewell(t('msg.uiHidden')); break;
    }
  }
  toggleAutopilot() {
    if (this.sim.state instanceof TunnelState || this.sim.state.id === 'dock') return;
    if (this.autopilot.active) this.autopilot.stop();
    else if (this.autopilot.toggle()) { this.audio.cue('auto'); this.ui.hint(); }
    else { this.ui.toast(t('msg.noRoute')); this.audio.cue('error'); }
    this.ui.refreshPanels();
  }
  setTarget(id: string | null, sound = true) {
    if (id) this.course.aim(id); else this.course.release();
    const o = this.sim.targetObj();
    this.renderer.preload(o ? this.sim.cat.resolve(o.id) : null);
    if (o && sound) this.audio.cue('target');
    this.ui.hint();
  }
  /** Adds a stop to the end of the route. */
  addStop(id: string) {
    const o = this.sim.cat.lookup(id); if (!o) return;
    const known = this.route.has(id);
    if (!this.course.add(id)) { this.ui.toast(t('route.full')); this.audio.cue('error'); return; }
    this.ui.toast(t(known ? 'msg.stopKnown' : 'msg.stopAdded', { name: objName(o.name), n: this.route.stops.indexOf(id) - this.route.index + 1 }));
    this.audio.cue('click'); this.ui.hint();
  }
  /** F also drops the lock when used again; the mouse has a separate button for that. */
  private lock(toggle = true) {
    const o = this.aim(0.05);
    if (o && o.id !== this.sim.target) this.setTarget(o.id);
    else if (toggle && this.sim.target) this.unlock();
    else if (!o) { this.ui.toast(t('msg.noTarget')); this.audio.cue('error'); }
  }
  private unlock() { this.course.release(); this.ui.toast(t('msg.targetOff')); }
  /** What O should circle: the target, or the nearest object. */
  private orbitCandidate(): string | null {
    const { sim } = this;
    if (sim.target) return sim.target;
    const sys = sim.system;
    if (sys) {
      if (sim.loc.body && sim.cat.lookup(`${sys.id}#${sim.loc.body}`)) return `${sys.id}#${sim.loc.body}`;
      return sim.cat.isVisible(sys.bodies[0]) ? sys.bodies[0].id : null;
    }
    if (sim.loc.gal >= 0) {
      const d = dsosNear(getGalaxy(sim.loc.gal)!, sim.loc.p, 100).sort((a, b) => dist3(a.pos, sim.loc.p) / a.radius - dist3(b.pos, sim.loc.p) / b.radius)[0];
      if (d && dist3(d.pos, sim.loc.p) < d.radius * 4) return d.id;
      if (len(sim.loc.p) > getGalaxy(sim.loc.gal)!.radius) return `G${sim.loc.gal}`;
    }
    return null;
  }
  /** Direction the player is pointing at: the centre of the screen. */
  aimDir(): V3 { return qFwd(this.rig.q); }
  private aim(angle: number): Obj | null {
    const { sim } = this, dir = this.aimDir(), list: StarRec[] = [], f = this.renderer.bg.stars.field;
    if (f && f.gal === sim.loc.gal && sim.loc.gal >= 0) {
      const p = galaxyLy(sim.cat, sim.loc, sim.t), o: V3 = [p[0] - f.anchor[0], p[1] - f.anchor[1], p[2] - f.anchor[2]], cand: [number, number][] = [], lim = Math.cos(angle);
      for (let i = 0; i < f.count; i++) {
        const x = f.pos[i * 4] - o[0], y = f.pos[i * 4 + 1] - o[1], z = f.pos[i * 4 + 2] - o[2], d2 = x * x + y * y + z * z, c = (x * dir[0] + y * dir[1] + z * dir[2]);
        if (c > 0 && c * c > lim * lim * d2) { const flux = f.pos[i * 4 + 3] / d2; if (flux > 1.5e-4) cand.push([i, Math.acos(Math.min(1, c / Math.sqrt(d2))) - angle * 0.1 * Math.log10(flux)]); }
      }
      cand.sort((a, b) => a[1] - b[1]);
      for (const [i] of cand.slice(0, 5)) { const s = findStar(f.gal, f.ids[i]); if (s) list.push(s); }
    }
    return sim.cat.pick(sim.loc, dir, sim.t, angle, { gal: sim.loc.gal, list });
  }
  /** Name of the present place, for the display and saves. */
  placeName(loc = this.sim.loc): { main: string; sub: string } {
    const { cat } = this.sim, g = loc.gal >= 0 ? getGalaxy(loc.gal) : null, gal = g ? objName(g.name) : '';
    if (!g) return { main: t('hud.intergalactic'), sub: '' };
    const unseen = loc.sys ? cat.system(loc.sys) : null;
    if (loc.sys && !(unseen && !cat.isVisible(unseen.bodies[0]))) {
      const sys = cat.system(loc.sys), star = sys?.bodies[0], b = loc.body ? cat.lookup(`${loc.sys}#${loc.body}`) : null;
      const sn = star ? objName(star.name) : '';
      if (b && b.key !== '0') return { main: objName(b.name), sub: `${typeLabel(b)} · ${sn} · ${gal}` };
      return { main: sn, sub: `${star ? typeLabel({ id: star.id, type: star.type, body: star }) : ''} · ${gal}` };
    }
    const at = loc.sys ? galaxyLy(cat, loc, this.sim.t) : loc.p, d = dsosNear(g, at, 100).find((x) => dist3(x.pos, at) < x.radius * 1.6);
    return d ? { main: objName(d.name), sub: `${t(('type.' + d.type) as never)} · ${gal}` } : { main: gal, sub: t('hud.interstellar') };
  }

  // ---- Saves ----
  async code(kind: 'full' | 'short') { return encodeCode((kind === 'full' && this.debug?.back) || capture(this, this.saves.stable, kind)); }
  async copyCode(kind: 'full' | 'short'): Promise<string> {
    const c = await this.code(kind);
    try { await navigator.clipboard.writeText(c); this.ui.toast(t('msg.copied')); } catch { this.ui.toast(t('msg.copyFail')); }
    return c;
  }
  load(d: SaveData) {
    const wasPlaying = this.mode === 'play';
    // On the start screen a save opens in the mode it was made in; in flight the other mode refuses it.
    if (!wasPlaying) this.setMode(d.career ? 'colony' : 'explore');
    this.debug?.end(true);
    const { relocated } = this.saves.load(d); this.colony.again();
    this.rig.snap(this.sim, d.view); this.hull.reset(); this.map.selected = null;
    if (!wasPlaying) this.play(false); else { this.colony.wake(); this.saves.save(); this.closeOverlay(); }
    this.ui.toast(t(relocated ? 'msg.relocated' : 'msg.loaded'), { ms: 9000, action: [t('msg.undo'), () => this.undoLoad()] });
  }
  undoLoad() { this.debug?.end(true); if (this.saves.undo()) { this.colony.again(); this.rig.snap(this.sim); this.saves.save(); this.ui.toast(t('msg.undone')); this.ui.refreshPanels(); } }

  // ---- Frame ----
  private frame = (now: number) => {
    requestAnimationFrame(this.frame);
    if (this.renderer.lost || this.reviving) { this.last = now; this.input.poll(0); return; }
    if (this.settings.dynamic && this.pacer.skip(now - this.last)) return;
    const real = Math.min(1, (now - this.last) / 1000), dt = Math.min(0.1, real);
    this.last = now;
    if (real <= 0) return;
    const input = this.input.poll(dt);
    if (this.photo && !this.waiting) this.photoInput(input, dt);
    this.advance(dt, real, input);
    this.draw(dt);
    this.pace(real);
    if (this.armed && !--this.armed) this.guard.end();
    if ((this.shown -= real) < 0) { this.shown = 0.3; const { done, total } = this.renderer.shaders.progress; this.ui.preparing(done < total ? done / total : null); }
  };
  private shown = 0;
  /** Simulation part of a frame. */
  advance(dt: number, real: number, input: FlightInput) {
    const { sim } = this;
    if (this.mode === 'play' && this.colony.on && this.overlay !== 'menu' && !this.photo && this.colony.resting) { this.rig.look(dt, NO_INPUT); this.colony.rest(dt); }
    // Deadlines do not run while the player is away.
    else if (this.mode === 'play' && this.overlay !== 'menu' && !this.photo && !(this.colony.on && this.waiting)) {
      const free = !this.waiting && !this.overlay;
      this.rig.look(dt, free ? input : NO_INPUT);
      const active = free ? { ...input, look: this.rig.q } : NO_INPUT;
      if (active.warp && !this.lastWarp && !this.autopilot.active && (sim.state.id === 'cruise' || sim.state.id === 'orbit')) {
        // Without a target the way leads to the next stop; from a stop that has been reached, to the one after it.
        if (!sim.target) this.course.follow(); else if (this.course.there) this.course.next();
        const here = sim.state instanceof OrbitState && sim.state.settled && sim.state.target === sim.target;
        if (here) this.ui.toast(t('msg.targetReached'));
        else if (sim.targetObj()) { sim.setState(new WarpState(sim.target!, false)); this.audio.cue('warpIn'); this.ui.hint(); }
        else { this.ui.toast(t('msg.warpNeedsTarget')); this.audio.cue('error'); }
      }
      this.lastWarp = active.warp;
      const before = sim.state.id;
      this.autopilot.update(active);
      sim.step(dt, active); this.course.update(); if (this.colony.on) this.colony.step(dt, active, free && this.input.down('KeyX'), free && this.input.firing);
      if (before === 'warp' && sim.state.id === 'cruise') this.audio.cue('warpOut');
      const blow = sim.director.blow(); if (blow) { this.rumble = Math.max(this.rumble, blow); this.audio.cue('blast', blow); }
      this.boosting = active.boost && active.thrust; this.pushing = active.thrust || active.brake || active.left || active.right; this.still = free && (input.yaw || input.pitch) ? 0 : this.still + dt; this.dwell += dt;
      this.hull.update(sim, dt, active);
      const hole = sim.contacts.find((c) => c.body.hole);
      this.disk = hole ? diskAt(hole.body, hole.rel, sim.t) : { gas: 0, deep: 0 };
    }
    if (this.mode === 'play') this.saves.tick(real);
    this.slow -= dt;
    if (this.slow <= 0) {
      this.slow = 0.12;
      const was = this.hover?.id; this.hover = this.mode === 'play' && !this.overlay && !this.waiting && !this.photo && sim.state.id !== 'warp' && sim.state.id !== 'tunnel' ? this.aim(0.03) : null; if (this.colony?.calls(this.hover)) this.hover = null; if (this.hover?.id !== was) this.dwell = 0;
      this.audio.setSituation(this.situation(), this.power, Math.max(this.disk.gas * (0.35 + 0.65 * this.disk.deep), sim.director.shield.heat * sim.director.shield.level, this.rumble));
    }
    this.power = clamp(input.thrust ? 0.9 : 0.15 + 0.4 * smooth(0, 2, sim.speed / Math.max(sim.scale * 0.37, 1e-6)));
  }
  private aside = 0;
  /** Picture part of a frame. */
  draw(dt: number) {
    const { sim, renderer: r } = this;
    if (this.photo && this.mode === 'play') { this.drawPhoto(); return; }
    this.time += dt;
    const preview = this.ui.preview();
    if (preview) r.renderPreview(preview, this.time);
    const flown = sim.state.id === 'warp' || sim.state.id === 'dock' || this.autopilot.active || (sim.state instanceof OrbitState && !sim.state.settled);
    const pose: CameraPose = { ...this.rig.update(sim, dt, this.mode === 'play' ? r.warpAmount : 0, flown), hull: this.hull };
    if (this.colony.on) {
      pose.off = mul(pose.off, this.colony.back);
      // Beside the window of the station the ship moves into the free part of the screen.
      const W = window.innerWidth, k = this.overlay === 'station' && W > 900 ? Math.min(660, W * 0.96) / W : 0; this.aside += (k - this.aside) * Math.min(1, dt * 3.5);
      if (this.aside > 1e-3) pose.off = add(pose.off, qRot(pose.q, [this.aside * len(pose.off) * Math.tan((pose.fov * Math.PI) / 360) * (W / window.innerHeight), 0, 0]));
    }
    if (this.mode === 'play' && this.disk.gas > 0.01) {
      const a = this.disk.gas * (0.25 + 0.75 * this.disk.deep) * 0.006, T = this.time;
      pose.q = qMul(pose.q, qMul(qAxis([1, 0, 0], a * (Math.sin(T * 31) + Math.sin(T * 47.3 + 1))), qAxis([0, 1, 0], a * (Math.sin(T * 37.7) + Math.sin(T * 53.1 + 2)))));
    }
    const hit = sim.director.shield.heat * sim.director.shield.level + this.rumble;
    if (this.mode === 'play' && hit > 0.01) {
      // The wave shakes the hull and the view; the course stays.
      const T = this.time, a = Math.min(1, hit) * 0.0085, k = (x: number, y: number) => Math.sin(T * x) + Math.sin(T * y + 1) * 0.8, j = (m: number): Quat => qMul(qAxis([1, 0, 0], a * m * k(33, 51.3)), qMul(qAxis([0, 1, 0], a * m * k(39.7, 57.1)), qAxis([0, 0, 1], a * m * 1.3 * k(27.3, 44.9))));
      pose.q = qMul(pose.q, j(1)); pose.shipQ = qMul(pose.shipQ, j(-2.4));
    }
    this.rumble *= Math.exp(-dt / 1.6);
    if (this.mode !== 'play') {
      // The start screen slowly circles the ship.
      this.startYaw += dt * 0.035;
      const a = 0.55 + Math.sin(this.startYaw) * 0.5, s = Math.sin(a / 2), c = Math.cos(a / 2), q = sim.q;
      pose.q = [q[0] * c - q[2] * s, q[1] * c + q[3] * s, q[2] * c + q[0] * s, q[3] * c - q[1] * s];
      pose.off = qRot(pose.q, [-0.42, 0.24, 1.7]);
    }
    // Stations, traffic, cargo and enemies. Fewer ships come and go on weak cards.
    r.hurt = this.colony.wounds; r.survey = this.colony.survey(); r.things = this.colony.scene(r.presetName === 'minimum' ? 0.4 : 1);
    r.render(sim, pose, dt, this.time, { ship: this.overlay !== 'map' });
    const w = window.innerWidth, h = window.innerHeight;
    if (this.mode === 'play') {
      if (this.overlay === 'map') this.map.renderFull(w, h, dt);
      else if (!this.hudHidden && sim.state.id !== 'tunnel' && this.overlay !== 'menu') { const b = this.ui.holoRect(); if (b) this.map.renderHologram(b.x, b.y, b.size, dt); }
      this.ui.update(dt);
    }
    r.fade = this.overlay === 'map' ? 0.93 : 0;
  }
  /** Keeps the frame rate by changing the resolution, then the preset. */
  private pace(real: number) {
    this.fps += (1 / real - this.fps) * 0.06;
    const r = this.renderer, s = this.settings; if (!s.dynamic) this.pacer.half = false;
    if (!s.dynamic || document.hidden || this.mode !== 'play' || this.photo || this.measuring) return;
    const x = this.pacer.step(real, { scale: r.scale, minScale: r.preset.minScale, auto: s.autoPreset, lowest: r.presetName === PRESET_NAMES[0], cost: () => this.typical() });
    if (x?.scale) { r.scale = x.scale; r.applyScale(); }
    // What was too heavy once is not tried again until the next launch.
    else if (x?.lighter) { this.ceiling = PRESET_NAMES.indexOf(r.presetName) - 1; this.change(this.ceiling); }
    else this.rise();
  }
  private measuring = false; private ceiling = PRESET_NAMES.length - 1; private probes: number[] = []; private probed = 0;
  private change(i: number) {
    const p = PRESET_NAMES[i];
    this.measuring = true;
    void this.setPreset(p, true).then(() => this.ui.toast(t('msg.preset', { name: t(('gfx.' + p) as never) }))).finally(() => { this.measuring = false; this.pacer.reset(); });
  }
  /** A long smooth flight at full resolution: a few single frames are timed, and a better preset is taken while nothing moves on the screen. */
  private rise() {
    const { sim, renderer: r } = this, i = PRESET_NAMES.indexOf(r.presetName), long = this.pacer.smooth;
    if (!this.settings.autoPreset || i >= this.ceiling || r.scale < 0.99 || this.pacer.half || long < 40) { this.probes = []; return; }
    const calm = !!this.overlay || this.waiting || sim.speed === 0 || (sim.state instanceof OrbitState && sim.state.settled);
    if (!calm || long - this.probed < 1 && this.probes.length) return;
    this.probed = long; this.probes.push(this.cost());
    if (this.probes.length < 7) return;
    const ms = median(this.probes); this.probes = [];
    // The next preset costs about twice as much, the one after the lightest three times.
    if (ms < ROOM / (i ? 2 : 3)) this.change(i + 1); else this.pacer.smooth = 0;
  }

  /** Ruins play what is left of the theme. Near a part that still lives the whole of it comes back for a moment. */
  private echo = { until: -1, next: 0 };
  private ruin<T extends { kind: Situation['kind']; body?: Body }>(e: T, wake = true): T {
    const b = e.body; if (!b?.mega || b.mega.state === 'intact') return e;
    const { sim, echo } = this, T = sim.playTime; if (T < echo.next - 200) echo.next = 0;
    if (wake && T > echo.next && lifeNear(b, mul(sim.relToFrame(b.key), -1)) < 0.16) { echo.until = T + 17; echo.next = T + 85; }
    return T < echo.until && T > echo.until - 18 ? e : { ...e, kind: `${b.type as MegaType}${b.mega.state === 'destroyed' ? 'Ruin' : 'Frame'}` };
  }

  /** What waits at the end of the present warp. Nothing is given away about a thing that has not been found yet. */
  private landing(): Situation['landing'] {
    const { sim } = this, st = sim.state, w = st instanceof WarpState ? st : st instanceof OrbitState ? st.way : null; if (!w || w.through || !Number.isFinite(w.eta)) return null;
    const o = sim.cat.resolve(w.target); if (!o || (o.body && !sim.cat.isVisible(o.body))) return null;
    const { kind } = this.ruin({ kind: isSuperHole(o) ? 'superHole' : o.type, body: o.body } as { kind: Situation['kind']; body?: Body }, false);
    return { at: w.eta, kind, seed: hashStr(w.target) };
  }
  /** Describes the scene for the music. An undiscovered thing is only heard as a call without a name. */
  situation(): Situation {
    if (this.mode !== 'play') return { ...CALM_SPACE, kind: 'title', near: 1, size: 1 };
    const { sim } = this, st = sim.state, f = this.aimDir();
    type Seen = { id: string; kind: Situation['kind']; seed: number; near: number; size: number; score: number; body?: Body };
    const none: Seen = { id: '', kind: 'void', seed: 0, near: 0, size: 0, score: 0 };
    let first = none, second = none;
    const see = (o: Obj, d: number, arrive: number) => {
      const n = clamp((arrive * 1.6) / Math.max(d, 1));
      if (n <= 0.012) return;
      const c = d > 0 ? dot(f, mul(sim.relTo(o), 1 / d)) : 1, size = clamp((Math.log10(Math.max(o.radius, 1)) - 2.5) / 5.5);
      // The closer, larger and better visible object leads; the present leader is not given up for a trifle.
      const score = n * (0.35 + 0.65 * smooth(-0.2, 0.6, c)) * (0.75 + 0.5 * size) * (o.id === this.leader ? 1.3 : 1);
      const kind = isSuperHole(o) ? 'superHole' : o.type, big = kind === 'blackHole' || kind === 'superHole' || kind === 'quasar';
      const e: Seen = { id: o.id, kind, seed: hashStr(o.id), near: Math.sqrt(n), size: kind === 'galaxy' ? 1 : big ? Math.max(size, 0.8) : size, score, body: o.body };
      if (score > first.score) { second = first; first = e; } else if (score > second.score) second = e;
    };
    const orbit = st instanceof OrbitState ? st : null, sys = sim.system;
    if (sys) for (const b of sys.bodies) { if (!sim.cat.isVisible(b) || b.nova) continue; const o = sim.cat.bodyObj(sys, b); see(o, len(sim.relTo(o)), b.belt ? b.belt.width : b.arrive); }
    else if (sim.loc.gal >= 0) {
      const g = getGalaxy(sim.loc.gal)!;
      for (const d of dsosNear(g, sim.loc.p, 150)) { const o = sim.cat.dsoObj(d); see(o, dist3(d.pos, sim.loc.p) * KM_PER_LY, o.arrive); }
      if (len(sim.loc.p) > g.radius * 0.9) { const o = sim.cat.galaxyObj(g); see(o, len(sim.loc.p) * KM_PER_LY, o.arrive); }
    } else { const tg = sim.targetObj(); if (tg?.type === 'galaxy') see(tg, len(sim.relTo(tg)), tg.arrive); }
    this.leader = first.id;
    // What happens around the ship takes the lead and gives it back.
    const now = sim.director.theme();
    if (now) { second = first; first = { id: '', kind: `ev${now[0].toUpperCase()}${now.slice(1)}` as Seen['kind'], seed: 7, near: 1, size: 1, score: 1 }; }
    else first = this.ruin(first); if (second.body?.mega) second = this.ruin(second, false);
    const danger = { none: 0, warning: 0.45, intercept: 0.8, lockout: 0.6 }[sim.danger.phase];
    return this.colony.situation({
      kind: first.kind, seed: first.seed, near: first.near, size: first.size,
      second: second.kind, secondSeed: second.seed, share: first.score > 0 ? clamp((second.score / first.score) * 1.6 - 0.15) * clamp(second.near * 1.5) : 0,
      flash: first.kind === 'pulsar' && first.body ? flashOf(first.body, sim.relTo(sim.cat.bodyObj(sys!, first.body)), sim.t) : null,
      speed: clamp(sim.speed / Math.max(sim.scale * 0.8, 1e-6)), warp: this.renderer.warpAmount > 0.1 && (st.id === 'warp' || (orbit && !orbit.settled)) ? clamp(this.renderer.warpAmount * 1.3) : 0,
      orbit: orbit?.settled ? orbit.time : 0, danger, disk: this.disk.gas * (0.4 + 0.6 * this.disk.deep), wormhole: st.id === 'tunnel' ? 1 : 0,
      landing: this.landing(), skim: sim.skim, haste: 0, signal: now || danger ? null : this.beacon.listen(this.rig.q),
    });
  }
}
/** Gives the browser a word. Without a visible page there are no frames, so it does not wait for one. */
const breath = () => new Promise<void>((ok) => { const id = setTimeout(ok, 60); requestAnimationFrame(() => { clearTimeout(id); ok(); }); });
export const surfaceDist = (o: Obj, d: number) => (o.dso || o.galaxy || o.body?.belt ? d : Math.max(0, d - o.radius));
const systemPos = (s: Sim): V3 => (s.loc.sys ? systemKm(s.cat, s.loc, s.t) : [0, 0, 0]);
const dist3 = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
