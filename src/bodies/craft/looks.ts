import * as THREE from 'three';
import { COMMON, SHARED } from '../../render/glsl';
import type { Side } from '../../space/craft';
import { SPIN } from './forge';

/** Light of every side: shots, blasts, shields and the point it becomes far away. */
export const SIDE_LIGHT: Record<Side | 'player', [number, number, number]> = { civil: [1, 0.80, 0.52], pirates: [1, 0.30, 0.05], ai: [0.10, 0.85, 1], hostile: [0.72, 1, 0.16], aliens: [0.60, 0.20, 1], player: [0.50, 0.76, 1] };

/** The scene has a near plane of its own, moved to the nearest thing, and no far one: a station is right at any distance. `uDepth` is that plane, 0 for things docked to the ship. */
const CLIP = /* glsl */ `uniform float uDepth; vec4 clip(vec3 w, float behind) { vec4 p = projectionMatrix * viewMatrix * vec4(w, 1.0); if (uDepth > 0.0) p.z = p.w * (1.0 - 2.0 * uDepth / (p.w + behind)); return p; }`;
const PLACE = /* glsl */ `attribute vec4 color, aK, aI, aJ; varying vec3 vN, vC, vL, vW; varying vec4 vI, vJ; uniform float uTime;
  vec3 turned(vec3 p, float s) { if (s < 0.5) return p; float a = uTime * ${SPIN} * (s > 1.5 ? -1.0 : 1.0), c = cos(a), d = sin(a); return vec3(c * p.x - d * p.y, d * p.x + c * p.y, p.z); }`;
