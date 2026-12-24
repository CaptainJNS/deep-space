import type { Kind } from './situation';

export type Drum = 'kick' | 'taiko' | 'tom' | 'timpani' | 'tick' | 'shaker' | 'dust' | 'metal' | 'clank' | 'crack' | 'rim';
export type Voice = 'piano' | 'cello' | 'violin' | 'horn' | 'organ' | 'voice' | 'glass' | 'box' | 'short' | 'saw' | 'square' | 'hollow' | 'reverse' | 'bell' | 'harp';
export type PadName = 'organ' | 'strings' | 'brass' | 'cold' | 'choir' | 'glass' | 'sub';

/** One bar of sixteenths. `arp`: digits are chord tones from low to high; drums and bass: x strong, o medium, - soft. */
export interface Rhythm { arp?: string; bass?: string; drums?: Partial<Record<Drum, string>> }
export interface Theme {
  /** Weights of the two poles (section 10): organ and strings against cold pads and arpeggios. */
  z: number; q: number;
  bpm: number;
  scale: number[];
  /** Chords as semitones above the key plus quality, see QUALITY. */
  progs: string[];
  rhythms: Rhythm[];
  pads: Partial<Record<PadName, number>>;
  /** 0 dark .. 1 brilliant. */
  bright: number;
  lead: Voice; leadOct: number; leadLevel: number;
  /** How much longer than written the notes of the motif last: 1, 2 or 4. */
  stretch: number;
  arp?: Voice; arpOct?: number; arpLevel?: number;
  /** What makes the theme recognizable; it is never quiet. */
  sig: 'lead' | 'arp' | 'drums' | 'pads';
  /** Bars in a section and bars per chord. */
  bars: number; hold: number;
  /** Swelling of the pads: depth and length in bars. */
  sway?: [number, number];
  /** Extra colours, 0..1. */
  swell?: number; fall?: number; grain?: number; echo?: number; glitch?: number; wind?: number; shimmer?: number; hits?: number;
  /** The beat follows the flashes of the pulsar. */
  sync?: boolean;
}

export const QUALITY: Record<string, number[]> = {
  M: [0, 4, 7], m: [0, 3, 7], M7: [0, 4, 7, 11], m7: [0, 3, 7, 10], M9: [0, 4, 7, 14], m9: [0, 3, 7, 14], s2: [0, 2, 7], s4: [0, 5, 7], '5': [0, 7], d: [0, 3, 6], L: [0, 4, 6, 11], '6': [0, 4, 7, 9],
};
const ION = [0, 2, 4, 5, 7, 9, 11], AEO = [0, 2, 3, 5, 7, 8, 10], DOR = [0, 2, 3, 5, 7, 9, 10], LYD = [0, 2, 4, 6, 7, 9, 11], PHR = [0, 1, 3, 5, 7, 8, 10], MIX = [0, 2, 4, 5, 7, 9, 10], HAR = [0, 2, 3, 5, 7, 8, 11], HIJ = [0, 1, 4, 5, 7, 8, 10], WHO = [0, 2, 4, 6, 8, 10];

