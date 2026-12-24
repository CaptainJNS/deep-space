import { clamp, mix, smooth } from '../core/math';
import { boom, Falling, filter, gain, hit, Orchestra, Pad, pluck } from './instruments';
import { motifOf, vary, VARIATIONS, type Motif, type MotifNote } from './motif';
import { CALM_SPACE, type Kind, type Situation } from './situation';
import { chordOf, THEMES, type Chord, type Drum, type PadName, type Rhythm, type Theme } from './themes';

const mod = (a: number, n: number) => ((a % n) + n) % n;
const PADS: PadName[] = ['organ', 'strings', 'brass', 'cold', 'choir', 'glass', 'sub'];
/** Loudness of a pad at weight 1. */
const PAD_GAIN: Record<PadName, number> = { organ: 0.17, strings: 0.17, brass: 0.22, cold: 0.24, choir: 0.62, glass: 0.10, sub: 0.17 };
const WARP_ARP = [[0, 1, 2, 3, 4, 3, 2, 1], [0, 2, 4, 1, 3, 5, 2, 4], [0, 3, 1, 4, 2, 5, 3, 1]];
/** A theme lives in sections; numbers are the weights of its layers. */
const SECTIONS = [
  { name: 'intro', pads: 0.85, lead: 0.9, arp: 0.35, drums: 0.15, bass: 0.4, bright: 0.8 },
  { name: 'build', pads: 0.95, lead: 0.8, arp: 0.85, drums: 0.7, bass: 0.9, bright: 1 },
  { name: 'peak', pads: 1.12, lead: 1.1, arp: 1, drums: 1, bass: 1, bright: 1.35 },
  { name: 'decline', pads: 0.8, lead: 0.6, arp: 0.4, drums: 0.25, bass: 0.35, bright: 0.75 },
] as const;
type Layer = 'pads' | 'lead' | 'arp' | 'drums' | 'bass' | 'bright';
/** Major and minor triads: stepping stones between keys. */
const TRIADS: Chord[] = Array.from({ length: 24 }, (_, i) => ({ root: i % 12, pcs: (i < 12 ? [0, 4, 7] : [0, 3, 7]).map((x) => (i + x) % 12) }));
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

export interface Trace { at: number; bar: number; what: string; note: number }

/**
 * Plays the score. Sustained layers never stop: only their level and timbre move. Everything takes
 * an explicit time, so the same code runs live and in an offline render.
 */
export class Conductor {
  readonly out: GainNode;
  /** For tests: receives every note that is written. */
  trace: ((e: Trace) => void) | null = null;
  // What is being looked at and since when
  private kind: Kind = 'void'; private seed = 0; private candidate = 'void:0'; private since = 0;
  /** The theme that colours the pads, and the one whose notes are played: it takes over on a bar line. */
  private theme: Theme = THEMES.void; private cur: Theme = THEMES.void; private pending = false;
  private motif: Motif = motifOf(1); private other: Motif = motifOf(2);
  // Smoothed state
  private energy = 0.2; private warp = 0; private danger = 0; private calm = 0; private worm = 0; private near = 1; private disk = 0; private share = 0; private z = 0.1; private q = 0.5; private bright = 0.3;
  private pad: Record<PadName, number> = { organ: 0, strings: 0, brass: 0, cold: 0.3, choir: 0, glass: 0, sub: 0.2 };
  private layer: Record<Layer, number> = { pads: 0.9, lead: 0.8, arp: 0.4, drums: 0.2, bass: 0.3, bright: 1 };
  private fx = { wind: 0, fall: 0, echo: 0, sway: 0, swayBars: 2 };
  private s: Situation = CALM_SPACE;
  // Score
  private bpm = 62; private step = 0; private next = -1; private last = -1; private bar = 0;
  private section = 0; private barInSection = 0; private barsLeft = 1;
  private prog: string[] = THEMES.void.progs[0].split(' '); private chordIdx = -1; private key = 2; private bridge: Chord[] = [];
  private chord: Chord = { root: 2, pcs: [2, 5, 9] }; private voices = [50, 57, 62, 65, 69];
  private rhythm: Rhythm = {}; private recent: string[] = []; private variation = 0; private warpArp = 0;
  private phrase: { notes: MotifNote[]; stretch: number; pos: number; mine: boolean } | null = null; private rest = 0;
  // Sound
  private band: Orchestra; private pads: Record<PadName, Pad>; private fall: Falling;
  private notes: GainNode; private lead: GainNode; private leadEcho: GainNode; private arp: GainNode; private drums: GainNode; private bass: GainNode; private soft: GainNode; private pulse: GainNode;
  private air: GainNode; private airTone: BiquadFilterNode; private wind: GainNode; private windTone: BiquadFilterNode[] = [];

