import * as THREE from 'three';
import { boxMaterial, COMMON, SHARED } from '../render/glsl';
import { dysonHoles, ENGINE_HALF, GATE_TUBE, RINGWORLD, STATION, SWARM_COUNT, SWARM_PANEL, swarmElements, swarmPos } from '../universe/shapes';
import type { Body } from '../universe/types';

/** Megastructures as signed distance fields in units of the body radius. Matches universe/shapes.ts. */
const MEGA = /* glsl */ `
uniform mat3 uRot; uniform vec3 uLightPos, uLightCol, uStarCol; uniform float uStarR; uniform vec3 uHoles[7]; uniform float uHalf; uniform vec3 uSeed;
float hexd(vec2 p) { p = abs(p); return max(p.x * 0.866 + p.y * 0.5, p.y); }
vec3 hexCell(vec2 p) { // distance to the cell edge and a cell id
  vec2 s = vec2(1.1547, 2.0) , h = s * 0.5; p *= vec2(1.0);
  vec2 a = mod(p, s) - h, b = mod(p - h, s) - h;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  return vec3(1.0 - hexd(g.yx) * 1.0, p - g);
}
float box1(vec2 p, vec2 b) { vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }

float map(vec3 p) {
  float r = length(p);
#if TYPE == 0
  float hole = -9.0; vec3 u = p / max(r, 1e-4);
  for (int i = 0; i < 7; i++) hole = max(hole, uHalf - acos(clamp(dot(u, uHoles[i]), -1.0, 1.0)));
  float rim = smoothstep(0.05, 0.0, abs(hole)) * 0.008;
  return max(abs(r - 1.0) - 0.012 - rim, r * (hole + 0.0)) * 0.8;
#elif TYPE == 1
  float rho = length(p.xz);
  float floorD = box1(vec2(rho - 1.004, p.y), vec2(0.004, ${RINGWORLD.width.toFixed(3)}));
  float wall = box1(vec2(rho - 0.988, abs(p.y) - ${RINGWORLD.width.toFixed(3)}), vec2(0.018, 0.0022));
  return min(floorD, wall) * 0.9;
#elif TYPE == 2
  float ang = acos(clamp(p.y / max(r, 1e-4), -1.0, 1.0));
  return max(abs(r - 1.0) - 0.007, r * (ang - ${ENGINE_HALF.toFixed(3)})) * 0.85;
#elif TYPE == 3
  float rho = length(p.xz), a = atan(p.z, p.x);
  float d = r - 1.0;
  d = max(d, -(rho - ${STATION.shaft.toFixed(3)}));
  d = max(d, -box1(vec2(r - 1.0, p.y), vec2(0.05, 0.035)));                                   // equatorial trench
  float seg = mod(a + 0.2618, 0.5236) - 0.2618;
  d = max(d, -max(box1(vec2(r - 1.0, seg * rho), vec2(0.018, 0.012)), abs(p.y) - 0.55));        // meridian channels
  return d * 0.85;
#else
  float rho = length(p.xz);
  vec2 q = vec2(rho - 1.0, p.y);
  float a = atan(p.z, p.x), seg = mod(a + 0.19635, 0.3927) - 0.19635;
  float tube = max(abs(q.x) * 0.8 + abs(q.y) * 0.62, max(abs(q.x), abs(q.y))) - ${(GATE_TUBE * 0.72).toFixed(4)};
  float clamp1 = max(box1(q, vec2(${GATE_TUBE.toFixed(3)}, ${(GATE_TUBE * 0.8).toFixed(4)})), abs(seg) * rho - 0.045);
  return min(tube, clamp1) * 0.8;
#endif
}
vec3 normalAt(vec3 p, float e) {
  vec2 k = vec2(1.0, -1.0);
  return normalize(k.xyy * map(p + k.xyy * e) + k.yyx * map(p + k.yyx * e) + k.yxy * map(p + k.yxy * e) + k.xxx * map(p + k.xxx * e));
}
// Plating on several scales; returns albedo variation, x, and emissive windows, y.
vec2 plating(vec3 p, float foot) {
  vec2 o = vec2(1.0, 0.0);
  float s = 14.0;
  for (int i = 0; i < 5; i++) {
    float fade = 1.0 - smoothstep(0.10, 0.45, foot * s);
    if (fade <= 0.0) break;
    vec3 q = p * s, c = floor(q), f = abs(fract(q) - 0.5);
    float rnd = hash13(c + uSeed);
    float line = smoothstep(0.5, 0.46, max(f.x, max(f.y, f.z)));
    o.x *= 1.0 + fade * (0.34 * (rnd - 0.5) - 0.28 * (1.0 - line));
    if (i > 1) o.y += fade * step(0.90, rnd) * step(max(f.x, max(f.y, f.z)), 0.36) * (0.5 + hash13(c * 1.7));
    s *= 3.3;
  }
  return o;
}

void main() {
  vec3 rdw = normalize(vPos - uCam), ro = uRot * uCam, rd = uRot * rdw;
  vec2 s = sphere(ro, rd, 1.12);
  vec3 col = vec3(0.0); float alpha = 0.0;
  vec2 st = sphere(ro, rd, uStarR);
  float tStar = uStarR > 0.0 && st.x < st.y && st.x > 0.0 ? st.x : 1e9;
  if (s.x < s.y && s.y > 0.0) {
    float t = max(s.x, 0.0), tmax = min(s.y, tStar), d = 1.0; bool hit = false;
    for (int i = 0; i < 110; i++) {
      d = map(ro + rd * t);
      if (d < max(0.00025, t * uPix * 0.6)) { hit = true; break; }
      t += d; if (t > tmax) break;
    }
    if (hit && t < tmax) {
      vec3 p = ro + rd * t; float foot = t * uPix;
      vec3 n = normalAt(p, max(0.0006, foot)), L = uRot * uLightPos - p;
      vec3 l = normalize(L);
      float nl = dot(n, l), r = length(p);
      vec2 pl = plating(p, foot);
      vec3 base = vec3(0.30, 0.31, 0.33) * pl.x, em = vec3(0.0);
#if TYPE == 0
      // Hexagonal panels with light leaking between them.
      vec3 u = p / r; vec3 a = abs(u);
      vec2 uv = a.x > a.y && a.x > a.z ? u.yz / u.x : a.y > a.z ? u.xz / u.y : u.xy / u.z;
      vec3 hx = hexCell(uv * 26.0);
      float seam = smoothstep(0.09 + foot * 26.0, 0.03, hx.x);
      float id = hash13(vec3(hx.yz, a.x > a.y ? 1.0 : 2.0) + uSeed);
      base *= 0.55 + 0.7 * id;
      if (dot(n, u) > 0.3) em += uStarCol * (seam * 0.55 + step(0.965, id) * 0.8 * (0.7 + 0.3 * sin(uTime * 0.4 + id * 40.0)));
      else { base = vec3(0.10, 0.09, 0.11) * (0.6 + 0.8 * id); }
      base *= 0.7;
#elif TYPE == 1
      float rho = length(p.xz);
      if (dot(n.xz, -p.xz) > 0.5 * rho && abs(p.y) < 0.099) {
        // Inner surface: land, seas and clouds under moving shades that make the night.
        float a1 = atan(p.z, p.x); vec3 q = vec3(cos(a1) * 14.0, p.y * 16.0, sin(a1) * 14.0) + uSeed;
        vec4 n1 = nz(q * 0.8); vec4 n2 = nz(q * 3.1 + n1.yzw * 0.2); float hh = n1.x + n2.x * 0.45 + nz(q * 11.0).x * 0.2;
        vec3 land = mix(vec3(0.10, 0.20, 0.07), vec3(0.44, 0.36, 0.22), smoothstep(0.1, 0.7, n2.x + 0.3));
        base = mix(vec3(0.012, 0.05, 0.12), land, smoothstep(0.0, 0.06, hh));
        float cl = smoothstep(0.25, 0.8, nz(q * vec3(1.6, 2.4, 1.6) + vec3(uTime * 0.01) + n1.yzw * 0.3).x + 0.12);
        base = mix(base, vec3(0.85), cl * 0.85);
        float night = smoothstep(0.35, 0.5, abs(fract(a1 / (2.0 * PI) * 12.0 - uTime * 0.004) - 0.5) * 1.15);
        nl = max(nl, 0.0) * (1.0 - night * 0.97);
        em += vec3(1.0, 0.7, 0.35) * night * pow(sat(nz(q * 14.0).x), 3.0) * smoothstep(0.0, 0.1, hh) * 1.2;
      } else base *= 0.7;
#elif TYPE == 2
      if (dot(n, p) < 0.0) { base = vec3(0.75, 0.72, 0.66) * (0.8 + 0.2 * pl.x); em += uStarCol * 0.28; } // mirror side
      else {
        vec3 u = p / r; float lon = atan(u.z, u.x), lt = acos(clamp(u.y, -1.0, 1.0));
        float w = max(0.010, foot * 1.5);
        float rib = smoothstep(w, w * 0.4, abs(fract(lon * 24.0 / (2.0 * PI)) - 0.5) * (2.0 * PI / 24.0) * sin(lt)) + smoothstep(w, w * 0.4, abs(fract(lt * 9.0 / 1.15) - 0.5) * 1.15 / 9.0);
        em += uStarCol * rib * 0.35 + vec3(1.0, 0.45, 0.2) * pl.y * 0.6;
      }
#elif TYPE == 3
      base = mix(base, vec3(0.20, 0.19, 0.19), 0.35);
      base *= 0.72 + 0.55 * sat(0.5 + nz(p * 3.0 + uSeed).x) ;
      // Abandoned: only a few lights still flicker.
      float alive = step(0.55, nz(p * 2.2 + uSeed.zxy).x);
      em += vec3(1.0, 0.72, 0.42) * pl.y * alive * 0.8 * step(0.2, fract(sin(floor(uTime * 3.0) + p.x * 40.0) * 43.0) + 0.6);
      float inside = smoothstep(0.97, 0.80, r) * smoothstep(0.26, 0.24, length(p.xz));
      em += vec3(0.18, 0.5, 0.62) * inside * (0.12 + 0.9 * smoothstep(0.92, 1.0, sin(p.y * 46.0)));
      nl *= 1.0 - inside;
#else
      float a = atan(p.z, p.x), rho = length(p.xz);
      float inner = smoothstep(0.96, 0.93, rho);
      em += vec3(0.35, 0.72, 1.0) * inner * smoothstep(0.86, 1.0, sin(a * 96.0) * 0.5 + 0.5) * 1.6 * (0.6 + 0.4 * sin(uTime * 0.7 - a * 4.0));
      em += vec3(1.0, 0.66, 0.35) * pl.y * 0.7;
#endif
      vec3 hv = normalize(l - rd);
      float sp = pow(sat(dot(n, hv)), 40.0) * 0.35;
      float shade = 1.0;
#if TYPE == 3 || TYPE == 4
      float ts = 0.012; for (int i = 0; i < 28; i++) { float q = map(p + n * 0.004 + l * ts); if (q < 0.0008) { shade = 0.0; break; } ts += max(q, 0.01); if (ts > 2.4) break; }
#endif
      col = base * (uLightCol * sat(nl) * shade + 0.012) + uLightCol * sp * sat(nl * 4.0) * shade + em;
      col += base * vec3(0.05, 0.07, 0.1) * 0.25 * (0.5 + 0.5 * n.y);
      alpha = 1.0;
      t = min(t, tmax);
      s.y = t;
    }
  }
#if TYPE == 2
  // Exhaust along the axis of the star
  vec2 e = sphere(ro, rd, JET);
  if (e.x < e.y && e.y > 0.0) {
    float t0 = max(e.x, 0.0), t1 = min(alpha > 0.5 ? s.y : e.y, tStar), dt = (t1 - t0) / 36.0, acc = 0.0, j = dither(gl_FragCoord.xy);
    if (t1 > t0) for (int i = 0; i < 36; i++) {
      vec3 p = ro + rd * (t0 + (float(i) + j) * dt);
      float y = -p.y; if (y < 0.0) continue;
      float w = uStarR * 0.35 + y * 0.09, q = dot(p.xz, p.xz) / (w * w);
      acc += exp(-q * 1.6) * smoothstep(JET, JET * 0.2, y) * (0.7 + 0.5 * nz(vec3(p.xz * 5.0, y * 3.0 + uTime * 0.7)).x) * dt / (0.35 + w * 2.0);
    }
    col += mix(uStarCol, vec3(0.5, 0.7, 1.0), 0.6) * acc * 1.7;
  }
#endif
#if TYPE == 4
  // A thin film of light inside the ring
  if (abs(rd.y) > 1e-4) {
    float tp = -ro.y / rd.y; vec3 q = ro + rd * tp; float rr = length(q.xz);
    if (tp > 0.0 && rr < 0.95 && (alpha < 0.5 || tp < s.y)) {
      float w = nz(vec3(q.xz * 3.0, uTime * 0.12)).x + 0.5 * nz(vec3(q.xz * 9.0, -uTime * 0.2)).x;
      col += vec3(0.22, 0.5, 0.85) * (0.035 + 0.16 * pow(rr, 7.0)) * (0.7 + 0.7 * w);
    }
  }
#endif
  if (alpha <= 0.0 && dot(col, col) <= 1e-9) discard;
  gl_FragColor = vec4(col, alpha);
}`;

