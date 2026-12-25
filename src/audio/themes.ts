import type { CallKind, Kind, RuinKind } from './situation';

export type Drum = 'kick' | 'taiko' | 'tom' | 'timpani' | 'tick' | 'shaker' | 'dust' | 'metal' | 'clank' | 'crack' | 'rim' | 'far' | 'snare';
export type Voice = 'piano' | 'cello' | 'violin' | 'horn' | 'organ' | 'voice' | 'glass' | 'short' | 'saw' | 'hollow' | 'reverse' | 'bell' | 'harp' | 'synth' | 'pulse' | 'grit';
/** `dark` is a low choir, `drone` a deep hum on the tonic whose detuned halves beat slowly. */
export type PadName = 'organ' | 'strings' | 'brass' | 'cold' | 'choir' | 'glass' | 'sub' | 'dark' | 'drone';

/** One bar of sixteenths. `arp`: digits are chord tones from low to high; drums and bass: x strong, o medium, - soft; in the bass ^ and v are the semitones above and below the root. */
export interface Rhythm { arp?: string; bass?: string; drums?: Partial<Record<Drum, string>> }
export interface Theme {
  /** Home key, 0 = C .. 11 = B; an object moves it by up to three semitones. */
  key: number;
  /** Four bars, "degree of the scale:length in sixteenths"; 0 is the tonic, 7 the octave, r a rest. Each bar belongs to one chord of `progs`. */
  melody: string[];
  /** A second, quiet motif in the same notation: it sounds in the intro and the decline and seldom answers at the peak. Voice, octave and level for each of these places. */
  counter?: { melody: string[]; leads: [Voice, number, number][] };
  /** Weights of the two poles (section 10): organ and strings against cold pads and arpeggios. */
  z: number; q: number;
  bpm: number;
  scale: number[];
  /** Four chords each, as semitones above the key plus quality, see QUALITY. The first one is the harmony of the melody, the others are checked against it by a test. */
  progs: string[];
  rhythms: Rhythm[];
  pads: Partial<Record<PadName, number>>;
  /** 0 dark .. 1 brilliant. */
  bright: number;
  lead: Voice; leadOct: number; leadLevel: number;
  /** How much longer than written the notes of the melody last: 1 or 2. A chord lasts as many bars. */
  stretch: number;
  arp?: Voice; arpOct?: number; arpLevel?: number;
  /** Level of the plucked bass, 1 by default. */
  bassLevel?: number;
  /** What makes the theme recognizable; it is never quiet. */
  sig: 'lead' | 'arp' | 'drums' | 'pads';
  /** Level of the second voice below the melody at the peak; without it only themes of the first pole have one. */
  duet?: number; duetLead?: Voice;
  /** Swelling of the pads: depth and length in bars. */
  sway?: [number, number];
  /** Extra colours, relative to the theme. */
  swell?: number; fall?: number; grain?: number; echo?: number; glitch?: number; wind?: number; shimmer?: number;
  /** Metal that scrapes somewhere far away, now and then. */
  grind?: number;
  /** Heavy strokes on a change of chord, at most once in `every` bars, and rare distant ones. */
  hits?: number; every?: number; far?: number;
  /** 0..1: how often the melody is silent. */
  space?: number;
  /** The beat follows the flashes of the pulsar. */
  sync?: boolean;
  /** A fight: takes over with a stroke, never rests for long, rolls into its sections. `fill`: the drum of these rolls. */
  fight?: boolean; fill?: Drum;
  /** 0..1: how far the weak notes of a beat lean towards the next one; 1 is a full triplet. */
  swing?: number;
  /** Lengths of the four bars in sixteenths: the rest of a bar is cut off, so the pulse stumbles. */
  metre?: [number, number, number, number];
  /** Played by a machine: every stroke in its place and equally strong. */
  strict?: boolean;
  /** Even out the loudness of the themes and of their melodies, see GAIN. */
  gain: number; voice: number;
}
/** A theme before its loudness is evened out. */
type Draft = Omit<Theme, 'gain' | 'voice'>;

export const QUALITY: Record<string, number[]> = {
  M: [0, 4, 7], m: [0, 3, 7], M7: [0, 4, 7, 11], m7: [0, 3, 7, 10], M9: [0, 4, 7, 14], m9: [0, 3, 7, 14], s2: [0, 2, 7], s4: [0, 5, 7], '5': [0, 7], d: [0, 3, 6], L: [0, 4, 6, 11], '6': [0, 4, 7, 9],
};
const ION = [0, 2, 4, 5, 7, 9, 11], AEO = [0, 2, 3, 5, 7, 8, 10], DOR = [0, 2, 3, 5, 7, 9, 10], LYD = [0, 2, 4, 6, 7, 9, 11], PHR = [0, 1, 3, 5, 7, 8, 10], MIX = [0, 2, 4, 5, 7, 9, 10], HAR = [0, 2, 3, 5, 7, 8, 11], HIJ = [0, 1, 4, 5, 7, 8, 10];
/** Relatives inside a group share the theme and differ in tempo, brightness or colour. */
const like = (t: Draft, o: Partial<Draft>): Draft => ({ ...t, ...o });

// The numbers in the comments are the samples chosen by ear, deep-space-audio-samples/<group>/sampleN.

