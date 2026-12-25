import { len } from '../core/math';
import { findRoutes, describeStops } from '../navigation/route';
import { fmtDate, fmtDist, fmtTime, label, LANGS, lang, num, objName, t, typeLabel, type Key } from '../i18n/i18n';
import type { Game } from '../game';
import { PRESET_NAMES } from '../render/presets';
import { MODELS, SHIP_IDS } from '../ships/look';
import { decodeCode, MAX_CODE_CHARS, SaveError, type SaveData } from '../save/codec';
import type { Shot } from '../save/album';
import { isMega, searchTypes, SECRET_TYPES, secretsFound, type Query } from '../universe/catalog';
import type { EventRec } from '../universe/fate';
import { ALL_TYPES, MEGA_TYPES } from '../universe/types';
import { variantOf, variantsOf } from '../universe/variants';
import { portId } from '../career/colony';
import { ColonyJournal } from './colony/panels';
import { k as word } from './colony/words';
import { btn, h, setText } from './dom';

type MenuTab = 'saves' | 'ship' | 'graphics' | 'sound' | 'world' | 'controls' | 'language';

export function langChips(g: Game): HTMLElement {
  return h('div', { class: 'chips', attr: { role: 'radiogroup' } }, ...Object.entries(LANGS).map(([k, d]) =>
    h('button', { class: 'chip', text: d._name, attr: { type: 'button', role: 'radio', 'aria-checked': String(k === lang()), lang: d._locale }, on: { click: () => g.setLanguage(k) } })));
}

/** Text field with checking, summary and confirmation. Used by the menu and the start screen. */
export function loadForm(g: Game): HTMLElement {
  const area = h('textarea', { attr: { placeholder: t('save.paste'), spellcheck: 'false', maxlength: String(MAX_CODE_CHARS + 10), 'aria-label': t('save.load') } });
  const out = h('div', { attr: { 'aria-live': 'polite' } });
  const file = h('input', { attr: { type: 'file', accept: '.dssave,text/plain' }, class: 'off' });
  const fail = (e: unknown) => {
    const code = e instanceof SaveError ? e.code : 'corrupt';
    out.replaceChildren(h('p', { class: 'err', text: `${t(('err.' + code) as Key, { mode: t(g.colony.on ? 'mode.explore' : 'mode.colony') })} ${t('err.unchanged')}` }));
  };
  const check = async () => {
    try { summary(await decodeCode(area.value)); } catch (e) { fail(e); }
  };
  const summary = (d: SaveData) => {
    const p = g.placeName(d.loc), full = d.kind === 'full';
    if (g.mode === 'play' && !!d.career !== g.colony.on) { fail(new SaveError('mode')); return; }
    const rows: [Key, string][] = [['save.date', fmtDate(d.date)], ['save.place', [p.main, p.sub].filter(Boolean).join(' · ')]];
    if (full) rows.push(['save.discoveries', num(d.journal.length)], ['save.visited', num(d.visited.length)], ['save.playTime', fmtTime(d.playTime)]);
    out.replaceChildren(h('div', { class: 'found' }, h('b', { text: t(full ? 'save.found' : 'save.foundShort') }),
      h('dl', {}, ...rows.flatMap(([k, v]) => [h('dt', { text: t(k) }), h('dd', { text: v })])), h('p', { text: t(full ? 'save.confirm' : 'save.confirmShort') }),
      h('div', { class: 'line' }, btn(t(full ? 'save.yes' : 'save.yesShort'), () => { try { g.load(d); } catch (e) { fail(e); } }, 'main'), btn(t('cancel'), () => out.replaceChildren()))));
    out.querySelector('button')?.focus();
  };
  file.addEventListener('change', () => {
    const f = file.files?.[0]; file.value = '';
    if (!f) return;
    if (f.size > MAX_CODE_CHARS) { fail(new SaveError('tooLarge')); return; }
    void f.text().then((s) => { area.value = s.trim(); void check(); }, fail);
  });
  area.addEventListener('input', () => out.replaceChildren());
  return h('div', {}, area, file, h('div', { class: 'line' }, btn(t('save.check'), () => void check()), btn(t('save.openFile'), () => file.click())), out);
}

