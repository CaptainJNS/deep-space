import * as THREE from 'three';
import { loft, type Mat, type V } from '../../render/kit';
import type { Build, Forge } from './forge';
import { COAL, FLAME_CIVIL, FOIL, GLASS, GREY, HAZARD, L_AMBER, L_GREEN, L_RED, L_WARM, L_WHITE, light, nozzle, PALE, PANEL, paintOf, PARK, ribs, rooms, STEEL, WHITE } from './paints';
import { CARGO, tank } from './stations';

const tau = Math.PI * 2;
/** A bell with fire in it. */
export function thruster(k: Forge, x: number, y: number, z: number, r: number, l: number, shell: Mat, flame: V) {
  k.move(x, y, z, () => { k.lathe([[r * 0.5, 0], [r * 0.80, l * 0.35], [r, l], [r * 0.92, l], [r * 0.72, l * 0.35], [r * 0.5, l * 0.1]], shell, 20, true); k.add(new THREE.CircleGeometry(r * 0.76, k.n(20)), nozzle(flame), [0, 0, l * 0.45]); });
  k.engine(x, y, z + l * 0.6, r * 0.85);
}
/** Part of a rounded hull between two angles, so that a deck of windows can run along its side. Sections: z, half width, half height, y. */
export function strip(k: Forge, sec: [number, number, number, number][], a0: number, a1: number, m: Mat, out = 1, e = 2.4, nu = 10) {
  const nv = (sec.length - 1) * 3;
  return k.surf((u, v) => { const q = v * (sec.length - 1), i = Math.min(sec.length - 2, Math.floor(q)), t = q - i, s = t * t * (3 - 2 * t), L = (j: number) => sec[i][j] + (sec[i + 1][j] - sec[i][j]) * (j ? s : t), a = a0 + (a1 - a0) * u, c = Math.cos(a), d = Math.sin(a); return [Math.sign(c) * Math.pow(Math.abs(c), 2 / e) * L(1) * out, L(3) + Math.sign(d) * Math.pow(Math.abs(d), 2 / e) * L(2) * out, L(0)]; }, nu, nv, m, false);
}

