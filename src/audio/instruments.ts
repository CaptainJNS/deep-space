import { clamp } from '../core/math';
import { brassAt, LEVEL, timpaniNote, type Held, type Instrument, type Role, type Sampler } from './sampler';
import type { Drum, Voice } from './themes';

/** Building blocks. Every start and stop is ramped, so nothing can click. */
export function impulse(ctx: BaseAudioContext, seconds: number, damping: number, rnd: () => number): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n, k = 0.55 * Math.pow(1 - t, damping) + 0.02;
      lp += (rnd() * 2 - 1 - lp) * k;
      d[i] = lp * Math.pow(1 - t, 2.6) * Math.min(1, i / (ctx.sampleRate * 0.012));
    }
  }
  return b;
}
export function noiseBuffer(ctx: BaseAudioContext, seconds: number, rnd: () => number): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = rnd() * 2 - 1;
  // Seamless loop
  const f = Math.floor(ctx.sampleRate * 0.05);
  for (let i = 0; i < f; i++) { const k = i / f; d[i] = d[i] * Math.sqrt(k) + d[n - f + i] * Math.sqrt(1 - k); }
  return b;
}
export const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export const gain = (ctx: BaseAudioContext, v: number, to?: AudioNode) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
/** Always two channels: filters, delays and shapers restart, with a click, when a mono input turns into stereo. */
export const stereo = <T extends AudioNode>(n: T): T => { n.channelCount = 2; n.channelCountMode = 'explicit'; return n; };
export const filter = (ctx: BaseAudioContext, type: BiquadFilterType, f: number, q: number, to?: AudioNode) => {
  const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q;
  // Coefficients once per 128 samples instead of every sample: inaudible and several times cheaper.
  b.frequency.automationRate = 'k-rate'; b.Q.automationRate = 'k-rate'; if (to) b.connect(to); return b;
};

/**
 * A layer that is silent for a while leaves the graph, so that its oscillators cost nothing. While it sleeps nothing may be
 * scheduled on it: a node outside the graph does not consume its events.
 */
export class Sleeper {
  awake = true; private heard = 0;
  constructor(private out: GainNode, private to: AudioNode) { out.connect(to); }
  /** Moves the level to `v`; returns true when the layer has just come back. */
  level(v: number, at: number, tc: number) {
    const loud = v > 1e-4, back = loud && !this.awake;
    if (loud) this.heard = at;
    if (back) { this.awake = true; this.out.connect(this.to); }
    if (this.awake) this.out.gain.setTargetAtTime(v, at, tc);
    if (!loud && this.awake && at - this.heard > 6) { this.awake = false; this.out.disconnect(this.to); }
    return back;
  }
}
/** An ensemble: two copies a few milliseconds late whose delay drifts, one on each side. It turns a few oscillators into a section of players. */
export function ensemble(ctx: BaseAudioContext, to: AudioNode, depth = 0.0026): GainNode {
  const input = stereo(gain(ctx, 1)); input.connect(gain(ctx, 0.72, to));
  [[-0.85, 0.013, 0.31], [0.85, 0.019, 0.43]].forEach(([side, time, speed]) => {
    const d = stereo(ctx.createDelay(0.05)), pan = ctx.createStereoPanner(), slow = ctx.createOscillator(), fast = ctx.createOscillator(); d.delayTime.value = time; pan.pan.value = side;
    slow.frequency.value = speed; slow.connect(gain(ctx, depth)).connect(d.delayTime); fast.frequency.value = 5.3 + side; fast.connect(gain(ctx, depth * 0.045)).connect(d.delayTime); slow.start(); fast.start();
    input.connect(d); d.connect(pan); pan.connect(gain(ctx, 0.62, to));
  });
  return input;
}
/** A chord played by recordings: which section takes a note, and where the sound goes. */
export interface Players { samples: Sampler; who: (note: number) => Instrument; to: AudioNode; level: number }
/** Sustained chord of several voices whose pitches glide. With `players` recordings take over as soon as they are there: their chords cross-fade. */
export class Pad {
  readonly out: GainNode;
  readonly tone: BiquadFilterNode;
  private oscs: { o: OscillatorNode; det: number }[][] = [];
  private sleeper: Sleeper; private notes: number[] = [];
  /** The oscillators leave the graph a while after the recordings took over. */
  private synth: GainNode; private since = -1; private held: (Held | null)[] = []; private heldOut: GainNode; private warm: BiquadFilterNode;
  constructor(ctx: BaseAudioContext, private voices: number, make: (o: OscillatorNode, layer: number) => { det: number; level: number }, layers: number, cut: number, to: AudioNode, private players?: Players) {
    this.out = gain(ctx, 0); this.sleeper = new Sleeper(this.out, to);
    this.tone = filter(ctx, 'lowpass', cut, 0.4, this.out);
    this.synth = gain(ctx, 1, this.tone);
    // A real section needs no ensemble effect around it: recordings have their own way out.
    this.heldOut = gain(ctx, 0, players?.to); this.warm = filter(ctx, 'lowpass', cut * 2 + 900, 0.3, this.heldOut);
    for (let v = 0; v < voices; v++) {
      const pan = ctx.createStereoPanner(); pan.pan.value = voices > 1 ? ((v / (voices - 1)) * 2 - 1) * 0.55 : 0; pan.connect(this.synth);
      const set: { o: OscillatorNode; det: number }[] = [];
      for (let l = 0; l < layers; l++) {
        const o = ctx.createOscillator(), { det, level } = make(o, l);
        o.detune.value = det + (v * 1.7 - 3); o.connect(gain(ctx, level / voices, pan)); o.start(); set.push({ o, det });
      }
      this.oscs.push(set);
    }
  }
  chord(notes: number[], at: number, glide: number) {
    this.notes = notes; if (!this.sleeper.awake) return;
    if (this.sample(notes, at, glide)) return;
    this.oscs.forEach((set, i) => { const f = mtof(notes[i % notes.length]); set.forEach(({ o }) => o.frequency.setTargetAtTime(f, at, glide)); });
  }
  private sample(notes: number[], at: number, glide: number): boolean {
    const P = this.players;
    if (!P || !notes.every((n) => P.samples.zone(P.who(n), n))) return false;
    const fade = clamp(glide * 3, 0.3, 1.6), n = this.voices;
    if (this.since < 0) { this.since = at; this.synth.gain.setTargetAtTime(0, at, fade / 3); }
    for (let i = 0; i < n; i++) {
      const note = notes[i % notes.length], was = this.held[i];
      // A tone that stays is not struck again.
      if (was?.note === note) continue;
      // The old note leaves a little after the new one begins: no gap, no slide.
      was?.release(at + fade * 0.25, fade);
      this.held[i] = P.samples.hold(P.who(note), note, at, fade, P.level / n, n > 1 ? ((i / (n - 1)) * 2 - 1) * 0.55 : 0, this.warm);
    }
    return true;
  }
  level(v: number, at: number, tc: number) {
    const awake = this.sleeper.awake, back = this.sleeper.level(v, at, tc);
    if (this.sleeper.awake) this.heldOut.gain.setTargetAtTime(v, at, tc);
    else if (awake) { this.held.forEach((h) => h?.release(at, 0.3)); this.held = []; }
    if (this.since >= 0 && this.since < Infinity && at > this.since + 3) { this.synth.disconnect(); this.since = Infinity; }
    if (back && this.notes.length) this.chord(this.notes, at, 0.01);
  }
  bright(f: number, at: number, tc: number) { if (this.sleeper.awake) { this.tone.frequency.setTargetAtTime(f, at, tc); this.warm.frequency.setTargetAtTime(f * 2 + 900, at, tc); } }
}

