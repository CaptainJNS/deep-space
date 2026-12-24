import { describe, expect, it } from 'vitest';
import { secretsNear } from '../src/debug/secrets';
import { Autopilot } from '../src/autopilot/autopilot';
import { len } from '../src/core/math';
import { teleport } from '../src/debug/teleport';
import { NO_INPUT, Sim } from '../src/flight/sim';
import { placeAtStart } from '../src/flight/start';
import { OrbitState } from '../src/flight/states';
import { Route } from '../src/navigation/route';
import { SaveManager, type Store } from '../src/save/autosave';
import type { Game } from '../src/save/progress';
import { Catalog, SECRET_TYPES } from '../src/universe/catalog';
import { boundaryDistance } from '../src/universe/shapes';
import { generateSystem, hasDiscovery } from '../src/universe/system';
import { getGalaxy } from '../src/universe/galaxies';
import { starsNear } from '../src/universe/stars';
import { MEGA_TYPES } from '../src/universe/types';

const make = () => { const sim = new Sim(new Catalog()); placeAtStart(sim); return sim; };

describe('debug mode', () => {
  it('knows which systems hide something without building them', () => {
    let n = 0;
    for (const s of starsNear(getGalaxy(0)!, [-20000, 0, 3000], 45, [0, 1, 2, 3])) {
      const sys = generateSystem(0, s), real = sys.byKey.has('m0') || sys.byKey.has('w0');
      expect(hasDiscovery(s), s.sid).toBe(real); if (real) n++;
    }
    expect(n).toBeGreaterThan(3);
  });
  it('lists every secret type, nearest first, without marking anything as found', () => {
    const sim = make();
    for (const type of SECRET_TYPES) {
      const list = secretsNear(sim.cat, type, sim.loc, sim.t, 10);
      expect(list.length, type).toBe(10);
      for (const { o } of list) expect(o.type).toBe(type);
      for (let i = 1; i < list.length; i++) expect(list[i].km).toBeGreaterThanOrEqual(list[i - 1].km);
    }
    expect(sim.cat.known.size).toBe(0);
  });
  it('meets every design and every state among twenty structures of a type in a row, and filters by state', () => {
    const sim = make();
    for (const type of MEGA_TYPES) {
      const list = secretsNear(sim.cat, type, sim.loc, sim.t, 20).map((x) => x.o.body!.mega!); expect(list.length, type).toBe(20);
      expect(new Set(list.map((m) => m.design)).size, type).toBe(3); expect(new Set(list.map((m) => m.state)).size, type).toBe(3);
      const gone = secretsNear(sim.cat, type, sim.loc, sim.t, 6, (b) => b.mega?.state === 'destroyed'); expect(gone.length).toBe(6); expect(gone.every((x) => x.o.body!.mega!.state === 'destroyed')).toBe(true);
    }
  });
  it('jumps to each of them, facing it, outside of everything solid', () => {
    const sim = make();
    for (const type of SECRET_TYPES) for (const { o } of secretsNear(sim.cat, type, sim.loc, sim.t, 6)) {
      expect(teleport(sim, o.id), o.id).toBe(true);
      const rel = sim.relTo(o), d = len(rel);
      expect(d / o.arrive, o.id).toBeCloseTo(1, 2);
      expect((rel[0] * sim.fwd[0] + rel[1] * sim.fwd[1] + rel[2] * sim.fwd[2]) / d, o.id).toBeGreaterThan(0.999);
      for (const c of sim.contacts) expect(boundaryDistance(c.body, c.rel, sim.t), `${o.id} ${c.body.key}`).toBeGreaterThan(0);
      expect(sim.target).toBe(o.id); expect(sim.cat.known.has(o.id)).toBe(true);
      sim.setState(new OrbitState(o.id));
      for (let i = 0; i < 120; i++) sim.step(1 / 30, NO_INPUT);
      expect(len(sim.relTo(o)) / o.arrive, o.id).toBeLessThan(6);
    }
  });
  it('writes nothing while the progress is put aside', () => {
    const m = new Map<string, string>(), store: Store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
    const sim = make(), route = new Route(), g: Game = { sim, route, autopilot: new Autopilot(sim, route), journal: [] }, s = new SaveManager(g, store, () => 1e6);
    s.start(); expect(s.save()).toBe(true);
    const before = s.newest()!.data.loc;
    s.paused = true; teleport(sim, secretsNear(sim.cat, 'dyson', sim.loc, sim.t, 1)[0].o.id);
    for (let i = 0; i < 200; i++) s.tick(1);
    expect(s.save()).toBe(false); expect(s.newest()!.data.loc).toEqual(before); expect(s.newest()!.data.journal).toEqual([]);
  });
});
