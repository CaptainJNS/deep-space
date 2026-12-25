import { add, dot, len, mad, mul, norm, qConj, qFwd, qLook, qMul, type V3 } from '../core/math';
import { hash } from '../core/rng';
import { Sim } from '../flight/sim';
import { CruiseState, TunnelState } from '../flight/states';
import { relKm } from '../space/frames';
import type { Body } from '../universe/types';
import { JUMP } from './balance';
import type { Career } from './career';
import { portId } from './colony';
import type { Quests } from './quests';

export type JumpRefusal = 'near' | 'fuel' | 'wait' | 'fight' | 'state';
const KEY = 'j0', RADIUS = 1.1, AHEAD = 5;

/** The wormhole that the Streamlined opens in front of itself. */
export class Jump {
  to: string | null = null; /** Seconds since it was opened. */ time = 0; private body: Body | null = null; private inSpace = false;
  constructor(private c: Career, private quests: Quests) { c.rooms.push(() => (this.body ? this.away() + RADIUS : Infinity)); c.onTow.push(() => this.close()); }
  get able() { return this.c.ship.type === 'streamlined'; }
  /** Seconds until the next one may be opened. */
  get wait() { return Math.max(0, this.c.s.jump - this.c.sim.playTime); }
  refusal(): JumpRefusal | null {
    const { c } = this, { sim } = c; if (c.fighting) return 'fight'; if (sim.state.id !== 'cruise' && sim.state.id !== 'orbit') return 'state'; if (this.wait > 0 || this.to) return 'wait'; if (c.ship.fuel < JUMP.fuel) return 'fuel';
    return sim.contacts.some((x) => x.d < (x.body.port ? x.body.radius * 4 : x.body.radius * JUMP.room)) ? 'near' : null;
  }
  /** Places it can lead to: quests first, then colonies, then what has been visited. */
  places(): { id: string; from: 'quest' | 'colony' | 'visited' }[] {
    const { c } = this, out = new Map<string, 'quest' | 'colony' | 'visited'>(); for (const q of c.s.quests) out.set(this.quests.goal(q), 'quest'); for (const x of c.living()) if (x.id !== c.sim.loc.sys && c.welcome(x) && !out.has(portId(x.id))) out.set(portId(x.id), 'colony');
    for (const id of [...c.sim.visited.keys()].reverse()) { if (out.size > 90) break; if (!out.has(id) && /#(\d+|m0|c0)$/.test(id) && c.sim.cat.lookup(id)) out.set(id, 'visited'); } return [...out].map(([id, from]) => ({ id, from }));
  }
  open(to: string): JumpRefusal | null {
    const { c } = this, { sim } = c, no = this.refusal(); if (no) return no; const o = sim.cat.resolve(to); if (!o?.sys) return 'state';
    if (sim.state.id === 'orbit') sim.setState(new CruiseState()); c.burn(JUMP.fuel); c.s.jump = sim.playTime + JUMP.recharge / c.traits.perk; this.to = to; this.time = 0; sim.speed = Math.min(sim.speed, 2.5); this.inSpace = !sim.loc.sys; this.body = null;
    if (sim.loc.sys) {
      const sys = sim.loc.sys, host = sim.loc.body, p = add(sim.loc.p, mul(qFwd(sim.q), AHEAD + RADIUS)), id = `${sys}#${KEY}`;
      this.body = { id, key: KEY, type: 'wormhole', name: '@type.wormhole', parent: null, radius: RADIUS, boundary: 0, clearance: 0, arrive: RADIUS * 4, mode: 'free', hidden: false, orbit: null, axis: [0, 0, 0, 1], spin: 0, seed: hash(Math.round(sim.playTime), 5), over: true, move: (_t, _own, at) => add(host ? at(host) : [0, 0, 0], p) };
      sim.cat.opened.set(id, to); c.mouth = { sys, body: this.body }; sim.cat.system(sys);
    }
    return null;
  }
  close() { if (this.to) { this.c.sim.cat.opened.clear(); this.c.mouth = null; if (this.c.sim.loc.sys) this.c.sim.cat.system(this.c.sim.loc.sys); } this.to = null; this.body = null; }
  /** Way to the middle of the mouth. */
  rel(): V3 { const { sim } = this.c; return relKm(sim.cat, sim.loc, { gal: sim.loc.gal, sys: sim.loc.sys, body: KEY, p: [0, 0, 0] }, sim.t); }
  private away() { return this.c.sim.system?.byKey.has(KEY) ? len(this.rel()) : Infinity; }
  step(dt: number) {
    if (!this.to) return; const { sim } = this.c; if (sim.state.id === 'tunnel') return; this.time += dt;
    if (this.inSpace) { if (this.time > JUMP.charge * 2) this.enter(); return; } if (this.time > JUMP.hold || !this.body) { this.close(); this.c.events.emit('note', { key: 'col.jumpGone', cue: 'notice' }); return; }
    // The path of this step is checked, not only its end.
    const r = this.rel(), v = mul(sim.velocity(), dt), L2 = dot(v, v), u = L2 ? Math.max(-1, Math.min(0, dot(r, v) / L2)) : 0; if (this.time > JUMP.charge * 0.5 && len(mad(r, v, -u)) < RADIUS * 0.9) this.enter();
  }
  private enter() {
    const { sim } = this.c, to = this.to!, o = sim.cat.resolve(to); if (!o?.sys) { this.close(); return; } const far = new Sim(sim.cat, false); far.t = sim.t; const loc = sim.cat.locOf(o), at = new Sim(sim.cat, false); at.t = sim.t; at.loc = { ...loc, p: [0, 0, 0] };
    const sun = at.relToFrame('0'), out = norm(add(norm(sun, [1, 0, 0]), [0.35, 0.3, -0.2])), away = o.body?.star || !o.body ? o.arrive * 1.15 : o.arrive * 1.3, p = mul(out, away), q = qLook(mul(out, -1), [0, 1, 0]); far.place({ ...at.loc, p }, q); far.speed = 0;
    const turn = qMul(q, qConj(sim.q)), from = `${sim.loc.sys ?? '0/c'}#${KEY}`; sim.q = [...q]; sim.dir = sim.fwd; sim.lateral = 0; const speed = Math.min(o.arrive * 0.05, 2000);
    sim.setState(new TunnelState(from, to, far, (s) => { this.close(); s.place({ ...at.loc, p }, q); s.speed = speed; s.suppressWormholes(4); s.setState(new CruiseState(true)); s.events.emit('arrived', { id: to }); s.events.emit('tunnelEnd', { from, to }); })); sim.events.emit('tunnel', { from, to, turn });
  }
}
