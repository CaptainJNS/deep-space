import * as THREE from 'three';
import { COMMON, SHARED } from './glsl';
import { sameLook, type ShipLook } from '../ships/look';
import { merge } from './kit';
import { coatsOf, LIVERY, liveryUniforms } from './livery';
import { mountDetails } from './models/details';
import { buildShip } from './ships';

/** Ship length in km. The model uses one unit per ship length. */
export const SHIP_KM = 0.06;
/** Places for engines in the shader. Every model fills what it needs and leaves the rest cold, so that all ships share one program and nothing is compiled when they change. */
const ENGINES = 8;

const VERT = /* glsl */ `attribute vec3 color; attribute vec4 aK; varying vec3 vN, vC, vL, vW, vO; varying vec4 vK;
void main() { vC = color; vK = aK; vL = position; vO = normal; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FRAG = COMMON + /* glsl */ `
uniform vec3 uSun, uSunCol, uFill, uFillDir, uSkyCol; uniform float uPower; uniform vec4 uEng[${ENGINES}]; varying vec3 vN, vC, vL, vW, vO; varying vec4 vK;
${LIVERY}
void main() {
  vec3 n = normalize(vN), v = normalize(-vW); if (dot(n, v) < 0.0) n = -n;
  vec3 col = vC; float metal = vK.x, rough = vK.z, wear = vK.w > 1.5 ? 0.0 : vK.w, role = floor(vK.x * 0.5 + 0.01); metal = max(metal - 2.0 * role, 0.0);
  if (vK.y < 0.5) {
    float foot = length(vW) * uPix;
    if (uCoat.w > 0.0 && role > 0.5) livery(col, metal, rough, role, vL, vO, foot);
    if (uAge.x > 0.0 && (role > 0.5 || vK.w < 1.5)) {
      // Neglect: long scratches along the way of flight and more of everything that wear brings
      wear = min(1.25, wear + uAge.x * (role > 0.5 ? 1.0 : 0.5)); float scratch = smoothstep(0.42, 0.60, nz(vL * vec3(150.0, 150.0, 9.0)).x) * smoothstep(-0.1, 0.4, nz(vL * 11.0 + 5.0).x); col = mix(col, col * 0.5 + 0.13, scratch * uAge.x * 0.7); rough += 0.15 * uAge.x;
    }
    if (vK.w < 1.5) {
      // Plating, projected along the dominant axis of the surface
      vec3 a = abs(vO); vec2 p = a.x > a.y && a.x > a.z ? vL.zy : a.y > a.z ? vL.zx : vL.xy;
      vec2 q = p * vec2(16.0, 30.0); q.x += 0.5 * mod(floor(q.y), 2.0); vec2 c = floor(q), f = abs(fract(q) - 0.5);
      float rnd = hash13(vec3(c, dot(step(a.yzx, a), vec3(1.0, 2.0, 4.0)))), fade = 1.0 - smoothstep(0.15, 0.7, foot * 40.0);
      float line = max(smoothstep(0.47, 0.49, f.x), smoothstep(0.455, 0.485, f.y)) * fade;
      vec2 q2 = p * vec2(70.0, 110.0), f2 = abs(fract(q2) - 0.5); float small = step(0.86, hash13(vec3(floor(q2), 7.0))) * step(max(f2.x, f2.y), 0.40) * (1.0 - smoothstep(0.08, 0.3, foot * 100.0));
      col *= 0.90 + 0.18 * rnd; col *= 1.0 - 0.5 * line - 0.28 * small; rough += 0.16 * (rnd - 0.5);
      // Soot toward the engines
      col *= 1.0 - 0.30 * sat(0.35 + nz(vL * vec3(9.0, 9.0, 3.0)).x) * smoothstep(0.05, 0.45, vL.z);
    }
    if (wear > 0.01) {
      float g = nz(vL * 15.0).x + 0.6 * nz(vL * 47.0).x + 0.35 * nz(vL * 140.0).x, chips = smoothstep(0.50, 0.66, g) * wear, dirt = sat(0.2 + nz(vL * vec3(22.0, 7.0, 9.0) + 3.0).x * 0.9) * wear;
      col = mix(col * (1.0 - 0.55 * dirt), vec3(0.34, 0.33, 0.32), chips); col = mix(col, vec3(0.20, 0.085, 0.03), smoothstep(0.40, 0.52, g) * (1.0 - chips) * wear * 0.75); metal = mix(metal, 0.85, chips); rough = mix(rough + 0.12 * dirt, 0.38, chips);
    }
  }
  rough = clamp(rough, 0.06, 1.0);
  vec3 f0 = mix(vec3(0.04), col, metal), dif = col * (1.0 - metal), l = uSun, h = normalize(l + v);
  float nl = sat(dot(n, l)), nv = sat(dot(n, v)) + 1e-3, nh = sat(dot(n, h)), a = rough * rough, a2 = a * a;
  float D = a2 / (PI * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0)), k = a * 0.5, G = 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k));
  vec3 F = f0 + (1.0 - f0) * pow(1.0 - sat(dot(h, v)), 5.0);
  vec3 c = (dif * 0.5 + min(D * G, 40.0) * F) * uSunCol * nl;
  vec3 Fv = f0 + (1.0 - f0) * pow(1.0 - nv, 5.0), r = reflect(-v, n);
  // Reflection of the star's glow, the nearest planet and the sky keeps the shaded side readable.
  c += Fv * uSunCol * pow(sat(dot(r, l)), mix(60.0, 3.0, rough)) * 0.35;
  c += dif * uFill * sat(dot(n, uFillDir) * 0.6 + 0.4) + Fv * uFill * smoothstep(-0.3, 0.8, dot(r, uFillDir)) * 0.8 + (dif * 0.6 + Fv * (0.7 + 0.5 * r.y)) * uSkyCol;
  // The fire inside lights the walls of the nozzles and whatever is near them.
  float fire = 0.0; for (int i = 0; i < ${ENGINES}; i++) { vec3 d = vL - uEng[i].xyz + vec3(0.0, 0.0, uEng[i].w * 0.5); float r2 = uEng[i].w * uEng[i].w, w = r2 / (dot(d, d) + r2 * 0.25); fire += w * w; }
  c += (col * 0.7 + 0.10) * lit(vec3(0.30, 0.55, 1.0)) * fire * (0.03 + 0.85 * uPower);
  if (vK.y > 3.5) c = vC * (0.15 + 7.0 * smoothstep(0.93, 1.0, sin(uTime * 2.6)));
  else if (vK.y > 2.5) c = lit(vC) * (1.1 + 0.8 * uPower + 0.45 * sin(vL.z * 26.0 - uTime * 3.2));
  else if (vK.y > 1.5) {
    // A white-hot core, a darker plate around it and a thin blue ring along the wall. Cold engines only glimmer.
    float t = sat((vK.y - 2.0) / 0.4), flick = 0.93 + 0.07 * sin(uTime * 31.0 + vL.x * 60.0) * sin(uTime * 17.3 + vL.y * 45.0), swirl = 0.8 + 0.4 * nz(vec3(vL.xy * 90.0, uTime * 1.7)).x;
    float core = exp(-t * t * mix(16.0, 5.0, uPower)), ring = exp(-pow((t - 0.80) / 0.10, 2.0));
    c = lit(vC * vC * vec3(0.25, 0.5, 1.0)) * (0.10 + 1.7 * uPower) * (1.0 - 0.6 * t) * swirl + lit(vC) * ring * (0.16 + 1.9 * uPower) + vec3(1.0, 0.93, 0.86) * core * (0.5 + 8.5 * uPower) * flick;
  }
  else if (vK.y > 0.5) c = (role > 0.5 ? lit(vC) : vC) * 1.9;
  gl_FragColor = vec4(c, 1.0);
}`;
const PLUME = COMMON + /* glsl */ `uniform float uPower, uWarp; uniform vec4 uTint; varying vec3 vL, vW; varying vec3 vN;
void main() {
  // On the outline of the flame the smoothed edges ask for points far outside of it, and an exponent turns them into sparks.
  float z = sat(vL.z); vec3 v = normalize(-vW); float f = pow(sat(abs(dot(normalize(vN), v))), 2.2);
  float n = 0.75 + 0.4 * nz(vec3(vL.xy * 30.0, z * 6.0 - uTime * 9.0)).x;
  float a = f * exp(-z * mix(5.5, 2.2, uWarp)) * smoothstep(1.0, 0.6, z) * n;
  gl_FragColor = vec4(mix(mix(vec3(0.22, 0.48, 1.0), uTint.rgb, uTint.w), mix(vec3(0.75, 0.86, 1.0), 0.45 + 0.55 * uTint.rgb, uTint.w), exp(-z * 14.0)) * a * uPower * 2.4, 0.0);
}`;
const PUFF = COMMON + /* glsl */ `uniform float uPuff; varying vec3 vL, vW, vN;
void main() {
  float x = sat(vL.x); vec3 v = normalize(-vW); float f = pow(sat(abs(dot(normalize(vN), v))), 1.6), n = 0.55 + 0.8 * nz(vec3(x * 5.0 - uTime * 12.0, vL.yz * 60.0)).x;
  gl_FragColor = vec4(vec3(0.80, 0.90, 1.0) * f * exp(-x * 3.4) * smoothstep(1.0, 0.5, x) * max(n, 0.0) * uPuff * 1.5, 0.0);
}`;

const SMOKE = 20, SPARKS = 16;
/** Smoke and sparks of a damaged hull. They depend only on the time and the damage, nothing is remembered about them. */
const WOUND_VERT = /* glsl */ `attribute vec3 aQ; uniform float uHurt, uTime, uPower; uniform vec3 uSpot[3]; varying vec2 vC; varying vec4 vS;
float h(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
  float i = aQ.z, spark = step(${SMOKE}.0 - 0.5, i), s = uTime / mix(1.9 + 1.5 * h(i), 0.45 + 0.5 * h(i + 7.0), spark) + h(i + 3.0) * 9.0, no = floor(s), age = s - no, r = i * 17.0 + mod(no, 97.0);
  vec3 d = vec3(h(r + 1.0), h(r + 2.0), h(r + 3.0)) * 2.0 - 1.0, p = uSpot[int(mod(i + (spark > 0.5 ? no : 0.0), 3.0))];
  p += spark > 0.5 ? (d + vec3(0.0, 0.5, 0.6 * uPower)) * 0.26 * age : d * 0.012 + vec3(d.x * 0.13, 0.12 + 0.08 * d.y, 0.16 + 0.62 * uPower) * age;
  float on = step(h(r + 5.0), spark > 0.5 ? uHurt * 1.1 : 0.45 + uHurt), size = spark > 0.5 ? 0.0065 : 0.026 + 0.15 * age; p.y += 0.02;
  vC = aQ.xy; vS = vec4(age, spark, h(r + 9.0) * 40.0, on * uHurt); vec4 v = modelViewMatrix * vec4(p, 1.0); v.xy += aQ.xy * size * on; gl_Position = projectionMatrix * v;
}`;
const WOUND = COMMON + /* glsl */ `uniform vec3 uSunCol, uFill; varying vec2 vC; varying vec4 vS;
void main() {
  float r = dot(vC, vC), a = sat(1.0 - r);
  if (vS.y > 0.5) { gl_FragColor = vec4(vec3(1.0, 0.45, 0.12) * a * a * 5.0 * pow(1.0 - vS.x, 2.0) * step(0.01, vS.w), 0.0); return; }
  float n = 0.55 + 0.75 * nz(vec3(vC * 1.6 + vS.z, vS.x * 2.5)).x, k = sat(a * 1.5 * max(n, 0.0)) * smoothstep(0.0, 0.12, vS.x) * pow(1.0 - vS.x, 1.3) * (0.55 + 0.45 * vS.w) * step(0.01, vS.w);
  // Young smoke is lit by the fire under it.
  gl_FragColor = vec4((vec3(0.05) + 0.11 * uSunCol * (0.7 + 0.3 * vC.y) + 0.25 * uFill + vec3(1.6, 0.5, 0.09) * exp(-vS.x * 9.0)) * k, k * 0.9);
}`;

/** The ship with its flames. Units: ship lengths. */
export function makeShip(look: ShipLook) {
  const model = buildShip(look.type, look.model), livery = look.livery ?? null, coats = livery && coatsOf(model.geometry), paint = liveryUniforms(livery, model, coats);
  if (livery && coats) { const extra = mountDetails(livery.details, model.places.spots ?? [], coats); if (extra.length) model.geometry = merge([model.geometry, ...extra]); }
  const uniforms = {
    ...SHARED, uSun: { value: new THREE.Vector3(1, 0, 0) }, uSunCol: { value: new THREE.Vector3(1, 1, 1) }, uFill: { value: new THREE.Vector3() },
    uFillDir: { value: new THREE.Vector3(0, -1, 0) }, uSkyCol: { value: new THREE.Vector3(0.012, 0.014, 0.02) }, uPower: { value: 0 }, uWarp: { value: 0 }, uEng: { value: Array.from({ length: ENGINES }, (_, i) => { const e = model.engines[i]; return e ? new THREE.Vector4(...e) : new THREE.Vector4(0, 0, 1000, 0); }) }, ...paint.uniforms,
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide }), mats: THREE.Material[] = [mat], geos: THREE.BufferGeometry[] = [model.geometry];
  const group = new THREE.Group();
  const hull = new THREE.Mesh(model.geometry, mat); hull.frustumCulled = false; group.add(hull);
  // Moving parts are drawn with the same material: they turn around a point of their axle.
  const spins = (model.spin ?? []).map((s) => { const mesh = new THREE.Mesh(s.geometry, mat); mesh.frustumCulled = false; group.add(mesh); geos.push(s.geometry); return { mesh, at: new THREE.Vector3(...s.at), axis: new THREE.Vector3(...s.axis).normalize(), speed: s.speed }; });
  const glow = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const;
  const pm = new THREE.ShaderMaterial({
    uniforms, fragmentShader: PLUME, ...glow,
    vertexShader: `varying vec3 vL, vN, vW; uniform float uWarp, uPower; void main() { vL = position; vec3 p = position; p.z *= 0.35 + 0.75 * uPower + 1.6 * uWarp; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  });
  mats.push(pm);
  for (const [x, y, z, r] of model.engines) {
    const g = new THREE.CylinderGeometry(r * 0.15, r, 1, 24, 12, true); g.rotateX(Math.PI / 2); g.translate(0, 0, 0.5); geos.push(g);
    const m = new THREE.Mesh(g, pm); m.position.set(x, y, z); m.scale.set(1, 1, 0.22 + r * 11); m.frustumCulled = false; m.renderOrder = 5; group.add(m);
  }
  // Side thrusters: a cone of gas on each side
  const cone = new THREE.CylinderGeometry(0.32, 0.045, 1, 18, 8, true); cone.rotateZ(-Math.PI / 2); cone.translate(0.5, 0, 0); geos.push(cone);
  const sides = [-1, 1].map((s) => {
    const u = { value: 0 }, m = new THREE.ShaderMaterial({ uniforms: { ...uniforms, uPuff: u }, fragmentShader: PUFF, ...glow, vertexShader: 'varying vec3 vL, vN, vW; void main() { vL = position; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }' });
    mats.push(m);
    const list = model.puffs.map(([x, y, z]) => { const j = new THREE.Mesh(cone, m); j.position.set(s * x, y, z); j.scale.set(s * 0.16, 0.10, 0.10); j.frustumCulled = false; j.renderOrder = 6; group.add(j); return j; });
    return { u, list };
  });
  model.geometry.computeBoundingBox();
  // Three places where the hull breaks: on its upper side, along its length.
  const spots = [0.3, 0.52, 0.74].map((k) => { const p = model.geometry.getAttribute('position'), { min, max } = model.geometry.boundingBox!, z = min.z + (max.z - min.z) * k; let best = Infinity, at = 0; for (let i = 0; i < p.count; i++) { const e = Math.abs(p.getZ(i) - z) * 4 + Math.abs(p.getX(i)) * 0.8 - p.getY(i) * 0.25; if (e < best) { best = e; at = i; } } return new THREE.Vector3(p.getX(at), p.getY(at), p.getZ(at)); });
  const wq = new THREE.BufferGeometry(), wa: number[] = [], wi: number[] = []; for (let i = 0; i < SMOKE + SPARKS; i++) { wa.push(-1, -1, i, 1, -1, i, 1, 1, i, -1, 1, i); wi.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); }
  wq.setAttribute('aQ', new THREE.Float32BufferAttribute(wa, 3)); wq.setAttribute('position', new THREE.Float32BufferAttribute(wa, 3)); wq.setIndex(wi); geos.push(wq);
  const hurt = { value: 0 }, wm = new THREE.ShaderMaterial({ uniforms: { ...uniforms, uHurt: hurt, uSpot: { value: spots } }, vertexShader: WOUND_VERT, fragmentShader: WOUND, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const wounds = new THREE.Mesh(wq, wm); wounds.frustumCulled = false; wounds.renderOrder = 7; wounds.visible = false; mats.push(wm); group.add(wounds);
  const b = model.geometry.boundingBox!, hullBox: number[][] = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z]);
  // Whatever turns can be anywhere around its axle.
  for (const s of model.spin ?? []) {
    const at = new THREE.Vector3(...s.at), axis = new THREE.Vector3(...s.axis).normalize(), p = new THREE.Vector3(), pos = s.geometry.getAttribute('position'); let r = 0, lo = Infinity, hi = -Infinity;
    for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i).sub(at); const h = p.dot(axis); lo = Math.min(lo, h); hi = Math.max(hi, h); r = Math.max(r, p.addScaledVector(axis, -h).length()); }
    const x = new THREE.Vector3(1, 0, 0); if (Math.abs(axis.x) > 0.8) x.set(0, 1, 0); x.cross(axis).normalize(); const y = new THREE.Vector3().crossVectors(axis, x);
    for (let i = 0; i < 8; i++) hullBox.push(at.clone().addScaledVector(axis, i & 4 ? hi : lo).addScaledVector(x, i & 1 ? r : -r).addScaledVector(y, i & 2 ? r : -r).toArray());
  }
  return {
    look, group, uniforms, wounds, places: model.places, is: (other: ShipLook) => sameLook(look, other),
    /** Points around everything that is drawn: hull, flames, jets and, when they are up, shields. */
    reach(warp: number, shield: readonly number[] | null): number[][] {
      const out = [...hullBox];
      for (const [x, y, z, r] of model.engines) { const far = z + (0.22 + r * 11) * (0.35 + 0.75 * uniforms.uPower.value + 1.6 * warp); for (const s of [-1, 1]) out.push([x + s * r, y + s * r, far], [x - s * r, y + s * r, z]); }
      if (sides.some((s) => s.u.value > 0.01)) for (const [x, y, z] of model.puffs) for (const s of [-1, 1]) out.push([s * (x + 0.16), y + 0.04, z], [s * (x + 0.16), y - 0.04, z]);
      if (wounds.visible) for (const s of spots) for (const x of [-0.2, 0.2]) out.push([s.x + x, s.y - 0.1, s.z - 0.12], [s.x + x, s.y + 0.26, s.z + 0.28 + 0.7 * uniforms.uPower.value]);
      if (shield) for (let i = 0; i < 8; i++) out.push([(i & 1 ? 1 : -1) * shield[0], (i & 2 ? 1 : -1) * shield[1], (i & 4 ? 1 : -1) * shield[2]]);
      return out;
    },
    /** Turns the moving parts. */
    update(time: number) { for (const s of spins) { s.mesh.quaternion.setFromAxisAngle(s.axis, (time * s.speed) % (Math.PI * 2)); s.mesh.position.copy(s.at).applyQuaternion(s.mesh.quaternion).negate().add(s.at); } },
    /** 0 whole .. 1 falling apart. */
    damage(k: number) { hurt.value = k; },
    puffs(left: number, right: number) { [left, right].forEach((v, i) => { sides[i].u.value = v; sides[i].list.forEach((m) => { m.visible = v > 0.01; }); }); },
    dispose() { mats.forEach((m) => m.dispose()); geos.forEach((g) => g.dispose()); paint.signs?.dispose(); },
  };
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
