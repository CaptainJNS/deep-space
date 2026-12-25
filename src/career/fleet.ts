import { hash, Rng } from '../core/rng';
import { DETAILS, MODELS, PATTERNS, PLAIN_LIVERY, SHIP_IDS, type Livery, type RGB, type ShipId } from '../ships/look';
import { COMBAT, DOCKING, HANGAR, LOAN, SHIPS, UPGRADES, VOLUME } from './balance';
import type { Career } from './career';
import { wayTo } from './colony';
import type { Offer, Quests } from './quests';
import { canUpgrade, newShip, stackVolume, traits, upgradePrice, type Ship, type SystemId } from './ships';
import type { Quest } from './state';

/** Why the player cannot move over to another ship now. */
export type SwapRefusal = 'loan' | 'quest' | 'hold' | 'seats' | 'docks' | 'money';
const hex = (c: RGB | null) => (c ? c.map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('') : 'x');

/** Looks of a borrowed ship: somebody else's colours, patches and scratches. */
export function wornLook(seed: number): Livery {
  const r = new Rng(hash(seed, 91)), tone = (): RGB => { const v = r.range(0.12, 0.62), t = r.range(-0.1, 0.1); return [Math.min(1, v + Math.max(0, t) + r.range(0, 0.25)), v * r.range(0.7, 1), Math.max(0.03, v - t) * r.range(0.6, 1)]; };
  return { ...PLAIN_LIVERY, main: tone(), accent: tone(), pattern: r.chance(0.5) ? r.pick(PATTERNS) : 'none', mark: String(r.int(1, 999)), wear: r.range(0.45, 0.95), seed: r.int(1, 1e9), details: [r.chance(0.5) ? r.pick(DETAILS) : null, null, r.chance(0.3) ? r.pick(DETAILS) : null, null] };
}

/** Ships of the player: buying, moving over, improving, painting, and ships lent by colonies. */
export class Fleet {
  constructor(private c: Career, private quests: Quests) { quests.onEnd.push((q, how) => this.ended(q, how)); c.tends.push(() => this.overdue()); }
  private get s() { return this.c.s; }
  owns(type: ShipId) { return this.s.ships.some((x) => x.type === type); }
  priceOf(type: ShipId) { return SHIPS[type].price; }
  buy(type: ShipId, model: number, at: string): Ship | null { if (this.owns(type) || !this.c.spend(this.priceOf(type), 'ship')) return null; const x = newShip(this.s.next++, type, Math.min(MODELS - 1, Math.max(0, model))); x.at = at; this.s.ships.push(x); this.c.events.emit('ship', {}); return x; }
  delivery(x: Ship, here: string) { return x.at === here ? 0 : Math.round(HANGAR.delivery * (1 - this.c.discount)); }
  /** What is in the way of taking another ship: quests must stay possible and their cargo must fit. */
  swap(x: Ship, here: string): SwapRefusal | null {
    const { c } = this, t = traits(x); if (this.s.loan) return 'loan'; if (this.s.quests.some((q) => q.ship && q.ship !== x.type)) return 'quest'; if (c.cargo.length > (x.type === 'industrial' ? DOCKING.places : 0)) return 'docks';
    if (c.freight() + stackVolume(x.hold) > t.hold) return 'hold'; if (c.taken() > t.seats) return 'seats'; return this.s.credits < this.delivery(x, here) ? 'money' : null;
  }
  /** Goods stay with the ship that is left behind, quests go on with the player. */
  use(x: Ship, here: string): SwapRefusal | null { const no = this.swap(x, here); if (no) return no; this.c.spend(this.delivery(x, here), 'delivery'); this.c.ship.at = here; x.at = null; this.s.active = x.id; this.c.calm = 99; this.c.events.emit('ship', {}); return null; }

  // ---- Improvements ----
  upgrade(sys: SystemId): boolean { const x = this.c.ship; if (this.c.borrowed || !canUpgrade(x, sys) || !this.c.spend(upgradePrice(x.up[sys]), 'upgrade')) return false; const was = traits(x); x.up[sys]++; this.fit(x, was); return true; }
  downgrade(sys: SystemId): boolean {
    const x = this.c.ship; if (this.c.borrowed || !x.up[sys]) return false; const was = traits(x); if (sys === 'cabin' && this.c.taken() > SHIPS[x.type].seats[x.up.cabin - 1]) return false;
    x.up[sys]--; this.s.credits += Math.round(upgradePrice(x.up[sys]) * UPGRADES.back); this.fit(x, was); return true;
  }
  /** The tank and the shield stay filled to the same level. */
  private fit(x: Ship, was: ReturnType<typeof traits>) { const t = traits(x); x.fuel = Math.min(t.tank, (x.fuel * t.tank) / was.tank); x.shield = t.shield; this.c.events.emit('ship', {}); }

