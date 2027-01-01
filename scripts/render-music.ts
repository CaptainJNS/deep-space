// The page side of render-music.mjs: plays the music of the game itself, without the game, and measures it.
// The measure of loudness and balance is the one of `_engine/game.ts` in deep-space-audio-samples, which gave GAIN so far.
import { buildMix } from '../src/audio/audio';
import { loadSamples, SAMPLE_RATE } from '../src/audio/bank';
import { signatureOf } from '../src/audio/motif';
import type { Bank } from '../src/audio/sampler';
import { CALM_SPACE, type Kind, type Situation } from '../src/audio/situation';
import { THEMES } from '../src/audio/themes';
import { Rng } from '../src/core/rng';

/** Typical size of each kind as situation() in game.ts computes it from the radius. */
const SIZE: Record<string, number> = { void: 0, sunlike: 0.61, redDwarf: 0.5, redGiant: 0.86, supergiant: 1, blueStar: 0.74, whiteDwarf: 0.25, neutron: 0, pulsar: 0, blackHole: 0.8, superHole: 0.9, quasar: 1, earthlike: 0.24, ocean: 0.26, ice: 0.2, lava: 0.22, desert: 0.2, gasGiant: 0.43, iceGiant: 0.35, rocky: 0.17, moon: 0.1, belt: 0.6, comet: 0, nebula: 1, planetaryNebula: 1, remnant: 1, cluster: 1, globular: 1, galaxy: 1, dyson: 0.9, swarm: 0.9, ringworld: 0.9, engine: 0.7, station: 0.2, gate: 0.2, wormhole: 0.3 };
/** Loudness at the peak next to the object, LUFS. Vast things are a little louder, small quiet ones a little softer; empty space stays behind. */
const LOUD: Partial<Record<Kind, number>> = { void: -19.5, galaxy: -15.6, blackHole: -15.6, superHole: -15.6, quasar: -15.6, supergiant: -15.7, moon: -16.7, rocky: -16.5, redDwarf: -16.5, station: -16.5,
  // Works of the builders that nobody uses are meant to sound far away: the loudness they had before the recordings.
  dysonRuin: -23.4, swarmRuin: -23.5, ringworldRuin: -24.4, engineRuin: -23.5, stationRuin: -26.7, gateRuin: -24.9,
  dysonFrame: -19.8, swarmFrame: -21.1, ringworldFrame: -20.1, engineFrame: -19.5, stationFrame: -20.7, gateFrame: -20.8 };
/** How far the melody stands above everything else, dB: orchestral, synthetic and quiet themes. */
const range = (t: { z: number; q: number }) => (t.q >= 0.8 ? [1, 4] : t.z >= 0.65 ? [2, 5] : [4, 9]);

const takes = (Object.keys(THEMES) as Kind[]).flatMap((k) => THEMES[k].map((_, i) => ({ kind: k, take: i, of: THEMES[k].length })));
/** An object that opens with this theme in the home key. */
function seedOf(k: Kind, take: number) { for (let s = 1; ; s++) { const g = signatureOf(THEMES[k], s); if (g.take === take && g.shifts[take] === 0) return s; } }

let recordings: Promise<Bank> | null = null;
/** Decoded once and shared by all renders. */
const bank = () => (recordings ??= (async () => { const b: Bank = {}; await loadSamples(new OfflineAudioContext(1, 1, SAMPLE_RATE), b); return b; })());

type Stem = 'all' | 'lead' | 'rest';
interface Options { seconds?: number; rate?: number; stem?: Stem; section?: number; rng?: number; limiter?: boolean; samples?: boolean; /** Instruments left to the synthesizers. */ without?: string[] }

/** Next to a typical object, from the start of a section (2 is the peak). */
async function play(kind: Kind, take: number, o: Options = {}) {
  const { seconds = 30, rate = 44100, stem = 'all', section = 2, rng = 1, limiter = true, samples = true } = o, r = new Rng(rng), ctx = new OfflineAudioContext(2, rate * seconds, rate), mix = buildMix(ctx, () => r.f()), c = mix.conductor as any;
  if (samples) Object.assign(c.samples.bank, await bank());
  for (const name of o.without ?? []) delete c.samples.bank[name];
  if (!limiter) { mix.master.disconnect(); mix.master.connect(ctx.destination); }
  const empty = kind === 'void', s: Situation = { ...CALM_SPACE, kind, seed: empty ? 0 : seedOf(kind, take), size: SIZE[kind] ?? 0.6, near: empty ? 0 : 1, speed: 0.1, flash: kind === 'pulsar' ? { period: 1.5, at: 0.3 } : null };
  if (empty) while (c.sign.shifts[take] !== 0) c.sign = signatureOf(THEMES.void, Math.floor(r.f() * 1e9));
  const sign = c.sign; c.rehearse(s, section, take); if (empty) { c.sign = sign; c.shift = 0; }
  if (stem === 'rest') { const p = c.band.play.bind(c.band); c.band.play = (v: string, n: number, at: number, q: object, to: unknown) => p(v, n, at, to === c.lead ? { ...q, level: 1e-6 } : q, to); }
  if (stem === 'lead') { for (const n of ['arp', 'drums', 'bass', 'soft', 'air', 'wind', 'pulse']) c[n].disconnect(); for (const x of [...Object.values(c.pads), c.fall] as any[]) { x.out.disconnect(); x.heldOut?.disconnect(); x.sleeper.out = { gain: { setTargetAtTime() {} }, connect() {}, disconnect() {} }; } }
  let failure: unknown = null;
  for (let t = 0; t < seconds; t++) void ctx.suspend(t).then(() => { try { for (let u = 0; u < 1; u += 0.1) mix.conductor.update(t + u + 1e-4, s, 0.25); } catch (x) { failure = x; } void ctx.resume(); });
  const b = await ctx.startRendering(); if (failure) throw failure; return b;
}

