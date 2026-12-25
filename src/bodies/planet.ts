import * as THREE from 'three';
import { boxMaterial } from '../render/glsl';
import type { Body, PlanetType } from '../universe/types';

const FRAG = /* glsl */ `
uniform vec3 uSun, uSunCol;       // direction to the light in world axes, its colour
uniform mat3 uRot;                // world to body axes
uniform samplerCube uMap;
uniform float uMapSize, uMapOn;
uniform vec3 uTint, uTint2, uAtmCol;
uniform float uSea, uClouds, uAtmH, uAtmDens, uFrost, uBands;
uniform vec3 uSeed;
uniform float uKind, uLook;
uniform vec4 uRing;               // inner, outer, opacity, seed
uniform vec3 uRingTint, uRingN;
uniform vec3 uFill, uFillDir;     // weak second light, for example from the parent planet

uniform float uStorm, uAurora, uGeyser, uDust;
uniform float uLone; // 1 for a planet without a star: the night never ends
uniform float uBurn, uGone, uRift, uSpread, uRingOn, uMelt; uniform vec3 uRiftDir; // what a disaster does, see fate.ts
uniform vec3 uPole;               // magnetic pole, body axes
// Lightning: short double flashes at random points; cloudy places only, the caller decides where.
float lightning(vec3 p) {
  float l = 0.0;
  for (int i = 0; i < 8; i++) {
    float fi = float(i); vec4 e = event(fi, 0.8 + 0.31 * fi, uSeed); float on = 1.0, d = dot(p - e.xyz, p - e.xyz);
    float f = exp(-e.w * 11.0) + 0.8 * exp(-abs(e.w - 0.22) * 34.0);
    l += on * f * (exp(-d * 2200.0) * 3.4 + exp(-d * 170.0) * 0.9);
  }
  return l;
}
// Curtains of polar light on a shell above the ground
vec3 aurora(vec3 p) {
  float m = abs(dot(p, uPole)), w1 = nz(p * 3.0 + vec3(uTime * 0.05)).x, ring = exp(-pow((m - 0.925 - 0.022 * w1) / 0.030, 2.0));
  if (ring < 0.01) return vec3(0.0);
  vec4 a = nz(p * vec3(9.0, 9.0, 9.0) + vec3(uTime * 0.16, 0.0, -uTime * 0.11)); float c = pow(sat(1.0 - abs(a.x + 0.45 * nz(p * 26.0 + a.yzw * 0.35 + uTime * 0.25).x) * 1.7), 4.0);
  float beat = 0.7 + 0.5 * nz(p * 2.0 + vec3(0.0, uTime * 0.30, 0.0)).x;
  return (mix(vec3(0.10, 1.0, 0.45), vec3(0.55, 0.25, 1.0), sat(a.y * 0.25 + 0.3)) * (0.16 + c)) * ring * max(beat, 0.0) * uAurora;
}

float ringDensity(float r, float fine) {
  float x = (r - uRing.x) / (uRing.y - uRing.x);
  if (x <= 0.0 || x >= 1.0) return 0.0;
  float a = nz(vec3(x * 9.0 + uRing.w, 0.5, uRing.w)).x, b = nz(vec3(x * 46.0, uRing.w, 3.5)).x;
  float d = 0.62 + 0.5 * a + 0.3 * b * fine;
  d *= smoothstep(0.0, 0.05, x) * smoothstep(1.0, 0.95, x);
  // A dark division, like Cassini's.
  float g = 0.55 + 0.2 * fract(uRing.w * 7.3);
  d *= 1.0 - 0.93 * smoothstep(0.03, 0.018, abs(x - g));
  return sat(d) * uRing.z * uRingOn;
}

uniform vec4 uBand[3]; uniform vec3 uBandE[3]; // rings of a megastructure between the star and the planet
float shadowOfRing(vec3 p) {
  float l = 1.0;
  for (int i = 0; i < 3; i++) if (uBandE[i].y > 0.0) l *= 1.0 - uBandE[i].z * smoothstep(uBandE[i].x + uBandE[i].y, uBandE[i].x - uBandE[i].y, abs(dot(p, uBand[i].xyz) + uBand[i].w));
  if (uRing.y <= 0.0) return l;
  float c = dot(uSun, uRingN);
  if (abs(c) < 1e-3) return l;
  float t = -dot(p, uRingN) / c;
  if (t <= 0.0) return l;
  return l * (1.0 - 0.85 * ringDensity(length(p + uSun * t), 0.0));
}

#ifdef GAS
vec3 gasColour(vec3 p, float foot) {
  float lat0 = p.y, lat;
  vec3 acc = vec3(0.0);
  // Differential rotation: two copies of the flow, each restarted while it is invisible.
  for (int k = 0; k < 2; k++) {
    lat = lat0;
    float ph = fract(uTime * 0.021 + 0.5 * float(k)), w = 1.0 - abs(2.0 * ph - 1.0);
    float jet = sin(lat * 24.0 + uSeed.x) * 0.5;
    vec3 q = rotY((ph - 0.5) * jet * 1.7) * p;
    #if QUALITY > 0
    // Rows of eddies roll up where neighbouring jets rub against each other.
    {
      float row = lat * 24.0 + uSeed.x, rk = floor(row / PI + 0.5), rl = (rk * PI - uSeed.x) / 24.0, cl = sqrt(max(1.0 - rl * rl, 0.05));
      float n = floor(40.0 * cl) + 3.0, lon = atan(p.z, p.x) / 6.2831853 * n + hash13(vec3(rk, 3.0, uSeed.y)) * 9.0 + uTime * 0.05 * (hash13(vec3(rk, 5.0, 1.0)) - 0.5), id = floor(lon);
      vec2 e = vec2((lon - id - 0.5) * 6.2831853 / n * cl, (lat - rl) / cl), u = vec2((lon - id - 0.5) * 2.0, (lat - rl) * 15.3);
      float f = max(1.0 - dot(u, u), 0.0); f *= f * (0.35 + 0.65 * hash13(vec3(mod(id, n), rk, uSeed.z)));
      float spin = (ph - 0.5) * 11.0 * (mod(rk, 2.0) < 0.5 ? 1.0 : -1.0) * f * smoothstep(0.8, 0.6, abs(rl));
      vec2 t = vec2(e.x * cos(spin) - e.y * sin(spin), e.x * sin(spin) + e.y * cos(spin)) - e;
      q = normalize(q + normalize(vec3(-q.z, 0.0, q.x)) * t.x + vec3(0.0, 1.0, 0.0) * t.y); lat = q.y;
    }
    #endif
    vec4 a = nz(vec3(q.x * 2.5, q.y * 7.0, q.z * 2.5) + uSeed);
    vec4 b = nz(vec3(q.x * 7.0, q.y * 18.0, q.z * 7.0) + uSeed.zxy + a.yzw * 0.10);
    float fd = 1.0 - smoothstep(0.02, 0.08, foot * 1.5);
    vec4 c = nz(vec3(q.x * 22.0, q.y * 40.0, q.z * 22.0) + b.yzw * 0.14);
    vec4 d = nz(q * vec3(70.0, 110.0, 70.0) + c.yzw * 0.15);
    float turb = a.x * 0.55 + b.x * 0.38 + (c.x * 0.22 + d.x * 0.12) * fd;
    float y = lat + turb * 0.045 * uBands;
    float band = nz(vec3(uSeed.y, y * 9.0, uSeed.x)).x * 0.75 + nz(vec3(uSeed.z, y * 24.0, 1.5)).x * 0.4;
    float m = smoothstep(-0.5, 0.55, band + turb * 0.28);
    vec3 col = mix(uTint2, uTint, m);
    col = mix(col, uTint * 1.18, smoothstep(0.35, 0.8, band) * 0.6);
    col *= 1.0 + turb * 0.16;
    // Storms.
    for (int i = 0; i < 3; i++) {
      float s = float(i);
      vec2 at = uLook == 3.0 && i == 0 ? vec2(-0.38, 1.0) : vec2(sin(uSeed.x * 3.0 + s * 2.4) * 0.62, uSeed.y + s * 2.1);
      float size = uLook == 3.0 && i == 0 ? 0.15 : 0.035 + 0.05 * fract(uSeed.z * (s + 1.7));
      float lon = atan(p.z, p.x), dl = mod(lon - at.y + PI, 2.0 * PI) - PI;
      vec2 e = vec2(dl * sqrt(max(1.0 - at.x * at.x, 0.05)), (lat0 - at.x) * 1.75) / size;
      float r = length(e + a.yz * 0.05);
      if (r > 1.05) continue;
      float spot = smoothstep(1.0, 0.55, r) * uBands;
      float sp = uTime * 0.55 / (0.35 + r), sa = sin(sp), ca = cos(sp); vec2 er = vec2(e.x * ca - e.y * sa, e.x * sa + e.y * ca);
      float swirl = 0.5 + 0.5 * sin(r * 9.0 + atan(e.y, e.x) * 2.0 - uTime * 0.9 + b.x) + 0.45 * nz(vec3(er * 3.0, s + uSeed.x)).x * smoothstep(1.1, 0.3, r);
      vec3 sc = uLook == 3.0 && i == 0 ? vec3(0.72, 0.31, 0.19) : mix(uTint * 1.15, uTint2, 0.35);
      col = mix(col, sc * (0.85 + 0.25 * swirl), spot * 0.85);
    }
    acc += col * w;
  }
  float pole = smoothstep(0.72, 1.0, abs(lat0));
  acc = mix(acc, mix(uTint2, uTint, 0.4) * 0.72, pole * 0.55);
  acc = mix((uTint + uTint2) * 0.5, acc, 0.15 + 0.85 * uBands);
  if (uBands < 0.48) {
    // Ice giants: bright methane clouds drawn out by the wind.
    vec3 cq = rotY(uTime * 0.045) * p; vec4 c1 = nz(cq * vec3(2.4, 13.0, 2.4) + uSeed.yzx + vec3(0.0, uTime * 0.03, 0.0));
    float c2 = nz(cq * vec3(8.0, 46.0, 8.0) + c1.yzw * 0.6 + uTime * 0.05).x;
    acc += (vec3(0.55) + uTint * 0.5) * smoothstep(0.30, 0.95, c1.x + c2 * 0.5) * (0.25 + 0.75 * smoothstep(0.06, 0.4, uBands)) * (1.0 - pole);
  }
  return acc;
}
#endif

float cloudField(vec3 p, float detail) {
  float drift = uTime * 0.0075, arms = 0.0;
  vec3 q = rotY(drift * (1.0 + 0.6 * cos(p.y * 7.0))) * p;
  #if QUALITY > 0
  if (uStorm > 0.0) for (int i = 0; i < 5; i++) {
    // Cyclones: the cloud pattern is wound around a wandering eye.
    float fi = float(i), hs = i < 3 ? 1.0 : -1.0, cy = hs * (0.22 + 0.34 * hash13(vec3(fi, uSeed.x, 2.0)) + 0.03 * sin(uTime * 0.02 + fi)), a = 6.28 * hash13(vec3(fi, 9.0, uSeed.y)) - uTime * 0.010 * (1.0 + 0.4 * fi / 5.0), c = sqrt(1.0 - cy * cy);
    vec3 e = vec3(c * cos(a), cy, c * sin(a)), o = p - e; float d = length(o), R = 0.10 + 0.10 * hash13(vec3(fi, uSeed.z, 4.0)); if (d > R * 1.9) continue;
    vec3 ex = normalize(vec3(-e.z, 0.0, e.x)), ey = cross(e, ex); vec2 u = vec2(dot(o, ex), dot(o, ey)) / R; float r = length(u) + 1e-3, th = atan(u.y, u.x), f = smoothstep(1.7, 0.35, r);
    arms += (0.40 * smoothstep(-0.7, 0.95, cos(th * 2.0 + hs * (5.2 * log(r + 0.12) + uTime * 0.40)) + 0.25 - r * 0.35) + 0.55 * exp(-r * r * 4.0) - 1.3 * exp(-r * r * 260.0)) * f;
    float tw = hs * f * 2.2 / (0.45 + r); q = normalize(mix(q, normalize(e + (ex * (u.x * cos(tw) - u.y * sin(tw)) + ey * (u.x * sin(tw) + u.y * cos(tw))) * R), f * 0.8));
  }
  #endif
  vec4 w = nz(q * 1.6 + uSeed + vec3(0.0, uTime * 0.006, 0.0));
  vec4 a = nz(q * vec3(3.0, 4.2, 3.0) + w.yzw * 0.30 + uSeed.yzx);
  vec4 b = nz(q * 8.5 + a.yzw * 0.24);
  float n = w.x * 0.42 + a.x * 0.42 + b.x * 0.26;
  if (detail > 0.0) {
    vec4 c = nz(q * 25.0 + b.yzw * 0.25 + uTime * 0.05);
    n += c.x * 0.17 * detail + nz(q * 78.0 + c.yzw * 0.3).x * 0.12 * detail;
    #if QUALITY > 1
    n += nz(q * 260.0).x * 0.08 * detail;
    #endif
  }
  // Wetter equator and mid latitudes, dry belts between them.
  float zone = 0.13 * cos(p.y * 9.0) - 0.05;
  return smoothstep(0.34, 0.92, n * 0.95 + zone + uClouds * 0.62 + arms * (0.42 + 0.55 * (a.x + b.x)));
}

// Optical depth from a point to space in units of the vertical depth at sea level (Schueler's Chapman approximation).
float airmass(float r, float mu, float hs) {
  float x = r / hs, c = sqrt(1.5707963 * x), d = exp(-(r - 1.0) / hs);
  if (mu >= 0.0) return c / ((c - 1.0) * mu + 1.0) * d;
  float s = sqrt(max(1.0 - mu * mu, 0.0));
  float x0 = s * x;
  float c0 = sqrt(1.5707963 * x0);
  float e = (1.0 - s * r) / hs;
  return 2.0 * c0 * exp(min(e, 30.0)) - c / ((c - 1.0) * -mu + 1.0) * d;
}

void main() {
  vec3 rd = normalize(vPos - uCam), ro = uCam;
  vec3 col = vec3(0.0);
  float alpha = 0.0;
  vec2 hit = sphere(ro, rd, 1.0);
  bool ground = hit.x < hit.y && hit.y > 0.0 && hit.x > 0.0;
  // Fractional coverage at the limb instead of multisampling.
  float edge = 1.0, camD = length(ro);
  float bnear = length(ro - dot(ro, rd) * rd), px = uPix * camD;
  if (dot(ro, rd) < 0.0) edge = uAtmDens > 0.0 ? step(bnear, 1.0) : sat((1.0 - bnear) / px + 0.5);
  if (!ground && edge > 0.0 && dot(ro, rd) < 0.0) { hit = vec2(-dot(ro, rd)); ground = true; }

  if (ground) {
    vec3 p = normalize(ro + rd * hit.x), pl = uRot * p, sl = uRot * uSun;
    float view = max(dot(p, -rd), 0.06), foot = hit.x * uPix / view;
    float day = dot(p, uSun), sh = shadowOfRing(p);
    vec3 surf = vec3(0.0), glow = vec3(0.0);
    vec3 n = pl;
    float spec = 0.0;
#ifdef GAS
    surf = gasColour(pl, foot);
    float lit = sat(day * 1.05 + 0.03);
    col = surf * lit * sh * uSunCol * 1.35;
    col *= 0.55 + 0.45 * pow(view, 0.35);
    float dark = max(uLone, smoothstep(0.05, -0.15, day));
    if (dark > 0.0) col += (vec3(0.62, 0.72, 1.0) * lightning(pl) * (0.7 + nz(pl * 30.0).x) * 1.6 + aurora(pl)) * dark;
#else
    float lod = log2(max(foot * uMapSize * 0.64, 1e-4));
    vec2 m = uMapOn > 0.5 ? textureLod(uMap, pl, max(lod, 0.0)).rg : vec2(0.5 + 0.2 * nz(pl * 1.5 + uSeed).x, 0.4);
    float e = max(1.4 / uMapSize, foot);
    vec3 t1 = normalize(cross(pl, abs(pl.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), t2 = cross(pl, t1);
    vec3 grad = vec3(0.0);
    if (uMapOn > 0.5) {
      float h1 = textureLod(uMap, normalize(pl + t1 * e), max(lod, 0.0)).r - textureLod(uMap, normalize(pl - t1 * e), max(lod, 0.0)).r;
      float h2 = textureLod(uMap, normalize(pl + t2 * e), max(lod, 0.0)).r - textureLod(uMap, normalize(pl - t2 * e), max(lod, 0.0)).r;
      grad = (t1 * h1 + t2 * h2) / (2.0 * e);
    }
    // Detail finer than the map, down to the size of a pixel.
    float h = m.x, f = uMapSize * 0.09, amp = 0.034, dn = 0.0;
    vec3 warp = vec3(0.0);
    for (int i = 0; i < OCTAVES; i++) {
      float fade = 1.0 - smoothstep(0.25, 0.9, foot * f);
      if (fade <= 0.0) break;
      vec4 v = nz(pl * f + uSeed + warp);
      h += amp * v.x * fade; dn += v.x * fade * (0.5 / (1.0 + 0.4 * float(i)));
      grad += amp * f * v.yzw * fade * 0.62;
      warp += v.yzw * 0.06; f *= 2.7; amp *= 0.46;
    }
    float lat = abs(pl.y), relief = 0.05;
    bool water = false;
    if (uKind < 1.5) {
      // Living worlds: 0 earthlike, 1 ocean.
      float depth = uSea - h;
      water = depth > 0.0;
      float cold = lat + (h - uSea) * 0.55 + dn * 0.045 + uFrost;
      float ice = smoothstep(0.905, 0.945, cold);
      if (water) {
        float shallow = exp(-depth * 34.0);
        surf = mix(vec3(0.010, 0.034, 0.085), uAtmCol * vec3(0.10, 0.36, 0.34), shallow * 0.85);
        relief = 0.0; spec = 1.0 - ice;
        // Sea ice: floes with blue seams between them, rough enough to catch the light.
        float pack = smoothstep(0.93, 0.96, lat + dn * 0.04 + uFrost), seam = smoothstep(0.16, 0.0, abs(dn + 0.05));
        surf = mix(surf, mix(vec3(0.44, 0.52, 0.60), vec3(0.13, 0.24, 0.34), seam * 0.75) * (0.85 + 0.35 * sat(0.5 + dn)), pack); relief = 0.045 * pack;
      } else {
        float el = (h - uSea) / max(1.0 - uSea, 0.1);
        float dry = smoothstep(0.50, 0.76, 1.0 - m.y + 0.30 * smoothstep(0.55, 0.25, abs(lat - 0.42) * 2.0 + 0.1) + dn * 0.10);
        surf = mix(uTint, uTint * vec3(0.55, 0.62, 0.6), sat(m.y * 1.6 - 0.6));
        surf = mix(surf, uTint2, dry);
        surf = mix(surf, vec3(0.27, 0.23, 0.19), smoothstep(0.28, 0.55, el + dn * 0.06));
        surf = mix(surf, vec3(0.33, 0.34, 0.25) * 0.8, smoothstep(0.62, 0.80, lat));
        // Snow is not paper: blue in the hollows, bright on the ridges, so that mountains stay visible under it.
        float snow = max(ice, smoothstep(0.56, 0.72, el + dn * 0.08));
        surf = mix(surf, mix(vec3(0.34, 0.42, 0.53), vec3(0.60, 0.63, 0.66), sat(0.45 + dn * 1.1 + (el - 0.15) * 0.8)), snow); relief += 0.03 * snow;
        surf *= 0.85 + 0.3 * sat(0.5 + dn);
      }
      #ifdef CITY
      if (!water && ice < 0.5) {
        float pop = smoothstep(0.1, 0.65, nz(pl * 7.0 + 3.0).x + 0.35 - abs(lat - 0.55) * 0.9) * smoothstep(0.2, 0.04, h - uSea);
        float c1 = nz(pl * 60.0).x, c2 = nz(pl * 210.0).x;
        float spots = pow(sat(c1 * 0.8 + 0.25), 3.0) + pow(sat(c2 * 0.9 + 0.15), 3.0) * (1.0 - smoothstep(0.002, 0.008, foot));
        glow += vec3(1.0, 0.62, 0.28) * pop * spots * 0.55 * smoothstep(0.06, -0.12, day);
      }
      #endif
    } else if (uKind < 2.5) {
      // Desert
      surf = mix(uTint2, uTint, smoothstep(0.32, 0.62, h * 0.7 + m.y * 0.35 + dn * 0.08));
      surf *= 0.8 + 0.4 * sat(0.5 + dn * 0.7);
      if (uDust > 0.0) {
        vec3 dq = rotY(uTime * 0.020) * pl; vec4 d1 = nz(dq * vec3(2.2, 3.4, 2.2) + uSeed.zyx + vec3(0.0, uTime * 0.015, 0.0)); float d2 = nz(dq * 8.0 + d1.yzw * 0.32 - vec3(uTime * 0.15, 0.0, 0.0)).x, d3 = nz(dq * 27.0 + d1.yzw * 0.5 - vec3(uTime * 0.28, 0.0, uTime * 0.1)).x;
        float dust = smoothstep(0.46, 0.92, d1.x + d2 * 0.55 + d3 * 0.26 + 0.20) * uDust;
        surf = mix(surf * (1.0 - 0.45 * smoothstep(0.0, 0.5, dust) * (1.0 - dust)), uTint * 1.45 + 0.07, dust * 0.9); grad *= 1.0 - 0.9 * dust;
      }
      surf = mix(surf, vec3(0.90, 0.90, 0.92), smoothstep(0.945, 0.965, lat + dn * 0.02 + uFrost));
    } else if (uKind < 3.5) {
      // Ice
      surf = mix(uTint, uTint2, m.y * 0.75);
      surf *= 0.72 + 0.4 * sat(h + dn * 0.25);
      spec = 0.12;
    } else if (uKind < 4.5) {
      // Lava
      surf = mix(uTint2, uTint, sat(h * 1.3 + dn * 0.3));
      #ifdef IO
      surf = mix(uTint2, uTint, smoothstep(0.35, 0.6, h + dn * 0.1)); surf = mix(surf, vec3(0.9, 0.88, 0.75), smoothstep(0.6, 0.72, h)); relief = 0.02;
      float heat = sat(m.y - 0.55) * 1.6;
      #else
      float heat = m.y;
      #endif
      // Molten rock creeps along a slow field; two copies take turns so that it never jumps.
      vec3 dirv = nz(pl * 2.7 + uSeed).yzw; float cr = 0.0;
      for (int k = 0; k < 2; k++) { float ph = fract(uTime * 0.11 + 0.5 * float(k)); cr += (1.0 - abs(2.0 * ph - 1.0)) * (nz(pl * 24.0 - dirv * (ph - 0.5) * 0.85 + float(k) * 5.0).x + 0.5 * nz(pl * 62.0 - dirv * (ph - 0.5) * 1.6 + float(k) * 3.0).x); }
      float pulse = 0.85 + 0.42 * sin(uTime * 1.1 + nz(pl * 4.0).x * 9.0);
      heat = sat(heat * (0.78 + 0.5 * dn) * (0.86 + 0.75 * cr));
      for (int i = 0; i < 4; i++) { vec4 e = event(float(i), 9.0 + 4.0 * float(i), uSeed); float d = length(pl - e.xyz), up = smoothstep(0.0, 0.08, e.w) * exp(-e.w * 4.0); glow += vec3(1.0, 0.42, 0.10) * up * (exp(-d * d * 1500.0) * 6.0 + exp(-pow((d - e.w * 0.16) * 60.0, 2.0)) * 0.9 * max(0.4 + dn + cr, 0.0) + exp(-d * 26.0) * 0.5); }
      glow += mix(vec3(1.0, 0.13, 0.015), vec3(1.0, 0.55, 0.16), heat * heat) * pow(heat, 2.2) * 2.3 * pulse;
      surf *= 1.0 - heat * 0.8;
    } else {
      // Rock: the second channel marks dark plains
      surf = mix(uTint, uTint2, m.y * 0.8);
      surf *= 0.62 + 0.75 * sat(h * 0.9 + dn * 0.22);
    }
    #if QUALITY > 0
    if (uAtmDens < 0.3 && uKind > 2.5) {
      // Small craters on bodies without air.
      float cf = uMapSize * 0.22;
      for (int k = 0; k < 2; k++) {
        float fade = 1.0 - smoothstep(0.12, 0.4, foot * cf);
        if (fade > 0.0) {
          vec3 q = pl * cf, id = floor(q - 0.5);
          for (int i = 0; i < 8; i++) {
            vec3 c = id + vec3(float(i & 1), float((i >> 1) & 1), float((i >> 2) & 1));
            float rnd = hash13(c + uSeed);
            if (rnd > 0.42) continue;
            vec3 o = c + 0.5 + 0.35 * (vec3(hash13(c + 7.1), hash13(c + 3.7), hash13(c + 11.3)) - 0.5) - q;
            float rr = 0.16 + rnd * 0.55, x = length(o) / rr;
            if (x < 1.5) { float s = x < 1.0 ? x * 1.2 : -(1.5 - x) * 1.8; grad -= (o / max(length(o), 1e-3)) * s * fade * 0.9 * -1.0; surf *= 1.0 + 0.10 * fade * (x < 1.0 ? -(1.0 - x) : 0.4); }
          }
        }
        cf *= 3.7;
      }
    }
    #endif
    if (relief > 0.0) n = normalize(pl - relief * (grad - dot(grad, pl) * pl));
    float nl = dot(n, sl), soft = uAtmDens > 0.0 ? 0.06 : 0.0;
    float lit = sat((nl + soft) / (1.0 + soft)) * smoothstep(-0.08, 0.10, day);
    vec3 light = uSunCol * lit * sh;
    #if QUALITY > 0
    if (uAtmDens < 0.3 && uMapOn > 0.5 && lit > 0.0 && uKind > 2.5) {
      // Shadows cast by the terrain, sharp because there is no air.
      vec3 tl = normalize(sl - pl * day); float rise = max(day, 0.02) / sqrt(max(1.0 - day * day, 1e-3)), h0 = m.x + 0.0016, cut = 1.0;
      for (int i = 1; i <= 7; i++) { float t = e * (0.8 + float(i) * float(i) * 0.75), hh = textureLod(uMap, normalize(pl + tl * t), 0.0).r; cut = min(cut, sat(1.0 - (hh - h0 - t * rise / 0.085) * 90.0)); }
      light *= 0.06 + 0.94 * cut;
    }
    #endif
    #ifndef NOCLOUDS
    if (uClouds > 0.01) {
      vec3 cp = normalize(pl + sl * 0.012);
      light *= 1.0 - 0.72 * cloudField(cp, 0.0);
    }
    #endif
    vec3 sunT = vec3(1.0);
    if (uAtmDens > 0.0) sunT = exp(-uAtmCol * uAtmCol * uAtmDens * 0.30 * min(airmass(1.0, max(day, -0.05), uAtmH * 0.22), 40.0));
    col = surf * (light * sunT * 1.25 + uFill * sat(dot(p, uFillDir)) + uSunCol * vec3(0.05, 0.06, 0.08) * uAtmDens * sat(day + 0.15) + 0.0012);
    if (spec > 0.0) {
      vec3 hv = normalize(uSun - rd);
      vec3 wn = water ? normalize(p + (nz(pl * 90.0 + vec3(uTime * 0.22, uTime * 0.13, 0.0)).yzw + nz(pl * 400.0 - vec3(0.0, uTime * 0.9, uTime * 0.6)).yzw) * 0.014) : p;
      float s = pow(sat(dot(wn, hv)), 260.0) * 3.2 + pow(sat(dot(wn, hv)), 36.0) * 0.16;
      float fres = 0.03 + 0.97 * pow(1.0 - view, 5.0);
      col += uSunCol * sunT * s * spec * sh * sat(day * 6.0) + uAtmCol * fres * 0.10 * spec * sat(day) * uAtmDens;
    }
    col += glow;
    // Clouds
    #ifndef NOCLOUDS
    if (uClouds > 0.01) {
      vec2 ch = sphere(ro, rd, 1.0045);
      vec3 cw = normalize(ro + rd * max(ch.x, 0.0)), cl = uRot * cw;
      float det = 1.0 - smoothstep(0.004, 0.02, foot);
      float c = uClouds > 0.99 ? 1.0 : cloudField(cl, det);
      if (c > 0.0) {
        // A closed cover races around the planet in streaks, faster at the equator.
        vec3 cv = rotY(uTime * 0.022 * (1.3 - cl.y * cl.y)) * cl;
        vec4 cs = nz(cv * vec3(2.0, 5.0, 2.0) + uSeed + vec3(0.0, uTime * 0.012, 0.0));
        float c2 = uClouds > 0.99 ? cs.x * 0.8 + nz(cv * vec3(5.0, 15.0, 5.0) + cs.yzw * 0.5 + uTime * 0.03).x * 0.7 : cloudField(normalize(cl + sl * 0.02), 0.0);
        float cd = dot(cw, uSun);
        float cl2 = sat((cd + 0.12) / 1.12) * (uClouds > 0.99 ? 1.0 + 0.16 * c2 : 1.05 - 0.45 * c2);
        vec3 ct = exp(-uAtmCol * uAtmCol * uAtmDens * 0.22 * min(airmass(1.004, max(cd, -0.05), uAtmH * 0.22), 40.0));
        vec3 cc = uClouds > 0.99 ? mix(uTint2, uTint, 0.7 + 0.35 * c2) : vec3(0.70, 0.72, 0.75);
        col = mix(col, cc * (uSunCol * ct * cl2 * shadowOfRing(cw) + 0.0015), c * (uClouds > 0.99 ? 1.0 : 0.93));
        if (uStorm > 0.0 && cd < 0.12) col += vec3(0.62, 0.74, 1.0) * lightning(cl) * smoothstep(0.35, 0.8, c) * smoothstep(0.12, -0.12, cd) * uStorm * 1.5;
      }
    }
    #endif
#endif
    #ifndef GAS
    if (uAurora > 0.0) { vec2 ah = sphere(ro, rd, 1.014); vec3 ap = normalize(ro + rd * max(ah.x, 0.0)); col += aurora(uRot * ap) * max(uLone, smoothstep(0.05, -0.18, dot(ap, uSun))); }
    #endif
    alpha = 1.0;
    if (uBurn + uGone + uRift > 0.0) {
      vec4 w1 = nz(pl * 3.1 + uSeed), w2 = nz(pl * 8.0 + w1.yzw * 0.45 + uSeed.zxy); float w3 = nz(pl * 27.0 + w2.yzw * 0.35).x, w4 = nz(pl * 90.0 + w3).x * (1.0 - smoothstep(0.004, 0.02, foot)), side = dot(p, uRiftDir), ang = acos(clamp(side, -1.0, 1.0));
      if (uRift > 0.0) {
        // Tides pull open cracks, first below the other body and on the opposite side.
        float net = abs(w1.x * 0.8 + w2.x * 0.42 + w3 * 0.13 + w4 * 0.05), zone = smoothstep(1.02 - 1.25 * uRift, 1.18 - 0.75 * uRift, max(side, -0.92 * side) + 0.10 * w2.x), wide = mix(0.02, 0.085, uRift * zone);
        float crack = smoothstep(wide * 1.6, wide * 0.25, net) * zone, halo = exp(-net / (wide * 2.4)) * zone, beat = 0.85 + 0.3 * sin(uTime * 2.3 + w1.y * 6.0);
        col = mix(col, col * 0.35, halo * 0.6); col += (mix(vec3(1.0, 0.17, 0.02), vec3(1.0, 0.70, 0.30), crack * crack) * crack * 1.7 + vec3(1.0, 0.13, 0.02) * halo * 0.55) * beat * (0.4 + 0.6 * uRift);
        col += vec3(1.0, 0.46, 0.14) * exp(-(1.0 - side) * mix(420.0, 60.0, uRift)) * smoothstep(0.75, 1.0, uRift) * 2.5;
      }
      if (uBurn > 0.0) {
        // A front of melted rock runs around the globe from the side that was struck.
        float front = uSpread * 3.7, on = uSpread >= 1.0 ? 1.0 : smoothstep(front, front - 0.32, ang + 0.16 * w1.x), seam = uSpread >= 1.0 ? 0.0 : exp(-pow((ang + 0.10 * w1.x - front + 0.1) * 9.0, 2.0));
        float heat = sat(uBurn * 1.25 - 0.36 + 0.34 * w1.x + 0.34 * w2.x + 0.20 * w3 + 0.10 * w4) * on;
        vec3 melt = mix(mix(vec3(0.55, 0.035, 0.005), vec3(1.0, 0.26, 0.04), sat(heat * 1.7)), vec3(1.0, 0.72, 0.36), sat(heat * 1.8 - 0.9)) * (0.3 + 2.1 * heat * heat) * uMelt;
        col = mix(col, melt, sat(heat * 2.2)) + vec3(1.0, 0.62, 0.26) * seam * 3.0 * uBurn;
      }
      if (uGone > 0.0) {
        float g = 0.5 + 0.34 * w1.x + 0.20 * w2.x + 0.09 * w3 + 0.18 * side, cut = uGone * 1.35 - 0.18, k = smoothstep(cut - 0.015, cut + 0.02, g);
        col = mix(vec3(4.0, 1.7, 0.55), col, smoothstep(cut, cut + 0.13, g)) * k; alpha *= k;
      }
    }
    col *= edge; alpha *= edge;
  }
  vec3 beyond = vec3(0.0);
  if (!ground && uAurora > 0.0 && dot(ro, rd) < 0.0) {
    // Seen edge-on above the limb the curtains stand upright.
    vec3 ap = normalize(ro - dot(ro, rd) * rd); float h = (bnear - 1.0) / 0.030;
    if (h < 1.0) beyond += aurora(uRot * ap) * smoothstep(0.0, 0.2, h) * exp(-h * 2.6) * 2.6 * max(uLone, smoothstep(0.25, -0.1, dot(ap, uSun)));
  }
  if (uGeyser > 0.0) for (int i = 0; i < 4; i++) {
    // Geysers: fixed vents near the pole that switch on and off
    float fi = float(i), a = 6.28 * hash13(vec3(fi, uSeed.x, 6.0)); vec3 v = normalize(uPole + 0.42 * (vec3(cos(a), 0.0, sin(a)) - uPole * dot(vec3(cos(a), 0.0, sin(a)), uPole))) * -1.0; v = transpose(uRot) * v;
    float t = dot(v - ro, rd) / max(1.0 - 0.0, 1e-3), on = smoothstep(0.1, 0.6, sin(uTime * (0.35 + 0.13 * fi) + fi * 2.0) + 0.35); if (t < 0.0 || (ground && t > hit.x + 0.02)) continue;
    // Closest point of the ray to the axis of the plume
    float c = dot(rd, v), s = (dot(-ro, v) - dot(-ro, rd) * c) / min(c * c - 1.0, -1e-3); s = clamp(-s, 1.0, 1.16); float tt = dot(v * s - ro, rd); vec3 x = ro + rd * tt; float hgt = dot(x, v) - 1.0, off = length(x - v * dot(x, v)), wd = 0.0045 + max(hgt, 0.0) * 0.30;
    if (hgt > 0.0) beyond += vec3(0.75, 0.88, 1.0) * uSunCol * exp(-off * off / (wd * wd)) * exp(-hgt * 19.0) * (0.75 + 0.5 * nz(vec3(off / wd * 1.5, hgt * 40.0 - uTime * 1.8, fi)).x) * on * uGeyser * 0.8;
  }

  // Atmosphere: single scattering along the view ray.
  if (uAtmDens > 0.0) {
    float hs = uAtmH * 0.22, top = 1.0 + uAtmH * 1.6;
    vec2 a = sphere(ro, rd, top);
    if (a.x < a.y && a.y > 0.0) {
      float t0 = max(a.x, 0.0), t1 = ground ? max(hit.x, t0) : a.y;
      float dt = (t1 - t0) / float(ATM);
      float j = mix(0.5, dither(gl_FragCoord.xy), 0.45);
      vec3 beta = uAtmCol * uAtmCol * uAtmDens * 0.30 / hs, od = vec3(0.0), sum = vec3(0.0);
      float mie = 0.035 * uAtmDens / hs;
      for (int i = 0; i < ATM; i++) {
        vec3 p = ro + rd * (t0 + (float(i) + j) * dt);
        float r = length(p), d = exp(-max(r - 1.0, 0.0) / hs) * dt;
        vec3 ext = (beta + mie) * d;
        float mu = dot(p, uSun) / r;
        // Smooth umbra
        float shade = smoothstep(-0.02, 0.03, mu + sqrt(max(1.0 - 1.0 / (r * r), 0.0)));
        vec3 sunOd = (beta + mie) * hs * min(airmass(r, max(mu, -sqrt(max(1.0 - 1.0 / (r * r), 0.0)) - 0.01), hs), 60.0);
        sum += exp(-od - 0.5 * ext - sunOd) * d * shade;
        od += ext;
      }
      float mu = dot(rd, uSun);
      float g = 0.74, hg = (1.0 - g * g) / (12.566 * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
      vec3 sc = sum * uSunCol * (beta * (0.0597 * (1.0 + mu * mu)) * 3.3 + mie * hg * 3.2) * shadowOfRing(ro + rd * t0);
      vec3 T = exp(-od);
      float veil = ground ? 1.0 : 1.0 - dot(T, vec3(0.333));
      float keep = ground ? edge : 1.0;
      if (ground) { col = col * T + sc * keep; } else { col = sc; alpha = veil; }
    }
  }

  col += beyond;

  // Rings
  if (uRing.y > 0.0) {
    float c = dot(rd, uRingN);
    if (abs(c) > 1e-5) {
      float t = -dot(ro, uRingN) / c;
      if (t > 0.0 && (!ground || t < hit.x)) {
        vec3 rp = ro + rd * t;
        float r = length(rp), foot = t * uPix / abs(c);
        float d = ringDensity(r, 1.0 - smoothstep(0.002, 0.02, foot));
        if (d > 0.0) {
          float near = 1.0 - smoothstep(0.0004, 0.004, foot);
          if (near > 0.0) d *= mix(1.0, sat(0.75 + 0.7 * nz(rp * 160.0).x), near);
          // The planet's shadow across the ring
          float b = dot(rp, uSun);
          float q = length(rp - b * uSun);
          float sh = b > 0.0 ? 1.0 : smoothstep(0.985, 1.02, q);
          float ns = dot(uSun, uRingN), same = step(0.0, ns * -c);
          float lit = mix(0.28 * (1.0 - d * 0.6), 1.0, same) * (0.35 + 0.65 * sqrt(abs(ns)));
          float fwd = 1.0 + 1.2 * pow(sat(dot(rd, uSun)), 8.0);
          vec3 rc = uRingTint * (0.75 + 0.35 * nz(vec3(r * 22.0, uRing.w, 9.5)).x) * uSunCol * lit * sh * fwd * 0.85;
          float av = 1.0 - pow(1.0 - min(d, 0.995), 1.0 / max(abs(c), 0.12) * 0.55 + 0.45);
          col = rc * av + col * (1.0 - av);
          alpha = av + alpha * (1.0 - av);
        }
      }
    }
  }
  if (alpha <= 0.0 && dot(col, col) <= 0.0) discard;
  gl_FragColor = vec4(col, alpha);
}`;

