import { decodeCode, type SaveData } from './codec';

/** Where the game lives on the web: pages opened from a file have no address that a friend could open. */
const HOME = 'https://captainjns.github.io/deep-space/';
/** A place takes about 150 characters. Anything much longer is not a place. */
const MAX = 1200;
export function linkOf(code: string, at: { protocol: string; origin: string; pathname: string } = location): string {
  return `${/^https?:$/.test(at.protocol) ? at.origin + at.pathname : HOME}#${code}`;
}
/** Code of a place in the address of the page, if there is one. */
export const codeIn = (hash: string): string | null => (/^#DS\d+-[\w-]+$/.test(hash) && hash.length <= MAX ? hash.slice(1) : null);
/** The address may have been written by anybody: only a place is accepted from it, never somebody's progress. Null when there is nothing of use. */
export async function placeIn(hash: string): Promise<SaveData | null> {
  const code = codeIn(hash); if (!code) return null;
  const d = await decodeCode(code); return d.kind === 'short' ? d : null;
}
