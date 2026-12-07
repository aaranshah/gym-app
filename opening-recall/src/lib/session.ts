import { LIB } from '../data/library';
import { edgeOf, nameAt, type Opening } from './library';
import { START_KEY, type Color } from './pos';
import { indexRep, isUserMove, pathTo, repLines } from './repertoire';
import { localDate, type Card, type CardState, type LearnedRow, type RepMove } from './types';

/** The deepest named opening on the way to each card's position (for grouping and labels). */
export function cardOpenings(cards: Card[], rep: RepMove[]): Map<string, Opening | undefined> {
  const out = new Map<string, Opening | undefined>();
  const idx = { w: indexRep(rep, 'w'), b: indexRep(rep, 'b') };
  for (const c of cards) {
    const path = pathTo(idx[c.color], c.key) ?? [];
    const toKey = rep.find((m) => m.id === c.id)?.toKey;
    out.set(c.id, nameAt(LIB, [START_KEY, ...path.map((m) => m.toKey), ...(toKey ? [toKey] : [])]));
  }
  return out;
}

/** Family name per card ("Sicilian Defence"), or "Other" outside the library. */
export function cardsOpening(cards: Card[], rep: RepMove[]): Map<string, string> {
  const named = cardOpenings(cards, rep);
  return new Map(cards.map((c) => [c.id, named.get(c.id)?.family ?? 'Other']));
}

const libWeight = (m: RepMove) => edgeOf(LIB, m.fromKey, m.san)?.weight ?? 0;

/**
 * Lines still to learn: repertoire lines with at least one of your moves not yet
 * scheduled. Depth-first order keeps lines of the same opening together (blocked learning).
 */
export function linesToLearn(rep: RepMove[], color: Color, states: Map<string, CardState>): RepMove[][] {
  const mine = rep.filter((m) => m.color === color);
  return repLines(mine, color, libWeight).filter((line) => line.some((m) => isUserMove(m) && !states.has(m.id)));
}

export const lineKey = (line: RepMove[]) => line[line.length - 1].toKey;

export function learnedToday(learned: LearnedRow[], now: number): number {
  const today = localDate(now);
  return learned.filter((l) => l.date === today && !l.relearn).length;
}
