import * as THREE from 'three';
import { boxMaterial, COMMON, SHARED } from '../render/glsl';
import { hash, Rng } from '../core/rng';
import { Noise } from '../universe/noise';
import type { Rock } from '../universe/rocks';
import type { Body } from '../universe/types';

// ---- Comet: coma and two tails. Units: tail length ----
const COMET = /* glsl */ `
uniform vec3 uTail, uTrail; uniform float uActive;
void main() {
  vec3 rd = normalize(vPos - uCam), ro = uCam;
  vec3 side = normalize(uTrail - dot(uTrail, uTail) * uTail);
  // Bounding capsule: march where the ray is close to the tail axis.
  float b0 = dot(ro, rd);
  vec2 s = sphere(ro - uTail * 0.5, rd, 0.62);
  if (s.x >= s.y || s.y <= 0.0) discard;
  float t0 = max(s.x, 0.0), t1 = s.y, tc = clamp(-b0, t0, t1);
  vec3 acc = vec3(0.0); float j = dither(gl_FragCoord.xy);
  for (int i = 0; i < 56; i++) {
    float u = (float(i) + j) / 56.0 * 2.0 - 1.0, k = u * u * u;
    float t = k < 0.0 ? mix(tc, t0, -k) : mix(tc, t1, k);
    float dt = 3.0 * u * u / 28.0 * (k < 0.0 ? tc - t0 : t1 - tc) + 2e-5;
    vec3 p = ro + rd * t; float r = length(p), z = dot(p, uTail);
    float coma = 2.2e-4 / (r * r + 6e-6) * exp(-r * 34.0);
    vec3 c = vec3(0.45, 0.95, 0.72) * coma * 0.05;
    if (z > 0.0) {
      vec3 q = p - uTail * z; float rho = length(q), fall = exp(-z * 3.1) * smoothstep(1.0, 0.7, z) * smoothstep(0.0, 0.05, z);
      float wi = 0.0035 + z * 0.030;
      float streak = 0.6 + 0.7 * nz(vec3(q / wi * 1.7 + 4.0) + uTail * (z * 5.0 - uTime * 0.05)).x;
      c += vec3(0.30, 0.55, 1.0) * exp(-rho * rho / (wi * wi)) * fall * streak * 0.030 / wi;
      vec3 d = q - side * z * z * 0.42; float wd = 0.004 + z * 0.085;
      c += vec3(1.0, 0.82, 0.58) * exp(-dot(d, d) / (wd * wd)) * fall * (0.85 + 0.35 * nz(d / wd * 1.4 + uTail * z * 3.0).x) * 0.034 / wd;
    }
    acc += c * dt;
  }
  acc *= uActive * 9.0; gl_FragColor = vec4(acc / (1.0 + 0.8 * max(acc.g, acc.b)), 0.0);
}`;
export const TAIL_KM = 3.2e6;
export function cometMaterial(): THREE.ShaderMaterial {
  const m = boxMaterial(COMET, { uTail: { value: new THREE.Vector3(1, 0, 0) }, uTrail: { value: new THREE.Vector3(0, 0, 1) }, uActive: { value: 1 } });
  m.uniforms.uBound.value.setScalar(1.2);
  return m;
}

// ---- Belt seen from afar ----
export function makeBelt(b: Body, count: number) {
  const r = new Rng(b.seed), { a, width, height } = b.belt!, pos = new Float32Array(count * 3), v = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const g = (r.f() + r.f() + r.f()) / 1.5 - 1, ang = r.range(0, Math.PI * 2), rad = 1 + (g * width) / a;
    pos[i * 3] = rad * Math.cos(ang); pos[i * 3 + 1] = (r.gauss() * 0.4 * height) / a; pos[i * 3 + 2] = rad * Math.sin(ang);
    v[i] = 0.25 + r.f() ** 3 * 1.4;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aV', new THREE.BufferAttribute(v, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...SHARED, uCentre: { value: new THREE.Vector3() }, uCol: { value: new THREE.Vector3(...(b.belt!.icy ? [0.6, 0.72, 0.9] : [0.85, 0.74, 0.62])) }, uRot3: { value: new THREE.Matrix3() }, uSize: { value: 1 }, uGain: { value: 1 } },
    vertexShader: /* glsl */ `attribute float aV; uniform vec3 uCentre; uniform mat3 uRot3; uniform float uSize, uGain; varying float vA;
      void main() { vec3 p = uRot3 * position + uCentre; float d = length(p);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(normalize(p), 1.0); gl_Position.z = 0.0;
        vA = aV * uGain * smoothstep(0.0, 0.05, d); gl_PointSize = uSize * (1.0 + 0.6 * step(1.2, aV)); }`,
    fragmentShader: COMMON + `uniform vec3 uCol; varying float vA; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; gl_FragColor = vec4(uCol * vA * smoothstep(1.0, 0.2, length(q)), 0.0); }`,
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  });
  const mesh = new THREE.Points(g, mat);
  mesh.frustumCulled = false;
  return { mesh, mat };
}