const TYPES = { dyson: 0, ringworld: 1, engine: 2, station: 3, gate: 4 } as const;
export type SolidMega = keyof typeof TYPES;
export const MEGA_KINDS = Object.keys(TYPES) as SolidMega[];
export function megaMaterial(b: Body): THREE.ShaderMaterial {
  const type = b.type as SolidMega;
  const holes = Array.from({ length: 7 }, () => new THREE.Vector3(0, 9, 0));
  if (type === 'dyson') dysonHoles(b).dirs.forEach((d, i) => holes[i].set(d[0], d[1], d[2]));
  const m = boxMaterial(MEGA, {
    uRot: { value: new THREE.Matrix3() }, uLightPos: { value: new THREE.Vector3() }, uLightCol: { value: new THREE.Vector3(1, 1, 1) },
    uStarCol: { value: new THREE.Vector3(1, 0.9, 0.7) }, uStarR: { value: 0 }, uHoles: { value: holes }, uHalf: { value: 0.3 },
    uSeed: { value: new THREE.Vector3((b.seed % 101) / 11, (b.seed % 103) / 13, (b.seed % 107) / 17) },
  }, { TYPE: TYPES[type], JET: '6.0' });
  m.uniforms.uBound.value.setScalar(type === 'engine' ? 6.02 : 1.13);
  return m;
}

