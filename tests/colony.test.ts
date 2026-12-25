import { describe, expect, it } from 'vitest';
import { ANTENNA, ATTITUDE, RANKS, SHIPS, UNIONS, UPGRADES } from '../src/career/balance';
import { Colonization } from '../src/career/colonization';
import { portId } from '../src/career/colony';
import { BANDS, seek } from '../src/career/ear';
import type { Offer } from '../src/career/quests';
import { SYSTEMS, traits } from '../src/career/ships';
import type { QuestKind } from '../src/career/state';
import { len, qLook } from '../src/core/math';
import { Rng } from '../src/core/rng';
import { NO_INPUT } from '../src/flight/sim';
import { CruiseState, OrbitState } from '../src/flight/states';
import { decodeSync, encodeSync } from '../src/save/codec';
import { apply, capture, StableTracker } from '../src/save/progress';
import { PLAIN_LIVERY, SHIP_IDS, type ShipId } from '../src/ships/look';
import { age, collisions, impactTime } from '../src/universe/fate';
import { Catalog } from '../src/universe/catalog';
import { world } from './career.world';

const cat = new Catalog();
function start(c = new Catalog()) { const g = world(true, c), x = new Colonization(g.career); g.career.s.lesson = 9; g.career.s.reputation = 9999; g.career.s.credits = 200000; return { ...g, x }; }
type Play = ReturnType<typeof start>;
/** The same game after it was saved as a code and opened elsewhere. */
function reopened(g: Play): Play { const h = start(), code = encodeSync(capture(g, new StableTracker(), 'full')); apply(h, decodeSync(code)); return h; }
const board = (g: Play, type: ShipId, at = '0/r0') => { const { x, career } = g; let y = career.s.ships.find((s) => s.type === type) ?? x.fleet.buy(type, 0, at)!; if (career.ship !== y) { career.ship.at = at; y.at = null; career.s.active = y.id; } return y; };
const make = (g: Play, kind: QuestKind, seed = 1, rank = 1): Offer => { for (let i = 0; i < 60; i++) { const o = g.x.quests.make(g.career.colony('0/r0')!, kind, rank, new Rng(seed * 100 + i)); if (o) return { ...o, loan: false }; } throw new Error(`no ${kind}`); };
/** A save keeps nine digits of a number. */
const rough = (v: unknown) => JSON.parse(JSON.stringify(v, (_k, n) => (typeof n === 'number' ? Number(n.toPrecision(6)) : n)));
const room = (g: Play) => { const { career: c } = g; expect(c.volume()).toBeLessThanOrEqual(c.traits.hold + 1e-6); expect(c.taken()).toBeLessThanOrEqual(c.traits.seats); expect(c.cargo.length).toBeLessThanOrEqual(c.ship.type === 'industrial' ? 4 : 0); };

describe('a borrowed ship (U64)', () => {
  const lend = (type: ShipId = 'fighter') => { const g = start(), kind: QuestKind = type === 'fighter' ? 'patrol' : type === 'industrial' ? 'cargo' : 'parcel', o = { ...make(g, kind), loan: true }, own = g.career.ship, q = g.x.accept(o)!; expect(q).toBeTruthy(); expect(g.career.borrowed).toBe(true); return { g, own, q }; };
  it('comes back for nothing in the condition it was lent in, and damage has to be paid for', () => {
    const { g, own, q } = lend(), l = g.career.s.loan!; expect(g.x.fleet.giveBack('0/r0')).toBe(false); g.x.quests.finish(q); expect(l.due).toBeGreaterThan(g.sim.playTime + 599); expect(g.x.fleet.dues()).toBe(0);
    l.ship.hull -= 40; l.ship.fuel -= 10; const sum = g.x.fleet.dues(); expect(sum).toBeGreaterThan(200); g.career.s.credits = 100; expect(g.x.fleet.giveBack('0/r0')).toBe(true); expect(g.career.s.wreck).toBe(sum - 100); expect(g.career.ship).toBe(own); expect(own.at).toBeNull(); expect(g.career.s.loan).toBeNull();
  });
  it('is never kept for free, new quests do not extend its time, and it looks the same after loading', () => {
    const { g, q } = lend(); g.x.quests.finish(q); const l = g.career.s.loan!, due = l.due, trust = g.career.s.reputation; g.x.accept(make(g, 'passenger', 4)); expect(l.due).toBe(due); g.sim.playTime = due + 601; for (const f of g.career.tends) f(); expect(g.career.s.reputation).toBe(trust - 10);
    const h = reopened(g); expect(rough(h.career.s.loan)).toEqual(rough(g.career.s.loan)); expect(rough(h.career.ship.livery)).toEqual(rough(g.career.ship.livery)); expect(h.career.borrowed).toBe(true); expect(h.x.fleet.upgrade('engine')).toBe(false); expect(h.x.fleet.setModel(1)).toBe(false);
  });
  it('leaves the own ship to the player whatever happens', () => {
    for (const type of ['fighter', 'streamlined', 'industrial'] as ShipId[]) for (const lost of [true, false]) for (const load of [false, true]) {
      let { g } = lend(type); const own = g.career.s.ships[0].id; if (load) g = reopened(g); g.career.tow(lost); expect(g.career.s.ships.some((s) => s.id === own)).toBe(true); expect(!!g.career.s.loan).toBe(!lost); if (lost) { expect(g.career.ship.id).toBe(own); expect(g.career.s.wreck).toBe(Math.round(SHIPS[type].price * 0.3)); } expect(g.career.ship.fuel).toBeGreaterThan(0); room(g);
    }
  });
  it('can be returned to a station that has become hostile', () => { const { g, q } = lend(); g.x.quests.finish(q); for (const u of UNIONS) g.career.s.attitude[u] = -90; expect(g.career.welcome(g.career.colony('0/r0')!)).toBe(true); });
});

