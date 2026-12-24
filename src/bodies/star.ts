import * as THREE from 'three';
import { boxMaterial } from '../render/glsl';
import type { Body } from '../universe/types';
import { starColor } from '../worker/jobs';

const STAR = /* glsl */ `
uniform vec3 uCol; uniform float uGran, uHot, uActivity, uGain; uniform vec3 uSeed; uniform mat3 uRot;
void main() {
  vec3 rd = normalize(vPos - uCam), ro = uCam;
  float b0 = dot(ro, rd), camD = length(ro);
  vec3 q = ro - b0 * rd;
  float b = b0 < 0.0 ? length(q) : camD;
  float edge = b0 < 0.0 ? sat((1.0 - b) / (uPix * camD) + 0.5) : 0.0;
  vec3 col = vec3(0.0);
  if (edge > 0.0) {
    vec2 h = sphere(ro, rd, 1.0);
    vec3 p = normalize(ro + rd * (h.x < h.y ? h.x : -b0)), pl = uRot * p;
    float mu = sat(dot(p, -rd)), t = uTime;
    // Convection: cells drift and boil, crossfading between two time slices.
    vec4 w = nz(pl * uGran * 0.35 + uSeed + t * 0.004);
    vec4 a = nz(pl * uGran + w.yzw * 0.22 + vec3(0.0, t * 0.020, t * 0.013));
    vec4 c = nz(pl * uGran * 3.1 + a.yzw * 0.20 - vec3(t * 0.05, 0.0, t * 0.035));
    float foot = max(-b0 - 1.0, 0.0) * uPix;
    float fine = nz(pl * uGran * 9.5 + c.yzw * 0.2 + t * 0.09).x * (1.0 - smoothstep(0.02, 0.08, foot * uGran));
    float g = a.x * 0.40 + abs(c.x) * -0.55 + 0.22 + fine * 0.28 + w.x * 0.32;
    float spots = smoothstep(0.42, 0.72, nz(pl * vec3(2.3, 3.4, 2.3) + uSeed.zxy).x * smoothstep(0.75, 0.2, abs(pl.y))) * uActivity;
    float br = pow(max(1.0 + 0.75 * g - 0.8 * spots, 0.02), 1.7);
    float limb = 0.35 + 0.65 * pow(mu, 0.55);
    vec3 tone = mix(uCol * uCol, uCol, sat(0.55 + 0.5 * g) * limb); // cooler regions are redder
    col = mix(tone, vec3(1.0) * dot(uCol, vec3(0.33)), 0.12 + 0.25 * uHot) * br * limb * uGain;
    col += uCol * pow(1.0 - mu, 4.0) * 0.5 * uGain;
    col *= edge;
  }
  // Corona and prominences
  float out1 = max(b - 1.0, 0.0);
  vec3 dir = normalize(b0 < 0.0 ? q : ro);
  vec3 dl = uRot * dir;
  float rays = nz(dl * 2.6 + uSeed + uTime * 0.006).x * 0.6 + nz(dl * 7.0 + out1 * 0.4 - uTime * 0.01).x * 0.4;
  float cor = exp(-out1 * (3.4 - rays * 1.5)) * 0.34 + 0.10 / (1.0 + out1 * out1 * 7.0);
  cor *= (1.0 - edge) * smoothstep(3.9, 1.6, b) * (0.8 + 0.45 * rays);
  float prom = smoothstep(0.32, 0.9, nz(dl * 5.5 + vec3(out1 * 2.4 - uTime * 0.015) + uSeed).x + nz(dl * 15.0 + out1 * 8.0).x * 0.3);
  prom *= exp(-out1 * 13.0) * (1.0 - edge) * uActivity;
  float look = b0 < 0.0 ? 1.0 : smoothstep(4.0, 1.0, camD) * sat(1.0 - b0 / camD);
  col += (uCol * cor + mix(uCol * uCol, vec3(1.0, 0.22, 0.07), 0.5) * prom * 1.3) * uGain * 0.95 * look;
  gl_FragColor = vec4(col, edge);
}`;

