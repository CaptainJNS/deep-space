import { describe, expect, it } from 'vitest';
import { brassAt, MAX_SHIFT, pick, playerOf, Sampler, stringsAt, timpaniNote, type Instrument } from '../src/audio/sampler';
import manifest from '../src/audio/samples/manifest.json';

// What goes wrong here is not heard at once: a seam once in three seconds, a synthesizer in one register, silence in a browser without AAC.
const zones = Object.fromEntries(Object.entries(manifest).map(([name, list]) => [name, (list as (string | number)[][]).map(([file, midi, onset, start, end]) => ({ file: file as string, midi: midi as number, onset: onset as number, start: start as number, end: end as number }))])) as Record<Instrument, { file: string; midi: number; onset?: number; start?: number; end?: number }[]>;
const FILES = Object.keys(import.meta.glob('../src/audio/samples/*.m4a'));
const SHORT: Instrument[] = ['violinsShort', 'violasShort', 'cellosShort', 'timpani', 'piano', 'harp', 'bells', 'bassDrum', 'cymbal', 'gong'];

describe('recordings', () => {
  it('have their files, and held notes a loop behind the attack', () => {
    for (const [name, list] of Object.entries(zones)) for (const z of list) {
      expect(FILES, z.file).toContain(`../src/audio/samples/${z.file}.m4a`);
      if (SHORT.includes(name as Instrument)) expect(z.start, z.file).toBeUndefined();
      else { expect(z.start, z.file).toBeGreaterThan(z.onset! + 0.4); expect(z.end! - z.start!, z.file).toBeGreaterThan(1.5); }
    }
  });
  it('cover every note the score asks of them', () => {
    // The ranges the conductor writes over all themes.
    const asks: [string, number, number, (n: number) => Instrument | null][] = [
      ['violin', 60, 82, (n) => playerOf('violin', n)], ['cello', 36, 74, (n) => playerOf('cello', n)], ['horn', 46, 82, (n) => playerOf('horn', n)], ['short', 40, 80, (n) => playerOf('short', n)],
      ['strings', 52, 80, stringsAt], ['brass', 38, 64, brassAt], ['contrabass', 38, 52, () => 'basses'], ['tuba in the braam', 28, 39, () => 'tuba'], ['trombones in the braam', 35, 51, () => 'trombonesLoud'], ['timpani', 42, 53, () => 'timpani'],
      ['solo violin', 65, 82, (n) => playerOf('violin', n, { solo: true })], ['trumpet', 62, 82, (n) => playerOf('horn', n, { fanfare: true })],
      ['organ', 41, 82, () => 'organ'], ['piano', 44, 80, () => 'piano'], ['harp', 40, 76, () => 'harp'], ['bells', 53, 76, () => 'bells'],
    ];
    for (const [what, low, high, who] of asks) for (let n = low; n <= high; n++) {
      const z = pick(zones[who(n)!], n);
      expect(z, `${what} ${n}`).not.toBeNull(); expect(Math.abs(z!.midi - n), `${what} ${n}`).toBeLessThanOrEqual(MAX_SHIFT);
    }
  });
  it('are chosen by the nearest pitch and never bent too far', () => {
    const list = [{ midi: 60 }, { midi: 64 }, { midi: 67 }];
    expect(pick(list, 61)!.midi).toBe(60); expect(pick(list, 63)!.midi).toBe(64); expect(pick(list, 72)!.midi).toBe(67);
    expect(pick(list, 67 + MAX_SHIFT + 1)).toBeNull(); expect(pick([], 60)).toBeNull(); expect(pick(undefined, 60)).toBeNull();
    for (let pc = 0; pc < 12; pc++) { expect(timpaniNote(pc) % 12).toBe(pc); expect(timpaniNote(pc)).toBeGreaterThanOrEqual(42); expect(timpaniNote(pc)).toBeLessThan(54); }
  });
  it('leave everything to the synthesizers while they are not decoded', () => {
    // No node may be made: the context is not touched at all.
    const s = new Sampler({} as BaseAudioContext, () => 0), to = {} as AudioNode;
    for (const v of ['violin', 'cello', 'horn', 'short', 'organ', 'piano', 'harp', 'bell', 'glass'] as const) expect(s.voice(v, 64, 0, { dur: 1, level: 1 }, to), v).toBe(false);
    expect(s.note('basses', 40, 0, { dur: 1, level: 1, attack: 0.1, release: 0.2 }, to)).toBe(false);
    expect(s.shot('timpani', 45, 0, 1, 0, to)).toBe(false);
    expect(s.hold('violins', 72, 0, 1, 1, 0, to)).toBeNull();
    expect(s.zone('tuba', 34)).toBeNull();
  });
});
