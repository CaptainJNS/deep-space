import { ATTITUDE, COMBAT, GOODS, GROWTH, HANGAR, REPUTATION, SHIPS, UNIONS, UPGRADES, VOLUME, type Good } from '../../career/balance';
import { offerName, type Colony } from '../../career/colony';
import { isFight, isScan, type Offer } from '../../career/quests';
import { canUpgrade, levelsOf, newShip, SYSTEMS, traits, upgradePrice, type Ship, type SystemId } from '../../career/ships';
import type { Quest } from '../../career/state';
import { len } from '../../core/math';
import type { Game } from '../../game';
import { fmtDist, fmtTime, lang, num, objName, typeLabel } from '../../i18n/i18n';
import { DETAILS, EMBLEMS, MODELS, PATTERNS, PLAIN_LIVERY, SHIP_IDS, type Livery, type RGB, type ShipId, type ShipLook } from '../../ships/look';
import { KM_PER_LY } from '../../space/units';
import { btn, h } from '../dom';
import { GLOWS, PAINTS } from './paints';
import { questIcon } from './icons';
import { stepList } from './tracker';
import { aboutColony, colonyLine, colonyName, cr, k, m3, moodOf, newsText, questText, questTitle, refusalText, stepsOf, timeLeft, unionName, verdict } from './words';

type Tab = 'quests' | 'service' | 'market' | 'hangar' | 'colony';
const TABS: Tab[] = ['quests', 'service', 'market', 'hangar', 'colony'];
/** A thin bar with its numbers. */
export const gauge = (name: string, a: number, b: number, cls = '') => { const i = h('i'); i.style.setProperty('--v', String(Math.max(0, Math.min(1, a / Math.max(b, 1e-6))))); return h('div', { class: `gauge ${cls}` }, h('span', { text: name }), h('div', {}, i), h('b', { text: k('col.of', { a: num(Math.round(a)), b: num(Math.round(b)) }) })); };
const facts = (...l: (readonly [string, string, string?] | false | null)[]) => h('dl', { class: 'facts' }, ...l.filter((x) => !!x).flatMap(([a, b, cls]) => [h('dt', { text: a }), h('dd', { text: b, class: cls ?? '' })]));

/** Price and what is left after it, for every confirmation of a purchase. */
const bill = (g: Game, price: number, back = false) => { const have = g.colony.career.s.credits, left = have + (back ? price : -price); return facts([k(back ? 'sure.back' : 'sure.price'), cr(price)], [k('sure.have'), cr(have)], [k('sure.after'), left < 0 ? k('no.money') : cr(left), left < 0 ? 'bad' : '']); };
/** One of the quests of the player. Shown at stations and in the journal. */
export function questCard(g: Game, q: Quest): HTMLElement {
  const { quests } = g.colony.x, late = quests.isLate(q);
  return h('div', { class: 'job mine' }, h('div', { class: 'head' }, h('b', {}, questIcon(q.kind), questTitle(g, q)), h('span', { class: 'pay', text: cr(quests.worth(q)) })),
    h('small', { class: late ? 'bad' : '', text: [timeLeft(g, q), fmtDist(quests.distance(q) * KM_PER_LY)].join(' · ') }), stepList(stepsOf(g, q)),
    h('div', { class: 'line' }, btn(k('q.lead'), () => { quests.lead(q); g.ui.refreshPanels(); if (g.overlay === 'journal') g.closeOverlay(); }, 'small'),
      btn(k('q.giveUp'), () => g.ui.confirm({ title: k('sure.give'), body: [h('p', {}, questIcon(q.kind), questTitle(g, q)), h('p', { text: k('sure.giveAbout', { n: Math.abs(REPUTATION.given) }) })], yes: k('q.giveUp'), no: k('sure.keep'), go: () => { quests.give(q); g.ui.refreshPanels(); } }), 'small quiet')));
}