/** aI: engines, damage, hit, seed. aJ: glow, scale, real length in km, side. */
const HULL_VERT = PLACE + CLIP + /* glsl */ `attribute vec2 aUV; varying vec4 vK; varying vec2 vT; varying float vA;
void main() {
  vI = aI; vJ = aJ; vC = color.rgb * color.rgb; vA = color.a; vT = aUV; float w = aK.w * 12.75, s = floor(w * 0.25 + 0.02); vK = vec4(aK.x, aK.y * 12.75, aK.z, w - 4.0 * s); vL = position;
  mat4 m = modelMatrix * instanceMatrix; vN = normalize(mat3(m) * turned(normal.xyz, s)); vec4 p = m * vec4(turned(position, s), 1.0); vW = p.xyz; gl_Position = clip(vW, 0.0);
}`;
const HULL = COMMON + /* glsl */ `
uniform vec3 uSun, uSunCol, uFill, uFillDir, uSkyCol, uSides[5]; varying vec3 vN, vC, vL, vW; varying vec4 vI, vJ, vK; varying vec2 vT; varying float vA;
float box(vec2 f, vec2 h, float s) { vec2 d = abs(f) - h; return smoothstep(s, -s, max(d.x, d.y)); }
// Lit windows stand in rows, some floors and blocks are dark. Seen from afar they join into fewer larger ones, so that they always stay points of light.
vec4 windows(vec2 p, float cell, float foot, float seed) {
  float l = max(0.0, log2(foot * 3.6 / cell)), k = floor(l); vec4 sum = vec4(0.0);
  for (int i = 0; i < 2; i++) {
    float q = k + float(i), w = i == 0 ? 1.0 - (l - k) : l - k, far = min(q, 3.0); vec2 c = cell * exp2(q) * vec2(1.0, 0.9), a = p / c, id = floor(a);
    float h = hash13(vec3(id, q + seed)), row = step(0.42, hash13(vec3(id.y, seed + q, 5.0))), part = hash13(vec3(floor(id / vec2(9.0, 4.0)), seed + 5.0)), glass = row * box(fract(a) - 0.5, vec2(0.30, 0.17 + 0.03 * far), clamp(foot / c.y, 0.03, 0.35)), on = step(h, (0.10 + 0.75 * part * part) * (1.0 - 0.17 * far));
    vec3 t = fract(h * 23.0) > 0.86 ? vec3(0.62, 0.82, 1.0) : mix(vec3(1.0, 0.55, 0.22), vec3(1.0, 0.78, 0.52), fract(h * 57.0)); sum += vec4(t * (0.25 + 1.5 * pow(fract(h * 91.0), 3.0)) * on, 1.0) * glass * w;
  }
  return sum;
}
void main() {
  vec3 n = normalize(vN), v = normalize(-vW); if (dot(n, v) < 0.0) n = -n;
  vec3 col = vC, e = vec3(0.0); float metal = vK.x, code = floor(vK.y + 0.02), rough = vK.z, plain = step(1.5, vK.w), wear = plain > 0.5 ? 0.0 : vK.w, foot = length(vW) * uPix / vJ.y, km = vJ.z, seed = vI.w, seen = 1.0; int side = int(vJ.w + 0.5);
  if (code < 0.5 || code > 4.5) {
    float fine = 16.0 * pow(km / 0.06, 0.6);
    if (plain < 0.5) {
      // Plating: the larger the thing, the more plates it is made of. Broad sections differ a little in tone.
      float row = floor(vT.y * fine * 1.15), rh = hash13(vec3(row, 17.0, 5.0)); vec2 q = vec2(vT.x * fine * (0.38 + 0.50 * rh) + rh * 37.0, vT.y * fine * 1.15), c = vec2(floor(q.x), row), f = abs(fract(q) - 0.5), Qf = vT * fine * vec2(0.13, 0.19) + 0.37, Q = floor(Qf), g = max(vec2(0.012), vec2(0.7, 0.9) * foot * fine);
      float fade = 1.0 - smoothstep(0.12, 0.6, foot * fine * 1.7), rnd = hash13(vec3(c, 3.0)), broad = hash13(vec3(Q, 11.0)), line = max(smoothstep(0.5 - g.x * 1.6, 0.5 - g.x * 0.4, f.x), smoothstep(0.5 - g.y * 1.6, 0.5 - g.y * 0.4, f.y)) * fade * mix(1.0, 0.40, smoothstep(0.1, 1.0, km)); vec2 F2 = abs(fract(Qf) - 0.5); line = max(line, max(smoothstep(0.485 - foot * fine * 0.13, 0.496, F2.x), smoothstep(0.48 - foot * fine * 0.19, 0.494, F2.y)) * smoothstep(0.1, 1.0, km) * 0.9 * (1.0 - smoothstep(0.1, 0.5, foot * fine * 0.19)));
      vec2 q2 = vT * fine * vec2(4.3, 6.1), f2 = abs(fract(q2) - 0.5); float bits = step(0.87, hash13(vec3(floor(q2), 7.0))) * step(max(f2.x, f2.y), 0.38) * (1.0 - smoothstep(0.08, 0.35, foot * fine * 6.0));
      if (wear > 0.85) col = mix(col, broad > 0.5 ? vec3(0.13, 0.125, 0.12) : vec3(0.26, 0.20, 0.14), step(0.80, rnd) * 0.75);
      col *= (0.88 + 0.20 * rnd * fade + 0.10 * (1.0 - fade)) * (0.84 + 0.30 * broad); col *= 1.0 - 0.42 * line - 0.26 * bits; rough += 0.16 * (rnd - 0.5) * fade;
    }
    if (wear > 0.01) {
      float g = nz(vL * 15.0 + seed).x + 0.6 * nz(vL * 47.0).x + 0.35 * nz(vL * 140.0).x, chips = smoothstep(0.50, 0.66, g) * wear, dirt = sat(0.2 + nz(vL * vec3(22.0, 7.0, 9.0) + 3.0).x * 0.9) * wear;
      col = mix(col * (1.0 - 0.55 * dirt), vec3(0.34, 0.33, 0.32), chips); col = mix(col, vec3(0.20, 0.085, 0.03), smoothstep(0.40, 0.52, g) * (1.0 - chips) * wear * 0.75); metal = mix(metal, 0.85, chips); rough = mix(rough + 0.12 * dirt, 0.38, chips);
    }
    if (code > 4.5) {
      if (code < 5.5) { vec4 w = windows(vT, 0.0075 * pow(km, 0.35) / km, foot, seed); col = mix(col, vec3(0.015, 0.02, 0.03), w.a); rough = mix(rough, 0.15, w.a); e = w.rgb * 1.7; }
      else if (code < 6.5) { float s = (vT.x + vT.y) * fine * 0.55, a = fwidth(s); col = mix(col, vec3(0.02), smoothstep(0.25 + a, 0.25 - a, abs(fract(s) - 0.5))); }
      else if (code < 7.5) {
        // Fields, woods and ponds under a roof of glass.
        float a = nz(vL * 11.0 + 5.0).x + 0.5 * nz(vL * 31.0).x + 0.35 * nz(vL * 90.0).x * smoothstep(0.02, 0.004, foot); vec2 q = vT * fine * 0.22; float h = hash13(vec3(floor(q), 2.0)), pond = smoothstep(0.42, 0.50, -a);
        vec3 land = mix(vec3(0.018, 0.055, 0.016), vec3(0.085, 0.13, 0.038), sat(0.5 + a)); land = mix(land, h > 0.72 ? vec3(0.17, 0.145, 0.055) : vec3(0.05, 0.11, 0.030), step(0.45, h) * 0.6); col = mix(land, vec3(0.012, 0.045, 0.065), pond) * 0.95;
        vec2 g = abs(fract(vT * fine * 0.30) - 0.5); float frame = max(smoothstep(0.46, 0.485, g.x), smoothstep(0.44, 0.475, g.y)) * (1.0 - smoothstep(0.1, 0.5, foot * fine)); vec4 w = windows(vT + 0.3, 0.012 / km, foot, 9.0);
        e = land * 0.55 * vec3(1.0, 0.90, 0.68) + w.rgb * 0.5 * step(0.55, h) * (1.0 - pond); col = mix(col, vec3(0.5), frame); e *= 1.0 - frame; rough = 0.12; metal = 0.0;
      } else if (code < 8.5) {
        vec2 q = vT * fine * 0.9, f = abs(fract(q) - 0.5), f2 = abs(fract(q * 6.0) - 0.5); float fd = 1.0 - smoothstep(0.1, 0.5, foot * fine), h = hash13(vec3(floor(q), 4.0));
        col *= 0.7 + 0.7 * h; col = mix(col, vec3(0.5, 0.42, 0.25), max(smoothstep(0.465, 0.485, f.x), smoothstep(0.465, 0.485, f.y)) * fd * 0.8); col = mix(col, vec3(0.10, 0.13, 0.22), smoothstep(0.42, 0.46, f2.y) * (1.0 - smoothstep(0.02, 0.1, foot * fine)) * 0.6);
      } else if (code < 9.5) {
        // Colours of a thin film run over the skin, and light wanders through its veins.
        float nv = sat(dot(n, v)); vec4 w = nz(vL * 5.0 + seed), w2 = nz(vL * 14.0 + w.yzw * 0.35); float t = nv * 1.15 + 0.30 * w.x + 0.10 * w2.x + vL.z * 0.7; vec3 film = 0.5 + 0.5 * cos(6.2832 * (t * vec3(1.0, 1.12, 0.94) + vec3(0.02, 0.42, 0.72)));
        film = mix(film, vec3(0.40, 0.22, 0.90), 0.32); float vein = pow(sat(1.0 - abs(w2.x + 0.4 * w.x) * 1.7), 9.0), beat = 0.55 + 0.45 * sin(uTime * 1.9 + vL.z * 9.0 + w.x * 3.0 + seed);
        e = vec3(0.48, 0.14, 1.0) * (vein * beat * 0.42 + pow(1.0 - nv, 3.0) * 0.42); col = mix(col, film * 0.8 + 0.02, 0.35 + 0.65 * (1.0 - nv)); metal = 0.85; rough = vK.z + 0.10 * w2.x; n = normalize(n - w2.yzw * 0.03);
      } else if (code < 10.5) { vec2 q = vT * fine * 0.5, f = abs(fract(q) - 0.5); float bar = smoothstep(0.40, 0.44, f.x) * smoothstep(0.30, 0.26, f.y); e = col * vec3(1.0, 0.86, 0.66) * (0.34 + 0.25 * hash13(vec3(floor(q), 1.0))) * (0.5 + 0.5 * vA) + vec3(1.0, 0.85, 0.62) * bar * 0.8; }
      else if (code > 11.5) {
        // Bare rock: the same uneven ground as that of asteroids.
        vec4 a = nz(vL * 7.0), b = nz(vL * 23.0), d = nz(vL * 80.0) * (1.0 - smoothstep(0.004, 0.015, foot)); n = normalize(n - (a.yzw * 0.09 + b.yzw * 0.12 + d.yzw * 0.12)); col *= 0.80 + 0.45 * a.x + 0.35 * b.x + 0.25 * d.x;
      } else {
        // Pressed ribs of a container wall: the normal leans to the sides.
        float k = fine * 14.0, a = 1.0 - smoothstep(0.12, 0.45, foot * k / 6.28), h = sin(vT.x * k) * a * 0.35 * vJ.y / k; vec3 px = dFdx(vW), py = dFdy(vW), r1 = cross(py, n), r2 = cross(n, px); float det = dot(px, r1);
        n = normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) * 2.2); col *= 0.90 + 0.10 * sin(vT.x * k) * a;
      }
    }
    if (vI.y > 0.01) {
      // Burnt places grow from a few spots over the whole hull; their edges still glow.
      float g = 0.5 + 0.42 * nz(vL * 6.0 + seed * 1.7).x + 0.22 * nz(vL * 21.0 + seed).x + 0.10 * nz(vL * 70.0).x, lim = 1.02 - 0.72 * vI.y, burn = smoothstep(lim, lim + 0.14, g), rim = burn * (1.0 - smoothstep(lim + 0.03, lim + 0.12, g)), hot = sat(nz(vL * 26.0 + vec3(0.0, uTime * 0.5, 0.0)).x * 1.7 - 0.12 + 0.25 * vI.y);
      col = mix(col, vec3(0.012, 0.011, 0.010), burn * 0.93); metal *= 1.0 - burn; rough = mix(rough, 0.9, burn); seen = 1.0 - burn;
      e = e * seen + (side == 4 ? vec3(0.65, 0.25, 1.0) : side == 2 ? vec3(0.35, 0.85, 1.0) : vec3(1.0, 0.30, 0.05)) * rim * hot * (1.6 + 2.6 * vI.y);
    }
  }
  rough = clamp(rough, 0.08, 1.0);
  vec3 f0 = mix(vec3(0.04), col, metal), dif = col * (1.0 - metal), l = uSun, h = normalize(l + v);
  float nl = sat(dot(n, l)), nv = sat(dot(n, v)) + 1e-3, nh = sat(dot(n, h)), a = rough * rough, a2 = a * a;
  float D = a2 / (PI * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0)), k = a * 0.5, G = 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k));
  vec3 F = f0 + (1.0 - f0) * pow(1.0 - sat(dot(h, v)), 5.0), Fv = f0 + (1.0 - f0) * pow(1.0 - nv, 5.0) * (1.0 - 0.6 * rough), r = reflect(-v, n);
  vec3 c = (dif * 0.5 + min(D * G, 40.0) * F) * uSunCol * nl * mix(1.0, vA, 0.55);
  c += (Fv * uSunCol * pow(sat(dot(r, l)), mix(60.0, 3.0, rough)) * 0.35 + dif * uFill * sat(dot(n, uFillDir) * 0.6 + 0.4) + Fv * uFill * smoothstep(-0.3, 0.8, dot(r, uFillDir)) * 0.8 + (dif * 0.6 + Fv * (0.7 + 0.5 * r.y)) * uSkyCol * 1.4) * vA + e;
  if (code > 3.5 && code < 4.5) c = vC * (0.15 + 7.0 * smoothstep(0.93, 1.0, sin(uTime * 2.6 + seed)));
  else if (code > 2.5 && code < 3.5) c = vC * (1.35 + 0.5 * sin(vL.z * 26.0 - uTime * 3.2 + seed)) * (1.0 - 0.8 * vI.y * step(0.4, fract(uTime * 3.1 + seed + vL.z)));
  else if (code > 1.5 && code < 2.5) { float t = sat((vK.y - 2.0) / 0.4), core = exp(-t * t * mix(14.0, 4.0, vI.x)), ring = exp(-pow((t - 0.80) / 0.12, 2.0)); c = vC * (0.10 + 1.5 * vI.x) * (1.0 - 0.6 * t) + vC * ring * (0.16 + 1.7 * vI.x) + mix(vC, vec3(1.0), 0.75) * core * (0.4 + 7.0 * vI.x) * (0.93 + 0.07 * sin(uTime * 31.0 + seed)); }
  else if (code > 0.5 && code < 1.5) c = vC * (0.45 + 1.75 * nv * nv);
  float edge = pow(1.0 - nv, 2.0); c *= 1.0 - 0.5 * vJ.x;
  c += uSides[side] * edge * vI.z * 1.4 + vec3(0.34, 1.0, 0.70) * vJ.x * (edge * 0.9 + 0.05) * (0.75 + 0.25 * sin(uTime * 3.4));
  gl_FragColor = vec4(c, 1.0);
}`;

