import './style.css';
import { fmtDate, fmtTime, num, onLang, t, type Key } from '../i18n/i18n';
import type { Game, Overlay, Photo } from '../game';
import type { Quality } from '../launch';
import type { Shot } from '../save/album';
import type { SaveMode } from '../save/autosave';
import type { SaveData } from '../save/codec';
import { PORT } from '../career/colony';
import { btn, h, setText, show } from './dom';
import { ColonyHud } from './colony/hud';
import { JumpPanel, rescuePanel } from './colony/panels';
import { StationPanel } from './colony/station';
import { cr, k } from './colony/words';
import { Hud } from './hud';
import { MapUi } from './mapui';
import { JournalPanel, langChips, loadForm, Menu, RoutesPanel, saveFile } from './panels';

/** `important` messages are not lost while the screen is clean: they wait until the interface is back. */
interface ToastOpt { important?: boolean; cls?: string; small?: string; ms?: number; action?: [string, () => void] }

export class Ui {
  private hud: Hud; private menu: Menu; private routes: RoutesPanel; private journal: JournalPanel; private mapUi: MapUi;
  private col: ColonyHud; private station: StationPanel; private jump: JumpPanel; private dark = h('div', { class: 'blackout' });
  private toasts = h('div', { class: 'toasts', attr: { role: 'status' } }); private panel = h('div'); private startBox = h('div'); private modal = h('div');
  private waiting = h('div', { class: 'resume off', attr: { role: 'button', tabindex: '0' } });
  private photoLine = h('div', { class: 'photo-line off' }); private flashEl = h('div', { class: 'flash off' }); private clean = false; private photo = false; private later: [string, ToastOpt][] = [];
  private bar = h('i'); private troubleBox = h('div', { class: 'off', attr: { role: 'alert' } }); private troubleBar = h('i');
  /** Shaders are still being prepared: some things look simpler than they are. */
  private prepText = h('span'); private prepBar = h('i'); private prep = h('div', { class: 'prep off' }, this.prepText, h('div', { class: 'load' }, this.prepBar));
  private loading = true;

  constructor(private root: HTMLElement, private g: Game) {
    this.hud = new Hud(g); this.menu = new Menu(g); this.routes = new RoutesPanel(g); this.journal = new JournalPanel(g); this.mapUi = new MapUi(g);
    this.col = new ColonyHud(g); this.station = new StationPanel(g); this.jump = new JumpPanel(g); this.hud.root.prepend(this.col.root);
    show(this.hud.root, false);
    this.waiting.addEventListener('click', () => g.resume());
    root.append(this.hud.root, this.dark, this.panel, this.waiting, this.startBox, this.modal, this.toasts, this.photoLine, this.prep, this.flashEl, this.troubleBox);
    this.renderStart();
    // Switching the language redraws everything that is on the screen, at once.
    onLang(() => { this.texts(); this.renderStart(); this.showOverlay(this.g.overlay); this.modal.replaceChildren(); });
    document.addEventListener('fullscreenchange', () => { if (g.overlay === 'menu') this.refreshPanels(); });
    this.texts();
  }
  private texts() { document.title = t('title'); setText(this.waiting, t('prompt.click')); setText(this.photoLine, t('photo.keys')); setText(this.prepText, t('gfx.preparing')); this.hud.hint(); }

