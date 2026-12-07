import { isUserMove, type RepIndex } from './repertoire';
import type { RepMove } from './types';

/**
 * Review planning: how the bot steers a run towards due cards.
 */

/** Card ids (your moves) reachable from a position through the repertoire. Memoised per index. */
export function makeReach(idx: RepIndex): (key: string) => Set<string> {
  const memo = new Map<string, Set<string>>();
  const visit = (key: string, onPath: Set<string>): Set<string> => {
    const hit = memo.get(key);
    if (hit) return hit;
    const out = new Set<string>();
    onPath.add(key);
    for (const m of idx.get(key) ?? []) {
      if (isUserMove(m)) out.add(m.id);
      if (onPath.has(m.toKey)) continue;
      for (const id of visit(m.toKey, onPath)) out.add(id);
    }
    onPath.delete(key);
    memo.set(key, out);
    return out;
  };
  return (key) => visit(key, new Set());
}

export interface SteerCtx {
  idx: RepIndex;
  reach: (key: string) => Set<string>;
  /** Due cards not yet graded this session. */
  remaining: Set<string>;
  /** The card this run is heading for (if still remaining). */
  target?: string;
  /** 0..1, how weak a (not due) card is: 1 − retrievability. */
  weakness: (cardId: string) => number;
  /** Library popularity of a move. */
  popularity: (m: RepMove) => number;
  rand?: () => number;
}

function weightedPick<T>(items: T[], weight: (t: T) => number, rand: () => number): T {
  const ws = items.map((t) => Math.max(0, weight(t)));
  const total = ws.reduce((a, b) => a + b, 0);
  if (total <= 0) return items[Math.floor(rand() * items.length)];
  let r = rand() * total;
  for (let i = 0; i < items.length; i++) {
    r -= ws[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

/**
 * Choose the opponent's reply where the repertoire branches:
 * 1. a branch that leads to this run's target card;
 * 2. otherwise one that leads to other due cards (weighted by how many);
 * 3. otherwise by popularity, boosted towards weak cards.
 */
export function chooseOpponentMove(key: string, ctx: SteerCtx): RepMove | null {
  const options = ctx.idx.get(key) ?? [];
  if (!options.length) return null;
  const rand = ctx.rand ?? Math.random;
  const dueIn = (m: RepMove) => {
    let n = 0;
    for (const id of ctx.reach(m.toKey)) if (ctx.remaining.has(id)) n++;
    return n;
  };
  if (ctx.target && ctx.remaining.has(ctx.target)) {
    const toTarget = options.filter((m) => ctx.reach(m.toKey).has(ctx.target!));
    if (toTarget.length) return weightedPick(toTarget, (m) => 1 + dueIn(m), rand);
  }
  const withDue = options.filter((m) => dueIn(m) > 0);
  if (withDue.length) return weightedPick(withDue, dueIn, rand);
  const weak = (m: RepMove) => {
    const ids = [...ctx.reach(m.toKey)];
    return ids.length ? ids.reduce((s, id) => s + ctx.weakness(id), 0) / ids.length : 0;
  };
  return weightedPick(options, (m) => Math.max(0.5, ctx.popularity(m)) * (1 + 3 * weak(m)), rand);
}

/** Does any remaining due card lie ahead of this position? */
export function dueAhead(key: string, reach: (key: string) => Set<string>, remaining: Set<string>): boolean {
  for (const id of reach(key)) if (remaining.has(id)) return true;
  return false;
}

/**
 * Drop-in: start the board a few plies before the card's position and animate the
 * last two or three moves for context. Returns the ply to start from, or 0 to play
 * from move 1.
 */
export function dropInStart(pathLength: number, rate: number, rand: () => number = Math.random): number {
  if (pathLength < 4 || rand() >= rate) return 0;
  const context = Math.min(pathLength, rand() < 0.5 ? 4 : 5);
  return pathLength - context;
}
