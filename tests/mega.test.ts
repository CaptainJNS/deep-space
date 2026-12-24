import { describe, expect, it } from 'vitest';
import { buildMesh } from '../src/bodies/megamesh';
import { cross, dot, len, norm, qLook, qRot, sub, type V3 } from '../src/core/math';
import { hash } from '../src/core/rng';
import { NO_INPUT, Sim } from '../src/flight/sim';
import { Catalog } from '../src/universe/catalog';
import { getGalaxy } from '../src/universe/galaxies';
import { debrisNear, megaDistance, megaModel, megaParams, megaSpin, MARGIN } from '../src/universe/mega';
import { partDistance } from '../src/universe/solids';
import { starsNear } from '../src/universe/stars';
import { MEGA_TYPES, type Body, type MegaState, type MegaType } from '../src/universe/types';

const STATES: MegaState[] = ['intact', 'unfinished', 'destroyed'];
/** A structure of the wanted design and state; `skip` gives another one. */
export function sample(type: MegaType, design: number, state: MegaState, skip = 0): Body {
  for (let i = 0; ; i++) {
    const seed = hash(i, 77), mega = megaParams(seed);
    if (mega.design === design && mega.state === state && skip-- <= 0) return { id: 'x#m0', key: 'm0', type, name: 'x', parent: null, radius: 1, boundary: 1.03, clearance: 1.03, arrive: 2, mode: 'blocked', hidden: true, orbit: null, axis: [0, 0, 0, 1], spin: 0, seed, mega };
  }
}
const each = (f: (b: Body, name: string) => void, variants = 2) => { for (const type of MEGA_TYPES) for (let d = 0; d < 3; d++) for (const s of STATES) for (let v = 0; v < variants; v++) f(sample(type, d, s, v), `${type} ${d} ${s} ${v}`); };

