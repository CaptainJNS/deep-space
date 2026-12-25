import { add, angleBetween, clamp, cross, dot, len, mad, mul, norm, perp, qAxis, qConj, qLook, qMul, qRot, sub, TAU, type Quat, type V3 } from '../core/math';
import { hash, Rng } from '../core/rng';
import { TIME_SCALE } from '../core/time';
import { Noise } from './noise';
import { bound, buildTree, edgePlanes, geodesic, partDistance, qUpTo, treeDistance, type Part, type Shape, type Tree } from './solids';
import type { Body, MegaParams, MegaState, MegaType } from './types';

/** Shares of the states, per cent. */
export const STATE_SHARES: [MegaState, number][] = [['intact', 50], ['unfinished', 30], ['destroyed', 20]];
const METALS: V3[] = [[0.30, 0.31, 0.33], [0.36, 0.31, 0.25], [0.24, 0.29, 0.34], [0.40, 0.38, 0.35], [0.33, 0.25, 0.22], [0.23, 0.27, 0.24]];
/** How a structure looks and what happened to it. Its own random numbers: places in the world do not depend on them. */
export function megaParams(seed: number): MegaParams {
  const r = new Rng(hash(seed, 92));
  const design = r.int(0, 2) as MegaParams['design'], state = r.weighted(STATE_SHARES);
  return { design, state, wear: r.range(0.35, 1), v: r.f(), tint: r.pick(METALS), turn: r.range(360, 480) };
}
/** World radians per world second: only working structures turn. */
export const megaSpin = (p: MegaParams) => (p.state === 'intact' ? TAU / (p.turn * TIME_SCALE) : 0);

/** Materials, see the shader in bodies/mega.ts. */
export const M = { hull: 0, panel: 1, rib: 2, land: 3, mirror: 4, strip: 5, scaffold: 6, nozzle: 7, city: 8, node: 9, burnt: 10 } as const;
/** Everything that only moves for show stays this close to the solid surfaces, in radii. */
export const MARGIN = 0.014;
/** The approach boundary runs this far from every solid surface: just above the bulges of the picture, so every opening that looks passable is. */
export const SKIN = 0.005;
export const SWARM_PANEL = 0.024;

/** Parts that turn together around an axis of the structure. `ghost`: small carriages that never leave the margin, not solid. */
export interface Group { axis: V3; rate: number; parts: Part[]; tree: Tree; ghost: boolean }
/** A torn-off piece. It drifts to and fro around its place and pushes the ship away gently, like an asteroid. */
export interface Chunk { c: V3; h: V3; drift: V3; w: number; ph: number; ax: V3; tw: number; seed: number }
/** A ring that keeps the light of the star from what lies behind it. */
export interface Band { group: number; n: V3; /** Direction of the first sector and the one a quarter of a turn later. */ x: V3; z: V3; r: number; half: number; /** 1 where the ring is closed, by sector. */ mask: number[] }
export interface MegaModel {
  params: MegaParams; groups: Group[]; chunks: Chunk[]; bands: Band[];
  /** Pairs of points between which electricity leaps, with their group. */
  arcs: { g: number; a: V3; b: V3 }[];
  /** Flames: where from, direction, radius at the start and at the end, length. */
  jets: { g: number; c: V3; d: V3; r0: number; r1: number; l: number }[];
  /** Films of light inside a gate: height, radius to the corners, number of corners. */
  films: { g: number; y: number; r: number; n: number }[];
  /** Places where the structure was broken, for soot: direction or point and size. */
  wounds: { c: V3; r: number }[];
}

export const RING_SECTORS = 48;

class Builder {
  readonly out: MegaModel;
  constructor(readonly p: MegaParams, readonly r: Rng) { this.out = { params: p, groups: [], chunks: [], bands: [], arcs: [], jets: [], films: [], wounds: [] }; }
  group(axis: V3 = [0, 1, 0], rate = 1, ghost = false) { this.out.groups.push({ axis: norm(axis), rate, parts: [], tree: null, ghost }); return this.out.groups.length - 1; }
  add(g: number, m: number, s: Shape, c: V3 = [0, 0, 0], q: Quat = [0, 0, 0, 1]) {
    const { bc, br } = bound(s, c, q);
    this.out.groups[g].parts.push({ s, c, q, m, bc, br, rnd: this.r.f(), life: false });
  }
  box(g: number, m: number, c: V3, h: V3, q: Quat = [0, 0, 0, 1]) { this.add(g, m, { k: 'box', h }, c, q); }
  /** A box standing on a surface whose outward normal is `n`. */
  block(g: number, m: number, c: V3, n: V3, h: V3, twist?: V3) { this.box(g, m, c, h, qUpTo(n, twist)); }
  beam(g: number, m: number, a: V3, b: V3, w: number, hgt = w, up: V3 = mad(a, b, 1)) {
    const d = sub(b, a), l = len(d); if (l < 1e-5) return;
    this.box(g, m, mul(add(a, b), 0.5), [w / 2, hgt / 2, l / 2], qLook(mul(d, 1 / l), norm(up, [0, 1, 0])));
  }
  turn(g: number, m: number, p: [number, number][], a = Math.PI, at = 0, q: Quat = [0, 0, 0, 1], c: V3 = [0, 0, 0]) { this.add(g, m, { k: 'turn', p, a }, c, qMul(q, qAxis([0, 1, 0], -at))); }
  /** A belt of a sphere between two angles from the axis `n`. */
  zone(g: number, m: number, n: V3, a0: number, a1: number, r: number, t: number, a = Math.PI, at = 0) {
    const k = Math.max(1, Math.ceil((a1 - a0) / 0.07)), p: [number, number][] = [];
    for (let i = 0; i <= k; i++) { const x = a0 + ((a1 - a0) * i) / k; p.push([Math.sin(x) * (r + t), Math.cos(x) * (r + t)]); }
    for (let i = k; i >= 0; i--) { const x = a0 + ((a1 - a0) * i) / k; p.push([Math.sin(x) * (r - t), Math.cos(x) * (r - t)]); }
    this.turn(g, m, p, a, at, qUpTo(n));
  }
  cell(g: number, m: number, v: V3[], r: number, t: number, shrink = 1, c: V3 = [0, 0, 0], q: Quat = [0, 0, 0, 1]) {
    let u: V3 = [0, 0, 0]; for (const x of v) u = add(u, x); u = norm(u);
    const w = shrink === 1 ? v : v.map((x) => norm(add(mul(u, 1 - shrink), mul(x, shrink))));
    this.add(g, m, { k: 'cell', v: w, n: edgePlanes(w), r, t }, c, q);
  }
  hex(g: number, m: number, c: V3, n: V3, r: number, t: number, twist?: V3) { this.add(g, m, { k: 'hex', r, t }, c, qUpTo(n, twist)); }

  /** A beam that was bent: it starts along `d` and curls towards `to`. */
  bent(g: number, a: V3, d: V3, to: V3, l: number, w: number) {
    let p = a, u = norm(d); const n = 3 + Math.floor(this.r.f() * 2);
    for (let i = 0; i < n; i++) { const e = mad(p, u, l / n); this.beam(g, M.burnt, p, e, w * (1 - 0.12 * i), w * 0.7, to); p = e; u = norm(mad(u, to, 0.55)); }
  }
  /** Thin lattice tower. */
  tower(g: number, a: V3, b: V3, w: number, th = 0.0022) {
    const d = norm(sub(b, a)), x = perp(d), y = cross(d, x), l = len(sub(b, a)), n = Math.max(2, Math.round(l / (w * 1.6)));
    const at = (i: number, k: number): V3 => { const s = (k * TAU) / 3; return add(mad(a, d, (l * i) / n), add(mul(x, w * 0.58 * Math.cos(s)), mul(y, w * 0.58 * Math.sin(s)))); };
    for (let k = 0; k < 3; k++) { this.beam(g, M.scaffold, at(0, k), at(n, k), th, th); for (let i = 0; i < n; i++) this.beam(g, M.scaffold, at(i, k), at(i + 1, (k + 1) % 3), th * 0.7, th * 0.7); }
  }
  /** Building material waiting next to the site. */
  parked(g: number, c: V3, n: V3, size: number) {
    const x = perp(n), z = cross(x, n), k = this.r.int(2, 4);
    for (let i = 0; i < k; i++) for (let j = 0; j < 2; j++) if (this.r.chance(0.85)) this.block(g, this.r.chance(0.5) ? M.hull : M.panel, add(c, add(mul(x, (i - (k - 1) / 2) * size * 1.25), mul(z, (j - 0.5) * size * 1.7))), n, [size * 0.5, size * this.r.range(0.18, 0.4), size * 0.7], x);
  }
  chunk(c: V3, size: number, flat = true) {
    const { r } = this, l = size * r.range(0.7, 1.4), h: V3 = r.chance(0.3) ? [l * 0.16, l * 0.13, l * 1.5] : [l * r.range(0.5, 0.9), flat ? size * r.range(0.08, 0.2) : l * 0.5, l * r.range(0.5, 1)];
    this.out.chunks.push({ c, h, drift: mul(r.dir(), size * r.range(0.3, 0.8)), w: TAU / (r.range(500, 1100) * TIME_SCALE), ph: r.range(0, TAU), ax: r.dir(), tw: ((r.chance(0.5) ? 1 : -1) * TAU) / (r.range(300, 1200) * TIME_SCALE), seed: r.seed() });
  }
  /** Debris that keeps clear of everything solid and inside `max` radii. */
  cloud(n: number, near: () => V3, lo: number, hi: number, max = 1.1) {
    for (let i = 0, made = 0; i < n * 6 && made < n; i++) {
      const size = lo * Math.pow(hi / lo, this.r.f() ** 1.6), c = near();
      if (len(c) + size * 2.6 > max) continue;
      if (this.out.groups.some((g) => !g.ghost && nearest(g.parts, c, size * 2.8))) continue;
      this.chunk(c, size); made++;
    }
  }
  /** A few preserved parts still have power. */
  awaken(n: number, ok: (p: Part) => boolean) {
    const all = this.out.groups.flatMap((g) => g.parts).filter(ok);
    for (let i = 0; i < n && all.length; i++) all.splice(Math.floor(this.r.f() * all.length), 1)[0].life = true;
  }
  done(): MegaModel { for (const g of this.out.groups) g.tree = buildTree(g.parts); return this.out; }
}
const nearest = (parts: Part[], c: V3, d: number) => parts.some((p) => len(sub(p.bc, c)) - p.br < d && partDistance(p, c) < d);
const polar = (n: V3, a: number, t: number): V3 => { const x = perp(n), y = cross(n, x); return add(mul(n, Math.cos(a)), mul(add(mul(x, Math.cos(t)), mul(y, Math.sin(t))), Math.sin(a))); };
const jitter = (r: Rng, u: V3, a: number) => polar(u, a * Math.sqrt(r.f()), r.range(0, TAU));

