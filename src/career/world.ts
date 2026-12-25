import { add, cross, dot, len, mul, norm, qAxis, qLook, qMul, sub, type V3 } from '../core/math';
import { hash, Rng } from '../core/rng';
import type { Craft, CraftKind, Flash } from '../space/craft';
import { PORT, PORT_SIZE } from './colony';
import type { Colonization } from './colonization';
import { DockState } from './dock';
import { THING_SIZE } from './haul';
import type { Thing } from './state';

const LEVELS: CraftKind[] = ['outpost', 'settlement', 'developed'];
/** Places of large cargo around the hull of the Industrial, in ship lengths. The picture may know better ones for a model. */
export const PLACES: V3[] = [[-0.36, 0, 0.1], [0.36, 0, 0.1], [0, 0.34, 0.16], [0, -0.34, 0.16]];

/** Everything small around the ship, for the picture: stations, traffic, cargo, enemies, shots. */
export function scenery(x: Colonization, traffic = 1): { list: Craft[]; flashes: Flash[] } {
  const { career: c, haul, fight } = x, { sim } = c, list: Craft[] = [], flashes: Flash[] = [...fight.lights()], y = sim.system, port = y?.byKey.get(PORT), at = c.colony(y?.id);
  /** Whether a planet stands between the ship and a place. */
  const hidden = (p: V3, r: number) => { const d = len(p), n = mul(p, 1 / Math.max(d, 1e-9)); return sim.contacts.some((k) => { if (k.body.port || k.body.key === 'm0') return false; const s = -dot(k.rel, n); if (s <= 0 || s > d) return false; return len(add(k.rel, mul(n, s))) < k.body.radius - r; }); };
  if (port && at && sim.state.id !== 'tunnel') {
    const rel = sim.relToFrame(PORT), d = len(rel), size = PORT_SIZE[at.level - 1];
    if (d < 40000 && !hidden(rel, size)) {
      list.push({ id: 'port', kind: LEVELS[at.level - 1], side: c.hostile(at.union) ? 'hostile' : 'civil', seed: port.seed, size, p: rel, q: port.axis, power: 0.5, hurt: at.burnt ? 0.5 : 0 });
      const flee = x.settlers.leaving(at.id); if (flee !== null && d < 90) list.push(...exodus(rel, size, port.seed, flee, traffic));
      if (d < size * 40) list.push(...around(rel, size, at.level, port.seed, sim.playTime, traffic, sim.state instanceof DockState ? sim.state : null, x));
    }
  }
  for (const n of haul.near) if (!hidden(n.rel, 0.1) && n.d < 60) { const spin = n.x.fixed ? 0 : sim.playTime * 0.08; list.push({ id: `t${n.x.id}`, kind: n.x.kind, side: 'civil', seed: n.x.seed, size: THING_SIZE[n.x.kind], p: n.rel, q: qMul(n.x.fixed && port ? port.axis : [0, 0, 0, 1], qMul(qAxis([0, 1, 0], n.x.q + spin), qAxis([1, 0, 0], spin * 0.7))), power: 0, hurt: n.x.kind === 'hulk' ? 0.6 : 0, glow: n.x.fixed ? 0 : n.d < 12 ? 0.8 : 0.35 }); }
  for (const o of haul.outlines()) list.push({ id: `o${o.quest.id}.${o.i}`, kind: 'module', side: 'civil', seed: hash(o.quest.seed, o.i), size: THING_SIZE.module, p: o.rel, q: o.q, power: 0, hurt: 0, ghost: Math.max(0.05, Math.min(1, 1.15 - o.d / 1.2)) });
  c.cargo.forEach((t, i) => list.push(carried(t, i)));
  if (haul.courier) { const k = haul.courier; list.push({ id: 'courier', kind: 'shuttle', side: 'civil', seed: k.seed, size: 0.07, p: k.p, q: qLook(norm(k.v), [0, 1, 0]), power: k.done ? 1 : 0.4, hurt: 0, glow: k.done ? 0 : 0.6 }); if (haul.hold > 0 && haul.holding?.act === 'transfer') flashes.push({ kind: 'beam', to: k.p, power: haul.hold }); }
  if (haul.hold > 0 && haul.holding?.act === 'beam') { const n = haul.near.find((z) => z.x === haul.holding!.thing); if (n) flashes.push({ kind: 'beam', to: n.rel, power: Math.min(1, haul.hold * 2) }); }
  for (const u of fight.units) list.push({ id: `u${u.id}`, kind: u.kind, side: u.side, seed: u.seed, size: u.size, p: u.p, q: u.q, power: u.power, hurt: Math.max(0, 1 - u.hull / u.full.hull), hit: u.shield > 0 ? u.hit : 0, glow: 0 });
  for (const r of fight.rounds()) list.push({ id: r.id, kind: r.kind, side: 'civil', seed: 1, size: r.kind === 'torpedo' ? 0.014 : 0.008, p: r.p, q: r.q, power: 1, hurt: 0 });
  return { list, flashes };
}
const carried = (t: Thing, i: number): Craft => ({ id: `c${t.id}`, kind: t.kind, side: 'civil', seed: t.seed, size: THING_SIZE[t.kind], p: PLACES[i % PLACES.length], q: i > 1 ? qAxis([0, 0, 1], Math.PI / 2) : [0, 0, 0, 1], power: 0, hurt: 0, carried: true });

