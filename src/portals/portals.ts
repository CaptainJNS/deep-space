import { cross, len, mul, norm, perp, qConj, qLook, qMul, type Quat } from '../core/math';
import { TIME_SCALE } from '../core/time';
import { Sim } from '../flight/sim';
import { CruiseState, TunnelState } from '../flight/states';
import { TUNE } from '../flight/tuning';
import type { Loc } from '../space/frames';
import type { Catalog } from '../universe/catalog';

/** Where and how the ship leaves a wormhole. */
export interface Exit { loc: Loc; q: Quat; speed: number }
/** `t`: world time of the exit, not of the entry. */
export function planExit(cat: Catalog, from: string, to: string, t: number): Exit | null {
  cat.prepareExit(from, to);
  const exit = cat.resolve(to), sys = exit?.sys ? cat.system(exit.sys) : null;
  if (!exit?.body || !sys) return null;
  // Leave facing the rare object nearby, which is usually the primary body or a structure around it.
  const at = new Sim(cat, false); at.t = t; at.loc = { ...cat.locOf(exit), p: [0, 0, 0] };
  const d = at.relTo(cat.bodyObj(sys, sys.byKey.get('m0') ?? sys.bodies[0]));
  if (len(d) <= 0) return null;
  const n = norm(d), side = norm(cross(n, [0, 1, 0]), perp(n)), out = norm([n[0] + side[0] * 0.5, n[1] + 0.12, n[2] + side[2] * 0.5]);
  return { loc: { ...at.loc, p: mul(out, exit.body.radius * 1.5) }, q: qLook(out, [0, 1, 0]), speed: exit.body.radius * 0.18 };
}

/** Transitions between places. Entering a black hole can later reuse the same mechanism. */
export function installPortals(sim: Sim) {
  sim.onWormhole = (from, to) => {
    if (!sim.cat.resolve(from)) return;
    const e = planExit(sim.cat, from, to, sim.t + TUNE.tunnelTime * TIME_SCALE); if (!e) return;
    const far = new Sim(sim.cat, false); far.t = sim.t; far.place(e.loc, e.q); far.speed = e.speed;
    // Inside the tunnel there is no outside to compare with, so the turn towards the exit happens at once and unseen.
    const turn = qMul(e.q, qConj(sim.q)); sim.q = [...e.q]; sim.dir = sim.fwd; sim.lateral = 0;
    sim.setState(new TunnelState(from, to, far, (s) => finish(s, from, to, e)));
    sim.events.emit('tunnel', { from, to, turn });
  };
}

function finish(sim: Sim, from: string, to: string, e: Exit) {
  const { cat } = sim;
  // Passing through opens the connection for good; both ends are now known.
  if (!cat.links.has(from) && !cat.links.has(to)) cat.link(from, to);
  sim.place(e.loc, e.q);
  sim.speed = e.speed;
  sim.suppressWormholes(6);
  sim.setTarget(null);
  sim.setState(new CruiseState());
  sim.events.emit('discovered', { id: from });
  sim.events.emit('discovered', { id: to });
  sim.events.emit('tunnelEnd', { from, to });
}
