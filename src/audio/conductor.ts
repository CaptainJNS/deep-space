import { clamp, mix, smooth } from '../core/math';
import { boom, ensemble, Falling, filter, gain, hit, Orchestra, Pad, pluck } from './instruments';
import { notesOf, PEAK, pitchOf, shiftsOf, signatureOf, TOP, vary, type MotifNote, type Signature } from './motif';
import { CALM_SPACE, roomOf, WEIGHT, type Kind, type Situation } from './situation';
import { brassAt, LEVEL, Sampler, stringsAt } from './sampler';
import { CALLS, chordOf, THEMES, type Chord, type Drum, type PadName, type Rhythm, type Theme, type Voice } from './themes';

const mod = (a: number, n: number) => ((a % n) + n) % n;
const PADS: PadName[] = ['organ', 'strings', 'brass', 'cold', 'choir', 'glass', 'sub', 'dark', 'drone', 'analog'];
/** Loudness of a pad at weight 1. */
const PAD_GAIN: Record<PadName, number> = { organ: 0.17, strings: 0.17, brass: 0.22, cold: 0.24, choir: 0.62, glass: 0.10, sub: 0.17, dark: 0.55, drone: 0.17, analog: 0.2 };
const WARP_ARP = [[0, 1, 2, 3, 4, 3, 2, 1], [0, 2, 4, 1, 3, 5, 2, 4], [0, 3, 1, 4, 2, 5, 3, 1]];
/** A theme lives in sections; numbers are the weights of its layers. */
const SECTIONS = [
  { name: 'intro', weight: -2.5, pads: 0.85, lead: 0.9, arp: 0.35, drums: 0.12, bass: 0.35, bright: 0.65 },
  { name: 'build', weight: -1, pads: 0.95, lead: 0.9, arp: 0.85, drums: 0.6, bass: 0.85, bright: 0.9 },
  { name: 'peak', weight: 1, pads: 1.12, lead: 1.1, arp: 1, drums: 1, bass: 1, bright: 1.45 },
  { name: 'decline', weight: 0, pads: 1, lead: 0.8, arp: 0.75, drums: 0.55, bass: 0.75, bright: 0.8 },
] as const;
/** A fight has no time for silence: its quiet parts only step back. */
const BATTLE: { [K in keyof (typeof SECTIONS)[number]]: K extends 'name' ? string : number }[] = [
  { name: 'intro', weight: -1, pads: 0.85, lead: 0.95, arp: 0.6, drums: 0.75, bass: 0.9, bright: 0.9 },
  { name: 'build', weight: -0.3, pads: 0.95, lead: 1, arp: 0.9, drums: 0.9, bass: 1, bright: 1.1 },
  { name: 'peak', weight: 0.5, pads: 1.12, lead: 1.1, arp: 1, drums: 1.1, bass: 1.05, bright: 1.35 },
  { name: 'decline', weight: -1.2, pads: 0.9, lead: 0.75, arp: 0.45, drums: 0.65, bass: 0.8, bright: 0.8 },
];
/** Passes of the chords in each of them: about a minute for all four, and every round has another key, rhythm and harmony. */
const ROUND = [1, 2, 3, 1];
type Layer = 'pads' | 'lead' | 'arp' | 'drums' | 'bass' | 'bright';
/** Major and minor triads: stepping stones between keys. */
const TRIADS: Chord[] = Array.from({ length: 24 }, (_, i) => ({ root: i % 12, pcs: (i < 12 ? [0, 4, 7] : [0, 3, 7]).map((x) => (i + x) % 12) }));
/** Figures never climb above A5: what would is played an octave lower. */
const fold = (n: number, top = TOP) => { while (n > top) n -= 12; return n; };
const common = (a: number[], b: number[]) => a.filter((x) => b.includes(x)).length;

const need = (a: Chord, b: Chord) => common(a.pcs, b.pcs) >= 2;
/** Shortest way between two chords in which neighbours share at least two tones. */
export function bridge(from: Chord, to: Chord): Chord[] {
  if (need(from, to)) return [];
  const seen = new Set<Chord>(); let edge: Chord[][] = TRIADS.filter((t) => need(from, t)).map((t) => [t]);
  for (let depth = 0; depth < 6; depth++) {
    const done = edge.find((p) => need(p[p.length - 1], to)); if (done) return done;
    const nextEdge: Chord[][] = [];
    for (const p of edge) for (const t of TRIADS) if (!seen.has(t) && need(p[p.length - 1], t)) { seen.add(t); nextEdge.push([...p, t]); }
    edge = nextEdge;
  }
  return [];
}

/** `part` tells what the note is for: the melody, its second voice, the figure, the flight. */
export interface Trace { at: number; bar: number; what: string; note: number; part: Part }
export type Part = 'lead' | 'second' | 'counter' | 'answer' | 'descant' | 'arp' | 'bass' | 'drum' | 'chord' | 'pad' | 'warp' | 'colour' | 'rise' | 'signal' | 'skim' | 'haste' | 'cheer';
/** What a quest or a colony has come to: a few tones in the chord that sounds. */
export type Outcome = 'won' | 'lost' | 'founded';
/** Rooms the music is played in, see `Rooms` in audio.ts. */
export interface RoomMix { set(dry: number, vast: number, now: number): void }
/** Seconds: a shorter flight has no time for a climax; the flight begins to grow; before the theme opens only the breath in is left, without strokes. */
const CLIMB = 5, RISE = 11, BREATH = 0.5;
/** A line that sounds during one pass of the chords. */
interface Line { notes: MotifNote[]; stretch: number; lead: Voice; oct: number; level: number; pan: number; part: 'lead' | 'counter' | 'answer' | 'descant' }

/**
 * Plays the score. Sustained layers never stop: only their level and timbre move. Everything takes
 * an explicit time, so the same code runs live and in an offline render.
 *
 * The form: a melody of four bars and four chords make one pass; two or three passes make a section, four sections a round.
 * After one or two rounds next to the same object its next theme takes over.
 */
export class Conductor {
  readonly out: GainNode; private outWet: GainNode; private outEcho: GainNode;
  /** For tests: receives every note that is written. */
  trace: ((e: Trace) => void) | null = null;
  // What is being looked at and since when
  private kind: Kind = 'void'; private seed = 0; private candidate = 'void:0'; private since = 0;
  private sign: Signature; private take: number; private otherId = ''; private other: Theme = THEMES.void[0];
  /** The theme that colours the pads, and the one whose notes are played: it takes over on a bar line. `empty` is how space sounds at the moment. */
  private theme: Theme; private cur: Theme; private empty: Theme; private pending = false;
  // Smoothed state
  private energy = 0.2; private warp = 0; private danger = 0; private calm = 0; private worm = 0; private near = 1; private disk = 0; private share = 0; private z = 0.1; private q = 0.5; private bright = 0.3;
  private pad: Record<PadName, number> = { organ: 0, strings: 0.2, brass: 0, cold: 0, choir: 0, glass: 0, sub: 0.2, dark: 0, drone: 0, analog: 0 };
  private layer: Record<Layer, number> = { pads: 0.9, lead: 0.8, arp: 0.4, drums: 0.2, bass: 0.3, bright: 1 };
  private fx = { wind: 0, fall: 0, echo: 0, sway: 0, swayBars: 2 };
  private s: Situation = CALM_SPACE; private settle = false; private skim = 0; private grand = 0; private room = { dry: 0, vast: 0 };
  /** The end of the present warp. `ready`: the chords lead to the key of the theme that waits there; `swell`: the breath in has begun. */
  private goal: { at: number; id: string; kind: Kind; seed: number; ready: boolean; swell: boolean; done: boolean } | null = null; private quick = -1;
  private call: { notes: MotifNote[]; step: number; end: number } | null = null; private callAt = -1; private caller: string | undefined;
  // Score
  private bpm = 62; private step = 0; private next = -1; private last = -1; private bar = 0;
  private section = 0; private rounds = 0; private takeSince = 0; private leaving = false;
  /** Passes of the chords in this section and the place inside a pass, in bars. */
  private passes = 1; private pass = 0; private pos = 0; private hold = 1;
  private prog: string[] = []; private shift = 0; /** Chords on the way to another key, sixteenths for each of them and left for the present one. */
  private bridge: Chord[] = []; private gap = 8; private wait = 0; private restart = false;
  private chord: Chord = { root: 2, pcs: [2, 5, 9] }; private voices = [50, 57, 62, 65, 69]; private hummed = -1;
  private rhythm: Rhythm = {}; private recent: string[] = []; private variation = 0; private lately: number[] = []; private warpArp = 0;
  private lines: Line[] = [];
  /** The theme that has just left: its figure, bass and drums go on in the new harmony and fade, so that the pulse never stops. `last`: how loud they were. */
  private tail: { T: Theme; rhythm: Rhythm; arp: number; bass: number; drums: number; left: number; total: number } | null = null; private last3 = { arp: 0, bass: 0, drums: 0 };
  /** 0..1: how far the build has come. The whole section is one crescendo into the peak. */
  private grow = 0;
  private haste = 0; private cheer: { what: Outcome; step: number } | null = null;
  // Sound
  /** Recordings of the orchestra; empty until `loadSamples` fills the bank. */
  readonly samples: Sampler;
  private band: Orchestra; private pads: Record<PadName, Pad>; private fall: Falling;
  private notes: GainNode; private lead: GainNode; private leadEcho: GainNode; private arp: GainNode; private drums: GainNode; private bass: GainNode; private soft: GainNode; private pulse: GainNode;
  private air: GainNode; private airTone: BiquadFilterNode; private wind: GainNode; private windTone: BiquadFilterNode[] = [];

