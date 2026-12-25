import { GROWTH, JUMP, RANKS } from '../../career/balance';
import { billOf } from '../../career/economy';

import type { Game } from '../../game';
import { fmtDist, fmtTime, num, objName } from '../../i18n/i18n';
import { len } from '../../core/math';
import { btn, h } from '../dom';
import { nameField, questCard, unionRows } from './station';
import { colonyLine, colonyName, cr, k, placeLine } from './words';

/** Where the wormhole of the Streamlined shall lead. */
export class JumpPanel {
  private only: 'quest' | 'colony' | 'visited' = 'colony'; private find = '';
  constructor(private g: Game) {}
  render(): HTMLElement {
    const { g } = this, { x, career: c } = g.colony, all = x.jump.places(), box = h('div'); if (!all.some((p) => p.from === this.only)) this.only = all[0]?.from ?? 'colony';
    const fill = () => {
      const f = this.find.trim().toLowerCase(), rows = all.filter((p) => p.from === this.only).map((p) => { const o = g.sim.cat.lookup(p.id); return o ? { id: p.id, d: len(g.sim.relTo(o)), ...placeLine(g, p.id) } : null; }).filter((y) => !!y && (!f || `${y.name} ${y.about}`.toLowerCase().includes(f))).map((y) => y!).sort((a, b) => a.d - b.d).slice(0, 60);
      box.replaceChildren(...(rows.length ? rows.map((y) => h('div', { class: 'opt' }, h('div', {}, h('b', { text: y.name }), h('small', { text: `${y.about} · ${fmtDist(y.d)}` })), btn(k('jump.go'), () => g.colony.open(y.id), 'small main'))) : [h('p', { text: k('jump.none') })]));
    };
    const search = h('input', { attr: { type: 'text', maxlength: '40', placeholder: k('map.find'), 'aria-label': k('map.find') } }); search.value = this.find; search.addEventListener('input', () => { this.find = search.value; fill(); }); fill();
    return h('div', { class: 'side', attr: { 'data-scroll': '', role: 'dialog', 'aria-label': k('jump.title') } }, h('header', {}, h('h2', { text: k('jump.title') }), btn(k('close'), () => g.closeOverlay(), 'small')), h('p', { text: k('jump.about', { n: JUMP.fuel, t: fmtTime(JUMP.recharge / c.traits.perk) }) }),
      h('div', { class: 'chips tabs' }, ...(['quest', 'colony', 'visited'] as const).filter((i) => all.some((p) => p.from === i)).map((i) => h('button', { class: 'chip', text: k(`jump.${i}`), attr: { type: 'button', 'aria-pressed': String(i === this.only) }, on: { click: () => { this.only = i; g.ui.refreshPanels(); } } }))), h('div', { class: 'row' }, search), box);
  }
}

/** The price of being towed, before the rescuers come. */
export function rescuePanel(g: Game): HTMLElement {
  const { career: c } = g.colony, at = c.haven(), bill = billOf({ credits: c.s.credits, debt: c.s.debt, wreck: c.s.wreck });
  return h('div', { class: 'veil menu' }, h('div', { class: 'dialog', attr: { role: 'dialog', 'aria-label': k('rs.title') } }, h('h2', { text: k('rs.title') }), h('p', { text: k(bill.sum ? 'rs.about' : 'rs.free', { name: objName(at.name), sum: cr(bill.sum) }) }),
    h('div', { class: 'line' }, btn(k('rs.call'), () => g.colony.call(), 'main'), btn(k('cancel'), () => g.closeOverlay()))));
}

/** Pages of the journal that only Colonization has. */
export class ColonyJournal {
  private sure = new Set<number>(); private renaming = '';
  constructor(private g: Game) {}
  quests(): HTMLElement {
    const { g } = this, { career: c } = g.colony, { s } = c, r = c.rank, done = Object.entries(s.done).reduce((n, [i, v]) => (['fights', 'towed', 'founded', 'wrecked', 'docked'].includes(i) ? n : n + (v ?? 0)), 0);
    return h('div', {}, h('div', { class: 'job' }, h('b', { text: k('jr.pilot', { rank: k(`rank.${r}`), n: num(Math.round(s.reputation)) }) }), r < 5 && h('small', { text: k('jr.next', { n: num(Math.ceil(RANKS.at[r + 1] - s.reputation)), rank: k(`rank.${r + 1}`) }) }), h('small', { text: k('jr.done', { n: num(done), sum: cr(s.earned), trade: cr(s.traded) }) }), s.debt + s.wreck > 0 && h('small', { class: 'bad', text: k('sv.debt', { sum: cr(s.debt + s.wreck) }) })),
      s.loan && h('div', { class: 'job' }, h('b', { text: k('jr.loan', { ship: k(`ship.${s.loan.ship.type}`) }) }), h('p', { text: s.loan.quest ? k('sv.loanQuest', { name: colonyName(g, s.loan.home) }) : k('sv.loanBack', { name: colonyName(g, s.loan.home), t: fmtTime(Math.max(0, s.loan.due - g.sim.playTime)) }) })),
      ...(s.quests.length ? s.quests.map((q) => questCard(g, q, this.sure)) : [h('p', { text: k('q.none') })]), h('h3', { text: k('cl.unions') }), ...unionRows(g));
  }
  colonies(): HTMLElement {
    const { g } = this, { career: c, x } = g.colony, mine = x.settlers.mine(), f = c.s.founding, go = (id: string) => { g.setTarget(c.goto(id)); g.closeOverlay(); };
    return h('div', {}, f && h('div', { class: 'job' }, h('b', { text: k('fd.now', { name: f.name, n: f.step + 1 }) }), h('p', { text: k('fd.next', { name: colonyName(g, f.step >= 2 ? f.sys : f.from) }) })), h('h3', { text: k('cl.mine') }),
      ...(mine.length ? mine.map((y) => {
        const n = x.settlers.needs(y), name = nameField(objName(y.name)); return h('div', { class: 'job' }, h('div', { class: 'head' }, h('b', { text: objName(y.name) }), h('small', { text: k('cl.mineAbout', { sum: cr(GROWTH.share[y.level - 1]) }) })), h('small', { text: colonyLine(y) }), h('small', { text: !n ? k('cl.top') : n.stalled ? k('cl.stalled') : k(n.quests && n.lots ? 'cl.needs' : n.quests ? 'cl.needsQuests' : 'cl.needsLots', { quests: n.quests, lots: n.lots }) }),
          this.renaming === y.id ? h('div', { class: 'line' }, name, btn(k('ok'), () => { x.settlers.rename(y, name.value); this.renaming = ''; g.ui.refreshPanels(); }, 'small main')) : h('div', { class: 'line' }, btn(k('map.setTarget'), () => go(y.id), 'small'), btn(k('cl.rename'), () => { this.renaming = y.id; g.ui.refreshPanels(); }, 'small quiet')));
      }) : [h('p', { text: k('cl.noMine', { rank: k('rank.2') }) })]));
  }
}
