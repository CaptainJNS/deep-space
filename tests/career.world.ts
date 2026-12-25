import { Autopilot } from '../src/autopilot/autopilot';
import { Career } from '../src/career/career';
import { Sim } from '../src/flight/sim';
import { placeAtStart } from '../src/flight/start';
import { Route } from '../src/navigation/route';
import type { Game } from '../src/save/progress';
import { Catalog } from '../src/universe/catalog';

/** A game of one of the two modes, without a picture. */
export function world(colony = true, cat = new Catalog()) {
  const sim = new Sim(cat), route = new Route(), autopilot = new Autopilot(sim, route), career = colony ? new Career(sim, route) : null;
  career?.install(); placeAtStart(sim); sim.director.due = 1e9;
  return { sim, route, autopilot, journal: [], career } as Game & { career: Career };
}
