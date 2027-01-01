import { describe, expect, it } from 'vitest';
import { Conductor, type Trace } from '../src/audio/conductor';
import { ladder } from '../src/audio/effects';
import { TOP } from '../src/audio/motif';
import { CALM_SPACE, type Situation } from '../src/audio/situation';
import { THEMES } from '../src/audio/themes';
import { Autopilot } from '../src/autopilot/autopilot';
import { cross, dot, len, mad, mul, norm, qLook, qRot, sub, type V3 } from '../src/core/math';
import { Rng } from '../src/core/rng';
import { TIME_SCALE } from '../src/core/time';
import { FIRST } from '../src/events/director';
import { Beacon, heard, SIGNAL_LY } from '../src/events/signal';
import { NO_INPUT, Sim } from '../src/flight/sim';
import { placeAtStart } from '../src/flight/start';
import { CruiseState, WarpState } from '../src/flight/states';
import { warpEta } from '../src/flight/tuning';
import { Route } from '../src/navigation/route';
import { bestPreset, isCapped, PRESET_NAMES, type PresetName } from '../src/render/presets';
import { Album, ALBUM_LIMIT } from '../src/save/album';
import { encodeCode } from '../src/save/codec';
import { codeIn, linkOf, placeIn } from '../src/save/link';
import { apply, capture, StableTracker, type Game } from '../src/save/progress';
import { Catalog } from '../src/universe/catalog';
import { isDisaster } from '../src/universe/fate';
import { getGalaxy } from '../src/universe/galaxies';
import { EXOTIC_LAYER, starsNear } from '../src/universe/stars';
import { hasDiscovery } from '../src/universe/system';
import type { Obj } from '../src/universe/types';
import { ALL_TYPES, MEGA_TYPES } from '../src/universe/types';
import { variantOf, variantsOf } from '../src/universe/variants';

const DT = 1 / 60;
const mk = () => { const s = new Sim(new Catalog()); placeAtStart(s); return s; };
function game(seed = 1): Game {
  const sim = mk(), r = new Rng(seed); sim.director.rnd = () => r.f(); sim.director.reset();
  const route = new Route(); return { sim, route, autopilot: new Autopilot(sim, route), journal: [] };
}

// ---- Music ----
function silence(): BaseAudioContext {
  const ok = (...v: number[]) => { for (const x of v) if (!Number.isFinite(x)) throw new Error('not a finite number: ' + v.join()); };
  const param = () => { let v = 0; return { get value() { return v; }, set value(x: number) { ok(x); v = x; }, setValueAtTime: ok, setTargetAtTime: ok, linearRampToValueAtTime: ok, exponentialRampToValueAtTime(x: number, t: number) { ok(x, t); if (x <= 0) throw new Error('exponential to ' + x); } }; };
  const node = () => ({ gain: param(), frequency: param(), Q: param(), detune: param(), pan: param(), delayTime: param(), playbackRate: param(), connect(to: unknown) { return to; }, disconnect() {}, start: ok, stop: ok, setPeriodicWave() {} });
  return new Proxy({ sampleRate: 100 } as Record<string, unknown>, {
    get: (o, k: string) => k === 'sampleRate' ? 100 : k === 'createBuffer' ? (_c: number, n: number) => ({ getChannelData: () => new Float32Array(n) }) : k === 'createPeriodicWave' ? () => ({}) : k.startsWith?.('create') ? node : o[k],
  }) as unknown as BaseAudioContext;
}
(globalThis as Record<string, unknown>).PeriodicWave ??= class {};
function play(seconds: number, at: (t: number) => Partial<Situation>, seed = 3) {
  const r = new Rng(seed), c = new Conductor(silence(), {} as AudioNode, {} as AudioNode, {} as AudioNode, () => r.f()), ev: Trace[] = []; c.trace = (e) => ev.push(e);
  for (let t = 0; t < seconds; t += 0.1) c.update(t, { ...CALM_SPACE, ...at(t) }, 0.25);
  return ev;
}
const parts = (ev: Trace[], part: string) => ev.filter((e) => e.part === part);

