import { Emitter } from '../core/events';
import {
  add, angleBetween, clamp, cross, damp, dot, len, mad, mul, norm, qAxis, qFwd, qIdent, qLook, qMul, qNorm, qRight,
  mix, qSlerp, qTurnToward, qUp, smooth, sub, type Quat, type V3,
} from '../core/math';
import { TIME_SCALE } from '../core/time';
import { Director } from '../events/director';
import { cloneLoc, galaxyLy, relKm, systemKm, toFrame, universeLy, unitKm, type Loc } from '../space/frames';
import { KM_PER_LY } from '../space/units';
import { COMET_KEY, stageAt, type EventRec } from '../universe/fate';
import { galaxies, getGalaxy } from '../universe/galaxies';
import type { Catalog } from '../universe/catalog';
import { rockAhead, rocksNear, ROCK_SPEED, type Rock } from '../universe/rocks';
import { debrisNear } from '../universe/mega';
import { boundaryDistance, boundaryNormal } from '../universe/shapes';
import { cellStars, dsosNear, LAYERS, realStarList } from '../universe/stars';
import { beltDistance, beltPoint, bodyPositions } from '../universe/system';
import type { Body, Obj, StarRec, System } from '../universe/types';
import { contactScale, dangerPhase, goesPast, limitInward, missOf, sweep, type Contact, type DangerPhase } from './guard';
import type { FlightState, StateId, TunnelState } from './states';
import { CruiseState, OrbitState, WarpState } from './states';
import { SKIM_BOOST, skimAt } from './skim';
import { limitFactor, TUNE } from './tuning';

export interface FlightInput {
  /** Mouse movement this frame, radians. It turns the camera, never the ship. */
  yaw: number; pitch: number;
  /** Where the camera looks. The ship turns there while thrusting. */
  look?: Quat;
  /** -1..1 */
  roll: number;
  thrust: boolean; brake: boolean; left: boolean; right: boolean; boost: boolean; warp: boolean;
  /** Wheel notches or arrow steps; positive increases. */
  steps: number;
}
export const NO_INPUT: FlightInput = { yaw: 0, pitch: 0, roll: 0, thrust: false, brake: false, left: false, right: false, boost: false, warp: false, steps: 0 };
export const hasMovement = (i: FlightInput) => i.thrust || i.brake || i.left || i.right;

export type SimEvents = {
  state: { from: StateId; to: StateId };
  arrived: { id: string };
  visited: { id: string };
  discovered: { id: string };
  danger: { phase: DangerPhase; id: string | null; distance: number };
  enteredGalaxy: { gal: number };
  enteredSystem: { id: string };
  /** `turn`: the ship and the view are turned so that nothing has to turn at the exit. */
  tunnel: { from: string; to: string; turn: Quat };
  tunnelEnd: { from: string; to: string };
  bump: { strength: number };
  autopilotOff: Record<string, never>;
  /** Signs of an event, its start, a change of the system around the ship, shields. */
  omen: { rec: EventRec }; omenOff: Record<string, never>; event: { rec: EventRec }; changed: { sys: string }; shields: { on: boolean };
  /** The pull of something dark is noticed for the first time. */
  pull: { id: string };
};

/** What a game mode adds to the flight. Without it every ship flies alike and never runs out of anything. */
export interface Rules {
  /** Speed against the ordinary one, and what is left of the acceleration. */
  pace: number; push: number;
  /** Whether a warp over this way may begin. A refusal is explained to the player by the rules themselves. */
  mayWarp(target: string, km: number): boolean;
  /** A warp goes on: `left` km of the way, 0 at the end. */
  warp(w: WarpState, left: number): void;
  /** The engines work under manual control. */
  thrust(dt: number, boost: boolean): void;
  /** Distance to the nearest small thing the player may want to come up to, km: the ship slows down near it. */
  room(): number;
}

