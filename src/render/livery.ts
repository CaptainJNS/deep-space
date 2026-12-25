import * as THREE from 'three';
import { PATTERNS, type Emblem, type Livery, type RGB } from '../ships/look';
import type { Mat, ShipModel } from './kit';
import type { Coats } from './models/details';

const light = (c: readonly number[]) => 0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2];
/** The coats a model was built with: of all materials with a role, the one that covers most of the ship. */
export function coatsOf(g: THREE.BufferGeometry): Coats {
  const p = g.getAttribute('position').array, c = g.getAttribute('color').array, k = g.getAttribute('aK').array, sum = new Map<number, { area: number; i: number }>();
  for (let i = 0; i < p.length / 3; i += 3) {
    const role = Math.floor(k[i * 4] / 2 + 0.01); if (!role || k[i * 4 + 1] > 0.5) continue;
    const a = i * 3, ux = p[a + 3] - p[a], uy = p[a + 4] - p[a + 1], uz = p[a + 5] - p[a + 2], vx = p[a + 6] - p[a], vy = p[a + 7] - p[a + 1], vz = p[a + 8] - p[a + 2], area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    const key = role + 10 * Math.round(c[a] * 999) + 1e5 * Math.round(c[a + 1] * 999) + 1e9 * Math.round(c[a + 2] * 999), e = sum.get(key); if (e) e.area += area; else sum.set(key, { area, i });
  }
  const best = (role: 1 | 2, or: Mat): Mat => { let b: { area: number; i: number } | null = null; for (const [key, e] of sum) if (key % 10 === role && (!b || e.area > b.area)) b = e; if (!b) return or; const j = b.i, w = k[j * 4 + 3]; return { c: [c[j * 3], c[j * 3 + 1], c[j * 3 + 2]], metal: Math.max(0, k[j * 4] - 2 * role), rough: k[j * 4 + 2], wear: w > 1.5 ? 0 : w, plain: w > 1.5, paint: role }; };
  const main = best(1, { c: [0.5, 0.5, 0.5], metal: 0.2, paint: 1 }); return { main, accent: best(2, { ...main, c: [0.6, 0.12, 0.04], paint: 2 }) };
}

