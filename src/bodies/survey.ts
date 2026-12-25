import * as THREE from 'three';
import { boxMaterial, boxMesh } from '../render/glsl';

/** What is shown on a body that is being surveyed. Directions are in the axes of the body. */
export interface SurveyView { id: string; seen: Uint8Array; w: number; h: number; version: number; at: readonly number[]; reach: number; /** The find, once it has been flown over. */ find: readonly number[] | null; /** 0..1: fades away after the verdict. */ on: number }

const SURVEY = /* glsl */ `
uniform sampler2D uSeen; uniform mat3 uRot; uniform vec3 uAt, uFind, uSun; uniform float uReach, uOn, uFound;
float lines(float x, float w) { float d = abs(fract(x - 0.5) - 0.5) / max(fwidth(x), 1e-6); return 1.0 - smoothstep(w, w + 1.0, d); }
void main() {
  vec3 rd = normalize(vPos - uCam); vec2 s = sphere(uCam, rd, 1.004); if (s.x > s.y || s.x < 0.0) discard;
  vec3 n = normalize(uCam + rd * s.x), p = normalize(uRot * n); float face = sat(-dot(n, rd)), lon = atan(p.x, p.z), lat = asin(clamp(p.y, -1.0, 1.0));
  float seen = smoothstep(0.25, 0.75, textureLod(uSeen, vec2(lon / (2.0 * PI) + 0.5, lat / PI + 0.5), 0.0).r), edge = 4.0 * seen * (1.0 - seen);
  // A net of parallels and meridians on what has been seen.
  float net = max(lines(lat * 18.0 / PI, 0.4), lines(p.y * p.y > 0.97 ? 0.5 : lon * 18.0 / PI, 0.4));
  float a = acos(clamp(dot(p, uAt), -1.0, 1.0)), px = max(fwidth(a), 1e-5), rim = 1.0 - smoothstep(0.8, 2.2, abs(a - uReach) / px), in0 = step(a, uReach);
  float wave = exp(-pow((a / uReach - fract(uTime * 0.5)) * 9.0, 2.0)) * in0;
  // By day the net has to stand out against a bright surface, at night a trace of it is enough. What has not been seen yet lies under a thin veil.
  float day = smoothstep(-0.1, 0.35, dot(n, uSun)), k = mix(1.0, 3.2, day);
  vec3 mint = vec3(0.32, 0.95, 0.66), col = mint * (seen * (0.006 + 0.045 * net) * k + edge * 0.05 * k + rim * 0.55 + wave * 0.03 * k);
  if (uFound > 0.5) { float f = acos(clamp(dot(p, uFind), -1.0, 1.0)), r = 0.05 + 0.16 * fract(uTime * 0.7), w = max(fwidth(f), 1e-5); col += vec3(1.0, 0.62, 0.25) * ((1.0 - smoothstep(0.8, 2.6, abs(f - r) / w)) * (1.0 - fract(uTime * 0.7)) * 1.6 + exp(-f * f * 900.0) * 1.8); }
  float a1 = uOn * smoothstep(0.0, 0.22, face); gl_FragColor = vec4(col * a1, 0.34 * (1.0 - seen) * a1);
}`;

/** A net that grows over the surface under the ship. */
export function makeSurvey() {
  const mat = boxMaterial(SURVEY, { uSeen: { value: null }, uRot: { value: new THREE.Matrix3() }, uAt: { value: new THREE.Vector3() }, uFind: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3(1, 0, 0) }, uReach: { value: 0.5 }, uOn: { value: 0 }, uFound: { value: 0 } });
  mat.uniforms.uBound.value.setScalar(1.02); const mesh = boxMesh(mat); let tex: THREE.DataTexture | null = null, version = -1, data: Uint8Array | null = null;
  return {
    mesh, mat,
    set(v: SurveyView) {
      const u = mat.uniforms; if (!tex || data !== v.seen) { tex?.dispose(); data = v.seen; tex = new THREE.DataTexture(v.seen as Uint8Array<ArrayBuffer>, v.w, v.h, THREE.RedFormat, THREE.UnsignedByteType); tex.wrapS = THREE.RepeatWrapping; tex.minFilter = tex.magFilter = THREE.LinearFilter; version = -1; u.uSeen.value = tex; }
      if (version !== v.version) { version = v.version; tex.needsUpdate = true; }
      u.uAt.value.set(v.at[0], v.at[1], v.at[2]); u.uReach.value = v.reach; u.uOn.value = v.on; u.uFound.value = v.find ? 1 : 0; if (v.find) u.uFind.value.set(v.find[0], v.find[1], v.find[2]);
    },
    dispose() { tex?.dispose(); mat.dispose(); },
  };
}
