import * as THREE from 'three';
import { add, clamp, cross, damp, len, mul, norm, qAxis, qConj, qMul, qRot, smooth, sub, type Quat, type V3 } from '../core/math';
import type { Sim } from '../flight/sim';
import type { Kind } from '../render/shaders';
import { galaxyLy, universeLy } from '../space/frames';
import { KM_PER_LY } from '../space/units';
import { galaxies, getGalaxy } from '../universe/galaxies';
import { orbitPos } from '../universe/system';
import { COMPACT_TYPES, DEEP_TYPES, MEGA_TYPES, PLANET_TYPES, SMALL_TYPES, type Obj, type ObjType } from '../universe/types';
import { qFromNormal } from '../universe/galaxies';
import type { MapNodeData } from '../worker/protocol';
import type { Pool } from '../worker/pool';
import type { Route } from './route';

export type Category = 'colonies' | 'stars' | 'compact' | 'planets' | 'deep' | 'galaxies' | 'finds';
export const CATEGORIES: Category[] = ['colonies', 'stars', 'compact', 'planets', 'deep', 'galaxies', 'finds'];
const has = (l: readonly string[], t: string) => l.includes(t);
export function categoryOf(t: string): Category {
  if (t === 'galaxy') return 'galaxies';
  if (t === 'port') return 'colonies';
  if (t === 'wormhole' || t === 'rogue' || has(MEGA_TYPES, t)) return 'finds';
  if (has(COMPACT_TYPES, t)) return 'compact';
  if (has(PLANET_TYPES, t) || has(SMALL_TYPES, t)) return 'planets';
  return has(DEEP_TYPES, t) ? 'deep' : 'stars';
}
const COLORS: Partial<Record<ObjType, V3>> = {
  redDwarf: [1, 0.45, 0.28], sunlike: [1, 0.86, 0.6], blueStar: [0.62, 0.78, 1], redGiant: [1, 0.52, 0.25], supergiant: [1, 0.72, 0.5], whiteDwarf: [0.85, 0.92, 1],
  neutron: [0.6, 0.8, 1], pulsar: [0.45, 0.85, 1], blackHole: [1, 0.55, 0.2], quasar: [0.8, 0.9, 1], nebula: [1, 0.45, 0.62], planetaryNebula: [0.4, 0.95, 0.85], remnant: [0.95, 0.6, 0.9],
  cluster: [0.7, 0.85, 1], globular: [1, 0.85, 0.6], galaxy: [0.86, 0.85, 1], gasGiant: [0.95, 0.75, 0.5], iceGiant: [0.5, 0.8, 1], earthlike: [0.4, 0.9, 0.6], ocean: [0.35, 0.7, 1], ice: [0.8, 0.92, 1], lava: [1, 0.4, 0.2], desert: [0.95, 0.68, 0.4], rocky: [0.72, 0.68, 0.64], moon: [0.6, 0.6, 0.62], comet: [0.6, 1, 0.85], belt: [0.7, 0.62, 0.5],
};
const FIND_COL: V3 = [1, 0.9, 0.45], COLONY_COL: V3 = [0.45, 0.95, 0.72], HOSTILE_COL: V3 = [1, 0.4, 0.25];

export interface MapNode { id: string; type: string; name: string; rel: V3; col: V3; size: number; rank: number; x: number; y: number; visible: boolean; visited: boolean }
/** The four scales of section 5, as viewing distances in km. */
export const SCALES = { system: 3e8, local: 1000 * KM_PER_LY, galaxy: 9e4 * KM_PER_LY, universe: 1.1e7 * KM_PER_LY } as const;
export type ScaleName = keyof typeof SCALES;
const MIN_D = 3e4, MAX_D = 9e8 * KM_PER_LY;

