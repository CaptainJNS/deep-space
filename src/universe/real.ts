import type { V3 } from '../core/math';
import type { GalaxyKind, ObjType } from './types';

/** Position of the Sun in the Milky Way frame, ly: X from the Sun to the centre, Y to the galactic north. */
export const SUN: V3 = [-26000, 55, 0];

/** Galactic longitude, latitude (degrees) and distance (ly) relative to the Sun. */
export function galactic(l: number, b: number, d: number): V3 {
  const L = (l * Math.PI) / 180, B = (b * Math.PI) / 180;
  return [d * Math.cos(B) * Math.cos(L), d * Math.sin(B), -d * Math.cos(B) * Math.sin(L)];
}

export interface RealStar {
  key: string; lbd: V3; type: ObjType; temp: number; rad: number; lum: number; mass: number;
  companions?: { key: string; type: ObjType; temp: number; rad: number; lum: number; au: number }[];
  disk?: boolean;
}
/** Order is part of the save format: append only. */
export const REAL_STARS: RealStar[] = [
  { key: 'sol', lbd: [0, 0, 0], type: 'sunlike', temp: 5772, rad: 1, lum: 1, mass: 1 },
  { key: 'proxima', lbd: [313.94, -1.93, 4.246], type: 'redDwarf', temp: 3042, rad: 0.154, lum: 0.0017, mass: 0.122 },
  { key: 'alphaCen', lbd: [315.73, -0.68, 4.37], type: 'sunlike', temp: 5790, rad: 1.22, lum: 1.52, mass: 1.08,
    companions: [{ key: 'alphaCenB', type: 'sunlike', temp: 5260, rad: 0.86, lum: 0.5, au: 23 }] },
  { key: 'barnard', lbd: [31.01, 14.06, 5.96], type: 'redDwarf', temp: 3195, rad: 0.187, lum: 0.0034, mass: 0.16 },
  { key: 'sirius', lbd: [227.23, -8.89, 8.6], type: 'blueStar', temp: 9940, rad: 1.71, lum: 25.4, mass: 2.06,
    companions: [{ key: 'siriusB', type: 'whiteDwarf', temp: 25000, rad: 0.0084, lum: 0.056, au: 20 }] },
  { key: 'epsEri', lbd: [195.84, -48.05, 10.5], type: 'sunlike', temp: 5084, rad: 0.74, lum: 0.34, mass: 0.82 },
  { key: 'trappist1', lbd: [69.71, -56.64, 40.7], type: 'redDwarf', temp: 2566, rad: 0.119, lum: 0.00055, mass: 0.09 },
  { key: 'vega', lbd: [67.45, 19.24, 25.04], type: 'blueStar', temp: 9602, rad: 2.6, lum: 40, mass: 2.1 },
  { key: 'arcturus', lbd: [15.05, 69.11, 36.7], type: 'redGiant', temp: 4286, rad: 25.4, lum: 170, mass: 1.1 },
  { key: 'aldebaran', lbd: [180.97, -20.25, 65.3], type: 'redGiant', temp: 3900, rad: 44, lum: 439, mass: 1.16 },
  { key: 'betelgeuse', lbd: [199.79, -8.96, 548], type: 'supergiant', temp: 3600, rad: 764, lum: 90000, mass: 17 },
  { key: 'rigel', lbd: [209.24, -25.25, 863], type: 'supergiant', temp: 12100, rad: 78.9, lum: 120000, mass: 21 },
  { key: 'antares', lbd: [351.95, 15.06, 550], type: 'supergiant', temp: 3660, rad: 680, lum: 75900, mass: 12 },
  { key: 'deneb', lbd: [84.28, 2.0, 2615], type: 'supergiant', temp: 8525, rad: 203, lum: 196000, mass: 19 },
  { key: 'etaCar', lbd: [287.6, -0.63, 7500], type: 'supergiant', temp: 25000, rad: 120, lum: 5000000, mass: 100 },
  { key: 'crabPulsar', lbd: [184.56, -5.78, 6500], type: 'pulsar', temp: 60000, rad: 1.72e-5, lum: 0.9, mass: 1.4 },
  { key: 'velaPulsar', lbd: [263.55, -2.79, 936], type: 'pulsar', temp: 45000, rad: 1.72e-5, lum: 0.4, mass: 1.4 },
  { key: 'rxj1856', lbd: [358.6, -17.21, 400], type: 'neutron', temp: 43000, rad: 1.74e-5, lum: 0.05, mass: 1.5 },
  { key: 'cygX1', lbd: [71.33, 3.07, 7200], type: 'blackHole', temp: 31000, rad: 8.9e-5, lum: 300, mass: 21, disk: true,
    companions: [{ key: 'cygX1star', type: 'supergiant', temp: 31000, rad: 22, lum: 400000, au: 9 }] },
  { key: 'gaiaBH1', lbd: [22.63, 18.05, 1560], type: 'blackHole', temp: 0, rad: 4.1e-5, lum: 0, mass: 9.6, disk: false,
    companions: [{ key: 'gaiaBH1star', type: 'sunlike', temp: 5850, rad: 0.99, lum: 1.06, au: 1.4 }] },
];

