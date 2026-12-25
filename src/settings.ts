import { detectLang, LANGS } from './i18n/i18n';
import { MODELS, SHIP_IDS, type ShipId } from './ships/look';
import type { SaveMode } from './save/autosave';
import { PRESET_NAMES, type PresetName } from './render/presets';

/** Kept apart from progress: settings never travel with a save (section 8.1). */
export interface Settings {
  lang: string; preset: PresetName; autoPreset: boolean; dynamic: boolean; bloom: number; grain: boolean; fps: boolean;
  music: number; effects: number; sensitivity: number; invertY: boolean; ship: ShipId; /** Which model of that type. */ model: number;
  /** The preset was measured on this computer: the next launch starts from it. */
  tuned: boolean;
  /** The advice about the downloads folder has been shown. */
  photoTip: boolean;
  /** Stars may explode and planets may collide near the ship. */
  disasters: boolean;
  /** The mode that was played last. */
  mode: SaveMode;
}
const KEY = 'ds.settings';
const DEFAULTS: Omit<Settings, 'lang'> = { preset: 'medium', autoPreset: true, dynamic: true, bloom: 1, grain: true, fps: false, music: 0.8, effects: 0.65, sensitivity: 1, invertY: false, ship: 'explorer', model: 0, photoTip: false, tuned: false, disasters: true, mode: 'explore' };

export function loadSettings(): Settings {
  let raw: Record<string, unknown> = {};
  try { raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown> ?? {}; } catch { /* first launch or no storage */ }
  const n = (k: keyof typeof DEFAULTS, a: number, b: number) => { const v = raw[k]; return typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : (DEFAULTS[k] as number); };
  const f = (k: keyof typeof DEFAULTS) => (typeof raw[k] === 'boolean' ? (raw[k] as boolean) : (DEFAULTS[k] as boolean));
  return {
    lang: typeof raw.lang === 'string' && LANGS[raw.lang] ? raw.lang : detectLang(),
    preset: PRESET_NAMES.includes(raw.preset as PresetName) ? (raw.preset as PresetName) : DEFAULTS.preset,
    autoPreset: f('autoPreset'), dynamic: f('dynamic'), bloom: n('bloom', 0, 2), grain: f('grain'), fps: f('fps'),
    music: n('music', 0, 1), effects: n('effects', 0, 1), sensitivity: n('sensitivity', 0.2, 3), invertY: f('invertY'), photoTip: f('photoTip'), tuned: f('tuned'), disasters: f('disasters'),
    ship: SHIP_IDS.includes(raw.ship as ShipId) ? (raw.ship as ShipId) : DEFAULTS.ship, model: Math.round(n('model', 0, MODELS - 1)), mode: raw.mode === 'colony' ? 'colony' : 'explore',
  };
}
export function saveSettings(s: Settings) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* settings last until the tab closes */ } }
