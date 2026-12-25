import {
  add, angleBetween, clamp, cross, damp, dot, len, mad, mix, mul, norm, perp, qAxis, qRight, qRot, smooth, sub, TAU, type V3, qFwd,
} from '../core/math';
import { KM_PER_LY } from '../space/units';
import { relKm, systemKm } from '../space/frames';
import { bayOf } from '../universe/shapes';
import { bodyPositions } from '../universe/system';
import type { Body, Obj } from '../universe/types';
import { steerAround } from './guard';
import { hasMovement, type FlightInput, type Sim } from './sim';
import { SKIM_BOOST } from './skim';
import { limitFactor, TUNE, warpEta } from './tuning';

export type StateId = 'cruise' | 'warp' | 'orbit' | 'tunnel' | 'dock';

/**
 * One mode of flight. Landing and falling past a horizon can be added later as new states
 * without touching the simulation core.
 */
export interface FlightState {
  readonly id: StateId;
  /** Orbits: false until the ship has arrived. */
  readonly settled?: boolean;
  enter?(s: Sim): void;
  update(s: Sim, dt: number, input: FlightInput): void;
  exit?(s: Sim): void;
}

const stepLimit = (s: Sim, steps: number) => { if (steps) s.limit = clamp(s.limit + steps * 0.05); };

/** Manual flight: inertia with automatic stabilization. */
export class CruiseState implements FlightState {
  readonly id = 'cruise';
  /** After a warp the ship drops to a speed that suits its surroundings. */
  constructor(private settling = false) {}
  update(s: Sim, dt: number, input: FlightInput) {
    stepLimit(s, input.steps);
    s.steer(dt, input.thrust && input.look ? input.look : null, input.roll);
    // The velocity follows the nose with a delay.
    s.dir = norm(add(mul(s.dir, 1 - damp(2.4, dt)), mul(s.fwd, damp(2.4, dt))), s.fwd);
    const cap = s.cruiseCap(input.boost), local = TUNE.cruiseBrake * s.scale;
    if (input.thrust) {
      this.settling = false;
      const floor = local * 0.5 * limitFactor(s.limit);
      // On a clear way the ship quickly reaches the speed that suits the distances around, and grows slower after that. Not while it still turns: it would be carried far away from where the player looks.
      const suits = local * 4 * limitFactor(s.limit), on = input.look ? smooth(0.85, 0.98, dot(s.dir, qFwd(input.look))) : 1, grow = TUNE.cruiseGrow + (TUNE.cruiseLeave - TUNE.cruiseGrow) * on * s.clear * smooth(suits, suits * 0.5, s.speed);
      if (s.speed < cap) s.speed = Math.min(cap, s.speed + grow * s.pace * s.push * (input.boost ? TUNE.boost : 1) * (1 + SKIM_BOOST * s.skim) * Math.max(s.speed, floor) * dt);
    }
    if (input.brake || (this.settling && s.speed > local * 0.5)) {
      s.speed *= Math.exp(-(TUNE.brake + (s.speed > local * 20 ? 1.5 : 0)) * dt);
      if (s.speed < local * 0.01) s.speed = 0;
    }
    if (s.speed > cap) s.speed = mix(s.speed, cap, damp(s.speed > cap * 3 ? 14 : 5, dt));
    const side = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (s.rules && (input.thrust || side)) s.rules.thrust(dt, input.boost);
    s.lateral = mix(s.lateral, side * s.push * Math.min(local * TUNE.strafe * limitFactor(s.limit) * (input.boost ? 2 : 1), Math.max(cap, 0.01)), damp(2.2, dt));
    s.decayKick(dt);
    s.advance(s.velocity(), dt, true, input.thrust || input.left || input.right);
  }
}

/** Spheres to fly around, relative to the ship. */
function obstacles(s: Sim, skip?: string): { c: V3; r: number }[] {
  const out: { c: V3; r: number }[] = [];
  for (const c of s.contacts) {
    if (c.body.key === skip) continue;
    out.push({ c: mul(c.rel, -1), r: c.body.key === 'm0' ? c.body.radius * 1.14 : c.body.hole ? c.body.clearance : c.body.clearance * 1.3 });
  }
  return out;
}

