import { clamp, dot, len, mul, qRot, smooth, type V3 } from './core/math';
import { Autopilot } from './autopilot/autopilot';
import { GameAudio } from './audio/audio';
import type { Situation } from './audio/situation';
import { NO_INPUT, Sim, type FlightInput } from './flight/sim';
import { placeAtStart } from './flight/start';
import { OrbitState, TunnelState, WarpState } from './flight/states';
import { objName, setLang, t, fmtDist } from './i18n/i18n';
import { Input, type Action } from './input/input';
import { MapView } from './navigation/map';
import { Route } from './navigation/route';
import { installPortals } from './portals/portals';
import { CameraRig } from './render/camera';
import { guessPreset, PRESET_NAMES, type PresetName } from './render/presets';
import { SpaceRenderer } from './render/renderer';
import { SaveManager, type Store } from './save/autosave';
import { encodeCode, type SaveData } from './save/codec';
import { capture, reset, type Game as Progress } from './save/progress';
import { loadSettings, saveSettings, type Settings } from './settings';
import { galaxyLy } from './space/frames';
import { KM_PER_LY } from './space/units';
import { Catalog } from './universe/catalog';
import { getGalaxy } from './universe/galaxies';
import { dsosNear, findStar } from './universe/stars';
import type { Obj, StarRec } from './universe/types';
import { Ui } from './ui/ui';
import { Pool } from './worker/pool';

export type Overlay = null | 'menu' | 'map' | 'routes' | 'journal';

function storage(): Store | null {
  try { localStorage.setItem('ds.test', '1'); localStorage.removeItem('ds.test'); return localStorage; } catch { return null; }
}

/** Ties the simulation, picture, sound, saves and interface together. */
export class Game implements Progress {
  readonly settings: Settings = loadSettings();
  readonly sim = new Sim(new Catalog());
  readonly route = new Route();
  readonly autopilot = new Autopilot(this.sim, this.route);
  journal: Progress['journal'] = [];
  readonly saves: SaveManager;
  readonly audio = new GameAudio();
  readonly rig = new CameraRig();
  readonly input: Input;
  readonly renderer: SpaceRenderer;
  readonly map: MapView;
  readonly ui: Ui;
  private pool = new Pool();
  mode: 'boot' | 'start' | 'play' = 'boot';
  overlay: Overlay = null;
  /** The cursor is free and the "click to continue" prompt is shown. */
  waiting = false;
  hudHidden = false;
  hover: Obj | null = null;
  boosting = false;
  private time = 0; private last = 0; private slow = 0; private startYaw = 0;
  private releasing = false;
  private lastWarp = false;
  fps = 60; private worst = 16; private lowFor = 0; private highFor = 0; private backoff = 4;
  private power = 0;

  constructor(canvas: HTMLCanvasElement, root: HTMLElement) {
    setLang(this.settings.lang);
    placeAtStart(this.sim); installPortals(this.sim);
    this.saves = new SaveManager(this, storage());
    this.renderer = new SpaceRenderer(canvas, this.pool, this.settings.preset);
    this.input = new Input(canvas);
    this.map = new MapView(this.renderer.gl, this.pool, this.sim, this.route);
    this.ui = new Ui(root, this);
    this.applySettings();
    this.wire();
  }

