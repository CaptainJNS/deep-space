import * as THREE from 'three';
import { boxMaterial, COMMON, SHARED } from '../render/glsl';
import { hash, Rng } from '../core/rng';
import type { Body } from '../universe/types';

// ---- Shell of gas of an exploded star. Units: radius of the shell. The far half is drawn before everything else, the near half after ----
const SHELL = /* glsl */ `
uniform float uAge, uHalf, uGain; uniform vec3 uSeed;
float ridge(float x) { return sat(1.0 - abs(x) * 2.2); }
void main() {
  vec3 rd = normalize(vPos - uCam), ro = uCam;
  vec2 o = sphere(ro, rd, 1.0), h = sphere(ro, rd, 0.78);
  if (o.x >= o.y || o.y <= 0.0) discard;
  float tm = -dot(ro, rd), a, b; bool hole = h.x < h.y;
  if (uHalf > 0.5) { a = max(o.x, 0.0); b = hole ? h.x : tm; } else { a = max(hole ? h.y : tm, 0.0); b = o.y; }
  float young = exp(-uAge / 22.0), mid = exp(-uAge / 190.0), old = 1.0 - mid; vec3 acc = vec3(0.0);
  // The first seconds: an opaque ball of fire.
  if (uHalf < 0.5 || o.x > 0.0) { float c = o.y - max(uHalf > 0.5 ? tm : o.x, 0.0), f = exp(-uAge / 7.0); if (uHalf < 0.5) acc += mix(vec3(1.0, 0.36, 0.10), vec3(1.0, 0.80, 0.60), f) * f * c * 1.2; }
  if (b > a) {
    float n = float(STEPS), dt = (b - a) / n, j = dither(gl_FragCoord.xy);
    for (int i = 0; i < STEPS; i++) {
      vec3 p = ro + rd * (a + (float(i) + j) * dt); float r = length(p); vec3 d = p / r;
      // Fingers of gas are drawn out along the radius.
      vec4 w = nz(d * 3.2 + uSeed + r * 0.5); float lump = 0.05 * w.x + 0.025 * nz(d * 9.0 + w.yzw * 0.3 + uSeed).x, x = (r - 0.955 - lump * 0.6) / 0.045;
      vec4 v = nz(d * 8.0 + w.yzw * 0.55 + vec3(r * 2.5) + uSeed.zxy - uTime * 0.012); float f1 = pow(ridge(v.x + 0.35 * w.x), 3.0), f2 = pow(ridge(nz(d * 23.0 + v.yzw * 0.5 + r * 5.0).x), 3.5);
      float in1 = smoothstep(0.78, 0.86, r + lump) * smoothstep(1.0, 0.955, r), front = exp(-x * x) * (0.55 + 0.6 * f2);
      vec3 hot = vec3(0.55, 0.75, 1.25) * front * (0.75 * young + 0.30 * mid + 0.04);
      vec3 gas = mix(vec3(0.20, 0.62, 0.78), vec3(1.0, 0.26, 0.20), smoothstep(-0.25, 0.45, w.x + v.y * 0.1)); gas = mix(gas, vec3(1.0, 0.50, 0.16), max(f2 * 0.5, young * 0.85));
      vec3 fil = gas * (f1 * f1 * 1.5 + f1 * f2 * 1.6 + f2 * 0.07 + 0.004) * in1 * (0.075 + 0.62 * mid * mid + 0.30 * young);
      acc += (hot + fil) * dt * 3.2;
    }
  }
  acc *= uGain; gl_FragColor = vec4(acc / (1.0 + 0.45 * max(acc.r, max(acc.g, acc.b))), 0.0);
}`;
export function shellMaterial(b: Body, steps: number, half: 0 | 1): THREE.ShaderMaterial {
  const s = b.seed, m = boxMaterial(SHELL, { uAge: { value: 0 }, uHalf: { value: half }, uGain: { value: 1 }, uSeed: { value: new THREE.Vector3((s % 97) / 9, ((s >>> 7) % 89) / 8, ((s >>> 14) % 83) / 7) } }, { STEPS: steps });
  m.uniforms.uBound.value.setScalar(1.02);
  return m;
}

