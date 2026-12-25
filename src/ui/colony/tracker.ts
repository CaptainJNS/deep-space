import { portId } from '../../career/colony';
import type { Quest, QuestKind } from '../../career/state';
import { MAP_H, MAP_W } from '../../career/survey';
import type { Game } from '../../game';
import { h, setText, show } from '../dom';
import { questIcon } from './icons';
import { clock, cr, k, questTitle, stepsOf, type Step } from './words';

/** The list of steps of a quest with their boxes. Also stands at stations, before and after the work. */
export const stepList = (list: Step[]) => h('ol', { class: 'steps' }, ...list.map((s) => h('li', { class: s.state }, h('i', { attr: { 'aria-hidden': 'true' } }), h('span', { text: s.text }), s.part !== undefined && s.state !== 'done' && s.part > 0 ? h('b', { text: `${Math.floor(s.part * 100)}%` }) : null)));

/** What is being done now: the quest, its steps, the clock and the map of the surface under the ship. */
export class Tracker {
  readonly root = h('div', { class: 'track off' });
  private sign = h('i', { class: 'of' }); private kind = ''; private title = h('b'); private time = h('span', { class: 'time' }); private steps = h('div'); private pay = h('small'); private rest = h('div', { class: 'rest' });
  private map = h('canvas', { attr: { width: String(MAP_W), height: String(MAP_H), 'aria-hidden': 'true' } }); private mapBox = h('div', { class: 'surface off' }, this.map); private bar = h('i'); private barBox = h('div', { class: 'load off' }, this.bar); private drawn = -1; private seen = '';
  private last = 0; private others = ''; private ended: { kind: QuestKind; title: string; list: Step[]; note: string; until: number; bad: boolean } | null = null;
  constructor(private g: Game) { this.root.append(h('div', { class: 'head' }, this.sign, this.title, this.time), this.steps, this.mapBox, this.barBox, this.pay, this.rest); }
  /** The quest that is followed: the one under way, or the one the target belongs to, or the one that was followed before. */
  private pick(): Quest | null {
    const { x, career: c } = this.g.colony, l = c.s.quests, t = this.g.sim.target;
    return x.quests.scanning ?? x.fight.quest ?? l.find((q) => q.id === this.last && x.quests.goal(q) === t) ?? l.find((q) => x.quests.goal(q) === t) ?? l.find((q) => portId(q.to) === t) ?? l.find((q) => q.id === this.last) ?? [...l].sort((a, b) => a.due - b.due)[0] ?? null;
  }
  /** The quest is over: for a while all of it stands there, ticked off. */
  end(q: Quest, note: string, bad = false) { this.ended = { kind: q.kind, title: questTitle(this.g, q), list: stepsOf(this.g, q).map((s) => ({ ...s, state: bad && s.state !== 'done' ? 'todo' : 'done' })), note, until: this.g.sim.playTime + 9, bad }; }
  update(free: boolean) {
    const { g } = this, { x, career: c } = g.colony, now = g.sim.playTime; if (this.ended && now > this.ended.until) this.ended = null;
    const e = this.ended, q = e ? null : this.pick(); show(this.root, free && (!!e || !!q)); if (!free || (!e && !q)) return; this.root.classList.toggle('over', !!e && !e.bad); this.root.classList.toggle('lost', !!e?.bad);
    const list = e ? e.list : stepsOf(g, q!), sig = `${e ? 'e' : q!.id}:${JSON.stringify(list)}`; if (sig !== this.seen) { this.seen = sig; this.steps.replaceChildren(stepList(list)); }
    const kind = e ? e.kind : q!.kind; if (kind !== this.kind) { this.kind = kind; this.sign.replaceChildren(questIcon(kind)); }
    if (q) this.last = q.id; setText(this.title, e ? e.title : questTitle(g, q!)); setText(this.pay, e ? e.note : k('q.track', { sum: cr(x.quests.worth(q!)) }));
    const left = q ? q.due - now : 0; setText(this.time, !q ? '' : left > 0 ? clock(left) : k('hud.late')); this.time.classList.toggle('bad', !!q && left < 60);
    const m = x.quests.mapOf(), part = m ? m.done : x.antenna.scan; show(this.barBox, part > 0); this.bar.style.setProperty('--v', String(part)); show(this.mapBox, !!m && m.body.key !== 'm0'); if (m) this.paint(m);
    const more = q ? c.s.quests.filter((y) => y !== q) : [], ids = more.map((y) => `${y.id}:${questTitle(g, y)}`).join(); show(this.rest, more.length > 0);
    if (ids !== this.others) { this.others = ids; this.rest.replaceChildren(...more.map((y) => h('div', {}, questIcon(y.kind), h('span')))); }
    more.forEach((y, i) => setText(this.rest.children[i].lastElementChild!, `${questTitle(g, y)} · ${y.due > now ? clock(y.due - now) : k('hud.late')}`));
  }
  /** The surface laid out flat: what has been seen, the place under the ship, and the find. */
  private paint(m: NonNullable<ReturnType<Game['colony']['x']['quests']['mapOf']>>) {
    const ctx = this.map.getContext('2d'); if (!ctx) return; const tick = Math.floor(this.g.sim.playTime * 8); if (tick === this.drawn) return; this.drawn = tick;
    const p = ctx.createImageData(MAP_W, MAP_H); for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) { const i = (y * MAP_W + x) * 4, on = m.seen[(MAP_H - 1 - y) * MAP_W + x] > 0, net = x % 8 === 0 || y % 8 === 0; p.data[i] = on ? 120 : 243; p.data[i + 1] = on ? 214 : 236; p.data[i + 2] = on ? 176 : 223; p.data[i + 3] = on ? (net ? 190 : 120) : net ? 34 : 14; }
    ctx.putImageData(p, 0, 0); const dot = (d: readonly number[], r: number, col: string) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc((Math.atan2(d[0], d[2]) / (2 * Math.PI) + 0.5) * MAP_W, (0.5 - Math.asin(d[1]) / Math.PI) * MAP_H, r, 0, 7); ctx.fill(); };
    if (m.find && m.spotted) dot(m.find, 2.4, '#ff9d4a'); dot(m.at, 2, '#fff');
  }
}
