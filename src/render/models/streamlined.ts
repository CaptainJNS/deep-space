import * as THREE from 'three';
import { Kit, loft, wing, nav, GLASS, ENGINE, STROBE, type ShipModel, type Mat, type V } from '../kit';

/** One continuous surface with light flowing along its seams. */
export function streamlined(): ShipModel {
  const k = new Kit(), PEARL: Mat = { c: [0.66, 0.70, 0.76], metal: 0.55, rough: 0.2, plain: true, paint: 1 }, BELLY: Mat = { c: [0.07, 0.085, 0.11], metal: 0.6, rough: 0.28, plain: true, paint: 2 }, GLOW: Mat = { c: [0.25, 0.85, 1], metal: 0, em: 3 };
  // The hull swells from a thin nose into wings that belong to the same body.
  const S: [number, number, number, number, number][] = [[-0.56, 0.003, 0.003, -0.004, 2], [-0.52, 0.018, 0.010, -0.003, 2], [-0.44, 0.042, 0.021, 0, 2], [-0.33, 0.068, 0.034, 0.003, 1.95], [-0.2, 0.098, 0.044, 0.005, 1.8], [-0.06, 0.150, 0.049, 0.004, 1.55], [0.06, 0.225, 0.048, 0.001, 1.32], [0.16, 0.305, 0.043, -0.003, 1.18], [0.24, 0.345, 0.036, -0.006, 1.12], [0.30, 0.318, 0.031, -0.006, 1.14], [0.35, 0.215, 0.028, -0.004, 1.3], [0.385, 0.12, 0.024, -0.002, 1.7], [0.40, 0.085, 0.02, 0, 2]];
  k.add(loft(S, 72), PEARL);
  k.add(loft(S.slice(3, 12).map(([z, w, h, y, e]) => [z, w * 0.72, h * 0.72, y - h * 0.40, e]), 56), BELLY);
  // Canopy flows into the spine
  k.add(loft([[-0.40, 0.004, 0.003, 0.022, 2], [-0.35, 0.026, 0.014, 0.027, 2], [-0.27, 0.036, 0.02, 0.034, 2], [-0.18, 0.031, 0.017, 0.041, 2], [-0.08, 0.016, 0.009, 0.047, 2], [0.0, 0.003, 0.002, 0.05, 2]], 32), GLASS);
  const top = (z: number, u: number): V => {
    let i = 0; while (i < S.length - 2 && S[i + 1][0] < z) i++;
    const t = (z - S[i][0]) / (S[i + 1][0] - S[i][0]), m = (j: number) => S[i][j] + (S[i + 1][j] - S[i][j]) * t, w = m(1), h = m(2), y = m(3), e = m(4);
    return [u * w, y + h * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), e)), 1 / e) + 0.0004, z];
  };
  k.both((s) => {
    k.pipe([-0.46, -0.36, -0.24, -0.1, 0.04, 0.16, 0.26, 0.335].map((z, i) => top(z, s * [0.5, 0.62, 0.72, 0.74, 0.68, 0.6, 0.5, 0.36][i])), 0.0021, GLOW, 90);
    k.pipe([-0.02, 0.08, 0.17, 0.25, 0.30].map((z, i) => top(z, s * [0.3, 0.36, 0.42, 0.44, 0.38][i])), 0.0014, GLOW, 60);
    // Tips turned up like a fin
    k.add(wing([s * 0.325, -0.004, 0.19, 0.285], [s * 0.392, 0.075, 0.285, 0.345], 0.010), { ...PEARL, paint: 2 }); k.pipe([[s * 0.33, 0.0, 0.2], [s * 0.36, 0.036, 0.245], [s * 0.392, 0.076, 0.287]], 0.0018, GLOW, 24);
  });
  // Engines: a glowing slit and two rings sunk into the tail
  k.both((s) => { k.add(loft([[0.335, 0.05, 0.02, 0, 2.4], [0.39, 0.048, 0.019, 0, 2.4], [0.402, 0.043, 0.0155, 0, 2.4]], 36), BELLY, [s * 0.108, -0.002, 0]); const c = new THREE.CircleGeometry(1, 32); c.scale(0.040, 0.0135, 1); k.add(c, ENGINE, [s * 0.108, -0.002, 0.4035]); });
  k.cyl(0.03, 0.026, 0.02, [0, 0, 0.404], BELLY); k.add(new THREE.CircleGeometry(0.023, 28), ENGINE, [0, 0, 0.4145]);
  nav(k, 0.394, 0.078, 0.318, 0.004); k.ball(0.0038, [0, 0.049, 0.02], STROBE);
  return k.done([[0.108, -0.002, 0.40, 0.024], [-0.108, -0.002, 0.40, 0.024], [0, 0, 0.41, 0.022]], [[0.17, -0.004, -0.06], [0.335, -0.006, 0.225]], {
    beam: [0, -0.055, -0.080],
    spots: [{ at: [0, 0.031, 0.235], out: [0, 1, 0.1], size: 0.042 }, { at: [0, -0.050, 0.060], out: [0, -1, 0], size: 0.045 }, { at: [0.215, 0.012, 0.180], out: [0.12, 1, 0], size: 0.040 }, { at: [-0.215, 0.012, 0.180], out: [-0.12, 1, 0], size: 0.040 }],
  }, { top: [0, 0.043, 0.105, 0.056, 1.5], side: [0.360, 0.036, 0.272, 0.032] });
}
