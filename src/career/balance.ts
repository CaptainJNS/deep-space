import type { ShipId } from '../ships/look';

/** Every number of Colonization that can be tuned. The rules live in the files next to this one; this one has no logic. */

// ---- Ships (U47, U67, U68) ----
export interface Base { speed: number; shield: number; hull: number; tank: number; /** Fuel in a warp and under thrust, against the Explorer. */ warp: number; thrust: number; /** m³ */ hold: number; seats: number[]; price: number; /** Part of the reward of its quests. */ pay: number }
export const SHIPS: Record<ShipId, Base> = {
  explorer: { speed: 1, shield: 120, hull: 100, tank: 130, warp: 1, thrust: 1, hold: 100, seats: [5, 7, 8, 10], price: 6000, pay: 1 },
  streamlined: { speed: 1.6, shield: 90, hull: 70, tank: 70, warp: 0.6, thrust: 1.8, hold: 60, seats: [3, 4, 5, 6], price: 8000, pay: 1.1 },
  industrial: { speed: 0.6, shield: 200, hull: 150, tank: 200, warp: 1.6, thrust: 1.5, hold: 1000, seats: [10, 13, 17, 20], price: 22000, pay: 1.5 },
  fighter: { speed: 1.25, shield: 60, hull: 110, tank: 60, warp: 1.1, thrust: 1, hold: 20, seats: [1, 2], price: 14000, pay: 1.3 },
};
export const UPGRADES = {
  price: [600, 1800, 5000], /** Part of the price that comes back when a level is taken off. */ back: 0.5, most: 6,
  engine: { speed: 0.07, thrust: 0.10 }, tank: { volume: 0.10, fighter: 0.05, push: 0.03 }, shield: { strength: 0.10, wait: 1 }, perk: { gain: 0.10, recovery: 0.05 }, cabin: { push: 0.03 },
};
export const HANGAR = { model: 500, delivery: 300, /** One missile, one torpedo. */ ammo: [30, 120], paint: { hull: 400, accent: 200, glow: 300, pattern: 600, mark: 200, emblem: 1500 }, detail: { antenna: 500, fins: 800, fairing: 1200, lamps: 600, block: 900, mast: 700, rails: 1500, dome: 3000 } };

// ---- Fuel (U48) ----
export const FUEL = {
  /** Price of a warp by its length: [light years, units]. Between the steps it grows evenly with the logarithm of the way. */
  steps: [[0.02, 2], [100, 6], [1000, 10], [1e5, 20], [1.5e5, 50]] as [number, number][],
  /** Under thrust, units per minute, and what boost makes of it. */
  thrust: 1, boost: 3,
  /** Thrust that is left with an empty tank. */
  empty: 0.1,
  /** Credits per unit; a station fills the tank to this part on credit. */
  price: 10, credit: 0.3,
};

// ---- Shield, hull and harm (U49, U60) ----
export const HARM = {
  recover: 0.02, wait: 6,
  /** Shield per second in the danger zone of a star or a disk: at its edge and at the closest. */
  heat: [6, 12], /** Where the zone begins, 0..1 of closeness. */ zone: 0.3,
  rock: 30, wave: 0.5, repair: 8,
  /** Parts of the hull at which it smokes and at which the alarm sounds; what is left of the speed then. */
  smoke: 0.5, alarm: 0.25, limp: 0.8,
};
/** A warp charged by a dangerous pass: seconds in the zone, how much faster it is. */
export const DARE = { time: 8, pace: 1.5 };

// ---- Rescue, money (U50, U54) ----
export const MONEY = { start: 500, bill: 500, share: 0.1, debt: 3000, withheld: 0.3, left: 0.3, /** Loss of a borrowed ship, part of its price. */ wreck: 0.3 };

// ---- Reputation (U55) ----
export const RANKS = {
  at: [0, 100, 250, 450, 700, 1000], discount: [0, 0.04, 0.08, 0.12, 0.16, 0.20], rate: [420, 680, 1050, 1550, 2350, 3600],
  /** Reach of quests, light years; Infinity leads to other galaxies. */
  reach: [100, 1000, 60000, Infinity, Infinity, Infinity],
};
export const REPUTATION = { done: 20, perRank: 5, late: -10, given: -15, failed: -25, tow: -10 };

// ---- Quests (U53) ----
export const QUESTS = {
  most: 3, renew: 20 * 60, /** By the level of the station. */ board: [[1, 3], [3, 5], [5, 8]],
  slack: 1.4, urgent: 1.1, late: 0.5, /** Fuel in a reward. */ fuel: 1.5, urgentPay: 1.25,
  vip: { sharp: 0.04, most: 0.5 }, fragile: 0.5, dangerous: { harm: 30, pay: 1.25 }, drop: 0.15,
};

/** Work from orbit: the ship flies over the surface until this part of it is seen. `period`: seconds for a turn around the body, `height`: radius of the orbit in radii of the body, `view`: part of the way to the horizon the instruments see, `reach`: limits of that, radians, `turn`: how fast the orbit turns to what is not seen yet, rad/s. */
export const SURVEY = { need: 0.9, period: 23, height: 2, view: 0.78, reach: [0.36, 0.82] as [number, number], turn: 0.55, /** Part of the reward added for a find. */ find: 0.1, /** Seconds to read the verdict before the autopilot goes on. */ read: 7 };

