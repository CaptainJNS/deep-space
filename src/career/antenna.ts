import { clamp, dot, len, qFwd, smooth, type V3 } from '../core/math';
import { OrbitState } from '../flight/states';
import { galaxyLy } from '../space/frames';
import { ANTENNA } from './balance';
import type { Career } from './career';
import { seek, type Band, type Seek, type Signal } from './ear';
import type { Quests } from './quests';

const OF_KIND = { survey: 'life', worlds: 'exoplanets', minerals: 'minerals', mega: 'mega' } as const;
/** What the picture around the ship looks like: a wide sector, a narrower one, a mark, or a place in orbit. */
export interface Fix { stage: 'far' | 'area' | 'system' | 'orbit'; /** Direction to the source, a unit vector or the way in km. */ rel: V3; /** Half of the sector, rad. */ spread: number; ly: number; name: string | null; power: number; signal: Signal }

/** The listening antenna of the Explorer. */
export class Antenna {
  on = false; band: Band = 'life'; /** Seconds until the band is ready. */ turning = 0;
  list: Signal[] = []; private asked = ''; private at: V3 = [0, 0, 0]; busy = false;
  /** 0..1 of a scan of something found without a quest. */
  scan = 0; private done = new Set<string>();
  /** Installed by the game: the search in a worker. */
  search: (q: Omit<Seek, 'kind'>) => Promise<Signal[]> = async (q) => seek(this.c.sim.cat, q);
  constructor(private c: Career, private quests: Quests) { quests.onTake.push((q) => { const b = OF_KIND[q.kind as keyof typeof OF_KIND]; if (b) this.band = b; this.asked = ''; }); }
  get able() { return this.c.ship.type === 'explorer'; }
  get radius() { return ANTENNA.radius[this.c.ship.up.perk] ?? ANTENNA.radius[0]; }
  toggle() { if (!this.able) return; this.on = !this.on; this.turning = this.on ? 1.2 : 0; this.asked = ''; }
  tune(b: Band) { if (!this.able || !this.on || (b === this.band && !this.turning)) return; this.band = b; this.turning = ANTENNA.turn; this.list = []; this.asked = ''; }
  /** The target of a quest is always heard, if it is within reach. */
  private own(me: V3, gal: number): Signal[] {
    const out: Signal[] = []; for (const q of this.c.s.quests) { if (q.step || OF_KIND[q.kind as keyof typeof OF_KIND] !== this.band) continue; const id = this.quests.subject(q), [sys, key] = id.split('#'), y = this.c.sim.cat.system(sys); if (!y || y.gal !== gal) continue; const d = len([y.pos[0] - me[0], y.pos[1] - me[1], y.pos[2] - me[2]]); if (d <= this.radius) out.push({ sys, key, p: y.pos, power: 1.2, quest: true }); } return out;
  }
  step(dt: number) {
    const { sim } = this.c; if (!this.able) this.on = false; if (!this.on || sim.loc.gal < 0 || sim.state.id === 'tunnel') { this.scan = 0; if (this.on) this.list = []; return; }
    if (this.turning > 0) { this.turning -= dt; return; } const me = galaxyLy(sim.cat, sim.loc, sim.t), key = `${sim.loc.gal}:${this.band}:${this.radius}:${sim.loc.sys ?? ''}`, moved = len([me[0] - this.at[0], me[1] - this.at[1], me[2] - this.at[2]]);
    // Also on entering a system: otherwise the star flown to may be missing from a list made a little short of it.
    if (!this.busy && (key !== this.asked || moved > (sim.state.id === 'warp' ? 1e9 : 25))) {
      this.busy = true; this.asked = key; this.at = me; const { gal } = sim.loc;
      void this.search({ gal, p: me, band: this.band, radius: this.radius }).then((l) => { if (key === this.asked) this.list = l; }).catch(() => { this.asked = ''; }).finally(() => { this.busy = false; });
    }
    // Studying a find from a low orbit gives data that any colony buys.
    const st = sim.state, id = st instanceof OrbitState && st.settled ? st.target : null, hit = id && !this.quests.scanning && !this.done.has(id) ? this.signals().find((x) => `${x.sys}#${x.key}` === id && !x.quest) : null;
    if (!hit) { this.scan = 0; return; } this.scan += (dt / ANTENNA.scan) * this.c.traits.perk; if (this.scan >= 1) { this.scan = 0; this.done.add(id!); const n = this.worth(); this.c.s.data = Math.min(999, this.c.s.data + n); this.c.events.emit('note', { key: 'col.data', vars: { n }, cue: 'arrive' }); }
  }
  /** Records of a find made here: the farther from the last station, the more. */
  private worth() { const { s, sim } = this.c, y = sim.cat.system(s.port), me = sim.loc.gal >= 0 ? galaxyLy(sim.cat, sim.loc, sim.t) : null, d = y && me && y.gal === sim.loc.gal ? len([y.pos[0] - me[0], y.pos[1] - me[1], y.pos[2] - me[2]]) : Infinity; return ANTENNA.data[d > 500 ? 2 : d > ANTENNA.area ? 1 : 0]; }
  /** Sources of the band, those of quests first. Found ones stay silent once they have been studied. */
  signals(): Signal[] {
    const { sim } = this.c; if (!this.on || this.turning > 0 || sim.loc.gal < 0) return []; const me = galaxyLy(sim.cat, sim.loc, sim.t), own = this.own(me, sim.loc.gal), names = new Set(own.map((x) => x.sys));
    return [...own, ...this.list.filter((x) => !names.has(x.sys) && !this.done.has(`${x.sys}#${x.key}`) && sim.cat.system(x.sys)?.byKey.has(x.key))].slice(0, ANTENNA.signals);
  }
  /** How precisely the sources are known from here: the closer, the narrower the sector. */
  fixes(): Fix[] {
    const { sim } = this.c, { cat } = sim, me = sim.loc.gal >= 0 ? galaxyLy(cat, sim.loc, sim.t) : null; if (!me) return [];
    return this.signals().map((x) => {
      if (sim.loc.sys === x.sys) {
        const y = sim.system!, b = y.byKey.get(x.key)!, o = cat.bodyObj(y, b), rel = b.belt ? sim.relTo(o) : sim.relToFrame(x.key), d = len(rel), low = d < o.arrive * 1.7; return { stage: low ? 'orbit' as const : 'system' as const, rel, spread: 0, ly: 0, name: cat.isVisible(b) ? b.name : null, power: 1, signal: x };
      }
      const rel: V3 = [x.p[0] - me[0], x.p[1] - me[1], x.p[2] - me[2]], d = len(rel), n = 1 / Math.max(d, 1e-9);
      return { stage: d < ANTENNA.area ? 'area' as const : 'far' as const, rel: [rel[0] * n, rel[1] * n, rel[2] * n] as V3, spread: d < ANTENNA.area ? 0.1 + 0.16 * (d / ANTENNA.area) : 0.26 + 0.5 * smooth(ANTENNA.area, this.radius, d), ly: d, name: null, power: x.power, signal: x };
    });
  }
  /** By ear: the source the ship points at (a loud one aside does not drown it), how clearly it sounds, and from which side. */
  heard(look = this.c.sim.q): { fix: Fix; level: number } | null {
    const f = qFwd(look); let best: { fix: Fix; level: number } | null = null, most = -9;
    for (const x of this.fixes()) { const c = dot(x.rel, f) / Math.max(len(x.rel), 1e-9), level = clamp((0.5 + 0.5 * x.power) * (0.12 + 0.88 * smooth(0.35, 0.995, c))), aim = c + (x.signal.quest ? 0.05 : 0) + 0.01 * x.power; if (aim > most) { most = aim; best = { fix: x, level }; } }
    return best;
  }
  /** Locks the source in the middle of the view: the ship can fly there. */
  target(look = this.c.sim.q): string | null { const h = this.heard(look); if (!h) return null; const { signal } = h.fix, b = this.c.sim.cat.system(signal.sys)?.byKey.get(signal.key); return b && this.c.sim.cat.isVisible(b) ? `${signal.sys}#${signal.key}` : `${signal.sys}#0`; }
}
