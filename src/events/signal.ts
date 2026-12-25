import { clamp, dot, len, mul, qFwd, qRight, smooth, type Quat, type V3 } from '../core/math';
import type { Sim } from '../flight/sim';
import { galaxyLy } from '../space/frames';
import { getGalaxy } from '../universe/galaxies';
import { EXOTIC_LAYER, starsNear } from '../universe/stars';
import { hasDiscovery } from '../universe/system';
import type { Body } from '../universe/types';

/** Farther than this nothing is heard, ly. About half of all places in a disc have something to listen to. */
export const SIGNAL_LY = 9;
const LAYERS = [0, 1, 2, 3, 4, EXOTIC_LAYER];
export interface Signal { level: number; pan: number }
/** What is heard from a direction: the clearer, the better the ship looks there. `near` is 0..1. */
export function heard(rel: V3, look: Quat, near: number): Signal {
  const d = Math.max(len(rel), 1e-9), c = dot(rel, qFwd(look)) / d;
  return { level: clamp(near * (0.22 + 0.78 * smooth(-0.1, 0.97, c))), pan: clamp(dot(rel, qRight(look)) / d, -1, 1) };
}

/**
 * Works of the builders that nobody has found yet are heard in the music. The interface keeps silent about them:
 * no name, no mark, no distance. Knows nothing about sound.
 */
export class Beacon {
  private list: { p: V3; body: Body }[] = []; private at: { gal: number; p: V3; known: number } | null = null;
  constructor(private sim: Sim) {}
  /** Call a few times a second. */
  listen(look: Quat): Signal | null {
    const { sim } = this, { cat, loc } = sim;
    if (loc.gal < 0 || sim.state.id === 'tunnel' || sim.state.id === 'warp') return null;
    // Inside a system its own secret drowns out all others.
    const own = sim.system?.byKey.get('m0');
    if (own?.mega && !cat.isVisible(own)) {
      const rel = sim.relToFrame('m0'), far = Math.log10(Math.max(len(rel) / own.radius, 1));
      return heard(rel, look, 0.62 + 0.38 * smooth(4, 1.6, far));
    }
    const p = galaxyLy(cat, loc, sim.t), was = this.at;
    if (!was || was.gal !== loc.gal || was.known !== cat.known.size || len([p[0] - was.p[0], p[1] - was.p[1], p[2] - was.p[2]]) > 1) {
      this.at = { gal: loc.gal, p: [...p], known: cat.known.size }; this.list = [];
      const g = getGalaxy(loc.gal);
      if (g) for (const s of starsNear(g, p, SIGNAL_LY + 1, LAYERS)) {
        if (!hasDiscovery(s)) continue;
        const b = cat.systemOf(g.idx, s).byKey.get('m0'); if (b?.mega && !cat.isVisible(b)) this.list.push({ p: [s.x, s.y, s.z], body: b });
      }
    }
    let best: Signal | null = null;
    for (const x of this.list) {
      const rel: V3 = [x.p[0] - p[0], x.p[1] - p[1], x.p[2] - p[2]], near = 0.55 * smooth(SIGNAL_LY, 0.8, len(rel)); if (near <= 0.02) continue;
      const s = heard(mul(rel, 1), look, near); if (!best || s.level > best.level) best = s;
    }
    return best;
  }
}
