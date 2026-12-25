import { DOCKING } from '../../career/balance';
import { BANDS } from '../../career/ear';
import { WEAPONS } from '../../career/fight';
import { clamp, len, type V3 } from '../../core/math';
import type { Game } from '../../game';
import { OrbitState } from '../../flight/states';
import { fmtDist, fmtTime } from '../../i18n/i18n';
import { KM_PER_LY } from '../../space/units';
import { h, setText, show } from '../dom';
import { Tracker } from './tracker';
import { clock, colonyName, cr, k } from './words';

interface Pin { root: HTMLElement; name: HTMLElement; info: HTMLElement; shield: HTMLElement; hull: HTMLElement }
const bar = (cls: string) => { const i = h('i'), n = h('b'), t = h('span'); return { root: h('div', { class: `gauge ${cls}` }, t, h('div', {}, i), n), i, n, t }; };

/** The part of the flight display that only Colonization has. */
export class ColonyHud {
  readonly root = h('div', { class: 'col off' });
  private shield = bar('shield'); private hull = bar('hull'); private fuel = bar('fuel'); private perk = h('div', { class: 'perk' }); private dock = h('div', { class: 'perk' });
  /** Steps of the quest, and what happened to it last. */
  readonly track: Tracker; private note = h('div', { class: 'card-note off', attr: { role: 'status' } }); private noteAge = 0;
  private port = h('div', { class: 'deed port off' }); private portText = h('span');
  private money = h('b'); private rank = h('span'); private loan = h('div', { class: 'due' });
  private deed = h('div', { class: 'deed off' }); private deedText = h('span'); private deedBar = h('div', { class: 'load' }); private deedFill = h('i'); private drop = h('div', { class: 'drop off' }); private dropMark = h('i');
  private arms = h('div', { class: 'arms off' }); private slots: { root: HTMLElement; n: HTMLElement; t: HTMLElement; more: HTMLElement }[] = []; private armsNote = h('small'); private armsBar = h('i'); private armsLoad: HTMLElement;
  private lesson = h('div', { class: 'lesson off' }); private lessonText = h('span'); private lessonHead = h('b'); private hurt = h('div', { class: 'hurt' });
  private layer = h('div'); private pins: Pin[] = []; private rings: HTMLElement[] = [];
  private tick = 0; private lastHull = -1; private lastShield = -1; private flash = 0; private soft = 0;
  constructor(private g: Game) {
    this.track = new Tracker(g); this.port.append(h('div', {}, h('kbd', { text: 'N' }), this.portText));
    for (let i = 0; i < 4; i++) { const n = h('kbd', { text: String(i + 1) }), t = h('span'), more = h('b'), root = h('div', { class: 'slot' }, n, t, more); this.slots.push({ root, n, t, more }); }
    this.armsLoad = h('div', { class: 'load' }, this.armsBar); this.arms.append(h('div', { class: 'slots' }, ...this.slots.map((s) => s.root)), this.armsLoad, this.armsNote);
    this.deedBar.append(this.deedFill); this.drop.append(this.dropMark); this.deed.append(h('div', {}, h('kbd', { text: 'X' }), this.deedText), this.deedBar, this.drop); this.lesson.append(this.lessonHead, this.lessonText);
    this.root.append(this.hurt, this.layer, h('div', { class: 'purse' }, this.money, this.rank, this.loan), h('div', { class: 'vitals' }, this.dock, this.perk, this.shield.root, this.hull.root, this.fuel.root), h('div', { class: 'mid' }, this.port, this.deed, this.arms), h('div', { class: 'lead' }, this.track.root, this.lesson), this.note);
  }
  /** Something worth stopping for: a verdict, a finished quest. Stays for a while in the middle of the upper half. */
  tell(o: { icon?: Element; head: string; title: string; text: string; foot?: string; good?: boolean }, seconds = 9) { this.noteAge = seconds; this.note.className = `card-note ${o.good ? 'good-note' : ''}`; this.note.replaceChildren(o.icon ?? '', h('small', { text: o.head }), h('b', { text: o.title }), h('p', { text: o.text }), o.foot ? h('div', { class: 'foot', text: o.foot }) : ''); }
  get noted() { return this.noteAge > 0; }
  private pin(i: number): Pin {
    let p = this.pins[i]; if (p) return p; const name = h('span'), info = h('small'), shield = h('i'), hull = h('i'), root = h('div', { class: 'pin' }, h('em'), h('div', {}, name, info, h('div', { class: 'life' }, shield, hull)));
    p = { root, name, info, shield, hull }; this.pins.push(p); this.layer.append(root); return p;
  }
  update(dt: number) {
    const { g } = this, on = g.colony.on; show(this.root, on); if (!on) return; const { x, career: c } = g.colony, { sim } = g, r = g.renderer, W = window.innerWidth, H = window.innerHeight, { haul, fight, antenna } = x, st = sim.state.id, s = c.ship, tr = c.traits, free = !g.overlay && st !== 'tunnel';
    if (this.noteAge > 0 && free) this.noteAge -= dt; show(this.note, this.noteAge > 0 && free);
    this.tick -= dt; const slow = this.tick <= 0; if (slow) this.tick = 0.12;
    // A blow is seen at the edges of the screen: cold when the shield took it, hot when the hull did.
    if (this.lastHull >= 0) { if (s.hull < this.lastHull - 0.2) this.flash = Math.min(1, this.flash + 0.35 + (this.lastHull - s.hull) / 40); if (s.shield < this.lastShield - 1.5) this.soft = Math.min(1, this.soft + 0.25); } this.lastHull = s.hull; this.lastShield = s.shield;
    this.flash = Math.max(s.hull < tr.hull * 0.25 ? 0.22 + 0.1 * Math.sin(sim.playTime * 5) : 0, this.flash - dt * 1.6); this.soft = Math.max(0, this.soft - dt * 2.2); this.hurt.style.setProperty('--h', this.flash.toFixed(3)); this.hurt.style.setProperty('--s', (this.soft * (1 - this.flash)).toFixed(3));

    // Marks in the sky: enemies, those who are defended, and everything that can be picked up or handled.
    let n = 0; const f = (H / 2) / Math.tan((r.camera.fov * Math.PI) / 360);
    const put = (rel: V3, cls: string, size: number, name: string, info: string, life: { shield: number; hull: number; full: { shield: number; hull: number } } | null, edge: boolean) => {
      const p = r.project(rel), m = this.pin(n); let x0 = p.x * W, y0 = p.y * H, out = false; const pad = 40;
      if (!p.front || x0 < pad || x0 > W - pad || y0 < pad || y0 > H - pad) { if (!edge) return; let dx = x0 - W / 2, dy = y0 - H / 2; if (!p.front) { dx = -dx; dy = -dy; if (Math.hypot(dx, dy) < 1) dy = 1; } const q = (H * 0.34) / Math.hypot(dx, dy); // around the middle, where the eyes are, and not over the gauges
        x0 = W / 2 + dx * q; y0 = H / 2 + dy * q; out = true; m.root.style.setProperty('--a', `${Math.atan2(dy, dx)}rad`); }
      n++; show(m.root, true); const c0 = `pin ${cls}${out ? ' edge' : ''}`; if (m.root.className !== c0) m.root.className = c0; m.root.style.transform = `translate(${x0.toFixed(1)}px, ${y0.toFixed(1)}px)`; m.root.style.setProperty('--r', `${clamp((size / Math.max(len(rel), 1e-3)) * f * 0.75, 11, H * 0.3).toFixed(1)}px`);
      setText(m.name, name); setText(m.info, info); show(m.shield.parentElement!, !!life && !out); if (life) { m.shield.style.setProperty('--v', String(clamp(life.shield / Math.max(1, life.full.shield)))); m.hull.style.setProperty('--v', String(clamp(life.hull / Math.max(1, life.full.hull)))); }
    };
    if (free) {
      const locked = fight.target; for (const u of fight.foes) { const me = u === locked; put(u.p, me ? 'foe locked' : 'foe', u.size, me ? k(`foe.${u.kind}`) : '', me ? fmtDist(len(u.p)) : '', me ? u : null, true); } for (const u of fight.convoy) put(u.p, 'ally', u.size, k('foe.hauler'), '', u, true);
      const near = haul.deed(); for (const y of haul.near) if (!y.x.fixed) put(y.rel, near?.thing === y.x ? 'thing on' : 'thing', 0.06, k(`thing.${y.x.kind}`), fmtDist(y.d), null, y.d < 60 && !fight.on); const o = c.cargo.some((y) => y.kind === 'module') ? haul.outlines().sort((a, b) => a.d - b.d)[0] : null; if (o) put(o.rel, 'thing on', 0.12, k('thing.place'), fmtDist(o.d), null, true);
      if (haul.courier && !haul.courier.done) put(haul.courier.p, 'thing on', 0.07, k('thing.courier'), fmtDist(len(haul.courier.p)), null, true); if (x.jump.to) { const w = x.jump.rel(); if (len(w) > 0) put(w, 'thing on', 1, k('type.wormhole'), colonyOr(g, x.jump.to), null, true); }
    }
    for (let i = n; i < this.pins.length; i++) show(this.pins[i].root, false);

    // What the antenna hears: a wide ring far away, a smaller one closer, a mark at the end.
    let m = 0; if (free && antenna.on && antenna.turning <= 0) for (const x0 of antenna.fixes()) {
      const p = r.project(x0.rel); if (!p.front) continue; const e = this.rings[m] ?? this.layer.appendChild(h('div', { class: 'ring' })); this.rings[m] = e; m++; const rad = x0.spread ? clamp(Math.tan(Math.min(1.2, x0.spread)) * f, 16, H * 0.7) : 18; e.className = `ring ${x0.stage}${x0.signal.quest ? ' quest' : ''}`; e.style.transform = `translate(${(p.x * W).toFixed(1)}px, ${(p.y * H).toFixed(1)}px)`; e.style.setProperty('--r', `${rad.toFixed(1)}px`); e.style.opacity = String(0.25 + 0.6 * clamp(x0.power));
    }
    for (let i = m; i < this.rings.length; i++) show(this.rings[i], false);

    // The X key: what it does here and how far it has come.
    // When it cannot be done, the reason stands there instead: the key does not reach the ability of the ship either.
    const d = free ? haul.deed() : null, what = d && !d.no ? d : null; show(this.deed, !!d); this.deed.classList.toggle('no', !!d?.no); if (d?.no) { setText(this.deedText, k(d.no)); show(this.deedBar, false); show(this.drop, false); }
    if (what) { setText(this.deedText, k(`deed.${what.act}`)); show(this.deedBar, what.long); this.deedFill.style.setProperty('--v', String(clamp(haul.hold))); show(this.drop, what.act === 'drop'); this.dropMark.style.setProperty('--v', String(haul.mark)); }
    if (fight.on) this.armsBar.style.setProperty('--v', String(clamp(fight.weapon === 'laser' ? fight.energy : fight.aiming)));
    if (!slow) return;
    this.track.update(free);

    // What is whole is not worth a look: the shield and the hull show themselves when they suffer or when somebody shoots.
    const calm = !fight.on && c.danger < 0.2; show(this.shield.root, !calm || s.shield < tr.shield * 0.995); show(this.hull.root, !calm || s.hull < tr.hull * 0.995);
    for (const [b, a, full, key] of [[this.shield, s.shield, tr.shield, 'shield'], [this.hull, s.hull, tr.hull, 'hull'], [this.fuel, s.fuel, tr.tank, 'fuel']] as const) { setText(b.t, k(`col.${key}`)); setText(b.n, String(Math.max(0, Math.round(a)))); b.i.style.setProperty('--v', String(clamp(a / full))); b.root.classList.toggle('low', a < full * (key === 'shield' ? 0.12 : 0.25)); }
    setText(this.money, cr(c.s.credits)); setText(this.rank, k(`rank.${c.rank}`)); const l = c.s.loan; show(this.loan, !!l && !l.quest); if (l && !l.quest) { const t0 = l.due - sim.playTime; setText(this.loan, `${k('hud.back')}: ${colonyName(g, l.home)} · ${t0 > 0 ? clock(t0) : k('hud.late')}`); this.loan.classList.toggle('bad', t0 < 60); }
    const wait = x.jump.wait, p = s.type === 'explorer' ? k(antenna.on ? 'perk.explorerOn' : 'perk.explorer') : s.type === 'streamlined' ? (x.jump.to ? k('perk.streamlinedOn') : wait > 0 ? k('perk.streamlinedWait', { t: fmtTime(wait) }) : k('perk.streamlined')) : s.type === 'industrial' ? k('perk.industrial', { a: c.cargo.length, b: DOCKING.places }) : k('perk.fighter'); setText(this.perk, s.type === 'industrial' ? p : `X  ${p}`);
    // The airlock is offered where the eyes are. The rescuers are mentioned only to those who may need them.
    const at = c.station(), can = c.canDock && !!at && at.d < 24 && !x.jump.to, bad = s.fuel < tr.tank * 0.15 || s.hull < tr.hull * 0.25, off = g.autopilot.active && !(sim.state instanceof OrbitState && sim.state.port && sim.state.settled); show(this.port, free && can && !d && !off); if (can) setText(this.portText, k('hud.dock', { name: colonyName(g, at!.c.id) }));
    setText(this.dock, `N  ${k('hud.call')}`); show(this.dock, bad && !can && st !== 'dock' && st !== 'tunnel' && !fight.on); show(this.perk, st === 'cruise' && !g.autopilot.active && !fight.on && (!d || s.type === 'industrial') || antenna.on || !!x.jump.to);
    // Whoever has let the autopilot fly does not need to hear which keys to hold.
    const said = free && !fight.on ? x.lesson() : null, lesson = said && g.autopilot.active && !['lesson.scan', 'lesson.dock', 'lesson.fuel'].includes(said) ? null : said; show(this.lesson, !!lesson); if (lesson) { setText(this.lessonHead, k('lesson.title')); setText(this.lessonText, k(lesson)); }

    // Weapons in a fight, bands of the antenna otherwise.
    const listen = antenna.on && !fight.on, scan = c.s.quests.length ? 0 : antenna.scan; show(this.arms, free && (fight.on || listen || scan > 0 || c.danger > 0.5 || c.daring || g.colony.uneasy)); show(this.armsLoad, fight.on ? fight.armed : scan > 0 || c.danger > 0.5); if (!fight.on) this.armsBar.style.setProperty('--v', String(clamp(scan > 0 ? scan : c.danger / 8)));
    const names = fight.on && fight.armed ? WEAPONS.map((w, i) => ({ text: k(`weapon.${w}`), on: fight.weapon === w, more: i ? String(s.ammo[i - 1]) : '' })) : listen ? BANDS.map((b) => ({ text: k(`band.${b}`), on: antenna.band === b, more: '' })) : [];
    this.slots.forEach((e, i) => { const y = names[i]; show(e.root, !!y); if (y) { setText(e.t, y.text); setText(e.more, y.more); e.root.classList.toggle('on', y.on); } });
    const heard = listen && antenna.turning <= 0 ? antenna.heard(g.rig.q) : null, fix = heard && heard.level > 0.3 ? heard.fix : null;
    setText(this.armsNote, fight.on ? [fight.waves + fight.wave > 1 ? k('hud.wave', { n: fight.wave, total: fight.wave + fight.waves }) : '', fight.quest && (fight.quest.kind === 'defense' || fight.quest.kind === 'escort') ? `${k('hud.guard')} ${Math.round(fight.guarded * 100)}%` : '', !fight.armed ? k('hud.fleeHint') : fight.target ? k('hud.fireHint') : k('hud.lockHint')].filter(Boolean).join(' · ')
      : antenna.scan > 0 ? k('ear.scan') : listen ? (antenna.turning > 0 ? k('ear.turning') : fix ? `${k(`ear.${fix.stage}`, { d: fmtDist(fix.ly * KM_PER_LY) })}${(g.colony.calls(g.hover) ?? g.sim.target) !== g.sim.target ? ` · ${k('ear.lock')}` : ''}` : antenna.busy ? k('ear.busy') : antenna.fixes().length ? '' : k('ear.none', { d: fmtDist(antenna.radius * KM_PER_LY) })) : c.daring ? k('hud.charged') : c.danger > 0.5 ? k('hud.heat') : g.colony.uneasy ? k('hud.uneasy') : '');
  }
}
const colonyOr = (g: Game, id: string) => { const c = g.colony.career.colony(id.split('#')[0]); return c ? colonyName(g, c.id) : ''; };