// ---- Signs: numbers, emblems and small lettering in one picture ----
const TURN = Math.PI * 2;
const EMBLEM: Record<Emblem, (g: CanvasRenderingContext2D) => void> = {
  star(g) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -TURN / 4 + (i * TURN) / 10, r = i % 2 ? 0.36 : 0.92; g.lineTo(r * Math.cos(a), 0.06 + r * Math.sin(a)); } g.closePath(); g.fill(); },
  planet(g) { g.beginPath(); g.arc(0, 0, 0.50, 0, TURN); g.fill(); g.save(); g.rotate(-0.42); g.lineWidth = 0.13; g.beginPath(); g.ellipse(0, 0, 0.92, 0.27, 0, -0.25 * TURN + 0.95, 0.75 * TURN - 0.95); g.stroke(); g.restore(); },
  comet(g) { g.beginPath(); g.arc(0.46, -0.40, 0.34, 0, TURN); g.fill(); for (const [x, y, w] of [[-0.80, 0.86, 0.20], [-0.34, 0.90, 0.13], [-0.90, 0.36, 0.13]]) { const d = Math.hypot(0.46 - x, -0.40 - y), nx = (-0.40 - y) / d, ny = -(0.46 - x) / d; g.beginPath(); g.moveTo(x, y); g.lineTo(0.40 + nx * w, -0.34 + ny * w); g.lineTo(0.40 - nx * w, -0.34 - ny * w); g.closePath(); g.fill(); } },
  wing(g) { for (let i = 0; i < 4; i++) { const y = -0.52 + i * 0.34, l = 1.70 - i * 0.40; g.beginPath(); g.moveTo(-0.84 + i * 0.10, y); g.lineTo(-0.84 + l, y - 0.12); g.quadraticCurveTo(-0.90 + l, y + 0.20, -1.06 + l - i * 0.05, y + 0.24); g.lineTo(-0.72 + i * 0.12, y + 0.24); g.closePath(); g.fill(); } },
  anchor(g) { g.lineWidth = 0.17; g.beginPath(); g.arc(0, -0.68, 0.17, 0, TURN); g.moveTo(0, -0.50); g.lineTo(0, 0.78); g.moveTo(-0.40, -0.26); g.lineTo(0.40, -0.26); g.stroke(); g.beginPath(); g.arc(0, 0.12, 0.68, 0.10, Math.PI - 0.10); g.stroke(); for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 0.68, -0.14); g.lineTo(s * 0.92, 0.32); g.lineTo(s * 0.44, 0.30); g.closePath(); g.fill(); } },
  gear(g) { for (let i = 0; i < 8; i++) { g.save(); g.rotate((i * TURN) / 8); g.fillRect(-0.15, -0.92, 0.30, 0.34); g.restore(); } g.lineWidth = 0.34; g.beginPath(); g.arc(0, 0, 0.50, 0, TURN); g.stroke(); },
};
const FONT = '"Arial Narrow", "Helvetica Neue", "Roboto Condensed", Arial, sans-serif', SIZE = 256, ROWS = 8;
/** Red: the sign. Green: the sign with a border around it. Blue: eight lines of small lettering that grow from the seed. */
function drawSigns(l: Livery): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = SIZE; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, SIZE, SIZE); g.globalCompositeOperation = 'lighter'; g.lineJoin = 'round';
  const text = l.mark.trim().slice(0, 3).toUpperCase();
  for (const [colour, grow] of [['#0f0', 0.10], ['#f00', 0]] as const) {
    g.save(); g.fillStyle = g.strokeStyle = colour; g.translate(SIZE / 2, SIZE / 2);
    if (l.emblem) {
      // The border is the same sign drawn around its own place.
      const k = SIZE * 0.42; g.scale(k, k); const n = grow ? 12 : 1; if (n > 1) g.globalCompositeOperation = 'lighten'; for (let i = 0; i < n; i++) { g.save(); if (grow) g.translate(grow * 0.75 * Math.cos((i * TURN) / n), grow * 0.75 * Math.sin((i * TURN) / n)); EMBLEM[l.emblem](g); g.restore(); }
    } else if (text) {
      g.font = `900 100px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; const m = g.measureText(text), h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent, k = Math.min((SIZE * 0.86) / m.width, (SIZE * 0.70) / h); g.scale(k, k); const y = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
      if (grow) { g.globalCompositeOperation = 'lighten'; g.lineWidth = (SIZE * grow * 0.9) / k; g.strokeText(text, 0, y); } g.fillText(text, 0, y);
    }
    g.restore();
  }
  if (l.seed > 0) {
    let s = Math.floor(l.seed) * 7919 + 13; const rnd = (n: number) => { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0; return ((s >>> 8) & 0xffff) % n; }, L = () => 'ABCDEFHKLMNPRSTVXZ'[rnd(18)], D = (n: number) => Array.from({ length: n }, () => rnd(10)).join('');
    const lines = [`${L()}${L()}-${D(4)}`, 'NO STEP', `${D(2)}/${D(3)} ${L()}`, `LOT ${D(3)}`, `${L()} ${D(5)}`, 'RESCUE', `REG ${L()}${L()}${D(2)}`, 'LIFT HERE'];
    g.fillStyle = '#00f'; g.font = `700 25px ${FONT}`; g.textBaseline = 'middle'; g.textAlign = 'left'; lines.forEach((t, i) => g.fillText(t, 5, (i + 0.5) * (SIZE / ROWS) + 1, SIZE - 10));
  }
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}

// ---- The part of the ship's shader ----
export const LIVERY = /* glsl */ `
uniform vec3 uMain, uAcc, uInk, uRim; uniform vec4 uCoat, uAge, uTop, uSide, uTint; uniform sampler2D uSigns;
// Lights and fire in the chosen colour, as bright as before.
vec3 lit(vec3 c) { return mix(c, uTint.rgb * max(c.r, max(c.g, c.b)), uTint.w); }
float cut(float d, float soft) { return smoothstep(-soft, soft, d); }
// A regular stripe: positive inside. The answer is a distance, so that edges stay sharp but never jagged.
float comb(float x, float period, float share) { return (share * 0.5 - abs(fract(x / period) - 0.5)) * period; }
float pattern(vec3 p, vec2 s, float across, float soft) {
  float k = uCoat.z;
  if (k < 1.5) return max(max(cut(0.045 - abs(p.z - 0.120), soft), cut(0.0055 - abs(p.z - 0.052), soft)), cut(0.020 - abs(p.z + 0.360), soft));
  if (k < 2.5) return cut(comb(abs(across) + 0.006, 0.062, 0.36), soft);
  if (k < 3.5) return cut(comb(p.z - 0.85 * abs(p.x), 0.135, 0.38), soft);
  if (k < 4.5) { vec3 q = vec3(comb(dot(s, vec2(0.92, 0.39)) + 0.031, 0.23, 0.46), comb(dot(s, vec2(-0.55, 0.83)), 0.31, 0.52), comb(dot(s, vec2(0.24, -0.97)) + 0.11, 0.19, 0.40)) / soft; q = clamp(q, -1.0, 1.0); return 0.5 + 0.5 * q.x * q.y * q.z; }
  vec2 q = clamp(vec2(comb(s.x + 0.0175, 0.070, 0.5), comb(s.y, 0.070, 0.5)) / soft, -1.0, 1.0); return 0.5 + 0.5 * q.x * q.y;
}
// Paint, pattern, patches, signs. All of it lies under the lines of the plating and wears off together with them.
void livery(inout vec3 col, inout float metal, inout float rough, float role, vec3 p, vec3 n, float foot) {
  float soft = foot * 0.7 + 0.0002, tone = clamp(pow(dot(col, vec3(0.3, 0.6, 0.1)) / uCoat.w, 0.35), 0.55, 1.5); vec3 a = abs(n);
  // Place on the side of the hull this point belongs to, as someone standing there reads it: to the right and up.
  bool flat_ = a.y > a.x && a.y > a.z; vec2 s = flat_ ? vec2(p.x * sign(n.y), -p.z) : a.x > a.z ? vec2(-p.z * sign(n.x), p.y) : p.xy;
  bool dyed = role < 1.5 ? uCoat.x > 0.5 : uCoat.y > 0.5; if (dyed) { col = role < 1.5 ? uMain * tone : uAcc; metal = min(metal, 0.4); }
  if (role < 1.5 && uCoat.z > 0.5) { float q = pattern(p, s, flat_ ? p.x : p.y, soft); col = mix(col, uAcc * mix(1.0, tone, 0.5), q); metal = mix(metal, min(metal, 0.4), q); }
  if (uAge.y > 0.0) {
    // Plates from other ships, each with a weld around it
    vec2 g = s * vec2(8.5, 13.0) + uAge.y * vec2(0.37, 0.71), c = floor(g), f = abs(fract(g) - 0.5); float h = hash13(vec3(c, uAge.y + dot(step(a.yzx, a), vec3(3.0, 5.0, 9.0)))), e = hash13(vec3(c.yx, uAge.y + 3.0));
    if (h > 0.76) { vec3 other = e < 0.30 ? vec3(0.26, 0.27, 0.28) : e < 0.52 ? vec3(0.30, 0.11, 0.05) : e < 0.74 ? uAcc * 0.75 : col * 0.45 + 0.09; float in_ = min(cut((0.46 - f.x) / 8.5, soft), cut((0.44 - f.y) / 13.0, soft)); col = mix(col, other * (0.85 + 0.3 * h), in_ * 0.92); col *= 1.0 - 0.45 * in_ * (1.0 - min(cut((0.43 - f.x) / 8.5, soft), cut((0.40 - f.y) / 13.0, soft))); rough += 0.10 * in_; }
    g = (s + vec2(0.031, 0.017) * uAge.y) / vec2(0.155, 0.052); c = floor(g); h = hash13(vec3(c, uAge.y + 21.0));
    if (h > 0.66) { vec2 q = (fract(g) * vec2(0.155, 0.052) - vec2(0.02, 0.015)) / vec2(0.112, 0.014); if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) col = mix(col, uInk, 0.8 * textureLod(uSigns, vec2(q.x, (floor(h * 797.0) - 8.0 * floor(h * 99.625) + q.y) / 8.0), log2(max(foot * 2286.0, 1.0))).b); }
  }
  if (uAge.z > 0.5) {
    vec2 m = vec2(9.0); float half_ = 1.0;
    if (n.y > 0.45 && abs(p.y - uTop.y) < uTop.w * 0.8) { half_ = uTop.w; m = vec2(p.x - sign(p.x) * uTop.x, (uTop.z - p.z) / uAge.w) / half_; }
    else if (a.x > 0.45 && abs(abs(p.x) - uSide.x) < uSide.w) { half_ = uSide.w; m = vec2(-sign(n.x) * (p.z - uSide.z), p.y - uSide.y) / half_; }
    if (max(abs(m.x), abs(m.y)) < 1.0) { vec2 t = textureLod(uSigns, m * 0.5 + 0.5, log2(max(foot * 128.0 / half_, 1.0))).rg; col = mix(mix(col, uRim, t.g), uInk, t.r); metal = mix(metal, 0.1, t.g); }
  }
}
`;
/** Values for the shader. Without a livery everything is off and the ship looks as it was built. */
export function liveryUniforms(l: Livery | null, model: ShipModel, coats: Coats | null) {
  const v3 = (c: readonly number[]) => ({ value: new THREE.Vector3(c[0], c[1], c[2]) }), v4 = (a: number, b: number, c: number, d: number) => ({ value: new THREE.Vector4(a, b, c, d) }), off = v4(0, 0, 0, 0);
  const signs = l && (l.emblem || l.mark.trim() || l.seed > 0) ? drawSigns(l) : null, main: RGB = l?.main ?? coats?.main.c ?? [0.5, 0.5, 0.5]; let acc: RGB = l?.accent ?? coats?.accent.c ?? [0.5, 0.5, 0.5];
  // A pattern in the colour of the hull itself could not be seen.
  if (l && !l.accent && Math.abs(light(acc) - light(main)) < 0.06 && Math.hypot(acc[0] - main[0], acc[1] - main[1], acc[2] - main[2]) < 0.12) { const k = light(main) > 0.18 ? 0.22 : 3.2; acc = main.map((x) => Math.min(0.85, x * k + (k > 1 ? 0.12 : 0))) as RGB; }
  const dark = light(main) < 0.22, white: RGB = [0.80, 0.80, 0.78], black: RGB = [0.022, 0.024, 0.030], contrast = (light(acc) + 0.05) / (light(main) + 0.05), own = l?.pattern === 'none' && (contrast > 3.2 || contrast < 0.31), ink = own ? acc : dark ? white : black, g = l?.glow, top = g ? Math.max(g[0], g[1], g[2], 1e-3) : 1;
  return {
    signs,
    uniforms: {
      uMain: v3(main), uAcc: v3(acc), uInk: v3(ink), uRim: v3(light(ink) > 0.22 ? black : white), uSigns: { value: signs },
      // Main colour, accent, number of the pattern, how light the hull was built. Wear, seed, sign.
      uCoat: l ? v4(l.main ? 1 : 0, l.accent ? 1 : 0, PATTERNS.indexOf(l.pattern), Math.max(0.01, light(coats?.main.c ?? main))) : off, uAge: l ? v4(l.wear, l.seed > 0 ? 1 + (l.seed % 97) : 0, l.emblem || l.mark.trim() ? 1 : 0, model.marks.top[4]) : v4(0, 0, 0, 0),
      uTop: v4(model.marks.top[0], model.marks.top[1], model.marks.top[2], model.marks.top[3]), uSide: v4(...model.marks.side), uTint: g ? v4(g[0] / top, g[1] / top, g[2] / top, 1) : v4(0, 0, 0, 0),
    },
  };
}
