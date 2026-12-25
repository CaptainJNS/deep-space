import { add, clamp, cross, len, mad, mul, norm, qAxis, qFwd, qMul, qRot, sub, type Quat, type V3 } from '../core/math';
import { hash, Rng } from '../core/rng';
import { CruiseState, OrbitState } from '../flight/states';
import { relKm, type Loc } from '../space/frames';
import type { Body } from '../universe/types';
import { DOCKING, QUESTS, VOLUME } from './balance';
import type { Blow, Career } from './career';
import { bayOf } from '../universe/shapes';
import { PORT } from './colony';
import type { Quests } from './quests';
import type { Quest, Thing } from './state';

/** What the X key does now: a short press or a long one, and the thing it concerns. */
export interface Deed { act: 'dock' | 'set' | 'drop' | 'beam' | 'transfer'; long: boolean; thing?: Thing; quest?: Quest; /** Why it cannot be done, a key of a text. */ no?: string }
const LARGE = ['container', 'module', 'hulk', 'section'], SMALL = ['crate', 'scrap', 'capsule'];
export const THING_SIZE: Record<Thing['kind'], number> = { container: 0.05, module: 0.055, section: 0.07, hulk: 0.075, crate: 0.012, scrap: 0.016, capsule: 0.014 };
/** Farther than this things are neither drawn nor offered, km. */
const SIGHT = 90;
/** A ship that takes a parcel over in flight. */
export interface Courier { quest: number; p: V3; v: V3; q: Quat; seed: number; done: number }

/** Cargo outside the hold: containers on the docks, the tractor beam, modules set in place, capsules dropped from orbit. */
export class Haul {
  /** Things within sight, with the way to them from the ship, km. */
  near: { x: Thing; rel: V3; d: number }[] = [];
  /** Progress of a long press, 0..1, and what it works on. */
  hold = 0; holding: Deed | null = null;
  /** Time on the bar of a drop from orbit; the mark runs there and back. */
  bar = 0; courier: Courier | null = null;
  private sharp = 0;
  constructor(private c: Career, private quests: Quests) {
    c.rooms.push(() => this.near.reduce((m, y) => (y.x.fixed ? m : Math.min(m, y.d)), this.courier ? len(this.courier.p) : Infinity));
    c.onHurt.push((n, from, hull) => this.shaken(n, from, hull));
    c.onTow.push(() => { this.stop(); this.courier = null; });
  }
  at(x: Thing): V3 { const { sim } = this.c; return relKm(sim.cat, sim.loc, { gal: +x.sys.split('/')[0], sys: x.sys, body: x.body, p: x.p }, sim.t); }
  /** Leaves something in the world at a place relative to the ship. */
  put(kind: Thing['kind'], rel: V3, more: Partial<Thing> = {}): Thing | null {
    const { sim, s } = this.c, l = sim.loc; if (!l.sys) return null;
    const x: Thing = { id: s.next++, kind, sys: l.sys, body: l.body ?? '0', p: add(l.body ? l.p : l.p, rel), q: new Rng(hash(s.next, 3)).range(0, 6.28), seed: hash(s.next, 9), quest: 0, good: null, n: 0, from: null, until: 0, fixed: false, ...more };
    if (!l.body) x.p = add(relKm(sim.cat, { gal: l.gal, sys: l.sys, body: '0', p: [0, 0, 0] }, l as Loc, sim.t), rel);
    s.things.push(x); while (s.things.length > 70) { const i = s.things.findIndex((y) => !y.quest); s.things.splice(i < 0 ? 0 : i, 1); } return x;
  }