export class Menu {
  private tab: MenuTab = 'saves';
  constructor(private g: Game) {}
  render(): HTMLElement {
    const g = this.g, tabs: MenuTab[] = ['saves', 'ship', 'graphics', 'sound', 'world', 'controls', 'language'];
    const pane = h('div', { class: 'pane', attr: { 'data-scroll': '', role: 'tabpanel' } }, this[this.tab]());
    return h('div', { class: 'veil menu' }, h('div', { class: 'sheet', attr: { role: 'dialog', 'aria-label': t('menu.title') } },
      h('nav', { attr: { role: 'tablist' } }, h('h2', { text: t('menu.title') }),
        ...tabs.map((k) => h('button', { class: 'tab', text: t(('menu.' + k) as Key), attr: { type: 'button', role: 'tab', 'aria-selected': String(k === this.tab) }, on: { click: () => { this.tab = k; g.ui.refreshPanels(); } } })),
        h('button', { class: 'tab', text: t('menu.journal'), attr: { type: 'button' }, on: { click: () => g.open('journal') } }),
        h('div', { class: 'gap' }),
        btn(t(document.fullscreenElement ? 'menu.exitFull' : 'start.fullscreen'), () => void g.fullscreen()), btn(t('menu.clean'), () => { g.setClean(true); g.closeOverlay(); }), btn(t('menu.quit'), () => g.toStart()), btn(t('menu.resume'), () => g.closeOverlay(), 'main')), pane));
  }
  private saves(): HTMLElement {
    const g = this.g, area = h('textarea', { attr: { readonly: '', 'aria-label': t('save.code') } }), size = h('small'), short = h('textarea', { attr: { readonly: '', 'aria-label': t('save.short') } });
    short.style.height = '62px';
    void g.code('full').then((c) => { area.value = c; setText(size, t('save.length', { n: num(c.length) })); }); if (!g.colony.on) void g.code('short').then((c) => { short.value = c; });
    const sel = (a: HTMLTextAreaElement, k: 'full' | 'short') => () => { void g.copyCode(k).then((c) => { a.value = c; a.focus(); a.select(); }); };
    return h('div', {}, h('h3', { text: t('save.title') }), h('p', { text: t('save.auto') }),
      h('div', { class: 'line' }, btn(t('save.now'), () => { if (!g.saves.save() && g.saves.blocked) g.ui.toast(t('msg.otherTab')); }), g.saves.canUndo && btn(t('save.undo'), () => g.undoLoad())),
      h('h3', { text: t('save.code') }), h('p', { text: t('save.codeAbout') }), area,
      h('div', { class: 'line' }, btn(t('save.copy'), sel(area, 'full'), 'main'), btn(t('save.file'), () => void g.code('full').then(download)), size),
      h('h3', { text: t('save.short') }), h('p', { text: t(g.colony.on ? 'save.noShort' : 'save.shortAbout') }), !g.colony.on && short, !g.colony.on && h('div', { class: 'line' }, btn(t('save.copy'), sel(short, 'short')), btn(t('save.link'), () => void g.copyLink().then((u) => { short.value = u; short.focus(); short.select(); }))),
      h('h3', { text: t('save.load') }), loadForm(g));
  }
  private toggle(key: 'autoPreset' | 'dynamic' | 'grain' | 'fps' | 'invertY' | 'disasters', label: Key, after?: () => void) {
    const s = this.g.settings, c = h('input', { attr: { type: 'checkbox', id: 'o-' + key } });
    c.checked = s[key]; c.addEventListener('change', () => { s[key] = c.checked; this.g.applySettings(); after?.(); });
    return h('div', { class: 'row' }, h('label', { text: t(label), attr: { for: 'o-' + key } }), c);
  }
  private range(key: 'music' | 'effects' | 'sensitivity' | 'bloom', label: Key, min: number, max: number) {
    const s = this.g.settings, c = h('input', { attr: { type: 'range', min: String(min), max: String(max), step: '0.01', id: 'o-' + key } });
    c.value = String(s[key]); c.addEventListener('input', () => { s[key] = Number(c.value); this.g.applySettings(); });
    return h('div', { class: 'row' }, h('label', { text: t(label), attr: { for: 'o-' + key } }), c);
  }
  private graphics(): HTMLElement {
    const g = this.g, note = h('p', { text: '' });
    const run = (f: () => Promise<void>) => { setText(note, t('gfx.applying')); setTimeout(() => void f().then(() => g.ui.refreshPanels()), 30); };
    return h('div', {}, h('h3', { text: t('gfx.preset') }),
      h('div', { class: 'chips', attr: { role: 'radiogroup' } }, ...PRESET_NAMES.map((p) => h('button', { class: 'chip', text: t(('gfx.' + p) as Key), attr: { type: 'button', role: 'radio', 'aria-checked': String(p === g.renderer.presetName) }, on: { click: () => run(() => g.setPreset(p, false)) } }))), note,
      this.toggle('autoPreset', 'gfx.auto', () => { if (g.settings.autoPreset) run(() => g.calibrate()); }), this.toggle('dynamic', 'gfx.dynamic'), this.range('bloom', 'gfx.bloom', 0, 2), this.toggle('grain', 'gfx.grain'), this.toggle('fps', 'gfx.fps'));
  }
  /** The preview canvas is filled by the renderer every frame while this page is open. */
  private ship(): HTMLElement {
    if (this.g.colony.on) return h('div', {}, h('h3', { text: t('ship.title') }), h('canvas', { class: 'preview', attr: { role: 'img', 'aria-label': t(`ship.${this.g.look().type}`) } }), h('p', { text: word('hg.none') }));
    const g = this.g, cur = g.settings.ship, model = g.settings.model, view = h('canvas', { class: 'preview', attr: { 'aria-label': t(`ship.${cur}`), role: 'img' } });
    const chips = (label: Key, list: { text: string; on: boolean; pick: () => void }[]) => h('div', { class: 'chips', attr: { role: 'radiogroup', 'aria-label': t(label) } }, ...list.map((x) => h('button', { class: 'chip', text: x.text, attr: { type: 'button', role: 'radio', 'aria-checked': String(x.on) }, on: { click: () => { x.pick(); g.ui.refreshPanels(); } } })));
    return h('div', {}, h('h3', { text: t('ship.title') }), h('p', { text: t('ship.about') }), view,
      chips('ship.title', SHIP_IDS.map((id) => ({ text: t(`ship.${id}`), on: id === cur, pick: () => g.setShip({ type: id, model: 0 }) }))),
      chips('ship.model', Array.from({ length: MODELS }, (_, i) => ({ text: t(`model.${cur}.${i}` as Key), on: i === model, pick: () => g.setShip({ type: cur, model: i }) }))),
      h('p', { class: 'below', text: t(`ship.${cur}About`) }));
  }
  private sound() { return h('div', {}, h('h3', { text: t('menu.sound') }), this.range('music', 'snd.music', 0, 1), this.range('effects', 'snd.effects', 0, 1)); }
  private world() {
    const { colony, ui } = this.g, { s } = colony.career;
    return h('div', {}, h('h3', { text: t('world.title') }), h('p', { text: t(colony.on ? 'col.world' : 'world.about') }), this.toggle('disasters', 'world.disasters'), colony.on && h('div', {}, h('h3', { text: t('world.difficulty') }), h('div', { class: 'chips', attr: { role: 'radiogroup' } }, ...(['easy', 'normal', 'none'] as const).map((d) => h('button', { class: 'chip', text: t(`world.${d}`), attr: { type: 'button', role: 'radio', 'aria-checked': String(s.difficulty === d) }, on: { click: () => { colony.setDifficulty(d); ui.refreshPanels(); } } }))), h('p', { text: t('world.colAbout') })));
  }
  private controls() {
    const keys = ['mouse', 'ws', 'ad', 'qe', 'wheel', 'shift', 'space', 'f', 't', 'rmb', 'o', 'g', 'm', 'r', 'j', 'c', 'v', 'h', 'enter', 'esc', 'p', ...(this.g.colony.on ? ['n', 'x', 'digits', 'tab'] : [])];
    return h('div', {}, h('h3', { text: t('menu.controls') }), h('dl', { class: 'keys' }, ...keys.flatMap((k) => [h('dt', { text: t(('keys.' + k) as Key) }), h('dd', { text: t(('keys.' + k + 'Do') as Key) })])), h('h3', { text: t('keys.mouse') }), this.range('sensitivity', 'ctl.sensitivity', 0.2, 3), this.toggle('invertY', 'ctl.invert'), h('h3', { text: t('photo.title') }), h('p', { text: t('photo.tip') }));
  }
  private language() { return h('div', {}, h('h3', { text: t('menu.language') }), langChips(this.g)); }
}
function download(code: string) {
  const d = new Date(), p = (n: number) => String(n).padStart(2, '0');
  saveFile(new Blob([code], { type: 'application/octet-stream' }), `deep-space-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.dssave`);
}
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), a = h('a', { attr: { href: url, download: name } });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 20000);
}

