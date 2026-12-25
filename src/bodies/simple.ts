import * as THREE from 'three';
import { boxMaterial, boxMesh } from '../render/glsl';

/** What stands in for a body until its own shader is ready. */
export type Simple = 'ball' | 'star' | 'hole' | 'glow';
const MODE: Record<Simple, number> = { ball: 0, star: 1, hole: 2, glow: 3 };
const SIMPLE = /* glsl */ `
uniform vec3 uTint, uSun, uSunCol; uniform float uMode;
void main() {
  vec3 rd = normalize(vPos - uCam), ro = uCam; float b0 = dot(ro, rd), b = length(ro - b0 * rd), far = length(ro);
  if (b0 > 0.0 && far > 1.0) discard;
  if (uMode > 2.5) { float g = sat(1.0 - b * b); gl_FragColor = vec4(uTint * g * g * 0.22, 0.0); return; }
  float edge = sat((1.0 - b) / max(uPix * far, 1e-5) + 0.5); vec2 s = sphere(ro, rd, 1.0); vec3 n = normalize(ro + rd * (s.x < s.y ? max(s.x, 0.0) : -b0));
  vec3 col = uMode > 0.5 ? uTint * (0.5 + 0.9 * sat(-dot(n, rd))) : uTint * (uSunCol * smoothstep(-0.08, 1.0, dot(n, uSun)) * 0.55 + 0.006);
  if (uMode > 1.5) { gl_FragColor = vec4(vec3(1.0, 0.58, 0.28) * exp(-pow((b - 1.12) / 0.13, 2.0)) * 0.9, edge); return; }
  if (edge <= 0.0) discard;
  gl_FragColor = vec4(col * edge, edge);
}`;
export function makeSimple(): THREE.Mesh {
  const m = boxMaterial(SIMPLE, { uTint: { value: new THREE.Vector3(1, 1, 1) }, uSun: { value: new THREE.Vector3(1, 0, 0) }, uSunCol: { value: new THREE.Vector3(1, 1, 1) }, uMode: { value: 0 } });
  m.uniforms.uBound.value.setScalar(1.6);
  return boxMesh(m);
}
/** `rel`: centre relative to the camera, `r`: radius, both in the same unit. */
export function setSimple(o: THREE.Mesh, what: Simple, rel: readonly number[], r: number, tint: readonly number[], sun: readonly number[], sunCol: readonly number[]) {
  const u = (o.material as THREE.ShaderMaterial).uniforms, k = 1 / r;
  o.position.set(rel[0] * k, rel[1] * k, rel[2] * k); u.uCam.value.copy(o.position).negate();
  u.uMode.value = MODE[what]; u.uTint.value.set(tint[0], tint[1], tint[2]); u.uSun.value.set(sun[0], sun[1], sun[2]); u.uSunCol.value.set(sunCol[0], sunCol[1], sunCol[2]);
}
