import type { Cue } from './audio/effects';
import type { Kind, Situation } from './audio/situation';
import { BANDS } from './career/ear';
import { Career } from './career/career';
import { Colonization } from './career/colonization';
import { DockState } from './career/dock';
import { WEAPONS, type FightEvent } from './career/fight';
import { TUNE } from './flight/tuning';
import { COMBAT, DOCK, SURVEY } from './career/balance';
import { fromSun, portId } from './career/colony';
import { scenery } from './career/world';
import { clamp, dot, len, norm, qFwd, qRight } from './core/math';
import type { FlightInput } from './flight/sim';
import type { Game } from './game';
import type { Obj } from './universe/types';
import { num, objName, t, type Key } from './i18n/i18n';
import { isScan } from './career/quests';
import { MAP_H, MAP_W } from './career/survey';
import { OrbitState } from './flight/states';
import type { SurveyView } from './bodies/survey';
import { questIcon } from './ui/colony/icons';
import { cr, questTitle, verdict } from './ui/colony/words';

/** Seconds of play in which the nearest deadline is heard, and of the hymn for a new colony. */
const HASTE = 90, HYMN = 36;
const THEMES: Record<string, Kind> = { pirates: 'fightPirates', ai: 'fightAi', hostile: 'fightHostile', aliens: 'fightAliens' };
/** Colonization as the player meets it: keys, messages, sounds, the camera and the music. The rules themselves live in src/career and know nothing of this. */
export class ColonyMode {
  readonly career: Career; readonly x: Colonization;
  on = false;
  /** Seconds of darkness left while the rescuers carry the ship. */
  private dark = 0; private home = ''; private bill: { paid: number; debt: number; lost: boolean; wreck: number } | null = null;
  /** Time left to read a verdict before the autopilot goes on, s. */
  private read = 0;
  private seed = 0; private alarm = 0; private pressed = false;
  /** Until when the hymn of a new colony is played, ms. */
  private hymn = 0;
  constructor(private g: Game) {
    const { sim, route } = g, career = this.career = new Career(sim, route), x = this.x = new Colonization(career), e = career.events;
    x.quests.aim = (id) => g.setTarget(id, false);
    x.antenna.search = (q) => g.pool.run<'signals'>({ kind: 'signals', ...q }).then((r) => r.list);
    x.fight.onEvent = (f, near) => this.fight(f, near);
    x.haul.onDeed = (act, _x, how = 0) => {
      if (act === 'beam' || act === 'transfer') this.cue(how > 0 ? 'beamDone' : 'off'); else this.cue(act === 'drop' ? 'release' : 'clamp');
      if (act === 'drop') this.say(how > 0.8 ? 'col.dropBest' : how > 0.35 ? 'col.dropGood' : 'col.dropFar');
      if (act === 'transfer' && how > 0) this.say('col.handed');
    };
    e.on('noFuel', ({ need }) => { g.autopilot.stop(); g.ui.toast(t('col.noFuel', { need: num(need), have: num(career.ship.fuel) }), { ms: 8000, small: t('col.noFuelHint'), important: true }); this.cue('error'); });
    e.on('fuel', ({ state }) => { g.ui.toast(t(state === 'low' ? 'col.fuelLow' : 'col.fuelEmpty'), { ms: 9000, small: t('col.fuelHint'), important: true }); this.cue('lowFuel'); });
    e.on('hit', ({ from, shield, hull }) => {
      const k = clamp((shield + hull) / 25), s = sim.director.spark; if (from === 'heat' || from === 'wave') return;
      if (shield > 0) { s.k = Math.min(1, s.k + 0.3 + 0.6 * k); s.from = from === 'weapon' ? x.fight.struck : g.sim.fwd; } if (hull > 0) this.cue('hullHit', 0.3 + 0.7 * k); else this.cue('shieldHit', 0.3 + 0.7 * k); g.shake(0.15 + 0.6 * k);
    });
    e.on('shield', ({ on }) => { if (!on) { g.ui.toast(t('col.shieldDown'), { ms: 5000 }); this.cue('shieldsDown'); } });
    e.on('hull', ({ state }) => { g.ui.toast(t(state === 'smoke' ? 'col.smoke' : 'col.alarm'), { ms: 7000, important: true }); this.cue(state === 'smoke' ? 'notice' : 'alarm'); });
    e.on('tow', ({ to, paid, debt, lost, wreck }) => { this.dark = 2.6; this.home = to; this.bill = { paid, debt, lost, wreck }; g.autopilot.stop(); g.closeOverlay(); g.ui.hush(); g.ui.blackout(true); this.cue(lost ? 'explosion' : 'tow'); if (lost) setTimeout(() => this.cue('tow'), 900); });
    e.on('docked', () => { this.cue('dock'); g.open('station'); g.saves.save(); });
    e.on('left', () => { g.saves.save(); });
    e.on('money', ({ sum }) => { if (sum > 0) this.cue('credits'); });
    e.on('rank', ({ rank }) => { g.ui.toast(t('col.rank', { rank: t(`rank.${rank}` as Key) }), { cls: 'find', small: t(`rank.${rank}.gives` as Key), ms: 8000, important: true }); this.cue('rank'); });
    e.on('quest', ({ quest: q, what }) => {
      const title = questTitle(g, q), sum = cr(x.quests.worth(q)); if (g.mode !== 'play') return;
      if (what === 'ready') {
        const v = isScan(q.kind) ? verdict(q) : null, to = t('col.q.report', { to: this.name(q.to) }); this.read = SURVEY.read; this.cue('scanDone');
        g.ui.tell(v ? { icon: questIcon(q.kind), head: title, title: v.head, text: v.text, foot: `${to} · ${sum}${v.found && q.bonus ? ` (${t('col.q.bonus')})` : ''}`, good: v.found } : { icon: questIcon(q.kind), head: title, title: t('col.q.half'), text: to, foot: sum });
      } else if (what === 'done') { if (!x.docked && g.sim.state.id !== 'dock') { g.ui.track.end(q, `+${sum}`); g.ui.tell({ icon: questIcon(q.kind), head: t('col.q.doneHead'), title, text: t('col.q.paid', { sum }), good: true }); } g.audio.outcome('won'); }
      else if (what === 'failed') { g.ui.track.end(q, t('col.q.failedNote'), true); g.ui.toast(t('col.q.failed', { title }), { ms: 8000, important: true }); g.audio.outcome('lost'); }
      else if (what === 'late') { g.ui.toast(t('col.q.late', { title }), { ms: 8000, important: true }); this.cue('notice'); } else if (what === 'step') this.cue('scan');
      g.ui.refreshPanels();
    });
    e.on('colony', ({ id, what }) => { if (what === 'raided') return; if (what === 'founded' && g.mode === 'play') { this.hymn = performance.now() + HYMN * 1000; g.audio.outcome('founded'); } const name = this.name(id); g.ui.toast(t(`col.now.${what}` as Key, { name }), { ms: 8000, cls: what === 'grown' || what === 'founded' ? 'find' : '', important: true }); g.ui.refreshPanels(); });
    e.on('ship', () => { this.dress(); g.ui.refreshPanels(); });
    e.on('dare', () => { g.ui.toast(t('col.dared'), { ms: 5000 }); });
    e.on('note', ({ key, vars, cue }) => { if (key === 'col.courier') g.autopilot.stop(); g.ui.toast(t(key as Key, vars), { ms: 6500 }); if (cue) this.cue(cue); });
  }
  private cue(c: Cue, k = 1) { if (this.on && this.g.mode === 'play') this.g.audio.cue(c, k); }
  private say(k: string, ms = 5000) { this.g.ui.toast(t(k as Key), { ms }); }
  private no(k: string) { this.say(k); this.cue('error'); }
  name(id: string) { const c = this.career.colonies.get(id); return c ? objName(c.name) : '?'; }

