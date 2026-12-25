import { add, clamp, damp, dot, len, mad, mul, norm, smooth, sub, type V3 } from '../core/math';
import { TIME_SCALE } from '../core/time';
import type { Sim } from '../flight/sim';
import { OrbitState } from '../flight/states';
import { relKm, systemKm } from '../space/frames';
import { age, ALIENS, canExplode, collisions, COMET, COMET_KEY, impactTime, IMPACT, isDisaster, mayHarm, NOVA, shellRadius, type EventKind, type EventRec } from '../universe/fate';
import { bodyPositions } from '../universe/system';
import type { System } from '../universe/types';
import { anchorAt, visitorPlace, visitorPlan, type Visitor } from './aliens';

/** Approximate shares of the kinds of events. */
export const SHARES: Record<EventKind, number> = { aliens: 0.45, comet: 0.10, impact: 0.25, nova: 0.20 };
/** Minutes of flight between two events: anything from the first to the second, 35 on average. */
const GAP = [22, 48];
/** The first one of a new journey comes early, minutes of flight, and is always harmless: the player learns that the world is alive. */
export const FIRST = [4, 6]; const NEWCOMER = 15;
/** Visitors are not worth sending while the ship races faster than this, km/s. */
const SLOW = 2500;
/** What the onboard computer points at. */
export interface Notice { kind: EventKind | 'pull'; rel: V3 }

/** Decides when something happens around the player, and protects the ship from it. Knows nothing about pictures and sound. */
export class Director {
  /** Play time at which the next event is due, seconds. */
  due: number;
  /** The setting: explosions and collisions may start. */
  disasters = true;
  /** An event that has given signs but has not started. */
  pending: EventRec | null = null;
  /** Shields of the ship: how high they are, how hard the wave strikes them, how much light they hold back. */
  shield = { level: 0, heat: 0, glare: 0 };
  /** Light of a shot or a stone on the shield, and the side it came from. It is only seen: the heat above does harm in Colonization. */
  spark = { k: 0, from: [0, 0, -1] as V3 }; private up = false;
  /** Distances the computer keeps from bodies about to collide, km. */
  private zones: { key: string; r: number }[] = [];
  private sys = ''; private here = 0; private held = 0; private retry = 0;
  /** 0..1: the safe distance grows slowly, so that the ship leaves without a jolt. */
  private ramp = 0;
  constructor(private sim: Sim, public rnd: () => number = Math.random) { this.due = this.first(); }
  private wait() { return 60 * (GAP[0] + (GAP[1] - GAP[0]) * this.rnd()); }
  private first() { return this.sim.playTime + 60 * (FIRST[0] + (FIRST[1] - FIRST[0]) * this.rnd()); }
  /** After a new game or a loaded one. */
  reset(due?: number) {
    const now = this.sim.playTime;
    this.pending = null; this.zones = []; this.shield = { level: 0, heat: 0, glare: 0 }; this.spark.k = 0; this.up = false; this.here = 0; this.retry = 0;
    this.due = due === undefined && now < 60 && !this.sim.cat.events.length ? this.first() : due === undefined || due > now + GAP[1] * 60 ? now + this.wait() : due;
  }

  /** Events of a system that are under way or over, the coming one included. */
  current(sys: System | null = this.sim.system): EventRec[] {
    if (!sys) return [];
    const l = this.sim.cat.recsOf(sys.id); return this.pending?.sys === sys.id ? [...l, this.pending] : l;
  }

