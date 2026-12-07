import { playSans, START_KEY, turnOf, type Color } from './pos';
import type { RepMove } from './types';

/**
 * A repertoire is a set of moves keyed by position. For the user's own side there is
 * exactly one move per position; for the opponent's side, any number of prepared replies.
 * Because it is keyed by position, a move learned in one line also covers every other
 * line that transposes into the same position.
 */

export const repId = (color: Color, fromKey: string, san: string) => `${color}|${fromKey}|${san}`;

/** Is this a move by the repertoire's owner (as opposed to a prepared opponent reply)? */
export const isUserMove = (m: { color: Color; fromKey: string }) => turnOf(m.fromKey) === m.color;

export type RepIndex = Map<string, RepMove[]>;

export function indexRep(moves: RepMove[], color: Color): RepIndex {
  const idx: RepIndex = new Map();
  for (const m of moves) {
    if (m.color !== color) continue;
    const list = idx.get(m.fromKey);
    if (list) list.push(m);
    else idx.set(m.fromKey, [m]);
  }
  return idx;
}

/** Keep only the first `userMoves` of your own moves (0 = all), and drop trailing opponent moves. */
export function truncateLine(sans: string[], color: Color, userMoves = 0): string[] {
  const out: string[] = [];
  let mine = 0;
  for (let i = 0; i < sans.length; i++) {
    out.push(sans[i]);
    const isMine = (i % 2 === 0 ? 'w' : 'b') === color;
    if (isMine && ++mine === userMoves) break;
  }
  while (out.length && ((out.length - 1) % 2 === 0 ? 'w' : 'b') !== color) out.pop();
  return out;
}

export interface Conflict {
  ply: number;
  key: string;
  existing: string;
  proposed: string;
}

export interface AddResult {
  moves: RepMove[];
  added: RepMove[];
  removed: RepMove[];
  conflicts: Conflict[];
}

/**
 * Add a line (SAN from the start) to the `color` repertoire. If the line asks for a
 * different move than the one you already play somewhere, nothing is added and the
 * conflicts are returned, unless `replace` is set: then your old move is replaced and
 * anything only reachable through it is pruned.
 */
export function addLine(moves: RepMove[], color: Color, sans: string[], opts: { replace?: boolean; now?: number; ideas?: (string | undefined)[] } = {}): AddResult {
  const now = opts.now ?? Date.now();
  const idx = indexRep(moves, color);
  const played = playSans(sans);
  const conflicts: Conflict[] = [];
  played.forEach((m, ply) => {
    if (turnOf(m.fromKey) !== color) return;
    const mine = idx.get(m.fromKey)?.[0];
    if (mine && mine.san !== m.san) conflicts.push({ ply, key: m.fromKey, existing: mine.san, proposed: m.san });
  });
  if (conflicts.length && !opts.replace) return { moves, added: [], removed: [], conflicts };

  let next = moves;
  const added: RepMove[] = [];
  let removed: RepMove[] = [];
  if (conflicts.length) {
    const drop = new Set(conflicts.map((c) => repId(color, c.key, c.existing)));
    removed = next.filter((m) => drop.has(m.id));
    next = next.filter((m) => !drop.has(m.id));
  }
  const have = new Set(next.map((m) => m.id));
  played.forEach((m, ply) => {
    const id = repId(color, m.fromKey, m.san);
    if (have.has(id)) return;
    have.add(id);
    const rm: RepMove = { id, color, fromKey: m.fromKey, toKey: m.toKey, san: m.san, uci: m.uci, fenBefore: m.fenBefore, fenAfter: m.fenAfter, addedAt: now };
    const idea = opts.ideas?.[ply];
    if (idea) rm.idea = idea;
    added.push(rm);
  });
  next = [...next, ...added];
  if (removed.length) {
    const pruned = dropUnreachable(next, color);
    removed = [...removed, ...pruned.removed];
    next = pruned.moves;
  }
  return { moves: next, added, removed, conflicts };
}

