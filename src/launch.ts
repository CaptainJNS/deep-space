import type { PresetName } from './render/presets';
import type { Store } from './save/autosave';

const KEY = 'ds.launch';
export interface Quality { preset: PresetName; auto: boolean }

/**
 * A mark that is set while something heavy is going on and taken away afterwards. If it is still there at the next launch,
 * the last one has broken off: the browser, the driver or the player gave up.
 */
export class LaunchGuard {
  /** Quality before the launch that has broken off, and the preset it was trying. */
  readonly broken: (Quality & { tried: PresetName }) | null;
  constructor(private store: Store | null, valid: readonly PresetName[]) {
    let b: LaunchGuard['broken'] = null;
    try { const x = JSON.parse(store?.getItem(KEY) ?? 'null') as Partial<Quality & { tried: PresetName }> | null, ok = (p: unknown): p is PresetName => valid.includes(p as PresetName); if (x && ok(x.preset)) b = { preset: x.preset, auto: x.auto !== false, tried: ok(x.tried) ? x.tried : x.preset }; } catch { /* unreadable: as if nothing had happened */ }
    this.broken = b;
  }
  begin(q: Quality, tried: PresetName = q.preset) { try { this.store?.setItem(KEY, JSON.stringify({ ...q, tried })); } catch { /* no protection without a storage */ } }
  end() { try { this.store?.removeItem(KEY); } catch { /* nothing to take away */ } }
}
