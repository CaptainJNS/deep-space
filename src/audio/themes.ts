import type { CallKind, Kind, RuinKind } from './situation';

export type Drum = 'kick' | 'taiko' | 'tom' | 'timpani' | 'tick' | 'shaker' | 'dust' | 'metal' | 'clank' | 'crack' | 'rim' | 'far' | 'snare' | 'gated' | 'clap' | 'hat' | 'crash';
export type Voice = 'piano' | 'cello' | 'violin' | 'horn' | 'organ' | 'voice' | 'glass' | 'short' | 'saw' | 'hollow' | 'reverse' | 'bell' | 'harp' | 'synth' | 'pulse' | 'grit' | 'analog' | 'poly' | 'keys';
/** `analog` is a detuned polysynth that gives way to the kick; `dark` is a low choir, `drone` a deep hum on the tonic whose detuned halves beat slowly. */
export type PadName = 'organ' | 'strings' | 'brass' | 'cold' | 'choir' | 'glass' | 'sub' | 'dark' | 'drone' | 'analog';

/** One bar of sixteenths. `arp`: digits are chord tones from low to high; drums and bass: x strong, o medium, - soft; in the bass 8 is the octave above the root, ^ and v are the semitones above and below it. */
export interface Rhythm { arp?: string; bass?: string; drums?: Partial<Record<Drum, string>> }
export interface Theme {
  /** Home key, 0 = C .. 11 = B; an object moves it by up to three semitones. */
  key: number;
  /** Four bars, "degree of the scale:length in sixteenths"; 0 is the tonic, 7 the octave, r a rest. Each bar belongs to one chord of `progs`. */
  melody: string[];
  /** The second half of the melody and its own chords: every other pass sings it, so that the tune has a question and an answer. */
  verse?: { melody: string[]; prog: string };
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
  /** An instrument that doubles the melody an octave below at the peak. */
  double?: Voice;
  /** The second wave of the peak, its last two passes: the key rises by `lift` semitones and a line of its own (first and second half) moves against the melody. */
  lift?: number; descant?: { melody: string[]; verse: string[]; lead: Voice; oct: number; level: number };
  /** Short strings that hurry through the chord at the peak, digits as in Rhythm.arp, and their level. */
  drive?: [string, number];
  /** Deep brass that tears open at the peak, every other bar. The build then ends with a roll. */
  braam?: number;
  /** Weight of the stroke that opens the peak; the first pole decides without it. */
  summit?: number;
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
  /** 0..1: how deep the synthesizers sink under every kick. */
  pump?: number;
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

// The language of the score, version 3. From Zimmer: a short cell that repeats and reaches one step higher every time, organ above a bass that walks by steps,
// one more layer in every section. From Quayle and synthwave: a pulse that never stops, detuned analog chords that breathe under the kick, a bass in octaves,
// a wrong semitone here and there. All melodies are original.
/** Relatives that stay small: no second wave, no brass that tears open. */
const PLAIN = { lift: undefined, descant: undefined, drive: undefined, braam: undefined, double: undefined, summit: undefined };
/** The mark of the game: a dotted call that climbs a chord, and a verse that comes down from the octave. The start screen and galaxies play it, new colonies in major. */
const MARK = ['0:3 2:3 4:10', '5:3 4:3 2:10', '0:3 2:3 6:10', '5:4 4:12'];
const VERSE = { melody: ['7:3 6:3 4:10', '5:3 4:3 3:10', '4:3 5:3 7:10', '6:4 4:12'], prog: '3M 5m 0m 7m' };
/** Moves where the mark rests. */
const AGAINST = { melody: ['7:8 6:4 4:4', '7:8 5:8', '4:8 5:4 6:4', '7:8 5:8'], verse: ['2:8 4:4 6:4', '5:8 7:4 8:4', '7:8 9:4 7:4', '8:8 6:8'] };
/** Bass in octaves, the engine of a night drive. */
const OCTAVES = 'x.8.x.8.x.8.x.8.', GALLOP = 'x.x8x.x8x.x8x.x8';

/** The start screen: the mark on an organ, synthesizers breathe below it. */
const TITLE: Draft = {
  key: 2, melody: MARK, verse: VERSE, lift: 2, descant: { ...AGAINST, lead: 'violin', oct: 0, level: 0.7 },
  z: 0.95, q: 0.35, bpm: 76, scale: AEO, bright: 0.62, progs: ['0m 5m 3M 8M7', '0m 8M 3M 5m9', '8M 5m7 3M 8M7'],
  rhythms: [{ arp: '0121012101210121', bass: 'x.......x...x...', drums: { taiko: 'x.......x...o...', timpani: '............o.oo' } }, { arp: '0.2.1.2.0.2.1.2.', bass: 'x.......x.......', drums: { taiko: 'x...............' } }, { arp: '0212021202120212', bass: 'x...x...x...x...', drums: { taiko: 'x.....x.x.......', gated: '....x.......x...' } }],
  pads: { organ: 1.3, strings: 0.8, brass: 0.9, choir: 0.9, analog: 0.9, sub: 1.1 }, lead: 'organ', leadOct: 0, leadLevel: 1, stretch: 1, double: 'horn', arp: 'organ', arpOct: 0, arpLevel: 0.35, sig: 'lead', duet: 0.35, duetLead: 'violin',
  drive: ['0212031202120313', 0.7], braam: 0.8, summit: 1.2, hits: 0.6, every: 2, echo: 0.25,
};
/** A colony is founded: the mark in major, the full organ, and a chord borrowed from far away. */
const FOUNDING: Draft = {
  key: 2, melody: ['0:3 2:3 4:10', '5:3 4:3 2:10', '0:3 2:3 7:10', '6:4 4:12'], verse: { melody: ['7:3 6:3 4:10', '5:3 4:3 3:10', '4:3 5:3 7:10', '8:4 7:12'], prog: '0M 5M 0M 5M' },
  z: 1, q: 0.35, bpm: 80, scale: ION, bright: 0.68, progs: ['0M 9m 5M 7M', '9m 9m7 5M9 7M', '0M 5M 0M 7M'],
  rhythms: [{ arp: '0.2.1.2.0.2.1.2.', bass: 'x.......x...o...', drums: { taiko: 'x.......x.......', timpani: '............o.o.' } }, { arp: '0.1.2.4.2.1.2.4.', bass: 'x.......x.......', drums: { timpani: 'x.......o.......' } }, { arp: '0212021202120212', bass: 'x...x...x...x...', drums: { taiko: 'x...o...x...o...', gated: '....x.......x...' } }],
  pads: { organ: 1.4, choir: 0.8, brass: 0.6, strings: 0.7, sub: 0.9 }, lead: 'organ', leadOct: 0, leadLevel: 1.1, stretch: 1, arp: 'organ', arpOct: 0, arpLevel: 0.35, sig: 'lead', duet: 0.6, duetLead: 'violin', double: 'horn', drive: ['0212031202120313', 0.6], braam: 0.5, hits: 0.8, every: 1,
};

/** Sun-like star: an organ in a hall of light. The chords fall by thirds, the tune hardly moves. */
const SUN: Draft = {
  key: 5, melody: ['4:12 5:4', '7:12 5:4', '4:8 8:8', '7:16'],
  summit: 0.45, verse: { melody: ['8:6 7:2 5:8', '7:6 8:2 4:8', '5:8 7:4 8:4', '4:16'], prog: '9m 0M 5M 7M' }, lift: 2, descant: { melody: ['2:8 1:8', '0:8 2:8', '5:8 3:8', '4:16'], verse: ['4:8 2:8', '2:8 4:8', '7:8 5:8', '6:8 8:8'], lead: 'violin', oct: 0, level: 0.6 }, double: 'horn', drive: ['0212031202120313', 0.4], braam: 0.4,
  z: 0.9, q: 0.2, bpm: 69, scale: ION, bright: 0.58, progs: ['0M 9m 5M 7s4', '5M9 9m7 2m7 0M', '9m7 5M7 0M 5M', '0M 5M 9m7 5M9'],
  rhythms: [{ arp: '0.2.1.2.0.2.1.2.', bass: 'x...............', drums: { timpani: 'x...............' } }, { arp: '0...2...1...2...', bass: 'x.......o.......' }, { arp: '0.2.4.2.1.2.4.2.', bass: 'x...........o...', drums: { taiko: 'x...............', timpani: '............-.o.' } }],
  pads: { organ: 1.3, strings: 0.7, analog: 0.4, choir: 0.4, sub: 0.7 }, lead: 'organ', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'organ', arpOct: 0, arpLevel: 0.4, sig: 'lead', duet: 0.4, duetLead: 'horn',
};
/** Giant: four steps up, one step back, and the last tone never resolves. */
const GIANT1: Draft = {
  key: 4, melody: ['0:6 0:2 4:8', '3:6 2:2 5:8', '4:6 3:2 7:8', '6:16'],
  verse: { melody: ['7:6 6:2 4:8', '5:6 4:2 2:8', '3:6 2:2 1:8', '4:16'], prog: '0m 8M 5m 7M' }, lift: 3, descant: { melody: ['2:8 4:8', '3:8 5:8', '4:8 2:8', '6:8 1:8'], verse: ['2:8 4:8', '2:8 4:8', '5:8 3:8', '6:8 8:8'], lead: 'violin', oct: 0, level: 0.65 }, double: 'cello', drive: ['0121012101210121', 0.5], braam: 1,
  z: 0.8, q: 0.5, bpm: 72, scale: HAR, bright: 0.48, progs: ['0m 5m 0m 7M', '8M7 1M 8M 7M', '0m9 10M 3M 7M'],
  rhythms: [{ arp: '0.0.1.0.2.0.1.0.', bass: 'x.....x.x.......', drums: { taiko: 'x.....x.x.......' } }, { arp: '0...1...2...1...', bass: 'x.......o.......', drums: { taiko: 'x...............', timpani: '............o.o.' } }, { arp: '0.0.1.0.2.0.4.0.', bass: 'x...x...x...x...', drums: { taiko: 'x.......x...o...', gated: '........o.......' } }],
  pads: { brass: 1, organ: 0.6, analog: 0.6, sub: 1 }, lead: 'horn', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'short', arpOct: 0, arpLevel: 0.7, sig: 'lead', hits: 0.3, every: 4,
};
/** Giant, the other face: a cello that keeps falling back, an electric piano far above it. */
const GIANT2: Draft = {
  key: 2, melody: ['4:10 3:2 2:4', '1:12 r:4', '2:10 3:2 4:4', '6:8 5:8'],
  verse: { melody: ['7:6 6:2 5:8', '4:6 5:2 3:8', '2:6 3:2 4:8', '1:16'], prog: '5M 3M 0m 7m' }, braam: 0.5,
  z: 0.6, q: 0.4, bpm: 66, scale: DOR, bright: 0.4, progs: ['0m 10M 5m 3M', '0m 7m 3M 10M', '3M 10M 0m7 7m'],
  rhythms: [{ arp: '0.....2...1.....', bass: 'x...............', drums: { taiko: 'x...............' } }, { arp: '....2.......4...', bass: 'x.......-.......' }, { arp: '0...2...4...2...', bass: 'x...............', drums: { timpani: 'o...........-...' } }],
  pads: { strings: 0.9, organ: 0.5, analog: 0.4, sub: 0.9 }, lead: 'cello', leadOct: -1, leadLevel: 1.4, stretch: 1, arp: 'keys', arpOct: 0, arpLevel: 0.5, sig: 'lead', echo: 0.3,
};
/** The giants again in a small room: no brass, hardly any drums. */
const DWARF1 = like(GIANT1, {
  ...PLAIN,
  z: 0.4, q: 0.4, bpm: 66, bright: 0.3, lead: 'cello', leadOct: -1, leadLevel: 1.2, arp: 'keys', arpLevel: 0.45, duet: 0.2, space: 0.2, hits: 0, pads: { strings: 0.5, analog: 0.4, sub: 0.55 },
  rhythms: [{ arp: '0...2...1...2...', bass: 'o...............' }, { arp: '0.......2...1...', bass: 'o.........-.....', drums: { tom: '-...............' } }, { arp: '0.....1.....2...', bass: 'o.......-.......' }],
});
const DWARF2 = like(GIANT2, {
  ...PLAIN,
  bpm: 64, bright: 0.28, lead: 'analog', leadOct: -1, leadLevel: 0.9, arp: 'piano', arpLevel: 0.45, space: 0.25, pads: { organ: 0.5, strings: 0.35, sub: 0.5 },
  rhythms: [{ arp: '0.......2.......', bass: 'o...............' }, { arp: '0.........1.2...', bass: 'o...............' }, { arp: '....1.......2...', bass: 'o.......-.......', drums: { tom: '-...............' } }],
});
/** Hot blue star: a night drive at full speed. Bass in octaves, gated drums, an analog lead. */
const BLUE: Draft = {
  key: 9, melody: ['4:3 4:3 7:6 6:4', '6:3 4:3 2:10', '3:3 3:3 5:6 4:4', '4:16'], verse: { melody: ['7:3 6:3 4:6 2:4', '3:3 4:3 6:10', '5:3 4:3 3:6 2:4', '4:16'], prog: '8M 10M 5m 7M' },
  lift: 2, descant: { melody: ['7:8 9:8', '9:8 7:8', '7:8 5:8', '6:8 9:8'], verse: ['5:8 7:8', '8:8 6:8', '7:8 5:8', '8:8 6:8'], lead: 'horn', oct: 0, level: 0.65 },
  z: 0.45, q: 0.95, bpm: 112, scale: AEO, bright: 0.68, progs: ['0m 8M9 5m 3M', '0m 3M 5m9 0m', '8M7 0m7 10M 3M'],
  rhythms: [
    { arp: '0.2.1.4.2.1.4.2.', bass: OCTAVES, drums: { kick: 'x...x...x...x...', gated: '....x.......x...', hat: '..o...o...o...o.' } },
    { arp: '0124012401240124', bass: GALLOP, drums: { kick: 'x...x...x...x...', gated: '....x.......x...', hat: 'o-o-o-o-o-o-o-o-' } },
    { arp: '4.2.1.2.4.2.1.0.', bass: 'x..x..x.8..x..8.', drums: { kick: 'x...x...x..xx...', clap: '....x.......x...', hat: '..o...o...o.-.o.' } },
  ],
  pads: { analog: 1.5, organ: 0.7, brass: 0.6, choir: 0.5, strings: 0.4, sub: 0.9 }, lead: 'analog', leadOct: 0, leadLevel: 1, stretch: 1, double: 'analog', arp: 'poly', arpOct: 0, arpLevel: 0.6, sig: 'lead', pump: 0.6, duet: 0.3, duetLead: 'horn',
  drive: ['0213021302130213', 0.6], braam: 0.6, summit: 1.2, echo: 0.35,
};
/** The blue star gone cold: glass instead of chrome, the drive is only a memory. */
const COLD = like(BLUE, {
  ...PLAIN,
  z: 0.2, bpm: 96, bright: 0.4, lead: 'keys', leadLevel: 1.1, arp: 'glass', arpLevel: 0.4, pump: 0.2, pads: { glass: 0.8, analog: 0.55, sub: 0.4 }, echo: 0.6,
  rhythms: [
    { arp: '0...2...1...2...', bass: 'x.......8.......', drums: { hat: '..-...-...-...-.' } },
    { arp: '0.2...1...2.....', bass: 'x.....8.........', drums: { hat: '-...-...-...-...', kick: '-...............' } },
    { arp: '0.....2.....1...', bass: 'x...........8...', drums: { rim: '........-.......' } },
  ],
});
const NEUTRON = like(BLUE, {
  ...PLAIN,
  z: 0.1, bpm: 128, bright: 0.46, lead: 'glass', leadLevel: 1.1, arp: 'saw', arpLevel: 0.45, pump: 0.4, pads: { cold: 0.9, glass: 0.4, sub: 0.45 }, glitch: 0.35,
  rhythms: [
    { arp: '0.2.1.3.0.2.1.3.', bass: 'x.x.x.x.x.x.x.x.', drums: { tick: 'o.-.o.-.o.-.o.-.', kick: 'o.......-.......' } },
    { arp: '0.1.2.3.2.1.0.1.', bass: 'x..x..x.x..x..x.', drums: { tick: 'o...o...o...o...', rim: '......-.......-.' } },
    { arp: '0..1..2.0..1..3.', bass: 'x...8...x...8...', drums: { tick: '-.o.-.o.-.o.-.o.', kick: 'o...............' } },
  ],
});
/** The same tune at the pace of the flashes: two beats per flash. */
const PULSAR = like(BLUE, {
  ...PLAIN,
  z: 0.1, q: 1, bpm: 80, bright: 0.52, stretch: 1, sync: true, sig: 'drums', lead: 'pulse', leadLevel: 1.1, arp: 'saw', arpLevel: 0.55, glitch: 0.45, pads: { analog: 0.9, cold: 0.3, sub: 0.6 },
  rhythms: [
    { arp: '0213021302130213', bass: 'x.8.x.8.x.8.x.88', drums: { kick: 'x.o.o.o.x.o.o.o.', metal: 'x.......x.......', tick: '-.o.-.o.-.o.-.oo' } },
    { arp: '0.21.0.30.21.0.3', bass: 'xoo.xoo.xoo.xoo.', drums: { kick: 'x..o..o.x..o..o.', crack: 'x.......x.......', hat: '..o...o...o...o.' } },
    { arp: '0..2..1.3..2..1.', bass: 'x..x8..xx..x8..x', drums: { kick: 'xo..o...xo..o..o', metal: 'x.....-.x...-...', gated: '....o.......o...' } },
  ],
});
/** Black hole: an organ that cannot leave its tonic, a semitone that pulls, a hum that never ends. */
const HOLE: Draft = {
  key: 2, melody: ['0:8 1:4 2:4', '1:12 -1:4', '2:8 4:4 5:4', '4:16'], verse: { melody: ['7:8 6:4 5:4', '4:8 5:4 4:4', '3:8 2:4 1:4', '0:16'], prog: '8M 0m 5m 8M' },
  lift: 3, descant: { melody: ['4:4 5:4 4:8', '6:4 5:4 4:8', '7:8 5:4 4:4', '6:8 4:8'], verse: ['2:4 3:4 2:8', '7:4 6:4 4:8', '5:8 7:4 6:4', '7:4 6:4 5:8'], lead: 'violin', oct: 0, level: 0.7 },
  z: 1, q: 0.25, bpm: 63, scale: AEO, bright: 0.42, progs: ['0m 7m 8M 3M', '0m 5m 1M7 0m', '8M 7m 5m 3M'],
  rhythms: [{ arp: '0121012101210121', bass: 'x.......x.^.x...', drums: { taiko: 'x...............', timpani: '............-.o.' } }, { arp: '0.2.1.2.0.2.1.2.', bass: 'x...........x...' }, { arp: '0212021202120212', bass: 'x.....^.x.......', drums: { taiko: 'x.....x.........' } }],
  pads: { organ: 1.5, dark: 0.8, strings: 0.5, choir: 0.9, brass: 0.9, sub: 1.6, drone: 1.6 }, lead: 'organ', leadOct: 0, leadLevel: 1.2, stretch: 1, double: 'cello', arp: 'organ', arpOct: 0, arpLevel: 0.35, sig: 'lead', bassLevel: 1.5, duet: 0.4, duetLead: 'horn',
  drive: ['0121012101210121', 0.65], braam: 1.1, summit: 1.3, hits: 0.8, every: 1, fall: 0.8, far: 0.8,
};
/** The same abyss as a cathedral: all pipes, and sixteenths that do not let go. */
const TITAN = like(HOLE, {
  z: 1, bpm: 66, bright: 0.46, pads: { organ: 1.5, dark: 1, choir: 0.6, brass: 0.45, sub: 1.6, drone: 1.4 }, arpLevel: 0.45, bassLevel: 1.8, duet: 0.5, hits: 0.9, every: 2, far: 1, fall: 0.9,
  rhythms: [{ arp: '0.2.1.2.0.2.1.2.', bass: 'x.......x.^.x...' }, { arp: '0...2...1...2...', bass: 'x...............', drums: { timpani: '............-.o.' } }, { arp: '0121012101210121', bass: 'x.....^.x.......', drums: { taiko: 'x...............' } }],
});
const QUASAR = like(TITAN, {
  z: 0.8, q: 0.7, bpm: 78, bright: 0.64, pads: { organ: 1.3, analog: 0.8, choir: 0.7, brass: 0.6, sub: 1.2, drone: 0.7 }, far: 0, arp: 'poly', arpLevel: 0.7, pump: 0.3,
  rhythms: [{ arp: '0212021202120212', bass: GALLOP, drums: { kick: 'x.......x.......' } }, { arp: '0.2.1.2.0.2.1.2.', bass: 'x.....x.8...^...', drums: { taiko: 'x.....x.........' } }, { arp: '0121012401210124', bass: OCTAVES, drums: { kick: 'x...x...x...x...', timpani: '........o...o.o.' } }],
});
/** Through the hole and lighter: moving, backwards, more a riddle than a threat. */
const WORM = like(HOLE, {
  ...PLAIN, verse: { melody: ['7:12 5:4', '5:12 4:4', '3:8 4:8', '1:16'], prog: '8M 1M7 10m 7m' }, melody: ['0:12 1:4', '0:12 5:4', '4:8 5:8', '4:16'],
  z: 0.3, q: 0.75, bpm: 88, bright: 0.44, progs: ['0m 1M7 8M 7m', '0m9 8M7 8L 7m7', '5m9 8M 1M7 0s4'], lead: 'analog', leadLevel: 0.9, arp: 'reverse', arpLevel: 0.55, bassLevel: 1, duet: 0, far: 0, fall: 0.35, echo: 0.5, grain: 0.35, swell: 0.35, sway: [0.35, 1],
  pads: { analog: 0.8, glass: 0.45, choir: 0.25, sub: 0.45, drone: 0.2 },
  rhythms: [{ arp: '..0...2...1...2.', bass: 'o.....-.8.......' }, { arp: '....2.....1.....', bass: 'o.........^.-...' }, { arp: '0.....1.....2...', bass: 'o..-......8..-..', drums: { rim: '........-.......' } }],
});
/** Earth-like planet: home. An electric piano that asks and a horn that answers. */
const EARTH: Draft = {
  key: 7, melody: ['2:6 4:2 4:8', '5:6 4:2 1:8', '2:6 4:2 7:8', '6:4 4:12'],
  verse: { melody: ['7:6 6:2 4:8', '5:6 4:2 2:8', '3:6 4:2 5:8', '4:16'], prog: '0M 9m 5M 7M' }, lift: 2, descant: { melody: ['7:8 6:8', '7:8 5:8', '4:8 2:8', '6:8 8:8'], verse: ['2:8 4:8', '7:8 9:8', '5:8 7:8', '6:8 8:8'], lead: 'violin', oct: 0, level: 0.6 }, double: 'horn', drive: ['0212031202120313', 0.35], summit: 0.3,
  z: 0.7, q: 0.35, bpm: 76, scale: ION, bright: 0.54, progs: ['0M 5M 9m 7M', '0M7 2m7 0M9 7M9', '9m9 5M7 5M7 4m7', '5M9 9m7 0M 7M'],
  rhythms: [{ arp: '0.2.4.2.1.2.4.2.', bass: 'x.......o.......', drums: { timpani: 'x.........-.....' } }, { arp: '0.1.2.4.2.1.2...', bass: 'x...........o...' }, { arp: '0...2.1...2.4...', bass: 'x.....o.........', drums: { timpani: 'o.......-.......' } }],
  pads: { strings: 1, analog: 0.6, organ: 0.4, sub: 0.45 }, lead: 'keys', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'harp', arpOct: 0, arpLevel: 0.6, sig: 'lead', duet: 0.5, duetLead: 'horn', echo: 0.35,
};
/** Ocean: a choir under water, the raised fourth glows. */
const OCEAN: Draft = {
  key: 0, melody: ['2:8 3:8', '4:12 2:4', '6:8 4:8', '3:16'],
  verse: { melody: ['7:12 6:4', '4:8 5:8', '6:12 4:4', '2:16'], prog: '9m9 4m7 7M 0M7' },
  z: 0.35, q: 0.4, bpm: 63, scale: LYD, bright: 0.4, progs: ['0M7 0M9 4m7 2M', '9m9 4m7 0M7 11m7', '0M7 9m7 7M 2M9'],
  rhythms: [{ arp: '0...1...2...4...' }, { arp: '0.1.2...4.2.1...' }, { arp: '4...2...1...2...' }],
  pads: { choir: 0.8, analog: 0.6, sub: 0.7 }, lead: 'voice', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'keys', arpOct: 0, arpLevel: 0.35, sig: 'lead', sway: [0.45, 2], echo: 0.5,
};
/** Ice: a cold machine counts, and the tone above it opens. */
const ICE1: Draft = {
  key: 2, melody: ['4:3 4:3 8:10', '4:3 4:3 7:10', '3:3 3:3 6:10', '4:8 5:8'],
  verse: { melody: ['7:3 7:3 5:10', '6:3 6:3 4:10', '5:3 5:3 3:10', '2:8 1:8'], prog: '5M 3M 2m7 0m9' }, drive: ['0.2.1.2.0.2.1.2.', 0.35], summit: 0.5,
  z: 0.2, q: 0.95, bpm: 104, scale: DOR, bright: 0.52, progs: ['0m9 3M 10M 7m', '7m7 0m7 3M9 3M', '5s2 8M7 10M 0m9'],
  rhythms: [{ arp: '0.1.2...1.0.2...', bass: 'x.....x...x.....', drums: { tick: '..o...o...o...o.', kick: 'x.........o.....' } }, { arp: '0...2...1...0...', bass: '..x...8...x...8.', drums: { hat: '..o...o...o...o.' } }, { arp: '..0...1...2...1.', bass: 'x...x...x...x...', drums: { tick: '....o.......o...', kick: 'o...............' } }],
  pads: { analog: 0.8, glass: 0.5, sub: 0.45 }, lead: 'glass', leadOct: 0, leadLevel: 1.15, stretch: 1, arp: 'keys', arpOct: 0, arpLevel: 0.4, sig: 'lead', echo: 0.4, pump: 0.2,
};
/** Ice, polar night: single bells that fall, and the wind. */
const ICE2: Draft = {
  key: 9, melody: ['7:4 4:12', '6:4 4:12', '5:4 2:12', '4:4 3:4 1:8'],
  verse: { melody: ['8:4 7:12', '7:4 5:12', '6:4 4:12', '2:4 1:4 0:8'], prog: '5m9 8M7 3M9 0m9' },
  z: 0.4, q: 0.3, bpm: 63, scale: AEO, bright: 0.4, progs: ['0m9 3M7 8M7 7m7', '8M7 7m7 5m9 0m9', '5m9 3M9 8M7 10M'],
  rhythms: [{}, { arp: '........2.......' }, { arp: '......1.........', bass: '-...............' }],
  pads: { glass: 0.45, organ: 0.35, strings: 0.25, sub: 0.35 }, lead: 'bell', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'glass', arpOct: 0, arpLevel: 0.25, sig: 'lead', wind: 0.5, echo: 0.6,
};
/** Ice, northern lights: a voice inside a slow synthesizer. */
const ICE3: Draft = {
  key: 5, melody: ['6:8 4:8', '4:12 3:4', '2:8 4:8', '1:16'],
  verse: { melody: ['7:12 6:4', '4:12 5:4', '2:12 3:4', '1:16'], prog: '9m9 4m7 0M9 7M' },
  z: 0.35, q: 0.45, bpm: 69, scale: LYD, bright: 0.44, progs: ['0M7 0M9 9m9 7M', '4m7 7M9 0M9 2s2', '0M7 9m7 2M9 11m7'],
  rhythms: [{ arp: '0...2...4...2...' }, { arp: '0.......1...4...' }, { arp: '....2.....1.....' }],
  pads: { analog: 0.7, glass: 0.4, choir: 0.2, sub: 0.35 }, lead: 'voice', leadOct: 0, leadLevel: 0.95, stretch: 1, arp: 'poly', arpOct: 0, arpLevel: 0.3, sig: 'lead', shimmer: 0.35, echo: 0.4, sway: [0.35, 2],
};
/** The polar night without an atmosphere: softer, slower and with long silences of the tune. */
const MOON = like(ICE2, {
  bpm: 58, bright: 0.28, lead: 'piano', leadOct: 0, leadLevel: 0.85, arp: 'keys', arpLevel: 0.2, wind: 0, echo: 0.9, space: 0.5, pads: { strings: 0.3, sub: 0.35, analog: 0.25 },
  rhythms: [{}, { arp: '............2...' }, { arp: '......1.........' }],
});
/** Lava: a furnace. One tone hammered, one semitone that burns. */
const LAVA1: Draft = {
  key: 0, melody: ['0:2 0:2 r:2 0:2 1:4 0:4', '0:2 0:2 r:2 0:2 3:4 1:4', '4:2 4:2 r:2 4:2 5:4 4:4', '3:4 1:12'],
  verse: { melody: ['7:2 7:2 r:2 7:2 8:4 7:4', '6:2 6:2 r:2 6:2 5:4 4:4', '5:2 5:2 r:2 5:2 4:4 3:4', '1:4 0:12'], prog: '0m 10m 8M 1M' }, double: 'pulse', braam: 0.6, summit: 1,
  z: 0.15, q: 1, bpm: 106, scale: PHR, bright: 0.5, progs: ['0m 0m 0m 1M', '05 8M 3M 10m', '5m 0m 1M7 1M'],
  rhythms: [
    { arp: '0213021302130213', bass: 'xxx.xxx.xxx.xxx.', drums: { kick: 'x...x...x...x...', gated: '....x.......x...', clank: '..............o.' } },
    { arp: '0.210.210.210.21', bass: OCTAVES, drums: { kick: 'x...x...x...x...', crack: '....x.....x.x...', clank: 'o...............' } },
    { arp: '0021002100210021', bass: 'x.x.x.x.x.x.^.x.', drums: { kick: 'x.....x.x.......', gated: '....x.......x...', tom: '..........o...o.' } },
  ],
  pads: { analog: 0.8, brass: 0.35, sub: 0.8 }, lead: 'pulse', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'saw', arpOct: -1, arpLevel: 0.7, sig: 'lead', glitch: 0.4, pump: 0.4,
};
/** Lava, the eruption: an organ that turns around its fifth and breaks through. */
const LAVA2: Draft = {
  key: 4, melody: ['7:4 6:4 4:8', '5:4 4:4 3:8', '7:4 6:4 8:8', '6:16'],
  verse: { melody: ['4:4 5:4 7:8', '8:4 7:4 5:8', '7:4 5:4 4:8', '3:4 2:4 1:8'], prog: '0m 5m 8M 7M' }, lift: 2, descant: { melody: ['2:8 4:8', '5:8 3:8', '2:8 5:8', '1:8 4:8'], verse: ['2:8 0:8', '3:8 5:8', '5:8 2:8', '6:8 4:8'], lead: 'violin', oct: 0, level: 0.65 }, double: 'horn', drive: ['0121012101210121', 0.5], braam: 0.9, summit: 1.2,
  z: 0.9, q: 0.5, bpm: 88, scale: HAR, bright: 0.54, progs: ['0m 5m 8M 7M', '8M7 8M 5m7 7M', '5m9 2d 0m 11d'],
  rhythms: [{ arp: '0121012101210121', bass: 'x..x..x.x..x..x.', drums: { taiko: 'x.....x.........', timpani: '............o.o.' } }, { arp: '0.1.2.1.0.1.2.1.', bass: 'x..x..x...x.x...', drums: { taiko: 'x.........x.....', tom: '......o.....o...' } }, { arp: '0..2..1.0..2..1.', bass: GALLOP, drums: { taiko: 'x.....x...x.....', gated: '........x.......' } }],
  pads: { organ: 1.3, brass: 0.7, choir: 0.6, sub: 0.8 }, lead: 'organ', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'short', arpOct: 0, arpLevel: 0.8, sig: 'lead', hits: 0.4, duet: 0.4, duetLead: 'horn',
};
/** Desert: a reed over the dunes, a drone that shivers. */
const DESERT: Draft = {
  key: 2, melody: ['0:3 1:1 2:12', '1:3 0:1 -1:12', '2:3 3:1 4:8 3:4', '2:6 1:2 0:8'],
  verse: { melody: ['4:3 3:1 4:12', '3:3 2:1 1:12', '2:3 3:1 2:12', '1:6 -1:2 0:8'], prog: '0M 10m 9m 10m' },
  z: 0.35, q: 0.4, bpm: 69, scale: HIJ, bright: 0.4, progs: ['0M 10m 0M 0M', '0M 6M 9m 0M', '9m 10m 0M 9m'],
  rhythms: [{ arp: '0.....2.....1...', bass: 'o...............', drums: { rim: 'x.....o...o.....' } }, { arp: '0...1.....2.....', drums: { rim: 'x.......o.......', tom: '-.....-...-.....' } }, { arp: '0.......2...1...', bass: 'o.........-.....', drums: { rim: 'x...o.....o.....', shaker: '....-.......-...' } }],
  pads: { analog: 0.5, strings: 0.25, drone: 0.5, sub: 0.5 }, lead: 'hollow', leadOct: 1, leadLevel: 1, stretch: 1, arp: 'harp', arpOct: 0, arpLevel: 0.4, sig: 'lead', wind: 0.6, echo: 0.3,
};
/** The same line on bare stone: no eastern scale, almost no wind, dry knocks. */
const ROCK = like(DESERT, {
  verse: { melody: ['4:3 3:1 4:12', '3:3 2:1 1:12', '2:3 3:1 2:12', '1:6 -1:2 0:8'], prog: '0m9 10M 8M 10M' },
  bpm: 63, scale: DOR, bright: 0.26, progs: ['0m9 10M 3M 0m', '0m7 7m7 8M7 3M', '8M 10M9 5m7 0m7'], leadOct: 0, lead: 'keys', leadLevel: 0.95, arp: 'piano', arpLevel: 0.35, wind: 0.08, space: 0.3, pads: { analog: 0.35, strings: 0.2, sub: 0.45 },
  rhythms: [{ arp: '0.........2.....', drums: { rim: 'o.........-.....' } }, { arp: '......1.........', drums: { rim: '........o.......', dust: '-.....-.......-.' } }, { arp: '0...........1...', drums: { tom: '-...............', rim: '......-.........' } }],
});
/** Gas giant: horns in broad daylight above an organ that rolls. */
const GAS1: Draft = {
  key: 2, melody: ['4:8 6:8', '5:12 4:4', '3:8 5:8', '4:16'],
  summit: 0.7, verse: { melody: ['7:12 6:4', '5:8 4:8', '3:12 2:4', '4:16'], prog: '5M 2m7 10M7 7m' }, lift: 3, descant: { melody: ['2:8 4:8', '7:8 5:8', '6:8 8:8', '7:8 4:8'], verse: ['5:8 7:8', '1:8 3:8', '6:8 8:8', '8:8 6:8'], lead: 'violin', oct: 0, level: 0.65 }, double: 'organ', drive: ['0212031202120313', 0.5], braam: 0.8,
  z: 0.95, q: 0.2, bpm: 66, scale: MIX, bright: 0.55, progs: ['0M 5M 10M 0M', '0M 2m7 10M7 7m', '10M7 7m9 5M 0M9'],
  rhythms: [{ arp: '0.2.1.2.0.2.1.2.', bass: 'x.......o.......', drums: { timpani: 'x.........-.o.o.' } }, { arp: '0...2...4...2...', bass: 'x.......o...o...', drums: { timpani: 'x...............' } }, { arp: '0.1.2.1.0.1.2.1.', bass: 'x...........o...', drums: { taiko: 'x...............', timpani: '........-...-.o.' } }],
  pads: { organ: 1, choir: 0.8, strings: 0.6, brass: 0.45, sub: 0.95 }, lead: 'horn', leadOct: 0, leadLevel: 0.95, stretch: 1, arp: 'organ', arpOct: 0, arpLevel: 0.35, sig: 'lead', duet: 0.5, hits: 0.3, every: 4,
};
/** Gas giant, the storm belt: slow synthesizers turn like clouds. */
const GAS2: Draft = {
  key: 0, melody: ['7:6 8:2 9:8', '8:12 6:4', '7:6 6:2 5:8', '6:16'],
  verse: { melody: ['4:6 5:2 7:8', '6:6 5:2 4:8', '5:6 4:2 3:8', '4:16'], prog: '0m 3M 5M 7m' }, lift: 2, descant: { melody: ['4:8 2:8', '3:8 1:8', '0:8 2:8', '2:8 4:8'], verse: ['2:8 4:8', '4:8 2:8', '7:8 5:8', '6:8 8:8'], lead: 'horn', oct: 0, level: 0.6 }, double: 'analog', drive: ['0213021302130213', 0.4], braam: 0.8, summit: 1,
  z: 0.35, q: 0.85, bpm: 88, scale: DOR, bright: 0.5, progs: ['0m 10M 5M 3M', '3M7 7m7 0m7 10M', '5M9 10M 3M7 7m7'],
  rhythms: [{ arp: '0..2..4.0..2..4.', bass: 'x.....8...x...8.', drums: { kick: 'x.........x.....', gated: '........x.......', hat: '..-...-...-...-.' } }, { arp: '0.1.2.4.2.1.2.1.', bass: 'x.....x.8.....x.', drums: { kick: 'x.......x.......', hat: '....-.......-...' } }, { arp: '0..1..2...4..2..', bass: OCTAVES, drums: { kick: 'x...x...x...x...', timpani: '............o.o.' } }],
  pads: { analog: 1.2, choir: 0.4, brass: 0.4, sub: 1 }, lead: 'analog', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'poly', arpOct: 0, arpLevel: 0.5, sig: 'lead', duet: 0.4, duetLead: 'horn', hits: 0.3, every: 4, sway: [0.3, 1], pump: 0.35, echo: 0.3,
};
/** Asteroids: a chase through broken beats, the riff returns to one tone. */
const BELT: Draft = {
  key: 9, melody: ['0:3 0:3 4:2 3:8', '0:3 0:3 5:2 4:8', '0:3 0:3 6:2 5:8', '4:3 2:3 1:10'],
  verse: { melody: ['4:3 4:3 3:2 2:8', '5:3 5:3 4:2 3:8', '4:3 4:3 3:2 1:8', '2:3 3:3 4:10'], prog: '0m 8M 10M 3M' }, double: 'pulse', drive: ['0213021302130213', 0.4], summit: 0.8,
  z: 0.15, q: 1, bpm: 112, scale: AEO, bright: 0.5, progs: ['0m 8M 5m 10M', '8M7 0m7 10M 7m', '5m9 8M 3M 10M9', '05 3M7 8M7 7m7'],
  rhythms: [
    { arp: '0213021302130213', bass: 'x.x.x.8.x.x.x.8.', drums: { kick: 'x..x....x.x.....', gated: '....x.......x...', hat: 'o.o.o.o.o.o.o.o.' } },
    { arp: '0.1402.10.1402.1', bass: 'x..x..x...x.8...', drums: { kick: 'x.....x..x......', rim: '....x......x..x.', dust: '-..-..-...-..-..' } },
    { arp: '01.201.401.201.4', bass: 'x.x8..x.x.x8..x.', drums: { kick: 'x.x....x..x.....', clap: '....x.......x...', hat: '..o...o...o...o.' } },
  ],
  pads: { analog: 0.8, sub: 0.5 }, lead: 'pulse', leadOct: 1, leadLevel: 0.95, stretch: 1, arp: 'saw', arpOct: 0, arpLevel: 0.6, sig: 'lead', glitch: 0.7, pump: 0.35,
};
/** Comet: an organ in full flight, sixteenths that never land, a violin above them. */
const COMET1: Draft = {
  key: 2, melody: ['4:8 8:8', '7:8 6:8', '4:8 9:8', '8:16'],
  summit: 0.35, verse: { melody: ['9:8 7:8', '8:8 6:8', '7:8 5:8', '4:16'], prog: '9m 7M 2M 0M' }, lift: 3, descant: { melody: ['2:8 4:8', '5:8 7:8', '4:8 2:8', '6:8 4:8'], verse: ['0:8 2:8', '4:8 1:8', '5:8 3:8', '2:8 4:8'], lead: 'horn', oct: 0, level: 0.65 }, double: 'violin', drive: ['0121042101210421', 0.45], braam: 0.4,
  z: 0.85, q: 0.3, bpm: 126, scale: LYD, bright: 0.56, progs: ['0M 9m 0M 7M', '4m7 0M7 9m9 2M9', '7M 9m9 0M9 11m7'],
  rhythms: [{ arp: '0121042101210421', bass: 'x.......o.......' }, { arp: '0.12.0140.12.014', bass: 'x.....o.x.......' }, { arp: '0.1.2.4.2.1.2.1.', bass: 'x...........o...' }],
  pads: { organ: 0.6, strings: 0.6, glass: 0.2, sub: 0.4 }, lead: 'violin', leadOct: 0, leadLevel: 1.2, stretch: 2, arp: 'organ', arpOct: 0, arpLevel: 0.45, sig: 'lead', shimmer: 0.2, echo: 0.3,
};
/** Comet, once in a hundred years: a voice, a pulse, a light that passes. */
const COMET2: Draft = {
  key: 5, melody: ['2:12 4:4', '3:12 2:4', '4:12 7:4', '6:16'],
  verse: { melody: ['7:12 6:4', '5:12 4:4', '3:12 5:4', '4:16'], prog: '9m 5M 2m 7M' }, lift: 2, descant: { melody: ['4:8 2:8', '5:8 3:8', '7:8 5:8', '6:8 4:8'], verse: ['2:8 4:8', '3:8 5:8', '1:8 3:8', '1:8 4:8'], lead: 'violin', oct: 0, level: 0.6 }, double: 'horn', drive: ['0213021302130213', 0.35], summit: 0.8,
  z: 0.5, q: 0.7, bpm: 92, scale: ION, bright: 0.52, progs: ['0M 5M 9m 7M', '9m9 2m7 0M9 4m7', '5M7 2m7 0M 7M'],
  rhythms: [{ arp: '0.2.1.2.4.2.1.2.', bass: OCTAVES, drums: { kick: 'o.........-.....', hat: '....-.......-...' } }, { arp: '0...2...4...2...', bass: 'x..x..x.8..x..x.', drums: { kick: 'o...............', hat: '....-.......-...' } }, { arp: '0.1...2.4.1...2.', bass: 'x.x...8.x.x...8.', drums: { kick: 'o.........-.....', gated: '........-.......' } }],
  pads: { analog: 0.9, strings: 0.4, sub: 0.45 }, lead: 'voice', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'keys', arpOct: 0, arpLevel: 0.4, sig: 'lead', shimmer: 0.25, echo: 0.4, pump: 0.25,
};
/** Nebula, the cradle: a line that sinks step by step while the chords grow brighter. */
const NEBULA1: Draft = {
  key: 2, melody: ['6:12 4:4', '5:12 4:4', '3:12 2:4', '4:16'],
  verse: { melody: ['4:12 5:4', '7:12 6:4', '8:12 7:4', '6:16'], prog: '0M7 9m 2M 7M' }, lift: 2, descant: { melody: ['2:8 4:8', '5:8 4:8', '3:8 5:8', '4:8 1:8'], verse: ['2:8 0:8', '0:8 2:8', '5:8 3:8', '1:8 4:8'], lead: 'cello', oct: -1, level: 0.9 }, double: 'cello', drive: ['0212031202120313', 0.3], summit: 0.25,
  z: 0.9, q: 0.2, bpm: 63, scale: LYD, bright: 0.54, progs: ['0M7 9m 2M 7M', '4m7 2M9 11m7 0M9', '7M 9m7 2M 4m7'],
  rhythms: [{ arp: '0...2...1...2...', bass: 'x...............' }, { arp: '0.....1...4.....', bass: 'x...............' }, { arp: '0...1...2...4...', bass: 'x.......-.......' }],
  pads: { organ: 0.9, choir: 0.7, strings: 0.9, sub: 0.5 }, lead: 'violin', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'harp', arpOct: 0, arpLevel: 0.5, sig: 'lead', grain: 0.2, echo: 0.3,
};
/** Nebula, neon mist: a sentence of an electric piano, and the city hums below. */
const NEBULA2: Draft = {
  key: 9, melody: ['2:6 1:2 0:8', '4:12 3:4', '2:6 1:2 -1:8', '0:16'],
  verse: { melody: ['6:6 5:2 4:8', '5:6 4:2 2:8', '4:6 2:2 1:8', '2:4 1:4 0:8'], prog: '3M 5M 7m7 0m7' }, summit: 0.5,
  z: 0.2, q: 0.95, bpm: 84, scale: DOR, bright: 0.48, progs: ['0m9 3M 0m7 5M', '8M7 0m7 3M9 10M9', '3M7 7m7 8M7 0m9'],
  rhythms: [{ arp: '0..2..4.0..2..4.', bass: 'x.....8...x...8.', drums: { kick: 'x.........x.....', gated: '........x.......', hat: '..-...-...-...-.' } }, { arp: '0..1..2...4..2..', bass: 'x.....x...8.....', drums: { kick: 'x...............', rim: '........o.......' } }, { arp: '0.2...4.0.2...4.', bass: OCTAVES, drums: { kick: 'x.........o.....', hat: '....-.......-...' } }],
  pads: { analog: 1.3, glass: 0.25, sub: 0.6 }, lead: 'keys', leadOct: 0, leadLevel: 1.1, stretch: 1, arp: 'poly', arpOct: 0, arpLevel: 0.35, sig: 'lead', grain: 0.4, pump: 0.3, echo: 0.5,
};
/** Nebula, pure ambient: four tones in four bars. */
const NEBULA3: Draft = {
  key: 5, melody: ['0:16', '6:16', '4:16', '5:16'],
  verse: { melody: ['7:16', '4:16', '6:16', '2:16'], prog: '9m9 7M9 4m9 0M9' }, summit: 0,
  z: 0.4, q: 0.4, bpm: 60, scale: LYD, bright: 0.4, progs: ['0M7 4m9 7M9 2M9', '9m7 0M7 0M9 9m9', '2M9 7M9 4m7 9m7'],
  rhythms: [{}, { arp: '........1.......' }, { arp: '0.........4.....' }],
  pads: { analog: 0.7, strings: 0.4, organ: 0.3, choir: 0.2, sub: 0.4 }, lead: 'voice', leadOct: 0, leadLevel: 0.85, stretch: 1, arp: 'keys', arpOct: 0, arpLevel: 0.25, sig: 'lead', grain: 0.6, sway: [0.35, 3],
};
/** Nebula after the explosion: a cello that remembers. */
const NEBULA4: Draft = {
  key: 2, melody: ['4:6 5:2 4:8', '3:12 1:4', '2:6 3:2 4:8', '0:16'],
  verse: { melody: ['7:6 6:2 5:8', '4:12 5:4', '3:6 2:2 1:8', '4:16'], prog: '8M 3M 1M 0m' }, double: 'horn', drive: ['0121012101210121', 0.35], braam: 0.6,
  z: 0.7, q: 0.6, bpm: 69, scale: PHR, bright: 0.46, progs: ['0m 1M 8M 0m', '3M 10m7 0m7 5m', '0m7 5m7 3M 8M7'],
  rhythms: [{ arp: '0.2.1.2.0.2.1.2.', bass: 'x.......o.......', drums: { taiko: 'x...............' } }, { arp: '0...2...1...2...', bass: 'x.........^.....', drums: { taiko: 'x...............' } }, { arp: '0.1.2...0.1.2...', bass: 'x.......8.......', drums: { taiko: 'x.........-.....' } }],
  pads: { analog: 0.8, organ: 0.5, brass: 0.3, sub: 0.8 }, lead: 'cello', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'short', arpOct: 0, arpLevel: 0.4, sig: 'lead', grain: 0.3, swell: 0.4,
};
/** The nebulae condensed into stars: clear separate tones instead of a haze, no drums, a muted twinkle. */
const TWINKLE: Rhythm[] = [{ arp: '0.2...1.4...2...', bass: 'o...............' }, { arp: '..1.4...2.1...4.', bass: 'o.......-.......' }, { arp: '2...4.1...2.4...', bass: 'o...............' }];
const STARS = { bright: 0.6, arp: 'keys' as Voice, arpOct: 0, arpLevel: 0.45, rhythms: TWINKLE, lift: undefined, descant: undefined, drive: undefined, braam: undefined, double: undefined, summit: 0.3, grain: 0, swell: 0, shimmer: 0.6, pump: 0 };
const CLUSTER = [
  like(NEBULA1, { ...STARS, bpm: 72, lead: 'piano', pads: { strings: 0.6, organ: 0.4, glass: 0.4, sub: 0.35 } }), like(NEBULA2, { ...STARS, z: 0.4, q: 0.5, lead: 'bell', pads: { analog: 0.7, glass: 0.5, sub: 0.4 } }),
  like(NEBULA3, { ...STARS, bpm: 72, lead: 'violin', leadLevel: 1.1, arp: 'bell', pads: { strings: 0.3, analog: 0.4, glass: 0.4, sub: 0.35 } }),
  // Without the dark second degree.
  like(NEBULA4, { ...STARS, verse: { melody: ['7:6 6:2 5:8', '4:12 5:4', '3:6 2:2 1:8', '4:16'], prog: '8M7 3M 10M9 0m7' }, z: 0.5, q: 0.4, bpm: 76, lead: 'glass', scale: AEO, progs: ['0m9 10M 8M7 0m7', '3M 5m7 0m7 8M', '0m7 10M9 3M 5m7'], pads: { analog: 0.6, strings: 0.4, glass: 0.35, sub: 0.4 } }),
];
/** Galaxy: the mark of the game with everything that can play, and a quiet question that belongs to nobody. */
const GALAXY: Draft = {
  key: 2, melody: MARK, verse: VERSE, lift: 3, descant: { ...AGAINST, lead: 'violin', oct: 0, level: 0.65 }, double: 'horn', drive: ['0212031202120313', 0.6], braam: 0.8, summit: 1.2,
  counter: { melody: ['r:8 4:4 2:4', 'r:8 2:8', 'r:8 1:8', '4:12 r:4'], leads: [['voice', 0, 0.95], ['cello', -1, 1.5], ['keys', 0, 0.9]] },
  z: 0.8, q: 0.65, bpm: 96, scale: AEO, bright: 0.54, progs: ['0m 8M 10M 5m', '8M7 5m7 3M 8M7', '0m9 8M 0m7 5m9', '5m 8M 3M 8M'],
  rhythms: [{ arp: '0212021202120212', bass: GALLOP, drums: { taiko: 'x.......x.x.....', kick: 'x...x...x...x...' } }, { arp: '0124012401240124', bass: 'x..x..x.8.x.8...', drums: { taiko: 'x.....x.x...x...', timpani: '..............o.' } }, { arp: '0.2.1.4.2.1.4.2.', bass: OCTAVES, drums: { kick: 'x...x...x...x...', taiko: 'x.........x.....', gated: '....x.......x...' } }],
  pads: { organ: 0.9, analog: 0.9, brass: 0.7, strings: 0.5, sub: 0.7 }, lead: 'horn', leadOct: 0, leadLevel: 0.95, stretch: 1, arp: 'short', arpOct: 0, arpLevel: 0.9, sig: 'lead', pump: 0.3, duet: 0.5, duetLead: 'organ',
};
/** The builders: fifths stacked on fifths, a tower of three tones, on an organ driven by a machine. */
const MACHINE: Draft = {
  key: 2, melody: ['0:3 4:3 8:10', '0:3 5:3 7:10', '2:3 6:3 8:10', '4:6 3:2 1:8'],
  verse: { melody: ['7:3 6:3 4:10', '8:3 7:3 5:10', '6:3 5:3 3:10', '4:8 1:8'], prog: '0m 5M 10M 7m' }, lift: 3, descant: { melody: ['4:8 2:8', '5:8 7:8', '6:8 4:8', '3:8 1:8'], verse: ['2:8 4:8', '5:8 3:8', '1:8 3:8', '6:8 8:8'], lead: 'violin', oct: 0, level: 0.6 }, double: 'horn', drive: ['0212031202120313', 0.5], braam: 1,
  z: 0.8, q: 0.65, bpm: 96, scale: DOR, bright: 0.48, progs: ['0m 5M 3M 10M', '0m 8M 3M 7m', '7m 5M 0m7 3M', '0m 10M 3M 0m'],
  rhythms: [
    { arp: '0213021302130213', bass: 'x.x.x.x.x.x.x.x.', drums: { kick: 'x.........x.....', gated: '........x.......', tick: '..-...-...-...-.' } },
    { arp: '0124012401240124', bass: 'x.8.x.8.x.8.^.x.', drums: { kick: 'x.......x.......', clank: '........o.......', tick: '..-...-...-...-.' } },
    { arp: '0213021302130214', bass: 'x..x..x.8..x..x.', drums: { kick: 'x.........x.....', clank: '..............o.', rim: '....-.......-...' } },
  ],
  pads: { organ: 1.4, dark: 0.6, brass: 0.5, analog: 0.5, sub: 0.85 }, lead: 'organ', leadOct: 0, leadLevel: 1.15, stretch: 1, arp: 'saw', arpOct: 0, arpLevel: 0.55, sig: 'lead', duet: 0.45, duetLead: 'horn', hits: 0.8, every: 2,
};
// All megastructures share the melody, the mark of their builders. Everything else tells them apart.
/** Swarm: thousands of mirrors, a fast broken sequencer and an analog lead, no organ. */
const SWARM = like(MACHINE, {
  ...PLAIN, summit: 0.9,
  z: 0.15, q: 1, bpm: 116, bright: 0.56, progs: ['0m9 10M 0m7 7m7', '3M7 5M9 8M7 3M9', '5M9 3M 0m9 10M9'], pads: { analog: 1.1, glass: 0.3, sub: 0.6 }, lead: 'analog', leadLevel: 0.9, arpLevel: 0.75, duet: 0, hits: 0, glitch: 0.5, sway: [0.25, 1], pump: 0.4,
  rhythms: [
    { arp: '02.14.02140.21.4', bass: 'x..x..8...x..8..', drums: { kick: 'x.....x...x.....', tick: 'o.-.o.-.o.-.o.-.' } },
    { arp: '0.21.40.21.40.21', bass: 'x.8...x.x.8...x.', drums: { kick: 'x...x...x...x...', gated: '....x.......x...', rim: '...-..-....-..-.' } },
    { arp: '041.0214.0410.21', bass: '..x..x.8..x..x.8', drums: { kick: 'x..x......x.....', hat: '..o...o...o...o.', dust: '.-...-..-...-..-' } },
  ],
});
/** Ringworld: a horizon that bends upwards, horn, organ and strings in major, broad and slow. */
const RING = like(MACHINE, {
  summit: 0.5, verse: { melody: ['7:3 6:3 4:10', '8:3 7:3 5:10', '6:3 5:3 3:10', '4:8 1:8'], prog: '0M 2m 5M 7M' }, descant: { melody: ['2:8 4:8', '5:8 7:8', '7:8 4:8', '6:8 8:8'], verse: ['4:8 2:8', '3:8 5:8', '7:8 5:8', '6:8 4:8'], lead: 'violin', oct: 0, level: 0.6 }, double: 'organ', braam: 0.3,
  z: 0.95, q: 0.15, bpm: 76, scale: ION, bright: 0.6, progs: ['0M 5M 9m 7M', '0M9 9m7 7M 4m7', '5M9 2m7 0M 5M'], pads: { strings: 1, organ: 0.8, choir: 0.4, brass: 0.3, sub: 0.6 }, lead: 'horn', leadLevel: 0.9, arp: 'harp', arpLevel: 0.6, duetLead: 'cello', hits: 0.25, every: 4, sway: [0.2, 4],
  rhythms: [
    { arp: '0.1.2.4.2.1.2.1.', bass: 'x...............', drums: { timpani: 'x...........-...' } },
    { arp: '0...1...2...4...', bass: 'x.......o.......', drums: { timpani: 'o...............' } },
    { arp: '0.2.4.2.1.2.4...', bass: 'x...........o...', drums: { timpani: 'x.........-.o...' } },
  ],
});
/** Stellar engine: iron, brass and a bass that pushes forward. */
const ENGINE = like(MACHINE, {
  verse: { melody: ['7:3 6:3 4:10', '8:3 7:3 5:10', '6:3 5:3 3:10', '4:8 1:8'], prog: '0m 8M 10M 7m' }, descant: { melody: ['4:8 2:8', '5:8 2:8', '7:8 4:8', '6:8 4:8'], verse: ['2:8 4:8', '7:8 5:8', '8:8 6:8', '6:8 4:8'], lead: 'violin', oct: 0, level: 0.6 }, braam: 1.3,
  z: 0.7, q: 0.8, bpm: 104, scale: AEO, bright: 0.44, progs: ['0m 8M 0m 3M', '05 5m7 8M7 7m', '8M7 10M 3M 0m'], pads: { brass: 1.1, analog: 0.7, dark: 0.4, sub: 1.1 }, lead: 'horn', leadLevel: 1, arp: 'saw', arpOct: -1, arpLevel: 0.7, bassLevel: 1.5, duetLead: 'horn', hits: 1, every: 2, pump: 0.35,
  rhythms: [
    { arp: '0.0.1.0.0.0.2.0.', bass: 'xxoxxxoxxxoxxxox', drums: { kick: 'x...x...x...x...', clank: '....x.......x...', crack: '..........o...o.' } },
    { arp: '0..0..1.0..0..2.', bass: 'x..xx.8.x..xx.8.', drums: { kick: 'x..x..x.x..x..x.', gated: '....x.......x...', tom: '............o.o.' } },
    { arp: '0.1.0...0.2.0...', bass: 'x.xxx.xxx.xxx.^x', drums: { taiko: 'x.....x...x.....', clank: '....o.......o..o', crack: 'x.......x.......' } },
  ],
});
/** Station: nobody answers. An electric piano with a long echo, no drums at all. */
const STATION = like(MACHINE, {
  ...PLAIN, summit: 0,
  z: 0.3, q: 0.45, bpm: 63, bright: 0.3, progs: ['0m9 5M 3M7 7m7', '7m7 2m7 0m7 10M7', '3M7 8M7 0m9 3M'], pads: { analog: 0.4, strings: 0.2, sub: 0.45 }, lead: 'keys', leadLevel: 0.9, arp: 'glass', arpLevel: 0.25, duet: 0, hits: 0, far: 0.15, echo: 0.9, space: 0.4, wind: 0.05,
  rhythms: [{ arp: '........2.......' }, { arp: '0...........1...' }, { arp: '......1.........', bass: '-...............' }],
});
/** Gate: low voices in the dark and sounds that run backwards. */
const GATE = like(MACHINE, {
  ...PLAIN,
  z: 0.75, q: 0.4, bpm: 69, bright: 0.32, progs: ['0m 1M7 0m 7m', '0m9 5M 8M7 3M', '8M 10M 0m 0m9'], pads: { dark: 1.1, organ: 0.5, sub: 0.9, drone: 0.9 }, lead: 'voice', leadOct: -1, leadLevel: 1, arp: 'reverse', arpLevel: 0.45, duet: 0, hits: 0, far: 0.6, swell: 0.4, fall: 0.3, echo: 0.4, sway: [0.35, 2],
  rhythms: [{ arp: '....2.......1...', bass: 'x...............' }, { arp: '0.........2.....', bass: 'x.........^.....' }, { arp: '..1.....2.....0.', bass: 'x...........v...' }],
});
/** Empty space: a distant horn above an organ, pieces of the mark. */
const VOID1: Draft = {
  key: 2, melody: ['0:4 4:12', 'r:4 3:4 2:8', '0:4 5:12', '4:16'],
  verse: { melody: ['7:4 5:12', 'r:4 6:4 4:8', '5:4 3:12', '4:16'], prog: '8M 3M 5m9 7m' }, summit: 0.3,
  z: 0.7, q: 0.3, bpm: 63, scale: AEO, bright: 0.4, progs: ['0m 10M 8M 0m', '3M 10M 5m9 7m', '0m9 8M7 5m7 3M'],
  rhythms: [{ arp: '0.......2.......' }, { arp: '0.........1.....' }, { arp: '....2.......4...' }],
  pads: { organ: 1.1, analog: 0.35, sub: 0.4 }, lead: 'horn', leadOct: 0, leadLevel: 0.6, stretch: 1, arp: 'keys', arpOct: 0, arpLevel: 0.4, sig: 'lead', space: 0.35, echo: 0.4,
};
/** Empty space: lights of the instruments, a sequencer at night. */
const VOID2: Draft = {
  key: 9, melody: ['4:6 3:2 r:8', '2:6 1:2 r:8', '4:6 5:2 r:8', '3:12 r:4'],
  verse: { melody: ['7:6 5:2 r:8', '6:6 4:2 r:8', '4:6 2:2 r:8', '1:12 r:4'], prog: '5M9 3M9 0m7 7m7' }, summit: 0,
  z: 0.15, q: 0.95, bpm: 84, scale: DOR, bright: 0.48, progs: ['0m9 3M 0m7 10M', '3M7 8M7 7m7 5M', '5M9 0m9 3M9 2m7'],
  rhythms: [{ arp: '0.1.2.4.2.1.2.1.', bass: 'x.....8...x...8.', drums: { kick: 'o.........-.....', hat: '....-.......-...' } }, { arp: '0.2.1.4.2.1.0...', bass: OCTAVES, drums: { kick: 'o...............', hat: '....-.......-...' } }, { arp: '0...1.2...4.2...', bass: 'x...8...x...8...', drums: { kick: 'o.........-.....' } }],
  pads: { analog: 1, sub: 0.5 }, lead: 'analog', leadOct: 0, leadLevel: 0.7, stretch: 1, arp: 'poly', arpOct: 0, arpLevel: 0.45, sig: 'lead', space: 0.35, pump: 0.25, echo: 0.5,
};
/** Empty space: a piano in the void. */
const VOID3: Draft = {
  key: 2, melody: ['4:6 2:2 r:8', '5:6 4:2 r:8', '7:6 6:2 4:8', '2:16'],
  verse: { melody: ['9:6 7:2 r:8', '8:6 6:2 r:8', '7:6 5:2 4:8', '4:16'], prog: '9m7 7M 5M7 0M9' }, summit: 0,
  z: 0.45, q: 0.3, bpm: 63, scale: ION, bright: 0.4, progs: ['0M9 5M7 9m7 0M', '9m7 2m7 5M9 4m7', '4m7 5M7 0M7 9m9'],
  rhythms: [{}, { arp: '........0.......' }, { arp: '..........1.....' }],
  pads: { strings: 0.3, organ: 0.35, analog: 0.25, sub: 0.3 }, lead: 'piano', leadOct: 0, leadLevel: 0.63, stretch: 1, arp: 'keys', arpOct: 0, arpLevel: 0.25, sig: 'lead', echo: 0.8, space: 0.35,
};
/** Empty space: somebody watches. A cello above a pulse that does not blink. */
const VOID4: Draft = {
  key: 4, melody: ['r:8 4:8', '5:12 4:4', '3:12 2:4', '4:16'],
  verse: { melody: ['r:8 7:8', '6:12 5:4', '4:12 2:4', '1:16'], prog: '8M7 3M7 0m9 7m' }, summit: 0.3,
  z: 0.5, q: 0.8, bpm: 76, scale: AEO, bright: 0.44, progs: ['0m 5m 10M 7m', '8M7 1M 5m7 0m9', '0m9 8M9 5m7 3M7'],
  rhythms: [{ arp: '4.......2.......', bass: 'x.x.x.x.x.x.x.x.' }, { arp: '2...........4...', bass: 'xxx.xxx.xxx.xxx.' }, { arp: '....4.......2...', bass: 'x..x..x.x..x..x.' }],
  pads: { analog: 0.8, strings: 0.3, sub: 0.6 }, lead: 'cello', leadOct: -1, leadLevel: 0.9, stretch: 1, arp: 'glass', arpOct: 0, arpLevel: 0.35, sig: 'lead', space: 0.35, glitch: 0.15,
};
/** Empty space: a voice and a glow. */
const VOID5: Draft = {
  key: 5, melody: ['4:12 r:4', '6:12 r:4', '3:12 r:4', '4:16'],
  verse: { melody: ['7:12 r:4', '4:12 r:4', '5:12 r:4', '2:16'], prog: '9m7 4m7 2M9 0M9' }, summit: 0,
  z: 0.4, q: 0.4, bpm: 60, scale: LYD, bright: 0.4, progs: ['0M 4m 2M 0M', '9m7 7M 11m7 4m7', '0M9 0M7 2M9 7M'],
  rhythms: [{}, { arp: '........2.......' }, { arp: '....1...........' }],
  pads: { analog: 0.6, organ: 0.3, choir: 0.25, sub: 0.35 }, lead: 'voice', leadOct: 0, leadLevel: 0.65, stretch: 1, arp: 'keys', arpOct: 0, arpLevel: 0.2, sig: 'lead', shimmer: 0.2, wind: 0.15, space: 0.35, sway: [0.3, 3],
};


// ---- What is left of the megastructures: the melody of the builders, slower, quieter and full of holes, as if the mechanism could not start ----
/** Destroyed: shreds of the melody above a dull hum, distant strokes and the grinding of metal. No rhythm is left. */
const ruin = (t: Draft, o: Partial<Draft>): Draft => like(t, {
  ...PLAIN, verse: undefined, summit: 0, z: 0.4, q: 0.2, bpm: Math.round(t.bpm * 0.72), bright: 0.2, melody: ['0:4 8:4 r:8', 'r:4 0:4 7:8', '2:4 r:12', 'r:8 4:8'], pads: { drone: 1.8, sub: 0.35, dark: 0.35 }, arpLevel: 0.22, bassLevel: 0.6, duet: 0, hits: 0, glitch: 0.2, sway: [0.45, 3], space: 0.42, echo: 0.7, far: 0.9, grind: 1,
  rhythms: [{ arp: '0...............' }, { arp: '..........1.....', bass: '-...............' }, { arp: '....2...........' }], ...o,
});
/** Unfinished: the question of the melody without its answer, and a hollow knocking without a bass. */
const frame = (t: Draft, o: Partial<Draft>): Draft => like(t, {
  ...PLAIN, verse: undefined, summit: 0, z: 0.35, q: 0.4, bpm: Math.round(t.bpm * 0.8), bright: 0.32, melody: ['0:3 4:3 8:10', '0:3 5:5 r:8', '2:4 6:4 r:8', 'r:16'], pads: { cold: 0.45, strings: 0.2 }, arpLevel: 0.28, duet: 0, hits: 0, glitch: 0.1, sway: [0.3, 2], space: 0.35, echo: 0.5, far: 0,
  rhythms: [{ arp: '0.....2.........', drums: { rim: 'o.....-.........' } }, { arp: '........1...2...', drums: { tom: '-.......-.......', rim: '......-.........' } }, { arp: '0...2...........', drums: { rim: 'o..-............', dust: '........-.-.....' } }], ...o,
});
const RUINS: Record<RuinKind, Draft[]> = {
  dysonRuin: [ruin(MACHINE, { lead: 'organ', leadLevel: 0.9, arp: 'bell', bright: 0.24 })], dysonFrame: [frame(MACHINE, { lead: 'organ', leadLevel: 0.9, arp: 'saw' })],
  swarmRuin: [ruin(SWARM, { lead: 'analog', arp: 'glass', pads: { drone: 1.4, analog: 0.3, sub: 0.3 }, glitch: 0.5 })], swarmFrame: [frame(SWARM, { lead: 'analog', arp: 'saw', glitch: 0.35, rhythms: [{ arp: '0..2............', drums: { tick: 'o..-............' } }, { arp: '......1..2......', drums: { tick: '......o..-......', rim: 'o...............' } }, { arp: '0.........3.....', drums: { dust: '..-.-.....-.....', rim: '-...............' } }] })],
  ringworldRuin: [ruin(RING, { lead: 'cello', leadOct: -1, leadLevel: 1.1, arp: 'harp', pads: { drone: 1.5, strings: 0.3, sub: 0.35 } })], ringworldFrame: [frame(RING, { lead: 'horn', leadLevel: 0.85, arp: 'harp', pads: { strings: 0.55, cold: 0.2 } })],
  engineRuin: [ruin(ENGINE, { lead: 'horn', leadOct: -1, leadLevel: 0.95, arp: 'bell', pads: { drone: 1.9, brass: 0.25, sub: 0.45 } })], engineFrame: [frame(ENGINE, { lead: 'horn', leadLevel: 0.9, arp: 'saw', arpOct: -1, rhythms: [{ arp: '0...0...........', drums: { clank: 'o...-...........' } }, { arp: '........0..1....', drums: { clank: '........o.......', rim: '-..-............' } }, { arp: '0.....1.........', drums: { tom: 'o.....-.........', clank: '............-...' } }] })],
  stationRuin: [ruin(STATION, { lead: 'keys', arp: 'glass', bpm: 52, pads: { drone: 1.5, sub: 0.3 }, wind: 0.2 })], stationFrame: [frame(STATION, { lead: 'keys', arp: 'glass', bpm: 55, wind: 0.1 })],
  gateRuin: [ruin(GATE, { lead: 'voice', leadOct: -1, arp: 'reverse', bpm: 54, pads: { drone: 1.7, dark: 0.7, sub: 0.35 } })], gateFrame: [frame(GATE, { lead: 'voice', leadOct: -1, arp: 'reverse', bpm: 58, pads: { dark: 0.6, cold: 0.3 } })],
};

// ---- Events ----
/** Visitors: a voice in a scale of whole steps, sounds that run backwards, no beat to hold on to. */
const ALIENS: Draft = {
  key: 2, melody: ['3:6 7:10', '4:6 1:10', '3:6 6:10', '1:16'],
  verse: { melody: ['8:6 4:10', '7:6 3:10', '6:6 2:10', '4:16'], prog: '7M 2M7 4m7 0M9' }, summit: 0.4,
  z: 0.4, q: 0.65, bpm: 72, scale: LYD, bright: 0.5, progs: ['0L 7M 4m7 2M', '2M7 0M9 11m7 7M', '9m9 4m7 0L 2M9'],
  rhythms: [{ arp: '..0.....2...1...', bass: 'o...............' }, { arp: '0.....4.....2...', bass: 'o.........-.....' }, { arp: '....1...4.....2.', bass: '-.......8.......' }],
  pads: { analog: 0.8, glass: 0.5, choir: 0.5, sub: 0.55 }, lead: 'voice', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'reverse', arpOct: 0, arpLevel: 0.6, sig: 'lead', echo: 0.6, grain: 0.5, swell: 0.4, sway: [0.4, 1.5],
};
/** The explosion of a star: the organ returns to its tonic again and again and is thrown off, a falling tone, strokes on every second chord. */
const NOVA: Draft = {
  key: 2, melody: ['4:8 0:8', '5:8 0:8', '6:8 0:8', '7:16'],
  verse: { melody: ['7:6 8:2 9:8', '8:6 7:2 5:8', '6:6 5:2 3:8', '4:16'], prog: '8M 10M 5m 7M' }, lift: 3, descant: { melody: ['2:8 4:8', '5:8 7:8', '4:8 6:8', '3:8 5:8'], verse: ['2:8 5:8', '6:8 8:8', '5:8 3:8', '1:8 4:8'], lead: 'violin', oct: 0, level: 0.7 }, double: 'horn', drive: ['0121012101210121', 0.6], braam: 1.2, summit: 1.4,
  z: 1, q: 0.45, bpm: 76, scale: AEO, bright: 0.58, progs: ['0m 8M 3M 5m', '3M 1M7 7m 8M7', '0m 5m 10M 0m'],
  rhythms: [{ arp: '0.2.1.2.0.2.1.2.', bass: 'x.......x...o...', drums: { taiko: 'x.......x.o.....', timpani: '............o.o.' } }, { arp: '0.1.2.1.0.1.2.1.', bass: 'x.....o.x.......', drums: { taiko: 'x.....x.........' } }, { arp: '0212021202120212', bass: 'x...x...x...x...', drums: { taiko: 'x...o...x...o.o.', gated: '........x.......' } }],
  pads: { organ: 1.5, choir: 0.6, brass: 0.7, dark: 0.6, sub: 1.2 }, lead: 'organ', leadOct: 0, leadLevel: 1.1, stretch: 1, arp: 'short', arpOct: 0, arpLevel: 0.6, sig: 'lead', duet: 0.5, duetLead: 'horn', hits: 0.9, every: 2, fall: 0.9,
};
/** Two worlds approach each other: a slow heavy step that does not stop. */
const IMPACT: Draft = {
  key: 4, melody: ['0:6 1:2 0:8', '3:6 2:2 1:8', '4:6 5:2 4:8', '1:16'],
  verse: { melody: ['7:6 5:2 4:8', '5:6 4:2 3:8', '4:6 3:2 1:8', '0:16'], prog: '0m 8M 3M 1M' }, lift: 1, descant: { melody: ['4:8 3:8', '5:8 3:8', '2:8 4:8', '5:8 3:8'], verse: ['2:8 4:8', '2:8 5:8', '4:8 2:8', '3:8 5:8'], lead: 'violin', oct: 0, level: 0.6 }, double: 'cello', drive: ['0121012101210121', 0.45], braam: 1.2, summit: 1.3,
  z: 0.75, q: 0.6, bpm: 84, scale: PHR, bright: 0.45, progs: ['0m 5m 0m 1M', '8M 10m 3M 10m', '0m7 1M7 8M 6M'],
  rhythms: [{ arp: '0..0..1.0..0..2.', bass: 'x..x..x.x..x..^.', drums: { taiko: 'x..o..x...o.....' } }, { arp: '0...1...0...2...', bass: 'x...x...x...x...', drums: { taiko: 'x...o...x...o...', crack: '........o.......' } }, { arp: '0.0.1.0.0.0.2.0.', bass: 'x.x...x.x.x...^.', drums: { taiko: 'x.....x.x.......', gated: '........x.......', timpani: '............o.o.' } }],
  pads: { brass: 1.1, organ: 0.6, dark: 0.6, analog: 0.4, sub: 1.2 }, lead: 'horn', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'short', arpOct: 0, arpLevel: 0.6, sig: 'lead', hits: 0.7, every: 2, far: 0.6,
};
/** A guest that comes once in a million years: the flight of the comets, wide and slow. */
const GUEST = like(COMET1, {
  bpm: 108, bright: 0.5, lead: 'horn', leadLevel: 0.95, duet: 0.5, duetLead: 'violin', pads: { organ: 0.9, strings: 0.8, choir: 0.4, brass: 0.4, sub: 0.8 }, hits: 0.25, every: 4,
  rhythms: [{ arp: '0121042101210421', bass: 'x.......o.......', drums: { timpani: 'x...............' } }, { arp: '0.12.0140.12.014', bass: 'x.....o.x.......', drums: { timpani: 'o.........-.-...' } }, { arp: '0.1.2.4.2.1.2.1.', bass: 'x...........o...', drums: { timpani: 'x.......-.......' } }],
});
/** A world that lost its sun: a cello in the cold, long silences, a hum below. */
const ROGUE = like(ICE2, {
  key: 7, bpm: 56, bright: 0.24, lead: 'cello', leadOct: 0, leadLevel: 1, arp: 'keys', arpLevel: 0.22, wind: 0.2, echo: 0.8, space: 0.4, far: 0.4, pads: { drone: 1.2, organ: 0.25, analog: 0.25, sub: 0.4 },
  rhythms: [{}, { arp: '..........1.....' }, { arp: '....2...........', bass: '-...............' }],
});

// ---- Colonization ----
/** A port: neon above a bar in the dark. An electric piano swings, nobody is in a hurry. */
const PORT: Draft = {
  key: 10, melody: ['4:3 5:3 4:2 2:8', '1:3 2:3 1:2 0:8', '2:3 4:3 5:2 7:8', '6:4 4:12'],
  verse: { melody: ['7:3 6:3 5:2 4:8', '5:3 4:3 3:2 2:8', '3:3 4:3 5:2 7:8', '8:4 4:12'], prog: '9m7 5M7 2m7 7M' }, summit: 0,
  counter: { melody: ['r:8 4:4 2:4', 'r:8 4:8', 'r:8 4:4 5:4', '4:12 r:4'], leads: [['cello', -1, 1.3], ['analog', 0, 0.8], ['cello', -1, 1.1]] },
  z: 0.45, q: 0.5, bpm: 86, scale: ION, bright: 0.46, progs: ['0M 2m7 9m7 7M', '0M9 7M9 5M7 4m7', '9m7 5M 0M7 7M'],
  rhythms: [
    { arp: '0...2.1...4.2...', bass: 'x.....8.x...o...', drums: { hat: '..-...-...-...-.', kick: 'o.......-.......', rim: '....-.......-...' } },
    { arp: '0.1.2...1.2.4...', bass: 'x.......8.....-.', drums: { shaker: '-.-.-.-.-.-.-.-.', gated: '............-...' } },
    { arp: '..0...2...1...4.', bass: 'x...8...x...8...', drums: { kick: 'o.......-.......', clap: '....-.......-...', hat: '..-...-...-...-.' } },
  ],
  pads: { analog: 0.8, organ: 0.4, strings: 0.25, sub: 0.45 }, lead: 'keys', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'poly', arpOct: 0, arpLevel: 0.4, sig: 'lead', swing: 0.45, duet: 0.3, duetLead: 'cello', echo: 0.25, space: 0.15, pump: 0.2,
};
/** The night shift: the same song, slower, hummed above a piano. */
const PORT2 = like(PORT, {
  bpm: 76, bright: 0.38, lead: 'voice', leadLevel: 0.85, arp: 'piano', arpLevel: 0.4, duet: 0.3, duetLead: 'cello', pads: { strings: 0.4, organ: 0.4, analog: 0.25, sub: 0.45 }, swing: 0.3, space: 0.2,
  counter: { melody: PORT.counter!.melody, leads: [['keys', 0, 0.8], ['cello', -1, 1.2], ['keys', 0, 0.8]] },
  rhythms: [{ arp: '0...2...1...4...', bass: 'x.......o.......', drums: { shaker: '....-.......-...' } }, { arp: '0.....1...2.....', bass: 'x...........o...' }, { arp: '0...1.2...4...2.', bass: 'x.......-...o...', drums: { tom: '-.......-.......' } }],
});
/** Pirates: a crushed riff that stumbles over its blue note, oil drums and a whistle that mocks. */
const PIRATES: Draft = {
  key: 9, melody: ['0:2 0:2 2:2 0:2 3:2 4:2 3:4', '0:2 0:2 2:2 0:2 6:4 5:4', '3:2 3:2 5:2 3:2 6:4 5:4', '5:2 3:2 2:2 1:2 0:8'],
  verse: { melody: ['7:2 7:2 6:2 5:2 4:4 3:4', '7:2 7:2 6:2 5:2 3:8', '5:2 5:2 4:2 3:2 2:4 1:4', '0:2 r:2 0:2 r:2 0:4 1:4'], prog: '0m 5M 7m 05' }, braam: 0.4,
  counter: { melody: ['7:2 6:2 7:4 r:8', 'r:16', '8:2 9:2 7:4 r:8', '5:2 6:2 7:4 r:8'], leads: [['hollow', 0, 1], ['hollow', 0, 1], ['analog', 0, 1]] },
  z: 0.35, q: 0.9, bpm: 128, scale: [0, 2, 3, 5, 6, 7, 10], bright: 0.5, progs: ['05 05 5M 7m', '0m 10M 10M 7M', '0m 3M 5m 3M', '8M 10M 5M 05'],
  rhythms: [
    { arp: '1.2.4.2.1.2.4.2.', bass: 'x.o.x.o.x.o.x.o.', drums: { taiko: 'x.......x.o.....', clank: '....x.......x...', gated: '....o.......o...', shaker: 'o.-.o.-.o.-.o.-.' } },
    { arp: '..2.4.....2.4...', bass: 'x...x.8.x...x.8.', drums: { taiko: 'x.o...o.x.o.....', clank: '....x.......x.o.', tom: '......o...o...oo', shaker: 'o.-.o.-.o.-.o.-.' } },
    { arp: '124.124.124.124.', bass: 'x.xox.xox.xox.xo', drums: { kick: 'x...x...x...x...', taiko: '......x.......x.', gated: '....x.......x...', clank: '..o...o...o...o.' } },
  ],
  pads: { brass: 0.6, dark: 0.5, analog: 0.5, sub: 0.8 }, lead: 'grit', leadOct: -1, leadLevel: 1, stretch: 1, arp: 'short', arpOct: 0, arpLevel: 0.5, sig: 'lead', duet: 0, swing: 1, hits: 0.4, every: 4, fight: true, fill: 'tom',
};
/** Machines: one tone counted out, and an octave that flickers above it. No breath, no accidents, nobody at the controls. */
const DRONES: Draft = {
  key: 0, melody: ['0:2 0:2 7:2 0:2 0:2 6:2 4:4', '0:2 0:2 7:2 0:2 0:2 5:2 3:4', '0:2 0:2 8:2 0:2 0:2 7:2 6:4', '0:4 1:4 2:4 1:4'],
  verse: { melody: ['7:2 7:2 5:2 7:2 7:2 4:2 5:4', '6:2 6:2 4:2 6:2 6:2 3:2 4:4', '5:2 5:2 3:2 5:2 5:2 2:2 3:4', '4:4 5:4 4:4 1:4'], prog: '8M 3M 5m 7m' }, lift: 1, double: 'pulse', braam: 0.4,
  counter: { melody: ['r:4 4:12', 'r:4 2:12', 'r:4 4:12', 'r:4 3:12'], leads: [['glass', 0, 1.1], ['glass', 0, 1.1], ['glass', 0, 1]] },
  z: 0.05, q: 1, bpm: 140, scale: AEO, bright: 0.52, progs: ['0m 8M 0m 1M', '0m 3M 5m 8M', '0m 1M 8M 10m', '05 0m 10m 0m'],
  rhythms: [
    { arp: '0.0.1.1.2.2.1.1.', bass: 'x.xxx.xxx.xxx.xx', drums: { kick: 'x...x...x...x...', hat: 'o-o-o-o-o-o-o-o-', metal: '....x.......x...' } },
    { arp: '0121012101210121', bass: GALLOP, drums: { kick: 'x...x...x...x...', hat: '..x...x...x...x.', gated: '....x.......x...' } },
    { arp: '0.1.2.4.0.1.2.4.', bass: 'xxxxxxxxxxxxxxxx', drums: { kick: 'x...x...x.x.x...', tick: 'oooooooooooooooo', metal: '..o...o...o...o.', clap: '....x.......x...' } },
  ],
  pads: { analog: 0.9, cold: 0.4, drone: 0.35, sub: 0.6 }, lead: 'saw', leadOct: 0, leadLevel: 1.3, stretch: 1, arp: 'pulse', arpOct: 0, arpLevel: 0.4, sig: 'lead', glitch: 0.5, strict: true, fight: true, fill: 'rim', pump: 0.5,
};
/** A fleet of people: a march with snares, brass and an organ behind them. They believe they are right. */
const MARCH: Draft = {
  key: 7, melody: ['0:3 0:1 2:4 4:8', '5:3 4:1 3:4 2:8', '3:3 3:1 5:4 7:8', '6:4 4:8 r:4'],
  verse: { melody: ['7:3 7:1 6:4 4:8', '5:3 5:1 4:4 2:8', '3:3 4:1 5:4 3:8', '4:4 4:8 r:4'], prog: '0m 8M 5m 7M' }, lift: 2, descant: { melody: ['2:8 4:8', '7:8 5:8', '5:8 3:8', '4:8 6:8'], verse: ['2:8 4:8', '2:8 5:8', '7:8 5:8', '1:8 4:8'], lead: 'violin', oct: 0, level: 0.6 }, double: 'horn', drive: ['0.000.110.000.22', 0.5], braam: 0.6,
  counter: { melody: ['r:8 4:3 4:1 2:4', 'r:8 2:8', 'r:8 0:3 0:1 3:4', 'r:8 4:3 4:1 6:4'], leads: [['horn', -1, 1], ['horn', -1, 1], ['horn', -1, 0.9]] },
  z: 0.9, q: 0.5, bpm: 120, scale: AEO, bright: 0.55, progs: ['0m 8M 5m 3M', '0m 1M 10M 7m', '8M 5m 8M 10M', '0m 8M 5M 7m'],
  rhythms: [
    { arp: '0.000.000.000.00', bass: 'x...x...x...x.oo', drums: { taiko: 'x.......x.......', snare: 'x.--x.--x.--x-oo', timpani: '............o.o.' } },
    { arp: '0.001.001.002.11', bass: 'x.xxx.xxx.xxx.xx', drums: { kick: 'x...x...x...x...', snare: '..--x.--..--x-o-', timpani: 'x.......o.......' } },
    { arp: '0.0.1.0.2.0.1.0.', bass: 'x.....x.8.....x.', drums: { taiko: 'x.....x.x.......', snare: '--o---o---o-ooxx', tom: '..........o...o.' } },
  ],
  pads: { brass: 1.1, organ: 0.7, strings: 0.4, sub: 0.8 }, lead: 'horn', leadOct: 0, leadLevel: 1, stretch: 1, arp: 'short', arpOct: 0, arpLevel: 0.6, sig: 'lead', duet: 0.5, duetLead: 'horn', hits: 0.5, every: 4, fight: true, fill: 'snare',
};
/** Aliens that hunt: a voice that slides by semitones above a pulse that never closes its bar, chords that do not belong together. */
const HUNT: Draft = {
  key: 1, melody: ['0:5 1:3 3:6 r:2', '4:5 3:3 1:6 r:2', '5:4 4:4 3:4 1:4', '0:8 r:8'],
  verse: { melody: ['7:5 6:3 4:6 r:2', '5:5 4:3 3:6 r:2', '4:4 3:4 2:4 1:4', '0:8 r:8'], prog: '0m 8M 3M 1M' }, braam: 0.6,
  z: 0.35, q: 0.95, bpm: 138, scale: [0, 1, 3, 6, 7, 8, 11], bright: 0.44, progs: ['0m 4m 8M 0m', '0m 3M 4M 1M', '8M 0m 1M 9m', '5m 7m 8M 0m'],
  rhythms: [
    { arp: '0.....2...1.....', bass: 'x..x..x.x..x..x.', drums: { kick: 'x..x..x.x..x..x.', metal: '......o....o....', tick: '.-o-.-.-o-.-o-.-' } },
    { arp: '..2.....0.....1.', bass: 'x...x..x...x..^.', drums: { taiko: 'x......x........', tom: '....o......o..o.', dust: '-.-.-.-.-.-.-.-.', metal: 'o......o........' } },
    { arp: '1....2....0.....', bass: 'x.x..x.x..x.x..v', drums: { kick: 'x....x....x.....', crack: '..o....o....o...', tick: 'o.-.-o.-.-o.-.-.' } },
  ],
  pads: { dark: 0.7, analog: 0.7, glass: 0.4, drone: 1, sub: 0.7 }, lead: 'voice', leadOct: 0, leadLevel: 1.1, stretch: 1, arp: 'reverse', arpOct: 0, arpLevel: 0.6, sig: 'lead', duet: 0.3, duetLead: 'analog', metre: [14, 14, 16, 12], grain: 0.5, swell: 0.4, fall: 0.6, sway: [0.35, 1], hits: 0.35, every: 2, echo: 0.3, fight: true, fill: 'metal',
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
  title: [TITLE], founding: [FOUNDING],
  void: [VOID1, VOID2, VOID3, VOID4, VOID5],
  sunlike: [SUN], redDwarf: [DWARF1, DWARF2], redGiant: [GIANT1, GIANT2], blueStar: [BLUE], whiteDwarf: [COLD], neutron: [NEUTRON], pulsar: [PULSAR],
  supergiant: [like(GIANT1, { bpm: 69, bright: 0.46, hits: 0.35, every: 4, pads: { brass: 1.1, organ: 0.9, dark: 0.35, sub: 1.1 } }), like(GIANT2, { bright: 0.36, pads: { strings: 0.7, organ: 0.75, dark: 0.35, sub: 1 } })],
  blackHole: [HOLE], superHole: [TITAN], quasar: [QUASAR],
  earthlike: [EARTH], ocean: [OCEAN], ice: [ICE1, ICE2, ICE3], lava: [LAVA1, LAVA2], desert: [DESERT], rocky: [ROCK], moon: [MOON], belt: [BELT], comet: [COMET1, COMET2],
  gasGiant: [GAS1, GAS2], iceGiant: [like(GAS1, { bright: 0.5, pads: { organ: 0.8, choir: 0.8, strings: 0.6, glass: 0.25, sub: 0.9 } }), like(GAS2, { bright: 0.46, pads: { analog: 1.1, choir: 0.4, glass: 0.3, sub: 1 } })],
  nebula: [NEBULA1, NEBULA2, NEBULA3, NEBULA4],
  planetaryNebula: [like(NEBULA1, { bright: 0.6, shimmer: 0.25 }), like(NEBULA2, { bright: 0.56, shimmer: 0.25 }), like(NEBULA3, { bright: 0.46, shimmer: 0.25 }), like(NEBULA4, { bright: 0.54, shimmer: 0.2 })],
  remnant: [like(NEBULA1, { bright: 0.45, swell: 0.3, pads: { organ: 0.8, choir: 0.5, strings: 0.8, brass: 0.2, sub: 0.7 } }), like(NEBULA2, { bright: 0.42, swell: 0.3, pads: { analog: 1.2, brass: 0.25, sub: 0.75 } }), like(NEBULA3, { bright: 0.34, swell: 0.3, pads: { analog: 0.8, organ: 0.3, dark: 0.35, sub: 0.55 } }), like(NEBULA4, { bright: 0.44, far: 0.5, pads: { analog: 0.7, organ: 0.6, brass: 0.35, dark: 0.3, sub: 0.9 } })],
  cluster: CLUSTER, globular: CLUSTER.map((t) => like(t, { bpm: t.bpm - 6, bright: 0.55, shimmer: 0.8, pads: { ...t.pads, strings: (t.pads.strings ?? 0) + 0.25 } })), galaxy: [GALAXY],
  dyson: [MACHINE], swarm: [SWARM], ringworld: [RING], engine: [ENGINE], station: [STATION], gate: [GATE],
  wormhole: [WORM], rogue: [ROGUE], port: [PORT, PORT2],
  fightPirates: [PIRATES], fightAi: [DRONES], fightHostile: [MARCH], fightAliens: [HUNT],
  ...RUINS, evAliens: [ALIENS], evNova: [NOVA], evImpact: [IMPACT], evComet: [GUEST],
};
/**
 * Corrections of [the theme, its melody]. At the peak, next to the object, every theme measures -16 LUFS within 1 LU and empty space 3.5 LU less;
 * the melody stands 1 to 9 dB above the rest, depending on the kind of theme. The game then adds WEIGHT of `situation.ts`: large things are louder. Measured by an offline render:
 * `node scripts/render-music.mjs levels [kind ...]` prints these numbers, measured with the recordings. Run it after changing a theme.
 */
const GAIN: Partial<Record<Kind, [number, number][]>> = {
  void: [[0.838, 0.465], [0.597, 1.4], [1.56, 0.678], [0.621, 0.725], [1.14, 0.594]],
  title: [[0.197, 2.9]],
  redDwarf: [[1.06, 0.653], [0.717, 1.47]],
  blueStar: [[0.237, 2.1]],
  supergiant: [[0.191, 1.49], [0.26, 1.65]],
  ice: [[0.725, 0.599], [1.42, 0.939], [1.65, 0.402]],
  quasar: [[0.173, 2.5]],
  desert: [[0.893, 0.952]],
  comet: [[0.571, 1.39], [0.594, 1.11]],
  iceGiant: [[0.245, 1.44], [0.25, 2.12]],
  nebula: [[0.967, 0.749], [0.556, 0.718], [1.44, 0.471], [0.286, 1.83]],
  planetaryNebula: [[1.03, 0.748], [0.587, 0.711], [1.47, 0.499], [0.298, 1.92]],
  remnant: [[0.863, 0.742], [0.496, 0.692], [1.05, 0.576], [0.246, 1.9]],
  cluster: [[1.53, 0.592], [0.887, 1.13], [1.36, 0.753], [0.921, 0.878]],
  globular: [[1.46, 0.601], [0.845, 1.18], [1.29, 0.725], [0.859, 0.89]],
  swarm: [[0.439, 1.44]],
  gate: [[0.495, 0.948]],
  port: [[0.718, 0.846], [1.17, 0.675]],
  fightAliens: [[0.188, 1.9]],
  swarmFrame: [[1.12, 0.419]],
  engineFrame: [[1.83, 0.236]],
  gateFrame: [[0.881, 0.457]],
  evComet: [[0.497, 0.782]],
  founding: [[0.191, 2.01]],
  whiteDwarf: [[1.3, 0.339]],
  earthlike: [[0.721, 0.615]],
  rocky: [[1.61, 0.502]],
  ringworld: [[0.431, 0.791]],
  wormhole: [[0.369, 1.8]],
  fightPirates: [[0.214, 2.39]],
  dysonRuin: [[0.312, 1.21]],
  ringworldRuin: [[0.3, 1.09]],
  stationRuin: [[0.344, 0.894]],
  evAliens: [[0.972, 0.582]],
  neutron: [[0.715, 0.5]],
  redGiant: [[0.182, 1.62], [0.268, 1.67]],
  ocean: [[0.87, 0.678]],
  blackHole: [[0.16, 2.74]],
  lava: [[0.269, 1.7], [0.192, 2.33]],
  moon: [[2.79, 0.475]],
  gasGiant: [[0.231, 1.44], [0.238, 2.08]],
  galaxy: [[0.172, 1.75]],
  engine: [[0.144, 2.32]],
  rogue: [[1.18, 0.824]],
  fightAi: [[0.275, 4.99]],
  dysonFrame: [[1.42, 0.442]],
  ringworldFrame: [[1.82, 0.192]],
  stationFrame: [[1.47, 0.432]],
  evNova: [[0.128, 3]],
  sunlike: [[0.469, 1]],
  pulsar: [[0.43, 0.817]],
  superHole: [[0.171, 2.5]],
  belt: [[0.509, 0.923]],
  dyson: [[0.162, 2.3]],
  station: [[2.14, 0.433]],
  fightHostile: [[0.174, 1.7]],
  swarmRuin: [[0.25, 1.76]],
  engineRuin: [[0.316, 0.811]],
  gateRuin: [[0.267, 1.07]],
  evImpact: [[0.145, 2.05]],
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
