import { describe, expect, it } from 'vitest';
import { QUESTS, SHIPS, TRADED, UNIONS } from '../src/career/balance';
import { Colonization } from '../src/career/colonization';
import { portId } from '../src/career/colony';
import { isFight, type Offer } from '../src/career/quests';
import { SYSTEMS } from '../src/career/ships';
import { readState } from '../src/career/state';
import { len, mul, norm, qIdent } from '../src/core/math';
import { Rng } from '../src/core/rng';
import { TIME_SCALE } from '../src/core/time';
import { CruiseState } from '../src/flight/states';
import { SHIP_IDS } from '../src/ships/look';
import { Catalog } from '../src/universe/catalog';
import { KM_PER_LY } from '../src/space/units';
import { world } from './career.world';

/** Plays by the rules without flying: a warp takes its fuel and its time, the work takes its time. */
class Bot {
  g; x: Colonization; r: Rng; here = '0/r0'; towed = 0; log: string[] = [];
  constructor(seed: number, cat?: Catalog) { this.g = world(true, cat); this.x = new Colonization(this.g.career); this.r = new Rng(seed); this.x.quests.aim = () => {}; this.g.career.events.on('tow', ({ to }) => { this.here = to; this.towed++; this.at(portId(to)); }); this.at(portId(this.here)); }
  get c() { return this.x.career; }
  pass(s: number) { this.g.sim.playTime += s; this.g.sim.t += s * TIME_SCALE; for (const f of this.c.tends) f(); }
  at(id: string) { const { sim } = this.g, o = sim.cat.resolve(id)!; sim.setState(new CruiseState()); sim.place({ ...sim.cat.locOf(o), p: mul(norm([1, 0.3, 0.2]), o.arrive * 1.2) }, qIdent()); }
  /** False: there was not enough fuel, and the rescuers had to be called. */
  go(id: string): boolean { const { c } = this, f = c.forecast(id)!; if (f.need > c.ship.fuel) { c.tow(false); return false; } c.burn(f.need + 0.6 * c.traits.thrust); this.pass(c.timeFor(len(c.sim.relTo(c.sim.cat.lookup(id)!)) / KM_PER_LY, c.pace, c.push)); this.at(id); return true; }
  port(id: string): boolean { if (!this.go(portId(id))) return false; this.here = id; this.pass(20); (this.x as unknown as { arrived: (id: string) => void }).arrived(id); this.x.loading = null; c_fill(this); return true; }
  /** Does a quest from here to its end. */
  work(o: Offer, skill = 0.92): boolean {
    const q = this.x.accept(o); if (!q) return false; const { quests } = this.x; this.x.loading = null; this.pass(8);
    if (q.target && q.kind !== 'defense') { if (!this.go(q.target)) return false; this.pass(25); }
    if (isFight(q.kind)) { this.pass(150); this.c.ship.hull = Math.max(1, this.c.ship.hull - this.r.range(0, 45)); if (this.r.chance(skill)) quests.finish(q); else { this.c.tow(true); return false; } }
    else if (q.kind === 'colonists') { q.bonus = this.r.range(0, QUESTS.drop); quests.finish(q); } else if (q.kind === 'module') { if (!this.go(portId(q.to))) return false; this.pass(60); quests.finish(q); }
    else if (q.kind === 'tow') { this.pass(60); q.count = 1; quests.ready(q); } else if (q.target) quests.ready(q);
    if (isFight(q.kind) || q.kind === 'colonists' || q.kind === 'module') return this.port(q.kind === 'module' ? q.to : this.c.haven().id); return this.port(q.to);
  }
  offers(own = true) { return this.x.quests.board(this.here).filter((o) => !this.x.quests.refusal(o) && (own ? !o.loan : true) && o.fuel <= this.x.quests.reachable() * 0.97); }
}
function c_fill(b: Bot) { const { c } = b; c.refuel(); if (c.ship.hull < c.traits.hull * 0.6) c.repair(); if (c.s.loan && b.x.fleet.giveBack(b.here)) c.refuel(); }

