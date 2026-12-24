import { describe, expect, it } from 'vitest';
import { Autopilot } from '../src/autopilot/autopilot';
import { add, cross, dot, len, mul, norm, qLook, type V3 } from '../src/core/math';
import { NO_INPUT, Sim, type FlightInput } from '../src/flight/sim';
import { placeAtStart } from '../src/flight/start';
import { OrbitState, WarpState } from '../src/flight/states';
import { Route } from '../src/navigation/route';
import { installPortals } from '../src/portals/portals';
import { Catalog } from '../src/universe/catalog';
import { boundaryDistance } from '../src/universe/shapes';
import { starsNear } from '../src/universe/stars';
import { getGalaxy } from '../src/universe/galaxies';
import type { Obj } from '../src/universe/types';

const DT = 1 / 60;
function mk() { const s = new Sim(new Catalog()); placeAtStart(s); installPortals(s); return s; }
const inp = (o: Partial<FlightInput>): FlightInput => ({ ...NO_INPUT, ...o });
const minBoundary = (s: Sim) => { s.refresh(); return Math.min(Infinity, ...s.contacts.map((c) => c.d / c.scale)); };
const face = (s: Sim, d: V3) => { s.q = qLook(norm(d), [0, 1, 0]); };

function warpTo(s: Sim, id: string, max = 200) {
  let done = false;
  const off = s.events.on('arrived', () => (done = true));
  s.setTarget(id);
  s.setState(new WarpState(id, false));
  let t = 0, worst = Infinity;
  while (!done && t < max) { s.step(DT, inp({ warp: true })); t += DT; if (s.loc.sys) worst = Math.min(worst, minBoundary(s)); }
  off();
  return { t, done, worst };
}

