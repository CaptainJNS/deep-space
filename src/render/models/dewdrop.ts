import * as THREE from 'three';
import { Kit, curve, limb, skin, lights, GLASS, ENGINE, WARM, STROBE, type ShipModel, type Mat, type V } from '../kit';

/** A drop of water in flight: a glazed bow, a thin tail and two small drops torn off at the sides. */
export function dewdrop(): ShipModel {
  const k = new Kit(), PEARL: Mat = { c: [0.40, 0.60, 0.70], metal: 0.55, rough: 0.18, plain: true, paint: 1 }, INK: Mat = { c: [0.05, 0.085, 0.10], metal: 0.6, rough: 0.26, plain: true, paint: 2 }, GLOW: Mat = { c: [0.30, 1, 0.80], metal: 0, em: 3 };
  // Half width, half height, middle, exponent of the section
  const S = curve([[-0.470, 0.002, 0.002, -0.014, 2], [-0.462, 0.040, 0.032, -0.013, 2], [-0.435, 0.082, 0.066, -0.010, 2], [-0.38, 0.126, 0.099, -0.005, 2], [-0.30, 0.160, 0.121, 0, 2], [-0.20, 0.174, 0.126, 0.002, 2], [-0.09, 0.164, 0.113, 0.001, 2], [0.03, 0.135, 0.087, -0.002, 2], [0.15, 0.098, 0.061, -0.005, 2], [0.26, 0.064, 0.043, -0.006, 2], [0.35, 0.044, 0.035, -0.006, 2], [0.402, 0.036, 0.032, -0.006, 2]]);
  const hull = skin((z) => S(z) as [number, number, number, number], -0.470, 0.402), up = Math.PI / 2;
  k.add(hull.body(34, 46), PEARL);
  // The cabin: one pane from the bow to the middle of the back, held by thin ribs
  const A = -0.462, B = 0.045, half = (t: number) => 1.30 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, 0.72))), 0.62), edge = (s: number, lift: number, n = 26): V[] => Array.from({ length: n }, (_, i) => { const t = (1 - Math.cos((Math.PI * i) / (n - 1))) / 2; return hull.at(A + (B - A) * t, up + s * half(t), lift); });
  k.add(hull.panel(A, B, up, half, 0.0016, 0.006, 20, 18), GLASS);
  const across = (z: number, lift: number): V[] => { const t = (z - A) / (B - A); return Array.from({ length: 15 }, (_, i) => { const s = (i / 7 - 1) * 0.985; return hull.at(z, up + half(t) * s, 0.0016 + lift * (1 - s * s) * 4 * t * (1 - t)); }); };
  for (const z of [-0.395, -0.295, -0.170, -0.060]) k.pipe(across(z, 0.0062), 0.0021, PEARL, 18, 5);
  for (const s of [-0.36, 0.36]) k.pipe(Array.from({ length: 16 }, (_, i) => { const t = 0.012 + (i / 15) * 0.972, z = A + (B - A) * t; return hull.at(z, up + s * half(t), 0.0016 + 0.0062 * (1 - s * s) * 4 * t * (1 - t)); }), 0.0021, PEARL, 30, 5);
  k.both((s) => { k.pipe(edge(s, 0.0012), 0.0046, INK, 36, 6); k.pipe(edge(s, 0.0052), 0.0017, GLOW, 44, 5); });
  // Lights of the saloon behind the glass
  k.both((s) => { for (let i = 0; i < 7; i++) { const t = 0.24 + i * 0.075, z = A + (B - A) * t; k.bead(0.0030, hull.at(z, up + s * half(t) * 0.86, 0.0022), WARM, [1, 0.6, 2.2]); } });
  // Dark belly, light along the sides and down the tail
  k.add(hull.panel(-0.40, 0.33, -up, (t) => 0.95 * Math.pow(Math.sin(Math.PI * t), 0.55), 0.0014, 0, 20, 12), INK);
  k.both((s) => {
    k.pipe(hull.line([[-0.4685, -1.5], [-0.462, -0.85], [-0.435, -0.56], [-0.385, -0.44], [-0.30, -0.36], [-0.18, -0.28], [-0.04, -0.20], [0.10, -0.10], [0.24, 0.05], [0.36, 0.25]].map(([z, a]) => [z, s > 0 ? a : Math.PI - a]), 0.0006), 0.0019, GLOW, 48, 5);
    k.pipe(hull.line([[0.052, up - s * 0.02], [0.12, up - s * 0.30], [0.20, up - s * 0.42], [0.29, up - s * 0.36], [0.375, up - s * 0.22]], 0.0006), 0.0014, GLOW, 24, 5);
    // An arm grows out of the hull and swells into a small drop
    k.add(limb([[s * 0.085, -0.012, 0.085, 0.250, 0.040], [s * 0.130, -0.010, 0.115, 0.170, 0.020], [s * 0.190, -0.002, 0.160, 0.115, 0.0115], [s * 0.250, 0.006, 0.200, 0.110, 0.012], [s * 0.292, 0.010, 0.222, 0.150, 0.024]], 16, 16), PEARL);
    const D = curve([[0.085, 0.0015, 0.0015, 0.012, 2], [0.092, 0.016, 0.015, 0.012, 2], [0.115, 0.031, 0.030, 0.012, 2], [0.155, 0.043, 0.041, 0.012, 2], [0.205, 0.045, 0.043, 0.012, 2], [0.270, 0.036, 0.035, 0.012, 2], [0.330, 0.026, 0.026, 0.012, 2], [0.366, 0.0225, 0.0225, 0.012, 2]]), pod = skin((z) => D(z) as [number, number, number, number], 0.085, 0.366), X = s * 0.305;
    k.add(pod.body(14, 22), PEARL, [X, 0, 0]); k.add(pod.panel(0.092, 0.200, up, (t) => 0.95 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.6), 0.001, 0.002, 9, 8), GLASS, [X, 0, 0]);
    k.add(new THREE.TorusGeometry(0.0432, 0.0016, 5, 28), GLOW, [X, 0.012, 0.222]); k.pipe([[0.24, 0.35], [0.29, 0.62], [0.352, 0.80]].map(([z, a]) => { const p = pod.at(z, s > 0 ? a : Math.PI - a, 0.0005); return [p[0] + X, p[1], p[2]] as V; }), 0.0013, GLOW, 10, 5);
    k.lathe([[0.0225, 0.360], [0.0235, 0.372], [0.0215, 0.384], [0.0185, 0.382], [0.0185, 0.366]], [X, 0.012, 0], INK, 20); k.add(new THREE.CircleGeometry(0.0185, 24), ENGINE, [X, 0.012, 0.374]);
    // A keel fin under every drop
    k.add(limb([[X, -0.020, 0.245, 0.120, 0.010], [X + s * 0.010, -0.046, 0.275, 0.072, 0.0055], [X + s * 0.024, -0.078, 0.318, 0.030, 0.0025]], 7, 10), { ...PEARL, paint: 2 });
  });
  k.lathe([[0.036, 0.395], [0.0385, 0.408], [0.037, 0.424], [0.032, 0.430], [0.030, 0.424], [0.030, 0.400]], [0, -0.006, 0], INK, 34); k.add(new THREE.CircleGeometry(0.030, 30), ENGINE, [0, -0.006, 0.412]); k.add(new THREE.TorusGeometry(0.0385, 0.0014, 5, 32), GLOW, [0, -0.006, 0.400]);
  k.bead(0.011, [0, -0.128, -0.20], INK, [1, 0.45, 1]); k.bead(0.006, [0, -0.1315, -0.20], GLASS, [1, 0.5, 1]);
  lights(k, 0.331, -0.080, 0.322, 0.004); k.bead(0.0038, [0, 0.088, 0.062], STROBE);
  return k.done([[0, -0.006, 0.420, 0.029], [0.305, 0.012, 0.380, 0.018], [-0.305, 0.012, 0.380, 0.018]], [[0.150, -0.040, -0.30], [0.351, 0.012, 0.19]], {
    beam: [0, -0.137, -0.20],
    spots: [{ at: [0, 0.037, 0.262], out: [0, 1, 0.15], size: 0.036 }, { at: [0, -0.113, -0.10], out: [0, -1, 0], size: 0.045 }, { at: [0.144, 0.031, -0.03], out: [0.92, 0.4, 0], size: 0.045 }, { at: [-0.144, 0.031, -0.03], out: [-0.92, 0.4, 0], size: 0.045 }],
  }, { top: [0, 0.062, 0.150, 0.046, 1.6], side: [0.172, 0.002, -0.200, 0.034] });
}
