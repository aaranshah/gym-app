import { useEffect, useMemo, useState } from 'react';
import { GameBoard } from './GameBoard';
import { MoveList } from './MoveList';
import { OpeningName } from './OpeningName';
import { ideaFor } from '../lib/ideas';
import { colorName, moveNumber, playSans, START_FEN, START_KEY, type Color } from '../lib/pos';
import { playMoveSound } from '../lib/sound';
import { useKeys } from '../lib/keys';

interface Props {
  sans: string[];
  color: Color;
  /** First move to present (earlier moves are shown already played, the last two animated for context). */
  fromPly: number;
  /** Stop after this many plies. */
  toPly: number;
  onDone: () => void;
  header?: React.ReactNode;
}

const STEP_MS = 1300;
const IDEA_MS = 3600;

/**
 * First exposure: the line plays itself once, with the idea behind each key move.
 * This is the only time moves are watched rather than produced.
 */
export function PreviewPlayer({ sans, color, fromPly, toPly, onDone, header }: Props) {
  const moves = useMemo(() => playSans(sans), [sans]);
  const startAt = Math.max(0, fromPly - 2);
  const [ply, setPly] = useState(startAt);
  const [paused, setPaused] = useState(false);
  const finished = ply >= toPly;

  const last = ply > 0 ? moves[ply - 1] : null;
  const idea = last && ply > fromPly ? ideaFor(last.fromKey, last.san) : undefined;

  useEffect(() => {
    if (last) playMoveSound(last.san);
  }, [ply, last]);

  useEffect(() => {
    if (paused || finished) return;
    const wait = ply < fromPly ? 650 : idea ? IDEA_MS : STEP_MS;
    const t = setTimeout(() => setPly((p) => p + 1), ply === startAt ? 700 : wait);
    return () => clearTimeout(t);
  }, [ply, paused, finished, idea, fromPly, startAt]);

  useKeys({ ' ': () => (finished ? onDone() : setPaused((p) => !p)), ArrowRight: () => !finished && setPly((p) => p + 1), Enter: () => finished && onDone() });

  const fen = ply === 0 ? START_FEN : moves[ply - 1].fenAfter;
  const keys = [START_KEY, ...moves.slice(0, ply).map((m) => m.toKey)];
  const mine = last && (ply - 1) % 2 === (color === 'w' ? 0 : 1);

  return (
    <div className="trainer">
      <div className="trainer-board">
        <OpeningName keys={keys} />
        <GameBoard fen={fen} color={color} lastMove={last ?? undefined} canMove={false} />
      </div>
      <aside className="trainer-side">
        {header}
        <div className="turn-line">{finished ? 'Now play it yourself' : 'Watch the line once'}</div>
        {last && ply > fromPly ? (
          <div className={`note ${mine ? 'brass' : 'idea'}`}>
            <strong>
              {moveNumber(ply - 1)} {last.san}
              <span className="who">{mine ? ' · your move' : ` · ${colorName(color === 'w' ? 'b' : 'w')}`}</span>
            </strong>
            {idea ? <p>{idea}</p> : <p className="muted">{mine ? 'Remember this one.' : 'The reply to expect.'}</p>}
          </div>
        ) : (
          <div className="note idea"><p>Watch where the pieces go and why. You'll play it from memory straight after.</p></div>
        )}
        <MoveList sans={sans} upto={ply} />
        <div className="actions">
          {finished ? (
            <button className="primary big" onClick={onDone} autoFocus>
              Play it with hints <span className="kbd">Enter</span>
            </button>
          ) : (
            <>
              <button onClick={() => setPaused((p) => !p)}>{paused ? 'Resume' : 'Pause'} <span className="kbd">Space</span></button>
              <button onClick={() => setPly((p) => p + 1)}>Next move <span className="kbd">→</span></button>
              <button className="ghost" onClick={() => setPly(toPly)}>Skip to the end</button>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
