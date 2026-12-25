import { KM_PER_LY } from '../space/units';
import { isSuperHole } from '../universe/catalog';
import type { Body, Name } from '../universe/types';
import type { Strings } from './lang/en';

export type Key = keyof Strings;
/** Every file in lang/ is a language: adding one file is enough. */
const files = import.meta.glob<{ default: Strings }>('./lang/*.ts', { eager: true });
export const LANGS: Record<string, Strings> = {};
for (const [path, m] of Object.entries(files)) LANGS[path.replace(/^.*\/|\.ts$/g, '')] = m.default;

let code = 'en', dict: Strings = LANGS.en;
const listeners = new Set<() => void>();
export const lang = () => code;
export function detectLang(): string {
  const p = (navigator.languages?.[0] ?? navigator.language ?? 'en').toLowerCase().split('-')[0];
  return LANGS[p] ? p : 'en';
}
export function setLang(c: string) {
  if (!LANGS[c]) c = 'en';
  code = c; dict = LANGS[c];
  document.documentElement.lang = dict._locale;
  listeners.forEach((f) => f());
}
export const onLang = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

export function t(k: Key, vars?: Record<string, string | number>): string {
  const s = dict[k] ?? LANGS.en[k] ?? k;
  return vars ? s.replace(/\{(\w+)\}/g, (_, v: string) => String(vars[v] ?? '')) : s;
}
/** Names of known objects are translated, catalog designations stay the same in every language. */
export function objName(n: Name): string {
  if (n[0] !== '@') return n;
  const [key, suffix = ''] = n.slice(1).split('|');
  return t((key.startsWith('type.') ? key : 'obj.' + key) as Key) + suffix;
}

/** Type of an object as the player sees it. */
export const typeLabel = (o: { type: string; id: string; body?: Body }): string => {
  if (isSuperHole(o)) return t('type.superHole');
  if (o.type === 'blackHole' && o.body?.hole) return t(o.body.hole.disk ? 'type.blackHoleDisk' : 'type.blackHoleBare');
  const name = t(('type.' + o.type) as Key);
  // The state of a structure is seen only from nearby, so only its own body knows it.
  return o.body?.mega ? `${name}, ${t(`mega.${o.body.mega.state}`)}` : name;
};
/** Name for labels: structures have no names of their own. */
export const label = (o: { type: string; id: string; name: Name; body?: Body }) => (o.body?.mega ? typeLabel(o) : objName(o.name));

// ---- Numbers and units ----
export function num(x: number, digits = 3): string {
  const a = Math.abs(x);
  const d = a >= 1000 ? 0 : Math.max(0, digits - 1 - Math.floor(Math.log10(Math.max(a, 1e-9))));
  return new Intl.NumberFormat(dict._locale, { maximumFractionDigits: Math.min(d, 3) }).format(x).replace(/^-/, '−');
}
/** Chooses the largest unit whose threshold is reached: [threshold, unit size, name]. */
const pick = (v: number, steps: [number, number, Key][]): string => {
  let s = steps[0];
  for (const x of steps) if (v >= x[0] * 0.9995) s = x;
  return `${num(v / s[1])}\u00a0${t(s[2])}`;
};
const LY = KM_PER_LY;
export const fmtDist = (km: number) => pick(Math.max(km, 0), [
  [0, 1, 'units.km'], [1e6, 1e6, 'units.mkm'], [1e9, 1e9, 'units.bkm'], [LY * 0.1, LY, 'units.ly'], [LY * 1e4, LY * 1e3, 'units.kly'], [LY * 1e6, LY * 1e6, 'units.mly'], [LY * 1e9, LY * 1e9, 'units.bly'],
]);
const C = 299792.458;
export function fmtSpeed(v: number): string {
  if (v < C) return `${num(v, v < 10 ? 2 : 3)}\u00a0${t('units.kms')}`;
  if (v < LY * 0.01) return `${num(v / C)}\u00a0${t('units.c')}`;
  return pick(v / LY, [[0, 1, 'units.lys'], [1e4, 1e3, 'units.klys'], [1e6, 1e6, 'units.mlys']]);
}
export function fmtTime(s: number): string {
  if (s < 90) return t('units.s', { n: num(Math.round(s)) });
  const m = Math.round(s / 60);
  return m < 60 ? t('units.min', { n: num(m) }) : t('units.hmin', { h: num(Math.floor(m / 60)), m: m % 60 });
}
export const fmtDate = (ms: number) => new Intl.DateTimeFormat(dict._locale, { dateStyle: 'medium', timeStyle: 'short' }).format(ms);