describe('the climax of an arrival (U36)', () => {
  const T = 22, flight = (t: number): Partial<Situation> => t < T ? { warp: Math.min(1, t / 2), speed: 1, landing: { at: T, kind: 'gasGiant', seed: 77 } } : { kind: 'gasGiant', seed: 77, near: 1, size: 0.7 };
  it('falls on the moment the object fills the view, on every theme', () => {
    for (const kind of ['gasGiant', 'earthlike', 'superHole', 'moon', 'galaxy', 'dyson'] as const) for (const seed of [1, 2, 3, 4]) {
      const ev = play(T + 6, (t) => { const s = flight(t); return s.landing ? { ...s, landing: { at: T, kind, seed } } : { ...s, kind, seed }; }, seed), land = parts(ev, 'rise').filter((e) => e.what === 'landing');
      expect(land, `${kind} ${seed}`).toHaveLength(1); expect(Math.abs(land[0].at - T), `${kind} ${seed}`).toBeLessThan(0.2);
    }
  });
  it('is prepared by strokes that come closer together', () => {
    const at = parts(play(T + 1, flight), 'rise').filter((e) => e.what !== 'landing' && e.what !== 'swell').map((e) => e.at).filter((x) => x < T);
    expect(at.length).toBeGreaterThan(8); const early = at.filter((x) => x > T - 11 && x < T - 7).length, late = at.filter((x) => x > T - 4.5 && x < T - 0.5).length; expect(late).toBeGreaterThan(early * 1.5);
  });
  it('does not come when the warp is broken off', () => {
    const ev = play(40, (t) => (t < 15 ? { warp: 1, speed: 1, landing: { at: 18, kind: 'gasGiant', seed: 5 } } : { speed: 0.2 }));
    expect(parts(ev, 'rise').some((e) => e.what === 'landing')).toBe(false); expect(ev.some((e) => e.at > 25 && (e.part === 'lead' || e.part === 'answer'))).toBe(true);
  });
  it('is timed by an estimate that is right to half a second near the end', () => {
    for (const id of ['0/r0#3.1', '0/r0#5']) {
      const s = mk(); s.setTarget(id); const w = new WarpState(id, true); s.setState(w); expect(w.eta).toBe(Infinity); const log: [number, number][] = []; let t = 0;
      while (s.state === w && (log.length === 0 || log[log.length - 1][1] > 0.05) && t < 60) { s.step(DT, NO_INPUT); t += DT; log.push([t, w.eta]); }
      for (const [x, eta] of log) if (t - x < 3) expect(Math.abs(eta - (t - x)), `${id} ${(t - x).toFixed(1)} s before`).toBeLessThan(0.6);
    }
    expect(warpEta(1, 5, 5, 100)).toBe(0);
  });
});

describe('other layers of the music', () => {
  it('sing pieces of the melody of the builders while something unknown is near, and only then', () => {
    const on = parts(play(90, () => ({ speed: 0.2, signal: { level: 0.8, pan: -0.4 } })), 'signal'), weak = parts(play(90, () => ({ speed: 0.2, signal: { level: 0.1, pan: 0 } })), 'signal');
    expect(on.length).toBeGreaterThan(6); expect(on.length).toBeGreaterThan(weak.length); expect(parts(play(90, () => ({ speed: 0.2 })), 'signal')).toHaveLength(0);
  });
  it('run over glass while the ship glides along rings', () => {
    const ev = parts(play(30, (t) => ({ kind: 'gasGiant', seed: 9, near: 1, size: 0.7, speed: 0.5, skim: t > 10 ? 1 : 0 })), 'skim'); expect(ev.length).toBeGreaterThan(20); expect(ev.every((e) => e.at > 9.5)).toBe(true);
  });
  it('never rise above A5', () => {
    const ev = play(120, (t) => ({ kind: 'dyson', seed: 4, near: 1, size: 0.8, speed: 0.6, skim: 1, signal: { level: 1, pan: 0 }, warp: t > 100 ? 1 : 0, landing: t > 100 ? { at: 118, kind: 'superHole', seed: 1 } : null }));
    const high = ev.filter((e) => ['signal', 'skim'].includes(e.part)).map((e) => e.note); expect(high.length).toBeGreaterThan(0); for (const n of high) expect(n).toBeLessThanOrEqual(TOP);
  });
  it('lend their chord to the signals of the ship', () => {
    for (const root of [0, 5, 10]) { const pcs = [0, 3, 7].map((x) => (x + root) % 12), run = ladder({ root, pcs }, 61, 7); expect(run).toHaveLength(7); expect(run.every((n) => pcs.includes(n % 12))).toBe(true); expect(run[0]).toBeGreaterThanOrEqual(61); expect([...run].sort((a, b) => a - b)).toEqual(run); }
    expect(ladder(null, 62, 3)).toEqual([62, 66, 69]);
  });
  it('have a theme for every kind of thing that a warp may end at', () => { for (const k of [...ALL_TYPES, 'superHole'] as string[]) expect(THEMES[k as keyof typeof THEMES], k).toBeDefined(); });
});