/** The window of a station: work, service, trade, ships and the life of the colony. */
export class StationPanel {
  private tab: Tab = 'quests'; private at = ''; private draft: Livery | null = null; /** A model that is tried on, and a ship looked at in a dialog. */ private model: number | null = null; private peek: ShipLook | null = null; private draftFor = -1; private place = 0; private naming: string | null = null; private bar = h('i');
  constructor(private g: Game) {}
  private get x() { return this.g.colony.x; }
  private get c() { return this.g.colony.career; }
  private refresh = () => this.g.ui.refreshPanels();
  /** Every frame. */
  update(asked: boolean) {
    const l = this.x.loading; if (l) this.bar.style.setProperty('--v', String(l.k)); if (!asked) this.peek = null; const { look } = this.c;
    this.g.renderer.showing = this.peek ?? (this.tab === 'hangar' && (this.draft || this.model !== null) ? { ...look, model: this.model ?? look.model, livery: this.draft ?? look.livery } : null);
  }
  render(): HTMLElement {
    const { g, x, c } = this, at = c.colony(x.docked); if (!at) return h('div');
    if (this.at !== at.id) { this.at = at.id; this.tab = 'quests'; this.naming = null; } if (this.draftFor !== c.ship.id) { this.draft = null; this.model = null; this.draftFor = c.ship.id; }
    if (x.loading) return h('div', { class: 'loading', attr: { role: 'button', tabindex: '0' }, on: { click: () => g.colony.skipLoading() } }, h('b', { text: k(x.loading.goods > 0 ? 'st.loadingIn' : 'st.loadingOut') }), h('div', { class: 'load' }, this.bar), h('small', { text: k('st.skip') }));
    const lesson = x.lesson();
    return h('div', { class: 'side station', attr: { 'data-scroll': '', role: 'dialog', 'aria-label': objName(at.name) } },
      h('header', {}, h('div', {}, h('h2', { text: objName(at.name) }), h('small', { text: colonyLine(at) })), h('div', { class: 'wallet' }, h('b', { text: cr(c.s.credits) }), h('small', { text: k(`rank.${c.rank}`) })), btn(k('st.undock'), () => g.colony.leave(), 'main')),
      lesson && h('div', { class: 'lesson in' }, h('b', { text: k('lesson.title') }), h('span', { text: k(lesson) })),
      h('div', { class: 'chips tabs', attr: { role: 'tablist' } }, ...TABS.map((i) => h('button', { class: 'chip', text: k(`st.${i}`), attr: { type: 'button', role: 'tab', 'aria-pressed': String(i === this.tab) }, on: { click: () => { this.tab = i; this.refresh(); } } }))),
      this[this.tab](at));
  }
  private act(sound: 'credits' | 'refuel' | 'repair' | 'clamp' | 'click', f: () => boolean | number) { if (f()) this.g.audio.cue(sound); else { this.g.ui.toast(k('no.money')); this.g.audio.cue('error'); } this.refresh(); }

  /** Asks before money is spent. What is free happens at once. */
  private ask(price: number, title: string, yes: string, body: HTMLElement[], sound: 'credits' | 'clamp', f: () => boolean | number, always = false, back = false) {
    if (!price && !always) { this.act(sound, f); return; } const { g } = this; g.ui.confirm({ title, body: [...body, bill(g, price, back)], yes, no: k('sure.no'), can: back || this.c.s.credits >= price, go: () => this.act(sound, f) });
  }

