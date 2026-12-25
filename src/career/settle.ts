import { hash, hashStr, Rng } from '../core/rng';
import { age, impactTime, isDisaster, NOVA, type EventRec } from '../universe/fate';
import { starsNear } from '../universe/stars';
import { getGalaxy } from '../universe/galaxies';
import { ATTITUDE, GROWTH, QUESTS, UNIONS, type Union } from './balance';
import type { Career } from './career';
import { HOME, kindFor, regionOf, settle, tidyName, type Colony } from './colony';
import type { Offer, Quests } from './quests';
import type { Quest, QuestKind } from './state';
import type { Trade } from './trade';

const CHAIN: QuestKind[] = ['survey', 'colonists', 'medicine', 'defense'];
/** Life of the colonies: growth, founding, unions, and what disasters do to them. */
export class Settlers {
  constructor(private c: Career, private quests: Quests, trade: Trade) {
    trade.need = (at) => this.need(at); quests.onEnd.push((q, how) => this.ended(q, how)); trade.onSold.push((at, _g, n) => { if (at.level < 3) { at.lots += n; this.c.touch(at); this.grow(at); } });
    c.tends.push(() => this.tend()); c.sim.events.on('changed', ({ sys }) => { if (c.sim.rules === c) this.struck(sys); }); c.sim.events.on('omen', ({ rec }) => { if (c.sim.rules === c && isDisaster(rec.kind) && c.colony(rec.sys)) this.warn(rec); });
  }
  private get now() { return this.c.sim.playTime; }
  tell(key: string, colony: string, other = '') { const l = this.c.s.news; l.unshift({ key, at: this.now, colony, other }); l.length = Math.min(l.length, 12); }
  mine() { return this.c.living().filter((x) => x.mine); }

  // ---- Growth ----
  /** What is still needed for the next level. */
  needs(at: Colony) { return at.level >= 3 ? null : { quests: Math.max(0, GROWTH.quests - at.done), lots: Math.max(0, GROWTH.supplies[at.level - 1] - at.lots), stalled: at.stall > this.now }; }
  private grow(at: Colony) { const n = this.needs(at); if (!n || n.quests || n.lots || n.stalled) return; at.level++; at.done = 0; at.lots = 0; at.burnt = false; this.c.touch(at); this.tell('news.grown', at.id); this.c.events.emit('colony', { id: at.id, what: 'grown' }); }
  private ended(q: Quest, how: 'done' | 'failed' | 'given') {
    const { c } = this, f = c.s.founding;
    if (how === 'done') {
      for (const id of new Set([q.from, q.to])) { const at = c.colony(id); if (!at) continue; at.done++; if (id === q.to && (q.kind === 'medicine' || q.kind === 'colonists' || q.kind === 'cargo')) at.burnt = false; c.touch(at); this.grow(at); } if (q.kind !== 'survey' || q.chain) this.tell(`news.${q.kind}`, q.to, q.from);
      if (f && q.chain === f.id) this.advance();
    } else if (q.kind === 'defense') { const at = c.colony(q.to); if (at) { at.stall = this.now + 30 * 60; c.touch(at); this.tell('news.raid', at.id); } }
  }
  private tend() {
    const { c } = this; for (const x of this.mine()) if (this.now - x.paid >= 3600) { x.paid = this.now; c.touch(x); c.pay(GROWTH.share[x.level - 1], 'share'); }
    for (const x of c.s.colonies) if (x.gone && !x.heir && this.now - x.gone >= GROWTH.refound) this.refound(x);
    // Time heals: once a minute towards the point where a union lets the ship in again.
    const m = Math.floor(this.now / 60); if (m !== this.minute) { this.minute = m; for (const u of UNIONS) if (c.s.attitude[u] < ATTITUDE.healTo) c.s.attitude[u] = Math.min(ATTITUDE.healTo, c.s.attitude[u] + 60 / ATTITUDE.heal); }
  }
  private minute = -1;

