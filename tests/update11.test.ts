import { describe, expect, it } from 'vitest';
import { Autopilot } from '../src/autopilot/autopilot';
import { angleBetween, len, mul, norm, qAxis, qFwd, qLook, qMul, qRot, type Quat, type V3 } from '../src/core/math';
import { NO_INPUT, Sim, type FlightInput } from '../src/flight/sim';
import { placeAtStart } from '../src/flight/start';
import { OrbitState, WarpState } from '../src/flight/states';
import { Route } from '../src/navigation/route';
import { CameraRig, HullMotion } from '../src/render/camera';
import { buildShip, SHIP_IDS } from '../src/render/ships';
import { SaveManager, type Durable, type Store } from '../src/save/autosave';
import { decodeCode } from '../src/save/codec';
import { capture, StableTracker, type Game } from '../src/save/progress';
import { Catalog, isSuperHole, searchTypes, SECRET_TYPES } from '../src/universe/catalog';
import { diskAt } from '../src/universe/shapes';

const DT = 1 / 60, DEG = Math.PI / 180;
const mk = () => { const s = new Sim(new Catalog()); placeAtStart(s); return s; };
const inp = (o: Partial<FlightInput>): FlightInput => ({ ...NO_INPUT, ...o });
const yawed = (q: Quat, deg: number): Quat => qMul(q, qAxis([0, 1, 0], deg * DEG));
/** Far from everything, so that nothing interferes. */
function open() { const s = mk(); s.place({ gal: 0, sys: null, body: null, p: [9000, 700, 9000] }, [0, 0, 0, 1]); return s; }

describe('the ship follows the view on thrust', () => {
  it.each([[90, 2.6, 3.4], [180, 4.4, 5.6], [-90, 2.6, 3.4]])('turns %d degrees in the planned time, smoothly', (deg, lo, hi) => {
    const s = open(), look = yawed(s.q, deg), goal = qFwd(look);
    let t = 0, last = 0, jerk = 0;
    while (angleBetween(s.fwd, goal) > 1.5 * DEG && t < 12) { s.step(DT, inp({ thrust: true, look })); t += DT; const r = len(s.turnRate); jerk = Math.max(jerk, Math.abs(r - last) / DT); last = r; }
    expect(t).toBeGreaterThan(lo); expect(t).toBeLessThan(hi);
    // The angular speed never jumps.
    expect(jerk).toBeLessThan(2);
    for (let i = 0; i < 120; i++) s.step(DT, inp({ thrust: true, look }));
    expect(angleBetween(s.fwd, goal)).toBeLessThan(0.3 * DEG);
  });
  it('keeps the course while only the camera turns, also when braking', () => {
    const s = open(), q0 = [...s.q];
    for (let i = 0; i < 60; i++) s.step(DT, inp({ thrust: true, look: s.q }));
    for (let i = 0; i < 300; i++) s.step(DT, inp({ look: yawed(s.q, 120), yaw: 0.02, pitch: 0.01, brake: i > 200 }));
    s.q.forEach((x, i) => expect(x).toBeCloseTo(q0[i], 9));
  });
  it('stops turning softly when thrust is released', () => {
    const s = open(), look = yawed(s.q, 170);
    for (let i = 0; i < 90; i++) s.step(DT, inp({ thrust: true, look }));
    const r0 = len(s.turnRate), a = s.fwd; expect(r0).toBeGreaterThan(0.3);
    s.step(DT, NO_INPUT); expect(len(s.turnRate)).toBeGreaterThan(r0 * 0.8);
    for (let i = 0; i < 180; i++) s.step(DT, NO_INPUT);
    expect(len(s.turnRate)).toBeLessThan(1e-3); expect(angleBetween(a, s.fwd)).toBeLessThan(50 * DEG);
  });
  it('lets the camera look anywhere and never brings it back by itself', () => {
    const s = open(), rig = new CameraRig(); rig.snap(s);
    for (let i = 0; i < 120; i++) { rig.look(DT, inp({ yaw: Math.PI / 120 })); rig.update(s, DT, 0, false); }
    for (let i = 0; i < 60 * 20; i++) { rig.look(DT, NO_INPUT); s.step(DT, NO_INPUT); rig.update(s, DT, 0, false); }
    expect(angleBetween(qFwd(rig.q), s.fwd)).toBeGreaterThan(175 * DEG);
  });
  it('does not jerk the camera when an orbit is left', () => {
    const s = mk(), rig = new CameraRig(); s.setState(new OrbitState('0/r0#3')); rig.snap(s);
    for (let i = 0; i < 900; i++) { rig.look(DT, NO_INPUT); s.step(DT, NO_INPUT); rig.update(s, DT, 0, false); }
    let q = rig.q;
    for (let i = 0; i < 200; i++) {
      const c = inp({ thrust: true, look: rig.q }); rig.look(DT, c); s.step(DT, c); rig.update(s, DT, 0, false);
      expect(angleBetween(qFwd(q), qFwd(rig.q))).toBeLessThan(0.6 * DEG); q = rig.q;
    }
    expect(s.state.id).toBe('cruise');
  });
});