  constructor(private ctx: BaseAudioContext, dry: AudioNode, wet: AudioNode, echo: AudioNode, private rnd: () => number = Math.random) {
    this.out = gain(ctx, 1, dry);
    this.out.connect(gain(ctx, 0.55, wet));
    this.pulse = gain(ctx, 1, this.out);
    // Everything that belongs to the theme and not to the pads: fades out when the theme is about to change.
    this.notes = gain(ctx, 1, this.out);
    this.lead = gain(ctx, 1, this.notes); this.leadEcho = gain(ctx, 0.2, echo); this.lead.connect(this.leadEcho); this.lead.connect(gain(ctx, 0.45, wet));
    this.arp = gain(ctx, 1, this.notes); this.arp.connect(gain(ctx, 0.28, echo)); this.arp.connect(gain(ctx, 0.25, wet));
    this.drums = gain(ctx, 1, this.notes); this.drums.connect(gain(ctx, 0.08, echo));
    this.bass = gain(ctx, 1, this.notes);
    this.soft = gain(ctx, 1, this.notes); this.soft.connect(gain(ctx, 0.5, echo)); this.soft.connect(gain(ctx, 0.8, wet));
    const band = this.band = new Orchestra(ctx, rnd, this.drums);
    const organ = ctx.createPeriodicWave(new Float32Array([0, 1, 0.62, 0.42, 0.34, 0.08, 0.2, 0.02, 0.22, 0, 0.05, 0, 0.09, 0, 0, 0, 0.07]), new Float32Array(17));
    // The choir sings through three formants.
    const mouth = gain(ctx, 1); for (const [f, q, l] of [[560, 4, 1], [1020, 7, 0.55], [2600, 9, 0.20]]) { const b = filter(ctx, 'bandpass', f, q, gain(ctx, l, this.out)); mouth.connect(b); }
    this.pads = {
      organ: new Pad(ctx, 5, (o, l) => { o.setPeriodicWave(organ); return { det: l ? 4 : -4, level: 0.5 }; }, 2, 900, this.out),
      strings: new Pad(ctx, 5, (o, l) => { o.type = 'sawtooth'; return { det: l ? 8 : -8, level: 0.42 }; }, 2, 900, this.out),
      brass: new Pad(ctx, 2, (o, l) => { o.type = 'sawtooth'; return { det: l ? 5 : -5, level: 0.5 }; }, 2, 180, this.out),
      cold: new Pad(ctx, 4, (o, l) => { o.type = l ? 'triangle' : 'sawtooth'; return { det: l ? 6 : -11, level: l ? 0.5 : 0.22 }; }, 2, 1200, this.pulse),
      choir: new Pad(ctx, 4, (o, l) => { o.type = 'sawtooth'; return { det: l ? 12 : -10, level: 0.45 }; }, 2, 3000, mouth),
      glass: new Pad(ctx, 4, (o, l) => { o.type = 'sine'; return { det: l ? 1204 : 0, level: l ? 0.3 : 0.7 }; }, 2, 6000, this.out),
      sub: new Pad(ctx, 1, (o) => { o.type = 'sine'; return { det: 0, level: 1 }; }, 1, 200, this.out),
    };
    this.fall = new Falling(ctx, this.out);
    const loop = (to: AudioNode, offset: number) => { const n = ctx.createBufferSource(); n.buffer = band.noise; n.loop = true; n.connect(to); n.start(0, offset); };
    this.air = gain(ctx, 0, this.out); this.airTone = filter(ctx, 'bandpass', 700, 0.8, this.air); loop(this.airTone, 0);
    // Hollow wind: two narrow bands that wander around tones of the chord
    this.wind = gain(ctx, 0, this.out); this.windTone = [filter(ctx, 'bandpass', 300, 16, this.wind), filter(ctx, 'bandpass', 520, 20, gain(ctx, 0.7, this.wind))]; this.windTone.forEach((f, i) => loop(f, 0.7 + i));
    // Slow breathing of the pads and the singers
    const lfo = (f: number, depth: number, ...to: AudioParam[]) => { const o = ctx.createOscillator(), g = gain(ctx, depth); o.frequency.value = f; o.connect(g); to.forEach((p) => g.connect(p)); o.start(); };
    lfo(0.07, 220, this.pads.cold.tone.frequency, this.pads.strings.tone.frequency); lfo(0.043, 60, this.airTone.frequency);
    this.chooseSection(true); this.setVoices(0, 0.01);
  }

