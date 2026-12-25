import * as THREE from 'three';
import { dist, len, smooth, sub, type V3 } from '../core/math';
import { galaxyMaterial, makeGalaxySprites, nebulaMaterial, setGalaxy } from '../bodies/deep';
import { galaxies, getGalaxy } from '../universe/galaxies';
import { dsosNear } from '../universe/stars';
import type { Dso } from '../universe/types';
import type { StarField } from '../worker/protocol';
import type { Pool } from '../worker/pool';
import { boxMesh, COMMON, quadMaterial, quadMesh, SHARED } from './glsl';
import type { Preset } from './presets';

const MAX_STARS = 90000;

/** Buffer with the stars of one region. */
export class StarCloud {
  readonly points: THREE.Points;
  readonly mat: THREE.ShaderMaterial;
  field: StarField | null = null;
  private col = new THREE.BufferAttribute(new Float32Array(MAX_STARS * 4), 4); private beat = new THREE.BufferAttribute(new Float32Array(MAX_STARS * 4), 4);
  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('aCol', this.col); g.setAttribute('aBeat', this.beat); g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...SHARED, uOff: { value: new THREE.Vector3() }, uScale: { value: 1 }, uHide: { value: 0 }, uGain: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 aBeat; uniform float uTime;
        float rnd1(float x) { return fract(sin(x * 91.7 + 4.1) * 43758.5453); }
        // Shallow dips: the same ones on every turn, or one here and there.
        float beat() {
          float t = uTime * aBeat.x + aBeat.z, l = 0.0;
          if (aBeat.w < 1.5) { for (int i = 0; i < 9; i++) { float k = float(i) + aBeat.z * 97.0, c = fract((float(i) + 0.75 * rnd1(k)) / 9.0), w = 0.0022 + 0.0065 * rnd1(k + 31.0), d = abs(fract(t - c + 0.5) - 0.5) / w; l += (0.35 + 0.65 * rnd1(k + 57.0)) * exp(-d * d); } }
          else for (int i = -1; i < 2; i++) { float k = floor(t) + float(i), h = rnd1(k + aBeat.z * 53.0), c = k + 0.2 + 0.6 * rnd1(k + 7.0), d = (t - c) / (0.05 + 0.13 * rnd1(k + 19.0)); l += step(0.42, h) * (0.3 + 0.7 * rnd1(k + 41.0)) * exp(-d * d); }
          return min(l, 1.2) * aBeat.y;
        }
        attribute float aLum; attribute vec4 aCol; uniform vec3 uOff; uniform float uScale, uHide, uGain; varying vec3 vC; varying float vS;
        void main() {
          vec3 p = position.xyz - uOff; float d = max(length(p), 1e-6);
          float flux = aLum / (d * d);
          float b = pow(flux * 3000.0, 0.45) * 0.115 * uGain;
          b *= (1.0 - smoothstep(0.72, 1.0, d / aCol.a)) * smoothstep(uHide * 0.98, uHide * 1.02 + 1e-7, d);
          // A star that has exploded outshines all the others.
          bool nova = aBeat.w > 2.5; b = min(b, nova ? 70.0 : 14.0);
          if (aBeat.y > 0.0) b *= 1.0 - beat() * smoothstep(34.0, 27.0, d);
          float s = (1.0 + 1.2 * log2(1.0 + b * 2.2)) * (nova ? 1.0 + 0.9 * smoothstep(5.0, 40.0, b) : 1.0);
          vS = s; gl_PointSize = s * uScale + 0.6; vC = aCol.rgb * b;
          vC = mix(vC, vec3(dot(vC, vec3(0.33))), 0.22);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p / d, 1.0); gl_Position.z = 0.0;
          if (b < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: COMMON + /* glsl */ `varying vec3 vC; varying float vS;
        void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r2 = dot(q, q); if (r2 > 1.0) discard;
          float core = exp(-r2 * (2.4 + vS * 0.9)), halo = pow(1.0 - r2, 3.0) * 0.16; gl_FragColor = vec4(vC * (core * 2.2 + halo), 0.0); }`,
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    // Position and luminosity share one interleaved buffer.
    const ib = new THREE.InterleavedBuffer(new Float32Array(MAX_STARS * 4), 4);
    ib.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0));
    g.setAttribute('aLum', new THREE.InterleavedBufferAttribute(ib, 1, 3));
    this.col.setUsage(THREE.DynamicDrawUsage); this.beat.setUsage(THREE.DynamicDrawUsage);
    this.ib = ib;
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
  }
  private ib: THREE.InterleavedBuffer;
  set(f: StarField) {
    const n = Math.min(f.count, MAX_STARS);
    (this.ib.array as Float32Array).set(f.pos.subarray(0, n * 4)); (this.col.array as Float32Array).set(f.col.subarray(0, n * 4));
    this.ib.clearUpdateRanges(); this.ib.addUpdateRange(0, n * 4); this.ib.needsUpdate = true;
    this.col.clearUpdateRanges(); this.col.addUpdateRange(0, n * 4); this.col.needsUpdate = true;
    (this.beat.array as Float32Array).set(f.beat.subarray(0, n * 4)); this.beat.clearUpdateRanges(); this.beat.addUpdateRange(0, n * 4); this.beat.needsUpdate = true;
    this.points.geometry.setDrawRange(0, n);
    this.field = f;
  }
  at(p: V3) {
    const a = this.field?.anchor;
    if (a) (this.mat.uniforms.uOff.value as THREE.Vector3).set(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
  }
}

