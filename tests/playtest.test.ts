import { describe, expect, it } from 'vitest';
import { angleBetween, len, mul, norm, qLook, sub, type V3 } from '../src/core/math';
import { NO_INPUT, type Sim } from '../src/flight/sim';
import { CruiseState, OrbitState } from '../src/flight/states';
import { systemKm } from '../src/space/frames';
import { PORT, portId } from '../src/career/colony';
import { bayOf } from '../src/universe/shapes';
import { HOME } from '../src/career/colony';
import { Colonization } from '../src/career/colonization';
import { hasFind } from '../src/career/survey';
import { world } from './career.world';

/** What the first playtest found: PT-01. */
const DT = 1 / 60, go = (s: Sim) => s.step(DT, { ...NO_INPUT, thrust: true, look: s.q });
function near(key: string, p: V3, dir: V3, speed = 0) { const { sim: s } = world(false), B = s.system!.byKey.get(key)!.boundary; s.loc = { ...s.loc, body: key, p: mul(p, B) }; s.dir = dir; s.q = qLook(dir, Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]); s.setState(new CruiseState()); s.speed = speed * B; s.refresh(); return { s, B }; }

describe('engine near planets', () => {
  it('keeps its speed when the ship goes past, and still brakes on a collision course', () => {
    for (const aside of [4, 8, 30]) { const { s, B } = near('3', [-50, aside, 0], [1, 0, 0], 20); let low = Infinity; for (let i = 0; i < 180; i++) { go(s); low = Math.min(low, s.speed / B); } expect(low, `aside ${aside}`).toBeGreaterThan(19); }
    const { s, B } = near('3', [-50, 1.6, 0], [1, 0, 0], 20); let t = 0; const c = () => s.contacts.find((x) => x.body.key === '3')!; while (t < 30 && c().rel[0] < 50 * B) { go(s); t += DT; } expect(t).toBeLessThan(8);
    const hit = near('3', [-50, 0.3, 0], [1, 0, 0], 20); let min = Infinity; for (let i = 0; i < 1800; i++) { go(hit.s); min = Math.min(min, ...hit.s.contacts.map((x) => x.d)); } expect(min).toBeGreaterThanOrEqual(0); expect(hit.s.speed / hit.B).toBeLessThan(0.05);
  });
  it('takes the ship away from a planet, a moon and a star in about ten seconds', () => {
    for (const [key, far] of [['3', 1e5], ['3.1', 1e5], ['0', 1e8]] as const) { const { s } = near(key, [0, 1.05, 0], [0, 1, 0]), from = systemKm(s.cat, s.loc, s.t); let t = 0; while (t < 60 && len(sub(systemKm(s.cat, s.loc, s.t), from)) < far) { go(s); t += DT; } expect(t, key).toBeLessThan(12); }
  });
});

describe('autopilot and stations', () => {
  it('always comes to the airlock, from any side, and stops there looking at it', () => {
    for (const p of [[0, 0, 40], [0, 0, -40], [60, 0, 0], [0, 50, 0], [-3, 1, 2], [0, -400, 9000]] as V3[]) {
      const { sim: s, route, autopilot: a } = world(), b = s.system!.byKey.get(PORT)!; s.loc = { ...s.loc, body: PORT, p }; s.refresh(); route.set([portId(s.loc.sys!)]); a.toggle(); let t = 0, min = Infinity;
      while (a.active && t < 60) { a.update(NO_INPUT); s.step(DT, NO_INPUT); t += DT; min = Math.min(min, s.contacts.find((x) => x.body.key === PORT)?.d ?? Infinity); }
      const rel = s.loc.p, st = s.state as OrbitState; expect(a.active, `${p}`).toBe(false); expect(st.moored, `${p}`).toBe(true); expect(s.loc.body).toBe(PORT); expect(angleBetween(rel, bayOf(b)), `${p}`).toBeLessThan(0.06); expect(len(rel) / b.boundary).toBeLessThan(3); expect(angleBetween(s.fwd, norm(mul(rel, -1)))).toBeLessThan(0.1); expect(min).toBeGreaterThan(0); expect(t).toBeLessThan(30);
    }
  });
  it('waits at a station on the way and then goes on', () => {
    const { sim: s, route, autopilot: a } = world(); route.set([portId(s.loc.sys!), '0/r0#4']); a.linger = 1; a.toggle(); let t = 0, wait = 0; while (route.index === 0 && t < 90) { a.update(NO_INPUT); s.step(DT, NO_INPUT); t += DT; if (a.left !== null) wait += DT; } expect(route.index).toBe(1); expect(wait).toBeGreaterThan(18); expect(wait).toBeLessThan(22);
  });
});

describe('survey from orbit', () => {
  it('covers the surface in about half a minute and gives a verdict', () => {
    for (const height of [0, 1.3, 3.5]) {
      const w = world(), { sim: s, career: c } = w, x = new Colonization(c), q = x.accept(x.offers(c.colony(HOME)!)[0])!; expect(q.kind).toBe('survey'); expect(q.target).toBe('0/r0#3.1');
      s.setState(new OrbitState(q.target!)); let t = 0, on = 0; const log: string[] = [];
      while (q.step === 0 && t < 200) { s.step(DT, NO_INPUT); x.step(DT, s.q); t += DT; if (x.quests.scanning) { on += DT; if (height && on < 1) (s.state as OrbitState).rise(height * 1737); if (Math.floor(on / 4) !== Math.floor((on - DT) / 4)) log.push(`${on.toFixed(0)}s ${(x.quests.scan * 100).toFixed(0)}%`); } }
      console.log('MARK survey', height, on.toFixed(1), log.join(' ')); expect(q.step).toBe(1); expect(on).toBeGreaterThan(12); expect(on).toBeLessThan(60); expect(q.count).toBe(1); expect(q.bonus).toBe(0); expect(s.target).toBe('0/r0#p0');
    }
  });
  it('never tells of a find that the ship has not flown over', () => {
    let finds = 0; for (let seed = 1; seed <= 6; seed++) {
      const w = world(), { sim: s, career: c } = w, x = new Colonization(c), q = x.accept(x.offers(c.colony(HOME)!)[0])!; q.target = '0/r0#4'; q.seed = seed * 7919; q.kind = 'minerals'; s.setTarget(q.target); s.setState(new OrbitState(q.target)); let map = x.quests.mapOf(q);
      for (let t = 0; q.step === 0 && t < 260; t += DT) { s.step(DT, NO_INPUT); x.step(DT, s.q); map = x.quests.mapOf(q) ?? map; } expect(q.step).toBe(1); if (q.count === 2) { finds++; expect(map!.spotted).toBe(true); } else expect(map!.find).toBe(null);
    } expect(finds).toBeGreaterThan(0);
  });
  it('finds something on some planets only', () => {
    let n = 0; for (let i = 0; i < 400; i++) { const q = { kind: 'survey', seed: i * 7919 } as Parameters<typeof hasFind>[0]; if (hasFind(q, 'earthlike')) n++; expect(hasFind(q, 'moon')).toBe(false); } expect(n).toBeGreaterThan(280); expect(n).toBeLessThan(360);
  });
});
