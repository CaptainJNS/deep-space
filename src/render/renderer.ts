import * as THREE from 'three';
import { add, clamp, damp, dot, len, mix, mul, norm, qAxis, qConj, qMul, qRot, smooth, sub, type Quat, type V3 } from '../core/math';
import { cometMaterial, makeBelt, makeRocks, TAIL_KM } from '../bodies/small';
import { nebulaMaterial } from '../bodies/deep';
import { holeMaterial, wormholeMaterial } from '../bodies/hole';
import { makeSwarm, MEGA_KINDS, megaMaterial } from '../bodies/mega';
import { planetMaterial } from '../bodies/planet';
import { starMaterial } from '../bodies/star';
import type { Sim } from '../flight/sim';
import { TunnelState } from '../flight/states';
import { galaxyLy, systemKm, universeLy } from '../space/frames';
import { KM_PER_AU, KM_PER_LY } from '../space/units';
import { BEAM, diskAt } from '../universe/shapes';
import { beltDistance, bodyPositions, bodyRotation, generateSystem } from '../universe/system';
import { realDsoList, realStarList } from '../universe/stars';
import { ROCK_SPEED } from '../universe/rocks';
import type { Body, Dso, Obj, System } from '../universe/types';
import { starColor } from '../worker/jobs';
import type { Pool } from '../worker/pool';
import { Background, SkyCube, type Viewpoint } from './background';
import { boxMesh, COMMON, quadMaterial, quadMesh, SHARED } from './glsl';
import { Post, TUNNEL_FRAG } from './post';
import { PRESETS, type Preset, type PresetName } from './presets';
import { makeDust, makeShip, SHIP_KM } from './ship';
import type { ShipId } from './ships';

export interface CameraPose { q: Quat; /** Camera position relative to the ship, ship lengths. */ off: V3; /** Ship orientation shown on screen. */ shipQ: Quat; fov: number; /** Banking and side thrusters. */ hull?: { bank: number; left: number; right: number } }
interface BodyView { body: Body; mesh: THREE.Object3D; mat: THREE.ShaderMaterial; update?: (t: number) => void; full?: boolean }
const MAX_FLARES = 96;

const setV = (u: THREE.IUniform, a: readonly number[], k = 1) => (u.value as THREE.Vector3).set(a[0] * k, a[1] * k, a[2] * k);