// ---- Gameplay ----
describe('the first event of a journey', () => {
  it('comes at minute 4-6 and is harmless; later ones keep to the usual pause', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const { sim } = game(seed); expect(sim.director.due).toBeGreaterThanOrEqual(FIRST[0] * 60); expect(sim.director.due).toBeLessThanOrEqual(FIRST[1] * 60);
      let started = -1; const dt = 0.5; sim.events.on('event', () => { if (started < 0) started = sim.playTime; });
      for (let i = 0; i < 9 * 120 && started < 0; i++) { sim.t += dt * TIME_SCALE; sim.playTime += dt; sim.refresh(); sim.director.step(dt); }
      expect(started, `seed ${seed}`).toBeGreaterThan(4 * 60); expect(started).toBeLessThan(7 * 60); expect(isDisaster(sim.cat.events[0].kind)).toBe(false); expect(sim.director.due - started).toBeGreaterThan(8 * 60);
    }
  });
  it('is not repeated for a loaded journey', async () => {
    const a = game(3); a.sim.playTime = 4000; a.sim.director.reset(); expect(a.sim.director.due).toBeGreaterThan(4000 + 22 * 60 - 1);
    const old = capture(a, new StableTracker(), 'full'); old.due = undefined; old.events = undefined; const b = game(4); apply(b, old); expect(b.sim.director.due).toBeGreaterThan(4000 + 22 * 60 - 1);
  });
});

describe('the call of the builders', () => {
  const hidden = (cat: Catalog) => { const g = getGalaxy(0)!; for (const s of starsNear(g, [-24000, 0, 3000], 120, [0, 1, 2, 3, 4, EXOTIC_LAYER])) { if (!hasDiscovery(s)) continue; const y = cat.systemOf(0, s), b = y.byKey.get('m0'); if (b?.mega) return { y, b }; } throw new Error('none'); };
  it('is louder where the ship looks at the source, and says nothing else', () => {
    const f = heard([0, 0, -10], [0, 0, 0, 1], 1), side = heard([10, 0, 0], [0, 0, 0, 1], 1), back = heard([0, 0, 10], [0, 0, 0, 1], 1);
    expect(f.level).toBeCloseTo(1, 2); expect(f.level).toBeGreaterThan(side.level); expect(side.level).toBeGreaterThan(back.level); expect(side.pan).toBeGreaterThan(0.9); expect(Object.keys(f).sort()).toEqual(['level', 'pan']);
  });
  it('leads to the source: between the stars and inside the system, until it is found', () => {
    const s = mk(), { y, b } = hidden(s.cat), beacon = () => new Beacon(s), at = [y.star.x, y.star.y, y.star.z] as V3, away: V3 = [1, 0, 0];
    const between = (ly: number, look: V3) => { s.place({ gal: 0, sys: null, body: null, p: mad(at, away, ly) }, qLook(look, [0, 1, 0])); return beacon().listen(s.q)?.level ?? 0; };
    const near = between(2, [-1, 0, 0]), off = between(2, [1, 0, 0]), far = between(SIGNAL_LY * 0.7, [-1, 0, 0]); expect(near).toBeGreaterThan(off); expect(near).toBeGreaterThan(far); expect(near).toBeGreaterThan(0.2);
    s.place({ gal: 0, sys: y.id, body: 'm0', p: [0, 0, b.radius * 60] }, [0, 0, 0, 1]); const inside = beacon().listen(s.q)!; expect(inside.level).toBeGreaterThan(0.6);
    s.cat.known.add(b.id); expect(beacon().listen(s.q)?.level ?? 0).toBeLessThan(inside.level);
  });
});

