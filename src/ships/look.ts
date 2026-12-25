/** What a ship looks like, as plain data: the simulation, saves and the picture all speak about it in these words. */
export const SHIP_IDS = ['explorer', 'streamlined', 'industrial', 'fighter'] as const;
export type ShipId = (typeof SHIP_IDS)[number];
/** Models of every type. Only the look differs: the first one is the ship of version 1. */
export const MODELS = 3;
export type RGB = [number, number, number];

export const PATTERNS = ['none', 'band', 'stripes', 'chevrons', 'splinter', 'checker'] as const;
export type Pattern = (typeof PATTERNS)[number];
/** Signs that can stand on the hull instead of a number. */
export const EMBLEMS = ['star', 'planet', 'comet', 'wing', 'anchor', 'gear'] as const;
export type Emblem = (typeof EMBLEMS)[number];
/** Parts that can be mounted on a hull. Every model has four places for them. */
export const DETAILS = ['antenna', 'fins', 'fairing', 'lamps', 'block', 'mast', 'rails', 'dome'] as const;
export type Detail = (typeof DETAILS)[number];

/** Paint and additions. Nothing here changes how the ship flies. */
export interface Livery {
  /** Colours of the hull, linear 0..1. Null: as it was built. */
  main: RGB | null; accent: RGB | null;
  /** Lights and the trail of the engines. */
  glow: RGB | null;
  pattern: Pattern;
  /** Up to three digits or letters, or an emblem. */
  mark: string; emblem: Emblem | null;
  /** 0..1: scratches, dirt and patches of other colours on top of what the model has. */
  wear: number;
  /** Places of patches and lettering of a borrowed ship grow from this number. 0: none. */
  seed: number;
  details: (Detail | null)[];
}
export interface ShipLook { type: ShipId; model: number; livery?: Livery | null }
export const PLAIN_LIVERY: Livery = { main: null, accent: null, glow: null, pattern: 'none', mark: '', emblem: null, wear: 0, seed: 0, details: [null, null, null, null] };
/** The same picture: the ship does not have to be built again. */
export const sameLook = (a: ShipLook, b: ShipLook) => a.type === b.type && a.model === b.model && JSON.stringify(a.livery ?? null) === JSON.stringify(b.livery ?? null);
