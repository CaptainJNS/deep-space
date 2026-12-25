import { add, angleBetween, clamp, cross, dot, len, mad, mul, norm, perp, qFwd, qLook, qRot, qTurnToward, smooth, sub, type Quat, type V3 } from '../core/math';
import { hash, Rng } from '../core/rng';
import { CruiseState, OrbitState } from '../flight/states';
import type { CraftKind, Flash, Side } from '../space/craft';
import { COMBAT, PRICE, TROPHY, UNIONS, type Good, type Union } from './balance';
import type { Career } from './career';
import { fromSun, PORT } from './colony';
import type { Haul } from './haul';
import { isFight, type Quests } from './quests';
import type { Quest } from './state';

export type Foe = Exclude<Side, 'civil'>;
type UnitKind = keyof typeof COMBAT.enemies;
/** One ship or installation in a fight. Places are relative to the player's ship, km; speeds are those of the place itself. */
export interface Unit {
  id: number; kind: UnitKind | 'hauler'; side: Side; seed: number; size: number; p: V3; v: V3; q: Quat;
  shield: number; hull: number; full: { shield: number; hull: number }; mood: 'attack' | 'evade' | 'cover' | 'retreat' | 'hold'; wait: number; cool: number; hit: number; /** Where it swerves to. */ aside: V3; prey: number | null; power: number;
}
interface Shot { kind: 'bolt' | 'missile' | 'torpedo'; by: Side | 'player'; p: V3; v: V3; from: V3; age: number; life: number; harm: number; prey: number | null; trail: V3[] }
export type Weapon = 'laser' | 'missile' | 'torpedo';
export const WEAPONS: Weapon[] = ['laser', 'missile', 'torpedo'];
export type FightEvent = 'laser' | 'missile' | 'torpedo' | 'lock' | 'enemyShot' | 'explosion' | 'wave' | 'won' | 'escaped' | 'lost' | 'empty';

/** Skirmishes in open space around the ship. Knows nothing about pictures and sound: it only keeps the units, shots and flashes. */
export class Fight {
  /** Direction the last shot at the player came from. */
  struck: V3 = [0, 0, -1]; units: Unit[] = []; shots: Shot[] = []; flashes: Flash[] = []; side: Foe = 'pirates'; quest: Quest | null = null;
  on = false; /** Waves still to come. */ waves = 0; wave = 0; /** Of the station or the convoy, 0..1. */ guarded = 1;
  lock: number | null = null; weapon: Weapon = 'laser'; energy = 1; aiming = 0; most: number = COMBAT.most;
  /** Installed by the game. */
  onEvent: (e: FightEvent, near?: number) => void = () => {};
  private turn = new Set<number>(); private get rank() { return this.quest?.rank ?? Math.min(2, this.c.rank); }
  private r = new Rng(1); private n = 1; private pause = 0; private fired = 0; private value = 0; private away = 0; private arrivals = ''; private quietUntil = 0;
  constructor(private c: Career, private quests: Quests, private haul: Haul) {
    c.rooms.push(() => (this.on ? Math.max(2.6, Math.min(this.nearest(), this.foes.length ? Infinity : 4)) : Infinity)); c.onTow.push(() => { this.quietUntil = c.sim.playTime + 300; this.end(); }); quests.onEnd.push((q) => { if (q === this.quest && this.on) this.end(); });
  }
  get foes() { return this.units.filter((u) => u.side !== 'civil'); }
  get convoy() { return this.units.filter((u) => u.kind === 'hauler'); }
  private nearest() { return this.foes.reduce((m, u) => Math.min(m, len(u.p)), Infinity); }
  get target(): Unit | null { return this.units.find((u) => u.id === this.lock) ?? null; }
  get armed() { return this.c.ship.type === 'fighter'; }
  /** The other weapons need a lock on the target. */
  get ready() { return this.weapon === 'laser' ? this.energy > COMBAT.weapons.laser.energy : this.c.ship.ammo[this.weapon === 'missile' ? 0 : 1] > 0 && this.aiming >= 1; }

