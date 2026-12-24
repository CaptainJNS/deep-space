import { Conductor } from './conductor';
import { Effects, type Cue } from './effects';
import { gain, impulse, stereo } from './instruments';
import { CALM_SPACE, type Situation } from './situation';

/** Mixer shared by the live game and the offline test. */
export function buildMix(ctx: BaseAudioContext, rnd: () => number = Math.random) {
  const master = gain(ctx, 0.9), limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -9; limiter.knee.value = 9; limiter.ratio.value = 12; limiter.attack.value = 0.004; limiter.release.value = 0.22;
  master.connect(limiter); limiter.connect(ctx.destination);
  const music = gain(ctx, 1, master), fx = gain(ctx, 1, master);
  // One reverb for everything; each bus has its own send so that volumes stay independent.
  const conv = ctx.createConvolver(); conv.buffer = impulse(ctx, 4.2, 1.6, rnd); conv.connect(gain(ctx, 1.6, master));
  stereo(conv); const wet = stereo(gain(ctx, 1, conv)), wetFx = stereo(gain(ctx, 1, conv));
  const echo = ctx.createDelay(2), fb = gain(ctx, 0.42), tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 2300;
  stereo(echo); stereo(tone); echo.delayTime.value = 0.43; echo.connect(tone); tone.connect(fb); fb.connect(echo); tone.connect(gain(ctx, 0.5, music)); tone.connect(gain(ctx, 0.3, wet));
  return { master, music, fx, wet, wetFx, conductor: new Conductor(ctx, music, wet, echo, rnd), effects: new Effects(ctx, fx, wetFx, rnd) };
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
    this.situation = c && s.flash ? { ...s, flash: { period: s.flash.period, at: c.currentTime + s.flash.at - late } } : s; this.power = power;
    if (this.ctx && this.mix) this.mix.effects.update(this.ctx.currentTime, this.power * this.gate, s.warp * this.gate, s.wormhole * this.gate, rumble * this.gate);
  }
  volumes(music: number, fx: number) { this.vol = { music, fx }; this.apply(0.08); }
  /** The menu keeps the music playing at a lower volume and silences the ship. */
  setMode(playing: boolean) { this.duck = playing ? 1 : 0.45; this.gate = playing ? 1 : 0; this.apply(0.5); }
  private apply(tc: number) {
    if (!this.ctx || !this.mix) return;
    const t = this.ctx.currentTime;
    for (const n of [this.mix.music, this.mix.wet]) n.gain.setTargetAtTime(this.vol.music ** 1.6 * this.duck, t, tc);
    for (const n of [this.mix.fx, this.mix.wetFx]) n.gain.setTargetAtTime(this.vol.fx ** 1.6, t, tc);
  }
  cue(c: Cue, strength = 1) { if (this.ctx && this.mix && this.ctx.state === 'running') this.mix.effects.play(c, undefined, strength); }
}
