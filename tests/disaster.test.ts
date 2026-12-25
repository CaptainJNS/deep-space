import { describe, expect, it } from 'vitest';
import { age, impactTime } from '../src/universe/fate';
import { NO_INPUT } from '../src/flight/sim';
import { Colonization } from '../src/career/colonization';
import type { Colony } from '../src/career/colony';
import { GROWTH } from '../src/career/balance';
import { Rng } from '../src/core/rng';
import { world } from './career.world';


/** A game that stands near a colony where the given disaster is possible. */
function near(kind: 'impact' | 'nova', body: (at: Colony) => boolean = () => true, may = false) {
  const g = world(), { sim, career } = g, x = new Colonization(career), at = career.living().find((c) => body(c) && sim.director.possible(kind, sim.cat.system(c.id)))!; if (!at && may) return { ...g, x, at, run: () => false };
  career.s.lesson = 9; career.s.reputation = 9999; x.moor(at.id); x.undock(); for (let i = 0; i < 900 && sim.state.id !== 'cruise'; i++) { sim.step(1 / 20, NO_INPUT); x.step(1 / 20, sim.q); }
  const run = (until: () => boolean, most = 200) => { for (let i = 0; i < most * 10 && !until(); i++) { career.ship.hull = career.traits.hull; sim.step(0.1, NO_INPUT); x.step(0.1, sim.q); } return until(); };
  return { ...g, x, at, run };
}
describe('disasters near colonies (U70)', () => {
  it('burns some colonies and destroys others, and the neighbours of a burnt one send help', () => {
    const seen = { burnt: 0, gone: 0 }, all = world().career.living().filter((c) => c.body).map((c) => c.id);
    // Which planets meet is a matter of chance: the nearest pair, or another one.
    for (const luck of [0, 0.95]) for (const id of all) {
      if (seen.burnt > 4 && (seen.gone || !luck)) break; const { sim, career, x, at, run } = near('impact', (c) => c.id === id, true); if (!at) continue; const level = at.level; sim.director.rnd = () => luck;
      expect(sim.director.announce('impact', 18)).toBe(true); expect(career.s.news[0].key).toBe('news.evacuate'); expect(x.settlers.leaving(id)).toBe(0);
      const rec = () => sim.cat.recsOf(id)[0]; expect(run(() => !!rec() && age(rec(), sim.t) > impactTime(rec()) + 12)).toBe(true);
      const now = career.colonies.get(id)!; if (now.gone) { seen.gone++; continue; } if (!now.burnt) { expect(now.level).toBe(level); continue; }
      seen.burnt++; expect(now.level).toBe(Math.max(1, level - 1)); const giver = career.living().find((c) => x.settlers.need(c) === 0.5 && x.offers(c).some((o) => o.key.startsWith('help:')))!; expect(giver).toBeTruthy();
      const o = x.offers(giver).find((y) => y.key.startsWith('help:'))!; expect(o.to).toBe(id); x.quests.finish({ ...o, id: 1e6, taken: 0, due: 1e9 }); expect(career.colony(id)!.burnt).toBe(false); expect(x.settlers.need(giver)).toBe(0);
    }
    console.log('MARK', seen); expect(seen.burnt).toBeGreaterThan(0); expect(seen.gone).toBeGreaterThan(0);
  });
  it('moves ships, quests and people of a lost colony to safety', () => {
    const { sim, career, x, at, run } = near('nova'), id = at.id, y = x.fleet; career.s.credits = 90000; y.buy('streamlined', 0, id); const parked = career.s.ships[1], trust = career.s.reputation;
    const from = career.living().find((c) => c.id !== id)!, o = x.quests.make(from, 'passenger', 0, new Rng(1), Infinity, '', at)!; const q = x.quests.take(o)!; expect(q.to).toBe(id);
    sim.director.announce('nova', 18); expect(run(() => career.colonies.get(id)!.gone > 0)).toBe(true);
    expect(career.colony(id)).toBeFalsy(); expect(parked.at).not.toBe(id); expect(career.colony(parked.at!)!.level).toBe(3); expect(career.colony(q.to)).toBeTruthy(); expect(q.pay).toBe(Math.round(o.pay * 0.5)); expect(career.s.reputation).toBeGreaterThanOrEqual(trust);
    // An hour of flight later its people live in a neighbouring system.
    sim.playTime += GROWTH.refound; run(() => !!career.colonies.get(id)!.heir, 5); const heir = career.colony(career.colonies.get(id)!.heir!)!; expect(heir).toBeTruthy(); expect(heir.id).not.toBe(id); expect(heir.name).toBe(at.name);
  });
  it('leaves the colonies of the Solar System alone', () => { const { sim } = world(); expect(sim.director.possible('impact')).toBe(false); expect(sim.director.possible('nova')).toBe(false); });
});
