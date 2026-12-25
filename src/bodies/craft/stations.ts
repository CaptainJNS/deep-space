import type { Mat, V } from '../../render/kit';
import type { Build, Forge } from './forge';
import { CELLS, COAL, FLAME_CIVIL, FOIL, GLASS, GREY, HALL, HAZARD, L_AMBER, L_GREEN, L_RED, L_WARM, L_WHITE, light, nozzle, PALE, PANEL, paintOf, PARK, ribs, rooms, STEEL, WHITE } from './paints';

const tau = Math.PI * 2, ORANGE = paintOf([0.62, 0.20, 0.04]), BLUE = paintOf([0.05, 0.16, 0.36]), TEAL = paintOf([0.05, 0.27, 0.27]), SAND = paintOf([0.52, 0.42, 0.27]);
const CARGO: V[] = [[0.50, 0.11, 0.03], [0.05, 0.17, 0.38], [0.50, 0.34, 0.05], [0.08, 0.27, 0.16], [0.42, 0.42, 0.40], [0.26, 0.06, 0.05]];

/**
 * The open bay every station has on its nose: a lit hall behind a striped frame, its mouth at z = -0.5 on the axis, `w` by `h`, `d` deep.
 * Guide lights run in from the frame, small ships stand at the walls.
 */
function bay(k: Forge, w: number, h: number, d: number, wall: Mat, z = -0.5) {
  const t = h * 0.16, zc = z + d / 2, u = h * 0.06;
  for (const s of [-1, 1]) {
    k.box(w + t * 2, t, d, [0, s * (h + t) / 2, zc], wall, t * 0.3); k.box(t, h, d, [(s * (w + t)) / 2, 0, zc], wall, t * 0.2);
    k.box(w, u * 0.5, d * 0.97, [0, s * (h / 2 - u * 0.25), zc + d * 0.015], s > 0 ? HALL : { ...HALL, c: [0.32, 0.33, 0.35] }); k.box(u * 0.5, h, d * 0.97, [s * (w / 2 - u * 0.25), 0, zc + d * 0.015], HALL);
    // The frame of the mouth
    k.box(w + t * 1.2, t * 0.5, u, [0, s * (h / 2 + t * 0.36), z - u * 0.4], HAZARD); k.box(t * 0.5, h + t * 1.2, u, [s * (w / 2 + t * 0.36), 0, z - u * 0.4], HAZARD);
    k.box(w * 0.9, u * 0.35, u * 0.5, [0, s * h * 0.485, z + u * 0.6], light([0.75, 0.92, 1])); k.box(u * 0.35, h * 0.86, u * 0.5, [s * w * 0.487, 0, z + u * 0.6], light([0.75, 0.92, 1]));
    // Lamps under the ceiling, a line of lights on the floor
    for (let i = 0; i < 3; i++) k.box(w * 0.05, u * 0.3, d * 0.78, [s * w * (0.12 + i * 0.13), h * 0.47, zc], light([1, 0.84, 0.62]));
    for (let i = 0; i < 6; i++) k.box(u * 0.5, u * 0.3, d * 0.05, [s * w * 0.17, -h * 0.47, z + d * (0.08 + i * 0.16)], light(L_AMBER));
    for (const q of [-1, 1]) k.lamp([(s * (w + t)) / 2, (q * (h + t)) / 2, z - u], s < 0 ? L_RED : L_GREEN, u * 0.45, 1 + (q + 1) / 2);
    mini(k, [s * w * 0.35, -h * 0.36, z + d * 0.62], h * 0.42, 1); mini(k, [s * w * 0.35, -h * 0.36, z + d * 0.28], h * 0.36, 0);
  }
  k.box(w, h, t * 0.5, [0, 0, z + d], HALL); k.box(w * 0.8, h * 0.18, u, [0, h * 0.22, z + d - t * 0.3], rooms([0.10, 0.10, 0.11])); k.box(w * 0.42, h * 0.44, u, [0, -h * 0.2, z + d - t * 0.3], { ...HAZARD }); k.box(w * 0.36, h * 0.38, u * 1.4, [0, -h * 0.2, z + d - t * 0.3], GREY);
}
/** Ships at the docks, drawn with a few pieces: they show how large everything else is. `kind` 0 a shuttle, 1 a tug, 2 a freighter. */
function mini(k: Forge, at: V, l: number, kind: number, turn = 0) {
  k.move(at[0], at[1], at[2], () => k.turn('y', turn, () => {
    if (kind === 0) { k.hull([[-1, 0], [-0.4, 0.8], [0.4, 0.8], [1, 0], [0.5, -0.6], [-0.5, -0.6]], [[-0.5, 0.04, 0.03], [-0.25, 0.13, 0.11], [0.35, 0.17, 0.13], [0.5, 0.13, 0.10]], WHITE); k.box(0.5, 0.02, 0.2, [0, 0, 0.32], BLUE); k.box(0.10, 0.03, 0.02, [0, 0.08, -0.30], GLASS); }
    else if (kind === 1) { k.box(0.26, 0.22, 0.32, [0, 0, -0.33], PALE); k.box(0.18, 0.05, 0.02, [0, 0.05, -0.5], light(L_WARM)); k.box(0.10, 0.10, 0.6, [0, 0, 0.1], GREY); k.box(0.34, 0.28, 0.2, [0, 0, 0.4], ORANGE); }
    else { k.box(0.15, 0.17, 0.12, [0, 0.02, -0.44], WHITE); k.box(0.04, 0.04, 0.8, [0, 0, 0], GREY); for (let i = 0; i < 5; i++) for (const s of [-1, 1]) k.box(0.085, 0.15, 0.135, [s * 0.05, 0, -0.29 + i * 0.145], paintOf(k.r.pick(CARGO))); k.box(0.17, 0.16, 0.10, [0, 0, 0.45], COAL); }
    k.lamp([0, 0.10, 0.45], L_RED, 0.02, 1);
  }), l);
}
const ribsAround = (k: Forge, r: number, z: number[], m: Mat, t = 0.0025, seg = 32) => { for (const q of z) k.lathe([[r, q - t], [r + t, q - t], [r + t, q + t], [r, q + t]], m, seg); };
/** A closed cylinder with cut edges and rows of windows between two bands. */
function can(k: Forge, r: number, z0: number, z1: number, wall: Mat, win: Mat, seg = 28) { const b = r * 0.28, l = z1 - z0; k.lathe([[r * 0.35, z0], [r * 0.72, z0], [r, z0 + b], [r, z0 + l * 0.3], [r, z0 + l * 0.7], [r, z1 - b], [r * 0.72, z1], [r * 0.35, z1]], [wall, wall, wall, win, wall, wall, wall], seg); ribsAround(k, r, [z0 + l * 0.29, z0 + l * 0.71], GREY, r * 0.03, seg); }
/** A tank with round ends in straps. */
function tank(k: Forge, r: number, l: number, at: V, m: Mat) { const e = r * 0.55, z0 = at[2] - l / 2, z1 = at[2] + l / 2; k.move(at[0], at[1], 0, () => { k.lathe([[0.001, z0], [r * 0.6, z0 + e * 0.22], [r, z0 + e], [r, z1 - e], [r * 0.6, z1 - e * 0.22], [0.001, z1]], m, 20, true); ribsAround(k, r, [z0 + l * 0.32, z0 + l * 0.68], COAL, r * 0.035, 20); }); }
function dishOn(k: Forge, r: number, at: V, tilt: [number, number]) { k.dish(r, at, tilt, WHITE); k.strut([at[0] * 0.55, at[1] * 0.55, at[2]], at, r * 0.07, STEEL); }
/** Radiators: thin bright plates on a pipe, standing along the axis. */
function cooler(k: Forge, r0: number, r1: number, z0: number, z1: number, n: number) { const w = (r1 - r0) / n; k.strut([r0 * 0.4, 0, (z0 + z1) / 2], [r1, 0, (z0 + z1) / 2], w * 0.07, STEEL); for (let i = 0; i < n; i++) { k.box(w * 0.9, w * 0.05, z1 - z0, [r0 + w * (i + 0.5), 0, (z0 + z1) / 2], PANEL); for (let j = 1; j < 5; j++) k.box(w * 0.86, w * 0.075, (z1 - z0) * 0.012, [r0 + w * (i + 0.5), 0, z0 + ((z1 - z0) * j) / 5], GREY); } }