/** The whole flight simulation. Knows nothing about rendering or sound. */
export class Sim {
  readonly events = new Emitter<SimEvents>();
  /** World time and play time, seconds. */
  t = 0; playTime = 0;
  loc: Loc = { gal: 0, sys: '0/r0', body: '3', p: [0, 0, 0] };
  q: Quat = qIdent();
  /** Travel direction, forward speed (km/s) and lateral speed. */
  dir: V3 = [0, 0, -1]; speed = 0; lateral = 0;
  /** Angular velocity of the nose (world axes) and of the roll, rad/s. */
  turnRate: V3 = [0, 0, 0]; private rollRate = 0;
  private kick: V3 = [0, 0, 0];
  /** Push of a turning structure, km/s. */
  private carry: V3 = [0, 0, 0];
  /** Push of the onboard computer away from danger, km/s. */
  drift: V3 = [0, 0, 0];
  readonly director: Director;
  rules: Rules | null = null;
  get pace() { return this.rules?.pace ?? 1; }
  get push() { return this.rules?.push ?? 1; }
  /** Speed limit, 0..1. */
  limit = 1;
  /** 0..1: gliding along rings or a disk, see skim.ts. */
  skim = 0;
  /** Something smaller than a planet is so near that it sets the pace. */
  private tight = false;
  target: string | null = null;
  state: FlightState = new CruiseState();
  /** Set while the player's hands are off the controls: the ship comes to a stop. */
  halt = false;
  danger: { phase: DangerPhase; id: string | null; distance: number } = { phase: 'none', id: null, distance: 0 };
  /** Distance to the nearest boundary, km: the natural length scale around the ship. */
  scale = 1e4;
  contacts: Contact[] = [];
  rocks: Rock[] = [];
  nearStars: StarRec[] = [];
  /** An undiscovered planet without a star whose pull is felt. */
  pull: StarRec | null = null; private felt = new Set<string>();
  visited = new Map<string, number>();
  private wormholeCooldown = 0;
  private slowTimer = 0;
  private lastGal = 0;

  /** `main`: the ship of the player, not a plan of where it will be. */
  constructor(readonly cat: Catalog, main = true) { this.director = new Director(this); if (main) cat.beenAt = (id) => this.visited.has(id); }
  /** Events around the ship, the coming one included. */
  recs() { return this.director.current(); }

  // ---- Queries ----
  get system(): System | null { return this.loc.sys ? this.cat.system(this.loc.sys) : null; }
  get fwd() { return qFwd(this.q); }
  targetObj(): Obj | null { return this.target ? this.cat.lookup(this.target) : null; }
  /** Vector from the ship to an object, km. */
  relTo(o: Obj): V3 {
    if (o.body?.belt) {
      const star = relKm(this.cat, this.loc, { gal: o.gal, sys: o.sys, body: '0', p: [0, 0, 0] }, this.t);
      return add(star, beltPoint(o.body, mul(star, -1)));
    }
    return relKm(this.cat, this.loc, this.cat.locOf(o), this.t);
  }
  /** Vector from the ship to the centre of a body of this system, or to its star. */
  relToFrame(body: string | null): V3 { return relKm(this.cat, this.loc, { gal: this.loc.gal, sys: this.loc.sys, body: body && this.system?.byKey.has(body) ? body : null, p: [0, 0, 0] }, this.t); }
  velocity(): V3 { return add(add(mul(this.dir, this.speed), mul(qRight(this.q), this.lateral)), this.kick); }

  // ---- Commands ----
  setState(s: FlightState) {
    const from = this.state.id;
    this.state.exit?.(this);
    this.state = s;
    s.enter?.(this);
    this.events.emit('state', { from, to: s.id });
  }
  setTarget(id: string | null) { this.target = id && this.cat.lookup(id) ? id : null; }
  place(loc: Loc, q: Quat) {
    this.loc = cloneLoc(loc); this.q = [...q]; this.dir = this.fwd; this.speed = 0; this.skim = 0; this.lateral = 0; this.kick = [0, 0, 0]; this.carry = [0, 0, 0];
    this.turnRate = [0, 0, 0]; this.rollRate = 0; this.lastGal = loc.gal;
    this.refresh();
  }

  // ---- Main step ----
  step(dt: number, input: FlightInput) {
    // Long frames are split so that behaviour does not depend on the frame rate.
    const n = Math.max(1, Math.ceil(dt / (1 / 30)));
    for (let i = 0; i < n; i++) {
      this.substep(dt / n, i === 0 ? input : { ...input, yaw: 0, pitch: 0, steps: 0 });
    }
  }
  private substep(dt: number, input: FlightInput) {
    this.t += dt * TIME_SCALE; this.playTime += dt;
    this.wormholeCooldown -= dt;
    this.follow();
    this.refresh();
    this.director.step(dt);
    const glide = skimAt(this); this.skim = mix(this.skim, glide, damp(glide > this.skim ? 1.6 : 2.6, dt)); if (this.skim < 1e-4) this.skim = 0;
    this.state.update(this, dt, this.halt ? { ...NO_INPUT, brake: this.state.id === 'cruise' } : input);
    this.slowTimer -= dt;
    if (this.slowTimer <= 0) { this.slowTimer = 0.2; this.observe(); }
  }

