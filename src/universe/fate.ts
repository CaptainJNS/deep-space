import { add, clamp, cross, len, mad, mix, mul, norm, perp, qAxis, qConj, qRot, smooth, sub, TAU, type V3 } from '../core/math';
import { hash, Rng } from '../core/rng';
import { TIME_SCALE } from '../core/time';
import { R_SUN } from '../space/units';
import { HULL, makeStarBody, orbitPos, planetBoundary } from './system';
import type { Body, PlanetParams, StarRec, System } from './types';

/**
 * What happens to a system after an event has started there. Everything is a function of world time, so it makes no
 * difference whether the player watches, flies away and returns, or loads a save on another computer.
 */
export const EVENT_KINDS = ['aliens', 'comet', 'impact', 'nova'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
export interface EventRec {
  sys: string; kind: EventKind;
  /** World time of the start. */
  at: number; seed: number;
  /** Collision: what falls and what it falls on. */
  a?: string; b?: string;
  /** Flyby: a body near the player at the start (none: the star) and the place of the ship relative to it, km. */
  body?: string; p?: V3;
  /** How the ship was moving there: speed, km/s, and turning around the body, rad/s. */
  v?: V3; w?: V3;
  play: number; date: number;
}
/** Permanent changes. The rest leaves no trace. */
export const isDisaster = (k: EventKind) => k === 'nova' || k === 'impact';

/** Moments of a star explosion, seconds of the player after the start. */
export const NOVA = { shield: 2.5, flash: 7, cross: 90, end: 170 };
/** `gone`: the smaller body has fallen apart; `free`: the ship may come close again; `end`: the last fragments are gone. */
export const IMPACT = { moon: 55, planet: 80, gone: 5, free: 12, end: 110 };
export const COMET = { time: 540, near: 130, speed: 3.2e4 };
export const ALIENS = { time: 125 };
/** Seconds of the player since the start of an event. */
export const age = (r: EventRec, t: number) => (t - r.at) / TIME_SCALE;
const solid = (b: Body) => !!b.planet && b.planet.kind !== 'gasGiant' && b.planet.kind !== 'iceGiant';

/** Whether a disaster may happen here: never in the Solar System and nowhere near a secret, found or not. `ignoreExits`: mouths of wormholes opened later. */
export const mayHarm = (s: System, ignoreExits = false) => s.id !== '0/r0' && s.star.sid !== 'c' && ![...(s.fate?.base ?? []), ...s.bodies].some((b) => !(ignoreExits && b.link) && (b.hidden || b.type === 'wormhole'));

// ---- Star explosion ----
export const canExplode = (s: System) => { const m = s.bodies[0]; return m.type === 'blueStar' || m.type === 'supergiant' || (m.type === 'whiteDwarf' && s.bodies.some((b) => b.star && b !== m)); };
/** What the star turns into. */
export function relic(star: StarRec, seed: number): StarRec {
  const r = new Rng(hash(seed, 11)), hole = star.type === 'supergiant' && star.mass > 21;
  if (hole) { const m = Math.max(4, star.mass * r.range(0.25, 0.45)); return { ...star, type: 'blackHole', temp: 0, lum: 0, rad: m * 4.24e-6, mass: m }; }
  return { ...star, type: star.type !== 'whiteDwarf' && r.chance(0.6) ? 'pulsar' : 'neutron', temp: 60000, lum: 0.3, rad: 1.72e-5, mass: 1.4 };
}
/** Distances of the planets from the star and the speed of the wave, km/s of the player. */
function reachOf(bodies: Body[]) {
  const d = bodies.filter((b) => b.planet && !b.parent).map((b) => b.orbit!.a), out = Math.max(3e7, bodies[0].clearance * 12, ...d.map((x) => x * 1.08));
  // Half of the planets, counted by the scale of their distances, are too close to survive.
  const near = d.length > 1 ? Math.sqrt(Math.min(...d) * Math.max(...d)) : bodies[0].clearance * 6;
  return { out, near, v: out / NOVA.cross };
}
/** Radius of the shell of gas `s` seconds after the flash, km. It crosses the system at an even pace and then slows down. */
export const shellRadius = (v: number, r0: number, s: number) => (s <= 0 ? 0 : r0 + v * (s < 130 ? s : 130 * Math.pow(s / 130, 0.55)));
/** Light of the explosion against the light of the star before it. */
export const novaLight = (s: number) => (s < 0 ? 0 : 9 * Math.exp(-s / 14) + 2 * Math.exp(-s / 60) + 0.12 * Math.exp(-s / 3000));
/** Luminosity seen from other systems, in suns. World seconds since the flash: it fades over months of world time. */
export const novaLum = (s: number) => 2.5e9 * Math.exp(-s / (32 * 86400)) + 0.3;
const ROCK_BURNT = (p: PlanetParams): PlanetParams => ({ kind: 'rocky', seed: p.seed, tempK: 700, sea: 0, clouds: 0, atm: null, craters: 0.35, tint: [0.30, 0.22, 0.17], tint2: [0.10, 0.075, 0.065] });
function scorched(b: Body): Body {
  const p = b.planet!;
  if (solid(b)) { const planet = ROCK_BURNT(p); return { ...b, type: b.type === 'moon' ? 'moon' : 'rocky', planet, ...planetBoundary(b.radius, planet) }; }
  // Giants keep their size and lose their colours.
  return { ...b, planet: { ...p, tint: [p.tint[0] * 0.62 + 0.08, p.tint[1] * 0.46, p.tint[2] * 0.40], tint2: [p.tint2[0] * 0.5, p.tint2[1] * 0.36, p.tint2[2] * 0.34], look: undefined }, ring: b.ring && { ...b.ring, opacity: b.ring.opacity * 0.45 } };
}
const wreckBelt = (sys: System, b: Body, seed: number): Body => ({
  id: `${sys.id}#d${b.key}`, key: `d${b.key}`, type: 'belt', name: '@type.belt', parent: null, radius: b.orbit!.a, boundary: 0, clearance: 0, arrive: 0, mode: 'free', hidden: false, orbit: null,
  axis: sys.tilt, spin: 0, seed: hash(seed, 21, b.seed), belt: { a: b.orbit!.a, width: b.orbit!.a * 0.055, height: b.orbit!.a * 0.006, icy: false },
});

// ---- Collision ----
/** Pairs that may collide: a moon and its planet, or two neighbouring planets with a firm surface. */
export function collisions(sys: System): { a: string; b: string }[] {
  const out: { a: string; b: string }[] = [], planets = sys.bodies.filter((b) => b.planet && !b.parent).sort((x, y) => x.orbit!.a - y.orbit!.a);
  for (const p of planets) if (solid(p)) for (const m of sys.bodies) if (m.parent === p.key && m.radius > 90 && m.orbit!.a > p.radius * 3) out.push({ a: m.key, b: p.key });
  for (let i = 1; i < planets.length; i++) { const [x, y] = [planets[i - 1], planets[i]]; if (solid(x) && solid(y)) out.push(x.radius > y.radius ? { a: y.key, b: x.key } : { a: x.key, b: y.key }); }
  return out;
}
export const impactTime = (r: EventRec) => (r.a?.includes('.') ? IMPACT.moon : IMPACT.planet);
/** Place of the falling body relative to the star. `own`: where its orbit would have it, relative to its parent or the star. */
function fall(sys: System, r: EventRec, me: Body, goal: Body, t: number, own: V3, at: (k: string) => V3): V3 {
  const T = impactTime(r), s = clamp(age(r, t) / T), c = goal.radius + me.radius * 0.6, B = at(goal.key), sink = 1 - 0.45 * smooth(T, T + IMPACT.gone, age(r, t));
  if (me.parent) {
    // The orbit shrinks into a spiral.
    const l = len(own), n = norm(cross(own, orbitPos(me.orbit!, t + me.orbit!.period / 40)), [0, 1, 0]), k = l * Math.pow(c / l, Math.pow(s, 2.4));
    return add(B, mul(qRot(qAxis(n, 2.4 * TAU * 0.5 * s ** 3), norm(own)), k * sink));
  }
  // A planet crosses the gap along an arc around the star; the last part looks slow because the distance falls by equal shares.
  const q = qConj(sys.tilt), A = qRot(q, own), G = qRot(q, B), D = Math.max(len(sub(A, G)), c * 1.01), d = c * Math.pow(D / c, 1 - Math.pow(s, 1.5)), e = clamp(1 - (d - c) / (D - c));
  const ra = Math.hypot(A[0], A[2]), rg = Math.hypot(G[0], G[2]), fa = Math.atan2(A[2], A[0]); let df = Math.atan2(G[2], G[0]) - fa; df = Math.atan2(Math.sin(df), Math.cos(df));
  const R = mix(ra, rg, e), f = fa + df * e, p = qRot(sys.tilt, [R * Math.cos(f), mix(A[1], G[1], e), R * Math.sin(f)]), away = norm(sub(p, B), norm(sub(own, B)));
  return add(B, mul(away, Math.max(len(sub(p, B)), c) * (s >= 1 ? sink : 1)));
}
function molten(b: Body, m: Body, seed: number, sys: System): Body {
  const r = new Rng(hash(seed, 31)), moons = sys.bodies.filter((x) => x.parent === b.key && x !== m).map((x) => x.orbit!.a), outer = Math.min(b.radius * r.range(2.3, 3.1), ...moons.map((a) => a * 0.75));
  const planet: PlanetParams = { kind: 'lava', seed: hash(seed, 32), tempK: 1500, sea: 0, clouds: 0, atm: { h: 0.022, color: [0.95, 0.42, 0.2], dens: 0.6 }, craters: 0, tint: [0.17, 0.12, 0.105], tint2: [0.06, 0.045, 0.045] };
  const ring = outer > b.radius * 1.5 ? { inner: b.radius * 1.3, outer, opacity: 0.85, tint: [0.78, 0.60, 0.46] as V3, seed: hash(seed, 33) } : b.ring;
  return { ...b, type: b.parent ? 'moon' : 'lava', planet, ring, seed: planet.seed, ...planetBoundary(b.radius, planet), arrive: ring ? ring.outer * 1.45 : b.arrive };
}

// ---- Comet ----
export const COMET_KEY = 'gc', SHELL_KEY = 'n0';
function giantComet(sys: System, r: EventRec): Body {
  const g = new Rng(hash(r.seed, 41)), radius = g.range(140, 520);
  return {
    id: `${sys.id}#${COMET_KEY}`, key: COMET_KEY, type: 'comet', name: '@giantComet', parent: null, radius, boundary: radius * HULL.comet, clearance: radius * 1.5, arrive: radius * 9, mode: 'blocked', hidden: false, orbit: null,
    axis: qAxis([1, 0, 0], g.range(0, 1)), spin: TAU / (6 * 3600), seed: r.seed, tail: 1.9e7, move: (t, _own, at) => cometPath(sys, r, t, at),
  };
}
/** Passes the place where the ship was, not too close, and bends a little towards the star. */
export function cometPath(sys: System, r: EventRec, t: number, at: (k: string) => V3): V3 {
  const g = new Rng(hash(r.seed, 42)), home = add(r.body && sys.byKey.has(r.body) ? at(r.body) : [0, 0, 0], r.p ?? [3e7, 0, 0]), out = norm(home, [1, 0, 0]);
  const side = perp(out), up = cross(out, side), a = g.range(0, TAU), d = norm(add(add(mul(side, Math.cos(a)), mul(up, Math.sin(a) * 0.5)), mul(out, -0.35))), miss = cross(d, norm(mad(g.dir(), out, 0.8)));
  const s = age(r, t) - COMET.near, p = add(add(home, mul(norm(miss, up), g.range(1.7e5, 3.2e5))), mul(d, s * COMET.speed));
  // Never through the star itself.
  const l = len(p), keep = sys.bodies[0].clearance * 1.6;
  return l < keep ? mul(norm(p, out), keep) : p;
}

// ---- The system at a moment ----
export interface Fate { recs: EventRec[]; base: Body[]; star: StarRec; stage: string }
/** Changes when a body appears, disappears or turns into something else. */
export function stageAt(f: Fate, t: number): string {
  let s = '';
  for (const r of f.recs) {
    const a = age(r, t);
    if (r.kind === 'comet') s += a >= 0 && a < COMET.time ? 'c' : '-';
    else if (r.kind === 'impact') s += a < 0 ? '-' : a < impactTime(r) + IMPACT.gone ? 'f' : 'h';
    else if (r.kind === 'nova') {
      if (a < NOVA.flash) { s += '-'; continue; }
      const { v } = reachOf(f.base); let n = 0;
      for (const b of f.base) if (b.orbit && !b.parent && a - NOVA.flash > b.orbit.a / v) n++;
      for (const b of f.base) if (b.orbit && !b.parent && a - NOVA.flash > b.orbit.a / v + 4.5) n++;
      s += `n${n}`;
    }
  }
  return s;
}
/** Rebuilds the list of bodies for this moment. Bodies that did not change stay the same objects. */
export function evolve(sys: System, t: number) {
  const f = sys.fate!, keep = new Map(sys.bodies.map((b) => [b.key + '|' + (b.was ?? ''), b]));
  let bodies = [...f.base], star = f.star;
  // Objects made in an earlier stage are reused, so that their pictures are not built again.
  const once = (key: string, was: string, make: () => Body): Body => { const old = keep.get(key + '|' + was); if (old) return old; const b = make(); b.was = was; return b; };
  const swap = (key: string, b: Body) => { bodies = bodies.map((x) => (x.key === key ? b : x)); };
  const drop = (key: string) => { bodies = bodies.filter((x) => x.key !== key && x.parent !== key); };
  f.recs.forEach((r, i) => {
    const a = age(r, t), mark = `${r.kind}${i}`;
    if (r.kind === 'comet' && a >= 0 && a < COMET.time) bodies.push(once(COMET_KEY, mark, () => giantComet(sys, r)));
    if (r.kind === 'impact' && a >= 0) {
      const m = bodies.find((b) => b.key === r.a), g = bodies.find((b) => b.key === r.b); if (!m || !g) return;
      if (a < impactTime(r) + IMPACT.gone) swap(m.key, once(m.key, mark, () => ({ ...m, move: (time, own, at) => fall(sys, r, m, g, time, own, at) })));
      else { drop(m.key); swap(g.key, once(g.key, mark, () => molten(g, m, r.seed, sys))); }
    }
    if (r.kind === 'nova' && a >= NOVA.flash) {
      const s = a - NOVA.flash, { near, v } = reachOf(f.base), old = bodies[0];
      star = { ...relic(f.star, r.seed), name: old.name };
      const main = once('0', mark, () => ({ ...makeStarBody(sys.id, '0', old.name, star.type, star.temp, star.lum, star.rad * R_SUN, hash(r.seed, 12), star.type === 'blackHole' && new Rng(hash(r.seed, 13)).chance(0.5), null) }));
      for (const b of [...bodies]) {
        if (!b.orbit || b.parent) continue;
        const wait = s - b.orbit.a / v; if (wait < 0) continue;
        if (b.type === 'comet') { drop(b.key); continue; }
        if (!b.planet) continue;
        if (b.orbit.a < near) { if (wait > 4.5) { drop(b.key); bodies.push(once(`d${b.key}`, mark, () => wreckBelt(sys, b, r.seed))); } continue; }
        swap(b.key, once(b.key, mark, () => scorched(b)));
        for (const m of bodies.filter((x) => x.parent === b.key)) swap(m.key, once(m.key, mark, () => scorched(m)));
      }
      swap('0', main);
      const shell = once(SHELL_KEY, mark, () => ({
        id: `${sys.id}#${SHELL_KEY}`, key: SHELL_KEY, type: 'remnant', name: old.name, parent: null, radius: 1, boundary: 0, clearance: 0, arrive: 1, mode: 'free', hidden: false, orbit: null,
        axis: [0, 0, 0, 1], spin: 0, seed: hash(r.seed, 14), nova: { at: r.at + NOVA.flash * TIME_SCALE, v, r0: old.radius, near },
      } as Body));
      bodies.push(shell);
    }
  });
  sys.bodies = bodies; sys.byKey = new Map(bodies.map((b) => [b.key, b])); sys.star = star; f.stage = stageAt(f, t);
}
/** Keeps the size of the growing shell up to date. */
export function breathe(sys: System, t: number) {
  const b = sys.byKey.get(SHELL_KEY); if (!b?.nova) return;
  b.radius = Math.max(1, shellRadius(b.nova.v, b.nova.r0, (t - b.nova.at) / TIME_SCALE)); b.arrive = b.radius * 1.35;
}

/** What remains in the place of a body that is gone: the belt of its debris, its planet, what it fell on, or the star. */
export function heirKey(sys: System, key: string): string {
  if (sys.byKey.has(key)) return key;
  if (sys.byKey.has(`d${key}`)) return `d${key}`;
  for (const r of sys.fate?.recs ?? []) if (r.kind === 'impact' && r.b && (r.a === key || key.startsWith(r.a + '.')) && sys.byKey.has(r.b)) return r.b;
  const parent = /^(\d+)\.\d+$/.exec(key)?.[1];
  return parent ? heirKey(sys, parent) : '0';
}

// ---- How it looks ----
export interface Look {
  /** Size and brightness of a star against normal. */
  scale: number; gain: number;
  /** Planets: glow of the whole surface, share that has fallen apart, glowing cracks and the side they face, opacity of a young ring. */
  burn: number; gone: number; rift: number; dir: V3 | null; ring: number;
  /** How far the burning has spread from the side of `dir` (by default: of the star). */
  spread: number;
}
export const PLAIN: Look = { scale: 1, gain: 1, burn: 0, gone: 0, rift: 0, dir: null, ring: 1, spread: 1 };
export interface Scene {
  looks: Map<string, Look>;
  /** Extra light of an explosion, 0 without one. */
  flash: number;
  /** Seconds after the hit, the body that was hit and the direction the other one came from. */
  hit: { key: string; s: number; dir: V3; size: number; seed: number } | null;
  visitors: { rec: EventRec; s: number }[];
  /** Planets torn apart a moment ago: seconds since then and the place relative to the star. */
  wrecks: { body: Body; s: number; at: V3 }[];
}
const CALM: Scene = { looks: new Map(), flash: 0, hit: null, visitors: [], wrecks: [] };
/** `recs`: events of the system, a coming one included. `pos`: places of its bodies relative to the star. */
export function sceneOf(sys: System | null, recs: EventRec[], t: number, pos: () => Map<string, V3>): Scene {
  if (!sys || !recs.length) return CALM;
  const out: Scene = { looks: new Map(), flash: 0, hit: null, visitors: [], wrecks: [] }, set = (k: string, l: Partial<Look>) => out.looks.set(k, { ...(out.looks.get(k) ?? PLAIN), ...l });
  for (const r of recs) {
    const s = age(r, t);
    if (r.kind === 'aliens') { if (s > -4 && s < ALIENS.time) out.visitors.push({ rec: r, s }); }
    else if (r.kind === 'comet') { if (s >= 0 && s < COMET.time) set(COMET_KEY, { gain: smooth(0, 6, s) * smooth(COMET.time, COMET.time - 45, s) }); }
    else if (r.kind === 'nova') {
      if (s < NOVA.flash) {
        // The star swings, then falls into itself.
        const w = smooth(-24, -4, s), beat = Math.sin(s * 1.9) * Math.sin(s * 0.83 + 1) + 0.4 * Math.sin(s * 4.3), c = smooth(0, NOVA.flash, s);
        set('0', { scale: 1 + 0.035 * w * beat * (1 - c) - 0.8 * c ** 2.2, gain: 1 + 0.42 * w * beat * (1 - c) + 2.4 * c ** 3 });
      } else {
        const q = s - NOVA.flash; out.flash = novaLight(q);
        const base = sys.fate?.base; if (!base) continue;
        const { near, v } = reachOf(base);
        for (const b of base) if (b.orbit && b.planet) {
          const root = b.parent ? base.find((x) => x.key === b.parent) : b, w = q - (root?.orbit?.a ?? 0) / v; if (w < -6 || w > 260) continue;
          const lost = (root?.orbit?.a ?? 0) < near;
          if (lost && !b.parent) { set(`d${b.key}`, { ring: smooth(3, 160, w) }); if (w >= 0 && w < 40) out.wrecks.push({ body: b, s: w, at: qRot(sys.tilt, orbitPos(b.orbit, t)) }); }
          set(b.key, { burn: w < 0 ? 0.3 * smooth(-6, 0, w) : lost ? 1 : Math.exp(-w / 55), spread: w < 0 ? 0.45 : clamp(0.45 + w / 5), gone: lost ? smooth(0, 4.5, w) : 0 });
        }
      }
    } else if (r.kind === 'impact' && r.a && r.b) {
      const T = impactTime(r), h = s - T, p = pos(), A = p.get(r.a), B = p.get(r.b); if (!B) continue;
      if (h < IMPACT.gone && A) {
        const dir = norm(sub(A, B)), R = sys.byKey.get(r.b)!.radius, close = clamp((R * 2.4) / Math.max(1, len(sub(A, B)) - R)); // tides grow quickly with closeness
        const k = clamp(Math.pow(close, 1.7) * 1.05); set(r.b, { rift: Math.max(k, h > 0 ? 1 : 0), dir, burn: h > 0 ? 1 : 0, spread: clamp(h / (IMPACT.gone * 0.95)) }); set(r.a, { rift: clamp(k * 1.4), dir: mul(dir, -1), burn: 0.8 * smooth(-3, 1.5, h), gone: 0.75 * smooth(1, IMPACT.gone, h) });
      } else if (h >= IMPACT.gone && h < 400) set(r.b, { burn: Math.exp(-(h - IMPACT.gone) / 42), ring: smooth(IMPACT.gone, 75, h) });
      if (h > -0.05 && h < 90) { const g = new Rng(hash(r.seed, 51)); out.hit = { key: r.b, s: h, dir: A ? norm(sub(A, B)) : norm(hitDir.get(r) ?? g.dir()), size: clamp((sys.fate?.base.find((x) => x.key === r.a)?.radius ?? 1e3) / (sys.byKey.get(r.b)?.radius ?? 1e3), 0.12, 1), seed: r.seed }; if (A) hitDir.set(r, norm(sub(A, B))); }
    }
  }
  return out;
}
/** Direction of the last blow, kept while its fragments fly. */
const hitDir = new WeakMap<EventRec, V3>();