export interface Viewpoint { gal: number; /** Position in the galaxy, ly. */ p: V3; /** Universe position, ly. */ u: V3; hide: number }

/** Galaxy and large nebulae around one point, drawn once and shown until the ship has moved away from it. */
interface VolumeCube { rt: THREE.WebGLCubeRenderTarget; view: Viewpoint; ids: Set<string>; key: string; /** The ship may move this far before the picture is wrong, ly. */ reach: number; step: number }
/** Side of a tile of the cube, passes with shifted samples, seconds of a change between two pictures. */
const TILE = 256, PASSES = 4, FADE = 0.45;
/** The picture of a fast flight is wider than the screen, so that it can be turned while the next one is being made. */
const WIDE = 1.14;
/** A nebula of this apparent radius in pixels goes to the coarse volumetric pass. */
const LARGE = 34;

/** Everything outside the current system: galaxies, nebulae and stars. Can be drawn from any point into any target. */
export class Background {
  readonly stars = new StarCloud();
  private farStars = new StarCloud();
  private scene = new THREE.Scene();
  private volScene = new THREE.Scene();
  private sprites = makeGalaxySprites();
  private composite: THREE.ShaderMaterial;
  private galMat: THREE.ShaderMaterial;
  private galMesh: THREE.Mesh;
  private nebulae = new Map<string, { d: Dso; mesh: THREE.Mesh; mat: THREE.ShaderMaterial }>();
  private discs = new Map<number, THREE.DataTexture>();
  private pendingDiscs = new Set<number>();
  /** Volumes of a fast flight: the picture that is shown and the one that is drawn in two halves. */
  private vol: { rt: THREE.WebGLRenderTarget; inv: THREE.Matrix3; tan: THREE.Vector2 }[] = [];
  private wide = new THREE.PerspectiveCamera(); private half = 0; private stale = true;
  private shown: VolumeCube | null = null; private older: VolumeCube | null = null; private making: VolumeCube | null = null; private spare: THREE.WebGLCubeRenderTarget | null = null;
  /** 0..1: from the older cube to the present one, and how much of the direct picture is seen. */
  private change = 1; private direct = 1; private last = 0; private rest = 0;
  private tile: THREE.WebGLRenderTarget; private tileScene = new THREE.Scene(); private tileMat: THREE.ShaderMaterial[]; private tileQuad: THREE.Mesh; private rig: THREE.CubeCamera | null = null;
  private cubeVol: THREE.WebGLRenderTarget;
  private busy = false;
  private lastField: { gal: number; p: V3 } | null = null;
  private blank: THREE.DataTexture; private noCube: THREE.CubeTexture;
  private dsoCache: { key: string; list: Dso[] } = { key: '', list: [] };
  /** Finishes the cube at once instead of a tile per frame: while nobody is watching. */
  hurry = false;

