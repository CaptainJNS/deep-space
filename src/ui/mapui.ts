import { len } from '../core/math';
import { warpTime } from '../flight/tuning';
import { fmtDist, fmtTime, objName, t, typeLabel, type Key } from '../i18n/i18n';
import { surfaceDist, type Game } from '../game';
import { CATEGORIES, type MapNode, type ScaleName } from '../navigation/map';
import { MAX_STOPS } from '../navigation/route';
import { secretsFound } from '../universe/catalog';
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
    const open = secretsFound(this.g.sim.cat).length > 0, filters = CATEGORIES.filter((c) => c !== 'finds' || open).map((c) => h('button', { class: 'chip', text: t(('filter.' + c) as Key), attr: { type: 'button', 'aria-pressed': String(m.filters.has(c)) }, on: { click: (e) => {
      if (m.filters.has(c)) m.filters.delete(c); else m.filters.add(c);
      (e.currentTarget as HTMLElement).setAttribute('aria-pressed', String(m.filters.has(c)));
    } } }));
    const root = h('div', { class: 'map', attr: { role: 'dialog', 'aria-label': t('map.title') } }, this.layer,
      h('div', { class: 'bar top' }, h('h2', { text: t('map.title') }), h('div', { class: 'chips' }, ...scales), btn(t('close'), () => this.g.closeOverlay(), 'small')),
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
    const { g } = this, id = g.map.selected, o = id ? g.sim.cat.lookup(id) : null, key = `${id}|${g.route.stops.length}|${g.sim.target}`;
    show(this.card, !!o);
    if (!o || key === this.cardFor) return;
    this.cardFor = key;
    const full = g.sim.cat.resolve(o.id) ?? o, d = len(g.sim.relTo(o));
    this.card.replaceChildren(h('b', { text: objName(o.name) }), h('span', { text: typeLabel(full) }),
      h('span', { text: `${t('map.fromHere', { d: fmtDist(surfaceDist(o, d)) })} · ${t('map.warp', { t: fmtTime(warpTime(d, g.sim.scale, full.arrive)) })}` }), ...(g.sim.visited.has(o.id) ? [h('span', { text: t('map.visited') })] : []),
      h('div', { class: 'line' }, btn(t('map.setTarget'), () => { g.setTarget(o.id); this.cardFor = ''; }, 'main small'), btn(t('map.addStop'), () => {
        if (g.route.stops.length >= MAX_STOPS) g.ui.toast(t('route.full')); else { g.route.add(o.id); if (g.route.done) g.route.index = g.route.stops.length - 1; g.audio.cue('click'); } this.cardFor = '';
      }, 'small')));
  }
}
