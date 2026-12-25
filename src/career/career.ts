import { Emitter } from '../core/events';
import { clamp, len } from '../core/math';
import { TIME_SCALE } from '../core/time';
import { OrbitState, type WarpState } from '../flight/states';
import type { Rules, Sim } from '../flight/sim';
import type { Route } from '../navigation/route';
import { warpTime } from '../flight/tuning';
import { KM_PER_LY } from '../space/units';
import type { ShipLook } from '../ships/look';
import type { Body, System } from '../universe/types';
import { diskAt } from '../universe/shapes';
import { COMBAT, DARE, DOCK, DOCKING, FUEL, HARM, LOAN, MONEY, REPUTATION, SHIPS, type Good, type Union } from './balance';
import { HOME, isPort, portBody, portId, startColonies, sysOf, wayTo, type Colony } from './colony';
import { billOf, discountOf, earn, fuelPrice, rankOf, repairPrice } from './economy';
import { drag, loadOf, recover, rockHarm, spentPart, stackVolume, strike, traits, warpFuelKm, type Ship, type Stack, type Traits } from './ships';
import { freshState, readState, type Quest, type State, type Thing } from './state';

/** Where a blow came from. */
export type Blow = 'heat' | 'rock' | 'wave' | 'weapon' | 'cargo';
export type CareerEvents = {
  /** Fuel: the warp was refused, the tank is nearly or quite empty. */
  noFuel: { target: string; need: number }; fuel: { state: 'low' | 'empty' };
  hit: { from: Blow; shield: number; hull: number }; /** The shield is gone; the hull is at risk. */ shield: { on: boolean }; hull: { state: 'smoke' | 'alarm' };
  tow: { to: string; paid: number; debt: number; lost: boolean; wreck: number }; docked: { id: string }; left: { id: string };
  money: { sum: number; why: string }; rank: { rank: number }; reputation: { change: number };
  quest: { quest: Quest; what: 'taken' | 'ready' | 'done' | 'failed' | 'given' | 'late' | 'step' };
  colony: { id: string; what: 'grown' | 'founded' | 'burnt' | 'lost' | 'refounded' | 'raided'; other?: string };
  /** The ship, its cargo or its looks are not what they were. */
  ship: Record<string, never>; dare: { target: string }; note: { key: string; vars?: Record<string, string | number>; cue?: 'notice' | 'error' | 'arrive' };
  changed: Record<string, never>;
};

/**
 * The player's life in Colonization: the ships, the money, the colonies. It changes the flight only through `Rules` and
 * knows nothing about pictures and sound. Exploration never creates it.
 */
export class Career implements Rules {
  readonly events = new Emitter<CareerEvents>();
  s: State = freshState();
  colonies = startColonies();
  /** Somebody is shooting at the ship. */
  fighting = false;
  /** Seconds without a hit; seconds in the danger zone of a star or a disk. */
  calm = 99; danger = 0;
  /** Closeness to a star or a disk, 0..1. */
  heat = 0;
  /** A warp charged by a dangerous pass: the next one is faster and free. */
  daring = false;
  /** What the modules built on top do when the ship is lost and towed. */
  readonly onTow: ((lost: boolean) => void)[] = [];
  /** Number of large containers outside. */
  get cargo(): Thing[] { return this.s.cargo; } set cargo(l: Thing[]) { this.s.cargo = l; }
  private stations = new Map<string, { level: number; body: string | null; name: string; port: Body | null; of: Body | null; star: Body }>();
  private waved = 0; private wasUp = true; private wasHull = 1; private wasFuel = 1; private fast = false; private slow = 0;

  constructor(readonly sim: Sim, readonly route: Route) {
    sim.events.on('bump', ({ strength }) => { if (sim.rules === this) this.hurt(rockHarm(strength), 'rock'); });
  }
  /** Turns the rules on for this simulation and lays the stations over the world. */
  install() { this.sim.rules = this; this.sim.cat.over = (y) => this.layer(y); }
  remove() { if (this.sim.rules === this) this.sim.rules = null; this.sim.cat.over = null; this.sim.cat.opened.clear(); }

