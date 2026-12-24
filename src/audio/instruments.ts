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
export const filter = (ctx: BaseAudioContext, type: BiquadFilterType, f: number, q: number, to?: AudioNode) => {
  const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q;
  // Coefficients once per 128 samples instead of every sample: inaudible and several times cheaper.
  b.frequency.automationRate = 'k-rate'; b.Q.automationRate = 'k-rate'; if (to) b.connect(to); return b;
};

/** Sustained chord of several voices whose pitches glide. */
export class Pad {
  readonly out: GainNode;
  readonly tone: BiquadFilterNode;
  private oscs: { o: OscillatorNode; det: number }[][] = [];
  constructor(ctx: BaseAudioContext, voices: number, make: (o: OscillatorNode, layer: number) => { det: number; level: number }, layers: number, cut: number, to: AudioNode) {
    this.out = gain(ctx, 0, to);
    this.tone = filter(ctx, 'lowpass', cut, 0.4, this.out);
    for (let v = 0; v < voices; v++) {
      const pan = ctx.createStereoPanner(); pan.pan.value = voices > 1 ? ((v / (voices - 1)) * 2 - 1) * 0.55 : 0; pan.connect(this.tone);
      const set: { o: OscillatorNode; det: number }[] = [];
      for (let l = 0; l < layers; l++) {
        const o = ctx.createOscillator(), { det, level } = make(o, l);
        o.detune.value = det + (v * 1.7 - 3); o.connect(gain(ctx, level / voices, pan)); o.start(); set.push({ o, det });
      }
      this.oscs.push(set);
    }
  }
  chord(notes: number[], at: number, glide: number) {
    this.oscs.forEach((set, i) => { const f = mtof(notes[i % notes.length]); set.forEach(({ o }) => o.frequency.setTargetAtTime(f, at, glide)); });
  }
  level(v: number, at: number, tc: number) { this.out.gain.setTargetAtTime(v, at, tc); }
  bright(f: number, at: number, tc: number) { this.tone.frequency.setTargetAtTime(f, at, tc); }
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