  // ---- Which event and when ----
  /** The player has the ship in hand and nothing carries it away. */
  private calm() { const s = this.sim.state; return !this.sim.halt && (s.id === 'cruise' || (s instanceof OrbitState && s.settled)); }
  possible(kind: EventKind, sys: System | null = this.sim.system): boolean {
    if (!sys || sys.bodies[0].type === 'rogue') return false;
    const recs = this.current(sys);
    if (recs.some((r) => age(r, this.sim.t) < (r.kind === 'comet' ? COMET.time : 240))) return false;
    if (!isDisaster(kind)) return true;
    if (!this.disasters || !mayHarm(sys) || recs.some((r) => isDisaster(r.kind))) return false;
    return kind === 'nova' ? canExplode(sys) : collisions(sys).length > 0;
  }
  /** The kinds keep to their shares: what has been rare so far becomes more likely. */
  private choose(sys: System): EventKind | null {
    const log = this.sim.cat.events, n = log.length, gentle = !n && this.sim.playTime < NEWCOMER * 60, all = (Object.keys(SHARES) as EventKind[]).filter((k) => (!gentle || !isDisaster(k)) && this.possible(k, sys));
    const w = all.map((k) => SHARES[k] * Math.exp(clamp(1.1 * (SHARES[k] * (n + 1) - log.filter((r) => r.kind === k).length), -3, 3)));
    let x = this.rnd() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < all.length; i++) { x -= w[i]; if (x <= 0) return all[i]; }
    return all[all.length - 1] ?? null;
  }
  private seed() { return Math.floor(this.rnd() * 4294967296) >>> 0; }
  /** Gives the signs of an event. It starts `lead` seconds later. */
  announce(kind: EventKind, lead = 17 + 11 * this.rnd(), who?: Visitor): boolean {
    const { sim } = this, sys = sim.system; if (!sys || !this.possible(kind, sys)) return false;
    let r: EventRec = { sys: sys.id, kind, at: sim.t + lead * TIME_SCALE, seed: this.seed(), play: 0, date: 0 };
    if (kind === 'impact') {
      // Usually the nearest pair: it is a pity to miss it.
      const at = bodyPositions(sys, sim.t), me = systemKm(sim.cat, sim.loc, sim.t), list = collisions(sys).sort((x, y) => len(sub(at.get(x.b)!, me)) - len(sub(at.get(y.b)!, me)));
      Object.assign(r, list[this.rnd() < 0.8 ? 0 : Math.floor(this.rnd() * list.length)]);
    }
    this.anchor(r); if (kind === 'aliens') r = { ...r, seed: this.route(r, who) };
    this.pending = r; this.held = 0; sim.events.emit('omen', { rec: r });
    return true;
  }
  /** Flybys pass the place where the ship is, and keep up with it if it moves. */
  private anchor(r: EventRec) {
    if (isDisaster(r.kind)) return;
    const { sim } = this, st = sim.state; r.body = sim.loc.body ?? undefined; r.p = [...sim.loc.p];
    if (r.kind !== 'aliens') return;
    const orbit = st instanceof OrbitState && st.settled && st.target === `${r.sys}#${sim.loc.body}`;
    r.w = orbit ? mul(st.n, sim.speed / Math.max(st.r, 1)) : undefined; r.v = orbit || len(sim.velocity()) < 1e-3 ? undefined : sim.velocity();
  }
  /** Room around the way of the visitors, in their own sizes. Below zero they would fly through a planet. */
  private room(r: EventRec): number {
    const { sim } = this, { size, count } = visitorPlan(r), from = r.p ?? [0, 0, 0]; let min = 9;
    for (let s = 0; s <= ALIENS.time; s += 4) for (let i = 0; i < count; i++) {
      const off = sub(add(anchorAt(r, s), visitorPlace(r, s, i).p), from);
      for (const c of sim.contacts) min = Math.min(min, (len(add(c.rel, off)) - c.body.clearance) / size - 1.4);
    }
    return min;
  }
  /** Looks for visitors large enough to be seen from a moving ship and for a free way past it. */
  private route(r: EventRec, who?: Visitor): number {
    const want = Math.min(900, 0.05 * Math.max(len(this.sim.velocity()), this.sim.speed)); let best = r.seed, score = -Infinity;
    for (let i = 0; i < 60 && score < 0; i++) {
      if (i) r = { ...r, seed: this.seed() }; const x = (who && visitorPlan(r).kind !== who ? -50 : 0) + Math.min(0, this.room(r)) + Math.min(0, 2 * Math.log(visitorPlan(r).size / Math.max(want, 1e-3)));
      if (x > score) { score = x; best = r.seed; }
    }
    return best;
  }
  private begin(r: EventRec) {
    const { sim } = this; this.pending = null; r.at = sim.t; r.play = Math.round(sim.playTime); r.date = Date.now(); this.anchor(r);
    if (r.kind === 'aliens' && this.room(r) < 0) r = { ...r, seed: this.route(r, visitorPlan(r).kind) };
    this.due = Math.max(this.due + this.wait(), sim.playTime + 480);
    sim.cat.record(r); sim.mend(); sim.events.emit('event', { rec: r });
  }
  private cancel() { this.pending = null; this.retry = this.sim.playTime + 45 + 60 * this.rnd(); this.sim.events.emit('omenOff', {}); }

  /** Called on every step of the simulation, before the ship moves. */
  step(dt: number) {
    const { sim } = this, sys = sim.system, id = sys?.id ?? '', calm = this.calm();
    if (id !== this.sys) { this.sys = id; this.here = 0; }
    if (calm) this.here += dt;
    const p = this.pending;
    if (p) {
      // An event starts only where the player is, and never during a warp.
      if (id !== p.sys || (isDisaster(p.kind) && !this.disasters)) this.cancel();
      else {
        const slow = p.kind !== 'aliens' || sim.speed < SLOW || !!p.w;
        this.anchor(p);
        if (sim.t >= p.at) { if (calm && slow) this.begin(p); else { this.held += dt; p.at = sim.t + 0.5; if (this.held > 40) this.cancel(); } }
      }
    } else if (sys && calm && this.here > 8 && sim.playTime >= Math.max(this.due, this.retry)) { const k = this.choose(sys); if (k) this.announce(k); else this.retry = sim.playTime + 30; }
    this.guard(sys, dt); this.protect(sys, dt);
  }

  // ---- Protection of the ship ----
  private guard(sys: System | null, dt: number) {
    const { sim } = this; this.zones = []; let want: V3 = [0, 0, 0];
    // Until the blow the computer keeps the ship away from both bodies; right after it the way to them is free again.
    const crash = this.current(sys).some((r) => r.kind === 'impact' && age(r, sim.t) < impactTime(r) + IMPACT.free); this.ramp = crash ? Math.min(1, this.ramp + dt / 26) : 0;
    for (const r of this.current(sys)) {
      const s = age(r, sim.t), k = smooth(0, 1, this.ramp) * smooth(IMPACT.free, 0, r.kind === 'impact' ? s - impactTime(r) : 0);
      if (r.kind === 'impact' && s < impactTime(r) + IMPACT.free) {
        const T = impactTime(r), g = sys!.byKey.get(r.b!), m = sys!.byKey.get(r.a!);
        if (g) this.zones.push({ key: g.key, r: g.radius * (1 + 5 * k) });
        if (m && s < T + IMPACT.gone) this.zones.push({ key: m.key, r: m.radius * (1 + 4 * k) });
        for (const z of this.zones) { const c = sim.contacts.find((x) => x.body.key === z.key); if (!c) continue; const d = len(c.rel); if (d < z.r) want = mad(want, norm(c.rel), (z.r * 1.03 - d) * 0.13); }
      } else if (r.kind === 'aliens' && s > 0 && s < ALIENS.time) {
        // They do not notice the ship; it is the ship that is gently pushed aside.
        const v = visitorPlan(r), me = sub(mul(sim.relToFrame(r.body ?? null), -1), anchorAt(r, s));
        for (let i = 0; i < v.count; i++) { const o = sub(me, visitorPlace(r, s, i).p), d = len(o), keep = v.size * 1.5; if (d < keep) want = mad(want, norm(o), (keep - d) * 0.9 + v.size * 0.05); }
      }
    }
    sim.drift = mad(sim.drift, sub(want, sim.drift), damp(1.5, dt)); if (len(sim.drift) < 1e-9) sim.drift = [0, 0, 0];
  }
  /** Lowest orbit around a body allowed at the moment, km. */
  lowest(key: string | null) { return this.zones.find((z) => z.key === key)?.r ?? 0; }
  /** Takes away the part of the velocity that leads into a dangerous zone. */
  steer(vel: V3, dt: number): V3 {
    for (const z of this.zones) {
      const c = this.sim.contacts.find((x) => x.body.key === z.key); if (!c) continue;
      const d = len(c.rel), n = mul(c.rel, 1 / Math.max(d, 1e-9)), vin = -dot(vel, n), may = Math.max(0, d - z.r) / Math.max(dt * 20, 0.5);
      if (vin > may) vel = mad(vel, n, vin - may);
    }
    return vel;
  }
  private protect(sys: System | null, dt: number) {
    const { sim, shield } = this, r = this.current(sys).find((x) => x.kind === 'nova' && age(x, sim.t) >= NOVA.shield && age(x, sim.t) < 420); let want = 0, heat = 0, glare = 0;
    if (sys && r) {
      const s = age(r, sim.t), q = s - NOVA.flash, d = len(systemKm(sim.cat, sim.loc, sim.t)), shell = sys.bodies.find((b) => b.nova)?.nova;
      if (!shell) want = 1;
      else {
        const w = shellRadius(shell.v, shell.r0, q), wide = Math.max(w * 0.07, shell.v * 1.3), x = (w - d) / wide;
        heat = smooth(-1.4, 0.1, x) * smooth(5.5, 0.8, x);
        // Far outside the wave is too weak and too late to wait for it.
        want = (x < 6 && d < shell.v * 160) || q < 25 ? 1 : 0;
      }
      glare = q > -1 ? clamp((q < 0 ? 0.4 : 1) * Math.exp(-Math.max(0, q) / 16)) : 0;
    }
    if ((want > 0) !== this.up) { this.up = want > 0; sim.events.emit('shields', { on: this.up }); }
    shield.level += (want - shield.level) * damp(want ? 1.5 : 0.45, dt); if (!want && shield.level < 0.004) shield.level = 0;
    shield.heat += (heat - shield.heat) * damp(4, dt); shield.glare += (glare - shield.glare) * damp(glare > shield.glare ? 9 : 1.2, dt);
  }

  /** The event that leads the music now, if any. */
  theme(): EventKind | null {
    const { sim } = this;
    for (const r of [...this.current()].reverse()) {
      const s = age(r, sim.t);
      if (r.kind === 'nova' && s > 0 && s < NOVA.flash + 100) return 'nova';
      if (r.kind === 'impact' && s > 0 && s < impactTime(r) + 45) return 'impact';
      if (r.kind === 'aliens' && s > 2 && s < ALIENS.time - 12) return 'aliens';
      if (r.kind === 'comet' && s > 40 && s < 230) return 'comet';
    }
    return null;
  }
  private struck = new WeakSet<EventRec>();
  /** 0..1 once, at the moment of a flash or a blow: how strongly the ship feels it. */
  blow(): number {
    for (const r of this.sim.cat.recsOf(this.sim.system?.id ?? '')) {
      const at = r.kind === 'nova' ? NOVA.flash : r.kind === 'impact' ? impactTime(r) : Infinity, s = age(r, this.sim.t);
      if (s < at || this.struck.has(r)) continue; this.struck.add(r); if (s > at + 2) continue;
      const b = r.b ? this.sim.system!.byKey.get(r.b) : null; return r.kind === 'nova' ? 0.8 : b ? clamp(1.1 - len(this.sim.relToFrame(b.key)) / (b.radius * 60), 0.15, 0.9) : 0;
    }
    return 0;
  }

  // ---- For the display ----
  /** Where to look: the coming event, or one that has begun a moment ago. */
  notice(): Notice | null {
    const { sim } = this, sys = sim.system, p = this.pending;
    if (sim.pull) return { kind: 'pull', rel: relKm(sim.cat, sim.loc, { gal: sim.loc.gal, sys: `${sim.loc.gal}/${sim.pull.sid}`, body: '0', p: [0, 0, 0] }, sim.t) };
    if (!sys) return null;
    const rel = (key: string): V3 => sim.relToFrame(key);
    if (p) {
      if (p.kind === 'nova') return { kind: 'nova', rel: rel('0') };
      if (p.kind === 'impact') return { kind: 'impact', rel: rel(p.a!) };
      if (p.kind === 'aliens') return { kind: 'aliens', rel: visitorPlace(p, 0).p };
      return { kind: 'comet', rel: sim.cat.cometStart(p, sim.t, sim.loc) };
    }
    for (const r of sim.cat.recsOf(sys.id)) {
      const s = age(r, sim.t);
      if (r.kind === 'aliens' && s < ALIENS.time - 6) return { kind: 'aliens', rel: add(sim.relToFrame(r.body ?? null), add(anchorAt(r, s), visitorPlace(r, s).p)) };
      if (r.kind === 'comet' && s < 90 && sys.byKey.has(COMET_KEY)) return { kind: 'comet', rel: rel(COMET_KEY) };
      if (r.kind === 'impact' && s < impactTime(r)) return { kind: 'impact', rel: rel(r.a!) };
    }
    return null;
  }
}
