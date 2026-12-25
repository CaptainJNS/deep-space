import * as THREE from 'three';
import { add, clamp, cross, dot, len, mix, mul, norm, perp, qConj, qRot, smooth, sub, type Quat, type V3 } from '../core/math';
import { TIME_SCALE } from '../core/time';
import { anchorAt, visitorPlace, visitorPlan } from '../events/aliens';
import { makeVisitor, setAxes, type VisitorView } from '../bodies/aliens';
import { makeEjecta, shellMaterial } from '../bodies/fx';
import { holeMaterial, wormholeMaterial } from '../bodies/hole';
import { makeMega, type MegaView } from '../bodies/mega';
import type { MeshData } from '../bodies/megamesh';
import { planetMaterial } from '../bodies/planet';
import { makeSimple, setSimple, type Simple } from '../bodies/simple';
import { cometMaterial, makeBelt, TAIL_KM } from '../bodies/small';
import { starMaterial } from '../bodies/star';
import { makeSurvey, type SurveyView } from '../bodies/survey';
import { systemKm, type Loc } from '../space/frames';
import { KM_PER_AU, KM_PER_LY } from '../space/units';
import type { Catalog } from '../universe/catalog';
import { bandLight, bandsOf } from '../universe/mega';
import { starlight } from '../universe/rogues';
import { BEAM, diskAt } from '../universe/shapes';
import { COMET_KEY, novaLum, PLAIN, SHELL_KEY, sceneOf, type EventRec, type Scene } from '../universe/fate';
import { beltDistance, bodyPositions, bodyRotation } from '../universe/system';
import type { Body, System } from '../universe/types';
import { starColor } from '../worker/jobs';
import type { Pool } from '../worker/pool';
import { boxMesh, COMMON, SHARED } from './glsl';
import { planetQuality, shellSteps } from './kinds';
import type { Preset } from './presets';
import type { Drawn, Shaders } from './shaders';
import type { Vram } from './vram';

/** What the picture of a system needs to know: a moment and a place. A simulation fits, and so does a plan of an exit. */
export interface Scenery { readonly t: number; readonly loc: Loc; readonly system: System | null; readonly cat: Catalog; /** Events here, the coming one included. */ recs?(): EventRec[] }
export interface Light { dir: V3; col: V3; pos: V3 | null }
interface BodyView { body: Body; objs: THREE.Object3D[]; mat: THREE.ShaderMaterial; mega?: MegaView; dispose(): void }
const MAX_FLARES = 96;
export const setV = (u: THREE.IUniform, a: readonly number[], k = 1) => (u.value as THREE.Vector3).set(a[0] * k, a[1] * k, a[2] * k);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion();
export const quatMat = (q: Quat) => _m.makeRotationFromQuaternion(_q.set(q[0], q[1], q[2], q[3]));