  constructor(private ctx: BaseAudioContext, dry: AudioNode, wet: AudioNode, echo: AudioNode, private rnd: () => number = Math.random, private rooms?: RoomMix) {
    this.sign = signatureOf(THEMES.void, Math.floor(rnd() * 1e9)); this.take = this.sign.take; this.shift = this.sign.shifts[this.take];
    this.theme = this.cur = this.empty = THEMES.void[this.take]; this.bpm = this.cur.bpm;
    this.out = gain(ctx, 1, dry);
    this.out.connect(gain(ctx, 0.55, wet));
    // The echo and the reverb of single voices branch off before `out`: they need the same weight.
    wet = this.outWet = gain(ctx, 1, wet); echo = this.outEcho = gain(ctx, 1, echo);
    // Sustained synthesizers, pipes and strings play as an ensemble; the pulsing ones breathe under the kick first.
    const wide = ensemble(ctx, this.out); this.pulse = gain(ctx, 1, wide);
    // Everything that belongs to the theme and not to the pads
    this.notes = gain(ctx, 1, this.out);
    this.lead = gain(ctx, 1, ensemble(ctx, this.notes, 0.0016)); this.leadEcho = gain(ctx, 0.2, echo); this.lead.connect(this.leadEcho); this.lead.connect(gain(ctx, 0.45, wet));
    this.arp = gain(ctx, 1, this.notes); this.arp.connect(gain(ctx, 0.28, echo)); this.arp.connect(gain(ctx, 0.25, wet));
    this.drums = gain(ctx, 1, this.notes); this.drums.connect(gain(ctx, 0.08, echo));
    this.bass = gain(ctx, 1, this.notes);
    this.soft = gain(ctx, 1, this.notes); this.soft.connect(gain(ctx, 0.5, echo)); this.soft.connect(gain(ctx, 0.8, wet));
    const samples = this.samples = new Sampler(ctx, rnd), plain = gain(ctx, 1, this.notes); plain.connect(this.leadEcho); plain.connect(gain(ctx, 0.45, wet));
    const band = this.band = new Orchestra(ctx, rnd, this.drums, this.lead, samples, this.lead, plain);
    const organ = ctx.createPeriodicWave(new Float32Array([0, 1, 0.62, 0.42, 0.34, 0.08, 0.2, 0.02, 0.22, 0, 0.05, 0, 0.09, 0, 0, 0, 0.07]), new Float32Array(17));
    // Small speakers are silent below 60 Hz: the overtones let the ear complete the bass.
    const deep = ctx.createPeriodicWave(new Float32Array([0, 1, 0.3, 0.16, 0.06]), new Float32Array(5)), hum = ctx.createPeriodicWave(new Float32Array([0, 1, 0.85, 0.55, 0.36, 0.22, 0.12, 0.05]), new Float32Array(8));
    // Choirs sing through formants: a bright "ah" and a low, closed "oh".
    const mouth = (...formants: [number, number, number][]) => { const m = gain(ctx, 1); for (const [f, q, l] of formants) { const b = filter(ctx, 'bandpass', f, q, gain(ctx, l, this.out)); m.connect(b); } return m; };
    this.pads = {
      // Two ranks of 8 foot and a soft 16 foot below them
      organ: new Pad(ctx, 5, (o, l) => { if (l < 2) o.setPeriodicWave(organ); else o.type = 'sine'; return { det: [-4, 4, -1200][l], level: [0.46, 0.46, 0.3][l] }; }, 3, 900, wide, { samples, who: () => 'organ', to: this.out, level: LEVEL.organPad }),
      strings: new Pad(ctx, 5, (o, l) => { o.type = 'sawtooth'; return { det: l ? 8 : -8, level: 0.42 }; }, 2, 900, wide, { samples, who: stringsAt, to: this.out, level: LEVEL.strings }),
      brass: new Pad(ctx, 3, (o, l) => { o.type = 'sawtooth'; return { det: [-9, 1, 10][l], level: 0.42 }; }, 3, 180, wide, { samples, who: brassAt, to: this.out, level: LEVEL.brass }),
      cold: new Pad(ctx, 4, (o, l) => { o.type = l ? 'triangle' : 'sawtooth'; return { det: l ? 6 : -11, level: l ? 0.5 : 0.22 }; }, 2, 1200, this.pulse),
      // Saw and pulse, wide apart, slowly out of tune: the polysynth of a night drive
      analog: new Pad(ctx, 4, (o, l) => { o.type = l ? 'square' : 'sawtooth'; return { det: l ? -11 : 9, level: l ? 0.26 : 0.5 }; }, 2, 900, this.pulse),
      choir: new Pad(ctx, 4, (o, l) => { o.type = 'sawtooth'; return { det: l ? 12 : -10, level: 0.45 }; }, 2, 3000, mouth([560, 4, 1], [1020, 7, 0.55], [2600, 9, 0.20])),
      glass: new Pad(ctx, 4, (o, l) => { o.type = 'sine'; return { det: l ? 1204 : 0, level: l ? 0.12 : 0.88 }; }, 2, 4000, this.out),
      sub: new Pad(ctx, 1, (o) => { o.setPeriodicWave(deep); return { det: 0, level: 1 }; }, 1, 260, this.out),
      dark: new Pad(ctx, 4, (o, l) => { o.type = 'sawtooth'; return { det: l ? 11 : -9, level: 0.45 }; }, 2, 900, mouth([310, 3, 1], [620, 5, 0.5])),
      // Two halves a few cents apart: one beat in about six seconds.
      drone: new Pad(ctx, 1, (o, l) => { o.setPeriodicWave(hum); return { det: l ? 7 : -1, level: 0.5 }; }, 2, 230, this.out),
    };
    this.fall = new Falling(ctx, this.out);
    const loop = (to: AudioNode, offset: number) => { const n = ctx.createBufferSource(); n.buffer = band.noise; n.loop = true; n.connect(to); n.start(0, offset); };
    this.air = gain(ctx, 0, this.out); this.airTone = filter(ctx, 'bandpass', 700, 0.8, this.air); loop(this.airTone, 0);
    // Hollow wind: two narrow bands that wander around tones of the chord
    this.wind = gain(ctx, 0, this.out); this.windTone = [filter(ctx, 'bandpass', 300, 16, this.wind), filter(ctx, 'bandpass', 520, 20, gain(ctx, 0.7, this.wind))]; this.windTone.forEach((f, i) => loop(f, 0.7 + i));
    // Slow breathing of the pads and the singers
    const lfo = (f: number, depth: number, ...to: AudioParam[]) => { const o = ctx.createOscillator(), g = gain(ctx, depth); o.frequency.value = f; o.connect(g); to.forEach((p) => g.connect(p)); o.start(); };
    lfo(0.07, 220, this.pads.cold.tone.frequency, this.pads.strings.tone.frequency); lfo(0.09, 260, this.pads.analog.tone.frequency); lfo(0.043, 60, this.airTone.frequency); lfo(0.051, 50, this.pads.drone.tone.frequency);
    this.openSection(0, true); this.chord = chordOf(this.prog[0], this.key); this.setVoices(0, 0.01);
  }
  /** Openness of the organ pipes: dark themes play them half closed. */
  private get tone() { return clamp(2 * this.bright, 0.35, 1); }
  private get key() { return mod(this.cur.key + this.shift, 12); }