export interface PluckOpt { type: OscillatorType; wave?: PeriodicWave; dur: number; level: number; cut: number; sweep: number; q?: number; attack?: number; pan?: number; detune?: number }
/** A single short note. */
export function pluck(ctx: BaseAudioContext, note: number, at: number, o: PluckOpt, to: AudioNode) {
  const g = gain(ctx, 0), f = filter(ctx, 'lowpass', o.cut, o.q ?? 1), osc = ctx.createOscillator(), a = o.attack ?? 0.006;
  if (o.wave) osc.setPeriodicWave(o.wave); else osc.type = o.type;
  osc.frequency.value = mtof(note); osc.detune.value = o.detune ?? 0;
  f.frequency.setValueAtTime(o.cut * o.sweep, at); f.frequency.setTargetAtTime(o.cut, at + a, o.dur * 0.25);
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(o.level, at + a); g.gain.setTargetAtTime(0, at + a, o.dur * 0.32);
  const end = at + a + o.dur * 2.6;
  osc.connect(f); f.connect(g);
  if (o.pan) { const p = ctx.createStereoPanner(); p.pan.value = o.pan; g.connect(p); p.connect(to); } else g.connect(to);
  osc.start(at); osc.stop(end);
}
export function hit(ctx: BaseAudioContext, buf: AudioBuffer, at: number, o: { dur: number; level: number; type: BiquadFilterType; f: number; q: number; rate?: number; attack?: number; pan?: number }, to: AudioNode, offset = 0) {
  const s = ctx.createBufferSource(), f = filter(ctx, o.type, o.f, o.q), g = gain(ctx, 0), a = o.attack ?? 0.002, p = ctx.createStereoPanner();
  s.buffer = buf; s.loop = true; s.playbackRate.value = o.rate ?? 1; p.pan.value = o.pan ?? 0;
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(o.level, at + a); g.gain.setTargetAtTime(0, at + a, o.dur * 0.3);
  s.connect(f); f.connect(g); g.connect(p); p.connect(to); s.start(at, offset); s.stop(at + a + o.dur * 2.5);
}
/** Falling sine with a soft start: a deep drum. */
export function boom(ctx: BaseAudioContext, at: number, f0: number, f1: number, dur: number, level: number, to: AudioNode) {
  const o = ctx.createOscillator(), g = gain(ctx, 0, to);
  o.frequency.setValueAtTime(f0, at); o.frequency.setTargetAtTime(f1, at, dur * 0.12);
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(level, at + 0.008); g.gain.setTargetAtTime(0, at + 0.02, dur * 0.3);
  o.connect(g); o.start(at); o.stop(at + dur * 2.8);
}

