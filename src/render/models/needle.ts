import { Kit, curve, hoop, limb, skin, surface, lights, GLASS, WARM, STROBE, type ShipModel, type Mat, type V } from '../kit';

/** A thin needle that flies through its own engine: the fire burns in a ring around the tail. */
export function needle(): ShipModel {
  const k = new Kit(), PEARL: Mat = { c: [0.76, 0.63, 0.53], metal: 0.55, rough: 0.18, plain: true, paint: 1 }, INK: Mat = { c: [0.085, 0.060, 0.10], metal: 0.6, rough: 0.26, plain: true, paint: 2 }, GLOW: Mat = { c: [0.72, 0.42, 1], metal: 0, em: 3 };
  const S = curve([[-0.655, 0.0012, 0.0012, -0.004, 2], [-0.62, 0.0050, 0.0046, -0.004, 2], [-0.54, 0.0135, 0.0120, -0.003, 2], [-0.43, 0.0260, 0.0220, -0.001, 2], [-0.30, 0.0390, 0.0315, 0.001, 2], [-0.15, 0.0490, 0.0385, 0.002, 2], [0.0, 0.0530, 0.0415, 0.001, 2], [0.13, 0.0490, 0.0405, 0, 2], [0.24, 0.0370, 0.0340, 0, 2], [0.34, 0.0210, 0.0205, 0, 2], [0.42, 0.0080, 0.0080, 0, 2], [0.455, 0.0014, 0.0014, 0, 2]]);
  const hull = skin((z) => S(z) as [number, number, number, number], -0.655, 0.455), up = Math.PI / 2;
  k.add(hull.body(36, 32), PEARL);
  // Long canopy, dark throat below
  const A = -0.475, B = -0.175, half = (t: number) => 0.98 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, 0.85))), 0.7);
  k.add(hull.panel(A, B, up, half, 0.0008, 0.0065, 16, 10), GLASS); k.both((s) => k.pipe(Array.from({ length: 20 }, (_, i) => { const t = (1 - Math.cos((Math.PI * i) / 19)) / 2; return hull.at(A + (B - A) * t, up + s * half(t), 0.0012); }), 0.0014, GLOW, 28, 5));
  for (const z of [-0.385, -0.30]) { const t = (z - A) / (B - A); k.pipe(Array.from({ length: 9 }, (_, i) => { const s = i / 4 - 1; return hull.at(z, up + half(t) * s, 0.0008 + 0.0067 * (1 - s * s) * 4 * t * (1 - t)); }), 0.0013, PEARL, 10, 5); }
  k.add(hull.panel(-0.56, 0.30, -up, (t) => 0.85 * Math.pow(Math.sin(Math.PI * t), 0.5), 0.0010, 0, 20, 8), INK);
  // Light winds around the body from the bow to the ring
  k.both((s) => k.pipe(hull.line(Array.from({ length: 16 }, (_, i) => { const t = i / 15, a = -0.25 + 1.45 * Math.pow(t, 1.6); return [-0.52 + t * 0.70, s > 0 ? a : Math.PI - a]; }), 0.0005), 0.0015, GLOW, 54, 5));
  k.both((s) => { for (let i = 0; i < 6; i++) k.bead(0.0021, hull.at(-0.115 + i * 0.026, s > 0 ? 0.30 : Math.PI - 0.30, 0.0003), WARM, [1, 1, 2]); });
  // Small wings at the bow
  k.both((s) => { k.add(limb([[s * 0.026, -0.002, -0.365, 0.100, 0.0080], [s * 0.050, 0.000, -0.340, 0.058, 0.0045], [s * 0.092, 0.006, -0.300, 0.026, 0.0020]], 7, 10), { ...PEARL, paint: 2 }); });
  // ---- The ring: a closed wing. Its front edge runs in waves, far forward above and below, and the fire comes out of a slot in the back edge ----
  const R = 0.176, z1 = 0.315, front = (a: number) => 0.166 + 0.046 * Math.cos(2 * a), prof = (v: number, a: number): [number, number] => {
    // Around the section: the front edge at 0.5, the slot at both ends
    const q = v * Math.PI * 2, x = (1 - Math.cos(q)) / 2, t = 0.0135 * Math.sqrt(Math.max(0, 1 - Math.pow(x, 2.2))) + 0.0006, z = z1 - (z1 - front(a)) * x; return [(Math.sin(q) >= 0 ? t * 0.9 : -t * 1.25) - 0.010 * x * x, z];
  }, on = (a: number, z: number, lift: number): V => { const x = (z1 - z) / (z1 - front(a)), v = Math.acos(1 - 2 * x) / (Math.PI * 2), r = R + prof(lift > 0 ? v : 1 - v, a)[0] + lift; return [r * Math.cos(a), r * Math.sin(a), z]; };
  k.add(surface((u, v) => { const a = u * Math.PI * 2, [r, z] = prof(0.03 + 0.94 * v, a); return [(R + r) * Math.cos(a), (R + r) * Math.sin(a), z]; }, 60, 16, true, false), PEARL);
  k.add(hoop(R - 0.003, 0.0118, 0.016, 5, 0, Math.PI * 2, 56, 8), INK, [0, 0, z1 - 0.012]);
  // Light follows the front edge outside and inside, dark inlays lie between the lines
  for (const s of [1, -1]) { const g = surface((u, v) => { const a = u * Math.PI * 2, z = front(a) + 0.026 + 0.0026 * v; return on(a, z, s * (0.0009 + 0.0004 * Math.sin(v * Math.PI))); }, 72, 2, true, false); k.add(g, GLOW); }
  for (let i = 0; i < 2; i++) k.add(surface((u, v) => { const a = Math.PI * (i + 0.5) + (u * 2 - 1) * 0.62, w = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u * 2 - 1), 3))); return on(a, front(a) + 0.040 + (0.262 - 0.040 - front(a)) * w * v, 0.0007); }, 20, 5), INK);
  const eng: ShipModel['engines'] = [], N = 8;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + Math.PI / N, w = 0.30;
    k.slit(surface((u, v) => { const r = R - 0.003 + (v * 2 - 1) * 0.0082, b = a + (u * 2 - 1) * w; return [r * Math.cos(b), r * Math.sin(b), z1 + 0.0045]; }, 10, 4), (x, y) => Math.max(Math.abs(Math.hypot(x, y) - R + 0.003) / 0.0082, Math.pow(Math.abs(Math.atan2(Math.sin(Math.atan2(y, x) - a), Math.cos(Math.atan2(y, x) - a))) / w, 3)));
    for (const s of [-1, 1]) k.add(hoop(R - 0.003, 0.0125, 0.0055, 4, a + s * (w + 0.045) - 0.03, a + s * (w + 0.045) + 0.03, 1, 8), INK, [0, 0, z1 + 0.003]);
    eng.push([(R - 0.003) * Math.cos(a), (R - 0.003) * Math.sin(a), z1 + 0.004, 0.019]);
  }
  // Four struts bend out of the body and carry the ring
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a), at = (r: number): V => [r * c, r * s, 0];
    k.add(limb(([[0.026, 0.115, 0.210, 0.0150], [0.055, 0.145, 0.140, 0.0085], [0.100, 0.185, 0.095, 0.0058], [0.140, 0.212, 0.095, 0.0065], [0.168, 0.232, 0.118, 0.0120]] as const).map(([r, z, ch, th]) => [at(r)[0], at(r)[1], z, ch, th]), 12, 12), PEARL);
    k.pipe([[0.058, 0.082], [0.085, 0.122], [0.115, 0.153], [0.150, 0.168]].map(([r, z]) => [r * c, r * s, z] as V), 0.0014, GLOW, 10, 5);
  }
  // Fins on the ring keep it from being the same on all sides
  k.both((s) => { k.add(limb([[s * 0.180, 0, 0.262, 0.088, 0.0110], [s * 0.207, 0.004, 0.278, 0.060, 0.0058], [s * 0.250, 0.018, 0.318, 0.030, 0.0025]], 8, 10), { ...PEARL, paint: 2 }); k.pipe([[s * 0.190, 0.003, 0.224], [s * 0.208, 0.005, 0.247], [s * 0.250, 0.0185, 0.302]], 0.0012, GLOW, 8, 5); });
  k.bead(0.008, [0, -0.041, -0.06], INK, [1, 0.5, 1.4]); k.bead(0.0045, [0, -0.0438, -0.06], GLASS, [1, 0.5, 1.4]);
  lights(k, 0.252, 0.019, 0.320, 0.0038); k.bead(0.0036, [0, 0.0400, 0.128], STROBE);
  return k.done(eng, [[0.034, 0, -0.37], [0.186, 0, 0.225]], {
    beam: [0, -0.046, -0.06],
    spots: [{ at: [0, 0.0395, -0.115], out: [0, 1, 0], size: 0.030 }, { at: [0, -0.040, 0.05], out: [0, -1, 0], size: 0.034 }, { at: [0.050, 0.006, -0.05], out: [1, 0.15, 0], size: 0.032 }, { at: [-0.050, 0.006, -0.05], out: [-1, 0.15, 0], size: 0.032 }],
  }, { top: [0, 0.041, 0.030, 0.040, 1.9], side: [0.050, 0.0, 0.025, 0.030] });
}
