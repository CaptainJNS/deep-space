import { Kit, surface, nav, DARK, STEEL, GLASS, WARM, STROBE, type ShipModel, type Mat, type V } from '../kit';

/** The Explorer that listens: everything on it hangs under an antenna that was unfolded after the start. */
export function listener(): ShipModel {
  const k = new Kit(), WHITE: Mat = { c: [0.73, 0.72, 0.69], metal: 0.05, rough: 0.55, paint: 1 }, PETAL: Mat = { c: [0.70, 0.68, 0.63], metal: 0.2, rough: 0.42, paint: 1 }, BACK: Mat = { c: [0.30, 0.30, 0.31], metal: 0.55, rough: 0.5 }, FOIL: Mat = { c: [0.80, 0.50, 0.16], metal: 0.9, rough: 0.34, paint: 2 }, GREY: Mat = { c: [0.28, 0.29, 0.31], metal: 0.4, rough: 0.55 }, TEAL: Mat = { c: [0.04, 0.30, 0.27], metal: 0.1, rough: 0.5, paint: 2 }, PANEL: Mat = { c: [0.80, 0.81, 0.82], metal: 0.05, rough: 0.35, plain: true, paint: 1 };
  // Telescope in the bow
  k.lathe([[0.034, -0.560], [0.034, -0.555], [0.036, -0.50], [0.036, -0.43], [0.030, -0.425]], [0, 0, 0], WHITE, 32); k.lathe([[0.0325, -0.558], [0.031, -0.52], [0, -0.52]], [0, 0, 0], DARK, 32); k.cyl(0.027, 0.027, 0.003, [0, 0, -0.523], GLASS, 'z', 28); k.ring(0.034, 0.0022, [0, 0, -0.558], FOIL, 32); k.cyl(0.0375, 0.0375, 0.014, [0, 0, -0.485], TEAL, 'z', 32); k.ring(0.036, 0.002, [0, 0, -0.45], GREY, 32);
  k.box(0.036, 0.004, 0.05, [0, 0.042, -0.562], WHITE); k.both((s) => { k.strut([s * 0.012, 0.034, -0.535], [s * 0.012, 0.042, -0.545], 0.0022, STEEL); k.cyl(0.009, 0.009, 0.075, [s * 0.043, -0.014, -0.488], GREY, 'z', 14); k.cyl(0.0075, 0.0075, 0.002, [s * 0.043, -0.014, -0.526], GLASS, 'z', 14); });
  // Living module: two drums of different width
  k.lathe([[0.030, -0.425], [0.050, -0.405], [0.052, -0.395], [0.052, -0.315], [0.046, -0.305]], [0, 0, 0], WHITE, 36); k.lathe([[0.046, -0.305], [0.062, -0.292], [0.064, -0.282], [0.064, -0.180], [0.058, -0.165], [0.038, -0.150]], [0, 0, 0], WHITE, 40);
  for (const [r, z] of [[0.052, -0.385], [0.052, -0.325], [0.064, -0.27], [0.064, -0.192]]) k.ring(r, 0.0026, [0, 0, z], GREY, 40); k.cyl(0.0655, 0.0655, 0.018, [0, 0, -0.248], TEAL, 'z', 40);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283 + 0.13; k.bead(0.0046, [0.0635 * Math.cos(a), 0.0635 * Math.sin(a), -0.219], i % 4 ? WARM : DARK); if (i % 2) k.bead(0.0046, [0.0515 * Math.cos(a), 0.0515 * Math.sin(a), -0.356], i % 3 ? WARM : DARK); }
  k.both((s) => { k.box(0.030, 0.026, 0.05, [s * 0.071, -0.026, -0.225], GREY, 0.004); k.box(0.004, 0.018, 0.034, [s * 0.087, -0.026, -0.225], FOIL); });
  // Whiskers and two small ears
  k.both((s) => {
    k.pipe([[s * 0.036, 0.018, -0.44], [s * 0.10, 0.05, -0.49], [s * 0.17, 0.065, -0.57]], 0.0013, STEEL, 14); k.pipe([[s * 0.036, -0.018, -0.44], [s * 0.09, -0.055, -0.49], [s * 0.15, -0.08, -0.56]], 0.0013, STEEL, 14); k.bead(0.0038, [s * 0.17, 0.065, -0.57], DARK); k.bead(0.0038, [s * 0.15, -0.08, -0.56], DARK);
    k.truss([s * 0.05, -0.004, -0.300], [s * 0.150, 0.006, -0.312], 0.007, 0.007, 5, 0.0018, STEEL); k.ball(0.011, [s * 0.155, 0.006, -0.312], GREY); k.dish(0.046, [s * 0.158, 0.008, -0.312], [-0.35, -s * 1.05], WHITE); const q: V = [s * (0.158 + 0.033), 0.008 + 0.017, -0.312 - 0.012]; k.strut([s * 0.158, 0.008, -0.312], q, 0.0013, STEEL, 5); k.bead(0.0042, q, DARK);
  });
  // Bus in foil, truss, tanks
  k.prism(0.062, 0.062, 0.115, [0, 0, -0.035], FOIL, 8); k.prism(0.050, 0.066, 0.016, [0, 0, -0.10], GREY, 8); k.prism(0.066, 0.050, 0.016, [0, 0, 0.030], GREY, 8); k.cyl(0.04, 0.04, 0.05, [0, 0, -0.13], GREY, 'z', 28);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; if (i === 2) continue; k.part((w) => { w.box(0.007, 0.030, 0.060, [0, 0, 0], i % 2 ? GREY : PANEL); if (i % 2) for (let j = 0; j < 4; j++) w.box(0.010, 0.026, 0.003, [0, 0, -0.021 + j * 0.014], STEEL); }, [0.060 * Math.cos(a), 0.060 * Math.sin(a), -0.035], [0, 0, a]); }
  k.truss([0, 0, 0.03], [0, 0, 0.27], 0.022, 0.022, 6, 0.0036, STEEL);
  for (const [x, y, z, r, l] of [[0.066, 0.004, 0.135, 0.036, 0.10], [-0.066, 0.004, 0.135, 0.036, 0.10], [0, -0.066, 0.135, 0.036, 0.10]]) { k.lathe([[0, -l / 2 - r * 0.8], [r * 0.6, -l / 2 - r * 0.62], [r, -l / 2], [r, l / 2], [r * 0.6, l / 2 + r * 0.62], [0, l / 2 + r * 0.8]], [x, y, z], FOIL, 28); for (const q of [-0.04, 0.04]) k.ring(r + 0.0005, 0.0022, [x, y, z + q], DARK, 28); k.pipe([[x, y, z + 0.075], [x * 0.7, y * 0.7, z + 0.10], [x * 0.4, y * 0.4, z + 0.125]], 0.0045, STEEL, 10); }
  // Drooping radiators
  k.both((s) => k.part((w) => {
    w.strut([0, 0, -0.05], [s * 0.27, 0, -0.022], 0.0042, STEEL); w.strut([0, 0, 0.05], [s * 0.27, 0, 0.034], 0.0034, STEEL);
    for (let i = 0; i < 4; i++) { const x = s * (0.115 + i * 0.047), d = 0.138 - i * 0.017; w.box(0.043, 0.0032, d, [x, 0, 0.003], PANEL); for (let j = 0; j < 5; j++) w.box(0.040, 0.0044, 0.002, [x, 0, 0.003 + (j - 2) * d * 0.19], GREY); }
    w.box(0.006, 0.007, 0.085, [s * 0.282, 0, 0.004], TEAL);
  }, [0, -0.012, 0.150], [0, 0, -s * 0.42]));
  // ---- The great dish: petals on ribs. Its own axis is Y, then it leans back ----
  const lean = 0.42, F = 0.23, foot: V = [0, 0.142, -0.02], P = 20, step = (Math.PI * 2) / P, deep = (r: number) => (r * r) / (4 * F);
  k.part((w) => {
    const at = (r: number, a: number, up = 0): V => [r * Math.cos(a), deep(r) + up, r * Math.sin(a)];
    w.add(surface((u, v) => at(0.004 + u * 0.082, v * Math.PI * 2), 5, 40, false, true), WHITE); w.add(surface((u, v) => at(0.004 + u * 0.082, v * Math.PI * 2, -0.0045), 5, 40, false, true), BACK);
    for (let i = 0; i < P; i++) {
      const a = i * step, leaf = (up: number) => surface((u, v) => { const t = u, s = v * 2 - 1, r = 0.088 + (0.205 + 0.013 * (1 - s * s * s * s)) * t; return at(r, a + (s * step * (0.485 - 0.075 * t * t)), up - 0.007 * t * s * s); }, 7, 4);
      w.add(leaf(0), i % 5 === 0 ? { ...PETAL, c: [0.56, 0.55, 0.52] } : PETAL); w.add(leaf(-0.0028), BACK);
      // A rib under every petal, its joint and the rod that has opened it
      const rib = [0.05, 0.12, 0.19, 0.26, 0.300].map((r) => at(r, a, -0.0065)); for (let j = 0; j < 4; j++) w.strut(rib[j], rib[j + 1], 0.0024 - j * 0.0003, FOIL, 5); w.bead(0.0045, at(0.092, a, -0.007), STEEL); w.strut([0.028 * Math.cos(a), -0.040, 0.028 * Math.sin(a)], at(0.19, a, -0.008), 0.0011, STEEL, 4); w.bead(0.0032, at(0.300, a, -0.002), FOIL);
    }
    for (const [r, t] of [[0.088, 0.0032], [0.19, 0.0022]]) { const g = new Kit().ring(r, t, [0, 0, 0], STEEL, 60).parts[0]; g.rotateX(Math.PI / 2); g.translate(0, deep(r) - 0.008, 0); w.parts.push(g); }
    // Horn in the middle, a small mirror above it on four legs
    w.cyl(0.022, 0.016, 0.016, [0, 0.010, 0], TEAL, 'y', 24); w.cyl(0.010, 0.015, 0.040, [0, 0.036, 0], STEEL, 'y', 20); w.cyl(0.0135, 0.0135, 0.002, [0, 0.0565, 0], DARK, 'y', 20);
    for (let i = 0; i < 4; i++) { const a = (i + 0.5) * (Math.PI / 2); w.strut(at(0.165, a), [0.020 * Math.cos(a), 0.196, 0.020 * Math.sin(a)], 0.0024, STEEL); }
    w.dish(0.034, [0, 0.200, 0], [Math.PI, 0], WHITE); w.cyl(0.020, 0.012, 0.014, [0, 0.208, 0], FOIL, 'y', 20); w.ball(0.0045, [0, 0.220, 0], STROBE);
    w.cyl(0.026, 0.040, 0.030, [0, -0.028, 0], GREY, 'y', 24); w.cyl(0.030, 0.030, 0.010, [0, -0.046, 0], STEEL, 'y', 24);
  }, foot, [lean, 0, 0]);
  k.cyl(0.036, 0.026, 0.045, [0, 0.078, -0.035], GREY, 'y', 20); for (const [x, z] of [[-0.04, -0.075], [0.04, -0.075], [-0.04, 0.01], [0.04, 0.01]]) k.strut([x, 0.045, z], [x * 0.5, 0.105, -0.036 + (z + 0.035) * 0.4], 0.0034, STEEL);
  // Probe on a boom below
  k.strut([0, -0.055, -0.05], [0, -0.185, -0.075], 0.0026, STEEL); k.box(0.026, 0.022, 0.03, [0, -0.192, -0.076], FOIL); k.cyl(0.009, 0.009, 0.014, [0, -0.192, -0.097], DARK, 'z', 14); k.strut([-0.018, -0.192, -0.076], [-0.055, -0.21, -0.076], 0.0013, STEEL, 5); k.strut([0.018, -0.192, -0.076], [0.055, -0.21, -0.076], 0.0013, STEEL, 5);
  k.cyl(0.016, 0.020, 0.014, [0, -0.068, -0.225], GREY, 'y', 18); k.cyl(0.012, 0.012, 0.004, [0, -0.0765, -0.225], GLASS, 'y', 18);
  // Two wide engines side by side
  k.box(0.17, 0.055, 0.030, [0, 0, 0.283], GREY, 0.006); k.box(0.120, 0.020, 0.034, [0, 0.032, 0.283], FOIL, 0.004); k.box(0.120, 0.020, 0.034, [0, -0.032, 0.283], FOIL, 0.004);
  const eng: ShipModel['engines'] = [];
  k.both((s) => { const x = s * 0.062; k.cyl(0.020, 0.025, 0.034, [x, 0, 0.312], STEEL); k.bell(x, 0, 0.322, 0.054, 0.120, { ...STEEL, c: [0.24, 0.23, 0.24], rough: 0.42 }); for (const [r, z] of [[0.037, 0.345], [0.046, 0.376], [0.0525, 0.436]]) k.ring(r, 0.0022, [x, 0, z], z > 0.4 ? DARK : STEEL, 30); k.pipe([[x + s * 0.02, 0.022, 0.30], [x + s * 0.040, 0.026, 0.325], [x + s * 0.041, 0.018, 0.35]], 0.0035, STEEL, 10); eng.push([x, 0, 0.402, 0.043]); });
  nav(k, 0.262, -0.127, 0.150); k.ball(0.004, [0, -0.206, -0.076], STROBE);
  const c = Math.cos(lean), s = Math.sin(lean), up = (y: number, z: number): V => [0, foot[1] + y * c - z * s, foot[2] + y * s + z * c];
  return k.done(eng, [[0.090, -0.012, -0.225], [0.088, 0, 0.283]], {
    dish: up(0.050, 0), beam: [0, -0.082, -0.225],
    spots: [{ at: [0, 0.052, -0.36], out: [0, 1, 0], size: 0.045 }, { at: [0, -0.052, -0.36], out: [0, -1, 0], size: 0.045 }, { at: [0.064, 0.012, -0.21], out: [1, 0.2, 0], size: 0.045 }, { at: [-0.064, 0.012, -0.21], out: [-1, 0.2, 0], size: 0.045 }],
  }, { top: [0, up(deep(0.16), 0.16)[1], up(deep(0.16), 0.16)[2], 0.072, 1.0], side: [0.058, 0.005, -0.235, 0.045] });
}
