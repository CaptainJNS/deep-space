import { describe, expect, it } from 'vitest';
import { Autopilot } from '../src/autopilot/autopilot';
import { len, mul, norm, qLook, sub, type V3 } from '../src/core/math';
import { Rng } from '../src/core/rng';
import { TIME_SCALE } from '../src/core/time';
import { anchorAt, visitorPlace, visitorPlan } from '../src/events/aliens';
import { SHARES } from '../src/events/director';
import { NO_INPUT, Sim } from '../src/flight/sim';
import { placeAtStart } from '../src/flight/start';
import { CruiseState, OrbitState, WarpState } from '../src/flight/states';
import { Route } from '../src/navigation/route';
import { decodeCode, encodeCode } from '../src/save/codec';
import { apply, capture, StableTracker, type Game } from '../src/save/progress';
import { systemKm } from '../src/space/frames';
import { Catalog } from '../src/universe/catalog';
import { age, canExplode, collisions, impactTime, isDisaster, mayHarm, NOVA, type EventKind } from '../src/universe/fate';
import { getGalaxy } from '../src/universe/galaxies';
import { starsNear } from '../src/universe/stars';
import { bodyPositions } from '../src/universe/system';
import type { System } from '../src/universe/types';

function game(seed = 1): Game {
  const sim = new Sim(new Catalog()); placeAtStart(sim); const r = new Rng(seed); sim.director.rnd = () => r.f(); sim.director.reset();
  const route = new Route(); return { sim, route, autopilot: new Autopilot(sim, route), journal: [] };
}
const G = getGalaxy(0)!, HERE: V3 = [-25000, 20, 2000];
const all = (cat: Catalog, layers: number[], range: number, ok: (s: System) => boolean) => starsNear(G, HERE, range, layers).map((s) => cat.systemOf(0, s)).filter(ok);
const novaSystems = (cat: Catalog) => all(cat, [2, 3, 4], 300, (s) => mayHarm(s) && canExplode(s) && s.bodies.filter((b) => b.planet && !b.parent).length > 2);
const crashSystems = (cat: Catalog) => all(cat, [1], 90, (s) => mayHarm(s) && collisions(s).length > 0);
function visit(sim: Sim, sys: System, key = '0', far = 1) { const b = sys.byKey.get(key)!; sim.setState(new OrbitState(b.id)); sim.place({ gal: 0, sys: sys.id, body: key, p: [0, b.arrive * 0.3 * far, b.arrive * far] }, [0, 0, 0, 1]); }
/** The clock of the world runs, nobody touches the ship: enough for the choice of events. */
function drift(sim: Sim, minutes: number, each?: () => void) { const dt = 0.5; for (let i = 0; i < minutes * 120; i++) { sim.t += dt * TIME_SCALE; sim.playTime += dt; (sim as unknown as { follow(): void }).follow(); sim.refresh(); sim.director.step(dt); each?.(); } }
const fly = (sim: Sim, s: number, each?: () => void) => { for (let i = 0; i < s * 30; i++) { sim.step(1 / 30, NO_INPUT); each?.(); } };
/** A day's journey: a new system every ten minutes. */
function journey(g: Game, hours: number, stops: System[]) { const cruise = g.sim.state; for (let i = 0; i < hours * 6; i++) { visit(g.sim, stops[i % stops.length]); g.sim.state = cruise; drift(g.sim, 10); } }
const looks = (sys: System) => sys.bodies.filter((b) => !b.nova).map((b) => [b.key, b.type, b.name, Math.round(b.radius), b.planet?.kind, b.planet?.seed, b.ring && Math.round(b.ring.outer)]);

