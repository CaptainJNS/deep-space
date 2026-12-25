import { Kit, hoop, nav, DARK, STEEL, GLASS, WARM, STROBE, type ShipModel, type Mat, type V } from '../kit';

/** The Explorer with a living ring: it turns, so that the crew has something like weight. */
export function carousel(): ShipModel {
  const k = new Kit(), WHITE: Mat = { c: [0.72, 0.73, 0.74], metal: 0.05, rough: 0.55, paint: 1 }, FOIL: Mat = { c: [0.80, 0.50, 0.16], metal: 0.9, rough: 0.34, paint: 2 }, GREY: Mat = { c: [0.27, 0.285, 0.31], metal: 0.4, rough: 0.55 }, BLUE: Mat = { c: [0.05, 0.24, 0.42], metal: 0.1, rough: 0.5, paint: 2 }, CELL: Mat = { c: [0.022, 0.045, 0.13], metal: 0.55, rough: 0.2, plain: true }, FRAME: Mat = { c: [0.62, 0.62, 0.60], metal: 0.5, rough: 0.45, plain: true };
  // Docking port and a glazed bow with ribs
  k.cyl(0.015, 0.015, 0.02, [0, 0, -0.545], STEEL, 'z', 20); k.ring(0.0155, 0.0032, [0, 0, -0.554], DARK, 24); k.cyl(0.018, 0.026, 0.012, [0, 0, -0.53], GREY, 'z', 20);
  k.ball(0.052, [0, 0, -0.462], GLASS, [1, 1, 1.32]);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; k.pipe([0.42, 0.7, 1.0, 1.3, 1.57].map((t): V => [0.0525 * Math.sin(t) * Math.cos(a), 0.0525 * Math.sin(t) * Math.sin(a), -0.462 - 0.0693 * Math.cos(t)]), 0.0022, WHITE, 8); }
  k.ring(0.0445, 0.0022, [0, 0, -0.499], WHITE, 32); k.cyl(0.056, 0.063, 0.022, [0, 0, -0.452], GREY, 'z', 36);
  // Work module with two boats at its sides
  k.cyl(0.063, 0.063, 0.165, [0, 0, -0.360], WHITE, 'z', 40); k.cyl(0.0655, 0.0655, 0.024, [0, 0, -0.418], BLUE, 'z', 40); for (const z of [-0.39, -0.335, -0.279]) k.ring(0.063, 0.0026, [0, 0, z], GREY, 40);
  for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283 + 0.1; k.bead(0.0046, [0.0625 * Math.cos(a), 0.0625 * Math.sin(a), -0.362], i % 5 === 2 ? DARK : WARM); }
  k.both((s) => {
    k.lathe([[0, -0.070], [0.012, -0.066], [0.021, -0.050], [0.025, -0.028], [0.025, 0.045], [0.019, 0.056], [0.012, 0.058]], [s * 0.094, -0.012, -0.345], WHITE, 22); k.bead(0.012, [s * 0.094, -0.002, -0.396], GLASS, [1, 0.7, 1.1]); k.ring(0.0255, 0.0024, [s * 0.094, -0.012, -0.318], BLUE, 24); k.ring(0.0255, 0.0018, [s * 0.094, -0.012, -0.36], GREY, 24);
    k.cyl(0.010, 0.013, 0.012, [s * 0.094, -0.012, -0.283], DARK, 'z', 14); k.box(0.03, 0.012, 0.03, [s * 0.066, -0.012, -0.325], GREY); k.box(0.03, 0.012, 0.016, [s * 0.066, -0.012, -0.372], GREY);
  });
  // Lock on the back, a turret with instruments below
  k.cyl(0.024, 0.024, 0.04, [0, 0.070, -0.318], WHITE, 'y', 24); k.cyl(0.026, 0.026, 0.006, [0, 0.091, -0.318], GREY, 'y', 24); k.cyl(0.014, 0.014, 0.004, [0, 0.0955, -0.318], STEEL, 'y', 16);
  k.cyl(0.018, 0.024, 0.026, [0, -0.072, -0.33], GREY, 'y', 20); k.ball(0.019, [0, -0.090, -0.33], DARK); k.cyl(0.0095, 0.0095, 0.016, [0, -0.096, -0.347], STEEL, 'z', 16); k.cyl(0.0078, 0.0078, 0.002, [0, -0.096, -0.3555], GLASS, 'z', 16);
  k.strut([0.04, 0.045, -0.41], [0.085, 0.125, -0.455], 0.0013, STEEL); k.strut([-0.04, 0.045, -0.41], [-0.085, 0.125, -0.455], 0.0013, STEEL); k.bead(0.0035, [0.085, 0.125, -0.455], DARK); k.bead(0.0035, [-0.085, 0.125, -0.455], DARK);
  // Neck and the bearings on which the ring sits
  k.lathe([[0.063, -0.279], [0.054, -0.262], [0.036, -0.250], [0.036, -0.205], [0.058, -0.190], [0.064, -0.178], [0.064, -0.170]], [0, 0, 0], GREY, 36); for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283; k.strut([0.038 * Math.cos(a), 0.038 * Math.sin(a), -0.255], [0.038 * Math.cos(a), 0.038 * Math.sin(a), -0.2], 0.003, STEEL); }
  for (const z of [-0.166, -0.074]) { k.cyl(0.069, 0.069, 0.010, [0, 0, z], STEEL, 'z', 40); k.ring(0.069, 0.0030, [0, 0, z], DARK, 40); }
  // ---- The ring ----
  const R = 0.258, Z = -0.12, N = 8, arc = (17 * Math.PI) / 180;
  k.turning([0, 0, Z], [0, 0, 1], 0.32, (w) => {
    const pol = (r: number, a: number, z = Z): V => [r * Math.cos(a), r * Math.sin(a), z];
    w.cyl(0.060, 0.060, 0.082, [0, 0, Z], WHITE, 'z', 36); w.ring(0.0605, 0.003, [0, 0, Z - 0.024], GREY, 36); w.ring(0.0605, 0.003, [0, 0, Z + 0.024], GREY, 36);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, b = a + Math.PI / N, mark = i % 4 === 1;
      w.add(hoop(R, 0.0235, 0.046, 4.2, a - arc, a + arc, 9, 20), WHITE, [0, 0, Z]);
      for (const s of [-1, 1]) w.add(hoop(R, 0.0255, 0.048, 4.2, a + s * arc - 0.016, a + s * arc + 0.016, 1, 20), GREY, [0, 0, Z]);
      w.add(hoop(R, 0.0125, 0.026, 3, b - Math.PI / N + arc, b + Math.PI / N - arc, 3, 14), GREY, [0, 0, Z]);
      if (mark) w.add(hoop(R, 0.0246, 0.0472, 4.2, a - 0.075, a + 0.075, 4, 20), BLUE, [0, 0, Z]);
      // Windows look forward and back, skylights to the axle
      for (let j = 0; j < 5; j++) { const q = a + (j - 2) * 0.095; if (mark && j > 0 && j < 4) continue; for (const s of [-1, 1]) w.bead(0.0052, pol(R + 0.004, q, Z + s * 0.0452), (i * 5 + j * 3 + s) % 7 === 1 ? DARK : WARM, [1, 1, 0.5]); }
      w.add(hoop(R - 0.0222, 0.0022, 0.016, 5, a - 0.2, a - 0.07, 2, 8), GLASS, [0, 0, Z]); w.add(hoop(R - 0.0222, 0.0022, 0.016, 5, a + 0.07, a + 0.2, 2, 8), GLASS, [0, 0, Z]);
      // Radiators on the outer side
      for (const s of [-1, 1]) w.add(hoop(R + 0.0238, 0.0016, 0.009, 5, a - 0.24, a + 0.24, 6, 8), GREY, [0, 0, Z + s * 0.018]);
      if (i % 2) { w.strut(pol(0.058, a), pol(R - 0.02, a), 0.0098, WHITE, 14); w.strut(pol(0.058, a), pol(0.082, a), 0.0135, GREY, 14); w.strut(pol(R - 0.046, a), pol(R - 0.02, a), 0.0135, GREY, 14); const l = 0.115 + 0.018 * (i % 3); w.strut(pol(l, a), pol(l + 0.022, a), 0.0125, FOIL, 10); for (const s of [-1, 1]) w.strut(pol(0.06, a, Z + s * 0.03), pol(R - 0.022, a, Z + s * 0.012), 0.0014, STEEL, 5); }
      else for (const s of [-1, 1]) w.strut(pol(0.058, a, Z + s * 0.034), pol(R - 0.022, a, Z + s * 0.030), 0.0013, STEEL, 5);
    }
  });
  // Truss with round tanks
  k.truss([0, 0, -0.07], [0, 0, 0.255], 0.024, 0.024, 7, 0.0036, STEEL); k.cyl(0.055, 0.032, 0.026, [0, 0, -0.057], GREY, 'z', 32);
  for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + (i * Math.PI) / 3 , z = i % 2 ? 0.075 : 0.172, x = 0.068 * Math.cos(a), y = 0.068 * Math.sin(a); k.ball(0.044, [x, y, z], FOIL); k.ring(0.0445, 0.002, [x, y, z], DARK, 28); k.strut([x * 0.35, y * 0.35, z - 0.035], [x, y, z], 0.0035, STEEL); k.strut([x * 0.35, y * 0.35, z + 0.035], [x, y, z], 0.0035, STEEL); k.pipe([[x, y, z + 0.043], [x * 0.75, y * 0.75, z + 0.062], [x * 0.4, y * 0.4, 0.262]], 0.0038, STEEL, 10); }
  // Solar wings, a little raised
  k.both((s) => k.part((w) => {
    w.strut([0, 0, 0], [s * 0.36, 0, 0], 0.0042, STEEL); w.cyl(0.010, 0.010, 0.03, [s * 0.075, 0, 0], GREY, 'x', 14);
    for (let i = 0; i < 4; i++) { const x = s * (0.126 + i * 0.064); w.box(0.058, 0.003, 0.150, [x, 0, 0], CELL); for (const q of [-0.0755, 0.0755]) w.box(0.060, 0.0055, 0.0036, [x, 0, q], FRAME); for (const q of [-0.029, 0.029]) w.box(0.0026, 0.0055, 0.151, [x + q, 0, 0], FRAME); for (let j = 1; j < 6; j++) w.box(0.056, 0.0036, 0.0012, [x, 0, -0.075 + j * 0.025], FRAME); }
  }, [0, 0.012, 0.122], [0, 0, s * 0.20]));
  // Main dish on a mast, sensors below
  const dish: V = [0, 0.172, 0.215]; k.truss([0, 0.022, 0.215], [0, 0.155, 0.215], 0.0085, 0.0085, 5, 0.0020, STEEL); k.cyl(0.012, 0.012, 0.018, [0, 0.160, 0.215], GREY, 'y', 16); k.dish(0.072, dish, [0.62, 0], WHITE);
  const n: V = [0, Math.cos(0.62), Math.sin(0.62)], tip: V = [0, dish[1] + n[1] * 0.052, dish[2] + n[2] * 0.052]; for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283 + 0.5, c = 0.055 * Math.cos(a), d = 0.055 * Math.sin(a); k.strut([c, dish[1] + n[1] * 0.018 - d * n[2], dish[2] + n[2] * 0.018 + d * n[1]], tip, 0.0014, STEEL, 5); } k.ball(0.007, tip, DARK);
  k.strut([0, -0.024, 0.02], [0, -0.165, -0.01], 0.0026, STEEL); k.box(0.024, 0.030, 0.024, [0, -0.172, -0.012], FOIL); k.cyl(0.007, 0.007, 0.012, [0, -0.172, -0.03], DARK, 'z', 12); k.strut([0.02, -0.024, 0.05], [0.05, -0.14, 0.075], 0.0014, STEEL);
  // Engines behind a shadow shield
  k.cyl(0.040, 0.098, 0.034, [0, 0, 0.268], GREY, 'z', 36); k.cyl(0.104, 0.104, 0.012, [0, 0, 0.291], WHITE, 'z', 40); k.ring(0.104, 0.0032, [0, 0, 0.291], DARK, 40); for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283 + 0.17; k.box(0.018, 0.018, 0.026, [0.082 * Math.cos(a), 0.082 * Math.sin(a), 0.309], i % 3 ? STEEL : FOIL); }
  const eng: ShipModel['engines'] = [];
  for (let i = 0; i < 3; i++) { const a = Math.PI / 2 + (i * Math.PI * 2) / 3, x = 0.060 * Math.cos(a), y = 0.060 * Math.sin(a); k.cyl(0.018, 0.022, 0.034, [x, y, 0.312], STEEL); k.bell(x, y, 0.324, 0.046, 0.118, { ...STEEL, c: [0.24, 0.23, 0.24], rough: 0.42 }); k.ring(0.034, 0.0022, [x, y, 0.352], STEEL, 28); k.ring(0.0445, 0.0024, [x, y, 0.438], DARK, 28); eng.push([x, y, 0.40, 0.037]); }
  nav(k, 0.362, 0.087, 0.122); k.ball(0.005, [0, 0.10, -0.318], STROBE); k.ball(0.004, [0, -0.19, -0.012], STROBE);
  return k.done(eng, [[0.121, -0.012, -0.36], [0.106, 0, 0.291]], {
    dish: [0, dish[1] + n[1] * 0.016, dish[2] + n[2] * 0.016], beam: [0, -0.115, -0.33],
    spots: [{ at: [0, 0.063, -0.375], out: [0, 1, 0], size: 0.05 }, { at: [0, -0.064, -0.40], out: [0, -1, 0], size: 0.05 }, { at: [0.063, 0.03, -0.30], out: [0.9, 0.43, 0], size: 0.045 }, { at: [-0.063, 0.03, -0.30], out: [-0.9, 0.43, 0], size: 0.045 }],
  }, { top: [0, 0.186, 0.232, 0.050, 1.0], side: [0.063, 0.012, -0.36, 0.04] });
}
