import { len, mul, norm, qLook, qNorm, type Quat } from '../core/math';
import { GENERATOR_VERSION, WORLD_SEED } from '../core/rng';
import type { Autopilot } from '../autopilot/autopilot';
import type { Career } from '../career/career';
import { cloneLoc, type Loc } from '../space/frames';
import type { Sim } from '../flight/sim';
import { HOME } from '../career/colony';
import { placeAtPort } from '../career/dock';
import { placeAtStart } from '../flight/start';
import { CruiseState, OrbitState } from '../flight/states';
import type { Route } from '../navigation/route';
import { canExplode, collisions, isDisaster, mayHarm, type EventRec } from '../universe/fate';
import { getGalaxy } from '../universe/galaxies';
import { SaveError, type JournalEntry, type SaveData } from './codec';

export interface Game { sim: Sim; route: Route; autopilot: Autopilot; journal: JournalEntry[]; /** Where the player is looking. */ rig?: { q: Quat }; /** Present in Colonization only. */ career?: Career | null }
type Stable = Pick<SaveData, 'loc' | 'q' | 'speed' | 'worldTime' | 'orbit' | 'view'>;

/** Remembers the last state it is safe to resume from: neither a warp nor a tunnel. */
export class StableTracker {
  private last: Stable | null = null;
  tick(sim: Sim, view?: Quat) {
    const st = sim.state;
    if (st.id === 'cruise' || (st instanceof OrbitState && st.settled)) {
      this.last = { loc: cloneLoc(sim.loc), q: [...sim.q], speed: st.id === 'cruise' ? sim.speed : 0, worldTime: sim.t, orbit: st instanceof OrbitState ? st.save() : null, view: view && [...view] };
    }
  }
  reset() { this.last = null; }
  get(sim: Sim, view?: Quat): Stable { if (!this.last) this.tick(sim, view); return this.last ?? { loc: cloneLoc(sim.loc), q: [...sim.q], speed: 0, worldTime: sim.t, orbit: null }; }
}

export function capture(g: Game, stable: StableTracker, kind: 'full' | 'short'): SaveData {
  const s = stable.get(g.sim, g.rig?.q);
  return {
    kind, seed: WORLD_SEED, generator: GENERATOR_VERSION, date: Date.now(), playTime: g.sim.playTime, limit: g.sim.limit, ...s,
    target: g.sim.target, route: { stops: [...g.route.stops], index: g.route.index, auto: g.autopilot.active },
    visited: [...g.sim.visited], journal: g.journal.map((j) => ({ ...j })), links: [...g.sim.cat.links],
    events: g.sim.cat.events.map((e) => ({ ...e })), due: g.sim.director.due, career: kind === 'full' ? g.career?.write() : undefined,
  };
}

/** Moves the ship outside if a saved place is no longer valid. Returns true when it had to move. */
function restorePlace(sim: Sim, d: SaveData): boolean {
  const { cat } = sim;
  let loc: Loc = cloneLoc(d.loc), moved = false;
  if (loc.gal >= 0 && !getGalaxy(loc.gal)) moved = true;
  else if (loc.sys) {
    const sys = cat.system(loc.sys);
    if (!sys || !loc.sys.startsWith(`${loc.gal}/`)) moved = true;
    else if (loc.body && !sys.byKey.has(loc.body)) { loc = { ...loc, body: '0', p: mul(norm(loc.p), sys.bodies[0].arrive) }; moved = true; }
  }
  if (moved && loc.body !== '0') { placeAtStart(sim); return true; }
  sim.place(loc, qNorm(d.q));
  for (const c of sim.contacts) {
    if (c.d < 0) {
      const p = norm(c.rel);
      sim.place({ ...cat.locOf(cat.bodyObj(sim.system!, c.body)), p: mul(p, c.body.arrive) }, qLook(mul(p, -1), [0, 1, 0]));
      return true;
    }
  }
  return moved;
}

