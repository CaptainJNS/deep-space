import { describe, expect, it } from 'vitest';
import { len, sub, type V3 } from '../src/core/math';
import { NO_INPUT, Sim } from '../src/flight/sim';
import { placeAtStart } from '../src/flight/start';
import { TunnelState } from '../src/flight/states';
import { installPortals } from '../src/portals/portals';
import { Catalog } from '../src/universe/catalog';
import { getGalaxy } from '../src/universe/galaxies';
import { bandLight, bandsOf, megaModel } from '../src/universe/mega';
import { TIME_SCALE } from '../src/core/time';
import { starsNear } from '../src/universe/stars';
import { hasDiscovery } from '../src/universe/system';

const DT = 1 / 60, HERE: V3 = [-20000, 0, 3000];
const mk = () => { const s = new Sim(new Catalog()); placeAtStart(s); installPortals(s); return s; };

describe('the exit of a wormhole', () => {
  /** Everything around the ship as it sees it. */
  const seen = (s: Sim) => new Map(s.system!.bodies.map((b) => [b.id, s.relTo(s.cat.bodyObj(s.system!, b))]));
  it('is in the last moment of the tunnel exactly what it is after it, on 20 wormholes both ways', () => {
    const s = mk(); let n = 0;
    for (const st of starsNear(getGalaxy(0)!, HERE, 120, [0, 1, 2])) {
      const w = s.cat.systemOf(0, st).byKey.get('w0'); if (!w || n >= 20) continue;
      n++; let from = w.id;
      for (let way = 0; way < 2; way++) {
        const to = s.cat.wormholeExit(from)!, o = s.cat.resolve(from)!;
        s.place({ gal: o.gal, sys: o.sys, body: o.key, p: [o.radius, 0, 0] }, [0, 0, 0, 1]);
        s.onWormhole!(from, to); const t = s.state as TunnelState; expect(t).toBeInstanceOf(TunnelState);
        // Nothing is revealed before the passage is over.
        if (way === 0) expect(s.cat.lookup(to)).toBeNull();
        let last = seen(t.far), q = t.far.q, at = s.t;
        while (s.state === t) { last = seen(t.far); q = t.far.q; at = s.t; expect(s.q).toEqual(t.far.q); s.step(DT, NO_INPUT); }
        const now = seen(s); expect(s.q).toEqual(q); expect(s.t - at).toBeLessThan(1);
        for (const [id, a] of last) { const b = now.get(id)!; expect(b, id).toBeDefined(); expect(len(sub(a, b)) / Math.max(1, len(a)), `${id} after ${from}`).toBeLessThan(5e-3); }
        // At the same moment the plan and the real place agree completely.
        t.far.t = s.t; t.far.refresh(); for (const [id, a] of seen(t.far)) expect(len(sub(a, now.get(id)!)), id).toBeLessThan(1e-3);
        expect(now.size).toBe(last.size); expect(Math.min(...s.contacts.map((c) => c.d))).toBeGreaterThan(0);
        from = to;
      }
    }
    expect(n).toBe(20);
  }, 60000);
  it('is waited for, but not longer than five seconds', () => {
    for (const [ready, lo, hi] of [[() => true, 6.9, 7.1], [() => false, 11.8, 12.05], [(t: TunnelState) => t.time > 8, 9, 9.3]] as const) {
      const s = mk(), w = starsNear(getGalaxy(0)!, HERE, 60, [0, 1, 2]).map((x) => s.cat.systemOf(0, x).byKey.get('w0')).find((x) => x)!; s.exitReady = ready;
      s.onWormhole!(w.id, s.cat.wormholeExit(w.id)!); let t = 0; while (s.state.id === 'tunnel' && t < 20) { s.step(DT, NO_INPUT); t += DT; }
      expect(t).toBeGreaterThan(lo); expect(t).toBeLessThan(hi);
    }
  });
});

describe('light of ringworlds', () => {
  it('is blocked only by a ring between the star and the place', () => {
    const cat = new Catalog(); let single = 0, several = 0;
    for (const st of starsNear(getGalaxy(0)!, HERE, 180, [1])) {
      const y = cat.systemOf(0, st), b = y.byKey.get('m0'); if (b?.type !== 'ringworld') continue;
      const m = megaModel(b), bands = bandsOf(b), star = y.bodies[0].radius;
      if (b.mega!.design === 2) {
        several++; expect(m.bands.length).toBeGreaterThan(1);
        for (let i = 0; i < m.bands.length; i++) for (let j = i + 1; j < m.bands.length; j++) {
          const a = m.bands[i], c = m.bands[j]; expect(a.r - c.r).toBeGreaterThan(0.08); // rings never touch
          // On the outer ring the inner one hides the star where their planes meet, and nowhere far from it.
          const cross: V3 = [bands[i].n[1] * bands[j].n[2] - bands[i].n[2] * bands[j].n[1], bands[i].n[2] * bands[j].n[0] - bands[i].n[0] * bands[j].n[2], bands[i].n[0] * bands[j].n[1] - bands[i].n[1] * bands[j].n[0]], l = len(cross), R = bands[i].r;
          expect(bandLight([bands[j]], [(cross[0] / l) * R, (cross[1] / l) * R, (cross[2] / l) * R], star)).toBeLessThan(0.05);
          const n = bands[j].n; expect(bandLight([bands[j]], [n[0] * R, n[1] * R, n[2] * R], star)).toBe(1);
        }
      } else { single++; expect(m.bands).toHaveLength(0); }
      // The inner side of the innermost ring is never in shadow.
      const r = Math.min(...bands.map((x) => x.r)); expect(bandLight(bands, [r, 0, 0], star)).toBe(1);
    }
    expect(single).toBeGreaterThan(3); expect(several).toBeGreaterThan(2);
  }, 60000);
});

it('turns an intact structure visibly within five seconds and keeps ruins still', () => {
  const cat = new Catalog(); let turning = 0, still = 0;
  for (const s of starsNear(getGalaxy(0)!, [-20000, 0, 3000], 70, [0, 1, 2])) {
    if (!hasDiscovery(s)) continue; const b = cat.systemOf(0, s).byKey.get('m0'); if (!b) continue;
    const degrees = (b.spin * 5 * TIME_SCALE * 180) / Math.PI, turn = (2 * Math.PI) / (b.spin * TIME_SCALE);
    if (b.mega!.state === 'intact') { turning++; expect(degrees).toBeGreaterThan(3); expect(turn).toBeGreaterThanOrEqual(359.9); expect(turn).toBeLessThanOrEqual(600); } else { still++; expect(b.spin).toBe(0); }
  }
  expect(turning).toBeGreaterThan(10); expect(still).toBeGreaterThan(5);
});