/** What is missing from a sphere-like shell: nothing, a front that has not been reached yet, or breaches. */
function damage(b: Builder, seed: number, share: number) {
  const { r, p } = b, noise = new Noise(seed & 0xffff), front = r.dir(), at = (u: V3, f: number) => noise.at(u[0] * f + 9, u[1] * f, u[2] * f);
  const wounds = p.state === 'destroyed' ? Array.from({ length: r.int(2, 4) }, () => ({ u: r.dir(), a: r.range(0.28, 0.6) * (0.6 + 0.5 * p.wear) })) : [];
  // The share of the shell that is finished decides how far the front has come.
  const th = 1 - 2 * share;
  const depth = (u: V3) => (p.state === 'unfinished' ? dot(u, front) + 0.34 * at(u, 3.1) - th : p.state === 'destroyed' ? Math.min(1, ...wounds.map((w) => angleBetween(u, w.u) - w.a * (1 + 0.45 * at(u, 4.3)))) : 1);
  return { front, wounds, /** Positive where the shell stands; the distance to the edge, roughly in radians. */ depth, stands: (u: V3) => depth(u) > 0 };
}

// ---- Dyson spheres ----
export function dysonHoles(r: Rng) {
  const dirs: V3[] = [];
  for (let i = 0; i < 400 && dirs.length < 7; i++) { const d = r.dir(); if (dirs.every((e) => dot(d, e) < 0.42)) dirs.push(d); }
  return dirs;
}
function dyson(b: Builder, seed: number) {
  const { r, p, out } = b, D = damage(b, seed, r.range(0.4, 0.62)), g = b.group(), done = p.state === 'intact';
  const missing: V3[][] = [];
  const shell = (geo: number, R: number, t: number, open: (u: V3, v: V3[]) => boolean, group = g) => {
    const w = (2.2 / geo) * 0.5;
    for (const v of geodesic(geo).cell) {
      let u: V3 = [0, 0, 0]; for (const x of v) u = add(u, x); u = norm(u);
      if (open(u, v)) continue;
      if (!D.stands(u)) { missing.push(v); continue; }
      const edge = D.depth(u);
      // At the edge of a breach the plates are torn open.
      if (p.state === 'destroyed' && edge < w * 1.1 && r.chance(0.6)) { const q = qAxis(norm(cross(u, r.dir())), r.range(0.12, 0.5)), c = mul(u, R * 1.0); b.cell(group, M.burnt, v, R, t, 0.93, sub(mad(c, u, r.range(0, 0.02)), qRot(q, mul(u, R))), q); continue; }
      b.cell(group, M.panel, v, R, t);
      if (r.chance(0.16)) { const n = mul(u, R + t + 0.004); b.block(group, M.hull, n, u, [r.range(0.012, 0.03), 0.006, r.range(0.012, 0.03)], r.dir()); }
    }
  };
  const frame = (R: number, w: number, keep: number) => {
    const seen = new Set<string>();
    for (const v of missing) for (let i = 0; i < v.length; i++) {
      const a = v[i], c = v[(i + 1) % v.length], k = [a, c].map((x) => x.map((y) => Math.round(y * 1e4)).join()).sort().join('|');
      if (seen.has(k)) continue; seen.add(k);
      const m = norm(add(a, c)), deep = -D.depth(m);
      if (p.state === 'unfinished') { if (r.chance(keep * clamp(1.25 - deep * 0.8, 0.12, 1))) b.beam(g, M.rib, mul(a, R), mul(c, R), w, w, m); }
      else if (deep < 0.22 && r.chance(0.35)) b.beam(g, M.burnt, mul(a, R), mul(c, R), w, w, m);
      else if (deep < 0.3 && r.chance(0.1)) b.bent(g, mul(a, R), sub(c, a), mul(m, r.chance(0.5) ? 1 : -1), 0.16, w * 1.3);
    }
  };
  if (p.design === 0) {
    // A closed shell with a few round openings behind heavy rims.
    const holes = dysonHoles(new Rng(seed)), half = 0.3;
    shell(8, 0.99, 0.006, (_, v) => v.some((x) => holes.some((h) => angleBetween(x, h) < half + 0.012)));
    for (const h of holes) {
      const whole = p.state === 'intact' || [0, 1, 2, 3, 4, 5, 6, 7].every((i) => D.stands(polar(h, half + 0.09, (i * TAU) / 8)));
      if (whole) { b.zone(g, M.hull, h, half - 0.004, half + 0.175, 0.991, 0.013); b.zone(g, M.strip, h, half + 0.03, half + 0.05, 1.006, 0.002); }
      else for (let i = 0; i < 16; i++) { const a = ((i + 0.5) * TAU) / 16, q = qUpTo(h), u = qRot(q, [Math.sin(half + 0.08) * Math.cos(a), Math.cos(half + 0.08), Math.sin(half + 0.08) * Math.sin(a)]); if (D.stands(u)) b.zone(g, M.hull, h, half - 0.004, half + 0.175, 0.991, 0.013, TAU / 32.2, a); }
      if (done) for (let i = 0; i < 3; i++) { const t = r.range(0, TAU), w = r.range(0.7, 1.6); out.arcs.push({ g, a: mul(polar(h, half - 0.005, t), 0.99), b: mul(polar(h, half - 0.005, t + w), 0.99) }); }
    }
    // Trunk lines from rim to rim
    for (let i = 0; i < holes.length; i++) for (let j = i + 1; j < holes.length; j++) {
      const a = holes[i], c = holes[j], ang = angleBetween(a, c); if (ang > 1.75 || ang < half * 2 + 0.4) continue;
      const n = norm(cross(a, c)), mid = norm(add(a, c)), s = (ang - half * 2 - 0.36) / 2;
      if (s > 0.05 && [-1, -0.5, 0, 0.5, 1].every((k) => D.stands(qRot(qAxis(n, k * s), mid)))) b.turn(g, M.strip, [[0.996, -0.01], [1.006, -0.01], [1.006, 0.01], [0.996, 0.01]], s, 0, qMul(qUpTo(n), qAxis([0, 1, 0], yawTo(n, mid))));
    }
    if (p.state !== 'intact') frame(0.99, 0.009, 1);
  } else if (p.design === 1) {
    // Great ribs that carry triangular panels, half of the windows left open
    const G = geodesic(3), R = 0.985, big = new Set(geodesic(1).v.map((x) => x.map((y) => Math.round(y * 1e3)).join())), key = (u: V3) => u.map((y) => Math.round(y * 1e3)).join();
    const fan = new Noise(seed & 0xfff), panels = (u: V3) => fan.at(u[0] * 2.4, u[1] * 2.4 + 5, u[2] * 2.4) + 0.12 > 0;
    for (const [i, j] of G.edge) {
      const a = G.v[i], c = G.v[j], m = norm(add(a, c)), s = D.depth(m), w = 0.02;
      if (p.state === 'unfinished' && s < -0.35 && !r.chance(0.35)) continue;
      if (p.state === 'destroyed' && s < 0) { if (r.chance(0.3)) b.bent(g, mul(D.stands(a) ? a : c, R), D.stands(a) ? sub(c, a) : sub(a, c), mul(m, r.chance(0.6) ? 1 : -0.8), 0.3, w); continue; }
      // Two chords with a gap between them, tied together: a girder instead of a stick
      b.beam(g, M.rib, mul(a, R), mul(c, R), w, w, m); b.beam(g, M.rib, mul(a, R - 0.05), mul(c, R - 0.05), w * 0.6, w * 0.6, m);
      for (let k = 0; k < 5; k++) { const x = (k + 0.5) / 5, y = (k + (k % 2 ? 0 : 1)) / 5; b.beam(g, M.rib, mul(add(mul(a, 1 - x), mul(c, x)), R - 0.004), mul(add(mul(a, 1 - y), mul(c, y)), R - 0.05), 0.006, 0.006, cross(m, sub(c, a))); }
      if (done && r.chance(0.1)) out.arcs.push({ g, a: mul(a, R + 0.004), b: mul(c, R + 0.004) });
    }
    G.v.forEach((u) => { if (p.state !== 'destroyed' ? D.depth(u) > -0.45 || r.chance(0.3) : D.stands(u)) { const s = big.has(key(u)) ? 0.045 : 0.026; b.turn(g, M.node, [[0, -s], [s * 0.8, -s * 0.8], [s, 0], [s * 0.8, s * 0.8], [0, s]], Math.PI, 0, qUpTo(u), mul(u, R - 0.02)); } });
    for (const t of G.tri) {
      const v = t.map((i) => G.v[i]), u = norm(add(add(v[0], v[1]), v[2]));
      if (!panels(u)) continue;
      if (D.stands(u)) b.cell(g, M.panel, v, R - 0.006, 0.004, 0.9);
      else if (p.state === 'destroyed' && D.depth(u) > -0.12) { const q = qAxis(norm(cross(u, r.dir())), r.range(0.2, 0.6)); b.cell(g, M.burnt, v, R, 0.004, 0.75, sub(mul(u, R - 0.02), qRot(q, mul(u, R))), q); }
    }
  } else {
    // Twelve great petals around a shell of slats that turns the other way
    const inner = b.group([0, 1, 0], -0.8), I = geodesic(1), cap = 0.45;
    for (const u of I.v) {
      const d = D.depth(u);
      if (p.state === 'unfinished' && d < -0.25) { if (d > -0.8) for (let i = 0; i < 6; i++) { const a = (i * TAU) / 6; b.zone(g, M.rib, u, 0.06, cap, 0.985, 0.005, 0.012, a); } if (d > -0.8) b.zone(g, M.rib, u, cap - 0.015, cap, 0.985, 0.005); continue; }
      const whole = D.stands(u) && (p.state === 'intact' || d > 0.35);
      if (whole) { b.zone(g, M.panel, u, 0.07, cap, 0.985, 0.006); b.zone(g, M.hull, u, cap, cap + 0.03, 0.985, 0.013); b.zone(g, M.node, u, 0, 0.07, 0.99, 0.012); }
      else for (let i = 0; i < 10; i++) {
        const a = ((i + 0.5) * TAU) / 10, m = qRot(qUpTo(u), [Math.sin(0.3) * Math.cos(a), Math.cos(0.3), Math.sin(0.3) * Math.sin(a)]);
        if (D.stands(m)) { b.zone(g, M.panel, u, 0.07, cap, 0.985, 0.006, TAU / 20.1, a); b.zone(g, M.hull, u, cap, cap + 0.03, 0.985, 0.013, TAU / 20.1, a); } else if (r.chance(0.4)) b.zone(g, p.state === 'destroyed' ? M.burnt : M.rib, u, 0.07, cap * r.range(0.6, 1), 0.985, 0.005, 0.014, a);
      }
    }
    for (const [i, j] of I.edge) {
      const a = I.v[i], c = I.v[j], n = norm(cross(a, c)), m = norm(add(a, c)), d = D.depth(m), at = yawTo(n, m), Q = qMul(qUpTo(n), qAxis([0, 1, 0], at));
      if (d < (p.state === 'unfinished' ? -0.5 : 0)) { if (p.state === 'destroyed' && r.chance(0.5)) b.bent(g, mul(a, 0.985), sub(c, a), m, 0.5, 0.016); continue; }
      const s = angleBetween(a, c) / 2 - cap - 0.02;
      for (const y of [-0.05, 0.05]) b.turn(g, M.rib, [[0.975, y - 0.008], [0.993, y - 0.008], [0.993, y + 0.008], [0.975, y + 0.008]], s + 0.03, 0, Q);
      if (done && r.chance(0.6)) out.arcs.push({ g, a: mul(qRot(qAxis(n, s), m), 0.985), b: mul(qRot(qAxis(n, -s), m), 0.985) });
    }
    const slats = 11, R = 0.78;
    for (let k = 0; k < slats; k++) {
      const a0 = 0.16 + ((Math.PI - 0.32) * k) / slats, a1 = a0 + (Math.PI - 0.32) / slats * 0.62, mid = (a0 + a1) / 2;
      if (p.state === 'intact') { b.zone(inner, M.panel, [0, 1, 0], a0, a1, R, 0.006); continue; }
      for (let i = 0; i < 12; i++) { const a = ((i + 0.5) * TAU) / 12, u: V3 = [Math.sin(mid) * Math.cos(a), Math.cos(mid), Math.sin(mid) * Math.sin(a)]; if (D.stands(u)) b.zone(inner, M.panel, [0, 1, 0], a0, a1, R, 0.006, TAU / 24.1, a); else if (p.state === 'unfinished' || r.chance(0.2)) b.zone(inner, M.rib, [0, 1, 0], mid - 0.012, mid + 0.012, R, 0.004, TAU / 24.1, a); }
    }
    for (let i = 0; i < 12; i++) { const a = (i * TAU) / 12; if (p.state === 'destroyed' && r.chance(0.35)) continue; b.zone(inner, M.rib, [0, 1, 0], 0.12, Math.PI - 0.12, R - 0.012, 0.004, 0.012, a); }
    for (const y of [1, -1]) b.zone(inner, M.node, [0, y, 0], 0, 0.17, R, 0.014);
  }
  if (p.state === 'unfinished') {
    // Cranes and material along the front
    for (let i = 0, k = 0; i < 300 && k < 16; i++) { const u = r.dir(), d = D.depth(u); if (d < -0.12 || d > 0.02) continue; k++; const o = r.chance(0.6) ? 1 : -1; b.tower(g, mul(u, 0.985), mul(jitter(r, u, 0.05), 0.985 + o * r.range(0.05, 0.095)), 0.012); }
    for (let i = 0, k = 0; i < 300 && k < 12; i++) { const u = r.dir(), d = D.depth(u); if (d > -0.05 || d < -0.4) continue; k++; const c = mul(u, p.design === 2 ? 1.06 : r.chance(0.5) ? 1.07 : 0.9); b.parked(g, c, u, r.range(0.018, 0.034)); }
    b.awaken(9, (x) => x.m === M.panel && D.depth(norm(x.bc)) > 0.35);
  }
  if (p.state === 'destroyed') {
    out.wounds.push(...D.wounds.map((w) => ({ c: w.u, r: 2 * Math.sin(w.a / 2) })));
    b.cloud(110, () => { const w = r.pick(D.wounds), u = jitter(r, w.u, w.a * 1.5); return mul(u, 0.985 + r.gauss() * 0.07 + 0.03); }, 0.006, 0.055);
    b.awaken(6, (x) => x.m === M.panel && D.depth(norm(x.bc)) > 0.5);
  }
}
/** Angle around the axis `n` at which `mid` lies, in the frame of qUpTo(n). */
function yawTo(n: V3, mid: V3): number { const p = qRot(qConj(qUpTo(n)), mid); return -Math.atan2(p[2], p[0]); }

