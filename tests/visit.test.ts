import { expect, it } from 'vitest';
import { len } from '../src/core/math';
import { NO_INPUT, Sim } from '../src/flight/sim';
import { placeAtStart } from '../src/flight/start';
import { WarpState } from '../src/flight/states';
import { Catalog } from '../src/universe/catalog';
import { getGalaxy } from '../src/universe/galaxies';
import { starsNear } from '../src/universe/stars';
import { ALL_TYPES } from '../src/universe/types';

it('every object type can be found, reached by warp and visited', () => {
  const s = new Sim(new Catalog()); placeAtStart(s);
  const home = { ...s.loc, p: [...s.loc.p] as [number, number, number] }, ids = new Map<string, string>();
  for (const st of starsNear(getGalaxy(0)!, [-20000, 0, 3000], 70, [0, 1, 2])) {
    for (const b of s.cat.systemOf(0, st).bodies) if (b.hidden && !ids.has(b.type)) ids.set(b.type, b.id);
  }
  ids.set('rogue', `0/${s.cat.rogues(0, [-20000, 0, 3000], 30)[0].sid}#0`);
  for (const t of ALL_TYPES) {
    const hidden = ids.get(t);
    if (hidden) { expect(s.cat.lookup(hidden), `${t} must be hidden`).toBeNull(); s.cat.known.add(hidden); }
    const id = hidden ?? s.cat.nearest(t, home, 0, 1)[0].id;
    s.place(home, s.q); s.setTarget(id); s.setState(new WarpState(id, true));
    let done = false; const off = s.events.on('arrived', () => (done = true));
    let worst = 1;
    for (let i = 0; i < 60 * 120 && !done; i++) { s.step(1 / 60, NO_INPUT); for (const c of s.contacts) worst = Math.min(worst, c.d); }
    off();
    for (let i = 0; i < 30; i++) s.step(1 / 60, NO_INPUT);
    expect(done, `${t} arrival (${id}), ${len(s.relTo(s.cat.lookup(id)!)).toExponential(2)} km left`).toBe(true);
    expect(worst, `${t} kept clear of boundaries`).toBeGreaterThanOrEqual(0);
    expect(s.visited.has(id), `${t} visited`).toBe(true);
  }
}, 120000);
