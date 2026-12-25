import type { Quat } from '../core/math';
import { OrbitState } from '../flight/states';
import { Antenna } from './antenna';
import { DOCK } from './balance';
import type { Career } from './career';
import { DockState } from './dock';
import { Fight } from './fight';
import { Fleet } from './fleet';
import { Haul } from './haul';
import { Jump } from './jump';
import { Quests, type Offer } from './quests';
import { Settlers } from './settle';
import type { Quest } from './state';
import { Trade } from './trade';

/** All the rules of Colonization put together around one ship and one state. */
export class Colonization {
  readonly quests: Quests; readonly haul: Haul; readonly trade: Trade; readonly settlers: Settlers; readonly fleet: Fleet; readonly antenna: Antenna; readonly jump: Jump; readonly fight: Fight;
  /** Cargo is being carried to or from the ship: 0..1, and whether it comes in (above zero) or goes out. */
  loading: { k: number; time: number; goods: number; large: boolean } | null = null;
  constructor(readonly career: Career) {
    this.quests = new Quests(career); this.haul = new Haul(career, this.quests); this.trade = new Trade(career); this.settlers = new Settlers(career, this.quests, this.trade); this.fleet = new Fleet(career, this.quests); this.antenna = new Antenna(career, this.quests); this.jump = new Jump(career, this.quests); this.fight = new Fight(career, this.quests, this.haul);
    career.tends.push(() => this.fight.watch());
    career.onTow.push(() => { this.loading = null; });
  }
  get docked(): string | null { const s = this.career.sim.state; return s instanceof DockState && s.phase === 'stay' ? s.colony : null; }

  // ---- Stations ----
  dock(): boolean {
    const { career: c } = this, x = c.station(); if (!x || !c.canDock) return false; this.jump.close(); this.haul.stop();
    c.sim.setState(new DockState(x.c.id, () => this.arrived(x.c.id), () => c.events.emit('left', { id: x.c.id }))); return true;
  }
  private arrived(id: string) {
    const { career: c } = this, large = c.cargo.length > 0, had = c.freight() + c.cargo.length; c.s.port = id; c.ship.shield = c.traits.shield; c.calm = 99;
    this.finished = this.quests.report(id); if (c.rescued) { c.pay(150 * c.rescued, 'rescue'); c.trust(5 * c.rescued); c.rescued = 0; }
    // Salvaged ships and lost containers of nobody in particular are bought by the station.
    for (const t of c.cargo.filter((t) => !this.quests.byId(t.quest))) { c.pay(t.kind === 'hulk' ? 400 : 160, 'salvage'); c.cargo = c.cargo.filter((k) => k !== t); }
    if (had > c.freight() + c.cargo.length) this.load(-1, large); c.events.emit('docked', { id });
  }
  /** What was handed over on arrival. */
  finished: { q: Quest; sum: number }[] = [];
  load(goods: number, large: boolean) { this.loading = { k: 0, time: large ? DOCK.load[1] : DOCK.load[0], goods, large }; }
  /** Accepts an offer, together with a borrowed ship if that is what it says. */
  accept(o: Offer): Quest | null { const q = o.loan && o.ship !== this.career.ship.type ? this.fleet.borrow(o) : this.quests.take(o); if (q && (q.volume || q.units)) this.load(1, q.units > 0); return q; }
  undock() { const s = this.career.sim.state; if (s instanceof DockState) { this.loading = null; s.leave(); } }

  /** Every step of the flight, after the ship has moved. `look`: where the player looks. */
  step(dt: number, look: Quat) {
    const { career: c } = this, st = c.sim.state; if (st.id === 'dock') return; c.step(dt); if (st.id === 'tunnel') { this.antenna.step(dt); return; }
    this.quests.step(dt); this.haul.step(dt); this.antenna.step(dt); this.jump.step(dt); this.fight.step(dt, look);
  }
  /** While the ship stays at a station the world waits, only the loading goes on. */
  idle(dt: number) { const l = this.loading; if (l) { l.k += dt / l.time; if (l.k >= 1) this.loading = null; } }
  get orbiting() { const s = this.career.sim.state; return s instanceof OrbitState && s.settled; }
}
