import * as THREE from 'three';
import type { V3 } from '../core/math';
import { Rng } from '../core/rng';
import type { Visitor, VisitorPlan } from '../events/aliens';
import { boxMaterial, boxMesh, COMMON, SHARED } from '../render/glsl';

/*
 * Beings from elsewhere. Units: their characteristic size. uHere is 0 before the arrival and after the departure,
 * and every kind passes from 0 to 1 in its own way. Axes of the body: x side, y up, z along the way.
 */
const HEAD = /* glsl */ `
uniform float uHere, uTurn, uHue; uniform vec3 uSeed, uSun, uSunCol; uniform mat3 uAx;
vec3 hue(float h) { return 0.56 + 0.44 * cos(6.2831853 * (h + vec3(0.0, 0.30, 0.62))); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
`;
/** A translucent bell with trailing threads. Light runs along its nerves. */
const MEDUSA = HEAD + /* glsl */ `
void main() {
  vec3 rd = uAx * normalize(vPos - uCam), ro = uAx * uCam; ro.z -= 1.3;
  vec2 b = sphere(ro, rd, 2.9); if (b.x >= b.y || b.y <= 0.0) discard;
  float t0 = max(b.x, 0.0), dt = (b.y - t0) / float(STEPS), j = dither(gl_FragCoord.xy), beat = uTurn, sq = exp(-3.0 * fract(beat)) ; vec3 acc = vec3(0.0); float veil = 0.0;
  vec3 A = mix(vec3(0.25, 0.85, 1.0), hue(uHue), 0.35), B = mix(vec3(1.0, 0.38, 0.75), hue(uHue + 0.35), 0.4);
  for (int i = 0; i < STEPS; i++) {
    vec3 p = ro + rd * (t0 + (float(i) + j) * dt), q = p + vec3(0.0, 0.0, 1.3); float r = length(q.xy), an = atan(q.y, q.x);
    // The bell opens backwards; a stroke narrows its rim.
    float z = q.z, open = 1.0 - 0.28 * sq * smoothstep(-0.6, 0.6, z), prof = open * sqrt(max(0.0, 1.0 - pow(sat((0.35 - z) / 1.15), 2.0))) * (1.0 + 0.10 * z), rib = 0.5 + 0.5 * cos(an * 12.0 + 1.5 * sin(z * 4.0));
    float wall = (r - prof * (1.0 + 0.035 * rib + 0.03 * sin(an * 5.0 + uTime))) , inb = smoothstep(-0.82, -0.72, z) * smoothstep(0.62, 0.30, z);
    float skin = exp(-abs(wall) * 30.0) * inb, inner = exp(-pow((r - 0.42 * open) * 9.0, 2.0)) * smoothstep(-0.5, -0.2, z) * smoothstep(0.55, 0.1, z) * (0.5 + 0.5 * cos(an * 4.0));
    float run = pow(sat(0.5 + 0.5 * sin(z * 7.0 + uTime * 3.4 + floor((an + PI) * 1.91) * 2.1)), 8.0);
    acc += (A * skin * (0.5 + 0.9 * pow(rib, 6.0) + 2.4 * run * pow(rib, 10.0)) + B * inner * (0.7 + 0.8 * sq)) * dt; veil += skin * dt;
    // Threads
    if (z > 0.05) {
      float n = 11.0, k = (an / 6.2831853 + 0.5) * n, id = floor(k), h = hash13(vec3(id, uSeed.x, 2.0)), rr = open * mix(0.80, 0.30, step(0.55, h)) * (1.0 - 0.10 * z), sway = 0.20 * sin(z * (2.2 + h) - uTime * (1.5 + h) + id * 1.9) * smoothstep(0.1, 1.5, z), a0 = ((id + 0.5) / n - 0.5) * 6.2831853 + sway * 0.8;
      vec2 c = vec2(cos(a0), sin(a0)) * (rr + sway * 0.4); float d = length(q.xy - c), len1 = 1.6 + 2.0 * h, w = 0.020 + 0.012 * z;
      float th = exp(-d * d / (w * w)) * smoothstep(len1, len1 * 0.5, z), dot1 = pow(sat(0.5 + 0.5 * sin(z * 9.0 - uTime * 5.0 + id)), 10.0);
      acc += mix(A, B, h) * th * (0.7 + 4.0 * dot1) * dt * 1.6;
    }
  }
  float came = uHere * uHere; acc *= 1.9 * came; gl_FragColor = vec4(acc / (1.0 + 0.35 * max(acc.r, max(acc.g, acc.b))), sat(veil * 0.5) * came);
}`;
/** A body folded out of itself. It arrives as a line and opens. */
const FOLD = HEAD + /* glsl */ `
float de(vec3 p, out float id) {
  // Thin leaves, folded over and over. A turn changes every angle at once.
  float w = 0.47, a = uTurn * 0.9 + uSeed.x; id = 0.0; vec3 o = vec3(1.0, 0.62 + 0.2 * sin(uSeed.y), 0.34);
  for (int i = 0; i < 4; i++) {
    float k = float(i); id += step(0.0, p.x) * 0.11 + step(0.0, p.y) * 0.07; p = abs(p) - o * w; float c = 0.62 * sin(a * (1.0 + 0.37 * k) + k * 1.9 + uSeed.z) + 0.04 * sin(uTime * 0.6 + k); p.xy = rot(c + 0.5) * p.xy; p.yz = rot(c * 0.8 - 0.35) * p.yz; w *= 0.52; o = o.yzx;
  }
  vec3 q = abs(p) - vec3(0.250, 0.170, 0.006); return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - 0.003;
}
void main() {
  vec3 rd = uAx * normalize(vPos - uCam), ro = uAx * uCam; vec2 b = sphere(ro, rd, 1.45); if (b.x >= b.y || b.y <= 0.0) discard;
  float flat1 = mix(0.012, 1.0, smoothstep(0.35, 1.0, uHere)), tall = smoothstep(0.0, 0.4, uHere), t = max(b.x, 0.0), id, d = 1.0, glow = 0.0; vec3 k = vec3(1.0 / flat1, 1.0 / max(tall, 0.02), 1.0 / flat1); bool hit = false;
  float foot = uPix * 0.7;
  for (int i = 0; i < STEPS; i++) { vec3 p = (ro + rd * t) * k; d = de(p, id) * min(flat1, max(tall, 0.02)); glow += exp(-max(d, 0.0) * 46.0) * 0.02; if (d < max(foot * t, 3e-4)) { hit = true; break; } t += d * 0.9; if (t > b.y) break; }
  vec3 col = hue(uHue + 0.15) * glow * 0.16; float a = 0.0;
  if (hit) {
    vec3 p = (ro + rd * t) * k; vec2 e = vec2(max(foot * t, 5e-4), 0.0); float x; vec3 n = normalize(vec3(de(p + e.xyy, x) - de(p - e.xyy, x), de(p + e.yxy, x) - de(p - e.yxy, x), de(p + e.yyx, x) - de(p - e.yyx, x)) * k); de(p, id);
    vec3 l = uAx * uSun, r = reflect(rd, n); float nv = sat(-dot(n, rd)), nl = sat(dot(n, l)), film = nv * 0.9 + id * 0.55 + uHue;
    vec3 sheen = hue(film) * (0.12 + 0.88 * pow(1.0 - nv, 2.0)); col = vec3(0.05, 0.055, 0.075) * uSunCol * nl + sheen * uSunCol * (0.05 + 0.80 * pow(sat(dot(r, l)), 10.0) + 0.22 * nl) + sheen * 0.07;
    // Light waits in the seams.
    float seam = exp(-length(p) * 3.4) * (0.6 + 0.4 * sin(uTime * 2.0 + id * 9.0)); col += hue(uHue + 0.5) * seam * 1.9 + hue(uHue + 0.15) * glow * 0.12; a = 1.0;
  }
  col *= smoothstep(0.0, 0.15, uHere); gl_FragColor = vec4(col / (1.0 + 0.3 * max(col.r, max(col.g, col.b))), a * smoothstep(0.0, 0.1, uHere));
}`;
/** A black shard that bends the light of the stars around it. First the sky curves, then the darkness is there. */
const MONOLITH = HEAD + /* glsl */ `
uniform samplerCube uSky; uniform float uSkyOn;
float sd(vec3 p) { p.xz = rot(p.y * 0.55 + uTurn) * p.xz; float w = 0.21 * (1.0 - 0.62 * pow(abs(p.y), 1.6)), a = max(max(abs(p.x) * 0.87 + p.z * 0.5, -p.z), max(abs(p.x * 0.55 - p.z * 0.83) * 0.94, abs(p.x * 0.31 + p.z * 0.95) * 0.90)) - w; return max(a, abs(p.y) - 1.0) * 0.72; }
void main() {
  vec3 dir = normalize(vPos - uCam), rd = uAx * dir, ro = uAx * uCam; rd = rd.xzy; ro = ro.xzy; // it stands across its way
  vec2 b = sphere(ro, rd, 2.6); if (b.x >= b.y || b.y <= 0.0) discard;
  float bend = smoothstep(0.0, 0.55, uHere), solid = smoothstep(0.45, 0.95, uHere), t = max(b.x, 0.0), edge = 9.0; bool hit = false; vec3 v = rd, p = ro + rd * t;
  // The path of light curves towards the axis of the shard.
  for (int i = 0; i < STEPS; i++) {
    float d = sd(p); edge = min(edge, d); if (solid > 0.0 && d < 0.004 * solid) { hit = true; break; } if (length(p) > 2.62 && dot(p, v) > 0.0) break;
    float h = clamp(d * 0.62, 0.0035, 0.17); vec3 q = p; q.y -= clamp(q.y, -0.9, 0.9); float r = length(q); v = normalize(v - q / r * h * bend * 0.17 / (r * r + 0.05) * smoothstep(2.6, 1.6, length(p))); p += v * h;
  }
  float miss = length(ro - dot(ro, rd) * rd), a = smoothstep(2.55, 1.9, miss) * uSkyOn * bend; vec3 w = transpose(uAx) * v.xzy, col = textureLod(uSky, w, 0.0).rgb * a;
  float halo = exp(-max(edge, 0.0) * 60.0) * solid; col += mix(vec3(0.5, 0.62, 1.0), hue(uHue), 0.3) * halo * 0.07;
  if (hit) { a = solid; col = vec3(0.0); float rim = 0.0; vec2 e = vec2(0.003, 0.0); vec3 n = normalize(vec3(sd(p + e.xyy) - sd(p - e.xyy), sd(p + e.yxy) - sd(p - e.yxy), sd(p + e.yyx) - sd(p - e.yyx))); rim = pow(1.0 - sat(-dot(n, v)), 5.0); col = vec3(0.10, 0.14, 0.26) * rim * solid + vec3(0.004); }
  gl_FragColor = vec4(col, a);
}`;
/** A body made of standing waves: it sings, and its surface shows the tones. It opens from a point. */
const CHOIR = HEAD + /* glsl */ `
float shape(vec3 d, out float c) {
  float t = uTime * 0.5, th = acos(clamp(d.z, -1.0, 1.0)), ph = atan(d.y, d.x), m = floor(mod(uTurn, 4.0)), f = smoothstep(0.75, 1.0, fract(uTurn));
  float a = 0.0, b = 0.0; for (int k = 0; k < 2; k++) { float q = m + float(k), n = 2.0 + mod(q * 3.0, 5.0), l = 3.0 + mod(q * 2.0, 4.0); float y = pow(sin(th), n * 0.5) * cos(n * ph + t * (k == 0 ? 1.0 : -1.0)) * cos(l * th + t * 1.7); if (k == 0) a = y; else b = y; }
  c = mix(a, b, f); return 0.72 + 0.26 * c * (0.75 + 0.25 * sin(uTime * 2.6));
}
void main() {
  vec3 rd = uAx * normalize(vPos - uCam), ro = uAx * uCam; float g = mix(0.02, 1.0, 1.0 - pow(1.0 - uHere, 3.0)); ro /= g; vec2 b = sphere(ro, rd, 1.05); if (b.x >= b.y || b.y <= 0.0) discard;
  float t0 = max(b.x, 0.0), dt = (b.y - t0) / float(STEPS), j = dither(gl_FragCoord.xy); vec3 acc = vec3(0.0); float al = 0.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = ro + rd * (t0 + (float(i) + j) * dt); float r = length(p), c, R = shape(p / r, c), x = (r - R); float line = pow(sat(0.5 + 0.5 * cos(c * 34.0)), 10.0);
    float s = exp(-x * x * 420.0), core = 0.012 / (r * r + 0.010) * (0.7 + 0.3 * sin(uTime * 2.6));
    acc += (hue(uHue + 0.18 * c + 0.05 * r) * s * (0.55 + 2.2 * line) + (hue(uHue + 0.45) * 0.5 + 0.5) * core * 0.5 + hue(uHue) * exp(-pow((r - R * 0.6) * 16.0, 2.0)) * 0.22) * dt; al += s * dt;
  }
  acc *= 1.7 * smoothstep(0.0, 0.2, uHere) * (1.0 + 2.5 * (1.0 - uHere)); gl_FragColor = vec4(acc / (1.0 + 0.35 * max(acc.r, max(acc.g, acc.b))), sat(al * 0.35) * uHere);
}`;

