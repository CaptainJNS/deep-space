import type { V3 } from '../core/math';
import type { PlanetParams } from '../universe/types';

export type Job =
  | { kind: 'planet'; params: PlanetParams; size: number }
  | { kind: 'noise'; size: number }
  | { kind: 'galaxy'; gal: number; size: number }
  | { kind: 'stars'; gal: number; p: V3; amount: number; speedLy: number }
  | { kind: 'mapLocal'; gal: number; p: V3 }
  | { kind: 'mapGalaxy'; gal: number; count: number };

export interface StarField {
  gal: number; anchor: V3; count: number;
  /** xyz relative to the anchor (ly) and luminosity. */
  pos: Float32Array;
  /** rgb and visibility range (ly). */
  col: Float32Array;
  ids: string[];
}
export interface MapNodeData { id: string; type: string; name: string; p: V3; lum: number }
export type Result = {
  planet: { faces: Uint16Array[]; size: number };
  noise: { data: Uint16Array; size: number };
  galaxy: { data: Uint8Array; size: number };
  stars: StarField;
  mapLocal: { nodes: MapNodeData[]; background: Float32Array };
  mapGalaxy: { pos: Float32Array };
};