const STARS: Query[] = ['sunlike', 'redDwarf', 'blueStar', 'redGiant', 'supergiant', 'whiteDwarf', 'neutron', 'pulsar', 'blackHole'], DEEP: Query[] = ['nebula', 'planetaryNebula', 'remnant', 'cluster', 'globular', 'galaxy', 'superHole', 'quasar'];
const typeName = (q: string) => t(('type.' + q) as Key);

export class RoutesPanel {
  private query: Query = 'any'; private skip = true; private open = false;
  constructor(private g: Game) {}
  /** What to look for: one list with groups instead of a wall of buttons. */
  private types(): HTMLElement {
    const all = searchTypes(this.g.sim.cat), rest = new Set<Query>(all), pick = (l: readonly Query[]) => l.filter((q) => rest.delete(q)), opt = (q: Query) => { const e = h('option', { text: typeName(q), attr: { value: q } }); e.selected = q === this.query; return e; };
    const any = pick(['any']), stars = pick(STARS), deep = pick(DEEP), finds = pick(SECRET_TYPES), groups = [['route.g.planets', [...rest]], ['route.g.stars', stars], ['route.g.deep', deep], ['route.g.finds', finds]] as const;
    const e = h('select', { attr: { 'aria-label': t('route.what') } }, ...any.map(opt), ...groups.filter(([, l]) => l.length).map(([key, l]) => h('optgroup', { attr: { label: t(key) } }, ...l.map(opt))));
    e.addEventListener('change', () => { this.query = e.value as Query; this.g.ui.refreshPanels(); document.querySelector<HTMLElement>('.side select')?.focus(); }); return h('div', { class: 'select' }, e);
  }
  render(): HTMLElement {
    const g = this.g, { sim, route } = g;
    const skip = h('input', { attr: { type: 'checkbox', id: 'r-skip' } }); skip.checked = this.skip;
    skip.addEventListener('change', () => { this.skip = skip.checked; g.ui.refreshPanels(); });
    const options = findRoutes(sim, this.query, this.skip), finds = (MEGA_TYPES as readonly string[]).includes(this.query) || this.query === 'wormhole' || this.query === 'rogue';
    const list = options.length ? options.map((o) => h('div', { class: 'opt' }, h('div', {}, h('b', { text: t(('route.' + o.kind) as Key) }), h('small', { text: o.stops.map((s) => objName(s.name) + (this.query === 'blackHole' ? ` (${typeLabel(sim.cat.resolve(s.id) ?? s).toLowerCase()})` : '')).join(', ') }), h('small', { text: t('route.total', { d: fmtDist(o.km), t: fmtTime(o.seconds) }) })),
      h('div', { class: 'btns' }, btn(t('route.use'), () => { g.autopilot.stop(); g.course.edit((r) => r.set(o.stops.map((s) => s.id))); g.ui.refreshPanels(); }, 'small'), btn(t('route.append'), () => { for (const s of o.stops) g.addStop(s.id); g.ui.refreshPanels(); }, 'small'))))
      : [h('p', { text: t(finds ? 'route.noneFinds' : 'route.none') })];

    // The same finds one by one, to put a route together by hand.
    const single = options.length ? options[options.length - 1].stops : [];
    const picks = single.length > 1 && h('details', { attr: this.open ? { open: '' } : {}, on: { toggle: (e) => { this.open = (e.target as HTMLDetailsElement).open; } } }, h('summary', { text: t('route.single') }), h('div', { class: 'chips' }, ...single.map((s) => h('button', { class: 'chip', text: objName(s.name), attr: { type: 'button', 'aria-pressed': String(route.has(s.id)) }, on: { click: () => { if (route.has(s.id)) g.course.edit((r) => r.remove(r.stops.indexOf(s.id))); else g.addStop(s.id); g.ui.refreshPanels(); } } }))));
    const stops = route.stops.map((id) => sim.cat.lookup(id)), ok = stops.filter((o) => o !== null);
    const { legs } = describeStops(sim.cat, sim.loc, ok.slice(route.index), sim.t, sim.scale, true, sim.pace, sim.push);
    // Fuel of every leg. A station on the way fills the tank again, if there is money for it.
    const col = g.career; let tank = col?.ship.fuel ?? 0, dry = -1; const fuel = legs.map((km, i) => { if (!col) return ''; const n = col.cost(km), o = ok[route.index + i]; tank -= n; const bad = tank < 0; if (bad && dry < 0) dry = i; if (o?.type === 'port' || bad) tank = col.traits.tank; return word(bad ? 'route.fuelNo' : 'route.fuel', { n: Math.ceil(n) }); });
    const refuel = () => { const prev = ok[route.index + dry - 1], id = portId(col!.haven(prev ? sim.cat.locOf(prev) : sim.loc).id); g.autopilot.stop(); g.course.edit((r) => { const at = r.index + dry; if (r.stops.indexOf(id, r.index) < 0) r.stops.splice(at, 0, id); }); g.ui.refreshPanels(); };
    const star = col && sim.system && !col.daring && route.current && route.current !== `${sim.loc.sys}#0` ? `${sim.loc.sys}#0` : null;
    const mine = stops.map((o, i) => o && h('div', { class: `stop ${i < route.index ? 'past' : i === route.index ? 'now' : ''}` }, h('span', { text: String(i + 1) }),
      h('div', {}, h('b', { text: objName(o.name) }), h('small', { text: `${typeLabel(o)}${i >= route.index ? ' · ' + fmtDist(legs[i - route.index] ?? 0) : ''}` }), !!fuel[i - route.index] && h('small', { class: dry === i - route.index ? 'bad' : '', text: fuel[i - route.index] })),
      h('div', { class: 'btns' }, ...([['↑', 'route.up', () => g.course.edit((r) => r.move(i, -1))], ['↓', 'route.down', () => g.course.edit((r) => r.move(i, 1))], ['✕', 'route.remove', () => g.course.edit((r) => r.remove(i))]] as const).map(([s, l, f]) =>
        h('button', { class: 'btn icon', text: s, attr: { type: 'button', 'aria-label': t(l), title: t(l) }, on: { click: () => { f(); g.ui.refreshPanels(); } } })))));
    return h('div', { class: 'side wide', attr: { 'data-scroll': '', role: 'dialog', 'aria-label': t('route.title') } },
      h('header', {}, h('h2', { text: t('route.title') }), btn(t('close'), () => g.closeOverlay(), 'small')),
      h('div', {}, h('h3', { text: t('route.what') }), this.types(),
      h('div', { class: 'row' }, h('label', { text: t('route.skip'), attr: { for: 'r-skip' } }), skip), ...list, picks),
      h('div', {}, h('h3', { text: t('route.mine') }), ...(mine.length ? mine : [h('p', { text: t('route.empty') })]),
      dry >= 0 && h('div', { class: 'line' }, btn(word('route.refuel'), refuel, 'small')), star && h('div', { class: 'job' }, h('b', { text: word('route.dare') }), h('p', { text: word('route.dareAbout') }), h('div', { class: 'line' }, btn(word('route.dareGo'), () => { g.setTarget(star); g.closeOverlay(); }, 'small'))),
      mine.length > 0 && h('div', {}, h('div', { class: 'dialog-line row' }, btn(t(g.autopilot.active ? 'route.stop' : 'route.start'), () => { g.toggleAutopilot(); if (g.autopilot.active) g.closeOverlay(); }, 'main'), btn(t('route.clear'), () => { g.autopilot.stop(); g.course.edit((r) => r.clear()); g.ui.refreshPanels(); })), h('p', { text: t('route.follow') }))));
  }
}