/** An evacuation: ships leave the station one after another, faster and faster, all to one side. */
function exodus(centre: V3, size: number, seed: number, now: number, traffic: number): Craft[] {
  const out: Craft[] = [], n = Math.round(14 * traffic), kinds: CraftKind[] = ['shuttle', 'liner', 'shuttle', 'hauler', 'shuttle'], main = new Rng(hash(seed, 41)).dir(), every = 22 / n;
  for (let i = 0; i < n; i++) {
    const age = (now - i * every) % 22, turn = Math.floor((now - i * every) / 22); if (now < i * every) continue; const r = new Rng(hash(seed, i, 43, turn)), kind = kinds[i % kinds.length], dir = norm(add(main, mul(r.dir(), 0.45))), far = size * 0.7 + 0.06 * age + 0.045 * age * age;
    out.push({ id: `e${i}`, kind, side: 'civil', seed: r.seed(), size: kind === 'liner' ? 0.34 : kind === 'hauler' ? 0.22 : 0.06, p: add(centre, mul(dir, far)), q: qLook(dir, [0, 1, 0]), power: Math.min(1, 0.4 + age * 0.12), hurt: 0 });
  }
  return out;
}
/** Shuttles and haulers near a station: they come and go along easy curves, and drones carry the cargo of a docked ship. */
function around(centre: V3, size: number, level: number, seed: number, now: number, traffic: number, dock: DockState | null, x: Colonization): Craft[] {
  const out: Craft[] = [], n = Math.round([1, 3, 6][level - 1] * traffic), kinds: CraftKind[] = level === 3 ? ['shuttle', 'hauler', 'liner', 'shuttle', 'hauler', 'shuttle'] : ['shuttle', 'hauler', 'shuttle'], big: Partial<Record<CraftKind, number>> = { shuttle: 0.06, hauler: 0.22, liner: 0.34 };
  for (let i = 0; i < n; i++) {
    const r = new Rng(hash(seed, i, 19)), kind = kinds[i % kinds.length], span = r.range(50, 110), t = ((now + r.range(0, span)) % span) / span, dir = r.dir(), side = norm(cross(dir, [0.3, 1, 0.1])), s = big[kind]!;
    // In, a slow turn at the station, and out again.
    const path = (u: number): V3 => { const w = (u - 0.5) * 2, a = size * (0.85 + 9 * w * w * Math.abs(w) ** 0.5); return add(mul(dir, a * Math.sign(w || 1) * Math.min(1, Math.abs(w) * 3)), mul(side, size * (0.9 + s) + a * 0.35)); }, p = path(t), q = path(Math.min(1, t + 0.004)); if (len(p) < size * 0.62) continue;
    out.push({ id: `a${i}`, kind, side: 'civil', seed: r.seed(), size: s, p: add(centre, p), q: qLook(norm(sub(q, p)), [0, 1, 0]), power: 0.3 + 0.6 * Math.abs(t - 0.5) * 2, hurt: 0 });
  }
  if (dock && x.loading) {
    const { k, goods } = x.loading, me = centre;
    for (let i = 0; i < 4; i++) { const r = new Rng(hash(seed, i, 23)), u = (k * 2.4 + i * 0.27) % 1, inn = goods > 0 ? u : 1 - u, a = add(me, mul(norm(sub([0, 0, 0], me), [0, 0, 1]), size * 0.42)), side = mul(r.dir(), 0.05), p = add(mul(a, 1 - inn), add([side[0], side[1], side[2]], mul(a, inn * 0.03))); out.push({ id: `d${i}`, kind: 'drone', side: 'civil', seed: i, size: 0.018, p, q: qLook(norm(mul(a, -1)), [0, 1, 0]), power: 0.7, hurt: 0 }); out.push({ id: `d${i}c`, kind: x.loading.large ? 'container' : 'crate', side: 'civil', seed: i * 7, size: x.loading.large ? 0.03 : 0.012, p: add(p, [0, -0.012, 0]), q: [0, 0, 0, 1], power: 0, hurt: 0 }); }
  }
  return out;
}
