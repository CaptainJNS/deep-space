import { clamp, len, type V3 } from '../core/math';
import { limitFactor } from '../flight/tuning';
import { OrbitState } from '../flight/states';
import { fmtDist, fmtSpeed, label, t, typeLabel, type Key } from '../i18n/i18n';
import { surfaceDist, type Game } from '../game';
import type { Obj } from '../universe/types';
import { Banner } from './banner';
import { h, setText, show } from './dom';

interface Mark { root: HTMLElement; name: HTMLElement; info: HTMLElement; id: string }

/** Flight display: numbers, markers, warnings. */
export class Hud {
  readonly root = h('div', { class: 'hud' });
  private where = h('b'); private whereSub = h('span');
  private speed = h('div', { class: 'val' }); private state = h('div', { class: 'state' }); private note = h('div', { class: 'note' });
  private holo = h('div', { class: 'holo' }); private holoText = h('span');
  private hintEl = h('div', { class: 'hint' }); private reticle = h('div', { class: 'reticle' }); private nose = h('div', { class: 'nose' });
  private alert = h('div', { class: 'alert off' }); private alertMain = h('b'); private alertSub = h('span');
  private savedEl = h('div', { class: 'saved' }); private fpsEl = h('div', { class: 'fps off' });
  private banner: Banner;
  private layer = h('div'); private marks: Mark[] = [];
  private hintFor = ''; private hintAge = 0; private savedAge = 9; private tick = 0; private limit = -1; private limitAge = 9;

  constructor(private g: Game) {
    this.banner = new Banner(g);
    this.alert.append(this.alertMain, this.alertSub);
    this.holo.append(this.holoText);
    this.root.append(this.layer, this.reticle, this.nose,
      h('div', { class: 'where' }, this.where, this.whereSub),
      h('div', { class: 'speed' }, this.state, this.speed, this.note),
      this.holo, this.hintEl, this.banner.root, this.alert, this.fpsEl, this.savedEl);
    this.alert.setAttribute('role', 'status');
  }
  holoRect() {
    const r = this.holo.getBoundingClientRect();
    return r.width > 0 ? { x: r.left, y: window.innerHeight - r.bottom, size: r.width } : null;
  }
  setFps(on: boolean) { show(this.fpsEl, on); }
  saved() { this.savedAge = 0; }
  hint() { this.hintAge = 0; this.hintFor = ''; }

