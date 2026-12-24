import type { Job, Result } from './protocol';
import GenWorker from './worker?worker&inline';

/** Two background threads: star fields must not wait for a planet that is being generated. */
export class Pool {
  private workers: Worker[] = [];
  private waiting = new Map<number, { ok: (r: never) => void; bad: (e: Error) => void }>();
  private n = 0;
  constructor() {
    for (let i = 0; i < 2; i++) {
      const w = new GenWorker();
      w.onmessage = (e: MessageEvent<{ n: number; r?: never; error?: string }>) => {
        const p = this.waiting.get(e.data.n);
        this.waiting.delete(e.data.n);
        if (e.data.error) p?.bad(new Error(e.data.error)); else p?.ok(e.data.r!);
      };
      this.workers.push(w);
    }
  }
  run<K extends Job['kind']>(job: Extract<Job, { kind: K }>): Promise<Result[K]> {
    const n = ++this.n, fast = job.kind === 'stars' || job.kind === 'mapLocal';
    return new Promise((ok, bad) => {
      this.waiting.set(n, { ok, bad });
      this.workers[fast ? 0 : 1].postMessage({ n, job });
    });
  }
}
