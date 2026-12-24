import { clamp } from '../core/math';
import { boom, filter, gain, hit, noiseBuffer, Pad, pluck } from './instruments';
import { CALM_SPACE, MOODS, type Mood, type Situation } from './situation';

type Chord = { root: number; pcs: number[] };
/** Scale degrees as [semitones from the key, intervals]. */
const PROG: Record<Mood['scale'], [number, number[]][][]> = {
  dark: [
    [[0, [0, 3, 7]], [8, [0, 4, 7]], [3, [0, 4, 7]], [10, [0, 4, 7]]],
    [[0, [0, 3, 7, 14]], [5, [0, 3, 7]], [8, [0, 4, 7, 11]], [7, [0, 5, 7]]],
    [[0, [0, 3, 7]], [0, [0, 3, 8]], [5, [0, 3, 7]], [8, [0, 4, 7]]],
  ],
  cold: [
    [[0, [0, 3, 7, 14]], [8, [0, 4, 7, 11]], [5, [0, 3, 7, 14]], [0, [0, 5, 7, 10]]],
    [[0, [0, 3, 7, 10]], [10, [0, 4, 7, 14]], [8, [0, 4, 7, 11]], [3, [0, 4, 7, 14]]],
  ],
  warm: [
    [[0, [0, 4, 7]], [7, [0, 4, 7]], [9, [0, 3, 7]], [5, [0, 4, 7, 14]]],
    [[0, [0, 4, 7, 14]], [4, [0, 3, 7]], [5, [0, 4, 7]], [7, [0, 5, 7]]],
  ],
  wide: [
    [[0, [0, 4, 7]], [2, [0, 4, 7]], [9, [0, 3, 7]], [5, [0, 4, 7, 11]]],
    [[0, [0, 3, 7]], [3, [0, 4, 7]], [8, [0, 4, 7, 11]], [10, [0, 4, 7]]],
  ],
};
const OSTINATO = [[0, 2, 1, 2, 0, 2, 1, 2], [0, 1, 2, 1, 3, 1, 2, 1], [0, 0, 1, 0, 2, 0, 1, 0], [0, 2, 3, 2, 1, 2, 3, 2]];
const ARP = [[0, 1, 2, 3, 4, 3, 2, 1], [0, 2, 4, 1, 3, 5, 2, 4], [0, 3, 1, 4, 2, 5, 3, 1]];
const mod = (a: number, n: number) => ((a % n) + n) % n;

/**
 * Plays the score. Sustained layers never stop: only their level and timbre move. Everything takes
 * an explicit time, so the same code runs live and in an offline render.
 */
export class Conductor {
  readonly out: GainNode;
  private z = 0.3; private q = 0.4; private energy = 0.2; private warp = 0; private danger = 0; private calm = 0; private worm = 0;
  private bpm = 66;
  private mood: Mood = MOODS.void;
  private kind: Situation['kind'] = 'void'; private candidate: Situation['kind'] = 'void'; private candidateSince = 0;
  private key = 50; private prog = PROG.cold[0]; private scale: Mood['scale'] = 'cold'; private chordIdx = 0; private chord: Chord = { root: 2, pcs: [2, 5, 9] };
  private voices = [50, 57, 62, 65, 69];
  private step = 0; private next = -1; private barsLeft = 1; private pattern = 0; private arpPattern = 0;
  private last = -1;
  private organ: Pad; private strings: Pad; private brass: Pad; private cold: Pad; private sub: Pad;
  private rhythm: GainNode; private bassBus: GainNode; private bells: GainNode; private air: GainNode; private airTone: BiquadFilterNode; private noise: AudioBuffer;
  private pulse: GainNode; private organWave: PeriodicWave; private bellWave: PeriodicWave;