  /** Brings the world up to the present moment. If the body the ship flies with is gone, the ship stays where it is. */
  private follow() {
    const { cat, loc } = this, s = loc.sys ? cat.held(loc.sys) : undefined;
    if (!s?.fate || stageAt(s.fate, this.t) === s.fate.stage) { cat.now = this.t; return; }
    const me = systemKm(cat, loc, this.t); cat.now = this.t;
    const y = cat.system(s.id)!; if (loc.body && !y.byKey.has(loc.body)) this.loc = { gal: loc.gal, sys: loc.sys, body: null, p: me };
    this.mend(); this.events.emit('changed', { sys: s.id });
  }
  /** Goals that no longer exist are replaced by what remains in their place. */
  mend() {
    const { cat } = this, gone = (id: string | null) => !!id && !cat.resolve(id), st = this.state;
    if (gone(this.target)) this.setTarget(cat.heir(this.target!));
    const key = st instanceof OrbitState || st instanceof WarpState ? st.target : null, b = key ? cat.resolve(key)?.body : null;
    // A body that falls out of its orbit cannot be circled any more; the ship goes on around the one it falls on.
    if (!key || (!gone(key) && !(b?.move && b.key !== COMET_KEY))) return;
    const rec = cat.recsOf(key.split('#')[0]).find((r) => r.kind === 'impact' && r.a === key.split('#')[1]), heir = gone(key) ? cat.heir(key) : rec ? `${rec.sys}#${rec.b}` : null, o = heir ? cat.resolve(heir) : null;
    if (st instanceof WarpState) { if (heir) this.state = new WarpState(heir, st.auto); return; }
    const d = o ? len(this.relTo(o)) : 0;
    if (heir && o?.body?.planet && d < o.arrive * 12) this.setState(new OrbitState(heir, { id: heir, r: d, want: d, n: (st as OrbitState).n })); else this.setState(new CruiseState());
  }

  /** Updates distances to everything solid around. */
  refresh() {
    const sys = this.system;
    this.contacts = []; this.rocks = []; this.nearStars = []; this.pull = null;
    if (sys) {
      const pos = bodyPositions(sys, this.t), me = systemKm(this.cat, this.loc, this.t);
      const own = this.loc.body ? pos.get(this.loc.body)! : null;
      if (sys.star.type === 'rogue' && !this.cat.known.has(sys.bodies[0].id)) this.pull = sys.star;
      let min = Infinity;
      for (const b of sys.bodies) {
        const bp = pos.get(b.key)!;
        // Differences are taken in the ship's own frame to keep full precision.
        const rel = b.key === this.loc.body ? this.loc.p : own ? add(sub(own, bp), this.loc.p) : sub(me, bp);
        if (b.belt) {
          if (this.speed < ROCK_SPEED * 1.5 && beltDistance(b, me) === 0) this.rocks = rocksNear(b, me, 2);
          continue;
        }
        if (b.mode === 'free') continue;
        const c: Contact = { body: b, rel, d: boundaryDistance(b, rel, this.t), scale: contactScale(b) };
        this.contacts.push(c);
        min = Math.min(min, c.d + 0.05 * c.scale);
      }
      const bodies = min; if (this.speed < ROCK_SPEED) for (const r of this.rocks) min = Math.min(min, len(sub(r.p, me)) - r.r * 0.6);
      this.scale = Math.max(1, min); if (this.rules) this.scale = Math.min(this.scale, Math.max(0.25, this.rules.room())); this.tight = this.scale < Math.max(1, bodies);
      return;
    }
    if (this.loc.gal >= 0) {
      const g = getGalaxy(this.loc.gal)!, p = this.loc.p, out = Math.max(0, len(p) - g.radius);
      const slow = this.speed < 60 * KM_PER_LY;
      this.nearStars = slow ? this.cat.localStars(g.idx, p, 9) : [];
      if (this.speed < PULL_SPEED * KM_PER_LY) {
        let best = PULL_LY;
        for (const s of this.cat.rogues(g.idx, p, PULL_LY)) { this.nearStars.push(s); const x = Math.hypot(s.x - p[0], s.y - p[1], s.z - p[2]); if (x < best && !this.cat.known.has(`${g.idx}/${s.sid}#0`)) { best = x; this.pull = s; } }
      }
      let d = slow ? 12 : 4;
      for (const s of this.nearStars) d = Math.min(d, Math.hypot(s.x - p[0], s.y - p[1], s.z - p[2]));
      if (out > 0) d = Math.max(d, out * 0.4);
      this.scale = Math.max(d, 0.02) * KM_PER_LY;
      return;
    }
    let d = Infinity;
    for (const g of galaxies()) d = Math.min(d, Math.max(len(sub(g.pos, this.loc.p)) - g.radius, g.radius * 0.3));
    this.scale = d * KM_PER_LY;
  }