/** Events that could really have happened: the rest of a damaged or invented list is dropped. */
function lawful(sim: Sim, list: EventRec[], t: number): EventRec[] {
  const harmed = new Set<string>();
  return list.filter((e) => {
    const sys = sim.cat.system(e.sys); if (!sys || e.sys !== sys.id || e.at > t + 100) return false;
    if (!isDisaster(e.kind)) return !!e.p;
    if (harmed.has(e.sys) || !mayHarm(sys, true) || !(e.kind === 'nova' ? canExplode(sys) : collisions(sys).some((c) => c.a === e.a && c.b === e.b))) return false;
    harmed.add(e.sys); return true;
  });
}

/** Replaces the current progress. A short code changes only the place. */
export function apply(g: Game, d: SaveData): { relocated: boolean } {
  const { sim } = g;
  if (d.seed !== WORLD_SEED) throw new SaveError('world');
  // Progress of one mode never lands in the other, and a mere place means nothing where fuel counts.
  if (!!g.career !== !!d.career) throw new SaveError('mode');
  const { cat } = sim;
  const wasAuto = g.autopilot.active;
  g.autopilot.active = false;
  if (d.kind === 'full') {
    // Everything is validated against the catalog; what does not exist is dropped.
    cat.links.clear(); cat.known.clear();
    cat.setEvents([]); cat.now = d.worldTime;
    for (const [a, b] of d.links) {
      const oa = cat.resolve(a);
      if (oa?.type === 'wormhole' && cat.wormholeExit(a) === b) cat.link(a, b);
    }
    g.journal.length = 0;
    for (const j of d.journal) {
      const o = cat.resolve(j.id);
      if (o?.hidden) { cat.known.add(o.id); g.journal.push(j); }
    }
    // The world is checked untouched, then everything that has happened is applied to it.
    cat.setEvents(lawful(sim, d.events ?? [], d.worldTime));
    sim.playTime = d.playTime; if (d.career) g.career!.read(JSON.parse(d.career));
    sim.visited = new Map(d.visited);
    sim.playTime = d.playTime; sim.limit = d.limit;
    g.route.stops = d.route.stops.filter((id) => cat.lookup(id));
    g.route.index = Math.min(d.route.index, g.route.stops.length);
    sim.director.reset(d.due);
  } else { cat.now = d.worldTime; cat.shiftEvents(d.worldTime - sim.t); sim.director.reset(sim.director.due); }
  sim.t = d.worldTime;
  sim.halt = false;
  sim.state = new CruiseState();
  sim.setTarget(d.kind === 'full' ? d.target : null);
  const relocated = restorePlace(sim, d) || d.generator !== GENERATOR_VERSION;
  if (!relocated) sim.speed = Math.min(d.speed, sim.cruiseCap(false));
  // Saves of earlier versions could have a target apart from the route.
  if (d.kind === 'full' && sim.target && g.route.current !== sim.target && !(g.route.done && g.route.stops.at(-1) === sim.target)) g.route.aim(sim.target);
  if (d.kind === 'full' && !relocated) {
    if (d.orbit && cat.lookup(d.orbit.id)) {
      const n = len(d.orbit.n) > 0.5 ? norm(d.orbit.n) : ([0, 1, 0] as const);
      sim.setState(new OrbitState(d.orbit.id, { ...d.orbit, n: [...n] }));
    }
    if (d.route.auto && g.route.current) {
      if (d.orbit) g.autopilot.active = true; else g.autopilot.toggle();
    }
  } else if (wasAuto) sim.setState(new CruiseState());
  sim.refresh();
  return { relocated };
}

export function reset(g: Game) {
  const { sim } = g;
  g.autopilot.active = false; g.route.clear(); g.journal.length = 0;
  sim.cat.links.clear(); sim.cat.known.clear(); sim.cat.now = 0; sim.cat.setEvents([]);
  sim.visited.clear(); sim.t = 0; sim.playTime = 0; sim.limit = 1; sim.halt = false;
  sim.setTarget(null); sim.state = new CruiseState();
  sim.director.reset(); g.career?.reset();
  if (g.career) placeAtPort(sim, HOME); else placeAtStart(sim);
}