describe('gliding along rings and disks', () => {
  /** A fast flight through the ring plane of Saturn at a height, along it or across. */
  const glide = (id: string, height: number, { across = false, bare = false, seconds = 5 } = {}) => {
    const s = mk(), o = s.cat.resolve(id)!, b = o.body!, n = qRot(b.axis, [0, 1, 0]), side = norm(cross(n, [0.3, 0.2, 0.9])), r = b.ring ? (b.ring.inner + b.ring.outer) / 2 : b.hole!.rs * 9;
    const dir = across ? mul(n, -1) : cross(side, n), look = qLook(dir, across ? side : n), from = mad(mul(side, r), n, across ? r * 0.3 : r * height);
    if (b.ring) { expect(b.ring.inner).toBeGreaterThan(b.radius); expect(b.ring.outer).toBeLessThan(b.radius * 4); } if (bare) { b.ring = undefined; if (b.hole) b.hole.disk = false; }
    s.setState(new CruiseState()); s.place({ gal: o.gal, sys: o.sys, body: o.key!, p: from }, look); let best = 0, closest = Infinity;
    for (let i = 0; i < seconds * 60; i++) { s.step(DT, { ...NO_INPUT, thrust: true, look }); best = Math.max(best, s.skim); closest = Math.min(closest, len(s.relTo(o))); }
    return { best, speed: s.speed, closest, rs: b.hole?.rs ?? 0 };
  };
  it('make the ship faster than the same flight without rings', () => {
    const low = glide('0/r0#6', 0.012), bare = glide('0/r0#6', 0.012, { bare: true }); expect(low.best).toBeGreaterThan(0.7); expect(bare.best).toBe(0); expect(low.speed).toBeGreaterThan(bare.speed * 1.4);
    expect(glide('0/r0#6', 0.5).best).toBe(0);
  });
  it('do not count when the ship only crosses them', () => { expect(glide('0/r0#6', 0, { across: true }).best).toBeLessThan(0.15); });
  it('work at the disk of a black hole and never let the ship into it', () => {
    const low = glide('0/r18#0', 0.05), bare = glide('0/r18#0', 0.05, { bare: true }); expect(low.best).toBeGreaterThan(0.7); expect(low.speed).toBeGreaterThan(bare.speed * 1.3); expect(low.closest).toBeGreaterThan(low.rs * 2);
  });
  it('do not change a flight far from rings', () => {
    const a = mk(), b = mk(); for (const s of [a, b]) { s.setState(new CruiseState()); for (let i = 0; i < 120; i++) s.step(DT, { ...NO_INPUT, thrust: true } as never); } expect(a.skim).toBe(0); expect(len(sub(a.loc.p, b.loc.p))).toBe(0); expect(dot(a.fwd, b.fwd)).toBeCloseTo(1, 6);
  });
});

