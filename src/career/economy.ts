import { clamp } from '../core/math';
import { hash, hashStr, Rng } from '../core/rng';
import type { ShipId } from '../ships/look';
import { FUEL, GOODS, HARM, MARKET, MONEY, PRICE, QUESTS, RANKS, SHIPS, TASTE, TRADED, TROPHY, type Good, type Union } from './balance';
import type { Colony } from './colony';

// ---- Reputation ----
export const rankOf = (reputation: number): number => { let r = 0; while (r + 1 < RANKS.at.length && reputation >= RANKS.at[r + 1]) r++; return r; };
export const discountOf = (reputation: number) => RANKS.discount[rankOf(reputation)];

// ---- Prices of services ----
export const fuelPrice = (reputation: number) => FUEL.price * (1 - discountOf(reputation));
export const repairPrice = (reputation: number) => HARM.repair * (1 - discountOf(reputation));
/** What a finished quest brings: the rate of its rank for this kind of ship, and more than the fuel it takes. */
export const rewardOf = (rank: number, ship: ShipId | null, fuel: number, factor = 1) => Math.round((RANKS.rate[rank] * (ship ? SHIPS[ship].pay : 0.45) * factor + QUESTS.fuel * fuel * FUEL.price) / 10) * 10;

// ---- Purse ----
export interface Purse { credits: number; /** For rescues, and for lost ships that were borrowed. */ debt: number; wreck: number }
/** Money comes in; a part of it goes to the debt first. Returns what was withheld. */
export function earn(p: Purse, sum: number): number {
  const owed = p.debt + p.wreck, held = Math.min(owed, Math.round(sum * MONEY.withheld)), a = Math.min(p.debt, held);
  p.debt -= a; p.wreck -= held - a; p.credits += sum - held; return held;
}
/** Bill of the rescuers. What cannot be paid becomes a debt; at its limit the help is free. */
export function billOf(p: Purse): { sum: number; paid: number; debt: number } {
  const sum = Math.round(MONEY.bill + MONEY.share * p.credits), paid = Math.min(p.credits, sum), debt = Math.min(sum - paid, Math.max(0, MONEY.debt - p.debt));
  p.credits -= paid; p.debt += debt; return { sum: paid + debt, paid, debt };
}

// ---- Market ----
/** What the player has done to a price: lots taken from the market (below zero: brought) and when. Half of it is gone in half an hour. */
export type Trace = [lots: number, at: number];
export type Traces = Partial<Record<Good, Trace>>;
export const faded = (x: Trace | undefined, now: number) => (x ? x[0] * Math.pow(0.5, Math.max(0, now - x[1]) / MARKET.half) : 0);
export function press(all: Traces, good: Good, lots: number, now: number) { const v = faded(all[good], now) + lots; if (Math.abs(v) < 0.05) delete all[good]; else all[good] = [v, now]; }

/** Prices wander by themselves: slow waves that depend only on the place, the goods and the time. */
function wave(id: string, good: Good, now: number): number {
  const r = new Rng(hash(hashStr(id), GOODS.indexOf(good), 541)); let x = 0;
  for (const p of [38, 71, 156]) x += Math.sin((now / 60 / (p * r.range(0.85, 1.15)) + r.f()) * 6.2832);
  return 1 + (MARKET.wave * x) / 3;
}
export interface Quote { good: Good; buy: number; sell: number; mid: number }
/** `traces`: marks of the player on this market; `far`: 0..1 remoteness; `need`: goods asked for after a disaster or in a siege. */
export function middle(c: Colony, good: Good, now: number, traces: Traces, far: number, need = 0): number {
  const taste = TASTE[c.kind][good] ?? 1, want = need && (good === 'medicine' || good === 'food' || good === 'equipment') ? 1 + 0.35 * need : 1;
  return PRICE[good] * taste * wave(c.id, good, now) * (1 + MARKET.far * far * (taste >= 1 ? 1 : 0.2)) * want * Math.exp(stepOf(good) * faded(traces[good], now));
}
const stepOf = (g: Good) => (g === 'data' ? MARKET.stepData : MARKET.step), half = MARKET.spread / 2, coins = (x: number) => Math.max(1, Math.round(x));
/** Price of the next lot. A lot sold right after it was bought always brings less. */
export const buyPrice = (mid: number) => coins(mid * (1 + half));
export const sellPrice = (mid: number, good: Good, rival = false) => coins(mid * Math.exp(-stepOf(good)) * (1 - half) * (rival ? TROPHY.rival : 1));
/** Colonies do not buy what was taken from their own union, and its rival pays more. */
export const accepts = (c: Colony, from: Union | null) => !from || c.union !== from;
export const onSale = (c: Colony, good: Good) => TRADED.includes(good) && c.level >= 2;
export const remoteness = (ly: number) => clamp(Math.log10(Math.max(ly, 10) / 10) / 2.2);