  // ---- Building blocks used by the states ----
  /**
   * Swings the nose toward `look` with a gentle start and stop; without it the swing dies out.
   * The top rate and the acceleration are equal, which gives 3 s for 90° and 5 s for 180°.
   */
  steer(dt: number, look: Quat | null, roll: number) {
    const A = TUNE.turn;
    let want: V3 = [0, 0, 0], level = 0;
    if (look) {
      const f = this.fwd, d = qFwd(look), ang = angleBetween(f, d);
      if (ang > 1e-5) {
        let axis = cross(f, d);
        axis = len(axis) < 1e-3 ? this.up() : norm(axis);
        want = mul(axis, Math.min(A, Math.sqrt(2 * A * ang) * 0.94, ang * 5));
      }
      // The hull levels with the camera once the nose is nearly there.
      const u = qUp(look), flat = mad(u, f, -dot(u, f));
      if (len(flat) > 1e-3) { const e = Math.atan2(dot(cross(this.up(), flat), f), dot(this.up(), flat)); level = -clamp(e * 1.6, -0.8, 0.8) * smooth(1.3, 0.25, ang); }
    }
    const dv = sub(want, this.turnRate), step = Math.min(1, (A * 1.02 * dt) / Math.max(len(dv), 1e-9));
    this.turnRate = mad(this.turnRate, dv, step);
    this.rollRate += (roll * 1.4 + level - this.rollRate) * damp(roll ? 9 : 5, dt);
    const w = len(this.turnRate);
    if (w > 1e-9) this.q = qMul(qAxis(mul(this.turnRate, 1 / w), w * dt), this.q);
    this.q = qNorm(qMul(this.q, qAxis([0, 0, 1], this.rollRate * dt)));
  }
  /** Turns the nose toward a direction by itself: warp, orbit, autopilot. */
  faceToward(d: V3, rate: number, dt: number, up?: V3) {
    this.q = qTurnToward(this.q, d, rate * dt);
    if (up) this.q = qSlerp(this.q, qLook(this.fwd, up), damp(0.8, dt));
    this.turnRate = [0, 0, 0]; this.rollRate = 0;
  }
  /** Highest cruise speed allowed by what lies ahead, km/s. */
  cruiseCap(boost: boolean): number {
    const K = TUNE.cruiseBrake * limitFactor(this.limit) * (boost ? TUNE.boost : 1);
    let cap = Infinity;
    const t = this.targetObj();
    if (t) {
      const rel = this.relTo(t), d = len(rel);
      if (angleBetween(rel, this.dir) < 0.35 && !(t.sys && t.sys === this.loc.sys)) cap = Math.min(cap, Math.max(d - t.arrive * 0.3, t.arrive * 0.15 + t.radius * 0.05));
    }
    if (this.loc.sys) {
      for (const c of this.contacts) {
        const B = c.scale;
        if (c.body.key === 'm0' && c.d < B) { cap = Math.min(cap, Math.max(Math.max(0, c.d) + 0.004 * B, this.wayAhead(c))); continue; }
        // Only a course into the object brakes the ship. Close by it goes past at a pace that lets it be seen, farther aside and away from it nothing holds the ship.
        const miss = missOf(c, this.dir), aside = c.body.id === this.target ? 0 : smooth(2.2, 5, miss); if (miss === Infinity || aside >= 1) continue;
        const free = smooth(1.04, 1.6, miss);
        cap = Math.min(cap, ((1 + 4 * free) * (Math.max(0, c.d) + (0.004 + 0.35 * free) * B)) / (1 - aside));
      }
      if (this.rules && this.state.id === 'cruise') cap = Math.min(cap, Math.max(0.25, this.rules.room() * 1.3));
      const wreck = this.contacts.find((c) => c.body.key === 'm0'), piece = wreck && debrisNear(wreck.body, wreck.rel, this.t);
      if (piece && dot(piece.n, this.dir) < -0.2) cap = Math.min(cap, 2.2 * Math.max(0, piece.d) + 0.03 * wreck.body.radius);
      if (this.rocks.length && this.speed < ROCK_SPEED) {
        const ahead = rockAhead(this.rocks, systemKm(this.cat, this.loc, this.t), this.dir);
        if (ahead < Infinity) cap = Math.min(cap, 2.2 * ahead + 0.8);
      }
    } else if (this.loc.gal >= 0) {
      const g = getGalaxy(this.loc.gal)!, p = this.loc.p;
      cap = Math.min(cap, Math.max(g.radius, len(p) * 1.6) * KM_PER_LY);
      if (this.speed < 12 * KM_PER_LY) {
        for (const s of this.nearStars) {
          const rel: V3 = [s.x - p[0], s.y - p[1], s.z - p[2]], D = len(rel);
          if (dot(rel, this.dir) > D * 0.9998) cap = Math.min(cap, D * KM_PER_LY);
        }
      }
    } else {
      for (const g of galaxies()) {
        const rel = sub(g.pos, this.loc.p), D = len(rel), along = dot(rel, this.dir);
        if (along > 0 && Math.sqrt(Math.max(0, D * D - along * along)) < g.radius * 1.1) cap = Math.min(cap, Math.max(D - g.radius * 0.6, g.radius * 0.4) * KM_PER_LY);
      }
      cap = Math.min(cap, 6e8 * KM_PER_LY);
    }
    return K * cap * (1 + SKIM_BOOST * this.skim) * this.pace;
  }