  /** Call often. Schedules everything up to `now + ahead`. */
  update(now: number, s: Situation = CALM_SPACE, ahead = 0.2) {
    const dt = this.last < 0 ? 0.05 : Math.min(1.2, now - this.last);
    if (this.last >= 0 && dt < 0.03) { this.schedule(now, ahead); return; }
    this.last = now; this.s = s;
    // A glance shorter than two seconds changes nothing.
    const id = `${s.kind}:${s.seed}`;
    if (id !== this.candidate) { this.candidate = id; this.since = now; }
    if (id !== `${this.kind}:${this.seed}` && now - this.since >= (s.warp > 0.5 ? 5 : 2)) {
      this.kind = s.kind; this.seed = s.seed; this.theme = THEMES[s.kind]; this.motif = motifOf(s.kind === 'void' ? Math.floor(this.rnd() * 1e9) : s.seed);
      this.pending = true; this.notes.gain.setTargetAtTime(0, now, 0.45);
    }
    if (s.second !== 'void') this.other = motifOf(s.secondSeed);

    const T = this.theme, V = THEMES.void, empty = this.kind === 'void', seen = id === `${this.kind}:${this.seed}`, orbit = clamp(s.orbit / 45);
    const ease = (cur: number, to: number, tc: number) => cur + (to - cur) * (1 - Math.exp(-dt / tc));
    this.warp = ease(this.warp, s.warp, 2.4); this.danger = ease(this.danger, s.danger, 1.2); this.worm = ease(this.worm, s.wormhole, 0.9); this.calm = ease(this.calm, orbit, 7); this.disk = ease(this.disk, s.disk, 1.5);
    this.near = ease(this.near, empty ? 1 : seen ? s.near : this.near, 1.8); this.share = ease(this.share, seen ? s.share : 0, 2.5);
    // From afar only a hint of the theme is mixed into empty space.
    const hint = empty ? 1 : 0.3 + 0.7 * smooth(0.05, 0.7, this.near), S = SECTIONS[this.section], S2 = THEMES[s.second];
    const e = clamp(0.2 + 0.34 * this.near * (empty ? 0 : 0.55 + 0.45 * s.size) + 0.14 * s.speed + 0.42 * s.warp + 0.35 * s.danger + 0.4 * s.wormhole + 0.4 * s.disk) * (1 - 0.45 * orbit);
    this.energy = ease(this.energy, e, e > this.energy ? 3 : 6);
    this.z = ease(this.z, clamp(mix(V.z, T.z, hint) + 0.14 * s.warp + 0.2 * s.danger), 3);
    this.q = ease(this.q, clamp(mix(V.q, T.q, hint) + 0.5 * s.warp + 0.4 * s.wormhole), 3);
    this.bright = ease(this.bright, clamp(mix(V.bright, T.bright, hint) * S.bright + 0.25 * s.warp + 0.2 * s.danger + 0.2 * s.disk - 0.1 * orbit), 2.5);
    for (const l of ['pads', 'lead', 'arp', 'drums', 'bass', 'bright'] as Layer[]) this.layer[l] = ease(this.layer[l], S[l], 2);
    this.fx.wind = ease(this.fx.wind, mix(V.wind!, T.wind ?? 0, hint), 2.5); this.fx.fall = ease(this.fx.fall, (T.fall ?? 0) * hint * (1 + this.disk), 2.5); this.fx.echo = ease(this.fx.echo, T.echo ?? 0, 2); this.fx.sway = ease(this.fx.sway, T.sway?.[0] ?? 0, 3); this.fx.swayBars = T.sway?.[1] ?? 2;
    const { energy: E, warp: W, danger: D, calm: K, bright: B } = this, tc = 0.4;
    // Position inside the bar makes the pads swell and sink with the music.
    const phase = ((this.bar % this.fx.swayBars) + this.step / 16) / this.fx.swayBars, sway = 1 - this.fx.sway * (0.5 + 0.5 * Math.cos(phase * Math.PI * 2));
    const extra: Partial<Record<PadName, number>> = { cold: 0.35 * W + 0.4 * this.worm + 0.15 * this.q, strings: 0.35 * W * this.z + 0.18 * K, choir: 0.15 * K * this.z, brass: 0.5 * D + 0.35 * this.disk, sub: 0.35 * W + 0.4 * D + 0.7 * this.disk, organ: 0.2 * D * this.z };
    for (const p of PADS) {
      const own = mix(V.pads[p] ?? 0, T.pads[p] ?? 0, hint), to = own * (1 - 0.25 * this.share) + (S2.pads[p] ?? 0) * 0.38 * this.share + (extra[p] ?? 0);
      this.pad[p] = ease(this.pad[p], to, 2.2);
      const swing = p === 'sub' ? 1 - (1 - sway) * 0.4 : sway;
      this.pads[p].level(PAD_GAIN[p] * this.pad[p] * this.layer.pads * swing * (0.62 + 0.55 * E), now, tc);
    }
    this.pads.organ.bright(320 + 2900 * B * (0.5 + 0.7 * E) * sway, now, tc); this.pads.strings.bright(420 + 3000 * B * (0.45 + 0.7 * E), now, tc);
    this.pads.brass.bright(110 + 900 * B * (0.4 + 0.8 * E) * (0.4 + 0.6 * sway) + 260 * D, now, tc); this.pads.cold.bright(420 + 2300 * B * (0.35 + E) + 700 * W, now, tc);
    this.pads.choir.bright(1300 + 3200 * B, now, tc);
    this.air.gain.setTargetAtTime(0.006 + 0.014 * this.q + 0.05 * W + 0.05 * this.worm, now, tc); this.airTone.frequency.setTargetAtTime(420 + 1500 * W + 900 * this.worm + 300 * this.q, now, 1);
    this.wind.gain.setTargetAtTime(1.5 * this.fx.wind * (0.65 + 0.35 * Math.sin(now * 0.37) * Math.sin(now * 0.23 + 1)), now, 0.6);
    this.fall.out.gain.setTargetAtTime(0.20 * this.fx.fall, now, tc); this.fall.update(now, dt);
    this.leadEcho.gain.setTargetAtTime(0.18 + 0.8 * this.fx.echo, now, tc);
    this.schedule(now, ahead);
  }