describe('room on board (U68)', () => {
  it('cannot be overfilled in any way', () => {
    const r = new Rng(5); for (const type of SHIP_IDS) {
      const g = start(cat); board(g, type); const { career: c, x } = g, at = c.colony('0/r0')!;
      for (let i = 0; i < 120; i++) {
        const k = r.int(0, 6); if (k === 0) x.trade.buy(at, 'food', r.int(1, 40)); else if (k === 1) c.stow({ good: 'metals', n: r.int(1, 30), cost: 0, from: null, loot: true }, () => 10); else if (k === 2) { const o = r.pick(x.offers(at)); x.accept({ ...o, loan: false }); } else if (k === 3) x.fleet.upgrade('cabin'); else if (k === 4) x.fleet.downgrade('cabin');
        else if (k === 5) { const y = c.s.ships[r.int(0, c.s.ships.length - 1)]; if (y !== c.ship) x.fleet.use(y, '0/r0'); } else if (c.s.quests.length > 3) x.quests.give(c.s.quests[0]); x.loading = null; room(g);
      }
      const h = reopened(g); room(h); expect(h.career.volume()).toBeCloseTo(c.volume()); expect(h.career.taken()).toBe(c.taken());
    }
  });
  it('a name with any characters survives a save', () => { const g = start(), at = { ...g.career.colony('0/r5')!, mine: true }; g.career.touch(at); for (const n of ['<img src=x onerror=1>', '"\'&;\\', '星港 🚀', '@colony.lyre']) { expect(g.x.settlers.rename(g.career.colony('0/r5')!, n)).toBe(true); const was = g.career.colony('0/r5')!.name; expect(was.length).toBeLessThanOrEqual(24); expect(was.startsWith('@')).toBe(false); expect(reopened(g).career.colony('0/r5')!.name).toBe(was); } });
  it('settlers use the hold, passengers use seats', () => { const g = start(); board(g, 'industrial'); const { career: c } = g, seats = c.seats(), free = c.free(); g.x.accept(make(g, 'colonists')); expect(c.seats()).toBe(seats); expect(c.free()).toBeLessThanOrEqual(free - 600); const left = c.free(); g.x.accept(make(g, 'passenger')); expect(c.seats()).toBe(seats - 1); expect(c.free()).toBe(left); });
});

describe('improvements and looks (U67)', () => {
  it('never exceed six levels and are given back for half', () => {
    for (const type of SHIP_IDS) { const g = start(cat); board(g, type); const { career: c, x } = g; for (let i = 0; i < 40; i++) x.fleet.upgrade(SYSTEMS[i % SYSTEMS.length]); const sum = SYSTEMS.reduce((n, s) => n + c.ship.up[s], 0); expect(sum).toBe(UPGRADES.most); const before = c.s.credits; for (let i = 0; i < 40; i++) x.fleet.downgrade(SYSTEMS[i % SYSTEMS.length]); expect(SYSTEMS.reduce((n, s) => n + c.ship.up[s], 0)).toBe(0); expect(c.s.credits).toBeGreaterThan(before); }
  });
  it('paint changes nothing but the look, and is saved', () => {
    const g = start(), c = g.career, was = JSON.stringify(traits(c.ship)); expect(g.x.fleet.paint({ ...PLAIN_LIVERY, main: [0.2, 0.3, 0.8], mark: '42', details: ['mast', null, null, null] })).toBe(true); g.x.fleet.setModel(2); expect(JSON.stringify(traits(c.ship))).toBe(was);
    const h = reopened(g); expect(rough(h.career.ship.livery)).toEqual(rough(c.ship.livery)); expect(h.career.ship.model).toBe(2);
  });
});