/** What has been seen of every kind of thing, and the pictures taken on the way. */
class Atlas {
  private urls = new Map<number, string>();
  constructor(private g: Game) {}
  private url(s: Shot) { let u = this.urls.get(s.key); if (!u) this.urls.set(s.key, (u = URL.createObjectURL(s.jpeg))); return u; }
  /** A picture made in another journey may show what has not been found in this one. */
  private open(id?: string | null) { const { cat } = this.g.sim, o = id ? cat.resolve(id) : null; return !o?.body || cat.isVisible(o.body); }
  private name(s: Shot) { const o = s.id ? this.g.sim.cat.lookup(s.id) : null; return this.open(s.id) && this.open(s.near) ? (o ? objName(o.name) : s.place) : t('atlas.unknown'); }
  private picture = (s: Shot) => h('button', { class: 'pic', attr: { type: 'button', title: this.name(s), 'aria-label': this.name(s) }, on: { click: () => this.g.ui.showShot(s, this.name(s), this.url(s), this.open(s.near)) } }, h('img', { attr: { src: this.url(s), alt: '', loading: 'lazy' } }));
  render(box: HTMLElement) {
    const { g } = this, { cat } = g.sim, seen = new Map<string, { n: number; looks: Set<string> }>(), pics = new Map<string, Shot[]>();
    for (const id of new Set([...g.sim.visited.keys(), ...g.journal.map((j) => j.id)])) {
      const o = cat.resolve(id); if (!o || (o.body && !cat.isVisible(o.body))) continue;
      const e = seen.get(o.type) ?? { n: 0, looks: new Set() }, v = variantOf(o); e.n++; if (v) e.looks.add(v); seen.set(o.type, e);
    }
    // Things that are found by chance are listed only after the first one has been found.
    const secret = new Set<string>(SECRET_TYPES), known = new Set<string>(secretsFound(cat)), types = ALL_TYPES.filter((x) => !secret.has(x) || known.has(x));
    const cards = h('div', { class: 'atlas' }), all = h('div', { class: 'pics' }), empty = h('p', { text: t('atlas.empty') });
    const draw = () => cards.replaceChildren(...types.map((type) => {
      const e = seen.get(type), looks = variantsOf(type, isMega(type)), mine = pics.get(type) ?? [], mega = isMega(type);
      const name = (v: string) => (mega ? `${t('atlas.design', { n: Number(v[0]) + 1 })}, ${t(`mega.${v.slice(2)}` as Key)}` : t(`look.${v}` as Key));
      return h('div', { class: `kind ${e ? '' : 'none'}` }, h('b', { text: typeName(type) }), h('small', { text: e ? t('atlas.seen', { n: num(e.n) }) : t('atlas.notYet') }),
        looks.length > 0 && h('div', { class: `looks ${mega ? 'nine' : ''}` }, ...looks.map((v) => h('span', { class: e?.looks.has(v) ? 'on' : '', text: mega ? '' : name(v), attr: { role: 'img', title: name(v), 'aria-label': `${name(v)}: ${t(e?.looks.has(v) ? 'atlas.yes' : 'atlas.notYet')}` } }))),
        mine.length > 0 && h('div', { class: 'pics small' }, ...mine.slice(0, 3).map(this.picture)));
    }));
    draw(); box.replaceChildren(h('p', { text: t('atlas.about') }), h('h3', { text: t('atlas.types') }), cards, h('h3', { text: t('atlas.shots') }), empty, all);
    void g.album.all().then((list) => {
      for (const s of list) { const o = s.id ? cat.resolve(s.id) : null; if (o && (!o.body || cat.isVisible(o.body))) pics.set(o.type, [...(pics.get(o.type) ?? []), s]); }
      if (list.length) { empty.remove(); all.replaceChildren(...list.map(this.picture)); draw(); }
    });
  }
}