// ---- 1.2 km: an outpost ----
/** Modules around a beam, solar wings behind. */
export const outpostA: Build = function* (k) {
  bay(k, 0.150, 0.100, 0.125, PALE); yield;
  // Control tower over the bay, machinery on its sides
  k.box(0.085, 0.030, 0.075, [0.01, 0.079, -0.43], rooms(), 0.004); k.box(0.050, 0.022, 0.045, [0.02, 0.104, -0.435], rooms([0.55, 0.55, 0.54]), 0.004); k.box(0.054, 0.006, 0.010, [0.02, 0.108, -0.458], light(L_WARM)); k.strut([0.02, 0.11, -0.42], [0.02, 0.185, -0.42], 0.0016, STEEL); k.lamp([0.02, 0.188, -0.42], L_RED, 0.0035, 1); dishOn(k, 0.026, [-0.045, 0.115, -0.41], [0.5, 0.4]);
  for (const s of [-1, 1]) { k.move(s * 0.099, 0, -0.44, () => k.turn('z', -s * Math.PI / 2, () => k.clutter(0.085, 0.10, 16, [0.004, 0.018], [0.010, 0.035], [PALE, GREY, WHITE, ORANGE]))); k.box(0.012, 0.012, 0.11, [s * 0.088, -0.062, -0.44], ORANGE); } yield;
  k.truss(-0.375, 0.44, 0.016, 24, STEEL, 0.0019); k.cyl(0.0085, 0.0085, 0.80, [0, 0, 0.03], GREY, 'z', 10); yield;
  // Living modules around the front half
  k.lathe([[0.02, -0.365], [0.052, -0.365], [0.060, -0.355], [0.060, -0.330], [0.052, -0.320], [0.02, -0.320]], [GREY, WHITE, rooms(), WHITE, GREY], 24);
  k.around(4, (i) => {
    k.move(0.074, 0, 0, () => { can(k, 0.034, -0.315, -0.105, i % 2 ? WHITE : PALE, rooms(i % 2 ? [0.52, 0.52, 0.50] : [0.36, 0.37, 0.38])); k.lathe([[0.0345, -0.225], [0.0352, -0.225], [0.0352, -0.195], [0.0345, -0.195]], ORANGE, 28); k.cyl(0.012, 0.012, 0.03, [0, 0, -0.095], STEEL, 'z', 12); if (i === 1) k.lathe([[0.03, -0.107], [0.022, -0.090], [0.001, -0.082]], PARK, 20, true); });
    k.cyl(0.010, 0.010, 0.045, [0.030, 0, -0.27], GREY, 'x', 10); k.cyl(0.010, 0.010, 0.045, [0.030, 0, -0.15], GREY, 'x', 10); k.lamp([0.110, 0, -0.30], i % 2 ? L_WHITE : L_AMBER, 0.0026);
  }); yield;
  // Tanks, cooling, an arm with a visiting freighter
  k.around(6, (i) => tank(k, 0.029, 0.125, [0.062, 0, 0.035], i % 3 ? FOIL : WHITE), 0.3); for (const s of [0.25, 0.75]) k.turn('z', s * tau, () => cooler(k, 0.105, 0.265, -0.035, 0.105, 3)); yield;
  k.strut([0, -0.02, -0.06], [0.14, -0.13, -0.06], 0.0045, STEEL, 8); k.box(0.022, 0.022, 0.030, [0.145, -0.135, -0.06], HAZARD); mini(k, [0.168, -0.155, -0.03], 0.17, 2); k.strut([0, 0.02, 0.12], [-0.10, 0.12, 0.12], 0.003, STEEL); k.strut([-0.10, 0.12, 0.12], [-0.16, 0.10, 0.03], 0.0025, STEEL); k.box(0.012, 0.012, 0.018, [-0.16, 0.10, 0.026], ORANGE); k.lamp([-0.10, 0.126, 0.12], L_AMBER, 0.003, 2); yield;
  // Solar wings
  for (const s of [-1, 1]) for (const z of [0.215, 0.345]) { k.strut([0, 0, z], [s * 0.44, 0, z], 0.0035, STEEL, 8); for (let i = 0; i < 3; i++) k.solar(0.115, 0.108, [s * (0.100 + i * 0.122), 0, z], CELLS, STEEL); k.lamp([s * 0.443, 0, z], s > 0 ? L_GREEN : L_RED, 0.0030); } yield;
  k.lathe([[0.02, 0.41], [0.058, 0.425], [0.058, 0.440], [0.030, 0.445], [0.030, 0.475], [0.042, 0.498], [0.036, 0.498], [0.02, 0.47]], [GREY, HAZARD, GREY, COAL, STEEL, STEEL, COAL], 24, false); k.lamp([0.060, 0, 0.432], L_AMBER, 0.003, 2); k.lamp([-0.060, 0, 0.432], L_AMBER, 0.003, 2); dishOn(k, 0.045, [0, 0.085, 0.43], [0.2, 0]);
};
/** A flat round house in front, three great tanks behind it, four long wings. */
export const outpostB: Build = function* (k) {
  bay(k, 0.150, 0.100, 0.13, SAND); yield;
  const win = rooms([0.46, 0.42, 0.36]);
  k.lathe([[0.09, -0.385], [0.150, -0.385], [0.176, -0.360], [0.182, -0.335], [0.182, -0.300], [0.176, -0.275], [0.150, -0.250], [0.04, -0.235]], [SAND, win, SAND, win, SAND, win, SAND], 36); k.around(12, () => k.box(0.012, 0.010, 0.10, [0.183, 0, -0.318], GREY), 0.13);
  k.around(8, (i) => { k.lamp([0.186, 0, -0.318], i % 2 ? L_AMBER : L_WHITE, 0.0028, i % 2); if (i % 2) k.move(0.155, 0, -0.247, () => k.lathe([[0.022, 0], [0.018, 0.012], [0.010, 0.019], [0.001, 0.022]], i === 3 || i === 7 ? PARK : GLASS, 16, true)); }, 0.2); yield;
  k.move(0, 0.066, -0.44, () => k.clutter(0.16, 0.09, 14, [0.006, 0.035], [0.012, 0.04], [SAND, win, GREY, win])); k.strut([0.05, 0.07, -0.43], [0.05, 0.17, -0.43], 0.0016, STEEL); k.lamp([0.05, 0.173, -0.43], L_RED, 0.0035, 1); yield;
  k.truss(-0.24, 0.43, 0.022, 18, STEEL, 0.0022); k.cyl(0.012, 0.012, 0.66, [0, 0, 0.09], GREY, 'z', 10); yield;
  // Tanks of ice and fuel
  [[0.095, 0.02, -0.135, 0.074], [-0.080, -0.055, -0.03, 0.078], [0.03, 0.098, 0.075, 0.070]].forEach(([x, y, z, r], i) => { k.ball(r, [x, y, z], i === 1 ? FOIL : WHITE, [1, 1, 1], 28); k.move(x, y, z, () => { ribsAround(k, r, [0], COAL, 0.003, 28); k.lathe([[r * 0.42, -r * 0.93], [r * 0.46, -r * 0.90]], GREY, 16); }); k.strut([0, 0, z], [x * 0.5, y * 0.5, z], 0.008, STEEL, 8); k.pipe([[x * 0.2, y * 0.2, z - r * 0.6], [x * 0.6, y * 0.6, z - r * 1.05], [x, y, z - r * 0.98]], 0.004, STEEL, 12); k.lamp([x * 1.0 + (x > 0 ? r : -r), y, z], L_AMBER, 0.0028); }); yield;
  k.strut([0, -0.02, 0.10], [0, -0.13, 0.10], 0.0045, STEEL, 8); k.box(0.02, 0.02, 0.03, [0, -0.13, 0.10], HAZARD); mini(k, [0, -0.158, 0.09], 0.09, 1); mini(k, [0.03, -0.12, 0.10], 0.05, 0, 1.5);
  k.around(4, (i) => { k.strut([0, 0, 0.30], [0.47, 0, 0.30], 0.0035, STEEL, 8); for (let j = 0; j < 3; j++) k.solar(0.128, 0.075, [0.115 + j * 0.135, 0, 0.30], CELLS, STEEL); k.lamp([0.475, 0, 0.30], i % 2 ? L_WHITE : L_RED, 0.003, i % 2 ? 0 : 1); }, Math.PI / 4); yield;
  k.around(3, () => k.move(0, 0, 0, () => cooler(k, 0.04, 0.15, 0.36, 0.44, 2)), 0.5); k.dish(0.085, [0, 0.135, 0.20], [0.35, 0], WHITE); k.strut([0, 0.02, 0.2], [0, 0.13, 0.2], 0.004, STEEL);
  k.lathe([[0.02, 0.43], [0.045, 0.435], [0.045, 0.462], [0.030, 0.470], [0.040, 0.5], [0.034, 0.5], [0.02, 0.47]], [GREY, ORANGE, GREY, STEEL, STEEL, COAL], 20);
};

