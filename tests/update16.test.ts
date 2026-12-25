import { describe, expect, it } from 'vitest';
import { LaunchGuard } from '../src/launch';
import { Pace, type PaceEnv } from '../src/render/pace';
import { PORTION, split } from '../src/render/portions';
import { foretell, guessByName, PRESET_NAMES, PRESETS } from '../src/render/presets';
import { cubeBytes, megabytes, Vram } from '../src/render/vram';
import type { Store } from '../src/save/autosave';

const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } } as Store; };

describe('start from the bottom (U44)', () => {
  it('starts unknown and built-in cards with the lightest preset', () => {
    for (const x of ['', 'Something New 9000', 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'Mali-G57', 'Google SwiftShader', 'Microsoft Basic Render Driver']) expect(guessByName(x), x).toBe('minimum');
    expect(guessByName('ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11)')).toBe('high');
  });
  it('foretells a full frame from two small ones', () => {
    // 2 ms that do not depend on the size and 10 ms for a million pixels.
    const t = (px: number) => 2 + px * 1e-5;
    expect(foretell([1e4, t(1e4)], [1e5, t(1e5)], 1e6)).toBeCloseTo(t(1e6), 6);
    expect(foretell([1e4, 5], [1e5, 4], 1e6), 'noise never makes a larger frame cheaper').toBeGreaterThanOrEqual(5);
  });
  it('splits long work into parts and leaves short work whole', () => {
    expect(split(0)).toBe(1); expect(split(PORTION * 0.9)).toBe(1);
    for (const ms of [40, 100, 300]) expect(ms / split(ms) ** 2, `${ms} ms`).toBeLessThanOrEqual(PORTION);
  });
});

describe('video memory (U44)', () => {
  it('lets spare things go before anything new is made, in the given order', () => {
    const v = new Vram(), gone: string[] = []; v.budget = megabytes(100);
    v.hold('screen', megabytes(40)); v.hold('sky', megabytes(30)); v.hold('map', megabytes(20));
    for (const id of ['sky', 'map']) v.spare(() => { if (gone.includes(id)) return false; gone.push(id); v.drop(id); return true; });
    expect(v.room(megabytes(5))).toBe(true); expect(gone).toEqual([]);
    expect(v.room(megabytes(35))).toBe(true); expect(gone).toEqual(['sky']);
    expect(v.room(megabytes(90)), 'the screen itself is never given up').toBe(false); expect(v.used).toBe(megabytes(40));
  });
  it('takes a smaller cube when the wanted one does not fit', () => {
    const v = new Vram(); v.budget = cubeBytes(512) * 1.5;
    expect(v.cube(1024)).toBe(512); expect(v.cube(256)).toBe(256);
  });
  it('gives every heavier preset at least as much', () => {
    const b = PRESET_NAMES.map((n) => PRESETS[n].memory); expect(b).toEqual([...b].sort((x, y) => x - y)); expect(PRESET_NAMES[0]).toBe('minimum');
  });
});

describe('safe launch (U44)', () => {
  it('remembers a launch that broke off, and only that one', () => {
    const s = memory(); expect(new LaunchGuard(s, PRESET_NAMES).broken).toBeNull();
    const a = new LaunchGuard(s, PRESET_NAMES); a.begin({ preset: 'high', auto: false }, 'ultra');
    expect(new LaunchGuard(s, PRESET_NAMES).broken).toEqual({ preset: 'high', auto: false, tried: 'ultra' });
    a.end(); expect(new LaunchGuard(s, PRESET_NAMES).broken).toBeNull();
  });
  it('survives a damaged mark and a missing storage', () => {
    const s = memory();
    for (const x of ['{', '1', '{"preset":"best"}', 'null']) { s.setItem('ds.launch', x); expect(new LaunchGuard(s, PRESET_NAMES).broken, x).toBeNull(); }
    const g = new LaunchGuard(null, PRESET_NAMES); expect(() => { g.begin({ preset: 'low', auto: true }); g.end(); }).not.toThrow();
  });
});

describe('even frame rate (U45)', () => {
  const run = (p: Pace, e: PaceEnv, ms: number, seconds: number) => { const moves = []; for (let t = 0; t < seconds; t += ms / 1000) { const m = p.step(ms / 1000, e); if (m) { moves.push(m); if (m.scale) e.scale = m.scale; } } return moves; };
  it('gives up the resolution first, then the rate, on the lightest preset', () => {
    const p = new Pace(), e: PaceEnv = { scale: 1, minScale: 0.5, auto: true, lowest: true, cost: () => 26 };
    run(p, e, 26, 12); expect(e.scale).toBeLessThan(0.75); expect(p.half).toBe(true);
    expect(p.skip(17)).toBe(true); expect(p.skip(33)).toBe(false);
  });
  it('asks for a lighter preset only where the game may choose it', () => {
    const slow = (auto: boolean) => run(new Pace(), { scale: 0.5, minScale: 0.5, auto, lowest: false, cost: () => 40 }, 40, 6);
    expect(slow(true)).toContainEqual({ lighter: true }); expect(slow(false).some((m) => m.lighter)).toBe(false);
  });
  it('leaves the picture alone when the browser itself holds the rate at 30', () => {
    const e: PaceEnv = { scale: 1, minScale: 0.5, auto: true, lowest: true, cost: () => 3 }, p = new Pace();
    expect(run(p, e, 33.3, 10)).toEqual([]); expect(p.half).toBe(false);
  });
});