// ---- Ringworlds ----
function ring(b: Builder, g: number, R: number, w: number, wall: number, city: boolean, dmg: number) {
  const { r, p, out } = b, N = RING_SECTORS, th = 0.008, mask = new Array(N).fill(1) as number[], bare = new Array(N).fill(0) as number[];
  if (p.state === 'unfinished') { const from = r.int(0, N - 1), n = Math.round(N * r.range(0.32, 0.5) * dmg); for (let i = 0; i < n; i++) { mask[(from + i) % N] = 0; bare[(from + i) % N] = i < 2 || i > n - 3 || r.chance(0.8) ? 1 : 0; } for (let i = 2; i < 6; i++) if (r.chance(0.4)) { mask[(from - i + N) % N] = 0; bare[(from - i + N) % N] = 1; } }
  if (p.state === 'destroyed') for (let k = r.int(2, 4); k > 0; k--) { const from = r.int(0, N - 1), n = r.int(2, 3 + Math.round(4 * p.wear * dmg)); for (let i = 0; i < n; i++) mask[(from + i) % N] = 0; }
  if (mask.every((x) => !x)) mask[0] = 1;
  const half = Math.PI / N, at = (i: number) => (i + 0.5) * 2 * half, whole = mask.every((x) => x);
  const runs: [number, number][] = [];
  if (!whole) { let i = mask.findIndex((x, k) => x && !mask[(k - 1 + N) % N]); const stop = i; do { if (mask[i]) { let n = 0; while (mask[(i + n) % N] && n < N) n++; runs.push([i, n]); i = (i + n) % N; } else i = (i + 1) % N; } while (i !== stop); }
  const sweep = (f: (a: number, mid: number) => void) => { if (whole) f(Math.PI, 0); else for (const [i, n] of runs) f(n * half - 0.002, (i + n / 2) * 2 * half); };
  // Floor and walls in one piece; the inner side is land, and the walls keep the air in.
  sweep((a, mid) => {
    b.turn(g, M.land, [[R, -w], [R + th * 0.4, -w], [R + th * 0.4, w], [R, w]], a, mid);
    b.turn(g, M.hull, [[R + th * 0.4, -w - 0.004], [R + th, -w - 0.004], [R + th, w + 0.004], [R + th * 0.4, w + 0.004]], a, mid);
    for (const s of [-1, 1]) { b.turn(g, M.hull, box2(R - wall, R + th, s * (w + 0.002), 0.0035), a, mid); b.turn(g, M.strip, box2(R - wall - 0.002, R - wall, s * (w + 0.002), 0.0045), a, mid); }
    for (const y of [-0.55, 0, 0.55]) b.turn(g, M.rib, box2(R + th, R + th + 0.007, y * w, 0.006), a, mid);
  });
  const outward = (a: number): V3 => [Math.cos(a), 0, Math.sin(a)], along = (a: number): V3 => [-Math.sin(a), 0, Math.cos(a)];
  for (let i = 0; i < N; i++) if (mask[i]) for (let k = 0; k < 2; k++) {
    const a = at(i) + (k - 0.5) * half, u = outward(a);
    b.block(g, M.rib, mul(u, R + th + 0.004), u, [w * 0.98, 0.004, 0.005], along(a));
    if (city) {
      // Towers on the walls and blocks hanging below the floor
      for (const s of [-1, 1]) for (const e of [-0.3, 0.02, 0.33]) { const v = outward(a + e * half * 0.6), h = r.range(0.006, 0.026) * Math.min(1, wall / 0.05 + 0.35), c = mul(v, R - wall - h * 0.6); if (r.chance(0.72)) b.block(g, M.city, [c[0], s * (w + r.range(0, 0.005)), c[2]], v, [r.range(0.0025, 0.006), h, r.range(0.0025, 0.007)], along(a)); }
      for (const e of [-0.25, 0.25]) if (r.chance(0.55)) { const v = outward(a + e * half), h = r.range(0.005, 0.02), c = mul(v, R + th + 0.006 + h); b.block(g, M.city, [c[0], r.range(-0.8, 0.8) * w, c[2]], v, [r.range(0.005, 0.014), h, r.range(0.004, 0.011)], along(a)); }
    } else if (r.chance(0.4)) { const c = mul(u, R + th + 0.008); b.block(g, M.hull, [c[0], r.range(-0.7, 0.7) * w, c[2]], u, [0.012, 0.005, 0.016], along(a)); }
  }
  for (let i = 0; i < N; i++) if (!mask[i]) {
    if (bare[i]) {
      for (const y of [-w, w]) b.turn(g, M.rib, box2(R - wall * 0.1, R + th, y, 0.004), half, at(i));
      for (const k of [-0.5, 0.5]) { const u = outward(at(i) + k * half); b.block(g, M.rib, mul(u, R + 0.004), u, [w, 0.003, 0.003], along(at(i))); }
      if (r.chance(0.35)) { const a = at(i), u = outward(a), s = r.chance(0.5) ? 1 : -1; b.tower(g, [u[0] * R, s * w, u[2] * R], [u[0] * (R - r.range(0.03, 0.08)), s * w * 1.05, u[2] * (R - 0.05)], 0.012); }
      if (r.chance(0.22)) { const u = outward(at(i)); b.parked(g, mul(u, R + 0.05), u, r.range(0.014, 0.022)); }
    }
  }
  if (p.state === 'destroyed') {
    // Broken ends hang outwards or inwards
    for (const [i, n] of runs) for (const [k, s] of [[i, -1], [i + n, 1]] as const) {
      const a = k * 2 * half, u = outward(a), t = along(a), bend = r.range(0.12, 0.4) * (r.chance(0.6) ? 1 : -1), q = qAxis([0, 1, 0], s * bend), pivot = mul(u, R);
      const l = r.range(0.4, 0.9) * half, mid = a + s * l, Q = qMul(q, qAxis([0, 1, 0], -mid)), C = sub(pivot, qRot(q, pivot));
      b.add(g, M.burnt, { k: 'turn', p: box2(R, R + th, 0, w), a: l }, C, Q);
      for (let j = 0; j < 3; j++) b.bent(g, mad(mul(u, R + 0.004), [0, 1, 0], r.range(-1, 1) * w), mul(t, s), r.chance(0.5) ? u : mul(u, -1), 0.1, 0.007);
      out.wounds.push({ c: pivot, r: 0.16 });
    }
  }
  return mask;
}
const box2 = (r0: number, r1: number, y: number, h: number): [number, number][] => [[r0, y - h], [r1, y - h], [r1, y + h], [r0, y + h]];
function ringworld(b: Builder) {
  const { r, p, out } = b;
  if (p.design < 2) {
    const g = b.group(), city = p.design === 1, w = city ? 0.062 : 0.125, wall = city ? 0.075 : 0.022;
    ring(b, g, 0.99, w, wall, city, 1);
    if (p.state === 'intact') {
      const go = b.group([0, 1, 0], 2.4, true), back = b.group([0, 1, 0], -1.4, true);
      for (let i = 0; i < 26; i++) { const a = r.range(0, TAU), o = i % 2 ? go : back, u: V3 = [Math.cos(a), 0, Math.sin(a)]; b.block(o, M.strip, [u[0] * 1.007, (i % 2 ? 0.55 : -0.55) * w, u[2] * 1.007], u, [0.004, 0.0035, 0.018], [-u[2], 0, u[0]]); }
      for (let i = 0; i < 14; i++) { const a = r.range(0, TAU), l = r.range(0.25, 0.5), y = r.chance(0.5) ? w : -w, f = (x: number): V3 => [Math.cos(x) * (0.99 - wall), y, Math.sin(x) * (0.99 - wall)]; out.arcs.push({ g, a: f(a), b: f(a + l) }); }
    }
  } else {
    const n = p.v < 0.5 ? 2 : 3, base = r.dir(), side = perp(base), third = cross(base, side), turn = r.range(0.75, 1.2);
    for (let k = 0; k < n; k++) {
      const R = [0.99, 0.84, 0.70][k], w = [0.075, 0.066, 0.058][k], axis = k === 0 ? base : k === 1 ? norm(add(mul(base, Math.cos(turn)), mul(side, Math.sin(turn)))) : norm(add(mul(base, Math.cos(1.35)), mul(third, Math.sin(1.35))));
      const g = b.group([0, 1, 0], [1, -0.85, 0.78][k]);
      const mask = ring(b, g, R, w, 0.02, r.chance(0.3), k === 0 ? 1 : 0.8);
      // Everything was laid out around Y; now the ring takes its own tilt.
      const G = out.groups[g], q = qUpTo(axis);
      G.axis = axis;
      for (const o of G.parts) { o.c = qRot(q, o.c); o.q = qMul(q, o.q); o.bc = qRot(q, o.bc); }
      out.wounds.splice(0, out.wounds.length, ...out.wounds.map((x) => (x.r === 0.16 ? { c: qRot(q, x.c), r: 0.161 } : x)));
      out.bands.push({ group: g, n: axis, x: qRot(q, [1, 0, 0]), z: qRot(q, [0, 0, 1]), r: R, half: w + 0.004, mask });
      if (p.state === 'intact') for (let i = 0; i < 7; i++) { const a = r.range(0, TAU), l = r.range(0.2, 0.45), y = r.chance(0.5) ? w : -w, f = (x: number): V3 => qRot(q, [Math.cos(x) * (R - 0.02), y, Math.sin(x) * (R - 0.02)]); out.arcs.push({ g, a: f(a), b: f(a + l) }); }
    }
  }
  if (p.state === 'destroyed') { const w = out.wounds.filter((x) => len(x.c) > 0.3); b.cloud(90, () => { const o = r.pick(w); return add(mul(o.c, 1 + r.gauss() * 0.03), mul(r.dir(), 0.16 * r.f())); }, 0.004, 0.032); }
  if (p.state !== 'intact') b.awaken(p.state === 'unfinished' ? 12 : 8, (x) => x.m === M.hull || x.m === M.city || x.m === M.rib);
}

