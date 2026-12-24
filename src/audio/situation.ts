import type { MegaType, ObjType } from '../universe/types';

/** Structures that were destroyed or never finished play what is left of the theme of their type. */
export type RuinKind = `${MegaType}Ruin` | `${MegaType}Frame`;
/** Something that happens has a theme of its own while it lasts. */
export type EventKindOf = 'evAliens' | 'evComet' | 'evImpact' | 'evNova';
export type Kind = ObjType | 'superHole' | 'void' | RuinKind | EventKindOf;
/** All the music ever learns about the game: a description, not objects. */
export interface Situation {
  kind: Kind;
  /** Of the leading object: its motif, home key and order of sections grow from this number. */
  seed: number;
  /** 0 small .. 1 gigantic. */
  size: number;
  /** 0 far .. 1 at arrival distance. */
  near: number;
  /** Another prominent object close by and its weight against the leading one, 0..1. */
  second: Kind; secondSeed: number; share: number;
  /** 0 at rest .. 1 very fast for the surroundings. */
  speed: number;
  warp: number;
  /** Seconds spent in orbit, 0 when not in orbit. */
  orbit: number;
  danger: number;
  /** 0..1 depth inside an accretion disk. */
  disk: number;
  wormhole: number;
  /** Flashes of a pulsar: seconds between them and the time of one of them, on the clock of the listener. */
  flash: { period: number; at: number } | null;
}
export const CALM_SPACE: Situation = { kind: 'void', seed: 0, size: 0, near: 0, second: 'void', secondSeed: 0, share: 0, speed: 0, warp: 0, orbit: 0, danger: 0, disk: 0, wormhole: 0, flash: null };