/** sun-like-star 5: a hymn of choir and organ. */
const SUN: Draft = {
  key: 5, melody: ['4:8 7:8', '6:8 4:8', '5:6 4:2 7:8', '8:16'],
  z: 0.85, q: 0.15, bpm: 66, scale: ION, bright: 0.55, progs: ['0M 4m 5M 7M', '9m7 0M7 2m7 7M', '5M9 7M 9m 7s4', '0M9 4m7 5M7 2s4'],
  rhythms: [{ arp: '0...2...1...2...', bass: 'x...............', drums: { taiko: 'x...............' } }, { arp: '0.....1...2.....', bass: 'x.......o.......', drums: { timpani: 'x...........-...' } }, { arp: '0.2.1.2.0.2.1.2.', bass: 'x...........o...', drums: { taiko: 'x.........-.....' } }],
  pads: { organ: 1.3, choir: 1, strings: 0.6, sub: 0.6 }, lead: 'voice', leadOct: 0, leadLevel: 0.79, stretch: 1, arp: 'organ', arpOct: 0, arpLevel: 0.4, sig: 'lead',
};
/** giant-star 4: the steps of a giant. */
const GIANT1: Draft = {
  key: 4, melody: ['0:4 0:4 2:4 4:4', '5:8 2:8', '3:4 5:4 7:8', '6:16'],
  z: 0.7, q: 0.6, bpm: 72, scale: HAR, bright: 0.5, progs: ['0m 8M 5m 7M', '8M7 5m7 2d 7M', '0m9 8m 5m7 11d'],
  rhythms: [{ arp: '0.2.1.2.0.2.1.2.', bass: 'x.......o.......', drums: { taiko: 'x...x...x.x.x...' } }, { arp: '0...2...1...2...', bass: 'x.....o.x.......', drums: { taiko: 'x.......x.......', timpani: '............o.o.' } }, { arp: '0.1.2.1.0.1.2.1.', bass: 'x...........o...', drums: { taiko: 'x...x.....x.x...' } }],
  pads: { brass: 1, cold: 0.7, strings: 0.4, sub: 1 }, lead: 'horn', leadOct: 0, leadLevel: 0.91, stretch: 1, arp: 'short', arpOct: 0, arpLevel: 0.7, sig: 'lead',
};
/** giant-star 5: cellos and a bell. */
const GIANT2: Draft = {
  key: 2, melody: ['2:8 4:8', '5:12 3:4', '4:8 2:8', '1:16'],
  z: 0.4, q: 0.3, bpm: 66, scale: DOR, bright: 0.4, progs: ['0m 5M 0m 10M', '3M 2m7 0m7 7m', '0m7 10M7 3M7 7m7'],
  rhythms: [{ arp: '0...............', bass: 'x...............', drums: { taiko: 'x...............' } }, { arp: '0.........2.....', bass: 'x.......-.......', drums: { taiko: 'x...........-...' } }, { arp: '........1.......', bass: 'x...............', drums: { timpani: 'o...............' } }],
  pads: { strings: 0.8, organ: 0.5, sub: 0.9 }, lead: 'cello', leadOct: -1, leadLevel: 1.42, stretch: 1, arp: 'bell', arpOct: 0, arpLevel: 0.5, sig: 'lead',
};
/** The giants again in a small room: no brass, hardly any drums. */
const DWARF1 = like(GIANT1, {
  z: 0.5, q: 0.25, bpm: 66, bright: 0.3, lead: 'cello', leadOct: -1, leadLevel: 1.2, arp: 'harp', arpLevel: 0.45, duet: 0.25, space: 0.2, pads: { strings: 0.55, cold: 0.3, sub: 0.55 },
  rhythms: [{ arp: '0...2...1...2...', bass: 'o...............' }, { arp: '0.......2...1...', bass: 'o.........-.....', drums: { tom: '-...............' } }, { arp: '0.....1.....2...', bass: 'o.......-.......' }],
});
const DWARF2 = like(GIANT2, {
  bpm: 60, bright: 0.28, lead: 'horn', leadOct: -1, leadLevel: 0.9, arp: 'piano', arpLevel: 0.45, space: 0.25, pads: { strings: 0.5, cold: 0.25, sub: 0.5 },
  rhythms: [{ arp: '0.......2.......', bass: 'o...............' }, { arp: '0.........1.2...', bass: 'o...............' }, { arp: '....1.......2...', bass: 'o.......-.......', drums: { tom: '-...............' } }],
});
/** blue-star 2: a sequencer full of energy. */
const BLUE: Draft = {
  key: 9, melody: ['7:6 4:6 2:4', '7:6 5:6 2:4', '6:6 4:6 2:4', '3:8 1:8'],
  z: 0.25, q: 0.9, bpm: 134, scale: AEO, bright: 0.5, progs: ['0m 8M 3M 10M', '8M7 5m7 0m7 10M', '0m9 5m 3M7 7m7', '5m9 8M9 3M 10M9'],
  rhythms: [
    { arp: '0213021302130213', bass: 'x..x..x.x..x..x.', drums: { kick: 'x...x...x...x...', tick: '..o...o...o...o.' } },
    { arp: '0123212301232123', bass: 'x.x.x.x.x.x.x.x.', drums: { kick: 'x...x...x...x...', tick: '-.o.-.o.-.o.-.o.' } },
    { arp: '0.132.130.132.13', bass: 'x..x..x...x.x...', drums: { kick: 'x...x...x..xx...', rim: '....o.......o...' } },
  ],
  pads: { cold: 1, glass: 0.3, sub: 0.5 }, lead: 'pulse', leadOct: 1, leadLevel: 1, stretch: 2, arp: 'saw', arpOct: 0, arpLevel: 0.7, sig: 'lead',
};
/** The blue star gone cold: glass in the middle register, little kick. */
const COLD = like(BLUE, {
  z: 0.2, bpm: 108, bright: 0.42, lead: 'glass', leadLevel: 1.1, arp: 'bell', arpLevel: 0.4, pads: { glass: 1, cold: 0.55, sub: 0.4 },
  rhythms: [
    { arp: '0...2...1...2...', bass: 'x.......o.......', drums: { tick: '..-...-...-...-.' } },
    { arp: '0.2...1...2.....', bass: 'x.....o.........', drums: { tick: '-...-...-...-...', kick: '-...............' } },
    { arp: '0.....2.....1...', bass: 'x...........o...', drums: { rim: '........-.......' } },
  ],
});
const NEUTRON = like(BLUE, {
  z: 0.15, bpm: 124, bright: 0.46, lead: 'glass', leadLevel: 1.1, arpLevel: 0.45, pads: { glass: 0.7, cold: 0.8, sub: 0.45 }, glitch: 0.2,
  rhythms: [
    { arp: '0.2.1.3.0.2.1.3.', bass: 'x.x.x.x.x.x.x.x.', drums: { tick: 'o.-.o.-.o.-.o.-.', kick: 'o.......-.......' } },
    { arp: '0.1.2.3.2.1.0.1.', bass: 'x..x..x.x..x..x.', drums: { tick: 'o...o...o...o...', rim: '......-.......-.' } },
    { arp: '0..1..2.0..1..3.', bass: 'x...x...x...x...', drums: { tick: '-.o.-.o.-.o.-.o.', kick: 'o...............' } },
  ],
});
/** The melody of the blue star at the pace of the flashes: two beats per flash. */
const PULSAR = like(BLUE, {
  z: 0.15, q: 1, bpm: 80, bright: 0.52, stretch: 1, sync: true, sig: 'drums', leadLevel: 1.1, arpLevel: 0.55, glitch: 0.4, pads: { cold: 0.85, sub: 0.6 },
  rhythms: [
    { arp: '0213021302130213', bass: 'x.o.x.o.x.o.x.oo', drums: { kick: 'x.o.o.o.x.o.o.o.', metal: 'x.......x.......', tick: '-.o.-.o.-.o.-.oo' } },
    { arp: '0.21.0.30.21.0.3', bass: 'xoo.xoo.xoo.xoo.', drums: { kick: 'x..o..o.x..o..o.', crack: 'x.......x.......', tick: '..o...o...o...o.' } },
    { arp: '0..2..1.3..2..1.', bass: 'x..xo..xx..xo..x', drums: { kick: 'xo..o...xo..o..o', metal: 'x.....-.x...-...', rim: '....o.......o...' } },
  ],
});
/** black-hole 1, darker and deeper: a hum that never ends, semitones in the bass, distant strokes. */
const HOLE: Draft = {
  key: 2, melody: ['7:16', '5:8 7:8', '7:4 8:4 5:8', '4:16'],
  z: 0.85, q: 0.2, bpm: 66, scale: AEO, bright: 0.2, progs: ['0m 8M 5m 7m', '0m 1M7 5m 0m', '8M 1M7 5m 7M', '0m 5m 1M7 0m'],
  rhythms: [{ arp: '0...2...1...2...', bass: 'x.........^.x...' }, { arp: '0.......2.......', bass: 'x...........v...' }, { arp: '0...1...2...1...', bass: 'x.....^.x.......' }],
  pads: { organ: 0.2, dark: 0.5, sub: 6, drone: 7 }, lead: 'organ', leadOct: 0, leadLevel: 1.17, stretch: 1, arp: 'organ', arpOct: 0, arpLevel: 0.2, sig: 'lead', bassLevel: 1.7, duet: 0.2, fall: 2, far: 3,
};
const TITAN = like(HOLE, {
  z: 1, bright: 0.42, progs: ['0m 8M 5m 7m', '0m 1M7 5m 7M', '8M 5m 1M7 0m', '0m 1M7 8M 7M'], pads: { organ: 1.2, dark: 1.1, choir: 0.7, brass: 0.45, sub: 1.6, drone: 1.6 }, bassLevel: 1.8, duet: 0.5, hits: 0.9, every: 2, far: 1, fall: 0.9,
  rhythms: [{ arp: '0.2.1.2.0.2.1.2.', bass: 'x.......x.^.x...' }, { arp: '0...2...1...2...', bass: 'x...............', drums: { timpani: '............-.o.' } }, { arp: '0.1.2.1.0.1.2.1.', bass: 'x.....^.x.......', drums: { taiko: 'x...............' } }],
});
const QUASAR = like(TITAN, {
  q: 0.4, bpm: 74, bright: 0.62, pads: { organ: 1.2, dark: 0.7, choir: 0.9, brass: 0.7, cold: 0.45, sub: 1.2, drone: 0.8 }, far: 0,
  rhythms: [{ arp: '0212021202120212', bass: 'x..x..x.x..x..x.' }, { arp: '0.2.1.2.0.2.1.2.', bass: 'x.....x.x...^...', drums: { taiko: 'x.....x.........' } }, { arp: '0121012101210121', bass: 'x...x...x...x...', drums: { timpani: '........o...o.o.' } }],
});
/** Through the hole and lighter: moving, backwards, more a riddle than a threat. */
const WORM = like(HOLE, {
  z: 0.4, q: 0.6, bpm: 84, bright: 0.42, progs: ['0m 1M7 8M 7m', '0m9 8M7 8L 7m7', '5m9 8M 1M7 0s4'], lead: 'voice', leadLevel: 0.9, arp: 'reverse', arpLevel: 0.55, bassLevel: 1, duet: 0, far: 0, fall: 0.35, echo: 0.5, grain: 0.35, swell: 0.35, sway: [0.35, 1],
  pads: { cold: 0.7, glass: 0.45, choir: 0.25, sub: 0.45, drone: 0.2 },
  rhythms: [{ arp: '..0...2...1...2.', bass: 'o.....-.o.......' }, { arp: '....2.....1.....', bass: 'o.........^.-...' }, { arp: '0.....1.....2...', bass: 'o..-......o..-..', drums: { rim: '........-.......' } }],
});
/** earth-like-planet 2: a wide horizon. */
const EARTH: Draft = {
  key: 7, melody: ['4:4 7:8 6:4', '5:12 7:4', '8:8 5:8', '6:4 8:12'],
  z: 0.85, q: 0.15, bpm: 72, scale: ION, bright: 0.55, progs: ['0M 5M 2m 7M', '0M7 9m7 2m7 7M9', '9m9 5M7 2s4 4m7', '0M7 2m7 7s2 7M'],
  rhythms: [{ arp: '0.2.1.2.0.2.1.2.', bass: 'x.......o.......', drums: { timpani: 'x.........-.o.o.' } }, { arp: '0.1.2.3.2.1.2...', bass: 'x...........o...', drums: { timpani: 'o...............' } }, { arp: '0...2.1...2.3...', bass: 'x.....o.........', drums: { timpani: 'o.......-.......' } }],
  pads: { strings: 1.3, organ: 0.4, sub: 0.4 }, lead: 'horn', leadOct: 0, leadLevel: 0.83, stretch: 1, arp: 'harp', arpOct: 0, arpLevel: 0.7, sig: 'lead',
};
/** ocean-planet 3: a choir under water. */
const OCEAN: Draft = {
  key: 0, melody: ['4:12 2:4', '3:8 5:8', '7:12 4:4', '2:16'],
  z: 0.4, q: 0.3, bpm: 66, scale: LYD, bright: 0.4, progs: ['0M7 2M 0M7 9m9', '4m7 11m7 9m7 0M9', '9m7 2M9 0M9 4m9'],
  rhythms: [{ arp: '0...1...2...3...' }, { arp: '0.1.2...3.2.1...' }, { arp: '3...2...1...2...' }],
  pads: { choir: 0.9, cold: 0.4, sub: 0.7 }, lead: 'voice', leadOct: 0, leadLevel: 0.98, stretch: 1, arp: 'harp', arpOct: 0, arpLevel: 0.35, sig: 'lead', sway: [0.4, 2], echo: 0.4,
};
/** ice-planet 2: a pulse of glass; the melody is an octave lower than in the sample. */
const ICE1: Draft = {
  key: 2, melody: ['4:4 7:4 4:8', '3:4 6:4 3:8', '2:4 6:4 4:8', '3:4 5:4 7:8'],
  z: 0.25, q: 0.9, bpm: 104, scale: DOR, bright: 0.6, progs: ['0m9 10M 3M 5M', '3M7 7m7 0m7 5M9', '5s2 10M7 3M9 2m7'],
  rhythms: [{ arp: '0.1.2...1.0.2...', bass: '..x...x...x...x.', drums: { tick: '..o...o...o...o.', kick: 'x.........o.....' } }, { arp: '0...2...1...0...', bass: 'x.....x...x.....', drums: { tick: '..o...o...o...o.' } }, { arp: '..0...1...2...1.', bass: '..x...x...x...x.', drums: { tick: '....o.......o...', kick: 'o...............' } }],
  pads: { glass: 0.6, cold: 0.6, sub: 0.45 }, lead: 'glass', leadOct: 0, leadLevel: 1.15, stretch: 1, arp: 'bell', arpOct: 0, arpLevel: 0.35, sig: 'lead', echo: 0.3,
};
/** ice-planet 3: polar night, a bell and the wind. */
const ICE2: Draft = {
  key: 9, melody: ['4:4 2:12', '7:4 5:12', '5:4 3:12', '2:4 0:12'],
  z: 0.4, q: 0.3, bpm: 66, scale: AEO, bright: 0.4, progs: ['0m9 8M7 5m9 0m', '3M7 8M7 5m7 0m9', '8M7 5m9 2d 0m9'],
  rhythms: [{}, { arp: '........2.......' }, { arp: '......1.........', bass: '-...............' }],
  pads: { glass: 0.45, strings: 0.3, sub: 0.35 }, lead: 'bell', leadOct: 1, leadLevel: 1, stretch: 1, arp: 'glass', arpOct: 0, arpLevel: 0.25, sig: 'lead', wind: 0.5, echo: 0.5,
};
/** ice-planet 4: northern lights, a voice; an octave lower than in the sample. */
const ICE3: Draft = {
  key: 5, melody: ['4:8 6:8', '8:12 5:4', '7:8 9:8', '8:16'],
  z: 0.4, q: 0.3, bpm: 72, scale: LYD, bright: 0.42, progs: ['0M7 2s2 9m9 7M', '4m7 7M9 0M9 2s2', '0M7 2M9 9m7 11m7'],
  rhythms: [{ arp: '0...2...1...2...' }, { arp: '0.......1...2...' }, { arp: '....2.....1.....' }],
  pads: { glass: 0.5, strings: 0.4, choir: 0.15, sub: 0.3 }, lead: 'voice', leadOct: 0, leadLevel: 0.9, stretch: 1, arp: 'glass', arpOct: 0, arpLevel: 0.3, sig: 'lead', shimmer: 0.35, echo: 0.3,
};
/** The polar night without an atmosphere: softer, slower and with long silences. */
const MOON = like(ICE2, {
  bpm: 58, bright: 0.28, lead: 'piano', leadOct: 0, leadLevel: 0.85, arpLevel: 0.2, wind: 0, echo: 0.9, space: 0.55, pads: { strings: 0.3, sub: 0.35, glass: 0.2 },
  rhythms: [{}, { arp: '............2...' }, { arp: '......1.........' }],
});
/** lava-planet 2: the foundry. */
const LAVA1: Draft = {
  key: 0, melody: ['0:3 0:3 1:2 0:8', '0:3 0:3 3:2 2:8', '1:3 1:3 3:2 1:8', '-1:6 1:10'],
  z: 0.25, q: 0.9, bpm: 104, scale: PHR, bright: 0.5, progs: ['0m 0m 1M 10m', '05 8M 1M 7d', '5m 0m 1M7 10m7'],
  rhythms: [
    { arp: '0213021302130213', bass: 'x.x.x.x.x.x.x.x.', drums: { kick: 'x...x...x...x...', crack: '....x.......x...', clank: '..............o.' } },
    { arp: '0.210.210.210.21', bass: 'x..x..x.x..x..x.', drums: { kick: 'x...x...x...x...', crack: '....x.....x.x...', clank: 'o...............' } },
    { arp: '0021002100210021', bass: 'x.x.x.x.x.x.^.x.', drums: { kick: 'x.....x.x.......', crack: '....x.......x...', tom: '..........o...o.' } },
  ],
  pads: { cold: 0.7, brass: 0.3, sub: 0.8 }, lead: 'pulse', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'saw', arpOct: -1, arpLevel: 0.7, sig: 'lead', glitch: 0.4,
};
/** lava-planet 4: an eruption, choir and organ. */
const LAVA2: Draft = {
  key: 4, melody: ['4:4 5:4 4:4 2:4', '7:12 5:4', '5:4 7:4 5:4 3:4', '6:16'],
  z: 0.7, q: 0.6, bpm: 92, scale: HAR, bright: 0.5, progs: ['0m 8M 5m 7M', '8M7 5m7 2d 7M', '5m9 8M 5m7 11d'],
  rhythms: [{ arp: '0.2.1.2.0.2.1.2.', bass: 'x..x..x.x..x..x.', drums: { taiko: 'x.....x.........', timpani: '............o.o.' } }, { arp: '0.1.2.1.0.1.2.1.', bass: 'x..x..x...x.x...', drums: { taiko: 'x.........x.....', tom: '......o.....o...' } }, { arp: '0..2..1.0..2..1.', bass: 'x.....x.x.....x.', drums: { taiko: 'x.....x...x.....' } }],
  pads: { choir: 1, organ: 1, brass: 0.7, sub: 0.8 }, lead: 'voice', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'short', arpOct: 0, arpLevel: 0.8, sig: 'lead', hits: 0.4,
};
/** desert-planet 1: a flute over the dunes. */
const DESERT: Draft = {
  key: 2, melody: ['4:6 5:1 4:1 2:8', '3:4 1:4 3:8', '2:4 1:2 0:2 2:8', '1:4 -1:12'],
  z: 0.4, q: 0.3, bpm: 72, scale: HIJ, bright: 0.4, progs: ['0M 1M 0M 10m', '05 10m7 0M 16', '0M 1M7 1m 10m'],
  rhythms: [{ arp: '0.....2.....1...', drums: { rim: 'x.....o...o.....' } }, { arp: '0...1.....2.....', drums: { rim: 'x.......o.......', tom: '-.....-...-.....' } }, { arp: '0.......2...1...', drums: { rim: 'x...o.....o.....', shaker: '....-.......-...' } }],
  pads: { strings: 0.4, sub: 0.6 }, lead: 'hollow', leadOct: 1, leadLevel: 1, stretch: 1, arp: 'harp', arpOct: 0, arpLevel: 0.4, sig: 'lead', wind: 0.6,
};
/** The same line on bare stone: no eastern scale, almost no wind, dry knocks. */
const ROCK = like(DESERT, {
  bpm: 66, scale: DOR, bright: 0.26, progs: ['0m9 10M 0m7 7m', '3M7 2m7 0m9 10M', '0m7 7m7 3M 10M9'], leadOct: 0, leadLevel: 0.95, arp: 'piano', arpLevel: 0.35, wind: 0.08, space: 0.3, pads: { strings: 0.3, sub: 0.45 },
  rhythms: [{ arp: '0.........2.....', drums: { rim: 'o.........-.....' } }, { arp: '......1.........', drums: { rim: '........o.......', dust: '-.....-.......-.' } }, { arp: '0...........1...', drums: { tom: '-...............', rim: '......-.........' } }],
});
/** gas-giant 1, a little grander: brass, a wider choir and a second voice, but no wall of sound. */
const GAS1: Draft = {
  key: 2, melody: ['0:8 4:8', '6:12 3:4', '5:8 7:8', '4:16'],
  z: 0.9, q: 0.15, bpm: 66, scale: MIX, bright: 0.55, progs: ['0M 10M 5M 0M', '0M 7m 2m7 0M9', '5M 7m7 10M7 0M'],
  rhythms: [{ arp: '0.2.1.2.0.2.1.2.', bass: 'x.......o.......', drums: { timpani: 'x.........-.o.o.' } }, { arp: '0...2...1...2...', bass: 'x.......o...o...', drums: { timpani: 'x...............' } }, { arp: '0.1.2.1.0.1.2.1.', bass: 'x...........o...', drums: { timpani: 'x.......-...-.o.' } }],
  pads: { choir: 1.15, strings: 0.7, organ: 0.7, brass: 0.45, sub: 0.95 }, lead: 'horn', leadOct: 0, leadLevel: 0.95, stretch: 1, arp: 'short', arpOct: 0, arpLevel: 0.45, sig: 'lead', duet: 0.5, hits: 0.3, every: 4,
};
/** gas-giant 2, a little grander: a choir, brass and a horn below the melody. */
const GAS2: Draft = {
  key: 0, melody: ['4:12 2:4', '3:12 1:4', '2:8 6:8', '5:12 3:4'],
  z: 0.45, q: 0.8, bpm: 84, scale: DOR, bright: 0.5, progs: ['0m 10M 3M 5M', '3M7 2m7 0m7 5M9', '0m9 5M 3M7 2m7'],
  rhythms: [{ arp: '0..2..1.0..2..1.', bass: '..x...x...x...x.', drums: { kick: 'x.........x.....', rim: '........x.......', tick: '..-...-...-...-.' } }, { arp: '0.1.2.1.0.1.2.1.', bass: 'x.....x.x.....x.', drums: { kick: 'x.......x.......', tick: '....-.......-...' } }, { arp: '0..1..2...1..2..', bass: '..x...x...x...x.', drums: { kick: 'x.........x.....', timpani: '............o.o.' } }],
  pads: { cold: 1.1, choir: 0.5, brass: 0.4, sub: 1.05 }, lead: 'glass', leadOct: 1, leadLevel: 1, stretch: 1, arp: 'saw', arpOct: 0, arpLevel: 0.45, sig: 'lead', duet: 0.45, duetLead: 'horn', hits: 0.3, every: 4, sway: [0.35, 1],
};
/** asteroid-belt 2: a broken beat. */
const BELT: Draft = {
  key: 9, melody: ['4:3 2:3 0:10', '5:3 4:3 2:10', '4:3 7:3 4:10', '3:6 1:10'],
  z: 0.25, q: 0.9, bpm: 112, scale: AEO, bright: 0.5, progs: ['0m 8M 0m 10M', '8M7 5m7 3M 10M', '0m7 8M 7m 10M9', '05 8M7 3M7 7m7'],
  rhythms: [
    { arp: '0213021302130213', bass: 'x.x.x.x.x.x.x.x.', drums: { kick: 'x..x....x.x.....', rim: '....x.......x...', tick: 'o.o.o.o.o.o.o.o.' } },
    { arp: '0.1302.10.1302.1', bass: 'x..x..x...x.x...', drums: { kick: 'x.....x..x......', rim: '....x......x..x.', dust: '-..-..-...-..-..' } },
    { arp: '01.201.301.201.3', bass: 'x.xx..x.x.xx..x.', drums: { kick: 'x.x....x..x.....', rim: '....x..-....x...', tick: '..o...o...o...o.' } },
  ],
  pads: { cold: 0.7, sub: 0.5 }, lead: 'pulse', leadOct: 1, leadLevel: 0.95, stretch: 1, arp: 'saw', arpOct: 0, arpLevel: 0.6, sig: 'lead', glitch: 0.7,
};
/** comet 1: the flight of a violin; an octave lower than in the sample. */
const COMET1: Draft = {
  key: 2, melody: ['7:4 8:4 9:8', '8:4 6:4 4:8', '5:4 7:4 9:8', '8:16'],
  z: 0.85, q: 0.15, bpm: 132, scale: LYD, bright: 0.55, progs: ['0M 7M 9m 2M', '9m7 4m7 2M9 7M7', '0M7 7M7 9m9 11m7'],
  rhythms: [{ arp: '0121012101210121', bass: 'x.......o.......' }, { arp: '0.12.0120.12.012', bass: 'x.....o.x.......' }, { arp: '0.1.2.1.0.1.2.1.', bass: 'x...........o...' }],
  pads: { strings: 0.65, glass: 0.25, sub: 0.35 }, lead: 'violin', leadOct: 0, leadLevel: 1.2, stretch: 2, arp: 'harp', arpOct: 0, arpLevel: 0.6, sig: 'lead', shimmer: 0.25, echo: 0.3,
};
/** comet 4: once in a hundred years, a voice above a pulse; an octave lower than in the sample. */
const COMET2: Draft = {
  key: 5, melody: ['7:12 6:4', '4:12 6:4', '7:8 9:8', '7:16'],
  z: 0.7, q: 0.6, bpm: 92, scale: ION, bright: 0.5, progs: ['0M 7M 9m 5M', '9m9 4m7 5M7 0M9', '0M7 7M 5M7 2m7'],
  rhythms: [{ arp: '0.2.1.2.0.2.1.2.', bass: 'x.x.x.x.x.x.x.x.', drums: { kick: 'o.........-.....', tick: '....-.......-...' } }, { arp: '0...2...1...2...', bass: 'x..x..x.x..x..x.', drums: { kick: 'o...............', tick: '....-.......-...' } }, { arp: '0.1...2.0.1...2.', bass: 'x.x...x.x.x...x.', drums: { kick: 'o.........-.....' } }],
  pads: { strings: 0.55, cold: 0.5, glass: 0.2, sub: 0.45 }, lead: 'voice', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'piano', arpOct: 0, arpLevel: 0.35, sig: 'lead', shimmer: 0.25, echo: 0.3,
};
/** nebula 1: the cradle of stars, choir and strings. */
const NEBULA1: Draft = {
  key: 2, melody: ['2:8 4:8', '5:12 3:4', '7:8 5:8', '4:16'],
  z: 0.85, q: 0.15, bpm: 66, scale: LYD, bright: 0.55, progs: ['0M 2M 9m 0M', '4m7 2M9 9m7 7M', '0M7 11m7 9m9 4m7'],
  rhythms: [{ arp: '0...2...1...2...', bass: 'x...............' }, { arp: '0.....1...2.....', bass: 'x...............' }, { arp: '0...1...2...3...', bass: 'x.......-.......' }],
  pads: { choir: 1, strings: 1, organ: 0.4, sub: 0.5 }, lead: 'violin', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'harp', arpOct: 0, arpLevel: 0.6, sig: 'lead', grain: 0.2,
};
/** nebula 2: a glowing mist. */
const NEBULA2: Draft = {
  key: 9, melody: ['4:12 6:4', '5:8 7:8', '4:12 2:4', '3:16'],
  z: 0.25, q: 0.9, bpm: 84, scale: DOR, bright: 0.5, progs: ['0m9 5M 0m9 10M', '3M7 2m7 0m7 5M9', '7m7 5M 3M7 2m7'],
  rhythms: [{ arp: '0..2..1.0..2..1.', bass: '..x...x...x...x.', drums: { kick: 'x.........x.....', rim: '........x.......', tick: '..-...-...-...-.' } }, { arp: '0..1..2...1..2..', bass: 'x.....x...x.....', drums: { kick: 'x...............', rim: '........o.......' } }, { arp: '0.2...1.0.2...1.', bass: '..x...x...x...x.', drums: { kick: 'x.........o.....', tick: '....-.......-...' } }],
  pads: { cold: 1.2, glass: 0.3, sub: 0.6 }, lead: 'glass', leadOct: 1, leadLevel: 1.1, stretch: 1, arp: 'saw', arpOct: 0, arpLevel: 0.35, sig: 'lead', grain: 0.5,
};
/** nebula 3: pure ambient; an octave lower than in the sample. */
const NEBULA3: Draft = {
  key: 5, melody: ['4:16', '6:16', '5:8 8:8', '7:16'],
  z: 0.4, q: 0.3, bpm: 66, scale: LYD, bright: 0.4, progs: ['0M7 4m9 2s2 0M7', '9m7 0L 7M9 9m9', '4m7 7M7 2M9 0M9'],
  rhythms: [{}, { arp: '........1.......' }, { arp: '0.........2.....' }],
  pads: { strings: 0.6, cold: 0.45, choir: 0.2, sub: 0.4 }, lead: 'voice', leadOct: 0, leadLevel: 0.85, stretch: 1, arp: 'harp', arpOct: 0, arpLevel: 0.25, sig: 'lead', grain: 0.6,
};
/** nebula 4: after the explosion, a cello over a dark pad. */
const NEBULA4: Draft = {
  key: 2, melody: ['4:8 3:4 2:4', '3:8 1:8', '2:4 4:4 5:8', '4:16'],
  z: 0.7, q: 0.6, bpm: 72, scale: PHR, bright: 0.5, progs: ['0m 1M 8M 0m', '0m7 10m7 5m7 0m', '3M 1M7 8M7 7d'],
  rhythms: [{ arp: '0.2.1.2.0.2.1.2.', bass: 'x.......o.......', drums: { taiko: 'x...............' } }, { arp: '0...2...1...2...', bass: 'x.........^.....', drums: { taiko: 'x...............' } }, { arp: '0.1.2...0.1.2...', bass: 'x.......o.......', drums: { taiko: 'x.........-.....' } }],
  pads: { cold: 0.9, brass: 0.4, choir: 0.3, sub: 0.8 }, lead: 'cello', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'short', arpOct: 0, arpLevel: 0.4, sig: 'lead', grain: 0.3, swell: 0.4,
};
/** The nebulae condensed into stars: clear separate tones instead of a haze, no drums, a muted twinkle of bells. */
const TWINKLE: Rhythm[] = [{ arp: '0.2...1.3...2...', bass: 'o...............' }, { arp: '..1.3...2.1...3.', bass: 'o.......-.......' }, { arp: '2...3.1...2.3...', bass: 'o...............' }];
const STARS = { bright: 0.62, arp: 'bell' as Voice, arpOct: 0, arpLevel: 0.42, rhythms: TWINKLE, grain: 0, swell: 0, shimmer: 0.6 };
const CLUSTER = [
  like(NEBULA1, { ...STARS, bpm: 72, lead: 'piano', pads: { strings: 0.8, glass: 0.4, choir: 0.4, sub: 0.35 } }), like(NEBULA2, { ...STARS, z: 0.4, q: 0.5, lead: 'bell', pads: { cold: 0.5, glass: 0.6, strings: 0.3, sub: 0.4 } }),
  like(NEBULA3, { ...STARS, bpm: 72, lead: 'violin', leadLevel: 1.1, pads: { strings: 0.3, glass: 0.5, sub: 0.35 } }),
  // Without the dark second degree.
  like(NEBULA4, { ...STARS, z: 0.5, q: 0.3, bpm: 76, lead: 'glass', scale: AEO, progs: ['0m9 10M 8M7 0m7', '3M 7m7 8M7 3M9', '0m7 10M9 8M7 7m7'], pads: { strings: 0.6, glass: 0.45, cold: 0.3, sub: 0.4 } }),
];
/** galaxy 5: the arrival, with a quiet question that belongs to nobody. */
const GALAXY: Draft = {
  key: 2, melody: ['0:4 2:4 4:8', '6:4 4:4 2:8', '3:4 6:4 8:8', '7:16'],
  counter: { melody: ['r:8 4:8', '3:2 2:6 r:8', 'r:8 3:4 1:4', '5:12 r:4'], leads: [['voice', 0, 0.95], ['cello', -1, 1.5], ['glass', 0, 0.9]] },
  z: 0.7, q: 0.6, bpm: 100, scale: AEO, bright: 0.5, progs: ['0m 3M 10M 8M', '8M7 0m7 10M 5m', '0m9 3M7 7m7 8M9', '0m 3M 10M9 1M7'],
  rhythms: [{ arp: '0213021302130213', bass: 'x..x..x.x..x..x.', drums: { taiko: 'x...x...x.x.x...' } }, { arp: '0123012301230123', bass: 'x..x..x.x.x.x...', drums: { taiko: 'x.....x.x...x...', timpani: '..............o.' } }, { arp: '0212031202120312', bass: 'x.....x.x.....x.', drums: { taiko: 'x...x.....x.x.x.' } }],
  pads: { brass: 0.8, cold: 1, strings: 0.8, sub: 0.7 }, lead: 'horn', leadOct: 0, leadLevel: 0.95, stretch: 1, arp: 'short', arpOct: 0, arpLevel: 0.9, sig: 'lead',
};
/** megastructure 4, grander and a little sinister: low choir and brass, strokes on the chords, foreign minor chords. */
const MACHINE: Draft = {
  key: 2, melody: ['4:4 0:4 4:8', '5:4 0:4 5:8', '6:4 2:4 6:8', '8:4 6:4 3:8'],
  z: 0.8, q: 0.6, bpm: 96, scale: DOR, bright: 0.48, progs: ['0m 5M 3M 10M', '0m 9d 3M 7m', '0m7 5M 3m 10M', '3M 2m7 0m7 7m7'],
  rhythms: [
    { arp: '0213021302130213', bass: 'x.x.x.x.x.x.x.x.', drums: { kick: 'x.........x.....', rim: '........x.......', tick: '..-...-...-...-.' } },
    { arp: '0123012301230123', bass: 'x.x.x.x.x.x.^.x.', drums: { kick: 'x.......x.......', clank: '........o.......', tick: '..-...-...-...-.' } },
    { arp: '0213021302130213', bass: 'x..x..x.x..x..x.', drums: { kick: 'x.........x.....', clank: '..............o.', rim: '....-.......-...' } },
  ],
  pads: { organ: 1.3, dark: 0.6, brass: 0.55, cold: 0.6, sub: 0.85 }, lead: 'organ', leadOct: 0, leadLevel: 1.15, stretch: 1, arp: 'saw', arpOct: 0, arpLevel: 0.55, sig: 'lead', duet: 0.45, duetLead: 'horn', hits: 0.8, every: 2,
};
// All megastructures share the melody, the mark of their builders. Everything else tells them apart.
/** Swarm: thousands of mirrors, a fast broken sequencer and a synthesizer, no organ. */
const SWARM = like(MACHINE, {
  z: 0.25, q: 0.95, bpm: 116, bright: 0.56, progs: ['0m 5M 3M 10M', '3M7 2m7 0m7 7m7', '0m9 5M9 3M9 10M9'], pads: { cold: 1, glass: 0.35, sub: 0.6 }, lead: 'synth', leadLevel: 0.9, arpLevel: 0.75, duet: 0, hits: 0, glitch: 0.5, sway: [0.25, 1],
  rhythms: [
    { arp: '02.13.02130.21.3', bass: 'x..x..x...x..x..', drums: { kick: 'x.....x...x.....', tick: 'o.-.o.-.o.-.o.-.' } },
    { arp: '0.21.30.21.30.21', bass: 'x.x...x.x.x...x.', drums: { kick: 'x...x...x...x...', rim: '...-..-....-..-.' } },
    { arp: '031.0213.0310.21', bass: '..x..x.x..x..x.x', drums: { kick: 'x..x......x.....', tick: '..o...o...o...o.', dust: '.-...-..-...-..-' } },
  ],
});
/** Ringworld: a horizon that bends upwards, horn and strings in major, broad and slow. */
const RING = like(MACHINE, {
  z: 0.9, q: 0.1, bpm: 76, scale: ION, bright: 0.6, progs: ['0M 5M 4m 7M', '0M9 9m7 0M7 7M9', '5M9 2m7 9m9 7M'], pads: { strings: 1.2, choir: 0.45, organ: 0.35, brass: 0.3, sub: 0.6 }, lead: 'horn', leadLevel: 0.9, arp: 'harp', arpLevel: 0.6, duetLead: 'cello', hits: 0.25, every: 4, sway: [0.2, 4],
  rhythms: [
    { arp: '0.1.2.3.2.1.2.1.', bass: 'x...............', drums: { timpani: 'x...........-...' } },
    { arp: '0...1...2...3...', bass: 'x.......o.......', drums: { timpani: 'o...............' } },
    { arp: '0.2.3.2.1.2.3...', bass: 'x...........o...', drums: { timpani: 'x.........-.o...' } },
  ],
});
/** Stellar engine: iron, brass and a bass that pushes forward. */
const ENGINE = like(MACHINE, {
  z: 0.7, q: 0.75, bpm: 100, scale: AEO, bright: 0.44, progs: ['0m 8M 3M 10M', '05 5m7 0m7 7m', '8M7 8M 3m 10M'], pads: { brass: 1.1, dark: 0.5, cold: 0.45, sub: 1.1 }, lead: 'horn', leadLevel: 1, arp: 'saw', arpOct: -1, arpLevel: 0.7, bassLevel: 1.5, duetLead: 'horn', hits: 1, every: 2,
  rhythms: [
    { arp: '0.0.1.0.0.0.2.0.', bass: 'xxoxxxoxxxoxxxox', drums: { kick: 'x...x...x...x...', clank: '....x.......x...', crack: '..........o...o.' } },
    { arp: '0..0..1.0..0..2.', bass: 'x..xx.x.x..xx.x.', drums: { kick: 'x..x..x.x..x..x.', clank: 'x.......x.......', tom: '............o.o.' } },
    { arp: '0.1.0...0.2.0...', bass: 'x.xxx.xxx.xxx.^x', drums: { taiko: 'x.....x...x.....', clank: '....o.......o..o', crack: 'x.......x.......' } },
  ],
});
/** Station: nobody answers. A piano with a long echo, no drums at all. */
const STATION = like(MACHINE, {
  z: 0.35, q: 0.35, bpm: 63, bright: 0.3, progs: ['0m9 5M 3M7 7m7', '7m7 2m7 0m7 10M7', '3M7 7m9 3M9 0m9'], pads: { cold: 0.35, strings: 0.2, sub: 0.45 }, lead: 'piano', leadLevel: 0.9, arp: 'glass', arpLevel: 0.25, duet: 0, hits: 0, far: 0.15, echo: 0.9, space: 0.4, wind: 0.05,
  rhythms: [{ arp: '........2.......' }, { arp: '0...........1...' }, { arp: '......1.........', bass: '-...............' }],
});
/** Gate: low voices in the dark and sounds that run backwards. */
const GATE = like(MACHINE, {
  z: 0.7, q: 0.4, bpm: 69, bright: 0.32, progs: ['0m 9d 3m 7m', '0m9 5M 0m7 10M7', '3M 2m7 3m 0m9'], pads: { dark: 1.3, brass: 0.3, sub: 0.9, drone: 0.9 }, lead: 'voice', leadOct: -1, leadLevel: 1, arp: 'reverse', arpLevel: 0.45, duet: 0, hits: 0, far: 0.6, swell: 0.4, fall: 0.3, echo: 0.4, sway: [0.35, 2],
  rhythms: [{ arp: '....2.......1...', bass: 'x...............' }, { arp: '0.........2.....', bass: 'x.........^.....' }, { arp: '..1.....2.....0.', bass: 'x...........v...' }],
});
/** open-space 1: a distant horn above an organ. */
const VOID1: Draft = {
  key: 2, melody: ['4:12 r:4', '5:8 4:4 2:4', '4:12 2:4', '1:16'],
  z: 0.4, q: 0.3, bpm: 66, scale: AEO, bright: 0.4, progs: ['0m 8M 3M 10M', '3M7 5m9 0m9 7m', '7m7 8M7 3M 0s2'],
  rhythms: [{ arp: '0.......2.......' }, { arp: '0.........1.....' }, { arp: '....2.......1...' }],
  pads: { organ: 1, strings: 0.4, sub: 0.4 }, lead: 'horn', leadOct: 0, leadLevel: 0.47, stretch: 1, arp: 'harp', arpOct: 0, arpLevel: 0.4, sig: 'lead', space: 0.4,
};
/** open-space 2: lights of the instruments, a slow sequencer. */
const VOID2: Draft = {
  key: 9, melody: ['0:4 4:8 3:4', '2:12 r:4', '3:4 5:8 4:4', '4:4 2:4 0:8'],
  z: 0.25, q: 0.9, bpm: 84, scale: DOR, bright: 0.5, progs: ['0m 3M 5M 0m', '0m7 3M7 2m7 5s2', '5M9 0m9 10M7 0m7'],
  rhythms: [{ arp: '0.1.2.4.3.2.1.2.', bass: '..x...x...x...x.', drums: { kick: 'o.........-.....', tick: '....-.......-...' } }, { arp: '0.2.1.3.2.1.0...', bass: '..x.....x.....x.', drums: { kick: 'o...............', tick: '....-.......-...' } }, { arp: '0...1.2...3.2...', bass: '..x...x...x...x.', drums: { kick: 'o.........-.....' } }],
  pads: { cold: 0.9, sub: 0.5 }, lead: 'glass', leadOct: 1, leadLevel: 0.63, stretch: 1, arp: 'saw', arpOct: 0, arpLevel: 0.4, sig: 'lead', space: 0.4,
};
/** open-space 3: a piano in the void. */
const VOID3: Draft = {
  key: 2, melody: ['4:4 r:4 2:8', '6:6 4:2 2:8', '5:12 4:4', '3:16'],
  z: 0.4, q: 0.3, bpm: 66, scale: ION, bright: 0.4, progs: ['0M9 4m7 5M7 5M7', '9m7 0M7 2m7 5M9', '4m7 9m9 5M7 2m9'],
  rhythms: [{}, { arp: '........0.......' }, { arp: '..........1.....' }],
  pads: { strings: 0.35, sub: 0.25 }, lead: 'piano', leadOct: 0, leadLevel: 0.63, stretch: 1, arp: 'piano', arpOct: -1, arpLevel: 0.25, sig: 'lead', echo: 0.8, space: 0.4,
};
/** open-space 4: a cello and a pulse. */
const VOID4: Draft = {
  key: 4, melody: ['r:4 0:4 2:4 4:4', '3:12 5:4', '7:8 5:8', '4:16'],
  z: 0.7, q: 0.6, bpm: 72, scale: AEO, bright: 0.5, progs: ['0m 5m 8M 7m', '8M7 2d 5m7 0m9', '0m9 5m7 8M9 3M7'],
  rhythms: [{ arp: '4.......3.......', bass: 'x.x.x.x.x.x.x.x.' }, { arp: '3...........4...', bass: 'x.x.x.x.x.x.x.x.' }, { arp: '....3.......2...', bass: 'x..x..x.x..x..x.' }],
  pads: { cold: 0.6, strings: 0.4, sub: 0.6 }, lead: 'cello', leadOct: -1, leadLevel: 0.9, stretch: 1, arp: 'glass', arpOct: 0, arpLevel: 0.35, sig: 'lead', space: 0.4,
};
/** open-space 5: a voice and a glow; an octave lower than in the sample. */
const VOID5: Draft = {
  key: 5, melody: ['4:16', '5:8 3:8', '4:8 7:8', '6:16'],
  z: 0.4, q: 0.3, bpm: 66, scale: LYD, bright: 0.4, progs: ['0M 2M 0M 4m', '4m7 11m7 9m7 7M', '0M9 2M9 9m7 0L'],
  rhythms: [{}, { arp: '........2.......' }, { arp: '....1...........' }],
  pads: { glass: 0.4, strings: 0.35, choir: 0.2, sub: 0.35 }, lead: 'voice', leadOct: 0, leadLevel: 0.65, stretch: 1, arp: 'glass', arpOct: 0, arpLevel: 0.2, sig: 'lead', shimmer: 0.2, wind: 0.15, space: 0.4,
};


