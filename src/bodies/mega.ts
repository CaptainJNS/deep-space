import * as THREE from 'three';
import { qAxis, qMul, qRot, type Quat, type V3 } from '../core/math';
import { Rng } from '../core/rng';
import { COMMON, SHARED } from '../render/glsl';
import { chunkPose, groupAngle, megaModel, megaParams, RING_SECTORS, type MegaModel } from '../universe/mega';
import type { Body } from '../universe/types';
import { shard, type MeshData } from './megamesh';

/** Megastructures as ordinary triangles in units of the body radius. The shape comes from universe/mega.ts. */
const GROUPS = 16;
const VERT = /* glsl */ `
uniform vec3 uCentre; varying vec3 vO, vP, vN, vV; varying vec2 vUv; flat varying vec4 vI;
#ifdef DEBRIS
void main() {
  mat3 m = mat3(instanceMatrix); vec3 k = vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]));
  vO = position * sqrt(k) + instanceMatrix[3].xyz; vP = (instanceMatrix * vec4(position, 1.0)).xyz; vN = normalize(m * (normal / k)); vUv = position.xz * sqrt(k.xz); vI = vec4(0.0, 10.0, fract(float(gl_InstanceID) * 0.618), 0.0);
#else
attribute vec4 aInfo; uniform mat3 uG[${GROUPS}];
void main() {
  mat3 g = uG[int(aInfo.x + 0.5)]; vO = position; vP = g * position; vN = g * normal; vUv = uv; vI = aInfo;
#endif
  vV = vP + uCentre; gl_Position = projectionMatrix * modelViewMatrix * vec4(vV, 1.0);
}`;