export class SpaceRenderer {
  readonly gl: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.002, 20000);
  readonly post: Post;
  readonly bg: Background;
  preset: Preset; presetName: PresetName;
  /** Dynamic resolution factor, 0..1. */
  scale = 1;
  dynamic = true;
  private rt: THREE.WebGLRenderTarget;
  private w = 1; private h = 1;
  private bodies = new THREE.Scene(); private near = new THREE.Scene(); private front = new THREE.Scene(); private tunnel = new THREE.Scene();
  private views = new Map<string, BodyView>();
  private viewSys: string | null = null;
  private flares: ReturnType<typeof makeFlares>;
  private rocks = makeRocks();
  private ship: ReturnType<typeof makeShip>;
  private previewShip: ReturnType<typeof makeShip> | null = null; private previewRT: THREE.WebGLRenderTarget | null = null; private previewScene = new THREE.Scene(); private previewCam = new THREE.PerspectiveCamera(26, 1, 0.05, 20); private previewOut = new THREE.Scene(); private previewMat: THREE.ShaderMaterial;
  /** While a picture is taken: pixel ratio of the screen instead of the preset's. */
  private still = 0;
  private dust = makeDust();
  private maps = new Map<string, { tex: THREE.CubeTexture; size: number }>();
  private pendingMaps = new Set<string>();
  private skyHere: SkyCube | null = null; private skyFar: SkyCube | null = null; private skyFarId = '';
  private skyHereKey = '';
  private blackCube: THREE.CubeTexture;
  private tunnelMat: THREE.ShaderMaterial;
  private warm: THREE.ShaderMaterial[] = [];
  private exposure = 1; private warpFx = 0; private flow: V3 = [0, 0, 0];
  fade = 0;
  /** Star the current system is lit by. */
  light: { dir: V3; col: V3; pos: V3 | null } = { dir: [0.4, 0.5, 0.7], col: [0.3, 0.32, 0.36], pos: null };

  constructor(readonly canvas: HTMLCanvasElement, private pool: Pool, preset: PresetName, ship: ShipId) {
    this.ship = makeShip(ship);
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: true });
    this.gl.autoClear = false; this.gl.setClearColor(0x000000, 0);
    this.gl.toneMapping = THREE.NoToneMapping;
    this.presetName = preset; this.preset = PRESETS[preset];
    this.rt = this.makeTarget();
    this.bg = new Background(this.gl, pool, this.preset);
    this.post = new Post(this.gl);
    this.flares = makeFlares();
    this.bodies.add(this.flares.mesh);
    this.rocks.meshes.forEach((m) => this.near.add(m));
    this.front.add(this.ship.group, this.dust.lines);
    this.previewMat = quadMaterial('uniform sampler2D uSrc; void main() { vec3 x = texture2D(uSrc, vUv).rgb * 1.15; x = sat((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)); gl_FragColor = vec4(pow(x + vec3(0.0012, 0.0016, 0.003), vec3(1.0 / 2.2)), 1.0); }', { uSrc: { value: null } });
    this.previewOut.add(quadMesh(this.previewMat));
    const px = () => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); t.needsUpdate = true; return t; };
    this.blackCube = new THREE.CubeTexture([px(), px(), px(), px(), px(), px()] as never); this.blackCube.needsUpdate = true;
    this.tunnelMat = quadMaterial(TUNNEL_FRAG, { uInvView: { value: new THREE.Matrix4() }, uTan: { value: new THREE.Vector2(1, 1) }, uP: { value: 0 }, uFar: { value: this.blackCube }, uFarOn: { value: 0 }, uAxis: { value: new THREE.Vector3(0, 0, -1) } });
    this.tunnel.add(quadMesh(this.tunnelMat));
  }
  private makeTarget() {
    return new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.preset.msaa, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  }

  async init(progress: (x: number) => void) {
    const n = await this.pool.run<'noise'>({ kind: 'noise', size: 64 });
    const t = new THREE.Data3DTexture(n.data as Uint16Array<ArrayBuffer>, n.size, n.size, n.size);
    t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    SHARED.uNoise.value = t;
    progress(0.25);
    await this.compile((x) => progress(0.25 + 0.75 * x));
  }
  /** Compiles every shader in advance, so that nothing stalls when an object appears for the first time. */
  private async compile(progress: (x: number) => void) {
    this.warm.forEach((m) => m.dispose());
    const scene = new THREE.Scene(), q = this.pq, sol = generateSystem(0, realStarList()[0]);
    const mats: THREE.ShaderMaterial[] = [];
    const star = (type: Body['type'], extra: Partial<Body> = {}): Body => ({ ...sol.bodies[0], type, star: { temp: 5000, lum: 1, type }, ...extra });
    for (const k of ['1', '3', '5', '5.1']) mats.push(planetMaterial(sol.byKey.get(k)!, q));
    mats.push(starMaterial(sol.bodies[0], q.quality), starMaterial(star('pulsar'), q.quality), wormholeMaterial(), cometMaterial());
    mats.push(holeMaterial(star('blackHole', { hole: { disk: true, rs: 1, diskIn: 3, diskOut: 13, jet: false } }), this.preset.holeSteps));
    for (const type of MEGA_KINDS) mats.push(megaMaterial(star(type)));
    const dso = realDsoList();
    for (const d of [dso[0], dso[1], dso[5], dso[7], dso[9]]) mats.push(nebulaMaterial(d as Dso, this.preset.volSteps));
    this.warm = mats;
    const list: THREE.Object3D[] = mats.map((m) => boxMesh(m));
    const swarm = makeSwarm(star('swarm')); const belt = makeBelt(sol.byKey.get('b0')!, 4);
    this.warm.push(swarm.mat, belt.mat); list.push(swarm.mesh, belt.mesh);
    for (let i = 0; i < list.length; i++) {
      scene.clear(); scene.add(list[i]);
      this.gl.setRenderTarget(this.rt);
      await this.gl.compileAsync(scene, this.camera);
      progress((i + 1) / (list.length + 2));
    }
    for (const s of [...this.bg.scenes, this.bodies, this.near, this.front, this.tunnel]) await this.gl.compileAsync(s, this.camera);
    this.gl.setRenderTarget(null);
    progress(1);
  }
  private get pq() { return { octaves: this.preset.octaves, atm: this.preset.atm, quality: this.preset.planetQ }; }

  /** Chooses the preset before the shaders are compiled for the first time. */
  preparePreset(name: PresetName) {
    this.presetName = name; this.preset = PRESETS[name]; this.scale = 1;
    this.rt.dispose(); this.rt = this.makeTarget();
    this.bg.setPreset(this.preset);
    this.clearViews(); this.skyHere?.dispose(); this.skyHere = null; this.skyFar?.dispose(); this.skyFar = null; this.skyFarId = '';
  }
  async setPreset(name: PresetName) {
    this.preparePreset(name);
    this.resize(this.canvas.clientWidth, this.canvas.clientHeight);
    await this.compile(() => {});
  }
  setShip(id: ShipId) {
    if (this.ship.id === id) return;
    this.front.remove(this.ship.group); this.ship.dispose();
    this.ship = makeShip(id); this.front.add(this.ship.group);
  }
  /** Draws the chosen model, slowly turning, into a canvas of the menu. */
  renderPreview(out: HTMLCanvasElement, time: number) {
    const gl = this.gl, ratio = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(out.clientWidth * ratio), h = Math.round(out.clientHeight * ratio), c = this.canvas;
    if (w < 8 || h < 8 || w > c.width || h > c.height) return;
    if (this.previewShip?.id !== this.ship.id) { if (this.previewShip) { this.previewScene.remove(this.previewShip.group); this.previewShip.dispose(); } this.previewShip = makeShip(this.ship.id); this.previewScene.add(this.previewShip.group); }
    this.previewRT ??= new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.previewRT.setSize(w, h);
    const p = this.previewShip!, u = p.uniforms, a = time * 0.45, cam = this.previewCam, pix = SHARED.uPix.value;
    cam.aspect = w / h; cam.position.set(Math.sin(a) * 1.62, 0.62 + 0.35 * Math.sin(time * 0.21), Math.cos(a) * 1.62); cam.lookAt(0, 0, -0.03); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    // The shader measures distances from the origin, so the camera stays there and the ship moves.
    p.group.position.copy(cam.position).negate(); p.group.updateMatrixWorld(true);
    const eye = cam.position.clone(); cam.position.set(0, 0, 0); cam.updateMatrixWorld(true);
    setV(u.uSun, norm([0.6, 0.55, 0.55])); setV(u.uSunCol, [2.4, 2.3, 2.15]); setV(u.uFill, [0.10, 0.16, 0.30]); setV(u.uFillDir, norm([-0.7, -0.5, 0.2])); setV(u.uSkyCol, [0.07, 0.08, 0.10]); u.uPower.value = 0.45 + 0.1 * Math.sin(time * 1.3); p.puffs(0, 0);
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
    const ratio = this.still || Math.min(window.devicePixelRatio || 1, 2);
    this.gl.setPixelRatio(ratio); this.gl.setSize(Math.max(1, cssW), Math.max(1, cssH), false);
    this.camera.aspect = Math.max(1, cssW) / Math.max(1, cssH);
    this.applyScale();
  }
  applyScale() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2), want = this.still || Math.min(this.preset.pixelRatio, ratio * Math.max(1, this.preset.pixelRatio / 2)) * this.scale;
    this.w = Math.max(8, Math.round(this.canvas.clientWidth * want)); this.h = Math.max(8, Math.round(this.canvas.clientHeight * want));
    this.rt.setSize(this.w, this.h); this.bg.resize(this.w, this.h); this.post.resize(this.w, this.h);
  }

  // ---- Bodies ----
  private clearViews() {
    for (const v of this.views.values()) { this.bodies.remove(v.mesh); v.mat.dispose(); if (v.body.belt || v.body.type === 'swarm') (v.mesh as THREE.Mesh).geometry.dispose(); }
    this.views.clear(); this.viewSys = null;
  }
  private viewFor(b: Body): BodyView {
    let v = this.views.get(b.key);
    if (v) return v;
    if (b.belt) { const x = makeBelt(b, this.preset.belt); v = { body: b, mesh: x.mesh, mat: x.mat }; }
    else if (b.type === 'swarm') { const x = makeSwarm(b); x.mesh.onBeforeRender = () => this.gl.clearDepth(); v = { body: b, mesh: x.mesh, mat: x.mat, update: x.update }; }
    else {
      const mat = b.planet ? planetMaterial(b, this.pq) : b.star ? starMaterial(b, this.preset.planetQ) : b.hole ? holeMaterial(b, this.preset.holeSteps) : b.type === 'wormhole' ? wormholeMaterial() : b.type === 'comet' ? cometMaterial() : megaMaterial(b);
      v = { body: b, mesh: boxMesh(mat), mat };
    }
    this.views.set(b.key, v); this.bodies.add(v.mesh);
    return v;
  }
  private surface(b: Body, px: number): { tex: THREE.CubeTexture; size: number } | null {
    const p = b.planet!, have = this.maps.get(b.id), giant = p.kind === 'gasGiant' || p.kind === 'iceGiant';
    if (giant) return null;
    // Bodies without air are seen in full detail, so up close they get a finer map.
    const want = px > 26 ? (px > 170 && !p.atm ? Math.min(512, this.preset.planetMap * 2) : this.preset.planetMap) : 64;
    if ((!have || have.size < want) && !this.pendingMaps.has(b.id) && this.pendingMaps.size < 3) {
      this.pendingMaps.add(b.id);
      const size = have ? want : 64;
      void this.pool.run<'planet'>({ kind: 'planet', params: p, size }).then((r) => {
        this.pendingMaps.delete(b.id);
        const faces = r.faces.map((f) => { const d = new THREE.DataTexture(f as Uint16Array<ArrayBuffer>, r.size, r.size, THREE.RGFormat, THREE.HalfFloatType); d.needsUpdate = true; return d; });
        const tex = new THREE.CubeTexture(faces as never);
        tex.format = THREE.RGFormat; tex.type = THREE.HalfFloatType; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true; tex.flipY = false; tex.needsUpdate = true;
        this.maps.get(b.id)?.tex.dispose(); this.maps.delete(b.id); this.maps.set(b.id, { tex, size: r.size });
        if (this.maps.size > 26) { const k = this.maps.keys().next().value as string; this.maps.get(k)!.tex.dispose(); this.maps.delete(k); }
      }, () => this.pendingMaps.delete(b.id));
    }
    return have ?? null;
  }
  /** The ship's place in an accretion disk. */
  private gas = { gas: 0, deep: 0 }; private gasNear = 0;
  private updateGas(sim: Sim) {
    const c = sim.contacts.find((x) => x.body.hole?.disk);
    if (!c) { this.gas = { gas: 0, deep: 0 }; this.gasNear = 0; return; }
    this.gas = diskAt(c.body, c.rel, sim.t);
    // The volumetric gas fades in before the ship touches the disk.
    const h = c.body.hole!, p = qRot(qConj(bodyRotation(c.body, sim.t)), c.rel), r = Math.hypot(p[0], p[2]) / h.rs, y = Math.abs(p[1]) / h.rs;
    this.gasNear = smooth(h.diskOut + 5, h.diskOut + 1.5, r) * smooth(5.5, 2.5, y);
  }
  private lightSource(sys: System): Body {
    const main = sys.bodies[0];
    if (main.star) return main;
    return sys.bodies.find((b) => b.star) ?? main;
  }

  private worldTime = 0;
  private updateBodies(sim: Sim, cam: V3, time: number): void {
    this.worldTime = sim.t;
    const sys = sim.system;
    this.flares.begin();
    if (!sys) { if (this.viewSys) this.clearViews(); this.light = { dir: norm([0.45, 0.5, 0.75]), col: [0.34, 0.37, 0.44], pos: null }; this.flares.end(); return; }
    if (this.viewSys !== sys.id) { this.clearViews(); this.viewSys = sys.id; }
    const t = sim.t, pos = bodyPositions(sys, t), own = sim.loc.body ? pos.get(sim.loc.body)! : null, me = systemKm(sim.cat, sim.loc, t);
    const relOf = (key: string): V3 => { const p = pos.get(key)!; return sub(key === sim.loc.body ? mul(sim.loc.p, -1) : own ? sub(sub(p, own), sim.loc.p) : sub(p, me), cam); };
    const pix = SHARED.uPix.value;

    const src = this.lightSource(sys), sRel = relOf(src.key), sDist = len(sRel);
    const temp = src.star?.temp ?? 5200, lum = Math.max(src.star?.lum ?? (src.hole?.disk ? 3 : 0.02), 0.0003);
    const c0 = src.star ? starColor(src.star.type === 'pulsar' || src.star.type === 'neutron' ? 15000 : temp) : ([1, 0.72, 0.45] as V3);
    const col0 = mul([mix(c0[0], 1, 0.35), mix(c0[1], 1, 0.35), mix(c0[2], 1, 0.35)], 1);
    const bright = (dKm: number) => { const au = Math.max((dKm * 10) / KM_PER_AU, 0.01); return clamp(1.75 * Math.pow(lum / (au * au), 0.10), 0.7, 2.8); };
    this.light = { dir: norm(sRel), col: mul(col0, bright(sDist)), pos: sRel };

    const order = sys.bodies.map((b) => ({ b, rel: relOf(b.key), d: 0, veiled: false }));
    for (const o of order) o.d = o.b.belt ? 1e30 : len(o.rel) + (o.b.key === 'm0' && !o.b.orbit ? -o.b.radius * 0.001 : 0);
    order.sort((a, b) => b.d - a.d);
    // From inside the lens of a black hole its picture covers the whole sky, so distant bodies come after it.
    const lens = order.find((o) => o.b.hole);
    const within = !!lens && lens.d < lens.b.radius * 38;
    if (within) {
      order.splice(order.indexOf(lens), 1); order.unshift(lens);
      const q = qConj(bodyRotation(lens.b, t)), from = qRot(q, mul(lens.rel, -1)), h = lens.b.hole!;
      for (const o of order) {
        if (o === lens || o.b.belt) continue;
        const to = qRot(q, norm(o.rel)), k = -from[1] / (Math.abs(to[1]) < 1e-6 ? 1e-6 : to[1]), hit = Math.hypot(from[0] + to[0] * k, from[2] + to[2] * k) / h.rs;
        const behind = dot(norm(o.rel), norm(lens.rel)) > Math.cos(Math.min(1.4, 3.2 * lens.b.radius / lens.d));
        if (behind || (h.disk && k > 0 && hit > h.diskIn && hit < h.diskOut)) o.veiled = true;
      }
    }
    const used = new Set<string>();
    let n = 10;
    for (const { b, rel, d, veiled } of order) {
      if (veiled) continue;
      const R = b.radius, px = R / Math.max(d, R * 1e-3) / pix;
      if (b.belt) {
        const v = this.viewFor(b); used.add(b.key);
        const inside = beltDistance(b, me) === 0;
        v.mesh.renderOrder = 1; setV(v.mat.uniforms.uCentre, rel, 1 / R);
        (v.mat.uniforms.uRot3.value as THREE.Matrix3).setFromMatrix4(quatMat(b.axis));
        const far = len(rel) / R;
        v.mat.uniforms.uSize.value = clamp(1.6 * (this.h / 900), 1.1, 3); v.mat.uniforms.uGain.value = (inside ? 0.10 : 0.12) * clamp(bright(R) / 2.5, 0.4, 1.4) * smooth(60, 8, far);
        v.mesh.visible = far < 60;
        continue;
      }
      if (b.star || b.hole) this.starFlare(b, rel, d, px);
      else if (px < 2.5 && b.type !== 'comet') {
        const toL = norm(sub(sRel, rel)), phase = 0.5 - 0.5 * dot(norm(rel), mul(toL, -1)) * -1;
        const tint = b.planet?.tint ?? ([0.8, 0.85, 1] as V3);
        const amp = b.type === 'wormhole' ? 0.35 + 0.25 * Math.sin(time * 1.7) : 0.35;
        const k = clamp(px * 0.9, b.parent && !b.hidden ? 0.05 : 0.14, 1) * (0.25 + 0.75 * phase) * smooth(2.5, 1.2, px) * bright(1.5e7) * amp;
        this.flares.add(rel, [mix(tint[0], 1, 0.3) * k, mix(tint[1], 1, 0.3) * k, mix(tint[2], 1, 0.3) * k], (2.2 + 1.6 * Math.min(px, 1)) * (this.h / 900), n);
      }
      const span = b.type === 'comet' ? TAIL_KM / R : b.hole ? 40 : b.star && (b.type === 'neutron' || b.type === 'pulsar') ? 12 : b.ring ? 2 : 1;
      if (px * span < 1) continue;
      const v = this.viewFor(b), u = v.mat.uniforms; used.add(b.key);
      v.mesh.visible = true; v.mesh.renderOrder = n += 2;
      if (b.type === 'swarm') {
        v.update!(t); setV(u.uCentre, rel, 1 / R);
        const s = sys.bodies[0]; u.uStarR.value = s.radius / R; setV(u.uStarCol, starColor(s.star?.temp ?? 5000));
        continue;
      }
      const unit = b.type === 'comet' ? TAIL_KM : R;
      v.mesh.position.set(rel[0] / unit, rel[1] / unit, rel[2] / unit); setV(u.uCam, rel, -1 / unit);
      const toLight = b.key === src.key ? this.light.dir : norm(sub(sRel, rel));
      if (b.type === 'comet') {
        const vel = bodyPositions(sys, t + 4000).get(b.key)!, p0 = pos.get(b.key)!;
        setV(u.uTail, mul(toLight, -1)); setV(u.uTrail, norm(sub(p0, vel)));
        setV(u.uCentre, mul(toLight, -0.5)); const au = (len(sub(sRel, rel)) * 10) / KM_PER_AU;
        u.uActive.value = clamp(1.6 / Math.pow(Math.max(au, 0.5), 0.8), 0.22, 1.5);
        continue;
      }
      const rotQ = bodyRotation(b, t);
      if (u.uRot) (u.uRot.value as THREE.Matrix3).setFromMatrix4(quatMat(qConj(rotQ)));
      if (b.planet) {
        const map = px > 2 ? this.surface(b, px) : null;
        if (map) { u.uMap.value = map.tex; u.uMapSize.value = map.size; } else if (!u.uMap.value) u.uMap.value = this.blackCube;
        u.uMapOn.value = map ? 1 : 0;
        setV(u.uSun, toLight); setV(u.uSunCol, mul(col0, bright(len(sub(sRel, rel)))));
        if (b.ring) setV(u.uRingN, qRot(b.axis, [0, 1, 0]));
        const parent = b.parent ? sys.byKey.get(b.parent) : null;
        if (parent) {
          const pr = sub(relOf(parent.key), rel), pd = len(pr), k = 0.35 * Math.min(1, (parent.radius / pd) ** 2 * 6) * (0.5 - 0.5 * dot(norm(pr), toLight));
          setV(u.uFillDir, norm(pr)); setV(u.uFill, mul(parent.planet?.tint ?? [1, 1, 1], k));
        }
      } else if (b.type === 'pulsar' || b.type === 'neutron') {
        setV(u.uMag, qRot(rotQ, BEAM));
      } else if (b.hole) {
        // Until the sky for the lens is ready, the plain background shows through.
        u.uSky.value = this.skyHere?.ready ? this.skyHere.rt.texture : this.blackCube; u.uSkyOn.value = this.skyHere?.ready ? 1 : 0;
        const k = this.gas.gas; u.uInside.value = this.gasNear;
        if (k > 0) this.light = { ...this.light, col: mul(this.light.col, 1 + 0.6 * this.gas.deep * k) };
      } else if (b.type === 'wormhole') {
        u.uSky.value = this.skyHere?.ready ? this.skyHere.rt.texture : this.blackCube;
        u.uFar.value = this.skyFar?.ready && this.skyFarId === b.id ? this.skyFar.rt.texture : this.blackCube; u.uFarOn.value = 1;
      } else if (b.key === 'm0') {
        const s = sys.bodies[0]; setV(u.uLightPos, sub(sRel, rel), 1 / R); setV(u.uLightCol, mul(col0, bright(len(sub(sRel, rel)) || sDist)));
        setV(u.uStarCol, starColor(s.star?.temp ?? 5000)); u.uStarR.value = b.orbit ? 0 : s.radius / R;
      }
    }
    for (const [k, v] of this.views) if (!used.has(k)) v.mesh.visible = false;
    this.flares.end();
  }
  private starFlare(b: Body, rel: V3, d: number, px: number) {
    const s = b.star;
    if (!s && !b.hole!.disk) return;
    const ly = d / KM_PER_LY, lum = s ? Math.max(s.lum, 0.0004) : b.hole!.jet ? 1e9 : 20, f = Math.pow((lum / (ly * ly)) * 3000, 0.45) * 0.115;
    const c = s ? starColor(s.type === 'pulsar' || s.type === 'neutron' ? 20000 : s.temp) : ([1, 0.75, 0.5] as V3), k = Math.min(f, 14) * smooth(70, 4, px);
    if (k < 0.004) return;
    if (s?.type === 'pulsar') {
      // The beam sweeps past the ship.
      const a = Math.abs(dot(qRot(bodyRotation(b, this.worldTime), BEAM), norm(rel)));
      const p = 0.55 + 2.2 * Math.pow(a, 14); c[0] *= p; c[1] *= p; c[2] *= p;
    }
    const size = (1.45 + 1.25 * Math.log2(1 + Math.min(f, 3e4) * 2.2)) * (this.h / 900) * (1 + smooth(12, 200, f) * 1.6);
    const m = (c[0] + c[1] + c[2]) / 3;
    this.flares.add(rel, [mix(c[0], m, 0.2) * k, mix(c[1], m, 0.2) * k, mix(c[2], m, 0.2) * k], size, 0, true);
  }

  // ---- Skies for lensing ----
  private updateSkies(sim: Sim, v: Viewpoint) {
    const sys = sim.system, st = sim.state;
    const hole = sys?.bodies.find((b) => b.hole), worm = st instanceof TunnelState ? sim.cat.resolve(st.from)?.body : sys?.bodies.find((b) => b.type === 'wormhole' && len(sim.relTo(sim.cat.bodyObj(sys, b))) < b.radius * 160);
    if ((hole || worm) && sys && this.bg.stars.field?.gal === v.gal) {
      const key = `${sys.id}:${this.preset.skyCube}`;
      if (this.skyHereKey !== key || !this.skyHere) { this.skyHere?.dispose(); this.skyHere = this.bg.skyCube(v, this.preset.skyCube, false); this.skyHereKey = key; }
      this.skyHere.next();
    }
    if (worm && this.skyFarId !== worm.id) {
      const to = sim.cat.wormholeExit(worm.id), o = to ? sim.cat.system(to.split('#')[0]) : null;
      if (o) {
        this.skyFar?.dispose(); this.skyFarId = worm.id;
        const l = { gal: o.gal, sys: o.id, body: null, p: [0, 0, 0] as V3 };
        this.skyFar = this.bg.skyCube({ gal: o.gal, p: o.pos, u: universeLy(sim.cat, l, sim.t), hide: 0.06 }, this.preset.skyCube, true);
      }
    }
    this.skyFar?.next();
  }

  // ---- Frame ----
  render(sim: Sim, cam: CameraPose, dt: number, time: number, opt: { ship: boolean }) {
    SHARED.uTime.value = time;
    const c = this.camera;
    c.fov = cam.fov; c.updateProjectionMatrix(); c.position.set(0, 0, 0); c.quaternion.set(...cam.q); c.updateMatrixWorld(true);
    SHARED.uPix.value = (2 * Math.tan((cam.fov * Math.PI) / 360)) / this.h;
    const camKm = mul(cam.off, SHIP_KM);
    const v: Viewpoint = { gal: sim.loc.gal, p: sim.loc.gal >= 0 ? galaxyLy(sim.cat, sim.loc, sim.t) : [0, 0, 0], u: universeLy(sim.cat, sim.loc, sim.t), hide: sim.loc.sys ? (sim.system!.radius * 1.2) / KM_PER_LY : 0 };
    const speedLy = sim.speed / KM_PER_LY;
    if (sim.state.id !== 'tunnel') this.bg.follow(v, sim.loc.sys ? 0 : speedLy);
    this.updateSkies(sim, v);
    const gl = this.gl, st = sim.state;

    if (st instanceof TunnelState) {
      const u = this.tunnelMat.uniforms, th = Math.tan((cam.fov * Math.PI) / 360);
      u.uInvView.value.copy(c.matrixWorld); u.uTan.value.set(th * c.aspect, th); u.uP.value = st.progress; setV(u.uAxis, sim.dir);
      const ok = this.skyFar?.ready && this.skyFarId === st.from; u.uFar.value = ok ? this.skyFar!.rt.texture : this.blackCube; u.uFarOn.value = ok ? 1 : 0;
      gl.setRenderTarget(this.rt); gl.clear(); gl.render(this.tunnel, c);
      this.light = { dir: sim.dir, col: [0.6, 0.9, 1.4], pos: null };
    } else {
      this.bg.render(c, this.rt, v, this.h / 900);
      this.updateGas(sim);
      this.updateBodies(sim, camKm, time);
      gl.render(this.bodies, c);
      // Asteroids around the ship
      let rocks = sim.rocks;
      const comet = sim.system?.bodies.find((b) => b.type === 'comet');
      if (comet && !rocks.length && len(sim.relTo(sim.cat.bodyObj(sim.system!, comet))) < 1300) {
        rocks = [{ p: bodyPositions(sim.system!, sim.t).get(comet.key)!, r: comet.radius, seed: comet.seed, axis: [0.3, 0.9, 0.2], spin: 0.02 }];
      }
      const near = rocks.length > 0 && sim.speed < ROCK_SPEED;
      this.near.visible = near;
      if (near) {
        const u = this.rocks.mat.uniforms; setV(u.uSun, this.light.dir); setV(u.uSunCol, this.light.col); u.uFade.value = smooth(ROCK_SPEED, ROCK_SPEED * 0.4, sim.speed);
        this.rocks.update(rocks, add(systemKm(sim.cat, sim.loc, sim.t), camKm), time);
        gl.clearDepth(); gl.render(this.near, c);
      }
    }
    this.renderShip(sim, cam, dt, opt.ship);
    this.effects(sim, dt);
    this.post.render(this.rt);
  }
  private renderShip(sim: Sim, cam: CameraPose, dt: number, visible: boolean) {
    const u = this.ship.uniforms, st = sim.state;
    // Shadow of the nearest planet and light reflected from it
    let shade = 1; const fill: V3 = [0, 0, 0]; let fd: V3 = [0, -1, 0];
    let best = 0;
    for (const k of sim.contacts) {
      const D = len(k.rel), a = k.body.radius / D;
      if (k.body.star || k.body.hole || !this.light.pos) continue;
      const to = mul(k.rel, -1 / D), c = dot(to, this.light.dir);
      if (c > 0) shade *= 1 - smooth(1.02, 0.96, (Math.sqrt(1 - c * c) * D) / k.body.radius);
      if (a > best) { best = a; fd = to; const f = clamp(a * a * 1.3) * (0.5 - 0.5 * c) * 0.55; const tint = k.body.planet?.tint ?? [0.6, 0.6, 0.6]; for (let i = 0; i < 3; i++) fill[i] = tint[i] * f * this.light.col[i]; }
    }
    // Glowing gas lights the hull from all sides.
    const G = this.light.pos ? this.gas.gas : 0, fl = 0.85 + 0.15 * Math.sin(SHARED.uTime.value * 7.3) * Math.sin(SHARED.uTime.value * 3.1);
    if (G > 0) for (let i = 0; i < 3; i++) fill[i] += [1.5, 0.72, 0.30][i] * G * (0.5 + this.gas.deep) * fl;
    setV(u.uSkyCol, [0.012 + 0.55 * G * fl, 0.014 + 0.24 * G * fl, 0.02 + 0.09 * G * fl]);
    setV(u.uSun, this.light.dir); setV(u.uSunCol, mul(this.light.col, shade)); setV(u.uFill, fill); setV(u.uFillDir, fd);
    const warp = st.id === 'warp' || (st.id === 'orbit' && !(st as unknown as { settled: boolean }).settled);
    const drive = st.id === 'orbit' ? 0.25 : clamp(Math.log10(1 + sim.speed / Math.max(sim.scale * 0.02, 1)) * 0.6, 0.04, 1);
    u.uPower.value = mix(u.uPower.value, warp ? 1 : drive, damp(2.5, dt)); u.uWarp.value = this.warpFx;
    const g = this.ship.group;
    g.visible = visible; this.ship.puffs(cam.hull?.left ?? 0, cam.hull?.right ?? 0);
    g.position.set(-cam.off[0], -cam.off[1], -cam.off[2]); g.quaternion.set(...qMul(cam.shipQ, qAxis([0, 0, 1], cam.hull?.bank ?? 0)));
    // Dust: the apparent speed is compressed, only the ratio to the surroundings matters.
    const rel = sim.speed / Math.max(sim.scale * 0.37, 1e-6), vis = st.id === 'tunnel' ? 0 : warp ? 26 + 60 * this.warpFx : 14 * Math.pow(clamp(rel, 0, 3), 0.6);
    this.flow = this.flow.map((x, i) => (((x + (sim.dir[i] * vis * dt) / 60) % 1) + 1) % 1) as V3;
    const d = this.dust.mat.uniforms; setV(d.uFlow, this.flow); setV(d.uDir, sim.dir); d.uLen.value = 0.05 + vis * 0.05 + this.warpFx * 9;
    d.uA.value = clamp(vis * 0.03, 0, 0.34) * (1 + this.warpFx * 1.6); setV(d.uCol, warp ? [0.55, 0.75, 1.2] : [0.8, 0.82, 0.9]);
    this.dust.lines.visible = d.uA.value > 0.01;
    this.gl.clearDepth(); this.gl.render(this.front, this.camera);
  }
  private effects(sim: Sim, dt: number) {
    const st = sim.state, warping = st.id === 'warp' || (st.id === 'orbit' && !(st as unknown as { settled: boolean }).settled);
    const rel = sim.speed / Math.max(sim.scale * 0.37, 1e-6);
    const want = st.id === 'tunnel' ? 0.35 : warping ? clamp(0.12 + Math.log10(1 + sim.speed / Math.max(3e4, sim.scale * 0.05)) * 0.42) : clamp((rel - 2.5) * 0.02, 0, 0.15);
    this.warpFx = mix(this.warpFx, want, damp(1.6, dt));
    // The eye adapts to a star that fills the view.
    let glare = 0;
    const f = norm(qRot([this.camera.quaternion.x, this.camera.quaternion.y, this.camera.quaternion.z, this.camera.quaternion.w], [0, 0, -1]));
    if (st.id !== 'tunnel') for (const k of sim.contacts) if (k.body.star) { const D = len(k.rel), a = Math.min(1, k.body.radius / D); glare = Math.max(glare, smooth(0.05, 0.5, a) * (0.45 + 0.55 * smooth(-0.2, 0.8, -dot(f, k.rel) / D))); }
    this.exposure = mix(this.exposure, 1.12 / (1 + 1.5 * glare), damp(1.5, dt));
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
    if (o.body?.planet) this.surface(o.body, 5);
  }
  get size() { return { w: this.w, h: this.h }; }
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion();
const quatMat = (q: Quat) => _m.makeRotationFromQuaternion(_q.set(q[0], q[1], q[2], q[3]));

