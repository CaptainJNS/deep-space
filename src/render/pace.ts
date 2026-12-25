import { isCapped } from './presets';

/** What the picture can still give up or take back. */
export interface PaceEnv { scale: number; minScale: number; /** The preset may be changed by the game. */ auto: boolean; /** There is nothing lighter: the rate may be halved. */ lowest: boolean; /** Median time of a frame including the graphics card, ms. */ cost(): number }
export interface PaceMove { scale?: number; lighter?: true }

const FULL = 1000 / 60, HALF = 1000 / 30;
/**
 * Keeps the frame rate even: first the resolution goes down, then the preset, and on the lightest one the rate is halved,
 * because a steady 30 is better than jumps between 40 and 60.
 */
export class Pace {
  half = false;
  /** Smoothed length of a frame, ms. */
  worst = 16;
  private late = 0; smooth = 0; private backoff = 4; private jams = 0; private capped = 0; private clock = 0; private asked = 0; private idle = 0;
  reset() { this.worst = this.half ? HALF : 16; this.late = this.smooth = this.jams = 0; }
  /** Half the rate: this frame is skipped, the time since the last one is in ms. */
  skip(since: number) { return this.half && since < HALF - 4; }

  step(real: number, e: PaceEnv): PaceMove | null {
    const ms = real * 1000, goal = this.half ? HALF : FULL; this.clock += real;
    this.worst += (ms - this.worst) * 0.08;
    if (this.worst > goal * 1.115) { this.late += real; this.smooth = 0; } else { this.late = 0; this.smooth += real; }
    // Two very long frames in a row are felt as a jam: no time to be polite.
    this.jams = ms > 120 ? this.jams + 1 : 0;
    if (this.late > 0.9 || this.jams > 1) { const jam = this.jams > 1; this.late = 0; this.jams = 0; return this.relieve(e, goal, jam); }
    if (this.half && this.smooth > 20 && this.clock > this.asked) {
      // The heavy place is behind: 60 frames may be possible again.
      this.asked = this.clock + 20; if (e.scale > 0.99 && e.cost() < FULL * 0.6) { this.half = false; this.reset(); return null; }
    }
    if (this.smooth > this.backoff && e.scale < 0.99) {
      this.smooth = 0; const next = Math.min(1, e.scale + 0.1);
      if (this.half && e.cost() * (next / e.scale) ** 2 > HALF * 0.8) return null;
      return { scale: next };
    }
    return null;
  }
  private relieve(e: PaceEnv, goal: number, jam: boolean): PaceMove | null {
    // Some browsers show 30 frames a second to save power, however light they are: a poorer picture would not help.
    if (this.clock < this.capped) return null;
    // Measuring costs a few frames itself. With nothing left to give up it is only done to find out about such a browser.
    if (e.scale <= e.minScale + 0.01 && (e.lowest ? this.half : !e.auto || (this.worst <= 24 && !jam))) { if (this.half || this.clock < this.idle) return null; this.idle = this.clock + 20; return isCapped(this.worst, e.cost()) && e.scale < 0.99 ? { scale: 1 } : null; }
    const ms = e.cost();
    if (isCapped(this.worst, ms) && !this.half) { this.capped = this.clock + 20; return e.scale < 0.99 ? { scale: 1 } : null; }
    if (e.scale > e.minScale + 0.01) {
      this.backoff = Math.min(60, this.backoff * 1.7);
      // Straight to the size that should fit, at least one step.
      const fits = e.scale * Math.sqrt((goal * 0.85) / Math.max(ms, 1)); return { scale: Math.max(e.minScale, Math.min(e.scale - 0.1, fits)) };
    }
    if (e.lowest) { if (this.half) return null; this.half = true; this.reset(); this.asked = this.clock + 20; return { scale: Math.max(e.minScale, Math.min(1, e.scale * Math.sqrt((HALF * 0.75) / Math.max(ms, 1)))) }; }
    return e.auto && (this.worst > 24 || jam) ? { lighter: true } : null;
  }
}
