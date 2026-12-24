import { clamp, smooth } from '../core/math';
import { Noise } from './noise';
import type { PlanetParams } from './types';

/**
 * Terrain height function. The picture seen from orbit is made from it, and a future landing mode
 * can call it at any resolution and get the same mountains.
 * Returns [height 0..1, second channel 0..1: moisture, cracks or heat depending on the kind].
 */
export type Terrain = (x: number, y: number, z: number) => [number, number];

export function makeTerrain(p: PlanetParams): Terrain {
  const n = new Noise(p.seed), m = new Noise(p.seed ^ 0x5bd1e995);
  const craters = (x: number, y: number, z: number) => {
    if (p.craters < 0.05) return 0;
    const c = p.craters;
    return 0.42 * n.craters(x * 2.3, y * 2.3, z * 2.3, 0.35 * c) + 0.3 * m.craters(x * 5.1, y * 5.1, z * 5.1, 0.5 * c)
      + 0.19 * n.craters(x * 12.7, y * 12.7, z * 12.7, 0.6 * c) + 0.1 * m.craters(x * 29, y * 29, z * 29, 0.7 * c);
  };
  switch (p.kind) {
    case 'earthlike': case 'ocean': return (x, y, z) => {
      const wx = 0.35 * n.fbm(x * 2 + 4, y * 2, z * 2, 3), wy = 0.35 * n.fbm(x * 2, y * 2 + 9, z * 2, 3);
      const cont = n.fbm((x + wx) * 1.35, (y + wy) * 1.35, (z - wx) * 1.35, 7, 0.55);
      const mask = smooth(0.0, 0.25, cont);
      const mount = Math.max(0, m.ridged(x * 4, y * 4, z * 4, 6));
      const h = 0.5 + cont * 0.62 + mask * mount * 0.28;
      return [clamp(h), clamp(0.5 + 0.9 * m.fbm(x * 2.2 + 3, y * 2.2, z * 2.2, 5))];
    };
    case 'desert': return (x, y, z) => {
      const b = n.fbm(x * 1.6, y * 1.6, z * 1.6, 7, 0.55), r = Math.max(0, m.ridged(x * 3, y * 3, z * 3, 6));
      const canyon = Math.pow(1 - Math.min(1, Math.abs(n.fbm(x * 2.4 + 7, y * 2.4, z * 2.4, 5)) * 9), 2);
      return [clamp(0.5 + 0.55 * b + 0.18 * r * smooth(-0.1, 0.3, b) - 0.12 * canyon + 0.5 * craters(x, y, z)), clamp(0.5 + m.fbm(x * 1.7, y * 1.7, z * 1.7, 6))];
    };
    case 'ice': return (x, y, z) => {
      const b = n.fbm(x * 1.8, y * 1.8, z * 1.8, 6);
      const w = 0.25 * m.fbm(x * 3, y * 3, z * 3, 3);
      let crack = 0;
      for (let i = 0, f = 1.8, a = 1; i < 4; i++, f *= 2.1, a *= 0.72) crack = Math.max(crack, a * Math.pow(1 - Math.min(1, Math.abs(m.at((x + w) * f + i * 9, (y - w) * f, (z + w) * f)) * 11), 2));
      return [clamp(0.5 + 0.4 * b - 0.08 * crack + 0.4 * craters(x, y, z)), clamp(crack)];
    };
    case 'lava': return (x, y, z) => {
      const b = n.fbm(x * 2, y * 2, z * 2, 7, 0.55), w = 0.3 * m.fbm(x * 2.5, y * 2.5, z * 2.5, 4);
      const seam = Math.pow(1 - Math.min(1, Math.abs(m.fbm((x + w) * 2.6, (y + w) * 2.6, (z - w) * 2.6, 5, 0.55)) * 7), 2);
      const lake = smooth(-0.12, -0.3, b);
      return [clamp(0.5 + 0.55 * b - 0.05 * seam), clamp(Math.max(seam * smooth(0.25, -0.1, b), lake))];
    };
    case 'gasGiant': case 'iceGiant': return (x, y, z) => [0.5 + 0.5 * n.fbm(x * 2, y * 5, z * 2, 4), 0.5];
    default: return (x, y, z) => {
      const b = n.fbm(x * 1.5, y * 1.5, z * 1.5, 7, 0.52), mare = smooth(0.02, -0.22, m.fbm(x * 1.1 + 5, y * 1.1, z * 1.1, 5));
      return [clamp(0.5 + 0.4 * b - 0.07 * mare + craters(x, y, z) * (1 - 0.6 * mare)), mare];
    };
  }
}

/** Direction for texel (s, t) in 0..1 of a cube map face, in the OpenGL layout. */
export function cubeDir(face: number, s: number, t: number): [number, number, number] {
  const u = 2 * s - 1, v = 2 * t - 1;
  const d: [number, number, number] = face === 0 ? [1, -v, -u] : face === 1 ? [-1, -v, u] : face === 2 ? [u, 1, v] : face === 3 ? [u, -1, -v] : face === 4 ? [u, -v, 1] : [-u, -v, -1];
  const l = Math.hypot(...d);
  return [d[0] / l, d[1] / l, d[2] / l];
}