  async boot() {
    if (this.settings.autoPreset) this.settings.preset = guessPreset(this.renderer.gl.getContext() as WebGL2RenderingContext);
    if (this.settings.preset !== this.renderer.presetName) this.renderer.preparePreset(this.settings.preset);
    this.resize();
    await this.renderer.init((x) => this.ui.progress(x * 0.9));
    const best = this.saves.newest();
    if (best) { try { this.saves.load(best.data); } catch { reset(this); } }
    this.rig.cockpit = false; this.rig.snap(this.sim);
    if (this.settings.autoPreset) await this.calibrate();
    this.ui.progress(1);
    this.mode = 'start';
    this.ui.showStart(best?.data ?? null);
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  // ---- Settings ----
  applySettings() {
    const s = this.settings;
    this.input.sensitivity = s.sensitivity; this.input.invertY = s.invertY;
    this.audio.volumes(s.music, s.effects);
    this.renderer.post.final.uniforms.uGrain.value = s.grain ? 0.02 : 0; this.renderer.post.bloom = s.bloom;
    this.renderer.dynamic = s.dynamic;
    if (!s.dynamic && this.renderer.scale !== 1) { this.renderer.scale = 1; this.renderer.applyScale(); }
    this.ui?.setFps(s.fps);
    saveSettings(s);
  }
  async setPreset(p: PresetName, auto: boolean) {
    this.settings.preset = p; this.settings.autoPreset = auto; saveSettings(this.settings);
    if (p !== this.renderer.presetName) await this.renderer.setPreset(p);
  }
  /** Measures real frame cost and picks the best preset that leaves room for heavier scenes. */
  async calibrate() {
    const cost = (): number => {
      const gl = this.renderer.gl.getContext(), px = new Uint8Array(4), run = (n: number) => {
        const t0 = performance.now();
        for (let i = 0; i < n; i++) { this.draw(1 / 60, NO_INPUT); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
        return (performance.now() - t0) / n;
      };
      if (run(2) > 60) return 60;
      return run(6);
    };
    let i = PRESET_NAMES.indexOf(this.renderer.presetName), ms = cost();
    while (ms > 11 && i > 0) { i--; await this.renderer.setPreset(PRESET_NAMES[i]); ms = cost(); }
    while (ms < 4.2 && i < PRESET_NAMES.length - 1) {
      await this.renderer.setPreset(PRESET_NAMES[i + 1]);
      const next = cost();
      if (next > 9) { await this.renderer.setPreset(PRESET_NAMES[i]); break; }
      i++; ms = next;
    }
    this.settings.preset = PRESET_NAMES[i]; saveSettings(this.settings);
  }
  setLanguage(code: string) { this.settings.lang = code; saveSettings(this.settings); setLang(code); }

  // ---- Starting and stopping ----
  resize() { this.renderer.resize(window.innerWidth, window.innerHeight); }
  play(fresh: boolean) {
    this.audio.start();
    if (fresh) { reset(this); this.saves.stable.reset(); this.rig.snap(this.sim); }
    this.mode = 'play'; this.rig.cockpit = this.settings.cockpit;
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
    this.sim.halt = this.mode === 'play' && (this.waiting || (!!this.overlay && this.overlay !== 'menu'));
    this.ui.setWaiting(this.waiting);
    this.audio.setMode(this.mode === 'play' && this.overlay !== 'menu');
  }
  toStart() { this.saves.save(); this.closeOverlay(false); this.mode = 'start'; this.input.release(); this.setWaiting(false); this.ui.showStart(this.saves.newest()?.data ?? null); }
  open(o: Exclude<Overlay, null>) {
    if (this.mode !== 'play') return;
    if (this.overlay === o) { this.closeOverlay(); return; }
    this.overlay = o; this.releasing = true; this.input.release(); this.releasing = false;
    if (o === 'map') { this.map.open(); if (!this.map.selected) this.map.selected = this.sim.target; }
    this.input.onSteps = o === 'map' ? (n) => { this.map.zoom(n); return true; } : () => true;
    this.setWaiting(false); this.ui.showOverlay(o);
    if (o === 'menu') this.saves.save();
  }
  closeOverlay(capture = true) {
    if (!this.overlay) return;
    this.overlay = null; this.input.onSteps = null; this.ui.showOverlay(null);
    if (capture) this.resume(); else this.setWaiting(false);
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
      this.journal.push({ id, play: Math.round(sim.playTime), date: Date.now() });
      ui.toast(t('msg.discovered', { name: objName(o.name) }), { cls: 'find', small: t('msg.discoveredHint'), ms: 7000 }); audio.cue('discover'); this.saves.save();
    });
    e.on('danger', ({ phase }) => { if (phase !== 'none') audio.cue(phase); });
    e.on('enteredGalaxy', ({ gal }) => { const g = getGalaxy(gal); if (g) ui.toast(t('msg.newGalaxy', { name: objName(g.name) })); });
    e.on('tunnel', () => { audio.cue('wormhole'); ui.toast(t('msg.wormhole')); });
    e.on('tunnelEnd', () => { this.rig.snap(sim); audio.cue('warpOut'); this.saves.save(); });
    e.on('bump', ({ strength }) => audio.cue('bump', strength));
    e.on('autopilotOff', () => { ui.toast(t(this.route.done ? 'msg.routeDone' : 'msg.autoOff')); audio.cue(this.route.done ? 'arrive' : 'off'); ui.refreshPanels(); });
    e.on('visited', () => ui.refreshPanels());
    this.saves.events.on('saved', () => ui.saved());
    this.saves.events.on('failed', () => ui.toast(t('msg.saveFailed'), { ms: 20000, action: [t('msg.copyCode'), () => void this.copyCode('full')] }));
    this.saves.events.on('otherTab', ({ active }) => { if (active) ui.toast(t('msg.otherTab'), { ms: 9000 }); });
  }
  private action(a: Action) {
    const { sim, ui, audio } = this;
    if (a === 'fullscreen') { if (this.mode !== 'boot') void this.fullscreen(); return; }
    if (this.mode !== 'play') { if (a === 'escape') ui.dismiss(); return; }
    if (a === 'escape') {
      if (ui.dismiss()) return;
      if (this.overlay && !document.fullscreenElement) this.closeOverlay();
      return;
    }
    if (a === 'menu' || a === 'map' || a === 'routes' || a === 'journal') { this.open(a); return; }
    if (this.overlay && a !== 'autopilot') return;
    switch (a) {
      case 'lock': this.lock(); break;
      case 'orbit': {
        if (sim.state instanceof TunnelState) break;
        if (sim.state instanceof OrbitState) { this.autopilot.stop(); sim.state.leave(sim); audio.cue('off'); break; }
        const id = this.orbitCandidate();
        if (!id) { ui.toast(t('msg.noOrbit')); audio.cue('error'); break; }
        this.autopilot.stop(); sim.setState(new OrbitState(id)); audio.cue('orbit'); ui.hint();
        break;
      }
      case 'autopilot': this.toggleAutopilot(); break;
      case 'view': this.rig.cockpit = !this.rig.cockpit; this.settings.cockpit = this.rig.cockpit; saveSettings(this.settings); ui.toast(t(this.rig.cockpit ? 'msg.viewCockpit' : 'msg.viewThird')); break;
      case 'hide': this.hudHidden = !this.hudHidden; ui.setBare(this.hudHidden); if (this.hudHidden) ui.toast(t('msg.uiHidden')); break;
    }
  }
  toggleAutopilot() {
    if (this.sim.state instanceof TunnelState) return;
    if (this.autopilot.active) this.autopilot.stop();
    else if (this.autopilot.toggle()) { this.ui.toast(t('msg.autoOn')); this.audio.cue('auto'); this.ui.hint(); }
    else { this.ui.toast(t('msg.noRoute')); this.audio.cue('error'); }
    this.ui.refreshPanels();
  }
  setTarget(id: string | null) {
    this.sim.setTarget(id);
    const o = this.sim.targetObj();
    this.renderer.preload(o ? this.sim.cat.resolve(o.id) : null);
    if (o) this.audio.cue('target');
    this.ui.hint();
  }
  private lock() {
    const o = this.aim(0.05);
    if (o && o.id !== this.sim.target) this.setTarget(o.id);
    else if (this.sim.target) { this.sim.setTarget(null); this.ui.toast(t('msg.targetOff')); }
    else { this.ui.toast(t('msg.noTarget')); this.audio.cue('error'); }
  }
  /** What O should circle: the target, or the nearest object. */
  private orbitCandidate(): string | null {
    const { sim } = this;
    if (sim.target) return sim.target;
    const sys = sim.system;
    if (sys) {
      if (sim.loc.body && sim.cat.lookup(`${sys.id}#${sim.loc.body}`)) return `${sys.id}#${sim.loc.body}`;
      return sys.bodies[0].id;
    }
    if (sim.loc.gal >= 0) {
      const d = dsosNear(getGalaxy(sim.loc.gal)!, sim.loc.p, 100).sort((a, b) => dist3(a.pos, sim.loc.p) / a.radius - dist3(b.pos, sim.loc.p) / b.radius)[0];
      if (d && dist3(d.pos, sim.loc.p) < d.radius * 4) return d.id;
      if (len(sim.loc.p) > getGalaxy(sim.loc.gal)!.radius) return `G${sim.loc.gal}`;
    }
    return null;
  }
  /** Direction the player is pointing at: the nose, or the centre of the screen while looking around in orbit. */
  aimDir(): V3 {
    if (this.sim.state instanceof OrbitState && this.sim.state.settled) { const q = this.renderer.camera.quaternion; return qRot([q.x, q.y, q.z, q.w], [0, 0, -1]); }
    return this.sim.fwd;
  }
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
    if (loc.sys) {
      const sys = cat.system(loc.sys), star = sys?.bodies[0], b = loc.body ? cat.lookup(`${loc.sys}#${loc.body}`) : null;
      const sn = star ? objName(star.name) : '';
      if (b && b.key !== '0') return { main: objName(b.name), sub: `${t(('type.' + b.type) as never)} · ${sn} · ${gal}` };
      return { main: sn, sub: `${star ? t(('type.' + star.type) as never) : ''} · ${gal}` };
    }
    const d = dsosNear(g, loc.p, 100).find((x) => dist3(x.pos, loc.p) < x.radius * 1.6);
    return d ? { main: objName(d.name), sub: `${t(('type.' + d.type) as never)} · ${gal}` } : { main: gal, sub: t('hud.interstellar') };
  }

  // ---- Saves ----
  async code(kind: 'full' | 'short') { return encodeCode(capture(this, this.saves.stable, kind)); }
  async copyCode(kind: 'full' | 'short'): Promise<string> {
    const c = await this.code(kind);
    try { await navigator.clipboard.writeText(c); this.ui.toast(t('msg.copied')); } catch { this.ui.toast(t('msg.copyFail')); }
    return c;
  }
  load(d: SaveData) {
    const wasPlaying = this.mode === 'play';
    const { relocated } = this.saves.load(d);
    this.rig.snap(this.sim); this.map.selected = null;
    if (!wasPlaying) this.play(false); else { this.saves.save(); this.closeOverlay(); }
    this.ui.toast(t(relocated ? 'msg.relocated' : 'msg.loaded'), { ms: 9000, action: [t('msg.undo'), () => this.undoLoad()] });
  }
  undoLoad() { if (this.saves.undo()) { this.rig.snap(this.sim); this.saves.save(); this.ui.toast(t('msg.undone')); this.ui.refreshPanels(); } }

  // ---- Frame ----
  private frame = (now: number) => {
    requestAnimationFrame(this.frame);
    const real = Math.min(1, (now - this.last) / 1000), dt = Math.min(0.1, real);
    this.last = now;
    if (real <= 0) return;
    const input = this.input.poll(dt);
    this.advance(dt, real, input);
    this.draw(dt, input);
    this.pace(real);
  };
  /** Simulation part of a frame. */
  advance(dt: number, real: number, input: FlightInput) {
    const { sim } = this;
    if (this.mode === 'play' && this.overlay !== 'menu') {
      const active = !this.waiting && !this.overlay ? input : NO_INPUT;
      if (active.warp && !this.lastWarp && !this.autopilot.active && (sim.state.id === 'cruise' || sim.state.id === 'orbit')) {
        const here = sim.state instanceof OrbitState && sim.state.settled && sim.state.target === sim.target;
        if (here) this.ui.toast(t('msg.targetReached'));
        else if (sim.targetObj()) { sim.setState(new WarpState(sim.target!, false)); this.audio.cue('warpIn'); this.ui.hint(); }
        else { this.ui.toast(t('msg.warpNeedsTarget')); this.audio.cue('error'); }
      }
      this.lastWarp = active.warp;
      const before = sim.state.id;
      this.autopilot.update(active);
      sim.step(dt, active);
      if (before === 'warp' && sim.state.id === 'cruise') this.audio.cue('warpOut');
      this.boosting = active.boost && active.thrust;
    }
    if (this.mode === 'play') this.saves.tick(real);
    this.slow -= dt;
    if (this.slow <= 0) {
      this.slow = 0.12;
      this.hover = this.mode === 'play' && !this.overlay && !this.waiting && sim.state.id !== 'warp' && sim.state.id !== 'tunnel' ? this.aim(0.03) : null;
      this.audio.setSituation(this.situation(), this.power);
    }
    this.power = clamp(input.thrust ? 0.9 : 0.15 + 0.4 * smooth(0, 2, sim.speed / Math.max(sim.scale * 0.37, 1e-6)));
  }
  /** Picture part of a frame. */
  draw(dt: number, input: FlightInput) {
    const { sim, renderer: r } = this;
    this.time += dt;
    const pose = this.rig.update(sim, dt, this.overlay || this.waiting ? NO_INPUT : input, this.mode === 'play' ? r.warpAmount : 0);
    if (this.mode !== 'play') {
      // The start screen slowly circles the ship.
      this.startYaw += dt * 0.035;
      const a = 0.55 + Math.sin(this.startYaw) * 0.5, s = Math.sin(a / 2), c = Math.cos(a / 2), q = sim.q;
      pose.q = [q[0] * c - q[2] * s, q[1] * c + q[3] * s, q[2] * c + q[0] * s, q[3] * c - q[1] * s];
      pose.off = qRot(pose.q, [-0.42, 0.24, 1.7]); pose.cockpit = false;
    }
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
    this.fps += (1 / real - this.fps) * 0.06; this.worst += (real * 1000 - this.worst) * 0.08;
    const r = this.renderer;
    if (!this.settings.dynamic || document.hidden || this.mode !== 'play') return;
    if (this.worst > 18.6) { this.lowFor += real; this.highFor = 0; } else { this.lowFor = 0; this.highFor += real; }
    if (this.lowFor > 0.9) {
      this.lowFor = 0;
      if (r.scale > r.preset.minScale + 0.01) { r.scale = Math.max(r.preset.minScale, r.scale - 0.1); r.applyScale(); this.backoff = Math.min(60, this.backoff * 1.7); }
      else if (this.settings.autoPreset && r.presetName !== 'low' && this.worst > 24) {
        const p = PRESET_NAMES[PRESET_NAMES.indexOf(r.presetName) - 1];
        void this.setPreset(p, true).then(() => this.ui.toast(t('msg.preset', { name: t(('gfx.' + p) as never) })));
        this.worst = 16;
      }
    } else if (this.highFor > this.backoff && r.scale < 0.99) { this.highFor = 0; r.scale = Math.min(1, r.scale + 0.1); r.applyScale(); }
  }

  /** Describes the scene for the music. Nothing undiscovered is ever mentioned. */
  situation(): Situation {
    const { sim } = this, st = sim.state, f = sim.fwd;
    const m: { kind: Situation['kind']; near: number; size: number; score: number } = { kind: 'void', near: 0, size: 0, score: 0 };
    const see = (o: Obj, d: number, arrive: number) => {
      const n = clamp((arrive * 1.6) / Math.max(d, 1)), c = d > 0 ? dot(f, mul(sim.relTo(o), 1 / d)) : 1, w = n * (0.35 + 0.65 * smooth(-0.2, 0.6, c));
      if (w > m.score && n > 0.012) { m.score = w; m.kind = o.type; m.near = Math.sqrt(n); m.size = clamp((Math.log10(Math.max(o.radius, 1)) - 2.5) / 5.5); }
    };
    const orbit = st instanceof OrbitState ? st : null, sys = sim.system;
    if (sys) for (const b of sys.bodies) { if (!sim.cat.isVisible(b)) continue; const o = sim.cat.bodyObj(sys, b); see(o, len(sim.relTo(o)), b.belt ? b.belt.width : b.arrive); }
    else if (sim.loc.gal >= 0) {
      const g = getGalaxy(sim.loc.gal)!;
      for (const d of dsosNear(g, sim.loc.p, 150)) { const o = sim.cat.dsoObj(d); see(o, dist3(d.pos, sim.loc.p) * KM_PER_LY, o.arrive); }
      if (len(sim.loc.p) > g.radius * 0.9) { const o = sim.cat.galaxyObj(g); see(o, len(sim.loc.p) * KM_PER_LY, o.arrive); }
    } else { const tg = sim.targetObj(); if (tg?.type === 'galaxy') see(tg, len(sim.relTo(tg)), tg.arrive); }
    if (m.kind === 'blackHole' || m.kind === 'quasar') m.size = Math.max(m.size, 0.8);
    if (m.kind === 'galaxy') m.size = 1;
    const danger = { none: 0, warning: 0.45, intercept: 0.8, lockout: 0.6 }[sim.danger.phase];
    return {
      kind: m.kind, near: m.near, size: m.size, speed: clamp(sim.speed / Math.max(sim.scale * 0.8, 1e-6)), warp: this.renderer.warpAmount > 0.1 && (st.id === 'warp' || (orbit && !orbit.settled)) ? clamp(this.renderer.warpAmount * 1.3) : 0,
      orbit: orbit?.settled ? orbit.time : 0, danger, wormhole: st.id === 'tunnel' ? 1 : 0,
    };
  }
  describe(o: Obj) { return { name: objName(o.name), type: t(('type.' + o.type) as never), dist: fmtDist(surfaceDist(o, len(this.sim.relTo(o)))) }; }
}
export const surfaceDist = (o: Obj, d: number) => (o.dso || o.galaxy || o.body?.belt ? d : Math.max(0, d - o.radius));
const dist3 = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