  // ---- How a fight begins ----
  begin(side: Foe, waves: number, quest: Quest | null = null) {
    this.on = true; this.c.fighting = true; this.side = side; this.waves = waves; this.wave = 0; this.quest = quest; this.units = []; this.shots = []; this.flashes = []; this.lock = null; this.pause = 2.5; this.away = 0; this.guarded = 1; this.value = 0; this.energy = 1;
    this.r = new Rng(hash(quest?.seed ?? 0, Math.round(this.c.sim.playTime), 61)); const { sim } = this.c, f = sim.fwd;
    if (quest?.kind === 'escort') for (let i = 0; i < 3; i++) { const v = mul(norm(add(f, mul(this.r.dir(), 0.2))), 0.16); this.add('hauler', 'civil', add(mul(f, 2.2 + i * 0.7), mul(this.side_(f), (i - 1) * 0.7)), i ? this.units[0].v : v); }
    if (quest?.kind === 'destroy') { const at = add(mul(f, COMBAT.base), mul(this.r.dir(), 2)); this.add('base', side, at); for (let i = 0; i < 2 + Math.floor(quest.rank / 3); i++) this.add('turret', side, add(at, mul(this.r.dir(), 2.4))); }
    if (quest?.kind === 'defense' || (quest?.union && this.c.s.attitude[quest.union] > 30)) this.add('interceptor', 'civil', mul(this.r.dir(), 1.5));
    this.onEvent('wave');
  }
  private side_(f: V3): V3 { return norm(cross(f, [0, 1, 0]), perp(f)); }
  private add(kind: Unit['kind'], side: Side, p: V3, v: V3 = [0, 0, 0]): Unit {
    const e = kind === 'hauler' ? { shield: 60, hull: 160, size: 0.22 } : COMBAT.enemies[kind], easy = this.c.s.difficulty === 'easy' && side !== 'civil' ? 0.7 : 1, k = side === 'aliens' ? 1.6 : side === 'hostile' ? 1.2 : 1, grow = side === 'civil' ? 1.4 : 1 + this.rank * 0.08, full = { shield: e.shield * k * grow * easy, hull: e.hull * k * grow * easy };
    const u: Unit = { id: this.n++, kind, side, seed: this.r.seed(), size: e.size, p, v, q: qLook(norm(mul(p, -1)), [0, 1, 0]), shield: full.shield, hull: full.hull, full, mood: kind === 'hauler' || kind === 'turret' || kind === 'base' ? 'hold' : 'attack', wait: 0, cool: this.r.range(0.5, 2), hit: 0, aside: this.r.dir(), prey: null, power: 0.8 }; if (kind === 'hauler') u.q = qLook(norm(v, [0, 0, -1]), [0, 1, 0]); this.units.push(u); return u;
  }
  private spawn() {
    const { rank } = this, n = Math.min(this.most - this.foes.length, Math.round(1.5 + (rank * 0.34 + this.wave * 0.55 + (this.quest?.risk ?? 0) * 0.25) * (this.quest?.kind === 'destroy' ? 0.5 : 1))), dir = this.quest?.kind === 'destroy' ? qFwd(this.c.sim.q) : this.r.dir(); this.wave++; this.waves--;
    for (let i = 0; i < n; i++) { const heavy = (this.wave > 1 || rank > 2) && i === 0 && n > 2, kind: UnitKind = this.side === 'ai' && i === 0 && n > 2 ? 'node' : heavy ? 'heavy' : 'interceptor', u = this.add(kind, this.side, add(mul(dir, this.r.range(COMBAT.meet[0], COMBAT.meet[1])), mul(this.r.dir(), 1.8))); if (this.convoy.length && this.r.chance(0.55)) u.prey = this.r.pick(this.convoy).id; }
    this.onEvent('wave');
  }
  /** Once a second: whether somebody attacks here, by chance or because of a quest. */
  watch() {
    const { c } = this, { sim } = c, st = sim.state; if (this.on || st.id === 'warp' || st.id === 'tunnel' || st.id === 'dock' || !sim.loc.sys) { if (st.id === 'warp') this.arrivals = ''; return; } const settled = st.id === 'cruise' || (st instanceof OrbitState && st.settled); if (!settled) return;
    const q = c.s.quests.find((x) => isFight(x.kind) && x.step === 0 && x.target); if (q) { const o = sim.cat.lookup(q.target!); if (o && o.sys === sim.loc.sys && len(sim.relTo(o)) < (o.key === PORT ? 45 : o.arrive * 2.2)) { this.stop(); this.begin(q.against ? 'hostile' : this.pick(q.seed, q.rank), q.kind === 'destroy' ? 1 : 2 + Math.min(2, Math.floor(q.rank / 2)) + (q.risk > 2 ? 1 : 0), q); return; } }
    if (this.arrivals === sim.loc.sys) return; const first = this.arrivals === ''; this.arrivals = sim.loc.sys; if (!first || c.s.difficulty === 'none' || sim.playTime < COMBAT.quiet || sim.playTime < this.quietUntil || sim.loc.sys === '0/r0') return;
    const home = c.colony(sim.loc.sys); if (home && (!home.union || !c.hostile(home.union))) return; const risk = Math.max(0, ...c.s.quests.map((x) => x.risk)), r = new Rng(hash(Math.round(sim.playTime), 67));
    if (r.chance(home ? 0.6 : 0.05 + risk * 0.14)) { this.stop(); this.begin(home ? 'hostile' : this.pick(r.seed(), c.rank), 1); this.quietUntil = sim.playTime + 480; }
  }
  private stop() { const { sim } = this.c; if (sim.state.id === 'orbit') sim.setState(new CruiseState(true)); sim.speed = Math.min(sim.speed, 1); }
  private pick(seed: number, rank: number): Foe {
    const { c } = this, y = c.sim.system, far = !!y && (y.gal > 0 || fromSun(y.pos) > 1000 || !!y.byKey.get('m0')), S = COMBAT.shares, hostile = UNIONS.some((u) => c.hostile(u));
    return new Rng(hash(seed, 71)).weighted<Foe>([['pirates', S.pirates], ['ai', S.ai], ['hostile', hostile ? S.hostile : 0], ['aliens', far && rank >= COMBAT.alienRank ? S.aliens : 0]]);
  }

