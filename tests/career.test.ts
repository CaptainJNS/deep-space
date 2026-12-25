import { describe, expect, it } from 'vitest';
import { Autopilot } from '../src/autopilot/autopilot';
import { SHIPS } from '../src/career/balance';
import { Career } from '../src/career/career';
import { portId, startColonies } from '../src/career/colony';
import { newShip, traits, upgradePrice, warpFuel, type Ship } from '../src/career/ships';
import { len, mul, norm, qLook } from '../src/core/math';
import { NO_INPUT, Sim } from '../src/flight/sim';
import { placeAtStart } from '../src/flight/start';
import { CruiseState, OrbitState, WarpState } from '../src/flight/states';
import { Route } from '../src/navigation/route';
import { decodeSync, encodeSync, SaveError } from '../src/save/codec';
import { apply, capture, StableTracker, type Game } from '../src/save/progress';
import { SHIP_IDS } from '../src/ships/look';
import { Catalog } from '../src/universe/catalog';

export function world(colony = true) {
  const sim = new Sim(new Catalog()), route = new Route(), autopilot = new Autopilot(sim, route), career = colony ? new Career(sim, route) : null;
  career?.install(); placeAtStart(sim); sim.director.due = 1e9;
  return { sim, route, autopilot, journal: [], career } as Game & { career: Career };
}
const fly = (g: Game, until: () => boolean, most = 200) => { for (let i = 0; i < most * 30 && !until(); i++) { g.sim.step(1 / 30, NO_INPUT); g.career?.step(1 / 30); } return until(); };
const near = (g: Game, id: string) => { const o = g.sim.cat.resolve(id)!, p = mul(norm([1, 0.3, 0.2]), o.arrive * 1.2); g.sim.setState(new CruiseState()); g.sim.place({ ...g.sim.cat.locOf(o), p }, qLook(mul(p, -1), [0, 1, 0])); };

describe('colonies', () => {
  it('stand at real places, and Exploration never sees them', () => {
    const { sim } = world(), plain = new Catalog();
    for (const c of startColonies().values()) {
      const y = sim.cat.system(c.id)!; expect(y?.id, c.name).toBe(c.id); if (c.body) expect(y.byKey.has(c.body), c.name).toBe(true);
      const b = y.byKey.get('p0')!; expect(b, c.name).toBeTruthy(); expect(sim.cat.lookup(portId(c.id))?.name).toBe(c.name);
      // Above the surface, outside the rings and clear of the moons.
      if (c.body) { const h = y.byKey.get(c.body)!; expect(b.orbit!.a).toBeGreaterThan(h.clearance * 1.3); if (h.ring) expect(b.orbit!.a).toBeGreaterThan(h.ring.outer); for (const m of y.bodies) if (m.parent === h.key && m !== b) expect(Math.abs(m.orbit!.a - b.orbit!.a), `${c.name} ${m.key}`).toBeGreaterThan(m.clearance * 1.5); }
      expect(plain.system(c.id)!.byKey.has('p0')).toBe(false);
      expect(plain.system(c.id)!.bodies.length).toBe(y.bodies.length - 1);
    }
  });
});

