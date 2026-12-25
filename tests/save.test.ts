import { describe, expect, it } from 'vitest';
import { Autopilot } from '../src/autopilot/autopilot';
import { len, sub } from '../src/core/math';
import { NO_INPUT, Sim } from '../src/flight/sim';
import { placeAtStart } from '../src/flight/start';
import { OrbitState, WarpState } from '../src/flight/states';
import { Route } from '../src/navigation/route';
import { SaveManager, type Store } from '../src/save/autosave';
import { decodeCode, decodeRecord, encodeCode, encodeRecord, PREFIX, SaveError } from '../src/save/codec';
import { capture, StableTracker, type Game } from '../src/save/progress';
import { Catalog } from '../src/universe/catalog';
import { getGalaxy } from '../src/universe/galaxies';
import { starsNear } from '../src/universe/stars';

class Mem implements Store {
  m = new Map<string, string>(); full = false;
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { if (this.full) throw new Error('quota'); this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}
function game(): Game {
  const sim = new Sim(new Catalog()); placeAtStart(sim);
  const route = new Route();
  return { sim, route, autopilot: new Autopilot(sim, route), journal: [] };
}
const run = (g: Game, s: number) => { for (let i = 0; i < s * 60; i++) { g.autopilot.update(NO_INPUT); g.sim.step(1 / 60, NO_INPUT); } };
function rich(): Game {
  const g = game();
  g.sim.setState(new OrbitState('0/r0#6')); run(g, 60);
  g.sim.setTarget('G1'); g.route.set(['0/r0#5', '0/R0', '0/c#0']); g.route.index = 1;
  let n = 0;
  for (const s of starsNear(getGalaxy(0)!, [-20000, 0, 3000], 40, [0, 1, 2])) {
    const sys = g.sim.cat.systemOf(0, s), w = sys.byKey.get('w0');
    if (w && n < 3) { n++; const to = g.sim.cat.wormholeExit(w.id)!; g.sim.cat.link(w.id, to); g.journal.push({ id: w.id, play: 50 + n, date: 1.7e12 }, { id: to, play: 51 + n, date: 1.7e12 }); }
  }
  return g;
}

describe('save code', () => {
  it('restores the same place, view, route and journal elsewhere', async () => {
    const a = rich(), code = await encodeCode(capture(a, new StableTracker(), 'full'));
    expect(code.startsWith(PREFIX)).toBe(true);
    expect(code).toMatch(/^DS2-[\w-]+$/);
    const b = game(), m = new SaveManager(b, new Mem());
    expect(m.load(await decodeCode(code)).relocated).toBe(false);
    expect(b.sim.loc.sys).toBe(a.sim.loc.sys); expect(b.sim.loc.body).toBe(a.sim.loc.body);
    expect(len(sub(b.sim.loc.p, a.sim.loc.p))).toBeLessThan(1e-6);
    b.sim.q.forEach((x, i) => expect(x).toBeCloseTo(a.sim.q[i], 5));
    expect(b.sim.t).toBe(a.sim.t); expect(b.sim.target).toBe('G1');
    // The target of an old save, which was not in the route, comes first in it.
    expect(b.route.current).toBe('G1'); expect(b.route.stops.filter((x) => x !== 'G1')).toEqual(a.route.stops); expect(b.route.index).toBe(1);
    expect(b.journal).toEqual(a.journal); expect([...b.sim.visited]).toEqual([...a.sim.visited]);
    expect([...b.sim.cat.links]).toEqual([...a.sim.cat.links]); expect([...b.sim.cat.known].sort()).toEqual([...a.sim.cat.known].sort());
    const r0 = len(a.sim.loc.p); run(a, 5); run(b, 5);
    expect(b.sim.state.id).toBe('orbit');
    expect(len(b.sim.loc.p) / r0).toBeCloseTo(1, 2);
  });
  it('keeps the expected length', async () => {
    const g = game();
    const small = await encodeCode(capture(g, new StableTracker(), 'full'));
    expect(small.length).toBeLessThan(600);
    let t = 0;
    for (const s of starsNear(getGalaxy(0)!, [-20000, 0, 3000], 70, [0, 1, 2, 3])) {
      if (g.sim.visited.size >= 1000) break;
      for (const b of g.sim.cat.systemOf(0, s).bodies.slice(0, 3)) g.sim.visited.set(b.id, (t += 37));
    }
    const big = await encodeCode(capture(g, new StableTracker(), 'full'));
    console.log('code length: start', small.length, 'thousand objects', big.length);
    expect(big.length).toBeLessThan(11000);
    expect((await decodeCode(big)).visited).toEqual([...g.sim.visited]);
    const short = await encodeCode(capture(g, new StableTracker(), 'short'));
    expect(short.length).toBeLessThan(260);
  });
  it('rejects every damaged, truncated, oversized or foreign code and changes nothing', async () => {
    const a = rich(), code = await encodeCode(capture(a, new StableTracker(), 'full'));
    const bad = async (c: string) => { try { await decodeCode(c); return null; } catch (e) { return e instanceof SaveError ? e.code : 'other'; } };
    for (let i = 4; i < code.length; i += 3) {
      const c = code[i] === 'A' ? 'B' : 'A', r = await bad(code.slice(0, i) + c + code.slice(i + 1));
      expect(['checksum', 'corrupt'], `char ${i}`).toContain(r);
    }
    for (let i = 0; i < code.length - 1; i += 7) expect(await bad(code.slice(0, i))).not.toBeNull();
    expect(await bad('')).toBe('empty'); expect(await bad('hello')).toBe('prefix'); expect(await bad('DS9-AAAA')).toBe('version');
    expect(await bad(code + '<')).toBe('chars'); expect(await bad(PREFIX + 'A'.repeat(4e6))).toBe('tooLarge');
    // Line breaks added by a messenger are fine.
    expect((await decodeCode(` ${code.slice(0, 50)}\n${code.slice(50)} `)).target).toBe('G1');
  });
  it('survives random bytes in the record', () => {
    const good = encodeRecord(capture(rich(), new StableTracker(), 'full'));
    let x = 7;
    for (let i = 0; i < 4000; i++) {
      const b = good.slice();
      for (let k = 0; k < 3; k++) { x = (x * 48271) % 2147483647; b[x % b.length] = x & 255; }
      try { const d = decodeRecord(b); expect(d.loc.p.every(Number.isFinite)).toBe(true); } catch (e) { expect(e).toBeInstanceOf(SaveError); }
    }
  });
  it('a short code changes only the place, and loading can be undone', async () => {
    const a = rich(), short = await encodeCode(capture(a, new StableTracker(), 'short'));
    const b = game(); b.sim.visited.set('0/r1#0', 5); b.route.set(['0/r0#5']);
    const m = new SaveManager(b, new Mem()); m.start(); m.save();
    const before = b.sim.loc.body;
    m.load(await decodeCode(short));
    expect(b.sim.loc.body).toBe('6'); expect(b.sim.visited.has('0/r1#0')).toBe(true); expect(b.route.stops).toEqual(['0/r0#5']);
    expect(m.undo()).toBe(true);
    expect(b.sim.loc.body).toBe(before);
  });
  it('moves the ship to a safe place when the saved one no longer exists', async () => {
    const d = capture(game(), new StableTracker(), 'full');
    const b = game(), m = new SaveManager(b, new Mem());
    expect(m.load({ ...d, loc: { gal: 0, sys: '0/0.1.2.3.9999', body: null, p: [0, 0, 0] } }).relocated).toBe(true);
    expect(b.sim.loc.sys).toBe('0/r0');
    expect(m.load({ ...d, loc: { gal: 0, sys: '0/r0', body: '3', p: [10, 0, 0] } }).relocated).toBe(true);
    expect(Math.min(...b.sim.contacts.map((c) => c.d))).toBeGreaterThan(0);
  });
});

describe('autosave', () => {
  it('saves every minute and survives damage to the latest copy', () => {
    const g = game(), st = new Mem(), m = new SaveManager(g, st); m.start();
    let n = 0; m.events.on('saved', () => n++);
    for (let i = 0; i < 60 * 125; i++) m.tick(1 / 60);
    expect(n).toBe(2);
    g.sim.playTime = 500; m.save(); // third copy
    const newest = m.newest()!;
    expect(newest.data.playTime).toBe(500);
    for (const [k, v] of st.m) if (v.startsWith(`${newest.seq}|`)) st.m.set(k, v.slice(0, 60) + 'x' + v.slice(61));
    const again = new SaveManager(game(), st).newest()!;
    expect(again.seq).toBe(newest.seq - 1);
  });
  it('stores the last stable place during a warp', () => {
    const g = game(), m = new SaveManager(g, new Mem()); m.start(); m.tick(0.016);
    const p = [...g.sim.loc.p];
    g.sim.setState(new WarpState('0/r1#0', true));
    for (let i = 0; i < 60 * 15; i++) { g.sim.step(1 / 60, NO_INPUT); m.tick(1 / 60); }
    expect(g.sim.state.id).toBe('warp');
    m.save();
    const d = m.newest()!.data;
    expect(d.loc.body).toBe('3'); expect(len(sub(d.loc.p, p as [number, number, number]))).toBeLessThan(50);
  });
  it('lets only one tab save', () => {
    let now = 1e6; const st = new Mem();
    const a = new SaveManager(game(), st, () => now), b = new SaveManager(game(), st, () => now);
    a.start(); b.start();
    expect(a.blocked).toBe(false); expect(b.blocked).toBe(true); expect(b.save()).toBe(false); expect(a.save()).toBe(true);
    now += 10000; b.tick(3);
    expect(b.blocked).toBe(false); expect(b.save()).toBe(true);
    a.tick(3); expect(a.blocked).toBe(true);
  });
  it('reports a full storage once', () => {
    const st = new Mem(), m = new SaveManager(game(), st); let f = 0; m.events.on('failed', () => f++); m.start();
    st.full = true; m.save(); m.save(); expect(f).toBe(1); st.full = false; expect(m.save()).toBe(true);
  });
});
