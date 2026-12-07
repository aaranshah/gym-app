import { isUserMove, reachableIds } from './repertoire';
import type { Card, CardState, RepMove } from './types';

/**
 * Cards come only from the USER's moves: one per (position, your move) pair.
 * Opponent moves never become cards; the bot plays them.
 * Only moves reachable from the start position count (pruned branches drop out).
 */
export function repCards(moves: RepMove[], states: Map<string, CardState>): Card[] {
  const reach = new Set([...reachableIds(moves, 'w'), ...reachableIds(moves, 'b')]);
  return moves
    .filter((m) => isUserMove(m) && reach.has(m.id))
    .map((m) => ({ id: m.id, color: m.color, key: m.fromKey, san: m.san, fen: m.fenBefore, state: states.get(m.id) }));
}