  // ---- Start screen ----
  progress(v: number) { this.bar.style.setProperty('--v', String(v)); }
  showStart() { this.loading = false; show(this.hud.root, false); this.renderStart(); show(this.startBox, true); }
  preparing(x: number | null) { show(this.prep, x !== null && !this.clean && !this.photo && (!this.g.overlay || this.g.mode !== 'play')); if (x !== null) this.prepBar.style.setProperty('--v', String(x)); }
  /** The picture is gone for a while. Says why and how far its return has come. */
  trouble(title: string | null, about = '', action?: [string, () => void]) {
    show(this.troubleBox, !!title); if (!title) return; this.troubleAt(0);
    this.troubleBox.replaceChildren(h('div', { class: 'veil menu dark' }, h('div', { class: 'dialog' }, h('h2', { text: title }), h('p', { text: about }), action ? h('div', { class: 'line' }, btn(action[0], action[1], 'main')) : h('div', { class: 'load' }, this.troubleBar))));
  }
  troubleAt(x: number) { this.troubleBar.style.setProperty('--v', String(x)); }
  hideStart() { show(this.startBox, false); show(this.hud.root, true); this.modal.replaceChildren(); }
  private renderStart() {
    const { g } = this;
    const acts = this.loading
      ? h('div', {}, h('div', { text: t('start.loading') }), h('div', { class: 'load' }, this.bar))
      : h('div', { class: 'acts' }, h('div', { class: 'modes' }, ...(['explore', 'colony'] as const).map((m) => this.modeCard(m))),
        h('div', { class: 'line' }, btn(t('start.load'), () => this.loadDialog()), btn(t('start.fullscreen'), () => void g.fullscreen())), h('div', { class: 'note', text: t('start.mouse') }), g.offer && this.safeNote(g.offer));
    this.startBox.replaceChildren(h('div', { class: 'start' }, h('h1', { text: t('title') }), h('div', { class: 'tag', text: t('tagline') }), acts, h('div', { class: 'foot' }, langChips(g))));
  }
  /** Both ways to play, each with its own progress. The one that was played last stands out. */
  private modeCard(m: SaveMode) {
    const { g } = this, s = g.saves.newest(m)?.data ?? null, last = g.settings.mode === m, body = s?.loc.body === PORT ? null : s?.loc.body ?? null;
    return h('section', { class: `mode ${last ? 'last' : ''}` }, h('h2', { text: t(`mode.${m}`) }), h('p', { text: t(`mode.${m}About`) }), h('small', { text: s ? t('start.lastSave', { date: fmtDate(s.date), place: g.placeName({ ...s.loc, body }).main }) : t('mode.never') }),
      h('div', { class: 'line' }, s && btn(t('start.continue'), () => g.enter(m, false), last ? 'main' : ''), btn(t('start.new'), () => (s ? this.confirmNew(s, m) : g.enter(m, true)), !s && last ? 'main' : '')));
  }
  /** The last launch has broken off, so this one is light. The player decides whether to go back. */
  private safeNote(q: Quality) {
    const name = t(('gfx.' + q.preset) as Key), b = btn(t('gfx.restore', { name }), () => { b.disabled = true; setText(b, t('gfx.applying')); void this.g.retry(q).then(() => this.renderStart()); }, 'small');
    return h('div', { class: 'note safe' }, h('div', { text: t('start.safe') }), b);
  }
  private dialog(title: string, ...body: (HTMLElement | string)[]) {
    const d = h('div', { class: 'dialog', attr: { role: 'dialog', 'aria-label': title, 'data-scroll': '' } }, h('h2', { text: title }), ...body);
    this.modal.replaceChildren(h('div', { class: 'veil menu asks', on: { click: (e) => { if (e.target === e.currentTarget) this.dismiss(); } } }, d));
    d.querySelector<HTMLElement>('button, textarea')?.focus();
  }
  /** Nothing that costs money or binds the player happens on the first click: here it is said once more what it is and what will be left. */
  confirm(o: { title: string; body: (HTMLElement | string)[]; yes: string; no?: string; go: () => void; can?: boolean; icon?: Element }) {
    const yes = btn(o.yes, () => { this.dismiss(); o.go(); }, 'main'); yes.disabled = o.can === false; this.dialog(o.title, ...o.body, h('div', { class: 'line' }, yes, btn(o.no ?? t('cancel'), () => this.dismiss())));
    if (o.icon) this.modal.querySelector('h2')!.prepend(o.icon);
    if (yes.disabled) this.modal.querySelectorAll<HTMLElement>('button')[1]?.focus();
  }
  tell(...a: Parameters<ColonyHud['tell']>) { this.col.tell(...a); }
  get track() { return this.col.track; }
  private confirmNew(s: SaveData, m: SaveMode) {
    this.dialog(`${t(`mode.${m}`)}: ${t('start.new')}`, h('p', { text: t('start.newConfirm', { visited: t('count.objects', { n: num(s.visited.length) }), time: fmtTime(s.playTime) }) }),
      h('div', { class: 'line' }, btn(t('start.newYes'), () => this.g.enter(m, true), 'main'), btn(t('cancel'), () => this.dismiss())));
  }
  private loadDialog() { this.dialog(t('start.load'), h('p', { text: t('save.codeAbout') }), loadForm(this.g)); }
  /** A place from the address of the page: the player decides whether to go there. */
  invite(d: SaveData) {
    const { g } = this, p = g.placeName(d.loc);
    this.dialog(t('link.title'), h('p', { text: [p.main, p.sub].filter(Boolean).join(' · ') }), h('p', { text: t('save.confirmShort') }),
      h('div', { class: 'line' }, btn(t('save.yesShort'), () => { this.dismiss(); try { g.load(d); } catch { this.toast(t('msg.badLink'), { important: true }); } }, 'main'), btn(t('cancel'), () => this.dismiss())));
  }
  /** One picture of the atlas. */
  showShot(s: Shot, name: string, url: string, known: boolean) {
    const { g } = this, o = s.id ? g.sim.cat.lookup(s.id) : null, seen = !!o && (!o.body || g.sim.cat.isVisible(o.body));
    this.dialog(name, h('img', { attr: { src: url, alt: name } }), h('p', { text: [s.place !== name && known && (seen || !s.id) ? s.place : '', fmtDate(s.date)].filter(Boolean).join(' · ') }),
      h('div', { class: 'line' }, seen && btn(t('map.setTarget'), () => { this.dismiss(); g.setTarget(s.id); g.closeOverlay(); }, 'main'), btn(t('close'), () => this.dismiss()), btn(t('atlas.remove'), () => void g.album.remove(s.key).then(() => { this.dismiss(); this.refreshPanels(); }))));
    this.modal.querySelector('.dialog')?.classList.add('shot');
  }
  /** Rescuers: darkness while they fly, then what it has cost. */
  blackout(on: boolean) { this.dark.classList.toggle('on', on); }
  towed(name: string, b: { paid: number; debt: number; lost: boolean; wreck: number }) {
    this.dialog(k(b.lost ? 'rs.lost' : 'rs.towed'), h('p', { text: [k('rs.where', { name }), b.paid || b.debt ? k(b.debt ? 'rs.billDebt' : 'rs.bill', { paid: cr(b.paid), debt: cr(b.debt) }) : '', b.wreck ? k('rs.wreck', { sum: cr(b.wreck) }) : ''].filter(Boolean).join(' ') }), h('div', { class: 'line' }, btn(t('ok'), () => this.dismiss(), 'main')));
  }
  /** Closes the topmost dialog. */
  dismiss(): boolean { const had = this.modal.childElementCount > 0; this.modal.replaceChildren(); return had; }