describe('cargo and saves (U69)', () => {
  it('is neither lost nor doubled when the game is saved in the middle of the work', () => {
    for (const kind of ['cargo', 'module', 'colonists', 'parcel'] as QuestKind[]) {
      const g = start(); board(g, kind === 'parcel' ? 'streamlined' : 'industrial'); const q = g.x.accept(make(g, kind))!; expect(q).toBeTruthy(); if (kind !== 'parcel' && kind !== 'colonists') expect(g.career.cargo.length).toBe(q.units);
      for (const middle of [() => {}, () => { g.x.loading = g.x.loading && { ...g.x.loading, k: 0.5 }; }]) { middle(); const h = reopened(g); expect(rough(h.career.cargo)).toEqual(rough(g.career.cargo)); expect(rough(h.career.s.quests)).toEqual(rough(g.career.s.quests)); expect(h.career.volume()).toBeCloseTo(g.career.volume()); h.x.quests.finish(h.career.s.quests[0]); expect(h.career.cargo.filter((t) => t.quest === q.id)).toEqual([]); expect(h.career.s.quests).toEqual([]); }
    }
  });
});

describe('other galaxies (U48, U51)', () => {
  it('are reached on a full tank by every ship, and have work of their own', () => {
    const g = start(), { career: c, x } = g, far = c.living().filter((y) => !y.id.startsWith('0/')), galaxies = new Set(far.map((y) => y.id.split('/')[0])); expect(galaxies.size).toBe(3);
    for (const type of SHIP_IDS) { board(g, type); const need = Math.min(...far.map((y) => c.forecast(portId(y.id))!.need)); console.log('MARK', type, 'to another galaxy', need.toFixed(1), 'of', c.traits.tank); expect(need).toBeLessThan(c.traits.tank); }
    board(g, 'explorer'); for (const n of galaxies) expect(far.filter((y) => y.id.startsWith(`${n}/`)).some((y) => x.offers(y).some((o) => (!o.ship || o.ship === 'explorer') && o.to.startsWith(`${n}/`) && (!o.target || o.target.startsWith(`${n}/`)) && o.fuel < c.traits.tank)), n).toBe(true);
  });
});

describe('the antenna (U56, U67)', () => {
  it('hears up to its limit at every level, and an improvement brings finds that were out of reach', () => {
    for (const id of ['0/r0', '0/1.-1299.3.-2.5', '1/1.1108.-1280.366.3']) for (const band of BANDS) { let before = 0; for (const radius of ANTENNA.radius) {
      const y = cat.system(id)!, list = seek(cat, { gal: y.gal, p: y.pos, band, radius }), d = list.map((s) => len([s.p[0] - y.pos[0], s.p[1] - y.pos[1], s.p[2] - y.pos[2]])), most = Math.max(...d); expect(list.length, `${id} ${band}`).toBeGreaterThan(8); expect(list.length).toBeLessThanOrEqual(ANTENNA.signals);
      expect(most, `${id} ${band} ${radius}`).toBeGreaterThan(radius * 0.75); expect(most).toBeLessThanOrEqual(radius); expect(d.filter((n) => n < 100).length).toBeGreaterThan(4); if (before) expect(most).toBeGreaterThan(before * 0.9); before = most; expect(new Set(list.map((s) => s.sys)).size).toBe(list.length);
    } }
  });
  it('keeps the star the ship has flown to, and a far find can be locked by ear and gives more data', async () => {
    const g = start(cat); board(g, 'explorer'); const { x, career: c, sim } = g, a = x.antenna; a.toggle(); expect(a.on).toBe(true); const listen = async () => { for (let i = 0; i < 60; i++) { a.step(0.1); await null; } }; await listen();
    const far = a.fixes().sort((p, q) => q.ly - p.ly)[0]; expect(far.ly).toBeGreaterThan(700); expect(a.heard(qLook(far.rel, [0, 1, 0]))!.level).toBeGreaterThan(0.45); expect(a.target(qLook(far.rel, [0, 1, 0]))!.startsWith(`${far.signal.sys}#`)).toBe(true);
    const id = `${far.signal.sys}#${far.signal.key}`, o = sim.cat.resolve(id)!; sim.place({ ...sim.cat.locOf(o), p: [0, 0, o.arrive * 1.2] }, sim.q); await listen(); expect(a.signals().some((s) => s.sys === far.signal.sys)).toBe(true);
    const st = new OrbitState(id); sim.setState(st); for (let i = 0; i < 4000 && !st.settled; i++) sim.step(1 / 30, NO_INPUT); expect(st.settled).toBe(true); for (let i = 0; i < 40; i++) { a.step(0.5); await null; } expect(c.s.data).toBe(4);
  });
});

