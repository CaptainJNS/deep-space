type Child = Node | string | null | undefined | false;
type Props = { class?: string; on?: Partial<{ [K in keyof HTMLElementEventMap]: (e: HTMLElementEventMap[K]) => void }>; attr?: Record<string, string>; text?: string };
/** Creates an element. Strings always become text nodes, never HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, p: Props = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (p.class) e.className = p.class;
  if (p.text !== undefined) e.textContent = p.text;
  for (const [k, v] of Object.entries(p.attr ?? {})) e.setAttribute(k, v);
  for (const [k, f] of Object.entries(p.on ?? {})) e.addEventListener(k, f as EventListener);
  for (const c of kids) if (c) e.append(c);
  return e;
}
export const btn = (label: string, fn: () => void, cls = '') => h('button', { class: `btn ${cls}`, text: label, attr: { type: 'button' }, on: { click: fn } });
export const setText = (e: Element, s: string) => { if (e.textContent !== s) e.textContent = s; };
export const show = (e: HTMLElement, on: boolean) => { e.classList.toggle('off', !on); };