// ---- Hot debris: thrown up by a blow, or torn off a planet by the wave ----
export function makeEjecta(count: number, seed: number) {
  const r = new Rng(hash(seed, 71)), a = new Float32Array(count * 4), b = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) { const d = r.dir(); a.set([d[0], d[1], d[2], r.f()], i * 4); b.set([r.f(), r.f(), r.f(), r.f()], i * 4); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3)); g.setAttribute('aDir', new THREE.BufferAttribute(a, 4)); g.setAttribute('aRnd', new THREE.BufferAttribute(b, 4));
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...SHARED, uCentre: { value: new THREE.Vector3() }, uN: { value: new THREE.Vector3(0, 1, 0) }, uAxis: { value: new THREE.Vector3(0, 1, 0) }, uSun: { value: new THREE.Vector3(1, 0, 0) }, uT: { value: 0 }, uSize: { value: 0.3 }, uRing: { value: new THREE.Vector2(1.3, 2.5) }, uMode: { value: 0 } },
    vertexShader: COMMON + /* glsl */ `attribute vec4 aDir, aRnd; uniform vec3 uCentre, uN, uAxis, uSun; uniform vec2 uRing; uniform float uT, uSize, uMode; varying vec3 vC; varying float vK;
      void main() {
        vec3 n = uN, t1 = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), t2 = cross(n, t1), p; float heat, body = 1.0;
        float late = 0.6 * aRnd.w, t = uT - late; if (t < 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        if (uMode < 0.5) {
          // A curtain rises around the place of the blow; most of it falls back or gathers into a ring.
          float az = aRnd.x * 6.2831853, up = 0.55 + 0.75 * aRnd.y, v = (0.035 + 0.30 * aRnd.z * aRnd.z * aRnd.z) * (0.6 + uSize), g = 0.0042; vec3 side = cos(az) * t1 + sin(az) * t2;
          p = normalize(n + side * uSize * 0.6 * sqrt(aRnd.w)) + (side * cos(up) + n * sin(up)) * v * t * (1.0 - 0.25 * min(t / 60.0, 1.0)); float d = length(p); p -= p / d * 0.5 * g * t * t / (0.4 + d * d) ;
          vec3 e1 = normalize(cross(uAxis, abs(uAxis.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), e2 = cross(uAxis, e1); float R = mix(uRing.x, uRing.y, aRnd.y), th = az + t * 0.05 / pow(R, 1.5);
          float join = step(0.35, aDir.w) * smoothstep(14.0, 70.0, t); vec3 q = (e1 * cos(th) + e2 * sin(th)) * R + uAxis * 0.02 * (aRnd.x - 0.5);
          p = mix(p, q, join); heat = exp(-t / (9.0 + 34.0 * aRnd.w)); body = smoothstep(130.0, 70.0, t);
        } else {
          // Everything loose streams away from the star.
          float v = 0.10 + 0.55 * aRnd.z * aRnd.z; vec3 s = normalize(aDir.xyz + 1e-4); p = s * (0.96 + 0.1 * aRnd.x) + (n * (1.0 + 0.9 * aRnd.y) + s * 0.45) * v * t; heat = exp(-t / (5.0 + 14.0 * aRnd.w)); body = smoothstep(40.0, 12.0, t);
        }
        vec3 w = p + uCentre; float dist = length(w); vec3 rd = w / dist;
        vec2 h = sphere(-uCentre, rd, 0.992); float seen = (uMode < 0.5 && h.x < h.y && h.x > 0.0 && h.x < dist) || (uMode < 0.5 && dot(p, p) < 0.985) ? 0.0 : 1.0;
        float s = (0.003 + 0.016 * aDir.w * aDir.w * aDir.w) * (0.5 + uSize) * (1.0 + 1.6 * heat), px = s / dist / uPix;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(rd, 1.0); gl_Position.z = 0.0; gl_PointSize = clamp(px * 2.4, 1.6, 60.0);
        vec3 cold = vec3(0.34, 0.27, 0.22) * (0.10 + 0.9 * sat(dot(normalize(p), uSun) * 0.7 + 0.5));
        vC = (mix(cold, mix(vec3(1.0, 0.16, 0.03), vec3(1.0, 0.78, 0.45), heat), smoothstep(0.02, 0.3, heat)) * (0.75 + 1.9 * heat * heat * heat)) * seen * body * min(1.0, px * 1.2); vK = heat;
        if (seen * body < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: COMMON + /* glsl */ `varying vec3 vC; varying float vK; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard; float a = mix(smoothstep(1.0, 0.55, r), exp(-r * 3.4) * (1.0 - r), smoothstep(0.02, 0.3, vK)); gl_FragColor = vec4(vC * a, a * 0.55 * (1.0 - smoothstep(0.02, 0.3, vK))); }`,
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, premultipliedAlpha: true,
  });
  const mesh = new THREE.Points(g, mat); mesh.frustumCulled = false;
  return { mesh, mat };
}

// ---- Shields of the ship. Units: ship lengths ----
/** Every ship has a shell of its own: half sizes, how boxy it is (1 is round) and how much it narrows to the nose, and its colour. */
export const SHELLS: Record<string, { size: readonly [number, number, number]; form: readonly [number, number]; tint: readonly [number, number, number] }> = {
  explorer: { size: [0.60, 0.40, 0.74], form: [1, 0], tint: [0.16, 0.46, 1.0] }, streamlined: { size: [0.70, 0.26, 0.76], form: [1, 0.42], tint: [0.08, 0.78, 0.74] },
  industrial: { size: [0.60, 0.40, 0.74], form: [0.66, 0], tint: [1.0, 0.56, 0.14] }, fighter: { size: [0.68, 0.27, 0.76], form: [0.84, 0.58], tint: [0.60, 0.24, 1.0] },
};
const SHIELD = COMMON + /* glsl */ `
uniform float uLevel, uHeat, uGlare, uBack, uHit; uniform vec3 uFrom, uTint; varying vec3 vL, vN, vW;
void main() {
  vec3 n = normalize(vN), v = normalize(-vW), l = normalize(vL); float nv = abs(dot(n, v)), rim = pow(1.0 - nv, 2.6);
  float up = smoothstep(0.0, 1.0, uLevel * 1.35 - 0.35 * (0.5 + 0.5 * l.z)); if (up <= 0.0) discard;
  // Cells of the field, seen only while it works hard or rises.
  float s0 = 0.0, K = 21.0; s0 += cos(K * dot(l, vec3(0.0, 0.5257, 0.8507))) + cos(K * dot(l, vec3(0.0, -0.5257, 0.8507))) + cos(K * dot(l, vec3(0.5257, 0.8507, 0.0))) + cos(K * dot(l, vec3(-0.5257, 0.8507, 0.0))) + cos(K * dot(l, vec3(0.8507, 0.0, 0.5257))) + cos(K * dot(l, vec3(0.8507, 0.0, -0.5257)));
  float net = smoothstep(0.55, 0.05, abs(s0 + 0.6)) * (0.05 + 0.45 * uHeat + 1.8 * uLevel * (1.0 - uLevel));
  vec3 col = uTint * (rim * 0.42 + 0.008 + net * 0.16) * up;
  float a = up * (0.02 + 0.05 * rim + 0.60 * uGlare * (0.6 + 0.4 * nv));
  if (uHeat > 0.004) {
    // Plasma spreads from the side of the star and runs off behind.
    float s = dot(l, uFrom), ang = acos(clamp(s, -1.0, 1.0)); vec3 e = normalize(l - s * uFrom + 1e-4); vec4 w = nz(e * 2.4 + vec3(ang * 1.3 - uTime * 1.9) + uFrom * 3.0);
    float f = nz(e * 6.5 + w.yzw * 0.35 + uFrom * (ang * 3.0 - uTime * 4.6)).x, f2 = nz(e * 17.0 + w.yzw * 0.8 + uFrom * (ang * 7.0 - uTime * 9.5)).x;
    float flow = pow(sat(0.52 + 0.55 * f + 0.35 * f2 + 0.25 * w.x), 3.0), hit = exp(-ang * ang * 1.1), tail = smoothstep(3.1, 1.2, ang);
    float ring = 0.0; for (int i = 0; i < 3; i++) { float k = fract(uTime * 0.55 + float(i) * 0.333); ring += exp(-pow((ang - k * 3.0) * 11.0, 2.0)) * (1.0 - k); }
    float spark = step(0.988 - 0.022 * uHeat, hash13(floor(vec3(e * 26.0 + ang * 9.0 - uTime * 7.0)))) * sat(f2 + 0.6) * (1.0 - uHit);
    vec3 fire = mix(vec3(1.0, 0.28, 0.07), vec3(0.72, 0.86, 1.25), sat(hit * 1.2 + f * 0.35));
    // A shot lights only the side it came from, in the colour of the field.
    fire = mix(fire, mix(uTint * 1.5, vec3(1.0), 0.35 * hit), uHit); tail *= mix(1.0, 0.13 * exp(-ang * ang * 2.2) + 0.012, uHit);
    col += (fire * (flow * (0.7 + 2.6 * hit) + ring * 0.7) + vec3(1.0, 0.9, 0.75) * spark * 3.5) * tail * uHeat * (0.40 + 0.70 * rim + 0.45 * hit) * 2.4; a = max(a, sat(flow * uHeat * tail * 0.35));
  }
  gl_FragColor = vec4(col * mix(1.0, 0.55, uBack), sat(a) * mix(1.0, 0.0, uBack));
}`;
export function makeShield() {
  const u = { uLevel: { value: 0 }, uHeat: { value: 0 }, uGlare: { value: 0 }, uFrom: { value: new THREE.Vector3(0, 0, -1) }, uHit: { value: 0 }, uTint: { value: new THREE.Vector3(0.16, 0.46, 1) }, uSize: { value: new THREE.Vector3(...SHELLS.explorer.size) }, uForm: { value: new THREE.Vector2(1, 0) } }, geo = new THREE.SphereGeometry(1, 72, 48), group = new THREE.Group();
  for (const back of [1, 0]) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...SHARED, ...u, uBack: { value: back } }, fragmentShader: SHIELD, side: back ? THREE.BackSide : THREE.FrontSide,
      vertexShader: /* glsl */ `varying vec3 vL, vN, vW; uniform vec3 uSize; uniform vec2 uForm;
        void main() { vL = position; vec3 a = abs(position), p = sign(position) * pow(a, vec3(uForm.x)); p.x *= 1.0 - uForm.y * smoothstep(0.7, -1.0, position.z);
          vN = normalize(mat3(modelMatrix) * (sign(position) * pow(a, vec3(2.0 - uForm.x)) / uSize)); vec4 w = modelMatrix * vec4(p * uSize, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, premultipliedAlpha: true,
    });
    const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = back ? 4 : 12; group.add(m);
  }
  group.visible = false;
  /** Puts the shell around another ship. */
  const fit = (ship: string) => { const x = SHELLS[ship] ?? SHELLS.explorer; u.uSize.value.set(...x.size); u.uForm.value.set(...x.form); u.uTint.value.set(...x.tint); };
  return { group, uniforms: u, fit };
}