  /** 0..1: the way away from here is clear, so the ship gathers speed quickly. Among small things, in a fight and in front of a wall it stays careful. */
  get clear(): number {
    if (!this.loc.sys || this.tight) return 0; let k = 1;
    for (const c of this.contacts) if (c.d < c.scale * 6) k = Math.min(k, c.body.key === 'm0' ? (c.d < c.scale ? 0 : 1) : goesPast(c, this.fwd));
    return k;
  }
  /** Free way ahead among the parts of a structure, km: an opening does not slow the ship down as a wall does. Counts no more than the width of the opening allows. */
  private wayAhead(c: Contact): number {
    const R = c.body.radius, most = Math.max(0, c.d) * 12 + 0.03 * R; let at = 0, d = c.d;
    for (let i = 0; i < 14 && at < most && d > 5e-4 * R; i++) { at += Math.max(d, 1e-3 * R); d = boundaryDistance(c.body, mad(c.rel, this.dir, at), this.t); }
    return Math.min(at, most);
  }

  /** Applies the approach policy and moves the ship by velocity × dt. */
  advance(vel: V3, dt: number, guarded = true, pushing = false) {
    this.updateDanger(vel, pushing);
    if (this.loc.sys) {
      if (guarded) vel = limitInward(add(this.director.steer(vel, dt), add(this.swept(dt), this.drift)), this.contacts, TUNE.guard, dt, this.t).vel;
      this.moveInSystem(mul(vel, dt));
    } else this.moveInSpace(mul(vel, dt));
    this.normalizeFrame();
  }
  /** A structure that turns moves the ship aside in good time: looks a moment ahead and yields smoothly. */
  private swept(dt: number): V3 {
    let want: V3 = [0, 0, 0];
    for (const c of this.contacts) {
      const b = c.body; if (b.key !== 'm0' || !b.spin || c.d > c.scale * 0.5) continue;
      for (const lead of [0.4, 1.3]) {
        const t = this.t + lead * TIME_SCALE, d = boundaryDistance(b, c.rel, t), keep = b.radius * 0.003;
        if (d < keep) want = mad(want, boundaryNormal(b, c.rel, t), (keep - d) / lead);
      }
    }
    this.carry = mad(this.carry, sub(want, this.carry), damp(5, dt));
    return this.carry;
  }
  private updateDanger(vel: V3, pushing: boolean) {
    let phase: DangerPhase = 'none', id: string | null = null, distance = 0;
    if (this.state.id === 'cruise') {
      for (const c of this.contacts) {
        if (c.d > c.scale) continue;
        const n = c.body.key === 'm0' ? boundaryNormal(c.body, c.rel, this.t) : norm(c.rel), v = len(vel), vin = v > 0 ? -dot(vel, n) * (1 - goesPast(c, mul(vel, 1 / v))) : 0;
        const p = dangerPhase(c, vin, pushing && dot(this.fwd, n) < -0.1);
        if (RANK[p] > RANK[phase]) { phase = p; id = c.body.id; distance = Math.max(0, c.d); }
      }
    }
    if (phase !== this.danger.phase || id !== this.danger.id) {
      this.danger = { phase, id, distance };
      this.events.emit('danger', this.danger);
    }
    this.danger.distance = distance;
  }

