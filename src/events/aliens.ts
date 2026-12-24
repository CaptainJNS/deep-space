import { add, cross, len, mad, mix, mul, norm, perp, qAxis, qRot, smooth, type V3 } from '../core/math';
import { hash, Rng } from '../core/rng';
import { ALIENS, type EventRec } from '../universe/fate';

/** Beings that cross a system. They take no notice of the player and leave no trace. */
export const VISITORS = ['medusa', 'fold', 'flock', 'monolith', 'choir'] as const;
export type Visitor = (typeof VISITORS)[number];
export interface VisitorPlan { kind: Visitor; /** Characteristic size, km. */ size: number; count: number; seed: number; from: V3; to: V3; side: V3; up: V3; hue: number }
const plans = new WeakMap<EventRec, VisitorPlan>();
/** Everything about a visit follows from its seed. */
export function visitorPlan(r: EventRec): VisitorPlan {
  let p = plans.get(r);
  if (!p) {
    const g = new Rng(hash(r.seed, 61)), kind = g.pick(VISITORS), [lo, hi, many] = ({ medusa: [0.5, 900, 3], fold: [0.05, 400, 1], flock: [1, 700, 1], monolith: [0.06, 1700, 1], choir: [0.3, 300, 5] } as Record<Visitor, [number, number, number]>)[kind];
    const size = g.log(lo, hi), count = many > 1 && g.chance(0.55) ? g.int(2, many) : 1;
    // A nearly straight way past the ship: it comes closest to a few of its own sizes.
    const d = g.dir(), side = norm(cross(d, perp(d))), up = cross(side, d), near = size * g.range(3.4, 6.5) + 0.12, a = g.range(0, 6.283), miss = add(mul(side, Math.cos(a) * near), mul(up, Math.sin(a) * near)), far = size * g.range(20, 34) + 1;
    p = { kind, size, count, seed: g.seed(), from: mad(miss, d, -far), to: mad(miss, d, far), side, up, hue: g.f() };
    plans.set(r, p);
  }
  return p;
}
/** Where the ship would be `s` seconds after the start if nobody touched the controls: the visitors pass this moving point. */
export function anchorAt(r: EventRec, s: number): V3 {
  const p = r.p ?? [0, 0, 0], w = r.w ?? [0, 0, 0], v = r.v ?? [0, 0, 0], k = len(w), q = k > 1e-12 ? qRot(qAxis(mul(w, 1 / k), k * s), p) : p;
  return mad(q, v, SLOWS * (1 - Math.exp(-Math.max(0, s) / SLOWS)));
}
const SLOWS = 25;
/** Place relative to the moving point of `anchorAt`, km, and how far the creature is in our world, 0..1. */
export function visitorPlace(r: EventRec, s: number, member = 0): { p: V3; here: number; turn: number } {
  const v = visitorPlan(r), g = new Rng(hash(v.seed, 7, member)), T = ALIENS.time, late = member * 1.3, x = Math.min(1, Math.max(0, (s - late) / (T - 8)));
  let u = x, off: V3 = [0, 0, 0], turn = 0;
  const wob = (f: number, k: number) => Math.sin(x * f + k + member * 1.7);
  switch (v.kind) {
    // Pulses: a stroke and a glide.
    case 'medusa': { const n = 15, k = x * n, i = Math.floor(k), f = k - i; u = (i + 1 - Math.pow(1 - f, 2.6)) / n; off = add(mul(v.side, wob(7, 0) * v.size * 0.8), mul(v.up, wob(5, 2) * v.size * 0.6)); break; }
    // Stands still, then is somewhere else, facing another way.
    case 'fold': { const n = 9, k = x * n, i = Math.floor(k), f = smooth(0.80, 0.97, k - i), at = (j: number): V3 => { const q = new Rng(hash(v.seed, 9, j)); return j <= 0 || j >= n ? [0, 0, 0] : add(mul(v.side, q.range(-1, 1) * v.size * 3.2), mul(v.up, q.range(-1, 1) * v.size * 3.2)); }; u = (i + f) / n; const a = at(i), b = at(i + 1); off = [mix(a[0], b[0], f), mix(a[1], b[1], f), mix(a[2], b[2], f)]; turn = i + f; break; }
    case 'flock': off = add(mul(v.side, wob(11, 1) * v.size * 1.3), mul(v.up, wob(8, 0.4) * v.size)); break;
    // Slides without the least sway.
    case 'monolith': u = x; turn = s * 0.021; break;
    case 'choir': { const a = s * 0.55 + (member * 6.283) / v.count; off = add(mul(v.side, Math.cos(a) * v.size * 1.7), mul(v.up, Math.sin(a) * v.size * 1.7)); break; }
  }
  if (member && v.kind === 'medusa') { const d = g.dir(); off = add(off, mul(d, v.size * (2.1 + member * 0.9))); }
  const line: V3 = [mix(v.from[0], v.to[0], u), mix(v.from[1], v.to[1], u), mix(v.from[2], v.to[2], u)];
  return { p: add(line, off), here: smooth(0, 5, s - late) * smooth(T, T - 6, s), turn };
}
