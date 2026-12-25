const MB = 1024 * 1024;
/** Bytes of a cube map with half-float colour. */
export const cubeBytes = (side: number, depth = false) => side * side * 6 * (depth ? 12 : 8);
/** Bytes of a half-float target. Smoothed edges keep every sample next to the finished picture. */
export const targetBytes = (w: number, h: number, samples = 0, depth = true) => w * h * (8 + (samples > 1 ? samples * (depth ? 12 : 8) : depth ? 4 : 0));

/** What the game keeps in video memory. Whatever is about to be created asks for room first, and things nobody needs go away. */
export class Vram {
  private held = new Map<string, number>(); private spares: (() => boolean)[] = [];
  /** Bytes. */
  budget = Infinity;
  get used() { let n = 0; for (const x of this.held.values()) n += x; return n; }
  hold(id: string, bytes: number) { if (bytes > 0) this.held.set(id, bytes); else this.held.delete(id); }
  drop(id: string) { this.held.delete(id); }
  clear() { this.held.clear(); }
  /** `free` lets one spare thing go and returns false when it has none left. Registered in the order in which they are given up. */
  spare(free: () => boolean) { this.spares.push(free); }
  room(bytes: number): boolean {
    for (const free of this.spares) while (this.used + bytes > this.budget && free()) { /* one thing at a time */ }
    return this.used + bytes <= this.budget;
  }
  /** The largest cube that fits, no larger than asked for. */
  cube(side: number, depth = false): number { while (side > 256 && !this.room(cubeBytes(side, depth))) side /= 2; return side; }
  report() { return { used: Math.round(this.used / MB), budget: Math.round(this.budget / MB), parts: Object.fromEntries([...this.held].map(([k, v]) => [k, +(v / MB).toFixed(1)])) }; }
}
export const megabytes = (n: number) => n * MB;