  // ---- Arrival at a place of work ----
  /** Called on every step: stops the ship where the work is and brings the work before its eyes. */
  private arrive() {
    const { c } = this, { sim } = c, st = sim.state, q = c.s.quests.find((x) => x.kind === 'tow' && x.step === 0 && x.count === 0 && !c.s.things.some((y) => y.quest === x.id)); if (!q) return;
    const o = sim.cat.lookup(q.target!); if (!o || o.sys !== sim.loc.sys || len(sim.relTo(o)) > o.arrive * 2.2) return;
    if (st instanceof OrbitState) { if (!st.settled) return; sim.setState(new CruiseState(true)); sim.speed = 0; } if (sim.state.id !== 'cruise' || sim.speed > 200) return;
    sim.speed = 0; const r = new Rng(hash(q.seed, 77)); this.put('hulk', add(mul(sim.fwd, r.range(9, 14)), mul(r.dir(), 1.5)), { quest: q.id, seed: q.seed }); c.events.emit('note', { key: 'col.hulkSeen', cue: 'notice' });
  }

  // ---- What X does ----
  /** Quest whose capsules can be dropped from this orbit. */
  dropping(): Quest | null { const st = this.c.sim.state; return st instanceof OrbitState && st.settled ? this.c.s.quests.find((q) => q.kind === 'colonists' && q.step === 0 && q.target === st.target) ?? null : null; }
  /** Outlines of the modules that wait for their place near this station. */
  outlines(): { quest: Quest; i: number; p: V3; rel: V3; d: number; q: Quat }[] {
    const { c } = this, y = c.sim.system, port = y?.byKey.get(PORT); if (!port) return []; const out: ReturnType<Haul['outlines']> = [];
    for (const q of c.s.quests) if (q.kind === 'module' && q.to === y!.id && q.step === 0) for (let i = q.count; i < q.units; i++) { const p = this.slot(port, q, i), rel = relKm(c.sim.cat, c.sim.loc, { gal: y!.gal, sys: y!.id, body: PORT, p }, c.sim.t); out.push({ quest: q, i, p, rel, d: len(rel), q: this.turn(port, q, i) }); }
    return out;
  }
  private slot(port: Body, q: Quest, i: number): V3 { const r = new Rng(hash(q.seed, 31)), out = bayOf(port), side = norm(cross(out, [0, 1, 0]), [1, 0, 0]), n = this.c.s.things.filter((x) => x.fixed && x.sys === q.to).length; return add(add(mul(out, port.radius * 2.6), mul(side, port.radius * (r.chance(0.5) ? 1.5 : -1.5) + (i + (n - q.count) * 1.4) * 0.16)), [0, port.radius * r.range(-0.3, 0.5), 0]); }
  private turn(port: Body, q: Quest, i: number): Quat { return qMul(port.axis, qAxis([0, 1, 0], new Rng(hash(q.seed, 32, i)).range(-0.4, 0.4))); }
  deed(): Deed | null {
    const { c } = this, st = c.sim.state; if (st.id === 'tunnel' || st.id === 'dock' || st.id === 'warp') return null;
    const drop = this.dropping(); if (drop) return { act: 'drop', long: false, quest: drop };
    if (st.id !== 'cruise') return null; const own = c.cargo.find((x) => x.kind === 'module'), slot = own && this.outlines().sort((a, b) => a.d - b.d)[0]; if (slot && slot.d < DOCKING.range) return { act: 'set', long: false, quest: slot.quest };
    if (this.courier && len(this.courier.p) < DOCKING.transfer) return { act: 'transfer', long: true, quest: this.quests.byId(this.courier.quest) ?? undefined, no: c.sim.speed > 0.6 ? 'col.no.speed' : undefined };
    const big = this.near.find((y) => LARGE.includes(y.x.kind) && !y.x.fixed && y.d < DOCKING.range); if (big) return { act: 'dock', long: false, thing: big.x, no: c.ship.type !== 'industrial' ? 'col.no.industrial' : c.cargo.length >= DOCKING.places ? 'col.no.docks' : undefined };
    const small = this.near.find((y) => SMALL.includes(y.x.kind) && y.d < DOCKING.beam); if (small) return { act: 'beam', long: true, thing: small.x, no: this.cannotTake(small.x) };
    return null;
  }
  private cannotTake(x: Thing): string | undefined { if (x.kind === 'capsule') return this.c.seats() > 0 ? undefined : 'col.no.seats'; return x.good && this.c.free() + 1e-6 < VOLUME[x.good] ? 'col.no.hold' : undefined; }
  /** A short press. False: there is nothing to do here, the key goes on to the ability of the ship. */
  press(): boolean {
    const { c, quests } = this, d = this.deed(); if (!d || d.long) return false; if (d.no) { c.events.emit('note', { key: d.no, cue: 'error' }); return true; }
    if (d.act === 'dock') { const x = d.thing!; c.s.things = c.s.things.filter((y) => y !== x); x.until = 0; c.cargo.push(x); const q = quests.byId(x.quest); if (q?.kind === 'tow' && x.kind === 'hulk') { q.count = 1; quests.ready(q); } this.near = this.near.filter((y) => y.x !== x); c.events.emit('ship', {}); this.onDeed('dock', x); return true; }
    if (d.act === 'set') {
      const q = d.quest!, i = c.cargo.findIndex((x) => x.kind === 'module' && x.quest === q.id), slot = this.outlines().find((o) => o.quest === q); if (i < 0 || !slot) return false;
      const [x] = c.cargo.splice(i, 1); c.s.things.push({ ...x, sys: q.to, body: PORT, p: slot.p, q: 0, quest: 0, fixed: true, until: 0 }); q.count++; c.events.emit('ship', {}); this.onDeed('set', x); if (q.count >= q.units) quests.finish(q); return true;
    }
    if (d.act === 'drop') { const q = d.quest!, x = 1 - Math.abs(this.mark - 0.5) * 2; q.bonus = QUESTS.drop * clamp((x - 0.35) / 0.6); if (c.ship.hull < c.traits.hull * 0.25) q.spoiled = Math.max(q.spoiled, 0.2); this.onDeed('drop', undefined, x); quests.finish(q); return true; }
    return false;
  }
  /** Installed by the game: sound and light of what was done. */
  onDeed: (act: Deed['act'], x?: Thing, how?: number) => void = () => {};
  /** Place of the mark on the bar, 0..1; the middle is the best moment. */
  get mark() { const x = (this.bar / 2.6) % 2; return x < 1 ? x : 2 - x; }
  /** Every step while X is held down. */
  press2(held: boolean, dt: number) {
    const { c, quests } = this, d = held ? this.deed() : null; if (!d || !d.long) { if (this.holding && this.hold > 0 && this.hold < 1) this.onDeed(this.holding.act, this.holding.thing, 0); this.stop(); return; }
    if (d.no) { if (!this.hold) c.events.emit('note', { key: d.no, cue: 'error' }); this.hold = -1; return; } if (this.hold < 0) return;
    if (this.holding && (this.holding.act !== d.act || this.holding.thing !== d.thing)) this.hold = 0; this.holding = d; this.hold += dt / (d.act === 'beam' ? DOCKING.hold : DOCKING.transferTime);
    // The beam draws the thing to the ship.
    if (d.act === 'beam') { const y = this.near.find((z) => z.x === d.thing); if (y) d.thing!.p = mad(d.thing!.p, y.rel, -Math.min(0.92, dt * 1.1 * this.hold)); }
    if (this.hold < 1) return; this.hold = -1; this.holding = null;
    if (d.act === 'transfer') { const q = d.quest; this.courier!.done = 0.01; if (q) { q.bonus = 0.1; this.onDeed('transfer', undefined, 1); quests.finish(q); } return; }
    const x = d.thing!; c.s.things = c.s.things.filter((y) => y !== x); this.near = this.near.filter((y) => y.x !== x); if (x.kind === 'capsule') { c.rescued++; c.events.emit('note', { key: 'col.saved', cue: 'arrive' }); } else if (x.good) c.stow({ good: x.good, n: x.n, cost: 0, from: x.from, loot: true }, (g) => VOLUME[g]); this.onDeed('beam', x, 1); c.events.emit('ship', {});
  }
  stop() { this.hold = 0; this.holding = null; }