export interface RealDso { key: string; lbd: V3; type: ObjType; radius: number; tint: V3; tint2: V3 }
/** Append only. */
export const REAL_DSOS: RealDso[] = [
  { key: 'orionNebula', lbd: [209.01, -19.38, 1344], type: 'nebula', radius: 14, tint: [1.0, 0.36, 0.42], tint2: [0.28, 0.62, 0.85] },
  { key: 'crabNebula', lbd: [184.56, -5.78, 6500], type: 'remnant', radius: 5.5, tint: [1.0, 0.45, 0.22], tint2: [0.35, 0.6, 1.0] },
  { key: 'horsehead', lbd: [206.86, -16.4, 1375], type: 'nebula', radius: 9, tint: [0.95, 0.2, 0.25], tint2: [0.7, 0.4, 0.3] },
  { key: 'eagleNebula', lbd: [16.95, 0.79, 5700], type: 'nebula', radius: 35, tint: [0.95, 0.5, 0.25], tint2: [0.2, 0.65, 0.6] },
  { key: 'carinaNebula', lbd: [287.41, -0.58, 7600], type: 'nebula', radius: 120, tint: [1.0, 0.42, 0.3], tint2: [0.35, 0.5, 0.9] },
  { key: 'ringNebula', lbd: [63.17, 13.98, 2570], type: 'planetaryNebula', radius: 1.3, tint: [1.0, 0.4, 0.2], tint2: [0.25, 0.75, 0.8] },
  { key: 'helixNebula', lbd: [36.16, -57.12, 655], type: 'planetaryNebula', radius: 1.4, tint: [1.0, 0.32, 0.2], tint2: [0.25, 0.6, 0.9] },
  { key: 'veilNebula', lbd: [74.0, -8.5, 2400], type: 'remnant', radius: 60, tint: [1.0, 0.3, 0.3], tint2: [0.25, 0.75, 0.95] },
  { key: 'casA', lbd: [111.73, -2.13, 11000], type: 'remnant', radius: 5, tint: [1.0, 0.55, 0.25], tint2: [0.4, 0.5, 1.0] },
  { key: 'pleiades', lbd: [166.57, -23.52, 444], type: 'cluster', radius: 9, tint: [0.6, 0.75, 1.0], tint2: [0.4, 0.55, 1.0] },
  { key: 'omegaCen', lbd: [309.1, 14.97, 17090], type: 'globular', radius: 75, tint: [1.0, 0.85, 0.65], tint2: [1.0, 0.75, 0.5] },
  { key: 'm13', lbd: [59.01, 40.91, 22200], type: 'globular', radius: 72, tint: [1.0, 0.87, 0.7], tint2: [1.0, 0.8, 0.55] },
];