  constructor(private ctx: BaseAudioContext, dry: AudioNode, wet: AudioNode, echo: AudioNode, private rnd: () => number = Math.random) {
    this.out = gain(ctx, 1, dry);
    const send = gain(ctx, 0.55, wet); this.out.connect(send);
    const re = new Float32Array([0, 1, 0.62, 0.42, 0.34, 0.08, 0.2, 0.02, 0.22, 0, 0.05, 0, 0.09, 0, 0, 0, 0.07]), im = new Float32Array(re.length);
    this.organWave = ctx.createPeriodicWave(re, im);
    this.bellWave = ctx.createPeriodicWave(new Float32Array([0, 1, 0.18, 0.05, 0.12, 0, 0.03]), new Float32Array(7));
    this.pulse = gain(ctx, 1, this.out);
    this.organ = new Pad(ctx, 5, (o, l) => { o.setPeriodicWave(this.organWave); return { det: l ? 4 : -4, level: 0.5 }; }, 2, 900, this.out);
    this.strings = new Pad(ctx, 5, (o, l) => { o.type = 'sawtooth'; return { det: l ? 8 : -8, level: 0.42 }; }, 2, 900, this.out);
    this.brass = new Pad(ctx, 2, (o, l) => { o.type = 'sawtooth'; return { det: l ? 5 : -5, level: 0.5 }; }, 2, 180, this.out);
    this.cold = new Pad(ctx, 4, (o, l) => { o.type = l ? 'triangle' : 'sawtooth'; return { det: l ? 6 : -11, level: l ? 0.5 : 0.22 }; }, 2, 1200, this.pulse);
    this.sub = new Pad(ctx, 1, (o) => { o.type = 'sine'; return { det: 0, level: 1 }; }, 1, 200, this.out);
    this.rhythm = gain(ctx, 1, this.out); this.rhythm.connect(gain(ctx, 0.35, echo));
    this.bassBus = gain(ctx, 1, this.out);
    this.bells = gain(ctx, 1, this.out); this.bells.connect(gain(ctx, 0.7, echo)); this.bells.connect(gain(ctx, 0.8, wet));
    this.noise = noiseBuffer(ctx, 3, rnd);
    this.air = gain(ctx, 0, this.out); this.airTone = filter(ctx, 'bandpass', 700, 0.8, this.air);
    const n = ctx.createBufferSource(); n.buffer = this.noise; n.loop = true; n.connect(this.airTone); n.start();
    // Slow breathing of the pads
    const lfo = ctx.createOscillator(), lg = gain(ctx, 220, undefined); lfo.frequency.value = 0.07; lfo.connect(lg); lg.connect(this.cold.tone.frequency); lg.connect(this.strings.tone.frequency); lfo.start();
    this.setVoices(0, 0.01);
  }

  /** Call often. Schedules everything up to `now + ahead`. */
  update(now: number, s: Situation = CALM_SPACE, ahead = 0.2) {
    const dt = this.last < 0 ? 0.05 : Math.min(0.5, now - this.last);
    if (this.last >= 0 && dt < 0.03) { this.schedule(now, ahead); return; }
    this.last = now;
    // A brief glance at an object does not change the theme.
    if (s.kind !== this.candidate) { this.candidate = s.kind; this.candidateSince = now; }
    if (this.candidate !== this.kind && now - this.candidateSince > (s.warp > 0.5 ? 9 : 5)) { this.kind = this.candidate; this.mood = MOODS[this.kind]; }

    const M = this.mood, presence = this.kind === 'void' ? 1 : 0.45 + 0.55 * clamp(s.near + s.size * 0.4);
    const calm = clamp(s.orbit / 45);
    const ease = (cur: number, to: number, tc: number) => cur + (to - cur) * (1 - Math.exp(-dt / tc));
    this.warp = ease(this.warp, s.warp, 2.4); this.danger = ease(this.danger, s.danger, 1.2); this.worm = ease(this.worm, s.wormhole, 0.9); this.calm = ease(this.calm, calm, 7);
    const V = MOODS.void;
    this.z = ease(this.z, clamp(V.z + (M.z - V.z) * presence + 0.14 * s.warp + 0.2 * s.danger), 6);
    this.q = ease(this.q, clamp(V.q + (M.q - V.q) * presence + 0.5 * s.warp + 0.4 * s.wormhole), 6);
    const e = clamp(0.16 + 0.30 * s.near * (0.5 + 0.5 * s.size) + 0.18 * s.speed + 0.42 * s.warp + 0.35 * s.danger + 0.4 * s.wormhole) * (1 - 0.6 * calm);
    this.energy = ease(this.energy, e, e > this.energy ? 4 : 7);
    const { z, q, energy: E, warp: W, danger: D, calm: K } = this, at = now;
    const tc = 0.5;
    this.organ.level(0.30 * z * z * (0.5 + 0.8 * E) * (1 - 0.35 * K), at, tc); this.organ.bright(380 + 2600 * z * E + 500 * D, at, tc);
    this.strings.level(0.20 * (0.25 + 0.75 * z) * (0.45 + 0.75 * E + 0.25 * K), at, tc); this.strings.bright(480 + 2100 * E + 300 * K, at, tc);
    this.brass.level(0.24 * z * clamp(E * 1.7 - 0.25) + 0.12 * D, at, tc); this.brass.bright(120 + 520 * z * E + 260 * D, at, tc);
    this.cold.level(0.17 * q * (0.6 + 0.5 * E) + 0.05 * K, at, tc); this.cold.bright(520 + 2300 * q * (0.25 + E) - 250 * K, at, tc);
    this.sub.level(0.20 * (0.4 + 0.6 * Math.max(z, E)), at, tc);
    this.air.gain.setTargetAtTime(0.010 + 0.018 * q + 0.05 * W + 0.05 * this.worm, at, tc); this.airTone.frequency.setTargetAtTime(420 + 1500 * W + 900 * this.worm + 300 * q, at, 1);
    this.schedule(now, ahead);
  }