export class JournalPanel {
  private tab: 'quests' | 'colonies' | 'finds' | 'visited' | 'events' | 'atlas' = 'finds'; private filter = ''; private atlas: Atlas; private col: ColonyJournal; private wasOn = false;
  constructor(private g: Game) { this.atlas = new Atlas(g); this.col = new ColonyJournal(g); }
  render(): HTMLElement {
    // Work comes first in Colonization.
    if (this.g.colony.on !== this.wasOn) { this.wasOn = this.g.colony.on; this.tab = this.wasOn ? 'quests' : 'finds'; }
    const own = this.tab === 'quests' || this.tab === 'colonies', tabs = [...(this.wasOn ? ['quests', 'colonies'] as const : []), ...(['finds', 'events', 'visited', 'atlas'] as const)];
    const g = this.g, { cat } = g.sim, box = h('div');
    const line = (id: string, find: boolean): HTMLElement | null => {
      const o = cat.lookup(id); if (!o) return null;
      const star = o.sys ? cat.lookup(`${o.sys}#0`) : null, link = o.type === 'wormhole' ? cat.links.get(id) ?? [...cat.links].find(([, b]) => b === id)?.[0] : null;
      const other = link ? cat.lookup(link.split('#')[0] + '#0') : null;
      const j = g.journal.find((x) => x.id === id);
      return h('div', { class: `entry ${find ? 'find' : ''}` }, h('div', {}, h('b', { text: label(o) }),
        h('small', { text: [find && star ? objName(star.name) : typeLabel(o), fmtDist(len(g.sim.relTo(o))), j ? fmtDate(j.date) : ''].filter(Boolean).join(' · ') }),
        find && h('p', { text: [t(('about.' + o.type) as Key), o.body?.mega && t(`mega.${o.body.mega.state}About`)].filter(Boolean).join(' ') }), other && h('small', { text: t('journal.leads', { place: `${objName(other.name)}, ${typeLabel(other)}` }) })),
      h('div', { class: 'btns' }, btn(t('map.setTarget'), () => { g.setTarget(id); g.closeOverlay(); }, 'small'), btn(t('map.addStop'), () => g.addStop(id), 'small')));
    };
    const happened = (r: EventRec): HTMLElement => {
      const star = cat.lookup(`${r.sys}#0`), base = cat.system(r.sys)?.fate?.base, name = (k?: string) => { const b = base?.find((x) => x.key === k); return b ? objName(b.name) : ''; };
      return h('div', { class: 'entry find' }, h('div', {}, h('b', { text: t(`event.${r.kind}`) }), h('small', { text: [star && objName(star.name), star && fmtDist(len(g.sim.relTo(star))), r.date ? fmtDate(r.date) : ''].filter(Boolean).join(' · ') }),
        h('p', { text: t(`about.event.${r.kind}`, { a: name(r.a), b: name(r.b) }) })), star && btn(t('map.setTarget'), () => { g.setTarget(star.id); g.closeOverlay(); }, 'small'));
    };
    const fill = () => {
      if (this.tab === 'atlas') { this.atlas.render(box); return; }
      if (this.tab === 'quests') { box.replaceChildren(this.col.quests()); return; } if (this.tab === 'colonies') { box.replaceChildren(this.col.colonies()); return; }
      const f = this.filter.trim().toLowerCase();
      if (this.tab === 'events') {
        const list = [...cat.events].reverse().map((r) => ({ r, text: `${t(`event.${r.kind}`)} ${objName(cat.lookup(`${r.sys}#0`)?.name ?? '')}`.toLowerCase() })).filter((x) => !f || x.text.includes(f)).slice(0, 150).map((x) => happened(x.r));
        box.replaceChildren(...(list.length ? list : [h('p', { text: t('journal.emptyEvents') })])); return;
      }
      const ids = this.tab === 'finds' ? g.journal.map((j) => j.id).reverse() : [...g.sim.visited.keys()].reverse();
      const rows: HTMLElement[] = [];
      for (const id of ids) {
        if (rows.length >= 150) break;
        const o = cat.lookup(id);
        if (!o || (f && !`${objName(o.name)} ${typeLabel(o)}`.toLowerCase().includes(f))) continue;
        const e = line(id, this.tab === 'finds'); if (e) rows.push(e);
      }
      box.replaceChildren(...(rows.length ? rows : [h('p', { text: t(this.tab === 'finds' ? 'journal.emptyFinds' : 'journal.emptyVisited') })]));
    };
    const search = h('input', { attr: { type: 'text', placeholder: t('journal.filter'), 'aria-label': t('journal.filter'), maxlength: '60' } }); search.value = this.filter;
    search.addEventListener('input', () => { this.filter = search.value; fill(); });
    fill();
    return h('div', { class: `side ${this.tab === 'atlas' ? 'broad' : ''}`, attr: { 'data-scroll': '', role: 'dialog', 'aria-label': t('journal.title') } }, h('header', {}, h('h2', { text: t('journal.title') }), btn(t('close'), () => g.closeOverlay(), 'small')),
      h('div', { class: 'chips' }, ...tabs.map((k) => h('button', { class: 'chip', text: k === 'quests' || k === 'colonies' ? word(`jr.${k}`) : k === 'atlas' ? t('journal.atlas') : `${t(('journal.' + k) as Key)} ${num(k === 'finds' ? g.journal.length : k === 'events' ? cat.events.length : g.sim.visited.size)}`, attr: { type: 'button', 'aria-pressed': String(this.tab === k) }, on: { click: () => { this.tab = k; g.ui.refreshPanels(); } } }))),
      this.tab !== 'atlas' && !own && h('div', { class: 'row' }, search), box);
  }
}