describe('a link to a place', () => {
  const at = { protocol: 'https:', origin: 'https://example.com', pathname: '/deep-space/' };
  it('carries only a place and changes no progress', async () => {
    const a = game(5); a.sim.visited.set('0/r0#3', 1); a.journal.push({ id: '0/r0#6', play: 1, date: 0 }); a.sim.place({ gal: 0, sys: '0/r0', body: '6', p: [0, 0, 5e5] }, [0, 0, 0, 1]);
    const url = linkOf(await encodeCode(capture(a, new StableTracker(), 'short')), at); expect(url.startsWith('https://example.com/deep-space/#DS2-')).toBe(true); expect(url.length).toBeLessThan(400);
    const d = (await placeIn(new URL(url).hash))!; expect(d.kind).toBe('short'); expect(d.visited).toHaveLength(0); expect(d.journal).toHaveLength(0);
    const b = game(6); b.sim.visited.set('0/r0#4', 7); b.sim.playTime = 123; apply(b, d); expect(b.sim.loc.body).toBe('6'); expect([...b.sim.visited.keys()]).toEqual(['0/r0#4']); expect(b.sim.playTime).toBe(123);
    expect(linkOf('DS2-x', { protocol: 'file:', origin: 'null', pathname: '/x.html' })).toMatch(/^https:\/\/.+#DS2-x$/);
    expect(linkOf('DS2-x', { protocol: 'https:', origin: 'https://html-classic.itch.zone', pathname: '/html/1/index.html' })).toBe('https://captainjns.github.io/deep-space/#DS2-x');
  });
  it('refuses somebody else\'s progress, rubbish and very long addresses', async () => {
    expect(await placeIn('#' + await encodeCode(capture(game(5), new StableTracker(), 'full')))).toBeNull();
    expect(codeIn('')).toBeNull(); expect(codeIn('#settings')).toBeNull(); expect(codeIn('#DS2-<img src=x>')).toBeNull(); expect(codeIn('#DS2-' + 'A'.repeat(5000))).toBeNull(); expect(await placeIn('#hello')).toBeNull();
    await expect(placeIn('#DS2-AAAAAAAAAAAA')).rejects.toThrow();
  });
});

describe('the atlas', () => {
  it('knows the looks of things that have been seen', () => {
    const cat = new Catalog(), look = (id: string) => variantOf(cat.resolve(id)!);
    expect(look('0/c#0')).toBe('super'); expect(look('0/r18#0')).toBe('disk'); expect(look('0/r0#6')).toBe('ringed'); expect(look('0/r0#5')).toBe('plain'); expect(look('0/r0#3')).toBeNull(); expect(variantsOf('galaxy', false)).toContain(variantOf(cat.resolve('G1') as Obj));
    for (const t of MEGA_TYPES) expect(variantsOf(t, true)).toHaveLength(9); for (const t of ALL_TYPES) if (variantsOf(t, false).length) expect(new Set(variantsOf(t, false)).size).toBe(variantsOf(t, false).length);
    const g = getGalaxy(0)!; let n = 0; for (const s of starsNear(g, [-24000, 0, 3000], 150, [0, 1, 2, 3, 4, EXOTIC_LAYER])) { if (!hasDiscovery(s)) continue; const y = cat.systemOf(0, s), b = y.byKey.get('m0'); if (b?.mega) { n++; expect(variantsOf(b.type, true)).toContain(variantOf(cat.bodyObj(y, b))); } } expect(n).toBeGreaterThan(10);
  });
  it('keeps the latest pictures even where nothing can be stored', async () => {
    const a = new Album(), shot = (i: number) => ({ date: i, play: 0, id: null, place: String(i), jpeg: new Blob([String(i)]) });
    for (let i = 0; i < ALBUM_LIMIT + 5; i++) await a.add(shot(i)); const list = await a.all(); expect(list).toHaveLength(ALBUM_LIMIT); expect(list[0].place).toBe(String(ALBUM_LIMIT + 4)); expect(new Set(list.map((x) => x.key)).size).toBe(ALBUM_LIMIT);
    await a.remove(list[0].key); expect((await a.all())[0].place).toBe(String(ALBUM_LIMIT + 3));
  }, 20000);
});

// ---- Resources ----
describe('the choice of the preset', () => {
  const cost = (ms: Record<PresetName, number>) => { const asked: PresetName[] = []; return { asked, fn: async (p: PresetName) => { asked.push(p); return ms[p]; } }; };
  it('ends at the same preset wherever it starts', async () => {
    for (const ms of [{ minimum: 1, low: 2, medium: 3, high: 5, ultra: 9 }, { minimum: 0.5, low: 1, medium: 1.4, high: 2, ultra: 4 }, { minimum: 5, low: 9, medium: 12, high: 20, ultra: 40 }, { minimum: 2, low: 3, medium: 6.5, high: 9, ultra: 15 }]) {
      const ends = new Set<string>(); for (const from of PRESET_NAMES) ends.add(await bestPreset(from, cost(ms).fn, 7)); expect(ends.size, JSON.stringify(ms)).toBe(1);
    }
  });
  it('is not lowered when the browser itself holds the frames back', () => { expect(isCapped(33.3, 6.5)).toBe(true); expect(isCapped(25, 5)).toBe(true); expect(isCapped(33.3, 30)).toBe(false); expect(isCapped(22, 15)).toBe(false); expect(isCapped(40, 14)).toBe(false); });
  it('does not try a heavier preset where there is clearly no room for it', async () => { const c = cost({ minimum: 1, low: 2, medium: 6, high: 11, ultra: 20 }); expect(await bestPreset('medium', c.fn, 7)).toBe('medium'); expect(c.asked).toEqual(['medium']); });
  it('only checks a preset that was chosen before, and leaves it when it has become too heavy', async () => {
    const ok = cost({ minimum: 0.5, low: 1, medium: 1.5, high: 2, ultra: 3 }); expect(await bestPreset('medium', ok.fn, 7, false)).toBe('medium'); expect(ok.asked).toEqual(['medium']);
    const slow = cost({ minimum: 2, low: 4, medium: 9, high: 20, ultra: 30 }); expect(await bestPreset('high', slow.fn, 7, false)).toBe('low');
  });
});
