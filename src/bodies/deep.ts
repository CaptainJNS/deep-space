import * as THREE from 'three';
import { boxMaterial, COMMON, SHARED } from '../render/glsl';
import { galaxies } from '../universe/galaxies';
import type { Dso, Galaxy } from '../universe/types';

// ---- Nebulae, remnants and unresolved clusters. Units: object radius ----
const NEBULA = /* glsl */ `
uniform vec3 uTint, uTint2, uSeed; uniform float uGain, uFine; // uFine: threads that only a kept picture has time for
vec4 field(vec3 p, float r) { // emission rgb, extinction
#if TYPE == 0
  vec4 w = nz(p * 1.1 + uSeed);
  vec4 a = nz(p * 2.4 + w.yzw * 0.30 + uSeed.zxy);
  float b = nz(p * 6.3 + a.yzw * 0.16).x, c = nz(p * 15.0 + a.yzw * 0.30 + uSeed.yzx).x;
  vec4 d = uFine > 0.0 ? nz(p * 37.0 + a.yzw * 0.35 + c * 0.9) * uFine : vec4(0.0); float g = uFine > 0.0 ? nz(p * 88.0 + d.yzw * 0.55).x * uFine : 0.0;
  float shape = 1.06 - r * 1.08 + w.x * 0.66;
  float gas = shape + a.x * 0.40 + b * 0.24 + c * 0.13 + d.x * 0.10 + g * 0.05 - 0.22;
  float dens = smoothstep(0.0, 0.85, gas);
  float fil = pow(sat(1.0 - abs(a.x + 0.3 * b + 0.14 * c + 0.07 * d.x) * 2.3), 4.0) * dens;
  fil += uFine * 0.55 * pow(sat(1.0 - abs(b * 0.7 + 0.5 * c + 0.30 * d.x + 0.10 * g) * 2.6), 6.0) * dens * dens;
  float dark = smoothstep(0.30, 0.95, nz(p * 1.9 + uSeed.yxz + w.yzw * 0.25).x + b * 0.45 + c * 0.22 + d.x * 0.16 + g * 0.08) * smoothstep(1.0, 0.4, r);
  // Hot stars in the middle hollow the cloud out and light it from inside.
  float core = exp(-dot(p, p) * 9.0);
  vec3 col = mix(uTint, uTint2, sat(core * 1.6 + w.x * 0.45 + 0.10));
  vec3 e = col * (dens * dens * 0.8 + fil * 3.8) * (0.34 + 1.5 * core + 0.5 * sat(a.x));
  return vec4(e, dens * 1.3 + dark * 11.0);
#elif TYPE == 1
  vec3 q = p * vec3(1.0, 0.78 + 0.3 * fract(uSeed.x), 1.0); float rr = length(q);
  float th = atan(q.z, q.x);
  vec4 a = nz(p * 3.4 + uSeed), bb = nz(p * 11.0 + a.yzw * 0.2); float b = bb.x + (uFine > 0.0 ? 0.45 * nz(p * 34.0 + bb.yzw * 0.4).x * uFine : 0.0);
  float belt = 1.0 - 0.86 * smoothstep(0.25, 0.85, abs(q.y) / max(rr, 1e-3)); float shell = belt * exp(-pow((rr - 0.56 - a.x * 0.055) / 0.105, 2.0)), inner = exp(-pow(rr / 0.42, 4.0)), halo = exp(-pow((rr - 0.84 - a.x * 0.05) / 0.07, 2.0)) * 0.14;
  float knots = sat(0.55 + 0.7 * b + 0.35 * cos(th * 40.0 + a.x * 5.0) * smoothstep(0.35, 0.55, rr));
  vec3 e = uTint * (shell * 1.7 * knots + halo * (0.6 + b)) + uTint2 * (inner * 0.16 * (0.7 + 0.8 * a.x) + belt * exp(-pow((rr - 0.44) / 0.09, 2.0)) * 0.9);
  return vec4(e, shell * 0.4);
#elif TYPE == 2
  vec4 a = nz(p * 2.0 + uSeed); vec4 b = nz(p * 5.2 + a.yzw * 0.26 + uSeed.zxy); float c = nz(p * 13.0 + b.yzw * 0.24).x;
  float R = 0.80 + a.x * 0.13;
  float shell = exp(-pow((r - R) / 0.075, 2.0)) * smoothstep(-0.75, 0.35, nz(p * 0.9 + uSeed.yzx).x);
  float g = uFine > 0.0 ? nz(p * 31.0 + b.yzw * 0.5).x * uFine : 0.0;
  float ridge = pow(sat(1.0 - abs(b.x + c * 0.30 + g * 0.09) * 2.0), 16.0) + 0.30 * pow(sat(1.0 - abs(c + a.x * 0.4 + g * 0.22) * 1.8), 16.0) + uFine * 0.16 * pow(sat(1.0 - abs(g + b.x * 0.5) * 1.7), 14.0);
  float web = ridge * smoothstep(R + 0.08, R - 0.5, r) * smoothstep(0.1, 0.5, r);
  vec3 e = mix(uTint, uTint2, sat(0.5 + a.x * 0.9 + (R - r) * 0.7)) * (shell * (0.05 + ridge * 6.5) + web * 1.5);
  e += uTint2 * exp(-dot(p, p) * 4.0) * (0.10 + 0.55 * pow(sat(0.45 + a.x + 0.6 * b.x), 2.0)) * PLERION;
  return vec4(e, shell * 0.25);
#else
  return vec4(uTint * (0.55 * exp(-r * r * 22.0) + 0.16 * exp(-r * 5.0)) * smoothstep(1.0, 0.6, r), 0.0);
#endif
}
void main() {
  vec3 rd = normalize(vPos - uCam), ro = uCam;
  vec2 s = sphere(ro, rd, 1.0);
  if (s.x >= s.y || s.y <= 0.0) discard;
  float t0 = max(s.x, 0.0), dt = (s.y - t0) / float(STEPS), j = dither(gl_FragCoord.xy);
  vec3 col = vec3(0.0), T = vec3(1.0);
  for (int i = 0; i < STEPS; i++) {
    vec3 p = ro + rd * (t0 + (float(i) + j) * dt); float r = length(p);
    vec4 f = field(p, r); f *= smoothstep(1.0, 0.86, r);
    vec3 a = exp(-f.a * dt * vec3(0.8, 1.0, 1.25));
    col += T * f.rgb * dt; T *= a;
    if (T.g < 0.02) break;
  }
  col *= uGain; col /= 1.0 + 0.5 * max(col.r, max(col.g, col.b));
  gl_FragColor = vec4(col, 1.0 - T.g);
}`;
const NEB_TYPE: Record<string, number> = { nebula: 0, planetaryNebula: 1, remnant: 2, cluster: 3, globular: 3 };
export function nebulaDefines(type: string, plerion: boolean, steps: number) {
  const t = NEB_TYPE[type];
  // Only a remnant has a pulsar wind inside. For the others it would be the same shader compiled twice.
  return { TYPE: t, STEPS: t === 3 ? 10 : steps, PLERION: plerion && t === 2 ? '1.0' : '0.0' };
}
export function nebulaMaterial(d: Dso, steps: number): THREE.ShaderMaterial {
  const v = (a: readonly number[]) => new THREE.Vector3(a[0], a[1], a[2]);
  const plerion = d.name === '@crabNebula' || (d.real === undefined && d.seed % 3 === 0);
  return boxMaterial(NEBULA, {
    uTint: { value: v(d.tint.map((x) => x ** 1.9)) }, uTint2: { value: v(d.tint2.map((x) => x ** 1.9)) }, uGain: { value: 1 }, uFine: { value: 0 },
    uSeed: { value: v([(d.seed % 953) / 71, ((d.seed >>> 7) % 967) / 73, ((d.seed >>> 15) % 971) / 79]) },
  }, nebulaDefines(d.type, plerion, steps));
}

