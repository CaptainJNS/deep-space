import * as THREE from 'three';
import { quadMaterial, quadMesh } from './glsl';

const LEVELS = 6;
/** The ship is drawn apart from everything else and laid over the picture here. */
const SHIP = /* glsl */ `uniform sampler2D uShip; uniform vec4 uShipRect; uniform float uShipOn;
  vec4 ship(vec2 uv) { vec2 q = (uv - uShipRect.xy) / uShipRect.zw; return uShipOn < 0.5 || q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0 ? vec4(0.0) : texture2D(uShip, q); }
`;
/** Bloom, warp blur, tone mapping. */
export class Post {
  private scene = new THREE.Scene();
  private cam = new THREE.Camera();
  private quad = quadMesh(new THREE.MeshBasicMaterial());
  private chain: THREE.WebGLRenderTarget[] = [];
  private down: THREE.ShaderMaterial; private up: THREE.ShaderMaterial;
  readonly final: THREE.ShaderMaterial;
  readonly ship = { uShip: { value: null as THREE.Texture | null }, uShipRect: { value: new THREE.Vector4(0, 0, 1, 1) }, uShipOn: { value: 0 } };
  set bloom(v: number) { this.final.uniforms.uGlow.value = v; }
  constructor(private gl: THREE.WebGLRenderer) {
    this.scene.add(this.quad);
    for (let i = 0; i < LEVELS; i++) this.chain.push(new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.down = quadMaterial(SHIP + /* glsl */ `uniform sampler2D uSrc; uniform vec2 uTx; uniform float uFirst;
      vec3 s(vec2 o) { vec3 c = texture2D(uSrc, vUv + o * uTx).rgb; if (uFirst > 0.5) { vec4 h = ship(vUv + o * uTx); c = c * (1.0 - h.a) + h.rgb; } c = min(max(c, 0.0), vec3(24.0)); return uFirst > 0.5 ? c / (1.0 + max(c.r, max(c.g, c.b)) * 0.25) : c; }
      void main() { vec3 c = s(vec2(0.0)) * 0.125 + (s(vec2(-1.0, -1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0)) + s(vec2(1.0))) * 0.125
        + (s(vec2(-2.0, 0.0)) + s(vec2(2.0, 0.0)) + s(vec2(0.0, -2.0)) + s(vec2(0.0, 2.0))) * 0.0625 + (s(vec2(-2.0, -2.0)) + s(vec2(2.0, -2.0)) + s(vec2(-2.0, 2.0)) + s(vec2(2.0))) * 0.03125;
        gl_FragColor = vec4(c, 1.0); }`, { uSrc: { value: null }, uTx: { value: new THREE.Vector2() }, uFirst: { value: 0 }, ...this.ship });
    this.up = quadMaterial(/* glsl */ `uniform sampler2D uSrc; uniform vec2 uTx; uniform float uW; vec3 s(float x, float y) { return texture2D(uSrc, vUv + vec2(x, y) * uTx).rgb; }
      void main() { gl_FragColor = vec4((s(0.,0.) * 4. + (s(-1.,0.) + s(1.,0.) + s(0.,-1.) + s(0.,1.)) * 2. + s(-1.,-1.) + s(1.,-1.) + s(-1.,1.) + s(1.,1.)) / 16.0 * uW, 1.0); }`,
      { uSrc: { value: null }, uTx: { value: new THREE.Vector2() }, uW: { value: 1 } }, 'add');
    this.final = quadMaterial(SHIP + /* glsl */ `
      uniform sampler2D uSrc, uBloom; uniform float uWarp, uExposure, uFade, uAspect, uGrain, uGlow; uniform vec2 uFocus; uniform vec3 uFadeCol;
      vec3 aces(vec3 x) { x *= 0.72; return sat((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)); }
      void main() {
        vec2 d = vUv - uFocus; float r = length(d * vec2(uAspect, 1.0)); vec3 c;
        if (uWarp > 0.01) {
          // Light stretches away from the direction of travel.
          c = vec3(0.0); float w = 0.0, j = dither(gl_FragCoord.xy), k = uWarp * 0.16 * smoothstep(0.05, 0.7, r);
          for (int i = 0; i < 10; i++) { float t = (float(i) + j) / 10.0; vec2 u = vUv - d * k * t; float q = 1.0 - 0.6 * t;
            c += vec3(texture2D(uSrc, u - d * k * 0.10).r, texture2D(uSrc, u).g, texture2D(uSrc, u + d * k * 0.10).b) * q; w += q; }
          c /= w;
        } else c = texture2D(uSrc, vUv).rgb;
        vec4 h = ship(vUv); c = min(max(c, 0.0), vec3(60.0)) * (1.0 - h.a) + min(max(h.rgb, 0.0), vec3(60.0));
        vec3 b = texture2D(uBloom, vUv).rgb;
        c = c + b * 0.085 * uGlow;
        c *= uExposure;
        c = mix(c, c * vec3(0.86, 0.95, 1.18), uWarp * smoothstep(0.1, 0.9, r) * 0.7);
        c *= 1.0 - 0.30 * smoothstep(0.45, 1.15, r);
        c = aces(c);
        c = mix(c, uFadeCol, uFade);
        c = pow(c, vec3(1.0 / 2.2));
        c += (dither(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * (uGrain + 1.0 / 255.0);
        gl_FragColor = vec4(c, 1.0);
      }`, { uSrc: { value: null }, uBloom: { value: this.chain[0].texture }, uWarp: { value: 0 }, uExposure: { value: 1 }, uFade: { value: 0 }, uFadeCol: { value: new THREE.Vector3() }, uAspect: { value: 1 }, uFocus: { value: new THREE.Vector2(0.5, 0.5) }, uGrain: { value: 0.02 }, uGlow: { value: 1 }, ...this.ship });
  }
  get materials() { return { down: this.down, up: this.up, final: this.final }; }
  /** Pixels of all levels of the glow. */
  get pixels() { return this.chain.reduce((a, t) => a + t.width * t.height, 0); }
  resize(w: number, h: number) {
    this.chain.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    this.final.uniforms.uAspect.value = w / h;
  }
  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.gl.setRenderTarget(to); this.gl.render(this.scene, this.cam); }
  render(src: THREE.WebGLRenderTarget) {
    let from: THREE.WebGLRenderTarget = src;
    this.chain.forEach((t, i) => {
      this.down.uniforms.uSrc.value = from.texture; this.down.uniforms.uTx.value.set(1 / from.width, 1 / from.height); this.down.uniforms.uFirst.value = i === 0 ? 1 : 0;
      this.pass(this.down, t); from = t;
    });
    for (let i = LEVELS - 1; i > 0; i--) {
      this.up.uniforms.uSrc.value = this.chain[i].texture; this.up.uniforms.uTx.value.set(1 / this.chain[i].width, 1 / this.chain[i].height); this.up.uniforms.uW.value = 0.95;
      this.pass(this.up, this.chain[i - 1]);
    }
    this.final.uniforms.uSrc.value = src.texture;
    this.pass(this.final, null);
  }
}
export const TUNNEL_FRAG = /* glsl */ `
uniform mat4 uInvView; uniform vec2 uTan; uniform float uP, uSeen; uniform vec3 uAxis;
void main() {
  vec3 rd = normalize(mat3(uInvView) * vec3((vUv * 2.0 - 1.0) * uTan, -1.0));
  vec3 z = uAxis, x = normalize(cross(z, abs(z.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), y = cross(z, x);
  float s = uTime; // the tunnel bends slowly
  vec3 l = vec3(dot(rd, x), dot(rd, y), dot(rd, z));
  float c = max(length(l.xy), 1e-4), depth = l.z / c;
  vec2 bend = vec2(sin(s * 0.55 + depth * 0.10), cos(s * 0.43 + depth * 0.13)) * 0.10 * smoothstep(0.0, 8.0, depth);
  vec2 q = l.xy / max(l.z, 0.05) - bend; float r = length(q), a = atan(q.y, q.x);
  float d = l.z > 0.0 ? 1.0 / max(r, 0.015) : depth;
  float travel = d * 1.1 + s * 3.2, tw = a + d * 0.12 + s * 0.15;
  vec3 pc = vec3(cos(tw) * 1.6, sin(tw) * 1.6, travel * 0.35);
  vec4 n1 = nz(pc), n2 = nz(pc * vec3(2.5, 2.5, 1.0) + n1.yzw * 0.25), n3 = nz(pc * vec3(6.0, 6.0, 1.6) + n2.yzw * 0.2);
  float fil = pow(sat(1.0 - abs(n1.x + n2.x * 0.5) * 1.8), 5.0) + 0.5 * pow(sat(1.0 - abs(n2.x + n3.x * 0.5) * 2.0), 6.0);
  vec3 col = mix(vec3(0.05, 0.12, 0.30), vec3(0.75, 0.42, 0.22), sat(0.5 + n1.x)) * (0.10 + 0.25 * sat(n2.x)) + mix(vec3(0.35, 0.7, 1.0), vec3(1.0, 0.75, 0.45), sat(0.5 + n2.x)) * fil * 1.2;
  col = pow(col, vec3(1.7)) * exp(-d * 0.05) * (0.12 + 0.30 * smoothstep(-1.0, 1.5, l.z / c + 1.0));
  // The far side opens up toward the end.
  float open = 0.035 + 0.55 * pow(smoothstep(0.35, 1.0, uP), 3.0) + 4.0 * pow(smoothstep(0.93, 1.0, uP), 2.0);
  // What is behind the walls is already drawn; m is how much of it is seen. At the very end the walls dissolve on all sides.
  float last = smoothstep(0.88, 1.0, uP), m = max((l.z > 0.0 ? smoothstep(open * 1.12, open * 0.92, r) : 0.0) * uSeen, last);
  vec3 rim = vec3(0.7, 0.85, 1.0) * exp(-abs(r - open) / (0.012 + open * 0.05)) * step(0.0, l.z) * 0.35 + vec3(0.8, 0.9, 1.0) * exp(-uP * 40.0) * 2.0;
  gl_FragColor = vec4(col * (1.0 - m) + rim * (1.0 - last), 1.0 - m);
}`;
