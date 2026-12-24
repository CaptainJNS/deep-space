/** Double-precision vector and quaternion helpers. The simulation uses these instead of Three.js. */
export type V3 = [number, number, number];
export type Quat = [number, number, number, number];

export const TAU = Math.PI * 2;
export const v3 = (x = 0, y = 0, z = 0): V3 => [x, y, z];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
/** a + b*s */
export const mad = (a: V3, b: V3, s: number): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const norm = (a: V3, fallback: V3 = [0, 0, -1]): V3 => {
  const l = len(a);
  return l > 0 && Number.isFinite(l) ? [a[0] / l, a[1] / l, a[2] / l] : [...fallback];
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const mix3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent smoothing factor. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
/** Any unit vector perpendicular to a. */
export const perp = (a: V3): V3 => norm(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]), [1, 0, 0]);
export const angleBetween = (a: V3, b: V3) => Math.atan2(len(cross(a, b)), dot(a, b));

export const qIdent = (): Quat => [0, 0, 0, 1];
export const qAxis = (axis: V3, angle: number): Quat => {
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
};
export const qMul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qNorm = (q: Quat): Quat => {
  const l = Math.hypot(...q);
  return l > 0 && Number.isFinite(l) ? [q[0] / l, q[1] / l, q[2] / l, q[3] / l] : qIdent();
};
export const qConj = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];
export const qRot = (q: Quat, v: V3): V3 => {
  const u: V3 = [q[0], q[1], q[2]];
  const t = mul(cross(u, v), 2);
  return add(mad(v, t, q[3]), cross(u, t));
};
export const qSlerp = (a: Quat, b: Quat, t: number): Quat => {
  let c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  let s = 1;
  if (c < 0) { c = -c; s = -1; }
  let ka = 1 - t, kb = t;
  if (c < 0.9995) {
    const o = Math.acos(c), so = Math.sin(o);
    ka = Math.sin((1 - t) * o) / so;
    kb = Math.sin(t * o) / so;
  }
  kb *= s;
  return qNorm([a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb, a[3] * ka + b[3] * kb]);
};
/** Orientation whose -Z axis looks along `fwd` with `up` as close to +Y as possible. */
export const qLook = (fwd: V3, up: V3): Quat => {
  const z = mul(norm(fwd), -1);
  let x = cross(up, z);
  if (len(x) < 1e-6) x = perp(z);
  x = norm(x);
  const y = cross(z, x);
  const t = x[0] + y[1] + z[2];
  if (t > 0) {
    const s = 0.5 / Math.sqrt(t + 1);
    return qNorm([(y[2] - z[1]) * s, (z[0] - x[2]) * s, (x[1] - y[0]) * s, 0.25 / s]);
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = 2 * Math.sqrt(1 + x[0] - y[1] - z[2]);
    return qNorm([0.25 * s, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]);
  }
  if (y[1] > z[2]) {
    const s = 2 * Math.sqrt(1 + y[1] - x[0] - z[2]);
    return qNorm([(y[0] + x[1]) / s, 0.25 * s, (z[1] + y[2]) / s, (z[0] - x[2]) / s]);
  }
  const s = 2 * Math.sqrt(1 + z[2] - x[0] - y[1]);
  return qNorm([(z[0] + x[2]) / s, (z[1] + y[2]) / s, 0.25 * s, (x[1] - y[0]) / s]);
};
export const qFwd = (q: Quat) => qRot(q, [0, 0, -1]);
export const qUp = (q: Quat) => qRot(q, [0, 1, 0]);
export const qRight = (q: Quat) => qRot(q, [1, 0, 0]);
/** Turns `q` so that its forward axis approaches `dir`, limited to `maxAngle`. Keeps roll. */
export const qTurnToward = (q: Quat, dir: V3, maxAngle: number): Quat => {
  const f = qFwd(q);
  const ang = angleBetween(f, dir);
  if (ang < 1e-9) return q;
  let axis = cross(f, dir);
  axis = len(axis) < 1e-9 ? qUp(q) : norm(axis);
  return qNorm(qMul(qAxis(axis, Math.min(ang, maxAngle)), q));
};