export class MapView {
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(38, 1, 0.01, 100);
  private pts: THREE.Points; private ptPos = new THREE.BufferAttribute(new Float32Array(1400 * 3), 3); private ptCol = new THREE.BufferAttribute(new Float32Array(1400 * 4), 4);
  private lines: THREE.LineSegments; private lnPos = new THREE.BufferAttribute(new Float32Array(9000 * 3), 3); private lnCol = new THREE.BufferAttribute(new Float32Array(9000 * 4), 4);
  private bg: THREE.Points; private cloud: THREE.Points;
  private bgMat: THREE.ShaderMaterial; private cloudMat: THREE.ShaderMaterial;
  private local: { gal: number; p: V3; nodes: MapNodeData[] } | null = null; private localBusy = false;
  private cloudGal = -9; private cloudBusy = false;
  nodes: MapNode[] = [];
  filters = new Set<Category>(CATEGORIES);
  /** Stations of the colonies, in Colonization only. */
  ports: (() => { id: string; level: number; hostile: boolean; mine: boolean }[]) | null = null;
  /** What the antenna hears: directions and how wide they are, rad. Drawn in the corner hologram. */
  echoes: (() => { rel: V3; spread: number; power: number }[]) | null = null;
  /** Viewing distance, km, and its smoothed value. */
  dist: number = SCALES.local; private shown = SCALES.local as number;
  yaw = 0.6; pitch = 0.62;
  selected: string | null = null;
  /** Centre of the view relative to the ship, km. */
  private focus: V3 = [0, 0, 0];
  private holoDist = 1e7;

  /** Its shaders are prepared together with all the others. */
  get kinds(): Kind[] { return [this.pts, this.lines, this.bg].map((o) => ({ id: 'map', core: true, screen: true, keep: true, make: () => o })); }
  constructor(private gl: THREE.WebGLRenderer, private pool: Pool, private sim: Sim, private route: Route) {
    const add2 = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', this.ptPos); g.setAttribute('aC', this.ptCol);
    this.pts = new THREE.Points(g, new THREE.ShaderMaterial({ ...add2, uniforms: { uK: { value: 1 }, uA: { value: 1 } },
      vertexShader: 'attribute vec4 aC; varying vec3 vC; varying float vS; uniform float uK, uA; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; vS = aC.a; vC = aC.rgb * uA * clamp(3.4 / -p.z, 0.35, 1.3); gl_PointSize = max(aC.a * uK * 2.1 * clamp(2.6 / -p.z, 0.5, 1.6), 2.5); }',
      fragmentShader: 'varying vec3 vC; varying float vS; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = length(q); if (r > 1.0) discard; float c = smoothstep(0.46, 0.34, r) + pow(1.0 - r, 2.0) * 0.55; gl_FragColor = vec4(vC * c, 0.0); }' }));
    const l = new THREE.BufferGeometry(); l.setAttribute('position', this.lnPos); l.setAttribute('aC', this.lnCol);
    this.lines = new THREE.LineSegments(l, new THREE.ShaderMaterial({ ...add2, uniforms: { uA: { value: 1 } },
      vertexShader: 'attribute vec4 aC; varying vec4 vC; void main() { vC = aC; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec4 vC; uniform float uA; void main() { gl_FragColor = vec4(vC.rgb * vC.a * uA, 0.0); }' }));
    const cloudMat = () => new THREE.ShaderMaterial({ ...add2, uniforms: { uO: { value: new THREE.Vector3() }, uS: { value: 1 }, uA: { value: 0 }, uK: { value: 1 }, uC: { value: new THREE.Vector3(1, 1, 1) }, uM: { value: new THREE.Matrix3() } },
      vertexShader: 'attribute float aW; uniform vec3 uO; uniform mat3 uM; uniform float uS, uA, uK; varying float vA; void main() { vec3 q = (uM * position) * uS + uO; vec4 p = modelViewMatrix * vec4(q, 1.0); gl_Position = projectionMatrix * p; vA = uA * aW; gl_PointSize = uK * 1.7; }',
      fragmentShader: 'uniform vec3 uC; varying float vA; void main() { gl_FragColor = vec4(uC * vA, 0.0); }' });
    this.bgMat = cloudMat(); this.cloudMat = cloudMat();
    this.bg = new THREE.Points(new THREE.BufferGeometry(), this.bgMat); this.cloud = new THREE.Points(new THREE.BufferGeometry(), this.cloudMat);
    for (const o of [this.cloud, this.bg, this.lines, this.pts]) { o.frustumCulled = false; this.scene.add(o); }
    this.bg.visible = this.cloud.visible = false;
  }