// ---- Stellar engines ----
function engine(b: Builder, seed: number) {
  const { r, p, out } = b, g = b.group(), done = p.state === 'intact', gone = p.state === 'destroyed', D = damage(b, seed, r.range(0.5, 0.68));
  const nozzle = (c: V3, R: number, l: number, ok: boolean) => {
    if (ok) { b.turn(g, M.hull, [[R * 0.55, l * 0.5], [R * 0.75, l * 0.5], [R * 0.72, l * 0.1], [R * 0.9, -l * 0.2], [R * 1.06, -l * 0.5], [R * 0.98, -l * 0.5], [R * 0.78, -l * 0.2], [R * 0.55, l * 0.1]], Math.PI, 0, undefined, c); b.turn(g, M.nozzle, [[0, l * 0.16], [R * 0.56, l * 0.16], [R * 0.56, l * 0.3], [0, l * 0.3]], Math.PI, 0, undefined, c); for (const y of [0.42, 0.24, 0]) b.turn(g, M.rib, box2(R * 0.72, R * 0.84, l * y, l * 0.025), Math.PI, 0, undefined, c); if (done) out.jets.push({ g, c: add(c, [0, -l * 0.35, 0]), d: [0, -1, 0], r0: R * 0.8, r1: R * 1.9, l: 1.5 }); }
    else if (!gone) { for (let i = 0; i < 8; i++) { const a = (i * TAU) / 8, x = Math.cos(a), z = Math.sin(a); b.beam(g, M.rib, add(c, [x * R * 0.7, l * 0.5, z * R * 0.7]), add(c, [x * R * 0.98, -l * 0.5, z * R * 0.98]), 0.006); } for (const y of [0.5, 0, -0.5]) b.turn(g, M.rib, box2(R * (0.84 - y * 0.28) - 0.004, R * (0.84 - y * 0.28) + 0.004, l * y, 0.004), Math.PI, 0, undefined, c); }
    else { for (let i = 0; i < 5; i++) if (r.chance(0.7)) b.turn(g, M.burnt, [[R * 0.7, l * 0.5], [R * 0.75, l * 0.5], [R * 0.75, l * r.range(-0.3, 0.2)], [R * 0.7, l * 0.1]], TAU / 11, (i * TAU) / 5, undefined, c); out.wounds.push({ c, r: R * 2.4 }); }
  };
  if (p.design === 0) {
    // Half a mirror: the star is pushed by its own light
    const half = 1.15, miss: V3[][] = [];
    for (const v of geodesic(9).cell) {
      let u: V3 = [0, 0, 0]; for (const x of v) u = add(u, x); u = norm(u);
      if (v.some((x) => Math.acos(clamp(x[1], -1, 1)) > half)) continue;
      if (D.stands(u)) { b.cell(g, M.mirror, v, 0.985, 0.0045, 0.985); if (r.chance(0.12)) b.block(g, M.hull, mul(u, 0.996), u, [r.range(0.01, 0.022), 0.006, r.range(0.01, 0.022)], r.dir()); } else miss.push(v);
    }
    for (const v of miss) for (let i = 0; i < v.length; i++) { const a = v[i], c = v[(i + 1) % v.length]; if (a[0] < c[0]) { const m = norm(add(a, c)); if (!gone ? r.chance(0.9) : r.chance(0.13)) b.beam(g, gone ? M.burnt : M.rib, mul(a, 0.985), mul(c, 0.985), 0.007, 0.007, m); } }
    for (let i = 0; i < 24; i++) { const a = ((i + 0.5) * TAU) / 24, u: V3 = [Math.sin(half) * Math.cos(a), Math.cos(half), Math.sin(half) * Math.sin(a)]; if (D.stands(u) || (!gone && r.chance(0.5))) { b.zone(g, M.hull, [0, 1, 0], half - 0.075, half + 0.03, 0.987, 0.013, TAU / 48.2, a); if (done || r.chance(0.5)) b.block(g, M.hull, mul(polarY(half + 0.05, a), 0.99), polarY(half + 0.05, a), [0.012, 0.03, 0.03], [0, 1, 0]); } }
    // Meridian girders on the back
    for (let i = 0; i < 12; i++) { const a = (i * TAU) / 12; if (D.stands(polarY(0.6, a))) b.zone(g, M.rib, [0, 1, 0], 0.1, half - 0.08, 1.002, 0.007, 0.012, a); }
    b.zone(g, M.node, [0, 1, 0], 0, 0.13, 1.0, 0.014);
    if (done) { out.jets.push({ g, c: [0, 0, 0], d: [0, -1, 0], r0: 0.06, r1: 0.6, l: 5 }); for (let i = 0; i < 12; i++) { const a = r.range(0, TAU), w = r.range(0.25, 0.6); out.arcs.push({ g, a: mul(polarY(half + 0.03, a), 0.987), b: mul(polarY(half + 0.03, a + w), 0.987) }); } }
  } else if (p.design === 1) {
    // A ring of accelerators around the star
    const n = r.int(8, 12), R = 0.9;
    for (let i = 0; i < n; i++) {
      const a = (i * TAU) / n, a2 = ((i + 1) * TAU) / n, u: V3 = [Math.cos(a), 0, Math.sin(a)], ok = D.stands(u), next = D.stands([Math.cos(a2), 0, Math.sin(a2)]), mid = a + Math.PI / n, both = ok && next, s = Math.PI / n;
      nozzle(add(mul(u, R), [0, -0.05, 0]), 0.085, 0.42, ok);
      if (both || !gone) for (const y of [0.1, -0.02]) b.turn(g, both ? M.hull : M.rib, box2(R - 0.02, R + 0.02, y, both ? 0.014 : 0.005), s, mid);
      if (both) { b.turn(g, M.strip, box2(R - 0.026, R - 0.02, 0.1, 0.008), s, mid); for (let k = 0; k < 6; k++) { const t0 = a + ((k + 0.1) * TAU) / n / 6, t1 = a + ((k + 0.9) * TAU) / n / 6; b.beam(g, M.rib, [Math.cos(t0) * R, -0.02, Math.sin(t0) * R], [Math.cos(t1) * R, 0.1, Math.sin(t1) * R], 0.008); } if (done) out.arcs.push({ g, a: [Math.cos(a) * R, 0.17, Math.sin(a) * R], b: [Math.cos(a2) * R, 0.17, Math.sin(a2) * R] }); }
      // Spokes bring matter from the star
      if (ok) { b.beam(g, M.rib, mul(u, R - 0.05), mul(u, 0.46), 0.016, 0.016, [0, 1, 0]); b.turn(g, M.nozzle, [[0, -0.02], [0.03, -0.03], [0.045, 0.02], [0, 0.02]], Math.PI, 0, qUpTo(u), mul(u, 0.45)); } else if (gone && r.chance(0.6)) b.bent(g, mul(u, R - 0.05), mul(u, -1), [0, r.chance(0.5) ? 1 : -1, 0], 0.3, 0.014);
    }
    if (p.state !== 'destroyed') b.turn(g, M.hull, box2(0.445, 0.475, 0, 0.012));
  } else {
    // A bowl of lattice with nozzles hung below it
    const G = geodesic(4), half = 1.22, R = 0.985, inBowl = (u: V3) => Math.acos(clamp(u[1], -1, 1)) < half;
    for (const [i, j] of G.edge) { const a = G.v[i], c = G.v[j], m = norm(add(a, c)); if (!inBowl(a) || !inBowl(c)) continue; if (D.stands(m) || (!gone && r.chance(0.5))) b.beam(g, M.rib, mul(a, R), mul(c, R), 0.013, 0.02, m); else if (gone && r.chance(0.25)) b.bent(g, mul(a, R), sub(c, a), m, 0.24, 0.013); }
    for (const u of G.v) if (inBowl(u) && D.stands(u)) { b.block(g, M.node, mul(u, R), u, [0.02, 0.018, 0.02]); if (r.chance(0.5)) b.zone(g, M.mirror, u, 0, 0.12, R - 0.02, 0.003); }
    for (let i = 0; i < 20; i++) { const a = ((i + 0.5) * TAU) / 20; if (!gone || D.stands(polarY(half, a))) b.zone(g, M.hull, [0, 1, 0], half - 0.01, half + 0.04, R, 0.012, TAU / 40.2, a); }
    const n = r.int(4, 6);
    for (let i = 0; i < n; i++) {
      const a = (i * TAU) / n, u: V3 = [Math.cos(a), 0, Math.sin(a)], c = add(mul(u, 0.5), [0, -0.52, 0]), ok = done || (gone ? r.chance(0.5) : i < n * 0.5); nozzle(c, 0.13, 0.34, ok);
      for (const k of [-0.22, 0.22]) { const e = mul(polarY(half + 0.02, a + k), R); if (!gone || ok) b.beam(g, M.rib, add(c, [0, 0.17, 0]), e, 0.014, 0.014, [0, 1, 0]); }
      const a2 = ((i + 1) * TAU) / n; if (!gone || r.chance(0.4)) b.beam(g, M.rib, add(c, [0, 0.12, 0]), [Math.cos(a2) * 0.5, -0.4, Math.sin(a2) * 0.5], 0.012);
      if (done) out.arcs.push({ g, a: add(c, [0, 0.17, 0]), b: [Math.cos(a2) * 0.5, -0.35, Math.sin(a2) * 0.5] });
    }
  }
  if (p.state === 'unfinished') {
    for (let i = 0; i < 9; i++) { const u = norm([r.gauss(), Math.abs(r.gauss()) * (p.design === 1 ? 0.02 : 0.6), r.gauss()]); b.parked(g, mul(u, 1.055), u, r.range(0.018, 0.032)); }
    for (let i = 0, k = 0; i < 200 && k < 10; i++) { const u: V3 = p.design === 1 ? norm([r.gauss(), 0, r.gauss()]) : polarY(r.range(0.2, 1.1), r.range(0, TAU)); if (Math.abs(D.depth(u)) > 0.12) continue; k++; const R = p.design === 1 ? 0.92 : 0.985; b.tower(g, mul(u, R), add(mul(u, R + 0.06), [0, r.range(0, 0.06), 0]), 0.013); }
    b.awaken(8, (x) => x.m === M.hull || x.m === M.mirror);
  }
  if (gone) {
    const w = D.wounds.filter((x) => p.design === 1 || x.u[1] > -0.2);
    out.wounds.push(...w.map((x) => ({ c: x.u, r: 2 * Math.sin(x.a / 2) })));
    b.cloud(80, () => { const o = w.length ? r.pick(w).u : r.dir(), u = jitter(r, p.design === 1 ? norm([o[0], 0, o[2]]) : o, 0.6); return mul(u, 0.93 + r.gauss() * 0.08); }, 0.006, 0.045);
    b.awaken(5, (x) => x.m === M.hull || x.m === M.mirror);
  }
}
const polarY = (a: number, t: number): V3 => [Math.sin(a) * Math.cos(t), Math.cos(a), Math.sin(a) * Math.sin(t)];