  // ---- Quests ----
  private quests(at: Colony): HTMLElement {
    const { g, x, c } = this, mine = c.s.quests, offers = x.offers(at);
    return h('div', {}, ...x.finished.map(({ q, sum }) => { const v = isScan(q.kind) && q.count ? verdict(q) : null; return h('div', { class: 'job done' }, h('small', { text: k('col.q.doneHead') }), h('div', { class: 'head' }, h('b', {}, questIcon(q.kind), questTitle(g, q)), h('span', { class: 'pay', text: `+${cr(sum)}` })), stepList(stepsOf(g, q).map((s) => ({ ...s, state: 'done' as const }))), v && h('p', { text: `${v.head}. ${v.text}` })); }),
      ...(mine.length ? [h('h3', { text: k('q.mine') }), ...mine.map((q) => questCard(g, q))] : []),
      h('h3', { text: k('q.offers') }), ...(offers.length ? offers.map((o) => this.offer(o)) : [h('p', { text: k('q.noOffers') })]));
  }
  /** What exactly has to be done, by when and for how much: the last look before a quest is taken. */
  private take(o: Offer, lent: boolean) {
    const { g, x } = this; g.ui.confirm({ title: questTitle(g, o), icon: questIcon(o.kind), yes: k(lent ? 'q.borrow' : 'q.accept'), no: k('sure.no'), go: () => { if (x.accept(o)) g.audio.cue('clamp'); else g.audio.cue('error'); this.refresh(); },
      body: [h('p', { text: k('sure.todo') }), stepList(stepsOf(g, o, true)), facts([k('q.reward'), cr(o.pay)], [k('q.time'), fmtTime(o.limit)], [k('q.fuel'), k('q.fuelAbout', { n: num(Math.ceil(o.fuel)), tank: num(Math.round(this.c.ship.fuel)) }), !lent && o.fuel > this.c.ship.fuel ? 'bad' : ''], o.risk > 0 && [k('q.risk'), k(`q.risk.${Math.min(3, o.risk)}`), o.risk > 1 ? 'bad' : ''])] });
  }
  private offer(o: Offer): HTMLElement {
    const { g, x, c } = this, no = x.quests.refusal(o), lent = o.loan && o.ship !== c.ship.type, away = o.target && (isScan(o.kind) || isFight(o.kind) || o.kind === 'tow') ? g.sim.cat.lookup(o.target) : null, warnFuel = !lent && o.fuel > c.ship.fuel;
    const what = [o.volume ? m3(o.volume) : '', o.units && o.kind !== 'tow' ? k(o.kind === 'module' ? 'q.sections' : 'q.containers', { n: o.units }) : '', o.seats ? k('q.passengers', { n: o.seats }) : ''].filter(Boolean).join(', ');
    const tags = [o.chain && 'chain', o.urgent && 'urgent', o.dangerous && 'dangerous', o.fragile && 'fragile', o.flight && 'flight'].filter((y) => !!y) as string[], star = away?.sys ? g.sim.cat.lookup(`${away.sys}#0`) : null;
    // Within a system light years say nothing.
    const d = away && away.sys === g.sim.loc.sys ? len(g.sim.relTo(away)) : Math.max(o.ly, 0) * KM_PER_LY;
    return h('div', { class: `job ${no ? 'shut' : ''}` }, h('div', { class: 'head' }, h('b', {}, questIcon(o.kind), questTitle(g, o)), h('span', { class: 'pay', text: cr(o.pay) })),
      h('div', { class: 'tags' }, h('span', { class: o.ship && o.ship !== c.ship.type && !lent ? 'bad' : '', text: o.ship ? k(`ship.${o.ship}`) : k('q.any') }), ...tags.map((y) => h('span', { class: y, text: k(`q.tag.${y}`), attr: y === 'fragile' || y === 'dangerous' ? { title: k(`q.${y}About`) } : {} }))),
      h('p', { text: questText(g, o) }),
      facts([k('q.where'), away ? [objName(star && star.id !== away.id ? star.name : away.name), k('q.away', { d: fmtDist(d) })].join(', ') : [colonyName(g, o.to), k('q.away', { d: fmtDist(d) })].join(', ')], [k('q.time'), fmtTime(o.limit)], [k('q.fuel'), k('q.fuelAbout', { n: num(Math.ceil(o.fuel)), tank: num(Math.round(lent ? SHIPS[o.ship!].tank : c.traits.tank)) }), warnFuel ? 'bad' : ''],
        what ? [k('q.cargo'), what] : null, o.risk > 0 ? [k('q.risk'), k(`q.risk.${Math.min(3, o.risk)}`), o.risk > 1 ? 'bad' : ''] : null, o.against ? [k('cl.union'), k('q.against', { union: unionName(o.against) }), 'bad'] : null),
      no ? h('small', { class: 'bad', text: refusalText(no, o) }) : h('div', { class: 'line' }, btn(k(lent ? 'q.borrow' : 'q.accept'), () => this.take(o, lent), 'small main')));
  }

