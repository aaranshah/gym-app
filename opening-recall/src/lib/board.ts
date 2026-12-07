import { Chess, type Square } from 'chess.js';
import type { Key } from 'chessground/types';
import type { DrawShape } from 'chessground/draw';
import { posKey, type Color, type PlayedMove } from './pos';

export function legalDests(fen: string): Map<Key, Key[]> {
  const chess = new Chess(fen);
  const dests = new Map<Key, Key[]>();
  for (const m of chess.moves({ verbose: true })) {
    const list = dests.get(m.from as Key) ?? [];
    list.push(m.to as Key);
    dests.set(m.from as Key, list);
  }
  return dests;
}

/** Turn a drag or tap (from, to) into a move. Promotes to the expected piece if given, else a queen. */
export function squaresToMove(fen: string, from: string, to: string, expectedSan?: string): PlayedMove | null {
  const chess = new Chess(fen);
  const promo = expectedSan?.match(/=([QRBN])/)?.[1]?.toLowerCase() ?? 'q';
  let mv;
  try {
    mv = chess.move({ from: from as Square, to: to as Square, promotion: promo });
  } catch {
    try {
      mv = chess.move({ from: from as Square, to: to as Square });
    } catch {
      return null;
    }
  }
  const fenAfter = chess.fen();
  return { san: mv.san, uci: mv.from + mv.to + (mv.promotion ?? ''), from: mv.from, to: mv.to, fromKey: posKey(fen), fenBefore: fen, toKey: posKey(fenAfter), fenAfter };
}

/** The move a SAN describes in a position, or null if it is not legal there. */
export function sanToMove(fen: string, san: string): PlayedMove | null {
  const chess = new Chess(fen);
  try {
    const mv = chess.move(san);
    const fenAfter = chess.fen();
    return { san: mv.san, uci: mv.from + mv.to + (mv.promotion ?? ''), from: mv.from, to: mv.to, fromKey: posKey(fen), fenBefore: fen, toKey: posKey(fenAfter), fenAfter };
  } catch {
    return null;
  }
}

export const inCheck = (fen: string) => new Chess(fen).inCheck();

export const arrow = (m: { from: string; to: string }, brush: string): DrawShape => ({ orig: m.from as Key, dest: m.to as Key, brush });
export const ring = (sq: string, brush: string): DrawShape => ({ orig: sq as Key, brush });

export const cgColor = (c: Color) => (c === 'w' ? 'white' : 'black');

/** Same SAN, ignoring check marks and annotations. */
export const sameSan = (a: string, b: string) => a.replace(/[+#!?]/g, '') === b.replace(/[+#!?]/g, '');