// ---- Stations ----
function station(b: Builder, seed: number) {
  const { r, p, out } = b, g = b.group(), done = p.state === 'intact', gone = p.state === 'destroyed', D = damage(b, seed, r.range(0.45, 0.65));
  if (p.design === 0) {
    // A ball with a wide shaft from pole to pole and a wall of towers around the middle, built of blocks around decks
    const S = 0.25, edge = [Math.asin(S / 0.99), 0.72, 1.12, Math.PI / 2], n = 16;
    for (const s of [1, -1]) for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) * TAU) / n, m = (edge[k] + edge[k + 1]) / 2, u: V3 = [Math.sin(m) * Math.cos(a), s * Math.cos(m), Math.sin(m) * Math.sin(a)], gap = 0.006, pts: [number, number][] = [];
      if (D.stands(u)) {
        for (let j = 0; j <= 5; j++) { const x = edge[k] + gap + ((edge[k + 1] - edge[k] - 2 * gap) * j) / 5; pts.push([Math.sin(x) * 0.985, s * Math.cos(x) * 0.985]); }
        for (let j = 5; j >= 0; j--) { const x = edge[k] + gap + ((edge[k + 1] - edge[k] - 2 * gap) * j) / 5; pts.push([Math.max(Math.sin(x) * 0.86, S + 0.01), s * Math.cos(x) * 0.86]); }
        b.turn(g, M.hull, pts, Math.PI / n - gap, a);
        if (r.chance(0.5)) { const v = jitter(r, u, 0.12); b.block(g, r.chance(0.5) ? M.city : M.hull, mul(v, 0.99), v, [r.range(0.02, 0.06), 0.012, r.range(0.02, 0.06)], r.dir()); }
      } else if (!gone) { for (const x of [-1, 1]) b.turn(g, M.rib, [[Math.sin(edge[k]) * 0.98, s * Math.cos(edge[k]) * 0.98], [Math.sin(edge[k + 1]) * 0.98, s * Math.cos(edge[k + 1]) * 0.98], [Math.sin(edge[k + 1]) * 0.955, s * Math.cos(edge[k + 1]) * 0.955], [Math.sin(edge[k]) * 0.955, s * Math.cos(edge[k]) * 0.955]], 0.012, a + (x * Math.PI) / n); } else if (r.chance(0.5)) b.bent(g, mul(u, 0.88), r.dir(), u, 0.2, 0.016);
    }
    const cut = (f: (a: number) => void) => { for (let i = 0; i < n; i++) { const a = ((i + 0.5) * TAU) / n; if (done || r.chance(gone ? 0.75 : 0.8)) f(a); } };
    if (done) b.turn(g, M.rib, box2(S, S + 0.016, 0, 0.955)); else cut((a) => b.turn(g, M.rib, box2(S, S + 0.016, 0, 0.94), Math.PI / n, a));
    for (const y of [-0.55, -0.28, 0, 0.28, 0.55]) { const R = Math.sqrt(0.84 ** 2 - y * y); if (y === 0 || !done) cut((a) => b.turn(g, y === 0 ? M.hull : M.city, box2(S + 0.02, y === 0 ? 0.95 : R, y, 0.012), Math.PI / n + 0.002, a)); }
    for (const y of [0.6, 0.2, -0.2, -0.6]) b.turn(g, M.strip, box2(S - 0.006, S, y, 0.012));
    for (let i = 0; i < 2 * n; i++) {
      const a = ((i + 0.5) * Math.PI) / n, u: V3 = [Math.cos(a), 0, Math.sin(a)], h = [0.05, 0.085, 0.06, 0.11][i % 4] * r.range(0.8, 1.1); if (!done && !D.stands(u)) continue;
      b.turn(g, M.hull, box2(0.95, 1.012, 0, 0.075), Math.PI / (2 * n) - 0.002, a); b.block(g, M.city, mul(u, 1.012 + h / 2), u, [0.05, h / 2, 0.05 + 0.03 * (i % 3)], [-u[2], 0, u[0]]); if (i % 2) b.block(g, M.strip, mul(u, 1.012 + h), u, [0.03, 0.003, 0.004], [-u[2], 0, u[0]]);
    }
    if (done) { const go = b.group([0, 1, 0], -5, true); for (let i = 0; i < 26; i++) { const a = r.range(0, TAU), u: V3 = [Math.cos(a), 0, Math.sin(a)]; b.block(go, M.strip, add(mul(u, 1.135), [0, r.range(-0.05, 0.05), 0]), u, [0.008, 0.005, 0.02], [-u[2], 0, u[0]]); } for (let i = 0; i < 8; i++) { const a = r.range(0, TAU), y = r.chance(0.5) ? 0.95 : -0.95, w = r.range(1.2, 3); out.arcs.push({ g, a: [Math.cos(a) * S, y, Math.sin(a) * S], b: [Math.cos(a + w) * S, y, Math.sin(a + w) * S] }); } }
  } else if (p.design === 1) {
    // A spindle with wheels
    const prof: [number, number][] = [[0, -1], [0.03, -0.99], [0.05, -0.86], [0.12, -0.8], [0.15, -0.55], [0.1, -0.48], [0.1, 0.36], [0.2, 0.46], [0.22, 0.7], [0.12, 0.8], [0.04, 0.9], [0.025, 0.99], [0, 1]];
    const cutAt = gone ? r.range(-0.4, 0.2) : 9;
    if (done) b.turn(g, M.hull, prof);
    else for (let i = 0; i < prof.length - 1; i++) { const [x0, y0] = prof[i], [x1, y1] = prof[i + 1], m = (y0 + y1) / 2; if (gone ? Math.abs(m - cutAt) > 0.2 || i % 2 === 0 : y0 < 0.4 || r.chance(0.4)) { const k = y1 - y0 > 0.5 ? 4 : 1; for (let j = 0; j < k; j++) { const a = y0 + ((y1 - y0) * j) / k, c = y0 + ((y1 - y0) * (j + 1)) / k, xa = x0 + ((x1 - x0) * j) / k, xc = x0 + ((x1 - x0) * (j + 1)) / k; if (gone && Math.abs((a + c) / 2 - cutAt) < 0.12) continue; b.turn(g, M.hull, [[0, a], [Math.max(xa, 1e-3), a], [Math.max(xc, 1e-3), c], [0, c]]); } } else for (let j = 0; j < 6; j++) { const a = (j * TAU) / 6; b.beam(g, M.rib, [Math.cos(a) * x0, y0, Math.sin(a) * x0], [Math.cos(a) * x1, y1, Math.sin(a) * x1], 0.01); } }
    const wheels = [[0.66, -0.2, 0.05, 1], [0.5, 0.14, 0.04, -0.85], [0.42, 0.62, 0.035, 0.7]] as const, nW = p.v < 0.4 ? 2 : 3;
    for (let w = 0; w < nW; w++) {
      const [R, y, t, rate] = wheels[w], o = b.group([0, 1, 0], rate), n = 24, S = Math.max(...prof.filter((_, i) => i && prof[i - 1][1] <= y + 0.25 && prof[i][1] >= y - 0.1).map((x) => x[0]), 0.1), miss = (a: number) => !D.stands(norm([Math.cos(a), y, Math.sin(a)]));
      const outer: [number, number][] = [[R - t, y - t * 0.7], [R - t * 0.4, y - t], [R + t * 0.5, y - t], [R + t, y - t * 0.5], [R + t, y + t * 0.5], [R + t * 0.5, y + t], [R - t * 0.4, y + t], [R - t, y + t * 0.7]];
      if (done) { b.turn(o, M.city, outer); b.turn(o, M.strip, box2(R + t, R + t + 0.004, y, t * 0.2)); } else for (let i = 0; i < n; i++) { const a = ((i + 0.5) * TAU) / n; if (!miss(a)) b.turn(o, M.city, outer, Math.PI / n - 0.003, a); else if (!gone) for (const s of [-1, 1]) b.turn(o, M.rib, box2(R + s * t * 0.8 - 0.004, R + s * t * 0.8 + 0.004, y, 0.004), Math.PI / n, a); }
      for (let i = 0; i < 6; i++) { const a = (i * TAU) / 6 + 0.3, u: V3 = [Math.cos(a), 0, Math.sin(a)], A: V3 = [u[0] * S * 0.8, y, u[2] * S * 0.8], B: V3 = [u[0] * (R - t), y, u[2] * (R - t)]; if (!gone || !miss(a)) b.beam(o, M.rib, A, B, 0.022, 0.03, [0, 1, 0]); else b.bent(o, A, u, [0, r.chance(0.5) ? 1 : -1, 0], 0.26, 0.02); }
    }
    for (let i = 0; i < 4; i++) { const a = (i * TAU) / 4 + 0.6, u: V3 = [Math.cos(a), 0, Math.sin(a)]; if (gone && r.chance(0.5)) continue; b.beam(g, M.rib, [u[0] * 0.1, -0.68, u[2] * 0.1], [u[0] * 0.46, -0.72, u[2] * 0.46], 0.014); if (done || r.chance(0.6)) b.block(g, M.panel, [u[0] * 0.36, -0.715, u[2] * 0.36], [0, 1, 0], [0.07, 0.003, 0.12], u); }
    if (done) for (let i = 0; i < 6; i++) { const a = r.range(0, TAU); out.arcs.push({ g, a: [0.03, 0.96, 0], b: [Math.cos(a) * 0.2, 0.72, Math.sin(a) * 0.2] }); }
    if (gone) out.wounds.push({ c: [0, cutAt, 0], r: 0.35 });
  } else {
    // Modules grown along beams in all directions
    const mods: { c: V3; s: number; ax: V3 }[] = [{ c: [0, 0, 0], s: 0.24, ax: [0, 1, 0] }], dirs: V3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (let i = 0; i < 400 && mods.length < 17; i++) {
      const from = r.pick(mods), d = r.pick(dirs), s = r.range(0.08, 0.17), l = from.s + s + r.range(0.12, 0.26), c = mad(from.c, d, l);
      if (len(c) + s * 1.5 > 1.0 || mods.some((m) => len(sub(m.c, c)) < m.s * 1.35 + s * 1.35)) continue;
      const lost = i > 0 && !done && !D.stands(norm(c));
      const A = mad(from.c, d, from.s * 0.7), B = mad(c, d, -s * 0.7);
      if (!lost || !gone) { const x = perp(d), y = cross(d, x); for (const [a, e] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const o = add(mul(x, a * 0.022), mul(y, e * 0.022)); b.beam(g, M.rib, add(A, o), add(B, o), 0.008, 0.008, x); } const k = Math.ceil(l / 0.07); for (let j = 1; j < k; j++) b.block(g, M.rib, mad(A, d, (len(sub(B, A)) * j) / k), d, [0.027, 0.003, 0.027]); } else b.bent(g, A, d, r.dir(), 0.25, 0.02);
      mods.push({ c, s, ax: d });
      if (lost) { if (!gone) { for (const x of dirs.slice(0, 4)) for (const y of [-1, 1]) { const e = perp(x), f = cross(x, e); b.beam(g, M.rib, add(c, add(mul(x, s * 0.7), mul(e, y * s * 0.7))), add(c, add(mul(x, s * 0.7), mul(f, y * s * 0.7))), 0.007); } } else out.wounds.push({ c, r: s * 2.4 }); continue; }
      const kind = r.f(), Q = qUpTo(d);
      if (kind < 0.4) { b.turn(g, M.city, [[0, -s], [s * 0.45, -s], [s * 0.6, -s * 0.85], [s * 0.6, s * 0.85], [s * 0.45, s], [0, s]], Math.PI, 0, Q, c); for (const y of [-0.5, 0, 0.5]) b.turn(g, M.strip, box2(s * 0.6, s * 0.63, y * s, s * 0.04), Math.PI, 0, Q, c); }
      else if (kind < 0.75) { b.box(g, M.hull, c, [s * 0.6, s * 0.75, s * 0.6], Q); b.box(g, M.city, mad(c, perp(d), s * 0.62), [s * 0.4, s * 0.5, s * 0.1], Q); }
      else { b.turn(g, M.hull, Array.from({ length: 13 }, (_, k) => [Math.sin((k * Math.PI) / 12) * s * 0.85, -Math.cos((k * Math.PI) / 12) * s * 0.85] as [number, number]), Math.PI, 0, Q, c); b.turn(g, M.rib, box2(s * 0.8, s * 0.95, 0, s * 0.08), Math.PI, 0, Q, c); }
      if (r.chance(0.35)) { const e = r.pick(dirs.filter((x) => Math.abs(dot(x, d)) < 0.5)); b.beam(g, M.rib, mad(c, e, s * 0.6), mad(c, e, s * 1.5), 0.008); b.block(g, M.panel, mad(c, e, s * 1.5), d, [s * 0.32, 0.003, s * 0.7], e); }
      if (done && r.chance(0.7)) out.arcs.push({ g, a: mad(from.c, d, from.s * 0.75), b: mad(c, d, -s * 0.75) });
    }
    b.turn(g, M.hull, [[0, -0.2], [0.14, -0.2], [0.2, -0.12], [0.2, 0.12], [0.14, 0.2], [0, 0.2]]); b.turn(g, M.strip, box2(0.2, 0.206, 0, 0.02));
  }
  if (p.state === 'unfinished') { for (let i = 0; i < 7; i++) { const u = r.dir(), c = mul(u, 1.02); if (!b.out.groups.some((x) => nearest(x.parts, c, 0.09))) b.parked(g, c, u, r.range(0.02, 0.035)); } for (let i = 0; i < 9; i++) { const a = r.pick(out.groups[0].parts).bc, u = norm(a, [1, 0, 0]); if (len(a) > 0.3) b.tower(g, a, add(a, mul(jitter(r, u, 0.6), Math.min(0.17, 1.08 - len(a)))), 0.016, 0.0026); } }
  if (gone) { out.wounds.push(...D.wounds.map((x) => ({ c: x.u, r: x.a }))); b.cloud(90, () => { const o = r.pick(out.wounds); return add(mul(o.c, r.range(0.75, 1.15)), mul(r.dir(), o.r * 0.7 * r.f())); }, 0.006, 0.06, 1.24); }
  if (!done) b.awaken(gone ? 6 : 9, (x) => x.m === M.city || x.m === M.hull);
}

