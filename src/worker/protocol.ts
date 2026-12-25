import type { V3 } from '../core/math';
import type { MeshData } from '../bodies/megamesh';
import type { Body, PlanetParams } from '../universe/types';

export type Job =
  | { kind: 'planet'; params: PlanetParams; size: number }
  | { kind: 'noise'; size: number }
  | { kind: 'galaxy'; gal: number; size: number }
  | { kind: 'stars'; gal: number; p: V3; amount: number; speedLy: number; /** World time, and stars that shine differently from what the seed says. */ t: number; now: { sid: string; lum: number; temp: number }[] }
  | { kind: 'mega'; body: Body }
  | { kind: 'mapLocal'; gal: number; p: V3 }
  | { kind: 'mapGalaxy'; gal: number; count: number }
  /** The antenna listens around a place. */
  | { kind: 'signals'; gal: number; p: V3; band: string; radius: number };

export interface StarField {
  gal: number; anchor: V3; count: number;
  /** xyz relative to the anchor (ly) and luminosity. */
  pos: Float32Array;
  /** rgb and visibility range (ly). */
  col: Float32Array;
  /** Small changes of brightness: turns per second, depth, phase, and 1 for a pattern that repeats or 2 for an irregular one. A 3 marks a supernova. */
  beat: Float32Array;
  ids: string[];
}
export interface MapNodeData { id: string; type: string; name: string; p: V3; lum: number }
export type Result = {
  planet: { faces: Uint16Array[]; size: number };
  noise: { data: Uint16Array; size: number };
  galaxy: { data: Uint8Array; size: number };
  stars: StarField;
  mega: MeshData;
  mapLocal: { nodes: MapNodeData[]; background: Float32Array };
  mapGalaxy: { pos: Float32Array };
  signals: { list: { sys: string; key: string; p: V3; power: number }[] };
};
