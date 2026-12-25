import { len } from '../core/math';
import type { Sim } from '../flight/sim';
import { OrbitState } from '../flight/states';
import type { Route } from './route';

/**
 * Keeps the target and the route together: the target is always the stop that comes next, so the warp and the
 * autopilot lead to the same place.
 */
export class Course {
  /** The last target the ship has been at. */
  private reached: string | null = null;
  constructor(private sim: Sim, readonly route: Route) { sim.events.on('arrived', ({ id }) => { this.reached = id; }); }

  /** Whether the ship is at its target now. */
  get there(): boolean {
    const { sim } = this, id = sim.target, o = sim.targetObj(); if (!id || !o) return false;
    if (sim.state instanceof OrbitState && sim.state.settled && sim.state.target === id) return true;
    const full = sim.cat.resolve(id) ?? o; if (full.body?.belt) return this.reached === id;
    if (o.sys && o.sys !== sim.loc.sys) return false;
    return len(sim.relTo(o)) < (full.arrive || full.radius * 4) * 1.1;
  }
  /** Call on every frame. */
  update() { if (this.sim.target !== this.reached && this.there) this.reached = this.sim.target; }

  /** Makes an object the target and the next stop. The stops ahead stay behind it; a stop already reached counts as passed. */
  aim(id: string) {
    const { route, sim } = this; if (!sim.cat.lookup(id)) return;
    if (id !== route.current) { this.update(); if (route.current && route.current === this.reached) route.index++; route.aim(id); }
    if (sim.target !== id) { this.reached = null; sim.setTarget(id); }
  }
  /** Adds a stop to the end. The first one becomes the target. */
  add(id: string): boolean {
    const { route, sim } = this; if (!sim.cat.lookup(id)) return false;
    this.update(); if (route.current && route.current === this.reached && route.index === route.stops.length - 1 && id !== route.current) route.index++;
    return route.add(id) && (this.follow(), true);
  }
  /** Gives the target up: it leaves the route as well. The stops after it wait. */
  release() { if (this.sim.target === this.route.current && this.route.current) this.route.remove(this.route.index); this.sim.setTarget(null); }
  /** Any change of the route by hand. */
  edit(change: (r: Route) => void) { change(this.route); this.follow(); }
  /** On to the next stop, if there is one. */
  next(): boolean {
    const { route } = this; if (route.current !== this.sim.target || route.index >= route.stops.length - 1) return false;
    route.index++; this.follow(); return true;
  }
  /** The target becomes what the route leads to. */
  follow() { if (this.sim.target !== this.route.current) { this.reached = null; this.sim.setTarget(this.route.current); } }
}
