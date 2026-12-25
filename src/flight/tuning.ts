/**
 * Speed is proportional to distance, so a trip takes logarithmic time and the same constants work
 * from an asteroid to another galaxy. All rates are per second. See the table in section 4.1.
 */
export const TUNE = {
  cruiseBrake: 0.37, cruiseGrow: 0.3, /** The same with a clear way ahead, near a planet or a station. */ cruiseLeave: 1.1, boost: 2,
  warpBrake: 1.5, warpGrow: 1,
  /** The onboard computer never lets the ship close in faster than this fraction of the distance. */
  guard: 0.85,
  brake: 1.6, strafe: 0.35,
  /** Turn rate (rad/s) and its acceleration (rad/s²) while following the camera. */
  turn: Math.PI / 4,
  orbitPeriod: 95, wideOrbitPeriod: 260, autopilotOrbit: 60,
  tunnelTime: 7, /** Longest wait for the picture of the exit, seconds. */ tunnelWait: 5,
};
/** Speed limit setting (0..1) to a multiplier. */
export const limitFactor = (x: number) => Math.pow(10, -3 * (1 - x));
/** Seconds until an object fills the view: the speed first grows, then it falls together with the distance left. `floor` is the speed a warp starts with. */
export function warpEta(dist: number, speed: number, floor: number, arrive: number, pace = 1, push = 1): number {
  const b = TUNE.warpBrake * pace, g = TUNE.warpGrow * pace * push, end = arrive * 0.3, v = Math.max(speed, floor, 1e-9);
  if (dist <= end) return 0;
  const grow = Math.max(1, (b * (dist + v / g)) / (v * (1 + b / g))), left = Math.min((v * grow) / b, dist);
  return Math.log(grow) / g + Math.log(Math.max(1, left / end)) / b;
}
/** Estimated warp time in seconds. `pace`, `push`: speed of the ship against the ordinary one and what is left of its acceleration. */
export function warpTime(distKm: number, startScaleKm: number, arriveKm: number, pace = 1, push = 1): number {
  const d = Math.max(distKm, 1);
  return Math.max(3, (Math.log(Math.max(1, d / Math.max(startScaleKm, 1e3))) / (TUNE.warpGrow * push) + Math.log(Math.max(1, d / Math.max(arriveKm, 1e3))) / TUNE.warpBrake) / pace + 2);
}
