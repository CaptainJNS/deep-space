import { clamp, type V3 } from '../core/math';
import { DETAILS, EMBLEMS, MODELS, PATTERNS, SHIP_IDS, type Livery, type RGB, type ShipId } from '../ships/look';
import { COMBAT, GOODS, GROWTH, KINDS, MONEY, QUESTS, UNIONS, UPGRADES, type Good, type Union } from './balance';
import { HOME, settle, tidyName, type Colony } from './colony';
import type { Trace, Traces } from './economy';
import { newShip, stackVolume, SYSTEMS, topLevel, traits, type Ship, type Stack } from './ships';

export const QUEST_KINDS = ['survey', 'worlds', 'minerals', 'mega', 'parcel', 'vip', 'medicine', 'cargo', 'module', 'colonists', 'tow', 'passenger', 'defense', 'escort', 'destroy', 'patrol', 'peace'] as const;
export type QuestKind = (typeof QUEST_KINDS)[number];
export interface Quest {
  id: number; kind: QuestKind;
  /** Ship it is for; null: any. */
  ship: ShipId | null;
  rank: number; urgent: boolean; seed: number; /** Which of the texts. */ text: number;
  /** Colonies: who gives it and who waits for it. */
  from: string; to: string;
  /** Where the work is: a body to study, to land people on, to fight at. Null when the work is at a station. */
  target: string | null;
  pay: number; /** Seconds of flight, forecast of fuel. */ limit: number; fuel: number; risk: number;
  union: Union | null; against: Union | null;
  /** Cargo: volume in the hold, containers outside, seats. */
  volume: number; units: number; seats: number; fragile: boolean; dangerous: boolean;
  /** Play time of the agreement and of the deadline. */
  taken: number; due: number;
  /** Work done so far: 0 on the way there, 1 done and to be reported. */
  step: number;
  /** Containers brought and set in place, enemies beaten, places visited. */
  count: number;
  /** Loss of the reward, 0..1: rough flight or blows; and what a precise drop has added. */
  spoiled: number; bonus: number;
  /** A part of the chain of founding a colony: its number, 0 otherwise. */
  chain: number;
  /** The ship was lent for it. */
  loan: boolean;
  /** Handed over to a ship in flight, not at the station. */
  flight: boolean;
}
export interface Loan {
  /** The ship itself, what it had when it was lent, and the colony it goes back to. */
  ship: Ship; fuel: number; hull: number; ammo: [number, number]; home: string; quest: number;
  /** Play time by which it is due back, 0 while the quest goes on; penalties taken so far. */
  due: number; late: number;
}
/** Something left in the world: a container torn off, a module set in place, wreckage, a disabled ship. */
export interface Thing {
  id: number; kind: 'container' | 'module' | 'scrap' | 'crate' | 'hulk' | 'capsule' | 'section'; sys: string; body: string; p: V3; q: number; seed: number;
  /** Quest it belongs to, goods inside, whose they were. */
  quest: number; good: Good | null; n: number; from: Union | null;
  /** Play time at which it is gone, 0: never. */
  until: number; fixed: boolean;
}
/** What the stations tell: a key of a text and the names in it. */
export interface News { key: string; at: number; colony: string; other: string }
export interface Founding { id: number; step: number; from: string; sys: string; body: string; name: string; at: number; offers: string[] }
export interface State {
  credits: number; debt: number; wreck: number; reputation: number;
  ships: Ship[]; active: number; next: number; loan: Loan | null;
  /** Colonies that differ from the start: grown, founded, burnt, gone. */
  colonies: Colony[];
  traces: Record<string, Traces>;
  /** Prices as they were seen last: play time and [buy, sell]. */
  seen: Record<string, { at: number; list: Partial<Record<Good, [number, number]>> }>;
  quests: Quest[]; /** Offers taken from the boards: "colony:epoch:number". */ taken: string[];
  attitude: Record<Union, number>;
  /** Bought looks: they are kept. */
  paints: string[];
  things: Thing[]; /** Large cargo on the docks of the ship, and people picked up on the way. */ cargo: Thing[]; rescued: number; news: News[]; founding: Founding | null;
  /** Finished quests by kind, and other counts. */
  done: Partial<Record<QuestKind | 'fights' | 'towed' | 'founded' | 'wrecked' | 'docked', number>>;
  /** Step of the first ten minutes. */
  lesson: number;
  /** Last station the ship was at. */
  port: string;
  /** Play time from which a wormhole may be opened again. */
  jump: number;
  /** Money earned: by quests and by trade, for the balance. */
  earned: number; traded: number;
  /** Data of discoveries not sold yet. */
  data: number;
  difficulty: 'easy' | 'normal' | 'none'; met: number;
}
export function freshState(): State {
  return {
    credits: MONEY.start, debt: 0, wreck: 0, reputation: 0, ships: [newShip(1, 'explorer')], active: 1, next: 2, loan: null, colonies: [], traces: {}, seen: {}, quests: [], taken: [],
    attitude: { commonwealth: 0, frontier: 0, reach: 0 }, paints: [], things: [], cargo: [], rescued: 0, news: [], founding: null, done: {}, lesson: 0, port: HOME, jump: 0, earned: 0, traded: 0, data: 0, difficulty: 'normal', met: 0,
  };
}

