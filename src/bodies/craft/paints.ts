import type { Mat, V } from '../../render/kit';
import { GARDEN, LIT, RIBS, ROCKY, SKIN, SOLAR, STRIPES, WINDOWS } from './forge';

// Paints shared by the models; every side has its own set, and nobody uses the graphite and red of the player's ships.
export const WHITE: Mat = { c: [0.54, 0.54, 0.53], metal: 0.08, rough: 0.55 }, PALE: Mat = { c: [0.44, 0.45, 0.46], metal: 0.15, rough: 0.6 }, GREY: Mat = { c: [0.22, 0.23, 0.245], metal: 0.4, rough: 0.55 }, COAL: Mat = { c: [0.055, 0.06, 0.068], metal: 0.5, rough: 0.6 }, STEEL: Mat = { c: [0.40, 0.41, 0.43], metal: 0.85, rough: 0.38 };
export const FOIL: Mat = { c: [0.78, 0.47, 0.15], metal: 0.9, rough: 0.36 }, GLASS: Mat = { c: [0.012, 0.018, 0.028], metal: 0.95, rough: 0.08, plain: true }, PANEL: Mat = { c: [0.72, 0.73, 0.74], metal: 0.05, rough: 0.4, plain: true };
/** A wall with rows of windows. The colour is that of the wall. */
export const rooms = (c: V = [0.40, 0.41, 0.42]): Mat => ({ c, metal: 0.2, rough: 0.55, em: WINDOWS });
export const CELLS: Mat = { c: [0.02, 0.04, 0.13], metal: 0.6, rough: 0.28, em: SOLAR, plain: true }, PARK: Mat = { c: [0.06, 0.14, 0.035], metal: 0, rough: 0.8, em: GARDEN, plain: true }, HAZARD: Mat = { c: [0.80, 0.50, 0.04], metal: 0.1, rough: 0.6, em: STRIPES }, HALL: Mat = { c: [0.55, 0.56, 0.58], metal: 0.1, rough: 0.6, em: LIT };
export const ribs = (c: V, wear = 0.5): Mat => ({ c, metal: 0.25, rough: 0.55, wear, em: RIBS });
export const paintOf = (c: V, wear = 0, metal = 0.15, rough = 0.5): Mat => ({ c, metal, rough, wear });
export const hide = (c: V, rough = 0.22): Mat => ({ c, metal: 0.4, rough, em: SKIN, plain: true });
export const seam = (c: V): Mat => ({ c, metal: 0, em: 3 }), light = (c: V): Mat => ({ c, metal: 0, em: 1 }), nozzle = (c: V): Mat => ({ c, metal: 0, em: 2 });

export const L_WARM: V = [1, 0.70, 0.38], L_WHITE: V = [0.9, 0.95, 1], L_RED: V = [1, 0.08, 0.04], L_GREEN: V = [0.1, 1, 0.35], L_AMBER: V = [1, 0.52, 0.08], L_FIRE: V = [1, 0.24, 0.04], L_CYAN: V = [0.12, 0.85, 1], L_VIOLET: V = [0.62, 0.22, 1], L_LIME: V = [0.70, 1, 0.16];
export const FLAME_CIVIL: V = [0.55, 0.75, 1], FLAME_FIRE: V = [1, 0.42, 0.12], FLAME_COLD: V = [0.2, 0.85, 1], FLAME_GOLD: V = [1, 0.72, 0.30];
export const ROCK: Mat = { c: [0.115, 0.092, 0.075], metal: 0, rough: 0.95, em: ROCKY, plain: true };
