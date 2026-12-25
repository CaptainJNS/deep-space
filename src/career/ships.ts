import { clamp } from '../core/math';
import { KM_PER_LY } from '../space/units';
import type { Livery, ShipId } from '../ships/look';
import { DOCKING, FUEL, HARM, SHIPS, UPGRADES, VOLUME, type Good, type Union } from './balance';

export const SYSTEMS = ['engine', 'tank', 'shield', 'perk', 'cabin'] as const;
export type SystemId = (typeof SYSTEMS)[number];
/** Goods of one kind in the hold. `from`: whose trophy it is, `loot`: it was picked up and not bought. */
export interface Stack { good: Good; n: number; /** Paid for one lot. */ cost: number; from: Union | null; loot: boolean }
export interface Ship {
  id: number; type: ShipId; model: number;
  fuel: number; shield: number; hull: number;
  up: Record<SystemId, number>;
  livery: Livery | null;
  /** Missiles and torpedoes. */
  ammo: [number, number];
  /** Colony where it waits; null: the player flies it. */
  at: string | null;
  hold: Stack[];
}
export interface Traits {
  speed: number; shield: number; hull: number; tank: number; warp: number; thrust: number; hold: number; seats: number;
  /** Acceleration apart from speed. */
  push: number;
  /** Seconds without a hit before the shield recovers, and the part of it that comes back per second. */
  wait: number; recover: number;
  /** Gain of the perk or of the weapons: 1, 1.1, 1.2, 1.3. */
  perk: number;
}
export const levelsOf = (s: Pick<Ship, 'up'>) => SYSTEMS.reduce((n, k) => n + s.up[k], 0);
/** The Fighter has room for one more seat only. */
export const topLevel = (type: ShipId, sys: SystemId) => (sys === 'cabin' ? SHIPS[type].seats.length - 1 : UPGRADES.price.length);
export const canUpgrade = (s: Pick<Ship, 'up' | 'type'>, sys: SystemId) => s.up[sys] < topLevel(s.type, sys) && levelsOf(s) < UPGRADES.most;
export const upgradePrice = (level: number) => UPGRADES.price[level] ?? Infinity;

export function traits(s: Pick<Ship, 'type' | 'up'>): Traits {
  const b = SHIPS[s.type], u = s.up, U = UPGRADES;
  return {
    speed: b.speed * (1 + U.engine.speed * u.engine), thrust: b.thrust * (1 + U.engine.thrust * u.engine),
    tank: b.tank * (1 + (s.type === 'fighter' ? U.tank.fighter : U.tank.volume) * u.tank), shield: b.shield * (1 + U.shield.strength * u.shield), hull: b.hull,
    warp: b.warp, hold: b.hold, seats: b.seats[Math.min(u.cabin, b.seats.length - 1)], push: 1 - U.tank.push * u.tank - U.cabin.push * u.cabin,
    wait: HARM.wait + U.shield.wait * u.shield, recover: HARM.recover * (1 - U.perk.recovery * u.perk), perk: 1 + U.perk.gain * u.perk,
  };
}
export const newShip = (id: number, type: ShipId, model = 0): Ship => {
  const b = SHIPS[type];
  return { id, type, model, fuel: b.tank, shield: b.shield, hull: b.hull, up: { engine: 0, tank: 0, shield: 0, perk: 0, cabin: 0 }, livery: null, ammo: type === 'fighter' ? [8, 2] : [0, 0], at: null, hold: [] };
};
export const stackVolume = (l: readonly Stack[]) => l.reduce((v, x) => v + x.n * VOLUME[x.good], 0);

/** What cargo does to the ship: 0 empty .. 1 full docks or a full hold of the Industrial. */
export const loadOf = (type: ShipId, docks: number, volume: number) => (type === 'industrial' ? clamp(Math.max(docks / DOCKING.places, volume / SHIPS.industrial.hold)) : 0);
/** Loss of acceleration by a load; the perk of the Industrial makes it smaller. */
export const drag = (load: number, perk: number) => 1 - DOCKING.slow * load * (2 - perk);

// ---- Fuel ----
/** Units of fuel for a warp over a way, at a consumption of 1. */
export function warpFuel(ly: number): number {
  const s = FUEL.steps; if (ly <= s[0][0]) return s[0][1];
  for (let i = 1; i < s.length; i++) if (ly <= s[i][0]) { const [x0, y0] = s[i - 1], [x1, y1] = s[i]; return y0 + (y1 - y0) * (Math.log(ly / x0) / Math.log(x1 / x0)); }
  return s[s.length - 1][1];
}
export const warpFuelKm = (km: number) => warpFuel(km / KM_PER_LY);
/**
 * Part of the price of a warp that is spent when `progress` 0..1 of it is behind and `km` are left. A warp broken off and begun
 * again costs the same as one in a single go, except for the smallest step.
 */
export function spentPart(startKm: number, leftKm: number, progress: number): number {
  const all = warpFuelKm(startKm), least = FUEL.steps[0][1];
  return clamp((all - warpFuelKm(Math.min(leftKm, startKm)) + least * progress) / all);
}

// ---- Harm ----
export interface Harm { shield: number; hull: number }
/** Takes a blow: the shield first, then the hull. `only`: the hull stays safe. */
export function strike(s: Ship, amount: number, only = false): Harm {
  const a = Math.max(0, amount), sh = Math.min(s.shield, a), hu = only ? 0 : Math.min(s.hull, a - sh);
  s.shield -= sh; s.hull -= hu; return { shield: sh, hull: hu };
}
export function recover(s: Ship, t: Traits, calm: number, dt: number) { if (calm >= t.wait && s.shield < t.shield) s.shield = Math.min(t.shield, s.shield + t.shield * t.recover * dt); }
/** Harm of a rock by the strength of the bump, 0.1..1. */
export const rockHarm = (strength: number) => HARM.rock * Math.pow(clamp((strength - 0.1) / 0.9), 1.2);