  constructor(private gl: THREE.WebGLRenderer, private pool: Pool, private q: Preset) {
    const mk = (w: number, h: number) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    for (let i = 0; i < 2; i++) this.vol.push({ rt: mk(4, 4), inv: new THREE.Matrix3(), tan: new THREE.Vector2(1, 1) });
    this.cubeVol = mk(256, 256); this.tile = mk(TILE, TILE);
    this.blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.blank.needsUpdate = true;
    const px = () => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); t.needsUpdate = true; return t; };
    this.noCube = new THREE.CubeTexture([px(), px(), px(), px(), px(), px()] as never); this.noCube.needsUpdate = true;
    this.composite = quadMaterial(/* glsl */ `uniform sampler2D uVol; uniform samplerCube uOld, uNew; uniform mat4 uEye; uniform mat3 uToVol; uniform vec2 uTan, uVolTan; uniform float uChange, uDirect;
      void main() {
        vec3 d = mat3(uEye) * vec3((vUv * 2.0 - 1.0) * uTan, -1.0); vec4 c = vec4(0.0);
        if (uDirect < 1.0) { c = uChange > 0.0 ? textureLod(uNew, d, 0.0) : vec4(0.0); if (uChange < 1.0) c = mix(textureLod(uOld, d, 0.0), c, uChange); }
        // The picture of a fast flight may be a few frames old: it is turned to where the camera looks now.
        if (uDirect > 0.0) { vec3 l = uToVol * d; c = mix(c, texture2D(uVol, clamp(l.xy / max(-l.z, 1e-3) / uVolTan * 0.5 + 0.5, 0.0, 1.0)), uDirect); }
        gl_FragColor = c; }`,
      { uVol: { value: this.vol[0].rt.texture }, uOld: { value: this.noCube }, uNew: { value: this.noCube }, uEye: { value: new THREE.Matrix4() }, uToVol: { value: new THREE.Matrix3() }, uTan: { value: new THREE.Vector2(1, 1) }, uVolTan: { value: new THREE.Vector2(1, 1) }, uChange: { value: 1 }, uDirect: { value: 1 } }, 'over');
    this.tileMat = (['none', 'add'] as const).map((b) => quadMaterial(`uniform sampler2D uVol; void main() { gl_FragColor = texture2D(uVol, vUv) / ${PASSES}.0; }`, { uVol: { value: this.tile.texture } }, b));
    this.tileQuad = quadMesh(this.tileMat[0]); this.tileScene.add(this.tileQuad);
    this.galMat = galaxyMaterial(q.galSteps); this.galMesh = boxMesh(this.galMat);
    this.galMat.uniforms.uDisc.value = this.blank;
    this.volScene.add(this.galMesh);
    const comp = quadMesh(this.composite);
    this.sprites.mesh.renderOrder = 0; comp.renderOrder = 1; this.stars.points.renderOrder = 2; this.farStars.points.renderOrder = 2;
    this.scene.add(this.sprites.mesh, comp, this.stars.points, this.farStars.points);
    this.farStars.points.visible = false;
  }
  get scenes() { return [this.scene, this.volScene, this.tileScene]; }
  setPreset(q: Preset) {
    this.q = q;
    this.galMat.defines.STEPS = q.galSteps; this.galMat.needsUpdate = true;
    for (const n of this.nebulae.values()) { n.mesh.removeFromParent(); n.mat.dispose(); }
    this.nebulae.clear(); this.lastField = null; this.forget();
  }
  /** Throws away the kept pictures of the volumes. */
  private forget() {
    for (const c of [this.shown, this.older, this.making]) c?.rt.dispose(); this.spare?.dispose();
    this.shown = this.older = this.making = this.spare = null; this.direct = this.change = 1; this.stale = true;
  }
  resize(w: number, h: number) { for (const v of this.vol) v.rt.setSize(Math.max(2, Math.ceil((w * WIDE) / this.q.volDiv)), Math.max(2, Math.ceil((h * WIDE) / this.q.volDiv))); this.stale = true; }

  /** World time and exploded stars of a galaxy. Set by the renderer. */
  sky: (gal: number) => { t: number; now: { sid: string; lum: number; temp: number }[] } = () => ({ t: 0, now: [] });
  /** The sky has changed: the star field is made anew at the next chance. */
  renew() { this.lastField = null; }
  /** Requests a new star field when the ship has moved far enough. */
  follow(v: Viewpoint, speedLy: number) {
    if (v.gal < 0) { if (this.stars.field) { this.stars.points.visible = false; } this.lastField = null; return; }
    const moved = !this.lastField || this.lastField.gal !== v.gal || dist(this.lastField.p, v.p) > Math.max(3, speedLy * 0.08);
    if (moved && !this.busy) {
      this.busy = true; const at = { gal: v.gal, p: [...v.p] as V3 };
      void this.pool.run<'stars'>({ kind: 'stars', gal: v.gal, p: v.p, amount: this.q.stars, speedLy, ...this.sky(v.gal) }).then((f) => {
        this.stars.set(f); this.stars.points.visible = true; this.lastField = at; this.busy = false;
      }, () => { this.busy = false; });
    }
  }
  private disc(idx: number): THREE.DataTexture | null {
    const t = this.discs.get(idx);
    // The one in use moves to the end, so that it is never the one thrown away.
    if (t) { this.discs.delete(idx); this.discs.set(idx, t); return t; }
    if (!this.pendingDiscs.has(idx)) {
      this.pendingDiscs.add(idx);
      void this.pool.run<'galaxy'>({ kind: 'galaxy', gal: idx, size: this.q.volSteps > 30 ? 1024 : 512 }).then((r) => {
        const x = new THREE.DataTexture(r.data as Uint8Array<ArrayBuffer>, r.size, r.size);
        x.magFilter = x.minFilter = THREE.LinearFilter; x.needsUpdate = true;
        if (this.discs.size > 5) { const k = this.discs.keys().next().value as number; this.discs.get(k)!.dispose(); this.discs.delete(k); }
        this.discs.set(idx, x); this.pendingDiscs.delete(idx);
      });
    }
    return null;
  }
  preload(gal: number) { if (gal >= 0) this.disc(gal); }

  /** The galaxy drawn as a volume from this point, or -1. */
  private nearest(v: Viewpoint) {
    let gi = v.gal, best = 0.045;
    if (gi < 0) for (const g of galaxies()) { const a = g.radius / Math.max(dist(g.pos, v.u), 1); if (a > best) { best = a; gi = g.idx; } }
    return gi;
  }
  /** Nebulae large enough to be seen, the biggest ones only, small ones first. `a` is the apparent radius. */
  private seen(v: Viewpoint): { d: Dso; a: number }[] {
    if (v.gal < 0) return [];
    const key = `${v.gal}:${v.p.map((x) => Math.round(x / 200)).join()}`;
    if (this.dsoCache.key !== key) this.dsoCache = { key, list: dsosNear(getGalaxy(v.gal)!, v.p, 6500) };
    return this.dsoCache.list.map((d) => ({ d, a: d.radius / Math.max(dist(d.pos, v.p), d.radius * 0.5) })).filter((x) => x.a > 0.0035 || (x.d.real !== undefined && x.a > 0.0006))
      .sort((a, b) => b.a - a.a).slice(0, 9).reverse();
  }
  /** Puts everything in place for a look from a point. `held`: nebulae that a cube shows already; the others are drawn sharply. */
  private prepare(v: Viewpoint, pixels: number, cloud: StarCloud, held: Set<string> | null = null, only = false) {
    this.sprites.update(v.u); this.sprites.mat.uniforms.uPx.value = SHARED.uPix.value;
    // The nearest galaxy is a volume, the others are sprites.
    const gi = this.nearest(v), g = gi >= 0 ? getGalaxy(gi) : null, tex = g && this.disc(gi);
    this.galMesh.visible = !!(g && tex);
    const f = this.sprites.mat.uniforms.uFade.value as THREE.Vector2;
    // From inside, the flat picture of the own galaxy would cover half of the sky: hidden even while its volume is loading.
    f.set(v.gal >= 0 ? this.sprites.indexOf(v.gal) : -1, 0);
    if (g && tex) {
      setGalaxy(this.galMat, g, tex);
      const rel = v.gal === gi ? v.p : sub(v.u, g.pos), R = g.radius;
      const a = R / Math.max(len(rel), 1), blend = v.gal >= 0 ? 1 : Math.min(1, (a - 0.045) / 0.03);
      f.set(this.sprites.indexOf(gi), 1 - blend);
      // The eye adapts: from inside the band is seen edge-on and is much brighter than a disc from above.
      const depth = Math.max(0, 1 - Math.hypot(rel[0], rel[1], rel[2]) / R);
      this.galMat.uniforms.uGain.value = blend * (0.95 - 0.72 * Math.min(1, depth * 2.5)) * (1 - 0.62 * smooth(0.72, 0.98, depth));
      this.galMat.uniforms.uFine.value = only && this.q.volSteps > 30 ? 1 : 0;
      this.galMat.uniforms.uDeep.value = v.gal >= 0 && g.kind !== 'elliptical' ? smooth(0.80, 0.985, depth) : 0;
      this.galMat.uniforms.uCam.value.set(rel[0] / R, rel[1] / R, rel[2] / R);
      this.galMesh.position.set(-rel[0] / R, -rel[1] / R, -rel[2] / R);
      const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion(...g.rot).invert());
      (this.galMat.uniforms.uRot.value as THREE.Matrix3).setFromMatrix4(m);
    }
    const want = new Set<string>();
    this.seen(v).forEach(({ d, a }, i) => {
      want.add(d.id);
      let n = this.nebulae.get(d.id);
      if (!n) { const mat = nebulaMaterial(d, this.q.volSteps); n = { d, mat, mesh: boxMesh(mat) }; this.nebulae.set(d.id, n); }
      const c = d.type === 'cluster' || d.type === 'globular';
      n.mat.uniforms.uFine.value = only && this.q.volSteps > 30 ? 1 : 0;
      n.mat.uniforms.uGain.value = c ? (d.type === 'cluster' ? 0.35 : 0.8) * Math.min(1, 0.04 / a) : Math.min(0.85, 0.5 + 5 * a);
      // Small ones are drawn at full resolution, large ones in the coarse volumetric pass.
      ((held && !only) || (!only && a / SHARED.uPix.value < LARGE) ? this.scene : this.volScene).add(n.mesh);
      n.mesh.renderOrder = 1.1 + i * 0.01; n.mesh.visible = only ? held!.has(d.id) : !held?.has(d.id);
      const k = 1 / d.radius;
      n.mat.uniforms.uCam.value.set((v.p[0] - d.pos[0]) * k, (v.p[1] - d.pos[1]) * k, (v.p[2] - d.pos[2]) * k);
      n.mesh.position.copy(n.mat.uniforms.uCam.value).negate();
    });
    for (const [id, n] of this.nebulae) if (!want.has(id)) { n.mesh.visible = false; if (this.nebulae.size > 24) { n.mesh.removeFromParent(); n.mat.dispose(); this.nebulae.delete(id); } }
    cloud.at(v.p); cloud.mat.uniforms.uHide.value = v.hide; cloud.mat.uniforms.uScale.value = pixels;
    this.stars.points.visible = cloud === this.stars && !!cloud.field && v.gal === cloud.field.gal;
    this.farStars.points.visible = cloud === this.farStars && !!cloud.field;
  }

  // ---- Volumes: inside a system and in slow flight they are drawn once into a cube, a tile per frame ----
  /** What a cube from this point would show and how far it stays right. Null while the galaxy is still loading. */
  private plan(v: Viewpoint): { key: string; ids: Set<string>; reach: number } | null {
    const gi = this.nearest(v); if (gi >= 0 && !this.disc(gi)) return null;
    const ids = new Set<string>(), held = this.shown?.ids; let reach = Infinity;
    // Sizes are compared with a pixel of the calm view: the wider angle of a warp must not start the work again.
    for (const { d, a } of this.seen(v)) if (a > LARGE * this.pixel * (held?.has(d.id) ? 0.8 : 1)) { ids.add(d.id); reach = Math.min(reach, 0.0022 * Math.max(dist(d.pos, v.p) - d.radius * 0.7, d.radius * 0.3)); }
    if (gi >= 0) { const g = getGalaxy(gi)!; reach = Math.min(reach, v.gal >= 0 ? 2.5 : 0.0015 * Math.max(dist(g.pos, v.u) - g.radius, g.radius * 0.1)); }
    return { key: `${gi}:${[...ids].sort().join()}`, ids, reach };
  }
  /** Angular size of a pixel of the screen when nothing widens the view. */
  pixel = 0.001;
  private away(c: VolumeCube, v: Viewpoint) { return c.view.gal !== v.gal ? Infinity : v.gal >= 0 ? dist(c.view.p, v.p) : dist(c.view.u, v.u); }
  /** Everything that lasts has been drawn: from now on the sky costs next to nothing. */
  get settled() { return !!this.shown && !this.making && this.direct === 0; }
  private volumes(v: Viewpoint, speedLy: number, dt: number) {
    const p = this.plan(v), size = this.q.volCube, tiles = 6 * Math.ceil(size / TILE) ** 2 * PASSES;
    const ok = (c: VolumeCube | null) => !!c && !!p && c.key === p.key && this.away(c, v) < c.reach;
    // In a fast flight a cube would be out of date before it is finished.
    const slow = !!p && speedLy * (tiles / 60 / this.q.volRate) < p.reach * 0.8;
    if (this.making && (!slow || this.making.key !== p!.key || this.away(this.making, v) > this.making.reach * 0.6)) { this.spare?.dispose(); this.spare = this.making.rt; this.making = null; }
    if (slow && !this.making && this.change === 1 && !(ok(this.shown) && this.away(this.shown!, v) < this.shown!.reach * 0.5)) {
      const rt = this.spare ?? new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
      this.spare = null; this.making = { rt, view: { gal: v.gal, p: [...v.p], u: [...v.u], hide: v.hide }, ids: p!.ids, key: p!.key, reach: p!.reach, step: 0 };
    }
    for (let i = this.hurry ? tiles : this.q.volRate; i > 0 && this.making; i--) if (this.paint(this.making) >= tiles) {
      this.older = this.shown; this.shown = this.making; this.making = null; this.change = this.older && this.direct < 1 && !this.hurry ? 0 : 1;
    }
    if (this.change < 1) this.change = Math.min(1, this.change + dt / FADE);
    if (this.change === 1 && this.older) { this.spare?.dispose(); this.spare = this.older.rt; this.older = null; }
    // The second cube is only kept while the ship is on its way.
    this.rest = this.making || this.older ? 0 : this.rest + dt; if (this.rest > 4 && this.spare) { this.spare.dispose(); this.spare = null; }
    const good = ok(this.shown) || (!!this.shown && !!this.making && !!p && this.away(this.shown, v) < p.reach * 3);
    this.direct = this.hurry && good ? 0 : Math.max(0, Math.min(1, this.direct + (good ? -dt : dt * 2) / FADE)); if (!this.shown) this.direct = 1;
  }
  /** Draws the next tile and returns how many are done. */
  private paint(c: VolumeCube): number {
    const { gl } = this, n = Math.ceil(c.rt.width / TILE), i = c.step++, pass = i % PASSES, k = Math.floor(i / PASSES), face = Math.floor(k / (n * n)), x = k % n, y = Math.floor(k / n) % n, pix = SHARED.uPix.value;
    if (!this.rig) { this.rig = new THREE.CubeCamera(0.002, 20000, c.rt); this.rig.coordinateSystem = THREE.WebGLCoordinateSystem; this.rig.updateCoordinateSystem(); this.rig.updateMatrixWorld(true); }
    SHARED.uPix.value = Math.PI / 2 / c.rt.width; SHARED.uShift.value = [0, 0.5, 0.25, 0.75][pass];
    this.prepare(c.view, 1, this.stars, c.ids, true);
    this.tile.viewport.set(-x * TILE, -y * TILE, c.rt.width, c.rt.width); gl.setRenderTarget(this.tile); gl.clear(); gl.render(this.volScene, this.rig.children[face] as THREE.Camera);
    SHARED.uPix.value = pix; SHARED.uShift.value = 0;
    this.tileQuad.material = this.tileMat[pass ? 1 : 0]; c.rt.viewport.set(x * TILE, y * TILE, TILE, TILE); gl.setRenderTarget(c.rt, face); gl.render(this.tileScene, this.wide);
    return c.step;
  }
  /** Fast flight: half of the picture per frame, all of it when there is nothing suitable to turn. */
  private straight(cam: THREE.PerspectiveCamera) {
    const { gl, wide } = this, [show, back] = this.vol, P = cam.projectionMatrix.elements, tan = this._t.set(1 / P[0], 1 / P[5]);
    const turned = this._q.setFromRotationMatrix(cam.matrixWorld).angleTo(this._last), whole = this.stale || turned > (WIDE - 1) * Math.min(tan.x, tan.y) * 0.8;
    if (whole || !this.half) {
      wide.copy(cam, false); wide.fov = 2 * Math.atan(tan.y * WIDE) * 180 / Math.PI; wide.updateProjectionMatrix(); wide.updateMatrixWorld(true); this._next.copy(this._q);
      back.inv.setFromMatrix4(cam.matrixWorld).transpose(); back.tan.copy(tan).multiplyScalar(WIDE);
    }
    const w = back.rt.width, h = back.rt.height, m = h >> 1;
    back.rt.scissorTest = !whole; back.rt.scissor.set(0, this.half ? m : 0, w, this.half ? h - m : m);
    gl.setRenderTarget(back.rt); gl.clear(); gl.render(this.volScene, wide);
    if (whole || this.half) { this.vol = [back, show]; this._last.copy(this._next); this.half = 0; this.stale = false; } else this.half = 1;
  }
  private _t = new THREE.Vector2(); private _q = new THREE.Quaternion(); private _last = new THREE.Quaternion(); private _next = new THREE.Quaternion();
  private eye(cam: THREE.Camera) { const u = this.composite.uniforms, P = cam.projectionMatrix.elements; (u.uEye.value as THREE.Matrix4).copy(cam.matrixWorld); u.uTan.value.set(1 / P[0], 1 / P[5]); }

  /** Draws the sky into the current HDR target. */
  render(cam: THREE.PerspectiveCamera, target: THREE.WebGLRenderTarget, v: Viewpoint, starScale: number, speedLy = 0, clear = true) {
    const u = this.composite.uniforms, now = SHARED.uTime.value, dt = Math.min(0.1, Math.max(0, now - this.last)); this.last = now;
    this.volumes(v, speedLy, dt);
    const cubes = this.direct < 1 ? this.shown : null;
    if (this.direct > 0) {
      this.prepare(v, starScale, this.stars, null);
      this.straight(cam);
      const s = this.vol[0]; u.uVol.value = s.rt.texture; (u.uToVol.value as THREE.Matrix3).copy(s.inv); u.uVolTan.value.copy(s.tan);
    } else { this.stale = true; this.half = 0; }
    // While both pictures are seen, a nebula of the cube must not be drawn a second time.
    if (cubes) this.prepare(v, starScale, this.stars, cubes.ids);
    this.cubes(this.direct); this.eye(cam);
    this.gl.setRenderTarget(target); if (clear) this.gl.clear();
    this.gl.render(this.scene, cam);
  }
  private cubes(direct: number) {
    const u = this.composite.uniforms; u.uDirect.value = direct; u.uChange.value = this.change;
    u.uNew.value = this.shown?.rt.texture ?? this.noCube; u.uOld.value = this.older?.rt.texture ?? this.noCube;
  }

  /** Renders the sky around a point into a cube map, one face per call of `next`. */
  skyCube(v: Viewpoint, size: number, far: boolean, front?: Front): SkyCube { return new SkyCube(this, v, size, far, front); }
  async loadFar(v: Viewpoint) {
    const f = await this.pool.run<'stars'>({ kind: 'stars', gal: v.gal, p: v.p, amount: 0.6, speedLy: 0, ...this.sky(v.gal) });
    this.farStars.set(f);
    this.disc(v.gal);
  }
  /** Everything needed for a lasting picture of the sky has arrived: the galaxy and the stars of this place. */
  hereReady(v: Viewpoint) {
    if (v.gal < 0) return true;
    const l = this.lastField;
    return !!this.disc(v.gal) && !!l && l.gal === v.gal && dist(l.p, v.p) <= 3.5;
  }
  farReady(v: Viewpoint) { return this.discs.has(v.gal); }
  renderFace(rt: THREE.WebGLCubeRenderTarget, face: number, cam: THREE.Camera, v: Viewpoint, far: boolean, front?: Front) {
    const { gl } = this, pix = SHARED.uPix.value, u = this.composite.uniforms, off = this.stars.mat.uniforms.uOff.value.clone();
    SHARED.uPix.value = Math.PI / 2 / rt.height;
    const c = !far && this.shown && this.away(this.shown, v) < this.shown.reach ? this.shown : null;
    this.prepare(v, rt.height / 900, far ? this.farStars : this.stars, c?.ids ?? null);
    if (c) { this.cubes(0); u.uChange.value = 1; } else {
      SHARED.uPix.value = pix * (rt.height / this.cubeVol.height); gl.setRenderTarget(this.cubeVol); gl.clear(); gl.render(this.volScene, cam); SHARED.uPix.value = Math.PI / 2 / rt.height;
      const P = cam.projectionMatrix.elements; u.uVol.value = this.cubeVol.texture; (u.uToVol.value as THREE.Matrix3).setFromMatrix4(cam.matrixWorld).transpose(); u.uVolTan.value.set(1 / P[0], 1 / P[5]); u.uDirect.value = 1;
    }
    this.eye(cam); gl.setRenderTarget(rt, face); gl.clear(); gl.render(this.scene, cam);
    if (front) { gl.setRenderTarget(rt, face); front.draw(cam, rt.height); }
    this.stars.mat.uniforms.uOff.value.copy(off);
    SHARED.uPix.value = pix;
  }
}

