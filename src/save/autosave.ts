import { Emitter } from '../core/events';
import { decodeSync, encodeSync, type SaveData } from './codec';
import { apply, capture, StableTracker, type Game } from './progress';

export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
/** Seconds between autosaves. */
export const AUTOSAVE_EVERY = 60;
const SLOTS = ['ds.save.a', 'ds.save.b'] as const;
const BACKUP = 'ds.backup', LOCK = 'ds.tab';
/**
 * Second home of the autosave. Browsers write localStorage to the disk with a delay of up to a minute,
 * so a crash or a power cut could lose it; this one is on the disk before the save counts as done.
 */
export interface Durable { load(keys: readonly string[]): Promise<(string | null)[]>; put(k: string, v: string): Promise<void> }

const LOCK_BEAT = 2000, LOCK_STALE = 7000;

export type SaveEvents = { saved: Record<string, never>; failed: Record<string, never>; otherTab: { active: boolean } };

/** Two alternating copies with checksums, a backup before loading, and a lock between tabs. */
export class SaveManager {
  readonly events = new Emitter<SaveEvents>();
  readonly stable = new StableTracker();
  private seq = 0;
  private timer = 0;
  private failedOnce = false;
  private readonly tab = Math.random().toString(36).slice(2);
  private beat = 0;
  /** True when another tab is saving and this one is not. */
  blocked = false;
  enabled = false;
  /** The debug mode: nothing that happens now may replace the real progress. */
  paused = false;

  constructor(private game: Game, private store: Store | null, private now: () => number = () => Date.now(), private durable: Durable | null = null) {
    this.seq = this.newest()?.seq ?? 0;
  }

  // ---- Reading ----
  private copies: (string | null)[] = [];
  /** Reads the durable copies. Call once before looking for the latest save. */
  async prepare() {
    try { this.copies = (await this.durable?.load(SLOTS)) ?? []; } catch { this.copies = []; }
    this.seq = Math.max(this.seq, this.newest()?.seq ?? 0);
  }
  private read(k: string): { seq: number; data: SaveData } | null { try { return this.parse(this.store?.getItem(k)); } catch { return null; } }
  private parse(s: string | null | undefined): { seq: number; data: SaveData } | null {
    try {
      const i = s ? s.indexOf('|') : -1;
      if (!s || i < 1) return null;
      const seq = Number(s.slice(0, i));
      return Number.isSafeInteger(seq) ? { seq, data: decodeSync(s.slice(i + 1)) } : null;
    } catch { return null; }
  }
  /** The latest undamaged copy. */
  newest(): { seq: number; data: SaveData } | null {
    const list = [...SLOTS.map((k) => this.read(k)), ...this.copies.map((c) => this.parse(c))].filter((x) => x !== null).sort((a, b) => b.seq - a.seq);
    return list[0] ?? null;
  }

  // ---- Writing ----
  save(): boolean {
    if (!this.enabled || this.blocked || this.paused) return false;
    this.timer = 0;
    if (!this.claim()) return false;
    const seq = this.seq + 1;
    const text = `${seq}|${encodeSync(capture(this.game, this.stable, 'full'))}`;
    this.seq = seq; this.copies[seq % 2] = text;
    let ordinary = false;
    try { if (this.store) { this.store.setItem(SLOTS[seq % 2], text); ordinary = true; } } catch { /* full or forbidden */ }
    const done = () => { this.failedOnce = false; this.events.emit('saved', {}); };
    const fail = () => { if (!this.failedOnce) { this.failedOnce = true; this.events.emit('failed', {}); } };
    if (this.durable) this.durable.put(SLOTS[seq % 2], text).then(() => { if (!ordinary) done(); }, () => { if (!ordinary) fail(); });
    else if (!ordinary) fail();
    if (ordinary) done();
    return ordinary || !!this.durable;
  }
  /** Every frame, with real seconds: the interval does not depend on pauses or game speed. */
  tick(dt: number) {
    if (!this.enabled) return;
    this.stable.tick(this.game.sim, this.game.rig?.q);
    this.timer += dt; this.beat += dt * 1000;
    if (this.beat >= LOCK_BEAT) { this.beat = 0; this.claim(); }
    if (this.timer >= AUTOSAVE_EVERY) this.save();
  }

  // ---- One saving tab ----
  private claim(): boolean {
    if (!this.store) return true;
    let mine = true;
    try {
      const raw = this.store.getItem(LOCK);
      const [id, ts] = (raw ?? '').split('|');
      mine = !raw || id === this.tab || this.now() - Number(ts) > LOCK_STALE || Number(ts) > this.now() + LOCK_STALE;
      if (mine) {
        if (id !== this.tab) { const n = this.newest(); if (n && this.blocked) this.seq = Math.max(this.seq, n.seq); }
        this.store.setItem(LOCK, `${this.tab}|${this.now()}`);
      }
    } catch { /* an unwritable storage is reported by save() */ }
    if (mine === this.blocked) { this.blocked = !mine; this.events.emit('otherTab', { active: this.blocked }); }
    return mine;
  }
  start() { this.enabled = true; this.blocked = false; this.timer = 0; this.claim(); }
  release() {
    try { if (this.store?.getItem(LOCK)?.startsWith(this.tab)) this.store.removeItem(LOCK); } catch { /* nothing to release */ }
  }

  // ---- Loading with undo ----
  load(d: SaveData): { relocated: boolean } {
    if (this.enabled) { try { this.store?.setItem(BACKUP, `0|${encodeSync(capture(this.game, this.stable, 'full'))}`); } catch { /* undo is lost, loading still works */ } }
    this.memoryBackup = this.enabled ? capture(this.game, this.stable, 'full') : this.newest()?.data ?? null;
    const r = apply(this.game, d);
    this.stable.reset();
    return r;
  }
  private memoryBackup: SaveData | null = null;
  get canUndo() { return !!this.memoryBackup || !!this.read(BACKUP); }
  undo(): boolean {
    const b = this.memoryBackup ?? this.read(BACKUP)?.data;
    if (!b) return false;
    apply(this.game, b);
    this.stable.reset(); this.memoryBackup = null;
    try { this.store?.removeItem(BACKUP); } catch { /* ignored */ }
    return true;
  }
}