describe('fuel', () => {
  it('takes the ship as far as the forecast says', () => {
    for (const type of SHIP_IDS) for (const to of ['0/r0#5', portId('0/r6'), portId('0/1.-1346.5.18.0'), 'G0', portId('1/1.1108.-1280.366.3')]) {
      const g = world(), { career, sim } = g; Object.assign(career.ship, newShip(1, type)); const f = career.forecast(to)!; if (to[0] === 'G') continue;
      expect(f.need, `${type} ${to}`).toBeLessThanOrEqual(career.ship.fuel); const was = career.ship.fuel; sim.setTarget(to); sim.setState(new OrbitState(to)); expect(fly(g, () => sim.state instanceof OrbitState && sim.state.settled), `${type} ${to}`).toBe(true);
      expect(Math.abs(was - career.ship.fuel - f.need) / f.need, `${type} ${to}`).toBeLessThan(0.05);
    }
  });
  it('is not wasted by a warp that was broken off, and none starts without it', () => {
    const g = world(), { career, sim } = g, to = portId('0/r6'), f = career.forecast(to)!.need;
    sim.setState(new WarpState(to, true)); fly(g, () => false, 8); sim.setState(new CruiseState()); const half = career.ship.fuel; expect(half).toBeLessThan(130); sim.setState(new WarpState(to, true)); fly(g, () => sim.state.id === 'cruise');
    expect(130 - career.ship.fuel).toBeLessThan(f + 2.5);
    let refused = 0; career.events.on('noFuel', () => refused++); career.ship.fuel = 1; sim.setState(new WarpState('0/r0#3', true)); sim.step(1 / 30, NO_INPUT); expect(sim.state.id).toBe('cruise'); expect(refused).toBe(1);
    sim.setState(new OrbitState('0/r0#3')); sim.step(1 / 30, NO_INPUT); expect(sim.state.id).toBe('cruise'); expect(career.ship.fuel).toBe(1);
  });
  it('grows evenly with the way', () => { for (let i = -3; i < 7; i += 0.05) expect(warpFuel(10 ** (i + 0.05))).toBeGreaterThanOrEqual(warpFuel(10 ** i)); expect([warpFuel(0.001), warpFuel(100), warpFuel(1000), warpFuel(1e5), warpFuel(3e6)]).toEqual([2, 6, 10, 20, 50]); });
});

describe('ships', () => {
  it('no set of improvements reaches the next type', () => {
    const all = (type: Ship['type']) => { const out: ReturnType<typeof traits>[] = [], s = newShip(1, type), top = type === 'fighter' ? 1 : 3; for (let i = 0; i < 1024; i++) { const u = [i & 3, (i >> 2) & 3, (i >> 4) & 3, (i >> 6) & 3, (i >> 8) & 3]; if (u.reduce((a, b) => a + b) > 6 || u[4] > top) continue; [s.up.engine, s.up.tank, s.up.shield, s.up.perk, s.up.cabin] = u; out.push(traits(s)); } return out; };
    const span = Object.fromEntries(SHIP_IDS.map((t) => { const l = all(t), r = (f: (x: ReturnType<typeof traits>) => number) => [Math.min(...l.map(f)), Math.max(...l.map(f))]; return [t, { speed: r((x) => x.speed), tank: r((x) => x.tank), shield: r((x) => x.shield) }]; })) as Record<Ship['type'], Record<'speed' | 'tank' | 'shield', number[]>>;
    for (const k of ['speed', 'tank', 'shield'] as const) { const order = [...SHIP_IDS].sort((a, b) => SHIPS[a][k] - SHIPS[b][k]); for (let i = 1; i < 4; i++) if (SHIPS[order[i - 1]][k] < SHIPS[order[i]][k]) expect(span[order[i - 1]][k][1], `${k}: ${order[i - 1]} against ${order[i]}`).toBeLessThan(SHIPS[order[i]][k]); }
    expect(upgradePrice(0) + upgradePrice(1) + upgradePrice(2)).toBe(7400);
  });
  it('the shield falls first and comes back, then the hull, then the rescuers come', () => {
    const g = world(), { career, sim } = g; near(g, '0/r0#4'); career.hurt(50, 'weapon'); expect(career.ship.shield).toBe(70); expect(career.ship.hull).toBe(100); fly(g, () => false, 5); expect(career.ship.shield).toBe(70); fly(g, () => false, 11); expect(career.ship.shield).toBeGreaterThan(90);
    let to = ''; career.events.on('tow', (x) => { to = x.to; }); career.ship.hold = [{ good: 'water', n: 3, cost: 10, from: null, loot: false }]; career.hurt(1000, 'weapon'); expect(career.ship.hull).toBe(0); sim.step(1 / 30, NO_INPUT); career.step(1 / 30);
    expect(to).toBe('0/r0'); expect(career.ship.hull).toBe(30); expect(career.ship.hold).toEqual([]); expect(career.s.credits).toBe(0); expect(career.s.debt).toBe(50);
    for (let i = 0; i < 30; i++) career.tow(true); expect(career.s.debt).toBe(3000); expect(career.ship.fuel).toBeGreaterThan(30);
  });
  it('a dangerous pass charges one free warp', () => {
    const g = world(), { career, sim } = g; near(g, '0/r0#0'); const sun = sim.contacts.find((c) => c.body.key === '0')!, d = sun.body.boundary + sun.body.radius * 0.1; sim.place({ gal: 0, sys: '0/r0', body: '0', p: mul(norm([1, 0.2, 0]), d) }, sim.q);
    for (let i = 0; i < 9 * 30; i++) { sim.playTime += 1 / 30; career.step(1 / 30); } expect(career.daring).toBe(true); expect(career.ship.shield).toBeGreaterThan(20); expect(career.ship.hull).toBe(100); expect(career.forecast(portId('0/r6'))!.need).toBe(0);
    const f = career.ship.fuel; sim.setState(new WarpState(portId('0/r6'), true)); fly(g, () => false, 1); expect(career.pace).toBeCloseTo(1.5); fly(g, () => sim.state.id === 'cruise'); expect(career.ship.fuel).toBe(f); expect(career.pace).toBe(1);
  });
});