  // ---- The player's weapons ----
  /** Locks what is nearest to the middle of the view, or the next one. */
  aim(look: Quat, next = false): boolean {
    const f = qFwd(look), l = this.foes.filter((u) => len(u.p) < 60).sort((a, b) => angleBetween(a.p, f) - angleBetween(b.p, f)); if (!l.length) { this.lock = null; return false; }
    const i = l.findIndex((u) => u.id === this.lock); this.lock = (next && i >= 0 ? [...l].sort((a, b) => a.id - b.id)[([...l].sort((a, b) => a.id - b.id).findIndex((u) => u.id === this.lock) + 1) % l.length] : l[0]).id; this.aiming = 0; this.onEvent('lock'); return true;
  }
  choose(w: Weapon) { if (this.weapon !== w) { this.weapon = w; this.aiming = 0; } }
  fire(look: Quat): boolean {
    const { c } = this, W = COMBAT.weapons, w = this.weapon, gain = c.traits.perk; if (!this.armed || !this.on || this.fired > 0) return false; const f = qFwd(look), t = this.target;
    if (w === 'laser') {
      if (this.energy < W.laser.energy) { this.fired = 0.4; this.onEvent('empty'); return false; } this.energy -= W.laser.energy; this.fired = W.laser.every; let best: Unit | null = null, off = Infinity;
      // The guns follow the look; the onboard computer corrects them by a couple of degrees.
      for (const u of this.foes) { const d = len(u.p), a = angleBetween(u.p, f); if (d < W.laser.range && a < Math.max(u.id === this.lock ? 0.075 : 0.045, (u.size * 0.7) / d) && a < off) { best = u; off = a; } }
      const to = best ? best.p : mul(f, W.laser.range); this.flashes.push({ kind: 'bolt', side: 'player', from: qRot(c.sim.q, [(this.n++ % 2 ? 1 : -1) * 0.018, -0.002, -0.02]), to: [...to], age: 0 }); if (best) this.strike(best, W.laser.harm * gain, true); this.onEvent('laser'); return true;
    }
    const i = w === 'missile' ? 0 : 1, x = W[w]; if (!t || c.ship.ammo[i] <= 0 || this.aiming < 1) { this.fired = 0.4; this.onEvent('empty'); return false; } c.ship.ammo[i]--; this.fired = x.every;
    this.shots.push({ kind: w, by: 'player', p: mul(f, 0.05), v: add(c.sim.velocity(), mul(f, x.speed)), from: [0, 0, 0], age: 0, life: x.range / x.speed, harm: x.harm * gain, prey: t.id, trail: [] }); this.onEvent(w); return true;
  }
  private strike(u: Unit, harm: number, mine: boolean) {
    const s = Math.min(u.shield, harm); u.shield -= s; u.hull -= harm - s; u.hit = 1; if (u.mood === 'attack' && this.r.chance(0.12)) { u.mood = 'evade'; u.wait = this.r.range(1.5, 3); u.aside = this.r.dir(); } if (u.hull > 0) return;
    this.units = this.units.filter((x) => x !== u); if (this.lock === u.id) { this.lock = null; } this.flashes.push({ kind: 'burst', side: u.side, p: [...u.p], r: u.size * (u.kind === 'base' ? 3 : 5), age: 0, seed: u.seed }); this.onEvent('explosion', len(u.p));
    if (u.side !== 'civil') this.spoils(u, mine); else if (u.kind === 'hauler' && this.quest) { this.quest.spoiled = Math.min(0.75, this.quest.spoiled + 0.25); this.haul.put('capsule', u.p, { until: this.c.sim.playTime + TROPHY.time }); }
  }
  /** What is left of a beaten enemy. All trophies of a fight are worth less than a third of its reward. */
  private spoils(u: Unit, mine: boolean) {
    const { c } = this, most = 0.3 * (this.quest?.pay ?? 700), pool: Record<Foe, Good[]> = { pirates: ['metals', 'food', 'medicine', 'metals'], ai: ['equipment', 'electronics'], hostile: ['equipment', 'ammo'], aliens: ['samples'] }, good = this.r.pick(pool[this.side]), from: Union | null = this.side === 'hostile' ? this.quest?.against ?? UNIONS.find((x) => c.hostile(x)) ?? null : null;
    if (!mine && this.r.chance(0.5)) return; for (let i = 0; i < (u.kind === 'interceptor' ? 1 : u.kind === 'base' ? 4 : 2); i++) { const paid = this.value + PRICE[good] <= most; if (paid) this.value += PRICE[good]; this.haul.put(paid ? 'crate' : 'scrap', add(u.p, mul(this.r.dir(), u.size * 1.5)), { good: paid ? good : 'metals', n: paid ? 1 : 0, from, until: c.sim.playTime + TROPHY.time }); if (!paid) break; }
  }