// ---- A galaxy as a volume, seen from outside or from within. Units: galaxy radius, disc axes ----
const GALAXY = /* glsl */ `
uniform mat3 uRot; uniform sampler2D uDisc; uniform vec3 uTint, uSeed; uniform float uKind, uGain, uDeep, uFine, uWind;
float H(float y, float h) { return sign(y) * h * (1.0 - exp(-abs(y) / h)); }
// Mean of exp(-|y|/h) over a step: thin discs stay smooth with few samples.
float slab(float y0, float y1, float h) { float d = y1 - y0; return abs(d) > h * 0.02 ? (H(y1, h) - H(y0, h)) / d : exp(-abs(y0 + y1) * 0.5 / h); }
void main() {
  vec3 rdw = normalize(vPos - uCam), ro = uRot * uCam, rd = uRot * rdw;
  vec3 col = vec3(0.0), T = vec3(1.0);
  float j = dither(gl_FragCoord.xy);
  bool ell = uKind > 1.5 && uKind < 2.5; float thick = ell ? 1.0 : uKind > 2.5 ? 0.30 : 0.085;
  // Slab and outer sphere
  vec2 s = sphere(ro, rd, 1.15);
  if (s.x >= s.y || s.y <= 0.0) discard;
  float t0 = max(s.x, 0.0), t1 = s.y;
  vec2 bl = sphere(ro, rd, 0.36);
  if (!ell) {
    float iy = 1.0 / (abs(rd.y) < 1e-5 ? 1e-5 : rd.y), a = (-thick - ro.y) * iy, b = (thick - ro.y) * iy;
    float s0 = max(t0, min(a, b)), s1 = min(t1, max(a, b));
    if (bl.x < bl.y && bl.y > 0.0) { s0 = min(s0, max(bl.x, 0.0)); s1 = max(s1, bl.y); if (s0 > s1) { s0 = max(bl.x, 0.0); s1 = bl.y; } }
    t0 = max(t0, s0); t1 = min(t1, s1);
  }
  if (t1 <= t0) discard;
  bool inside = s.x < 0.0;
  float n = float(STEPS), prev = t0;
  for (int i = 0; i < STEPS; i++) {
    float u = (float(i) + 1.0) / n; if (inside) u = u * mix(u, 1.0, 0.06);
    float next = mix(t0, t1, u), dt = next - prev, tm = prev + dt * j;
    vec3 a = ro + rd * prev, b = ro + rd * next, p = ro + rd * tm; prev = next;
    float r = length(p), rr = length(p.xz);
    vec3 e = vec3(0.0); float dust = 0.0;
    if (ell) {
      float q = length(p * vec3(1.0, 1.3, 1.0));
      e = vec3(1.0, 0.80, 0.55) * (exp(-q / 0.13) * 2.4 + exp(-q / 0.045) * 9.0);
    } else {
      vec4 m = textureLod(uDisc, p.xz / 2.4 + 0.5, 0.0);
      float cl = nz(vec3(p.x * 30.0, p.y * 80.0, p.z * 30.0) + uSeed).x, cs = nz(vec3(p.x * 105.0, p.y * 260.0, p.z * 105.0) + uSeed + cl * 0.5).x;
      // Clouds of stars and dust are drawn out along the arms: the noise is wound up together with them.
      float wa = uWind * 0.62 * log(max(rr, 0.03) * 10.0) + 0.16 * cl + 0.05 * cs, wc = cos(wa), ws = sin(wa); vec3 wp = vec3(p.x * wc + p.z * ws, p.y * 3.0, p.z * wc - p.x * ws);
      vec4 s1 = nz(wp * 17.0 + uSeed.yzx); float s2 = nz(wp * 41.0 + s1.yzw * 0.55 + uSeed.zxy).x, streak = s1.x * 0.80 + s2 * 0.55;
      if (uFine > 0.0) { streak += 0.40 * uFine * nz(mix(wp, p * vec3(1.0, 3.0, 1.0), 0.45) * 105.0 + s1.yzw * 1.3 + s2).x; cs += 0.50 * uFine * nz(vec3(p.x * 290.0, p.y * 620.0, p.z * 290.0) + uSeed.zxy + cs * 0.8).x; }
      streak *= smoothstep(0.02, 0.14, rr);
      float hs = uKind > 2.5 ? 0.055 : 0.0190, hd = uKind > 2.5 ? 0.035 : 0.0078;
      float cut = smoothstep(thick, thick * 0.55, abs(p.y));
      float st = cut * m.r * m.r * sqrt(m.r) * 52.0 * slab(a.y, b.y, hs) * max(0.78 + 0.35 * cl + 0.25 * cs + 0.55 * streak, 0.12);
      float yg = cut * m.g * slab(a.y, b.y, hd * 1.2);
      vec3 disc = mix(vec3(1.0, 0.80, 0.58), vec3(0.72, 0.84, 1.10), smoothstep(0.10, 0.55, rr));
      e = disc * st + vec3(0.42, 0.62, 1.25) * yg * 26.0 * pow(sat(0.50 + 0.55 * cs + 0.60 * streak), 1.8) * 1.5 + vec3(1.25, 0.32, 0.42) * pow(m.g, 2.0) * smoothstep(0.25, 0.9, cs + cl * 0.5) * slab(a.y, b.y, hd) * 34.0;
      dust = m.b * slab(a.y, b.y, hd) * pow(sat(0.42 + 0.5 * cl + 0.45 * cs - 0.95 * streak), 2.2) * 165.0;
      float q = length(p * vec3(1.0, 1.55, 1.0));
      if (uKind < 2.5) e += vec3(1.0, 0.76, 0.48) * (exp(-pow(q / 0.034, 0.80)) * 7.0 + exp(-q / 0.010) * 22.0) * smoothstep(0.36, 0.2, q);
    }
    vec3 k = exp(-dust * dt * vec3(0.62, 1.0, 1.55));
    col += T * e * dt * (k * 0.5 + 0.5); T *= k;
  }
  if (uDeep > 0.0) {
    // In the very middle light comes from everywhere. What is seen there is not a haze but clouds of stars, cut by dust that gathers towards the plane.
    vec4 w = nz(rd * 1.7 + uSeed), c = nz(rd * vec3(3.6, 6.5, 3.6) + w.yzw * 0.42 + uSeed.zxy); float f = nz(rd * vec3(11.0, 19.0, 11.0) + c.yzw * 0.45).x, g = nz(rd * 34.0 + c.yzw * 0.7).x;
    float plane = exp(-pow((rd.y + 0.10 * w.x) / 0.24, 2.0)), stars = pow(sat(0.44 + 0.62 * c.x + 0.34 * f + 0.14 * g), 2.2);
    float lane = smoothstep(0.02, 0.62, 0.62 * plane + 0.55 * w.x + 0.50 * c.x + 0.30 * f + 0.16 * g - 0.22), rim = lane * (1.0 - lane) * 4.0;
    vec3 k = exp(-lane * (0.6 + 2.6 * plane) * vec3(0.85, 1.25, 1.75)), centre = col * (0.10 + 1.15 * stars * (0.35 + 0.65 * plane + 0.25 * w.x)) * k;
    centre += vec3(1.10, 0.30, 0.20) * rim * pow(sat(0.5 + f), 3.0) * plane * 0.10;
    col = mix(col, max(centre, 0.0), uDeep);
  }
  col *= uTint * uGain; col /= 1.0 + 0.40 * max(col.r, max(col.g, col.b));
  gl_FragColor = vec4(col, 1.0 - dot(T, vec3(0.3, 0.45, 0.25)));
}`;
const GAL_KIND: Record<Galaxy['kind'], number> = { spiral: 0, barred: 1, elliptical: 2, irregular: 3 };
export function galaxyMaterial(steps: number): THREE.ShaderMaterial {
  const m = boxMaterial(GALAXY, {
    uRot: { value: new THREE.Matrix3() }, uDisc: { value: null }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uSeed: { value: new THREE.Vector3() }, uKind: { value: 0 }, uGain: { value: 1 }, uDeep: { value: 0 }, uFine: { value: 0 }, uWind: { value: 0 },
  }, { STEPS: steps });
  m.uniforms.uBound.value.setScalar(1.16);
  return m;
}
export function setGalaxy(m: THREE.ShaderMaterial, g: Galaxy, disc: THREE.Texture) {
  m.uniforms.uDisc.value = disc; m.uniforms.uKind.value = GAL_KIND[g.kind]; m.uniforms.uWind.value = g.kind === 'spiral' || g.kind === 'barred' ? 1 / Math.tan(g.pitch) : 0; m.uniforms.uTint.value.set(...g.tint);
  m.uniforms.uSeed.value.set((g.seed % 97) / 9, (g.seed % 89) / 8, (g.seed % 83) / 7);
}