export interface RealGalaxy {
  key: string; lbd: V3; kind: GalaxyKind; radius: number; incl: number; arms: number; pitch: number;
  tint: V3; core: number; agn?: boolean;
}
/** Append only. Index 0 is the Milky Way. */
export const REAL_GALAXIES: RealGalaxy[] = [
  { key: 'milkyWay', lbd: [0, 0, 0], kind: 'barred', radius: 52000, incl: 0, arms: 4, pitch: 13, tint: [1, 1, 1], core: 4.15e6 },
  { key: 'andromeda', lbd: [121.17, -21.57, 2.537e6], kind: 'spiral', radius: 76000, incl: 77, arms: 2, pitch: 9, tint: [1.0, 0.95, 0.9], core: 1.4e8 },
  { key: 'triangulum', lbd: [133.61, -31.33, 2.73e6], kind: 'spiral', radius: 30000, incl: 54, arms: 3, pitch: 24, tint: [0.85, 0.95, 1.1], core: 3e3 },
  { key: 'lmc', lbd: [280.47, -32.89, 1.63e5], kind: 'irregular', radius: 16000, incl: 35, arms: 1, pitch: 30, tint: [0.9, 0.95, 1.1], core: 1e4 },
  { key: 'smc', lbd: [302.8, -44.3, 2.0e5], kind: 'irregular', radius: 9500, incl: 50, arms: 1, pitch: 30, tint: [0.9, 0.95, 1.1], core: 1e4 },
  { key: 'm87', lbd: [283.78, 74.49, 5.35e7], kind: 'elliptical', radius: 66000, incl: 0, arms: 0, pitch: 0, tint: [1.1, 0.95, 0.78], core: 6.5e9 },
  { key: 'whirlpool', lbd: [104.85, 68.56, 2.7e7], kind: 'spiral', radius: 38000, incl: 20, arms: 2, pitch: 17, tint: [0.95, 0.95, 1.05], core: 1e6 },
  { key: 'sombrero', lbd: [298.46, 51.15, 3.1e7], kind: 'spiral', radius: 32000, incl: 84, arms: 2, pitch: 7, tint: [1.1, 0.97, 0.82], core: 1e9 },
  { key: 'centaurusA', lbd: [309.52, 19.42, 1.3e7], kind: 'elliptical', radius: 30000, incl: 70, arms: 0, pitch: 0, tint: [1.08, 0.95, 0.8], core: 5.5e7 },
  { key: 'pinwheel', lbd: [102.04, 59.77, 2.1e7], kind: 'spiral', radius: 85000, incl: 18, arms: 4, pitch: 20, tint: [0.88, 0.96, 1.1], core: 1e6 },
  { key: 'quasar3c273', lbd: [289.95, 64.36, 2.44e9], kind: 'elliptical', radius: 60000, incl: 30, arms: 0, pitch: 0, tint: [1, 0.95, 0.9], core: 8.86e8, agn: true },
];