// ---- Goods (U54, U66, U68) ----
export const GOODS = ['water', 'food', 'metals', 'rare', 'equipment', 'medicine', 'electronics', 'samples', 'ammo', 'data'] as const;
export type Good = (typeof GOODS)[number];
/** The first six are traded; the rest is found, never bought. */
export const TRADED: Good[] = ['water', 'food', 'metals', 'rare', 'equipment', 'medicine'];
/** Volume of a lot, m³. */
export const LOT = 10;
export const VOLUME: Record<Good, number> = { water: 10, food: 10, metals: 10, rare: 10, equipment: 10, medicine: 10, electronics: 10, samples: 2, ammo: 10, data: 0 };
export const PRICE: Record<Good, number> = { water: 45, food: 80, metals: 110, rare: 300, equipment: 240, medicine: 210, electronics: 190, samples: 240, ammo: 90, data: 180 };
export const KINDS = ['mining', 'agrarian', 'industrial', 'scientific', 'port'] as const;
export type ColonyKind = (typeof KINDS)[number];
/** What a colony has plenty of (below 1) and what it lacks (above 1). */
export const TASTE: Record<ColonyKind, Partial<Record<Good, number>>> = {
  mining: { metals: 0.72, rare: 0.78, food: 1.28, water: 1.2, equipment: 1.15 },
  agrarian: { food: 0.7, water: 0.75, equipment: 1.22, metals: 1.12, medicine: 1.15 },
  industrial: { equipment: 0.75, metals: 1.22, rare: 1.25, food: 1.12, electronics: 1.1 },
  scientific: { medicine: 0.72, rare: 1.2, samples: 1.3, electronics: 1.2, water: 1.1, data: 1.15 },
  port: { food: 1.05, water: 1.02, metals: 1, equipment: 0.95 },
};
export const MARKET = { spread: 0.08, /** Change of a price per lot bought or sold, and the time in which half of it is gone, s. */ step: 0.0032, /** The same for data: they lose their price quickly. */ stepData: 0.06, half: 30 * 60, wave: 0.12, far: 0.18, most: 0.9, /** Income from trade against that from quests. */ limit: 0.7, trophies: 0.3 };

// ---- Colonies (U51, U61) ----
export const GROWTH = { quests: 3, supplies: [40, 120], /** Credits per hour for the founder by level. */ share: [120, 300, 700], most: 20, name: 24, refound: 60 * 60, /** Colonies this near feel the trouble of a neighbour, light-years. */ near: 400 };
export const COLONISTS = { small: { people: 200, capsules: 400, equipment: 200 }, large: { people: 350, capsules: 700, equipment: 300 } };

// ---- Perks (U56–U58, U69) ----
export const ANTENNA = { radius: [1000, 1250, 1500, 2000], turn: 5, signals: 12, area: 100, scan: 15, /** Places in the list for signals of the middle ring and of the outer quarter of the reach. */ share: [3, 3], /** Records of one find: near the last station, over 100 and over 500 light-years from it. */ data: [1, 2, 4] };
export const JUMP = { charge: 1.5, hold: 12, fuel: 40, recharge: 10 * 60, /** Free space around the ship, in sizes of a body. */ room: 3 };
export const DOCKING = { range: 0.3, beam: 0.5, hold: 2.5, transfer: 0.3, transferTime: 5, places: 4, /** Loss of acceleration and extra fuel with full docks. */ slow: 0.5, fuel: 1 };
export const DOCK = { range: 60, time: 10, load: [5, 10] };

// ---- Borrowed ships (U64) ----
export const LOAN = { share: 1 / 3, back: 2, least: 10 * 60, every: 5 * 60, penalty: -5 };

// ---- Unions and enemies (U59, U63) ----
export const UNIONS = ['commonwealth', 'frontier', 'reach'] as const;
export type Union = (typeof UNIONS)[number];
export const ATTITUDE = { hostile: -30, friend: 30, against: -15, rival: 10, ordinary: 3, heal: 10 * 60, healTo: -20, peace: 40, fee: 60 };
export const COMBAT = {
  arena: 60, away: 5, most: 8, few: 5, /** How many shoot at the player at the same time. */ atOnce: 3, quiet: 15 * 60, /** Shares of encounters. */ shares: { pirates: 0.45, ai: 0.25, hostile: 0.25, aliens: 0.05 }, alienRank: 3,
  weapons: {
    laser: { harm: 7, every: 0.16, speed: 120, range: 3.2, energy: 0.035, recover: 0.16 },
    missile: { harm: 55, every: 0.9, speed: 1.6, range: 9, count: 8, turn: 2.2 },
    torpedo: { harm: 320, every: 2.5, speed: 0.9, range: 14, count: 2, turn: 0.7 },
  },
  /** The ships are small: 50 m is 12 points of the screen at 3 km. Fights have to happen close enough to be seen. */
  reach: 3, meet: [6.5, 8.5], /** Distance to a base at the start, km; growth of damage with every rank. */ base: 13, growth: 0.025,
  /** Strength, damage per shot, seconds between shots, speed in km/s. */
  enemies: {
    interceptor: { shield: 18, hull: 34, harm: 4, every: 0.55, speed: 0.85, turn: 1.5, size: 0.05 },
    heavy: { shield: 60, hull: 110, harm: 9, every: 1.6, speed: 0.4, turn: 0.55, size: 0.16 },
    turret: { shield: 20, hull: 50, harm: 4, every: 2, speed: 0, turn: 0, size: 0.08 },
    base: { shield: 100, hull: 420, harm: 6, every: 2.6, speed: 0, turn: 0, size: 1.5 },
    node: { shield: 60, hull: 90, harm: 5, every: 1.6, speed: 0.55, turn: 0.8, size: 0.12 },
  },
  easy: 0.55,
};
export const TROPHY = { time: 3 * 60, rival: 1.1 };
