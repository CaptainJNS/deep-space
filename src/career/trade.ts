import { clamp } from '../core/math';
import { SHIPS, TRADED, VOLUME, type Good } from './balance';
import type { Career } from './career';
import { fromSun, type Colony } from './colony';
import { accepts, buyPrice, middle, onSale, press, remoteness, sellPrice } from './economy';
import type { Stack } from './ships';

export interface Row { good: Good; buy: number | null; sell: number | null; have: number; /** Difference from the ordinary price, -1..1. */ mood: number }
/** Buying and selling at a station. */
export class Trade {
  /** Told about goods brought to a colony: they help it grow. */
  onSold: ((c: Colony, good: Good, n: number) => void)[] = [];
  constructor(private c: Career) {}
  /** Installed by the settlers: how much a disaster is felt here, 0..1. */
  need: (at: Colony) => number = (at) => (at.burnt ? 1 : 0);
  private mid(at: Colony, good: Good) {
    const { c } = this, y = c.sim.cat.system(at.id); const far = remoteness(y ? (y.gal ? 1500 : fromSun(y.pos)) : 10);
    return middle(at, good, c.sim.playTime, c.s.traces[at.id] ?? {}, far, this.need(at));
  }
  buyAt(at: Colony, good: Good) { return onSale(at, good) ? buyPrice(this.mid(at, good)) : null; }
  sellAt(at: Colony, x: Pick<Stack, 'good' | 'from'>) { return accepts(at, x.from) ? sellPrice(this.mid(at, x.good), x.good, !!x.from && !!at.union) : null; }
  rows(at: Colony): Row[] {
    const goods = new Set<Good>([...TRADED, ...this.c.ship.hold.map((x) => x.good)]), out = [...goods].map((good) => { const st = this.c.ship.hold.filter((x) => x.good === good); return { good, buy: this.buyAt(at, good), sell: st.length && !st.some((x) => accepts(at, x.from)) ? null : sellPrice(this.mid(at, good), good), have: st.reduce((n, x) => n + x.n, 0), mood: 0 }; });
    // The player remembers what was asked and paid here, and how long ago.
    this.c.s.seen[at.id] = { at: this.c.sim.playTime, list: Object.fromEntries(out.filter((r) => TRADED.includes(r.good)).map((r) => [r.good, [r.buy ?? 0, r.sell ?? 0]])) }; return out;
  }
  /** One lot at a time: every one moves the price. Returns how many were bought. */
  buy(at: Colony, good: Good, n = 1): number {
    const { c } = this; let k = 0; for (; k < n; k++) { const p = this.buyAt(at, good); if (p === null || c.free() + 1e-6 < VOLUME[good] || !c.spend(p, 'goods')) break; c.stow({ good, n: 1, cost: p, from: null, loot: false }, (g) => VOLUME[g]); press((c.s.traces[at.id] ??= {}), good, 1, c.sim.playTime); c.s.traded -= p; } return k;
  }
  sell(at: Colony, good: Good, n = 1): number {
    const { c } = this; let k = 0; for (; k < n; k++) {
      const x = c.ship.hold.find((y) => y.good === good && accepts(at, y.from)); if (!x) break; const p = this.sellAt(at, x)!; x.n--; if (!x.n) c.ship.hold = c.ship.hold.filter((y) => y !== x); c.s.credits += p; c.s.traded += p; press((c.s.traces[at.id] ??= {}), good, -1, c.sim.playTime); this.onSold.forEach((f) => f(at, good, 1)); c.events.emit('money', { sum: p, why: 'goods' });
    } if (k) c.events.emit('ship', {}); return k;
  }
  /** Data of discoveries weigh nothing and are bought everywhere. */
  sellData(at: Colony): number { const { c } = this; let sum = 0; while (c.s.data > 0) { const p = sellPrice(this.mid(at, 'data'), 'data'); c.s.data--; sum += p; press((c.s.traces[at.id] ??= {}), 'data', -1, c.sim.playTime); } if (sum) c.pay(sum, 'data'); return sum; }
  /** Throws a lot out to make room. */
  dump(good: Good, n = 1) { const x = this.c.ship.hold.find((y) => y.good === good); if (!x) return; x.n = Math.max(0, x.n - n); this.c.ship.hold = this.c.ship.hold.filter((y) => y.n > 0); this.c.events.emit('ship', {}); }
  fill() { return clamp(this.c.volume() / SHIPS[this.c.ship.type].hold); }
}