const KIND: Record<PlanetType, number> = { earthlike: 0, ocean: 1, desert: 2, ice: 3, lava: 4, rocky: 5, gasGiant: 6, iceGiant: 6 };
export interface PlanetQuality { octaves: number; atm: number; quality: number }

/** Shader variants in use, so that all of them can be compiled in advance. */
export function planetDefines(b: Pick<Body, 'planet'>, q: PlanetQuality): Record<string, unknown> {
  const p = b.planet!, d: Record<string, unknown> = { OCTAVES: q.octaves, ATM: q.atm, QUALITY: q.quality };
  if (p.kind === 'gasGiant' || p.kind === 'iceGiant') { d.GAS = 1; d.NOCLOUDS = 1; }
  if (p.look === 'earth') d.CITY = 1;
  if (p.look === 'io') d.IO = 1;
  return d;
}
export function planetMaterial(b: Body, q: PlanetQuality): THREE.ShaderMaterial {
  const p = b.planet!, s = p.seed, R = b.radius;
  const v = (a: readonly number[]) => new THREE.Vector3(a[0], a[1], a[2]);
  const ring = b.ring;
  // Palettes are chosen by eye on a screen; the shader works in linear light.
  const gas = p.kind === 'gasGiant' || p.kind === 'iceGiant', living = p.kind === 'earthlike' || p.kind === 'ocean';
  const lin = (a: readonly number[], g = 2) => v(living ? a : a.map((x) => Math.pow(x, g)));
  const bands = p.look === 'uranus' ? 0.06 : p.look === 'neptune' ? 0.45 : p.look === 'saturn' ? 0.5 : p.kind === 'iceGiant' ? 0.4 : 1;
  const m = boxMaterial(FRAG, {
    uSun: { value: new THREE.Vector3(1, 0, 0) }, uSunCol: { value: new THREE.Vector3(1, 1, 1) }, uRot: { value: new THREE.Matrix3() },
    uMap: { value: null }, uMapSize: { value: 256 }, uMapOn: { value: 0 },
    uTint: { value: lin(p.tint) }, uTint2: { value: lin(p.tint2) }, uAtmCol: { value: v(p.atm?.color ?? [0, 0, 0]) },
    uSea: { value: p.sea }, uClouds: { value: p.clouds }, uAtmH: { value: p.atm?.h ?? 0.01 }, uAtmDens: { value: p.atm?.dens ?? 0 },
    uFrost: { value: p.look === 'mars' ? 0 : p.kind === 'desert' ? -0.1 : Math.max(-0.2, Math.min(0.25, (285 - p.tempK) / 260)) * (p.look === 'earth' ? 0 : 1) },
    uBands: { value: bands },
    uSeed: { value: new THREE.Vector3((s % 977) / 61, ((s >>> 8) % 983) / 59, ((s >>> 16) % 991) / 67) },
    uKind: { value: KIND[p.kind] }, uLook: { value: p.look === 'jupiter' ? 3 : 0 },
    uRing: { value: ring ? new THREE.Vector4(ring.inner / R, ring.outer / R, ring.opacity, (ring.seed % 997) / 83) : new THREE.Vector4() },
    uRingTint: { value: v((ring?.tint ?? [1, 1, 1]).map((x) => x * x)) }, uRingN: { value: new THREE.Vector3(0, 1, 0) },
    uStorm: { value: living ? 1 : 0 }, uDust: { value: p.kind === 'desert' && p.atm && p.look !== 'titan' && p.look !== 'venus' ? 1 : 0 },
    uAurora: { value: (gas ? 0.5 : p.atm && (living || p.kind === 'ice') ? 0.9 : 0) * (b.type === 'rogue' ? 0.7 : 1) }, uGeyser: { value: p.kind === 'ice' && !p.atm && (p.look === 'europa' || p.seed % 3 !== 0) ? 1 : 0 },
    uPole: { value: new THREE.Vector3(0.16, 0.985, 0.06).normalize() },
    uFill: { value: new THREE.Vector3() }, uFillDir: { value: new THREE.Vector3(0, 1, 0) },
    uLone: { value: b.type === 'rogue' ? 1 : 0 }, uBurn: { value: 0 }, uGone: { value: 0 }, uRift: { value: 0 }, uSpread: { value: 1 }, uRingOn: { value: 1 }, uMelt: { value: 1 }, uRiftDir: { value: new THREE.Vector3(0, 1, 0) },
    uBand: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, uBandE: { value: [0, 1, 2].map(() => new THREE.Vector3()) },
  }, planetDefines(b, q));
  const bound = Math.max(m.uniforms.uGeyser.value > 0 ? 1.18 : 0, 1.035, 1 + (p.atm?.h ?? 0) * 1.7 + 0.01, ring ? (ring.outer / R) * 1.01 : 0);
  m.uniforms.uBound.value.set(bound, bound, bound);
  return m;
}