const FRAG = COMMON + /* glsl */ `
uniform vec3 uLightPos, uLightCol, uStarCol, uMetal, uSeed, uGlow; uniform float uStarR, uAlive, uSide, uDist;
uniform vec4 uBand[3]; uniform vec3 uBandX[3], uBandZ[3]; uniform vec4 uBandH; uniform sampler2D uMask; uniform vec4 uWound[8];
varying vec3 vO, vP, vN, vV; varying vec2 vUv; flat varying vec4 vI;

// Plates of several sizes laid like bricks: x tone, y joints, z a lit window, w paint. tilt turns every plate a little.
vec4 plates(vec2 p, float foot, float seed, out vec2 tilt) {
  vec4 o = vec4(1.0, 0.0, 0.0, 0.0); float s = 5.2; tilt = vec2(0.0);
  for (int i = 0; i < 7; i++) {
    float fade = 1.0 - smoothstep(0.12, 0.5, foot * s); if (fade <= 0.0) break;
    vec2 q = p * s * vec2(1.0, 1.6); q.x += 0.5 * mod(floor(q.y), 2.0) + seed * 7.0; vec2 c = floor(q), f = abs(fract(q) - 0.5);
    float rnd = hash13(vec3(c, seed * 91.0 + float(i))), edge = max(f.x, f.y), line = smoothstep(0.455, 0.49, edge);
    o.x *= 1.0 + fade * (0.44 * (rnd - 0.5)); o.y = max(o.y, line * fade * (0.8 - 0.09 * float(i)));
    tilt += (vec2(rnd, fract(rnd * 91.7)) - 0.5) * fade * 0.16; if (i < 3) o.w = max(o.w, fade * step(0.86, fract(rnd * 13.7)) * (0.9 - 0.2 * float(i)));
    if (i > 2) o.z += fade * step(0.88, rnd) * step(edge, 0.33) * (0.35 + 0.65 * hash13(vec3(c, 3.0)));
    s *= 3.1;
  }
  return o;
}
// Discharges: narrow fronts that start at random places and run along whatever leads them, with sparks behind them.
float charge(vec3 p) {
  float a = 0.0; vec3 u = normalize(p);
  for (int i = 0; i < CHARGES; i++) {
    vec4 e = event(float(i), 5.0 + 1.7 * float(i), uSeed); float d = length(u - e.xyz), r = e.w * 0.95, w = 0.018 + 0.03 * e.w; if (d > r + 0.1) continue;
    float arm = smoothstep(0.05, 0.45, nz(u * 5.0 + float(i) * 3.0 + e.xyz * 4.0).x + 0.30 * smoothstep(0.35, 0.0, r));
    a += (exp(-pow((d - r) / w, 2.0)) + 0.22 * smoothstep(r - 0.30, r - 0.02, d) * step(0.55, hash13(vec3(floor(uTime * 14.0), floor(u.xy * 26.0))))) * arm * smoothstep(1.0, 0.5, e.w) * smoothstep(0.0, 0.05, e.w);
  }
  return a;
}
float bandShadow(vec3 p) {
  float l = 1.0, D = length(p); vec3 u = p / D;
  for (int i = 0; i < 3; i++) {
    float r = uBand[i].w; if (r <= 0.0 || D < r * 1.02) continue;
    float s = dot(u, uBand[i].xyz), h = abs(s) / sqrt(max(1.0 - s * s, 1e-6)) * r, half_ = uBandH[i], pen = max(uStarR * (D - r) / D, 1e-4);
    float whole = texture2D(uMask, vec2(atan(dot(u, uBandZ[i]), dot(u, uBandX[i])) / 6.2831853, (float(i) + 0.5) / 4.0)).r;
    l *= 1.0 - whole * min(1.0, half_ / pen) * smoothstep(half_ + pen, half_ - pen, h);
  }
  return l;
}
void main() {
  float dist = length(vV); if (uSide > 0.5 && dist < uDist) discard; if (uSide < -0.5 && dist >= uDist) discard;
  vec3 rd = vV / dist, n = normalize(vN), L = uLightPos - vP; float ld = length(L); vec3 l = L / ld; if (dot(n, rd) > 0.0) n = -n;
  if (uSide == 0.0 && uStarR > 0.0) { vec2 s = sphere(-(vV - vP), rd, uStarR); if (s.x < s.y && s.x > 0.0 && s.x < dist) discard; }
  float foot = dist * uPix / max(abs(dot(n, rd)), 0.15), nl = dot(n, l), rnd = vI.z; bool shell = vI.y > 31.0; int mat = int(mod(vI.y, 32.0) + 0.5);
  float alive = uAlive, life = vI.w * smoothstep(1.3, 0.4, dist), lit = 1.0;
#ifdef BANDS
  lit = bandShadow(vP);
#endif
  vec2 p2 = shell ? vec2(vUv.x, vUv.y * 0.08) : vUv; vec2 tilt; vec4 pl = plates(p2, foot, rnd, tilt);
  vec3 t1 = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))); vec3 flat_ = n; if (mat != 3 && mat != 4) { n = normalize(n + t1 * tilt.x + cross(n, t1) * tilt.y); nl = dot(n, l) * smoothstep(-0.02, 0.06, dot(flat_, l)); }
  vec3 paint = mix(uMetal.zxy * 1.25, uGlow * 0.55, step(0.5, fract(uSeed.y * 3.7))), base = mix(uMetal, paint, pl.w * (mat == 0 || mat == 8 ? 0.7 : 0.15)) * pl.x * (1.0 - 0.55 * pl.y), em = vec3(0.0), warm = vec3(1.0, 0.72, 0.40); float gloss = 40.0, spec = 0.35;
  bool facing = dot(n, normalize(vP)) < -0.25 && uStarR > 0.0; // the side of the star at the centre
  float ch = alive > 0.5 ? charge(vP) : 0.0; vec3 volt = mix(uGlow, vec3(0.85, 0.93, 1.0), 0.45) * 3.4;
  float flick = step(0.80, hash13(vec3(floor(uTime * 1.7 + rnd * 9.0), rnd * 50.0, 1.0))), wind = pl.z * (alive + life * flick);
  if (mat == 0 || mat == 9) { // hull and joints
    em += warm * wind * 0.45 * step(0.45, hash13(floor(vO * 21.0) + 0.5)); base *= 0.85 + 0.3 * rnd; em += volt * ch * (mat == 9 ? 0.8 : pl.y * 0.30);
    if (mat == 9) em += uGlow * alive * (0.02 + 0.55 * smoothstep(0.80, 0.97, sin(vUv.y * 330.0 - uTime * 1.6 + rnd * 20.0)) * (1.0 - smoothstep(0.1, 0.4, foot * 50.0)));
  } else if (mat == 1) { // collectors
    float e = shell ? vUv.y : 1.0, w = foot * 9.0, seam = shell ? smoothstep(0.055 + w, 0.012, e) : 0.0;
    if (facing || (!shell && uStarR == 0.0) || (uStarR > 0.0 && nl > 0.05)) {
      vec2 g = abs(fract(p2 * vec2(150.0, 150.0)) - 0.5); float cell = smoothstep(0.5, 0.40, max(g.x, g.y)) * (1.0 - smoothstep(0.1, 0.4, foot * 150.0)) + 0.88 * smoothstep(0.1, 0.4, foot * 150.0);
      base = mix(uMetal * 0.7, vec3(0.018, 0.032, 0.105) * (0.6 + 0.9 * rnd), cell); gloss = 26.0; spec = 0.22; base = mix(base, uMetal * 0.45, seam);
    } else {
      base *= 0.55 + 0.65 * rnd; em += warm * wind * 0.35;
      // Light of the star leaks through the joints.
      em += uStarCol * seam * (uStarR > 0.0 ? 0.42 : 0.0) * (0.25 + 0.75 * alive) + uStarCol * step(0.955, rnd) * alive * smoothstep(0.35, 0.6, e) * step(e, 0.92) * 0.5 * (0.75 + 0.25 * sin(uTime * 0.6 + rnd * 400.0));
    }
    // A shutter opens and closes in the middle of some panels.
    if (alive > 0.5 && shell && fract(rnd * 17.0) > 0.86) { float o = 0.42 + 0.30 * sin(uTime * 0.45 + rnd * 60.0); float q = 1.0 - o, slat = 0.35 + 0.65 * smoothstep(0.25, 0.4, abs(fract(e * 14.0) - 0.5)); if (e > q) { base *= 0.15; em += uStarCol * slat * (0.25 + 1.5 * smoothstep(q + 0.35, q, e) + 0.9 * smoothstep(0.7, 1.0, e)); } }
    em += volt * ch * seam * 1.5; em += warm * life * flick * smoothstep(0.55, 0.85, e) * 0.4;
  } else if (mat == 2) { // beams and rails
    base *= 0.8; em += volt * ch * 0.55 * (0.35 + 0.65 * smoothstep(0.2, 0.9, nz(vec3(vUv.x * 60.0, rnd * 30.0, uTime * 3.0)).x));
    em += warm * alive * smoothstep(0.985, 1.0, sin(vUv.x * 70.0 - uTime * 2.6 + rnd * 40.0)) * 0.9 * (1.0 - smoothstep(0.05, 0.3, foot * 70.0));
    em += warm * life * flick * step(0.9, fract(vUv.x * 30.0)) * 0.7;
  } else if (mat == 3 && facing) { // land on the inner side of a ring
    vec3 q = vO * 9.0 + uSeed; vec4 n1 = nz(q * 0.55), n2 = nz(q * 1.9 + n1.yzw * 0.35); vec4 n3 = nz(q * 6.5 + n2.yzw * 0.30); float fine = n3.x, tiny = nz(q * 24.0 + n3.yzw * 0.3).x * (1.0 - smoothstep(0.03, 0.15, foot * 216.0)), grit = nz(q * 95.0).x * (1.0 - smoothstep(0.03, 0.15, foot * 855.0));
    float hh = n1.x * 0.95 + n2.x * 0.42 + fine * 0.20 + tiny * 0.09 + grit * 0.04 - 0.02, dry = smoothstep(-0.25, 0.85, nz(q * 0.33 + 7.0).x * 1.2 + n2.x * 0.25 + fine * 0.12);
    vec3 land = mix(vec3(0.030, 0.085, 0.022), vec3(0.085, 0.125, 0.040), sat(0.5 + fine + tiny)); land = mix(land, vec3(0.33, 0.245, 0.135), dry); land = mix(land, vec3(0.17, 0.145, 0.12), smoothstep(0.55, 0.95, hh)); land = mix(land, vec3(0.80), smoothstep(0.98, 1.2, hh + tiny * 0.2)); land *= 0.75 + 0.45 * sat(0.5 + tiny + 0.6 * grit);
    float shore = smoothstep(0.0, 0.03, hh); base = mix(mix(vec3(0.006, 0.026, 0.070), vec3(0.03, 0.15, 0.17), smoothstep(-0.055, 0.0, hh)), land, shore); spec = 0.5 * (1.0 - shore); gloss = 60.0;
    float wear = 1.0 - alive; base = mix(base, mix(vec3(0.13, 0.115, 0.10), vec3(0.23, 0.19, 0.15), sat(0.5 + n2.x)) * (0.75 + 0.5 * fine + 0.4 * tiny), wear * 0.85); spec *= alive;
    vec4 c1 = nz(q * 0.8 + vec3(uTime * 0.02, 0.0, uTime * 0.012)), c2 = nz(q * 3.1 + c1.yzw * 0.5 + uTime * 0.02); float cl = smoothstep(0.15, 1.0, c1.x * 0.8 + c2.x * 0.42 + nz(q * 11.0 + c2.yzw * 0.4).x * 0.22 + 0.10) * alive;
    base = mix(base, vec3(0.86), cl * 0.85); spec *= 1.0 - cl;
    // Cities shine only where another ring really hides the star.
    float night = smoothstep(0.45, 0.08, lit), town = smoothstep(-0.05, 0.55, nz(q * 2.4 + 3.0).x + 0.2) * shore;
    em += warm * night * alive * (pow(sat(nz(q * 19.0).x * 0.9 + 0.1), 2.5) + pow(sat(nz(q * 71.0).x), 2.0) * 1.2 * (1.0 - smoothstep(0.02, 0.1, foot * 600.0))) * town * 5.0 * (1.0 - cl * 0.7);
    pl.y = 0.0;
  } else if (mat == 4) { // mirrors
    if (facing) { float e = shell ? vUv.y : 1.0; base = vec3(0.26, 0.25, 0.235) * (0.75 + 0.5 * rnd) * smoothstep(0.0, 0.05 + foot * 8.0, e); vec3 rr = reflect(rd, n); vec2 h = sphere(vP - uLightPos, rr, max(uStarR, 0.01) * 1.3); float haze = pow(sat(dot(rr, normalize(uLightPos - vP))), 6.0); em += uStarCol * ((h.x < h.y && h.y > 0.0) ? 2.0 : 0.0) + uStarCol * (0.05 + 0.30 * haze) * (0.8 + 0.4 * rnd); spec = 0.0; }
    else { float e = shell ? vUv.y : 1.0, seam = smoothstep(0.07 + foot * 9.0, 0.02, e); base *= 0.7; em += volt * ch * seam * 1.3 + uStarCol * seam * 0.16 * alive + warm * wind * 0.4; }
  } else if (mat == 5) { // rows of lights
    float flow = 0.35 + 0.65 * smoothstep(0.3, 1.0, sin(vUv.x * 42.0 - uTime * 3.2 + rnd * 9.0)); em += mix(uGlow, warm, step(0.55, fract(rnd * 7.0))) * alive * flow * 1.7 + volt * ch * 0.5 + warm * life * flick * 0.8; base *= 0.5;
  } else if (mat == 6) { base = vec3(0.36, 0.27, 0.12) * (0.7 + 0.5 * rnd); em += vec3(1.0, 0.25, 0.12) * step(0.93, rnd) * smoothstep(0.94, 1.0, sin(uTime * 1.6 + rnd * 300.0)) * 2.0 * smoothstep(1.3, 0.4, dist); }
  else if (mat == 7) { em += mix(vec3(0.35, 0.62, 1.0), uStarCol, 0.35) * alive * (2.6 + 0.9 * sin(uTime * 2.4 + rnd * 30.0)); base *= 0.3; }
  else if (mat == 8) { // rooms
    vec2 g = p2 * 210.0, c = floor(g), f = abs(fract(g) - 0.5); float on = step(0.52, hash13(vec3(c, rnd * 77.0))), sharp = 1.0 - smoothstep(0.12, 0.45, foot * 210.0), glow = mix(0.10, on * step(f.x, 0.32) * step(f.y, 0.26), sharp);
    em += mix(warm, vec3(0.75, 0.88, 1.0), step(0.8, hash13(vec3(c, 5.0)))) * glow * (alive + life * flick * 0.8) * 0.75 + volt * ch * pl.y * 0.5; base *= 0.8;
  } else if (mat == 10) { float rust = nz(vO * 40.0 + rnd * 9.0).x; base = mix(uMetal * 0.30, vec3(0.17, 0.085, 0.045), smoothstep(-0.1, 0.6, rust)) * pl.x * (1.0 - 0.5 * pl.y); spec = 0.12; }
  // Soot around the breaches, bare metal at the edge of what is not finished
  if (alive < 0.5) { float s = 0.0; for (int i = 0; i < 8; i++) if (uWound[i].w > 0.0) s = max(s, smoothstep(uWound[i].w * 1.25, uWound[i].w * 0.45, length(vO - uWound[i].xyz) + 0.06 * nz(vO * 11.0).x)); base *= 1.0 - 0.78 * s; em *= 1.0 - s; spec *= 1.0 - s; }
  vec3 hv = normalize(l - rd); float nh = sat(dot(n, hv));
  vec3 col = base * (uLightCol * sat(nl) * lit * 1.05 + vec3(0.030, 0.036, 0.050) * (0.7 + 0.3 * n.y)) + uLightCol * pow(nh, gloss) * spec * sat(nl * 5.0) * lit;
  // Light scattered between the walls inside a shell
  if (uStarR > 0.0) col += base * uStarCol * 0.07 * smoothstep(0.2, -0.7, dot(n, normalize(vP)));
  col += base * 0.05 * pow(1.0 - abs(dot(n, rd)), 3.0);
  gl_FragColor = vec4(col + em, 1.0);
}`;

