import { Rng } from '../core/rng';
import type { Theme } from './themes';

/** One note: sixteenth within four bars, degree of the scale, length in sixteenths. `fit`: takes the nearest tone of the chord. */
export interface MotifNote { at: number; deg: number; len: number; fit?: boolean }

/** A5 and C6: the ceiling of all figures and of a single highest note of a melody. */
export const TOP = 81, PEAK = 84;
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Reads "degree:length" bars, see Theme.melody. */
export function notesOf(melody: string[]): MotifNote[] {
  const out: MotifNote[] = [];
  melody.forEach((bar, i) => {
    let at = i * 16;
    for (const t of bar.trim().split(/\s+/)) { const [d, l] = t.split(':'), len = Number(l); if (d !== 'r') out.push({ at, deg: Number(d), len }); at += len; }
  });
  return out;
}
/** Pitch of a degree when the theme is moved by `shift` semitones. */
export const pitchOf = (T: Theme, oct: number, shift: number, deg: number) => 55 + mod(T.key - 7, 12) + shift + 12 * oct + T.scale[mod(deg, T.scale.length)] + 12 * Math.floor(deg / T.scale.length);
export const VARIATIONS = 7;
/** Variations of a melody of four bars. All but the answer keep the first bar, so the melody remains recognizable. Notes never overlap. */
export function vary(m: MotifNote[], v: number): MotifNote[] {
  const next = (i: number) => m[i + 1]?.at ?? 64, bar = (n: MotifNote) => Math.floor(n.at / 16);
  switch (v) {
    // A passing note leads from a long note to the next one.
    case 1: return m.flatMap((n, i) => {
      const to = m[i + 1];
      if (!to || n.len < 8 || bar(n) === 0 || n.at + n.len !== to.at) return [n];
      return [{ ...n, len: n.len - 2 }, { at: n.at + n.len - 2, deg: n.deg + (to.deg > n.deg + 1 ? 1 : -1), len: 2 }];
    });
    // The second and the fourth bar come late.
    case 2: return m.map((n) => (bar(n) % 2 === 1 && n.at % 16 === 0 && n.len >= 4 ? { ...n, at: n.at + 2, len: n.len - 2 } : n));
    // Only the long notes of the later bars, held until the next one.
    case 3: { const k = m.filter((n) => bar(n) === 0 || n.len >= 4); return k.map((n, i) => (bar(n) === 0 ? n : { ...n, len: Math.min(16, (k[i + 1]?.at ?? 64) - n.at) })); }
    // Another ending: the last note steps down.
    case 4: { const n = m[m.length - 1], half = Math.floor(n.len / 4) * 2; return half < 4 ? m : [...m.slice(0, -1), { ...n, len: half }, { at: n.at + half, deg: n.deg - 2, len: n.len - half, fit: true }]; }
    // The third bar repeats the figure of the first one on another chord.
    case 5: { const one = m.filter((n) => bar(n) === 0).map((n) => ({ ...n, at: n.at + 32, deg: n.deg - 1, fit: true })); return [...m.filter((n) => bar(n) < 2).map((n) => (n.at + n.len > 32 ? { ...n, len: 32 - n.at } : n)), ...one, ...m.filter((n) => bar(n) === 3)]; }
    // The question alone: two bars, then silence.
    case 6: return m.filter((n) => bar(n) < 2);
    // The answer alone. It is only used in reply to something else.
    case 7: return m.filter((n) => bar(n) >= 2);
    default: return m.map((n, i) => (n.at + n.len > next(i) ? { ...n, len: next(i) - n.at } : n));
  }
}

const known = new Map<Theme, number[]>();
/** Keys in which the melody and all its variations stay below the ceiling: at most three semitones away from home. */
export function shiftsOf(T: Theme): number[] {
  let keys = known.get(T);
  if (!keys) {
    const lines = Array.from({ length: VARIATIONS + 1 }, (_, v) => vary(notesOf(T.melody), v));
    if (T.verse) lines.push(notesOf(T.verse.melody));
    if (T.descant) lines.push(...[T.descant.melody, T.descant.verse].map((m) => notesOf(m).map((n) => ({ ...n, deg: n.deg + (T.descant!.oct - T.leadOct) * T.scale.length }))));
    keys = [-3, -2, -1, 0, 1, 2, 3].filter((s) => lines.every((l) => { const p = l.map((n) => pitchOf(T, T.leadOct, s + (T.lift ?? 0), n.deg)); return Math.max(...p) <= (T.lift ? TOP : PEAK) && p.filter((x) => x > TOP).length <= 1; }));
    known.set(T, keys);
  }
  return keys;
}

/** What makes one object differ from another of its kind: the theme that opens, the key of every theme, the order of rhythms and variations. */
export interface Signature { take: number; shifts: number[]; turn: number }
/** The same number always gives the same signature. */
export function signatureOf(themes: Theme[], seed: number): Signature {
  const r = new Rng((seed ^ 0x5eed) >>> 0), take = r.int(0, themes.length - 1);
  return { take, shifts: themes.map((t) => { const s = shiftsOf(t); return s[r.int(0, s.length - 1)]; }), turn: r.int(0, 1e6) };
}