  // ---- Looks ----
  setModel(model: number): boolean { const x = this.c.ship; if (this.c.borrowed || model === x.model || model < 0 || model >= MODELS) return false; const key = `m:${x.type}:${model}`; if (!this.s.paints.includes(key) && !this.c.spend(HANGAR.model, 'looks')) return false; for (const k of [key, `m:${x.type}:${x.model}`]) if (!this.s.paints.includes(k)) this.s.paints.push(k); x.model = model; this.c.events.emit('ship', {}); return true; }
  modelPrice(model: number) { const x = this.c.ship; return model === x.model || this.s.paints.includes(`m:${x.type}:${model}`) ? 0 : HANGAR.model; }
  /** Everything in a look that has not been bought yet. What was bought once is kept and can be put on any ship. */
  bill(l: Livery): { key: string; price: number }[] {
    const out: { key: string; price: number }[] = [], P = HANGAR.paint, add = (key: string, price: number) => { if (!this.s.paints.includes(key) && !out.some((o) => o.key === key)) out.push({ key, price }); };
    if (l.main) add(`c:${hex(l.main)}`, P.hull); if (l.accent) add(`c:${hex(l.accent)}`, P.accent); if (l.glow) add(`g:${hex(l.glow)}`, P.glow); if (l.pattern !== 'none') add(`p:${l.pattern}`, P.pattern); if (l.mark) add('mark', P.mark); if (l.emblem) add(`e:${l.emblem}`, P.emblem);
    for (const d of l.details) if (d) add(`d:${d}`, HANGAR.detail[d]); return out;
  }
  paint(l: Livery): boolean { const list = this.bill(l), sum = list.reduce((n, x) => n + x.price, 0); if (this.c.borrowed || !this.c.spend(sum, 'looks')) return false; this.s.paints.push(...list.map((x) => x.key)); this.c.ship.livery = { ...l, wear: 0, seed: 0, details: [...l.details] }; this.c.events.emit('ship', {}); return true; }

  // ---- Ammunition ----
  /** Missiles and torpedoes up to a full rack. Lots of ammunition from the hold are used first. */
  arm(): number {
    const x = this.c.ship; if (x.type !== 'fighter') return 0; const w = COMBAT.weapons, full = [w.missile.count, w.torpedo.count]; let spent = 0;
    for (const i of [0, 1] as const) while (x.ammo[i] < full[i]) { const lot = x.hold.find((y) => y.good === 'ammo' && y.n > 0); if (lot) { lot.n--; x.ammo[i] = Math.min(full[i], x.ammo[i] + (i ? 1 : 4)); x.hold = x.hold.filter((y) => y.n > 0); continue; } if (!this.c.spend(HANGAR.ammo[i], 'ammo')) break; spent += HANGAR.ammo[i]; x.ammo[i]++; }
    this.c.events.emit('ship', {}); return spent;
  }

  // ---- Borrowed ships ----
  /** Accepts an offer together with the ship for it. The own ship waits here. */
  borrow(o: Offer): Quest | null {
    if (!o.loan || !o.ship || this.s.loan || this.quests.refusal(o)) return null; const x = newShip(this.s.next++, o.ship, o.seed % MODELS), own = this.c.ship; x.livery = wornLook(o.seed); x.hull = Math.round(x.hull * 0.9); own.at = o.from;
    this.s.loan = { ship: x, fuel: x.fuel, hull: x.hull, ammo: [...x.ammo], home: o.from, quest: 0, due: 0, late: 0 }; this.s.active = x.id; const q = this.quests.take(o); if (!q) { this.s.loan = null; own.at = null; this.s.active = own.id; return null; } this.s.loan.quest = q.id; this.c.events.emit('ship', {}); return q;
  }
  private ended(q: Quest, how: 'done' | 'failed' | 'given') {
    const l = this.s.loan; if (!l || l.quest !== q.id) return; l.quest = 0; const { c } = this; const pace = traits(l.ship).speed; l.due = c.sim.playTime + c.loanLimit(wayTo(c.sim.cat, c.sim.loc, c.sim.t, l.home), pace);
    if (how !== 'failed') { c.events.emit('note', { key: 'col.returnShip', cue: 'notice' }); this.quests.aim(c.goto(l.home)); }
  }
  private overdue() { const l = this.s.loan; if (!l || !l.due) return; const n = Math.max(0, Math.floor((this.c.sim.playTime - l.due) / LOAN.every)); while (l.late < n) { l.late++; this.c.trust(LOAN.penalty); this.c.events.emit('note', { key: 'col.loanLate', cue: 'error' }); } }
  /** What has to be made good before the ship is taken back. */
  dues(): number { const l = this.s.loan; if (!l) return 0; const x = l.ship; return Math.ceil(Math.max(0, l.fuel - x.fuel) * this.c.fuelPrice() * 0.5 + Math.max(0, l.hull - x.hull) * this.c.repairPrice() + Math.max(0, l.ammo[0] - x.ammo[0]) * HANGAR.ammo[0] + Math.max(0, l.ammo[1] - x.ammo[1]) * HANGAR.ammo[1]); }
  /** Gives the ship back at its home. What the player cannot pay becomes a debt. Goods move over as far as they fit. */
  giveBack(here: string): boolean {
    const l = this.s.loan; if (!l || l.home !== here || l.quest) return false; const sum = this.dues(), paid = Math.min(sum, this.s.credits), own = this.s.ships.find((x) => x.at === here) ?? this.s.ships[0]; this.s.credits -= paid; this.s.wreck += sum - paid;
    const goods = l.ship.hold; this.s.loan = null; own.at = null; this.s.active = own.id; for (const g of goods) this.c.stow(g, (k) => VOLUME[k]); this.c.events.emit('money', { sum: -paid, why: 'loan' }); this.c.events.emit('ship', {}); return true;
  }
  get types() { return SHIP_IDS; }
}
