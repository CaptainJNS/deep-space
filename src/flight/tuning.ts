/**
 * Speed is proportional to distance, so a trip takes logarithmic time and the same constants work
 * from an asteroid to another galaxy. All rates are per second. See the table in section 4.1.
 */
export const TUNE = {
  cruiseBrake: 0.37, cruiseGrow: 0.3, boost: 2,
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
/** Estimated warp time in seconds. */
export function warpTime(distKm: number, startScaleKm: number, arriveKm: number): number {
  const d = Math.max(distKm, 1);
  return Math.max(3, Math.log(Math.max(1, d / Math.max(startScaleKm, 1e3))) / TUNE.warpGrow + Math.log(Math.max(1, d / Math.max(arriveKm, 1e3))) / TUNE.warpBrake + 2);
}