// ---- What is left of the megastructures: the melody of the builders, slower, quieter and full of holes, as if the mechanism could not start ----
/** Destroyed: shreds of the melody above a dull hum, distant strokes and the grinding of metal. No rhythm is left. */
const ruin = (t: Draft, o: Partial<Draft>): Draft => like(t, {
  z: 0.4, q: 0.2, bpm: Math.round(t.bpm * 0.72), bright: 0.2, melody: ['4:4 0:4 r:8', 'r:4 0:4 5:8', '6:4 r:12', 'r:8 3:8'], pads: { drone: 1.8, sub: 0.35, dark: 0.35 }, arpLevel: 0.22, bassLevel: 0.6, duet: 0, hits: 0, glitch: 0.2, sway: [0.45, 3], space: 0.42, echo: 0.7, far: 0.9, grind: 1,
  rhythms: [{ arp: '0...............' }, { arp: '..........1.....', bass: '-...............' }, { arp: '....2...........' }], ...o,
});
/** Unfinished: the question of the melody without its answer, and a hollow knocking without a bass. */
const frame = (t: Draft, o: Partial<Draft>): Draft => like(t, {
  z: 0.35, q: 0.4, bpm: Math.round(t.bpm * 0.8), bright: 0.32, melody: ['4:4 0:4 4:8', '5:4 0:4 r:8', '6:4 2:4 r:8', 'r:16'], pads: { cold: 0.45, strings: 0.2 }, arpLevel: 0.28, duet: 0, hits: 0, glitch: 0.1, sway: [0.3, 2], space: 0.35, echo: 0.5, far: 0,
  rhythms: [{ arp: '0.....2.........', drums: { rim: 'o.....-.........' } }, { arp: '........1...2...', drums: { tom: '-.......-.......', rim: '......-.........' } }, { arp: '0...2...........', drums: { rim: 'o..-............', dust: '........-.-.....' } }], ...o,
});
const RUINS: Record<RuinKind, Draft[]> = {
  dysonRuin: [ruin(MACHINE, { lead: 'organ', leadLevel: 0.9, arp: 'bell', bright: 0.24 })], dysonFrame: [frame(MACHINE, { lead: 'organ', leadLevel: 0.9, arp: 'saw' })],
  swarmRuin: [ruin(SWARM, { lead: 'synth', arp: 'glass', pads: { drone: 1.4, cold: 0.35, sub: 0.3 }, glitch: 0.5 })], swarmFrame: [frame(SWARM, { lead: 'synth', arp: 'saw', glitch: 0.35, rhythms: [{ arp: '0..2............', drums: { tick: 'o..-............' } }, { arp: '......1..2......', drums: { tick: '......o..-......', rim: 'o...............' } }, { arp: '0.........3.....', drums: { dust: '..-.-.....-.....', rim: '-...............' } }] })],
  ringworldRuin: [ruin(RING, { lead: 'cello', leadOct: -1, leadLevel: 1.1, arp: 'harp', pads: { drone: 1.5, strings: 0.3, sub: 0.35 } })], ringworldFrame: [frame(RING, { lead: 'horn', leadLevel: 0.85, arp: 'harp', pads: { strings: 0.55, cold: 0.2 } })],
  engineRuin: [ruin(ENGINE, { lead: 'horn', leadOct: -1, leadLevel: 0.95, arp: 'bell', pads: { drone: 1.9, brass: 0.25, sub: 0.45 } })], engineFrame: [frame(ENGINE, { lead: 'horn', leadLevel: 0.9, arp: 'saw', arpOct: -1, rhythms: [{ arp: '0...0...........', drums: { clank: 'o...-...........' } }, { arp: '........0..1....', drums: { clank: '........o.......', rim: '-..-............' } }, { arp: '0.....1.........', drums: { tom: 'o.....-.........', clank: '............-...' } }] })],
  stationRuin: [ruin(STATION, { lead: 'piano', arp: 'glass', bpm: 52, pads: { drone: 1.5, sub: 0.3 }, wind: 0.2 })], stationFrame: [frame(STATION, { lead: 'piano', arp: 'glass', bpm: 55, wind: 0.1 })],
  gateRuin: [ruin(GATE, { lead: 'voice', leadOct: -1, arp: 'reverse', bpm: 54, pads: { drone: 1.7, dark: 0.7, sub: 0.35 } })], gateFrame: [frame(GATE, { lead: 'voice', leadOct: -1, arp: 'reverse', bpm: 58, pads: { dark: 0.6, cold: 0.3 } })],
};

