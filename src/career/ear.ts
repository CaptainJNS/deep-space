import type { V3 } from '../core/math';
import { hash } from '../core/rng';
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
/**
 * Signals around a place. Heavy: runs in a worker. The strongest are the nearest ones, so alone they would fill the list within
 * fifty light-years whatever the antenna is worth. Parts of the list belong to a middle ring and to the outer quarter of its reach.
 */
export function seek(cat: Catalog, q: Omit<Seek, 'kind'>): Signal[] {
  const g = getGalaxy(q.gal); if (!g) return []; const seen = new Set<string>(), [some, few] = ANTENNA.share;
  const ring = (from: number, to: number, layers: number[], most: number, budget: number) => {
    const out: Signal[] = [], cells: [number, number, number, number, number][] = []; let looked = 0;
    // The order of the cells is random but always the same: no side of the sky is preferred, and the list does not jump in flight.
    for (const l of layers) forCells(q.p, LAYERS[l].cell, to, (x, y, z) => { cells.push([from ? hash(l, x, y, z) : l, l, x, y, z]); }); cells.sort((a, b) => a[0] - b[0]);
    for (const [, l, x, y, z] of cells) for (const s of cellStars(g, l, x, y, z)) {
      if (out.length >= most || looked > budget) return out; if (seen.has(s.sid) || SKIP.has(s.type)) continue; const d = Math.hypot(s.x - q.p[0], s.y - q.p[1], s.z - q.p[2]); if (d < from || d > to) continue; seen.add(s.sid);
      // Only one star in twenty has a secret at all.
      if (q.band === 'mega' && !hasDiscovery(s)) continue; looked++;
      const sys = cat.systemOf(q.gal, s), key = sourceIn(sys, q.band as Band); if (key) out.push({ sys: sys.id, key, p: [s.x, s.y, s.z], power: 1 / (1 + (d / (q.band === 'mega' ? 260 : 60)) ** 1.4) });
      if (key && from) break; // far away one from a cell, so that they lie in different directions
    }
    return out;
  };
  const far = ring(q.radius * 0.75, q.radius, [3, 4], few, 1500), middle = ring(ANTENNA.area, 500, [2, 3], some, 1500), near: Signal[] = [], strong = (a: Signal, b: Signal) => b.power - a.power;
  // The brightest layers come here too: the star the ship has just flown to stays in the list.
  for (const range of [30, 90]) { near.push(...ring(0, range, [0, 1, 2, 3, 4], Infinity, 2500)); if (near.length >= ANTENNA.signals * 2.5) break; }
  return [...near.sort(strong).slice(0, ANTENNA.signals - far.length - middle.length), ...middle, ...far].sort(strong);
}
