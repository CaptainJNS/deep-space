import * as THREE from 'three';

/** One portion of work for the graphics card should take this long, ms. The limit is 50: the measurements are not exact. */
export const PORTION = 24;
const MOST = 8;
/** Parts along each side for a picture that is expected to take `ms`. */
export const split = (ms: number) => Math.min(MOST, Math.max(1, Math.ceil(Math.sqrt(ms / PORTION))));

/** Draws a scene part by part, so that the driver and the browser get a word in between. `n`: parts along each side. */
export function drawParts(gl: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera, target: THREE.WebGLRenderTarget, n: number, face?: number) {
  if (n <= 1) { gl.setRenderTarget(target, face); gl.render(scene, cam); return; }
  const w = target.width, h = target.height, ctx = gl.getContext();
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    cut(target, x, y, n, w, h); gl.setRenderTarget(target, face); gl.render(scene, cam); ctx.flush();
  }
  whole(target); gl.setRenderTarget(target, face);
}
/** Restricts drawing to one part of a picture. */
export function cut(t: THREE.WebGLRenderTarget, x: number, y: number, n: number, w = t.width, h = t.height) {
  const x0 = Math.floor((w * x) / n), y0 = Math.floor((h * y) / n); t.scissorTest = true; t.scissor.set(x0, y0, Math.floor((w * (x + 1)) / n) - x0, Math.floor((h * (y + 1)) / n) - y0);
}
export function whole(t: THREE.WebGLRenderTarget) { t.scissorTest = false; t.scissor.set(0, 0, t.width, t.height); }