// ---- Events ----
/** Visitors: a voice in a scale of whole steps, sounds that run backwards, no beat to hold on to. */
const ALIENS: Draft = {
  key: 2, melody: ['4:6 6:10', '8:6 3:10', '6:6 5:10', '4:16'],
  z: 0.45, q: 0.55, bpm: 72, scale: LYD, bright: 0.5, progs: ['0M7 2M 4m7 0M9', '7M 2M7 11m7 0M', '4m7 9m7 0L 9m7'],
  rhythms: [{ arp: '..0.....2...1...', bass: 'o...............' }, { arp: '0.....3.....2...', bass: 'o.........-.....' }, { arp: '....1...3.....2.', bass: '-.......o.......' }],
  pads: { glass: 0.7, choir: 0.6, cold: 0.5, sub: 0.55 }, lead: 'voice', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'reverse', arpOct: 0, arpLevel: 0.6, sig: 'lead', echo: 0.6, grain: 0.5, swell: 0.4, sway: [0.4, 1.5],
};
/** The explosion of a star: organ and brass, a falling tone, strokes on every second chord. */
const NOVA: Draft = {
  key: 2, melody: ['0:8 4:8', '7:12 6:4', '5:8 2:8', '4:16'],
  z: 1, q: 0.35, bpm: 76, scale: AEO, bright: 0.55, progs: ['0m 3M 8M 7m', '8M7 5m7 5m9 0m9', '0m 0m7 1M7 0m'],
  rhythms: [{ arp: '0.2.1.2.0.2.1.2.', bass: 'x.......x...o...', drums: { taiko: 'x.......x.o.....', timpani: '............o.o.' } }, { arp: '0.1.2.1.0.1.2.1.', bass: 'x.....o.x.......', drums: { taiko: 'x.....x.........' } }, { arp: '0212021202120212', bass: 'x...x...x...x...', drums: { taiko: 'x...o...x...o.o.' } }],
  pads: { organ: 1.2, choir: 0.8, brass: 0.7, dark: 0.6, sub: 1.2 }, lead: 'organ', leadOct: 0, leadLevel: 1.1, stretch: 1, arp: 'short', arpOct: 0, arpLevel: 0.6, sig: 'lead', duet: 0.5, duetLead: 'horn', hits: 0.9, every: 2, fall: 0.9,
};
/** Two worlds approach each other: a slow heavy step that does not stop. */
const IMPACT: Draft = {
  key: 4, melody: ['0:4 1:4 0:8', '3:4 2:4 1:8', '4:6 3:2 1:8', '0:16'],
  z: 0.75, q: 0.5, bpm: 84, scale: PHR, bright: 0.45, progs: ['0m 5m 1M 0m', '0m7 1M7 8M 10m', '8M 5m7 3M 0m'],
  rhythms: [{ arp: '0..0..1.0..0..2.', bass: 'x..x..x.x..x..^.', drums: { taiko: 'x..o..x...o.....' } }, { arp: '0...1...0...2...', bass: 'x...x...x...x...', drums: { taiko: 'x...o...x...o...', crack: '........o.......' } }, { arp: '0.0.1.0.0.0.2.0.', bass: 'x.x...x.x.x...^.', drums: { taiko: 'x.....x.x.......', timpani: '............o.o.' } }],
  pads: { brass: 1.1, dark: 0.8, cold: 0.5, sub: 1.2 }, lead: 'horn', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'short', arpOct: 0, arpLevel: 0.6, sig: 'lead', hits: 0.7, every: 2, far: 0.6,
};
/** A guest that comes once in a million years: the flight of the comets, wide and slow. */
const GUEST = like(COMET1, {
  bpm: 108, bright: 0.5, lead: 'horn', leadLevel: 0.95, duet: 0.5, duetLead: 'violin', pads: { strings: 1, choir: 0.55, brass: 0.45, sub: 0.8 }, hits: 0.25, every: 4,
  rhythms: [{ arp: '0121012101210121', bass: 'x.......o.......', drums: { timpani: 'x...............' } }, { arp: '0.12.0120.12.012', bass: 'x.....o.x.......', drums: { timpani: 'o.........-.-...' } }, { arp: '0.1.2.1.0.1.2.1.', bass: 'x...........o...', drums: { timpani: 'x.......-.......' } }],
});
/** A world that lost its sun: a cello in the cold, long silences, a hum below. */
const ROGUE = like(ICE2, {
  key: 7, bpm: 56, bright: 0.24, lead: 'cello', leadOct: 0, leadLevel: 1, arp: 'piano', arpLevel: 0.22, wind: 0.2, echo: 0.8, space: 0.45, far: 0.4, pads: { drone: 1.2, strings: 0.25, dark: 0.3, sub: 0.4 },
  rhythms: [{}, { arp: '..........1.....' }, { arp: '....2...........', bass: '-...............' }],
});