/** What stands in front of the distant sky, and whether it is drawn completely by now. */
export interface Front { draw(cam: THREE.Camera, size: number): void; settled(): boolean }
const REFRESH = 25;

export class SkyCube {
  readonly rt: THREE.WebGLCubeRenderTarget;
  private rig: THREE.CubeCamera;
  private face = 0; private whole = true; private done = 0;
  /** All six faces have been drawn at least once. */
  ready = false;
  private loaded = true;
  constructor(private bg: Background, readonly view: Viewpoint, size: number, private far: boolean, private front?: Front) {
    this.rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: !!front });
    this.rig = new THREE.CubeCamera(0.002, 20000, this.rt);
    this.rig.coordinateSystem = THREE.WebGLCoordinateSystem; this.rig.updateCoordinateSystem(); this.rig.updateMatrixWorld(true);
    if (far) { this.loaded = false; void bg.loadFar(view).then(() => { this.loaded = true; }); }
  }
  /** Draws one face. A picture with bodies is repeated until all of them are there and refreshed now and then. */
  next() {
    if ((this.ready && !this.front) || !this.loaded || !(this.far ? this.bg.farReady(this.view) : this.bg.hereReady(this.view))) return;
    if (this.done && Math.abs(SHARED.uTime.value - this.done) < REFRESH) return;
    this.bg.renderFace(this.rt, this.face, this.rig.children[this.face] as THREE.Camera, this.view, this.far, this.front);
    if (this.front && !this.front.settled()) this.whole = false;
    if (++this.face < 6) return;
    this.face = 0; this.ready = true; this.done = this.whole ? SHARED.uTime.value || 1e-3 : 0; this.whole = true;
  }
  dispose() { this.rt.dispose(); }
}