  /** Call often. Schedules everything up to `now + ahead`. */
  update(now: number, s: Situation = CALM_SPACE, ahead = 0.2) {
    const dt = this.last < 0 ? 0.05 : Math.min(1.2, now - this.last);
    if (this.last >= 0 && dt < 0.03) { this.schedule(now, ahead); return; }
    this.s = s;
    // A glance shorter than two seconds changes nothing.
    const id = `${s.kind}:${s.seed}`;
    // The start screen opens with its own theme at once.
    if (this.last < 0 && s.kind === 'title' && this.kind !== 'title') { this.meet(s.kind, s.seed); this.candidate = id; this.adopt(now); this.tail = null; this.bridge = []; this.wait = 0; this.bpm = this.cur.bpm; this.chord = chordOf(this.prog[0], this.key); this.setVoices(0, 0.01); this.settle = true; }
    this.last = now;
    if (id !== this.candidate) { this.candidate = id; this.since = now; }
    this.aim(now, s);
    // The theme that waits at the end of a warp is saved for the arrival.
    const saved = this.goal && !this.goal.done && (this.goal.id === id || this.goal.at - now < RISE);
    // A fight is no glance: its theme starts at once.
    const urgent = !!THEMES[s.kind][0].fight;
    if (id !== `${this.kind}:${this.seed}` && !saved && now - this.since >= (urgent ? 0.2 : s.warp > 0.5 ? 5 : 2)) {
      this.meet(s.kind, s.seed);
      this.pending = true;
    }
    if (s.second !== 'void' && this.otherId !== `${s.second}:${s.secondSeed}`) { const all = THEMES[s.second]; this.otherId = `${s.second}:${s.secondSeed}`; this.other = all[signatureOf(all, s.secondSeed).take]; }

    const T = this.theme, V = this.empty, empty = this.kind === 'void', seen = id === `${this.kind}:${this.seed}`, orbit = clamp(s.orbit / 45);
    const fast = now < this.quick ? 0.2 : 1, ease = (cur: number, to: number, tc: number) => (this.settle ? to : cur + (to - cur) * (1 - Math.exp(-dt / (tc * fast))));
    this.grow = this.section === 1 && !this.bridging && !T.fight ? clamp((this.pass * 4 * this.hold + this.pos) / (this.passes * 4 * this.hold)) : 0;
    const rise = this.rising(now); this.skim = ease(this.skim, s.skim, 0.9); this.haste = ease(this.haste, s.haste, 2);
    this.warp = ease(this.warp, s.warp, 2.4); this.danger = ease(this.danger, s.danger, 1.2); this.worm = ease(this.worm, s.wormhole, 0.9); this.calm = ease(this.calm, orbit, 7); this.disk = ease(this.disk, s.disk, 1.5);
    this.near = ease(this.near, empty ? 1 : seen ? s.near : this.near, 1.8); this.share = ease(this.share, seen && !T.fight ? s.share : 0, 2.5);
    // From afar only a hint of the theme is mixed into empty space.
    const hint = empty ? 1 : 0.3 + 0.7 * smooth(0.05, 0.7, this.near), S = (T.fight ? BATTLE : SECTIONS)[this.section], S2 = this.other, G = T.gain, GV = V.gain;
    const e = clamp(0.2 + 0.34 * this.near * (empty ? 0 : 0.55 + 0.45 * s.size) + 0.14 * s.speed + 0.42 * s.warp + 0.35 * s.danger + 0.4 * s.wormhole + 0.4 * s.disk + 0.25 * s.skim + 0.15 * s.haste + 0.3 * rise + (T.fight ? 0.2 : 0)) * (1 - 0.45 * orbit);
    this.energy = ease(this.energy, e, e > this.energy ? 3 : 6);
    this.z = ease(this.z, clamp(mix(V.z, T.z, hint) + 0.14 * s.warp + 0.2 * s.danger), 3);
    this.q = ease(this.q, clamp(mix(V.q, T.q, hint) + 0.5 * s.warp + 0.4 * s.wormhole), 3);
    this.bright = ease(this.bright, clamp(mix(V.bright, T.bright, hint) * S.bright * (1 + 0.45 * this.grow + (this.wave ? 0.2 : 0)) + 0.25 * s.warp + 0.2 * s.danger + 0.2 * s.disk + 0.15 * s.skim + 0.35 * rise - 0.1 * orbit), 2.5);
    for (const l of ['pads', 'lead', 'arp', 'drums', 'bass', 'bright'] as Layer[]) this.layer[l] = ease(this.layer[l], S[l], 2);
    this.fx.wind = ease(this.fx.wind, mix((V.wind ?? 0) * GV, (T.wind ?? 0) * G, hint), 2.5); this.fx.fall = ease(this.fx.fall, (T.fall ?? 0) * G * hint * (1 + this.disk), 2.5); this.fx.echo = ease(this.fx.echo, T.echo ?? 0, 2); this.fx.sway = ease(this.fx.sway, T.sway?.[0] ?? 0, 3); this.fx.swayBars = T.sway?.[1] ?? 2;
    const { energy: E, warp: W, danger: D, calm: K, bright: B } = this, tc = 0.4;
    // Position inside the bar makes the pads swell and sink with the music.
    const phase = ((this.bar % this.fx.swayBars) + this.step / 16) / this.fx.swayBars, sway = 1 - this.fx.sway * (0.5 + 0.5 * Math.cos(phase * Math.PI * 2));
    const extra: Partial<Record<PadName, number>> = { cold: 0.25 * W + 0.3 * this.worm, strings: 0.25 * W * this.z + 0.1 * K, choir: 0.08 * K * this.z, brass: 0.3 * D + 0.25 * this.disk, sub: 0.2 * W + 0.2 * D + 0.35 * this.disk, organ: 0.15 * D * this.z, drone: 0.2 * D + 0.25 * this.disk };
    for (const p of PADS) {
      const own = mix((V.pads[p] ?? 0) * GV, (T.pads[p] ?? 0) * G, hint), to = own * (1 - 0.25 * this.share) + (S2.pads[p] ?? 0) * S2.gain * 0.38 * this.share + (extra[p] ?? 0);
      this.pad[p] = ease(this.pad[p], to, 2.2);
      const swing = p === 'sub' || p === 'drone' ? 1 - (1 - sway) * 0.4 : sway;
      this.pads[p].level(PAD_GAIN[p] * this.pad[p] * this.layer.pads * swing * (0.62 + 0.55 * E) * (1 + 0.25 * this.grow), now, tc);
    }
    this.pads.organ.bright(360 + 4600 * B * (0.5 + 0.7 * E) * sway, now, tc); this.pads.strings.bright(600 + 5600 * B * (0.45 + 0.7 * E), now, tc);
    this.pads.brass.bright(130 + 1500 * B * (0.4 + 0.8 * E) * (0.4 + 0.6 * sway) + 260 * D, now, tc); this.pads.cold.bright(420 + 2300 * B * (0.35 + E) + 700 * W, now, tc);
    this.pads.analog.bright(300 + 3000 * B * (0.3 + E) * (0.75 + 0.25 * sway) + 500 * W, now, tc);
    this.pads.choir.bright(1300 + 3200 * B, now, tc); this.pads.dark.bright(500 + 900 * B, now, tc);
    this.air.gain.setTargetAtTime((0.004 + 0.008 * this.q + 0.04 * W + 0.04 * this.worm + 0.02 * this.skim + 0.10 * rise * rise), now, tc); this.airTone.frequency.setTargetAtTime(420 + 1100 * W + 700 * this.worm + 200 * this.q + 500 * this.skim + 2400 * rise * rise, now, 1);
    // Small worlds are quiet and great ones loud, and so are the parts of a theme.
    this.grand = ease(this.grand, (empty ? 0 : (WEIGHT[this.kind] ?? 0) * hint) + S.weight + 2.5 * this.grow + (this.wave ? 1.5 : 0), this.section === 2 ? 0.5 : 2.5); for (const b of [this.out, this.outWet, this.outEcho]) b.gain.setTargetAtTime(10 ** (this.grand / 20), now, 0.3);
    const R = roomOf(this.kind), inside = empty ? 0 : smooth(0.15, 0.7, this.near); this.room.dry = ease(this.room.dry, R.dry * inside, 1.5); this.room.vast = ease(this.room.vast, Math.max(R.vast * inside, 0.7 * this.worm), 1.5); this.rooms?.set(this.room.dry, this.room.vast, now);
    this.wind.gain.setTargetAtTime(1.5 * this.fx.wind * (0.65 + 0.35 * Math.sin(now * 0.37) * Math.sin(now * 0.23 + 1)), now, 0.6);
    this.fall.level(0.20 * this.fx.fall, now, tc); this.fall.update(now, dt);
    this.leadEcho.gain.setTargetAtTime(0.18 + 0.8 * this.fx.echo, now, tc);
    this.settle = false;
    this.schedule(now, ahead);
  }
  /** Follows the end of a warp. A flight that is broken off gives the music back to what was there before. */
  private aim(now: number, s: Situation) {
    const L = s.landing, g = this.goal;
    if (L) {
      const id = `${L.kind}:${L.seed}`;
      if (!g || g.id !== id) { if (g?.ready && !g.done) this.release(); this.goal = L.at - now > CLIMB ? { at: L.at, id, kind: L.kind, seed: L.seed, ready: false, swell: false, done: false } : null; }
      // Far away the estimate jumps about; the last seconds are certain.
      else if (!g.done) g.at = L.at;
    } else if (g) {
      if (!g.done && g.at - now < 0.6) return;
      if (!g.done && g.ready) this.release();
      this.goal = null;
    }
  }
  private release() { this.wait = 0; this.bridge = []; this.restart = true; }
  /** 0..1: how close the end of the warp is. */
  private rising(at: number) { const g = this.goal; return g && !g.done ? smooth(RISE, 0.3, g.at - at) * clamp(this.warp * 2) : 0; }
  /** The chords go to the dominant of the key that waits at the end and stay there. */
  private lead5(at: number, len: number) {
    const g = this.goal!; if (g.ready || this.pending || this.step % 8) return;
    const all = THEMES[g.kind], sign = signatureOf(all, g.seed), T = all[sign.take], five: Chord = { root: mod(T.key + sign.shifts[sign.take] + 7, 12), pcs: [] }; five.pcs = [0, 4, 7, 10].map((x) => mod(five.root + x, 12));
    const way = [...bridge(this.chord, five), five]; if (g.at - at > (way.length + 1.5) * 8 * len) return;
    g.ready = true; this.bridge = way; this.gap = 8; this.wait = 0; this.lines = [];
  }
  /** The end of a warp: no waiting for the next bar, the theme opens with its peak. */
  private land(at: number) {
    const g = this.goal!; g.done = true;
    this.meet(g.kind, g.seed); this.candidate = g.id; this.since = at; this.quick = at + 1.6; this.near = Math.max(this.near, 0.85);
    this.grand = WEIGHT[g.kind] ?? 0; for (const b of [this.out, this.outWet, this.outEcho]) b.gain.setTargetAtTime(10 ** (this.grand / 20), at, 0.008);
    if (this.step) this.bar++; this.step = 0; this.adopt(at, 2); this.bridge = []; this.wait = 0; this.restart = false; this.bpm = this.cur.bpm;
    const L = 10 ** ((WEIGHT[g.kind] ?? 0) / 14); this.note('landing', 0, at, 'rise');
    this.band.drum('taiko', at, 0.95 * L, 0, this.drums); this.band.drum('crack', at, 0.4 * L, 0, this.drums); boom(this.ctx, at, 66, 30, 3.4, 0.34 * L, this.drums); this.band.drum('far', at + 0.03, 0.8 * L, 0, this.soft);
  }
  /** A fight begins: no way through the keys, a stroke on the next beat, and its riff is there. */
  private strike(at: number) {
    this.quick = at + 1.6; this.near = Math.max(this.near, 0.85); this.adopt(at, 1); this.bridge = []; this.wait = 0; this.restart = false; this.bpm = this.cur.bpm;
    this.note('strike', 0, at, 'rise'); this.band.drum('taiko', at, 0.5, 0, this.drums); this.band.drum('crack', at, 0.3, 0, this.drums); boom(this.ctx, at, 66, 32, 2, 0.15, this.drums);
  }
  /** The chord that sounds now and the next place on the grid: signals of the ship join in instead of cutting across. */
  get voice(): { chord: Chord; next: number } { return { chord: this.chord, next: this.next }; }
  /** For recordings and tests: the theme of this object as if it had been playing for a while, at the start of a section. */
  rehearse(s: Situation, section = 2, take?: number) {
    this.meet(s.kind, s.seed);
    if (take !== undefined) { this.take = take; this.theme = THEMES[s.kind][take]; if (s.kind === 'void') this.empty = this.theme; }
    this.candidate = `${s.kind}:${s.seed}`; this.since = 0; this.cur = this.theme; this.bpm = this.cur.bpm; this.shift = this.sign.shifts[this.take]; this.recent = [];
    this.openSection(section, true); this.bridge = []; this.wait = 0; this.chord = chordOf(this.prog[0], this.key); this.setVoices(0, 0.01); this.settle = true;
  }

