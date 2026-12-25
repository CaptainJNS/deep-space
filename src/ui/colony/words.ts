import { ATTITUDE, type Union } from '../../career/balance';
import { portId, type Colony } from '../../career/colony';
import { TEXTS, type Offer, type Refusal } from '../../career/quests';
import type { News, Quest } from '../../career/state';
import type { Game } from '../../game';
import { fmtTime, label, num, objName, t, typeLabel, type Key } from '../../i18n/i18n';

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
export function questNow(g: Game, q: Quest): string {
  const name = placeOf(g, q.target), to = colonyName(g, q.to);
  if (q.kind === 'module' && q.step === 0) return k('q.placed', { a: q.count, b: q.units });
  if (q.step === 0 && q.target && q.kind !== 'defense') return k('q.go', { to: name });
  return k(['parcel', 'medicine', 'cargo', 'vip', 'passenger', 'module', 'tow', 'peace'].includes(q.kind) ? 'q.deliver' : 'q.report', { to });
}
export const timeLeft = (g: Game, q: Quest) => { const s = q.due - g.sim.playTime; return s > 0 ? k('q.left', { t: fmtTime(s) }) : k('q.lateNow'); };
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
