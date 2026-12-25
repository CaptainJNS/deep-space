import { len } from '../core/math';
import type { Sim } from '../flight/sim';
import { warpTime } from '../flight/tuning';
import { relKm, type Loc } from '../space/frames';
import type { Catalog, Query } from '../universe/catalog';
import type { Obj } from '../universe/types';

/** Stops of a route put together by hand, and of one found by the search. */
export const MAX_STOPS = 30, FOUND_STOPS = 10;

/** An ordered list of stops with progress. */
export class Route {
  stops: string[] = [];
  index = 0;
  get current(): string | null { return this.stops[this.index] ?? null; }
  get done() { return this.stops.length > 0 && this.index >= this.stops.length; }
  set(stops: string[]) { this.stops = stops.slice(0, MAX_STOPS); this.index = 0; }
  /** Stops that are still ahead, the current one included. */
  has(id: string) { return this.stops.indexOf(id, this.index) >= 0; }
  /** Puts a stop at the end. False when there is no room. One already passed may be visited again. */
  add(id: string): boolean {
    if (this.has(id)) return true;
    this.forget(id); if (!this.room()) return false;
    this.stops.push(id); return true;
  }
  /** Puts a stop before all others that are ahead. When there is no room the last one gives way. */
  aim(id: string) {
    if (this.current === id) return;
    this.forget(id); if (!this.room()) this.stops.pop();
    this.stops.splice(this.index, 0, id);
  }
  private forget(id: string) { const i = this.stops.indexOf(id); if (i >= 0) this.remove(i); }
  /** Passed stops are dropped first. */
  private room() { while (this.stops.length >= MAX_STOPS && this.index > 0) this.remove(0); return this.stops.length < MAX_STOPS; }
  remove(i: number) {
    this.stops.splice(i, 1);
    if (i < this.index) this.index--;
    this.index = Math.min(this.index, this.stops.length);
  }
  move(i: number, by: number) {
    const j = i + by;
    if (j < 0 || j >= this.stops.length) return;
    [this.stops[i], this.stops[j]] = [this.stops[j], this.stops[i]];
  }
  clear() { this.stops = []; this.index = 0; }
  /** Stops that no longer exist are replaced by what remains in their place. */
  mend(cat: Catalog) {
    if (this.stops.every((id) => cat.resolve(id))) return;
    const now = this.current, next = this.stops.map((id) => cat.heir(id)), out: string[] = []; let index = 0;
    next.forEach((id, i) => { if (id && !out.includes(id)) out.push(id); if (i < this.index) index = out.length; });
    this.stops = out; const at = now ? out.indexOf(cat.heir(now) ?? '') : -1; this.index = at >= 0 ? at : Math.min(index, out.length);
  }
}

export interface RouteOption { kind: 'nearest' | 'short' | 'long'; stops: Obj[]; km: number; seconds: number }

export function describeStops(cat: Catalog, from: Loc, stops: Obj[], t: number, scale = 1e4, shortcuts = false, pace = 1, push = 1): { km: number; seconds: number; legs: number[] } {
  let at = from, km = 0, seconds = 0;
  const legs: number[] = [];
  for (const o of stops) {
    const to = cat.locOf(o);
    let d = legDistance(cat, at, o, t), s = warpTime(d, scale, o.arrive || o.radius * 4, pace, push);
    if (shortcuts) {
      const via = wormholeShortcut(cat, at, o, t, scale, pace, push);
      if (via && via.seconds < s) { d = via.km; s = via.seconds; }
    }
    km += d; seconds += s; legs.push(d);
    at = to; scale = Math.max((o.arrive || o.radius * 4) * 0.5, 1e3);
  }
  return { km, seconds, legs };
}
function legDistance(cat: Catalog, at: Loc, o: Obj, t: number) {
  const d = len(relKm(cat, at, cat.locOf(o), t));
  return o.body?.belt ? Math.abs(d - o.body.belt.a) : d;
}

/** Best trip through a wormhole already explored, if any. */
export function wormholeShortcut(cat: Catalog, from: Loc, to: Obj, t: number, scale = 1e4, pace = 1, push = 1): { enter: string; exit: string; km: number; seconds: number } | null {
  let best: { enter: string; exit: string; km: number; seconds: number } | null = null;
  const target = cat.locOf(to);
  for (const [a, b] of cat.links) for (const [enter, exit] of [[a, b], [b, a]]) {
    const oe = cat.resolve(enter), ox = cat.resolve(exit);
    if (!oe || !ox) continue;
    const d1 = len(relKm(cat, from, cat.locOf(oe), t)), d2 = len(relKm(cat, cat.locOf(ox), target, t));
    const s = warpTime(d1, scale, oe.radius, pace, push) + 9 + warpTime(d2, ox.radius, to.arrive || to.radius * 4, pace, push);
    if (!best || s < best.seconds) best = { enter, exit, km: d1 + d2, seconds: s };
  }
  return best;
}

/** Nearest-neighbour ordering starting from the ship. */
export function orderStops(cat: Catalog, from: Loc, list: Obj[], t: number): Obj[] {
  const left = [...list], out: Obj[] = [];
  let at = from;
  while (left.length) {
    let bi = 0, bd = Infinity;
    left.forEach((o, i) => { const d = len(relKm(cat, at, cat.locOf(o), t)); if (d < bd) { bd = d; bi = i; } });
    const [o] = left.splice(bi, 1);
    out.push(o); at = cat.locOf(o);
  }
  return out;
}

export function findRoutes(sim: Sim, q: Query, skipVisited: boolean): RouteOption[] {
  const { cat, t } = sim;
  const here = sim.loc.sys && sim.loc.body ? `${sim.loc.sys}#${sim.loc.body}` : '';
  const list = cat.nearest(q, sim.loc, t, FOUND_STOPS, (id) => id === here || (skipVisited && sim.visited.has(id)));
  const mk = (kind: RouteOption['kind'], n: number): RouteOption => {
    const stops = orderStops(cat, sim.loc, list.slice(0, n), t);
    const { km, seconds } = describeStops(cat, sim.loc, stops, t, sim.scale, true, sim.pace, sim.push);
    return { kind, stops, km, seconds };
  };
  if (!list.length) return [];
  const out = [mk('nearest', 1)];
  if (list.length >= 3) out.push(mk('short', Math.min(5, list.length)));
  if (list.length > 5) out.push(mk('long', list.length));
  return out;
}
