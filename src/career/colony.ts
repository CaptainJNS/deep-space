import { mul, qAxis, qLook, qMul, qRot, sub, type Quat, type V3 } from '../core/math';
import { hash, Rng } from '../core/rng';
import { TIME_SCALE } from '../core/time';
import type { Loc } from '../space/frames';
import { universeLy } from '../space/frames';
import type { Catalog } from '../universe/catalog';
import { bodyPositions, isGiant, orbitPos } from '../universe/system';
import type { Body, Orbit, System } from '../universe/types';
import { GROWTH, KINDS, type ColonyKind, type Union } from './balance';

/**
 * Colonies are a layer over the world: the generator knows nothing about them. A system has one colony at most, so the id of
 * the system is the id of the colony, and its station is one more body there.
 */
export const PORT = 'p0';
export const portId = (sys: string) => `${sys}#${PORT}`;
export const isPort = (id: string | null | undefined): id is string => !!id && id.endsWith('#' + PORT);
export const sysOf = (id: string) => id.split('#')[0];

export interface Colony {
  /** System and the body it lives at; null: the station circles the star. */
  id: string; body: string | null;
  /** 1 outpost, 2 settlement, 3 developed colony. */
  level: number; kind: ColonyKind; union: Union | null;
  /** A translation key with "@" or a name given by the player. */
  name: string;
  /** Founded by the player, at this play time. */
  mine: boolean; born: number;
  /** Quests done for it and lots of supplies brought since the last level. */
  done: number; lots: number;
  /** Growth has stopped until this play time: a defense has failed. */
  stall: number;
  /** Play time of its end, 0 while it lives. Its people settle elsewhere later: `heir` is the new place. */
  gone: number; heir: string | null;
  /** Play time of the last payment to the founder. */
  paid: number;
  /** A disaster burnt the planet, and help is needed. */
  burnt: boolean;
}
type Start = [id: string, body: string | null, level: number, kind: ColonyKind, union: Union | null, name: string];
/** The same for every player. The core, the frontier, then a developed colony with outposts around it in each of three galaxies. */
const START: Start[] = [
  ['0/r0', '3', 3, 'port', 'commonwealth', 'sol'], ['0/r2', null, 2, 'industrial', 'commonwealth', 'centauri'], ['0/r5', '1', 2, 'mining', null, 'eridani'], ['0/r6', '4', 3, 'scientific', 'commonwealth', 'trappist'], ['0/r1', '2', 1, 'scientific', 'commonwealth', 'proxima'],
  ['0/1.-1301.1.0.2', '3', 2, 'agrarian', 'commonwealth', 'lagoon'], ['0/0.-2600.3.2.2', '1', 2, 'agrarian', 'frontier', 'meadow'], ['0/1.-1299.3.-2.5', '7', 3, 'industrial', 'frontier', 'forge'], ['0/1.-1298.1.1.5', '4', 2, 'port', null, 'crossroads'],
  ['0/1.-1301.0.1.8', '2', 2, 'mining', 'frontier', 'quarry'], ['0/r9', null, 1, 'mining', 'frontier', 'ember'], ['0/r7', null, 1, 'scientific', 'commonwealth', 'lyre'],
  ['0/1.-1294.2.-1.3', '6', 1, 'mining', 'frontier', 'icefall'], ['0/1.-1308.5.7.2', '3', 2, 'agrarian', 'frontier', 'harvest'], ['0/1.-1300.3.-14.4', '2', 1, 'mining', 'frontier', 'crucible'], ['0/1.-1291.4.15.3', '2', 2, 'port', null, 'caravan'], ['0/2.-529.0.-2.16', '5', 1, 'scientific', 'frontier', 'beacon'],
  ['0/1.-1278.2.-14.0', '5', 1, 'mining', 'frontier', 'rings'], ['0/1.-1308.0.31.5', '1', 1, 'industrial', null, 'anvil'], ['0/1.-1318.3.-34.2', '8', 1, 'agrarian', 'frontier', 'tide'], ['0/1.-1260.6.14.1', '2', 2, 'agrarian', 'frontier', 'orchard'], ['0/1.-1346.5.18.0', '5', 1, 'scientific', 'frontier', 'lastlight'],
  ['3/2.-99.-23.19.51', '4', 3, 'port', 'reach', 'magellan'], ['3/2.-99.-23.18.22', '6', 1, 'agrarian', null, 'albatross'], ['3/1.-243.-56.49.12', '5', 1, 'mining', 'reach', 'trawler'], ['3/1.-250.-55.60.0', '1', 1, 'industrial', 'reach', 'shipyard'], ['3/1.-267.-56.40.10', '2', 1, 'scientific', 'reach', 'lighthouse'],
  ['1/1.1108.-1280.366.3', '6', 3, 'scientific', 'reach', 'andromeda'], ['1/1.1105.-1277.368.3', '4', 1, 'mining', null, 'halfway'], ['1/1.1106.-1278.361.3', '6', 1, 'mining', 'reach', 'chain'], ['1/1.1119.-1277.362.6', '1', 1, 'industrial', 'reach', 'cassiopeia'], ['1/1.1108.-1277.387.2', '3', 1, 'agrarian', 'reach', 'cepheus'],
  ['2/1.375.-107.-384.25', '3', 3, 'industrial', 'reach', 'triangulum'], ['2/1.372.-105.-385.2', '6', 1, 'scientific', null, 'compass'], ['2/1.376.-106.-387.7', '5', 1, 'mining', 'reach', 'plumb'], ['2/1.382.-105.-376.10', '1', 1, 'mining', 'reach', 'dune'], ['2/1.357.-103.-371.9', '3', 1, 'agrarian', 'reach', 'shoal'],
];
export const START_NAMES = START.map((s) => s[5]);
export const settle = (id: string, body: string | null, level: number, kind: ColonyKind, union: Union | null, name: string, more: Partial<Colony> = {}): Colony =>
  ({ id, body, level, kind, union, name, mine: false, born: 0, done: 0, lots: 0, stall: 0, gone: 0, heir: null, paid: 0, burnt: false, ...more });
