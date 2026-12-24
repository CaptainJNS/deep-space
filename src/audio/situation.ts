import type { ObjType } from '../universe/types';

/** All the music ever learns about the game: a description, not objects. */
export interface Situation {
  kind: ObjType | 'void';
  /** 0 small .. 1 gigantic. */
  size: number;
  /** 0 far .. 1 at arrival distance. */
  near: number;
  /** 0 at rest .. 1 very fast for the surroundings. */
  speed: number;
  warp: number;
  /** Seconds spent in orbit, 0 when not in orbit. */
  orbit: number;
  danger: number;
  wormhole: number;
}
export const CALM_SPACE: Situation = { kind: 'void', size: 0, near: 0, speed: 0, warp: 0, orbit: 0, danger: 0, wormhole: 0 };

/** Weights of the two poles, colour of harmony and base tempo for every kind of object. */
export interface Mood { z: number; q: number; scale: 'dark' | 'cold' | 'warm' | 'wide'; bpm: number }
const m = (z: number, q: number, scale: Mood['scale'], bpm: number): Mood => ({ z, q, scale, bpm });
export const MOODS: Record<ObjType | 'void', Mood> = {
  void: m(0.10, 0.55, 'cold', 66), blackHole: m(1, 0.18, 'dark', 60), quasar: m(1, 0.45, 'dark', 72), galaxy: m(0.9, 0.3, 'wide', 66),
  supergiant: m(0.95, 0.12, 'dark', 64), redGiant: m(0.85, 0.15, 'dark', 62), blueStar: m(0.6, 0.45, 'wide', 76), sunlike: m(0.7, 0.2, 'warm', 70), redDwarf: m(0.45, 0.4, 'dark', 66), whiteDwarf: m(0.25, 0.7, 'cold', 72),
  neutron: m(0.25, 0.95, 'cold', 92), pulsar: m(0.18, 1, 'cold', 104),
  rocky: m(0.35, 0.45, 'cold', 64), desert: m(0.45, 0.4, 'dark', 68), earthlike: m(0.65, 0.15, 'warm', 68), ocean: m(0.55, 0.3, 'warm', 64), ice: m(0.25, 0.7, 'cold', 62), lava: m(0.7, 0.4, 'dark', 80),
  gasGiant: m(0.9, 0.15, 'wide', 64), iceGiant: m(0.6, 0.45, 'wide', 62), moon: m(0.3, 0.5, 'cold', 62), belt: m(0.35, 0.65, 'dark', 84), comet: m(0.3, 0.7, 'wide', 78),
  nebula: m(0.6, 0.5, 'wide', 60), planetaryNebula: m(0.45, 0.6, 'wide', 62), remnant: m(0.7, 0.5, 'dark', 68), cluster: m(0.5, 0.45, 'warm', 66), globular: m(0.75, 0.3, 'warm', 62),
  dyson: m(0.85, 0.65, 'dark', 70), swarm: m(0.55, 0.85, 'cold', 80), ringworld: m(0.9, 0.35, 'warm', 72), engine: m(0.9, 0.6, 'dark', 76), station: m(0.4, 0.8, 'dark', 58), gate: m(0.5, 0.9, 'cold', 74), wormhole: m(0.45, 1, 'cold', 80),
};