// ---- All other galaxies as small inclined discs ----
export function makeGalaxySprites() {
  const list = galaxies(), n = list.length;
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n;
  const rel = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); rel.setUsage(THREE.DynamicDrawUsage);
  const rot = new Float32Array(n * 4), tint = new Float32Array(n * 4), par = new Float32Array(n * 4);
  list.forEach((x, i) => {
    rot.set(x.rot, i * 4); tint.set([...x.tint, x.agn ? 1 : 0], i * 4);
    par.set([GAL_KIND[x.kind], x.arms, x.pitch, x.phase + (x.seed % 100) / 100], i * 4);
  });
  g.setAttribute('aRel', rel); g.setAttribute('aRot', new THREE.InstancedBufferAttribute(rot, 4));
  g.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 4)); g.setAttribute('aPar', new THREE.InstancedBufferAttribute(par, 4));
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...SHARED, uPx: { value: 0.001 }, uFade: { value: new THREE.Vector2(-1, 0) } },
    vertexShader: /* glsl */ `
      attribute vec4 aRel, aRot, aTint, aPar; uniform float uPx; uniform vec2 uFade;
      varying vec2 vQ; varying vec3 vN, vX, vV, vU, vR; varying vec4 vTint, vPar; varying float vG, vSize;
      vec3 qr(vec4 q, vec3 v) { vec3 t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
      void main() {
        float d = length(aRel.xyz), ang = aRel.w / d; vV = aRel.xyz / d;
        vR = normalize(cross(vV, abs(vV.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))); vU = cross(vR, vV);
        float lim = uPx * 1.5, size = max(ang * 1.25, lim);
        vSize = ang / uPx; vQ = position.xy * 1.25 * size / max(ang * 1.25, 1e-9); vG = min(1.0, pow(ang * 1.25 / lim, 1.25));
        if (float(gl_InstanceID) == uFade.x) vG *= uFade.y;
        vN = qr(aRot, vec3(0.0, 1.0, 0.0)); vX = qr(aRot, vec3(1.0, 0.0, 0.0)); vTint = aTint; vPar = aPar;
        vec3 p = vV + (vR * position.x + vU * position.y) * size;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); gl_Position.z = 0.0;
        if (vG <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: COMMON + /* glsl */ `
      varying vec2 vQ; varying vec3 vN, vX, vV, vU, vR; varying vec4 vTint, vPar; varying float vG, vSize;
      void main() {
        vec3 q = vR * vQ.x + vU * vQ.y, col; float l = length(vQ);
        if (vPar.x > 1.5 && vPar.x < 2.5) col = vec3(1.0, 0.8, 0.55) * (exp(-l / 0.16) * 0.7 + exp(-l / 0.05) * 1.6);
        else {
          float c = dot(vN, vV); c = sign(c) * max(abs(c), 0.09); vec3 p = q - vV * dot(vN, q) / c;
          float x = dot(p, vX), z = dot(p, cross(vX, vN)), r = length(vec2(x, z)), th = atan(z, x);
          float arm = pow(0.5 + 0.5 * cos(vPar.y * (th - log(max(r, 0.03) / 0.1) / tan(vPar.z)) + vPar.w), 2.0);
          float n = vSize > 4.0 ? nz(vec3(x * 7.0, z * 7.0, vPar.w)).x : 0.0;
          if (vPar.x > 2.5) arm = sat(0.5 + n);
          float d = exp(-r / 0.30) * (0.35 + 1.0 * arm * smoothstep(0.05, 0.2, r)) * smoothstep(1.1, 0.7, r) * (0.85 + 0.6 * n) / (0.35 + 0.65 * abs(c));
          col = mix(vec3(1.0, 0.85, 0.65), vec3(0.62, 0.78, 1.15), smoothstep(0.05, 0.45, r)) * d * 0.55;
          if (vPar.x < 2.5) col += vec3(1.0, 0.78, 0.5) * exp(-l / 0.07) * 1.5;
        }
        col *= smoothstep(1.25, 0.9, l) * vTint.rgb;
        if (vSize < 3.0) col = mix(col, vec3(0.8, 0.8, 0.85) * vTint.rgb * exp(-dot(vQ, vQ) * 0.4 * vSize * vSize) * 0.5, smoothstep(3.0, 1.0, vSize));
        if (vTint.a > 0.5) { float k = l * max(vSize, 1.0); col += vec3(0.75, 0.85, 1.0) * (exp(-k * k * 0.5) * 2.6 + 0.18 / (1.0 + k * k * 0.25) * smoothstep(1.25, 0.6, l)) / max(vG, 0.05); }
        gl_FragColor = vec4(col * vG * 0.62, 0.0);
      }`,
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  return {
    mesh, mat, indexOf: (idx: number) => list.findIndex((x) => x.idx === idx),
    /** Ship position in universe coordinates, ly. */
    update(p: readonly number[]) {
      const a = rel.array as Float32Array;
      list.forEach((x, i) => { a[i * 4] = x.pos[0] - p[0]; a[i * 4 + 1] = x.pos[1] - p[1]; a[i * 4 + 2] = x.pos[2] - p[2]; a[i * 4 + 3] = x.radius; });
      rel.needsUpdate = true;
    },
  };
}
