import type { Sim } from '../flight/sim';
import { hasMovement, type FlightInput } from '../flight/sim';
import { OrbitState, WarpState } from '../flight/states';
import { TUNE, warpTime } from '../flight/tuning';
import { len } from '../core/math';
import { wormholeShortcut, type Route } from '../navigation/route';

/** Seconds in front of the airlock of a station on the way. */
export const PORT_WAIT = 20;

/** Follows a route: fly to the point, spend a minute in orbit, continue. */
export class Autopilot {
  active = false;
  /** Wormhole the ship is heading into on the current leg. */
  shortcut: string | null = null;
  /** Seconds spent in orbit at every stop. With a deadline running nobody lingers. */
  linger = TUNE.autopilotOrbit;
  constructor(private sim: Sim, readonly route: Route) {}

  toggle(): boolean {
    if (this.active) { this.stop(); return false; }
    if (this.route.done) this.route.index = 0;
    if (!this.route.current) return false;
    this.active = true;
    this.go();
    return true;
  }
  stop() {
    if (!this.active) return;
    this.active = false;
    this.sim.events.emit('autopilotOff', {});
  }
  private go() {
    const id = this.route.current;
    if (!id) { this.stop(); return; }
    const { sim } = this;
    sim.setTarget(id);
    this.shortcut = null;
    const o = sim.cat.lookup(id);
    if (o) {
      // An explored wormhole is used when it saves a noticeable amount of time.
      const via = wormholeShortcut(sim.cat, sim.loc, o, sim.t, sim.scale, sim.pace, sim.push);
      if (via && via.seconds * 1.2 < warpTime(len(sim.relTo(o)), sim.scale, o.arrive || o.radius * 4, sim.pace, sim.push)) {
        this.shortcut = via.enter;
        sim.setState(new WarpState(via.enter, true, true));
        return;
      }
    }
    sim.setState(new OrbitState(id));
  }
  /** Seconds until the flight goes on from a stop, null on the way and at the last one. */
  get left(): number | null {
    const { state: st } = this.sim; if (!this.active || !(st instanceof OrbitState) || !st.settled || (st.port && !st.moored) || st.target !== this.route.current || this.route.index >= this.route.stops.length - 1) return null;
    return Math.max(0, (st.port ? PORT_WAIT : this.linger) - st.time);
  }
  /** Call before the simulation step. */
  update(input: FlightInput) {
    if (!this.active) return;
    const { sim, route } = this;
    route.mend(sim.cat);
    if (hasMovement(input) && !sim.halt) {
      this.stop();
      if (sim.state instanceof OrbitState) sim.state.leave(sim);
      return;
    }
    if (sim.state.id === 'tunnel') return;
    const st = sim.state;
    if (st instanceof WarpState && st.target === this.shortcut) return;
    if (!(st instanceof OrbitState) || st.target !== route.current) { this.go(); return; }
    // At a station the way ends in front of its airlock. If it goes on after that, there is time to dock.
    const last = route.index >= route.stops.length - 1, wait = !st.port ? this.linger : !st.moored ? Infinity : last ? 0.5 : PORT_WAIT;
    if (st.settled && st.time >= wait) {
      if (last) { route.index = route.stops.length; this.stop(); return; }
      route.index++;
      this.go();
    }
  }
}
