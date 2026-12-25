import { clamp, dist, smooth, type V3 } from '../core/math';
import { seek } from '../career/ear';
import { Catalog } from '../universe/catalog';
import { buildMesh } from '../bodies/megamesh';
import { hash, Rng } from '../core/rng';
import { megaModel } from '../universe/mega';
import { density, densityDisc, getGalaxy } from '../universe/galaxies';
import { Noise } from '../universe/noise';
import { cellStars, clusterStars, coreStar, dsosNear, EXOTIC_LAYER, findStar, forCells, LAYERS, NOVA_LAYER, realStarList, starName, starsNear } from '../universe/stars';
import { novaLum } from '../universe/fate';
import { generateSystem, hasDiscovery } from '../universe/system';
import { cubeDir, makeTerrain } from '../universe/terrain';
import type { StarRec } from '../universe/types';
import { toHalf } from './half';
import type { Job, MapNodeData, Result, StarField } from './protocol';

/** Colour of a black body, normalised to a maximum of 1. */
export function starColor(t: number): V3 {
  const k = clamp(t < 9000 ? t * 0.88 : t, 1500, 40000) / 100;
  const r = k <= 66 ? 1 : clamp(1.292936 * Math.pow(k - 60, -0.1332047));
  const g = k <= 66 ? clamp(0.3900816 * Math.log(k) - 0.6318414) : clamp(1.1298909 * Math.pow(k - 60, -0.0755148));
  const b = k >= 66 ? 1 : k <= 19 ? 0 : clamp(0.5432068 * Math.log(k - 10) - 1.1962541);
  // Linear light, slightly more saturated than reality.
  const lin = (x: number) => Math.pow(x, 2.6);
  return [lin(r), lin(g), lin(b)];
}

