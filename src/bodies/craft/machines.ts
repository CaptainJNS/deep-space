import * as THREE from 'three';
import type { Mat, V } from '../../render/kit';
import type { Build, Forge } from './forge';
import { FLAME_COLD, L_CYAN, light, nozzle, seam } from './paints';

// Nobody lives here: no windows, no bolts, no dirt. Only matt white, matt black and thin cold light.
const IVORY: Mat = { c: [0.50, 0.52, 0.55], metal: 0, rough: 0.8, plain: true }, VOID: Mat = { c: [0.020, 0.022, 0.027], metal: 0.1, rough: 0.6, plain: true }, SLATE: Mat = { c: [0.075, 0.08, 0.09], metal: 0.1, rough: 0.75, plain: true }, LINE = seam(L_CYAN), EYE = light([0.35, 0.95, 1]), tau = Math.PI * 2;
const poly = (n: number, turn = 0): [number, number][] => Array.from({ length: n }, (_, i) => [Math.cos(turn + (i / n) * tau), Math.sin(turn + (i / n) * tau)]);
/** A slit in the tail instead of nozzles. */
const vent = (k: Forge, x: number, y: number, z: number, r: number) => { k.add(new THREE.CircleGeometry(r, 6), nozzle(FLAME_COLD), [x, y, z]); k.engine(x, y, z, r * 0.8); };
/** A ring with a square section and a line of light along its inner side. */
const hoop = (k: Forge, r: number, z: number, w: number, d: number, seg: number, m = IVORY) => { k.turned([[r - w, z - d], [r, z - d], [r, z + d], [r - w, z + d], [r - w, z - d]], [m, VOID, m, VOID], seg); k.turned([[r - w - 0.0015, z - d * 0.22], [r - w - 0.0015, z + d * 0.22]], LINE, seg); };

