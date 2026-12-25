import * as THREE from 'three';
import type { Detail } from '../../ships/look';
import { Kit, loft, wing, DARK, STEEL, GLASS, WARM, STROBE, type Mat, type Places } from '../kit';

/** Coats of the hull a part is mounted on, so that it looks like a piece of the same ship. */
export interface Coats { main: Mat; accent: Mat }
/** Parts for the hull. They stand on the origin and grow along Y, the nose is at -Z, 1 is the size of the place. */
const PARTS: Record<Detail, (k: Kit, c: Coats) => void> = {
  antenna(k, { main, accent }) {
    k.box(0.7, 0.36, 0.9, [0, 0.06, 0], main, 0.06); k.cyl(0.16, 0.12, 0.5, [0, 0.45, -0.1], STEEL, 'y', 14); k.dish(0.72, [0, 0.72, -0.1], [-0.6, 0], main); k.strut([0, 0.72, -0.1], [0, 1.18, -0.42], 0.03, STEEL, 5); k.bead(0.08, [0, 1.18, -0.42], accent);
    for (const [x, z, h] of [[0.26, 0.34, 2.5], [-0.26, 0.34, 1.9], [0, 0.40, 1.3]]) { k.strut([x, 0.2, z], [x * 1.5, h, z + 0.35], 0.028, STEEL, 5); k.strut([x, 0.2, z], [x * 1.06, 0.5, z + 0.05], 0.06, DARK); k.bead(0.055, [x * 1.5, h, z + 0.35], accent); }
  },
  fins(k, { main, accent }) {
    k.add(loft([[-1.0, 0.10, 0.06, 0, 2.4], [-0.7, 0.42, 0.20, 0, 2.6], [0.7, 0.46, 0.22, 0, 2.6], [1.1, 0.20, 0.10, 0, 2.4]], 18), main);
    k.both((s) => { k.add(wing([s * 0.26, 0.05, -0.75, 0.85], [s * 0.95, 1.55, 0.55, 1.20], 0.13), main); k.add(wing([s * 0.80, 1.22, 0.22, 1.14], [s * 0.965, 1.58, 0.52, 1.23], 0.085), accent); k.strut([s * 0.30, 0.10, 0.60], [s * 0.56, 0.72, 0.98], 0.035, STEEL); });
  },
  fairing(k, { main, accent }) {
    k.add(loft([[-1.70, 0.03, 0.02, 0, 2], [-1.45, 0.26, 0.24, 0, 2.1], [-0.95, 0.52, 0.48, 0, 2.2], [-0.20, 0.64, 0.60, 0, 2.3], [0.60, 0.54, 0.48, 0, 2.2], [1.30, 0.28, 0.22, 0, 2.1], [1.75, 0.04, 0.03, 0, 2]], 26), main);
    k.add(loft([[-1.10, 0.14, 0.05, 0.42, 2.4], [-0.2, 0.18, 0.05, 0.575, 2.6], [0.60, 0.15, 0.05, 0.455, 2.6], [1.15, 0.07, 0.04, 0.26, 2.4]], 14), accent); k.both((s) => { for (let i = 0; i < 3; i++) k.box(0.03, 0.10, 0.16, [s * (0.625 - i * 0.012), 0.22, -0.20 + i * 0.26], DARK); });
  },
  lamps(k, { main, accent }) {
    k.box(1.9, 0.20, 0.22, [0, 0.55, 0], main, 0.05); k.both((s) => { k.strut([s * 0.55, -0.1, 0.18], [s * 0.55, 0.52, 0], 0.07, STEEL); k.strut([s * 0.55, -0.1, -0.18], [s * 0.55, 0.52, 0], 0.05, STEEL); k.box(0.10, 0.26, 0.28, [s * 0.98, 0.55, 0], accent); }); k.box(1.5, 0.07, 0.02, [0, 0.55, 0.115], { ...WARM, paint: 1 });
    for (let i = 0; i < 4; i++) { const x = -0.69 + i * 0.46; k.cyl(0.215, 0.13, 0.34, [x, 0.72, -0.16], DARK, 'z', 16); k.ring(0.205, 0.03, [x, 0.72, -0.33], accent, 16); k.cyl(0.19, 0.19, 0.02, [x, 0.72, -0.335], { ...WARM, paint: 1 }, 'z', 16); }
  },
  block(k, { main, accent }) {
    k.box(1.25, 0.86, 1.8, [0, 0.36, 0], main, 0.09); k.box(1.30, 0.12, 1.84, [0, 0.52, 0], accent, 0.03); for (let i = 0; i < 6; i++) k.box(0.92, 0.12, 0.07, [0, 0.80, -0.55 + i * 0.15], STEEL); k.box(0.5, 0.10, 0.34, [0, 0.81, 0.58], DARK, 0.02);
    k.both((s) => { k.cyl(0.17, 0.17, 1.2, [s * 0.74, 0.22, 0], STEEL, 'z', 14); for (const z of [-0.4, 0.4]) k.cyl(0.185, 0.185, 0.08, [s * 0.74, 0.22, z], DARK, 'z', 14); }); k.pipe([[0.3, 0.6, 0.88], [0.32, 0.5, 1.15], [0.30, 0.05, 1.25]], 0.07, STEEL, 10, 6); k.pipe([[-0.3, 0.5, 0.88], [-0.32, 0.4, 1.08], [-0.30, 0.0, 1.12]], 0.05, DARK, 10, 6);
  },
  mast(k, { main, accent }) {
    k.box(0.6, 0.30, 0.6, [0, 0.04, 0], main, 0.05); k.truss([0, 0.15, 0], [0, 2.35, 0.10], 0.13, 0.13, 6, 0.035, STEEL, STEEL, 0.6); k.strut([-0.62, 1.65, 0.07], [0.62, 1.65, 0.07], 0.035, STEEL); k.strut([-0.42, 2.10, 0.09], [0.42, 2.10, 0.09], 0.030, STEEL);
    k.both((s) => { k.box(0.12, 0.26, 0.12, [s * 0.60, 1.70, 0.07], accent); k.cyl(0.07, 0.07, 0.20, [s * 0.40, 2.10, 0.04], DARK, 'z', 10); k.strut([s * 0.28, 0.1, 0.26], [s * 0.05, 1.10, 0.05], 0.022, STEEL, 5); }); k.cyl(0.10, 0.10, 0.10, [0, 2.40, 0.10], accent, 'y', 12); k.bead(0.10, [0, 2.50, 0.10], STROBE);
  },
  rails(k, { main, accent }) {
    k.both((s) => { k.strut([s * 0.62, 0.62, -1.7], [s * 0.62, 0.62, 1.7], 0.065, accent, 8); for (const q of [-1, 1]) k.strut([s * 0.62, 0.62, q * 1.7], [s * 0.62, -0.05, q * 1.95], 0.065, accent, 8); for (let i = 0; i < 4; i++) { const z = -1.2 + i * 0.8; k.strut([s * 0.62, -0.1, z], [s * 0.62, 0.62, z], 0.05, STEEL); } });
    for (let i = 0; i < 4; i++) k.strut([-0.62, 0.40, -1.2 + i * 0.8], [0.62, 0.40, -1.2 + i * 0.8], 0.045, STEEL, 5); k.both((s) => { k.cyl(0.21, 0.21, 1.5, [s * 0.26, 0.64, -0.3], main, 'z', 16); k.ball(0.21, [s * 0.26, 0.64, -1.05], main, [1, 1, 0.6]); k.cyl(0.09, 0.09, 0.14, [s * 0.26, 0.64, 0.52], DARK, 'z', 10); }); for (const z of [-0.8, 0.1]) k.box(1.0, 0.05, 0.10, [0, 0.86, z], DARK);
  },
  dome(k, { main, accent }) {
    k.cyl(0.95, 0.86, 0.34, [0, 0.02, 0], STEEL, 'y', 28); k.cyl(0.88, 0.88, 0.10, [0, 0.22, 0], accent, 'y', 28); k.ball(0.80, [0, 0.28, 0], main, [1, 0.92, 1]); k.box(0.26, 0.18, 0.26, [0, 0.10, 0.92], DARK); for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283 + 0.3; k.bead(0.07, [0.90 * Math.cos(a), 0.13, 0.90 * Math.sin(a)], DARK); } k.ball(0.22, [0, 0.62, -0.62], GLASS);
  },
};
/** The parts chosen for a ship, in their places. */
export function mountDetails(list: readonly (Detail | null)[], spots: NonNullable<Places['spots']>, coats: Coats): THREE.BufferGeometry[] {
  return list.flatMap((id, i) => {
    const s = spots[i]; if (!id || !s || !PARTS[id]) return [];
    const k = new Kit(), y = new THREE.Vector3(...s.out).normalize(), z = new THREE.Vector3(0, 0, 1).addScaledVector(y, -y.z).normalize(); PARTS[id](k, coats);
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z).scale(new THREE.Vector3(s.size, s.size, s.size)).setPosition(...s.at);
    return k.parts.map((g) => g.applyMatrix4(m));
  });
}
