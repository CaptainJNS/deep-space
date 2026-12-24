import { cross, len, mul, norm, perp, qLook } from '../core/math';
import { CruiseState, TunnelState } from '../flight/states';
import type { Sim } from '../flight/sim';

/** Transitions between places. Entering a black hole can later reuse the same mechanism. */
export function installPortals(sim: Sim) {
  sim.onWormhole = (from, to) => {
    if (!sim.cat.resolve(from)) return;
    sim.events.emit('tunnel', { from, to });
    sim.setState(new TunnelState(from, to, (s) => finish(s, from, to)));
  };
}

function finish(sim: Sim, from: string, to: string) {
  const { cat } = sim;
  // Passing through opens the connection for good; both ends are now known.
  if (!cat.links.has(from) && !cat.links.has(to)) cat.link(from, to);
  const exit = cat.resolve(to)!, body = exit.body!;
  let out = norm(sim.fwd);
  const sys = cat.system(exit.sys!)!;
  // Leave facing the rare object nearby, which is usually the primary body or a structure around it.
  const hostRel = sim.cat.locOf(exit);
  sim.loc = { ...hostRel, p: [0, 0, 0] };
  const host = cat.bodyObj(sys, sys.byKey.get('m0') ?? sys.bodies[0]);
  const toHost = sim.relTo(host);
  if (cat.links.has(from) && len(toHost) > 0) {
    const d = norm(toHost), side = norm(cross(d, [0, 1, 0]), perp(d));
    out = norm([d[0] + side[0] * 0.5, d[1] + 0.12, d[2] + side[2] * 0.5]);
  }
  const loc = { ...hostRel, p: mul(out, body.radius * 1.5) };
  sim.place(loc, qLook(out, [0, 1, 0]));
  sim.speed = body.radius * 0.18;
  sim.suppressWormholes(6);
  sim.setTarget(null);
  sim.setState(new CruiseState());
  sim.events.emit('discovered', { id: from });
  sim.events.emit('discovered', { id: to });
  sim.events.emit('tunnelEnd', { from, to });
}
