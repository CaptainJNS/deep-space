import type { Voice } from './themes';

/**
 * Recordings of the orchestra. While an instrument is not decoded (or never will be) every call here answers "no",
 * and the synthesizers of `instruments.ts` play as before.
 */
export type Instrument = 'violins' | 'violas' | 'cellos' | 'basses' | 'violinsShort' | 'violasShort' | 'cellosShort' | 'horns' | 'trombones' | 'trombonesLoud' | 'tuba' | 'timpani' | 'organ' | 'trumpet' | 'soloViolin' | 'piano' | 'harp' | 'bells' | 'bassDrum' | 'cymbal' | 'gong';
/** `midi` is the measured pitch; a held note has a loop and `onset`, the time the bow or the breath needs to come up. */
export interface Zone { buffer: AudioBuffer; midi: number; onset?: number; loop?: [number, number] }
export type Bank = Partial<Record<Instrument, Zone[]>>;

/** How far a recording may be repitched, semitones. The French horn of the library has nothing between C4 and D5. */
export const MAX_SHIFT = 7.1;
/** Recordings that sound at once; a new one takes the place of the one that ends first. */
export const MAX_SOUNDING = 40;

/** The nearest recording, or none when it would have to be bent too far. */
export function pick<T extends { midi: number }>(zones: readonly T[] | undefined, note: number): T | null {
  let best: T | null = null;
  for (const z of zones ?? []) if (!best || Math.abs(z.midi - note) < Math.abs(best.midi - note)) best = z;
  return best && Math.abs(best.midi - note) <= MAX_SHIFT ? best : null;
}

/** `solo`: a melody of its own, not a line of the orchestra; `fanfare`: a fight or a celebration. */
export interface Role { solo?: boolean; fanfare?: boolean }
/** Who plays a note of a melody or a figure; `null`: a synthesizer. */
export function playerOf(v: Voice, note: number, role: Role = {}): Instrument | null {
  switch (v) {
    case 'violin': return role.solo ? 'soloViolin' : note >= 60 ? 'violins' : 'violas';
    case 'cello': return note >= 40 ? 'cellos' : 'basses';
    // The trumpet leads where the music calls out.
    case 'horn': return role.fanfare && note >= 62 ? 'trumpet' : 'horns';
    case 'organ': return 'organ';
    case 'piano': return 'piano';
    case 'harp': return 'harp';
    case 'bell': return 'bells';
    case 'short': return note >= 66 ? 'violinsShort' : note >= 55 ? 'violasShort' : 'cellosShort';
    default: return null;
  }
}
/** The sustained chords: strings and brass by register. */
export const stringsAt = (note: number): Instrument => (note >= 67 ? 'violins' : note >= 57 ? 'violas' : 'cellos');
export const brassAt = (note: number): Instrument => (note >= 55 ? 'horns' : note >= 40 ? 'trombones' : 'tuba');
/** Timpani are tuned: the root of the chord in the middle of their range. */
export const timpaniNote = (pitchClass: number) => 42 + ((pitchClass - 42) % 12 + 12) % 12;

/** Level of each part that makes it as loud as the synthesizer it replaces, measured by `scripts/render-music.mjs match`.
 * The gong is the exception: a real one fills a dark theme far more than the synthesized answer, so it is set by the loudness of whole themes. */
export const LEVEL = {
  violin: 0.42, solo: 0.36, cello: 0.49, horn: 0.93, trumpet: 0.98, organ: 0.5, organPad: 2.7, short: 0.1, piano: 0.36, harp: 0.21, bell: 0.17,
  timpani: 1.15, taiko: 1.95, crash: 1.03, far: 0.44, gong: 0.2, strings: 2.94, brass: 3.6, braam: 1.9, bass: 0.3,
};
/** Attack and release of a single note that is held, s. The other voices are struck and ring out by themselves. */
const ENVELOPE: Partial<Record<Voice, [number, number]>> = { violin: [0.14, 0.4], cello: [0.1, 0.35], horn: [0.06, 0.3], organ: [0.045, 0.22] };

export interface Held { note: number; release(at: number, fade: number): void }

export class Sampler {
  readonly bank: Bank = {};
  /** Root of the chord that sounds, for the timpani. */
  root = 2;
  private sounding: { end: number; kill: GainNode; source: AudioBufferSourceNode }[] = [];
  constructor(private ctx: BaseAudioContext, private rnd: () => number) {}