  private schedule(now: number, ahead: number) {
    if (this.next < 0) this.next = now + 0.1;
    // After a long pause of the tab continue from the present moment.
    if (this.next < now - 0.3) this.next = now + 0.05;
    while (this.next < now + ahead) {
      this.playStep(this.next);
      const target = this.mood.bpm + 26 * this.warp + 10 * this.danger - 8 * this.calm + 14 * this.worm;
      this.bpm += (target - this.bpm) * 0.018; // the tempo glides
      this.next += 60 / this.bpm / 4;
      this.step = (this.step + 1) % 16;
    }
  }
  /** One sixteenth note. */
  private playStep(at: number) {
    const { ctx, step, z, q, energy: E, calm: K, rnd } = this, beat = 60 / this.bpm;
    if (step === 0) {
      if (--this.barsLeft <= 0) { this.nextChord(at); this.barsLeft = K > 0.5 || E < 0.22 ? 3 : 2; }
      // The rhythm may change only here, on a bar line.
      if (rnd() < 0.3) this.pattern = Math.floor(rnd() * OSTINATO.length);
      if (rnd() < 0.3) this.arpPattern = Math.floor(rnd() * ARP.length);
      if (z > 0.45 && E > 0.42) boom(ctx, at, 92, 38, 1.6, 0.34 * z * clamp(E * 1.5 - 0.4), this.out);
      if (this.danger > 0.3) boom(ctx, at, 70, 33, 2, 0.25 * this.danger, this.out);
    }
    const tones = [...this.voices].sort((a, b) => a - b), human = () => (rnd() - 0.5) * 0.006;
    // Building ostinato of short strings
    const o = clamp((z - 0.35) * 1.5) * clamp(E * 1.9 - 0.42) * (1 - 0.7 * K);
    if (o > 0.03 && step % 2 === 0) {
      const p = OSTINATO[this.pattern][step / 2], n = tones[p % tones.length] + 12;
      const acc = step % 8 === 0 ? 1 : step % 4 === 0 ? 0.8 : 0.6;
      pluck(ctx, n, at + Math.abs(human()), { type: 'sawtooth', dur: beat * 0.55, level: 0.085 * o * acc, cut: 700 + 1500 * E, sweep: 2.4, attack: 0.012, pan: -0.3 + p * 0.15 }, this.rhythm);
      if (E > 0.6) pluck(ctx, n - 12, at + Math.abs(human()), { type: 'sawtooth', dur: beat * 0.6, level: 0.07 * o * acc, cut: 480 + 700 * E, sweep: 2, attack: 0.014, pan: 0.25 }, this.rhythm);
    }
    // Arpeggio
    const a = clamp((q - 0.35) * 1.6) * clamp(E * 1.7 - 0.25) * (1 - 0.6 * K);
    if (a > 0.03 && !(E < 0.5 && step % 2)) {
      const i = ARP[this.arpPattern][step % 8], n = tones[i % tones.length] + 12 * (1 + Math.floor(i / tones.length)) + 12;
      if (rnd() < 0.92) pluck(ctx, n, at, { type: step % 3 ? 'sawtooth' : 'square', dur: 0.16 + 0.12 * E, level: 0.040 * a * (step % 4 === 0 ? 1.2 : 0.85), cut: 600 + 2600 * E * q, sweep: 2.8, q: 5, pan: Math.sin(step * 0.8) * 0.6 }, this.rhythm);
    }
    // Pulsing bass
    const b = clamp((q - 0.4) * 1.7) * clamp(E * 1.8 - 0.35);
    if (b > 0.03 && step % 2 === 0) {
      const n = 24 + mod(this.chord.root, 12) + (mod(this.chord.root, 12) < 4 ? 12 : 0);
      pluck(ctx, n, at, { type: 'sawtooth', dur: beat * 0.36, level: 0.17 * b * (step % 4 ? 0.75 : 1), cut: 150 + 420 * E, sweep: 3, q: 3, attack: 0.008 }, this.bassBus);
      if (step % 4 === 0) { const g = this.pulse.gain; g.setTargetAtTime(1 - 0.45 * b, at, 0.012); g.setTargetAtTime(1, at + 0.07, 0.11); }
    }
    // Light glitches
    if (q > 0.5 && rnd() < 0.05 + 0.13 * q * E) hit(ctx, this.noise, at + (rnd() < 0.3 ? beat / 8 : 0), { dur: 0.02 + rnd() * 0.05, level: 0.035 * q * (0.4 + E), type: 'bandpass', f: 1800 + rnd() * 6500, q: 5, attack: 0.002, pan: rnd() * 1.6 - 0.8 }, this.rhythm, rnd() * 2);
    // Sparse bells when it is calm
    const c = clamp(1 - E * 2.2) * 0.8 + 0.4 * K;
    if (c > 0.1 && step % 4 === 0 && rnd() < 0.10 + 0.14 * K) {
      const n = tones[Math.floor(rnd() * tones.length)] + (rnd() < 0.5 ? 12 : 24);
      pluck(ctx, n, at, { type: 'sine', wave: this.bellWave, dur: 2.6, level: 0.055 * c, cut: 3200, sweep: 1.2, attack: 0.01, pan: rnd() * 1.2 - 0.6 }, this.bells);
    }
  }
  private nextChord(at: number) {
    this.chordIdx = (this.chordIdx + 1) % this.prog.length;
    if (this.chordIdx === 0 && (this.rnd() < 0.55 || this.scale !== this.mood.scale)) this.modulate();
    const [deg, iv] = this.prog[this.chordIdx], root = mod(this.key + deg, 12);
    this.chord = { root, pcs: iv.map((x) => mod(root + x, 12)) };
    this.setVoices(at, 0.28 + 0.25 * this.calm);
  }
  /** Changes key through a chord that shares at least two tones with the present one. */
  private modulate() {
    const s = this.mood.scale, cur = new Set(this.chord.pcs), options: { key: number; prog: (typeof PROG)['dark'][0]; w: number }[] = [];
    for (const prog of PROG[s]) for (let k = 0; k < 12; k++) {
      const common = prog[0][1].map((x) => mod(k + prog[0][0] + x, 12)).filter((x) => cur.has(x)).length;
      if (common >= 2) options.push({ key: k, prog, w: k === mod(this.key, 12) ? 0.6 : 1 });
    }
    if (!options.length) return;
    let r = this.rnd() * options.reduce((a, o) => a + o.w, 0);
    const pick = options.find((o) => (r -= o.w) <= 0) ?? options[0];
    this.key = pick.key; this.prog = pick.prog; this.scale = s;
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
    const low = 24 + root + (root < 4 ? 12 : 0);
    this.organ.chord(this.voices, at, glide * 0.6); this.strings.chord(this.voices.map((v) => v + 12), at, glide);
    this.cold.chord([this.voices[1], this.voices[2], this.voices[3] + 12, this.voices[4] + 12], at, glide * 0.8);
    this.brass.chord([low + 12, low + 19], at, glide * 0.5); this.sub.chord([low], at, glide * 0.5);
  }
  /** For tests and diagnostics. */
  get info() { return { kind: this.kind, z: this.z, q: this.q, energy: this.energy, bpm: this.bpm, key: this.key, chord: this.chord.pcs, step: this.step }; }
}
