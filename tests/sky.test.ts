import { describe, expect, it } from 'vitest';
import { Autopilot } from '../src/autopilot/autopilot';
import { add, len, mul, norm, qLook, sub, type V3 } from '../src/core/math';
import { NO_INPUT, Sim } from '../src/flight/sim';
import { placeAtStart } from '../src/flight/start';
import { CruiseState, OrbitState, WarpState } from '../src/flight/states';
import { Route } from '../src/navigation/route';
import { decodeCode, encodeCode } from '../src/save/codec';
import { apply, capture, StableTracker, type Game } from '../src/save/progress';
import { Catalog } from '../src/universe/catalog';
import { mayHarm, novaLum } from '../src/universe/fate';
import { getGalaxy } from '../src/universe/galaxies';
import { cellStars, NOVA_LAYER, starsNear } from '../src/universe/stars';
import { generateSystem, hasDiscovery } from '../src/universe/system';
import type { StarRec } from '../src/universe/types';
import { beatOf, runJob } from '../src/worker/jobs';
import en from '../src/i18n/lang/en';

const mk = () => { const s = new Sim(new Catalog()); placeAtStart(s); return s; };
const G = getGalaxy(0)!, HOME: V3 = [-26000, 55, 0], novae = (p: V3, r: number) => starsNear(G, p, r, [NOVA_LAYER]).filter((s) => s.nova !== undefined);
const game = (): Game => { const sim = mk(), route = new Route(); return { sim, route, autopilot: new Autopilot(sim, route), journal: [] }; };

describe('distant supernovae (U21)', () => {
  it('are few: usually one or two shine in the sky of any place', () => {
    let n = 0, many = 0; const N = 300;
    for (let i = 0; i < N; i++) { const a = i * 2.39996, R = 6000 + 32000 * (i / N), k = novae([R * Math.cos(a), 20, R * Math.sin(a)], 5000).length; n += k; if (k > 2) many++; }
    expect(n / N).toBeGreaterThan(0.3); expect(n / N).toBeLessThan(2); expect(many / N).toBeLessThan(0.25);
  });
  it('can be reached, show a young remnant, and are ordinary stars until then', () => {
    const s = mk(), star = novae(HOME, 12000).sort((a, b) => len(sub([a.x, a.y, a.z], HOME)) - len(sub([b.x, b.y, b.z], HOME)))[0], id = `0/${star.sid}#0`, o = s.cat.starObj(0, star);
    expect(['supergiant', 'blueStar']).toContain(o.type); expect(star.nova!).toBeLessThan(0); expect(novaLum(-star.nova!)).toBeGreaterThan(1e8); expect(novaLum(-star.nova! + 40 * 86400)).toBeLessThan(novaLum(-star.nova!) / 3);
    // The field of stars shows it far brighter than any other.
    const f = runJob({ kind: 'stars', gal: 0, p: [star.x + 900, star.y, star.z], amount: 0.6, speedLy: 0, t: 0, now: [] }), at = f.ids.indexOf(star.sid); expect(f.pos[at * 4 + 3]).toBeGreaterThan(1e8);
    const sys = s.cat.system(`0/${star.sid}`)!; expect(sys.bodies[0].type).toMatch(/neutron|pulsar|blackHole/); expect(sys.byKey.has('n0')).toBe(true); expect(mayHarm(sys)).toBe(true); expect(hasDiscovery(star)).toBe(false);
    s.setTarget(id); expect(s.target).toBe(id); s.setState(new WarpState(id, true)); let done = false; s.events.on('arrived', () => { done = true; });
    for (let i = 0; i < 200 * 60 && !done; i++) s.step(1 / 60, NO_INPUT); for (let i = 0; i < 30; i++) s.step(1 / 60, NO_INPUT);
    expect(done).toBe(true); expect(s.visited.has(id)).toBe(true); expect(s.cat.starObj(0, star).type).toBe(sys.bodies[0].type); expect(s.director.possible('nova')).toBe(false); expect(s.director.possible('impact')).toBe(false);
  }, 60000);
  it('are stars of their own: no star of the earlier versions has exploded', () => {
    for (const layer of [0, 1, 2, 3, 4, 5]) for (const s of starsNear(G, HOME, [20, 40, 90, 400, 3000, 300][layer], [layer])) expect(s.nova).toBeUndefined();
    let n = 0; for (let x = -14; x < 14; x++) for (let z = -14; z < 14; z++) for (const s of cellStars(G, NOVA_LAYER, x, 0, z)) { expect(s.nova).toBeLessThan(0); n++; } expect(n).toBeGreaterThan(5);
  });
});

