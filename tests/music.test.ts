import { describe, expect, it } from 'vitest';
import { bridge, Conductor, type Trace } from '../src/audio/conductor';
import { notesOf, PEAK, pitchOf, shiftsOf, signatureOf, TOP, VARIATIONS, vary } from '../src/audio/motif';
import { CALM_SPACE, type Kind, type Situation } from '../src/audio/situation';
import { chordOf, THEMES, type Theme } from '../src/audio/themes';
import { len } from '../src/core/math';
import { Rng } from '../src/core/rng';
import { TIME_SCALE } from '../src/core/time';
import { Catalog } from '../src/universe/catalog';
import { BEAM, flashOf } from '../src/universe/shapes';
import { bodyRotation } from '../src/universe/system';
import { qRot } from '../src/core/math';

/** Enough of Web Audio to write the score without sound. Every number that reaches it must be finite. */
function silence(): BaseAudioContext {
  const ok = (...v: number[]) => { for (const x of v) if (!Number.isFinite(x)) throw new Error('not a finite number: ' + v.join()); };
  const param = () => { let v = 0; return { get value() { return v; }, set value(x: number) { ok(x); v = x; }, setValueAtTime: ok, setTargetAtTime: ok, linearRampToValueAtTime: ok, exponentialRampToValueAtTime(x: number, t: number) { ok(x, t); if (x <= 0) throw new Error('exponential ramp to zero'); } }; };
  const node = () => ({ gain: param(), frequency: param(), Q: param(), detune: param(), pan: param(), delayTime: param(), playbackRate: param(), connect(to: unknown) { return to; }, disconnect() {}, start: ok, stop: ok, setPeriodicWave() {} });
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
const near = (kind: Kind, o: Partial<Situation> = {}): Situation => ({ ...CALM_SPACE, kind, seed: 12345, size: 0.6, near: 1, speed: 0.1, flash: kind === 'pulsar' ? { period: 1.5, at: 0.3 } : null, ...o });
const kinds = Object.keys(THEMES) as Kind[], every = kinds.flatMap((k) => THEMES[k].map((t, i) => ({ k, t, i, name: `${k} ${i + 1}` })));
/** A seed for which this theme opens. */
const seedFor = (k: Kind, take: number) => { for (let s = 1; ; s++) if (signatureOf(THEMES[k], s).take === take) return s; };
const mod = (a: number, n: number) => ((a % n) + n) % n;

describe('themes', () => {
  it('have at least three progressions and rhythms, and the instruments of the chosen samples sound', () => {
    const used = new Set<string>();
    for (const { t, name } of every) {
      expect(new Set(t.progs).size, name).toBeGreaterThanOrEqual(3); expect(new Set(t.rhythms.map((r) => JSON.stringify(r))).size, name).toBeGreaterThanOrEqual(3);
      for (const p of t.progs) { expect(p.split(' ').length, `${name} ${p}`).toBe(4); for (const c of p.split(' ')) expect(chordOf(c, 3).pcs.length, `${name} ${c}`).toBeGreaterThan(1); }
      for (const r of t.rhythms) for (const line of [r.arp, r.bass, ...Object.values(r.drums ?? {})]) if (line !== undefined) expect(line.length, `${name} ${line}`).toBe(16);
      for (const m of [t.melody, t.counter?.melody ?? t.melody]) { expect(m.length, name).toBe(4); for (const b of m) expect(b.split(' ').reduce((s, x) => s + Number(x.split(':')[1]), 0), `${name} ${b}`).toBe(16); }
      expect(t.gain, name).toBeGreaterThan(0);
      used.add(t.lead); if (t.arp) used.add(t.arp); if (t.pads.choir) used.add('choir'); if (t.rhythms.some((r) => r.drums)) used.add('percussion');
    }
    for (const i of ['piano', 'choir', 'glass', 'cello', 'percussion', 'bell', 'horn', 'organ', 'violin', 'pulse', 'hollow', 'grit']) expect(used).toContain(i);
  });
  it('tell the megastructures apart although they share the melody', () => {
    const all = (['dyson', 'swarm', 'ringworld', 'engine', 'station', 'gate'] as Kind[]).map((k) => THEMES[k][0]);
    for (const a of all) for (const b of all) if (a !== b) {
      expect(a.melody).toEqual(b.melody); expect(Math.abs(a.bpm - b.bpm)).toBeGreaterThanOrEqual(4);
      expect(`${a.lead} ${a.arp}`).not.toBe(`${b.lead} ${b.arp}`); expect(a.pads).not.toEqual(b.pads); expect(a.progs).not.toEqual(b.progs);
      for (const r of a.rhythms) expect(b.rhythms).not.toContainEqual(r);
    }
  });
  it('leave ruins and unfinished structures only a shadow of the theme of their type', () => {
    const phrases = (m: string[]) => m.map((b) => b.split(' ').filter((x) => x[0] !== 'r'));
    for (const k of ['dyson', 'swarm', 'ringworld', 'engine', 'station', 'gate'] as const) {
      const whole = THEMES[k][0], ruin = THEMES[`${k}Ruin`][0], frame = THEMES[`${k}Frame`][0], sung = (t: typeof whole) => notesOf(t.melody).reduce((s, n) => s + n.len, 0);
      for (const t of [ruin, frame]) {
        expect(t.bpm).toBeLessThan(whole.bpm * 0.9); expect(t.scale).toEqual(whole.scale); expect(t.key).toBe(whole.key); expect(sung(t)).toBeLessThan(sung(whole) * 0.6);
        // Every note that is left comes from the melody of the builders.
        phrases(t.melody).forEach((b, i) => { for (const n of b) expect(phrases(whole.melody)[i].map((x) => x.split(':')[0])).toContain(n.split(':')[0]); });
      }
      expect(ruin.grind).toBeGreaterThan(0); expect(ruin.pads.drone).toBeGreaterThan(1); expect(ruin.rhythms.every((r) => !r.drums)).toBe(true);
      expect(frame.rhythms.every((r) => !r.bass)).toBe(true); expect(frame.rhythms.every((r) => !!r.drums)).toBe(true); expect(frame.pads.sub ?? 0).toBe(0); expect(ruin).not.toEqual(frame);
    }
    // Far fewer notes in the same time than next to a working structure.
    const count = (k: Kind) => { const { c, ev } = make(3), s = near(k); c.rehearse(s, 1, 0); for (let t = 0; t < 120; t += 0.1) c.update(t, s); return ev.filter((e) => ['lead', 'arp', 'bass', 'drum'].includes(e.part)).length; };
    for (const k of ['dyson', 'swarm', 'ringworld', 'engine'] as const) { expect(count(`${k}Ruin`)).toBeLessThan(count(k) * 0.3); expect(count(`${k}Frame`)).toBeLessThan(count(k) * 0.4); }
  });
  it('have harmonies that carry the melody', () => {
    // Distances from the root that sound like a colour of the chord and not like a wrong note.
    const soft = (pcs: number[], root: number, p: number) => { const d = mod(p - root, 12), major = pcs.includes(mod(root + 4, 12)); return d === 2 || d === 9 || d === 10 || (d === 5 && !major) || (d === 11 && major) || (d === 6 && major); };
    const pairs = (t: Theme): [string[], string][] => [...[t.melody, ...(t.counter ? [t.counter.melody] : [])].flatMap((l) => t.progs.map((p): [string[], string] => [l, p])), ...(t.verse ? [[t.verse.melody, t.verse.prog] as [string[], string]] : []), ...(t.descant ? [[t.descant.melody, t.progs[0]], [t.descant.verse, t.verse!.prog]] as [string[], string][] : [])];
    for (const { t, name } of every) for (const [line, prog] of pairs(t)) for (const n of notesOf(line)) {
      const chord = chordOf(prog.split(' ')[Math.floor(n.at / 16)], t.key), p = pitchOf(t, 0, 0, n.deg), first = n.at === notesOf(line).find((x) => x.at >= Math.floor(n.at / 16) * 16)!.at;
      if (first || n.len * t.stretch > 8) expect(chord.pcs.includes(mod(p, 12)) || soft(chord.pcs, chord.root, p), `${name}: ${prog}, degree ${n.deg} at ${n.at}`).toBe(true);
    }
  });
  it('stay below A5, single peaks below C6, in all variations and keys', () => {
    for (const { t, name } of every) {
      expect(shiftsOf(t).length, name).toBeGreaterThanOrEqual(3);
      for (const s of shiftsOf(t)) for (let v = 0; v <= VARIATIONS; v++) {
        const n = vary(notesOf(t.melody), v), p = n.map((x) => pitchOf(t, t.leadOct, s, x.deg));
        expect(Math.abs(s)).toBeLessThanOrEqual(3); expect(Math.max(...p), `${name} ${s} ${v}`).toBeLessThanOrEqual(PEAK); expect(p.filter((x) => x > TOP).length, `${name} ${s} ${v}`).toBeLessThanOrEqual(1);
        for (let i = 0; i < n.length; i++) { expect(n[i].len).toBeGreaterThan(0); expect(n[i].at + n[i].len, `${name} variation ${v} overlaps`).toBeLessThanOrEqual(n[i + 1]?.at ?? 64); }
        if (v < 7) expect(n.filter((x) => x.at < 16)).toEqual(notesOf(t.melody).filter((x) => x.at < 16));
      }
    }
  });
  it('stay below A5 when they are played, together with everything the flight adds', () => {
    for (const { k, i, name } of every) for (const flight of [{}, { warp: 1, speed: 1 }, { danger: 0.8, disk: 1 }, { wormhole: 1 }, ...(['life', 'exoplanets', 'minerals'] as const).map((voice) => ({ signal: { level: 1, pan: 0, voice } }))]) {
      const { c, ev } = make(i + 5), s = near(k, { seed: seedFor(k, i), second: 'cluster', secondSeed: 9, share: 0.8, ...flight }); c.rehearse(s, 1, i);
      for (let t = 0; t < 75; t += 0.1) c.update(t, s);
      const bars = new Map<number, number>();
      for (const e of ev) {
        expect(e.note, `${name} ${e.part} ${e.what}`).toBeLessThanOrEqual(e.part === 'lead' || e.part === 'colour' ? PEAK : TOP);
        if (e.part === 'lead' && e.note > TOP) bars.set(e.bar, (bars.get(e.bar) ?? 0) + 1);
      }
      for (const [b, n] of bars) { expect(n, `${name} bar ${b}`).toBe(1); expect([1, 2].some((d) => bars.has(b + d)), `${name} peaks in a row at bar ${b}`).toBe(false); }
      expect(ev.filter((e) => e.part === 'lead').length, name).toBeGreaterThan(4);
    }
  }, 60000);
  it('do not repeat sixteen bars in ten minutes', () => {
    for (const k of kinds) {
      const { c, ev } = make(7), s = near(k);
      for (let t = 0; t < 600; t += 0.1) c.update(t, k === 'void' ? CALM_SPACE : s);
      const bars: string[] = [];
      // Sparks and the voicing of the pads do not count as a difference.
      for (const e of ev) if (e.part !== 'colour' && e.part !== 'pad' && e.part !== 'warp') bars[e.bar] = (bars[e.bar] ?? '') + `${e.what}${e.note} `;
      const seen = new Set<string>();
      for (let i = 0; i + 16 <= bars.length; i++) { const w = Array.from({ length: 16 }, (_, j) => bars[i + j] ?? '').join('|'); expect(seen.has(w), `${k} bar ${i}`).toBe(false); seen.add(w); }
      expect(bars.length, k).toBeGreaterThan(60);
    }
  }, 60000);
  it('go through intro, build, peak and decline without repeating a combination right away', () => {
    for (const k of ['galaxy', 'ice', 'moon'] as Kind[]) {
      const { c } = make(3), s = near(k), names: string[] = [], combos: string[] = [];
      for (let t = 0; t < 600; t += 0.1) { c.update(t, s); const i = c.info; if (i.kind === k && names[names.length - 1] !== i.section) { names.push(i.section); combos.push(`${i.take}:${i.combo}`); } }
      const at = names.indexOf('build'); expect(names.slice(at, at + 4)).toEqual(['build', 'peak', 'decline', 'intro']);
      for (let i = 1; i < combos.length; i++) expect(combos.slice(Math.max(0, i - 6), i)).not.toContain(combos[i]);
    }
  });
  it('take turns next to the same object and in empty space', () => {
    for (const k of kinds.filter((x) => THEMES[x].length > 1)) {
      const { c } = make(11), takes: { take: number; t: number }[] = [], s = k === 'void' ? CALM_SPACE : near(k);
      for (let t = 0; t < 900; t += 0.1) { c.update(t, s); const i = c.info; if (i.kind === k && takes[takes.length - 1]?.take !== i.take) takes.push({ take: i.take, t }); }
      expect(new Set(takes.map((x) => x.take)).size, k).toBe(Math.min(THEMES[k].length, takes.length)); expect(takes.length, k).toBeGreaterThanOrEqual(3);
      for (let i = 2; i < takes.length; i++) { const d = takes[i].t - takes[i - 1].t; expect(d, `${k} ${i}`).toBeGreaterThan(k === 'void' ? 115 : 60); expect(d, `${k} ${i}`).toBeLessThan(k === 'void' ? 185 : 260); }
    }
    // Every return to empty space sounds different.
    const { c } = make(5), heard: number[] = [];
    for (let t = 0; t < 400; t += 0.1) { const out = t % 40 < 20; c.update(t, out ? CALM_SPACE : near('ocean')); if (out && t % 40 > 19.9) heard.push(c.info.take); }
    for (let i = 1; i < heard.length; i++) expect(heard[i]).not.toBe(heard[i - 1]);
  }, 60000);
  it('let a second motif of the galaxy ask in the intro and the decline', () => {
    const { c, ev } = make(8), s = near('galaxy'), at: Record<string, number> = {}, main: Record<string, number> = {}; let seen = 0;
    for (let t = 0; t < 900; t += 0.1) { c.update(t, s); const sec = c.info.section; for (; seen < ev.length; seen++) { if (ev[seen].part === 'counter') at[sec] = (at[sec] ?? 0) + 1; if (ev[seen].part === 'lead') main[sec] = (main[sec] ?? 0) + 1; } }
    expect(at.intro).toBeGreaterThan(10); expect(at.decline).toBeGreaterThan(10); expect(at.build ?? 0).toBeLessThan(4);
    expect((at.peak ?? 0) / main.peak).toBeLessThan(0.25);
  });
});

describe('response to objects', () => {
  it('ignores a glance shorter than two seconds and brings the melody within ten seconds', () => {
    for (const { k, i, name } of every.filter((x) => x.k !== 'void')) for (const rng of [2, 3]) {
      const { c, ev } = make(rng), seed = seedFor(k, i);
      for (let t = 0; t < 30; t += 0.06) c.update(t, t > 10 && t < 11.8 ? near(k, { seed }) : CALM_SPACE);
      expect(c.info.kind).toBe('void');
      ev.length = 0;
      for (let t = 30; t < 45; t += 0.06) c.update(t, near(k, { seed }));
      // A fight does not wait: its first stroke comes at once.
      const stroke = ev.find((e) => e.what === 'strike'); expect(!!stroke, name).toBe(!!THEMES[k][i].fight); if (stroke) expect(stroke.at - 30, name).toBeLessThan(1.6);
      const first = ev.find((e) => e.at > 32 && e.part === 'lead' && e.what === THEMES[k][i].lead);
      expect(first, name).toBeDefined(); expect(first!.at - 30, name).toBeLessThan(9);
    }
  });
  it('never lets the pulse stop when one theme gives way to another', () => {
    const pulse: Kind[] = ['blueStar', 'belt', 'lava', 'galaxy', 'gasGiant', 'swarm', 'quasar', 'earthlike'];
    for (const a of pulse) for (const b of pulse) if (a !== b) {
      const { c, ev } = make(3); for (let t = 0; t < 34; t += 0.1) c.update(t, near(t < 16 ? a : b, { seed: 5 }));
      const at = ev.filter((e) => ['arp', 'bass', 'drum'].includes(e.part) && e.at > 14 && e.at < 32).map((e) => e.at);
      for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1], `${a} to ${b} at ${at[i]}`).toBeLessThan(1.7);
    }
  });
  it('opens the start screen with its own theme', () => { const { c, ev } = make(2); for (let t = 0; t < 6; t += 0.1) c.update(t, near('title')); expect(c.info.kind).toBe('title'); expect(ev.find((e) => e.part === 'lead')!.at).toBeLessThan(4); expect(c.info.bpm).toBeCloseTo(THEMES.title[0].bpm, 0); });
  it('tells how a quest ended in the chord that sounds, and lets a deadline tick', () => {
    for (const what of ['won', 'lost', 'founded'] as const) {
      const { c, ev } = make(6), s = near('nebula'); let told = false;
      for (let t = 0; t < 26; t += 0.1) { if (t > 16 && !told) { told = true; c.flourish(what); } c.update(t, s); }
      const cheer = ev.filter((e) => e.part === 'cheer'); expect(cheer.length, what).toBeGreaterThan(2); expect(cheer[0].at).toBeGreaterThan(16); expect(cheer[0].at).toBeLessThan(17.6); for (const e of cheer) expect(e.note).toBeLessThanOrEqual(TOP);
    }
    const ticks = (haste: number) => { const { c, ev } = make(6); for (let t = 0; t < 30; t += 0.1) c.update(t, near('nebula', { haste })); return ev.filter((e) => e.part === 'haste').length; };
    expect(ticks(0)).toBe(0); expect(ticks(0.3)).toBeGreaterThan(15); expect(ticks(1)).toBeGreaterThan(ticks(0.3) * 1.4);
  });
  it('knows an object by its seed', () => {
    for (const k of kinds.filter((x) => x !== 'void')) {
      const visit = (rng: number, seed: number) => { const { c, ev } = make(rng); let own = Infinity; for (let t = 0; t < 10; t += 0.1) { c.update(t, near(k, { seed })); if (own === Infinity && c.info.kind === k && !c.info.waiting) own = t - 0.05; } return { take: c.info.take, key: c.info.key, combo: c.info.combo, first: ev.find((e) => e.part === 'lead' && e.at > own && e.what === THEMES[k][c.info.take].lead)?.note }; };
      const a = visit(1, 42); expect(visit(2, 42)).toEqual(a); expect(visit(99, 42)).toEqual(a);
      const all = new Set(Array.from({ length: 200 }, (_, i) => { const s = signatureOf(THEMES[k], i * 7919); return `${s.take} ${s.shifts[s.take]}`; }));
      expect(all.size, k).toBe(THEMES[k].reduce((n, t) => n + shiftsOf(t).length, 0));
    }
  });
  it('changes keys through common tones', () => {
    for (const a of every) for (const b of every) for (let key = 0; key < 12; key++) for (const last of [0, 3]) {
      const from = chordOf(a.t.progs[0].split(' ')[last], 2), to = chordOf(b.t.progs[0].split(' ')[0], key), way = [from, ...bridge(from, to), to];
      for (let i = 1; i < way.length; i++) if (way[i].pcs.filter((x) => way[i - 1].pcs.includes(x)).length < 2) throw new Error(`${a.name} ${b.name} ${key}`);
      if (way.length > 7) throw new Error(`${a.name} ${b.name} ${key}: ${way.length} chords`);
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
  it('survives any flight without a broken number', () => {
    const r = new Rng(77);
    for (let run = 0; run < 12; run++) {
      const { c, ev } = make(run + 1); let s = CALM_SPACE, until = 0;
      for (let t = 0; t < 300; t += 0.09) {
        if (t > until) {
          const k = kinds[r.int(0, kinds.length - 1)], b = () => (r.f() < 0.3 ? r.f() : 0); until = t + r.f() * 25;
          s = k === 'void' ? { ...CALM_SPACE, warp: b(), speed: r.f(), wormhole: b() } : near(k, { seed: r.int(0, 1e6), near: r.f(), size: r.f(), warp: b(), danger: b(), disk: b(), wormhole: b(), orbit: r.f() < 0.3 ? 60 : 0, second: kinds[r.int(0, kinds.length - 1)], secondSeed: r.int(0, 1e6), share: b() });
        }
        c.update(t, s);
      }
      for (const v of Object.values(c.info).flat()) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
      for (let i = 1; i < ev.length; i++) expect(ev[i].at - ev[i - 1].at).toBeGreaterThan(-0.05);
    }
  }, 60000);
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
