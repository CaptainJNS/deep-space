import * as THREE from 'three';
import { boxMaterial } from '../render/glsl';
import type { Body } from '../universe/types';
import { starColor } from '../worker/jobs';

const STAR = /* glsl */ `
uniform vec3 uCol; uniform float uGran, uHot, uActivity, uGain, uBoil, uWind, uFlare, uArch, uCrack; uniform vec3 uSeed; uniform mat3 uRot;
// Convection cells whose centres wander: x is the distance to the nearest centre, y to the border.
vec2 cells(vec3 p, float t) {
  vec3 id = floor(p), f = p - id; float a = 9.0, b = 9.0;
#if QUALITY > 0
  for (int i = 0; i < 27; i++) { vec3 o = vec3(float(i % 3), float((i / 3) % 3), float(i / 9)) - 1.0;
#else
  vec3 near = step(0.5, f) - 1.0;
  for (int i = 0; i < 8; i++) { vec3 o = near + vec3(float(i & 1), float((i >> 1) & 1), float(i >> 2));
#endif
    vec3 c = id + o, h = vec3(hash13(c), hash13(c + 17.3), hash13(c + 41.7));
    vec3 q = o + 0.5 + 0.38 * sin(t * (0.6 + 0.8 * h.zxy) + 6.2831 * h) - f; float d = dot(q, q);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  a = sqrt(a); return vec2(a, sqrt(b) - a);
}
// Glowing arches along magnetic lines. Each one rises, lives for a while and falls apart.
vec3 loops(vec3 ro, vec3 rd, float tc, float tEnd) {
  vec3 acc = vec3(0.0);
  for (int k = 0; k < LOOPS; k++) {
    float fk = float(k), life = 24.0 + 34.0 * fract(fk * 0.618 + uSeed.x); vec4 e = event(fk, life, uSeed.yzx);
    vec3 foot = transpose(uRot) * e.xyz; float w = e.w, r1 = hash13(vec3(floor(uTime / life + fk * 0.377 + uSeed.y), fk, 3.0));
    float grow = smoothstep(0.0, 0.28, w), die = smoothstep(0.72, 1.0, w);
    float R = (0.055 + 0.17 * r1 * r1) * uArch * (grow * (1.0 + 0.25 * w) - 0.25 * die), th = 0.0075 + R * 0.045;
    vec3 c = foot * (1.0 - R * 0.15); vec3 q0 = ro + rd * dot(c - ro, rd) - c;
    if (dot(q0, q0) > R * R * 2.6) continue;
    vec3 ax = normalize(cross(foot, dirOf(r1, fract(r1 * 17.0)))), tn = cross(ax, foot); float tm = dot(c - ro, rd), h = R * 1.25;
    for (int i = 0; i < 16; i++) {
      float t = tm + h * ((float(i) + 0.5) / 8.0 - 1.0); if (t > tEnd) break;
      vec3 q = ro + rd * t - c; float qa = dot(q, ax), up = dot(q, foot), sd = dot(q, tn), rr = length(vec2(up, sd)), an = atan(up, sd);
      if (up < 0.0) continue;
      float wob = nz(vec3(an * 1.3, fk * 3.0, uTime * 0.10)).x * R * 0.10; float strands = 0.0;
      for (int s = 0; s < 3; s++) { float o = (float(s) - 1.0); vec2 d = vec2(rr - R * (1.0 + 0.10 * o) - wob, qa - o * R * 0.12 * sin(an) - wob); strands += exp(-dot(d, d) / (th * th)); }
      float flow = 0.55 + 0.75 * nz(vec3(an * 3.2 - uTime * 0.55, rr * 30.0, fk)).x, brk = smoothstep(die * 1.5 - 0.6, die * 1.5 + 0.1, nz(vec3(an * 2.4, fk, uTime * 0.2)).x + 0.6);
      acc += strands * max(flow, 0.05) * brk * (h / 8.0) / th * vec3(1.0, 0.36, 0.13);
    }
  }
  return acc * 0.32;
}
void main() {
  vec3 rd = normalize(vPos - uCam), ro = uCam;
  float b0 = dot(ro, rd), camD = length(ro);
  vec3 q = ro - b0 * rd;
  float b = b0 < 0.0 ? length(q) : camD;
  float edge = b0 < 0.0 ? sat((1.0 - b) / (uPix * camD) + 0.5) : 0.0, tHit = 1e9;
  vec3 col = vec3(0.0);
  float T = uTime * uBoil;
  if (edge > 0.0) {
    vec2 h = sphere(ro, rd, 1.0); tHit = h.x < h.y ? h.x : -b0;
    vec3 p = normalize(ro + rd * tHit), pl = uRot * p;
    float mu = sat(dot(p, -rd)), foot = max(tHit, 0.0) * uPix * uGran;
    vec4 w = nz(pl * uGran * 0.30 + uSeed + vec3(0.0, T * 0.05, 0.0));
    vec3 pp = pl * uGran + w.yzw * 0.42 + nz(pl * uGran * 1.7 - T * 0.09).yzw * 0.10;
    vec2 c1 = cells(pp + uSeed, T);
    float seen = 1.0 - smoothstep(0.25, 0.9, foot);
    float lane = smoothstep(-0.10, 0.5, c1.y), g = mix(1.32 - c1.x * 1.25, (0.35 + 0.65 * lane) * (1.15 - c1.x * 0.85), uCrack);
    float fine = 0.0;
    #if QUALITY > 0
    float fs = 1.0 - smoothstep(0.06, 0.25, foot);
    if (fs > 0.0) { vec2 c2 = cells(pp * 3.4 + 9.0, T * 1.6); fine = (smoothstep(0.0, 0.3, c2.y) * (1.0 - c2.x) - 0.42) * fs; }
    #endif
    fine += nz(pp * 2.6 + vec3(T * 0.5, -T * 0.35, 0.0)).x * 0.16;
    float gran = mix(0.62, g, seen) + fine * 0.42 + w.x * 0.15;
    // Active regions: dark spots, bright filaments winding around them
    vec4 act = nz(pl * vec3(1.9, 2.9, 1.9) + uSeed.zxy + T * 0.004);
    float zone = act.x * smoothstep(0.85, 0.25, abs(pl.y)), spot = smoothstep(0.50, 0.72, zone) * uActivity, plage = smoothstep(0.18, 0.5, zone) * (1.0 - spot) * uActivity;
    float fil = pow(sat(1.0 - abs(nz(pl * 9.0 + act.yzw * 0.5 + vec3(0.0, T * 0.10, T * 0.07)).x + 0.4 * nz(pl * 27.0 + act.yzw - T * 0.16).x) * 2.1), 5.0);
    float br = mix(0.44 + 0.98 * gran, 0.98 + 0.16 * (gran - 0.6), uHot * 0.72);
    br *= 1.0 - 0.80 * spot; br += fil * plage * 1.15;
    float flare = 0.0;
    for (int i = 0; i < 3; i++) { vec4 e = event(float(i) + 20.0, 17.0 / uFlare + 5.0 * float(i), uSeed); float d = dot(pl - e.xyz, pl - e.xyz); flare += (exp(-d * 900.0) * 7.0 + exp(-d * 90.0) * 1.1) * smoothstep(0.0, 0.03, e.w) * exp(-e.w * 9.0) * step(hash13(vec3(e.xy * 91.0, 1.0)), 0.35 + 0.5 * uActivity); }
    float limb = 0.34 + 0.66 * pow(mu, 0.55);
    vec3 tone = mix(uCol * uCol * vec3(1.0, 0.80, 0.55), uCol, sat(br * 0.80) * (0.35 + 0.65 * limb));
    col = mix(tone, vec3(dot(uCol, vec3(0.33))), 0.05 + 0.25 * uHot) * pow(max(br, 0.03), 1.7) * limb * 1.75;
    col += (uCol * 0.5 + 0.5) * flare + uCol * pow(1.0 - mu, 4.0) * 0.42;
    col *= edge * uGain;
  }
  // Corona: streamers drifting outward
  float out1 = max(b - 1.0, 0.0);
  vec3 dir = normalize(b0 < 0.0 ? q : ro), dl = uRot * dir;
  float drift = uTime * uWind;
  vec4 s1 = nz(dl * 3.1 + uSeed + vec3(0.0, uTime * 0.012, 0.0));
  float rays = s1.x * 0.6 + nz(dl * 8.0 + s1.yzw * 0.22 + dl * (out1 * 1.1 - drift)).x * 0.55 + nz(dl * 21.0 + dl * (out1 * 2.2 - drift * 2.1)).x * 0.22;
  float cor = exp(-out1 * (3.6 - rays * 1.7)) * 0.34 + 0.10 / (1.0 + out1 * out1 * 7.0);
  cor *= (1.0 - edge) * smoothstep(3.9, 1.6, b) * max(0.75 + 0.62 * rays, 0.0);
  // Ejection: a bright front running away from the surface
  vec4 cme = event(40.0, 34.0 / sqrt(uFlare), uSeed.zxy); float ang = dot(dl, cme.xyz), fr = 0.03 + cme.w * 2.6;
  cor += (exp(-pow((out1 - fr) / (0.05 + fr * 0.13), 2.0)) * 0.55 + exp(-pow((out1 - fr * 0.55) / (0.05 + fr * 0.22), 2.0)) * 0.22) * smoothstep(0.86, 0.97, ang + 0.03 * s1.x) * exp(-cme.w * 3.4) * (1.0 - edge) * (0.7 + 0.8 * rays) * step(0.35, uFlare) * smoothstep(3.9, 2.8, b);
  float look = b0 < 0.0 ? 1.0 : smoothstep(4.0, 1.0, camD) * sat(1.0 - b0 / camD);
  col += uCol * cor * uGain * 0.95 * look;
  if (uActivity > 0.05 && b < 1.75) {
    vec3 lp = loops(ro, rd, -b0, tHit) * uActivity * uGain;
    // Against the disk the arches are thin and darker than the photosphere behind them.
    col = mix(col + lp * 1.5, col * exp(-lp * 0.55) + lp * 0.35, edge);
  }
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
export function starMaterial(b: Body, quality: number): THREE.ShaderMaterial {
  const s = b.star!, col = v3(starColor(s.temp)), seed = v3([(b.seed % 97) / 9, (b.seed % 89) / 8, (b.seed % 83) / 7]);
  if (s.type === 'neutron' || s.type === 'pulsar') {
    const m = boxMaterial(NEUTRON, { uCol: { value: new THREE.Vector3(0.5, 0.68, 1.0) }, uRot: { value: new THREE.Matrix3() }, uBeam: { value: s.type === 'pulsar' ? 1 : 0.02 }, uMag: { value: new THREE.Vector3(0, 1, 0) } });
    m.uniforms.uBound.value.setScalar(55);
    return m;
  }
  // Cell size, boiling speed, magnetic activity, flares and wind depend on the kind of star.
  const giant = s.type === 'redGiant' || (s.type === 'supergiant' && s.temp < 6000), hot = s.temp > 7500, dwarf = s.type === 'redDwarf', white = s.type === 'whiteDwarf';
  if (!hot && s.temp > 4600) col.multiply(new THREE.Vector3(1.05, 0.90, 0.62)); // Sun-like stars glow warm
  const m = boxMaterial(STAR, {
    uCol: { value: col }, uSeed: { value: seed }, uRot: { value: new THREE.Matrix3() }, uGain: { value: 1 },
    uGran: { value: giant ? 3.2 : white ? 7 : hot ? 14 : 17 }, uBoil: { value: giant ? 0.42 : hot ? 0.7 : 1 }, uHot: { value: hot ? 1 : 0 },
    uActivity: { value: hot ? 0.06 : dwarf ? 1 : giant ? 0.55 : 0.8 }, uFlare: { value: dwarf ? 3 : hot ? 0.3 : 1 }, uWind: { value: hot ? 0.42 : giant ? 0.1 : 0.2 }, uArch: { value: giant ? 1.5 : dwarf ? 1.25 : 1 }, uCrack: { value: giant ? 0.8 : dwarf ? 0.45 : 0.22 },
  }, { QUALITY: quality, LOOPS: quality > 1 ? 9 : quality > 0 ? 7 : 4 });
  m.uniforms.uBound.value.setScalar(3.95);
  return m;
}
