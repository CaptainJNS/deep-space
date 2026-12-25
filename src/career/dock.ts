import { add, len, mad, mix, mul, norm, qLook, qNorm, qSlerp, smooth, sub, type Quat, type V3 } from '../core/math';
import { CruiseState, MOOR, type FlightState } from '../flight/states';
import type { Sim } from '../flight/sim';
import { relKm } from '../space/frames';
import type { Body } from '../universe/types';
import { DOCK } from './balance';
import { bayOf } from '../universe/shapes';
import { berth, PORT } from './colony';

/** In front of the station, looking at it: where a new game of Colonization begins. */
export function placeAtPort(sim: Sim, id: string, away = 6) {
  const y = sim.cat.system(id), b = y?.byKey.get(PORT); if (!y || !b) return; const x = berth(b, away); sim.place({ gal: y.gal, sys: y.id, body: PORT, p: x.p }, qLook(mul(x.p, -1), [0, 1, 0]));
}
/** The ship is led to its berth by the station, stays there, and is led out again. The world waits while it stays. */
export class DockState implements FlightState {
  readonly id = 'dock'; phase: 'in' | 'stay' | 'out' = 'in'; time = 0;
  private from: V3 | null = null; private q0: Quat = [0, 0, 0, 1];
  constructor(readonly colony: string, private arrived: () => void, private gone: () => void) {}
  /** From the airlock itself the way in is short. */
  private near = false;
  get length() { return this.phase === 'out' ? DOCK.time * 0.4 : DOCK.time * (this.near ? 0.55 : 1); }
  skip() { if (this.phase !== 'stay') this.time = this.length; }
  leave() { if (this.phase !== 'stay') return; this.phase = 'out'; this.time = 0; }
  /** Place of the berth: the ship hangs in front of the bay, its nose towards the station. */
  static berth(b: Body): { p: V3; q: Quat } { const out = bayOf(b); return { p: mul(out, b.boundary * 0.86), q: qLook(mul(out, -1), [0, 1, 0]) }; }
  update(s: Sim, dt: number) {
    const b = s.system?.byKey.get(PORT); if (!b || s.loc.sys !== this.colony) { s.setState(new CruiseState()); this.gone(); return; }
    // From now on the ship moves together with the station.
    if (s.loc.body !== PORT) s.loc = { gal: s.loc.gal, sys: s.loc.sys, body: PORT, p: relKm(s.cat, { gal: s.loc.gal, sys: s.loc.sys, body: PORT, p: [0, 0, 0] }, s.loc, s.t) };
    const at = DockState.berth(b), far = berth(b, MOOR); if (this.phase === 'in' && !this.from) this.near = len(sub(s.loc.p, far.p)) < b.boundary * 0.7; this.time += dt; const k = Math.min(1, this.time / this.length), was = s.loc.p;
    if (this.phase === 'in') {
      this.from ??= [...s.loc.p]; if (this.time <= dt) this.q0 = [...s.q]; const e = smooth(0, 1, k), a = add(mul(this.from, 1 - e), mul(far.p, e)), c = add(mul(far.p, 1 - e), mul(at.p, e)); let p = add(mul(a, 1 - e), mul(c, e));
      // Around the station, never through it.
      const keep = mix(b.boundary * 1.25, b.boundary * 0.86, smooth(0.6, 1, k)); if (len(p) < keep) p = mul(norm(p, at.p), keep); s.loc.p = p; const way = sub(far.p, p); s.q = qNorm(qSlerp(this.q0, len(way) > 0.2 && k < 0.45 ? qLook(norm(way), [0, 1, 0]) : at.q, Math.min(1, k < 0.45 ? k * 2.2 : smooth(0.4, 0.9, k)))); s.dir = s.fwd;
    } else if (this.phase === 'out') { s.loc.p = mad(at.p, bayOf(b), smooth(0, 1, k) * b.boundary * 1.4); s.q = qSlerp(at.q, far.q, smooth(0.15, 1, k)); s.dir = s.fwd; } else { s.loc.p = at.p; s.q = at.q; }
    s.speed = len(sub(s.loc.p, was)) / Math.max(dt, 1e-3); s.lateral = 0; s.turnRate = [0, 0, 0]; s.refresh();
    if (k < 1) return; if (this.phase === 'in') { this.phase = 'stay'; this.time = 0; s.speed = 0; s.loc.p = at.p; s.q = at.q; this.arrived(); } else if (this.phase === 'out') { s.setState(new CruiseState()); s.speed = 0; this.gone(); }
  }
}