/** Flies to an object by itself and brakes at its arrival distance. */
export class WarpState implements FlightState {
  readonly id = 'warp';
  private offset: V3 | null = null;
  progress = 0;
  /** Seconds until the object fills the view. Infinity until the first step. */
  eta = Infinity;
  /** Length of the way at its beginning, km. */
  start = 0;
  /** Fuel: the price of the whole way, what has been paid, and whether the warp was refused for the lack of it. */
  price = -1; paid = 0; refused = false;
  constructor(readonly target: string, /** Without the player holding the key. */ readonly auto: boolean, /** Fly into the object (a wormhole) instead of stopping near it. */ readonly through = false) {}
  /** Destination relative to the ship, km. */
  private goal(s: Sim, o: Obj): V3 {
    const rel = s.relTo(o), d = len(rel);
    if (this.through) return rel;
    const arrive = o.arrive || (o.star ? s.cat.resolve(o.id)?.arrive ?? 0 : 0);
    if (!this.offset) {
      this.offset = d > 0 ? mul(rel, -1 / d) : [0, 0, 1];
      // To a station the ship comes from the side of its airlock.
      if (o.body?.port) this.offset = bayOf(o.body);
      else if (o.body?.planet || (o.body && !o.body.star && !o.body.hole && !o.body.belt)) {
        // Arrive with a good part of the day side in view.
        const sys = s.cat.system(o.sys!)!, pos = bodyPositions(sys, s.t).get(o.key!)!;
        if (len(pos) > 0) this.offset = norm(mad(this.offset, norm(mul(pos, -1)), 0.85), this.offset);
        if (o.key === 'm0') {
          // Rings, shafts and mirrors look best away from their edge.
          const axis = qRot(o.body.axis, [0, 1, 0]);
          this.offset = norm(mad(this.offset, axis, dot(axis, this.offset) < 0 ? -0.9 : 0.9));
        }
        this.offset = norm(add(this.offset, [0, 0.18, 0]));
      } else if (o.body?.hole || o.dso || o.galaxy || o.body) this.offset = norm(add(this.offset, [0, 0.22, 0]), this.offset);
    }
    return mad(rel, this.offset, arrive);
  }
  update(s: Sim, dt: number, input: FlightInput) {
    const o = s.cat.lookup(this.target);
    if (!o || (!this.auto && !input.warp)) { s.setState(new CruiseState(true)); return; }
    const goal = this.goal(s, o), dist = len(goal);
    const full = o.star && !o.arrive ? s.cat.resolve(o.id)! : o;
    if (!this.start) {
      if (s.rules && !s.rules.mayWarp(this.target, dist)) { this.refused = true; if (s.state === this) s.setState(new CruiseState(true)); return; }
      this.start = Math.max(dist, 1);
    }
    const finish = Math.max(full.arrive * 0.012, o.body?.belt ? o.body.belt.height * 0.02 : 0, 0.05);
    this.progress = clamp(1 - Math.log(Math.max(dist, finish) / finish) / Math.log(Math.max(this.start / finish, 1.01)));
    s.rules?.warp(this, dist < finish ? 0 : dist);
    if (dist < finish) {
      s.speed = 0;
      s.setState(new CruiseState());
      s.events.emit('arrived', { id: this.target });
      return;
    }
    const sys = s.system;
    const aim = norm(sys ? steerAround(goal, obstacles(s, o.sys === s.loc.sys && dist < full.arrive * 0.5 ? o.key ?? undefined : undefined)) : goal);
    const off = angleBetween(aim, s.dir);
    // Turn the path first, then the hull follows with a bank.
    const f = Math.min(1, (1.9 * dt) / Math.max(off, 1e-6));
    s.dir = off < 1e-6 ? aim : turnDir(s.dir, aim, Math.max(f, damp(3, dt)));
    const near = dist < full.arrive * 0.8 && s.speed < 1.4 * dist;
    s.faceToward(near ? norm(s.relTo(o)) : s.dir, near ? 0.7 : 2.4, dt);
    const align = smooth(0.7, 0.985, dot(s.dir, aim)) * smooth(0.6, 0.97, near ? 1 : dot(s.fwd, s.dir));
    let cap = TUNE.warpBrake * s.pace * dist;
    for (const c of s.contacts) cap = Math.min(cap, 3.2 * (Math.max(0, c.d) + 0.1 * c.scale) * (dot(c.rel, s.dir) > 0 ? 1.5 : 1));
    cap *= 0.02 + 0.98 * align;
    const floor = TUNE.warpBrake * s.pace * 0.6 * Math.min(s.scale, dist);
    // Until the ship has turned to its goal the clock stands still.
    this.eta = warpEta(dist, s.speed, floor, full.arrive, s.pace, s.push) + 0.8 * (1 - align);
    s.speed = Math.min(s.speed + TUNE.warpGrow * s.pace * s.push * Math.max(s.speed, floor) * dt, s.speed > cap ? mix(s.speed, cap, damp(12, dt)) : cap);
    s.lateral = mix(s.lateral, 0, damp(4, dt));
    s.decayKick(dt);
    let v = add(mul(s.dir, s.speed), mul(qRight(s.q), s.lateral));
    const stepLen = len(v) * dt, max = dist * (1 - Math.exp(-TUNE.warpBrake * s.pace * 1.5 * dt));
    if (stepLen > max) { v = mul(v, max / stepLen); s.speed = Math.min(s.speed, max / dt); }
    s.advance(v, dt);
  }
}
const turnDir = (a: V3, b: V3, t: number): V3 => {
  const ang = angleBetween(a, b);
  const axis = ang > 3.1 ? perp(a) : norm(cross(a, b), perp(a));
  return norm(qRot(qAxis(axis, ang * t), a));
};

