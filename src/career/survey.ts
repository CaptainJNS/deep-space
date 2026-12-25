import { add, clamp, len, mul, norm, qConj, qRot, type V3 } from '../core/math';
import { hash, Rng } from '../core/rng';
import { bodyRotation } from '../universe/system';
import type { Body } from '../universe/types';
import { SURVEY } from './balance';
import type { Quest, QuestKind } from './state';

/** The map has this many cells around the equator and from pole to pole. */
export const MAP_W = 96, MAP_H = 48;
const CELLS: V3[] = [], AREA: number[] = [];
for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) { const a = ((x + 0.5) / MAP_W - 0.5) * 2 * Math.PI, b = ((y + 0.5) / MAP_H - 0.5) * Math.PI, c = Math.cos(b); CELLS.push([Math.sin(a) * c, Math.sin(b), Math.cos(a) * c]); AREA.push(c); }
const WHOLE = AREA.reduce((s, x) => s + x, 0);

/** How often a survey finds what it looks for, by the type of the planet. The Moon and its like are empty. */
const LUCK: Partial<Record<QuestKind, Record<string, number>>> = {
  survey: { earthlike: 0.8, ocean: 0.55 }, worlds: { earthlike: 0.9, ocean: 0.5, desert: 0.5, ice: 0.35 }, minerals: { lava: 0.7, rocky: 0.6, desert: 0.6 }, patrol: { gasGiant: 0.4, iceGiant: 0.4, earthlike: 0.35, rocky: 0.45, ocean: 0.35 },
};
/** Whether there is anything to be found. Known to the game from the start, to the player only after the survey. */
export const hasFind = (q: Quest, type: string) => q.kind === 'mega' || new Rng(hash(q.seed, 71)).f() < (LUCK[q.kind]?.[type] ?? 0);

/** Which parts of a body have been seen from orbit. Kept while the game runs, so a survey can be interrupted. */
export class Survey {
  readonly seen = new Uint8Array(MAP_W * MAP_H); /** Grows with every new cell. */ version = 0;
  /** Part of the surface seen, 0..1. */ part = 0;
  /** The point under the ship in the axes of the body, and how far around it the ship sees, radians. */ at: V3 = [0, 1, 0]; reach = 0;
  /** Where the find lies, if there is one. */ readonly find: V3 | null;
  constructor(readonly body: Body, q: Quest, readonly found: boolean) { this.find = found && q.kind !== 'mega' ? new Rng(hash(q.seed, 72)).dir() : null; }
  /** 0..1 up to the verdict: the last crumbs of the map are not waited for, unless the find lies in them. */
  get done() { return Math.min(clamp(this.part / SURVEY.need), this.find && !this.spotted ? 0.99 : 1); }
  /** The find has been flown over already. */
  get spotted() { return !!this.find && this.seen[cellOf(this.find)] > 0; }
  /** `up`: from the centre of the body to the ship, `r`: distance in radii of the body. Returns where to turn next, world axes. */
  look(up: V3, r: number, t: number, wide: number): V3 {
    const rot = bodyRotation(this.body, t), p = (this.at = norm(qRot(qConj(rot), up))); this.reach = clamp(Math.acos(1 / Math.max(r, 1.0001)) * SURVEY.view, SURVEY.reach[0], SURVEY.reach[1]) * wide;
    const edge = Math.cos(this.reach); let left: V3 = [0, 0, 0], sum = 0, fresh = false;
    for (let i = 0; i < CELLS.length; i++) {
      const c = CELLS[i], d = c[0] * p[0] + c[1] * p[1] + c[2] * p[2];
      if (this.seen[i]) { sum += AREA[i]; continue; } if (d > edge) { this.seen[i] = 255; sum += AREA[i]; fresh = true; continue; }
      // What is near draws the ship stronger than what lies on the other side.
      left = add(left, mul(c, AREA[i] * Math.exp(1.6 * d)));
    }
    if (fresh) { this.part = sum / WHOLE; this.version++; } if (this.find && !this.spotted && this.part > SURVEY.need) return qRot(rot, this.find); return len(left) > 1e-9 ? qRot(rot, norm(left)) : up;
  }
}
const cellOf = (d: V3) => { const x = Math.floor((Math.atan2(d[0], d[2]) / (2 * Math.PI) + 0.5) * MAP_W) % MAP_W, y = Math.min(MAP_H - 1, Math.floor((Math.asin(clamp(d[1], -1, 1)) / Math.PI + 0.5) * MAP_H)); return y * MAP_W + x; };
