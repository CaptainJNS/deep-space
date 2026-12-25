import * as THREE from 'three';
import { add, clamp, damp, dot, len, mix, mul, norm, qAxis, qMul, qRot, smooth, type Quat, type V3 } from '../core/math';
import { makeShield, SHELLS } from '../bodies/fx';
import { makeSimple } from '../bodies/simple';
import { makeRocks } from '../bodies/small';
import type { SurveyView } from '../bodies/survey';
import type { Craft, Flash } from '../space/craft';
import type { Sim } from '../flight/sim';
import { TunnelState } from '../flight/states';
import { visitorPlan } from '../events/aliens';
import { COMET_KEY } from '../universe/fate';
import { galaxyLy, systemKm, universeLy } from '../space/frames';
import { KM_PER_LY } from '../space/units';
import { bodyPositions } from '../universe/system';
import { ROCK_SPEED } from '../universe/rocks';
import type { Obj } from '../universe/types';
import type { Pool } from '../worker/pool';
import { Background, type Front, type SkyCube, type Viewpoint } from './background';
import { Assets, BodySet, setV, type Light, type Scenery } from './bodyset';
import { CraftSet } from './craftset';
import { quadMaterial, quadMesh, SHARED } from './glsl';
import { allKinds, kindsOf, nebulaKind } from './kinds';
import { drawParts, split } from './portions';
import { Post, TUNNEL_FRAG } from './post';
import { PRESETS, type Preset, type PresetName } from './presets';
import { Shaders, type Kind } from './shaders';
import { makeDust, makeShip, SHIP_KM } from './ship';
import type { ShipLook } from '../ships/look';
import { cubeBytes, megabytes, targetBytes, Vram } from './vram';

export interface CameraPose { q: Quat; /** Camera position relative to the ship, ship lengths. */ off: V3; /** Ship orientation shown on screen. */ shipQ: Quat; fov: number; /** Banking and side thrusters. */ hull?: { bank: number; left: number; right: number } }