describe('saves of two modes', () => {
  it('keep everything and never mix', () => {
    const g = world(), { career, sim } = g; career.s.credits = 777; career.s.reputation = 260; career.burn(20.5); sim.setTarget(portId('0/r2')); g.route.aim(portId('0/r2')); career.touch({ ...career.colony('0/r5')!, level: 3 });
    const code = encodeSync(capture(g, new StableTracker(), 'full')); expect(code.startsWith('DS3-')).toBe(true); const h = world(); apply(h, decodeSync(code));
    expect(h.career.s).toEqual({ ...career.s, ships: career.s.ships }); expect(h.sim.target).toBe(portId('0/r2')); expect(h.career.colony('0/r5')!.level).toBe(3); expect(h.sim.cat.system('0/r5')!.byKey.get('p0')!.port!.level).toBe(3);
    const plain = world(false), old = encodeSync(capture(plain, new StableTracker(), 'full')); expect(old.startsWith('DS2-')).toBe(true);
    for (const [a, b] of [[plain, code], [h, old]] as const) { let e: unknown; try { apply(a, decodeSync(b)); } catch (x) { e = x; } expect((e as SaveError).code).toBe('mode'); }
  });
  it('survive any nonsense', () => {
    const g = world(); for (const raw of [null, 5, [], {}, { ships: 'x', credits: 'NaN', quests: [{ kind: 'survey' }] }, { credits: -5, ships: [{ type: 'fighter', hull: 1e9, hold: [{ good: 'food', n: 999 }], up: { engine: 99, shield: 99 } }], active: 77, attitude: { reach: 1e9 }, colonies: [{ id: '0/zz' }, { id: '0/r3', mine: true, name: '<b>\u202e@x', level: 9 }] }]) {
      g.career.read(raw); expect(g.career.ship).toBeTruthy(); expect(g.career.volume()).toBeLessThanOrEqual(g.career.traits.hold); expect(g.career.s.credits).toBeGreaterThanOrEqual(0); JSON.parse(g.career.write());
    }
    expect(g.career.colony('0/r3')!.name).toBe('<b>@x'); expect(g.career.ship.up).toMatchObject({ engine: 3, tank: 0, shield: 3 }); expect(len(g.sim.loc.p)).toBeGreaterThan(0);
  });
});
