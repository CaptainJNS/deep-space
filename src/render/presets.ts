export type PresetName = 'low' | 'medium' | 'high' | 'ultra';
export interface Preset {
  /** Pixel ratio cap and the lowest scale dynamic resolution may use. */
  pixelRatio: number; minScale: number; msaa: number;
  /** Volumetric pass: resolution divisor and steps. */
  volDiv: number; volSteps: number; galSteps: number;
  octaves: number; atm: number; planetQ: number; planetMap: number;
  holeSteps: number; skyCube: number; stars: number; bloom: boolean; belt: number;
}
export const PRESETS: Record<PresetName, Preset> = {
  low: { pixelRatio: 0.8, minScale: 0.6, msaa: 0, volDiv: 5, volSteps: 22, galSteps: 26, octaves: 4, atm: 8, planetQ: 0, planetMap: 128, holeSteps: 100, skyCube: 512, stars: 0.35, bloom: true, belt: 5000 },
  medium: { pixelRatio: 1, minScale: 0.65, msaa: 2, volDiv: 4, volSteps: 34, galSteps: 38, octaves: 6, atm: 9, planetQ: 1, planetMap: 256, holeSteps: 140, skyCube: 768, stars: 0.7, bloom: true, belt: 9000 },
  high: { pixelRatio: 1.5, minScale: 0.65, msaa: 4, volDiv: 3, volSteps: 52, galSteps: 52, octaves: 7, atm: 12, planetQ: 2, planetMap: 256, holeSteps: 190, skyCube: 1024, stars: 1, bloom: true, belt: 14000 },
  ultra: { pixelRatio: 2, minScale: 0.7, msaa: 4, volDiv: 2, volSteps: 80, galSteps: 80, octaves: 8, atm: 18, planetQ: 2, planetMap: 512, holeSteps: 280, skyCube: 1536, stars: 1.4, bloom: true, belt: 22000 },
};
export const PRESET_NAMES = Object.keys(PRESETS) as PresetName[];

/** First guess from the graphics adapter; measured frame times refine it. */
export function guessPreset(gl: WebGL2RenderingContext): PresetName {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render/.test(name)) return 'low';
  if (/rtx [2-9]0[6-9]0|rtx [345]0|rx [679][6-9]00|m[1-9] (pro|max|ultra)/.test(name)) return 'high';
  if (/apple m[1-9]|rtx|gtx 1[06]|rx [567]\d{2,3}|arc/.test(name)) return 'medium';
  if (/intel|uhd|iris|mali|adreno|vega/.test(name)) return 'low';
  return 'medium';
}
