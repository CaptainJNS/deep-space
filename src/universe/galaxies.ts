import { add, len, mul, norm, perp, qAxis, qConj, qLook, qMul, qRot, smooth, type Quat, type V3 } from '../core/math';
import { hash, Rng, WORLD_SEED } from '../core/rng';
import { galactic, REAL_GALAXIES, SUN } from './real';
import type { Galaxy, GalaxyKind } from './types';

export const PROC_GALAXY_BASE = 100;
export const PROC_GALAXY_COUNT = 600;

/** Quaternion that maps +Y to `n`. */
export function qFromNormal(n: V3, twist: number): Quat {
  const q = qMul(qLook(perp(n), n), qAxis([0, 1, 0], twist));
  return q;
}

let cache: { list: Galaxy[]; byIdx: Map<number, Galaxy> } | null = null;

function build() {
  const list: Galaxy[] = [];
  REAL_GALAXIES.forEach((g, idx) => {
    const pos: V3 = idx === 0 ? [0, 0, 0] : add(galactic(...g.lbd), SUN);
    let rot: Quat = [0, 0, 0, 1];
    const seed = hash(WORLD_SEED, 11, idx);
    if (idx > 0) {
      const los = norm(pos);
      const n = qRot(qAxis(qRot(qAxis(los, new Rng(seed).range(0, 6.28)), perp(los)), (g.incl * Math.PI) / 180), los);
      rot = qFromNormal(n, 0);
    }
    list.push({
      idx, kind: g.kind, name: '@' + g.key, pos, radius: g.radius, rot, arms: g.arms, pitch: (g.pitch * Math.PI) / 180,
      phase: idx === 0 ? milkyWayPhase(g.arms, (g.pitch * Math.PI) / 180) : 0, seed, agn: !!g.agn, tint: g.tint, coreMass: g.core,
    });
  });
  const r = new Rng(hash(WORLD_SEED, 12));
  const groups: V3[] = [];
  for (let i = 0; i < 45; i++) groups.push(mul(r.dir(), r.log(6e6, 4e8)));
  let placed = 0;
  for (let i = 0; placed < PROC_GALAXY_COUNT; i++) {
    const s = new Rng(hash(WORLD_SEED, 13, i));
    const pos = s.chance(0.6)
      ? add(s.pick(groups), mul(s.dir(), s.log(3e5, 6e6)))
      : mul(s.dir(), s.log(3.5e6, 5e8));
    if (len(pos) < 3.2e6) continue;
    const kind = s.weighted<GalaxyKind>([['spiral', 46], ['barred', 21], ['elliptical', 20], ['irregular', 13]]);
    const radius = kind === 'irregular' ? s.log(7000, 20000) : kind === 'elliptical' ? s.log(15000, 110000) : s.log(20000, 90000);
    const warm = s.f();
    list.push({
      idx: PROC_GALAXY_BASE + placed, kind, name: `DSG ${String(placed + 1).padStart(3, '0')}`, pos, radius,
      rot: qFromNormal(s.dir(), s.range(0, 6.28)), arms: s.pick([2, 2, 2, 3, 4]), pitch: s.range(0.14, 0.42), phase: s.range(0, 6.28),
      seed: s.seed(), agn: s.chance(0.04), coreMass: s.log(1e6, 3e9),
      tint: kind === 'elliptical' ? [1.1, 0.94, 0.78] : [0.86 + warm * 0.2, 0.95, 1.12 - warm * 0.24],
    });
    placed++;
  }
  cache = { list, byIdx: new Map(list.map((g) => [g.idx, g])) };
  return cache;
}
export const galaxies = () => (cache ?? build()).list;
export const getGalaxy = (idx: number) => (cache ?? build()).byIdx.get(idx) ?? null;

/** Puts the Sun near the edge of an arm, where the local density factor is about 1. */
function milkyWayPhase(arms: number, pitch: number) {
  const th = Math.atan2(SUN[2], SUN[0]);
  return Math.acos(0.38) - arms * (th - Math.log(0.5 / 0.1) / Math.tan(pitch));
}

export const toDisc = (g: Galaxy, p: V3): V3 => (g.idx === 0 ? p : qRot(qConj(g.rot), p));
export const fromDisc = (g: Galaxy, p: V3): V3 => (g.idx === 0 ? p : qRot(g.rot, p));

/**
 * Star density relative to the solar neighbourhood at disc coordinates (ly).
 * Star generation, the galaxy texture and the map all use this one function.
 */
export function densityDisc(g: Galaxy, x: number, y: number, z: number): number {
  const R = g.radius;
  const rr = Math.sqrt(x * x + z * z) / R, h = Math.abs(y) / R;
  if (rr > 1.2 || h > 1) return 0;
  if (g.kind === 'elliptical') {
    const d = Math.sqrt(rr * rr + h * h * 1.7);
    return Math.min(25, 22 * Math.exp(-d / 0.17)) * (1 - smooth(0.9, 1.15, d));
  }
  const edge = 1 - smooth(0.85, 1.15, rr);
  if (g.kind === 'irregular') {
    const s = (g.seed % 1000) / 100;
    const n = Math.sin(x / R * 7 + s) * Math.sin(z / R * 6 - s * 2) + 0.6 * Math.sin(x / R * 13 - z / R * 11 + s * 3);
    return Math.max(0, 1.6 + n * 1.3) * 2.2 * Math.exp(-rr / 0.32) * Math.exp(-h / 0.06) * edge;
  }
  let th = Math.atan2(z, x);
  let arm = 0.5 + 0.5 * Math.cos(g.arms * (th - Math.log(Math.max(rr, 0.02) / 0.1) / Math.tan(g.pitch)) + g.phase);
  arm = 0.45 + 1.15 * arm * arm;
  const inner = smooth(0.06, 0.2, rr);
  const disc = Math.exp(-(rr - 0.5) / 0.2) * Math.exp(-h / 0.013) * (1 + (arm - 1) * inner) * edge;
  const bulge = 20 * Math.exp(-Math.pow(Math.sqrt(rr * rr + h * h * 2.4) / 0.075, 1.25));
  let bar = 0;
  if (g.kind === 'barred') {
    const a = g.phase * 0.5 + 0.5, bx = (x * Math.cos(a) + z * Math.sin(a)) / R, bz = (z * Math.cos(a) - x * Math.sin(a)) / R;
    bar = 9 * Math.exp(-Math.pow(Math.abs(bx) / 0.17, 3) - (bz * bz) / 0.0022 - (h * h) / 0.0012);
  }
  return Math.min(30, disc + bulge + bar);
}
export const density = (g: Galaxy, p: V3) => {
  const d = toDisc(g, p);
  return densityDisc(g, d[0], d[1], d[2]);
};