  private moveInSystem(delta: V3) {
    const { moved, blocked } = sweep(this.contacts, delta, this.t);
    let m = moved;
    const L = len(delta);
    if (blocked && L > 0) this.speed = Math.max(0, Math.min(this.speed, (this.speed * dot(m, delta)) / (L * L)));
    if (this.rocks.length && this.speed < ROCK_SPEED) m = this.moveAmongRocks(m);
    m = this.moveAmongDebris(m);
    this.checkWormholes(m);
    this.loc.p = add(this.loc.p, m);
  }
  /** Asteroids push the ship away gently and cause no harm. */
  private moveAmongRocks(m: V3): V3 {
    const me = systemKm(this.cat, this.loc, this.t);
    for (const r of this.rocks) {
      const rel = sub(me, r.p), reach = r.r * 1.12 + 0.12, L2 = dot(m, m);
      const u = L2 > 0 ? clamp(-dot(rel, m) / L2) : 0;
      const at = mad(rel, m, u), d = len(at);
      if (d >= reach) continue;
      const n = norm(at, mul(norm(m), -1));
      m = add(m, mul(n, reach - d + 0.005));
      const vin = Math.max(0, -dot(this.velocity(), n));
      this.kick = mad(this.kick, n, vin * 1.1 + 0.6);
      this.speed *= 0.5;
      this.events.emit('bump', { strength: clamp(vin / 60, 0.1, 1) });
    }
    return m;
  }
  /** Pieces of a destroyed structure behave like asteroids of their own size. */
  private moveAmongDebris(m: V3): V3 {
    for (const c of this.contacts) {
      if (c.body.key !== 'm0') continue;
      const R = c.body.radius, keep = R * 0.002, L = len(m); let o = debrisNear(c.body, c.rel, this.t), at = 0;
      if (!o || o.d > L + keep) continue;
      for (let i = 0; i < 40 && at < L && o && o.d > keep; i++) { at = Math.min(L, at + Math.max(o.d - keep * 0.9, R * 1e-5)); o = debrisNear(c.body, mad(c.rel, m, at / L), this.t); }
      if (!o || o.d > keep) continue;
      m = mad(mul(m, L > 0 ? at / L : 0), o.n, keep - o.d + R * 1e-6);
      const vin = Math.max(0, -dot(this.velocity(), o.n));
      this.kick = mad(this.kick, o.n, vin * 1.1 + R * 0.003); this.speed *= 0.5;
      this.events.emit('bump', { strength: clamp((vin / R) * 12, 0.1, 1) });
      // Never into something solid.
      m = sweep(this.contacts, m, this.t).moved;
    }
    return m;
  }
  decayKick(dt: number) { this.kick = mul(this.kick, Math.exp(-1.6 * dt)); }

  private checkWormholes(m: V3) {
    if (this.wormholeCooldown > 0 || this.state.id === 'tunnel') return;
    const sys = this.system;
    if (!sys) return;
    for (const b of sys.bodies) {
      if (b.type !== 'wormhole' || b.over) continue;
      const rel = mul(relKm(this.cat, this.loc, { gal: sys.gal, sys: sys.id, body: b.key, p: [0, 0, 0] }, this.t), -1);
      const L2 = dot(m, m), u = L2 > 0 ? clamp(-dot(rel, m) / L2) : 0;
      if (len(mad(rel, m, u)) < b.radius * 0.5) {
        const to = this.cat.wormholeExit(b.id);
        if (to) this.onWormhole?.(b.id, to);
        return;
      }
    }
  }
  /** Installed by the portals module. */
  onWormhole: ((from: string, to: string) => void) | null = null;
  /** Installed by the picture: whether the exit of the tunnel can be shown completely. */
  exitReady: (t: TunnelState) => boolean = () => true;
  suppressWormholes(seconds: number) { this.wormholeCooldown = seconds; }

