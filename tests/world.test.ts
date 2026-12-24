import { describe, expect, it } from 'vitest';
import { hashStr } from '../src/core/rng';
import { Catalog } from '../src/universe/catalog';
import { getGalaxy } from '../src/universe/galaxies';
import { starsNear } from '../src/universe/stars';
import { bodyPositions, generateSystem } from '../src/universe/system';
import type { StarRec, System } from '../src/universe/types';
import recorded from './world-1.0.json';

const mw = getGalaxy(0)!;
/** Must stay the same as when world-1.0.json was recorded with version 1.0. */
const signature = (y: System, n: number) => {
  const p = bodyPositions(y, 12345);
  return hashStr([String(y.radius), ...y.bodies.slice(0, n).map((b) => [b.key, b.type, b.name, Math.round(b.radius), b.orbit ? +b.orbit.a.toPrecision(12) : 0, b.hidden ? 1 : 0, b.arrive.toPrecision(8), ...p.get(b.key)!.map((x) => x.toPrecision(9))].join('|'))].join('\n'));
};
const planets = (y: System) => y.bodies.filter((b) => b.planet && !b.parent);

describe('version 1.1 of the world', () => {
  it('keeps every planet, moon and discovery of 1.0 where it was', () => {
    const cat = new Catalog();
    for (const [id, n, h] of recorded.systems as [string, number, number][]) {
      const y = cat.system(id)!;
      expect(y.bodies.length, id).toBeGreaterThanOrEqual(n);
      expect(signature(y, n), id).toBe(h);
    }
    for (const [from, to] of recorded.wormholes) expect(cat.wormholeExit(from)).toBe(to);
  });
  it('has the planned number of planets per star', () => {
    const plan: [StarRec['type'], number[], number, number, number, number][] = [
      ['redDwarf', [0], 60, 4.5, 5.5, 8], ['sunlike', [1], 70, 6.5, 7.6, 12], ['blueStar', [2], 160, 4, 5.2, 8], ['redGiant', [3], 400, 2.6, 3.4, 5],
      ['whiteDwarf', [0, 1], 70, 1.6, 2.4, 4], ['supergiant', [4], 3500, 1.5, 2.4, 4], ['pulsar', [5], 900, 0.7, 1.3, 2], ['blackHole', [5], 900, 0.7, 1.3, 2],
    ];
    for (const [type, layers, range, lo, hi, max] of plan) {
      const n = starsNear(mw, [-20000, 0, 3000], range, layers).filter((s) => s.type === type && s.sid[0] !== 'r').map((s) => planets(generateSystem(0, s)).length);
      const mean = n.reduce((a, b) => a + b, 0) / n.length;
      expect(mean, type).toBeGreaterThan(lo); expect(mean, type).toBeLessThan(hi); expect(Math.max(...n), type).toBeLessThanOrEqual(max);
      if (type === 'redDwarf' || type === 'sunlike') { const empty = n.filter((x) => !x).length / n.length; expect(empty, type).toBeGreaterThan(0.1); expect(empty, type).toBeLessThan(0.2); }
    }
  });
  it('gives new planets orbits of their own, outside megastructures', () => {
    const cat = new Catalog();
    let added = 0;
    for (const [id, n] of recorded.systems as [string, number, number][]) {
      const y = cat.system(id)!, fresh = new Set(y.bodies.slice(n).map((b) => b.key));
      const p = planets(y).map((b) => ({ b, lo: b.orbit!.a * (1 - b.orbit!.e) - b.boundary, hi: b.orbit!.a * (1 + b.orbit!.e) + b.boundary })).sort((a, b) => a.b.orbit!.a - b.b.orbit!.a);
      added += p.filter((x) => fresh.has(x.b.key)).length;
      // A few pairs of 1.0 are closer than this, but they may not be moved.
      for (let i = 1; i < p.length; i++) if (fresh.has(p[i].b.key) || fresh.has(p[i - 1].b.key)) expect(p[i].lo, `${y.id} ${p[i - 1].b.key} ${p[i].b.key}`).toBeGreaterThan(p[i - 1].hi);
      const m = y.byKey.get('m0');
      if (m && !m.orbit && p.length && fresh.has(p[0].b.key)) expect(p[0].lo).toBeGreaterThan(m.radius);
      expect(new Set(y.bodies.map((b) => b.key)).size).toBe(y.bodies.length);
    }
    expect(added).toBeGreaterThan(2000);
  });
});