describe('random events (U18)', () => {
  it('come every 30-40 minutes on average, in about the right shares', () => {
    const cat = new Catalog(), novas = novaSystems(cat), crashes = crashSystems(cat), count = new Map<EventKind, number>(); let hours = 0, n = 0;
    for (let k = 0; k < 4; k++) {
      const g = game(k + 1), stops = crashes.slice(0, 40).flatMap((s, i) => (i % 3 ? [s] : [s, novas[i % novas.length]])).map((s) => g.sim.cat.system(s.id)!);
      journey(g, 10, stops); hours += 10; const list = g.sim.cat.events; n += list.length;
      expect((10 * 60) / list.length).toBeGreaterThan(29); expect((10 * 60) / list.length).toBeLessThan(43);
      for (let i = 1; i < list.length; i++) expect(list[i].play - list[i - 1].play).toBeGreaterThan(8 * 60);
      for (const e of list) count.set(e.kind, (count.get(e.kind) ?? 0) + 1);
    }
    expect((hours * 60) / n).toBeGreaterThan(30); expect((hours * 60) / n).toBeLessThan(40);
    for (const k of Object.keys(SHARES) as EventKind[]) expect(Math.abs((count.get(k) ?? 0) / n - SHARES[k])).toBeLessThan(0.13);
  }, 60000);
  it('bring no disasters when they are switched off, and never at home or near secrets', () => {
    const g = game(3), cat = g.sim.cat, novas = novaSystems(cat); g.sim.director.disasters = false;
    journey(g, 10, [...novas.slice(0, 8), ...crashSystems(cat).slice(0, 8)]);
    expect(g.sim.cat.events.length).toBeGreaterThan(12); expect(g.sim.cat.events.some((e) => isDisaster(e.kind))).toBe(false);
    const h = game(4), secret = all(h.sim.cat, [1, 2], 60, (s) => s.bodies.some((b) => b.hidden)).slice(0, 12), d = h.sim.director;
    for (const s of [h.sim.cat.system('0/r0')!, h.sim.cat.system('0/c')!, ...secret]) { visit(h.sim, s); expect(d.possible('nova')).toBe(false); expect(d.possible('impact')).toBe(false); expect(d.announce('nova')).toBe(false); }
    journey(h, 10, [h.sim.cat.system('0/r0')!, ...secret]); expect(h.sim.cat.events.some((e) => isDisaster(e.kind))).toBe(false);
  }, 60000);
  it('do not start during a warp or in another system', () => {
    const g = game(5), { sim } = g, [a, b] = crashSystems(sim.cat); visit(sim, a); fly(sim, 1);
    expect(sim.director.announce('impact', 3)).toBe(true); sim.setState(new WarpState(b.id + '#0', true)); let started = 0; sim.events.on('event', () => started++);
    fly(sim, 60); expect(started).toBe(0); expect(sim.cat.events).toHaveLength(0); expect(sim.director.pending).toBeNull();
  });
});