  private moveInSpace(delta: V3) {
    const step = mul(delta, 1 / KM_PER_LY), L = len(step);
    if (this.loc.gal >= 0 && L > 0) {
      const g = getGalaxy(this.loc.gal)!, p = this.loc.p, d = mul(step, 1 / L);
      let hit: { sys: System; at: number } | null = null;
      const target = this.targetObj();
      const slow = this.speed < 0.08 * KM_PER_LY;
      const test = (s: StarRec) => {
        const rel: V3 = [s.x - p[0], s.y - p[1], s.z - p[2]];
        const along = dot(rel, d), D2 = dot(rel, rel);
        const isTarget = target?.sys === `${g.idx}/${s.sid}`;
        const near = 0.06;
        if (!isTarget && Math.sqrt(Math.max(0, D2 - along * along)) > near * 1.01 && D2 > near * near) return;
        const sys = this.cat.systemOf(g.idx, s), R = sys.radius / KM_PER_LY;
        const miss2 = D2 - along * along, inside = D2 < R * R;
        if (!inside && (miss2 > R * R || along < 0)) return;
        const at = inside ? 0 : along - Math.sqrt(R * R - miss2);
        if (at > L) return;
        // A passing star is only entered on purpose, at low speed, or when the path runs close to it.
        if (!isTarget && !slow && miss2 > (0.3 * R) ** 2) return;
        if (!isTarget && inside && along < 0 && !slow) return;
        if (!hit || at < hit.at) hit = { sys, at };
      };
      if (!(this.state.id === 'orbit' && !target?.sys)) {
        this.starsAlong(p, d, L).forEach(test);
        if (target?.sys && target.gal === g.idx && target.star === undefined) {
          const s = this.cat.system(target.sys);
          if (s) test(s.star);
        } else if (target?.star && target.gal === g.idx) test(target.star);
      }
      if (hit) {
        const h: { sys: System; at: number } = hit;
        this.loc = toFrame(this.cat, { ...this.loc, p: mad(p, d, h.at) }, g.idx, h.sys.id, null, this.t);
        this.events.emit('enteredSystem', { id: h.sys.id });
        this.refresh();
        // The rest of the step is still checked against the bodies of the system.
        let rest = (L - h.at) * KM_PER_LY;
        const cap = Math.max(this.speed * 0.02, h.sys.radius * 0.4);
        rest = Math.min(rest, cap);
        this.moveInSystem(mul(d, rest));
        return;
      }
    }
    this.loc.p = add(this.loc.p, step);
  }
  /** Stars in the cells a segment passes through. */
  private starsAlong(p: V3, d: V3, L: number): StarRec[] {
    const g = getGalaxy(this.loc.gal)!, out: StarRec[] = [];
    if (g.idx === 0) out.push(...realStarList());
    if (L > 400) return out;
    LAYERS.forEach((layer, li) => {
      const seen = new Set<string>(), c = layer.cell, n = Math.ceil(L / (c * 0.4)) + 1;
      for (let i = 0; i <= n; i++) {
        const q = mad(p, d, (L * i) / n), ix = Math.floor(q[0] / c), iy = Math.floor(q[1] / c), iz = Math.floor(q[2] / c);
        const k = ix + ',' + iy + ',' + iz;
        if (!seen.has(k)) { seen.add(k); out.push(...cellStars(g, li, ix, iy, iz)); }
      }
    });
    if (len(p) < 5) out.push(this.cat.system(`${g.idx}/c`)!.star);
    // Cluster members and planets without a star.
    if (L < 5) for (const s of this.nearStars) if (s.sid[0] === 'k' || s.sid[0] === 'P') out.push(s);
    return out;
  }