describe('planets without a star (U22)', () => {
  const near = (s: Sim, r = 40): StarRec => { const all = s.cat.rogues(0, [-25000, 20, 2000], r); return all.find((x) => len(sub([x.x, x.y, x.z], [-25000, 20, 2000])) < r - 8 && all.every((y) => y === x || len(sub([x.x, x.y, x.z], [y.x, y.y, y.z])) > 5.2))!; };
  it('are felt by a slow ship, can be found by following the pull, and nothing gives them away before', () => {
    const s = mk(), rec = near(s), id = `0/${rec.sid}#0`, at: V3 = [rec.x, rec.y, rec.z], from = add(at, mul(norm([1, 0.2, 0.4]), 1.6)); let felt = 0; s.events.on('pull', () => felt++);
    expect(s.cat.lookup(id)).toBeNull(); expect(s.cat.nearest('rogue', s.loc, 0, 5)).toHaveLength(0); s.setTarget(id); expect(s.target).toBeNull();
    s.state = new CruiseState(); s.place({ gal: 0, sys: null, body: null, p: add(at, mul(norm([1, 0.2, 0.4]), 3)) }, [0, 0, 0, 1]); for (let i = 0; i < 30; i++) s.step(1 / 30, NO_INPUT); expect(s.director.notice()).toBeNull();
    s.place({ gal: 0, sys: null, body: null, p: from }, [0, 0, 0, 1]); let found = ''; s.events.on('discovered', (e) => { found = e.id; });
    for (let i = 0; i < 240 * 30 && !found; i++) { const n = s.director.notice(); if (n) { expect(n.kind).toBe('pull'); s.q = qLook(norm(n.rel), [0, 1, 0]); } s.step(1 / 30, { ...NO_INPUT, thrust: true, look: s.q }); }
    s.step(1 / 30, NO_INPUT); expect(felt).toBe(1); expect(found).toBe(id); expect(s.cat.lookup(id)!.type).toBe('rogue'); expect(s.director.notice()).toBeNull(); expect(s.cat.nearest('rogue', s.loc, 0, 5).map((o) => o.id)).toEqual([id]);
    s.setState(new OrbitState(id)); for (let i = 0; i < 40 * 30; i++) s.step(1 / 30, NO_INPUT); expect((s.state as OrbitState).settled).toBe(true); expect(s.loc.sys).toBe(`0/${rec.sid}`);
    expect(s.director.possible('aliens')).toBe(false);
  }, 60000);
  it('stay in the same place in a new session and travel in a save code', async () => {
    const a = game(), rec = near(a.sim), id = `0/${rec.sid}#0`, sys = a.sim.cat.system(`0/${rec.sid}`)!; a.sim.cat.known.add(id); a.journal.push({ id, play: 10, date: 1.7e12 }); a.sim.setTarget(id);
    const b = game(); apply(b, await decodeCode(await encodeCode(capture(a, new StableTracker(), 'full'))));
    expect(b.journal.map((j) => j.id)).toEqual([id]); expect(b.sim.target).toBe(id); const o = b.sim.cat.system(`0/${rec.sid}`)!; expect(o.pos).toEqual(sys.pos); expect(o.bodies[0].planet).toEqual(sys.bodies[0].planet); expect(o.bodies[0].radius).toBe(sys.bodies[0].radius);
  });
  it('are of several kinds and never close to a star', () => {
    const c = new Catalog(), kinds = new Set<string>(); let auroras = 0;
    for (const r of c.rogues(0, [-25000, 20, 2000], 60)) { const b = c.system(`0/${r.sid}`)!.bodies[0]; kinds.add(b.planet!.kind); if (b.planet!.kind === 'ice' && b.planet!.atm) auroras++; expect(b.hidden).toBe(true); expect(starsNear(G, [r.x, r.y, r.z], 0.79, [0, 1, 2, 3])).toHaveLength(0); }
    expect(kinds.has('lava')).toBe(true); expect(kinds.has('ice')).toBe(true); expect(auroras).toBeGreaterThan(3);
  });
});

describe('dimming stars (U23)', () => {
  it('are those with a structure around them and a few ordinary ones', () => {
    let around = 0, plain = 0, all = 0;
    for (const s of starsNear(G, [-20000, 0, 3000], 60, [0, 1, 2])) {
      if (s.real !== undefined) continue; all++; const m = generateSystem(0, s).byKey.get('m0'), b = beatOf(0, s);
      if (m && !m.orbit) { around++; expect(b, s.sid).not.toBeNull(); expect(b![3]).toBe(m.mega!.state === 'intact' ? 1 : 2); if (b![3] === 1) expect(1 / b![0]).toBeCloseTo(m.mega!.turn, 6); expect(b![1]).toBeLessThan(0.2); } else if (b) plain++;
    }
    expect(around).toBeGreaterThan(8); expect(plain).toBeGreaterThan(around * 0.3); expect(plain / all).toBeLessThan(0.04);
  });
  it('shine evenly from afar, and the interface never mentions them', () => {
    const f = runJob({ kind: 'stars', gal: 0, p: [-20000, 0, 3000], amount: 1, speedLy: 0, t: 0, now: [] }); let n = 0;
    for (let i = 0; i < f.count; i++) if (f.beat[i * 4 + 1] > 0) { n++; expect(Math.hypot(f.pos[i * 4], f.pos[i * 4 + 1], f.pos[i * 4 + 2])).toBeLessThan(35.5); }
    expect(n).toBeGreaterThan(0); expect(Object.values(en).filter((x) => /flicker|dimm|dips/i.test(x))).toEqual([]);
  });
});