/** Systems looked at by the antenna: the same ones are asked for again and again. */
let ear: Catalog | null = null;
const jobs: { [K in Job['kind']]: (j: Extract<Job, { kind: K }>) => Result[K] } = {
  signals({ kind: _kind, ...q }) { return { list: seek((ear ??= new Catalog()), q) }; },
  planet({ params, size }) {
    const f = makeTerrain(params), faces: Uint16Array[] = [];
    for (let k = 0; k < 6; k++) {
      const a = new Uint16Array(size * size * 2);
      for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const d = cubeDir(k, (x + 0.5) / size, (y + 0.5) / size), [h, m] = f(d[0], d[1], d[2]);
        a[i++] = toHalf(h); a[i++] = toHalf(m);
      }
      faces.push(a);
    }
    return { faces, size };
  },
  /** Tiling 3D noise: two octaves in R, their gradient in GBA. */
  noise({ size }) {
    const n = new Noise(1234567), v = new Float32Array(size ** 3), k = 8 / size;
    for (let z = 0, i = 0; z < size; z++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
      v[i] = n.at(x * k, y * k, z * k, 8) + 0.5 * n.at(x * k * 2 + 0.5, y * k * 2 + 0.5, z * k * 2 + 0.5, 16);
    }
    const data = new Uint16Array(size ** 3 * 4), w = (a: number) => (a + size) % size, at = (x: number, y: number, z: number) => v[(w(z) * size + w(y)) * size + w(x)];
    for (let z = 0, i = 0; z < size; z++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      data[i++] = toHalf(at(x, y, z));
      const s = size / 16;
      data[i++] = toHalf((at(x + 1, y, z) - at(x - 1, y, z)) * s);
      data[i++] = toHalf((at(x, y + 1, z) - at(x, y - 1, z)) * s);
      data[i++] = toHalf((at(x, y, z + 1) - at(x, y, z - 1)) * s);
    }
    return { data, size };
  },
  /** Top view of a disc: R stars, G young regions, B dust. */
  galaxy({ gal, size }) {
    const g = getGalaxy(gal)!, n = new Noise(g.seed), data = new Uint8Array(size * size * 4), R = g.radius;
    const spiral = g.kind === 'spiral' || g.kind === 'barred';
    for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size * 2 - 1) * 1.2, v = ((y + 0.5) / size * 2 - 1) * 1.2, rr = Math.hypot(u, v);
      const d = g.kind === 'elliptical' ? 0 : densityDisc(g, u * R, R * 0.02, v * R) / Math.exp(-0.02 / (spiral ? 0.013 : 0.06));
      const c1 = n.fbm(u * 6, v * 6, 1.5, 5), c2 = n.fbm(u * 15, v * 15, 7.5, 5, 0.6);
      const th = Math.atan2(v, u);
      const phase = g.arms * (th - Math.log(Math.max(rr, 0.02) / 0.1) / Math.tan(g.pitch)) + g.phase + c1 * 1.6;
      const arm = spiral ? 0.5 + 0.5 * Math.cos(phase) : clamp(0.5 + c1);
      const lane = spiral ? Math.pow(0.5 + 0.5 * Math.cos(phase + 0.75), 5) : clamp(c1 * 2) * 0.4;
      const env = Math.exp(-rr / 0.42) * (1 - smooth(0.8, 1.12, rr)) * smooth(0.03, 0.16, rr);
      const stars = Math.pow(clamp(d / 30), 0.4) * (0.86 + 0.5 * c1 + 0.25 * c2);
      const young = Math.pow(arm, 3) * env * clamp(0.35 + 1.5 * c2 + 0.5 * c1) * 1.7;
      const dust = env * (lane * 1.1 + 0.28) * clamp(0.65 + 1.3 * c1 + 0.8 * c2);
      data[i++] = 255 * clamp(stars); data[i++] = 255 * clamp(young); data[i++] = 255 * clamp(dust); data[i++] = 255;
    }
    return { data, size };
  },
  stars: starField,
  mega: ({ body }) => buildMesh(megaModel(body)),
  mapLocal({ gal, p }) {
    const g = getGalaxy(gal)!, R = 1000;
    const nodes: MapNodeData[] = [], seen = new Set<string>();
    const add = (s: StarRec) => {
      const id = `${gal}/${s.sid}#0`;
      if (!seen.has(id)) { seen.add(id); nodes.push({ id, type: s.type, name: starName(gal, s), p: [s.x, s.y, s.z], lum: s.lum }); }
    };
    if (gal === 0) for (const s of realStarList()) if (dist([s.x, s.y, s.z], p) < R) add(s);
    for (const s of starsNear(g, p, 420, [EXOTIC_LAYER])) add(s);
    for (const d of dsosNear(g, p, R)) nodes.push({ id: d.id, type: d.type, name: d.name, p: d.pos, lum: 1e4 });
    starsNear(g, p, R, [3, 4, NOVA_LAYER]).sort((a, b) => b.lum - a.lum).slice(0, Math.max(0, 230 - nodes.length)).forEach(add);
    // A few nearby stars of modest brightness, so that the neighbourhood is not empty.
    starsNear(g, p, 60, [1, 2]).sort((a, b) => b.lum - a.lum).slice(0, 40).forEach(add);
    const r = new Rng(99), bg: number[] = [];
    for (let i = 0; i < 9000 && bg.length < 12000; i++) {
      const d = r.dir(), l = R * Math.cbrt(r.f()), q: V3 = [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l];
      if (density(g, q) > r.f() * 1.4) bg.push(d[0] * l, d[1] * l, d[2] * l);
    }
    return { nodes: nodes.slice(0, 300), background: new Float32Array(bg) };
  },
  mapGalaxy({ gal, count }) {
    const g = getGalaxy(gal)!, r = new Rng(g.seed), out: number[] = [], R = g.radius;
    for (let i = 0; i < count * 60 && out.length < count * 4; i++) {
      const a = r.range(0, 6.2832), rad = 1.1 * Math.pow(r.f(), 0.7), y = g.kind === 'elliptical' ? r.gauss() * 0.2 : g.kind === 'irregular' ? r.gauss() * 0.05 : r.gauss() * 0.012 * (1 + 5 * Math.exp(-rad / 0.08));
      const x = rad * Math.cos(a), z = rad * Math.sin(a), d = densityDisc(g, x * R, y * R, z * R);
      if (Math.pow(d / 30, 0.55) * Math.pow(rad, 0.6) > r.f() * 0.4) out.push(x, y, z, clamp(d / 8, 0.15, 1));
    }
    return { pos: new Float32Array(out) };
  },
};

/** From this distance on the light of a star tells nothing about what surrounds it, ly. */
const BEAT_LY = 34;
/**
 * Something large passes in front of the star: a structure around it or, now and then, only a dense belt or a big planet.
 * Nothing in the interface mentions it.
 */