// ---- 2.5 km: a settlement ----
/** A living ring: houses stand on its inner side, under a roof of glass here and there. */
function livingRing(k: Forge, R: number, z: number, w: number, t: number, spokes: number, wall: Mat, win: Mat, seg = 72) {
  const a = w / 2, c = Math.min(w, t) * 0.24, W2: Mat = { ...win, c: [0.30, 0.31, 0.33] };
  k.lathe([[R - t, z - a + c], [R - t + c, z - a], [R - c, z - a], [R, z - a + c], [R, z - a * 0.38], [R, z + a * 0.38], [R, z + a - c], [R - c, z + a], [R - t + c, z + a], [R - t, z + a - c]], [wall, win, wall, win, W2, win, wall, win, wall], seg);
  // The roof: gardens and halls take turns
  const n = spokes * 2; for (let i = 0; i < n; i++) k.lathe([[R - t, z + a - c], [R - t - t * 0.10, z + a * 0.4], [R - t - t * 0.10, z - a * 0.4], [R - t, z - a + c]], i % 2 ? PARK : [wall, win, wall], Math.round(seg / n), false, [(i / n) * tau, ((i + 1) / n) * tau]);
  k.around(n, () => { k.box(t * 1.22, w * 0.05, w * 1.06, [R - t * 0.48, 0, z], GREY); });
  k.around(spokes * 4, (i) => { if (i % 2) k.lamp([R + t * 0.03, 0, z + (i % 4 === 1 ? a : -a) * 0.92], L_WHITE, t * 0.045); }, 0.05);
}
function spokesOf(k: Forge, n: number, r0: number, r1: number, z: number, r: number, wall: Mat, win: Mat) { k.around(n, (i) => { k.cyl(r, r, r1 - r0, [(r0 + r1) / 2, 0, z], win, 'x', 10); for (const s of [-1, 1]) k.strut([r0, 0, z + s * r * 2.2], [r1, 0, z + s * r * 1.5], r * 0.22, STEEL); k.box(r * 3, r * 3, r * 3.4, [r1 - r * 1.4, 0, z], wall, r * 0.3); k.lamp([(r0 + r1) / 2, 0, z - r * 1.3], i % 2 ? L_AMBER : L_WHITE, r * 0.24); }, 0); }
/** One great ring around the axis, docks at the front, cooling and solar wings behind. */
export const settlementA: Build = function* (k) {
  const win = rooms([0.42, 0.43, 0.44]);
  bay(k, 0.085, 0.055, 0.085, WHITE); yield;
  k.lathe([[0.055, -0.415], [0.075, -0.415], [0.082, -0.405], [0.082, -0.375], [0.070, -0.360], [0.046, -0.350]], [WHITE, WHITE, win, WHITE, GREY], 32); k.move(0, 0.037, -0.455, () => k.clutter(0.09, 0.06, 18, [0.004, 0.030], [0.006, 0.02], [win, WHITE, GREY, win])); k.strut([0.02, 0.04, -0.45], [0.02, 0.115, -0.45], 0.0009, STEEL); k.lamp([0.02, 0.117, -0.45], L_RED, 0.0022, 1); yield;
  // Two piers with freighters right behind the head
  k.move(0, 0, -0.388, () => { for (const s of [-1, 1]) { k.turn('y', (s * Math.PI) / 2, () => k.truss(0.08, 0.255, 0.008, 12, STEEL, 0.0010)); for (let i = 0; i < 3; i++) for (const q of [-1, 1]) if (k.r.chance(0.8)) { const x = s * (0.115 + i * 0.055); mini(k, [x, q * 0.026, 0], q > 0 ? 0.085 : 0.07, i === 1 ? 1 : 2); k.strut([x, 0, 0], [x, q * 0.018, 0], 0.002, STEEL); } k.lamp([s * 0.262, 0, 0], s > 0 ? L_GREEN : L_RED, 0.0025); } }); yield;
  can(k, 0.050, -0.352, 0.13, WHITE, win, 32); ribsAround(k, 0.050, [-0.28, -0.22, 0.02, 0.07], GREY, 0.0022); k.lathe([[0.0505, -0.265], [0.052, -0.265], [0.052, -0.235], [0.0505, -0.235]], TEAL, 32); k.around(10, (i) => k.turn('y', 0, () => k.box(0.008, 0.010, 0.03 + 0.02 * (i % 3), [0.052, 0, -0.30 + 0.03 * (i % 4)], i % 2 ? win : GREY))); yield;
  k.spin(1, () => { livingRing(k, 0.40, -0.10, 0.085, 0.052, 6, WHITE, win); }); yield;
  k.spin(1, () => { spokesOf(k, 6, 0.05, 0.352, -0.10, 0.0092, WHITE, win); k.lathe([[0.053, -0.150], [0.066, -0.142], [0.066, -0.058], [0.053, -0.050]], [GREY, win, GREY], 32); k.lathe([[0.186, -0.104], [0.192, -0.104], [0.192, -0.096], [0.186, -0.096], [0.186, -0.104]], STEEL, 48); }); yield;
  k.spin(1, () => k.around(36, (i) => { const h = 0.004 + 0.016 * k.r.f() * k.r.f() + (i % 6 === 3 ? 0.008 : 0); if (i % 6) k.box(h, 0.011, 0.018, [0.347 - h / 2, 0, -0.10 + (k.r.f() - 0.5) * 0.03], i % 2 ? win : WHITE); }, 0.04)); yield;
  k.around(8, (i) => tank(k, 0.021, 0.11, [0.074, 0, 0.115], i % 2 ? FOIL : PALE), 0.2); k.truss(0.13, 0.45, 0.018, 14, STEEL, 0.0018); k.cyl(0.010, 0.010, 0.32, [0, 0, 0.29], GREY, 'z', 10); yield;
  k.around(6, () => cooler(k, 0.030, 0.150, 0.200, 0.300, 3), 0.26); yield;
  for (const s of [-1, 1]) { k.strut([0, 0, 0.375], [s * 0.42, 0, 0.375], 0.0030, STEEL, 8); for (let i = 0; i < 4; i++) for (const q of [-1, 1]) k.solar(0.086, 0.070, [s * (0.075 + i * 0.092), 0, 0.375 + q * 0.040], CELLS, STEEL); k.lamp([s * 0.424, 0, 0.375], s > 0 ? L_GREEN : L_RED, 0.0025); } dishOn(k, 0.034, [0, 0.075, 0.345], [0.6, 0]); dishOn(k, 0.026, [0, -0.070, 0.42], [2.5, 0]); yield;
  k.lathe([[0.015, 0.44], [0.040, 0.448], [0.040, 0.468], [0.024, 0.474], [0.034, 0.5], [0.029, 0.5], [0.015, 0.475]], [GREY, HAZARD, GREY, STEEL, STEEL, COAL], 24); k.lamp([0.041, 0, 0.46], L_AMBER, 0.0022, 2); k.lamp([-0.041, 0, 0.46], L_AMBER, 0.0022, 2);
};
/** Two rings of separate houses turning against each other, long piers along the axis. */
export const settlementB: Build = function* (k) {
  const wall = paintOf([0.46, 0.40, 0.33]), win = rooms([0.44, 0.40, 0.35]), roof = paintOf([0.10, 0.24, 0.30]);
  bay(k, 0.085, 0.055, 0.09, wall); yield;
  k.hull([[-1, -0.6], [-0.6, -1], [0.6, -1], [1, -0.6], [1, 0.6], [0.6, 1], [-0.6, 1], [-1, 0.6]], [[-0.41, 0.060, 0.045], [-0.39, 0.074, 0.060], [-0.335, 0.074, 0.060], [-0.315, 0.045, 0.045]], win); k.move(0, 0.038, -0.45, () => k.clutter(0.10, 0.07, 20, [0.004, 0.026], [0.006, 0.022], [win, wall, GREY])); k.lamp([0, 0.07, -0.44], L_RED, 0.0022, 1); yield;
  can(k, 0.040, -0.32, 0.26, wall, win, 28); ribsAround(k, 0.040, [-0.24, -0.02, 0.02, 0.2], GREY, 0.0022, 28); yield;
  for (const [z, dir] of [[-0.135, 1], [0.115, -1]] as const) {
    k.spin(dir, () => { k.lathe([[0.043, z - 0.03], [0.056, z - 0.024], [0.056, z + 0.024], [0.043, z + 0.03]], [GREY, win, GREY], 28); k.lathe([[0.262, z - 0.006], [0.274, z - 0.006], [0.274, z + 0.006], [0.262, z + 0.006], [0.262, z - 0.006]], STEEL, 64); });
    k.spin(dir, () => k.around(10, (i) => {
      // A house: a barrel lying across the ring with a garden on the roof
      k.move(0.285, 0, z, () => { k.turn('x', Math.PI / 2, () => can(k, 0.034, -0.070, 0.070, wall, win, 18)); k.box(0.018, 0.10, 0.034, [-0.030, 0, 0], i % 3 === 1 ? PARK : roof, 0.004); k.lamp([0.036, 0, 0.012], i % 2 ? L_WHITE : L_AMBER, 0.0020); });
      if (i % 2 === 0) { k.cyl(0.0075, 0.0075, 0.21, [0.155, 0, z], win, 'x', 8); k.strut([0.05, 0, z - 0.02], [0.26, 0, z - 0.008], 0.0014, STEEL); k.strut([0.05, 0, z + 0.02], [0.26, 0, z + 0.008], 0.0014, STEEL); }
    })); yield;
  }
  // Long piers on both sides of the bay
  for (const s of [-1, 1]) { k.truss(-0.47, -0.27, 0.007, 14, STEEL, 0.0010, s * 0.135, 0); k.box(0.10, 0.010, 0.014, [s * 0.095, 0, -0.36], GREY); for (let i = 0; i < 3; i++) for (const q of [-1, 1]) if (i !== 1 || q > 0) { mini(k, [s * 0.135, q * 0.026, -0.44 + i * 0.070], i === 1 ? 0.05 : 0.066, i === 1 ? 0 : 2); } k.lamp([s * 0.135, 0, -0.474], s > 0 ? L_GREEN : L_RED, 0.0024, 1); k.lamp([s * 0.135, 0.010, -0.36], L_WHITE, 0.0018); } yield;
  k.truss(0.26, 0.46, 0.016, 9, STEEL, 0.0017); for (const s of [-1, 1]) for (const q of [-1, 1]) tank(k, 0.030, 0.12, [s * 0.034, q * 0.034, 0.325], s * q > 0 ? FOIL : PALE);
  for (const s of [-1, 1]) { k.strut([0, 0, 0.42], [0, s * 0.40, 0.42], 0.0030, STEEL, 8); for (let i = 0; i < 3; i++) k.turn('z', (s * Math.PI) / 2, () => k.solar(0.105, 0.125, [0.095 + i * 0.112, 0, 0.42], CELLS, STEEL)); k.lamp([0, s * 0.404, 0.42], L_RED, 0.0025, 1); k.turn('z', s > 0 ? 0 : Math.PI, () => cooler(k, 0.05, 0.19, 0.38, 0.47, 3)); } yield;
  dishOn(k, 0.036, [0.055, 0.055, 0.27], [0.8, -0.5]); k.lathe([[0.015, 0.45], [0.038, 0.455], [0.038, 0.475], [0.022, 0.48], [0.030, 0.5], [0.02, 0.482]], [GREY, HAZARD, GREY, STEEL, COAL], 20);
};