// ---- Colonization ----
/** A port: a small warm town in the dark. A piano in a bar, somebody hums, somebody hammers; nobody is in a hurry. */
const PORT: Draft = {
  key: 10, melody: ['2:4 4:2 5:2 4:8', '2:4 1:2 0:2 1:8', '2:4 4:2 5:2 7:8', '5:4 4:12'],
  counter: { melody: ['r:8 4:4 2:4', 'r:8 5:8', 'r:8 4:4 5:4', '4:12 r:4'], leads: [['cello', -1, 1.3], ['voice', 0, 0.8], ['cello', -1, 1.1]] },
  z: 0.7, q: 0.2, bpm: 88, scale: ION, bright: 0.46, progs: ['0M 5M 9m 7M', '0M9 2m7 5M7 0M', '5M9 9m7 2m7 7s4', '9m7 5M 0M7 5M9'],
  rhythms: [
    { arp: '0...2.1...3.2...', bass: 'x.....o.x...o...', drums: { shaker: '..-...-...-...-.', tom: 'o...............', rim: '....-.......-...' } },
    { arp: '0.1.2...1.2.3...', bass: 'x.......o.....-.', drums: { shaker: '-.-.-.-.-.-.-.-.', clank: '............-.-.' } },
    { arp: '..0...2...1...3.', bass: 'x...o...x...o...', drums: { tom: 'o.......-.......', rim: '....-.......-.-.', shaker: '..-...-...-...-.' } },
  ],
  pads: { strings: 0.6, organ: 0.45, choir: 0.15, sub: 0.45 }, lead: 'piano', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'harp', arpOct: 0, arpLevel: 0.5, sig: 'lead', swing: 0.45, duet: 0.35, duetLead: 'cello', echo: 0.15, space: 0.15,
};
/** The night shift: the same song, slower, hummed above a piano. */
const PORT2 = like(PORT, {
  bpm: 76, bright: 0.38, lead: 'voice', leadLevel: 0.85, arp: 'piano', arpLevel: 0.4, duet: 0.3, duetLead: 'cello', pads: { strings: 0.5, organ: 0.3, sub: 0.45 }, swing: 0.3, space: 0.2,
  counter: { melody: PORT.counter!.melody, leads: [['piano', 0, 0.8], ['cello', -1, 1.2], ['piano', 0, 0.8]] },
  rhythms: [{ arp: '0...2...1...3...', bass: 'x.......o.......', drums: { shaker: '....-.......-...' } }, { arp: '0.....1...2.....', bass: 'x...........o...' }, { arp: '0...1.2...3...2.', bass: 'x.......-...o...', drums: { tom: '-.......-.......' } }],
});
/** Pirates: a drunken shuffle on oil drums, a crushed low riff and a whistle that mocks. */
const PIRATES: Draft = {
  key: 9, melody: ['0:4 0:2 2:2 3:2 4:2 3:4', '0:4 0:2 6:2 7:4 r:4', '3:4 3:2 5:2 6:2 5:2 3:4', '5:4 4:2 3:2 2:4 0:4'],
  counter: { melody: ['7:2 9:2 7:4 r:8', 'r:16', '10:2 9:2 7:4 r:8', '5:2 6:2 7:4 r:8'], leads: [['hollow', 0, 1], ['hollow', 0, 1], ['horn', 0, 1]] },
  z: 0.5, q: 0.8, bpm: 132, scale: [0, 2, 3, 5, 6, 7, 10], bright: 0.5, progs: ['05 05 5M 7m', '0m 10M 8M 7M', '0m 3M 10M 7m', '8M 10M 0m 05'],
  rhythms: [
    { arp: '1.2.3.2.1.2.4.2.', bass: 'x.o.x.o.x.o.x.o.', drums: { taiko: 'x.......x.o.....', clank: '....x.......x...', crack: '....o.......o...', shaker: 'o.-.o.-.o.-.o.-.' } },
    { arp: '..2.3.....2.4...', bass: 'x...x.o.x...x.o.', drums: { taiko: 'x.o...o.x.o.....', clank: '....x.......x.o.', tom: '......o...o...oo', shaker: 'o.-.o.-.o.-.o.-.' } },
    { arp: '123.123.124.123.', bass: 'x.xox.xox.xox.xo', drums: { kick: 'x...x...x...x...', taiko: '......x.......x.', crack: '....x.......x...', clank: '..o...o...o...o.' } },
  ],
  pads: { brass: 0.7, dark: 0.7, sub: 0.8 }, lead: 'grit', leadOct: -1, leadLevel: 1, stretch: 1, arp: 'short', arpOct: 0, arpLevel: 0.5, sig: 'lead', duet: 0, swing: 1, hits: 0.4, every: 4, fight: true, fill: 'tom',
};
/** Machines: a counted code on one tone, no breath, no accidents, nobody at the controls. */
const DRONES: Draft = {
  key: 0, melody: ['0:3 0:3 0:2 7:3 6:3 4:2', '0:3 0:3 0:2 5:3 4:3 2:2', '0:3 0:3 0:2 7:3 8:3 7:2', '0:2 0:2 0:4 5:4 4:4'],
  counter: { melody: ['r:4 7:12', 'r:4 6:12', 'r:4 5:12', 'r:4 4:12'], leads: [['glass', 0, 1.1], ['glass', 0, 1.1], ['glass', 0, 1]] },
  z: 0.15, q: 1, bpm: 144, scale: AEO, bright: 0.52, progs: ['0m 0m 8M 1M', '0m 8M 5m 1M', '0m 3M 8M 7d', '05 0m 10m 1M'],
  rhythms: [
    { arp: '0.0.1.1.2.2.1.1.', bass: 'x.xxx.xxx.xxx.xx', drums: { kick: 'x...x...x...x...', tick: 'o-o-o-o-o-o-o-o-', metal: '....x.......x...' } },
    { arp: '0121012101210121', bass: 'x..x..x.x..x..x.', drums: { kick: 'x...x...x...x...', tick: '..x...x...x...x.', rim: 'x..x..x.x..x..x.' } },
    { arp: '0.1.2.3.0.1.2.3.', bass: 'xxxxxxxxxxxxxxxx', drums: { kick: 'x...x...x.x.x...', tick: 'oooooooooooooooo', metal: '..o...o...o...o.', rim: '....x.......x...' } },
  ],
  pads: { cold: 0.9, glass: 0.25, drone: 0.35, sub: 0.6 }, lead: 'saw', leadOct: 0, leadLevel: 1.3, stretch: 1, arp: 'pulse', arpOct: 0, arpLevel: 0.4, sig: 'lead', glitch: 0.5, strict: true, fight: true, fill: 'rim',
};
/** A fleet of people: a march with snares and brass, dotted and determined. They believe they are right. */
const MARCH: Draft = {
  key: 7, melody: ['0:3 0:1 4:6 3:2 2:4', '4:3 4:1 7:8 6:4', '5:3 5:1 4:4 3:4 2:4', '1:4 4:8 r:4'],
  counter: { melody: ['r:8 2:3 2:1 4:4', 'r:8 6:8', 'r:8 5:3 4:1 5:4', 'r:8 4:3 4:1 4:4'], leads: [['horn', -1, 1], ['horn', -1, 1], ['horn', -1, 0.9]] },
  z: 0.8, q: 0.55, bpm: 126, scale: AEO, bright: 0.55, progs: ['0m 3M 8M 7M', '0m 8M 5m 10M', '0m 10M 8M 5M', '3M 10M 5m 7M'],
  rhythms: [
    { arp: '0.000.000.000.00', bass: 'x...x...x...x.oo', drums: { taiko: 'x.......x.......', snare: 'x.--x.--x.--x-oo', timpani: '............o.o.' } },
    { arp: '0.001.001.002.11', bass: 'x.xxx.xxx.xxx.xx', drums: { kick: 'x...x...x...x...', snare: '..--x.--..--x-o-', timpani: 'x.......o.......' } },
    { arp: '0.0.1.0.2.0.1.0.', bass: 'x.....x.x.....x.', drums: { taiko: 'x.....x.x.......', snare: '--o---o---o-ooxx', tom: '..........o...o.' } },
  ],
  pads: { brass: 1.1, strings: 0.7, organ: 0.25, sub: 0.8 }, lead: 'horn', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'short', arpOct: 0, arpLevel: 0.6, sig: 'lead', duet: 0.5, duetLead: 'horn', hits: 0.5, every: 4, fight: true, fill: 'snare',
};
/** Aliens that hunt: a voice that moans in semitones above a pulse that never closes its bar, chords a tritone apart. */
const HUNT: Draft = {
  key: 1, melody: ['4:6 5:3 4:5 r:2', '3:6 1:3 0:5 r:2', '4:4 6:4 5:3 4:5', '3:10 r:6'],
  z: 0.45, q: 0.85, bpm: 138, scale: [0, 1, 3, 6, 7, 8, 11], bright: 0.44, progs: ['0m 6m 4m 11M', '0m 8m 3M 6M', '4m 11m 8M 6m', '0m 11M 4m 6m'],
  rhythms: [
    { arp: '0.....2...1.....', bass: 'x..x..x.x..x..x.', drums: { kick: 'x..x..x.x..x..x.', metal: '......o....o....', tick: '.-o-.-.-o-.-o-.-' } },
    { arp: '..2.....0.....1.', bass: 'x...x..x...x..^.', drums: { taiko: 'x......x........', tom: '....o......o..o.', dust: '-.-.-.-.-.-.-.-.', metal: 'o......o........' } },
    { arp: '1....2....0.....', bass: 'x.x..x.x..x.x..v', drums: { kick: 'x....x....x.....', crack: '..o....o....o...', tick: 'o.-.-o.-.-o.-.-.' } },
  ],
  pads: { dark: 0.9, glass: 0.7, drone: 1, choir: 0.3, sub: 0.7 }, lead: 'voice', leadOct: 0, leadLevel: 1.1, stretch: 1, arp: 'reverse', arpOct: 0, arpLevel: 0.6, sig: 'lead', duet: 0.3, duetLead: 'hollow', metre: [14, 14, 16, 12], grain: 0.5, swell: 0.4, fall: 0.6, sway: [0.35, 1], hits: 0.35, every: 2, echo: 0.3, fight: true, fill: 'metal',
};

