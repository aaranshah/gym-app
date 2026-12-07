import { isUserMove } from './repertoire';
import type { RepMove } from './types';

export interface Chunk {
  /** First ply that is new in this chunk (previewed and hinted). */
  newFromPly: number;
  /** Play from the start up to (not including) this ply. */
  endPly: number;
}

export const CHUNK = 4;
export const MAX_UNCHUNKED = 8;
export const CLEAN_PASSES = 2;

/**
 * Split a line for learning. Moves you already know (scheduled cards) are not taught
 * again. If more than 8 of your moves are new, they are taught in chunks that build up:
 * moves 1–4, then 1–8, then 1–12 ... always played from the start.
 * With `focusId` (re-learning a leech), the line stops at that card and the two moves
 * before it are taught again.
 */
export function learnPlan(line: RepMove[], isScheduled: (id: string) => boolean, focusId?: string): Chunk[] {
  let userPlies = line.map((m, p) => (isUserMove(m) ? p : -1)).filter((p) => p >= 0);
  let n0: number;
  if (focusId) {
    const f = userPlies.findIndex((p) => line[p].id === focusId);
    userPlies = userPlies.slice(0, f + 1);
    n0 = Math.max(0, f - 2);
  } else {
    n0 = userPlies.findIndex((p) => !isScheduled(line[p].id));
    if (n0 < 0) n0 = 0;
  }
  const total = userPlies.length;
  if (!total) return [];
  const ends: number[] = [];
  if (total - n0 <= MAX_UNCHUNKED) ends.push(total);
  else {
    for (let e = n0 + CHUNK; e < total; e += CHUNK) ends.push(e);
    ends.push(total);
  }
  return ends.map((end, i) => ({ newFromPly: userPlies[i === 0 ? n0 : ends[i - 1]], endPly: userPlies[end - 1] + 1 }));
}