/** Textures of planets and triangles of megastructures, made in the background and shared by all pictures. */
export class Assets {
  private maps = new Map<string, { tex: THREE.CubeTexture; size: number }>();
  private pending = new Set<string>();
  private meshes = new Map<string, MeshData>();
  constructor(private pool: Pool, public preset: Preset, readonly shaders: Shaders, readonly vram: Vram) {
    // Maps nobody has looked at for the longest time go first. The two latest ones stay.
    vram.spare(() => this.maps.size > 2 && this.forget());
  }
  private forget(): boolean { const k = this.maps.keys().next().value; if (k === undefined) return false; this.maps.get(k)!.tex.dispose(); this.maps.delete(k); this.count(); return true; }
  private count() { let n = 0; for (const m of this.maps.values()) n += m.size * m.size * 6 * 4 * 1.34; this.vram.hold('maps', n); }
  /** A quarter of the budget at most. */
  private trim() { while (this.maps.size > 2 && (this.maps.size > 30 || this.vram.budget < Infinity && [...this.maps.values()].reduce((a, m) => a + m.size * m.size * 32, 0) > this.vram.budget / 4)) this.forget(); this.count(); }
  surface(b: Body, px: number): { tex: THREE.CubeTexture; size: number } | null {
    const p = b.planet!, id = `${b.id}:${p.seed}:${p.kind}`, have = this.maps.get(id), giant = p.kind === 'gasGiant' || p.kind === 'iceGiant';
    if (giant) return null;
    // The one in use moves to the end.
    if (have) { this.maps.delete(id); this.maps.set(id, have); }
    // Bodies without air are seen in full detail, so up close they get a finer map.
    const want = px > 26 ? (px > 170 && !p.atm ? Math.min(512, this.preset.planetMap * 2) : this.preset.planetMap) : Math.min(64, this.preset.planetMap);
    if ((!have || have.size < want) && !this.pending.has(id) && this.pending.size < 3) {
      this.pending.add(id);
      const size = have ? want : Math.min(64, this.preset.planetMap);
      void this.pool.run<'planet'>({ kind: 'planet', params: p, size }).then((r) => {
        this.pending.delete(id);
        const faces = r.faces.map((f) => { const d = new THREE.DataTexture(f as Uint16Array<ArrayBuffer>, r.size, r.size, THREE.RGFormat, THREE.HalfFloatType); d.needsUpdate = true; return d; });
        const tex = new THREE.CubeTexture(faces as never);
        tex.format = THREE.RGFormat; tex.type = THREE.HalfFloatType; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true; tex.flipY = false; tex.needsUpdate = true;
        this.maps.get(id)?.tex.dispose(); this.maps.delete(id); this.maps.set(id, { tex, size: r.size });
        this.trim();
      }, () => this.pending.delete(id));
    }
    return have ?? null;
  }
  /** Size of the map that is wanted at this apparent radius. */
  mapReady(b: Body, px: number) { const p = b.planet!, h = this.maps.get(`${b.id}:${p.seed}:${p.kind}`); return p.kind === 'gasGiant' || p.kind === 'iceGiant' || px <= 2 || (!!h && (px <= 26 || h.size >= this.preset.planetMap)); }
  mega(b: Body): MeshData | null {
    const have = this.meshes.get(b.id);
    if (!have && !this.pending.has(b.id)) {
      this.pending.add(b.id);
      void this.pool.run<'mega'>({ kind: 'mega', body: b }).then((m) => { this.pending.delete(b.id); this.meshes.set(b.id, m); if (this.meshes.size > 4) this.meshes.delete(this.meshes.keys().next().value as string); }, () => this.pending.delete(b.id));
    }
    return have ?? null;
  }
}

/** The bodies of one system as a scene around the camera. */
export class BodySet {
  readonly scene = new THREE.Scene();
  /** Pixels in the height of the picture: sizes of glows depend on it. */
  height = 900;
  light: Light = { dir: [0.4, 0.5, 0.7], col: [0.3, 0.32, 0.36], pos: null };
  gas = { gas: 0, deep: 0 }; private gasNear = 0;
  /** Sky for the lens of a black hole and both sides of a wormhole. */
  skyHere: THREE.Texture | null = null; skyFar: THREE.Texture | null = null; skyFarId = '';
  /** False while something large in view still waits for its texture or triangles. */
  complete = false;
  /** A megastructure is close enough for the edges of its triangles to be seen. */
  edges = false;
  /** Expected time of the picture, ms: prices of the shaders times the pixels they cover. */
  load = 0;
  /** A body that is not drawn: the mouth of the wormhole the viewer looks out of. It also means that no sky for lenses will come. */
  skip = '';
  /** Width of the picture divided by its height. */
  aspect = 1.78;
  private views = new Map<string, BodyView>(); private viewSys: string | null = null;
  private flares = makeFlares();
  /** What events do to the picture at this moment. */
  event: Scene = sceneOf(null, [], 0, () => new Map());
  private guests = new Map<string, VisitorView>(); private debris = new Map<string, ReturnType<typeof makeEjecta>>();
  constructor(private gl: THREE.WebGLRenderer, private assets: Assets, private blackCube: THREE.CubeTexture) { this.scene.add(this.flares.mesh); }
  private get preset() { return this.assets.preset; }
  /** The body that is being surveyed from orbit. */
  survey: SurveyView | null = null; private net: ReturnType<typeof makeSurvey> | null = null;
  private simple: THREE.Mesh[] = []; private stood = 0;
  /** A plain ball or glow in place of a body whose shader is not ready. */
  private stand(what: Simple, rel: V3, r: number, order: number, tint: readonly number[], sun: V3 = [0, 1, 0], col: V3 = [1, 1, 1]) {
    let o = this.simple[this.stood]; if (!o) { o = makeSimple(); this.simple.push(o); this.scene.add(o); }
    this.stood++; o.visible = true; o.renderOrder = order; setSimple(o, what, rel, r, tint, sun, col); this.complete = false;
  }
  private ready(objs: THREE.Object3D[]) { let all = true; for (const o of objs) if (!this.assets.shaders.ready(o)) all = false; return all; }
  /** Adds the price of a round body. `r`: apparent radius in pixels. */
  private weigh(o: THREE.Object3D, r: number) { this.load += (this.assets.shaders.cost(o as Drawn) * Math.min(Math.PI * r * r, this.height * this.height * this.aspect)) / 1e6; }
  get lights() { return this.flares.mesh; }

