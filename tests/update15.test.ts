import { describe, expect, it } from 'vitest';
import { Autopilot } from '../src/autopilot/autopilot';
import { len, mad, mul, norm, qLook, sub, type V3 } from '../src/core/math';
import { hash } from '../src/core/rng';
import { NO_INPUT, Sim } from '../src/flight/sim';
import { placeAtStart } from '../src/flight/start';
import { CruiseState, WarpState } from '../src/flight/states';
import { Course } from '../src/navigation/course';
import { MAX_STOPS, Route } from '../src/navigation/route';
import { decodeCode, encodeCode } from '../src/save/codec';
import { capture, StableTracker } from '../src/save/progress';
import { Catalog } from '../src/universe/catalog';
import { getGalaxy } from '../src/universe/galaxies';
import { megaDistance, megaParams, SKIN } from '../src/universe/mega';
import { starsNear } from '../src/universe/stars';
import { HULL } from '../src/universe/system';
import type { Body } from '../src/universe/types';

const DT = 1 / 60, E = '0/r0#3', MARS = '0/r0#4', JUP = '0/r0#5', SAT = '0/r0#6', SUN = '0/r0#0';
const mk = () => { const sim = new Sim(new Catalog()); placeAtStart(sim); const route = new Route(); return { sim, route, course: new Course(sim, route) }; };
const warp = (g: ReturnType<typeof mk>) => { g.sim.setState(new WarpState(g.sim.target!, false)); for (let i = 0; i < 60 * 90 && g.sim.state.id === 'warp'; i++) { g.sim.step(DT, { ...NO_INPUT, warp: true }); g.course.update(); } };

describe('target and route (U40, U41)', () => {
  it('takes several objects added by hand, in their order', () => {
    const { sim, route, course } = mk();
    for (const id of [MARS, JUP, SAT, JUP]) expect(course.add(id)).toBe(true);
    expect(route.stops).toEqual([MARS, JUP, SAT]); expect(sim.target).toBe(MARS); expect(course.add('nowhere')).toBe(false);
  });
  it('puts a chosen target first and keeps the rest behind it', () => {
    const { sim, route, course } = mk(); course.add(MARS); course.add(JUP); course.aim(SAT);
    expect(route.stops).toEqual([SAT, MARS, JUP]); expect(sim.target).toBe(SAT); expect(route.current).toBe(SAT);
    course.aim(JUP); expect(route.stops).toEqual([JUP, SAT, MARS]);
  });
  it('never lets target and route part, whatever is done to the route', () => {
    const { sim, route, course } = mk(); for (const id of [MARS, JUP, SAT]) course.add(id);
    course.edit((r) => r.move(1, -1)); expect(sim.target).toBe(JUP);
    course.edit((r) => r.remove(0)); expect(sim.target).toBe(MARS);
    course.release(); expect(route.stops).toEqual([SAT]); expect(sim.target).toBe(null); course.follow(); expect(sim.target).toBe(SAT);
    course.edit((r) => r.clear()); expect(sim.target).toBe(null);
  });
  it('goes on to the next stop after a warp by hand, and does not return to a place already reached', () => {
    const g = mk(), { sim, route, course } = g; course.add(MARS); course.add(JUP);
    warp(g); expect(course.there).toBe(true); expect(course.next()).toBe(true); expect(sim.target).toBe(JUP); expect(course.there).toBe(false);
    warp(g); expect(course.there).toBe(true); expect(course.next()).toBe(false);
    course.aim(SAT); expect(route.current).toBe(SAT); expect(route.stops.slice(route.index)).toEqual([SAT]);
  }, 30000);
  it('leads the autopilot to the chosen target first', () => {
    const { sim, route, course } = mk(), pilot = new Autopilot(sim, route); course.add(MARS); course.add(JUP); pilot.toggle(); expect(sim.target).toBe(MARS);
    course.aim(SAT); pilot.update(NO_INPUT); expect((sim.state as unknown as { target: string }).target).toBe(SAT); expect(sim.target).toBe(SAT); expect(route.stops).toEqual([SAT, MARS, JUP]);
  });
  it('keeps a long route in a save', async () => {
    const { sim, route, course } = mk(), stars = starsNear(getGalaxy(0)!, [-20000, 0, 3000], 40, [0, 1, 2]).slice(0, MAX_STOPS + 5).map((s) => `0/${s.sid}#0`);
    expect(stars.filter((id) => course.add(id)).length).toBe(MAX_STOPS);
    const d = await decodeCode(await encodeCode(capture({ sim, route, autopilot: new Autopilot(sim, route), journal: [] }, new StableTracker(), 'full')));
    expect(d.route.stops).toEqual(route.stops);
    course.aim(E); expect(route.stops.length).toBe(MAX_STOPS); expect(route.current).toBe(E);
  });
});

