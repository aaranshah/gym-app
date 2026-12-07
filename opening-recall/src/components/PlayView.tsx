import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { LIB } from '../data/library';
import { addLine, bumpActivity, updateSettings } from '../lib/actions';
import { sanToMove } from '../lib/board';
import { Engine, ENGINE_LEVELS } from '../lib/engine';
import { analyseGame, botBookMove, type GameReport } from '../lib/play';
import { colorName, formatMoves, moveNumber, START_FEN, START_KEY, turnOf, type Color, type PlayedMove } from '../lib/pos';
import { indexRep, truncateLine } from '../lib/repertoire';
import { playMoveSound, sounds } from '../lib/sound';
import { getState, useSettings } from '../lib/store';
import { GameBoard } from './GameBoard';
import { MoveList } from './MoveList';
import { OpeningName } from './OpeningName';

type Phase = 'setup' | 'playing' | 'over';

/** Transfer practice: a real game. Book moves first (including sidelines you haven't prepared), then Stockfish. */
export function PlayView() {
  const settings = useSettings();
  const [phase, setPhase] = useState<Phase>('setup');
  const [choice, setChoice] = useState<Color | 'random'>('random');
  const [color, setColor] = useState<Color>('w');
  const [hist, setHist] = useState<PlayedMove[]>([]);
  const [inBook, setInBook] = useState(true);
  const [engineState, setEngineState] = useState<'idle' | 'thinking' | 'error'>('idle');
  const [result, setResult] = useState<string>('');
  const [flash, setFlash] = useState<string | null>(null);
  const engine = useRef<Engine | null>(null);
  const idx = useMemo(() => indexRep(getState().rep, color), [color, phase]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => engine.current?.terminate(), []);

  const fen = hist.length ? hist[hist.length - 1].fenAfter : START_FEN;
  const key = hist.length ? hist[hist.length - 1].toKey : START_KEY;
  const userTurn = phase === 'playing' && turnOf(fen) === color;

  const endIfOver = (h: PlayedMove[]) => {
    const c = new Chess(h.length ? h[h.length - 1].fenAfter : START_FEN);
    if (!c.isGameOver()) return false;
    const r = c.isCheckmate() ? (turnOf(c.fen()) === color ? 'You were checkmated.' : 'Checkmate. You won.') : c.isStalemate() ? 'Stalemate.' : 'Draw.';
    finish(h, r);
    return true;
  };

  const finish = (h: PlayedMove[], r: string) => {
    setHist(h);
    setResult(r);
    setPhase('over');
    engine.current?.stop();
    bumpActivity('games');
    sounds.done();
  };

  // Opponent's move: book while possible, then Stockfish.
  useEffect(() => {
    if (phase !== 'playing' || userTurn) return;
    let cancelled = false;
    const book = inBook ? botBookMove(key, idx, LIB) : null;
    if (book) {
      const t = setTimeout(() => {
        const m = sanToMove(fen, book.san);
        if (!m || cancelled) return;
        const h = [...hist, m];
        setHist(h);
        playMoveSound(m.san);
        endIfOver(h);
      }, 500);
      return () => {
        cancelled = true;
        clearTimeout(t);
      };
    }
    if (inBook) {
      setInBook(false);
      return;
    }
    setEngineState('thinking');
    engine.current ??= new Engine();
    engine.current
      .bestMove(fen, ENGINE_LEVELS[settings.engineLevel])
      .then((uci) => {
        if (cancelled) return;
        setEngineState('idle');
        const c = new Chess(fen);
        const mv = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        const m = sanToMove(fen, mv.san)!;
        const h = [...hist, m];
        setHist(h);
        playMoveSound(m.san);
        endIfOver(h);
      })
      .catch(() => !cancelled && setEngineState('error'));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, userTurn, hist, inBook]);

  const start = () => {
    setColor(choice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : choice);
    setHist([]);
    setInBook(true);
    setResult('');
    setFlash(null);
    setEngineState('idle');
    setPhase('playing');
  };

  const onMove = (m: PlayedMove) => {
    if (!userTurn) return;
    const h = [...hist, m];
    setHist(h);
    playMoveSound(m.san);
    if (!endIfOver(h) && inBook && !LIB.nodes.has(m.toKey) && !idx.has(m.toKey)) setInBook(false);
  };

  const report: GameReport | null = useMemo(() => (phase === 'over' ? analyseGame(hist.map((m) => m.san), color, idx, LIB) : null), [phase, hist, color, idx]);
  const keys = [START_KEY, ...hist.map((m) => m.toKey)];

  if (phase === 'setup') {
    return (
      <div className="page narrow">
        <h1>Play it out</h1>
        <p className="lede">A real game. The bot opens with your prepared lines most of the time, but also with library sidelines you haven't prepared. When the book runs out, Stockfish plays on. Afterwards you see where your preparation held and where it didn't.</p>
        <div className="panel setup">
          <label className="field">
            <span>Your colour</span>
            <span className="segmented" role="radiogroup" aria-label="Your colour">
              {(['w', 'b', 'random'] as const).map((c) => (
                <button key={c} role="radio" aria-checked={choice === c} className={choice === c ? 'on' : ''} onClick={() => setChoice(c)}>
                  {c === 'random' ? 'Random' : colorName(c)}
                </button>
              ))}
            </span>
          </label>
          <label className="field">
            <span>Stockfish strength after the book</span>
            <select value={settings.engineLevel} onChange={(e) => updateSettings({ engineLevel: Number(e.target.value) })}>
              {ENGINE_LEVELS.map((l, i) => (
                <option key={l.label} value={i}>{l.label}</option>
              ))}
            </select>
          </label>
          <button className="primary big-cta" onClick={start}>Start a game</button>
        </div>
      </div>
    );
  }

  const status = phase === 'over' ? result : userTurn ? 'Your move' : inBook ? 'Opponent (book)…' : engineState === 'error' ? 'Stockfish could not load.' : `Stockfish (${ENGINE_LEVELS[settings.engineLevel].label}) is thinking…`;

  return (
    <div className="trainer">
      <div className="trainer-board">
        <OpeningName keys={keys} />
        <GameBoard fen={fen} color={color} lastMove={hist[hist.length - 1]} canMove={userTurn} onMove={onMove} />
      </div>
      <aside className="trainer-side">
        <div className="session-head">
          <div>
            <div className="what">Play it out · as {colorName(color)}</div>
            <div className="meta">{inBook ? 'Book moves' : `Stockfish: ${ENGINE_LEVELS[settings.engineLevel].label}`}</div>
          </div>
          {phase === 'playing' ? (
            <button className="ghost" onClick={() => finish(hist, 'Game ended.')}>End game</button>
          ) : (
            <button onClick={() => setPhase('setup')}>New game</button>
          )}
        </div>
        <div className="turn-line">{status}</div>
        {engineState === 'error' && phase === 'playing' && (
          <div className="note miss"><p>The engine needs a network connection the first time. You can still end the game to see the report.</p></div>
        )}
        {report && <Report report={report} hist={hist} color={color} flash={flash} setFlash={setFlash} defaultDepth={settings.defaultDepth} />}
        <MoveList sans={hist.map((m) => m.san)} />
      </aside>
    </div>
  );
}