export interface GlideOpt { dur: number; level: number; /** 0: rings out from the start .. 1: sounds all the way. */ hold?: number; attack?: number; q?: number; pan?: number }
function shape(ctx: BaseAudioContext, at: number, o: GlideOpt, to: AudioNode): { g: GainNode; end: number } {
  const g = gain(ctx, 0), a = o.attack ?? 0.004, h = o.hold ?? 0, body = at + a + Math.max(0, h * o.dur - a), tc = 0.02 + (1 - h) * o.dur * 0.3;
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(o.level, at + a); g.gain.setTargetAtTime(0, body, tc);
  if (o.pan) { const p = ctx.createStereoPanner(); p.pan.value = o.pan; g.connect(p); p.connect(to); } else g.connect(to);
  return { g, end: body + tc * 7 };
}
/** A tone on its way from one pitch to another, Hz: shots, motors, beams. */
export function slide(ctx: BaseAudioContext, at: number, f0: number, f1: number, o: GlideOpt & { type?: OscillatorType; cut?: number }, to: AudioNode) {
  const { g, end } = shape(ctx, at, o, to), s = ctx.createOscillator(); s.type = o.type ?? 'triangle';
  s.frequency.setValueAtTime(f0, at); s.frequency.exponentialRampToValueAtTime(f1, at + o.dur); s.connect(filter(ctx, 'lowpass', o.cut ?? 1800, o.q ?? 0.7, g)); s.start(at); s.stop(end);
}
/** Noise whose band moves: liquid, air, a rocket that leaves. */
export function gust(ctx: BaseAudioContext, buf: AudioBuffer, at: number, f0: number, f1: number, o: GlideOpt & { type?: BiquadFilterType }, to: AudioNode, offset = 0) {
  const { g, end } = shape(ctx, at, o, to), s = ctx.createBufferSource(), f = filter(ctx, o.type ?? 'bandpass', f0, o.q ?? 0.8, g); s.buffer = buf; s.loop = true;
  f.frequency.setValueAtTime(f0, at); f.frequency.exponentialRampToValueAtTime(f1, at + o.dur); s.connect(f); s.start(at, offset); s.stop(end);
}

const wave = (ctx: BaseAudioContext, partials: number[]) => ctx.createPeriodicWave(new Float32Array([0, ...partials]), new Float32Array(partials.length + 1));
/** `tone` closes the organ, 0..1. */
export interface SungOpt extends Role { dur: number; level: number; pan?: number; tone?: number }
/** Formants of a sung "ah" and "oo". */
const VOWEL: [number, number, number][][] = [[[720, 6, 1], [1180, 8, 0.55], [2650, 9, 0.22]], [[330, 5, 1], [820, 8, 0.3], [2400, 9, 0.08]]];
/** Amplitude of a sung note: harmonics that meet a formant ring louder. Dividing by it keeps a melody even. */
function sung(hz: number, vowel: number): number {
  let p = 0;
  for (let k = 1; k <= 12; k++) { let re = 0, im = 0; for (const [f, q, l] of VOWEL[vowel]) { const x = q * ((k * hz) / f - f / (k * hz)), m = l / (1 + x * x); re += m; im += m * x; } p += (re * re + im * im) / (k * k); }
  return Math.sqrt(p);
}

