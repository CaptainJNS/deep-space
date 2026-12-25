import { Kit, nav, DARK, STEEL, GLASS, WARM, STROBE, type ShipModel, type Mat, type V } from '../kit';

/** Modules on a truss, in the manner of real deep-space missions. */
export function explorer(): ShipModel {
  const k = new Kit(), WHITE: Mat = { c: [0.74, 0.74, 0.72], metal: 0.05, rough: 0.6, paint: 1 }, FOIL: Mat = { c: [0.80, 0.50, 0.16], metal: 0.9, rough: 0.34, paint: 2 }, GREY: Mat = { c: [0.30, 0.31, 0.33], metal: 0.4, rough: 0.55 }, PANEL: Mat = { c: [0.82, 0.83, 0.84], metal: 0.05, rough: 0.35, plain: true, paint: 1 };
  // Capsule and docking port
  k.cyl(0.020, 0.020, 0.024, [0, 0, -0.522], STEEL); k.ring(0.020, 0.004, [0, 0, -0.533], DARK); k.cyl(0.026, 0.064, 0.082, [0, 0, -0.47], WHITE); k.cyl(0.066, 0.066, 0.018, [0, 0, -0.42], GREY);
  for (let i = 0; i < 5; i++) { const a = -0.9 + i * 0.45; k.ball(0.0085, [0.047 * Math.sin(a), 0.047 * Math.cos(a), -0.474], GLASS, [1, 1, 1.2]); }
  // Living module
  k.cyl(0.060, 0.060, 0.17, [0, 0, -0.326], WHITE, 'z', 40);
  for (const z of [-0.405, -0.35, -0.30, -0.246]) k.ring(0.060, 0.0028, [0, 0, z], GREY, 44);
  k.cyl(0.063, 0.063, 0.022, [0, 0, -0.325], { c: [0.72, 0.20, 0.07], metal: 0.1, rough: 0.55, paint: 2 }, 'z', 40);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283 + 0.13; k.ball(0.0048, [0.0585 * Math.cos(a), 0.0585 * Math.sin(a), -0.278], i % 4 ? WARM : DARK); }
  k.cyl(0.048, 0.034, 0.045, [0, 0, -0.218], GREY); k.ball(0.044, [0, 0, -0.175], WHITE);
  k.both((s) => { k.cyl(0.026, 0.026, 0.052, [s * 0.062, 0, -0.175], WHITE, 'x'); k.ring(0.026, 0.003, [s * 0.09, 0, -0.175], DARK); k.cyl(0.018, 0.018, 0.012, [s * 0.092, 0, -0.175], STEEL, 'x'); });
  // Truss
  const w = 0.026, z0 = -0.14, z1 = 0.25, n = 9;
  for (const [x, y] of [[-w, -w], [w, -w], [w, w], [-w, w]]) k.strut([x, y, z0], [x, y, z1], 0.0036, STEEL);
  for (let i = 0; i <= n; i++) {
    const z = z0 + ((z1 - z0) * i) / n, zn = z0 + ((z1 - z0) * (i + 1)) / n, c: V[] = [[-w, -w, z], [w, -w, z], [w, w, z], [-w, w, z]];
    for (let j = 0; j < 4; j++) { const p = c[j], q = c[(j + 1) % 4]; k.strut(p, q, 0.0022, STEEL, 5); if (i < n) k.strut(p, [q[0], q[1], zn], 0.0018, STEEL, 5); }
  }
  // Propellant tanks wrapped in foil
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2, x = 0.076 * Math.cos(a), y = 0.076 * Math.sin(a);
    k.cyl(0.039, 0.039, 0.15, [x, y, 0.115], FOIL, 'z', 28); k.ball(0.039, [x, y, 0.04], FOIL, [1, 1, 0.75]); k.ball(0.039, [x, y, 0.19], FOIL, [1, 1, 0.75]);
    for (const z of [0.07, 0.16]) k.ring(0.0395, 0.0022, [x, y, z], DARK, 28);
    k.pipe([[x, y, 0.21], [x * 0.7, y * 0.7, 0.235], [x * 0.5, y * 0.5, 0.262]], 0.005, STEEL, 12);
  }
  // Radiators
  k.both((s) => {
    k.strut([s * 0.03, 0, -0.08], [s * 0.40, 0, -0.08], 0.0045, STEEL); k.strut([s * 0.03, 0, 0.02], [s * 0.40, 0, 0.02], 0.0032, STEEL);
    for (let i = 0; i < 5; i++) { const x = s * (0.108 + i * 0.066); k.box(0.060, 0.0035, 0.155, [x, 0, -0.03], PANEL); for (let j = 0; j < 6; j++) k.box(0.056, 0.0046, 0.0022, [x, 0, -0.095 + j * 0.026], GREY); }
    k.ball(0.007, [s * 0.402, 0, -0.08], GREY);
  });
  // High-gain antenna, sensor booms
  k.strut([0, 0.026, -0.10], [0, 0.125, -0.13], 0.004, STEEL); k.dish(0.062, [0, 0.13, -0.13], [-0.75, 0], WHITE); k.strut([0, 0.13, -0.13], [0, 0.172, -0.17], 0.0018, DARK); k.ball(0.006, [0, 0.172, -0.17], DARK);
  k.strut([0, -0.026, -0.05], [0, -0.17, -0.09], 0.0025, STEEL); k.box(0.022, 0.03, 0.022, [0, -0.175, -0.091], FOIL); k.strut([0.02, -0.03, 0.0], [0.06, -0.15, 0.03], 0.0016, STEEL); k.strut([-0.045, 0.04, -0.4], [-0.10, 0.11, -0.44], 0.0013, STEEL); k.strut([0.045, -0.04, -0.4], [0.09, -0.11, -0.45], 0.0013, STEEL);
  // Engine section
  k.cyl(0.05, 0.088, 0.045, [0, 0, 0.268], GREY, 'z', 32); k.cyl(0.092, 0.092, 0.022, [0, 0, 0.300], DARK, 'z', 36);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; k.box(0.02, 0.012, 0.03, [0.09 * Math.cos(a), 0.09 * Math.sin(a), 0.285], i % 2 ? FOIL : STEEL); }
  const eng: ShipModel['engines'] = [];
  for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2, x = 0.063 * Math.cos(a), y = 0.063 * Math.sin(a); k.cyl(0.015, 0.018, 0.04, [x, y, 0.325], STEEL); k.bell(x, y, 0.335, 0.040, 0.115, { ...STEEL, c: [0.24, 0.23, 0.24], rough: 0.42 }); eng.push([x, y, 0.41, 0.033]); }
  nav(k, 0.405, 0.008, -0.03); k.ball(0.005, [0, 0.03, 0.262], STROBE); k.ball(0.004, [0, -0.182, -0.105], STROBE);
  return k.done(eng, [[0.105, 0.018, -0.175], [0.105, -0.018, -0.175], [0.105, 0, 0.285]], {
    dish: [0, 0.143, -0.142], beam: [0, -0.193, -0.091],
    spots: [{ at: [0, 0.058, -0.372], out: [0, 1, 0], size: 0.045 }, { at: [0, -0.058, -0.372], out: [0, -1, 0], size: 0.045 }, { at: [0.058, 0.012, -0.262], out: [1, 0.2, 0], size: 0.042 }, { at: [-0.058, 0.012, -0.262], out: [-1, 0.2, 0], size: 0.042 }],
  }, { top: [0.240, 0.002, -0.030, 0.062, 1.2], side: [0.058, 0.004, -0.370, 0.034] });
}