function Report({ report, hist, color, flash, setFlash, defaultDepth }: { report: GameReport; hist: PlayedMove[]; color: Color; flash: string | null; setFlash: (s: string) => void; defaultDepth: number }) {
  const sans = hist.map((m) => m.san);
  const u = report.unprepared;
  // Book continuation after the unprepared move, if the library has one through that position.
  const bookLine = u ? LIB.lines.find((l) => l.keys.indexOf(hist[u.ply].toKey) > 0) : undefined;
  const add = (line: string[]) => {
    const res = addLine(color, truncateLine(line, color, defaultDepth));
    if (res.conflicts.length) setFlash(`Not added: it needs ${res.conflicts[0].proposed} where your repertoire plays ${res.conflicts[0].existing}.`);
    else setFlash(res.added.length ? `Added ${res.added.length} moves to your ${colorName(color)} repertoire. Learn them from Today.` : 'Already in your repertoire.');
  };
  return (
    <div className="note brass report">
      <strong>After the game</strong>
      <ul>
        <li>
          {report.bookEndPly === null ? 'The whole game stayed in book.' : report.bookEndPly === 0 ? 'Out of book from the first move.' : `Book ended after ${moveNumber(report.bookEndPly - 1)} ${sans[report.bookEndPly - 1]}.`}
        </li>
        <li>
          You played {report.followed} {report.followed === 1 ? 'move' : 'moves'} from your repertoire.
          {report.deviation && <> At {moveNumber(report.deviation.ply)} you played <b>{report.deviation.played}</b>; your repertoire has <b>{report.deviation.expected}</b>.</>}
          {report.prepEnd?.reason === 'line-end' && <> Your prepared line ended at move {Math.floor(report.prepEnd.ply / 2) + 1}.</>}
        </li>
        {u && (
          <li>
            {report.prepEnd?.reason === 'unprepared' ? 'The opponent left your preparation with ' : 'After your line ended, the opponent played '}
            <b>{moveNumber(u.ply)} {u.san}</b>.
            <div className="row">
              {bookLine && (
                <button onClick={() => add([...sans.slice(0, u.ply + 1), ...bookLine.sans.slice(bookLine.keys.indexOf(hist[u.ply].toKey))])}>
                  Add this line with the book reply
                </button>
              )}
              {sans[u.ply + 1] && <button onClick={() => add(sans.slice(0, u.ply + 2))}>Add it with my reply {sans[u.ply + 1]}</button>}
            </div>
          </li>
        )}
      </ul>
      {flash && <p className="small" role="status">{flash}</p>}
      <p className="small muted">{formatMoves(sans.slice(0, Math.min(sans.length, (report.bookEndPly ?? sans.length) + 1)))}</p>
    </div>
  );
}