/** The same shapes made of light. aI.x: 0 an outline that shows a place, 1 a bright edge, 2 a shield that has been hit; aI.y: how much; aI.w: seed. */
const GLOW_VERT = PLACE + CLIP + /* glsl */ `attribute vec4 aS; attribute vec2 aUV; uniform float uPix; varying vec2 vT;
void main() {
  vI = aI; vJ = aJ; vC = vec3(color.a, aK.y * 12.75, 0.0); vL = position; vT = aUV; float s = floor(aK.w * 12.75 * 0.25 + 0.02); bool flatOne = aI.x < 0.5; mat4 m = modelMatrix * instanceMatrix;
  vec3 k = flatOne ? normal.xyz : aS.xyz, p = position; float far = length((m * vec4(position, 1.0)).xyz) * uPix / aJ.y; if (!flatOne) p += k * (aI.x > 1.5 ? 0.030 : max(0.007, far * 2.6));
  vN = normalize(mat3(m) * turned(k, s)); vW = (m * vec4(turned(p, s), 1.0)).xyz;
  // An edge lies a little behind the thing itself, so that only its outer line is seen.
  gl_Position = clip(vW, aI.x > 0.5 && aI.x < 1.5 ? aJ.y * 0.10 : 0.0);
}`;
const GLOW = COMMON + /* glsl */ `uniform vec3 uSides[5]; varying vec3 vN, vC, vL, vW; varying vec4 vI, vJ; varying vec2 vT;
void main() {
  vec3 n = normalize(vN), v = normalize(-vW); float nv = dot(n, v);
  if (vI.x < 0.5) {
    // A hologram: thin at the front, bright at the edges, with lines running through it. Amber while it does not fit, mint when it does.
    vec3 c = mix(vec3(1.0, 0.44, 0.08), vec3(0.22, 1.0, 0.62), smoothstep(0.35, 0.95, vI.y)); float foot = length(vW) * uPix / vJ.y, fine = 5.0 * pow(vJ.z / 0.06, 0.4), s = vL.z * fine * 9.0 - uTime * 1.1; vec2 g = abs(fract(vT * fine) - 0.5);
    float edge = pow(1.0 - abs(nv), 1.6), net = max(smoothstep(0.47 - foot * fine, 0.49, g.x), smoothstep(0.47 - foot * fine, 0.49, g.y)) * (1.0 - smoothstep(0.05, 0.3, foot * fine)), scan = 0.75 + 0.25 * sin(s * 6.2832) * (1.0 - smoothstep(0.1, 0.4, foot * fine * 9.0)), wave = exp(-pow((fract(uTime * 0.35) * 1.6 - 0.8 - vL.z) * 14.0, 2.0));
    gl_FragColor = vec4(c * ((0.035 + 0.75 * edge + 0.28 * net) * scan + wave * 0.22) * (0.75 + 0.35 * smoothstep(0.9, 1.0, vI.y)), 0.06); return;
  }
  if (vI.x < 1.5) { if (nv > 0.0) discard; gl_FragColor = vec4(vec3(0.30, 1.0, 0.68) * (0.95 + 0.35 * sin(uTime * 3.4)) * vI.y, vI.y); return; }
  if (nv < 0.0) discard;
  int side = int(vJ.w + 0.5); vec4 w = nz(vL * 7.0 + vec3(0.0, 0.0, uTime * 1.6) + vI.w); float web = pow(sat(1.0 - abs(w.x + 0.5 * nz(vL * 19.0 + w.yzw * 0.3).x) * 1.9), 4.0);
  gl_FragColor = vec4(uSides[side] * (pow(1.0 - nv, 2.2) * 1.3 + web * 1.1 + 0.05) * vI.y, 0.0);
}`;

