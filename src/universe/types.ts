import type { Quat, V3 } from '../core/math';
import type { Fate } from './fate';

export const STAR_TYPES = ['redDwarf', 'sunlike', 'blueStar', 'redGiant', 'supergiant', 'whiteDwarf'] as const;
export const COMPACT_TYPES = ['neutron', 'pulsar', 'blackHole', 'quasar'] as const;
export const PLANET_TYPES = ['rocky', 'desert', 'earthlike', 'ocean', 'ice', 'lava', 'gasGiant', 'iceGiant'] as const;
export const SMALL_TYPES = ['moon', 'belt', 'comet'] as const;
export const DEEP_TYPES = ['nebula', 'planetaryNebula', 'remnant', 'cluster', 'globular', 'galaxy'] as const;
export const MEGA_TYPES = ['dyson', 'swarm', 'ringworld', 'engine', 'station', 'gate'] as const;
export const ALL_TYPES = [
  ...STAR_TYPES, ...COMPACT_TYPES, ...PLANET_TYPES, ...SMALL_TYPES, ...DEEP_TYPES, ...MEGA_TYPES, 'wormhole', 'rogue',
] as const;
/** `port`: a station of a colony. It exists only in Colonization and is laid over the world by its rules. */
export type ObjType = (typeof ALL_TYPES)[number] | 'port';
export type StarType = (typeof STAR_TYPES)[number];
export type PlanetType = (typeof PLANET_TYPES)[number];
export type MegaType = (typeof MEGA_TYPES)[number];

/** `landable` and `enterable` are reserved for future versions (section 11). */
export type ApproachMode = 'blocked' | 'free' | 'landable' | 'enterable';

/** Names starting with "@" are translation keys, optionally followed by "|suffix". Others are catalog designations. */
export type Name = string;

export interface StarRec {
  /** System part of the id, unique within a galaxy. */
  sid: string;
  x: number; y: number; z: number;
  type: ObjType;
  temp: number;
  /** Solar units. */
  lum: number; rad: number; mass: number;
  seed: number;
  name?: Name;
  real?: number;
  /** World time at which this star exploded, before the player came. */
  nova?: number;
}

export interface Orbit {
  /** Semi-major axis, km (already compressed for planets). */
  a: number; e: number; incl: number; node: number; peri: number;
  /** World seconds. */
  period: number; phase: number;
}
export interface Atmosphere { h: number; color: V3; dens: number }
export interface PlanetParams {
  kind: PlanetType;
  seed: number;
  tempK: number;
  sea: number;
  clouds: number;
  atm: Atmosphere | null;
  craters: number;
  tint: V3;
  tint2: V3;
  /** Special looks for well-known bodies. */
  look?: 'earth' | 'mars' | 'jupiter' | 'saturn' | 'moon' | 'io' | 'venus' | 'neptune' | 'uranus' | 'titan' | 'europa' | 'pluto' | 'mercury';
}
export interface Ring { inner: number; outer: number; opacity: number; tint: V3; seed: number }
export interface StarParams { temp: number; lum: number; type: ObjType }
export interface HoleParams { disk: boolean; rs: number; diskIn: number; diskOut: number; jet: boolean }

export type MegaState = 'intact' | 'unfinished' | 'destroyed';
/** Design and fate of a megastructure. */
export interface MegaParams {
  design: 0 | 1 | 2; state: MegaState;
  /** Degree of damage, a free number for variants inside a design, colour of the metal, seconds of the player per turn. */
  wear: number; v: number; tint: V3; turn: number;
}

export interface Body {
  id: string; key: string; type: ObjType; name: Name; parent: string | null;
  /** km */
  radius: number; boundary: number; arrive: number;
  /** Distance other bodies keep from this one when a system is generated, km. */
  clearance: number;
  mode: ApproachMode;
  /** Megastructures and wormholes: not shown in the interface until discovered. */
  hidden: boolean;
  orbit: Orbit | null;
  axis: Quat; spin: number;
  seed: number;
  star?: StarParams; planet?: PlanetParams; hole?: HoleParams; ring?: Ring; mega?: MegaParams;
  belt?: { a: number; width: number; height: number; icy: boolean };
  /** Station of a colony: its level 1..3 and what the colony lives by. */
  /** Laid over the world by the rules of a mode, not made by the generator. */
  over?: true;
  port?: { level: number; kind: string };
  /** For known exits: id of the wormhole body on the other side. */
  link?: string;
  /** Overrides the orbit: place relative to the star. `own` is where the orbit would have it, `at` gives places of other bodies. */
  move?: (t: number, own: V3, at: (key: string) => V3) => V3;
  /** Length of the tail of a giant comet, km. */
  tail?: number;
  /** Shell of gas of an exploded star: world time of the flash, speed (km per second of the player), first radius, range of destruction. */
  nova?: { at: number; v: number; r0: number; near: number };
  /** The event that made this body what it is, see fate.ts. */
  was?: string;
}

export interface System {
  id: string; gal: number; star: StarRec; pos: V3;
  /** Radius of the system's coordinate frame, km. */
  radius: number;
  /** Orientation of the orbital plane. */
  tilt: Quat;
  bodies: Body[]; byKey: Map<string, Body>;
  /** What has changed here since the world was made. */
  fate?: Fate;
}

export type GalaxyKind = 'spiral' | 'barred' | 'elliptical' | 'irregular';
export interface Galaxy {
  idx: number; kind: GalaxyKind; name: Name; pos: V3; radius: number;
  /** Rotates disc coordinates (Y is the disc normal) into universe axes. */
  rot: Quat;
  arms: number; pitch: number; phase: number; seed: number;
  agn: boolean; tint: V3; coreMass: number;
}

export interface Dso {
  id: string; did: string; gal: number; type: ObjType; name: Name; pos: V3; radius: number;
  seed: number; tint: V3; tint2: V3; real?: number;
}

export interface Obj {
  id: string; type: ObjType; name: Name; gal: number; sys: string | null; key: string | null;
  radius: number; boundary: number; arrive: number; mode: ApproachMode; hidden: boolean;
  body?: Body; dso?: Dso; galaxy?: Galaxy; star?: StarRec;
}