export const startColonies = (): Map<string, Colony> => new Map(START.map(([id, body, level, kind, union, name]) => [id, settle(id, body, level, kind, union, `@colony.${name}`)]));

/** Where rescuers tow a ship and where a new game begins. */
export const HOME = '0/r0';
/** Size of a station by level, km. */
export const PORT_SIZE = [1.2, 2.5, 5];

/** Speed of a station on its orbit, km per second of play: a faster one could not be caught by a ship that slows down near it. */
const DRIFT = 0.5;
/** The station of a colony as a body of its system. Null if there is nothing left to circle. */
export function portBody(c: Colony, sys: System): Body | null {
  const host = c.body ? sys.byKey.get(c.body) : null; if (c.gone || (c.body && !host)) return null;
  const size = PORT_SIZE[c.level - 1], star = sys.bodies[0], r = new Rng(hash(star.seed, 2051, c.body ? 7 : 3)), near = host ? host.radius * 2.15 : star.clearance * 3.1;
  // Never inside the rings, and below the lowest moon.
  const moons = sys.bodies.filter((b) => b.orbit && b.parent === (host?.key ?? null) && !b.port && b !== host).map((b) => b.orbit!.a * (1 - b.orbit!.e) - b.clearance * 2).filter((x) => x > near * 0.9);
  const a = Math.min(Math.max(near, host?.ring ? host.ring.outer * 1.16 : 0), host ? Math.max(host.radius * 1.7, Math.min(...moons, Infinity) * 0.86) : Infinity);
  const o: Orbit = { a, e: 0, incl: r.range(-0.12, 0.12), node: r.range(0, 6.28), peri: 0, period: Math.max(86400 * 30, (6.2832 * a * TIME_SCALE) / DRIFT), phase: r.f() }, axis = facing(sys, host ?? null, o, r);
  return {
    id: portId(sys.id), key: PORT, type: 'port', name: c.name, parent: host?.key ?? null, radius: size / 2, boundary: size * 0.62, clearance: size * 2, arrive: size * 2.6, mode: 'blocked', hidden: false,
    orbit: o, axis, spin: 0, seed: r.seed(), over: true, port: { level: c.level, kind: c.kind },
  };
}
/** A station hangs over the day side with its bay turned outwards: whoever comes to it sees the lit planet behind. The orbit is slow, so this lasts for hours of play. */
function facing(sys: System, host: Body | null, o: Orbit, r: Rng): Quat {
  const want = r.range(0.5, 0.85) * (r.chance(0.5) ? 1 : -1), side = r.range(0.3, 0.5) * (r.chance(0.5) ? 1 : -1), tilt = r.range(-0.12, 0.12);
  const place = (p: number): V3 => { const v = orbitPos({ ...o, phase: p }, 0); return !host ? qRot(sys.tilt, v) : host.planet && isGiant(host.planet.kind) ? qRot(host.axis, v) : v; };
  const angle = (v: V3) => Math.atan2(v[0], v[2]), turn = (x: number) => Math.abs(Math.atan2(Math.sin(x), Math.cos(x)));
  if (host) {
    const at = bodyPositions(sys, 0), sun = angle(sub(at.get('0')!, at.get(host.key)!)); let best = Infinity, phase = o.phase;
    for (let i = 0; i < 48; i++) { const d = turn(angle(place(i / 48)) - sun - want); if (d < best) { best = d; phase = i / 48; } }
    o.phase = phase;
  }
  // Around a star the light must not come from straight behind.
  const out = angle(place(o.phase)) + (host ? side : Math.sign(side) * 1.9);
  return qMul(qAxis([0, 1, 0], out + Math.PI), qAxis([1, 0, 0], tilt));
}
/** The way out of the docking bay of a station. */
export const bayOf = (b: Body): V3 => qRot(b.axis, [0, 0, -1]);
/** Where a ship floats after it has left the station: relative to its centre, and the way it looks. */
export function berth(b: Body, away = 1.15): { p: V3; q: Quat } { const out = bayOf(b); return { p: mul(out, b.boundary * away), q: qLook(out, [0, 1, 0]) }; }

