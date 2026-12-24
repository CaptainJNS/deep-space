import { describe, expect, it } from 'vitest';
import { bridge, Conductor, type Trace } from '../src/audio/conductor';
import { motifOf } from '../src/audio/motif';
import { CALM_SPACE, type Kind, type Situation } from '../src/audio/situation';
import { chordOf, THEMES } from '../src/audio/themes';
import { len } from '../src/core/math';
import { Rng } from '../src/core/rng';
import { TIME_SCALE } from '../src/core/time';
import { Catalog } from '../src/universe/catalog';
import { BEAM, flashOf } from '../src/universe/shapes';
import { bodyRotation } from '../src/universe/system';
import { qRot } from '../src/core/math';

/** Enough of Web Audio to write the score without sound. */
function silence(): BaseAudioContext {
  const param = () => ({ value: 0, setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ gain: param(), frequency: param(), Q: param(), detune: param(), pan: param(), playbackRate: param(), connect() {}, start() {}, stop() {}, setPeriodicWave() {} });
  return new Proxy({ sampleRate: 100 } as Record<string, unknown>, {
    get: (o, k: string) => k === 'sampleRate' ? 100 : k === 'createBuffer' ? (_c: number, n: number) => ({ getChannelData: () => new Float32Array(n) }) : k === 'createPeriodicWave' ? () => ({}) : k.startsWith?.('create') ? node : o[k],
  }) as unknown as BaseAudioContext;
}
(globalThis as Record<string, unknown>).PeriodicWave ??= class {};
const make = (rng = 1) => {
  const r = new Rng(rng), c = new Conductor(silence(), {} as AudioNode, {} as AudioNode, {} as AudioNode, () => r.f()), ev: Trace[] = [];
  c.trace = (e) => ev.push(e);
  return { c, ev };
};
const near = (kind: Kind, o: Partial<Situation> = {}): Situation => ({ ...CALM_SPACE, kind, seed: 12345, size: 0.6, near: 1, speed: 0.1, ...o });
const kinds = Object.keys(THEMES) as Kind[];

describe('themes', () => {
  it('have at least three progressions and rhythms, and at least five new instruments sound', () => {
    const used = new Set<string>();
    for (const k of kinds) {
      const t = THEMES[k];
      expect(new Set(t.progs).size, k).toBeGreaterThanOrEqual(3); expect(new Set(t.rhythms.map((r) => JSON.stringify(r))).size, k).toBeGreaterThanOrEqual(3);
      for (const p of t.progs) for (const c of p.split(' ')) expect(chordOf(c, 3).pcs.length, `${k} ${c}`).toBeGreaterThan(1);
      for (const r of t.rhythms) for (const line of [r.arp, r.bass, ...Object.values(r.drums ?? {})]) if (line !== undefined) expect(line.length, `${k} ${line}`).toBe(16);
      used.add(t.lead); if (t.arp) used.add(t.arp); if (t.pads.choir) used.add('choir'); if (t.rhythms.some((r) => r.drums)) used.add('percussion');
    }
    for (const i of ['piano', 'choir', 'glass', 'cello', 'percussion', 'box', 'bell', 'horn']) expect(used).toContain(i);
  });
  it('do not repeat sixteen bars in ten minutes', () => {
    for (const k of kinds) {
      const { c, ev } = make(7), s = near(k, k === 'pulsar' ? { flash: { period: 1.5, at: 0.3 } } : {});
      for (let t = 0; t < 600; t += 0.1) c.update(t, k === 'void' ? CALM_SPACE : s);
      const bars: string[] = [];
      for (const e of ev) bars[e.bar] = (bars[e.bar] ?? '') + `${e.what}${e.note} `;
      const seen = new Set<string>();
      for (let i = 0; i + 16 <= bars.length; i++) { const w = Array.from({ length: 16 }, (_, j) => bars[i + j] ?? '').join('|'); expect(seen.has(w), `${k} bar ${i}`).toBe(false); seen.add(w); }
      expect(bars.length, k).toBeGreaterThan(60);
    }
  }, 60000);
  it('go through intro, build, peak and decline without repeating a combination right away', () => {
    const { c } = make(3), s = near('galaxy'), names: string[] = [], combos: string[] = [];
    for (let t = 0; t < 400; t += 0.1) { c.update(t, s); const i = c.info; if (i.kind === 'galaxy' && names[names.length - 1] !== i.section) { names.push(i.section); combos.push(i.combo); } }
    expect(names.slice(1, 5)).toEqual(['build', 'peak', 'decline', 'intro']);
    for (let i = 1; i < combos.length; i++) expect(combos.slice(Math.max(0, i - 6), i)).not.toContain(combos[i]);
  });
});