  // ---- Turning the mode on and off ----
  set(on: boolean) { if (on === this.on) return; this.on = on; const { map } = this.g; if (map) this.chart(on); if (on) this.career.install(); else { this.x.jump.close(); this.x.haul.stop(); this.career.remove(); this.g.autopilot.linger = TUNE.autopilotOrbit; } this.again(); }
  /** Stations and signals on the map belong to this mode only. */
  chart(on = this.on) {
    const { map } = this.g, { career: c, x } = this; map.ports = on ? () => c.living().map((y) => ({ id: portId(y.id), level: y.level, hostile: c.hostile(y.union), mine: y.mine })) : null;
    map.echoes = on ? () => (x.antenna.on && x.antenna.turning <= 0 ? x.antenna.fixes().filter((f) => f.stage !== 'orbit').sort((a, b) => b.power - a.power).filter((_f, i, all) => i < 4 || i >= all.length - 2).map((f) => ({ rel: f.rel, spread: f.spread, power: f.power })) : []) : null;
  }
  /** After a load or a new game: nothing of the earlier flight is left. */
  again() { this.dark = 0; this.hymn = 0; this.bill = null; this.pressed = false; this.x.loading = null; this.x.finished = []; if (this.x.antenna.on) this.x.antenna.toggle(); this.x.fight.stopAll(); this.g.ui?.blackout(false); this.worn = ''; this.dress(); }
  /** A game saved in a dock goes on in the dock. */
  wake() { const y = this.on ? this.career.station() : null; if (y && y.d < y.body.boundary * 0.95 && this.g.sim.state.id !== 'dock') { this.x.moor(y.c.id); this.g.rig.snap(this.g.sim); } }
  setDifficulty(d: 'easy' | 'normal' | 'none') { this.career.s.difficulty = d; if (d === 'none') this.x.fight.stopAll(); }
  private worn = '';
  /** The ship in the picture is always the one the player flies. */
  private dress() { const l = this.g.look(), k = JSON.stringify(l); if (k === this.worn) return; this.worn = k; this.g.renderer?.setShip(l); }

