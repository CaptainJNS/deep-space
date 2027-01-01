import type { Bank, Instrument, Zone } from './sampler';
import manifest from './samples/manifest.json';

/** The recordings travel inside the one HTML file of the game. */
const FILES = import.meta.glob<string>('./samples/*.m4a', { eager: true, query: '?inline', import: 'default' });

const bytes = (url: string) => Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer;

/** The rate the recordings are decoded at. */
export const SAMPLE_RATE = 32000;

/** Decodes one instrument after another into `bank`. One that cannot be decoded stays with its synthesizer. */
export async function loadSamples(ctx: BaseAudioContext, bank: Bank): Promise<void> {
  for (const [name, list] of Object.entries(manifest) as [Instrument, (string | number)[][]][]) {
    try {
      bank[name] = await Promise.all(list.map(async ([file, midi, onset, start, end]): Promise<Zone> => ({
        buffer: await ctx.decodeAudioData(bytes(FILES[`./samples/${file}.m4a`])),
        midi: midi as number,
        ...(start === undefined ? {} : { onset: onset as number, loop: [start as number, end as number] }),
      })));
    } catch (error) {
      console.warn(`no recordings of ${name}, the synthesizer plays instead`, error);
    }
  }
}