const SUN: Theme = {
  z: 0.75, q: 0.12, bpm: 72, scale: ION, bright: 0.55, progs: ['0M 7M 9m 5M9', '0M9 4m 5M 7s4', '5M 0M 2m7 7M', '0M 5M 9m7 7s4'],
  rhythms: [{ arp: '0...2...1...2...', bass: 'x.......o.......' }, { arp: '0.2.3...1.2.3...', bass: 'x.....o.x.......' }, { arp: '0...3.2.1...3.2.', bass: 'x...........o...' }],
  pads: { strings: 1.5, organ: 1.1, sub: 0.3 }, lead: 'violin', leadOct: 1, leadLevel: 1, stretch: 2, arp: 'short', arpOct: 0, arpLevel: 0.55, sig: 'lead', bars: 8, hold: 2, sway: [0.12, 4],
};
const DWARF: Theme = {
  z: 0.4, q: 0.2, bpm: 58, scale: AEO, bright: 0.2, progs: ['0m 0m 8M 5m', '0m 3M 5m 7m', '0m9 10M 8M7 0m'],
  rhythms: [{ bass: 'o...............' }, { arp: '0...........1...', bass: '........-.......' }, { arp: '......2.........', bass: 'o.........-.....' }],
  pads: { strings: 0.22, sub: 0.45, cold: 0.10 }, lead: 'cello', leadOct: -1, leadLevel: 1.5, stretch: 2, arp: 'cello', arpOct: -1, arpLevel: 0.6, sig: 'lead', bars: 6, hold: 3,
};
const GIANT: Theme = {
  z: 1, q: 0.05, bpm: 54, scale: AEO, bright: 0.35, progs: ['0m 8M 3M 10M', '0m 5m 8M 7s4', '0m 10M 8M 5m', '0m 3M 8M7 5m9'],
  rhythms: [{ bass: 'x...............', drums: { timpani: 'x...............' } }, { bass: 'x.......o.......', drums: { timpani: 'x.........-.o...' } }, { bass: 'x...............', drums: { timpani: '........-.-.o.o.' } }],
  pads: { brass: 1, strings: 0.35, organ: 0.35, sub: 1 }, lead: 'horn', leadOct: -1, leadLevel: 1.25, stretch: 4, sig: 'pads', bars: 8, hold: 2, sway: [0.7, 2],
};
const BLUE: Theme = {
  z: 0.6, q: 0.4, bpm: 126, scale: LYD, bright: 0.95, progs: ['0M 2M 9m 5M7', '0M9 7M 2M 9m', '0M 4m 2M 7M', '9m 5M 0M 2s4'],
  rhythms: [{ arp: '0414041404140414', bass: 'x...x...x...x...' }, { arp: '0123432101234321', bass: 'x.....x...x.....' }, { arp: '4342413143424131', bass: 'x...o.x.....o.x.' }, { arp: '0240241302402413', bass: 'x.......x...x...' }],
  pads: { strings: 0.75, glass: 0.35, organ: 0.2, sub: 0.3 }, lead: 'violin', leadOct: 2, leadLevel: 0.7, stretch: 2, arp: 'short', arpOct: 1, arpLevel: 1.15, sig: 'arp', bars: 8, hold: 2,
};
const COLD: Theme = {
  z: 0.15, q: 0.95, bpm: 90, scale: DOR, bright: 0.6, progs: ['0m9 5M 0m9 10s2', '0m7 8M7 3M9 5s2', '0s2 10M 5s4 0m9'],
  rhythms: [{ arp: '3.......4.......', drums: { tick: 'x...o...x...o...' } }, { arp: '3.....4.....3...', drums: { tick: 'x.o.x.o.x.o.x.o.' } }, { arp: '......3.......4.', drums: { tick: 'x..x..x.x..x..x.' } }],
  pads: { glass: 1, cold: 0.45, sub: 0.25 }, lead: 'glass', leadOct: 2, leadLevel: 0.8, stretch: 2, arp: 'glass', arpOct: 2, arpLevel: 0.5, sig: 'pads', bars: 8, hold: 2, glitch: 0.25,
};
const PULSAR: Theme = {
  z: 0.15, q: 1, bpm: 80, scale: PHR, bright: 0.7, sync: true, progs: ['0m 0m 1M 0m', '0m 8M 10M 0m', '0m7 3M 1M7 0m'],
  rhythms: [
    { arp: '0.0.3.0.0.0.4.0.', bass: 'x.o.x.o.x.o.x.oo', drums: { kick: 'x.o.o.o.x.o.o.o.', metal: 'x.......x.......', tick: '-.o.-.o.-.o.-.oo' } },
    { arp: '0.00.0.30.00.0.4', bass: 'xoo.xoo.xoo.xoo.', drums: { kick: 'x..o..o.x..o..o.', crack: 'x.......x.......', tick: 'x-o-x-o-x-o-x-o-' } },
    { arp: '0..3..0.4..3..0.', bass: '..xo..xo..xo..xo', drums: { kick: 'xo..o...xo..o..o', metal: 'x.....-.x...-...', crack: '....o.......o...', tick: '--o---o---o---o-' } },
  ],
  pads: { cold: 0.75, sub: 0.5 }, lead: 'square', leadOct: 1, leadLevel: 0.6, stretch: 1, arp: 'saw', arpOct: 0, arpLevel: 1, sig: 'drums', bars: 8, hold: 2, glitch: 0.8,
};
const HOLE: Theme = {
  z: 0.9, q: 0.35, bpm: 50, scale: PHR, bright: 0.12, progs: ['0m 1M 0m 8m', '05 05 1M 05', '0m 6M 0m 1M7', '0m 8m 4m 0m'],
  rhythms: [{ bass: 'x...............', drums: { taiko: 'x...............' } }, { drums: { taiko: 'x.....-.........' } }, { bass: '........x.......', drums: { taiko: '............-.x.' } }],
  pads: { sub: 1.5, brass: 0.35, cold: 0.25, choir: 0.12 }, lead: 'reverse', leadOct: 0, leadLevel: 0.9, stretch: 4, sig: 'pads', bars: 6, hold: 3, swell: 1, fall: 1,
};
const TITAN: Theme = {
  z: 1, q: 0.15, bpm: 66, scale: HAR, bright: 0.8, progs: ['0m 8M 5m 7M', '0m 3M 8M 7M', '0m 10M 8M7 7s4', '0m 5m 1M 7M'],
  rhythms: [
    { arp: '0.2.1.2.0.2.1.2.', bass: 'x.......x.......', drums: { taiko: 'x...............', timpani: '............o.o.' } },
    { arp: '0.1.2.1.3.1.2.1.', bass: 'x.......o.......', drums: { taiko: 'x.....x.........', crack: '........-.......' } },
    { arp: '0...2...3...2...', bass: 'x...............', drums: { taiko: 'x.......x...x...' } },
    { arp: '3.2.1.0.3.2.1.0.', bass: 'x.....x.........', drums: { taiko: 'x.........x.....', timpani: 'o...............' } },
  ],
  pads: { organ: 2, choir: 1.7, brass: 0.6, sub: 0.6, strings: 0.4 }, lead: 'organ', leadOct: 1, leadLevel: 1.1, stretch: 2, arp: 'organ', arpOct: 1, arpLevel: 0.6, sig: 'pads', bars: 8, hold: 2, hits: 1, fall: 0.25,
};
const EARTH: Theme = {
  z: 0.55, q: 0.1, bpm: 70, scale: ION, bright: 0.4, progs: ['0M9 9m7 5M7 7s4', '0M 4m 5M7 5M7', '9m 5M 0M 7M', '5M9 0M 2m7 7M'],
  rhythms: [{ arp: '0.2.3.4.3.2.3...' }, { arp: '0...3.2...4.3...' }, { arp: '0.3.2.3.0.4.2...' }, { arp: '0.....3.4...2...' }],
  pads: { strings: 0.95, sub: 0.25 }, lead: 'piano', leadOct: 1, leadLevel: 1.25, stretch: 1, arp: 'piano', arpOct: 0, arpLevel: 0.7, sig: 'lead', bars: 8, hold: 1,
};
const OCEAN: Theme = {
  z: 0.4, q: 0.4, bpm: 84, scale: LYD, bright: 0.45, progs: ['0M7 2M 0M7 9m9', '5M7 4m7 2m9 0M9', '0M9 11m 9m7 7M'],
  rhythms: [{ arp: '0123454321234543' }, { arp: '0213243546342312' }, { arp: '01234567.6543210' }, { arp: '0241352413021324' }],
  pads: { strings: 0.35, cold: 0.3, sub: 0.35 }, lead: 'voice', leadOct: 1, leadLevel: 0.6, stretch: 4, arp: 'harp', arpOct: 0, arpLevel: 1.1, sig: 'arp', bars: 8, hold: 2, sway: [0.35, 2],
};
const ICE: Theme = {
  z: 0.15, q: 0.6, bpm: 60, scale: LYD, bright: 0.75, progs: ['0s2 2s2 0M7 9m9', '0L 7M 4m9 0s2', '9m9 0M7 2s2 7M9'],
  rhythms: [{ arp: '4.....3...5.....' }, { arp: '5...4...6...3...' }, { arp: '..6..5..4.....3.' }],
  pads: { glass: 0.55, strings: 0.15, sub: 0.2 }, lead: 'bell', leadOct: 2, leadLevel: 1.1, stretch: 2, arp: 'bell', arpOct: 1, arpLevel: 0.8, sig: 'lead', bars: 6, hold: 2, shimmer: 0.35, wind: 0.2,
};
const LAVA: Theme = {
  z: 0.75, q: 0.35, bpm: 96, scale: PHR, bright: 0.35, progs: ['0m 1M 0m 10m', '05 1M 3M 1M', '0m 6M 5m 1M'],
  rhythms: [
    { bass: 'x..x..x.x..x..x.', drums: { crack: 'x..o..x.x..o..o.', tom: '....x.......x.x.', taiko: 'x...............' } },
    { bass: 'x.x...x.x.x...x.', drums: { crack: 'x.o.x.o.x.o.xoo.', tom: '......x...x.....', taiko: 'x.......x.......' } },
    { bass: 'x.....x..x......', drums: { crack: 'x.....x..x...ooo', tom: '...x......x..x..', taiko: 'x...........x...' } },
  ],
  pads: { brass: 0.5, sub: 0.4, organ: 0.15 }, lead: 'horn', leadOct: -1, leadLevel: 0.9, stretch: 2, sig: 'drums', bars: 8, hold: 2, swell: 0.35,
};
const DESERT: Theme = {
  z: 0.3, q: 0.3, bpm: 62, scale: HIJ, bright: 0.25, progs: ['0M 1M 0M 10m', '05 05 5m 05', '0M 5m 1M 0M'],
  rhythms: [{ drums: { rim: 'x.....o...o.....' } }, { drums: { tom: '-.......-..-....', rim: '......o.........' } }, { drums: { shaker: '--.---.---.---.-' } }],
  pads: { strings: 0.18, sub: 0.5 }, lead: 'hollow', leadOct: 1, leadLevel: 1.4, stretch: 2, sig: 'lead', bars: 6, hold: 4, wind: 1,
};
const GAS: Theme = {
  z: 0.85, q: 0.15, bpm: 56, scale: MIX, bright: 0.4, progs: ['0M 10M 5M 0M', '0M9 2m7 10M 5M', '0M 3M 5M 10M', '5M7 0M 7m7 0M9'],
  rhythms: [{ bass: 'x...............' }, { arp: '0.......2.......', bass: 'x.......-.......' }, { arp: '....1.......3...', bass: 'o...............' }],
  pads: { choir: 1.35, strings: 0.4, sub: 0.7, brass: 0.15 }, lead: 'voice', leadOct: 0, leadLevel: 0.7, stretch: 4, arp: 'harp', arpOct: 0, arpLevel: 0.5, sig: 'pads', bars: 8, hold: 2, sway: [0.6, 2],
};
const ROCK: Theme = {
  z: 0.2, q: 0.3, bpm: 56, scale: DOR, bright: 0.15, progs: ['0m9 0m9 10s2 0m9', '0s2 5s2 0s2 3M7', '0m 0m 7m7 0s4'],
  rhythms: [{ arp: '3...............' }, { arp: '..........2.....' }, { drums: { rim: '......-.........' } }],
  pads: { sub: 0.22, cold: 0.10 }, lead: 'piano', leadOct: 1, leadLevel: 0.7, stretch: 4, arp: 'piano', arpOct: 1, arpLevel: 0.45, sig: 'lead', bars: 6, hold: 4, echo: 1,
};
const BELT: Theme = {
  z: 0.25, q: 0.75, bpm: 112, scale: DOR, bright: 0.45, progs: ['0m7 0m7 10M 5M', '0m 3M 0m 5M', '0s4 0m 10s2 5m7'],
  rhythms: [
    { arp: '2..1....3..2....', drums: { dust: 'x-.o--x.-o.x--o.', rim: '...x..x....x....', tick: '.x...x..x..x..x.' } },
    { arp: '....3..1.....2..', drums: { dust: 'o.x-.x-o..x-o.-x', rim: 'x....x....x...x.', shaker: '-.--.-.--.-.--.-' } },
    { arp: '1....2...3......', drums: { dust: '-xo.-x.o-.xo.-x.', metal: '......-......-..', tick: 'x..x...x..x.x...' } },
    { drums: { dust: 'x.xo.x.-xo.x.xo-', rim: '..x..x.x..x..x..', tom: '............-.o.' } },
  ],
  pads: { cold: 0.35, sub: 0.35 }, lead: 'saw', leadOct: 1, leadLevel: 0.45, stretch: 1, arp: 'square', arpOct: 0, arpLevel: 0.6, sig: 'drums', bars: 8, hold: 2, glitch: 1,
};
const COMET: Theme = {
  z: 0.25, q: 0.6, bpm: 80, scale: LYD, bright: 1, progs: ['0M9 2M 0M7 7M', '9m9 5M7 2s2 0M', '0M 11m7 9m9 2M'],
  rhythms: [{ arp: '6.5.4...6.5.3...' }, { arp: '..6.4.5.......6.' }, { arp: '6..5..4..3......' }],
  pads: { strings: 0.35, glass: 0.45 }, lead: 'glass', leadOct: 2, leadLevel: 0.6, stretch: 1, arp: 'glass', arpOct: 2, arpLevel: 0.4, sig: 'arp', bars: 8, hold: 2, shimmer: 1,
};
const NEBULA: Theme = {
  z: 0.4, q: 0.5, bpm: 60, scale: LYD, bright: 0.5, progs: ['0M7 2s2 9m9 5M7', '0s2 4m9 5M7 0L', '9m9 0M9 7s2 2m7'],
  // Without a beat: the bars only say how densely the grains fall.
  rhythms: [{ arp: '................' }, { arp: '2...............', }, { arp: '..........4.....' }],
  pads: { cold: 0.35, choir: 0.3, strings: 0.2, sub: 0.3 }, lead: 'voice', leadOct: 1, leadLevel: 0.45, stretch: 4, arp: 'reverse', arpOct: 1, arpLevel: 0.35, sig: 'pads', bars: 6, hold: 3, grain: 1, sway: [0.3, 3],
};
const CLUSTER: Theme = {
  z: 0.35, q: 0.2, bpm: 92, scale: ION, bright: 0.65, progs: ['0M 5M 0M 7M', '0M 9m 5M 7M', '0M 4m 9m 5M', '5M 7M 4m 9m'],
  rhythms: [{ arp: '0.2.3.2.4.2.3.2.' }, { arp: '0.3.4.0.3.4.0.3.' }, { arp: '4.3.2.3.4...3...' }, { arp: '0...3.4.5...4.3.' }],
  pads: { strings: 0.22, glass: 0.18 }, lead: 'box', leadOct: 2, leadLevel: 1.1, stretch: 1, arp: 'box', arpOct: 1, arpLevel: 0.75, sig: 'lead', bars: 8, hold: 1, shimmer: 0.2,
};
const GALAXY: Theme = {
  z: 0.95, q: 0.15, bpm: 76, scale: ION, bright: 0.75, progs: ['0M 2M 9m 5M7', '0M 8M 3M 10M', '9m 5M 0M 7M', '5M 7M 9m 4m'],
  rhythms: [
    { arp: '0.2.1.2.0.2.1.2.', bass: 'x.......x.......', drums: { timpani: 'x.......o.......' } },
    { arp: '0.1.2.1.3.1.2.1.', bass: 'x.....x.x.......', drums: { timpani: 'x.....o.x.....oo', taiko: 'x...............' } },
    { arp: '012.012.013.013.', bass: 'x...x...x...x...', drums: { timpani: 'x...........o.o.', shaker: '--.---.---.---.-' } },
  ],
  pads: { strings: 1.4, brass: 0.6, organ: 0.45, choir: 0.6, sub: 0.45 }, lead: 'horn', leadOct: 0, leadLevel: 1.25, stretch: 2, arp: 'short', arpOct: 0, arpLevel: 1, sig: 'pads', bars: 8, hold: 2, sway: [0.15, 4],
};
const MACHINE: Theme = {
  z: 0.6, q: 0.7, bpm: 88, scale: AEO, bright: 0.4, progs: ['0m 0m 8M 10M', '05 3M 05 10s2', '0m 6M 8M 0m', '0m7 5m 10M 8M'],
  rhythms: [
    { arp: '0.......0.......', bass: 'x.x.x.x.x.x.x.x.', drums: { clank: 'x.......o.......', tick: '..x...x...x...x.', kick: 'x.......x.......' } },
    { arp: '0...1...0...1...', bass: 'x..x..x..x..x.x.', drums: { clank: '....x.......x...', metal: 'x..............o', kick: 'x..x..x.........' } },
    { arp: '....0.......2...', bass: 'x.xxx.xxx.xxx.xx', drums: { clank: 'x.....x.....x...', tick: 'x.x.x.x.x.x.x.x.', kick: 'x...............' } },
  ],
  pads: { cold: 0.5, brass: 0.45, sub: 0.7, organ: 0.2 }, lead: 'square', leadOct: 0, leadLevel: 0.7, stretch: 2, arp: 'saw', arpOct: -1, arpLevel: 0.7, sig: 'drums', bars: 8, hold: 2, glitch: 0.2,
};
const WORM: Theme = {
  z: 0.4, q: 0.9, bpm: 68, scale: WHO, bright: 0.45, progs: ['0L 2L 4L 2L', '0M 6M 3M 9M', '0m 4m 8m 4m'],
  rhythms: [{ arp: '3.....4.....5...' }, { arp: '....4.....3.....' }, { arp: '5..4..3.........' }],
  pads: { cold: 0.45, choir: 0.35, glass: 0.3, sub: 0.6 }, lead: 'reverse', leadOct: 1, leadLevel: 1.3, stretch: 1, arp: 'reverse', arpOct: 0, arpLevel: 1, sig: 'lead', bars: 6, hold: 2, swell: 0.8, fall: 0.3, sway: [0.4, 1],
};
const VOID: Theme = {
  z: 0.1, q: 0.5, bpm: 60, scale: DOR, bright: 0.3, progs: ['0m9 8M7 5m9 0s4', '0s2 0s2 10M9 3M9', '0m7 10M 8M7 3M9'],
  rhythms: [{ arp: '................' }, { arp: '4...............' }, { arp: '........3.......' }],
  pads: { cold: 0.38, sub: 0.3, glass: 0.08 }, lead: 'glass', leadOct: 1, leadLevel: 0.35, stretch: 4, arp: 'glass', arpOct: 1, arpLevel: 0.25, sig: 'pads', bars: 8, hold: 4, wind: 0.12,
};