  // ---- Service ----
  private service(at: Colony): HTMLElement {
    const { c, x, g } = this, s = c.ship, tr = c.traits, need = tr.tank - s.fuel, sum = Math.min(c.s.credits, Math.ceil(need * c.fuelPrice())), poor = sum < 1 && need > 0.5, hurt = tr.hull - s.hull, fix = Math.ceil(hurt * c.repairPrice()), full = COMBAT.weapons, w = [full.missile.count, full.torpedo.count];
    const arms = (w[0] - s.ammo[0]) * HANGAR.ammo[0] + (w[1] - s.ammo[1]) * HANGAR.ammo[1], l = c.s.loan, dues = x.fleet.dues();
    return h('div', {}, l && h('div', { class: 'job' }, h('b', { text: k('sv.loan') }), h('p', { text: l.quest ? k('sv.loanQuest', { name: colonyName(g, l.home) }) : l.due > g.sim.playTime ? k('sv.loanBack', { name: colonyName(g, l.home), t: fmtTime(l.due - g.sim.playTime) }) : k('sv.loanLate', { name: colonyName(g, l.home) }) }), l.home === at.id && !l.quest && h('div', { class: 'line' }, btn(dues ? k('sv.returnPay', { sum: cr(dues) }) : k('sv.return'), () => this.act('clamp', () => x.fleet.giveBack(at.id)), 'small main'))),
      h('div', { class: 'job' }, gauge(k('col.fuel'), s.fuel, tr.tank, 'fuel'), h('p', { text: k('sv.fuelAbout', { sum: k('col.cr', { n: num(c.fuelPrice(), 2) }) }) }), h('div', { class: 'line' }, need < 0.5 ? h('small', { text: k('sv.full') }) : poor && s.fuel >= tr.tank * 0.3 ? h('small', { class: 'bad', text: k('no.money') }) : btn(poor ? k('sv.credit') : k('sv.fill', { sum: cr(sum) }), () => this.act('refuel', () => c.refuel()), 'small main'))),
      h('div', { class: 'job' }, gauge(k('col.hull'), s.hull, tr.hull, 'hull'), gauge(k('col.shield'), s.shield, tr.shield, 'shield'), h('p', { text: k('sv.shieldAbout') }), h('div', { class: 'line' }, hurt < 0.5 ? h('small', { text: k('sv.sound') }) : btn(k('sv.repair', { sum: cr(Math.min(fix, Math.max(c.s.credits, 0))) }), () => this.act('repair', () => c.repair()), 'small main'))),
      s.type === 'fighter' && h('div', { class: 'job' }, h('b', { text: k('sv.ammo') }), h('small', { text: k('sv.ammoNow', { a: s.ammo[0], b: w[0], c: s.ammo[1], d: w[1] }) }), arms > 0 && h('div', { class: 'line' }, btn(k('sv.arm', { sum: cr(arms) }), () => this.act('clamp', () => { const was = s.ammo[0] + s.ammo[1]; x.fleet.arm(); return s.ammo[0] + s.ammo[1] > was; }), 'small main'))),
      c.s.debt + c.s.wreck > 0 && h('div', { class: 'job' }, h('b', { class: 'bad', text: k('sv.debt', { sum: cr(c.s.debt + c.s.wreck) }) }), h('p', { text: k('sv.debtAbout') })));
  }

  // ---- Market ----
  private market(at: Colony): HTMLElement {
    const { c, x } = this, rows = x.trade.rows(at).filter((r) => r.have > 0 || r.buy !== null || r.good !== 'data').filter((r) => r.good !== 'data' && (r.have > 0 || r.buy !== null || (r.sell !== null && GOODS.indexOf(r.good) < 6)));
    const deal = (good: Good, n: number) => () => { const done = n > 0 ? x.trade.buy(at, good, n) : x.trade.sell(at, good, -n); if (done) { this.g.audio.cue('credits'); if (Math.abs(done) >= 5) x.load(n > 0 ? 1 : -1, false); } else { this.g.ui.toast(k(n > 0 && c.free() < VOLUME[good] ? 'col.no.hold' : 'no.money')); this.g.audio.cue('error'); } this.refresh(); };
    const mood = (m: number) => (Math.abs(m) < 0.08 ? '' : m < 0 ? ' ▾' : ' ▴');
    return h('div', {}, gauge(k('mk.hold'), c.volume() + c.freight(), c.traits.hold, 'hold'), h('p', { text: k('mk.about') }),
      h('table', { class: 'market' }, h('tr', {}, ...['mk.good', 'mk.have', 'mk.buy', 'mk.sell'].map((i) => h('th', { text: k(i) }))), ...rows.map((r) => {
        const own = c.ship.hold.filter((y) => y.good === r.good), paid = own.reduce((n, y) => n + y.cost * y.n, 0) / Math.max(1, own.reduce((n, y) => n + y.n, 0));
        return h('tr', {}, h('td', {}, h('b', { text: k(`good.${r.good}`) }), h('small', { text: own.some((y) => y.loot) ? k('mk.loot') : r.have && paid ? k('mk.gain', { sum: num(Math.round(paid)) }) : Math.abs(r.mood) < 0.08 ? '' : k(r.mood < 0 ? 'mk.cheap' : 'mk.dear') })), h('td', { text: r.have ? num(r.have) : '–' }),
          h('td', {}, r.buy === null ? h('small', { text: '–' }) : h('div', { class: 'deal' }, h('span', { class: r.mood < -0.08 ? 'good' : '', text: num(Math.round(r.buy)) + mood(r.mood) }), ...[1, 10].map((n) => btn(`+${n}`, deal(r.good, n), 'small')))),
          h('td', {}, r.sell === null ? h('small', { text: r.have ? k('mk.no') : '–' }) : h('div', { class: 'deal' }, h('span', { class: r.mood > 0.08 ? 'good' : '', text: num(Math.round(r.sell)) }), ...(r.have ? [btn('−1', deal(r.good, -1), 'small'), btn(k('mk.all'), deal(r.good, -r.have), 'small')] : [])), r.have > 0 && r.sell === null && btn(k('mk.dump'), () => { x.trade.dump(r.good, r.have); this.refresh(); }, 'small quiet')));
      })), c.s.data > 0 && h('div', { class: 'job' }, h('b', { text: k('good.data') }), h('p', { text: k('mk.dataAbout', { n: c.s.data }) }), h('div', { class: 'line' }, btn(k('mk.data', { sum: cr(x.trade.sellAt(at, { good: 'data', from: null }) ?? 0) }), () => this.act('credits', () => x.trade.sellData(at)), 'small main'))));
  }

