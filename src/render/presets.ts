export type PresetName = 'minimum' | 'low' | 'medium' | 'high' | 'ultra';
export interface Preset {
  /** Pixel ratio cap and the lowest scale dynamic resolution may use. */
  pixelRatio: number; minScale: number;
  /** Pixel ratio of the page's own canvas: the last pass covers all of it. */
  canvasRatio: number;
  /** Smoothing of edges, only where there are triangles: ship, asteroids, megastructures. Pixel ratio of the ship, which dynamic resolution leaves alone. */
  msaa: number; shipRatio: number;
  /** Volumetric pass of a fast flight: resolution divisor and steps. Otherwise it is kept in a cube: side of a face and tiles drawn per frame. */
  volDiv: number; volSteps: number; galSteps: number; volCube: number; volRate: number;
  /** Without `direct` the volumes are never computed for the screen: even a fast flight shows the cube, however old it is. Nebulae of at least `large` pixels go into it. */
  direct: boolean; large: number; volPasses: number;
  octaves: number; atm: number; planetQ: number; planetMap: number;
  holeSteps: number; skyCube: number; stars: number; bloom: boolean; belt: number; /** Detail of an asteroid nearby. */ rock: number;
  /** Video memory the game may take, MB. */
  memory: number;
}
export const PRESETS: Record<PresetName, Preset> = {
  minimum: { pixelRatio: 0.6, minScale: 0.5, canvasRatio: 1, msaa: 0, shipRatio: 1, volDiv: 6, volSteps: 20, galSteps: 22, volCube: 256, volRate: 1, direct: false, large: 6, volPasses: 2, octaves: 3, atm: 6, planetQ: 0, planetMap: 64, holeSteps: 48, skyCube: 256, stars: 0.25, bloom: true, belt: 1500, rock: 6, memory: 160 },
  low: { pixelRatio: 0.8, minScale: 0.6, canvasRatio: 2, msaa: 2, shipRatio: 1, volDiv: 4.5, volSteps: 24, galSteps: 26, volCube: 512, volRate: 1, direct: true, large: 34, volPasses: 4, octaves: 4, atm: 8, planetQ: 0, planetMap: 128, holeSteps: 100, skyCube: 512, stars: 0.35, bloom: true, belt: 5000, rock: 14, memory: 320 },
  medium: { pixelRatio: 1, minScale: 0.65, canvasRatio: 2, msaa: 4, shipRatio: 1.25, volDiv: 3.5, volSteps: 34, galSteps: 38, volCube: 768, volRate: 2, direct: true, large: 34, volPasses: 4, octaves: 6, atm: 9, planetQ: 1, planetMap: 256, holeSteps: 140, skyCube: 768, stars: 0.7, bloom: true, belt: 9000, rock: 14, memory: 560 },
  high: { pixelRatio: 1.5, minScale: 0.65, canvasRatio: 2, msaa: 4, shipRatio: 1.75, volDiv: 2.6, volSteps: 52, galSteps: 52, volCube: 1024, volRate: 3, direct: true, large: 34, volPasses: 4, octaves: 7, atm: 12, planetQ: 2, planetMap: 256, holeSteps: 190, skyCube: 1024, stars: 1, bloom: true, belt: 14000, rock: 14, memory: 1200 },
  ultra: { pixelRatio: 2, minScale: 0.7, canvasRatio: 2, msaa: 4, shipRatio: 2, volDiv: 3, volSteps: 72, galSteps: 72, volCube: 1536, volRate: 4, direct: true, large: 34, volPasses: 4, octaves: 8, atm: 18, planetQ: 2, planetMap: 512, holeSteps: 280, skyCube: 1536, stars: 1.4, bloom: true, belt: 22000, rock: 14, memory: 2400 },
};
export const PRESET_NAMES = Object.keys(PRESETS) as PresetName[];

/** A frame of a calm scene may take this long, ms: heavy ones cost up to twice as much and still have to fit into 60 per second. */
export const ROOM = 7;
/** The highest preset that fits. It walks up or down from a guess, because every step costs time; where it starts does not change the answer. Without `up` heavier ones are not tried. */
export async function bestPreset(from: PresetName, cost: (p: PresetName) => Promise<number>, room = ROOM, up = true): Promise<PresetName> {
  let i = PRESET_NAMES.indexOf(from), ms = await cost(from);
  // The next preset always costs at least a third more: where there is no room for that, it is not even tried.
  if (ms <= room) while (up && i < PRESET_NAMES.length - 1 && ms * 1.3 <= room) { ms = await cost(PRESET_NAMES[i + 1]); if (ms > room) break; i++; }
  else while (i > 0) { i--; if ((await cost(PRESET_NAMES[i])) <= room) break; }
  return PRESET_NAMES[i];
}
/** Frames come late although they are cheap: the browser holds them back, not the graphics card. Both in ms. */
export const isCapped = (interval: number, cost: number) => cost < Math.min(12, interval * 0.5);
export const median = (a: readonly number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];

/** Time of a full frame, ms, foretold from two small ones: part of it does not depend on the size. Pixels and ms. */
export const foretell = (small: [number, number], larger: [number, number], full: number) => { const k = Math.max(0, (larger[1] - small[1]) / (larger[0] - small[0])); return Math.max(0, small[1] - k * small[0]) + k * full; };
/** A frame expected to take longer than this, ms, is not drawn at all: the browser would stand still, and the driver could be reset. */
export const TOO_LONG = 180;

/** First guess from the graphics adapter; measured frame times refine it. An unknown or built-in one starts from the bottom, so that the measurement only goes up. */
export function guessPreset(gl: WebGL2RenderingContext): PresetName {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return guessByName(String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)));
}
export function guessByName(adapter: string): PresetName {
  const name = adapter.toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render/.test(name)) return 'minimum';
  if (/rtx [2-9]0[6-9]0|rtx [345]0|rx [679][6-9]00|m[1-9] (pro|max|ultra)|apple m[3-9]/.test(name)) return 'high';
  if (/apple m[1-9]|rtx|gtx 1[06]|rx [567]\d{2,3}|arc.{0,6}[ab]\d{3}/.test(name)) return 'medium';
  return 'minimum';
}