/** Ids of the `color` moves reachable from the start position. */
export function reachableIds(moves: RepMove[], color: Color): Set<string> {
  const idx = indexRep(moves, color);
  const seen = new Set<string>();
  const visited = new Set<string>([START_KEY]);
  const queue = [START_KEY];
  while (queue.length) {
    const key = queue.shift()!;
    for (const m of idx.get(key) ?? []) {
      seen.add(m.id);
      if (!visited.has(m.toKey)) {
        visited.add(m.toKey);
        queue.push(m.toKey);
      }
    }
  }
  return seen;
}

function dropUnreachable(moves: RepMove[], color: Color) {
  const reach = reachableIds(moves, color);
  const removed = moves.filter((m) => m.color === color && !reach.has(m.id));
  return { moves: removed.length ? moves.filter((m) => m.color !== color || reach.has(m.id)) : moves, removed };
}

/** Remove one move and everything that is only reachable through it. */
export function pruneMove(moves: RepMove[], id: string): { moves: RepMove[]; removed: RepMove[] } {
  const target = moves.find((m) => m.id === id);
  if (!target) return { moves, removed: [] };
  const pruned = dropUnreachable(
    moves.filter((m) => m.id !== id),
    target.color,
  );
  return { moves: pruned.moves, removed: [target, ...pruned.removed] };
}

/** Order children: by a popularity weight (higher first), then by when they were added. */
export type WeightFn = (m: RepMove) => number;

/** Every line of the repertoire, from the start to a position with no continuation. */
export function repLines(moves: RepMove[], color: Color, weight: WeightFn = () => 0, limit = 4000): RepMove[][] {
  const idx = indexRep(moves, color);
  const out: RepMove[][] = [];
  const onPath = new Set<string>([START_KEY]);
  const walk = (key: string, path: RepMove[]) => {
    if (out.length >= limit) return;
    const kids = (idx.get(key) ?? []).filter((m) => !onPath.has(m.toKey)).sort((a, b) => weight(b) - weight(a) || a.addedAt - b.addedAt);
    if (!kids.length) {
      if (path.length) out.push(path);
      return;
    }
    for (const m of kids) {
      onPath.add(m.toKey);
      walk(m.toKey, [...path, m]);
      onPath.delete(m.toKey);
    }
  };
  walk(START_KEY, []);
  return out;
}

/** Shortest path of repertoire moves from the start to `key`, or null if unreachable. */
export function pathTo(idx: RepIndex, key: string): RepMove[] | null {
  if (key === START_KEY) return [];
  const prev = new Map<string, RepMove>();
  const queue = [START_KEY];
  const seen = new Set(queue);
  while (queue.length) {
    const k = queue.shift()!;
    for (const m of idx.get(k) ?? []) {
      if (seen.has(m.toKey)) continue;
      seen.add(m.toKey);
      prev.set(m.toKey, m);
      if (m.toKey === key) {
        const path: RepMove[] = [];
        let cur: string = key;
        while (cur !== START_KEY) {
          const step = prev.get(cur)!;
          path.unshift(step);
          cur = step.fromKey;
        }
        return path;
      }
      queue.push(m.toKey);
    }
  }
  return null;
}

/** How a library line relates to the repertoire. */
export function lineStatus(moves: RepMove[], color: Color, sans: string[]): 'in' | 'partial' | 'conflict' | 'none' {
  const idx = indexRep(moves, color);
  const played = playSans(sans);
  let have = 0;
  for (const m of played) {
    const here = idx.get(m.fromKey) ?? [];
    if (here.some((x) => x.san === m.san)) have++;
    else if (turnOf(m.fromKey) === color && here.length) return 'conflict';
  }
  return have === played.length ? 'in' : have > 0 && have * 2 >= played.length ? 'partial' : 'none';
}