  private schedule(now: number, ahead: number) {
    if (this.next < 0) this.next = now + 0.1;
    // After a long pause of the tab continue from the present moment.
    if (this.next < now - 0.3) this.next = now + 0.05;
    while (this.next < now + ahead) {
      const flash = this.s.flash, goal = this.goal, len = 15 / this.bpm;
      if (goal && !goal.done) { if (this.next + len / 2 >= goal.at) this.land(this.next); else if (this.warp > 0.2) this.lead5(this.next, len); }
      // Halves of a bar are bar lines too when a theme is waiting.
      // A pulsar is awaited until its next flash, and the old theme plays on until then.
      const flashes = this.theme.sync && flash ? mod(flash.at - this.next, flash.period) < len : null;
      if (this.pending && (flashes ?? this.step % (this.theme.fight ? 4 : 8) === 0)) {
        if (this.step) this.bar++;
        this.step = 0;
        if (this.theme.sync && flash) { this.bpm = 120 / flash.period; this.next += mod(flash.at - this.next, flash.period); }
        if (this.theme.fight) this.strike(this.next); else this.adopt(this.next);
        if (this.next >= now + ahead) { this.playStep(this.next); this.advance(); break; }
      }
      this.playStep(this.next); this.advance();
    }
  }
  private advance() {
    const T = this.cur, flash = this.s.flash;
    if (T.sync && flash) {
      // Two beats per flash; the grid leans towards the flashes seen by the player.
      this.bpm += (120 / flash.period - this.bpm) * 0.1;
      const P = flash.period, err = mod(this.next - flash.at - ((this.step % 8) / 8) * P + P / 2, P) - P / 2, len = 15 / this.bpm;
      this.next += len - clamp(err * 0.15, -0.1 * len, 0.1 * len);
    } else {
      const target = T.bpm + 22 * this.warp + 8 * this.danger + 6 * this.haste - 6 * this.calm + 12 * this.worm + 8 * this.disk;
      this.bpm += (target - this.bpm) * 0.045; // the tempo glides
      this.next += 15 / this.bpm;
    }
    // The chords that led here are over: the first pass begins with a new bar.
    if (this.restart) { this.restart = false; this.step = 0; this.bar++; this.pos = 0; this.pass = 0; return; }
    if (++this.step < this.end) return;
    this.step = 0; this.bar++; if (!this.bridging && ++this.pos >= 4 * this.hold) { this.pos = 0; this.pass++; }
  }
  /** Sixteenths in this bar. */
  private get end() { return this.cur.metre && !this.bridging ? this.cur.metre[this.pos % 4] : 16; }

