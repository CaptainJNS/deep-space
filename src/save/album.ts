/** A picture taken in photo mode, small enough to keep. It stays in this browser and never travels with a save code. */
export interface Shot {
  key: number; date: number; play: number;
  /** The object in the picture and the place, for the caption. */
  id: string | null; place: string;
  /** The body the ship was at: the name of the place is not shown in a journey that has not found it. */
  near?: string;
  jpeg: Blob;
}
export const ALBUM_LIMIT = 300;
const DB = 'deep-space-album', STORE = 'shots';

/** Pictures in IndexedDB. Where it does not work, they last until the tab closes. */
export class Album {
  private list: Shot[] | null = null; private db: Promise<IDBDatabase> | null = null;
  private open(): Promise<IDBDatabase> {
    return (this.db ??= new Promise((ok, bad) => {
      if (typeof indexedDB === 'undefined') { bad(new Error('no storage')); return; }
      const q = indexedDB.open(DB, 1);
      q.onupgradeneeded = () => q.result.createObjectStore(STORE, { keyPath: 'key' });
      q.onsuccess = () => ok(q.result); q.onerror = () => bad(q.error); q.onblocked = () => bad(new Error('blocked'));
      // Some browsers never answer for pages opened from a file.
      setTimeout(() => bad(new Error('timeout')), 3000);
    }));
  }
  private async change(fn: (s: IDBObjectStore) => void) {
    try {
      const tx = (await this.open()).transaction(STORE, 'readwrite'); fn(tx.objectStore(STORE));
      await new Promise<void>((ok, bad) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => bad(tx.error); });
    } catch { /* kept in memory only */ }
  }
  /** The newest first. */
  async all(): Promise<Shot[]> {
    if (this.list) return this.list;
    let found: Shot[] = [];
    try {
      const s = (await this.open()).transaction(STORE).objectStore(STORE);
      found = await new Promise<Shot[]>((ok, bad) => { const g = s.getAll() as IDBRequest<Shot[]>; g.onsuccess = () => ok(g.result); g.onerror = () => bad(g.error); });
    } catch { /* nothing kept */ }
    return (this.list ??= found.filter((x) => x.jpeg instanceof Blob).sort((a, b) => b.key - a.key));
  }
  async add(shot: Omit<Shot, 'key'>): Promise<Shot> {
    const list = await this.all(), s = { ...shot, key: Math.max(Date.now(), (list[0]?.key ?? 0) + 1) }; list.unshift(s);
    const old = list.splice(ALBUM_LIMIT);
    await this.change((db) => { db.put(s); for (const x of old) db.delete(x.key); });
    return s;
  }
  async remove(key: number) {
    const list = await this.all(), i = list.findIndex((x) => x.key === key); if (i >= 0) list.splice(i, 1);
    await this.change((db) => db.delete(key));
  }
}
/** A small copy of a picture. */
export async function shrink(png: Blob, width = 720): Promise<Blob | null> {
  const img = await createImageBitmap(png), w = Math.min(width, img.width), c = document.createElement('canvas');
  c.width = w; c.height = Math.max(1, Math.round((img.height * w) / img.width));
  const x = c.getContext('2d'); if (!x) return null;
  x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height); img.close();
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.86));
}