// ---- Reading a save. It may come from anywhere, so every value is checked and what makes no sense falls back. ----
type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const num = (v: unknown, lo: number, hi: number, def: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : def);
const int = (v: unknown, lo: number, hi: number, def: number) => Math.round(num(v, lo, hi, def));
const one = <T>(v: unknown, list: readonly T[], def: T): T => (list.includes(v as T) ? (v as T) : def);
const maybe = <T>(v: unknown, list: readonly T[]): T | null => (list.includes(v as T) ? (v as T) : null);
const word = (v: unknown, max = 64): string => (typeof v === 'string' && v.length <= max && /^[\w./#:@-]*$/.test(v) ? v : '');
const list = <T>(v: unknown, max: number, fn: (x: unknown) => T | null): T[] => (Array.isArray(v) ? v.slice(0, max).map(fn).filter((x): x is T => x !== null) : []);
const LONG = 1e10, RICH = 1e9;

const rgb = (v: unknown): RGB | null => (Array.isArray(v) && v.length === 3 ? (v.map((x) => num(x, 0, 1, 0.5)) as RGB) : null);
function livery(v: unknown): Livery | null {
  if (!v || typeof v !== 'object') return null; const o = obj(v), d = Array.isArray(o.details) ? o.details : [];
  return { main: rgb(o.main), accent: rgb(o.accent), glow: rgb(o.glow), pattern: one(o.pattern, PATTERNS, 'none'), mark: typeof o.mark === 'string' && /^[A-Z0-9]{0,3}$/.test(o.mark) ? o.mark : '', emblem: maybe(o.emblem, EMBLEMS), wear: num(o.wear, 0, 1, 0), seed: int(o.seed, 0, 4294967295, 0), details: [0, 1, 2, 3].map((i) => maybe(d[i], DETAILS)) };
}
function stack(v: unknown): Stack | null { const o = obj(v), good = maybe(o.good, GOODS), n = int(o.n, 0, 500, 0); return good && n ? { good, n, cost: num(o.cost, 0, 1e5, 0), from: maybe(o.from, UNIONS), loot: o.loot === true } : null; }
function ship(v: unknown): Ship | null {
  const o = obj(v), type = maybe(o.type, SHIP_IDS); if (!type) return null; const s = newShip(int(o.id, 1, 1e6, 1), type, int(o.model, 0, MODELS - 1, 0)), up = obj(o.up); let left = UPGRADES.most;
  for (const k of SYSTEMS) { s.up[k] = Math.min(left, int(up[k], 0, topLevel(type, k), 0)); left -= s.up[k]; }
  const t = traits(s), a = Array.isArray(o.ammo) ? o.ammo : [], w = COMBAT.weapons; s.fuel = num(o.fuel, 0, t.tank, t.tank); s.shield = num(o.shield, 0, t.shield, t.shield); s.hull = num(o.hull, 1, t.hull, t.hull); s.livery = livery(o.livery);
  s.ammo = type === 'fighter' ? [int(a[0], 0, w.missile.count, 0), int(a[1], 0, w.torpedo.count, 0)] : [0, 0]; s.at = word(o.at) || null; s.hold = list(o.hold, 40, stack);
  while (stackVolume(s.hold) > t.hold) s.hold.pop(); return s;
}
function colony(v: unknown): Colony | null {
  const o = obj(v), id = word(o.id); if (!id) return null; const mine = o.mine === true, raw = typeof o.name === 'string' ? o.name : '', name = mine ? tidyName(raw) || 'Haven' : /^@colony\.[\w]+$/.test(raw) ? raw : '@type.port';
  return settle(id, word(o.body, 12) || null, int(o.level, 1, 3, 1), one(o.kind, KINDS, 'port'), maybe(o.union, UNIONS), name, { mine, born: num(o.born, 0, LONG, 0), done: int(o.done, 0, 99, 0), lots: int(o.lots, 0, 9999, 0), stall: num(o.stall, 0, LONG, 0), gone: num(o.gone, 0, LONG, 0), heir: word(o.heir) || null, paid: num(o.paid, 0, LONG, 0), burnt: o.burnt === true });
}
function quest(v: unknown): Quest | null {
  const o = obj(v), kind = maybe(o.kind, QUEST_KINDS), from = word(o.from), to = word(o.to); if (!kind || !from || !to) return null;
  return {
    id: int(o.id, 1, 1e9, 1), kind, ship: maybe(o.ship, SHIP_IDS), rank: int(o.rank, 0, 5, 0), urgent: o.urgent === true, seed: int(o.seed, 0, 4294967295, 0), text: int(o.text, 0, 99, 0), from, to, target: word(o.target) || null,
    pay: num(o.pay, 0, 60000, 0), limit: num(o.limit, 0, 1e6, 600), fuel: num(o.fuel, 0, 1000, 0), risk: int(o.risk, 0, 3, 0), union: maybe(o.union, UNIONS), against: maybe(o.against, UNIONS), volume: num(o.volume, 0, 1000, 0), units: int(o.units, 0, 4, 0), seats: int(o.seats, 0, 20, 0),
    fragile: o.fragile === true, dangerous: o.dangerous === true, taken: num(o.taken, 0, LONG, 0), due: num(o.due, 0, LONG, 0), step: int(o.step, 0, 9, 0), count: int(o.count, 0, 99, 0), spoiled: num(o.spoiled, 0, 1, 0), bonus: num(o.bonus, 0, QUESTS.drop, 0), chain: int(o.chain, 0, 1e6, 0), loan: o.loan === true, flight: o.flight === true,
  };
}
const v3 = (v: unknown): V3 => { const a = Array.isArray(v) ? v : []; return [0, 1, 2].map((i) => num(a[i], -1e9, 1e9, 0)) as V3; };
function thing(v: unknown): Thing | null {
  const o = obj(v), kind = maybe(o.kind, ['container', 'module', 'scrap', 'crate', 'hulk', 'capsule', 'section'] as const), sys = word(o.sys), body = word(o.body, 12); if (!kind || !sys || !body) return null;
  return { id: int(o.id, 1, 1e9, 1), kind, sys, body, p: v3(o.p), q: num(o.q, 0, 7, 0), seed: int(o.seed, 0, 4294967295, 0), quest: int(o.quest, 0, 1e9, 0), good: maybe(o.good, GOODS), n: int(o.n, 0, 100, 0), from: maybe(o.from, UNIONS), until: num(o.until, 0, LONG, 0), fixed: o.fixed === true };
}
const record = <T>(v: unknown, max: number, fn: (x: unknown) => T | null): Record<string, T> => { const out: Record<string, T> = {}; for (const [k, x] of Object.entries(obj(v)).slice(0, max)) { const y = word(k) && fn(x); if (y) out[k] = y; } return out; };
const byGood = <T>(v: unknown, fn: (x: unknown[]) => T): Partial<Record<Good, T>> => { const out: Partial<Record<Good, T>> = {}, o = obj(v); for (const g of GOODS) if (Array.isArray(o[g])) out[g] = fn(o[g] as unknown[]); return out; };

export function readState(raw: unknown): State {
  const o = obj(raw), f = freshState(), a = obj(o.attitude), d = obj(o.done), fo = obj(o.founding), lo = obj(o.loan);
  const ships = list(o.ships, 40, ship).filter((s, i, all) => all.findIndex((x) => x.id === s.id) === i); if (!ships.length) ships.push(newShip(1, 'explorer'));
  const lent = o.loan ? ship(lo.ship) : null, own = new Set(ships.map((s) => s.id)); if (lent) while (own.has(lent.id)) lent.id++;
  const active = int(o.active, 1, 1e6, 1), here = own.has(active) || lent?.id === active ? active : ships[0].id, ammo = Array.isArray(lo.ammo) ? lo.ammo : [];
  const quests = list(o.quests, QUESTS.most + 6, quest), top = Math.max(f.next, ...ships.map((s) => s.id + 1), (lent?.id ?? 0) + 1, ...quests.map((q) => q.id + 1));
  const done: State['done'] = {}; for (const k of [...QUEST_KINDS, 'fights', 'towed', 'founded', 'wrecked', 'docked'] as const) if (d[k] !== undefined) done[k] = int(d[k], 0, 1e6, 0);
  const s: State = {
    credits: int(o.credits, 0, RICH, f.credits), debt: int(o.debt, 0, MONEY.debt, 0), wreck: int(o.wreck, 0, 1e5, 0), reputation: int(o.reputation, 0, 1e5, 0), ships, active: here, next: int(o.next, top, 1e9, top),
    loan: lent && word(lo.home) ? { ship: lent, fuel: num(lo.fuel, 0, 999, 0), hull: num(lo.hull, 0, 999, 0), ammo: [int(ammo[0], 0, 8, 0), int(ammo[1], 0, 2, 0)], home: word(lo.home), quest: int(lo.quest, 0, 1e9, 0), due: num(lo.due, 0, LONG, 0), late: int(lo.late, 0, 1e5, 0) } : null,
    colonies: list(o.colonies, 200, colony), traces: record(o.traces, 200, (x) => byGood<Trace>(x, (y) => [num(y[0], -500, 500, 0), num(y[1], 0, LONG, 0)])), seen: record(o.seen, 200, (x) => ({ at: num(obj(x).at, 0, LONG, 0), list: byGood<[number, number]>(obj(x).list, (y) => [num(y[0], 0, 1e5, 0), num(y[1], 0, 1e5, 0)]) })),
    quests, taken: list(o.taken, 60, (x) => word(x, 90) || null), attitude: Object.fromEntries(UNIONS.map((u) => [u, num(a[u], -100, 100, 0)])) as State['attitude'], paints: list(o.paints, 400, (x) => word(x, 40) || null), things: list(o.things, 80, thing), cargo: list(o.cargo, 4, thing), rescued: int(o.rescued, 0, 20, 0),
    news: list(o.news, 12, (x) => { const n = obj(x), key = word(n.key, 40), at = word(n.colony); return key && at ? { key, at: num(n.at, 0, LONG, 0), colony: at, other: word(n.other) } : null; }),
    founding: o.founding && word(fo.from) ? { id: int(fo.id, 1, 1e6, 1), step: int(fo.step, 0, 9, 0), from: word(fo.from), sys: word(fo.sys), body: word(fo.body, 12), name: typeof fo.name === 'string' ? tidyName(fo.name) : '', at: num(fo.at, 0, LONG, 0), offers: list(fo.offers, 6, (x) => word(x) || null) } : null,
    done, lesson: int(o.lesson, 0, 99, 0), port: word(o.port) || HOME, jump: num(o.jump, 0, LONG, 0), earned: int(o.earned, 0, RICH, 0), traded: int(o.traded, -RICH, RICH, 0), data: int(o.data, 0, 999, 0), difficulty: one(o.difficulty, ['easy', 'normal', 'none'] as const, 'normal'), met: int(o.met, 0, 1e6, 0),
  };
  if (!s.loan && !own.has(s.active)) s.active = ships[0].id;
  // The ship the player flies waits nowhere.
  for (const x of ships) if (x.id === s.active) x.at = null; else x.at ??= HOME;
  if (s.colonies.filter((c) => c.mine).length > GROWTH.most) s.colonies = s.colonies.filter((c, i, all) => !c.mine || all.slice(0, i).filter((x) => x.mine).length < GROWTH.most);
  return s;
}
export type { Traces };
