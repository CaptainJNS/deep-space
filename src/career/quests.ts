import { len, type V3 } from '../core/math';
import { hash, hashStr, Rng } from '../core/rng';
import { OrbitState } from '../flight/states';
import { KM_PER_LY } from '../space/units';
import type { ShipId } from '../ships/look';
import { SHIP_IDS } from '../ships/look';
import { density, getGalaxy } from '../universe/galaxies';
import { starsNear } from '../universe/stars';
import type { Body, System } from '../universe/types';
import { ATTITUDE, COLONISTS, DOCKING, FUEL, LOAN, QUESTS, RANKS, REPUTATION, SHIPS, SURVEY, UNIONS, type Union } from './balance';
import type { Career } from './career';
import { portId, type Colony } from './colony';
import { rewardOf } from './economy';
import { warpFuel } from './ships';
import type { Quest, QuestKind } from './state';
import { hasFind, Survey } from './survey';

export const TEXTS = 6;
export const BY_SHIP: Record<ShipId, QuestKind[]> = { explorer: ['survey', 'worlds', 'minerals', 'mega'], streamlined: ['parcel', 'medicine', 'vip'], industrial: ['cargo', 'module', 'colonists', 'tow'], fighter: ['defense', 'escort', 'destroy', 'patrol'] };
const SHIP_OF = Object.fromEntries(SHIP_IDS.flatMap((s) => BY_SHIP[s].map((k) => [k, s]))) as Partial<Record<QuestKind, ShipId>>;
/** Kinds that open later than the others. */
const FROM_RANK: Partial<Record<QuestKind, number>> = { mega: 2, vip: 4, colonists: 1, destroy: 1 };
const SCANS: QuestKind[] = ['survey', 'worlds', 'minerals', 'mega'], FIGHTS: QuestKind[] = ['defense', 'escort', 'destroy'];
export const isScan = (k: QuestKind) => SCANS.includes(k) || k === 'patrol';
export const isFight = (k: QuestKind) => FIGHTS.includes(k);
/** Time that the work itself takes, s. */
const WORK: Partial<Record<QuestKind, number>> = { survey: 70, worlds: 70, minerals: 70, mega: 110, patrol: 70, tow: 80, module: 80, colonists: 70, defense: 240, escort: 240, destroy: 260 };
const WANTED: Partial<Record<QuestKind, string[]>> = { survey: ['earthlike', 'ocean'], worlds: ['ocean', 'desert', 'ice', 'earthlike'], minerals: ['lava', 'rocky', 'desert'], patrol: ['gasGiant', 'iceGiant', 'earthlike', 'rocky', 'ocean'], escort: ['gasGiant', 'ocean', 'desert', 'iceGiant', 'earthlike'], destroy: ['rocky', 'ice', 'lava', 'desert', 'gasGiant'], tow: ['rocky', 'ice', 'lava', 'desert', 'gasGiant', 'iceGiant'] };

export interface Offer extends Quest { /** "colony:epoch:number". */ key: string; ly: number }
/** Why an offer cannot be accepted now. */
export type Refusal = 'full' | 'rank' | 'ship' | 'seats' | 'hold' | 'docks' | 'loan';

export class Quests {
  /** The quest whose body is being surveyed now, and the maps of all bodies surveyed so far, by quest. */
  scanning: Quest | null = null; private maps = new Map<number, Survey>();
  /** Progress of a survey, 0..1. Without a quest: of the one under way. */
  scanOf(q: Quest | null = this.scanning) { return q ? this.maps.get(q.id)?.done ?? 0 : 0; }
  get scan() { return this.scanOf(); }
  mapOf(q: Quest | null = this.scanning) { return q ? this.maps.get(q.id) ?? null : null; }
  constructor(private c: Career) { c.onTow.push(() => this.towed()); c.tends.push(() => this.late()); }
  get list() { return this.c.s.quests; }

