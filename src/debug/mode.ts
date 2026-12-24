import { TunnelState } from '../flight/states';
import type { Game } from '../game';
import { fmtDist, lang, objName, t, typeLabel } from '../i18n/i18n';
import type { SaveData } from '../save/codec';
import { apply, capture } from '../save/progress';
import { btn, h, show } from '../ui/dom';
import { SECRET_TYPES } from '../universe/catalog';
import { EVENT_KINDS, type EventKind } from '../universe/fate';
import { VISITORS, type Visitor } from '../events/aliens';
import { MEGA_TYPES, type MegaState, type ObjType } from '../universe/types';
import { secretsNear } from './secrets';
import { teleport } from './teleport';

/** Kept out of src/i18n, so that the public game does not carry these texts. */
const EN = {
  title: 'Debug', off: 'The first jump puts your progress aside unchanged. You can return at any moment.', on: 'Debugging: progress is not being saved.', tag: 'Debug: progress is not saved',
  where: 'Where to jump', jump: 'Jump', more: 'Show more', known: 'found', return: 'Return to my progress', keep: 'Stay here and save',
  returned: 'You are back where you were before debugging', kept: 'Debugging is over. Finds and place are saved',
  events: 'Start an event here', eventsAbout: 'What does not suit this system is switched off.', any: 'Any state', design: 'Design {n}', visitors: 'Visitors',
};
const RU: typeof EN = {
  title: 'Отладка', off: 'При первом переносе прогресс будет отложен и не изменится. Вернуться можно в любой момент.', on: 'Идёт отладка: прогресс не сохраняется.', tag: 'Отладка: прогресс не сохраняется',
  where: 'Куда перенестись', jump: 'Перенестись', more: 'Показать ещё', known: 'найдено', return: 'Вернуться к прогрессу', keep: 'Остаться здесь и сохранить',
  returned: 'Вы вернулись туда, где были до отладки', kept: 'Отладка завершена. Находки и место сохранены',
  events: 'Запустить событие здесь', eventsAbout: 'Отключено то, что не подходит этой системе.', any: 'Любое состояние', design: 'Проект {n}', visitors: 'Гости',
};
const d = (k: keyof typeof EN) => (lang() === 'ru' ? RU : EN)[k];

/** Jumps to any megastructure or wormhole. Only for local builds: everything that mentions it is behind __DEBUG__. */
export class DebugMode {
  /** Real progress, kept aside while the player jumps around. */
  back: SaveData | null = null;
  private type: ObjType = SECRET_TYPES[0]; private count = 10; private state: MegaState | null = null;
  private tag = h('div', { class: 'off', attr: { id: 'debug-tag', style: 'position:absolute;right:32px;top:70px;color:var(--amber);font-size:13px;text-shadow:0 1px 8px #000' } });
  constructor(private g: Game) {}

  /** The first jump stops saving, so testing never spoils the journal. */
  jump(id: string) {
    const { g } = this;
    if (g.sim.state instanceof TunnelState) return;
    this.aside(); g.autopilot.active = false;
    if (!teleport(g.sim, id)) return;
    this.settle(); g.renderer.preload(g.sim.cat.resolve(id)); g.audio.cue('arrive');
    g.closeOverlay(); this.mark();
  }
  /** Keeps the real progress and stops saving. */
  private aside() { const { g } = this; if (!this.back) { g.saves.save(); this.back = capture(g, g.saves.stable, 'full'); g.saves.paused = true; } }
  /** Starts an event in the present system. Its consequences go away together with the rest of the debugging. */
  start(kind: EventKind, who?: Visitor) {
    const { g } = this, d = g.sim.director; if (!d.possible(kind)) return;
    this.aside(); g.closeOverlay(); this.mark(); d.announce(kind, 5, who);
  }
  /** Back to where the player was, or on from here with everything found on the way. */
  end(restore: boolean) {
    const { g, back } = this; if (!back) return;
    this.forget();
    if (restore) { apply(g, back); this.settle(back); }
    g.saves.save(); g.ui.toast(d(restore ? 'returned' : 'kept')); g.ui.refreshPanels();
  }
  forget() { this.back = null; this.g.saves.paused = false; this.mark(); }
  private settle(s?: SaveData) { const { g } = this; g.saves.stable.reset(); g.rig.snap(g.sim, s?.view); g.hull.reset(); g.map.selected = null; }
  private mark() {
    if (!this.tag.isConnected) document.querySelector('.hud')?.append(this.tag);
    this.tag.textContent = d('tag'); show(this.tag, !!this.back);
  }

  render(): HTMLElement {
    const { g } = this, { sim } = g, state = MEGA_TYPES.includes(this.type as never) ? this.state : null, list = secretsNear(sim.cat, this.type, sim.loc, sim.t, this.count, state ? (b) => b.mega?.state === state : undefined);
    return h('div', { class: 'side', attr: { 'data-scroll': '', role: 'dialog', 'aria-label': d('title') } },
      h('header', {}, h('h2', { text: d('title') }), btn(t('close'), () => g.closeOverlay(), 'small')),
      h('p', { text: d(this.back ? 'on' : 'off') }),
      this.back && h('div', { class: 'line' }, btn(d('return'), () => { this.end(true); g.closeOverlay(); }, 'main'), btn(d('keep'), () => this.end(false))),
      h('h3', { text: d('events') }), h('p', { text: d('eventsAbout') }),
      h('div', { class: 'chips' }, ...EVENT_KINDS.map((k) => { const b = btn(t(`event.${k}`), () => this.start(k), 'small'); b.toggleAttribute('disabled', !sim.director.possible(k)); return b; })),
      h('div', { class: 'chips' }, h('span', { class: 'note', text: d('visitors') }), ...VISITORS.map((v) => btn(v, () => this.start('aliens', v), 'small'))),
      h('h3', { text: d('where') }),
      h('div', { class: 'chips' }, ...SECRET_TYPES.map((q) => h('button', { class: 'chip', text: t(`type.${q}` as never), attr: { type: 'button', 'aria-pressed': String(q === this.type) }, on: { click: () => { this.type = q; this.count = 10; g.ui.refreshPanels(); } } }))),
      MEGA_TYPES.includes(this.type as never) && h('div', { class: 'chips' }, ...([null, 'intact', 'unfinished', 'destroyed'] as const).map((q) => h('button', { class: 'chip', text: q ? t(`mega.${q}`) : d('any'), attr: { type: 'button', 'aria-pressed': String(q === this.state) }, on: { click: () => { this.state = q; g.ui.refreshPanels(); } } }))),
      ...(list.length ? list.map(({ o, km }) => {
        const star = sim.cat.lookup(`${o.sys}#0`);
        return h('div', { class: 'opt' }, h('div', {}, h('b', { text: star ? objName(star.name) : o.id }), h('small', { text: [o.body?.mega && `${d('design').replace('{n}', String(o.body.mega.design + 1))}, ${t(`mega.${o.body.mega.state}`)}`, star && typeLabel(star), fmtDist(km), sim.cat.known.has(o.id) && d('known')].filter(Boolean).join(' · ') })),
          btn(d('jump'), () => this.jump(o.id), 'small'));
      }) : [h('p', { text: t('route.none') })]),
      list.length === this.count && this.count < 50 && h('div', { class: 'line' }, btn(d('more'), () => { this.count += 10; g.ui.refreshPanels(); })));
  }
}