describe('star explosion', () => {
  it('raises the shields before the flash at any distance and leaves the ship where it was', () => {
    const sys0 = novaSystems(new Catalog())[1];
    for (const far of [1, 30, 900]) {
      const g = game(6), { sim } = g, sys = sim.cat.system(sys0.id)!; visit(sim, sys, '0', far); if (far > 1) sim.state = new CruiseState(); fly(sim, 1); const from = systemKm(sim.cat, sim.loc, sim.t), id = sim.state.id;
      let level = -1; expect(sim.director.announce('nova', 2)).toBe(true);
      const rec = sim.director.pending!; fly(sim, 2 + NOVA.flash + 1, () => { if (level < 0 && sim.cat.events.length && age(sim.cat.events[0], sim.t) >= NOVA.flash) level = sim.director.shield.level; });
      expect(sim.cat.events[0].sys).toBe(rec.sys); expect(level).toBeGreaterThan(0.95);
      let heat = 0; fly(sim, 180, () => { heat = Math.max(heat, sim.director.shield.heat); });
      if (far === 1) { expect(heat).toBeGreaterThan(0.9); expect(sim.state.id).toBe(id); expect(Math.abs(len(systemKm(sim.cat, sim.loc, sim.t)) / len(from) - 1)).toBeLessThan(0.06); }
      expect(sim.system!.bodies[0].type).toMatch(/pulsar|neutron|blackHole/); expect(sim.system!.byKey.has('n0')).toBe(true);
      fly(sim, 60); expect(sim.director.shield.level).toBeLessThan(0.02);
    }
  }, 40000);
  it('does not move a free ship and does not take the controls away', () => {
    const sys0 = novaSystems(new Catalog())[0], run = (event: boolean) => {
      const { sim } = game(7), sys = sim.cat.system(sys0.id)!, p = sys.bodies.find((b) => b.planet && !b.parent)!; visit(sim, sys, p.key, 1.5); sim.state = new CruiseState();
      if (event) sim.director.announce('nova', 1); fly(sim, 60); const at = systemKm(sim.cat, sim.loc, sim.t);
      for (let i = 0; i < 90; i++) sim.step(1 / 30, { ...NO_INPUT, thrust: true, look: sim.q }); return { at, speed: sim.speed };
    };
    const a = run(false), b = run(true); expect(b.speed).toBeGreaterThan(0); expect(len(sub(a.at, b.at))).toBeLessThan(len(a.at) * 0.02);
  }, 20000);
  it('destroys close planets, scorches distant ones and stays that way', async () => {
    const g = game(8), { sim } = g, sys = sim.cat.system(novaSystems(sim.cat)[0].id)!, before = sys.bodies.filter((b) => b.planet && !b.parent).sort((x, y) => x.orbit!.a - y.orbit!.a), first = before[0], last = before[before.length - 1];
    visit(sim, sys, last.key, 2); fly(sim, 0.2); sim.setTarget(first.id); g.route.set([first.id, last.id]); sim.director.announce('nova', 1);
    fly(sim, 50, () => g.route.mend(sim.cat)); const half = looks(sim.system!); fly(sim, 100, () => g.route.mend(sim.cat)); const now = sim.system!;
    expect(now.byKey.has(first.key)).toBe(false); expect(now.byKey.get(last.key)!.planet!.seed === last.planet!.seed).toBe(true); expect(now.byKey.get(last.key)).not.toBe(last);
    expect(sim.target).toBe(`${sys.id}#d${first.key}`); expect(g.route.stops[0]).toBe(`${sys.id}#d${first.key}`);
    // The map and the search see a compact object now.
    expect(sim.cat.starObj(0, sys.star.sid ? starsNear(G, HERE, 300, [2, 3, 4]).find((s) => `0/${s.sid}` === sys.id)! : sys.star).type).toBe(now.bodies[0].type);
    const h = game(9), code = await encodeCode(capture(g, new StableTracker(), 'full')); apply(h, await decodeCode(code));
    expect(looks(h.sim.cat.system(sys.id)!)).toEqual(looks(now)); expect(h.sim.cat.events).toEqual(sim.cat.events.map((e) => ({ ...e, date: Math.floor(e.date / 1000) * 1000 }))); expect(half).not.toEqual(looks(now));
    // Leaving in the middle and coming back shows the same as staying.
    const k = game(8), s2 = k.sim.cat.system(sys.id)!; visit(k.sim, s2, last.key, 2); fly(k.sim, 0.2); k.sim.director.announce('nova', 1); fly(k.sim, 20); const other = crashSystems(k.sim.cat)[0]; visit(k.sim, other); fly(k.sim, 130.2);
    expect(looks(k.sim.cat.system(sys.id)!)).toEqual(looks(now));
  }, 40000);
});

