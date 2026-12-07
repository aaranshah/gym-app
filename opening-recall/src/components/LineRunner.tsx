import { useEffect, useMemo, useRef, useState } from 'react';
import type { DrawShape } from 'chessground/draw';
import { GameBoard } from './GameBoard';
import { MoveList } from './MoveList';
import { OpeningName } from './OpeningName';
import { arrow, ring } from '../lib/board';
import { ideaFor } from '../lib/ideas';
import { playSans, START_FEN, START_KEY, type Color } from '../lib/pos';
import { playMoveSound, sounds } from '../lib/sound';

export type HintLevel = 'arrow' | 'faint' | 'none';

export interface RunResult {
  mistakes: number;
  missed: number[];
}

interface Props {
  sans: string[];
  color: Color;
  /** Hint for the user's move at a given ply. Default: none. */
  hintAt?: (ply: number) => HintLevel;
  /** Show the idea of your next move before you play it (guided play). */
  ideasBefore?: boolean;
  /** Stop after this many plies (default: the whole line). */
  endPly?: number;
  onDone: (r: RunResult) => void;
  header?: React.ReactNode;
  side?: React.ReactNode;
}

const BOT_DELAY = 480;

/**
 * Plays a fixed line: the bot makes the opponent's moves, the user must produce theirs.
 * A wrong move is not played: the correct move is shown with its idea and the user plays it.
 */
export function LineRunner({ sans, color, hintAt, ideasBefore, endPly, onDone, header, side }: Props) {
  const moves = useMemo(() => playSans(sans), [sans]);
  const end = endPly ?? sans.length;
  const [ply, setPly] = useState(0);
  const [missed, setMissed] = useState<Set<number>>(new Set());
  const [wrongAt, setWrongAt] = useState<number | null>(null);
  const [sync, setSync] = useState(0);
  const done = useRef(false);

  const userTurn = ply < end && (ply % 2 === 0 ? 'w' : 'b') === color;
  const fen = ply === 0 ? START_FEN : moves[ply - 1].fenAfter;
  const keys = useMemo(() => [START_KEY, ...moves.slice(0, ply).map((m) => m.toKey)], [moves, ply]);

  useEffect(() => {
    if (ply > 0) playMoveSound(moves[ply - 1].san);
  }, [ply, moves]);

  // Bot plays the opponent's moves.
  useEffect(() => {
    if (ply >= end || userTurn) return;
    const t = setTimeout(() => setPly((p) => p + 1), BOT_DELAY);
    return () => clearTimeout(t);
  }, [ply, end, userTurn]);

  useEffect(() => {
    if (ply >= end && !done.current) {
      done.current = true;
      const t = setTimeout(() => onDone({ mistakes: missed.size, missed: [...missed] }), 350);
      return () => clearTimeout(t);
    }
  }, [ply, end, missed, onDone]);

  const expected = moves[ply];
  const onMove = (m: { san: string }) => {
    if (!userTurn) return;
    if (m.san === expected.san) {
      setWrongAt(null);
      setPly((p) => p + 1);
      return;
    }
    sounds.wrong();
    setMissed((s) => new Set(s).add(ply));
    setWrongAt(ply);
    setSync((n) => n + 1);
  };

  const hint = userTurn ? (wrongAt === ply ? 'arrow' : hintAt?.(ply) ?? 'none') : 'none';
  const shapes: DrawShape[] = [];
  if (userTurn && hint !== 'none') shapes.push(arrow(expected, hint === 'faint' ? 'faint' : wrongAt === ply ? 'hint' : 'book'));
  if (userTurn && wrongAt === ply) shapes.push(ring(expected.from, 'hint'));

  const last = ply > 0 ? moves[ply - 1] : null;
  const lastIdea = last ? ideaFor(last.fromKey, last.san) : undefined;
  const nextIdea = userTurn ? ideaFor(expected.fromKey, expected.san) : undefined;

  let note: React.ReactNode = null;
  if (userTurn && wrongAt === ply) {
    note = (
      <div className="note miss" role="status">
        <strong>Not this one. Play {expected.san}.</strong>
        {nextIdea && <p>{nextIdea}</p>}
      </div>
    );
  } else if (userTurn && ideasBefore && nextIdea && hint !== 'none') {
    note = (
      <div className="note idea">
        <strong>Your move: {expected.san}</strong>
        <p>{nextIdea}</p>
      </div>
    );
  } else if (lastIdea) {
    note = (
      <div className="note idea">
        <strong>{last!.san}</strong>
        <p>{lastIdea}</p>
      </div>
    );
  }

  return (
    <div className="trainer">
      <div className="trainer-board">
        <OpeningName keys={keys} />
        <GameBoard fen={fen} color={color} lastMove={last ?? undefined} canMove={userTurn} shapes={shapes} expectedSan={expected?.san} sync={sync} onMove={onMove} />
      </div>
      <aside className="trainer-side">
        {header}
        <div className="turn-line">{ply >= end ? 'Line complete' : userTurn ? 'Your move' : 'Opponent is moving…'}</div>
        {note}
        <MoveList sans={sans} upto={ply} missed={missed} pending={userTurn} />
        {side}
      </aside>
    </div>
  );
}