  clear() { for (const v of this.views.values()) this.drop(v); this.views.clear(); this.viewSys = null; this.clearFx(); }
  private clearFx(keep: Set<string> = new Set()) {
    for (const [k, v] of this.guests) if (!keep.has(k)) { v.objs.forEach((o) => this.scene.remove(o)); v.dispose(); this.guests.delete(k); }
    for (const [k, v] of this.debris) if (!keep.has(k)) { this.scene.remove(v.mesh); v.mesh.geometry.dispose(); v.mat.dispose(); this.debris.delete(k); }
  }
  private drop(v: BodyView) { v.objs.forEach((o) => this.scene.remove(o)); v.dispose(); }
  private viewFor(b: Body): BodyView | null {
    const have = this.views.get(b.key);
    if (have && have.body === b) return have;
    if (have) { this.drop(have); this.views.delete(b.key); }
    let v: BodyView;
    if (b.key === 'm0') {
      const data = this.assets.mega(b); if (!data) return null;
      const m = makeMega(b, data, this.preset.planetQ), all = [m.far, m.near, ...m.extra];
      // The structure has a depth of its own, apart from everything drawn before it.
      const first = b.orbit ? m.near : m.far; first.onBeforeRender = () => this.gl.clearDepth();
      v = { body: b, objs: all, mat: m.near.material as THREE.ShaderMaterial, mega: m, dispose: () => m.dispose() };
    } else if (b.nova) {
      const steps = shellSteps(this.preset), far = shellMaterial(b, steps, 0), near = shellMaterial(b, steps, 1);
      v = { body: b, objs: [boxMesh(far), boxMesh(near)], mat: far, dispose: () => { far.dispose(); near.dispose(); } };
    } else if (b.belt) { const x = makeBelt(b, this.preset.belt); v = { body: b, objs: [x.mesh], mat: x.mat, dispose: () => { x.mat.dispose(); x.mesh.geometry.dispose(); } }; }
    else {
      const mat = b.planet ? planetMaterial(b, planetQuality(this.preset)) : b.star ? starMaterial(b, this.preset.planetQ) : b.hole ? holeMaterial(b, this.preset.holeSteps) : b.type === 'wormhole' ? wormholeMaterial() : cometMaterial(!!b.tail);
      v = { body: b, objs: [boxMesh(mat)], mat, dispose: () => mat.dispose() };
    }
    this.views.set(b.key, v); this.scene.add(...v.objs);
    return v;
  }
  /** The ship's place in an accretion disk. */
  private updateGas(s: Scenery, hole: Body | undefined, rel: V3) {
    const h = hole?.hole; if (!hole || !h?.disk) { this.gas = { gas: 0, deep: 0 }; this.gasNear = 0; return; }
    this.gas = diskAt(hole, rel, s.t);
    // The volumetric gas fades in before the ship touches the disk.
    const p = qRot(qConj(bodyRotation(hole, s.t)), rel), r = Math.hypot(p[0], p[2]) / h.rs, y = Math.abs(p[1]) / h.rs;
    this.gasNear = smooth(h.diskOut + 5, h.diskOut + 1.5, r) * smooth(5.5, 2.5, y);
  }
  private lightSource(sys: System): Body {
    const main = sys.bodies[0];
    if (main.star) return main;
    return sys.bodies.find((b) => b.star) ?? main;
  }