const NEUTRON = /* glsl */ `
uniform vec3 uCol; uniform mat3 uRot; uniform float uBeam; uniform vec3 uMag;
void main() {
  vec3 rd = normalize(vPos - uCam), ro = uCam;
  float b0 = dot(ro, rd), camD = length(ro);
  float b = b0 < 0.0 ? length(ro - b0 * rd) : camD;
  float edge = b0 < 0.0 ? sat((1.0 - b) / (uPix * camD) + 0.5) : 0.0;
  vec3 col = vec3(0.0);
  vec2 h = sphere(ro, rd, 1.0);
  if (edge > 0.0) {
    vec3 p = normalize(ro + rd * (h.x < h.y ? h.x : -b0)), pl = uRot * p;
    float mu = sat(dot(p, -rd)), cap = pow(abs(dot(p, uMag)), 24.0);
    float crust = nz(pl * 9.0 + uTime * 0.05).x * 0.2 + nz(pl * 31.0).x * 0.12;
    col = (uCol * (1.4 + crust) + vec3(1.0) * (cap * 5.0 + 0.3)) * (0.5 + 0.5 * mu) * 1.6 * edge;
  }
  // Magnetosphere: march through beams and field lines.
  float R = 55.0;
  vec2 s = sphere(ro, rd, R);
  if (s.x < s.y && s.y > 0.0) {
    float t0 = max(s.x, 0.0), t1 = edge > 0.5 ? max(-b0 - 1.0, t0) : s.y, mid = clamp(-b0, t0, t1);
    float j = dither(gl_FragCoord.xy);
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 40; i++) {
      // Samples gather near the closest point to the star.
      float u = (float(i) + j) / 40.0 * 2.0 - 1.0, k = u * u * sign(u);
      float t = k < 0.0 ? mix(mid, t0, -k) : mix(mid, t1, k);
      float dt = 4.0 * abs(u) / 40.0 * (k < 0.0 ? mid - t0 : t1 - mid) * 0.5 + 0.01;
      vec3 p = ro + rd * t;
      float r = length(p), c = dot(p, uMag) / r;
      float s2 = max(1.0 - c * c, 1e-4), fall = smoothstep(R, R * 0.3, r);
      float w = 0.0045 + 0.02 / r;
      float beam = exp(-s2 / w) * uBeam * 0.55 / (0.6 + 0.05 * r) * (0.75 + 0.4 * nz(vec3(r * 0.25 - uTime * 3.0, c * 3.0, 0.5)).x);
      float L = r / s2, line = pow(sat(0.5 + 0.5 * cos(log(L) * 9.0)), 14.0) * smoothstep(34.0, 6.0, L) * 0.012;
      acc += (mix(uCol, vec3(1.0), 0.35) * beam + uCol * line + uCol * 0.045 / (r * r)) * fall * dt;
    }
    col += acc * 0.62;
  }
  gl_FragColor = vec4(col, edge);
}`;

const v3 = (a: readonly number[]) => new THREE.Vector3(a[0], a[1], a[2]);
export function starMaterial(b: Body): THREE.ShaderMaterial {
  const s = b.star!, col = v3(starColor(s.temp)), seed = v3([(b.seed % 97) / 9, (b.seed % 89) / 8, (b.seed % 83) / 7]);
  if (s.type === 'neutron' || s.type === 'pulsar') {
    const m = boxMaterial(NEUTRON, { uCol: { value: new THREE.Vector3(0.5, 0.68, 1.0) }, uRot: { value: new THREE.Matrix3() }, uBeam: { value: s.type === 'pulsar' ? 1 : 0.02 }, uMag: { value: new THREE.Vector3(0, 1, 0) } });
    m.uniforms.uBound.value.setScalar(55);
    return m;
  }
  const giant = s.type === 'redGiant' || (s.type === 'supergiant' && s.temp < 6000);
  const m = boxMaterial(STAR, {
    uCol: { value: col }, uSeed: { value: seed }, uRot: { value: new THREE.Matrix3() },
    uGran: { value: giant ? 5 : s.type === 'whiteDwarf' ? 7 : 17 }, uHot: { value: Math.min(1, Math.max(0, (s.temp - 7000) / 12000)) },
    uActivity: { value: s.temp > 7500 ? 0.15 : s.type === 'redDwarf' ? 1 : 0.7 }, uGain: { value: 1.0 },
  });
  m.uniforms.uBound.value.setScalar(3.95);
  return m;
}
