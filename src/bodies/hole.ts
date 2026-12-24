import * as THREE from 'three';
import { boxMaterial } from '../render/glsl';
import type { Body } from '../universe/types';

/** Light paths around a black hole, integrated per pixel. Units: Schwarzschild radius. */
const HOLE = /* glsl */ `
uniform mat3 uRot; uniform samplerCube uSky; uniform float uDisk, uIn, uOut, uJet, uSpan; uniform vec3 uSeed; uniform float uHeat;
vec3 sky(vec3 d) { return textureLod(uSky, transpose(uRot) * d, 0.0).rgb; }

vec4 disk(vec3 p, vec3 d) {
  float r = length(p.xz);
  if (r < uIn || r > uOut) return vec4(0.0);
  float x = (r - uIn) / (uOut - uIn), om = 0.75 / (r * sqrt(r));
  float ang = atan(p.z, p.x);
  float dens = 0.0;
  // The gas shears differentially, so the pattern is restarted in turns while invisible.
  for (int k = 0; k < 2; k++) {
    float ph = fract(uTime * 0.035 + 0.5 * float(k)), w = 1.0 - abs(2.0 * ph - 1.0);
    float a = ang + (ph - 0.5) * 28.0 * om * 6.0;
    vec3 q = vec3(cos(a), sin(a), 0.0) * (2.0 + r * 0.10) + vec3(0.0, 0.0, r * 0.85) + uSeed + float(k) * 3.7;
    float n = nz(q).x * 0.55 + nz(vec3(q.xy * 2.3, r * 2.6)).x * 0.42 + nz(vec3(q.xy * 5.0, r * 7.5)).x * 0.25;
    dens += w * n;
  }
  float ringy = 0.5 + 0.5 * nz(vec3(r * 1.7, uSeed.x, 2.5)).x;
  float a = sat(0.62 + dens * 0.85) * (0.55 + 0.6 * ringy) * smoothstep(0.0, 0.05, x) * smoothstep(1.0, 0.45, x);
  float temp = pow(uIn / r, 0.75) * pow(max(1.0 - sqrt(uIn * 0.93 / r), 0.0), 0.25) * 1.9;
  // Orbital motion: approaching gas is brighter and bluer.
  vec3 v = normalize(vec3(-p.z, 0.0, p.x)) * sqrt(0.5 / max(r - 1.0, 0.6));
  float dop = sqrt(max(1.0 - dot(v, v), 0.02)) / (1.0 + dot(v, d));
  float g = dop * sqrt(max(1.0 - 1.0 / r, 0.0));
  vec3 c = blackbody(clamp(5200.0 * uHeat * temp * g, 900.0, 20000.0));
  float I = pow(temp, 2.6) * g * g * g * 3.4;
  return vec4(c * I * a, a * 0.93);
}

void main() {
  vec3 rd0 = normalize(vPos - uCam), ro = uRot * uCam, rd = uRot * rd0;
  float b0 = dot(ro, rd), imp = length(ro - b0 * rd), camD = length(ro);
  vec2 s = sphere(ro, rd, uSpan);
  if (s.x >= s.y || s.y <= 0.0) discard;
  vec3 p = ro + rd * max(s.x, 0.0), v = rd;
  vec3 h = cross(p, v); float h2 = dot(h, h);
  vec3 col = vec3(0.0); float T = 1.0; bool fell = false;
  float j = 0.85 + 0.3 * dither(gl_FragCoord.xy);
  for (int i = 0; i < STEPS; i++) {
    float r = length(p);
    if (r < 1.02) { fell = true; break; }
    if (r > uSpan * 1.001 && dot(p, v) > 0.0) break;
    float dt = clamp((r - 0.9) * STEPK, 0.02, 3.5) * j;
    // Do not jump over the thin disk.
    if (uDisk > 0.5 && r < uOut + 3.0 && abs(p.y) > 0.02 && p.y * v.y < 0.0) dt = min(dt, max(abs(p.y / v.y) * 1.02, 0.04));
    j = 1.0;
    vec3 a = -1.5 * h2 * p / (r * r * r * r * r);
    vec3 vm = v + a * dt * 0.5, np = p + vm * dt;
    float nr = length(np);
    v = vm - 1.5 * h2 * np / (nr * nr * nr * nr * nr) * dt * 0.5;
    if (uDisk > 0.5 && p.y * np.y < 0.0) {
      vec4 d = disk(mix(p, np, p.y / (p.y - np.y)), normalize(v));
      col += d.rgb * T; T *= 1.0 - d.a;
      if (T < 0.02) break;
    }
    if (uDisk > 0.5) {
      // Hot haze above the disk
      float rr = length(np.xz);
      float haze = exp(-abs(np.y) / (0.10 * rr)) * smoothstep(uIn * 0.8, uIn * 1.3, rr) * smoothstep(uOut * 1.3, uIn, rr) * 0.010;
      col += vec3(1.0, 0.55, 0.28) * haze * dt * T * uHeat;
    }
    if (uJet > 0.5) {
      float y = abs(np.y), w = 0.7 + y * 0.055, q = dot(np.xz, np.xz) / (w * w);
      float jet = exp(-q * 2.0) * smoothstep(1.2, 5.0, y) * smoothstep(uSpan, uSpan * 0.35, y) * (0.6 + 0.6 * nz(vec3(np.xz * 0.6 / w, y * 0.16 - uTime * 0.9)).x);
      col += vec3(0.45, 0.62, 1.0) * jet * dt * 0.085 * T;
    }
    p = np;
  }
  // Lensing fades out at the edge of the region, where the untouched background takes over.
  float w = smoothstep(uSpan, uSpan * 0.55, imp);
  if (camD < uSpan) w = max(w, smoothstep(uSpan, uSpan * 0.6, camD) * (b0 < 0.0 ? 1.0 : smoothstep(camD, camD * 0.5, imp)));
  if (fell) { gl_FragColor = vec4(col, 1.0); return; }
  vec3 bent = normalize(v);
  vec3 d = normalize(mix(rd, bent, w));
  col += sky(d) * T * w;
  gl_FragColor = vec4(col, 1.0 - T * (1.0 - w));
}`;

