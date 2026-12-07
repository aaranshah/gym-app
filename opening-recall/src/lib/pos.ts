import { Chess } from 'chess.js';

export type Color = 'w' | 'b';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/**
 * A position's identity: board, side to move, castling rights and en passant square,
 * without the move counters. chess.js only writes an en passant square when the capture
 * is actually legal, so the same position reached by different move orders gets one key.
 */
export const posKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
export const START_KEY = posKey(START_FEN);

/** Side to move in a FEN or position key. */
export const turnOf = (fenOrKey: string) => fenOrKey.split(' ')[1] as Color;
export const otherColor = (c: Color): Color => (c === 'w' ? 'b' : 'w');
export const colorName = (c: Color) => (c === 'w' ? 'White' : 'Black');

export const fullName = (name: string, family: string) => (name === family ? family : `${family}: ${name}`);

/** A position key can't be loaded by chess.js on its own; add neutral move counters. */
export const keyToFen = (key: string) => `${key} 0 1`;

export interface PlayedMove {
  san: string;
  uci: string;
  from: string;
  to: string;
  /** Position key and FEN before the move. */
  fromKey: string;
  fenBefore: string;
  /** Position key and FEN after the move. */
  toKey: string;
  fenAfter: string;
}

/** Replay SAN moves (from the start position by default). Throws on an illegal move. */
export function playSans(sans: string[], fen = START_FEN): PlayedMove[] {
  const chess = new Chess(fen);
  return sans.map((san) => {
    const fenBefore = chess.fen();
    let mv;
    try {
      mv = chess.move(san);
    } catch {
      throw new Error(`Illegal move "${san}" in ${fenBefore}`);
    }
    const fenAfter = chess.fen();
    return { san: mv.san, uci: mv.from + mv.to + (mv.promotion ?? ''), from: mv.from, to: mv.to, fromKey: posKey(fenBefore), fenBefore, toKey: posKey(fenAfter), fenAfter };
  });
}

/** "1. e4 e5 2. Nf3", numbered from `startPly` (0 = White's first move). */
export function formatMoves(sans: string[], startPly = 0): string {
  const parts: string[] = [];
  sans.forEach((san, i) => {
    const ply = startPly + i;
    const n = Math.floor(ply / 2) + 1;
    if (ply % 2 === 0) parts.push(`${n}. ${san}`);
    else if (i === 0) parts.push(`${n}... ${san}`);
    else parts.push(san);
  });
  return parts.join(' ');
}

/** Number shown before a move: "7." for White's 7th, "7..." for Black's. */
export const moveNumber = (ply: number) => `${Math.floor(ply / 2) + 1}${ply % 2 === 0 ? '.' : '...'}`;
