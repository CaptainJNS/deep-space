import * as THREE from 'three';
import { COMMON, SHARED } from './glsl';

/** Ship length in km. The model uses one unit per ship length. */
export const SHIP_KM = 0.06;

type Mat = { c: [number, number, number]; metal: number; em?: number };
const HULL: Mat = { c: [0.62, 0.63, 0.65], metal: 0.35 }, DARK: Mat = { c: [0.07, 0.075, 0.085], metal: 0.6 };
const TRIM: Mat = { c: [0.72, 0.30, 0.10], metal: 0.2 }, GLASS: Mat = { c: [0.015, 0.02, 0.03], metal: 0.95 }, LIGHT: Mat = { c: [1.0, 0.75, 0.45], metal: 0, em: 1 }, ENGINE: Mat = { c: [0.55, 0.75, 1.0], metal: 0, em: 2 };

function paint(g: THREE.BufferGeometry, m: Mat): THREE.BufferGeometry {
  const f = g.index ? g.toNonIndexed() : g, n = f.getAttribute('position').count, col = new Float32Array(n * 3), k = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { col.set(m.c, i * 3); k[i * 2] = m.metal; k[i * 2 + 1] = m.em ?? 0; }
  f.setAttribute('color', new THREE.BufferAttribute(col, 3)); f.setAttribute('aK', new THREE.BufferAttribute(k, 2));
  if (!f.getAttribute('normal')) f.computeVertexNormals();
  f.deleteAttribute('uv');
  return f;
}
function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['aK', 2]] as const) {
    const total = list.reduce((s, g) => s + g.getAttribute(name).count, 0), a = new Float32Array(total * size);
    let o = 0;
    for (const g of list) { a.set(g.getAttribute(name).array as Float32Array, o); o += g.getAttribute(name).count * size; }
    out.setAttribute(name, new THREE.BufferAttribute(a, size));
  }
  return out;
}
/** Sections along Z: [z, half width, half height, y offset, superellipse exponent]. */
function loft(sec: [number, number, number, number, number][], seg = 40): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  for (const [z, w, h, y, e] of sec) for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    pos.push(Math.sign(c) * Math.pow(Math.abs(c), 2 / e) * w, y + Math.sign(s) * Math.pow(Math.abs(s), 2 / e) * h, z);
  }
  for (let j = 0; j < sec.length - 1; j++) for (let i = 0; i < seg; i++) {
    const a = j * (seg + 1) + i, b = a + seg + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** Thin tapered wing between a root and a tip chord. */
function wing(root: [number, number, number, number], tip: [number, number, number, number], thick: number): THREE.BufferGeometry {
  const [x0, y0, zf0, zb0] = root, [x1, y1, zf1, zb1] = tip, t1 = thick * 0.35;
  const ring = (x: number, y: number, f: number, b: number, t: number) => [[x, y, f], [x, y + t, f + (b - f) * 0.35], [x, y + t * 0.6, b], [x, y - t * 0.6, b], [x, y - t, f + (b - f) * 0.35]];
  const A = ring(x0, y0, zf0, zb0, thick), B = ring(x1, y1, zf1, zb1, t1), pos: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); };
  const flip = x1 < x0;
  for (let i = 0; i < 5; i++) { const j = (i + 1) % 5; if (flip) quad(A[i], A[j], B[j], B[i]); else quad(A[i], B[i], B[j], A[j]); }
  for (let i = 1; i < 4; i++) { if (flip) pos.push(...B[0], ...B[i], ...B[i + 1]); else pos.push(...B[0], ...B[i + 1], ...B[i]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}

const VERT = /* glsl */ `attribute vec3 color; attribute vec2 aK; varying vec3 vN, vC, vL, vW; varying vec2 vK;
void main() { vC = color; vK = aK; vL = position; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FRAG = COMMON + /* glsl */ `
uniform vec3 uSun, uSunCol, uFill, uFillDir, uSkyCol; uniform float uPower, uDetail; varying vec3 vN, vC, vL, vW; varying vec2 vK;
void main() {
  vec3 n = normalize(vN), v = normalize(-vW); if (dot(n, v) < 0.0) n = -n;
  vec3 col = vC; float rough = 0.42;
  if (vK.y < 0.5 && uDetail > 0.5) {
    // Plating
    vec3 q = vL * vec3(18.0, 40.0, 13.0), c = floor(q), f = abs(fract(q) - 0.5);
    float rnd = hash13(c + 3.0), foot = length(vW) * uPix * 40.0;
    float line = max(smoothstep(0.47, 0.495, f.x), smoothstep(0.475, 0.497, f.z)) * (1.0 - smoothstep(0.15, 0.6, foot));
    col *= 0.90 + 0.16 * rnd; col *= 1.0 - 0.55 * line; rough += 0.16 * (rnd - 0.5) + 0.1 * nz(vL * 26.0).x;
    col *= 1.0 - 0.22 * sat(nz(vL * vec3(9.0, 9.0, 3.0)).x) * smoothstep(-0.1, 0.5, vL.z);
  }
  vec3 f0 = mix(vec3(0.04), col, vK.x), dif = col * (1.0 - vK.x), l = uSun, h = normalize(l + v);
  float nl = sat(dot(n, l)), nv = sat(dot(n, v)) + 1e-3, nh = sat(dot(n, h)), a = rough * rough, a2 = a * a;
  float D = a2 / (PI * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0)), k = a * 0.5, G = 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k));
  vec3 F = f0 + (1.0 - f0) * pow(1.0 - sat(dot(h, v)), 5.0);
  vec3 c = (dif * 0.5 + D * G * F) * uSunCol * nl;
  vec3 Fv = f0 + (1.0 - f0) * pow(1.0 - nv, 5.0);
  // Light reflected by the nearest planet and a faint sky
  c += (dif + Fv * 0.6) * uFill * sat(dot(n, uFillDir) * 0.6 + 0.4) + (dif * 0.55 + Fv * 0.8) * uSkyCol;
  if (vK.y > 1.5) c = vC * (0.25 + uPower * 3.4); else if (vK.y > 0.5) c = vC * 1.5;
  gl_FragColor = vec4(c, 1.0);
}`;
const PLUME = COMMON + /* glsl */ `uniform float uPower, uWarp; varying vec3 vL, vW; varying vec3 vN;
void main() {
  float z = vL.z; vec3 v = normalize(-vW); float f = pow(sat(abs(dot(normalize(vN), v))), 2.2);
  float n = 0.75 + 0.4 * nz(vec3(vL.xy * 30.0, z * 6.0 - uTime * 9.0)).x;
  float a = f * exp(-z * mix(5.5, 2.2, uWarp)) * smoothstep(1.0, 0.6, z) * n;
  gl_FragColor = vec4(mix(vec3(0.22, 0.48, 1.0), vec3(0.75, 0.86, 1.0), exp(-z * 14.0)) * a * uPower * 2.4, 0.0);
}`;

export function makeShip() {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, m: Mat) => parts.push(paint(g, m));
  // Main hull: a long blade with a raised spine.
  add(loft([[-0.62, 0.002, 0.002, -0.012, 2], [-0.56, 0.022, 0.012, -0.011, 2.2], [-0.42, 0.052, 0.026, -0.007, 2.4], [-0.22, 0.082, 0.042, 0, 2.6], [0, 0.10, 0.054, 0.004, 2.8], [0.2, 0.105, 0.056, 0.005, 3], [0.33, 0.092, 0.05, 0.005, 3.2], [0.38, 0.078, 0.042, 0.005, 3.2], [0.381, 0.0, 0.0, 0.005, 3]]), HULL);
  add(loft([[-0.18, 0.004, 0.004, 0.04, 2], [-0.1, 0.03, 0.02, 0.05, 2.2], [0.08, 0.04, 0.028, 0.056, 2.6], [0.28, 0.032, 0.024, 0.05, 3], [0.36, 0.02, 0.012, 0.045, 3], [0.361, 0, 0, 0.045, 3]], 28), DARK);
  add(loft([[-0.40, 0.006, 0.004, 0.018, 2], [-0.34, 0.026, 0.017, 0.022, 2], [-0.24, 0.036, 0.024, 0.032, 2.1], [-0.15, 0.030, 0.018, 0.043, 2.1], [-0.10, 0.008, 0.005, 0.052, 2]], 28), GLASS);
  add(loft([[-0.5, 0.012, 0.006, -0.026, 2], [-0.3, 0.05, 0.016, -0.036, 3], [0.1, 0.066, 0.02, -0.05, 4], [0.34, 0.05, 0.016, -0.046, 4], [0.341, 0, 0, -0.046, 3]], 24), DARK);
  for (const s of [-1, 1]) {
    add(wing([s * 0.07, 0.0, -0.10, 0.27], [s * 0.40, -0.05, 0.20, 0.36], 0.016), HULL);
    add(wing([s * 0.405, -0.05, 0.19, 0.37], [s * 0.43, 0.035, 0.27, 0.40], 0.006), TRIM);
    add(wing([s * 0.05, 0.045, 0.18, 0.36], [s * 0.115, 0.16, 0.31, 0.42], 0.009), HULL);
    add(wing([s * 0.116, 0.162, 0.305, 0.425], [s * 0.121, 0.172, 0.33, 0.43], 0.004), TRIM);
    // Engine nacelles
    const nac = loft([[0.02, 0.012, 0.010, 0, 2], [0.06, 0.036, 0.032, 0, 2.2], [0.2, 0.046, 0.042, 0, 2.6], [0.40, 0.043, 0.040, 0, 2.4], [0.455, 0.034, 0.032, 0, 2.2]], 28);
    nac.translate(s * 0.152, -0.012, 0); add(nac, HULL);
    const band = loft([[0.27, 0.0465, 0.0425, 0, 2.5], [0.30, 0.0468, 0.0428, 0, 2.5]], 28); band.translate(s * 0.152, -0.012, 0); add(band, TRIM);
    const intake = new THREE.CircleGeometry(0.022, 24); intake.rotateY(Math.PI); intake.translate(s * 0.152, -0.012, 0.045); add(intake, DARK);
    const noz = new THREE.CylinderGeometry(0.034, 0.027, 0.035, 28, 1, true); noz.rotateX(-Math.PI / 2); noz.translate(s * 0.152, -0.012, 0.468); add(noz, DARK);
    const fire = new THREE.CircleGeometry(0.029, 28); fire.translate(s * 0.152, -0.012, 0.458); add(fire, ENGINE);
    const lamp = new THREE.SphereGeometry(0.0045, 10, 8); lamp.translate(s * 0.43, 0.036, 0.36); add(lamp, LIGHT);
    for (let i = 0; i < 4; i++) { const w = new THREE.BoxGeometry(0.002, 0.004, 0.012); w.translate(s * (0.0965 + i * 0.0016), 0.012, -0.06 + i * 0.04); add(w, LIGHT); }
  }
  const mid = new THREE.CircleGeometry(0.026, 28); mid.scale(1.5, 0.8, 1); mid.translate(0, 0.005, 0.3815); add(mid, ENGINE);

  const uniforms = {
    ...SHARED, uSun: { value: new THREE.Vector3(1, 0, 0) }, uSunCol: { value: new THREE.Vector3(1, 1, 1) }, uFill: { value: new THREE.Vector3() },
    uFillDir: { value: new THREE.Vector3(0, -1, 0) }, uSkyCol: { value: new THREE.Vector3(0.012, 0.014, 0.02) }, uPower: { value: 0 }, uWarp: { value: 0 }, uDetail: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide });
  const group = new THREE.Group();
  const hull = new THREE.Mesh(merge(parts), mat); hull.frustumCulled = false; group.add(hull);
  const pm = new THREE.ShaderMaterial({
    uniforms, fragmentShader: PLUME, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: `varying vec3 vL, vN, vW; uniform float uWarp, uPower; void main() { vL = position; vec3 p = position; p.z *= 0.35 + 0.75 * uPower + 1.6 * uWarp; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  });
  for (const [x, y, z, r] of [[-0.152, -0.012, 0.46, 0.027], [0.152, -0.012, 0.46, 0.027], [0, 0.005, 0.384, 0.024]]) {
    const g = new THREE.CylinderGeometry(r * 0.15, r, 1, 24, 12, true); g.rotateX(Math.PI / 2); g.translate(0, 0, 0.5);
    const m = new THREE.Mesh(g, pm); m.position.set(x, y, z); m.scale.set(1, 1, 0.55); m.frustumCulled = false; m.renderOrder = 5; group.add(m);
  }

  // Cockpit: frame and console seen from inside. Unit size is about a metre here.
  const cp: THREE.BufferGeometry[] = [];
  const bar = (a: number[], b: number[], r: number, m: Mat) => {
    const A = new THREE.Vector3(...(a as [number, number, number])), B = new THREE.Vector3(...(b as [number, number, number])), d = B.clone().sub(A);
    const g = new THREE.CylinderGeometry(r, r, d.length(), 6); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
    cp.push(paint(g, m));
  };
  const FRAME: Mat = { c: [0.10, 0.105, 0.115], metal: 0.4 };
  for (const s of [-1, 1]) {
    bar([s * 1.35, -0.62, -0.9], [s * 0.62, 0.78, -1.5], 0.035, FRAME); bar([s * 0.62, 0.78, -1.5], [s * 0.55, 1.05, 0.2], 0.04, FRAME);
    bar([s * 1.35, -0.62, -0.9], [s * 0.42, -0.56, -2.1], 0.03, FRAME); bar([s * 1.35, -0.62, -0.9], [s * 1.5, -0.55, 0.4], 0.05, FRAME);
  }
  bar([-0.62, 0.78, -1.5], [0.62, 0.78, -1.5], 0.035, FRAME); bar([-0.42, -0.56, -2.1], [0.42, -0.56, -2.1], 0.03, FRAME);
  const dash = loft([[-2.1, 0.44, 0.05, -0.62, 4], [-1.5, 0.85, 0.09, -0.70, 4], [-0.8, 1.35, 0.14, -0.86, 4], [0.3, 1.5, 0.2, -1.0, 4]], 32); cp.push(paint(dash, { c: [0.05, 0.053, 0.06], metal: 0.3 }));
  for (let i = -3; i <= 3; i++) { const g = new THREE.BoxGeometry(0.10, 0.004, 0.012); g.translate(i * 0.17, -0.585, -1.42); cp.push(paint(g, { c: i % 3 ? [0.32, 0.55, 0.6] : [0.9, 0.5, 0.2], metal: 0, em: 1 })); }
  const cockpit = new THREE.Mesh(merge(cp), mat.clone()); (cockpit.material as THREE.ShaderMaterial).uniforms = { ...uniforms, uDetail: { value: 0 } }; cockpit.frustumCulled = false; cockpit.visible = false;
  return { group, cockpit, uniforms };
}