/** Two blades around a line of light. */
export const shard: Build = function* (k) {
  const T: [number, number][] = [[-1, 0], [0, -0.18], [1, 0], [0, 1]];
  k.hull(T, [[-0.5, 0.002, 0.003, 0.006], [-0.05, 0.085, 0.052, 0.006], [0.18, 0.125, 0.075, 0.006], [0.46, 0.030, 0.026, 0.006]], IVORY); k.hull(T.map(([x, y]): [number, number] => [x, -y]), [[-0.42, 0.002, 0.003, -0.008], [0.0, 0.080, 0.050, -0.008], [0.20, 0.118, 0.070, -0.008], [0.50, 0.026, 0.022, -0.008]], VOID); k.hull(poly(4), [[-0.44, 0.003, 0.004], [0.17, 0.117, 0.0052], [0.45, 0.026, 0.004]], LINE); yield;
  k.both((s) => { k.hull([[-1, -1], [1, -1], [1, 1], [-1, 1]], [[-0.36, 0.001, 0.004], [-0.10, 0.007, 0.034], [0.30, 0.007, 0.050], [0.50, 0.001, 0.010]], IVORY); k.parts[k.parts.length - 1].translate(s * 0.185, 0, 0); k.box(0.0145, 0.004, 0.30, [s * 0.185, 0, 0.12], LINE); k.lamp([s * 0.185, 0, -0.365], L_CYAN, 0.005); }); vent(k, 0, 0, 0.47, 0.020); k.lamp([0, 0.0, -0.46], L_CYAN, 0.006);
};
/** A black needle inside a white ring that touches nothing. */
export const needle: Build = function* (k) {
  k.hull(poly(3, Math.PI / 2), [[-0.5, 0.002, 0.002], [0.02, 0.058, 0.058], [0.30, 0.066, 0.066], [0.44, 0.030, 0.030]], SLATE); k.around(3, () => k.box(0.004, 0.0035, 0.70, [0.034, 0, -0.02], LINE), Math.PI / 6 + Math.PI); yield;
  k.spin(1, () => { hoop(k, 0.195, 0.12, 0.030, 0.050, 6); }); k.around(3, () => { k.hull([[-1, 0], [0, -1], [1, 0], [0, 1]], [[-0.24, 0.001, 0.001], [0.12, 0.016, 0.009], [0.40, 0.001, 0.001]], IVORY); k.parts[k.parts.length - 1].translate(0.115, 0, 0); }, Math.PI / 2); vent(k, 0, 0, 0.445, 0.022); k.lamp([0, 0, -0.49], L_CYAN, 0.006);
};
/** Three columns around a core, bound by rings. */
export const triad: Build = function* (k) {
  k.around(3, (i) => { k.move(0.125, 0, 0, () => { k.hull(poly(6), [[-0.5, 0.012, 0.012], [-0.42, 0.074, 0.074], [0.36, 0.074, 0.074], [0.44, 0.045, 0.045]], i ? IVORY : VOID); k.turned([[0.0755, -0.02], [0.0765, -0.02], [0.0765, -0.010], [0.0755, -0.010]], LINE, 6); vent(k, 0, 0, 0.442, 0.032); k.lamp([0, 0, -0.50], L_CYAN, 0.005); }); }, Math.PI / 2); yield;
  k.cyl(0.026, 0.026, 0.86, [0, 0, 0], LINE, 'z', 6); for (const z of [-0.24, 0.0, 0.24]) hoop(k, z ? 0.225 : 0.255, z, 0.024, 0.020, 48, z ? SLATE : IVORY); yield;
  k.around(3, () => { k.hull([[-1, 0], [0, -1], [1, 0], [0, 1]], [[-0.40, 0.001, 0.001], [-0.10, 0.012, 0.026], [0.22, 0.012, 0.026], [0.36, 0.001, 0.001]], IVORY); k.parts[k.parts.length - 1].translate(0.300, 0, 0); k.lamp([0.300, 0, -0.41], L_CYAN, 0.0045); }, -Math.PI / 2);
};
/** A black slab with a white frame around it. */
export const slab: Build = function* (k) {
  k.box(0.085, 0.30, 0.86, [0, 0, 0], VOID, 0.004); for (const y of [-0.075, 0.075]) k.box(0.0875, 0.004, 0.80, [0, y, 0], LINE); k.box(0.012, 0.22, 0.012, [0, 0, -0.432], EYE); yield;
  for (const [z, s] of [[-0.20, 0.23], [0.06, 0.27], [0.32, 0.23]]) { const w = 0.030; for (const q of [-1, 1]) { k.box(s * 2, w, 0.055, [0, q * (s - w / 2), z], IVORY, 0.003); k.box(w, s * 2 - w * 2, 0.055, [q * (s - w / 2), 0, z], IVORY, 0.003); k.box(s * 1.5, 0.002, 0.007, [0, q * (s - w - 0.001), z], LINE); k.lamp([q * s, q * s, z], L_CYAN, 0.004); } } for (const y of [-0.09, 0, 0.09]) vent(k, 0, y, 0.4335, 0.026);
};
/** An eye in a cube in a ring. */
export const watcher: Build = function* (k) {
  k.box(0.34, 0.34, 0.34, [0, 0, 0.05], VOID, 0.012); for (const s of [-1, 1]) { k.box(0.345, 0.006, 0.26, [0, s * 0.10, 0.05], LINE); k.box(0.02, 0.24, 0.24, [s * 0.182, 0, 0.05], IVORY, 0.004); k.box(0.24, 0.02, 0.24, [0, s * 0.182, 0.05], IVORY, 0.004); } yield;
  k.turned([[0.075, -0.125], [0.105, -0.125], [0.105, -0.17], [0.075, -0.17], [0.075, -0.125]], IVORY, 32); k.add(new THREE.CircleGeometry(0.074, 32), EYE, [0, 0, -0.140]); k.turned([[0.020, -0.14], [0.026, -0.14], [0.026, -0.5], [0.020, -0.5]], IVORY, 6); k.cyl(0.012, 0.012, 0.34, [0, 0, -0.335], LINE, 'z', 6); k.lamp([0, 0, -0.505], L_CYAN, 0.012);
  hoop(k, 0.46, 0.05, 0.045, 0.040, 48); k.around(4, () => { k.box(0.10, 0.014, 0.014, [0.355, 0, 0.05], SLATE); k.lamp([0.47, 0, 0.05], L_CYAN, 0.008); }, Math.PI / 4); vent(k, 0, 0, 0.222, 0.06);
};
/** The mind of the formation: a bright core that all rings turn around. */
export const mind: Build = function* (k) {
  k.add(new THREE.IcosahedronGeometry(0.115, 1), { ...EYE, c: [0.30, 1.0, 1.25] as V }); k.lamps.push({ at: [0, 0, 0], c: [0.12, 0.85, 1], r: 0.13, blink: 0, spin: 0 }, { at: [0, 0, 0], c: [0.4, 0.95, 1], r: 0.05, blink: 0, spin: 0 }); k.add(new THREE.IcosahedronGeometry(0.150, 0), VOID); for (const g of k.parts.slice(-1)) { const p = g.getAttribute('position'); for (let i = 0; i < p.count; i += 3) { const c = [0, 1, 2].map((j) => (p.array[i * 3 + j] + p.array[i * 3 + 3 + j] + p.array[i * 3 + 6 + j]) / 3); for (let q = i; q < i + 3; q++) p.setXYZ(q, c[0] + (p.getX(q) - c[0]) * 0.66, c[1] + (p.getY(q) - c[1]) * 0.66, c[2] + (p.getZ(q) - c[2]) * 0.66); } } yield;
  k.spin(1, () => { hoop(k, 0.260, 0, 0.026, 0.022, 48); k.around(3, () => k.lamp([0.262, 0, 0], L_CYAN, 0.006)); }); k.turn('x', Math.PI / 2, () => hoop(k, 0.330, 0, 0.022, 0.018, 60, VOID)); k.turn('y', Math.PI / 2, () => hoop(k, 0.400, 0, 0.026, 0.022, 60)); yield;
  k.around(6, (i) => k.turn('y', 0, () => { k.hull([[-1, 0], [0, -1], [1, 0], [0, 1]], [[-0.10, 0.001, 0.001], [0, 0.022, 0.022], [0.10, 0.001, 0.001]], i % 2 ? VOID : IVORY); k.parts[k.parts.length - 1].translate(0.455, 0, 0); k.lamp([0.480, 0, 0], L_CYAN, 0.005, i % 2); }), Math.PI / 6); for (const s of [-1, 1]) { k.hull(poly(4), [[s * 0.20, 0.034, 0.034], [s * 0.42, 0.018, 0.018], [s * 0.5, 0.001, 0.001]], IVORY); k.cyl(0.006, 0.006, 0.20, [0, 0, s * 0.20], LINE, 'z', 6); k.lamp([0, 0, s * 0.5], L_CYAN, 0.006); }
};
/** 1.5 km: a black column with white rings; hundreds of equal plates hang around it in rows. */
export const lattice: Build = function* (k) {
  k.hull(poly(6), [[-0.5, 0.020, 0.020], [-0.42, 0.085, 0.085], [0.40, 0.085, 0.085], [0.5, 0.030, 0.030]], VOID); k.around(6, () => k.box(0.0025, 0.0035, 0.80, [0.0742, 0, 0], LINE), Math.PI / 6); for (const z of [-0.30, -0.10, 0.10, 0.30]) k.turned([[0.0852, z - 0.003], [0.0870, z - 0.003], [0.0870, z + 0.003], [0.0852, z + 0.003]], LINE, 6); yield;
  hoop(k, 0.40, -0.02, 0.040, 0.030, 6); hoop(k, 0.27, -0.24, 0.026, 0.022, 6, SLATE); hoop(k, 0.27, 0.20, 0.026, 0.022, 6, SLATE); k.around(6, () => { k.box(0.285, 0.010, 0.010, [0.225, 0, -0.02], IVORY); k.box(0.17, 0.007, 0.007, [0.165, 0, -0.24], VOID); k.box(0.17, 0.007, 0.007, [0.165, 0, 0.20], VOID); k.lamp([0.402, 0, -0.02], L_CYAN, 0.0045); k.lamp([0.272, 0, -0.24], L_CYAN, 0.0030); k.lamp([0.272, 0, 0.20], L_CYAN, 0.0030); }); yield;
  for (const [z, r] of [[-0.13, 0.20], [0.09, 0.20], [-0.02, 0.27], [0.31, 0.17], [-0.34, 0.17]]) { k.around(k.fine ? 24 : 12, (i) => { k.hull([[-1, -1], [1, -1], [1, 1], [-1, 1]], [[z - 0.040, 0.0022, 0.010], [z + 0.040, 0.0022, 0.010]], i % 4 ? IVORY : VOID); k.parts[k.parts.length - 1].translate(r, 0, 0); if (i % 4 === 0) k.box(0.0052, 0.0020, 0.066, [r, 0, z], LINE); }); yield; }
  // The gate: an open hexagon with a bright rim
  k.turned([[0.050, -0.500], [0.075, -0.500], [0.095, -0.44], [0.070, -0.44], [0.050, -0.500]], IVORY, 6); k.turned([[0.049, -0.497], [0.049, -0.47]], EYE, 6); k.around(3, () => vent(k, 0.045, 0, 0.462, 0.020));
};