describe('warp', () => {
  it('reaches Mars, the nearest star and Andromeda in the planned time', () => {
    const rows: Record<string, number> = {};
    for (const [name, id, lo, hi] of [['mars', '0/r0#4', 6, 19], ['proxima', '0/r1#0', 30, 50], ['andromeda', 'G1', 35, 75]] as const) {
      const s = mk(), r = warpTo(s, id);
      rows[name] = +r.t.toFixed(1);
      expect(r.done, name).toBe(true);
      expect(r.t, name).toBeGreaterThan(lo); expect(r.t, name).toBeLessThan(hi);
      expect(r.worst, name).toBeGreaterThanOrEqual(0);
      const o = s.cat.lookup(id)!;
      expect(len(s.relTo(o)) / s.cat.resolve(id)!.arrive, name).toBeCloseTo(1, 1);
    }
    console.log('warp seconds', rows);
  });
  it('reaches a planet behind the one the ship is at, and moons, without touching anything', () => {
    for (const id of ['0/r0#1', '0/r0#5.1', '0/r0#6', '0/r0#6.1', '0/r0#4.1', '0/r0#0', '0/r0#c0', '0/r0#b0', '0/c#0', '0/r18#0', 'G5', '5/c#0', '0/R0']) {
      const s = mk(), r = warpTo(s, id);
      expect(r.done, id).toBe(true);
      expect(r.worst, id).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('cruise', () => {
  it('meets the planned travel times', () => {
    const rows: Record<string, number> = {};
    for (const [name, id, hi] of [['mars', '0/r0#4', 55], ['proxima', '0/r1#0', 150], ['andromeda', 'G1', 230]] as const) {
      const s = mk(); s.setTarget(id);
      let t = 0;
      const goal = s.cat.resolve(id)!.arrive * 1.15;
      while (t < 400 && len(s.relTo(s.cat.lookup(id)!)) > goal) {
        const rel = s.relTo(s.cat.lookup(id)!);
        // The start is on the day side: get clear of the Earth first.
        const e = s.contacts.find((c) => c.body.key === '3');
        let aim = norm(rel);
        if (e && e.d < 3e4) aim = norm(add(aim, mul(norm(e.rel), 1.2)));
        face(s, aim); s.step(DT, inp({ thrust: true })); t += DT;
      }
      rows[name] = +t.toFixed(1);
      expect(t, name).toBeLessThan(hi);
    }
    console.log('cruise seconds', rows);
  });
  it('brakes to a stop', () => {
    const s = mk(); face(s, [0, 1, 0]);
    for (let i = 0; i < 1200; i++) s.step(DT, inp({ thrust: true }));
    expect(s.speed).toBeGreaterThan(1e4);
    for (let i = 0; i < 600; i++) s.step(DT, inp({ brake: true }));
    expect(s.speed).toBe(0);
  });
});

describe('approach boundary', () => {
  const attack = (s: Sim, body: Obj, from: V3, speed: number, steps: number, dt: number) => {
    s.loc = { gal: body.gal, sys: body.sys, body: body.key, p: from };
    s.dir = norm(mul(from, -1)); face(s, s.dir);
    let worst = Infinity;
    for (let i = 0; i < steps; i++) {
      s.refresh();
      s.speed = speed;
      s.advance(mul(s.dir, speed), dt, i % 2 === 0, true); // with and without the soft limiter
      const rel = mul(s.relTo(body), -1);
      worst = Math.min(worst, boundaryDistance(body.body!, rel, s.t));
    }
    return worst;
  };
  it('cannot be breached at any speed', () => {
    const s = mk();
    for (const id of ['0/r0#3', '0/r0#0', '0/r0#5', '0/r0#4.1', '0/r18#0', '0/c#0', '0/r15#0']) {
      const o = s.cat.resolve(id)!;
      for (const v of [1, 1e2, 1e4, 1e6, 1e9, 1e13, 1e17]) for (const dt of [1 / 144, 1 / 20]) {
        const from = mul(norm([0.3, 0.5, 0.8]), o.boundary * 1.5);
        expect(attack(s, o, from, v, 40, dt), `${id} at ${v}`).toBeGreaterThanOrEqual(-1e-6);
      }
    }
  });
  it('holds for solid parts of megastructures while openings stay passable', () => {
    const s = mk(), seen = new Set<string>();
    for (const st of starsNear(getGalaxy(0)!, [-20000, 0, 3000], 60, [0, 1, 2])) {
      const sys = s.cat.systemOf(0, st), m = sys.byKey.get('m0');
      if (!m || seen.has(m.type)) continue;
      seen.add(m.type);
      const o = s.cat.bodyObj(sys, m);
      for (let k = 0; k < 40; k++) {
        const a = k * 2.4, y = 1 - (2 * (k + 0.5)) / 40, r = Math.sqrt(1 - y * y);
        const dir: V3 = [r * Math.cos(a), y, r * Math.sin(a)];
        for (const v of [m.radius * 0.01, m.radius, m.radius * 1e5]) {
          expect(attack(s, o, mul(dir, m.radius * 1.5), v, 25, 1 / 60), `${m.type} ${k} ${v}`).toBeGreaterThanOrEqual(-m.radius * 1e-4);
        }
      }
    }
    expect(seen.size).toBe(6);
  });
  it('lets the ship slide around and leave after a lockout', () => {
    const s = mk(), e = s.cat.resolve('0/r0#3')!;
    face(s, s.relTo(e));
    const phases = new Set<string>();
    s.events.on('danger', (d) => phases.add(d.phase));
    for (let i = 0; i < 60 * 60; i++) { face(s, s.relTo(e)); s.step(DT, inp({ thrust: true })); }
    expect(phases.has('warning') && phases.has('intercept') && phases.has('lockout')).toBe(true);
    const d0 = minBoundary(s);
    expect(d0).toBeGreaterThanOrEqual(0); expect(d0).toBeLessThan(0.02);
    const p0 = s.loc.p;
    for (let i = 0; i < 60 * 8; i++) { const r = s.relTo(e); face(s, cross(r, [0, 1, 0])); s.step(DT, inp({ thrust: true })); }
    expect(len([s.loc.p[0] - p0[0], s.loc.p[1] - p0[1], s.loc.p[2] - p0[2]])).toBeGreaterThan(100);
    for (let i = 0; i < 60 * 20; i++) { face(s, mul(s.relTo(e), -1)); s.step(DT, inp({ thrust: true })); }
    expect(len(s.relTo(e))).toBeGreaterThan(e.radius * 3);
  });
  it('pushes away from asteroids without getting stuck', () => {
    const s = mk(); warpTo(s, '0/r0#b0');
    expect(s.rocks.length).toBeGreaterThan(5);
    let bumps = 0; s.events.on('bump', () => bumps++);
    for (let i = 0; i < 60 * 40; i++) {
      const me = add(s.loc.p, [0, 0, 0]);
      const near = [...s.rocks].sort((a, b) => dist2(a.p, me) - dist2(b.p, me))[0];
      if (near) face(s, [near.p[0] - me[0], near.p[1] - me[1], near.p[2] - me[2]]);
      s.step(DT, inp({ thrust: true }));
      for (const r of s.rocks) expect(Math.sqrt(dist2(r.p, s.loc.p))).toBeGreaterThan(r.r);
    }
    expect(bumps).toBeGreaterThan(0);
  });
});
const dist2 = (a: V3, b: V3) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

describe('orbit', () => {
  it('does not drift in an hour of game time', () => {
    for (const id of ['0/r0#3', '0/r0#6', '0/r0#0', '0/R0', 'G1']) {
      const s = mk();
      s.setState(new OrbitState(id));
      for (let i = 0; i < 60 * 100; i++) s.step(DT, NO_INPUT);
      const st = s.state as OrbitState, o = s.cat.lookup(id)!;
      expect(st.settled, id).toBe(true);
      const r0 = len(s.relTo(o)), n0 = st.n;
      let worst = 0;
      for (let i = 0; i < 3600 * 2; i++) { s.step(0.5 / 1, NO_INPUT); if (i % 100 === 0) worst = Math.max(worst, Math.abs(len(s.relTo(o)) / r0 - 1)); }
      expect(worst, id).toBeLessThan(0.002);
      expect(dot(st.n, n0), id).toBeGreaterThan(0.99999);
    }
  }, 120000);
  it('changes altitude and inclination, never sinks below the boundary, hands control back smoothly', () => {
    const s = mk(), e = s.cat.resolve('0/r0#3')!;
    s.setState(new OrbitState(e.id));
    for (let i = 0; i < 600; i++) s.step(DT, NO_INPUT);
    for (let i = 0; i < 1800; i++) { s.step(DT, inp({ steps: -1, roll: 1 })); expect(minBoundary(s)).toBeGreaterThan(0); }
    const low = len(s.relTo(e));
    expect(low).toBeLessThan(e.boundary * 1.1);
    for (let i = 0; i < 1800; i++) s.step(DT, inp({ steps: i < 400 ? 1 : 0 }));
    expect(len(s.relTo(e))).toBeGreaterThan(low * 3);
    const p = s.loc.p; s.step(DT, NO_INPUT); const v0 = len([s.loc.p[0] - p[0], s.loc.p[1] - p[1], s.loc.p[2] - p[2]]);
    const p1 = s.loc.p; s.step(DT, inp({ thrust: true })); s.step(DT, inp({ thrust: true }));
    expect(s.state.id).toBe('cruise');
    const v1 = len([s.loc.p[0] - p1[0], s.loc.p[1] - p1[1], s.loc.p[2] - p1[2]]) / 2;
    expect(v1 / v0).toBeGreaterThan(0.4); expect(v1 / v0).toBeLessThan(1.6);
  });
});

describe('autopilot', () => {
  it('completes a five-stop tour without collisions', () => {
    const s = mk(), route = new Route(), ap = new Autopilot(s, route);
    route.set(['0/r0#6', '0/r0#5.2', '0/r1#2', '0/r18#0', '0/R0']);
    expect(ap.toggle()).toBe(true);
    let t = 0, worst = Infinity;
    while (ap.active && t < 1500) { ap.update(NO_INPUT); s.step(DT, NO_INPUT); t += DT; if (s.loc.sys) worst = Math.min(worst, ...s.contacts.map((c) => c.d)); }
    expect(route.done).toBe(true);
    expect(worst).toBeGreaterThan(0);
    for (const id of route.stops) expect(s.visited.has(id), id).toBe(true);
    console.log('tour seconds', Math.round(t));
  }, 60000);
  it('is switched off by movement and keeps the route', () => {
    const s = mk(), route = new Route(), ap = new Autopilot(s, route);
    route.set(['0/r0#6', '0/r0#4']); ap.toggle();
    for (let i = 0; i < 100; i++) { ap.update(NO_INPUT); s.step(DT, NO_INPUT); }
    ap.update(inp({ thrust: true }));
    expect(ap.active).toBe(false); expect(route.stops).toHaveLength(2);
  });
});

describe('wormholes', () => {
  it('lead there and back to the starting point', () => {
    const s = mk();
    let n = 0;
    for (const st of starsNear(getGalaxy(0)!, [-20000, 0, 3000], 45, [0, 1, 2])) {
      const sys = s.cat.systemOf(0, st), w = sys.byKey.get('w0');
      if (!w || n >= 6) continue;
      n++;
      const enter = (id: string) => {
        const o = s.cat.resolve(id)!;
        s.setState(new WarpState(id, true, true));
        s.cat.known.add(id);
        s.loc = { gal: o.gal, sys: o.sys, body: o.key, p: [o.radius * 4, 0, 0] };
        s.suppressWormholes(0);
        let ended: { from: string; to: string } | null = null;
        const off = s.events.on('tunnelEnd', (e) => (ended = e));
        for (let i = 0; i < 60 * 60 && !ended; i++) s.step(DT, NO_INPUT);
        off();
        return ended as { from: string; to: string } | null;
      };
      const a = enter(w.id);
      expect(a?.from).toBe(w.id);
      expect(s.loc.sys).toBe(a!.to.split('#')[0]);
      expect(minBoundary(s)).toBeGreaterThan(0);
      const b = enter(a!.to);
      expect(b?.to).toBe(w.id);
      expect(s.loc.sys).toBe(sys.id);
      expect(len(s.relTo(s.cat.resolve(w.id)!))).toBeLessThan(w.radius * 5);
    }
    expect(n).toBeGreaterThan(2);
  }, 60000);
  it('shorten a route when they help', () => {
    const s = mk();
    const st = starsNear(getGalaxy(0)!, [-20000, 0, 3000], 60, [0, 1, 2]).map((x) => s.cat.systemOf(0, x)).find((x) => x.byKey.has('w0'))!;
    const from = `${st.id}#w0`, to = s.cat.wormholeExit(from)!;
    s.cat.link(from, to);
    s.loc = { gal: 0, sys: st.id, body: 'w0', p: [st.byKey.get('w0')!.radius * 5, 0, 0] }; s.refresh();
    const route = new Route(), ap = new Autopilot(s, route);
    route.set([`${to.split('#')[0]}#0`]);
    ap.toggle();
    let used = false; s.events.on('tunnel', () => (used = true));
    for (let i = 0; i < 60 * 240 && ap.active; i++) { ap.update(NO_INPUT); s.step(DT, NO_INPUT); }
    expect(used).toBe(true); expect(route.done).toBe(true);
  });
});