/** Every light, flame, spark and puff of smoke is a flat piece of one mesh. aA: u, v, kind, seed. aB: colour and age. aD: two numbers of its own. */
const FX_VERT = CLIP + /* glsl */ `attribute vec4 aA, aB; attribute vec2 aD; varying vec4 vA, vB; varying vec2 vD; void main() { vA = aA; vB = aB; vD = aD; gl_Position = clip(position, 0.0); }`;
const FX = COMMON + /* glsl */ `varying vec4 vA, vB; varying vec2 vD;
void main() {
  vec2 q = vA.xy; float kind = floor(vA.z + 0.5), seed = vA.w, age = vB.w, r = length(q); vec3 c = vB.rgb;
  if (kind < 0.5) { float g = sat(1.0 - r); gl_FragColor = vec4(c * (g * g * g * 0.55 + exp(-r * r * 26.0)) * g + dot(c, vec3(0.4)) * exp(-r * r * 60.0) * vD.x, 0.0); return; }
  if (kind < 1.5) {
    // A streak: a white core in a coloured sheath, thin and dim toward its tail.
    float L = vD.x, d = length(vec2(max(abs(q.x) - L, 0.0), q.y)), t = mix(1.0, sat((q.x + L) / (2.0 * L + 0.001)), vD.y); d /= 0.35 + 0.65 * sqrt(t); float g = sat(1.0 - d);
    gl_FragColor = vec4((c * (g * g * 0.8 + exp(-d * d * 7.0)) + mix(c, vec3(1.0), 0.72) * exp(-d * d * 34.0) * 2.6) * t * t * age * g, 0.0); return;
  }
  if (kind < 2.5) {
    // A blast: a ball of torn fire a few steps deep. It opens in the middle, cools from white through the colour of its side to dark smoke.
    float R = r * 1.45, grow = 1.0 - pow(1.0 - age, 2.8), S = mix(0.14, 0.86, grow), lim = S * 1.45; vec3 sum = vec3(0.0); float thick = 0.0;
    if (R < lim) {
      float half_ = sqrt(lim * lim - R * R), steps = vD.x, dz = 2.0 * half_ / steps, off = hash13(vec3(gl_FragCoord.xy, seed)), hollow = smoothstep(0.05, 0.55, age) * 0.80;
      for (float i = 0.0; i < steps; i++) {
        vec3 p = vec3(q * 1.45, half_ - (i + off) * dz) / S; float l = length(p); vec4 w = nz(p * 0.85 + seed * 3.1); float n = w.x + 0.55 * nz(p * 2.3 + w.yzw * 0.35 - p * age * 0.8 + seed).x + 0.30 * nz(p * 6.1 + w.yzw * 0.5).x;
        float d = sat((1.0 - l + 0.42 * n) * 2.6) * smoothstep(hollow - 0.30, hollow + 0.12, l + 0.20 * n) * sat(0.85 + 0.9 * n - 1.05 * age); d *= dz / S;
        float t = sat(1.12 - age * 1.15 + 0.55 * n - 0.40 * l), t3 = t * t * t; sum += (c * t * (0.35 + 2.6 * t) + mix(c, vec3(1.0, 0.92, 0.80), 0.7) * t3 * t3 * 6.0) * d * (1.0 - thick); thick += (1.0 - thick) * sat(d * 0.9);
      }
    }
    float flash = exp(-R * R * mix(9.0, 22.0, sat(age * 5.0))) * exp(-age * 13.0), W = 0.22 + 1.15 * sqrt(age), wave = exp(-pow((R - W) / 0.05, 2.0)) * pow(1.0 - age, 4.0) * 0.10 * sat(0.6 + 1.6 * nz(vec3(q / max(r, 1e-3) * 1.4, seed)).x);
    sum += mix(c, vec3(1.0), 0.8) * flash * 8.0 + c * wave; float end = pow(1.0 - age, 0.9) * smoothstep(1.0, 0.86, r); gl_FragColor = vec4(sum * end, thick * 0.35 * end); return;
  }
  if (kind < 3.5) { float x = q.x, w = mix(1.0, 0.22, x), y = q.y / w, f = exp(-y * y * 3.2) * exp(-x * 3.4) * smoothstep(1.0, 0.55, x) * smoothstep(1.0, 0.7, abs(q.y)), n = 0.80 + 0.35 * nz(vec3(q.y * 2.0, x * 5.0 - uTime * 9.0, seed)).x; gl_FragColor = vec4((c * f * n + mix(c, vec3(1.0), 0.8) * exp(-y * y * 11.0 - x * 9.0)) * age * 1.5, 0.0); return; }
  if (kind < 4.5) { float n = nz(vec3(q * 1.1, seed + age * 0.8)).x + 0.5 * nz(vec3(q * 2.9, seed - age)).x, a = sat(1.0 - r * r) * sat(0.55 + 0.7 * n) * (1.0 - age) * smoothstep(0.0, 0.12, age) * 0.80; gl_FragColor = vec4((vec3(0.045) + c * 0.07 + c * exp(-age * 8.0) * 1.1) * a, a); return; }
  if (kind < 5.5) {
    // A trail: the hot air right behind the thing, then thinner and wider.
    float y = q.y, x = q.x, n = nz(vec3(x * 9.0 - uTime * 2.6, y * 0.9, seed)).x, a = exp(-y * y * 4.2) * (1.0 - y * y) * pow(1.0 - x, 1.7) * (0.85 + 0.45 * n);
    gl_FragColor = vec4((c * a * 1.25 + mix(c, vec3(1.0), 0.75) * exp(-y * y * 26.0) * exp(-x * 7.0) * 2.6) * age, 0.0); return;
  }
  if (kind < 6.5) {
    // The beam: rings of light sink through a soft cone toward the ship.
    float y = q.y / vD.x, x = q.x, body = sqrt(max(1.0 - y * y, 0.0)), arc = x * vD.y - 0.10 * body, n = nz(vec3(x * vD.y * 1.4 + uTime * 0.9, y * 2.2, 3.0)).x, ring = pow(0.5 + 0.5 * sin(arc * 9.0 + uTime * 5.0), 7.0);
    float a = body * (0.07 + 0.20 * pow(abs(y), 2.0) + 0.17 * ring + 0.18 * sat(n)) * smoothstep(0.0, 0.10, x) * smoothstep(1.08, 0.76, x + 0.16 * y * y) * smoothstep(1.0, 0.72, abs(y)); gl_FragColor = vec4(c * a * age, 0.0); return;
  }
  // The ray of the aliens: threads of light wound around a core.
  float L = vD.x, u = q.x / max(L, 1.0), y = q.y, k = q.x * 0.10, e = smoothstep(1.02, 0.96, abs(u)), t1 = 0.42 * sin(k + uTime * 23.0 + seed), t2 = 0.42 * sin(k * 1.31 - uTime * 19.0 + 2.0 + seed);
  gl_FragColor = vec4((c * (exp(-pow((y - t1) * 8.0, 2.0)) + exp(-pow((y - t2) * 8.0, 2.0)) + 0.55 * exp(-y * y * 5.0) * (1.0 - y * y)) + mix(c, vec3(1.0), 0.75) * exp(-y * y * 90.0) * 3.0) * e * age, 0.0);
}`;

