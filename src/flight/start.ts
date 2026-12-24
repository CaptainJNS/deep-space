import { add, mul, norm, qLook } from '../core/math';
import { bodyPositions } from '../universe/system';
import type { Sim } from './sim';

/** A new game begins above the day side of the Earth. */
export function placeAtStart(sim: Sim) {
  const sys = sim.cat.system('0/r0')!, earth = sys.byKey.get('3')!;
  const pos = bodyPositions(sys, sim.t).get('3')!;
  const sun = norm(mul(pos, -1));
  const side = norm(add(sun, [sun[2] * 0.9, 0.35, -sun[0] * 0.9]));
  const p = mul(side, earth.radius * 2.6);
  const look = norm(add(mul(side, -1), [side[2] * 0.42, 0.06, -side[0] * 0.42]));
  sim.place({ gal: 0, sys: sys.id, body: '3', p }, qLook(look, [0, 1, 0]));
}