  // ---- Boards ----
  private cache = new Map<string, { key: string; list: Offer[] }>();
  board(id: string): Offer[] {
    const { c } = this, at = c.colony(id); if (!at) return []; const epoch = Math.floor(c.sim.playTime / QUESTS.renew), type = c.ship.type, key = `${epoch}:${type}:${at.level}:${c.rank}:${c.s.difficulty}:${c.colonies.size}`;
    let hit = this.cache.get(id); if (!hit || hit.key !== key) { this.cache.set(id, (hit = { key, list: this.compose(at, epoch, type) })); if (this.cache.size > 12) this.cache.delete(this.cache.keys().next().value!); }
    const fresh = (o: Offer) => !c.s.taken.includes(o.key) && !!c.colony(o.to) && !(o.target && !c.sim.cat.resolve(o.target)?.sys), out = hit.list.filter(fresh), may = this.reachable() * 0.95;
    // There is always something to do for the ship that is here: when the last such offer has been taken, another one appears.
    for (let k = 0; k < 40 && !out.some((o) => !o.loan && o.fuel <= may && (!o.ship || o.ship === type) && o.rank <= c.rank && o.seats <= c.seats()); k++) { const o = this.own(at, epoch, type, 100 + k); if (o && fresh(o) && o.fuel <= may) { hit.list.push(o); out.push(o); } }
    return out;
  }
  /** A quest near the station for this very ship. */
  private own(at: Colony, epoch: number, type: ShipId, i: number): Offer | null {
    const { c } = this, x = new Rng(hash(hashStr(at.id), epoch, 53, i, SHIP_IDS.indexOf(type))), rank = i > 120 ? 0 : Math.min(c.rank, x.int(0, 2)); let kind = x.pick(BY_SHIP[type].filter((k) => (FROM_RANK[k] ?? 0) <= rank)); if (c.s.difficulty === 'none' && isFight(kind)) kind = 'patrol';
    const o = this.make(at, kind, rank, x, 100, `${at.id}:${epoch}:${i}`); if (o) o.loan = false; return o;
  }
  private compose(at: Colony, epoch: number, type: ShipId): Offer[] {
    const { c } = this, seed = hash(hashStr(at.id), epoch, 53), r = new Rng(seed), [lo, hi] = QUESTS.board[at.level - 1], n = r.int(lo, hi), out: Offer[] = []; for (let k = 0; k < 9 && !out.length; k++) { const o = this.own(at, epoch, type, k + 50); if (o) out.push(o); }
    for (let i = 1; i < n; i++) {
      const x = new Rng(hash(seed, i, 7)); let q: Offer | null = null;
      for (let t = 0; t < 8 && !q; t++) {
        const ship = x.chance(0.4) ? type : x.pick(SHIP_IDS), any = x.chance(0.18), rank = Math.max(0, Math.min(5, c.rank + (x.chance(0.16) ? 1 : -x.int(0, 2))));
        let kind = any ? 'passenger' as QuestKind : x.pick(BY_SHIP[ship].filter((k) => (FROM_RANK[k] ?? 0) <= rank)); if (c.s.difficulty === 'none' && isFight(kind)) kind = 'patrol';
        q = this.make(at, kind, rank, x, undefined, `${at.id}:${epoch}:${i}`);
      }
      if (q && q.ship === type) q.loan = false;
      if (q && !out.some((o) => o.kind === q!.kind && o.to === q!.to && o.target === q!.target)) out.push(q);
    }
    return out;
  }
  /** Builds a quest and checks that it can be done. Null: nothing suitable was found around. */
  make(at: Colony, kind: QuestKind, rank: number, r: Rng, reach = RANKS.reach[rank], key = '', to?: Colony, target?: string): Offer | null {
    const { c } = this, { cat } = c.sim, ship = SHIP_OF[kind] ?? null, here = cat.system(at.id); if (!here) return null; const b = ship ? SHIPS[ship] : SHIPS.industrial, warp = ship ? b.warp : 1.6, pace = ship ? b.speed : 0.6;
    let dest = to ?? at, goal: string | null = target ?? null, out = 0, back = 0, volume = 0, units = 0, seats = 0, fragile = false, dangerous = false, factor = 1;
    const far = (x: V3, y: V3) => len([x[0] - y[0], x[1] - y[1], x[2] - y[2]]), place = (y: System): V3 => { const g = getGalaxy(y.gal)!.pos; return [y.pos[0] + g[0], y.pos[1] + g[1], y.pos[2] + g[2]]; }, home = place(here);
    if (!to && ['parcel', 'medicine', 'vip', 'passenger', 'cargo', 'module', 'colonists'].includes(kind)) {
      const all = c.living().filter((x) => x.id !== at.id && !c.hostile(x.union)).map((x) => ({ x, d: far(home, place(cat.system(x.id)!)) })).sort((m, n) => m.d - n.d);
      const solid = (x: Colony) => { const p = x.body ? cat.system(x.id)?.byKey.get(x.body)?.planet : null; return !!p && p.kind !== 'gasGiant' && p.kind !== 'iceGiant'; }, fit = kind === 'colonists' ? all.filter((o) => solid(o.x)) : all, near = fit.filter((o) => o.d <= reach);
      const pick = near.length ? r.pick(rank >= 3 && reach === Infinity && r.chance(0.7) ? near.filter((o) => o.d > 1e5).concat(near.slice(-1)) : rank >= 1 && reach > 100 ? near.slice(Math.floor(near.length * 0.3)) : near) : fit[0]; if (!pick) return null;
      dest = pick.x; out = pick.d; if (kind === 'colonists') goal = `${dest.id}#${dest.body}`;
    } else if (to) out = far(home, place(cat.system(to.id)!));
    if (kind === 'defense') { goal = portId(at.id); }
    else if (!goal && (isScan(kind) || kind === 'escort' || kind === 'destroy' || kind === 'tow')) { const x = this.search(here, kind, rank, reach, r); if (!x) return null; goal = x.id; out = far(home, place(x.sys)); back = out; }
    if (kind === 'parcel') { volume = r.int(1, 20); fragile = r.chance(0.3); } else if (kind === 'medicine') { volume = r.int(4, 16); fragile = true; factor = 1.05; } else if (kind === 'vip') { seats = r.int(1, 3); factor = 1.15; } else if (kind === 'passenger') { seats = 1; }
    else if (kind === 'cargo') { units = r.int(1, DOCKING.places); dangerous = r.chance(0.28); fragile = !dangerous && r.chance(0.3); factor = 0.9 + units * 0.06; } else if (kind === 'module') { units = r.int(1, 2); factor = 1.08; }
    else if (kind === 'colonists') { const big = r.chance(0.35), x = COLONISTS[big ? 'large' : 'small']; volume = x.capsules + x.equipment; factor = big ? 1.2 : 1.05; } else if (kind === 'tow') units = 1;
    const load = 1 + DOCKING.fuel * (kind === 'colonists' ? volume / SHIPS.industrial.hold : ship === 'industrial' ? units / DOCKING.places : 0), push = 1 - DOCKING.slow * (load - 1);
    const urgent = (kind === 'parcel' || kind === 'medicine') && r.chance(kind === 'medicine' ? 0.7 : 0.45), risk = isFight(kind) ? 1 + r.int(0, 1) + (rank >= 4 ? 1 : 0) : r.chance(0.2 + rank * 0.06) ? r.int(1, 2) : 0;
    const legs = [out, ...(back ? [back] : [])], fuel = legs.reduce((s, d) => s + warpFuel(Math.max(d, 1e-6)), kind === 'module' || kind === 'colonists' ? 2 : 0) * warp * load, tank = b.tank;
    // What cannot be done on a full tank is never offered: in between there is a station only where cargo is delivered.
    if ((back ? fuel : warpFuel(Math.max(out, 1e-6)) * warp * load) > tank * 0.94) return null;
    const time = legs.reduce((s, d) => s + c.timeFor(d, pace, push), 0) + (WORK[kind] ?? 0), against = kind === 'destroy' && rank >= 2 && at.union && r.chance(0.35) ? r.pick(UNIONS.filter((u) => u !== at.union)) : null;
    const pay = rewardOf(rank, ship, fuel, factor * (urgent ? QUESTS.urgentPay : 1) * (dangerous ? QUESTS.dangerous.pay : 1) * (1 + risk * 0.06) * r.range(0.94, 1.06));
    const loan = !!ship && at.level === 3 && r.chance(LOAN.share);
    return { id: 0, kind, ship, rank, urgent, seed: r.seed(), text: r.int(0, TEXTS - 1), from: at.id, to: dest.id, target: goal, pay, limit: Math.round(time * (urgent ? QUESTS.urgent : QUESTS.slack)), fuel, risk, union: at.union, against, volume, units, seats, fragile, dangerous, taken: 0, due: 0, step: 0, count: 0, spoiled: 0, bonus: 0, chain: 0, loan, flight: kind === 'parcel' && r.chance(0.35), key, ly: out };
  }
  /** Looks for a place for the work: a few points within reach, and the systems around them. */
  search(from: System, kind: QuestKind, rank: number, reach: number, r: Rng): { id: string; sys: System } | null {
    const { cat } = this.c.sim, want = WANTED[kind], g0 = getGalaxy(from.gal)!;
    const suits = (y: System): Body | null => {
      if (y.star.type === 'rogue' || y.star.type === 'blackHole' || cat.recsOf(y.id).length) return null; const secret = y.bodies.find((b) => b.key === 'm0');
      if (kind === 'mega') return secret && !cat.known.has(secret.id) ? y.bodies[0] : null;
      if (y.bodies.some((b) => b.hidden && !cat.known.has(b.id))) return null; const l = y.bodies.filter((b) => b.planet && !b.parent && want!.includes(b.type)); return l.length ? r.pick(l) : null;
    };
    for (let i = 0; i < 14; i++) {
      let g = g0, p: V3; const d = r.dir();
      if (reach === Infinity && r.chance(0.45)) {
        // Another galaxy: near one of its colonies, where fuel can be had.
        const others = this.c.living().filter((x) => x.level === 3 && !x.id.startsWith(`${from.gal}/`)); if (!others.length) continue; const y = cat.system(r.pick(others).id)!; g = getGalaxy(y.gal)!; const s = r.range(20, 400); p = [y.pos[0] + d[0] * s, y.pos[1] + d[1] * s * 0.3, y.pos[2] + d[2] * s];
      } else {
        const top = Math.min(reach, 60000), s = rank >= 2 && top > 1000 ? 1000 * Math.pow(top / 1000, r.f()) : top * Math.cbrt(r.range(0.05, 1)) * 0.86; p = [from.pos[0] + d[0] * s, from.pos[1] + d[1] * Math.min(s, 260), from.pos[2] + d[2] * s]; if (density(g, p) < 0.12) continue;
      }
      const stars = starsNear(g, p, kind === 'mega' ? 40 : reach <= 100 ? 22 : 26, [0, 1, 2]).filter((s) => { const e = Math.hypot(s.x - from.pos[0], s.y - from.pos[1], s.z - from.pos[2]); return g !== g0 || (e <= reach && `${g.idx}/${s.sid}` !== from.id); }).sort((a, b) => a.seed - b.seed);
      for (const s of stars.slice(0, kind === 'mega' ? 60 : 9)) { const y = cat.systemOf(g.idx, s), b = suits(y); if (b) return { id: b.id, sys: y }; }
    }
    return null;
  }