type Filter = [number, number, number, number, number];
/** Integrated loudness (ITU-R BS.1770) of two channels. */
function lufs(ch: Float32Array[], fs: number) {
  const pass = (x: ArrayLike<number>, [b0, b1, b2, a1, a2]: Filter) => { const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; };
  const K = Math.tan(Math.PI * 1681.974450955533 / fs), Q = 0.7071752369554196, V = 10 ** (3.999843853973347 / 20), W = V ** 0.4996667741545416, a = 1 + K / Q + K * K, shelf: Filter = [(V + W * K / Q + K * K) / a, 2 * (K * K - V) / a, (V - W * K / Q + K * K) / a, 2 * (K * K - 1) / a, (1 - K / Q + K * K) / a];
  const J = Math.tan(Math.PI * 38.13547087602444 / fs), P = 0.5003270373238773, c = 1 + J / P + J * J, high: Filter = [1, -2, 1, 2 * (J * J - 1) / c, (1 - J / P + J * J) / c];
  const k = ch.map((x) => pass(pass(x, shelf), high)), hop = Math.floor(fs * 0.1), sub: number[] = [], blocks: number[] = [];
  for (let i = 0; i + hop <= k[0].length; i += hop) { let e = 0; for (const x of k) for (let j = i; j < i + hop; j++) e += x[j] * x[j]; sub.push(e / hop); }
  for (let i = 3; i < sub.length; i++) blocks.push((sub[i] + sub[i - 1] + sub[i - 2] + sub[i - 3]) / 4);
  const L = (e: number) => -0.691 + 10 * Math.log10(e || 1e-20), mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / (v.length || 1), loud = blocks.filter((e) => L(e) > -70), gate = L(mean(loud)) - 10;
  return L(mean(loud.filter((e) => L(e) > gate)));
}
/** Balance: mean of the louder blocks after a high-pass. */
function level(ch: Float32Array[], fs: number) {
  const [L, R] = ch, k = Math.exp(-2 * Math.PI * 156 / fs), w = Math.floor(fs * 0.4), bl: number[] = []; let hp = 0, p = 0;
  for (let i = 0; i + w <= L.length; i += w) { let e = 0; for (let j = i; j < i + w; j++) { const x = (L[j] + R[j]) / 2; hp = k * (hp + x - p); p = x; e += hp * hp; } bl.push(e / w); }
  const m = Math.max(...bl), g = bl.filter((x) => x > m * 0.1); return 10 * Math.log10(g.reduce((s, x) => s + x, 0) / g.length);
}
/** Makeup gain of the browser's compressor with the settings of buildMix, dB. */
const MAKEUP = 3.07;
/** Corrections [theme, melody] that bring a theme to its loudness and the melody into its range: the mean of two performances evens out the small accidents.
 *  Only the first pass of the peak counts, where every theme sings its whole melody: pauses would make sparse themes look quiet. */
async function calibrate(kind: Kind, take: number, samples = true) {
  const T = THEMES[kind][take], cut = (b: AudioBuffer) => [0, 1].map((c) => b.getChannelData(c).subarray(b.sampleRate)), pass = (960 * T.stretch) / T.bpm, o = { seconds: Math.round(pass < 11 ? 2 * pass : pass), limiter: false, samples };
  let now = 0, was = 0;
  for (const rng of [1, 2]) now += (level(cut(await play(kind, take, { ...o, rate: 24000, rng, stem: 'lead' })), 24000) - level(cut(await play(kind, take, { ...o, rate: 24000, rng, stem: 'rest' })), 24000)) / 2;
  const [lo, hi] = range(T), to = Math.min(hi - 2, Math.max(lo + 0.3, now)); T.voice *= 10 ** ((to - now) / 20);
  // Loudness depends on the sample rate through the reverb, so it is measured at the one of real devices. The limiter hardly works at this level and is left out.
  for (const rng of [1, 2]) was += (lufs(cut(await play(kind, take, { ...o, rng })), 44100) + MAKEUP) / 2;
  T.gain *= 10 ** (((LOUD[kind] ?? -16) - was) / 20);
  return { gain: Number(T.gain.toPrecision(3)), voice: Number(T.voice.toPrecision(3)), was: Number(was.toFixed(1)), balance: Number(now.toFixed(1)) };
}