  // ---- Hangar ----
  private specs(s: Pick<Ship, 'type' | 'up'>) { const v = traits(s); return [k('spec.speed', { n: num(v.speed, 3) }), k('spec.shield', { n: Math.round(v.shield) }), k('spec.hull', { n: Math.round(v.hull) }), k('spec.tank', { n: Math.round(v.tank) }), k('spec.hold', { n: m3(v.hold) }), k('spec.seats', { n: v.seats })].join(' · '); }
  private hangar(at: Colony): HTMLElement {
    const { c, x, g } = this, s = c.ship; if (at.level < 3) return h('div', {}, h('div', { class: 'job' }, h('b', { text: k(`ship.${s.type}`) }), h('small', { text: this.specs(s) })), h('p', { text: k('hg.none') }));
    const own = c.s.ships.filter((y) => y.id !== s.id), fresh = SHIP_IDS.filter((i) => !x.fleet.owns(i)), max = UPGRADES.most, n = levelsOf(s);
    const other = (y: Ship) => { const no = x.fleet.swap(y, at.id), here = y.at === at.id; return h('div', { class: 'job' }, h('div', { class: 'head' }, h('b', { text: k(`ship.${y.type}`) }), h('small', { text: here ? k('hg.here') : k('hg.at', { name: colonyName(g, y.at ?? '') }) })), h('small', { text: this.specs(y) }), no ? h('small', { class: 'bad', text: k(`swap.${no}`) }) : h('div', { class: 'line' }, btn(here ? k('hg.use') : k('hg.deliver', { sum: cr(x.fleet.delivery(y, at.id)) }), () => this.ask(here ? 0 : x.fleet.delivery(y, at.id), k('sure.deliver'), k('sure.deliverYes'), [h('p', { text: k(`ship.${y.type}`) })], 'clamp', () => x.fleet.use(y, at.id) === null), 'small main'))); };
    const shop = (type: ShipId) => {
      const price = x.fleet.priceOf(type); return h('div', { class: 'job' }, h('div', { class: 'head' }, h('b', { text: k(`ship.${type}`) }), h('span', { class: 'pay', text: cr(price) })), h('p', { text: k(`ship.${type}About`) }), h('small', { text: this.specs(newShip(0, type)) }),
        h('div', { class: 'line' }, btn(k('hg.view'), () => { this.peek = { type, model: 0, livery: PLAIN_LIVERY }; this.ask(price, k('sure.ship', { name: k(`ship.${type}`) }), k('hg.buy', { sum: cr(price) }), [h('canvas', { class: 'preview', attr: { role: 'img', 'aria-label': k(`ship.${type}`) } }), h('p', { text: this.specs(newShip(0, type)) })], 'credits', () => { const ok = !!x.fleet.buy(type, 0, at.id); if (ok) g.ui.toast(k('hg.bought')); return ok; }, true); }, 'small')));
    };
    const perk = (sys: SystemId) => (sys === 'perk' ? `up.perk.${s.type}` : `up.${sys}`), does = (sys: SystemId) => (sys === 'perk' ? `up.perk.${s.type}Do` : sys === 'tank' && s.type === 'fighter' ? 'up.tank.fighterDo' : `up.${sys}.do`);
    /** What a level changes, in the numbers of the ship. */
    const stage = (sys: SystemId, a: number, b: number) => { const next = this.specs({ type: s.type, up: { ...s.up, [sys]: b } }).split(' · '); return h('div', {}, h('p', { text: `${k('sure.level')}: ${a} → ${b}. ${k(does(sys))}` }), ...this.specs(s).split(' · ').map((y, i) => (y === next[i] ? null : h('p', { class: 'to', text: `${y} → ${next[i]}` })))); };
    const up = (sys: SystemId) => {
      const lvl = s.up[sys], can = canUpgrade(s, sys), price = upgradePrice(lvl), b = btn(k('hg.upBuy', { sum: cr(price) }), () => this.ask(price, k('sure.upgrade', { name: k(perk(sys)) }), k('sure.install'), [stage(sys, lvl, lvl + 1)], 'clamp', () => x.fleet.upgrade(sys)), 'small'); b.disabled = c.s.credits < price;
      return h('div', { class: 'up' }, h('div', {}, h('b', { text: k(perk(sys)) }), h('span', { class: 'pips', attr: { role: 'img', 'aria-label': `${lvl}` } }, ...[0, 1, 2].map((i) => h('i', { class: i < lvl ? 'on' : '' }))), h('small', { text: k(does(sys)) })), h('div', { class: 'btns' }, can ? b : h('small', { text: lvl >= 3 || n < max ? k('hg.max') : '' }), lvl > 0 && btn(k('hg.upBack', { sum: cr(upgradePrice(lvl - 1) * UPGRADES.back) }), () => this.ask(upgradePrice(lvl - 1) * UPGRADES.back, k('sure.remove', { name: k(perk(sys)) }), k('sure.removeYes'), [stage(sys, lvl, lvl - 1)], 'clamp', () => x.fleet.downgrade(sys), false, true), 'small quiet')));
    };
    return h('div', {}, h('h3', { text: k('hg.now') }), h('div', { class: 'job' }, h('div', { class: 'head' }, h('b', { text: k(`ship.${s.type}`) }), h('small', { text: k(`model.${s.type}.${s.model}`) })), h('small', { text: this.specs(s) })), h('canvas', { class: 'preview', attr: { role: 'img', 'aria-label': k(`ship.${s.type}`) } }),
      c.borrowed ? h('p', { text: k('hg.borrowed') }) : h('div', {}, ...this.looks(), h('h3', { text: k('hg.up') }), h('p', { text: k('hg.upAbout', { n: max, a: n }) }), ...SYSTEMS.map(up)),
      ...(own.length ? [h('h3', { text: k('hg.fleet') }), ...own.map(other)] : []), ...(fresh.length ? [h('h3', { text: k('hg.new') }), ...fresh.map(shop)] : []));
  }
  private looks(): HTMLElement[] {
    const { c, x } = this, s = c.ship, now = s.livery ?? PLAIN_LIVERY, d = this.draft ?? now, model = this.model ?? s.model, dye = x.fleet.bill(d).reduce((n, y) => n + y.price, 0), sum = dye + x.fleet.modelPrice(model), same = JSON.stringify(d) === JSON.stringify(now) && model === s.model, set = (y: Partial<Livery>) => { this.draft = { ...d, details: [...d.details], ...y }; this.refresh(); };
    const eq = (a: RGB | null, b: RGB | null) => (a && b ? a.every((v, i) => Math.abs(v - b[i]) < 1e-6) : a === b), css = (v: RGB) => `rgb(${v.map((y) => Math.round(255 * Math.min(1, y) ** (1 / 2.2))).join(' ')})`;
    const colours = (key: 'main' | 'accent' | 'glow', list: readonly RGB[]) => h('div', { class: 'pick' }, h('span', { text: k(`hg.${key}`) }), h('div', { class: 'dots', attr: { role: 'radiogroup', 'aria-label': k(`hg.${key}`) } }, ...[null, ...list].map((v) => { const e = h('button', { class: `dot ${v ? '' : 'plain'}`, attr: { type: 'button', role: 'radio', 'aria-checked': String(eq(v, d[key])), 'aria-label': v ? css(v) : k('hg.factory'), title: v ? '' : k('hg.factory') }, on: { click: () => set({ [key]: v }) } }); if (v) e.style.background = css(v); return e; })));
    const chips = (name: string, list: { text: string; on: boolean; go: () => void }[]) => h('div', { class: 'pick' }, h('span', { text: k(name) }), h('div', { class: 'chips' }, ...list.map((y) => h('button', { class: 'chip', text: y.text, attr: { type: 'button', 'aria-pressed': String(y.on) }, on: { click: y.go } }))));
    const mark = h('input', { attr: { type: 'text', maxlength: '3', 'aria-label': k('hg.mark'), placeholder: '07' } }); mark.value = d.mark; mark.addEventListener('change', () => set({ mark: mark.value.toUpperCase().replace(/[^0-9A-ZА-ЯЁ]/g, '').slice(0, 3), emblem: null }));
    const at = this.place, apply = btn(sum ? k('hg.paint', { sum: cr(sum) }) : k('hg.wear'), () => this.ask(sum, k('sure.look'), k('sure.wear'), [h('p', { text: model === s.model ? k('sure.lookAbout') : k(`model.${s.type}.${model}`) })], 'clamp', () => { if (model !== s.model && !x.fleet.setModel(model)) return false; this.model = null; const ok = JSON.stringify(d) === JSON.stringify(now) || x.fleet.paint(d); if (ok) this.draft = null; return ok; }), 'small main'), back = btn(k('hg.reset'), () => { this.draft = null; this.model = null; this.refresh(); }, 'small'); apply.disabled = same || sum > c.s.credits; back.disabled = same;
    return [h('div', { class: 'line' }, apply, back, sum > c.s.credits ? h('small', { class: 'bad', text: k('no.money') }) : null), h('h3', { text: k('hg.look') }), h('p', { text: k('hg.lookAbout') }),
      chips('hg.model', Array.from({ length: MODELS }, (_, i) => { const p = x.fleet.modelPrice(i); return { text: k(`model.${s.type}.${i}`) + (p ? ` · ${cr(p)}` : ''), on: i === model, go: () => { this.model = i === s.model ? null : i; this.refresh(); } }; })),
      colours('main', PAINTS), colours('accent', PAINTS), colours('glow', GLOWS), chips('hg.pattern', PATTERNS.map((p) => ({ text: k(`pattern.${p}`), on: d.pattern === p, go: () => set({ pattern: p }) }))),
      h('div', { class: 'pick' }, h('span', { text: k('hg.mark') }), mark), chips('hg.emblem', [null, ...EMBLEMS].map((e) => ({ text: e ? k(`emblem.${e}`) : k('hg.nothing'), on: d.emblem === e, go: () => set({ emblem: e, ...(e ? { mark: '' } : {}) }) }))),
      chips('hg.details', d.details.map((v, i) => ({ text: `${i + 1}${v ? ` · ${k(`detail.${v}`)}` : ''}`, on: i === at, go: () => { this.place = i; this.refresh(); } }))), h('div', { class: 'pick' }, h('span'), h('div', { class: 'chips' }, ...[null, ...DETAILS].map((v) => h('button', { class: 'chip', text: v ? k(`detail.${v}`) : k('hg.nothing'), attr: { type: 'button', 'aria-pressed': String(d.details[at] === v) }, on: { click: () => set({ details: d.details.map((y, i) => (i === at ? v : y)) }) } }))))];
  }