/**
 * What the antenna hears, see `calling` of the conductor. Steps of the chord that sounds, from `low` upwards, and lengths in sixteenths: with these notes a call
 * never rubs against the music. The clearer the signal, the more of the melody is heard. `ticks`: a bar of small strokes; `breath`: air and a heartbeat.
 */
export const CALLS: Record<Exclude<CallKind, 'builders'>, { melody: string[]; low: number; lead: Voice; level: number; ticks?: string; breath?: boolean }> = {
  // A lullaby that rocks between two notes, with somebody's breath in it
  life: { melody: ['1:5 2:3 1:8', '1:5 2:3 0:8'], low: 55, lead: 'voice', level: 0.75, breath: true },
  // Two octaves in one leap, clear as glass
  exoplanets: { melody: ['0:2 5:8 4:6', '0:2 6:12 r:2'], low: 50, lead: 'glass', level: 0.65 },
  // Something heavy rings below, and a small hammer taps the rock
  minerals: { melody: ['0:6 0:4 1:6', '2:6 0:10'], low: 40, lead: 'bell', level: 1.1, ticks: 'x..xx.....x.x...' },
};

/** Every kind plays its own themes in turn; the seed of an object decides which one opens. */
const SCORE: Record<Kind, Draft[]> = {
  void: [VOID1, VOID2, VOID3, VOID4, VOID5],
  sunlike: [SUN], redDwarf: [DWARF1, DWARF2], redGiant: [GIANT1, GIANT2], blueStar: [BLUE], whiteDwarf: [COLD], neutron: [NEUTRON], pulsar: [PULSAR],
  supergiant: [like(GIANT1, { bpm: 69, bright: 0.46, hits: 0.35, every: 4, pads: { brass: 1.1, cold: 0.5, strings: 0.4, dark: 0.35, sub: 1.1 } }), like(GIANT2, { bright: 0.36, pads: { strings: 0.7, organ: 0.75, dark: 0.35, sub: 1 } })],
  blackHole: [HOLE], superHole: [TITAN], quasar: [QUASAR],
  earthlike: [EARTH], ocean: [OCEAN], ice: [ICE1, ICE2, ICE3], lava: [LAVA1, LAVA2], desert: [DESERT], rocky: [ROCK], moon: [MOON], belt: [BELT], comet: [COMET1, COMET2],
  gasGiant: [GAS1, GAS2], iceGiant: [like(GAS1, { bright: 0.5, pads: { choir: 1.1, strings: 0.6, organ: 0.5, brass: 0.3, glass: 0.25, sub: 0.9 } }), like(GAS2, { bright: 0.46, pads: { cold: 1.1, choir: 0.45, brass: 0.25, glass: 0.25, sub: 1 } })],
  nebula: [NEBULA1, NEBULA2, NEBULA3, NEBULA4],
  planetaryNebula: [like(NEBULA1, { bright: 0.6, shimmer: 0.25 }), like(NEBULA2, { bright: 0.56, shimmer: 0.25 }), like(NEBULA3, { bright: 0.46, shimmer: 0.25 }), like(NEBULA4, { bright: 0.54, shimmer: 0.2 })],
  remnant: [like(NEBULA1, { bright: 0.45, swell: 0.3, pads: { choir: 0.8, strings: 0.9, organ: 0.4, brass: 0.2, sub: 0.7 } }), like(NEBULA2, { bright: 0.42, swell: 0.3, pads: { cold: 1.2, brass: 0.25, sub: 0.75 } }), like(NEBULA3, { bright: 0.34, swell: 0.3, pads: { strings: 0.5, cold: 0.6, dark: 0.35, sub: 0.55 } }), like(NEBULA4, { bright: 0.44, far: 0.5, pads: { cold: 0.9, brass: 0.45, dark: 0.35, sub: 0.9 } })],
  cluster: CLUSTER, globular: CLUSTER.map((t) => like(t, { bpm: t.bpm - 6, bright: 0.55, shimmer: 0.8, pads: { ...t.pads, strings: (t.pads.strings ?? 0) + 0.25 } })), galaxy: [GALAXY],
  dyson: [MACHINE], swarm: [SWARM], ringworld: [RING], engine: [ENGINE], station: [STATION], gate: [GATE],
  wormhole: [WORM], rogue: [ROGUE], port: [PORT, PORT2],
  fightPirates: [PIRATES], fightAi: [DRONES], fightHostile: [MARCH], fightAliens: [HUNT],
  ...RUINS, evAliens: [ALIENS], evNova: [NOVA], evImpact: [IMPACT], evComet: [GUEST],
};
/**
 * Corrections of [the theme, its melody]. At the peak, next to the object, every theme measures -16 LUFS within 1 LU and empty space 3.5 LU less;
 * the melody stands 1 to 9 dB above the rest, depending on the kind of theme. The game then adds WEIGHT of `situation.ts`: large things are louder. Measured by an offline render:
 * `node _engine/game.mjs --levels` in deep-space-audio-samples prints this table. Run it after changing a theme.
 */
