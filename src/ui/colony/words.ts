import { ATTITUDE, type Union } from '../../career/balance';
import { portId, type Colony } from '../../career/colony';
import { isFight, isScan, TEXTS, type Offer, type Refusal } from '../../career/quests';
import { len } from '../../core/math';
import { OrbitState } from '../../flight/states';
import type { News, Quest } from '../../career/state';
import type { Game } from '../../game';
import { label, num, objName, t, typeLabel, type Key } from '../../i18n/i18n';

/** How the rules of Colonization are told to the player. The names of colonies may come from the player: they are text, never HTML. */
export const k = (key: string, vars?: Record<string, string | number>) => t(key as Key, vars);
export const cr = (n: number) => k('col.cr', { n: num(Math.round(n)) });
export const m3 = (n: number) => k('col.m3', { n: num(Math.round(n)) });
export const colonyName = (g: Game, id: string) => { const c = g.colony.career.colonies.get(id); return c ? objName(c.name) : '?'; };
const placeOf = (g: Game, id: string | null) => { const o = id ? g.sim.cat.lookup(id) : null; return o ? label(o) : '?'; };
/** Number of things or people a quest is about. */
export const amount = (q: Quest) => (q.kind === 'colonists' ? (q.volume > 700 ? 14 : 8) : q.units || q.seats || 1);
const vars = (g: Game, q: Quest) => ({ from: colonyName(g, q.from), to: colonyName(g, q.to), target: placeOf(g, q.target), n: amount(q) });
export const questTitle = (g: Game, q: Quest) => k(`quest.${q.kind}.name`, vars(g, q));
export const questText = (g: Game, q: Quest) => k(`quest.${q.kind}.${q.text % TEXTS}`, vars(g, q));
export const newsText = (g: Game, n: News, i: number) => k(`${n.key}.${(Math.round(n.at) + i) % 3}`, { colony: colonyName(g, n.colony), other: n.other ? colonyName(g, n.other) : '' });
/** What a quest asks for now. */
/** Minutes and seconds of a deadline, as on a clock. */
export const clock = (s: number) => { const n = Math.max(0, Math.ceil(s)), h = Math.floor(n / 3600), m = Math.floor(n / 60) % 60, two = (x: number) => String(x).padStart(2, '0'); return h ? `${h}:${two(m)}:${two(n % 60)}` : `${m}:${two(n % 60)}`; };
export interface Step { text: string; state: 'done' | 'now' | 'todo'; /** 0..1 */ part?: number }
/** Everything a quest consists of, from the way there to the reward. An offer shows the same list before it is accepted. */
export function stepsOf(g: Game, q: Quest, offer = false): Step[] {
  const { x, career: c } = g.colony, { sim } = g, name = placeOf(g, q.target), to = colonyName(g, q.to), v = { target: name, to, n: amount(q) }, st = sim.state, list: [key: string, done: boolean, part?: number][] = [], o = q.target ? sim.cat.lookup(q.target) : null;
  const near = !offer && !!o && o.sys === sim.loc.sys && len(sim.relTo(o)) < Math.max(o.arrive, o.radius * 4) * 2.2, orbit = !offer && st instanceof OrbitState && st.settled, home = !offer && c.station()?.c.id === q.to && c.canDock;
  if (isScan(q.kind)) { const part = x.quests.scanOf(q), on = q.step > 0 || part > 0; list.push(['go', on || near], [q.kind === 'mega' ? 'seek' : 'orbit', on || (orbit && x.quests.scanning === q)], [`scan.${q.kind}`, q.step > 0, q.step ? 1 : part], ['report', false]); }
  else if (isFight(q.kind)) { const on = !offer && x.fight.on && x.fight.quest === q; list.push([q.kind === 'defense' ? 'goPort' : 'go', on || near], [`win.${q.kind}`, false, on ? (x.fight.wave - 1) / Math.max(1, x.fight.wave + x.fight.waves) : undefined]); }
  else if (q.kind === 'tow') list.push(['go', q.count > 0 || near], ['hook', q.count > 0], ['deliver', false]);
  else if (q.kind === 'colonists') list.push(['load', !offer], ['orbitAt', !!x.haul.dropping()], ['drop', false]);
  else if (q.kind === 'module') list.push(['load', !offer], ['goPort', home || q.count > 0], ['place', false, q.count / Math.max(1, q.units)]);
  else if (q.flight) list.push(['load', !offer], ['goPort', !offer && !!x.haul.courier], ['hand', false]);
  else list.push([q.seats ? 'board' : q.kind === 'peace' ? 'letter' : 'load', !offer], [q.seats ? 'land' : 'deliver', false]);
  const now = offer ? -1 : list.findIndex((y) => !y[1]); return list.map(([key, done, part], i) => ({ text: k(`step.${key}`, v), state: done ? 'done' : i === now ? 'now' : 'todo', part }));
}
/** What a survey has shown. */
export const verdict = (q: Quest) => ({ found: q.count === 2, head: k(`verdict.${q.kind}.${q.count === 2 ? 'yes' : 'no'}`), text: k(`verdict.${q.kind}.${q.count === 2 ? 'yes' : 'no'}.${q.seed % 2}`) });
export const timeLeft = (g: Game, q: Quest) => { const s = q.due - g.sim.playTime; return s > 0 ? k('q.left', { t: clock(s) }) : k('q.lateNow'); };
export const refusalText = (no: Refusal, o: Offer | Quest) => k(`no.${no}`, no === 'rank' ? { rank: k(`rank.${o.rank}`) } : no === 'ship' ? { ship: k(`ship.${o.ship}`) } : no === 'seats' ? { n: o.seats } : no === 'hold' ? { n: m3(o.volume) } : {});
export const moodOf = (n: number) => (n <= ATTITUDE.hostile ? 'hostile' : n < 0 ? 'cold' : n >= ATTITUDE.friend ? 'friend' : 'even');
export const unionName = (u: Union | null) => k(u ? `union.${u}` : 'union.none');
export const colonyLine = (c: Colony) => [k(`level.${c.level}`), k(`kind.${c.kind}`), unionName(c.union)].join(' · ');
/** The stories tell about the first place of a colony: one settled again elsewhere (`born` is set) keeps only its name. */
export const aboutColony = (c: Colony) => (c.mine ? k(`colony.mine.${c.kind}`) : c.born || c.name[0] !== '@' ? '' : k(`colony.about.${c.name.slice(c.name.indexOf('.') + 1)}`));
/** A place a list leads to: its name and what it is. */
export function placeLine(g: Game, id: string): { name: string; about: string } {
  const { cat } = g.sim, o = cat.lookup(id), c = g.colony.career.colony(id.split('#')[0]); if (c && id === portId(c.id)) return { name: objName(c.name), about: colonyLine(c) };
  const star = o?.sys ? cat.lookup(`${o.sys}#0`) : null; return { name: o ? label(o) : '?', about: o ? [typeLabel(o), star && star.id !== o.id ? objName(star.name) : ''].filter(Boolean).join(' · ') : '' };
}
