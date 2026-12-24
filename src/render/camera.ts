import { add, clamp, cross, damp, mul, norm, qAxis, qLook, qMul, qRot, qSlerp, type Quat, type V3 } from '../core/math';
import type { FlightInput, Sim } from '../flight/sim';
import { OrbitState } from '../flight/states';
import type { CameraPose } from './renderer';

/** Third-person and cockpit cameras. In orbit the mouse turns the camera instead of the ship. */
export class CameraRig {
  cockpit = false;
  private q: Quat = [0, 0, 0, 1];
  private yaw = 0; private pitch = 0;
  private orbiting = false;
  private fov = 60;
  private pull = 0;
  private idle = 0;
  snap(sim: Sim) { this.q = [...sim.q]; this.yaw = this.pitch = 0; this.orbiting = false; }

  update(sim: Sim, dt: number, input: FlightInput, warp: number): CameraPose {
    const st = sim.state, orbit = st instanceof OrbitState && st.settled ? st : null;
    if (!!orbit !== this.orbiting) { this.orbiting = !!orbit; this.yaw = 0; this.pitch = 0; this.idle = 9; }
    let want: Quat;
    if (orbit) {
      const moved = input.yaw !== 0 || input.pitch !== 0;
      this.idle = moved ? 0 : this.idle + dt;
      this.yaw += input.yaw; this.pitch = clamp(this.pitch + input.pitch, -1.5, 1.5);
      const tangent = cross(orbit.n, orbit.u);
      // By default the camera looks along the orbit and down at the object.
      const base = this.cockpit ? qLook(tangent, orbit.u) : qLook(norm(add(mul(tangent, 0.72), mul(orbit.u, -0.70))), orbit.u);
      want = qMul(qMul(base, qAxis([0, 1, 0], this.yaw)), qAxis([1, 0, 0], this.pitch));
      this.q = qSlerp(this.q, want, damp(this.idle < 1.5 ? 16 : 2.2, dt));
    } else {
      want = sim.q;
      this.q = qSlerp(this.q, want, damp(this.cockpit ? 22 : 7.5, dt));
    }
    this.pull += (warp - this.pull) * damp(2, dt);
    const targetFov = 60 + 17 * warp;
    this.fov += (targetFov - this.fov) * damp(2.5, dt);
    const local: V3 = [0, 0.30 + 0.02 * this.pull, 1.45 + 0.35 * this.pull];
    const off: V3 = this.cockpit ? [0, 0, 0] : qRot(this.q, orbit ? [0, 0.30, 1.6] : local);
    return { q: this.q, off, cockpit: this.cockpit, shipQ: sim.q, fov: this.fov };
  }
}