export interface RealBody {
  key: string; r: number; /** AU for planets, km for moons */ a: number; e?: number; i?: number; /** days */ p: number;
  kind: 'rocky' | 'desert' | 'earthlike' | 'ocean' | 'ice' | 'lava' | 'gasGiant' | 'iceGiant';
  look?: string; ring?: [number, number, number, V3]; tilt?: number; day?: number; moons?: RealBody[];
}
/** The Solar System: radii in km, orbits from the published mean elements. */
export const SOL_BODIES: RealBody[] = [
  { key: 'mercury', r: 2439.7, a: 0.387, e: 0.206, i: 7, p: 87.97, kind: 'rocky', look: 'mercury', day: 58.6 },
  { key: 'venus', r: 6051.8, a: 0.723, e: 0.007, i: 3.4, p: 224.7, kind: 'desert', look: 'venus', tilt: 177, day: 243 },
  { key: 'earth', r: 6371, a: 1, e: 0.0167, i: 0, p: 365.26, kind: 'earthlike', look: 'earth', tilt: 23.4, day: 1,
    moons: [{ key: 'moon', r: 1737.4, a: 384400, e: 0.055, i: 5.1, p: 27.32, kind: 'rocky', look: 'moon' }] },
  { key: 'mars', r: 3389.5, a: 1.524, e: 0.093, i: 1.85, p: 687, kind: 'desert', look: 'mars', tilt: 25.2, day: 1.03,
    moons: [
      { key: 'phobos', r: 11.3, a: 9376, i: 1, p: 0.319, kind: 'rocky' },
      { key: 'deimos', r: 6.2, a: 23463, i: 1, p: 1.263, kind: 'rocky' }] },
  { key: 'jupiter', r: 69911, a: 5.203, e: 0.048, i: 1.3, p: 4332.6, kind: 'gasGiant', look: 'jupiter', tilt: 3.1, day: 0.414,
    moons: [
      { key: 'io', r: 1821.6, a: 421700, p: 1.769, kind: 'lava', look: 'io' },
      { key: 'europa', r: 1560.8, a: 671034, p: 3.551, kind: 'ice', look: 'europa' },
      { key: 'ganymede', r: 2634.1, a: 1070412, p: 7.155, kind: 'ice' },
      { key: 'callisto', r: 2410.3, a: 1882709, p: 16.69, kind: 'rocky' }] },
  { key: 'saturn', r: 58232, a: 9.537, e: 0.054, i: 2.5, p: 10759, kind: 'gasGiant', look: 'saturn', tilt: 26.7, day: 0.44,
    ring: [74500, 136780, 0.92, [0.93, 0.84, 0.68]],
    moons: [
      { key: 'mimas', r: 198, a: 185539, p: 0.942, kind: 'ice' },
      { key: 'enceladus', r: 252, a: 237948, p: 1.37, kind: 'ice', look: 'europa' },
      { key: 'titan', r: 2574.7, a: 1221870, e: 0.029, p: 15.95, kind: 'desert', look: 'titan' },
      { key: 'iapetus', r: 734.5, a: 3560820, i: 15, p: 79.32, kind: 'ice' }] },
  { key: 'uranus', r: 25362, a: 19.19, e: 0.047, i: 0.8, p: 30689, kind: 'iceGiant', look: 'uranus', tilt: 97.8, day: 0.72,
    ring: [38000, 51140, 0.16, [0.6, 0.65, 0.7]],
    moons: [
      { key: 'miranda', r: 235.8, a: 129390, p: 1.413, kind: 'ice' },
      { key: 'titania', r: 788.4, a: 435910, p: 8.706, kind: 'ice' }] },
  { key: 'neptune', r: 24622, a: 30.07, e: 0.009, i: 1.8, p: 60182, kind: 'iceGiant', look: 'neptune', tilt: 28.3, day: 0.67,
    moons: [{ key: 'triton', r: 1353.4, a: 354759, i: 157, p: 5.877, kind: 'ice' }] },
  { key: 'pluto', r: 1188.3, a: 39.48, e: 0.249, i: 17.2, p: 90560, kind: 'ice', look: 'pluto', day: 6.39,
    moons: [{ key: 'charon', r: 606, a: 19591, p: 6.387, kind: 'ice' }] },
];
/** [name suffix, radius in Earth radii, orbit in AU, period in days, kind] */
export const REAL_PLANETS: Record<string, [string, number, number, number, RealBody['kind']][]> = {
  proxima: [['d', 0.81, 0.029, 5.12, 'rocky'], ['b', 1.07, 0.0486, 11.19, 'ocean']],
  epsEri: [['b', 12.5, 3.53, 2688, 'gasGiant']],
  trappist1: [
    ['b', 1.12, 0.0115, 1.51, 'lava'], ['c', 1.1, 0.0158, 2.42, 'rocky'], ['d', 0.79, 0.0223, 4.05, 'desert'],
    ['e', 0.92, 0.0293, 6.1, 'earthlike'], ['f', 1.05, 0.0385, 9.21, 'ocean'], ['g', 1.13, 0.0469, 12.35, 'ice'],
    ['h', 0.76, 0.0619, 18.77, 'ice']],
};
