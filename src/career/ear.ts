import type { V3 } from '../core/math';
import type { Catalog } from '../universe/catalog';
import { getGalaxy } from '../universe/galaxies';
import { cellStars, forCells, LAYERS } from '../universe/stars';
import { hasDiscovery } from '../universe/system';
import type { System } from '../universe/types';
import type { Job } from '../worker/protocol';
import { ANTENNA } from './balance';

export const BANDS = ['life', 'exoplanets', 'minerals', 'mega'] as const;
export type Band = (typeof BANDS)[number];
/** A source of a signal: a system and the body in it. Power falls with the distance. */
export interface Signal { sys: string; key: string; p: V3; power: number; quest?: boolean }
const SKIP = new Set(['blackHole', 'rogue', 'neutron', 'pulsar']);

/** What this band hears in a system. Null: silence. */
export function sourceIn(y: System, band: Band): string | null {
  if (band === 'mega') return y.byKey.get('m0')?.mega ? 'm0' : null;
  const best = (f: (b: System['bodies'][number]) => boolean) => y.bodies.find(f)?.key ?? null;
  if (band === 'life') return best((b) => !!b.planet && !b.parent && (b.type === 'earthlike' || b.type === 'ocean'));
  if (band === 'exoplanets') return best((b) => !!b.planet && !b.parent && (!!b.ring || b.type === 'desert' || b.type === 'ocean' || b.type === 'ice'));
  return best((b) => !!b.belt && !b.belt.icy) ?? best((b) => !!b.planet && !b.parent && (b.type === 'lava' || b.type === 'rocky'));
}
export type Seek = Extract<Job, { kind: 'signals' }>;
/** The strongest signals around a place. Heavy: runs in a worker. Works outwards, so that near sources are never missed. */
export function seek(cat: Catalog, q: Omit<Seek, 'kind'>): Signal[] {
  const g = getGalaxy(q.gal), out: Signal[] = []; if (!g) return out; const seen = new Set<string>(); let looked = 0;
  for (const range of [30, 90, 220, 500, q.radius].filter((r, i, all) => r <= q.radius && all.indexOf(r) === i)) {
    for (const l of range <= 30 ? [0, 1, 2] : range <= 90 ? [1, 2, 3] : range <= 220 ? [2, 3] : [3, 4]) forCells(q.p, LAYERS[l].cell, range, (x, y, z) => {
      if (looked > 5200) return;
      for (const s of cellStars(g, l, x, y, z)) {
        if (seen.has(s.sid) || SKIP.has(s.type)) continue; const d = Math.hypot(s.x - q.p[0], s.y - q.p[1], s.z - q.p[2]); if (d > range) continue; seen.add(s.sid);
        // Only one star in twenty has a secret at all, and most others are asked in passing.
        if (q.band === 'mega' ? !hasDiscovery(s) : range > 90 && (s.seed & 3)) continue; if (looked++ > 5200) return;
        const sys = cat.systemOf(q.gal, s), key = sourceIn(sys, q.band as Band); if (key) out.push({ sys: sys.id, key, p: [s.x, s.y, s.z], power: 1 / (1 + (d / (q.band === 'mega' ? 260 : 60)) ** 1.4) });
      }
    });
    if (out.length >= ANTENNA.signals * 2.5) break;
  }
  return out.sort((a, b) => b.power - a.power).slice(0, ANTENNA.signals);
}