  // ---- Every step ----
  step(dt: number, look: Quat) {
    this.flashes = this.flashes.filter((f) => f.kind !== 'beam' && f.kind !== 'trail' && (f.age += dt / (f.kind === 'bolt' ? 0.12 : 1.6)) < 1); if (!this.on) return;
    const { c } = this, { sim } = c, V = sim.velocity(), W = COMBAT.weapons; for (const f of this.flashes) if (f.kind === 'burst') f.p = sub(f.p, mul(V, dt));
    if (sim.state.id === 'warp' || sim.state.id === 'tunnel' || sim.state.id === 'dock') { this.escape(); return; } this.fired -= dt; this.energy = Math.min(1, this.energy + W.laser.recover * dt);
    const t = this.target, seen = t && angleBetween(t.p, qFwd(look)) < 0.32 && len(t.p) < W[this.weapon === 'torpedo' ? 'torpedo' : 'missile'].range; this.aiming = clamp(this.aiming + (seen ? dt / (this.weapon === 'torpedo' ? 2 : 1) : -dt * 2));
    // Only a few of them attack the player at the same time, the rest wait for their turn.
    this.turn = new Set(this.foes.filter((u) => u.prey === null).sort((a, b) => len(a.p) - len(b.p)).slice(0, COMBAT.atOnce + (this.rank > 3 ? 1 : 0)).map((u) => u.id));
    for (const u of this.units) this.move(u, dt, V); this.fly(dt, V);
    // A station and a convoy hold out only for so long.
    if (this.quest?.kind === 'defense') { this.guarded = Math.max(0, this.guarded - dt * 0.0016 * this.foes.length); if (!this.guarded) { this.lose(); return; } } if (this.quest?.kind === 'escort') { this.guarded = this.convoy.reduce((s, u) => s + (u.hull + u.shield) / (u.full.hull + u.full.shield), 0) / 3; if (!this.convoy.length) { this.lose(); return; } }
    if (!this.foes.length) { this.pause -= dt; if (this.waves > 0) { if (this.pause <= 0) { this.spawn(); this.pause = 3; } } else if (this.pause <= 0) this.win(); } else if (this.waves > 0 && this.foes.length <= 1 && this.wave > 0) { this.pause -= dt * 0.5; if (this.pause <= 0) { this.spawn(); this.pause = 3; } } else if (this.waves > 0 && !this.wave) { this.pause -= dt; if (this.pause <= 0) { this.spawn(); this.pause = 3; } }
    this.away = this.foes.length && this.nearest() > COMBAT.arena ? this.away + dt : 0; if (this.away > 3) this.escape();
  }
  private move(u: Unit, dt: number, V: V3) {
    const E = u.kind === 'hauler' ? null : COMBAT.enemies[u.kind], prey = this.preyOf(u), rel = prey ? sub(prey.p, u.p) : [0, 0, 0] as V3, d = Math.max(len(rel), 1e-6); u.hit = Math.max(0, u.hit - dt * 3); u.wait -= dt; u.cool -= dt;
    if (E && E.speed) {
      const f = qFwd(u.q); let want: V3 = norm(rel), pace = 1;
      if (u.mood !== 'retreat' && u.kind === 'interceptor' && u.side !== 'civil' && u.hull < u.full.hull * 0.3 && u.wait < 0 && this.r.chance(dt * 0.35)) { const big = this.foes.find((x) => x.kind === 'heavy' || x.kind === 'base'); u.mood = big ? 'cover' : 'retreat'; u.wait = 6; }
      if (u.mood === 'attack') { const near = u.kind === 'heavy' ? 1.4 : 0.55; if (d < near) { u.mood = 'evade'; u.wait = this.r.range(1.6, 3.2); u.aside = norm(add(this.r.dir(), mul(norm(rel), -0.4))); } else want = norm(add(rel, mul(u.aside, Math.min(0.5, d * 0.12)))); }
      else if (u.mood === 'evade') { want = norm(add(u.aside, mul(norm(rel), -0.35))); pace = 1.15; if (u.wait <= 0) u.mood = 'attack'; }
      else if (u.mood === 'cover') { const big = this.foes.find((x) => x.kind === 'heavy' || x.kind === 'base'); if (!big || u.wait <= 0) u.mood = 'attack'; else want = norm(sub(add(big.p, mul(u.aside, 0.5)), u.p)); u.shield = Math.min(u.full.shield, u.shield + dt * 3); }
      else if (u.mood === 'retreat') { want = norm(mul(rel, -1)); pace = 1.3; if (d > 30) { this.units = this.units.filter((x) => x !== u); return; } }
      // Nobody flies through another ship.
      for (const o of this.units) if (o !== u) { const e = sub(u.p, o.p), k = len(e), keep = (u.size + o.size) * 1.6; if (k < keep) want = norm(add(want, mul(norm(e, [0, 1, 0]), 1.5 * (1 - k / keep)))); }
      u.q = qTurnToward(u.q, want, E.turn * dt); const speed = E.speed * pace * (this.side === 'aliens' && u.side === 'aliens' ? 1.15 : 1), v = mul(f, speed * (0.55 + 0.45 * smooth(-0.2, 0.9, dot(f, want)))); u.v = mad(u.v, sub(v, u.v), 1 - Math.exp(-2.2 * dt)); u.power = pace > 1 ? 1 : 0.75;
      if (u.side === 'ai' && u.kind !== 'node') { const node = this.units.find((x) => x.kind === 'node'); if (node) u.shield = Math.min(u.full.shield, u.shield + dt * 4); }
    } else if (E) u.q = qTurnToward(u.q, norm(rel), 0.6 * dt);
    u.p = add(u.p, mul(sub(u.v, V), dt)); if (!E || !prey || u.cool > 0 || d > COMBAT.reach || u.mood === 'retreat' || u.mood === 'cover' || (prey.id === null && !this.turn.has(u.id))) return;
    const aim = add(rel, mul(sub(prey.v, u.v), d / SHOT)), off = angleBetween(qFwd(u.q), aim); if (off > (E.speed ? 0.22 : 1.2)) return; u.cool = E.every * this.r.range(0.8, 1.6);
    const spread = 0.03 + (this.c.s.difficulty === 'easy' ? 0.02 : 0), dir = norm(add(norm(aim), mul(this.r.dir(), spread))), harm = E.harm * (u.side === 'aliens' ? 1.3 : 1) * (this.c.s.difficulty === 'easy' && u.side !== 'civil' ? COMBAT.easy : 1) * (1 + this.rank * COMBAT.growth);
    this.shots.push({ kind: 'bolt', by: u.side, p: [...u.p], v: add(u.v, mul(dir, SHOT)), from: [...u.p], age: 0, life: (COMBAT.reach * 1.4) / SHOT, harm, prey: prey.id, trail: [] }); this.onEvent('enemyShot', len(u.p));
  }
  private preyOf(u: Unit): { id: number | null; p: V3; v: V3 } | null {
    if (u.kind === 'hauler') return null; if (u.side === 'civil') { const t = this.foes.sort((a, b) => len(sub(a.p, u.p)) - len(sub(b.p, u.p)))[0]; return t ? { id: t.id, p: t.p, v: t.v } : null; }
    const x = u.prey ? this.units.find((y) => y.id === u.prey) : null; return x ? { id: x.id, p: x.p, v: x.v } : { id: null, p: [0, 0, 0], v: this.c.sim.velocity() };
  }
  private fly(dt: number, V: V3) {
    const left: Shot[] = [];
    for (const s of this.shots) {
      s.age += dt; const prey = s.prey ? this.units.find((u) => u.id === s.prey) : null;
      if (s.kind !== 'bolt') { const W = COMBAT.weapons[s.kind], rel = prey ? sub(prey.p, s.p) : null; if (rel) { const w = norm(sub(s.v, V)), want = norm(add(rel, mul(sub(prey!.v, V), len(rel) / W.speed * 0.7))), a = angleBetween(w, want), k = Math.min(1, (W.turn * dt) / Math.max(a, 1e-6)); s.v = add(V, mul(norm(mad(w, sub(want, w), k)), Math.min(W.speed * 1.6, len(sub(s.v, V)) + W.speed * dt))); } s.trail.unshift([...s.p]); if (s.trail.length > 14) s.trail.pop(); s.trail = s.trail.map((x) => sub(x, mul(V, dt))); }
      const step = mul(sub(s.v, V), dt), before = s.p; s.p = add(s.p, step); const L2 = dot(step, step), hits = (c: V3, r: number, move: V3 = [0, 0, 0]) => { const e = sub(before, c), st = sub(step, move), l2 = dot(st, st), u = l2 ? clamp(-dot(e, st) / l2) : 0; return len(mad(e, st, u)) < r; };
      if (s.by === 'player' || s.by === 'civil') { const u = this.foes.find((x) => hits(x.p, Math.max(x.size * 0.7, s.kind === 'bolt' ? 0.08 : 0.12))); if (u) { this.strike(u, s.harm, s.by === 'player'); if (s.kind !== 'bolt') { this.flashes.push({ kind: 'burst', side: 'player', p: [...u.p], r: s.kind === 'torpedo' ? 0.9 : 0.35, age: 0, seed: this.n++ }); this.onEvent('explosion', len(u.p)); if (s.kind === 'torpedo') for (const o of this.foes) if (o !== u && len(sub(o.p, u.p)) < 0.8) this.strike(o, s.harm * 0.4, true); } continue; } }
      else { if (hits([0, 0, 0], 0.045)) { this.struck = norm(before); this.c.hurt(s.harm, 'weapon'); this.flashes.push({ kind: 'burst', side: s.by, p: mul(norm(before), 0.04), r: 0.05, age: 0.3, seed: this.n++ }); if (!this.on) return; continue; } const ally = this.units.find((x) => x.side === 'civil' && hits(x.p, x.size * 0.6)); if (ally) { this.strike(ally, s.harm * 0.55, false); continue; } }
      if (s.age < s.life && L2 >= 0) left.push(s);
    }
    this.shots = left;
  }
  /** Everything that shines: shots in flight, trails, blasts. */
  lights(): Flash[] { return [...this.flashes, ...this.shots.map((s): Flash => (s.kind === 'bolt' ? { kind: 'bolt', side: s.by, from: mad(s.p, norm(s.v), -0.16), to: [...s.p], age: 0 } : { kind: 'trail', points: [s.p, ...s.trail], width: s.kind === 'torpedo' ? 0.02 : 0.012, power: 1, side: s.by }))]; }
  /** Missiles and torpedoes as bodies. */
  rounds(): { kind: CraftKind; p: V3; q: Quat; id: string }[] { return this.shots.filter((s) => s.kind !== 'bolt').map((s, i) => ({ kind: s.kind as CraftKind, p: s.p, q: qLook(norm(sub(s.v, this.c.sim.velocity()), [0, 0, -1]), [0, 1, 0]), id: `r${i}` })); }

  // ---- How it ends ----
  /** The game goes elsewhere: a load, another mode, a tunnel. */
  stopAll() { this.end(); this.flashes = []; }
  private end() { this.on = false; this.c.fighting = false; this.units = []; this.shots = []; this.lock = null; this.quest = null; this.waves = 0; }
  private win() { const q = this.quest; this.end(); this.c.s.met++; if (this.armed || !q) this.c.s.done.fights = (this.c.s.done.fights ?? 0) + (q ? 0 : 1); this.onEvent('won'); if (q) { this.quests.finish(q); } else { this.c.pay(120 + this.c.rank * 60, 'bounty'); this.c.trust(5); } }
  private lose() { const q = this.quest; this.end(); this.onEvent('lost'); if (q) this.quests.fail(q); }
  private escape() { this.quietUntil = this.c.sim.playTime + 20; this.end(); this.onEvent('escaped'); }
}
const SHOT = 6;