/** Relatives inside a group share the theme and differ in tempo, brightness or colour. */
const like = (t: Theme, o: Partial<Theme>): Theme => ({ ...t, ...o });
export const THEMES: Record<Kind, Theme> = {
  void: VOID, sunlike: SUN, redDwarf: DWARF, redGiant: GIANT, supergiant: like(GIANT, { bpm: 48, scale: HAR, pads: { brass: 1.15, organ: 0.55, strings: 0.25, sub: 1.15 }, bright: 0.5 }), blueStar: BLUE,
  whiteDwarf: COLD, neutron: like(COLD, { bpm: 104, bright: 0.8, glitch: 0.5, scale: PHR, progs: ['0m9 1M7 0m9 8M7', '0m7 10m 8M7 3M9', '05 1M 5s4 0m9'] }), pulsar: PULSAR,
  blackHole: HOLE, superHole: TITAN, quasar: like(TITAN, { bpm: 76, bright: 1, q: 0.4, shimmer: 0.4, pads: { organ: 1.9, choir: 1.4, brass: 0.9, sub: 0.55, cold: 0.5 } }),
  earthlike: EARTH, ocean: OCEAN, ice: ICE, lava: LAVA, desert: DESERT, gasGiant: GAS, iceGiant: like(GAS, { bpm: 52, scale: LYD, bright: 0.6, pads: { choir: 1.15, glass: 0.45, sub: 0.6 }, arp: 'bell', arpOct: 1 }),
  rocky: ROCK, moon: like(ROCK, { bpm: 52, scale: LYD, progs: ['0s2 0s2 2s2 0M7', '0M7 7s2 0s2 9m9', '0s4 0s2 9m7 0M9'] }), belt: BELT, comet: COMET,
  nebula: NEBULA, planetaryNebula: like(NEBULA, { bright: 0.75, shimmer: 0.3, pads: { glass: 0.4, choir: 0.2, cold: 0.25, sub: 0.2 } }),
  remnant: like(NEBULA, { scale: PHR, bright: 0.35, progs: ['0m 1M7 8M7 0m9', '0m9 6M 5m9 1M', '0s4 8M 3M7 10m'], swell: 0.4, pads: { cold: 0.5, brass: 0.35, choir: 0.25, sub: 0.6 } }),
  cluster: CLUSTER, globular: like(CLUSTER, { bpm: 80, pads: { strings: 0.45, glass: 0.3, sub: 0.2 } }), galaxy: GALAXY,
  dyson: MACHINE, swarm: like(MACHINE, { bpm: 104, bright: 0.7, glitch: 0.6, arpOct: 1, pads: { cold: 0.8, sub: 0.5 } }), ringworld: like(MACHINE, { scale: ION, bright: 0.6, progs: ['0M 5M 0M 10M', '0M 7m 5M 0M', '9m 5M 0M 7M'], pads: { strings: 0.6, brass: 0.5, organ: 0.3, sub: 0.6 }, lead: 'horn' }),
  engine: like(MACHINE, { bpm: 96, hits: 0.5, pads: { brass: 0.8, sub: 1, cold: 0.4 } }), station: like(MACHINE, { bpm: 66, bright: 0.15, echo: 0.5, pads: { cold: 0.35, sub: 0.6 } }), gate: like(MACHINE, { bpm: 80, scale: LYD, shimmer: 0.4, swell: 0.5, pads: { cold: 0.6, choir: 0.4, sub: 0.6 } }),
  wormhole: WORM,
};
export type Chord = { root: number; pcs: number[] };
/** "8M7" in key 2 → A sharp major seventh. */
export function chordOf(token: string, key: number): Chord {
  // The degree is written without separators: qualities never start with a digit except "5" and "6".
  const m = /^(1[01]|\d)(M7|M9|m7|m9|M|m|s2|s4|d|L|5|6)$/.exec(token)!;
  const root = (key + Number(m[1])) % 12;
  return { root, pcs: QUALITY[m[2]].map((x) => (root + x) % 12) };
}