  // ---- Founding ----
  /** Three places where people could live, not far from here. */
  sites(from: Colony): { sys: string; body: string; type: string }[] {
    const { cat } = this.c.sim, y = cat.system(from.id)!, out: { sys: string; body: string; type: string }[] = [], r = new Rng(hash(hashStr(from.id), 71, this.mine().length));
    const l = starsNear(getGalaxy(y.gal)!, y.pos, 95, [0, 1, 2]).map((s) => ({ s, k: hash(s.seed, r.seed()) })).sort((a, b) => a.k - b.k);
    for (const { s } of l) { if (out.length >= 3) break; if (this.c.colonies.has(`${y.gal}/${s.sid}`) || s.type === 'rogue') continue; const z = cat.systemOf(y.gal, s); if (z.bodies.some((b) => b.hidden) || cat.recsOf(z.id).length) continue; const b = z.bodies.find((x) => x.planet && !x.parent && ['earthlike', 'ocean', 'desert', 'rocky', 'ice'].includes(x.type)); if (b && out.filter((x) => x.type === b.type).length < 2) out.push({ sys: z.id, body: b.key, type: b.type }); }
    return out;
  }
  mayFound(): 'rank' | 'busy' | 'full' | null { return this.c.rank < 2 ? 'rank' : this.c.s.founding ? 'busy' : this.mine().length >= GROWTH.most ? 'full' : null; }
  begin(from: Colony, site: { sys: string; body: string }, name: string): boolean { const n = tidyName(name); if (this.mayFound() || !n || from.level < 3) return false; this.c.s.founding = { id: this.c.s.next++, step: 0, from: from.id, sys: site.sys, body: site.body, name: n, at: this.now, offers: [] }; return true; }
  abandon() { const f = this.c.s.founding; if (!f) return; const q = this.c.s.quests.find((x) => x.chain === f.id); if (q) this.quests.give(q); this.c.s.founding = null; }
  /** The next quest of the chain, given where it began. A ship is lent for it if the player has none of that kind. */
  offer(): Offer | null {
    const { c } = this, f = c.s.founding; if (!f || c.s.quests.some((q) => q.chain === f.id)) return null; const from = c.colony(f.from), kind = CHAIN[f.step], to = f.step >= 2 ? c.colony(f.sys) : null; if (!from || !kind || (f.step >= 2 && !to)) return null;
    const r = new Rng(hash(f.id, f.step, 17)), target = f.step < 2 ? `${f.sys}#${f.body}` : undefined, at = kind === 'defense' ? to! : from, o = this.quests.make(at, kind, Math.min(2, c.rank), r, 1000, '', f.step === 1 ? from : to ?? undefined, target); if (!o) return null;
    if (o.kind === 'colonists') { o.volume = 600; o.pay = Math.round(o.pay * 0.7 / 10) * 10; const s = c.sim.cat.system(f.sys)!, y = c.sim.cat.system(from.id)!, ly = Math.hypot(s.pos[0] - y.pos[0], s.pos[1] - y.pos[1], s.pos[2] - y.pos[2]); o.ly = ly; o.limit = Math.round((c.timeFor(ly, 0.6, 0.7) + 70) * QUESTS.slack); }
    return { ...o, from: from.id, chain: f.id, urgent: false, loan: o.ship !== c.ship.type };
  }
  private advance() {
    const { c } = this, f = c.s.founding!; f.step++;
    if (f.step === 2) { const y = c.sim.cat.system(f.sys)!, b = y.byKey.get(f.body)!, at = settle(f.sys, f.body, 1, kindFor(b.type, b.seed), null, f.name, { mine: true, born: this.now, paid: this.now }); c.touch(at); c.s.done.founded = (c.s.done.founded ?? 0) + 1; this.tell('news.founded', at.id); c.events.emit('colony', { id: at.id, what: 'founded' }); }
    if (f.step >= CHAIN.length) { c.s.founding = null; c.events.emit('note', { key: 'col.chainDone', cue: 'arrive' }); }
  }
  rename(at: Colony, name: string): boolean { const n = tidyName(name); if (!at.mine || !n) return false; at.name = n; this.c.touch(at); return true; }