  // ---- Form ----
  private get bridging() { return this.bridge.length > 0 || this.wait > 0; }
  /** Another object leads: its seed decides which theme opens and in which key. */
  private meet(kind: Kind, seed: number) {
    const all = THEMES[kind], before = this.empty;
    // Empty space sounds different at every return.
    this.kind = kind; this.seed = seed; this.sign = signatureOf(all, kind === 'void' ? Math.floor(this.rnd() * 1e9) : seed); this.take = this.sign.take;
    if (kind === 'void') { if (all[this.take] === before) this.take = (this.take + 1) % all.length; this.empty = all[this.take]; }
    this.theme = all[this.take]; this.leaving = false;
  }
  /** The new theme takes over the notes, the old one fades below it. The harmony gets there through chords with common tones. */
  private adopt(at: number, section = 0) {
    // The last word of a fight that is over
    if (this.cur.fight && !this.theme.fight) this.band.drum('far', at, 0.45, 0, this.soft);
    const old = this.cur, rhythm = this.rhythm; this.pending = false; this.leaving = false; this.cur = this.theme; this.rounds = 0; this.takeSince = at; this.shift = this.sign.shifts[this.take];
    this.openSection(section, true);
    const full = { T: old, rhythm, ...this.last3 }, total = this.theme.fight ? 12 : section ? 20 : this.bridge.length * this.gap + 32; this.tail = old === this.cur ? null : { ...full, left: total, total };
  }
  private nextSection(at: number) {
    const all = THEMES[this.kind], empty = this.kind === 'void', age = at - this.takeSince;
    if (this.section === 3) {
      if (this.leaving) { this.take = (this.take + 1) % all.length; this.theme = all[this.take]; if (empty) this.empty = this.theme; this.adopt(at); return; }
      this.rounds++;
    }
    // Empty space changes its theme every two or three minutes, an object after one or two rounds.
    const to = empty && this.section < 2 && age > 105 ? 3 : (this.section + 1) % SECTIONS.length;
    if (to === 3) this.leaving = all.length > 1 && (empty ? age > 95 : this.rounds > 0 || this.rnd() < 0.5);
    this.openSection(to, false);
  }
  private openSection(section: number, home: boolean) {
    const T = this.cur, P = T.progs.length, R = T.rhythms.length, last = this.recent[this.recent.length - 1]?.split('.').map(Number), opening = this.rounds === 0, from = this.shift;
    this.section = section;
    let p = 0, r = 0, v = 1 + (this.sign.turn % 5);
    // The first meeting is always the same: the harmony of the melody in the intro and all of the theme at the first peak.
    if (home) r = section === 0 ? 1 + (this.sign.turn % (R - 1)) : 0;
    else if (section !== 2 || !opening) {
      const pairs: string[] = [], fresh: [number, number, number][] = [];
      for (const id of this.recent.slice(-3)) pairs.push(id.slice(0, id.lastIndexOf('.')));
      // Nothing that was played lately, and both harmony and rhythm move on.
      for (let a = 0; a < P; a++) for (let b = 0; b < R; b++) for (let c = 1; c <= 5; c++) {
        if ((last && (a === last[0] || b === last[1])) || pairs.includes(`${a}.${b}`) || this.recent.includes(`${a}.${b}.${c}`) || (opening && section === 1 && (a === 0 || b === 0))) continue;
        fresh.push([a, b, c]);
      }
      [p, r, v] = fresh[Math.floor(this.rnd() * fresh.length)] ?? [(this.recent.length + 1) % P, (this.recent.length + 1) % R, v];
    }
    this.recent.push(`${p}.${r}.${v}`); if (this.recent.length > 8) this.recent.shift();
    this.rhythm = T.rhythms[r]; this.variation = v; this.prog = T.progs[p].split(' '); this.warpArp = Math.floor(this.rnd() * WARP_ARP.length);
    // One pass lasts 9 to 15 seconds. The first intro is short: the player has already come close.
    const n = Math.round(clamp(27 / ((960 * T.stretch) / T.bpm), 2, 3));
    // A melody with a verse is told to its end: the build says it once, the peak twice. Slow ones waste no time around it.
    this.passes = T.verse && !T.fight ? (n < 3 && !T.counter ? [1, 2, 4, 1] : [home && !T.counter ? 1 : 2, 2, 4, 2])[section] : T.fight ? ROUND[section] : section === 0 && home ? (T.counter ? 2 : 1) : section === 3 ? n - 1 : n;
    // Later rounds may visit a neighbouring key; the next intro returns home.
    if (section === 0) this.shift = this.sign.shifts[this.take];
    else if (section === 1 && !opening && this.kind !== 'void' && (T.fight || this.rnd() < 0.4)) { const near = shiftsOf(T).filter((x) => x !== this.shift && Math.abs(x - this.shift) <= 3); this.shift = near[Math.floor(this.rnd() * near.length)] ?? this.shift; }
    this.pos = 0; this.pass = 0; this.hold = T.stretch;
    this.bridge = home || this.shift !== from ? bridge(this.chord, chordOf(this.prog[0], this.key)) : []; this.wait = 0;
    this.gap = this.bridge.length > 2 && !T.sync ? 4 : 8;
  }
  /** The peak opens: a stroke, a fall into the deep and a cymbal, as heavy as the theme allows. */
  private summit(at: number) {
    const T = this.cur, k = T.gain * smooth(0.35, 0.8, this.near) * (1 - 0.7 * this.calm) * (T.summit ?? smooth(0.2, 0.8, T.z)); if (k < 0.04) return;
    this.drum('taiko', at, 1.1 * k, 0); this.drum('crash', at, 0.8 * k, 0.2, this.soft); this.drum('far', at, 0.8 * k, 0, this.soft); boom(this.ctx, at, 64, 29, 3.4, 0.5 * k, this.drums);
  }
  /** The last two passes of a great peak: another key, one more line, one more step of loudness. */
  private get versed() { return !!this.cur.verse && this.pass % 2 === 1 && !(this.cur.counter && this.section % 3 === 0); }
  private get wave() { return this.section === 2 && this.pass > 1 && !!this.cur.lift; }
  private harmony(at: number) {
    const T = this.cur;
    if (this.bridging) {
      if (this.wait === 0) { this.chord = this.bridge.shift()!; this.note('bridge', this.chord.root, at, 'chord'); this.samples.root = this.chord.root; this.setVoices(at, 0.22); this.wait = this.gap; }
      // Before the end of a warp the last chord is held until it is resolved.
      if (--this.wait === 0 && !this.bridge.length) { if (this.goal?.ready && !this.goal.done) this.wait = 1; else this.restart = true; }
      return;
    }
    if (this.step !== 0) return;
    if (this.pos === 0 && this.pass === 2 && this.section === 2 && T.lift) { this.shift += T.lift; this.summit(at); }
    if (this.pos === 0) this.plan();
    if (this.pos === 0 && this.pass === 0 && this.section === 2 && !T.fight) this.summit(at);
    if (this.pos % this.hold !== 0) return;
    this.chord = chordOf((this.versed ? T.verse!.prog.split(' ') : this.wave ? T.progs[0].split(' ') : this.prog)[this.pos / this.hold], this.key); this.note('chord', this.chord.root, at, 'chord'); this.samples.root = this.chord.root; this.setVoices(at, 0.2 + 0.1 * T.stretch + 0.25 * this.calm);
    if (T.braam && this.section === 2 && this.pos % (2 * T.stretch) === 0) { const k = T.gain * T.braam * smooth(0.35, 0.8, this.near) * (1 - 0.7 * this.calm); if (k > 0.02) { const root = 24 + this.chord.root + (this.chord.root < 4 ? 12 : 0); this.note('braam', root, at, 'bass'); this.band.braam(root, at, 1.5 * 15 / this.bpm * 16, 0.38 * k, this.drums); } }
    const close = T.gain * smooth(0.35, 0.8, this.near) * (1 - 0.5 * this.calm) * Math.max(0.35, this.layer.drums), heavy = this.pos % (T.every ?? 1) === 0 ? (T.hits ?? 0) * close : 0;
    if (heavy > 0.03) { this.drum('taiko', at, heavy, 0); if (T.hits! > 0.35) this.drum('crack', at, 0.4 * heavy, 0); boom(this.ctx, at, 72, 36, 2.4, 0.3 * heavy, this.drums); }
  }
  /** Decides what the melody does during the next pass of the chords. */
  private plan() {
    const { cur: T, section: S, pass: n, rnd } = this, main = notesOf(T.melody), first = n === 0, counter = T.counter;
    const own = (v: number): Line => ({ notes: vary(main, v), stretch: T.stretch, lead: T.lead, oct: T.leadOct, level: T.leadLevel * T.voice, pan: 0, part: 'lead' });
    const reply = (v = 0): Line => { const [lead, oct, level] = counter!.leads[S === 0 ? 0 : S === 3 ? 1 : 2]; return { notes: vary(notesOf(counter!.melody), v), stretch: T.stretch, lead, oct, level: level * T.voice, pan: S === 2 ? -0.3 : 0.25, part: 'counter' }; };
    // A variation that differs from the melody and was not heard lately
    const fresh = () => {
      const same = JSON.stringify(vary(main, 0)), all = [0, 1, 2, 3, 4].map((i) => 1 + ((this.variation - 1 + i) % 5)).filter((v) => JSON.stringify(vary(main, v)) !== same);
      const v = all.find((x) => !this.lately.includes(x)) ?? all[0] ?? 0; this.lately.push(v); if (this.lately.length > 2) this.lately.shift(); return v;
    };
    const quiet = !(first && S % 2 === 0) && rnd() < (T.space ?? 0) + 0.3 * this.calm;
    this.lines = [];
    if (this.versed) this.lines = quiet ? [] : [{ ...own(0), notes: vary(notesOf(T.verse!.melody), this.rounds && (this.rounds + S) % 6) }];
    else if (this.wave) this.lines = [own(this.rounds && n === 2 ? fresh() : 0)];
    else if (!quiet) switch (S) {
      case 0: if (first) this.lines = [own(0)]; else if (counter) this.lines = [reply()]; else if (rnd() < 0.5) this.lines = [own(6)]; break;
      // A fight shows its melody as it is before it plays with it.
      case 1: if (first && T.fight && !this.rounds) this.lines = [own(0)]; else if (first || rnd() < 0.55) this.lines = [own(fresh())]; else if (this.passes === 3 && n === 2) this.lines = [own(6)]; break;
      // At the peak the second motif only answers now and then.
      case 2: if (first) this.lines = [own(0)]; else if (counter && rnd() < 0.35) this.lines = [own(6), reply(7)]; else this.lines = [own(fresh())]; break;
      default: this.lines = first ? (counter ? [own(6), reply(7)] : [own(6)]) : counter ? [reply()] : [];
    }
    if (this.wave && T.descant) { const d = T.descant; this.lines.push({ notes: notesOf(n % 2 ? d.verse : d.melody), stretch: T.stretch, lead: d.lead, oct: d.oct, level: d.level * T.voice, pan: 0.35, part: 'descant' }); }
    // The neighbour answers where the melody is silent.
    if (this.share > 0.25 && S !== 2 && !this.lines.some((l) => l.part === 'counter' || l.notes[l.notes.length - 1].at >= 32) && rnd() < 0.7) {
      const V = this.other; this.lines.push({ notes: notesOf(V.melody).filter((x) => x.at < 32).map((x) => ({ ...x, at: x.at + 32, fit: x.len >= 3 })), stretch: T.stretch, lead: V.lead, oct: V.leadOct, level: (0.5 * this.share * V.leadLevel * V.voice * V.gain) / T.gain, pan: 0.5, part: 'answer' });
    }
    // In orbit the chords breathe twice as long while nobody sings.
    this.hold = T.stretch * (this.calm > 0.5 && !this.lines.length ? 2 : 1);
  }