describe('how close the ship may come (U42)', () => {
  it.each([[E, HULL.solid], [SAT, HULL.giant], [SUN, HULL.star], ['0/r0#3.1', HULL.solid]])('%s can be approached right up to the surface', (id, k) => {
    const { sim } = mk(), o = sim.cat.resolve(id)!; sim.place({ gal: 0, sys: o.sys, body: o.key, p: mul(norm([0.4, 0.5, 0.75]), o.radius * 3) }, [0, 0, 0, 1]); sim.state = new CruiseState();
    for (let i = 0; i < 60 * 40; i++) sim.step(DT, { ...NO_INPUT, thrust: true, look: qLook(norm(sim.relTo(o)), [0, 1, 0]) });
    const r = len(sim.relTo(o)) / o.radius; expect(r).toBeGreaterThanOrEqual(k - 1e-6); expect(r).toBeLessThan(k + 0.01);
  });
  it('lets the ship through narrow openings of structures at a reasonable speed', () => {
    const cat = new Catalog(), hosts = new Map<string, string>(); for (const s of starsNear(getGalaxy(0)!, [-20000, 0, 3000], 60, [0, 1, 2])) { const y = cat.systemOf(0, s), o = y.byKey.get('m0'); if (o && !hosts.has(o.type)) hosts.set(o.type, y.id); }
    let narrow = 0; const slow: number[] = [];
    for (const id of hosts.values()) {
      const sim = new Sim(cat), sys = cat.system(id)!, old = sys.byKey.get('m0')!; let seed = 0; while (megaParams(hash(seed, 9)).state !== 'unfinished') seed++;
      const b: Body = { ...old, seed: hash(seed, 9), mega: megaParams(hash(seed, 9)), spin: 0 }, R = b.radius; sys.bodies = sys.bodies.map((x) => (x.key === 'm0' ? b : x)); sys.byKey.set('m0', b);
      let s = 7, found = 0; const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647 - 0.5;
      for (let i = 0; i < 6000 && found < 3; i++) {
        const c: V3 = [rnd() * 2.2 * R, rnd() * 2.2 * R, rnd() * 2.2 * R], gap = megaDistance(b, c, 0) / R + SKIN; if (gap < SKIN + 0.003 || gap > 0.014) continue;
        // A straight way through: free on both sides, and narrower than the old margin in the middle.
        const d = norm([rnd(), rnd(), rnd()]), free = [...Array(41)].every((_, j) => megaDistance(b, mad(c, d, (j / 20 - 1) * 0.12 * R), 0) > 0.002 * R), open = [-0.12, 0.12].every((x) => megaDistance(b, mad(c, d, x * R), 0) > 0.03 * R);
        if (!free || !open || len(c) < (b.orbit ? 0 : sys.bodies[0].radius * 1.6)) continue;
        found++; narrow++; const from = mad(c, d, -0.12 * R), to = mad(c, d, 0.12 * R);
        sim.place({ gal: 0, sys: id, body: 'm0', p: from }, qLook(d, [0, 1, 0])); sim.state = new CruiseState(); let t = 0;
        for (; t < 90; t += DT) { const rest = sub(to, sim.loc.p); if (len(rest) < 0.02 * R || len(sub(sim.loc.p, from)) > 0.24 * R) break; sim.step(DT, { ...NO_INPUT, thrust: true, look: qLook(norm(rest), [0, 1, 0]) }); }
        slow.push(t);
      }
    }
    expect(narrow).toBeGreaterThan(6); expect(Math.max(...slow), slow.map((x) => x.toFixed(0)).join()).toBeLessThan(25);
  }, 60000);
});