  // ---- Unions ----
  /** A payment for peace: every point costs the same. Accepted at independent stations. */
  reconcile(u: Union, points: number): number { const n = Math.min(points, Math.ceil(-this.c.s.attitude[u]), Math.floor(this.c.s.credits / ATTITUDE.fee)); if (n <= 0) return 0; this.c.spend(n * ATTITUDE.fee, 'peace'); this.quests.warm(u, n); return n; }
  /** A message of peace from an independent station to one of the stations of a union. */
  peace(at: Colony): Offer | null {
    const { c } = this; if (at.union) return null; const u = [...UNIONS].sort((a, b) => c.s.attitude[a] - c.s.attitude[b])[0]; if (c.s.attitude[u] >= 0) return null; const to = c.living().filter((x) => x.union === u); if (!to.length || c.s.quests.some((q) => q.kind === 'peace')) return null;
    const near = to.map((x) => ({ x, d: this.way(at.id, x.id) })).sort((a, b) => a.d - b.d)[0], o = this.quests.make(at, 'passenger', 0, new Rng(hash(hashStr(at.id), Math.floor(this.now / QUESTS.renew), 5)), Infinity, '', near.x); return o && { ...o, kind: 'peace', union: null, against: u, pay: Math.round(o.pay / 20) * 10, seats: 1 };
  }
  private way(a: string, b: string) { const { cat } = this.c.sim, p = (id: string) => { const y = cat.system(id)!, g = getGalaxy(y.gal)!.pos; return [y.pos[0] + g[0], y.pos[1] + g[1], y.pos[2] + g[2]]; }, x = p(a), y = p(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); }