describe('hull animation', () => {
  it('banks to 25 degrees sideways and never beyond 45, without touching the flight', () => {
    const s = open(), h = new HullMotion(), twin = open();
    for (let i = 0; i < 30; i++) { s.step(DT, inp({ left: true })); twin.step(DT, inp({ left: true })); h.update(s, DT, inp({ left: true })); }
    expect(h.bank / DEG).toBeGreaterThan(22); expect(h.bank / DEG).toBeLessThanOrEqual(25.01);
    // Moving left is pushed by the right side.
    expect(h.right).toBeGreaterThan(0.9); expect(h.left).toBeLessThan(0.05);
    let most = 0;
    for (let i = 0; i < 240; i++) { const c = inp({ left: true, thrust: true, look: yawed(s.q, 170) }); s.step(DT, c); h.update(s, DT, c); most = Math.max(most, Math.abs(h.bank / DEG)); }
    expect(most).toBeLessThanOrEqual(45.01);
    for (let i = 0; i < 240; i++) { s.step(DT, NO_INPUT); h.update(s, DT, NO_INPUT); }
    expect(Math.abs(h.bank)).toBeLessThan(0.5 * DEG);
    expect(twin.q).toEqual([0, 0, 0, 1]);
  });
});

it('engines of a ship do not run into each other', () => {
  for (const id of SHIP_IDS) {
    const e = buildShip(id).engines;
    // A nozzle is about a quarter wider than its glowing part.
    e.forEach((a, i) => e.slice(i + 1).forEach((b) => expect(Math.hypot(a[0] - b[0], a[1] - b[1]), id).toBeGreaterThan((a[3] + b[3]) * 1.25)));
  }
});

describe('accretion disks', () => {
  const inside = (id: string) => { const s = mk(), o = s.cat.resolve(id)!; return { s, o, b: o.body! }; };
  it.each(['0/c#0', '0/r18#0'])('%s can be entered up to 2.6 radii of the hole', (id) => {
    const { s, o, b } = inside(id), rs = b.hole!.rs;
    expect(b.boundary / rs).toBeCloseTo(2.6, 5); expect(b.clearance).toBeGreaterThan(b.boundary);
    // Straight through the disk toward the hole at full thrust.
    const d = qRot(b.axis, norm([1, 0.02, 0.3] as V3)), q = qLook(mul(d, -1), [0, 1, 0]);
    s.place({ gal: o.gal, sys: o.sys, body: b.key, p: mul(d, b.arrive) }, q);
    let least = Infinity, gas = 0, quiet = true;
    for (let i = 0; i < 60 * 90; i++) {
      s.step(DT, inp({ thrust: true, look: q })); const c = s.contacts.find((x) => x.body === b)!, r = len(c.rel) / rs;
      least = Math.min(least, r); gas = Math.max(gas, diskAt(b, c.rel, s.t).gas);
      if (r > 5 && s.danger.phase !== 'none') quiet = false;
    }
    expect(gas).toBeGreaterThan(0.5); expect(quiet).toBe(true);
    expect(least).toBeGreaterThanOrEqual(2.6 - 1e-6); expect(least).toBeLessThan(3.2);
  });
  it('warp and autopilot stop outside, an orbit can be lowered into the gas', () => {
    const { s, o, b } = inside('0/r18#0'); s.setTarget(o.id); s.setState(new WarpState(o.id, false));
    for (let i = 0; i < 60 * 200 && s.state.id === 'warp'; i++) { s.step(DT, inp({ warp: true })); const c = s.contacts.find((x) => x.body === b); if (c) expect(diskAt(b, c.rel, s.t).gas).toBe(0); }
    expect(s.loc.sys).toBe(o.sys);
    s.setState(new OrbitState(o.id));
    let gas = 0;
    for (let i = 0; i < 60 * 120; i++) { s.step(DT, inp({ steps: i > 900 ? -1 : 0 })); const c = s.contacts.find((x) => x.body === b)!; expect(c.d).toBeGreaterThanOrEqual(0); gas = Math.max(gas, diskAt(b, c.rel, s.t).gas); }
    expect(s.state.id).toBe('orbit'); expect(len(s.relTo(o)) / b.hole!.rs).toBeLessThan(5); expect(gas).toBeGreaterThan(0);
  });
});

