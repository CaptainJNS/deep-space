import type { MegaType, ObjType } from '../universe/types';

/** Structures that were destroyed or never finished play what is left of the theme of their type. */
export type RuinKind = `${MegaType}Ruin` | `${MegaType}Frame`;
/** Something that happens has a theme of its own while it lasts. */
export type EventKindOf = 'evAliens' | 'evComet' | 'evImpact' | 'evNova';
/** A fight in Colonization: every enemy has a theme of its own, so that it is recognized before the first shot. */
export type FightKind = 'fightPirates' | 'fightAi' | 'fightHostile' | 'fightAliens';
/** The start screen, and the hour when a colony of the player is founded. */
export type SceneKind = 'title' | 'founding';
export type Kind = ObjType | 'superHole' | 'void' | RuinKind | EventKindOf | FightKind | SceneKind;
/** What the antenna can listen for. */
export type CallKind = 'builders' | 'life' | 'exoplanets' | 'minerals';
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
  /** The end of a warp: seconds left, on the clock of the listener, and what is waiting there. Null when nobody knows. */
  landing: { at: number; kind: Kind; seed: number } | null;
  /** 0..1: gliding close above rings or an accretion disk. */
  skim: number;
  /** 0..1: how little time is left until the nearest deadline. */
  haste: number;
  /**
   * A work of the builders that nobody has found yet is somewhere near: how clearly it is heard, 0..1, and from which side, -1..1.
   * With a `voice` it is the antenna that listens: every kind of target has a call of its own, and it answers without delay.
   */
  signal: { level: number; pan: number; voice?: CallKind } | null;
}
export const CALM_SPACE: Situation = { kind: 'void', seed: 0, size: 0, near: 0, second: 'void', secondSeed: 0, share: 0, speed: 0, warp: 0, orbit: 0, danger: 0, disk: 0, wormhole: 0, flash: null, landing: null, skim: 0, haste: 0, signal: null };

/** Weight of a theme, dB. The scores are evened out; the world is not: a moon is a whisper next to a black hole. */
export const WEIGHT: Partial<Record<Kind, number>> = {
  moon: -4.5, rocky: -4, belt: -3, comet: -2.5, rogue: -4, ice: -2.5, desert: -2.5, ocean: -1.5, earthlike: -1.5, lava: -1, iceGiant: -1, gasGiant: -0.5,
  redDwarf: -3, whiteDwarf: -2.5, sunlike: -1.5, neutron: -1, redGiant: -0.5, blueStar: -0.5,
  nebula: -2, planetaryNebula: -2.5, cluster: -3, globular: -2.5, remnant: -1, station: -2.5, swarm: -1, evAliens: -1.5, evComet: -1,
  port: -2.5, fightPirates: 0, fightAi: -0.5, fightHostile: 0.5, fightAliens: 0, title: -1, founding: 0.5,
};
/** How much of a small dry room and of an endless dark one belongs to a place; the rest is the usual hall. */
export function roomOf(kind: Kind): { dry: number; vast: number } {
  if (kind.startsWith('station')) return { dry: 0.9, vast: 0 };
  // Fast drums need walls close by; people live in small warm rooms.
  if (kind === 'fightPirates' || kind === 'fightAi') return { dry: 0.65, vast: 0 };
  if (kind === 'port' || kind === 'fightHostile') return { dry: 0.35, vast: 0 };
  if (kind === 'fightAliens') return { dry: 0, vast: 0.3 };
  if (kind === 'swarm' || kind === 'engine' || kind.startsWith('engine')) return { dry: 0.45, vast: 0 };
  if (kind === 'blackHole' || kind === 'superHole' || kind === 'quasar' || kind === 'wormhole') return { dry: 0, vast: 0.9 };
  // A cathedral
  if (kind === 'title' || kind === 'founding') return { dry: 0, vast: 0.4 };
  if (kind === 'galaxy' || kind.startsWith('gate')) return { dry: 0, vast: 0.45 };
  return { dry: 0, vast: 0 };
}