export function holeMaterial(b: Body, steps: number): THREE.ShaderMaterial {
  const h = b.hole!, span = h.jet ? 90 : h.disk ? 42 : 34;
  const m = boxMaterial(HOLE, {
    uRot: { value: new THREE.Matrix3() }, uSky: { value: null }, uDisk: { value: h.disk ? 1 : 0 }, uIn: { value: h.diskIn }, uOut: { value: h.diskOut },
    uJet: { value: h.jet ? 1 : 0 }, uSpan: { value: span }, uSeed: { value: new THREE.Vector3((b.seed % 91) / 7, (b.seed % 73) / 9, (b.seed % 67) / 5) },
    uHeat: { value: h.jet ? 1.7 : b.radius > 1e6 ? 0.95 : 1.15 },
  }, { STEPS: steps, STEPK: (steps > 180 ? 0.09 : steps > 120 ? 0.12 : 0.17).toFixed(3) });
  m.uniforms.uBound.value.setScalar(span);
  return m;
}

const WORMHOLE = /* glsl */ `
uniform samplerCube uSky, uFar; uniform float uFarOn;
void main() {
  vec3 rd = normalize(vPos - uCam), ro = uCam;
  float b0 = dot(ro, rd), camD = length(ro);
  if (b0 > 0.0 && camD > 1.0) discard;
  vec3 q = ro - b0 * rd; float b = length(q);
  vec3 n = q / max(b, 1e-4);
  vec3 near;
  // Outside the mouth the local sky is bent around it.
  float bend = 0.55 / (b * b * b) * smoothstep(2.9, 1.2, b);
  vec3 d1 = normalize(rd - n * bend * 2.0);
  near = textureLod(uSky, d1, 0.0).rgb;
  // Through the mouth the whole sky of the other side is visible, squeezed toward the rim.
  float k = min(b, 0.999), turn = 2.6 * k * k * k / (1.12 - k) * 0.42 + k * 0.5;
  vec3 d2 = normalize(rd * cos(turn) + n * sin(turn));
  vec3 far = textureLod(uFar, d2, 0.0).rgb * 1.25 * uFarOn;
  float px = uPix * camD, inside = sat((1.0 - b) / max(px, 0.004) + 0.5);
  float rim = exp(-pow((b - 1.0) / 0.035, 2.0)) * 0.55 + exp(-pow((b - 1.0) / 0.16, 2.0)) * 0.10;
  float shim = 0.75 + 0.45 * nz(vec3(n * 2.5) + uTime * 0.06).x;
  float w = smoothstep(2.9, 1.8, b);
  vec3 col = mix(near * w, far, inside) + vec3(0.62, 0.80, 1.0) * rim * shim * 0.7;
  gl_FragColor = vec4(col, mix(w, 1.0, inside));
}`;
export function wormholeMaterial(): THREE.ShaderMaterial {
  const m = boxMaterial(WORMHOLE, { uSky: { value: null }, uFar: { value: null }, uFarOn: { value: 0 } });
  m.uniforms.uBound.value.setScalar(3);
  return m;
}