  // ---- Agreement ----
  /** What stands in the way of accepting an offer. */
  refusal(o: Offer | Quest): Refusal | null {
    const { c } = this; if (this.list.length >= QUESTS.most && !o.chain) return 'full'; if (o.rank > c.rank) return 'rank';
    if (o.loan && o.ship !== c.ship.type) { if (c.s.loan) return 'loan'; return this.list.some((q) => q.seats || q.volume || q.units) ? 'loan' : null; }
    if (o.ship && o.ship !== c.ship.type) return 'ship'; if (o.seats > c.seats()) return 'seats'; if (o.volume > c.free()) return 'hold'; if (o.units > this.places()) return 'docks';
    return null;
  }
  /** Free places for containers outside. */
  places() { return (this.c.ship.type === 'industrial' ? DOCKING.places : 0) - this.c.cargo.length - this.list.filter((q) => q.kind === 'tow' && q.count === 0).length; }
  /** Accepts an offer. The ship that is lent has to be handed over first, see fleet.ts. */
  take(o: Offer): Quest | null {
    const { c } = this; if (this.refusal(o)) return null; const { key, ly: _ly, ...rest } = o, q: Quest = { ...rest, id: c.s.next++, taken: c.sim.playTime, due: c.sim.playTime + o.limit }; if (key) { c.s.taken.push(key); if (c.s.taken.length > 40) c.s.taken.shift(); }
    this.list.push(q); if (q.kind === 'cargo' || q.kind === 'module') for (let i = 0; i < q.units; i++) c.cargo.push({ id: c.s.next++, kind: q.kind === 'cargo' ? 'container' : 'module', sys: q.from, body: 'p0', p: [0, 0, 0], q: 0, seed: hash(q.seed, i), quest: q.id, good: null, n: 0, from: null, until: 0, fixed: false });
    this.onTake.forEach((f) => f(q)); c.events.emit('quest', { quest: q, what: 'taken' }); c.events.emit('ship', {}); this.lead(q); return q;
  }
  readonly onTake: ((q: Quest) => void)[] = [];
  /** What else has to happen when a quest ends in any way. */
  readonly onEnd: ((q: Quest, how: 'done' | 'failed' | 'given') => void)[] = [];
  /** Where a quest leads now. */
  goal(q: Quest): string { return q.step === 0 && q.target ? (this.seen(q) ? this.subject(q) : q.target) : portId(q.to); }
  /** The structure of a strange signal has been found, and the ship is in its system. */
  private seen(q: Quest) { const { cat, loc } = this.c.sim; if (q.kind !== 'mega' || !loc.sys || !q.target!.startsWith(`${loc.sys}#`)) return false; const b = cat.resolve(this.subject(q))?.body; return !!b && cat.isVisible(b); }
  /** From then on the way leads to the structure itself and not to its star. */
  private turn() {
    const { sim, route } = this.c; for (const q of this.list) {
      if (q.kind !== 'mega' || q.step || !this.seen(q)) continue; const id = this.subject(q), i = route.stops.indexOf(q.target!, route.index); if (i >= 0) route.stops[i] = id; if (sim.target === q.target) sim.setTarget(id);
    }
  }
  /** Installed by the game: puts a place at the head of the route. */
  aim: (id: string) => void = (id) => { this.c.route.aim(id); this.c.sim.setTarget(id); };
  lead(q: Quest) { this.aim(this.goal(q)); }
  byId(id: number) { return this.list.find((q) => q.id === id) ?? null; }
  /** The work at the target is done: what is left is to report, or nothing. */
  ready(q: Quest) { if (q.step) return; q.step = 1; this.c.events.emit('quest', { quest: q, what: 'ready' }); this.lead(q); }
  isLate(q: Quest) { return this.c.sim.playTime > q.due; }
  private warned = new Set<number>();
  private late() { for (const q of this.list) if (this.isLate(q) && !this.warned.has(q.id)) { this.warned.add(q.id); this.c.events.emit('quest', { quest: q, what: 'late' }); } }
  /** What the player gets if it is finished now. */
  worth(q: Quest) { return Math.round((q.pay * (this.isLate(q) ? QUESTS.late : 1) * (1 - q.spoiled) * (1 + q.bonus)) / 10) * 10; }
  private drop(q: Quest) { const { c } = this; c.s.quests = c.s.quests.filter((x) => x !== q); c.cargo = c.cargo.filter((x) => x.quest !== q.id); c.s.things = c.s.things.filter((x) => x.quest !== q.id || x.fixed); if (this.scanning === q) this.scanning = null; this.maps.delete(q.id); this.warned.delete(q.id); }
  finish(q: Quest): number {
    const { c } = this, late = this.isLate(q), sum = this.worth(q); this.drop(q); c.pay(sum, 'quest'); c.s.earned += sum; c.s.done[q.kind] = (c.s.done[q.kind] ?? 0) + 1; c.trust(late ? REPUTATION.late : REPUTATION.done + REPUTATION.perRank * q.rank);
    if (q.kind === 'peace') { if (q.against) this.warm(q.against, ATTITUDE.peace); } else if (q.union) this.warm(q.union, ATTITUDE.ordinary); if (q.against && q.kind !== 'peace') { this.warm(q.against, ATTITUDE.against); for (const u of UNIONS) if (u !== q.against && u === q.union) this.warm(u, ATTITUDE.rival - ATTITUDE.ordinary); }
    if (isFight(q.kind)) c.s.done.fights = (c.s.done.fights ?? 0) + 1;
    this.onEnd.forEach((f) => f(q, 'done')); c.events.emit('quest', { quest: q, what: 'done' }); c.events.emit('ship', {}); this.next(); return sum;
  }
  warm(u: Union, by: number) { const a = this.c.s.attitude; a[u] = Math.max(-100, Math.min(100, a[u] + by)); }
  fail(q: Quest) { this.drop(q); this.c.trust(REPUTATION.failed); this.onEnd.forEach((f) => f(q, 'failed')); this.c.events.emit('quest', { quest: q, what: 'failed' }); this.c.events.emit('ship', {}); }
  give(q: Quest) { this.drop(q); this.c.trust(REPUTATION.given); this.onEnd.forEach((f) => f(q, 'given')); this.c.events.emit('quest', { quest: q, what: 'given' }); this.c.events.emit('ship', {}); this.next(); }
  private next() { const q = this.list[0], t = this.c.sim.target; if (q && (!t || t === portId(this.c.s.port))) this.lead(q); }
  /** People and cargo are lost with the ship; people themselves are saved. */
  private towed() { for (const q of [...this.list]) if (q.volume || q.units || q.seats || isFight(q.kind)) this.fail(q); this.scanning = null; }

