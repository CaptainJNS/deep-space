import { add, cross, len, mul, norm, perp, qLook, qRot, type V3 } from '../core/math';
import type { Sim } from '../flight/sim';
import { CruiseState } from '../flight/states';
import { boundaryDistance } from '../universe/shapes';
import { bodyPositions } from '../universe/system';

/** Jumps straight to a body, hidden or not, and stops at its arrival distance facing it. For the debug mode only. */
export function teleport(sim: Sim, id: string): boolean {
  const o = sim.cat.resolve(id), b = o?.body;
  if (!o || !b || !o.sys || sim.state.id === 'tunnel') return false;
  const pos = bodyPositions(sim.cat.system(o.sys)!, sim.t).get(b.key) ?? [0, 0, 0], away = len(pos);
  const axis = qRot(b.axis, [0, 1, 0]), side = perp(axis), sun: V3 | null = away > 0 ? mul(pos, -1 / away) : null;
  // First choice: the lit side, a little above the edge, where rings, shafts and mirrors look best.
  const dirs: V3[] = [sun ? norm(add(mul(sun, 0.8), mul(axis, 0.5)), axis) : norm(add(mul(axis, 0.55), mul(side, 0.85)))];
  const up2 = cross(axis, side);
  for (let i = 0; i < 24; i++) {
    const y = 1 - (2 * i + 1) / 24, r = Math.sqrt(1 - y * y), a = i * 2.39996;
    dirs.push(add(mul(axis, y), add(mul(side, r * Math.cos(a)), mul(up2, r * Math.sin(a)))));
  }
  sim.halt = false; sim.state = new CruiseState(); sim.setTarget(null);
  for (const d of dirs) {
    sim.place({ ...sim.cat.locOf(o), p: mul(d, b.arrive) }, qLook(mul(d, -1), [0, 1, 0]));
    if (sim.contacts.every((c) => boundaryDistance(c.body, c.rel, sim.t) > c.scale * 0.02)) break;
  }
  if (!sim.cat.known.has(id) && b.hidden) { sim.cat.known.add(id); sim.events.emit('discovered', { id }); }
  sim.setTarget(id);
  return true;
}
