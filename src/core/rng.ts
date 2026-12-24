/** Deterministic hashing and random numbers. Everything in the universe derives from these. */
export const WORLD_SEED = 0x0d5ea9;
/** Bump when generation changes, and keep the old generator for old saves (section 8.4). */
export const GENERATOR_VERSION = 1;

export function hash(...n: number[]): number {
  let h = 0x9e3779b9;
  for (const v of n) {
    let k = Math.imul(v | 0, 0xcc9e2d51);
    k = (k << 15) | (k >>> 17);
    h ^= Math.imul(k, 0x1b873593);
    h = (h << 13) | (h >>> 19);
    h = (Math.imul(h, 5) + 0xe6546b64) | 0;
  }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
export function hashStr(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return hash(h);
}

export class Rng {
  private s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  /** Uniform in [0, 1). */
  f(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) { return a + (b - a) * this.f(); }
  /** Log-uniform. */
  log(a: number, b: number) { return a * Math.pow(b / a, this.f()); }
  int(a: number, b: number) { return a + Math.floor(this.f() * (b - a + 1)); }
  seed() { return Math.floor(this.f() * 4294967296) >>> 0; }
  chance(p: number) { return this.f() < p; }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.f() * a.length)]; }
  weighted<T>(items: readonly (readonly [T, number])[]): T {
    let sum = 0;
    for (const i of items) sum += i[1];
    let r = this.f() * sum;
    for (const i of items) { r -= i[1]; if (r <= 0) return i[0]; }
    return items[items.length - 1][0];
  }
  gauss() { return Math.sqrt(-2 * Math.log(1 - this.f())) * Math.cos(6.283185307179586 * this.f()); }
  dir(): [number, number, number] {
    const z = this.range(-1, 1), a = this.range(0, 6.283185307179586), r = Math.sqrt(1 - z * z);
    return [r * Math.cos(a), z, r * Math.sin(a)];
  }
  poisson(mean: number): number {
    if (mean <= 0) return 0;
    if (mean > 30) return Math.max(0, Math.round(mean + Math.sqrt(mean) * this.gauss()));
    const l = Math.exp(-mean);
    let k = 0, p = this.f();
    while (p > l) { k++; p *= this.f(); }
    return k;
  }
}
