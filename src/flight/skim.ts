import { dot, len, mad, qRot, smooth } from '../core/math';
import { diskHeight } from '../universe/shapes';
import type { Sim } from './sim';

/** How much faster the ship may go while it glides. */
export const SKIM_BOOST = 1.5;
/** 0..1: the ship glides close along rings or along the disk of a black hole. Crossing them does not count. */
export function skimAt(s: Sim): number {
  if (!s.loc.sys || s.state.id !== 'cruise' || s.speed <= 0) return 0;
  let best = 0;
  for (const c of s.contacts) {
    const b = c.body, ring = b.ring, hole = b.hole?.disk ? b.hole : null; if (!ring && !hole) continue;
    const inner = ring ? ring.inner : hole!.rs * hole!.diskIn, outer = ring ? ring.outer : hole!.rs * hole!.diskOut;
    if (len(c.rel) > outer * 1.1) continue;
    const n = qRot(b.axis, [0, 1, 0]), h = dot(c.rel, n), r = len(mad(c.rel, n, -h)), rim = (outer - inner) * 0.04;
    const over = smooth(inner - rim, inner + rim, r) * smooth(outer + rim, outer - rim, r), y = Math.abs(h);
    // Rings are thin, a disk swells outwards.
    const H = hole ? diskHeight(r / hole.rs) * hole.rs : 0, low = ring ? smooth(0.10, 0.03, y / r) : smooth(H * 6, H * 2.4, y);
    best = Math.max(best, over * low * smooth(0.5, 0.2, Math.abs(dot(s.dir, n))) * smooth(0.02, 0.10, s.speed / r));
  }
  return best;
}