  // ---- Keys ----
  /** N: the station, or the rescuers when there is none. */
  dock() {
    const { g, x, career: c } = this, st = g.sim.state;
    if (st instanceof DockState) { if (st.phase === 'stay') this.leave(); else if ((c.s.done.docked ?? 0) > 0 || st.phase === 'out') st.skip(); return; } if (this.dark > 0 || st.id === 'tunnel') return;
    if (x.dock()) { g.autopilot.stop(); this.cue('auto'); g.ui.toast(t('col.docking'), { ms: 4000 }); return; }
    const at = c.station(), near = at && at.d < DOCK.range ? at : null; if (x.fight.on) { this.no(near ? 'col.no.dockFight' : 'col.no.callFight'); return; }
    if (near && c.welcome(near.c)) { this.no('col.no.dockNow'); return; }
    // A closed station is not a dead end: the rescuers come even there.
    if (near) this.no('col.no.dockHostile'); g.open('rescue');
  }
  /** The carrying of cargo is only to be looked at. */
  skipLoading() { if (!this.x.loading) return; this.x.loading = null; this.g.ui.refreshPanels(); }
  leave() { if (!this.x.docked) return; this.g.closeOverlay(); this.x.undock(); this.cue('undock'); }
  call() { this.g.closeOverlay(false); this.career.tow(false); }
  /** X goes down: what is nearest comes first, then the ability of the ship. */
  press() {
    const { x } = this; if (this.dark > 0) return; const d = x.haul.deed(); if (d?.long) { this.pressed = true; if (!d.no) this.cue('beam'); return; } if (x.haul.press()) return; this.ability();
  }
  private ability() {
    const { x, g, career: c } = this, st = g.sim.state.id; if (st === 'dock') return;
    if (c.ship.type === 'explorer') { x.antenna.toggle(); this.cue(x.antenna.on ? 'antennaOn' : 'antennaOff'); if (x.antenna.on) g.ui.hint(); }
    else if (c.ship.type === 'streamlined') { if (x.jump.to) { x.jump.close(); this.cue('off'); return; } const no = x.jump.refusal(); if (no) { g.ui.toast(t(`jump.no.${no}` as Key, { t: num(Math.ceil(x.jump.wait / 60)) })); this.cue('error'); } else g.open('jump'); }
    else if (c.ship.type === 'fighter') { const i = WEAPONS.indexOf(x.fight.weapon); this.weapon((i + 1) % WEAPONS.length); } else this.say('col.nothing', 3000);
  }
  open(to: string) { const no = this.x.jump.open(to); this.g.closeOverlay(); if (no) { this.no(`jump.no.${no}`); return; } this.cue('wormhole'); this.say('col.jumpOpen', 7000); }
  digit(i: number) { const { x, career: c } = this; if (c.ship.type === 'fighter') this.weapon(i); else if (x.antenna.on && BANDS[i]) { x.antenna.tune(BANDS[i]); this.cue('scan'); } }
  private weapon(i: number) { const w = WEAPONS[i]; if (!w) return; this.x.fight.choose(w); this.cue('click'); }
  /** F and the left button in a fight, or while the antenna listens. True: the key has done its work. */
  aim(next = false): boolean {
    const { x, g } = this, look = g.rig.q; if (x.fight.on && x.fight.foes.length) { x.fight.aim(look, next); return true; }
    const id = next ? null : this.calls(g.hover); if (id) { g.setTarget(id === g.sim.target ? null : id); return true; } return false;
  }
  /** The signal F would lock now. A star behind it gives way, a body of the present system does not. */
  calls(seen: Obj | null): string | null {
    const { x, g } = this, { antenna } = x; if (!this.on || !antenna.on || antenna.turning > 0 || x.fight.on || (seen && seen.sys === g.sim.loc.sys)) return null; const h = antenna.heard(g.rig.q); if (!h || h.level <= 0.45 || h.fix.stage === 'orbit') return null;
    return !seen || dot(norm(h.fix.rel), qFwd(g.rig.q)) > 0.98 ? antenna.target(g.rig.q) : null;
  }