// ---- Gates ----
function gate(b: Builder, seed: number) {
  const { r, p, out } = b, g = b.group(), done = p.state === 'intact', gone = p.state === 'destroyed', D = damage(b, seed, r.range(0.5, 0.65));
  const tube = (R: number, y: number, t: number): [number, number][] => Array.from({ length: 8 }, (_, i) => { const a = ((i + 0.5) * TAU) / 8; return [R + Math.cos(a) * t, y + Math.sin(a) * t] as [number, number]; });
  const hoop = (o: number, R: number, y: number, t: number, full = Math.PI, mid = 0) => {
    const n = 24, inner = box2(R - t * 0.99, R - t * 0.9, y, t * 0.22);
    if (done && full === Math.PI) { b.turn(o, M.hull, tube(R, y, t)); b.turn(o, M.strip, inner); }
    else for (let i = 0; i < n; i++) { const a = mid - full + ((i + 0.5) * 2 * full) / n, u = norm([Math.cos(a), 0, Math.sin(a)] as V3); if (done || D.stands(u)) { b.turn(o, M.hull, tube(R, y, t), full / n - (done ? 0 : 0.004), a); b.turn(o, M.strip, inner, full / n - 0.01, a); } else if (!gone) { for (const s of [-1, 1]) b.turn(o, M.rib, box2(R + s * t * 0.7 - 0.005, R + s * t * 0.7 + 0.005, y, 0.005), full / n, a); b.turn(o, M.rib, box2(R - t * 0.8, R + t * 0.8, y, 0.005), 0.008, a); } else if (r.chance(0.35)) b.bent(o, mul(u, R), [-u[2], 0, u[0]], r.chance(0.5) ? u : [0, 1, 0], 0.26, 0.02); }
    for (let i = 0; i < 16; i++) { const a = full === Math.PI ? (i * TAU) / 16 : mid - full + ((i + 0.5) * 2 * full) / 16, u: V3 = [Math.cos(a), 0, Math.sin(a)]; if (done || D.stands(u)) { b.block(o, M.hull, [u[0] * R, y, u[2] * R], u, [t * 1.05, t * 1.04, 0.035], [-u[2], 0, u[0]]); if (done && r.chance(0.5)) { const l = r.range(0.35, 0.8), f = (x: number): V3 => [Math.cos(x) * (R - t), y, Math.sin(x) * (R - t)]; out.arcs.push({ g: o, a: f(a), b: f(a + l) }); } } }
  };
  if (p.design === 0) { hoop(g, 0.99, 0, 0.075); if (done) out.films.push({ g, y: 0, r: 0.915, n: 64 }); }
  else if (p.design === 1) {
    // A frame with corners
    const n = r.int(5, 8), R = 0.985, V = (i: number): V3 => [Math.cos((i * TAU) / n) * R, 0, Math.sin((i * TAU) / n) * R];
    for (let i = 0; i < n; i++) {
      const a = V(i), c = V(i + 1), u = norm(add(a, c)), k = 8;
      for (let j = 0; j < k; j++) { const p0 = add(mul(a, 1 - j / k), mul(c, j / k)), p1 = add(mul(a, 1 - (j + 1) / k), mul(c, (j + 1) / k)), m = mul(add(p0, p1), 0.5); if (done ? j === 0 : D.stands(norm(m))) { const [x, y] = done ? [a, c] : [p0, p1]; b.beam(g, M.hull, x, y, 0.1, 0.075, u); b.beam(g, M.strip, mad(x, u, -0.0385), mad(y, u, -0.0385), 0.03, 0.004, u); } else if (!done && !gone) for (const s of [-1, 1]) b.beam(g, M.rib, add(p0, [0, s * 0.04, 0]), add(p1, [0, s * 0.04, 0]), 0.008, 0.008, u); else if (gone && r.chance(0.2)) b.bent(g, p0, sub(p1, p0), [0, r.chance(0.5) ? 1 : -1, 0], 0.24, 0.02); }
      const w = norm(a); if (done || D.stands(w) || (!gone && r.chance(0.5))) { b.block(g, M.node, a, w, [0.085, 0.085, 0.085], [0, 1, 0]); b.beam(g, M.hull, mad(a, w, 0.02), mad(a, w, 0.1), 0.05, 0.05, [0, 1, 0]); }
      if (done) { for (let j = 0; j < 3; j++) b.block(g, M.hull, add(mad(add(mul(a, 1 - (j + 1) / 4), mul(c, (j + 1) / 4)), u, 0.04), [0, 0, 0]), u, [0.03, 0.012, 0.05], [0, 1, 0]); out.arcs.push({ g, a: mad(a, w, -0.09), b: mad(c, norm(c), -0.09) }); }
    }
    if (done) out.films.push({ g, y: 0, r: 0.94, n });
  } else if (p.v < 0.5) {
    // Two rings in tandem
    const back = b.group([0, 1, 0], -0.8); hoop(g, 0.98, 0.2, 0.055); hoop(back, 0.88, -0.2, 0.05);
    for (let i = 0; i < 8; i++) { const a = (i * TAU) / 8, u: V3 = [Math.cos(a), 0, Math.sin(a)]; if (!done && !D.stands(u)) { if (gone && r.chance(0.6)) b.bent(g, [u[0] * 0.98, 0.15, u[2] * 0.98], [0, -1, 0], u, 0.26, 0.025); continue; } b.beam(g, M.rib, [u[0] * 0.98, 0.2, u[2] * 0.98], [u[0] * 1.0, -0.2, u[2] * 1.0], 0.03, 0.03, u); b.block(g, M.hull, [u[0] * 1.0, -0.2, u[2] * 1.0], u, [0.05, 0.02, 0.05], [0, 1, 0]); }
    if (done) out.films.push({ g, y: 0.2, r: 0.92, n: 64 }, { g: back, y: -0.2, r: 0.83, n: 64 });
  } else {
    // An open arc between two pylons
    const half = 2.35, R = 0.93; hoop(g, R, 0, 0.065, half, 0);
    for (const s of [-1, 1]) { const a = s * half, u: V3 = [Math.cos(a), 0, Math.sin(a)], t: V3 = [-u[2] * s, 0, u[0] * s], c = mul(u, R); if (gone && s > 0) { b.bent(g, c, t, u, 0.3, 0.05); out.wounds.push({ c, r: 0.4 }); continue; } b.beam(g, M.hull, mad(c, u, -0.16), mad(c, u, 0.13), 0.16, 0.12, [0, 1, 0]); b.block(g, M.node, mad(c, t, 0.05), t, [0.05, 0.03, 0.05]); b.beam(g, M.rib, [c[0], -0.26, c[2]], [c[0], 0.26, c[2]], 0.05, 0.05, u); for (const y of [-0.26, 0.26]) b.block(g, M.strip, [c[0], y, c[2]], [0, 1, 0], [0.034, 0.01, 0.034]); }
    if (done) { out.films.push({ g, y: 0, r: R - 0.07, n: 64 }); const f = (s: number): V3 => [Math.cos(half) * R, 0, s * Math.sin(half) * R]; for (let i = 0; i < 4; i++) out.arcs.push({ g, a: f(1), b: f(-1) }); }
  }
  if (p.state === 'unfinished') { for (let i = 0, k = 0; i < 200 && k < 12; i++) { const a = r.range(0, TAU), u: V3 = [Math.cos(a), 0, Math.sin(a)]; if (D.depth(u) > 0.02 || D.depth(u) < -0.5) continue; k++; if (k % 2) b.tower(g, add(mul(u, 0.98), [0, 0.05, 0]), add(mul(u, 1.0), [0, r.range(0.14, 0.24), 0]), 0.018, 0.003); else b.parked(g, add(mul(u, 1.0), [0, -0.2, 0]), [0, 1, 0], r.range(0.025, 0.045)); } b.awaken(7, (x) => x.m === M.hull); }
  if (gone) { const w = D.wounds.map((x) => norm([x.u[0], 0, x.u[2]] as V3, [1, 0, 0])); out.wounds.push(...w.map((c) => ({ c, r: 0.35 }))); b.cloud(70, () => add(mul(r.pick(w), r.range(0.8, 1.1)), mul(r.dir(), 0.32 * r.f())), 0.006, 0.06, 1.24); b.awaken(5, (x) => x.m === M.hull); }
}

