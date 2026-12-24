import { Rng } from '../core/rng';

/** Seeded gradient noise, used for terrain and textures. */
export class Noise {
  private p = new Uint8Array(512);
  constructor(seed: number) {
    const r = new Rng(seed), a = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(r.f() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    for (let i = 0; i < 512; i++) this.p[i] = a[i & 255];
  }
  /** -1..1. A power-of-two `period` up to 256 makes it tile. */
  at(x: number, y: number, z: number, period = 256): number {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), k = period - 1;
    const fx = x - xi, fy = y - yi, fz = z - zi, gx = fx - 1, gy = fy - 1, gz = fz - 1;
    const Y = yi & k, Z = zi & k, Y1 = (yi + 1) & k, Z1 = (zi + 1) & k;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10), t = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
    const p = this.p, A = p[xi & k], B = p[(xi + 1) & k];
    const AA = p[A + Y], AB = p[A + Y1], BA = p[B + Y], BB = p[B + Y1];
    let h = (p[AA + Z] & 15) * 3; const a0 = G[h] * fx + G[h + 1] * fy + G[h + 2] * fz;
    h = (p[BA + Z] & 15) * 3; const a1 = G[h] * gx + G[h + 1] * fy + G[h + 2] * fz;
    h = (p[AB + Z] & 15) * 3; const a2 = G[h] * fx + G[h + 1] * gy + G[h + 2] * fz;
    h = (p[BB + Z] & 15) * 3; const a3 = G[h] * gx + G[h + 1] * gy + G[h + 2] * fz;
    h = (p[AA + Z1] & 15) * 3; const b0 = G[h] * fx + G[h + 1] * fy + G[h + 2] * gz;
    h = (p[BA + Z1] & 15) * 3; const b1 = G[h] * gx + G[h + 1] * fy + G[h + 2] * gz;
    h = (p[AB + Z1] & 15) * 3; const b2 = G[h] * fx + G[h + 1] * gy + G[h + 2] * gz;
    h = (p[BB + Z1] & 15) * 3; const b3 = G[h] * gx + G[h + 1] * gy + G[h + 2] * gz;
    const c0 = a0 + (a1 - a0) * u, c1 = a2 + (a3 - a2) * u, d0 = b0 + (b1 - b0) * u, d1 = b2 + (b3 - b2) * u;
    const e = c0 + (c1 - c0) * v;
    return e + (d0 + (d1 - d0) * v - e) * t;
  }
  fbm(x: number, y: number, z: number, oct: number, gain = 0.5): number {
    let a = 1, s = 0, n = 0;
    for (let i = 0; i < oct; i++) { s += a * this.at(x, y, z); n += a; a *= gain; x = x * 2.03 + 11.3; y = y * 2.03 + 5.7; z = z * 2.03 + 7.1; }
    return s / n;
  }
  ridged(x: number, y: number, z: number, oct: number): number {
    let a = 1, s = 0, n = 0;
    for (let i = 0; i < oct; i++) { const v = 1 - Math.abs(this.at(x, y, z)) * 1.8; s += a * v * v * Math.sign(v); n += a; a *= 0.5; x = x * 2.1 + 3.1; y = y * 2.1 + 9.2; z = z * 2.1 + 1.7; }
    return s / n;
  }
  /** Sum of crater profiles on one scale; cells of unit size. */
  craters(x: number, y: number, z: number, amount: number): number {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), p = this.p;
    let h = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const a = p[(p[(p[(xi + i) & 255] + yi + j) & 255] + zi + k) & 255], b = p[(a + 57) & 255], c = p[(a + 131) & 255], d = p[(a + 201) & 255];
      if (d > amount * 255) continue;
      const dx = xi + i + 0.2 + (a / 255) * 0.6 - x, dy = yi + j + 0.2 + (b / 255) * 0.6 - y, dz = zi + k + 0.2 + (c / 255) * 0.6 - z;
      const r = 0.22 + (d / 255) * 0.3, q = Math.sqrt(dx * dx + dy * dy + dz * dz) / r;
      if (q > 1.6) continue;
      const bowl = q < 1 ? -0.9 * (1 - q * q) : 0, rim = Math.exp(-((q - 1) * (q - 1)) / 0.045) * 0.42;
      h += (bowl + rim) * r;
    }
    return h;
  }
}
const G = new Float64Array([
  1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1,
  0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 1, 1, 0, 0, -1, 1, -1, 1, 0, 0, -1, -1,
]);
