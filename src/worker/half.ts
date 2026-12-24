const f = new Float32Array(1), i = new Uint32Array(f.buffer);
/** Float to IEEE half. */
export function toHalf(v: number): number {
  f[0] = v;
  const x = i[0], s = (x >>> 16) & 0x8000;
  let e = ((x >>> 23) & 255) - 112;
  const m = x & 0x7fffff;
  if (e <= 0) return e < -10 ? s : s | (((m | 0x800000) >> (1 - e)) >> 13);
  if (e > 30) { e = 31; return s | 0x7bff; }
  return s | (e << 10) | (m >> 13);
}