export interface OrbitSave { id: string; r: number; want: number; n: V3 }

/**
 * Holds a circular orbit. Radius, plane and phase are the state itself and the position is derived
 * from them, so the orbit cannot drift no matter how long it lasts.
 */
export class OrbitState implements FlightState {
  readonly id = 'orbit';
  private phase: 'transfer' | 'orbit' = 'transfer';
  private carrier: WarpState | null = null;
  /** Radius and target radius, km; plane normal; direction from the centre to the ship. */
  r = 0; want = 0; n: V3 = [0, 1, 0]; u: V3 = [1, 0, 0];
  private omega = 0;
  /** Highest orbit allowed so far: a star that shrinks does not pull the ship down. */
  private top = 0;
  time = 0;
  /** In front of the airlock of a station: such an orbit is not a circle, the ship hangs there and looks at the airlock. */
  moored = false; /** The target is a station. */ port = false;
  /** Set anew on every step by those who work in this orbit: how much faster to circle, and a direction from the centre to turn the orbit to, with the rate in rad/s. */
  haste = 1; toward: V3 | null = null; swing = 0;
  constructor(readonly target: string, private restore?: OrbitSave) {}
  get settled() { return this.phase === 'orbit'; }
  /** The flight that leads into the orbit. */
  get way(): WarpState | null { return this.phase === 'transfer' ? this.carrier : null; }

  /** Belts are followed from inside: the ship circles the star along the belt. */
  private centre(s: Sim, o: Obj): V3 {
    if (o.body?.belt) return relKm(s.cat, s.loc, { gal: o.gal, sys: o.sys, body: '0', p: [0, 0, 0] }, s.t);
    return relKm(s.cat, s.loc, s.cat.locOf(o), s.t);
  }
  private limits(o: Obj, sys: ReturnType<Sim['cat']['system']>): [number, number] {
    const b = o.body;
    if (!b) return [o.radius * (o.galaxy ? 0.9 : 1.15), o.radius * 4];
    if (b.belt) return [b.belt.a * 0.985, b.belt.a * 1.015];
    if (b.type === 'wormhole') return [b.radius * 1.8, b.radius * 12];
    if (b.port) return [b.boundary * 1.5, b.boundary * 8];
    if (b.key === 'm0') return [b.radius * (b.orbit ? 1.3 : 1.16), b.radius * 5];
    const shell = !b.orbit && sys?.byKey.get('m0');
    if (shell && !shell.orbit) return [shell.radius * 1.16, shell.radius * 5];
    return [b.boundary * 1.01, Math.max(b.arrive * 5, b.boundary * 3)];
  }
  private pace = TUNE.orbitPeriod;
  /** How much faster than usual the ship has to go for a turn in this time, s. */
  hasteFor(period: number) { return Math.max(1, this.pace / period); }
  /** Radius of the orbit in which the ship works, as near to the wanted one as this body allows. */
  rise(r: number) { this.want = r; }
  /** Radii occupied by satellites of the target. */
  private bands(o: Obj, sys: ReturnType<Sim['cat']['system']>): { lo: number; hi: number; b: Body }[] {
    if (!o.body || !sys || o.body.belt) return [];
    const parent = o.key === '0' || (o.key === 'm0' && !o.body.orbit) ? null : o.key;
    return sys.bodies.filter((b) => b.orbit && b.parent === parent && b.key !== o.key && b.mode === 'blocked').map((b) => {
      const pad = b.clearance * 1.7 + b.orbit!.a * b.orbit!.e;
      return { lo: b.orbit!.a - pad, hi: b.orbit!.a + pad, b };
    });
  }