/** 30 m: a rounded body, a wide windscreen, two engines on the shoulders. */
export const shuttle = (paint: Mat): Build => function* (k) {
  k.add(loft([[-0.5, 0.03, 0.018, -0.030, 2], [-0.46, 0.075, 0.045, -0.024, 2.3], [-0.36, 0.122, 0.082, -0.006, 2.7], [-0.18, 0.150, 0.108, 0.008, 3.2], [0.20, 0.156, 0.112, 0.010, 3.4], [0.36, 0.145, 0.104, 0.012, 3.2], [0.42, 0.110, 0.080, 0.012, 3]], k.n(36)), WHITE);
  k.add(loft([[-0.47, 0.055, 0.030, -0.045, 2.2], [-0.34, 0.118, 0.055, -0.040, 2.6], [0.0, 0.158, 0.075, -0.034, 3.4], [0.34, 0.146, 0.070, -0.030, 3.2], [0.40, 0.10, 0.05, -0.028, 3]], k.n(30)), COAL); yield;
  k.add(loft([[-0.425, 0.050, 0.010, 0.040, 2], [-0.375, 0.088, 0.040, 0.052, 2.4], [-0.30, 0.104, 0.050, 0.068, 2.6], [-0.235, 0.090, 0.030, 0.092, 2.6]], k.n(28)), GLASS); k.box(0.006, 0.05, 0.13, [0, 0.082, -0.33], WHITE);
  k.both((s) => {
    k.box(0.005, 0.026, 0.52, [s * 0.1555, 0.040, 0.08], paint); for (let i = 0; i < 6; i++) k.box(0.006, 0.026, 0.034, [s * 0.1550, 0.040, -0.12 + i * 0.062], i % 3 === 1 ? GLASS : light(L_WARM));
    k.lathe([[0.001, 0.02], [0.03, 0.03], [0.052, 0.07], [0.056, 0.16], [0.056, 0.36], [0.046, 0.42]], paint, 20, true); for (const g of k.parts.slice(-1)) g.translate(s * 0.150, 0.098, 0); thruster(k, s * 0.150, 0.098, 0.405, 0.044, 0.085, STEEL, FLAME_CIVIL);
    k.slab([[s * 0.150, 0.14, 0.20], [s * 0.176, 0.245, 0.36], [s * 0.176, 0.245, 0.43], [s * 0.150, 0.14, 0.41]], 0.010, WHITE); k.slab([[s * 0.150, -0.03, 0.02], [s * 0.255, -0.055, 0.24], [s * 0.255, -0.055, 0.33], [s * 0.150, -0.03, 0.34]], 0.012, WHITE); k.lamp([s * 0.258, -0.055, 0.29], s > 0 ? L_GREEN : L_RED, 0.007);
    k.cyl(0.012, 0.012, 0.03, [s * 0.10, -0.108, 0.12], GREY, 'y', 8); k.box(0.020, 0.010, 0.16, [s * 0.10, -0.122, 0.12], STEEL);
  }); yield;
  k.box(0.10, 0.012, 0.30, [0, 0.121, 0.08], PALE, 0.004); k.box(0.07, 0.016, 0.10, [0, 0.126, 0.12], GREY, 0.004); k.box(0.12, 0.09, 0.006, [0, 0.0, 0.423], GREY); k.lamp([0, 0.140, 0.02], L_WHITE, 0.006, 1);
};
/** 250 m: a cabin, a beam with cargo, engines. What it carries differs. */
export const hauler = (load: 0 | 1 | 2, paint: Mat): Build => function* (k) {
  const win = rooms([0.44, 0.44, 0.43]);
  k.hull([[-1, -0.6], [-0.7, -1], [0.7, -1], [1, -0.6], [1, 0.5], [0.6, 1], [-0.6, 1], [-1, 0.5]], [[-0.5, 0.045, 0.035, -0.02], [-0.47, 0.075, 0.062, -0.006], [-0.40, 0.080, 0.075], [-0.355, 0.080, 0.075], [-0.345, 0.055, 0.055]], paint); k.box(0.115, 0.020, 0.02, [0, 0.030, -0.474], GLASS); k.box(0.166, 0.030, 0.080, [0, 0.020, -0.40], win); k.box(0.07, 0.03, 0.045, [0.015, 0.088, -0.385], win, 0.004); k.box(0.05, 0.007, 0.004, [0.015, 0.094, -0.409], light(L_WARM)); k.strut([0.03, 0.10, -0.37], [0.03, 0.165, -0.37], 0.0018, STEEL); k.lamp([0.03, 0.168, -0.37], L_RED, 0.004, 1); k.dish(0.022, [-0.03, 0.115, -0.375], [-0.5, 0.3], WHITE); yield;
  k.truss(-0.345, 0.32, 0.017, 18, STEEL, 0.0022); k.box(0.012, 0.012, 0.66, [0, 0, -0.01], GREY); yield;
  if (load === 0) { for (let i = 0; i < 5; i++) { for (const sx of [-1, 1]) for (const sy of [-1, 1]) if (k.r.chance(0.93)) { const c = k.r.pick(CARGO); k.box(0.068, 0.068, 0.118, [sx * 0.057, sy * 0.057, -0.27 + i * 0.125], ribs(c, 0.35)); for (const q of [-1, 1]) k.box(0.070, 0.070, 0.005, [sx * 0.057, sy * 0.057, -0.27 + i * 0.125 + q * 0.057], paintOf([c[0] * 0.6, c[1] * 0.6, c[2] * 0.6])); } k.box(0.195, 0.008, 0.005, [0, 0, -0.207 + i * 0.125], GREY); k.box(0.008, 0.195, 0.005, [0, 0, -0.207 + i * 0.125], GREY); if (i % 2) yield; } }
  else if (load === 1) for (let i = 0; i < 4; i++) { const z = -0.255 + i * 0.158; k.ball(0.092, [0, 0, z], i % 2 ? WHITE : FOIL, [1, 1, 0.82], 28); k.lathe([[0.0925, z - 0.007], [0.098, z - 0.007], [0.098, z + 0.007], [0.0925, z + 0.007]], paint, 32); for (let j = 0; j < 4; j++) { const a = Math.PI / 4 + (j * Math.PI) / 2; k.strut([0.098 * Math.cos(a), 0.098 * Math.sin(a), z - 0.075], [0.098 * Math.cos(a), 0.098 * Math.sin(a), z + 0.078], 0.003, STEEL); } k.lamp([0, 0.100, z], L_AMBER, 0.0035); yield; }
  else { for (let i = 0; i < 3; i++) { const z = -0.24 + i * 0.205; k.hull([[-1, 1], [-1, 0.1], [-0.45, -1], [0.45, -1], [1, 0.1], [1, 1]], [[z - 0.095, 0.095, 0.080], [z - 0.085, 0.105, 0.088], [z + 0.085, 0.105, 0.088], [z + 0.095, 0.095, 0.080]], i % 2 ? PALE : paint); k.box(0.17, 0.010, 0.15, [0, 0.091, z], GREY); for (let j = 0; j < 4; j++) k.box(0.176, 0.016, 0.008, [0, 0.093, z - 0.055 + j * 0.037], HAZARD); } yield; }
  // Engine block with tanks in its sides
  k.box(0.150, 0.120, 0.105, [0, 0, 0.365], GREY, 0.012); k.box(0.110, 0.140, 0.07, [0, 0, 0.36], paint, 0.008); k.both((s) => { tank(k, 0.034, 0.15, [s * 0.098, 0, 0.345], WHITE); k.box(0.012, 0.09, 0.012, [s * 0.075, 0, 0.30], STEEL); k.lamp([s * 0.135, 0, 0.345], s > 0 ? L_GREEN : L_RED, 0.004); }); k.clutter(0.10, 0.08, 8, [0.004, 0.02], [0.012, 0.03], [GREY, PALE]); for (const g of k.parts.slice(-1)) void g;
  for (const x of [-1, 1]) for (const y of [-1, 1]) thruster(k, x * 0.040, y * 0.034, 0.415, 0.029, 0.075, { ...STEEL, c: [0.22, 0.21, 0.21] }, FLAME_CIVIL);
};
/** 350 m: a long white hull with decks of windows along both sides and a garden under glass. */
export const liner = (belly: Mat, trim: Mat): Build => function* (k) {
  const S: [number, number, number, number][] = [[-0.5, 0.002, 0.002, -0.012], [-0.47, 0.018, 0.012, -0.010], [-0.38, 0.046, 0.033, -0.004], [-0.22, 0.070, 0.050, 0], [0.0, 0.078, 0.057, 0.002], [0.22, 0.072, 0.054, 0.003], [0.36, 0.054, 0.045, 0.004], [0.44, 0.040, 0.036, 0.005]], win = rooms([0.52, 0.52, 0.51]);
  for (const [a, b, m] of [[0.42, Math.PI - 0.42, WHITE], [Math.PI + 0.62, tau - 0.62, belly]] as [number, number, Mat][]) strip(k, S, a, b, m, 1, 2.4, 14); yield;
  k.both((s) => { const f = (x: number) => (s > 0 ? x : Math.PI - x); strip(k, S, f(0.42), f(0.10), win, 1, 2.4, 5); strip(k, S, f(0.10), f(-0.04), trim, 1.012, 2.4, 2); strip(k, S, f(-0.04), f(-0.62), win, 1, 2.4, 6); }); yield;
  // Upper decks step back from the nose
  const D = (z0: number, z1: number, w: number, y: number, h: number, m: Mat) => { k.hull([[-1, 0], [1, 0], [0.86, 1], [-0.86, 1]], [[z0, w * 0.35, h * 0.4, y], [z0 + 0.05, w * 0.86, h, y], [(z0 + z1) / 2, w, h, y], [z1 - 0.02, w * 0.8, h, y], [z1, w * 0.7, h * 0.5, y]], m); };
  D(-0.30, 0.30, 0.050, 0.046, 0.022, win); D(-0.24, 0.20, 0.036, 0.066, 0.016, win); D(-0.20, 0.06, 0.024, 0.081, 0.011, WHITE); k.add(loft([[-0.14, 0.004, 0.003, 0.090, 2], [-0.10, 0.018, 0.013, 0.090, 2.2], [0.0, 0.020, 0.015, 0.090, 2.2], [0.05, 0.004, 0.003, 0.090, 2]], k.n(20)), PARK); k.box(0.030, 0.006, 0.010, [0, 0.087, -0.205], light(L_WARM)); yield;
  k.both((s) => {
    k.slab([[s * 0.060, 0.010, 0.12], [s * 0.185, 0.050, 0.30], [s * 0.185, 0.050, 0.37], [s * 0.048, 0.010, 0.33]], 0.009, WHITE); k.slab([[s * 0.09, 0.0225, 0.155], [s * 0.185, 0.0525, 0.292], [s * 0.185, 0.0525, 0.306], [s * 0.09, 0.0225, 0.180]], 0.011, trim);
    k.move(s * 0.190, 0.052, 0.33, () => { k.lathe([[0.001, -0.135], [0.012, -0.12], [0.022, -0.08], [0.025, 0.0], [0.024, 0.08], [0.021, 0.10]], WHITE, 20, true); k.lathe([[0.0252, -0.05], [0.0262, -0.05], [0.0262, -0.035], [0.0252, -0.035]], trim, 20); }); thruster(k, s * 0.190, 0.052, 0.425, 0.0205, 0.045, STEEL, FLAME_CIVIL); k.lamp([s * 0.216, 0.052, 0.33], s > 0 ? L_GREEN : L_RED, 0.003);
  });
  thruster(k, 0, 0.005, 0.44, 0.030, 0.055, STEEL, FLAME_CIVIL); k.slab([[0, 0.06, 0.26], [0, 0.135, 0.40], [0, 0.135, 0.445], [0, 0.04, 0.42]], 0.008, WHITE); k.lamp([0, 0.138, 0.42], L_RED, 0.003, 1); for (let i = 0; i < 5; i++) k.lamp([0, -0.056, -0.25 + i * 0.13], L_WHITE, 0.002);
};
/** 6 m: a box with claws that carries one container corner at a time. */
export const drone: Build = function* (k) {
  const Y = paintOf([0.62, 0.40, 0.05], 0.3); k.box(0.34, 0.24, 0.42, [0, 0, 0.02], Y, 0.05); k.box(0.36, 0.10, 0.20, [0, 0, 0.05], COAL, 0.02); k.box(0.22, 0.26, 0.10, [0, 0, 0.18], PALE, 0.02); k.cyl(0.075, 0.075, 0.05, [0, 0.02, -0.20], COAL, 'z', 16); k.add(new THREE.CircleGeometry(0.05, k.n(16)), light([0.7, 0.9, 1]), [0, 0.02, -0.227]); k.box(0.20, 0.022, 0.02, [0, 0.095, -0.19], light(L_WARM)); yield;
  k.both((s) => {
    k.strut([s * 0.13, -0.06, -0.14], [s * 0.24, -0.10, -0.32], 0.024, STEEL, 8); k.strut([s * 0.24, -0.10, -0.32], [s * 0.15, -0.10, -0.50], 0.020, STEEL, 8); k.ball(0.034, [s * 0.24, -0.10, -0.32], COAL, [1, 1, 1], 10); k.box(0.05, 0.10, 0.05, [s * 0.145, -0.10, -0.49], HAZARD);
    for (const y of [-1, 1]) { k.strut([s * 0.14, y * 0.09, 0.16], [s * 0.30, y * 0.16, 0.26], 0.018, GREY); k.cyl(0.055, 0.055, 0.12, [s * 0.32, y * 0.17, 0.28], GREY, 'z', 12); thruster(k, s * 0.32, y * 0.17, 0.33, 0.046, 0.08, STEEL, FLAME_CIVIL); }
    k.lamp([s * 0.19, 0.13, -0.06], L_AMBER, 0.022, s > 0 ? 1 : 2);
  }); k.strut([0.06, 0.12, 0.12], [0.06, 0.28, 0.16], 0.008, STEEL);
};

