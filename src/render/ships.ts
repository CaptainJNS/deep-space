import type { ShipModel } from './kit';
import type { ShipId } from '../ships/look';
import { explorer } from './models/explorer';
import { fighter } from './models/fighter';
import { industrial } from './models/industrial';
import { streamlined } from './models/streamlined';

export { SHIP_IDS, type ShipId } from '../ships/look';
export type { Mat, ShipModel } from './kit';
/** The models of every type, the ship of version 1 first. */
const BUILD: Record<ShipId, (() => ShipModel)[]> = { explorer: [explorer], streamlined: [streamlined], industrial: [industrial], fighter: [fighter] };
export const buildShip = (id: ShipId, model = 0) => (BUILD[id][model] ?? BUILD[id][0])();