describe('megastructures', () => {
  it('occur in the planned shares of states, with all designs', () => {
    const n: Record<string, number> = {}, d: Record<string, number> = {};
    for (let i = 0; i < 1000; i++) { const p = megaParams(hash(i, 5)); n[p.state] = (n[p.state] ?? 0) + 1; d[p.design] = (d[p.design] ?? 0) + 1; }
    expect(Math.abs(n.intact - 500)).toBeLessThan(50); expect(Math.abs(n.unfinished - 300)).toBeLessThan(50); expect(Math.abs(n.destroyed - 200)).toBeLessThan(50);
    for (const k of [0, 1, 2]) expect(d[k]).toBeGreaterThan(270);
  });
  it('have pictures whose surface is exactly the solid shape', () => {
    let tris = 0, most = 0; const heavy: string[] = [];
    each((b, name) => {
      const model = megaModel(b), t0 = performance.now(), m = buildMesh(model), ms = performance.now() - t0, n = m.index.length / 3; tris += n;
      if (n > most) most = n; if (n > 90000 || ms > 120) heavy.push(`${name}: ${n} triangles, ${Math.round(ms)} ms`);
      for (const x of m.pos) if (!Number.isFinite(x)) throw new Error(name);
      const at = (i: number): V3 => [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]];
      // Everything visible lies on the surface of a solid part of its own group: never outside of the approach boundary.
      for (let k = 0; k < n; k += Math.max(1, Math.floor(n / 1500))) {
        const [i, j, l] = [m.index[k * 3], m.index[k * 3 + 1], m.index[k * 3 + 2]], c = [0, 1, 2].map((q) => (at(i)[q] + at(j)[q] + at(l)[q]) / 3) as V3, g = model.groups[m.info[i * 4]];
        expect(len(c), name).toBeLessThan(b.type === 'station' || b.type === 'gate' ? 1.28 : 1.135);
        for (const p of [at(i), c]) { let d = Infinity; for (const o of g.parts) if (len(sub(o.bc, p)) < o.br + 0.02) d = Math.min(d, partDistance(o, p)); expect(d, `${name} ${p}`).toBeLessThan(0.0045); if (!g.ghost) expect(megaDistance(b, p, 0), name).toBeLessThan(-MARGIN * 0.6); }
        // Normals and winding agree, so that the lit side is the visible one.
        const face = cross(sub(at(j), at(i)), sub(at(l), at(i))), nn: V3 = [m.nor[i * 3], m.nor[i * 3 + 1], m.nor[i * 3 + 2]];
        if (len(face) > 1e-12) expect(dot(norm(face), nn), `${name} winding`).toBeGreaterThan(0.2);
        // ... and point out of the part.
        if (k % 7 === 0) { const out: V3 = [c[0] + nn[0] * 0.0008, c[1] + nn[1] * 0.0008, c[2] + nn[2] * 0.0008], inn: V3 = [c[0] - nn[0] * 0.0008, c[1] - nn[1] * 0.0008, c[2] - nn[2] * 0.0008], near = g.parts.filter((o) => Math.abs(partDistance(o, c)) < 0.0045); expect(near.some((o) => partDistance(o, out) > partDistance(o, inn)), `${name} normals`).toBe(true); }
      }
    });
    console.log('triangles on average', Math.round(tris / 108), 'at most', most, heavy);
  }, 120000);
  it('never stop the ship in empty space: the boundary hugs the visible surface', () => {
    each((b, name) => {
      const m = buildMesh(megaModel(b), (_, g) => !megaModel(b).groups[g].ghost), near = 0.05, grid = new Map<string, number[]>(), n = m.index.length / 3, cell = (x: number) => Math.floor(x / near);
      const at = (i: number): V3 => [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]];
      // Triangles by the cells they touch
      for (let k = 0; k < n; k++) { const p = [0, 1, 2].map((q) => at(m.index[k * 3 + q])), lo = [0, 1, 2].map((q) => cell(Math.min(...p.map((v) => v[q])) - 0.03)), hi = [0, 1, 2].map((q) => cell(Math.max(...p.map((v) => v[q])) + 0.03)); if ((hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]) > 9000) continue; for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const c = `${x},${y},${z}`, l = grid.get(c); if (l) l.push(k); else grid.set(c, [k]); } }
      let tested = 0, s = 1;
      const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
      for (let i = 0; i < 700; i++) {
        // March from a random point along a random line to the boundary.
        let p: V3 = [rnd() * 2.6 - 1.3, rnd() * 2.6 - 1.3, rnd() * 2.6 - 1.3]; const q: V3 = [rnd() * 1.8 - 0.9, rnd() * 1.8 - 0.9, rnd() * 1.8 - 0.9], d = norm(sub(q, p));
        let hit = false; for (let k = 0; k < 160; k++) { const f = megaDistance(b, p, 0); if (f < 1e-4) { hit = f > -1e-3; break; } p = [p[0] + d[0] * f, p[1] + d[1] * f, p[2] + d[2] * f]; if (len(p) > 2.4) break; }
        if (!hit) continue;
        tested++;
        const list = grid.get(p.map(cell).join()) ?? []; let best = Infinity;
        for (const k of list) best = Math.min(best, triangle(p, at(m.index[k * 3]), at(m.index[k * 3 + 1]), at(m.index[k * 3 + 2])));
        expect(best, `${name} stops at ${p}`).toBeLessThan(MARGIN * 1.9);
      }
      expect(tested, name).toBeGreaterThan(20);
    }, 1);
  }, 120000);
});
describe('flight next to a structure', () => {
  /** A real system whose structure is dressed up as the wanted one. */
  const place = (type: MegaType, design: number, state: MegaState) => {
    const sim = new Sim(new Catalog()), host = hosts(sim.cat).get(type)!, sys = sim.cat.system(host.sys)!, old = sys.byKey.get('m0')!, model = sample(type, design, state);
    const b: Body = { ...old, seed: model.seed, mega: model.mega, spin: megaSpin(model.mega!) };
    sys.bodies = sys.bodies.map((x) => (x.key === 'm0' ? b : x)); sys.byKey.set('m0', b);
    return { sim, sys, b };
  };
  const hosts = (cat: Catalog) => { const m = new Map<string, { sys: string }>(); for (const s of starsNear(getGalaxy(0)!, [-20000, 0, 3000], 60, [0, 1, 2])) { const y = cat.systemOf(0, s), o = y.byKey.get('m0'); if (o && !m.has(o.type)) m.set(o.type, { sys: y.id }); } return m; };
  it('is moved aside smoothly by parts that turn and is never broken through', () => {
    for (const type of MEGA_TYPES) for (let d = 0; d < 3; d++) {
      const { sim, sys, b } = place(type, d, 'intact'), R = b.radius; let moved = 0;
      for (let k = 0; k < 2; k++) {
        // Stop the ship close to the surface and wait for a minute.
        const a = k * 1.7 + d, u = norm([Math.cos(a), k % 2 ? 0.15 : -0.05, Math.sin(a)]); let p: V3 = [u[0] * 1.5 * R, u[1] * 1.5 * R, u[2] * 1.5 * R];
        for (let i = 0; i < 80; i++) { const f = megaDistance(b, p, sim.t); if (f < R * 0.004) break; const l = len(p); p = [p[0] * (1 - (f * 0.9) / l), p[1] * (1 - (f * 0.9) / l), p[2] * (1 - (f * 0.9) / l)]; if (l < R * 0.4) break; }
        sim.place({ gal: 0, sys: sys.id, body: 'm0', p }, [0, 0, 0, 1]);
        let last = sim.loc.p, v0 = 0, jerk = 0;
        for (let i = 0; i < 30 * 60; i++) {
          sim.step(1 / 30, NO_INPUT); sim.refresh(); const c = sim.contacts.find((x) => x.body === b)!;
          expect(c.d, `${type} ${d} spot ${k} after ${i / 30} s`).toBeGreaterThan(-R * 8e-4);
          const v = (len(sub(sim.loc.p, last)) / R) * 30; if (i > 2) jerk = Math.max(jerk, v - v0); v0 = v; last = sim.loc.p; if (sim.loc.body !== 'm0') break;
        }
        moved = Math.max(moved, jerk);
      }
      // A part of the rim makes about 0.02 radii a second: the ship never gets a blow much stronger than that.
      expect(moved, `${type} ${d}`).toBeLessThan(0.05);
    }
  }, 120000);
  it('lets debris push the ship away without locking it', () => {
    for (const type of MEGA_TYPES) {
      const { sim, sys, b } = place(type, 1, 'destroyed'), R = b.radius, m = megaModel(b); let bumps = 0; sim.events.on('bump', () => bumps++);
      expect(m.chunks.length, type).toBeGreaterThan(20);
      let worst = Infinity;
      for (const k of m.chunks.slice(0, 9)) {
        const c = qRot(b.axis, k.c), away = norm(c), from: V3 = [c[0] * R + away[0] * R * 0.12, c[1] * R + away[1] * R * 0.12, c[2] * R + away[2] * R * 0.12];
        if (megaDistance(b, from, sim.t) < 0 || (debrisNear(b, from, sim.t)?.d ?? 1) < R * 0.01) continue;
        const q = qLook([-away[0], -away[1], -away[2]], [0, 1, 0]); sim.place({ gal: 0, sys: sys.id, body: 'm0', p: from }, q);
        for (let i = 0; i < 400; i++) { sim.step(1 / 30, { ...NO_INPUT, thrust: true, look: q }); const rel = sim.contacts.find((x) => x.body === b)?.rel; if (rel) { sim.refresh(); worst = Math.min(worst, (debrisNear(b, sim.contacts.find((x) => x.body === b)!.rel, sim.t)?.d ?? 1) / R); } }
      }
      expect(bumps, type).toBeGreaterThan(3); expect(worst, type).toBeGreaterThan(-1e-3);
    }
  }, 120000);
});
/** Distance from a point to a triangle. */
function triangle(p: V3, a: V3, b: V3, c: V3): number {
  const seg = (u: V3, v: V3) => { const e = sub(v, u), w = sub(p, u), t = Math.min(1, Math.max(0, dot(w, e) / (dot(e, e) || 1e-12))); return len(sub(w, [e[0] * t, e[1] * t, e[2] * t])); };
  const n = norm(cross(sub(b, a), sub(c, a))), h = dot(sub(p, a), n), q: V3 = [p[0] - n[0] * h, p[1] - n[1] * h, p[2] - n[2] * h];
  const s = [[a, b], [b, c], [c, a]].map(([u, v]) => dot(cross(sub(v, u), sub(q, u)), n));
  return s.every((x) => x >= 0) ? Math.abs(h) : Math.min(seg(a, b), seg(b, c), seg(c, a));
}