  update(s: Sim, dt: number, input: FlightInput) {
    const o = s.cat.lookup(this.target);
    if (!o) { s.setState(new CruiseState()); return; }
    if (hasMovement(input)) { this.leave(s); return; }
    const full = o.star && !o.arrive ? s.cat.resolve(o.id)! : o;
    if (this.phase === 'transfer') { this.transfer(s, dt, full); return; }
    const sys = o.sys ? s.cat.system(o.sys) : null;
    const rel = this.centre(s, full);
    this.time += dt;

    const [low, top] = this.limits(full, sys), lo = Math.max(low, s.director.lowest(full.key)), hi = (this.top = Math.max(this.top, top, lo));
    if (input.steps) this.want = clamp(this.want * Math.pow(1.06, input.steps), lo, hi);
    this.want = clamp(this.want, lo, hi);
    if (input.roll) this.n = norm(qRot(qAxis(this.u, input.roll * 0.45 * dt), this.n));

    this.port = !!full.body?.port; if (full.body?.port) { this.moor(s, full.body, rel, dt); return; }

    // Keep out of the way of moons: stay outside their bands and cross only when the moon is far.
    let goal = this.want;
    for (const b of this.bands(full, sys)) {
      if (goal > b.lo && goal < b.hi) goal = goal - b.lo < b.hi - goal && b.lo > lo ? b.lo : b.hi;
      const crossing = (this.r <= b.lo * 1.0001 && goal > b.lo) || (this.r >= b.hi * 0.9999 && goal < b.hi);
      if (crossing) {
        const moon = bodyPositions(sys!, s.t).get(b.b.key)!, me = systemKm(s.cat, s.loc, s.t);
        if (len(sub(moon, me)) < (b.hi - b.lo) * 3 && this.r > 0) goal = this.r <= b.lo * 1.0001 ? b.lo : b.hi;
      }
    }
    this.r += (goal - this.r) * damp(0.7, dt);

    if (this.toward && !input.roll) { const t = cross(this.n, this.u), w = mad(this.toward, this.u, -dot(this.toward, this.u)); if (len(w) > 0.02) { const a = Math.atan2(dot(cross(t, w), this.u), dot(t, w)); this.n = norm(qRot(qAxis(this.u, clamp(a, -1, 1) * this.swing * dt), this.n)); } }

    const ref = Math.max(full.arrive || this.r, 1e-6);
    const wide = !full.body, belt = !!full.body?.belt;
    const period = belt ? (TAU * this.r) / 140 : (wide ? TUNE.wideOrbitPeriod : TUNE.orbitPeriod) * clamp(Math.pow(this.r / ref, 1.1), 0.5, 4);
    this.pace = period; this.omega = mix(this.omega, (TAU / period) * this.haste, damp(this.haste > 1 ? 1.2 : 0.5, dt));
    this.u = norm(qRot(qAxis(this.n, this.omega * dt), this.u));
    this.n = norm(mad(this.n, this.u, -dot(this.n, this.u)));
    const tangent = cross(this.n, this.u);
    const want = add(rel, mul(this.u, this.r));
    s.dir = tangent; s.lateral = 0;
    s.faceToward(tangent, 1.1, dt, this.u);
    if (s.loc.sys) {
      s.advance(mul(want, 1 / dt), dt, false);
    } else {
      s.loc.p = mad(s.loc.p, want, 1 / KM_PER_LY);
    }
    s.speed = this.omega * this.r;
  }
  /** Goes around the station to its airlock and stops there. */
  private moor(s: Sim, b: Body, rel: V3, dt: number) {
    const out = bayOf(b), off = angleBetween(this.u, out); this.omega = mix(this.omega, Math.min(0.6, off * 1.3), damp(2.5, dt));
    this.u = off < 1e-5 ? out : turnDir(this.u, out, Math.min(1, (this.omega * dt) / off));
    this.r += (Math.max(this.want, off > 0.4 ? b.boundary * 1.6 : 0) - this.r) * damp(1.1, dt);
    const was = this.moored; this.moored = off < 0.03 && Math.abs(this.r - this.want) < this.want * 0.06; if (!was) this.time = 0; this.n = norm(mad([0, 1, 0], this.u, -this.u[1]), perp(this.u));
    const to = add(rel, mul(this.u, this.r)); s.dir = mul(this.u, -1); s.lateral = 0; s.faceToward(s.dir, 1.3, dt, [0, 1, 0]);
    s.advance(mul(to, 1 / dt), dt, false); s.speed = this.moored ? 0 : len(to) / dt;
  }
  private transfer(s: Sim, dt: number, o: Obj) {
    const rel = this.centre(s, o), d = len(rel), sys = o.sys ? s.cat.system(o.sys) : null;
    const [lo, hi] = this.limits(o, sys);
    const sameSystem = !o.sys || o.sys === s.loc.sys;
    const inFrame = o.sys ? sameSystem : s.loc.gal === (o.galaxy ? s.loc.gal : o.gal);
    const range = o.body?.belt ? Math.abs(d - o.body.belt.a) < o.body.belt.width * 0.6 : d < Math.max(o.arrive, lo) * 1.3;
    const shell = sys?.byKey.get('m0');
    const enclosed = shell && !shell.orbit && !o.body?.orbit && d < shell.radius;
    if (this.restore || (inFrame && range && !enclosed && (s.speed < 1.4 * Math.max(o.arrive, 1) || !this.carrier))) {
      this.u = norm(mul(rel, -1 / Math.max(d, 1e-9)), [1, 0, 0]);
      this.r = d;
      if (this.restore) { this.want = this.restore.want; this.n = this.restore.n; this.top = Math.min(this.want, d * 1.5); }
      else {
        this.want = o.body?.belt ? d : o.body?.port ? o.body.boundary * MOOR : clamp(Math.min(d, o.arrive), lo, hi);
        const flat = mad(s.dir, this.u, -dot(s.dir, this.u));
        this.n = len(flat) > 0.15 ? norm(cross(this.u, norm(flat))) : perp(this.u);
        if (o.body?.belt) this.n = qRot(o.body.axis, [0, 1, 0]);
        else if (o.body?.ring || o.body?.hole) {
          // A tilted orbit shows rings and disks better than an edge-on one.
          const axis = qRot(o.body.axis, [0, 1, 0]);
          const tilted = norm(add(axis, mul(perp(axis), 0.45)));
          this.n = norm(mad(tilted, this.u, -dot(tilted, this.u)), this.n);
          if (dot(cross(this.n, this.u), s.dir) < 0) this.n = mul(this.n, -1);
        }
      }
      this.n = norm(mad(this.n, this.u, -dot(this.n, this.u)), perp(this.u));
      const along = Math.max(0, dot(s.dir, cross(this.n, this.u))) * s.speed;
      this.omega = this.restore ? TAU / 400 : Math.min(along / Math.max(d, 1e-9), 0.1);
      if (this.carrier) s.rules?.warp(this.carrier, 0);
      this.restore = undefined; this.carrier = null;
      this.phase = 'orbit';
      return;
    }
    this.carrier ??= new WarpState(this.target, true);
    const before = s.state;
    this.carrier.update(s, dt, IDLE);
    if (this.carrier.refused) { s.setState(new CruiseState(true)); return; }
    // The carrier switches to cruise on arrival; take control back.
    if (s.state !== before) { s.state = this; this.carrier = null; }
  }
  leave(s: Sim) {
    s.setState(new CruiseState());
  }
  save(): OrbitSave { return { id: this.target, r: this.r, want: this.want || this.r, n: this.n }; }
  /** Altitude above the surface, km. */
  altitude(o: Obj) { return this.r - o.radius; }
}
/** Distance to a station in front of its airlock, in its boundaries. The way into the dock begins there. */
export const MOOR = 2.6;
const IDLE: FlightInput = { yaw: 0, pitch: 0, roll: 0, thrust: false, brake: false, left: false, right: false, boost: false, warp: true, steps: 0 };

/** Passage through a wormhole. The far side is prepared while it lasts; the picture shows it from the first second. */
export class TunnelState implements FlightState {
  readonly id = 'tunnel';
  time = 0;
  /** 0..1. Waits near the end, for five seconds at most, until everything outside is ready. */
  progress = 0;
  constructor(readonly from: string, readonly to: string, /** The ship as it will be at the exit. */ readonly far: Sim, private finish: (s: Sim) => void) {}
  update(s: Sim, dt: number) {
    this.time += dt;
    const T = TUNE.tunnelTime, late = this.time > T * TUNNEL_HOLD + TUNE.tunnelWait || s.exitReady(this);
    this.progress = Math.min(this.progress + dt / T, late ? 1 : TUNNEL_HOLD);
    this.far.t = s.t; this.far.refresh();
    if (this.progress >= 1) this.finish(s);
  }
}
const TUNNEL_HOLD = 0.84;