describe('Colonization as a whole', () => {
  it('a thousand random careers never come to a dead end', () => {
    const cat = new Catalog(), kinds = new Map<string, number>(); let done = 0, tows = 0, debts = 0;
    for (let i = 0; i < 1000; i++) {
      const b = new Bot(i * 7919 + 1, cat), { c, x, r } = b; c.s.reputation = r.pick([0, 0, 120, 300, 500, 800, 1100]); if (r.chance(0.4)) { c.s.credits = r.int(0, 60000); const t = r.pick(SHIP_IDS); if (!x.fleet.owns(t)) { const s = x.fleet.buy(t, 0, b.here); if (s) x.fleet.use(s, b.here); } } if (r.chance(0.2)) { c.s.credits = 0; c.ship.fuel = 0; }
      for (let k = 0; k < 9; k++) {
        c.refuel(); if (r.chance(0.5)) for (const s of [...c.ship.hold]) x.trade.sell(c.colony(b.here)!, s.good, s.n); let own = b.offers(); if (!own.length) { for (const s of [...c.ship.hold]) x.trade.dump(s.good, s.n); own = b.offers(); } if (!c.s.loan || c.s.quests.length === 0) expect(own.length, `career ${i} step ${k} ${b.here} ${c.ship.type} rank ${c.rank} fuel ${c.ship.fuel.toFixed(0)} credits ${c.s.credits}`).toBeGreaterThan(0); if (!own.length) break;
        const roll = r.f();
        if (roll < 0.06) c.tow(r.chance(0.5)); else if (roll < 0.12) { const g = r.pick(TRADED), at = c.colony(b.here)!; x.trade.buy(at, g, r.int(1, 8)); expect(c.free()).toBeGreaterThanOrEqual(-1e-6); x.trade.sell(at, g, r.int(1, 8)); } else if (roll < 0.17) x.fleet.upgrade(r.pick(SYSTEMS)); else if (roll < 0.2) x.fleet.downgrade(r.pick(SYSTEMS)); else if (roll < 0.24) { const q = x.accept(r.pick(own)); if (q) x.quests.give(q); }
        else if (roll < 0.27) { const u = r.pick(UNIONS); x.quests.warm(u, -50); } else { const list = r.chance(0.25) ? b.offers(false) : own, o = r.pick(list.length ? list : own); kinds.set(o.kind, (kinds.get(o.kind) ?? 0) + 1); if (b.work(o)) done++; }
        for (const q of [...c.s.quests]) x.quests.give(q); if (c.s.loan) { b.port(c.s.loan.home); expect(c.s.loan, `career ${i} step ${k}`).toBeNull(); }
        expect(c.s.credits).toBeGreaterThanOrEqual(0); expect(c.s.debt).toBeLessThanOrEqual(3000); expect(c.ship.fuel).toBeLessThanOrEqual(c.traits.tank + 1e-6); expect(c.volume()).toBeLessThanOrEqual(c.traits.hold + 1e-6); expect(c.taken()).toBeLessThanOrEqual(c.traits.seats);
      }
      tows += b.towed; if (c.s.debt) debts++; if (i % 25 === 0) expect(readState(JSON.parse(c.write()))).toMatchObject({ credits: c.s.credits, reputation: c.s.reputation, active: c.s.active });
    }
    console.log('MARK', JSON.stringify([...kinds]), { done, tows, debts });
  }, 120000);
  it('growth takes about as long as planned', () => {
    const rows: Record<string, number[]> = {}, put = (k: string, v: number) => (rows[k] ??= []).push(v / 60); const cat = new Catalog();
    for (let i = 0; i < 24; i++) {
      const b = new Bot(i * 104729 + 5, cat), { c, x } = b; let first = 0, second = 0, fleet = 0, legend = 0, trade = 0;
      for (let k = 0; k < 420 && !fleet; k++) {
        // A plain player: takes the best paid quest that is possible, tops up, saves for ships and now and then buys an improvement.
        const best = b.offers().sort((a, z) => z.pay / z.limit - a.pay / a.limit)[0]; if (!best) break; b.work(best); b.pass(45); const now = c.sim.playTime; for (const q of [...c.s.quests]) x.quests.give(q);
        if (!first && c.s.credits > 1100 && x.fleet.upgrade('engine')) { first = now; } const want = (['streamlined', 'fighter', 'industrial'] as const).find((t) => !x.fleet.owns(t)); if (want && c.s.credits > SHIPS[want].price * 1.12) { const s = x.fleet.buy(want, 0, b.here); if (s) { x.fleet.use(s, b.here); if (!second) second = now; } }
        if (first && !want) fleet = now; if (c.rank >= 5 && !legend) legend = now;
      }
      put('income per hour', ((c.s.earned / c.sim.playTime) * 3600) * 60); put('first upgrade', first || c.sim.playTime); put('second ship', second || c.sim.playTime); put('whole fleet', fleet || c.sim.playTime); if (legend) put('legend', legend); void trade;
    }
    const mid = (l: number[]) => [...l].sort((a, z) => a - z)[Math.floor(l.length / 2)]; expect(mid(rows['first upgrade'])).toBeGreaterThan(5); expect(mid(rows['second ship'])).toBeGreaterThan(50); expect(mid(rows['second ship'])).toBeLessThan(95); expect(mid(rows['whole fleet'])).toBeGreaterThan(260); expect(mid(rows['whole fleet'])).toBeLessThan(430);
    console.log('MARK', Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, `${mid(v).toFixed(0)} min (${Math.min(...v).toFixed(0)}..${Math.max(...v).toFixed(0)})`])));
  }, 120000);
});