// ---- Asteroids near the ship, and comet nuclei ----
const VARIANTS = 4, PER = 260;
function rockGeometry(seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 14), p = g.getAttribute('position') as THREE.BufferAttribute, n = new Noise(seed), r = new Rng(seed);
  const sx = r.range(0.75, 1), sy = r.range(0.6, 0.95), sz = r.range(0.85, 1);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const h = 0.86 + 0.22 * n.fbm(x * 1.3, y * 1.3, z * 1.3, 4) - 0.10 * Math.abs(n.at(x * 2.7, y * 2.7, z * 2.7)) + 0.22 * n.craters(x * 1.9, y * 1.9, z * 1.9, 0.75) + 0.1 * n.craters(x * 5, y * 5, z * 5, 0.7);
    p.setXYZ(i, x * h * sx, y * h * sy, z * h * sz);
  }
  g.deleteAttribute('uv'); g.computeVertexNormals();
  return g;
}
export function makeRocks() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...SHARED, uSun: { value: new THREE.Vector3(1, 0, 0) }, uSunCol: { value: new THREE.Vector3(1, 1, 1) }, uTint: { value: new THREE.Vector3(0.34, 0.30, 0.26) }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `varying vec3 vN, vL, vW; varying float vR;
      void main() { mat3 m = mat3(instanceMatrix); vR = length(m[0]); vN = normalize(m * normal); vL = position + vec3(instanceMatrix[3].w); vec4 w = instanceMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * modelViewMatrix * w; }`,
    fragmentShader: COMMON + /* glsl */ `uniform vec3 uSun, uSunCol, uTint; uniform float uFade; varying vec3 vN, vL, vW; varying float vR;
      void main() {
        float foot = length(vW) * uPix / vR; if (dither(gl_FragCoord.xy) > uFade * smoothstep(1350.0, 1000.0, length(vW)) ) discard;
        vec4 a = nz(vL * 5.0), b = nz(vL * 17.0) * (1.0 - smoothstep(0.02, 0.08, foot)), c = nz(vL * 60.0) * (1.0 - smoothstep(0.006, 0.02, foot)), d = nz(vL * 230.0) * (1.0 - smoothstep(0.0015, 0.005, foot));
        vec3 n = normalize(vN - (a.yzw * 0.09 + b.yzw * 0.13 + c.yzw * 0.15 + d.yzw * 0.13));
        float l = sat(dot(n, uSun)) * smoothstep(-0.15, 0.15, dot(vN, uSun));
        vec3 alb = uTint * (0.85 + 0.35 * a.x + 0.3 * b.x + 0.25 * c.x + 0.2 * d.x);
        gl_FragColor = vec4(alb * (uSunCol * l * 1.25 + vec3(0.012, 0.014, 0.02)), 1.0);
      }`,
  });
  const meshes = Array.from({ length: VARIANTS }, (_, i) => {
    const m = new THREE.InstancedMesh(rockGeometry(hash(i, 991)), mat, PER);
    m.frustumCulled = false; m.count = 0;
    return m;
  });
  const q = new THREE.Quaternion(), ax = new THREE.Vector3(), mtx = new THREE.Matrix4(), pos = new THREE.Vector3(), sc = new THREE.Vector3();
  return {
    meshes, mat,
    /** Positions are relative to the camera, km. */
    update(rocks: Rock[], cam: readonly number[], time: number) {
      const n = new Array(VARIANTS).fill(0);
      for (const r of rocks) {
        const v = r.seed % VARIANTS;
        if (n[v] >= PER) continue;
        ax.set(r.axis[0], r.axis[1], r.axis[2]); q.setFromAxisAngle(ax, (r.seed % 628) / 100 + time * r.spin);
        mtx.compose(pos.set(r.p[0] - cam[0], r.p[1] - cam[1], r.p[2] - cam[2]), q, sc.setScalar(r.r));
        meshes[v].setMatrixAt(n[v]++, mtx);
      }
      meshes.forEach((m, i) => { m.count = n[i]; m.visible = n[i] > 0; m.instanceMatrix.needsUpdate = true; });
    },
  };
}