export class SpaceRenderer {
  readonly gl: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.002, 20000);
  readonly shaders: Shaders; readonly vram = new Vram();
  readonly post: Post;
  readonly bg: Background;
  preset: Preset; presetName: PresetName;
  /** Dynamic resolution factor, 0..1. */
  scale = 1;
  dynamic = true;
  private rt: THREE.WebGLRenderTarget;
  /** The same picture with smoothed edges. It exists only while asteroids or a megastructure are near: everything else is computed per pixel and has none. */
  private edged: THREE.WebGLRenderTarget | null = null; private plain = 0;
  /** The ship has a sharp picture of its own that covers no more of the screen than it needs. */
  private shipRT: THREE.WebGLRenderTarget; private loose = 0; private dusty = new THREE.Scene();
  private w = 1; private h = 1;
  readonly assets: Assets;
  /** The system the ship is in, or is about to leave a tunnel into, and the one on the other side of a wormhole. */
  readonly here: BodySet; private there: BodySet;
  private near = new THREE.Scene(); private front = new THREE.Scene(); private tunnel = new THREE.Scene();
  private rocks: ReturnType<typeof makeRocks>;
  private ship: ReturnType<typeof makeShip>; /** The next one waits for its shaders. */ private coming: ReturnType<typeof makeShip> | null = null;
  private previewShip: ReturnType<typeof makeShip> | null = null; private previewRT: THREE.WebGLRenderTarget | null = null; private previewScene = new THREE.Scene(); private previewCam = new THREE.PerspectiveCamera(26, 1, 0.05, 20); private previewOut = new THREE.Scene(); private previewMat: THREE.ShaderMaterial;
  /** While a picture is taken: pixel ratio of the screen instead of the preset's. */
  private still = 0;
  /** Part of the usual size, for measurements with small frames. */
  probe = 1;
  /** The graphics card has lost everything and nothing can be drawn. */
  lost = false;
  /** Shaders used outside of this class, such as those of the map. */
  extra: Kind[] = [];
  private dust = makeDust(); private shield = makeShield(); 
  /** Nucleus of a giant comet, made when the first one appears. */
  private giant: ReturnType<typeof makeRocks> | null = null; private giantScene = new THREE.Scene();
  /** Stations, ships, cargo and shots to draw, relative to the ship. Null: there are none, as in Exploration. */
  things: { list: Craft[]; flashes: Flash[] } | null = null;
  /** What a survey from orbit has seen of a planet. */
  set survey(v: SurveyView | null) { this.here.survey = v; }
  /** Damage of the player's ship that can be seen: smoke and sparks, 0..1. */
  hurt = 0;
  /** Made when the first of them appears. */
  craft: CraftSet | null = null;
  private skyHere: SkyCube | null = null; private skyFar: SkyCube | null = null; private skyFarId = '';
  private skyHereKey = '';
  private blackCube: THREE.CubeTexture;
  private tunnelMat: THREE.ShaderMaterial;
  private tunnelQuad: THREE.Mesh; private idle = 0;
  private exposure = 1; private warpFx = 0; private flow: V3 = [0, 0, 0]; private dustA = 0; private seen = 0;
  fade = 0;
  /** Star the current system is lit by. */
  light: Light = { dir: [0.4, 0.5, 0.7], col: [0.3, 0.32, 0.36], pos: null };

  constructor(readonly canvas: HTMLCanvasElement, private pool: Pool, preset: PresetName, ship: ShipLook) {
    this.ship = makeShip(ship);
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: true });
    this.gl.autoClear = false; this.gl.setClearColor(0x000000, 0);
    this.gl.toneMapping = THREE.NoToneMapping;
    this.presetName = preset; this.preset = PRESETS[preset];
    this.rt = this.makeTarget(0); this.shipRT = this.makeTarget(this.preset.msaa);
    this.vram.budget = megabytes(this.preset.memory); this.shaders = new Shaders(this.gl, makeSimple);
    this.vram.spare(() => this.dropSky(true)); this.vram.spare(() => this.dropSky(false));
    this.bg = new Background(this.gl, pool, this.preset, this.shaders, this.vram);
    this.post = new Post(this.gl);
    this.rocks = makeRocks(undefined, this.preset.rock); this.rocks.meshes.forEach((m) => this.near.add(m));
    this.front.add(this.ship.group, this.shield.group); this.dusty.add(this.dust.lines);
    this.previewMat = quadMaterial('uniform sampler2D uSrc; void main() { vec3 x = texture2D(uSrc, vUv).rgb * 1.15; x = sat((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)); gl_FragColor = vec4(pow(x + vec3(0.0012, 0.0016, 0.003), vec3(1.0 / 2.2)), 1.0); }', { uSrc: { value: null } });
    this.previewOut.add(quadMesh(this.previewMat));
    const px = () => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); t.needsUpdate = true; return t; };
    this.blackCube = new THREE.CubeTexture([px(), px(), px(), px(), px(), px()] as never); this.blackCube.needsUpdate = true;
    this.assets = new Assets(pool, this.preset, this.shaders, this.vram); this.here = new BodySet(this.gl, this.assets, this.blackCube); this.there = new BodySet(this.gl, this.assets, this.blackCube);
    this.tunnelMat = quadMaterial(TUNNEL_FRAG, { uInvView: { value: new THREE.Matrix4() }, uTan: { value: new THREE.Vector2(1, 1) }, uP: { value: 0 }, uSeen: { value: 0 }, uAxis: { value: new THREE.Vector3(0, 0, -1) } }, 'over');
    this.tunnelQuad = quadMesh(this.tunnelMat); this.tunnel.add(this.tunnelQuad);
  }
  private makeTarget(samples: number) {
    return new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  }

  async init(progress: (x: number) => void) {
    const n = await this.pool.run<'noise'>({ kind: 'noise', size: 64 });
    const t = new THREE.Data3DTexture(n.data as Uint16Array<ArrayBuffer>, n.size, n.size, n.size);
    t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    SHARED.uNoise.value = t;
    this.vram.hold('noise', n.size ** 3 * 8 * 1.15); progress(0.2);
    this.shaders.kinds = allKinds(this.live()); await this.shaders.use(this.preset, (x) => progress(0.2 + 0.8 * x));
  }
  /** Things that exist once and are always there. Without the first ones no picture is possible. */
  private live(): Kind[] {
    const keep = (id: string, make: () => THREE.Object3D, core = true, screen = false): Kind => ({ id, core, screen, keep: true, make }), { down, up, final } = this.post.materials;
    return [...this.bg.live, keep('flares', () => this.here.lights), keep('glow', () => quadMesh(down)), keep('glow', () => quadMesh(up)), keep('final', () => quadMesh(final), true, true),
      { id: 'ship', core: true, make: () => { const { type, model } = (this.coming ?? this.ship).look; return makeShip({ type, model }).group; } }, keep('dust', () => this.dust.lines), ...this.extra,
      keep('shield', () => this.shield.group, false), keep('tunnel', () => this.tunnelQuad, false), keep('preview', () => quadMesh(this.previewMat), false, true)];
  }

  /** Puts a preset in place. Its shaders have to be ready, or simple shapes will be seen for a while. */
  preparePreset(name: PresetName) {
    this.presetName = name; this.preset = PRESETS[name]; this.scale = 1; this.vram.budget = megabytes(this.preset.memory);
    for (const t of [this.rt, this.shipRT, this.edged]) t?.dispose(); this.rt = this.makeTarget(0); this.shipRT = this.makeTarget(this.preset.msaa); this.edged = null; this.vram.drop('edges');
    this.bg.setPreset(this.preset); this.assets.preset = this.preset; this.craft?.setPreset(this.preset);
    if (this.rocks.detail !== this.preset.rock) { this.near.remove(...this.rocks.meshes); this.rocks.dispose(); this.rocks = makeRocks(undefined, this.preset.rock); this.near.add(...this.rocks.meshes); }
    this.clean();
  }
  /** Everything that is drawn once and kept, and everything made for the present system. */
  private clean() { this.here.clear(); this.there.clear(); this.dropSky(true, true); this.dropSky(false, true); }
  private switching: Promise<void> = Promise.resolve();
  /** Prepares the shaders of another preset while the present one is still shown, then changes over. */
  setPreset(name: PresetName): Promise<void> {
    return (this.switching = this.switching.catch(() => {}).then(async () => { if (!(await this.shaders.use(PRESETS[name])) || this.lost) return; this.preparePreset(name); this.resize(this.canvas.clientWidth, this.canvas.clientHeight); }));
  }
  /** The context is gone together with everything that was in the memory of the graphics card. */
  drop() { this.lost = true; this.shaders.paused = true; this.bg.forget(); this.clean(); this.edged?.dispose(); this.edged = null; this.vram.drop('edges'); }
  /** The context is back. Textures and shapes return by themselves at the first use; shaders have to be built again. */
  async restore(name: PresetName, progress: (x: number) => void = () => {}) {
    // Three.js starts from its own defaults, and with an opaque background the ship would sit in a black frame.
    this.gl.setClearColor(0x000000, 0);
    this.shaders.reset(); this.lost = false; this.preparePreset(name); this.resize(this.canvas.clientWidth, this.canvas.clientHeight);
    await this.shaders.use(this.preset, progress);
  }
  setShip(look: ShipLook) {
    if ((this.coming ?? this.ship).is(look)) return;
    this.coming?.dispose(); this.coming = this.ship.is(look) ? null : makeShip(look);
  }
  private changeShip() {
    const next = this.coming; if (!next || !this.shaders.ready(next.group)) return;
    this.front.remove(this.ship.group); this.ship.dispose(); this.ship = next; this.coming = null; this.front.add(next.group);
  }
  /** What the preview shows instead of the present ship: a purchase or paint that is being tried on. */
  showing: ShipLook | null = null;
  /** Draws the chosen model, slowly turning, into a canvas of the menu. */
  renderPreview(out: HTMLCanvasElement, time: number) {
    const gl = this.gl, ratio = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(out.clientWidth * ratio), h = Math.round(out.clientHeight * ratio), c = this.canvas;
    if (this.lost || w < 8 || h < 8 || w > c.width || h > c.height || !this.shaders.ready(this.previewOut)) return;
    if (!this.previewShip?.is(this.showing ?? this.ship.look)) { if (this.previewShip) { this.previewScene.remove(this.previewShip.group); this.previewShip.dispose(); } this.previewShip = makeShip(this.showing ?? this.ship.look); this.previewScene.add(this.previewShip.group); }
    this.previewRT ??= new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.previewRT.setSize(w, h);
    const p = this.previewShip!, u = p.uniforms, a = time * 0.45, cam = this.previewCam, pix = SHARED.uPix.value;
    cam.aspect = w / h; cam.position.set(Math.sin(a) * 1.62, 0.62 + 0.35 * Math.sin(time * 0.21), Math.cos(a) * 1.62); cam.lookAt(0, 0, -0.03); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    // The shader measures distances from the origin, so the camera stays there and the ship moves.
    p.group.position.copy(cam.position).negate(); p.group.updateMatrixWorld(true);
    const eye = cam.position.clone(); cam.position.set(0, 0, 0); cam.updateMatrixWorld(true);
    setV(u.uSun, norm([0.6, 0.55, 0.55])); setV(u.uSunCol, [2.4, 2.3, 2.15]); setV(u.uFill, [0.10, 0.16, 0.30]); setV(u.uFillDir, norm([-0.7, -0.5, 0.2])); setV(u.uSkyCol, [0.07, 0.08, 0.10]); u.uPower.value = 0.45 + 0.1 * Math.sin(time * 1.3); p.puffs(0, 0); p.update(time);
    SHARED.uTime.value = time; SHARED.uPix.value = (2 * Math.tan((cam.fov * Math.PI) / 360)) / h;
    gl.setRenderTarget(this.previewRT); gl.clear(); gl.render(this.previewScene, cam);
    SHARED.uPix.value = pix; cam.position.copy(eye);
    this.previewMat.uniforms.uSrc.value = this.previewRT.texture;
    gl.setRenderTarget(null); gl.setViewport(0, 0, w / gl.getPixelRatio(), h / gl.getPixelRatio()); gl.render(this.previewOut, this.camera); gl.setViewport(0, 0, c.clientWidth, c.clientHeight);
    if (out.width !== w || out.height !== h) { out.width = w; out.height = h; }
    out.getContext('2d')?.drawImage(c, 0, c.height - h, w, h, 0, 0, w, h);
  }
  /** Renders one frame at the full resolution of the screen and returns it as a PNG. */
  async capture(draw: () => void): Promise<Blob> {
    const w = window.innerWidth, h = window.innerHeight;
    this.still = window.devicePixelRatio || 1; this.resize(w, h);
    let shot: Promise<Blob | null>;
    try { draw(); shot = new Promise((ok) => this.canvas.toBlob(ok, 'image/png')); } finally { this.still = 0; this.resize(w, h); }
    draw(); // the screen must not blink
    const b = await shot;
    if (!b) throw new Error('no picture');
    return b;
  }
  resize(cssW: number, cssH: number) {
    const ratio = this.still || Math.min(window.devicePixelRatio || 1, this.preset.canvasRatio) * this.probe;
    this.gl.setPixelRatio(ratio); this.gl.setSize(Math.max(1, cssW), Math.max(1, cssH), false);
    this.camera.aspect = Math.max(1, cssW) / Math.max(1, cssH);
    this.applyScale();
  }
  applyScale() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2), want = this.still || Math.min(this.preset.pixelRatio, ratio * Math.max(1, this.preset.pixelRatio / 2)) * this.scale * this.probe;
    this.w = Math.max(8, Math.round(this.canvas.clientWidth * want)); this.h = Math.max(8, Math.round(this.canvas.clientHeight * want));
    this.rt.setSize(this.w, this.h); this.edged?.setSize(this.w, this.h); this.bg.resize(this.w, this.h); this.bg.pixel = ((2 * Math.tan(Math.PI / 6)) / this.h) * this.scale * this.probe; this.post.resize(this.w, this.h);
    this.vram.hold('screen', targetBytes(this.w, this.h) + this.post.pixels * 8 + this.canvas.width * this.canvas.height * 12); if (this.edged) this.vram.hold('edges', targetBytes(this.w, this.h, this.edged.samples));
  }

  // ---- Skies for lensing ----
  /** Throws away the sky for lenses of this place or of the far side of a wormhole, unless it is in use. */
  private dropSky(far: boolean, always = false): boolean {
    const have = far ? this.skyFar : this.skyHere; if (!have || (!always && this.idle === 0)) return false;
    have.dispose(); this.vram.drop(far ? 'skyFar' : 'skyHere'); if (far) { this.skyFar = null; this.skyFarId = ''; this.here.skyFar = null; } else { this.skyHere = null; this.here.skyHere = null; } return true;
  }
  private newSky(v: Viewpoint, far: boolean, front?: Front): SkyCube {
    const side = this.vram.cube(this.preset.skyCube, !!front); this.vram.hold(far ? 'skyFar' : 'skyHere', cubeBytes(side, !!front)); return this.bg.skyCube(v, side, far, front);
  }
  private updateSkies(s: Scenery, v: Viewpoint, exit: string | null, dt: number) {
    const sys = s.system, hole = sys?.bodies.find((b) => b.hole);
    const worm = sys?.bodies.find((b) => b.type === 'wormhole' && (b.id === exit || len(sub3(systemKm(s.cat, s.loc, s.t), bodyPositions(sys, s.t).get(b.key)!)) < b.radius * 160));
    // A guest that bends light needs the sky as well.
    const bender = s.recs?.().some((r) => r.kind === 'aliens' && Math.abs(s.t - r.at) < 3200 && visitorPlan(r).kind === 'monolith');
    // What no lens needs goes away after a while.
    this.idle = hole || worm || bender || exit ? 0 : this.idle + dt; if (this.idle > 15) { this.dropSky(false); this.dropSky(true); }
    if ((hole || worm || bender) && sys && this.bg.stars.field?.gal === v.gal) {
      const key = `${sys.id}:${this.preset.skyCube}`;
      if (this.skyHereKey !== key || !this.skyHere) { this.dropSky(false, true); this.skyHere = this.newSky(v, false); this.skyHereKey = key; }
      this.skyHere.next();
    }
    if (worm && this.skyFarId !== worm.id) {
      const to = s.cat.wormholeExit(worm.id), o = to ? s.cat.system(to.split('#')[0]) : null;
      if (o && to) {
        this.dropSky(true, true); this.skyFarId = worm.id; s.cat.prepareExit(worm.id, to);
        // The mouth on the other side shows its star, planets and structures, not only the distant sky.
        const loc = { gal: o.gal, sys: o.id, body: to.split('#')[1], p: [0, 0, 0] as V3 }, view = { get t() { return s.t; }, loc, system: o, cat: s.cat };
        this.there.skip = to.split('#')[1]; this.there.clear();
        this.skyFar = this.newSky({ gal: o.gal, p: galaxyLy(s.cat, loc, s.t), u: universeLy(s.cat, loc, s.t), hide: (o.radius * 1.2) / KM_PER_LY }, true, {
          draw: (cam, size) => { this.there.height = size; this.there.aspect = 1; this.there.update(view, [0, 0, 0], SHARED.uTime.value); drawParts(this.gl, this.there.scene, cam, this.gl.getRenderTarget() as THREE.WebGLRenderTarget, split(this.there.load), this.gl.getActiveCubeFace()); }, settled: () => this.there.complete,
        });
      }
    }
    this.skyFar?.next();
    this.here.skyHere = this.skyHere?.ready && this.skyHereKey.startsWith(sys?.id ?? '-') ? this.skyHere.rt.texture : null;
    this.here.skyFar = this.skyFar?.ready ? this.skyFar.rt.texture : null; this.here.skyFarId = this.skyFarId;
  }
  /** Everything at the end of the tunnel is in place: sky, star, planets, structures, their textures. */
  exitReady(st: TunnelState): boolean { return this.exitShown === st.to && this.bg.hereReady(this.exitView!) && this.bg.calm(this.exitView!) && this.here.complete && !!this.skyFar?.ready && this.skyFarId === st.to; }
  private exitShown = ''; private exitView: Viewpoint | null = null;

  // ---- Frame ----
  render(sim: Sim, cam: CameraPose, dt: number, time: number, opt: { ship: boolean }) {
    if (this.lost) return;
    SHARED.uTime.value = time; this.changeShip();
    const c = this.camera;
    c.fov = cam.fov; c.updateProjectionMatrix(); c.position.set(0, 0, 0); c.quaternion.set(...cam.q); c.updateMatrixWorld(true);
    SHARED.uPix.value = (2 * Math.tan((cam.fov * Math.PI) / 360)) / this.h;
    const camKm = mul(cam.off, SHIP_KM);
    const gl = this.gl, st = sim.state, tunnel = st instanceof TunnelState ? st : null, at = tunnel ? tunnel.far : sim;
    const v: Viewpoint = { gal: at.loc.gal, p: at.loc.gal >= 0 ? galaxyLy(sim.cat, at.loc, at.t) : [0, 0, 0], u: universeLy(sim.cat, at.loc, at.t), hide: at.loc.sys ? (at.system!.radius * 1.2) / KM_PER_LY : 0 };
    this.bg.follow(v, at.loc.sys ? 0 : sim.speed / KM_PER_LY);
    this.updateSkies(at, v, tunnel?.to ?? null, dt);

    this.here.height = this.h; this.here.aspect = c.aspect; this.here.update(at, camKm, time); this.light = this.here.light;
    // Asteroids around the ship
    let rocks = at.rocks;
    const comet = at.system?.bodies.find((b) => b.type === 'comet' && !b.tail), huge = at.system?.byKey.get(COMET_KEY);
    if (comet && !rocks.length && len(at.relTo(at.cat.bodyObj(at.system!, comet))) < 1300) {
      rocks = [{ p: bodyPositions(at.system!, at.t).get(comet.key)!, r: comet.radius, seed: comet.seed, axis: [0.3, 0.9, 0.2], spin: 0.02 }];
    }
    const near = rocks.length > 0 && at.speed < ROCK_SPEED && this.shaders.ready(this.rocks.meshes[0]);
    this.near.visible = near;
    // In a tunnel only the docked cargo is seen, in the light of the tunnel.
    const crafts = this.placeThings(camKm, dt, time) && !tunnel;
    const target = this.canvasFor(near || !!huge || this.here.edges || (crafts && this.craft!.solid), dt);
    this.bg.render(c, target, v, this.h / 900, at.loc.sys ? 0 : sim.speed / KM_PER_LY);
    drawParts(gl, this.here.scene, c, target, split(this.here.load));
    if (near) {
      const u = this.rocks.mat.uniforms; setV(u.uSun, this.light.dir); setV(u.uSunCol, this.light.col); u.uFade.value = smooth(ROCK_SPEED, ROCK_SPEED * 0.4, at.speed);
      this.rocks.update(rocks, add(systemKm(sim.cat, at.loc, at.t), camKm), time);
      gl.clearDepth(); gl.render(this.near, c);
    }
    if (huge) {
      // The nucleus of a giant comet, drawn at a scale that suits the depth of the scene.
      const k = 40 / huge.radius, p = bodyPositions(at.system!, at.t).get(COMET_KEY)!, c0 = add(systemKm(sim.cat, at.loc, at.t), camKm), rel: V3 = [(p[0] - c0[0]) * k, (p[1] - c0[1]) * k, (p[2] - c0[2]) * k];
      if (40 / len(rel) / SHARED.uPix.value > 0.7 && this.shaders.ready(this.rocks.meshes[0])) {
        if (!this.giant) { this.giant = makeRocks(1, this.preset.rock < 14 ? 16 : 36); const w = this.giant.mat.uniforms; w.uFar.value = 1e6; w.uIce.value = 1; w.uTint.value.set(0.17, 0.15, 0.14); this.giantScene.add(...this.giant.meshes); }
        const u = this.giant.mat.uniforms; setV(u.uSun, norm(mul(p, -1))); setV(u.uSunCol, this.light.col); u.uFade.value = this.here.event.looks.get(COMET_KEY)?.gain ?? 1;
        this.giant.update([{ p: rel, r: 40, seed: 0, axis: [0.3, 0.9, 0.2], spin: 0.012 }], [0, 0, 0], time); gl.clearDepth(); gl.render(this.giantScene, c);
      }
    }
    if (crafts) { gl.clearDepth(); gl.render(this.craft!.scene, c); }
    if (tunnel) {
      // The walls lie over the place where the ship will come out; at the end nothing is left of them.
      this.exitShown = tunnel.to; this.exitView = v;
      this.seen = tunnel.time < 0.3 ? 0 : mix(this.seen, this.bg.hereReady(v) ? 1 : 0, damp(2.5, dt));
      const u = this.tunnelMat.uniforms, th = Math.tan((cam.fov * Math.PI) / 360), p = tunnel.progress, k = smooth(0.8, 1, p);
      u.uInvView.value.copy(c.matrixWorld); u.uTan.value.set(th * c.aspect, th); u.uP.value = p; u.uSeen.value = Math.max(this.seen, smooth(0.9, 0.97, p)); setV(u.uAxis, sim.dir);
      if (this.shaders.ready(this.tunnelQuad)) gl.render(this.tunnel, c); else gl.clear();
      const l = this.light; this.light = { dir: norm([0, 1, 2].map((i) => mix(sim.dir[i], l.dir[i], k)) as V3), col: [0, 1, 2].map((i) => mix([0.6, 0.9, 1.4][i], l.col[i], k)) as V3, pos: p > 0.8 ? l.pos : null };
    }
    this.renderShip(sim, at, cam, dt, opt.ship);
    this.effects(sim, at, dt);
    this.post.render(target);
    this.shaders.work();
  }
  /** Puts stations, ships and shots in their places. They are lit like the ship was a frame ago: shade and light of the nearest planet are the same. */
  private placeThings(cam: V3, dt: number, time: number): boolean {
    if (!this.things) { if (this.craft) { this.craft.carried.visible = false; this.craft.bounds = []; } return false; }
    const u = this.ship.uniforms, v = (x: THREE.Vector3): V3 => [x.x, x.y, x.z]; if (!this.craft) { this.craft = new CraftSet(this.shaders, this.preset, this.vram); this.front.add(this.craft.carried); }
    this.craft.update(this.things.list, this.things.flashes, { cam, sun: this.light.dir, sunCol: v(u.uSunCol.value), fill: v(u.uFill.value), fillDir: v(u.uFillDir.value), sky: v(u.uSkyCol.value), time, dt });
    return this.craft.scene.visible;
  }
  private canvasFor(edges: boolean, dt: number): THREE.WebGLRenderTarget {
    if (!edges || !this.preset.msaa) { this.plain += dt; if (this.edged && this.plain > 8) { this.edged.dispose(); this.edged = null; this.vram.drop('edges'); } return this.rt; }
    this.plain = 0; if (!this.edged) {
      // Every sample takes as much memory as the picture itself: where there is no room, there are fewer of them.
      let n = this.preset.msaa; while (n > 1 && !this.vram.room(targetBytes(this.w, this.h, n))) n /= 2; if (n < 2) return this.rt;
      this.edged = this.makeTarget(n); this.edged.setSize(this.w, this.h); this.vram.hold('edges', targetBytes(this.w, this.h, n));
    }
    return this.edged;
  }
  private renderShip(sim: Sim, at: Sim, cam: CameraPose, dt: number, visible: boolean) {
    const u = this.ship.uniforms, st = sim.state;
    // Shadow of the nearest planet and light reflected from it
    let shade = 1; const fill: V3 = [0, 0, 0]; let fd: V3 = [0, -1, 0];
    let best = 0;
    for (const k of at.contacts) {
      const D = len(k.rel), a = k.body.radius / D;
      if (k.body.star || k.body.hole || !this.light.pos || k.body.key === 'm0') continue;
      const to = mul(k.rel, -1 / D), c = dot(to, this.light.dir);
      if (c > 0) shade *= 1 - smooth(1.02, 0.96, (Math.sqrt(1 - c * c) * D) / k.body.radius);
      if (a > best) { best = a; fd = to; const f = clamp(a * a * 1.3) * (0.5 - 0.5 * c) * 0.55; const tint = k.body.planet?.tint ?? [0.6, 0.6, 0.6]; for (let i = 0; i < 3; i++) fill[i] = tint[i] * f * this.light.col[i]; }
    }
    // Glowing gas lights the hull from all sides.
    const gas = this.here.gas, G = this.light.pos ? gas.gas : 0, fl = 0.85 + 0.15 * Math.sin(SHARED.uTime.value * 7.3) * Math.sin(SHARED.uTime.value * 3.1);
    if (G > 0) for (let i = 0; i < 3; i++) fill[i] += [1.5, 0.72, 0.30][i] * G * (0.5 + gas.deep) * fl;
    setV(u.uSkyCol, [0.012 + 0.55 * G * fl, 0.014 + 0.24 * G * fl, 0.02 + 0.09 * G * fl]);
    setV(u.uSun, this.light.dir); setV(u.uSunCol, mul(this.light.col, shade)); setV(u.uFill, fill); setV(u.uFillDir, fd);
    const warp = st.id === 'warp' || (st.id === 'orbit' && !(st as unknown as { settled: boolean }).settled);
    const drive = st.id === 'orbit' ? 0.25 : clamp(Math.log10(1 + sim.speed / Math.max(sim.scale * 0.02, 1)) * 0.6, 0.04, 1);
    u.uPower.value = mix(u.uPower.value, warp ? 1 : drive, damp(2.5, dt)); u.uWarp.value = this.warpFx;
    const g = this.ship.group;
    this.ship.damage(this.hurt); 
    // Asked for as soon as somebody can be hurt, so that the first hit does not wait for it.
    this.ship.wounds.visible = !!(this.things || this.hurt) && this.shaders.ready(this.ship.wounds) && this.hurt > 0;
    g.visible = visible; this.ship.puffs(cam.hull?.left ?? 0, cam.hull?.right ?? 0); this.ship.update(SHARED.uTime.value);
    g.position.set(-cam.off[0], -cam.off[1], -cam.off[2]); g.quaternion.set(...qMul(cam.shipQ, qAxis([0, 0, 1], cam.hull?.bank ?? 0)));
    // Dust: the apparent speed is compressed, only the ratio to the surroundings matters.
    const rel = sim.speed / Math.max(sim.scale * 0.37, 1e-6), vis = st.id === 'tunnel' ? 0 : warp ? 26 + 60 * this.warpFx : 14 * Math.pow(clamp(rel, 0, 3), 0.6);
    this.flow = this.flow.map((x, i) => (((x + (sim.dir[i] * vis * dt) / 60) % 1) + 1) % 1) as V3;
    const d = this.dust.mat.uniforms; setV(d.uFlow, this.flow); setV(d.uDir, sim.dir); d.uLen.value = 0.05 + vis * 0.05 + this.warpFx * 9;
    this.dustA = mix(this.dustA, clamp(vis * 0.03, 0, 0.34), damp(st.id === 'tunnel' ? 30 : 2.5, dt)); d.uA.value = this.dustA * (1 + this.warpFx * 1.6); setV(d.uCol, warp ? [0.55, 0.75, 1.2] : [0.8, 0.82, 0.9]);
    this.dust.lines.visible = d.uA.value > 0.01;
    // Shields: seen from outside as a shell around the ship.
    const sh = sim.director.shield, x = this.shield.uniforms, G2 = this.shield.group; const hit = sim.director.spark, most = Math.max(sh.level, Math.min(0.9, hit.k * 1.4)); hit.k = hit.k < 0.01 ? 0 : hit.k * Math.exp(-dt * 3.2); G2.visible = visible && most > 0.004 && st.id !== 'tunnel' && this.shaders.ready(G2);
    if (G2.visible) {
      const shot = hit.k > sh.heat * sh.level; this.shield.fit(this.ship.look.type); x.uLevel.value = most; x.uHeat.value = shot ? hit.k * 0.75 : sh.heat; x.uHit.value = shot ? 1 : 0; x.uGlare.value = sh.glare; G2.position.copy(g.position); G2.quaternion.copy(g.quaternion);
      const from = shot ? hit.from : norm(sim.relToFrame('0')), q = g.quaternion.clone().invert(), l = new THREE.Vector3(...from).applyQuaternion(q); x.uFrom.value.copy(l.normalize());
    }
    if (this.dust.lines.visible) this.gl.render(this.dusty, this.camera);
    this.sharpShip(visible, dt);
  }
  /** Draws the ship into a picture of its own. Only the part of the screen it covers is computed. */
  private sharpShip(visible: boolean, dt: number) {
    const u = this.post.ship; u.uShipOn.value = visible ? 1 : 0; if (!visible) return;
    // Docked cargo belongs to the same picture and makes it larger.
    const load = this.craft; if (load?.bounds.length) { load.carried.position.copy(this.ship.group.position); load.carried.quaternion.copy(this.ship.group.quaternion); }
    const { gl, camera: c } = this, box = [...this.ship.reach(this.warpFx, this.shield.group.visible ? SHELLS[this.ship.look.type]?.size ?? null : null), ...(load?.bounds ?? [])], g = this.ship.group, th = Math.tan((c.fov * Math.PI) / 360), inv = c.quaternion.clone().invert(), p = new THREE.Vector3();
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
    for (const b of box) {
      p.set(b[0], b[1], b[2]).applyQuaternion(g.quaternion).add(g.position).applyQuaternion(inv);
      // Points beside or behind the camera push the edge of the picture out of the screen.
      const z = Math.max(-p.z, 0.03), x = 0.5 + p.x / z / (2 * th * c.aspect), y = 0.5 - p.y / z / (2 * th);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const ratio = this.still || Math.min(window.devicePixelRatio || 1, this.preset.shipRatio) * this.probe, W = Math.max(8, Math.round(this.canvas.clientWidth * ratio)), H = Math.max(8, Math.round(this.canvas.clientHeight * ratio)), pad = 6;
    const left = Math.max(0, Math.floor(clamp(x0) * W) - pad), top = Math.max(0, Math.floor(clamp(y0) * H) - pad), right = Math.min(W, Math.ceil(clamp(x1) * W) + pad), bottom = Math.min(H, Math.ceil(clamp(y1) * H) + pad);
    if (right - left < 2 * pad || bottom - top < 2 * pad) { u.uShipOn.value = 0; return; }
    // The picture grows at once and shrinks with a delay, in steps: a new size costs more than a few spare pixels.
    const step = (n: number, max: number) => Math.min(max, Math.ceil(n / 128) * 128), w = step(right - left, W), h = step(bottom - top, H), rt = this.shipRT;
    this.loose = w * h < rt.width * rt.height * 0.6 ? this.loose + dt : 0;
    if (w > rt.width || h > rt.height || rt.width > W || rt.height > H || this.loose > 1.5 || this.still) { const keep = this.loose <= 1.5 && !this.still; rt.setSize(Math.min(W, keep ? Math.max(w, rt.width) : w), Math.min(H, keep ? Math.max(h, rt.height) : h)); this.loose = 0; this.vram.hold('ship', targetBytes(rt.width, rt.height, rt.samples)); }
    const x = Math.min(left, W - rt.width), y = Math.min(top, H - rt.height), pix = SHARED.uPix.value;
    c.setViewOffset(W, H, x, y, rt.width, rt.height); SHARED.uPix.value = (2 * th) / H;
    gl.setRenderTarget(rt); gl.clear(); gl.render(this.front, c);
    c.clearViewOffset(); SHARED.uPix.value = pix;
    u.uShip.value = rt.texture; u.uShipRect.value.set(x / W, 1 - (y + rt.height) / H, rt.width / W, rt.height / H);
  }
  private effects(sim: Sim, at: Sim, dt: number) {
    const st = sim.state, warping = st.id === 'warp' || (st.id === 'orbit' && !(st as unknown as { settled: boolean }).settled);
    const rel = sim.speed / Math.max(sim.scale * 0.37, 1e-6);
    const want = st instanceof TunnelState ? 0.35 * smooth(0.95, 0.6, st.progress) : warping ? clamp(0.12 + Math.log10(1 + sim.speed / Math.max(3e4, sim.scale * 0.05)) * 0.42) : clamp((rel - 2.5) * 0.02, 0, 0.15) + 0.10 * sim.skim;
    this.warpFx = mix(this.warpFx, want, damp(1.6, dt));
    // The eye adapts to a star that fills the view.
    let glare = 0;
    const f = norm(qRot([this.camera.quaternion.x, this.camera.quaternion.y, this.camera.quaternion.z, this.camera.quaternion.w], [0, 0, -1]));
    for (const k of at.contacts) if (k.body.star) { const D = len(k.rel), a = Math.min(1, k.body.radius / D); glare = Math.max(glare, smooth(0.05, 0.5, a) * (0.45 + 0.55 * smooth(-0.2, 0.8, -dot(f, k.rel) / D))); }
    const guard = sim.director.shield.glare;
    this.exposure = mix(this.exposure, 1.12 / (1 + 1.5 * glare + 2.4 * guard), damp(guard > 0.1 ? 6 : 1.5, dt));
    const u = this.post.final.uniforms; u.uWarp.value = this.warpFx; u.uExposure.value = this.exposure; u.uFade.value = this.fade;
    const p = this.project(sim.dir); u.uFocus.value.set(p.front ? clamp(p.x, 0.1, 0.9) : 0.5, p.front ? clamp(1 - p.y, 0.1, 0.9) : 0.5);
  }
  get warpAmount() { return this.warpFx; }
  /** Screen position (0..1, Y down) of a direction in world axes. */
  project(d: readonly number[]): { x: number; y: number; front: boolean } {
    const v = new THREE.Vector3(d[0], d[1], d[2]).applyQuaternion(this.camera.quaternion.clone().invert()), th = Math.tan((this.camera.fov * Math.PI) / 360);
    const z = -v.z, k = 1 / Math.max(Math.abs(z), 1e-12);
    return { x: 0.5 + (v.x * k) / (2 * th * this.camera.aspect), y: 0.5 - (v.y * k) / (2 * th), front: z > 0 };
  }
  /** Prepares things that will be needed at the destination. */
  preload(o: Obj | null) {
    if (!o) return;
    this.bg.preload(o.gal);
    if (o.body?.planet) this.assets.surface(o.body, 5);
    this.shaders.want(o.body ? kindsOf(o.body) : o.dso ? [nebulaKind(o.dso)] : ['galaxy']);
  }
  get size() { return { w: this.w, h: this.h }; }
}

const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
