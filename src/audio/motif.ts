import { Rng } from '../core/rng';

/** One note of a motif: sixteenth within two bars, degree of the scale, length in sixteenths. */
export interface MotifNote { at: number; deg: number; len: number }
export interface Motif { notes: MotifNote[]; key: number }

/** The signature of an object: the same number always gives the same melody and home key. */
export function motifOf(seed: number): Motif {
  const r = new Rng((seed ^ 0x5eed) >>> 0), count = r.int(4, 7), cells = [2, 2, 3, 4, 4, 6];
  const notes: MotifNote[] = [];
  let at = r.f() < 0.3 ? 2 : 0, deg = r.pick([0, 2, 4, 4, 7]);
  const dir = r.f() < 0.5 ? 1 : -1;
  for (let i = 0; i < count && at < 28; i++) {
    const last = i === count - 1, len = last ? 32 - at : r.pick(cells);
    if (last) deg = r.pick([0, 2, 4]) + (deg > 5 ? 7 : 0);
    notes.push({ at, deg, len: Math.min(len, 10) });
    at += len;
    const leap = r.f() < 0.35 ? r.pick([3, 4, 5]) : r.pick([1, 1, 2]);
    deg += leap * (r.f() < 0.65 ? dir : -dir);
    if (deg > 9) deg -= 5; if (deg < -3) deg += 5;
  }
  return { notes, key: r.int(0, 11) };
}
export const VARIATIONS = 7;
/** The beginning always stays, so the melody remains recognizable. */
export function vary(m: MotifNote[], v: number): MotifNote[] {
  const half = Math.ceil(m.length / 2);
  switch (v) {
    case 1: return m.map((n, i) => (i < half ? n : { ...n, deg: n.deg + 7 }));
    case 2: return m.map((n, i) => (i < half ? n : { ...n, deg: 2 * m[half - 1].deg - n.deg }));
    case 3: return m.map((n) => ({ ...n, deg: n.deg + 2 }));
    case 4: return m.flatMap((n, i) => (i === half && n.len >= 4 ? [{ ...n, len: 2 }, { at: n.at + 2, deg: n.deg + 1, len: n.len - 2 }] : [n]));
    case 5: return m.slice(0, half);
    case 6: return [...m.slice(0, half), { at: Math.min(m[half].at + 4, 24), deg: m[0].deg, len: 8 }];
    default: return m;
  }
}