export function beatOf(gal: number, s: StarRec): [number, number, number, number] | null {
  const secret = hasDiscovery(s), r = new Rng(hash(s.seed, 95)), plain = r.chance(0.05); if ((!secret && !plain) || s.sid === 'c') return null;
  const sys = generateSystem(gal, s), m = sys.byKey.get('m0'), phase = r.f();
  if (m && !m.orbit && m.mega) return m.mega.state === 'intact' ? [1 / m.mega.turn, r.range(0.10, 0.18), phase, 1] : [1 / r.range(9, 16), r.range(0.09, 0.17), phase, 2];
  if (!plain) return null;
  const giant = sys.bodies.some((b) => b.type === 'gasGiant'), belt = sys.bodies.some((b) => b.belt);
  return giant ? [1 / r.range(300, 520), r.range(0.08, 0.14), phase, 1] : belt ? [1 / r.range(9, 16), r.range(0.08, 0.13), phase, 2] : null;
}
function starField({ gal, p, amount, speedLy, t, now }: Extract<Job, { kind: 'stars' }>): StarField {
  const g = getGalaxy(gal)!, pos: number[] = [], col: number[] = [], beat: number[] = [], ids: string[] = [], changed = new Set(now.map((x) => x.sid));
  const anchor: V3 = [Math.round(p[0]), Math.round(p[1]), Math.round(p[2])];
  const push = (s: StarRec, range: number, over?: { lum: number; temp: number }) => {
    if (!over && changed.has(s.sid)) return;
    if (s.nova !== undefined && !over) { over = { lum: novaLum(t - s.nova), temp: 13000 }; }
    const c = starColor((over?.temp ?? s.temp) || 8000), near = speedLy < 1 && dist([s.x, s.y, s.z], p) < BEAT_LY ? beatOf(gal, s) : null; beat.push(...(near ?? [0, 0, 0, (over?.lum ?? 0) > 1e6 ? 3 : 0]));
    pos.push(s.x - anchor[0], s.y - anchor[1], s.z - anchor[2], !over && s.type === 'blackHole' ? 0.002 : Math.max(over?.lum ?? s.lum, 0.0004));
    col.push(c[0], c[1], c[2], range); ids.push(s.sid);
  };
  const local = Math.max(density(g, p), 0.02);
  LAYERS.forEach((L, li) => {
    // Faint layers are invisible while crossing the galaxy fast.
    if (li !== 4 && li !== NOVA_LAYER && speedLy > L.range * 3) return;
    const range = li === NOVA_LAYER ? L.range : (L.range * Math.cbrt(amount)) / Math.cbrt(Math.max(1, local * 0.8));
    forCells(p, L.cell, range, (x, y, z) => {
      for (const s of cellStars(g, li, x, y, z)) {
        const d = dist([s.x, s.y, s.z], p);
        if (d < range) push(s, li === NOVA_LAYER ? range * 1.14 : range);
      }
    });
  });
  if (gal === 0) for (const s of realStarList()) push(s, s.lum > 1e4 ? 60000 : Math.max(60, 420 * Math.sqrt(s.lum)));
  push(coreStar(g), 3000);
  for (const x of now) { const s = findStar(gal, x.sid); if (s) push(s, 60000, x); }
  for (const d of dsosNear(g, p, 2600)) {
    if (d.type !== 'cluster' && d.type !== 'globular') continue;
    const far = dist(d.pos, p), all = clusterStars(d), n = far < 500 ? all.length : Math.min(all.length, 160);
    for (let i = 0; i < n; i++) push(all[i], 3600);
  }
  return { gal, anchor, count: ids.length, pos: new Float32Array(pos), col: new Float32Array(col), beat: new Float32Array(beat), ids };
}

export function runJob<K extends Job['kind']>(j: Extract<Job, { kind: K }>): Result[K] {
  return (jobs[j.kind] as unknown as (x: Job) => Result[K])(j);
}
export function transfers(r: unknown): ArrayBuffer[] {
  const out: ArrayBuffer[] = [];
  for (const v of Object.values(r as Record<string, unknown>)) {
    if (ArrayBuffer.isView(v)) out.push(v.buffer as ArrayBuffer);
    else if (Array.isArray(v)) for (const x of v) if (ArrayBuffer.isView(x)) out.push(x.buffer as ArrayBuffer);
  }
  return out;
}