describe('collision', () => {
  it('keeps the ship at a distance, smoothly, and leaves lava and debris', () => {
    const cat = new Catalog(); let moons = 0, pairs = 0;
    for (const base of crashSystems(cat)) {
      const c = collisions(base)[0], moon = c.a.includes('.'); if (moon ? moons >= 2 : pairs >= 2) continue; if (moon) moons++; else pairs++;
      const g = game(10), { sim } = g, sys = sim.cat.system(base.id)!, goal = sys.byKey.get(c.b)!; visit(sim, sys, c.b, 0.6); fly(sim, 2); const start = len(sim.loc.p);
      sim.director.rnd = () => 0; expect(sim.director.announce('impact', 2)).toBe(true); expect(sim.director.pending!.b).toBe(c.b);
      const T = impactTime({ a: c.a } as never); let v = sim.velocity(), at = systemKm(sim.cat, sim.loc, sim.t), jerk = 0, close = Infinity, hit = 0; void v;
      fly(sim, T + 20, () => {
        const p = systemKm(sim.cat, sim.loc, sim.t), centre = bodyPositions(sim.system!, sim.t).get(c.b)!, d = len(sub(p, centre)); jerk = Math.max(jerk, Math.abs(d - len(sub(at, centre))) / goal.radius); at = p;
        const e = sim.cat.events[0], s = e ? age(e, sim.t) : -1; if (s > T - 1 && s < T) close = Math.min(close, d / goal.radius);
        const m = sim.system!.byKey.get(c.a); if (m && s > T && s < T + 2) hit = len(sub(bodyPositions(sim.system!, sim.t).get(c.a)!, centre)) / (goal.radius + m.radius);
      });
      expect(start / goal.radius).toBeLessThan(9); expect(close).toBeGreaterThan(5.5); expect(jerk).toBeLessThan(0.05); expect(hit).toBeGreaterThan(0.3); expect(hit).toBeLessThan(1.05);
      // As soon as it is over the ship may fly right up to what is left.
      expect(sim.director.lowest(c.b)).toBe(0);
      sim.state = new CruiseState(); for (let i = 0; i < 60 * 45; i++) { const q = qLook(norm(mul(sim.loc.p, -1)), [0, 1, 0]); sim.step(1 / 60, { ...NO_INPUT, thrust: true, look: q }); }
      expect(sim.loc.body).toBe(c.b); expect(len(sim.loc.p) / goal.radius).toBeLessThan(1.03);
      const now = sim.system!, left = now.byKey.get(c.b)!; expect(now.byKey.has(c.a)).toBe(false); expect(left.planet!.kind).toBe('lava'); expect(left.ring!.outer).toBeGreaterThan(goal.radius * 1.5);
    }
    expect(moons + pairs).toBeGreaterThan(2);
  }, 60000);
});

describe('flybys', () => {
  it('bring visitors of at least four kinds past the ship, never through a planet', () => {
    const kinds = new Set<string>(), sizes: number[] = []; let blocked = 0;
    for (let i = 0; i < 40; i++) {
      const g = game(100 + i), { sim } = g, list = crashSystems(sim.cat), sys = list[i % list.length], b = sys.bodies.filter((x) => x.planet)[0]; visit(sim, sys, b.key); if (i % 2) sim.state = new CruiseState(); fly(sim, 14);
      expect(sim.director.announce('aliens', 1)).toBe(true); fly(sim, 1.2); const e = sim.cat.events[0], v = visitorPlan(e); kinds.add(v.kind); sizes.push(v.size); let near = Infinity, hits = 0;
      for (let k = 0; k < 125; k++) { fly(sim, 1); const s = age(e, sim.t), c = sub(visitorPlace(e, s).p, sub(sim.relToFrame(e.body ?? null).map((x) => -x) as V3, anchorAt(e, s))); near = Math.min(near, len(c)); for (const q of sim.contacts) if (len([c[0] + q.rel[0], c[1] + q.rel[1], c[2] + q.rel[2]]) < q.body.radius + v.size) hits++; }
      expect(near / v.size).toBeLessThan(10); expect(near / v.size).toBeGreaterThan(1.2); if (hits) blocked++;
    }
    expect(kinds.size).toBeGreaterThanOrEqual(4); expect(Math.min(...sizes)).toBeLessThan(1); expect(Math.max(...sizes)).toBeGreaterThan(300); expect(blocked).toBeLessThanOrEqual(2);
  }, 60000);
  it('let the ship fly alongside a giant comet, which then disappears', () => {
    const g = game(20), { sim } = g, sys = crashSystems(sim.cat)[0], b = sys.bodies.find((x) => x.planet)!; visit(sim, sys, b.key); fly(sim, 1);
    expect(sim.director.announce('comet', 1)).toBe(true); fly(sim, 100); const c = sim.system!.byKey.get('gc')!; expect(c.radius).toBeGreaterThan(100); expect(c.radius).toBeLessThan(600);
    sim.setState(new OrbitState(c.id)); let settled = 0; fly(sim, 90, () => { if (sim.state instanceof OrbitState && sim.state.settled) settled++; });
    expect(settled).toBeGreaterThan(60); expect(sim.loc.body).toBe('gc'); expect(len(sim.loc.p) / c.radius).toBeLessThan(30);
    fly(sim, 400); expect(sim.system!.byKey.has('gc')).toBe(false); expect(sim.state.id).toBe('cruise'); expect(norm(sim.loc.p).every(Number.isFinite)).toBe(true);
  }, 40000);
});