  // ---- Every step ----
  /** The world stands still at a station, and while the rescuers are on their way. */
  get resting() { return this.dark > 0 || !!this.x.docked; }
  rest(dt: number) {
    if (this.dark > 0) { const was = this.dark; this.dark -= dt; if (was > 1.4 && this.dark <= 1.4) { this.x.moor(this.home); this.g.rig.snap(this.g.sim); this.g.closeOverlay(false); } if (this.dark <= 0) { this.dark = 0; this.g.ui.blackout(false); this.g.open('station'); if (this.bill) this.g.ui.towed(this.name(this.home), this.bill); this.bill = null; } return; }
    const was = !!this.x.loading; this.x.idle(dt); if (this.x.loading && !was) this.cue('load'); if (was && !this.x.loading) this.g.ui.refreshPanels(); if (!this.g.overlay) this.g.open('station');
  }
  step(dt: number, input: FlightInput, held: boolean, fire: boolean) {
    const { x, g, career: c } = this, look = g.rig.q; if (g.sim.state.id === 'tunnel') x.fight.stopAll(); this.read -= dt; g.autopilot.linger = x.quests.scanning || this.read > 0 || this.career.s.quests.some((q) => q.kind === 'mega' && !q.step && q.target === g.sim.target) ? 1e9 : 4; x.fight.most = g.renderer.presetName === 'minimum' ? COMBAT.few : COMBAT.most;
    if (this.pressed || x.haul.hold) { if (!held) this.pressed = false; x.haul.press2(held && this.pressed, dt); }
    if (fire && x.fight.on && x.fight.armed && x.fight.target) x.fight.fire(look);
    // In front of a map the fight waits.
    const was = x.fight.on; if (g.sim.halt && was) c.step(0); else x.step(dt, look); if (x.fight.on && !was) this.seed = Math.round(g.sim.playTime * 10) % 1e6;
    const low = c.ship.hull < c.traits.hull * 0.25; this.alarm = low ? this.alarm - dt : 0; if (low && this.alarm <= 0) { this.alarm = 6; this.cue('alarm', 0.7); } void input;
  }