const GAIN: Partial<Record<Kind, [number, number][]>> = {
  void: [[1.15, 0.682], [0.812, 1.11], [2.96, 0.46], [0.963, 0.664], [1.66, 0.478]],
  sunlike: [[0.621, 1.04]],
  redDwarf: [[1.05, 0.653], [1.11, 0.437]],
  redGiant: [[0.334, 0.928], [0.489, 1.15]],
  blueStar: [[0.573, 0.89]],
  whiteDwarf: [[1.44, 0.545]],
  neutron: [[1.13, 0.63]],
  pulsar: [[0.715, 0.687]],
  supergiant: [[0.344, 0.953], [0.499, 1.13]],
  blackHole: [[0.162, 4.12]],
  superHole: [[0.393, 1.79]],
  quasar: [[0.433, 1.63]],
  earthlike: [[0.667, 0.64]],
  ocean: [[1.12, 0.556]],
  ice: [[0.89, 0.552], [1.56, 0.906], [1.6, 0.45]],
  lava: [[0.576, 1.03], [0.406, 1.27]],
  desert: [[0.972, 0.959]],
  rocky: [[1.6, 0.608]],
  moon: [[2.73, 0.475]],
  belt: [[0.635, 0.777]],
  comet: [[0.861, 0.809], [1.03, 0.553]],
  gasGiant: [[0.593, 0.587], [0.775, 0.732]],
  iceGiant: [[0.621, 0.563], [0.802, 0.715]],
  nebula: [[0.848, 0.971], [0.734, 0.906], [1.55, 0.462], [0.648, 0.9]],
  planetaryNebula: [[0.848, 0.971], [0.73, 0.926], [1.47, 0.499], [0.642, 0.921]],
  remnant: [[0.828, 0.974], [0.689, 0.936], [1.28, 0.576], [0.589, 1.03]],
  cluster: [[1.43, 0.682], [1.07, 0.917], [1.25, 0.636], [1.06, 0.823]],
  globular: [[1.39, 0.726], [1.11, 0.942], [1.22, 0.649], [1.03, 0.887]],
  galaxy: [[0.314, 1.09]],
  dyson: [[0.532, 1.03]],
  swarm: [[0.659, 0.869]],
  ringworld: [[0.748, 0.499]],
  engine: [[0.392, 0.812]],
  station: [[1.63, 0.628]],
  gate: [[0.86, 0.729]],
  wormhole: [[1.16, 0.641]],
  // Events measure the same -16 LUFS; what is left of the structures and the planets without a star are quieter by 3 and 0.5 LU.
  evAliens: [[1.42, 0.454]], evNova: [[0.353, 1.88]], evImpact: [[0.33, 1.25]], evComet: [[0.5, 0.766]], rogue: [[0.88, 0.824]],
  port: [[1.7, 0.536], [2.13, 0.439]], fightPirates: [[0.308, 2.02]], fightAi: [[0.529, 2.77]], fightHostile: [[0.27, 1.09]], fightAliens: [[0.336, 1.06]],
  dysonRuin: [[0.411, 2.24]], swarmRuin: [[0.405, 1.99]], ringworldRuin: [[0.485, 1.48]], engineRuin: [[0.401, 0.988]], stationRuin: [[0.447, 2.47]], gateRuin: [[0.439, 1.58]],
  dysonFrame: [[3.12, 0.331]], swarmFrame: [[3.07, 0.25]], ringworldFrame: [[3.08, 0.135]], engineFrame: [[2.88, 0.169]], stationFrame: [[2.34, 0.471]], gateFrame: [[1.55, 0.484]],
};
export const THEMES = Object.fromEntries(Object.entries(SCORE).map(([k, all]) => [k, all.map((t, i) => { const [gain, voice] = GAIN[k as Kind]?.[i] ?? [0.6, 1]; return { ...t, gain, voice }; })])) as Record<Kind, Theme[]>;

export type Chord = { root: number; pcs: number[] };
/** "8M7" in key 2 → A sharp major seventh. */
export function chordOf(token: string, key: number): Chord {
  // The degree is written without separators: qualities never start with a digit except "5" and "6".
  const m = /^(1[01]|\d)(M7|M9|m7|m9|M|m|s2|s4|d|L|5|6)$/.exec(token)!;
  const root = (key + Number(m[1])) % 12;
  return { root, pcs: QUALITY[m[2]].map((x) => (root + x) % 12) };
}
