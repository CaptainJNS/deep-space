import { clamp } from '../core/math';
import { boom, filter, gain, hit, noiseBuffer, pluck } from './instruments';

export type Cue = 'warning' | 'intercept' | 'lockout' | 'target' | 'arrive' | 'discover' | 'orbit' | 'auto' | 'off' | 'error' | 'warpIn' | 'warpOut' | 'wormhole' | 'bump' | 'click' | 'shutter' | 'notice' | 'shieldsUp' | 'shieldsDown' | 'blast'
  // Colonization
  | 'dock' | 'undock' | 'refuel' | 'repair' | 'credits' | 'load' | 'beam' | 'beamDone' | 'clamp' | 'release' | 'antennaOn' | 'antennaOff' | 'scan' | 'scanDone' | 'tow' | 'rank' | 'lowFuel' | 'alarm'
  | 'laser' | 'missile' | 'torpedo' | 'lockOn' | 'enemyShot' | 'shieldHit' | 'hullHit' | 'explosion';

/** Tones of a triad from `low` upwards: what the ship says is sung in the chord of the music. Without music it is D major. */
export function ladder(chord: { root: number; pcs: number[] } | null, low: number, n: number): number[] {
  const pcs = (chord && chord.pcs.length > 2 ? chord.pcs.slice(0, 3) : [2, 6, 9]).map((x) => ((x % 12) + 12) % 12), out: number[] = [];
  for (let p = low; out.length < n; p++) if (pcs.includes(p % 12)) out.push(p);
  return out;
}