/** Instruments that play single notes. Waves are made once; every start and stop is ramped. */
export class Orchestra {
  private waves: Record<'piano' | 'organ', PeriodicWave>;
  readonly noise: AudioBuffer;
  /** Everything sent here is distorted: drums and, apart from them, notes. */
  private dirt: WaveShaperNode; private grit: WaveShaperNode;
  /** `lead` is the bus with the ensemble effect, `plain` its twin without one: recordings go there. */
  constructor(private ctx: BaseAudioContext, private rnd: () => number, dirtTo: AudioNode, gritTo: AudioNode = dirtTo, private samples?: Sampler, private lead?: AudioNode, private plain?: AudioNode) {
    this.waves = {
      piano: wave(ctx, [1, 0.55, 0.28, 0.2, 0.12, 0.08, 0.04, 0.03, 0.02]), organ: wave(ctx, [1, 0.62, 0.42, 0.34, 0.08, 0.2, 0.02, 0.22, 0, 0.05, 0, 0.09, 0, 0, 0, 0.07]),
    };
    this.noise = noiseBuffer(ctx, 3, rnd);
    const curve = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 5.5) * 0.7; }
    const shaper = (cut: number, level: number, to: AudioNode) => { const w = ctx.createWaveShaper(); w.curve = curve; stereo(w); w.connect(filter(ctx, 'lowpass', cut, 0.5, gain(ctx, level, to))); return w; };
    this.dirt = shaper(2600, 0.42, dirtTo); this.grit = shaper(1900, 0.26, gritTo);
  }
  /** A held note: soft start, body and release. */
  private hold(note: number, at: number, o: { dur: number; level: number; attack: number; release: number; cut: number; q?: number; pan?: number; bend?: number; vibrato?: number }, layers: [OscillatorType | PeriodicWave, number, number][], to: AudioNode, vowel?: number) {
    const { ctx } = this, g = gain(ctx, 0), f = filter(ctx, 'lowpass', o.cut * 0.5, o.q ?? 0.6), end = at + Math.max(o.dur, o.attack) + o.release * 3.2, body = at + Math.max(o.dur, o.attack);
    let vib: GainNode | null = null;
    if (o.vibrato) { const l = ctx.createOscillator(); l.frequency.value = 4.7 + this.rnd() * 0.7; vib = gain(ctx, 0); vib.gain.setValueAtTime(0, at); vib.gain.linearRampToValueAtTime(o.vibrato, at + Math.min(1.1, o.dur * 0.7 + 0.1)); l.connect(vib); l.start(at); l.stop(end); }
    for (const [w, det, lv] of layers) {
      const s = ctx.createOscillator(); if (w instanceof PeriodicWave) s.setPeriodicWave(w); else s.type = w;
      const hz = mtof(note); s.frequency.setValueAtTime(hz * (o.bend ?? 1), at); if (o.bend) s.frequency.setTargetAtTime(hz, at, 0.05);
      s.detune.value = det; vib?.connect(s.detune); s.connect(gain(ctx, lv, f)); s.start(at); s.stop(end);
    }
    f.frequency.setValueAtTime(o.cut * 0.5, at); f.frequency.setTargetAtTime(o.cut, at, o.attack * 0.7); f.frequency.setTargetAtTime(o.cut * 0.45, body, o.release);
    g.gain.setValueAtTime(0, at); if (o.dur > 0.9) { g.gain.linearRampToValueAtTime(o.level * 0.78, at + o.attack); g.gain.linearRampToValueAtTime(o.level * 1.08, body); } else g.gain.linearRampToValueAtTime(o.level, at + o.attack);
    g.gain.setTargetAtTime(0, body, o.release * 0.6);
    if (vowel === undefined) f.connect(g); else for (const [hz, q, lv] of VOWEL[vowel]) { const b = filter(ctx, 'bandpass', hz, q); f.connect(b); b.connect(gain(ctx, lv, g)); }
    this.place(g, o.pan, to);
  }
  private place(g: AudioNode, pan: number | undefined, to: AudioNode) {
    if (!pan) { g.connect(to); return; }
    const p = this.ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(to);
  }
  /** Sines that ring out separately: glass and metal. */
  private ring(note: number, at: number, partials: [number, number, number][], level: number, attack: number, pan: number | undefined, to: AudioNode) {
    const { ctx } = this, sum = gain(ctx, 1); this.place(sum, pan, to);
    for (const [k, lv, dur] of partials) {
      const hz = mtof(note) * k; if (hz > ctx.sampleRate * 0.45) continue;
      const s = ctx.createOscillator(), g = gain(ctx, 0, sum); s.frequency.value = hz;
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(level * lv, at + attack); g.gain.setTargetAtTime(0, at + attack, dur * 0.3);
      s.connect(g); s.start(at); s.stop(at + attack + dur * 2.4);
    }
  }
  play(v: Voice, note: number, at: number, o: SungOpt, to: AudioNode) {
    const { ctx, waves } = this, { level: L, dur, pan } = o, low = Math.max(0.4, Math.min(1.6, (84 - note) / 24));
    if (this.samples?.voice(v, note, at, o, to === this.lead ? this.plain! : to)) return;
    switch (v) {
      case 'piano': {
        const d = 1.2 + 2.6 * low;
        for (const det of [-3, 3.5]) pluck(ctx, note, at, { type: 'sine', wave: waves.piano, dur: d, level: 0.13 * L, cut: 500 + mtof(note) * 2.2, sweep: 2.3, q: 0.3, attack: 0.007, pan, detune: det }, to);
        hit(ctx, this.noise, at, { dur: 0.05, level: 0.028 * L, type: 'bandpass', f: 380 + mtof(note), q: 1.2, attack: 0.009, pan }, to, this.rnd() * 2); break;
      }
      case 'cello': this.hold(note, at, { dur, level: 0.15 * L, attack: 0.16, release: 0.35, cut: 420 + mtof(note) * 4, q: 1.2, pan, vibrato: 14 }, [['sawtooth', -4, 0.5], ['sawtooth', 5, 0.4], ['triangle', 0, 0.35]], to); break;
      case 'violin': this.hold(note, at, { dur, level: 0.15 * L, attack: 0.28, release: 0.5, cut: 2200 + mtof(note) * 3.5, pan, vibrato: 11 }, [['sawtooth', -13, 0.28], ['sawtooth', -5, 0.28], ['sawtooth', 4, 0.28], ['sawtooth', 12, 0.28]], to); break;
      case 'horn': this.hold(note, at, { dur, level: 0.30 * L, attack: Math.min(0.14, dur * 0.5), release: Math.min(0.35, dur * 1.2), cut: 420 + mtof(note) * 3.4, q: 0.9, pan, bend: 0.985, vibrato: 5 }, [['sawtooth', -8, 0.36], ['sawtooth', 1, 0.36], ['sawtooth', 9, 0.36], ['triangle', -1200, 0.22]], to); break;
      // Ranks of pipes: 8 foot twice, 16 foot below, 4 foot, a twelfth and 2 foot above, and the breath with which a pipe begins to speak
      case 'organ': {
        this.hold(note, at, { dur, level: 0.17 * L, attack: 0.045, release: 0.22, cut: 5600 * (o.tone ?? 1), pan }, [[waves.organ, -3, 0.42], [waves.organ, 4, 0.36], ['sine', -1200, 0.32], [waves.organ, 1202, 0.16], ['sine', 1902, 0.07], ['triangle', 2403, 0.05]], to);
        hit(ctx, this.noise, at, { dur: 0.09, level: 0.05 * L * (o.tone ?? 1), type: 'bandpass', f: Math.min(3000, mtof(note) * 3), q: 3, attack: 0.012, pan }, to, this.rnd() * 2); break;
      }
      // An analog polysynth of the eighties: a lead whose filter opens and closes, short brassy chords, an electric piano
      case 'analog': this.hold(note, at, { dur, level: 0.15 * L, attack: 0.025, release: 0.4, cut: 1100 + mtof(note) * 3.6, q: 1.6, pan, vibrato: 12, bend: 0.97 }, [['sawtooth', -17, 0.24], ['sawtooth', -7, 0.3], ['sawtooth', 6, 0.3], ['sawtooth', 16, 0.24], ['square', -1200, 0.2]], to); break;
      case 'poly': for (const det of [-9, 8]) pluck(ctx, note, at, { type: 'sawtooth', dur: Math.max(0.3, Math.min(dur, 0.7)), level: 0.06 * L, cut: 330 + mtof(note) * 1.1, sweep: 4.2, q: 2.6, attack: 0.007, pan: (pan ?? 0) * 0.6 + (det < 0 ? -0.25 : 0.25), detune: det }, to); break;
      case 'keys': {
        const d = 1.4 + 1.6 * low, hz = mtof(note), g = gain(ctx, 0), c = ctx.createOscillator(); this.place(g, pan, to); c.frequency.value = hz; c.connect(g);
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.16 * L, at + 0.006); g.gain.setTargetAtTime(0, at + 0.006, d * 0.32);
        // The hammer is a second tone that bends the first one: bright at the start, round after a moment
        for (const [k, index, fade] of [[1, 1.5, 0.5], [7, 0.32, 0.09]]) { const m = ctx.createOscillator(), b = gain(ctx, 0); m.frequency.value = hz * k; b.gain.setValueAtTime(hz * index, at); b.gain.setTargetAtTime(hz * index * 0.12, at, fade); m.connect(b); b.connect(c.frequency); m.start(at); m.stop(at + d * 2.6); }
        c.start(at); c.stop(at + d * 2.6); break;
      }
      case 'voice': this.hold(note, at, { dur, level: (0.3 * L) / sung(mtof(note), note > 66 ? 0 : 1), attack: 0.38, release: 0.7, cut: 3400, pan, vibrato: 16 }, [['sawtooth', -8, 0.4], ['sawtooth', 7, 0.4]], to, note > 66 ? 0 : 1); break;
      case 'glass': this.ring(note, at, [[1, 1, 2.8], [2, 0.12, 2], [2.76, 0.16, 1.3], [5.4, 0.03, 0.7]], 0.125 * L, 0.012, pan, to); break;
      case 'bell': this.ring(note, at, [[0.5, 0.42, 3.4], [1, 1, 3], [2.0, 0.28, 1.8], [3.01, 0.09, 1.1], [4.23, 0.03, 0.7]], 0.085 * L, 0.006, pan, to); break;
      case 'harp': pluck(ctx, note, at, { type: 'triangle', dur: 1.3, level: 0.13 * L, cut: 500 + mtof(note) * 1.8, sweep: 2.6, q: 0.6, attack: 0.006, pan }, to); break;
      case 'short':
        for (const det of [-7, 7]) pluck(ctx, note, at, { type: 'sawtooth', dur: Math.min(dur, 0.26), level: 0.055 * L, cut: 1700 + mtof(note) * 2.4, sweep: 2.4, attack: 0.01, pan, detune: det }, to);
        // The bow bites the string
        hit(ctx, this.noise, at, { dur: 0.035, level: 0.035 * L, type: 'highpass', f: 4200, q: 0.5, attack: 0.004, pan }, to, this.rnd() * 2); break;
      case 'saw': pluck(ctx, note, at, { type: 'sawtooth', dur: 0.24, level: 0.075 * L, cut: 700 + mtof(note), sweep: 3, q: 5, attack: 0.005, pan }, to); break;
      // Synthesizers that hold a long note
      case 'synth': this.hold(note, at, { dur, level: 0.17 * L, attack: 0.03, release: 0.28, cut: 500 + mtof(note) * 3, q: 1.6, pan, vibrato: 9 }, [['sawtooth', -7, 0.45], ['sawtooth', 7, 0.45], ['triangle', 0, 0.3]], to); break;
      case 'pulse': this.hold(note, at, { dur, level: 0.13 * L, attack: 0.02, release: 0.22, cut: 450 + mtof(note) * 2.4, q: 2, pan, vibrato: 7 }, [['square', -4, 0.45], ['square', 5, 0.35]], to); break;
      // A crude power chord: root and fifth crushed together
      case 'grit': for (const [k, lv] of [[0, 1], [7, 0.6]]) this.hold(note + k, at, { dur: Math.max(0.05, dur - 0.03), level: 0.15 * L * lv, attack: 0.01, release: 0.07, cut: 260 + mtof(note) * 4, q: 1.2, bend: 0.97 }, [['sawtooth', -8, 0.5], ['sawtooth', 8, 0.5]], this.grit); break;
      case 'hollow': {
        this.hold(note, at, { dur, level: 0.075 * L, attack: 0.22, release: 0.5, cut: 1800, pan, vibrato: 22, bend: 0.97 }, [['sine', 0, 0.9], ['triangle', 3, 0.3]], to);
        // Breath tuned to the note
        const s = ctx.createBufferSource(), f = filter(ctx, 'bandpass', mtof(note) * 2, 14), g = gain(ctx, 0); s.buffer = this.noise; s.loop = true;
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.17 * L, at + 0.2); g.gain.setTargetAtTime(0, at + Math.max(dur, 0.25), 0.3); s.connect(f); f.connect(g); this.place(g, pan, to); s.start(at, this.rnd() * 2); s.stop(at + dur + 1.8); break;
      }
      case 'reverse': {
        // A plucked note backwards: swells out of nothing, slides and closes softly.
        const len = Math.max(0.7, Math.min(dur, 2.2)), g = gain(ctx, 0), f = filter(ctx, 'lowpass', 300, 1.5); this.place(g, pan, to); f.connect(g);
        f.frequency.setValueAtTime(300, at); f.frequency.exponentialRampToValueAtTime(3200, at + len);
        g.gain.setValueAtTime(0.0008 * L, at); g.gain.exponentialRampToValueAtTime(0.17 * L, at + len); g.gain.setTargetAtTime(0, at + len, 0.022);
        for (const [k, det] of [[1, -6], [1, 7], [2, 3]]) { const s = ctx.createOscillator(); s.type = k === 1 ? 'sawtooth' : 'sine'; s.detune.value = det; s.frequency.setValueAtTime(mtof(note) * k * 0.75, at); s.frequency.exponentialRampToValueAtTime(mtof(note) * k, at + len * 0.85); s.connect(gain(ctx, 0.36, f)); s.start(at); s.stop(at + len + 0.25); }
        break;
      }
    }
  }
  drum(d: Drum, at: number, L: number, pan: number, to: AudioNode) {
    const { ctx, noise, rnd } = this, off = rnd() * 2, h = (dur: number, level: number, type: BiquadFilterType, f: number, q: number, attack = 0.002, dst = to) => hit(ctx, noise, at, { dur, level: level * L, type, f, q, attack, pan }, dst, off);
    switch (d) {
      case 'kick': boom(ctx, at, 160, 46, 0.46, 0.5 * L, to); h(0.02, 0.10, 'bandpass', 1900, 0.8, 0.003); break;
      case 'taiko': if (this.samples?.shot('bassDrum', 60, at, LEVEL.taiko * L, pan, to)) break; boom(ctx, at, 110, 41, 1.7, 0.56 * L, to); boom(ctx, at, 190, 84, 0.5, 0.2 * L, to); h(0.16, 0.24, 'lowpass', 900, 0.8, 0.003); h(0.03, 0.12, 'bandpass', 2300, 0.8); break;
      case 'timpani': if (this.samples?.shot('timpani', timpaniNote(this.samples.root), at, LEVEL.timpani * L, pan, to)) break; boom(ctx, at, 112, 74, 1.3, 0.34 * L, to); h(0.05, 0.05, 'lowpass', 700, 0.8, 0.004); break;
      case 'tom': boom(ctx, at, 190, 96, 0.5, 0.23 * L, to); h(0.05, 0.06, 'bandpass', 700, 1); break;
      case 'tick': h(0.026, 0.30, 'bandpass', 3400, 2.6, 0.004); break;
      case 'shaker': h(0.07, 0.16, 'bandpass', 3600, 1.1, 0.02); break;
      case 'dust': h(0.014 + rnd() * 0.05, 0.75, 'bandpass', 700 + rnd() * 2600, 4 + rnd() * 4, 0.004); break;
      case 'rim': h(0.03, 0.75, 'bandpass', 1750 + rnd() * 160, 7, 0.003); boom(ctx, at, 420, 330, 0.06, 0.08 * L, to); break;
      case 'snare': h(0.13, 0.42, 'bandpass', 1700, 0.6, 0.003); h(0.04, 0.3, 'bandpass', 800, 0.9); boom(ctx, at, 235, 165, 0.12, 0.13 * L, to); break;
      // Big reverb that is cut off: the drum of a night drive
      case 'gated': {
        boom(ctx, at, 230, 150, 0.2, 0.2 * L, to); h(0.03, 0.3, 'bandpass', 2100, 0.8);
        const s = ctx.createBufferSource(), f = filter(ctx, 'bandpass', 1350, 0.45), g = gain(ctx, 0); s.buffer = noise; s.loop = true; s.connect(f); f.connect(g); this.place(g, pan, to);
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.26 * L, at + 0.004); g.gain.linearRampToValueAtTime(0.17 * L, at + 0.17); g.gain.linearRampToValueAtTime(0, at + 0.2); s.start(at, off); s.stop(at + 0.22); break;
      }
      case 'clap': for (const d of [0, 0.011, 0.024]) hit(ctx, noise, at + d, { dur: d ? 0.13 : 0.02, level: 0.26 * L, type: 'bandpass', f: 1250, q: 1.3, pan }, to, off); break;
      // A great cymbal: long, wide, without a hard edge
      case 'crash': if (this.samples?.shot('cymbal', 60, at, LEVEL.crash * L, pan, to)) break; h(3.2, 0.34, 'highpass', 3600, 0.4, 0.004); h(1.4, 0.12, 'bandpass', 2100, 0.5, 0.006); break;
      case 'hat': h(0.035, 0.2, 'highpass', 5200, 0.6, 0.002); break;
      case 'metal': this.ring(62, at, [[1, 1, 0.5], [1.47, 0.8, 0.42], [2.09, 0.6, 0.35], [2.56, 0.45, 0.3], [3.39, 0.25, 0.2]], 0.06 * L, 0.005, pan, to); h(0.1, 0.06, 'bandpass', 2800, 0.9, 0.004); break;
      case 'clank': this.ring(50, at, [[1, 1, 0.6], [1.68, 0.8, 0.5], [2.71, 0.6, 0.35], [4.12, 0.4, 0.2]], 0.09 * L, 0.006, pan, to); h(0.04, 0.16, 'bandpass', 1300, 2.5, 0.005); break;
      // A stroke somewhere behind the horizon: no attack, much room
      case 'far':
        // A great drum behind the horizon and a gong that answers it softly
        if (this.samples?.zone('gong', 60) && this.samples.shot('bassDrum', 60, at, 0.6 * LEVEL.far * L, pan, to)) { this.samples.shot('gong', 60, at, LEVEL.gong * L, pan, to); break; }
        boom(ctx, at, 88, 46, 2.6, 0.36 * L, to); boom(ctx, at + 0.02, 176, 92, 1.6, 0.13 * L, to); h(0.5, 0.10, 'lowpass', 260, 0.7, 0.05); break;
      case 'crack': boom(ctx, at, 150, 58, 0.34, 0.20 * L, this.dirt); h(0.09, 0.22, 'bandpass', 850, 0.9, 0.006, this.dirt); break;
    }
  }
  /** Deep brass that tears open and closes again: root, fifth and octave of trombones, half of them crushed, above a clean floor. */
  braam(root: number, at: number, dur: number, level: number, to: AudioNode) {
    const { ctx, samples } = this, g = gain(ctx, 0, to), f = filter(ctx, 'lowpass', 110, 1.1), end = at + dur * 1.9, crush = gain(ctx, 0.35, this.dirt); f.connect(g); f.connect(crush); crush.gain.setTargetAtTime(0, at + dur * 0.5, dur * 0.2);
    f.frequency.setValueAtTime(110, at); f.frequency.exponentialRampToValueAtTime(1500, at + 0.16); f.frequency.setTargetAtTime(170, at + 0.22, dur * 0.3);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(level, at + 0.07); g.gain.setTargetAtTime(0, at + dur * 0.45, dur * 0.28);
    // Recordings of a tuba and loud trombones through the same envelope and filter; the sweep ends brighter, they are darker than saws.
    const players: [number, Instrument, number][] = [[0, 'tuba', 0.6], [7, 'trombonesLoud', 0.3], [12, 'trombonesLoud', 0.5], [24, brassAt(root + 24), 0.15]];
    const recorded = !!samples && players.every(([k, who]) => samples.zone(who, root + k));
    if (recorded) {
      f.frequency.setValueAtTime(250, at); f.frequency.exponentialRampToValueAtTime(2800, at + 0.16); f.frequency.setTargetAtTime(360, at + 0.22, dur * 0.3);
      for (const [k, who, lv] of players) samples.note(who, root + k, at, { dur: dur * 1.2, level: LEVEL.braam * lv * level / Math.max(level, 0.2), attack: 0.02, release: dur * 0.3 }, f);
    } else for (const [k, det, lv] of [[0, -11, 0.3], [0, 9, 0.3], [7, 4, 0.14], [12, -8, 0.24], [12, 12, 0.24], [24, 3, 0.08]]) { const s = ctx.createOscillator(); s.type = 'sawtooth'; s.frequency.setValueAtTime(mtof(root + k) * 0.965, at); s.frequency.setTargetAtTime(mtof(root + k), at, 0.06); s.detune.value = det; s.connect(gain(ctx, lv * level / Math.max(level, 0.2), f)); s.start(at); s.stop(end); }
    boom(ctx, at, mtof(root) * 1.6, mtof(root), dur, level * 1.1, to);
  }
  /** A cloud of tiny tones with round edges. */
  grain(note: number, at: number, len: number, level: number, pan: number, to: AudioNode) {
    const { ctx } = this, s = ctx.createOscillator(), g = gain(ctx, 0); s.type = this.rnd() < 0.7 ? 'sine' : 'triangle'; s.frequency.value = mtof(note); s.detune.value = (this.rnd() - 0.5) * 18;
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(level, at + len * 0.5); g.gain.linearRampToValueAtTime(0, at + len); s.connect(g); this.place(g, pan, to); s.start(at); s.stop(at + len + 0.02);
  }
  /** Backwards breath of noise and chord that ends exactly at `at + len`. */
  swell(notes: number[], at: number, len: number, level: number, to: AudioNode) {
    const { ctx } = this, g = gain(ctx, 0, to), f = filter(ctx, 'lowpass', 160, 1); f.connect(g);
    f.frequency.setValueAtTime(160, at); f.frequency.exponentialRampToValueAtTime(1500, at + len);
    g.gain.setValueAtTime(level * 0.004, at); g.gain.exponentialRampToValueAtTime(level, at + len); g.gain.setTargetAtTime(0, at + len, 0.05);
    for (const n of notes) for (const det of [-9, 8]) { const s = ctx.createOscillator(); s.type = 'sawtooth'; s.frequency.value = mtof(n); s.detune.value = det; s.connect(gain(ctx, 0.5 / notes.length, f)); s.start(at); s.stop(at + len + 0.5); }
    const n = ctx.createBufferSource(); n.buffer = this.noise; n.loop = true; n.connect(gain(ctx, 0.5, f)); n.start(at, this.rnd() * 2); n.stop(at + len + 0.5);
  }
}