  zone(name: Instrument | null, note: number): Zone | null { return name ? pick(this.bank[name], note) : null; }

  private source(z: Zone, note: number, at: number, end: number, pan: number | undefined, to: AudioNode) {
    const { ctx } = this, source = ctx.createBufferSource(), g = ctx.createGain(), kill = ctx.createGain();
    source.buffer = z.buffer; source.playbackRate.value = 2 ** ((note - z.midi) / 12);
    if (z.loop) { source.loop = true; source.loopStart = z.loop[0]; source.loopEnd = z.loop[1]; }
    g.gain.value = 0; source.connect(g); g.connect(kill);
    if (pan) { const p = ctx.createStereoPanner(); p.pan.value = pan; kill.connect(p); p.connect(to); } else kill.connect(to);
    this.sounding = this.sounding.filter((s) => s.end > at);
    if (this.sounding.length >= MAX_SOUNDING) {
      const first = this.sounding.reduce((a, b) => (b.end < a.end ? b : a));
      first.kill.gain.setTargetAtTime(0, at, 0.015); first.source.stop(at + 0.1); this.sounding.splice(this.sounding.indexOf(first), 1);
    }
    const entry = { end, kill, source }; this.sounding.push(entry);
    return { source, g, entry };
  }

  /** A note of a given length; false when there is no recording for it. */
  note(name: Instrument | null, note: number, at: number, o: { dur: number; level: number; attack: number; release: number; pan?: number; cut?: number }, to: AudioNode): boolean {
    const z = this.zone(name, note); if (!z) return false;
    if (o.cut) { const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.cut; f.Q.value = 0.4; f.connect(to); to = f; }
    const body = at + Math.max(o.dur, o.attack), end = body + o.release * 3;
    const { source, g } = this.source(z, note, at, end, o.pan, to);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(o.level, at + o.attack); g.gain.setTargetAtTime(0, body, o.release * 0.5);
    // A slow start is skipped in part, so that quick notes are heard.
    source.start(at, Math.max(0, (z.onset ?? 0) - o.attack)); source.stop(end);
    return true;
  }
  /** A note of a melody, a figure or a duet. `tone` closes the organ, 0..1. */
  voice(v: Voice, note: number, at: number, o: { dur: number; level: number; pan?: number; tone?: number } & Role, to: AudioNode): boolean {
    const name = playerOf(v, note, o); if (!name) return false;
    const L = o.level * LEVEL[name === 'soloViolin' ? 'solo' : name === 'trumpet' ? 'trumpet' : (v as 'violin' | 'cello' | 'horn' | 'organ' | 'short' | 'piano' | 'harp' | 'bell')];
    const envelope = ENVELOPE[v];
    if (!envelope) return this.shot(name, note, at, L, o.pan, to);
    return this.note(name, note, at, { dur: o.dur, level: L, attack: Math.min(envelope[0], o.dur * 0.5), release: envelope[1], pan: o.pan, cut: v === 'organ' ? 2400 + 7000 * (o.tone ?? 1) : undefined }, to);
  }
  /** A short stroke that rings out by itself. */
  shot(name: Instrument, note: number, at: number, level: number, pan: number | undefined, to: AudioNode): boolean {
    const z = this.zone(name, note); if (!z) return false;
    const end = at + z.buffer.duration / 2 ** ((note - z.midi) / 12);
    const { source, g } = this.source(z, note, at, end, pan, to);
    g.gain.value = level; source.start(at);
    return true;
  }
  /** A looped note that fades in and stays until it is released: one voice of a chord. */
  hold(name: Instrument, note: number, at: number, fade: number, level: number, pan: number, to: AudioNode): Held | null {
    const z = this.zone(name, note); if (!z?.loop) return null;
    const { source, g, entry } = this.source(z, note, at, Infinity, pan, to);
    g.gain.setValueAtTime(0, at); g.gain.setTargetAtTime(level, at, fade / 3);
    // Anywhere in the loop: past the attack, and no two voices in step.
    source.start(at, z.loop[0] + this.rnd() * (z.loop[1] - z.loop[0]));
    return {
      note,
      release: (when, over) => {
        const t = Math.max(when, at + 0.01);
        g.gain.setTargetAtTime(0, t, over / 3); entry.end = t + over * 2.5; source.stop(entry.end);
      },
    };
  }
}