// ---- Swarms ----
function swarm(b: Builder) {
  const { r, p, out } = b, done = p.state === 'intact', gone = p.state === 'destroyed';
  /** Does a collector stand in its place, is there only a frame, or nothing at all? */
  const fate = (): 'whole' | 'frame' | 'none' | 'broken' => (done ? 'whole' : gone ? r.weighted([['whole', 0.42], ['broken', 0.26], ['none', 0.32]]) : r.weighted([['whole', 0.45], ['frame', 0.33], ['none', 0.22]]));
  const place = (n: V3, a: number, R: number) => { const x = perp(n), y = cross(n, x); return mul(add(mul(x, Math.cos(a)), mul(y, Math.sin(a))), R); };
  const rate = () => (r.chance(0.5) ? 1 : -1) * r.range(0.62, 1.3);
  if (p.design === 0) {
    for (let k = 0; k < 13; k++) {
      const n = r.dir(), R = 0.8 + 0.0155 * k, g = b.group(n, rate()), N = 34, ph = r.range(0, TAU);
      for (let i = 0; i < N; i++) {
        const c = place(n, ph + (i * TAU) / N, R), u = norm(c), f = fate(), s = SWARM_PANEL * r.range(0.85, 1.25);
        if (f === 'whole') { b.hex(g, M.panel, c, u, s, 0.0012, n); if (i % 3 === 0) b.block(g, M.hull, mad(c, u, 0.003), u, [s * 0.18, 0.002, s * 0.5], n); }
        else if (f === 'broken') b.hex(g, M.burnt, mad(c, r.dir(), 0.02), norm(mad(u, r.dir(), 0.9)), s * r.range(0.5, 1), 0.0012);
        else if (f === 'frame') { const x = norm(cross(n, u)), at = (j: number) => add(c, mul(add(mul(n, Math.cos((j * TAU) / 6)), mul(x, Math.sin((j * TAU) / 6))), s)); for (let j = 0; j < 6; j++) b.beam(g, M.rib, at(j), at(j + 1), 0.0016, 0.0016, u); for (let j = 0; j < 3; j++) b.beam(g, M.rib, at(j), at(j + 3), 0.0012, 0.0012, u); }
        if (done && r.chance(0.035)) { const e = place(n, ph + ((i + 1) * TAU) / N, R); out.arcs.push({ g, a: mad(c, sub(e, c), 0.13), b: mad(e, sub(c, e), 0.13) }); }
      }
    }
  } else if (p.design === 1) {
    // Long sails, each a curved ribbon on masts
    for (let k = 0; k < 11; k++) {
      const n = r.dir(), R = 0.78 + 0.02 * k, g = b.group(n, rate()), N = r.int(2, 4), q0 = qUpTo(n), ph = r.range(0, TAU), w = r.range(0.028, 0.05);
      for (let i = 0; i < N; i++) {
        const l = r.range(0.62, 0.9) * (Math.PI / N) * 0.8, a = ph + (i * TAU) / N, f = fate(), tilt = qMul(q0, qAxis([Math.cos(a), 0, Math.sin(a)], r.range(-0.12, 0.12)));
        const strip = (l2: number, at: number, m: number) => b.turn(g, m, box2(R, R + 0.002, 0, w), l2, at, tilt), mast = (at: number, m: number = M.rib) => b.turn(g, m, box2(R - 0.004, R + 0.006, 0, w * 1.12), 0.004, at, tilt);
        if (f === 'whole') { strip(l, a, M.panel); for (let j = 0; j <= 6; j++) mast(a - l + (2 * l * j) / 6); b.turn(g, M.rib, box2(R + 0.002, R + 0.007, 0, 0.004), l, a, tilt); }
        else if (f === 'frame' || (f === 'none' && !gone)) { for (const y of [-w, w]) b.turn(g, M.rib, box2(R, R + 0.003, y, 0.0025), l, a, tilt); for (let j = 0; j <= 6; j++) mast(a - l + (2 * l * j) / 6); if (r.chance(0.6)) strip(l * 0.3, a - l * 0.7, M.panel); }
        else if (f === 'broken' || r.chance(0.5)) { for (let j = 0; j < 4; j++) if (r.chance(0.7)) strip(l * r.range(0.06, 0.16), a - l + (2 * l * (j + 0.5)) / 4, M.burnt); const e = qRot(tilt, [Math.cos(a - l) * R, 0, Math.sin(a - l) * R]); b.bent(g, e, cross(n, norm(e)), norm(e), 0.16, 0.006); }
        if (done && i) out.arcs.push({ g, a: qRot(tilt, [Math.cos(a - l) * R, w, Math.sin(a - l) * R]), b: qRot(tilt, [Math.cos(a - l) * R, -w, Math.sin(a - l) * R]) });
      }
    }
  } else {
    // A few dense belts, like the rings of a planet
    const pole = r.dir();
    for (let k = 0; k < 4; k++) {
      const n = norm(mad(pole, r.dir(), 0.42)), g = b.group(n, (k % 2 ? -1 : 1) * (1.25 - 0.17 * k)), lanes = 4, R0 = [0.96, 0.84, 0.73, 0.63][k], bare = r.range(0, TAU), q = qUpTo(n);
      for (let j = 0; j < lanes; j++) {
        const R = R0 - j * 0.024, N = Math.round(112 * R);
        for (let i = 0; i < N; i++) {
          const a = ((i + 0.5 * (j % 2)) * TAU) / N, gap = !done && Math.cos(a - bare) > (gone ? 0.72 : 0.35), f = done ? 'whole' : gap ? (gone ? 'none' : r.chance(0.5) ? 'frame' : 'none') : r.chance(0.86) ? 'whole' : gone ? 'broken' : 'frame';
          const u = qRot(q, [Math.cos(a), 0, Math.sin(a)]), t = cross(n, u), c = mul(u, R), s = (TAU * R) / N * 0.42;
          // The panels lean towards the star.
          const face = norm(mad(n, u, -0.55));
          if (f === 'whole') b.block(g, M.panel, c, face, [0.0098, 0.0011, s], t);
          else if (f === 'frame') { for (const y of [-1, 1]) b.beam(g, M.rib, add(c, add(mul(t, s), mul(u, y * 0.009))), add(c, add(mul(t, -s), mul(u, y * 0.009))), 0.0014, 0.0014, n); } else if (f === 'broken') b.block(g, M.burnt, mad(c, r.dir(), 0.012), r.dir(), [0.008, 0.001, s * 0.7]);
        }
      }
      if (done || !gone) for (const j of [0.5, 2.5]) b.turn(g, M.rib, box2(R0 - j * 0.024 - 0.0015, R0 - j * 0.024 + 0.0015, 0, 0.002), Math.PI, 0, q);
      if (done) for (let i = 0; i < 4; i++) { const a = r.range(0, TAU), w = r.range(0.15, 0.3); out.arcs.push({ g, a: qRot(q, [Math.cos(a) * (R0 + 0.012), 0, Math.sin(a) * (R0 + 0.012)]), b: qRot(q, [Math.cos(a + w) * (R0 + 0.012), 0, Math.sin(a + w) * (R0 + 0.012)]) }); }
    }
  }
  if (p.state === 'unfinished') { const g = b.group(); for (let i = 0; i < 4; i++) { const u = r.dir(), c = mul(u, 1.05), x = perp(u), z = cross(x, u); for (const [s, e] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) b.beam(g, M.scaffold, add(c, add(mul(x, s * 0.05), mul(z, e * 0.05))), add(c, add(mul(x, s * 0.05), mul(z, -s * e * 0.05 * s))), 0.003); b.tower(g, add(c, mul(x, -0.07)), add(c, mul(x, 0.07)), 0.016); b.parked(g, add(c, mul(z, 0.045)), u, 0.02); } b.awaken(14, (x) => x.m === M.panel || x.m === M.hull); }
  if (gone) { b.cloud(120, () => mul(r.dir(), r.range(0.72, 1.06)), 0.003, 0.02); b.awaken(9, (x) => x.m === M.panel); }
}

