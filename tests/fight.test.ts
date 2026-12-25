import { describe, expect, it } from 'vitest';
import { RANKS, TRADED, VOLUME, type Union } from '../src/career/balance';
import { Colonization } from '../src/career/colonization';
import { portId } from '../src/career/colony';
import { newShip } from '../src/career/ships';
import { len, mul, norm, qIdent, qLook } from '../src/core/math';
import { Rng } from '../src/core/rng';
import { NO_INPUT } from '../src/flight/sim';
import { CruiseState, WarpState } from '../src/flight/states';
import type { ShipId } from '../src/ships/look';
import { Catalog } from '../src/universe/catalog';
import { world } from './career.world';

const cat = new Catalog();
/** A pilot of average skill: aims with an error and a delay, keeps moving, uses missiles. */
function battle(type: ShipId, rank: number, kind: 'defense' | 'escort' | 'destroy', seed: number, flee = false, easy = false) {
  const g = world(true, cat), { career: c, sim } = g, x = new Colonization(c); x.quests.aim = () => {}; Object.assign(c.ship, newShip(1, type)); if (rank > 3) { c.ship.up.shield = 3; c.ship.up.perk = 3; } else if (rank > 1) c.ship.up.shield = 1; c.ship.shield = c.traits.shield; c.s.reputation = RANKS.at[rank]; sim.playTime = 2000 + seed * 37; if (easy) c.s.difficulty = 'easy';
  const o = sim.cat.resolve(kind === 'defense' ? portId('0/r6') : '0/r0#4')!; sim.setState(new CruiseState()); sim.place({ ...sim.cat.locOf(o), p: mul(norm([1, 0.3, 0.2]), kind === 'defense' ? 14 : o.arrive) }, qIdent());
  let ends = ''; x.fight.onEvent = (e) => { if (e === 'won' || e === 'lost' || e === 'escaped') ends = e; }; c.events.on('tow', () => { ends = 'towed'; });
  let q = null; if (!flee) { const at = c.colony('0/r6')!; for (let i = 0; i < 60 && !q; i++) { const y = x.quests.make(at, kind, rank, new Rng(seed * 100 + i), 1000); if (y) q = x.quests.take(y); } }
  x.fight.begin('pirates', flee ? 1 : 2 + Math.min(2, Math.floor(rank / 2)), q); let look = sim.q, t = 0, most = 0;
  for (; t < 420 && !ends; t += 1 / 30) {
    const f = x.fight, u = f.target ?? (f.aim(look), f.target); most = Math.max(most, f.foes.length); const wob = [Math.sin(t * 1.7 + seed) * 0.055, Math.cos(t * 1.3 + seed * 2) * 0.055, Math.sin(t * 0.9) * 0.05] as const;
    if (u) { const d = norm(u.p), want = norm([d[0] + wob[0], d[1] + wob[1], d[2] + wob[2]]); look = qLook(want, [0, 1, 0]); }
    if (type === 'fighter' && u) { f.choose(c.ship.ammo[0] > 0 && len(u.p) < 12 && u.kind !== 'turret' && t % 9 > 6 ? 'missile' : kind === 'destroy' && u.kind === 'base' && c.ship.ammo[1] > 0 ? 'torpedo' : 'laser'); f.fire(look); }
    const near = u ? len(u.p) : 9; if (flee && c.calm > 5.1 && t > 4) { sim.setState(new WarpState('0/r0#5', true)); }
    if (sim.state.id === 'cruise') sim.step(1 / 30, { ...NO_INPUT, thrust: near > 1.2 || Math.sin(t) > 0, look, right: Math.sin(t * 0.8) > 0.2, left: Math.sin(t * 0.8) < -0.2, boost: flee }); else sim.step(1 / 30, NO_INPUT); x.step(1 / 30, look);
  }
  return { ends: ends || 'time', t, hull: c.ship.hull / c.traits.hull, shield: c.ship.shield / c.traits.shield, most, credits: c.s.credits, things: c.s.things.filter((y) => y.kind === 'crate').length };
}
describe('fights', () => {
  it('an average pilot wins with the Fighter, and others can get away', () => {
    const rows: string[] = [], wins: [string, number, number][] = [];
    for (const kind of ['defense', 'escort', 'destroy'] as const) for (const rank of [0, 2, 5]) { const all = Array.from({ length: 8 }, (_, i) => battle('fighter', rank, kind, i + 1)), won = all.filter((r) => r.ends === 'won').length, mean = (f: (r: (typeof all)[0]) => number) => all.reduce((s, r) => s + f(r), 0) / all.length; rows.push(`${kind} rank ${rank}: won ${won}/8 [${all.map((r) => r.ends).join()}] ${mean((r) => r.t).toFixed(0)} s hull ${mean((r) => r.hull).toFixed(2)} most ${Math.max(...all.map((r) => r.most))} crates ${mean((r) => r.things).toFixed(1)}`); wins.push([`${kind} rank ${rank}`, won, rank === 5 ? 3 : 6]); }
    for (const type of ['explorer', 'streamlined', 'industrial'] as const) { const all = Array.from({ length: 8 }, (_, i) => battle(type, 1, 'defense', i + 40, true)); expect(all.every((r) => r.ends === 'escaped')).toBe(true); rows.push(`${type} flees: ${all.map((r) => `${r.ends} ${r.t.toFixed(0)}s ${r.hull.toFixed(2)}`).join(' | ')}`); }
    console.log('MARK ' + rows.join('\n'));
    for (const [what, won, least] of wins) expect(won, what).toBeGreaterThanOrEqual(least);
  }, 120000);
  it('trade alone brings less than quests', () => {
    // The best lots between the two nearest markets of different kinds, bought and sold until the profit is gone, over and over.
    const g = world(true, cat), { career: c, sim } = g, x = new Colonization(c), rows: string[] = [], gains: number[] = [];
    for (const type of ['explorer', 'industrial'] as const) for (const [a, b] of [['0/r2', '0/r0'], ['0/1.-1299.3.-2.5', '0/0.-2600.3.2.2'], ['0/r5', '0/r6']]) {
      c.reset(); Object.assign(c.ship, newShip(1, type)); c.s.credits = 1e6; const t0 = sim.playTime; let runs = 0;
      while (sim.playTime - t0 < 3600) { for (const [m, n] of [[a, b], [b, a]]) { const from = c.colony(m)!, to = c.colony(n)!; for (const s of [...c.ship.hold]) x.trade.sell(from, s.good, s.n); for (let k = 0; k < 100; k++) { const best = TRADED.map((good) => ({ good, gain: (x.trade.sellAt(to, { good, from: null as Union | null }) ?? 0) * Math.exp(-0.0032 * (c.ship.hold.find((s) => s.good === good)?.n ?? 0)) - (x.trade.buyAt(from, good) ?? 1e9) })).sort((p, q) => q.gain - p.gain)[0]; if (best.gain <= 1 || c.free() < VOLUME[best.good]) break; x.trade.buy(from, best.good); } sim.playTime += c.timeFor(30, c.traits.speed) + 35; runs++; c.s.credits -= 5.4 * 10 * c.traits.warp * (1 + c.volume() / c.traits.hold); } }
      gains.push(((c.s.credits - 1e6) / (sim.playTime - t0)) * 3600); rows.push(`${type} ${a}-${b}: ${Math.round(((c.s.credits - 1e6) / (sim.playTime - t0)) * 3600)} per hour`);
    }
    console.log('MARK ' + rows.join('\n')); expect(rows.length).toBe(6); const best = Math.max(...gains); expect(best).toBeGreaterThan(1000); expect(best).toBeLessThan(0.7 * 11000); // about 11,000 an hour is what quests bring to a beginner, see playthrough.test.ts
  });
});