export interface VisitorView { objs: THREE.Object3D[]; uniforms: Record<string, THREE.IUniform>; /** Size of the drawn box in units of the visitor. */ reach: number; dispose(): void }
/** Thousands of small shapes that move as one. They flow together out of nowhere and scatter again. */
function flock(seed: number, quality: number): VisitorView {
  const n = [1400, 2600, 4200][Math.min(quality, 2)], r = new Rng(seed), a = new Float32Array(n * 4), g = new THREE.BufferGeometry();
  for (let i = 0; i < n; i++) a.set([r.f(), r.f(), r.f(), r.f()], i * 4);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aR', new THREE.BufferAttribute(a, 4));
  const uniforms = { ...SHARED, uCam: { value: new THREE.Vector3() }, uHere: { value: 0 }, uTurn: { value: 0 }, uHue: { value: 0 }, uSeed: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3(1, 0, 0) }, uSunCol: { value: new THREE.Vector3(1, 1, 1) }, uAx: { value: new THREE.Matrix3() } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: COMMON + HEAD + /* glsl */ `attribute vec4 aR; uniform vec3 uCam; varying vec3 vC; varying float vA;
      vec3 form(float k, vec4 r, float t) {
        float a = r.x * 6.2831853, b = r.y * 6.2831853;
        if (k < 0.5) { float q = a * 2.0 + t * 0.35; vec3 c = vec3((0.62 + 0.24 * cos(q * 1.5)) * cos(q), (0.62 + 0.24 * cos(q * 1.5)) * sin(q), 0.30 * sin(q * 1.5)); return c + 0.10 * vec3(cos(b), sin(b), cos(b * 2.0 + a)) * (0.4 + r.z); }
        if (k < 1.5) { vec3 d = dirOf(r.x, r.y); return d * (0.66 + 0.14 * sin(d.x * 5.0 + t) * sin(d.y * 6.0 - t * 1.3) + 0.05 * r.z); }
        if (k < 2.5) { float z = r.x * 2.4 - 1.2, w = z * 4.0 + t + (r.y < 0.5 ? 0.0 : PI); return vec3(cos(w) * 0.42, sin(w) * 0.42, z) + 0.09 * dirOf(r.z, r.w); }
        float q = 0.15 + 0.85 * sqrt(r.x), w = b + 5.0 / (q + 0.35) + t * 0.8; return vec3(cos(w) * q, sin(w) * q, 0.22 * sin(q * 9.0 - t * 2.0) + 0.05 * (r.z - 0.5));
      }
      void main() {
        float t = uTime * 0.6 + uSeed.x, k = uTime * 0.085 + uSeed.y, i0 = floor(k), f = smoothstep(0.55 + 0.25 * aR.w, 0.75 + 0.25 * aR.w, fract(k));
        vec3 p = mix(form(mod(i0, 4.0), aR, t), form(mod(i0 + 1.0, 4.0), aR, t), f); p += 0.035 * nz(p * 3.0 + t).yzw * 0.3;
        // Everyone comes from a place of its own.
        float late = sat(uHere * 1.6 - 0.6 * aR.z); vec3 far = dirOf(aR.w, fract(aR.x * 7.3)) * (4.0 + 9.0 * aR.y); p = mix(far, p, late * late * (3.0 - 2.0 * late));
        vec3 q = transpose(uAx) * p - uCam; float d = length(q); vec3 rd = q / d; float px = (0.010 + 0.012 * aR.z) / d / uPix;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(rd, 1.0); gl_Position.z = 0.0; gl_PointSize = clamp(px * 2.2, 1.5, 42.0);
        // One thought runs through all of them at once.
        float wave = pow(sat(0.5 + 0.5 * sin(dot(p, vec3(2.2, 1.3, 3.1)) * 1.7 - uTime * 3.1)), 7.0), flat1 = 0.35 + 0.65 * abs(sin(uTime * (0.8 + aR.w) + aR.x * 40.0));
        vC = (uSunCol * vec3(0.075, 0.08, 0.10) * flat1 + hue(uHue + 0.12 * wave + 0.10 * aR.y) * (0.05 + 1.15 * wave)) * min(1.0, px * 0.9 + 0.12) * smoothstep(0.0, 0.25, late); vA = late;
      }`,
    fragmentShader: COMMON + `varying vec3 vC; varying float vA; void main() { vec2 q = abs(gl_PointCoord * 2.0 - 1.0); float d = q.x + q.y * 0.62; if (d > 1.0) discard; float a = smoothstep(1.0, 0.72, d); gl_FragColor = vec4(vC * a * (0.7 + 0.6 * step(q.x, 0.12)), a * 0.55 * vA); }`,
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, premultipliedAlpha: true,
  });
  const m = new THREE.Points(g, mat); m.frustumCulled = false;
  return { objs: [m], uniforms, reach: 1.4, dispose: () => { g.dispose(); mat.dispose(); } };
}
const KINDS: Record<Exclude<Visitor, 'flock'>, [string, number, [number, number, number]]> = { medusa: [MEDUSA, 3.9, [30, 52, 80]], fold: [FOLD, 1.5, [44, 64, 84]], monolith: [MONOLITH, 2.65, [60, 90, 120]], choir: [CHOIR, 1.06, [24, 40, 56]] };
export function makeVisitor(v: Pick<VisitorPlan, 'kind' | 'seed' | 'hue'>, quality: number): VisitorView {
  const seed = [(v.seed % 97) / 9, ((v.seed >>> 7) % 89) / 8, ((v.seed >>> 14) % 83) / 7] as const; let view: VisitorView;
  if (v.kind === 'flock') view = flock(v.seed, quality);
  else {
    const [frag, reach, steps] = KINDS[v.kind], mat = boxMaterial(frag, {
      uHere: { value: 0 }, uTurn: { value: 0 }, uHue: { value: 0 }, uSeed: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3(1, 0, 0) }, uSunCol: { value: new THREE.Vector3(1, 1, 1) }, uAx: { value: new THREE.Matrix3() }, uSky: { value: null }, uSkyOn: { value: 0 },
    }, { STEPS: steps[Math.min(quality, 2)] });
    mat.uniforms.uBound.value.setScalar(reach); view = { objs: [boxMesh(mat)], uniforms: mat.uniforms, reach, dispose: () => mat.dispose() };
  }
  (view.uniforms.uSeed.value as THREE.Vector3).set(...seed); view.uniforms.uHue.value = v.hue;
  return view;
}
/** World axes to the axes of the body, as rows of a matrix. */
export const setAxes = (u: THREE.IUniform, x: V3, y: V3, z: V3) => (u.value as THREE.Matrix3).set(x[0], x[1], x[2], y[0], y[1], y[2], z[0], z[1], z[2]);
