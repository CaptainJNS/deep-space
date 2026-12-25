import { hash, Rng } from '../../core/rng';
import type { V } from '../../render/kit';
import type { CraftKind, Side } from '../../space/craft';
import { Forge, type Build, type CraftModel } from './forge';
import * as cv from './civil';
import * as ai from './machines';
import { FLAME_CIVIL, FLAME_COLD, FLAME_FIRE, FLAME_GOLD, L_VIOLET, paintOf, STEEL } from './paints';
import * as pi from './pirates';
import * as st from './stations';
import * as al from './strangers';
import * as un from './union';

/** Fire of the engines by side. */
export const FLAMES: Record<Side, V> = { civil: FLAME_CIVIL, pirates: FLAME_FIRE, ai: FLAME_COLD, hostile: FLAME_GOLD, aliens: L_VIOLET };
type Arms = 'interceptor' | 'heavy' | 'turret' | 'base' | 'node';
const [olive, navy] = un.ARMY, blue = paintOf([0.05, 0.16, 0.38]), orange = paintOf([0.62, 0.20, 0.04]), green = paintOf([0.06, 0.26, 0.17]), gold = paintOf([0.55, 0.36, 0.12], 0, 0.7, 0.32), wine = paintOf([0.22, 0.03, 0.05]), night = paintOf([0.03, 0.05, 0.11]);
const COMMON: Record<Exclude<CraftKind, Arms>, Build[]> = {
  outpost: [st.outpostA, st.outpostB], settlement: [st.settlementA, st.settlementB], developed: [st.developedA, st.developedB],
  shuttle: [cv.shuttle(blue), cv.shuttle(orange), cv.shuttle(green)], hauler: [cv.hauler(0, orange), cv.hauler(1, blue), cv.hauler(2, green)], liner: [cv.liner(night, gold), cv.liner(wine, STEEL)], drone: [cv.drone],
  container: [cv.container([0.46, 0.10, 0.03], '417'), cv.container([0.04, 0.16, 0.36], '208'), cv.container([0.46, 0.32, 0.05], '35'), cv.container([0.06, 0.25, 0.15], '660'), cv.container([0.40, 0.40, 0.38], '91')],
  module: [cv.livingModule(orange, '3'), cv.livingModule(green, '12')], section: [cv.section(0), cv.section(1)], hulk: [cv.hulk(0), cv.hulk(1)],
  crate: [cv.crate([0.34, 0.35, 0.36], [0.45, 1, 0.75]), cv.crate([0.42, 0.20, 0.05], [1, 0.62, 0.20]), cv.crate([0.06, 0.16, 0.30], [0.50, 0.80, 1]), cv.crate([0.12, 0.20, 0.10], [0.80, 1, 0.35])], scrap: [cv.scrap(0), cv.scrap(1), cv.scrap(2), cv.scrap(3)],
  missile: [cv.missile], torpedo: [cv.torpedo], capsule: [cv.capsule],
};
const ARMED: Record<Exclude<Side, 'civil'>, Record<Arms, Build[]>> = {
  pirates: { interceptor: [pi.jackal, pi.twins], heavy: [pi.butcher, pi.gasbag], turret: [pi.junkTurret], base: [pi.den], node: [pi.junkTurret] },
  ai: { interceptor: [ai.shard, ai.needle], heavy: [ai.triad, ai.slab], turret: [ai.watcher], base: [ai.lattice], node: [ai.mind] },
  hostile: { interceptor: [un.wasp(...olive, '27'), un.lancer(...navy, '61'), un.wasp(...navy, '84'), un.lancer(...olive, '15')], heavy: [un.corvette(...olive, '304'), un.corvette(...navy, '518')], turret: [un.sentry(...olive, '9'), un.sentry(...navy, '6')], base: [un.fort(...olive, '77')], node: [un.sentry(...olive, '9')] },
  aliens: { interceptor: [al.ray, al.seed], heavy: [al.nautilus, al.leviathan], turret: [al.bloom], base: [al.knot], node: [al.bloom] },
};
const builds = (kind: CraftKind, side: Side) => (kind in COMMON ? COMMON[kind as keyof typeof COMMON] : ARMED[side === 'civil' ? 'hostile' : side][kind as Arms]);
export const variants = (kind: CraftKind, side: Side) => builds(kind, side).length;
export const modelKey = (kind: CraftKind, side: Side, seed: number) => `${kind}:${kind in COMMON ? '' : side}:${(seed >>> 0) % variants(kind, side)}`;
/** Builds a model in small steps; the last one returns it. */
export function* craftModel(kind: CraftKind, side: Side, seed: number, fine: boolean): Generator<void, CraftModel> {
  const all = builds(kind, side), v = (seed >>> 0) % all.length, k = new Forge(fine, new Rng(hash(v, 4711, kind.length, kind.charCodeAt(0), side.charCodeAt(0))));
  yield* all[v](k); yield;
  return yield* k.finish(kind !== 'outpost' && kind !== 'settlement' && kind !== 'developed' && kind !== 'base');
}