// ---- 5 km: a city in space ----
/** A pier standing out from the axis with ships on both sides. */
function pier(k: Forge, r0: number, r1: number, z: number, ships: number, wall: Mat, win: Mat) {
  k.box(r1 - r0, 0.006, 0.013, [(r0 + r1) / 2, 0, z], win); k.box(0.012, 0.011, 0.018, [r1, 0, z], wall, 0.002); k.lamp([r1 + 0.007, 0, z], L_WHITE, 0.0016, 1); k.box(r1 - r0, 0.0012, 0.0014, [(r0 + r1) / 2, 0.0036, z - 0.006], light(L_AMBER));
  for (let i = 0; i < ships; i++) for (const s of [-1, 1]) if (k.r.chance(0.72)) { const x = r0 + ((r1 - r0) * (i + 0.7)) / ships, l = k.r.range(0.026, 0.044); k.box(0.003, 0.010, 0.003, [x, s * 0.007, z], STEEL); mini(k, [x, s * 0.016, z], l, k.r.int(1, 2)); }
}
/** Tall houses on the side of a cylinder, highest in the middle of each block. */
function town(k: Forge, r: number, z0: number, z1: number, n: number, h: number, mats: Mat[]) { k.around(n, (i) => { if (!k.fine && i % 2) return; const z = k.r.range(z0, z1), t = h * (0.2 + 0.8 * Math.pow(k.r.f(), 2.2)), w = k.r.range(0.004, 0.011), m = k.r.pick(mats); k.box(t, w, k.r.range(0.005, 0.013), [r + t / 2 - 0.001, 0, z], m); if (t > h * 0.55) { k.box(t * 0.35, w * 0.5, w * 0.5, [r + t * 1.15, 0, z], m); k.lamp([r + t * 1.34, 0, z], L_RED, 0.0013, 1 + (i % 2)); } }, k.r.f()); }
/** A turning drum with gardens under long windows, a crown of docks, towers around the bay. */
export const developedA: Build = function* (k) {
  const wall = WHITE, win = rooms([0.40, 0.41, 0.43]), dark = rooms([0.16, 0.17, 0.19]), gold = paintOf([0.50, 0.32, 0.10], 0, 0.6, 0.35);
  bay(k, 0.070, 0.042, 0.075, wall); yield;
  k.lathe([[0.048, -0.43], [0.070, -0.43], [0.078, -0.422], [0.078, -0.405], [0.092, -0.395], [0.092, -0.375], [0.078, -0.365], [0.060, -0.355], [0.060, -0.31]], [wall, wall, win, wall, win, wall, wall, dark], 48); ribsAround(k, 0.078, [-0.413], gold, 0.0012, 48); yield;
  for (const s of [-1, 1]) k.move(0, s * 0.027, -0.462, () => k.turn('x', s > 0 ? 0 : Math.PI, () => k.clutter(0.085, 0.055, 34, [0.004, 0.040], [0.004, 0.012], [win, dark, wall, win]))); town(k, 0.078, -0.421, -0.407, 30, 0.030, [win, dark, wall]); yield;
  k.around(8, () => pier(k, 0.085, 0.235, -0.385, 4, wall, win), 0.2); yield;
  // The drum: strips of land and strips of glass
  const z0 = -0.285, z1 = 0.165, R = 0.170, n = 6;
  k.spin(1, () => { k.lathe([[0.062, z0 - 0.030], [0.120, z0 - 0.022], [R - 0.012, z0 - 0.006], [R, z0], [R, z0 + 0.028]], [dark, win, wall, win], 72); k.lathe([[R, z1 - 0.028], [R, z1], [R - 0.012, z1 + 0.006], [0.120, z1 + 0.022], [0.055, z1 + 0.030]], [win, wall, win, dark], 72); }); yield;
  for (let i = 0; i < n * 2; i++) { const a: [number, number] = [(i / (n * 2)) * tau, ((i + 1) / (n * 2)) * tau]; k.spin(1, () => { if (i % 2) for (let j = 0; j < 5; j++) { const q = (z1 - z0 - 0.056) / 5, b = z0 + 0.028 + j * q; k.lathe([[R * 0.985, b + 0.002], [R * 0.985, b + q - 0.002]], PARK, 7, false, a); k.lathe([[R * 0.985, b + q - 0.002], [R * 1.012, b + q - 0.002], [R * 1.012, b + q + 0.002], [R * 0.985, b + q + 0.002]], STEEL, 7, false, a); } else k.lathe([[R, z0 + 0.028], [R, z0 + 0.13], [R * 1.02, z0 + 0.135], [R * 1.02, z1 - 0.135], [R, z1 - 0.13], [R, z1 - 0.028]], [win, wall, dark, wall, win], 7, false, a); }); if (i % 4 === 3) yield; }
  k.spin(1, () => { k.around(n * 2, () => k.box(0.012, 0.0045, z1 - z0, [R + 0.002, 0, (z0 + z1) / 2], wall), 0); town(k, R * 1.012, z0 + 0.16, z1 - 0.16, 0, 0.014, [win]); k.around(n, () => { for (const z of [z0 + 0.01, (z0 + z1) / 2, z1 - 0.01]) k.lamp([R + 0.010, 0, z], L_WHITE, 0.0017); }); }); yield;
  // Land strips carry towns
  k.spin(1, () => k.around(n, () => { for (let j = 0; j < (k.fine ? 26 : 10); j++) { const a = (k.r.f() - 0.5) * 0.42, h = 0.003 + 0.018 * Math.pow(k.r.f(), 3); k.turn('z', a, () => k.box(h, k.r.range(0.004, 0.012), k.r.range(0.005, 0.016), [R * 1.012 + h / 2, 0, k.r.range(z0 + 0.04, z1 - 0.04)], k.r.pick([win, dark, wall]))); } }, tau / (n * 4))); yield;
  // Two rings against each other on the neck behind the drum
  k.lathe([[0.050, 0.19], [0.050, 0.42]], dark, 32); ribsAround(k, 0.050, [0.215, 0.29, 0.36], GREY, 0.002, 32);
  k.spin(-1, () => { livingRing(k, 0.330, 0.250, 0.046, 0.030, 8, wall, win, 96); spokesOf(k, 8, 0.05, 0.302, 0.250, 0.0052, wall, win); }); yield;
  k.spin(1, () => { livingRing(k, 0.245, 0.325, 0.036, 0.024, 6, wall, win, 72); spokesOf(k, 6, 0.05, 0.223, 0.325, 0.0045, wall, win); }); yield;
  k.around(4, () => { cooler(k, 0.060, 0.240, 0.375, 0.445, 5); }, Math.PI / 4); k.around(4, () => tank(k, 0.017, 0.085, [0.072, 0, 0.405], FOIL)); yield;
  k.lathe([[0.050, 0.42], [0.062, 0.43], [0.062, 0.455], [0.040, 0.462], [0.034, 0.475], [0.046, 0.5], [0.040, 0.5], [0.024, 0.478]], [GREY, HAZARD, GREY, COAL, STEEL, STEEL, COAL], 36); k.around(4, () => k.lamp([0.064, 0, 0.442], L_AMBER, 0.0018, 2)); dishOn(k, 0.026, [0.03, 0.090, 0.36], [0.5, 0]); dishOn(k, 0.020, [-0.03, -0.085, 0.36], [2.6, 0]);
};
/** One ring as wide as a town around a tower that runs along the whole axis, piers beside the way in. */
export const developedB: Build = function* (k) {
  const wall = paintOf([0.56, 0.54, 0.50]), win = rooms([0.44, 0.43, 0.41]), dark = rooms([0.13, 0.15, 0.18]), gold = paintOf([0.55, 0.36, 0.12], 0, 0.7, 0.32);
  bay(k, 0.070, 0.042, 0.075, wall); yield;
  // The tower: floors of different width
  k.lathe([[0.046, -0.43], [0.062, -0.43], [0.066, -0.42], [0.066, -0.375], [0.050, -0.365], [0.050, -0.30], [0.074, -0.285], [0.080, -0.27], [0.080, -0.235], [0.058, -0.22], [0.058, -0.13], [0.070, -0.12], [0.070, 0.02], [0.052, 0.035], [0.052, 0.13], [0.064, 0.14], [0.064, 0.175], [0.038, 0.19], [0.038, 0.30], [0.030, 0.33]], [wall, wall, win, wall, dark, wall, wall, win, wall, dark, wall, win, wall, dark, wall, win, wall, win, wall], 48); yield;
  for (const z of [-0.398, -0.2525, -0.05, 0.157]) ribsAround(k, z === -0.05 ? 0.070 : z < -0.3 ? 0.066 : z < 0 ? 0.080 : 0.064, [z], gold, 0.0014, 48);
  town(k, 0.080, -0.265, -0.24, 34, 0.045, [win, dark, wall]); town(k, 0.050, -0.355, -0.31, 26, 0.022, [win, dark]); town(k, 0.064, 0.145, 0.17, 26, 0.034, [win, dark, wall]); town(k, 0.038, 0.20, 0.29, 30, 0.020, [win, dark]); yield;
  for (const s of [-1, 1]) k.move(0, s * 0.027, -0.462, () => k.turn('x', s > 0 ? 0 : Math.PI, () => k.clutter(0.085, 0.055, 34, [0.004, 0.034], [0.004, 0.012], [win, dark, wall, win]))); yield;
  // Four piers run forward beside the way in
  k.around(4, () => { k.box(0.013, 0.007, 0.235, [0.128, 0, -0.375], win); k.box(0.0014, 0.0012, 0.235, [0.135, 0, -0.375], light(L_AMBER)); k.box(0.075, 0.009, 0.014, [0.092, 0, -0.275], wall); k.box(0.075, 0.006, 0.008, [0.092, 0, -0.39], GREY); k.lamp([0.128, 0, -0.495], L_WHITE, 0.0018, 1); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) if (k.r.chance(0.8)) mini(k, [0.128, s * 0.017, -0.475 + i * 0.038], k.r.range(0.028, 0.037), k.r.int(0, 2)); }, Math.PI / 4); yield;
  k.spin(1, () => livingRing(k, 0.445, -0.05, 0.100, 0.044, 8, wall, win, 128)); yield;
  k.spin(1, () => { spokesOf(k, 8, 0.07, 0.405, -0.05, 0.0070, wall, win); k.lathe([[0.224, -0.055], [0.232, -0.055], [0.232, -0.045], [0.224, -0.045], [0.224, -0.055]], [win, wall, win, wall], 72); }); yield;
  k.spin(1, () => k.around(k.fine ? 96 : 40, (i) => { const h = 0.004 + 0.024 * Math.pow(k.r.f(), 2.6); if (i % 6) k.box(h, k.r.range(0.004, 0.010), k.r.range(0.006, 0.016), [0.397 - h / 2, 0, -0.05 + (k.r.f() - 0.5) * 0.055], k.r.pick([win, dark, wall])); })); yield;
  // Petals of solar cells around the tail
  k.around(8, () => k.move(0.155, 0, 0.355, () => k.turn('y', -0.42, () => { k.solar(0.215, 0.078, [0, 0, 0], CELLS, gold); })), 0.2); k.around(8, () => { k.strut([0.03, 0, 0.30], [0.25, 0, 0.40], 0.0024, STEEL); k.lamp([0.256, 0, 0.402], L_RED, 0.0018, 1); }, 0.2); yield;
  k.around(4, () => cooler(k, 0.040, 0.130, 0.215, 0.290, 3), Math.PI / 4); k.lathe([[0.030, 0.33], [0.046, 0.345], [0.046, 0.385], [0.030, 0.395], [0.026, 0.45], [0.042, 0.5], [0.036, 0.5], [0.018, 0.455]], [GREY, win, GREY, COAL, STEEL, STEEL, COAL], 36); k.lathe([[0.001, 0.470], [0.024, 0.470]], nozzle(FLAME_CIVIL), 20); k.lamp([0.047, 0, 0.365], L_AMBER, 0.0018, 2); k.lamp([-0.047, 0, 0.365], L_AMBER, 0.0018, 2);
};
export { mini, bay, tank, can, ribsAround, CARGO, ribs };