/** A tone that falls forever: octaves enter silently at the top and leave silently at the bottom. */
export class Falling {
  readonly out: GainNode;
  private sleeper: Sleeper;
  private v: { o: OscillatorNode; g: GainNode }[] = [];
  constructor(ctx: BaseAudioContext, to: AudioNode, private seconds = 34, private octaves = 6) {
    this.out = gain(ctx, 0); this.sleeper = new Sleeper(this.out, to);
    for (let i = 0; i < octaves; i++) { const o = ctx.createOscillator(), g = gain(ctx, 0, this.out); o.type = 'triangle'; o.frequency.value = 40; o.connect(g); o.start(); this.v.push({ o, g }); }
  }
  level(v: number, at: number, tc: number) { this.sleeper.level(v, at, tc); }
  update(at: number, dt: number) {
    if (!this.sleeper.awake) return;
    const tc = Math.max(0.06, dt * 0.7);
    this.v.forEach(({ o, g }, i) => {
      const p = (at / this.seconds + i / this.octaves) % 1, a = Math.sin(Math.PI * p) ** 2;
      // The jump back to the top happens in silence.
      if (p < dt / this.seconds * 1.5) o.frequency.setValueAtTime(32 * 2 ** this.octaves, at); else o.frequency.setTargetAtTime(32 * 2 ** (this.octaves * (1 - p)), at, tc);
      g.gain.setTargetAtTime((a * 0.5) / (1 + (1 - p) * 2.2), at, tc);
    });
  }
}
