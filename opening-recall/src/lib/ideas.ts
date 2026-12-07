import { LIB } from '../data/library';
import { edgeOf } from './library';
import { getState } from './store';

/** The one-line idea behind a move: your own note if you imported one, otherwise the library's. */
export function ideaFor(fromKey: string, san: string): string | undefined {
  const own = getState().rep.find((m) => m.fromKey === fromKey && m.san === san && m.idea);
  return own?.idea ?? edgeOf(LIB, fromKey, san)?.idea;
}