  // ---- Notes ----
  private note(what: string, note: number, at: number, part: Part) { this.trace?.({ at, bar: this.bar, what, note, part }); }
  private drum(d: Drum, at: number, level: number, pan: number, to: AudioNode = this.drums) { this.note(d, 0, at, 'drum'); this.band.drum(d, at, level, pan, to); }
  /** Turns a degree of the scale into a pitch that does not rub against the chord. */
  private pitch(n: MotifNote, l: Line) {
    const has = (x: number) => this.chord.pcs.includes(mod(x, 12)); let p = pitchOf(this.cur, l.oct, this.shift, n.deg);
    if (n.fit) p += [0, -1, 1, -2, 2, -3, 3].find((d) => has(p + d)) ?? 0;
    else if (n.len * l.stretch >= 4 && !has(p)) { if (has(p - 1)) p--; else if (has(p + 1)) p++; }
    return fold(p, l.part === 'lead' && !n.fit ? PEAK : TOP);
  }
  /** One sixteenth note. */
  private playStep(at: number) {
    if (this.cur.swing) at += ((this.cur.swing * [0, 1, 2, 1][this.step % 4]) / 3) * (15 / this.bpm);
    // The last bar of a theme that is about to leave: its colours change first.
    if (this.leaving && this.step === 0 && this.section === 3 && !this.bridging && this.pass === this.passes - 1 && this.pos === 4 * this.hold - 1) { const all = THEMES[this.kind]; this.theme = all[(this.take + 1) % all.length]; }
    if (this.step === 0 && !this.pending && !this.bridging && this.pos === 0 && this.pass >= this.passes) this.nextSection(at);
    const bridging = this.bridging; this.harmony(at);
    const { ctx, step, energy: E, calm: K, warp: W, danger: D, rnd, cur: T, band, near, layer, section } = this, len = 15 / this.bpm, G = T.gain;
    const empty = this.kind === 'void', sharp = this.cur !== this.theme;
    // How much of the theme is heard at this distance: first the melody, then the figures, then the drums.
    const far = (from: number, to: number, what: Theme['sig']) => (empty ? 1 : T.sig === what ? smooth(0.05, 0.4, near) : smooth(from, to, near));
    const sig = (w: Theme['sig'], v: number) => (T.sig === w ? Math.max(v, 0.9) : v);
    const dyn = 0.6 + 0.6 * E, aL = far(0.25, 0.6, 'arp') * sig('arp', layer.arp) * (1 - 0.35 * K) * (1 - 0.5 * W) * dyn, dL = far(0.4, 0.75, 'drums') * sig('drums', layer.drums) * (1 - (T.sig === 'drums' ? 0.5 : 0.85) * K) * dyn, lL = far(0.1, 0.4, 'lead') * sig('lead', layer.lead) * (1 - 0.15 * K) * dyn;
    const tones = [...this.voices].sort((a, b) => a - b), exact = !!T.sync || !!T.strict, human = exact ? 0 : rnd() * 0.007, accent = step % 8 === 0 ? 1 : step % 4 === 0 ? 0.88 : 0.72;

    // The old theme goes under while the new one comes up. After a warp or a stroke the new one is there at once.
    const tail = this.tail, gone = tail ? 1 - tail.left / tail.total : 1, enter = tail && tail.total > 20 ? Math.sin((clamp(0.12 + gone * 1.5) * Math.PI) / 2) : 1;
    if (tail) { this.trail(at, len, tones, Math.cos((gone * Math.PI) / 2)); if (--tail.left <= 0) this.tail = null; }
    // Figure
    const a = this.rhythm.arp;
    if (a && T.arp && a[step] !== '.' && aL * enter > 0.03 && (T.strict || rnd() < 0.965)) {
      const i = Number(a[step]), n = fold(tones[i % 5] + 12 * Math.floor(i / 5) + 12 * (T.arpOct ?? 0));
      let gap = 1; while (gap < 16 && a[(step + gap) % 16] === '.') gap++;
      this.note(T.arp, n, at, 'arp'); band.play(T.arp, n, at + human, { dur: gap * len * 0.95, level: enter * aL * G * (T.arpLevel ?? 1) * accent * (T.strict ? 1 : 0.85 + rnd() * 0.3), pan: Math.sin(i * 1.7 + 0.4) * 0.55, tone: this.tone }, this.arp);
    }
    const D16 = section === 2 && !bridging ? T.drive : undefined, d16 = D16?.[0][step];
    if (D16 && d16 !== '.' && aL > 0.03) { const i = Number(d16), n = tones[i % 5] + 12 * Math.floor(i / 5); this.note('short', n, at, 'arp'); band.play('short', n, at + human, { dur: len * 0.9, level: D16[1] * aL * G * (step % 8 === 0 || step % 8 === 3 || step % 8 === 6 ? 1.25 : 0.7) * (this.wave ? 1.3 : 1), pan: step % 2 ? 0.4 : -0.4 }, this.arp); }
    // Bass; now and then it leans on a semitone next to the root
    const b = bridging && !tail ? undefined : this.rhythm.bass?.[step], root = 24 + this.chord.root + (this.chord.root < 4 ? 12 : 0), bL = far(0.3, 0.65, 'arp') * layer.bass * (1 - 0.6 * K) * dyn;
    if (b && b !== '.' && bL > 0.03) {
      this.low(T, b, root, at + human, len, enter * bL * G);
      if (T.q > 0.5 && !T.pump && step % 4 === 0) this.duck(at, 0.3);
    }
    // Percussion with small accidents, so that no bar is a copy; the intro and the decline keep only the main strokes
    if (dL > 0.03 && this.rhythm.drums && (!bridging || T.fight)) for (const d in this.rhythm.drums) {
      const c = this.rhythm.drums[d as Drum]![step], beat = T.sync && step % 8 === 0;
      if (d === 'kick' && T.pump && c === 'x') this.duck(at, T.pump * Math.min(1, dL));
      if (c === '.') { if (!exact && layer.drums > 0.6 && rnd() < 0.012) this.drum(d as Drum, at, 0.22 * dL * G, rnd() - 0.5); continue; }
      if (!beat && ((!T.strict && rnd() < 0.05) || (!T.sync && section % 3 === 0 && c !== 'x'))) continue;
      this.drum(d as Drum, at + human, (c === 'x' ? 1 : c === 'o' ? 0.62 : 0.34) * enter * dL * G * (T.strict ? 1 : 0.88 + rnd() * 0.24), d === 'kick' || d === 'taiko' || beat ? 0 : (d.length % 3 - 1) * 0.35 + (rnd() - 0.5) * 0.3);
    }
    if (!bridging) this.sing(at + human, len, lL * G);
    this.last3 = { arp: enter * aL * G, bass: enter * bL * G, drums: enter * dL * G };

    // The last bar before a great peak: the bass has gone, timpani roll and grow
    if (T.braam && section === 1 && !T.fight && !bridging && this.pass === this.passes - 1 && this.pos === 4 * this.hold - 1 && near > 0.4) this.drum(step % 4 ? 'timpani' : 'taiko', at, (0.12 + 0.055 * step) * G, step % 2 ? 0.25 : -0.25);
    // Colours of the theme
    const hint = (empty ? 1 : smooth(0.1, 0.5, near)) * G, last = this.pass === this.passes - 1 && this.pos === 4 * this.hold - 1, roll = step - this.end + 8;
    // A roll at the end of a section
    if (T.fight && last && !bridging && roll >= 0 && (roll > 3 || roll % 2 === 0)) this.drum(T.fill ?? 'tom', at, (0.3 + 0.07 * roll) * dL * G, T.strict ? 0 : 0.3 - 0.08 * roll);
    if (hint < 0.02) { /* too far to hear any of this, and a ramp must not end at zero */ }
    else if (T.swell && step === 0 && this.pos % 2 === 1 && !sharp && !bridging) { this.note('swell', tones[0], at, 'colour'); band.swell([tones[0] - 12, tones[1], tones[2]], at, len * 16, 0.17 * T.swell * hint, this.soft); }
    else if (step === 0 && section === 1 && last && !sharp) band.swell([tones[0], tones[2]], at, len * 16, (0.10 + 0.08 * T.z) * hint * layer.pads, this.soft);
    // Distant strokes: when the chords begin again and, rarely, in between
    if (T.far && !bridging && this.pos % 2 === 0 && (step === 0 ? this.pos === 0 : step === 10 && rnd() < 0.22)) this.drum('far', at, T.far * hint * (step ? 0.6 : 1), step ? rnd() - 0.5 : 0, this.soft);
    // Metal bends somewhere far away: a slow scrape through two narrow bands.
    if (T.grind && !sharp && step === 4 && this.pos % 2 === 1 && rnd() < 0.4 * T.grind) for (let i = 0; i < 3; i++) { this.note('grind', 0, at, 'colour'); hit(ctx, band.noise, at + i * (0.5 + 0.5 * rnd()), { dur: 1.4 + 1.6 * rnd(), level: 0.55 * T.grind * hint * (0.6 + 0.4 * rnd()), type: 'bandpass', f: 130 + 330 * rnd() * rnd(), q: 13, attack: 0.5 + 0.4 * rnd(), pan: rnd() * 1.4 - 0.7 }, this.soft, rnd() * 2); }
    const spark = (n: number, dt: number, dur: number, level: number) => { const p = fold(n, PEAK); this.note('grain', p, at, 'colour'); band.grain(p, at + dt, dur, level * hint, rnd() * 1.8 - 0.9, this.soft); };
    if (T.grain) for (let i = 0; i < 3; i++) if (rnd() < 0.62 * T.grain) spark(tones[Math.floor(rnd() * 5)] + 12 * Math.floor(rnd() * 3), rnd() * len * 2, 0.12 + rnd() * 0.5, (0.010 + 0.022 * rnd()) * T.grain);
    if (T.shimmer && rnd() < 0.5 * T.shimmer) for (let i = 0; i < 2; i++) spark(tones[Math.floor(rnd() * 5)] + 24, rnd() * len, 0.08 + rnd() * 0.16, 0.014 * (0.4 + rnd()));
    const glitch = clamp((T.glitch ?? 0) * hint + 0.3 * W + 0.4 * this.worm);
    if (rnd() < 0.16 * glitch) hit(ctx, band.noise, at + (rnd() < 0.3 ? len / 2 : 0), { dur: 0.02 + rnd() * 0.05, level: 0.05 * glitch * (0.5 + E), type: 'bandpass', f: 900 + rnd() * 2600, q: 5, attack: 0.003, pan: rnd() * 1.6 - 0.8 }, this.arp, rnd() * 2);

    // What the flight adds on top of any theme: arpeggio and pulsing bass of warp, drums of danger, the storm of a disk
    const w = clamp(W * 1.1 - 0.08 + 0.5 * this.worm + 0.18 * (empty ? this.s.speed : 0));
    if (w > 0.05) {
      const i = WARP_ARP[this.warpArp][step % 8], n = fold(tones[i % 5] + 12 * (1 + Math.floor(i / 5)), 79);
      if (!(w < 0.45 && step % 2) && rnd() < 0.94) { this.note('warp', n, at, 'warp'); band.play('saw', n, at, { dur: 0.2, level: 0.42 * w * accent, pan: Math.sin(step * 0.8) * 0.6 }, this.arp); }
      if (step % 2 === 0) { pluck(ctx, root, at, { type: 'sawtooth', dur: len * 1.5, level: 0.11 * w * (step % 4 ? 0.75 : 1), cut: 150 + 420 * E, sweep: 3, q: 3, attack: 0.008 }, this.bass); if (step % 4 === 0) this.duck(at, 0.4 * w); }
    }
    this.climb(at, len, tones);
    this.hurry(at, len, root);
    this.celebrate(at, len, tones);
    this.glide(at, len, tones, accent);
    this.calling(at, len);
    if (D > 0.3 && step % 8 === 0) boom(ctx, at, 70, 33, 2, 0.2 * D * (step ? 0.6 : 1), this.out);
    if (this.disk > 0.05 && [0, 3, 6, 8, 11, 14].includes(step) && rnd() < 0.35 + 0.6 * this.disk) boom(ctx, at, 88, 34, 1.4, (0.08 + 0.16 * this.disk) * (step % 8 ? 0.6 : 1), this.out);
  }
  /** One note of the bass: two saws for the machines, a soft triangle for the orchestra. */
  private low(T: Theme, b: string, root: number, at: number, len: number, level: number) {
    const v = b === 'x' ? 1 : b === '8' ? 0.8 : b === '-' ? 0.4 : 0.7, cold = T.q > 0.5, n = root + (b === '^' ? 1 : b === 'v' ? -1 : b === '8' ? 12 : 0), L = v * level * (T.bassLevel ?? 1); this.note('bass', n, at, 'bass');
    // A clean octave below carries the weight, the saws carry the tone.
    if (T.verse || cold) pluck(this.ctx, n + (n < 31 ? 12 : 0), at, { type: 'sine', dur: cold ? len * 2 : 1.6, level: 0.12 * L, cut: 400, sweep: 1, attack: 0.012 }, this.bass);
    if (!cold) {
      // The contrabass, or the soft triangle that stood in for it
      if (!this.samples.note('basses', n + 12, at, { dur: 0.9, level: LEVEL.bass * L, attack: 0.03, release: 0.4 }, this.bass)) pluck(this.ctx, n + 12, at, { type: 'triangle', dur: 1.3, level: 0.13 * L, cut: 320, sweep: 2.6, q: 0.8, attack: 0.01 }, this.bass);
      return;
    }
    for (const detune of [-7, 6]) pluck(this.ctx, n, at, { type: 'sawtooth', dur: len * 1.7, level: 0.095 * L, cut: 180 + 520 * this.energy, sweep: 3, q: 3, attack: 0.008, detune }, this.bass);
  }
  /** What is left of the last theme. It follows the chords of the new one, so the two never clash. */
  private trail(at: number, len: number, tones: number[], k: number) {
    const { T, rhythm: R, arp, bass, drums } = this.tail!, { step, band } = this, a = R.arp?.[step], b = R.bass?.[step], root = 24 + this.chord.root + (this.chord.root < 4 ? 12 : 0);
    if (a && a !== '.' && T.arp && arp * k > 0.02) {
      const i = Number(a), n = fold(tones[i % 5] + 12 * Math.floor(i / 5) + 12 * (T.arpOct ?? 0)); let gap = 1; while (gap < 16 && R.arp![(step + gap) % 16] === '.') gap++;
      this.note(T.arp, n, at, 'arp'); band.play(T.arp, n, at, { dur: gap * len * 0.95, level: arp * k * (T.arpLevel ?? 1) * (step % 4 ? 0.75 : 1), pan: Math.sin(i * 1.7 + 0.4) * 0.55, tone: this.tone }, this.arp);
    }
    if (b && b !== '.' && bass * k > 0.02) this.low(T, b, root, at, len, bass * k);
    if (R.drums && drums * k > 0.03) for (const d in R.drums) { const c = R.drums[d as Drum]![step]; if (c !== '.') this.drum(d as Drum, at, (c === 'x' ? 1 : c === 'o' ? 0.62 : 0.34) * drums * k, 0); }
  }
  /** A deadline comes close: a clock in the room and a heart under it, faster at the very end. */
  private hurry(at: number, len: number, root: number) {
    const h = this.haste, { step } = this; if (h < 0.04 || this.cur.fight) return;
    if (step % (h > 0.65 ? 2 : 4) === 0) { this.note('rim', 0, at, 'haste'); this.band.drum(step % 8 ? 'rim' : 'tick', at, (0.12 + 0.3 * h) * (step % 4 ? 0.6 : 1), step % 8 ? 0.35 : -0.35, this.out); }
    if (step % 8 === 0 || (h > 0.4 && step % 8 === 6)) { this.note('pulse', root, at, 'haste'); pluck(this.ctx, root + 12, at, { type: 'sawtooth', dur: len * 2, level: 0.1 * h * (step % 8 ? 0.6 : 1), cut: 160 + 260 * h, sweep: 2.4, q: 3, attack: 0.01 }, this.out); }
  }
  /** Tells how something ended. The tones wait for the next beat and belong to the chord that sounds there. */
  flourish(what: Outcome) { this.cheer = { what, step: -1 }; }
  private celebrate(at: number, len: number, tones: number[]) {
    const c = this.cheer; if (!c || (c.step < 0 && this.step % 4)) return; const i = ++c.step, { band } = this, loud = c.what === 'founded' ? 0.4 : 0.42;
    const play = (v: Voice, k: number, steps: number, level: number, pan = 0, by = 0) => { const n = fold(tones[k % 5] + 12 * Math.floor(k / 5) + by); this.note(v, n, at, 'cheer'); band.play(v, n, at, { dur: steps * len, level: level * loud, pan, tone: 1, fanfare: c.what === 'founded' }, this.lead); };
    if (c.what === 'lost') {
      // Down the chord, and the floor gives way
      if (i === 0) { play('cello', 3, 4, 0.8, -0.2, -12); band.drum('far', at, 0.9, 0, this.soft); } if (i === 4) play('cello', 2, 4, 0.8, 0.1, -12); if (i === 8) { play('cello', 0, 14, 0.9, 0, -12); play('organ', 0, 12, 0.35); band.drum('far', at, 0.7, 0, this.soft); }
    } else {
      const big = c.what === 'founded', up = big ? [0, 1, 2, 3, 4] : [0, 1, 2, 4], gap = big ? 3 : 2, k = i / gap, last = up.length - 1;
      if (Number.isInteger(k) && k <= last) {
        const end = k === last; play('organ', up[k], end ? (big ? 26 : 14) : gap, end ? 0.95 : 0.7, -0.15); play(big ? 'horn' : 'analog', up[k], end ? (big ? 24 : 12) : gap, 0.6, 0.2);
        if (end) { for (const low of [0, 2]) play('organ', low, big ? 26 : 14, 0.5); band.drum('timpani', at, loud, 0, this.drums); if (big) { band.drum('taiko', at, 0.8, 0, this.drums); band.drum('crack', at, 0.3, 0, this.drums); } }
      }
    }
    if (i > 20) this.cheer = null;
  }
  /** The last seconds of a warp: strokes that come closer together and a breath in that ends where the theme opens. */
  private climb(at: number, len: number, tones: number[]) {
    const g = this.goal; if (!g || g.done || !g.ready) return;
    const left = g.at - at, r = this.rising(at), { step } = this; if (left < BREATH) return;
    if (!g.swell && left < 5.5) { g.swell = true; this.note('swell', tones[0], at, 'rise'); this.band.swell([tones[0] - 12, tones[1], tones[2], tones[3]], at, left, 0.26, this.soft); }
    const every = r < 0.35 ? 8 : r < 0.7 ? 4 : r < 0.92 ? 2 : 1;
    if (step % every === 0) { const d: Drum = step % 8 === 0 ? 'taiko' : step % 4 === 0 ? 'timpani' : 'tom'; this.note(d, 0, at, 'rise'); this.band.drum(d, at, (0.16 + 0.55 * r) * (step % 4 ? 0.7 : 1), (step % 8) / 8 - 0.4, this.drums); }
  }
  /** Skimming over rings or a disk: a quick run of glass up and down the chord. */
  private glide(at: number, len: number, tones: number[], accent: number) {
    const k = this.skim; if (k < 0.05 || (k < 0.4 && this.step % 2)) return;
    const i = [0, 1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 3, 2, 1][this.step], n = fold(tones[i % 5] + 12 * Math.floor(i / 5) + 12);
    this.note('glass', n, at, 'skim'); this.band.play('glass', n, at, { dur: len * 1.8, level: 0.34 * k * accent, pan: Math.sin(at * 0.9) * 0.7, tone: 1 }, this.arp);
    if (this.step % 4 === 2) this.band.drum('shaker', at, 0.35 * k, -0.2, this.drums);
  }
  /**
   * A work of the builders that nobody has found yet: pieces of their melody from far away, in the harmony that sounds here.
   * The antenna hears other voices in the same way, only sooner and more often: the player turns the ship and waits for the answer.
   */
  private calling(at: number, len: number) {
    const s = this.s.signal, soon = s?.voice ? 0.8 : 6;
    if (s?.voice !== this.caller) { this.caller = s?.voice; this.call = null; this.callAt = at + soon; }
    if (!s || s.level < 0.03 || this.cur.fight || (this.goal && !this.goal.done)) { this.call = null; if (this.callAt < at) this.callAt = at + soon; return; }
    if (this.callAt < 0) this.callAt = at + soon;
    const own = s.voice && s.voice !== 'builders' ? CALLS[s.voice] : null;
    if (!this.call && at >= this.callAt && this.step % 8 === 0 && !this.bridging) {
      if (own) this.call = { notes: notesOf(own.melody), step: 0, end: 16 * own.melody.length + 2 };
      else {
        const all = notesOf(THEMES.dyson[0].melody), from = this.rnd() < 0.65 ? 0 : 16 * (1 + Math.floor(this.rnd() * 3)), notes = all.filter((n) => n.at >= from && n.at < from + 32).slice(0, 5).map((n) => ({ ...n, at: n.at - from, fit: true }));
        this.call = { notes, step: 0, end: 34 };
      }
    }
    const c = this.call; if (!c) return;
    const loud = 0.25 + 0.95 * s.level, pan = s.pan * 0.85;
    c.notes.forEach((n, i) => {
      if (n.at !== c.step) return;
      if (!own) {
        const p = this.pitch(n, { notes: c.notes, stretch: 1, lead: 'hollow', oct: 0, level: 1, pan: s.pan, part: 'answer' }); this.note('hollow', p, at, 'signal');
        this.band.play('hollow', p, at, { dur: Math.max(n.len, 3) * len * 0.95, level: loud, pan, tone: 1 }, this.soft); return;
      }
      if (i > 1 && (i + 0.5) / c.notes.length > 0.2 + 0.85 * s.level) return;
      const p = this.rung(own.low, n.deg); this.note(own.lead, p, at, 'signal'); this.band.play(own.lead, p, at, { dur: n.len * len * 0.95, level: loud * own.level, pan, tone: 1 }, this.soft);
    });
    if (own?.ticks && own.ticks[c.step % 16] === 'x' && c.step < 32 && this.rnd() < 0.3 + 0.8 * s.level) { this.note('tick', 0, at, 'signal'); this.band.drum('metal', at, 0.8 * loud, pan, this.soft); this.band.drum('tick', at, 0.5 * loud, pan, this.soft); }
    if (own?.breath) {
      // In and out, once in a bar, and a heart below as soon as the signal is near
      if (c.step % 16 === 0 || c.step % 16 === 8) hit(this.ctx, this.band.noise, at, { dur: 7 * len, level: 0.1 * loud, type: 'bandpass', f: c.step % 16 ? 420 : 640, q: 1.6, attack: 4 * len, pan }, this.soft, this.rnd() * 2);
      if (s.level > 0.4 && (c.step % 16 === 0 || c.step % 16 === 3)) boom(this.ctx, at, 74, 48, 0.4, (c.step % 16 ? 0.05 : 0.08) * s.level, this.soft);
    }
    // The closer the ship and the better its course, the more often it is called.
    if (++c.step > c.end) { this.call = null; this.callAt = at + (s.voice ? mix(7, 1, s.level) : mix(24, 5, s.level) + 3 * this.rnd()); }
  }
  /** The tone of the chord `i` steps above the lowest one from `low` upwards. */
  private rung(low: number, i: number) { const pcs = this.chord.pcs.slice(0, 3); let p = low; for (let left = i; ; p++) if (pcs.includes(mod(p, 12)) && left-- === 0) return fold(p); }
  private duck(at: number, depth: number) { const g = this.pulse.gain; g.setTargetAtTime(1 - depth, at, 0.012); g.setTargetAtTime(1, at + 0.07, 0.11); }
  /** The melody of the object, its second motif and the answers of a second object nearby. */
  private sing(at: number, len: number, level: number) {
    const T = this.cur, pos = this.pos * 16 + this.step;
    for (const l of this.lines) for (const n of l.notes) if (n.at * l.stretch === pos && level > 0.02) {
      const note = this.pitch(n, l), dur = n.len * l.stretch * len;
      this.note(l.lead, note, at, l.part);
      const fanfare = !!T.fight || this.kind === 'founding';
      this.band.play(l.lead, note, at, { dur: dur * 0.94, level: level * l.level * (0.9 + this.rnd() * 0.2), pan: l.pan, tone: this.tone, solo: l.part === 'lead', fanfare }, this.lead);
      // At the peak a second voice follows on the nearest chord tone below.
      const duet = T.duet ?? (T.z > 0.5 ? 0.45 : 0);
      if (l.part === 'lead' && this.section === 2 && duet && n.len * l.stretch >= 4) {
        // Great themes double the melody an octave below, and an organ joins above for its last round.
        if (T.double) for (const [lead, by, k] of [[T.double, -12, 0.6], ...((T.lift ? this.wave : this.pass > 1) && note + 12 <= TOP ? [['organ', 12, 0.3]] : [])] as [Voice, number, number][]) { this.note('second', note + by, at, 'second'); this.band.play(lead, note + by, at + 0.006, { dur: dur * 0.92, level: level * T.leadLevel * T.voice * k, pan: by < 0 ? 0.3 : -0.2, tone: 1, fanfare }, this.lead); }
        let low = note - 3; while (low > note - 9 && !this.chord.pcs.includes(mod(low, 12))) low--;
        this.note('second', low, at, 'second'); this.band.play(T.duetLead ?? T.lead, low, at + 0.01, { dur: dur * 0.9, level: level * T.leadLevel * T.voice * duet, pan: -0.35, tone: this.tone, fanfare }, this.lead);
      }
    }
  }
  /** Each voice moves to the nearest free chord tone. */
  private setVoices(at: number, glide: number) {
    const { pcs, root } = this.chord, used = new Set<number>(), centre = [50, 57, 62, 66, 71];
    this.voices = this.voices.map((v, i) => {
      let best = v, bd = Infinity;
      for (let n = centre[i] - 9; n <= centre[i] + 9; n++) {
        if (!pcs.includes(mod(n, 12)) || used.has(n)) continue;
        const d = Math.abs(n - v) + Math.abs(n - centre[i]) * 0.25 + (i === 0 && mod(n, 12) !== root ? 4 : 0);
        if (d < bd) { bd = d; best = n; }
      }
      used.add(best);
      return best;
    });
    const low = 24 + root + (root < 4 ? 12 : 0), fifth = pcs.includes(mod(root + 6, 12)) && !pcs.includes(mod(root + 7, 12)) ? 18 : 19, v = this.voices, P = this.pads;
    const set = (p: PadName, notes: number[], g: number) => { for (const n of notes) this.note(p, n, at, 'pad'); P[p].chord(notes, at, g); };
    // The tops of the high pads stay in the middle register, below the melody.
    set('organ', v, glide * 0.6); set('strings', v.map((x) => fold(x + 12, 79)), glide);
    set('cold', [v[1], v[2], fold(v[3] + 12, 79), v[4]], glide * 0.8); set('analog', [v[0], v[1], v[2], fold(v[3] + 12, 74)], glide * 0.5); set('choir', [v[0], v[1], v[2], v[4]], glide * 0.7); set('glass', [v[1], v[2], v[3], v[4]].map((x) => fold(x + 12, 79)), glide);
    set('brass', [low + 12, low + fifth, low + 24], glide * 0.5); set('sub', [low], glide * 0.5); set('dark', [low + 12, low + fifth, v[0], v[1]], glide * 0.8);
    // The hum stays on the tonic while the chords move above it.
    const tonic = 24 + this.key; if (tonic !== this.hummed) { this.hummed = tonic; set('drone', [tonic], glide * 2); }
    this.windTone.forEach((f, i) => f.frequency.setTargetAtTime(440 * 2 ** ((v[i + 1] - 69) / 12), at, 1.2 + i));
  }
  /** For tests and diagnostics. */
  get info() { return { kind: this.kind, take: this.take, z: this.z, q: this.q, energy: this.energy, bpm: this.bpm, key: this.key, shift: this.shift, chord: this.chord.pcs, step: this.step, bar: this.bar, section: SECTIONS[this.section].name, combo: this.recent[this.recent.length - 1], near: this.near, bridging: this.bridging, waiting: this.pending }; }
}
