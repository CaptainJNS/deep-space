import type { QuestKind } from '../../career/state';

/** One path for every shape. The grid is 24 by 24. */
const ring = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const box = (x: number, y: number, w: number, h: number, r: number) => `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}Z`;

/** The colour tells what kind of work it is, the drawing tells which one. */
type Family = 'science' | 'haul' | 'people' | 'build' | 'fight';
/** Light lines, the coloured part, and a turn of the whole drawing or of the coloured part. */
interface Icon { of: Family; line: string; part: string; turn?: string; tilt?: string }
const ICONS: Record<QuestKind, Icon> = {
  survey: { of: 'science', line: 'M12 20.5V11.5M7 20.5h10M12 14C12 10.4 9.2 8.4 4.8 8.4 4.8 12 7.6 14 12 14Z', part: 'M12 11C12 6.8 14.6 4.4 19.4 4.4 19.4 8.8 16.8 11 12 11Z' },
  worlds: { of: 'science', line: ring(12, 12, 5.4), part: 'M7 9.06A10 3.4 0 0 0 2 12 10 3.4 0 0 0 22 12 10 3.4 0 0 0 17 9.06', tilt: 'rotate(-24 12 12)' },
  minerals: { of: 'science', line: 'M4.2 20.2 14.6 9.3', part: 'M8.2 4.3C14.6 3.3 20.7 9.4 19.7 15.8 17.7 11.6 12.5 6.4 8.2 4.3Z' },
  mega: { of: 'science', line: 'M8 8a5.7 5.7 0 0 0 0 8M16 8a5.7 5.7 0 0 1 0 8M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2', part: 'M12 9.3 14.7 12 12 14.7 9.3 12Z' },
  parcel: { of: 'haul', line: 'M12 3.5 20 7.5v9l-8 4-8-4v-9ZM4 7.5l8 4 8-4M12 11.5v9', part: 'M8 5.5l8 4v3.2' },
  cargo: { of: 'haul', line: `${box(2.5, 12.5, 9, 7.5, 0.8)}${box(12.5, 12.5, 9, 7.5, 0.8)}M7 12.5v2.7M17 12.5v2.7`, part: `${box(7.5, 4.5, 9, 7.5, 0.8)}M12 4.5v2.7` },
  medicine: { of: 'haul', line: `${box(3.5, 7.5, 17, 12.5, 2)}M9 7.5V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5v2`, part: 'M12 10.7v6.1M8.95 13.75h6.1' },
  tow: { of: 'haul', line: ring(12, 5, 2.2), part: 'M12 7.2v5C15.2 12.2 17 14 17 16.3a5 5 0 0 1-10 0V15' },
  passenger: { of: 'people', line: `${ring(9, 7.5, 3.3)}M3 20c0-4 2.4-6.3 6-6.3 1.1 0 2 .2 2.8.6`, part: `${box(14, 14.5, 7, 5.5, 1)}M16 14.5V13h3v1.5` },
  vip: { of: 'people', line: 'M4.2 16.5 3 7.5l5 3.8 4-6.8 4 6.8 5-3.8-1.2 9Z', part: 'M4.5 20h15' },
  peace: { of: 'people', line: `${box(3, 5.5, 18, 13.5, 2)}M3.5 7l6.3 5M20.5 7l-6.3 5`, part: ring(12, 13, 2.6) },
  colonists: { of: 'build', line: 'M4 18.5a8 8 0 0 1 16 0M2.5 18.5h19M10 18.5v-2.8a2 2 0 0 1 4 0v2.8', part: 'M12 10.5V3.5l4.5 1.8L12 7.2' },
  module: { of: 'build', line: `${box(9, 5, 6, 14, 2)}M6.5 12H9M15 12h2.5M9 9h6M9 15h6`, part: 'M2 8.5h4.5v7H2ZM17.5 8.5H22v7h-4.5Z' },
  defense: { of: 'fight', line: 'M12 3l7.5 2.8v5.7c0 4.5-3 7.7-7.5 9.5-4.5-1.8-7.5-5-7.5-9.5V5.8Z', part: 'M8.7 11.8 11 14.1l4.3-4.5' },
  escort: { of: 'fight', line: 'M12 4l4 12.5-4-2.2-4 2.2Z', part: 'M4.7 12l2.2 7.5-2.2-1.3-2.2 1.3ZM19.3 12l2.2 7.5-2.2-1.3-2.2 1.3Z', turn: 'translate(12.6 11.4) rotate(45) scale(.92) translate(-12 -12)' },
  destroy: { of: 'fight', line: `${ring(12, 12, 6.8)}M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5`, part: ring(12, 12, 1.3) },
  patrol: { of: 'fight', line: 'M2.5 12C5 7.5 8.3 5.5 12 5.5s7 2 9.5 6.5c-2.5 4.5-5.8 6.5-9.5 6.5S5 16.5 2.5 12Z', part: ring(12, 12, 2.9) },
};

const NS = 'http://www.w3.org/2000/svg';
const make = (tag: string, attr: Record<string, string>) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attr)) e.setAttribute(k, v); return e; };
/** The sign of a kind of quest. It always stands beside its name, so a screen reader passes it by. */
export function questIcon(kind: QuestKind): SVGElement {
  const i = ICONS[kind], e = make('svg', { class: `sign ${i.of}`, viewBox: '0 0 24 24', 'aria-hidden': 'true' }), g = make('g', i.turn ? { transform: i.turn } : {});
  g.append(make('path', { d: i.line }), make('path', { class: 'part', d: i.part, ...(i.tilt ? { transform: i.tilt } : {}) })); e.append(g); return e;
}