describe('search', () => {
  it('finds supermassive holes starting with Sagittarius A*, apart from ordinary ones', () => {
    const cat = new Catalog(), at = mk().loc, sup = cat.nearest('superHole', at, 0, 8), ord = cat.nearest('blackHole', at, 0, 8);
    expect(sup[0].id.startsWith('0/c')).toBe(true); expect(sup.length).toBeGreaterThan(3);
    for (const o of sup) { const r = cat.resolve(o.id)!; expect(r.type).toBe('blackHole'); expect(isSuperHole(o)).toBe(true); expect(cat.system(o.sys!)!.bodies[0].hole!.disk).toBe(true); }
    for (const o of ord) expect(isSuperHole(o)).toBe(false);
  });
  it('hides secret kinds until the first find of that kind', () => {
    const cat = new Catalog();
    for (const t of SECRET_TYPES) expect(searchTypes(cat)).not.toContain(t);
    cat.known.add('0/0.-2006.1.299.2#m0');
    expect(searchTypes(cat)).toContain('dyson'); expect(searchTypes(cat)).not.toContain('wormhole');
  });
});

describe('saves', () => {
  class Mem implements Store { m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, v); } removeItem(k: string) { this.m.delete(k); } }
  const game = (rig?: { q: Quat }): Game => { const sim = mk(), route = new Route(); return { sim, route, autopilot: new Autopilot(sim, route), journal: [], rig }; };
  /** Written by version 1.0 in orbit of Saturn, with a route and three pairs of wormholes in the journal. */
  const OLD = 'DS1-AWNkZBRaudeUce2bLTfZZBgYGBgOTHKwZrJkYDHQLzJgNPO9U-joP5XJUbhYZ9W6xT8OFE67E_n93ieHcgbd_RG6P_bJb-Der8F42ZYBCk4wa8swsGkzMDDcMOVwZIDSTaYlH9L2brAP5N28_Ezsw_0VQtcLT59-tZ-FiZGRlYuBkVmGgVWcQZqBTYBFhoGZgZGBQYZBQUiGgY2LPYtNimEFJ_cNFkYV44ZH51exSTEukmBbzsT-n6XCMDfdBCLGcNiA_xwLpwqUy3qMiWURI8N_loqUSgNTqJKD9u6v5ZlVoFzWNYxMVxhZ_rNUVBgVmIHFONyY4Xah2gI3H9VkuJmopgEAhM-NuQ';
  it('opens codes of version 1.0', async () => {
    const g = game(), m = new SaveManager(g, new Mem()), d = await decodeCode(OLD);
    expect(d.view).toBeUndefined(); expect(m.load(d).relocated).toBe(false);
    expect(g.sim.loc.sys).toBe('0/r0'); expect(g.sim.state).toBeInstanceOf(OrbitState); expect(g.journal.length).toBe(6);
    expect(searchTypes(g.sim.cat)).toContain('wormhole');
  });
  it('keeps the direction of the camera', () => {
    const q = norm3([0.1, 0.7, -0.2, 0.67]), d = capture(game({ q }), new StableTracker(), 'full'), store = new Mem(), a = new SaveManager(game({ q }), store);
    expect(d.view).toEqual(q); a.enabled = true; expect(a.save()).toBe(true);
    new SaveManager(game(), store).newest()!.data.view!.forEach((x, i) => expect(x).toBeCloseTo(q[i], 5));
  });
  it('recovers the latest progress from the durable copy when the ordinary one was lost', async () => {
    const disk = new Map<string, string>(), durable: Durable = { load: async (k) => k.map((x) => disk.get(x) ?? null), put: async (k, v) => void disk.set(k, v) };
    const g = game(), m = new SaveManager(g, new Mem(), () => 1e12, durable); m.enabled = true;
    for (let i = 0; i < 3; i++) { g.sim.playTime = 60 * (i + 1); m.save(); }
    await Promise.resolve();
    const later = new SaveManager(game(), new Mem(), () => 2e12, durable); await later.prepare();
    expect(later.newest()!.data.playTime).toBeCloseTo(180, 0);
  });
});
const norm3 = (q: Quat): Quat => { const n = Math.hypot(...q); return q.map((x) => x / n) as Quat; };

