import { describe, expect, it } from 'vitest';
import { Catalog } from '../src/universe/catalog';
import { density, galaxies, getGalaxy } from '../src/universe/galaxies';
import { SUN } from '../src/universe/real';
import { cellStars, LAYERS, starsNear } from '../src/universe/stars';
import { bodyPositions, generateSystem } from '../src/universe/system';
import { ALL_TYPES } from '../src/universe/types';
import { len, type V3 } from '../src/core/math';
import type { Loc } from '../src/space/frames';

const mw = getGalaxy(0)!;
const start: Loc = { gal: 0, sys: '0/r0', body: null, p: [2e7, 0, 0] };

describe('universe', () => {
  it('has a solar neighbourhood of about 17 million stars per 1,000 ly', () => {
    const dens = LAYERS.reduce((s, l) => s + l.dens, 0);
    expect((4 / 3) * Math.PI * 1e9 * dens).toBeGreaterThan(15e6);
    expect((4 / 3) * Math.PI * 1e9 * dens).toBeLessThan(19e6);
    expect(density(mw, SUN)).toBeGreaterThan(0.7);
    expect(density(mw, SUN)).toBeLessThan(1.4);
  });
  it('is deterministic', () => {
    const a = JSON.stringify(cellStars(mw, 1, -1290, 2, 7));
    for (let i = 0; i < 30000; i++) cellStars(mw, 0, i, 0, 0); // evicts the cache
    expect(JSON.stringify(cellStars(mw, 1, -1290, 2, 7))).toBe(a);
  });
  it('matches the recorded generator snapshot (bump GENERATOR_VERSION if this must change)', () => {
    const s = cellStars(mw, 1, -1290, 2, 7)[0];
    expect([s.sid, s.type, Math.round(s.x * 1000), s.seed]).toMatchSnapshot();
    expect(galaxies()[50].pos.map((x) => Math.round(x))).toMatchSnapshot();
  });
  it('resolves every id it hands out', () => {
    const cat = new Catalog();
    for (const s of starsNear(mw, [-20000, 0, 3000], 40, [0, 1, 2])) {
      const o = cat.resolve(`0/${s.sid}#0`)!;
      expect(o.star!.x).toBe(s.x);
    }
    expect(cat.resolve('0/9.1.1.1.1#0')).toBeNull();
    expect(cat.resolve('garbage')).toBeNull();
  });
  it('finds every type that is not hidden', () => {
    const cat = new Catalog();
    for (const t of ALL_TYPES) {
      const list = cat.nearest(t, start, 0, 3);
      if (['dyson', 'swarm', 'ringworld', 'engine', 'station', 'gate', 'wormhole', 'rogue'].includes(t)) expect(list, t).toHaveLength(0);
      else { expect(list.length, t).toBeGreaterThan(0); expect(list[0].type).toBe(t); }
    }
    expect(cat.nearest('ringed', start, 0, 3)[0].name).toBe('@saturn');
  });
  it('makes discoveries at the configured rate, with every kind occurring', () => {
    let n = 0, hits = 0;
    const kinds = new Set<string>();
    for (const s of starsNear(mw, [-20000, 0, 3000], 95, [0, 1, 2])) {
      const sys = generateSystem(0, s); n++;
      const b = sys.bodies.find((x) => x.hidden);
      if (b) { hits++; kinds.add(b.type); }
    }
    expect(n).toBeGreaterThan(5000);
    expect(hits / n).toBeGreaterThan(0.042);
    expect(hits / n).toBeLessThan(0.058);
    expect([...kinds].sort()).toEqual(['dyson', 'engine', 'gate', 'ringworld', 'station', 'swarm', 'wormhole']);
  });
  it('keeps approach boundaries of bodies apart', () => {
    let bad = 0, n = 0;
    for (const s of starsNear(mw, [-20000, 0, 3000], 60, [0, 1, 2, 3])) {
      const sys = generateSystem(0, s);
      for (const t of [0, 3e6]) {
        const pos = bodyPositions(sys, t), solid = sys.bodies.filter((b) => b.mode === 'blocked' && !b.hidden);
        for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) {
          const a = pos.get(solid[i].key)!, b = pos.get(solid[j].key)!, d: V3 = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
          n++;
          if (len(d) < solid[i].boundary + solid[j].boundary) bad++;
        }
      }
    }
    expect(n).toBeGreaterThan(1000);
    expect(bad / n).toBeLessThan(0.002);
  });
  it('leads wormholes to rare objects, always the same ones', () => {
    const cat = new Catalog();
    let n = 0, far = 0;
    for (const s of starsNear(mw, [-20000, 0, 3000], 60, [0, 1, 2])) {
      const sys = cat.systemOf(0, s), w = sys.byKey.get('w0');
      if (!w || n > 25) continue;
      n++;
      const to = cat.wormholeExit(w.id)!;
      expect(new Catalog().wormholeExit(w.id)).toBe(to);
      const end = cat.system(to.split('#')[0])!;
      expect(end.star.type === 'blackHole' || end.star.type === 'pulsar' || end.byKey.has('m0')).toBe(true);
      if (end.gal !== 0) far++;
      cat.link(w.id, to);
      expect(cat.wormholeExit(to)).toBe(w.id);
      expect(cat.lookup(to)).not.toBeNull();
    }
    expect(n).toBeGreaterThan(5);
    expect(far).toBeGreaterThan(0);
  });
});
