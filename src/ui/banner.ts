import { len } from '../core/math';
import { OrbitState, WarpState } from '../flight/states';
import { warpTime } from '../flight/tuning';
import { surfaceDist, type Game } from '../game';
import { fmtDist, fmtTime, label, t } from '../i18n/i18n';
import { k as word } from './colony/words';
import { h, setText, show } from './dom';

/** The one place that says where the ship is going, who flies it, what it does right now and what comes after. */
export class Banner {
  readonly root = h('div', { class: 'going off', attr: { role: 'status' } });
  private who = h('small'); private name = h('b'); private now = h('span'); private then = h('small', { class: 'then' });
  constructor(private g: Game) { this.root.append(this.who, this.name, this.now, this.then); }
  update() {
    const { g } = this, { sim, route } = g, auto = g.autopilot.active, st = sim.state, o = sim.targetObj(), fight = g.colony.on && g.colony.x.fight.on;
    show(this.root, !!o && !g.overlay && (auto || !fight) && st.id !== 'dock'); if (!o) return; this.root.classList.toggle('auto', auto);
    const orbit = st instanceof OrbitState ? st : null, here = !!orbit?.settled && orbit.target === o.id, way = st instanceof WarpState ? st : orbit?.way ?? null, d = len(sim.relTo(o)), arrive = o.arrive || o.radius * 4;
    setText(this.who, t(auto ? 'nav.auto' : here ? 'nav.here' : 'nav.target')); setText(this.name, label(o));
    let now: string; const left = g.autopilot.left, scan = g.colony.on && g.colony.x.quests.scanning ? g.colony.x.quests.scan : 0;
    if (st.id === 'tunnel') now = t('state.tunnel');
    else if (here) now = scan > 0 ? t('nav.scan', { n: Math.floor(scan * 100) }) : left !== null ? t('nav.onward', { time: fmtTime(Math.ceil(left)) }) : orbit!.port ? t(orbit!.moored ? 'state.moored' : 'state.airlock') : `${t('state.orbit')} · ${fmtDist(Math.max(0, orbit!.r - (o.body?.belt ? 0 : o.radius)))}`;
    else if (way && Number.isFinite(way.eta)) now = [t('nav.warp', { time: fmtTime(Math.max(1, Math.ceil(way.eta))) }), way.target !== o.id ? t('nav.hole') : ''].filter(Boolean).join(' · ');
    else if (orbit && orbit.target === o.id) now = t(orbit.port ? 'state.airlock' : 'state.approach');
    else { const f = d > arrive * 1.3 ? g.career?.forecast(o.id) : null; now = [fmtDist(surfaceDist(o, d)), d > arrive * 1.3 ? t('hud.eta', { time: fmtTime(warpTime(Math.max(1, d - arrive), sim.scale, arrive, sim.pace, sim.push)) }) : '', f && f.need > 0.5 ? word(f.need > g.career!.ship.fuel ? 'route.fuelNo' : 'route.fuel', { n: Math.ceil(f.need) }) : ''].filter(Boolean).join(' · '); this.now.classList.toggle('bad', !!f && f.need > g.career!.ship.fuel); }
    if (here || way) this.now.classList.remove('bad'); setText(this.now, now);
    // What the route has after this stop.
    const next = route.current === o.id ? route.stops[route.index + 1] : undefined, no = next ? sim.cat.lookup(next) : null, more = route.stops.length - route.index - 2;
    show(this.then, !!no); if (no) setText(this.then, `${t('nav.then', { name: label(no) })}${more > 0 ? ` ${t('nav.more', { n: more })}` : ''}`);
  }
}