  /** Something on the map may have ceased to exist. */
  mend() { if (this.selected && !this.sim.cat.lookup(this.selected)) this.selected = this.sim.cat.heir(this.selected); }
  setScale(s: ScaleName) { this.dist = s === 'system' ? this.systemExtent() : SCALES[s]; if (s === 'galaxy' && this.sim.loc.gal >= 0) this.dist = getGalaxy(this.sim.loc.gal)!.radius * 1.05 * KM_PER_LY; }
  scaleName(): ScaleName { const ly = this.dist / KM_PER_LY; return ly < 0.4 ? 'system' : ly < 9000 ? 'local' : ly < 6e5 ? 'galaxy' : 'universe'; }
  private systemExtent() { const s = this.sim.system; return s ? Math.max(2e7, ...s.bodies.filter((b) => !b.parent).map((b) => b.orbit ? Math.min(b.orbit.a, 6e8) : b.belt ? b.belt.a : b.boundary * 4)) : SCALES.system; }
  zoom(steps: number) { this.dist = clamp(this.dist * Math.pow(0.84, steps), MIN_D, MAX_D); }
  rotate(dx: number, dy: number) { this.yaw -= dx * 0.005; this.pitch = clamp(this.pitch + dy * 0.005, -1.5, 1.5); }

  private request() {
    const { sim } = this, gal = sim.loc.gal;
    if (gal < 0) return;
    const p = galaxyLy(sim.cat, sim.loc, sim.t);
    if (!this.localBusy && (!this.local || this.local.gal !== gal || len(sub(this.local.p, p)) > 60) && sim.speed < 200 * KM_PER_LY) {
      this.localBusy = true;
      void this.pool.run<'mapLocal'>({ kind: 'mapLocal', gal, p }).then((r) => {
        this.local = { gal, p, nodes: r.nodes }; this.localBusy = false;
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(r.background, 3)); g.setAttribute('aW', new THREE.BufferAttribute(new Float32Array(r.background.length / 3).fill(1), 1));
        this.bg.geometry.dispose(); this.bg.geometry = g;
      }, () => { this.localBusy = false; });
    }
    if (this.cloudGal !== gal && !this.cloudBusy) {
      this.cloudBusy = true;
      void this.pool.run<'mapGalaxy'>({ kind: 'mapGalaxy', gal, count: 15000 }).then((r) => {
        this.cloudGal = gal; this.cloudBusy = false;
        const n = r.pos.length / 4, a = new Float32Array(n * 3), w = new Float32Array(n);
        for (let i = 0; i < n; i++) { a.set(r.pos.subarray(i * 4, i * 4 + 3), i * 3); w[i] = r.pos[i * 4 + 3]; }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('aW', new THREE.BufferAttribute(w, 1));
        this.cloud.geometry.dispose(); this.cloud.geometry = g;
      }, () => { this.cloudBusy = false; });
    }
  }

  /** Collects what is visible at the distance D (km). */
  private collect(D: number, compact: boolean): MapNode[] {
    const { sim } = this, { cat } = sim, ly = D / KM_PER_LY, out: MapNode[] = [], seen = new Set<string>();
    const push = (id: string, type: string, name: string, rel: V3, size: number, rank: number, k = 1) => {
      if (seen.has(id) || k <= 0.02) return;
      const c = categoryOf(type);
      if (!compact && !this.filters.has(c) && id !== this.selected && id !== sim.target) return;
      seen.add(id);
      const col = c === 'finds' ? FIND_COL : c === 'colonies' ? COLONY_COL : COLORS[type as ObjType] ?? [0.8, 0.8, 0.85];
      out.push({ id, type, name, rel, col: mul(col, k), size, rank, x: 0, y: 0, visible: false, visited: sim.visited.has(id) });
    };
    const obj = (o: Obj, size: number, rank: number, k = 1) => push(o.id, o.type, o.name, sim.relTo(o), size, rank, k);
    // Always present: the target and the route.
    for (const id of [sim.target, this.selected, ...this.route.stops]) { const o = id ? cat.lookup(id) : null; if (o) obj(o, 11, 100); }
    if (this.ports && (!compact || ly > 0.05)) for (const p of this.ports()) { const o = cat.lookup(p.id); if (!o) continue; const d = len(sim.relTo(o)); if (d > D * 3 && !compact) continue; if (compact && d > D * 1.6) continue; obj(o, compact ? 7 : 8 + p.level, p.mine ? 88 : 72 + p.level * 3); const n = out[out.length - 1]; if (n?.id === p.id && p.hostile) n.col = [...HOSTILE_COL]; }
    const sys = sim.system, kSys = smooth(2, 0.05, ly);
    if (sys && kSys > 0) {
      for (const b of sys.bodies) {
        if (!cat.isVisible(b) || b.belt) continue;
        if (b.parent && D > (b.orbit?.a ?? 0) * 60) continue;
        const o = cat.bodyObj(sys, b);
        obj(o, b.key === '0' ? 15 : b.parent ? 6 : 8 + Math.min(5, b.radius / 14000), b.key === '0' ? 90 : b.parent ? 40 : 70, kSys);
      }
    }
    if (compact && ly < 0.05) return out;
    const kLoc = smooth(0.6, 5, ly) * smooth(12000, 3500, ly);
    if (this.local && this.local.gal === sim.loc.gal && kLoc > 0) {
      const me = galaxyLy(cat, sim.loc, sim.t);
      for (const n of this.local.nodes) {
        const real = n.name[0] === '@';
        push(n.id, cat.changed(n.id) ? cat.lookup(n.id)?.type ?? n.type : n.type, n.name, mul(sub(n.p, me), KM_PER_LY), 4.5 + clamp(Math.log10(n.lum + 1) * 0.9, 0, 4) + (real ? 1.5 : 0), real ? 60 : 20 + Math.log10(n.lum + 1), kLoc * (real ? 1 : 0.8));
      }
    }
    if (!compact) {
      for (const id of cat.known) { const o = cat.lookup(id); if (o) obj(o, 9, 65); }
      const kGal = smooth(1500, 9000, ly) * smooth(1.5e6, 4e5, ly);
      if (kGal > 0 && sim.loc.gal === 0) for (const o of cat.realSystems()) obj(o, 6, 35, kGal);
      if (kGal > 0 && sim.loc.gal >= 0) { const c = cat.lookup(`${sim.loc.gal}/c#0`); if (c) obj(c, 9, 55, kGal); }
      const kUni = smooth(9e4, 6e5, ly);
      if (kUni > 0) {
        const u = universeLy(cat, sim.loc, sim.t);
        for (const g of galaxies()) {
          const rel = sub(g.pos, u);
          if (len(rel) > ly * 3) continue;
          push(`G${g.idx}`, 'galaxy', g.name, mul(rel, KM_PER_LY), 5 + clamp(g.radius / 15000, 1, 6), g.name[0] === '@' ? 60 : 10, kUni);
        }
      }
    }
    return out;
  }

  private draw(nodes: MapNode[], D: number, focus: V3, up: V3, opt: { alpha: number; pointScale: number; compact: boolean }) {
    const { sim } = this, k = 1 / D, P = this.ptPos.array as Float32Array, C = this.ptCol.array as Float32Array;
    let n = 0, m = 0;
    const L = this.lnPos.array as Float32Array, LC = this.lnCol.array as Float32Array;
    const line = (a: V3, b: V3, c: V3, x: number, y = x) => {
      if (m + 2 > 9000) return;
      L.set(a, m * 3); L.set(b, m * 3 + 3); LC.set([...c, x], m * 4); LC.set([...c, y], m * 4 + 4); m += 2;
    };
    const at = (rel: V3): V3 => mul(sub(rel, focus), k);
    for (const o of nodes) {
      const p = at(o.rel);
      if (n >= 1400 || len(p) > 6) continue;
      P.set(p, n * 3); C.set([...o.col, o.size * (o.visited ? 1 : 0.94)], n * 4); n++;
      if (o.visited) {
        const e1 = norm(cross(up, [0.3, 0.2, 0.9])), e2 = cross(up, e1), r = 0.018;
        for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832, b = ((i + 1) / 12) * 6.2832; line(add(p, add(mul(e1, r * Math.cos(a)), mul(e2, r * Math.sin(a)))), add(p, add(mul(e1, r * Math.cos(b)), mul(e2, r * Math.sin(b)))), [0.55, 0.8, 0.7], 0.5); }
      }
    }
    // Reference plane: rings around the centre and stems that show height above it
    const e1 = norm(cross(up, [0.31, 0.17, 0.93])), e2 = cross(up, e1);
    for (const [r, a] of [[0.25, 0.10], [0.5, 0.12], [1, 0.16]]) for (let i = 0; i < 72; i++) {
      const x = (i / 72) * 6.2832, y = ((i + 1) / 72) * 6.2832;
      line(add(mul(e1, r * Math.cos(x)), mul(e2, r * Math.sin(x))), add(mul(e1, r * Math.cos(y)), mul(e2, r * Math.sin(y))), [0.75, 0.68, 0.55], a * (opt.compact ? 1.5 : 1));
    }
    for (const o of nodes) if (o.rank >= (opt.compact ? 60 : 55)) { const p = at(o.rel); if (len(p) < 2.2) { const h = p[0] * up[0] + p[1] * up[1] + p[2] * up[2]; line(p, sub(p, mul(up, h)), o.col, 0.30, 0.05); } }
    // Orbits
    const sys = sim.system;
    if (sys && D < 0.3 * KM_PER_LY) {
      const star = sim.relTo(sim.cat.bodyObj(sys, sys.bodies[0]));
      for (const b of sys.bodies) {
        if (!sim.cat.isVisible(b)) continue;
        if (b.belt) {
          for (const w of [-0.8, 0.8]) for (let i = 0; i < 90; i += 2) { const f = (j: number): V3 => at(add(star, qRot(b.axis, [(b.belt!.a + w * b.belt!.width) * Math.cos((j / 90) * 6.2832), 0, (b.belt!.a + w * b.belt!.width) * Math.sin((j / 90) * 6.2832)]))); const p = f(i); if (len(p) < 6) line(p, f(i + 1), [0.7, 0.6, 0.45], 0.16); }
          continue;
        }
        if (!b.orbit || (b.parent && D > b.orbit.a * 40)) continue;
        const parent = b.parent ? sys.byKey.get(b.parent)! : null, c = parent ? sim.relTo(sim.cat.bodyObj(sys, parent)) : star;
        const giant = parent?.planet && (parent.planet.kind === 'gasGiant' || parent.planet.kind === 'iceGiant');
        let prev: V3 | null = null;
        const S = b.orbit.e > 0.5 ? 160 : 90;
        for (let i = 0; i <= S; i++) {
          let p = orbitPos({ ...b.orbit, phase: i / S, period: 1 }, 0);
          p = !parent ? qRot(sys.tilt, p) : giant ? qRot(parent.axis, p) : p;
          const q = at(add(c, p));
          if (prev && len(q) < 8) line(prev, q, COLORS[b.type] ?? [0.7, 0.7, 0.7], 0.14);
          prev = q;
        }
      }
    }
    // Route
    let from: V3 = at([0, 0, 0]);
    for (const id of this.route.stops.slice(this.route.index)) {
      const o = sim.cat.lookup(id); if (!o) continue;
      const p = at(sim.relTo(o)); const f = (v: V3) => (len(v) > 8 ? mul(v, 8 / len(v)) : v);
      line(f(from), f(p), [1, 0.62, 0.3], 0.75); from = p;
    }
    // A sector the antenna hears something in: a cone from the ship
    if (opt.compact && this.echoes) for (const e of this.echoes()) {
      const n = norm(e.rel), a = norm(cross(n, Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), b = cross(n, a), w = Math.tan(Math.min(1.1, Math.max(0.05, e.spread))), R = 1 / Math.hypot(1, w), c: V3 = [0.45, 0.95, 0.72], k0 = 0.25 + 0.55 * e.power, rim = (i: number): V3 => mul(add(n, mul(add(mul(a, Math.cos(i * 0.2618)), mul(b, Math.sin(i * 0.2618))), w)), R);
      for (let i = 0; i < 24; i++) { line(rim(i), rim(i + 1), c, k0); if (i % 6 === 0) line([0, 0, 0], rim(i), c, 0.05, k0 * 0.8); }
    }
    // Ship: a small arrow
    const s = at([0, 0, 0]), F = sim.fwd, R = norm(cross(F, sim.up())), z = opt.compact ? 0.085 : 0.05;
    const tip = add(s, mul(F, z)), a = add(s, add(mul(F, -z * 0.6), mul(R, z * 0.5))), b = add(s, add(mul(F, -z * 0.6), mul(R, -z * 0.5)));
    for (const [x, y] of [[tip, a], [a, s], [s, b], [b, tip]] as [V3, V3][]) line(x, y, [1, 0.95, 0.85], 1);

    this.ptPos.needsUpdate = this.ptCol.needsUpdate = this.lnPos.needsUpdate = this.lnCol.needsUpdate = true;
    this.pts.geometry.setDrawRange(0, n); this.lines.geometry.setDrawRange(0, m);
    const pm = (this.pts.material as THREE.ShaderMaterial).uniforms; pm.uK.value = opt.pointScale; pm.uA.value = opt.alpha;
    (this.lines.material as THREE.ShaderMaterial).uniforms.uA.value = opt.alpha;

    // Background layers
    const ly = D / KM_PER_LY;
    const kb = this.local && this.local.gal === sim.loc.gal ? smooth(20, 150, ly) * smooth(14000, 4000, ly) : 0;
    this.bg.visible = kb > 0.01 && !!this.bg.geometry.getAttribute('position');
    if (this.bg.visible) {
      const me = galaxyLy(sim.cat, sim.loc, sim.t), o = at(mul(sub(this.local!.p, me), KM_PER_LY)), u = this.bgMat.uniforms;
      u.uO.value.set(...o); u.uS.value = KM_PER_LY * k; u.uA.value = 0.32 * kb * opt.alpha; u.uK.value = opt.pointScale; u.uC.value.set(0.75, 0.78, 0.95); u.uM.value.identity();
    }
    const kc = sim.loc.gal >= 0 && this.cloudGal === sim.loc.gal ? smooth(1500, 12000, ly) * smooth(1.2e7, 2e6, ly) : 0;
    this.cloud.visible = kc > 0.01;
    if (this.cloud.visible) {
      const g = getGalaxy(sim.loc.gal)!, me = galaxyLy(sim.cat, sim.loc, sim.t), o = at(mul(me, -KM_PER_LY)), u = this.cloudMat.uniforms;
      u.uO.value.set(...o); u.uS.value = g.radius * KM_PER_LY * k; u.uA.value = 0.30 * kc * opt.alpha; u.uK.value = opt.pointScale; u.uC.value.set(0.95, 0.85, 0.8);
      (u.uM.value as THREE.Matrix3).setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion(...g.rot)));
    }
  }
  /** Plane of the map: the ecliptic inside a system, the galactic disc further out. */
  private plane(D: number): V3 {
    const { sim } = this, sys = sim.system;
    if (sys && D < 0.3 * KM_PER_LY) return qRot(sys.tilt, [0, 1, 0]);
    return sim.loc.gal > 0 ? qRot(getGalaxy(sim.loc.gal)!.rot, [0, 1, 0]) : [0, 1, 0];
  }
  private place(q: Quat, back: number, aspect: number) {
    this.cam.aspect = aspect; this.cam.quaternion.set(...q); const p = qRot(q, [0, 0, back]); this.cam.position.set(...p); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld(true);
  }

  /** Corner hologram: the ship in the centre, turned to match its heading. Rectangle in CSS pixels, Y up. */
  renderHologram(x: number, y: number, size: number, dt: number) {
    const { sim } = this;
    this.request();
    const ext = this.systemExtent();
    let want = sim.loc.sys ? clamp(sim.scale * 7, 3e4, ext * 1.5) : sim.loc.gal >= 0 ? clamp(sim.scale * 12, 30 * KM_PER_LY, 1000 * KM_PER_LY) : clamp(sim.scale * 3, 3e5 * KM_PER_LY, 5e7 * KM_PER_LY);
    const t = sim.targetObj();
    if (t && t.sys === sim.loc.sys && t.sys) want = clamp(len(sim.relTo(t)) * 1.4, 3e4, ext * 2);
    this.holoDist *= Math.pow(want / this.holoDist, damp(1.4, dt));
    const D = this.holoDist, nodes = this.collect(D, true);
    this.draw(nodes, D, [0, 0, 0], this.plane(D), { alpha: 0.9, pointScale: this.gl.getPixelRatio() * 0.9, compact: true });
    this.place(qMul(sim.q, qAxis([1, 0, 0], -0.62)), 3.3, 1);
    const g = this.gl;
    g.setRenderTarget(null); g.setViewport(x, y, size, size); g.setScissor(x, y, size, size); g.setScissorTest(true);
    g.clearDepth(); g.render(this.scene, this.cam);
    g.setScissorTest(false); g.setViewport(0, 0, g.domElement.clientWidth, g.domElement.clientHeight);
  }
  renderFull(w: number, h: number, dt: number) {
    this.request();
    this.shown *= Math.pow(this.dist / this.shown, damp(6, dt));
    const D = this.shown, sel = this.selected ? this.sim.cat.lookup(this.selected) : null;
    // Zooming in on a selected object brings it to the centre; from afar the ship is the centre.
    const s = sel ? this.sim.relTo(sel) : ([0, 0, 0] as V3), sys = this.sim.system;
    let want: V3 = sel && len(s) < D * 40 ? s : [0, 0, 0];
    if (!sel && sys && this.scaleName() === 'system') want = this.sim.relTo(this.sim.cat.bodyObj(sys, sys.bodies[0]));
    if (this.scaleName() === 'galaxy' && this.sim.loc.gal >= 0) want = mul(galaxyLy(this.sim.cat, this.sim.loc, this.sim.t), -KM_PER_LY);
    this.focus = len(sub(want, this.focus)) > D * 60 ? want : add(this.focus, mul(sub(want, this.focus), damp(5, dt)));
    this.nodes = this.collect(D, false);
    const up = this.plane(D);
    this.draw(this.nodes, D, this.focus, up, { alpha: 1, pointScale: this.gl.getPixelRatio(), compact: false });
    const q = qMul(qMul(qFromNormal(up, this.yaw), qAxis([1, 0, 0], -this.pitch)), [0, 0, 0, 1]);
    this.place(q, 3.1, w / h);
    const g = this.gl;
    g.setRenderTarget(null); g.clearDepth(); g.render(this.scene, this.cam);
    // Screen positions for labels and picking
    const f = 1 / Math.tan((this.cam.fov * Math.PI) / 360), inv = qConj(q), cp: V3 = [this.cam.position.x, this.cam.position.y, this.cam.position.z];
    for (const n of this.nodes) {
      const p = qRot(inv, sub(mul(sub(n.rel, this.focus), 1 / D), cp)), z = -p[2];
      n.visible = z > 0.05; n.x = (0.5 + ((p[0] / z) * f) / (w / h) / 2) * w; n.y = (0.5 - ((p[1] / z) * f) / 2) * h;
      if (n.x < 0 || n.x > w || n.y < 0 || n.y > h) n.visible = false;
    }
  }
  open() { this.shown = this.dist; this.focus = [0, 0, 0]; }
  pick(x: number, y: number): MapNode | null {
    let best: MapNode | null = null, bd = 20;
    for (const n of this.nodes) { if (!n.visible) continue; const d = Math.hypot(n.x - x, n.y - y) - Math.min(4, n.rank * 0.04); if (d < bd) { bd = d; best = n; } }
    return best;
  }
}