  private fight(e: FightEvent, near = 0) {
    const { g, x } = this, k = clamp(1 - near / 9, 0.15, 1);
    if (e === 'laser' || e === 'missile' || e === 'torpedo') this.cue(e); else if (e === 'enemyShot') this.cue('enemyShot', k); else if (e === 'explosion') { this.cue('explosion', k); g.shake(0.35 * k); } else if (e === 'lock') this.cue('lockOn'); else if (e === 'empty') this.cue('click');
    else if (e === 'wave') { if (x.fight.wave === 0) { g.ui.toast(t(`foe.${x.fight.side}.here` as Key), { ms: 7000, small: t(x.fight.armed ? 'foe.fight' : 'foe.flee'), important: true }); this.cue('warning'); g.autopilot.stop(); } else if (x.fight.wave > 1) { this.say('foe.more', 4000); this.cue('notice'); } }
    else if (e === 'won') { g.ui.toast(t('foe.won'), { cls: 'find', small: t('foe.wreck'), ms: 7000 }); this.cue('arrive'); } else if (e === 'escaped') this.say('foe.escaped'); else if (e === 'lost') this.no('foe.lost');
  }

  // ---- For the picture, the camera and the music ----
  /** The net over the surface that is being surveyed. It fades away while the verdict is read. */
  survey(): SurveyView | null {
    const { x, g } = this, q = this.on ? x.quests.scanning ?? (this.read > -2 && g.sim.state instanceof OrbitState ? this.career.s.quests.find((y) => y.count > 0 && y.target === (g.sim.state as OrbitState).target) ?? null : null) : null, m = x.quests.mapOf(q); if (!m || m.body.key === 'm0') return null;
    return { id: m.body.id, seen: m.seen, w: MAP_W, h: MAP_H, version: m.version, at: m.at, reach: q === x.quests.scanning ? m.reach : 0, find: m.spotted ? m.find : null, on: q === x.quests.scanning ? 1 : clamp((this.read + 2) / 4) };
  }
  scene(traffic: number) { return this.on && this.g.sim.state.id !== 'tunnel' ? scenery(this.x, traffic) : null; }
  /** Below half of the hull the ship smokes, near its end it burns. */
  get wounds() { if (!this.on) return 0; const h = this.career.ship.hull / this.career.traits.hull; return h < 0.5 ? 0.35 + 0.65 * clamp(1 - h / 0.4) : 0; }
  /** Containers outside push the camera back. */
  get back() { return this.on ? 1 + 0.085 * this.career.cargo.length : 1; }
  situation(s: Situation): Situation {
    const { x, g } = this; if (!this.on) return s;
    if (x.fight.on) { const c = this.career; return { ...s, kind: THEMES[x.fight.side], seed: this.seed, near: 1, size: 1, second: 'void', share: 0, landing: null, signal: null, danger: clamp(1 - c.ship.hull / c.traits.hull) * 0.8 }; }
    if (performance.now() < this.hymn) return { ...s, kind: 'founding', seed: 0, near: 1, size: 1, second: 'void', share: 0, landing: null, signal: null };
    // The clock stands still at a station, and a quest that is late has nothing to hurry for.
    const left = x.docked ? [] : this.career.s.quests.map((q) => q.due - g.sim.playTime).filter((d) => d > 0), haste = left.length ? clamp(1 - Math.min(...left) / HASTE) : 0; s = { ...s, haste };
    const h = x.antenna.on && !x.antenna.turning ? x.antenna.heard(g.rig.q) : null; if (!h) return s; const { rel } = h.fix, voice = ({ mega: 'builders', life: 'life', exoplanets: 'exoplanets', minerals: 'minerals' } as const)[x.antenna.band];
    return { ...s, signal: { level: h.level, pan: clamp(dot(rel, qRight(g.rig.q)) / Math.max(len(rel), 1e-9), -1, 1), voice } };
  }
  /** Far from home the instruments get nervous when aliens may be near. */
  get uneasy() { const y = this.g.sim.system; return !!y && this.career.rank >= 3 && (y.gal > 0 || fromSun(y.pos) > 1000); }
}