  /** `cam`: camera relative to the ship, km. */
  update(s: Scenery, cam: V3, time: number): void {
    const sys = s.system, t = s.t;
    if (this.net) this.net.mesh.visible = false; this.flares.begin(); this.complete = true; this.edges = false; this.load = 0; this.stood = 0;
    if (!sys) { if (this.viewSys) this.clear(); this.light = { dir: norm([0.45, 0.5, 0.75]), col: [0.34, 0.37, 0.44], pos: null }; this.gas = { gas: 0, deep: 0 }; this.gasNear = 0; for (const o of this.simple) o.visible = false; this.flares.end(); return; }
    if (this.viewSys !== sys.id) { this.clear(); this.viewSys = sys.id; }
    const pos = bodyPositions(sys, t), own = s.loc.body ? pos.get(s.loc.body) ?? null : null, me = systemKm(s.cat, s.loc, t);
    const relOf = (key: string): V3 => { const p = pos.get(key)!; return sub(key === s.loc.body ? mul(s.loc.p, -1) : own ? sub(sub(p, own), s.loc.p) : sub(p, me), cam); };
    const ev = (this.event = sceneOf(sys, s.recs?.() ?? s.cat.recsOf(sys.id), t, () => pos)), lookOf = (k: string) => ev.looks.get(k) ?? PLAIN;
    const pix = SHARED.uPix.value, hole = sys.bodies.find((b) => b.hole);
    this.updateGas(s, hole, hole ? mul(relOf(hole.key), -1) : [0, 0, 0]);

    const src = this.lightSource(sys), sRel = relOf(src.key), sDist = len(sRel);
    const temp = src.star?.temp ?? 5200, lum = Math.max(src.star?.lum ?? (src.hole?.disk ? 3 : 0.02), 0.0003);
    const c0 = src.star ? starColor(src.star.type === 'pulsar' || src.star.type === 'neutron' ? 15000 : temp) : ([1, 0.72, 0.45] as V3);
    const col0: V3 = [mix(c0[0], 1, 0.35), mix(c0[1], 1, 0.35), mix(c0[2], 1, 0.35)];
    // The light of an explosion outshines everything else.
    const boom = Math.min(10, 1 + 1.6 * ev.flash) * lookOf('0').gain; if (ev.flash > 0.01) for (let i = 0; i < 3; i++) col0[i] = mix(col0[i], [0.92, 0.97, 1.12][i], clamp(ev.flash));
    const bright = (dKm: number) => {
      if (sys.bodies[0].type === 'rogue') return 1; const au = Math.max((dKm * 10) / KM_PER_AU, 0.01); return clamp(1.75 * Math.pow(lum / (au * au), 0.10), 0.7, 2.8) * boom; };
    this.light = { dir: norm(sRel), col: mul(col0, bright(sDist)), pos: sRel };
    // A planet without a star: only the glow of the sky.
    const lone = sys.bodies[0].type === 'rogue'; if (lone) { this.light = { dir: starlight(sys.pos), col: [0.34, 0.37, 0.44], pos: null }; col0[0] = 0.115; col0[1] = 0.125; col0[2] = 0.15; }
    // Rings around the star take light from everything behind them.
    const mega = sys.byKey.get('m0'), around = mega && !mega.orbit ? mega : null, bands = around ? bandsOf(around) : [], starR = sys.bodies[0].radius;
    if (bands.length) this.light = { ...this.light, col: mul(this.light.col, bandLight(bands, mul(sRel, -1), starR)) };

    // Stations of colonies are crafts, see craftset.ts.
    let order = sys.bodies.filter((b) => !b.port).map((b) => ({ b, rel: relOf(b.key), d: 0, veiled: false }));
    for (const o of order) o.d = o.b.belt || o.b.nova ? 1e30 : len(o.rel);
    order.sort((a, b) => b.d - a.d);
    if (around) {
      // A structure around the star: its far side, the star, its near side. Seen from inside it hides all the rest.
      const m = order.find((o) => o.b === around)!, star = order.find((o) => o.b.key === '0')!, rest = order.filter((o) => o !== m && o !== star), inside = m.d < around.radius * 1.2, at = rest.findIndex((o) => !inside && o.d < m.d);
      order = at < 0 ? [...rest, star, m] : [...rest.slice(0, at), star, m, ...rest.slice(at)];
    }
    // From inside the lens of a black hole its picture covers the whole sky, so distant bodies come after it.
    const lens = order.find((o) => o.b.hole);
    if (lens && lens.d < lens.b.radius * 38) {
      order.splice(order.indexOf(lens), 1); order.unshift(lens);
      const q = qConj(bodyRotation(lens.b, t)), from = qRot(q, mul(lens.rel, -1)), h = lens.b.hole!;
      for (const o of order) {
        if (o === lens || o.b.belt) continue;
        const to = qRot(q, norm(o.rel)), k = -from[1] / (Math.abs(to[1]) < 1e-6 ? 1e-6 : to[1]), hit = Math.hypot(from[0] + to[0] * k, from[2] + to[2] * k) / h.rs;
        const behind = dot(norm(o.rel), norm(lens.rel)) > Math.cos(Math.min(1.4, 3.2 * lens.b.radius / lens.d));
        if (behind || (h.disk && k > 0 && hit > h.diskIn && hit < h.diskOut)) o.veiled = true;
      }
    }
    const used = new Set<string>(), fx = new Set<string>(), guests = this.visitors(sys, ev, relOf, fx);
    let n = 10;
    for (const { b, rel, d, veiled } of order) {
      while (guests.length && guests[0].d > d) guests.shift()!.draw((n += 3));
      if (veiled || b.key === this.skip) continue;
      const look = lookOf(b.key), R = b.radius * look.scale, px = R / Math.max(d, R * 1e-3) / pix;
      if (b.belt) {
        const v = this.viewFor(b)!, o = v.objs[0]; used.add(b.key);
        const inside = beltDistance(b, me) === 0;
        o.renderOrder = 1; setV(v.mat.uniforms.uCentre, rel, 1 / R);
        (v.mat.uniforms.uRot3.value as THREE.Matrix3).setFromMatrix4(quatMat(b.axis));
        const far = len(rel) / R;
        v.mat.uniforms.uSize.value = clamp(1.6 * (this.height / 900), 1.1, 3); v.mat.uniforms.uGain.value = (inside ? 0.10 : 0.12) * clamp(bright(R) / 2.5, 0.4, 1.4) * smooth(60, 8, far) * look.ring;
        o.visible = far < 60 && this.ready(v.objs);
        continue;
      }
      if (b.nova) {
        const v = this.viewFor(b)!, q = (t - b.nova.at) / TIME_SCALE, D = len(rel), drawn = this.ready(v.objs); used.add(b.key); if (drawn) for (const o of v.objs) this.weigh(o, (R / Math.max(D, 1)) / pix);
        v.objs.forEach((o, i) => {
          const m = (o as THREE.Mesh).material as THREE.ShaderMaterial; o.visible = drawn && q > 0 && (i === 0 || D > R * 0.7); o.renderOrder = i ? 9000 : 1.5; o.position.set(rel[0] / R, rel[1] / R, rel[2] / R); setV(m.uniforms.uCam, rel, -1 / R);
          m.uniforms.uAge.value = q; m.uniforms.uGain.value = 0.9 * mix(1, 0.35, smooth(4e3, 4e5, q)) * smooth(0, 0.6, q);
        });
        continue;
      }
      if (b.star || b.hole) this.starFlare(b, rel, d, px, t, look.gain, sys.byKey.get(SHELL_KEY)?.nova && b.key === '0' ? novaLum(t - sys.byKey.get(SHELL_KEY)!.nova!.at) * smooth(1e10, 1.5e11, d) : 0);
      else if (px < 2.5 && b.type !== 'comet') {
        const toL = lone ? this.light.dir : norm(sub(sRel, rel)), phase = 0.5 - 0.5 * dot(norm(rel), mul(toL, -1)) * -1;
        const tint = b.planet?.tint ?? ([0.8, 0.85, 1] as V3);
        const amp = b.type === 'wormhole' ? 0.35 + 0.25 * Math.sin(time * 1.7) : 0.35;
        const k = clamp(px * 0.9, b.parent && !b.hidden ? 0.05 : 0.14, 1) * (0.25 + 0.75 * phase) * smooth(2.5, 1.2, px) * bright(1.5e7) * amp;
        this.flares.add(rel, [mix(tint[0], 1, 0.3) * k, mix(tint[1], 1, 0.3) * k, mix(tint[2], 1, 0.3) * k], (2.2 + 1.6 * Math.min(px, 1)) * (this.height / 900));
      }
      const tail = b.tail ?? TAIL_KM, span = b.type === 'comet' ? tail / R : b.hole ? 40 : b.star && (b.type === 'neutron' || b.type === 'pulsar') ? 12 : b.ring ? 2 : 1;
      if (px * span < 1) continue;
      const v = this.viewFor(b);
      if (!v || !this.ready(v.objs)) {
        // Hidden together with everything unused at the end.
        const sun = b.key === src.key ? this.light.dir : norm(sub(sRel, rel)), tint = b.planet?.look === 'earth' ? ([0.20, 0.38, 0.72] as V3) : b.planet?.tint ?? (b.star ? starColor(b.star.type === 'pulsar' || b.star.type === 'neutron' ? 15000 : b.star.temp) : ([0.6, 0.75, 1] as V3)); n += 3;
        if (b.type !== 'comet') this.stand(b.planet ? 'ball' : b.star ? 'star' : b.hole ? 'hole' : 'glow', rel, b.hole ? R * 2.6 : R, n, tint, sun, mul(col0, bright(len(sub(sRel, rel)))));
        this.complete = false; continue;
      }
      const u = v.mat.uniforms; used.add(b.key); n += 3;
      if (!v.mega) this.weigh(v.objs[0], px * u.uBound.value.x * (b.type === 'comet' ? tail / R : 1));
      for (const o of v.objs) { o.visible = true; o.renderOrder = n; }
      const toLight = lone || b.key === src.key ? this.light.dir : norm(sub(sRel, rel));
      if (v.mega) {
        if (px > 5) this.edges = true;
        const m = v.mega, s0 = sys.bodies[0], k = 1 / R;
        m.far.visible = !b.orbit; m.far.renderOrder = n - 4; m.extra.forEach((o) => { o.renderOrder = n + 0.5; });
        m.update(t, mul(rel, k)); setV(m.uniforms.uLightPos, sub(sRel, rel), k); setV(m.uniforms.uLightCol, mul(col0, bright(b.orbit ? len(sub(sRel, rel)) : R)));
        setV(m.uniforms.uStarCol, starColor(s0.star?.temp ?? 5000)); m.uniforms.uStarR.value = b.orbit ? 0 : s0.radius / R;
        continue;
      }
      const unit = b.type === 'comet' ? tail : R;
      v.objs[0].position.set(rel[0] / unit, rel[1] / unit, rel[2] / unit); setV(u.uCam, rel, -1 / unit);
      if (b.type === 'comet') {
        const vel = b.key === COMET_KEY ? b.move!(t + 40, p0Of(pos, b.key), (k) => pos.get(k) ?? [0, 0, 0]) : bodyPositions(sys, t + 4000).get(b.key)!, p0 = pos.get(b.key)!;
        setV(u.uTail, mul(toLight, -1)); setV(u.uTrail, norm(sub(p0, vel)));
        setV(u.uCentre, mul(toLight, -0.5)); const au = (len(sub(sRel, rel)) * 10) / KM_PER_AU;
        u.uActive.value = clamp(1.6 / Math.pow(Math.max(au, 0.5), 0.8), 0.22, 1.5) * look.gain;
        continue;
      }
      const rotQ = bodyRotation(b, t);
      if (b.star && u.uGain) u.uGain.value = look.gain;
      if (u.uRot) (u.uRot.value as THREE.Matrix3).setFromMatrix4(quatMat(qConj(rotQ)));
      if (b.planet) {
        if (this.survey?.id === b.id) {
          const o = (this.net ??= makeSurvey()); if (!o.mesh.parent) this.scene.add(o.mesh); o.set(this.survey); o.mesh.visible = this.ready([o.mesh]); o.mesh.renderOrder = n + 1; o.mesh.position.copy(v.objs[0].position); o.mat.uniforms.uCam.value.copy(u.uCam.value); o.mat.uniforms.uRot.value.copy(u.uRot.value); if (u.uSun) o.mat.uniforms.uSun.value.copy(u.uSun.value);
        }
        const map = px > 2 ? this.assets.surface(b, px) : null;
        if (!this.assets.mapReady(b, px)) this.complete = false;
        if (map) { u.uMap.value = map.tex; u.uMapSize.value = map.size; } else if (!u.uMap.value) u.uMap.value = this.blackCube;
        u.uMapOn.value = map ? 1 : 0;
        setV(u.uSun, toLight); setV(u.uSunCol, mul(col0, bright(len(sub(sRel, rel)))));
        if (b.ring) setV(u.uRingN, qRot(b.axis, [0, 1, 0]));
        u.uBurn.value = look.burn; u.uGone.value = look.gone; u.uRift.value = look.rift; u.uSpread.value = look.spread; u.uMelt.value = 1 + Math.min(3, ev.flash) * 0.9; u.uRingOn.value = look.ring * (1 - look.gone); if (look !== PLAIN) setV(u.uRiftDir, look.dir ?? toLight);
        u.uAtmDens.value = (b.planet.atm?.dens ?? 0) * (1 - look.gone);
        if (ev.hit?.key === b.key) this.eject(`${b.id}:h`, b, n + 1.5, rel, ev.hit.dir, toLight, { mode: 0, t: ev.hit.s, size: ev.hit.size }, fx);
        const at = mul(sub(sRel, rel), -1), D = len(at);
        for (let i = 0; i < 3; i++) {
          const x = bands[i], w = (u.uBand.value as THREE.Vector4[])[i], e = (u.uBandE.value as THREE.Vector3[])[i];
          if (!x || D < x.r) { e.set(0, 0, 0); continue; }
          const pen = (starR * (D - x.r)) / D / x.r, half = x.half / x.r;
          w.set((x.n[0] * R) / D, (x.n[1] * R) / D, (x.n[2] * R) / D, dot(x.n, at) / D); e.set(half, Math.max(pen, 1e-5), Math.min(1, half / Math.max(pen, 1e-5)));
        }
        const parent = b.parent ? sys.byKey.get(b.parent) : null;
        if (parent) {
          const pr = sub(relOf(parent.key), rel), pd = len(pr), k = 0.35 * Math.min(1, (parent.radius / pd) ** 2 * 6) * (0.5 - 0.5 * dot(norm(pr), toLight));
          setV(u.uFillDir, norm(pr)); setV(u.uFill, mul(parent.planet?.tint ?? [1, 1, 1], k));
        }
      } else if (b.type === 'pulsar' || b.type === 'neutron') {
        setV(u.uMag, qRot(rotQ, BEAM));
      } else if (b.hole) {
        // Until the sky for the lens is ready, the plain background shows through.
        u.uSky.value = this.skyHere ?? this.blackCube; u.uSkyOn.value = this.skyHere ? 1 : 0; if (!this.skyHere && !this.skip) this.complete = false;
        const k = this.gas.gas; u.uInside.value = this.gasNear;
        if (k > 0) this.light = { ...this.light, col: mul(this.light.col, 1 + 0.6 * this.gas.deep * k) };
      } else if (b.type === 'wormhole') {
        u.uSky.value = this.skyHere ?? this.blackCube; if (!this.skyHere && !this.skip) this.complete = false;
        u.uFar.value = this.skyFar && this.skyFarId === b.id ? this.skyFar : this.blackCube; u.uFarOn.value = 1;
      }
    }
    for (const g of guests) g.draw((n += 3));
    for (const w of ev.wrecks) { const away = norm(w.at), rel = add(sRel, w.at); if (w.body.radius / len(rel) / pix > 0.4) this.eject(`${w.body.id}:w`, w.body, (n += 3), rel, away, mul(away, -1), { mode: 1, t: w.s, size: 0.5 }, fx); }
    if (ev.flash > 0.02) {
      const k = Math.min(16, 26 * ev.flash), size = Math.min(230, 34 + 60 * ev.flash) * (this.height / 900); this.flares.add(sRel, [0.86 * k, 0.94 * k, 1.15 * k], size, true);
    }
    if (ev.hit && ev.hit.s >= 0 && pos.has(ev.hit.key)) {
      const h = ev.hit, g = sys.byKey.get(h.key)!, at = add(relOf(h.key), mul(h.dir, g.radius)), k = 9 * Math.exp(-h.s / 2.6) * smooth(-0.05, 0.12, h.s), D = len(at), wide = clamp((g.radius * h.size * 2.4) / D / pix, 6, 160);
      if (k > 0.02 && dot(sub(relOf(h.key), at), at) > 0) this.flares.add(at, [k, 0.72 * k, 0.42 * k], wide, true);
    }
    for (const [k, v] of this.views) if (!used.has(k)) for (const o of v.objs) o.visible = false;
    for (let i = this.stood; i < this.simple.length; i++) this.simple[i].visible = false;
    this.clearFx(fx);
    this.flares.end();
  }
  /** Those who only pass by, the most distant first. */
  private visitors(sys: System, ev: Scene, relOf: (k: string) => V3, fx: Set<string>): { d: number; draw(order: number): void }[] {
    const out: { d: number; draw(order: number): void }[] = [], light = this.light;
    for (const { rec, s } of ev.visitors) {
      const v = visitorPlan(rec), base = relOf(rec.body && sys.byKey.has(rec.body) ? rec.body : '0'), at = anchorAt(rec, s), z = norm(sub(v.to, v.from)), side = norm(cross(perp(z), z)), up = cross(z, side);
      for (let i = 0; i < v.count; i++) {
        const w = visitorPlace(rec, s, i); if (w.here <= 0.001) continue;
        const rel = add(base, add(at, w.p)), d = len(rel), px = v.size / Math.max(d, 1e-6) / SHARED.uPix.value, id = `${rec.seed}:${i}`;
        if (px < 2.5 && v.kind !== 'monolith') { const k = 0.5 * w.here * smooth(2.5, 1, px); this.flares.add(rel, [0.7 * k, 0.9 * k, k], 3 * (this.height / 900)); }
        if (px < 0.7) continue;
        let g = this.guests.get(id); if (!g) { g = makeVisitor({ ...v, seed: v.seed + i, hue: v.hue + i * 0.07 }, this.preset.planetQ); this.guests.set(id, g); this.scene.add(...g.objs); }
        fx.add(id); if (!this.ready(g.objs)) { for (const o of g.objs) o.visible = false; out.push({ d, draw: (order) => this.stand('glow', rel, v.size, order, [0.6 * w.here, 0.8 * w.here, w.here]) }); continue; }
        if (v.kind !== 'flock') this.weigh(g.objs[0], px * g.reach);
        const u = g.uniforms, k = 1 / v.size, first = Math.sign(dot(side, [1, 1, 1])) || 1;
        out.push({ d, draw: (order) => {
          for (const o of g.objs) { o.visible = true; o.renderOrder = order; if (v.kind !== 'flock') o.position.set(rel[0] * k, rel[1] * k, rel[2] * k); }
          setV(u.uCam, rel, -k); u.uHere.value = w.here; u.uTurn.value = v.kind === 'medusa' ? (s / 117) * 15 : v.kind === 'choir' ? s * 0.11 : w.turn; setAxes(u.uAx, mul(side, first), mul(up, first), mul(z, v.kind === 'medusa' ? -1 : 1));
          setV(u.uSun, light.dir); setV(u.uSunCol, light.col); if (u.uSky) { u.uSky.value = this.skyHere ?? this.blackCube; u.uSkyOn.value = this.skyHere ? 1 : 0; }
        } });
      }
    }
    return out.sort((a, b) => b.d - a.d);
  }
  private eject(id: string, b: Body, order: number, rel: V3, dir: V3, sun: V3, o: { mode: number; t: number; size: number }, fx: Set<string>) {
    let e = this.debris.get(id); if (!e) { e = makeEjecta([1200, 2600, 5000][Math.min(this.preset.planetQ, 2)], b.seed); this.debris.set(id, e); this.scene.add(e.mesh); }
    fx.add(id); e.mesh.visible = this.ready([e.mesh]); const u = e.mat.uniforms, axis = qRot(b.axis, [0, 1, 0]); e.mesh.renderOrder = order; setV(u.uCentre, rel, 1 / b.radius); setV(u.uN, dir); setV(u.uAxis, axis); setV(u.uSun, sun); u.uT.value = o.t; u.uSize.value = o.size; u.uMode.value = o.mode;
    (u.uRing.value as THREE.Vector2).set(1.32, b.ring && b.planet!.kind === 'lava' ? b.ring.outer / b.radius : 2.4);
  }
  private starFlare(b: Body, rel: V3, d: number, px: number, t: number, gain = 1, extra = 0) {
    const s = b.star;
    if (!s && !b.hole!.disk && !extra) return;
    const ly = d / KM_PER_LY, lum = extra + (s ? Math.max(s.lum, 0.0004) : b.hole!.jet ? 1e9 : b.hole!.disk ? 20 : 0), f = Math.pow((lum / (ly * ly)) * 3000, 0.45) * 0.115;
    const c = s ? starColor(s.type === 'pulsar' || s.type === 'neutron' ? 20000 : s.temp) : ([1, 0.75, 0.5] as V3), k = Math.min(f * gain, 14) * smooth(70, 4, px);
    if (k < 0.004) return;
    if (s?.type === 'pulsar') {
      // The beam sweeps past the ship.
      const a = Math.abs(dot(qRot(bodyRotation(b, t), BEAM), norm(rel)));
      const p = 0.55 + 2.2 * Math.pow(a, 14); c[0] *= p; c[1] *= p; c[2] *= p;
    }
    const size = (1.45 + 1.25 * Math.log2(1 + Math.min(f, 3e4) * 2.2)) * (this.height / 900) * (1 + smooth(12, 200, f) * 1.6);
    const m = (c[0] + c[1] + c[2]) / 3;
    this.flares.add(rel, [mix(c[0], m, 0.2) * k, mix(c[1], m, 0.2) * k, mix(c[2], m, 0.2) * k], size, true);
  }
}

const p0Of = (pos: Map<string, V3>, k: string): V3 => pos.get(k) ?? [0, 0, 0];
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
    add(rel: V3, c: V3, size: number, rays = false) {
      if (n >= MAX_FLARES) return;
      const d = norm(rel); dir.setXYZW(n, d[0], d[1], d[2], size); col.setXYZW(n, c[0], c[1], c[2], rays ? 1 : 0); n++;
    },
    end() { g.instanceCount = n; mesh.visible = n > 0; dir.needsUpdate = true; col.needsUpdate = true; },
  };
}
