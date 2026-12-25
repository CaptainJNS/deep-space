import type { FlightInput } from '../flight/sim';

export type Action = 'lock' | 'stop' | 'pick' | 'unlock' | 'orbit' | 'autopilot' | 'map' | 'routes' | 'photo' | 'ship' | 'hide' | 'fullscreen' | 'escape' | 'menu' | 'journal' | 'debug' | 'dock' | 'perk' | 'next' | 'slot1' | 'slot2' | 'slot3' | 'slot4';
/** Keys are identified by physical position, so any keyboard layout works. */
export const BINDINGS: Record<string, Action> = {
  KeyF: 'lock', KeyT: 'stop', KeyO: 'orbit', KeyG: 'autopilot', KeyM: 'map', KeyR: 'routes', KeyC: 'photo', KeyV: 'ship', KeyH: 'hide',
  Enter: 'fullscreen', NumpadEnter: 'fullscreen', Escape: 'escape', KeyP: 'menu', KeyJ: 'journal', KeyN: 'dock', KeyX: 'perk', Tab: 'next', Digit1: 'slot1', Digit2: 'slot2', Digit3: 'slot3', Digit4: 'slot4', ...(__DEBUG__ ? { KeyB: 'debug' as const } : {}),
};
const HELD = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'Space', 'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown']);
/** An arrow acts as one wheel notch when pressed and as a steady scroll when held. */
export const HOLD_DELAY = 0.32, HOLD_RATE = 9;

const isTyping = (t: EventTarget | null) => {
  const e = t as HTMLElement | null;
  return !!e && (e.tagName === 'TEXTAREA' || e.isContentEditable || (e.tagName === 'INPUT' && !/^(range|checkbox|radio|button)$/.test((e as HTMLInputElement).type)));
};

export class Input {
  onAction: (a: Action, e: Event) => void = () => {};
  /** Wheel notches and arrow steps go here while the map or a panel is open. */
  onSteps: ((n: number) => boolean) | null = null;
  onCapture: (on: boolean) => void = () => {};
  sensitivity = 1; invertY = false;
  private keys = new Set<string>();
  private dx = 0; private dy = 0; private steps = 0;
  private held: Record<string, number> = {};
  captured = false;
  /** The left button is held down in flight. */
  firing = false;
  /** A key that is held: only those that act while they are down ask for it. */
  down(code: string) { return this.keys.has(code); }
  private dragging = false; private dragged = 0;
  private noLock = false;

  constructor(private canvas: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (isTyping(e.target)) { if (e.code === 'Escape') this.onAction('escape', e); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Focused buttons keep their own Space and Enter.
      const onButton = (e.target as HTMLElement | null)?.closest?.('button, a, select, input') && !this.captured;
      if (onButton && (e.code === 'Space' || e.code === 'Enter')) return;
      if (HELD.has(e.code)) {
        if (onButton && e.code.startsWith('Arrow') && ['INPUT', 'SELECT'].includes((e.target as HTMLElement).tagName)) return;
        if (!e.repeat) { this.keys.add(e.code); if (e.code === 'ArrowUp') this.addSteps(1); if (e.code === 'ArrowDown') this.addSteps(-1); }
        e.preventDefault();
        return;
      }
      const a = BINDINGS[e.code];
      // Outside of the flight Tab walks through the buttons as everywhere.
      if (a === 'next' && !this.captured) return;
      if (a) { e.preventDefault(); if (!e.repeat) { this.keys.add(e.code); this.onAction(a, e); } }
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); delete this.held[e.code]; });
    window.addEventListener('blur', () => { this.keys.clear(); this.firing = false; this.held = {}; });
    window.addEventListener('wheel', (e) => {
      if ((e.target as HTMLElement).closest?.('[data-scroll]')) return;
      const n = e.deltaMode === 1 ? e.deltaY / 3 : e.deltaMode === 2 ? e.deltaY : e.deltaY / 100;
      this.addSteps(-Math.max(-3, Math.min(3, n)));
    }, { passive: true });
    window.addEventListener('mousemove', (e) => {
      if (this.captured || this.dragging) { this.dx += e.movementX; this.dy += e.movementY; this.dragged += Math.abs(e.movementX) + Math.abs(e.movementY); }
    });
    // Left button locks the object under the reticle, right button drops the lock. The click that returns the cursor to the game does neither.
    canvas.addEventListener('mousedown', (e) => {
      if (!this.captured) return;
      if (e.button === 2) this.onAction('unlock', e);
      if (e.button !== 0) return; this.firing = true;
      if (this.noLock) { this.dragging = true; this.dragged = 0; } else this.onAction('pick', e);
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.firing = false;
      // Without a captured cursor the left button also turns the view: only a click in place counts.
      if (e.button === 0 && this.dragging && this.dragged < 5) this.onAction('pick', e);
      this.dragging = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const on = document.pointerLockElement === canvas;
      if (on !== this.captured) { this.captured = on; if (!on) { this.keys.clear(); this.held = {}; this.firing = false; } this.onCapture(on); }
    });
  }
  private addSteps(n: number) { if (!this.onSteps?.(n)) this.steps += n; }

  /** Asks for the cursor. Falls back to dragging with the mouse where locking is not available. */
  async capture(): Promise<boolean> {
    if (this.captured) return true;
    try {
      const r = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (r) await r;
      else await new Promise<void>((ok, bad) => {
        // Older Safari reports the result only through events.
        document.addEventListener('pointerlockchange', () => ok(), { once: true });
        document.addEventListener('pointerlockerror', () => bad(new DOMException('refused', 'SecurityError')), { once: true });
      });
      this.noLock = false;
      return document.pointerLockElement === this.canvas;
    } catch (e) {
      // Right after Esc the browser refuses for about a second; a second click works.
      if (e instanceof DOMException && e.name === 'SecurityError') return false;
      this.noLock = true; this.captured = true; this.onCapture(true);
      return true;
    }
  }
  release() {
    this.keys.clear(); this.held = {};
    if (document.pointerLockElement) document.exitPointerLock();
    else if (this.captured) { this.captured = false; this.onCapture(false); }
  }

  /** Collects everything since the last call. */
  poll(dt: number): FlightInput {
    for (const [code, dir] of [['ArrowUp', 1], ['ArrowDown', -1]] as const) {
      if (!this.keys.has(code)) continue;
      // The frame in which the key went down does not count: it may be a long one.
      const t = (this.held[code] = code in this.held ? this.held[code] + dt : 0);
      if (t > HOLD_DELAY) this.addSteps(dir * HOLD_RATE * dt);
    }
    const k = (c: string) => this.keys.has(c), s = 0.0016 * this.sensitivity;
    const out: FlightInput = {
      yaw: -this.dx * s, pitch: -this.dy * s * (this.invertY ? -1 : 1), roll: (k('KeyQ') ? 1 : 0) - (k('KeyE') ? 1 : 0),
      thrust: k('KeyW'), brake: k('KeyS'), left: k('KeyA'), right: k('KeyD'), boost: k('ShiftLeft') || k('ShiftRight'), warp: k('Space'), steps: this.steps,
    };
    this.dx = this.dy = this.steps = 0;
    return out;
  }
}
