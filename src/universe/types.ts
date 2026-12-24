import type { Quat, V3 } from '../core/math';

export const STAR_TYPES = ['redDwarf', 'sunlike', 'blueStar', 'redGiant', 'supergiant', 'whiteDwarf'] as const;
export const COMPACT_TYPES = ['neutron', 'pulsar', 'blackHole', 'quasar'] as const;
export const PLANET_TYPES = ['rocky', 'desert', 'earthlike', 'ocean', 'ice', 'lava', 'gasGiant', 'iceGiant'] as const;
export const SMALL_TYPES = ['moon', 'belt', 'comet'] as const;
export const DEEP_TYPES = ['nebula', 'planetaryNebula', 'remnant', 'cluster', 'globular', 'galaxy'] as const;
export const MEGA_TYPES = ['dyson', 'swarm', 'ringworld', 'engine', 'station', 'gate'] as const;
export const ALL_TYPES = [
  ...STAR_TYPES, ...COMPACT_TYPES, ...PLANET_TYPES, ...SMALL_TYPES, ...DEEP_TYPES, ...MEGA_TYPES, 'wormhole',
] as const;
export type ObjType = (typeof ALL_TYPES)[number];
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
  star?: StarParams; planet?: PlanetParams; hole?: HoleParams; ring?: Ring;
  belt?: { a: number; width: number; height: number; icy: boolean };
  /** For known exits: id of the wormhole body on the other side. */
  link?: string;
}

export interface System {
  id: string; gal: number; star: StarRec; pos: V3;
  /** Radius of the system's coordinate frame, km. */
  radius: number;
  /** Orientation of the orbital plane. */
  tilt: Quat;
  bodies: Body[]; byKey: Map<string, Body>;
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
