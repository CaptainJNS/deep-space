import { loadSamples, SAMPLE_RATE } from './bank';
import { Conductor, type Outcome, type RoomMix } from './conductor';
import { Effects, type Cue } from './effects';
import { gain, impulse, stereo } from './instruments';
import { CALM_SPACE, type Situation } from './situation';

/** Three rooms: a small dry one for steel corridors, the usual hall and an endless dark one. A room that nobody hears is cut off, so that it costs nothing. */
export class Rooms implements RoomMix {
  private list: { send: GainNode; input: AudioNode; level: number; on: boolean; idle: number }[];
  constructor(ctx: BaseAudioContext, input: AudioNode, hall: AudioNode, out: AudioNode, rnd: () => number) {
    const make = (seconds: number, damping: number, level: number) => { const c = ctx.createConvolver(); c.buffer = impulse(ctx, seconds, damping, rnd); stereo(c); c.connect(gain(ctx, level, out)); return c; };
    this.list = [[hall, 1], [make(0.85, 0.7, 2.2), 0], [make(9.5, 2.6, 1.05), 0]].map(([to, level]) => ({ send: stereo(gain(ctx, level as number, to as AudioNode)), input, level: level as number, on: !!level, idle: 0 }));
    input.connect(this.list[0].send);
  }
  set(dry: number, vast: number, now: number) {
    [1 - Math.max(dry, vast), dry, vast].forEach((w, i) => {
      const r = this.list[i], to = w < 0.01 ? 0 : Math.sqrt(w);
      if (to) { r.idle = now; if (!r.on) { r.on = true; r.input.connect(r.send); } } else if (r.on && now - r.idle > 4) { r.on = false; r.input.disconnect(r.send); }
      if (Math.abs(to - r.level) > 0.004) { r.level = to; r.send.gain.setTargetAtTime(to, now, 0.5); }
    });
  }
}

/** Mixer shared by the live game and the offline test. */
export function buildMix(ctx: BaseAudioContext, rnd: () => number = Math.random) {
  const master = gain(ctx, 0.9), limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -9; limiter.knee.value = 9; limiter.ratio.value = 12; limiter.attack.value = 0.004; limiter.release.value = 0.22;
  master.connect(limiter); limiter.connect(ctx.destination);
  // The whole orchestra goes through one warm, slightly driven stage: it glues the layers and thickens the bass. The curve is straight for quiet music.
  const drive = ctx.createWaveShaper(), curve = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = (i / 1024 - 1) * 1.6; curve[i] = (Math.tanh(x + 0.06) - Math.tanh(0.06)) / 1.6; } drive.curve = curve; stereo(drive);
  const body = ctx.createBiquadFilter(), sheen = ctx.createBiquadFilter(); body.type = 'lowshelf'; body.frequency.value = 95; body.gain.value = 2.5; sheen.type = 'highshelf'; sheen.frequency.value = 3600; sheen.gain.value = 5.5; stereo(body); stereo(sheen);
  body.connect(drive); drive.connect(sheen); sheen.connect(master);
  const music = gain(ctx, 1, body), fx = gain(ctx, 1, master);
  // Each bus has its own send so that volumes stay independent. The ship itself always sounds in the hall.
  const conv = ctx.createConvolver(); conv.buffer = impulse(ctx, 5.4, 1.5, rnd); conv.connect(gain(ctx, 1.6, master));
  stereo(conv); const wet = stereo(gain(ctx, 1)), rooms = new Rooms(ctx, wet, conv, master, rnd), wetFx = stereo(gain(ctx, 1, conv));
  const echo = ctx.createDelay(2), fb = gain(ctx, 0.42), tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 2300;
  stereo(echo); stereo(tone); echo.delayTime.value = 0.43; echo.connect(tone); tone.connect(fb); fb.connect(echo); tone.connect(gain(ctx, 0.5, music)); tone.connect(gain(ctx, 0.3, wet));
  return { master, music, fx, wet, wetFx, conductor: new Conductor(ctx, music, wet, echo, rnd, rooms), effects: new Effects(ctx, fx, wetFx, rnd) };
}

export class GameAudio {
  private ctx: AudioContext | null = null;
  private mix: ReturnType<typeof buildMix> | null = null;
  private situation: Situation = CALM_SPACE; private power = 0;
  private vol = { music: 0.8, fx: 0.7 }; private duck = 1; private gate = 0;
  /** Must be called from a click or key press. */
  start() {
    if (!this.ctx) {
      try { this.ctx = new AudioContext({ latencyHint: 'playback' }); } catch { return; }
      this.mix = buildMix(this.ctx);
      // The synthesizers play until the recordings are decoded, and go on playing if they cannot be.
      // Decoded at 32 kHz: the recordings hold little above that, and they take a third less memory.
      void loadSamples(new OfflineAudioContext(1, 1, SAMPLE_RATE), this.mix.conductor.samples.bank);
      this.mix.master.gain.value = 0;
      this.mix.master.gain.setTargetAtTime(0.9, this.ctx.currentTime + 0.05, 1.2);
      this.apply(0.01);
      setInterval(() => this.tick(), 60);
    }
    void this.ctx.resume();
  }
  private tick() {
    const c = this.ctx, m = this.mix;
    if (!c || !m || c.state !== 'running') return;
    // Hidden tabs run timers once a second.
    m.conductor.update(c.currentTime, this.situation, document.hidden ? 1.6 : 0.25);
  }
  setSituation(s: Situation, power: number, rumble = 0) {
    // The flash is given as time left; the score needs the moment on its own clock, minus the delay of the speakers.
    const c = this.ctx, late = c ? c.outputLatency || c.baseLatency || 0 : 0;
    this.situation = c && (s.flash || s.landing) ? { ...s, flash: s.flash && { period: s.flash.period, at: c.currentTime + s.flash.at - late }, landing: s.landing && { ...s.landing, at: c.currentTime + s.landing.at - late } } : s; this.power = power;
    if (this.ctx && this.mix) this.mix.effects.update(this.ctx.currentTime, this.power * this.gate, s.warp * this.gate, s.wormhole * this.gate, rumble * this.gate);
  }
  volumes(music: number, fx: number) { this.vol = { music, fx }; this.apply(0.08); }
  /** The menu keeps the music playing at a lower volume and silences the ship. The start screen has a theme of its own and plays it in full. */
  setMode(playing: boolean, title = false) { this.duck = playing || title ? 1 : 0.45; this.gate = playing ? 1 : 0; this.apply(0.5); }
  private apply(tc: number) {
    if (!this.ctx || !this.mix) return;
    const t = this.ctx.currentTime;
    for (const n of [this.mix.music, this.mix.wet]) n.gain.setTargetAtTime(this.vol.music ** 1.6 * this.duck, t, tc);
    for (const n of [this.mix.fx, this.mix.wetFx]) n.gain.setTargetAtTime(this.vol.fx ** 1.6, t, tc);
  }
  /** How a quest or the founding of a colony ended, told by the music itself. */
  outcome(what: Outcome) { if (this.mix && this.ctx?.state === 'running') this.mix.conductor.flourish(what); }
  cue(c: Cue, strength = 1) { if (this.ctx && this.mix && this.ctx.state === 'running') this.mix.effects.play(c, undefined, strength, this.mix.conductor.voice); }
}
