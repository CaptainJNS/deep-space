import * as THREE from 'three';
import { makeVisitor } from '../bodies/aliens';
import { galaxyMaterial, nebulaMaterial } from '../bodies/deep';
import { makeEjecta, shellMaterial } from '../bodies/fx';
import { holeMaterial, wormholeMaterial } from '../bodies/hole';
import { warmMega } from '../bodies/mega';
import { planetMaterial } from '../bodies/planet';
import { makeSimple } from '../bodies/simple';
import { cometMaterial, makeBelt, rockMaterial } from '../bodies/small';
import { starMaterial } from '../bodies/star';
import { VISITORS } from '../events/aliens';
import { realDsoList, realStarList } from '../universe/stars';
import { generateSystem } from '../universe/system';
import type { Body, Dso, System } from '../universe/types';
import { craftSample } from './craftset';
import { boxMesh } from './glsl';
import type { Preset } from './presets';
import type { Kind } from './shaders';

/** A sample seen from `from`, so near that it fills the picture: that is what it costs at worst. */
function sample(m: THREE.ShaderMaterial, from: [number, number, number]): THREE.Mesh {
  const o = boxMesh(m); m.uniforms.uCam.value.set(...from); o.position.set(-from[0], -from[1], -from[2]); return o;
}
export const planetQuality = (q: Preset) => ({ octaves: q.octaves, atm: q.atm, quality: q.planetQ });
export const shellSteps = (q: Preset) => [10, 16, 26][Math.min(q.planetQ, 2)];
export const nebulaKind = (d: Pick<Dso, 'type'>) => `nebula:${d.type === 'globular' ? 'cluster' : d.type}`;
/** Which programs a body needs, to prepare them before the ship arrives. */
export const kindsOf = (b: Body): string[] => (b.planet ? [b.planet.kind === 'gasGiant' || b.planet.kind === 'iceGiant' ? 'gas' : b.planet.look === 'earth' ? 'earth' : b.planet.look === 'io' ? 'io' : 'planet']
  : b.star ? [b.type === 'pulsar' || b.type === 'neutron' ? 'neutron' : 'star'] : b.hole ? ['hole'] : b.mega ? ['mega'] : b.type === 'wormhole' ? ['wormhole', 'tunnel'] : b.type === 'comet' ? ['comet'] : b.belt ? ['belt', 'rocks'] : []);

/** Everything that is drawn anywhere in the game, except for what exists only once: `live`. In the order in which it is prepared. */
export function allKinds(live: Kind[]): Kind[] {
  let sol: System | null = null; const home = () => (sol ??= generateSystem(0, realStarList()[0])), dso = realDsoList();
  const star = (type: Body['type'], extra: Partial<Body> = {}): Body => ({ ...home().bodies[0], type, star: { temp: 5000, lum: 1, type }, ...extra });
  const planet = (id: string, key: string): Kind => ({ id, heavy: true, make: (q) => sample(planetMaterial(home().byKey.get(key)!, planetQuality(q)), [0, 0, 1.9]) });
  const nebula = (i: number): Kind => ({ id: nebulaKind(dso[i]), heavy: true, make: (q) => sample(nebulaMaterial(dso[i] as Dso, q.volSteps), [0, 0, 0.4]) });
  return [
    { id: 'simple', core: true, make: makeSimple },
    ...live.filter((k) => k.core),
    { id: 'galaxy', heavy: true, make: (q) => sample(galaxyMaterial(q.galSteps), [0.5, 0.004, 0.02]) },
    { id: 'star', heavy: true, make: (q) => sample(starMaterial(home().bodies[0], q.planetQ), [0, 0, 2]) },
    planet('planet', '1'), planet('gas', '5'), nebula(0), nebula(9),
    { id: 'hole', heavy: true, make: (q) => sample(holeMaterial(star('blackHole', { hole: { disk: true, rs: 1, diskIn: 3, diskOut: 13, jet: false } }), q.holeSteps), [0, 2.5, 16]) },
    planet('earth', '3'), planet('io', '5.1'), nebula(1), { ...nebula(7), id: 'nebula:remnant' }, nebula(5),
    { id: 'belt', make: () => makeBelt(home().byKey.get('b0')!, 4).mesh },
    { id: 'rocks', make: () => { const m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), rockMaterial(), 1); m.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 0, -3)); m.frustumCulled = false; return m; } },
    { id: 'neutron', heavy: true, make: (q) => sample(starMaterial(star('pulsar'), q.planetQ), [0, 0, 6]) },
    { id: 'wormhole', heavy: true, make: () => sample(wormholeMaterial(), [0, 0, 1.6]) },
    ...live.filter((k) => !k.core),
    { id: 'comet', heavy: true, make: () => sample(cometMaterial(), [0, 0.02, 0.1]) }, { id: 'comet', heavy: true, make: () => sample(cometMaterial(true), [0, 0.02, 0.1]) },
    // A structure is made of several objects; every one of them is a program of its own.
    ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i): Kind => ({ id: 'mega', make: (q) => megaPart(q.planetQ, i) })),
    ...([0, 1] as const).map((i): Kind => ({ id: 'shell', heavy: true, make: (q) => sample(shellMaterial(star('remnant'), shellSteps(q), i), [0, 0, 0.6]) })),
    { id: 'ejecta', make: () => makeEjecta(4, 1).mesh },
    // Stations, ships, cargo and shots: Exploration never asks for them, so nothing waits for these.
    { id: 'craft', make: () => craftSample('hull') }, { id: 'craftGlow', make: () => craftSample('glow') }, { id: 'flash', make: () => craftSample('flash') },
    ...VISITORS.map((kind): Kind => ({ id: 'visitor', heavy: kind !== 'flock', make: (q) => { const v = makeVisitor({ kind, seed: 1, hue: 0 }, q.planetQ); if (v.uniforms.uCam) { const d = v.reach * 0.7; v.uniforms.uCam.value.set(0, 0, d); if (kind !== 'flock') v.objs[0].position.set(0, 0, -d); } return v.objs[0]; } })),
  ];
}
let parts: { quality: number; list: THREE.Mesh[] } | null = null;
/** The parts are built once for all of the requests in a row. */
function megaPart(quality: number, i: number): THREE.Object3D {
  if (!parts || parts.quality !== quality || i === 0) parts = { quality, list: warmMega(quality) };
  return parts.list[i] ?? new THREE.Group();
}
