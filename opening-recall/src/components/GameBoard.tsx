import { useMemo, useState } from 'react';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import { Board } from './Board';
import { cgColor, inCheck, legalDests, squaresToMove } from '../lib/board';
import { turnOf, type Color, type PlayedMove } from '../lib/pos';
import { useSettings } from '../lib/store';
import { useKeys } from '../lib/keys';

interface Props {
  fen: string;
  /** The user's colour: the board faces this side. */
  color: Color;
  lastMove?: { from: string; to: string };
  canMove: boolean;
  shapes?: DrawShape[];
  expectedSan?: string;
  sync?: number;
  onMove?: (m: PlayedMove) => void;
  children?: React.ReactNode;
}

const NO_DESTS = new Map<Key, Key[]>();

/** The board with legal-move handling, auto-orientation to the user's colour and a manual flip. */
export function GameBoard({ fen, color, lastMove, canMove, shapes, expectedSan, sync, onMove, children }: Props) {
  const settings = useSettings();
  const [flipped, setFlipped] = useState(false);
  useKeys({ f: () => setFlipped((x) => !x) });
  const dests = useMemo(() => (canMove ? legalDests(fen) : NO_DESTS), [fen, canMove]);
  const orientation = flipped ? cgColor(color === 'w' ? 'b' : 'w') : cgColor(color);
  const [rejected, setRejected] = useState(0);
  // Test hook (dev builds only): lets browser tests read the position and orientation.
  if (import.meta.env.DEV) (window as unknown as { __board: unknown }).__board = { fen, orientation, canMove };
  return (
    <div className="game-board">
      <Board
        fen={fen}
        orientation={orientation}
        turnColor={cgColor(turnOf(fen))}
        movableColor={canMove ? cgColor(turnOf(fen)) : undefined}
        dests={dests}
        lastMove={lastMove ? [lastMove.from, lastMove.to] : undefined}
        check={inCheck(fen)}
        shapes={shapes}
        showDests={settings.showDests}
        sync={(sync ?? 0) + rejected}
        onMove={(from, to) => {
          const m = squaresToMove(fen, from, to, expectedSan);
          if (m && onMove) onMove(m);
          else setRejected((r) => r + 1);
        }}
      />
      <div className="board-bar">
        {children}
        <button className="ghost" onClick={() => setFlipped((f) => !f)} title="Flip the board (F)" data-key="f">
          Flip
        </button>
      </div>
    </div>
  );
}