  // ---- Save ----
  reset() { this.s = freshState(); this.again(); }
  read(raw: unknown) { this.s = readState(raw); this.again(); this.s.quests = this.s.quests.filter((q) => this.colony(q.from) && this.colony(q.to) && (!q.target || this.sim.cat.lookup(q.target))); this.s.things = this.s.things.filter((x) => this.sim.cat.system(x.sys)?.byKey.has(x.body)); }
  write(): string { return JSON.stringify(this.s, (_k, v) => (typeof v === 'number' && !Number.isInteger(v) ? +v.toPrecision(9) : v)); }
  private again() {
    this.colonies = startColonies(); this.stations.clear(); this.calm = 99; this.danger = 0; this.heat = 0; this.daring = false; this.waved = 0; this.wasUp = true; this.wasHull = 1; this.wasFuel = 1; this.fast = false;
    // A colony of the player is only possible at a real planet.
    this.s.colonies = this.s.colonies.filter((c) => { const y = this.sim.cat.system(c.id); return y && y.id === c.id && (!c.body || c.gone || y.byKey.has(c.body)) && (c.mine || this.colonies.has(c.id) || c.kind); });
    for (const c of this.s.colonies) this.colonies.set(c.id, c);
  }

  // ---- Colonies ----
  colony(id: string | null | undefined): Colony | null { const c = id ? this.colonies.get(id) : null; return c && !c.gone ? c : null; }
  living(): Colony[] { return [...this.colonies.values()].filter((c) => !c.gone); }
  /** Call after any change of a colony: only those that differ from the start go into the save. */
  touch(c: Colony) { this.colonies.set(c.id, c); const i = this.s.colonies.findIndex((x) => x.id === c.id); if (i < 0) this.s.colonies.push(c); else this.s.colonies[i] = c; this.stations.delete(c.id); this.sim.cat.system(c.id); this.events.emit('changed', {}); }
  /** The mouth of a wormhole held open by the ship. */
  mouth: { sys: string; body: Body } | null = null;
  private layer(y: System): readonly Body[] {
    const p = this.stationOf(y), m = this.mouth?.sys === y.id ? this.mouth.body : null; return p ? (m ? [p, m] : [p]) : m ? [m] : [];
  }
  private stationOf(y: System): Body | null {
    const c = this.colonies.get(y.id); if (!c || c.gone) return null;
    // The same object while nothing changes: pictures and orbits hold on to it.
    const host = c.body ? y.byKey.get(c.body) ?? null : null, was = this.stations.get(y.id);
    if (was && was.level === c.level && was.of === host && was.star === y.bodies[0] && was.name === c.name && was.body === c.body) return was.port;
    const port = portBody(c, y); this.stations.set(y.id, { level: c.level, body: c.body, name: c.name, port, of: host, star: y.bodies[0] }); return port;
  }
  /** Colonies hostile to the player do not let the ship in. */
  hostile(u: Union | null) { return !!u && this.s.attitude[u] < -30; }
  /** A messenger of peace is let in everywhere, and so is a ship that comes back to its owner. */
  welcome(c: Colony) { return !this.hostile(c.union) || this.s.loan?.home === c.id || this.s.quests.some((q) => q.kind === 'peace' && q.to === c.id); }
  /** Nearest station that takes the ship in. */
  haven(from = this.sim.loc, want: (c: Colony) => boolean = () => true): Colony {
    let best: Colony | null = null, least = Infinity;
    for (const c of this.living()) { if (this.hostile(c.union) || !want(c)) continue; const d = wayTo(this.sim.cat, from, this.sim.t, c.id); if (d < least) { least = d; best = c; } }
    return best ?? this.colonies.get(HOME)!;
  }
  /** Station within reach of docking, and the way to it, km. */
  station(): { c: Colony; body: Body; d: number } | null {
    const y = this.sim.system, body = y?.byKey.get('p0'), c = this.colony(y?.id); if (!body || !c) return null;
    const x = this.sim.contacts.find((k) => k.body === body); return x ? { c, body, d: Math.max(0, x.d) } : null;
  }
  get canDock() { const x = this.station(); return !!x && x.d < DOCK.range && this.welcome(x.c) && !this.fighting && (this.sim.state.id === 'cruise' || this.sim.state.id === 'orbit'); }