describe('reputation (U55)', () => {
  it('changes discounts and quests exactly at the borders of ranks, and never falls below zero', () => {
    const g = start(cat), { career: c, x } = g; for (let r = 1; r < RANKS.at.length; r++) for (const below of [true, false]) {
      c.s.reputation = RANKS.at[r] - (below ? 1 : 0); const rank = below ? r - 1 : r; expect(c.rank).toBe(rank); expect(c.discount).toBe(RANKS.discount[rank]); expect(x.quests.refusal({ ...make(g, 'survey', 2, 0), ship: 'explorer', rank: r })).toBe(below ? 'rank' : null);
    }
    expect(x.quests.refusal({ ...make(g, 'survey', 2, 0), ship: 'fighter' })).toBe('ship'); expect(x.quests.take({ ...make(g, 'survey', 2, 0), ship: 'fighter' })).toBeNull();
    c.s.reputation = 5; c.trust(-100); expect(c.s.reputation).toBe(0); expect(c.rank).toBe(0);
  });
});

describe('unions (U63)', () => {
  it('may all be hostile: there is work, a way home and a way back to peace', () => {
    const g = start(), { career: c, x } = g; for (const u of UNIONS) c.s.attitude[u] = -100; const free = c.living().filter((y) => c.welcome(y)); expect(free.length).toBeGreaterThan(0); expect(free.every((y) => !y.union)).toBe(true); for (const y of free) expect(x.offers(y).some((o) => !o.ship || o.ship === c.ship.type)).toBe(true);
    c.tow(false); expect(c.welcome(c.colony(c.s.port)!)).toBe(true); expect(x.offers(c.colony(c.s.port)!).length).toBeGreaterThan(0); for (const u of UNIONS) { x.settlers.reconcile(u, 80); expect(c.s.attitude[u]).toBe(-20); expect(c.hostile(u)).toBe(false); } expect(ATTITUDE.fee).toBeGreaterThan(0);
  });
});

describe('trophies (U66)', () => {
  it('bring at most three tenths of the reward for the fight', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const g = start(cat); board(g, 'fighter'); const { career: c, x } = g, o = make(g, 'patrol', seed, 3), q = x.accept(o)!; x.fight.begin('pirates', 3, q); const f = x.fight as unknown as { strike: (u: unknown, n: number, mine: boolean) => void };
      for (let i = 0; i < 4000 && x.fight.on; i++) { c.ship.shield = c.traits.shield; for (const u of [...x.fight.foes]) f.strike(u, 1e6, true); x.fight.step(1 / 20, g.sim.q); g.sim.playTime += 1 / 20; }
      const value = c.s.things.filter((t) => t.good && t.kind === 'crate').reduce((s, t) => s + x.trade.sellAt(c.colony('0/r0')!, { good: t.good!, from: t.from })! * t.n, 0); expect(value).toBeLessThanOrEqual(o.pay * 0.33);
    }
  });
});

