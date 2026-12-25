import { add, angleBetween, clamp, cross, damp, mul, norm, qAxis, qConj, qFwd, qLook, qMul, qNorm, qRot, qSlerp, qTurnToward, type Quat, type V3 } from '../core/math';
import type { FlightInput, Sim } from '../flight/sim';
import { OrbitState } from '../flight/states';
import type { CameraPose } from './renderer';

/** Frame of an orbit from which the player looks around: along the orbit and down at the object, or straight at the airlock of a station. During a survey more of the surface is seen. */
const orbitBase = (o: OrbitState): Quat => (o.port ? qLook(mul(o.u, -1), o.n) : qLook(norm(add(mul(cross(o.n, o.u), o.toward ? 0.42 : 0.72), mul(o.u, o.toward ? -0.90 : -0.70))), o.u));

/** Place of the camera behind the ship, ship lengths: a little above and exactly behind, so that the ship stands below the middle of the screen. */
export const SEAT: V3 = [0, 0.45, 1.72];
/** Camera circling the ship. In flight the mouse turns only the camera; the ship follows it on thrust. */
export class CameraRig {
  q: Quat = [0, 0, 0, 1];
  private pending: [number, number] = [0, 0];
  private yaw = 0; private pitch = 0;
  private orbit: OrbitState | null = null;
  private fov = 60; private pull = 0; private dist = 1;
  /** Seconds since the mouse was last moved. */
  private idle = 9;

  snap(sim: Sim, q: Quat = sim.q) {
    this.q = [...q]; this.pending = [0, 0]; this.yaw = this.pitch = 0; this.idle = 9; this.orbit = null;
    const st = sim.state;
    // A restored orbit keeps the view it was saved with.
    if (st instanceof OrbitState && q !== sim.q) { this.wanted = [...q]; }
  }
  private wanted: Quat | null = null;
  /** Turns the view together with the ship. */
  turn(r: Quat) { this.q = qNorm(qMul(r, this.q)); }

  /** Applies the mouse and roll. Call before the simulation step, so that the ship sees the new direction. */
  look(dt: number, input: FlightInput) {
    const moved = input.yaw !== 0 || input.pitch !== 0;
    this.idle = moved ? 0 : this.idle + dt;
    this.pending[0] += input.yaw; this.pending[1] += input.pitch;
    const k = damp(28, dt), y = this.pending[0] * k, p = this.pending[1] * k;
    this.pending[0] -= y; this.pending[1] -= p;
    if (this.orbit) { this.yaw += y; this.pitch = clamp(this.pitch + p, -1.5, 1.5); return; }
    this.q = qNorm(qMul(this.q, qMul(qMul(qAxis([0, 1, 0], y), qAxis([1, 0, 0], p)), qAxis([0, 0, 1], input.roll * 1.4 * dt))));
  }
  /** `selfFlying`: the ship steers by itself. If the player leaves the mouse alone, the view goes with it. */
  update(sim: Sim, dt: number, warp: number, selfFlying: boolean): CameraPose {
    const st = sim.state, orbit = st instanceof OrbitState && st.settled ? st : null;
    if (orbit !== this.orbit) {
      this.orbit = orbit; this.yaw = this.pitch = 0;
      if (orbit) {
        this.idle = 9;
        if (this.wanted) {
          const f = qRot(qConj(orbitBase(orbit)), qFwd(this.wanted));
          this.yaw = Math.atan2(-f[0], -f[2]); this.pitch = Math.asin(clamp(f[1], -1, 1)); this.wanted = null;
        }
      }
    }
    if (orbit) {
      const want = qMul(qMul(orbitBase(orbit), qAxis([0, 1, 0], this.yaw)), qAxis([1, 0, 0], this.pitch));
      this.q = qSlerp(this.q, want, damp(this.idle < 1.5 ? 16 : 2.2, dt));
    } else if (selfFlying && this.idle > 2.5) {
      const ang = angleBetween(qFwd(this.q), sim.fwd);
      this.q = qTurnToward(this.q, sim.fwd, Math.min(0.8, ang * 1.1) * dt);
    }
    this.pull += (warp - this.pull) * damp(2, dt);
    this.dist += ((orbit ? 1.06 : 1) - this.dist) * damp(2, dt);
    this.fov += (60 + 17 * warp - this.fov) * damp(2.5, dt);
    // In a warp the ship moves closer to the line of flight.
    const d = this.dist, off: V3 = qRot(this.q, [SEAT[0] * d, SEAT[1] * d, SEAT[2] * d + 0.35 * this.pull]);
    return { q: this.q, off, shipQ: sim.q, fov: this.fov };
  }
}

/** Hull animation: banking into turns and sideways moves. Changes nothing in the flight itself. */
export class HullMotion {
  /** Radians, positive tilts to the left. */
  bank = 0;
  /** Side thrusters: jets on the left and on the right side, 0..1. */
  left = 0; right = 0;
  private side = 0; private turn = 0; private last: V3 | null = null;
  reset() { this.bank = this.side = this.turn = this.left = this.right = 0; this.last = null; }
  update(sim: Sim, dt: number, input: FlightInput) {
    if (dt <= 0) return;
    const flying = sim.state.id === 'cruise', s = flying ? (input.left ? 1 : 0) - (input.right ? 1 : 0) : 0, f = sim.fwd;
    const c = this.last ? cross(this.last, f) : ([0, 0, 0] as V3), up = sim.up();
    this.last = f;
    const rate = sim.state.id === 'tunnel' ? 0 : (c[0] * up[0] + c[1] * up[1] + c[2] * up[2]) / dt;
    this.side += (s * MAX_SIDE - this.side) * damp(6.5, dt);
    this.turn += (clamp(rate * 0.8, -0.6, 0.6) - this.turn) * damp(3, dt);
    this.bank = clamp(this.side + this.turn, -MAX_BANK, MAX_BANK);
    // Moving left needs a push from the right side.
    this.right += ((s > 0 ? 1 : 0) - this.right) * damp(s > 0 ? 14 : 7, dt);
    this.left += ((s < 0 ? 1 : 0) - this.left) * damp(s < 0 ? 14 : 7, dt);
  }
}
const MAX_SIDE = (25 * Math.PI) / 180, MAX_BANK = (45 * Math.PI) / 180;