  // ---- Work ----
  /** The body a scan is made of: a megastructure is only named after it has been found. */
  subject(q: Quest): string { return q.kind === 'mega' ? q.target!.replace(/#.*$/, '#m0') : q.target!; }
  step(dt: number) {
    this.turn(); const { sim } = this.c, st = sim.state, orbit = st instanceof OrbitState && st.settled ? st : null, q = orbit ? this.list.find((x) => x.step === 0 && x.target && isScan(x.kind) && this.subject(x) === orbit.target) ?? null : null, was = this.scanning;
    if (orbit) { orbit.haste = 1; orbit.toward = null; } const b = q ? sim.cat.resolve(orbit!.target)?.body : null; if (!q || !b) { this.scanning = null; return; }
    let m = this.maps.get(q.id); if (!m || m.body.id !== b.id) this.maps.set(q.id, (m = new Survey(b, q, hasFind(q, b.type))));
    if (q !== was) { this.scanning = q; orbit!.rise(b.radius * SURVEY.height); this.c.events.emit('quest', { quest: q, what: 'step' }); }
    // The ship flies fast over the surface and turns its orbit to what it has not seen yet. The player may lead it with Q and E.
    const spot = m.spotted; orbit!.toward = m.look(orbit!.u, orbit!.r / b.radius, sim.t, this.c.ship.type === 'explorer' ? Math.sqrt(this.c.traits.perk) : 1); orbit!.swing = SURVEY.turn; orbit!.haste = orbit!.hasteFor(SURVEY.period);
    if (!spot && m.spotted && m.done < 1) this.c.events.emit('note', { key: `found.${q.kind}`, cue: 'notice' }); void dt;
    if (m.done >= 1) { q.count = m.found ? 2 : 1; if (m.found) q.bonus = SURVEY.find; this.scanning = null; orbit!.haste = 1; orbit!.toward = null; this.ready(q); }
  }
  /** The ship has come to a station: everything meant for it is handed over. Returns what was finished. */
  report(id: string): { q: Quest; sum: number }[] {
    const out: { q: Quest; sum: number }[] = [], held = (q: Quest) => q.units > 0 && this.c.cargo.filter((x) => x.quest === q.id).length < q.units;
    for (const q of [...this.list]) {
      if (q.to !== id) continue; const brought = ['parcel', 'medicine', 'vip', 'passenger', 'cargo', 'peace'].includes(q.kind) || (q.kind === 'tow' && q.count > 0) || (q.kind === 'patrol' && q.step > 0) || (SCANS.includes(q.kind) && q.step > 0) || (isFight(q.kind) && q.step > 0);
      if (!brought || (q.kind === 'cargo' && held(q))) continue; out.push({ q, sum: this.finish(q) });
    }
    return out;
  }
  /** Fuel that can be had here: what is in the tank, what the money buys, or what is given on credit. */
  reachable() { const { c } = this, t = c.traits.tank; return Math.min(t, Math.max(c.ship.fuel + c.s.credits / c.fuelPrice(), t * FUEL.credit)); }
  /** Straight way to where a quest leads now, light years. */
  distance(q: Quest) { const o = this.c.sim.cat.lookup(this.goal(q)); return o ? len(this.c.sim.relTo(o)) / KM_PER_LY : 0; }
}