/** Lightning between two points: a ribbon whose kinks change many times a second. */
const BOLT_V = COMMON + /* glsl */ `attribute vec3 aA, aB; attribute vec2 aS; uniform vec3 uCentre, uSeed; uniform mat3 uG[${GROUPS}]; varying float vK, vE;
void main() {
  float t = position.x, side = position.y, per = 3.5 + 5.0 * fract(aS.y * 7.3), c = uTime / per + aS.y * 9.0, w = fract(c), k = floor(c), on = step(0.35, hash13(vec3(k, aS.y * 31.0, uSeed.x)));
  mat3 g = uG[int(aS.x + 0.5)]; vec3 A = g * aA, B = g * aB, d = B - A; float l = length(d); vec3 up = normalize(A + B + 1e-4), x = d / l, y = normalize(cross(x, up)), z = cross(y, x);
  float beat = floor(uTime * 16.0), i = floor(t * 20.0 + 0.5), env = sin(3.14159 * t);
  vec2 j = vec2(hash13(vec3(i, beat, aS.y * 50.0)), hash13(vec3(i + 40.0, beat, aS.y * 50.0))) - 0.5, slow = vec2(hash13(vec3(floor(t * 5.0), k, 3.0)), hash13(vec3(floor(t * 5.0), k, 9.0))) - 0.5;
  vec3 p = A + d * t + z * l * 0.20 * env + (y * (j.x * 0.10 + slow.x * 0.16) + z * (j.y * 0.10 + slow.y * 0.12)) * l * env + uCentre;
  float dist = length(p); vec3 v = p / dist, s = normalize(cross(v, x)); p += s * side * max(0.0035, dist * uPix * 2.6);
  vK = on * smoothstep(0.0, 0.015, w) * smoothstep(0.17, 0.05, w) * (0.5 + hash13(vec3(beat, aS.y, 1.0))); vE = side;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); if (vK <= 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const BOLT_F = COMMON + /* glsl */ `uniform vec3 uGlow; varying float vK, vE; void main() { float e = 1.0 - abs(vE); gl_FragColor = vec4((mix(uGlow, vec3(1.0), 0.35) * pow(e, 2.0) + vec3(1.0) * pow(e, 9.0)) * vK * 3.6, 0.0); }`;
/** Flames of engines, as nested cones. */
const JET_V = COMMON + /* glsl */ `attribute vec3 aC, aD; attribute vec4 aR; attribute float aG; uniform vec3 uCentre; uniform mat3 uG[${GROUPS}]; varying vec3 vN, vV; varying float vZ, vA, vR;
void main() {
  mat3 g = uG[int(aG + 0.5)]; vec3 d = g * aD, x = normalize(cross(d, abs(d.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), y = cross(d, x); float z = position.z, pulse = 1.0 + 0.10 * sin(uTime * 2.4 - z * 8.0 + aR.w * 9.0);
  float r = mix(aR.x, aR.y, pow(z, 0.8)) * pulse; vec3 o = x * position.x + y * position.y; vV = g * aC + d * z * aR.z + o * r + uCentre; vN = normalize(o * aR.z - d * (aR.y - aR.x)); vZ = z; vA = atan(position.y, position.x); vR = aR.w;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vV, 1.0);
}`;
const JET_F = COMMON + /* glsl */ `uniform vec3 uStarCol; uniform float uStarR, uJet; uniform vec3 uCentre; varying vec3 vN, vV; varying float vZ, vA, vR;
void main() {
  float dist = length(vV); vec3 v = vV / dist; vec2 s = sphere(-uCentre, v, uStarR); if (uStarR > 0.0 && s.x < s.y && s.x > 0.0 && s.x < dist) discard;
  float f = pow(abs(dot(normalize(vN), v)), 2.4), n = 0.62 + 0.55 * nz(vec3(cos(vA) * 1.6, sin(vA) * 1.6, vZ * 5.0 - uTime * 1.6 + vR * 5.0)).x + 0.3 * nz(vec3(cos(vA) * 4.0, sin(vA) * 4.0, vZ * 15.0 - uTime * 3.0)).x;
  float beat = 0.72 + 0.42 * smoothstep(0.2, 1.0, sin(uTime * 2.4 - vZ * 8.0 + vR * 9.0));
  gl_FragColor = vec4(mix(mix(uStarCol, vec3(0.45, 0.68, 1.0), 0.65), vec3(1.0), exp(-vZ * 9.0) * 0.6) * f * max(n, 0.0) * beat * exp(-vZ * 2.6) * smoothstep(1.0, 0.65, vZ) * smoothstep(0.0, 0.015, vZ) * 0.95, 0.0);
}`;
/** A thin film of light that ripples like water. */
const FILM_V = /* glsl */ `attribute vec2 aS; uniform vec3 uCentre; uniform mat3 uG[${GROUPS}]; varying vec3 vO, vV, vN; varying float vR; void main() { mat3 g = uG[int(aS.x + 0.5)]; vO = position; vR = aS.y; vN = g * vec3(0.0, 1.0, 0.0); vV = g * position + uCentre; gl_Position = projectionMatrix * modelViewMatrix * vec4(vV, 1.0); }`;
const FILM_F = COMMON + /* glsl */ `uniform vec3 uGlow, uSeed; varying vec3 vO, vV, vN; varying float vR;
void main() {
  vec3 v = normalize(vV); float r = vR, h = 0.0; vec2 p = vO.xz;
  for (int i = 0; i < 4; i++) { vec4 e = event(float(i), 5.0 + 2.0 * float(i), uSeed); float d = length(p - e.xz * 0.7); h += sin((d - e.w * 1.5) * 44.0) * exp(-pow((d - e.w * 1.5) * 7.0, 2.0)) * (1.0 - e.w); }
  float a = nz(vec3(p * 3.0, uTime * 0.16)).x, b = nz(vec3(p * 9.0 + a * 0.4, -uTime * 0.28)).x, w = a + 0.5 * b, fil = pow(sat(1.0 - abs(w + 0.35 * h) * 1.9), 6.0);
  float edge = pow(r, 7.0), graze = 1.0 / max(abs(dot(vN, v)), 0.22);
  gl_FragColor = vec4((uGlow * (0.014 + 0.17 * edge + 0.028 * max(w, 0.0) + 0.09 * max(h, 0.0)) + vec3(0.8, 0.92, 1.0) * fil * (0.02 + 0.12 * edge)) * min(graze, 2.4), 0.0);
}`;

const GLOW = { transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const;
const GLOWS: V3[] = [[0.35, 0.62, 1.0], [0.25, 0.90, 0.80], [0.66, 0.45, 1.0], [0.45, 0.80, 1.0], [0.95, 0.42, 0.62]];
const attr = (g: THREE.BufferGeometry, k: string, a: Float32Array | number[], n: number, inst = false) => g.setAttribute(k, inst ? new THREE.InstancedBufferAttribute(a instanceof Float32Array ? a : new Float32Array(a), n) : new THREE.BufferAttribute(a instanceof Float32Array ? a : new Float32Array(a), n));

function bolts(m: MegaModel, r: Rng) {
  const g = new THREE.InstancedBufferGeometry(), p: number[] = [], idx: number[] = [], N = 20;
  for (let i = 0; i <= N; i++) { p.push(i / N, -1, 0, i / N, 1, 0); if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
  attr(g, 'position', p, 3); g.setIndex(idx); attr(g, 'aA', m.arcs.flatMap((a) => a.a), 3, true); attr(g, 'aB', m.arcs.flatMap((a) => a.b), 3, true); attr(g, 'aS', m.arcs.flatMap((a) => [a.g, r.f()]), 2, true); g.instanceCount = m.arcs.length;
  return g;
}
function jets(m: MegaModel, r: Rng) {
  const g = new THREE.InstancedBufferGeometry(), c = new THREE.CylinderGeometry(1, 1, 1, 28, 14, true); c.rotateX(Math.PI / 2); c.translate(0, 0, 0.5);
  g.index = c.index; g.setAttribute('position', c.getAttribute('position'));
  const all = m.jets.flatMap((j) => [0.3, 0.6, 1].map((k) => ({ ...j, k, s: r.f() })));
  attr(g, 'aC', all.flatMap((j) => j.c), 3, true); attr(g, 'aD', all.flatMap((j) => j.d), 3, true); attr(g, 'aR', all.flatMap((j) => [j.r0 * j.k, j.r1 * j.k, j.l * (1.15 - 0.3 * j.k), j.s]), 4, true); attr(g, 'aG', all.map((j) => j.g), 1, true); g.instanceCount = all.length;
  return g;
}
function films(m: MegaModel) {
  const g = new THREE.BufferGeometry(), p: number[] = [], s: number[] = [];
  for (const f of m.films) for (let i = 0; i < f.n; i++) { const a = (i / f.n) * Math.PI * 2, b = ((i + 1) / f.n) * Math.PI * 2; p.push(0, f.y, 0, Math.cos(a) * f.r, f.y, Math.sin(a) * f.r, Math.cos(b) * f.r, f.y, Math.sin(b) * f.r); s.push(f.g, 0, f.g, 1, f.g, 1); }
  attr(g, 'position', p, 3); attr(g, 'aS', s, 2);
  return g;
}

const quat = new THREE.Quaternion(), mat4 = new THREE.Matrix4(), vPos = new THREE.Vector3(), vScale = new THREE.Vector3();
const rot3 = (m: THREE.Matrix3, q: Quat) => m.setFromMatrix4(mat4.makeRotationFromQuaternion(quat.set(q[0], q[1], q[2], q[3])));
export interface MegaView {
  /** What is behind the star, what is in front of it, and the glow in front of both. */
  far: THREE.Mesh; near: THREE.Mesh; extra: THREE.Mesh[]; uniforms: Record<string, THREE.IUniform>;
  /** `rel`: centre relative to the camera in radii. */
  update(t: number, rel: readonly number[]): void;
  dispose(): void;
}
export function makeMega(b: Body, data: MeshData, quality: number): MegaView {
  const model = megaModel(b), r = new Rng(b.seed ^ 0x3c3c), around = !b.orbit;
  const mask = new Uint8Array(RING_SECTORS * 4 * 4).fill(255); model.bands.forEach((x, i) => x.mask.forEach((v, k) => { mask[(i * RING_SECTORS + k) * 4] = v * 255; }));
  const tex = new THREE.DataTexture(mask, RING_SECTORS, 4); tex.wrapS = THREE.RepeatWrapping; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const V = (n: number) => Array.from({ length: n }, () => new THREE.Vector3()), glow = GLOWS[Math.floor(model.params.v * 997) % GLOWS.length];
  const uniforms: Record<string, THREE.IUniform> = {
    ...SHARED, uCentre: { value: new THREE.Vector3() }, uG: { value: Array.from({ length: GROUPS }, () => new THREE.Matrix3()) }, uLightPos: { value: new THREE.Vector3() }, uLightCol: { value: new THREE.Vector3(1, 1, 1) }, uStarCol: { value: new THREE.Vector3(1, 0.9, 0.7) }, uStarR: { value: 0 },
    uMetal: { value: new THREE.Vector3(...model.params.tint) }, uSeed: { value: new THREE.Vector3((b.seed % 101) / 11, (b.seed % 103) / 13, (b.seed % 107) / 17) }, uGlow: { value: new THREE.Vector3(...glow) }, uAlive: { value: model.params.state === 'intact' ? 1 : 0 }, uDist: { value: 1 }, uJet: { value: 1 },
    uBand: { value: model.bands.length ? [0, 1, 2].map((i) => new THREE.Vector4(0, 1, 0, model.bands[i]?.r ?? 0)) : [0, 1, 2].map(() => new THREE.Vector4()) }, uBandX: { value: V(3) }, uBandZ: { value: V(3) }, uBandH: { value: new THREE.Vector4(...[0, 1, 2].map((i) => model.bands[i]?.half ?? 0), 0) }, uMask: { value: tex },
    uWound: { value: Array.from({ length: 8 }, (_, i) => { const w = model.wounds[i]; return w ? new THREE.Vector4(...w.c, w.r) : new THREE.Vector4(); }) },
  };
  const defines: Record<string, unknown> = { CHARGES: quality > 1 ? 7 : quality > 0 ? 5 : 3, ...(model.bands.length ? { BANDS: 1 } : {}) };
  const g = new THREE.BufferGeometry(); attr(g, 'position', data.pos, 3); attr(g, 'normal', data.nor, 3); attr(g, 'uv', data.uv, 2); attr(g, 'aInfo', data.info, 4); g.setIndex(new THREE.BufferAttribute(data.index, 1));
  const side = (v: number, extra: Record<string, unknown> = {}) => new THREE.ShaderMaterial({ uniforms: { ...uniforms, uSide: { value: v } }, vertexShader: VERT, fragmentShader: FRAG, defines: { ...defines, ...extra }, transparent: true, blending: THREE.NoBlending });
  const mats: THREE.Material[] = [], geos: THREE.BufferGeometry[] = [g], mesh = (x: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(x, m); o.frustumCulled = false; mats.push(m); return o; };
  const far = mesh(g, side(1)), near = mesh(g, side(around ? -1 : 0)), extra: THREE.Mesh[] = []; far.visible = around;
  let debris: THREE.InstancedMesh | null = null;
  if (model.chunks.length) {
    const s = shard(() => r.f()), x = new THREE.BufferGeometry(); attr(x, 'position', s.pos, 3); attr(x, 'normal', s.nor, 3); geos.push(x);
    const m = side(0, { DEBRIS: 1 }); mats.push(m); debris = new THREE.InstancedMesh(x, m, model.chunks.length); debris.frustumCulled = false; debris.instanceMatrix.setUsage(THREE.DynamicDrawUsage); extra.push(debris);
  }
  const light = (x: THREE.BufferGeometry, vertexShader: string, fragmentShader: string) => { geos.push(x); extra.push(mesh(x, new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, ...GLOW }))); };
  if (model.jets.length) light(jets(model, r), JET_V, JET_F);
  if (model.films.length) light(films(model), FILM_V, FILM_F);
  if (model.arcs.length) light(bolts(model, r), BOLT_V, BOLT_F);
  const set = (v: THREE.Vector3, a: V3) => v.set(a[0], a[1], a[2]);
  return {
    far, near, extra, uniforms,
    update(t, rel) {
      (uniforms.uCentre.value as THREE.Vector3).set(rel[0], rel[1], rel[2]); uniforms.uDist.value = Math.hypot(rel[0], rel[1], rel[2]);
      const turn = model.groups.map((x) => (b.spin ? qMul(b.axis, qAxis(x.axis, groupAngle(b, x, t))) : b.axis));
      turn.forEach((q, i) => rot3((uniforms.uG.value as THREE.Matrix3[])[i], q));
      model.bands.forEach((x, i) => { const n = qRot(b.axis, x.n), q = turn[x.group]; (uniforms.uBand.value as THREE.Vector4[])[i].set(n[0], n[1], n[2], x.r); set((uniforms.uBandX.value as THREE.Vector3[])[i], qRot(q, x.x)); set((uniforms.uBandZ.value as THREE.Vector3[])[i], qRot(q, x.z)); });
      if (debris) {
        model.chunks.forEach((k, i) => { const { c, q } = chunkPose(k, t), p = qRot(b.axis, c), o = qMul(b.axis, q); mat4.compose(vPos.set(p[0], p[1], p[2]), quat.set(o[0], o[1], o[2], o[3]), vScale.set(k.h[0], k.h[1], k.h[2])); debris!.setMatrixAt(i, mat4); });
        debris.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() { mats.forEach((m) => m.dispose()); geos.forEach((x) => x.dispose()); debris?.dispose(); tex.dispose(); },
  };
}

/** One mesh for every shader a structure may need, to compile them in advance. */
export function warmMega(quality: number): THREE.Mesh[] {
  const find = (type: Body['type'], ok: (p: Body['mega'] & object) => boolean): Body => { for (let seed = 1; ; seed++) { const mega = megaParams(seed); if (ok(mega)) return { id: 'warm', key: 'm0', type, name: '', parent: null, radius: 1, boundary: 1, clearance: 1, arrive: 1, mode: 'blocked', hidden: true, orbit: null, axis: [0, 0, 0, 1], spin: 0, seed, mega }; } };
  const none: MeshData = { pos: new Float32Array(9), nor: new Float32Array(9), uv: new Float32Array(6), info: new Float32Array(12), index: new Uint32Array([0, 1, 2]) };
  const all = [find('ringworld', (p) => p.design === 2 && p.state === 'intact'), find('gate', (p) => p.design === 0 && p.state === 'destroyed'), find('gate', (p) => p.design === 0 && p.state === 'intact'), find('engine', (p) => p.design === 0 && p.state === 'intact')].map((b) => makeMega(b, none, quality));
  return all.flatMap((v) => [v.near, ...v.extra]);
}