/** One part alone, by synthesizer and by recordings: how much louder the recordings must be to match, as a factor. */
async function match() {
  const chord = (name: string, notes: number[], cut: number) => (c: any) => { const p = c.pads[name]; p.chord(notes, 0, 0.01); p.level(0.15, 0, 0.05); p.bright(cut, 0, 0.05); };
  const line = (v: string, notes: number[], dur: number, role: object = {}) => (c: any) => notes.forEach((n, i) => c.band.play(v, n, 0.1 + i * dur, { dur: dur * 0.94, level: 0.6, tone: 0.8, ...role }, c.lead));
  const strokes = (d: string) => (c: any) => { for (let i = 0; i < 3; i++) c.band.drum(d, 0.1 + i * 1.2, 0.6, 0, c.drums); };
  // A theme whose bass is the soft triangle alone
  const soft = Object.values(THEMES).flat().find((t) => !t.verse && t.q <= 0.5)!;
  const parts: Record<string, (c: any) => void> = {
    violin: line('violin', [69, 72, 76, 79], 1), cello: line('cello', [50, 55, 60, 64], 1), horn: line('horn', [50, 57, 62, 65], 1), short: line('short', [50, 57, 62, 69, 74, 50, 57, 62, 69, 74, 50, 57], 0.25),
    solo: line('violin', [69, 72, 76, 79], 1, { solo: true }), trumpet: line('horn', [65, 69, 72, 77], 1, { fanfare: true }), organ: line('organ', [62, 67, 71, 74], 1),
    piano: line('piano', [60, 64, 67, 72], 1), harp: line('harp', [50, 57, 62, 65, 69, 74, 50, 57], 0.4), bell: line('bell', [60, 64, 67, 72], 1),
    organPad: chord('organ', [50, 57, 62, 65, 69], 2500), taiko: strokes('taiko'), crash: strokes('crash'), far: strokes('far'),
    timpani: (c) => { for (let i = 0; i < 4; i++) c.band.drum('timpani', 0.1 + i, 0.6, 0, c.drums); },
    strings: chord('strings', [62, 65, 69, 74, 77], 3000), brass: chord('brass', [38, 45, 50], 1200),
    braam: (c) => c.band.braam(38, 0.1, 2.5, 0.3, c.drums),
    bass: (c) => { for (let i = 0; i < 4; i++) c.low(soft, 'x', 38, 0.1 + i, 0.25, 1); },
  };
  const out: Record<string, number> = {};
  for (const [name, part] of Object.entries(parts)) {
    const loud = [];
    for (const samples of [false, true]) {
      const r = new Rng(1), ctx = new OfflineAudioContext(2, 44100 * 4, 44100), mix = buildMix(ctx, () => r.f()), c = mix.conductor as any;
      if (samples) Object.assign(c.samples.bank, await bank());
      mix.master.disconnect(); mix.master.connect(ctx.destination);
      part(c);
      const b = await ctx.startRendering();
      loud.push(lufs([b.getChannelData(0), b.getChannelData(1)], 44100));
    }
    out[name] = Number((10 ** ((loud[0] - loud[1]) / 20)).toFixed(2));
  }
  return out;
}

const b64 = (a: Float32Array) => { const u = new Uint8Array(a.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
/** Interleaved stereo of the final sound. */
async function record(kind: Kind, take: number, o: Options) {
  const b = await play(kind, take, o), L = b.getChannelData(0), R = b.getChannelData(1), out = new Float32Array(L.length * 2);
  for (let i = 0; i < L.length; i++) { out[i * 2] = L[i]; out[i * 2 + 1] = R[i]; }
  return b64(out);
}
/** Loudness of the theme by synthesizer, with recordings, and with one group of recordings left out at a time: which part is too loud. */
async function parts(kind: Kind, take: number) {
  const groups: Record<string, string[] | null> = { synth: null, all: [], strings: ['violins', 'violas', 'cellos'], short: ['violinsShort', 'violasShort', 'cellosShort'], basses: ['basses'], brass: ['horns', 'trombones', 'tuba'], braam: ['trombonesLoud'], timpani: ['timpani'], organ: ['organ'], gong: ['gong'], bassDrum: ['bassDrum'], cymbal: ['cymbal'], percussion: ['gong', 'bassDrum', 'cymbal'] };
  const out: Record<string, number> = {};
  for (const [name, without] of Object.entries(groups)) {
    const b = await play(kind, take, { seconds: 16, limiter: false, samples: !!without, without: without ?? [] });
    out[name] = Number(lufs([0, 1].map((c) => b.getChannelData(c).subarray(b.sampleRate)), 44100).toFixed(1));
  }
  return out;
}
(window as any).harness = { takes, calibrate, match, record, parts };
