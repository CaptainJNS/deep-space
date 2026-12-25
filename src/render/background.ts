import * as THREE from 'three';
import { dist, len, smooth, sub, type V3 } from '../core/math';
import { galaxyMaterial, makeGalaxySprites, nebulaMaterial, setGalaxy } from '../bodies/deep';
import { galaxies, getGalaxy } from '../universe/galaxies';
import { dsosNear } from '../universe/stars';
import type { Dso } from '../universe/types';
import type { StarField } from '../worker/protocol';
import type { Pool } from '../worker/pool';
import { makeSimple, setSimple } from '../bodies/simple';
import { boxMesh, COMMON, quadMaterial, quadMesh, SHARED } from './glsl';
import { cut, drawParts, PORTION, split, whole } from './portions';
import type { Preset } from './presets';
import type { Drawn, Kind, Shaders } from './shaders';
import { cubeBytes, targetBytes, type Vram } from './vram';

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
interface VolumeCube { rt: THREE.WebGLCubeRenderTarget; view: Viewpoint; ids: Set<string>; key: string; /** The ship may move this far before the picture is wrong, ly. */ reach: number; step: number; /** Tile side, tiles in all, tiles per frame, ms for one tile. */ side: number; tiles: number; per: number; ms: number }
/** Largest side of a tile of the cube, seconds of a change between two pictures, ms a frame may give to the cube. */
const TILE = 256, FADE = 0.45, SHARE = 12;
const NONE: Set<string> = new Set();
/** The picture of a fast flight is wider than the screen, so that it can be turned while the next one is being made. */
const WIDE = 1.14;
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
  private cubeVol: THREE.WebGLRenderTarget; /** A face of a sky that is being drawn in portions. */ private job: { who: object; n: number; k: number } | null = null;
  /** Plain glows in place of nebulae whose shader is not ready or that would cost too much. */
  private glows: THREE.Mesh[] = []; private stood = 0;
  /** Price of the volumes and of the sharp nebulae in the view that has been prepared, ms per million pixels of the picture. */
  private heavy = 0; private sharp = 0;
  /** Something in the last view was replaced by a simpler one. */
  partial = false;
  /** Without direct volumes: how far the kept picture can be trusted, 0..1. */
  private trust = 0;
  private busy = false;
  private lastField: { gal: number; p: V3 } | null = null;
  private blank: THREE.DataTexture; private noCube: THREE.CubeTexture;
  private dsoCache: { key: string; list: Dso[] } = { key: '', list: [] };
  /** Finishes the cube at once instead of a tile per frame: while nobody is watching. */
  hurry = false;

  constructor(private gl: THREE.WebGLRenderer, private pool: Pool, private q: Preset, private shaders: Shaders, private vram: Vram) {
    const mk = (w: number, h: number) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    for (let i = 0; i < 2; i++) this.vol.push({ rt: mk(4, 4), inv: new THREE.Matrix3(), tan: new THREE.Vector2(1, 1) });
    this.cubeVol = mk(256, 256); this.tile = mk(TILE, TILE);
    this.blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.blank.needsUpdate = true;
    const px = () => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); t.needsUpdate = true; return t; };
    this.noCube = new THREE.CubeTexture([px(), px(), px(), px(), px(), px()] as never); this.noCube.needsUpdate = true;
    this.composite = quadMaterial(/* glsl */ `uniform sampler2D uVol; uniform samplerCube uOld, uNew; uniform mat4 uEye; uniform mat3 uToVol; uniform vec2 uTan, uVolTan; uniform float uChange, uDirect, uTrust;
      void main() {
        vec3 d = mat3(uEye) * vec3((vUv * 2.0 - 1.0) * uTan, -1.0); vec4 c = vec4(0.0);
        if (uDirect < 1.0) { c = uChange > 0.0 ? textureLod(uNew, d, 0.0) : vec4(0.0); if (uChange < 1.0) c = mix(textureLod(uOld, d, 0.0), c, uChange); }
        // The picture of a fast flight may be a few frames old: it is turned to where the camera looks now.
        if (uDirect > 0.0) { vec3 l = uToVol * d; c = mix(c, texture2D(uVol, clamp(l.xy / max(-l.z, 1e-3) / uVolTan * 0.5 + 0.5, 0.0, 1.0)), uDirect); }
        gl_FragColor = c * uTrust; }`,
      { uTrust: { value: 1 }, uVol: { value: this.vol[0].rt.texture }, uOld: { value: this.noCube }, uNew: { value: this.noCube }, uEye: { value: new THREE.Matrix4() }, uToVol: { value: new THREE.Matrix3() }, uTan: { value: new THREE.Vector2(1, 1) }, uVolTan: { value: new THREE.Vector2(1, 1) }, uChange: { value: 1 }, uDirect: { value: 1 } }, 'over');
    this.tileMat = (['none', 'add'] as const).map((b) => quadMaterial('uniform sampler2D uVol; uniform float uPart, uPasses; void main() { gl_FragColor = texture2D(uVol, vUv * uPart) / uPasses; }', { uVol: { value: this.tile.texture }, uPart: { value: 1 }, uPasses: { value: 1 } }, b));
    this.tileQuad = quadMesh(this.tileMat[0]); this.tileScene.add(this.tileQuad);
    this.galMat = this.makeGalaxy(); this.galMesh = boxMesh(this.galMat);
    this.volScene.add(this.galMesh);
    const comp = quadMesh(this.composite);
    this.sprites.mesh.renderOrder = 0; comp.renderOrder = 1; this.stars.points.renderOrder = 2; this.farStars.points.renderOrder = 2;
    this.scene.add(this.sprites.mesh, comp, this.stars.points, this.farStars.points);
    this.farStars.points.visible = false;
    vram.spare(() => { if (!this.spare) return false; this.spare.dispose(); this.spare = null; this.count(); return true; });
    vram.spare(() => this.discs.size > 2 && this.dropDisc());
  }
  private makeGalaxy() { const m = galaxyMaterial(this.q.galSteps); m.uniforms.uDisc.value = this.blank; return m; }
  /** What is always there. */
  get live(): Kind[] {
    const one = (id: string, make: () => THREE.Object3D): Kind => ({ id, core: true, keep: true, make });
    return [one('sprites', () => this.sprites.mesh), one('composite', () => quadMesh(this.composite)), one('stars', () => this.stars.points), one('tile', () => quadMesh(this.tileMat[0])), one('tile', () => quadMesh(this.tileMat[1]))];
  }
  setPreset(q: Preset) {
    this.q = q;
    this.galMat.dispose(); this.galMat = this.makeGalaxy(); this.galMesh.material = this.galMat;
    for (const n of this.nebulae.values()) { n.mesh.removeFromParent(); n.mat.dispose(); }
    this.nebulae.clear(); this.lastField = null; this.forget();
  }
  /** Throws away the kept pictures of the volumes. */
  forget() {
    for (const c of [this.shown, this.older, this.making]) c?.rt.dispose(); this.spare?.dispose();
    this.shown = this.older = this.making = this.spare = null; this.direct = this.q.direct ? 1 : 0; this.change = 1; this.trust = 0; this.stale = true; this.job = null; whole(this.cubeVol); this.count();
  }
  private count() {
    let n = 0; for (const c of [this.shown?.rt, this.older?.rt, this.making?.rt, this.spare]) if (c) n += cubeBytes(c.width); this.vram.hold('volumes', n);
    n = 0; for (const t of this.discs.values()) n += t.image.width * t.image.height * 4; this.vram.hold('discs', n);
    this.vram.hold('sky', 2 * MAX_STARS * 48 + targetBytes(TILE, TILE, 0, false) + targetBytes(this.cubeVol.width, this.cubeVol.height, 0, false) + 2 * targetBytes(this.vol[0].rt.width, this.vol[0].rt.height, 0, false));
  }
  resize(w: number, h: number) { this.screen = w * h; const k = this.q.direct ? WIDE / this.q.volDiv : 0; for (const v of this.vol) v.rt.setSize(Math.max(2, Math.ceil(w * k)), Math.max(2, Math.ceil(h * k))); this.stale = true; this.count(); }
  /** Pixels of the picture. */
  private screen = 1;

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
        if (this.discs.size > 5) this.dropDisc();
        this.discs.set(idx, x); this.pendingDiscs.delete(idx); this.count();
      }, () => this.pendingDiscs.delete(idx));
    }
    return null;
  }
  /** The one that has not been used for the longest time. */
  private dropDisc() { const k = this.discs.keys().next().value as number; this.discs.get(k)!.dispose(); this.discs.delete(k); this.count(); return true; }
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
    const pix = SHARED.uPix.value; this.heavy = this.sharp = 0; this.stood = 0; this.partial = false;
    this.sprites.update(v.u); this.sprites.mat.uniforms.uPx.value = SHARED.uPix.value;
    // The nearest galaxy is a volume, the others are sprites.
    const gi = this.nearest(v), g = gi >= 0 ? getGalaxy(gi) : null, tex = g && this.disc(gi);
    const shown = (this.galMesh.visible = !!(g && tex) && this.shaders.ready(this.galMesh)); if (g && !shown) this.partial = true;
    const f = this.sprites.mat.uniforms.uFade.value as THREE.Vector2;
    // From inside, the flat picture of the own galaxy would cover half of the sky: hidden even while its volume is loading.
    f.set(v.gal >= 0 ? this.sprites.indexOf(v.gal) : -1, 0);
    if (g && tex && shown) {
      setGalaxy(this.galMat, g, tex);
      const rel = v.gal === gi ? v.p : sub(v.u, g.pos), R = g.radius;
      const a = R / Math.max(len(rel), 1), blend = v.gal >= 0 ? 1 : Math.min(1, (a - 0.045) / 0.03);
      this.heavy += this.shaders.cost(this.galMesh as Drawn) * (v.gal >= 0 ? 1 : Math.min(1, 1.6 * a * a));
      f.set(this.sprites.indexOf(gi), 1 - blend * (this.q.direct || only || v.gal >= 0 ? 1 : this.trust));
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
      ((held && !only) || (!only && a / pix < this.q.large) ? this.scene : this.volScene).add(n.mesh);
      const seen = only ? held!.has(d.id) : !held?.has(d.id), price = seen ? this.shaders.cost(n.mesh as Drawn) : 0, area = Math.PI * (a / pix) ** 2, sharp = n.mesh.parent === this.scene;
      // A nebula right in front of the ship fills the screen: without direct volumes it waits for the kept picture.
      const plain = seen && (!this.shaders.ready(n.mesh) || (sharp && !this.q.direct && (price * Math.min(area, this.screen)) / 1e6 > SHARE / 2));
      n.mesh.renderOrder = 1.1 + i * 0.01; n.mesh.visible = seen && !plain;
      if (plain) { this.partial = true; if (!only) this.glow(d, v, n.mesh.renderOrder); } else if (sharp) this.sharp += price * Math.min(area, this.screen); else this.heavy += price * Math.min(1, 1.6 * a * a);
      const k = 1 / d.radius;
      n.mat.uniforms.uCam.value.set((v.p[0] - d.pos[0]) * k, (v.p[1] - d.pos[1]) * k, (v.p[2] - d.pos[2]) * k);
      n.mesh.position.copy(n.mat.uniforms.uCam.value).negate();
    });
    for (const [id, n] of this.nebulae) if (!want.has(id)) { n.mesh.visible = false; if (this.nebulae.size > 24) { n.mesh.removeFromParent(); n.mat.dispose(); this.nebulae.delete(id); } }
    for (let i = this.stood; i < this.glows.length; i++) this.glows[i].visible = false;
    cloud.at(v.p); cloud.mat.uniforms.uHide.value = v.hide; cloud.mat.uniforms.uScale.value = pixels;
    this.stars.points.visible = cloud === this.stars && !!cloud.field && v.gal === cloud.field.gal;
    this.farStars.points.visible = cloud === this.farStars && !!cloud.field;
  }

  private glow(d: Dso, v: Viewpoint, order: number) {
    let o = this.glows[this.stood]; if (!o) { o = makeSimple(); this.glows.push(o); this.scene.add(o); }
    this.stood++; o.visible = true; o.renderOrder = order; setSimple(o, 'glow', sub(d.pos, v.p), d.radius, d.tint, [0, 1, 0], [1, 1, 1]);
  }

  // ---- Volumes: inside a system and in slow flight they are drawn once into a cube, a tile per frame ----
  /** What a cube from this point would show and how far it stays right. Null while the galaxy or a shader is still loading. `price`: ms per million pixels at worst. */
  private plan(v: Viewpoint): { key: string; ids: Set<string>; reach: number; price: number } | null {
    const gi = this.nearest(v); if (gi >= 0 && (!this.disc(gi) || !this.shaders.ready(this.galMesh))) return null;
    const ids = new Set<string>(), held = this.shown?.ids; let reach = Infinity, price = gi >= 0 ? this.shaders.cost(this.galMesh as Drawn) * (v.gal >= 0 ? 1 : Math.min(1, (4 * getGalaxy(gi)!.radius) / Math.max(1, dist(getGalaxy(gi)!.pos, v.u)))) : 0;
    // Sizes are compared with a pixel of the calm view: the wider angle of a warp must not start the work again.
    for (const { d, a } of this.seen(v)) if (a > this.q.large * this.pixel * (held?.has(d.id) ? 0.8 : 1)) {
      const n = this.nebulae.get(d.id); if (!n || !this.shaders.ready(n.mesh)) return null;
      ids.add(d.id); reach = Math.min(reach, 0.0022 * Math.max(dist(d.pos, v.p) - d.radius * 0.7, d.radius * 0.3)); price += this.shaders.cost(n.mesh as Drawn) * Math.min(1, a * 4);
    }
    if (gi >= 0) { const g = getGalaxy(gi)!; reach = Math.min(reach, v.gal >= 0 ? 2.5 : 0.0015 * Math.max(dist(g.pos, v.u) - g.radius, g.radius * 0.1)); }
    // A ready picture that is rarely made anew may be a little less exact.
    return { key: `${gi}:${[...ids].sort().join()}`, ids, reach: this.q.direct ? reach : reach * 5, price };
  }
  /** Angular size of a pixel of the screen when nothing widens the view. */
  pixel = 0.001;
  private away(c: VolumeCube, v: Viewpoint) { return c.view.gal !== v.gal ? Infinity : v.gal >= 0 ? dist(c.view.p, v.p) : dist(c.view.u, v.u); }
  /** The kept picture is old but still the right one: the same galaxy from inside, or one from outside that has not moved much. */
  private fits(c: VolumeCube | null, v: Viewpoint): boolean {
    if (!c) return false; const gi = this.nearest(v); if (!c.key.startsWith(`${gi}:`)) return false;
    return v.gal >= 0 || gi < 0 || dist(c.view.u, v.u) < 0.15 * dist(getGalaxy(gi)!.pos, v.u);
  }
  /** The sky of this place can be shown. With direct volumes it always can. */
  calm(v: Viewpoint) { return this.q.direct || (!!this.shown && this.away(this.shown, v) < this.shown.reach * 1.5); }
  /** Everything that lasts has been drawn: from now on the sky costs next to nothing. */
  get settled() { return !!this.shown && !this.making && this.direct === 0; }
  /** Real time of a tile divided by the expected one. */
  private fair = 1; private pixels = new Uint16Array(4);
  /** The size of a tile and their number per frame follow from the price, so that no frame gets more than its share. */
  private portions(expected: number, size: number) {
    const price = expected * this.fair;
    let side = TILE; while (side > 64 && (price * side * side) / 1e6 > SHARE) side /= 2;
    const ms = Math.max(0.12, (price * side * side) / 1e6), tiles = 6 * Math.ceil(size / side) ** 2 * this.q.volPasses;
    return { side, ms, tiles, per: Math.min(this.q.volRate * (TILE / side) ** 2, Math.max(1, Math.floor(SHARE / ms))) };
  }
  private volumes(v: Viewpoint, speedLy: number, dt: number) {
    const p = this.plan(v), lazy = !this.q.direct;
    const ok = (c: VolumeCube | null) => !!c && !!p && c.key === p.key && this.away(c, v) < c.reach;
    // In a fast flight a cube would be out of date before it is finished. Without direct volumes that is accepted.
    const w = p && this.portions(p.price, this.q.volCube), still = !!p && speedLy * (w!.tiles / 60 / w!.per) < p.reach * 0.8, slow = !!p && (lazy || still);
    if (this.making && (lazy ? !this.fits(this.making, v) || (still && this.away(this.making, v) > this.making.reach) : !slow || this.making.key !== p!.key || this.away(this.making, v) > this.making.reach * 0.6)) { this.spare?.dispose(); this.spare = this.making.rt; this.making = null; }
    if (slow && !this.making && this.change === 1 && !(ok(this.shown) && this.away(this.shown!, v) < this.shown!.reach * 0.5)) {
      const size = this.spare?.width ?? this.vram.cube(this.q.volCube), rt = this.spare ?? new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
      this.spare = null; this.making = { rt, view: { gal: v.gal, p: [...v.p], u: [...v.u], hide: v.hide }, ids: p!.ids, key: p!.key, reach: p!.reach, step: 0, ...this.portions(p!.price, size) }; this.count();
    }
    // While nobody is watching, a frame may take longer.
    const c = this.making, n = !c ? 0 : Math.min(c.tiles - c.step, this.hurry ? Math.max(c.per, Math.ceil(45 / c.ms)) : c.per), t0 = performance.now();
    for (let i = n; i > 0 && this.making; i--) if (this.paint(this.making) >= this.making.tiles) {
      this.older = this.shown; this.shown = this.making; this.making = null; this.change = this.older && this.direct < 1 && !this.hurry && this.older.view.gal === this.shown.view.gal ? 0 : 1;
    }
    if (c && this.hurry) {
      // Prices are guesses: nebulae rarely fill a tile. While the game is loading, the real time is taken.
      this.gl.readRenderTargetPixels(this.tile, 0, 0, 1, 1, this.pixels); const ms = Math.max(0.02, (performance.now() - t0) / n); this.fair = Math.max(0.03, Math.min(2, (this.fair * ms) / c.ms)); c.ms = ms;
    }
    if (this.change < 1) this.change = Math.min(1, this.change + dt / FADE);
    if (this.change === 1 && this.older) { this.spare?.dispose(); this.spare = this.older.rt; this.older = null; }
    // The second cube is only kept while the ship is on its way.
    this.rest = this.making || this.older ? 0 : this.rest + dt; if (this.rest > 4 && this.spare) { this.spare.dispose(); this.spare = null; this.count(); }
    if (lazy) { this.direct = 0; const fit = this.fits(this.shown, v); this.trust = this.hurry ? (fit ? 1 : 0) : Math.max(0, Math.min(1, this.trust + ((fit ? 1 : -2) * dt) / FADE)); return; }
    const good = ok(this.shown) || (!!this.shown && !!this.making && !!p && this.away(this.shown, v) < p.reach * 3); this.trust = 1;
    this.direct = this.hurry && good ? 0 : Math.max(0, Math.min(1, this.direct + (good ? -dt : dt * 2) / FADE)); if (!this.shown) this.direct = 1;
  }
  /** Draws the next tile and returns how many are done. */
  private paint(c: VolumeCube): number {
    const { gl } = this, s = c.side, passes = this.q.volPasses, n = Math.ceil(c.rt.width / s), i = c.step++, pass = i % passes, k = Math.floor(i / passes), face = Math.floor(k / (n * n)), x = k % n, y = Math.floor(k / n) % n, pix = SHARED.uPix.value;
    if (!this.rig) { this.rig = new THREE.CubeCamera(0.002, 20000, c.rt); this.rig.coordinateSystem = THREE.WebGLCoordinateSystem; this.rig.updateCoordinateSystem(); this.rig.updateMatrixWorld(true); }
    SHARED.uPix.value = Math.PI / 2 / c.rt.width; SHARED.uShift.value = passes === 2 ? pass / 2 : [0, 0.5, 0.25, 0.75][pass];
    this.prepare(c.view, 1, this.stars, c.ids, true);
    this.tile.viewport.set(-x * s, -y * s, c.rt.width, c.rt.width); this.tile.scissorTest = true; this.tile.scissor.set(0, 0, s, s); gl.setRenderTarget(this.tile); gl.clear(); gl.render(this.volScene, this.rig.children[face] as THREE.Camera);
    SHARED.uPix.value = pix; SHARED.uShift.value = 0;
    const m = (this.tileQuad.material = this.tileMat[pass ? 1 : 0]); m.uniforms.uPart.value = s / TILE; m.uniforms.uPasses.value = passes;
    c.rt.viewport.set(x * s, y * s, s, s); gl.setRenderTarget(c.rt, face); gl.render(this.tileScene, this.wide);
    if (c.ms > 3) gl.getContext().flush();
    return c.step;
  }
  /** Fast flight: half of the picture per frame, all of it when there is nothing suitable to turn. */
  private straight(cam: THREE.PerspectiveCamera) {
    const { gl, wide } = this, [show, back] = this.vol, P = cam.projectionMatrix.elements, tan = this._t.set(1 / P[0], 1 / P[5]);
    const turned = this._q.setFromRotationMatrix(cam.matrixWorld).angleTo(this._last), all = this.stale || turned > (WIDE - 1) * Math.min(tan.x, tan.y) * 0.8;
    if (all || !this.half) {
      wide.copy(cam, false); wide.fov = 2 * Math.atan(tan.y * WIDE) * 180 / Math.PI; wide.updateProjectionMatrix(); wide.updateMatrixWorld(true); this._next.copy(this._q);
      back.inv.setFromMatrix4(cam.matrixWorld).transpose(); back.tan.copy(tan).multiplyScalar(WIDE);
    }
    const w = back.rt.width, h = back.rt.height, m = h >> 1;
    // One band after another, so that none of them holds up the graphics card for long.
    const from = !all && this.half ? m : 0, rows = all ? h : this.half ? h - m : m, n = Math.min(24, Math.max(1, Math.ceil((this.heavy * w * rows) / 1e6 / PORTION)));
    back.rt.scissorTest = true;
    for (let i = 0; i < n; i++) {
      const y0 = Math.floor((rows * i) / n), y1 = Math.floor((rows * (i + 1)) / n); back.rt.scissor.set(0, from + y0, w, y1 - y0);
      gl.setRenderTarget(back.rt); gl.clear(); gl.render(this.volScene, wide); if (n > 1) gl.getContext().flush();
    }
    if (all || this.half) { this.vol = [back, show]; this._last.copy(this._next); this.half = 0; this.stale = false; } else this.half = 1;
  }
  private _t = new THREE.Vector2(); private _q = new THREE.Quaternion(); private _last = new THREE.Quaternion(); private _next = new THREE.Quaternion();
  private eye(cam: THREE.Camera) { const u = this.composite.uniforms, P = cam.projectionMatrix.elements; (u.uEye.value as THREE.Matrix4).copy(cam.matrixWorld); u.uTan.value.set(1 / P[0], 1 / P[5]); }

  /** Draws the sky into the current HDR target. */
  render(cam: THREE.PerspectiveCamera, target: THREE.WebGLRenderTarget, v: Viewpoint, starScale: number, speedLy = 0, clear = true) {
    const u = this.composite.uniforms, now = SHARED.uTime.value, dt = Math.min(0.1, Math.max(0, now - this.last)); this.last = now;
    this.volumes(v, speedLy, dt);
    const lazy = !this.q.direct, cubes = (lazy ? this.trust > 0 : this.direct < 1) ? this.shown : null;
    if (this.direct > 0) {
      this.prepare(v, starScale, this.stars, null);
      this.straight(cam);
      const s = this.vol[0]; u.uVol.value = s.rt.texture; (u.uToVol.value as THREE.Matrix3).copy(s.inv); u.uVolTan.value.copy(s.tan);
    } else { this.stale = true; this.half = 0; }
    // While both pictures are seen, a nebula of the cube must not be drawn a second time.
    if (cubes || lazy) this.prepare(v, starScale, this.stars, cubes?.ids ?? NONE);
    this.cubes(this.direct); this.eye(cam);
    this.gl.setRenderTarget(target); if (clear) this.gl.clear();
    drawParts(this.gl, this.scene, cam, target, split(this.sharp / 1e6));
  }
  private cubes(direct: number) {
    const u = this.composite.uniforms; u.uDirect.value = direct; u.uChange.value = this.change; u.uTrust.value = this.trust;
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
  /** A sky that will not be finished gives way to the next one. */
  release(who: object) { if (this.job?.who === who) { this.job = null; whole(this.cubeVol); } }
  /** Draws one face or, when it is expensive, a portion of it. True when the face is done. */
  renderFace(who: object, rt: THREE.WebGLCubeRenderTarget, face: number, cam: THREE.Camera, v: Viewpoint, far: boolean, front?: Front): boolean {
    if (this.job && this.job.who !== who) return false;
    const { gl } = this, pix = SHARED.uPix.value, u = this.composite.uniforms, off = this.stars.mat.uniforms.uOff.value.clone(), lazy = !this.q.direct;
    if (lazy && !far && !this.calm(v)) return false;
    SHARED.uPix.value = Math.PI / 2 / rt.height; let done = true;
    const c = !far && this.shown && (lazy || this.away(this.shown, v) < this.shown.reach) ? this.shown : null;
    // In a small picture a star is one point: larger ones would become blobs in a lens.
    this.prepare(v, rt.height < 400 ? 0.06 : rt.height / 900, far ? this.farStars : this.stars, c?.ids ?? null);
    if (c) { this.cubes(0); u.uChange.value = 1; } else {
      const t = this.cubeVol, job = (this.job ??= { who, n: split((this.heavy * t.width * t.height) / 1e6), k: 0 });
      SHARED.uPix.value = pix * (rt.height / t.height); if (job.n > 1) cut(t, job.k % job.n, Math.floor(job.k / job.n), job.n); gl.setRenderTarget(t); gl.clear(); gl.render(this.volScene, cam); SHARED.uPix.value = Math.PI / 2 / rt.height;
      if ((done = ++job.k >= job.n * job.n)) { this.job = null; whole(t); }
      const P = cam.projectionMatrix.elements; u.uVol.value = t.texture; (u.uToVol.value as THREE.Matrix3).setFromMatrix4(cam.matrixWorld).transpose(); u.uVolTan.value.set(1 / P[0], 1 / P[5]); u.uDirect.value = 1;
    }
    u.uTrust.value = 1;
    if (done) {
      this.eye(cam); gl.setRenderTarget(rt, face); gl.clear(); gl.render(this.scene, cam);
      if (front) { gl.setRenderTarget(rt, face); front.draw(cam, rt.height); }
    }
    this.stars.mat.uniforms.uOff.value.copy(off);
    SHARED.uPix.value = pix; return done;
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
    if ((this.ready && !this.front && this.done) || !this.loaded || !(this.far ? this.bg.farReady(this.view) : this.bg.hereReady(this.view))) return;
    if (this.done && Math.abs(SHARED.uTime.value - this.done) < REFRESH) return;
    if (!this.bg.renderFace(this, this.rt, this.face, this.rig.children[this.face] as THREE.Camera, this.view, this.far, this.front)) return;
    if (this.bg.partial || (this.front && !this.front.settled())) this.whole = false;
    if (++this.face < 6) return;
    this.face = 0; this.ready = true; this.done = this.whole ? SHARED.uTime.value || 1e-3 : 0; this.whole = true;
  }
  dispose() { this.bg.release(this); this.rt.dispose(); }
}
