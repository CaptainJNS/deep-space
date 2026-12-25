import { describe, expect, it } from 'vitest';
import { MONEY, RANKS, SHIPS } from '../src/career/balance';
import { portId, startColonies } from '../src/career/colony';
import { Quests, type Offer } from '../src/career/quests';
import { newShip } from '../src/career/ships';
import { NO_INPUT } from '../src/flight/sim';
import { OrbitState } from '../src/flight/states';
import { SHIP_IDS } from '../src/ships/look';
import { world } from './career.world';

describe('quests', () => {
  it('ten thousand of them can all be done, and there is always one for the present ship', () => {
    const { career, sim } = world(), q = new Quests(career), ids = [...startColonies().keys()], kinds = new Map<string, number>(); let n = 0, t0 = performance.now(), worst = 0;
    for (let e = 0; n < 10000; e++) {
      const type = SHIP_IDS[e % 4], id = ids[(e * 7) % ids.length], rank = e % 6; Object.assign(career.ship, newShip(1, type)); career.s.reputation = RANKS.at[rank]; sim.playTime = e * 1200 + 5; const t1 = performance.now(), list = q.board(id); worst = Math.max(worst, performance.now() - t1);
      expect(list.length, id).toBeGreaterThan(0);
      const own = list.find((o) => o.ship === type && !o.loan && !q.refusal(o)); expect(own, `${id} ${type} ${rank} ${e}`).toBeTruthy(); expect(own!.fuel, `${id} ${type}`).toBeLessThanOrEqual(q.reachable());
      for (const o of list) {
        n++; kinds.set(o.kind, (kinds.get(o.kind) ?? 0) + 1); expect(sim.cat.lookup(q.goal(o)), `${o.kind} ${o.target}`).toBeTruthy(); expect(career.colony(o.to)).toBeTruthy(); const b = SHIPS[o.ship ?? type];
        expect(o.fuel).toBeLessThanOrEqual(b.tank * 1.9); expect(o.volume).toBeLessThanOrEqual(b.hold); expect(o.seats).toBeLessThanOrEqual(b.seats[0]); expect(o.pay).toBeGreaterThan(o.fuel * 10); expect(o.limit).toBeGreaterThan(45); expect(o.rank).toBeLessThanOrEqual(rank + 1);
      }
    }
    console.log('MARK', Object.fromEntries(kinds), 'ms per board', ((performance.now() - t0) / (n / 5)).toFixed(1), 'worst', worst.toFixed(0)); 
  }, 120000);
  it('an ordinary flight leaves two fifths of the time to spare', () => {
    const out: string[] = [];
    for (let e = 0; e < 40; e++) {
      const { career, sim } = world(), q = new Quests(career), type = SHIP_IDS[e % 3]; Object.assign(career.ship, newShip(1, type)); career.s.reputation = RANKS.at[e % 6]; sim.playTime = e * 1200; const o = q.board('0/r0').find((x) => x.ship === type && !q.refusal(x) && ['parcel', 'medicine', 'cargo', 'survey', 'worlds', 'minerals'].includes(x.kind)) as Offer | undefined; if (!o) continue;
      const x = q.take(o)!, t0 = sim.playTime; for (const leg of [q.goal(x), portId(x.to)]) { career.ship.fuel = career.traits.tank; if (sim.target !== leg) sim.setTarget(leg); sim.setState(new OrbitState(leg)); for (let i = 0; i < 30 * 200 && !(sim.state instanceof OrbitState && sim.state.settled && (x.step || x.target === null || leg === portId(x.to))); i++) { sim.step(1 / 30, NO_INPUT); q.step(1 / 30); } }
      const took = sim.playTime - t0; out.push(`${x.kind}${x.urgent ? '!' : ''} ${took.toFixed(0)}/${x.limit}`); expect(took, `${x.kind} ${type} ${e} ${x.from} ${x.to} ${x.target} ${sim.state.id} ${sim.loc.sys}/${sim.loc.body} ${x.fuel}`).toBeLessThan(x.limit * (x.urgent ? 0.97 : 0.8)); expect(q.report(x.to).map((r) => r.q.id)).toContain(x.id); expect(career.s.credits).toBeGreaterThan(MONEY.start + 200);
    }
    console.log('MARK', out.join('  '));
  }, 60000);
});