// ---- Dyson swarm ----
export function makeSwarm(b: Body) {
  const g = new THREE.InstancedBufferGeometry(), hex = new THREE.CircleGeometry(1, 6);
  g.index = hex.index; g.setAttribute('position', hex.getAttribute('position'));
  const el = swarmElements(b), pos = new THREE.InstancedBufferAttribute(new Float32Array(SWARM_COUNT * 3), 3);
  pos.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aPos', pos); g.instanceCount = el.length;
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...SHARED, uStarCol: { value: new THREE.Vector3(1, 1, 1) }, uStarR: { value: 0.2 }, uCentre: { value: new THREE.Vector3() } },
    vertexShader: /* glsl */ `
      attribute vec3 aPos; uniform vec3 uCentre; varying vec3 vP, vN, vV; varying vec2 vUv; varying vec3 vC;
      void main() {
        vec3 n = normalize(-aPos), u = normalize(cross(n, vec3(0.0, 1.0, 0.01))), v = cross(n, u);
        vP = aPos + (u * position.x + v * position.y) * ${SWARM_PANEL.toFixed(4)};
        vUv = position.xy; vN = n; vV = vP + uCentre; vC = uCentre;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(vV, 1.0);
      }`,
    fragmentShader: COMMON + /* glsl */ `
      uniform vec3 uStarCol; uniform float uStarR; varying vec3 vP, vN, vV, vC; varying vec2 vUv;
      void main() {
        vec3 rd = normalize(vV); vec2 s = sphere(-vC, rd, uStarR);
        if (s.x < s.y && s.x > 0.0 && s.x < length(vV)) discard; // behind the star
        bool lit = dot(vN, rd) < 0.0;
        vec2 g = abs(fract(vUv * 7.0) - 0.5); float cell = smoothstep(0.5, 0.42, max(g.x, g.y));
        vec3 c = lit ? mix(vec3(0.5), vec3(0.10, 0.13, 0.3), cell) * uStarCol * 1.6 + uStarCol * pow(sat(-dot(vN, rd)), 12.0) * 0.8
                     : vec3(0.035, 0.037, 0.042) * (0.6 + 0.6 * cell) + vec3(1.0, 0.5, 0.25) * 0.10 * (1.0 - cell);
        float e = smoothstep(0.80, 0.86, max(abs(vUv.x) * 0.866 + abs(vUv.y) * 0.5, abs(vUv.y)));
        c += uStarCol * e * 0.25;
        gl_FragColor = vec4(c, 1.0);
      }`,
    side: THREE.DoubleSide, depthTest: true, depthWrite: true,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  return {
    mesh, mat,
    update(t: number) {
      const a = pos.array as Float32Array;
      el.forEach((e, i) => { const p = swarmPos(e, t); a[i * 3] = p[0]; a[i * 3 + 1] = p[1]; a[i * 3 + 2] = p[2]; });
      pos.needsUpdate = true;
    },
  };
}