/** Streaks of dust that show direction and speed at any scale. */
export function makeDust(count = 700) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(count * 2 * 4);
  for (let i = 0; i < count; i++) {
    const p = [Math.random(), Math.random(), Math.random()];
    for (let k = 0; k < 2; k++) a.set([...p, k], (i * 2 + k) * 4);
  }
  g.setAttribute('aP', new THREE.BufferAttribute(a, 4)); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 6), 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uFlow: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector3(0, 0, -1) }, uLen: { value: 0 }, uA: { value: 0 }, uCol: { value: new THREE.Vector3(0.7, 0.8, 1) } },
    vertexShader: /* glsl */ `attribute vec4 aP; uniform vec3 uFlow, uDir; uniform float uLen, uA; varying float vA;
      void main() { vec3 p = (fract(aP.xyz - uFlow) - 0.5) * 60.0; float d = length(p);
        float along = dot(p, uDir), side = length(p - along * uDir);
        vA = uA * smoothstep(30.0, 16.0, d) * smoothstep(1.2, 4.0, side) * (1.0 - aP.w * 0.95) * (0.4 + 0.6 * fract(aP.x * 71.0));
        p += uDir * aP.w * uLen; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform vec3 uCol; varying float vA; void main() { gl_FragColor = vec4(uCol * vA, 0.0); }`,
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  });
  const lines = new THREE.LineSegments(g, mat); lines.frustumCulled = false;
  return { lines, mat };
}
