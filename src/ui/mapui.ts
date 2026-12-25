import { len } from '../core/math';
import { portId } from '../career/colony';
import { warpTime } from '../flight/tuning';
import { fmtDist, fmtTime, objName, t, typeLabel, type Key } from '../i18n/i18n';
import { surfaceDist, type Game } from '../game';
import { CATEGORIES, type MapNode, type ScaleName } from '../navigation/map';
import { secretsFound } from '../universe/catalog';
import { colonyLine, k as word } from './colony/words';
import { btn, h, setText, show } from './dom';

/** Controls and labels over the full-screen map. The picture itself is drawn by MapView. */
export class MapUi {
  root = h('div', { class: 'map' });
  private labels: HTMLElement[] = []; private layer = h('div'); private card = h('div', { class: 'card off' }); private scaleChips = new Map<ScaleName, HTMLElement>(); private info = h('span');
  private cardFor = ''; private hover: MapNode | null = null;
  constructor(private g: Game) {}
  render(): HTMLElement {
    const m = this.g.map; this.labels = []; this.cardFor = ''; this.layer = h('div'); this.scaleChips.clear();
    const scales = (['system', 'local', 'galaxy', 'universe'] as const).map((s) => {
      const c = h('button', { class: 'chip', text: t(('map.scale.' + s) as Key), attr: { type: 'button', 'aria-pressed': 'false' }, on: { click: () => m.setScale(s) } });
      this.scaleChips.set(s, c); return c;
    });
    const open = secretsFound(this.g.sim.cat).length > 0, filters = CATEGORIES.filter((c) => (c !== 'finds' || open) && (c !== 'colonies' || this.g.colony.on)).map((c) => h('button', { class: 'chip', text: t(('filter.' + c) as Key), attr: { type: 'button', 'aria-pressed': String(m.filters.has(c)) }, on: { click: (e) => {
      if (m.filters.has(c)) m.filters.delete(c); else m.filters.add(c);
      (e.currentTarget as HTMLElement).setAttribute('aria-pressed', String(m.filters.has(c)));
    } } }));
    const root = h('div', { class: 'map', attr: { role: 'dialog', 'aria-label': t('map.title') } }, this.layer,
      h('div', { class: 'bar top' }, h('h2', { text: t('map.title') }), h('div', { class: 'chips' }, ...scales), this.g.colony.on && this.finder(), btn(t('close'), () => this.g.closeOverlay(), 'small')),
      this.card, h('div', { class: 'bar bottom' }, h('div', { class: 'chips', attr: { 'aria-label': t('map.filters'), role: 'group' } }, ...filters), this.info));
    let drag: { x: number; y: number; moved: number } | null = null;
    root.addEventListener('pointerdown', (e) => { if (e.target !== root && e.target !== this.layer) return; drag = { x: e.clientX, y: e.clientY, moved: 0 }; root.setPointerCapture(e.pointerId); });
    root.addEventListener('pointermove', (e) => {
      if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; m.rotate(dx, dy); }
      this.hover = m.pick(e.clientX, e.clientY);
      root.style.cursor = drag ? '' : this.hover ? 'pointer' : '';
    });
    root.addEventListener('pointerup', (e) => { if (drag && drag.moved < 6) m.selected = m.pick(e.clientX, e.clientY)?.id ?? null; drag = null; });
    this.root = root;
    return root;
  }
  /** Finds a colony by its name, on the whole map. */
  private finder(): HTMLElement {
    const { g } = this, list = h('div', { class: 'found-list off' }), i = h('input', { attr: { type: 'text', maxlength: '40', placeholder: word('map.find'), 'aria-label': word('map.find') } });
    const go = (id: string) => { const o = g.sim.cat.lookup(id); if (!o) return; g.map.filters.add('colonies'); g.map.selected = id; g.map.dist = Math.min(9e8 * 9.46e12, Math.max(len(g.sim.relTo(o)) * 1.3, g.sim.loc.sys === o.sys ? 0 : 30 * 9.46e12)); i.value = objName(o.name); show(list, false); };
    const fill = () => { const f = i.value.trim().toLowerCase(), all = g.colony.career.living().map((c) => ({ c, name: objName(c.name) })).filter((x) => x.name.toLowerCase().includes(f)).slice(0, 9); list.replaceChildren(...all.map(({ c, name }) => h('button', { attr: { type: 'button' }, on: { click: () => go(portId(c.id)) } }, h('b', { text: name }), h('small', { text: colonyLine(c) })))); show(list, all.length > 0); };
    i.addEventListener('input', fill); i.addEventListener('focus', fill); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { list.querySelector('button')?.click(); i.blur(); } }); i.addEventListener('blur', () => setTimeout(() => show(list, false), 200));
    return h('div', { class: 'finder' }, i, list);
  }
  /** What Colonization adds about a place: the colony, its prices as they were seen last, and the fuel for the way. */
  private more(id: string): (HTMLElement | null)[] {
    const { career: c } = this.g.colony; if (!this.g.colony.on) return []; const at = c.colony(id.split('#')[0]), own = at && id === portId(at.id), f = c.forecast(id), seen = own ? c.s.seen[at.id] : null, have = String(Math.round(c.ship.fuel)), n = (x: number) => String(Math.ceil(x));
    return [own ? h('span', { text: colonyLine(at) }) : null, f && f.need > 0.5 ? h('span', { class: f.enough ? '' : 'bad', text: f.need > c.ship.fuel ? word('map.fuelNo', { n: n(f.need), have }) : !f.enough ? word('map.fuelEdge', { n: n(f.need), have, more: n(f.further) }) : word('map.fuel', { n: n(f.need), have }) }) : null,
      own ? seen ? h('div', { class: 'prices' }, h('small', { text: word('map.prices', { t: fmtTime(Math.max(0, this.g.sim.playTime - seen.at)) }) }), ...Object.entries(seen.list).map(([g, v]) => h('small', { text: word('map.pricesRow', { good: word(`good.${g}`), buy: v[0] ? String(Math.round(v[0])) : '–', sell: v[1] ? String(Math.round(v[1])) : '–' }) }))) : h('span', { text: word('map.noPrices') }) : null];
  }
  update() {
    const { g } = this, m = g.map, { sim } = g;
    const s = m.scaleName(); this.scaleChips.forEach((c, k) => c.setAttribute('aria-pressed', String(k === s)));
    setText(this.info, `${fmtDist(m.dist)} · ${t('map.hint')}`);
    // Labels: important ones first, none on top of another
    const boxes: [number, number, number, number][] = []; let n = 0;
    const free = (x: number, y: number, w: number) => { for (const b of boxes) if (x < b[2] && x + w > b[0] && y < b[3] && y + 17 > b[1]) return false; boxes.push([x, y, x + w, y + 17]); return true; };
    const place = (text: string, x: number, y: number, cls: string, force = false) => {
      const w = text.length * 7.4 + 14; if (!free(x + 9, y - 9, w) && !force) return;
      let e = this.labels[n]; if (!e) { e = h('div'); this.labels.push(e); this.layer.append(e); }
      n++; const c = 'lbl ' + cls; if (e.className !== c) e.className = c; setText(e, text); e.style.transform = `translate(${(x + 10).toFixed(1)}px, ${(y - 10).toFixed(1)}px)`;
    };
    const nodes = m.nodes.filter((x) => x.visible).sort((a, b) => b.rank - a.rank);
    const vis = (x: MapNode) => (x.visited ? ' visited' : '');
    for (const x of nodes) if (x.id === m.selected || x.id === sim.target) place(objName(x.name), x.x, x.y, 'sel' + vis(x), true);
    if (this.hover) { const x = nodes.find((y) => y.id === this.hover!.id); if (x && x.id !== m.selected) place(objName(x.name), x.x, x.y, 'you' + vis(x), true); }
    for (const x of nodes) { if (n > 46) break; if (x.id === m.selected || x.id === sim.target || x.id === this.hover?.id || x.rank < 24) continue; place(objName(x.name), x.x, x.y, vis(x)); }
    for (let i = n; i < this.labels.length; i++) this.labels[i].className = 'off';
    this.updateCard();
  }
  private updateCard() {
    const { g } = this, id = g.map.selected, o = id ? g.sim.cat.lookup(id) : null, key = `${id}|${g.route.stops.length}.${g.route.index}|${g.sim.target}`;
    show(this.card, !!o);
    if (!o || key === this.cardFor) return;
    this.cardFor = key;
    const full = g.sim.cat.resolve(o.id) ?? o, d = len(g.sim.relTo(o));
    this.card.replaceChildren(h('b', { text: objName(o.name) }), h('span', { text: typeLabel(full) }),
      h('span', { text: `${t('map.fromHere', { d: fmtDist(surfaceDist(o, d)) })} · ${t('map.warp', { t: fmtTime(warpTime(d, g.sim.scale, full.arrive, g.sim.pace, g.sim.push)) })}` }), ...(g.sim.visited.has(o.id) ? [h('span', { text: t('map.visited') })] : []), ...this.more(o.id).filter((x) => x !== null),
      h('div', { class: 'line' }, btn(t('map.setTarget'), () => { g.setTarget(o.id); this.cardFor = ''; }, 'main small'), btn(t(g.route.has(o.id) ? 'map.dropStop' : 'map.addStop'), () => {
        if (g.route.has(o.id)) { g.course.edit((r) => r.remove(r.stops.indexOf(o.id))); g.audio.cue('click'); } else g.addStop(o.id);
        this.cardFor = '';
      }, 'small')));
  }
}