  /** Switches between coordinate frames; the ship does not move. */
  private normalizeFrame() {
    const l = this.loc, t = this.t;
    if (l.sys) {
      const sys = this.system!;
      const me = systemKm(this.cat, l, t);
      if (len(me) > sys.radius * 1.15) { this.loc = toFrame(this.cat, l, l.gal, null, null, t); return; }
      const pos = bodyPositions(sys, t);
      // The innermost body whose influence covers the ship; the present one is kept a little longer.
      let best: string | null = null, rank = 0;
      for (const b of sys.bodies) {
        if (b.belt || b.nova || (b.move && b.key !== COMET_KEY)) continue;
        const mine = b.key === l.body, D = mine ? len(l.p) : len(sub(me, pos.get(b.key)!));
        const x = D / (influence(b) * (mine ? 1.25 : 1));
        if (x >= 1) continue;
        const score = (b.parent ? 2 : b.orbit || b.move ? 1 : 0) * 10 + 1 - x + (mine ? 0.3 : 0);
        if (!best || score > rank) { best = b.key; rank = score; }
      }
      if (best !== l.body) this.loc = toFrame(this.cat, l, l.gal, sys.id, best, t);
      return;
    }
    // Galaxies compete by distance in units of their size: satellites lie within the reach of a large one.
    const own = l.gal >= 0 ? len(l.p) / getGalaxy(l.gal)!.radius : Infinity;
    if (own < 1.15) return;
    const u = universeLy(this.cat, l, t);
    let best = -1, ratio = own < 3 ? own * 0.8 : 2.6;
    for (const g of galaxies()) {
      if (g.idx === l.gal) continue;
      const r = len(sub(g.pos, u)) / g.radius;
      if (r < ratio && r < 2.6) { ratio = r; best = g.idx; }
    }
    if (best >= 0) this.loc = toFrame(this.cat, l, best, null, null, t);
    else if (l.gal >= 0 && own > 3) this.loc = toFrame(this.cat, l, -1, null, null, t);
  }

  /** Marks visited objects and discoveries. */
  private observe() {
    if (this.state.id === 'tunnel') return;
    const visit = (id: string) => {
      if (this.visited.has(id)) return;
      this.visited.set(id, Math.round(this.playTime));
      this.events.emit('visited', { id });
    };
    if (this.pull && !this.felt.has(this.pull.sid)) { this.felt.add(this.pull.sid); this.events.emit('pull', { id: `${this.loc.gal}/${this.pull.sid}#0` }); }
    const sys = this.system;
    if (sys) {
      for (const b of sys.bodies) {
        const o = this.cat.bodyObj(sys, b), D = len(this.relTo(o));
        if (b.hidden && !this.cat.known.has(b.id)) {
          if (D < b.radius * 45) { this.cat.known.add(b.id); this.events.emit('discovered', { id: b.id }); }
          continue;
        }
        if (b.over && !b.port) continue;
        if (b.belt ? beltDistance(b, systemKm(this.cat, this.loc, this.t)) === 0 : D < b.arrive * 1.6) visit(b.id);
      }
    } else if (this.loc.gal >= 0 && this.speed < 30 * KM_PER_LY) {
      for (const d of dsosNear(getGalaxy(this.loc.gal)!, this.loc.p, 200)) {
        if (len(sub(d.pos, this.loc.p)) < d.radius * 1.9) visit(d.id);
      }
    }
    if (this.loc.gal >= 0) {
      if (len(galaxyLy(this.cat, this.loc, this.t)) < getGalaxy(this.loc.gal)!.radius * 2) visit(`G${this.loc.gal}`);
      if (this.loc.gal !== this.lastGal) { this.lastGal = this.loc.gal; this.events.emit('enteredGalaxy', { gal: this.loc.gal }); }
    }
  }
  universePos() { return universeLy(this.cat, this.loc, this.t); }
  /** Unit of the current frame in km, for conversions. */
  get unit() { return unitKm(this.loc); }
  up() { return qUp(this.q); }
  side(d: V3) { return norm(cross(d, this.up())); }
}
/** A planet without a star is felt from this distance by a ship slower than this, ly and ly/s. */
const PULL_LY = 2, PULL_SPEED = 1.5;
const RANK: Record<DangerPhase, number> = { none: 0, warning: 1, intercept: 2, lockout: 3 };

/** Radius within which the ship moves together with a body, km. */
export function influence(b: Body): number {
  // A companion star does not reach as far as the primary body.
  if (b.orbit && b.star) return Math.min(baseInfluence(b), b.orbit.a * (1 - b.orbit.e) * 0.4);
  return b.orbit ? Math.min(baseInfluence(b), Math.max(b.orbit.a * (1 - b.orbit.e) * 0.3, b.arrive * 1.5)) : baseInfluence(b);
}
function baseInfluence(b: Body): number {
  if (b.planet) return Math.max(b.radius * 40, b.arrive * 6);
  if (b.type === 'comet') return b.tail ? b.radius * 40 : 4e5;
  if (b.type === 'wormhole') return b.radius * 25;
  if (b.key === 'm0') return b.radius * 7;
  return b.arrive * 5;
}