  // ---- Colony ----
  private colony(at: Colony): HTMLElement {
    const { c, x, g } = this, n = x.settlers.needs(at), grow = !n ? k('cl.top') : n.stalled ? k('cl.stalled') : k(n.quests && n.lots ? 'cl.needs' : n.quests ? 'cl.needsQuests' : 'cl.needsLots', { quests: n.quests, lots: n.lots });
    return h('div', {}, !!aboutColony(at) && h('p', { class: 'story', text: aboutColony(at) }), at.burnt && h('p', { class: 'bad', text: k('cl.burnt') }), h('h3', { text: k('cl.growth') }), h('p', { text: grow }), at.mine && h('p', { text: k('cl.mineAbout', { sum: cr(GROWTH.share[at.level - 1]) }) }), at.mine && this.rename(at),
      h('h3', { text: k('cl.news') }), ...(c.s.news.length ? c.s.news.slice(0, 6).map((y, i) => h('p', { class: 'news', text: newsText(g, y, i) })) : [h('p', { text: k('cl.noNews') })]),
      ...this.founding(at), h('h3', { text: k('cl.unions') }), ...unionRows(g, at), at.union === null && UNIONS.some((u) => c.s.attitude[u] < 0) && h('p', { text: k('cl.peaceAbout', { sum: cr(ATTITUDE.fee) }) }));
  }
  private rename(at: Colony): HTMLElement { const i = nameField(objName(at.name)); return h('div', { class: 'line' }, i, btn(k('cl.rename'), () => { if (this.x.settlers.rename(at, i.value)) this.refresh(); }, 'small')); }
  private founding(at: Colony): HTMLElement[] {
    const { c, x, g } = this, f = c.s.founding, title = h('h3', { text: k('fd.title') });
    if (f) { const next = f.step >= 2 ? f.sys : f.from; return [title, h('p', { text: k('fd.now', { name: f.name, n: f.step + 1 }) }), next !== at.id && c.colony(next) ? h('p', { text: k('fd.next', { name: colonyName(g, next) }) }) : h('span'), h('div', { class: 'line' }, btn(k('fd.stop'), () => { x.settlers.abandon(); this.refresh(); }, 'small quiet'))]; }
    const no = x.settlers.mayFound(); if (no || at.level < 3) return [title, h('p', { text: k('fd.about') }), h('small', { class: 'bad', text: no === 'full' ? k('fd.full') : no === 'rank' ? k('fd.rank', { rank: k('rank.2') }) : k('fd.small') })];
    this.naming ??= offerName(c.s.next + Math.floor(g.sim.playTime), lang()); const name = nameField(this.naming); name.addEventListener('input', () => { this.naming = name.value; });
    return [title, h('p', { text: k('fd.about') }), h('label', { class: 'field' }, h('span', { text: k('fd.name') }), name), ...x.settlers.sites(at).map((s) => {
      const y = g.sim.cat.system(s.sys)!, b = y.byKey.get(s.body)!, home = g.sim.cat.system(at.id)!, d = Math.hypot(y.pos[0] - home.pos[0], y.pos[1] - home.pos[1], y.pos[2] - home.pos[2]);
      return h('div', { class: 'opt' }, h('div', {}, h('b', { text: objName(b.name) }), h('small', { text: `${typeLabel(b)} · ${fmtDist(d * KM_PER_LY)}` })), btn(k('fd.begin'), () => g.ui.confirm({ title: k('sure.found', { name: name.value }), body: [h('p', { text: `${objName(b.name)} · ${typeLabel(b)} · ${fmtDist(d * KM_PER_LY)}` }), h('p', { text: k('fd.about') })], yes: k('fd.begin'), no: k('sure.no'), go: () => { if (x.settlers.begin(at, s, name.value)) { this.naming = null; this.tab = 'quests'; this.g.audio.cue('arrive'); } else this.g.audio.cue('error'); this.refresh(); } }), 'small main'));
    })];
  }
}
export const nameField = (value: string) => { const i = h('input', { attr: { type: 'text', maxlength: String(GROWTH.name), 'aria-label': k('fd.name'), spellcheck: 'false' } }); i.value = value; return i; };
/** Attitude of every union. `at`: an independent station here can pass a payment for peace on. */
export function unionRows(g: Game, at?: Colony): HTMLElement[] {
  const { career: c, x } = g.colony; return UNIONS.map((u) => {
    const n = c.s.attitude[u], i = h('i'); i.style.setProperty('--v', String(Math.abs(n) / 200)); const pts = Math.min(10, Math.ceil(-n)), b = at?.union === null && n < 0 ? btn(k('cl.peace', { sum: cr(pts * ATTITUDE.fee) }), () => g.ui.confirm({ title: k('sure.peace', { union: unionName(u) }), body: [bill(g, pts * ATTITUDE.fee)], yes: k('sure.pay'), no: k('sure.no'), go: () => { g.audio.cue(x.settlers.reconcile(u, pts) ? 'credits' : 'error'); g.ui.refreshPanels(); } }), 'small') : null; if (b) b.disabled = c.s.credits < ATTITUDE.fee;
    return h('div', { class: 'union' }, h('div', {}, h('b', { text: unionName(u) }), h('small', { text: k(`union.${u}.about`) })), h('div', { class: `mood ${n < 0 ? 'minus' : ''}` }, i), h('small', { text: `${n > 0 ? '+' : ''}${num(Math.round(n))} · ${k(`attitude.${moodOf(n)}`)}` }), b);
  });
}
