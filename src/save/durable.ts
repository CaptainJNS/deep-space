import type { Durable } from './autosave';

/** Autosave copies in IndexedDB with strict durability. */
export function openDurable(): Durable | null {
  if (typeof indexedDB === 'undefined') return null;
  let db: Promise<IDBDatabase> | null = null;
  const open = () => (db ??= new Promise((ok, bad) => {
    const q = indexedDB.open('deep-space', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('saves');
    q.onsuccess = () => ok(q.result); q.onerror = () => bad(q.error); q.onblocked = () => bad(new Error('blocked'));
    // Some browsers never answer for pages opened from a file.
    setTimeout(() => bad(new Error('timeout')), 3000);
  }));
  return {
    async load(keys) {
      const s = (await open()).transaction('saves').objectStore('saves');
      return Promise.all(keys.map((k) => new Promise<string | null>((ok) => { const g = s.get(k); g.onsuccess = () => ok(typeof g.result === 'string' ? g.result : null); g.onerror = () => ok(null); })));
    },
    async put(k, v) {
      const tx = (await open()).transaction('saves', 'readwrite', { durability: 'strict' });
      tx.objectStore('saves').put(v, k);
      await new Promise<void>((ok, bad) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => bad(tx.error); });
    },
  };
}