  // ---- The ship ----
  get ship(): Ship { const { s } = this; return s.loan?.ship.id === s.active ? s.loan.ship : s.ships.find((x) => x.id === s.active) ?? s.ships[0]; }
  get borrowed() { return this.s.loan?.ship.id === this.s.active; }
  get traits(): Traits { return traits(this.ship); }
  get look(): ShipLook { const { type, model, livery } = this.ship; return { type, model, livery }; }
  /** 0..1: how much the cargo weighs on the ship. */
  get load() { return loadOf(this.ship.type, this.cargo.length, this.volume()); }
  /** Cargo of the quests on board: it lies in the same hold as the goods. */
  freight() { return this.s.quests.filter((q) => q.step === 0 || q.kind === 'colonists').reduce((v, q) => v + (this.aboard(q) ? q.volume : 0), 0); }
  aboard(q: Quest) { return q.volume > 0 && q.count < 90 && !['survey', 'worlds', 'minerals', 'mega'].includes(q.kind); }
  volume(ship = this.ship) { return stackVolume(ship.hold) + (ship === this.ship ? this.freight() : 0); }
  free() { return this.traits.hold - this.volume(); }
  taken() { return this.s.quests.reduce((n, q) => n + q.seats, 0) + this.rescued; }
  /** Capsules with people picked up on the way. */
  get rescued() { return this.s.rescued; } set rescued(n: number) { this.s.rescued = n; }
  seats() { return this.traits.seats - this.taken(); }
  /** Puts goods into the hold. Never more than fits; returns how many lots went in. */
  stow(x: Stack, volumeOf: (g: Good) => number): number {
    const v = volumeOf(x.good), n = v ? Math.min(x.n, Math.floor((this.free() + 1e-6) / v)) : x.n; if (n <= 0) return 0;
    const same = this.ship.hold.find((y) => y.good === x.good && y.from === x.from && y.loot === x.loot);
    if (same) { same.cost = (same.cost * same.n + x.cost * n) / (same.n + n); same.n += n; } else this.ship.hold.push({ ...x, n }); this.events.emit('ship', {}); return n;
  }

  // ---- Rules of the flight ----
  get pace() { return this.traits.speed * (this.ship.hull < this.traits.hull * HARM.alarm ? HARM.limp : 1) * (this.fast ? DARE.pace : 1); }
  get push() { const t = this.traits; return t.push * drag(this.load, t.perk) * (this.ship.fuel <= 0 ? FUEL.empty : 1); }
  /** Consumption in a warp: a loaded Industrial takes twice as much. */
  get thirst() { return this.traits.warp * (1 + DOCKING.fuel * this.load); }
  /** Fuel for a warp of this length, units. */
  cost(km: number) { return warpFuelKm(km) * this.thirst; }
  /** Fuel for a warp to an object from here, and what is needed from there to the nearest station with fuel. */
  forecast(id: string): { need: number; left: number; further: number; enough: boolean } | null {
    const o = this.sim.cat.lookup(id); if (!o) return null; const need = this.daring ? 0 : this.cost(len(this.sim.relTo(o))), at = this.sim.cat.locOf(o), left = this.ship.fuel - need;
    const port = isPort(id) ? null : this.haven(at), further = port ? this.cost(wayTo(this.sim.cat, at, this.sim.t, port.id) * KM_PER_LY) : 0; return { need, left, further, enough: left >= further };
  }
  mayWarp(target: string, km: number) {
    if (this.fighting && this.calm < COMBAT.away) { this.events.emit('note', { key: 'col.no.warpFight', cue: 'error' }); return false; }
    if (this.daring || this.ship.fuel >= this.cost(km) - 1e-6) return true;
    this.events.emit('noFuel', { target, need: this.cost(km) }); return false;
  }
  warp(w: WarpState, left: number) {
    if (w.price < 0) { w.price = this.daring ? 0 : this.cost(w.start); this.fast = this.daring; if (this.daring) { this.daring = false; this.events.emit('dare', { target: w.target }); } }
    const want = w.price * (left <= 0 ? 1 : spentPart(w.start, left, w.progress)); if (want > w.paid) { this.burn(want - w.paid); w.paid = want; }
    if (left <= 0) this.fast = false;
  }
  thrust(dt: number, boost: boolean) { this.burn((FUEL.thrust / 60) * this.traits.thrust * (1 + DOCKING.fuel * this.load) * (boost ? FUEL.boost : 1) * dt); }
  /** Distances reported by the modules that put things into the world. */
  readonly rooms: (() => number)[] = [];
  room() { let d = Infinity; for (const f of this.rooms) d = Math.min(d, f()); return d; }
  burn(n: number) {
    const x = this.ship, t = this.traits; x.fuel = Math.max(0, x.fuel - n); const part = x.fuel <= 0 ? 0 : x.fuel < t.tank * 0.15 ? 0.5 : 1;
    if (part < this.wasFuel) this.events.emit('fuel', { state: part ? 'low' : 'empty' }); this.wasFuel = part;
  }