const models = new WeakMap<Body, MegaModel>();
export function megaModel(b: Body): MegaModel {
  let m = models.get(b);
  if (!m) {
    const p = b.mega ?? megaParams(b.seed), x = new Builder(p, new Rng(hash(b.seed, 93)));
    ({ dyson, swarm, ringworld, engine, station, gate } as Record<MegaType, (y: Builder, s: number) => void>)[b.type as MegaType](x, b.seed);
    models.set(b, (m = x.done()));
  }
  return m;
}

/** Angle of a group at a moment of world time. */
export const groupAngle = (b: Body, g: Group, t: number) => (b.spin * g.rate * t) % TAU;
const local = (b: Body, rel: V3): V3 => mul(qRot(qConj(b.axis), rel), 1 / b.radius);

/** Distance from a point (km, relative to the centre) to the approach boundary, km. */
export function megaDistance(b: Body, rel: V3, t: number): number {
  const p = local(b, rel); let d = 9;
  for (const g of megaModel(b).groups) if (!g.ghost) d = treeDistance(g.tree, b.spin ? qRot(qAxis(g.axis, -groupAngle(b, g, t)), p) : p, d);
  return (d - SKIN) * b.radius;
}

/** Place and rotation of a piece of debris in the frame of the structure. */
export function chunkPose(k: Chunk, t: number): { c: V3; q: Quat } {
  return { c: mad(k.c, k.drift, Math.sin(((k.w * t) % TAU) + k.ph)), q: qAxis(k.ax, (k.tw * t + k.ph) % TAU) };
}
/** The nearest piece of debris: distance from its surface and the direction away from it, km. */
export function debrisNear(b: Body, rel: V3, t: number): { d: number; n: V3 } | null {
  const m = megaModel(b); if (!m.chunks.length) return null;
  const p = local(b, rel); let best = Infinity, n: V3 = [0, 1, 0];
  if (len(p) > 1.7) return null;
  for (const k of m.chunks) {
    const { c, q } = chunkPose(k, t), v = sub(p, c), far = len(v) - len(k.h); if (far >= best) continue;
    const x = qRot(qConj(q), v), a: V3 = [Math.abs(x[0]) - k.h[0], Math.abs(x[1]) - k.h[1], Math.abs(x[2]) - k.h[2]], o: V3 = [Math.max(a[0], 0), Math.max(a[1], 0), Math.max(a[2], 0)], out = len(o), d = out + Math.min(0, Math.max(...a));
    if (d >= best) continue;
    best = d;
    const i = a.indexOf(Math.max(...a)), e: V3 = out > 0 ? [Math.sign(x[0]) * o[0], Math.sign(x[1]) * o[1], Math.sign(x[2]) * o[2]] : [i === 0 ? Math.sign(x[0]) : 0, i === 1 ? Math.sign(x[1]) : 0, i === 2 ? Math.sign(x[2]) : 0];
    n = norm(qRot(q, e), norm(v, [0, 1, 0]));
  }
  return best === Infinity ? null : { d: best * b.radius, n: qRot(b.axis, n) };
}

/** Distance to the nearest part of a ruin that still shows signs of life, in radii of the structure. */
export function lifeNear(b: Body, rel: V3): number {
  const p = local(b, rel); let d = Infinity;
  for (const g of megaModel(b).groups) for (const x of g.parts) if (x.life) d = Math.min(d, len(sub(p, x.bc)) - x.br);
  return d;
}

/** Rings between the star and a point, in world axes: for shadows on planets and on the ship. */
export function bandsOf(b: Body): { n: V3; r: number; half: number }[] {
  if (b.type !== 'ringworld') return [];
  const m = megaModel(b);
  const list = m.bands.length ? m.bands : [{ n: [0, 1, 0] as V3, r: 0.99, half: b.mega!.design === 1 ? 0.066 : 0.129 }];
  return list.map((x) => ({ n: qRot(b.axis, x.n), r: x.r * b.radius, half: x.half * b.radius }));
}
/** 1 in full light, 0 in the shadow of a ring. `p`: place relative to the star; `star`: its radius, km. */
export function bandLight(bands: { n: V3; r: number; half: number }[], p: V3, star: number): number {
  let l = 1; const D = len(p);
  for (const x of bands) if (D > x.r * 1.002) {
    const s = dot(p, x.n) / D, h = (Math.abs(s) / Math.sqrt(Math.max(1e-9, 1 - s * s))) * x.r, pen = Math.max((star * (D - x.r)) / D, x.r * 1e-4);
    l *= 1 - Math.min(1, x.half / pen) * clamp((x.half + pen - h) / (2 * pen)) ** 1;
  }
  return l;
}