/** Regions: the core, the frontier and every other galaxy. Each has an independent station that always takes the ship in. */
const SUN: V3 = [-26000, 55, 0];
export function regionOf(cat: Catalog, id: string): string {
  const gal = +id.split('/')[0]; if (gal) return `G${gal}`;
  const p = cat.system(id)?.pos ?? SUN; return Math.hypot(p[0] - SUN[0], p[1] - SUN[1], p[2] - SUN[2]) <= 110 ? 'core' : 'frontier';
}
export const fromSun = (p: V3) => Math.hypot(p[0] - SUN[0], p[1] - SUN[1], p[2] - SUN[2]);
/** Straight way between a place and a colony, light years. */
export function wayTo(cat: Catalog, from: Loc, t: number, id: string): number {
  const s = cat.system(id); if (!s) return Infinity;
  const a = universeLy(cat, from, t), b = universeLy(cat, { gal: s.gal, sys: null, body: null, p: s.pos }, t); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

// ---- Names given by players ----
/** Only what can be shown safely and read by others: no control characters, no direction marks, no leading "@" of our own keys. */
export const tidyName = (s: string): string => [...s.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim().replace(/^@+/, '')].slice(0, GROWTH.name).join('').trim();
const FIRST = ['New', 'Port', 'Far', 'Clear', 'Bright', 'North', 'First', 'Long'], LAST = ['Haven', 'Harbor', 'Dawn', 'Reach', 'Meadow', 'Anchor', 'Landing', 'Horizon', 'Spring', 'Hearth'];
const ERSTE = ['Новая', 'Дальняя', 'Ясная', 'Светлая', 'Северная', 'Первая', 'Тихая', 'Вольная'], LETZTE = ['Гавань', 'Заря', 'Пристань', 'Поляна', 'Надежда', 'Звезда', 'Долина', 'Опора', 'Весна', 'Высота'];
/** A ready name for a new colony. */
export function offerName(seed: number, lang: string): string { const r = new Rng(hash(seed, 611)), [a, b] = lang === 'ru' ? [ERSTE, LETZTE] : [FIRST, LAST]; return `${r.pick(a)} ${r.pick(b)}`; }
export const kindFor = (type: string, seed: number): ColonyKind => (type === 'earthlike' || type === 'ocean' ? (seed % 2 ? 'agrarian' : 'port') : type === 'lava' || type === 'rocky' ? 'mining' : type === 'desert' ? 'industrial' : type === 'ice' ? 'scientific' : KINDS[seed % KINDS.length]);