  // ---- Harm ----
  /** `only`: the hull is safe. */
  hurt(amount: number, from: Blow, only = false) {
    if (amount <= 0 || this.sim.state.id === 'dock' || this.sim.state.id === 'tunnel') return; const x = this.ship, h = strike(x, amount, only), t = this.traits; this.calm = 0;
    this.events.emit('hit', { from, shield: h.shield, hull: h.hull });
    if (this.wasUp && x.shield <= 0) { this.wasUp = false; this.events.emit('shield', { on: false }); }
    const part = x.hull / t.hull, level = part < HARM.alarm ? 0 : part < HARM.smoke ? 0.5 : 1; if (level < this.wasHull && x.hull > 0) this.events.emit('hull', { state: level ? 'smoke' : 'alarm' }); this.wasHull = level;
    for (const f of this.onHurt) f(amount, from, h.hull);
  }
  /** Every step of the flight. */
  step(dt: number) {
    const { sim } = this, x = this.ship, t = this.traits; this.calm += dt; if (sim.state.id !== 'warp' && !(sim.state instanceof OrbitState && sim.state.way)) this.fast = false;
    // Heat near a star and in a disk grows with closeness.
    let near = 0; for (const c of sim.contacts) { const b = c.body; if (b.hole?.disk) { const k = diskAt(b, c.rel, sim.t); near = Math.max(near, k.gas * 0.5, k.deep); } else if (b.star && !b.hole) near = Math.max(near, clamp(1 - c.d / (b.radius * 0.22))); }
    this.heat = near; if (near > HARM.zone && sim.state.id !== 'tunnel') {
      const k = (near - HARM.zone) / (1 - HARM.zone); this.hurt((HARM.heat[0] + (HARM.heat[1] - HARM.heat[0]) * k) * dt, 'heat'); this.danger += dt;
      if (this.danger >= DARE.time && !this.daring && x.shield > 0) { this.daring = true; this.events.emit('note', { key: 'col.dare', cue: 'notice' }); }
    } else this.danger = Math.max(0, this.danger - dt * 2);
    // The wave of an exploding star takes half of the shield at most and never touches the hull.
    const w = sim.director.shield.heat; if (w > 0.05) { const most = t.shield * HARM.wave, harm = Math.min(most - this.waved, w * dt * most * 0.3); if (harm > 0) { this.waved += harm; this.hurt(harm, 'wave', true); } } else if (!sim.director.shield.level) this.waved = 0;
    recover(x, t, this.calm, dt); if (!this.wasUp && x.shield > t.shield * 0.25) { this.wasUp = true; this.events.emit('shield', { on: true }); }
    if (x.hull <= 0) { this.tow(true); return; }
    this.slow -= dt; if (this.slow <= 0) { this.slow = 1; this.tend(); }
  }
  /** Things that are looked at once a second. */
  readonly tends: (() => void)[] = [];
  /** Told about every blow, after it has landed. */
  readonly onHurt: ((amount: number, from: Blow, hull: number) => void)[] = [];
  private tend() { const now = this.sim.playTime; if (this.s.things.some((x) => x.until && x.until < now)) this.s.things = this.s.things.filter((x) => !x.until || x.until >= now); for (const f of this.tends) f(); }

