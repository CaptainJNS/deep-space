import { clamp } from '../core/math';
import { boom, filter, gain, gust, hit, mtof, noiseBuffer, pluck, slide } from './instruments';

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

/** Fights repeat these many times a second: two of them at the same moment only add up to a crack. */
const RAPID: Partial<Record<Cue, number>> = { laser: 0.05, enemyShot: 0.06, shieldHit: 0.07, hullHit: 0.08, explosion: 0.1, credits: 0.08 };

/** Ship sounds: engine, warp and signals of the onboard computer. */
export class Effects {
  readonly out: GainNode;
  private hum: GainNode; private humTone: BiquadFilterNode; private osc: OscillatorNode[] = []; private rush: GainNode; private rushTone: BiquadFilterNode; private noise: AudioBuffer; private rumble: GainNode;
  /** Shots and metal: hardly any hall, or a fight drowns in it. */
  private close: GainNode; private ray: GainNode | null = null; private played: Partial<Record<Cue, number>> = {};
  constructor(private ctx: BaseAudioContext, dry: AudioNode, private wet: AudioNode, private rnd: () => number = Math.random) {
    this.out = gain(ctx, 1, dry); this.out.connect(gain(ctx, 0.3, wet)); this.close = gain(ctx, 1, dry); this.close.connect(gain(ctx, 0.07, wet));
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
    // A find and a new rank wait for the next place on the grid, a few hundredths of a second.
    if ((c === 'discover' || c === 'rank') && music && music.next > at && music.next < at + 0.35) at = music.next;
    const { ctx, out, close, rnd } = this, least = RAPID[c]; if (least) { if (Math.abs(at - (this.played[c] ?? -1)) < least) return; this.played[c] = at; }
    // The beam ends when the cargo is on board, and also when the player lets go or something interrupts it.
    if (this.ray && ['beam', 'beamDone', 'off', 'error'].includes(c)) { this.ray.gain.setTargetAtTime(0, at, 0.05); this.ray = null; }
    const tone = (n: number, d: number, dur: number, level: number, type: OscillatorType = 'triangle') => pluck(ctx, n, at + d, { type, dur, level, cut: 2400, sweep: 1.3, attack: 0.008 }, out);
    // Hits are never the same twice: `about` spreads a value by a few percent, `hard` keeps a light hit audible.
    const about = (x: number, by = 0.06) => x * (1 + by * (rnd() * 2 - 1)), hard = 0.25 + 0.75 * clamp(strength), off = () => rnd() * 2;
    const knock = (d: number, f: number, dur: number, level: number, q = 1.3, to: AudioNode = close) => hit(ctx, this.noise, at + d, { dur, level, type: 'bandpass', f: about(f), q, attack: 0.002 }, to, off());
    // Struck steel: partials that do not belong together
    const iron = (d: number, f: number, dur: number, level: number, to: AudioNode = close) => { const f0 = about(f, 0.04); for (const [k, l] of [[1, 1], [1.68, 0.65], [2.71, 0.4], [4.12, 0.18]]) slide(ctx, at + d, f0 * k, f0 * k * 0.995, { type: 'sine', dur: dur / Math.sqrt(k), level: level * l, cut: 6000 }, to); };
    const air = (d: number, f0: number, f1: number, dur: number, level: number, o: { attack?: number; hold?: number; q?: number; type?: BiquadFilterType } = {}, to: AudioNode = out) => gust(ctx, this.noise, at + d, f0, f1, { dur, level, attack: 0.05, ...o }, to, off());
    // Brass of a fanfare: two saws behind a round filter
    const horn = (n: number, d: number, dur: number, level: number, pan = 0) => { for (const detune of [-6, 6]) pluck(ctx, n, at + d, { type: 'sawtooth', dur, level: level / 2, cut: 250 + mtof(n) * 1.9, sweep: 1.5, attack: 0.03, detune, pan }, out); };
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

      // ---- Colonization: work ----
      case 'dock': knock(0, 950, 0.06, 0.75); iron(0, 262, 0.35, 0.05); knock(0.15, 760, 0.07, 0.85); iron(0.15, 226, 0.5, 0.065); boom(ctx, at + 0.2, 88, 46, 1, 0.19, out); air(0.4, 1900, 520, 1.4, 0.21, { attack: 0.09 }); break;
      case 'undock': air(0, 700, 1700, 0.55, 0.17, { attack: 0.06 }); knock(0.36, 880, 0.06, 0.7); iron(0.36, 294, 0.35, 0.05); boom(ctx, at + 0.38, 62, 48, 0.8, 0.12, out); air(0.5, 320, 170, 1.4, 0.24, { attack: 0.2, type: 'lowpass' }); break;
      // The tank fills up: the space above the liquid gets smaller, and its tone rises.
      case 'refuel': {
        air(0, 260, 850, 1.5, 0.3, { attack: 0.18, hold: 0.85, q: 3.2 }); air(0, 520, 1600, 1.5, 0.1, { attack: 0.25, hold: 0.8, q: 1.6 }); slide(ctx, at, 98, 196, { dur: 1.5, hold: 0.85, attack: 0.2, level: 0.05 }, out);
        for (let i = 0; i < 9; i++) { const f = about(210 * 2 ** (i / 6.5), 0.14); slide(ctx, at + 0.1 + i * 0.15 + rnd() * 0.07, f, f * 1.7, { type: 'sine', dur: 0.07 + 0.04 * rnd(), level: 0.06 + 0.03 * rnd(), pan: rnd() - 0.5 }, out); }
        break;
      }
      case 'repair': {
        for (const [d, l] of [[0, 1], [0.1, 0.7], [0.29, 1], [0.62, 0.8], [0.7, 1]]) knock(d, 1450, 0.024, 0.7 * l, 3);
        slide(ctx, at + 0.11, 175, 250, { type: 'sawtooth', dur: 0.17, hold: 0.8, attack: 0.02, level: 0.055, cut: 900 }, close); slide(ctx, at + 0.42, 240, 160, { type: 'sawtooth', dur: 0.19, hold: 0.8, attack: 0.02, level: 0.055, cut: 900 }, close);
        air(0.82, 2500, 2100, 0.75, 0.065, { attack: 0.03, hold: 0.75, q: 0.7 }, close); for (let i = 0; i < 7; i++) knock(0.85 + 0.65 * rnd(), 2200, 0.012, 0.22 * (0.4 + rnd()), 2.5); break;
      }
      // Heard hundreds of times: short, round, in the chord and not always the same way up.
      case 'credits': { const n = L(70, 4), way = [[0, 2, 3], [1, 2, 3], [0, 1, 3]][Math.floor(rnd() * 3)]; way.forEach((i, k) => tone(n[i], k * 0.075, k === 2 ? 0.3 : 0.12, 0.05, 'sine')); tone(n[way[2]] - 12, 0.15, 0.3, 0.025); break; }
      case 'load': { const f = about(1, 0.09); boom(ctx, at, 105 * f, 58 * f, 0.4, 0.19, close); knock(0, 420, 0.13, 1.1, 0.7); iron(0.005, 208 * f, 0.3, 0.065); boom(ctx, at + 0.13, 92 * f, 60 * f, 0.22, 0.07, close); knock(0.13, 560, 0.07, 0.5); break; }
      case 'beam': {
        const [a, b] = L(45, 2).map(mtof), o = { dur: 2.5, hold: 0.88, attack: 0.35 }, ray = this.ray = gain(ctx, 1, out);
        for (const k of [1, 1.006]) slide(ctx, at, a * k, a * k * 2, { ...o, type: 'sawtooth', level: 0.05, cut: 520, q: 2 }, ray);
        slide(ctx, at, b, b * 2, { ...o, level: 0.05, attack: 0.9 }, ray); air(0, 380, 1300, 2.5, 0.1, { ...o, q: 5 }, ray); break;
      }
      case 'beamDone': { const n = L(57, 4); boom(ctx, at, 100, 56, 0.4, 0.13, out); knock(0, 600, 0.07, 0.5); tone(n[0], 0.03, 0.3, 0.09); tone(n[3], 0.12, 0.55, 0.085); break; }
      // Tons of cargo take hold of the frame: two blows, and the hull answers.
      case 'clamp': knock(0, 480, 0.12, 0.95, 0.8); iron(0, 156, 0.8, 0.1); boom(ctx, at, 76, 40, 1.1, 0.2, out); knock(0.3, 400, 0.16, 1.2, 0.7); iron(0.3, 117, 1.4, 0.14); boom(ctx, at + 0.3, 64, 34, 1.6, 0.26, out); slide(ctx, at + 0.45, 122, 98, { type: 'sawtooth', dur: 0.9, hold: 0.5, attack: 0.25, level: 0.07, cut: 480, q: 3 }, out); break;
      case 'release': knock(0, 700, 0.08, 1); iron(0, 185, 0.6, 0.08); air(0.05, 1500, 420, 0.9, 0.2, { attack: 0.03 }); boom(ctx, at + 0.08, 58, 44, 1.2, 0.18, out); break;

      // ---- Antenna and messages ----
      case 'antennaOn': { const n = L(62, 4); slide(ctx, at, 120, 240, { type: 'sawtooth', dur: 0.45, hold: 0.8, attack: 0.05, level: 0.03, cut: 700 }, close); knock(0.46, 1300, 0.02, 0.2, 2.5); tone(n[0], 0.5, 0.3, 0.07); tone(n[2], 0.62, 0.35, 0.065); tone(n[3], 0.74, 0.9, 0.055, 'sine'); break; }
      case 'antennaOff': { const n = L(62, 4); tone(n[3], 0, 0.2, 0.05, 'sine'); tone(n[0], 0.11, 0.35, 0.06); slide(ctx, at + 0.2, 230, 115, { type: 'sawtooth', dur: 0.4, hold: 0.8, attack: 0.05, level: 0.026, cut: 700 }, close); knock(0.62, 1100, 0.02, 0.16, 2.5); break; }
      case 'scan': { const n = L(69, 1); tone(n[0], 0, 0.22, 0.045, 'sine'); tone(n[0] - 12, 0.01, 0.3, 0.026, 'sine'); air(0, 700, 1200, 0.3, 0.03, { attack: 0.06, q: 4 }); break; }
      case 'scanDone': { const n = L(64, 5); tone(n[0], 0, 0.14, 0.08); tone(n[1], 0.085, 0.14, 0.08); tone(n[2], 0.17, 0.2, 0.08); tone(n[4], 0.3, 0.9, 0.07, 'sine'); tone(n[2], 0.3, 0.9, 0.04); break; }
      // Somebody is coming: a lighthouse, three slow turns of the lamp.
      case 'tow': { const n = L(57, 4); [0, 1.05, 2.1].forEach((d, i) => { const l = 1 - 0.22 * i; for (const [k, m] of [[0, 0.09], [2, 0.06]]) pluck(ctx, n[k], at + d, { type: 'triangle', dur: 1.1, level: m * l, cut: 1300, sweep: 1, attack: 0.09, pan: (i - 1) * 0.35 }, out); tone(n[3], d + 0.34, 0.7, 0.04 * l, 'sine'); }); break; }
      case 'rank': {
        const n = L(53, 7); for (const [d, dur, l, ...on] of [[0, 0.24, 0.27, 0, 2], [0.17, 0.22, 0.24, 0, 2], [0.34, 0.45, 0.29, 1, 3], [0.68, 1.9, 0.3, 2, 4, 5]]) on.forEach((i, k) => horn(n[i], d, dur, l / Math.sqrt(on.length), (k - 0.7) * 0.4));
        horn(n[0] - 12, 0.68, 2, 0.14); boom(ctx, at + 0.68, 84, 55, 1.4, 0.14, out); tone(n[6], 0.84, 1.3, 0.07, 'sine'); break;
      }
      // Warnings keep their own notes: they have to stand out from the music.
      case 'lowFuel': tone(67, 0, 0.22, 0.1); tone(62, 0.2, 0.24, 0.1); tone(55, 0.4, 0.6, 0.11); break;
      case 'alarm': for (const [n, d, dur] of [[70, 0, 0.13], [76, 0.17, 0.24]]) { pluck(ctx, n, at + d, { type: 'square', dur, level: 0.075, cut: 1500, sweep: 1.1, attack: 0.008 }, out); tone(n - 12, d, dur, 0.09); } boom(ctx, at, 62, 48, 0.35, 0.14, out); break;

      // ---- Fight ----
      case 'laser': { const f = about(1, 0.07), v = Math.floor(rnd() * 3); slide(ctx, at, [1500, 1300, 1720][v] * f, [420, 480, 370][v] * f, { type: 'sawtooth', dur: 0.13, level: 0.16, cut: 2300, q: 1.2, attack: 0.002 }, close); slide(ctx, at, 380 * f, 140 * f, { dur: 0.15, level: 0.17, attack: 0.002 }, close); knock(0, 2100, 0.02, 0.3); break; }
      case 'missile': boom(ctx, at, 120, 52, 0.4, 0.26, close); knock(0, 700, 0.06, 0.24, 0.9); air(0.05, 1500, 260, 1.5, 0.34, { attack: 0.05, hold: 0.2, q: 0.9 }); slide(ctx, at + 0.05, 190, 74, { type: 'sawtooth', dur: 1.2, hold: 0.2, attack: 0.05, level: 0.07, cut: 600 }, out); break;
      case 'torpedo': iron(0, 98, 0.5, 0.06); knock(0, 420, 0.1, 0.34, 0.8); boom(ctx, at + 0.03, 84, 36, 1.3, 0.36, out); slide(ctx, at + 0.12, 58, 132, { type: 'sawtooth', dur: 1.5, hold: 0.45, attack: 0.3, level: 0.1, cut: 420, q: 2.5 }, out); air(0.1, 520, 170, 1.9, 0.26, { attack: 0.2, hold: 0.3, q: 0.8 }); break;
      case 'lockOn': { const n = L(74, 2); for (let i = 0; i < 3; i++) tone(n[0], i * 0.065, 0.05, 0.07); tone(n[1], 0.2, 0.3, 0.08); break; }
      // Someone else's weapon: lower, hollow and from outside
      case 'enemyShot': { const f = about(1, 0.1), pan = rnd() * 1.2 - 0.6; slide(ctx, at, 640 * f, 190 * f, { type: 'square', dur: 0.24, level: 0.14, cut: 1000, q: 3, attack: 0.006, pan }, close); gust(ctx, this.noise, at, 1100 * f, 380 * f, { dur: 0.22, level: 0.3, attack: 0.005, q: 1.5, pan }, close, off()); break; }
      case 'shieldHit': { const f = about(1, 0.09); boom(ctx, at, 230 * f, 120 * f, 0.45, 0.17 * hard, out); air(0, 1300 * f, 420 * f, 0.5, 0.42 * hard, { attack: 0.004, q: 2.4 }); for (const [n, l] of [[62, 0.085], [69, 0.06]]) slide(ctx, at, mtof(n) * f * 1.05, mtof(n) * f, { dur: 0.45, level: l * hard, attack: 0.01 }, out); break; }
      // The heavier the blow, the lower and longer the steel answers.
      case 'hullHit': { const f = about(1.35 - 0.5 * hard, 0.08), d = 0.25 + 0.65 * hard; boom(ctx, at, 100 * f, 44 * f, 0.3 + 0.5 * hard, 0.3 * hard, close); knock(0, 620 * f, 0.1 + 0.1 * hard, 1.2 * hard, 0.7); iron(0, 168 * f, d, 0.13 * hard); iron(0.03, 241 * f, d * 0.7, 0.07 * hard); if (hard > 0.6) for (let i = 0; i < 3; i++) knock(0.09 + 0.3 * rnd(), 1500, 0.02, 0.4 * hard, 2.5); break; }
      case 'explosion': { const f = about(1, 0.1); for (const [d, hz, l] of [[0, 56, 0.38], [0.2, 42, 0.32], [0.62, 33, 0.24]]) boom(ctx, at + d, hz * 1.5 * f, hz * 0.8 * f, 1.5, l * hard, out); hit(ctx, this.noise, at, { dur: 2.2, level: 0.34 * hard, type: 'lowpass', f: 95 * f, q: 0.9, attack: 0.03 }, out, off()); air(0, 620 * f, 150, 1.2, 0.62 * hard, { attack: 0.008, type: 'lowpass' }); for (let i = 0; i < 4; i++) knock(0.12 + 0.7 * rnd(), 700, 0.05, 0.4 * hard, 1.5, out); break; }
    }
  }
}
