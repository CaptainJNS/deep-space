import * as THREE from 'three';

/** Shared uniforms: the same objects are referenced by every material. */
export const SHARED = {
  uNoise: { value: null as THREE.Data3DTexture | null },
  uTime: { value: 0 },
  /** Angular size of one pixel, radians. */
  uPix: { value: 0.001 },
  /** Shift of the samples along a ray, 0..1: pictures that are drawn several times and averaged. */
  uShift: { value: 0 },
};

export const COMMON = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler3D;
uniform sampler3D uNoise;
uniform float uTime;
uniform float uPix;
uniform float uShift;
#define PI 3.14159265
#define sat(x) clamp(x, 0.0, 1.0)
// Two octaves of tiling noise in x (about -1..1) and its gradient in yzw. One lattice cell per unit.
vec4 nz(vec3 p) { return texture(uNoise, p * 0.125); }
float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
// Interleaved gradient noise: hides banding of coarse ray marching.
float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))) + uShift); }
// Ray and sphere at the origin: distances to both intersections, x > y when missed. Stable for far cameras.
vec2 sphere(vec3 ro, vec3 rd, float r) {
  float b = dot(ro, rd);
  vec3 q = ro - b * rd;
  float h = r * r - dot(q, q);
  if (h < 0.0) return vec2(1.0, -1.0);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}
vec3 dirOf(float a, float b) { float z = a * 2.0 - 1.0, f = b * 6.2831853, r = sqrt(max(1.0 - z * z, 0.0)); return vec3(r * cos(f), z, r * sin(f)); }
// Repeating events at random places: xyz is the place, w runs 0..1 over the lifetime. A new place every time.
vec4 event(float i, float period, vec3 seed) { float t = uTime / period + i * 0.377 + seed.x, k = floor(t); return vec4(dirOf(hash13(vec3(k, i, seed.y)), hash13(vec3(i + 7.0, k, seed.z))), t - k); }
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
vec3 blackbody(float t) {
  float k = clamp(t, 800.0, 40000.0) / 100.0;
  vec3 c;
  c.r = k <= 66.0 ? 1.0 : sat(1.292936 * pow(k - 60.0, -0.1332047));
  c.g = k <= 66.0 ? sat(0.3900816 * log(k) - 0.6318414) : sat(1.1298909 * pow(k - 60.0, -0.0755148));
  c.b = k >= 66.0 ? 1.0 : (k <= 19.0 ? 0.0 : sat(0.5432068 * log(k - 10.0) - 1.1962541));
  return pow(c, vec3(2.4));
}
`;

/** Bodies are drawn as boxes around the camera-relative origin; the shape itself is computed per pixel. */
const BOX_VERT = /* glsl */ `
uniform vec3 uBound;
uniform vec3 uCentre;
varying vec3 vPos;
void main() {
  vPos = uCentre + position * uBound;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vPos, 1.0);
  gl_Position.z = 0.0; // no clipping by near and far planes; order is decided by the CPU
}`;
const BOX = new THREE.BoxGeometry(2, 2, 2); BOX.userData.shared = true;

type U = Record<string, THREE.IUniform>;
export function boxMaterial(frag: string, uniforms: U, defines: Record<string, unknown> = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: BOX_VERT,
    fragmentShader: COMMON + 'uniform vec3 uCam;\nvarying vec3 vPos;\n' + frag,
    uniforms: { ...SHARED, uCam: { value: new THREE.Vector3() }, uBound: { value: new THREE.Vector3(1, 1, 1) }, uCentre: { value: new THREE.Vector3() }, ...uniforms },
    defines, side: THREE.BackSide, depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
    premultipliedAlpha: true,
  });
}
export function boxMesh(mat: THREE.ShaderMaterial): THREE.Mesh {
  const m = new THREE.Mesh(BOX, mat);
  m.frustumCulled = false;
  return m;
}

const QUAD = new THREE.BufferGeometry(); QUAD.userData.shared = true;
QUAD.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
export const QUAD_VERT = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
export function quadMesh(mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(QUAD, mat);
  m.frustumCulled = false;
  return m;
}
export function quadMaterial(frag: string, uniforms: U, blending: 'none' | 'over' | 'add' = 'none', defines: Record<string, unknown> = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: QUAD_VERT, fragmentShader: COMMON + 'varying vec2 vUv;\n' + frag, uniforms: { ...SHARED, ...uniforms }, defines,
    depthTest: false, depthWrite: false, transparent: blending !== 'none',
    ...(blending === 'none' ? { blending: THREE.NoBlending } : {
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: blending === 'add' ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor, premultipliedAlpha: true,
    }),
  });
}