describe('response to objects', () => {
  it('ignores a glance shorter than two seconds and takes over within eight seconds', () => {
    for (const k of kinds.filter((x) => x !== 'void')) {
      const { c, ev } = make(2);
      for (let t = 0; t < 30; t += 0.06) c.update(t, t > 10 && t < 11.8 ? near(k) : CALM_SPACE);
      expect(c.info.kind).toBe('void');
      const flash = k === 'pulsar' ? { period: 1.5, at: 0.3 } : null; ev.length = 0;
      for (let t = 30; t < 45; t += 0.06) c.update(t, near(k, { flash }));
      const T = THEMES[k], own = ev.filter((e) => e.what === T.lead || e.what === T.arp || T.rhythms.some((r) => r.drums && e.what in r.drums) || e.what === 'swell');
      const first = own.find((e) => e.at > 32);
      expect(first, k).toBeDefined(); expect(first!.at - 30, k).toBeLessThan(9);
    }
  });
  it('knows an object by its seed', () => {
    expect(motifOf(42)).toEqual(motifOf(42));
    const all = new Set(Array.from({ length: 300 }, (_, i) => JSON.stringify(motifOf(i * 7919))));
    expect(all.size).toBeGreaterThan(290);
  });
  it('changes keys through common tones', () => {
    for (const a of kinds) for (const b of kinds) for (let key = 0; key < 12; key++) {
      const from = chordOf(THEMES[a].progs[0].split(' ')[0], 2), to = chordOf(THEMES[b].progs[0].split(' ')[0], key), way = [from, ...bridge(from, to), to];
      for (let i = 1; i < way.length; i++) expect(way[i].pcs.filter((x) => way[i - 1].pcs.includes(x)).length, `${a} ${b} ${key}`).toBeGreaterThanOrEqual(2);
      expect(way.length).toBeLessThanOrEqual(7);
    }
  });
  it('beats in time with the flashes of a pulsar', () => {
    const { c, ev } = make(4), period = 1.5, phase = 0.71;
    // The situation arrives eight times a second, like in the game.
    let s = near('pulsar');
    for (let i = 0, t = 0; t < 60; i++, t += 0.06) { if (i % 2 === 0) s = near('pulsar', { flash: { period, at: t + ((((phase - t) % period) + period) % period) } }); c.update(t, s); }
    const kicks = ev.filter((e) => e.what === 'kick' && e.at > 15).map((e) => e.at), flashes = Array.from({ length: 25 }, (_, i) => 18 * 1 + phase + i * period);
    for (const f of flashes) expect(Math.min(...kicks.map((k) => Math.abs(k - f))), `flash ${f}`).toBeLessThan(0.025);
  });
});

it('predicts the flashes of a real pulsar', () => {
  const cat = new Catalog(), o = cat.resolve('0/r15#0')!, b = o.body!, rel: [number, number, number] = [3e5, 1.4e5, -7e5], n = len(rel);
  const light = (t: number) => { const m = qRot(bodyRotation(b, t), BEAM); return Math.abs((m[0] * rel[0] + m[1] * rel[1] + m[2] * rel[2]) / n); };
  for (const t of [0, 1234.5, 987654]) {
    const f = flashOf(b, rel, t), at = t + f.at * TIME_SCALE;
    expect(f.at).toBeGreaterThanOrEqual(0); expect(f.at).toBeLessThan(f.period);
    for (const d of [-0.5, 0.5]) expect(light(at)).toBeGreaterThanOrEqual(light(at + d));
    expect(light(at + f.period * TIME_SCALE)).toBeGreaterThan(light(at + f.period * TIME_SCALE + 0.5));
  }
});