  // ---- Disasters ----
  /** Where people are leaving, and since when. */
  private alarm: { id: string; at: number } | null = null;
  /** How long an evacuation has been going on, s; null: nobody is leaving. */
  leaving(id: string): number | null { const a = this.alarm, k = a && a.id === id ? this.now - a.at : -1; return k >= 0 && k < 140 ? k : null; }
  private warn(rec: EventRec) { this.alarm = { id: rec.sys, at: this.now }; this.tell('news.evacuate', rec.sys); this.c.events.emit('note', { key: 'col.evacuate', cue: 'notice' }); }
  /** The system around a colony has changed: the colony may be burnt or gone. */
  private struck(sys: string) {
    const { c } = this, at = c.colony(sys), y = c.sim.cat.system(sys); if (!y) return;
    if (at) {
      const rec = c.sim.cat.recsOf(sys).find((r) => isDisaster(r.kind) && (r.kind === 'nova' ? age(r, c.sim.t) >= NOVA.flash : age(r, c.sim.t) >= impactTime(r))), host = at.body ? y.byKey.get(at.body) : null, sun = at.body === null && rec?.kind === 'nova';
      if (rec && ((at.body && !host?.planet) || sun)) this.lose(at); else if (rec && host?.was && !host.move && !at.burnt && at.stall !== rec.play + 1) { at.level = Math.max(1, at.level - 1); at.burnt = true; at.done = 0; at.lots = 0; at.stall = rec.play + 1; c.touch(at); this.tell('news.burnt', at.id); c.events.emit('colony', { id: at.id, what: 'burnt' }); }
    }
    this.mend();
  }
  /** Colonies near a burnt or lost one: they send help, and what is needed there costs more here too. */
  private troubled(at: Colony): Colony | null {
    const { c } = this; let best: Colony | null = null, least = GROWTH.near; for (const x of c.s.colonies) { if (x.id === at.id || !(x.burnt || (x.gone && this.now - x.gone < GROWTH.refound))) continue; const d = this.way(at.id, x.id); if (d < least || (!best && this.closest(x) === at.id)) { least = Math.min(least, d); best = x; } } return best;
  }
  /** A colony far from all others is helped by the nearest one. */
  private closest(x: Colony): string { let id = '', least = Infinity; for (const y of this.c.living()) { if (y.id === x.id || y.burnt) continue; const d = this.way(y.id, x.id); if (d < least) { least = d; id = y.id; } } return id; }
  need(at: Colony): number { return at.burnt ? 1 : this.troubled(at) ? 0.5 : 0; }
  /** Medicine, food and equipment for a burnt colony. */
  help(at: Colony): Offer | null {
    const { c } = this, to = at.burnt ? null : this.troubled(at); if (!to || to.gone || !c.colony(to.id) || c.hostile(to.union) || c.s.quests.some((q) => q.to === to.id && (q.kind === 'medicine' || q.kind === 'cargo'))) return null;
    const key = `help:${to.id}:${Math.floor(this.now / QUESTS.renew)}`; if (c.s.taken.includes(key)) return null;
    const o = this.quests.make(at, c.ship.type === 'industrial' ? 'cargo' : 'medicine', Math.min(2, c.rank), new Rng(hash(hashStr(key), 3)), Infinity, key, to); return o && { ...o, dangerous: false, loan: at.level === 3 && o.ship !== c.ship.type };
  }
  private lose(at: Colony) {
    const { c } = this; at.gone = Math.max(1, this.now); c.touch(at); this.tell('news.lost', at.id); const region = regionOf(c.sim.cat, at.id), home = c.haven(c.sim.loc, (x) => x.level === 3 && x.id !== at.id);
    // Ships in the hangar are taken to safety free of charge, and so is the place where a borrowed one is expected.
    for (const x of c.s.ships) if (x.at === at.id) x.at = home.id; if (c.s.loan?.home === at.id) { c.s.loan.home = home.id; } if (c.s.port === at.id) c.s.port = home.id; if (c.s.founding && (c.s.founding.from === at.id || c.s.founding.sys === at.id)) { if (c.s.founding.sys === at.id) c.s.founding = null; else c.s.founding.from = home.id; }
    c.events.emit('colony', { id: at.id, what: 'lost' }); if (!c.living().some((x) => !x.union && regionOf(c.sim.cat, x.id) === region)) this.refound(at, true);
  }
  /** The people of a lost colony settle in a neighbouring system, a level lower. */
  private refound(at: Colony, free = false) {
    const { c } = this, l = this.sites(c.colony(at.id) ?? { ...at, gone: 0 }); const site = l[0]; if (!site) { at.heir = HOME; return; } at.heir = site.sys; c.touch(at);
    const x = settle(site.sys, site.body, Math.max(1, at.level - 1), at.kind, free ? null : at.union, at.name, { mine: at.mine, born: this.now, paid: this.now }); c.touch(x); this.tell('news.refounded', x.id); c.events.emit('colony', { id: x.id, what: 'refounded' });
  }
  /** Quests whose place is gone get another one, or end without a loss. */
  mend() {
    const { c, quests } = this, { cat } = c.sim;
    for (const q of [...c.s.quests]) {
      if (!c.colony(q.from)) q.from = this.heirOf(q.from); let moved = false;
      if (!c.colony(q.to)) {
        // Passengers are set down where they are for half of the fare; cargo goes to whoever is nearest.
        if (q.kind === 'defense') { q.to = this.heirOf(q.to); quests.finish(q); continue; } if (q.seats) { q.pay = Math.round(q.pay * 0.5); q.to = c.haven().id; } else q.to = this.heirOf(q.to); moved = true;
      }
      if (q.step === 0 && q.target && !cat.resolve(q.target)?.body?.planet && !q.target.endsWith('#0') && !q.target.endsWith('#p0')) {
        if (q.kind === 'colonists') { const f = c.s.founding, s = this.sites(c.colony(q.to)!)[0]; if (!s) { quests.give(q); continue; } q.target = `${s.sys}#${s.body}`; if (f && f.id === q.chain) { f.sys = s.sys; f.body = s.body; } } else if (q.kind === 'escort' || q.kind === 'destroy' || q.kind === 'patrol') { quests.finish(q); continue; }
        else { const near = quests.search(cat.system(q.to)!, q.kind, 0, 100, new Rng(hash(q.seed, 99))); if (near) q.target = near.id; else { quests.finish(q); continue; } } moved = true;
      }
      if (moved) { q.due = Math.max(q.due, this.now + q.limit); c.events.emit('note', { key: 'col.questMoved', cue: 'notice' }); quests.lead(q); }
    }
    c.s.things = c.s.things.filter((x) => cat.system(x.sys)?.byKey.has(x.body));
  }
  private heirOf(id: string): string { const h = this.c.colonies.get(id)?.heir; return h && this.c.colony(h) ? h : this.c.haven().id; }
}
