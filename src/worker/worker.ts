import { runJob, transfers } from './jobs';
import type { Job } from './protocol';

self.onmessage = (e: MessageEvent<{ n: number; job: Job }>) => {
  const { n, job } = e.data;
  try {
    const r = runJob(job as never);
    (self as unknown as Worker).postMessage({ n, r }, transfers(r));
  } catch (err) {
    (self as unknown as Worker).postMessage({ n, error: String(err) });
  }
};
