import type { ShipModel } from './kit';
import type { ShipId } from '../ships/look';
import { carousel } from './models/carousel';
import { dewdrop } from './models/dewdrop';
import { explorer } from './models/explorer';
import { fighter } from './models/fighter';
import { gantry } from './models/gantry';
import { industrial } from './models/industrial';
import { listener } from './models/listener';
import { needle } from './models/needle';
import { ox } from './models/ox';
import { quadriga } from './models/quadriga';
import { streamlined } from './models/streamlined';
import { swallow } from './models/swallow';

export { SHIP_IDS, type ShipId } from '../ships/look';
export type { Mat, ShipModel } from './kit';
/** The models of every type, the ship of version 1 first. */
const BUILD: Record<ShipId, (() => ShipModel)[]> = { explorer: [explorer, carousel, listener], streamlined: [streamlined, dewdrop, needle], industrial: [industrial, gantry, ox], fighter: [fighter, swallow, quadriga] };
export const buildShip = (id: ShipId, model = 0) => (BUILD[id][model] ?? BUILD[id][0])();