  // ---- In flight ----
  showOverlay(o: Overlay) {
    if (!o) this.modal.querySelector('.asks')?.remove();
    const keep = this.panel.querySelector('[data-scroll]')?.scrollTop ?? 0;
    const el = o === 'menu' ? this.menu.render() : o === 'routes' ? this.routes.render() : o === 'journal' ? this.journal.render() : o === 'debug' ? this.g.debug?.render() : o === 'station' ? this.station.render() : o === 'jump' ? this.jump.render() : o === 'rescue' ? rescuePanel(this.g) : o === 'map' ? this.mapUi.render() : null;
    this.panel.replaceChildren(...(el ? [el] : []));
    const s = this.panel.querySelector('[data-scroll]'); if (s) s.scrollTop = keep;
    this.toasts.classList.toggle('low', o === 'map'); this.toasts.classList.toggle('aside', o === 'station' || o === 'routes' || o === 'journal'); this.toasts.classList.remove('under');
    show(this.hud.root, this.g.mode === 'play' && o !== 'map' && o !== 'menu' && o !== 'station' && !this.photo);
    document.body.classList.toggle('no-cursor', this.clean && !o);
    if (!o && this.clean) this.toasts.replaceChildren();
  }
  refreshPanels() { const o = this.g.overlay; if (o && o !== 'map') this.showOverlay(o); }
  setWaiting(on: boolean) { show(this.waiting, on); }
  setClean(on: boolean) {
    this.clean = on; this.root.classList.toggle('bare', on); document.body.classList.toggle('no-cursor', on);
    if (on) this.toasts.replaceChildren(); else this.flush();
  }
  /** The one line that is still shown when the interface goes away. */
  /** What was said about the danger does not matter any more. */
  hush() { this.toasts.replaceChildren(); }
  farewell(text: string) { const e = h('div', { class: 'toast last', text }); this.toasts.replaceChildren(e); setTimeout(() => e.remove(), 1500); }
  setPhoto(p: Photo | null) {
    this.photo = !!p; show(this.photoLine, !!p?.line); show(this.hud.root, !p && this.g.mode === 'play' && !this.g.overlay);
    if (p) this.toasts.replaceChildren();
  }
  saveFile(b: Blob, name: string) { saveFile(b, name); }
  flash() { show(this.flashEl, false); void this.flashEl.offsetWidth; show(this.flashEl, true); setTimeout(() => show(this.flashEl, false), 420); }
  private flush() { const l = this.later; this.later = []; l.forEach(([a, b]) => this.toast(a, b)); }
  setFps(on: boolean) { this.hud.setFps(on); }
  holoRect() { return this.hud.holoRect(); }
  saved() { this.hud.saved(); }
  hint() { this.hud.hint(); }
  /** Canvas of the ship page, when it is open. */
  preview() { return this.g.overlay === 'menu' || this.g.overlay === 'station' ? this.modal.querySelector<HTMLCanvasElement>('canvas.preview') ?? this.panel.querySelector<HTMLCanvasElement>('canvas.preview') : null; }
  update(dt: number) {
    const o = this.g.overlay; if (o === 'map') this.mapUi.update(); else if (o === 'station') this.station.update(this.modal.childElementCount > 0); else if (o !== 'menu') { this.hud.update(dt); this.col.update(dt); this.toasts.classList.toggle('under', !o && this.col.noted); }
    if (o !== 'station') this.g.renderer.showing = null;
  }

  toast(text: string, o: ToastOpt = {}) {
    // A clean screen stays clean; panels opened over it work as usual.
    if (this.clean && !this.g.overlay && this.g.mode === 'play' && !this.photo) { if (o.important) this.later.push([text, o]); return; }
    if (this.photo && !o.important) return;
    const e = h('div', { class: `toast ${o.cls ?? ''}` }, h('div', {}, text, o.small ? h('small', { text: o.small }) : null), o.action && btn(o.action[0], () => { o.action![1](); e.remove(); }, 'small'));
    this.toasts.append(e);
    while (this.toasts.childElementCount > 3) this.toasts.firstElementChild!.remove();
    setTimeout(() => e.remove(), o.ms ?? 3600);
  }
}