/** Ship sounds: engine, warp and signals of the onboard computer. */
export class Effects {
  readonly out: GainNode;
  private hum: GainNode; private humTone: BiquadFilterNode; private osc: OscillatorNode[] = []; private rush: GainNode; private rushTone: BiquadFilterNode; private noise: AudioBuffer; private rumble: GainNode;
  constructor(private ctx: BaseAudioContext, dry: AudioNode, private wet: AudioNode, rnd: () => number = Math.random) {
    this.out = gain(ctx, 1, dry); this.out.connect(gain(ctx, 0.3, wet));
    this.noise = noiseBuffer(ctx, 2.5, rnd);
    this.hum = gain(ctx, 0, this.out); this.humTone = filter(ctx, 'lowpass', 160, 1.2, this.hum);
    for (const [f, d] of [[41, -5], [41, 6], [61.5, 2]]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d; o.connect(gain(ctx, 0.33, this.humTone)); o.start(); this.osc.push(o); }
    this.rush = gain(ctx, 0, this.out); this.rushTone = filter(ctx, 'bandpass', 300, 0.7, this.rush);
    const n = ctx.createBufferSource(); n.buffer = this.noise; n.loop = true; n.connect(this.rushTone); n.start();
    // Low roar of the gas in an accretion disk
    this.rumble = gain(ctx, 0, this.out); const low = filter(ctx, 'lowpass', 95, 1.1, this.rumble), n2 = ctx.createBufferSource(); n2.buffer = this.noise; n2.loop = true; n2.playbackRate.value = 0.5; n2.connect(low); n2.start();
  }
  /** Continuous sounds; `power` and `warp` are 0..1. */
  update(now: number, power: number, warp: number, tunnel: number, rumble = 0) {
    this.rumble.gain.setTargetAtTime(1.1 * rumble, now, 0.35);
    const p = clamp(power), tc = 0.25;
    this.hum.gain.setTargetAtTime(0.045 + 0.11 * p + 0.08 * warp, now, tc); this.humTone.frequency.setTargetAtTime(110 + 260 * p + 300 * warp, now, tc);
    this.osc.forEach((o, i) => o.frequency.setTargetAtTime([41, 41, 61.5][i] * (1 + 0.35 * p + 0.5 * warp), now, 0.6));
    this.rush.gain.setTargetAtTime(0.012 * p + 0.075 * warp + 0.13 * tunnel, now, 0.4); this.rushTone.frequency.setTargetAtTime(240 + 500 * p + 1300 * warp + 700 * tunnel, now, 0.5);
  }
  play(c: Cue, at = this.ctx.currentTime + 0.01, strength = 1, music: { chord: { root: number; pcs: number[] }; next: number } | null = null) {
    const L = (low: number, n: number) => ladder(music?.chord ?? null, low, n);
    // A find waits for the next place on the grid, a few hundredths of a second.
    if (c === 'discover' && music && music.next > at && music.next < at + 0.35) at = music.next;
    const { ctx, out } = this, tone = (n: number, d: number, dur: number, level: number, type: OscillatorType = 'triangle') => pluck(ctx, n, at + d, { type, dur, level, cut: 2400, sweep: 1.3, attack: 0.008 }, out);
    switch (c) {
      case 'warning': tone(76, 0, 0.16, 0.14); tone(76, 0.22, 0.16, 0.14); break;
      case 'intercept': tone(69, 0, 0.3, 0.14); tone(64, 0.14, 0.4, 0.14); boom(ctx, at, 70, 40, 0.7, 0.16, out); break;
      case 'lockout': tone(57, 0, 0.5, 0.16); tone(57.5, 0, 0.5, 0.08); break;
      case 'target': tone(81, 0, 0.09, 0.08); tone(88, 0.07, 0.16, 0.08); break;
      case 'arrive': { const n = L(67, 4); tone(n[0], 0, 0.5, 0.09); tone(n[1], 0.11, 0.6, 0.08); tone(n[3], 0.22, 0.9, 0.07); break; }
      case 'orbit': { const n = L(62, 3); tone(n[0], 0, 0.5, 0.08); tone(n[2], 0.15, 0.9, 0.08); break; }
      case 'auto': L(70, 3).forEach((n, i) => tone(n, i * 0.09, i === 2 ? 0.24 : 0.12, 0.08)); break;
      case 'off': { const n = L(67, 3); tone(n[2], 0, 0.12, 0.08); tone(n[0], 0.1, 0.25, 0.08); break; }
      case 'error': tone(58, 0, 0.18, 0.1); tone(57, 0.16, 0.26, 0.1); break;
      case 'shutter': for (const [d, f] of [[0, 3200], [0.07, 2100]]) hit(ctx, this.noise, at + d, { dur: 0.035, level: 0.2, type: 'bandpass', f, q: 1.4, attack: 0.001 }, out); break;
      case 'notice': { const n = L(72, 3); tone(n[0], 0, 0.35, 0.09); tone(n[2], 0.16, 0.35, 0.08); tone(n[0], 0.42, 0.5, 0.06); break; }
      case 'shieldsUp': boom(ctx, at, 46, 150, 1.5, 0.30, out); hit(ctx, this.noise, at, { dur: 1.6, level: 0.12, type: 'bandpass', f: 640, q: 2.2, attack: 0.8 }, out); tone(62, 0.35, 0.9, 0.09); tone(69, 0.6, 1.1, 0.09); tone(74, 0.85, 1.4, 0.07); break;
      case 'shieldsDown': boom(ctx, at, 140, 42, 1.6, 0.22, out); tone(74, 0, 0.6, 0.07); tone(67, 0.25, 0.9, 0.07); break;
      // There is no air to carry a bang: what arrives is a dull shudder of the hull.
      case 'blast': for (const [d, f, l] of [[0, 52, 0.55], [0.35, 38, 0.5], [1.1, 31, 0.42], [2.3, 27, 0.3]]) boom(ctx, at + d, f * 1.5, f * 0.8, 3.2, l * strength, out); hit(ctx, this.noise, at, { dur: 6, level: 0.5 * strength, type: 'lowpass', f: 78, q: 0.9, attack: 0.12 }, out); break;
      case 'click': tone(84, 0, 0.05, 0.05); break;
      case 'discover': { const run = L(61, 7); [run[0], run[2], run[3], run[4], run[5], run[6]].forEach((n, i) => pluck(ctx, n, at + i * 0.16, { type: 'triangle', dur: 2.2, level: 0.10, cut: 3000, sweep: 1.4, attack: 0.012, pan: (i % 2 ? 1 : -1) * 0.35 }, this.wet)); [run[0], run[3], run[5]].forEach((n, i) => tone(n, i * 0.32, 1.2, 0.07)); break; }
      case 'warpIn': hit(ctx, this.noise, at, { dur: 1.7, level: 0.22, type: 'bandpass', f: 900, q: 0.6, attack: 0.5 }, out); boom(ctx, at + 0.45, 130, 34, 1.8, 0.4, out); break;
      case 'warpOut': hit(ctx, this.noise, at, { dur: 1.1, level: 0.16, type: 'lowpass', f: 700, q: 0.5, attack: 0.05 }, out); boom(ctx, at, 90, 30, 1.6, 0.34, out); break;
      case 'wormhole': boom(ctx, at, 160, 27, 4.5, 0.5, out); hit(ctx, this.noise, at, { dur: 3, level: 0.2, type: 'lowpass', f: 1200, q: 0.6, attack: 0.3 }, out); break;
      case 'bump': boom(ctx, at, 95, 45, 0.5, 0.36 * strength, out); hit(ctx, this.noise, at, { dur: 0.22, level: 0.12 * strength, type: 'lowpass', f: 420, q: 0.8, attack: 0.004 }, out); break;
    }
  }
}