  private schedule(now: number, ahead: number) {
    if (this.next < 0) this.next = now + 0.1;
    // After a long pause of the tab continue from the present moment.
    if (this.next < now - 0.3) this.next = now + 0.05;
    while (this.next < now + ahead) {
      const flash = this.s.flash;
      // Halves of a bar are bar lines too when a theme is waiting.
      if (this.pending && (this.step === 0 || this.step === 8)) {
        this.step = 0;
        if (this.theme.sync && flash) { this.bpm = 120 / flash.period; this.next += mod(flash.at - this.next, flash.period); }
        this.adopt(this.next);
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
      const target = T.bpm + 22 * this.warp + 8 * this.danger - 6 * this.calm + 12 * this.worm + 8 * this.disk;
      this.bpm += (target - this.bpm) * 0.045; // the tempo glides
      this.next += 15 / this.bpm;
    }
    if (this.step === 15) { this.bar++; this.barInSection++; }
    this.step = (this.step + 1) % 16;
  }

  // ---- Form ----
  /** The new theme takes over the notes. The harmony gets there through chords with common tones. */
  private adopt(at: number) {
    this.pending = false; this.cur = this.theme; this.section = 0; this.phrase = null; this.rest = 0;
    // The first intro is half as long: the player has already come close.
    this.barInSection = Math.floor(this.cur.bars / 2);
    this.chooseSection(true);
    this.notes.gain.setTargetAtTime(1, at, 0.35);
  }
  private chooseSection(home: boolean) {
    const T = this.cur, options: { id: string; p: number; r: number; v: number }[] = [], last = this.recent[this.recent.length - 1]?.split('.');
    T.progs.forEach((_, p) => T.rhythms.forEach((_r, r) => { for (let v = 0; v < VARIATIONS; v++) options.push({ id: `${p}.${r}.${v}`, p, r, v }); }));
    // Nothing that was played lately, and both harmony and rhythm move on.
    const fresh = options.filter((o) => !this.recent.includes(o.id) && (!last || (String(o.p) !== last[0] && String(o.r) !== last[1])));
    // The first section after meeting an object is always the same one.
    const pick = home ? options[this.motif.key % T.progs.length * T.rhythms.length * VARIATIONS + (this.seed % T.rhythms.length) * VARIATIONS] : fresh[Math.floor(this.rnd() * fresh.length)] ?? options[0];
    this.recent.push(pick.id); if (this.recent.length > 8) this.recent.shift();
    this.rhythm = T.rhythms[pick.r]; this.variation = pick.v; this.prog = T.progs[pick.p].split(' '); this.warpArp = Math.floor(this.rnd() * WARP_ARP.length);
    const away = !home && (this.section === 1 || this.section === 3) && this.rnd() < 0.45;
    const key = away ? (this.motif.key + (this.rnd() < 0.5 ? 5 : 7)) % 12 : this.motif.key;
    this.chordIdx = -1; this.barsLeft = 0; this.key = key; this.bridge = bridge(this.chord, chordOf(this.prog[0], key));
  }
  private harmony(at: number) {
    const T = this.cur;
    if (this.bridge.length) { this.chord = this.bridge.shift()!; this.note('bridge', this.chord.root, at); this.setVoices(at, 0.22); return; }
    if (this.step !== 0 && this.chordIdx >= 0) return;
    if (--this.barsLeft > 0) return;
    this.chordIdx = (this.chordIdx + 1) % this.prog.length; this.barsLeft = T.hold + (this.calm > 0.5 ? 1 : 0);
    this.chord = chordOf(this.prog[this.chordIdx], this.key); this.note('chord', this.chord.root, at); this.setVoices(at, 0.2 + 0.1 * T.hold + 0.25 * this.calm);
    const heavy = (T.hits ?? 0) * smooth(0.35, 0.8, this.near) * (1 - 0.5 * this.calm);
    if (heavy > 0.05) { this.drum('taiko', at, 1.0 * heavy, 0); this.drum('crack', at, 0.45 * heavy, 0); boom(this.ctx, at, 72, 30, 2.6, 0.34 * heavy, this.drums); }
  }

  // ---- Notes ----
  private note(what: string, note: number, at: number) { this.trace?.({ at, bar: this.bar, what, note }); }
  private drum(d: Drum, at: number, level: number, pan: number) { this.note(d, 0, at); this.band.drum(d, at, level, pan, this.drums); }
  /** Turns a degree of the scale into a pitch that does not rub against the chord. */
  private pitch(deg: number, oct: number, key: number, T: Theme, long: boolean) {
    const n = T.scale.length; let p = 55 + mod(key - 7, 12) + 12 * oct + T.scale[mod(deg, n)] + 12 * Math.floor(deg / n);
    if (long && !this.chord.pcs.includes(mod(p, 12))) { if (this.chord.pcs.includes(mod(p - 1, 12))) p--; else if (this.chord.pcs.includes(mod(p + 1, 12))) p++; }
    while (p > 91) p -= 12;
    return p;
  }
  /** One sixteenth note. */
  private playStep(at: number) {
    const { ctx, step, energy: E, calm: K, warp: W, danger: D, rnd, cur: T, band, near, layer } = this, len = 15 / this.bpm;
    const empty = T === THEMES.void, sharp = this.cur !== this.theme;
    if (step === 0 && !sharp && this.barInSection >= T.bars && !this.bridge.length) {
      this.barInSection = 0; this.section = (this.section + 1) % SECTIONS.length; this.chooseSection(false);
    }
    if (step === 0 || (step === 8 && this.bridge.length) || (step === 8 && this.chordIdx < 0)) this.harmony(at);
    // How much of the theme is heard at this distance: first the melody, then the figures, then the drums.
    const far = (from: number, to: number, what: Theme['sig']) => (empty ? 1 : T.sig === what ? smooth(0.05, 0.4, near) : smooth(from, to, near));
    const sig = (w: Theme['sig'], v: number) => (T.sig === w ? Math.max(v, 0.9) : v);
    const dyn = 0.6 + 0.6 * E, aL = far(0.25, 0.6, 'arp') * sig('arp', layer.arp) * (1 - 0.35 * K) * dyn, dL = far(0.4, 0.75, 'drums') * sig('drums', layer.drums) * (1 - (T.sig === 'drums' ? 0.5 : 0.85) * K) * dyn, lL = far(0.1, 0.4, 'lead') * sig('lead', layer.lead) * (1 - 0.15 * K) * dyn;
    const tones = [...this.voices].sort((a, b) => a - b), human = T.sync ? 0 : rnd() * 0.007, accent = step % 8 === 0 ? 1 : step % 4 === 0 ? 0.88 : 0.72;

    // Figure
    const a = this.rhythm.arp;
    if (a && T.arp && a[step] !== '.' && aL > 0.03 && rnd() < 0.965) {
      const i = Number(a[step]), n = tones[i % 5] + 12 * Math.floor(i / 5) + 12 * (T.arpOct ?? 0);
      let gap = 1; while (gap < 16 && a[(step + gap) % 16] === '.') gap++;
      this.note(T.arp, n, at); band.play(T.arp, n, at + human, { dur: gap * len * 0.95, level: aL * (T.arpLevel ?? 1) * accent * (0.85 + rnd() * 0.3), pan: Math.sin(i * 1.7 + 0.4) * 0.55 }, this.arp);
    }
    // Bass
    const b = this.rhythm.bass?.[step], root = 24 + this.chord.root + (this.chord.root < 4 ? 12 : 0), bL = far(0.3, 0.65, 'arp') * layer.bass * (1 - 0.6 * K) * dyn;
    if (b && b !== '.' && bL > 0.03) {
      const v = b === 'x' ? 1 : b === 'o' ? 0.7 : 0.4, cold = T.q > 0.5; this.note('bass', root, at);
      pluck(ctx, root + (cold ? 0 : 12), at + human, { type: cold ? 'sawtooth' : 'triangle', dur: cold ? len * 1.6 : 1.3, level: (cold ? 0.17 : 0.13) * v * bL, cut: cold ? 180 + 500 * E : 320, sweep: 2.6, q: cold ? 3 : 0.8, attack: 0.01 }, this.bass);
      if (cold && step % 4 === 0) this.duck(at, 0.3);
    }
    // Percussion with small accidents, so that no bar is a copy
    if (dL > 0.03 && this.rhythm.drums) for (const d in this.rhythm.drums) {
      const c = this.rhythm.drums[d as Drum]![step], beat = T.sync && step % 8 === 0;
      if (c === '.') { if (!T.sync && layer.drums > 0.6 && rnd() < 0.012) this.drum(d as Drum, at, 0.22 * dL, rnd() - 0.5); continue; }
      if (!beat && rnd() < 0.05) continue;
      this.drum(d as Drum, at + human, (c === 'x' ? 1 : c === 'o' ? 0.62 : 0.34) * dL * (0.88 + rnd() * 0.24), d === 'kick' || d === 'taiko' || beat ? 0 : (d.length % 3 - 1) * 0.35 + (rnd() - 0.5) * 0.3);
    }
    this.melody(at + human, len, lL);

    // Colours of the theme
    const hint = empty ? 1 : smooth(0.1, 0.5, near);
    if (T.swell && step === 0 && this.barInSection % 2 === 1 && !sharp) { this.note('swell', tones[0], at); band.swell([tones[0] - 12, tones[1], tones[2]], at, len * 16, 0.17 * T.swell * hint, this.soft); }
    else if (step === 0 && this.section === 1 && this.barInSection === T.bars - 1 && T.z > 0.5 && !sharp) band.swell([tones[0], tones[2]], at, len * 16, 0.10 * hint * layer.pads, this.soft);
    if (T.grain) for (let i = 0; i < 3; i++) if (rnd() < 0.62 * T.grain) band.grain(tones[Math.floor(rnd() * 5)] + 12 * Math.floor(rnd() * 4), at + rnd() * len * 2, 0.12 + rnd() * 0.5, (0.010 + 0.022 * rnd()) * hint * T.grain, rnd() * 1.8 - 0.9, this.soft);
    if (T.shimmer && rnd() < 0.5 * T.shimmer) for (let i = 0; i < 2; i++) band.grain(tones[Math.floor(rnd() * 5)] + 36, at + rnd() * len, 0.05 + rnd() * 0.12, 0.018 * hint * (0.4 + rnd()), rnd() * 1.8 - 0.9, this.soft);
    const glitch = clamp((T.glitch ?? 0) * hint + 0.4 * W + 0.5 * this.worm);
    if (rnd() < 0.16 * glitch) hit(ctx, band.noise, at + (rnd() < 0.3 ? len / 2 : 0), { dur: 0.02 + rnd() * 0.05, level: 0.05 * glitch * (0.5 + E), type: 'bandpass', f: 1800 + rnd() * 6500, q: 5, attack: 0.002, pan: rnd() * 1.6 - 0.8 }, this.arp, rnd() * 2);

    // What the flight adds on top of any theme: arpeggio and pulsing bass of warp, drums of danger, the storm of a disk
    const w = clamp(W * 1.1 - 0.08 + 0.5 * this.worm + 0.18 * (empty ? this.s.speed : 0));
    if (w > 0.05) {
      const i = WARP_ARP[this.warpArp][step % 8], n = tones[i % 5] + 12 * (1 + Math.floor(i / 5));
      if (!(w < 0.45 && step % 2) && rnd() < 0.94) band.play('saw', n, at, { dur: 0.2, level: 0.62 * w * accent, pan: Math.sin(step * 0.8) * 0.6 }, this.arp);
      if (step % 2 === 0) { pluck(ctx, root, at, { type: 'sawtooth', dur: len * 1.5, level: 0.16 * w * (step % 4 ? 0.75 : 1), cut: 150 + 420 * E, sweep: 3, q: 3, attack: 0.008 }, this.bass); if (step % 4 === 0) this.duck(at, 0.4 * w); }
    }
    if (D > 0.3 && step % 8 === 0) boom(ctx, at, 70, 33, 2, 0.25 * D * (step ? 0.6 : 1), this.out);
    if (this.disk > 0.05 && [0, 3, 6, 8, 11, 14].includes(step) && rnd() < 0.35 + 0.6 * this.disk) boom(ctx, at, 88, 34, 1.4, (0.12 + 0.26 * this.disk) * (step % 8 ? 0.6 : 1), this.out);
  }
  private duck(at: number, depth: number) { const g = this.pulse.gain; g.setTargetAtTime(1 - depth, at, 0.012); g.setTargetAtTime(1, at + 0.07, 0.11); }
  /** The motif of the object, its variations and answers of a second object nearby. */
  private melody(at: number, len: number, level: number) {
    const { cur: T, rnd } = this;
    if (!this.phrase) {
      if (this.step % 8 !== 0 || this.bridge.length || this.cur !== this.theme) return;
      if (this.rest > 0) {
        this.rest--;
        // The neighbour answers in the pause.
        if (this.rest === 0 && this.share > 0.25 && this.step === 0 && rnd() < 0.7) this.phrase = { notes: vary(this.other.notes, 5), stretch: 1, pos: 0, mine: false };
        if (!this.phrase) return;
      } else {
        const v = this.section === 0 ? 0 : this.section === 3 ? 5 : rnd() < 0.4 ? 0 : (this.variation + Math.floor(rnd() * 3)) % VARIATIONS;
        this.phrase = { notes: vary(this.motif.notes, v), stretch: T.stretch, pos: 0, mine: true };
      }
    }
    const p = this.phrase, V = p.mine ? T : THEMES[this.s.second], lv = p.mine ? level : 0.5 * this.share * level;
    for (const n of p.notes) if (n.at * p.stretch === p.pos && lv > 0.03) {
      const note = this.pitch(n.deg, V.leadOct, this.key, T, n.len * p.stretch >= 4);
      this.note(V.lead, note, at);
      this.band.play(V.lead, note, at, { dur: n.len * p.stretch * len * 0.94, level: lv * V.leadLevel * (0.9 + rnd() * 0.2), pan: p.mine ? 0 : 0.5 }, this.lead);
      // At the peak a second voice doubles the melody below.
      if (p.mine && this.section === 2 && T.z > 0.5 && T.stretch < 4) this.band.play(T.lead, this.pitch(n.deg - 2, T.leadOct, this.key, T, true), at + 0.01, { dur: n.len * p.stretch * len * 0.9, level: lv * T.leadLevel * 0.45, pan: -0.35 }, this.lead);
    }
    const end = Math.max(...p.notes.map((n) => n.at + Math.min(n.len, 8))) * p.stretch;
    if (++p.pos >= Math.ceil(end / 8) * 8) {
      this.phrase = null;
      // Rests are counted in halves of a bar.
      this.rest = p.mine ? Math.round([4, 3, 1, 5][this.section] * (T === THEMES.void ? 3 : T.echo ? 1.6 : 1) * (0.7 + rnd() * 0.7)) : 2;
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
    const low = 24 + root + (root < 4 ? 12 : 0), v = this.voices, P = this.pads;
    P.organ.chord(v, at, glide * 0.6); P.strings.chord(v.map((x) => x + 12), at, glide);
    P.cold.chord([v[1], v[2], v[3] + 12, v[4] + 12], at, glide * 0.8); P.choir.chord([v[0], v[1], v[2], v[4]], at, glide * 0.7); P.glass.chord([v[1] + 24, v[2] + 24, v[3] + 24, v[4] + 24], at, glide);
    P.brass.chord([low + 12, low + 19], at, glide * 0.5); P.sub.chord([low], at, glide * 0.5);
    this.windTone.forEach((f, i) => f.frequency.setTargetAtTime(440 * 2 ** ((v[i + 1] - 69) / 12), at, 1.2 + i));
  }
  /** For tests and diagnostics. */
  get info() { return { kind: this.kind, z: this.z, q: this.q, energy: this.energy, bpm: this.bpm, key: this.key, chord: this.chord.pcs, step: this.step, bar: this.bar, section: SECTIONS[this.section].name, combo: this.recent[this.recent.length - 1], near: this.near }; }
}