  // ---- Every step ----
  step(dt: number) {
    const { c } = this, { sim } = c; this.near = []; const here = sim.loc.sys;
    if (here && sim.state.id !== 'tunnel') { for (const x of c.s.things) if (x.sys === here && sim.system!.byKey.has(x.body)) { const rel = this.at(x), d = len(rel); if (d < SIGHT) this.near.push({ x, rel, d }); } this.near.sort((a, b) => a.d - b.d); }
    this.arrive(); this.fly(dt); const drop = this.dropping(); this.bar = drop ? this.bar + dt : 0;
    // Important passengers dislike sharp turns.
    const vip = c.s.quests.find((q) => q.kind === 'vip'); if (vip) { const w = len(sim.turnRate); this.sharp = sim.state.id === 'cruise' && w > 0.55 ? this.sharp + dt : 0; if (this.sharp > 0.4) vip.spoiled = Math.min(QUESTS.vip.most, vip.spoiled + QUESTS.vip.sharp * dt); }
  }
  /** The ship that waits for a parcel in flight near the station. */
  private fly(dt: number) {
    const { c } = this, { sim } = c, y = sim.system, port = y?.byKey.get(PORT), q = c.s.quests.find((x) => x.flight && x.to === y?.id), k = this.courier;
    if (k && (k.done || !q || q.id !== k.quest)) { if (!k.done) { this.courier = null; return; } k.done += dt; k.p = add(k.p, mul(k.v, dt * k.done * 3)); k.p = sub(k.p, mul(sim.velocity(), dt)); if (k.done > 14) this.courier = null; return; }
    if (!q || !port || (sim.state.id !== 'cruise' && sim.state.id !== 'orbit')) { this.courier = null; return; }
    if (k) { k.p = add(k.p, mul(sub(k.v, sim.velocity()), dt)); if (len(k.p) > 70) this.courier = null; return; }
    const x = sim.contacts.find((z) => z.body === port), st = sim.state; if (!x || x.d > port.radius * 5 || (st instanceof OrbitState && !st.settled) || (st.id === 'cruise' && sim.speed > 3)) return;
    if (st.id === 'orbit') { sim.setState(new CruiseState(true)); sim.speed = 0; }
    const r = new Rng(hash(q.seed, 5)), side = norm(add(qFwd(sim.q), mul(r.dir(), 0.35))); this.courier = { quest: q.id, p: mul(side, r.range(1.6, 2.4)), v: mul(norm(cross(side, [0, 1, 0]), [1, 0, 0]), 0.03), q: [0, 0, 0, 1], seed: q.seed, done: 0 }; c.events.emit('note', { key: 'col.courier', cue: 'notice' });
  }
  /** Blows spoil fragile cargo, set off dangerous cargo and tear containers off. */
  private shaken(n: number, from: Blow, hull: number) {
    const { c } = this; if (from === 'cargo') return; if (this.hold > 0) { this.stop(); } const part = n / c.traits.shield;
    for (const q of c.s.quests) { if (q.fragile) q.spoiled = Math.min(QUESTS.fragile, q.spoiled + part * (hull > 0 ? 0.8 : 0.35)); if (q.kind === 'vip') q.spoiled = Math.min(QUESTS.vip.most, q.spoiled + part * 0.5); }
    if (n < 12 || !c.cargo.length || from === 'heat' || from === 'wave') return; const r = new Rng(hash(Math.round(c.sim.playTime * 1000), c.cargo.length)), bad = c.s.quests.find((q) => q.dangerous && c.cargo.some((x) => x.quest === q.id));
    if (bad && r.chance(0.3)) { c.events.emit('note', { key: 'col.blast', cue: 'error' }); c.ship.shield = 0; c.hurt(r.range(0.35, 1) * QUESTS.dangerous.harm, 'cargo'); }
    if (hull > 0 && r.chance(0.4)) { const x = c.cargo.pop()!; const l = this.put(x.kind, mul(qRot(c.sim.q, r.dir()), 0.2)); if (l) { Object.assign(l, { quest: x.quest, seed: x.seed }); const q = this.quests.byId(x.quest); if (q?.kind === 'tow') { q.count = 0; q.step = 0; } } c.events.emit('note', { key: 'col.torn', cue: 'error' }); c.events.emit('ship', {}); }
  }
}
