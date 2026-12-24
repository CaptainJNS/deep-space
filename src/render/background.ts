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
  private volRT: THREE.WebGLRenderTarget;
  private cubeVol: THREE.WebGLRenderTarget;
  private busy = false;
  private lastField: { gal: number; p: V3 } | null = null;
  private blank: THREE.DataTexture;
  private dsoCache: { key: string; list: Dso[] } = { key: '', list: [] };

  constructor(private gl: THREE.WebGLRenderer, private pool: Pool, private q: Preset) {
    const mk = (w: number, h: number) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.volRT = mk(4, 4); this.cubeVol = mk(256, 256);
    this.composite = quadMaterial('uniform sampler2D uVol; void main() { gl_FragColor = texture2D(uVol, vUv); }', { uVol: { value: this.volRT.texture } }, 'over');
    this.galMat = galaxyMaterial(q.galSteps); this.galMesh = boxMesh(this.galMat);
    this.blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.blank.needsUpdate = true;
    this.galMat.uniforms.uDisc.value = this.blank;
    this.volScene.add(this.galMesh);
    const comp = quadMesh(this.composite);
    this.sprites.mesh.renderOrder = 0; comp.renderOrder = 1; this.stars.points.renderOrder = 2; this.farStars.points.renderOrder = 2;
    this.scene.add(this.sprites.mesh, comp, this.stars.points, this.farStars.points);
    this.farStars.points.visible = false;
  }
  get scenes() { return [this.scene, this.volScene]; }
  setPreset(q: Preset) {
    this.q = q;
    this.galMat.defines.STEPS = q.galSteps; this.galMat.needsUpdate = true;
    for (const n of this.nebulae.values()) { n.mesh.removeFromParent(); n.mat.dispose(); }
    this.nebulae.clear(); this.lastField = null;
  }
  resize(w: number, h: number) { this.volRT.setSize(Math.max(2, Math.ceil(w / this.q.volDiv)), Math.max(2, Math.ceil(h / this.q.volDiv))); }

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
      void this.pool.run<'galaxy'>({ kind: 'galaxy', gal: idx, size: 512 }).then((r) => {
        const x = new THREE.DataTexture(r.data as Uint8Array<ArrayBuffer>, r.size, r.size);
        x.magFilter = x.minFilter = THREE.LinearFilter; x.needsUpdate = true;
        if (this.discs.size > 5) { const k = this.discs.keys().next().value as number; this.discs.get(k)!.dispose(); this.discs.delete(k); }
        this.discs.set(idx, x); this.pendingDiscs.delete(idx);
      });
    }
    return null;
  }
  preload(gal: number) { if (gal >= 0) this.disc(gal); }

  private prepare(v: Viewpoint, pixels: number, cloud: StarCloud) {
    this.sprites.update(v.u); this.sprites.mat.uniforms.uPx.value = SHARED.uPix.value;
    // The nearest galaxy is a volume, the others are sprites.
    let gi = v.gal;
    if (gi < 0) {
      let best = 0.045;
      for (const g of galaxies()) { const a = g.radius / Math.max(dist(g.pos, v.u), 1); if (a > best) { best = a; gi = g.idx; } }
    }
    const g = gi >= 0 ? getGalaxy(gi) : null, tex = g && this.disc(gi);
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
      this.galMat.uniforms.uGain.value = blend * (0.95 - 0.72 * Math.min(1, depth * 2.5)) * (1 - 0.8 * smooth(0.72, 0.98, depth));
      this.galMat.uniforms.uCam.value.set(rel[0] / R, rel[1] / R, rel[2] / R);
      this.galMesh.position.set(-rel[0] / R, -rel[1] / R, -rel[2] / R);
      const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion(...g.rot).invert());
      (this.galMat.uniforms.uRot.value as THREE.Matrix3).setFromMatrix4(m);
    }
    // Nebulae large enough to be seen, the biggest ones only.
    const want = new Set<string>();
    if (v.gal >= 0) {
      const key = `${v.gal}:${v.p.map((x) => Math.round(x / 200)).join()}`;
      if (this.dsoCache.key !== key) this.dsoCache = { key, list: dsosNear(getGalaxy(v.gal)!, v.p, 6500) };
      const list = this.dsoCache.list.map((d) => ({ d, a: d.radius / Math.max(dist(d.pos, v.p), d.radius * 0.5) })).filter((x) => x.a > 0.0035 || (x.d.real !== undefined && x.a > 0.0006))
        .sort((a, b) => b.a - a.a).slice(0, 9).reverse();
      list.forEach(({ d, a }, i) => {
        want.add(d.id);
        let n = this.nebulae.get(d.id);
        if (!n) { const mat = nebulaMaterial(d, this.q.volSteps); n = { d, mat, mesh: boxMesh(mat) }; this.nebulae.set(d.id, n); }
        const c = d.type === 'cluster' || d.type === 'globular';
        n.mat.uniforms.uGain.value = c ? (d.type === 'cluster' ? 0.35 : 0.8) * Math.min(1, 0.04 / a) : Math.min(0.85, 0.5 + 5 * a);
        // Small ones are drawn at full resolution, large ones in the coarse volumetric pass.
        (a / SHARED.uPix.value < 34 ? this.scene : this.volScene).add(n.mesh);
        n.mesh.renderOrder = 1.1 + i * 0.01; n.mesh.visible = true;
        const k = 1 / d.radius;
        n.mat.uniforms.uCam.value.set((v.p[0] - d.pos[0]) * k, (v.p[1] - d.pos[1]) * k, (v.p[2] - d.pos[2]) * k);
        n.mesh.position.copy(n.mat.uniforms.uCam.value).negate();
      });
    }
    for (const [id, n] of this.nebulae) if (!want.has(id)) { n.mesh.visible = false; if (this.nebulae.size > 24) { n.mesh.removeFromParent(); n.mat.dispose(); this.nebulae.delete(id); } }
    cloud.at(v.p); cloud.mat.uniforms.uHide.value = v.hide; cloud.mat.uniforms.uScale.value = pixels;
    this.stars.points.visible = cloud === this.stars && !!cloud.field && v.gal === cloud.field.gal;
    this.farStars.points.visible = cloud === this.farStars && !!cloud.field;
  }
  /** Draws the sky into the current HDR target. */
  render(cam: THREE.Camera, target: THREE.WebGLRenderTarget, v: Viewpoint, starScale: number, clear = true) {
    this.prepare(v, starScale, this.stars);
    this.draw(cam, target, this.volRT, clear);
  }
  private draw(cam: THREE.Camera, target: THREE.WebGLRenderTarget, vol: THREE.WebGLRenderTarget, clear: boolean, face?: number) {
    const { gl } = this, pix = SHARED.uPix.value;
    SHARED.uPix.value = pix * (target.height / vol.height);
    gl.setRenderTarget(vol); gl.clear(); gl.render(this.volScene, cam);
    SHARED.uPix.value = pix;
    this.composite.uniforms.uVol.value = vol.texture;
    gl.setRenderTarget(target, face); if (clear) gl.clear();
    gl.render(this.scene, cam);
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
    const pix = SHARED.uPix.value;
    SHARED.uPix.value = Math.PI / 2 / rt.height;
    const keep = [this.stars.mat.uniforms.uOff.value.clone()];
    this.prepare(v, rt.height / 900, far ? this.farStars : this.stars);
    this.draw(cam, rt as unknown as THREE.WebGLRenderTarget, this.cubeVol, true, face);
    if (front) { this.gl.setRenderTarget(rt, face); front.draw(cam, rt.height); }
    this.stars.mat.uniforms.uOff.value.copy(keep[0]);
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