const sides = ['civil', 'pirates', 'ai', 'hostile', 'aliens'] as const;
export const sideIndex = (s: Side) => sides.indexOf(s);
/** Light that falls on everything; `depth` is apart for things docked to the ship. */
export const craftLight = () => ({ ...SHARED, uSun: { value: new THREE.Vector3(1, 0, 0) }, uSunCol: { value: new THREE.Vector3(1, 1, 1) }, uFill: { value: new THREE.Vector3() }, uFillDir: { value: new THREE.Vector3(0, -1, 0) }, uSkyCol: { value: new THREE.Vector3(0.012, 0.014, 0.02) }, uSides: { value: sides.map((s) => new THREE.Vector3(...SIDE_LIGHT[s])) }, uDepth: { value: 0 } });
export type CraftLight = ReturnType<typeof craftLight>;
export const hullMaterial = (u: CraftLight) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: HULL_VERT, fragmentShader: HULL, side: THREE.DoubleSide });
/** `depthOnly` marks the nearest surface first, so that an outline does not show its own insides. */
export const glowMaterial = (u: CraftLight, depthOnly = false) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: GLOW_VERT, fragmentShader: GLOW, side: THREE.DoubleSide, transparent: true, depthWrite: depthOnly, colorWrite: !depthOnly, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, premultipliedAlpha: true });
export const fxMaterial = (u: CraftLight) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: FX_VERT, fragmentShader: FX, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, premultipliedAlpha: true });
