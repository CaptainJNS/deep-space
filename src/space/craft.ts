import type { Quat, V3 } from '../core/math';

/** Whose it is: it decides the silhouette and the colour of shots. */
export type Side = 'civil' | 'pirates' | 'ai' | 'hostile' | 'aliens';
/**
 * Things made by people and other beings that are smaller than a world. All models look along -Z and are one unit long,
 * whatever their real size.
 */
export type CraftKind =
  // Stations of colonies, by level
  | 'outpost' | 'settlement' | 'developed'
  // Peaceful traffic
  | 'shuttle' | 'hauler' | 'liner' | 'drone'
  // Those who fight; every side has its own. `node`: the command node of the AI
  | 'interceptor' | 'heavy' | 'turret' | 'base' | 'node'
  // Large cargo for the docks of the Industrial
  | 'container' | 'module' | 'section' | 'hulk'
  // Small things for the beam, and pieces of a wreck
  | 'crate' | 'scrap'
  | 'missile' | 'torpedo' | 'capsule';
export interface Craft {
  id: string; kind: CraftKind; side: Side;
  /** Variations of the same model. */
  seed: number;
  /** Length, km. */
  size: number;
  /** Centre relative to the player's ship, km, and the turn of the model. */
  p: V3; q: Quat;
  /** Engines, 0..1. */
  power: number;
  /** 0 whole .. 1 about to fall apart: sparks and smoke. */
  hurt: number;
  /** 0..1: a hit is glowing on its shield. */
  hit?: number;
  /** 0..1: a bright outline, for things that can be taken. */
  glow?: number;
  /** Only an outline that shows where something belongs, 0..1 how well it fits already. */
  ghost?: number;
  /** Something heavy docked to the player's ship: drawn together with it, in its axes, `p` in ship lengths. */
  carried?: boolean;
}
/** Short lights: shots, blasts, the beam. Places are relative to the player's ship, km; `age` runs 0..1. */
export type Flash =
  | { kind: 'bolt'; side: Side | 'player'; from: V3; to: V3; age: number }
  | { kind: 'burst'; side: Side | 'player'; p: V3; r: number; age: number; seed: number }
  | { kind: 'beam'; to: V3; power: number }
  | { kind: 'trail'; points: V3[]; width: number; power: number; side: Side | 'player' };