describe('disasters in the middle of quests (U70)', () => {
  const kinds: QuestKind[] = ['survey', 'minerals', 'parcel', 'medicine', 'vip', 'passenger', 'cargo', 'module', 'colonists', 'tow', 'patrol', 'escort', 'destroy', 'defense'], ship: Partial<Record<QuestKind, ShipId>> = { survey: 'explorer', minerals: 'explorer', passenger: 'explorer', cargo: 'industrial', module: 'industrial', colonists: 'industrial', tow: 'industrial', patrol: 'fighter', escort: 'fighter', destroy: 'fighter', defense: 'fighter' };
  it('leave every kind of quest possible or end it without a loss, also halfway and after loading', () => {
    for (const kind of kinds) for (const when of ['before', 'half', 'loaded']) {
      let g = start(); board(g, ship[kind] ?? 'streamlined'); let q = g.x.accept(make(g, kind, 3))!; expect(q, kind).toBeTruthy(); const trust = g.career.s.reputation, credits = g.career.s.credits; if (when === 'half' && q.step === 0 && q.target && ['survey', 'minerals'].includes(kind)) q.step = 1; if (when === 'loaded') { g = reopened(g); q = g.career.s.quests[0]; }
      // The place where the quest leads is lost altogether.
      const { career: c, x } = g, at = c.colony(q.to)!; if (q.to !== '0/r0') { (x.settlers as unknown as { lose: (y: unknown) => void }).lose(at); x.settlers.mend(); }
      expect(c.s.reputation, `${kind} ${when}`).toBeGreaterThanOrEqual(trust); expect(c.s.credits).toBeGreaterThanOrEqual(credits - 1); room(g);
      for (const y of c.s.quests) { expect(c.colony(y.to), `${kind} ${when}`).toBeTruthy(); expect(y.due).toBeGreaterThan(g.sim.playTime + 30); } for (const s of c.s.ships) if (s.at) expect(c.colony(s.at)).toBeTruthy(); expect(c.ship.fuel).toBeGreaterThan(0);
      const again = reopened(g); expect(rough(again.career.s.quests)).toEqual(rough(c.s.quests)); if (again.career.s.quests[0]) { again.x.quests.finish(again.career.s.quests[0]); expect(again.career.s.quests).toEqual([]); }
    }
  });
  it('that destroy the planet of a quest give a new one or end it without a loss', () => {
    const seen = { impact: 0, nova: 0, moved: 0, ended: 0 };
    for (const kind of kinds) for (const how of ['impact', 'nova'] as const) for (const step of [0, 1]) for (let seed = 1, done = 0; seed < 40 && !done; seed++) {
      const g = start(); board(g, ship[kind] ?? 'streamlined'); const { career: c, sim, x } = g, o = make(g, kind, seed), y = o.target && o.target.includes('#') && !o.target.startsWith('0/r0') ? sim.cat.lookup(o.target) : null; if (!y) continue; const sys = sim.cat.system(y.sys!)!; if (!sim.director.possible(how, sys) || (how === 'impact' && !collisions(sys).some((k) => k.a === y.key))) continue; done = 1;
      const q = x.accept(o)!; if (['survey', 'minerals'].includes(kind)) q.step = step; const trust = c.s.reputation; sim.setState(new CruiseState()); sim.place({ ...sim.cat.locOf(y), p: [0, 0, y.arrive * 3] }, [0, 0, 0, 1]); sim.step(0.1, NO_INPUT); // The planet of the quest is the one that falls.
      const d = sim.director as unknown as { pending: { a?: string } | null }; for (let k = 0; k < 60; k++) { d.pending = null; sim.director.rnd = () => k / 60; expect(sim.director.announce(how, 1)).toBe(true); if (how === 'nova' || (d.pending as { a?: string } | null)?.a === y.key) break; } seen[how]++;
      const rec = () => sim.cat.recsOf(y.sys!)[0]; for (let i = 0; i < 1400 && !(rec() && age(rec(), sim.t) > (how === 'nova' ? 40 : impactTime(rec()) + 12)); i++) { c.ship.hull = c.traits.hull; c.ship.shield = c.traits.shield; sim.step(0.1, NO_INPUT); } expect(rec()).toBeTruthy();
      expect(c.s.reputation, `${kind} ${how}`).toBeGreaterThanOrEqual(trust); const left = c.s.quests.find((z) => z.id === q.id); if (!left) { seen.ended++; continue; } if (left.target !== o.target) seen.moved++; expect(left.due, `${kind} ${how}`).toBeGreaterThan(sim.playTime); expect(c.colony(left.to)).toBeTruthy(); if (left.step === 0 && left.target && kind !== 'defense') expect(sim.cat.resolve(left.target)?.body?.planet, `${kind} ${how} ${left.target}`).toBeTruthy();
    }
    console.log('MARK', JSON.stringify(seen)); expect(seen.impact).toBeGreaterThan(8); expect(seen.moved + seen.ended).toBeGreaterThan(3);
  });
  it('lose no ship and no loan when any colony is gone', () => {
    for (const y of world().career.living().filter((z) => z.id !== '0/r0')) {
      const g = start(cat), { career: c, x } = g; x.fleet.buy('streamlined', 0, y.id); c.s.port = y.id; const o = { ...make(g, 'patrol'), loan: true, from: y.id }; x.accept(o); expect(c.s.loan!.home).toBe(y.id); (x.settlers as unknown as { lose: (y: unknown) => void }).lose(c.colony(y.id)); x.settlers.mend();
      for (const id of [c.s.port, c.s.loan!.home, ...c.s.ships.map((s) => s.at).filter((s) => !!s) as string[]]) expect(c.colony(id), y.id).toBeTruthy(); g.sim.step(1 / 30, NO_INPUT); expect(c.living().some((z) => z.level === 3 || !z.union)).toBe(true);
    }
  });
});