// ---- Cargo ----
/** 30 m: ribbed walls, doors at the back, sockets at the corners. */
export const container = (c: V, no: string): Build => function* (k) {
  const d: V = [c[0] * 0.55, c[1] * 0.55, c[2] * 0.55], dark = paintOf(d, 0.5), w = 0.36, W: Mat = { c: [0.75, 0.75, 0.72], metal: 0, rough: 0.7, plain: true };
  k.box(w, w, 0.94, [0, 0, 0], ribs(c, 0.55)); for (const x of [-1, 1]) for (const y of [-1, 1]) { k.box(0.045, 0.045, 0.96, [x * w * 0.5, y * w * 0.5, 0], dark, 0.006); for (const z of [-1, 1]) { k.box(0.062, 0.062, 0.062, [x * w * 0.5, y * w * 0.5, z * 0.468], STEEL, 0.008); k.lamp([x * (w * 0.5 + 0.034), y * (w * 0.5 + 0.034), z * 0.468], z < 0 ? L_AMBER : L_RED, 0.007, 1); } }
  yield; for (const z of [-1, 1]) { for (const q of [-1, 1]) { k.box(w, 0.04, 0.05, [0, q * w * 0.5, z * 0.465], dark); k.box(0.04, w, 0.05, [q * w * 0.5, 0, z * 0.465], dark); } }
  // Bands of warning paint, doors with bars, a number
  k.box(w + 0.012, w + 0.012, 0.055, [0, 0, -0.33], HAZARD); for (const x of [-0.11, -0.04, 0.04, 0.11]) k.strut([x, -w * 0.44, 0.482], [x, w * 0.44, 0.482], 0.007, STEEL, 6); k.box(0.012, w * 0.96, 0.012, [0, 0, 0.476], COAL); for (const s of [-1, 1]) { k.box(0.005, 0.15, 0.36, [s * (w / 2 + 0.006), 0.01, 0.10], dark); k.digits(no, [s * (w / 2 + 0.0105), 0.01, 0.10], [0, 0, -s], [0, 1, 0], 0.095, W); }
};
/** 50 m: a house for a new colony. */
export const livingModule = (band: Mat, no: string): Build => function* (k) {
  const win = rooms([0.48, 0.48, 0.47]), W: Mat = { c: [0.05, 0.06, 0.08], metal: 0, rough: 0.7, plain: true };
  k.lathe([[0.09, -0.44], [0.17, -0.42], [0.235, -0.36], [0.24, -0.30], [0.24, -0.10], [0.24, 0.10], [0.24, 0.30], [0.235, 0.36], [0.17, 0.42], [0.09, 0.44]], [WHITE, WHITE, WHITE, WHITE, win, WHITE, WHITE, WHITE, WHITE], 40); for (const z of [-0.31, -0.105, 0.105, 0.31]) k.lathe([[0.240, z - 0.010], [0.252, z - 0.010], [0.252, z + 0.010], [0.240, z + 0.010]], GREY, 40); k.lathe([[0.2405, 0.17], [0.245, 0.17], [0.245, 0.24], [0.2405, 0.24]], band, 40); yield;
  for (const s of [-1, 1]) { k.move(0, 0, s * 0.46, () => { k.lathe([[0.06, -0.035], [0.098, -0.035], [0.098, 0.035], [0.075, 0.040], [0.06, 0.035]], STEEL, 28); k.add(new THREE.CircleGeometry(0.062, k.n(24)), GREY, [0, 0, s * 0.012]); }); k.around(4, () => k.box(0.03, 0.045, 0.05, [0.100, 0, s * 0.465], HAZARD), Math.PI / 4); k.around(3, (i) => k.lamp([0.246, 0, s * 0.33], i ? L_WHITE : L_AMBER, 0.006, i ? 0 : 1), 0.4); }
  k.around(4, (i) => { k.box(0.018, 0.10, 0.50, [0.247, 0, 0], i % 2 ? GREY : PALE, 0.004); if (i % 2) k.box(0.022, 0.06, 0.12, [0.258, 0, 0.02], FOIL); }, Math.PI / 4); for (const s of [-1, 1]) k.digits(no, [s * 0.2475, 0, -0.20], [0, 0, -s], [0, 1, 0], 0.075, W); k.box(0.10, 0.05, 0.09, [0, 0.255, -0.20], PALE, 0.01); k.dish(0.05, [0, 0.30, -0.20], [-0.4, 0], WHITE);
};
/** 120 m: a piece of a station with its beams cut off. */
export const section = (kind: 0 | 1): Build => function* (k) {
  const win = rooms([0.42, 0.43, 0.44]);
  if (kind === 0) {
    k.hull([[-1, -0.7], [-0.75, -1], [0.75, -1], [1, -0.7], [1, 0.7], [0.75, 1], [-0.75, 1], [-1, 0.7]], [[-0.32, 0.20, 0.13], [-0.30, 0.22, 0.15], [0.30, 0.22, 0.15], [0.32, 0.20, 0.13]], win); for (const z of [-0.30, -0.10, 0.10, 0.30]) k.hull([[-1, -0.7], [-0.75, -1], [0.75, -1], [1, -0.7], [1, 0.7], [0.75, 1], [-0.75, 1], [-1, 0.7]], [[z - 0.014, 0.23, 0.16], [z + 0.014, 0.23, 0.16]], WHITE); k.box(0.24, 0.02, 0.36, [0, 0.155, 0], PARK); yield;
    k.move(0, -0.15, 0, () => k.turn('z', Math.PI, () => k.clutter(0.30, 0.5, 14, [0.01, 0.04], [0.03, 0.09], [GREY, PALE, FOIL])));
  } else {
    k.cyl(0.095, 0.095, 0.50, [0, 0, 0], WHITE, 'z', 28); for (const z of [-0.24, 0, 0.24]) k.lathe([[0.095, z - 0.02], [0.110, z - 0.02], [0.110, z + 0.02], [0.095, z + 0.02]], z ? GREY : HAZARD, 28); k.both((s) => { k.strut([0, 0, 0], [s * 0.36, 0, 0], 0.016, STEEL, 8); for (let i = 0; i < 2; i++) k.solar(0.13, 0.42, [s * (0.17 + i * 0.14), 0, 0], { c: [0.02, 0.04, 0.13], metal: 0.6, rough: 0.28, em: 8, plain: true }, STEEL); }); yield;
    k.around(3, () => k.box(0.03, 0.06, 0.34, [0.105, 0, 0], PANEL), 0.5);
  }
  for (const s of [-1, 1]) { const w = kind ? 0.045 : 0.10, z = kind ? 0.25 : 0.32; for (const x of [-1, 1]) for (const y of [-1, 1]) { const e = z + 0.10 + 0.08 * k.r.f(); k.strut([x * w, y * w * 0.7, s * z], [x * w, y * w * 0.7, s * e], 0.009, STEEL, 6); k.strut([x * w, y * w * 0.7, s * z], [-x * w, y * w * 0.7, s * (z + 0.10)], 0.006, STEEL, 5); } k.box(w * 2.3, w * 1.7, 0.014, [0, 0, s * (z + 0.10)], HAZARD); k.lamp([0, w * 0.9, s * (z + 0.11)], s > 0 ? L_RED : L_AMBER, 0.007, 1); }
};
/** 120 m: a freighter that has been hit. Its lights are out, except for a few. */
export const hulk = (kind: 0 | 1): Build => function* (k) {
  const old = paintOf(kind ? [0.36, 0.34, 0.30] : [0.40, 0.17, 0.07], 1), burnt: Mat = { c: [0.022, 0.020, 0.019], metal: 0.2, rough: 0.95, wear: 0.4 }, bone = paintOf([0.24, 0.24, 0.24], 0.9, 0.5);
  k.hull([[-1, -0.6], [-0.6, -1], [0.6, -1], [1, -0.6], [1, 0.6], [0.6, 1], [-0.6, 1], [-1, 0.6]], [[-0.5, 0.07, 0.05, -0.02], [-0.45, 0.12, 0.09], [-0.26, 0.14, 0.11], [-0.20, 0.135, 0.10]], old); k.box(0.15, 0.028, 0.02, [0, 0.035, -0.47], GLASS); k.box(0.10, 0.05, 0.10, [0.02, 0.13, -0.33], old, 0.008); k.lamp([0.02, 0.17, -0.33], L_RED, 0.008, 1); yield;
  // Ribs stand where the plates are gone
  for (let i = 0; i < 8; i++) { const z = -0.17 + i * 0.062, gap = 0.5 + k.r.f() * 1.6, from = k.r.f() * tau; k.lathe([[0.105, z - 0.006], [0.125, z - 0.006], [0.125, z + 0.006], [0.105, z + 0.006], [0.105, z - 0.006]], bone, 20, false, [from, from + tau - gap]); }
  for (let i = 0; i < 4; i++) { const a = 0.6 + i * 1.6; k.strut([0.10 * Math.cos(a), 0.10 * Math.sin(a), -0.20], [0.11 * Math.cos(a + 0.1), 0.11 * Math.sin(a + 0.1), 0.30], 0.011, bone, 6); } yield;
  for (let i = 0; i < (k.fine ? 16 : 8); i++) { const a = k.r.f() * tau, z = k.r.range(-0.18, 0.24), da = k.r.range(0.25, 0.6), l = k.r.range(0.05, 0.13), r = 0.128 + k.r.f() * 0.022, lift = k.r.f() < 0.4 ? 0.05 : 0; const P = (b: number, q: number, o: number): V => [(r + o) * Math.cos(b), (r + o) * Math.sin(b), q]; k.slab([P(a, z, 0), P(a + da, z + 0.01, 0), P(a + da * 0.9, z + l, lift), P(a + 0.05, z + l * 0.8, lift * 0.6)], 0.006, k.r.chance(0.5) ? old : burnt); }
  k.cyl(0.055, 0.045, 0.34, [0.01, -0.01, 0.02], burnt, 'z', 12); k.box(0.07, 0.07, 0.10, [-0.03, 0.02, -0.05], burnt); k.ball(0.055, [0.05, -0.02, 0.14], FOIL, [1, 1, 1], 14); yield;
  k.turn('y', 0.10, () => { k.box(0.23, 0.17, 0.13, [0.02, 0, 0.36], old, 0.014); k.box(0.15, 0.20, 0.07, [0.02, 0, 0.36], bone, 0.01); for (const [x, y] of [[-0.05, 0.04], [0.08, 0.04], [-0.05, -0.045]]) { k.lathe([[0.022, 0.42], [0.042, 0.50], [0.038, 0.50], [0.018, 0.43]], burnt, 14); k.parts[k.parts.length - 1].translate(x, y, 0); } });
  for (let i = 0; i < 7; i++) k.pipe([[k.r.range(-0.08, 0.08), k.r.range(-0.08, 0.08), 0.0], [k.r.range(-0.12, 0.12), k.r.range(-0.12, 0.12), 0.1], [k.r.range(-0.2, 0.2), k.r.range(-0.2, 0.2), 0.16 + k.r.f() * 0.1]], 0.0035, COAL, 8); k.lamp([-0.10, 0.02, 0.10], L_AMBER, 0.006, 1); k.lamp([0.06, 0.05, 0.02], [1, 0.25, 0.05], 0.007);
};
/** 4 m: a box in a frame with a tag that shines. */
export const crate = (c: V, tag: V): Build => function* (k) {
  const body = paintOf(c, 0.45), frame = paintOf([0.10, 0.105, 0.11], 0.3, 0.6); k.box(0.76, 0.62, 0.88, [0, 0, 0], body, 0.03); for (const x of [-1, 1]) for (const y of [-1, 1]) { k.box(0.10, 0.10, 0.98, [x * 0.38, y * 0.31, 0], frame, 0.02); k.box(0.86, 0.09, 0.09, [0, y * 0.31, x * 0.44], frame, 0.02); k.box(0.09, 0.70, 0.09, [x * 0.38, 0, y * 0.44], frame, 0.02); } yield;
  for (const s of [-1, 1]) { k.box(0.02, 0.16, 0.34, [s * 0.39, 0.02, 0], light(tag)); k.box(0.022, 0.07, 0.5, [s * 0.39, -0.16, 0], HAZARD); k.box(0.26, 0.10, 0.03, [0, 0.05, s * 0.45], STEEL); } k.box(0.34, 0.03, 0.34, [0, 0.32, 0], frame, 0.01); k.box(0.18, 0.04, 0.18, [0, 0.33, 0], light(tag)); k.lamps.push({ at: [0, 0.36, 0], c: tag, r: 0.05, blink: 0, spin: 0 });
};
/** 8 m: torn plates and a piece of a frame. Every seed is another heap. */
export const scrap = (n: number): Build => function* (k) {
  const { r } = k, P = [paintOf([0.40, 0.40, 0.38], 1), paintOf([0.34, 0.14, 0.05], 1), paintOf([0.08, 0.085, 0.09], 0.8, 0.6), paintOf([0.10, 0.16, 0.22], 1)], j = (a: number) => r.range(-a, a);
  for (let i = 0; i < 4 + n; i++) { const c: V = [j(0.15), j(0.12), j(0.22)], a: V = [r.range(0.12, 0.28), j(0.15), j(0.2)], b: V = [j(0.12), r.range(0.06, 0.2), r.range(0.10, 0.28)], q = (u: number, v: number, w: number): V => [c[0] + a[0] * u + b[0] * v, c[1] + a[1] * u + b[1] * v, c[2] + a[2] * u + b[2] * v + w]; k.slab([q(-1, -0.8, 0), q(0.2, -1, 0), q(1, -0.3, 0), q(0.7, 0.9, 0), q(-0.5, 0.7, 0)], r.range(0.015, 0.04), r.pick(P)); }
  yield; for (let i = 0; i < 4; i++) k.strut([j(0.2), j(0.2), -0.42 + j(0.08)], [j(0.2), j(0.2), 0.42 + j(0.08)], r.range(0.012, 0.03), STEEL, 6); k.cyl(0.10, 0.10, 0.3, [j(0.1), j(0.1), j(0.1)], P[2], 'x', 12); k.pipe([[j(0.2), j(0.2), -0.35], [j(0.3), j(0.3), 0], [j(0.2), j(0.3), 0.35]], 0.018, P[2], 10); k.lamp([j(0.15), 0.16, j(0.2)], L_AMBER, 0.022, 1);
};
export const missile: Build = function* (k) {
  const W = paintOf([0.60, 0.61, 0.62]), R = paintOf([0.55, 0.05, 0.03]); k.lathe([[0.001, -0.5], [0.022, -0.46], [0.036, -0.40], [0.042, -0.33]], R, 18, true); k.lathe([[0.042, -0.33], [0.042, 0.10], [0.046, 0.12], [0.046, 0.42], [0.034, 0.45]], [W, GREY, W, GREY], 18); k.lathe([[0.0425, -0.20], [0.0435, -0.20], [0.0435, -0.17], [0.0425, -0.17]], R, 18); yield;
  k.around(4, () => { k.slab([[0.044, 0, 0.24], [0.125, 0, 0.36], [0.125, 0, 0.43], [0.044, 0, 0.43]], 0.007, GREY); k.slab([[0.042, 0, -0.16], [0.078, 0, -0.10], [0.078, 0, -0.07], [0.042, 0, -0.06]], 0.005, GREY); }, Math.PI / 4); thruster(k, 0, 0, 0.44, 0.032, 0.06, STEEL, [1, 0.78, 0.5]);
};
export const torpedo: Build = function* (k) {
  const D = paintOf([0.06, 0.075, 0.10], 0, 0.4), Y = paintOf([0.70, 0.45, 0.03]); k.lathe([[0.001, -0.5], [0.05, -0.485], [0.080, -0.44], [0.090, -0.38]], Y, 24, true); k.lathe([[0.090, -0.38], [0.090, -0.35], [0.096, -0.34], [0.096, 0.10], [0.088, 0.12], [0.088, 0.36], [0.066, 0.42]], [COAL, COAL, D, COAL, D, GREY], 24); for (const z of [-0.26, -0.22, 0.04]) k.lathe([[0.0965, z], [0.0985, z], [0.0985, z + 0.018], [0.0965, z + 0.018]], z > 0 ? light([0.5, 0.76, 1]) : Y, 24); yield;
  k.around(6, () => k.slab([[0.088, 0, 0.18], [0.150, 0, 0.28], [0.150, 0, 0.42], [0.088, 0, 0.36]], 0.010, D)); k.lathe([[0.146, 0.33], [0.156, 0.33], [0.156, 0.41], [0.146, 0.41], [0.146, 0.33]], GREY, 24); thruster(k, 0, 0, 0.40, 0.056, 0.10, STEEL, [0.5, 0.76, 1]);
};
/** 8 m: it falls with its heat shield forward, along -Z. */
export const capsule: Build = function* (k) {
  const char = paintOf([0.10, 0.065, 0.045], 0.8, 0, 0.9), win = rooms([0.5, 0.5, 0.49]); k.lathe([[0.001, -0.5], [0.16, -0.488], [0.29, -0.455], [0.37, -0.41], [0.395, -0.38]], char, 32, true); k.lathe([[0.395, -0.38], [0.385, -0.335], [0.355, -0.32], [0.215, 0.22], [0.17, 0.30]], [HAZARD, GREY, WHITE, WHITE], 32); k.lathe([[0.318, -0.17], [0.322, -0.17], [0.306, -0.11], [0.302, -0.11]], paintOf([0.62, 0.20, 0.04]), 32); void win; yield;
  k.around(6, (i) => { k.move(0.268, 0, 0.02, () => k.turn('y', -0.253, () => { k.box(0.02, 0.10, 0.11, [0, 0, 0], GREY, 0.008); k.box(0.022, 0.07, 0.08, [0.002, 0, 0], i % 2 ? light(L_WARM) : GLASS); })); k.box(0.05, 0.04, 0.10, [0.345, 0, -0.28], COAL, 0.01); }, 0.3); k.lathe([[0.17, 0.30], [0.155, 0.31], [0.150, 0.43], [0.11, 0.47], [0.001, 0.48]], [GREY, FOIL, FOIL, GREY], 24); k.around(3, () => { k.strut([0.15, 0, 0.42], [0.06, 0, 0.50], 0.010, STEEL); k.lamp([0.225, 0, 0.215], L_RED, 0.013, 1); }, 0.6);
};