  // ---- Rescue ----
  /** The rescuers bring the ship to the nearest station. `lost`: the hull gave way; otherwise the player has called them. */
  tow(lost: boolean) {
    const { s, sim } = this, c = this.haven(); let wreck = 0; for (const f of this.onTow) f(lost);
    this.ship.hold = []; this.cargo = []; this.rescued = 0;
    if (lost && s.loan && this.borrowed) { wreck = Math.round(SHIPS[s.loan.ship.type].price * MONEY.wreck); s.wreck += wreck; s.loan = null; s.done.wrecked = (s.done.wrecked ?? 0) + 1; const own = s.ships.find((x) => x.at === c.id) ?? s.ships[0]; s.active = own.id; own.at = null; }
    const bill = billOf(s), x = this.ship, t = this.traits; x.fuel = Math.max(x.fuel, t.tank * MONEY.left); x.hull = Math.max(x.hull, t.hull * MONEY.left); x.shield = t.shield; this.calm = 99; this.danger = 0; this.daring = false; this.wasUp = true; this.wasHull = 0.5; this.wasFuel = 1; this.waved = 0;
    s.done.towed = (s.done.towed ?? 0) + 1; this.trust(REPUTATION.tow); s.port = c.id;
    // Being towed takes a while in the world, not in the game.
    sim.t += 20 * 60 * TIME_SCALE; sim.cat.now = sim.t;
    this.events.emit('tow', { to: c.id, paid: bill.paid, debt: bill.debt, lost, wreck }); this.events.emit('ship', {});
  }

  // ---- Money and trust ----
  pay(sum: number, why: string): number { const held = earn(this.s, Math.round(sum)); this.events.emit('money', { sum: Math.round(sum) - held, why }); return held; }
  spend(sum: number, why: string): boolean { const n = Math.round(sum); if (this.s.credits < n) return false; this.s.credits -= n; if (n) this.events.emit('money', { sum: -n, why }); return true; }
  get rank() { return rankOf(this.s.reputation); }
  get discount() { return discountOf(this.s.reputation); }
  trust(change: number) {
    const was = this.rank, before = this.s.reputation; this.s.reputation = Math.max(0, Math.round(before + change)); if (this.s.reputation !== before) this.events.emit('reputation', { change: this.s.reputation - before });
    if (this.rank > was) this.events.emit('rank', { rank: this.rank });
  }

  // ---- Services of a station ----
  fuelPrice() { return fuelPrice(this.s.reputation); }
  repairPrice() { return repairPrice(this.s.reputation); }
  /** Fills the tank as far as the money goes; up to 30% of the tank is filled on credit when there is none. Returns units. */
  refuel(want = Infinity): number {
    const x = this.ship, t = this.traits, p = this.fuelPrice(), need = Math.min(want, t.tank - x.fuel), can = Math.min(need, this.s.credits / p); let n = Math.max(0, can);
    if (n > 0) { const cost = Math.min(this.s.credits, Math.ceil(n * p)); this.s.credits -= cost; x.fuel = Math.min(t.tank, x.fuel + n); this.events.emit('money', { sum: -cost, why: 'fuel' }); }
    const least = t.tank * FUEL.credit; if (x.fuel < least && want === Infinity) { const more = least - x.fuel; this.s.debt = Math.min(MONEY.debt, this.s.debt + Math.round(more * p)); x.fuel = least; n += more; }
    this.wasFuel = 1; return n;
  }
  repair(): number {
    const x = this.ship, t = this.traits, p = this.repairPrice(), n = Math.min(t.hull - x.hull, this.s.credits / p); if (n <= 0) return 0; const cost = Math.min(this.s.credits, Math.ceil(n * p)); this.s.credits -= cost; x.hull = Math.min(t.hull, x.hull + n); this.wasHull = x.hull / t.hull < HARM.alarm ? 0 : x.hull / t.hull < HARM.smoke ? 0.5 : 1;
    this.events.emit('money', { sum: -cost, why: 'repair' }); return n;
  }
  /** Ordinary time of a warp between two places for a ship of this pace, s, with turning and manoeuvres. */
  timeFor(ly: number, pace: number, push = 1) { return warpTime(Math.max(ly * KM_PER_LY, 3e7), 2e4, 2e4, pace, push) + 22; }
  loanLimit(ly: number, pace: number) { return Math.max(LOAN.least, LOAN.back * this.timeFor(ly, pace)); }
  goto(id: string) { return isPort(id) ? id : portId(sysOf(id)); }
}
