import type { MegaState, Obj, ObjType } from './types';

const STATES: MegaState[] = ['intact', 'unfinished', 'destroyed'];
/** Looks in which things of a type exist. A type with a single look has none. */
export function variantsOf(type: ObjType, mega: boolean): string[] {
  if (mega) return [0, 1, 2].flatMap((d) => STATES.map((s) => `${d}.${s}`));
  if (type === 'blackHole') return ['bare', 'disk', 'super'];
  if (type === 'gasGiant' || type === 'iceGiant') return ['plain', 'ringed'];
  if (type === 'galaxy') return ['spiral', 'barred', 'elliptical', 'irregular'];
  return [];
}
export function variantOf(o: Obj): string | null {
  if (o.body?.mega) return `${o.body.mega.design}.${o.body.mega.state}`;
  if (o.type === 'blackHole') return /\/c#0$/.test(o.id) ? 'super' : o.body?.hole?.disk ? 'disk' : 'bare';
  if (o.type === 'gasGiant' || o.type === 'iceGiant') return o.body?.ring ? 'ringed' : 'plain';
  return o.galaxy?.kind ?? null;
}