/** Point-like lights: distant stars of the system, planets too small to show a disc. */
function makeFlares() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const dir = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FLARES * 4), 4), col = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FLARES * 4), 4);
  dir.setUsage(THREE.DynamicDrawUsage); col.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aDir', dir); g.setAttribute('aCol', col);
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...SHARED },
    vertexShader: /* glsl */ `attribute vec4 aDir, aCol; uniform float uPix; varying vec2 vQ; varying vec3 vC; varying float vK, vS;
      void main() { vec3 d = aDir.xyz, r = normalize(cross(d, abs(d.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), u = cross(r, d); float s = aDir.w * 0.5 + 0.8;
        // Keeps the rays of the flare upright on the screen.
        vec4 c = projectionMatrix * modelViewMatrix * vec4(d, 1.0); vec2 px = vec2(uPix * projectionMatrix[0][0], uPix * projectionMatrix[1][1]);
        vQ = position.xy; vC = aCol.rgb; vK = aCol.a; vS = s; gl_Position = c; gl_Position.xy += position.xy * s * px * c.w * (aCol.a > 0.5 ? 3.0 : 1.0); gl_Position.z = 0.0; }`,
    fragmentShader: COMMON + /* glsl */ `varying vec2 vQ; varying vec3 vC; varying float vK, vS; void main() { float r2 = dot(vQ, vQ); if (r2 > 1.0) discard; float a;
        if (vK > 0.5) { float q = r2 * 9.0; a = exp(-q * (2.4 + 0.10 * vS)) * 1.5 + pow(1.0 - r2, 6.0) * 0.055 + (exp(-abs(vQ.y) * vS * 1.6) * pow(1.0 - abs(vQ.x), 5.0) + exp(-abs(vQ.x) * vS * 1.6) * pow(1.0 - abs(vQ.y), 5.0)) * 0.10 * smoothstep(4.0, 16.0, vS); }
        else a = exp(-r2 * 3.5); gl_FragColor = vec4(vC * a, 0.0); }`,
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 2;
  let n = 0;
  return {
    mesh, begin() { n = 0; },
    add(rel: V3, c: V3, size: number, _order: number, rays = false) {
      if (n >= MAX_FLARES) return;
      const d = norm(rel); dir.setXYZW(n, d[0], d[1], d[2], size); col.setXYZW(n, c[0], c[1], c[2], rays ? 1 : 0); n++;
    },
    end() { g.instanceCount = n; mesh.visible = n > 0; dir.needsUpdate = true; col.needsUpdate = true; },
  };
}