  private mark(i: number): Mark {
    let m = this.marks[i];
    if (!m) {
      const name = h('span'), info = h('small'), root = h('div', { class: 'mark' }, h('i'), h('div', {}, name, info));
      m = { root, name, info, id: '' }; this.marks.push(m); this.layer.append(root);
    }
    return m;
  }
  update(dt: number) {
    const { g } = this, { sim } = g, r = g.renderer, W = window.innerWidth, H = window.innerHeight, st = sim.state;
    const tunnel = st.id === 'tunnel';
    this.savedAge += dt; this.savedEl.classList.toggle('on', this.savedAge < 1.2);
    // Markers follow every frame, text is refreshed a few times a second.
    this.tick -= dt;
    const slow = this.tick <= 0;
    if (slow) this.tick = 0.1;

    const aim = r.project(g.aimDir());
    show(this.reticle, aim.front && !tunnel && !g.overlay);
    this.reticle.style.transform = `translate(${aim.x * W}px, ${aim.y * H}px)`;

    // While the engines push, a small marker shows where the nose points if the player looks elsewhere.
    const f = sim.fwd, look = g.aimDir(), apart = f[0] * look[0] + f[1] * look[1] + f[2] * look[2] < 0.9985, np = r.project(f);
    let nx = (np.x - 0.5) * W, ny = (np.y - 0.5) * H;
    if (!np.front) { nx = -nx; ny = -ny; }
    const over = Math.max(Math.abs(nx) / (W / 2 - 22), Math.abs(ny) / (H / 2 - 22), np.front ? 0 : 1e-3), out = !np.front || over > 1;
    if (out) { nx /= over; ny /= over; }
    show(this.nose, apart && g.pushing && st.id === 'cruise' && !g.overlay);
    this.nose.classList.toggle('out', out);
    this.nose.style.transform = `translate(${W / 2 + nx}px, ${H / 2 + ny}px)`;

    if (this.limit !== sim.limit) { if (this.limit >= 0 && st.id === 'cruise') this.limitAge = 0; this.limit = sim.limit; }
    this.limitAge += dt;

    let n = 0;
    /** Puts a marker at a direction, on the edge of the screen if it is out of view. */
    const taken: [number, number][] = [];
    const pin = (rel: V3, id: string, cls: string, rad: number, name: () => string, info: () => string, clampEdge: boolean) => {
      const p = r.project(rel), m = this.mark(n);
      let x = p.x * W, y = p.y * H, edge = false;
      const pad = 34;
      if (!p.front || x < pad || x > W - pad || y < pad || y > H - pad) {
        if (!clampEdge) return;
        let dx = x - W / 2, dy = y - H / 2;
        if (!p.front) { dx = -dx; dy = -dy; if (Math.hypot(dx, dy) < 1) dy = 1; }
        // On a ring around the middle: there the eyes are, and nothing else is written there.
        const k = (H * 0.34) / Math.max(Math.hypot(dx, dy), 1e-6);
        x = W / 2 + dx * k; y = H / 2 + dy * k; edge = true; m.root.style.setProperty('--a', `${Math.atan2(dy, dx)}rad`);
      }
      // What fills the view does not need a ring around it.
      if (cls === 'target' && !edge && rad > H * 0.2) return;
      // Away from the middle of the view the bodies around are dots without names: a look at them brings the names.
      const quiet = !cls && !edge && Math.hypot(x - W / 2, y - H / 2) > H * 0.27;
      // Names on top of each other cannot be read: the first one is the most important one.
      if (!edge && !quiet && taken.some((q) => Math.abs(q[0] - x) < 120 && Math.abs(q[1] - y) < 26)) { if (cls !== 'target') return; } if (!quiet) taken.push([x, y]);
      n++;
      show(m.root, true);
      const c = `mark ${cls}${edge ? ' edge' : ''}${quiet ? ' quiet' : ''}${edge && x > W * 0.6 ? ' left' : ''}${sim.visited.has(id) ? ' visited' : ''}`;
      if (m.root.className !== c) m.root.className = c;
      m.root.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; m.root.style.setProperty('--r', `${rad}px`);
      if (slow || m.id !== id + cls) { m.id = id + cls; setText(m.name, name()); setText(m.info, edge ? '' : info()); }
    };
    const put = (o: Obj, cls: string, info: string | null, clampEdge: boolean) => {
      const rel = sim.relTo(o), d = len(rel), rad = o.body?.belt || d < o.radius ? 18 : clamp((o.radius / Math.max(d, 1)) / (r.camera.fov * Math.PI / 180) * H * 1.08, 13, H * 0.42);
      pin(rel, o.id, cls, rad, () => label(o), () => info ?? fmtDist(surfaceDist(o, d)), clampEdge);
    };
    if (!tunnel) {
      // Where the onboard computer has noticed something
      const seen = sim.director.notice(); if (seen && len(seen.rel) > 0) pin(seen.rel, 'notice', 'event', 16, () => t(`event.${seen.kind}`), () => '', true);
      const target = sim.targetObj(), shown = new Set<string>();
      if (target) {
        shown.add(target.id);
        // Around the target itself a mark says nothing new: the line at the top does.
        if (!(st instanceof OrbitState && st.settled && st.target === target.id)) put(target, 'target', null, true);
      }
      const next = g.route.current;
      if (next && !target && !shown.has(next)) { const o = sim.cat.lookup(next); if (o) { shown.add(next); put(o, 'target', null, true); } }
      // In a fight and in front of an opened wormhole the sky has no names.
      const calm = !(g.colony.on && (g.colony.x.fight.on || g.colony.x.jump.to));
      if (calm && g.hover && g.dwell > 0.45 && g.still < 5 && !shown.has(g.hover.id)) { shown.add(g.hover.id); put(g.hover, 'hover', `${typeLabel(sim.cat.resolve(g.hover.id) ?? g.hover)} · ${fmtDist(surfaceDist(g.hover, len(sim.relTo(g.hover))))}`, false); }
      // Names of the bodies around
      const sys = sim.system;
      if (calm && sys && st.id !== 'warp') {
        const near = sim.loc.body ? sys.byKey.get(sim.loc.body) : undefined, family = near?.parent ?? near?.key;
        for (const b of sys.bodies) {
          if (n > 22 || b.belt || b.nova || !sim.cat.isVisible(b) || shown.has(b.id)) continue;
          if (b.parent && b.parent !== family) continue;
          const o = sim.cat.bodyObj(sys, b), d = len(sim.relTo(o));
          if (b.radius / d > 0.22) continue;
          put(o, '', null, false);
        }
      }
    }
    for (let i = n; i < this.marks.length; i++) show(this.marks[i].root, false);

    // Warnings
    const dg = sim.danger, on = dg.phase !== 'none' && !g.overlay;
    show(this.alert, on);
    if (on) { this.alert.className = `alert ${dg.phase}`; setText(this.alertMain, t(('alert.' + dg.phase) as Key)); setText(this.alertSub, t('alert.distance', { d: fmtDist(dg.distance) })); }

    if (!slow) return;
    this.banner.update();
    const place = g.placeName(); setText(this.where, place.main); setText(this.whereSub, place.sub);
    const orbit = st instanceof OrbitState ? st : null;
    let s: string;
    if (tunnel) s = t('state.tunnel');
    else if (orbit?.way && Number.isFinite(orbit.way.eta)) s = t('state.warp');
    else if (orbit) s = t(orbit.port ? (orbit.moored ? 'state.moored' : 'state.airlock') : orbit.settled ? 'state.orbit' : 'state.approach');
    else if (st.id === 'warp') s = t('state.warp');
    else if (sim.halt && sim.speed > 0) s = t('state.halt');
    else s = t(sim.skim > 0.35 ? 'state.skim' : g.boosting ? 'state.boost' : 'state.cruise');
    setText(this.state, s);
    setText(this.speed, tunnel ? '∞' : fmtSpeed(sim.speed));
    let note = '';
    if (orbit?.settled) { const o = sim.cat.lookup(orbit.target); if (o) note = `${t('hud.altitude')} ${fmtDist(Math.max(0, orbit.r - (o.body?.belt ? 0 : o.radius)))}`; }
    else if (this.limitAge < 1.1) note = `${t('hud.limit')} ${Math.max(0.1, limitFactor(sim.limit) * 100).toFixed(sim.limit < 0.67 ? 1 : 0)}%`;
    setText(this.note, note);
    setText(this.fpsEl, `${Math.round(g.fps)} FPS · ${r.size.w}×${r.size.h}`);
    setText(this.savedEl, t('hud.saved'));

    // In Colonization a line of its own tells what the keys do.
    this.root.classList.toggle('busy', g.colony.on); this.root.classList.toggle('fight', g.colony.on && g.colony.x.fight.on);
    let key: Key = 'hint.cruise';
    if (g.autopilot.active) key = 'hint.auto'; else if (orbit) key = 'hint.orbit'; else if (st.id === 'warp') key = 'hint.warp'; else if (g.route.current) key = 'hint.route'; else if (sim.target) key = 'hint.target';
    if (key !== this.hintFor) { this.hintFor = key; this.hintAge = 0; }
    this.hintAge += 0.1; setText(this.hintEl, t(key).replaceAll(' · ', '\u00a0· ')); this.hintEl.classList.toggle('dim', this.hintAge > (key === 'hint.cruise' ? 22 : 12) || tunnel || !!g.overlay);
  }
}
